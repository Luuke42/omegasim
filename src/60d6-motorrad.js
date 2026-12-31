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
      clutchBurst: 1.20,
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
      preloadPop: 1.12,
      sxStiff: 1.22,
      clutchBurst: 1.25,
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
      whipAgil: 1.30,
      preloadPop: 1.14,
      sxStiff: 0.96,
      clutchBurst: 1.34,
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

  // Motor-Drehmomentkurve: klassischer 4-Takt-Motorradmotor vs. linearer 450F-Traktorzug,
  // bissiges Factory-SX-Mapping und explosiver 125er 2-Takt-Resonanz-Kick!
  function vfMotoMoment(rpmFrac, P) {
    const u = Math.max(0, Math.min(1.08, rpmFrac));
    const k = (P && P.twoStroke)
      ? [0.22, 0.28, 0.37, 0.50, 0.74, 0.99, 1.12, 1.09, 0.96, 0.64]
      : (P && P.offroad && (P.sxStiff || 1) > 1.1)
        ? [0.60, 0.76, 0.90, 0.98, 1.03, 1.04, 1.00, 0.93, 0.84, 0.68]
        : (P && P.offroad)
          ? [0.72, 0.84, 0.94, 0.99, 1.02, 1.00, 0.95, 0.88, 0.79, 0.65]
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
      launchVz: 0,          // m/s vertikale Absprunggeschwindigkeit (fuer Backflip-/Big-Air-Freigabe!)
      lipCarve: 0,          // -1..+1 gemerkter Lippen-Carve-Impuls fuer muhelose 1-Stick/Tastatur-Whips!
      preloadPeak: 0,       // 0..1 maximale Vorspannung vor der Lippe
      preloadWindow: 0,     // s Zeitfenster nach dem Einfedern
      preloadCharge: 0,     // 0..1 gespeicherter Pre-Load-Pop
      preloadTimer: 0,      // s gueltig nach dem Hochschnellen
      preloadPopVis: 0,     // 0..1 sichtbare Fahrer-Streckung beim Absprung nach Pre-Load
      fmxRampMem: 0,        // s Erinnerung an FMX-Stahlrampe (mat===4) fuer sauberen 38°-44°-Lippenabsprung
      scrubActive: 0,       // 0..1 aktiver Scrub am Absprung
      whipYaw: 0,           // rad Heck-Gierwinkel in der Luft (bis +-84 Grad!)
      whipYawVel: 0,
      whipRoll: 0,          // rad Flachlegen / Tilting in der Luft (bis +-76 Grad!)
      whipRollVel: 0,
      airPitch: 0,          // rad Nickwinkel in der Luft (volle 360°-Backflips & Frontflips auf grossen Spruengen!)
      airPitchVel: 0,
      airFlipTotal: 0,      // rad kumulierte Rotation im aktuellen Sprung (fuer Stomp-Bonus bei 360°!)
      frontBrake: 0,        // 0..1 Vorderradbremse (R1 / L2)
      crossUp: 0,           // rad Gegen-Einschlag des Vorderrads in Flugrichtung (Cross-Up!)
      revTapCool: 0,
      snapPulse: 0,         // 0..1 aktiver Rev-Tap-Gyro-Rueckschnapper
      landZone: 0,          // 1 = Butter-Plush (<22°), 2 = Whip-Slide-Catch (22-50°), 3 = Bottom-Out (>50°)
      landTwitch: 0,        // rad kurzer Lenker-Zuck bei Zone 2/3 Landung
      landFlowBoost: 0,     // s Downslope-Flow-Schub nach sauberer Zone-1-Landung
      bottomOut: 0,         // 0..1 Durchschlags-Daempfung
      roostBurst: 0,        // s Dreck-/Staub-Fontaene nach Landung/Slide/Berm-Exit
      rearBrake: 0,         // 0..1 Hinterradbremse / Kupplungs-Hebel
      clutchKick: 0,        // 0..1 aktiver MX-Clutch-Kick / Powerband-Snap!
      clutchKickTimer: 0,   // s Restdauer des Clutch-Kick-Drehmomentstosses
      clutchCool: 0,        // s Cooldown zwischen zwei Gas-Blip-Clutch-Kicks
      clutchSlip: 0,        // 0..1 aufgebaute Kupplungs-Drehzahl bei gehaltenem Hebel + Gas
      clutchPrevHeld: false,
      gasOffTime: 0,        // s kurzes Gas-Lupfen fuer universellen Throttle-Snap-Clutch-Kick
      gasWasHigh: false,
      brakeSlide: 0,        // 0..1 geschmeidiges Hinterrad-Anbrems-Slide ("Backing-In") auf Schotter/Lehm/Sand!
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
        whipYawLag: 0,
        groundSmoothZ: 0,
        groundSmoothInit: false,
        helmetPitchLag: 0,
      },
      merk: {},
    };
  }

  // ---- physEngine-Anbindung wie LibreCorsa (60d5): physEngine ueberschreibt Tempo/Gang/Drehzahl NICHT! ----
  // WICHTIG: st.brakeRevHold und st.brakeRevAuto stehen bewusst NICHT in VF_MOTO_MERK, damit die 1-s-Auto-Reverse-
  // Automatik aus 40-physics.js (Bremse 1 s im Stand halten -> Rueckwaerts) auf allen Motorraedern sauber greift!
  const VF_MOTO_MERK = ['speedKmh', 'currentGear', 'rpm', 'rpmFrac', 'isShifting', 'shiftLeft', 'onLimiter', 'engineLoad', 'neutralRpm', 'gLong', 'gLongV', 'virtualSpeed'];
  function vfMotoMotorGilt(e) { return !!(e && e.vfMoto && VF.aktiv && vfIstMotorrad()); }
  function vfMotoMotorAus(e) { if (e && e.vfMoto) { delete e.update; delete e.triggerShift; e.vfMoto = null; } }
  function vfMotoMotorAn(e, M) { if (!e) return; e.vfMoto = M; e.update = vfMotoMotorUpdate; e.triggerShift = vfMotoMotorSchalten; }
  function vfMotoEnde() {
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.vfMoto) vfMotoMotorAus(physEngine);
    VF.moto = null;
    VF.motoPad = null;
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
      // Gangwechsel durch 40-physics.js (z. B. forward <-> reverse via 1-s-Auto-Reverse) sauber uebernehmen!
      st.speedKmh = mk.speedKmh;
      st.currentGear = 0;
      if (st.driveMode === 'forward') M.gang = 1;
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
    if (sL && performance.now() - sL.t < padMs && Number.isFinite(sL.y) && Math.abs(sL.y) > 1e-4) {
      // Wie beim rechten Stick sanft entzerren (^0.72), damit Linker Stick Vorne/Hinten feinfuehlig anspricht!
      val += -Math.sign(sL.y) * Math.pow(Math.min(1, Math.abs(sL.y)), 0.72);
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

  // Rechter Stick / VR-Rechtsstick / Tasten J/L/I/K fuer unabhaengigen MX-vs-ATV Rider Reflex
  // (Gegengewicht & Kurven-Carve am Boden, Dual-Stick MotoWhips & Air-Pitch in der Luft!)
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
      // vfStickSetzen quadriert den Stick -> sanfte Entzerrung (^0.72) fuer feinfuehliges MX-Reflex-Ansprechen!
      if (Number.isFinite(sR.x) && Math.abs(sR.x) > 1e-4) rx += Math.sign(sR.x) * Math.pow(Math.min(1, Math.abs(sR.x)), 0.72);
      if (Number.isFinite(sR.y) && Math.abs(sR.y) > 1e-4) ry += -Math.sign(sR.y) * Math.pow(Math.min(1, Math.abs(sR.y)), 0.72);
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

    // 1. Open MX Freestyle Compound (512x512 Hoehenfeld + 6-Belag-Karte + Ruts + Berm/Whoop/Lip-Flags!)
    if (typeof vfMxAktiv === 'function' && vfMxAktiv() && typeof vfMxBoden === 'function') {
      const sMx = (typeof VF_MX_MASSSTAB === 'number' && VF_MX_MASSSTAB > 0)
        ? VF_MX_MASSSTAB : ((VF.frei && VF.frei.massstab > 0) ? VF.frei.massstab : s);
      const bC = vfMxBoden(x, y);
      const bF = vfMxBoden(x + fx * wbHalf, y + fz * wbHalf);
      const bR = vfMxBoden(x - fx * wbHalf, y - fz * wbHalf);
      const bRight = vfMxBoden(x + rx * 0.55 * s, y + rz * 0.55 * s);
      const bLeft = vfMxBoden(x - rx * 0.55 * s, y - rz * 0.55 * s);
      const slopeF = Math.atan2(bF.zM - bR.zM, Math.max(0.4, (P && P.radstand) || 1.48));
      const slopeR = Math.atan2(bRight.zM - bLeft.zM, 1.10);
      const rutStr = typeof bC.rutStrength === 'number' ? bC.rutStrength : (typeof bC.rut === 'number' ? bC.rut : 0);
      const rutVal = Math.max(typeof bC.rut === 'number' ? bC.rut : 0, rutStr);
      return {
        zM: bC.zM, zFrontM: bF.zM, zRearM: bR.zM, slopeF, slopeR, mat: bC.mat,
        rut: rutVal,
        rutStrength: rutStr,
        rutDirX: typeof bC.rutDirX === 'number' ? bC.rutDirX : 0,
        rutDirZ: typeof bC.rutDirZ === 'number' ? bC.rutDirZ : 0,
        onTrack: !!bC.onTrack,
        isWhoop: !!(bC.isWhoop || bF.isWhoop || bR.isWhoop),
        isLip: !!(bC.isLip || bF.isLip),
        isBerm: !!(bC.isBerm || Math.abs(slopeR) > 0.14),
        isLanding: !!(bC.isLanding || bF.isLanding),
        xM: x / sMx,
        zMCoord: y / sMx,
        scaleMx: sMx,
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
      return { zM: zC, zFrontM: zF, zRearM: zR, slopeF, slopeR, mat: -1, rut: 0, rutStrength: 0, rutDirX: 0, rutDirZ: 0, onTrack: false, isWhoop: false, isLip: false, isBerm: false, rallyeMix: rMix, hasRelief: true, source: 'rallye' };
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
      return { zM: zC, zFrontM: zF, zRearM: zR, slopeF, slopeR, mat: -1, rut: 0, rutStrength: 0, rutDirX: 0, rutDirZ: 0, onTrack: false, isWhoop: false, isLip: false, isBerm: false, hasRelief: true, source: 'gravelpark' };
    }

    // 4. Echte Strecken mit Hoehenraster (VF.gel)
    if (typeof VF !== 'undefined' && VF && VF.gel && typeof vfGelHz === 'function') {
      const H = vfGelHz(x, y, hDeg);
      const zM = (H.z || 0) / s;
      return { zM, zFrontM: zM, zRearM: zM, slopeF: H.p || 0, slopeR: H.r || 0, mat: -1, rut: 0, rutStrength: 0, rutDirX: 0, rutDirZ: 0, onTrack: false, isWhoop: false, isLip: false, isBerm: false, hasRelief: true, source: 'gel' };
    }

    return { zM: 0, zFrontM: 0, zRearM: 0, slopeF: 0, slopeR: 0, mat: -1, rut: 0, rutStrength: 0, rutDirX: 0, rutDirZ: 0, onTrack: false, isWhoop: false, isLip: false, isBerm: false, hasRelief: false, source: 'flat' };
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
        sandSurf = Math.min(1, Math.max(0, (gIn - 0.30) / 0.55) * (0.45 + 0.55 * Math.min(1, lBk / 0.55)));
        sandBog = Math.min(1, Math.max(0, (0.32 - gIn) / 0.32) * 0.62 + Math.max(0, lFw - 0.14) * 0.72);
        extraDrag = extraDrag * (1 - 0.52 * sandSurf) + 0.032 * sandBog;
        muBoden *= (1 + 0.12 * sandSurf - 0.08 * sandBog);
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

    // Getrennte MX-Bremsen wie in MX vs. ATV Legends (v2.1.53):
    //   - L1 (padRear) / X / Space / VR-LeftGrip = Hinterradbremse (Brake-Slide am Boden, Brake-Tap Nase runter in der Luft!)
    //   - R1 (padFront) = Vorderradbremse (starke Verzoegerung + Gabeltauchen, Stoppie bei Vorlehnen)
    //   - L1 + R1 gemeinsam = 100 % volle Zweikreis-Kombibremse; L2 bleibt zusaetzlich als Kombibremse aktiv!
    const vrG = (typeof VF !== 'undefined' && VF && VF.vrMotoGrip && (performance.now() - VF.vrMotoGrip.t < 450)) ? VF.vrMotoGrip : null;
    const mPad = (isMx && !mxOpt && typeof VF !== 'undefined' && VF && VF.motoPad && (performance.now() - VF.motoPad.t < 450)) ? VF.motoPad : null;
    const keyClutch = (isMx && typeof keys !== 'undefined' && keys && typeof keys.has === 'function' && keys.has('b')) ? 1 : 0;
    const padRear = (mxOpt && typeof mxOpt.rearBrake === 'number') ? mxOpt.rearBrake : (mPad ? (mPad.rear || 0) : 0);
    const padFront = (mxOpt && typeof mxOpt.frontBrake === 'number') ? mxOpt.frontBrake : (mPad ? (mPad.front || 0) : 0);
    const l2BrIn = (mxOpt && typeof mxOpt.brake === 'number') ? brIn : (mPad ? Math.max(0, Math.min(1, mPad.l2 || 0)) : brIn);
    const handBrIn = (typeof VF !== 'undefined' && VF && VF.handbremse) ? 1 : 0;
    const rearBrIn = isMx
      ? Math.max(0, Math.min(1, Math.max(padRear, vrG ? (vrG.left || 0) : 0, handBrIn, l2BrIn * 0.80)))
      : Math.max(vrG ? (vrG.left || 0) : 0, handBrIn);
    const frontBrIn = isMx
      ? Math.max(0, Math.min(1, Math.max(padFront, l2BrIn)))
      : brIn;
    // Kombinierte Bremswirkung fuer Auto-Reverse, Bremslicht & Rueckwaertsgang
    const brCombined = isMx
      ? Math.max(l2BrIn, Math.min(1, frontBrIn * 0.66 + rearBrIn * 0.42))
      : brIn;
    const leftGrip = Math.max(vrG ? (vrG.left || 0) : 0, handBrIn, keyClutch, (isMx && l2BrIn > 0.45 && gasIn > 0.45) ? l2BrIn : 0);
    const rightGrip = (mxOpt && typeof mxOpt.rightGrip === 'number') ? mxOpt.rightGrip
      : (vrG ? (vrG.right || 0) : 0);
    M.rearBrake = rearBrIn;
    M.frontBrake = frontBrIn;

    // Echtes MX-vs-ATV-Legends Dual-Stick-System (v2.1.53):
    //   - Linker Stick (Bike):  X = Drehen / Lenken / Whip-Yaw,  Y = Vorne/Hinten (Bike-Pitch, Heck runter, Backflip!)
    //   - Rechter Stick (Body): X = Tilting (Roll / Flachlegen / Kurven-Carve), Y = Hoch/Runter (Koerper hoch in Whoops, Hocke/Pre-Load/Flip-Tuck!)
    M.leanYCmd = vfMotoLeanYEingabe(leanYOpt);
    M.leanY += (M.leanYCmd - M.leanY) * Math.min(1, sdt * (isMx ? 12.5 : 7.5));
    const rStick = vfMotoRiderEingabe(mxOpt);
    M.riderX += (rStick.x - M.riderX) * Math.min(1, sdt * 16.0);
    M.riderY += (rStick.y - M.riderY) * Math.min(1, sdt * 16.0);
    // Getrennte Achsen fuer MX: Bike-Vorne/Hinten (M.leanY) UND Koerper Hoch/Runter (M.riderY) heben sich NICHT mehr gegenseitig auf!
    const bikeFwd = Math.max(0, M.leanY);
    const bikeBack = Math.max(0, -M.leanY);
    const riderUp = isMx ? Math.max(0, M.riderY) : 0;
    const riderDown = isMx ? Math.max(0, -M.riderY) : 0;
    const riderUpCmd = isMx ? Math.max(0, rStick.y) : 0;
    const riderDownCmd = isMx ? Math.max(0, -rStick.y) : 0;
    const effLeanY = isMx ? Math.max(-1, Math.min(1, M.leanY)) : M.leanY;
    const leanFwd = isMx ? bikeFwd : Math.max(0, effLeanY);
    const leanBack = isMx ? bikeBack : Math.max(0, -effLeanY);

    // Automatik darf nie im Leerlauf haengen bleiben: bei Gas sofort 1. Gang einlegen!
    const autoShiftAn = !e || !e.config || e.config.autoShift !== false;
    if (autoShiftAn && st && st.driveMode === 'neutral' && gasIn > 0.02) {
      st.driveMode = 'forward'; st.currentGear = 0; st.neutralRpm = 0; M.gang = 1;
    }
    let rueck = !!(st && st.driveMode === 'reverse') && !M.airborne;
    const leer = !!(st && st.driveMode === 'neutral');

    // Einheitliche Welt-Skala wie LibreCorsa (60d5-librecorsa.js)
    const echt = !!(VF.frei && VF.frei.massstab > 0) || !!VF.rallye;
    const skala = (echt ? TACHO_SCALE : REAL_SCALE) / 3.6;
    const jeM = (VF.tempoFaktor || 1) * 100 * TRACK_UNITS_PER_CM / 3.6 / skala;

    // 2. Boden & Gelaende abfragen (MX Compound / Infinite Rallye / Gravel Park / Echte Strecke / Flach)
    const bInfo = vfMotoBodenInfo(VF.x, VF.y, VF.h, P, mxOpt);

    // Sanfte natuerliche Rand-Rueckfuehrung am aeussersten Rand des 650x650-m MX-Compounds (NIE Reset, NIE harter Stopp!)
    const applyMxPerimeter = (isAir) => {
      if (bInfo.source !== 'mx') return;
      const sMx = bInfo.scaleMx || ((typeof VF_MX_MASSSTAB === 'number' && VF_MX_MASSSTAB > 0) ? VF_MX_MASSSTAB : 1.845);
      let xM = VF.x / sMx, zM = VF.y / sMx;
      const axM = Math.abs(xM), azM = Math.abs(zM);
      if (axM <= 314 && azM <= 314) return;
      const ex = Math.max(0, (axM - 314) / 9.5);
      const ez = Math.max(0, (azM - 314) / 9.5);
      const edgeStr = Math.min(1, Math.hypot(ex, ez));
      let inX = axM > 314 ? -Math.sign(xM) * ex : 0;
      let inZ = azM > 314 ? -Math.sign(zM) * ez : 0;
      const inL = Math.hypot(inX, inZ) || 1;
      inX /= inL; inZ /= inL;
      const rHNow = (VF.h || 0) * Math.PI / 180;
      const fxN = Math.sin(rHNow), fzN = -Math.cos(rHNow);
      const outDot = -(fxN * inX + fzN * inZ);
      if (outDot > 0) {
        if (!isAir) {
          // Sanfter Canyon-Steilhang-Widerstand + natuerliches Einlenken entlang der Canyon-Wand!
          M.vx = Math.max(0, M.vx - outDot * edgeStr * 7.5 * sdt);
          const cross = fxN * inZ - fzN * inX;
          const turnDir = Math.abs(cross) > 0.08 ? Math.sign(cross) : (M.lean >= 0 ? 1 : -1);
          VF.h += turnDir * edgeStr * (0.45 + 0.55 * outDot) * 72 * sdt;
        } else {
          // In der Luft horizontale Abdrift sanft abbremsen, damit kein Sprung die Karte verlaesst
          M.vx = Math.max(0, M.vx - outDot * edgeStr * 6.0 * sdt);
        }
      }
      // Weiches Abgleiten an 323.5 m (Hoehenfeld-Grenze +-325 m) - kein Teleport, kein Reset!
      if (xM > 323.5) VF.x = 323.5 * sMx;
      else if (xM < -323.5) VF.x = -323.5 * sMx;
      if (zM > 323.5) VF.y = 323.5 * sMx;
      else if (zM < -323.5) VF.y = -323.5 * sMx;
    };

    // Sanftes Rueckwaerts-Rangieren mit den Fuessen (max. ~7,5 km/h) - inkl. 1-s-Auto-Reverse (st.brakeRevAuto)!
    if (rueck && M.vx <= 0.4) {
      const isBrakeRev = !!(st && st.brakeRevAuto);
      if (isBrakeRev && gasIn > 0.05 && M.vx >= -0.08) {
        // Gas im Stand bei Auto-Reverse -> sofort sauber zurueck in den 1. Gang!
        st.driveMode = 'forward';
        st.brakeRevAuto = false;
        st.brakeRevHold = 0;
        st.currentGear = 0;
        M.gang = 1;
        M.vx = 0;
        rueck = false;
      } else {
        const revIn = isBrakeRev ? Math.max(brCombined, rearBrIn, frontBrIn) : gasIn;
        const stopIn = isBrakeRev ? gasIn : brCombined;
        if (stopIn > 0.05 && M.vx < -0.02) {
          M.vx = Math.min(0, M.vx + (5.2 + stopIn * 8.0) * sdt);
        } else {
          const vBack = -revIn * 2.1;
          M.vx += (vBack - M.vx) * Math.min(1, sdt * 6.5);
          if (Math.abs(M.vx) < 0.03 && revIn < 0.02) M.vx = 0;
        }
        M.lean += (0 - M.lean) * Math.min(1, sdt * 8);
        M.leanRate = 0; M.wheelie = 0; M.forkDive = isMx ? 0.068 : 0; M.hangOff *= Math.exp(-sdt * 6);
        M.steerHead += (steerRoh * 0.46 - M.steerHead) * Math.min(1, sdt * 12);
        M.yawRate = (M.vx / P.radstand) * Math.tan(M.steerHead) * 0.7;
        VF.h += M.yawRate * sdt * 180 / Math.PI;
        const rH = VF.h * Math.PI / 180;
        VF.x += Math.sin(rH) * M.vx * jeM * sdt;
        VF.y -= Math.cos(rH) * M.vx * jeM * sdt;
        applyMxPerimeter(false);
        M.groundZ = bInfo.zM;
        M.groundFrontZ = typeof bInfo.zFrontM === 'number' ? bInfo.zFrontM : bInfo.zM;
        M.groundRearZ = typeof bInfo.zRearM === 'number' ? bInfo.zRearM : bInfo.zM;
        M.worldZ = bInfo.zM;
        M.airZ = 0;
        M.vz = 0;
        M.groundZInit = true;
        M.slopeF = bInfo.slopeF;
        M.slopeR = bInfo.slopeR;
        M.surfMat = bInfo.mat;
        M.wheelRotF = (M.wheelRotF + M.vx * sdt / P.rV) % (Math.PI * 2);
        M.wheelRotR = (M.wheelRotR + M.vx * sdt / P.rH) % (Math.PI * 2);
        vfMxKameraUpdate(M, sdt, bInfo, isMx);
        M.gasAlt = gasIn; M.bremseAlt = brIn;
        vfMotoSyncApp(M, st, gasIn, brIn, skala);
        return;
      }
    }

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
      if (!M.airborne) M.worldZ = bInfo.zM;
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
    if (bInfo.mat === 4) M.fmxRampMem = 0.14;
    else if (M.fmxRampMem > 0) M.fmxRampMem = Math.max(0, M.fmxRampMem - sdt);

    // Cooldowns & Abkling-Timer
    if (M.revTapCool > 0) M.revTapCool = Math.max(0, M.revTapCool - sdt);
    if (M.snapPulse > 0) M.snapPulse = Math.max(0, M.snapPulse - sdt * 1.65);
    if (M.bottomOut > 0) M.bottomOut = Math.max(0, M.bottomOut - sdt * 3.5);
    if (M.roostBurst > 0) M.roostBurst = Math.max(0, M.roostBurst - sdt);
    if (M.landFlowBoost > 0) M.landFlowBoost = Math.max(0, M.landFlowBoost - sdt);
    if (M.preloadPopVis > 0) M.preloadPopVis = Math.max(0, M.preloadPopVis - sdt * 3.8);
    if (M.clutchCool > 0) M.clutchCool = Math.max(0, M.clutchCool - sdt);
    if (M.clutchKickTimer > 0) M.clutchKickTimer = Math.max(0, M.clutchKickTimer - sdt);
    if (M.bermExitBoost > 0 && M.bermLock < 0.25) M.bermExitBoost = Math.max(0, M.bermExitBoost - sdt * 1.35);
    M.landTwitch *= Math.exp(-sdt * 11.0);

    // MX Clutch-Kick / Powerband-Snap Zustandsautomat (Kupplungs-Drop ODER schnelles Gas-Lupfen + Aufreissen!)
    if (isMx && !M.airborne) {
      const clutchHeld = leftGrip > 0.45 && gasIn > 0.42;
      if (clutchHeld) {
        M.clutchSlip = Math.min(1, (M.clutchSlip || 0) + sdt * 4.5);
      } else {
        if (M.clutchPrevHeld && (M.clutchSlip || 0) > 0.12 && gasIn > 0.45) {
          M.clutchKickTimer = P.twoStroke ? 0.52 : 0.42;
          M.clutchCool = 0.72;
        }
        M.clutchSlip = Math.max(0, (M.clutchSlip || 0) - sdt * 7.5);
      }
      M.clutchPrevHeld = clutchHeld;

      // Universeller Throttle-Blip Clutch-Kick (funktioniert auf Gamepad, Tastatur, Touch & VR ohne Extrataste!)
      if (gasIn > 0.45 && M.vx > 2.2) M.gasWasHigh = true;
      if (gasIn < 0.22) {
        M.gasOffTime = Math.min(1.0, (M.gasOffTime || 0) + sdt);
      } else {
        const snapBlip = M.gasWasHigh && M.gasOffTime >= 0.035 && M.gasOffTime <= 0.34
          && gasIn > 0.72 && (gasIn - (M.gasAlt || 0)) > 0.08
          && M.rpmFrac < (P.twoStroke ? 0.84 : 0.76) && M.vx > 2.0 && M.clutchCool <= 0;
        if (snapBlip) {
          M.clutchKickTimer = P.twoStroke ? 0.50 : 0.38;
          M.clutchCool = 0.82;
        }
        M.gasOffTime = 0;
      }
      if (M.vx < 1.2) M.gasWasHigh = false;
      const timerStrength = M.clutchKickTimer > 0 ? Math.min(1, M.clutchKickTimer / 0.22) : 0;
      M.clutchKick = Math.max(clutchHeld ? 0.85 : 0, timerStrength);
    } else {
      M.clutchKick = 0;
      M.clutchSlip = 0;
      M.clutchPrevHeld = false;
    }

    // 3. Pre-Load / Seat-Bounce Zustandsautomat (Rechter Stick Runter -> Hoch fuer Legends Pre-Load; in Whoops DEAKTIVIERT, damit "Koerper hoch + Heck runter" nie hockt!)
    if (!M.airborne && bInfo.hasRelief) {
      if (M.preloadWindow > 0) M.preloadWindow = Math.max(0, M.preloadWindow - sdt);
      if (M.preloadTimer > 0) M.preloadTimer = Math.max(0, M.preloadTimer - sdt);
      if (isMx && bInfo.isWhoop) {
        // In Waschbrettern: kein Sprung-Pre-Load-Hocken, sondern sauberes Aufstehen ("Koerper hoch")!
        M.preloadPeak *= Math.exp(-sdt * 14.0);
        M.preloadWindow = 0;
      } else {
        const onJumpFace = bInfo.isLip || bInfo.slopeF > 0.14 || bInfo.mat === 4;
        const explicitPop = isMx ? (riderUpCmd > 0.18 || (M.leanYCmd > 0.18 && riderDownCmd < 0.1)) : (M.leanYCmd > 0.15);
        const seatComp = (isMx && onJumpFace && !explicitPop && (riderDownCmd > 0.12 || M.leanYCmd < -0.15) && M.rearComp > 0.125 && gasIn > 0.45)
          ? Math.min(0.75, (M.rearComp - 0.11) / 0.13) : 0;
        const crouchIn = Math.max(
          0,
          isMx ? Math.max((riderDownCmd - 0.18) / 0.78, (riderUpCmd < 0.10 ? (-M.leanYCmd - 0.24) / 0.72 : 0)) : ((-M.leanYCmd - 0.20) / 0.76),
          (rightGrip > 0.45 && Math.abs(M.lean) < 0.38) ? 0.88 : 0,
          seatComp
        );
        if (M.preloadWindow > 0 && M.preloadPeak > 0.14 && (
          explicitPop
          || (rightGrip < 0.2 && crouchIn <= 0.08 && M.preloadPeak >= 0.65)
          || (onJumpFace && crouchIn <= 0.08 && M.preloadPeak > 0.35 && riderDownCmd < 0.08)
        )) {
          // Hochschnellen aus der Hocke (Rechter Stick Runter -> Hoch direkt an der Lippe!) speichert den vollen Pre-Load-Pop!
          const releaseMul = explicitPop ? 1.0 : 0.86;
          M.preloadCharge = Math.max(M.preloadCharge, M.preloadPeak * releaseMul);
          M.preloadTimer = 0.54;
          M.preloadPeak = 0;
          M.preloadWindow = 0;
        } else if (crouchIn > 0.08) {
          M.preloadPeak = Math.max(M.preloadPeak, Math.min(1, crouchIn));
          M.preloadWindow = 0.60;
        }
        if (M.preloadWindow <= 0 && crouchIn <= 0.08) M.preloadPeak *= Math.exp(-sdt * 7.5);
      }
    }

    // =========================================================================
    // 4. LUFTPHASE (v2.1.53): ECHTE DREHIMPULS-TRAGHEIT, DUAL-STICK LEGENDS
    //    (L-STICK = DREHEN + VORNE/HINTEN, R-STICK = TILTING + HOCH/RUNTER),
    //    NATUERLICHE MOTOWHIPS, 360°-BACKFLIPS & FRONTFLIPS, L1 BRAKE-TAP!
    // =========================================================================
    if (M.airborne) {
      M.airTime += sdt;
      M.bermLock *= Math.exp(-sdt * 10.0);
      M.brakeSlide *= Math.exp(-sdt * 10.0);
      M.whoopSkim *= Math.exp(-sdt * (M.airTime < 0.25 ? 1.8 : 8.0));
      // Ballistische Flugbahn (Kurs VF.h bleibt ballistisch stabil!)
      M.vz -= (g + 0.020 * M.vz) * sdt;
      M.worldZ += M.vz * sdt;
      M.airZ = Math.max(0, M.worldZ - bInfo.zM);
      if (M.airZ > M.peakAirZ) M.peakAirZ = M.airZ;

      // Sanfter Luftwiderstand in der Luft (kein Rollwiderstand)
      const fAir = 0.5 * 1.225 * P.cwA * 0.88 * M.vx * M.vx;
      M.ax = -fAir / P.m;
      M.vx = Math.max(0, M.vx + M.ax * sdt);
      M.vy *= Math.exp(-sdt * 3.0);
      M.yawRate *= Math.exp(-sdt * 8.0);

      // Weltposition entlang der ballistischen Flugbahn VF.h fortschreiben
      const rH = VF.h * Math.PI / 180, sH = Math.sin(rH), cH = Math.cos(rH);
      VF.x += (sH * M.vx + cH * M.vy) * jeM * sdt;
      VF.y += (sH * M.vy - cH * M.vx) * jeM * sdt;
      applyMxPerimeter(true);

      // Frei drehender Motor & Hinterrad-Gyro in der Luft (L1 Rear Brake stoppt Hinterrad sofort -> Nase runter!)
      if (M.schaltT > 0) M.schaltT = Math.max(0, M.schaltT - sdt);
      const rearBrAir = Math.max(rearBrIn, l2BrIn * 0.88);
      const frontBrAir = frontBrIn;
      const airRpmZiel = rearBrAir > 0.18
        ? P.leerlauf
        : (P.leerlauf + (P.begrenzer - P.leerlauf) * Math.min(1.01, 0.14 + gasIn * 0.88));
      M.rpm += (airRpmZiel - M.rpm) * Math.min(1, sdt * (rearBrAir > 0.18 ? 36 : 24));
      M.rpmFrac = Math.max(0, Math.min(1, (M.rpm - P.leerlauf) / Math.max(500, P.begrenzer - P.leerlauf)));

      // Rev-Tap Whip Snap-Back erkennen: Gasstoss + Gegenlenken (oder neutral im Sinkflug) zieht selbst 84°-Whips organisch gerade!
      const gasRise = gasIn - (M.gasPrevAir || 0);
      const counterInput = steerRoh * M.whipYaw < -0.10
        || (M.riderX * M.whipYaw > 0.22)
        || (Math.abs(steerRoh) < 0.18 && Math.abs(M.riderX) < 0.18 && Math.abs(M.whipYaw) > 0.20 && M.vz < -1.0);
      const descentRevTap = isMx && M.vz < -0.8 && gasRise > 0.14 && gasIn > 0.35;
      const revTapTrigger = ((gasRise > 0.18 && gasIn > 0.42) || descentRevTap || (gasIn > 0.65 && counterInput && M.revTapCool <= 0))
        && Math.abs(M.whipYaw) > 0.10;
      if (revTapTrigger) {
        M.snapPulse = 1.0;
        M.revTapCool = 0.16;
        M.airPitchVel += (1.15 + 0.60 * gasIn) * (isMx ? 1.0 : 0.60);
      } else if (M.snapPulse > 0.15 && gasIn > 0.55 && counterInput && Math.abs(M.whipYaw) > 0.08) {
        M.snapPulse = Math.max(M.snapPulse, 0.85);
      }
      M.gasPrevAir = gasIn;

      // Dual-Stick MX vs. ATV Legends Luftphysik (ECHTER DREHIMPULS statt Gummiband-Feder!):
      //   - Linker Stick X (bikeX) = Bike DREHEN / Whip-Yaw (schwingt Heck organisch zur Seite)
      //   - Rechter Stick X (M.riderX) = Bike TILTING / Flachlegen (Roll) + Rider-Gegengewicht!
      //   - Sticks loslassen -> Bike gleitet natuerlich mit Traegheit weiter (kein robotisches Zurueckschnappen!)
      const agil = (P.whipAgil || 0.72) * (isMx ? 1.0 : 0.58);
      const whipMaxYaw = (isMx ? 84 : 44) * Math.PI / 180;
      const whipMaxRoll = (isMx ? 76 : 38) * Math.PI / 180;
      const bikeX = Math.max(-1, Math.min(1, steerRoh));
      const tiltX = Math.max(-1, Math.min(1, M.riderX));
      const hasYawIn = Math.abs(bikeX) > 0.06 || Math.abs(tiltX) > 0.06;
      const touchAssist = (typeof VF !== 'undefined' && VF && VF.touchMotoActive && Math.abs(bikeX) < 0.10 && M.vz < -0.6) ? 1 : 0;

      // 1) Bike-Gieren (Whip-Yaw, "drehen"): Linker Stick X treibt Drehimpuls, Rechter Stick X als subtiler Gegenhebel
      const snapPullYaw = M.snapPulse > 0.05 ? (-M.whipYaw * (counterInput ? 18.0 : 10.5) * M.snapPulse) : 0;
      const softWeathervane = hasYawIn ? 0 : (-M.whipYaw * (touchAssist ? 9.5 : 1.85));
      const yawTorque = (bikeX * (isMx ? 17.5 : 9.5) - tiltX * (isMx ? (Math.abs(bikeX) > 0.15 ? 6.2 : 2.6) : 2.2)) * agil;
      // Weiches Endanschlag-Polster nahe +-84° (kein harter Wand-Stopp!)
      const yawEdge = Math.max(0, Math.abs(M.whipYaw) - whipMaxYaw * 0.78);
      const yawCushion = yawEdge > 0 ? (-Math.sign(M.whipYaw) * yawEdge * 28.0) : 0;
      const yawDamp = (M.snapPulse > 0.25 ? 5.6 : (hasYawIn ? 3.15 : 2.55)) * Math.sqrt(agil);
      const yawAcc = yawTorque + snapPullYaw + softWeathervane + yawCushion - M.whipYawVel * yawDamp;
      M.whipYawVel += yawAcc * sdt;
      M.whipYaw = Math.max(-whipMaxYaw, Math.min(whipMaxYaw, M.whipYaw + M.whipYawVel * sdt));
      if (Math.abs(M.whipYaw) >= whipMaxYaw - 1e-4 && M.whipYaw * M.whipYawVel > 0) M.whipYawVel *= 0.2;

      // 2) Bike-Tilting (Whip-Roll, "tilting"): Rechter Stick X neigt das Bike direkt & kraftvoll seitlich!
      //    R-Stick allein = feines direktes Tilting bis ~70° (ohne dass whipYaw dagegenkaempft);
      //    L-Stick + R-Stick gegensinnig = epischer flacher MotoWhip / Scrub!
      const snapPullRoll = M.snapPulse > 0.05 ? (-M.whipRoll * (counterInput ? 16.5 : 9.5) * M.snapPulse) : 0;
      const rollCoupleGain = Math.abs(tiltX) > 0.14 ? 0.0 : (Math.abs(bikeX) > 0.12 ? 3.2 : (touchAssist ? 9.0 : 1.9));
      const naturalRollCoupling = (M.whipYaw * 0.44 - M.whipRoll) * rollCoupleGain;
      const rollTorque = (tiltX * (isMx ? 23.0 : 8.5) + bikeX * (isMx ? (Math.abs(tiltX) > 0.14 ? 0.0 : 4.2) : 2.0)) * agil;
      const rollEdge = Math.max(0, Math.abs(M.whipRoll) - whipMaxRoll * 0.78);
      const rollCushion = rollEdge > 0 ? (-Math.sign(M.whipRoll) * rollEdge * 26.0) : 0;
      const rollDamp = (M.snapPulse > 0.25 ? 5.4 : 3.20) * Math.sqrt(agil);
      const rollAcc = rollTorque + naturalRollCoupling + snapPullRoll + rollCushion - M.whipRollVel * rollDamp;
      M.whipRollVel += rollAcc * sdt;
      M.whipRoll = Math.max(-whipMaxRoll, Math.min(whipMaxRoll, M.whipRoll + M.whipRollVel * sdt));
      if (Math.abs(M.whipRoll) >= whipMaxRoll - 1e-4 && M.whipRoll * M.whipRollVel > 0) M.whipRollVel *= 0.2;
      M.lean *= Math.exp(-sdt * 6.5);

      // Cross-Up Vorderrad: Lenker dreht natuerlich gegen whipYaw in Flugrichtung!
      const crossTarget = Math.max(-0.72, Math.min(0.72, -M.whipYaw * 0.68 - bikeX * 0.16));
      M.crossUp += (crossTarget - M.crossUp) * Math.min(1, sdt * 15.0);
      M.steerHead = M.crossUp;

      // 3) Natuerliches Air-Pitching ("vorne/hinten" auf L-Stick Y) + ECHTE 360°-BACKFLIPS & FRONTFLIPS auf grossen Spruengen!
      //    + R2 Gas-Gyro (Nase hoch) + L1 Hinterradbrems-Tap (knackig Nase runter!) + R1 feine Front-Korrektur!
      const bikePitchStick = -M.leanYCmd;    // +1 = L-Stick RUNTER (Nase hoch / Backflip), -1 = L-Stick HOCH (Nase runter / Frontflip)
      const bodyTuckBack = isMx ? Math.max(0, -rStick.y) : 0; // R-Stick RUNTER = kompakt zusammenziehen fuer schnellen Backflip!
      const bodyPushFwd = isMx ? Math.max(0, rStick.y) : 0;   // R-Stick HOCH = Vorwaerts-Impuls fuer Frontflip!
      const bigJumpFlip = isMx && (M.launchSlope >= 0.26 || (M.launchVz || 0) >= 5.8 || M.peakAirZ >= 1.75) && M.airTime > 0.04;
      const pitchWrappedNow = Math.atan2(Math.sin(M.airPitch), Math.cos(M.airPitch));
      const isInverted = Math.abs(pitchWrappedNow) > 1.02;

      const backflipCommit = bigJumpFlip && (
        (bikePitchStick > 0.72)
        || (bikePitchStick > 0.45 && bodyTuckBack > 0.40)
        || (isInverted && M.airPitchVel > 1.8 && (bikePitchStick > 0.30 || bodyTuckBack > 0.35))
      );
      const frontflipCommit = bigJumpFlip && ((M.launchVz || 0) >= 6.8 || M.peakAirZ >= 2.2) && (
        (bikePitchStick < -0.72 && bodyPushFwd > 0.35)
        || (isInverted && M.airPitchVel < -1.8 && bikePitchStick < -0.35)
      );

      if (backflipCommit) {
        // Flussiger, kraftvoller 360°-Backflip (mit R-Stick Tuck bis ~7,3 rad/s -> Double Backflip auf 35-m-FMX-Rampe!)
        const tuckMul = 1.0 + bodyTuckBack * 0.28 + Math.max(0, gasIn - 0.3) * 0.14;
        const flipTargetRate = Math.min(7.8, (5.55 + Math.max(0, bikePitchStick - 0.45) * 1.45) * agil * tuckMul);
        const brTapBrake = rearBrAir > 0.25 ? (-rearBrAir * 9.5) : 0;
        M.airPitchVel += ((flipTargetRate - M.airPitchVel) * Math.min(1, sdt * 8.5)) + brTapBrake * sdt;
      } else if (frontflipCommit) {
        const pushMul = 1.0 + bodyPushFwd * 0.22 + rearBrAir * 0.18;
        const flipTargetRate = -Math.min(7.0, 5.45 * agil * pushMul);
        M.airPitchVel += (flipTargetRate - M.airPitchVel) * Math.min(1, sdt * 8.0);
      } else {
        // Natuerliches drehimpulsbasiertes Air-Tilting (KEIN harter Feder-Snap!):
        //   - L-Stick Y neigt Nase weich hoch/runter
        //   - R2 Gas-Gyro hebt Nase spuerbar an & faengt Nose-Dive ab
        //   - L1 Hinterradbremse drueckt Nase knackig runter (MX vs. ATV Legends Brake-Tap!)
        const stickPitchIn = Math.max(-1.15, Math.min(1.15, bikePitchStick * 0.92 + (isMx ? (-rStick.y * 0.26) : 0)));
        const hasPitchIn = Math.abs(stickPitchIn) > 0.08;
        const gasBlipPitch = (isMx && gasRise > 0.10 && gasIn > 0.32) ? (gasRise * 10.5) : 0;
        const panicRevArrest = (isMx && gasIn > 0.35 && M.airPitchVel < 0 && !isInverted) ? (-M.airPitchVel * gasIn * 5.2) : 0;
        const gyroGas = gasIn > 0.16 ? ((gasIn * 6.4 + gasBlipPitch + panicRevArrest) * (isMx ? 1.0 : 0.45)) : 0;
        const gyroBrake = (-rearBrAir * 11.8 - frontBrAir * 2.6) * (isMx ? 1.0 : 0.60);
        const flightSlope = Math.atan2(M.vz, Math.max(6, M.vx));
        // Backflip-Abfangen ("Open Up to Spot Landing"): Beim Loslassen kurz vor 360°-Vollendung streckt sich der Fahrer ->
        // Traegheitsmoment stoppt Ueberdrehung sauber auf dem Landehang statt ueber 410° hinauszudrehen!
        const flipCatch = isMx && !hasPitchIn && Math.abs(M.airFlipTotal || 0) > 3.6 && Math.abs(pitchWrappedNow) < 1.25;
        let trimAcc = 0;
        if (flipCatch) {
          const pErr = Math.atan2(Math.sin(flightSlope * 0.45 - M.airPitch), Math.cos(flightSlope * 0.45 - M.airPitch));
          trimAcc = pErr * 6.2;
        } else if (isInverted) {
          trimAcc = -M.airPitchVel * 2.6;
        } else if (!hasPitchIn && rearBrAir < 0.12 && gasIn < 0.25) {
          // Sehr sanfte aerodynamische Flugbahn-Tendenz nur wenn komplett neutral (haelt Lage natuerlich!)
          const pErr = Math.atan2(Math.sin(flightSlope * 0.52 - M.airPitch), Math.cos(flightSlope * 0.52 - M.airPitch));
          trimAcc = pErr * 2.8;
        } else if (!bigJumpFlip) {
          // Bei kleinen Huepfern weiches Winkelpolster nahe +-55°, damit man nicht ungewollt auf kleinen Wellen kippt
          const limP = pitchWrappedNow > 0 ? 1.02 : -0.92;
          if (Math.abs(pitchWrappedNow) > Math.abs(limP) * 0.82) {
            trimAcc = -(pitchWrappedNow - limP * 0.82) * 16.0;
          }
        }
        const pitchTorque = stickPitchIn * (isMx ? 11.2 : 7.5) * agil;
        const pitchDamp = flipCatch ? 8.8 : (isInverted ? 2.4 : (hasPitchIn ? 3.2 : 3.5));
        const pAcc = pitchTorque + gyroGas + gyroBrake + trimAcc - M.airPitchVel * pitchDamp;
        M.airPitchVel += pAcc * sdt;
      }
      const dAirPitch = M.airPitchVel * sdt;
      M.airPitch += dAirPitch;
      M.airFlipTotal = (M.airFlipTotal || 0) + dAirPitch;
      if (!bigJumpFlip) {
        M.airPitch = Math.max(-0.98, Math.min(1.12, M.airPitch));
      } else if (M.airPitch > Math.PI * 2) {
        M.airPitch -= Math.PI * 2;
      } else if (M.airPitch < -Math.PI * 2) {
        M.airPitch += Math.PI * 2;
      }

      // 300 mm Fahrwerk federt in der Luft voll aus (sichtbares Ausfedern / Droop!)
      M.forkComp += (0 - M.forkComp) * Math.min(1, sdt * 11.5);
      M.rearComp += (0 - M.rearComp) * Math.min(1, sdt * 11.5);
      M.forkVel = 0; M.rearVel = 0;
      M.forkDive = M.forkComp; M.rearSquat = M.rearComp;

      // Fahrer-Haltung in der Luft: dynamisches Gegengewicht auf MotoWhips, Tilting & Backflip-Tuck!
      const airStandZiel = isMx ? Math.max(0.28, Math.min(1.0, 0.85 + riderUp * 0.15 - riderDown * 0.55)) : 1.0;
      M.standPose += (airStandZiel - M.standPose) * Math.min(1, sdt * 11.0);
      const airCounter = Math.max(-1, Math.min(1, M.riderX * 0.88 - M.whipRoll * 0.55 - M.whipYaw * 0.28));
      M.hangOff += (airCounter - M.hangOff) * Math.min(1, sdt * 13.0);
      M.kneeL *= Math.exp(-sdt * 10); M.kneeR *= Math.exp(-sdt * 10);
      M.legOutL *= Math.exp(-sdt * 10); M.legOutR *= Math.exp(-sdt * 10);
      M.wheelie *= Math.exp(-sdt * 8);

      // Raddrehung in der Luft (L1 Rear-Brake stoppt Hinterrad sofort sichtbar!)
      const rearSpinV = rearBrAir > 0.20 ? 0 : Math.max(M.vx * 0.4, (M.rpm / Math.max(1000, P.begrenzer)) * 34);
      M.wheelRotF = (M.wheelRotF + (frontBrAir > 0.25 ? 0 : M.vx * 0.85) * sdt / P.rV) % (Math.PI * 2);
      M.wheelRotR = (M.wheelRotR + rearSpinV * sdt / P.rH) % (Math.PI * 2);

      // ---- LANDUNG PRUEFEN (3 VERZEIHENDE PRO-LANDEZONEN - NIEMALS RESET!) ----
      if (M.worldZ <= bInfo.zM) {
        M.worldZ = bInfo.zM;
        M.airZ = 0;
        M.airborne = false;

        const whipErrDeg = Math.abs(M.whipYaw) * 180 / Math.PI;
        const rollErrDeg = Math.abs(M.whipRoll) * 180 / Math.PI;
        const pitchWrapped = Math.atan2(Math.sin(M.airPitch - bInfo.slopeF), Math.cos(M.airPitch - bInfo.slopeF));
        const pitchErrDeg = Math.abs(pitchWrapped) * 180 / Math.PI;
        const slopeMatch = Math.max(0, Math.min(1, 1 - pitchErrDeg / 28));
        const flippedClean = Math.abs(M.airFlipTotal || 0) >= 4.9 && pitchErrDeg < 45;
        // Aufprallgeschwindigkeit senkrecht zum Landehang (passender Downslope macht 15-m-FMX-Spruenge butterweich!)
        const slopeTan = Math.tan(Math.max(-0.78, Math.min(0.78, bInfo.slopeF)));
        const impactVel = Math.max(0, -M.vz + M.vx * slopeTan);
        const fTrav = P.forkTravel || 0.30, rTrav = P.rearTravel || 0.30;

        const isDownLand = bInfo.slopeF < -0.07 || !!bInfo.isLanding;
        if (whipErrDeg < 24 && rollErrDeg < 34 && pitchErrDeg < 34 && impactVel < (isDownLand ? 16.5 : 15.0)) {
          // ZONE 1: BUTTER-PLUSH 300mm SOAK + DOWNSLOPE-MATCH FLOW-BOOST + STOMP-ROOST!
          M.landZone = 1;
          const soakScale = (1 - 0.18 * slopeMatch) * (bInfo.isLanding ? 0.92 : 1.0);
          M.forkVel += impactVel * (isMx ? 0.56 : 0.72) * soakScale;
          M.rearVel += impactVel * (isMx ? 0.62 : 0.78) * soakScale;
          M.camHeaveVel += Math.min(2.5, impactVel * (flippedClean ? 0.18 : 0.15) * soakScale);
          if ((isDownLand || flippedClean) && M.airTime > 0.28) {
            M.vx *= (1.032 + 0.024 * slopeMatch + (flippedClean ? 0.018 : 0)); // Downslope- & Flip-Stomp-Flow-Boost!
            M.landFlowBoost = flippedClean ? 1.05 : 0.82;
          } else if (M.airTime > 0.32) {
            M.landFlowBoost = 0.42;
          }
          if (isMx && M.airTime > 0.26) M.roostBurst = Math.max(M.roostBurst, flippedClean ? 0.70 : 0.44);
          if (typeof padRumble === 'function') padRumble(flippedClean ? 0.28 : 0.16, flippedClean ? 0.36 : 0.24, flippedClean ? 110 : 75, 'land');
        } else if (whipErrDeg <= 52 && pitchErrDeg < 54 && impactVel < 18.0) {
          // ZONE 2: KONTROLLIERBARER WHIP-SLIDE-CATCH (mit Dreck-Fontaene & kurzem Lenker-Zuck!)
          const hardMix = whipErrDeg > 42 ? Math.min(1, (whipErrDeg - 42) / 10.0) : 0;
          M.landZone = hardMix > 0.6 ? 3 : 2;
          M.forkVel += impactVel * (0.72 + 0.22 * hardMix);
          M.rearVel += impactVel * (0.78 + 0.22 * hardMix);
          M.camHeaveVel += Math.min(2.9, impactVel * (0.19 + 0.06 * hardMix));
          const slideImpulse = Math.sin(M.whipYaw) * Math.min(9.5, M.vx * 0.36);
          M.vy += slideImpulse;
          M.landTwitch = Math.sign(M.whipYaw || 1) * (0.24 + 0.14 * hardMix);
          M.vx *= (0.94 - 0.14 * hardMix);
          M.rearSlip = Math.max(M.rearSlip, 0.76);
          M.roostBurst = Math.max(M.roostBurst, 0.68);
          if (typeof padRumble === 'function') padRumble(0.44, 0.40, 130, 'land');
        } else {
          // ZONE 3: HARTER BOTTOM-OUT / VERPATZTER BACKFLIP + STAUB-EXPLOSION + SANFTE ERHOLUNG - NIEMALS RESET!
          M.landZone = 3;
          M.forkComp = fTrav * 0.96;
          M.rearComp = rTrav * 0.96;
          M.forkVel = 0; M.rearVel = 0;
          M.bottomOut = 1.0;
          M.camHeaveVel += 3.2;
          M.vx *= (pitchErrDeg > 78 ? 0.52 : 0.68);
          M.vy += Math.sin(M.whipYaw) * Math.min(7.5, M.vx * 0.42);
          M.landTwitch = Math.sign(M.whipYaw || 1) * 0.42;
          M.rearSlip = 0.88;
          M.roostBurst = Math.max(M.roostBurst, 0.95);
          if (typeof padRumble === 'function') padRumble(0.84, 0.76, 200, 'land');
        }

        // Einschlag in die ansteigende Flanke eines Waschbretts (bei falscher Technik / Vorlehnen): bockt & bremst spuerbar!
        const whoopFaceCase = isMx && bInfo.isWhoop && bInfo.slopeF > 0.05 && (bikeFwd > 0.12 || riderDown > 0.12 || M.whoopSkim < 0.30);
        if (whoopFaceCase) {
          const casePen = Math.min(1, 0.45 + bikeFwd * 0.35 + riderDown * 0.25);
          M.vx *= (1 - 0.20 * casePen);
          M.forkVel += 3.2 * casePen;
          M.bottomOut = Math.max(M.bottomOut, 0.55 * casePen);
        }

        // Rest-Whip weich ins Chassis uebernehmen (fuer sichtbaren Slide-Catch!)
        M.lean = Math.max(-0.75, Math.min(0.75, M.whipRoll * 0.35));
        M.whipRoll *= 0.30;
        M.whipYaw *= 0.45;
        M.whipYawVel = 0; M.whipRollVel = 0; M.airPitchVel = 0; M.airPitch = 0; M.airFlipTotal = 0; M.launchVz = 0;
        M.vz = M.vx * slopeTan;
        M.rampSlope = 0;
        M.scrubActive = 0;
      }

      vfMxKameraUpdate(M, sdt, bInfo, isMx);
      M.gasAlt = gasIn; M.bremseAlt = brCombined;
      vfMotoSyncApp(M, st, gasIn, brCombined, skala);
      return;
    }

    // =========================================================================
    // 5. BODENPHASE: RIDER-REFLEX, BERM-RAIL, RUT-TRACKING, WHOOPS-SKIMMING,
    //    BRAKE-SLIDE, CLUTCH-KICK, 300-MM-FAHRWERK & ABSPRUNG-CARVE
    // =========================================================================
    // Rest-Whip nach Zone-2/3-Landung schnell und sauber geradeziehen (~0,35 s Erholung!)
    if (Math.abs(M.whipYaw) > 1e-4) M.whipYaw *= Math.exp(-sdt * 14.5);
    if (Math.abs(M.whipRoll) > 1e-4) M.whipRoll *= Math.exp(-sdt * 14.5);
    if (Math.abs(M.crossUp) > 1e-4) M.crossUp *= Math.exp(-sdt * 16.5);
    M.lipCarve += (Math.max(-1, Math.min(1, steerRoh)) - M.lipCarve) * Math.min(1, sdt * 14.0);

    const regen = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const gripRes = vfMotoBelagGriff(bInfo, P, regen, e, gasIn, leanBack, leanFwd);
    const muEff = gripRes.muEff;

    const v = Math.max(0, M.vx);
    const kmhEcht = v * 3.6;
    const speedBlend = Math.max(0, Math.min(1, (kmhEcht - 6) / 28));
    const airSteer = Math.max(0.32, 1 - Math.max(0, M.wheelie - 0.08) * 2.2);
    const steerCmd = Math.max(-1, Math.min(1, steerRoh)) * airSteer;

    // MX Rider Reflex am Boden:
    //   riderCarve > 0 (rechter Stick IN die Kurve) = schaerferes Carven & festerer Berm-Rail-Lock!
    //   riderCounter > 0 (rechter Stick ENTGEGEN Schraege) = Aussenraste belasten fuer flache Lose-Kurven-Traktion!
    const turnRef = Math.abs(M.lean) > 0.08 ? Math.sign(M.lean) : (Math.abs(steerCmd) > 0.08 ? Math.sign(steerCmd) : 0);
    const riderCarve = (isMx && turnRef !== 0) ? Math.max(0, M.riderX * turnRef) : 0;
    const riderCounter = (isMx && turnRef !== 0) ? Math.max(0, -M.riderX * turnRef) : 0;

    // Berm-Rail Zentrifugalschluss auf steilen Anliegern (nutzt bInfo.isBerm + Querneigung slopeR + Rider-Carve!):
    const bermAssist = isMx ? Math.max(-0.70, Math.min(0.70, bInfo.slopeR)) : 0;
    const bermBank = Math.abs(bermAssist);
    const bermPresent = isMx && (bInfo.isBerm || bermBank > 0.11);
    let bermTarget = 0;
    if (bermPresent && bermBank > 0.09 && v > 3.2) {
      const bankMatch = Math.max(0, Math.min(1, (-Math.sign(bermAssist) * (M.lean * 1.65 + steerCmd * 0.58 + M.riderX * 0.42) - 0.03) / 0.34));
      const bankBase = bInfo.isBerm ? Math.max(0.35, (bermBank - 0.08) / 0.38) : ((bermBank - 0.11) / 0.40);
      bermTarget = Math.min(1, bankBase * (0.38 + 0.62 * bankMatch) * (1 + 0.18 * riderCarve));
    }
    M.bermLock += (bermTarget - M.bermLock) * Math.min(1, sdt * 11.0);
    if (isMx && M.bermLock > 0.32 && v > 4.8) {
      M.bermExitBoost = Math.min(0.68, M.bermExitBoost + sdt * 2.0);
    }

    // Waschbretter ("Whoops") mit echter MX-Pro-Technik (v2.1.53):
    //   "Heck runter" (L-Stick runter -> bikeBack) + "Koerper hoch" (R-Stick hoch -> riderUp) + gleichmaessig Gas!
    //   Falsche Technik (Vorlehnen bikeFwd, Hocken riderDown, Gas weg oder Vorderradbremse R1) -> Vorderrad schlaegt ins Tal & bockt!
    let whoopBad = 0;
    const inWhoops = isMx && (bInfo.isWhoop || M.bumpRough > 0.18) && v > 3.6;
    if (inWhoops) {
      const wf = bInfo.isWhoop ? Math.max(0.82, Math.min(1, M.bumpRough / 0.22)) : Math.min(1, (M.bumpRough - 0.18) / 0.26);
      const gasSteady = Math.min(1, Math.max(0, (gasIn - 0.38) / 0.38));
      const heckOk = Math.min(1, Math.max(0, (bikeBack - 0.10) / 0.45));
      const bodyOk = Math.min(1, Math.max(0, (riderUp - 0.10) / 0.45));
      // Volle 100 % Pro-Technik mit L-Stick runter ("Heck runter") + R-Stick hoch ("Koerper hoch"), Ein-Stick funktioniert zu ~68 %
      const comboBonus = (heckOk > 0.25 && bodyOk > 0.25) ? 0.28 : 0;
      const goodTech = Math.min(1, heckOk * 0.68 + bodyOk * 0.56 + comboBonus) * gasSteady * (1 - Math.min(1, frontBrIn * 1.4));
      whoopBad = wf * Math.min(1,
        Math.max(0, (bikeFwd - 0.08) / 0.40) * 0.85
        + Math.max(0, (riderDown - 0.12) / 0.45) * 0.55
        + Math.max(0, (0.38 - gasIn) / 0.38) * 0.52
        + frontBrIn * 0.75
      );
      M.whoopSkim += (wf * goodTech - M.whoopSkim) * Math.min(1, sdt * 16.0);
    } else {
      M.whoopSkim *= Math.exp(-sdt * 6.5);
    }

    // Smooth Brake-Slide / Backing-In auf losem MX-Untergrund (L1 Hinterradbremse dreht das Heck sauber ein, R1 bremst stabil vorn!)
    const rearBrOnly = (isMx && rearBrIn > 0.14) ? rearBrIn : 0;
    if (isMx && bInfo.mat !== 4 && Math.abs(M.lean) > 0.14 && v > 3.8 && (rearBrOnly > 0.15 || (l2BrIn > 0.18 && frontBrIn < 0.9))) {
      const looseF = (bInfo.mat === 2 || bInfo.mat === 3 || bInfo.mat === 0) ? 1.18 : 0.95;
      const slideIn = Math.max(rearBrOnly * 1.12, l2BrIn * 0.82);
      const bsTarget = Math.min(1, slideIn * Math.min(1, (Math.abs(M.lean) - 0.10) / 0.40) * looseF * (1 - 0.42 * M.bermLock));
      M.brakeSlide += (bsTarget - M.brakeSlide) * Math.min(1, sdt * 13.0);
      if (M.brakeSlide > 0.24) M.roostBurst = Math.max(M.roostBurst, 0.24);
    } else {
      M.brakeSlide *= Math.exp(-sdt * 8.5);
    }

    const maxLeanRad = (P.maxLeanDeg * Math.PI / 180) * Math.min(1.0, Math.sqrt(muEff * 1.04))
      * (1 + (isMx ? (0.18 * M.bermLock * Math.max(0.28, bermBank) + 0.13 * riderCarve) : 0));
    const standUpScale = isMx ? (0.38 * (1 - 0.55 * M.brakeSlide)) : 1.0;
    const standUp = -Math.sign(M.lean) * Math.min(1, Math.abs(M.lean) / 0.65) * frontBrIn * (0.22 + 0.06 * leanFwd - 0.05 * leanBack) * speedBlend * standUpScale;
    const leanZiel = steerCmd * maxLeanRad * speedBlend + standUp * 0.45;

    const gyro = 1 + v * P.gyroFaktor;
    const agilF = 1 + 0.08 * leanFwd - 0.05 * leanBack + (isMx ? (0.14 * riderCarve) : 0);
    const omegaN = ((isMx ? 8.2 : 6.6) / Math.sqrt(gyro)) * agilF;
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

    // Echter Lenkkopfwinkel: Stand-Lenken + Gegenlenken (auch im Dirt-Powerslide!) + Nachlauf + Landungs-Zuck
    const lowSpeedSteer = steerCmd * 0.49 * (1 - speedBlend);
    const counterSteer = (-M.leanRate * 0.085 + M.lean * 0.095 - (M.vy / Math.max(4, v)) * (isMx ? 0.52 : 0.45)) * speedBlend;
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
        if (rpmUnten < P.begrenzer * (brIn > 0.2 ? 0.80 : (isMx ? 0.74 : 0.66))) {
          M.gang--; M.schaltT = P.sDown;
          if (e && typeof e.schaltTon === 'function') e.schaltTon(-1);
        }
      }
    }
    const gNowV = (P.gaenge[M.gang - 1] || 180) / 3.6;
    const kupplRpm = (v < 8.0 && gasIn > 0.05 && !leer) ? (P.leerlauf + (P.begrenzer - P.leerlauf) * (isMx ? 0.36 : 0.26) * gasIn * (1 - v / 8.0)) : 0;
    const bermExitActive = (isMx && M.bermExitBoost > 0.06 && M.bermLock < 0.28 && gasIn > 0.58)
      ? Math.min(1, M.bermExitBoost * 2.2) : 0;
    const clutchBoostRpm = (M.clutchKick > 0.05 || (M.clutchSlip || 0) > 0.05)
      ? (P.begrenzer - P.leerlauf) * Math.max(M.clutchKick, M.clutchSlip || 0) * (P.twoStroke ? 0.32 : 0.22)
      : (bermExitActive * (P.begrenzer - P.leerlauf) * (P.twoStroke ? 0.16 : 0.09));
    const rpmZiel = leer
      ? (P.leerlauf + (P.begrenzer - P.leerlauf) * gasIn * 0.95)
      : Math.max(P.leerlauf, kupplRpm, Math.min(P.begrenzer * 1.02,
          P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(4, gNowV)) + (M.rearSlip * 1850) + clutchBoostRpm + (M.schaltT > 0 ? -450 : 0)));
    M.rpm += (rpmZiel - M.rpm) * Math.min(1, sdt * 28);
    M.rpmFrac = Math.max(0, Math.min(1, (M.rpm - P.leerlauf) / Math.max(500, P.begrenzer - P.leerlauf)));

    // 7. Kombinierter Reibkreis, Zentrifugal-Berm-Traktion, Rider-Reflex-Grip, Clutch-Kick, Brake-Slide & Powerslide
    const absLean = Math.abs(M.lean);
    const cosL = Math.cos(absLean);
    const ayCamber = g * Math.tan(Math.max(-1.14, Math.min(1.14, M.lean - bermAssist * (isMx ? (0.68 + 0.18 * M.bermLock) : 0.65))));
    const centrifugalLoad = (isMx && (bermBank > 0.10 || M.bermLock > 0.2))
      ? (1 + Math.min(0.95, (Math.abs(M.ay) / g) * Math.sin(Math.max(0.16, bermBank)) * 0.88 * (0.45 + 0.55 * M.bermLock)))
      : 1.0;
    // Vorlehnen pflanzt Vorderrad in flache Kurven (+9%), Gegenlehnen drueckt Aussenraste (+10%)!
    const mxFrontBite = isMx ? (1 + 0.09 * leanFwd * (1 - 0.5 * M.bermLock) + 0.10 * riderCounter) : 1.0;
    const bermGripBonus = (1 + bermBank * (isMx ? (0.62 + 0.36 * M.bermLock) : 0.15) + (isMx ? 0.16 * M.bermLock : 0)) * centrifugalLoad * mxFrontBite;
    const muMaxQuer = P.muH * muEff * bermGripBonus * g;
    const ayEff = Math.max(-muMaxQuer, Math.min(muMaxQuer, ayCamber));
    const querAuslast = Math.min(0.96, Math.abs(ayEff) / Math.max(1, muMaxQuer));
    const laengsReserve = Math.sqrt(Math.max(0.14, 1 - querAuslast * querAuslast * (isMx ? (0.76 - 0.20 * M.bermLock) : 0.78)));

    const cut = (M.schaltT > 0 || leer) ? (leer ? 0 : 0.12) : 1.0;
    const moment = vfMotoMoment(M.rpmFrac, P);
    // Explosiver Clutch-Kick & Powerband Berm-Exit Snap (125 2T = giftige Pipe-Spitze, 450F = Druck, 450SX = Race-Snap!)
    const twoStrokePipe = (isMx && P.twoStroke && M.rpmFrac > 0.54 && M.rpmFrac < 0.95 && gasIn > 0.65)
      ? (1 + 0.12 * Math.sin(((M.rpmFrac - 0.54) / 0.41) * Math.PI)) : 1.0;
    const clutchMul = 1 + M.clutchKick * ((P.clutchBurst || (P.twoStroke ? 1.32 : 1.20)) - 1);
    const clutchSnap = clutchMul
      * (1 + bermExitActive * (P.twoStroke ? 0.20 : 0.15))
      * twoStrokePipe;
    if ((M.clutchKick > 0.25 || bermExitActive > 0.40) && v > 3.5) {
      M.roostBurst = Math.max(M.roostBurst, 0.26);
    }
    const pWatt = P.kW * 1000 * moment * clutchSnap * (0.42 + 0.58 * Math.min(1, M.rpmFrac * 1.45 + 0.22));
    // Beim sauberen Whoops-Skimming ("Heck runter & Koerper hoch") kein Leistungsabzug durch das leicht gelupfte Vorderrad!
    const wheelieLim = (isMx && M.whoopSkim > 0.15) ? 0.30 : 0.14;
    const wheelieDriveF = 1 - Math.max(0, M.wheelie - wheelieLim) * 0.85;
    const fAntriebRoh = gasIn * cut * Math.max(0.45, wheelieDriveF) * Math.min(P.m * g * (isMx ? 1.45 : 1.18), pWatt / Math.max(3.6, v));
    const traktLean = 1 + 0.14 * leanBack - 0.08 * leanFwd + (isMx ? 0.06 * riderCounter : 0);
    const bermTraktBonus = isMx ? (1 + (centrifugalLoad - 1) * 0.78 + M.bermLock * 0.16) : 1.0;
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
    // Hinterrad-Schlupf durch Clutch-Kick, Brake-Slide (Backing-In) & Sand-Surfen!
    if (isMx && M.clutchKick > 0.2 && gasIn > 0.55) slipZiel = Math.max(slipZiel, M.clutchKick * (P.twoStroke ? 0.52 : 0.40));
    if (rearBrOnly > 0.2 && v > 4) slipZiel = Math.max(slipZiel, rearBrOnly * 0.68);
    if (isMx && M.brakeSlide > 0.12) slipZiel = Math.max(slipZiel, M.brakeSlide * 0.74);
    if (gripRes.sandSurf > 0.25 && gasIn > 0.55) slipZiel = Math.max(slipZiel, gripRes.sandSurf * 0.26);
    M.rearSlip += (slipZiel - M.rearSlip) * Math.min(1, sdt * 15);

    // Getrennte Zweikreis-Bremsen fuer MX (R1 = Vorderradbremse ~64 %, L1 = Hinterradbremse ~36 %, L1+R1 / L2 = 100 %!)
    const brEffIn = isMx ? Math.min(1, frontBrIn * 0.64 + rearBrIn * 0.36) : Math.max(brIn, rearBrOnly * 0.42);
    const brProg = (!isMx && hilfen.abs > 0) ? brEffIn : (brEffIn < 0.75 ? brEffIn * 0.90 : 0.675 + (brEffIn - 0.75) * 1.30);
    const stoppieBremsAbzug = Math.max(0, -M.wheelie) * 0.45;
    const bremsLean = Math.max(0.72, 1 + 0.12 * leanBack - 0.12 * leanFwd - stoppieBremsAbzug);
    const fBremsMax = P.m * g * P.bremsG * bremsLean * muEff * Math.max(0.42, laengsReserve * 1.08);
    const fBrems = Math.min(fBremsMax, brProg * P.m * g * P.bremsG * bremsLean * 1.05) * (v > 0.12 ? 1 : 0);
    const frontSlipF = Math.max(0.55, 1 + 0.35 * leanFwd - 0.35 * leanBack) * (1 - (isMx ? (0.65 * M.bermLock + 0.45 * M.brakeSlide) : 0));
    M.frontSlip = (frontBrIn > 0.74 && absLean > 0.50 && (isMx || hilfen.abs <= 0)) ? Math.min(0.6, (frontBrIn - 0.74) * absLean * 1.4 * frontSlipF) : 0;

    // Aero, Rollwiderstand, Motorbremse, Whoops-Skim & Hangabtriebskraft (inkl. 32°-Hillclimb!)
    const whoopAeroRelief = (isMx && M.whoopSkim > 0.1) ? (1 - M.whoopSkim * 0.85) : 1.0;
    const cwEff = P.cwA * (1 - P.tuckBonus * M.tuck * (isMx && bInfo.isWhoop ? 0.15 : 1.0) + (isMx ? 0.12 : 0.65) * leanBack * whoopAeroRelief);
    const fLuft = 0.5 * 1.225 * cwEff * v * v;
    const abseitsPen = (VF.abseits && !(VF.frei && VF.frei.offen) && !isMx) ? 0.045 : 0;
    const whoopDrag = isMx ? (0.34 * whoopBad - 0.028 * M.whoopSkim) : 0;
    const fRoll = P.m * g * Math.max(0.003, 0.015 + abseitsPen + gripRes.extraDrag + whoopDrag) * (v > 0.04 ? 1 : 0);
    const fSchlepp = (1 - gasIn) * (v > 1.2 ? (45 + 115 * M.rpmFrac) : 0);
    const slopeClamped = Math.max(-0.85, Math.min(0.85, bInfo.slopeF));
    const whoopHangScale = (isMx && bInfo.isWhoop && M.whoopSkim > 0.05)
      ? (1 - (slopeClamped > 0 ? 0.92 : 0.45) * M.whoopSkim) : 1.0;
    const whoopTroughHit = (isMx && inWhoops && whoopBad > 0.10 && slopeClamped > 0.02) ? (P.m * g * 0.78 * whoopBad * Math.min(1, slopeClamped / 0.18)) : 0;
    const fHang = (bInfo.hasRelief ? (P.m * g * Math.sin(slopeClamped) * 0.78 * whoopHangScale) : 0) + whoopTroughHit;

    const ax = (fAntrieb - fBrems - fLuft - fRoll - fSchlepp - fHang) / P.m;
    M.ax = ax;
    M.vx = Math.max(0, v + ax * sdt);
    if (M.vx < 0.08 && gasIn < 0.02 && brEffIn > 0.1) M.vx = 0;

    // 8. Kurvenfahrt (echte Motorrad-Kinematik + Brake-Slide-Apex-Rotation + Carved-Rut-Tracking + Dirt-Powerslide!)
    let yawZiel = 0;
    if (M.vx > 0.4) {
      const yawLow = (M.vx / P.radstand) * Math.tan(M.steerHead) * (1 - speedBlend);
      const yawHigh = (ayEff / Math.max(3.5, M.vx)) * speedBlend;
      yawZiel = yawLow + yawHigh;
      // Brake-Slide Backing-In dreht das Bike zackig in flache Kurven hinein ("Squaring Off" wie MX vs. ATV!)
      if (isMx && M.brakeSlide > 0.08) {
        yawZiel += Math.sign(M.lean || steerCmd || 1) * M.brakeSlide * 0.48 * speedBlend;
      }
    }

    // Spurrillen-Tracking (Carved-Rut Rail) ueber bInfo.rutStrength + bInfo.rut, ohne gegen den Spieler zu kaempfen!
    const rutEff = isMx ? Math.max(typeof bInfo.rutStrength === 'number' ? bInfo.rutStrength : 0, typeof bInfo.rut === 'number' ? bInfo.rut * 0.85 : 0) : 0;
    if (isMx && rutEff > 0.28 && M.vx > 3.2) {
      const rutStr = Math.min(1, (rutEff - 0.28) / 0.52);
      if (rearBrOnly < 0.25 && M.brakeSlide < 0.25) M.vy *= Math.exp(-sdt * rutStr * (2.4 + 1.4 * M.bermLock));
      M.landTwitch *= Math.exp(-sdt * rutStr * 4.2);
      const rdx = bInfo.rutDirX || 0, rdz = bInfo.rutDirZ || 0;
      const rLen = Math.hypot(rdx, rdz);
      if (rLen > 0.5) {
        const rHNow = VF.h * Math.PI / 180;
        const fxN = Math.sin(rHNow), fzN = -Math.cos(rHNow);
        let rtx = rdx / rLen, rtz = rdz / rLen;
        let dotR = fxN * rtx + fzN * rtz;
        if (dotR < 0) { rtx = -rtx; rtz = -rtz; dotR = -dotR; }
        if (dotR > 0.72) {
          const rutErr = Math.atan2(fxN * rtz - fzN * rtx, dotR);
          const playerFade = Math.max(0.24, 1 - Math.abs(steerRoh) * 0.72) * (1 + 0.35 * M.bermLock);
          yawZiel += Math.max(-0.62, Math.min(0.62, rutErr * 1.55)) * rutStr * playerFade * speedBlend;
        }
      }
    }

    const slideSign = Math.sign(M.lean || steerCmd || 1);
    const sandFloatMul = gripRes.sandSurf > 0.1 ? (1 + 0.35 * gripRes.sandSurf) : 1.0;
    const bermSlideDamp = isMx ? (1 - 0.45 * M.bermLock) : 1.0;
    const slideControl = isMx ? (1 - 0.18 * riderCounter + 0.28 * M.brakeSlide) : 1.0;
    const slideZiel = slideSign * M.rearSlip * Math.min(1, absLean / 0.46) * Math.min(isMx ? 5.6 : 3.8, M.vx * (isMx ? 0.24 : 0.16)) * sandFloatMul * bermSlideDamp * slideControl;
    M.vy += (slideZiel - M.vy) * Math.min(1, sdt * 9.0);
    M.yawRate += (yawZiel - M.yawRate) * Math.min(1, sdt * 16.5);
    M.ay = M.vx * M.yawRate;

    VF.h += M.yawRate * sdt * 180 / Math.PI;
    const rH = VF.h * Math.PI / 180, sH = Math.sin(rH), cH = Math.cos(rH);
    VF.x += (sH * M.vx + cH * M.vy) * jeM * sdt;
    VF.y += (sH * M.vy - cH * M.vx) * jeM * sdt;
    applyMxPerimeter(false);

    // 9. Progressives 3-Zonen 300-mm-MX-Fahrwerk (USD-Gabel + Umlenkung) vs. Strassen-Gabeltauchen!
    const axG = ax / g;
    if (isMx) {
      const stiff = P.sxStiff || 1.0;
      const fTrav = P.forkTravel || 0.305, rTrav = P.rearTravel || 0.300;
      const preloadSag = M.preloadPeak * 0.088;
      // Sprungflanken-Stuetze (Mid-Stroke Hold-Up auf steilen Absprung-Rampen -> sauberer Pop!)
      const faceLoad = (bInfo.hasRelief && (bInfo.slopeF > 0.12 || bInfo.isLip) && v > 5.0)
        ? Math.min(0.058, Math.max(0.08, bInfo.slopeF) * v * 0.0076) : 0;
      const sandNoseDive = gripRes.sandBog * 0.042 - gripRes.sandSurf * 0.025;
      const whoopFrontLight = -M.whoopSkim * 0.042 + whoopBad * 0.036;
      const whoopRearPlant = M.whoopSkim * 0.032; // Heck runter auf Waschbrettern!
      const frontBrakeDiveBoost = frontBrIn * 0.026 * (v > 2 ? 1 : 0);
      const fStatic = Math.max(0.015, Math.min(fTrav * 0.85, 0.068 + preloadSag * 0.92 + faceLoad * 0.90 + sandNoseDive + whoopFrontLight + frontBrakeDiveBoost + Math.max(0, -axG) * 0.105 * (1 + 0.22 * leanFwd)));
      const rStatic = Math.max(0.015, Math.min(rTrav * 0.85, 0.072 + preloadSag * 1.24 + faceLoad * 1.08 + whoopRearPlant + Math.max(0, axG) * 0.108 * (1 + 0.24 * leanBack)));

      // Getrennte Vorder-/Hinterrad-Bodenanregung fuer echtes Wellenlaufen ueber Whoops!
      const bumpF = bInfo.hasRelief ? Math.max(-5.5, Math.min(7.0, (frontGroundVz * 0.72 + groundVz * 0.28) * (0.36 - 0.16 * M.whoopSkim))) : 0;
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
      const fAcc = kF * (fStatic - M.forkComp) - cF * M.forkVel + bumpF * 9.2 + whoopBad * 1.8;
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
    const wheelieSchwelle = Math.max(0.28, P.wheelieSchwelle + leanFwd * 0.48 - leanBack * 0.40 - (isMx ? M.clutchKick * 0.14 : 0));
    const stoppieSchwelle = Math.max(0.55, P.stoppieSchwelle - leanFwd * 0.42);
    let pitchZiel = 0;
    if (axG > wheelieSchwelle && absLean < 0.28 && M.gang <= (leanBack > 0.30 ? 3 : 2)) {
      pitchZiel = Math.min(isMx ? 0.46 : 0.38, (axG - wheelieSchwelle) * (0.48 + leanBack * 0.26));
    } else if (leanFwd > 0.22 && frontBrIn > 0.35 && -axG > stoppieSchwelle && absLean < 0.22 && M.vx > 4.0) {
      const stoppieF = Math.min(1, (leanFwd - 0.22) / 0.78);
      pitchZiel = -Math.min(0.24, (-axG - stoppieSchwelle) * 0.32 * stoppieF);
    }
    // Whoops-Skimming ("Heck runter & Koerper hoch") & Sand-Surfen halten das Vorderrad federleicht ueber den Kuppen!
    if (isMx && frontBrIn < 0.15 && M.vx > 4.0 && pitchZiel >= 0) {
      const lightFront = Math.max(M.whoopSkim * 0.25 + (bInfo.isWhoop ? bikeBack * 0.06 : 0), gripRes.sandSurf * 0.10);
      if (lightFront > pitchZiel) pitchZiel = lightFront;
    }
    const pAcc = 44 * (pitchZiel - M.wheelie) - 11 * M.wheelieRate;
    M.wheelieRate += pAcc * sdt;
    M.wheelie = Math.max(-0.26, Math.min(0.46, M.wheelie + M.wheelieRate * sdt));
    if (pitchZiel >= 0 && M.wheelie < 0 && leanFwd <= 0.22) {
      M.wheelie = 0;
      if (M.wheelieRate < 0) M.wheelieRate = 0;
    }

    // 10. 3D-Sprung-Erkennung am Absprung (echte ballistische Kuppenabloesung + Pre-Load Pop + Scrub + Lip-Carve Whip!)
    if (bInfo.hasRelief) {
      const bNext = vfMotoBodenInfo(VF.x, VF.y, VF.h, P, mxOpt);
      const slopeNow = bNext.slopeF;
      const slopeTanNow = Math.tan(Math.max(-0.85, Math.min(0.95, slopeNow)));
      // Spitzensteigung der Lippe ueber ~260 ms (auf Lippen) bzw. 170 ms merken (konsistenter Absprung auch auf runden Tabletops!)
      const rampTau = (bInfo.isLip || bNext.isLip || slopeNow > 0.08) ? 0.26 : 0.17;
      if (slopeNow > M.rampSlope) M.rampSlope = slopeNow;
      else M.rampSlope *= Math.exp(-sdt / rampTau);

      const vzGround = M.vx * slopeTanNow;
      // Beim sauberen Whoops-Skimming (bInfo.isWhoop + "Heck runter & Koerper hoch") bleibt das Hinterrad kraftschluessig ueber ALLE 12 Waschbretter (auch bei 0,44 rad Wellenflanke)!
      const whoopHold = (isMx && ((bInfo.isWhoop && M.rampSlope < 0.65) || (M.bumpRough > 0.24 && M.rampSlope < 0.44)) && M.whoopSkim > 0.14)
        ? Math.min(1, M.whoopSkim * 1.45) : 0;
      const vzBallistic = M.vz - g * sdt;
      const unloading = M.vx > 4.8 && (vzBallistic > vzGround + 0.02);
      const predVz = unloading ? vzBallistic : vzGround;
      const predZ = unloading ? (M.worldZ + M.vz * sdt - 0.5 * g * sdt * sdt) : bNext.zM;
      const droopGap = predZ - bNext.zM;
      const droopThresh = isMx ? (0.055 + whoopHold * 0.26) : 0.095;
      const crestBreak = M.vx > 5.0 && M.rampSlope > (0.105 + whoopHold * 0.52) && (slopeNow < M.rampSlope - 0.062);
      const dropOff = M.vx > 4.8 && (droopGap > droopThresh);
      const seatPop = isMx && !bInfo.isWhoop && M.preloadTimer > 0 && M.vx > 5.8 && M.rampSlope > 0.065 && slopeNow < M.rampSlope - 0.022;

      if (crestBreak || dropOff || seatPop) {
        let launchSlope = Math.max(slopeNow, M.rampSlope * 0.94);
        const onFmxSteel = isMx && (bInfo.mat === 4 || M.fmxRampMem > 0);
        const reboundPop = isMx ? Math.max(0, Math.min(onFmxSteel ? 0.28 : 0.58, ((M.rearComp || 0) - 0.080) * 3.2)) : 0;
        let baseVz = Math.max(predVz, M.vx * Math.tan(Math.max(0, Math.min(0.94, launchSlope))) * (dropOff ? 0.90 : 1.0) + reboundPop);
        // Auf Waschbrettern (Whoops): falsche Technik (Vorlehnen / Hocken) katapultiert NICHT sauber 3 m hoch ueber 6 Wellen,
        // sondern staucht das Vorderrad mit spuerbarem Tempoverlust & flachem Bocken direkt in das naechste Wellental!
        let whoopBuckPitch = 0;
        if (isMx && bInfo.isWhoop && M.whoopSkim < 0.50) {
          const buckF = Math.min(1, Math.max(0.35, whoopBad * 1.1 + (0.50 - M.whoopSkim)));
          baseVz = Math.min(baseVz * (0.48 - 0.14 * buckF), 3.1 - 0.9 * buckF);
          M.vx *= (1 - 0.15 * buckF);
          M.forkVel += 3.6 * buckF;
          whoopBuckPitch = -2.6 * buckF;
        }
        if (baseVz > (isMx ? 1.40 : 2.15) || droopGap > 0.12) {
          // SCRUB: starke Schraeglage + Vorlehnen (oder Dual-Stick Reflex-Scrub) -> -15 % bis -25 % Hoehe bei 100 % Speed!
          const isScrub = isMx && (
            (Math.abs(M.lean) > 0.36 && (effLeanY > 0.25 || rightGrip > 0.45))
            || (Math.abs(M.lean) > 0.34 && Math.abs(M.riderX) > 0.45)
          );
          if (isScrub) {
            const scrubStr = Math.min(1,
              Math.max(0, (Math.abs(M.lean) - 0.34) / 0.38) * 0.60
              + Math.max(0, (effLeanY - 0.25) / 0.65, Math.abs(M.riderX) * 0.75, rightGrip * 0.7) * 0.40
            );
            const heightCut = 0.16 + 0.10 * scrubStr; // exakt -16 % bis -26 % Gipfelhoehe!
            baseVz *= Math.sqrt(Math.max(0.66, 1 - heightCut));
            M.vx *= (1 + 0.025 * scrubStr); // Scrub haelt 100 % Vorwaertsdruck!
            M.scrubActive = 0.55 + 0.45 * scrubStr;
            const sg = Math.sign(M.lean || M.riderX || 1);
            M.whipRoll = sg * (0.62 + 0.28 * scrubStr);
            M.whipYaw = sg * (0.38 + 0.24 * scrubStr);
            M.whipYawVel = sg * (1.9 + 1.3 * scrubStr);
            M.whipRollVel = sg * (1.7 + 1.1 * scrubStr);
            M.preloadTimer = 0; M.preloadCharge = 0; M.preloadPeak = 0;
          } else {
            const seatBounceAuto = (isMx && M.preloadTimer <= 0 && M.preloadPeak > 0.25) ? (M.preloadPeak * 0.55) : 0;
            const popCharge = (M.preloadTimer > 0 && M.preloadCharge > 0.10) ? M.preloadCharge : seatBounceAuto;
            if (popCharge > 0.10) {
              // PRE-LOAD / SEAT-BOUNCE: knackige +18 % bis +32 % vertikaler Pop fuer 25/35-m-FMX & Pro-Triples!
              const popFrac = (0.16 + 0.12 * Math.min(1, popCharge)) * (P.preloadPop || 1.0);
              baseVz = baseVz * (1 + popFrac) + 0.20 * popCharge;
              M.preloadPopVis = 1.0;
              M.preloadTimer = 0; M.preloadCharge = 0; M.preloadPeak = 0;
            }
            M.scrubActive = 0;
            // Lip-Carve-Impuls fuer muhelose Dual-Stick- & 1-Stick-MotoWhips direkt aus dem Absprung heraus!
            const carveSig = Math.abs(steerRoh) > 0.22 ? steerRoh : M.lipCarve;
            if (isMx && (Math.abs(carveSig) > 0.22 || Math.abs(M.lean) > 0.20 || Math.abs(M.riderX) > 0.25)) {
              const agil0 = P.whipAgil || 1.0;
              const rawDir = Math.abs(carveSig) > 0.22 ? carveSig : (Math.abs(M.lean) > 0.20 ? M.lean : -M.riderX);
              const dir = Math.sign(rawDir || 1);
              const mag = Math.min(1, Math.max(Math.abs(carveSig), Math.abs(M.lean) * 0.85, Math.abs(M.riderX) * 0.85));
              M.whipRoll = Math.max(-0.56, Math.min(0.56, M.lean * 0.52 + M.riderX * 0.22));
              M.whipYawVel = dir * (2.2 + 2.0 * mag) * agil0;
              M.whipRollVel = (Math.abs(M.riderX) > 0.22 ? Math.sign(M.riderX) : dir) * (1.8 + 1.8 * mag) * agil0;
            }
          }
          M.airborne = true;
          M.airTime = 0;
          M.peakAirZ = 0;
          M.vz = baseVz;
          M.launchVz = baseVz;
          M.launchSlope = launchSlope;
          M.airPitch = Math.max(-0.45, Math.min(0.88, launchSlope + M.wheelie * 0.5));
          // Sanfter Backflip-Startimpuls, wenn Spieler an der Lippe schon voll zurueckzieht (oder Nasen-Buck bei falschem Whoops-Einschlag!)
          const lipBackPull = isMx && !bInfo.isWhoop && (launchSlope >= 0.26 || baseVz >= 6.0) && M.leanYCmd < -0.65;
          M.airPitchVel = whoopBuckPitch !== 0 ? whoopBuckPitch : (lipBackPull ? (2.2 + riderDown * 1.4) : 0);
          M.airFlipTotal = 0;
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

    // 11. Fahrer-Haltung: Strasse (Hanging-Off + Knee-Down) vs. MX (Attack-Pose + Pre-Load-Hocke + Berm-Sitz + Inside Leg-Out!)
    const hangZiel = Math.max(-1, Math.min(1,
      (M.lean / Math.max(0.25, maxLeanRad * 0.85)) * 0.82
      + steerCmd * 0.28 * speedBlend
      + (isMx ? M.riderX * 0.42 : 0)
    ));
    M.hangOff += (hangZiel - M.hangOff) * Math.min(1, sdt * (isMx ? 9.5 : 7.5));
    if (isMx) {
      // MX: Stehende Attack-Position (R-Stick HOCH hebt Koerper direkt hoch, R-Stick RUNTER hockt fuer Pre-Load!)
      const inTurn = Math.max(0, Math.min(1, (absLean - 0.12) / 0.36 + M.bermLock * 0.46));
      const roughStand = (bInfo.isWhoop ? 0.38 : 0) + M.bumpRough * 0.45 + M.whoopSkim * 0.32;
      const standZiel = Math.max(0.04, Math.min(1,
        0.74 + roughStand + riderUp * 0.42 - riderDown * 0.52
        - inTurn * 0.74 * (1 - Math.min(0.75, roughStand * 0.65 + riderUp * 0.55))
        - M.preloadPeak * 0.52
      ));
      M.standPose += (standZiel - M.standPose) * Math.min(1, sdt * 10.0);
      const legSitF = Math.max(0.18, 1 - M.standPose * 0.74);
      const legL = Math.max(0, Math.min(1, (-M.lean - 0.11) / 0.36 + (M.bermLock > 0.25 && M.lean < -0.08 ? 0.25 : 0))) * legSitF;
      const legR = Math.max(0, Math.min(1, ( M.lean - 0.11) / 0.36 + (M.bermLock > 0.25 && M.lean >  0.08 ? 0.25 : 0))) * legSitF;
      M.legOutL += (legL - M.legOutL) * Math.min(1, sdt * 12.0);
      M.legOutR += (legR - M.legOutR) * Math.min(1, sdt * 12.0);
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

    if ((M.rearSlip > 0.20 || M.roostBurst > 0 || M.brakeSlide > 0.22 || M.clutchKick > 0.25
      || (isMx && bInfo.source === 'mx' && M.vx > 7.5 && (bInfo.mat === 2 || M.bermLock > 0.32 || M.rearSlip > 0.12)))
      && typeof vfRauchSchritt === 'function') {
      vfRauchSchritt(sdt, Math.max(M.vx, M.roostBurst > 0 ? 15 : 0), true);
    }

    vfMxKameraUpdate(M, sdt, bInfo, isMx);
    M.gasAlt = gasIn; M.bremseAlt = brCombined;
    vfMotoSyncApp(M, st, gasIn, brCombined, skala);
  }

  // ---- Geglaettete MX-vs-ATV-Untamed/Legends Verfolgerkamera-Dynamik (500 Hz) & Read-Only-Export vfMxKameraDaten() ----
  function vfMxKameraUpdate(M, sdt, bInfo, isMx) {
    const D = M.camDyn || (M.camDyn = {
      distAdd: 0, hochAdd: 0, fovAdd: 0, latOff: 0, pitchLag: 0, heaveLag: 0,
      whipYawLag: 0, groundSmoothZ: 0, groundSmoothInit: false, helmetPitchLag: 0,
    });
    if (!isMx) {
      D.distAdd = 0; D.hochAdd = 0; D.fovAdd = 0; D.latOff = 0; D.pitchLag = 0; D.heaveLag = 0;
      D.whipYawLag = 0; D.helmetPitchLag = 0;
      return;
    }
    const s = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
    const zNow = (bInfo && typeof bInfo.zM === 'number') ? bInfo.zM : (M.groundZ || 0);
    if (!D.groundSmoothInit) { D.groundSmoothZ = zNow; D.groundSmoothInit = true; }
    const roughMode = !!(bInfo && bInfo.isWhoop) || M.bumpRough > 0.22 || M.whoopSkim > 0.12;
    const gTau = roughMode ? 0.28 : 0.13;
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
    const airH = Math.max(0, M.airZ || 0);

    // 1. distAdd (+0..+3.8 Welteinheiten): Speed + weites Herausziehen bei Big Air, MotoWhips & 360°-Backflips!
    const pitchWCam = Math.atan2(Math.sin(M.airPitch || 0), Math.cos(M.airPitch || 0));
    const flipMag = M.airborne ? Math.min(1, Math.max(0, (Math.abs(pitchWCam) - 0.85) / 0.90)) : 0;
    const airPull = M.airborne ? Math.min(2.65, 0.28 + airH * 0.19 + (M.airTime || 0) * 0.28 + flipMag * 0.85) : 0;
    const distT = Math.min(3.85,
      Math.pow(speedFrac, 1.30) * 0.70
      + airPull
      + Math.min(0.62, whipMag * 0.42 + rollMag * 0.16));
    D.distAdd += (distT - D.distAdd) * (1 - Math.exp(-sdt / 0.22));

    // 2. hochAdd (+0..+2.95): sanftes Anheben bei hohen FMX-Spruengen & Backflips, damit Landehuegel & Bike klar im Bild bleiben!
    const bigAirLift = M.airborne
      ? Math.min(2.95,
          Math.max(0, airH - 1.2) * 0.15
          + flipMag * 0.45
          + ((M.vz || 0) < 2.0 ? Math.min(1.35, Math.max(0, (2.0 - (M.vz || 0)) / 10.0) * 0.95) : 0))
      : 0;
    const hochT = Math.max(-0.15, Math.min(2.95, bigAirLift - speedFrac * 0.08));
    D.hochAdd += (hochT - D.hochAdd) * (1 - Math.exp(-sdt / 0.21));

    // 3. fovAdd (+0..+7.5°): dynamischer Tempo-, Downslope-Flow-, Clutch-Kick- & Berm-Exit-FOV-Boost!
    const flowKick = Math.min(1, (M.landFlowBoost || 0) * 1.6) * 1.8
      + Math.min(1, (M.bermExitBoost || 0) * 1.5) * (M.bermLock < 0.28 ? 0.95 : 0)
      + (M.clutchKick > 0.2 ? M.clutchKick * 1.1 : 0)
      + Math.min(1.6, whipMag * 1.20 + (M.airborne ? 0.55 : 0));
    const fovT = Math.max(0, Math.min(7.5, Math.pow(speedFrac, 1.32) * 4.2 + flowKick));
    D.fovAdd += (fovT - D.fovAdd) * (1 - Math.exp(-sdt / 0.25));

    // 4. latOff & whipYawLag: weiche Berm- & Whip-Seitenfuehrung + subtiler Schwenk bei +-80°-Whips (nie schwindelerregend!)
    const latM = M.airborne
      ? (-Math.sin(M.whipYaw || 0) * 0.56 - (M.whipRoll || 0) * 0.20)
      : (-M.hangOff * (0.28 + 0.18 * (M.bermLock || 0)) - M.lean * 0.16);
    const latT = Math.max(-1.45, Math.min(1.45, latM * s));
    D.latOff += (latT - D.latOff) * (1 - Math.exp(-sdt / 0.18));

    const yawLagT = M.airborne ? Math.max(-0.14, Math.min(0.14, (M.whipYaw || 0) * 0.14)) : 0;
    D.whipYawLag = (D.whipYawLag || 0) + (yawLagT - (D.whipYawLag || 0)) * (1 - Math.exp(-sdt / 0.24));

    // 5. pitchLag & heaveLag: seidige Whoops-Horizontdaempfung (null Mikro-Zittern!) & Landehang-Blick bei Big Air!
    const smoothComp = roughMode ? 0.85 : 0.68;
    const heaveT = Math.max(-1.15, Math.min(1.15, ((D.groundSmoothZ - zNow) * smoothComp - M.camHeaveDip * (roughMode ? 0.55 : 1.0)) * s));
    D.heaveLag += (heaveT - D.heaveLag) * (1 - Math.exp(-sdt / (roughMode ? 0.065 : 0.085)));

    const airDownLook = M.airborne
      ? Math.max(-0.28, Math.min(0.18, Math.atan2(M.vz || 0, Math.max(8, M.vx || 0)) * 0.24 - Math.min(0.16, Math.max(0, airH - 2.5) * 0.016)))
      : Math.max(-0.16, Math.min(0.16, -M.camHeaveDip * (roughMode ? 0.10 : 0.20) + (M.slopeF || 0) * (roughMode ? 0.05 : 0.12)));
    D.pitchLag += (airDownLook - D.pitchLag) * (1 - Math.exp(-sdt / 0.19));

    // Ruhige Helm-/VR-Kamera-Nickdaempfung (Math.sin gegen 2*PI-Sprung bei 360°-Backflips!)
    const hPitchTarget = M.airborne ? (Math.sin(M.airPitch || 0) * 0.26) : (M.wheelie * 0.42 - (M.forkDive - 0.068) * (roughMode ? 0.08 : 0.22));
    D.helmetPitchLag = (D.helmetPitchLag || 0) + (hPitchTarget - (D.helmetPitchLag || 0)) * (1 - Math.exp(-sdt / (roughMode ? 0.14 : 0.07)));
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
      whipYawLag: D ? (D.whipYawLag || 0) : 0,
    };
  }

  function vfMotoSyncApp(M, st, gasIn, brIn, skala) {
    const P = M.P;
    VF.ax = M.ax;
    VF.ay = M.ay;
    VF.lenkWinkel = M.steerHead;
    VF.raddreh = M.wheelRotR;
    VF.pitch = M.airborne ? Math.atan2(Math.sin(M.airPitch), Math.cos(M.airPitch)) : (M.wheelie - M.forkDive * 0.35);
    if (!VF.feder) VF.feder = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 };
    VF.feder.z = M.rearSquat * 0.4 + M.forkDive * 0.4;
    VF.feder.th = M.forkDive * 0.55 - M.rearSquat * 0.45 - M.wheelie;
    VF.feder.ph = M.lean;
    if (st) {
      const sk = skala || ((((VF.frei && VF.frei.massstab > 0) || VF.rallye) ? TACHO_SCALE : REAL_SCALE) / 3.6);
      const revAct = !!(st.brakeRevAuto && brIn > 0.02);
      const steht = Math.abs(M.vx) < 0.05 && gasIn < 0.02 && !revAct && !M.airborne;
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
      physEngine.outputs.lights.brake = brIn > 0.08 || M.rearBrake > 0.16 || M.frontBrake > 0.16;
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

    // 4. Artikulierter 9-Teile-3D-Fahrer: Strasse (Hanging-Off, Tuck, Knee-Down) vs.
    //    MX (Attack-Stand + Knie-Federung, Pre-Load-Hocke + Absprung-Streckung, Berm-Sitz + Leg-Out & MotoWhip Body-English!)
    const susAbsorb = (isMx && !M.airborne)
      ? Math.max(-0.026, Math.min(0.088, (((M.forkComp || 0) - sagRefF) + ((M.rearComp || 0) - sagRefR)) * 0.20))
      : 0;
    const preloadCrouch = (isMx && !M.airborne) ? Math.max(0, Math.min(1, M.preloadPeak || 0)) : 0;
    const popExtend = isMx ? Math.max(0, Math.min(1, M.preloadPopVis || 0)) : 0;
    const riderUpVis = isMx ? Math.max(0, M.riderY || 0) : 0;
    const riderDownVis = isMx ? Math.max(0, -(M.riderY || 0)) : 0;
    const effLeanYVis = isMx ? Math.max(-1, Math.min(1, M.leanY || 0)) : (M.leanY || 0);
    const airWhipShift = (isMx && M.airborne)
      ? Math.max(-0.122, Math.min(0.122, M.hangOff * 0.115))
      : (M.hangOff * 0.052);
    const hShiftX = isMx ? airWhipShift : (-M.hangOff * P.riderHangMax);
    const hShiftY = isMx
      ? (-Math.abs(M.hangOff) * 0.015 - susAbsorb - Math.max(preloadCrouch, riderDownVis * 0.78) * 0.068 + Math.max(popExtend, riderUpVis * 0.85) * 0.054)
      : (-Math.abs(M.hangOff) * 0.035);
    const standPoseMx = isMx ? Math.max(0, Math.min(1, M.standPose || 0)) : 0;
    const standRel = isMx ? (standPoseMx - 0.45) : 0;
    const sitBerm = isMx && !M.airborne ? Math.max(0, Math.min(1, (0.55 - standPoseMx) / 0.50)) : 0;
    const standY = isMx ? (standRel * 0.095 + riderUpVis * 0.028) : 0;
    // Im Attack-Stand & Whoops ("Koerper hoch & Heck runter") Huefte hoch und nach hinten, bei Pre-Load tief in die Hocke!
    const standZ = isMx ? (-0.048 - standRel * 0.062 + sitBerm * 0.070 - preloadCrouch * 0.042 - Math.max(0, -effLeanYVis) * 0.036) : 0;
    const pelvP = rig.pelvisPivot, torP = rig.torsoPivot, neckP = rig.neckPivot;
    const hipL = rig.hipL, hipR = rig.hipR;

    const pelvShiftZ = effLeanYVis * 0.038 + standZ;
    const pelvisW = vfKette(
      bikeW,
      vfT(pelvP[0] + hShiftX, pelvP[1] + hShiftY + standY, pelvP[2] + pelvShiftZ),
      vfRz(isMx ? (-M.hangOff * (M.airborne ? 0.22 : 0.11)) : (M.hangOff * 0.16)),
      vfT(-pelvP[0], -pelvP[1], -pelvP[2])
    );

    const leanBackVis = Math.max(0, -effLeanYVis);
    const leanFwdVis = Math.max(0, effLeanYVis);
    const tuckPitch = isMx
      ? (0.05 + M.tuck * 0.13 + standRel * 0.14 + leanFwdVis * 0.14 - leanBackVis * 0.22 + susAbsorb * 0.95 + preloadCrouch * 0.14 - popExtend * 0.10)
      : (M.tuck * 0.40 - leanBackVis * 0.22 - Math.max(0, -M.ax / 9.81) * 0.06 * (1 - leanFwdVis));
    const torsoShiftY = isMx
      ? (hShiftY + standY * 0.92 - leanFwdVis * 0.022 + leanBackVis * 0.022 - M.tuck * 0.015 - preloadCrouch * 0.016)
      : (hShiftY - M.tuck * 0.052 + leanBackVis * 0.032);
    const torsoShiftZ = isMx
      ? (standZ + leanFwdVis * 0.038 - leanBackVis * 0.056 + M.tuck * 0.018)
      : (M.tuck * 0.042 - leanBackVis * 0.045);
    const torsoRoll = isMx
      ? (-M.hangOff * (M.airborne ? 0.34 : 0.20) - (M.airborne ? (M.whipRoll || 0) * 0.20 : 0))
      : (M.hangOff * 0.30);
    const torsoYaw = (isMx && M.airborne) ? Math.max(-0.30, Math.min(0.30, (M.whipYaw || 0) * 0.28)) : 0;
    const torsoLoc = vfKette(
      vfT(torP[0] + hShiftX * 1.12, torP[1] + torsoShiftY, torP[2] + torsoShiftZ),
      vfRy(torsoYaw),
      vfRz(torsoRoll),
      vfRx(tuckPitch),
      vfT(-torP[0], -torP[1], -torP[2])
    );
    const torsoW = vfMal(bikeW, torsoLoc);

    const totalTorsoRoll = M.lean + M.whipRoll * 0.65 + torsoRoll;
    const uprightFade = M.airborne ? Math.max(0, Math.cos(M.airPitch || 0)) : 1.0;
    const headCounterRoll = -totalTorsoRoll * 0.62 * uprightFade;
    const apexYaw = (-M.hangOff * 0.24 + M.whipYaw * 0.74 - torsoYaw * 0.55) * (0.25 + 0.75 * uprightFade);
    const airLandLook = (isMx && M.airborne && (M.vz || 0) < -0.8) ? Math.min(0.24, (-(M.vz || 0) / 14) * 0.20) : 0;
    const headPitchUp = -tuckPitch * 0.72 + airLandLook;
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
      // MX: Innenbein nach vorn-aussen Richtung Vorderachse (Leg-Out!), bei MotoWhips drueckt Aussenstiefel gegen Rahmen/Kotfluegel!
      const lOutL = M.legOutL || 0, lOutR = M.legOutR || 0;
      const whipLegBias = M.airborne ? Math.max(-1, Math.min(1, (M.whipRoll || 0) * 0.95 + (M.whipYaw || 0) * 0.52)) : 0;
      const pushL = Math.max(0, whipLegBias) * 0.13;    // Bike kippt/whipt rechts -> linker (Aussen-)Stiefel drueckt Rahmen/Raste!
      const pushR = Math.max(0, -whipLegBias) * 0.13;   // Bike kippt/whipt links -> rechter (Aussen-)Stiefel drueckt Rahmen/Raste!
      const flareL = Math.max(0, -whipLegBias) * 0.08;  // Innenbein loest sich leicht fuer stylische Whip-Silhouette!
      const flareR = Math.max(0, whipLegBias) * 0.08;
      legLW = vfKette(
        bikeW,
        vfT(hipL[0] + hShiftX * 0.90 + lOutL * 0.044 + flareL * 0.35, hipL[1] + hShiftY + standY * 0.80 - pushL * 0.24 + flareL * 0.15, hipL[2] + pelvShiftZ * 0.86 + lOutL * 0.095 - pushL * 0.18),
        vfRy(lOutL * 0.18 + flareL * 0.25),
        vfRz(lOutL * 0.16 + pushL * 0.50 + flareL * 0.35),
        vfRx(-lOutL * 0.72 + pushL * 0.62 - flareL * 0.38),
        vfT(-hipL[0], -hipL[1], -hipL[2])
      );
      legRW = vfKette(
        bikeW,
        vfT(hipR[0] + hShiftX * 0.90 - lOutR * 0.044 - flareR * 0.35, hipR[1] + hShiftY + standY * 0.80 - pushR * 0.24 + flareR * 0.15, hipR[2] + pelvShiftZ * 0.86 + lOutR * 0.095 - pushR * 0.18),
        vfRy(-lOutR * 0.18 - flareR * 0.25),
        vfRz(-lOutR * 0.16 - pushR * 0.50 - flareR * 0.35),
        vfRx(-lOutR * 0.72 + pushR * 0.62 - flareR * 0.38),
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
    const elbowUp = isMx ? (0.30 + 0.70 * standPoseMx) : 0;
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
      const apexRad = M.hangOff * 0.085 + (M.whipYaw || 0) * (isMxCam ? 0.11 : 0.14);
      const rB = VF.h * Math.PI / 180 + apexRad;
      const bFx = Math.sin(rB), bFz = -Math.cos(rB);
      const camRoll = Math.max(-0.48, Math.min(0.48, M.lean * (isHood ? 0.65 : (isMxCam ? 0.42 : 0.56)) + (M.whipRoll || 0) * (isMxCam ? 0.16 : 0.22)));
      const basePitch = isHood ? 0.085 : (isMxCam ? 0.235 : 0.178);
      const dynPitch = (isMxCam && M.camDyn && typeof M.camDyn.helmetPitchLag === 'number')
        ? M.camDyn.helmetPitchLag
        : (M.wheelie * 0.45 + (M.airPitch || 0) * 0.28 - M.forkDive * 0.25);
      const sinkt = Math.tan(basePitch - dynPitch) * 30;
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

    // 2. Verfolger-Kameras ('verfolger' / 'nah' / 'naeher') - MX nutzt dynamische MX-vs-ATV-Untamed/Legends-Kameradaten!
    if (id === 'verfolger' || id === 'nah' || id === 'naeher') {
      const nah = id === 'nah', naeher = id === 'naeher';
      const isMxCam = !!(M.P && M.P.offroad);
      const mxCam = isMxCam ? vfMxKameraDaten() : null;
      const vor = (naeher ? 5.0 : nah ? 6.5 : 8.0) * s;
      const apexBlick = M.hangOff * (isMxCam ? 0.12 : 0.14) + (mxCam ? (mxCam.whipYawLag || 0) : 0);
      const rK = VF.h * Math.PI / 180 + apexBlick;
      const fxK = Math.sin(rK), fzK = -Math.cos(rK);
      let hinten, hoehe, zielH, seitOff, fovVal, chaseRoll;
      if (isMxCam && mxCam) {
        hinten  = (naeher ? 2.55 : nah ? 3.25 : 3.95) * s + mxCam.distAdd;
        hoehe   = (naeher ? 1.36 : nah ? 1.54 : 1.72) * s + airS * 0.88 + mxCam.hochAdd + mxCam.heaveLag;
        zielH   = (naeher ? 1.00 : nah ? 1.06 : 1.12) * s + airS * 0.94 + mxCam.heaveLag * 0.55 + mxCam.pitchLag * vor * 0.42;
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
