  // ============ INFINITE RALLYE (endlos zufaellige Rallye-Etappen, 6 Untergruende, Wetter & DiRT-Handling) ====
  //
  // Features:
  //   1. Prozedurale Endlos-Etappe mit fliessendem Streckenverlauf, Hoehenprofil (Kuppen/Senken), Querneigung & Banketten.
  //   2. 6 Untergruende / Biome mit weichen Uebergaengen (Asphalt, Schotter, Erde, Schnee, Eis, Matsch).
  //   3. Dynamisches Wetter (~20 % Regenwahrscheinlichkeit, Schnee in Winter-Biomen) + nasse Reflexionen & Griffverlust.
  //   4. Beifahrer-Pacenotes (optisch oben mittig, dazu die Stimme des Beifahrers aus 80m-stimmen.js mit Tempo-Vorhalt).
  //   5. Starke, untergrundfarbige Staub-, Schnee-, Matsch- und Gischtwolken aus allen 4 Raedern.
  //   6. DiRT-Rallye-1-AWD-Fahrphysik (42/58 Allradverteilung, Lastwechsel, Kuppen-Entlastung, Handbremse, Federung).
  //   7. Streng gefilterte Rallye-Fahrzeugliste (VF_RALLYE_AUTOS, erweiterbar fuer kuenftige glTF/GLB-Rallyeautos).

  // 18 importierte Rallye-Fahrzeuge (ausschliesslich in Infinite Rallye waehlbar) + 2 Speed-Dreams-Rallyeautos.
  const VF_RALLYE_NUR_AUTOS = [
    { v: 'rally_quattro',    name: 'Vektor S1 Sport 4x4 (1985, supercarmodels)' },
    { v: 'rally_s4',         name: 'Torino Delta S4 (1986, supercarmodels)' },
    { v: 'rally_rs200',      name: 'FMC RS200 (1986, supercarmodels)' },
    { v: 'rally_205t16',     name: 'Valois 205 Turbo 16 (1985, supercarmodels)' },
    { v: 'rally_delta',      name: 'Torino Delta HF 4x4 (1992, supercarmodels)' },
    { v: 'rally_impreza',    name: 'Hokuto 555 WRC (1998, supercarmodels)' },
    { v: 'rally_evo6',       name: 'Shogun Evo VI (1999, supercarmodels)' },
    { v: 'rally_celica',     name: 'Takeda GT-Four (1993, supercarmodels)' },
    { v: 'rally_cosworth',   name: 'FMC Rallye RS 4x4 (1993, supercarmodels)' },
    { v: 'rally_stratos',    name: 'Torino Stratos HF (1976, supercarmodels)' },
    { v: 'rally_escort1800', name: 'FMC Mk2 RS1800 (1979, supercarmodels)' },
    { v: 'rally_fiat131',    name: 'Piemonte 131 Rally (1978, supercarmodels)' },
    { v: 'rally_e30',        name: 'Bavaria E30 Rally (1988, supercarmodels)' },
    { v: 'rally_porsche911', name: 'Boxer 911 SC RS Rally (1984, supercarmodels)' },
    { v: 'rally_r5turbo',    name: 'Garonne R5 Turbo (1982, supercarmodels)' },
    { v: 'rally_alpine',     name: 'Garonne A110 1600S (1973, supercarmodels)' },
    { v: 'rally_fulvia',     name: 'Torino Fulvia HF (1972, supercarmodels)' },
    { v: 'rally_mini',       name: 'Albion 1275 S (1965, supercarmodels)' },
    // PR Gnen54 (25.12.2026): Baja, siehe img/autos/baja/LIZENZ.txt
    { v: 'baja',             name: 'Hansa Baja (Gnen54, WIP)' },
  ];
  const VF_RALLYE_MODELL_PFADE = {};
  VF_RALLYE_NUR_AUTOS.forEach((a) => { VF_RALLYE_MODELL_PFADE[a.v] = 'img/autos/' + a.v + '/'; });
  const VF_RALLYE_MOTOR = {
    rally_quattro: 'capri_zakspeed', rally_s4: 'capri_zakspeed',
    rally_rs200: 'capri_zakspeed', rally_205t16: 'capri_zakspeed', rally_delta: 'capri_zakspeed',
    rally_impreza: 'boxster986', rally_evo6: 'capri_zakspeed', rally_celica: 'capri_zakspeed',
    rally_cosworth: 'capri_zakspeed', rally_stratos: 'f296gt3', rally_escort1800: 'sd_spirit',
    rally_fiat131: 'sd_spirit', rally_e30: 'sd_spirit', rally_porsche911: 'p992gt3r',
    rally_r5turbo: 'capri_zakspeed', rally_alpine: 'fusca1500', rally_fulvia: 'fusca1500',
    rally_mini: 'fusca1500', baja: 'fusca1500',
  };
  const VF_RALLYE_AUTOS = VF_RALLYE_NUR_AUTOS.map((a) => a.v).concat(['mx450f', 'mx450sx', 'mx125_2t', 'fmccentre04', 'saxxon']);
  const VF_RALLYE_AUTO_STORE = 'omegasim-vf-rallye-auto';
  const VF_RALLYE_REKORD_STORE = 'omegasim-vf-rallye-rekord';
  const VF_RALLYE_MASSSTAB = 1.845;   // 1:1 Welt-Einheiten je Meter wie Hockenheim/Zolder/Nordschleife
  const VF_RALLYE_DS = 5.0;           // Bahneinheiten je Stuetzpunkt (~2,71 m)
  const VF_RALLYE_CHUNK_N = 32;       // Stuetzpunkte je Chunk (~86,7 m)
  const VF_RALLYE_CHUNKS_VOR = 6;     // Chunks voraus (~520 m Sichtweite)
  const VF_RALLYE_CHUNKS_HINTEN = 2;  // Chunks hinter dem Auto (~173 m fuer Verfolger/Spiegel)
  const VF_RALLYE_PLANKE_Q = 1.30;    // Strassenseite der Leitplanke (Pfosten bei halb+1.45, W-Profil 0.15 zur Bahn)

  // v2.0.15: mu/wetMu = Haftung der Reibkurve (B, C, E), grabY/grabX = Kraft aus dem Eingraben ins lose Material (waechst mit dem
  // Rutschwinkel weiter), well = lange Bodenwellen im Streckenprofil (m), rauW/rauB = kurze Wellen und Waschbrett (m),
  // rauS/rauH = Steine (Anteil je Feld, Hoehe m), rauL = Schlagloecher (Anteil je Feld).
  const VF_RALLYE_SURFACES = [
    {
      id: 'asphalt', name: 'Asphalt',
      mu: 1.18, wetMu: 0.78, drag: 0.014, B: 10.8, C: 1.65, E: -0.42, relax: 0.20, plough: 0.00, wedge: 0.00, muLong: 1.00, selfAlign: 1.24, bumpAmp: 0.30, looseSlipX: 1.00, rutPull: 0.00,
      grabY: 0.00, grabX: 0.00, well: 0.006, rauW: 0.006, rauB: 0.000, rauS: 0.00, rauH: 0.000, rauL: 0.012,
      roadCol: [0.17, 0.18, 0.20], rutCol: [0.12, 0.13, 0.15], edgeCol: [0.85, 0.85, 0.82],
      vergeCol: [0.22, 0.33, 0.16], hillCol: [0.20, 0.30, 0.16], fogCol: [0.66, 0.78, 0.90],
      treeTint: [0.76, 0.90, 0.68], glanz: 0.24, wetGlanz: 0.70, grain: 0.18,
      dustCol: [0.66, 0.60, 0.50], dustWetCol: [0.72, 0.76, 0.82], dustRate: 0,   // Staub nur vom Randstreifen (vfRallyeStaubSchritt)
      snowBank: 0, hasGuardrail: 1, hasSnowPoles: 0, treeDens: 0.70, rockDens: 0.45, hillScale: 1.0,
    },
    {
      id: 'schotter', name: 'Schotter',
      mu: 0.56, wetMu: 0.46, drag: 0.030, B: 9.4, C: 1.36, E: 0.04, relax: 0.36, plough: 0.38, wedge: 0.25, muLong: 1.02, selfAlign: 0.92, bumpAmp: 1.20, looseSlipX: 1.18, rutPull: 0.14,
      grabY: 0.42, grabX: 0.24, well: 0.020, rauW: 0.017, rauB: 0.007, rauS: 0.05, rauH: 0.035, rauL: 0.020,
      roadCol: [0.56, 0.49, 0.38], rutCol: [0.43, 0.37, 0.28], edgeCol: [0.49, 0.43, 0.33],
      vergeCol: [0.32, 0.37, 0.20], hillCol: [0.26, 0.34, 0.18], fogCol: [0.74, 0.78, 0.81],
      treeTint: [0.80, 0.90, 0.66], glanz: 0.06, wetGlanz: 0.26, grain: 0.46,
      dustCol: [0.77, 0.745, 0.70], dustWetCol: [0.45, 0.41, 0.35], dustRate: 2.35,
      snowBank: 0, hasGuardrail: 0.20, hasSnowPoles: 0, treeDens: 0.95, rockDens: 0.75, hillScale: 0.95,
    },
    {
      id: 'erde', name: 'Erde',
      mu: 0.47, wetMu: 0.33, drag: 0.038, B: 8.6, C: 1.36, E: 0.06, relax: 0.42, plough: 0.48, wedge: 0.34, muLong: 1.08, selfAlign: 0.84, bumpAmp: 1.35, looseSlipX: 1.22, rutPull: 0.20,
      grabY: 0.39, grabX: 0.20, well: 0.024, rauW: 0.020, rauB: 0.008, rauS: 0.03, rauH: 0.030, rauL: 0.040,
      roadCol: [0.44, 0.30, 0.19], rutCol: [0.34, 0.22, 0.13], edgeCol: [0.39, 0.27, 0.17],
      vergeCol: [0.26, 0.34, 0.15], hillCol: [0.22, 0.29, 0.14], fogCol: [0.73, 0.74, 0.74],
      treeTint: [0.72, 0.84, 0.58], glanz: 0.05, wetGlanz: 0.34, grain: 0.42,
      dustCol: [0.66, 0.54, 0.42], dustWetCol: [0.35, 0.26, 0.18], dustRate: 2.50,
      snowBank: 0, hasGuardrail: 0.10, hasSnowPoles: 0, treeDens: 1.0, rockDens: 0.60, hillScale: 0.85,
    },
    {
      id: 'schnee', name: 'Schnee',
      mu: 0.34, wetMu: 0.28, drag: 0.045, B: 7.9, C: 1.36, E: 0.08, relax: 0.46, plough: 0.62, wedge: 0.34, muLong: 1.06, selfAlign: 0.60, bumpAmp: 0.75, looseSlipX: 1.26, rutPull: 0.24,
      grabY: 0.27, grabX: 0.17, well: 0.014, rauW: 0.014, rauB: 0.004, rauS: 0.00, rauH: 0.000, rauL: 0.010,
      roadCol: [0.85, 0.89, 0.94], rutCol: [0.68, 0.74, 0.82], edgeCol: [0.92, 0.95, 0.99],
      vergeCol: [0.88, 0.92, 0.97], hillCol: [0.80, 0.86, 0.93], fogCol: [0.80, 0.85, 0.92],
      treeTint: [0.68, 0.78, 0.88], glanz: 0.18, wetGlanz: 0.30, grain: 0.26,
      dustCol: [0.94, 0.97, 1.00], dustWetCol: [0.84, 0.89, 0.95], dustRate: 2.35,
      snowBank: 1.0, hasGuardrail: 0.15, hasSnowPoles: 1.0, treeDens: 0.85, rockDens: 0.50, hillScale: 1.25,
    },
    {
      id: 'eis', name: 'Eis',
      mu: 0.33, wetMu: 0.26, drag: 0.016, B: 8.6, C: 1.48, E: -0.14, relax: 0.40, plough: 0.08, wedge: 0.06, muLong: 1.02, selfAlign: 0.44, bumpAmp: 0.40, looseSlipX: 1.06, rutPull: 0.04,
      grabY: 0.14, grabX: 0.09, well: 0.008, rauW: 0.008, rauB: 0.003, rauS: 0.00, rauH: 0.000, rauL: 0.000,
      roadCol: [0.68, 0.79, 0.88], rutCol: [0.56, 0.69, 0.80], edgeCol: [0.84, 0.91, 0.97],
      vergeCol: [0.85, 0.90, 0.96], hillCol: [0.74, 0.82, 0.90], fogCol: [0.78, 0.84, 0.92],
      treeTint: [0.66, 0.76, 0.88], glanz: 0.58, wetGlanz: 0.82, grain: 0.14,
      dustCol: [0.86, 0.93, 0.99], dustWetCol: [0.78, 0.86, 0.94], dustRate: 1.15,
      snowBank: 0.90, hasGuardrail: 0.20, hasSnowPoles: 1.0, treeDens: 0.65, rockDens: 0.75, hillScale: 1.35,
    },
    {
      id: 'matsch', name: 'Matsch',
      mu: 0.36, wetMu: 0.26, drag: 0.080, B: 7.4, C: 1.35, E: 0.08, relax: 0.50, plough: 0.86, wedge: 0.36, muLong: 1.05, selfAlign: 0.50, bumpAmp: 1.65, looseSlipX: 1.28, rutPull: 0.32,
      grabY: 0.35, grabX: 0.20, well: 0.026, rauW: 0.026, rauB: 0.000, rauS: 0.02, rauH: 0.030, rauL: 0.050,
      roadCol: [0.24, 0.18, 0.12], rutCol: [0.16, 0.11, 0.07], edgeCol: [0.27, 0.22, 0.14],
      vergeCol: [0.20, 0.25, 0.12], hillCol: [0.18, 0.23, 0.12], fogCol: [0.62, 0.66, 0.68],
      treeTint: [0.58, 0.70, 0.46], glanz: 0.42, wetGlanz: 0.72, grain: 0.36,
      dustCol: [0.30, 0.22, 0.14], dustWetCol: [0.22, 0.16, 0.10], dustRate: 1.95,
      snowBank: 0, hasGuardrail: 0.05, hasSnowPoles: 0, treeDens: 0.90, rockDens: 0.65, hillScale: 0.80,
    },
  ];

  // RBR (NGP6/RSF) Fahrzeugklassen: eigene Getriebe, Schaltzeiten, Drehmomentkurven, Sperren & Fahrwerke.
  var VF_RALLYE_CLASSES = {
    rally1: {
      gears: [3.08, 2.26, 1.66, 1.25, 0.94],
      redline: 8500, limiterRpm: 8380, idleRpm: 1750, maxDownshiftRpm: 8250,
      rpmPeakT: 5200, rpmPeakP: 7200, torqueMult: 1.26, launchRpm: 4800,
      shiftUp: 0.045, shiftDown: 0.050, shiftCutFrac: 0.72, blipStrength: 0.88,
      induction: 'hybridAls', eBoostKw: 65,
      lsdCPow: 0.78, lsdCCoast: 0.26, lsdVPow: 0.48, lsdVCoast: 0.16, lsdHPow: 0.56, lsdHCoast: 0.22,
      diffPreload: 1.0, activeCenter: true,
      wH: 10.2, zH: 0.66, hubE: 0.125, hubA: 0.120, stabi: 0.22, antiDive: 0.22, antiSquat: 0.24,
      steerSpeed: 0.90,
    },
    groupB: {
      gears: [3.06, 2.18, 1.58, 1.19, 0.91],
      redline: 8400, limiterRpm: 8260, idleRpm: 1600, maxDownshiftRpm: 8100,
      rpmPeakT: 5700, rpmPeakP: 7400, torqueMult: 1.22, launchRpm: 5400,
      shiftUp: 0.120, shiftDown: 0.130, shiftCutFrac: 0.65, blipStrength: 0.66,
      induction: 'turboLag', eBoostKw: 0,
      lsdCPow: 0.85, lsdCCoast: 0.44, lsdVPow: 0.42, lsdVCoast: 0.24, lsdHPow: 0.68, lsdHCoast: 0.34,
      diffPreload: 1.25, activeCenter: false,
      wH: 13.0, zH: 0.48, hubE: 0.110, hubA: 0.105, stabi: 0.20, antiDive: 0.30, antiSquat: 0.28,
      steerSpeed: 0.96,
    },
    groupA: {
      gears: [3.12, 2.26, 1.70, 1.31, 1.04, 0.84],
      redline: 7700, limiterRpm: 7560, idleRpm: 1450, maxDownshiftRpm: 7420,
      rpmPeakT: 4600, rpmPeakP: 6400, torqueMult: 1.30, launchRpm: 4500,
      shiftUp: 0.084, shiftDown: 0.092, shiftCutFrac: 0.68, blipStrength: 0.74,
      induction: 'turboMod', eBoostKw: 0,
      lsdCPow: 0.64, lsdCCoast: 0.22, lsdVPow: 0.38, lsdVCoast: 0.14, lsdHPow: 0.52, lsdHCoast: 0.20,
      diffPreload: 0.95, activeCenter: false,
      wH: 11.6, zH: 0.55, hubE: 0.115, hubA: 0.110, stabi: 0.26, antiDive: 0.26, antiSquat: 0.25,
      steerSpeed: 1.00,
    },
    histRwd: {
      gears: [3.14, 2.22, 1.62, 1.22, 0.93],
      redline: 8200, limiterRpm: 8060, idleRpm: 1300, maxDownshiftRpm: 7900,
      rpmPeakT: 5800, rpmPeakP: 7300, torqueMult: 1.15, launchRpm: 4600,
      shiftUp: 0.152, shiftDown: 0.162, shiftCutFrac: 0.56, blipStrength: 0.58,
      induction: 'na', eBoostKw: 0,
      lsdCPow: 0.00, lsdCCoast: 0.00, lsdVPow: 0.00, lsdVCoast: 0.00, lsdHPow: 0.68, lsdHCoast: 0.26,
      diffPreload: 0.85, activeCenter: false,
      wH: 11.0, zH: 0.48, hubE: 0.105, hubA: 0.105, stabi: 0.20, antiDive: 0.18, antiSquat: 0.20,
      steerSpeed: 1.04,
    },
    histFwd: {
      gears: [3.20, 2.24, 1.62, 1.22, 0.94],
      redline: 8000, limiterRpm: 7860, idleRpm: 1300, maxDownshiftRpm: 7700,
      rpmPeakT: 5600, rpmPeakP: 7100, torqueMult: 1.14, launchRpm: 4700,
      shiftUp: 0.160, shiftDown: 0.168, shiftCutFrac: 0.54, blipStrength: 0.54,
      induction: 'na', eBoostKw: 0,
      lsdCPow: 0.00, lsdCCoast: 0.00, lsdVPow: 0.64, lsdVCoast: 0.11, lsdHPow: 0.00, lsdHCoast: 0.00,
      diffPreload: 0.72, activeCenter: false,
      wH: 13.4, zH: 0.48, hubE: 0.088, hubA: 0.085, stabi: 0.22, antiDive: 0.16, antiSquat: 0.17,
      steerSpeed: 0.92,
    },
  };

  // Spezifische 4-Rad-Rallye-Abstimmungen fuer alle 20 Rallye-Fahrzeuge (eigene Getriebe/Fahrwerke/Diffs).
  const VF_RALLYE_CAR_SPECS = {
    rally_quattro:    { cls: 'groupB',  drive: 'awd', m: 1090, Iz: 1740, a: 1.04, b: 1.26, h: 0.50, tw: 1.66, power: 365000, fMax: 14000, splitV: 0.41, rollV: 0.58, rearGrip: 1.00, lsdC: 0.74, lsdV: 0.38, lsdH: 0.56, turbo: 0.52, aero: 0.28, lenkGrad: 32, topSpeedMs: 58, bremsG: 1.24, bremsVorn: 0.64, gears: [3.08, 2.18, 1.58, 1.18, 0.90], redline: 8200, limiterRpm: 8060, maxDownshiftRpm: 7920, rpmPeakT: 5600, rpmPeakP: 7200, shiftUp: 0.125, shiftDown: 0.135, induction: 'turboLag' },
    rally_s4:         { cls: 'groupB',  drive: 'awd', m: 960,  Iz: 1520, a: 1.26, b: 1.18, h: 0.48, tw: 1.74, power: 370000, fMax: 13800, splitV: 0.35, rollV: 0.53, rearGrip: 1.03, lsdC: 0.66, lsdV: 0.34, lsdH: 0.60, turbo: 0.46, aero: 0.28, lenkGrad: 33, topSpeedMs: 59, bremsG: 1.26, bremsVorn: 0.60, gears: [2.96, 2.12, 1.56, 1.19, 0.92], redline: 8500, limiterRpm: 8360, maxDownshiftRpm: 8200, rpmPeakT: 5000, rpmPeakP: 7600, shiftUp: 0.115, shiftDown: 0.125, induction: 'twincharger', launchRpm: 4900 },
    rally_rs200:      { cls: 'groupB',  drive: 'awd', m: 1050, Iz: 1620, a: 1.32, b: 1.21, h: 0.47, tw: 1.68, power: 345000, fMax: 13400, splitV: 0.37, rollV: 0.53, rearGrip: 1.03, lsdC: 0.68, lsdV: 0.34, lsdH: 0.58, turbo: 0.48, aero: 0.25, lenkGrad: 33, topSpeedMs: 57, bremsG: 1.26, bremsVorn: 0.60, gears: [3.04, 2.16, 1.58, 1.19, 0.91], redline: 8400, limiterRpm: 8260, maxDownshiftRpm: 8100, shiftUp: 0.120, shiftDown: 0.130, induction: 'turboLag' },
    rally_205t16:     { cls: 'groupB',  drive: 'awd', m: 940,  Iz: 1480, a: 1.30, b: 1.24, h: 0.47, tw: 1.68, power: 350000, fMax: 13400, splitV: 0.36, rollV: 0.53, rearGrip: 1.03, lsdC: 0.66, lsdV: 0.34, lsdH: 0.60, turbo: 0.50, aero: 0.27, lenkGrad: 34, topSpeedMs: 57, bremsG: 1.26, bremsVorn: 0.60, gears: [3.10, 2.20, 1.60, 1.20, 0.92], redline: 8300, limiterRpm: 8160, maxDownshiftRpm: 8000, shiftUp: 0.118, shiftDown: 0.128, induction: 'turboLag' },
    rally_delta:      { cls: 'groupA',  drive: 'awd', m: 1120, Iz: 1780, a: 1.18, b: 1.30, h: 0.49, tw: 1.64, power: 255000, fMax: 11800, splitV: 0.42, rollV: 0.55, rearGrip: 1.01, lsdC: 0.60, lsdV: 0.36, lsdH: 0.48, turbo: 0.28, aero: 0.17, lenkGrad: 32, topSpeedMs: 55, bremsG: 1.26, bremsVorn: 0.63, redline: 7600, limiterRpm: 7460, maxDownshiftRpm: 7340, shiftUp: 0.088, shiftDown: 0.096 },
    rally_impreza:    { cls: 'groupA',  drive: 'awd', m: 1230, Iz: 1940, a: 1.20, b: 1.32, h: 0.49, tw: 1.66, power: 254000, fMax: 12000, splitV: 0.41, rollV: 0.54, rearGrip: 1.01, lsdC: 0.64, lsdV: 0.38, lsdH: 0.52, turbo: 0.28, aero: 0.23, lenkGrad: 32, topSpeedMs: 56, bremsG: 1.28, bremsVorn: 0.63, redline: 7800, limiterRpm: 7660, maxDownshiftRpm: 7520, shiftUp: 0.076, shiftDown: 0.084 },
    rally_evo6:       { cls: 'groupA',  drive: 'awd', m: 1230, Iz: 1940, a: 1.19, b: 1.32, h: 0.50, tw: 1.66, power: 260000, fMax: 12100, splitV: 0.43, rollV: 0.54, rearGrip: 1.01, lsdC: 0.66, lsdV: 0.40, lsdH: 0.54, turbo: 0.28, aero: 0.23, lenkGrad: 32, topSpeedMs: 56, bremsG: 1.28, bremsVorn: 0.63, redline: 7800, limiterRpm: 7660, maxDownshiftRpm: 7520, shiftUp: 0.075, shiftDown: 0.082 },
    rally_celica:     { cls: 'groupA',  drive: 'awd', m: 1200, Iz: 1920, a: 1.20, b: 1.33, h: 0.50, tw: 1.66, power: 252000, fMax: 11800, splitV: 0.42, rollV: 0.55, rearGrip: 1.01, lsdC: 0.58, lsdV: 0.34, lsdH: 0.48, turbo: 0.26, aero: 0.19, lenkGrad: 31, topSpeedMs: 55, bremsG: 1.26, bremsVorn: 0.63, redline: 7600, limiterRpm: 7460, maxDownshiftRpm: 7340, shiftUp: 0.088, shiftDown: 0.096 },
    rally_cosworth:   { cls: 'groupA',  drive: 'awd', m: 1230, Iz: 1950, a: 1.21, b: 1.34, h: 0.50, tw: 1.66, power: 254000, fMax: 11900, splitV: 0.38, rollV: 0.54, rearGrip: 1.01, lsdC: 0.58, lsdV: 0.34, lsdH: 0.50, turbo: 0.30, aero: 0.25, lenkGrad: 32, topSpeedMs: 55, bremsG: 1.26, bremsVorn: 0.62, redline: 7700, limiterRpm: 7560, maxDownshiftRpm: 7420, shiftUp: 0.086, shiftDown: 0.094 },
    rally_stratos:    { cls: 'histRwd', layout: 'mr', drive: 'rwd', m: 980,  Iz: 1240, a: 1.22, b: 0.96, h: 0.45, tw: 1.62, power: 220000, fMax: 10400, splitV: 0.00, rollV: 0.51, rearGrip: 1.01, lsdC: 0.00, lsdV: 0.00, lsdH: 0.60, lsdHPow: 0.66, lsdHCoast: 0.24, turbo: 0.00, aero: 0.10, lenkGrad: 34, topSpeedMs: 53, bremsG: 1.20, bremsVorn: 0.59, gears: [3.02, 2.14, 1.56, 1.18, 0.90], redline: 8200, limiterRpm: 8060, maxDownshiftRpm: 7900, shiftUp: 0.150, shiftDown: 0.160 },
    rally_escort1800: { cls: 'histRwd', layout: 'fr', drive: 'rwd', m: 940,  Iz: 1620, a: 1.16, b: 1.24, h: 0.48, tw: 1.58, power: 198000, fMax: 9800,  splitV: 0.00, rollV: 0.56, rearGrip: 1.03, lsdC: 0.00, lsdV: 0.00, lsdH: 0.60, lsdHPow: 0.68, lsdHCoast: 0.22, turbo: 0.00, aero: 0.06, lenkGrad: 35, topSpeedMs: 51, bremsG: 1.18, bremsVorn: 0.62, gears: [3.15, 2.24, 1.64, 1.24, 0.95], redline: 8400, limiterRpm: 8260, maxDownshiftRpm: 8100, rpmPeakT: 6100, rpmPeakP: 7600, shiftUp: 0.145, shiftDown: 0.155 },
    rally_fiat131:    { cls: 'histRwd', layout: 'fr', drive: 'rwd', m: 980,  Iz: 1660, a: 1.18, b: 1.31, h: 0.48, tw: 1.60, power: 185000, fMax: 9400,  splitV: 0.00, rollV: 0.56, rearGrip: 1.03, lsdC: 0.00, lsdV: 0.00, lsdH: 0.58, lsdHPow: 0.64, lsdHCoast: 0.22, turbo: 0.00, aero: 0.06, lenkGrad: 34, topSpeedMs: 50, bremsG: 1.18, bremsVorn: 0.62, gears: [3.12, 2.20, 1.62, 1.23, 0.94], redline: 8000, limiterRpm: 7860, maxDownshiftRpm: 7700, rpmPeakT: 5600, rpmPeakP: 7100, shiftUp: 0.155, shiftDown: 0.165 },
    rally_e30:        { cls: 'histRwd', layout: 'fr', drive: 'rwd', m: 1060, Iz: 1820, a: 1.24, b: 1.32, h: 0.47, tw: 1.60, power: 230000, fMax: 10400, splitV: 0.00, rollV: 0.57, rearGrip: 1.04, lsdC: 0.00, lsdV: 0.00, lsdH: 0.62, lsdHPow: 0.70, lsdHCoast: 0.24, turbo: 0.00, aero: 0.12, lenkGrad: 34, topSpeedMs: 54, bremsG: 1.24, bremsVorn: 0.62, gears: [3.22, 2.28, 1.68, 1.26, 0.96], redline: 8600, limiterRpm: 8460, maxDownshiftRpm: 8300, rpmPeakT: 6400, rpmPeakP: 7900, shiftUp: 0.140, shiftDown: 0.150, wH: 12.2, zH: 0.52 },
    rally_porsche911: { cls: 'histRwd', layout: 'rr', drive: 'rwd', m: 980,  Iz: 1480, a: 1.34, b: 0.93, h: 0.45, tw: 1.62, power: 225000, fMax: 10600, splitV: 0.00, rollV: 0.48, rearGrip: 0.99, lsdC: 0.00, lsdV: 0.00, lsdH: 0.64, lsdHPow: 0.72, lsdHCoast: 0.28, turbo: 0.00, aero: 0.14, lenkGrad: 34, topSpeedMs: 53, bremsG: 1.24, bremsVorn: 0.58, gears: [3.10, 2.16, 1.56, 1.17, 0.89], redline: 8000, limiterRpm: 7860, maxDownshiftRpm: 7700, rpmPeakT: 5700, rpmPeakP: 7200, shiftUp: 0.155, shiftDown: 0.165 },
    rally_r5turbo:    { cls: 'histRwd', layout: 'mr', drive: 'rwd', m: 970,  Iz: 1380, a: 1.30, b: 1.13, h: 0.49, tw: 1.66, power: 222000, fMax: 10200, splitV: 0.00, rollV: 0.50, rearGrip: 1.01, lsdC: 0.00, lsdV: 0.00, lsdH: 0.60, lsdHPow: 0.68, lsdHCoast: 0.26, turbo: 0.42, aero: 0.10, lenkGrad: 35, topSpeedMs: 52, bremsG: 1.20, bremsVorn: 0.60, gears: [3.08, 2.18, 1.58, 1.19, 0.91], redline: 7800, limiterRpm: 7660, maxDownshiftRpm: 7500, rpmPeakT: 5000, rpmPeakP: 6800, shiftUp: 0.150, shiftDown: 0.160, induction: 'turboLag' },
    rally_alpine:     { cls: 'histRwd', layout: 'rr', drive: 'rwd', m: 710,  Iz: 960,  a: 1.24, b: 0.94, h: 0.43, tw: 1.48, power: 138000, fMax: 8000,  splitV: 0.00, rollV: 0.48, rearGrip: 1.00, lsdC: 0.00, lsdV: 0.00, lsdH: 0.56, lsdHPow: 0.64, lsdHCoast: 0.28, turbo: 0.00, aero: 0.05, lenkGrad: 35, topSpeedMs: 47, bremsG: 1.16, bremsVorn: 0.59, gears: [3.18, 2.22, 1.60, 1.20, 0.92], redline: 7800, limiterRpm: 7660, maxDownshiftRpm: 7500, rpmPeakT: 5400, rpmPeakP: 6900, shiftUp: 0.165, shiftDown: 0.175, wH: 12.0, zH: 0.46 },
    rally_fulvia:     { cls: 'histFwd', drive: 'fwd', m: 825,  Iz: 1140, a: 0.94, b: 1.39, h: 0.46, tw: 1.46, power: 120000, fMax: 7400,  splitV: 1.00, rollV: 0.54, rearGrip: 1.04, lsdC: 0.00, lsdV: 0.56, lsdVPow: 0.64, lsdVCoast: 0.11, lsdH: 0.00, turbo: 0.00, aero: 0.04, lenkGrad: 33, topSpeedMs: 45, bremsG: 1.15, bremsVorn: 0.66, gears: [3.20, 2.24, 1.62, 1.22, 0.94], redline: 8000, limiterRpm: 7860, maxDownshiftRpm: 7700, shiftUp: 0.160, shiftDown: 0.168, wH: 13.0, zH: 0.49 },
    rally_mini:       { cls: 'histFwd', drive: 'fwd', m: 680,  Iz: 790,  a: 0.82, b: 1.22, h: 0.43, tw: 1.38, power: 100000, fMax: 6600,  splitV: 1.00, rollV: 0.55, rearGrip: 1.04, lsdC: 0.00, lsdV: 0.60, lsdVPow: 0.68, lsdVCoast: 0.10, lsdH: 0.00, turbo: 0.00, aero: 0.04, lenkGrad: 35, topSpeedMs: 43, bremsG: 1.15, bremsVorn: 0.67, gears: [3.08, 2.04, 1.38, 0.98], redline: 7800, limiterRpm: 7660, maxDownshiftRpm: 7500, rpmPeakT: 5400, rpmPeakP: 6900, shiftUp: 0.180, shiftDown: 0.185, wH: 14.4, zH: 0.50 },
    // Baja-Kaefer: 2,3-l-Boxer im Heck, 280 PS, 850 kg (geschaetzt), langer Federweg
    baja:             { cls: 'histRwd', layout: 'rr', drive: 'rwd', m: 850,  Iz: 1150, a: 1.56, b: 0.96, h: 0.50, tw: 1.51, power: 206000, fMax: 9900,  splitV: 0.00, rollV: 0.45, rearGrip: 0.96, lsdC: 0.00, lsdV: 0.00, lsdH: 0.56, lsdHPow: 0.64, lsdHCoast: 0.26, turbo: 0.00, aero: 0.03, lenkGrad: 40, topSpeedMs: 50, bremsG: 1.14, bremsVorn: 0.58, gears: [3.55, 2.50, 1.82, 1.36, 1.00], redline: 7000, limiterRpm: 6860, maxDownshiftRpm: 6700, rpmPeakT: 4400, rpmPeakP: 6100, launchRpm: 3900, shiftUp: 0.165, shiftDown: 0.175, wH: 10.0, zH: 0.46 },
    fmccentre04:      { cls: 'groupA',  drive: 'awd', m: 1230, Iz: 1960, a: 1.24, b: 1.38, h: 0.52, tw: 1.66, power: 248000, fMax: 11800, splitV: 0.42, rollV: 0.54, rearGrip: 1.01, lsdC: 0.58, lsdV: 0.34, lsdH: 0.48, turbo: 0.24, aero: 0.20, lenkGrad: 31, topSpeedMs: 55, bremsG: 1.26, bremsVorn: 0.63, redline: 7600, limiterRpm: 7460, maxDownshiftRpm: 7340, shiftUp: 0.085, shiftDown: 0.092 },
    saxxon:           { cls: 'groupA',  drive: 'awd', m: 1080, Iz: 1680, a: 1.15, b: 1.32, h: 0.50, tw: 1.60, power: 218000, fMax: 10700, splitV: 0.44, rollV: 0.54, rearGrip: 1.01, lsdC: 0.58, lsdV: 0.34, lsdH: 0.46, turbo: 0.22, aero: 0.16, lenkGrad: 33, topSpeedMs: 52, bremsG: 1.22, bremsVorn: 0.64, redline: 7600, limiterRpm: 7460, maxDownshiftRpm: 7340, shiftUp: 0.085, shiftDown: 0.092 },
    default:          { cls: 'groupA',  drive: 'awd', m: 1200, Iz: 1880, a: 1.20, b: 1.36, h: 0.51, tw: 1.64, power: 238000, fMax: 11300, splitV: 0.42, rollV: 0.54, rearGrip: 1.01, lsdC: 0.58, lsdV: 0.34, lsdH: 0.48, turbo: 0.24, aero: 0.18, lenkGrad: 32, topSpeedMs: 54, bremsG: 1.24, bremsVorn: 0.63, redline: 7600, limiterRpm: 7460, maxDownshiftRpm: 7340, shiftUp: 0.085, shiftDown: 0.092 },
  };
  // v2.0.15: Federweg nach oben in m (vorn, hinten), wo der Radlauf des Modells weniger Platz laesst als die Klasse vorsieht: das Rad
  // taucht beim Einfedern in den Kotfluegel, es kommt nicht aussen durch das Blech.
  const VF_RALLYE_HUB = {
    rally_alpine: [0.105, 0.080], rally_escort1800: [0.105, 0.080], rally_porsche911: [0.095, 0.080], rally_evo6: [0.095, 0.082], rally_celica: [0.095, 0.110],
    rally_e30: [0.105, 0.095], rally_quattro: [0.110, 0.095], rally_r5turbo: [0.095, 0.105], rally_s4: [0.095, 0.095], rally_stratos: [0.105, 0.095],
  };
  Object.keys(VF_RALLYE_CAR_SPECS).forEach((id) => {
    const sp = VF_RALLYE_CAR_SPECS[id];
    if (VF_RALLYE_HUB[id]) { sp.hubEV = VF_RALLYE_HUB[id][0]; sp.hubEH = VF_RALLYE_HUB[id][1]; }
    const base = VF_RALLYE_CLASSES[sp.cls || 'groupA'] || VF_RALLYE_CLASSES.groupA;
    Object.keys(base).forEach((k) => {
      if (sp[k] === undefined) sp[k] = Array.isArray(base[k]) ? base[k].slice() : base[k];
    });
  });
  const VF_RALLYE_GAENGE = [
    { ratio: 3.10 }, { ratio: 2.24 }, { ratio: 1.68 }, { ratio: 1.30 }, { ratio: 1.04 }, { ratio: 0.84 },
  ];
  const VF_RALLYE_REDLINE = 7600;

  const VF_RALLYE_STRECKE = 'rallye';

  function vfIstRallyeModus() {
    if (typeof VF !== 'undefined' && VF && VF.aktiv && VF.rallye) return true;
    try {
      if (typeof fahrModusVirtuell === 'function' && !fahrModusVirtuell()) return false;
      if (typeof im !== 'undefined' && im && im.raum) return false;
      if (typeof chLauf !== 'undefined' && chLauf) return false;
      const v = typeof VF_STRECKE_STORE !== 'undefined' ? localStorage.getItem(VF_STRECKE_STORE) : '';
      return v === VF_RALLYE_STRECKE;
    } catch (e) { return false; }
  }

  function vfRallyeAutoWahl() {
    let v = null;
    try { v = localStorage.getItem(VF_RALLYE_AUTO_STORE); } catch (e) { v = null; }
    return VF_RALLYE_AUTOS.indexOf(v) >= 0 ? v : VF_RALLYE_AUTOS[0];
  }

  // v1.9.80: Klassische goldene 6-Speichen-Rallye-Felge (Schotterreifen, Bremsscheibe, roter Bremssattel, Radmuttern).
  // Keine id-Attribute (wird parallel in FAHREN-Kachel, Strecken-Popup und Ladebild gezeigt).
  function vfRallyeVorschauSvg() {
    const P = (r, w, a) => [80 + r * Math.cos(a) - w * Math.sin(a), 45 + r * Math.sin(a) + w * Math.cos(a)];
    const fmt = (n) => Math.round(n * 100) / 100;
    const pt = (p) => fmt(p[0]) + ',' + fmt(p[1]);
    let s = '<svg class="tp-karte vf-rallye-felge" viewBox="0 0 160 90" aria-hidden="true" focusable="false">'
      // Schotterreifen (Profilring, Flanke)
      + '<circle cx="80" cy="45" r="39" fill="#181b20" stroke="#474f5c" stroke-width="1.4"/>'
      + '<circle cx="80" cy="45" r="38.2" fill="none" stroke="#2f3540" stroke-width="2.4" stroke-dasharray="3.2 2.4"/>'
      + '<circle cx="80" cy="45" r="33.5" fill="#12151a" stroke="#2c323d" stroke-width="1"/>'
      // Felgenbett & Bremsscheibe
      + '<circle cx="80" cy="45" r="28.5" fill="#0d1015"/>'
      + '<circle cx="80" cy="45" r="22.5" fill="#707884" stroke="#4b525c" stroke-width="1"/>'
      + '<circle cx="80" cy="45" r="18.5" fill="none" stroke="#4d5560" stroke-width="1.1" stroke-dasharray="2.1 2.5"/>'
      // Roter Bremssattel rechts (ca. 2 bis 4 Uhr)
      + '<path d="M 99.5 33.8 A 22.5 22.5 0 0 1 99.5 56.2 L 94.5 53.3 A 16.8 16.8 0 0 0 94.5 36.7 Z" fill="#d92c26" stroke="#7d1613" stroke-width="0.9" stroke-linejoin="round"/>'
      // Goldener Felgenrand
      + '<circle cx="80" cy="45" r="31" fill="none" stroke="#614910" stroke-width="1"/>'
      + '<circle cx="80" cy="45" r="29.5" fill="none" stroke="#d9ad3b" stroke-width="2.8"/>'
      + '<circle cx="80" cy="45" r="28" fill="none" stroke="#f7df8b" stroke-width="0.8"/>';
    // 6 konisch zulaufende goldene Rallye-Speichen mit Glanzkante
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 - Math.PI / 6;
      const q = [P(8.6, 3.8, a), P(28.2, 2.7, a), P(28.2, -2.7, a), P(8.6, -3.8, a)];
      const h1 = P(10.5, 0, a), h2 = P(26.8, 0, a);
      s += '<polygon fill="#d9ad3b" stroke="#7a5d16" stroke-width="0.9" stroke-linejoin="round" points="' + q.map(pt).join(' ') + '"/>'
        + '<line x1="' + fmt(h1[0]) + '" y1="' + fmt(h1[1]) + '" x2="' + fmt(h2[0]) + '" y2="' + fmt(h2[1]) + '" stroke="#f7df8b" stroke-width="1.2" stroke-linecap="round"/>';
    }
    // Nabe, 5 Radmuttern, dunkle Kappe, Ventil
    s += '<circle cx="80" cy="45" r="9.2" fill="#c99a2e" stroke="#7a5d16" stroke-width="1"/>';
    for (let n = 0; n < 5; n++) {
      const b = P(6.6, 0, n * Math.PI * 2 / 5 - Math.PI / 2);
      s += '<circle cx="' + fmt(b[0]) + '" cy="' + fmt(b[1]) + '" r="1.45" fill="#dfe4eb" stroke="#47505c" stroke-width="0.6"/>';
    }
    const v = P(26.6, 0, -Math.PI / 3);
    s += '<circle cx="80" cy="45" r="4" fill="#181c22" stroke="#f7df8b" stroke-width="0.7"/>'
      + '<circle cx="' + fmt(v[0]) + '" cy="' + fmt(v[1]) + '" r="1.2" fill="#d92c26"/>'
      + '</svg>';
    return s;
  }

  // Deterministischer Mulberry32-PRNG + Raumrauschen fuer nahtlose Chunk-Uebergaenge.
  function vfRallyePrng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let z = Math.imul(s ^ (s >>> 15), 1 | s);
      z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
  }
  function vfRallyeSmooth(x) { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); }
  function vfRallyeHash2(ix, iz) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vfRallyeNoise2(x, z) {
    const s = 0.028, gx = x * s, gz = z * s, ix = Math.floor(gx), iz = Math.floor(gz);
    const fx = vfRallyeSmooth(gx - ix), fz = vfRallyeSmooth(gz - iz);
    const a = vfRallyeHash2(ix, iz), b = vfRallyeHash2(ix + 1, iz);
    const c = vfRallyeHash2(ix, iz + 1), d = vfRallyeHash2(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  function vfRallyeMixNum(a, b, t) { return a + (b - a) * t; }
  function vfRallyeMixCol(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function vfRallyeSurfMix(a, b, blend) {
    const t = Math.max(0, Math.min(1, blend || 0));
    if (a === b || t <= 0.001) return a;
    if (t >= 0.999) return b;
    return {
      id: t < 0.5 ? a.id : b.id, name: t < 0.5 ? a.name : b.name, von: a.id, nach: b.id, misch: t,   // von, nach: beide Böden klingen im Übergang (80k)
      mu: vfRallyeMixNum(a.mu, b.mu, t), wetMu: vfRallyeMixNum(a.wetMu, b.wetMu, t),
      drag: vfRallyeMixNum(a.drag, b.drag, t), B: vfRallyeMixNum(a.B, b.B, t), C: vfRallyeMixNum(a.C, b.C, t),
      E: vfRallyeMixNum(a.E !== undefined ? a.E : -0.20, b.E !== undefined ? b.E : -0.20, t),
      relax: vfRallyeMixNum(a.relax || 0.38, b.relax || 0.38, t),
      plough: vfRallyeMixNum(a.plough || 0, b.plough || 0, t),
      wedge: vfRallyeMixNum(a.wedge || 0, b.wedge || 0, t),
      muLong: vfRallyeMixNum(a.muLong || 1.04, b.muLong || 1.04, t),
      selfAlign: vfRallyeMixNum(a.selfAlign, b.selfAlign, t), bumpAmp: vfRallyeMixNum(a.bumpAmp, b.bumpAmp, t),
      looseSlipX: vfRallyeMixNum(a.looseSlipX || 1.0, b.looseSlipX || 1.0, t),
      rutPull: vfRallyeMixNum(a.rutPull || 0, b.rutPull || 0, t),
      grabY: vfRallyeMixNum(a.grabY || 0, b.grabY || 0, t), grabX: vfRallyeMixNum(a.grabX || 0, b.grabX || 0, t),
      roadCol: vfRallyeMixCol(a.roadCol, b.roadCol, t), rutCol: vfRallyeMixCol(a.rutCol, b.rutCol, t),
      edgeCol: vfRallyeMixCol(a.edgeCol, b.edgeCol, t), vergeCol: vfRallyeMixCol(a.vergeCol, b.vergeCol, t),
      hillCol: vfRallyeMixCol(a.hillCol, b.hillCol, t), fogCol: vfRallyeMixCol(a.fogCol, b.fogCol, t),
      treeTint: vfRallyeMixCol(a.treeTint, b.treeTint, t),
      glanz: vfRallyeMixNum(a.glanz, b.glanz, t), wetGlanz: vfRallyeMixNum(a.wetGlanz, b.wetGlanz, t),
      grain: vfRallyeMixNum(a.grain, b.grain, t),
      dustCol: vfRallyeMixCol(a.dustCol, b.dustCol, t), dustWetCol: vfRallyeMixCol(a.dustWetCol, b.dustWetCol, t),
      dustRate: vfRallyeMixNum(a.dustRate, b.dustRate, t),
      snowBank: vfRallyeMixNum(a.snowBank, b.snowBank, t), hasGuardrail: vfRallyeMixNum(a.hasGuardrail, b.hasGuardrail, t),
      hasSnowPoles: vfRallyeMixNum(a.hasSnowPoles, b.hasSnowPoles, t),
      treeDens: vfRallyeMixNum(a.treeDens, b.treeDens, t), rockDens: vfRallyeMixNum(a.rockDens, b.rockDens, t),
      hillScale: vfRallyeMixNum(a.hillScale, b.hillScale, t),
    };
  }

  // 6 Regionale Rallye-Biome (rotieren alle ~2.0-3.2 km an Sektor-Toren mit weichem Farb-/Gelaendeuebergang).
  const VF_RALLYE_BIOMES = [
    {
      id: 'alpen', name: 'Alpenpass',
      surfaces: [0, 3, 4], surfWeights: [0.66, 0.28, 0.06],
      grass: [0.84, 0.94, 0.88], rock: [0.84, 0.90, 1.04], roadTint: [0.97, 0.99, 1.04], fogTint: [0.94, 0.98, 1.06],
      fogCol: [0.66, 0.78, 0.92],
      halbMin: 4.5, halbMax: 6.4, hillScale: 1.42,
      sidePairs: [[2.0, -0.82], [-0.82, 2.0], [1.9, 0.9], [0.9, 1.9]],
      treeMix: { nadel: 0.92, birke: 0.04, med: 0.0, warm: -0.08, busch: 0.16, dens: 0.68 },
      buildings: ['alpenhaus'],
      rainBias: 0.21,
      feat: { tunnel: 0.28, gallery: 0.36, bridge: 0.20, ford: 0.14, village: 0.22, chicane: 0.16, jump: 0.14, whoops: 0.00 },
    },
    {
      id: 'finnland', name: '1000-Seen-Wald',
      surfaces: [1, 2], surfWeights: [0.76, 0.24],
      grass: [0.98, 1.12, 0.86], rock: [1.04, 1.02, 0.98], roadTint: [1.14, 1.08, 0.98], fogTint: [0.96, 1.00, 1.04],
      fogCol: [0.72, 0.82, 0.90],
      halbMin: 6.8, halbMax: 9.2, hillScale: 0.78,
      sidePairs: [[0.85, 0.85], [0.22, 0.90], [0.90, 0.22], [0.20, 0.20]],
      treeMix: { nadel: 0.46, birke: 0.46, med: 0.0, warm: 0.04, busch: 0.22, dens: 1.05 },
      buildings: ['scheune'],
      rainBias: 0.19,
      feat: { tunnel: 0.00, gallery: 0.00, bridge: 0.22, ford: 0.24, village: 0.16, chicane: 0.22, jump: 0.46, whoops: 0.24 },
    },
    {
      id: 'akropolis', name: 'Felsenschlucht',
      surfaces: [1, 2], surfWeights: [0.70, 0.30],
      grass: [1.34, 1.04, 0.64], rock: [1.36, 1.02, 0.68], roadTint: [1.18, 0.95, 0.74], fogTint: [1.08, 0.98, 0.86],
      fogCol: [0.84, 0.76, 0.65],
      halbMin: 5.4, halbMax: 7.6, hillScale: 1.38,
      sidePairs: [[2.05, 1.95], [2.10, 0.95], [0.95, 2.10], [1.80, -0.65]],
      treeMix: { nadel: 0.48, birke: 0.00, med: 0.75, warm: 0.32, busch: 0.64, dens: 0.46 },
      buildings: ['mittelmeer'],
      rainBias: 0.15,
      feat: { tunnel: 0.18, gallery: 0.16, bridge: 0.24, ford: 0.18, village: 0.18, chicane: 0.18, jump: 0.24, whoops: 0.30 },
    },
    {
      id: 'schweden', name: 'Winter-Taiga',
      surfaces: [3, 4], surfWeights: [0.88, 0.12],
      grass: [0.94, 1.00, 1.08], rock: [0.82, 0.88, 1.02], roadTint: [0.96, 1.00, 1.06], fogTint: [0.95, 0.99, 1.06],
      fogCol: [0.78, 0.85, 0.94],
      halbMin: 6.0, halbMax: 8.2, hillScale: 0.96,
      sidePairs: [[1.15, 1.15], [1.20, 0.30], [0.30, 1.20], [1.35, 1.05]],
      treeMix: { nadel: 0.92, birke: 0.08, med: 0.0, warm: -0.10, busch: 0.12, dens: 0.96 },
      buildings: ['scheune', 'alpenhaus'],
      rainBias: 0.20,
      feat: { tunnel: 0.00, gallery: 0.00, bridge: 0.15, ford: 0.00, village: 0.16, chicane: 0.18, jump: 0.30, whoops: 0.12 },
    },
    {
      id: 'wales', name: 'Nebel-Forst',
      surfaces: [5, 2, 1], surfWeights: [0.42, 0.38, 0.20],
      grass: [0.68, 0.92, 0.72], rock: [0.74, 0.80, 0.78], roadTint: [0.80, 0.78, 0.74], fogTint: [0.86, 0.92, 0.92],
      fogCol: [0.58, 0.65, 0.67],
      halbMin: 5.2, halbMax: 7.2, hillScale: 1.06,
      sidePairs: [[1.15, 1.15], [1.25, -0.55], [-0.55, 1.25], [1.45, 0.95]],
      treeMix: { nadel: 0.82, birke: 0.10, med: 0.0, warm: -0.18, busch: 0.46, dens: 1.18 },
      buildings: ['scheune'],
      rainBias: 0.25,
      feat: { tunnel: 0.00, gallery: 0.00, bridge: 0.34, ford: 0.46, village: 0.14, chicane: 0.16, jump: 0.18, whoops: 0.34 },
    },
    {
      id: 'korsika', name: 'Küste & Bergdorf',
      surfaces: [0, 1], surfWeights: [0.80, 0.20],
      grass: [1.14, 1.06, 0.74], rock: [1.22, 1.04, 0.82], roadTint: [1.06, 1.00, 0.92], fogTint: [1.04, 1.00, 0.94],
      fogCol: [0.78, 0.81, 0.86],
      halbMin: 4.2, halbMax: 6.2, hillScale: 1.26,
      sidePairs: [[1.95, -0.85], [-0.85, 1.95], [1.70, 0.18], [0.18, 1.70]],
      treeMix: { nadel: 0.30, birke: 0.04, med: 0.70, warm: 0.22, busch: 0.54, dens: 0.58 },
      buildings: ['mittelmeer'],
      rainBias: 0.16,
      feat: { tunnel: 0.18, gallery: 0.26, bridge: 0.22, ford: 0.15, village: 0.42, chicane: 0.16, jump: 0.12, whoops: 0.05 },
    },
  ];
  const VF_RALLYE_SECTOR_THEMES = ['flow', 'twisty', 'serpentine', 'highlight', 'sprint'];

  function vfRallyeBiomeForSurf(surfIdx, rng) {
    const map = [[0, 5], [1, 2], [1, 2, 4], [3, 0], [3, 0], [4]];
    const cands = map[surfIdx] || [1];
    return cands[Math.min(cands.length - 1, Math.floor(rng() * cands.length))];
  }
  function vfRallyeBiomePick(rng, prevIdx, visited) {
    const pool = [];
    for (let i = 0; i < VF_RALLYE_BIOMES.length; i++) if (i !== prevIdx) pool.push(i);
    let minV = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const v = visited[pool[i]] || 0;
      if (v < minV) minV = v;
    }
    const top = pool.filter((i) => (visited[i] || 0) === minV);
    return top[Math.floor(rng() * top.length)];
  }
  function vfRallyeBiomeMix(bA, bB, t) {
    const a = VF_RALLYE_BIOMES[bA] || VF_RALLYE_BIOMES[1];
    const b = VF_RALLYE_BIOMES[bB] || a;
    const k = Math.max(0, Math.min(1, t || 0));
    if (a === b || k <= 0.001) return a;
    if (k >= 0.999) return b;
    return {
      id: k < 0.5 ? a.id : b.id, name: k < 0.5 ? a.name : b.name,
      grass: vfRallyeMixCol(a.grass, b.grass, k),
      rock: vfRallyeMixCol(a.rock, b.rock, k),
      roadTint: vfRallyeMixCol(a.roadTint, b.roadTint, k),
      fogTint: vfRallyeMixCol(a.fogTint, b.fogTint, k),
      fogCol: vfRallyeMixCol(a.fogCol, b.fogCol, k),
      hillScale: vfRallyeMixNum(a.hillScale, b.hillScale, k),
      treeMix: k < 0.5 ? a.treeMix : b.treeMix,
      buildings: k < 0.5 ? a.buildings : b.buildings,
      rainBias: vfRallyeMixNum(a.rainBias, b.rainBias, k),
      feat: k < 0.5 ? a.feat : b.feat,
    };
  }

  // Exakt gleiches Querschnitts-Hoehenprofil fuer Mesh-Bau, Baeume, Kollisionen und Kamera.
  function vfRallyeProfilZ(p, q, wx, wy, surfMix) {
    const d = Math.abs(q), halb = p.halb, sg = q >= 0 ? 1 : -1;
    const roadZ = p.z + q * Math.tan(p.camber || 0);
    const isBr = (p.isBridge || 0) > 0.5;
    if (d <= halb) {
      const u = d / Math.max(0.5, halb);
      if (isBr) return roadZ + 0.025 * (1 - u * u);
      const rut = 0.03 + (p.rutAmp || 0);
      let z = roadZ + 0.07 * (1 - u * u) - rut * Math.exp(-Math.pow((u - 0.44) / 0.14, 2));
      if (p.berm && sg === Math.sign(p.berm) && u > 0.62) {
        const bu = (u - 0.62) / 0.38;
        z += Math.abs(p.berm) * 0.34 * bu * Math.sqrt(bu);
      }
      return z;
    }
    const edgeZ = p.z + sg * halb * Math.tan(p.camber || 0) + (p.berm && sg === Math.sign(p.berm) && !isBr ? Math.abs(p.berm) * 0.34 : 0);
    const out = d - halb;
    const snow = surfMix ? surfMix.snowBank : 0;
    const ravine = p.ravine || 0;
    if (ravine > 0.05) {
      if (out <= 0.85) return edgeZ - 0.04 * (out / 0.85);
      const rv = vfRallyeSmooth((out - 0.85) / 3.4);
      return edgeZ - 0.04 - 6.8 * ravine * rv;
    }
    const sideH = sg < 0 ? (p.sideHL !== undefined ? p.sideHL : 1.0) : (p.sideHR !== undefined ? p.sideHR : 1.0);
    const n1 = vfRallyeNoise2(wx, wy), n2 = vfRallyeNoise2(wx * 2.4 + 97, wy * 2.4 - 41);
    if (out <= 1.0) return edgeZ - 0.08 * (out / 1.0);
    if (sideH < -0.05) {
      const drop = -sideH;
      const td = vfRallyeSmooth((out - 1.0) / 5.2);
      const far = out > 6.2 ? Math.min(1, (out - 6.2) / 48.0) : 0;
      return edgeZ - 0.08 - (0.35 + 2.35 * drop) * td - (3.5 + 11.0 * drop) * far + 0.14 * (n2 - 0.5);
    }
    const bankMul = 0.32 + 0.68 * Math.min(2.2, Math.max(0.0, sideH));
    if (out <= 2.4) {
      const t = vfRallyeSmooth((out - 1.0) / 1.4);
      return edgeZ - 0.08 - (0.26 - 0.44 * snow) * t + 0.04 * n2;
    }
    if (out <= 6.2) {
      const t = vfRallyeSmooth((out - 2.4) / 3.8);
      const bankH = (1.15 * bankMul + 0.90 * snow) * t * (0.75 + 0.5 * n1);
      return edgeZ - (0.34 - 0.44 * snow) * (1 - t) + bankH;
    }
    const hs = (surfMix ? surfMix.hillScale : 1.0) * (0.35 + 0.65 * Math.min(2.2, Math.max(0.15, sideH)));
    const t = Math.min(1, (out - 6.2) / 58.0);
    const baseBank = (1.15 * bankMul + 0.90 * snow) * (0.75 + 0.5 * n1);
    const hill = (3.6 + 14.5 * n1 + 3.4 * (n2 - 0.5)) * hs * Math.pow(t, 1.05);
    return edgeZ + baseBank * (1 - 0.30 * t) + hill;
  }

  // ---- Strecken- & Biom-Generator (driftfrei, streng vorwaerts, nie selbstschneidend) ----
  const VF_RALLYE_MAX_PLAN_H = 1.33;   // +-76.2 Grad (Planung), harter Deckel +-1.39 rad (+-79.6 Grad)
  const VF_RALLYE_HARD_H = 1.39;
  const VF_RALLYE_LAND_SZ = 64;        // Welt-Terrain-Kachel 64x64 Einheiten
  const VF_RALLYE_LAND_N = 20;         // 20x20 Zellen (3.2 u Abstand, max Diagonale 4.525 u)
  const VF_RALLYE_LAND_PAD = 115;      // Landschafts-Saum um aktive Strassen-Chunks
  const VF_RALLYE_LAND_INF = 135;      // Segment-Suchradius um jede Terrain-Kachel
  const VF_RALLYE_EIS_CHANCE = 0.05;   // v2.0.38: Eis nur in ~5 % der Faelle (Start + Uebergaenge)
  function vfRallyeSurfPick(rng, prevIdx, visitedCount) {
    const n = VF_RALLYE_SURFACES.length;
    const eisIdx = VF_RALLYE_SURFACES.findIndex((s) => s.id === 'eis');
    // Stationaere 2-Zustands-Kette (kein Eis -> Eis -> kein Eis): p = c / (1 - c) ergibt exakt c = 5 % Eisanteil.
    if (eisIdx >= 0 && prevIdx !== eisIdx && rng() < VF_RALLYE_EIS_CHANCE / (1 - VF_RALLYE_EIS_CHANCE)) {
      return eisIdx;
    }
    const pool = [];
    for (let i = 0; i < n; i++) if (i !== prevIdx && i !== eisIdx) pool.push(i);
    if (!pool.length) return 0;
    pool.sort((a, b) => (visitedCount[a] || 0) - (visitedCount[b] || 0));
    const top = pool.slice(0, Math.min(3, pool.length));
    return top[Math.floor(rng() * top.length)];
  }

  // Exakte diskrete Rekurrenz wie vfRallyeVorausBauen, damit R.planH und R.curH ohne Drift deckungsgleich bleiben.
  function vfRallyeSimSeg(steps, kappaPeak, blendPow, sharp, startH, startKappa, initH, dir) {
    let h = startH || 0, kap = startKappa || 0, maxAbsH = Math.abs(h), maxDirDev = -Infinity;
    const h0 = initH || 0, dSign = dir || 1;
    const bp = blendPow || 1.0;
    const kPow = sharp ? 0.42 : 0.72;
    const kAlpha = (sharp || Math.abs(kappaPeak) > 0.035) ? 0.72 : 0.48;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const e = Math.sin(Math.PI * Math.pow(t, bp));
      const kappaZiel = kappaPeak * Math.pow(Math.max(0, e), kPow);
      kap += (kappaZiel - kap) * kAlpha;
      h += kap * VF_RALLYE_DS;
      const ah = Math.abs(h);
      if (ah > maxAbsH) maxAbsH = ah;
      const dDev = dSign * (h - h0);
      if (dDev > maxDirDev) maxDirDev = dDev;
    }
    if (maxDirDev === -Infinity) maxDirDev = dSign * (h - h0);
    return { h, dH: h - (startH || 0), kap, maxAbsH, maxDirDev };
  }

  function vfRallyeSolveKappa(steps, dir, blendPow, sharp, startH, startKappa, initH, arcWant, rMin) {
    const kMax = 1 / Math.max(8.0, rMin);
    const dev0 = startH - (initH || 0);
    const room = Math.max(0, dir > 0 ? (VF_RALLYE_HARD_H - dev0) : (VF_RALLYE_HARD_H + dev0));
    const target = Math.min(arcWant, room);
    if (target <= 0.005) return 0;
    let lo = 0, hi = kMax;
    for (let it = 0; it < 16; it++) {
      const mid = (lo + hi) * 0.5;
      const sim = vfRallyeSimSeg(steps, dir * mid, blendPow, sharp, startH, startKappa, initH, dir);
      const dHdir = sim.dH * dir;
      if (sim.maxDirDev > VF_RALLYE_HARD_H + 0.005 || dHdir > target) hi = mid;
      else lo = mid;
    }
    return dir * lo;
  }

  function vfRallyeSegmentPush(R, spec) {
    const steps = Math.max(2, Math.round(spec.lenM * VF_RALLYE_MASSSTAB / VF_RALLYE_DS));
    const dTotal = steps * VF_RALLYE_DS;
    const blendPow = spec.mod === 'machtZu' ? 1.55 : spec.mod === 'machtAuf' ? 0.62 : 1.0;
    const sharp = !!spec.sharp;
    const bm = VF_RALLYE_BIOMES[R.planBiome !== undefined ? R.planBiome : (R.biomeB || 1)] || VF_RALLYE_BIOMES[1];
    const halbDefault = bm.halbMin + R.rng() * (bm.halbMax - bm.halbMin);
    const halbTarg = Math.max(4.2, Math.min(9.2, spec.halbTarg !== undefined ? spec.halbTarg : halbDefault));
    const rMin = Math.max(18.2, Math.max(halbTarg, R.planHalb || R.curHalb || 7.6) + 9.6);
    const startH = R.planH !== undefined ? R.planH : R.curH;
    const startKap = R.planKappa !== undefined ? R.planKappa : R.curKappa;
    const initH = R.initH || 0;
    let kappaPeak = 0;
    if (spec.dir) {
      const dir = spec.dir > 0 ? 1 : -1;
      const kNom = 1 / Math.max(rMin, (spec.radiusM || 9999) * VF_RALLYE_MASSSTAB);
      if (spec.targetArc > 0) {
        const solved = vfRallyeSolveKappa(steps, dir, blendPow, sharp, startH, startKap, initH, spec.targetArc, rMin);
        kappaPeak = dir * Math.min(kNom, Math.abs(solved));
      } else {
        const simNom = vfRallyeSimSeg(steps, dir * kNom, blendPow, sharp, startH, startKap, initH, dir);
        if (simNom.maxDirDev <= VF_RALLYE_HARD_H + 0.005) {
          kappaPeak = dir * kNom;
        } else {
          const room = Math.max(0, dir > 0 ? (VF_RALLYE_HARD_H - (startH - initH)) : (VF_RALLYE_HARD_H + (startH - initH)));
          kappaPeak = vfRallyeSolveKappa(steps, dir, blendPow, sharp, startH, startKap, initH, room, rMin);
        }
      }
      const simCheck = vfRallyeSimSeg(steps, kappaPeak, blendPow, sharp, startH, startKap, initH, dir);
      if (simCheck.maxDirDev > VF_RALLYE_HARD_H + 0.005) {
        kappaPeak = 0;
      }
    }
    const simFinal = vfRallyeSimSeg(steps, kappaPeak, blendPow, sharp, startH, startKap, initH, spec.dir ? (spec.dir > 0 ? 1 : -1) : 1);
    R.planH = simFinal.h;
    R.planKappa = simFinal.kap;
    R.planHalb = halbTarg;
    R.genH = R.planH;
    const zPeak = spec.kuppe ? (0.45 + R.rng() * 0.65) : 0;
    // Echtes Kurven-Banking bis +-0.18 rad (~10 Grad) + gelegentliches Off-Camber (3..5 Grad nach aussen)
    let camberTarg = 0;
    let bermTarg = 0;
    if (spec.camberTarg !== undefined) {
      camberTarg = spec.camberTarg;
    } else if (spec.dir && Math.abs(kappaPeak) > 0.001) {
      const kAbs = Math.abs(kappaPeak);
      const bankMax = spec.offCamber ? 0.075 : 0.175;
      const bankMag = spec.offCamber
        ? (0.052 + R.rng() * 0.032)
        : Math.min(bankMax, 0.035 + kAbs * 3.1 + (spec.flowBank ? 0.04 : 0));
      camberTarg = (spec.offCamber ? 1 : -1) * Math.sign(kappaPeak) * bankMag;
      if (!spec.offCamber && !spec.isBridge && !spec.isTunnel) {
        bermTarg = -Math.sign(kappaPeak) * Math.min(1.0, kAbs * 22.0);
      }
    }
    const gradeDefault = sharp ? (R.rng() - 0.5) * 0.12 : (R.rng() - 0.5) * 0.17;
    const gradeRaw = spec.gradeTarg !== undefined ? spec.gradeTarg : gradeDefault;
    const gradeTarg = sharp ? Math.max(-0.075, Math.min(0.075, gradeRaw)) : gradeRaw;
    R.segQueue.push({
      steps, kappaPeak, zPeak, camberTarg, bermTarg,
      gradeTarg, halbTarg, blendPow, sharp,
      sideL: spec.sideL !== undefined ? spec.sideL : R.planSideL,
      sideR: spec.sideR !== undefined ? spec.sideR : R.planSideR,
      jumpTyp: spec.jumpTyp || null,
      whoops: !!spec.whoops,
      isBridge: !!spec.isBridge,
      isTunnel: spec.isTunnel || 0,
      isFord: !!spec.isFord,
      dontCut: !!spec.dontCut,
      note: spec.note || null,
      dTotal,
    });
    return steps * VF_RALLYE_DS_M;
  }

  function vfRallyeSectorWechsel(R) {
    const rng = R.rng;
    const bm = VF_RALLYE_BIOMES[R.planBiome || 0] || VF_RALLYE_BIOMES[1];
    // Alle ~2000..3100 m Sektor-Tor mit regionalem Biomwechsel ansteuern!
    if (R.genS >= (R.nextGateS || 2200) - 240 && R.sectorTheme !== 'sprint') {
      R.sectorTheme = 'sprint';
      R.sectorEndS = R.genS + 260 + rng() * 110;
      R.sectorSlope = (rng() - 0.5) * 0.05;
      const pair = bm.sidePairs[Math.floor(rng() * bm.sidePairs.length)];
      R.planSideL = pair[0]; R.planSideR = pair[1];
      return;
    }
    if (R.genS < (R.sectorEndS || 0)) return;
    // Neuer 280..480 m Makro-Sektor mit eigener Dramaturgie (Highlights alle ~500-850 m)
    const prev = R.sectorTheme || 'flow';
    const order = ['flow', 'highlight', 'twisty', 'highlight', 'serpentine', 'highlight'];
    R.sectorStep = ((R.sectorStep || 0) + 1) % order.length;
    let next = order[R.sectorStep];
    if (next === prev) next = VF_RALLYE_SECTOR_THEMES[Math.floor(rng() * 4)];
    // Alpenpass & Korsika bevorzugen haeufiger Serpentinen, Finnland mehr Flow/Highlight
    if (next === 'serpentine' && bm.id === 'finnland' && rng() < 0.6) next = 'flow';
    if (next === 'flow' && (bm.id === 'alpen' || bm.id === 'korsika') && rng() < 0.45) next = 'serpentine';
    R.sectorTheme = next;
    R.sectorEndS = R.genS + (next === 'highlight' ? (190 + rng() * 140) : (280 + rng() * 210));
    R.sectorSlope = next === 'serpentine' ? ((rng() < 0.55 ? 1 : -1) * (0.065 + rng() * 0.045)) : (rng() - 0.5) * 0.11;
    R.sectorHighlightDone = false;
    const pair = bm.sidePairs[Math.floor(rng() * bm.sidePairs.length)];
    R.planSideL = pair[0];
    R.planSideR = pair[1];
  }

  function vfRallyeQueueFuellen(R) {
    const rng = R.rng;
    while (R.segQueue.length < 6) {
      vfRallyeSectorWechsel(R);
      const bm = VF_RALLYE_BIOMES[R.planBiome !== undefined ? R.planBiome : (R.biomeB || 1)] || VF_RALLYE_BIOMES[1];
      const theme = R.sectorTheme || 'flow';
      const dev = (R.planH !== undefined ? R.planH : R.curH) - (R.initH || 0);
      const roomP = Math.max(0, VF_RALLYE_MAX_PLAN_H - dev);
      const roomN = Math.max(0, VF_RALLYE_MAX_PLAN_H + dev);
      const pickDir = (minRoom) => {
        const mr = minRoom || 0.45;
        if (roomP < mr && roomN >= mr) return -1;
        if (roomN < mr && roomP >= mr) return 1;
        if (Math.abs(dev) > 0.92 && rng() < 0.78) return dev > 0 ? -1 : 1;
        return rng() < 0.5 ? 1 : -1;
      };

      // 0. Sektor-Tor (alle ~2.0..3.2 km) + sanfter Biomwechsel
      if (R.genS >= (R.nextGateS || 2200)) {
        const gLen = 68 + rng() * 24;
        const gs0 = R.genS;
        const gAct = vfRallyeSegmentPush(R, {
          lenM: gLen, dir: 0, radiusM: 9999, kuppe: false, gradeTarg: 0,
          halbTarg: Math.max(6.4, Math.min(7.8, (bm.halbMin + bm.halbMax) * 0.5 + 0.5)),
          sideL: 0.35, sideR: 0.35,
        });
        const gateS = gs0 + gAct * 0.5;
        const nextBiome = vfRallyeBiomePick(rng, R.planBiome, R.biomeVisits);
        R.biomeVisits[nextBiome] = (R.biomeVisits[nextBiome] || 0) + 1;
        R.planBiome = nextBiome;
        const nextBm = VF_RALLYE_BIOMES[nextBiome];
        R.sektoren.push({ nr: R.sektoren.length + 1, s: gateS, biomeIdx: nextBiome, biomeName: nextBm.name, passed: false, splitS: 0 });
        R.biomeTransitions.push({ s0: gateS - 90, s1: gateS + 260, from: bm.id === nextBm.id ? R.biomeB : VF_RALLYE_BIOMES.indexOf(bm), to: nextBiome });
        R.noten.push({ id: R.nextNoteId++, s: gateS - 18, sEnd: gateS + 40, typ: 'sektor', dir: 0, grad: 0, mod: 'tor', surf: null, biomeName: nextBm.name, gesprochen: false });
        R.nextGateS = gateS + 2050 + rng() * 1150;
        R.sectorTheme = 'flow';
        R.sectorEndS = gs0 + gAct + 420;
        R.genS = gs0 + gAct;
        continue;
      }

      // 1. Highlight-Passagen (Furt, Bruecke, Tunnel/Galerie, Dorf, Tabletop+Whoops, Schikane)
      if (theme === 'highlight' && !R.sectorHighlightDone && R.genS > 160) {
        R.sectorHighlightDone = true;
        const ft = bm.feat;
        const opts = [];
        if (ft.bridge > 0.05) opts.push(['bridge', ft.bridge]);
        if (ft.ford > 0.05) opts.push(['ford', ft.ford]);
        if (ft.tunnel > 0.05) opts.push(['tunnel', ft.tunnel]);
        if (ft.gallery > 0.05) opts.push(['gallery', ft.gallery]);
        if (ft.village > 0.05) opts.push(['village', ft.village]);
        if (ft.jump > 0.10) opts.push(['tabletop', ft.jump]);
        if (ft.whoops > 0.10) opts.push(['whoops', ft.whoops]);
        if (ft.chicane > 0.08) opts.push(['chicane', ft.chicane]);
        const hv = R.highlightVisits || (R.highlightVisits = {});
        let sumW = 0;
        for (let i = 0; i < opts.length; i++) {
          const nm = opts[i][0];
          const rep = (nm === R.lastHighlight) ? 0.15 : 1.0;
          opts[i][1] = (opts[i][1] * rep) / (1 + 2.4 * (hv[nm] || 0));
          sumW += opts[i][1];
        }
        let roll = rng() * sumW, chosen = 'tabletop';
        for (let i = 0; i < opts.length; i++) { roll -= opts[i][1]; if (roll <= 0) { chosen = opts[i][0]; break; } }
        hv[chosen] = (hv[chosen] || 0) + 1;
        R.lastHighlight = chosen;

        if (chosen === 'bridge') {
          const preL = 22 + rng() * 10, brL = 28 + rng() * 10, postL = 22 + rng() * 10;
          const s0 = R.genS;
          const a0 = vfRallyeSegmentPush(R, { lenM: preL, dir: 0, radiusM: 9999, gradeTarg: 0, halbTarg: 5.0 });
          const bs0 = s0 + a0;
          const a1 = vfRallyeSegmentPush(R, { lenM: brL, dir: 0, radiusM: 9999, gradeTarg: 0, halbTarg: 4.5, isBridge: true, sideL: -0.6, sideR: -0.6 });
          const bs1 = bs0 + a1;
          const a2 = vfRallyeSegmentPush(R, { lenM: postL, dir: 0, radiusM: 9999, gradeTarg: 0, halbTarg: bm.halbMin + 0.8 });
          R.bruecken.push({ s0: bs0, s1: bs1, style: (bm.id === 'alpen' || bm.id === 'korsika') ? 'stein' : 'holz' });
          R.noten.push({ id: R.nextNoteId++, s: bs0 - 12, sEnd: bs1, typ: 'bruecke', dir: 0, grad: 0, mod: 'eng', surf: null, gesprochen: false });
          R.genS = bs1 + a2;
          continue;
        }
        if (chosen === 'ford') {
          const preL = 22 + rng() * 10, fL = 16 + rng() * 9, postL = 28 + rng() * 12;
          const s0 = R.genS;
          const a0 = vfRallyeSegmentPush(R, { lenM: preL, dir: 0, radiusM: 9999, gradeTarg: -0.04, halbTarg: Math.max(5.6, bm.halbMin + 0.8) });
          const fs0 = s0 + a0;
          const a1 = vfRallyeSegmentPush(R, { lenM: fL, dir: 0, radiusM: 9999, gradeTarg: 0, halbTarg: Math.max(6.2, bm.halbMin + 1.2), isFord: true, sideL: 0.25, sideR: 0.25 });
          const fs1 = fs0 + a1;
          const a2 = vfRallyeSegmentPush(R, { lenM: postL, dir: 0, radiusM: 9999, gradeTarg: 0.04, halbTarg: Math.max(5.8, bm.halbMin + 0.8) });
          const col = bm.id === 'wales' ? [0.16, 0.20, 0.16] : bm.id === 'alpen' ? [0.14, 0.28, 0.34] : [0.18, 0.26, 0.30];
          R.fords.push({ s0: fs0, s1: fs1, depth: 0.30 + rng() * 0.10, col });
          R.noten.push({ id: R.nextNoteId++, s: fs0 - 12, sEnd: fs1, typ: 'furt', dir: 0, grad: 0, mod: '', surf: null, gesprochen: false });
          R.genS = fs1 + a2;
          continue;
        }
        if (chosen === 'tunnel' || chosen === 'gallery') {
          const isGal = chosen === 'gallery';
          const preL = 24 + rng() * 10, tL = 42 + rng() * 34, postL = 24 + rng() * 10;
          const s0 = R.genS;
          const valleySide = R.planSideL < R.planSideR ? -1 : 1;
          const sL = isGal ? (valleySide < 0 ? -0.82 : 2.15) : 2.15;
          const sR = isGal ? (valleySide > 0 ? -0.82 : 2.15) : 2.15;
          const a0 = vfRallyeSegmentPush(R, { lenM: preL, dir: 0, radiusM: 9999, gradeTarg: 0.01, halbTarg: 4.9, sideL: sL, sideR: sR });
          const ts0 = s0 + a0;
          const a1 = vfRallyeSegmentPush(R, { lenM: tL, dir: 0, radiusM: 9999, gradeTarg: 0.0, halbTarg: 4.7, isTunnel: isGal ? 2 : 1, sideL: sL, sideR: sR });
          const ts1 = ts0 + a1;
          const a2 = vfRallyeSegmentPush(R, { lenM: postL, dir: 0, radiusM: 9999, gradeTarg: 0.0, halbTarg: bm.halbMin + 0.8 });
          R.tunnels.push({ s0: ts0, s1: ts1, style: isGal ? 'gallery' : 'tunnel', valleySide });
          R.noten.push({ id: R.nextNoteId++, s: ts0 - 15, sEnd: ts1, typ: 'tunnel', dir: 0, grad: 0, mod: isGal ? 'galerie' : '', surf: null, gesprochen: false });
          R.genS = ts1 + a2;
          continue;
        }
        if (chosen === 'village') {
          const vL = 115 + rng() * 65;
          const s0 = R.genS;
          const a0 = vfRallyeSegmentPush(R, { lenM: vL * 0.55, dir: 0, radiusM: 9999, gradeTarg: 0.01, halbTarg: Math.max(4.4, Math.min(5.4, bm.halbMin + 0.4)), sideL: 0.25, sideR: 0.25 });
          const dirV = pickDir(0.50);
          const a1 = vfRallyeSegmentPush(R, { lenM: vL * 0.45, dir: dirV, radiusM: 88, targetArc: 0.35, gradeTarg: 0.0, halbTarg: Math.max(4.5, Math.min(5.5, bm.halbMin + 0.5)), sideL: 0.25, sideR: 0.25 });
          R.doerfer.push({ s0, s1: s0 + a0 + a1, biomeIdx: VF_RALLYE_BIOMES.indexOf(bm) });
          R.noten.push({ id: R.nextNoteId++, s: s0 - 10, sEnd: s0 + 50, typ: 'eng', dir: 0, grad: 0, mod: 'dorf', surf: null, gesprochen: false });
          R.genS = s0 + a0 + a1;
          continue;
        }
        if (chosen === 'chicane') {
          const cL = 82 + rng() * 24;
          const s0 = R.genS;
          const entryDir = rng() < 0.5 ? -1 : 1;
          const a0 = vfRallyeSegmentPush(R, { lenM: cL, dir: 0, radiusM: 9999, gradeTarg: 0, halbTarg: Math.max(6.4, bm.halbMax * 0.85) });
          R.chicanes.push({ s0: s0 + a0 * 0.35, s1: s0 + a0 * 0.65, entryDir });
          R.noten.push({ id: R.nextNoteId++, s: s0 + a0 * 0.25, sEnd: s0 + a0 * 0.70, typ: 'schikane', dir: entryDir, grad: 0, mod: '', surf: null, gesprochen: false });
          R.genS = s0 + a0;
          continue;
        }
        if (chosen === 'tabletop') {
          const jL = 88 + rng() * 34;
          const s0 = R.genS;
          const a0 = vfRallyeSegmentPush(R, { lenM: jL, dir: 0, radiusM: 9999, kuppe: true, jumpTyp: 'tabletop', gradeTarg: 0.01, halbTarg: Math.min(9.0, bm.halbMax) });
          R.noten.push({ id: R.nextNoteId++, s: s0 + a0 * 0.14, sEnd: s0 + a0 * 0.86, typ: 'sprung', dir: 0, grad: 0, mod: 'gross', surf: null, gesprochen: false });
          R.genS = s0 + a0;
          continue;
        }
        if (chosen === 'whoops') {
          const wL = 68 + rng() * 28;
          const s0 = R.genS;
          const a0 = vfRallyeSegmentPush(R, { lenM: wL, dir: 0, radiusM: 9999, whoops: true, gradeTarg: 0.0, halbTarg: Math.max(6.2, bm.halbMin + 0.8) });
          R.noten.push({ id: R.nextNoteId++, s: s0 + 4, sEnd: s0 + a0, typ: 'rillen', dir: 0, grad: 0, mod: 'wellen', surf: null, gesprochen: false });
          R.genS = s0 + a0;
          continue;
        }
      }

      // 2. Makro-Sektor-spezifische Kurven-/Geradenverteilung
      const typR = rng();
      const pStraight = theme === 'sprint' ? 0.34 : theme === 'flow' ? 0.28 : theme === 'serpentine' ? 0.08 : 0.18;
      const pHairpin = theme === 'serpentine' ? 0.44 : theme === 'twisty' ? 0.18 : theme === 'flow' ? 0.06 : 0.14;
      const pSingle = theme === 'flow' ? 0.52 : theme === 'twisty' ? 0.40 : 0.44;

      if (typR < pStraight) {
        // Gerade, Sprungkuppe, Tabletop oder gelegentliche Schikane auf schnellen Geraden
        const lenM = (theme === 'flow' || theme === 'sprint') ? (56 + rng() * 94) : (42 + rng() * 72);
        const kuppe = rng() < (bm.feat.jump > 0.30 ? 0.58 : 0.38);
        const isTabletop = kuppe && lenM > 78 && rng() < bm.feat.jump;
        const isChicane = !kuppe && lenM > 84 && R.genS > 220 && rng() < bm.feat.chicane * 0.55;
        const gradeTarg = R.sectorSlope !== undefined ? (R.sectorSlope + (rng() - 0.5) * 0.08) : (rng() - 0.5) * 0.16;
        const startS = R.genS;
        const actualM = vfRallyeSegmentPush(R, {
          lenM, dir: 0, radiusM: 9999, kuppe, jumpTyp: isTabletop ? 'tabletop' : (kuppe ? 'crest' : null),
          gradeTarg, halbTarg: isChicane ? Math.max(6.4, bm.halbMax * 0.85) : undefined,
        });
        const endS = startS + actualM;
        if (isTabletop) {
          R.noten.push({ id: R.nextNoteId++, s: startS + actualM * 0.14, sEnd: endS, typ: 'sprung', dir: 0, grad: 0, mod: 'gross', surf: null, gesprochen: false });
        } else if (kuppe) {
          R.noten.push({ id: R.nextNoteId++, s: startS + actualM * 0.15, sEnd: endS, typ: 'kuppe', dir: 0, grad: 0, mod: 'voll', surf: null, gesprochen: false });
        } else if (isChicane) {
          const entryDir = rng() < 0.5 ? -1 : 1;
          R.chicanes.push({ s0: startS + actualM * 0.34, s1: startS + actualM * 0.66, entryDir });
          R.noten.push({ id: R.nextNoteId++, s: startS + actualM * 0.24, sEnd: startS + actualM * 0.72, typ: 'schikane', dir: entryDir, grad: 0, mod: '', surf: null, gesprochen: false });
        }
        R.genS = endS;
      } else if (typR < pStraight + pHairpin) {
        // Echte alpine Spitzkehre / Haarnadel (140..154 Grad, R >= 18.2 u, streng innerhalb [-80..+80 Grad])
        const dir = dev >= 0 ? -1 : 1;
        let curDev = dev;
        const slopeBase = theme === 'serpentine' ? (R.sectorSlope || 0.06) : (rng() - 0.5) * 0.10;
        if (Math.abs(curDev) < 1.12) {
          const preR = 28 + rng() * 12;
          const preArc = Math.max(0.28, 1.28 - Math.abs(curDev));
          const preL = Math.max(22, preR * preArc * 1.18);
          const ps0 = R.genS;
          const preAct = vfRallyeSegmentPush(R, { lenM: preL, dir: -dir, radiusM: preR, targetArc: preArc, gradeTarg: slopeBase });
          R.noten.push({ id: R.nextNoteId++, s: ps0, sEnd: ps0 + preAct, typ: 'kurve', dir: -dir, grad: 3, mod: '', surf: null, gesprochen: false });
          R.genS = ps0 + preAct;
          const brkL = 16 + rng() * 8;
          R.genS += vfRallyeSegmentPush(R, { lenM: brkL, dir: 0, radiusM: 9999, kuppe: false, gradeTarg: slopeBase * 0.6 });
          curDev = (R.planH !== undefined ? R.planH : R.curH) - (R.initH || 0);
        }
        const radM = 9.9 + rng() * 1.8;
        const halbTarg = Math.max(6.8, Math.min(8.2, bm.halbMax + 0.8));
        const arc = Math.min(2.68, Math.abs(curDev) + 1.32);
        const lenM = Math.max(26, radM * arc * 1.18);
        const mod = radM < 10.6 ? 'eng' : '';
        const hs0 = R.genS;
        const hAct = vfRallyeSegmentPush(R, { lenM, dir, radiusM: radM, targetArc: arc, mod, sharp: true, halbTarg, gradeTarg: slopeBase * 0.7 });
        R.noten.push({ id: R.nextNoteId++, s: hs0, sEnd: hs0 + hAct, typ: 'kurve', dir, grad: 1, mod, surf: null, gesprochen: false });
        R.genS = hs0 + hAct;
        const exL = 26 + rng() * 16;
        R.genS += vfRallyeSegmentPush(R, { lenM: exL, dir: 0, radiusM: 9999, kuppe: false, gradeTarg: slopeBase * 0.8 });
      } else if (typR < pStraight + pHairpin + pSingle) {
        // Einzelne Kurve 1..6 (Sektor-Thema steuert Tempo, Banking, Off-Camber & Nicht-Schneiden)
        let dir = pickDir(0.50);
        let grad;
        if (theme === 'flow' || theme === 'sprint') grad = 4 + Math.floor(rng() * 3);
        else if (theme === 'twisty') grad = 2 + Math.floor(rng() * 3);
        else grad = 1 + Math.floor(Math.pow(rng(), 0.78) * 6);
        let room = dir > 0 ? roomP : roomN;
        if (room < 0.50) { dir = -dir; room = dir > 0 ? roomP : roomN; }
        if (grad === 1 && room < 1.85) grad = 2;
        if (grad === 2 && room < 1.05) grad = 3;
        const radii = [0, 10.6, 20.5, 36.0, 62.0, 106.0, 178.0];
        const radM = Math.max(grad === 1 ? 9.9 : 10.2, radii[grad] * (0.86 + rng() * 0.28));
        const maxArc = grad === 1 ? 2.55 : grad === 2 ? 2.05 : grad === 3 ? 1.50 : grad === 4 ? 1.10 : 0.76;
        const minArc = grad === 1 ? 1.75 : grad === 2 ? 1.05 : grad === 3 ? 0.72 : 0.46;
        const arc = Math.min(Math.max(0.32, room), minArc + rng() * Math.max(0.05, maxArc - minArc));
        const lenM = Math.max(20, radM * arc * (grad <= 2 ? 1.18 : 1.25));
        const offCamber = (theme === 'twisty' || bm.id === 'korsika' || bm.id === 'alpen') && grad >= 2 && grad <= 4 && rng() < 0.16;
        const dontCut = !offCamber && grad >= 2 && grad <= 4 && rng() < 0.18;
        let mod = grad === 1 && radM < 10.6 ? 'eng' : (lenM > 76 && grad <= 4) ? 'lang' : (grad >= 2 && grad <= 5 && rng() < 0.26) ? (rng() < 0.55 ? 'machtZu' : 'machtAuf') : '';
        if (offCamber) mod = 'offCamber';
        else if (dontCut && !mod) mod = 'nichtSchneiden';
        const kuppe = !offCamber && grad >= 3 && rng() < (bm.feat.jump > 0.30 ? 0.34 : 0.20);
        const startS = R.genS;
        const actualM = vfRallyeSegmentPush(R, {
          lenM, dir, radiusM: radM, targetArc: arc, mod, kuppe, offCamber, dontCut, flowBank: theme === 'flow',
          sharp: grad === 1, halbTarg: grad === 1 ? Math.max(7.0, bm.halbMax) : undefined,
          gradeTarg: grad === 1 ? (rng() - 0.5) * 0.11 : (R.sectorSlope || 0) * 0.6 + (rng() - 0.5) * 0.12,
        });
        const endS = startS + actualM;
        R.noten.push({
          id: R.nextNoteId++, s: startS, sEnd: endS,
          typ: 'kurve', dir, grad, mod: kuppe ? 'kuppe' : mod, surf: null, gesprochen: false,
        });
        R.genS = endS;
        if (rng() < 0.58) {
          const gLen = 20 + rng() * 40;
          R.genS += vfRallyeSegmentPush(R, { lenM: gLen, dir: 0, radiusM: 9999, kuppe: false, gradeTarg: (rng() - 0.5) * 0.11 });
        }
      } else {
        // S-Kombination (Links in Rechts oder Rechts in Links, exakt korridorbegrenzt)
        const dir1 = pickDir(0.55);
        const dir2 = -dir1;
        let g1 = (theme === 'flow' ? 3 : 1) + Math.floor(rng() * (theme === 'flow' ? 3 : 4));
        let g2 = (theme === 'flow' ? 3 : 1) + Math.floor(rng() * (theme === 'flow' ? 3 : 4));
        const r1Room = dir1 > 0 ? roomP : roomN;
        if (g1 === 1 && r1Room < 1.50) g1 = 2;
        const radii = [0, 11.2, 22.0, 38.0, 66.0, 110.0, 180.0];
        const r1 = Math.max(10.0, radii[g1] * (0.9 + rng() * 0.24)), r2 = Math.max(10.0, radii[g2] * (0.9 + rng() * 0.24));
        const a1 = Math.min(Math.max(0.32, r1Room), 0.65 + rng() * 0.65);
        const s0 = R.genS;
        const l1Act = vfRallyeSegmentPush(R, { lenM: Math.max(20, r1 * a1 * 1.22), dir: dir1, radiusM: r1, targetArc: a1, sharp: g1 === 1, gradeTarg: (rng() - 0.5) * 0.12 });
        const midDev = (R.planH !== undefined ? R.planH : R.curH) - (R.initH || 0);
        const r2Room = Math.max(0.32, dir2 > 0 ? (VF_RALLYE_MAX_PLAN_H - midDev) : (VF_RALLYE_MAX_PLAN_H + midDev));
        if (g2 === 1 && r2Room < 1.50) g2 = 2;
        const a2 = Math.min(r2Room, 0.65 + rng() * 0.65);
        const s1 = s0 + l1Act;
        const l2Act = vfRallyeSegmentPush(R, { lenM: Math.max(20, r2 * a2 * 1.22), dir: dir2, radiusM: r2, targetArc: a2, sharp: g2 === 1, gradeTarg: (rng() - 0.5) * 0.12 });
        const s2 = s1 + l2Act;
        R.noten.push({ id: R.nextNoteId++, s: s0, sEnd: s1, typ: 'kurve', dir: dir1, grad: g1, mod: '', surf: null, gesprochen: false });
        R.noten.push({ id: R.nextNoteId++, s: s1, sEnd: s2, typ: 'kurve', dir: dir2, grad: g2, mod: 'in', surf: null, gesprochen: false });
        R.genS = s2;
      }
    }
  }

  function vfRallyeSurfacePlanen(R, nextS) {
    if (nextS < R.surfNextS) return;
    if (R.surfTransitionEnd <= R.surfNextS) {
      // Beginne einen weichen ~500-m-Uebergang auf den naechsten passenden regionalen Untergrund (haelt 4+ Belaege ueber 6.5 km & ~5% Eis).
      R.surfA = R.surfB;
      const bm = VF_RALLYE_BIOMES[R.biomeB !== undefined ? R.biomeB : 1];
      let neuIdx;
      const bSurfs = bm ? bm.surfaces.filter((i) => i !== R.surfA) : [];
      if (bSurfs.length && R.rng() < 0.72) {
        // Regionaltypischer Belagwechsel (Eis-Deckel 5 % streng einhalten)
        const eisIdx = 4;
        const cand = bSurfs.filter((i) => i !== eisIdx);
        if (bSurfs.indexOf(eisIdx) >= 0 && R.surfA !== eisIdx && R.rng() < VF_RALLYE_EIS_CHANCE / (1 - VF_RALLYE_EIS_CHANCE)) {
          neuIdx = eisIdx;
        } else if (cand.length) {
          cand.sort((a, b) => (R.surfVisits[a] || 0) - (R.surfVisits[b] || 0));
          neuIdx = cand[0];
        } else {
          neuIdx = vfRallyeSurfPick(R.rng, R.surfA, R.surfVisits);
        }
      } else {
        neuIdx = vfRallyeSurfPick(R.rng, R.surfA, R.surfVisits);
      }
      R.surfB = neuIdx;
      R.surfVisits[neuIdx] = (R.surfVisits[neuIdx] || 0) + 1;
      const transLen = 460 + R.rng() * 80;
      R.surfTransitionStart = nextS;
      R.surfTransitionEnd = nextS + transLen;
      R.surfNextS = R.surfTransitionEnd + 320 + R.rng() * 340;
      const sObj = VF_RALLYE_SURFACES[neuIdx];
      R.noten.push({
        id: R.nextNoteId++, s: nextS + 6, sEnd: nextS + 90,
        typ: 'belag', dir: 0, grad: 0, mod: '', surf: sObj.id, surfName: sObj.name, gesprochen: false,
      });
    }
  }

  function vfRallyeStageNeu(seed) {
    const useSeed = seed !== undefined ? (seed >>> 0) : ((Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0);
    const rng = vfRallyePrng(useSeed);
    const visits = new Array(VF_RALLYE_SURFACES.length).fill(0);
    const eisIdx = VF_RALLYE_SURFACES.findIndex((s) => s.id === 'eis');
    const nonEis = [];
    for (let i = 0; i < VF_RALLYE_SURFACES.length; i++) if (i !== eisIdx) nonEis.push(i);
    // Genau ein rng()-Aufruf (haelt 5 % Eis-Anteil stabil):
    // [0..0.05) = Eis (5 %), [0.05..1.0) gleichmaessig auf die 5 anderen Belaege (je 19 %).
    const rSurf = rng();
    const eisP = eisIdx >= 0 ? VF_RALLYE_EIS_CHANCE : 0;
    const startSurf = rSurf < eisP
      ? eisIdx
      : nonEis[Math.min(nonEis.length - 1, Math.floor(((rSurf - eisP) / (1 - eisP)) * nonEis.length))];
    visits[startSurf] = 1;
    const startRain = rng() < 0.20 ? (0.55 + rng() * 0.45) : 0;
    const startBiome = vfRallyeBiomeForSurf(startSurf, rng);
    const biomeVisits = new Array(VF_RALLYE_BIOMES.length).fill(0);
    biomeVisits[startBiome] = 1;
    const bm0 = VF_RALLYE_BIOMES[startBiome];
    const startHalb = Math.max(4.8, Math.min(8.2, (bm0.halbMin + bm0.halbMax) * 0.5));
    const sp0 = bm0.sidePairs[0] || [1.0, 1.0];
    const R = {
      seed: useSeed,
      rng,
      pts: [],
      noten: [],
      nextNoteId: 1,
      segQueue: [],
      curSeg: null,
      curStepInSeg: 0,
      curX: 0, curY: 0, curZ: 0,
      curH: 0, initH: 0, genH: 0, planH: 0, planKappa: 0, planHalb: startHalb,
      curKappa: 0, curGrade: 0, curCamber: 0, curHalb: startHalb, curBerm: 0,
      curSideL: sp0[0], curSideR: sp0[1], planSideL: sp0[0], planSideR: sp0[1],
      curRavine: 0, curTunAO: 1.0,
      curS: 0, genS: 0,
      surfA: startSurf, surfB: startSurf, surfVisits: visits,
      surfTransitionStart: -1, surfTransitionEnd: -1,
      surfNextS: 260 + rng() * 240,
      // Regionale Biome & Sektor-Dramaturgie (Stage 1)
      biomeA: startBiome, biomeB: startBiome, planBiome: startBiome, biomeVisits,
      biomeTransitions: [],
      curBiomeIdx: startBiome,
      sectorTheme: 'flow', sectorStep: 0, sectorEndS: 340 + rng() * 200, sectorSlope: 0, sectorHighlightDone: false,
      nextGateS: 2150 + rng() * 850,
      // Highlights & Bauwerke (Stage 2-4)
      fords: [], bruecken: [], tunnels: [], chicanes: [], doerfer: [], sektoren: [],
      // Wetter (~20 % Regenwahrscheinlichkeit im Langzeitmittel)
      regen: startRain,
      regenZiel: startRain,
      wetterRest: startRain > 0 ? (14 + rng() * 12) : (48 + rng() * 64),
      snowFactor: (startSurf === 3 || startSurf === 4) ? 1 : 0,
      fogCol: bm0.fogCol.slice(),
      // Laufzeit-Zustand
      s: 0, idx: 2,
      distM: 0, rekordM: 0,
      chunks: new Map(),
      landTiles: new Map(),
      res: null,
      lastMix: VF_RALLYE_SURFACES[startSurf],
      lastBiome: bm0,
      inTunnel: 0, tunnelLichtVorher: null, tunnelLichtAuto: false,
      inFord: 0, aufBruecke: 0, canyonFaktor: 0,
      sektorNr: 1, sektorStartZeit: 0, letzterSplit: null,
      offTrackTimer: 0,
      hudCache: {},
      fliegPoller: [],
      carBaender: [],
      pollerTonAt: 0, furtTonAt: 0, brueckeTonAt: 0,
      timeS: 0,
    };
    try { R.rekordM = parseFloat(localStorage.getItem(VF_RALLYE_REKORD_STORE)) || 0; } catch (e) { R.rekordM = 0; }
    // Erste ~42 m gerade Startstrecke, damit das Auto stabil steht.
    R.genS = vfRallyeSegmentPush(R, { lenM: 42, dir: 0, radiusM: 9999, kuppe: false, gradeTarg: 0, halbTarg: startHalb, sideL: sp0[0], sideR: sp0[1] });
    vfRallyeVorausBauen(R, 680);
    return R;
  }

  // v2.0.15 + Stage 2: Zuschlag zum Laengsprofil in Welt-Einheiten: Bodenwellen, klassische Kuppen, landbare Tabletops (80-130 km/h),
  // Whoops-Waschbrett-Sequenzen und abgesenkte Wasserdurchfahrten (Fords).
  function vfRallyeProfilPlus(R, s, wellen) {
    if (R.glatt) return 0;
    const an = vfRallyeSmooth((s - 45) / 35), sd = (R.seed || 1) & 0xffff;
    if (an <= 0) return 0;
    // Auf Bruecken und in Tunneln keine groben Bodenwellen
    let aufBauwerk = false;
    if (R.bruecken) for (let i = R.bruecken.length - 1; i >= 0; i--) {
      if (s >= R.bruecken[i].s0 - 6 && s <= R.bruecken[i].s1 + 6) { aufBauwerk = true; break; }
      if (s - R.bruecken[i].s1 > 60) break;
    }
    let z = aufBauwerk ? 0 : wellen * ((2 * vfRallyeWN(s / 9.5 + sd, 7.5) - 1) + 0.8 * (2 * vfRallyeWN(s / 6.1 + sd + 401, 11.5) - 1));
    const K = R.kuppen;
    if (K) for (let i = K.length - 1; i >= 0; i--) {
      const k = K[i];
      if (k.typ === 'tabletop') {
        const ds = s - k.s;
        if (ds > -k.lUp && ds < k.lTop + k.lDown) {
          if (ds <= 0) {
            const u = (ds + k.lUp) / k.lUp;
            z += k.h * 0.5 * (1 - Math.cos(Math.PI * u));
          } else if (ds <= k.lTop) {
            z += k.h;
          } else {
            const u = (ds - k.lTop) / k.lDown;
            z += k.h * 0.5 * (1 + Math.cos(Math.PI * u));
          }
        }
        if (s - (k.s + k.lTop + k.lDown) > 80) break;
      } else if (k.typ === 'whoops') {
        const ds = s - k.s;
        if (ds > 0 && ds < k.l) {
          const env = vfRallyeSmooth(ds / 6.0) * vfRallyeSmooth((k.l - ds) / 6.0);
          z += k.h * env * Math.sin(ds * (2 * Math.PI / k.wl));
        }
        if (s - (k.s + k.l) > 80) break;
      } else {
        const u = Math.abs(s - k.s) / k.l;
        if (u < 1) z += k.h * 0.5 * (1 + Math.cos(Math.PI * u));
        if (s - k.s > 60) break;
      }
    }
    // Abgesenkte Wasserdurchfahrt (smooth Senke -0.32..-0.42 m)
    const F = R.fords;
    if (F) for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i];
      if (s > f.s0 - 8 && s < f.s1 + 8) {
        const eIn = vfRallyeSmooth((s - (f.s0 - 8)) / 10);
        const eOut = vfRallyeSmooth(((f.s1 + 8) - s) / 10);
        z -= (f.depth || 0.34) * eIn * eOut;
      }
      if (s - f.s1 > 60) break;
    }
    return z * an * VF_RALLYE_MASSSTAB;
  }
  function vfRallyeVorausBauen(R, zielS_m) {
    const stepM = VF_RALLYE_DS / VF_RALLYE_MASSSTAB;
    while (R.curS < zielS_m) {
      if (!R.curSeg || R.curStepInSeg >= R.curSeg.steps) {
        if (R.segQueue.length === 0) {
          R.planH = R.curH;
          R.planKappa = R.curKappa;
          R.planHalb = R.curHalb;
          R.genH = R.planH;
        }
        vfRallyeQueueFuellen(R);
        R.curSeg = R.segQueue.shift();
        R.curStepInSeg = 0;
        // Sprungkuppen, landbare Tabletops & Whoops-Sequenzen
        if (R.curSeg.whoops && R.curS > 80) {
          const segLen = R.curSeg.steps * stepM;
          (R.kuppen || (R.kuppen = [])).push({ typ: 'whoops', s: R.curS + 4, l: Math.max(24, segLen - 8), h: 0.21, wl: 6.4 });
        } else if (R.curSeg.zPeak && R.curS > 60) {
          const h = vfRallyeHash2(R.pts.length, (R.seed || 1) & 0xffff), kurve = !!R.curSeg.kappaPeak;
          if (R.curSeg.jumpTyp === 'tabletop' && !kurve) {
            const lUp = 11.5, lTop = 8.5 + 3.0 * h, lDown = 16.5;
            const segLen = R.curSeg.steps * stepM;
            const sPeak = R.curS + Math.max(lUp + 2, segLen * 0.40);
            (R.kuppen || (R.kuppen = [])).push({ typ: 'tabletop', s: sPeak, lUp, lTop, lDown, h: 1.15 + 0.45 * h });
          } else {
            const l = kurve ? 13.5 : 14;
            (R.kuppen || (R.kuppen = [])).push({ typ: 'crest', s: R.curS + Math.max(R.curSeg.steps * stepM * 0.5, l), h: kurve ? 0.34 + 0.18 * h : 0.55 + 0.35 * h, l });
          }
        }
      }
      const sg = R.curSeg, t = (R.curStepInSeg + 0.5) / sg.steps;
      const e = Math.sin(Math.PI * Math.pow(t, sg.blendPow || 1.0));
      const kPow = sg.sharp ? 0.42 : 0.72;
      const kappaZiel = sg.kappaPeak * Math.pow(Math.max(0, e), kPow);
      const kAlpha = (sg.sharp || Math.abs(sg.kappaPeak) > 0.035) ? 0.72 : 0.48;
      R.curKappa += (kappaZiel - R.curKappa) * kAlpha;
      const gradeBump = (sg.zPeak && sg.jumpTyp !== 'tabletop') ? Math.cos(t * Math.PI * 2) * sg.zPeak * 0.14 : 0;
      R.curGrade += ((sg.gradeTarg + gradeBump) - R.curGrade) * 0.18;
      R.curGrade = Math.max(-0.15, Math.min(0.15, R.curGrade));
      R.curCamber += (sg.camberTarg * Math.sin(t * Math.PI) - R.curCamber) * 0.25;
      R.curBerm += ((sg.bermTarg || 0) * Math.sin(t * Math.PI) - (R.curBerm || 0)) * 0.22;
      R.curHalb += (sg.halbTarg - R.curHalb) * 0.12;
      R.curSideL += ((sg.sideL !== undefined ? sg.sideL : 1.0) - (R.curSideL !== undefined ? R.curSideL : 1.0)) * 0.09;
      R.curSideR += ((sg.sideR !== undefined ? sg.sideR : 1.0) - (R.curSideR !== undefined ? R.curSideR : 1.0)) * 0.09;

      // Regional-Biom-Uebergang an Sektor-Toren verfolgen
      let bA = R.biomeB, bB = R.biomeB, bBlend = 1.0;
      if (R.biomeTransitions && R.biomeTransitions.length) {
        for (let bi = R.biomeTransitions.length - 1; bi >= 0; bi--) {
          const bt = R.biomeTransitions[bi];
          if (R.curS >= bt.s0 && R.curS <= bt.s1) {
            bA = bt.from; bB = bt.to;
            bBlend = vfRallyeSmooth((R.curS - bt.s0) / Math.max(1, bt.s1 - bt.s0));
            R.biomeA = bA; R.biomeB = bB;
            break;
          } else if (R.curS > bt.s1) {
            bA = bt.to; bB = bt.to; bBlend = 1.0;
            R.biomeA = bA; R.biomeB = bB;
            break;
          }
        }
      }

      vfRallyeSurfacePlanen(R, R.curS);
      let blend = 1;
      if (R.curS < R.surfTransitionEnd && R.surfTransitionEnd > R.surfTransitionStart) {
        blend = vfRallyeSmooth((R.curS - R.surfTransitionStart) / (R.surfTransitionEnd - R.surfTransitionStart));
      }
      const sA = R.surfTransitionEnd > R.curS ? R.surfA : R.surfB;
      const sB = R.surfB;
      const sAObj = VF_RALLYE_SURFACES[sA], sBObj = VF_RALLYE_SURFACES[sB];

      // Bruecke / Schlucht, Tunnel / Galerie, Furt-Naesse, geometrische Spurrillen
      let isBridge = 0, ravineTarg = 0;
      if (R.bruecken) for (let i = R.bruecken.length - 1; i >= 0; i--) {
        const br = R.bruecken[i];
        if (R.curS >= br.s0 && R.curS <= br.s1) { isBridge = 1; ravineTarg = 1; break; }
        if (R.curS >= br.s0 - 12 && R.curS <= br.s1 + 12) { ravineTarg = 0.35; break; }
        if (R.curS - br.s1 > 60) break;
      }
      R.curRavine = (R.curRavine || 0) + (ravineTarg - (R.curRavine || 0)) * 0.34;

      let isTunnel = 0, tunAOTarg = 1.0, valleySide = 0;
      if (R.tunnels) for (let i = R.tunnels.length - 1; i >= 0; i--) {
        const tn = R.tunnels[i];
        if (R.curS >= tn.s0 && R.curS <= tn.s1) {
          isTunnel = tn.style === 'gallery' ? 2 : 1;
          valleySide = tn.valleySide || 1;
          const dEnd = Math.min(R.curS - tn.s0, tn.s1 - R.curS);
          const deep = vfRallyeSmooth(dEnd / 9.0);
          tunAOTarg = isTunnel === 1 ? (0.42 - 0.24 * deep) : (0.64 - 0.20 * deep);
          break;
        }
        if (R.curS - tn.s1 > 60) break;
      }
      R.curTunAO = (R.curTunAO !== undefined ? R.curTunAO : 1.0) + (tunAOTarg - (R.curTunAO !== undefined ? R.curTunAO : 1.0)) * 0.38;

      let fordWet = 0, fordDepth = 0, fordWaterZ = 0;
      if (R.fords) for (let i = R.fords.length - 1; i >= 0; i--) {
        const fd = R.fords[i];
        if (R.curS >= fd.s0 - 6 && R.curS <= fd.s1 + 30) {
          if (R.curS >= fd.s0 && R.curS <= fd.s1) {
            fordWet = 1.0;
            const fEnv = vfRallyeSmooth((R.curS - fd.s0) / 3.5) * vfRallyeSmooth((fd.s1 - R.curS) / 3.5);
            fordDepth = (fd.depth || 0.34) * fEnv * VF_RALLYE_MASSSTAB;
            if (fd.waterZ === undefined) fd.waterZ = R.curZ - 0.14 * VF_RALLYE_MASSSTAB;
            fordWaterZ = fd.waterZ;
          } else if (R.curS < fd.s0) {
            fordWet = vfRallyeSmooth((R.curS - (fd.s0 - 6)) / 6);
          } else {
            fordWet = 1.0 - vfRallyeSmooth((R.curS - fd.s1) / 30);
          }
          break;
        }
        if (R.curS - fd.s1 > 60) break;
      }

      // Geometrische Spurrillen (6-14 cm auf Matsch, Erde, Schnee, Schotter; 0 auf Asphalt/Eis/Bruecke/Start)
      const rutBaseA = sAObj.id === 'matsch' ? 0.125 : sAObj.id === 'erde' ? 0.088 : sAObj.id === 'schnee' ? 0.082 : sAObj.id === 'schotter' ? 0.052 : 0;
      const rutBaseB = sBObj.id === 'matsch' ? 0.125 : sBObj.id === 'erde' ? 0.088 : sBObj.id === 'schnee' ? 0.082 : sBObj.id === 'schotter' ? 0.052 : 0;
      const rutMix = (rutBaseA + (rutBaseB - rutBaseA) * blend) * vfRallyeSmooth((R.curS - 45) / 40);
      const rutMod = 0.45 + 0.55 * vfRallyeWN(R.curS / 42 + ((R.seed || 1) & 0xfff), 3.7);
      const rutAmp = (isBridge || isTunnel || R.glatt) ? 0 : (rutMix * rutMod * VF_RALLYE_MASSSTAB);

      // Aussen-Berm nur auf losem Untergrund (Schotter/Erde/Matsch/Schnee)
      const looseA = sAObj.plough > 0.15 ? 1 : 0, looseB = sBObj.plough > 0.15 ? 1 : 0;
      const berm = (isBridge || isTunnel) ? 0 : (R.curBerm || 0) * (looseA + (looseB - looseA) * blend);

      const fx = Math.sin(R.curH), fy = -Math.cos(R.curH);
      const nx = -fy, ny = fx;   // rechte Normale (gleich wie vfGelHz / vfLage)
      const wA = sAObj.well || 0, wB = sBObj.well || 0;
      const pt = {
        x: R.curX, y: R.curY, z: R.curZ + vfRallyeProfilPlus(R, R.curS, wA + (wB - wA) * blend),
        h: R.curH * 180 / Math.PI,
        fx, fy, nx, ny,
        pitch: Math.atan(R.curGrade),
        camber: R.curCamber,
        berm,
        rutAmp,
        halb: R.curHalb,
        sideHL: R.curSideL,
        sideHR: R.curSideR,
        ravine: R.curRavine,
        isBridge,
        isTunnel,
        valleySide,
        tunAO: R.curTunAO,
        fordWet,
        fordDepth,
        fordWaterZ,
        dontCut: !!sg.dontCut,
        s: R.curS,
        surfA: sA, surfB: sB, blend,
        biomeA: bA, biomeB: bB, biomeBlend: bBlend,
      };
      // Steigung am Stuetzpunkt samt Zuschlag (Mitte aus dem Stueck davor und dem Grundprofil danach)
      const pV = R.pts[R.pts.length - 1];
      if (pV) pt.pitch = Math.atan(R.curGrade * 0.5 + (pt.z - pV.z) * 0.5 / VF_RALLYE_DS);
      R.pts.push(pt);
      R.curH += R.curKappa * VF_RALLYE_DS;
      const fxN = Math.sin(R.curH), fyN = -Math.cos(R.curH);
      R.curX += (fx + fxN) * 0.5 * VF_RALLYE_DS;
      R.curY += (fy + fyN) * 0.5 * VF_RALLYE_DS;
      R.curZ += R.curGrade * VF_RALLYE_DS;
      R.curS += stepM;
      R.curStepInSeg++;
    }
  }
  const VF_RALLYE_DS_M = VF_RALLYE_DS / VF_RALLYE_MASSSTAB;


  // ---- Projektion auf die endlose Mittellinie & Hoehenabfrage ----
  function vfRallyeProj(R, x, y) {
    const P = R && R.pts;
    if (!P || P.length < 2) return null;
    const n = P.length;
    const c0 = Math.max(0, Math.min(n - 2, R.idx || 0));
    let bestI = c0, bestD2 = Infinity;
    const lo = Math.max(0, c0 - 28), hi = Math.min(n - 2, c0 + 48);
    for (let i = lo; i <= hi; i++) {
      const dx = x - P[i].x, dy = y - P[i].y, d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; bestI = i; }
    }
    if (bestD2 > 900) {
      for (let i = Math.max(0, c0 - 160); i < Math.min(n - 1, c0 + 160); i++) {
        const dx = x - P[i].x, dy = y - P[i].y, d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; bestI = i; }
      }
      if (bestD2 > 2500) {
        for (let i = 0; i < n - 1; i++) {
          const dx = x - P[i].x, dy = y - P[i].y, d2 = dx * dx + dy * dy;
          if (d2 < bestD2) { bestD2 = d2; bestI = i; }
        }
      }
    }
    const a = P[bestI], b = P[bestI + 1];
    const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey || 1;
    let t = ((x - a.x) * ex + (y - a.y) * ey) / l2;
    let idx = bestI;
    if (t > 1 && idx + 2 < n) { idx++; t -= 1; }
    else if (t < 0 && idx > 0) { idx--; t += 1; }
    t = Math.max(0, Math.min(1, t));
    const p0 = P[idx], p1 = P[idx + 1];
    const px = p0.x + (p1.x - p0.x) * t, py = p0.y + (p1.y - p0.y) * t, pz = p0.z + (p1.z - p0.z) * t;
    const nx = p0.nx + (p1.nx - p0.nx) * t, ny = p0.ny + (p1.ny - p0.ny) * t;
    const nl = Math.hypot(nx, ny) || 1;
    const rnx = nx / nl, rny = ny / nl;
    const quer = (x - px) * rnx + (y - py) * rny;
    const s = p0.s + (p1.s - p0.s) * t;
    const blend = p0.blend + (p1.blend - p0.blend) * t;
    const surfA = VF_RALLYE_SURFACES[p0.surfA] || VF_RALLYE_SURFACES[1];
    const surfB = VF_RALLYE_SURFACES[p0.surfB] || surfA;
    const mix = vfRallyeSurfMix(surfA, surfB, blend);
    const biome = vfRallyeBiomeMix(p0.biomeA !== undefined ? p0.biomeA : 1, p0.biomeB !== undefined ? p0.biomeB : 1, p0.biomeBlend !== undefined ? p0.biomeBlend : 1);
    return {
      idx, t, s, quer, px, py, pz, nx: rnx, ny: rny,
      fx: (p0.fx + (p1.fx - p0.fx) * t), fy: (p0.fy + (p1.fy - p0.fy) * t),
      h: p0.h + (Math.atan2(Math.sin((p1.h - p0.h) * Math.PI / 180), Math.cos((p1.h - p0.h) * Math.PI / 180)) * 180 / Math.PI) * t,
      pitch: p0.pitch + (p1.pitch - p0.pitch) * t,
      camber: p0.camber + (p1.camber - p0.camber) * t,
      berm: (p0.berm || 0) + ((p1.berm || 0) - (p0.berm || 0)) * t,
      rutAmp: (p0.rutAmp || 0) + ((p1.rutAmp || 0) - (p0.rutAmp || 0)) * t,
      halb: p0.halb + (p1.halb - p0.halb) * t,
      sideHL: (p0.sideHL !== undefined ? p0.sideHL : 1) + ((p1.sideHL !== undefined ? p1.sideHL : 1) - (p0.sideHL !== undefined ? p0.sideHL : 1)) * t,
      sideHR: (p0.sideHR !== undefined ? p0.sideHR : 1) + ((p1.sideHR !== undefined ? p1.sideHR : 1) - (p0.sideHR !== undefined ? p0.sideHR : 1)) * t,
      ravine: (p0.ravine || 0) + ((p1.ravine || 0) - (p0.ravine || 0)) * t,
      isBridge: (p0.isBridge || 0) + ((p1.isBridge || 0) - (p0.isBridge || 0)) * t,
      isTunnel: p0.isTunnel || 0,
      tunAO: (p0.tunAO !== undefined ? p0.tunAO : 1) + ((p1.tunAO !== undefined ? p1.tunAO : 1) - (p0.tunAO !== undefined ? p0.tunAO : 1)) * t,
      fordDepth: (p0.fordDepth || 0) + ((p1.fordDepth || 0) - (p0.fordDepth || 0)) * t,
      fordWet: (p0.fordWet || 0) + ((p1.fordWet || 0) - (p0.fordWet || 0)) * t,
      surfA, surfB, blend, mix, biome,
    };
  }

  // Binaere Suche auf streng fallender Y-Achse (P[i].y nimmt monoton ab) fuer schnelle Umkreisabfragen.
  function vfRallyeYRange(P, yMin, yMax) {
    const n = P ? P.length : 0;
    if (n < 2) return [0, -1];
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (P[mid].y > yMax) lo = mid + 1;
      else hi = mid;
    }
    const iStart = Math.max(0, lo - 1);
    lo = iStart; hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (P[mid].y < yMin) hi = mid - 1;
      else lo = mid;
    }
    const iEnd = Math.min(n - 2, lo);
    return iStart <= iEnd ? [iStart, iEnd] : [0, -1];
  }

  function vfRallyeCollectSegs(P, xMin, xMax, yMin, yMax) {
    const rng = vfRallyeYRange(P, yMin, yMax);
    const out = [];
    for (let i = rng[0]; i <= rng[1]; i++) {
      const a = P[i], b = P[i + 1];
      const sx0 = a.x < b.x ? a.x : b.x, sx1 = a.x > b.x ? a.x : b.x;
      if (sx1 < xMin || sx0 > xMax) continue;
      const sy0 = a.y < b.y ? a.y : b.y, sy1 = a.y > b.y ? a.y : b.y;
      if (sy1 < yMin || sy0 > yMax) continue;
      const ex = b.x - a.x, ey = b.y - a.y;
      const l2 = ex * ex + ey * ey || 1;
      const sA = VF_RALLYE_SURFACES[a.surfA] || VF_RALLYE_SURFACES[1];
      const sB = VF_RALLYE_SURFACES[a.surfB] || sA;
      out.push({
        i, a, b, ex, ey, l2,
        mx: (a.x + b.x) * 0.5,
        my: (a.y + b.y) * 0.5,
        halfLen: Math.sqrt(l2) * 0.5,
        hMax: a.halb > b.halb ? a.halb : b.halb,
        sA, sB,
      });
    }
    return out;
  }

  function vfRallyeMinClearance(segs, wx, wy, excludeIdx) {
    let eMin = Infinity;
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      if (excludeIdx !== undefined && Math.abs(sg.i - excludeIdx) <= 3) continue;
      const a = sg.a, b = sg.b;
      let t = ((wx - a.x) * sg.ex + (wy - a.y) * sg.ey) / sg.l2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const px = a.x + sg.ex * t, py = a.y + sg.ey * t;
      const d = Math.hypot(wx - px, wy - py);
      const halb = a.halb + (b.halb - a.halb) * t;
      const e = d - halb;
      if (e < eMin) eMin = e;
    }
    return eMin;
  }

  // Welt-Raum-Landschaftsprobe mit exaktem Strassen-Abtrag ueber ALLE nahen Segmente (keine Berge auf der Strasse).
  function vfRallyeLandSample(R, wx, wy, segsOpt) {
    const P = R && R.pts;
    const segs = segsOpt || vfRallyeCollectSegs(P, wx - VF_RALLYE_LAND_INF, wx + VF_RALLYE_LAND_INF, wy - VF_RALLYE_LAND_INF, wy + VF_RALLYE_LAND_INF);
    let eMin = Infinity, minNearRoadZ = Infinity;
    let wSum = 0, zSum = 0, snowSum = 0, hsSum = 0, sideSum = 0, ravSum = 0;
    let vr = 0, vg = 0, vb = 0, hr = 0, hg = 0, hb = 0;
    if (!segs.length) {
      const o = vfRallyeProj(R, wx, wy);
      const m = (o && o.mix) || VF_RALLYE_SURFACES[1];
      const base = o ? o.pz : 0;
      const e = o ? Math.max(0, Math.abs(o.quer) - o.halb) : 40;
      const n1 = vfRallyeNoise2(wx, wy), n2 = vfRallyeNoise2(wx * 2.4 + 97, wy * 2.4 - 41);
      const tH = Math.min(1, Math.max(0, (e - 6.2) / 58.0));
      const bTop = (1.15 + 0.90 * m.snowBank) * (0.75 + 0.5 * n1);
      const wz = base + bTop * (1 - 0.30 * tH) + (3.6 + 14.5 * n1 + 3.4 * (n2 - 0.5)) * m.hillScale * Math.pow(tH, 1.05);
      return { x: wx, y: wz, z: wy, eMin: e, u: wx * 0.085, v: wy * 0.085, r: m.hillCol[0], g: m.hillCol[1], b: m.hillCol[2], sx: 0, sy: 0.42 };
    }
    // Pass 1: exaktes eMin und minNearRoadZ (mit exaktem Math.tan(camber) gegen Berg-Durchdringung bei starkem Banking).
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      const mdx = wx - sg.mx, mdy = wy - sg.my;
      if (eMin < Infinity) {
        const bound = (eMin < 10.0 ? 10.0 : eMin) + sg.hMax + sg.halfLen + 0.5;
        if (mdx * mdx + mdy * mdy > bound * bound) continue;
      }
      const a = sg.a, b = sg.b;
      let t = ((wx - a.x) * sg.ex + (wy - a.y) * sg.ey) / sg.l2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const px = a.x + sg.ex * t, py = a.y + sg.ey * t;
      const dx = wx - px, dy = wy - py;
      const d = Math.sqrt(dx * dx + dy * dy);
      const halb = a.halb + (b.halb - a.halb) * t;
      const e = d - halb;
      if (e < eMin) eMin = e;
      if (e < 10.0) {
        const pz = a.z + (b.z - a.z) * t;
        const nx = a.nx + (b.nx - a.nx) * t, ny = a.ny + (b.ny - a.ny) * t;
        const nInv = 1 / (Math.sqrt(nx * nx + ny * ny) || 1);
        const quer = (dx * nx + dy * ny) * nInv;
        const tanC = Math.tan(a.camber + (b.camber - a.camber) * t);
        const qCl = quer < -halb ? -halb : (quer > halb ? halb : quer);
        const roadZ = pz + qCl * tanC;
        const edgeZ = pz + (quer >= 0 ? halb : -halb) * tanC;
        const refZ = roadZ < edgeZ ? roadZ : edgeZ;
        if (refZ < minNearRoadZ) minNearRoadZ = refZ;
      }
    }
    // Pass 2: deterministische IDW-Gewichtung nur ueber Segmente im Umkreis (eMin + 42 + hMax + halfLen).
    const infBase = (eMin < 0 ? 0 : eMin) + 42.0;
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      const mr = infBase + sg.hMax + sg.halfLen;
      const mdx = wx - sg.mx, mdy = wy - sg.my;
      if (mdx * mdx + mdy * mdy > mr * mr) continue;
      const a = sg.a, b = sg.b;
      let t = ((wx - a.x) * sg.ex + (wy - a.y) * sg.ey) / sg.l2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const px = a.x + sg.ex * t, py = a.y + sg.ey * t;
      const dx = wx - px, dy = wy - py;
      const d = Math.sqrt(dx * dx + dy * dy);
      const halb = a.halb + (b.halb - a.halb) * t;
      const e = d - halb;
      if (e > infBase) continue;
      const pz = a.z + (b.z - a.z) * t;
      const nx = a.nx + (b.nx - a.nx) * t, ny = a.ny + (b.ny - a.ny) * t;
      const nInv = 1 / (Math.sqrt(nx * nx + ny * ny) || 1);
      const quer = (dx * nx + dy * ny) * nInv;
      const tanC = Math.tan(a.camber + (b.camber - a.camber) * t);
      const edgeZ = pz + (quer >= 0 ? halb : -halb) * tanC;
      const sideA = quer < 0 ? (a.sideHL !== undefined ? a.sideHL : 1.0) : (a.sideHR !== undefined ? a.sideHR : 1.0);
      const sideB = quer < 0 ? (b.sideHL !== undefined ? b.sideHL : 1.0) : (b.sideHR !== undefined ? b.sideHR : 1.0);
      const sideV = sideA + (sideB - sideA) * t;
      const ravV = (a.ravine || 0) + ((b.ravine || 0) - (a.ravine || 0)) * t;
      const bmA = VF_RALLYE_BIOMES[a.biomeB !== undefined ? a.biomeB : 1];
      const bmHs = bmA ? bmA.hillScale : 1.0;
      const sA = sg.sA, sB = sg.sB;
      let bt = a.blend + (b.blend - a.blend) * t;
      if (bt < 0) bt = 0; else if (bt > 1) bt = 1;
      const ed = e > 0.35 ? e : 0.35;
      const ed2 = ed * ed;
      const w = 1 / (ed2 * ed2);
      wSum += w;
      zSum += edgeZ * w;
      sideSum += sideV * w;
      ravSum += ravV * w;
      if (sA === sB || bt <= 0.001) {
        snowSum += sA.snowBank * w;
        hsSum += sA.hillScale * bmHs * w;
        vr += sA.vergeCol[0] * w; vg += sA.vergeCol[1] * w; vb += sA.vergeCol[2] * w;
        hr += sA.hillCol[0] * w; hg += sA.hillCol[1] * w; hb += sA.hillCol[2] * w;
      } else if (bt >= 0.999) {
        snowSum += sB.snowBank * w;
        hsSum += sB.hillScale * bmHs * w;
        vr += sB.vergeCol[0] * w; vg += sB.vergeCol[1] * w; vb += sB.vergeCol[2] * w;
        hr += sB.hillCol[0] * w; hg += sB.hillCol[1] * w; hb += sB.hillCol[2] * w;
      } else {
        const t1 = 1 - bt;
        snowSum += (sA.snowBank * t1 + sB.snowBank * bt) * w;
        hsSum += (sA.hillScale * t1 + sB.hillScale * bt) * bmHs * w;
        vr += (sA.vergeCol[0] * t1 + sB.vergeCol[0] * bt) * w;
        vg += (sA.vergeCol[1] * t1 + sB.vergeCol[1] * bt) * w;
        vb += (sA.vergeCol[2] * t1 + sB.vergeCol[2] * bt) * w;
        hr += (sA.hillCol[0] * t1 + sB.hillCol[0] * bt) * w;
        hg += (sA.hillCol[1] * t1 + sB.hillCol[1] * bt) * w;
        hb += (sA.hillCol[2] * t1 + sB.hillCol[2] * bt) * w;
      }
    }
    const iw = 1 / Math.max(1e-12, wSum);
    const zBase = zSum * iw, snow = snowSum * iw, hs = hsSum * iw, sideH = sideSum * iw, rav = ravSum * iw;
    const verge = [vr * iw, vg * iw, vb * iw];
    const hillC = [hr * iw, hg * iw, hb * iw];
    const n1 = vfRallyeNoise2(wx, wy), n2 = vfRallyeNoise2(wx * 2.4 + 97, wy * 2.4 - 41);
    const nC = vfRallyeNoise2(wx * 1.9, wy * 1.9) - 0.5;
    const bankMul = sideH < 0 ? 0.0 : (0.32 + 0.68 * Math.min(2.2, sideH));
    const bankTop = (1.15 * bankMul + 0.90 * snow) * (0.75 + 0.5 * n1);
    let wz;
    if (eMin <= 3.2) {
      wz = Math.min(zBase, minNearRoadZ < Infinity ? minNearRoadZ : zBase) - 1.25 - 5.2 * rav;
    } else if (eMin <= 6.2) {
      const u = vfRallyeSmooth((eMin - 3.2) / 3.0);
      if (rav > 0.15) {
        wz = (zBase - 1.25 - 5.8 * rav);
      } else if (sideH < -0.05) {
        wz = (zBase - 1.25) - (1.8 * (-sideH)) * u;
      } else {
        wz = (zBase - 1.25) + (1.25 + bankTop) * u;
      }
      if (eMin < 4.6 && minNearRoadZ < Infinity && wz > minNearRoadZ - 0.35) {
        wz = minNearRoadZ - 0.35;
      }
    } else {
      const tH = Math.min(1, (eMin - 6.2) / 58.0);
      if (rav > 0.15 && eMin < 24.0) {
        const rvF = rav * (1 - vfRallyeSmooth((eMin - 10.0) / 14.0));
        const hill = (3.6 + 14.5 * n1 + 3.4 * (n2 - 0.5)) * hs * Math.pow(tH, 1.05);
        wz = zBase - 6.8 * rvF + hill * (1 - rvF);
      } else if (sideH < -0.05) {
        const drop = -sideH;
        wz = zBase - (1.8 + 13.5 * drop * Math.pow(tH, 0.95)) + (2.5 * (n1 - 0.5) + 1.4 * (n2 - 0.5)) * (0.4 + 0.6 * tH);
      } else {
        const sMul = 0.35 + 0.65 * Math.min(2.2, Math.max(0.15, sideH));
        const hill = (3.6 + 14.5 * n1 + 3.4 * (n2 - 0.5)) * hs * sMul * Math.pow(tH, 1.05);
        wz = zBase + bankTop * (1 - 0.30 * tH) + hill;
      }
    }
    const tCol = vfRallyeSmooth((eMin - 6.5) / 7.5);
    // Kalibrierte Makro-Biomtoenung um ~1.0 (echte PBR-Albedos liegen in wiese.webp/schnee.webp/fels.webp).
    const hTint = vfRallyeNoise2(wx * 0.22 + 31.0, wy * 0.22 - 19.0) - 0.5;
    const lushK = 1.0 + nC * 0.08 + hTint * 0.14;
    const vrN = Math.max(0.18, verge[0] + verge[1] + verge[2]);
    const hrN = Math.max(0.18, hillC[0] + hillC[1] + hillC[2]);
    const vBaseR = snow > 0.5 ? 0.99 : Math.max(0.76, Math.min(1.16, 0.96 + ((verge[0] / vrN) - 0.31) * 0.85));
    const vBaseG = snow > 0.5 ? 1.00 : Math.max(0.78, Math.min(1.14, 0.98 + ((verge[1] / vrN) - 0.40) * 0.72));
    const vBaseB = snow > 0.5 ? 1.03 : Math.max(0.70, Math.min(1.12, 0.94 + ((verge[2] / vrN) - 0.23) * 0.75));
    const hBaseR = snow > 0.5 ? 0.97 : Math.max(0.76, Math.min(1.14, 0.95 + ((hillC[0] / hrN) - 0.30) * 0.72));
    const hBaseG = snow > 0.5 ? 0.99 : Math.max(0.78, Math.min(1.12, 0.97 + ((hillC[1] / hrN) - 0.39) * 0.65));
    const hBaseB = snow > 0.5 ? 1.03 : Math.max(0.70, Math.min(1.12, 0.93 + ((hillC[2] / hrN) - 0.24) * 0.65));
    const ditchAO = eMin < 7.8 ? (0.80 + 0.20 * vfRallyeSmooth((eMin - 3.6) / 4.2)) : 1.0;
    const r = vfRallyeMixNum(vBaseR, hBaseR, tCol) * (snow > 0.5 ? 1.0 : lushK);
    const g = vfRallyeMixNum(vBaseG, hBaseG, tCol) * (snow > 0.5 ? 1.0 : (1.0 + nC * 0.06 + hTint * 0.10));
    const b = vfRallyeMixNum(vBaseB, hBaseB, tCol) * (snow > 0.5 ? 1.0 : (1.0 + nC * 0.05 + hTint * 0.08));
    const sx = vfRallyeMixNum(snow * 0.16, 0.0, tCol);
    const sy = 0.0;
    return { x: wx, y: wz, z: wy, eMin, u: wx * 0.085, v: wy * 0.085, r, g, b, sx, sy, snow, tCol, ditchAO };
  }

  function vfRallyeBodenH(R, x, y) {
    const o = vfRallyeProj(R, x, y);
    if (!o) return 0;
    const aq = Math.abs(o.quer);
    const qA = o.halb + 2.8, qB = o.halb + 5.6;
    if (aq <= qA) {
      const pVirt = { z: o.pz, camber: o.camber, berm: o.berm, rutAmp: R.glatt ? 0 : o.rutAmp, halb: o.halb, sideHL: o.sideHL, sideHR: o.sideHR, ravine: o.ravine, isBridge: o.isBridge };
      return vfRallyeProfilZ(pVirt, o.quer, x, y, o.mix);
    }
    const zLand = vfRallyeLandSample(R, x, y).y;
    if (aq >= qB) return zLand;
    const pVirt = { z: o.pz, camber: o.camber, berm: o.berm, rutAmp: R.glatt ? 0 : o.rutAmp, halb: o.halb, sideHL: o.sideHL, sideHR: o.sideHR, ravine: o.ravine, isBridge: o.isBridge };
    const zProf = vfRallyeProfilZ(pVirt, o.quer, x, y, o.mix);
    const u = vfRallyeSmooth((aq - qA) / (qB - qA));
    return zProf + (zLand - zProf) * u;
  }

  function vfRallyeHz(x, y, hDeg) {
    const R = typeof VF !== 'undefined' && VF ? VF.rallye : null;
    if (!R) return { z: 0, p: 0, r: 0 };
    const r = (hDeg || 0) * Math.PI / 180;
    const fx = Math.sin(r), fy = -Math.cos(r), rx = Math.cos(r), ry = Math.sin(r);
    const dx = (typeof VF_AUTO !== 'undefined' ? VF_AUTO.L : 8.2) * 0.34;
    const dy = (typeof VF_AUTO !== 'undefined' ? VF_AUTO.B : 3.5) * 0.40;
    const zFL = vfRallyeBodenH(R, x + fx * dx - rx * dy, y + fy * dx - ry * dy);
    const zFR = vfRallyeBodenH(R, x + fx * dx + rx * dy, y + fy * dx + ry * dy);
    const zRL = vfRallyeBodenH(R, x - fx * dx - rx * dy, y - fy * dx - ry * dy);
    const zRR = vfRallyeBodenH(R, x - fx * dx + rx * dy, y - fy * dx + ry * dy);
    const z = 0.25 * (zFL + zFR + zRL + zRR);
    const p = Math.atan2(((zFL + zFR) - (zRL + zRR)) * 0.5, 2 * dx);
    const roll = Math.atan2(((zFR + zRR) - (zFL + zRL)) * 0.5, 2 * dy);
    return { z, p, r: roll };
  }

  // ---- Wetter-Zustandsmaschine (regional gepraegt, ~16..24 % Regen im Langzeitmittel) + Tageszeit-Nebel ----
  function vfRallyeWetterSchritt(R, dt) {
    if (!R || !(dt > 0)) return;
    R.wetterRest -= dt;
    if (R.wetterRest <= 0) {
      const bm = R.lastBiome || VF_RALLYE_BIOMES[R.biomeB || 1];
      const pRain = (R.distM > 50 && bm && bm.rainBias) ? bm.rainBias : 0.20;
      if (R.regenZiel > 0.1) {
        // War Regen -> jetzt trockene Phase (skaliert mit regionalem Regenanteil, ~20 s Regen / ~80 s trocken im Mittel)
        R.regenZiel = 0;
        const dryMean = 20 * (1 - pRain) / Math.max(0.08, pRain);
        R.wetterRest = dryMean * (0.60 + R.rng() * 0.80);
      } else {
        // War trocken -> jetzt Regenphase (14..26 s, Mittelwert 20 s)
        R.regenZiel = 0.55 + R.rng() * 0.45;
        R.wetterRest = 14 + R.rng() * 12;
        const snowNow = R.snowFactor > 0.5;
        R.noten.push({
          id: R.nextNoteId++, s: R.s + 35, sEnd: R.s + 115,
          typ: 'wetter', dir: 0, grad: 0, mod: snowNow ? 'schnee' : 'regen', surf: null, gesprochen: false,
        });
      }
    }
    const maxStep = 0.12 * dt;
    const diff = R.regenZiel - R.regen;
    R.regen += Math.abs(diff) <= maxStep ? diff : Math.sign(diff) * maxStep;
    R.regen = Math.max(0, Math.min(1, R.regen));
    const m = R.lastMix || VF_RALLYE_SURFACES[1];
    const bm = R.lastBiome || VF_RALLYE_BIOMES[R.biomeB || 1];
    const targetSnow = (m.snowBank || 0);
    R.snowFactor += (targetSnow - R.snowFactor) * Math.min(1, dt * 1.5);
    const rainGrey = [0.68, 0.72, 0.76];
    const tz = (typeof vfTz === 'function') ? vfTz() : null;
    const tzId = (tz && tz.id) || 'mittag';
    const baseFog = bm && bm.fogCol ? [0, 1, 2].map((i) => m.fogCol[i] * 0.45 + bm.fogCol[i] * 0.55) : m.fogCol;
    for (let i = 0; i < 3; i++) {
      let targetFog = baseFog[i] + (rainGrey[i] - baseFog[i]) * (0.48 * R.regen);
      if (tz && tz.horizont && tzId !== 'mittag') {
        const tzMul = tzId === 'nacht' ? 0.12 : 0.42;
        targetFog = targetFog * tzMul + tz.horizont[i] * (1 - tzMul);
      }
      R.fogCol[i] += (targetFog - R.fogCol[i]) * Math.min(1, dt * 1.4);
    }
  }

  // ---- WebGL Texturen, PBR-Shader & Gestreamte Chunks ----
  const VF_RALLYE_TER_FLOATS = 19;
  const VF_RALLYE_TEX_BASES = ['asphalt', 'schotter', 'erde', 'schnee', 'eis', 'matsch'];
  const VF_RALLYE_TEX_PFAD = 'img/tex/rallye/';

  function vfRallyeWebpTexLaden(gl, url, repeat, mip, cb, opts) {
    const tex = gl.createTexture();
    const ph = (opts && opts.placeholder) ? opts.placeholder : [128, 128, 128, 210];
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(ph));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (gl.isContextLost() || !gl.isTexture(tex)) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      if (mip) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const anisoReq = opts && opts.aniso;
        if (anisoReq > 1) {
          const an = gl.getExtension('EXT_texture_filter_anisotropic')
            || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
            || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
          if (an) {
            const maxA = gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
            gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(maxA, anisoReq));
          }
        }
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (cb) cb();
    };
    img.src = url;
    return tex;
  }

  function vfRallyeTerrainProg(gl, qual) {
    const p = gl.createProgram();
    // Streng <= 8 WebGL1-Attribute (7), <= 8 Varyings (7) und <= 8 Sampler (7 + 1 Schattenmap = 8).
    const vs = 'attribute vec3 p; attribute vec2 uv; attribute vec3 n; attribute vec3 c; attribute vec2 sp; attribute vec4 mt; attribute vec2 tg;'
      + 'uniform mat4 m; uniform vec3 aug;' + (qual ? 'uniform mat4 schM;' : '')
      + 'varying vec4 vUv4; varying vec3 vN; varying vec3 vC; varying vec4 vSpTg; varying vec4 vMt; varying vec4 vV;'
      + (qual ? 'varying vec4 vsp;' : 'varying float vSd;')
      + 'void main(){'
      + ' gl_Position = m * vec4(p, 1.0);'
      + ' vUv4 = vec4(uv, p.xz * 0.085);'
      + ' vN = n; vC = c; vSpTg = vec4(sp, tg); vMt = mt;'
      + ' vV = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz;'
      + ' float sd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);'
      + (qual ? ' vsp = vec4((schM * vec4(p, 1.0)).xyz * 0.5 + 0.5, sd);' : ' vSd = sd;')
      + ' }';
    const fs = 'precision mediump float;\n'
      + '#ifdef GL_FRAGMENT_PRECISION_HIGH\n#define HP highp\n#else\n#define HP mediump\n#endif\n'
      + 'varying HP vec4 vUv4; varying vec3 vN; varying vec3 vC; varying vec4 vSpTg; varying vec4 vMt; varying vec4 vV;'
      + (qual ? 'varying HP vec4 vsp; ' + (vfGl2HwSchatten(gl) ? 'uniform highp sampler2DShadow sch;' : 'uniform sampler2D sch;') + ' uniform float schatt; uniform HP float bias; uniform HP float biasPixel;' : 'varying float vSd;')
      + 'uniform sampler2D uTexA; uniform sampler2D uNormA;'
      + 'uniform sampler2D uTexB; uniform sampler2D uNormB;'
      + 'uniform sampler2D uTexLand; uniform sampler2D uNormLand;'
      + 'uniform sampler2D uTexRock;'
      + 'uniform float uLandMode; uniform float uHasB; uniform float uSnowSlot;'
      + 'uniform vec3 uBiomeGrass; uniform vec3 uBiomeRock; uniform vec3 uBiomeRoadTint; uniform vec3 uBiomeFog;'
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform float maske; uniform float regen;'
      + (qual ? (vfGl2HwSchatten(gl) ? '' : 'HP float schTiefe(HP vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }') + vfSchattenWeichGlsl(gl) : '')
      + 'float rHash(HP vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float rNoise(HP vec2 q){ HP vec2 i = floor(q); HP vec2 f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), f.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'vec3 rNormWorld(vec3 tn, vec3 Ng, vec3 T, vec3 BUp, float str){'
      + ' vec3 t = tn * 2.0 - 1.0; t.xy *= str;'
      + ' return normalize(t.x * T + t.y * BUp + t.z * Ng); }'
      + 'void main(){'
      + ' vec3 Ng = normalize(vN);'
      + ' float slope = 1.0 - clamp(Ng.y, 0.0, 1.0);'
      + ' HP vec2 wUv = vUv4.zw;'
      + ' HP vec2 wUv1 = wUv * 1.15;'
      + ' HP vec2 wUv2 = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.27) + vec2(0.37, 0.71);'
      + ' float distFade = clamp((vV.w - 32.0) / 150.0, 0.0, 0.65);'
      + ' float mN = rNoise(wUv * 1.85);'
      + ' float mN2 = rNoise(wUv * 0.62 + 13.7);'
      + ' vec3 refZ = abs(Ng.z) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);'
      + ' vec3 Tw = normalize(cross(Ng, refZ));'
      + ' vec3 BwUp = normalize(cross(Ng, Tw));'
      + ' vec3 alb = vec3(0.4); vec3 nTex = vec3(0.5, 0.5, 1.0); float rough = 0.82; float hgt = 0.5;'
      + ' float snowEff = 0.0; float nStr = 1.0; float roadH = 0.5; float wetSusc = 0.55; float aoVert = 1.0;'
      + ' vec3 Tuse = Tw; vec3 Buse = BwUp;'
      + ' if (uLandMode > 0.5) {'
      + '   float snowCov = clamp(vMt.y, 0.0, 1.0);'
      + '   aoVert = clamp(vMt.w, 0.72, 1.0);'
      + '   vec4 g1 = texture2D(uTexLand, wUv1); vec4 g2 = texture2D(uTexLand, wUv2);'
      + '   vec4 gn1 = texture2D(uNormLand, wUv1); vec4 gn2 = texture2D(uNormLand, wUv2);'
      + '   float gMix = clamp(0.28 + distFade * 0.44 + (mN - 0.5) * 0.30, 0.08, 0.78);'
      + '   vec3 gTint = mix(vec3(0.84, 0.90, 0.80), vec3(1.12, 1.04, 0.82), smoothstep(0.25, 0.80, mN2)) * uBiomeGrass;'
      + '   alb = mix(g1.rgb, g2.rgb, gMix) * gTint;'
      + '   rough = mix(g1.a, g2.a, gMix);'
      + '   nTex = mix(gn1.rgb, gn2.rgb, gMix * 0.75);'
      + '   hgt = mix(gn1.a, gn2.a, gMix);'
      + '   nStr = 1.12;'
      + '   if (snowCov > 0.01) {'
      + '     vec4 s1 = texture2D(uTexB, wUv1 * 0.90); vec4 s2 = texture2D(uTexB, wUv2 * 1.15);'
      + '     vec4 sn1 = texture2D(uNormB, wUv1 * 0.90); vec4 sn2 = texture2D(uNormB, wUv2 * 1.15);'
      + '     float sMix = clamp(0.32 + distFade * 0.40 + (mN - 0.5) * 0.25, 0.10, 0.76);'
      + '     vec3 sAlb = mix(s1.rgb, s2.rgb, sMix) * 0.91;'
      + '     float sR = mix(s1.a, s2.a, sMix);'
      + '     vec3 sN = mix(sn1.rgb, sn2.rgb, sMix * 0.75);'
      + '     float sH = mix(sn1.a, sn2.a, sMix);'
      + '     float sMask = smoothstep(0.05, 0.95, snowCov + (sH - hgt) * 0.30 - slope * 0.48 + (mN - 0.5) * 0.18);'
      + '     alb = mix(alb, sAlb, sMask); rough = mix(rough, sR, sMask); nTex = mix(nTex, sN, sMask); hgt = mix(hgt, sH, sMask);'
      + '     snowEff = sMask; nStr = mix(1.12, 1.18, sMask);'
      + '   }'
      + '   float rkMask = smoothstep(0.032, 0.15, slope + (mN - 0.5) * 0.065 + (mN2 - 0.5) * 0.05);'
      + '   if (rkMask > 0.01) {'
      + '     vec4 r1 = texture2D(uTexA, wUv1 * 0.85); vec4 r2 = texture2D(uTexA, wUv2 * 1.05);'
      + '     vec4 rn1 = texture2D(uNormA, wUv1 * 0.85); vec4 rn2 = texture2D(uNormA, wUv2 * 1.05);'
      + '     float rMix = clamp(0.30 + distFade * 0.38, 0.10, 0.70);'
      + '     vec3 rAlb = mix(r1.rgb, r2.rgb, rMix) * (0.86 + 0.28 * mN2) * uBiomeRock;'
      + '     float rR = mix(r1.a, r2.a, rMix);'
      + '     vec3 rN = mix(rn1.rgb, rn2.rgb, rMix * 0.65);'
      + '     float rH = mix(rn1.a, rn2.a, rMix);'
      + '     float rkEff = clamp(smoothstep(0.05, 0.88, rkMask + (rH - hgt) * 0.38) * (1.0 - snowEff * 0.42), 0.0, 1.0);'
      + '     alb = mix(alb, rAlb, rkEff); rough = mix(rough, rR, rkEff); nTex = mix(nTex, rN, rkEff); hgt = mix(hgt, rH, rkEff);'
      + '     snowEff *= (1.0 - rkEff * 0.85); nStr = mix(nStr, 1.55, rkEff);'
      + '   }'
      + '   wetSusc = mix(0.45, 0.14, snowEff);'
      + ' } else {'
      + '   HP vec2 rUv = vUv4.xy;'
      + '   HP vec2 rUvM = rUv * vec2(0.47, 0.31) + vec2(0.29, 0.63);'
      + '   vec3 t0 = vec3(vSpTg.z, 0.0, vSpTg.w);'
      + '   vec3 Tr = normalize(t0 - Ng * dot(t0, Ng) + vec3(0.0001, 0.0, 0.0));'
      + '   vec3 BrUp = normalize(cross(Tr, Ng));'
      + '   float roadW = clamp(vMt.x, 0.0, 1.0);'
      + '   float bT = clamp(vMt.y, 0.0, 1.0);'
      + '   float rutW = clamp(vMt.z, 0.0, 1.0);'
      + '   float snowW = clamp(vMt.w, 0.0, 1.0);'
      + '   vec4 a1 = texture2D(uTexA, rUv); vec4 an1 = texture2D(uNormA, rUv);'
      + '   vec4 a2 = texture2D(uTexA, rUvM);'
      + '   vec3 rdAlb = a1.rgb * (0.88 + 0.24 * dot(a2.rgb, vec3(0.333)) + (mN2 - 0.5) * 0.10);'
      + '   float rdR = a1.a; vec3 rdN = an1.rgb; roadH = an1.a;'
      + '   if (uHasB > 0.5 && bT > 0.005) {'
      + '     vec4 b1 = texture2D(uTexB, rUv); vec4 bn1 = texture2D(uNormB, rUv);'
      + '     vec4 b2 = texture2D(uTexB, rUvM);'
      + '     vec3 bAlb = b1.rgb * (0.88 + 0.24 * dot(b2.rgb, vec3(0.333)) + (mN2 - 0.5) * 0.10);'
      + '     float bH = bn1.a;'
      + '     float bEff = smoothstep(0.04, 0.96, bT + (bH - roadH) * 0.34 + (mN - 0.5) * 0.18);'
      + '     rdAlb = mix(rdAlb, bAlb, bEff); rdR = mix(rdR, b1.a, bEff); rdN = mix(rdN, bn1.rgb, bEff); roadH = mix(roadH, bH, bEff);'
      + '   }'
      + '   if (snowW > 0.25) rdAlb = mix(rdAlb, rdAlb * 0.93, snowW * 0.65);'
      + '   rdAlb *= uBiomeRoadTint * (1.0 - 0.13 * rutW);'
      + '   rdR = clamp(rdR - 0.12 * rutW, 0.07, 0.97);'
      + '   float lineM = smoothstep(0.925, 0.962, vSpTg.y) * smoothstep(0.28, 0.66, roadH + 0.14);'
      + '   rdAlb = mix(rdAlb, vec3(0.82, 0.81, 0.76), lineM * 0.80);'
      + '   rdR = mix(rdR, 0.74, lineM * 0.55);'
      + '   alb = rdAlb; rough = rdR; nTex = rdN; hgt = roadH; snowEff = snowW; nStr = mix(1.38, 1.15, snowW);'
      + '   Tuse = Tr; Buse = BrUp; wetSusc = clamp(0.38 + min(0.95, vSpTg.x) * 0.85, 0.20, 1.0);'
      + '   if (roadW < 0.995) {'
      + '     vec4 l1 = texture2D(uTexLand, wUv1); vec4 l2 = texture2D(uTexLand, wUv2);'
      + '     vec4 ln1 = texture2D(uNormLand, wUv1); vec4 ln2 = texture2D(uNormLand, wUv2);'
      + '     float lMix = clamp(0.28 + distFade * 0.42 + (mN - 0.5) * 0.28, 0.08, 0.76);'
      + '     vec3 lAlb = mix(l1.rgb, l2.rgb, lMix) * (0.90 + 0.20 * mN2) * uBiomeGrass;'
      + '     float lR = mix(l1.a, l2.a, lMix); vec3 lN = mix(ln1.rgb, ln2.rgb, lMix * 0.75); float lH = mix(ln1.a, ln2.a, lMix);'
      + '     float lSnow = 0.0;'
      + '     if (uSnowSlot > 2.5 && uSnowSlot < 3.5) {'
      + '       lAlb *= 0.92; lSnow = 1.0;'
      + '     } else if (uSnowSlot > 0.5 && uSnowSlot < 2.5 && snowW > 0.02) {'
      + '       vec4 snA = (uSnowSlot < 1.5) ? texture2D(uTexA, wUv1 * 0.92) : texture2D(uTexB, wUv1 * 0.92);'
      + '       vec4 snN = (uSnowSlot < 1.5) ? texture2D(uNormA, wUv1 * 0.92) : texture2D(uNormB, wUv1 * 0.92);'
      + '       float sm = smoothstep(0.08, 0.92, snowW + (snN.a - lH) * 0.28 + (mN - 0.5) * 0.16);'
      + '       lAlb = mix(lAlb, snA.rgb * 0.92, sm); lR = mix(lR, snA.a, sm); lN = mix(lN, snN.rgb, sm); lH = mix(lH, snN.a, sm);'
      + '       lSnow = sm;'
      + '     } else if (uSnowSlot > 3.5 && snowW > 0.04) {'
      + '       float sm = smoothstep(0.12, 0.90, snowW + (mN - 0.5) * 0.22);'
      + '       lAlb = mix(lAlb, vec3(0.84, 0.88, 0.93), sm * 0.88); lR = mix(lR, 0.58, sm); lSnow = sm;'
      + '     }'
      + '     if (slope > 0.05 && roadW < 0.72) {'
      + '       vec4 rk = texture2D(uTexRock, wUv1 * 0.90);'
      + '       float rkE = smoothstep(0.05, 0.22, slope + (mN - 0.5) * 0.07) * (1.0 - roadW * 0.78) * (1.0 - lSnow * 0.55);'
      + '       lAlb = mix(lAlb, rk.rgb * (0.88 + 0.24 * mN2) * uBiomeRock, rkE); lR = mix(lR, rk.a, rkE);'
      + '     }'
      + '     float edgeMix = smoothstep(0.05, 0.95, roadW + (roadH - lH) * 0.32 + (mN - 0.5) * 0.14);'
      + '     alb = mix(lAlb, rdAlb, edgeMix); rough = mix(lR, rdR, edgeMix); hgt = mix(lH, roadH, edgeMix);'
      + '     vec3 NwL = rNormWorld(lN, Ng, Tw, BwUp, mix(1.05, 1.15, lSnow));'
      + '     vec3 NwR = rNormWorld(rdN, Ng, Tr, BrUp, nStr);'
      + '     vec3 Nbl = normalize(mix(NwL, NwR, edgeMix));'
      + '     Tuse = vec3(0.0); Buse = Nbl;'
      + '     snowEff = mix(lSnow, snowW, edgeMix);'
      + '     wetSusc = mix(mix(0.42, 0.12, lSnow), wetSusc, edgeMix);'
      + '   }'
      + ' }'
      + ' vec3 N = (length(Tuse) > 0.5) ? rNormWorld(nTex, Ng, Tuse, Buse, nStr) : Buse;'
      + ' vec3 col = alb * vC * aoVert;'
      // Dynamische Regennaesse & organische Pfuetzen (kein Schnee-Verdunkeln)
      + ' float pNoise = rNoise(wUv * 2.1 + 5.3) * 0.65 + rNoise(wUv * 5.7 - 3.1) * 0.35;'
      + ' float isRd = clamp(vMt.x, 0.0, 1.0);'
      + ' float rutP = (uLandMode < 0.5) ? vMt.z : 0.0;'
      + ' float tunSun = (uLandMode < 0.5) ? smoothstep(0.22, 0.68, vC.g) : 1.0;'
      + ' float fordW = (uLandMode < 0.5) ? clamp(vSpTg.x - 1.0, 0.0, 1.0) : 0.0;'
      + ' float wetMask = max(regen, fordW) * (1.0 - snowEff * 0.85);'
      + ' float puddle = smoothstep(0.56 - rutP * 0.16 - isRd * 0.04 - fordW * 0.22, 0.72 - rutP * 0.12 - fordW * 0.16, pNoise + (0.5 - hgt) * 0.25) * wetMask * (0.28 + 0.72 * isRd);'
      + ' col *= (1.0 - wetMask * 0.24 * wetSusc - puddle * 0.14);'
      + ' rough = mix(rough, max(0.09, rough * 0.42), wetMask * 0.75);'
      + ' rough = mix(rough, 0.055, puddle);'
      + ' N = normalize(mix(N, Ng, puddle * 0.90));'
      // Gerichtetes Sonnenlicht + Himmel-/Boden-Hemisphaere + Schattenmap
      + ' vec3 L = normalize(vec3(0.35, 0.90, 0.25));'
      + ' vec3 V = normalize(vV.xyz);'
      + ' vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' float wrapN = clamp((dot(N, L) + 0.24) / 1.24, 0.0, 1.0);'
      + ' float diffT = mix(ndl, wrapN, snowEff * 0.42 + (1.0 - isRd) * 0.18);'
      + ' float shF = 1.0;'
      + (qual ? ' if (schatt > 0.5 && vsp.x > 0.0 && vsp.x < 1.0 && vsp.y > 0.0 && vsp.y < 1.0 && vsp.z > 0.0 && vsp.z <= 1.0) {'
        + ' HP float sBias = max(bias * 2.2, bias * 5.0 * (1.0 - max(dot(Ng, L), 0.0)));'
        + ' HP float b = vsp.z - sBias; float s = ' + vfSchattenWeich('biasPixel', 2.4, gl) + '; shF = mix(1.0, 0.46, s); }' : '')
      + ' vec3 skyAmb = mix(nebel, vec3(0.76, 0.86, 1.0), 0.52);'
      + ' shF *= tunSun;'
      + ' vec3 hemi = mix(vec3(0.30, 0.32, 0.33), skyAmb * 0.90, 0.5 + 0.5 * N.y);'
      + ' vec3 lit = col * (hemi * 0.54 + sonne * (diffT * 0.78 * shF));'
      // Rauheitsgesteuertes Specular + Fresnel-Himmelreflexion (Pfuetzen/Eis/feuchter Asphalt)
      + ' float smoothK = 1.0 - rough;'
      + ' float specPow = 6.0 + smoothK * smoothK * 110.0;'
      + ' float specStr = (0.04 + 0.56 * smoothK * smoothK) * mix(0.65, 1.0, isRd);'
      + ' float nh = max(dot(N, H), 0.0);'
      + ' float spec = pow(nh, specPow) * specStr * shF * (0.25 + 0.75 * ndl);'
      + ' float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);'
      + ' float reflStr = (0.03 + 0.62 * smoothK * smoothK + puddle * 0.68) * mix(0.45, 1.0, isRd + snowEff * 0.20);'
      + ' lit += sonne * vec3(1.0, 0.97, 0.90) * spec + skyAmb * (fres * reflStr * 0.48);'
      // Feines Schneekristall-Glitzern im direkten Sonnenlicht (keine grossen Pixelquadrate)
      + ' if (snowEff > 0.35 && isRd < 0.8) {'
      + '   float spk = step(0.985, rHash(floor(wUv * 380.0) + floor(V.xz * 48.0))) * ndl * shF * snowEff;'
      + '   lit += sonne * spk * 0.24;'
      + ' }'
      + ' float fog = clamp((vV.w - 260.0) / 1450.0, 0.0, 1.0);'
      + ' float sd = ' + (qual ? 'vsp.w' : 'vSd') + ';'
      + ' lit = mix(lit, mix(nebel * uBiomeFog, dunst * uBiomeFog, sd * sd), fog);'
      + ' float gEff = clamp(min(0.90, vSpTg.x) + fordW * 0.65 + puddle * 0.75 + wetMask * 0.30, 0.0, 0.90);'
      + ' float aOut = maske > 0.0 ? 1.0 - clamp(gEff * maske, 0.0, 0.32) : 1.0;'
      + ' gl_FragColor = vec4(lit, aOut); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'aug', 'uTexA', 'uNormA', 'uTexB', 'uNormB', 'uTexLand', 'uNormLand', 'uTexRock',
      'uLandMode', 'uHasB', 'uSnowSlot', 'uBiomeGrass', 'uBiomeRock', 'uBiomeRoadTint', 'uBiomeFog',
      'nebel', 'dunst', 'sonne', 'maske', 'regen',
      'schM', 'sch', 'schatt', 'bias', 'biasPixel'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u, qual,
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'),
      an: gl.getAttribLocation(p, 'n'), ac: gl.getAttribLocation(p, 'c'),
      asp: gl.getAttribLocation(p, 'sp'), amt: gl.getAttribLocation(p, 'mt'),
      atg: gl.getAttribLocation(p, 'tg'),
      pv: new Float32Array(16), schM16: new Float32Array(16),
    };
  }

  function vfRallyeBaumProg(gl) {
    const p = gl.createProgram();
    const vs = 'attribute vec3 p; attribute vec2 uv; attribute vec3 c; uniform mat4 m; uniform vec3 aug;'
      + 'varying vec2 vuv; varying vec3 vc; varying float vd; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vc = c; vd = gl_Position.w;'
      + ' vec2 dd = p.xz - aug.xz; vsd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = 'precision mediump float; varying vec2 vuv; varying vec3 vc; varying float vd; varying float vsd;'
      + 'uniform sampler2D tx; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne;'
      + 'void main(){ vec4 t = texture2D(tx, vuv); if (t.a < 0.45) discard;'
      + ' vec3 c = t.rgb * vc * sonne; float f = clamp((vd - 260.0) / 1450.0, 0.0, 1.0);'
      + ' gl_FragColor = vec4(mix(c, mix(nebel, dunst, vsd * vsd), f), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'aug', 'tx', 'nebel', 'dunst', 'sonne'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), ac: gl.getAttribLocation(p, 'c'),
      pv: new Float32Array(16),
    };
  }

  function vfRallyeWasserProg(gl) {
    const p = gl.createProgram();
    const vs = 'attribute vec3 p; attribute vec2 uv; attribute vec4 c;'
      + 'uniform mat4 m; uniform vec3 aug;'
      + 'varying vec3 vw; varying vec2 vuv; varying vec4 vc; varying float vd; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vuv = uv; vc = c; vd = gl_Position.w;'
      + ' vec2 dd = p.xz - aug.xz; vsd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = 'precision mediump float;'
      + 'varying vec3 vw; varying vec2 vuv; varying vec4 vc; varying float vd; varying float vsd;'
      + 'uniform vec3 aug; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform float uTime;'
      + 'void main(){'
      + ' vec2 q1 = vw.xz * 0.42 + vec2(uTime * 1.15, uTime * 0.38);'
      + ' vec2 q2 = vw.xz * 0.86 - vec2(uTime * 0.65, uTime * 1.05);'
      + ' float w1 = sin(q1.x) * cos(q1.y) + 0.55 * sin(q2.x + q2.y);'
      + ' float w2 = cos(q1.y * 1.3 - q2.x) + 0.50 * sin(q2.y * 1.6 - q1.x);'
      + ' vec3 N = normalize(vec3(w1 * 0.085, 1.0, w2 * 0.085));'
      + ' vec3 V = normalize(aug - vw);'
      + ' vec3 L = normalize(vec3(0.35, 0.90, 0.25));'
      + ' vec3 H = normalize(L + V);'
      + ' float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);'
      + ' vec3 skyCol = mix(nebel, vec3(0.74, 0.86, 1.0), 0.52) * max(0.35, sonne.g);'
      + ' float foam = smoothstep(0.78, 0.98, abs(w1 * 0.55 + w2 * 0.45)) * 0.22;'
      + ' vec3 base = vc.rgb * (0.42 + 0.58 * sonne) + vec3(foam);'
      + ' float spec = pow(max(dot(N, H), 0.0), 96.0) * 1.35;'
      + ' vec3 col = mix(base, skyCol, clamp(fres * 0.88, 0.0, 0.92)) + sonne * vec3(1.0, 0.97, 0.90) * spec;'
      + ' float fog = clamp((vd - 260.0) / 1450.0, 0.0, 1.0);'
      + ' col = mix(col, mix(nebel, dunst, vsd * vsd), fog);'
      + ' gl_FragColor = vec4(col, vc.a * (0.64 + 0.34 * fres)); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'aug', 'nebel', 'dunst', 'sonne', 'uTime'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), ac: gl.getAttribLocation(p, 'c'),
      pv: new Float32Array(16),
    };
  }

  function vfRallyeFlashProg(gl) {
    const p = gl.createProgram();
    const vs = 'attribute vec3 p; attribute vec2 uv; attribute float a; uniform mat4 m;'
      + 'varying vec2 vuv; varying float va;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; va = a; }';
    const fs = 'precision mediump float; varying vec2 vuv; varying float va;'
      + 'void main(){ vec2 d = vuv * 2.0 - 1.0; float r = length(d);'
      + ' float core = exp(-r * r * 14.0);'
      + ' float halo = exp(-r * 3.8) * 0.55;'
      + ' float star = max(exp(-abs(d.y) * 18.0 - abs(d.x) * 2.2), exp(-abs(d.x) * 18.0 - abs(d.y) * 2.2)) * 0.72;'
      + ' float k = clamp((core + halo + star) * va * smoothstep(1.0, 0.72, r), 0.0, 1.0);'
      + ' if (k < 0.01) discard;'
      + ' gl_FragColor = vec4(vec3(1.0, 0.98, 0.92), k); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return {
      p, u: { m: gl.getUniformLocation(p, 'm') },
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), aa: gl.getAttribLocation(p, 'a'),
      pv: new Float32Array(16),
    };
  }

  function vfRallyeGlbProg(gl) {
    const p = gl.createProgram();
    const gl2 = vfGlIst2(gl);
    const hasDeriv = gl2 || !!gl.getExtension('OES_standard_derivatives');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv;'
      + 'uniform mat4 m; uniform mat4 w; uniform mat3 nM; uniform vec3 aug;'
      + 'varying vec3 vw; varying vec3 vn; varying vec2 vuv; varying float vd; varying float vsd;'
      + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vw = q.xyz; vn = normalize(nM * n); vuv = uv; vd = gl_Position.w;'
      + ' vec2 dd = q.xz - aug.xz; vsd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = (hasDeriv && !gl2 ? '#extension GL_OES_standard_derivatives : enable\n' : '')
      + 'precision mediump float;'
      + 'varying vec3 vw; varying vec3 vn; varying vec2 vuv; varying float vd; varying float vsd;'
      + 'uniform vec3 aug; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform float uNacht;'
      + 'uniform sampler2D uBase; uniform sampler2D uOrm; uniform sampler2D uNorm; uniform sampler2D uEmis; uniform float uHasEmis;'
      + (hasDeriv
        ? 'vec3 glbNorm(vec3 N, vec3 pos, vec2 uv, vec3 mapN){'
          + ' vec3 dp1 = dFdx(pos); vec3 dp2 = dFdy(pos); vec2 duv1 = dFdx(uv); vec2 duv2 = dFdy(uv);'
          + ' vec3 dp2p = cross(dp2, N); vec3 dp1p = cross(N, dp1);'
          + ' vec3 T = dp2p * duv1.x + dp1p * duv2.x; vec3 B = dp2p * duv1.y + dp1p * duv2.y;'
          + ' float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);'
          + ' vec3 tN = mapN * 2.0 - 1.0; tN.xy *= 0.85;'
          + ' return normalize(T * (tN.x * invmax) + B * (tN.y * invmax) + N * tN.z); }'
        : '')
      + 'void main(){'
      + ' vec4 base = texture2D(uBase, vuv); if (base.a < 0.35) discard;'
      + ' vec3 orm = texture2D(uOrm, vuv).rgb;'
      + ' float ao = clamp(orm.r, 0.25, 1.0); float rough = clamp(orm.g, 0.08, 0.98); float metal = clamp(orm.b, 0.0, 1.0);'
      + ' vec3 Ng = normalize(vn);'
      + (hasDeriv ? ' vec3 N = glbNorm(Ng, vw, vuv, texture2D(uNorm, vuv).rgb);' : ' vec3 N = Ng;')
      + ' vec3 V = normalize(aug - vw);'
      + ' vec3 L = normalize(vec3(0.35, 0.90, 0.25));'
      + ' vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' vec3 skyAmb = mix(nebel, vec3(0.76, 0.86, 1.0), 0.50);'
      + ' vec3 hemi = mix(vec3(0.24, 0.25, 0.26), skyAmb * 0.92, 0.5 + 0.5 * N.y);'
      + ' vec3 diffCol = base.rgb * (1.0 - metal * 0.85);'
      + ' vec3 lit = diffCol * ao * (hemi * 0.56 + sonne * (ndl * 0.84));'
      + ' float sm = 1.0 - rough; float spPow = 8.0 + sm * sm * 96.0;'
      + ' vec3 f0 = mix(vec3(0.04), base.rgb, metal);'
      + ' float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);'
      + ' vec3 specCol = mix(f0, vec3(1.0), fres * (0.25 + 0.65 * sm));'
      + ' lit += sonne * specCol * pow(max(dot(N, H), 0.0), spPow) * (0.12 + 0.85 * sm * sm) * (0.25 + 0.75 * ndl);'
      + ' lit += skyAmb * specCol * (fres * (0.08 + 0.45 * sm * sm) * ao);'
      + ' if (uHasEmis > 0.5) { vec3 em = texture2D(uEmis, vuv).rgb; lit += em * (0.45 + 1.35 * uNacht); }'
      + ' float fog = clamp((vd - 260.0) / 1450.0, 0.0, 1.0);'
      + ' lit = mix(lit, mix(nebel, dunst, vsd * vsd), fog);'
      + ' gl_FragColor = vec4(lit, 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    ['m', 'w', 'nM', 'aug', 'nebel', 'dunst', 'sonne', 'uNacht', 'uBase', 'uOrm', 'uNorm', 'uEmis', 'uHasEmis'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), auv: gl.getAttribLocation(p, 'uv'),
      pv: new Float32Array(16), w16: new Float32Array(16), n9: new Float32Array(9),
    };
  }

  const VF_RALLYE_GLB_PFAD = 'img/deko/rallye/';
  const VF_RALLYE_GLB_META = {
    alpenhaus:    { hw: 4.9, hd: 3.9, hh: 3.6 },
    scheune:      { hw: 5.5, hd: 3.8, hh: 3.2 },
    mittelmeer:   { hw: 4.1, hd: 3.6, hh: 4.2 },
    bruecke_holz: { hw: 0.5, hd: 6.0, hh: 1.6 },
    bogen_sektor: { hw: 9.2, hd: 1.2, hh: 3.6 },
    zelt_service: { hw: 2.3, hd: 2.3, hh: 1.7 },
  };
  function vfRallyeGlbLaden(gl, S, id) {
    if (!S || !gl || gl.isContextLost()) return null;
    if (!S.glbs) S.glbs = {};
    if (S.glbs[id]) return S.glbs[id];
    const entry = { id, ready: false, loading: true, failed: false, prims: [], texs: [] };
    S.glbs[id] = entry;
    if (typeof fetch !== 'function') { entry.loading = false; entry.failed = true; return entry; }
    fetch(VF_RALLYE_GLB_PFAD + id + '.glb').then((res) => (res.ok ? res.arrayBuffer() : null)).then((ab) => {
      entry.loading = false;
      if (!ab || gl.isContextLost() || (S.gl && S.gl !== gl)) { entry.failed = true; return; }
      const dv = new DataView(ab);
      if (ab.byteLength < 28 || dv.getUint32(0, true) !== 0x46546C67) { entry.failed = true; return; }
      const jsonLen = dv.getUint32(12, true);
      const jsonTxt = new TextDecoder('utf-8').decode(new Uint8Array(ab, 20, jsonLen));
      const gltf = JSON.parse(jsonTxt);
      const binHdr = 20 + jsonLen;
      const binOff = binHdr + 8;
      const accView = (idx) => {
        const acc = gltf.accessors[idx], bv = gltf.bufferViews[acc.bufferView];
        const off = binOff + (bv.byteOffset || 0) + (acc.byteOffset || 0);
        const compN = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : acc.type === 'VEC4' ? 4 : 1;
        const len = acc.count * compN;
        if (acc.componentType === 5126) return new Float32Array(ab, off, len);
        if (acc.componentType === 5123) return new Uint16Array(ab, off, len);
        if (acc.componentType === 5125) return new Uint32Array(ab, off, len);
        return new Uint8Array(ab, off, len);
      };
      const mkTex = (imgIdx, ph) => {
        const tex = gl.createTexture();
        entry.texs.push(tex);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(ph));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (imgIdx !== undefined && gltf.images && gltf.images[imgIdx]) {
          const imDef = gltf.images[imgIdx], bv = gltf.bufferViews[imDef.bufferView];
          if (bv && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
            const bytes = new Uint8Array(ab, binOff + (bv.byteOffset || 0), bv.byteLength);
            const url = URL.createObjectURL(new Blob([bytes], { type: imDef.mimeType || 'image/jpeg' }));
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => {
              URL.revokeObjectURL(url);
              if (gl.isContextLost() || !gl.isTexture(tex)) return;
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
              gl.generateMipmap(gl.TEXTURE_2D);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            };
            img.onerror = () => URL.revokeObjectURL(url);
            img.src = url;
          }
        }
        return tex;
      };
      const texSrc = (info) => (info && gltf.textures && gltf.textures[info.index] !== undefined ? gltf.textures[info.index].source : undefined);
      const gl2 = vfGlIst2(gl);
      const u32Ok = gl2 || !!gl.getExtension('OES_element_index_uint');
      for (const mesh of (gltf.meshes || [])) {
        for (const pr of (mesh.primitives || [])) {
          const pos = accView(pr.attributes.POSITION);
          const nrm = pr.attributes.NORMAL !== undefined ? accView(pr.attributes.NORMAL) : null;
          const uv = pr.attributes.TEXCOORD_0 !== undefined ? accView(pr.attributes.TEXCOORD_0) : null;
          const vCount = pos.length / 3;
          const mat = (pr.material !== undefined && gltf.materials) ? gltf.materials[pr.material] : {};
          const pbr = mat.pbrMetallicRoughness || {};
          const tBase = mkTex(texSrc(pbr.baseColorTexture), [190, 185, 175, 255]);
          const tOrm = mkTex(texSrc(pbr.metallicRoughnessTexture), [255, 212, 0, 255]);
          const tNorm = mkTex(texSrc(mat.normalTexture), [128, 128, 255, 255]);
          const hasEmis = !!(mat.emissiveTexture);
          const tEmis = hasEmis ? mkTex(texSrc(mat.emissiveTexture), [0, 0, 0, 255]) : mkTex(undefined, [0, 0, 0, 255]);
          const idxRaw = pr.indices !== undefined ? accView(pr.indices) : null;
          if (idxRaw && (idxRaw instanceof Uint16Array || u32Ok)) {
            const inter = new Float32Array(vCount * 8);
            for (let i = 0; i < vCount; i++) {
              const o = i * 8;
              inter[o] = pos[i * 3]; inter[o + 1] = pos[i * 3 + 1]; inter[o + 2] = pos[i * 3 + 2];
              inter[o + 3] = nrm ? nrm[i * 3] : 0; inter[o + 4] = nrm ? nrm[i * 3 + 1] : 1; inter[o + 5] = nrm ? nrm[i * 3 + 2] : 0;
              inter[o + 6] = uv ? uv[i * 2] : 0; inter[o + 7] = uv ? uv[i * 2 + 1] : 0;
            }
            const vbo = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
            const ibo = gl.createBuffer();
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxRaw, gl.STATIC_DRAW);
            entry.prims.push({ vbo, ibo, idxN: idxRaw.length, idxType: (idxRaw instanceof Uint32Array) ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, tBase, tOrm, tNorm, tEmis, hasEmis });
          } else {
            const nIdx = idxRaw ? idxRaw.length : vCount;
            const inter = new Float32Array(nIdx * 8);
            for (let k = 0; k < nIdx; k++) {
              const i = idxRaw ? idxRaw[k] : k, o = k * 8;
              inter[o] = pos[i * 3]; inter[o + 1] = pos[i * 3 + 1]; inter[o + 2] = pos[i * 3 + 2];
              inter[o + 3] = nrm ? nrm[i * 3] : 0; inter[o + 4] = nrm ? nrm[i * 3 + 1] : 1; inter[o + 5] = nrm ? nrm[i * 3 + 2] : 0;
              inter[o + 6] = uv ? uv[i * 2] : 0; inter[o + 7] = uv ? uv[i * 2 + 1] : 0;
            }
            const vbo = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
            entry.prims.push({ vbo, ibo: null, idxN: nIdx, idxType: 0, tBase, tOrm, tNorm, tEmis, hasEmis });
          }
        }
      }
      entry.ready = entry.prims.length > 0;
    }).catch(() => { entry.loading = false; entry.failed = true; });
    return entry;
  }

  function vfRallyeGlbMalen(gl, S, pv, auge, fog, dunst, sonne, nachtF, R, eb) {
    const GP = S.glbProg;
    if (!GP) return;
    // Instanzen nach GLB-ID gruppieren (minimiert Shader-/Texturwechsel auf 1x je Asset-Typ)
    const buckets = {};
    let total = 0;
    R.chunks.forEach((ch) => {
      if (!ch.glbs || !ch.glbs.length) return;
      for (let i = 0; i < ch.glbs.length; i++) {
        const inst = ch.glbs[i];
        const dx = inst.x - auge[0], dz = inst.z - auge[2];
        if (dx * dx + dz * dz > 740 * 740) continue;
        const r = inst.rad || 16;
        if (eb && !vfBoxImFrustum(eb, [inst.x - r, inst.y - 4, inst.z - r, inst.x + r, inst.y + r * 1.4, inst.z + r])) continue;
        (buckets[inst.id] || (buckets[inst.id] = [])).push(inst);
        total++;
      }
    });
    if (!total) return;
    gl.useProgram(GP.p);
    for (let i = 0; i < 16; i++) GP.pv[i] = pv[i];
    gl.uniformMatrix4fv(GP.u.m, false, GP.pv);
    gl.uniform3f(GP.u.aug, auge[0], auge[1], auge[2]);
    gl.uniform3f(GP.u.nebel, fog[0], fog[1], fog[2]);
    gl.uniform3f(GP.u.dunst, dunst[0], dunst[1], dunst[2]);
    gl.uniform3f(GP.u.sonne, sonne[0], sonne[1], sonne[2]);
    gl.uniform1f(GP.u.uNacht, nachtF);
    gl.uniform1i(GP.u.uBase, 0);
    gl.uniform1i(GP.u.uOrm, 1);
    gl.uniform1i(GP.u.uNorm, 2);
    gl.uniform1i(GP.u.uEmis, 3);
    gl.enableVertexAttribArray(GP.ap);
    gl.enableVertexAttribArray(GP.an);
    gl.enableVertexAttribArray(GP.auv);
    const W = GP.w16, N9 = GP.n9;
    const ids = Object.keys(buckets);
    for (let bi = 0; bi < ids.length; bi++) {
      const id = ids[bi];
      const asset = vfRallyeGlbLaden(gl, S, id);
      if (!asset || !asset.ready) continue;
      const list = buckets[id];
      for (let pi = 0; pi < asset.prims.length; pi++) {
        const pr = asset.prims[pi];
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pr.tBase);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pr.tOrm);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, pr.tNorm);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pr.tEmis);
        gl.uniform1f(GP.u.uHasEmis, pr.hasEmis ? 1.0 : 0.0);
        gl.bindBuffer(gl.ARRAY_BUFFER, pr.vbo);
        gl.vertexAttribPointer(GP.ap, 3, gl.FLOAT, false, 32, 0);
        gl.vertexAttribPointer(GP.an, 3, gl.FLOAT, false, 32, 12);
        gl.vertexAttribPointer(GP.auv, 2, gl.FLOAT, false, 32, 24);
        if (pr.ibo) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pr.ibo);
        for (let ii = 0; ii < list.length; ii++) {
          const it = list[ii];
          const sx = it.sx, sy = it.sy, sz = it.sz;
          W[0] = it.xx * sx; W[1] = 0;  W[2] = it.xz * sx; W[3] = 0;
          W[4] = 0;          W[5] = sy; W[6] = 0;          W[7] = 0;
          W[8] = it.zx * sz; W[9] = 0;  W[10] = it.zz * sz; W[11] = 0;
          W[12] = it.x;      W[13] = it.y; W[14] = it.z;    W[15] = 1;
          const isx = 1 / (sx || 1), isy = 1 / (sy || 1), isz = 1 / (sz || 1);
          N9[0] = it.xx * isx; N9[1] = 0;   N9[2] = it.xz * isx;
          N9[3] = 0;           N9[4] = isy; N9[5] = 0;
          N9[6] = it.zx * isz; N9[7] = 0;   N9[8] = it.zz * isz;
          gl.uniformMatrix4fv(GP.u.w, false, W);
          gl.uniformMatrix3fv(GP.u.nM, false, N9);
          if (pr.ibo) gl.drawElements(gl.TRIANGLES, pr.idxN, pr.idxType, 0);
          else gl.drawArrays(gl.TRIANGLES, 0, pr.idxN);
        }
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    for (let u = 3; u >= 0; u--) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.disableVertexAttribArray(GP.ap);
    gl.disableVertexAttribArray(GP.an);
    gl.disableVertexAttribArray(GP.auv);
  }

  function vfRallyeResInit(gl, qual) {
    let prog = vfU3RallyeStart(gl);   // v2.0.8 (Ultra): 60t-ultra-rallye.js, braucht nur die Eisrisse
    const neu = !!prog;
    if (!prog) try { prog = vfRallyeTerrainProg(gl, !!qual); }
    catch (e) { prog = vfRallyeTerrainProg(gl, false); }
    const aniso = qual ? 8 : 4;
    const loadPair = (base, albPh) => neu ? { alb: null, nrm: null } : ({
      alb: vfRallyeWebpTexLaden(gl, VF_RALLYE_TEX_PFAD + base + '.webp', true, true, null, { placeholder: albPh, aniso }),
      nrm: vfRallyeWebpTexLaden(gl, VF_RALLYE_TEX_PFAD + base + '_n.webp', true, true, null, { placeholder: [128, 128, 255, 128], aniso }),
    });
    const texSurf = VF_RALLYE_TEX_BASES.map((base, i) => {
      const s = VF_RALLYE_SURFACES[i] || VF_RALLYE_SURFACES[1];
      const ph = [Math.round(s.roadCol[0] * 255), Math.round(s.roadCol[1] * 255), Math.round(s.roadCol[2] * 255), Math.round((1 - s.glanz * 0.5) * 255)];
      return loadPair(base, ph);
    });
    const texWiese = loadPair('wiese', [72, 92, 42, 220]);
    const texFels = loadPair('fels', [84, 83, 79, 205]);
    let wasserProg = null, flashProg = null, glbProg = null;
    try { wasserProg = vfRallyeWasserProg(gl); } catch (e) { /* optional */ }
    try { flashProg = vfRallyeFlashProg(gl); } catch (e) { /* optional */ }
    try { glbProg = vfRallyeGlbProg(gl); } catch (e) { /* optional */ }
    return {
      gl,
      prog,
      baumProg: vfRallyeBaumProg(gl),
      wasserProg,
      flashProg,
      glbProg,
      glbs: {},
      flashBuf: null,
      texSurf,
      texWiese,
      texFels,
      texKies: texSurf[1].alb,
      texEis: neu ? vfRallyeWebpTexLaden(gl, VF_RALLYE_TEX_PFAD + 'eis.webp', true, true, null, { placeholder: [140, 180, 208, 255], aniso }) : null,
      texBaum: vfRallyeWebpTexLaden(gl, 'img/baeume/lowpoly/baum.webp', false, true),
    };
  }

  // Schmaler, knickfreier Querschnitts-Streifen je Stuetzpunkt (15 Spalten, max |q| = h+5.8 < R_min = 17.6):
  //   0:-(h+5.8 Schuerze)  1:-(h+5.0)  2:-(h+3.6)  3:-(h+2.4)  4:-(h+1.0)  5:-h  6:-0.44h  7:0  8:+0.44h  9:+h  10:+(h+1.0)  11:+(h+2.4)  12:+(h+3.6)  13:+(h+5.0)  14:+(h+5.8 Schuerze)
  function vfRallyeRowVerts(p, sA, sB, baseBlend, chSurfA, chSurfB) {
    const h = p.halb;
    const qs = [-(h + 5.8), -(h + 5.0), -(h + 3.6), -(h + 2.4), -(h + 1.0), -h, -0.44 * h, 0, 0.44 * h, h, h + 1.0, h + 2.4, h + 3.6, h + 5.0, h + 5.8];
    const out = new Array(qs.length);
    const cA = chSurfA || sA, cB = chSurfB || sB;
    const inTrans = sA !== sB && baseBlend > 0.002 && baseBlend < 0.998;
    const mixGeom = vfRallyeSurfMix(sA, sB, baseBlend);
    const midEnv = inTrans ? Math.sin(baseBlend * Math.PI) : 0;
    const tanC = Math.tan(p.camber || 0);
    const tx = p.nx, tz = p.ny;
    for (let j = 0; j < qs.length; j++) {
      const q = qs[j];
      const wx = p.x + p.nx * q, wy = p.y + p.ny * q;
      const isSkirt = (j === 0 || j === 14);
      const sg = q >= 0 ? 1 : -1;
      const wz = isSkirt
        ? (p.z + sg * h * tanC - (mixGeom.snowBank > 0.5 ? 0.25 : 0.55) - (p.ravine || 0) * 6.8)
        : vfRallyeProfilZ(p, q, wx, wy, mixGeom);
      let vb = baseBlend;
      let mix = mixGeom;
      if (inTrans) {
        const p1 = vfRallyeNoise2(wx * 0.55 + 17, wy * 0.55 - 29) - 0.5;
        const p2 = vfRallyeNoise2(wx * 2.1 - 11, wy * 2.1 + 7) - 0.5;
        const laneBias = (j === 6 || j === 8) ? 0.14 : (j <= 2 || j >= 12) ? -0.10 : 0.0;
        vb = vfRallyeSmooth(Math.max(0, Math.min(1, baseBlend + (p1 * 0.55 + p2 * 0.28 + laneBias) * midEnv)));
        mix = vfRallyeSurfMix(sA, sB, vb);
      }
      // Auf Chunk-Slot-Paar (cA, cB) abbilden:
      let chBlend = 0.0;
      if (cA !== cB) {
        if (vb >= 0.999) chBlend = (sB === cB ? 1.0 : 0.0);
        else if (vb <= 0.001) chBlend = (sA === cB ? 1.0 : 0.0);
        else if (sA === cA && sB === cB) chBlend = vb;
        else if (sA === cB && sB === cA) chBlend = 1.0 - vb;
        else if (sB === cB) chBlend = vb;
        else chBlend = 0.0;
      }
      const u = q * 0.14;
      const v = p.s * VF_RALLYE_MASSSTAB * 0.14;
      const n = vfRallyeNoise2(wx * 1.9, wy * 1.9) - 0.5;
      const asphaltW = (sA.id === 'asphalt' ? (1 - vb) : 0) + (sB.id === 'asphalt' ? vb : 0);
      let roadW = 0.0, rutW = 0.0, edgeLine = 0.0, ao = 1.0;
      let cr = 1.0 + n * 0.06, cg = 1.0 + n * 0.06, cb = 1.0 + n * 0.05;
      let sx = mix.glanz;
      if (j <= 2 || j >= 12) {
        roadW = 0.0; ao = (j === 2 || j === 12) ? 0.88 : 0.94;
        if (mix.snowBank > 0.5) { cr = 0.98; cg = 1.00; cb = 1.03; sx = mix.snowBank * 0.16; }
        else { cr = 0.96 + n * 0.08; cg = 0.99 + n * 0.06; cb = 0.92 + n * 0.05; sx = 0.02; }
      } else if (j === 3 || j === 11) {
        roadW = 0.06; ao = 0.78 + 0.10 * mix.snowBank;
        if (mix.snowBank > 0.5) { cr = 0.95; cg = 0.98; cb = 1.02; sx = 0.12; }
        else { cr = 0.92 + n * 0.07; cg = 0.95 + n * 0.06; cb = 0.88 + n * 0.05; sx = 0.05; }
      } else if (j === 4 || j === 10) {
        roadW = 0.46; ao = 0.90;
        sx = mix.glanz * 0.38;
      } else if (j === 5 || j === 9) {
        roadW = 1.0; ao = 0.96; edgeLine = asphaltW;
        sx = mix.glanz * 0.85;
      } else if (j === 6 || j === 8) {
        roadW = 1.0; rutW = 1.0; ao = 0.98 * (1.0 - Math.min(0.16, (p.rutAmp || 0) * 0.65));
        sx = mix.glanz * 1.15;
      } else {
        roadW = 1.0; rutW = 0.14; ao = 1.0;
        sx = mix.glanz * 0.92;
      }
      // Tunnel-AO ueber vC (Shader drosselt direktes Sonnenlicht ueber smoothstep(0.22,0.68,vc.g)); Furt-Naesse ueber sx > 1.0
      if (p.tunAO !== undefined && p.tunAO < 0.995) ao *= p.tunAO;
      if (p.fordWet > 0.02 && roadW > 0.04) sx = 1.0 + Math.min(1.0, p.fordWet);
      else if (sx > 0.95) sx = 0.95;
      out[j] = {
        x: wx, y: wz, z: wy, u, v, nx: 0, ny: 1, nz: 0,
        r: cr * ao, g: cg * ao, b: cb * ao,
        sx, sy: edgeLine,
        m0: roadW, m1: chBlend, m2: rutW, m3: mix.snowBank,
        tx, tz,
      };
    }
    return out;
  }

  function vfRallyeQuad6(arr, p0, p1, p2, p3, c) {
    const pts = [p0, p1, p2, p0, p2, p3];
    for (let i = 0; i < 6; i++) arr.push(pts[i][0], pts[i][1], pts[i][2], c[0], c[1], c[2]);
  }
  function vfRallyeBox6(arr, cx, cy, cz, fx, fz, rx, rz, hl, hw, hh, cTop, cSide) {
    const p = (sx, sy, sz) => [cx + fx * sz * hl + rx * sx * hw, cy + sy * hh, cz + fz * sz * hl + rz * sx * hw];
    const b0 = p(-1, 0, -1), b1 = p(1, 0, -1), b2 = p(1, 0, 1), b3 = p(-1, 0, 1);
    const t0 = p(-1, 2, -1), t1 = p(1, 2, -1), t2 = p(1, 2, 1), t3 = p(-1, 2, 1);
    vfRallyeQuad6(arr, t0, t1, t2, t3, cTop || cSide);
    vfRallyeQuad6(arr, b0, b1, t1, t0, cSide);
    vfRallyeQuad6(arr, b1, b2, t2, t1, cSide);
    vfRallyeQuad6(arr, b2, b3, t3, t2, cSide);
    vfRallyeQuad6(arr, b3, b0, t0, t3, cSide);
  }
  // Generische 3D-Orientierte Box um Basiszentrum (px, py, pz) mit lokaem Versatz (ox, oy, oz) und Achsen X, Y, Z.
  function vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, ox, oy, oz, hw, hh, hl, cTop, cSide) {
    const cx = px + xx * ox + yx * oy + zx * oz;
    const cy = py + xy * ox + yy * oy + zy * oz;
    const cz = pz + xz * ox + yz * oy + zz * oz;
    const pt = (sx, sy, sz) => [
      cx + xx * sx * hw + yx * sy * hh + zx * sz * hl,
      cy + xy * sx * hw + yy * sy * hh + zy * sz * hl,
      cz + xz * sx * hw + yz * sy * hh + zz * sz * hl,
    ];
    const b0 = pt(-1, -1, -1), b1 = pt(1, -1, -1), b2 = pt(1, -1, 1), b3 = pt(-1, -1, 1);
    const t0 = pt(-1, 1, -1), t1 = pt(1, 1, -1), t2 = pt(1, 1, 1), t3 = pt(-1, 1, 1);
    vfRallyeQuad6(arr, t0, t1, t2, t3, cTop || cSide);
    vfRallyeQuad6(arr, b0, b1, t1, t0, cSide);
    vfRallyeQuad6(arr, b1, b2, t2, t1, cSide);
    vfRallyeQuad6(arr, b2, b3, t3, t2, cSide);
    vfRallyeQuad6(arr, b3, b0, t0, t3, cSide);
  }
  function vfRallyeRotAchsen(rx, ry, rz) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    return [
      cy * cz, cy * sz, -sy,
      sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy,
      cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy,
    ];
  }
  function vfRallyePollerMeshAdd(arr, p) {
    let px = p.x, py = p.cy, pz = p.z;
    let xx = p.rx, xy = 0, xz = p.rz;
    let yx = 0, yy = 1, yz = 0;
    let zx = p.fx, zy = 0, zz = p.fz;
    if (p.hit) {
      const M = vfRallyeRotAchsen(p.angX, p.angY, p.angZ);
      const rot = (vx, vy, vz) => [M[0] * vx + M[3] * vy + M[6] * vz, M[1] * vx + M[4] * vy + M[7] * vz, M[2] * vx + M[5] * vy + M[8] * vz];
      const X = rot(xx, 0, xz), Y = rot(0, 1, 0), Z = rot(zx, 0, zz);
      xx = X[0]; xy = X[1]; xz = X[2];
      yx = Y[0]; yy = Y[1]; yz = Y[2];
      zx = Z[0]; zy = Z[1]; zz = Z[2];
    }
    if (p.typ === 'schnee') {
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, 0, 0, 0.09, 0.68, 0.09, [0.98, 0.42, 0.10], [0.94, 0.34, 0.06]);
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, 0.46, 0, 0.102, 0.11, 0.102, [0.98, 0.98, 0.98], [0.96, 0.96, 0.96]);
    } else if (p.typ === 'leit') {
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, -0.05, 0, 0.09, 0.45, 0.09, [0.92, 0.93, 0.94], [0.92, 0.93, 0.94]);
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, 0.42, 0, 0.096, 0.09, 0.096, [0.12, 0.13, 0.14], [0.14, 0.15, 0.16]);
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, 0.25, 0, 0.10, 0.06, 0.10, [0.95, 0.48, 0.08], [0.95, 0.48, 0.08]);
    } else if (p.typ === 'chevron') {
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, -0.35, 0, 0.10, 0.65, 0.10, [0.25, 0.25, 0.26], [0.25, 0.25, 0.26]);
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, 0.42, 0, 0.92, 0.52, 0.14, [0.88, 0.14, 0.12], [0.88, 0.14, 0.12]);
      for (const ws of [-0.42, 0.42]) {
        vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, ws, 0.44, 0, 0.21, 0.44, 0.16, [0.97, 0.97, 0.97], [0.97, 0.97, 0.97]);
      }
    } else {
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, -0.02, 0, 0.065, 0.52, 0.065, [0.85, 0.80, 0.68], [0.82, 0.77, 0.65]);
      vfRallyeBoxM(arr, px, py, pz, xx, xy, xz, yx, yy, yz, zx, zy, zz, 0, 0.48, 0, 0.074, 0.07, 0.074, [0.90, 0.15, 0.13], [0.90, 0.15, 0.13]);
    }
  }
  // Stehende Poller eines Abschnitts als fester Puffer; liefert die Zahl der Ecken.
  function vfRallyePollerPuffer(gl, ch) {
    const L = ch.poller; let n = 0;
    for (let i = 0; i < L.length; i++) if (!L[i].hit) n++;
    if (ch.polStand === n) return ch.polN;
    const v = [];
    for (let i = 0; i < L.length; i++) if (!L[i].hit) vfRallyePollerMeshAdd(v, L[i]);
    ch.polStand = n; ch.polN = v.length / 6;
    if (!ch.polN) return 0;
    if (!ch.polBuf) ch.polBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ch.polBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    return ch.polN;
  }
  function vfRallyeBandMeshAdd(arr, nodes, phase) {
    if (!nodes || nodes.length < 2) return;
    const hw = 0.075;
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i], b = nodes[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      // Quervektor fuer verdrehtes 3D-Flattern im Wind (leicht seitlich + hoch)
      const twist = (phase || 0) + i * 1.1;
      const px = -dz / len, pz = dx / len;
      const ox = px * Math.sin(twist) * 0.45 * hw;
      const oy = Math.cos(twist * 0.5) * hw;
      const oz = pz * Math.sin(twist) * 0.45 * hw;
      for (let sub = 0; sub < 2; sub++) {
        const t0 = sub * 0.5, t1 = t0 + 0.5;
        const ax = a.x + dx * t0, ay = a.y + dy * t0, az = a.z + dz * t0;
        const bx = a.x + dx * t1, by = a.y + dy * t1, bz = a.z + dz * t1;
        const c = ((i * 2 + sub) & 1) === 0 ? [0.93, 0.12, 0.10] : [0.97, 0.97, 0.97];
        const p0 = [ax - ox, ay - oy, az - oz];
        const p1 = [bx - ox, by - oy, bz - oz];
        const p2 = [bx + ox, by + oy, bz + oz];
        const p3 = [ax + ox, ay + oy, az + oz];
        vfRallyeQuad6(arr, p0, p1, p2, p3, c);
      }
    }
  }
  function vfRallyePollerTon(R, typ) {
    try {
      if (!R || (typeof soundEnabled !== 'undefined' && !soundEnabled)) return;
      if (typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return;
      const now = audioCtx.currentTime;
      if (R.pollerTonAt && now - R.pollerTonAt < 0.065) return;
      R.pollerTonAt = now;
      if (rallyTon(typ)) return;   // v2.1.9 (80k): Holz, Band und Blech aus Aufnahmen
      const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
      if (typ === 'band') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
        g.gain.setValueAtTime(0.06, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      } else if (typ === 'chevron') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.165);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(92, now + 0.11);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
      }
      osc.connect(g); g.connect(tonZiel('chassis'));
      osc.start(now); osc.stop(now + 0.17);
    } catch (e) { /* ohne */ }
  }
  function vfRallyeRock6(arr, cx, cy, cz, rad, c) {
    const pts = [
      [cx, cy + rad * 0.9, cz],
      [cx - rad, cy - rad * 0.1, cz - rad * 0.4],
      [cx + rad * 0.8, cy - rad * 0.1, cz - rad * 0.7],
      [cx + rad * 0.9, cy - rad * 0.1, cz + rad * 0.6],
      [cx - rad * 0.7, cy - rad * 0.1, cz + rad * 0.8],
    ];
    const tris = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1]];
    for (let i = 0; i < tris.length; i++) {
      const k = 0.82 + 0.08 * i;
      for (let j = 0; j < 3; j++) {
        const pt = pts[tris[i][j]];
        arr.push(pt[0], pt[1], pt[2], c[0] * k, c[1] * k, c[2] * k);
      }
    }
  }
  function vfRallyeBaumAdd(arr, cx, cy, cz, w, h, fichte, c) {
    const u0 = fichte ? 0.004 : 0.504, u1 = fichte ? 0.496 : 0.996;
    const angles = [0, 1.0472, 2.0944];
    for (let k = 0; k < angles.length; k++) {
      const a = angles[k], dx = Math.cos(a) * w * 0.5, dz = Math.sin(a) * w * 0.5;
      const sh = 0.85 + 0.15 * k;
      const r = c[0] * sh, g = c[1] * sh, b = c[2] * sh;
      const x0 = cx - dx, z0 = cz - dz, x1 = cx + dx, z1 = cz + dz, y0 = cy - 0.15, y1 = cy + h;
      arr.push(
        x0, y0, z0, u0, 1.0, r * 0.80, g * 0.80, b * 0.80,
        x1, y0, z1, u1, 1.0, r * 0.80, g * 0.80, b * 0.80,
        x1, y1, z1, u1, 0.0, r * 1.12, g * 1.12, b * 1.12,
        x0, y0, z0, u0, 1.0, r * 0.80, g * 0.80, b * 0.80,
        x1, y1, z1, u1, 0.0, r * 1.12, g * 1.12, b * 1.12,
        x0, y1, z0, u0, 0.0, r * 1.12, g * 1.12, b * 1.12
      );
    }
  }

  function vfRallyePlankeRegel(p0, p1, m, cid) {
    const dh = Math.atan2(Math.sin((p1.h - p0.h) * Math.PI / 180), Math.cos((p1.h - p0.h) * Math.PI / 180));
    const eng = Math.abs(dh) > 0.025;
    const isBridge = (p0.isBridge || 0) > 0.5;
    const isTunnel = (p0.isTunnel || 0) > 0;
    if (isBridge || isTunnel) {
      return { dh, eng, hatPlanke: true, sides: [-1, 1], isBridge, isTunnel: p0.isTunnel || 0 };
    }
    const dropL = p0.sideHL !== undefined && p0.sideHL < -0.25;
    const dropR = p0.sideHR !== undefined && p0.sideHR < -0.25;
    const hatBase = m.hasGuardrail > 0.55 || (m.hasGuardrail > 0.12 && eng && m.snowBank < 0.35 && (cid & 1) === 1);
    if (!hatBase && !dropL && !dropR) return { dh, eng, hatPlanke: false, sides: null, isBridge: false, isTunnel: 0 };
    let L = false, R = false;
    if (hatBase) {
      const sgn = m.hasGuardrail > 0.55 ? 0 : -Math.sign(dh);
      if (sgn <= 0) L = true;
      if (sgn >= 0) R = true;
    }
    if (dropL) L = true;
    if (dropR) R = true;
    const sides = (L && R) ? [-1, 1] : L ? [-1] : [1];
    return { dh, eng, hatPlanke: true, sides, isBridge: false, isTunnel: 0 };
  }
  function vfRallyeHatPlanke(R, idx, sg) {
    if (!R || !R.pts || idx < 0 || idx >= R.pts.length - 1) return false;
    const p0 = R.pts[idx], bit = sg < 0 ? 1 : 2;
    if (p0.plankeFertig) return !!(p0.planke & bit);
    const sA = VF_RALLYE_SURFACES[p0.surfA] || VF_RALLYE_SURFACES[1];
    const sB = VF_RALLYE_SURFACES[p0.surfB] || sA;
    const mix = vfRallyeSurfMix(sA, sB, p0.blend);
    const reg = vfRallyePlankeRegel(p0, R.pts[idx + 1], mix, Math.floor(idx / VF_RALLYE_CHUNK_N));
    return !!(reg.hatPlanke && reg.sides && reg.sides.indexOf(sg) >= 0);
  }
  function vfRallyeWaterQuad(arr, p0, p1, p2, p3, u0, v0, u1, v1, col, a0, a1) {
    const c0 = col[0], c1 = col[1], c2 = col[2];
    arr.push(
      p0[0], p0[1], p0[2], u0, v0, c0, c1, c2, a0,
      p1[0], p1[1], p1[2], u1, v0, c0, c1, c2, a0,
      p2[0], p2[1], p2[2], u1, v1, c0, c1, c2, a1,
      p0[0], p0[1], p0[2], u0, v0, c0, c1, c2, a0,
      p2[0], p2[1], p2[2], u1, v1, c0, c1, c2, a1,
      p3[0], p3[1], p3[2], u0, v1, c0, c1, c2, a1
    );
  }
  function vfRallyeZuschauerAdd(propVerts, flashes, x, y, z, fx, fz, rx, rz, s, rng) {
    const jacken = [
      [0.86, 0.16, 0.14], [0.14, 0.44, 0.84], [0.94, 0.72, 0.12],
      [0.16, 0.64, 0.34], [0.92, 0.42, 0.12], [0.88, 0.88, 0.90], [0.22, 0.24, 0.30],
    ];
    const jc = jacken[Math.floor(rng() * jacken.length)];
    const hose = [0.14 + rng() * 0.08, 0.16 + rng() * 0.10, 0.22 + rng() * 0.14];
    const haut = [0.84, 0.66, 0.54];
    const hS = 0.88 + rng() * 0.22;
    vfRallyeBox6(propVerts, x, y, z, fx, fz, rx, rz, 0.24, 0.26, 0.72 * hS, hose, hose);
    vfRallyeBox6(propVerts, x, y + 1.44 * hS, z, fx, fz, rx, rz, 0.28, 0.36, 0.62 * hS, jc, [jc[0] * 0.86, jc[1] * 0.86, jc[2] * 0.86]);
    vfRallyeBox6(propVerts, x, y + 2.68 * hS, z, fx, fz, rx, rz, 0.20, 0.20, 0.24 * hS, haut, [haut[0] * 0.9, haut[1] * 0.9, haut[2] * 0.9]);
    if (rng() < 0.38) {
      flashes.push({ x, y: y + 2.48 * hS, z, s, phase: rng() * 6.28, period: 1.05 + rng() * 1.45 });
    }
  }
  function vfRallyeTunnelPortalAdd(propVerts, p, style, isExit) {
    const h = p.halb + 1.55, H = 7.6, t = 1.65;
    const fS = isExit ? -1 : 1;
    const fx = p.fx * fS, fz = p.fy * fS, rx = p.nx, rz = p.ny;
    const stone = style === 'gallery' ? [0.56, 0.55, 0.52] : [0.46, 0.45, 0.44];
    const dark = [0.34, 0.34, 0.33];
    const y0 = p.z - 0.8;
    vfRallyeBox6(propVerts, p.x - rx * (h + 1.0), y0, p.y - rz * (h + 1.0), fx, fz, rx, rz, t, 1.15, H * 0.5 + 0.6, stone, dark);
    vfRallyeBox6(propVerts, p.x + rx * (h + 1.0), y0, p.y + rz * (h + 1.0), fx, fz, rx, rz, t, 1.15, H * 0.5 + 0.6, stone, dark);
    vfRallyeBox6(propVerts, p.x, y0 + H + 0.2, p.y, fx, fz, rx, rz, t + 0.25, h + 2.35, 1.15, stone, dark);
    for (const sg of [-1, 1]) {
      const wx = p.x + rx * sg * (h + 0.15) - fx * (t + 0.08);
      const wz = p.y + rz * sg * (h + 0.15) - fz * (t + 0.08);
      for (let k = 0; k < 4; k++) {
        const wc = (k & 1) === 0 ? [0.95, 0.78, 0.12] : [0.14, 0.14, 0.15];
        vfRallyeBox6(propVerts, wx, y0 + 1.0 + k * 0.85, wz, fx, fz, rx, rz, 0.16, 0.28, 0.38, wc, wc);
      }
    }
    const lx = p.x - fx * (t + 0.22), lz = p.y - fz * (t + 0.22);
    vfRallyeBox6(propVerts, lx, y0 + H + 0.5, lz, fx, fz, rx, rz, 0.16, 0.72, 0.36, [0.18, 0.86, 0.34], [0.12, 0.72, 0.24]);
  }
  // BESTELLT (22.12.2026): "Es sollte trotzdem noch flüssig laufen." v2.0.8: Abschnitte und Landkacheln entstehen in kleinen
  // Schritten (Generatoren). So baut die Fahrt den naechsten Abschnitt im Voraus ueber viele Bilder verteilt (vfRallyeVorausSchritt)
  // statt bis zu 70 ms in einem einzigen Bild. Das Ergebnis ist dasselbe.
  function vfRallyeFertig(g) { let r; do r = g.next(); while (!r.done); return r.value; }
  function vfRallyeChunkBauen(R, gl, cid) { return vfRallyeFertig(vfRallyeChunkSchritte(R, gl, cid)); }
  function* vfRallyeChunkSchritte(R, gl, cid) {
    const i0 = cid * VF_RALLYE_CHUNK_N;
    const i1 = (cid + 1) * VF_RALLYE_CHUNK_N;
    vfRallyeVorausBauen(R, (i1 + 10) * VF_RALLYE_DS_M);
    const P = R.pts;
    if (i1 >= P.length) return null;

    const rows = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let chSurfA = P[i0].surfA, chSurfB = P[i0].surfB;
    let minSnow = 1, maxSnow = 0;
    for (let i = i0; i <= i1; i++) {
      const p = P[i];
      if (p.blend < 0.998 && p.surfA !== p.surfB) { chSurfA = p.surfA; chSurfB = p.surfB; }
      const sAi = VF_RALLYE_SURFACES[p.surfA] || VF_RALLYE_SURFACES[1];
      const sBi = VF_RALLYE_SURFACES[p.surfB] || sAi;
      const sn = sAi.snowBank * (1 - p.blend) + sBi.snowBank * p.blend;
      if (sn < minSnow) minSnow = sn;
      if (sn > maxSnow) maxSnow = sn;
    }
    if (chSurfA === chSurfB && P[i1].surfB !== chSurfA) {
      chSurfB = P[i1].surfB;
    }
    const chSAObj = VF_RALLYE_SURFACES[chSurfA] || VF_RALLYE_SURFACES[1];
    const chSBObj = VF_RALLYE_SURFACES[chSurfB] || chSAObj;
    const pMid = P[Math.min(i1, i0 + (VF_RALLYE_CHUNK_N >> 1))];
    const chBiome = vfRallyeBiomeMix(pMid.biomeA !== undefined ? pMid.biomeA : 1, pMid.biomeB !== undefined ? pMid.biomeB : 1, pMid.biomeBlend !== undefined ? pMid.biomeBlend : 1);
    for (let i = i0; i <= i1; i++) {
      const p = P[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      const sA = VF_RALLYE_SURFACES[p.surfA] || VF_RALLYE_SURFACES[1];
      const sB = VF_RALLYE_SURFACES[p.surfB] || sA;
      const mix = vfRallyeSurfMix(sA, sB, p.blend);
      rows.push({ verts: vfRallyeRowVerts(p, sA, sB, p.blend, chSAObj, chSBObj), p, mix });
      if ((i & 3) === 3) yield;
    }
    const cols = rows[0].verts.length;
    for (let r = 0; r < rows.length; r++) {
      const rM = rows[Math.max(0, r - 1)].verts, rP = rows[Math.min(rows.length - 1, r + 1)].verts;
      const rv = rows[r].verts;
      for (let c = 0; c < cols; c++) {
        const cL = rv[Math.max(0, c - 1)], cR = rv[Math.min(cols - 1, c + 1)];
        const cB = rM[c], cF = rP[c];
        const ux = cR.x - cL.x, uy = cR.y - cL.y, uz = cR.z - cL.z;
        const vx = cF.x - cB.x, vy = cF.y - cB.y, vz = cF.z - cB.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1;
        rv[c].nx = nx / nl; rv[c].ny = ny / nl; rv[c].nz = nz / nl;
      }
      if ((r & 7) === 7) yield;
    }

    const vLen = (rows.length - 1) * (cols - 1) * 6 * VF_RALLYE_TER_FLOATS;
    const tArr = new Float32Array(vLen);
    let ptr = 0;
    const pushV = (v) => {
      tArr[ptr++] = v.x; tArr[ptr++] = v.y; tArr[ptr++] = v.z;
      tArr[ptr++] = v.u; tArr[ptr++] = v.v;
      tArr[ptr++] = v.nx; tArr[ptr++] = v.ny; tArr[ptr++] = v.nz;
      tArr[ptr++] = v.r; tArr[ptr++] = v.g; tArr[ptr++] = v.b;
      tArr[ptr++] = v.sx; tArr[ptr++] = v.sy;
      tArr[ptr++] = v.m0; tArr[ptr++] = v.m1; tArr[ptr++] = v.m2; tArr[ptr++] = v.m3;
      tArr[ptr++] = v.tx; tArr[ptr++] = v.tz;
    };
    for (let r = 0; r < rows.length - 1; r++) {
      const aRow = rows[r].verts, bRow = rows[r + 1].verts;
      for (let c = 0; c < cols - 1; c++) {
        const A = aRow[c], B = aRow[c + 1], C = bRow[c + 1], D = bRow[c];
        pushV(A); pushV(B); pushV(C);
        pushV(A); pushV(C); pushV(D);
      }
      if ((r & 7) === 7) yield;
    }

    let guardIt = 0;
    while (R.curY >= minY - 110 && guardIt++ < 80) {
      vfRallyeVorausBauen(R, R.curS + 120);
      yield;
    }
    const chunkSegs = vfRallyeCollectSegs(R.pts, minX - 100, maxX + 100, minY - 100, maxY + 100);

    const propVerts = [], baumVerts = [], poller = [], baender = [], wasserVerts = [], kollBoxen = [], glbs = [], flashes = [], bildFootprints = [];
    const foto = vfU3RallyeFoto(R), baeume = [], felsVerts = [];
    const neuLicht = !!(R.res && R.res.prog && R.res.prog.u3 && vfU3FarbProg(gl));
    const bandBau = { '-1': null, '1': null };
    const bandFlush = (sgStr) => {
      const cur = bandBau[sgStr];
      bandBau[sgStr] = null;
      if (!cur || cur.nodes.length < 3) return;
      for (let k = 0; k < cur.nodes.length; k++) {
        if (k === 0 || k === cur.nodes.length - 1 || k % 3 === 0) {
          const nd = cur.nodes[k];
          const pf = {
            typ: 'pfahl', s: nd.s, x: nd.origX, y: nd.baseY, cy: nd.baseY + 0.52, z: nd.origZ,
            fx: nd.fx, fz: nd.fz, rx: nd.rx, rz: nd.rz, hh: 0.52, rad: 0.14,
            hit: false, vx: 0, vy: 0, vz: 0, angX: 0, angY: 0, angZ: 0, wx: 0, wy: 0, wz: 0, groundY: nd.baseY,
          };
          nd.postRef = pf;
          nd.pinned = true;
          poller.push(pf);
        }
      }
      let restLen = 0;
      for (let k = 0; k < cur.nodes.length - 1; k++) {
        restLen += Math.hypot(cur.nodes[k + 1].x - cur.nodes[k].x, cur.nodes[k + 1].z - cur.nodes[k].z);
      }
      baender.push({
        nodes: cur.nodes,
        segRest: restLen / Math.max(1, cur.nodes.length - 1),
        minS: cur.nodes[0].s,
        maxS: cur.nodes[cur.nodes.length - 1].s,
      });
    };
    const rng = vfRallyePrng((R.seed ^ Math.imul(cid + 1, 2654435761)) >>> 0);
    const qualMul = (typeof VF !== 'undefined' && VF && VF.ultra) ? 1.0 : (VF && VF.grafik ? 0.80 : 0.52);
    const sChunk0 = P[i0].s, sChunk1 = P[i1].s;
    const rowAtS = (sTarget) => {
      const idx = Math.max(0, Math.min(rows.length - 1, Math.round((sTarget - sChunk0) / VF_RALLYE_DS_M)));
      return rows[idx];
    };
    const inBildFootprint = (wx, wz, pad) => {
      for (let k = 0; k < bildFootprints.length; k++) {
        const bf = bildFootprints[k];
        if (Math.hypot(wx - bf.x, wz - bf.z) < bf.r + (pad || 0)) return true;
      }
      return false;
    };

    // 1. Sektor- / Zeitkontrolle-Tor + Service-Zelt + Zuschauer
    if (R.sektoren) {
      for (let si = 0; si < R.sektoren.length; si++) {
        const sec = R.sektoren[si];
        if (sec.s < sChunk0 || sec.s >= sChunk1) continue;
        const rw = rowAtS(sec.s), p = rw.p;
        const sxG = (p.halb + 1.65) / 7.4, syG = 1.48, szG = VF_RALLYE_MASSSTAB;
        glbs.push({ id: 'bogen_sektor', x: p.x, y: p.z - 0.15, z: p.y, xx: p.nx, xz: p.ny, zx: -p.fx, zz: -p.fy, sx: sxG, sy: syG, sz: szG, rad: 22 });
        for (const sg of [-1, 1]) {
          const px = p.x + p.nx * sg * (p.halb + 2.05), pz = p.y + p.ny * sg * (p.halb + 2.05);
          kollBoxen.push({ x: px, y: pz, fx: p.fx, fy: p.fy, rx: p.nx, ry: p.ny, hl: 1.5, hw: 1.15, s: p.s, art: 'tor' });
          bildFootprints.push({ x: px, z: pz, r: 5.5 });
        }
        const sgZ = (si & 1) === 0 ? 1 : -1;
        const qZ = sgZ * (p.halb + 7.8);
        const zxW = p.x + p.nx * qZ - p.fx * 9.0, zzW = p.y + p.ny * qZ - p.fy * 9.0;
        const gIdxS = i0 + Math.round((sec.s - sChunk0) / VF_RALLYE_DS_M);
        if (vfRallyeMinClearance(chunkSegs, zxW, zzW, gIdxS) >= 4.4) {
          const lsZ = vfRallyeLandSample(R, zxW, zzW, chunkSegs);
          if (Math.abs(lsZ.y - p.z) < 4.0) {
            const xxB = sgZ > 0 ? -p.fx : p.fx, xzB = sgZ > 0 ? -p.fy : p.fy;
            const zxB = sgZ > 0 ? -p.nx : p.nx, zzB = sgZ > 0 ? -p.ny : p.ny;
            glbs.push({ id: 'zelt_service', x: zxW, y: lsZ.y - 0.12, z: zzW, xx: xxB, xz: xzB, zx: zxB, zz: zzB, sx: VF_RALLYE_MASSSTAB, sy: VF_RALLYE_MASSSTAB, sz: VF_RALLYE_MASSSTAB, rad: 12 });
            kollBoxen.push({ x: zxW, y: zzW, fx: p.fx, fy: p.fy, rx: p.nx, ry: p.ny, hl: 4.1, hw: 4.1, s: p.s, art: 'haus' });
            bildFootprints.push({ x: zxW, z: zzW, r: 8.5 });
          }
        }
        for (const sg of [-1, 1]) {
          for (let zk = 0; zk < 4; zk++) {
            const qS = sg * (p.halb + 3.6 + rng() * 1.8), fOff = -10 + zk * 4.5 + (rng() - 0.5) * 1.5;
            const sxW = p.x + p.nx * qS + p.fx * fOff, szW = p.y + p.ny * qS + p.fy * fOff;
            const ls = vfRallyeLandSample(R, sxW, szW, chunkSegs);
            if (ls.eMin >= 2.8 && Math.abs(ls.y - p.z) < 3.4 && !inBildFootprint(sxW, szW, 0.8)) {
              vfRallyeZuschauerAdd(propVerts, flashes, sxW, ls.y, szW, p.fx, p.fy, p.nx, p.ny, p.s, rng);
            }
          }
        }
      }
    }

    // 2. Schikanen (alternierende Strohballen + Reifenstapel + Kollisionsboxen, garantiert >= 6.2 u Durchfahrt)
    if (R.chicanes) {
      for (let ci = 0; ci < R.chicanes.length; ci++) {
        const chn = R.chicanes[ci];
        if (chn.s1 < sChunk0 || chn.s0 >= sChunk1) continue;
        const locs = [
          { s: chn.s0 + (chn.s1 - chn.s0) * 0.22, sg: chn.entryDir || 1 },
          { s: chn.s0 + (chn.s1 - chn.s0) * 0.78, sg: -(chn.entryDir || 1) },
        ];
        for (let li = 0; li < locs.length; li++) {
          const lc = locs[li];
          if (lc.s < sChunk0 || lc.s >= sChunk1) continue;
          const rw = rowAtS(lc.s), p = rw.p, sg = lc.sg;
          const bw = Math.min(2.6, Math.max(1.8, p.halb * 0.36));
          const qC = sg * (p.halb - bw + 0.55);
          const bx = p.x + p.nx * qC, bz = p.y + p.ny * qC;
          const by = vfRallyeProfilZ(p, qC, bx, bz, rw.mix);
          vfRallyeBox6(propVerts, bx, by, bz, p.fx, p.fy, p.nx, p.ny, 1.35, bw, 0.88, [0.84, 0.72, 0.34], [0.74, 0.62, 0.26]);
          vfRallyeBox6(propVerts, bx - p.fx * 1.15, by + 0.02, bz - p.fy * 1.15, p.fx, p.fy, p.nx, p.ny, 0.55, bw * 0.92, 0.56, [0.88, 0.14, 0.12], [0.88, 0.14, 0.12]);
          vfRallyeBox6(propVerts, bx - p.fx * 1.15, by + 1.14, bz - p.fy * 1.15, p.fx, p.fy, p.nx, p.ny, 0.52, bw * 0.88, 0.42, [0.95, 0.95, 0.95], [0.92, 0.92, 0.92]);
          kollBoxen.push({ x: bx, y: bz, fx: p.fx, fy: p.fy, rx: p.nx, ry: p.ny, hl: 1.75, hw: bw + 0.15, s: p.s, art: 'schikane' });
        }
      }
    }

    // 3. Dorf-Durchfahrten (regionale AAA-Haeuser alpenhaus / scheune / mittelmeer)
    if (R.doerfer) {
      for (let di = 0; di < R.doerfer.length; di++) {
        const dorf = R.doerfer[di];
        if (dorf.s1 < sChunk0 || dorf.s0 > sChunk1) continue;
        const bmD = VF_RALLYE_BIOMES[dorf.biomeIdx] || chBiome;
        const bList = (bmD && bmD.buildings && bmD.buildings.length) ? bmD.buildings : ['alpenhaus'];
        for (let r = 2; r < rows.length - 3; r += 10) {
          const p = rows[r].p;
          if (p.s < dorf.s0 + 6 || p.s > dorf.s1 - 6 || p.isBridge || p.isTunnel) continue;
          const gIdx = i0 + r;
          for (const sg of [-1, 1]) {
            if (rng() > 0.76) continue;
            const bId = bList[Math.floor(rng() * bList.length)];
            const meta = VF_RALLYE_GLB_META[bId] || { hw: 4.5, hd: 3.8, hh: 3.5 };
            const hwU = meta.hw * VF_RALLYE_MASSSTAB, hdU = meta.hd * VF_RALLYE_MASSSTAB;
            const qH = sg * (p.halb + hdU + 3.6 + rng() * 1.4);
            const hx = p.x + p.nx * qH, hz = p.y + p.ny * qH;
            if (inBildFootprint(hx, hz, hwU + 2.5)) continue;
            if (vfRallyeMinClearance(chunkSegs, hx, hz, gIdx) < hdU + 2.8) continue;
            const cOk = vfRallyeMinClearance(chunkSegs, hx + p.fx * hwU - p.nx * sg * hdU, hz + p.fy * hwU - p.ny * sg * hdU, gIdx) >= 2.2
              && vfRallyeMinClearance(chunkSegs, hx - p.fx * hwU - p.nx * sg * hdU, hz - p.fy * hwU - p.ny * sg * hdU, gIdx) >= 2.2;
            if (!cOk) continue;
            const lsH = vfRallyeLandSample(R, hx, hz, chunkSegs);
            if (Math.abs(lsH.y - p.z) > 4.2) continue;
            const xxB = sg > 0 ? -p.fx : p.fx, xzB = sg > 0 ? -p.fy : p.fy;
            const zxB = sg > 0 ? -p.nx : p.nx, zzB = sg > 0 ? -p.ny : p.ny;
            glbs.push({ id: bId, x: hx, y: Math.min(lsH.y, p.z + 0.5) - 0.35, z: hz, xx: xxB, xz: xzB, zx: zxB, zz: zzB, sx: VF_RALLYE_MASSSTAB, sy: VF_RALLYE_MASSSTAB, sz: VF_RALLYE_MASSSTAB, rad: Math.hypot(hwU, hdU) + 4 });
            kollBoxen.push({ x: hx, y: hz, fx: p.fx, fy: p.fy, rx: p.nx, ry: p.ny, hl: hwU * 0.92, hw: hdU * 0.92, s: p.s, art: 'haus' });
            bildFootprints.push({ x: hx, z: hz, r: Math.max(hwU, hdU) + 4.5 });
          }
        }
      }
    }

    // 4. Holz-Bruecken-Truss-GLBs
    if (R.bruecken) {
      for (let bi = 0; bi < R.bruecken.length; bi++) {
        const br = R.bruecken[bi];
        if (br.s1 < sChunk0 || br.s0 > sChunk1 || br.style !== 'holz') continue;
        const nMod = Math.max(2, Math.round((br.s1 - br.s0) / 11.5));
        const modLenM = (br.s1 - br.s0) / nMod;
        const szM = (modLenM / 12.0) * VF_RALLYE_MASSSTAB;
        for (let mi = 0; mi < nMod; mi++) {
          const sMid = br.s0 + (mi + 0.5) * modLenM;
          if (sMid < sChunk0 || sMid >= sChunk1) continue;
          const rw = rowAtS(sMid), p = rw.p;
          for (const sg of [-1, 1]) {
            const qP = sg * (p.halb + 1.52);
            glbs.push({
              id: 'bruecke_holz', x: p.x + p.nx * qP, y: p.z - 0.10, z: p.y + p.ny * qP,
              xx: p.nx, xz: p.ny, zx: -p.fx, zz: -p.fy,
              sx: VF_RALLYE_MASSSTAB, sy: VF_RALLYE_MASSSTAB, sz: szM, rad: modLenM * VF_RALLYE_MASSSTAB + 5,
            });
          }
        }
      }
    }

    // 5. Tunnel- & Galerie-Portale
    if (R.tunnels) {
      for (let ti = 0; ti < R.tunnels.length; ti++) {
        const tn = R.tunnels[ti];
        if (tn.s0 >= sChunk0 && tn.s0 < sChunk1) vfRallyeTunnelPortalAdd(propVerts, rowAtS(tn.s0).p, tn.style, false);
        if (tn.s1 >= sChunk0 && tn.s1 < sChunk1) vfRallyeTunnelPortalAdd(propVerts, rowAtS(tn.s1).p, tn.style, true);
      }
    }

    const inDorfS = (s) => {
      if (!R.doerfer) return false;
      for (let i = 0; i < R.doerfer.length; i++) if (s >= R.doerfer[i].s0 && s <= R.doerfer[i].s1) return true;
      return false;
    };
    const brueckeAtS = (s) => {
      if (!R.bruecken) return null;
      for (let i = 0; i < R.bruecken.length; i++) if (s >= R.bruecken[i].s0 && s <= R.bruecken[i].s1) return R.bruecken[i];
      return null;
    };
    const fordAtS = (s) => {
      if (!R.fords) return null;
      for (let i = 0; i < R.fords.length; i++) if (s >= R.fords[i].s0 && s <= R.fords[i].s1) return R.fords[i];
      return null;
    };

    for (let r = 0; r < rows.length - 1; r++) {
      yield;
      const rw = rows[r], nw = rows[r + 1];
      const p0 = rw.p, p1 = nw.p, m = rw.mix;
      const gIdx = i0 + r;
      const reg = vfRallyePlankeRegel(p0, p1, m, cid);
      const dh = reg.dh, eng = reg.eng, hatPlanke = reg.hatPlanke;
      const isBr = reg.isBridge, isTun = reg.isTunnel;
      const inFord = (p0.fordDepth || 0) > 0.01;
      const inDorf = inDorfS(p0.s);
      p0.planke = 0; p0.plankeFertig = true;

      if (isBr) {
        p0.planke = 3;
        const brObj = brueckeAtS(p0.s);
        const isStein = brObj && brObj.style === 'stein';
        const deckCol = isStein ? [0.46, 0.44, 0.41] : [0.34, 0.25, 0.17];
        const curbCol = isStein ? [0.58, 0.56, 0.52] : [0.40, 0.29, 0.19];
        for (const sg of [-1, 1]) {
          const q0 = sg * (p0.halb + 0.95), q1 = sg * (p1.halb + 0.95);
          const x0 = p0.x + p0.nx * q0, z0 = p0.y + p0.ny * q0;
          const x1 = p1.x + p1.nx * q1, z1 = p1.y + p1.ny * q1;
          vfRallyeQuad6(propVerts, [x0, p0.z - 1.45, z0], [x1, p1.z - 1.45, z1], [x1, p1.z + 0.18, z1], [x0, p0.z + 0.18, z0], deckCol);
          if (isStein) {
            const qW = sg * (p0.halb + 1.42);
            const wx0 = p0.x + p0.nx * qW, wz0 = p0.y + p0.ny * qW;
            vfRallyeBox6(propVerts, wx0, p0.z - 0.35, wz0, p0.fx, p0.fy, p0.nx, p0.ny, VF_RALLYE_DS * 0.54, 0.42, 0.88, curbCol, [curbCol[0] * 0.82, curbCol[1] * 0.82, curbCol[2] * 0.82]);
          }
        }
        const wyB = p0.z - 4.75, wSpan = 34;
        vfRallyeWaterQuad(wasserVerts,
          [p0.x - p0.nx * wSpan, wyB, p0.y - p0.ny * wSpan],
          [p0.x + p0.nx * wSpan, wyB, p0.y + p0.ny * wSpan],
          [p1.x + p1.nx * wSpan, wyB, p1.y + p1.ny * wSpan],
          [p1.x - p1.nx * wSpan, wyB, p1.y - p1.ny * wSpan],
          0, r * 0.5, 4, (r + 1) * 0.5, [0.14, 0.24, 0.30], 0.86, 0.86
        );
      } else if (isTun > 0) {
        p0.planke = 3;
        const qW0 = p0.halb + 1.50, qW1 = p1.halb + 1.50;
        const wallC = [0.30, 0.30, 0.31], roofC = [0.22, 0.22, 0.24], kerbC = [0.48, 0.47, 0.45];
        if (isTun === 1) {
          const arcAng = [-1.57, -1.18, -0.72, -0.24, 0.24, 0.72, 1.18, 1.57];
          const Hw = 2.8, Ha = 4.6;
          for (const sg of [-1, 1]) {
            const x0 = p0.x + p0.nx * sg * qW0, z0 = p0.y + p0.ny * sg * qW0;
            const x1 = p1.x + p1.nx * sg * qW1, z1 = p1.y + p1.ny * sg * qW1;
            vfRallyeQuad6(propVerts, [x0, p0.z - 0.5, z0], [x1, p1.z - 0.5, z1], [x1, p1.z + Hw, z1], [x0, p0.z + Hw, z0], wallC);
            vfRallyeBox6(propVerts, x0 - p0.nx * sg * 0.22, p0.z - 0.1, z0 - p0.ny * sg * 0.22, p0.fx, p0.fy, p0.nx, p0.ny, VF_RALLYE_DS * 0.52, 0.26, 0.22, kerbC, kerbC);
          }
          for (let ai = 0; ai < arcAng.length - 1; ai++) {
            const a0 = arcAng[ai], a1 = arcAng[ai + 1];
            const qa0 = Math.sin(a0), ya0 = Hw + Math.cos(a0) * Ha;
            const qa1 = Math.sin(a1), ya1 = Hw + Math.cos(a1) * Ha;
            const cA = (ai === 3) ? [0.20, 0.20, 0.22] : roofC;
            vfRallyeQuad6(propVerts,
              [p0.x + p0.nx * qa0 * qW0, p0.z + ya0, p0.y + p0.ny * qa0 * qW0],
              [p1.x + p1.nx * qa0 * qW1, p1.z + ya0, p1.y + p1.ny * qa0 * qW1],
              [p1.x + p1.nx * qa1 * qW1, p1.z + ya1, p1.y + p1.ny * qa1 * qW1],
              [p0.x + p0.nx * qa1 * qW0, p0.z + ya1, p0.y + p0.ny * qa1 * qW0],
              cA
            );
          }
          if (r % 4 === 2) {
            vfRallyeBox6(propVerts, p0.x, p0.z + Hw + Ha - 0.35, p0.y, p0.fx, p0.fy, p0.nx, p0.ny, 0.72, 0.45, 0.12, [1.0, 0.84, 0.48], [1.0, 0.78, 0.38]);
          }
        } else {
          const vSg = p0.valleySide || 1, mSg = -vSg, H = 6.9;
          const mx0 = p0.x + p0.nx * mSg * qW0, mz0 = p0.y + p0.ny * mSg * qW0;
          const mx1 = p1.x + p1.nx * mSg * qW1, mz1 = p1.y + p1.ny * mSg * qW1;
          const vx0 = p0.x + p0.nx * vSg * qW0, vz0 = p0.y + p0.ny * vSg * qW0;
          const vx1 = p1.x + p1.nx * vSg * qW1, vz1 = p1.y + p1.ny * vSg * qW1;
          vfRallyeQuad6(propVerts, [mx0, p0.z - 0.6, mz0], [mx1, p1.z - 0.6, mz1], [mx1, p1.z + H, mz1], [mx0, p0.z + H, mz0], [0.42, 0.41, 0.39]);
          vfRallyeQuad6(propVerts, [mx0, p0.z + H, mz0], [mx1, p1.z + H, mz1], [vx1, p1.z + H - 0.55, vz1], [vx0, p0.z + H - 0.55, vz0], [0.36, 0.36, 0.35]);
          vfRallyeQuad6(propVerts, [vx0, p0.z + H - 0.55, vz0], [vx1, p1.z + H - 0.55, vz1], [vx1, p1.z + H + 0.55, vz1], [vx0, p0.z + H + 0.55, vz0], [0.54, 0.53, 0.50]);
          vfRallyeQuad6(propVerts, [vx0, p0.z - 0.4, vz0], [vx1, p1.z - 0.4, vz1], [vx1, p1.z + 1.15, vz1], [vx0, p0.z + 1.15, vz0], [0.56, 0.55, 0.52]);
          if (r % 3 === 0) {
            vfRallyeBox6(propVerts, vx0, p0.z - 0.4, vz0, p0.fx, p0.fy, p0.nx, p0.ny, 0.52, 0.48, H * 0.5, [0.58, 0.57, 0.54], [0.48, 0.47, 0.45]);
          }
        }
      } else if (hatPlanke) {
        const sides = reg.sides;
        for (let si = 0; si < sides.length; si++) {
          const sg = sides[si], qOff = sg * (p0.halb + 1.45);
          const x0 = p0.x + p0.nx * qOff, z0 = p0.y + p0.ny * qOff;
          const x1 = p1.x + p1.nx * qOff, z1 = p1.y + p1.ny * qOff;
          if (vfRallyeMinClearance(chunkSegs, x0, z0, gIdx) < 0.65 || vfRallyeMinClearance(chunkSegs, x1, z1, gIdx) < 0.65) continue;
          p0.planke |= (sg < 0 ? 1 : 2);
          const y0 = vfRallyeProfilZ(p0, qOff, x0, z0, m);
          const y1 = vfRallyeProfilZ(p1, qOff, x1, z1, nw.mix);
          const railCol = eng && r % 2 === 0 ? [0.85, 0.20, 0.16] : [0.76, 0.78, 0.80];
          if (neuLicht) vfU3Planke(propVerts, x0, y0, z0, x1, y1, z1, -sg * p0.nx, -sg * p0.ny, 0.45, 1.15, 0.15, eng && r % 2 === 0 ? [0.62, 0.10, 0.08] : null);
          else vfRallyeQuad6(propVerts, [x0, y0 + 0.45, z0], [x1, y1 + 0.45, z1], [x1, y1 + 1.15, z1], [x0, y0 + 1.15, z0], railCol);
          if (r % 3 === 0) vfRallyeBox6(propVerts, x0, y0, z0, p0.fx, p0.fy, p0.nx, p0.ny, 0.12, 0.12, 0.60, [0.35, 0.36, 0.38], [0.30, 0.31, 0.33]);
        }
      }

      if (inFord) {
        const fd = fordAtS(p0.s);
        const wZ = (fd && fd.waterZ !== undefined) ? fd.waterZ : (p0.z + 0.18);
        const wCol = (fd && fd.col) || [0.16, 0.24, 0.28];
        const a0 = vfRallyeSmooth((p0.fordDepth || 0) / 0.18), a1 = vfRallyeSmooth((p1.fordDepth || 0) / 0.18);
        const qW = p0.halb + 16.0;
        vfRallyeWaterQuad(wasserVerts,
          [p0.x - p0.nx * qW, wZ, p0.y - p0.ny * qW],
          [p0.x + p0.nx * qW, wZ, p0.y + p0.ny * qW],
          [p1.x + p1.nx * qW, wZ, p1.y + p1.ny * qW],
          [p1.x - p1.nx * qW, wZ, p1.y - p1.ny * qW],
          0, r * 0.4, 3.2, (r + 1) * 0.4, wCol, a0 * 0.88, a1 * 0.88
        );
        if (r % 3 === 0) {
          for (const sg of [-1, 1]) {
            const qM = sg * (p0.halb + 1.35);
            vfRallyeBox6(propVerts, p0.x + p0.nx * qM, wZ - 0.3, p0.y + p0.ny * qM, p0.fx, p0.fy, p0.nx, p0.ny, 0.11, 0.11, 0.85, [0.92, 0.18, 0.14], [0.94, 0.94, 0.94]);
          }
        }
      }

      if (inDorf && !isBr && !isTun && !inFord && !hatPlanke && (r % 2 === 0)) {
        for (const sg of [-1, 1]) {
          const qM = sg * (p0.halb + 2.15);
          const mx = p0.x + p0.nx * qM, mz = p0.y + p0.ny * qM;
          if (vfRallyeMinClearance(chunkSegs, mx, mz, gIdx) >= 1.6) {
            const my = vfRallyeProfilZ(p0, qM, mx, mz, m);
            vfRallyeBox6(propVerts, mx, my - 0.15, mz, p0.fx, p0.fy, p0.nx, p0.ny, VF_RALLYE_DS * 0.96, 0.32, 0.52, [0.64, 0.60, 0.54], [0.54, 0.50, 0.44]);
          }
        }
      }

      if (p0.dontCut && !isBr && !isTun && !inFord && Math.abs(dh) > 0.022 && r % 5 === 2) {
        const sgIn = Math.sign(dh), qDc = sgIn * (p0.halb + 1.55);
        const dx = p0.x + p0.nx * qDc, dz = p0.y + p0.ny * qDc;
        if (vfRallyeMinClearance(chunkSegs, dx, dz, gIdx) >= 1.2) {
          const dy = vfRallyeProfilZ(p0, qDc, dx, dz, m);
          vfRallyeBox6(propVerts, dx, dy - 0.1, dz, p0.fx, p0.fy, p0.nx, p0.ny, 0.45, 0.42, 0.46, [0.52, 0.50, 0.46], [0.44, 0.42, 0.38]);
        }
      }

      const isSnow = m.hasSnowPoles > 0.35;
      if (!isBr && !isTun && !inFord && ((isSnow && r % 4 === 0) || (!isSnow && r % 5 === 2))) {
        for (const sg of [-1, 1]) {
          const qOff = sg * (p0.halb + 1.25);
          const sx = p0.x + p0.nx * qOff, sz = p0.y + p0.ny * qOff;
          if (vfRallyeMinClearance(chunkSegs, sx, sz, gIdx) < 0.65) continue;
          const sy = vfRallyeProfilZ(p0, qOff, sx, sz, m);
          const hh = isSnow ? 0.68 : 0.52;
          poller.push({
            typ: isSnow ? 'schnee' : 'leit', s: p0.s, x: sx, y: sy, cy: sy + hh, z: sz,
            fx: p0.fx, fz: p0.fy, rx: p0.nx, rz: p0.ny, hh, rad: 0.22,
            hit: false, vx: 0, vy: 0, vz: 0, angX: 0, angY: 0, angZ: 0, wx: 0, wy: 0, wz: 0, groundY: sy,
          });
        }
      }
      if (!isBr && !isTun && !inFord && Math.abs(dh) > 0.036 && r % 4 === 1) {
        const sg = -Math.sign(dh), qOff = sg * (p0.halb + 2.05);
        const cx = p0.x + p0.nx * qOff, cz = p0.y + p0.ny * qOff;
        if (vfRallyeMinClearance(chunkSegs, cx, cz, gIdx) >= 0.65) {
          const cy = vfRallyeProfilZ(p0, qOff, cx, cz, m);
          poller.push({
            typ: 'chevron', s: p0.s, x: cx, y: cy, cy: cy + 1.0, z: cz,
            fx: p0.fx, fz: p0.fy, rx: p0.nx, rz: p0.ny, hh: 0.98, rad: 0.72,
            hit: false, vx: 0, vy: 0, vz: 0, angX: 0, angY: 0, angZ: 0, wx: 0, wy: 0, wz: 0, groundY: cy,
          });
        }
      }
      if (!isBr && !isTun && ((Math.abs(dh) > 0.044 && r % 6 === 3) || (inFord && r % 5 === 2))) {
        const sg = Math.abs(dh) > 0.044 ? -Math.sign(dh) : (r % 2 === 0 ? 1 : -1);
        const sideCheck = sg < 0 ? (p0.sideHL !== undefined ? p0.sideHL : 1) : (p0.sideHR !== undefined ? p0.sideHR : 1);
        if (sideCheck > -0.15) {
          const cntZ = Math.max(2, Math.round(4 * qualMul));
          for (let zk = 0; zk < cntZ; zk++) {
            const qS = sg * (p0.halb + 3.6 + rng() * 1.9), fOff = (zk - cntZ * 0.5) * 1.8 + (rng() - 0.5) * 0.8;
            const sxW = p0.x + p0.nx * qS + p0.fx * fOff, szW = p0.y + p0.ny * qS + p0.fy * fOff;
            const ls = vfRallyeLandSample(R, sxW, szW, chunkSegs);
            if (ls.eMin >= 3.0 && Math.abs(ls.y - p0.z) < 3.4 && !inBildFootprint(sxW, szW, 0.8)) {
              vfRallyeZuschauerAdd(propVerts, flashes, sxW, ls.y, szW, p0.fx, p0.fy, p0.nx, p0.ny, p0.s, rng);
            }
          }
        }
      }
      for (const sg of [-1, 1]) {
        const sgKey = String(sg);
        const curveSide = Math.abs(dh) > 0.018 && sg === -Math.sign(dh);
        const zuschauer = (cid % 2 === 0 && sg === (cid % 4 === 0 ? 1 : -1) && r >= 5 && r <= 19);
        const willBand = !hatPlanke && !isBr && !isTun && !inFord && !inDorf && (curveSide || zuschauer);
        if (willBand && r < rows.length - 2) {
          const qOff = sg * (p0.halb + 1.18);
          const bx = p0.x + p0.nx * qOff, bz = p0.y + p0.ny * qOff;
          if (vfRallyeMinClearance(chunkSegs, bx, bz, gIdx) >= 0.65) {
            const by = vfRallyeProfilZ(p0, qOff, bx, bz, m);
            if (!bandBau[sgKey]) bandBau[sgKey] = { nodes: [] };
            bandBau[sgKey].nodes.push({
              s: p0.s, x: bx, y: by + 0.90, z: bz, origX: bx, origY: by + 0.90, origZ: bz,
              baseY: by, fx: p0.fx, fz: p0.fy, rx: p0.nx, rz: p0.ny,
              vx: 0, vy: 0, vz: 0, pinned: false, postRef: null,
            });
            if (bandBau[sgKey].nodes.length >= 10) bandFlush(sgKey);
          } else if (bandBau[sgKey]) {
            bandFlush(sgKey);
          }
        } else if (bandBau[sgKey]) {
          bandFlush(sgKey);
        }
      }
      if (!isBr && !isTun && rng() < m.rockDens * 0.32 * qualMul) {
        const sg = rng() < 0.5 ? -1 : 1;
        const qOff = sg * (p0.halb + 3.8 + rng() * 14);
        const rx = p0.x + p0.nx * qOff, rz = p0.y + p0.ny * qOff;
        const rSz = 0.8 + rng() * 2.1;
        if (!inBildFootprint(rx, rz, rSz + 1.0)) {
          const ls = vfRallyeLandSample(R, rx, rz, chunkSegs);
          if (ls.eMin >= 3.8 + rSz) {
            const rCol = m.snowBank > 0.5 ? [0.46, 0.50, 0.56] : [0.44 * chBiome.rock[0], 0.43 * chBiome.rock[1], 0.40 * chBiome.rock[2]];
            if (R.res && R.res.prog && R.res.prog.u3) vfU3FelsAdd(felsVerts, rx, ls.y, rz, rSz, m.snowBank, rng);
            else vfRallyeRock6(propVerts, rx, ls.y, rz, rSz, rCol);
          }
        }
      }
      const tMix = chBiome.treeMix || { nadel: 0.65, birke: 0.1, med: 0.0, warm: 0, busch: 0.35, dens: 1.0 };
      const bAnz = isTun ? 0 : Math.round((1 + m.treeDens * 3.2) * (tMix.dens || 1.0) * (inDorf ? 0.45 : 1.0) * qualMul);
      for (let b = 0; b < bAnz; b++) {
        const sg = (b % 2 === 0 ? 1 : -1) * (rng() < 0.15 ? -1 : 1);
        const qOff = sg * (p0.halb + 6.0 + Math.pow(rng(), 0.72) * 52);
        const tx = p0.x + p0.nx * qOff, tz = p0.y + p0.ny * qOff;
        const hoehe = (7.5 + rng() * 10.5) * (0.75 + 0.45 * qualMul);
        const breite = hoehe * (0.42 + rng() * 0.18);
        const fichte = m.snowBank > 0.35 ? (rng() < 0.90) : (rng() < (tMix.nadel !== undefined ? tMix.nadel : 0.60));
        const shade = 0.84 + rng() * 0.30;
        if (inBildFootprint(tx, tz, 2.5)) continue;
        const ls = vfRallyeLandSample(R, tx, tz, chunkSegs);
        if (ls.eMin >= 6.0) {
          const tc = [
            Math.min(1, m.treeTint[0] * chBiome.grass[0] * shade + m.snowBank * 0.10),
            Math.min(1, m.treeTint[1] * chBiome.grass[1] * shade + m.snowBank * 0.10),
            Math.min(1, m.treeTint[2] * chBiome.grass[2] * shade + m.snowBank * 0.12),
          ];
          if (foto) {
            vfU3RallyeBaum(baeume, tx, ls.y, tz, hoehe, fichte, m.snowBank, ls.eMin, rng, tMix);
            if (rng() < (tMix.busch || 0.38)) {
              const bx = tx + (rng() - 0.5) * 9, bz = tz + (rng() - 0.5) * 9;
              if (!inBildFootprint(bx, bz, 1.5)) {
                const lb = vfRallyeLandSample(R, bx, bz, chunkSegs);
                if (lb.eMin >= 4.5) vfU3RallyeBusch(baeume, bx, lb.y, bz, m.snowBank, rng);
              }
            }
          } else vfRallyeBaumAdd(baumVerts, tx, ls.y, tz, breite, hoehe, fichte, tc);
        }
      }
    }
    bandFlush('-1'); bandFlush('1');
    if (baeume.length) yield* vfU3BaumLichtSchritte(baeume);

    const terBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, terBuf);
    gl.bufferData(gl.ARRAY_BUFFER, tArr, gl.STATIC_DRAW);
    let propBuf = null, propN = 0;
    if (propVerts.length) {
      propBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, propBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(propVerts), gl.STATIC_DRAW);
      propN = propVerts.length / 6;
    }
    let baumBuf = null, baumN = 0;
    if (baumVerts.length) {
      baumBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, baumBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(baumVerts), gl.STATIC_DRAW);
      baumN = baumVerts.length / 8;
    }
    let felsBuf = null;
    if (felsVerts.length) { felsBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, felsBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(felsVerts), gl.STATIC_DRAW); }
    let wasserBuf = null, wasserN = 0;
    if (wasserVerts.length) {
      wasserBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, wasserBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(wasserVerts), gl.STATIC_DRAW);
      wasserN = wasserVerts.length / 9;
    }
    return {
      cid, minX, maxX, minY, maxY, b: vfU3RallyeKasten(tArr, vLen),
      surfA: chSurfA, surfB: chSurfB, minSnow, maxSnow,
      biome: { grass: chBiome.grass, rock: chBiome.rock, roadTint: chBiome.roadTint, fogTint: chBiome.fogTint },
      terBuf, terN: vLen / VF_RALLYE_TER_FLOATS, propBuf, propN, baumBuf, baumN,
      poller, baender, baeume, felsBuf, felsN: felsVerts.length / VF_RALLYE_TER_FLOATS,
      wasserBuf, wasserN, kollBoxen, glbs, flashes,
    };
  }

  // Welt-Raum-Terrain-Kachel (64x64 u, 20x20 Zellen, Halo-Normalen fuer nahtlose Kachelgrenzen).
  function vfRallyeLandTileVerts(R, tx, ty) { return vfRallyeFertig(vfRallyeLandTileSchritte(R, tx, ty)); }
  function* vfRallyeLandTileSchritte(R, tx, ty) {
    const N = VF_RALLYE_LAND_N, sz = VF_RALLYE_LAND_SZ, cell = sz / N;
    const x0 = tx * sz, y0 = ty * sz, x1 = x0 + sz, y1 = y0 + sz;
    const segs = vfRallyeCollectSegs(R.pts, x0 - VF_RALLYE_LAND_INF, x1 + VF_RALLYE_LAND_INF, y0 - VF_RALLYE_LAND_INF, y1 + VF_RALLYE_LAND_INF);
    const stride = N + 3;
    const grid = new Array(stride * stride);
    for (let gz = -1; gz <= N + 1; gz++) {
      const wy = y0 + gz * cell;
      for (let gx = -1; gx <= N + 1; gx++) {
        const wx = x0 + gx * cell;
        const v = vfRallyeLandSample(R, wx, wy, segs);
        v.nx = 0; v.ny = 1; v.nz = 0;
        grid[(gz + 1) * stride + (gx + 1)] = v;
      }
      yield;
    }
    for (let gz = 0; gz <= N; gz++) {
      for (let gx = 0; gx <= N; gx++) {
        const c = grid[(gz + 1) * stride + (gx + 1)];
        const cL = grid[(gz + 1) * stride + gx];
        const cR = grid[(gz + 1) * stride + (gx + 2)];
        const cB = grid[gz * stride + (gx + 1)];
        const cF = grid[(gz + 2) * stride + (gx + 1)];
        const ux = cR.x - cL.x, uy = cR.y - cL.y, uz = cR.z - cL.z;
        const vx = cF.x - cB.x, vy = cF.y - cB.y, vz = cF.z - cB.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1;
        c.nx = nx / nl; c.ny = ny / nl; c.nz = nz / nl;
      }
    }
    const verts = [];
    const pushV = (v) => {
      verts.push(
        v.x, v.y, v.z,
        v.u, v.v,
        v.nx, v.ny, v.nz,
        v.r, v.g, v.b,
        v.sx, v.sy,
        0.0, v.snow, v.tCol, v.ditchAO,
        1.0, 0.0
      );
    };
    for (let gz = 0; gz < N; gz++) {
      for (let gx = 0; gx < N; gx++) {
        const A = grid[(gz + 1) * stride + (gx + 1)];
        const B = grid[(gz + 1) * stride + (gx + 2)];
        const C = grid[(gz + 2) * stride + (gx + 2)];
        const D = grid[(gz + 2) * stride + (gx + 1)];
        if (Math.max(A.eMin, B.eMin, C.eMin) >= 1.2) { pushV(A); pushV(B); pushV(C); }
        if (Math.max(A.eMin, C.eMin, D.eMin) >= 1.2) { pushV(A); pushV(C); pushV(D); }
      }
      if ((gz & 3) === 3) yield;
    }
    return new Float32Array(verts);
  }

  function vfRallyeTileBiome(R, tx, ty) {
    const cx = (tx + 0.5) * VF_RALLYE_LAND_SZ, cy = (ty + 0.5) * VF_RALLYE_LAND_SZ;
    const o = vfRallyeProj(R, cx, cy);
    const bm = (o && o.biome) || VF_RALLYE_BIOMES[R.biomeB || 1] || VF_RALLYE_BIOMES[1];
    return { grass: bm.grass, rock: bm.rock, roadTint: bm.roadTint, fogTint: bm.fogTint };
  }
  function vfRallyeLandTileBauen(R, gl, tx, ty) { return vfRallyeLandTilePuffer(gl, tx, ty, vfRallyeLandTileVerts(R, tx, ty), vfRallyeTileBiome(R, tx, ty)); }
  function vfRallyeLandTilePuffer(gl, tx, ty, arr, biome) {
    if (!arr.length) return { tx, ty, buf: null, n: 0, b: null, biome: biome || null };
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return { tx, ty, buf, n: arr.length / VF_RALLYE_TER_FLOATS, b: vfU3RallyeKasten(arr, arr.length), biome: biome || null };
  }
  function vfRallyeChunkFrei(gl, ch) { for (const b of [ch.terBuf, ch.propBuf, ch.baumBuf, ch.felsBuf, ch.polBuf, ch.wasserBuf]) if (b) { vfGl2VaoWeg(gl, b); gl.deleteBuffer(b); } }
  // Landkacheln rund um einen Abschnitt: fn(tx, ty, Schluessel).
  function vfRallyeKachelnVon(ch, fn) {
    const pad = VF_RALLYE_LAND_PAD, sz = VF_RALLYE_LAND_SZ;
    const tx0 = Math.floor((ch.minX - pad) / sz), tx1 = Math.floor((ch.maxX + pad) / sz);
    const ty0 = Math.floor((ch.minY - pad) / sz), ty1 = Math.floor((ch.maxY + pad) / sz);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) fn(tx, ty, tx + ',' + ty);
  }
  // Kausal-Garantie: Vorausbauen bis weit hinter alle aktiven Landschafts-Kacheln (keine spaeteren Kehren tauchen nachtraeglich auf).
  function* vfRallyeWeitSchritte(R, minY) {
    const needY = Math.floor((minY - VF_RALLYE_LAND_PAD) / VF_RALLYE_LAND_SZ) * VF_RALLYE_LAND_SZ - (VF_RALLYE_LAND_INF + 5);
    let guardIt = 0;
    while (R.curY >= needY && guardIt++ < 80) { vfRallyeVorausBauen(R, R.curS + 140); yield; }
  }
  // Der Abschnitt hinter dem letzten sichtbaren, samt seinen Landkacheln: fertig, bevor er gebraucht wird.
  const VF_RALLYE_BAU_MS = 2;   // Rechenzeit je Bild
  function* vfRallyeVorausSchritte(R, gl, B) {
    B.ch = yield* vfRallyeChunkSchritte(R, gl, B.cid);
    if (!B.ch) return;
    yield* vfRallyeWeitSchritte(R, B.ch.minY);
    const L = [];
    vfRallyeKachelnVon(B.ch, (tx, ty, key) => { if (!R.landTiles.has(key)) L.push([tx, ty, key]); });
    for (const [tx, ty, key] of L) { const arr = yield* vfRallyeLandTileSchritte(R, tx, ty); B.kacheln.set(key, vfRallyeLandTilePuffer(gl, tx, ty, arr, vfRallyeTileBiome(R, tx, ty))); yield; }
  }
  function vfRallyeVorausSchritt(R, gl, cid, weg) {
    const t0 = performance.now();
    if (t0 - (R.bauAb || 0) < 4) return;   // Spiegel und Spiegelbilder zeichnen im selben Bild noch einmal
    let B = R.bau;
    if (!B) { B = R.bau = { cid, gl, ch: null, kacheln: new Map(), fertig: false, g: null }; B.g = vfRallyeVorausSchritte(R, gl, B); }
    if (!B.fertig) {
      // Kommt der Bau nicht nach (langsames Geraet, hohes Tempo), bekommt er mehr Zeit.
      const ms = VF_RALLYE_BAU_MS * (B.cid < cid ? 4 : weg > 0.7 ? 2 : 1);
      do { if (B.g.next().done) { B.fertig = true; break; } } while (performance.now() - t0 < ms);
    }
    R.bauAb = performance.now();
  }
  function vfRallyeBauWeg(R) {
    const B = R.bau; R.bau = null;
    if (!B || !B.gl || B.gl.isContextLost()) return;
    if (B.ch) vfRallyeChunkFrei(B.gl, B.ch);
    B.kacheln.forEach((lt) => { if (lt.buf) { vfGl2VaoWeg(B.gl, lt.buf); B.gl.deleteBuffer(lt.buf); } });
  }

  // sanft (waehrend der Fahrt): der naechste Abschnitt entsteht im Voraus in kleinen Schritten. Sonst alles Fehlende sofort.
  function vfRallyeChunksAktualisieren(R, gl, sanft) {
    if (!R.landTiles) R.landTiles = new Map();
    const cidNow = Math.floor((R.idx || 0) / VF_RALLYE_CHUNK_N);
    const keepLo = Math.max(0, cidNow - VF_RALLYE_CHUNKS_HINTEN);
    const keepHi = cidNow + VF_RALLYE_CHUNKS_VOR;
    const anders = () => { R.u3Stand = (R.u3Stand || 0) + 1; };
    R.chunks.forEach((ch, key) => {
      if (key < keepLo || key > keepHi) {
        if (gl && !gl.isContextLost()) vfRallyeChunkFrei(gl, ch);
        R.chunks.delete(key); anders();
      }
    });
    if (R.bau && (R.bau.cid < keepLo || R.bau.cid > keepHi + 1 || R.bau.gl !== gl)) vfRallyeBauWeg(R);
    for (let cid = keepLo; cid <= keepHi; cid++) {
      if (R.chunks.has(cid)) continue;
      const B = R.bau && R.bau.cid === cid ? R.bau : null;
      // Noch nicht fertig, aber weit weg: lieber ein paar Bilder spaeter zeigen als jetzt haengen.
      if (B && !B.fertig && sanft && cid > keepHi - 2) continue;
      if (B && !B.fertig) vfRallyeFertig(B.g);
      const ch = B ? B.ch : vfRallyeChunkBauen(R, gl, cid);
      if (B) { R.bau = null; B.kacheln.forEach((lt, key) => R.landTiles.set(key, lt)); }
      if (ch) { R.chunks.set(cid, ch); anders(); }
    }
    // Welt-Terrain-Kacheln im Korridor rund um die Abschnitte verwalten (nur wenn einer dazukam oder wegfiel).
    if (R.landStand !== R.u3Stand) {
      R.landStand = R.u3Stand;
      let minActiveY = Infinity;
      R.chunks.forEach((ch) => { if (ch.minY < minActiveY) minActiveY = ch.minY; });
      if (minActiveY < Infinity) vfRallyeFertig(vfRallyeWeitSchritte(R, minActiveY));
      const desired = new Set(), keysToBuild = [];
      R.chunks.forEach((ch) => vfRallyeKachelnVon(ch, (tx, ty, key) => {
        if (desired.has(key)) return;
        desired.add(key);
        if (!R.landTiles.has(key)) keysToBuild.push([tx, ty, key]);
      }));
      if (R.bau && R.bau.ch) vfRallyeKachelnVon(R.bau.ch, (tx, ty, key) => desired.add(key));   // braucht der naechste Abschnitt noch
      R.landTiles.forEach((lt, key) => {
        if (!desired.has(key)) {
          if (gl && !gl.isContextLost() && lt.buf) { vfGl2VaoWeg(gl, lt.buf); gl.deleteBuffer(lt.buf); }
          R.landTiles.delete(key);
        }
      });
      for (const [tx, ty, key] of keysToBuild) R.landTiles.set(key, vfRallyeLandTileBauen(R, gl, tx, ty));
    }
    if (sanft && gl) vfRallyeVorausSchritt(R, gl, keepHi + 1, (R.idx || 0) / VF_RALLYE_CHUNK_N - cidNow);
  }

  function vfRallyeMalen(gl, pv, auge) {
    const R = typeof VF !== 'undefined' && VF ? VF.rallye : null;
    if (!R) return;
    if (!R.res || R.res.gl !== gl) R.res = vfRallyeResInit(gl, typeof VF !== 'undefined' && VF && VF.grafik);
    vfRallyeChunksAktualisieren(R, gl, true);
    const S = R.res; let P = S.prog, u = P.u;
    const z = vfTz();
    const fog = R.fogCol || z.horizont;
    const dunst = VF.dunstF || fog;
    const cull = gl.isEnabled(gl.CULL_FACE);
    if (cull) gl.disable(gl.CULL_FACE);

    // 1. Gelaende, Graben, Boeschung und Strasse (Multi-Biom PBR mit Normal-, Roughness- & Hoehenmaps)
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, P.pv);
    gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
    gl.uniform3f(u.nebel, fog[0], fog[1], fog[2]);
    gl.uniform3f(u.dunst, dunst[0], dunst[1], dunst[2]);
    gl.uniform3f(u.sonne, z.sonne[0], z.sonne[1], z.sonne[2]);
    gl.uniform1f(u.maske, (VF.zielFb && !VF.umwPass) ? 0.25 : 0.0);
    gl.uniform1f(u.regen, R.regen || 0.0);
    gl.uniform1i(u.uTexA, 0);
    gl.uniform1i(u.uNormA, 1);
    gl.uniform1i(u.uTexB, 2);
    gl.uniform1i(u.uNormB, 3);
    gl.uniform1i(u.uTexLand, 4);
    gl.uniform1i(u.uNormLand, 5);
    gl.uniform1i(u.uTexRock, 6);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, S.texFels.alb);
    if (P.qual && u.sch) {
      const hatSch = !!(VF.schatte && VF.schM);
      gl.uniform1f(u.schatt, hatSch ? 1 : 0);
      if (hatSch) { for (let i = 0; i < 16; i++) P.schM16[i] = VF.schM[i]; gl.uniformMatrix4fv(u.schM, false, P.schM16); }
      else gl.uniformMatrix4fv(u.schM, false, VF_EINS);
      gl.uniform1i(u.sch, 7);
      gl.uniform1f(u.bias, typeof VF_SCHATTEN_BIAS !== 'undefined' ? VF_SCHATTEN_BIAS : 0.0015);
      gl.uniform1f(u.biasPixel, VF.schatte ? (typeof VF_SCHATTEN_PCF !== 'undefined' ? VF_SCHATTEN_PCF : 1.0) / VF.schatte.size : 0);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, VF.schatte ? VF.schatte.tex : vfGl2LeerSchatten(gl));
    }
    if (P.u3) vfU3RallyeBeginn(gl, P, S, auge, pv);   // v2.0.8 (Ultra): Licht und Kacheln
    const stride = VF_RALLYE_TER_FLOATS * 4;
    const gl2 = vfGlIst2(gl);
    const bindTerAttribs = () => {
      gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(P.auv, 2, gl.FLOAT, false, stride, 12);
      gl.vertexAttribPointer(P.an, 3, gl.FLOAT, false, stride, 20);
      gl.vertexAttribPointer(P.ac, 3, gl.FLOAT, false, stride, 32);
      gl.vertexAttribPointer(P.asp, 2, gl.FLOAT, false, stride, 44);
      gl.vertexAttribPointer(P.amt, 4, gl.FLOAT, false, stride, 52);
      gl.vertexAttribPointer(P.atg, 2, gl.FLOAT, false, stride, 68);
    };
    const drawTerBuf = (buf, n) => {
      if (gl2 && vfGl2VaoHolen(gl, buf, P.p, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        for (const k of ['ap', 'auv', 'an', 'ac', 'asp', 'amt', 'atg']) if (P[k] >= 0) gl.enableVertexAttribArray(P[k]);
        bindTerAttribs();
      })) {
        gl.drawArrays(gl.TRIANGLES, 0, n);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        bindTerAttribs();
        gl.drawArrays(gl.TRIANGLES, 0, n);
      }
    };
    const bindPair = P.u3 ? () => {} : (unitA, pair) => {
      gl.activeTexture(gl.TEXTURE0 + unitA);
      gl.bindTexture(gl.TEXTURE_2D, pair.alb);
      gl.activeTexture(gl.TEXTURE0 + unitA + 1);
      gl.bindTexture(gl.TEXTURE_2D, pair.nrm);
    };
    const ecken = (an) => { if (gl2) return; for (const k of ['ap', 'auv', 'an', 'ac', 'asp', 'amt', 'atg']) if (an) gl.enableVertexAttribArray(P[k]); else gl.disableVertexAttribArray(P[k]); };
    ecken(true);
    const setBiome = (bm) => {
      const bg = bm && bm.grass, br = bm && bm.rock, brd = bm && bm.roadTint, bf = bm && bm.fogTint;
      if (P.u3 && typeof vfU3RallyeBiom === 'function') {
        vfU3RallyeBiom(gl, P, bg, br, brd, bf);
      } else {
        if (u.uBiomeGrass) gl.uniform3f(u.uBiomeGrass, bg ? bg[0] : 1, bg ? bg[1] : 1, bg ? bg[2] : 1);
        if (u.uBiomeRock) gl.uniform3f(u.uBiomeRock, br ? br[0] : 1, br ? br[1] : 1, br ? br[2] : 1);
        if (u.uBiomeRoadTint) gl.uniform3f(u.uBiomeRoadTint, brd ? brd[0] : 1, brd ? brd[1] : 1, brd ? brd[2] : 1);
        if (u.uBiomeFog) gl.uniform3f(u.uBiomeFog, bf ? bf[0] : 1, bf ? bf[1] : 1, bf ? bf[2] : 1);
      }
    };
    setBiome(null);
    // v2.0.14: Abschnitte und Kacheln ausserhalb des Bilds weglassen, von vorn nach hinten zeichnen
    const eb = vfFrustumEbenen(pv);
    // 1a. Strassen- & Bankett-Chunks (jeweils exakt 2 aktive Belaege auf Units 0..3 + Wiese/Schnee auf 4..5)
    gl.uniform1f(u.uLandMode, 0.0);
    let lastA = -1, lastB = -1, lastLandKey = -1;
    vfU3RallyeListe(R.chunks, eb, auge).forEach((ch) => {
      if (!ch.terBuf || !ch.terN) return;
      const sa = ch.surfA | 0, sb = ch.surfB | 0;
      const snowAll = (ch.minSnow || 0) >= 0.5;
      const landKey = snowAll ? 1 : 0;
      if (sa !== lastA) { bindPair(0, S.texSurf[sa] || S.texSurf[1]); lastA = sa; }
      if (sb !== lastB) { bindPair(2, S.texSurf[sb] || S.texSurf[1]); lastB = sb; }
      if (landKey !== lastLandKey) { bindPair(4, snowAll ? S.texSurf[3] : S.texWiese); lastLandKey = landKey; }
      const snowSlot = snowAll ? 3.0 : (sa === 3 ? 1.0 : (sb === 3 ? 2.0 : ((sa === 4 || sb === 4) ? 4.0 : 0.0)));
      gl.uniform1f(u.uHasB, sa !== sb ? 1.0 : 0.0);
      gl.uniform1f(u.uSnowSlot, snowSlot);
      setBiome(ch.biome);
      if (P.u3) vfU3RallyeBelag(gl, P, S, sa, sb);
      drawTerBuf(ch.terBuf, ch.terN);
    });
    // 1b. Welt-Raum-Gelaendekacheln (Fels auf 0..1, Schnee auf 2..3, Wiese auf 4..5 — einmal binden!)
    if (R.landTiles) {
      if (P.land) { if (gl2) vfGl2VaoEnde(gl); ecken(false); P = P.land; u = P.u; vfU3RallyeBeginn(gl, P, S, auge, pv); ecken(true); }   // v2.0.14: eigenes Programm (60v5-rallye-leicht.js)
      gl.uniform1f(u.uLandMode, 1.0);
      gl.uniform1f(u.uHasB, 1.0);
      gl.uniform1f(u.uSnowSlot, 0.0);
      bindPair(0, S.texFels);
      bindPair(2, S.texSurf[3]);
      bindPair(4, S.texWiese);
      vfU3RallyeListe(R.landTiles, eb, auge).forEach((lt) => {
        if (!lt.buf || !lt.n) return;
        setBiome(lt.biome);
        drawTerBuf(lt.buf, lt.n);
      });
      if (P.u3) R.chunks.forEach((ch) => { if (!ch.felsBuf) return; setBiome(ch.biome); drawTerBuf(ch.felsBuf, ch.felsN); });
    }
    if (gl2) vfGl2VaoEnde(gl);
    if (P.u3) vfU3RallyeEnde(gl);
    else if (P.qual && u.sch) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
    ecken(false);

    // 2. Deko-Props (Leitplanken, Schneepfosten, Kurven-Chevrons, Felsen) ueber VF.prog
    if (VF.prog) {
      const neu = P.u3 ? vfU3Farbe(gl, auge, 0.6) : null;   // v2.0.8 (Ultra): Planken, Pfosten und Band im selben Licht
      if (!neu) gl.useProgram(VF.prog);
      if (!VF.loc) {
        VF.loc = {
          m: gl.getUniformLocation(VF.prog, 'm'), w: gl.getUniformLocation(VF.prog, 'w'),
          nebel: gl.getUniformLocation(VF.prog, 'nebel'), alf: gl.getUniformLocation(VF.prog, 'alf'),
          sonne: gl.getUniformLocation(VF.prog, 'sonne'), dunst: gl.getUniformLocation(VF.prog, 'dunst'),
          aug: gl.getUniformLocation(VF.prog, 'aug'),
          p: gl.getAttribLocation(VF.prog, 'p'), c: gl.getAttribLocation(VF.prog, 'c'),
          pv: new Float32Array(16), w16: new Float32Array(16),
        };
      }
      const L = neu ? neu.loc : VF.loc;
      for (let i = 0; i < 16; i++) { L.pv[i] = pv[i]; L.w16[i] = VF_EINS[i]; }
      gl.uniformMatrix4fv(L.m, false, L.pv);
      gl.uniformMatrix4fv(L.w, false, L.w16);
      gl.uniform3f(L.nebel, fog[0], fog[1], fog[2]);
      gl.uniform3f(L.dunst, dunst[0], dunst[1], dunst[2]);
      gl.uniform3f(L.aug, auge[0], auge[1], auge[2]);
      gl.uniform3f(L.sonne, z.sonne[0], z.sonne[1], z.sonne[2]);
      gl.uniform1f(L.alf, 1.0);
      gl.enableVertexAttribArray(L.p);
      gl.enableVertexAttribArray(L.c);
      R.chunks.forEach((ch) => {
        if (!ch.propBuf || !ch.propN) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.propBuf);
        gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, ch.propN);
      });
      // v2.0.8: stehende Poller je Abschnitt in einem festen Puffer (neu nur, wenn einer umgefahren wurde)
      R.chunks.forEach((ch) => {
        if (!ch.poller || !vfRallyePollerPuffer(gl, ch)) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.polBuf);
        gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, ch.polN);
      });
      // Fliegende Poller + Flatterbaender (Streckenrand & am Auto) in einem Drawcall
      const dynVerts = S.dynVerts || (S.dynVerts = []);
      dynVerts.length = 0;
      R.chunks.forEach((ch) => {
        if (ch.baender) {
          for (let i = 0; i < ch.baender.length; i++) vfRallyeBandMeshAdd(dynVerts, ch.baender[i].nodes, (R.timeS || 0) * 6 + i);
        }
      });
      if (R.fliegPoller) {
        for (let i = 0; i < R.fliegPoller.length; i++) vfRallyePollerMeshAdd(dynVerts, R.fliegPoller[i]);
      }
      if (R.carBaender) {
        for (let i = 0; i < R.carBaender.length; i++) vfRallyeBandMeshAdd(dynVerts, R.carBaender[i].nodes, (R.timeS || 0) * 14 + i * 2);
      }
      if (dynVerts.length >= 18) {
        if (!S.dynBuf) S.dynBuf = gl.createBuffer();
        if (!S.dynArr || S.dynArr.length < dynVerts.length) {
          S.dynArr = new Float32Array(Math.max(60000, Math.ceil(dynVerts.length * 1.25)));
        }
        S.dynArr.set(dynVerts);
        gl.bindBuffer(gl.ARRAY_BUFFER, S.dynBuf);
        gl.bufferData(gl.ARRAY_BUFFER, S.dynArr.subarray(0, dynVerts.length), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, dynVerts.length / 6);
      }
      gl.disableVertexAttribArray(L.p);
      gl.disableVertexAttribArray(L.c);
    }

    // 3. Low-Poly-Baeume (Alpha-Test 0.45, 1 Drawcall je Chunk)
    const BP = S.baumProg;
    gl.useProgram(BP.p);
    for (let i = 0; i < 16; i++) BP.pv[i] = pv[i];
    gl.uniformMatrix4fv(BP.u.m, false, BP.pv);
    gl.uniform3f(BP.u.aug, auge[0], auge[1], auge[2]);
    gl.uniform3f(BP.u.nebel, fog[0], fog[1], fog[2]);
    gl.uniform3f(BP.u.dunst, dunst[0], dunst[1], dunst[2]);
    gl.uniform3f(BP.u.sonne, z.sonne[0], z.sonne[1], z.sonne[2]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, S.texBaum);
    gl.uniform1i(BP.u.tx, 0);
    gl.enableVertexAttribArray(BP.ap);
    gl.enableVertexAttribArray(BP.auv);
    gl.enableVertexAttribArray(BP.ac);
    R.chunks.forEach((ch) => {
      if (!ch.baumBuf || !ch.baumN) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, ch.baumBuf);
      gl.vertexAttribPointer(BP.ap, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(BP.auv, 2, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(BP.ac, 3, gl.FLOAT, false, 32, 20);
      gl.drawArrays(gl.TRIANGLES, 0, ch.baumN);
    });
    gl.disableVertexAttribArray(BP.ap);
    gl.disableVertexAttribArray(BP.auv);
    gl.disableVertexAttribArray(BP.ac);

    // 4. AAA-GLB-Landmarks (Alpenhaeuser, Scheunen, Bergdoerfer, Holzbruecken, Sektor-Tore, Service-Zelte)
    const tzId = (z && z.id) || 'mittag';
    const nachtF = tzId === 'nacht' ? 1.0 : (tzId === 'abend' || tzId === 'morgen' || tzId === 'daemmerung') ? 0.55 : 0.0;
    vfRallyeGlbMalen(gl, S, pv, auge, fog, dunst, z.sonne, nachtF, R, eb);

    // 5. Animiertes Fresnel-Wasser (Wasserdurchfahrten & Schluchtbaeche)
    const WP = S.wasserProg;
    if (WP) {
      let hasW = false;
      R.chunks.forEach((ch) => { if (ch.wasserBuf && ch.wasserN) hasW = true; });
      if (hasW) {
        gl.useProgram(WP.p);
        for (let i = 0; i < 16; i++) WP.pv[i] = pv[i];
        gl.uniformMatrix4fv(WP.u.m, false, WP.pv);
        gl.uniform3f(WP.u.aug, auge[0], auge[1], auge[2]);
        gl.uniform3f(WP.u.nebel, fog[0], fog[1], fog[2]);
        gl.uniform3f(WP.u.dunst, dunst[0], dunst[1], dunst[2]);
        gl.uniform3f(WP.u.sonne, z.sonne[0], z.sonne[1], z.sonne[2]);
        gl.uniform1f(WP.u.uTime, R.timeS || 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.enableVertexAttribArray(WP.ap);
        gl.enableVertexAttribArray(WP.auv);
        gl.enableVertexAttribArray(WP.ac);
        R.chunks.forEach((ch) => {
          if (!ch.wasserBuf || !ch.wasserN) return;
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.wasserBuf);
          gl.vertexAttribPointer(WP.ap, 3, gl.FLOAT, false, 36, 0);
          gl.vertexAttribPointer(WP.auv, 2, gl.FLOAT, false, 36, 12);
          gl.vertexAttribPointer(WP.ac, 4, gl.FLOAT, false, 36, 20);
          gl.drawArrays(gl.TRIANGLES, 0, ch.wasserN);
        });
        gl.disableVertexAttribArray(WP.ap);
        gl.disableVertexAttribArray(WP.auv);
        gl.disableVertexAttribArray(WP.ac);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    }

    // 6. Zuschauer-Kamerablitze (35-55 ms additive Starburst-Quads in 1 einzigen Drawcall)
    const FP = S.flashProg;
    if (FP) {
      const fv = S.flashVerts || (S.flashVerts = []);
      fv.length = 0;
      const tS = R.timeS || 0;
      R.chunks.forEach((ch) => {
        if (!ch.flashes || !ch.flashes.length) return;
        for (let i = 0; i < ch.flashes.length; i++) {
          const fl = ch.flashes[i];
          const dx = fl.x - auge[0], dz = fl.z - auge[2];
          const d2 = dx * dx + dz * dz;
          if (d2 > 220 * 220 || d2 < 9) continue;
          const cyc = (tS + fl.phase) % fl.period;
          if (cyc > 0.055) continue;
          const alpha = Math.sin((cyc / 0.055) * Math.PI);
          const invD = 1 / Math.sqrt(d2);
          const rx = -dz * invD, rz = dx * invD;
          const sz = 1.65 + 0.55 * alpha;
          const x0 = fl.x - rx * sz, z0 = fl.z - rz * sz, x1 = fl.x + rx * sz, z1 = fl.z + rz * sz;
          const y0 = fl.y - sz, y1 = fl.y + sz;
          fv.push(
            x0, y0, z0, 0, 0, alpha,
            x1, y0, z1, 1, 0, alpha,
            x1, y1, z1, 1, 1, alpha,
            x0, y0, z0, 0, 0, alpha,
            x1, y1, z1, 1, 1, alpha,
            x0, y1, z0, 0, 1, alpha
          );
        }
      });
      if (fv.length >= 36) {
        if (!S.flashBuf) S.flashBuf = gl.createBuffer();
        gl.useProgram(FP.p);
        for (let i = 0; i < 16; i++) FP.pv[i] = pv[i];
        gl.uniformMatrix4fv(FP.u.m, false, FP.pv);
        gl.bindBuffer(gl.ARRAY_BUFFER, S.flashBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fv), gl.DYNAMIC_DRAW);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.enableVertexAttribArray(FP.ap);
        gl.enableVertexAttribArray(FP.auv);
        gl.enableVertexAttribArray(FP.aa);
        gl.vertexAttribPointer(FP.ap, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(FP.auv, 2, gl.FLOAT, false, 24, 12);
        gl.vertexAttribPointer(FP.aa, 1, gl.FLOAT, false, 24, 20);
        gl.drawArrays(gl.TRIANGLES, 0, fv.length / 6);
        gl.disableVertexAttribArray(FP.ap);
        gl.disableVertexAttribArray(FP.auv);
        gl.disableVertexAttribArray(FP.aa);
        gl.depthMask(true);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.BLEND);
      }
    }

    if (cull) gl.enable(gl.CULL_FACE);
  }


  // ---- RBR (NGP6/RSF) 4-Rad-Rallyephysik (Pacejka-Reibellipse, Drehmomentkurve, Kupplung, 5 Klassen, Sperren) ----
  var VF_RALLYE_DEF_RATIOS = VF_RALLYE_GAENGE.map((g) => g.ratio);

  function vfRallyeCarSpec(id) {
    return VF_RALLYE_CAR_SPECS[id || ''] || VF_RALLYE_CAR_SPECS.default;
  }

  function vfRallyeGearRatios(P) {
    return (P && Array.isArray(P.gears) && P.gears.length) ? P.gears : VF_RALLYE_DEF_RATIOS;
  }

  function vfRallyeRedline(P) {
    return (P && P.redline > 2000) ? P.redline : VF_RALLYE_REDLINE;
  }

  // Exakter Haftungsscheitel sPeak der vollen Pacejka-Kurve: B*s - E*(B*s - atan(B*s)) = tan(pi / (2*C)).
  function vfRallyePeakSlip(B, C, E) {
    const uT = Math.tan(Math.PI / (2 * Math.max(1.05, C)));
    const eC = Math.max(-2.5, Math.min(0.95, E || 0));
    let x = uT / (1 - eC);
    for (let k = 0; k < 5; k++) {
      const fx = x - eC * (x - Math.atan(x)) - uT;
      const df = 1 - eC + eC / (1 + x * x);
      x -= fx / Math.max(0.05, df);
      if (x < 0.05) x = 0.05;
    }
    return x / Math.max(0.5, B);
  }

  function vfRallyePacejka(D, B, C, E, s) {
    const bs = B * s;
    const u = bs - E * (bs - Math.atan(bs));
    return D * Math.sin(C * Math.atan(u));
  }

  function vfRallyeRpm(wDrv, gear, P) {
    const ratios = vfRallyeGearRatios(P);
    const gN = ratios.length;
    const idx = Math.max(0, Math.min(gN - 1, gear | 0));
    const ratio = ratios[idx];
    const topRatio = ratios[gN - 1];
    const redline = vfRallyeRedline(P);
    const topRpm = (P && Array.isArray(P.gears) && P.gears.length) ? (redline * 0.95) : 7200;
    return topRpm * (ratio / topRatio) * (Math.abs(wDrv) / Math.max(10, (P && P.topSpeedMs) || 54));
  }

  // Normierte Motordrehmoment-Kurve T(rpm) je Klasse/Aufladung (NA, Turbo-Lag, Twincharger, Grp-A-Restriktor, Rally1-Hybrid).
  function vfRallyeEngineTorque(rpm, P, boost, gas, eDeploy) {
    P = P || VF_RALLYE_CAR_SPECS.default;
    const redline = vfRallyeRedline(P);
    const idle = P.idleRpm || 1400;
    const span = Math.max(1000, redline - idle);
    const rpmPeakP = P.rpmPeakP || (redline * 0.85);
    const rpmPeakT = P.rpmPeakT || (redline * 0.62);
    const omegaP = (2 * Math.PI * rpmPeakP) / 60;
    const tPeak = ((P.power || 235000) / Math.max(100, omegaP)) * (P.torqueMult || 1.22);
    const u = Math.max(0, (rpm - idle) / span);
    const lowRamp = rpm < idle ? (0.34 + 0.66 * Math.max(0, rpm / Math.max(400, idle))) : 1.0;
    const bCl = Math.max(0, Math.min(1, boost || 0));
    const gCl = Math.max(0, Math.min(1, gas || 0));
    const ind = P.induction || ((P.turbo || 0) > 0.35 ? 'turboLag' : (P.turbo || 0) > 0.05 ? 'turboMod' : 'na');
    let tNorm = 0.65;
    if (ind === 'na') {
      const uP = Math.max(0.45, Math.min(0.84, (rpmPeakT - idle) / span));
      const d = (u - uP) / (u < uP ? Math.max(0.32, uP) : Math.max(0.28, 1.06 - uP));
      tNorm = (0.34 + 0.66 * Math.exp(-1.30 * d * d)) * lowRamp;
    } else if (ind === 'turboLag') {
      const tOff = 0.24 + 0.16 * Math.sin(Math.min(1, u) * Math.PI * 0.84);
      const bCurve = Math.exp(-Math.pow((u - 0.66) / (u < 0.66 ? 0.32 : 0.38), 2));
      tNorm = (tOff + bCl * 0.60 * bCurve) * lowRamp;
    } else if (ind === 'twincharger') {
      const tOff = 0.26 + 0.14 * Math.sin(Math.min(1, u) * Math.PI * 0.85);
      const scWin = Math.max(0, 1 - Math.pow(Math.max(0, u - 0.34) / 0.36, 2));
      const scVal = gCl * 0.44 * scWin * (0.55 + 0.45 * Math.min(1, u / 0.12));
      const bCurve = Math.exp(-Math.pow((u - 0.72) / (u < 0.72 ? 0.34 : 0.38), 2));
      const tbVal = bCl * 0.60 * bCurve;
      tNorm = Math.min(1.02, tOff + Math.max(scVal, tbVal) + 0.18 * Math.min(scVal, tbVal)) * lowRamp;
    } else if (ind === 'hybridAls') {
      const tOff = 0.36 + 0.14 * Math.sin(Math.min(1, u) * Math.PI * 0.82);
      const bCurve = Math.exp(-Math.pow((u - 0.58) / (u < 0.58 ? 0.42 : 0.46), 2));
      tNorm = (tOff + bCl * 0.50 * bCurve) * lowRamp;
    } else {
      const tOff = 0.32 + 0.14 * Math.sin(Math.min(1, u) * Math.PI * 0.80);
      const bCurve = Math.exp(-Math.pow((u - 0.56) / (u < 0.56 ? 0.40 : 0.46), 2));
      tNorm = (tOff + bCl * 0.54 * bCurve) * lowRamp;
    }
    if (u > 1.0) tNorm *= Math.max(0.25, 1 - (u - 1.0) * 3.5);
    const eKw = (P.eBoostKw || 0) * Math.max(0, Math.min(1, eDeploy || 0));
    const omegaEng = (2 * Math.PI * Math.max(idle, rpm)) / 60;
    const eTorque = eKw > 0 ? (eKw * 1000) / Math.max(180, omegaEng) : 0;
    return { torque: tPeak * tNorm + eTorque, iceTorque: tPeak * tNorm, eTorque, tNorm, tPeak };
  }

  function vfRallyeDrivenSpeed(z, P, hand) {
    const drv = P.drive || ((P.splitV || 0) >= 0.8 ? 'fwd' : (P.splitV || 0) <= 0.15 ? 'rwd' : 'awd');
    const wV = Math.abs(z.wV || 0), wH = Math.abs(z.wH || 0);
    if (drv === 'fwd') return wV;
    if (drv === 'rwd') return wH;
    if (hand) return wV;
    const sV = P.splitV !== undefined ? P.splitV : 0.42;
    return sV * wV + (1 - sV) * wH;
  }

  function vfRallyeApplyShift(z, dir, P, isAuto) {
    P = P || VF_RALLYE_CAR_SPECS.default;
    const ratios = vfRallyeGearRatios(P);
    const gN = ratios.length;
    const redline = vfRallyeRedline(P);
    const shiftUp = P.shiftUp || 0.085;
    const shiftDown = P.shiftDown || 0.092;
    const cutFrac = P.shiftCutFrac || 0.65;
    z.lastShiftBlocked = false;

    if (z.rev) {
      if (dir > 0) {
        z.rev = false; z.revManual = false; z.gear = 0;
        z.shift = shiftUp; z.shiftTotal = shiftUp; z.shiftCut = shiftUp * 0.48;
        z.shiftDir = 1; z.blip = 0; z.blipT = 0; z.upHold = 0.22; z.downCooldown = 0.12; z.revHold = 0;
        return true;
      }
      return false;
    }

    const gear = Math.max(0, Math.min(gN - 1, z.gear | 0));
    if (dir > 0 && gear < gN - 1) {
      z.gear = gear + 1;
      z.shift = shiftUp; z.shiftTotal = shiftUp; z.shiftCut = shiftUp * cutFrac;
      z.shiftDir = 1; z.blip = 0; z.blipT = 0; z.upHold = 0.22; z.downCooldown = 0.14; z.revHold = 0;
      return true;
    }
    if (dir < 0) {
      if (gear > 0) {
        const vRef = Math.max(Math.abs(z.vx || 0), vfRallyeDrivenSpeed(z, P, false) * 0.90);
        const rpmTarget = vfRallyeRpm(vRef, gear - 1, P);
        const maxDown = P.maxDownshiftRpm || (redline * 0.985);
        if (!isAuto && rpmTarget > maxDown) {
          z.lastShiftBlocked = true;
          z.shiftBlockedCount = (z.shiftBlockedCount || 0) + 1;
          return false;
        }
        z.gear = gear - 1;
        z.shift = shiftDown; z.shiftTotal = shiftDown; z.shiftCut = shiftDown * 0.30;
        z.shiftDir = -1; z.upHold = 0; z.downCooldown = isAuto ? 0.035 : 0.025; z.revHold = 0;
        const curEng = Number.isFinite(z.engRpm) ? z.engRpm : vfRallyeRpm(vRef, gear, P);
        const rpmNeed = Math.min(redline * 0.96, Math.max(curEng + 350, rpmTarget));
        const bStr = P.blipStrength !== undefined ? P.blipStrength : 0.70;
        z.blip = Math.max(0.20, Math.min(1.0, bStr * Math.max(0.35, (rpmNeed - curEng) / 2200)));
        z.blipTargetRpm = rpmNeed;
        z.blipT = shiftDown * 0.88;
        return true;
      }
      if (!isAuto && Math.hypot(z.vx || 0, z.vy || 0) < 1.5) {
        z.rev = true; z.revManual = true; z.gear = 0;
        z.shift = shiftDown; z.shiftTotal = shiftDown; z.shiftCut = shiftDown * 0.48;
        z.shiftDir = -1; z.blip = 0; z.blipT = 0; z.revHold = 0;
        return true;
      }
    }
    return false;
  }

  // ============ v2.0.15: FAHRWERK UND BODEN (Feder, Daempfer, Anschlaege je Rad ueber dem echten Boden) ============
  // BESTELLT: "rally handling auf Dirt Rally 1.0 niveau bringen inkl federung am auto".
  // Bis v2.0.12 klebte das Auto an einer ueber vier Punkte gemittelten Ebene, die Federung war nur ein Filter auf die
  // Beschleunigung, die Radlast kam aus einer Formel und die Unebenheit war ein Zufallswert je Bild. Jetzt hat der Aufbau Hub,
  // Nicken und Wanken als eigene Bewegung in der Welt, jedes Rad hat seine eigene Hoehe, und die Radlast ist die Kraft, mit der
  // der Reifen auf dem Boden steht. Ein Rad in der Luft hat keine Last und damit keinen Griff.

  // Wertrauschen 0..1, Zelle 1 x 1, stetig mit stetiger Steigung.
  function vfRallyeWN(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = vfRallyeHash2(ix, iy), b = vfRallyeHash2(ix + 1, iy), c = vfRallyeHash2(ix, iy + 1), d = vfRallyeHash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  // Unebenheit in m am Ort (s laengs, q quer, beide in m), Belag A nach B mit Anteil bl, ab = Anteil neben der Fahrbahn.
  // Haengt nur vom Ort und vom Startwert der Etappe ab: das Hinterrad faehrt durch dasselbe Loch wie vorher das Vorderrad, und
  // jede Bildrate sieht denselben Boden. Wellen (2,3 m und 0,9 m), Waschbrett (0,8 m, nur stellenweise), Steine, Schlagloecher.
  function vfRallyeRau(sd, s, q, A, B, bl, ab) {
    const m0 = 1 - bl, fl = (0.62 + 0.76 * vfRallyeWN(s / 120 + sd, 0.5)) * (1 + 0.7 * ab);
    let z = (A.rauW * m0 + B.rauW * bl) * fl * ((2 * vfRallyeWN(s / 2.3 + sd, q / 0.9) - 1) + 0.30 * (2 * vfRallyeWN(s / 0.9 + sd + 57, q / 0.6) - 1));
    const wb = A.rauB * m0 + B.rauB * bl;
    if (wb > 0.0005) {
      const k = vfRallyeWN(s / 16 + sd + 911, q / 2.2);
      if (k > 0.55) z += wb * fl * Math.min(1, (k - 0.55) / 0.2) * Math.sin(7.854 * s);
    }
    const st = (A.rauS * m0 + B.rauS * bl) * (1 + ab);
    if (st > 0.001) {
      const is = Math.floor(s / 1.7), iq = Math.floor(q / 0.55);
      if (vfRallyeHash2(is + sd * 3, iq + 1013) < st) {
        const h2 = vfRallyeHash2(is + sd * 3 + 77, iq - 409), ds = (s - (is + 0.3 + 0.4 * h2) * 1.7) / 0.24, dq = (q - (iq + 0.5) * 0.55) / 0.27;
        const r = 1 - ds * ds - dq * dq;
        if (r > 0) z += (A.rauH * m0 + B.rauH * bl) * (0.6 + 0.8 * h2) * r * r;
      }
    }
    const lo = A.rauL * m0 + B.rauL * bl;
    if (lo > 0.001) {
      const is = Math.floor(s / 6), iq = Math.floor(q / 0.9);
      if (vfRallyeHash2(is + sd * 5, iq + 2081) < lo) {
        const h2 = vfRallyeHash2(is + sd * 5 + 31, iq - 883), ds = (s - (is + 0.2 + 0.6 * h2) * 6) / 0.5, dq = (q - (iq + 0.5) * 0.9) / 0.44;
        const r = 1 - ds * ds - dq * dq;
        if (r > 0) z -= (0.022 + 0.030 * h2) * r * r;
      }
    }
    return z;
  }

  // Hoehen der Netzspalten neben der Fahrbahn (wie vfRallyeRowVerts: +1,0 / +2,4 / +3,6 / +5,0 Einheiten) relativ zur
  // Fahrbahnkante, rechts 0..4, links 5..9; je Stuetzpunkt einmal gerechnet.
  const VF_RALLYE_RAND_Q = [0, 1.0, 2.4, 3.6, 5.0];
  function vfRallyeRandH(p) {
    if (p.rnd) return p.rnd;
    const sA = VF_RALLYE_SURFACES[p.surfA] || VF_RALLYE_SURFACES[1], sB = VF_RALLYE_SURFACES[p.surfB] || sA;
    const mix = vfRallyeSurfMix(sA, sB, p.blend), tc = Math.tan(p.camber || 0), o = new Array(10);
    for (let k = 0; k < 2; k++) {
      const sg = k ? -1 : 1, kante = p.z + sg * p.halb * tc;
      for (let j = 0; j < 5; j++) {
        const q = sg * (p.halb + VF_RALLYE_RAND_Q[j]);
        o[k * 5 + j] = j ? vfRallyeProfilZ(p, q, p.x + p.nx * q, p.y + p.ny * q, mix) - kante : 0;
      }
    }
    p.rnd = o;
    return o;
  }

  // Merker und Ergebnis der Bodenabfrage fuer vier Punkte (alles in m bzw. ohne Einheit; q, halb in Welt-Einheiten).
  function vfRallyeBodenNeu(idx) {
    const i = idx || 0;
    return { i: [i, i, i, i], z: [0, 0, 0, 0], zg: [0, 0, 0, 0], zn: [0, 0, 0, 0], gx: [0, 0, 0, 0], gy: [0, 0, 0, 0], q: [0, 0, 0, 0], s: [0, 0, 0, 0],
      halb: [7, 7, 7, 7], ab: [0, 0, 0, 0], ox: [0, 0, 0, 0], oy: [0, 0, 0, 0], rut: [0, 0, 0, 0], ford: [0, 0, 0, 0], fest: 0 };
  }
  // Boden an EINEM Punkt (Welt). Das Streckenstueck wird ab dem Merker gesucht; die Laengslage t loest (X - p(t)) * f(t) = 0. Weil
  // der Vortrieb der Mittellinie aus dem Mittel der beiden Tangenten kommt, ist das genau linear: keine Iteration, kein Sprung an
  // den Stuetzpunkten, und die Zeilen liegen genau dort, wo das gezeichnete Netz sie hat. zg = glatte Flaeche (Laengsprofil durch
  // die Stuetzhoehen gerundet), zn = gezeichnetes Netz, z = mit Unebenheit; gx/gy = Steigung in Richtung (fx,fy) und (rx,ry).
  function vfRallyeBodenPunkt(R, b, k, X, Y, fx, fy, rx, ry, rau) {
    const P = R.pts, n = P.length;
    if (!b.rut) b.rut = [0, 0, 0, 0];
    if (!b.ford) b.ford = [0, 0, 0, 0];
    let i = Math.max(0, Math.min(n - 3, b.i[k])), p0 = P[i], p1 = P[i + 1], a0 = 0, a1 = 0;
    for (let it = 0; it < 90; it++) {
      a0 = (X - p0.x) * p0.fx + (Y - p0.y) * p0.fy;
      if (a0 < 0 && i > 0) { i--; p1 = p0; p0 = P[i]; continue; }
      a1 = (X - p1.x) * p1.fx + (Y - p1.y) * p1.fy;
      if (a1 > 0 && i < n - 3) { i++; p0 = p1; p1 = P[i + 1]; continue; }
      break;
    }
    b.i[k] = i;
    const t = Math.max(0, Math.min(1, a0 / Math.max(1e-6, a0 - a1)));
    const mx = p0.nx + (p1.nx - p0.nx) * t, my = p0.ny + (p1.ny - p0.ny) * t, ml = Math.sqrt(mx * mx + my * my) || 1, ux = mx / ml, uy = my / ml;
    const q = ((X - p0.x - (p1.x - p0.x) * t) * ux + (Y - p0.y - (p1.y - p0.y) * t) * uy) / ml;
    const halb = p0.halb + (p1.halb - p0.halb) * t, aq = q < 0 ? -q : q, sg = q < 0 ? -1 : 1;
    const z0 = p0.z, z1 = p1.z, d0 = (z1 - (i > 0 ? P[i - 1].z : z0)) * 0.5, d1 = ((i + 2 < n ? P[i + 2].z : z1) - z0) * 0.5, t2 = t * t, t3 = t2 * t;
    const zc = (2 * t3 - 3 * t2 + 1) * z0 + (t3 - 2 * t2 + t) * d0 + (3 * t2 - 2 * t3) * z1 + (t3 - t2) * d1;
    const c0 = Math.tan(p0.camber || 0), c1 = Math.tan(p1.camber || 0), tc = c0 + (c1 - c0) * t;
    const isBr = ((p0.isBridge || 0) + ((p1.isBridge || 0) - (p0.isBridge || 0)) * t) > 0.5;
    const berm = (p0.berm || 0) + ((p1.berm || 0) - (p0.berm || 0)) * t;
    const rutAmp = (R.glatt || isBr) ? 0 : ((p0.rutAmp || 0) + ((p1.rutAmp || 0) - (p0.rutAmp || 0)) * t);
    const fordD = (p0.fordDepth || 0) + ((p1.fordDepth || 0) - (p0.fordDepth || 0)) * t;
    b.ford[k] = fordD / VF_RALLYE_MASSSTAB;
    b.rut[k] = 0;
    let dzt = (6 * t2 - 6 * t) * (z0 - z1) + (3 * t2 - 4 * t + 1) * d0 + (3 * t2 - 2 * t) * d1, zq, gq, ab = 0;
    if (aq <= halb) {
      const u = aq / Math.max(0.5, halb);
      if (isBr) {
        zq = q * tc + 0.025 * (1 - u * u);
        gq = tc - sg * 0.05 * u / Math.max(0.5, halb);
      } else {
        if (u < 0.44) { zq = q * tc + 0.07 - 0.0989818 * u; gq = tc - sg * 0.0989818 / halb; }
        else { zq = q * tc + 0.026448 - 0.0472286 * (u - 0.44); gq = tc - sg * 0.0472286 / halb; }
        if (rutAmp > 0.001) {
          const du = (u - 0.44) / 0.14;
          const ex = Math.exp(-du * du);
          zq -= rutAmp * ex;
          gq += sg * rutAmp * ex * (2 * du / (0.14 * Math.max(0.5, halb)));
          b.rut[k] = (0.44 - u) * ex * Math.min(1, rutAmp / 0.12);
        }
        if (berm !== 0 && sg === Math.sign(berm) && u > 0.62) {
          const bu = (u - 0.62) / 0.38, sb = Math.sqrt(bu);
          zq += Math.abs(berm) * 0.34 * bu * sb;
          gq += sg * Math.abs(berm) * 0.34 * 1.5 * sb / (0.38 * Math.max(0.5, halb));
        }
      }
      dzt += q * (c1 - c0);
    } else {
      const out = aq - halb, r0 = vfRallyeRandH(p0), r1 = vfRallyeRandH(p1), o = sg > 0 ? 0 : 5, j = out < 1 ? 0 : out < 2.4 ? 1 : out < 3.6 ? 2 : 3;
      const w = VF_RALLYE_RAND_Q[j + 1] - VF_RALLYE_RAND_Q[j], f0 = (out - VF_RALLYE_RAND_Q[j]) / w, f = f0 > 1 ? 1 : f0, wk = j === 3 ? 0.45 : 1;
      const h0 = r0[o + j] + (r0[o + j + 1] - r0[o + j]) * f * wk, h1 = r1[o + j] + (r1[o + j + 1] - r1[o + j]) * f * wk;
      zq = sg * halb * tc + h0 + (h1 - h0) * t;
      gq = f0 > 1 ? 0 : sg * wk * ((r0[o + j + 1] - r0[o + j]) * (1 - t) + (r1[o + j + 1] - r1[o + j]) * t) / w;
      dzt += sg * (p1.halb * c1 - p0.halb * c0) + h1 - h0;
      ab = Math.min(1, out / 0.8);
    }
    // Tangente = Normale um -90 Grad; Weg je Stueck in dieser Querlage (innen kuerzer als aussen)
    const ds = Math.max(1, (p1.x - p0.x + (p1.nx - p0.nx) * q) * uy - (p1.y - p0.y + (p1.ny - p0.ny) * q) * ux), gs = dzt / ds;
    const gX = gs * uy + gq * ux, gY = -gs * ux + gq * uy, M = VF_RALLYE_MASSSTAB, s = p0.s + (p1.s - p0.s) * t;
    b.zg[k] = (zc + zq) / M;
    b.zn[k] = (z0 + (z1 - z0) * t + zq) / M;
    b.gx[k] = gX * fx + gY * fy; b.gy[k] = gX * rx + gY * ry;
    b.q[k] = q; b.halb[k] = halb; b.ab[k] = ab; b.s[k] = s;
    b.ox[k] = sg * (ux * fx + uy * fy); b.oy[k] = sg * (ux * rx + uy * ry);
    b.z[k] = b.zg[k];
    if (rau && !R.glatt) {
      const A = VF_RALLYE_SURFACES[p0.surfA] || VF_RALLYE_SURFACES[1];
      b.z[k] += vfRallyeRau(R.seed & 0xffff, s, q / M, A, VF_RALLYE_SURFACES[p0.surfB] || A, p0.blend + (p1.blend - p0.blend) * t, ab) * Math.min(1, Math.max(0, s) / 12);
    }
  }
  // Boden unter den vier Raedern (0 VL, 1 VR, 2 HL, 3 HR) bei Lage x, y, Kurs hDeg.
  function vfRallyeBodenRaeder(R, x, y, hDeg, P, b) {
    const r = hDeg * Math.PI / 180, fx = Math.sin(r), fy = -Math.cos(r), rx = -fy, ry = fx, M = VF_RALLYE_MASSSTAB, hs = (P.tw || 1.64) * 0.5 * M;
    for (let k = 0; k < 4; k++) {
      const l = (k < 2 ? P.a : -P.b) * M, c = k & 1 ? hs : -hs;
      vfRallyeBodenPunkt(R, b, k, x + fx * l + rx * c, y + fy * l + ry * c, fx, fy, rx, ry, true);
    }
    return b;
  }

  // Fahrwerksdaten je Auto: aus Hubfrequenz wH (rad/s), Daempfungsmass zH, Federweg hubE/hubA (m), Rollverteilung rollV.
  const VF_RALLYE_FW = new WeakMap();
  function vfRallyeFahrwerk(P) {
    let f = VF_RALLYE_FW.get(P);
    if (f) return f;
    const g = 9.81, L = P.a + P.b, mr = 0.03 * P.m, ms = P.m - 4 * mr;
    const zV = P.m * g * P.b / L * 0.5, zH = P.m * g * P.a / L * 0.5, fV = zV - mr * g, fH = zH - mr * g;
    const wV = P.wH || 11.6, wH = wV * 1.10, kV = fV / g * wV * wV, kH = fH / g * wH * wH;
    const rv = P.rollV !== undefined ? P.rollV : 0.54, T = Math.max((kV + kH) * (1 + (P.stabi || 0.22)), kV / rv, kH / (1 - rv));
    const cV = 2 * Math.sqrt(kV * fV / g), cH = 2 * Math.sqrt(kH * fH / g), d = P.zH || 0.55, zE = 0.64 * d, zA = 1.42 * d;
    const kt = 165 * P.m, eV = P.hubEV || P.hubE || 0.11, eH = P.hubEH || P.hubE || 0.11, a = P.hubA || 0.105;
    f = {
      mr, ms, fz0: [zV, zV, zH, zH], f0: [fV, fV, fH, fH], k: [kV, kV, kH, kH],
      kb: [(rv * T - kV) / 2, (rv * T - kV) / 2, ((1 - rv) * T - kH) / 2, ((1 - rv) * T - kH) / 2],
      ce: [zE * cV, zE * cV, zE * cH, zE * cH], ca: [zA * cV, zA * cV, zA * cH, zA * cH],
      xe: [eV, eV, eH, eH], xa: [a, a, a, a], kt, ct: 0.12 * Math.sqrt(kt * mr), Iy: 0.92 * P.Iz, Ix: 0.40 * ms,
      xs: (2 * fV * P.a - 2 * fH * P.b) / (ms * g), rcV: 0.12, rcH: 0.20,
    };
    VF_RALLYE_FW.set(P, f);
    return f;
  }
  // Ruhelage ueber dem Boden (b fehlt: ebener Boden auf Hoehe 0) bei Schwere kG: so faengt jede Fahrt und jede Pruefung an.
  function vfRallyeFederNeu(z, P, b, kG) {
    const FW = vfRallyeFahrwerk(P), L = P.a + P.b, tw = P.tw || 1.64, zr = [0, 0, 0, 0], zb = [0, 0, 0, 0], bo = [0, 0, 0, 0];
    let gx = 0, gy = 0;
    for (let i = 0; i < 4; i++) {
      bo[i] = b ? b.z[i] : 0;
      zr[i] = bo[i] + FW.fz0[i] * (1 - kG) / FW.kt;
      zb[i] = zr[i] + FW.f0[i] * (1 - kG) / FW.k[i];
      if (b) { gx += b.gx[i] * 0.25; gy += b.gy[i] * 0.25; }
    }
    const v = (z.vx || 0) * gx + (z.vy || 0) * gy, nv = (zb[0] + zb[1] - zb[2] - zb[3]) * 0.5 / L;
    z.fw = {
      h: (zb[0] + zb[1]) * 0.5 - nv * P.a, hv: v, n: nv, nv: 0, w: (zb[1] + zb[3] - zb[0] - zb[2]) * 0.5 / tw, wv: 0,
      zr, vr: [v, v, v, v], ein: [0, 0, 0, 0], ve: [0, 0, 0, 0], bo, ra: b ? [b.z[0] - b.zg[0], b.z[1] - b.zg[1], b.z[2] - b.zg[2], b.z[3] - b.zg[3]] : [0, 0, 0, 0],
      fA: [0, 0, 0, 0], fx: 0, fy: 0, fyV: 0, fyH: 0, mR: 0, luft: 0, luftT: 0, land: 0, stoss: 0, wand: 0,
    };
    return z.fw;
  }

  function vfRallyePhysikSchritt(z, e, dt, P, surf) {
    P = P || VF_RALLYE_CAR_SPECS.default;
    surf = surf || VF_RALLYE_SURFACES[1];
    e = e || {};
    dt = Math.max(0, Math.min(0.1, dt || 0));
    if (dt <= 0) return z;

    const g = 9.81, L = P.a + P.b, tw = P.tw || 1.64, hs = tw * 0.5;
    const n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n;
    const lmax = ((P.lenkGrad || 32) + 4.0) * Math.PI / 180;
    const regen = Math.max(0, Math.min(1, e.regen || 0));
    const bo = e.boden || null;   // v2.0.15: Boden unter jedem Rad (vfRallyeBodenRaeder); fehlt er, ist der Boden eben und e.kompG die Schwere
    const muSurf = surf.mu + (surf.wetMu - surf.mu) * regen;
    const abF = e.abseits && !bo ? 0.72 : 1.0;   // mit bo zaehlt jedes Rad einzeln (bo.ab)
    const muS = e.mu === undefined ? 1.0 : e.mu;
    const mu = Math.max(0.12, muS * muSurf * abF);
    // v2.0.15: loser Boden traegt ueber das Eingraben: diese Kraft waechst mit dem Rutschwinkel weiter, deshalb kommt ein Rutsch auf
    // Schotter weich, laesst sich halten und bremst das Auto. Asphalt hat sie nicht und bestraft den Rutsch.
    const grabY = (surf.grabY || 0) * (1 - 0.14 * regen) * muS * abF, grabX = (surf.grabX || 0) * (1 - 0.14 * regen) * muS * abF;
    const muG = mu + 0.5 * grabY;   // Haftung samt Eingraben: fuer Lenkung, Kupplung, Schaltung
    const B = surf.B || 9.8, C = surf.C || 1.40, E = surf.E !== undefined ? surf.E : -0.02;
    const relaxY = Math.max(0.10, (surf.relax || 0.36) * 0.62);
    const relaxX = relaxY * 0.46;
    const plough = (surf.plough || 0) * (1 + 0.25 * regen) * (abF < 1 ? 1.35 : 1.0);
    const looseFrac = Math.min(1, plough / 0.40);
    const looseSlipX = Math.max(1.0, surf.looseSlipX || (1.0 + 0.18 * looseFrac));
    const muLong = surf.muLong || 1.05;
    const drag = (surf.drag || 0.032) * (1 + 0.35 * regen) * (abF < 1 ? 1.65 : 1.0);
    const kompG = bo ? 1 : Math.max(0.12, Math.min(1.65, e.kompG === undefined ? 1.0 : e.kompG));
    const spRef = vfRallyePeakSlip(B, C, E);
    // Bremsdruck je Belag eingestellt (macht jedes Rallyeteam): der Pedalweg bis zum Blockieren ist ueberall gleich lang
    const bremsBelag = Math.max(0.26, Math.min(1, (mu * muLong + 0.6 * grabX) / 1.18));

    const drv = P.drive || ((P.splitV || 0) >= 0.8 ? 'fwd' : (P.splitV || 0) <= 0.15 ? 'rwd' : 'awd');
    const splitV = drv === 'fwd' ? 1.0 : drv === 'rwd' ? 0.0 : (P.splitV !== undefined ? P.splitV : 0.42);
    const rollV = P.rollV !== undefined ? P.rollV : 0.54;
    const rearGrip = P.rearGrip !== undefined ? P.rearGrip : 1.02;
    const lsdC = drv === 'awd' ? (P.lsdC !== undefined ? P.lsdC : 0.58) : 0;
    const lsdV = (drv === 'awd' || drv === 'fwd') ? (P.lsdV !== undefined ? P.lsdV : 0.34) : 0;
    const lsdH = (drv === 'awd' || drv === 'rwd') ? (P.lsdH !== undefined ? P.lsdH : 0.50) : 0;
    const lsdCPow = P.lsdCPow !== undefined ? P.lsdCPow : (lsdC * 1.05);
    const lsdCCoast = P.lsdCCoast !== undefined ? P.lsdCCoast : (lsdC * 0.36);
    const lsdVPow = P.lsdVPow !== undefined ? P.lsdVPow : (lsdV * 1.08);
    const lsdVCoast = P.lsdVCoast !== undefined ? P.lsdVCoast : (lsdV * 0.36);
    const lsdHPow = P.lsdHPow !== undefined ? P.lsdHPow : (lsdH * 1.12);
    const lsdHCoast = P.lsdHCoast !== undefined ? P.lsdHCoast : (lsdH * 0.38);
    const diffPreload = P.diffPreload !== undefined ? P.diffPreload : 1.0;
    const activeCenter = !!P.activeCenter && drv === 'awd';
    const turboK = P.turbo || 0;
    const ind = P.induction || (turboK > 0.35 ? 'turboLag' : turboK > 0.05 ? 'turboMod' : 'na');
    const aeroK = P.aero || 0.15;

    // Fahrwerk je Auto (Federn, Daempfer, Stabilisatoren, Anschlaege) und der Anteil der Lastverlagerung, der ueber die Lenker geht
    const FW = vfRallyeFahrwerk(P);
    const antiDive = P.antiDive !== undefined ? P.antiDive : 0.25;
    const antiSquat = P.antiSquat !== undefined ? P.antiSquat : 0.24;
    const hSp = P.h + VF_RALLYE_BODENFREI;   // Schwerpunkt: das Schotterfahrwerk stellt das Auto hoeher, die Last wandert dadurch weiter

    const ratios = vfRallyeGearRatios(P);
    const gN = ratios.length;
    const topRatio = ratios[gN - 1];
    const redline = vfRallyeRedline(P);
    const limiterRpm = P.limiterRpm || (redline - 140);
    const idleRpm = P.idleRpm || 1400;
    const topRpm = (P && Array.isArray(P.gears) && P.gears.length) ? (redline * 0.95) : 7200;
    const rpmScale = topRpm / (topRatio * Math.max(10, P.topSpeedMs || 54));
    const drvEta = drv === 'fwd' ? 0.91 : drv === 'rwd' ? 0.90 : 0.87;

    const fz0V = P.m * g * P.b / L, fz0H = P.m * g * P.a / L;
    const fz0W = [fz0V * 0.5, fz0V * 0.5, fz0H * 0.5, fz0H * 0.5];
    const wx = [P.a, P.a, -P.b, -P.b];
    const wy = [-hs, hs, -hs, hs];

    // Lazy-Initialisierung des 4-Rad-, Antriebs- und Federungs-Zustands
    if (!z.w4) {
      const wV0 = Number.isFinite(z.wV) ? z.wV : (z.vx || 0);
      const wH0 = Number.isFinite(z.wH) ? z.wH : (z.vx || 0);
      z.w4 = [wV0, wV0, wH0, wH0];
    }
    if (!z.fz4) z.fz4 = [fz0W[0], fz0W[1], fz0W[2], fz0W[3]];
    if (!z.alpha4) z.alpha4 = [0, 0, 0, 0];
    if (!z.kap4) z.kap4 = [0, 0, 0, 0];
    if (!z.sl4) z.sl4 = [0, 0, 0, 0];
    if (!z.nutz4) z.nutz4 = [0, 0, 0, 0];
    if (!z.fw || !Number.isFinite(z.fw.h) || !Number.isFinite(z.fw.hv)) vfRallyeFederNeu(z, P, bo, kompG);
    if (!Number.isFinite(z.boost)) z.boost = 0;
    if (!Number.isFinite(z.eBoost)) z.eBoost = (P.eBoostKw || 0) > 0 ? 0.85 : 0;
    if (!Number.isFinite(z.alsTimer)) z.alsTimer = 0;
    if (!Number.isFinite(z.revHold)) z.revHold = 0;
    if (!Number.isFinite(z.shiftHold)) z.shiftHold = 0;
    if (!Number.isFinite(z.upHold)) z.upHold = 0;
    if (!Number.isFinite(z.downCooldown)) z.downCooldown = 0;
    if (!Number.isFinite(z.shiftCut)) z.shiftCut = 0;
    if (!Number.isFinite(z.shiftTotal)) z.shiftTotal = P.shiftUp || 0.085;
    if (!Number.isFinite(z.shiftDir)) z.shiftDir = 0;
    if (!Number.isFinite(z.shiftQueue)) z.shiftQueue = 0;
    if (!Number.isFinite(z.shiftQueueT)) z.shiftQueueT = 0;
    if (!Number.isFinite(z.manOverrideT)) z.manOverrideT = 0;
    if (!Number.isFinite(z.blip)) z.blip = 0;
    if (!Number.isFinite(z.blipT)) z.blipT = 0;
    if (!Number.isFinite(z.blipTargetRpm)) z.blipTargetRpm = idleRpm;
    if (!Number.isFinite(z.clutch)) z.clutch = 1.0;
    if (!Number.isFinite(z.vFilt)) z.vFilt = Math.abs(z.vx || 0);
    if (!Number.isFinite(z.engRpm)) {
      const gInit = Math.max(0, Math.min(gN - 1, z.gear | 0));
      z.engRpm = Math.max(idleRpm, ratios[gInit] * Math.abs(z.vx || 0) * rpmScale);
    }
    if (!Number.isFinite(z.hbRel)) z.hbRel = 0;
    if (!Number.isFinite(z.lfb)) z.lfb = 0;

    const w4 = z.w4, fz4 = z.fz4, al4 = z.alpha4, kp4 = z.kap4, sl4 = z.sl4, nz4 = z.nutz4;
    const F = z.fw, ein = F.ein, vein = F.ve, fA = F.fA;
    // Hubgeschwindigkeit des Bodens unter jedem Rad aus dem Hoehenunterschied zum letzten Schritt (glatt + Unebenheit)
    const bvG = [0, 0, 0, 0], bvR = [0, 0, 0, 0];
    if (bo) {
      for (let i = 0; i < 4; i++) {
        const ra = bo.z[i] - bo.zg[i];
        bvG[i] = Math.max(-14, Math.min(14, (bo.z[i] - F.bo[i]) / dt)); bvR[i] = Math.max(-8, Math.min(8, (ra - F.ra[i]) / dt));
        F.bo[i] = bo.z[i]; F.ra[i] = ra;
      }
    }
    // Quergefaelle der Unebenheit unter jeder Achse: Spurrillen und Steine druecken das Auto ein wenig zur Seite, auf der Geraden will
    // es mit kleinen Korrekturen gefuehrt werden. Der Faktor holt die kurzen, steilen Wellen herein, die zwischen den Raedern liegen.
    const qk = 5 / tw, quer = bo ? [Math.max(-0.09, Math.min(0.09, qk * (F.ra[1] - F.ra[0]))), Math.max(-0.09, Math.min(0.09, qk * (F.ra[3] - F.ra[2])))] : [0, 0];
    const mW = 30, radR = 0.32;
    const hand = !!e.hand;
    if (hand) z.hbRel = 0.22;

    for (let step = 0; step < n; step++) {
      const gas = Math.max(0, Math.min(1, e.gas || 0));
      const bremse = Math.max(0, Math.min(1, e.bremse || 0));
      const autoShift = e.autoShift !== false;
      const manOvr = z.manOverrideT > 0;

      // Rueckwaertsgang: in Manuell NIE automatisch ueber Bremse, nur per Runterschalten aus dem 1. Gang im Stand.
      if (autoShift && !manOvr && !z.revManual) {
        if (z.vx < 0.35 && bremse > 0.15 && gas < 0.05) z.rev = true;
        else if (gas > 0.08 && z.vx >= -0.3) z.rev = false;
      }
      const rev = !!z.rev;
      if (!hand && z.hbRel > 0) z.hbRel = Math.max(0, z.hbRel - h);
      const lfb = (!rev && !hand && gas > 0.12 && bremse > 0.08 && z.vx > 3.0) ? Math.min(gas, bremse) : 0;
      z.lfb = lfb;

      // 1. RBR-Lenkung: C-stetige progressive Lenkuebersetzung ohne 0.38-Knick + kontinuierliche Nachlauf-Selbstausrichtung (kein 0.10-Sprung)
      const uLenk = Math.max(-1, Math.min(1, e.lenk || 0));
      const uAbs = Math.abs(uLenk);
      const uSign = uLenk >= 0 ? 1 : -1;
      const beta = Math.abs(z.vx) > 1.5 ? Math.atan2(z.vy, Math.abs(z.vx)) : 0;
      let d;
      if (z.vx > 1.5) {
        const lNorm = 0.35 + 0.65 * (L / 2.50);
        const vEff = z.vx;
        const dKin = (L * Math.max(0.55, muG) * g * 1.50) / (vEff * vEff + 4.4);
        const dGrip = (0.72 * spRef + 0.028) * lNorm;
        const dHigh = Math.min(lmax, dKin + dGrip + 0.14 / (1 + (vEff / 19.5) * (vEff / 19.5)));
        // Sanfte, durchgaengig differenzierbare progressive Zahnstange (0.70 linear + 0.30 kubisch)
        const prog = 0.70 * uAbs + 0.30 * uAbs * uAbs * uAbs;
        // Stetige Gegenlenk-Freigabe gegen aktiven Schwimmwinkel beta
        const gegenBlend = Math.abs(beta) > 0.015 ? (0.5 + 0.5 * Math.tanh((uLenk * beta) * 28)) : 0;
        const dAvail = dHigh + gegenBlend * Math.max(0, Math.min(lmax, dHigh + Math.abs(beta) * 1.48) - dHigh);
        const dCmd = uSign * prog * dAvail;

        // Kontinuierlicher pneumatischer + mechanischer Nachlauf ueber den gesamten Lenkbereich [0..1]
        // Ausgewogene Front-Geschwindigkeitsrichtung (0.56*a*r) daempft Gegenpendel sauber auf kritische Daempfung.
        const betaV = Math.atan2(z.vy + 0.56 * P.a * z.r, Math.max(vEff, 2.0));
        const vCast = Math.min(1, Math.max(0, (vEff - 1.5) / 5.5));
        const drvCenter = 1 / (1 + 0.20 * gas * splitV);
        // v2.0.15: die Raeder laufen im kleinen Winkel von selbst mit (Geradeauslauf, Wind, Rillen). Im Rutsch haengt die Hilfe am Gas:
        // vom Gas gegangen richtet der Nachlauf das Auto bis rund 14 Grad allein aus, unter Zug hoechstens rund 6 Grad. Bis v2.0.12
        // lenkten die Raeder bei losgelassenem Stick immer bis zu 84 % des Schwimmwinkels gegen: der Rutsch fing sich ohne Zutun, und
        // wer ihn halten wollte, musste in die Kurve hinein lenken.
        const castK = Math.min(0.80, 0.80 * (surf.selfAlign || 0.88)) * vCast * drvCenter;
        const handRel = Math.exp(-3.4 * uAbs * uAbs);
        const castMax = Math.min(lmax * 0.5, 0.28 - 0.17 * vfRallyeSmooth((gas - 0.25) / 0.45));
        const targetCast = castMax * Math.tanh(betaV / castMax);
        // Nachlauf zieht Radeinschlag weich Richtung Front-Geschwindigkeitsvektor betaV (ohne abrupte Schwelle)
        // Schwingt das Auto schneller herum, als der Griff es auf einer Bahn halten kann, laufen die Raeder dagegen (Nachlauf bei hoher
        // Gierrate, Haende locker am Lenkrad). Das nimmt dem Zurueckschnellen aus dem Rutsch die Spitze. Lenkt der Fahrer selbst in die
        // Drehung hinein (Pendel, Einlenken), bleibt die Hilfe weg, bis das Heck zurueckkommt. Aus einem grossen Rutsch (ab rund
        // 8 Grad) wirkt sie noch bis 0,7 s ueber den Nulldurchgang hinaus: wer das Gegenlenken einen Moment zu spaet loest oder von
        // einer Kurve in die naechste schwenkt, landet in einem haltbaren Rutsch auf der anderen Seite und nicht im Dreher.
        const rGr = 0.80 * muG * g / Math.max(4, vEff), rZu = z.r - Math.max(-rGr, Math.min(rGr, z.r)), rSg = z.r >= 0 ? 1 : -1;
        const frei = hand ? 0 : Math.max(vfRallyeSmooth((beta * rSg - 0.08) / 0.15), 1 - vfRallyeSmooth(uLenk * rSg / 0.30));
        const zur = hand ? 0 : vfRallyeSmooth((beta * rSg - 0.14) / 0.12), pAlt = (z.pend || 0) * rSg > 0 ? Math.abs(z.pend) : 0;
        z.pend = rSg * Math.max(zur, pAlt - h / 0.7, 0);
        const rNach = z.r - Math.max(-rGr - 0.15, Math.min(rGr + 0.15, z.r)), nach = (1 - frei) * Math.min(1, 1.6 * Math.abs(z.pend));
        const dAligned = dCmd + handRel * castK * (targetCast - dCmd * 0.35) - 6 * P.a / Math.max(4, vEff) * (frei * rZu + nach * rNach);
        d = Math.max(-lmax, Math.min(lmax, dAligned));
        // Mehr Schraeglauf als das 1,9-Fache des Haftungsscheitels laesst sich nicht in die Kurve hinein halten: die Seitenkraft
        // zieht das Lenkrad zurueck. Voller Ausschlag (Taste, Anschlag des Sticks) haelt so einen Rutsch, statt das Auto umzudrehen.
        if (uAbs > 0.001 && !hand) {
          const grenze = Math.max(-0.10, 1.9 * spRef + Math.atan2(z.vy + P.a * z.r, Math.max(vEff, 3)) * uSign), ueber = d * uSign - grenze;
          if (ueber > 0) d = uSign * (grenze + 0.15 * ueber);
        }
      } else {
        d = uLenk * lmax;
      }

      // Teil-Ackermann (65 %) fuer kurveninneres Vorderrad
      const tn = Math.tan(d), ackHs = hs * 0.65;
      const dl0 = Math.atan((L * tn) / Math.max(0.5, L + ackHs * tn));
      const dl1 = Math.atan((L * tn) / Math.max(0.5, L - ackHs * tn));
      const dl = [dl0, dl1, 0, 0];

      // 2. Fahrwerk: jedes Rad an Feder, Daempfer (Zug haerter als Druck), Stabilisator und Anschlaegen. Alle Wege zaehlen ab der
      // Ruhelage auf ebenem Boden. Die Lastverlagerung kommt aus der Bewegung des Aufbaus: sie braucht Zeit und schwingt nach.
      for (let i = 0; i < 4; i++) {
        ein[i] = F.zr[i] - (F.h + F.n * wx[i] + F.w * wy[i]);
        vein[i] = F.vr[i] - (F.hv + F.nv * wx[i] + F.wv * wy[i]);
      }
      const vAero2 = Math.min(z.vx > 0 ? z.vx : 0, 68), fAero = aeroK * vAero2 * vAero2;
      const geoL = (F.fx < 0 ? antiDive : antiSquat) * F.fx * hSp / L * 0.5;
      let sF = 0, sN = 0, sW = 0, fzS = 0, stoss = 0;
      for (let i = 0; i < 4; i++) {
        const x = ein[i], v = vein[i], xe = FW.xe[i], xa = FW.xa[i], f0 = FW.f0[i];
        // Hauptfeder, darunter eine weiche Zusatzfeder, die das entlastete Rad nach unten drueckt
        let f = Math.max(f0 + FW.k[i] * x, x > -xa ? 0.30 * f0 * (1 + x / xa) : 0) + FW.kb[i] * (x - ein[i ^ 1]);
        // Druck: bei schnellen Stoessen und auf der zweiten Haelfte des Wegs immer haerter (hydraulischer Anschlag: frisst die
        // Landung, statt sie zurueckzugeben). Zug: haelt den Aufbau fest, damit er nach dem Einfedern nicht wieder abhebt.
        if (v > 0) { const p = x > 0.45 * xe ? (x - 0.45 * xe) / (0.55 * xe) : 0; f += FW.ce[i] * v * (1 + 0.35 * Math.min(v, 3) + 6 * p * p); }
        else f -= FW.ca[i] * (v > -0.4 ? -v : 0.4 + 0.5 * (-v - 0.4));
        if (x > 0.6 * xe) { const p = (x - 0.6 * xe) / (0.4 * xe); f += (1.1 * FW.fz0[i] * p * p + (x > xe ? 180 * P.m * (x - xe) : 0)) * (v > 0 ? 1 : 0.35); }
        else if (x < -xa) f += 110 * P.m * (x + xa) + (v < 0 ? 1.2 * P.m * v : 0);
        // Lenkergeometrie: ein Teil der Verlagerung geht sofort, ohne Federweg, aufs Rad
        f += (i < 2 ? -geoL : geoL) - (wy[i] > 0 ? 1 : -1) * (i < 2 ? FW.rcV * F.fyV : FW.rcH * F.fyH) * hSp / tw;
        fA[i] = f; sF += f; sN += f * (wx[i] - FW.xs); sW += f * wy[i];
        // Reifen als steife Feder auf dem Boden: er drueckt nur, er zieht nicht
        const zu = (bo ? bo.z[i] : 0) - F.zr[i];
        let ft = FW.fz0[i] + FW.kt * zu + FW.ct * (bvG[i] - F.vr[i]);
        if (zu > 0.045) ft += 2.0 * FW.kt * (zu - 0.045) * (F.vr[i] < bvG[i] ? 1 : 0.3);   // Felge schlaegt durch
        if (!(ft > 0)) ft = 0;
        else if (bo && ft > 4 * FW.fz0[i]) {   // in der Boeschung gibt der Boden nach
          const ti = (bo.q[i] < 0 ? -bo.q[i] : bo.q[i]) - bo.halb[i] - 3.2;
          if (ti > 0) ft = Math.max(4 * FW.fz0[i], ft * (1 - Math.min(1, ti / 0.6)));
        }
        fz4[i] = ft; fzS += ft;
        const av = ft > 0 ? Math.abs(F.vr[i] - F.hv) : 0;
        if (av > stoss) stoss = av;
      }
      F.hv += h * ((sF - fAero) / FW.ms - g * kompG);
      F.nv += h * ((sN + F.fx * hSp + F.mR - fAero * (0.42 * P.a - 0.58 * P.b)) / FW.Iy - 0.25 * F.nv);
      F.wv += h * ((sW + F.fy * hSp) / FW.Ix - 0.25 * F.wv);
      const gxM = bo ? 0.25 * (bo.gx[0] + bo.gx[1] + bo.gx[2] + bo.gx[3]) : 0, gyM = bo ? 0.25 * (bo.gy[0] + bo.gy[1] + bo.gy[2] + bo.gy[3]) : 0;
      // Kein Ueberschlag: steht der Aufbau weiter schraeg gegen den Boden, als Federweg und Spruenge je brauchen (Aufprall an der
      // Boeschung), faengt ihn ein zunehmendes Gegenmoment. Im normalen Fahren greift es nie.
      const wR = F.w - gyM, nR = F.n - gxM, wU = Math.abs(wR) - 0.24, nU = Math.abs(nR) - 0.28;
      if (wU > 0) F.wv -= h * (110 * wU * (wR > 0 ? 1 : -1) + 16 * Math.min(1, wU * 8) * F.wv);
      if (nU > 0) F.nv -= h * (110 * nU * (nR > 0 ? 1 : -1) + 16 * Math.min(1, nU * 8) * F.nv);
      F.h += h * F.hv; F.n += h * F.nv; F.w += h * F.wv;
      for (let i = 0; i < 4; i++) {
        F.vr[i] += h * ((fz4[i] - fA[i]) / FW.mr - g * kompG);
        F.zr[i] += h * F.vr[i];
      }
      // Flugzeit und Landung (fuer Rumpeln, Ton und Bild)
      const inLuft = fzS < 0.02 * P.m * g;
      if (inLuft) F.luftT += h;
      else { if (F.luftT > 0.10) F.land = Math.max(F.land, Math.min(1, 0.25 + F.luftT * 1.1)); F.luft = F.luftT > 0.10 ? F.luftT : F.luft; F.luftT = 0; }
      if (stoss > F.stoss) F.stoss = stoss;

      const fzV = fz4[0] + fz4[1], fzH = fz4[2] + fz4[3];
      z.fzV = fzV; z.fzH = fzH;
      z.heave = sF / (FW.ms * g);
      // Nicken und Wanken gegen den Boden, ausgedrueckt als die Beschleunigung, die sie im Stand haette
      z.pitch = (F.n - gxM) * 2 * (FW.k[0] * P.a * P.a + FW.k[2] * P.b * P.b) / (P.m * hSp);
      z.roll = (F.w - gyM) * 2 * hs * hs * (FW.k[0] + 2 * FW.kb[0] + FW.k[2] + 2 * FW.kb[2]) / (P.m * hSp);
      z.axS = z.pitch; z.ayS = z.roll;

      // 3. Klassenspezifisches Getriebe (4/5/6-Gang), Smart-Automatik, Schaltwarteschlange, Blip & Kupplungsschlupf
      let gear = Math.max(0, Math.min(gN - 1, z.gear | 0));
      const wVAvg = 0.5 * (w4[0] + w4[1]), wHAvg = 0.5 * (w4[2] + w4[3]);
      const wDrv = drv === 'fwd' ? Math.abs(wVAvg) : drv === 'rwd' ? Math.abs(wHAvg) : (hand ? Math.abs(wVAvg) : (splitV * Math.abs(wVAvg) + (1 - splitV) * Math.abs(wHAvg)));
      const vGround = Math.max(0, Math.abs(z.vx));
      z.vFilt += (vGround - z.vFilt) * (1 - Math.exp(-h / 0.10));

      if (z.shift > 0) z.shift = Math.max(0, z.shift - h);
      if (z.shiftCut > 0) z.shiftCut = Math.max(0, z.shiftCut - h);
      if (z.blipT > 0) z.blipT = Math.max(0, z.blipT - h);
      else z.blip = 0;
      if (z.upHold > 0) z.upHold = (bremse > 0.20 || hand) ? 0 : Math.max(0, z.upHold - h);
      if (z.downCooldown > 0) z.downCooldown = Math.max(0, z.downCooldown - h);
      if (z.shiftHold > 0) z.shiftHold = Math.max(0, z.shiftHold - h);
      if (z.shiftQueueT > 0) {
        z.shiftQueueT = Math.max(0, z.shiftQueueT - h);
        if (z.shiftQueueT <= 0) z.shiftQueue = 0;
      }
      if (z.manOverrideT > 0) z.manOverrideT = Math.max(0, z.manOverrideT - h);

      // Warteschlange aus manueller / Paddel-Schaltung sofort nach Schaltende ausfuehren
      if (z.shift <= 0 && z.shiftQueue !== 0) {
        const qDir = z.shiftQueue;
        z.shiftQueue = 0; z.shiftQueueT = 0;
        vfRallyeApplyShift(z, qDir, P, false);
        gear = Math.max(0, Math.min(gN - 1, z.gear | 0));
      }

      const ratio0 = ratios[gear];
      const rpmWheel = ratio0 * wDrv * rpmScale;
      const rpmGround = ratio0 * vGround * rpmScale;
      const spinRatio = (wDrv - vGround) / Math.max(3.5, vGround);
      const inDrift = Math.abs(beta) > 0.19;

      if (!rev && rpmWheel >= limiterRpm - 180) z.revHold += h;
      else z.revHold = Math.max(0, z.revHold - h * 3.5);

      // Temporaere Paddel-Uebersteuerung im Automatikmodus nur bei extremem Begrenzer-Klemmen oder drohendem Abwuergen loesen
      if (autoShift && z.manOverrideT > 0 && !rev) {
        if ((z.revHold >= 0.45 && gear < gN - 1) || (vGround < 1.8 && gear > 0)) z.manOverrideT = 0;
      }

      if (autoShift && !rev && z.shift <= 0 && z.manOverrideT <= 0 && !inLuft) {   // v2.0.15: im Flug drehen die Raeder frei, dann schaltet die Automatik nicht
        if (gear < gN - 1) {
          const upWot = Math.min(redline - 150, P.upShiftRpm || (redline * 0.945));
          const upLow = idleRpm + (upWot - idleRpm) * 0.56;
          const upThresh = upLow + (upWot - upLow) * Math.pow(gas, 0.72);
          const rpmNextGround = ratios[gear + 1] * vGround * rpmScale;
          const rpmNextWheel = ratios[gear + 1] * Math.max(vGround, wDrv * 0.85) * rpmScale;
          const overRevRoad = rpmGround >= redline * 0.945;
          const lowMu = muG < 0.36;
          const spinGate = (gear === 0 && (lowMu || vGround > 3.0))
            ? (rpmNextWheel >= idleRpm + (redline - idleRpm) * 0.20)
            : (rpmNextGround >= idleRpm + (redline - idleRpm) * 0.18);
          const overRevSpin = rpmWheel >= limiterRpm && z.revHold >= 0.11 && spinGate;
          const driftSpinGuard = inDrift && rpmGround < redline * 0.84 && (spinRatio > 0.12 && z.revHold < 0.18);
          const normUp = !inDrift && bremse < 0.14 && gas > 0.06 && rpmGround >= upThresh && rpmWheel >= upThresh - 180 && rpmNextGround >= idleRpm + 700;
          if (overRevRoad || (overRevSpin && !driftSpinGuard) || normUp) {
            vfRallyeApplyShift(z, 1, P, true);
            gear = z.gear;
          }
        }
        if (gear > 0 && z.shift <= 0) {
          const rpmDownGround = ratios[gear - 1] * vGround * rpmScale;
          const hardDecel = bremse > 0.25 || hand;
          const kickdown = gas > 0.82 && bremse < 0.10 && !hand;
          const downCap = hardDecel ? (redline * 0.85) : kickdown ? (redline * 0.81) : (redline * 0.72);
          const downTrig = hardDecel ? (redline * 0.76) : kickdown ? (redline * 0.56) : (redline * 0.44);
          // Unter Bremse oder Handbremse niemals durch upHold blockieren (schnelle 4->3->2->1 Haarnadel-Folgen)
          // und waehrend Handbremse strikt vGround nutzen (blockierte Hinterraeder duerfen keinen falschen 1. Gang erzwingen).
          const readyDown = hardDecel ? (z.downCooldown <= 0) : (z.upHold <= 0 && z.downCooldown <= 0);
          const speedCond = hand ? (rpmGround < downTrig) : (rpmGround < downTrig && rpmWheel < downTrig + 450);
          // v2.0.15: mit durchdrehenden Raedern zaehlt, wie hoch sie im kleineren Gang drehen wuerden; sonst springt die Automatik auf
          // losem Boden zwischen zwei Gaengen hin und her
          const radFrei = hardDecel || ratios[gear - 1] * wDrv * rpmScale <= redline * 0.90;
          if (readyDown && radFrei && rpmDownGround <= downCap && (speedCond || rpmGround < idleRpm + 850)) {
            vfRallyeApplyShift(z, -1, P, true);
            gear = z.gear;
          }
        }
      }
      z.gear = gear;
      z.shiftHold = Math.max(z.upHold, z.downCooldown);

      const ratioAkt = ratios[gear];
      const rpmWheelAkt = ratioAkt * wDrv * rpmScale;

      // Motor-Drehzahl (z.engRpm) mit Anfahr-Kupplungsschlupf, Schaltabfall & automatischem Zwischengas-Blip
      const revManualDrive = rev && !!z.revManual;
      const revGas = rev ? (revManualDrive ? gas : bremse) : 0;
      const revBrk = rev ? (revManualDrive ? bremse : gas) : bremse;
      if (rev) {
        const rpmRevTarget = Math.max(idleRpm, 3.25 * Math.abs(wDrv) * rpmScale + revGas * 2400);
        z.engRpm += (rpmRevTarget - z.engRpm) * (1 - Math.exp(-h / 0.045));
        z.clutch = z.shift > 0 ? 0.15 : Math.min(1, 0.65 + 0.35 * Math.min(1, Math.abs(wDrv) / 2.2));
      } else if (z.shift > 0) {
        const pSh = 1 - z.shift / Math.max(0.01, z.shiftTotal || 0.085);
        z.clutch = pSh < 0.62 ? 0.06 : Math.min(1, 0.06 + 0.94 * ((pSh - 0.62) / 0.38));
        if (z.shiftDir < 0 && z.blipT > 0) {
          const bTarg = Math.max(rpmWheelAkt, z.blipTargetRpm || rpmWheelAkt);
          z.engRpm += (bTarg - z.engRpm) * (1 - Math.exp(-h / 0.022));
        } else {
          const dropTarg = Math.max(idleRpm, rpmWheelAkt);
          z.engRpm += (dropTarg - z.engRpm) * (1 - Math.exp(-h / 0.042));
        }
      } else {
        const launchTarg = (P.launchRpm || 4600) * (0.56 + 0.44 * gas);
        const inLaunch1 = gear === 0 && gas > 0.12 && rpmWheelAkt < launchTarg;
        const inAntiStall2 = gear === 1 && gas > 0.35 && rpmWheelAkt < idleRpm + 700;
        if (inLaunch1) {
          const slipTarg = Math.max(rpmWheelAkt, launchTarg);
          z.engRpm += (slipTarg - z.engRpm) * (1 - Math.exp(-h / 0.065));
          z.clutch = 0.52 + 0.48 * Math.min(1, rpmWheelAkt / Math.max(900, launchTarg * 0.88));
        } else if (inAntiStall2) {
          const slipTarg = Math.max(rpmWheelAkt, idleRpm + 620 * gas);
          z.engRpm += (slipTarg - z.engRpm) * (1 - Math.exp(-h / 0.075));
          z.clutch = 0.42 + 0.58 * Math.min(1, rpmWheelAkt / (idleRpm + 700));
        } else {
          z.clutch = 1.0;
          const lockTarg = Math.max(idleRpm, rpmWheelAkt);
          z.engRpm += (lockTarg - z.engRpm) * (1 - Math.exp(-h / 0.012));
        }
      }
      z.engRpm = Math.max(idleRpm * 0.85, Math.min(redline + 260, z.engRpm));
      const rpmAkt = z.engRpm;

      // Aufladung (NA / Gruppe-B-Turbo-Lag / S4-Twincharger / Gruppe-A-Restriktor / Rally1-ALS + Hybrid-E-Boost)
      if (ind === 'hybridAls') {
        if (!rev && gas > 0.18) z.alsTimer = 0.65;
        else if (bremse > 0.20 && gas < 0.05) z.alsTimer = 0;
        else z.alsTimer = Math.max(0, z.alsTimer - h);
        const alsFloor = (lfb > 0 ? 0.58 : (z.alsTimer > 0 && bremse < 0.15 ? 0.34 : 0));
        const bMin = lfb > 0 ? 2100 : 2400;
        const bDem = (!rev && gas > 0.12 && rpmAkt > bMin)
          ? Math.min(1, (gas + 0.28 * lfb) * Math.min(1, (rpmAkt - (bMin - 300)) / 1800))
          : 0;
        const bZiel = Math.max(alsFloor, bDem);
        const bRate = bZiel > z.boost ? 6.8 : (lfb > 0 ? 1.8 : 5.8);
        z.boost += (bZiel - z.boost) * (1 - Math.exp(-h * bRate));
      } else if (ind === 'turboLag') {
        const bMin = lfb > 0 ? 3100 : 3500;
        const exh = Math.pow(Math.max(0, Math.min(1, (rpmAkt - (bMin - 400)) / 2400)), 1.45);
        const bZiel = (!rev && gas > 0.22 && rpmAkt > bMin) ? Math.min(1, (gas + 0.22 * lfb) * exh) : 0;
        const spoolFast = 2.0 + 4.2 * Math.max(0, Math.min(1, (rpmAkt - 3600) / 2600));
        const bRate = bZiel > z.boost ? spoolFast : (lfb > 0 ? 2.4 : 4.6);
        z.boost += (bZiel - z.boost) * (1 - Math.exp(-h * bRate));
      } else if (ind === 'twincharger') {
        const bMin = lfb > 0 ? 2600 : 3000;
        const bZiel = (!rev && gas > 0.18 && rpmAkt > bMin)
          ? Math.min(1, (gas + 0.24 * lfb) * Math.min(1, (rpmAkt - (bMin - 400)) / 2200))
          : 0;
        const bRate = bZiel > z.boost ? 4.4 : (lfb > 0 ? 2.2 : 4.8);
        z.boost += (bZiel - z.boost) * (1 - Math.exp(-h * bRate));
      } else if (ind === 'turboMod' || turboK > 0) {
        const bMin = lfb > 0 ? 2200 : 2600;
        const bZiel = (!rev && gas > 0.18 && rpmAkt > bMin)
          ? Math.min(1, (gas + 0.26 * lfb) * Math.min(1, (rpmAkt - (bMin - 300)) / 2000))
          : 0;
        const bRate = bZiel > z.boost ? 5.2 : (lfb > 0 ? 2.2 : 5.2);
        z.boost += (bZiel - z.boost) * (1 - Math.exp(-h * bRate));
      } else {
        z.boost = 0;
      }

      // Rally1 Hybrid E-Boost (Entladung bei Vollgas, Rekuperation beim Bremsen/Schub)
      let eDeploy = 0;
      if ((P.eBoostKw || 0) > 0 && !rev) {
        if (gas > 0.55 && bremse < 0.15 && z.shift <= 0 && z.eBoost > 0.04) {
          eDeploy = Math.min(1, (gas - 0.45) / 0.55) * Math.min(1, z.eBoost / 0.15);
          z.eBoost = Math.max(0, z.eBoost - h * 0.22 * eDeploy);
        } else if ((bremse > 0.10 || gas < 0.08) && vGround > 2.5) {
          z.eBoost = Math.min(1, z.eBoost + h * (0.28 * bremse + 0.06 * (gas < 0.08 ? 1 : 0)));
        }
      }

      z.onLimiter = !rev && rpmAkt >= limiterRpm;
      const revLim = rpmAkt > limiterRpm ? Math.max(0, 1 - (rpmAkt - limiterRpm) / 280) : 1;
      const cutMul = z.shiftCut > 0 ? 0.08 : z.clutch;
      const effGearRadM = ratioAkt * rpmScale * (Math.PI / 30);
      let antriebGes = 0;
      if (rev) {
        const revLimR = z.vx < -13.5 ? Math.max(0, 1 - (-z.vx - 13.5) / 2.5) : 1;
        const tRev = vfRallyeEngineTorque(rpmAkt, P, z.boost, revGas, 0);
        const revRadM = 3.25 * rpmScale * (Math.PI / 30);
        antriebGes = -revGas * Math.min(P.fMax * 0.68, drvEta * tRev.torque * revRadM) * revLimR * cutMul;
      } else if (gas > 0) {
        const tOut = vfRallyeEngineTorque(rpmAkt, P, z.boost, gas, eDeploy);
        // Anfahr-Kupplungsmodulation im 1. Gang gegen exzessiven Stand-Wheelspin (je nach Antriebsart & Achslast)
        // Teillast: die halb offene Drosselklappe gibt bei hoher Drehzahl viel weniger Moment als bei niedriger. Drehen die Raeder
        // durch, laesst der Motor also von selbst nach: ein Rutsch laesst sich mit dem Gas halten. Vollgas bleibt unveraendert.
        const last = gas >= 1 ? 1 : Math.pow(gas, 0.5 + 1.2 * Math.min(1.2, (rpmAkt / redline) * (rpmAkt / redline)));
        const fRaw = last * drvEta * tOut.torque * effGearRadM * revLim * cutMul;
        const drvAxleFz = drv === 'fwd' ? fzV : drv === 'rwd' ? fzH : (fzV + fzH);
        const slipMod = (gear === 0 && vGround < 10.0)
          ? Math.min(1.0, (drvAxleFz * Math.max(0.65, muG) * 1.12) / Math.max(1, fRaw))
          : 1.0;
        const launchBlend = (gear === 0 && vGround < 10.0) ? (1 - Math.min(1, vGround / 10.0)) : 0;
        antriebGes = fRaw * (1 - launchBlend * (1 - slipMod));
      }

      // 4. Antriebsstrang & Zug-/Schub-Sperrdifferenziale (Center-Diff + Front/Rear LSD je Klasse)
      let splitEff = splitV;
      if (drv === 'awd' && !hand) {
        if (activeCenter) {
          // Rally1 aktives Mitteldiff: Zug auf die Nase bei LFB und kontrollierter Drift-Exit
          splitEff = Math.max(0.38, Math.min(0.58, splitV + 0.16 * lfb + 0.08 * gas * Math.min(1, Math.abs(beta) * 2.2)));
        } else if (lfb > 0) {
          splitEff = Math.min(0.56, splitV + 0.14 * lfb);
        }
      }
      // Schwungmasse des Motors an den Antriebsraedern (0,10 kg m^2 mal Uebersetzung im Quadrat, bei offener Kupplung nicht): die
      // Raeder drehen im kleinen Gang nicht mehr in einem Wimpernschlag durch
      const mMotor = hand ? 0 : 0.10 * effGearRadM * effGearRadM * Math.min(1, z.clutch);
      let fAxleV = antriebGes * splitEff;
      let fAxleH = hand ? 0 : antriebGes * (1 - splitEff) * (1 - 0.90 * lfb);
      if (drv === 'awd' && !hand && (lsdCPow > 0 || lsdCCoast > 0)) {
        const cReeng = z.hbRel > 0 ? Math.max(0.15, 1 - z.hbRel / 0.22) : 1.0;
        const onP = antriebGes > 60;
        const actMul = activeCenter ? (onP ? (1.0 + 0.25 * Math.min(1, Math.abs(beta) * 2.5 + 0.5)) : (0.65 - 0.35 * lfb)) : 1.0;
        const cLock = (onP ? lsdCPow * Math.max(0.2, 1 - 1.4 * lfb) : lsdCCoast) * Math.max(0.25, actMul);   // v2.0.15: Linksbremsen oeffnet die Mitte, die Bremse trifft das Heck
        const fCMax = cLock * (Math.abs(antriebGes) * 0.68 + 760 * diffPreload) * cReeng;
        let fC = Math.max(-fCMax, Math.min(fCMax, 1150 * (wHAvg - wVAvg)));
        if (z.hbRel > 0 && fC < 0) fC = 0;
        fAxleV += fC;
        fAxleH -= fC;
      }
      // Front-LSD (AWD & FWD: starker Zug-Lock zieht die Nase aus dem Scheitel, offener Schub fuer agiles Einlenken)
      let fDrv0 = fAxleV * 0.5, fDrv1 = fAxleV * 0.5;
      if (lsdVPow > 0 || lsdVCoast > 0) {
        const onP = fAxleV > 40;
        const fVMax = (onP ? lsdVPow : lsdVCoast) * (onP ? (fAxleV * 0.62 + 420 * diffPreload) : (Math.abs(fAxleV) * 0.24 + 170 * diffPreload));
        const fVL = Math.max(-fVMax, Math.min(fVMax, 720 * (w4[1] - w4[0])));
        fDrv0 += fVL; fDrv1 -= fVL;
      }
      // Rear-LSD (AWD & RWD, sofort entkoppelt bei hydraulischer Handbremse)
      let fDrv2 = fAxleH * 0.5, fDrv3 = fAxleH * 0.5;
      if ((lsdHPow > 0 || lsdHCoast > 0) && !hand) {
        const onP = fAxleH > 40;
        const fHMax = (onP ? lsdHPow : lsdHCoast) * (onP ? (fAxleH * 0.64 + 460 * diffPreload) : (Math.abs(fAxleH) * 0.28 + 190 * diffPreload));
        const fHL = Math.max(-fHMax, Math.min(fHMax, 740 * (w4[3] - w4[2])));
        fDrv2 += fHL; fDrv3 -= fHL;
      }
      const fDrv = [fDrv0, fDrv1, fDrv2, fDrv3];

      // Betriebsbremse (belagsabhaengige Balance + LFB), Motorbremse (mit Kupplungs-/Blip-Entkopplung) & hydraulische Handbremse
      const bTot = revBrk * P.bremsG * (1.36 + 0.90 * lfb) * bremsBelag * P.m * g;
      const biasV = Math.max(0.40, Math.min(0.74, P.bremsVorn + 0.06 - 0.112 * looseFrac - 0.38 * lfb));   // v2.0.15: Asphalt wie im echten Setup weiter vorn
      const bVRad = bTot * biasV * 0.5;
      const bHRad = bTot * (1 - biasV) * 0.5;
      const liftFrac = (!rev && vGround > 1.5) ? Math.max(0, 1 - gas / 0.18) : 0;
      const rpmEbr = 0.42 + 0.58 * Math.min(1.30, rpmAkt / Math.max(3000, redline * 0.72));
      const refMidR = ratios[Math.min(2, gN - 1)];
      const gearEbr = Math.min(1.55, 0.62 + 0.38 * (ratioAkt / Math.max(0.8, refMidR)));
      const ebrClutch = z.clutch * (1 - 0.85 * Math.min(1, z.blip || 0));
      // v2.0.15: die kleinen Saugmotoren der Fronttriebler bremsen schwaecher; sonst frass die Motorbremse vorn genau den Griff,
      // den das Lupfen freigibt, und das Auto drehte beim Lupfen nicht ein
      const schubTot = liftFrac > 0 ? liftFrac * P.m * (drv === 'fwd' ? 1.35 : 2.25) * rpmEbr * gearEbr * ebrClutch : 0;
      const ebrV = schubTot * (drv === 'rwd' ? 0 : (drv === 'fwd' ? 0.5 : splitV * 0.5));
      const ebrH = hand ? 0 : schubTot * (drv === 'fwd' ? 0 : (drv === 'rwd' ? 0.5 : (1 - splitV) * 0.5));
      const hbRad = hand ? P.m * g * 3.10 : 0;

      // 5. Reifen: Reibkurve (Pacejka, streng in der Reibellipse) plus Eingraben auf losem Boden. Beide wirken gegen die
      // Rutschrichtung der Aufstandsflaeche: mehr Gas dreht die Kraft nach vorn und nimmt sie der Seite weg.
      let fxSum = 0, fySum = 0, mzSum = 0, fxR = 0, fyR = 0, fyV = 0, fyH = 0, mRad = 0, fWand = 0;
      let aVSum = 0, aHSum = 0, spinMax = 0, nutzV = 0, nutzH = 0, ellipseMax = 0;

      for (let i = 0; i < 4; i++) {
        const vorn = i < 2;
        const fz = fz4[i], traegt = fz > 1, ab = bo ? bo.ab[i] : 0;
        const fzRatio = Math.max(0.08, fz / Math.max(50, fz0W[i]));
        // Asphalt: doppelte Last gibt weniger als doppelten Griff. Loser Boden umgekehrt: mehr Druck drueckt den Reifen durch die
        // lose Schicht auf festen Grund (darum faehrt man dort schmale Reifen). Deshalb wirken Lupfen, Bremsen in die Kurve hinein,
        // Senken und Kuppen dort staerker: das belastete Vorderrad beisst, das entlastete Heck kommt.
        const sens = Math.max(0.55, Math.min(1.18, Math.pow(fzRatio, looseFrac > 0.5 ? 0.12 : -0.15)));
        // Frontantrieb: das leichte Heck laeuft auf losem Boden nur mit, es schwimmt eher auf
        const gR = (1 - 0.28 * ab) * (vorn ? 1.0 : rearGrip - (drv === 'fwd' ? 0.05 * looseFrac : 0));
        const D = mu * fz * gR * sens;
        const Dx = D * muLong;
        const Dy = D;

        const vxw = z.vx - z.r * wy[i];
        const vyw = z.vy + z.r * wx[i];
        const cd = Math.cos(dl[i]), sd = Math.sin(dl[i]);
        const u = vxw * cd + vyw * sd;
        const q = -vxw * sd + vyw * cd;
        const vWheel = Math.hypot(u, q);
        const uDen = Math.hypot(u, 1.8);
        const kDen = Math.max(uDen, Math.abs(w4[i]), vWheel * 0.85);

        // Relaxationslaenge (snappy Erholung beim Handbrems-Loesen fuer druckvollen Haarnadel-Exit)
        if (traegt) {
          const kapRaw = Math.max(-1.05, Math.min(1.05, (w4[i] - u) / kDen));
          const alRaw = Math.atan2(q, uDen);
          const vRel = Math.max(Math.abs(u), 3.2);
          const rXEff = (!vorn && !hand && z.hbRel > 0) ? relaxX * 0.45 : relaxX;
          al4[i] += (alRaw - al4[i]) * (1 - Math.exp(-vRel * h / relaxY));
          kp4[i] += (kapRaw - kp4[i]) * (1 - Math.exp(-vRel * h / rXEff));
        } else {
          al4[i] *= 0.94; kp4[i] *= 0.94;   // in der Luft: kein Kontakt, der Schlupf baut sich beim Aufsetzen neu auf
        }

        // Konservative Reibellipse: normierter Laengs-/Querschlupf mit einheitlichem Nenner sEq
        // => (fxw / Dx)^2 + (fyw / Dy)^2 = Pacejka(1, B, C, E, sEq)^2 <= 1.0 exakt eingehalten.
        const sx = kp4[i], sy = al4[i];
        const cxSlip = (hand && !vorn) ? 1.0 : looseSlipX;
        const sxEq = sx / cxSlip;
        const sEq = Math.hypot(sxEq, sy);
        const nz = traegt ? sEq / spRef : 0;
        sl4[i] = traegt ? sEq : 0;
        nz4[i] = nz;
        if (vorn) nutzV = Math.max(nutzV, nz); else nutzH = Math.max(nutzH, nz);
        if (vorn) aVSum += al4[i]; else aHSum += al4[i];
        if (traegt) spinMax = Math.max(spinMax, Math.max(0, Math.abs(kp4[i]) - 0.14));

        const lowV = vWheel < 0.35 && Math.abs(w4[i]) < 0.35 ? Math.max(vWheel, Math.abs(w4[i])) / 0.35 : 1.0;
        let fxw = 0, fyw = 0, fxG = 0, fyG = 0;
        if (traegt && sEq > 1e-7) {
          const mNorm = vfRallyePacejka(1.0, B, C, E, sEq) * lowV;
          fxw = Dx * mNorm * (sxEq / sEq);
          fyw = -Dy * mNorm * (sy / sEq);
          const ell = Math.hypot(fxw / Math.max(1e-5, Dx), fyw / Math.max(1e-5, Dy));
          if (ell > ellipseMax) ellipseMax = ell;
          if (grabY > 0.001) {
            const sTot = Math.hypot(sx, sy), xi = sTot / Math.sqrt(1 + sTot * sTot);
            const gk = fz * gR * Math.min(1.5, Math.pow(fzRatio, 0.8)) * xi * (1.6 - 0.6 * xi) / Math.max(1e-6, sTot) * lowV * Math.min(1, Math.max(vWheel, Math.abs(w4[i])) / 2.5);
            // Die Vorderraeder raeumen die Spur frei, hinten greift es besser; durchdrehende Raeder graben sich bis auf festen Grund
            const gv = vorn ? 0.90 : 1.0;
            fxG = grabX * (sx > 0 ? 1.85 : 0.90) * gk * sx * gv;
            fyG = -grabY * gk * sy * gv;
          }
        }
        // Rollwiderstand am Rad, Schieben im losen Material & hydrodynamischer Furt-Widerstand (deterministisch)
        const rollR = fz * (drag * (1 + 1.1 * ab) + 0.10 * plough * Math.min(1, Math.abs(q) / (vWheel + 1.4))) * Math.max(-1, Math.min(1, u / 0.5));
        const fordM = (bo && bo.ford) ? (bo.ford[i] || 0) : 0;
        const hydroR = (traegt && fordM > 0.02 && vWheel > 0.5)
          ? (Math.min(1, fordM / 0.25) * 5.5 * vWheel * vWheel * Math.max(-1, Math.min(1, u / 0.5)))
          : 0;

        // Semi-implizites Raddrehzahl-Update + Rallye-Schwellenbremsen (kein steriles Strassen-ABS, freie Handbremse)
        const inLin = sEq < spRef, mRadI = mW + mMotor * (vorn ? splitEff : 1 - splitEff) * 0.5;
        const kW = traegt && inLin ? (Dx * B * C * 0.65) / (uDen * cxSlip) : 0;
        const wAlt = w4[i];
        let wNext = wAlt + (h * (fDrv[i] - fxw - fxG)) / (mRadI + h * kW);
        const brkThresh = spRef * (1.35 + 0.35 * looseFrac);
        const brkMod = (vWheel > 1.8 && kp4[i] < -brkThresh)
          ? Math.max(0.36, 1 - ((-kp4[i] - brkThresh) / (spRef * 1.6)) * 0.64)
          : 1.0;
        const fBrkI = (vorn ? bVRad : bHRad) * brkMod + (vorn ? ebrV : ebrH) + (vorn ? 0 : hbRad);
        const dwBrk = h * fBrkI / mRadI;
        if (Math.abs(wNext) <= dwBrk) wNext = 0;
        else wNext -= Math.sign(wNext) * dwBrk;
        if (hand && !vorn) wNext *= Math.exp(-h * 62);
        w4[i] = wNext;
        mRad += (wNext - wAlt) / h;

        // Transformation Rad -> Fahrzeugrahmen & Giermoment
        const fxTotW = fxw + fxG - rollR - hydroR;
        const fyTotW = fyw + fyG;
        let fxb = fxTotW * cd - fyTotW * sd;
        let fyb = fxTotW * sd + fyTotW * cd;
        if (bo && bo.rut && traegt && vWheel > 2.5 && (surf.rutPull || 0) > 0.005) {
          const rF = (bo.rut[i] || 0) * (surf.rutPull || 0) * fz * 0.42;
          if (rF) { fxb += rF * bo.ox[i]; fyb += rF * bo.oy[i]; }
        }
        if (bo && traegt) {
          // Unebenheit: was ein Rad an Hub aus dem Boden holt, nimmt sie der Fahrt (Energie bleibt erhalten, der Daempfer frisst sie)
          const vb = Math.hypot(vxw, vyw);
          if (vb > 0.5) {
            const fR = -Math.max(-0.5, Math.min(0.5, bvR[i] / Math.max(3, vb))) * fz / vb;
            fxb += fR * vxw; fyb += fR * vyw;
          }
        }
        fxR += fxb; fyR += fyb;
        if (vorn) fyV += fyb; else fyH += fyb;
        if (bo) {
          // Hangabtrieb: der waagrechte Anteil der Bodenkraft (im Flug null, dann faellt das Auto frei)
          fxb -= fz * bo.gx[i]; fyb -= fz * (bo.gy[i] + quer[i >> 1]);
          // Boeschung und Schneewall neben der Strasse: gibt nach, bremst durch Reibung, dreht das Auto an der Stelle, die anstoesst
          const pen = ((bo.q[i] < 0 ? -bo.q[i] : bo.q[i]) - bo.halb[i] - 4.2) / VF_RALLYE_MASSSTAB;
          if (pen > 0) {
            const ox = bo.ox[i], oy = bo.oy[i], vn = vxw * ox + vyw * oy, weich = surf.snowBank > 0.5 ? 0.6 : 1;
            const fn = Math.min(P.m * 55, P.m * (weich * 150 * pen * (vn > 0 ? 1 : 0.25) + 7 * Math.max(0, vn)));
            const tx = vxw - vn * ox, ty = vyw - vn * oy, vt = Math.hypot(tx, ty), fr = vt > 0.05 ? 0.42 * fn / Math.max(1, vt) : 0;
            fxb -= fn * ox + fr * tx; fyb -= fn * oy + fr * ty;
            fWand += fn;
          }
        }
        fxSum += fxb;
        fySum += fyb;
        mzSum += wx[i] * fyb - wy[i] * fxb;
      }
      F.fx = fxR; F.fy = fyR; F.fyV = fyV; F.fyH = fyH;
      F.mR = Math.max(-7 * P.m, Math.min(7 * P.m, 0.55 * mW * radR * mRad));   // Gegenmoment der Raeder: Gas im Flug hebt die Nase, Bremse senkt sie
      if (fWand > F.wand) F.wand = fWand;

      // 6. Fahrzeug-Gesamtdynamik (Aero-Widerstand inkl. Abtriebs-Drag, natuerliche Gierdynamik)
      const spNow = Math.hypot(z.vx, z.vy);
      const aeroDragK = 0.42 + 0.55 * aeroK;
      const aeroF = aeroDragK * z.vx * Math.abs(z.vx);
      const drvDrag = spNow > 0.2 ? Math.sign(z.vx || 1) * (14 + 3.2 * spNow) : 0;
      const fx = fxSum - aeroF - drvDrag;
      const fy = fySum;

      z.vx += h * (fx / P.m + z.vy * z.r);
      z.vy += h * (fy / P.m - z.vx * z.r);
      const yawDamp = (0.11 + 0.065 * (surf.selfAlign || 0.8)) * z.r * (hand ? 0.16 : 0.90) * (inLuft ? 0.2 : 1);
      z.r += h * (mzSum / (0.86 * P.Iz) - yawDamp);
      z.r = Math.max(-5.8, Math.min(5.8, z.r));

      z.ax = fx / P.m;
      z.ay = fy / P.m;

      if (Math.hypot(z.vx, z.vy) < 0.20 && gas < 0.05 && (!rev || revGas < 0.05)) {
        const stopDamp = Math.exp(-h * 16);
        z.vx *= stopDamp; z.vy *= stopDamp; z.r *= stopDamp;
        for (let i = 0; i < 4; i++) { w4[i] *= stopDamp; al4[i] *= stopDamp; kp4[i] *= stopDamp; }
      }

      z.d = d;
      z.wV = 0.5 * (w4[0] + w4[1]);
      z.wH = 0.5 * (w4[2] + w4[3]);
      z.aV = aVSum * 0.5;
      z.aH = aHSum * 0.5;
      z.spin = spinMax;
      z.nutzV = nutzV;
      z.nutzH = nutzH;
      z.nutzung = Math.max(nutzV, nutzH);
      z.ellipseMax = ellipseMax;
      z.beta = Math.abs(z.vx) > 0.8 ? Math.atan2(z.vy, Math.abs(z.vx)) : 0;
      z.slide = Math.max(0, Math.min(2.5, z.nutzung - 0.96));
      z.sliding = z.nutzung >= 1.0 && Math.hypot(z.vx, z.vy) > 2.0;
    }
    return z;
  }

  function vfRallyePlankeKollision(R, z, spec, sdt) {
    const P = R && R.pts;
    if (!P || P.length < 4 || !z || !spec) return 0;
    const n = P.length;
    const mEcht = (VF.frei && VF.frei.massstab > 0) ? VF.frei.massstab : VF_RALLYE_MASSSTAB;
    const halfL = (typeof VF_AUTO !== 'undefined' && VF_AUTO.L > 0 ? VF_AUTO.L : 4.4 * mEcht) * 0.48;
    const halfW = Math.max((typeof VF_AUTO !== 'undefined' && VF_AUTO.B > 0 ? VF_AUTO.B : 1.9 * mEcht) * 0.48, ((spec.tw || 1.64) * 0.5 + 0.12) * mEcht);
    const ptsL = [
      [halfL, -halfW], [halfL, halfW],
      [-halfL, -halfW], [-halfL, halfW],
      [0, -halfW], [0, halfW],
    ];
    let hintIdx = (z.bo && z.bo.i ? z.bo.i[0] : R.idx) || 0;
    if (hintIdx < 0) hintIdx = 0;
    if (hintIdx > n - 3) hintIdx = n - 3;
    const iz = Math.max(100, 0.86 * (spec.Iz || 1700));
    const m = Math.max(200, spec.m || 1200);
    let maxVn = 0, hitX = VF.x, hitY = VF.y;

    for (let pass = 0; pass < 2; pass++) {
      const rad = (VF.h || 0) * Math.PI / 180;
      const fx = Math.sin(rad), fy = -Math.cos(rad);
      const rx = -fy, ry = fx;
      const hits = [];
      let maxPen = 0, maxSg = 0;

      for (let pk = 0; pk < ptsL.length; pk++) {
        const lx = ptsL[pk][0], ly = ptsL[pk][1];
        const cx = VF.x + fx * lx + rx * ly;
        const cy = VF.y + fy * lx + ry * ly;
        let i = hintIdx, p0 = P[i], p1 = P[i + 1], a0 = 0, a1 = 0;
        for (let it = 0; it < 48; it++) {
          a0 = (cx - p0.x) * p0.fx + (cy - p0.y) * p0.fy;
          if (a0 < 0 && i > 0) { i--; p1 = p0; p0 = P[i]; continue; }
          a1 = (cx - p1.x) * p1.fx + (cy - p1.y) * p1.fy;
          if (a1 > 0 && i < n - 3) { i++; p0 = p1; p1 = P[i + 1]; continue; }
          break;
        }
        const t = Math.max(0, Math.min(1, a0 / Math.max(1e-6, a0 - a1)));
        const mx = p0.nx + (p1.nx - p0.nx) * t, my = p0.ny + (p1.ny - p0.ny) * t;
        const ml = Math.sqrt(mx * mx + my * my) || 1, ux = mx / ml, uy = my / ml;
        const q = ((cx - p0.x - (p1.x - p0.x) * t) * ux + (cy - p0.y - (p1.y - p0.y) * t) * uy) / ml;
        const halb = p0.halb + (p1.halb - p0.halb) * t;
        const sg = q < 0 ? -1 : 1, aq = q < 0 ? -q : q;
        const qLim = halb + VF_RALLYE_PLANKE_Q;
        if (aq > qLim && vfRallyeHatPlanke(R, i, sg)) {
          const pen = aq - qLim;
          hits.push({ pen, sg, lx, ly, cx, cy, inX: -sg * ux, inY: -sg * uy });
          if (pen > maxPen) { maxPen = pen; maxSg = sg; }
        }
      }
      if (!hits.length) break;
      let armLx = 0, armLy = 0, cX = 0, cY = 0, inX = 0, inY = 0, cnt = 0;
      for (let hi = 0; hi < hits.length; hi++) {
        const h = hits[hi];
        if (h.sg !== maxSg || h.pen < maxPen - 0.18) continue;
        armLx += h.lx; armLy += h.ly; cX += h.cx; cY += h.cy; inX += h.inX; inY += h.inY; cnt++;
      }
      if (!cnt) break;
      armLx /= cnt; armLy /= cnt; cX /= cnt; cY /= cnt;
      const inLen = Math.hypot(inX, inY) || 1;
      inX /= inLen; inY /= inLen;

      const push = maxPen + 0.015;
      VF.x += inX * push;
      VF.y += inY * push;
      if (z.bo) { z.bo.x = VF.x; z.bo.y = VF.y; }

      const lxM = armLx / mEcht, lyM = armLy / mEcht;
      const nLx = inX * fx + inY * fy, nLy = inX * rx + inY * ry;
      const tLx = -nLy, tLy = nLx;
      const vpx = z.vx - z.r * lyM, vpy = z.vy + z.r * lxM;
      const vnIn = -(vpx * nLx + vpy * nLy);
      if (vnIn > 0) {
        const rn = lxM * nLy - lyM * nLx;
        const invEff = (1 / m) + (rn * rn) / iz;
        const e = vnIn > 3 ? 0.16 : 0.08;
        const jn = (1 + e) * vnIn / invEff;
        const vt = vpx * tLx + vpy * tLy;
        const rt = lxM * tLy - lyM * tLx;
        const invEffT = (1 / m) + (rt * rt) / iz;
        const jt = vt !== 0 ? -Math.sign(vt) * Math.min(0.24 * jn, Math.abs(vt) / invEffT) : 0;
        z.vx += (jn * nLx + jt * tLx) / m;
        z.vy += (jn * nLy + jt * tLy) / m;
        z.r = Math.max(-5.8, Math.min(5.8, z.r + (jn * rn + 0.35 * jt * rt) / iz));
        if (vnIn > 4 && Math.abs(nLx) > 0.45 && z.w4) {
          for (let wk = 0; wk < 4; wk++) z.w4[wk] += (z.vx - z.w4[wk]) * 0.40;
        }
        if (vnIn > maxVn) { maxVn = vnIn; hitX = cX; hitY = cY; }
      }
    }

    const hR = (VF.h || 0) * Math.PI / 180, seite = (hitX - VF.x) * Math.cos(hR) + (hitY - VF.y) * Math.sin(hR) > 0 ? 1 : -1;
    if (maxVn > 0) schleifKlang(Math.hypot(z.vx, z.vy), seite * 0.6);   // v2.1.6 (80j): Blech schleift an der Planke entlang
    if (maxVn > 0.8) {
      const now = typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : performance.now();
      if (VF.plankeStossAt === undefined || now - VF.plankeStossAt > 220) {
        VF.plankeStossAt = now;
        if (typeof vfUltraFunken === 'function') vfUltraFunken(hitX, hitY, Math.min(28, 5 + maxVn * 2.2), Math.min(1, maxVn / 12));
        if (typeof playCrashFxStaerke === 'function') playCrashFxStaerke(maxVn, { woran: 'schiene', richtung: seite > 0 ? 'rechts' : 'links' });
        if (typeof padRumble === 'function') padRumble(Math.min(1, 0.30 + maxVn * 0.045), Math.min(1, 0.25 + maxVn * 0.04), Math.min(180, 75 + maxVn * 6), 'crash');
        if (typeof rmStoss === 'function') { try { rmStoss(Math.min(1, 0.25 + maxVn * 0.06)); } catch (e) { /* egal */ } }
      }
    }
    return maxVn;
  }

  // Orientierte 2D-Box-Kollision fuer Schikanen (Strohballen/Reifen), Dorfhaeuser, Sektor-Pfeiler & Service-Zelte.
  function vfRallyeObjektKollision(R, z, spec) {
    if (!R || !R.chunks || !z || !spec) return 0;
    const mEcht = (VF.frei && VF.frei.massstab > 0) ? VF.frei.massstab : VF_RALLYE_MASSSTAB;
    const halfL = (typeof VF_AUTO !== 'undefined' && VF_AUTO.L > 0 ? VF_AUTO.L : 4.4 * mEcht) * 0.46;
    const halfW = Math.max((typeof VF_AUTO !== 'undefined' && VF_AUTO.B > 0 ? VF_AUTO.B : 1.9 * mEcht) * 0.46, ((spec.tw || 1.64) * 0.5 + 0.10) * mEcht);
    const ptsL = [[halfL, -halfW], [halfL, halfW], [-halfL, -halfW], [-halfL, halfW], [0, -halfW], [0, halfW]];
    const iz = Math.max(100, 0.86 * (spec.Iz || 1700));
    const m = Math.max(200, spec.m || 1200);
    let maxVn = 0, hitX = VF.x, hitY = VF.y, hitArt = 'wand';
    const rad = (VF.h || 0) * Math.PI / 180;
    const fx = Math.sin(rad), fy = -Math.cos(rad), rx = -fy, ry = fx;

    R.chunks.forEach((ch) => {
      const boxes = ch.kollBoxen;
      if (!boxes || !boxes.length) return;
      for (let bi = 0; bi < boxes.length; bi++) {
        const bx = boxes[bi];
        if (Math.abs((bx.s || 0) - (R.s || 0)) > 65) continue;
        const dxC = VF.x - bx.x, dyC = VF.y - bx.y;
        const maxR = bx.hl + bx.hw + halfL + 2;
        if (dxC * dxC + dyC * dyC > maxR * maxR) continue;
        let bestPen = 0, inX = 0, inY = 0, armLx = 0, armLy = 0, cX = 0, cY = 0;
        for (let pk = 0; pk < ptsL.length; pk++) {
          const lx = ptsL[pk][0], ly = ptsL[pk][1];
          const px = VF.x + fx * lx + rx * ly, py = VF.y + fy * lx + ry * ly;
          const dx = px - bx.x, dy = py - bx.y;
          const bl = dx * bx.fx + dy * bx.fy, bw = dx * bx.rx + dy * bx.ry;
          const penL = bx.hl - Math.abs(bl), penW = bx.hw - Math.abs(bw);
          if (penL > 0 && penW > 0) {
            let pen, nx, ny;
            if (penW <= penL) { pen = penW; const sg = bw >= 0 ? 1 : -1; nx = bx.rx * sg; ny = bx.ry * sg; }
            else { pen = penL; const sg = bl >= 0 ? 1 : -1; nx = bx.fx * sg; ny = bx.fy * sg; }
            if (pen > bestPen) { bestPen = pen; inX = nx; inY = ny; armLx = lx; armLy = ly; cX = px; cY = py; }
          }
        }
        if (bestPen > 0) {
          const push = bestPen + 0.02;
          VF.x += inX * push; VF.y += inY * push;
          if (z.bo) { z.bo.x = VF.x; z.bo.y = VF.y; }
          const lxM = armLx / mEcht, lyM = armLy / mEcht;
          const nLx = inX * fx + inY * fy, nLy = inX * rx + inY * ry;
          const tLx = -nLy, tLy = nLx;
          const vpx = z.vx - z.r * lyM, vpy = z.vy + z.r * lxM;
          const vnIn = -(vpx * nLx + vpy * nLy);
          if (vnIn > 0) {
            const rn = lxM * nLy - lyM * nLx;
            const invEff = (1 / m) + (rn * rn) / iz;
            const rest = bx.art === 'schikane' ? 0.10 : 0.18;
            const jn = (1 + rest) * vnIn / invEff;
            const vt = vpx * tLx + vpy * tLy;
            const rt = lxM * tLy - lyM * tLx;
            const invEffT = (1 / m) + (rt * rt) / iz;
            const jt = vt !== 0 ? -Math.sign(vt) * Math.min(0.32 * jn, Math.abs(vt) / invEffT) : 0;
            z.vx += (jn * nLx + jt * tLx) / m;
            z.vy += (jn * nLy + jt * tLy) / m;
            z.r = Math.max(-5.8, Math.min(5.8, z.r + (jn * rn + 0.35 * jt * rt) / iz));
            if (vnIn > 3 && z.w4) { for (let wk = 0; wk < 4; wk++) z.w4[wk] += (z.vx - z.w4[wk]) * 0.45; }
            if (vnIn > maxVn) { maxVn = vnIn; hitX = cX; hitY = cY; hitArt = bx.art || 'wand'; }
          }
        }
      }
    });

    if (maxVn > 1.0) {
      const now = typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : performance.now();
      if (VF.plankeStossAt === undefined || now - VF.plankeStossAt > 220) {
        VF.plankeStossAt = now;
        const seite = (hitX - VF.x) * rx + (hitY - VF.y) * ry > 0 ? 'rechts' : 'links';
        if (hitArt !== 'schikane' && typeof vfUltraFunken === 'function') vfUltraFunken(hitX, hitY, Math.min(24, 4 + maxVn * 2.0), Math.min(1, maxVn / 12));
        if (typeof playCrashFxStaerke === 'function') playCrashFxStaerke(maxVn, { woran: hitArt === 'schikane' ? 'reifen' : 'mauer', richtung: seite });
        if (typeof padRumble === 'function') padRumble(Math.min(1, 0.34 + maxVn * 0.05), Math.min(1, 0.28 + maxVn * 0.04), Math.min(190, 80 + maxVn * 7), 'crash');
        if (typeof rmStoss === 'function') { try { rmStoss(Math.min(1, 0.28 + maxVn * 0.06)); } catch (e) { /* egal */ } }
      }
    }
    return maxVn;
  }

  function vfRallyePhysikTeil(sdt, st, lenk) {
    const R = VF.rallye;
    const mEcht = (VF.frei && VF.frei.massstab > 0) ? VF.frei.massstab : VF_RALLYE_MASSSTAB;
    const spec = vfRallyeCarSpec(typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    if (!VF.rp) {
      const v0 = Math.max(0, (st.speedKmh || 0) * TACHO_SCALE / 3.6);
      VF.rp = {
        vx: v0, vy: 0, r: 0, wV: v0, wH: v0, ax: 0, ay: 0, d: 0, gear: 0, shift: 0, rev: false,
        aV: 0, aH: 0, spin: 0, nutzung: 0, nutzV: 0, nutzH: 0, beta: 0, slide: 0, sliding: false,
      };
    }
    const z = VF.rp;
    const ty = typeof throttleY === 'number' ? throttleY : 0;
    let gas = Math.max(0, ty), bremse = Math.max(0, -ty);
    if (typeof pedalRawGas === 'number' && typeof pedalRawBrake === 'number' && pedalRawGas > 0.01 && pedalRawBrake > 0.01 && !z.rev) {
      gas = pedalRawGas;
      bremse = pedalRawBrake;
    }
    try { gas = gasKennlinie(gas, physEngine.config.throttleGamma); bremse = gasKennlinie(bremse, physEngine.config.brakeGamma); } catch (e) { /* roh */ }
    const surf = (R && R.lastMix) || VF_RALLYE_SURFACES[1];
    const altGang = z.gear | 0;
    const altRev = !!z.rev;
    // v2.0.15: Boden unter jedem Rad im selben festen Teilschritt wie die Physik (bisher Hangabtrieb, Kuppe und Boeschung je Bild)
    let boden = null;
    if (R && R.pts && R.pts.length > 4) {
      if (!z.bo) { z.bo = vfRallyeBodenNeu(R.idx); z.fw = null; }
      if (z.fw && Math.hypot(VF.x - z.bo.x, VF.y - z.bo.y) > 2.5) { z.bo.i.fill((vfRallyeProj(R, VF.x, VF.y) || R).idx || 0); z.fw = null; }   // versetzt: neu aufsetzen
      boden = vfRallyeBodenRaeder(R, VF.x, VF.y, VF.h, spec, z.bo);
    }
    const autoShift = typeof vfSchaltungAuto === 'function' ? vfSchaltungAuto() : true;
    vfRallyePhysikSchritt(z, {
      lenk, gas, bremse, hand: !!VF.handbremse, autoShift,
      mu: (physEngine && physEngine.config && physEngine.config.gripScale) || 1,
      regen: R ? R.regen : 0,
      kompG: VF.kompG || 1,
      abseits: !!VF.abseits,
      boden,
    }, sdt, spec, surf);

    if (st) {
      const ratios = vfRallyeGearRatios(spec);
      const redline = vfRallyeRedline(spec);
      const idleRpm = spec.idleRpm || (typeof IDLE_RPM === 'number' ? IDLE_RPM : 1400);
      const gH = Math.max(0, Math.min(ratios.length - 1, z.gear | 0));
      if ((z.gear !== altGang || !!z.rev !== altRev) && typeof playShiftSound === 'function') {
        try { playShiftSound(z.rev || z.gear < altGang ? -1 : 1, 1); } catch (e) { /* */ }
      }
      const wDrv = vfRallyeDrivenSpeed(z, spec, !!VF.handbremse);
      const rpm = Number.isFinite(z.engRpm) ? z.engRpm : vfRallyeRpm(wDrv, gH, spec);
      st.currentGear = z.rev ? -1 : gH;
      st.driveMode = z.rev ? 'reverse' : 'forward';
      st.rpm = Math.max(idleRpm, Math.min(redline, rpm));
      st.rpmFrac = Math.max(0, Math.min(1, (st.rpm - idleRpm) / Math.max(1000, redline - idleRpm)));
      st.speedKmh = Math.max(Math.hypot(z.vx, z.vy), Math.abs(wDrv) * 0.72) * 3.6 / TACHO_SCALE * (z.vx < -0.2 ? -1 : 1);
      st.isShifting = z.shiftCut !== undefined ? z.shiftCut > 0 : z.shift > 0;
      st.onLimiter = !!z.onLimiter;
      st.engineLoad = Math.max(gas, (z.blipT > 0 && z.blip > 0) ? z.blip * 0.85 : 0);
      st.vfNutzung = z.nutzung || 0;
    }
    VF.ax = z.ax; VF.ay = z.ay;
    VF.pitch = z.bo ? 0 : Math.max(-0.068, Math.min(0.068, -(Number.isFinite(z.pitch) ? z.pitch : (VF.ax || 0)) * 0.0034));   // v2.0.15: auf der Etappe nickt der echte Aufbau (vfRallyeFederBild)
    VF.h += z.r * sdt * 180 / Math.PI;
    const sp = Math.hypot(z.vx, z.vy);
    const rich = VF.h * Math.PI / 180 + (sp > 0.05 ? Math.atan2(z.vy, z.vx) : 0);
    const vE = sp * mEcht;
    VF.x += Math.sin(rich) * vE * sdt;
    VF.y -= Math.cos(rich) * vE * sdt;
    if (z.bo) { z.bo.x = VF.x; z.bo.y = VF.y; }
    if (R && R.pts && R.pts.length > 4) {
      vfRallyePlankeKollision(R, z, spec, sdt);
      vfRallyeObjektKollision(R, z, spec);
    }
    VF.lenkWinkel = z.d || 0;
    if (!VF.dyn) VF.dyn = { vy: 0, r: 0 };
    VF.dyn.vy = z.vy; VF.dyn.r = z.r; VF.dyn.aH = z.aH || 0; VF.dyn.aV = z.aV || 0;
    VF.dyn.nutzung = z.nutzung || 0; VF.dyn.nutzV = z.nutzV || 0; VF.dyn.nutzH = z.nutzH || 0;
    VF.dyn.slide = z.slide || 0;
    const wDisplay = 0.5 * (Math.abs(z.wV) + Math.abs(z.wH));
    VF.raddreh = ((VF.raddreh || 0) + wDisplay * mEcht * sdt / (0.335 * VF_EINHEITEN_JE_M)) % (Math.PI * 2);
  }

  function vfRallyePhysikAusgabe(ps, steer, rawThrottle, rawBrake, headlightsOn) {
    const z = typeof VF !== 'undefined' && VF ? VF.rp : null;
    const lfbBrake = (typeof pedalRawGas === 'number' && typeof pedalRawBrake === 'number' && pedalRawGas > 0.01 && pedalRawBrake > 0.05 && !(z && z.rev)) ? pedalRawBrake : 0;
    const effThrottle = (lfbBrake > 0) ? Math.max(rawThrottle || 0, pedalRawGas) : (rawThrottle || 0);
    const effBrake = Math.max(rawBrake || 0, lfbBrake);
    const revAuto = !!(z && z.rev && !z.revManual);
    const isBraking = revAuto ? ((rawThrottle || 0) > 0.05) : (effBrake > 0.05);
    const headAn = !!headlightsOn;
    if (ps) {
      const blipLoad = (z && z.blipT > 0 && z.blip > 0) ? z.blip * 0.85 : 0;
      ps.engineLoad = Math.max(0, Math.min(1, Math.max(effThrottle, blipLoad)));
      ps.virtualSpeed = z ? Math.hypot(z.vx || 0, z.vy || 0) : Math.max(0, Math.abs(ps.speedKmh || 0) * TACHO_SCALE / 3.6);
      ps.isShifting = !!(z && (z.shiftCut !== undefined ? z.shiftCut > 0 : z.shift > 0));
      ps.onLimiter = !!(z && z.onLimiter);
    }
    // v2.0.32: Bremslicht & Scheinwerfer direkt in physEngine.outputs.lights spiegeln (vfModellMalen / Ultra lesen dort).
    if (typeof physEngine !== 'undefined' && physEngine) {
      if (!physEngine.outputs) physEngine.outputs = {};
      if (!physEngine.outputs.lights) physEngine.outputs.lights = { head: false, brake: false };
      physEngine.outputs.lights.head = headAn;
      physEngine.outputs.lights.brake = isBraking;
    }
    return { lights: { head: headAn, brake: isBraking }, steer, throttle: effThrottle };
  }

  function vfRallyeManuellGang(dir, opts) {
    const o = opts || {};
    const z = o.z || (typeof VF !== 'undefined' && VF ? VF.rp : null);
    if (!z) return false;
    const spec = o.spec || vfRallyeCarSpec(typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    const autoMode = o.autoMode !== undefined ? !!o.autoMode : (typeof vfSchaltungAuto === 'function' ? vfSchaltungAuto() : false);
    const dSign = dir > 0 ? 1 : -1;

    // Paddel-Eingriff im Automatikmodus aktiviert temporaere manuelle Haltezeit (3,2 s)
    if (autoMode) z.manOverrideT = 3.2;

    // Schaltwarteschlange: Klick waehrend aktivem Schaltvorgang wird gepuffert statt verschluckt
    if (z.shift > 0) {
      z.shiftQueue = dSign;
      z.shiftQueueT = 0.28;
      return true;
    }

    const ok = vfRallyeApplyShift(z, dSign, spec, false);
    if (ok && !o.silent && typeof playShiftSound === 'function') {
      try { playShiftSound(dSign, 1); } catch (e) { /* */ }
    }
    return ok;
  }

  // ---- Untergrundfarbige Staub-, Schnee-, Matsch- und Gischtwolken (schwellensynchron) ----
  // GEMELDET (23.12.2026): "Die staubwolken sind in verfolger modus auch sehr stark, evtl. Etwas weniger (vor allem keine staubwolken auf
  // asphalt)". Auf trockenem Asphalt gibt es keine Wolken mehr, auch nicht beim Rutschen (bis v2.0.15 heller Reifenrauch, der wie Staub
  // aussah); im Regen bleibt die Gischt. Die Verfolgerkameras fahren durch die eigene Fahne: dort weniger, kleinere und duennere Wolken,
  // und was zwischen Auto und Kamera liegt, wird zur Kamera hin durchsichtig (vfRallyeStaubSicht, gerufen von beiden Zeichnern).
  const VF_RALLYE_STAUB_KAM = { menge: 0.7, dichte: 0.68, gross: 0.8 }, VF_RALLYE_STAUB_VOLL = { menge: 1, dichte: 1, gross: 1 };
  function vfIstInnenraumKamera() {
    return (typeof vfKameraId === 'function' && vfKameraId() === 'cockpit')
      || !!(typeof VF !== 'undefined' && VF && VF.vr && VF.vr.modus === 0);
  }
  function vfRallyeStaubKam() { const id = vfKameraId(); return id === 'haube' || id === 'oben' ? VF_RALLYE_STAUB_VOLL : VF_RALLYE_STAUB_KAM; }
  function vfRallyeStaubSicht(p, auge) {
    if (!VF.rallye || !p.staub || !auge) return 1;
    const D = Math.hypot(VF.x - auge[0], VF.y - auge[2]);
    if (D < 5) return 1;   // Motorhaube, von oben (v2.0.16 Selbsttest erwartet 1 bei D < 5)
    const t = Math.max(0, Math.min(1, (Math.hypot(p.x - auge[0], p.z - auge[2]) / D - 0.25) / 0.65));
    return t * t * (3 - 2 * t);
  }
  // v2.0.32: Im Cockpit (2D & VR) keinen Staub, Rauch oder Gischt IM Innenraum anzeigen — nur deutlich ausserhalb der Kabine.
  function vfRauchCockpitSicht(p, groesse, auge) {
    if (!vfIstInnenraumKamera() || !VF || !auge || !p) return 1;
    const rad = Math.max(0.6, (groesse || 1) * 0.56);
    const py = p.boden === undefined ? (p.y || 0) : Math.max(p.y || 0, p.boden + (groesse || 1) * 0.5);
    const eyeDist = Math.hypot(p.x - auge[0], py - auge[1], p.z - auge[2]);
    const eyeMin = Math.max(2.6, rad * 1.18);
    if (eyeDist <= eyeMin) return 0;
    const hRad = (VF.h || 0) * Math.PI / 180;
    const fx = Math.sin(hRad), fz = -Math.cos(hRad), rx = Math.cos(hRad), rz = Math.sin(hRad);
    const dx = p.x - VF.x, dz = p.z - VF.y;
    const locF = dx * fx + dz * fz, locR = dx * rx + dz * rz;
    const halfL = (typeof VF_AUTO !== 'undefined' && VF_AUTO.L ? VF_AUTO.L : 8.2) * 0.56;
    const halfB = (typeof VF_AUTO !== 'undefined' && VF_AUTO.B ? VF_AUTO.B : 3.5) * 0.60;
    const ex = Math.max(0, Math.abs(locR) - halfB), ez = Math.max(0, Math.abs(locF) - halfL);
    const boxDist = Math.hypot(ex, ez);
    const boxMin = rad * 0.96;
    if (boxDist <= boxMin) return 0;
    const tBox = Math.min(1, (boxDist - boxMin) / 1.8);
    const tEye = Math.min(1, (eyeDist - eyeMin) / 2.2);
    const k = Math.min(tBox, tEye);
    return k * k * (3 - 2 * k);
  }
  function vfRallyeStaubSchritt(dt, vMs) {
    const R = VF.rallye;
    if (!R) return;
    const P = VF.rauch || (VF.rauch = []);
    const hatVol = typeof vfVolRauchPhysik === 'function';
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      if (p.t >= p.leben) { P.splice(i, 1); continue; }
      if (hatVol) vfVolRauchPhysik(p, dt);
      else { p.y += p.steig * dt; p.x += p.vx * dt; p.z += p.vz * dt; }
    }
    const M = VF.moto || null;
    const z = VF.rp || { aH: 0, spin: 0, nutzung: 0, slide: 0 };
    const slide = M ? Math.min(2.0, Math.abs(M.vy || 0) / 3.2 + (M.rearSlip || 0) * 0.9) : Math.min(2.0, Math.max(0, z.slide || ((z.nutzung || 0) - 0.96)));
    const spin = M ? Math.min(1.5, (M.rearSlip || 0) * 1.45 + (M.roostBurst > 0 ? 0.65 : 0)) : Math.min(1.5, z.spin || 0);
    const mix = R.lastMix || VF_RALLYE_SURFACES[1];
    const nass = R.regen || 0;
    const inFord = R.inFord || 0;
    const istAsphalt = mix.id === 'asphalt' && !VF.abseits;
    const istEis = mix.id === 'eis' && !VF.abseits;

    // v2.0.15 / v2.1.42: Staub kommt nur von Raedern, die den Boden beruehren: im Flug keiner, beim Aufsetzen ein Stoss.
    if (M && M.airborne) { VF.staubSoll = 0; return; }
    const f4 = !M && z.fz4 && z.fw ? z.fz4 : null, traegt = f4 ? [0, 1, 2, 3].filter((k) => f4[k] > 1) : null;
    if (traegt && !traegt.length) { VF.staubSoll = 0; return; }
    const lande = M ? (M.roostBurst > 0.25 ? 0.85 : 0) : (z.fw && z.fw.landStaub > 0 ? z.fw.landStaub : 0);
    const menge = VF.abseits ? Math.max(0.5, mix.dustRate) : mix.dustRate, K = vfRallyeStaubKam();
    if (lande) {
      if (!M && z.fw) z.fw.landStaub = 0;
      if (!istAsphalt || inFord > 0.08) VF.staubSoll = (VF.staubSoll || 0) + (M ? 5 : 16) * lande * Math.max(1.2, menge) / 2 * (1 - 0.5 * nass) * K.menge;
    }

    if (istAsphalt && nass < 0.22 && inFord <= 0.08) { VF.staubSoll = 0; return; }
    if (!(vMs > 1.8) && !(spin > 0.15)) { VF.staubSoll = 0; return; }

    const L = typeof vfRauchStufe === 'function' ? vfRauchStufe() : 1;
    let rate = 0;
    if (inFord > 0.08) {
      // Massive weisse Bugwelle / Wasserfontaene beim Durchfahren einer Furt!
      rate = (vMs * 3.8 + spin * 22) * Math.min(1.4, 0.55 + inFord * 2.4) * L;
    } else if (istAsphalt) {
      rate = vMs * 1.15 * nass * 1.85 * L;
    } else if (istEis) {
      rate = (vMs * 0.22 + slide * 22 + spin * 18) * menge * L;
    } else {
      const rollBasis = vMs > 4.5 ? (vMs - 4.5) * 0.72 : 0;
      rate = (rollBasis + slide * 30 + spin * 20) * menge * (VF.abseits ? 1.25 : 1.0) * (1 - 0.28 * nass) * L;
    }
    if (rate < 0.1) { VF.staubSoll = 0; return; }
    VF.staubSoll = (VF.staubSoll || 0) + rate * dt * K.menge;

    const baseH = typeof vfHzSpieler === 'function' ? vfHzSpieler().z : 0;
    const hRad = (VF.h || 0) * Math.PI / 180;
    const fx = Math.sin(hRad), fz = -Math.cos(hRad), rx = Math.cos(hRad), rz = Math.sin(hRad);
    const col = inFord > 0.08
      ? [0.84, 0.90, 0.95]
      : [0, 1, 2].map((i) => mix.dustCol[i] + (mix.dustWetCol[i] - mix.dustCol[i]) * (istAsphalt ? 1 : nass));
    const wucht = Math.min(1.3, vMs / 24);
    const maxCap = Math.min(145, Math.round(78 * Math.max(1, L * 0.9)));
    const nz4 = z.nutz4;
    const hatKies = typeof vfVolStaubKiesSpawn === 'function';

    while (VF.staubSoll >= 1) {
      VF.staubSoll -= 1;
      if (P.length >= maxCap) P.shift();
      let radIdx = Math.floor(Math.random() * 4);
      if (nz4 && (slide > 0.08 || spin > 0.15)) {
        const s0 = Math.max(0.05, nz4[0] - 0.75), s1 = Math.max(0.05, nz4[1] - 0.75);
        const s2 = Math.max(0.05, nz4[2] - 0.75), s3 = Math.max(0.05, nz4[3] - 0.75);
        let r = Math.random() * (s0 + s1 + s2 + s3);
        radIdx = r < s0 ? 0 : (r -= s0) < s1 ? 1 : (r -= s1) < s2 ? 2 : 3;
      }
      if (traegt && !(f4[radIdx] > 1)) radIdx = traegt[Math.floor(Math.random() * traegt.length)];
      const vorn = M ? false : (radIdx < 2), seite = (radIdx & 1) ? 1 : -1;
      const langs = M ? (VF_AUTO.L * 0.36) : (vorn ? -(VF_AUTO.L * 0.24) : (VF_AUTO.L * 0.42));
      const quer = M ? ((Math.random() - 0.5) * 0.30) : (VF_AUTO.B * 0.52 * seite);
      const hell = 0.88 + Math.random() * 0.24;
      const px = VF.x - fx * langs + rx * quer + (Math.random() - 0.5) * 0.5;
      const pz = VF.y - fz * langs + rz * quer + (Math.random() - 0.5) * 0.5;
      const isSpray = inFord > 0.08;
      const pvx = -fx * (1.8 + 4.2 * wucht) + rx * seite * (isSpray ? (3.6 + Math.random() * 3.8) : (0.8 + Math.random() * 1.4)) + (Math.random() - 0.5) * 1.2;
      const pvz = -fz * (1.8 + 4.2 * wucht) + rz * seite * (isSpray ? (3.6 + Math.random() * 3.8) : (0.8 + Math.random() * 1.4)) + (Math.random() - 0.5) * 1.2;
      P.push({
        x: px,
        y: baseH + (isSpray ? 0.52 : 0.36), boden: baseH,
        z: pz,
        t: 0,
        leben: isSpray ? (0.72 + 0.52 * wucht + Math.random() * 0.32) : (1.20 + 0.90 * wucht + 0.35 * Math.min(1, slide) + Math.random() * 0.45),
        steig: isSpray ? (3.4 + Math.random() * 2.6 + 2.8 * wucht) : (0.85 + Math.random() * 0.9 + 0.95 * wucht),
        vx: pvx, vz: pvz,
        s0: (isSpray ? 0.72 : 0.55 + Math.random() * 0.35) / Math.sqrt(Math.max(1, L)),
        s1: (isSpray ? (3.4 + 3.2 * wucht) : (2.8 + 3.0 * wucht + 1.4 * Math.min(1.5, slide + spin * 0.5) + Math.random() * 0.9)) / Math.pow(Math.max(1, L), 0.25) * K.gross,
        a0: Math.min(0.68, (isSpray ? (0.38 + 0.26 * wucht) : (0.24 + 0.22 * wucht + 0.18 * Math.min(1.5, slide + spin * 0.5)) * (1 - 0.35 * nass))) * K.dichte,
        dreh: Math.random() * 6.3,
        spin: (Math.random() - 0.5) * 2.6,
        farbe: [Math.min(1, col[0] * hell), Math.min(1, col[1] * hell), Math.min(1, col[2] * hell)],
        staub: true,
        wispy: isSpray || (istAsphalt && nass >= 0.22),
        typ: isSpray ? 'gischt' : mix.id,
      });
      if (hatKies && (isSpray || (!istAsphalt && (slide > 0.10 || spin > 0.16 || vMs > 10))) && Math.random() < (isSpray ? 0.55 : 0.30)) {
        vfVolStaubKiesSpawn(P, {
          x: px, y: baseH + 0.26, z: pz, vx: pvx * 0.85, vz: pvz * 0.85, boden: baseH,
          farbe: isSpray ? [0.86, 0.92, 0.98] : col, n: isSpray ? 2 : 1, maxCap, wucht,
          art: isSpray ? 'schnee' : mix.id,
        });
      }
    }
  }

  // ---- Beifahrer-Pacenotes (kompakte Pfeil-Symbole + Stimme, siehe DER BEIFAHRER unten) ----
  var VF_RALLYE_NOTEN_STORE = 'omegasim-vf-rallye-noten';
  var VF_RALLYE_STIMME_STORE = 'omegasim-vf-rallye-stimme';
  function vfRallyeNotenAn() {
    try { return localStorage.getItem(VF_RALLYE_NOTEN_STORE) !== 'aus'; } catch (e) { return true; }
  }
  function vfRallyeStimmeAn() {
    try { return localStorage.getItem(VF_RALLYE_STIMME_STORE) !== 'aus'; } catch (e) { return true; }
  }
  function vfRallyeNotenUmschalten() {
    const neu = !vfRallyeNotenAn();
    try { localStorage.setItem(VF_RALLYE_NOTEN_STORE, neu ? 'an' : 'aus'); } catch (e) { /* egal */ }
    const el = VF.ui && VF.ui.rallyeNoten;
    if (el) el.hidden = !neu;
    return neu;
  }
  function vfRallyeNoteFarbe(n) {
    if (n.typ === 'belag') return n.surf === 'eis' ? 'rn-eis' : 'rn-belag';
    if (n.typ === 'wetter' || n.typ === 'furt') return 'rn-eis';
    if (n.typ === 'kuppe' || n.typ === 'sprung' || n.typ === 'tunnel' || n.typ === 'eng') return 'rn-warn';
    if (n.typ === 'bruecke' || n.typ === 'schikane') return 'rn-orange';
    if (n.typ === 'rillen') return 'rn-belag';
    if (n.typ === 'sektor') return 'rn-gruen';
    if (n.grad <= 1) return 'rn-rot';
    if (n.grad <= 3) return 'rn-orange';
    if (n.grad === 4) return 'rn-gelb';
    return 'rn-gruen';
  }

  function vfRallyeNoteSvg(n) {
    if (n.typ === 'belag') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M5 27L11 9h14l6 18z" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M18 11v5m0 4v5" stroke="currentColor" stroke-width="2.6" stroke-dasharray="3 2"/></svg>';
    }
    if (n.typ === 'wetter') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M9 21a6 6 0 0 1 1-12 7 7 0 0 1 13 2 5 5 0 0 1 2 10z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M13 25l-2 6m7-6l-2 6m7-6l-2 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
    }
    if (n.typ === 'kuppe') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M4 25c6-12 22-12 28 0" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M18 7v8m-4-4l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    if (n.typ === 'sprung') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M4 28l9-10h10l9 10" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 14c4-7 14-7 18 0m-4-2l4 2-1-4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    if (n.typ === 'bruecke') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M4 16h28M7 16v12m22-12v12M7 24c4-6 18-6 22 0M7 12h22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    }
    if (n.typ === 'furt') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M5 23c3-3 5-3 8 0s5 3 8 0 5-3 10 0M5 29c3-3 5-3 8 0s5 3 8 0 5-3 10 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M18 7l-4 7a4 4 0 0 0 8 0z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>';
    }
    if (n.typ === 'tunnel') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M6 29V17a12 12 0 0 1 24 0v12M11 29V18a7 7 0 0 1 14 0v11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    }
    if (n.typ === 'schikane') {
      const flC = n.dir < 0 ? ' transform="translate(36 0) scale(-1 1)"' : '';
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><g' + flC + '><path d="M13 30v-6l10-6v-6l-5-5m-3 4l3-4 4 3" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 24h7M6 14h7" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></g></svg>';
    }
    if (n.typ === 'eng') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M8 30l6-11V6M28 30l-6-11V6" fill="none" stroke="currentColor" stroke-width="3.0" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    if (n.typ === 'rillen') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M5 14c3-4 6-4 9 0s6 4 9 0 5-4 8 0M5 24c3-4 6-4 9 0s6 4 9 0 5-4 8 0" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
    }
    if (n.typ === 'sektor') {
      return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><path d="M7 29V9h22v20M7 15h22" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 9v6m8-6v6" stroke="currentColor" stroke-width="2.4"/></svg>';
    }
    const fl = n.dir < 0 ? ' transform="translate(36 0) scale(-1 1)"' : '';
    const g = Math.max(1, Math.min(6, n.grad | 0));
    const dPath = g === 1
      ? 'M11 30V14c0-6 14-6 14 0v10m-4.5-3.5L25 26l4.5-5.5'
      : g === 2
        ? 'M11 30V14L23 22m-5.5 1L24 23l1.5-6.5'
        : g === 3
          ? 'M12 30V13h14m-5-5l6 5-6 5'
          : g === 4
            ? 'M13 30V18c0-6 4-9 13-11m-5.5-2.5L27 6.8l-3.8 5.2'
            : g === 5
              ? 'M15 30V18c0-5 2.5-8 8-11m-5.5-.8L24 6.5l-2 6'
              : 'M16 30V14l4.5-8m-5.2 2.2L20.8 5l2.5 5.4';
    const extra = n.mod === 'kuppe' ? '<path d="M7 8c3-3 6-3 9 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".9"/>'
      : n.mod === 'machtZu' ? '<circle cx="29" cy="29" r="3" fill="currentColor"/>'
      : n.mod === 'nichtSchneiden' ? '<path d="M25 25l6 6m0-6l-6 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
      : n.mod === 'offCamber' ? '<path d="M23 29l9-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' : '';
    return '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><g' + fl + '><path d="' + dPath + '" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>' + extra + '</svg>';
  }

  function vfRallyeNoteTitel(n) {
    if (n.typ === 'belag') return t(n.surfName || 'Schotter');
    if (n.typ === 'wetter') return t(n.mod === 'schnee' ? 'Schneefall' : 'Regen');
    if (n.typ === 'kuppe') return t('Kuppe');
    if (n.typ === 'sprung') return t('Sprung');
    if (n.typ === 'bruecke') return t('Brücke');
    if (n.typ === 'furt') return t('Wasserdurchfahrt');
    if (n.typ === 'tunnel') return t(n.mod === 'galerie' ? 'Galerie' : 'Tunnel');
    if (n.typ === 'schikane') return t('Schikane') + ' ' + (n.dir < 0 ? t('Links') : t('Rechts'));
    if (n.typ === 'eng') return t(n.mod === 'dorf' ? 'Ortsdurchfahrt' : 'Engstelle');
    if (n.typ === 'rillen') return t(n.mod === 'wellen' ? 'Wellen' : 'Spurrillen');
    if (n.typ === 'sektor') return t('Sektor');
    const dirTxt = n.dir < 0 ? t('Links') : t('Rechts');
    if (n.grad === 1) return t('Haarnadel') + ' ' + dirTxt;
    return dirTxt + ' ' + n.grad;
  }

  function vfRallyeNoteModText(n) {
    if (!n.mod || n.typ === 'wetter') return '';
    if (n.mod === 'lang') return t('lang');
    if (n.mod === 'eng') return t('eng');
    if (n.mod === 'machtZu') return t('macht zu');
    if (n.mod === 'machtAuf') return t('macht auf');
    if (n.mod === 'kuppe') return t('über Kuppe');
    if (n.mod === 'in') return t('direkt');
    if (n.mod === 'voll') return t('voll');
    if (n.mod === 'offCamber') return t('hängt');
    if (n.mod === 'nichtSchneiden') return t('nicht schneiden');
    return '';
  }

  const VF_RALLYE_BELAGWORT = { asphalt: ['Asphalt', 'asphalt'], schotter: ['Schotter', 'gravel'], erde: ['Erde', 'dirt'], schnee: ['Schnee', 'snow'], eis: ['Eis', 'ice'], matsch: ['Matsch', 'mud'] };
  const VF_RALLYE_ZUSATZ = {
    eng: [', eng', ', tight'], lang: [' lang', ' long'], machtZu: [', macht zu', ', tightens'],
    machtAuf: [', macht auf', ', opens'], kuppe: [' über Kuppe', ' over crest'],
  };
  const VF_RALLYE_WEITEN = [30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 250, 300];
  function vfRallyeSprechText(n, spr) {
    const i = spr === 'de' ? 0 : 1, w = (a, b) => (i ? b : a);
    if (n.typ === 'belag') return w('Achtung, ', 'Caution, ') + (VF_RALLYE_BELAGWORT[String(n.surf || '').toLowerCase()] || VF_RALLYE_BELAGWORT.schotter)[i] + '!';
    if (n.typ === 'wetter') return n.mod === 'schnee' ? w('Schneefall setzt ein.', 'Snow starting.') : w('Regen setzt ein.', 'Rain starting.');
    if (n.typ === 'kuppe' || n.typ === 'sprung') return w('Kuppe voll.', 'Flat crest.');
    if (n.typ === 'furt') return w('Achtung, Matsch!', 'Caution, mud!');
    if (n.typ === 'schikane') return n.dir < 0 ? w('Links 2, macht zu.', 'Left 2, tightens.') : w('Rechts 2, macht zu.', 'Right 2, tightens.');
    // Visuelle Sonder-Badges (Bruecke, Tunnel/Galerie, Engstelle/Dorf, Wellen, Sektor) erscheinen klar im Pacenote-HUD;
    // gesprochen werden ausschliesslich Bausteine aus der aufgenommenen Supertonic-3-F4-Stimme (keine Roboterstimme).
    if (n.typ === 'bruecke' || n.typ === 'tunnel' || n.typ === 'eng' || n.typ === 'rillen' || n.typ === 'sektor') return '';
    const g = Math.max(1, Math.min(6, n.grad | 0)), seite = n.dir < 0 ? w('links', 'left') : w('rechts', 'right');
    let s = g === 1 ? w('Haarnadel ', 'hairpin ') + seite : seite + ' ' + g;
    if (n.mod === 'in' && g <= 4) s = w('direkt ', 'into ') + s;
    else if (VF_RALLYE_ZUSATZ[n.mod]) s += VF_RALLYE_ZUSATZ[n.mod][i];
    return s.charAt(0).toUpperCase() + s.slice(1) + '.';
  }
  function vfRallyeNoteAb(R, s, nurWeg) {
    let m = null;
    for (let i = 0; i < R.noten.length; i++) { const x = R.noten[i]; if (!x.gesprochen && x.s >= s && (!m || x.s < m.s) && !(nurWeg && x.typ !== 'kurve' && x.typ !== 'kuppe' && x.typ !== 'sprung')) m = x; }
    return m;
  }
  function vfRallyeAnsageSchritt(R, vMs) {
    if (!R || (typeof soundEnabled !== 'undefined' && !soundEnabled)) return;
    if (typeof rennPauseAktiv === 'function' && rennPauseAktiv()) return;
    const B = R.beifahrer || (R.beifahrer = { bis: 0, ort: 0, nr: 0, quellen: null, auf: null, uhr: 0, geladen: false });
    if (!B.geladen && audioCtx) { B.geladen = true; stimmeLaden('beifahrer', lang); }
    for (let i = 0; i < R.noten.length; i++) if (R.noten[i].s - R.s < -12) R.noten[i].gesprochen = true;
    const n = vfRallyeNoteAb(R, -1e9), weg = n ? n.s - R.s : 1e9;
    if (weg > Math.max(70, Math.min(210, 55 + vMs * 3.4))) return;
    if (performance.now() < B.bis) { if (weg > Math.max(8, vMs * 0.8) || B.ort > R.s) return; vfRallyeStimmeStill(R); }
    n.gesprochen = true;
    if (!vfRallyeStimmeAn()) return;
    const spCode = stimmeSprache(lang);
    let text = vfRallyeSprechText(n, spCode), letzte = n;
    if (!text) return;
    if (n.typ === 'kurve' || n.typ === 'kuppe' || n.typ === 'sprung') {
      for (let m = vfRallyeNoteAb(R, letzte.s, true); m && m.mod === 'in' && m.s - letzte.sEnd < 4; m = vfRallyeNoteAb(R, letzte.s, true)) {
        m.gesprochen = true;
        const mTxt = vfRallyeSprechText(m, spCode);
        if (mTxt) text += ' ' + mTxt;
        letzte = m;
      }
      const d = vfRallyeNoteAb(R, letzte.s, true), weit = d ? d.s - letzte.sEnd : 0;
      if (weit >= 25 && weg > vMs * 1.5) {
        text += ' ' + VF_RALLYE_WEITEN.reduce((a, b) => (Math.abs(b - weit) < Math.abs(a - weit) ? b : a)) + '.';
      }
    }
    B.ort = letzte.s; B.bis = performance.now() + 2500;
    vfRallyeSprechen(R, text);
  }
  function vfRallyeStimmeStill(R) {
    const B = R && R.beifahrer; if (!B) return;
    B.nr++; B.bis = 0; clearTimeout(B.uhr); if (B.auf) { B.auf(); B.auf = null; }
    for (const q of B.quellen || []) { try { q.stop(); q.disconnect(); } catch (e) { /* schon fertig */ } }
    B.quellen = null;
  }
  async function vfRallyeSprechen(R, text, fallbackText) {
    const B = R.beifahrer, nr = ++B.nr, spr = lang; if (B.auf) { B.auf(); B.auf = null; }
    const da = audioCtx && audioCtx.state === 'running';
    let satz = da ? await stimmeSatz(text, spr, 'beifahrer', 1200) : null;
    if (nr !== B.nr || VF.rallye !== R || !soundEnabled) return;
    // Sanfter Fallback auf garantiert gepackte Clips im Nur-Clip-Modus, falls neue Stage-3-Phrasen noch nicht im Ogg stecken.
    if (!satz && da && fallbackText && typeof stimmeGeraetDarf === 'function' && !stimmeGeraetDarf()) {
      satz = await stimmeSatz(fallbackText, spr, 'beifahrer', 900);
      if (nr !== B.nr || VF.rallye !== R || !soundEnabled) return;
    }
    if (satz) {
      const p = stimmePlanen(satz, 'beifahrer'), ms = (p.ende - audioCtx.currentTime) * 1000, auf = B.auf = stimmeSenken(0.6);
      B.quellen = p.quellen; B.bis = performance.now() + ms + 60; B.uhr = setTimeout(auf, ms); return;
    }
    if (!rennstandWebSpeechVerfuegbar()) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = stimmeSprache(spr) === 'de' ? 'de-DE' : 'en-US'; u.rate = 1.25; u.volume = Math.min(1, ST.laut);
      const st = rennstandBrowserStimmeFinden(); if (st) u.voice = st;
      window.speechSynthesis.speak(u); B.bis = performance.now() + 400 + text.length * 60;
    } catch (e) { /* Sprachausgabe optional */ }
  }

  function vfRallyeHudBauen(schicht) {
    if (!schicht) return;
    schicht.classList.add('vf-rallye-aktiv');
    let el = schicht.querySelector('.vf-rallye-noten');
    if (!el) {
      el = document.createElement('div');
      el.className = 'vf-rallye-noten';
      el.setAttribute('data-i18n-skip', '');
      schicht.appendChild(el);
    }
    const hud = schicht.querySelector('.vf-hud');
    if (hud && !hud.querySelector('.vf-r-meta')) {
      const meta = document.createElement('div');
      meta.className = 'vf-r-meta';
      meta.innerHTML =
        '<div class="vf-z"><span class="vf-lbl">' + t('Distanz') + '</span><b class="vf-r-dist">0.00 km</b></div>'
        + '<div class="vf-z"><span class="vf-lbl">' + t('Region') + '</span><span class="vf-r-region">–</span></div>'
        + '<div class="vf-z"><span class="vf-lbl">' + t('Untergrund') + '</span><span class="vf-r-belag">–</span></div>'
        + '<div class="vf-z"><span class="vf-lbl">' + t('Wetter') + '</span><span class="vf-r-wetter">–</span></div>'
        + '<div class="vf-z"><span class="vf-lbl">' + t('Sektor') + '</span><span class="vf-r-sektor">S1</span></div>'
        + '<div class="vf-z"><span class="vf-lbl">' + t('Bestweite') + '</span><span class="vf-r-rekord">0.00 km</span></div>';
      const ab = hud.querySelector('.vf-abseits');
      hud.insertBefore(meta, ab || null);
    }
    if (VF.ui) {
      VF.ui.rallyeNoten = el;
      VF.ui.rDist = schicht.querySelector('.vf-r-dist');
      VF.ui.rRegion = schicht.querySelector('.vf-r-region');
      VF.ui.rBelag = schicht.querySelector('.vf-r-belag');
      VF.ui.rWetter = schicht.querySelector('.vf-r-wetter');
      VF.ui.rSektor = schicht.querySelector('.vf-r-sektor');
      VF.ui.rRekord = schicht.querySelector('.vf-r-rekord');
    }
  }

  function vfRallyeHud() {
    const R = typeof VF !== 'undefined' && VF ? VF.rallye : null;
    const u = typeof VF !== 'undefined' && VF ? VF.ui : null;
    if (!R || !u) return;
    if (typeof vfCockpitHudKlasse === 'function') vfCockpitHudKlasse();
    if (u.ck && u.ck.box && !u.ck.box.hidden) u.ck.box.hidden = true;
    const A = R.hudCache;
    const wk = VF.wetterKnopf;
    if (wk) {
      const nass = R.regen > 0.35;
      if (VF.wetterNass !== nass) { VF.wetterNass = nass; wk.classList.toggle('vf-an', nass); wk.setAttribute('aria-pressed', nass ? 'true' : 'false'); }
    }
    const kmStr = (R.distM / 1000).toFixed(2) + ' km';
    if (u.rDist && A.d !== kmStr) { A.d = kmStr; u.rDist.textContent = kmStr; }
    const rekStr = (Math.max(R.rekordM, R.distM) / 1000).toFixed(2) + ' km';
    if (u.rRekord && A.rk !== rekStr) { A.rk = rekStr; u.rRekord.textContent = rekStr; }
    const regTxt = t((R.lastBiome && R.lastBiome.name) || 'Alpenpass');
    if (u.rRegion && A.rg !== regTxt) { A.rg = regTxt; u.rRegion.textContent = regTxt; }
    const secTxt = 'S' + (R.sektorNr || 1) + (R.letzterSplit ? (' · ' + R.letzterSplit) : '');
    if (u.rSektor && A.sk !== secTxt) { A.sk = secTxt; u.rSektor.textContent = secTxt; }
    const ptNow = R.pts && R.pts[R.idx || 0];
    const sA = ptNow ? VF_RALLYE_SURFACES[ptNow.surfA] : null;
    const sB = ptNow ? VF_RALLYE_SURFACES[ptNow.surfB] : null;
    const inTrans = ptNow && sA && sB && sA !== sB && ptNow.blend > 0.02 && ptNow.blend < 0.98;
    const belTxt = inTrans ? (t(sA.name) + ' → ' + t(sB.name)) : t((R.lastMix && R.lastMix.name) || 'Schotter');
    if (u.rBelag && A.bl !== belTxt) { A.bl = belTxt; u.rBelag.textContent = belTxt; }
    const wTxt = R.regen > 0.25 ? (R.snowFactor > 0.5 ? t('Schnee') : t('Regen')) : t('Trocken');
    if (u.rWetter && A.wt !== wTxt) { A.wt = wTxt; u.rWetter.textContent = wTxt; }
    if (u.modus) {
      const mTxt = t('Infinite Rallye');
      if (A.m !== mTxt) { A.m = mTxt; u.modus.textContent = mTxt; }
    }
    if (u.abseits && u.abseits.hidden === !!VF.abseits) u.abseits.hidden = !VF.abseits;

    // Kommende 3 Pacenotes als kompakte Pfeil-Symbole (ohne Kasten, ohne Text/Meter)
    if (u.rallyeNoten) {
      const zeigen = vfRallyeNotenAn();
      if (u.rallyeNoten.hidden === zeigen) u.rallyeNoten.hidden = !zeigen;
      if (zeigen) {
        const komm = [];
        for (let i = 0; i < R.noten.length && komm.length < 3; i++) {
          const n = R.noten[i];
          if (n.s - R.s >= -8 && n.s - R.s <= 450) komm.push(n);
        }
        const key = komm.map((n) => n.id).join('|');
        if (A.nk !== key) {
          A.nk = key;
          u.rallyeNoten.innerHTML = komm.map((n, idx) => {
            const kl = 'vf-rn-item ' + vfRallyeNoteFarbe(n) + (idx === 0 ? ' vf-rn-akt' : '');
            return '<div class="' + kl + '" aria-label="' + vfRallyeNoteTitel(n).replace(/"/g, '&quot;') + '">'
              + '<div class="vf-rn-ico">' + vfRallyeNoteSvg(n) + '</div></div>';
          }).join('');
        }
      }
    }

    // Standard-Tacho-Block unten Mitte aktualisieren
    const st = physEngine.state;
    const kmh = Math.round(typeof vfAnzeigeKmh === 'function' ? vfAnzeigeKmh(st.speedKmh) : Math.abs(st.speedKmh || 0) * TACHO_SCALE);
    const ua = u.alt;
    const set = (el, k, v) => { if (el && ua[k] !== v) { ua[k] = v; el.textContent = v; } };
    set(u.tempo, 'v', String(kmh));
    if (u.gang) {
      const gg = st.driveMode === 'reverse' ? 'R' : String((st.currentGear | 0) + 1);
      set(u.gang, 'g', gg);
    }
    if (u.rpm) set(u.rpm, 'r', String(Math.round((st.rpm || 0) / 50) * 50));
    if (u.dreh) {
      const frac = Math.max(0, Math.min(1, st.rpmFrac || 0));
      const segs = Math.round(frac * 20);
      if (ua.ds !== segs) { ua.ds = segs; u.dreh.style.setProperty('--f', (segs / 20).toFixed(2)); }
    }
  }

  function vfRallyePollerSchritt(R, dt, carX, carY, carZ, carH, carVx, carVz, vMs, nr) {
    const rad = carH * Math.PI / 180;
    const fx = Math.sin(rad), fz = -Math.cos(rad);
    const rx = Math.cos(rad), rz = Math.sin(rad);
    const halfW = (typeof VF_AUTO !== 'undefined' ? VF_AUTO.B : 3.5) * 0.56;
    const halfL = (typeof VF_AUTO !== 'undefined' ? VF_AUTO.L : 8.2) * 0.54;
    const ds = VF_RALLYE_DS_M * 18;
    const fl = R.fliegPoller || (R.fliegPoller = []);

    R.chunks.forEach((ch) => {
      const list = ch.poller;
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.hit || Math.abs(p.s - R.s) > ds) continue;
        const dx = p.x - carX, dz = p.z - carZ;
        const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
        if (Math.abs(lx) < halfW + p.rad && Math.abs(lz) < halfL + p.rad) {
          p.hit = true;
          const sg = lx >= 0 ? 1 : -1;
          const impV = Math.max(8, vMs * VF_RALLYE_MASSSTAB);
          const jit = (R.rng ? R.rng() : Math.random()) - 0.5;
          p.vx = carVx * 1.24 + (rx * sg * (0.36 + Math.abs(jit) * 0.35) + fx * 0.25) * impV * 0.45;
          p.vz = carVz * 1.24 + (rz * sg * (0.36 + Math.abs(jit) * 0.35) + fz * 0.25) * impV * 0.45;
          p.vy = 4.6 + Math.min(14.5, impV * 0.34) + (R.rng ? R.rng() : Math.random()) * 2.8;
          p.wx = (6 + Math.random() * 8) * (Math.random() < 0.5 ? 1 : -1);
          p.wy = (4 + Math.random() * 7) * sg;
          p.wz = (6 + Math.random() * 8) * (Math.random() < 0.5 ? 1 : -1);
          p.settled = false;
          fl.push(p);
          if (fl.length > 36) fl.shift();
          if (VF.rp) VF.rp.vx *= 0.985;
          if (typeof padRumble === 'function') padRumble(0.28, 0.22, 70, 'kerb', nr);
          vfRallyePollerTon(R, p.typ);
        }
      }
    });

    for (let i = fl.length - 1; i >= 0; i--) {
      const p = fl[i];
      if (Math.abs(p.s - R.s) > 220) { fl.splice(i, 1); continue; }
      if (p.settled) continue;
      p.vy -= 18.0 * dt;
      const airD = Math.exp(-0.35 * dt);
      p.vx *= airD; p.vz *= airD;
      p.x += p.vx * dt; p.cy += p.vy * dt; p.z += p.vz * dt;
      p.angX += p.wx * dt; p.angY += p.wy * dt; p.angZ += p.wz * dt;
      const gY = (typeof vfRallyeBodenH === 'function' ? vfRallyeBodenH(R, p.x, p.z) : p.groundY) + Math.min(0.18, p.hh * 0.26);
      if (p.cy <= gY) {
        p.cy = gY;
        if (Math.abs(p.vy) > 1.4) {
          p.vy = -p.vy * 0.36;
          p.vx *= 0.62; p.vz *= 0.62;
          p.wx *= 0.55; p.wy *= 0.55; p.wz *= 0.55;
        } else {
          p.vy = 0; p.vx *= 0.72; p.vz *= 0.72;
          p.wx *= 0.5; p.wy *= 0.5; p.wz *= 0.5;
          if (Math.hypot(p.vx, p.vz) < 0.25) { p.vx = 0; p.vz = 0; p.wx = 0; p.wy = 0; p.wz = 0; p.settled = true; }
        }
      }
    }
  }

  function vfRallyeBandNodesStep(R, nodes, segRest, dt, windX, windY, windZ, attachX, attachY, attachZ, carVx, carVz, phaseOffset, freeAir) {
    const n = nodes.length;
    if (n < 2) return;
    if (attachX !== undefined) {
      nodes[0].x = attachX; nodes[0].y = attachY; nodes[0].z = attachZ;
      nodes[0].vx = carVx; nodes[0].vy = 0; nodes[0].vz = carVz;
    }
    const vTrail = Math.hypot(carVx || 0, carVz || 0);
    const tx = vTrail > 1 ? -carVx / vTrail : 0;
    const tz = vTrail > 1 ? -carVz / vTrail : 1;
    const px = -tz, pz = tx;
    const tS = R.timeS || 0;
    const damp = Math.exp(-(freeAir ? 2.4 : 3.4) * dt);

    for (let i = 0; i < n; i++) {
      const nd = nodes[i];
      if (nd.postRef && nd.postRef.hit) nd.pinned = false;
      if (i === 0 && attachX !== undefined) continue;
      if (nd.pinned) {
        nd.x = nd.origX; nd.y = nd.origY; nd.z = nd.origZ;
        nd.vx = 0; nd.vy = 0; nd.vz = 0;
        continue;
      }
      if (attachX !== undefined) {
        // Kurzes Mitreissen beim Aufprall: starkes Hoch- und Seitwaertsflattern entlang der Welle i
        const amp = (0.28 + 0.14 * (i / Math.max(1, n - 1))) * Math.max(6, vTrail);
        const wv = tS * (13 + vTrail * 0.45) - i * 1.15 + (phaseOffset || 0);
        const sideW = Math.sin(wv) * amp * 2.4;
        const vertW = Math.cos(wv * 1.35) * amp * 1.05;
        nd.vx += (tx * Math.max(10, vTrail * 1.35) + px * sideW + windX) * dt;
        nd.vy += (2.4 + vertW + windY) * dt;
        nd.vz += (tz * Math.max(10, vTrail * 1.35) + pz * sideW + windZ) * dt;
      } else if (freeAir) {
        // v2.0.38: Einmaliges Hochflattern im Fahrtwind-Sog, dann leichtes Herabsegeln als Kunststoffband
        const wv = tS * 11.5 - i * 0.95 + (phaseOffset || 0);
        const swirl = 4.8 + 2.4 * (i / Math.max(1, n - 1));
        nd.vx += (Math.sin(wv) * swirl + windX) * dt;
        nd.vy += (-2.25 + Math.cos(wv * 1.35) * 2.6 + windY) * dt;
        nd.vz += (Math.cos(wv * 0.88) * swirl + windZ) * dt;
      } else {
        const wv = tS * 5.2 + i * 0.9 + (nd.s || 0);
        nd.vx += (Math.sin(wv) * 3.8 + windX) * dt;
        nd.vy += (-4.2 + Math.cos(wv * 1.4) * 1.4 + windY) * dt;
        nd.vz += (Math.cos(wv * 0.8) * 3.8 + windZ) * dt;
      }
      nd.vx *= damp; nd.vy *= damp; nd.vz *= damp;
      nd.x += nd.vx * dt; nd.y += nd.vy * dt; nd.z += nd.vz * dt;
      const gY = (nd.baseY !== undefined ? nd.baseY : carY_fallback(R, nd)) + 0.14;
      if (nd.y < gY) { nd.y = gY; if (nd.vy < 0) nd.vy = 0; }
    }
    function carY_fallback(Rf, nd) { return typeof vfRallyeBodenH === 'function' ? vfRallyeBodenH(Rf, nd.x, nd.z) : 0; }

    // 3 Laengen-Constraints gegen Ueberdehnung / Zacken
    for (let it = 0; it < 3; it++) {
      for (let i = 0; i < n - 1; i++) {
        const a = nodes[i], b = nodes[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz) || 1e-4;
        const err = (d - segRest) / d;
        const aFix = a.pinned || (i === 0 && attachX !== undefined);
        const bFix = b.pinned;
        if (aFix && bFix) continue;
        if (aFix) { b.x -= dx * err; b.y -= dy * err; b.z -= dz * err; }
        else if (bFix) { a.x += dx * err; a.y += dy * err; a.z += dz * err; }
        else {
          a.x += dx * err * 0.5; a.y += dy * err * 0.5; a.z += dz * err * 0.5;
          b.x -= dx * err * 0.5; b.y -= dy * err * 0.5; b.z -= dz * err * 0.5;
        }
      }
    }
  }

  function vfRallyeBaenderSchritt(R, dt, carX, carY, carZ, carH, carVx, carVz, vMs) {
    const rad = carH * Math.PI / 180;
    const fx = Math.sin(rad), fz = -Math.cos(rad);
    const rx = Math.cos(rad), rz = Math.sin(rad);
    const halfW = (typeof VF_AUTO !== 'undefined' ? VF_AUTO.B : 3.5) * 0.58;
    const halfL = (typeof VF_AUTO !== 'undefined' ? VF_AUTO.L : 8.2) * 0.56;
    const carBands = R.carBaender || (R.carBaender = []);

    R.chunks.forEach((ch) => {
      const ba = ch.baender;
      if (!ba) return;
      for (let bi = ba.length - 1; bi >= 0; bi--) {
        const b = ba[bi];
        if (Math.abs((b.minS + b.maxS) * 0.5 - R.s) > 130) continue;
        let hitIdx = -1, bestD2 = 1e9, hitLx = 0, hitLz = 0;
        const vE = vMs * VF_RALLYE_MASSSTAB;
        for (let k = 0; k < b.nodes.length; k++) {
          const nd = b.nodes[k];
          const dx = nd.x - carX, dz = nd.z - carZ, d2 = dx * dx + dz * dz;
          // Fahrtwind auf nahes Band am Rand
          if (d2 < 36 && vE > 5 && !nd.pinned) {
            const wF = (1 - Math.sqrt(d2) / 6) * vE * 0.7;
            nd.vx += (carVx * 0.35 + rx * 0.4) * wF * dt;
            nd.vy += 4.5 * dt;
            nd.vz += (carVz * 0.35 + rz * 0.4) * wF * dt;
          }
          const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
          if (Math.abs(lx) < halfW && Math.abs(lz) < halfL && Math.abs(nd.y - carY) < 2.2) {
            if (d2 < bestD2) { bestD2 = d2; hitIdx = k; hitLx = lx; hitLz = lz; }
          }
        }
        if (hitIdx >= 0) {
          // Band reisst und haengt sich als 9-teiliger Streifen ans Auto!
          b.nodes[hitIdx].pinned = false;
          if (b.nodes[hitIdx].postRef) b.nodes[hitIdx].postRef.pinned = false;
          const tail = [];
          const attachR = Math.max(-halfW * 0.9, Math.min(halfW * 0.9, hitLx));
          const attachF = Math.max(-halfL * 0.9, Math.min(halfL * 0.9, hitLz));
          const dirBx = vE > 1 ? -carVx / vE : -fx, dirBz = vE > 1 ? -carVz / vE : -fz;
          const ax0 = carX + rx * attachR + fx * attachF;
          const az0 = carZ + rz * attachR + fz * attachF;
          for (let ti = 0; ti < 9; ti++) {
            tail.push({
              x: ax0 + dirBx * ti * 0.85,
              y: carY + 0.62 + ti * 0.08,
              z: az0 + dirBz * ti * 0.85,
              vx: carVx * 0.55, vy: 3.4 + ti * 0.55, vz: carVz * 0.55,
              pinned: false, postRef: null, s: R.s,
            });
          }
          // v2.0.38: Mitgerissenes Flatterband nicht mehr 14 s am Auto mitschleifen — nur kurz anreissen (~0.32 s),
          // dann einmal kraeftig im Fahrtwind hochflattern und frei davontrudeln lassen (~2.35 s Gesamtdauer).
          carBands.push({
            nodes: tail, segRest: 0.85, locR: attachR, locF: attachF, locY: 0.62,
            age: 0, detachAt: 0.28 + (bi % 3) * 0.06, maxAge: 2.35, detached: false,
            wakeX: dirBx, wakeZ: dirBz, sideSign: attachR >= 0 ? 1 : -1,
          });
          if (carBands.length > 3) carBands.shift();
          // Strassenband an Rissstelle auftrennen: eine Haelfte bleibt locker flatternd stehen
          if (hitIdx >= 2) {
            b.nodes = b.nodes.slice(0, hitIdx);
            b.nodes[b.nodes.length - 1].pinned = false;
          } else if (b.nodes.length - hitIdx >= 3) {
            b.nodes = b.nodes.slice(hitIdx + 1);
            b.nodes[0].pinned = false;
          } else {
            ba.splice(bi, 1);
            continue;
          }
          vfRallyePollerTon(R, 'band');
        }
        vfRallyeBandNodesStep(R, b.nodes, b.segRest, dt, 0.8, 0.3, 0.5, undefined, undefined, undefined, carVx, carVz, bi);
      }
    });

    for (let i = carBands.length - 1; i >= 0; i--) {
      const cb = carBands[i];
      cb.age += dt;
      if (cb.age > (cb.maxAge || 2.35)) { carBands.splice(i, 1); continue; }
      const detachAt = cb.detachAt || 0.32;
      if (cb.age < detachAt) {
        const ax = carX + rx * cb.locR + fx * cb.locF;
        const az = carZ + rz * cb.locR + fz * cb.locF;
        vfRallyeBandNodesStep(R, cb.nodes, cb.segRest, dt, 0, 1.8, 0, ax, carY + cb.locY, az, carVx, carVz, i * 2.1, false);
      } else {
        if (!cb.detached) {
          cb.detached = true;
          const vKick = Math.max(7, Math.min(28, Math.hypot(carVx, carVz) * 0.62));
          const sx = rx * (cb.sideSign || 1), sz = rz * (cb.sideSign || 1);
          for (let k = 0; k < cb.nodes.length; k++) {
            const nd = cb.nodes[k], frac = k / Math.max(1, cb.nodes.length - 1);
            nd.vx = carVx * 0.25 + (cb.wakeX || -fx) * vKick * (0.28 + 0.22 * frac) + sx * (2.6 + 2.0 * Math.sin(k * 1.1));
            nd.vy = 6.4 + 4.2 * (1 - Math.abs(frac - 0.55));
            nd.vz = carVz * 0.25 + (cb.wakeZ || -fz) * vKick * (0.28 + 0.22 * frac) + sz * (2.6 + 2.0 * Math.sin(k * 1.1));
          }
        }
        const freeT = cb.age - detachAt;
        const liftY = Math.max(0, 1 - freeT * 1.55) * 6.4;
        vfRallyeBandNodesStep(R, cb.nodes, cb.segRest, dt, (cb.wakeX || 0) * 1.4, liftY, (cb.wakeZ || 0) * 1.4, undefined, undefined, undefined, carVx, carVz, i * 2.1, true);
      }
    }
  }

  // ---- v2.0.15: Fahrwerk im Bild, am Pad und in der Kamera ----
  const VF_RALLYE_BODENFREI = 0.045;   // m, so viel hoeher steht der Aufbau auf der Etappe (Schotterfahrwerk; sonst taucht das Rad ins Blech)
  // Der Aufbau steht im Bild dort, wo ihn die Physik hat: Hub, Nicken und Wanken gegen die Ebene, auf die vfLage das Auto stellt.
  // Jedes Rad steht auf seiner eigenen Hoehe: fe.rad4 in m ueber dieser Ebene (belastet auf dem gezeichneten Boden, im Flug
  // haengt es heraus), fe.sturz4 kippt es beim Einfedern nach innen, fe.dreh4 laesst die Hinterraeder an der Handbremse stehen.
  // fe.flug: Hoehe, um die alle vier Raeder ueber der Ebene sind (Sprung). Sie steht neben dem Federweg fe.z, denn die PC-App (60n) hebt mit fe.z nur
  // den Aufbau und laesst die Raeder stehen. Ohne fe.rad4 malt vfModellZeichnen genau wie vorher.
  function vfRallyeFederBild(H, dt) {
    const z = VF.rp, F = z && z.fw, d = VF.modell && VF.modell.d, R = VF.rallye;
    if (!F || !d || !R || !z.bo) { if (VF.feder) VF.feder.rad4 = null; return; }
    const fe = VF.feder || (VF.feder = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 });
    const E = VF_EINHEITEN_JE_M, M = VF_RALLYE_MASSSTAB, g = typeof vfFederSicht === 'function' ? vfFederSicht() : 1, mehr = 1 + 0.3 * (g - 1);
    const p = VF.gelP || 0, r = VF.gelR || 0, cp = Math.cos(p), cr = Math.cos(r), sp = Math.sin(p), sr = Math.sin(r);
    const zSp = d.vorderachse - d.a;
    // Hub des Aufbaus ueber der Ebene (m); die Regler-Stufen der Option vergroessern nur Nicken und Wanken, nicht den Sprung
    const U = (F.h * M - H.z) / E / (cp * cr) + (F.n - p) * zSp;
    fe.hub = U + VF_RALLYE_BODENFREI;
    fe.th = -(F.n - p) * mehr / (0.55 * g);
    fe.ph = -(F.w - r) * mehr / g;
    // v2.0.32: Radtraeger folgen dem Aufbau (Nicken/Wanken gegen die Gelaendeebene), damit Raeder im steilen Graben
    // nicht seitlich Richtung Boden abknicken und die Lenkachse exakt mit dem Federbein ausgerichtet bleibt.
    const radTh = Math.max(-0.65, Math.min(0.65, fe.th * g * 0.55));
    const radPh = Math.max(-0.65, Math.min(0.65, fe.ph * g));
    fe.radTh = radTh;
    fe.radPh = radPh;
    const b = z.boB || (z.boB = vfRallyeBodenNeu(R.idx)), h = (VF.h || 0) * Math.PI / 180, fx = Math.sin(h), fy = -Math.cos(h), rx = -fy, ry = fx;
    if (!fe.rad4) { fe.rad4 = [0, 0, 0, 0]; fe.sturz4 = [0, 0, 0, 0]; fe.dreh4 = [0, 0, 0, 0]; fe.q4 = [0.02, 0.02, 0.02, 0.02]; fe.lauf4 = [1, 1, 1, 1]; }
    const FW = vfRallyeFahrwerk(vfRallyeCarSpec(typeof vfAutoWahl === 'function' ? vfAutoWahl() : ''));
    const sTh = Math.sin(radTh), sPh = Math.sin(radPh);
    for (let k = 0; k < 4; k++) {
      const rr = k < 2 ? d.reifen.vorn : d.reifen.hinten, zl = k < 2 ? d.vorderachse : d.hinterachse, xl = (k & 1 ? -0.5 : 0.5) * rr.spur;
      if (Math.abs(b.i[k] - R.idx) > 60) b.i[k] = R.idx;
      vfRallyeBodenPunkt(R, b, k, VF.x + (fx * zl - rx * xl) * E, VF.y + (fy * zl - ry * xl) * E, fx, fy, rx, ry, false);
      // hoechstens 3 cm im Boden: bei der Landung drueckt die Physik den Reifen tiefer zusammen, im Bild saesse die Felge sonst in der Strasse
      const hoch = (b.zn[k] + Math.max(F.zr[k], z.bo.z[k] - 0.03) - z.bo.zg[k]) * M;
      const radRoh = ((hoch - H.z) / E - zl * sp + xl * sr * cp) / (cr * cp);
      // Physikalische Federweg-Anschlaege am jeweiligen Radhaus (verhindert ausreissende Raeder an steilen Grabenkanten)
      const archNull = fe.hub - VF_RALLYE_BODENFREI - (zl - zSp) * sTh + xl * sPh;
      fe.rad4[k] = Math.max(archNull - FW.xa[k] - 0.035, Math.min(archNull + FW.xe[k] + 0.025, radRoh));
      // Sturz (Bogenmass, + = oben nach innen): 1 Grad je 2,6 cm Einfedern
      fe.sturz4[k] = Math.max(-0.035, Math.min(0.075, F.ein[k] * 0.67));
      fe.dreh4[k] = ((fe.dreh4[k] || 0) + z.w4[k] * M * dt / (rr.radius * E)) % (Math.PI * 2);
      fe.lauf4[k] = Math.min(1, Math.abs(z.w4[k]) / Math.max(3, Math.abs(z.vx) * 0.8));   // steht das Rad an der Handbremse, ist es im Bild scharf
      const last = z.fz4[k] / FW.fz0[k];
      fe.q4[k] += (Math.max(0, Math.min(0.07, 0.02 * last)) - fe.q4[k]) * Math.min(1, dt * 18);
    }
    fe.flug = Math.max(0, Math.min(fe.rad4[0], fe.rad4[1], fe.rad4[2], fe.rad4[3]));
    fe.z = (fe.flug - fe.hub) / g;
  }
  // Rallye-Handling auf einer normalen Strecke: die Bahn ist dort eben, die Raeder bleiben auf ihr stehen. Der Aufbau nickt, wankt
  // und taucht ein wie im Fahrwerk der Physik; das Ruetteln neben der Bahn (stoss) kommt wie bisher dazu.
  function vfRallyeFederEben(sdt, stoss) {
    const z = VF.rp, F = z.fw, fe = VF.feder, S = F.ruettel || (F.ruettel = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 });
    vfFederung(S, 0, 0, sdt, VF.modell.d, stoss);
    const g = typeof vfFederSicht === 'function' ? vfFederSicht() : 1, mehr = 1 + 0.3 * (g - 1);
    fe.rad4 = null; fe.radTh = 0; fe.radPh = 0; fe.hub = undefined; fe.flug = 0;
    fe.z = S.z - F.h / g;
    fe.th = S.th - F.n * mehr / (0.55 * g) - (VF.pitch || 0);   // VF.pitch steht in vfModellZeichnen noch einmal daneben
    fe.ph = S.ph - F.w * mehr / g;
  }
  // Hub des Aufbaus ueber der gezeichneten Ebene in Welt-Einheiten (Motorhaube, VR-Cockpit: die Kamera sitzt am Auto).
  function vfRallyeAufbauHub() {
    const fe = VF.feder;
    return VF.rallye && fe && fe.rad4 && Number.isFinite(fe.hub) ? fe.hub * VF_EINHEITEN_JE_M : 0;
  }
  // Hoehe und Lage fuer die Kamera. Verfolger: folgt dem Gelaende weich (0,18 s) mit Vorhalt aus der geglaetteten Steigung, nicht dem
  // Aufbau. Motorhaube: fest am Aufbau, sie nickt, wankt und springt mit ihm.
  function vfRallyeKamLage(dt, H, tanP, innen) {
    const F = VF.rp && VF.rp.bo && VF.rp.fw, v = VF.rp ? (VF.rp.vx || 0) * VF_RALLYE_MASSSTAB : 0;
    if (innen) return F ? { z: H.z + vfRallyeAufbauHub(), p: F.n, r: F.w } : H;
    let k = VF.kamZ;
    if (!Number.isFinite(k) || Math.abs(H.z - k) > 3) k = H.z;
    if (dt > 0) { k += tanP * v * dt; k += (H.z - k) * (1 - Math.exp(-dt / 0.18)); }
    VF.kamZ = k;
    return { z: k, p: H.p, r: H.r };
  }
  // Landung nach einem Sprung: ein dumpfer Schlag aus dem Fahrwerk und kurz prasselnder Boden, staerker mit der Flugzeit (k 0..1).
  // Weiche Flanken (8 ms auf, ausklingend auf null), damit nichts knackt.
  let vfRallyeRausch = null;
  function vfRallyeLandeTon(k, lose) {
    try {
      if ((typeof soundEnabled !== 'undefined' && !soundEnabled) || typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return false;
      if (landeKlang(k, lose)) return true;   // v2.1.9 (80k)
      const C = audioCtx, t = C.currentTime + 0.005, ende = t + 0.20 + 0.12 * k;
      const huelle = (laut) => { const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(laut, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, ende); g.connect(tonZiel('chassis')); return g; };
      const o = C.createOscillator();
      o.type = 'triangle'; o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      o.connect(huelle(0.08 + 0.20 * k)); o.start(t); o.stop(ende + 0.02);
      if (!vfRallyeRausch || vfRallyeRausch.sampleRate !== C.sampleRate) {
        vfRallyeRausch = C.createBuffer(1, Math.round(C.sampleRate * 0.4), C.sampleRate);
        const d = vfRallyeRausch.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const r = C.createBufferSource(), lp = C.createBiquadFilter();
      r.buffer = vfRallyeRausch; lp.type = 'lowpass'; lp.frequency.setValueAtTime(lose ? 1100 : 600, t); lp.frequency.exponentialRampToValueAtTime(220, ende);
      r.connect(lp); lp.connect(huelle((lose ? 0.07 : 0.04) + 0.10 * k)); r.start(t); r.stop(ende + 0.02);
      return true;
    } catch (e) { return false; }
  }
  // Rumpeln aus dem Fahrwerk: Anstoss an der Boeschung und die Landung; das Rattern der Raeder laeuft ueber den Mischer (41).
  function vfRallyeStoesse(dt, nr) {
    const F = VF.rp && VF.rp.fw;
    if (!F) return;
    const m = vfRallyeCarSpec(typeof vfAutoWahl === 'function' ? vfAutoWahl() : '').m || 1200;
    const w = F.wand / m; F.wand = 0;
    if (w > 5 && (VF.wandSeit === undefined || rennZeitJetzt() - VF.wandSeit > 260)) {
      VF.wandSeit = rennZeitJetzt();
      const k = Math.min(1, w / 45);
      if (typeof padRumble === 'function') padRumble(0.35 + 0.5 * k, 0.3 + 0.4 * k, 90 + 60 * k, 'kerb', nr);
    }
    // Rattern: groesste Hubgeschwindigkeit der Raeder gegen den Aufbau in diesem Bild (0..1), klingt in 0,1 s ab
    F.ratt = Math.max(Math.min(1, F.stoss / 1.6), (F.ratt || 0) * Math.exp(-dt / 0.10)); F.stoss = 0;
    if (F.land > 0) {
      const k = F.land; F.land = 0;
      F.landStaub = k;
      vfRallyeLandeTon(k, !!(VF.rallye && VF.rallye.lastMix && VF.rallye.lastMix.plough > 0.1));
      if (typeof padRumble === 'function') padRumble(0.40 + 0.55 * k, 0.25 + 0.45 * k, 120 + 110 * k, 'kerb', nr);
      if ((!nr || nr === 1) && typeof rmStoss === 'function') { try { rmStoss(0.35 + 0.6 * k); } catch (e) { /* egal */ } }
    }
  }

  // ---- Tunnel-/Bruecken-/Furt-Akustik, Tunnel-Licht & Hall-Hooks ----
  function vfRallyeTunnelFaktor() {
    const R = typeof VF !== 'undefined' && VF ? VF.rallye : null;
    return R ? (R.inTunnel || 0) : 0;
  }
  function vfRallyeHallFaktor() {
    const R = typeof VF !== 'undefined' && VF ? VF.rallye : null;
    if (!R) return 0;
    return Math.max(R.inTunnel || 0, (R.canyonFaktor || 0) * 0.35);
  }
  function vfRallyeFurtTon(R, vMs, depth) {
    try {
      if (!R || !(vMs > 2.2) || !(depth > 0.04)) return;
      if ((typeof soundEnabled !== 'undefined' && !soundEnabled) || typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return;
      const now = audioCtx.currentTime;
      const minGap = Math.max(0.24, 0.44 - vMs * 0.008);
      if (R.furtTonAt && now - R.furtTonAt < minGap) return;
      R.furtTonAt = now;
      const k = Math.min(1, (vMs / 24) * Math.min(1.2, depth / 0.22));
      if (typeof skDa === 'function' && typeof skSpiel === 'function' && skDa('boden_platsch_0')) {
        skSpiel('boden_platsch_' + (Math.floor(now * 7) & 1), { art: 'reifen', laut: 0.24 + 0.52 * k, tempo: 0.85 + 0.32 * k });
        return;
      }
      const C = audioCtx, ende = now + 0.28 + 0.16 * k;
      if (!vfRallyeRausch || vfRallyeRausch.sampleRate !== C.sampleRate) {
        vfRallyeRausch = C.createBuffer(1, Math.round(C.sampleRate * 0.4), C.sampleRate);
        const d = vfRallyeRausch.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = C.createBufferSource(), bp = C.createBiquadFilter(), g = C.createGain();
      src.buffer = vfRallyeRausch; bp.type = 'bandpass'; bp.frequency.setValueAtTime(950 + 650 * k, now); bp.Q.value = 0.85;
      g.gain.setValueAtTime(0.001, now); g.gain.exponentialRampToValueAtTime(0.06 + 0.14 * k, now + 0.03); g.gain.exponentialRampToValueAtTime(0.001, ende);
      src.connect(bp); bp.connect(g); g.connect(tonZiel('chassis'));
      src.start(now); src.stop(ende + 0.02);
    } catch (e) { /* optional */ }
  }
  function vfRallyeBrueckeTon(R, vMs) {
    try {
      if (!R || !(vMs > 4.5)) return;
      if ((typeof soundEnabled !== 'undefined' && !soundEnabled) || typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return;
      const now = audioCtx.currentTime;
      const gap = Math.max(0.11, 4.8 / Math.max(4, vMs));
      if (R.brueckeTonAt && now - R.brueckeTonAt < gap) return;
      R.brueckeTonAt = now;
      const C = audioCtx, osc = C.createOscillator(), g = C.createGain();
      const k = Math.min(1, vMs / 32);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(118 + 30 * k, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.045 + 0.065 * k, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
      osc.connect(g); g.connect(tonZiel('chassis'));
      osc.start(now); osc.stop(now + 0.10);
    } catch (e) { /* optional */ }
  }
  function vfRallyeHallUpdate(R, reset) {
    try {
      if (typeof KR === 'undefined' || !KR || !KR.kette || typeof audioCtx === 'undefined' || !audioCtx) return;
      const nm = KR.kette.nassMotor && KR.kette.nassMotor.gain;
      const nf = KR.kette.nassFx && KR.kette.nassFx.gain;
      if (!nm || !nf) return;
      const now = audioCtx.currentTime;
      if (reset) {
        if (R && R._hallAktiv) {
          nm.setTargetAtTime(R._hallBaseM !== undefined ? R._hallBaseM : 0.18, now, 0.08);
          nf.setTargetAtTime(R._hallBaseF !== undefined ? R._hallBaseF : 0.16, now, 0.08);
          R._hallAktiv = false;
        }
        return;
      }
      const hall = vfRallyeHallFaktor();
      if (hall > 0.04) {
        if (!R._hallAktiv) {
          R._hallBaseM = nm.value;
          R._hallBaseF = nf.value;
          R._hallAktiv = true;
        }
        nm.setTargetAtTime(Math.min(0.85, (R._hallBaseM || 0.18) + 0.36 * hall), now, 0.12);
        nf.setTargetAtTime(Math.min(0.80, (R._hallBaseF || 0.16) + 0.30 * hall), now, 0.12);
      } else if (R._hallAktiv) {
        nm.setTargetAtTime(R._hallBaseM !== undefined ? R._hallBaseM : 0.18, now, 0.18);
        nf.setTargetAtTime(R._hallBaseF !== undefined ? R._hallBaseF : 0.16, now, 0.18);
        R._hallAktiv = false;
      }
    } catch (e) { /* optional */ }
  }

  // ---- Haupt-Spielerschritt, Start, Zuruecksetzen & Beenden ----
  function vfRallyeSpielerSchritt(dt, st, nr) {
    const R = VF.rallye;
    if (!R) return;
    R.timeS = (R.timeS || 0) + dt;
    const o = vfRallyeProj(R, VF.x, VF.y);
    if (!o) return;
    R.idx = o.idx;
    R.s = o.s;
    R.lastMix = o.mix;
    R.lastBiome = o.biome || R.lastBiome;
    R.inFord = (o.fordDepth || 0) / VF_RALLYE_MASSSTAB;
    R.aufBruecke = o.isBridge > 0.5 ? 1 : 0;
    R.canyonFaktor = ((o.sideHL || 0) > 1.4 && (o.sideHR || 0) > 1.4) ? 1 : 0;

    // Tunnel-/Galerie-Erkennung (16 m Vorlauf fuer automatisches Scheinwerfer-Einschalten & Hall)
    let tunVal = 0;
    if (R.tunnels) {
      for (let i = 0; i < R.tunnels.length; i++) {
        const tn = R.tunnels[i];
        if (R.s >= tn.s0 - 16 && R.s <= tn.s1 + 4) { tunVal = tn.style === 'gallery' ? 0.55 : 1.0; break; }
      }
    }
    R.inTunnel = tunVal;
    if (tunVal > 0.35 && !R.tunnelLichtAuto) {
      R.tunnelLichtVorher = (typeof headlightsOn !== 'undefined') ? !!headlightsOn : false;
      R.tunnelLichtAuto = true;
      if (typeof headlightsOn !== 'undefined') headlightsOn = true;
    } else if (tunVal <= 0.05 && R.tunnelLichtAuto) {
      if (typeof headlightsOn !== 'undefined') headlightsOn = !!R.tunnelLichtVorher;
      R.tunnelLichtAuto = false;
    }
    vfRallyeHallUpdate(R, false);

    // Sektor-Tor Split-Zeit & dezenter HUD-Toast (KEIN Trick-Banner!)
    if (R.sektoren) {
      for (let i = 0; i < R.sektoren.length; i++) {
        const sec = R.sektoren[i];
        if (!sec.passed && R.s >= sec.s) {
          sec.passed = true;
          const splitSec = Math.max(0.1, R.timeS - (R.sektorStartZeit || 0));
          R.sektorStartZeit = R.timeS;
          R.sektorNr = sec.nr + 1;
          const mm = Math.floor(splitSec / 60), ss = (splitSec - mm * 60).toFixed(1).padStart(4, '0');
          R.letzterSplit = mm + ':' + ss;
          if (typeof showHudToast === 'function') {
            showHudToast(t('Sektor') + ' ' + sec.nr + ' (' + (R.distM / 1000).toFixed(1) + ' km) ' + R.letzterSplit + ' · ' + t(sec.biomeName));
          }
        }
      }
    }

    if (o.s > R.distM) {
      R.distM = o.s;
      if (R.distM > R.rekordM) {
        R.rekordM = R.distM;
        try { localStorage.setItem(VF_RALLYE_REKORD_STORE, String(Math.round(R.rekordM))); } catch (e) { /* egal */ }
      }
    }
    vfRallyeVorausBauen(R, R.s + 680);
    while (R.noten.length && R.noten[0].sEnd < R.s - 35) R.noten.shift();
    vfRallyeWetterSchritt(R, dt);

    const Hb = vfRallyeHz(VF.x, VF.y, VF.h);
    if (dt > 1e-4) {
      const aL = 1 - Math.exp(-dt / 0.050);
      VF.gelP = VF.gelP === undefined ? (Hb.p || 0) : VF.gelP + ((Hb.p || 0) - VF.gelP) * aL;
      VF.gelR = VF.gelR === undefined ? (Hb.r || 0) : VF.gelR + ((Hb.r || 0) - VF.gelR) * aL;
    }
    VF.kompG = 1; VF.hangPitchAlt = undefined;

    const q = Math.abs(o.quer), halb = o.halb;
    const ab = q > halb + 0.6;
    VF.abseits = ab;
    const bankLimit = halb + 5.6;
    if (q > bankLimit) {
      const sg = Math.sign(o.quer);
      VF.x = o.px + o.nx * sg * bankLimit;
      VF.y = o.py + o.ny * sg * bankLimit;
      if (VF.rp) { VF.rp.vx *= Math.exp(-3.0 * dt); VF.rp.vy *= Math.exp(-9.0 * dt); }
    }
    vfRallyeStoesse(dt, nr);
    vfRallyeFederBild(Hb, dt);

    const vMsAbs = Math.hypot((VF.rp && VF.rp.vx) || 0, (VF.rp && VF.rp.vy) || 0);
    if (o.mix.id !== 'asphalt' && vMsAbs > 2) {
      VF.dreck = Math.min(1, (VF.dreck || 0) + dt * (o.mix.id === 'matsch' ? 0.08 : 0.03) * (1 + R.regen));
    }
    if (R.inFord > 0.04) vfRallyeFurtTon(R, vMsAbs, R.inFord);
    if (R.aufBruecke > 0.5) vfRallyeBrueckeTon(R, vMsAbs);

    {
      const rSp = VF.rp || { vx: 0, vy: 0 };
      const sp = Math.hypot(rSp.vx || 0, rSp.vy || 0);
      const rich = (VF.h || 0) * Math.PI / 180 + (sp > 0.05 ? Math.atan2(rSp.vy || 0, rSp.vx || 0) : 0);
      const vW = sp * VF_RALLYE_MASSSTAB;
      const carVx = Math.sin(rich) * vW, carVz = -Math.cos(rich) * vW;
      vfRallyePollerSchritt(R, dt, VF.x, Hb.z || 0, VF.y, VF.h || 0, carVx, carVz, sp, nr);
      vfRallyeBaenderSchritt(R, dt, VF.x, Hb.z || 0, VF.y, VF.h || 0, carVx, carVz, sp);
    }

    vfRallyeStaubSchritt(dt, vMsAbs);
    vfRallyeAnsageSchritt(R, vMsAbs);
  }

  function vfRallyeStarten(gl, schicht, opts) {
    const R = vfRallyeStageNeu(opts && opts.seed);
    if (gl) {
      R.res = vfRallyeResInit(gl, typeof VF !== 'undefined' && VF && VF.grafik);
      vfRallyeChunksAktualisieren(R, gl);
    }
    vfRallyeHudBauen(schicht);
    return R;
  }

  function vfRallyeReset() {
    const R = VF.rallye;
    if (!R) return;
    const o = vfRallyeProj(R, VF.x, VF.y) || { px: R.pts[R.idx].x, py: R.pts[R.idx].y, h: R.pts[R.idx].h };
    VF.x = o.px; VF.y = o.py; VF.h = o.h;
    VF.rp = null; VF.dyn = { vy: 0, r: 0 }; VF.handbremse = false; VF.feder = null; VF.abseits = false; VF.kamZ = undefined; VF.plankeStossAt = undefined; VF.haubeAx = 0;
    R.fliegPoller = []; R.carBaender = [];
    if (physEngine && physEngine.state) physEngine.state.speedKmh = 0;
    showHudToast(t('Zurück auf die Etappe gesetzt'));
  }

  function vfRallyeBeenden(gl) {
    const R = typeof VF !== 'undefined' && VF ? VF.rallye : null;
    if (R) {
      if (R.tunnelLichtAuto && typeof headlightsOn !== 'undefined') {
        headlightsOn = !!R.tunnelLichtVorher;
        R.tunnelLichtAuto = false;
      }
      vfRallyeHallUpdate(R, true);
    }
    vfRallyeStimmeStill(R);
    try { if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* egal */ }
    if (VF.schicht) {
      VF.schicht.classList.remove('vf-rallye-aktiv');
      const el = VF.schicht.querySelector('.vf-rallye-noten');
      if (el) el.remove();
    }
    if (R && gl && !gl.isContextLost()) {
      vfRallyeBauWeg(R);
      R.chunks.forEach((ch) => vfRallyeChunkFrei(gl, ch));
      R.chunks.clear();
      if (R.landTiles) {
        R.landTiles.forEach((lt) => {
          if (lt.buf) gl.deleteBuffer(lt.buf);
        });
        R.landTiles.clear();
      }
      if (R.res) {
        if (R.res.dynBuf) gl.deleteBuffer(R.res.dynBuf);
        if (R.res.flashBuf) gl.deleteBuffer(R.res.flashBuf);
        if (R.res.glbs) {
          Object.keys(R.res.glbs).forEach((k) => {
            const g = R.res.glbs[k];
            if (!g) return;
            if (g.prims) g.prims.forEach((pr) => { if (pr.vbo) gl.deleteBuffer(pr.vbo); if (pr.ibo) gl.deleteBuffer(pr.ibo); });
            if (g.texs) g.texs.forEach((tx) => { if (tx) gl.deleteTexture(tx); });
          });
          R.res.glbs = {};
        }
        if (Array.isArray(R.res.texSurf)) {
          R.res.texSurf.forEach((pr) => {
            if (pr && pr.alb) gl.deleteTexture(pr.alb);
            if (pr && pr.nrm) gl.deleteTexture(pr.nrm);
          });
        }
        if (R.res.texWiese) {
          if (R.res.texWiese.alb) gl.deleteTexture(R.res.texWiese.alb);
          if (R.res.texWiese.nrm) gl.deleteTexture(R.res.texWiese.nrm);
        }
        if (R.res.texFels) {
          if (R.res.texFels.alb) gl.deleteTexture(R.res.texFels.alb);
          if (R.res.texFels.nrm) gl.deleteTexture(R.res.texFels.nrm);
        }
        if (R.res.texBaum) gl.deleteTexture(R.res.texBaum);
        if (R.res.texEis) gl.deleteTexture(R.res.texEis);
        if (R.res.prog && R.res.prog.p) gl.deleteProgram(R.res.prog.p);
        if (R.res.prog && R.res.prog.land) gl.deleteProgram(R.res.prog.land.p);
        if (R.res.baumProg && R.res.baumProg.p) gl.deleteProgram(R.res.baumProg.p);
        if (R.res.wasserProg && R.res.wasserProg.p) gl.deleteProgram(R.res.wasserProg.p);
        if (R.res.flashProg && R.res.flashProg.p) gl.deleteProgram(R.res.flashProg.p);
        if (R.res.glbProg && R.res.glbProg.p) gl.deleteProgram(R.res.glbProg.p);
      }
    }
    VF.rallye = null;
    VF.rp = null;
  }
