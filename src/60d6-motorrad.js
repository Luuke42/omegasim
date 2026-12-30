  // =========================================================================
  // RENNMOTORRAD- & MOTOCROSS-PHYSIK, 300-MM-FAHRWERK, MOTOWHIPS & 9-TEILE-IK (v2.1.45)
  // =========================================================================
  // Wiederverwendbare Architektur fuer Strassen-/Rennmotorraeder UND Motocross/FMX-Bikes:
  //   - cb400_84:     Murasama CB400 (1984)     - 395 cm3 R2 360°, 45 PS, 6-Gang, 175 kg
  //   - cafe_racer:   Albion 900 Café Racer     - 865 cm3 R2 270°, 76 PS, 5-Gang, 203 kg
  //   - superbike_v4: Valenti Corse V4 RR       - 998 cm3 V4 90°, 220 PS, 6-Gang, 173 kg
  //   - mx450f:       Valkyrie MX450F           - 449 cm3 1Z 4T, 60 PS, 5-Gang, 300 mm, 111 kg
  //   - mx450sx:      Valenti MX450 Factory SX  - 449 cm3 1Z 4T SX, 64 PS, 5-Gang, 300 mm, 107 kg
  //   - mx125_2t:     Murasama RM125 2T         - 125 cm3 1Z 2T, 41 PS, 6-Gang, 300 mm, 93 kg
  // Jedes Motorrad traegt nur einen Eintrag in VF_MOTO_DATEN + auto.json "motorrad": true.

  const VF_MOTO_DATEN = {
    cb400_84: {
      name: 'Murasama CB400 (1984)',
      typ: 'street',
      offroad: false,
      m: 250.5,             // kg fahrfertig (175,5 kg Motorrad + 75 kg Fahrer)
      radstand: 1.390,      // m
      cgH: 0.56,            // m Schwerpunktshoehe
      cgVorn: 0.49,         // Anteil Vorderachse
      rV: 0.3318, rH: 0.3314,
      rakeDeg: 26.0,        // Lenkkopfwinkel in Grad
      kW: 33.5,             // ~45 PS
      leerlauf: 1200,
      begrenzer: 11000,
      gaenge: [58, 92, 122, 148, 170, 188],
      sUp: 0.085, sDown: 0.105,
      cwA: 0.44,
      tuckBonus: 0.22,
      maxLeanDeg: 50.0,
      muV: 1.34, muH: 1.38,
      bremsG: 1.28,
      bremsV: 0.78,
      hatAbs: false, hatTc: false,
      rollRateMax: 2.85,
      gyroFaktor: 0.0115,
      wheelieSchwelle: 0.85,
      stoppieSchwelle: 1.05,
      forkTravel: 0.115,
      rearTravel: 0.085,
      riderHangMax: 0.145,
      kneeOutMaxDeg: 38.0,
      tuckStartKmh: 72,
      tuckFullKmh: 165,
    },
    cafe_racer: {
      name: 'Albion 900 Café Racer',
      typ: 'street',
      offroad: false,
      m: 278.0,             // kg fahrfertig (203 kg Café Racer + 75 kg Fahrer)
      radstand: 1.410,
      cgH: 0.55,
      cgVorn: 0.50,
      rV: 0.318, rH: 0.318,
      rakeDeg: 25.5,
      kW: 56.0,             // ~76 PS drehmomentstarker 270°-Twin
      leerlauf: 1050,
      begrenzer: 8800,
      gaenge: [74, 114, 150, 184, 214],
      sUp: 0.080, sDown: 0.100,
      cwA: 0.42,
      tuckBonus: 0.24,
      maxLeanDeg: 52.0,
      muV: 1.38, muH: 1.42,
      bremsG: 1.35,
      bremsV: 0.78,
      hatAbs: false, hatTc: false,
      rollRateMax: 2.95,
      gyroFaktor: 0.0110,
      wheelieSchwelle: 0.76,
      stoppieSchwelle: 1.02,
      forkTravel: 0.115,
      rearTravel: 0.085,
      riderHangMax: 0.155,
      kneeOutMaxDeg: 40.0,
      tuckStartKmh: 82,
      tuckFullKmh: 185,
    },
    superbike_v4: {
      name: 'Valenti Corse V4 RR',
      typ: 'street',
      offroad: false,
      m: 248.0,             // kg fahrfertig (173 kg Carbon-Superbike + 75 kg Fahrer)
      radstand: 1.469,
      cgH: 0.58,
      cgVorn: 0.52,
      rV: 0.310, rH: 0.320,
      rakeDeg: 24.5,
      kW: 162.0,            // ~220 PS V4-Rennmotor bis 15.800/min!
      leerlauf: 1500,
      begrenzer: 15800,
      gaenge: [122, 168, 212, 250, 282, 312],
      sUp: 0.045, sDown: 0.065,
      cwA: 0.31,
      tuckBonus: 0.28,
      maxLeanDeg: 61.0,
      muV: 1.62, muH: 1.68,
      bremsG: 1.62,
      bremsV: 0.82,
      hatAbs: true, hatTc: true,
      rollRateMax: 3.40,
      gyroFaktor: 0.0095,
      wheelieSchwelle: 0.88,
      stoppieSchwelle: 1.12,
      forkTravel: 0.120,
      rearTravel: 0.090,
      riderHangMax: 0.185,
      kneeOutMaxDeg: 48.0,
      tuckStartKmh: 95,
      tuckFullKmh: 225,
    },
    mx450f: {
      name: 'TerraCross 450F',
      typ: 'mx',
      offroad: true,
      twoStroke: false,
      m: 186.0,             // 111 kg 450er Viertakt-Crosser + 75 kg Fahrer
      radstand: 1.482,
      cgH: 0.62,
      cgVorn: 0.48,
      rV: 0.3505, rH: 0.3358, // 21" vorn, 19" hinten Stollenreifen
      rakeDeg: 26.64,
      kW: 44.5,             // ~60 PS bissiger 450er Einzylinder
      leerlauf: 1850,
      begrenzer: 11200,
      gaenge: [48, 72, 96, 118, 138],
      sUp: 0.055, sDown: 0.070,
      cwA: 0.56,
      tuckBonus: 0.14,
      maxLeanDeg: 52.0,
      muV: 1.18, muH: 1.26,
      bremsG: 1.14,
      bremsV: 0.68,
      hatAbs: false, hatTc: false,
      rollRateMax: 3.85,
      gyroFaktor: 0.0072,
      wheelieSchwelle: 0.52,
      stoppieSchwelle: 0.88,
      forkTravel: 0.305,    // 305 mm USD-MX-Gabel
      rearTravel: 0.300,    // 300 mm Umlenkungs-Federbein
      riderHangMax: 0.160,
      kneeOutMaxDeg: 46.0,
      tuckStartKmh: 65,
      tuckFullKmh: 125,
      whipAgil: 1.00,
      preloadPop: 1.00,
      sxStiff: 1.00,
    },
    mx450sx: {
      name: 'AlpenCross 450 SX',
      typ: 'mx',
      offroad: true,
      twoStroke: false,
      m: 182.5,             // 107.5 kg Factory-Supercross-450er + 75 kg Fahrer
      radstand: 1.493,
      cgH: 0.62,
      cgVorn: 0.49,
      rV: 0.3445, rH: 0.3378,
      rakeDeg: 26.1,
      kW: 47.0,             // ~64 PS Werks-SX-Abstimmung
      leerlauf: 1950,
      begrenzer: 11500,
      gaenge: [46, 68, 90, 112, 134],
      sUp: 0.048, sDown: 0.064,
      cwA: 0.55,
      tuckBonus: 0.14,
      maxLeanDeg: 54.0,
      muV: 1.22, muH: 1.30,
      bremsG: 1.18,
      bremsV: 0.70,
      hatAbs: false, hatTc: false,
      rollRateMax: 4.15,
      gyroFaktor: 0.0068,
      wheelieSchwelle: 0.46,
      stoppieSchwelle: 0.86,
      forkTravel: 0.305,
      rearTravel: 0.300,
      riderHangMax: 0.165,
      kneeOutMaxDeg: 48.0,
      tuckStartKmh: 62,
      tuckFullKmh: 122,
      whipAgil: 1.08,
      preloadPop: 1.10,
      sxStiff: 1.22,
    },
    mx125_2t: {
      name: 'KuroCross 125 2T',
      typ: 'mx',
      offroad: true,
      twoStroke: true,
      m: 170.0,             // 95 kg federleichte 125er Zweitakt-Whip-Maschine + 75 kg Fahrer
      radstand: 1.445,
      cgH: 0.62,
      cgVorn: 0.47,
      rV: 0.3455, rH: 0.3334,
      rakeDeg: 26.0,
      kW: 30.5,             // ~41 PS drehfreudiger Zweitakt-Powerband-Kick!
      leerlauf: 2200,
      begrenzer: 12800,
      gaenge: [42, 60, 78, 96, 112, 126],
      sUp: 0.045, sDown: 0.058,
      cwA: 0.54,
      tuckBonus: 0.15,
      maxLeanDeg: 55.0,
      muV: 1.20, muH: 1.26,
      bremsG: 1.15,
      bremsV: 0.68,
      hatAbs: false, hatTc: false,
      rollRateMax: 4.55,
      gyroFaktor: 0.0056,
      wheelieSchwelle: 0.48,
      stoppieSchwelle: 0.84,
      forkTravel: 0.305,
      rearTravel: 0.300,
      riderHangMax: 0.175,
      kneeOutMaxDeg: 50.0,
      tuckStartKmh: 58,
      tuckFullKmh: 118,
      whipAgil: 1.28,
      preloadPop: 1.12,
      sxStiff: 0.96,
    },
  };

  function vfIstMotorrad(id) {
    const a = id || (typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    return !!(a && Object.prototype.hasOwnProperty.call(VF_MOTO_DATEN, a));
  }

  function vfIstMxBike(id) {
    const a = id || (typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    return !!(a && VF_MOTO_DATEN[a] && VF_MOTO_DATEN[a].offroad);
  }

  function vfMotoSpec(id) {
    const a = id || (typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    return VF_MOTO_DATEN[a] || VF_MOTO_DATEN.cb400_84;
  }

  // Motor-Drehmomentkurve: klassischer 4-Takt-Motorradmotor vs. explosiver 2-Takt-Resonanz-Kick (125er)
  function vfMotoMoment(rpmFrac, P) {
    const u = Math.max(0, Math.min(1.08, rpmFrac));
    const k = (P && P.twoStroke)
      ? [0.26, 0.33, 0.43, 0.56, 0.79, 0.99, 1.08, 1.05, 0.94, 0.66]
      : (P && P.offroad)
        ? [0.64, 0.78, 0.90, 0.97, 1.01, 1.00, 0.95, 0.89, 0.80, 0.66]
        : [0.46, 0.58, 0.72, 0.85, 0.94, 0.99, 1.00, 0.97, 0.88, 0.72];
    const x = u * (k.length - 1), i = Math.min(k.length - 2, Math.floor(x)), f = x - i;
    return k[i] + (k[i + 1] - k[i]) * f;
  }

  function vfMotoNeu(id) {
    const P = vfMotoSpec(id);
    const sagF = P.offroad ? 0.068 : 0.0;
    const sagR = P.offroad ? 0.072 : 0.0;
    return {
      id: id || 'cb400_84',
      P,
      vx: 0,                // m/s Vorwaertstempo (echte Skala)
      vy: 0,                // m/s Querschlupf (Powerslide / Whip-Slide-Catch)
      yawRate: 0,           // rad/s Gierrate
      lean: 0,              // rad Schraeglage (+ = Rechtskurve, - = Linkskurve)
      leanRate: 0,          // rad/s Rollgeschwindigkeit
      steerHead: 0,         // rad realer Lenkkopfwinkel (Gegenlenken + Stand-Lenken)
      forkDive: sagF,       // m Einfederung Telegabel vorn (0..forkTravel)
      rearSquat: sagR,      // m Einfederung Schwinge hinten (0..rearTravel)
      forkComp: sagF,       // m dynamischer Gabelweg (300 mm bei MX)
      forkVel: 0,           // m/s Gabel-Einfedergeschwindigkeit
      rearComp: sagR,       // m dynamischer Federbein-Weg (treibt Schwingen-Pivot)
      rearVel: 0,           // m/s Federbein-Geschwindigkeit
      wheelie: 0,           // rad Vorderrad-Wheelie (+) / Stoppie (-)
      wheelieRate: 0,
      rearSlip: 0,          // Hinterrad-Schlupf (0..1)
      frontSlip: 0,
      leanY: 0,             // -1 = nach hinten/Pre-Load-Hocke, +1 = nach vorn/Tuck/Scrub
      leanYCmd: 0,
      riderX: 0,            // -1..+1 rechter Stick X (unabhaengiges Fahrer-Gegengewicht fuer Dual-Stick MotoWhips!)
      riderY: 0,            // -1..+1 rechter Stick Y
      tuck: 0,              // 0 = aufrecht, 1 = voller Aero-Tuck
      hangOff: 0,           // -1..+1 weicher Fahrer-Koerperverlagerungs-Anteil (+ = rechts)
      kneeL: 0, kneeR: 0,   // 0..1 Strassen-Knee-Down
      legOutL: 0, legOutR: 0, // 0..1 MX-Innenbein raus in Anliegern/Kurven!
      standPose: P.offroad ? 0.45 : 0, // 0 = sitzend, 1 = stehende MX-Attack-Position
      wheelRotF: 0, wheelRotR: 0,
      gang: 1,              // 1-basiert (1..P.gaenge.length)
      schaltT: 0,
      rpm: P.leerlauf,
      rpmFrac: 0,
      ax: 0, ay: 0,
      gasAlt: 0, bremseAlt: 0,
      gasPrevAir: 0,
      gasKappe: 1, bremsMin: 0,
      scrape: 0,
      // 3D-Sprung-, Airtime-, Pre-Load-, Scrub- & MotoWhip-Zustand
      airZ: 0,              // m Hoehe ueber lokalem Boden (0 = Bodenkontakt)
      worldZ: 0,            // m absolute Welt-Hoehe (Boden + airZ)
      groundZ: 0,           // m letzte Bodenhöhe unter Motorrad
      groundFrontZ: 0,      // m letzte Bodenhöhe unter Vorderrad (Whoops-Wellenlauf!)
      groundRearZ: 0,       // m letzte Bodenhöhe unter Hinterrad
      groundZInit: false,
      vz: 0,                // m/s vertikale Geschwindigkeit
      airborne: false,
      airTime: 0,
      peakAirZ: 0,
      slopeF: 0,            // rad aktuelle Laengssteigung des Bodens (+ = bergauf)
      slopeR: 0,            // rad aktuelle Querneigung / Berm-Winkel (+ = rechts hoeher)
      rampSlope: 0,         // rad gemerkte Absprung-Lippen-Steigung der letzten ~90 ms
      launchSlope: 0,       // rad Steigung beim Absprung
      lipCarve: 0,          // -1..+1 gemerkter Lippen-Carve-Impuls fuer muhelose 1-Stick/Tastatur-Whips!
      preloadPeak: 0,       // 0..1 maximale Vorspannung vor der Lippe
      preloadWindow: 0,     // s Zeitfenster nach dem Einfedern
      preloadCharge: 0,     // 0..1 gespeicherter Pre-Load-Pop
      preloadTimer: 0,      // s gueltig nach dem Hochschnellen
      scrubActive: 0,       // 0..1 aktiver Scrub am Absprung
      whipYaw: 0,           // rad Heck-Gierwinkel in der Luft (bis +-82 Grad!)
      whipYawVel: 0,
      whipRoll: 0,          // rad Flachlegen in der Luft (bis +-72 Grad!)
      whipRollVel: 0,
      airPitch: 0,          // rad Nickwinkel in der Luft (inkl. Backflip auf FMX-Rampen!)
      airPitchVel: 0,
      crossUp: 0,           // rad Gegen-Einschlag des Vorderrads in Flugrichtung (Cross-Up!)
      revTapCool: 0,
      snapPulse: 0,         // 0..1 aktiver Rev-Tap-Gyro-Rueckschnapper
      landZone: 0,          // 1 = Butter-Plush (<18°), 2 = Whip-Slide-Catch (18-42°), 3 = Bottom-Out (>45°)
      landTwitch: 0,        // rad kurzer Lenker-Zuck bei Zone 2/3 Landung
      landFlowBoost: 0,     // s Downslope-Flow-Schub nach sauberer Zone-1-Landung
      bottomOut: 0,         // 0..1 Durchschlags-Daempfung
      roostBurst: 0,        // s Dreck-/Staub-Fontaene nach Landung/Slide/Berm-Exit
      rearBrake: 0,         // 0..1 Hinterradbremse / Clutch-Kick
      clutchKick: 0,
      bermLock: 0,          // 0..1 aktiver Berm-Rail-Zentrifugalschluss in Anliegern
      bermExitBoost: 0,     // s Powerband-Exit-Snap nach Anliegerkurve
      whoopSkim: 0,         // 0..1 sauberes Whoops-Skimming ueber Wellenkuppen
      surfMat: -1,          // aktueller Belag (0..5 MX Compound, -1 sonst)
      bumpRough: 0,         // 0..1 aktuelle Bodenunruhe (triggert Attack-Pose & Whoops-Logik!)
      camHeaveDip: 0,       // m gedampfter Landungs-Tauchimpuls fuer satte MX-Verfolgerkamera
      camHeaveVel: 0,
      camDyn: {
        distAdd: 0,
        hochAdd: 0,
        fovAdd: 0,
        latOff: 0,
        pitchLag: 0,
        heaveLag: 0,
        groundSmoothZ: 0,
        groundSmoothInit: false,
      },
      merk: {},
    };
  }

  // ---- physEngine-Anbindung wie LibreCorsa (60d5): physEngine ueberschreibt Tempo/Gang/Drehzahl NICHT! ----
  const VF_MOTO_MERK = ['speedKmh', 'currentGear', 'rpm', 'rpmFrac', 'isShifting', 'shiftLeft', 'onLimiter', 'engineLoad', 'neutralRpm', 'gLong', 'gLongV', 'virtualSpeed'];
  function vfMotoMotorGilt(e) { return !!(e && e.vfMoto && VF.aktiv && vfIstMotorrad()); }
  function vfMotoMotorAus(e) { if (e && e.vfMoto) { delete e.update; delete e.triggerShift; e.vfMoto = null; } }
  function vfMotoMotorAn(e, M) { if (!e) return; e.vfMoto = M; e.update = vfMotoMotorUpdate; e.triggerShift = vfMotoMotorSchalten; }
  function vfMotoEnde() {
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.vfMoto) vfMotoMotorAus(physEngine);
    VF.moto = null;
  }
  function vfMotoMotorUpdate(ein, dt) {
    const K = Object.getPrototypeOf(this);
    if (!vfMotoMotorGilt(this)) { vfMotoMotorAus(this); return K.update.call(this, ein, dt); }
    const st = this.state, M = this.vfMoto, C = this.config, mk = M.merk;
    const ty = this.spieler === 2 ? (typeof p2Throttle === 'number' ? p2Throttle : 0) : (typeof throttleY === 'number' ? throttleY : 0);
    const g0 = typeof gasKennlinie === 'function' ? gasKennlinie(Math.max(0, ty), C.throttleGamma) : Math.max(0, ty);
    const b0 = typeof gasKennlinie === 'function' ? gasKennlinie(Math.max(0, -ty), C.brakeGamma) : Math.max(0, -ty);
    M.gasKappe = (ein && g0 > 0.02) ? Math.max(0, Math.min(1, ein.throttle / g0)) : 1;
    M.bremsMin = (ein && ein.brake > b0 + 0.02) ? ein.brake : 0;
    for (let i = 0; i < VF_MOTO_MERK.length; i++) mk[VF_MOTO_MERK[i]] = st[VF_MOTO_MERK[i]];
    const modus = st.driveMode;
    st.currentGear = Math.max(0, Math.min((C.gears ? C.gears.length : 6) - 1, (M.gang || 1) - 1));
    const aus = K.update.call(this, ein, dt);
    if (st.driveMode === modus) {
      for (let i = 0; i < VF_MOTO_MERK.length; i++) st[VF_MOTO_MERK[i]] = mk[VF_MOTO_MERK[i]];
    } else {
      st.speedKmh = mk.speedKmh;
      st.currentGear = 0;
    }
    return aus;
  }
  function vfMotoMotorSchalten(dir, quelle) {
    const K = Object.getPrototypeOf(this);
    if (!vfMotoMotorGilt(this)) { vfMotoMotorAus(this); return K.triggerShift.call(this, dir, quelle); }
    if (quelle === 'auto') return undefined;
    const M = this.vfMoto, st = this.state, P = M.P;
    if (!this.config.autoShift && st.driveMode === 'forward') {
      if (dir < 0 && M.gang <= 1) return K.triggerShift.call(this, dir, quelle);
      const next = Math.max(1, Math.min(P.gaenge.length, (M.gang || 1) + dir));
      if (next === M.gang) return undefined;
      M.gang = next;
      M.schaltT = dir > 0 ? P.sUp : P.sDown;
      st.currentGear = next - 1;
      st.isShifting = true;
      st.shiftLeft = M.schaltT;
      if (typeof this.schaltTon === 'function') this.schaltTon(dir);
      return undefined;
    }
    return K.triggerShift.call(this, dir, quelle);
  }

  // Laengs-Gewichtsverlagerung des Fahrers (MotoGP + MX Pre-Load / Scrub / Air-Pitch):
  //   +1 = nach vorn lehnen (Linker Stick hoch / Shift / E / Touch-Lenkfeld hoch)
  //   -1 = nach hinten lehnen / Pre-Load-Hocke (Linker Stick runter / Ctrl / Q / Touch-Lenkfeld runter)
  function vfMotoLeanYEingabe(override) {
    if (typeof override === 'number' && Number.isFinite(override)) {
      return Math.max(-1, Math.min(1, override));
    }
    let val = 0;
    const sL = (typeof VF !== 'undefined' && VF) ? VF.stickL : null;
    const padMs = (typeof VF_DREH_PAD_MS === 'number') ? VF_DREH_PAD_MS : 450;
    if (sL && performance.now() - sL.t < padMs && Number.isFinite(sL.y)) {
      val += -sL.y;   // Standard-Gamepad & Quest Touch Plus: axes Y = -1 hoch (vor), +1 runter (zurueck)
    }
    if (!(typeof VF !== 'undefined' && VF && VF.p2 && VF.p2.getauscht)) {
      if (typeof VF !== 'undefined' && VF && typeof VF.touchMotoLeanY === 'number' && Number.isFinite(VF.touchMotoLeanY)) {
        val += VF.touchMotoLeanY;
      }
      if (typeof keys !== 'undefined' && keys && typeof keys.has === 'function') {
        if (keys.has('Shift') || keys.has('e')) val += 1;
        if (keys.has('Control') || keys.has('q')) val -= 1;
      }
    }
    return Math.max(-1, Math.min(1, val));
  }

  // Rechter Stick / Tasten J/L/I/K fuer unabhaengiges Fahrer-Gegengewicht bei Dual-Stick MotoWhips!
  function vfMotoRiderEingabe(mxOpt) {
    if (mxOpt && (typeof mxOpt.riderX === 'number' || typeof mxOpt.riderY === 'number')) {
      return {
        x: Math.max(-1, Math.min(1, mxOpt.riderX || 0)),
        y: Math.max(-1, Math.min(1, mxOpt.riderY || 0)),
      };
    }
    let rx = 0, ry = 0;
    const sR = (typeof VF !== 'undefined' && VF) ? VF.stick : null;
    const padMs = (typeof VF_DREH_PAD_MS === 'number') ? VF_DREH_PAD_MS : 450;
    if (sR && performance.now() - sR.t < padMs) {
      if (Number.isFinite(sR.x)) rx += sR.x;
      if (Number.isFinite(sR.y)) ry += -sR.y;
    }
    if (typeof keys !== 'undefined' && keys && typeof keys.has === 'function') {
      if (keys.has('l')) rx += 1;
      if (keys.has('j')) rx -= 1;
      if (keys.has('i')) ry += 1;
      if (keys.has('k')) ry -= 1;
    }
    return { x: Math.max(-1, Math.min(1, rx)), y: Math.max(-1, Math.min(1, ry)) };
  }

  // Einheitliche Gelaende-Abfrage fuer MX Compound, Infinite Rallye, Gravel Park und echte Hoehenstrecken!
  function vfMotoBodenInfo(x, y, hDeg, P, mxOpt) {
    const s = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
    if (mxOpt && typeof mxOpt.groundFn === 'function') {
      const g = mxOpt.groundFn(x, y, hDeg);
      if (g) return g;
    }
    const r = (hDeg || 0) * Math.PI / 180;
    const fx = Math.sin(r), fz = -Math.cos(r);
    const rx = Math.cos(r), rz = Math.sin(r);   // rechts in Weltkoordinaten (x, y)
    const wbHalf = ((P && P.radstand) || 1.48) * 0.5 * s;

    // 1. Open MX Freestyle Compound (512x512 Hoehenfeld + 6-Belag-Karte + Ruts!)
    if (typeof vfMxAktiv === 'function' && vfMxAktiv() && typeof vfMxBoden === 'function') {
      const bC = vfMxBoden(x, y);
      const bF = vfMxBoden(x + fx * wbHalf, y + fz * wbHalf);
      const bR = vfMxBoden(x - fx * wbHalf, y - fz * wbHalf);
      const bRight = vfMxBoden(x + rx * 0.55 * s, y + rz * 0.55 * s);
      const bLeft = vfMxBoden(x - rx * 0.55 * s, y - rz * 0.55 * s);
      const slopeF = Math.atan2(bF.zM - bR.zM, Math.max(0.4, (P && P.radstand) || 1.48));
      const slopeR = Math.atan2(bRight.zM - bLeft.zM, 1.10);
      return {
        zM: bC.zM, zFrontM: bF.zM, zRearM: bR.zM, slopeF, slopeR, mat: bC.mat,
        rut: typeof bC.rut === 'number' ? bC.rut : 0,
        rutDirX: typeof bC.rutDirX === 'number' ? bC.rutDirX : 0,
        rutDirZ: typeof bC.rutDirZ === 'number' ? bC.rutDirZ : 0,
        hasRelief: true, source: 'mx',
      };
    }

    // 2. Infinite Rallye (vfRallyeBodenH inkl. R.kuppen & 6 Untergruende!)
    if (typeof VF !== 'undefined' && VF && VF.rallye && typeof vfRallyeBodenH === 'function') {
      const R = VF.rallye;
      const zC = vfRallyeBodenH(R, x, y) / s;
      const zF = vfRallyeBodenH(R, x + fx * wbHalf, y + fz * wbHalf) / s;
      const zR = vfRallyeBodenH(R, x - fx * wbHalf, y - fz * wbHalf) / s;
      const zRt = vfRallyeBodenH(R, x + rx * 0.55 * s, y + rz * 0.55 * s) / s;
      const zLt = vfRallyeBodenH(R, x - rx * 0.55 * s, y - rz * 0.55 * s) / s;
      const slopeF = Math.atan2(zF - zR, Math.max(0.4, (P && P.radstand) || 1.48));
      const slopeR = Math.atan2(zRt - zLt, 1.10);
      const rMix = R.lastMix || null;
      return { zM: zC, zFrontM: zF, zRearM: zR, slopeF, slopeR, mat: -1, rut: 0, rutDirX: 0, rutDirZ: 0, rallyeMix: rMix, hasRelief: true, source: 'rallye' };
    }

    // 3. InDeQ Gravel Park (vfGpReliefH)
    if (typeof VF !== 'undefined' && VF && VF.frei && VF.frei.relief && typeof vfGpReliefH === 'function') {
      const zC = vfGpReliefH(x, y) / s;
      const zF = vfGpReliefH(x + fx * wbHalf, y + fz * wbHalf) / s;
      const zR = vfGpReliefH(x - fx * wbHalf, y - fz * wbHalf) / s;
      const zRt = vfGpReliefH(x + rx * 0.55 * s, y + rz * 0.55 * s) / s;
      const zLt = vfGpReliefH(x - rx * 0.55 * s, y - rz * 0.55 * s) / s;
      const slopeF = Math.atan2(zF - zR, Math.max(0.4, (P && P.radstand) || 1.48));
      const slopeR = Math.atan2(zRt - zLt, 1.10);
      return { zM: zC, zFrontM: zF, zRearM: zR, slopeF, slopeR, mat: -1, rut: 0, rutDirX: 0, rutDirZ: 0, hasRelief: true, source: 'gravelpark' };
    }

    // 4. Echte Strecken mit Hoehenraster (VF.gel)
    if (typeof VF !== 'undefined' && VF && VF.gel && typeof vfGelHz === 'function') {
      const H = vfGelHz(x, y, hDeg);
      const zM = (H.z || 0) / s;
      return { zM, zFrontM: zM, zRearM: zM, slopeF: H.p || 0, slopeR: H.r || 0, mat: -1, rut: 0, rutDirX: 0, rutDirZ: 0, hasRelief: true, source: 'gel' };
    }

    return { zM: 0, zFrontM: 0, zRearM: 0, slopeF: 0, slopeR: 0, mat: -1, rut: 0, rutDirX: 0, rutDirZ: 0, hasRelief: false, source: 'flat' };
  }

  // Offroad-Stollenreifen-Griffkurve vs. Strassenreifen (inkl. echtem Sand-Surfen & Loam-Carve!)
  function vfMotoBelagGriff(info, P, regen, e, gasIn, leanBack, leanFwd) {
    const isMx = !!(P && P.offroad);
    let muBoden = (e && e.config && e.config.gripScale) || 1.0;
    let extraDrag = 0;
    let sandSurf = 0;
    let sandBog = 0;

    if (info.source === 'mx' && info.mat >= 0) {
      // 0 Gras, 1 Lehm/Hardpack MX, 2 tiefer Duenensand, 3 lockerer Waldboden/Loam, 4 FMX-Stahlrampe, 5 Schotter-Paddock
      const mxMu = [0.95, 1.18, 0.90, 1.10, 1.18, 1.02];
      const stMu = [0.58, 0.70, 0.46, 0.54, 0.96, 0.66];
      const mxDr = [0.017, 0.008, 0.048, 0.020, 0.004, 0.014];
      const mIdx = Math.max(0, Math.min(5, info.mat | 0));
      muBoden *= isMx ? mxMu[mIdx] : stMu[mIdx];
      extraDrag = mxDr[mIdx] * (isMx ? 1.0 : 1.75);
      // Tiefer Duenensand (mat === 2): Gas + Gewicht zurueck = leichtes Aufschwimmen ("Sand-Surfen");
      // Gas wegnehmen oder Vorlehnen = schweres Eintauchen des Vorderrads!
      if (isMx && mIdx === 2) {
        const gIn = typeof gasIn === 'number' ? gasIn : 0;
        const lBk = typeof leanBack === 'number' ? leanBack : 0;
        const lFw = typeof leanFwd === 'number' ? leanFwd : 0;
        sandSurf = Math.min(1, Math.max(0, (gIn - 0.35) / 0.55) * (0.45 + 0.55 * Math.min(1, lBk / 0.65)));
        sandBog = Math.min(1, Math.max(0, (0.35 - gIn) / 0.35) * 0.65 + Math.max(0, lFw - 0.12) * 0.75);
        extraDrag = extraDrag * (1 - 0.48 * sandSurf) + 0.036 * sandBog;
        muBoden *= (1 + 0.10 * sandSurf - 0.08 * sandBog);
      }
    } else if (info.source === 'rallye' && info.rallyeMix) {
      const id = info.rallyeMix.id || 'schotter';
      if (isMx) {
        const mapMx = { asphalt: 1.02, schotter: 1.08, erde: 1.12, matsch: 0.86, schnee: 0.82, eis: 0.56 };
        muBoden *= mapMx[id] || 1.04;
        extraDrag = (info.rallyeMix.drag || 0.03) * 0.55;
      } else {
        muBoden *= Math.max(0.48, (info.rallyeMix.mu || 0.6) * 1.15);
        extraDrag = info.rallyeMix.drag || 0.03;
      }
    } else {
      if (VF.abseits && !(VF.frei && VF.frei.offen) && typeof vfAbseitsGriff === 'function') {
        muBoden *= isMx ? Math.max(0.84, vfAbseitsGriff() * 1.35) : Math.max(0.46, vfAbseitsGriff());
      }
      if (VF.frei && VF.frei.raster && typeof vfSandGriff === 'function') {
        const sg = vfSandGriff(VF.x, VF.y);
        muBoden *= isMx ? Math.max(0.95, sg * 1.32) : sg;
      }
    }
    if (regen > 0.02) muBoden *= (1 - (isMx ? 0.14 : 0.24) * regen);
    if (VF.echtKerbTiefe > 0) muBoden *= (1 - (isMx ? 0.03 : 0.06) * VF.echtKerbTiefe);
    return { muEff: Math.max(0.42, muBoden), extraDrag, sandSurf, sandBog };
  }

  // Haupt-Teilschritt (500 Hz) fuer Strassenmotorraeder & Motocross/FMX-Bikes:
  //   - Strassenmotorraeder: Gegenlenken, Sturzschub, Trail-Braking, MotoGP-Laengsbalance, Wheelie/Stoppie, Powerslide.
  //   - MX-Bikes & Gelaende: 300-mm-Langhub-Fahrwerk, echte 3D-Spruenge, Pre-Load/Seat-Bounce, Scrub,
  //     Dual-Stick MotoWhips (+-82°) + Cross-Up + Rev-Tap Snap-Back + Brake-Tap Nose-Down + 3 Landezonen!
  function vfMotoTeil(sdt, st, steerRoh, leanYOpt, mxOpt) {
    const id = (mxOpt && mxOpt.id) || (typeof vfPhysikAutoWahl === 'function' ? vfPhysikAutoWahl() : (typeof vfAutoWahl === 'function' ? vfAutoWahl() : 'cb400_84'));
    if (!VF.moto || VF.moto.id !== id) VF.moto = vfMotoNeu(id);
    const M = VF.moto, P = M.P;
    const isMx = !!P.offroad;
    const e = (typeof physEngine !== 'undefined' && physEngine) ? physEngine : null;
    if (e && VF.aktiv && (e.vfMoto !== M || e.update !== vfMotoMotorUpdate)) vfMotoMotorAn(e, M);
    const g = 9.81;

    // 1. Echte OmegaSim-Eingaben lesen (Tastatur/Touch/Gamepad/Quest Touch Plus + Test-Fallback)
    const ty = (typeof throttleY === 'number') ? throttleY : 0;
    let gasIn = (mxOpt && typeof mxOpt.gas === 'number') ? mxOpt.gas : Math.max(0, ty);
    let brIn = (mxOpt && typeof mxOpt.brake === 'number') ? mxOpt.brake : Math.max(0, -ty);
    if (!mxOpt && typeof pedalRawGas === 'number' && typeof pedalRawBrake === 'number'
      && pedalRawGas > 0.01 && pedalRawBrake > 0.01 && !(VF.p2 && VF.p2.getauscht)) {
      gasIn = pedalRawGas;
      brIn = pedalRawBrake;
    }
    if (!mxOpt && st && typeof st.throttle === 'number' && gasIn < 0.001) gasIn = Math.max(0, Math.min(1, st.throttle));
    if (!mxOpt && st && typeof st.brake === 'number' && brIn < 0.001) brIn = Math.max(0, Math.min(1, st.brake));
    gasIn = Math.max(0, Math.min(1, gasIn * (M.gasKappe !== undefined ? M.gasKappe : 1)));
    brIn = Math.max(0, Math.min(1, Math.max(brIn, M.bremsMin || 0)));

    // VR-Grips & Handbremse: Links = Hinterradbremse / Clutch-Kick, Rechts = Pre-Load / Scrub!
    const vrG = (typeof VF !== 'undefined' && VF && VF.vrMotoGrip && (performance.now() - VF.vrMotoGrip.t < 450)) ? VF.vrMotoGrip : null;
    const leftGrip = (mxOpt && typeof mxOpt.rearBrake === 'number') ? mxOpt.rearBrake
      : Math.max(vrG ? (vrG.left || 0) : 0, (typeof VF !== 'undefined' && VF && VF.handbremse) ? 1 : 0);
    const rightGrip = (mxOpt && typeof mxOpt.rightGrip === 'number') ? mxOpt.rightGrip
      : (vrG ? (vrG.right || 0) : 0);
    M.rearBrake = leftGrip;
    M.clutchKick = (isMx && leftGrip > 0.5 && gasIn > 0.45 && !M.airborne) ? 1 : 0;

    // Laengs-Balance (-1 = zurueck/Pre-Load-Hocke, +1 = nach vorn/Tuck/Scrub) & Rechter Stick (Rider Counter-Weight)
    M.leanYCmd = vfMotoLeanYEingabe(leanYOpt);
    M.leanY += (M.leanYCmd - M.leanY) * Math.min(1, sdt * (isMx ? 10.5 : 7.5));
    const leanFwd = Math.max(0, M.leanY);
    const leanBack = Math.max(0, -M.leanY);
    const rStick = vfMotoRiderEingabe(mxOpt);
    M.riderX += (rStick.x - M.riderX) * Math.min(1, sdt * 14.0);
    M.riderY += (rStick.y - M.riderY) * Math.min(1, sdt * 14.0);

    // Automatik darf nie im Leerlauf haengen bleiben: bei Gas sofort 1. Gang einlegen!
    const autoShiftAn = !e || !e.config || e.config.autoShift !== false;
    if (autoShiftAn && st && st.driveMode === 'neutral' && gasIn > 0.02) {
      st.driveMode = 'forward'; st.currentGear = 0; st.neutralRpm = 0; M.gang = 1;
    }
    const rueck = !!(st && st.driveMode === 'reverse') && !M.airborne;
    const leer = !!(st && st.driveMode === 'neutral');

    // Einheitliche Welt-Skala wie LibreCorsa (60d5-librecorsa.js)
    const echt = !!(VF.frei && VF.frei.massstab > 0) || !!VF.rallye;
    const skala = (echt ? TACHO_SCALE : REAL_SCALE) / 3.6;
    const jeM = (VF.tempoFaktor || 1) * 100 * TRACK_UNITS_PER_CM / 3.6 / skala;

    // Sanftes Rueckwaerts-Rangieren mit den Fuessen (max. 7 km/h)
    if (rueck && M.vx <= 0.4) {
      const vBack = -gasIn * 1.9;
      M.vx += (vBack - M.vx) * Math.min(1, sdt * 6);
      M.lean += (0 - M.lean) * Math.min(1, sdt * 8);
      M.leanRate = 0; M.wheelie = 0; M.forkDive = isMx ? 0.068 : 0; M.hangOff *= Math.exp(-sdt * 6);
      M.steerHead += (steerRoh * 0.46 - M.steerHead) * Math.min(1, sdt * 12);
      M.yawRate = (M.vx / P.radstand) * Math.tan(M.steerHead) * 0.7;
      VF.h += M.yawRate * sdt * 180 / Math.PI;
      const rH = VF.h * Math.PI / 180;
      VF.x += Math.sin(rH) * M.vx * jeM * sdt;
      VF.y -= Math.cos(rH) * M.vx * jeM * sdt;
      M.wheelRotF = (M.wheelRotF + M.vx * sdt / P.rV) % (Math.PI * 2);
      M.wheelRotR = (M.wheelRotR + M.vx * sdt / P.rH) % (Math.PI * 2);
      M.gasAlt = gasIn; M.bremseAlt = brIn;
      vfMotoSyncApp(M, st, gasIn, brIn, skala);
      return;
    }

    // 2. Boden & Gelaende abfragen (MX Compound / Infinite Rallye / Gravel Park / Echte Strecke / Flach)
    const bInfo = vfMotoBodenInfo(VF.x, VF.y, VF.h, P, mxOpt);
    const zFrontNow = typeof bInfo.zFrontM === 'number' ? bInfo.zFrontM : bInfo.zM;
    const zRearNow = typeof bInfo.zRearM === 'number' ? bInfo.zRearM : bInfo.zM;
    const prevGroundZ = M.groundZInit ? M.groundZ : bInfo.zM;
    const prevFrontZ = M.groundZInit ? M.groundFrontZ : zFrontNow;
    const prevRearZ = M.groundZInit ? M.groundRearZ : zRearNow;
    M.groundZ = bInfo.zM;
    M.groundFrontZ = zFrontNow;
    M.groundRearZ = zRearNow;
    M.surfMat = bInfo.mat;
    if (!M.groundZInit) {
      M.worldZ = bInfo.zM;
      M.groundZInit = true;
    }
    const dtSafe = Math.max(1e-4, sdt);
    const groundVz = (bInfo.zM - prevGroundZ) / dtSafe;
    const frontGroundVz = (zFrontNow - prevFrontZ) / dtSafe;
    const rearGroundVz = (zRearNow - prevRearZ) / dtSafe;
    const prevSlopeF = M.slopeF;
    M.slopeF = bInfo.slopeF;
    M.slopeR = bInfo.slopeR;
    // Unruhe des Bodens (Whoops/Wellen) glaetten -> steuert Attack-Position & Whoops-Skimming!
    const bumpRate = Math.min(1, Math.abs(bInfo.slopeF - prevSlopeF) / Math.max(0.001, sdt * 4.5));
    M.bumpRough += (bumpRate - M.bumpRough) * Math.min(1, sdt * 8.0);

    // Cooldowns & Abkling-Timer
    if (M.revTapCool > 0) M.revTapCool = Math.max(0, M.revTapCool - sdt);
    if (M.snapPulse > 0) M.snapPulse = Math.max(0, M.snapPulse - sdt * 1.65);
    if (M.bottomOut > 0) M.bottomOut = Math.max(0, M.bottomOut - sdt * 3.5);
    if (M.roostBurst > 0) M.roostBurst = Math.max(0, M.roostBurst - sdt);
    if (M.landFlowBoost > 0) M.landFlowBoost = Math.max(0, M.landFlowBoost - sdt);
    if (M.bermExitBoost > 0 && M.bermLock < 0.25) M.bermExitBoost = Math.max(0, M.bermExitBoost - sdt * 1.35);
    M.landTwitch *= Math.exp(-sdt * 11.0);

    // 3. Pre-Load / Seat-Bounce Zustandsautomat (am Boden vor der Sprunglippe!)
    if (!M.airborne && bInfo.hasRelief) {
      if (M.preloadWindow > 0) M.preloadWindow = Math.max(0, M.preloadWindow - sdt);
      if (M.preloadTimer > 0) M.preloadTimer = Math.max(0, M.preloadTimer - sdt);
      const seatComp = (isMx && bInfo.slopeF > 0.14 && M.rearComp > 0.135) ? Math.min(0.65, (M.rearComp - 0.12) / 0.14) : 0;
      const crouchIn = Math.max(0, (-M.leanYCmd - 0.28) / 0.72, (rightGrip > 0.45 && Math.abs(M.lean) < 0.38) ? 0.85 : 0, seatComp * (M.leanYCmd < -0.10 ? 1 : 0));
      if (crouchIn > 0.08) {
        M.preloadPeak = Math.max(M.preloadPeak, Math.min(1, crouchIn));
        M.preloadWindow = 0.50;
      } else if (M.preloadWindow > 0 && M.preloadPeak > 0.15 && (M.leanYCmd > 0.20 || (rightGrip < 0.2 && M.preloadPeak >= 0.65))) {
        // Hochschnellen aus der Hocke innerhalb des 0,42-s-Fensters speichert den Pre-Load-Pop!
        M.preloadCharge = Math.max(M.preloadCharge, M.preloadPeak);
        M.preloadTimer = 0.42;
        M.preloadPeak = 0;
        M.preloadWindow = 0;
      }
      if (M.preloadWindow <= 0 && crouchIn <= 0.08) M.preloadPeak *= Math.exp(-sdt * 8);
    }

    // =========================================================================
    // 4. LUFTPHASE: BALLISTIK, DUAL-STICK & 1-STICK MOTOWHIPS (+-82°), CROSS-UP,
    //    REV-TAP SNAP-BACK, BRAKE-TAP NOSE-DOWN & 3 LANDEZONEN!
    // =========================================================================
    if (M.airborne) {
      M.airTime += sdt;
      M.bermLock *= Math.exp(-sdt * 10.0);
      M.whoopSkim *= Math.exp(-sdt * (M.airTime < 0.25 ? 1.8 : 8.0));
      // Ballistische Flugbahn (Kurs VF.h bleibt ballistisch stabil!)
      M.vz -= (g + 0.024 * M.vz) * sdt;
      M.worldZ += M.vz * sdt;
      M.airZ = Math.max(0, M.worldZ - bInfo.zM);
      if (M.airZ > M.peakAirZ) M.peakAirZ = M.airZ;

      // Sanfter Luftwiderstand in der Luft (kein Rollwiderstand)
      const fAir = 0.5 * 1.225 * P.cwA * 0.90 * M.vx * M.vx;
      M.ax = -fAir / P.m;
      M.vx = Math.max(0, M.vx + M.ax * sdt);
      M.vy *= Math.exp(-sdt * 3.0);
      M.yawRate *= Math.exp(-sdt * 8.0);

      // Weltposition entlang der ballistischen Flugbahn VF.h fortschreiben
      const rH = VF.h * Math.PI / 180, sH = Math.sin(rH), cH = Math.cos(rH);
      VF.x += (sH * M.vx + cH * M.vy) * jeM * sdt;
      VF.y += (sH * M.vy - cH * M.vx) * jeM * sdt;

      // Frei drehender Motor & Hinterrad-Gyro in der Luft (authentic mid-air rev!)
      if (M.schaltT > 0) M.schaltT = Math.max(0, M.schaltT - sdt);
      const brAir = Math.max(brIn, M.rearBrake * 0.92);
      const airRpmZiel = brAir > 0.2
        ? P.leerlauf
        : (P.leerlauf + (P.begrenzer - P.leerlauf) * Math.min(1.01, 0.14 + gasIn * 0.88));
      M.rpm += (airRpmZiel - M.rpm) * Math.min(1, sdt * (brAir > 0.2 ? 32 : 24));
      M.rpmFrac = Math.max(0, Math.min(1, (M.rpm - P.leerlauf) / Math.max(500, P.begrenzer - P.leerlauf)));

      // Rev-Tap Whip Snap-Back erkennen: ploetzlicher Gasstoss / Sinkflug-Gas-Blip + Gegenlenken zieht selbst 82°-Whips knackig gerade!
      const gasRise = gasIn - (M.gasPrevAir || 0);
      const counterInput = steerRoh * M.whipYaw < -0.08 || (Math.abs(steerRoh) < 0.25 && Math.abs(M.whipYaw) > 0.18);
      const descentRevTap = isMx && M.vz < -0.9 && gasRise > 0.15 && gasIn > 0.35;
      const revTapTrigger = ((gasRise > 0.20 && gasIn > 0.42) || descentRevTap || (gasIn > 0.65 && counterInput && M.revTapCool <= 0))
        && Math.abs(M.whipYaw) > 0.10;
      if (revTapTrigger) {
        M.snapPulse = 1.0;
        M.revTapCool = 0.16;
        // Hinterrad-Gyro hebt Nase leicht an & gibt spuerbaren Whip-Crack!
        M.airPitchVel += (1.10 + 0.58 * gasIn) * (isMx ? 1.0 : 0.65);
      } else if (M.snapPulse > 0.15 && gasIn > 0.58 && counterInput && Math.abs(M.whipYaw) > 0.08) {
        // Halten des Gasstosses beim Gegenlenken haelt den Gyro-Rueckschnapper aktiv bis gerade!
        M.snapPulse = Math.max(M.snapPulse, 0.88);
      }
      M.gasPrevAir = gasIn;

      // Dual-Stick & 1-Stick/Tastatur MotoWhip-Dynamik:
      //   Linker Stick X = Bike auswerfen, Rechter Stick X = Fahrer-Gegengewicht!
      //   Auch mit nur 1 Stick/Tastatur (riderX ~ 0) seidige ~74°-Whips, Dual-Stick entriegelt volle +-82° & +-72°!
      const agil = (P.whipAgil || 0.72) * (isMx ? 1.0 : 0.58);
      const whipMaxYaw = (isMx ? 82 : 44) * Math.PI / 180;
      const whipMaxRoll = (isMx ? 72 : 38) * Math.PI / 180;
      const bikeX = Math.max(-1, Math.min(1, steerRoh));
      const singleStickBoost = (isMx && Math.abs(M.riderX) < 0.08) ? 1.32 : 1.08;
      const whipCouple = Math.max(-1.65, Math.min(1.65, bikeX * singleStickBoost - M.riderX * 0.92));

      // Smart Auto-Whip-Return im Sinkflug (Touch ODER losgelassene Lenkung im Sinkflug -> Butter-Plush-Landung!)
      const touchAssist = (typeof VF !== 'undefined' && VF && VF.touchMotoActive && Math.abs(bikeX) < 0.12 && M.vz < -0.4) ? 1 : 0;
      const neutralDescend = (isMx && Math.abs(bikeX) < 0.12 && Math.abs(M.riderX) < 0.12 && M.vz < -1.1 && M.airTime > 0.20 && Math.abs(M.whipYaw) > 0.08)
        ? (M.airZ < 2.4 ? 1.0 : 0.58) : 0;
      const snapBoost = M.snapPulse * (counterInput ? 3.4 : 2.2);
      const autoRet = Math.max(touchAssist, neutralDescend);
      const snapTarget = (snapBoost > 0.35 || autoRet > 0.5) ? 0 : Math.max(-whipMaxYaw, Math.min(whipMaxYaw, whipCouple * (56 * Math.PI / 180)));
      const yawOmega = (5.8 + 6.4 * snapBoost + autoRet * 3.8) * Math.sqrt(agil);
      const yawZeta = (snapBoost > 0.35 || autoRet > 0.5) ? 0.84 : 0.60;
      const yawAcc = yawOmega * yawOmega * (snapTarget - M.whipYaw) - 2 * yawZeta * yawOmega * M.whipYawVel;
      M.whipYawVel += yawAcc * sdt;
      M.whipYaw = Math.max(-whipMaxYaw, Math.min(whipMaxYaw, M.whipYaw + M.whipYawVel * sdt));

      // Flachlegen (Whip-Roll): koppelt an Whip-Winkel + Lenkimpuls + Scrub-Startlage
      const rollTarget = (snapBoost > 0.35 || autoRet > 0.5)
        ? 0
        : Math.max(-whipMaxRoll, Math.min(whipMaxRoll, (M.whipYaw * 0.86 + bikeX * 0.24 - M.riderX * 0.16) * (0.95 + 0.18 * M.scrubActive)));
      const rollOmega = (6.4 + 5.6 * snapBoost + autoRet * 3.8) * Math.sqrt(agil);
      const rollAcc = rollOmega * rollOmega * (rollTarget - M.whipRoll) - 2 * 0.78 * rollOmega * M.whipRollVel;
      M.whipRollVel += rollAcc * sdt;
      M.whipRoll = Math.max(-whipMaxRoll, Math.min(whipMaxRoll, M.whipRoll + M.whipRollVel * sdt));
      M.lean *= Math.exp(-sdt * 6.5);

      // Cross-Up Vorderrad: Lenker dreht gegen whipYaw voll in Flugrichtung fuer die ikonische MX-Silhouette!
      const crossTarget = Math.max(-0.68, Math.min(0.68, -M.whipYaw * 0.68 - bikeX * 0.16));
      M.crossUp += (crossTarget - M.crossUp) * Math.min(1, sdt * 16.0);
      M.steerHead = M.crossUp;

      // Air-Pitch, Brake-Tap Nose-Down & optionaler FMX-Backflip!
      const pitchIn = -(M.leanYCmd * 0.85 + M.riderY * 0.45); // + = Nase hoch (Stick runter/zurueck), - = Nase runter
      const allowBackflip = isMx && (M.launchSlope > 0.46 || M.peakAirZ > 2.2) && M.airTime > 0.10;
      const holdingFlip = allowBackflip && M.leanYCmd < -0.78;
      if (holdingFlip) {
        const flipRate = 4.6 * agil;
        M.airPitchVel += (flipRate - M.airPitchVel) * Math.min(1, sdt * 9.0);
      } else {
        // Gas-Gyro hebt Nase leicht (+), Brake-Tap drueckt Nase knackig runter (-) fuer steile Landehuegel!
        const gyroGas = gasIn > 0.25 ? (gasIn * 1.45 * (isMx ? 1.0 : 0.5)) : 0;
        const gyroBrake = brAir > 0.15 ? (-brAir * 13.5 * (isMx ? 1.0 : 0.6)) : 0;
        // Sanfte natuerliche Flugbahn-Nachfuehrung (Flugwinkel atan2(vz, vx)), wenn keine Eingabe
        const flightSlope = Math.atan2(M.vz, Math.max(6, M.vx));
        const desiredPitch = Math.max(-0.85, Math.min(1.05, flightSlope * 0.65 + pitchIn * 0.72));
        const pitchErr = Math.atan2(Math.sin(desiredPitch - M.airPitch), Math.cos(desiredPitch - M.airPitch));
        const pAcc = pitchErr * (11.5 * agil) - M.airPitchVel * 4.4 + gyroGas + gyroBrake;
        M.airPitchVel += pAcc * sdt;
      }
      M.airPitch += M.airPitchVel * sdt;
      if (!allowBackflip) {
        M.airPitch = Math.max(-0.95, Math.min(1.15, M.airPitch));
      } else if (M.airPitch > Math.PI * 2) {
        M.airPitch -= Math.PI * 2;
      } else if (M.airPitch < -Math.PI * 2) {
        M.airPitch += Math.PI * 2;
      }

      // 300 mm Fahrwerk federt in der Luft voll aus (sichtbares Ausfedern / Droop!)
      M.forkComp += (0 - M.forkComp) * Math.min(1, sdt * 11.0);
      M.rearComp += (0 - M.rearComp) * Math.min(1, sdt * 11.0);
      M.forkVel = 0; M.rearVel = 0;
      M.forkDive = M.forkComp; M.rearSquat = M.rearComp;

      // Fahrer-Haltung in der Luft: dynamisches Gegengewicht auf MotoWhips & Scrubs!
      M.standPose += (1.0 - M.standPose) * Math.min(1, sdt * 10.0);
      const airCounter = Math.max(-1, Math.min(1, M.riderX * 0.78 - M.whipRoll * 0.58 - M.whipYaw * 0.25));
      M.hangOff += (airCounter - M.hangOff) * Math.min(1, sdt * 12.0);
      M.kneeL *= Math.exp(-sdt * 10); M.kneeR *= Math.exp(-sdt * 10);
      M.legOutL *= Math.exp(-sdt * 10); M.legOutR *= Math.exp(-sdt * 10);
      M.wheelie *= Math.exp(-sdt * 8);

      // Raddrehung in der Luft (Hinterrad reagiert sofort auf Rev-Tap & Brake-Tap!)
      const rearSpinV = brAir > 0.25 ? 0 : Math.max(M.vx * 0.4, (M.rpm / Math.max(1000, P.begrenzer)) * 34);
      M.wheelRotF = (M.wheelRotF + M.vx * 0.85 * sdt / P.rV) % (Math.PI * 2);
      M.wheelRotR = (M.wheelRotR + rearSpinV * sdt / P.rH) % (Math.PI * 2);

      // ---- LANDUNG PRUEFEN (3 LANDEZONEN!) ----
      if (M.worldZ <= bInfo.zM) {
        M.worldZ = bInfo.zM;
        M.airZ = 0;
        M.airborne = false;

        const whipErrDeg = Math.abs(M.whipYaw) * 180 / Math.PI;
        const pitchWrapped = Math.atan2(Math.sin(M.airPitch - bInfo.slopeF), Math.cos(M.airPitch - bInfo.slopeF));
        const pitchErrDeg = Math.abs(pitchWrapped) * 180 / Math.PI;
        // Aufprallgeschwindigkeit senkrecht zum Landehang (passender Downslope macht 10-m-Spruenge butterweich!)
        const slopeTan = Math.tan(Math.max(-0.78, Math.min(0.78, bInfo.slopeF)));
        const impactVel = Math.max(0, -M.vz + M.vx * slopeTan);
        const fTrav = P.forkTravel || 0.30, rTrav = P.rearTravel || 0.30;

        if (whipErrDeg < 18 && pitchErrDeg < 28 && impactVel < 13.5) {
          // ZONE 1: BUTTER-PLUSH 300mm SOAK + DOWNSLOPE-FLOW-PUMP + ROOST-BURST!
          M.landZone = 1;
          M.forkVel += impactVel * (isMx ? 0.60 : 0.72);
          M.rearVel += impactVel * (isMx ? 0.66 : 0.78);
          M.camHeaveVel += Math.min(2.2, impactVel * 0.16);
          if (bInfo.slopeF < -0.08 && M.airTime > 0.30) {
            M.vx *= 1.035; // Downslope-Flow-Pump!
            M.landFlowBoost = 0.68;
          } else if (M.airTime > 0.35) {
            M.landFlowBoost = 0.35;
          }
          if (isMx && M.airTime > 0.28) M.roostBurst = Math.max(M.roostBurst, 0.38);
          if (typeof padRumble === 'function') padRumble(0.18, 0.25, 75, 'land');
        } else if (whipErrDeg <= 45 && pitchErrDeg < 44 && impactVel < 16.5) {
          // ZONE 2: KONTROLLIERBARER WHIP-SLIDE-CATCH (mit Dreck-Fontaene & Lenker-Zuck!)
          const hardMix = whipErrDeg > 42 ? (whipErrDeg - 42) / 3.0 : 0;
          M.landZone = hardMix > 0.5 ? 3 : 2;
          M.forkVel += impactVel * (0.74 + 0.24 * hardMix);
          M.rearVel += impactVel * (0.80 + 0.24 * hardMix);
          M.camHeaveVel += Math.min(2.8, impactVel * (0.20 + 0.06 * hardMix));
          const slideImpulse = Math.sin(M.whipYaw) * Math.min(9.5, M.vx * 0.36);
          M.vy += slideImpulse;
          M.landTwitch = Math.sign(M.whipYaw || 1) * (0.26 + 0.14 * hardMix);
          M.vx *= (0.93 - 0.18 * hardMix);
          M.rearSlip = Math.max(M.rearSlip, 0.76);
          M.roostBurst = Math.max(M.roostBurst, 0.60);
          if (typeof padRumble === 'function') padRumble(0.45, 0.42, 130, 'land');
        } else {
          // ZONE 3: HARTER BOTTOM-OUT + TEMPOMALUS (KEIN frustrierender Sofort-Reset!)
          M.landZone = 3;
          M.forkComp = fTrav * 0.96;
          M.rearComp = rTrav * 0.96;
          M.forkVel = 0; M.rearVel = 0;
          M.bottomOut = 1.0;
          M.camHeaveVel += 3.2;
          M.vx *= 0.58;
          M.vy += Math.sin(M.whipYaw) * Math.min(7.5, M.vx * 0.45);
          M.landTwitch = Math.sign(M.whipYaw || 1) * 0.44;
          M.rearSlip = 0.90;
          M.roostBurst = Math.max(M.roostBurst, 0.90);
          if (typeof padRumble === 'function') padRumble(0.85, 0.78, 210, 'land');
        }

        // Rest-Whip weich ins Chassis uebernehmen (fuer sichtbaren Slide-Catch!)
        M.lean = Math.max(-0.75, Math.min(0.75, M.whipRoll * 0.35));
        M.whipRoll *= 0.30;
        M.whipYaw *= 0.45;
        M.whipYawVel = 0; M.whipRollVel = 0; M.airPitchVel = 0; M.airPitch = 0;
        M.vz = M.vx * slopeTan;
        M.rampSlope = 0;
        M.scrubActive = 0;
      }

      vfMxKameraUpdate(M, sdt, bInfo, isMx);
      M.gasAlt = gasIn; M.bremseAlt = brIn;
      vfMotoSyncApp(M, st, gasIn, brIn, skala);
      return;
    }

    // =========================================================================
    // 5. BODENPHASE: BERM-RAIL, RUT-STABILISIERUNG, WHOOPS-SKIMMING,
    //    PROGRESSIVES 300-MM-FAHRWERK & ABSPRUNG-CARVE
    // =========================================================================
    // Rest-Whip nach Zone-2/3-Landung schnell und sauber geradeziehen
    if (Math.abs(M.whipYaw) > 1e-4) M.whipYaw *= Math.exp(-sdt * 14.0);
    if (Math.abs(M.whipRoll) > 1e-4) M.whipRoll *= Math.exp(-sdt * 14.0);
    if (Math.abs(M.crossUp) > 1e-4) M.crossUp *= Math.exp(-sdt * 16.0);
    M.lipCarve += (Math.max(-1, Math.min(1, steerRoh)) - M.lipCarve) * Math.min(1, sdt * 14.0);

    const regen = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const gripRes = vfMotoBelagGriff(bInfo, P, regen, e, gasIn, leanBack, leanFwd);
    const muEff = gripRes.muEff;

    const v = Math.max(0, M.vx);
    const kmhEcht = v * 3.6;
    const speedBlend = Math.max(0, Math.min(1, (kmhEcht - 6) / 28));
    const airSteer = Math.max(0.32, 1 - Math.max(0, M.wheelie - 0.08) * 2.2);
    const steerCmd = Math.max(-1, Math.min(1, steerRoh)) * airSteer;

    // Berm-Rail Zentrifugalschluss auf steilen Anliegern (bis 39° Banking!):
    const bermAssist = isMx ? Math.max(-0.68, Math.min(0.68, bInfo.slopeR)) : 0;
    const bermBank = Math.abs(bermAssist);
    let bermTarget = 0;
    if (isMx && bermBank > 0.12 && v > 3.5) {
      const bankMatch = Math.max(0, Math.min(1, (-Math.sign(bermAssist) * (M.lean * 1.6 + steerCmd * 0.55) - 0.04) / 0.35));
      bermTarget = Math.min(1, ((bermBank - 0.12) / 0.42) * (0.35 + 0.65 * bankMatch));
    }
    M.bermLock += (bermTarget - M.bermLock) * Math.min(1, sdt * 10.0);
    if (isMx && M.bermLock > 0.35 && v > 5.0) {
      M.bermExitBoost = Math.min(0.62, M.bermExitBoost + sdt * 1.85);
    }

    // Whoops-Skimming (M.bumpRough > 0.20): Gewicht leicht zurueck + gleichmaessig Gas = ueber Wellenkuppen surfen!
    let whoopBad = 0;
    if (isMx && M.bumpRough > 0.20 && v > 4.5) {
      const wf = Math.min(1, (M.bumpRough - 0.20) / 0.30);
      const goodTech = Math.min(1, Math.max(0, (leanBack - 0.12) / 0.38)) * Math.min(1, Math.max(0, (gasIn - 0.48) / 0.35));
      whoopBad = wf * Math.min(1, Math.max(0, (leanFwd - 0.08) / 0.42) + Math.max(0, (0.45 - gasIn) / 0.45) * 0.70);
      M.whoopSkim += (wf * goodTech - M.whoopSkim) * Math.min(1, sdt * 14.0);
    } else {
      M.whoopSkim *= Math.exp(-sdt * 6.0);
    }

    const maxLeanRad = (P.maxLeanDeg * Math.PI / 180) * Math.min(1.0, Math.sqrt(muEff * 1.04))
      * (1 + (isMx ? 0.16 * M.bermLock * bermBank : 0));
    const standUp = -Math.sign(M.lean) * Math.min(1, Math.abs(M.lean) / 0.65) * brIn * (0.22 + 0.06 * leanFwd - 0.05 * leanBack) * speedBlend;
    const leanZiel = steerCmd * maxLeanRad * speedBlend + standUp * 0.45;

    const gyro = 1 + v * P.gyroFaktor;
    const agilF = 1 + 0.07 * leanFwd - 0.05 * leanBack;
    const omegaN = ((isMx ? 7.8 : 6.6) / Math.sqrt(gyro)) * agilF;
    const zeta = 0.84;
    const leanErr = leanZiel - M.lean;
    const leanAcc = omegaN * omegaN * leanErr - 2 * zeta * omegaN * M.leanRate;
    M.leanRate += leanAcc * sdt;
    const maxRate = (P.rollRateMax * agilF) / Math.sqrt(0.55 + v * 0.015);
    if (M.leanRate > maxRate) M.leanRate = maxRate;
    else if (M.leanRate < -maxRate) M.leanRate = -maxRate;
    M.lean += M.leanRate * sdt;
    if (Math.abs(M.lean) > maxLeanRad * 1.04) {
      M.lean = Math.sign(M.lean) * maxLeanRad * 1.04;
      M.leanRate *= 0.2;
    }
    M.scrape = isMx ? 0 : Math.max(0, Math.min(1, (Math.abs(M.lean) - maxLeanRad * 0.88) / Math.max(0.05, maxLeanRad * 0.14)));

    // Echter Lenkkopfwinkel: Stand-Lenken + Gegenlenken + Nachlauf + Landungs-Zuck
    const lowSpeedSteer = steerCmd * 0.49 * (1 - speedBlend);
    const counterSteer = (-M.leanRate * 0.085 + M.lean * 0.095 - (M.vy / Math.max(4, v)) * 0.45) * speedBlend;
    const targetHead = Math.max(-0.56, Math.min(0.56, lowSpeedSteer + counterSteer + M.landTwitch + M.crossUp));
    M.steerHead += (targetHead - M.steerHead) * Math.min(1, sdt * 24);

    // 6. Getriebe, Drehzahl & aktiver Aero-Tuck
    const autoTuck = Math.max(0, Math.min(1, (kmhEcht - P.tuckStartKmh) / Math.max(10, P.tuckFullKmh - P.tuckStartKmh)))
      * Math.max(0.15, 1 - brIn * 0.92);
    const tuckBasis = autoTuck * (isMx ? 0.25 : 0.55) * (1 - leanBack);
    const tuckZiel = Math.max(0, Math.min(1, tuckBasis + leanFwd * (1 - tuckBasis)));
    M.tuck += (tuckZiel - M.tuck) * Math.min(1, sdt * 8.0);

    if (M.schaltT > 0) M.schaltT = Math.max(0, M.schaltT - sdt);
    const gMaxV = (P.gaenge[M.gang - 1] || 180) / 3.6;
    const radRpm = P.leerlauf + (P.begrenzer - P.leerlauf) * Math.max(0, v / Math.max(5, gMaxV));
    const manuell = (e && e.config && e.config.autoShift === false) || (typeof gearMode !== 'undefined' && gearMode === 'manual');
    if (!manuell && !leer && M.schaltT <= 0) {
      if (M.gang < P.gaenge.length && radRpm > P.begrenzer * 0.94 && gasIn > 0.25) {
        M.gang++; M.schaltT = P.sUp;
        if (e && typeof e.schaltTon === 'function') e.schaltTon(1);
      } else if (M.gang > 1) {
        const gUntenV = P.gaenge[M.gang - 2] / 3.6;
        const rpmUnten = P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(5, gUntenV));
        if (rpmUnten < P.begrenzer * (brIn > 0.2 ? 0.80 : (isMx ? 0.72 : 0.66))) {
          M.gang--; M.schaltT = P.sDown;
          if (e && typeof e.schaltTon === 'function') e.schaltTon(-1);
        }
      }
    }
    const gNowV = (P.gaenge[M.gang - 1] || 180) / 3.6;
    const kupplRpm = (v < 8.0 && gasIn > 0.05 && !leer) ? (P.leerlauf + (P.begrenzer - P.leerlauf) * (isMx ? 0.34 : 0.26) * gasIn * (1 - v / 8.0)) : 0;
    const bermExitActive = (isMx && M.bermExitBoost > 0.06 && M.bermLock < 0.28 && gasIn > 0.62)
      ? Math.min(1, M.bermExitBoost * 2.2) : 0;
    const clutchBoostRpm = M.clutchKick
      ? (P.begrenzer - P.leerlauf) * (P.twoStroke ? 0.28 : 0.22)
      : (bermExitActive * (P.begrenzer - P.leerlauf) * (P.twoStroke ? 0.14 : 0.08));
    const rpmZiel = leer
      ? (P.leerlauf + (P.begrenzer - P.leerlauf) * gasIn * 0.95)
      : Math.max(P.leerlauf, kupplRpm, Math.min(P.begrenzer * 1.02,
          P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(4, gNowV)) + (M.rearSlip * 1800) + clutchBoostRpm + (M.schaltT > 0 ? -450 : 0)));
    M.rpm += (rpmZiel - M.rpm) * Math.min(1, sdt * 26);
    M.rpmFrac = Math.max(0, Math.min(1, (M.rpm - P.leerlauf) / Math.max(500, P.begrenzer - P.leerlauf)));

    // 7. Kombinierter Reibkreis, Zentrifugal-Berm-Traktion, Powerband-Exit-Snap, Bremsen & Powerslide
    const absLean = Math.abs(M.lean);
    const cosL = Math.cos(absLean);
    const ayCamber = g * Math.tan(Math.max(-1.12, Math.min(1.12, M.lean - bermAssist * (isMx ? (0.68 + 0.16 * M.bermLock) : 0.65))));
    const centrifugalLoad = (isMx && bermBank > 0.12)
      ? (1 + Math.min(0.92, (Math.abs(M.ay) / g) * Math.sin(bermBank) * 0.85 * (0.45 + 0.55 * M.bermLock)))
      : 1.0;
    const bermGripBonus = (1 + bermBank * (isMx ? (0.58 + 0.34 * M.bermLock) : 0.15)) * centrifugalLoad;
    const muMaxQuer = P.muH * muEff * bermGripBonus * g;
    const ayEff = Math.max(-muMaxQuer, Math.min(muMaxQuer, ayCamber));
    const querAuslast = Math.min(0.96, Math.abs(ayEff) / Math.max(1, muMaxQuer));
    const laengsReserve = Math.sqrt(Math.max(0.14, 1 - querAuslast * querAuslast * (isMx ? (0.78 - 0.18 * M.bermLock) : 0.78)));

    const cut = (M.schaltT > 0 || leer) ? (leer ? 0 : 0.12) : 1.0;
    const moment = vfMotoMoment(M.rpmFrac, P);
    // Explosiver Clutch-Kick & Powerband Berm-Exit Snap (besonders knackig auf 125 2T & 450F/SX!)
    const twoStrokePipe = (isMx && P.twoStroke && M.rpmFrac > 0.56 && M.rpmFrac < 0.94 && gasIn > 0.70)
      ? (1 + 0.08 * Math.sin(((M.rpmFrac - 0.56) / 0.38) * Math.PI)) : 1.0;
    const clutchSnap = (M.clutchKick ? (P.twoStroke ? 1.24 : 1.18) : 1.0)
      * (1 + bermExitActive * (P.twoStroke ? 0.18 : 0.14))
      * twoStrokePipe;
    if ((M.clutchKick || bermExitActive > 0.45) && v > 5.0) {
      M.roostBurst = Math.max(M.roostBurst, 0.22);
    }
    const pWatt = P.kW * 1000 * moment * clutchSnap * (0.42 + 0.58 * Math.min(1, M.rpmFrac * 1.45 + 0.22));
    const wheelieDriveF = 1 - Math.max(0, M.wheelie - 0.14) * 0.85;
    const fAntriebRoh = gasIn * cut * Math.max(0.45, wheelieDriveF) * Math.min(P.m * g * (isMx ? 1.40 : 1.18), pWatt / Math.max(3.6, v));
    const traktLean = 1 + 0.14 * leanBack - 0.08 * leanFwd;
    const bermTraktBonus = isMx ? (1 + (centrifugalLoad - 1) * 0.75 + M.bermLock * 0.14) : 1.0;
    const fTraktMax = P.m * g * P.muH * muEff * traktLean * bermTraktBonus * (0.60 + 0.16 * (1 - cosL)) * laengsReserve;
    const hilfen = (typeof vfLcEffektivStufen === 'function') ? vfLcEffektivStufen(id) : { tc: P.hatTc ? 4 : 0, abs: P.hatAbs ? 4 : 0 };
    const tcAktiv = (!isMx && hilfen.tc > 0) ? (0.45 + 0.08 * hilfen.tc) : 0;
    let fAntrieb = fAntriebRoh;
    let slipZiel = 0;
    if (fAntrieb > fTraktMax) {
      const ueber = (fAntrieb - fTraktMax) / Math.max(100, fTraktMax);
      if (tcAktiv > 0) {
        fAntrieb = fTraktMax * (1 + ueber * (1 - tcAktiv) * 0.25);
        slipZiel = ueber * (1 - tcAktiv) * 0.35;
      } else {
        fAntrieb = fTraktMax * (1.0 - Math.min(0.16, ueber * 0.12));
        slipZiel = Math.min(0.88, ueber * 0.78);
      }
    }
    // Hinterradbremse (Left Grip / Space) bei Kurvenfahrt loest MX-Slide-In aus!
    const rearBrOnly = (isMx && leftGrip > 0.2 && gasIn < 0.35) ? leftGrip : 0;
    if (rearBrOnly > 0.2 && v > 4) slipZiel = Math.max(slipZiel, rearBrOnly * 0.65);
    if (gripRes.sandSurf > 0.25 && gasIn > 0.55) slipZiel = Math.max(slipZiel, gripRes.sandSurf * 0.24);
    M.rearSlip += (slipZiel - M.rearSlip) * Math.min(1, sdt * 14);

    // Bremsen je nach Lehnung (Street + MX)
    const brEffIn = Math.max(brIn, rearBrOnly * 0.42);
    const brProg = (!isMx && hilfen.abs > 0) ? brEffIn : (brEffIn < 0.75 ? brEffIn * 0.90 : 0.675 + (brEffIn - 0.75) * 1.30);
    const stoppieBremsAbzug = Math.max(0, -M.wheelie) * 0.45;
    const bremsLean = Math.max(0.72, 1 + 0.12 * leanBack - 0.12 * leanFwd - stoppieBremsAbzug);
    const fBremsMax = P.m * g * P.bremsG * bremsLean * muEff * Math.max(0.42, laengsReserve * 1.08);
    const fBrems = Math.min(fBremsMax, brProg * P.m * g * P.bremsG * bremsLean * 1.05) * (v > 0.12 ? 1 : 0);
    const frontSlipF = Math.max(0.55, 1 + 0.35 * leanFwd - 0.35 * leanBack) * (1 - (isMx ? 0.65 * M.bermLock : 0));
    M.frontSlip = (brIn > 0.74 && absLean > 0.50 && (isMx || hilfen.abs <= 0)) ? Math.min(0.6, (brIn - 0.74) * absLean * 1.4 * frontSlipF) : 0;

    // Aero, Rollwiderstand, Motorbremse, Whoops-Skim & Hangabtriebskraft (inkl. 32°-Hillclimb!)
    const cwEff = P.cwA * (1 - P.tuckBonus * M.tuck + 0.65 * leanBack);
    const fLuft = 0.5 * 1.225 * cwEff * v * v;
    const abseitsPen = (VF.abseits && !(VF.frei && VF.frei.offen) && !isMx) ? 0.045 : 0;
    const whoopDrag = isMx ? (0.045 * whoopBad - 0.010 * M.whoopSkim) : 0;
    const fRoll = P.m * g * Math.max(0.005, 0.015 + abseitsPen + gripRes.extraDrag + whoopDrag) * (v > 0.04 ? 1 : 0);
    const fSchlepp = (1 - gasIn) * (v > 1.2 ? (45 + 115 * M.rpmFrac) : 0);
    const slopeClamped = Math.max(-0.85, Math.min(0.85, bInfo.slopeF));
    const whoopHangScale = (isMx && slopeClamped > 0 && M.whoopSkim > 0.05) ? (1 - 0.48 * M.whoopSkim) : 1.0;
    const fHang = bInfo.hasRelief ? (P.m * g * Math.sin(slopeClamped) * 0.78 * whoopHangScale) : 0;

    const ax = (fAntrieb - fBrems - fLuft - fRoll - fSchlepp - fHang) / P.m;
    M.ax = ax;
    M.vx = Math.max(0, v + ax * sdt);
    if (M.vx < 0.08 && gasIn < 0.02 && brEffIn > 0.1) M.vx = 0;

    // 8. Kurvenfahrt (echte Motorrad-Kinematik + Carved-Rut-Tracking + Dirt-/Powerslide)
    let yawZiel = 0;
    if (M.vx > 0.4) {
      const yawLow = (M.vx / P.radstand) * Math.tan(M.steerHead) * (1 - speedBlend);
      const yawHigh = (ayEff / Math.max(3.5, M.vx)) * speedBlend;
      yawZiel = yawLow + yawHigh;
    }

    // Subtile Spurrillen-Stabilisierung (Carved-Rut Tracking) bei bInfo.rut > 0.35 ohne gegen den Spieler zu kaempfen!
    const rutVal = (isMx && typeof bInfo.rut === 'number') ? bInfo.rut : 0;
    if (isMx && rutVal > 0.35 && M.vx > 3.5) {
      const rutStr = Math.min(1, (rutVal - 0.35) / 0.50);
      if (rearBrOnly < 0.25) M.vy *= Math.exp(-sdt * rutStr * 2.2);
      M.landTwitch *= Math.exp(-sdt * rutStr * 3.8);
      const rdx = bInfo.rutDirX || 0, rdz = bInfo.rutDirZ || 0;
      const rLen = Math.hypot(rdx, rdz);
      if (rLen > 0.5) {
        const rHNow = VF.h * Math.PI / 180;
        const fxN = Math.sin(rHNow), fzN = -Math.cos(rHNow);
        let rtx = rdx / rLen, rtz = rdz / rLen;
        let dotR = fxN * rtx + fzN * rtz;
        if (dotR < 0) { rtx = -rtx; rtz = -rtz; dotR = -dotR; }
        if (dotR > 0.78) {
          const rutErr = Math.atan2(fxN * rtz - fzN * rtx, dotR);
          const playerFade = Math.max(0.22, 1 - Math.abs(steerRoh) * 0.78);
          yawZiel += Math.max(-0.55, Math.min(0.55, rutErr * 1.45)) * rutStr * playerFade * speedBlend;
        }
      }
    }

    const slideSign = Math.sign(M.lean || steerCmd || 1);
    const sandFloatMul = gripRes.sandSurf > 0.1 ? (1 + 0.35 * gripRes.sandSurf) : 1.0;
    const bermSlideDamp = isMx ? (1 - 0.42 * M.bermLock) : 1.0;
    const slideZiel = slideSign * M.rearSlip * Math.min(1, absLean / 0.50) * Math.min(isMx ? 5.2 : 3.8, M.vx * (isMx ? 0.22 : 0.16)) * sandFloatMul * bermSlideDamp;
    M.vy += (slideZiel - M.vy) * Math.min(1, sdt * 8.5);
    M.yawRate += (yawZiel - M.yawRate) * Math.min(1, sdt * 16);
    M.ay = M.vx * M.yawRate;

    VF.h += M.yawRate * sdt * 180 / Math.PI;
    const rH = VF.h * Math.PI / 180, sH = Math.sin(rH), cH = Math.cos(rH);
    VF.x += (sH * M.vx + cH * M.vy) * jeM * sdt;
    VF.y += (sH * M.vy - cH * M.vx) * jeM * sdt;

    // 9. Progressives 3-Zonen 300-mm-MX-Fahrwerk (USD-Gabel + Umlenkung) vs. Strassen-Gabeltauchen!
    const axG = ax / g;
    if (isMx) {
      const stiff = P.sxStiff || 1.0;
      const fTrav = P.forkTravel || 0.305, rTrav = P.rearTravel || 0.300;
      const preloadSag = M.preloadPeak * 0.072;
      // Sprungflanken-Stuetze (Mid-Stroke Hold-Up auf steilen Absprung-Rampen -> sauberer Pop!)
      const faceLoad = (bInfo.hasRelief && bInfo.slopeF > 0.12 && v > 5.0)
        ? Math.min(0.052, bInfo.slopeF * v * 0.0072) : 0;
      const sandNoseDive = gripRes.sandBog * 0.042 - gripRes.sandSurf * 0.022;
      const whoopFrontLight = -M.whoopSkim * 0.024 + whoopBad * 0.036;
      const fStatic = Math.max(0.015, Math.min(fTrav * 0.85, 0.068 + preloadSag + faceLoad * 0.90 + sandNoseDive + whoopFrontLight + Math.max(0, -axG) * 0.095 * (1 + 0.20 * leanFwd)));
      const rStatic = Math.max(0.015, Math.min(rTrav * 0.85, 0.072 + preloadSag * 1.18 + faceLoad * 1.05 + Math.max(0, axG) * 0.095 * (1 + 0.22 * leanBack)));

      // Getrennte Vorder-/Hinterrad-Bodenanregung fuer echtes Wellenlaufen ueber Whoops!
      const bumpF = bInfo.hasRelief ? Math.max(-5.5, Math.min(7.0, (frontGroundVz * 0.72 + groundVz * 0.28) * 0.36)) : 0;
      const bumpR = bInfo.hasRelief ? Math.max(-5.5, Math.min(7.0, (rearGroundVz * 0.72 + groundVz * 0.28) * 0.36)) : 0;

      // 3-Zonen-Federkennlinie: 0..65 % plueschig, 65..80 % straffer Mid-Stroke, 80..100 % hydraulischer Durchschlags-Konus!
      const progSpring = (u) => {
        if (u < 0.65) return 0.82 + 0.28 * (u / 0.65);
        if (u < 0.80) return 1.10 + 0.38 * ((u - 0.65) / 0.15);
        const ub = Math.min(1, (u - 0.80) / 0.20);
        return 1.48 + 2.60 * ub * ub;
      };
      const progDamp = (u, vel) => {
        const rebMul = vel < 0 ? 1.24 : 1.0;
        const botMul = (vel > 0 && u > 0.78) ? (1 + 1.80 * Math.min(1, (u - 0.78) / 0.22)) : 1.0;
        return rebMul * botMul;
      };

      const uF = Math.max(0, Math.min(1, M.forkComp / fTrav));
      const uR = Math.max(0, Math.min(1, M.rearComp / rTrav));
      const kF = 104 * stiff * progSpring(uF);
      const cF = 14.5 * Math.sqrt(stiff) * progDamp(uF, M.forkVel);
      const kR = 96 * stiff * progSpring(uR);
      const cR = 13.8 * Math.sqrt(stiff) * progDamp(uR, M.rearVel);
      const fAcc = kF * (fStatic - M.forkComp) - cF * M.forkVel + bumpF * 9.2 + whoopBad * 2.2;
      const rAcc = kR * (rStatic - M.rearComp) - cR * M.rearVel + bumpR * 8.6;
      M.forkVel += fAcc * sdt;
      M.rearVel += rAcc * sdt;
      M.forkComp += M.forkVel * sdt;
      M.rearComp += M.rearVel * sdt;
      if (M.forkComp < 0) { M.forkComp = 0; if (M.forkVel < 0) M.forkVel = 0; }
      else if (M.forkComp > fTrav) { M.forkComp = fTrav; if (M.forkVel > 0) M.forkVel *= -0.10; }
      if (M.rearComp < 0) { M.rearComp = 0; if (M.rearVel < 0) M.rearVel = 0; }
      else if (M.rearComp > rTrav) { M.rearComp = rTrav; if (M.rearVel > 0) M.rearVel *= -0.10; }
      M.forkDive = M.forkComp;
      M.rearSquat = M.rearComp;
    } else {
      const diveLean = 1 + 0.18 * leanFwd - 0.15 * leanBack;
      const diveZiel = Math.max(0, Math.min(P.forkTravel, (-axG / 1.25) * P.forkTravel * 0.92 * diveLean));
      M.forkDive += (diveZiel - M.forkDive) * Math.min(1, sdt * 16);
      const squatLean = 1 + 0.16 * leanBack - 0.12 * leanFwd;
      const squatZiel = Math.max(0, Math.min(0.068, (axG / 1.10) * 0.055 * squatLean));
      M.rearSquat += (squatZiel - M.rearSquat) * Math.min(1, sdt * 14);
      M.forkComp = M.forkDive;
      M.rearComp = M.rearSquat;
    }

    // Wheelie & Stoppie (Stoppie weiterhin AUSNAHMSLOS NUR bei aktivem Vorlehnen leanFwd > 0.22!)
    const wheelieSchwelle = Math.max(0.32, P.wheelieSchwelle + leanFwd * 0.48 - leanBack * 0.38);
    const stoppieSchwelle = Math.max(0.55, P.stoppieSchwelle - leanFwd * 0.42);
    let pitchZiel = 0;
    if (axG > wheelieSchwelle && absLean < 0.28 && M.gang <= (leanBack > 0.35 ? 3 : 2)) {
      pitchZiel = Math.min(isMx ? 0.44 : 0.38, (axG - wheelieSchwelle) * (0.46 + leanBack * 0.24));
    } else if (leanFwd > 0.22 && brIn > 0.35 && -axG > stoppieSchwelle && absLean < 0.22 && M.vx > 4.0) {
      const stoppieF = Math.min(1, (leanFwd - 0.22) / 0.78);
      pitchZiel = -Math.min(0.24, (-axG - stoppieSchwelle) * 0.32 * stoppieF);
    }
    // Whoops-Skimming & Sand-Surfen halten das Vorderrad federleicht ueber den Kuppen (nie Stoppie!)
    if (isMx && brIn < 0.15 && M.vx > 5.0 && pitchZiel >= 0) {
      const lightFront = Math.max(M.whoopSkim * 0.13, gripRes.sandSurf * 0.085);
      if (lightFront > pitchZiel) pitchZiel = lightFront;
    }
    const pAcc = 44 * (pitchZiel - M.wheelie) - 11 * M.wheelieRate;
    M.wheelieRate += pAcc * sdt;
    M.wheelie = Math.max(-0.26, Math.min(0.45, M.wheelie + M.wheelieRate * sdt));
    if (pitchZiel >= 0 && M.wheelie < 0 && leanFwd <= 0.22) {
      M.wheelie = 0;
      if (M.wheelieRate < 0) M.wheelieRate = 0;
    }

    // 10. 3D-Sprung-Erkennung am Absprung (echte ballistische Kuppenabloesung + Pre-Load Pop + Scrub + Lip-Carve Whip!)
    if (bInfo.hasRelief) {
      const bNext = vfMotoBodenInfo(VF.x, VF.y, VF.h, P, mxOpt);
      const slopeNow = bNext.slopeF;
      const slopeTanNow = Math.tan(Math.max(-0.85, Math.min(0.95, slopeNow)));
      // Spitzensteigung der Lippe ueber ~150 ms merken (sauberer Absprung an runden Tabletops & scharfen FMX-Lippen!)
      if (slopeNow > M.rampSlope) M.rampSlope = slopeNow;
      else M.rampSlope *= Math.exp(-sdt / 0.15);

      const vzGround = M.vx * slopeTanNow;
      // Echte Newton-Abloesung: sobald die Kuppe schneller abfaellt als g, verliert das Rad Bodenkontakt (kein Kleben am Tabletop!)
      // Beim sauberen Whoops-Skimming (hohe bumpRough + whoopSkim, kleine Wellen < 0.40 rad) bleibt das Hinterrad kraftschluessig ueber den Kuppen!
      const whoopHold = (isMx && M.bumpRough > 0.25 && M.whoopSkim > 0.15 && M.rampSlope < 0.40)
        ? Math.min(1, M.whoopSkim * 1.25) : 0;
      const vzBallistic = M.vz - g * sdt;
      const unloading = M.vx > 4.8 && (vzBallistic > vzGround + 0.02);
      const predVz = unloading ? vzBallistic : vzGround;
      const predZ = unloading ? (M.worldZ + M.vz * sdt - 0.5 * g * sdt * sdt) : bNext.zM;
      const droopGap = predZ - bNext.zM;
      const droopThresh = isMx ? (0.055 + whoopHold * 0.13) : 0.095;
      const crestBreak = M.vx > 5.0 && M.rampSlope > (0.11 + whoopHold * 0.28) && (slopeNow < M.rampSlope - 0.065);
      const dropOff = M.vx > 4.8 && (droopGap > droopThresh);
      const seatPop = isMx && M.preloadTimer > 0 && M.vx > 6.0 && M.rampSlope > 0.065 && slopeNow < M.rampSlope - 0.025;

      if (crestBreak || dropOff || seatPop) {
        const launchSlope = Math.max(slopeNow, M.rampSlope * 0.94);
        let baseVz = Math.max(predVz, M.vx * Math.tan(Math.max(0, Math.min(0.96, launchSlope))) * (dropOff ? 0.88 : 1.0));
        if (baseVz > (isMx ? 1.45 : 2.15) || droopGap > 0.12) {
          // SCRUB: starke Schraeglage (|lean| > 0.45) + Gewicht nach vorn (leanY > 0.30) -> -25 bis -35 % Hoehe!
          const isScrub = isMx && Math.abs(M.lean) > 0.45 && (M.leanY > 0.30 || rightGrip > 0.45);
          if (isScrub) {
            const scrubStr = Math.min(1, Math.max(0, (Math.abs(M.lean) - 0.45) / 0.35) * 0.65
              + Math.max(0, (M.leanY - 0.30) / 0.65, rightGrip * 0.7) * 0.35);
            const heightCut = 0.25 + 0.10 * scrubStr; // exakt 25%..35% weniger Sprunghoehe!
            baseVz *= Math.sqrt(Math.max(0.55, 1 - heightCut));
            M.scrubActive = 0.55 + 0.45 * scrubStr;
            const sg = Math.sign(M.lean || 1);
            M.whipRoll = sg * (0.58 + 0.28 * scrubStr);
            M.whipYaw = sg * (0.36 + 0.24 * scrubStr);
            M.whipYawVel = sg * (1.8 + 1.2 * scrubStr);
            M.whipRollVel = sg * (1.6 + 1.0 * scrubStr);
            M.preloadTimer = 0; M.preloadCharge = 0;
          } else {
            if (M.preloadTimer > 0 && M.preloadCharge > 0.10) {
              // PRE-LOAD / SEAT-BOUNCE: +18 bis +28 % zusaetzlicher Absprung-Pop!
              const popFrac = (0.18 + 0.10 * Math.min(1, M.preloadCharge)) * (P.preloadPop || 1.0);
              baseVz = baseVz * (1 + popFrac) + 0.45 * M.preloadCharge;
              M.preloadTimer = 0; M.preloadCharge = 0;
            }
            M.scrubActive = 0;
            // Lip-Carve-Impuls fuer muhelose 1-Stick- & Tastatur-MotoWhips direkt aus dem Absprung heraus!
            const carveSig = Math.abs(steerRoh) > 0.25 ? steerRoh : M.lipCarve;
            if (isMx && (Math.abs(carveSig) > 0.25 || Math.abs(M.lean) > 0.22)) {
              const agil0 = P.whipAgil || 1.0;
              const dir = Math.sign(Math.abs(carveSig) > 0.25 ? carveSig : M.lean);
              const mag = Math.min(1, Math.max(Math.abs(carveSig), Math.abs(M.lean) * 0.85));
              M.whipRoll = Math.max(-0.55, Math.min(0.55, M.lean * 0.55));
              M.whipYawVel = dir * (2.4 + 2.2 * mag) * agil0;
              M.whipRollVel = dir * (2.0 + 1.8 * mag) * agil0;
            }
          }
          M.airborne = true;
          M.airTime = 0;
          M.peakAirZ = 0;
          M.vz = baseVz;
          M.launchSlope = launchSlope;
          M.airPitch = Math.max(-0.45, Math.min(0.85, launchSlope + M.wheelie * 0.5));
          M.airPitchVel = 0;
          M.gasPrevAir = gasIn;
          M.worldZ = Math.max(bNext.zM + 0.02, predZ);
          M.airZ = Math.max(0, M.worldZ - bNext.zM);
        } else {
          M.worldZ = bNext.zM;
          M.vz = vzGround;
          M.airZ = 0;
        }
      } else if (unloading && droopGap > 0) {
        // Rad federt waehrend der Kuppen-Entlastung kurz durch den statischen Sag aus (noch kein voller Sprung!)
        M.worldZ = predZ;
        M.vz = predVz;
        M.airZ = droopGap;
      } else {
        M.worldZ = bNext.zM;
        M.vz = vzGround;
        M.airZ = 0;
      }
    } else {
      M.worldZ = 0;
      M.vz = 0;
      M.airZ = 0;
    }

    // 11. Fahrer-Haltung: Strasse (Hanging-Off + Knee-Down) vs. MX (Attack-Pose + Berm-Sitz + Inside Leg-Out!)
    const hangZiel = Math.max(-1, Math.min(1, (M.lean / Math.max(0.25, maxLeanRad * 0.85)) * 0.82 + steerCmd * 0.28 * speedBlend));
    M.hangOff += (hangZiel - M.hangOff) * Math.min(1, sdt * 7.5);
    if (isMx) {
      // MX: Stehende Attack-Position ueber Whoops/Wellen/Geraden, weiches Vor-auf-den-Tank-Setzen in Anliegerkurven!
      const inTurn = Math.max(0, Math.min(1, (absLean - 0.14) / 0.38 + M.bermLock * 0.42));
      const standZiel = Math.max(0.05, Math.min(1, 0.78 + M.bumpRough * 0.42 + M.whoopSkim * 0.20 - inTurn * 0.74 * (1 - M.bumpRough * 0.55) - M.preloadPeak * 0.48));
      M.standPose += (standZiel - M.standPose) * Math.min(1, sdt * 7.5);
      const legSitF = Math.max(0.15, 1 - M.standPose * 0.72);
      const legL = Math.max(0, Math.min(1, (-M.lean - 0.12) / 0.38)) * legSitF;
      const legR = Math.max(0, Math.min(1, ( M.lean - 0.12) / 0.38)) * legSitF;
      M.legOutL += (legL - M.legOutL) * Math.min(1, sdt * 11.0);
      M.legOutR += (legR - M.legOutR) * Math.min(1, sdt * 11.0);
      M.kneeL = 0; M.kneeR = 0;
    } else {
      M.standPose = 0;
      M.legOutL = 0; M.legOutR = 0;
      const kLZiel = Math.max(0, Math.min(1, (-M.hangOff - 0.14) / 0.62));
      const kRZiel = Math.max(0, Math.min(1, ( M.hangOff - 0.14) / 0.62));
      M.kneeL += (kLZiel - M.kneeL) * Math.min(1, sdt * 9.5);
      M.kneeR += (kRZiel - M.kneeR) * Math.min(1, sdt * 9.5);
    }

    // Rad-Drehung & Staub-/Dreck-Roost
    M.wheelRotF = (M.wheelRotF + M.vx * sdt / P.rV) % (Math.PI * 2);
    M.wheelRotR = (M.wheelRotR + M.vx * (1 + M.rearSlip * 0.55) * sdt / P.rH) % (Math.PI * 2);

    if ((M.rearSlip > 0.22 || M.roostBurst > 0 || (isMx && bInfo.source === 'mx' && M.vx > 8 && (bInfo.mat === 2 || M.bermLock > 0.35 || M.rearSlip > 0.12)))
      && typeof vfRauchSchritt === 'function') {
      vfRauchSchritt(sdt, Math.max(M.vx, M.roostBurst > 0 ? 14 : 0), true);
    }

    vfMxKameraUpdate(M, sdt, bInfo, isMx);
    M.gasAlt = gasIn; M.bremseAlt = brIn;
    vfMotoSyncApp(M, st, gasIn, brIn, skala);
  }

  // ---- Geglaettete MX-vs-ATV-Legends Verfolgerkamera-Dynamik (500 Hz) & Read-Only-Export vfMxKameraDaten() ----
  function vfMxKameraUpdate(M, sdt, bInfo, isMx) {
    const D = M.camDyn || (M.camDyn = { distAdd: 0, hochAdd: 0, fovAdd: 0, latOff: 0, pitchLag: 0, heaveLag: 0, groundSmoothZ: 0, groundSmoothInit: false });
    if (!isMx) {
      D.distAdd = 0; D.hochAdd = 0; D.fovAdd = 0; D.latOff = 0; D.pitchLag = 0; D.heaveLag = 0;
      return;
    }
    const s = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
    const zNow = (bInfo && typeof bInfo.zM === 'number') ? bInfo.zM : (M.groundZ || 0);
    if (!D.groundSmoothInit) { D.groundSmoothZ = zNow; D.groundSmoothInit = true; }
    const gTau = M.bumpRough > 0.25 ? 0.19 : 0.11;
    D.groundSmoothZ += (zNow - D.groundSmoothZ) * (1 - Math.exp(-sdt / gTau));

    // Gedampfte Feder-Masse fuer spuerbares Landungs-Eintauchen (heaveLag)
    const sagExcess = M.airborne ? 0 : Math.max(0, ((M.forkComp || 0) - 0.068 + (M.rearComp || 0) - 0.072) * 0.5);
    const dipTarget = Math.min(0.28, sagExcess * 0.72);
    const dipAcc = 34.0 * (dipTarget - M.camHeaveDip) - 10.5 * M.camHeaveVel;
    M.camHeaveVel += dipAcc * sdt;
    M.camHeaveDip = Math.max(-0.18, Math.min(0.36, M.camHeaveDip + M.camHeaveVel * sdt));

    const speedFrac = Math.max(0, Math.min(1, (M.vx || 0) / 34.0));
    const whipMag = Math.abs(M.whipYaw || 0);
    const rollMag = Math.abs(M.whipRoll || 0);

    // 1. distAdd (+0..+1.8 Welteinheiten): Speed + Airtime + MotoWhip Pullback
    const distT = Math.min(1.80,
      Math.pow(speedFrac, 1.30) * 0.65
      + (M.airborne ? Math.min(0.85, 0.24 + (M.airZ || 0) * 0.14 + (M.airTime || 0) * 0.22) : 0)
      + Math.min(0.45, whipMag * 0.34 + rollMag * 0.14));
    D.distAdd += (distT - D.distAdd) * (1 - Math.exp(-sdt / 0.22));

    // 2. hochAdd: leichtes Anheben im Sprung-Sinkflug, damit der Landehang immer im Bild bleibt!
    const descentLift = (M.airborne && (M.vz || 0) < -0.4)
      ? Math.min(1.15, (-(M.vz || 0) / 9.0) * 0.65 + Math.min(0.50, (M.airZ || 0) * 0.11))
      : 0;
    const hochT = Math.max(-0.15, Math.min(1.20, descentLift - speedFrac * 0.08));
    D.hochAdd += (hochT - D.hochAdd) * (1 - Math.exp(-sdt / 0.20));

    // 3. fovAdd (+0..+7°): dynamischer Tempo-, Downslope-Flow- & Berm-Exit-FOV-Boost!
    const flowKick = Math.min(1, (M.landFlowBoost || 0) * 1.6) * 1.7
      + Math.min(1, (M.bermExitBoost || 0) * 1.5) * (M.bermLock < 0.28 ? 0.9 : 0)
      + Math.min(1.4, whipMag * 1.15 + (M.airborne ? 0.45 : 0));
    const fovT = Math.max(0, Math.min(7.0, Math.pow(speedFrac, 1.32) * 4.2 + flowKick));
    D.fovAdd += (fovT - D.fovAdd) * (1 - Math.exp(-sdt / 0.25));

    // 4. latOff: weiche Berm- & Whip-Seitenfuehrung, damit das Bike dynamisch durch den Bildrahmen fliegt!
    const latM = M.airborne
      ? (-Math.sin(M.whipYaw || 0) * 0.48 - (M.whipRoll || 0) * 0.18)
      : (-M.hangOff * (0.28 + 0.16 * (M.bermLock || 0)) - M.lean * 0.16);
    const latT = Math.max(-1.25, Math.min(1.25, latM * s));
    D.latOff += (latT - D.latOff) * (1 - Math.exp(-sdt / 0.18));

    // 5. pitchLag & heaveLag: gedampftes vertikales Landungsgewicht & seidiges Whoops-Gleiten
    const heaveT = Math.max(-0.95, Math.min(0.95, ((D.groundSmoothZ - zNow) * 0.65 - M.camHeaveDip) * s));
    D.heaveLag += (heaveT - D.heaveLag) * (1 - Math.exp(-sdt / 0.08));

    const pitchT = M.airborne
      ? Math.max(-0.22, Math.min(0.22, Math.atan2(M.vz || 0, Math.max(8, M.vx || 0)) * 0.24))
      : Math.max(-0.18, Math.min(0.18, -M.camHeaveDip * 0.22 + (M.slopeF || 0) * 0.12));
    D.pitchLag += (pitchT - D.pitchLag) * (1 - Math.exp(-sdt / 0.18));
  }

  // Read-only Kamerazustand fuer MX-Bikes (verwendet von vfMotoKamera & optional 60d-virtuell.js / 60o-kamera.js)
  function vfMxKameraDaten() {
    const M = (typeof VF !== 'undefined' && VF) ? VF.moto : null;
    const active = !!(M && M.P && M.P.offroad);
    const D = (active && M.camDyn) ? M.camDyn : null;
    return {
      active,
      appliedInMotoKam: true,
      distAdd: D ? D.distAdd : 0,
      hochAdd: D ? D.hochAdd : 0,
      fovAdd: D ? D.fovAdd : 0,
      latOff: D ? D.latOff : 0,
      pitchLag: D ? D.pitchLag : 0,
      heaveLag: D ? D.heaveLag : 0,
    };
  }

  function vfMotoSyncApp(M, st, gasIn, brIn, skala) {
    const P = M.P;
    VF.ax = M.ax;
    VF.ay = M.ay;
    VF.lenkWinkel = M.steerHead;
    VF.raddreh = M.wheelRotR;
    VF.pitch = M.airborne ? M.airPitch : (M.wheelie - M.forkDive * 0.35);
    if (!VF.feder) VF.feder = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 };
    VF.feder.z = M.rearSquat * 0.4 + M.forkDive * 0.4;
    VF.feder.th = M.forkDive * 0.55 - M.rearSquat * 0.45 - M.wheelie;
    VF.feder.ph = M.lean;
    if (st) {
      const sk = skala || ((((VF.frei && VF.frei.massstab > 0) || VF.rallye) ? TACHO_SCALE : REAL_SCALE) / 3.6);
      const steht = Math.abs(M.vx) < 0.05 && gasIn < 0.02 && !M.airborne;
      st.speedKmh = steht ? 0 : (M.vx / Math.max(1e-6, sk));
      st.currentGear = Math.max(0, (M.gang || 1) - 1);
      st.gear = M.gang;
      st.rpm = M.rpm;
      st.rpmFrac = M.rpmFrac;
      if (st.driveMode === 'neutral') st.neutralRpm = M.rpmFrac;
      st.engineLoad = M.schaltT > 0 ? 0.05 : Math.max(0, Math.min(1, gasIn));
      st.isShifting = M.schaltT > 0;
      st.shiftLeft = M.schaltT;
      st.onLimiter = M.rpm >= P.begrenzer * 0.995;
      const topKmh = (typeof physEngine !== 'undefined' && physEngine && physEngine.config && physEngine.config.topSpeedKmh) || 4;
      st.virtualSpeed = Math.abs(st.speedKmh) / Math.max(0.5, topKmh);
      st.gLong = st.gLongV = Math.max(-2, Math.min(2, M.ax / 9.81));
      st.gLat = Math.max(-2.5, Math.min(2.5, M.ay / 9.81));
      st.rearSlip = M.rearSlip;
    }
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.outputs) {
      if (!physEngine.outputs.lights) physEngine.outputs.lights = {};
      physEngine.outputs.lights.brake = brIn > 0.08 || M.rearBrake > 0.2;
    }
  }

  // ---- Exakte 3D-2-Knochen-Arm-IK: Haende bleiben zu 100 % am drehenden Lenkergriff! ----
  function vfMotoPt(m, p) {
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
  }
  function vfMotoDir(m, d) {
    return [
      m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
      m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
      m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
    ];
  }
  function vfMotoNorm(v, fb) {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : (fb || [0, 1, 0]);
  }
  function vfMotoCross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function vfMotoBasis(dir, pole) {
    const y = vfMotoNorm(dir, [0, 0, 1]);
    const dp = pole[0] * y[0] + pole[1] * y[1] + pole[2] * y[2];
    const z = vfMotoNorm([pole[0] - y[0] * dp, pole[1] - y[1] * dp, pole[2] - y[2] * dp], [0, -1, 0]);
    const x = vfMotoCross(y, z);
    return [x, y, z];
  }
  function vfMotoSegMat(p0, b0, p1, b1) {
    const x0 = b0[0], y0 = b0[1], z0 = b0[2], x1 = b1[0], y1 = b1[1], z1 = b1[2];
    const r00 = x1[0] * x0[0] + y1[0] * y0[0] + z1[0] * z0[0];
    const r10 = x1[1] * x0[0] + y1[1] * y0[0] + z1[1] * z0[0];
    const r20 = x1[2] * x0[0] + y1[2] * y0[0] + z1[2] * z0[0];
    const r01 = x1[0] * x0[1] + y1[0] * y0[1] + z1[0] * z0[1];
    const r11 = x1[1] * x0[1] + y1[1] * y0[1] + z1[1] * z0[1];
    const r21 = x1[2] * x0[1] + y1[2] * y0[1] + z1[2] * z0[1];
    const r02 = x1[0] * x0[2] + y1[0] * y0[2] + z1[0] * z0[2];
    const r12 = x1[1] * x0[2] + y1[1] * y0[2] + z1[1] * z0[2];
    const r22 = x1[2] * x0[2] + y1[2] * y0[2] + z1[2] * z0[2];
    const tx = p1[0] - (r00 * p0[0] + r01 * p0[1] + r02 * p0[2]);
    const ty = p1[1] - (r10 * p0[0] + r11 * p0[1] + r12 * p0[2]);
    const tz = p1[2] - (r20 * p0[0] + r21 * p0[1] + r22 * p0[2]);
    return new Float32Array([r00, r10, r20, 0, r01, r11, r21, 0, r02, r12, r22, 0, tx, ty, tz, 1]);
  }
  function vfMotoArmIK(bikeW, torsoLoc, forkLoc, S0, E0, W0, elbowUp) {
    const u0 = [E0[0] - S0[0], E0[1] - S0[1], E0[2] - S0[2]];
    const v0 = [W0[0] - E0[0], W0[1] - E0[1], W0[2] - E0[2]];
    const l1 = Math.hypot(u0[0], u0[1], u0[2]);
    const l2 = Math.hypot(v0[0], v0[1], v0[2]);
    if (l1 < 0.05 || l2 < 0.05) return null;
    const d0Vec = [W0[0] - S0[0], W0[1] - S0[1], W0[2] - S0[2]];
    const d0Hat = vfMotoNorm(d0Vec, [0, 0, 1]);
    const uDotD0 = u0[0] * d0Hat[0] + u0[1] * d0Hat[1] + u0[2] * d0Hat[2];
    const pole0 = vfMotoNorm([u0[0] - d0Hat[0] * uDotD0, u0[1] - d0Hat[1] * uDotD0, u0[2] - d0Hat[2] * uDotD0], [S0[0] >= 0 ? 0.65 : -0.65, -0.74, -0.15]);

    const S1 = vfMotoPt(torsoLoc, S0);
    const W1 = vfMotoPt(forkLoc, W0);
    const dVec = [W1[0] - S1[0], W1[1] - S1[1], W1[2] - S1[2]];
    const dRaw = Math.hypot(dVec[0], dVec[1], dVec[2]);
    const dHat = dRaw > 1e-5 ? [dVec[0] / dRaw, dVec[1] / dRaw, dVec[2] / dRaw] : d0Hat;
    const d = Math.max(Math.abs(l1 - l2) + 0.012, Math.min((l1 + l2) * 0.996, dRaw));

    let poleBase = pole0;
    if (elbowUp && elbowUp > 0) {
      // Athletische Pro-MX-Attack-Position (kein Chicken-Wing!):
      // Ellbogen kompakt hinter & leicht ueber den Griffen, Oberarme sauber nach unten-aussen (~-30°)!
      const sgn = S0[0] >= 0 ? 1 : -1;
      const atk = Math.max(0, Math.min(1, elbowUp));
      poleBase = vfMotoNorm([sgn * (0.18 + 0.08 * atk), -0.68 + 0.14 * atk, -0.66], pole0);
    }
    const poleRot = vfMotoDir(torsoLoc, poleBase);
    const prDot = poleRot[0] * dHat[0] + poleRot[1] * dHat[1] + poleRot[2] * dHat[2];
    const pPerp = vfMotoNorm([poleRot[0] - dHat[0] * prDot, poleRot[1] - dHat[1] * prDot, poleRot[2] - dHat[2] * prDot], pole0);

    const a = (l1 * l1 + d * d - l2 * l2) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const E1 = [S1[0] + dHat[0] * a + pPerp[0] * h, S1[1] + dHat[1] * a + pPerp[1] * h, S1[2] + dHat[2] * a + pPerp[2] * h];

    const u1 = [E1[0] - S1[0], E1[1] - S1[1], E1[2] - S1[2]];
    const v1 = [W1[0] - E1[0], W1[1] - E1[1], W1[2] - E1[2]];
    // Hand bleibt bei extremer Streckung immer exakt am Lenkergriff W1!
    const v1Len = Math.hypot(v1[0], v1[1], v1[2]) || l2;
    const E1Fore = dRaw > (l1 + l2) * 0.996
      ? [W1[0] - (v1[0] / v1Len) * l2, W1[1] - (v1[1] / v1Len) * l2, W1[2] - (v1[2] / v1Len) * l2]
      : E1;

    const upperLoc = vfMotoSegMat(S0, vfMotoBasis(u0, pole0), S1, vfMotoBasis(u1, pPerp));
    const foreLoc  = vfMotoSegMat(E0, vfMotoBasis(v0, pole0), E1Fore, vfMotoBasis(v1, pPerp));
    return {
      upperW: vfMal(bikeW, upperLoc),
      foreW:  vfMal(bikeW, foreLoc),
    };
  }

  // ---- Pro Bild: 3D-Matrizen fuer Schraeglage, 300-mm-Gabel, Schwingen-Pivot, MotoWhips, Attack-Pose, Leg-Out & 2-Bone-Arm-IK ----
  // OmegaSim-Achsen (+X links, +Y oben, +Z vorn):
  //   vfRz(a): a > 0 kippt Motorrad nach RECHTS (+lean)
  //   vfRx(a): a < 0 hebt Nase (Wheelie / Air-Pitch hoch), a > 0 taucht Nase
  //   vfRy(a): a > 0 dreht Nase nach LINKS (+X); a < 0 nach RECHTS (-X)
  function vfMotoBild() {
    const M = VF.moto, mod = VF.modell;
    if (!M || !mod || !mod.meta || !mod.meta.motorrad || !mod.meta.moto) return;
    const rig = mod.meta.moto;
    const P = M.P;
    const isMx = !!P.offroad;
    const s = VF_EINHEITEN_JE_M;

    // 1. Motorrad-Gesamtlage: am Boden um Reifen-Aufstandspunkt, in der Luft frei um den Schwerpunkt (MotoWhips + Backflip!)
    let bikeW;
    const airZM = Math.max(0, M.airZ || 0);
    if (M.airborne || airZM > 0.015) {
      const Hz = typeof vfHzSpieler === 'function' ? vfHzSpieler() : { z: 0 };
      const th = Math.PI - (VF.h || 0) * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
      const airBase = [c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, VF.x, Hz.z + airZM * s, VF.y, 1];
      const cgY = P.cgH || 0.62;
      bikeW = vfKette(
        airBase,
        vfS(s, s, s),
        vfT(0, cgY, 0),
        vfRy(-M.whipYaw),
        vfRz(M.lean + M.whipRoll),
        vfRx(-M.airPitch),
        vfT(0, -cgY, 0)
      );
    } else {
      const lage = vfMal(vfLage(VF.x, VF.y, VF.h), vfS(s, s, s));
      const contactShiftX = -Math.sin(M.lean) * 0.048;
      const sagRefF = isMx ? 0.068 : 0.0;
      const sagRefR = isMx ? 0.072 : 0.0;
      const dF = (M.forkDive || 0) - sagRefF;
      const dR = (M.rearSquat || 0) - sagRefR;
      const pitchRad = isMx ? ((dF - dR) * 0.56 - M.wheelie) : ((dF * 0.42 - dR * 0.35) - M.wheelie);
      const zPivot = M.wheelie > 0.01 ? rig.rearAxle[2] : (M.wheelie < -0.01 ? rig.frontAxle[2] : 0.0);
      const bodyDrop = isMx ? (dF * 0.46 + dR * 0.48) : (M.forkDive * 0.25 + M.rearSquat * 0.25);
      bikeW = vfKette(
        lage,
        vfT(contactShiftX, 0, zPivot),
        vfRy(-M.whipYaw * 0.65),
        vfRz(M.lean + M.whipRoll * 0.5),
        vfRx(pitchRad),
        vfT(-contactShiftX, -bodyDrop, -zPivot)
      );
    }
    mod.motoW = bikeW;

    // 2. Lenkbare Telegabel um echte Lenkkopfachse (inkl. Cross-Up in der Luft + 1:1 VR-Cockpit-Sync!)
    const sh = rig.steerHead, rake = (rig.rakeDeg || P.rakeDeg || 26) * Math.PI / 180;
    const forkLoc = vfKette(
      vfT(sh[0], sh[1], sh[2]),
      vfRx(-rake),
      vfRy(-M.steerHead),   // +steerHead = rechts -> -vfRy
      vfRx(rake),
      vfT(-sh[0], -sh[1], -sh[2])
    );
    const forkSteer = vfMal(bikeW, forkLoc);
    mod.motoForkW = forkSteer;

    // 3. Vorder- & Hinterrad (+ animierte MX-Hinterradschwinge um swingarmPivot!)
    const fa = rig.frontAxle, ra = rig.rearAxle;
    const sagRefF = isMx ? 0.068 : 0.0;
    const sagRefR = isMx ? 0.072 : 0.0;
    const forkDisp = isMx ? ((M.forkComp || 0) - sagRefF) : (M.forkDive || 0);
    const diveDy = forkDisp * Math.cos(rake), diveDz = -forkDisp * Math.sin(rake);
    const wheelFW = vfKette(
      forkSteer,
      vfT(fa[0], fa[1] + diveDy, fa[2] + diveDz),
      vfRx(M.wheelRotF),
      vfT(-fa[0], -fa[1], -fa[2])
    );

    let swingarmW = null;
    let wheelRW;
    if (Array.isArray(rig.swingarmPivot) && rig.swingarmPivot.length === 3) {
      const swP = rig.swingarmPivot;
      const swLen = Math.max(0.28, Math.hypot(ra[1] - swP[1], ra[2] - swP[2]));
      const rearDisp = (M.rearComp || 0) - sagRefR;
      const swAng = Math.max(-0.42, Math.min(0.46, rearDisp / swLen));
      swingarmW = vfKette(
        bikeW,
        vfT(swP[0], swP[1], swP[2]),
        vfRx(swAng),         // +swAng hebt hintere Achse (dz < 0) beim Einfedern, -swAng droop in der Luft!
        vfT(-swP[0], -swP[1], -swP[2])
      );
      wheelRW = vfKette(
        swingarmW,
        vfT(ra[0], ra[1], ra[2]),
        vfRx(M.wheelRotR),
        vfT(-ra[0], -ra[1], -ra[2])
      );
    } else {
      const rDisp = isMx ? ((M.rearComp || 0) - sagRefR) * 0.85 : (M.rearSquat * 0.65);
      wheelRW = vfKette(
        bikeW,
        vfT(ra[0], ra[1] + rDisp, ra[2]),
        vfRx(M.wheelRotR),
        vfT(-ra[0], -ra[1], -ra[2])
      );
    }

    // 4. Artikulierter 9-Teile-3D-Fahrer: Strasse (Hanging-Off, Tuck, Knee-Down) vs. MX (Attack-Pose, Berm-Sitz, Leg-Out & Whip-Counter-Lean!)
    const susAbsorb = (isMx && !M.airborne)
      ? Math.max(-0.022, Math.min(0.055, (((M.forkComp || 0) - sagRefF) + ((M.rearComp || 0) - sagRefR)) * 0.14))
      : 0;
    const airWhipShift = (isMx && M.airborne)
      ? Math.max(-0.095, Math.min(0.095, M.hangOff * 0.088))
      : (M.hangOff * 0.044);
    const hShiftX = isMx ? airWhipShift : (-M.hangOff * P.riderHangMax);
    const hShiftY = isMx ? (-Math.abs(M.hangOff) * 0.013 - susAbsorb) : (-Math.abs(M.hangOff) * 0.035);
    const standPoseMx = isMx ? Math.max(0, Math.min(1, M.standPose || 0)) : 0;
    const standRel = isMx ? (standPoseMx - 0.45) : 0;
    const sitBerm = isMx && !M.airborne ? Math.max(0, Math.min(1, (0.55 - standPoseMx) / 0.50)) : 0;
    const standY = isMx ? (standRel * 0.058) : 0;
    // Im Attack-Stand Huefte leicht zurueck ueber den Rasten, im Anlieger geschmeidig nach vorn auf den Tank!
    const standZ = isMx ? (-0.042 - standRel * 0.052 + sitBerm * 0.048) : 0;
    const pelvP = rig.pelvisPivot, torP = rig.torsoPivot, neckP = rig.neckPivot;
    const hipL = rig.hipL, hipR = rig.hipR;

    const pelvShiftZ = (M.leanY || 0) * 0.036 + standZ;
    const pelvisW = vfKette(
      bikeW,
      vfT(pelvP[0] + hShiftX, pelvP[1] + hShiftY + standY, pelvP[2] + pelvShiftZ),
      vfRz(isMx ? (-M.hangOff * (M.airborne ? 0.16 : 0.09)) : (M.hangOff * 0.16)),
      vfT(-pelvP[0], -pelvP[1], -pelvP[2])
    );

    const leanBackVis = Math.max(0, -(M.leanY || 0));
    const leanFwdVis = Math.max(0, M.leanY || 0);
    const tuckPitch = isMx
      ? (0.04 + M.tuck * 0.12 + standRel * 0.10 + leanFwdVis * 0.12 - leanBackVis * 0.20 + susAbsorb * 0.85)
      : (M.tuck * 0.40 - leanBackVis * 0.22 - Math.max(0, -M.ax / 9.81) * 0.06 * (1 - leanFwdVis));
    const torsoShiftY = isMx
      ? (hShiftY + standY * 0.92 - leanFwdVis * 0.020 + leanBackVis * 0.022 - M.tuck * 0.014)
      : (hShiftY - M.tuck * 0.052 + leanBackVis * 0.032);
    const torsoShiftZ = isMx
      ? (standZ + leanFwdVis * 0.034 - leanBackVis * 0.052 + M.tuck * 0.016)
      : (M.tuck * 0.042 - leanBackVis * 0.045);
    const torsoRoll = isMx
      ? (-M.hangOff * (M.airborne ? 0.30 : 0.18) - (M.airborne ? (M.whipRoll || 0) * 0.16 : 0))
      : (M.hangOff * 0.30);
    const torsoYaw = (isMx && M.airborne) ? Math.max(-0.24, Math.min(0.24, (M.whipYaw || 0) * 0.22)) : 0;
    const torsoLoc = vfKette(
      vfT(torP[0] + hShiftX * 1.08, torP[1] + torsoShiftY, torP[2] + torsoShiftZ),
      vfRy(torsoYaw),
      vfRz(torsoRoll),
      vfRx(tuckPitch),
      vfT(-torP[0], -torP[1], -torP[2])
    );
    const torsoW = vfMal(bikeW, torsoLoc);

    const totalTorsoRoll = M.lean + M.whipRoll * 0.65 + torsoRoll;
    const headCounterRoll = -totalTorsoRoll * 0.58;
    const apexYaw = -M.hangOff * 0.24 + M.whipYaw * 0.58 - torsoYaw * 0.5;
    const headPitchUp = -tuckPitch * 0.72;
    const headW = vfKette(
      torsoW,
      vfT(neckP[0], neckP[1], neckP[2]),
      vfRy(apexYaw),
      vfRz(headCounterRoll),
      vfRx(headPitchUp),
      vfT(-neckP[0], -neckP[1], -neckP[2])
    );

    let legLW, legRW;
    if (isMx) {
      // MX: Innenbein natuerlich nach vorn-aussen Richtung Vorderachse (Leg-Out!), bei MotoWhips drueckt Aussenstiefel auf die Raste!
      const lOutL = M.legOutL || 0, lOutR = M.legOutR || 0;
      const whipLegBias = M.airborne ? Math.max(-1, Math.min(1, (M.whipRoll || 0) * 0.95 + (M.whipYaw || 0) * 0.45)) : 0;
      const pushL = Math.max(0, whipLegBias) * 0.10;   // Bike kippt rechts -> linker (Aussen-)Stiefel drueckt Raste!
      const pushR = Math.max(0, -whipLegBias) * 0.10;  // Bike kippt links -> rechter (Aussen-)Stiefel drueckt Raste!
      legLW = vfKette(
        bikeW,
        vfT(hipL[0] + hShiftX * 0.88 + lOutL * 0.032, hipL[1] + hShiftY + standY * 0.82 - pushL * 0.22, hipL[2] + pelvShiftZ * 0.85 + lOutL * 0.072),
        vfRy(lOutL * 0.16),
        vfRz(lOutL * 0.13 + pushL * 0.45),
        vfRx(-lOutL * 0.62 + pushL * 0.55),
        vfT(-hipL[0], -hipL[1], -hipL[2])
      );
      legRW = vfKette(
        bikeW,
        vfT(hipR[0] + hShiftX * 0.88 - lOutR * 0.032, hipR[1] + hShiftY + standY * 0.82 - pushR * 0.22, hipR[2] + pelvShiftZ * 0.85 + lOutR * 0.072),
        vfRy(-lOutR * 0.16),
        vfRz(-lOutR * 0.13 - pushR * 0.45),
        vfRx(-lOutR * 0.62 + pushR * 0.55),
        vfT(-hipR[0], -hipR[1], -hipR[2])
      );
    } else {
      const kMax = (P.kneeOutMaxDeg || 38) * Math.PI / 180;
      legLW = vfKette(
        bikeW,
        vfT(hipL[0] + hShiftX * 0.85, hipL[1] + hShiftY, hipL[2]),
        vfRy(M.kneeL * kMax * 0.55),
        vfRz(-M.kneeL * kMax * 0.78),
        vfT(-hipL[0], -hipL[1], -hipL[2])
      );
      legRW = vfKette(
        bikeW,
        vfT(hipR[0] + hShiftX * 0.85, hipR[1] + hShiftY, hipR[2]),
        vfRy(-M.kneeR * kMax * 0.55),
        vfRz(M.kneeR * kMax * 0.78),
        vfT(-hipR[0], -hipR[1], -hipR[2])
      );
    }

    // 5. Exakte 2-Knochen-Arm-IK fuer linke & rechte Ober-/Unterarme + Haende (MX mit kompaktem Pro-Attack-Pole!)
    const elbowUp = isMx ? (0.25 + 0.75 * standPoseMx) : 0;
    const armL = (rig.shoulderL && rig.elbowL && rig.wristL)
      ? vfMotoArmIK(bikeW, torsoLoc, forkLoc, rig.shoulderL, rig.elbowL, rig.wristL, elbowUp) : null;
    const armR = (rig.shoulderR && rig.elbowR && rig.wristR)
      ? vfMotoArmIK(bikeW, torsoLoc, forkLoc, rig.shoulderR, rig.elbowR, rig.wristR, elbowUp) : null;

    // Alle animierten Teile in M.animW (auf voll + LOD!) eintragen
    const setMap = (sub) => {
      if (!sub || !sub.aufbauTeile) return;
      const map = mod.animW || (mod.animW = new Map());
      const forkSet = rig.forkParts || [];
      const swSet = rig.swingarmParts || (rig.swingarmPart ? [rig.swingarmPart] : []);
      for (const t of sub.aufbauTeile) {
        const n = t.name;
        if (forkSet.indexOf(n) >= 0) map.set(t, forkSteer);
        else if (swingarmW && swSet.indexOf(n) >= 0) map.set(t, swingarmW);
        else if (n === rig.frontWheel) map.set(t, wheelFW);
        else if (n === rig.rearWheel) map.set(t, wheelRW);
        else if (n === rig.pelvisPart) map.set(t, pelvisW);
        else if (n === rig.torsoPart) map.set(t, torsoW);
        else if (n === rig.headPart) map.set(t, headW);
        else if (n === rig.legLPart) map.set(t, legLW);
        else if (n === rig.legRPart) map.set(t, legRW);
        else if (armL && n === rig.upperArmLPart) map.set(t, armL.upperW);
        else if (armL && n === rig.forearmLPart) map.set(t, armL.foreW);
        else if (armR && n === rig.upperArmRPart) map.set(t, armR.upperW);
        else if (armR && n === rig.forearmRPart) map.set(t, armR.foreW);
        else map.set(t, bikeW);
      }
      if (sub.glasTeile) {
        for (const t of sub.glasTeile) {
          if (forkSet.indexOf(t.name) >= 0) map.set(t, forkSteer);
          else map.set(t, bikeW);
        }
      }
    };
    mod.animW = new Map();
    setMap(mod);
    if (mod.lod) setMap(mod.lod);
  }

  // ---- Motorrad-Kameras (Helm-Kamera mit Horizont-Stabilisierung + cinematische MX-Whip-Verfolgerkamera) ----
  function vfMotoKamera(id, fx, fz, dt) {
    const M = VF.moto;
    if (!M) return null;
    const s = VF_EINHEITEN_JE_M;
    const lx = fz, lz = -fx;   // +X Modell (links) in Weltkoordinaten
    const rx = -fz, rz = fx;   // -X Modell (rechts) in Weltkoordinaten
    const airS = Math.max(0, M.airZ || 0) * s;

    // 1. Helm- / Cockpit-Ansicht (folgt Hanging-Off, Tuck, Attack-Pose & Sprunghoehe airZ + stabilem Horizont!)
    if (id === 'cockpit' || id === 'haube') {
      const P = M.P;
      const isHood = (id === 'haube');
      const ckEye = (!isHood && VF.modell && VF.modell.vrCockpit && VF.modell.vrCockpit.meta && Array.isArray(VF.modell.vrCockpit.meta.vr_eye))
        ? VF.modell.vrCockpit.meta.vr_eye : null;
      const eyeY = ckEye ? (ckEye[1] - 0.025) : 1.38;
      const eyeZ = ckEye ? (ckEye[2] - 0.075) : -0.02;
      const leanBackCam = Math.max(0, -(M.leanY || 0));
      const isMxCam = !!(P && P.offroad);
      const standCamY = isMxCam ? (((M.standPose || 0) - 0.45) * 0.055) : 0;
      const baseY = isHood ? 1.18 : (eyeY + standCamY - M.tuck * (isMxCam ? 0.06 : 0.14) + leanBackCam * 0.06);
      const baseZ = isHood ? 0.30 : (eyeZ + M.tuck * (isMxCam ? 0.05 : 0.12) - leanBackCam * 0.06);
      const baseX = isHood ? 0.0 : (isMxCam ? (M.hangOff * 0.055) : (-M.hangOff * P.riderHangMax * 1.25));
      const cL = Math.cos(M.lean), sL = Math.sin(M.lean);
      const xLoc = baseX * cL - baseY * sL;
      const yLoc = Math.max(0.42, baseX * sL + baseY * cL);
      const zLoc = baseZ;
      const auge = [
        VF.x + (lx * xLoc + fx * zLoc) * s,
        yLoc * s + airS,
        VF.y + (lz * xLoc + fz * zLoc) * s,
      ];
      const apexRad = M.hangOff * 0.085 + (M.whipYaw || 0) * 0.14;
      const rB = VF.h * Math.PI / 180 + apexRad;
      const bFx = Math.sin(rB), bFz = -Math.cos(rB);
      const camRoll = Math.max(-0.52, Math.min(0.52, M.lean * (isHood ? 0.65 : (isMxCam ? 0.46 : 0.56)) + (M.whipRoll || 0) * 0.22));
      const basePitch = isHood ? 0.085 : (isMxCam ? 0.235 : 0.178);
      const sinkt = Math.tan(basePitch - M.wheelie * 0.45 - (M.airPitch || 0) * 0.28 + M.forkDive * 0.25) * 30;
      const kc = {
        auge,
        ziel: [auge[0] + bFx * 30, auge[1] - sinkt, auge[2] + bFz * 30],
        oben: [rx * Math.sin(camRoll), Math.cos(camRoll), rz * Math.sin(camRoll)],
        fov: isHood ? 72 : (72 + Math.min(8, (M.vx * 3.6) / 28)),
        nah: 0.05,
      };
      VF.kam = kc.auge;
      return kc;
    }

    // 2. Verfolger-Kameras ('verfolger' / 'nah' / 'naeher') - MX nutzt dynamische MX-vs-ATV-Legends-Kameradaten!
    if (id === 'verfolger' || id === 'nah' || id === 'naeher') {
      const nah = id === 'nah', naeher = id === 'naeher';
      const isMxCam = !!(M.P && M.P.offroad);
      const vor = (naeher ? 5.0 : nah ? 6.5 : 8.0) * s;
      const apexBlick = M.hangOff * (isMxCam ? 0.12 : 0.14);
      const rK = VF.h * Math.PI / 180 + apexBlick;
      const fxK = Math.sin(rK), fzK = -Math.cos(rK);
      let hinten, hoehe, zielH, seitOff, fovVal, chaseRoll;
      if (isMxCam) {
        const mxCam = vfMxKameraDaten();
        hinten  = (naeher ? 2.55 : nah ? 3.25 : 3.95) * s + mxCam.distAdd;
        hoehe   = (naeher ? 1.36 : nah ? 1.54 : 1.72) * s + airS * 0.90 + mxCam.hochAdd + mxCam.heaveLag;
        zielH   = (naeher ? 1.00 : nah ? 1.06 : 1.12) * s + airS * 0.96 + mxCam.heaveLag * 0.35 + mxCam.pitchLag * vor * 0.35;
        seitOff = mxCam.latOff;
        fovVal  = (naeher ? 62 : nah ? 58 : 56) + mxCam.fovAdd;
        chaseRoll = M.lean * 0.14 + (M.bermLock || 0) * (-Math.sign(M.slopeR || 0) * Math.min(0.10, Math.abs(M.slopeR || 0) * 0.18));
      } else {
        const whipZoom = Math.min(0.95, Math.abs(M.whipYaw || 0) * 0.55 + (M.airborne ? 0.35 : 0));
        hinten  = ((naeher ? 2.55 : nah ? 3.25 : 4.05) + whipZoom * 0.65) * s;
        hoehe   = (naeher ? 1.38 : nah ? 1.56 : 1.76) * s + airS * 0.88;
        zielH   = (naeher ? 1.00 : nah ? 1.06 : 1.12) * s + airS * 0.96;
        seitOff = -M.hangOff * 0.24 * s;
        fovVal  = (naeher ? 62 : nah ? 58 : 56) + Math.min(6, whipZoom * 4);
        chaseRoll = M.lean * 0.18;
      }
      const sollRel = [-fxK * hinten + lx * seitOff, hoehe, -fzK * hinten + lz * seitOff];
      const tau = naeher ? 0.06 : nah ? 0.08 : 0.12;
      const a = 1 - Math.exp(-Math.max(0, dt || 0.016) / tau);
      VF.kamRel = (VF.kam && VF.kamRel) ? VF.kamRel.map((q, i) => q + (sollRel[i] - q) * a) : sollRel;
      VF.kam = [VF.x + VF.kamRel[0], VF.kamRel[1], VF.y + VF.kamRel[2]];
      return {
        auge: VF.kam,
        ziel: [VF.x + fxK * vor, zielH, VF.y + fzK * vor],
        oben: [rx * Math.sin(chaseRoll), Math.cos(chaseRoll), rz * Math.sin(chaseRoll)],
        fov: fovVal,
        nah: 0.2,
      };
    }
    return null;
  }
