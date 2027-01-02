  // =========================================================================
  // RENNMOTORRAD- & MOTOCROSS-PHYSIK, 300-MM-FAHRWERK, MOTOWHIPS & 9-TEILE-IK (v2.1.45)
  // =========================================================================
  // Wiederverwendbare Architektur fuer Strassen-/Rennmotorraeder UND Motocross/FMX-Bikes:
  //   - cb400_84:     Murasama 400 Twin (1984)  - 395 cm3 R2 360°, 45 PS, 6-Gang, 175 kg
  //   - cafe_racer:   Albion 900 Café Racer     - 865 cm3 R2 270°, 76 PS, 5-Gang, 203 kg
  //   - superbike_v4: Valenti Corse V4 RR       - 998 cm3 V4 90°, 220 PS, 6-Gang, 173 kg
  //   - mx450f:       TerraCross 450F           - 449 cm3 1Z 4T, 60 PS, 5-Gang, 300 mm, 111 kg
  //   - mx450sx:      AlpenCross 450 SX         - 449 cm3 1Z 4T SX, 64 PS, 5-Gang, 300 mm, 107 kg
  //   - mx125_2t:     KuroCross 125 2T          - 125 cm3 1Z 2T, 41 PS, 6-Gang, 300 mm, 93 kg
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
      // 6-DOF Starrkoerper-Traegheitsmomente (kg*m^2) & reale Rad-/Antriebs-Kreiseltraegheit
      Ix0: 34.5,            // Nick-Traegheitsmoment (Querachse +X)
      Iy0: 32.5,            // Gier-Traegheitsmoment (Hochachse +Y)
      Iz0: 14.5,            // Roll-Traegheitsmoment (Laengsachse +Z)
      IwR: 1.50,            // Hinterrad + Reifen + reflektierte 450er-Kurbelwellen-/Getriebetraegheit
      IwF: 0.48,            // Vorderrad + Bremsscheibe Kreiseltraegheit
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
      Ix0: 32.5,
      Iy0: 30.2,
      Iz0: 13.4,
      IwR: 1.24,
      IwF: 0.44,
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
      Ix0: 26.5,
      Iy0: 23.0,
      Iz0: 8.5,
      IwR: 0.96,
      IwF: 0.40,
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
      clutchKickPeak: 0,    // 0..1 Spitzenstaerke des gespeicherten Schwungmassen-Stosses
      clutchCool: 0,        // s Cooldown zwischen zwei Gas-Blip-Clutch-Kicks
      clutchSlip: 0,        // 0..1 aufgebaute Kupplungs-Drehzahl bei gezogener Kupplung + Gas
      clutchIn: 0,          // 0..1 dedizierter Kupplungshebel (0 = losgelassen, 1 = voll gezogen)
      clutchEngage: 1,      // 0..1 Kupplungsschluss (1 = voll eingekuppelt, 0 = getrennt)
      clutchFlywheel: 0,    // 0..1 gespeicherte Schwungmassenenergie bei gezogener Kupplung
      clutchPrevIn: 0,
      clutchPrevHeld: false,
      gasOffTime: 0,        // s kurzes Gas-Lupfen fuer universellen Throttle-Snap-Clutch-Kick
      gasWasHigh: false,
      brakeSlide: 0,        // 0..1 geschmeidiges Hinterrad-Anbrems-Slide ("Backing-In") auf Schotter/Lehm/Sand!
      _prevBrakeSlide: 0,
      _whipReleaseT: 0,
      _steerRamp: 0,
      _twoStrokeSmokeAcc: 0,
      bermLock: 0,          // 0..1 aktiver Berm-Rail-Zentrifugalschluss in Anliegern
      bermExitBoost: 0,     // s Powerband-Exit-Snap nach Anliegerkurve
      whoopSkim: 0,         // 0..1 sauberes Whoops-Skimming ueber Wellenkuppen
      surfMat: -1,          // aktueller Belag (0..5 MX Compound, -1 sonst)
      bumpRough: 0,         // 0..1 aktuelle Bodenunruhe (triggert Attack-Pose & Whoops-Logik!)
      // 6-DOF Starrkoerper-Zustand (echte 500-Hz-Quaternion-, Drehimpuls-, 2-Rad-Federungs- & 2-Massen-Fahrerphysik fuer MX!)
      q: [1, 0, 0, 0],      // Einheitsquaternion [qw, qx, qy, qz] relativ zur Fahrtrichtung VF.h
      omega: [0, 0, 0],     // Koerper-Winkelgeschwindigkeit [wx, wy, wz] in rad/s (+X links, +Y hoch, +Z vorn)
      cgZ: null,            // m absolute Welt-Hoehe des Motorrad-Schwerpunkts
      riderRelZ: 0,         // m vertikale Fahrer-Position relativ zum Chassis (-0.19 Hocke .. +0.18 Streckung)
      riderRelVz: 0,        // m/s vertikale Relativgeschwindigkeit des 75-kg-Fahrers (3. Newtonsches Gesetz!)
      wheelOmegaF: 0,       // rad/s reale Vorderrad-Drehgeschwindigkeit (Kreiseltraegheit!)
      wheelOmegaR: 0,       // rad/s reale Hinterrad-Drehgeschwindigkeit (Rev-Tap / L1 Brake-Tap Gyro!)
      contactF: true,       // physischer Vorderrad-Bodenkontakt
      contactR: true,       // physischer Hinterrad-Bodenkontakt
      fnF: 0,               // N aktuelle Vorderrad-Normalkraft
      fnR: 0,               // N aktuelle Hinterrad-Normalkraft
      invertedT: 0,         // s Dauer in Kopflage fuer weiches Aufrichten ohne Reset
      _rbInit: false,
      _lastIx: P.Ix0 || 38.0,
      _lastWorldZ: 0,
      _lastAirPitch: 0,
      _lastLean: 0,
      _lastAirborne: false,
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
        worldSmoothZ: 0,
        worldSmoothInit: false,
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
  function vfMotoResetState(M) {
    if (!M) return;
    const P = M.P || {};
    M.airborne = false; M.airZ = 0; M.airTime = 0; M.peakAirZ = 0;
    M.vz = 0; M.vx = 0; M.vy = 0; M.yawRate = 0;
    M.lean = 0; M.leanRate = 0; M.wheelie = 0; M.wheelieRate = 0;
    M.whipYaw = 0; M.whipYawVel = 0; M.whipRoll = 0; M.whipRollVel = 0;
    M.airPitch = 0; M.airPitchVel = 0; M.airFlipTotal = 0;
    M.groundZInit = false;
    M.q = [1, 0, 0, 0];
    M.omega = [0, 0, 0];
    M.cgZ = null;
    M.riderRelZ = 0; M.riderRelVz = 0;
    M.wheelOmegaF = 0; M.wheelOmegaR = 0;
    M.contactF = true; M.contactR = true;
    M.fnF = 0; M.fnR = 0; M.invertedT = 0;
    M.clutchIn = 0; M.clutchEngage = 1; M.clutchFlywheel = 0; M.clutchKick = 0; M.clutchKickTimer = 0; M.clutchKickPeak = 0; M.clutchPrevIn = 0;
    M._whipReleaseT = 0; M._prevBrakeSlide = 0; M._steerRamp = 0; M._twoStrokeSmokeAcc = 0;
    if (M.camDyn) { M.camDyn.groundSmoothInit = false; M.camDyn.worldSmoothInit = false; }
    M._rbInit = false; M._lastIx = P.Ix0 || 38.0;
    M._lastWorldZ = 0; M._lastAirPitch = 0; M._lastLean = 0; M._lastAirborne = false;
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

  // Laengs-Gewichtsverlagerung des Fahrers (MotoGP + MX Bike-Pitch / Pre-Load / Scrub):
  //   +1 = nach vorn lehnen (Linker Stick hoch / E / Touch-Lenkfeld hoch; Strassen-Bike zusaetzlich Shift)
  //   -1 = nach hinten lehnen (Linker Stick runter / Q / Touch-Lenkfeld runter; Strassen-Bike zusaetzlich Control)
  //   Bei MX-Bikes ist Shift fuer die echte Kupplung reserviert & Control vermieden (kein Ctrl+W Tab-Schliessen!).
  function vfMotoLeanYEingabe(override, isMxFlag) {
    if (typeof override === 'number' && Number.isFinite(override)) {
      return Math.max(-1, Math.min(1, override));
    }
    const isMxMode = isMxFlag !== undefined ? !!isMxFlag : vfIstMxBike();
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
        if (keys.has('e') || (!isMxMode && keys.has('Shift'))) val += 1;
        if (keys.has('q') || (!isMxMode && keys.has('Control'))) val -= 1;
      }
    }
    return Math.max(-1, Math.min(1, val));
  }

  // Rechter Stick / VR-Rechtsstick / Tasten I/J/K/L & Pfeiltasten (MX) fuer unabhaengigen MX-vs-ATV Rider Reflex
  // (Gegengewicht, Gewichtsverlagerung Vor/Zurueck & Kurven-Carve am Boden, Dual-Stick MotoWhips & Pre-Load!)
  function vfMotoRiderEingabe(mxOpt, isMxFlag) {
    if (mxOpt && (typeof mxOpt.riderX === 'number' || typeof mxOpt.riderY === 'number')) {
      return {
        x: Math.max(-1, Math.min(1, mxOpt.riderX || 0)),
        y: Math.max(-1, Math.min(1, mxOpt.riderY || 0)),
      };
    }
    const isMxMode = isMxFlag !== undefined ? !!isMxFlag : vfIstMxBike();
    let rx = 0, ry = 0;
    const sR = (typeof VF !== 'undefined' && VF) ? VF.stick : null;
    const padMs = (typeof VF_DREH_PAD_MS === 'number') ? VF_DREH_PAD_MS : 450;
    if (sR && performance.now() - sR.t < padMs) {
      // vfStickSetzen quadriert den Stick -> sanfte Entzerrung (^0.72) fuer feinfuehliges MX-Reflex-Ansprechen!
      if (Number.isFinite(sR.x) && Math.abs(sR.x) > 1e-4) rx += Math.sign(sR.x) * Math.pow(Math.min(1, Math.abs(sR.x)), 0.72);
      if (Number.isFinite(sR.y) && Math.abs(sR.y) > 1e-4) ry += -Math.sign(sR.y) * Math.pow(Math.min(1, Math.abs(sR.y)), 0.72);
    }
    if (typeof keys !== 'undefined' && keys && typeof keys.has === 'function') {
      if (keys.has('l') || (isMxMode && keys.has('ArrowRight'))) rx += 1;
      if (keys.has('j') || (isMxMode && keys.has('ArrowLeft')))  rx -= 1;
      if (keys.has('i') || (isMxMode && keys.has('ArrowUp')))    ry += 1;
      if (keys.has('k') || (isMxMode && keys.has('ArrowDown')))  ry -= 1;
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

    // 1b. Costa Corsa 4x4 km Open World (60d8-openworld.js: 12 Untergruende, Bruecken-Decks, MX-Bowl, Sandduenen & Alpenpass!)
    if (typeof vfOwAktiv === 'function' && vfOwAktiv() && typeof vfOwBoden === 'function') {
      const sOw = (typeof VF_OW_MASSSTAB === 'number' && VF_OW_MASSSTAB > 0) ? VF_OW_MASSSTAB : s;
      const bC = vfOwBoden(x, y, VF.owLastYM);
      const refY = bC ? bC.zM : VF.owLastYM;
      if (typeof refY === 'number') VF.owLastYM = refY;
      const bF = vfOwBoden(x + fx * wbHalf, y + fz * wbHalf, refY);
      const bR = vfOwBoden(x - fx * wbHalf, y - fz * wbHalf, refY);
      const bRight = vfOwBoden(x + rx * 0.55 * s, y + rz * 0.55 * s, refY);
      const bLeft = vfOwBoden(x - rx * 0.55 * s, y - rz * 0.55 * s, refY);
      const slopeF = Math.atan2(bF.zM - bR.zM, Math.max(0.4, (P && P.radstand) || 1.48));
      const slopeR = Math.atan2(bRight.zM - bLeft.zM, 1.10);
      return {
        zM: bC.zM, zFrontM: bF.zM, zRearM: bR.zM, slopeF, slopeR, mat: bC.mat,
        rut: bC.rut || 0, rutStrength: bC.rutStrength || 0, rutDirX: bC.rutDirX || 0, rutDirZ: bC.rutDirZ || 0,
        onTrack: !!(bC.onRoad || bC.isMx),
        isWhoop: !!(bC.isWhoop || bF.isWhoop || bR.isWhoop),
        isLip: !!(bC.isLip || bF.isLip),
        isBerm: !!(bC.isBerm || Math.abs(slopeR) > 0.14),
        isLanding: !!(bC.isLanding || bF.isLanding),
        xM: x / sOw, zMCoord: y / sOw, scaleMx: sOw,
        hasRelief: true, source: 'ow',
      };
    }

    // 1c. Infinite Autobahn (vfAbBodenHoehe: Steigungen, Kuppen & Kurvenueberhoehung!)
    if (typeof VF !== 'undefined' && VF && VF.autobahn && typeof vfAbBodenHoehe === 'function') {
      const sAb = (typeof VF_AB_MASSSTAB === 'number' && VF_AB_MASSSTAB > 0) ? VF_AB_MASSSTAB : s;
      const wbAb = ((P && P.radstand) || 1.48) * 0.5 * sAb;
      const zC = vfAbBodenHoehe(x, y) / sAb;
      const zF = vfAbBodenHoehe(x + fx * wbAb, y + fz * wbAb) / sAb;
      const zR = vfAbBodenHoehe(x - fx * wbAb, y - fz * wbAb) / sAb;
      const zRt = vfAbBodenHoehe(x + rx * 0.55 * sAb, y + rz * 0.55 * sAb) / sAb;
      const zLt = vfAbBodenHoehe(x - rx * 0.55 * sAb, y - rz * 0.55 * sAb) / sAb;
      const slopeF = Math.atan2(zF - zR, Math.max(0.4, (P && P.radstand) || 1.48));
      const slopeR = Math.atan2(zRt - zLt, 1.10);
      return { zM: zC, zFrontM: zF, zRearM: zR, slopeF, slopeR, mat: -1, rut: 0, rutStrength: 0, rutDirX: 0, rutDirZ: 0, onTrack: true, isWhoop: false, isLip: false, isBerm: Math.abs(slopeR) > 0.08, isLanding: false, scaleMx: sAb, hasRelief: true, source: 'autobahn' };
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
    let muBoden = (info && info.source === 'ow') ? 1.0 : ((e && e.config && e.config.gripScale) || 1.0);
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
    } else if (info.source === 'ow' && info.mat >= 0) {
      const owBel = (typeof VF_OW_BELAEGE !== 'undefined' && VF_OW_BELAEGE[info.mat]) ? VF_OW_BELAEGE[info.mat] : null;
      if (owBel) {
        muBoden *= isMx ? (owBel.muMx || 1.0) : (owBel.muStreet || owBel.grip || 0.85);
        extraDrag = (owBel.drag || 0) * (isMx ? 0.12 : 0.22);
        if (isMx && info.mat === 4) {
          const gIn = typeof gasIn === 'number' ? gasIn : 0;
          const lBk = typeof leanBack === 'number' ? leanBack : 0;
          const lFw = typeof leanFwd === 'number' ? leanFwd : 0;
          sandSurf = Math.min(1, Math.max(0, (gIn - 0.30) / 0.55) * (0.45 + 0.55 * Math.min(1, lBk / 0.55)));
          sandBog = Math.min(1, Math.max(0, (0.32 - gIn) / 0.32) * 0.62 + Math.max(0, lFw - 0.14) * 0.72);
          extraDrag = extraDrag * (1 - 0.50 * sandSurf) + 0.028 * sandBog;
          muBoden *= (1 + 0.12 * sandSurf - 0.08 * sandBog);
        }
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

  // =========================================================================
  // 6-DOF QUATERNION- & STARRKOERPER-HELFER FUER ECHTE 500-HZ-MX-PHYSIK
  //   OmegaSim-Koerperachsen: +X = links, +Y = oben, +Z = vorn (rechtshaendig)
  //   q = qY(-whipYaw) * qZ(roll) * qX(-pitch) entspricht 1:1 vfRy(-whipYaw)*vfRz(roll)*vfRx(-pitch)
  // =========================================================================
  function vfQNorm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]);
    if (l > 1e-9 && Number.isFinite(l)) {
      const inv = 1 / l;
      q[0] *= inv; q[1] *= inv; q[2] *= inv; q[3] *= inv;
    } else {
      q[0] = 1; q[1] = 0; q[2] = 0; q[3] = 0;
    }
    return q;
  }
  function vfQRotVec(q, v) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [
      vx + w * tx + (y * tz - z * ty),
      vy + w * ty + (z * tx - x * tz),
      vz + w * tz + (x * ty - y * tx),
    ];
  }
  function vfQInvRotVec(q, v) {
    const w = q[0], x = -q[1], y = -q[2], z = -q[3];
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [
      vx + w * tx + (y * tz - z * ty),
      vy + w * ty + (z * tx - x * tz),
      vz + w * tz + (x * ty - y * tx),
    ];
  }
  function vfQToMat4(q) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    return [
      1 - 2 * (yy + zz), 2 * (xy + wz),     2 * (xz - wy),     0,
      2 * (xy - wz),     1 - 2 * (xx + zz), 2 * (yz + wx),     0,
      2 * (xz + wy),     2 * (yz - wx),     1 - 2 * (xx + yy), 0,
      0,                 0,                 0,                 1,
    ];
  }
  function vfQFromEulerLocal(whipYaw, roll, pitch) {
    const a = -(whipYaw || 0) * 0.5;
    const b = (roll || 0) * 0.5;
    const c = -(pitch || 0) * 0.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const cb = Math.cos(b), sb = Math.sin(b);
    const cc = Math.cos(c), sc = Math.sin(c);
    // qY(a) * qZ(b) * qX(c)
    const w1 = ca * cb, x1 = 0, y1 = sa * cb, z1 = ca * sb;
    const w2 = sa * sb; // wait: exact qY*qZ:
    // (ca, 0, sa, 0) * (cb, 0, 0, sb) = (ca*cb, sa*sb, sa*cb, ca*sb)
    const yzW = w1, yzX = w2, yzY = y1, yzZ = z1;
    return vfQNorm([
      yzW * cc - yzX * sc,
      yzW * sc + yzX * cc,
      yzY * cc + yzZ * sc,
      yzZ * cc - yzY * sc,
    ]);
  }
  function vfQToEulerLocal(q, prevYaw) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    const r00 = 1 - 2 * (yy + zz);
    const r10 = 2 * (xy + wz);
    const r20 = 2 * (xz - wy);
    const r11 = 1 - 2 * (xx + zz);
    const r12 = 2 * (yz - wx);
    const r02 = 2 * (xz + wy);
    const r22 = 1 - 2 * (xx + yy);
    const sRoll = Math.max(-1, Math.min(1, r10));
    const roll = Math.asin(sRoll);
    const cRoll = Math.cos(roll);
    let pitch, whipYaw;
    if (cRoll > 0.03) {
      pitch = Math.atan2(r12, r11);
      whipYaw = Math.atan2(r20, r00);
    } else {
      whipYaw = typeof prevYaw === 'number' ? prevYaw : 0;
      pitch = Math.atan2(-r02, r22);
    }
    return { whipYaw, roll, pitch };
  }
  function vfQStep(q, wx, wy, wz, dt) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const h = 0.5 * dt;
    q[0] = w + h * (-x * wx - y * wy - z * wz);
    q[1] = x + h * ( w * wx + y * wz - z * wy);
    q[2] = y + h * ( w * wy - x * wz + z * wx);
    q[3] = z + h * ( w * wz + x * wy - y * wx);
    return vfQNorm(q);
  }

  // Exakte 3D-Bodenhoehe & Flaechennormale (im Heading-Frame: +X links, +Y hoch, +Z vorn) an einem Rad-Aufstandspunkt
  function vfMotoMxBodenPunkt(xW, yW, hDeg, bInfo, mxOpt, fx, fz, lx, lz, fallbackZ) {
    const sDef = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
    if (mxOpt && typeof mxOpt.groundFn === 'function') {
      const g = mxOpt.groundFn(xW, yW, hDeg);
      if (g) {
        const zM = (typeof g.zM === 'number') ? g.zM : fallbackZ;
        const tF = Math.tan(Math.max(-1.1, Math.min(1.1, g.slopeF || 0)));
        const tR = Math.tan(Math.max(-1.1, Math.min(1.1, g.slopeR || 0)));
        const invL = 1 / Math.hypot(tR, 1, -tF);
        return { zM, nL: tR * invL, nU: invL, nF: -tF * invL, mat: typeof g.mat === 'number' ? g.mat : bInfo.mat, isWhoop: !!g.isWhoop, isBerm: !!g.isBerm, isLanding: !!g.isLanding };
      }
    }
    if (bInfo.source === 'mx' && typeof vfMxBoden === 'function') {
      const b = vfMxBoden(xW, yW);
      // vfMxBoden liefert Welt-Normale (nx, ny, nz) -> Projektion in Heading-Frame (+X links, +Y hoch, +Z vorn)
      const nL = b.nx * lx + b.nz * lz;
      const nU = b.ny;
      const nF = b.nx * fx + b.nz * fz;
      return { zM: b.zM, nL, nU, nF, mat: b.mat, isWhoop: !!b.isWhoop, isBerm: !!b.isBerm, isLanding: !!b.isLanding };
    }
    if (bInfo.source === 'ow' && typeof vfOwBoden === 'function') {
      const b = vfOwBoden(xW, yW, fallbackZ);
      const nL = b.nx * lx + b.nz * lz;
      const nU = b.ny;
      const nF = b.nx * fx + b.nz * fz;
      return { zM: b.zM, nL, nU, nF, mat: b.mat, isWhoop: !!b.isWhoop, isBerm: !!b.isBerm, isLanding: !!b.isLanding };
    }
    if (bInfo.source === 'autobahn' && typeof VF !== 'undefined' && VF && VF.autobahn && typeof vfAbBodenHoehe === 'function') {
      const sAb = (typeof VF_AB_MASSSTAB === 'number' && VF_AB_MASSSTAB > 0) ? VF_AB_MASSSTAB : sDef;
      const eps = 0.35 * sAb;
      const zC = vfAbBodenHoehe(xW, yW) / sAb;
      const zF = vfAbBodenHoehe(xW + fx * eps, yW + fz * eps) / sAb;
      const zL = vfAbBodenHoehe(xW + lx * eps, yW + lz * eps) / sAb;
      const df = (zF - zC) / 0.35, dl = (zL - zC) / 0.35;
      const invL = 1 / Math.hypot(-dl, 1, -df);
      return { zM: zC, nL: -dl * invL, nU: invL, nF: -df * invL, mat: -1, isWhoop: false, isBerm: Math.abs(dl) > 0.08, isLanding: false };
    }
    if (bInfo.source === 'rallye' && typeof VF !== 'undefined' && VF && VF.rallye && typeof vfRallyeBodenH === 'function') {
      const R = VF.rallye, eps = 0.35 * sDef;
      const zC = vfRallyeBodenH(R, xW, yW) / sDef;
      const zF = vfRallyeBodenH(R, xW + fx * eps, yW + fz * eps) / sDef;
      const zL = vfRallyeBodenH(R, xW + lx * eps, yW + lz * eps) / sDef;
      const df = (zF - zC) / 0.35, dl = (zL - zC) / 0.35;
      const invL = 1 / Math.hypot(-dl, 1, -df);
      return { zM: zC, nL: -dl * invL, nU: invL, nF: -df * invL, mat: -1, isWhoop: false, isBerm: false, isLanding: false };
    }
    if (bInfo.source === 'gravelpark' && typeof vfGpReliefH === 'function') {
      const eps = 0.35 * sDef;
      const zC = vfGpReliefH(xW, yW) / sDef;
      const zF = vfGpReliefH(xW + fx * eps, yW + fz * eps) / sDef;
      const zL = vfGpReliefH(xW + lx * eps, yW + lz * eps) / sDef;
      const df = (zF - zC) / 0.35, dl = (zL - zC) / 0.35;
      const invL = 1 / Math.hypot(-dl, 1, -df);
      return { zM: zC, nL: -dl * invL, nU: invL, nF: -df * invL, mat: -1, isWhoop: false, isBerm: false, isLanding: false };
    }
    const tF = Math.tan(Math.max(-1.1, Math.min(1.1, bInfo.slopeF || 0)));
    const tR = Math.tan(Math.max(-1.1, Math.min(1.1, bInfo.slopeR || 0)));
    const invL = 1 / Math.hypot(tR, 1, -tF);
    return { zM: fallbackZ, nL: tR * invL, nU: invL, nF: -tF * invL, mat: bInfo.mat, isWhoop: !!bInfo.isWhoop, isBerm: !!bInfo.isBerm, isLanding: !!bInfo.isLanding };
  }

  // Progressives 3-Zonen 300-mm-MX-Feder-Daempfer-Gesetz (Newton, strikt >= 0: Reifen kleben nie am Boden!)
  //   Zone 1 (0..65%): plueschiger Ansprechbereich + Vorspannung (exakte statische Balance bei sag)
  //   Zone 2 (65..80%): straffer Mid-Stroke Hold-Up fuer Rampen & Anlieger
  //   Zone 3 (80..100%): hydraulischer Durchschlags-Konus + mechanischer Endanschlag
  function vfMxFederKraft(comp, compVel, travel, sag, fnStatic, stiff, isRear) {
    if (comp <= 0.0005) return 0;
    const u = comp / Math.max(0.10, travel);
    const uSag = sag / Math.max(0.10, travel);
    // Reale MX-Radfederrate (N/m): vorn ~9.8 kN/m, hinten ~11.6 kN/m (mit Umlenkungs-Progression)
    const k1 = (isRear ? 11600 : 9800) * stiff;
    const fPre = Math.max(0, fnStatic - k1 * sag);
    let fSpr;
    if (u <= 0.65) {
      // Leichte Umlenkungs-Progression hinten
      const prog = isRear ? (1 + 0.22 * Math.max(0, u - uSag) / 0.45) : 1.0;
      fSpr = fPre + k1 * comp * prog;
    } else if (u <= 0.80) {
      const f65 = fPre + k1 * (0.65 * travel) * (isRear ? (1 + 0.22 * (0.65 - uSag) / 0.45) : 1.0);
      const du = (u - 0.65) * travel;
      fSpr = f65 + k1 * 1.95 * du;
    } else if (u <= 1.0) {
      const f65 = fPre + k1 * (0.65 * travel) * (isRear ? (1 + 0.22 * (0.65 - uSag) / 0.45) : 1.0);
      const f80 = f65 + k1 * 1.95 * (0.15 * travel);
      const ub = (u - 0.80) / 0.20;
      fSpr = f80 + k1 * (0.20 * travel) * (2.6 * ub + 3.4 * ub * ub * ub);
    } else {
      const f65 = fPre + k1 * (0.65 * travel) * (isRear ? (1 + 0.22 * (0.65 - uSag) / 0.45) : 1.0);
      const f80 = f65 + k1 * 1.95 * (0.15 * travel);
      const f100 = f80 + k1 * (0.20 * travel) * 6.0;
      fSpr = f100 + 82000 * (comp - travel);
    }
    // Asymmetrische Druck-/Zugstufendaempfung + digressives High-Speed-Shim-Stack (Pro-MX-Hydraulik!)
    //   - Plueschige Mid-Stroke-Druckstufe + digressives Blow-Off (vCompDig -> realistische 6-14 G statt 56 G!)
    //   - Hydraulischer Durchschlags-Konus (ab 72 % Federweg -> bis 4.5x) schluckt harte Landungen sauber!
    //   - Digressive Zugstufe verhindert langsames Pogo-Nachfedern, gibt schnellen Pre-Load-Pop aber sauber frei!
    const cBase = (isRear ? 1280 : 1120) * Math.sqrt(stiff);
    let fDamp;
    if (compVel >= 0) {
      const vCompDig = compVel / (1 + compVel / 4.2);
      const botMul = u > 0.72 ? (1 + 4.5 * Math.min(1.5, (u - 0.72) / 0.28)) : 1.0;
      fDamp = cBase * 0.88 * botMul * vCompDig;
    } else {
      const vAbs = -compVel;
      const vDig = vAbs / (1 + vAbs / 1.18);
      fDamp = -cBase * (isRear ? 1.54 : 1.28) * vDig;
    }
    return Math.max(0, fSpr + fDamp);
  }

  // =========================================================================
  // ECHTE 500-HZ 6-DOF STARRKOERPER-MX-PHYSIK (v2.1.59)
  //   100 % physikbasiertes Springen, Pre-Load (2-Massen Newton-3), Scrub (CG-Drop),
  //   Whoops (echter 2-Rad-Kontakt & Normalen-Projektion), Berm-Rail (echte Hangnormale),
  //   Dual-Stick-Drehimpuls, Rad-Kreisel (Rev-Tap / L1 Brake-Tap) & 360°-Backflips (I_pitch-Tuck)!
  //   KEINE geskripteten Sprung-Trigger, KEINE Fake-Multiplikatoren, KEINE Gummiband-Federn!
  // =========================================================================
  function vfMotoMxRigidStep(M, P, dtTotal, st, steerRoh, gasIn, brIn, rearBrIn, frontBrIn, l2BrIn, brCombined, leftGrip, rightGrip, rStick, leer, e, bInfo0, jeM, skala, applyMxPerimeter, mxOpt) {
    const g = 9.81;
    const mRider = 75.0;
    const mBike = Math.max(60.0, P.m - mRider);
    const mTotal = mBike + mRider;
    const restCgH = P.cgH || 0.62;
    const fTrav = P.forkTravel || 0.305;
    const rTrav = P.rearTravel || 0.300;
    const sagF = 0.068, sagR = 0.072;
    const stiff = P.sxStiff || 1.0;
    const Ix0 = P.Ix0 || 38.0;
    const Iy0 = P.Iy0 || 30.0;
    const Iz0 = P.Iz0 || 14.0;
    const IwR = P.IwR || 1.28;
    const IwF = P.IwF || 0.45;
    const sDef = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
    const sGround = (bInfo0 && bInfo0.scaleMx > 0)
      ? bInfo0.scaleMx
      : ((typeof vfMxAktiv === 'function' && vfMxAktiv() && typeof VF_MX_MASSSTAB === 'number') ? VF_MX_MASSSTAB : sDef);

    // Externe Zustands-Initialisierung / Test-Synchronisation (z. B. Selftest setzt M.airborne/worldZ/airPitch direkt!)
    const extPoke = !M._rbInit
      || (M.airborne && !M._lastAirborne)
      || Math.abs((M.worldZ || 0) - (M._lastWorldZ || 0)) > 0.08
      || (M.airborne && Math.abs((M.airPitch || 0) - (M._lastAirPitch || 0)) > 0.08)
      || (!M.airborne && Math.abs((M.lean || 0) - (M._lastLean || 0)) > 0.12);
    if (extPoke) {
      if (!Array.isArray(M.q) || M.q.length !== 4) M.q = [1, 0, 0, 0];
      if (!Array.isArray(M.omega) || M.omega.length !== 3) M.omega = [0, 0, 0];
      const baseGndZ = bInfo0 ? bInfo0.zM : (M.groundZ || 0);
      const initWorldZ = M.airborne
        ? Math.max(baseGndZ + 0.05, Number.isFinite(M.worldZ) ? M.worldZ : (baseGndZ + (M.airZ || 0)))
        : baseGndZ;
      M.cgZ = initWorldZ + restCgH;
      const initRoll = M.airborne ? (M.whipRoll || 0) + (M.lean || 0) : (M.lean || 0);
      const initPitch = M.airborne ? (M.airPitch || 0) : (bInfo0 ? (bInfo0.slopeF || 0) : 0) + (M.wheelie || 0);
      M.q = vfQFromEulerLocal(M.whipYaw || 0, initRoll, initPitch);
      M.omega = [
        -(M.airPitchVel || 0),
        -(M.whipYawVel || 0),
        (M.leanRate || 0) + (M.whipRollVel || 0),
      ];
      M.contactF = !M.airborne;
      M.contactR = !M.airborne;
      if (M.vx > 0.5 && (M.wheelOmegaR || 0) < 0.5) {
        M.wheelOmegaR = M.vx / P.rH;
        M.wheelOmegaF = M.vx / P.rV;
      }
      if (!Number.isFinite(M.riderRelZ)) M.riderRelZ = 0;
      if (!Number.isFinite(M.riderRelVz)) M.riderRelVz = 0;
      M._lastIx = Ix0;
      M._rbInit = true;
    }

    // Automatisches Sub-Stepping fuer garantierte 500-Hz-Stabilitaet (auch bei 60-Hz-Aufrufen!)
    const nSub = Math.min(8, Math.max(1, Math.ceil(dtTotal / 0.0025)));
    const sdt = dtTotal / nSub;
    const regen = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const bikeFwd = Math.max(0, M.leanY);
    const bikeBack = Math.max(0, -M.leanY);
    const riderUp = Math.max(0, M.riderY);
    const riderDown = Math.max(0, -M.riderY);
    // Nahtlose Dual-Stick-Fusion (Legends Right-Stick Fore/Aft UND Legacy Left-Stick Y + Right-Stick Stand!):
    // Wenn L-Stick Y neutral -> R-Stick Y verschiebt Schwerpunkt voll vor/zurueck;
    // wenn L-Stick Y aktiv -> L-Stick Y fuehrt Vor/Zurueck, gegensinniger R-Stick bleibt reine Koerperhoehe (Whoops L-down+R-up!).
    const lUseY = Math.min(1, Math.max(0, (Math.abs(M.leanY) - 0.08) / 0.22));
    const rContribY = (M.leanY * M.riderY >= 0) ? M.riderY * (1 - 0.5 * lUseY) : M.riderY * (1 - lUseY);
    const effForeAft = Math.max(-1, Math.min(1, M.leanY + rContribY));
    const effFwd = Math.max(0, effForeAft);
    const effBack = Math.max(0, -effForeAft);
    const clutchIn = Math.max(0, Math.min(1, M.clutchIn || 0));
    const gasRiseFrame = gasIn - (M.gasPrevAir || 0);
    let anyGroundSub = false;

    let bInfo = bInfo0;
    for (let sub = 0; sub < nSub; sub++) {
      if (sub > 0) bInfo = vfMotoBodenInfo(VF.x, VF.y, VF.h, P, mxOpt);
      const wasAirborne = M.airborne;
      const rH = (VF.h || 0) * Math.PI / 180;
      const fx = Math.sin(rH), fz = -Math.cos(rH);
      const rx = Math.cos(rH), rz = Math.sin(rH);
      const lx = -rx, lz = -rz;

      // 1. Koerperachsen im Heading-Frame (+X links, +Y hoch, +Z vorn)
      const q = M.q;
      const eX = vfQRotVec(q, [1, 0, 0]);
      const eY = vfQRotVec(q, [0, 1, 0]);
      const eZ = vfQRotVec(q, [0, 0, 1]);
      const om = M.omega;
      const omH = vfQRotVec(q, om);
      const vCG = [-M.vy, M.vz, M.vx];

      // Aktuelle Euler-Winkel fuer Telemetrie, Boden-Balance & Fahrer-IK (kein Gimbal-Lock bei 360°-Backflips!)
      const eul = vfQToEulerLocal(q, M.whipYaw);
      const rollNow = eul.roll;
      const pitchNow = eul.pitch;
      const yawNow = eul.whipYaw;

      // 2. Dynamische Schwerpunktsverlagerung durch Fahrer-Vor-/Ruecklehnen (R-Stick Y ODER L-Stick Y -> a + b = radstand!)
      const dzCg = (mRider / mTotal) * effForeAft * 0.34; // + = vorn, - = hinten (entlastet Vorderrad in Whoops/Wheelie/Sand!)
      const aAx = Math.max(0.45, Math.min(P.radstand - 0.45, (1 - P.cgVorn) * P.radstand - dzCg));
      const bAx = P.radstand - aAx;
      const fnStatF = (bAx / P.radstand) * mTotal * g;
      const fnStatR = (aAx / P.radstand) * mTotal * g;

      // 3. Exakte 3D-Vorder- & Hinterrad-Positionen bei vollem Ausfedern (Droop) & Gelaendekontakt
      const rAxF_b = [0, -(restCgH + sagF - P.rV), aAx];
      const rAxR_b = [0, -(restCgH + sagR - P.rH), -bAx];
      const pAxF = vfQRotVec(q, rAxF_b);
      const pAxR = vfQRotVec(q, rAxR_b);

      const xWF = VF.x + (fx * pAxF[2] + lx * pAxF[0]) * sGround;
      const yWF = VF.y + (fz * pAxF[2] + lz * pAxF[0]) * sGround;
      const xWR = VF.x + (fx * pAxR[2] + lx * pAxR[0]) * sGround;
      const yWR = VF.y + (fz * pAxR[2] + lz * pAxR[0]) * sGround;

      const gF = vfMotoMxBodenPunkt(xWF, yWF, VF.h, bInfo, mxOpt, fx, fz, lx, lz, typeof bInfo.zFrontM === 'number' ? bInfo.zFrontM : bInfo.zM);
      const gR = vfMotoMxBodenPunkt(xWR, yWR, VF.h, bInfo, mxOpt, fx, fz, lx, lz, typeof bInfo.zRearM === 'number' ? bInfo.zRearM : bInfo.zM);
      M.groundFrontZ = gF.zM;
      M.groundRearZ = gR.zM;

      // Toroidale Reifen-Geometrie (reale Reifenbreite rT = 0.062 m: natuerliche Schraeglage & Scrub CG-Absenkung!)
      const rT = 0.062;
      const evalWheel = (pAx, gPt, rW, travel, sag, fnStat, isRear) => {
        const upDot = eY[0] * gPt.nL + eY[1] * gPt.nU + eY[2] * gPt.nF;
        if (upDot <= 0.14) return { contact: false, comp: 0, compVel: 0, fn: 0, clear: Math.max(0, (M.cgZ + pAx[1] - gPt.zM) * gPt.nU - rW), rC: [pAx[0], pAx[1] - rW, pAx[2]] };
        const axDotN = eX[0] * gPt.nL + eX[1] * gPt.nU + eX[2] * gPt.nF;
        const sinP = Math.sqrt(Math.max(0, 1 - axDotN * axDotN));
        const rEff = (rW - rT) * sinP + rT;
        const distPerp = (M.cgZ + pAx[1] - gPt.zM) * gPt.nU;
        const pen = rEff - distPerp;
        if (pen <= 0.0005) {
          return { contact: false, comp: 0, compVel: 0, fn: 0, clear: Math.max(0, -pen), rC: [pAx[0] - gPt.nL * rEff, pAx[1] - gPt.nU * rEff, pAx[2] - gPt.nF * rEff] };
        }
        const comp = pen;
        const dC = Math.max(0.05, distPerp);
        const rC = [pAx[0] - gPt.nL * dC, pAx[1] - gPt.nU * dC, pAx[2] - gPt.nF * dC];
        // Exakte 3D-Punktgeschwindigkeit vC = vCG + omega x rC
        const vCx = vCG[0] + (omH[1] * rC[2] - omH[2] * rC[1]);
        const vCy = vCG[1] + (omH[2] * rC[0] - omH[0] * rC[2]);
        const vCz = vCG[2] + (omH[0] * rC[1] - omH[1] * rC[0]);
        const compVel = -(vCx * gPt.nL + vCy * gPt.nU + vCz * gPt.nF);
        // Reale schraege Federbein-Projektion (eY . n): auf steiler Rampe flachgelegt (Scrub!) federt die
        // schraegstehende Gabel/Schwinge weicher ein und leitet vertikalen Rampen-Kick seitlich ab!
        const strutProj = 0.28 + 0.72 * upDot * upDot;
        const fnRaw = vfMxFederKraft(comp, compVel, travel, sag, fnStat, stiff * strutProj, isRear);
        return { contact: fnRaw > 0.5, comp: Math.min(travel * 1.15, comp), compVel, fn: fnRaw, upDot, clear: 0, rC };
      };

      const wF = evalWheel(pAxF, gF, P.rV, fTrav, sagF, fnStatF, false);
      const wR = evalWheel(pAxR, gR, P.rH, rTrav, sagR, fnStatR, true);
      const contactF = wF.contact;
      const contactR = wR.contact;
      const onGround = contactF || contactR;
      const airborneNow = !onGround;
      if (onGround) anyGroundSub = true;

      // Echte Zentrifugal-Normalkraft in Anliegern (presst Gabel & Federbein in die Berm-Wand und erhoeht echten Kurvengrip!)
      const bermBankPre = Math.abs(bInfo.slopeR || 0);
      const turningIntoBerm = onGround && bermBankPre > 0.08 && Math.abs(M.yawRate) > 0.05
        && (-Math.sign(bInfo.slopeR || 0) * Math.sign(M.yawRate) > 0);
      const fnCentrifugal = turningIntoBerm
        ? Math.min(mTotal * g * 1.45, mTotal * Math.abs(M.vx * M.yawRate) * Math.sin(Math.min(0.85, bermBankPre)) * (0.45 + 0.55 * (M.bermLock || 0)))
        : 0;
      const wFFnGrip = wF.fn + (contactF ? fnCentrifugal * (bAx / P.radstand) : 0);
      const wRFnGrip = wR.fn + (contactR ? fnCentrifugal * (aAx / P.radstand) : 0);
      const centCompF = contactF ? Math.min(0.075, (fnCentrifugal * (bAx / P.radstand)) / (9800 * stiff)) : 0;
      const centCompR = contactR ? Math.min(0.075, (fnCentrifugal * (aAx / P.radstand)) / (11600 * stiff)) : 0;

      M.contactF = contactF;
      M.contactR = contactR;
      M.fnF = wFFnGrip;
      M.fnR = wRFnGrip;
      M.forkComp = Math.min(fTrav, wF.comp + centCompF);
      M.rearComp = Math.min(rTrav, wR.comp + centCompR);
      M.forkVel = contactF ? wF.compVel : 0;
      M.rearVel = contactR ? wR.compVel : 0;
      M.forkDive = M.forkComp;
      M.rearSquat = M.rearComp;

      // 4. 2-Massen-Fahrer-Bein-Muskelkraft (3. Newtonsches Gesetz: echtes Pre-Load / Seat-Bounce & Whoops-Beinfederung!)
      //    Realer menschlicher Knie-/Hueft-Federweg am MX-Bike: -0.25 m (tiefe Hocke) bis +0.25 m (gestreckter Pop)!
      //    Unterstuetzt BOTH Legends (Right-Stick Back + Gas in Whoops / Down->Up & Down->Neutral Seat-Bounce) AND Legacy L-down+R-up!
      const cmdUp = Math.max(0, rStick.y || 0);
      const cmdDn = Math.max(0, -(rStick.y || 0));
      const onJumpFace = onGround && !bInfo.isWhoop && (bInfo.isLip || bInfo.slopeF > 0.12 || bInfo.mat === 4);
      const isScrubbingFace = Math.abs(rollNow) > 0.32 || Math.abs(steerRoh) > 0.55 || (M.scrubActive || 0) > 0.18;
      const preloadPull = !isScrubbingFace && ((rStick.y < -0.30) || (rightGrip > 0.40));
      if (isScrubbingFace) {
        M.preloadPeak = 0;
        M.preloadCharge = 0;
        M.preloadWindow = 0;
      } else if (onJumpFace && preloadPull && M.rearComp > 0.12) {
        const compFrac = Math.min(1, (M.rearComp - 0.10) / 0.14);
        M.preloadPeak = Math.max(M.preloadPeak || 0, Math.min(1, 0.48 + 0.52 * compFrac));
        M.preloadWindow = 0.56;
      } else if (M.preloadWindow > 0) {
        M.preloadWindow = Math.max(0, M.preloadWindow - sdt);
        if (M.preloadWindow <= 0 && !preloadPull) M.preloadPeak *= Math.exp(-sdt * 8.0);
      }
      if (!isScrubbingFace && onGround && !bInfo.isWhoop && (M.preloadPeak || 0) > 0.18 && M.preloadWindow > 0 && !preloadPull) {
        // Down->Up Snap (+25% Pop) ODER Down->Neutral Seat-Bounce Release (+16% Pop)!
        const isUpSnap = (rStick.y || 0) > 0.20;
        M.preloadCharge = Math.max(M.preloadCharge || 0, M.preloadPeak * (isUpSnap ? 1.0 : 0.64));
        M.preloadTimer = 0.46;
        M.preloadPeak = 0;
        M.preloadWindow = 0;
      }
      if (M.preloadTimer > 0) M.preloadTimer = Math.max(0, M.preloadTimer - sdt);

      // Legends Whoops-Skim (Right Stick Back + Gas) bleibt auch in den kurzen Mikro-Fluegen zwischen 2 Wellen aktiv!
      const inWhoopZone = bInfo.isWhoop || M.bumpRough > 0.18 || (M.whoopSkim || 0) > 0.20;
      const legendsWhoopSkim = inWhoopZone && Math.abs(M.leanY) < 0.20 && riderDown > 0.25 && gasIn > 0.35;
      const isWhoopStand = inWhoopZone && (riderUp > 0.25 || cmdUp > 0.25 || legendsWhoopSkim);
      const turnCrouch = (onGround && Math.abs(rollNow) > 0.25 && cmdUp < 0.15 && !isWhoopStand) ? -Math.min(0.06, (Math.abs(rollNow) - 0.25) * 0.14) : 0;
      const preloadPopCmd = onGround && !bInfo.isWhoop && !isScrubbingFace && M.preloadTimer > 0 && M.preloadCharge > 0.10;
      const zRiderTarget = legendsWhoopSkim
        ? 0.23
        : (preloadPopCmd ? 0.25 : Math.max(-0.25, Math.min(0.25, (cmdUp - cmdDn) * 0.25 + turnCrouch)));
      const fSusUpEst = wF.fn * gF.nU + wR.fn * gR.nU;
      const legCapG = isWhoopStand ? 1.15 : 5.2;
      const fLegFF = onGround ? Math.min(mRider * g * legCapG, fSusUpEst * (mRider / mTotal)) : 0;
      const popPush = onGround && !isWhoopStand && (zRiderTarget - M.riderRelZ) > 0.05 && (cmdUp > 0.25 || preloadPopCmd);
      const kLeg = onGround ? (isWhoopStand ? 1150 : (popPush ? 6200 : 3200)) : 1350;
      const cLeg = onGround ? (isWhoopStand ? 250 : (popPush ? 190 : 440)) : 260;
      const fDeltaMax = popPush ? 3900 : 1400; // Reale athletische Bein-+Arm-Abstosskraft (volle 2-Massen-Impulserhaltung!)
      const fDeltaRaw = kLeg * (zRiderTarget - M.riderRelZ) - cLeg * M.riderRelVz;
      const fDelta = onGround ? Math.max(-950, Math.min(fDeltaMax, fDeltaRaw)) : Math.max(-520, Math.min(520, fDeltaRaw));
      const fMuscle = onGround ? Math.max(-450, fLegFF + fDelta) : fDelta;
      // Anatomische Endanschlaege (Sitzbank bei -0.26 m, volle Beinstreckung bei +0.26 m -> reine innere Kraft!)
      let fLegLim = 0;
      if (M.riderRelZ < -0.26) fLegLim = 26000 * (-0.26 - M.riderRelZ) - 980 * Math.min(0, M.riderRelVz);
      else if (M.riderRelZ > 0.26) fLegLim = -26000 * (M.riderRelZ - 0.26) - 980 * Math.max(0, M.riderRelVz);
      const fLeg = fMuscle + fLegLim;

      // 5. Getriebe, Drehzahl, Belag-Grip & reale Hinterrad-/Vorderrad-Drehbewegung (Kreiseltraegheit!)
      const gripRes = vfMotoBelagGriff(bInfo, P, regen, e, gasIn, effBack, effFwd);
      const muEff = gripRes.muEff;
      const v = Math.max(0, M.vx);
      const kmhEcht = v * 3.6;
      const speedBlend = Math.max(0, Math.min(1, (kmhEcht - 6) / 28));

      if (M.schaltT > 0) M.schaltT = Math.max(0, M.schaltT - sdt);
      const gMaxV = (P.gaenge[M.gang - 1] || 138) / 3.6;
      const wheelSpinV = Math.max(0, (M.wheelOmegaR || 0) * P.rH);
      const wheelVRef = contactR ? Math.max(v, wheelSpinV * 0.94) : wheelSpinV;
      const radRpm = P.leerlauf + (P.begrenzer - P.leerlauf) * Math.max(0, wheelVRef / Math.max(5, gMaxV));
      const holdClutchKickGear = (M.clutchKickTimer || 0) > 0.04 && v < gMaxV * 0.92;
      const shiftRpm = Math.max(radRpm, (clutchIn < 0.15 && !holdClutchKickGear) ? M.rpm * 0.97 : 0);
      const manuell = (e && e.config && e.config.autoShift === false) || (typeof gearMode !== 'undefined' && gearMode === 'manual');
      if (!manuell && !leer && M.schaltT <= 0 && onGround && clutchIn < 0.15 && !holdClutchKickGear) {
        if (M.gang < P.gaenge.length && shiftRpm > P.begrenzer * 0.94 && v > gMaxV * 0.60 && gasIn > 0.25) {
          M.gang++; M.schaltT = P.sUp;
          if (e && typeof e.schaltTon === 'function') e.schaltTon(1);
        } else if (M.gang > 1) {
          const gUntenV = P.gaenge[M.gang - 2] / 3.6;
          const rpmUnten = P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(5, gUntenV));
          if (rpmUnten < P.begrenzer * (brCombined > 0.2 ? 0.80 : 0.74)) {
            M.gang--; M.schaltT = P.sDown;
            if (e && typeof e.schaltTon === 'function') e.schaltTon(-1);
          }
        }
      }
      const gNowV = (P.gaenge[M.gang - 1] || 138) / 3.6;
      const rearBrAir = Math.max(rearBrIn, l2BrIn * 0.88);
      const frontBrAir = frontBrIn;

      // 6. Kraefte & Drehmomente auf den 6-DOF-Starrkoerper aufsummieren!
      // Heading-Frame Kraefte [Fx_left, Fy_up, Fz_fwd] & Koerper-Frame Drehmomente [tx, ty, tz]
      let fHx = 0, fHy = 0, fHz = 0;
      let tauBx = 0, tauBy = 0, tauBz = 0;

      // 6a. Normalkraefte der 2 Raeder (entlang exakter Gelaendenormale -> echte Rampen-Ablenkung, Berm-Banking & Whoops-Flanken!)
      if (contactF) {
        const fFx = wF.fn * gF.nL, fFy = wF.fn * gF.nU, fFz = wF.fn * gF.nF;
        fHx += fFx; fHy += fFy; fHz += fFz;
        const fFb = vfQInvRotVec(q, [fFx, fFy, fFz]);
        const rFb = vfQInvRotVec(q, wF.rC);
        tauBx += (rFb[1] * fFb[2] - rFb[2] * fFb[1]);
        // Reale Terramechanik & 26,6°-USD-Gabel-Stossreibung: schlaegt das Vorderrad hart in eine steile,
        // lockere Erd-Wellenflanke (nF < -0.06, compVel > 0.35 m/s, kein glatter Stahl mat!==4), bremst die Erdverformung spuerbar!
        if (gF.mat !== 4 && gF.nF < -0.06 && wF.compVel > 0.35) {
          const impactF = Math.min(4.8, (wF.compVel - 0.35) * 2.05);
          // Steifer Sitzkontakt / Vorlehnen (BAD!) treibt die Gabel tief in die Wellenflanke;
          // aufrechter Whoops-Attack-Stand + Gewicht hinten (PRO/Legends!) laesst das leichte Vorderrad sauber aufgleiten!
          const skimRelieve = (bInfo.isWhoop && isWhoopStand && effBack > 0.25) ? Math.min(0.74, effBack * 0.78) : 0;
          const rigidCoupling = (0.65 + 0.85 * Math.max(0, Math.min(1, (-M.riderRelZ + 0.05) / 0.24)) + 0.45 * effFwd) * (1 - skimRelieve);
          const fPlowFRaw = wF.fn * (-gF.nF) * impactF * rigidCoupling * (1 + (wF.comp > fTrav * 0.52 ? 1.10 : 0));
          // Cap fPlowF <= 2.2 * mTotal * g -> Casing bremst & bockt spuerbar (~40-50% Speed-Drop), friert aber nie auf 0 km/h ein!
          const fPlowF = Math.min(2.2 * mTotal * g, fPlowFRaw);
          fHz -= fPlowF;
          // Quer-Impuls in die Gabel drueckt nach vorn beim falschen Einschlag (beim Skimming gleitet das Vorderrad drueber!)
          tauBx += fPlowF * 0.18 * (1 - skimRelieve * 1.1);
        }
      }
      if (contactR) {
        const fRx = wR.fn * gR.nL, fRy = wR.fn * gR.nU, fRz = wR.fn * gR.nF;
        fHx += fRx; fHy += fRy; fHz += fRz;
        const fRb = vfQInvRotVec(q, [fRx, fRy, fRz]);
        const rRb = vfQInvRotVec(q, wR.rC);
        tauBx += (rRb[1] * fRb[2] - rRb[2] * fRb[1]);
        if (gR.mat !== 4 && gR.nF < -0.08 && wR.compVel > 0.85) {
          const impactR = Math.min(1.6, (wR.compVel - 0.85) * 0.24);
          fHz -= wR.fn * (-gR.nF) * impactR * 0.35;
        }
      }

      // 6b. Tangentiale Reifenkraefte (Antrieb, getrennte L1/R1-Bremsen, Rollwiderstand, Berm-Carving, Brake-Slide & Whip-Catch)
      let fDrive = 0, fBrF = 0, fBrR = 0;
      const absRoll = Math.abs(rollNow);
      const bermBank = Math.abs(bInfo.slopeR || 0);
      const bermPresent = !!(bInfo.isBerm || gF.isBerm || gR.isBerm || bermBank > 0.11);
      const turnRef = absRoll > 0.08 ? Math.sign(rollNow) : (Math.abs(steerRoh) > 0.08 ? Math.sign(steerRoh) : 0);
      const riderCarve = (turnRef !== 0) ? Math.max(0, M.riderX * turnRef) : 0;
      const riderCounter = (turnRef !== 0) ? Math.max(0, -M.riderX * turnRef) : 0;

      // Berm-Telemetrie aus echtem Hangwinkel + Normallast
      let bermTarget = 0;
      if (onGround && bermPresent && bermBank > 0.09 && v > 3.0) {
        const bSign = Math.sign(bInfo.slopeR || 0);
        const bankMatch = Math.max(0, Math.min(1, (-bSign * (rollNow * 1.55 + steerRoh * 0.55 + M.riderX * 0.42) - 0.02) / 0.34));
        bermTarget = Math.min(1, Math.max(0.32, (bermBank - 0.08) / 0.36) * (0.38 + 0.62 * bankMatch) * (1 + 0.18 * riderCarve));
      }
      M.bermLock += (bermTarget - M.bermLock) * Math.min(1, sdt * 11.0);
      if (onGround && M.bermLock > 0.32 && v > 4.8) M.bermExitBoost = Math.min(0.68, M.bermExitBoost + sdt * 2.0);
      const bermExitActive = (onGround && M.bermExitBoost > 0.06 && M.bermLock < 0.28 && gasIn > 0.58)
        ? Math.min(1, M.bermExitBoost * 2.2) : 0;

      // Antriebskraft & Hinterrad-Drehzahl (echte Kupplungs-Entkopplung + Schwungmassen-Kick!)
      const cut = (M.schaltT > 0 || leer) ? (leer ? 0 : 0.12) : 1.0;
      const moment = vfMotoMoment(M.rpmFrac, P);
      const twoStrokePipe = (P.twoStroke && M.rpmFrac > 0.54 && M.rpmFrac < 0.95 && gasIn > 0.65)
        ? (1 + 0.12 * Math.sin(((M.rpmFrac - 0.54) / 0.41) * Math.PI)) : 1.0;
      const kickGain = P.twoStroke ? (0.26 + 0.12 * (M.clutchKickPeak || 0.7)) : (0.18 + 0.07 * (M.clutchKickPeak || 0.7));
      const clutchMul = 1 + M.clutchKick * kickGain;
      const clutchSnap = clutchMul * (1 + bermExitActive * (P.twoStroke ? 0.20 : 0.15)) * twoStrokePipe;
      const pWatt = P.kW * 1000 * moment * clutchSnap * (0.44 + 0.56 * Math.min(1, M.rpmFrac * 1.45 + 0.22));
      if ((M.clutchKick > 0.25 || bermExitActive > 0.40) && onGround && v > 3.5) {
        M.roostBurst = Math.max(M.roostBurst, 0.26);
      }

      // Tangentenvektor in Fahrtrichtung an Vorder-/Hinterrad (auf der Gelaendeflaeche!)
      const surfTanFwd = (gPt) => {
        const tx = -gPt.nF * gPt.nL;
        const ty = -gPt.nF * gPt.nU;
        const tz = 1 - gPt.nF * gPt.nF;
        const l = Math.hypot(tx, ty, tz) || 1;
        return [tx / l, ty / l, tz / l];
      };
      const tF = surfTanFwd(gF);
      const tR = surfTanFwd(gR);

      const pitchRelGnd = Math.atan2(Math.sin(pitchNow - (bInfo.slopeF || 0)), Math.cos(pitchNow - (bInfo.slopeF || 0)));
      const clutchDriveScale = 1 - clutchIn * 0.92;
      let dOmegaR_dt = 0;
      let dOmegaF_dt = 0;
      let slipZiel = 0;

      if (contactR) {
        const fDriveRaw = gasIn * cut * clutchDriveScale * Math.min(mTotal * g * (1.36 + M.clutchKick * 0.24), pWatt / Math.max(3.5, v));
        // Realistische Offroad-Stollenreifen-Traktion (kein 1.28x Flachboden-Kleber -> 1.-Gang-Ueberschuss dreht als Roost durch!)
        const traktLean = 1 + 0.10 * effBack - 0.06 * effFwd + 0.06 * riderCounter;
        const dirtFlatTract = 0.96 + 0.06 * Math.min(1, v / 14.0) + 0.22 * M.bermLock + M.clutchKick * 0.28;
        const fTraktMaxR = Math.max(80, wRFnGrip) * P.muH * muEff * traktLean * dirtFlatTract;
        if (fDriveRaw > fTraktMaxR) {
          const ueber = (fDriveRaw - fTraktMaxR) / Math.max(100, fTraktMaxR);
          const slipDrop = M.clutchKick > 0.15 ? 0.04 : 0.13;
          fDrive = fTraktMaxR * (1 - Math.min(0.18, ueber * slipDrop));
          slipZiel = Math.min(0.92, ueber * 0.85);
          if (ueber > 0.18 && gasIn > 0.55) M.roostBurst = Math.max(M.roostBurst, 0.22);
        } else {
          fDrive = fDriveRaw;
        }
        if (M.clutchKick > 0.2 && gasIn > 0.55) slipZiel = Math.max(slipZiel, M.clutchKick * (P.twoStroke ? 0.58 : 0.46));
        if (gripRes.sandSurf > 0.25 && gasIn > 0.55) slipZiel = Math.max(slipZiel, gripRes.sandSurf * 0.26);

        // L1 Hinterradbremse am Boden (ueber reale Hinterrad-Normallast wRFnGrip -> schwaecher als R1, loest Backing-In Slide!)
        if (rearBrIn > 0.02 && v > 0.10) {
          const fBrRMax = Math.max(40, wRFnGrip) * P.muH * muEff * 1.02;
          fBrR = Math.min(fBrRMax, rearBrIn * mTotal * g * P.bremsG * 0.44);
          if (rearBrIn > 0.20 && v > 3.5) slipZiel = Math.max(slipZiel, rearBrIn * 0.68);
        }
        // Antrieb + Hinterradbremse in 3D + realistische MX-Anti-Squat-Kettenzug-Geometrie (kontrollierter 14-22° Power-Wheelie!)
        const fNetR = fDrive - fBrR;
        fHx += fNetR * tR[0];
        fHy += fNetR * tR[1];
        fHz += fNetR * tR[2];
        const lowGearLaunch = (v < 14 && gasIn > 0.65 && !onJumpFace) ? (1 - v / 14) * 0.08 : 0;
        const antiSquatWheelie = Math.max(0.48, Math.min(1.24, 0.95 + lowGearLaunch + 0.26 * effBack - 0.34 * effFwd + M.clutchKick * 0.12));
        const wheelieDriveCos = Math.max(0.20, Math.cos(Math.max(0, pitchRelGnd)));
        tauBx += (-restCgH * fDrive * antiSquatWheelie * wheelieDriveCos + restCgH * fBrR * 0.34);

        // Hinterrad-Winkelgeschwindigkeit am Boden gekoppelt an Speed + Schlupf
        const omRTarget = (rearBrIn > 0.45 && v > 2)
          ? (v / P.rH) * Math.max(0.15, 1 - rearBrIn * 0.72)
          : (v * (1 + slipZiel * 0.48) + (slipZiel > 0.25 && v < 4 ? slipZiel * 5.2 : 0)) / P.rH;
        const omRPrev = M.wheelOmegaR;
        M.wheelOmegaR += (omRTarget - M.wheelOmegaR) * Math.min(1, sdt * 35);
        dOmegaR_dt = (M.wheelOmegaR - omRPrev) / sdt;
      } else {
        // Hinterrad in der Luft: Motor beschleunigt Rad (Rev-Tap -> Nase hoch!), L1 bremst Rad (Brake-Tap -> Nase runter!)
        const omRMax = (gNowV / P.rH) * 1.18;
        const omRPrev = M.wheelOmegaR;
        if (rearBrAir > 0.05) {
          // Kraeftiger hydraulischer Hinterrad-Bremssattel stoppt das drehende Rad knackig bis 0 (danach 0 Extra-Moment!)
          const decel = rearBrAir * 430.0;
          M.wheelOmegaR = Math.max(0, M.wheelOmegaR - decel * sdt);
        } else if (gasIn > 0.06 && !leer) {
          const omZiel = omRMax * (0.14 + 0.86 * gasIn);
          if (M.wheelOmegaR < omZiel) {
            const acc = (240 + 210 * gasIn) * (P.twoStroke ? 1.16 : 1.0) * (0.45 + 0.55 * moment);
            M.wheelOmegaR = Math.min(omZiel, M.wheelOmegaR + acc * sdt);
          } else {
            M.wheelOmegaR += (omZiel - M.wheelOmegaR) * Math.min(1, sdt * 2.2);
          }
        } else {
          // Sanftes freies Auslaufen in der Luft (behaelt echten Rad-Drehimpuls ueber die gesamte Flugzeit!)
          M.wheelOmegaR = Math.max(0, M.wheelOmegaR * Math.exp(-sdt * 0.13));
        }
        dOmegaR_dt = (M.wheelOmegaR - omRPrev) / sdt;
      }

      if (contactF) {
        // R1 Vorderradbremse am Boden (skaliert mit echter dynamischer Vorderrad-Normallast wFFnGrip -> starkes Bremsen + kontrollierter Stoppie!)
        if (frontBrIn > 0.02 && v > 0.10) {
          const fBrFMax = Math.max(60, wFFnGrip) * P.muV * muEff * 1.14;
          fBrF = Math.min(fBrFMax, frontBrIn * mTotal * g * P.bremsG * 0.82);
          fHx -= fBrF * tF[0];
          fHy -= fBrF * tF[1];
          fHz -= fBrF * tF[2];
          // Kontrollierter Stoppie (18-28° bei Vorlehnen, kein -180°-Endo!): progressiver Taper ueber 15° Nase-runter!
          const noseDown = Math.max(0, -pitchRelGnd);
          const stoppieF = Math.max(0, Math.min(1, (effFwd - 0.15) / 0.65));
          const stoppieTaper = noseDown > 0.26 ? Math.max(0.20, 1 - (noseDown - 0.26) / 0.24) : 1.0;
          const stoppieScale = (stoppieF > 0.05 ? (0.76 + 0.26 * stoppieF) : 0.60) * stoppieTaper;
          tauBx += (restCgH * fBrF * stoppieScale);
        }
        // Realer Vorderrad-Washout bei >75% Vorderradbremse tief in flacher loser Kurve (gedaempft in Anliegern & bei Aussenrasten-Gewicht!)
        M.frontSlip = (frontBrIn > 0.75 && absRoll > 0.44 && v > 4.0)
          ? Math.min(0.75, (frontBrIn - 0.75) * 4.0 * Math.min(1, (absRoll - 0.40) / 0.45) * (1 - 0.78 * M.bermLock) * (1 - 0.45 * riderCounter))
          : 0;
        const omFPrev = M.wheelOmegaF;
        const omFTarget = (v / P.rV) * (1 - 0.32 * M.frontSlip);
        M.wheelOmegaF += (omFTarget - M.wheelOmegaF) * Math.min(1, sdt * 35);
        dOmegaF_dt = (M.wheelOmegaF - omFPrev) / sdt;
      } else {
        M.frontSlip = 0;
        const omFPrev = M.wheelOmegaF;
        if (frontBrAir > 0.05) {
          M.wheelOmegaF = Math.max(0, M.wheelOmegaF - frontBrAir * 320.0 * sdt);
        } else {
          M.wheelOmegaF = Math.max(0, M.wheelOmegaF * Math.exp(-sdt * 0.14));
        }
        dOmegaF_dt = (M.wheelOmegaF - omFPrev) / sdt;
      }

      // 6c. Exaktes Newton-Kreisel-Reaktionsmoment (-dL_wheels/dt) in der Luft + echte 3D-Kreiselpraezession (-omega x L_prec)!
      //    Wichtig: Nick-Reaktionsmoment enthaelt reflektierte Kurbelwellen-/Getriebetraegheit (I_w + I_crank * N^2 = IwR);
      //    Praezessions-Drehimpuls nutzt den netto verbleibenden Rad-Drehimpuls (Cross-Up + Fahrer-Gegengewicht balancieren einen Teil)
      const IwR_prec = P.twoStroke ? 0.10 : 0.12;
      const IwF_prec = 0.09;
      const Lprec = IwR_prec * M.wheelOmegaR + IwF_prec * M.wheelOmegaF;
      if (!contactR) tauBx += -IwR * dOmegaR_dt;
      if (!contactF) tauBx += -IwF * dOmegaF_dt;
      // 3D-Kreiselpraezession: -omega x [Lprec, 0, 0] = [0, -wz * Lprec, +wy * Lprec]
      tauBy += -om[2] * Lprec;
      tauBz +=  om[1] * Lprec;

      // 6d. Luftwiderstand (3D), Rollwiderstand (proportional zu echter Normalkraft!) & Motorbremse
      const autoTuck = Math.max(0, Math.min(1, (kmhEcht - P.tuckStartKmh) / Math.max(10, P.tuckFullKmh - P.tuckStartKmh))) * Math.max(0.15, 1 - brCombined * 0.92);
      const tuckZiel = Math.max(0, Math.min(1, autoTuck * 0.25 * (1 - bikeBack) + bikeFwd * 0.85));
      M.tuck += (tuckZiel - M.tuck) * Math.min(1, sdt * 8.0);
      const cwEff = P.cwA * (1 - P.tuckBonus * M.tuck + 0.08 * bikeBack);
      const v3Mag = Math.hypot(M.vx, M.vy, M.vz);
      if (v3Mag > 0.05) {
        const kAero = 0.5 * 1.225 * cwEff * v3Mag;
        fHx -= kAero * (-M.vy);
        fHy -= kAero * M.vz * 0.45;
        fHz -= kAero * M.vx;
      }
      if (onGround && v > 0.04) {
        const fnTot = wF.fn + wR.fn;
        const fRoll = fnTot * (0.015 + gripRes.extraDrag);
        const fSchlepp = (contactR && gasIn < 0.15 && v > 1.2) ? (1 - gasIn) * (42 + 105 * M.rpmFrac) : 0;
        fHz -= (fRoll + fSchlepp);
      }

      // 6e. Boden-Handhabung vs. Freiflug-Drehimpuls (NAHTLOS ueber contactF / contactR, KEIN harter Modus-Switch!)
      const airSteer = contactF ? 1.0 : 0.42;
      const steerCmd = Math.max(-1, Math.min(1, steerRoh)) * airSteer;
      const baseLeanRad = (P.maxLeanDeg * Math.PI / 180) * Math.min(1.0, Math.sqrt(muEff * 1.04));
      const bermExtraLean = bermPresent ? Math.min(0.42, bermBank * (0.52 + 0.34 * M.bermLock)) : 0;
      const onJumpLip = onGround && !bInfo.isWhoop && (bInfo.isLip || bInfo.slopeF > 0.16 || bInfo.mat === 4) && v > 5.5;
      const maxLeanRad = Math.min(1.255, baseLeanRad * (1 + 0.12 * riderCarve) + bermExtraLean + (onJumpLip ? 0.24 : 0)); // bis 68-72° in Steil-Berms & Jump-Face Scrubs!

      // Reale Brake-Slide-Erkennung aus Hinterradbremse + Schraeglage + geringer Hinterrad-Seitenfuehrung
      const prevBrakeSlide = M.brakeSlide || 0;
      if (contactR && bInfo.mat !== 4 && absRoll > 0.13 && v > 3.6 && (rearBrIn > 0.15 || (l2BrIn > 0.18 && frontBrIn < 0.9))) {
        const looseF = (bInfo.mat === 2 || bInfo.mat === 3 || bInfo.mat === 0) ? 1.18 : 0.96;
        const slideIn = Math.max(rearBrIn * 1.12, l2BrIn * 0.82);
        const bsTarget = Math.min(1, slideIn * Math.min(1, (absRoll - 0.10) / 0.38) * looseF * (1 - 0.42 * M.bermLock));
        M.brakeSlide += (bsTarget - M.brakeSlide) * Math.min(1, sdt * 14.0);
        if (M.brakeSlide > 0.24) M.roostBurst = Math.max(M.roostBurst, 0.24);
      } else {
        M.brakeSlide *= Math.exp(-sdt * 9.0);
      }
      if (M.brakeSlide > 0.12) slipZiel = Math.max(slipZiel, M.brakeSlide * 0.74);
      M.rearSlip += (slipZiel - M.rearSlip) * Math.min(1, sdt * 15);
      // Milder, abfangbarer High-Side-Twitch beim ploetzlichen Loesen eines tiefen Rear-Brake-Slides direkt in Vollgas!
      if (onGround && prevBrakeSlide > 0.46 && M.brakeSlide < 0.34 && gasIn > 0.75 && absRoll > 0.34 && M.bermLock < 0.38) {
        tauBz += -Math.sign(rollNow || 1) * Iz * 5.2;
        M.landTwitch += -Math.sign(rollNow || 1) * 0.14;
        M.roostBurst = Math.max(M.roostBurst, 0.28);
      }
      M._prevBrakeSlide = M.brakeSlide;

      // Dynamisches Nick-Traegheitsmoment Ix(tuck) mit exakter Drehimpulserhaltung (Eiskunstlaeufer-Effekt bei Backflips!)
      const tuckI = Math.max(0, Math.min(1, riderDown * 0.65 + Math.max(0, -M.riderRelZ) * 1.95));
      const Ix = Ix0 * (1 - 0.34 * tuckI);
      const Iy = Iy0 * (1 - 0.12 * tuckI);
      const Iz = Iz0 * (1 - 0.10 * tuckI);
      if (airborneNow && M._lastIx > 1 && Math.abs(Ix - M._lastIx) > 1e-5) {
        // Exakte Drehimpulserhaltung Lx = Ix * wx beim Zusammenziehen / Aufmachen!
        om[0] *= (M._lastIx / Ix);
      }
      M._lastIx = Ix;

      const bikeX = Math.max(-1, Math.min(1, steerRoh));
      const tiltX = Math.max(-1, Math.min(1, M.riderX));
      const bikePitchStick = -M.leanYCmd; // +1 = L-Stick RUNTER (Nase hoch / Backflip), -1 = L-Stick HOCH (Nase runter)

      if (onGround) {
        // ---- BODENKONTAKT (1 oder 2 Raeder am Boden) ----
        M._whipReleaseT = 0;
        const fnTot = wFFnGrip + wRFnGrip;
        const contactLoad = Math.max(0.18, Math.min(1.65, fnTot / (mTotal * g)));
        const standUp = -Math.sign(rollNow) * Math.min(1, absRoll / 0.65) * frontBrIn * (0.20 + 0.06 * effFwd - 0.05 * effBack) * speedBlend * 0.38 * (1 - 0.55 * M.brakeSlide);
        // Echter Jump-Face Scrub: an der Absprunglippe laesst sich das Bike blitzschnell flachlegen (steer + riderX) ohne Kursabweichung,
        // und das seitlich in die Rampenflanke gefaltete Fahrwerk schluckt vertikalen Rampenkick (-20..-30% Sprunghoehe)!
        const scrubRollBonus = onJumpLip ? (M.riderX * 0.36 * speedBlend) : (M.riderX * 0.09 * speedBlend);
        const leanZiel = Math.max(-maxLeanRad, Math.min(maxLeanRad, steerCmd * maxLeanRad * speedBlend + standUp * 0.45 + scrubRollBonus));
        M.scrubActive = (onJumpLip && Math.abs(rollNow) > 0.24) ? Math.min(1, (Math.abs(rollNow) - 0.20) / 0.50) : (M.scrubActive * Math.exp(-sdt * 10));
        if (onJumpLip && M.scrubActive > 0.08 && M.vz > 1.5) {
          // Reales Scrub-Absorptions-Moment: Flachlegen + Vor-/Tiefdruck an der Lippe drueckt die Flugkurve flach ueber die Kante!
          const scrubPress = M.scrubActive * (0.65 + 0.35 * Math.min(1, effFwd * 0.6 + riderDown * 0.6));
          fHy -= mTotal * (6.2 * scrubPress + Math.max(0, M.vz - 2.0) * 1.45 * scrubPress);
        }

        // Natuerliches Fahrer-Balance-Rollmoment (auf Jump-Lippe 1.45x agiler fuer blitzschnelle Scrubs!)
        const gyroF = 1 + v * P.gyroFaktor;
        const agilF = (1 + 0.08 * effFwd - 0.05 * effBack + 0.14 * riderCarve) * (onJumpLip ? 1.45 : 1.0);
        const omN = (8.4 / Math.sqrt(gyroF)) * agilF;
        const zetaR = 0.86;
        const rollAccCmd = omN * omN * (leanZiel - rollNow) - 2 * zetaR * omN * om[2];
        tauBz += Iz * rollAccCmd * Math.min(1.20, 0.35 + 0.65 * contactLoad);

        // Fahrer-Lenkerzug am Boden (hilft beim Wheelie/Whoops-Front-Lift & natuerlichem Backflip-Lip-Startimpuls!)
        const effectiveBackPull = Math.max(0, bikePitchStick, Math.abs(M.leanY) < 0.20 ? effBack : 0);
        let pullGain = contactF ? 0.95 : 1.15;
        if (effectiveBackPull > 0 && (riderUp > 0.25 || legendsWhoopSkim) && pitchRelGnd > 0.24) {
          pullGain *= Math.max(0.0, 1 - (pitchRelGnd - 0.24) / 0.20);
        }
        const groundPitchCmd = Math.abs(bikePitchStick) > 0.12 ? bikePitchStick : -effForeAft * 0.95;
        const riderPullGround = (groundPitchCmd * 175 + (riderDown > 0.25 && bikePitchStick > 0.4 ? riderDown * 52 : 0)) * pullGain;
        tauBx += -riderPullGround;

        // Progressive Wheelie-Balancepunkt-Daempfung & Heckkotfluegel-Anschlag (auf flachem/mildem Boden -> NIE Stand-Loop-Out!)
        if (!contactF && contactR) {
          tauBx += -om[0] * (32.0 + 48.0 * Math.max(0, (pitchRelGnd - 0.18) / 0.38));
          if ((riderUp > 0.35 || legendsWhoopSkim) && (bInfo.isWhoop || Math.abs(bInfo.slopeF) < 0.22)) {
            if (pitchRelGnd > 0.34) tauBx += (pitchRelGnd - 0.34) * 520.0;
            // Daempft abrupte Rear-Kicker-Nasenstuerze beim stehenden Whoops-Skimming ueber die Wellenkämme!
            if (bInfo.isWhoop && om[0] > 1.8) tauBx -= (om[0] - 1.8) * 95.0;
          }
          if (!onJumpLip && !bInfo.isWhoop && bInfo.slopeF < 0.20) {
            // Neutral Vollgas -> sauberer 14-22° Power-Wheelie; Zurueckziehen -> kontrollierter 32-46° Balance-Wheelie!
            const maxWheelieRad = 0.20 + 0.40 * Math.min(1, effBack);
            if (pitchRelGnd > maxWheelieRad) {
              const wEx = pitchRelGnd - maxWheelieRad;
              tauBx += wEx * (1750.0 + wEx * 3600.0) - Math.min(0, om[0]) * 195.0;
            }
            if (pitchRelGnd > 0.78) {
              tauBx += (pitchRelGnd - 0.78) * 3800.0 - Math.min(0, om[0]) * 240.0;
              if (om[0] < 0) om[0] *= Math.exp(-sdt * 34);
            }
          }
        }
        // Progressive Stoppie-Balancepunkt-Daempfung ueber 18° Nase-runter (kontrollierter 18-28° Stoppie, NIE -180°-Endo!)
        const noseDownGnd = Math.max(0, -pitchRelGnd);
        if (contactF && !contactR && noseDownGnd > 0.20) {
          const stoppieF2 = Math.max(0, Math.min(1, (effFwd - 0.15) / 0.65));
          const stoppieMaxRad = 0.22 + 0.27 * stoppieF2; // ~12.6° neutral, ~28° bei vollem Vorlehnen!
          tauBx -= Math.max(0, om[0]) * (34.0 + 95.0 * Math.max(0, (noseDownGnd - 0.26) / 0.24));
          if (noseDownGnd > stoppieMaxRad) {
            const sEx = noseDownGnd - stoppieMaxRad;
            tauBx -= sEx * (980.0 + sEx * 2400.0) + Math.max(0, om[0]) * 150.0;
            if (noseDownGnd > 0.56 && om[0] > 0) om[0] *= Math.exp(-sdt * 30);
          }
        }

        // Echte Whip-Slide-Catch-Rueckstellung bei Landung mit Gierwinkel (physikalische Hinterrad-Querreibrueckstellung!)
        if (Math.abs(yawNow) > 0.008) {
          const vLatSlip = v * Math.sin(yawNow);
          const fLatMax = Math.max(250, fnTot) * P.muH * muEff * 0.95;
          const fLatCatch = Math.max(-fLatMax, Math.min(fLatMax, vLatSlip * 340 + yawNow * 680));
          tauBy += bAx * fLatCatch - om[1] * (Iy * 5.8);
          fHx += -Math.sign(yawNow) * Math.min(fLatMax * 0.42, Math.abs(fLatCatch) * 0.35);
          fHz -= Math.abs(fLatCatch * Math.sin(yawNow)) * 0.45;
        } else {
          tauBy += -yawNow * (Iy * 36) - om[1] * (Iy * 8.5);
        }

        // Kurvenfahrt am Boden: Sturzschub + reale Berm-Normalkraft (OHNE 1.65x Doppelzaehlung!) + Front-Washout + Brake-Slide Backing-In!
        const bermSlopeEff = Math.max(-0.78, Math.min(0.78, bInfo.slopeR || 0));
        const ayCamber = g * Math.tan(Math.max(-1.22, Math.min(1.22, rollNow - bermSlopeEff * 0.56)));
        const ayBermNorm = -(wF.fn * gF.nL + wR.fn * gR.nL) / mTotal;
        const mxFrontBite = 1 + 0.10 * effFwd * (1 - 0.5 * M.bermLock) + 0.10 * riderCounter;
        const washoutGripF = 1 - 0.52 * (M.frontSlip || 0);
        const muMaxQuer = Math.max(0.55, fnTot / (mTotal * g)) * P.muH * muEff * mxFrontBite * washoutGripF * (1 + 0.28 * M.bermLock) * g;
        const ayRaw = ayCamber * (1 - 0.35 * M.bermLock) + ayBermNorm * (0.55 + 0.35 * M.bermLock);
        const ayEff = Math.max(-muMaxQuer, Math.min(muMaxQuer, ayRaw * washoutGripF));

        let yawZiel = 0;
        if (v > 0.35) {
          const lowSpeedSteer = steerCmd * 0.49 * (1 - speedBlend);
          // Korrigiertes Gegenlenk-Vorzeichen passend zu echtem Aussen-Querschlupf M.vy (- = aussen bei Rechtskurve!)
          const counterSteer = (-om[2] * 0.085 + rollNow * 0.095 + (M.vy / Math.max(4, v)) * 0.52) * speedBlend;
          const targetHead = Math.max(-0.56, Math.min(0.56, lowSpeedSteer + counterSteer + M.landTwitch));
          M.steerHead += (targetHead - M.steerHead) * Math.min(1, sdt * 24);
          const yawLow = (v / P.radstand) * Math.tan(M.steerHead) * (1 - speedBlend);
          // Jump-Face Scrub: unterdrueckt Kurs-Ausbrechen ueber die Lippe um 80%, damit das Bike schnurgerade abhebt!
          const lipYawSuppr = (onJumpLip && Math.abs(rollNow) > 0.20) ? 0.20 : 1.0;
          const yawHigh = (ayEff / Math.max(3.5, v)) * speedBlend * lipYawSuppr;
          yawZiel = yawLow * lipYawSuppr + yawHigh;
          if (M.brakeSlide > 0.08) {
            yawZiel += Math.sign(rollNow || steerCmd || 1) * M.brakeSlide * 0.48 * speedBlend;
          }
        } else {
          M.steerHead += (steerCmd * 0.48 - M.steerHead) * Math.min(1, sdt * 16);
        }

        // Spurrillen-Tracking (Carved-Rut Rail) ohne gegen den Spieler zu kaempfen
        const rutEff = Math.max(typeof bInfo.rutStrength === 'number' ? bInfo.rutStrength : 0, typeof bInfo.rut === 'number' ? bInfo.rut * 0.85 : 0);
        if (rutEff > 0.28 && v > 3.2) {
          const rutStr = Math.min(1, (rutEff - 0.28) / 0.52);
          if (rearBrIn < 0.25 && M.brakeSlide < 0.25) M.vy *= Math.exp(-sdt * rutStr * (2.4 + 1.4 * M.bermLock));
          M.landTwitch *= Math.exp(-sdt * rutStr * 4.2);
          const rdx = bInfo.rutDirX || 0, rdz = bInfo.rutDirZ || 0;
          const rLen = Math.hypot(rdx, rdz);
          if (rLen > 0.5) {
            let rtx = rdx / rLen, rtz = rdz / rLen;
            let dotR = fx * rtx + fz * rtz;
            if (dotR < 0) { rtx = -rtx; rtz = -rtz; dotR = -dotR; }
            if (dotR > 0.72) {
              const rutErr = Math.atan2(fx * rtz - fz * rtx, dotR);
              const playerFade = Math.max(0.24, 1 - Math.abs(steerRoh) * 0.72) * (1 + 0.35 * M.bermLock);
              yawZiel += Math.max(-0.62, Math.min(0.62, rutErr * 1.55)) * rutStr * playerFade * speedBlend;
            }
          }
        }

        M.yawRate += (yawZiel - M.yawRate) * Math.min(1, sdt * 16.5);
        M.ay = M.vx * M.yawRate;

        // Querschlupf (FIX: Heck bricht nach AUSSEN aus (-sign(rollNow)), Nase giert nach INNEN = echtes "Backing-In"!)
        const slideSign = -Math.sign(rollNow || steerCmd || 1);
        const sandFloatMul = gripRes.sandSurf > 0.1 ? (1 + 0.35 * gripRes.sandSurf) : 1.0;
        const bermSlideDamp = 1 - 0.45 * M.bermLock;
        const slideControl = 1 - 0.18 * riderCounter + 0.30 * M.brakeSlide;
        const washoutPush = (M.frontSlip || 0) > 0.05 ? (slideSign * M.frontSlip * 2.8) : 0;
        const slideZiel = (Math.abs(yawNow) > 0.08)
          ? (-Math.sin(yawNow) * Math.min(8.5, v * 0.32))
          : (slideSign * M.rearSlip * Math.min(1, absRoll / 0.46) * Math.min(5.6, v * 0.24) * sandFloatMul * bermSlideDamp * slideControl + washoutPush);
        M.vy += (slideZiel - M.vy) * Math.min(1, sdt * 9.5);
        if (Math.abs(M.crossUp) > 1e-4) M.crossUp *= Math.exp(-sdt * 16.5);

        // Stand-Bremse gegen Wegrollen auf steilen Haengen im Stillstand
        if (v < 0.12 && gasIn < 0.03) {
          fHz = 0; M.vx = 0; M.vy *= Math.exp(-sdt * 16);
        }
      } else {
        // ---- REINE 3D-STARRKOERPER-LUFTDYNAMIK (PRO FLAT WHIPS 72-82°, ELASTIC RETURN, REV-TAP SNAP & 360°-BACKFLIPS!) ----
        M.airTime += sdt;
        M.bermLock *= Math.exp(-sdt * 10.0);
        M.yawRate *= Math.exp(-sdt * 8.0);
        M.vy *= Math.exp(-sdt * 2.5);
        M.ay = 0;

        // Rev-Tap Gyro Whip-Return (R2-Gasstoss oder Counter-Stick schnappt selbst 80°-Whips knackig zur Landung gerade!)
        const hasWhipAng = Math.abs(yawNow) > 0.12 || Math.abs(rollNow) > 0.18;
        const counterStickAir = (bikeX * yawNow < -0.10) || (tiltX * rollNow < -0.12)
          || (Math.abs(bikeX) < 0.14 && Math.abs(tiltX) < 0.14 && hasWhipAng && M.vz < -1.0);
        const revTapTrig = (sub === 0 && hasWhipAng && (
          (gasRiseFrame > 0.14 && gasIn > 0.36)
          || (M.vz < -0.8 && gasRiseFrame > 0.10 && gasIn > 0.32)
        )) || (hasWhipAng && gasIn > 0.65 && counterStickAir && M.revTapCool <= 0);
        if (revTapTrig) {
          M.snapPulse = 1.0;
          M.revTapCool = 0.18;
        } else if (M.snapPulse > 0.15 && (gasIn > 0.50 || counterStickAir) && hasWhipAng) {
          M.snapPulse = Math.max(M.snapPulse, 0.78);
        }

        const upBody = vfQInvRotVec(q, [0, 1, 0]);
        const uprightYawW = Math.max(0, Math.min(1, (Math.cos(pitchNow) - 0.15) / 0.35));
        const airSpdF = 0.72 + 0.28 * Math.min(1.6, v3Mag / 20.0);
        const openUpF = 1.0 + (1 - tuckI) * 0.28;
        const bikeAeroScale = 0.72 + 0.28 * (Iz0 / 14.5);

        // Elastischer Fahrer-Anker Whip-Return (sanft am Scheitel -> whipHold > 0.55*peak bei 160 ms, kraeftiger im Sinkflug!)
        const sticksNeutralAir = Math.abs(bikeX) < 0.12 && Math.abs(tiltX) < 0.12;
        if (sticksNeutralAir) M._whipReleaseT = (M._whipReleaseT || 0) + sdt;
        else M._whipReleaseT = 0;
        const descW = M.vz < -1.0 ? Math.min(1, (-M.vz - 1.0) / 7.0) : 0;
        const relRamp = sticksNeutralAir ? Math.min(1, Math.max(0, ((M._whipReleaseT || 0) - 0.17) / 0.28)) : 0;
        const snapAct = (M.snapPulse || 0) * uprightYawW;
        const kYawRet = uprightYawW * ((sticksNeutralAir ? (0.65 + (2.2 + 7.5 * descW) * relRamp) : 0) + snapAct * (counterStickAir ? 48.0 : 42.0));
        const kRollRet = uprightYawW * ((sticksNeutralAir ? (1.10 + (2.6 + 8.4 * descW) * relRamp) : 0) + snapAct * (counterStickAir ? 44.0 : 38.0));

        const wyW = omH[1]; // Welt-Gierrate entlang [0, 1, 0]
        const alphaYawCmd = (-bikeX * 452.0 + tiltX * 46.0) / Iy;
        const alphaYawReturn = yawNow * kYawRet; // positives yawNow (Nase rechts) -> positives wyW (dreht sauber auf 0 zurueck!)
        const outWhipBrake = (snapAct > 0.12 && wyW * yawNow < 0) ? (-wyW * 16.0 * snapAct) : 0;
        const alphaYawDamp = -(1.74 + 0.38 * Math.abs(wyW) + snapAct * 6.0) * airSpdF * wyW + outWhipBrake;
        const alphaYawTot = alphaYawCmd + alphaYawReturn + alphaYawDamp * uprightYawW;
        // Bei reinem L1-Brake-Tap wirkt Rad-Kreisel rein um +X; bei aktivem Whip/Rev-Tap-Snap bleibt Welt-Up-Projektion 100% erhalten!
        const gyroPitchAct = (!contactR && snapAct < 0.12 && (rearBrAir > 0.25 || (!hasWhipAng && Math.abs(dOmegaR_dt) > 40))) ? 0.0 : 1.0;
        // Exakter Transport-Term d(wyW * upBody)/dt|_body = wyW * (-omega x upBody) + Fahrer-Kompensation der asymmetrischen
        // Starrkoerper- & Rad-Kreisel-Praezession bei flachen Whips: haelt Welt-Gierachse bei 65-72° Roll exakt eben ohne Pitch-Korkenzieher!
        const trScale = uprightYawW * gyroPitchAct;
        const flatCouple = (Math.abs(bikePitchStick) < 0.25) ? trScale : 0.0;
        const trX = wyW * (om[2] * upBody[1] - om[1] * upBody[2]);
        const trY = wyW * (om[0] * upBody[2] - om[2] * upBody[0]);
        // Kompensiere bei flachem Whip ohne Pitch-Stick den in die Nick-Ebene (ePitch = upBody x +Z) fallenden Anteil von Rad-Praezession
        const precYComp = om[2] * Lprec * flatCouple * Math.min(1, Math.abs(rollNow) * 1.4);
        tauBx += Ix * (upBody[0] * alphaYawTot + trX * flatCouple) * trScale + (Iz - Iy) * om[1] * om[2] * flatCouple;
        tauBy += Iy * ((upBody[1] * uprightYawW + (1 - uprightYawW)) * alphaYawTot + trY * flatCouple) + (Ix - Iz) * om[2] * om[0] * flatCouple + precYComp;
        tauBz += Iz * upBody[2] * alphaYawTot * uprightYawW;

        const singleStickRollCouple = (1 - Math.min(1, Math.abs(tiltX) / 0.22)) * bikeX * 26.0;
        // Pro-Flat-Whip- & Scrub-Hebelarmkurve: satte flache 65-72° Roll OHNE 90°-Gimbal-Singularitaet/Fassrolle!
        const rollLeverage = (tiltX * rollNow > 0) ? Math.max(0.0, Math.cos(Math.min(Math.PI * 0.5, Math.abs(rollNow) * 1.24))) : 1.0;
        let rollSoftWall = 0;
        if (Math.abs(rollNow) > 1.18 && Math.abs(pitchNow) < 0.85) {
          const rEx = Math.abs(rollNow) - 1.18;
          const rSign = Math.sign(rollNow);
          rollSoftWall = -rSign * (rEx * 1800.0 + rEx * rEx * 4800.0) - (om[2] * rSign > 0 ? om[2] * 110.0 : 0);
        }
        const outRollBrake = (snapAct > 0.12 && om[2] * rollNow > 0) ? (-om[2] * Iz * 16.0 * snapAct) : 0;
        const tauRollRider = tiltX * 385.0 * rollLeverage + singleStickRollCouple + rollSoftWall + outRollBrake - rollNow * Iz * kRollRet - om[2] * Iz * (snapAct * 5.8);
        // Beim stehenden Whoops-Skimming (geringe Hoehe < 1.8 m ueber Wellen) haelt der Fahrer das Bike im 12-20°-Skim-Winkel
        // statt ueber 0,8-m-Wellen in einen +49°-Backflip zu ziehen (Backflips bleiben bei grossen Spruengen / Hocken 100% unberuehrt!)
        const whoopAirSkim = (bInfo.isWhoop || (M.whoopSkim || 0) > 0.35) && isWhoopStand && effBack > 0.25 && M.airZ < 1.8;
        let tauPitchRider = -bikePitchStick * 145.0;
        if (whoopAirSkim) {
          const skimPitchZiel = 0.24; // ~14° ideales Vorderrad-Skimming ueber alle 12 Whoops-Kuppen!
          tauPitchRider = (pitchNow - skimPitchZiel) * 320.0 - om[0] * 72.0;
        }

        tauBx += tauPitchRider;
        tauBz += tauRollRider;

        // 2) Rein physikalische aerodynamische Dreh-Daempfung auf den zu Welt-Up orthogonalen Anteil omPerp
        const wyProj = wyW * uprightYawW * gyroPitchAct;
        const omPx = om[0] - upBody[0] * wyProj;
        const omPy = om[1] - upBody[1] * wyProj;
        const omPz = om[2] - upBody[2] * wyProj;
        tauBx -= (22.0 * omPx + 4.3 * Math.abs(omPx) * omPx) * airSpdF * openUpF;
        tauBy -= (26.0 * omPy + 5.0 * Math.abs(omPy) * omPy) * airSpdF;
        tauBz -= (38.0 * omPz + 9.5 * Math.abs(omPz) * omPz) * airSpdF * bikeAeroScale;

        // Cross-Up Vorderrad (Lenker dreht natuerlich in Flugrichtung)
        const crossTarget = Math.max(-0.72, Math.min(0.72, -yawNow * 0.68 - bikeX * 0.16));
        M.crossUp += (crossTarget - M.crossUp) * Math.min(1, sdt * 15.0);
        M.steerHead = M.crossUp;
      }

      // 6f. Weicher Chassis-/Lenker-Bodenkontakt bei Kopflage (NIEMALS Teleport/Reset!)
      const pTop = vfQRotVec(q, [0, 0.68, 0]);
      const topClear = (M.cgZ + pTop[1]) - bInfo.zM;
      const bodyUpY = eY[1];
      if (topClear < 0.22 && bodyUpY < 0.28) {
        const penTop = 0.22 - topClear;
        const vTopY = M.vz + (omH[2] * pTop[0] - omH[0] * pTop[2]);
        const fTopN = Math.max(0, 28000 * penTop - 2400 * vTopY);
        fHy += fTopN;
        // Starke Bodenreibung bremst Rutschen & Drehung sauber ab
        fHz -= Math.sign(M.vx) * Math.min(Math.abs(M.vx) * mTotal / sdt * 0.25, fTopN * 0.85);
        tauBx -= om[0] * 48;
        tauBy -= om[1] * 42;
        tauBz -= om[2] * 38;
        M.invertedT = (M.invertedT || 0) + sdt;
        M.roostBurst = Math.max(M.roostBurst, 0.45);
        if (M.invertedT > 0.38) {
          // Sanftes physisches Wieder-Aufrichten durch den Fahrer (ohne Reset/Teleport!)
          const rightDirZ = rollNow >= 0 ? -1 : 1;
          tauBz += rightDirZ * 260;
          tauBx += -Math.sign(pitchNow || 1) * 180;
        }
      } else if (bodyUpY > 0.45) {
        M.invertedT = Math.max(0, (M.invertedT || 0) - sdt * 2.5);
      }

      // 7. Exakte Euler-Starrkoerper-Gleichung: I * d(omega)/dt = tau - omega x (I * omega)
      const gyX = (Iz - Iy) * om[1] * om[2];
      const gyY = (Ix - Iz) * om[2] * om[0];
      const gyZ = (Iy - Ix) * om[0] * om[1];
      om[0] += ((tauBx - gyX) / Ix) * sdt;
      om[1] += ((tauBy - gyY) / Iy) * sdt;
      om[2] += ((tauBz - gyZ) / Iz) * sdt;
      // Numerische Sicherheitsklemme nur bei extremen Einschlaegen (>16 rad/s)
      if (om[0] > 16) om[0] = 16; else if (om[0] < -16) om[0] = -16;
      if (om[1] > 16) om[1] = 16; else if (om[1] < -16) om[1] = -16;
      if (om[2] > 16) om[2] = 16; else if (om[2] < -16) om[2] = -16;

      // Quaternion-Integration (500 Hz, null Drift, null Gimbal-Lock!)
      vfQStep(q, om[0], om[1], om[2], sdt);
      if (airborneNow) {
        M.airFlipTotal = (M.airFlipTotal || 0) + (-om[0]) * sdt;
      }

      // 8. Exakte 3D-Translation (reine Newton-2/3 2-Massen Vertikal-Kopplung + horizontale Bewegung, NULL kuenstliche Zusatzkraefte!)
      const axFwd = fHz / mTotal;
      M.ax = axFwd;
      M.vx = Math.max(0, M.vx + axFwd * sdt);
      if (M.vx < 0.06 && gasIn < 0.02 && brCombined > 0.1 && onGround) M.vx = 0;

      // Exakte 2-Massen Vertikal-Integration (Bike-Masse mBike + Fahrer-Masse mRider gekoppelt ueber fLeg!)
      const aBikeUp = (fHy - fLeg) / mBike - g;
      const aRiderWorldUp = fLeg / mRider - g;
      const aRiderRel = aRiderWorldUp - aBikeUp;
      M.vz += aBikeUp * sdt;
      M.cgZ += M.vz * sdt;
      M.riderRelVz += aRiderRel * sdt;
      M.riderRelZ += M.riderRelVz * sdt;
      // Exakte Impulserhaltung am anatomischen Endanschlag (Sitzbank / volle Beinstreckung: null Impulsverlust!)
      if (M.riderRelZ < -0.28) {
        M.riderRelZ = -0.28;
        if (M.riderRelVz < 0) { M.vz += (mRider / mTotal) * M.riderRelVz; M.riderRelVz = 0; }
      } else if (M.riderRelZ > 0.28) {
        M.riderRelZ = 0.28;
        if (M.riderRelVz > 0) { M.vz += (mRider / mTotal) * M.riderRelVz; M.riderRelVz = 0; }
      }

      // Boden-Sicherheitsboden fuer extremen Senkrecht-Absturz (verhindert Durchfallen unter das Hoehenfeld!)
      const minCgZ = bInfo.zM + 0.24;
      if (M.cgZ < minCgZ) {
        M.cgZ = minCgZ;
        if (M.vz < 0) M.vz *= -0.05;
      }

      // Weltposition (VF.x, VF.y, VF.h) fortschreiben
      VF.h += M.yawRate * sdt * 180 / Math.PI;
      const rH2 = VF.h * Math.PI / 180, sH2 = Math.sin(rH2), cH2 = Math.cos(rH2);
      VF.x += (sH2 * M.vx + cH2 * M.vy) * jeM * sdt;
      VF.y += (sH2 * M.vy - cH2 * M.vx) * jeM * sdt;
      applyMxPerimeter(airborneNow);

      // 9. Uebergangs-Telemetrie (Absprung + Pre-Load/Seat-Bounce Pop & realistische Flat- vs. Downslope-Landungen!)
      if (airborneNow && !wasAirborne) {
        M.airborne = true;
        M.airTime = 0;
        M.peakAirZ = 0;
        M.airFlipTotal = 0;
        M._whipReleaseT = 0;
        // Gespeicherte Rear-Shock Pre-Load / Seat-Bounce Federenergie sauber an der Absprunglippe freigeben!
        if (M.preloadTimer > 0 && (M.preloadCharge || 0) > 0.10 && M.vz > 1.5 && !bInfo.isWhoop) {
          const popFrac = 0.25 * Math.min(1.05, M.preloadCharge) * (P.preloadPop || 1.0);
          M.vz *= (1 + popFrac);
          M.preloadPopVis = 1.0;
          M.preloadTimer = 0; M.preloadCharge = 0; M.preloadPeak = 0;
        }
        M.launchVz = M.vz;
        M.launchSlope = bInfo.slopeF;
        M.gasPrevAir = gasIn;
      } else if (!airborneNow && wasAirborne) {
        M.airborne = false;
        if (M.airTime > 0.12 && !(bInfo.isWhoop && M.peakAirZ < 1.35 && isWhoopStand && effBack > 0.25)) {
          const eulLand = vfQToEulerLocal(q, yawNow);
          const whipErrDeg = Math.abs(eulLand.whipYaw) * 180 / Math.PI;
          const rollErrDeg = Math.abs(eulLand.roll) * 180 / Math.PI;
          const pWrap = Math.atan2(Math.sin(eulLand.pitch - bInfo.slopeF), Math.cos(eulLand.pitch - bInfo.slopeF));
          const pitchErrDeg = Math.abs(pWrap) * 180 / Math.PI;
          const slopeTan = Math.tan(Math.max(-0.78, Math.min(0.78, bInfo.slopeF)));
          const impactVel = Math.max(0, -M.vz + M.vx * slopeTan);
          const isDown = bInfo.slopeF < -0.07 || !!bInfo.isLanding;
          if (whipErrDeg < 26 && rollErrDeg < 36 && pitchErrDeg < 38 && impactVel < (isDown ? 15.5 : 8.5)) {
            // Zone 1: Butterweiche Downslope- oder sanfte Landung -> 100% Flow-Carry!
            M.landZone = 1;
            M.camHeaveVel += Math.min(2.4, impactVel * 0.15);
            if (M.airTime > 0.26) {
              if (isDown) M.vx *= 1.018;
              M.landFlowBoost = Math.abs(M.airFlipTotal || 0) >= 4.9 ? 1.0 : (isDown ? 0.85 : 0.55);
              M.roostBurst = Math.max(M.roostBurst, 0.45);
            }
            if (typeof padRumble === 'function') padRumble(0.18, 0.26, 80, 'land');
          } else if (whipErrDeg <= 56 && pitchErrDeg < 58 && impactVel < (isDown ? 19.5 : 13.8)) {
            // Zone 2: Harte Flachlandung / Schraeglandung -> echter Chassis-Scrub-Drag (-10%..-16% vx) & kurzer Rebound-Wobble!
            M.landZone = 2;
            const scrubLoss = Math.min(0.16, 0.10 + Math.max(0, impactVel - 8.5) * 0.011);
            M.vx *= (1 - scrubLoss);
            M.camHeaveVel += Math.min(2.9, impactVel * 0.20);
            M.landTwitch = Math.sign(eulLand.whipYaw || eulLand.roll || 1) * 0.26;
            om[2] += (eulLand.roll >= 0 ? -1 : 1) * 0.48;
            om[0] -= 0.35;
            M.roostBurst = Math.max(M.roostBurst, 0.68);
            if (typeof padRumble === 'function') padRumble(0.44, 0.40, 130, 'land');
          } else {
            // Zone 3: Schweres Casing / Flat-Drop Bottom-Out -> -20%..-26% Chassis-Scrub-Drag + spuerbarer Rebound-Wobble!
            M.landZone = 3;
            M.vx *= (pitchErrDeg > 75 ? 0.74 : 0.78);
            M.bottomOut = 1.0;
            M.camHeaveVel += 3.2;
            M.landTwitch = Math.sign(eulLand.whipYaw || 1) * 0.40;
            om[2] += (eulLand.roll >= 0 ? -1 : 1) * 0.72;
            om[0] -= 0.65;
            M.roostBurst = Math.max(M.roostBurst, 0.92);
            if (typeof padRumble === 'function') padRumble(0.84, 0.76, 200, 'land');
          }
        }
        M.airFlipTotal = 0;
        M.launchVz = 0;
      } else {
        M.airborne = airborneNow;
      }

      // 10. Read-Only-Telemetrie aus echtem 6-DOF-Zustand ableiten (fuer Kamera, VR, Sound, IK & Selftests!)
      const eulOut = vfQToEulerLocal(q, yawNow);
      M.worldZ = M.cgZ - restCgH;
      M.airZ = M.airborne ? Math.max(0, M.worldZ - bInfo.zM) : 0;
      if (M.airZ > M.peakAirZ) M.peakAirZ = M.airZ;
      M.airPitch = eulOut.pitch;
      M.airPitchVel = -om[0];
      M.whipYaw = eulOut.whipYaw;
      M.whipYawVel = -om[1];
      if (M.airborne) {
        M.whipRoll = eulOut.roll;
        M.whipRollVel = om[2];
        M.lean *= Math.exp(-sdt * 12.0);
        M.leanRate = 0;
      } else {
        M.lean = eulOut.roll;
        M.leanRate = om[2];
        M.whipRoll = 0;
        M.whipRollVel = 0;
      }
      M.wheelie = onGround ? Math.max(-0.30, Math.min(0.65, eulOut.pitch - bInfo.slopeF)) : (M.wheelie * Math.exp(-sdt * 8));
      M.wheelieRate = onGround ? -om[0] : 0;
      M.scrape = 0;
      if (wF.comp > fTrav * 0.88 || wR.comp > rTrav * 0.88) {
        M.bottomOut = Math.max(M.bottomOut, Math.min(1, Math.max(wF.comp / fTrav, wR.comp / rTrav) - 0.82) * 5.0);
      }

      // Read-Only Whoops-Skim-Telemetrie (misst echtes physisches Vorderrad-Skimming + Stehen + Vortrieb ueber Wellen!
      // Funktioniert sowohl fuer Legends "Right Stick Back + Gas" ALS AUCH fuer Legacy "L-down + R-up"!)
      if (bInfo.isWhoop && v > 5.0) {
        const lightFrontPhys = Math.max(0, Math.min(1, 1 - wF.fn / Math.max(200, wR.fn + 420)));
        const standPhys = Math.max(0, Math.min(1, (M.riderRelZ + 0.04) / 0.14));
        const backPhys = Math.max(0, Math.min(1, (effBack - 0.15) / 0.55));
        const gasPhys = Math.max(0, Math.min(1, (gasIn - 0.35) / 0.45));
        const skimMeasured = Math.min(1, (0.45 * lightFrontPhys + 0.30 * standPhys + 0.25 * backPhys) * gasPhys * (1 - Math.min(1, frontBrIn)));
        M.whoopSkim += (skimMeasured - M.whoopSkim) * Math.min(1, sdt * 8.0);
      } else {
        M.whoopSkim *= Math.exp(-sdt * 4.5);
      }

      // Motor-Drehzahl-Sync (bei gezogener Kupplung freies Hochdrehen direkt in den 84-90% Peak-Powerband-Sweetspot!)
      const kupplRpm = (onGround && v < 8.0 && gasIn > 0.05 && !leer) ? (P.leerlauf + (P.begrenzer - P.leerlauf) * 0.36 * gasIn * (1 - v / 8.0)) : 0;
      const clutchFreeRpm = (clutchIn > 0.15 && !leer)
        ? (P.leerlauf + (P.begrenzer - P.leerlauf) * Math.min(0.90, 0.16 + gasIn * 0.76) * Math.min(1, (clutchIn - 0.10) / 0.55))
        : 0;
      const clutchBoostRpm = (M.clutchKick > 0.05 || (M.clutchSlip || 0) > 0.05)
        ? (P.begrenzer - P.leerlauf) * Math.max(M.clutchKick, M.clutchSlip || 0) * (P.twoStroke ? 0.32 : 0.22)
        : (bermExitActive * (P.begrenzer - P.leerlauf) * (P.twoStroke ? 0.16 : 0.09));
      let rpmZiel;
      if (M.airborne) {
        rpmZiel = rearBrAir > 0.18
          ? P.leerlauf
          : (P.leerlauf + (P.begrenzer - P.leerlauf) * Math.min(1.01, Math.max(0.14 + gasIn * 0.88, (M.wheelOmegaR * P.rH) / Math.max(5, gNowV))));
      } else if (leer) {
        rpmZiel = P.leerlauf + (P.begrenzer - P.leerlauf) * gasIn * 0.95;
      } else {
        const wheelDrivenRpm = P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(4, gNowV)) + (M.rearSlip * 1850) + clutchBoostRpm + (M.schaltT > 0 ? -450 : 0);
        rpmZiel = Math.max(P.leerlauf, kupplRpm, clutchFreeRpm, Math.min(P.begrenzer * 1.02, wheelDrivenRpm));
      }
      M.rpm += (rpmZiel - M.rpm) * Math.min(1, sdt * (M.airborne && rearBrAir > 0.18 ? 36 : (clutchIn > 0.15 ? 30 : 26)));
      M.rpmFrac = Math.max(0, Math.min(1, (M.rpm - P.leerlauf) / Math.max(500, P.begrenzer - P.leerlauf)));

      // Visuelle Rad-Rotation exakt aus echter Winkelgeschwindigkeit wheelOmegaF / wheelOmegaR!
      M.wheelRotF = (M.wheelRotF + M.wheelOmegaF * sdt) % (Math.PI * 2);
      M.wheelRotR = (M.wheelRotR + M.wheelOmegaR * sdt) % (Math.PI * 2);

      // Fahrer-Haltung (Attack-Pose direkt aus physischer Beinstreckung M.riderRelZ + Kurvensitz + Inside Leg-Out!)
      const relStand = Math.max(0, Math.min(1, 0.55 + M.riderRelZ * 3.1));
      if (M.airborne) {
        const airStandZiel = Math.max(0.24, Math.min(1.0, relStand * 0.72 + 0.28 + riderUp * 0.12 - riderDown * 0.35));
        M.standPose += (airStandZiel - M.standPose) * Math.min(1, sdt * 12.0);
        const airCounter = Math.max(-1, Math.min(1, M.riderX * 0.88 - M.whipRoll * 0.55 - M.whipYaw * 0.28));
        M.hangOff += (airCounter - M.hangOff) * Math.min(1, sdt * 13.0);
        M.legOutL *= Math.exp(-sdt * 10); M.legOutR *= Math.exp(-sdt * 10);
      } else {
        const hangZiel = Math.max(-1, Math.min(1, (M.lean / Math.max(0.25, maxLeanRad * 0.85)) * 0.82 + steerCmd * 0.28 * speedBlend + M.riderX * 0.42));
        M.hangOff += (hangZiel - M.hangOff) * Math.min(1, sdt * 9.5);
        const inTurn = Math.max(0, Math.min(1, (absRoll - 0.12) / 0.36 + M.bermLock * 0.46));
        const roughStand = (bInfo.isWhoop ? 0.32 : 0) + M.bumpRough * 0.35 + (legendsWhoopSkim ? 0.42 : 0);
        const standZiel = Math.max(0.04, Math.min(1.0,
          0.36 + relStand * 0.54 + roughStand + riderUp * 0.24 - (legendsWhoopSkim ? 0 : riderDown * 0.30)
          - inTurn * 0.68 * (1 - Math.min(0.78, roughStand * 0.65 + riderUp * 0.65))
        ));
        M.standPose += (standZiel - M.standPose) * Math.min(1, sdt * 11.0);
        const legSitF = Math.max(0.18, 1 - M.standPose * 0.74);
        const legL = Math.max(0, Math.min(1, (-M.lean - 0.11) / 0.36 + (M.bermLock > 0.25 && M.lean < -0.08 ? 0.25 : 0))) * legSitF;
        const legR = Math.max(0, Math.min(1, ( M.lean - 0.11) / 0.36 + (M.bermLock > 0.25 && M.lean >  0.08 ? 0.25 : 0))) * legSitF;
        M.legOutL += (legL - M.legOutL) * Math.min(1, sdt * 12.0);
        M.legOutR += (legR - M.legOutR) * Math.min(1, sdt * 12.0);
      }
      M.kneeL = 0; M.kneeR = 0;
    }

    // M.groundZ & Belag exakt am Ende der Substeps aktualisieren (verhindert 1-Frame-Versatz fuer Kamera & Rendering!)
    const bEnd = vfMotoBodenInfo(VF.x, VF.y, VF.h, P, mxOpt);
    M.groundZ = bEnd.zM;
    M.groundFrontZ = typeof bEnd.zFrontM === 'number' ? bEnd.zFrontM : bEnd.zM;
    M.groundRearZ = typeof bEnd.zRearM === 'number' ? bEnd.zRearM : bEnd.zM;
    M.slopeF = bEnd.slopeF;
    M.slopeR = bEnd.slopeR;
    M.surfMat = bEnd.mat;
    M.airZ = M.airborne ? Math.max(0, M.worldZ - M.groundZ) : 0;

    // FIX EINGEFRORENE LUFT-PARTIKEL: vfRauchSchritt IMMER pro Tick aufrufen (mit vMs=0 & drift=false im Flug/Cruisen!),
    // damit Staubwolken & Erdklumpen in der Luft weiterfliegen & sich aufloesen statt einzufrieren!
    if (typeof vfRauchSchritt === 'function') {
      const wantRoost = anyGroundSub && !M.airborne && (
        M.rearSlip > 0.18 || M.roostBurst > 0 || M.brakeSlide > 0.20 || M.clutchKick > 0.22
        || (bEnd.source === 'mx' && M.vx > 6.5 && (bEnd.mat === 2 || M.bermLock > 0.30 || M.rearSlip > 0.10))
      );
      const emitV = wantRoost ? Math.max(M.vx, M.roostBurst > 0 ? 15 : 0) : 0;
      vfRauchSchritt(dtTotal, emitV, wantRoost);
    }

    // Authentischer blau-weisser 2-Takt-Premix-Auspuffrauch fuer mx125_2t (Leerlauf, Gasstoesse, Clutch-Kick & Holeshot!)
    if (P.twoStroke && typeof VF !== 'undefined' && VF && Array.isArray(VF.rauch)) {
      const blip2T = Math.max(0, gasIn - (M.gasAlt || 0));
      const puffRate = 2.6 + gasIn * 7.5 + blip2T * 28.0 + (M.clutchKick > 0.2 ? 12.0 : 0) + (M.vx < 6 && gasIn > 0.4 ? 6.0 : 0);
      M._twoStrokeSmokeAcc = (M._twoStrokeSmokeAcc || 0) + puffRate * dtTotal;
      if (M._twoStrokeSmokeAcc >= 1.0) {
        const nPuff = Math.min(3, M._twoStrokeSmokeAcc | 0);
        M._twoStrokeSmokeAcc -= nPuff;
        const rHNow = (VF.h || 0) * Math.PI / 180;
        const fxP = Math.sin(rHNow), fzP = -Math.cos(rHNow), rxP = Math.cos(rHNow), rzP = Math.sin(rHNow);
        const sP = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
        const exY = (Number.isFinite(M.worldZ) ? M.worldZ : (M.groundZ || 0)) * sP + 0.78 * sP;
        for (let pi = 0; pi < nPuff; pi++) {
          if (VF.rauch.length >= 200) VF.rauch.shift();
          const exhV = 2.8 + gasIn * 4.5 + blip2T * 6.0;
          VF.rauch.push({
            x: VF.x - fxP * 0.96 * sP + rxP * 0.22 * sP + (Math.random() - 0.5) * 0.14,
            y: exY + (Math.random() - 0.5) * 0.12,
            boden: (M.groundZ || 0) * sP,
            z: VF.y - fzP * 0.96 * sP + rzP * 0.22 * sP + (Math.random() - 0.5) * 0.14,
            t: 0,
            leben: 0.42 + Math.random() * 0.28 + (M.clutchKick > 0.2 ? 0.18 : 0),
            steig: 0.42 + Math.random() * 0.35,
            vx: -fxP * exhV + rxP * 0.45 + (Math.random() - 0.5) * 0.7,
            vz: -fzP * exhV + rzP * 0.45 + (Math.random() - 0.5) * 0.7,
            s0: 0.18 + Math.random() * 0.08,
            s1: 0.78 + Math.random() * 0.36 + (blip2T > 0.06 ? 0.32 : 0),
            a0: Math.min(0.28, 0.13 + gasIn * 0.09 + blip2T * 0.22),
            dreh: Math.random() * 6.28,
            spin: (Math.random() - 0.5) * 2.6,
            swirl: 1,
            wispy: true,
            farbe: [0.76, 0.84, 0.96],
          });
        }
      }
    }

    // Sentinel fuer externe Zustands-Aenderungen aktualisieren
    M._lastWorldZ = M.worldZ;
    M._lastAirPitch = M.airPitch;
    M._lastLean = M.lean;
    M._lastAirborne = M.airborne;
    M.gasPrevAir = gasIn;

    vfMxKameraUpdate(M, dtTotal, bEnd, true);
    M.gasAlt = gasIn; M.bremseAlt = brCombined;
    vfMotoSyncApp(M, st, gasIn, brCombined, skala);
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

    // Getrennte MX-Bremsen & ECHTE entkoppelte Kupplung wie in MX vs. ATV Legends:
    //   - L1 (padRear) / X / Space = Hinterradbremse (Brake-Slide am Boden, Brake-Tap Nase runter in der Luft!)
    //   - R1 (padFront) = Vorderradbremse (starke Verzoegerung + Gabeltauchen, Stoppie bei Vorlehnen)
    //   - L1 + R1 gemeinsam = 100 % volle Zweikreis-Kombibremse; L2 (wenn nicht als Kupplung belegt) zusaetzlich Kombibremse!
    //   - Kupplung (VF.motoClutch aus L2/VR-LeftGrip/Shift/B) ist zu 100 % von handBrIn & Bremsen entkoppelt!
    const vrG = (typeof VF !== 'undefined' && VF && VF.vrMotoGrip && (performance.now() - VF.vrMotoGrip.t < 450)) ? VF.vrMotoGrip : null;
    const mPad = (isMx && !mxOpt && typeof VF !== 'undefined' && VF && VF.motoPad && (performance.now() - VF.motoPad.t < 450)) ? VF.motoPad : null;
    const extClutch = (isMx && !mxOpt && typeof VF !== 'undefined' && VF && typeof VF.motoClutch === 'number' && Number.isFinite(VF.motoClutch)) ? VF.motoClutch : 0;
    const keyClutch = (isMx && !mxOpt && typeof keys !== 'undefined' && keys && typeof keys.has === 'function' && (keys.has('b') || keys.has('Shift'))) ? 1 : 0;
    const clutchIn = isMx
      ? Math.max(0, Math.min(1, (mxOpt && typeof mxOpt.clutch === 'number') ? mxOpt.clutch : Math.max(extClutch, keyClutch)))
      : 0;
    M.clutchIn = clutchIn;
    M.clutchEngage = 1 - clutchIn;

    const padRear = (mxOpt && typeof mxOpt.rearBrake === 'number') ? mxOpt.rearBrake : (mPad ? (mPad.rear || 0) : 0);
    const padFront = (mxOpt && typeof mxOpt.frontBrake === 'number') ? mxOpt.frontBrake : (mPad ? (mPad.front || 0) : 0);
    const l2BrIn = (mxOpt && typeof mxOpt.brake === 'number') ? brIn : (mPad ? Math.max(0, Math.min(1, mPad.l2 || 0)) : brIn);
    const handBrIn = (typeof VF !== 'undefined' && VF && VF.handbremse) ? 1 : 0;
    // Wenn VF.motoClutch aktiv (z.B. VR-LeftGrip als Kupplung), zieht VR-LeftGrip KEINE Bremse mit!
    const vrRearBr = (vrG && !(extClutch > 0.05)) ? (vrG.left || 0) : 0;
    const rearBrIn = isMx
      ? Math.max(0, Math.min(1, Math.max(padRear, vrRearBr, handBrIn, l2BrIn * 0.80)))
      : Math.max(vrG ? (vrG.left || 0) : 0, handBrIn);
    const frontBrIn = isMx
      ? Math.max(0, Math.min(1, Math.max(padFront, l2BrIn)))
      : brIn;
    // Kombinierte Bremswirkung fuer Auto-Reverse, Bremslicht & Rueckwaertsgang
    const brCombined = isMx
      ? Math.max(l2BrIn, Math.min(1, frontBrIn * 0.66 + rearBrIn * 0.42))
      : brIn;
    const leftGrip = clutchIn;
    const rightGrip = (mxOpt && typeof mxOpt.rightGrip === 'number') ? mxOpt.rightGrip
      : (vrG ? (vrG.right || 0) : 0);
    M.rearBrake = rearBrIn;
    M.frontBrake = frontBrIn;

    // Sanfte Tastatur-Lenkrampe (~0.095 s) nur bei echtem Tastatur-Fahren (nicht bei Gamepad/Touch oder mxOpt-Tests!)
    let steerEff = steerRoh;
    if (isMx && !mxOpt) {
      const padMsS = (typeof VF_DREH_PAD_MS === 'number') ? VF_DREH_PAD_MS : 450;
      const hasStickL = !!(typeof VF !== 'undefined' && VF && VF.stickL && (performance.now() - VF.stickL.t < padMsS));
      const hasTouch = !!(typeof VF !== 'undefined' && VF && VF.touchMotoActive);
      const keySteering = !hasStickL && !hasTouch && typeof keys !== 'undefined' && keys && typeof keys.has === 'function'
        && (keys.has('a') || keys.has('d') || Math.abs(M._steerRamp || 0) > 1e-4);
      if (keySteering) {
        M._steerRamp = (M._steerRamp || 0) + (steerRoh - (M._steerRamp || 0)) * (1 - Math.exp(-sdt / 0.095));
        steerEff = M._steerRamp;
      } else {
        M._steerRamp = steerRoh;
      }
    }

    // Echtes MX-vs-ATV-Legends Dual-Stick-System:
    //   - Linker Stick (Bike):  X = Drehen / Lenken / Whip-Yaw,  Y = Vorne/Hinten (Bike-Pitch, Heck runter, Backflip!)
    //   - Rechter Stick (Body): X = Tilting (Roll / Flachlegen / Kurven-Carve), Y = Rider-Gewicht Vor/Zurueck + Pre-Load/Whoops!
    M.leanYCmd = vfMotoLeanYEingabe(leanYOpt, isMx);
    M.leanY += (M.leanYCmd - M.leanY) * Math.min(1, sdt * (isMx ? 12.5 : 7.5));
    const rStick = vfMotoRiderEingabe(mxOpt, isMx);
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

    // Einheitliche Welt-Skala wie LibreCorsa (60d5-librecorsa.js) - auf 1:1-Strecken mit massstab > 0 exakt 1 m = massstab Einheiten!
    const echt = !!(VF.frei && VF.frei.massstab > 0) || !!VF.rallye;
    const skala = (echt ? TACHO_SCALE : REAL_SCALE) / 3.6;
    const jeM = (VF.frei && VF.frei.massstab > 0)
      ? VF.frei.massstab
      : (VF.tempoFaktor || 1) * 100 * TRACK_UNITS_PER_CM / 3.6 / skala;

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
        if (isMx) {
          M.cgZ = bInfo.zM + (P.cgH || 0.62);
          M.q = vfQFromEulerLocal(0, 0, bInfo.slopeF || 0);
          M.omega = [0, 0, 0];
          M.wheelOmegaF = M.vx / P.rV;
          M.wheelOmegaR = M.vx / P.rH;
          M._lastWorldZ = M.worldZ; M._lastAirPitch = 0; M._lastLean = 0; M._lastAirborne = false;
        }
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

    // Echte MX-Kupplungs-Physik & Schwungmassen-Dump (100% entkoppelt von Bremsen!):
    //   - Kupplung gezogen (clutchIn > 0.15): Motor dreht frei ins 85-98% Powerband & speichert Schwungmassenenergie!
    //   - Kupplung losgelassen (Drop bei rpmFrac > 0.62 & Gas > 0.45): 0,38 s knackiger Drehmomentstoss (+26-38% 125 2T, +18-25% 450F/SX)!
    if (isMx && !M.airborne) {
      const clutchPulled = clutchIn > 0.15;
      const clutchPrev = M.clutchPrevIn || 0;
      if (clutchPulled) {
        if (gasIn > 0.35) {
          M.clutchSlip = Math.min(1, (M.clutchSlip || 0) + sdt * 5.2 * clutchIn);
          const fwTarget = Math.max(0, Math.min(1, (M.rpmFrac - 0.42) / 0.52));
          M.clutchFlywheel = Math.max(M.clutchFlywheel || 0, fwTarget);
        } else {
          M.clutchSlip = Math.max(0, (M.clutchSlip || 0) - sdt * 4.0);
        }
      } else {
        const droppedClean = (clutchPrev - clutchIn > 0.20 || M.clutchPrevHeld)
          && M.rpmFrac > 0.62 && gasIn > 0.45 && (M.clutchFlywheel || M.clutchSlip || 0) > 0.15;
        if (droppedClean) {
          M.clutchKickTimer = 0.38;
          M.clutchKickPeak = Math.max(0.55, Math.min(1.0, M.clutchFlywheel || M.clutchSlip || 0.75));
          M.clutchCool = 0.62;
        }
        M.clutchSlip = Math.max(0, (M.clutchSlip || 0) - sdt * 8.0);
        M.clutchFlywheel = Math.max(0, (M.clutchFlywheel || 0) - sdt * 6.5);
      }
      M.clutchPrevHeld = clutchPulled && gasIn > 0.35;
      M.clutchPrevIn = clutchIn;

      // Sanfter sekundaerer Throttle-Blip Snap (wenn keine Kupplung gedrueckt)
      if (!clutchPulled) {
        if (gasIn > 0.45 && M.vx > 2.2) M.gasWasHigh = true;
        if (gasIn < 0.22) {
          M.gasOffTime = Math.min(1.0, (M.gasOffTime || 0) + sdt);
        } else {
          const snapBlip = M.gasWasHigh && M.gasOffTime >= 0.035 && M.gasOffTime <= 0.34
            && gasIn > 0.72 && (gasIn - (M.gasAlt || 0)) > 0.08
            && M.rpmFrac < (P.twoStroke ? 0.84 : 0.76) && M.vx > 2.0 && M.clutchCool <= 0;
          if (snapBlip) {
            M.clutchKickTimer = 0.32;
            M.clutchKickPeak = 0.65;
            M.clutchCool = 0.82;
          }
          M.gasOffTime = 0;
        }
      }
      if (M.vx < 1.2) M.gasWasHigh = false;
      M.clutchKick = (!clutchPulled && M.clutchKickTimer > 0) ? Math.min(1, M.clutchKickTimer / 0.20) : 0;
    } else {
      M.clutchKick = 0;
      M.clutchSlip = 0;
      M.clutchFlywheel = 0;
      M.clutchPrevHeld = false;
      M.clutchPrevIn = clutchIn;
    }

    // =========================================================================
    // MX-BIKES (isMx === true): 100 % PHYSIKBASIERTER 500-HZ 6-DOF-STARRKOERPER!
    //   Strassenmotorraeder (cb400_84, cafe_racer, superbike_v4) nutzen unveraendert
    //   den bewaehrten Asphalt-Zweig weiter unten!
    // =========================================================================
    if (isMx) {
      vfMotoMxRigidStep(
        M, P, sdt, st, steerEff, gasIn, brIn, rearBrIn, frontBrIn, l2BrIn, brCombined,
        leftGrip, rightGrip, rStick, leer, e, bInfo, jeM, skala, applyMxPerimeter, mxOpt
      );
      return;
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

    if (typeof vfRauchSchritt === 'function') {
      const wantStreetSmoke = (M.rearSlip > 0.20 || M.roostBurst > 0 || M.brakeSlide > 0.22 || M.clutchKick > 0.25);
      vfRauchSchritt(sdt, wantStreetSmoke ? Math.max(M.vx, M.roostBurst > 0 ? 15 : 0) : 0, wantStreetSmoke);
    }

    vfMxKameraUpdate(M, sdt, bInfo, isMx);
    M.gasAlt = gasIn; M.bremseAlt = brCombined;
    vfMotoSyncApp(M, st, gasIn, brCombined, skala);
  }

  // ---- Geglaettete MX-vs-ATV-Untamed/Legends Verfolgerkamera-Dynamik (500 Hz) & Read-Only-Export vfMxKameraDaten() ----
  function vfMxKameraUpdate(M, sdt, bInfo, isMx) {
    const D = M.camDyn || (M.camDyn = {
      distAdd: 0, hochAdd: 0, fovAdd: 0, latOff: 0, pitchLag: 0, heaveLag: 0,
      whipYawLag: 0, groundSmoothZ: 0, groundSmoothInit: false, worldSmoothZ: 0, worldSmoothInit: false, helmetPitchLag: 0,
    });
    if (!isMx) {
      D.distAdd = 0; D.hochAdd = 0; D.fovAdd = 0; D.latOff = 0; D.pitchLag = 0; D.heaveLag = 0;
      D.whipYawLag = 0; D.helmetPitchLag = 0;
      return;
    }
    const s = (typeof VF_EINHEITEN_JE_M === 'number' && VF_EINHEITEN_JE_M > 0) ? VF_EINHEITEN_JE_M : 1.86046;
    const zNow = (bInfo && typeof bInfo.zM === 'number') ? bInfo.zM : (M.groundZ || 0);
    const wNow = Number.isFinite(M.worldZ) ? M.worldZ : (zNow + (M.airZ || 0));
    if (!D.groundSmoothInit) { D.groundSmoothZ = zNow; D.groundSmoothInit = true; }
    if (!D.worldSmoothInit) { D.worldSmoothZ = wNow; D.worldSmoothInit = true; }
    const roughMode = !!(bInfo && bInfo.isWhoop) || M.bumpRough > 0.22 || M.whoopSkim > 0.12;
    const gTau = roughMode ? 0.28 : 0.13;
    D.groundSmoothZ += (zNow - D.groundSmoothZ) * (1 - Math.exp(-sdt / gTau));
    // Stetige Welt-Hoehe (verhindert Lip-Drop-Snap an FMX-Rampen, wo groundZ ploetzlich 6 m abfaellt!)
    const wTau = M.airborne ? 0.055 : (roughMode ? 0.24 : 0.095);
    D.worldSmoothZ += (wNow - D.worldSmoothZ) * (1 - Math.exp(-sdt / wTau));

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

    // 5. pitchLag & heaveLag: seidige Whoops-Horizontdaempfung & sanfter Landungs-Tauchimpuls (keine groundZ-Spruenge im Flug!)
    const smoothComp = roughMode ? 0.85 : 0.68;
    const heaveT = M.airborne
      ? Math.max(-0.45, Math.min(0.45, -M.camHeaveDip * 0.4 * s))
      : Math.max(-1.15, Math.min(1.15, ((D.groundSmoothZ - zNow) * smoothComp - M.camHeaveDip * (roughMode ? 0.55 : 1.0)) * s));
    D.heaveLag += (heaveT - D.heaveLag) * (1 - Math.exp(-sdt / (roughMode ? 0.065 : 0.085)));

    const airDownLook = M.airborne
      ? Math.max(-0.28, Math.min(0.18, Math.atan2(M.vz || 0, Math.max(8, M.vx || 0)) * 0.24 - Math.min(0.16, Math.max(0, airH - 2.5) * 0.016)))
      : Math.max(-0.16, Math.min(0.16, -M.camHeaveDip * (roughMode ? 0.10 : 0.20) + (M.slopeF || 0) * (roughMode ? 0.05 : 0.12)));
    D.pitchLag += (airDownLook - D.pitchLag) * (1 - Math.exp(-sdt / 0.19));

    // Ruhige Helm-/VR-Kamera-Nickdaempfung (Math.sin gegen 2*PI-Sprung bei 360°-Backflips!)
    const hPitchTarget = M.airborne ? (Math.sin(M.airPitch || 0) * 0.26) : (M.wheelie * 0.42 - (M.forkDive - 0.068) * (roughMode ? 0.08 : 0.22));
    D.helmetPitchLag = (D.helmetPitchLag || 0) + (hPitchTarget - (D.helmetPitchLag || 0)) * (1 - Math.exp(-sdt / (roughMode ? 0.14 : 0.07)));
  }

  // Read-only Kamerazustand fuer MX-Bikes (verwendet von vfMotoKamera & 60d-virtuell.js / 60o-kamera.js)
  // airPitchTrack === true signalisiert 60d-virtuell.js, im Sprung kein doppeltes pitchLag & keine Boden-Steigungsneigung mehr draufzuaddieren!
  function vfMxKameraDaten() {
    const M = (typeof VF !== 'undefined' && VF) ? VF.moto : null;
    const active = !!(M && M.P && M.P.offroad);
    const D = (active && M.camDyn) ? M.camDyn : null;
    return {
      active,
      appliedInMotoKam: true,
      airPitchTrack: !!(active && M.airborne),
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

    // 1. Motorrad-Gesamtlage:
    //    - MX-Bikes (isMx): EINHEITLICHE 6-DOF-Quaternion-Transformation um echten Schwerpunkt CG
    //      (null Gimbal-Lock bei 360°-Backflips/Frontflips/90°-Whips, nahtlos ohne Boden<->Luft-Pop!)
    //    - Strassenmotorraeder: bewahrte Reifen-Aufstandspunkt-Kinematik
    let bikeW;
    const airZM = Math.max(0, M.airZ || 0);
    if (isMx && Array.isArray(M.q) && M.q.length === 4) {
      const Hz = typeof vfHzSpieler === 'function' ? vfHzSpieler() : { z: 0 };
      const th = Math.PI - (VF.h || 0) * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
      const cgY = P.cgH || 0.62;
      const worldCgY = (M.groundZInit && Number.isFinite(M.cgZ))
        ? (Hz.z + (M.cgZ - (M.groundZ || 0)) * s)
        : (Hz.z + (cgY + airZM) * s);
      const mxBase = [c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, VF.x, worldCgY, VF.y, 1];
      bikeW = vfKette(
        mxBase,
        vfS(s, s, s),
        vfQToMat4(M.q),
        vfT(0, -cgY, 0)
      );
    } else if (M.airborne || airZM > 0.015) {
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

    // 3. Vorder- & Hinterrad (+ animierte USD-Gabel-Tauchrohre & MX-Hinterradschwinge um swingarmPivot!)
    const fa = rig.frontAxle, ra = rig.rearAxle;
    const sagRefF = isMx ? 0.068 : 0.0;
    const sagRefR = isMx ? 0.072 : 0.0;
    const forkDisp = isMx ? ((M.forkComp || 0) - sagRefF) : (M.forkDive || 0);
    const diveDy = forkDisp * Math.cos(rake), diveDz = -forkDisp * Math.sin(rake);
    const forkLowerW = vfMal(forkSteer, vfT(0, diveDy, diveDz));
    const wheelFW = vfKette(
      forkLowerW,
      vfT(fa[0], fa[1], fa[2]),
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
    // Physische Fahrer-Vertikalposition M.riderRelZ (-0.19..+0.18 m) treibt direkt Hocke, Pre-Load-Pop & Landungs-Knie!
    const relZVis = isMx ? Math.max(-0.18, Math.min(0.18, M.riderRelZ || 0)) : 0;
    const preloadCrouch = isMx ? Math.max(0, Math.min(1, -relZVis / 0.16)) : 0;
    const popExtend = isMx ? Math.max(0, Math.min(1, relZVis / 0.16)) : 0;
    const riderUpVis = isMx ? Math.max(0, M.riderY || 0) : 0;
    const riderDownVis = isMx ? Math.max(0, -(M.riderY || 0)) : 0;
    const lUseVis = Math.min(1, Math.max(0, (Math.abs(M.leanY || 0) - 0.08) / 0.22));
    const rContVis = ((M.leanY || 0) * (M.riderY || 0) >= 0) ? (M.riderY || 0) * (1 - 0.5 * lUseVis) : (M.riderY || 0) * (1 - lUseVis);
    const effLeanYVis = isMx ? Math.max(-1, Math.min(1, (M.leanY || 0) + rContVis)) : (M.leanY || 0);
    // FIX Vorzeichen: +X ist LINKS, -X ist RECHTS, vfRz(+) kippt nach RECHTS!
    // Rechter Stick rechts (+riderX) bewegt & neigt den Fahrer sichtbar nach RECHTS (-X, +vfRz);
    // in Kurven drueckt natuerliches MX-Gegenlehnen (-M.lean*0.42) den Oberkoerper aufrecht ueber die Aussenraste!
    const mxLatGround = isMx ? Math.max(-1, Math.min(1, (M.riderX || 0) * 0.88 - (M.lean || 0) * 0.42)) : 0;
    const mxLatAir = (isMx && M.airborne) ? Math.max(-1, Math.min(1, M.hangOff || 0)) : 0;
    const hShiftX = isMx
      ? (M.airborne ? (-mxLatAir * 0.120) : (-mxLatGround * 0.092))
      : (-M.hangOff * P.riderHangMax);
    const hShiftY = isMx
      ? (-Math.abs(M.airborne ? mxLatAir : mxLatGround) * 0.014 - susAbsorb * 0.45 + relZVis * 0.44)
      : (-Math.abs(M.hangOff) * 0.035);
    const standPoseMx = isMx ? Math.max(0, Math.min(1, M.standPose || 0)) : 0;
    const standRel = isMx ? (standPoseMx - 0.45) : 0;
    const sitBerm = isMx && !M.airborne ? Math.max(0, Math.min(1, (0.55 - standPoseMx) / 0.50)) : 0;
    const standY = isMx ? (standRel * 0.092 + riderUpVis * 0.026) : 0;
    // Kurven-Tank-Slide (bis +0.15 m nach vorn auf die Tankspitze im Sitzen!) vs. Attack-Stand/Whoops ueber dem Heck!
    const cornerTankSlide = sitBerm * 0.15;
    const standZ = isMx ? (-0.044 - standRel * 0.056 + cornerTankSlide - preloadCrouch * 0.040 - Math.max(0, -effLeanYVis) * 0.036 + Math.max(0, effLeanYVis) * 0.042) : 0;
    const pelvP = rig.pelvisPivot, torP = rig.torsoPivot, neckP = rig.neckPivot;
    const hipL = rig.hipL, hipR = rig.hipR;

    const pelvShiftZ = effLeanYVis * 0.038 + standZ;
    const pelvisW = vfKette(
      bikeW,
      vfT(pelvP[0] + hShiftX, pelvP[1] + hShiftY + standY, pelvP[2] + pelvShiftZ),
      vfRz(isMx ? (M.airborne ? (mxLatAir * 0.22) : (mxLatGround * 0.15)) : (M.hangOff * 0.16)),
      vfT(-pelvP[0], -pelvP[1], -pelvP[2])
    );

    const leanBackVis = Math.max(0, -effLeanYVis);
    const leanFwdVis = Math.max(0, effLeanYVis);
    const tuckPitch = isMx
      ? (0.05 + M.tuck * 0.13 + standRel * 0.14 + leanFwdVis * 0.16 - leanBackVis * 0.22 + susAbsorb * 0.95 + preloadCrouch * 0.14 - popExtend * 0.10)
      : (M.tuck * 0.40 - leanBackVis * 0.22 - Math.max(0, -M.ax / 9.81) * 0.06 * (1 - leanFwdVis));
    const torsoShiftY = isMx
      ? (hShiftY + standY * 0.92 - leanFwdVis * 0.022 + leanBackVis * 0.022 - M.tuck * 0.015 - preloadCrouch * 0.016)
      : (hShiftY - M.tuck * 0.052 + leanBackVis * 0.032);
    const torsoShiftZ = isMx
      ? (standZ + leanFwdVis * 0.042 - leanBackVis * 0.056 + M.tuck * 0.018)
      : (M.tuck * 0.042 - leanBackVis * 0.045);
    const torsoRoll = isMx
      ? (M.airborne ? (mxLatAir * 0.34 - (M.whipRoll || 0) * 0.18) : (mxLatGround * 0.26))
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
      // MX: Innenbein nach vorn-aussen Richtung Vorderachse (Leg-Out!), Stiefel bleiben im Stehen fest auf den Fussrasten (geklemmter Y-Versatz!)
      const lOutL = M.legOutL || 0, lOutR = M.legOutR || 0;
      const whipLegBias = M.airborne ? Math.max(-1, Math.min(1, (M.whipRoll || 0) * 0.95 + (M.whipYaw || 0) * 0.52)) : 0;
      const pushL = Math.max(0, whipLegBias) * 0.13;
      const pushR = Math.max(0, -whipLegBias) * 0.13;
      const flareL = Math.max(0, -whipLegBias) * 0.08;
      const flareR = Math.max(0, whipLegBias) * 0.08;
      // Stiefel-Verankerung an den Rasten: vertikaler Bein-Versatz eng geklemmt (-2.4..+2.8 cm statt 15 cm Schweben!)
      const legPegY = Math.max(-0.024, Math.min(0.028, (hShiftY + standY) * 0.24));
      const legStandPitch = -Math.max(-0.08, Math.min(0.16, standRel * 0.18));
      const legZBase = Math.max(-0.04, Math.min(0.08, pelvShiftZ * 0.52));
      legLW = vfKette(
        bikeW,
        vfT(hipL[0] + hShiftX * 0.65 + lOutL * 0.046 + flareL * 0.35, hipL[1] + legPegY + lOutL * 0.035 - pushL * 0.16 + flareL * 0.12, hipL[2] + legZBase + lOutL * 0.11 - pushL * 0.14),
        vfRy(lOutL * 0.18 + flareL * 0.25),
        vfRz(lOutL * 0.16 + pushL * 0.45 + flareL * 0.35),
        vfRx(legStandPitch * (1 - lOutL) - lOutL * 0.72 + pushL * 0.55 - flareL * 0.38),
        vfT(-hipL[0], -hipL[1], -hipL[2])
      );
      legRW = vfKette(
        bikeW,
        vfT(hipR[0] + hShiftX * 0.65 - lOutR * 0.046 - flareR * 0.35, hipR[1] + legPegY + lOutR * 0.035 - pushR * 0.16 + flareR * 0.12, hipR[2] + legZBase + lOutR * 0.11 - pushR * 0.14),
        vfRy(-lOutR * 0.18 - flareR * 0.25),
        vfRz(-lOutR * 0.16 - pushR * 0.45 - flareR * 0.35),
        vfRx(legStandPitch * (1 - lOutR) - lOutR * 0.72 + pushR * 0.55 - flareR * 0.38),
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
      const forkLowerSet = rig.forkLowerParts || [];
      const swSet = rig.swingarmParts || (rig.swingarmPart ? [rig.swingarmPart] : []);
      for (const t of sub.aufbauTeile) {
        const n = t.name;
        if (forkLowerSet.indexOf(n) >= 0) map.set(t, forkLowerW);
        else if (forkSet.indexOf(n) >= 0) map.set(t, forkSteer);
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

    // 1. Helm- / Cockpit-Ansicht & Lenker-/Hauben-Ansicht:
    //    - MX-Bikes: volle 6-DOF-Quaternion-Weltlage (echte 360°-Backflips ohne Horizon-Snap + gabelgekoppelte Hauben-Cam + dynamisches Speed-FOV!)
    //    - Strassen-Bikes: bewaehrte Horizont-stabilisierte Helm-Kamera
    if (id === 'cockpit' || id === 'haube') {
      const P = M.P;
      const isHood = (id === 'haube');
      const isMxCam = !!(P && P.offroad);
      const ckEye = (!isHood && VF.modell && VF.modell.vrCockpit && VF.modell.vrCockpit.meta && Array.isArray(VF.modell.vrCockpit.meta.vr_eye))
        ? VF.modell.vrCockpit.meta.vr_eye : null;
      const eyeY = ckEye ? (ckEye[1] - 0.025) : 1.38;
      const eyeZ = ckEye ? (ckEye[2] - 0.075) : -0.02;
      const leanBackCam = Math.max(0, -(M.leanY || 0));

      if (isMxCam && Array.isArray(M.q) && M.q.length === 4) {
        const Hz = typeof vfHzSpieler === 'function' ? vfHzSpieler() : { z: (M.groundZ || 0) * s };
        const cgY = P.cgH || 0.62;
        const worldCgY = (M.groundZInit && Number.isFinite(M.cgZ))
          ? (Hz.z + (M.cgZ - (M.groundZ || 0)) * s)
          : (Hz.z + (cgY + Math.max(0, M.airZ || 0)) * s);
        const speedKmh = Math.abs(M.vx || 0) * 3.6;
        const dynFov = (isHood ? 72 : 74) + Math.min(10, (speedKmh / 24) + (M.airborne ? 2.5 : 0));

        // Lokaler Punkt relativ zum CG -> durch Bike-Quaternion q in Heading-Frame -> in Weltkoordinaten!
        const toWorldFromBike = (locPt) => {
          const rP = vfQRotVec(M.q, [locPt[0], locPt[1] - cgY, locPt[2]]);
          return [
            VF.x + (lx * rP[0] + fx * rP[2]) * s,
            worldCgY + rP[1] * s,
            VF.y + (lz * rP[0] + fz * rP[2]) * s,
          ];
        };
        const toWorldDirFromBike = (locDir) => {
          const rD = vfQRotVec(M.q, locDir);
          const wx = lx * rD[0] + fx * rD[2], wy = rD[1], wz = lz * rD[0] + fz * rD[2];
          const l = Math.hypot(wx, wy, wz) || 1;
          return [wx / l, wy / l, wz / l];
        };

        if (isHood) {
          // Lenker-Kamera (haube): gekoppelt an Lenkkopf-Einschlag & Gabel-Federweg + dynamisches Speed-FOV!
          const rake = ((P.rakeDeg || 26.2) * Math.PI) / 180;
          const fDisp = (M.forkComp || 0.068) - 0.068;
          const stAng = (M.steerHead || 0) * 0.55;
          const cSt = Math.cos(stAng), sSt = Math.sin(stAng);
          const pLoc = [0, 1.17 + fDisp * Math.cos(rake) * 0.28, 0.34 - fDisp * Math.sin(rake) * 0.28];
          const auge = toWorldFromBike(pLoc);
          const fwdB = [-sSt * 0.996, -0.088, cSt * 0.996];
          const upB  = [0, 0.996, 0.088];
          const wFwd = toWorldDirFromBike(fwdB);
          const wUp  = toWorldDirFromBike(upB);
          const kc = {
            auge,
            ziel: [auge[0] + wFwd[0] * 30, auge[1] + wFwd[1] * 30, auge[2] + wFwd[2] * 30],
            oben: wUp,
            fov: dynFov,
            nah: 0.05,
            starr: true,
          };
          VF.kam = kc.auge;
          return kc;
        }

        // Helm-Kamera (cockpit): volle 360°-Backflip-Quaternion-Orientierung + sanfte Horizont-Stabilisierung bei normaler Fahrt!
        const standCamY = ((M.standPose || 0) - 0.45) * 0.055 + Math.max(-0.08, Math.min(0.08, (M.riderRelZ || 0) * 0.30));
        const baseY = eyeY + standCamY - M.tuck * 0.06 + leanBackCam * 0.04;
        const baseZ = eyeZ + M.tuck * 0.05 - leanBackCam * 0.05;
        const baseX = -(M.riderX || 0) * 0.055;
        const auge = toWorldFromBike([baseX, baseY, baseZ]);

        // Bike-Vorwaerts & Bike-Oben exakt aus 6-DOF-Quaternion q!
        const pWrap = Math.atan2(Math.sin(M.airPitch || 0), Math.cos(M.airPitch || 0));
        // Bei >35° Nickwinkel (z. B. 360°-Backflip / Frontflip) nahtlos auf 100 % echte Quaternion-Orientierung ueberblenden!
        const flipBlend = M.airborne ? Math.max(0, Math.min(1, (Math.abs(pWrap) - 0.55) / 0.55)) : 0;
        const apexYawH = ((M.riderX || 0) * 0.08 + (M.whipYaw || 0) * 0.10) * (1 - flipBlend);
        const lookDownPitch = -0.17 * (1 - flipBlend) - 0.08 * flipBlend;
        const cP = Math.cos(lookDownPitch), sP = Math.sin(lookDownPitch);
        const cY = Math.cos(apexYawH), sY = Math.sin(apexYawH);
        const qFwd = toWorldDirFromBike([-sY * cP, sP, cY * cP]);
        const qUp  = toWorldDirFromBike([0, cP, -sP]);

        // Sanfte Horizont-Stabilisierung auf dem Boden & bei kleinen Spruengen (nahtlos ausgeblendet im 360°-Backflip!)
        const horRoll = Math.max(-0.46, Math.min(0.46, M.lean * 0.42 + (M.whipRoll || 0) * 0.16));
        const horUp = [rx * Math.sin(horRoll), Math.cos(horRoll), rz * Math.sin(horRoll)];
        const mixUp = [
          horUp[0] * (1 - flipBlend) + qUp[0] * flipBlend,
          horUp[1] * (1 - flipBlend) + qUp[1] * flipBlend,
          horUp[2] * (1 - flipBlend) + qUp[2] * flipBlend,
        ];
        const uLen = Math.hypot(mixUp[0], mixUp[1], mixUp[2]) || 1;
        const oben = [mixUp[0] / uLen, mixUp[1] / uLen, mixUp[2] / uLen];

        const kc = {
          auge,
          ziel: [auge[0] + qFwd[0] * 30, auge[1] + qFwd[1] * 30, auge[2] + qFwd[2] * 30],
          oben,
          fov: dynFov,
          nah: 0.05,
          starr: true,
        };
        VF.kam = kc.auge;
        return kc;
      }

      const standCamY = isMxCam ? (((M.standPose || 0) - 0.45) * 0.055) : 0;
      const baseY = isHood ? 1.18 : (eyeY + standCamY - M.tuck * (isMxCam ? 0.06 : 0.14) + leanBackCam * 0.06);
      const baseZ = isHood ? 0.30 : (eyeZ + M.tuck * (isMxCam ? 0.05 : 0.12) - leanBackCam * 0.06);
      const baseX = isHood ? 0.0 : (isMxCam ? (-M.hangOff * 0.055) : (-M.hangOff * P.riderHangMax * 1.25));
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

    // 2. Verfolger-Kameras ('verfolger' / 'nah' / 'naeher') - MX folgt stetiger M.worldZ (NULL Lip-Drop-Snap an FMX-Rampen!)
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
        const D = M.camDyn;
        // Stetige absolute Welt-Hoehe (D.worldSmoothZ) relativ zum Boden (M.groundZ) -> hebt den groundZ-Sprung in 60d-virtuell exakt auf!
        const relWorldS = (M.groundZInit && D && D.worldSmoothInit)
          ? ((D.worldSmoothZ - (M.groundZ || 0)) * s)
          : airS;
        const relTargetS = (M.groundZInit && Number.isFinite(M.worldZ))
          ? ((M.worldZ - (M.groundZ || 0)) * s)
          : airS;
        hinten  = (naeher ? 2.55 : nah ? 3.25 : 3.95) * s + mxCam.distAdd;
        hoehe   = (naeher ? 1.36 : nah ? 1.54 : 1.72) * s + relWorldS + mxCam.hochAdd + mxCam.heaveLag;
        zielH   = (naeher ? 1.00 : nah ? 1.06 : 1.12) * s + relTargetS + mxCam.heaveLag * 0.55 + mxCam.pitchLag * vor * 0.42;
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
      if (isMxCam) {
        // Horizontal sanft nachfuehren, vertikal bereits ueber stetige D.worldSmoothZ geglaettet (kein Lip-Drop-Snap gegen H.z!)
        VF.kamRel = (VF.kam && VF.kamRel)
          ? [VF.kamRel[0] + (sollRel[0] - VF.kamRel[0]) * a, sollRel[1], VF.kamRel[2] + (sollRel[2] - VF.kamRel[2]) * a]
          : sollRel;
      } else {
        VF.kamRel = (VF.kam && VF.kamRel) ? VF.kamRel.map((q, i) => q + (sollRel[i] - q) * a) : sollRel;
      }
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
