  // ===== LIBRECORSA GT3: EIN FAHRZEUGMODELL, DEM TEMPO UND ORT GEHOEREN (v2.1.6) =====================================
  //
  // BESTELLT: "Librecorsa handling dann ebenfalls mit fable verbessern. Soll sich snfühlen wie Assetto Corsa Competizione
  // mit gt3 autos". Bis v2.0.15 kam das Tempo aus der Physik des Modellautos (40-physics.js, alle 45 ms), und das
  // Zweispurmodell rechnete nur quer dazu. Jetzt rechnet EIN Modell alles in echten Groessen (m, kg, s, N):
  //   Aufbau      Heben, Nicken, Wanken; Feder, Daempfer und Reifenfeder je Rad, Stabilisatoren, Strasse und Randstein
  //               haengen am Ort (nicht an der Zeit), der Abtrieb am Bodenabstand
  //   Antrieb     Motor mit Drehmomentkurve und Schwungmasse, Kupplung, sequentielles Sechsganggetriebe, Lamellensperre
  //   Reifen      Verbundschlupf aus vier Raddrehzahlen, Lastabhaengigkeit, Einlauflaenge, Temperatur, Rueckstellmoment
  //   Bremse      Bremsmoment mit Balance; ABS und TC sind Schlupfregler (Stufe 0 bis 10), keine Kraftdeckel
  //   Lenkung     Stick -> Radeinschlag mit begrenzter Geschwindigkeit; kein versteckter Fahrer, der den Rutsch faengt
  // Alle Zahlen sind eigene Abstimmung aus oeffentlichen technischen Daten echter GT3-Rennwagen und aus Lehrbuchphysik
  // (Magic Formula, Verbundschlupf, Einlauflaenge). Kein Quelltext und keine Daten aus einem Spiel.
  //
  // Vorzeichen: x vorn, y rechts, z oben. vx, vy in m/s, r in rad/s (rechtsherum +). Raeder 0 VL, 1 VR, 2 HL, 3 HR.
  // Aufbau: z = Hub (+ hoch), ni = Nicken (+ Nase tief), wa = Wanken (+ rechts tief), wie VF.feder.
  //
  // DAS TEMPO GEHOERT DEM MODELL: st.speedKmh, VF.dyn.vy und VF.dyn.r werden nach jedem Teilschritt geschrieben und
  // gemerkt. Steht beim naechsten Teilschritt etwas anderes drin, kam es von aussen (Zusammenstoss, Mauer, Box,
  // Startsperre, Zuruecksetzen) und wird uebernommen (vfLpAbgleich). So wirken alle vorhandenen Eingriffe weiter.

  // ---- Reifenkurve ---------------------------------------------------------------------------------------------------
  // rho ist der Schlupf, geteilt durch den Schlupf der groessten Kraft: bei rho = 1 ist die Kraft am groessten, danach
  // faellt sie (mehr Lenken oder mehr Bremsen gibt dann WENIGER Kraft). ab: was im grossen Rutsch fehlt, w: wie weit hinter
  // der Spitze. Vorn faellt sie deutlich (doppelter Schlupf -9 %, dreifacher -19 %), hinten sanfter (-3 %, -9 %): das Heck
  // kommt allmaehlich, nicht schlagartig.
  const VF_LP_C = 1.65, VF_LP_B = Math.tan(Math.PI / (2 * 1.65));
  function vfLpKurve(rho, ab, w) {
    if (rho <= 1) return Math.sin(VF_LP_C * Math.atan(VF_LP_B * rho));
    const x = (rho - 1) * (rho - 1);
    return 1 - ab * x / (x + w);
  }

  // ---- Drehmomentkurven (Anteil am groessten Moment) von Leerlauf bis Begrenzer in acht gleichen Stufen ---------------
  const VF_LP_MOTOR = {
    grund:   [0.62, 0.75, 0.87, 0.95, 1.00, 0.99, 0.95, 0.88, 0.77],
    boxer:   [0.55, 0.66, 0.77, 0.87, 0.95, 1.00, 0.99, 0.94, 0.83],   // Sechszylinder-Saugmotor: zieht oben
    v8:      [0.76, 0.88, 0.96, 1.00, 0.99, 0.95, 0.89, 0.82, 0.72],   // grosser V8: viel Moment aus der Mitte
    v10:     [0.50, 0.61, 0.72, 0.83, 0.92, 0.99, 1.00, 0.97, 0.88],   // hochdrehender Mittelmotor
    turbo:   [0.36, 0.44, 0.58, 0.78, 0.96, 1.00, 0.98, 0.90, 0.76],   // klassischer Rennturbo (Gr. 5 / Rallye): harter Schub ab Mitte
    flat12:  [0.46, 0.57, 0.69, 0.81, 0.91, 0.98, 1.00, 0.99, 0.92],   // hochdrehender 70er-Le-Mans-12-Zylinder
    classic: [0.68, 0.80, 0.91, 0.98, 1.00, 0.96, 0.88, 0.76, 0.62],   // klassischer Boxer / Oettinger: kraeftige Mitte, oben weicher
  };
  // ---- Grundauto: ein GT3 in runden Zahlen aus oeffentlichen Daten ----------------------------------------------------
  // Gewicht 1250 bis 1310 kg nach Balance of Performance plus Fahrer, rund 400 kW, Reifen 30/68-18 vorn und 31/71-18 hinten,
  // Radstand 2,46 bis 2,80 m, sequentielles Sechsganggetriebe.
  const VF_LP_GRUND = {
    m: 1335, iz: 2080, ix: 470, iy: 1950, l: 2.68, vorn: 0.468, h: 0.43, spurV: 1.68, spurH: 1.65,
    rV: 0.335, rH: 0.350, jV: 1.30, jH: 1.65, mRad: 42,
    // Federn je Rad (N/m am Rad), Stabilisator (N/m je m Unterschied links/rechts), Daempfer (N s/m), Reifenfeder
    kV: 185e3, kH: 205e3, sV: 68e3, sH: 38e3, dV: 9200, dH: 10400, druck: 0.85, zug: 1.15, kR: 310e3, dR: 700,
    rzV: 0.05, rzH: 0.09, anti: 0.25,
    // Luft: Abtriebsflaeche (cA*A in m^2) und wie weit ihr Druckpunkt hinter dem Schwerpunkt liegt (Anteil des Radstands:
    // mehr = bei Tempo ruhiger), Luftwiderstand (cW*A), Einfluss des Bodenabstands je m
    ca: 2.30, caH0: 0.046, cwA: 1.27, nickV: 6.0, nickH: 2.0,
    // Reifen: Reibwert laengs/quer bei Nennlast, Abnahme mit der Last, Schlupf der groessten Kraft (Grad, Schlupfanteil)
    muV: 1.82, muH: 2.15, muLV: 1.62, muLH: 1.60, last: 0.13, fzV: 3300, fzH: 3700, alV: 7.2, alH: 5.3, kaV: 0.100, kaH: 0.098,
    gleitV: 0.0035, abV: 0.32, abH: 0.20, wV: 2.6, wH: 5.0, einlV: 0.28, einlH: 0.30, einlL: 0.12, nachlauf: 0.034, nachlaufM: 0.024, lenkWeich: 3.1e-5, roll: 0.013,
    // Antrieb
    kW: 408, motor: 'grund', antrieb: 'rwd', splitV: 0, jMot: 0.115, wirk: 0.93, schlepp: 105,
    gaenge: [104, 143, 180, 216, 252, 288], rueck: 62, sUp: 0.030, sDown: 0.050, tauAuf: 0.065,
    vorspann: 95, sperrZug: 0.40, sperrSchub: 0.30,
    // Bremse: groesste Verzoegerung der Anlage in g, Anteil vorn; serienmaessige Fahrhilfen (v2.1.24)
    bremsG: 2.35, bremsV: 0.665, hatAbs: true, hatTc: true,
    lenk: 20, lenkTempo: 1,
  };
  // ---- Bauarten: was ein Front-, Mittel- und Heckmotor-GT3 anders macht ------------------------------------------------
  const VF_LP_ART = {
    grund: {},
    // Motor vorn: langer Radstand, viel Traegheit um die Hochachse, breites Drehmoment. Stabil, etwas traege, verzeiht.
    front: { iz: 2230, vorn: 0.495, motor: 'v8', h: 0.435, alH: 5.5, sV: 74e3, sH: 34e3, sperrSchub: 0.36, lenkTempo: 0.92, tauAuf: 0.055 },
    // Mittelmotor: Masse um den Schwerpunkt, dreht flink ein, reagiert auf Lastwechsel, verzeiht weniger.
    mitte: { iz: 1800, vorn: 0.440, motor: 'v10', h: 0.415, alH: 5.0, sV: 62e3, sH: 44e3, sperrSchub: 0.18, lenkTempo: 1.08, einlV: 0.25, tauAuf: 0.075 },
    // Heckmotor: 60 % der Last auf den Antriebsraedern: Traktion, leichte Vorderachse, dreht beim Lupfen ein.
    heck: { iz: 1990, vorn: 0.405, motor: 'boxer', h: 0.425, fzH: 4000, alH: 5.2, sV: 58e3, sH: 48e3, sperrSchub: 0.24, sperrZug: 0.44, tauAuf: 0.060 },
    // Formel-Rennwagen (2026er F1): 798 kg, 720+ kW, 8-Gang nahtlos (18 ms), massiver Abtrieb, Carbonbremsen, per Reglement ohne ABS/TC.
    formel: {
      m: 798, iz: 1220, ix: 280, iy: 1180, vorn: 0.455, h: 0.27, spurV: 1.66, spurH: 1.60,
      rV: 0.360, rH: 0.360, jV: 1.05, jH: 1.25, mRad: 26, fzV: 1900, fzH: 2250, hubMax: 0.035,
      kV: 380e3, kH: 400e3, sV: 165e3, sH: 145e3, dV: 10500, dH: 11200, anti: 0.45, rzV: 0.04, rzH: 0.06,
      ca: 4.20, caH0: 0.050, cwA: 1.12, nickV: 8.5, nickH: 3.0,
      muV: 2.15, muH: 2.48, muLV: 1.88, muLH: 1.92, last: 0.12, alV: 6.2, alH: 4.8, kaV: 0.096, kaH: 0.102,
      abH: 0.16, wH: 6.2,
      kW: 720, motor: 'v10', jMot: 0.075, gaenge: [124, 160, 194, 228, 262, 294, 326, 354], sUp: 0.018, sDown: 0.026,
      sperrZug: 0.45, sperrSchub: 0.25, vorspann: 85, bremsG: 3.85, bremsV: 0.615, hatAbs: false, hatTc: false,
      lenk: 18, lenkTempo: 1.22, tauAuf: 0.048, gQuer: 2.30, gQuerV: 5.2e-4,
    },
    // Klassische 60er/70er/80er Le-Mans- & Gruppe-5-Rennwagen: leicht, breiter Grenzbereich, 5-Gang Kulisse, rein mechanisch (kein ABS/TC).
    klassik_renn: {
      mRad: 32, kR: 255e3, dR: 620, jV: 1.05, jH: 1.38, hubMax: 0.065,
      kV: 132e3, kH: 148e3, sV: 44e3, sH: 28e3, dV: 6800, dH: 7600, rzV: 0.06, rzH: 0.10, anti: 0.18,
      muV: 1.54, muH: 1.82, muLV: 1.44, muLH: 1.46, last: 0.14, alV: 8.6, alH: 6.6, kaV: 0.118, kaH: 0.120,
      abV: 0.22, abH: 0.14, wV: 3.8, wH: 7.0, einlV: 0.34, einlH: 0.36,
      sperrZug: 0.48, sperrSchub: 0.16, vorspann: 70, bremsG: 1.54, bremsV: 0.635, hatAbs: false, hatTc: false,
      sUp: 0.140, sDown: 0.165, lenk: 23, lenkTempo: 1.04, gQuer: 1.48, gQuerV: 9.0e-5,
    },
    // Leichte Mittelmotor-Supercars & Trackday-Sportwagen: direkt, agil, Strassen-/Semi-Slick-Reifen, hohes Tempo.
    supercar: {
      mRad: 38, kR: 285e3, dR: 660, jV: 1.20, jH: 1.50, hubMax: 0.060,
      kV: 155e3, kH: 170e3, sV: 54e3, sH: 34e3, dV: 7800, dH: 8600, rzV: 0.06, rzH: 0.10, anti: 0.22,
      muV: 1.66, muH: 1.94, muLV: 1.52, muLH: 1.52, last: 0.13, alV: 7.8, alH: 5.9, kaV: 0.106, kaH: 0.104,
      abV: 0.28, abH: 0.18, wV: 3.0, wH: 5.4, einlV: 0.30, einlH: 0.32,
      sperrZug: 0.38, sperrSchub: 0.22, vorspann: 80, bremsG: 2.05, bremsV: 0.655, hatAbs: true, hatTc: true,
      sUp: 0.095, sDown: 0.115, lenk: 22, lenkTempo: 1.05, gQuer: 1.52, gQuerV: 1.1e-4,
    },
    // Klassische Heckmotor-Strassenautos (Kaefer / Fusca): stark hecklastig, weich gefedert, rein mechanisch (kein ABS/TC).
    klassik_strasse: {
      mRad: 28, kR: 215e3, dR: 540, jV: 0.90, jH: 1.08, hubMax: 0.085,
      kV: 66e3, kH: 76e3, sV: 30e3, sH: 13e3, dV: 4600, dH: 5200, rzV: 0.08, rzH: 0.13, anti: 0.12,
      ca: 0.26, caH0: 0.04, cwA: 0.84, nickV: 2.0, nickH: 1.0,
      muV: 1.24, muH: 1.52, muLV: 1.22, muLH: 1.26, last: 0.14, alV: 9.8, alH: 6.9, kaV: 0.124, kaH: 0.126,
      abV: 0.20, abH: 0.13, wV: 4.2, wH: 7.2, einlV: 0.40, einlH: 0.42,
      sperrZug: 0.26, sperrSchub: 0.16, vorspann: 45, bremsG: 1.24, bremsV: 0.610, hatAbs: false, hatTc: false,
      sUp: 0.175, sDown: 0.195, lenk: 26, lenkTempo: 0.94, tauAuf: 0.085, gQuer: 1.22, gQuerV: 2.0e-5,
    },
    // Schwerer klassischer Bus / Van (Hansa T3): hoher Schwerpunkt, starkes Wanken/Nicken, rein mechanisch (kein ABS/TC).
    bus: {
      mRad: 44, kR: 250e3, dR: 620, jV: 1.35, jH: 1.50, hubMax: 0.095,
      kV: 84e3, kH: 96e3, sV: 36e3, sH: 14e3, dV: 6800, dH: 7600, rzV: 0.11, rzH: 0.16, anti: 0.10,
      ca: 0.10, caH0: 0.03, cwA: 1.52, nickV: 1.2, nickH: 0.8,
      muV: 1.04, muH: 1.28, muLV: 1.02, muLH: 1.06, last: 0.13, alV: 11.2, alH: 7.8, kaV: 0.132, kaH: 0.132,
      abV: 0.19, abH: 0.12, wV: 4.5, wH: 7.4, einlV: 0.46, einlH: 0.48,
      sperrZug: 0.22, sperrSchub: 0.16, vorspann: 40, bremsG: 1.08, bremsV: 0.650, hatAbs: false, hatTc: false,
      sUp: 0.210, sDown: 0.225, lenk: 27, lenkTempo: 0.78, tauAuf: 0.095, gQuer: 1.04, gQuerV: 1.0e-5,
    },
    // Asphalt-Rallye-Abstimmung (Allrad-Gruppe-A/WRC/B): kurzes Getriebe, weich, flink, echte Allradtraktion, ohne ABS/TC.
    rally_asphalt: {
      mRad: 36, kR: 260e3, dR: 620, jV: 1.10, jH: 1.25, hubMax: 0.085,
      antrieb: 'awd', splitV: 0.42,
      kV: 108e3, kH: 102e3, sV: 36e3, sH: 28e3, dV: 6400, dH: 6200, rzV: 0.08, rzH: 0.12, anti: 0.18,
      ca: 0.90, caH0: 0.04, cwA: 0.96, nickV: 3.0, nickH: 1.5,
      muV: 1.58, muH: 1.86, muLV: 1.48, muLH: 1.52, last: 0.13, alV: 8.4, alH: 6.4, kaV: 0.116, kaH: 0.116,
      abV: 0.23, abH: 0.15, wV: 3.6, wH: 6.4, einlV: 0.34, einlH: 0.36,
      sperrZug: 0.55, sperrSchub: 0.28, vorspann: 95, bremsG: 1.56, bremsV: 0.630, hatAbs: false, hatTc: false,
      sUp: 0.082, sDown: 0.092, lenk: 24, lenkTempo: 1.12, tauAuf: 0.095, gQuer: 1.46, gQuerV: 6.0e-5,
    },
    // Historische RWD-Rallye-Klassiker (70er/80er): leicht, langer Federweg, spielerisches Heck, rein mechanisch (kein ABS/TC).
    rally_rwd: {
      mRad: 30, kR: 235e3, dR: 580, jV: 0.96, jH: 1.14, hubMax: 0.092,
      antrieb: 'rwd', splitV: 0,
      kV: 88e3, kH: 92e3, sV: 30e3, sH: 22e3, dV: 5400, dH: 5600, rzV: 0.08, rzH: 0.13, anti: 0.15,
      ca: 0.38, caH0: 0.04, cwA: 0.88, nickV: 2.2, nickH: 1.2,
      muV: 1.46, muH: 1.72, muLV: 1.38, muLH: 1.42, last: 0.14, alV: 9.0, alH: 6.8, kaV: 0.120, kaH: 0.122,
      abV: 0.22, abH: 0.14, wV: 4.0, wH: 7.0, einlV: 0.38, einlH: 0.40,
      sperrZug: 0.58, sperrSchub: 0.22, vorspann: 75, bremsG: 1.44, bremsV: 0.610, hatAbs: false, hatTc: false,
      sUp: 0.150, sDown: 0.165, lenk: 26, lenkTempo: 1.08, tauAuf: 0.082, gQuer: 1.38, gQuerV: 3.5e-5,
    },
    // Historische FWD-Rallye-Klassiker (Albion/Piemonte): echter Frontantrieb, superleicht, wendig, rein mechanisch (kein ABS/TC).
    rally_fwd: {
      mRad: 24, kR: 220e3, dR: 540, jV: 0.82, jH: 0.78, hubMax: 0.088,
      antrieb: 'fwd', splitV: 1.0,
      kV: 84e3, kH: 78e3, sV: 28e3, sH: 24e3, dV: 5000, dH: 4800, rzV: 0.07, rzH: 0.11, anti: 0.16,
      ca: 0.22, caH0: 0.03, cwA: 0.78, nickV: 1.8, nickH: 1.0,
      muV: 1.44, muH: 1.66, muLV: 1.38, muLH: 1.36, last: 0.13, alV: 8.8, alH: 6.6, kaV: 0.120, kaH: 0.118,
      abV: 0.22, abH: 0.14, wV: 4.0, wH: 6.6, einlV: 0.36, einlH: 0.38,
      sperrZug: 0.52, sperrSchub: 0.14, vorspann: 55, bremsG: 1.38, bremsV: 0.665, hatAbs: false, hatTc: false,
      sUp: 0.165, sDown: 0.178, lenk: 26, lenkTempo: 1.10, tauAuf: 0.076, gQuer: 1.34, gQuerV: 2.5e-5,
    },
  };
  // Garage: jedes der 57 Fahrzeuge mit eigenem authentischem Fahrverhalten, Antriebskonzept (RWD/AWD/FWD),
  // Gewicht, Schwerpunkt, Abtrieb, Getriebe (4/5/6/7/8 Gaenge) und Schaltzeiten.
  const VF_LP_AUTOS = {
    // ---- GT3 / GT / DTM / LMH ----
    v5r:           { art: 'front', m: 1320, l: 2.660, vorn: 0.500, kW: 410, motor: 'v8', gaenge: [106, 144, 182, 218, 254, 290], sUp: 0.034, sDown: 0.052 },
    mustanggt3:    { art: 'front', m: 1345, l: 2.720, vorn: 0.500, kW: 406, motor: 'v8', gaenge: [106, 144, 182, 218, 254, 289], sUp: 0.032, sDown: 0.050 },
    amggt:         { art: 'front', m: 1335, l: 2.630, vorn: 0.480, kW: 404, motor: 'v8', gaenge: [106, 144, 181, 217, 253, 288], sUp: 0.032, sDown: 0.050 },
    amggt3evo:     { art: 'front', m: 1335, l: 2.687, vorn: 0.495, kW: 408, motor: 'v8', gaenge: [108, 146, 183, 220, 255, 290], sUp: 0.032, sDown: 0.050 },
    bmwm4gt3:      { art: 'front', m: 1325, l: 2.917, vorn: 0.495, kW: 412, motor: 'grund', gaenge: [104, 142, 179, 215, 251, 288], sUp: 0.030, sDown: 0.048 },
    archerr9:      { art: 'front', m: 1315, l: 2.760, vorn: 0.500, kW: 410, motor: 'v8', gaenge: [106, 144, 182, 218, 255, 292], sUp: 0.034, sDown: 0.052 },
    corvettec6r:   { art: 'front', m: 1245, iz: 2040, l: 2.685, vorn: 0.495, kW: 442, motor: 'v8', ca: 2.38, cwA: 1.22, gaenge: [112, 150, 188, 226, 264, 304], sUp: 0.038, sDown: 0.056, hatAbs: true, hatTc: false },
    corvettec7:    { art: 'front', m: 1290, l: 2.710, vorn: 0.492, kW: 412, motor: 'v8', gaenge: [108, 146, 184, 220, 256, 292], sUp: 0.032, sDown: 0.050 },
    vantagegte:    { art: 'front', m: 1295, l: 2.754, vorn: 0.490, kW: 404, motor: 'v8', gaenge: [106, 144, 182, 218, 254, 290], sUp: 0.030, sDown: 0.048 },
    corvettec8r:   { art: 'mitte', m: 1295, l: 2.618, vorn: 0.435, kW: 412, motor: 'v10', gaenge: [106, 144, 181, 218, 254, 289], sUp: 0.028, sDown: 0.045 },
    woking650:     { art: 'mitte', m: 1240, l: 2.667, vorn: 0.435, kW: 405, motor: 'v8',  spurV: 1.736, spurH: 1.670, rV: 0.342, rH: 0.342, gaenge: [106, 144, 182, 218, 254, 290], sUp: 0.026, sDown: 0.042 },
    furaieclipse:  { art: 'mitte', m: 1210, l: 2.416, vorn: 0.432, kW: 430, motor: 'v10', spurV: 1.540, spurH: 1.580, rV: 0.294, rH: 0.330, ca: 2.48, cwA: 1.24, gaenge: [108, 146, 184, 222, 258, 296], sUp: 0.024, sDown: 0.040 },
    audir8lms:     { art: 'mitte', m: 1275, l: 2.698, vorn: 0.435, kW: 416, motor: 'v10', gaenge: [106, 144, 181, 218, 254, 290], sUp: 0.028, sDown: 0.045 },
    huracangt3:    { art: 'mitte', m: 1280, l: 2.588, vorn: 0.432, kW: 416, motor: 'v10', gaenge: [106, 143, 180, 217, 253, 289], sUp: 0.028, sDown: 0.045 },
    ferrari296gt3: { art: 'mitte', m: 1285, l: 2.660, vorn: 0.435, kW: 415, motor: 'v10', gaenge: [106, 143, 180, 216, 253, 288], sUp: 0.026, sDown: 0.042 },
    mcl720gt3:     { art: 'mitte', m: 1280, l: 2.631, vorn: 0.435, kW: 405, motor: 'v8',  gaenge: [106, 144, 181, 217, 253, 289], sUp: 0.026, sDown: 0.042 },
    p992gt3r:      { art: 'heck',  m: 1300, l: 2.507, vorn: 0.400, kW: 416, motor: 'boxer', gaenge: [106, 144, 180, 216, 252, 286], sUp: 0.030, sDown: 0.048 },
    gt3:           { art: 'heck',  m: 1310, l: 2.457, vorn: 0.402, kW: 408, motor: 'boxer', gaenge: [104, 142, 179, 215, 251, 286], sUp: 0.030, sDown: 0.048 },
    // Vektor RS5 DTM (Class 1): deutlich leichter, extrem hoher Abtrieb, 6-Gang Paddle (nur ABS, kein TC)
    audirs5: {
      art: 'front', m: 1110, iz: 1760, ix: 390, iy: 1680, l: 2.750, vorn: 0.485, h: 0.37,
      fzV: 2950, fzH: 3150, ca: 2.95, caH0: 0.050, cwA: 1.30, kW: 450, motor: 'v8', tauAuf: 0.048,
      gaenge: [106, 142, 178, 214, 250, 286], sUp: 0.025, sDown: 0.038,
      kV: 225e3, kH: 240e3, dV: 9800, dH: 10600, sV: 84e3, sH: 52e3,
      muV: 1.92, muH: 2.26, bremsG: 2.65, bremsV: 0.650, hatAbs: true, hatTc: false, lenkTempo: 1.08, gQuer: 1.78, gQuerV: 2.2e-4,
    },
    // Valenti MC12 GT1: 1150 kg, 6,0 l V12, langer Radstand, hohes Tempo, 6-Gang sequentiell (nur ABS, kein TC)
    mc12gt1: {
      art: 'mitte', m: 1150, iz: 1740, ix: 400, iy: 1720, l: 2.800, vorn: 0.430, h: 0.38,
      fzV: 2700, fzH: 3580, ca: 2.68, caH0: 0.052, cwA: 1.18, kW: 465, motor: 'flat12', tauAuf: 0.056,
      gaenge: [112, 150, 190, 230, 272, 316], sUp: 0.036, sDown: 0.052,
      kV: 210e3, kH: 225e3, dV: 9400, dH: 10200, sV: 74e3, sH: 50e3,
      muV: 1.90, muH: 2.24, bremsG: 2.55, bremsV: 0.655, hatAbs: true, hatTc: false, lenkTempo: 1.06, gQuer: 1.72, gQuerV: 1.9e-4,
    },
    // Ferrari 499P LMH Hypercar: 1060 kg, 500 kW, Allrad-Hybrid-E-Achse, 7-Gang Xtrac sequentiell
    ferrari499p: {
      art: 'mitte', m: 1060, iz: 1580, ix: 360, iy: 1540, l: 3.160, vorn: 0.460, h: 0.34, spurV: 1.64, spurH: 1.65, rV: 0.351, rH: 0.369,
      antrieb: 'awd', splitV: 0.28,
      fzV: 2700, fzH: 3180, ca: 3.15, caH0: 0.048, cwA: 1.15, kW: 500, motor: 'v10', tauAuf: 0.050,
      gaenge: [110, 146, 182, 218, 254, 292, 332], sUp: 0.022, sDown: 0.035,
      kV: 235e3, kH: 255e3, dV: 10200, dH: 11000, sV: 88e3, sH: 62e3,
      muV: 1.94, muH: 2.28, bremsG: 2.75, bremsV: 0.650, lenkTempo: 1.12, gQuer: 1.86, gQuerV: 2.6e-4,
    },
    // Porsche 996 Turbo (Allrad-Strassensportwagen, 6-Gang) & 996 GT2/GT3 (Heckantrieb, 6-Gang)
    boxer96: {
      art: 'supercar', m: 1540, iz: 2220, ix: 510, iy: 2150, l: 2.450, vorn: 0.395, h: 0.44, spurV: 1.52, spurH: 1.54,
      antrieb: 'awd', splitV: 0.30, fzV: 3300, fzH: 5050, ca: 0.72, caH0: 0.04, cwA: 0.74, kW: 309, motor: 'turbo', tauAuf: 0.082,
      gaenge: [78, 120, 162, 206, 252, 302], sUp: 0.115, sDown: 0.135,
      kV: 136e3, kH: 152e3, dV: 7200, dH: 8000, sV: 46e3, sH: 36e3,
      muV: 1.58, muH: 1.88, bremsG: 1.95, bremsV: 0.630, lenkTempo: 1.02, gQuer: 1.46, gQuerV: 6.5e-5,
    },
    carson96: {
      art: 'supercar', m: 1420, iz: 2040, ix: 480, iy: 1980, l: 2.450, vorn: 0.398, h: 0.43, spurV: 1.54, spurH: 1.56,
      fzV: 3050, fzH: 4620, ca: 1.05, caH0: 0.042, cwA: 0.80, kW: 345, motor: 'boxer', tauAuf: 0.068,
      gaenge: [82, 126, 170, 216, 264, 312], sUp: 0.105, sDown: 0.125,
      kV: 148e3, kH: 164e3, dV: 7600, dH: 8400, sV: 50e3, sH: 40e3,
      muV: 1.64, muH: 1.94, bremsG: 2.02, bremsV: 0.630, lenkTempo: 1.04, gQuer: 1.52, gQuerV: 8.5e-5,
    },
    // Boxer 919 Hybrid (875 kg, 662 kW Allrad-Hybrid-Prototyp, 7-Gang sequentiell)
    boxer919: {
      art: 'mitte', m: 875, iz: 1380, ix: 310, iy: 1340, l: 2.955, vorn: 0.460, h: 0.32, spurV: 1.560, spurH: 1.563, rV: 0.349, rH: 0.349,
      antrieb: 'awd', splitV: 0.32,
      fzV: 2250, fzH: 2650, ca: 3.45, caH0: 0.048, cwA: 1.12, kW: 662, motor: 'turbo', tauAuf: 0.044,
      gaenge: [116, 154, 192, 230, 268, 306, 344], sUp: 0.020, sDown: 0.032,
      kV: 265e3, kH: 285e3, dV: 10500, dH: 11200, sV: 98e3, sH: 72e3,
      muV: 2.02, muH: 2.34, bremsG: 3.10, bremsV: 0.640, lenkTempo: 1.15, gQuer: 1.98, gQuerV: 3.4e-4,
    },
    // ---- Formel 1 (8-Gang nahtlos) ----
    formel26:    { art: 'formel', l: 3.40, vorn: 0.455, kW: 720, gaenge: [124, 160, 194, 228, 262, 294, 326, 354] },
    voltara61:   { art: 'formel', l: 3.675, vorn: 0.452, kW: 735, spurV: 1.730, spurH: 1.638, rV: 0.368, rH: 0.368, gaenge: [126, 162, 196, 230, 264, 298, 330, 358] },
    ferrarisf26: { art: 'formel', l: 3.40, vorn: 0.452, kW: 725, gaenge: [124, 160, 194, 228, 262, 294, 326, 356] },
    // ---- Supercars & Sportwagen ----
    // Vulture ZR Kompressor (6,2 l V8 Kompressor Strassen-Supercar, 6-Gang Schaltgetriebe)
    vulturezr: {
      art: 'supercar', m: 1515, iz: 2240, ix: 495, iy: 2180, l: 2.686, vorn: 0.515, h: 0.43, spurV: 1.540, spurH: 1.540, rV: 0.327, rH: 0.327,
      fzV: 3980, fzH: 3750, ca: 0.68, caH0: 0.042, cwA: 0.72, kW: 476, motor: 'v8', tauAuf: 0.056,
      gaenge: [92, 140, 188, 236, 284, 330], sUp: 0.105, sDown: 0.125,
      kV: 145e3, kH: 162e3, dV: 7500, dH: 8300, sV: 50e3, sH: 34e3,
      muV: 1.62, muH: 1.92, bremsG: 2.02, bremsV: 0.640, lenkTempo: 1.02, gQuer: 1.50, gQuerV: 7.5e-5,
    },
    // Cavallo Bellini 84 (1984, 4,9 l Flat-12 Sauger, offenes 5-Gang-Getriebe, ohne ABS/TC)
    bellini84: {
      art: 'supercar', m: 1506, iz: 2260, ix: 500, iy: 2200, l: 2.513, vorn: 0.405, h: 0.41, spurV: 1.520, spurH: 1.660, rV: 0.297, rH: 0.297,
      fzV: 3120, fzH: 4580, ca: 0.46, caH0: 0.040, cwA: 0.79, kW: 287, motor: 'flat12', tauAuf: 0.072,
      gaenge: [86, 134, 184, 236, 290], sUp: 0.145, sDown: 0.165,
      kV: 128e3, kH: 144e3, dV: 6800, dH: 7600, sV: 42e3, sH: 28e3,
      muV: 1.50, muH: 1.80, bremsG: 1.62, bremsV: 0.630, hatAbs: false, hatTc: false, abH: 0.14, wH: 6.4, lenk: 23, lenkTempo: 0.99, gQuer: 1.42, gQuerV: 5.5e-5,
    },
    // Nordic X8 Roadster (2007, 4,7 l Twin-Kompressor V8, 1280 kg, 6-Gang)
    nordicx8: {
      art: 'supercar', m: 1280, iz: 1850, ix: 415, iy: 1800, l: 2.639, vorn: 0.445, h: 0.39, spurV: 1.630, spurH: 1.650, rV: 0.314, rH: 0.330,
      fzV: 3020, fzH: 3820, ca: 1.28, caH0: 0.046, cwA: 0.76, kW: 593, motor: 'v8', tauAuf: 0.062,
      gaenge: [114, 166, 218, 270, 324, 378], sUp: 0.082, sDown: 0.102,
      kV: 168e3, kH: 182e3, dV: 8100, dH: 8900, sV: 56e3, sH: 38e3,
      muV: 1.70, muH: 2.02, bremsG: 2.12, bremsV: 0.640, lenkTempo: 1.05, gQuer: 1.56, gQuerV: 1.05e-4,
    },
    // FMC V8-500 Kompressor (5,2 l V8 Kompressor, 567 kW, 1890 kg, 7-Gang Doppelkupplung)
    fmc500v8: {
      art: 'supercar', m: 1890, iz: 2820, ix: 620, iy: 2740, l: 2.739, vorn: 0.555, h: 0.48, spurV: 1.671, spurH: 1.614, rV: 0.347, rH: 0.348,
      fzV: 5350, fzH: 4290, ca: 0.85, caH0: 0.042, cwA: 0.82, kW: 567, motor: 'v8', tauAuf: 0.058,
      gaenge: [86, 130, 174, 216, 258, 294, 324], sUp: 0.058, sDown: 0.078,
      kV: 152e3, kH: 168e3, dV: 8000, dH: 8800, sV: 54e3, sH: 36e3,
      muV: 1.62, muH: 1.90, bremsG: 2.00, bremsV: 0.660, lenkTempo: 0.98, gQuer: 1.48, gQuerV: 7.0e-5,
    },
    // Bavaria 46 Coupé (3,2 l Reihen-6 Sauger 8000 rpm, 1545 kg, 6-Gang)
    bavaria46: {
      art: 'supercar', m: 1545, iz: 2320, ix: 520, iy: 2260, l: 2.727, vorn: 0.505, h: 0.46, spurV: 1.456, spurH: 1.478, rV: 0.321, rH: 0.320,
      fzV: 3980, fzH: 3900, ca: 0.38, caH0: 0.038, cwA: 0.72, kW: 252, motor: 'boxer', tauAuf: 0.064,
      gaenge: [70, 112, 154, 198, 240, 276], sUp: 0.110, sDown: 0.130,
      kV: 132e3, kH: 146e3, dV: 7000, dH: 7800, sV: 44e3, sH: 30e3,
      muV: 1.56, muH: 1.84, bremsG: 1.90, bremsV: 0.635, lenkTempo: 1.04, gQuer: 1.44, gQuerV: 6.2e-5,
    },
    // Nissan Skyline GT-R R34 V-Spec II (RB26DETT 2,6 l R6 Biturbo, ATTESA-E-TS-Allrad, 6-Gang Getrag)
    gtr_r34: {
      art: 'supercar', m: 1540, iz: 2420, ix: 540, iy: 2360, l: 2.676, vorn: 0.535, h: 0.44, spurV: 1.546, spurH: 1.544, rV: 0.351, rH: 0.351,
      antrieb: 'awd', splitV: 0.36,
      fzV: 4250, fzH: 3750, ca: 0.92, caH0: 0.038, cwA: 0.72, kW: 335, motor: 'turbo', tauAuf: 0.082,
      gaenge: [74, 114, 158, 206, 252, 294], sUp: 0.105, sDown: 0.125,
      kV: 148e3, kH: 156e3, dV: 7800, dH: 8300, sV: 52e3, sH: 36e3,
      muV: 1.66, muH: 1.92, muLV: 1.58, muLH: 1.62, sperrZug: 0.54, sperrSchub: 0.28, vorspann: 95,
      bremsG: 1.98, bremsV: 0.645, lenk: 22, lenkTempo: 1.06, gQuer: 1.54, gQuerV: 8.0e-5,
    },
    // 1989 Torero Countach 25th Anniversary (5,2 l V12 Sauger, offenes 5-Gang-Schaltgetriebe, rein mechanisch ohne ABS/TC)
    countach89: {
      art: 'supercar', m: 1490, iz: 2240, ix: 510, iy: 2180, l: 2.500, vorn: 0.420, h: 0.40, spurV: 1.54, spurH: 1.61,
      fzV: 3200, fzH: 4450, ca: 0.48, caH0: 0.040, cwA: 0.86, kW: 335, motor: 'flat12', tauAuf: 0.072,
      gaenge: [88, 138, 190, 242, 295], sUp: 0.145, sDown: 0.165,
      kV: 132e3, kH: 148e3, dV: 6900, dH: 7700, sV: 44e3, sH: 30e3,
      muV: 1.52, muH: 1.82, bremsG: 1.58, bremsV: 0.635, hatAbs: false, hatTc: false, abH: 0.15, wH: 6.4, lenk: 23, lenkTempo: 0.98, gQuer: 1.44, gQuerV: 5.5e-5,
    },
    kongei: {
      art: 'supercar', m: 1280, iz: 1860, ix: 420, iy: 1820, l: 2.660, vorn: 0.440, h: 0.39, spurV: 1.65, spurH: 1.68,
      fzV: 3050, fzH: 3900, ca: 1.35, caH0: 0.048, cwA: 0.78, kW: 600, motor: 'v8', tauAuf: 0.064,
      gaenge: [116, 168, 220, 272, 326, 376], sUp: 0.075, sDown: 0.095,
      kV: 170e3, kH: 185e3, dV: 8200, dH: 9000, sV: 58e3, sH: 38e3,
      muV: 1.72, muH: 2.04, bremsG: 2.15, lenkTempo: 1.04, gQuer: 1.58, gQuerV: 1.1e-4,
    },
    lynx220: {
      art: 'supercar', m: 1470, iz: 2280, ix: 490, iy: 2200, l: 2.640, vorn: 0.440, h: 0.41, spurV: 1.68, spurH: 1.66,
      fzV: 3500, fzH: 4450, ca: 1.10, caH0: 0.046, cwA: 0.80, kW: 405, motor: 'turbo', tauAuf: 0.098,
      gaenge: [98, 152, 210, 272, 338], sUp: 0.130, sDown: 0.150,
      kV: 146e3, kH: 160e3, dV: 7600, dH: 8400, sV: 50e3, sH: 32e3,
      muV: 1.60, muH: 1.88, bremsG: 1.92, hatAbs: true, hatTc: false, lenkTempo: 1.00, gQuer: 1.48, gQuerV: 8.5e-5,
    },
    cavallo360: {
      art: 'supercar', m: 1390, iz: 1920, ix: 460, iy: 1880, l: 2.620, vorn: 0.435, h: 0.41, spurV: 1.64, spurH: 1.62,
      fzV: 3250, fzH: 4220, ca: 0.95, caH0: 0.044, cwA: 0.78, kW: 294, motor: 'v10', tauAuf: 0.056,
      gaenge: [78, 118, 158, 202, 248, 296], sUp: 0.085, sDown: 0.100,
      kV: 150e3, kH: 164e3, dV: 7600, dH: 8400, sV: 52e3, sH: 34e3,
      muV: 1.64, muH: 1.92, bremsG: 2.00, lenkTempo: 1.08, gQuer: 1.50, gQuerV: 8.5e-5,
    },
    nsx: {
      art: 'supercar', m: 1365, iz: 1840, ix: 440, iy: 1800, l: 2.630, vorn: 0.440, h: 0.40, spurV: 1.54, spurH: 1.56,
      fzV: 3250, fzH: 4120, ca: 0.58, caH0: 0.042, cwA: 0.72, kW: 206, motor: 'boxer', tauAuf: 0.052,
      gaenge: [76, 122, 168, 216, 268], sUp: 0.125, sDown: 0.145,
      kV: 134e3, kH: 146e3, dV: 7000, dH: 7600, sV: 46e3, sH: 32e3,
      muV: 1.56, muH: 1.84, bremsG: 1.88, hatAbs: true, hatTc: false, lenkTempo: 1.10, gQuer: 1.44, gQuerV: 5.5e-5,
    },
    spirit300: {
      art: 'supercar', m: 1440, iz: 2380, ix: 540, iy: 2280, l: 2.735, vorn: 0.515, h: 0.46, spurV: 1.56, spurH: 1.60, rV: 0.318, rH: 0.327,
      fzV: 3900, fzH: 3700, ca: 1.05, caH0: 0.04, cwA: 0.88, kW: 365, motor: 'turbo', tauAuf: 0.090,
      gaenge: [86, 126, 168, 212, 256, 294], sUp: 0.110, sDown: 0.130,
      kV: 138e3, kH: 146e3, dV: 7400, dH: 7900, sV: 48e3, sH: 28e3,
      muV: 1.58, muH: 1.84, bremsG: 1.90, hatAbs: true, hatTc: false, lenkTempo: 0.94, gQuer: 1.44, gQuerV: 7.0e-5,
    },
    vortexgt: {
      art: 'supercar', m: 1070, iz: 1480, ix: 390, iy: 1460, l: 2.490, vorn: 0.430, h: 0.40, spurV: 1.66, spurH: 1.64, rV: 0.336, rH: 0.364,
      fzV: 2450, fzH: 3250, ca: 1.65, caH0: 0.045, cwA: 0.96, kW: 425, motor: 'v10', tauAuf: 0.060,
      gaenge: [106, 150, 194, 238, 282, 322], sUp: 0.065, sDown: 0.085,
      kV: 162e3, kH: 178e3, dV: 7600, dH: 8400, sV: 56e3, sH: 38e3,
      muV: 1.72, muH: 2.02, bremsG: 2.15, lenkTempo: 1.10, gQuer: 1.58, gQuerV: 1.2e-4,
    },
    morley900: {
      art: 'supercar', m: 1220, iz: 1960, ix: 440, iy: 1920, l: 3.000, vorn: 0.435, h: 0.39, spurV: 1.76, spurH: 1.70, rV: 0.335, rH: 0.354,
      fzV: 2800, fzH: 3650, ca: 1.85, caH0: 0.050, cwA: 0.92, kW: 485, motor: 'v10', tauAuf: 0.062,
      gaenge: [118, 166, 214, 260, 306, 348], sUp: 0.075, sDown: 0.095,
      kV: 172e3, kH: 186e3, dV: 8200, dH: 8900, sV: 60e3, sH: 40e3,
      muV: 1.74, muH: 2.04, bremsG: 2.18, lenkTempo: 1.04, gQuer: 1.60, gQuerV: 1.3e-4,
    },
    spider: {
      art: 'supercar', m: 900, iz: 1180, ix: 310, iy: 1120, l: 2.515, vorn: 0.440, h: 0.37, spurV: 1.62, spurH: 1.60, rV: 0.325, rH: 0.350,
      mRad: 30, kR: 255e3, jV: 1.00, jH: 1.25, fzV: 2100, fzH: 2700, ca: 1.35, caH0: 0.048, cwA: 0.86, kW: 255, motor: 'boxer', tauAuf: 0.062,
      gaenge: [84, 122, 160, 198, 236, 268], sUp: 0.048, sDown: 0.064,
      kV: 112e3, kH: 120e3, dV: 6000, dH: 6600, sV: 48e3, sH: 22e3,
      muV: 1.60, muH: 1.96, alV: 8.0, alH: 5.7, bremsG: 1.68, hatAbs: false, hatTc: false, abH: 0.14, wH: 6.6, lenkTempo: 1.14, gQuer: 1.52, gQuerV: 1.0e-4,
    },
    // ---- Historische Rennwagen (5-Gang Transaxle / Kulisse & GT40) ----
    porsche917k: {
      art: 'klassik_renn', m: 800, iz: 1040, ix: 290, iy: 1080, l: 2.260, vorn: 0.435, h: 0.35, spurV: 1.53, spurH: 1.60, rV: 0.292, rH: 0.313,
      mRad: 29, kR: 245e3, jV: 0.96, jH: 1.28, fzV: 1860, fzH: 2420, ca: 1.05, caH0: 0.065, cwA: 0.86, kW: 440, motor: 'flat12', tauAuf: 0.068,
      gaenge: [118, 172, 228, 286, 348], sUp: 0.140, sDown: 0.165,
      kV: 124e3, kH: 142e3, dV: 6000, dH: 6900, sV: 40e3, sH: 26e3,
      muV: 1.52, muH: 1.82, bremsG: 1.82, lenkTempo: 1.08, gQuer: 1.48, gQuerV: 8.5e-5,
    },
    // Ferrari 412P (1967): 850 kg, 4,0 l V12 309 kW, echtes 5-Gang-Transaxle (alle 5 Gaenge auf Rundstrecke nutzbar!)
    ferrari412p: {
      art: 'klassik_renn', m: 850, iz: 1120, ix: 300, iy: 1100, l: 2.400, vorn: 0.440, h: 0.34, spurV: 1.41, spurH: 1.41, rV: 0.328, rH: 0.353,
      mRad: 28, kR: 245e3, jV: 0.98, jH: 1.28, fzV: 1980, fzH: 2520, ca: 0.88, caH0: 0.056, cwA: 0.84, kW: 309, motor: 'flat12', tauAuf: 0.060,
      gaenge: [96, 140, 186, 236, 300], sUp: 0.145, sDown: 0.168,
      kV: 128e3, kH: 142e3, dV: 6200, dH: 6900, sV: 42e3, sH: 26e3,
      muV: 1.50, muH: 1.78, bremsG: 1.80, lenkTempo: 1.10, gQuer: 1.46, gQuerV: 8.2e-5,
    },
    ferrari512bb: {
      art: 'klassik_renn', m: 1050, iz: 1480, ix: 380, iy: 1480, l: 2.452, vorn: 0.430, h: 0.38, spurV: 1.58, spurH: 1.66, rV: 0.290, rH: 0.300,
      fzV: 2420, fzH: 3180, ca: 1.25, caH0: 0.055, cwA: 0.96, kW: 360, motor: 'flat12', tauAuf: 0.066,
      gaenge: [102, 150, 200, 254, 312], sUp: 0.140, sDown: 0.165,
      kV: 138e3, kH: 156e3, dV: 6900, dH: 7800, sV: 46e3, sH: 30e3,
      muV: 1.54, muH: 1.82, bremsG: 1.88, lenkTempo: 1.02, gQuer: 1.48, gQuerV: 9.0e-5,
    },
    // FMC Mk II Proto (1966, 7,0 l Big-Block V8, 1180 kg, 4-Gang Kar-Kraft Langstreckengetriebe, ohne ABS/TC)
    fmc40mk2: {
      art: 'klassik_renn', m: 1180, iz: 1620, ix: 400, iy: 1580, l: 2.365, vorn: 0.425, h: 0.37, spurV: 1.48, spurH: 1.54, rV: 0.320, rH: 0.348,
      mRad: 31, kR: 248e3, jV: 1.02, jH: 1.34, fzV: 2560, fzH: 3460, ca: 0.75, caH0: 0.056, cwA: 0.86, kW: 362, motor: 'v8', tauAuf: 0.064,
      gaenge: [122, 186, 252, 326], sUp: 0.148, sDown: 0.172,
      kV: 128e3, kH: 144e3, dV: 6400, dH: 7200, sV: 42e3, sH: 28e3,
      muV: 1.50, muH: 1.78, bremsG: 1.74, bremsV: 0.630, lenkTempo: 1.02, gQuer: 1.44, gQuerV: 7.4e-5,
    },
    lolat70: {
      art: 'klassik_renn', m: 880, iz: 1220, ix: 320, iy: 1220, l: 2.410, vorn: 0.440, h: 0.36, spurV: 1.54, spurH: 1.50, rV: 0.302, rH: 0.327,
      mRad: 30, kR: 245e3, jV: 1.00, jH: 1.32, fzV: 2060, fzH: 2620, ca: 0.90, caH0: 0.060, cwA: 0.90, kW: 350, motor: 'v8', tauAuf: 0.062,
      gaenge: [104, 152, 202, 254, 310], sUp: 0.140, sDown: 0.165,
      kV: 126e3, kH: 140e3, dV: 6200, dH: 6900, sV: 42e3, sH: 26e3,
      muV: 1.48, muH: 1.76, bremsG: 1.78, lenkTempo: 1.04, gQuer: 1.44, gQuerV: 7.5e-5,
    },
    capri_gr5: {
      art: 'klassik_renn', m: 890, iz: 1360, ix: 340, iy: 1320, l: 2.601, vorn: 0.495, h: 0.38, spurV: 1.57, spurH: 1.65, rV: 0.295, rH: 0.347,
      mRad: 31, kR: 265e3, jV: 1.02, jH: 1.36, fzV: 2350, fzH: 2400, ca: 1.85, caH0: 0.055, cwA: 1.24, kW: 395, motor: 'turbo', tauAuf: 0.115,
      gaenge: [96, 140, 184, 232, 286], sUp: 0.110, sDown: 0.130,
      kV: 158e3, kH: 162e3, dV: 7400, dH: 7600, sV: 54e3, sH: 34e3,
      muV: 1.66, muH: 1.94, alV: 7.9, alH: 6.0, bremsG: 2.02, bremsV: 0.650, lenkTempo: 1.06, gQuer: 1.58, gQuerV: 1.4e-4,
    },
    fmcgt4: {
      art: 'supercar', m: 1380, iz: 1980, ix: 450, iy: 1940, l: 2.710, vorn: 0.440, h: 0.39, spurV: 1.62, spurH: 1.64,
      fzV: 3250, fzH: 4150, ca: 1.05, caH0: 0.048, cwA: 0.86, kW: 410, motor: 'v8', tauAuf: 0.062,
      gaenge: [98, 142, 188, 234, 282, 330], sUp: 0.115, sDown: 0.135,
      kV: 152e3, kH: 168e3, dV: 7600, dH: 8400, sV: 52e3, sH: 34e3,
      muV: 1.64, muH: 1.92, bremsG: 2.02, lenkTempo: 1.04, gQuer: 1.50, gQuerV: 9.0e-5,
    },
    // FMC Fastback 70 (1970, 7,0 l V8 Classic Muscle, 1560 kg, 4-Gang H-Schaltung, ohne ABS/TC)
    fmcmach70: {
      art: 'klassik_strasse', m: 1560, iz: 2480, ix: 580, iy: 2420, l: 2.730, vorn: 0.560, h: 0.48, spurV: 1.545, spurH: 1.566, rV: 0.333, rH: 0.333,
      fzV: 4460, fzH: 3500, ca: 0.24, cwA: 0.90, kW: 294, motor: 'v8', tauAuf: 0.070,
      gaenge: [86, 134, 184, 232], sUp: 0.165, sDown: 0.185,
      kV: 94e3, kH: 104e3, dV: 5600, dH: 6200, sV: 38e3, sH: 20e3,
      muV: 1.38, muH: 1.66, alV: 8.8, alH: 6.4, bremsG: 1.48, bremsV: 0.640, hatAbs: false, hatTc: false, lenk: 25, lenkTempo: 0.94, gQuer: 1.28, gQuerV: 3.0e-5,
    },
    // ---- Klassiker & Strassenwagen ----
    kaefer: {
      art: 'klassik_strasse', m: 950, iz: 1280, ix: 390, iy: 1340, l: 2.515, vorn: 0.385, h: 0.44, spurV: 1.44, spurH: 1.44, rV: 0.340, rH: 0.350,
      fzV: 1940, fzH: 3100, ca: 0.32, cwA: 0.84, kW: 185, motor: 'boxer', tauAuf: 0.068,
      gaenge: [72, 110, 148, 188, 228], sUp: 0.170, sDown: 0.190,
      kV: 76e3, kH: 88e3, dV: 4900, dH: 5600, sV: 36e3, sH: 15e3,
      muV: 1.34, muH: 1.64, alV: 9.2, alH: 6.5, bremsG: 1.56, bremsV: 0.605, lenkTempo: 0.98, gQuer: 1.32, gQuerV: 2.5e-5,
    },
    // VW Fusca 1500: klassisches 4-Gang-H-Getriebe
    fusca: {
      art: 'klassik_strasse', m: 820, iz: 1080, ix: 340, iy: 1140, l: 2.515, vorn: 0.380, h: 0.45, spurV: 1.44, spurH: 1.44, rV: 0.340, rH: 0.350,
      mRad: 26, kR: 205e3, fzV: 1650, fzH: 2690, ca: 0.22, cwA: 0.86, kW: 110, motor: 'classic', tauAuf: 0.085,
      gaenge: [56, 94, 134, 174], sUp: 0.200, sDown: 0.220,
      kV: 62e3, kH: 70e3, dV: 4200, dH: 4800, sV: 29e3, sH: 12e3,
      muV: 1.18, muH: 1.46, alV: 9.8, alH: 6.9, bremsG: 1.35, bremsV: 0.605, lenkTempo: 0.92, gQuer: 1.18, gQuerV: 1.5e-5,
    },
    caravelle: {
      art: 'bus', m: 1750, iz: 2850, ix: 880, iy: 2900, l: 2.515, vorn: 0.490, h: 0.58, spurV: 1.62, spurH: 1.58, rV: 0.325, rH: 0.350,
      fzV: 4550, fzH: 4750, kW: 132, motor: 'classic',
      gaenge: [52, 86, 120, 154, 184], sUp: 0.215, sDown: 0.230,
    },
    // 2013 FMC B-Max 1.0 EcoBoost (125 PS / 92 kW, 1279 kg, 5-Gang Frontantrieb, Serien-ABS & ESP/TC)
    fmc_bmax: {
      art: 'klassik_strasse', m: 1279, iz: 1980, ix: 540, iy: 2040, l: 2.489, vorn: 0.585, h: 0.56, spurV: 1.492, spurH: 1.482, rV: 0.309, rH: 0.309,
      antrieb: 'fwd', splitV: 1.0, mRad: 29, kR: 225e3, fzV: 3670, fzH: 2600, ca: 0.08, cwA: 0.81, kW: 92, motor: 'turbo', tauAuf: 0.095,
      gaenge: [52, 88, 128, 166, 196], sUp: 0.145, sDown: 0.165,
      kV: 44e3, kH: 38e3, dV: 4300, dH: 3700, sV: 22e3, sH: 14e3,
      muV: 1.24, muH: 1.38, muLV: 1.18, muLH: 1.22, alV: 9.2, alH: 7.4,
      bremsG: 1.35, bremsV: 0.68, hatAbs: true, hatTc: true, lenk: 30, lenkTempo: 0.98, gQuer: 1.14, gQuerV: 1.2e-5,
    },
    // ---- Rallye & Offroad (alle 21 Fahrzeuge mit eigenem Antrieb, Getriebe & Fahrwerk) ----
    baja: {
      art: 'rally_rwd', m: 850, iz: 1150, ix: 420, iy: 1200, l: 2.520, vorn: 0.381, h: 0.52, spurV: 1.51, spurH: 1.51, rV: 0.355, rH: 0.375,
      mRad: 32, kR: 205e3, hubMax: 0.115, fzV: 1750, fzH: 2850, ca: 0.14, cwA: 1.05, kW: 206, motor: 'boxer', tauAuf: 0.072,
      gaenge: [58, 90, 124, 160, 198], sUp: 0.165, sDown: 0.175,
      kV: 58e3, kH: 68e3, dV: 4400, dH: 5000, sV: 22e3, sH: 14e3,
      muV: 1.30, muH: 1.56, bremsG: 1.48, bremsV: 0.585, lenk: 28, lenkTempo: 1.04, gQuer: 1.24, gQuerV: 1.5e-5,
    },
    fmccentre04: {
      art: 'rally_asphalt', m: 1230, iz: 1920, ix: 490, iy: 1860, l: 2.650, vorn: 0.520, h: 0.47, spurV: 1.56, spurH: 1.58, rV: 0.324, rH: 0.324,
      antrieb: 'awd', splitV: 0.42, fzV: 3400, fzH: 3150, kW: 248, motor: 'turbo',
      gaenge: [74, 108, 142, 174, 204, 232], sUp: 0.082, sDown: 0.092,
    },
    saxxon: {
      art: 'rally_asphalt', m: 1205, iz: 1660, ix: 460, iy: 1640, l: 2.450, vorn: 0.505, h: 0.46, spurV: 1.53, spurH: 1.54, rV: 0.323, rH: 0.323,
      antrieb: 'awd', splitV: 0.44, fzV: 3250, fzH: 3200, kW: 220, motor: 'turbo',
      gaenge: [70, 102, 134, 164, 194, 222], sUp: 0.082, sDown: 0.092, muV: 1.62, muH: 1.90, lenkTempo: 1.15,
    },
    // Gruppe B AWD (5-Gang, 345-370 kW, brutaler Turboschub)
    rally_quattro: {
      art: 'rally_asphalt', m: 1090, iz: 1740, ix: 450, iy: 1700, l: 2.300, vorn: 0.548, h: 0.49, spurV: 1.66, spurH: 1.66, rV: 0.320, rH: 0.320,
      antrieb: 'awd', splitV: 0.41, fzV: 3180, fzH: 2620, ca: 1.20, cwA: 1.06, kW: 365, motor: 'turbo', tauAuf: 0.112,
      gaenge: [76, 110, 146, 184, 228], sUp: 0.125, sDown: 0.135, bremsG: 1.88, lenkTempo: 1.12, gQuer: 1.50,
    },
    rally_s4: {
      art: 'rally_asphalt', m: 960, iz: 1520, ix: 400, iy: 1480, l: 2.440, vorn: 0.484, h: 0.47, spurV: 1.74, spurH: 1.74, rV: 0.320, rH: 0.320,
      antrieb: 'awd', splitV: 0.35, fzV: 2480, fzH: 2650, ca: 1.18, cwA: 1.02, kW: 370, motor: 'turbo', tauAuf: 0.086,
      gaenge: [78, 112, 148, 188, 232], sUp: 0.115, sDown: 0.125, bremsG: 1.92, lenkTempo: 1.15, gQuer: 1.54,
    },
    rally_rs200: {
      art: 'rally_asphalt', m: 1050, iz: 1620, ix: 420, iy: 1580, l: 2.530, vorn: 0.478, h: 0.46, spurV: 1.68, spurH: 1.68, rV: 0.320, rH: 0.320,
      antrieb: 'awd', splitV: 0.37, fzV: 2680, fzH: 2920, ca: 1.12, cwA: 0.98, kW: 345, motor: 'turbo', tauAuf: 0.105,
      gaenge: [75, 108, 144, 182, 224], sUp: 0.120, sDown: 0.130, bremsG: 1.90, lenkTempo: 1.14, gQuer: 1.52,
    },
    rally_205t16: {
      art: 'rally_asphalt', m: 940, iz: 1480, ix: 390, iy: 1440, l: 2.540, vorn: 0.488, h: 0.46, spurV: 1.68, spurH: 1.68, rV: 0.318, rH: 0.318,
      antrieb: 'awd', splitV: 0.36, fzV: 2440, fzH: 2560, ca: 1.16, cwA: 1.00, kW: 350, motor: 'turbo', tauAuf: 0.108,
      gaenge: [74, 108, 144, 182, 224], sUp: 0.118, sDown: 0.128, bremsG: 1.92, lenkTempo: 1.16, gQuer: 1.53,
    },
    // Gruppe A / WRC AWD (6-Gang)
    rally_delta: {
      art: 'rally_asphalt', m: 1120, iz: 1780, ix: 460, iy: 1720, l: 2.480, vorn: 0.524, h: 0.48, spurV: 1.64, spurH: 1.64,
      antrieb: 'awd', splitV: 0.42, fzV: 3120, fzH: 2840, kW: 255, motor: 'turbo',
      gaenge: [68, 98, 130, 162, 194, 226], sUp: 0.088, sDown: 0.096,
    },
    rally_impreza: {
      art: 'rally_asphalt', m: 1230, iz: 1940, ix: 490, iy: 1880, l: 2.520, vorn: 0.524, h: 0.48, spurV: 1.66, spurH: 1.66,
      antrieb: 'awd', splitV: 0.41, fzV: 3420, fzH: 3120, kW: 254, motor: 'turbo',
      gaenge: [70, 100, 132, 164, 198, 230], sUp: 0.076, sDown: 0.084,
    },
    rally_evo6: {
      art: 'rally_asphalt', m: 1230, iz: 1940, ix: 490, iy: 1880, l: 2.510, vorn: 0.526, h: 0.49, spurV: 1.66, spurH: 1.66,
      antrieb: 'awd', splitV: 0.43, fzV: 3440, fzH: 3100, kW: 260, motor: 'turbo',
      gaenge: [70, 100, 132, 165, 198, 232], sUp: 0.075, sDown: 0.082,
    },
    rally_celica: {
      art: 'rally_asphalt', m: 1200, iz: 1920, ix: 480, iy: 1860, l: 2.530, vorn: 0.526, h: 0.49, spurV: 1.66, spurH: 1.66,
      antrieb: 'awd', splitV: 0.42, fzV: 3360, fzH: 3030, kW: 252, motor: 'turbo',
      gaenge: [68, 98, 130, 162, 194, 226], sUp: 0.088, sDown: 0.096,
    },
    rally_cosworth: {
      art: 'rally_asphalt', m: 1230, iz: 1950, ix: 490, iy: 1890, l: 2.550, vorn: 0.525, h: 0.49, spurV: 1.66, spurH: 1.66,
      antrieb: 'awd', splitV: 0.38, fzV: 3440, fzH: 3110, kW: 254, motor: 'turbo',
      gaenge: [68, 98, 130, 162, 194, 228], sUp: 0.086, sDown: 0.094,
    },
    // Historische RWD-Rallye-Klassiker (5-Gang H-Schaltung)
    rally_stratos: {
      art: 'rally_rwd', m: 980, iz: 1240, ix: 370, iy: 1240, l: 2.180, vorn: 0.440, h: 0.44, spurV: 1.62, spurH: 1.62,
      fzV: 2300, fzH: 2920, kW: 220, motor: 'v10', gaenge: [68, 102, 138, 176, 216], sUp: 0.150, sDown: 0.160, lenkTempo: 1.14,
    },
    rally_escort1800: {
      art: 'rally_rwd', m: 940, iz: 1620, ix: 390, iy: 1580, l: 2.400, vorn: 0.517, h: 0.47, spurV: 1.58, spurH: 1.58,
      fzV: 2580, fzH: 2420, kW: 198, motor: 'boxer', gaenge: [64, 96, 130, 166, 204], sUp: 0.145, sDown: 0.155,
    },
    rally_fiat131: {
      art: 'rally_rwd', m: 980, iz: 1660, ix: 400, iy: 1620, l: 2.490, vorn: 0.526, h: 0.47, spurV: 1.60, spurH: 1.60,
      fzV: 2740, fzH: 2470, kW: 185, motor: 'classic', gaenge: [62, 94, 128, 162, 200], sUp: 0.155, sDown: 0.165,
    },
    rally_e30: {
      art: 'rally_rwd', m: 1060, iz: 1820, ix: 420, iy: 1760, l: 2.560, vorn: 0.516, h: 0.46, spurV: 1.60, spurH: 1.60,
      fzV: 2910, fzH: 2730, kW: 230, motor: 'boxer', gaenge: [68, 102, 138, 176, 218], sUp: 0.140, sDown: 0.150,
    },
    rally_porsche911: {
      art: 'rally_rwd', m: 980, iz: 1480, ix: 390, iy: 1460, l: 2.270, vorn: 0.410, h: 0.44, spurV: 1.62, spurH: 1.62,
      fzV: 2140, fzH: 3080, kW: 225, motor: 'boxer', gaenge: [68, 102, 138, 176, 216], sUp: 0.155, sDown: 0.165,
    },
    rally_r5turbo: {
      art: 'rally_rwd', m: 970, iz: 1380, ix: 390, iy: 1360, l: 2.430, vorn: 0.465, h: 0.48, spurV: 1.66, spurH: 1.66,
      fzV: 2400, fzH: 2760, kW: 222, motor: 'turbo', tauAuf: 0.102, gaenge: [66, 98, 134, 172, 210], sUp: 0.150, sDown: 0.160,
    },
    rally_alpine: {
      art: 'rally_rwd', m: 710, iz: 960, ix: 290, iy: 960, l: 2.180, vorn: 0.431, h: 0.42, spurV: 1.48, spurH: 1.48,
      fzV: 1630, fzH: 2150, kW: 138, motor: 'classic', gaenge: [60, 90, 122, 156, 192], sUp: 0.165, sDown: 0.175,
    },
    // Historische FWD-Rallye-Klassiker (echter Frontantrieb: Fulvia 5-Gang, Mini 4-Gang)
    rally_fulvia: {
      art: 'rally_fwd', m: 825, iz: 1140, ix: 330, iy: 1120, l: 2.330, vorn: 0.597, h: 0.45, spurV: 1.46, spurH: 1.46,
      fzV: 2620, fzH: 1770, kW: 120, motor: 'classic', gaenge: [58, 88, 120, 154, 190], sUp: 0.160, sDown: 0.168,
    },
    rally_mini: {
      art: 'rally_fwd', m: 680, iz: 790, ix: 270, iy: 780, l: 2.040, vorn: 0.598, h: 0.42, spurV: 1.38, spurH: 1.38, rV: 0.275, rH: 0.275,
      fzV: 2160, fzH: 1460, kW: 100, motor: 'classic', gaenge: [56, 92, 132, 174], sUp: 0.175, sDown: 0.185,
    },
    // ---- Costa Corsa 9 Bonus-Fahrzeuge (v2.1.61: echte Eigenprofile statt GT3-Fallback) ----
    testa84: {
      art: 'supercar', m: 1506, iz: 2240, ix: 510, iy: 2180, l: 2.550, vorn: 0.400, h: 0.41, spurV: 1.52, spurH: 1.66,
      fzV: 2950, fzH: 4440, ca: 0.45, caH0: 0.040, cwA: 0.80, kW: 287, motor: 'flat12', tauAuf: 0.072,
      gaenge: [86, 134, 184, 236, 290], sUp: 0.145, sDown: 0.165,
      kV: 128e3, kH: 144e3, dV: 6800, dH: 7600, sV: 42e3, sH: 28e3,
      muV: 1.50, muH: 1.80, bremsG: 1.62, bremsV: 0.630, hatAbs: false, hatTc: false, lenk: 24, lenkTempo: 0.98, gQuer: 1.42, gQuerV: 5.5e-5,
    },
    carreragt: {
      art: 'supercar', m: 1380, iz: 1960, ix: 450, iy: 1920, l: 2.730, vorn: 0.435, h: 0.39, spurV: 1.61, spurH: 1.59,
      fzV: 2940, fzH: 3820, ca: 1.15, caH0: 0.046, cwA: 0.82, kW: 450, motor: 'v10', tauAuf: 0.054,
      gaenge: [96, 144, 194, 244, 292, 332], sUp: 0.110, sDown: 0.125,
      kV: 162e3, kH: 176e3, dV: 8000, dH: 8800, sV: 54e3, sH: 36e3,
      muV: 1.68, muH: 1.98, bremsG: 2.12, bremsV: 0.650, hatAbs: true, hatTc: false, lenk: 22, lenkTempo: 1.08, gQuer: 1.58, gQuerV: 1.1e-4,
    },
    corsa40: {
      art: 'supercar', m: 1254, iz: 1780, ix: 420, iy: 1740, l: 2.450, vorn: 0.410, h: 0.39, spurV: 1.59, spurH: 1.61,
      fzV: 2520, fzH: 3630, ca: 0.92, caH0: 0.045, cwA: 0.78, kW: 352, motor: 'turbo', tauAuf: 0.105,
      gaenge: [98, 152, 208, 266, 324], sUp: 0.135, sDown: 0.155,
      kV: 146e3, kH: 162e3, dV: 7400, dH: 8200, sV: 48e3, sH: 32e3,
      muV: 1.56, muH: 1.86, bremsG: 1.72, bremsV: 0.635, hatAbs: false, hatTc: false, lenk: 23, lenkTempo: 1.06, gQuer: 1.48, gQuerV: 8.5e-5,
    },
    cinque65: {
      art: 'klassik_strasse', m: 530, iz: 540, ix: 210, iy: 580, l: 1.840, vorn: 0.400, h: 0.48, spurV: 1.12, spurH: 1.14, rV: 0.255, rH: 0.255,
      mRad: 18, kR: 165e3, dR: 420, fzV: 1050, fzH: 1580, ca: 0.06, cwA: 0.72, kW: 32, motor: 'classic', tauAuf: 0.090,
      gaenge: [34, 58, 86, 114], sUp: 0.210, sDown: 0.230,
      kV: 36e3, kH: 42e3, dV: 2800, dH: 3200, sV: 14e3, sH: 8e3,
      muV: 1.08, muH: 1.32, bremsG: 1.12, bremsV: 0.590, hatAbs: false, hatTc: false, lenk: 30, lenkTempo: 1.02, gQuer: 1.06, gQuerV: 1.0e-5,
    },
    dune4x4: {
      art: 'rally_asphalt', m: 1860, iz: 2920, ix: 820, iy: 2980, l: 2.424, vorn: 0.520, h: 0.68, spurV: 1.57, spurH: 1.57, rV: 0.405, rH: 0.405,
      antrieb: 'awd', splitV: 0.48, hubMax: 0.135, fzV: 4750, fzH: 4380, ca: 0.05, cwA: 1.48, kW: 155, motor: 'classic', tauAuf: 0.090,
      gaenge: [48, 80, 114, 148, 178], sUp: 0.180, sDown: 0.195,
      kV: 62e3, kH: 66e3, dV: 5600, dH: 6000, sV: 20e3, sH: 14e3,
      muV: 1.18, muH: 1.36, bremsG: 1.18, bremsV: 0.640, hatAbs: true, hatTc: false, lenk: 30, lenkTempo: 0.84, gQuer: 1.08, gQuerV: 1.5e-5,
    },
    highland90: {
      art: 'rally_asphalt', m: 1880, iz: 2860, ix: 860, iy: 2940, l: 2.360, vorn: 0.515, h: 0.72, spurV: 1.49, spurH: 1.49, rV: 0.400, rH: 0.400,
      antrieb: 'awd', splitV: 0.50, hubMax: 0.140, fzV: 4750, fzH: 4480, ca: 0.04, cwA: 1.58, kW: 138, motor: 'v8', tauAuf: 0.095,
      gaenge: [46, 76, 108, 140, 168], sUp: 0.195, sDown: 0.210,
      kV: 58e3, kH: 64e3, dV: 5400, dH: 5800, sV: 18e3, sH: 12e3,
      muV: 1.12, muH: 1.30, bremsG: 1.12, bremsV: 0.640, hatAbs: false, hatTc: false, lenk: 30, lenkTempo: 0.80, gQuer: 1.02, gQuerV: 1.2e-5,
    },
    g63ram: {
      art: 'rally_asphalt', m: 2485, iz: 4180, ix: 1220, iy: 4260, l: 2.890, vorn: 0.530, h: 0.74, spurV: 1.64, spurH: 1.64, rV: 0.402, rH: 0.402,
      antrieb: 'awd', splitV: 0.40, hubMax: 0.125, fzV: 6450, fzH: 5720, ca: 0.08, cwA: 1.72, kW: 430, motor: 'v8', tauAuf: 0.072,
      gaenge: [62, 96, 132, 168, 202, 232], sUp: 0.090, sDown: 0.105,
      kV: 94e3, kH: 102e3, dV: 8200, dH: 8800, sV: 32e3, sH: 22e3,
      muV: 1.34, muH: 1.52, bremsG: 1.48, bremsV: 0.655, hatAbs: true, hatTc: true, lenk: 28, lenkTempo: 0.84, gQuer: 1.18, gQuerV: 2.0e-5,
    },
    bajatrx: {
      art: 'rally_asphalt', m: 2880, iz: 5420, ix: 1380, iy: 5620, l: 3.685, vorn: 0.555, h: 0.76, spurV: 1.88, spurH: 1.88, rV: 0.445, rH: 0.445,
      antrieb: 'awd', splitV: 0.45, hubMax: 0.165, fzV: 7850, fzH: 6300, ca: 0.06, cwA: 1.85, kW: 523, motor: 'v8', tauAuf: 0.068,
      gaenge: [64, 98, 134, 170, 204, 235], sUp: 0.095, sDown: 0.110,
      kV: 88e3, kH: 94e3, dV: 8400, dH: 9000, sV: 28e3, sH: 20e3,
      muV: 1.28, muH: 1.46, bremsG: 1.36, bremsV: 0.650, hatAbs: true, hatTc: true, lenk: 28, lenkTempo: 0.80, gQuer: 1.14, gQuerV: 1.8e-5,
    },
    charger70: {
      art: 'klassik_strasse', m: 1680, iz: 3080, ix: 640, iy: 3150, l: 2.970, vorn: 0.545, h: 0.50, spurV: 1.52, spurH: 1.52, rV: 0.355, rH: 0.365,
      fzV: 4480, fzH: 3750, ca: 0.14, cwA: 1.08, kW: 485, motor: 'v8', tauAuf: 0.062,
      gaenge: [88, 140, 194, 252], sUp: 0.165, sDown: 0.185,
      kV: 84e3, kH: 92e3, dV: 5800, dH: 6400, sV: 30e3, sH: 16e3,
      muV: 1.32, muH: 1.54, bremsG: 1.34, bremsV: 0.640, hatAbs: false, hatTc: false, lenk: 26, lenkTempo: 0.88, gQuer: 1.22, gQuerV: 2.0e-5,
    },
    // v2.1.69: 5 Costa-Corsa-Scheunenfund-Klassiker (LibreCorsa-Profile)
    boxer950: {
      art: 'klassik_strasse', m: 1450, iz: 2240, ix: 510, iy: 2320, l: 2.272, vorn: 0.420, h: 0.45, spurV: 1.504, spurH: 1.549, rV: 0.318, rH: 0.324,
      antrieb: 'awd', splitV: 0.40, fzV: 2980, fzH: 4120, ca: 0.24, cwA: 0.61, kW: 331, motor: 'turbo', tauAuf: 0.072,
      gaenge: [74, 122, 174, 224, 274, 315], sUp: 0.145, sDown: 0.165,
      kV: 105e3, kH: 122e3, dV: 6800, dH: 7600, sV: 38e3, sH: 26e3,
      muV: 1.44, muH: 1.62, bremsG: 1.52, bremsV: 0.615, hatAbs: true, hatTc: false, lenk: 28, lenkTempo: 0.94, gQuer: 1.34, gQuerV: 3.0e-5,
    },
    mercora300: {
      art: 'klassik_strasse', m: 1295, iz: 2180, ix: 490, iy: 2240, l: 2.400, vorn: 0.510, h: 0.47, spurV: 1.398, spurH: 1.448, rV: 0.326, rH: 0.326,
      fzV: 3240, fzH: 3110, ca: 0.06, cwA: 0.72, kW: 160, motor: 'classic', tauAuf: 0.088,
      gaenge: [68, 118, 176, 235], sUp: 0.195, sDown: 0.215,
      kV: 64e3, kH: 70e3, dV: 4600, dH: 5000, sV: 22e3, sH: 14e3,
      muV: 1.18, muH: 1.34, bremsG: 1.16, bremsV: 0.620, hatAbs: false, hatTc: false, lenk: 29, lenkTempo: 0.92, gQuer: 1.08, gQuerV: 1.2e-5,
    },
    kurogane280: {
      art: 'klassik_strasse', m: 1225, iz: 1980, ix: 460, iy: 2040, l: 2.305, vorn: 0.515, h: 0.45, spurV: 1.355, spurH: 1.345, rV: 0.312, rH: 0.312,
      fzV: 3090, fzH: 2910, ca: 0.10, cwA: 0.76, kW: 125, motor: 'classic', tauAuf: 0.082,
      gaenge: [58, 98, 144, 186, 212], sUp: 0.175, sDown: 0.195,
      kV: 72e3, kH: 78e3, dV: 5000, dH: 5400, sV: 26e3, sH: 16e3,
      muV: 1.26, muH: 1.42, bremsG: 1.24, bremsV: 0.630, hatAbs: false, hatTc: false, lenk: 29, lenkTempo: 0.96, gQuer: 1.14, gQuerV: 1.6e-5,
    },
    archer64: {
      art: 'klassik_strasse', m: 1465, iz: 2490, ix: 540, iy: 2560, l: 2.490, vorn: 0.510, h: 0.48, spurV: 1.372, spurH: 1.359, rV: 0.335, rH: 0.335,
      fzV: 3660, fzH: 3520, ca: 0.08, cwA: 0.78, kW: 210, motor: 'classic', tauAuf: 0.084,
      gaenge: [68, 116, 168, 216, 238], sUp: 0.185, sDown: 0.205,
      kV: 70e3, kH: 76e3, dV: 5100, dH: 5500, sV: 24e3, sH: 15e3,
      muV: 1.22, muH: 1.38, bremsG: 1.22, bremsV: 0.625, hatAbs: false, hatTc: false, lenk: 28, lenkTempo: 0.90, gQuer: 1.12, gQuerV: 1.5e-5,
    },
    torero85: {
      art: 'klassik_strasse', m: 1490, iz: 2440, ix: 480, iy: 2520, l: 2.500, vorn: 0.420, h: 0.40, spurV: 1.492, spurH: 1.606, rV: 0.316, rH: 0.332,
      fzV: 3060, fzH: 4240, ca: 0.28, cwA: 0.76, kW: 335, motor: 'v12', tauAuf: 0.068,
      gaenge: [92, 146, 200, 250, 295], sUp: 0.160, sDown: 0.180,
      kV: 112e3, kH: 132e3, dV: 7000, dH: 8000, sV: 40e3, sH: 28e3,
      muV: 1.40, muH: 1.62, bremsG: 1.42, bremsV: 0.605, hatAbs: false, hatTc: false, lenk: 26, lenkTempo: 0.92, gQuer: 1.32, gQuerV: 2.8e-5,
    },
  };
  function vfLpArt(id) { return VF_LP_AUTOS[id] ? VF_LP_AUTOS[id].art : 'grund'; }
  // v2.1.51: Echte Fahrzeugmasse (kg) und Giertraegheit Iz (kg*m^2) fuer ACC-Kollisionsphysik.
  function vfLpMasseUndIz(id, d) {
    const K = id ? VF_LP_AUTOS[id] : null;
    const A = K && K.art ? VF_LP_ART[K.art] : null;
    const m = (K && K.m > 0) ? K.m : (A && A.m > 0) ? A.m : (d && d.masse > 0) ? d.masse : VF_LP_GRUND.m;
    const L = (d && d.laenge > 0) ? d.laenge : ((K && K.l > 0) ? K.l * 1.66 : 4.50);
    const B = (d && d.breite > 0) ? d.breite : 1.98;
    const iz = (K && K.iz > 0) ? K.iz : (A && A.iz > 0) ? A.iz : (m * (L * L + B * B) / 12 * 0.85);
    return { m, iz, L, B };
  }
  // v2.1.24: Serienmaessige Fahrhilfen je Fahrzeug (ABS / TC). Unbekannte / Standard-GT3 haben beides.
  function vfLpAutoHilfen(id) {
    if (id && typeof VF_MOTO_DATEN !== 'undefined' && VF_MOTO_DATEN[id]) {
      return { abs: !!VF_MOTO_DATEN[id].hatAbs, tc: !!VF_MOTO_DATEN[id].hatTc };
    }
    const K = id ? VF_LP_AUTOS[id] : null;
    const A = K && K.art ? VF_LP_ART[K.art] : null;
    const hatAbs = K && K.hatAbs !== undefined ? !!K.hatAbs : (A && A.hatAbs !== undefined ? !!A.hatAbs : !!VF_LP_GRUND.hatAbs);
    const hatTc = K && K.hatTc !== undefined ? !!K.hatTc : (A && A.hatTc !== undefined ? !!A.hatTc : !!VF_LP_GRUND.hatTc);
    return { abs: hatAbs, tc: hatTc };
  }
  function vfLcEffektivStufen(id) {
    const S = typeof vfLcStufen === 'function' ? vfLcStufen() : { tc: 5, abs: 5 };
    const SH = typeof vfLcHilfeStufen === 'function' ? vfLcHilfeStufen() : S;
    const alle = typeof vfLcHilfenModus === 'function' ? vfLcHilfenModus() === 'alle' : true;
    const H = vfLpAutoHilfen(id);
    const hatTc = alle || H.tc;
    const hatAbs = alle || H.abs;
    const tcVal = H.tc ? S.tc : (alle ? SH.tc : 0);
    const absVal = H.abs ? S.abs : (alle ? SH.abs : 0);
    return { tc: tcVal, abs: absVal, hatTc, hatAbs, werkTc: H.tc, werkAbs: H.abs, hilfeTc: !H.tc && hatTc, hilfeAbs: !H.abs && hatAbs };
  }

  // Aus den Zahlen oben ein rechenfertiger Wagen (Achsabstaende, Uebersetzungen, Drehmomenttabelle). ab: Verschiebung des
  // Schwerpunkts (Anteil des Radstands), wenn das gewaehlte Modell keine eigene Bauart hat (wie bisher, vfHandlingProfil).
  const VF_LP_NMAX = 9000, VF_LP_NLEER = 1500, VF_LP_RAD = Math.PI / 30;
  function vfLpWagen(id, ab) {
    const K = VF_LP_AUTOS[id] || null, W = Object.assign({ id: K ? id : '', art: 'grund' }, VF_LP_GRUND, K ? VF_LP_ART[K.art] : null, K);
    if (!K && ab) W.vorn = Math.max(0.42, Math.min(0.53, W.vorn - ab));
    W.a = W.l * (1 - W.vorn); W.b = W.l * W.vorn;
    W.caV = W.ca * (W.vorn - W.caH0); W.caH = W.ca - W.caV;
    // je Rad: Ort, Radius, Traegheit, Fahrwerk, Reifen
    const paar = (v, h) => new Float64Array([v, v, h, h]);
    W.x = paar(W.a, -W.b); W.y = new Float64Array([-W.spurV / 2, W.spurV / 2, -W.spurH / 2, W.spurH / 2]);
    W.R = paar(W.rV, W.rH); W.J = paar(W.jV, W.jH); W.mu = paar(W.muV, W.muH); W.muL = paar(W.muLV, W.muLH);
    W.fzN = paar(W.fzV, W.fzH); W.al = paar(Math.tan(W.alV * Math.PI / 180), Math.tan(W.alH * Math.PI / 180)); W.ka = paar(W.kaV, W.kaH);
    W.einl = paar(W.einlV, W.einlH);
    // Uebersetzung je Gang: beim Begrenzer (9000 im normierten Drehzahlband der App) das Tempo aus W.gaenge
    const we = VF_LP_NMAX * VF_LP_RAD;
    W.rA = W.antrieb === 'fwd' ? W.rV : (W.antrieb === 'awd' ? (W.rV * (W.splitV || 0.4) + W.rH * (1 - (W.splitV || 0.4))) : W.rH);
    W.i = W.gaenge.map((kmh) => we * W.rA / (kmh / 3.6)); W.iR = -we * W.rA / (W.rueck / 3.6);
    // Drehmoment so, dass die groesste Leistung W.kW ergibt
    const T = VF_LP_MOTOR[W.motor] || VF_LP_MOTOR.grund; let pm = 0;
    W.tab = new Float64Array(66);
    for (let k = 0; k < 66; k++) { const f = Math.min(1, k / 64) * 8, j = Math.min(7, Math.floor(f)), s = f - j; W.tab[k] = T[j] + (T[j + 1] - T[j]) * (s * s * (3 - 2 * s)); }
    for (let k = 0; k <= 64; k++) pm = Math.max(pm, W.tab[k] * (VF_LP_NLEER + (VF_LP_NMAX - VF_LP_NLEER) * k / 64) * VF_LP_RAD);
    W.mMax = W.kW * 1000 / pm;
    for (let k = 0; k < 66; k++) W.tab[k] *= W.mMax;
    W.bremsM = W.m * 9.81 * W.bremsG;   // N an der Aufstandsflaeche bei vollem Pedal
    // Quer-g am Rand der Haftung (nur fuer den Lenkbereich, vfLpLenkung)
    if (W.gQuer === undefined) W.gQuer = 1.60;
    if (W.gQuerV === undefined) W.gQuerV = 1.6e-4;
    return W;
  }
  // Fahrprofil der Fahrt (vfHandlingProfil): gefahren wird mit P.wagen, die alten Felder (a, b, lenkGrad, C, BV ...) bleiben fuer
  // Anzeige, Rumpeln, NPCs und Selbsttests. autoId: das gewaehlte Auto. Ohne eigene Bauart wandert nur der Schwerpunkt etwas mit.
  function vfLpProfil(P, autoId) {
    const L = (P.a || 0) + (P.b || 0), G = Math.PI / 180;
    let ab = 0;
    if (P !== VF_GT3 && !VF_LP_AUTOS[autoId] && L > 1.5 && P.a > 0.4 && P.b > 0.4) ab = 0.45 * Math.max(-0.08, Math.min(0.08, P.a / L - VF_GT3.a / (VF_GT3.a + VF_GT3.b)));
    const W = vfLpWagen(autoId, ab);
    return Object.assign({}, VF_GT3, { zweispur: true, m: W.m, Iz: W.iz, a: W.a, b: W.b, h: W.h, spur: W.spurV, lenkGrad: W.lenk, muV: W.muV, muH: W.muH, bremsVorn: W.bremsV,
      C: VF_LP_C, CH: VF_LP_C, BV: VF_LP_B / (W.alV * G), BH: VF_LP_B / (W.alH * G), kV: 0.6 * W.caV, kH: 0.6 * W.caH, wagen: W });
  }
  function vfLpMoment(W, n) { const f = Math.max(0, Math.min(64, (n - VF_LP_NLEER) / (VF_LP_NMAX - VF_LP_NLEER) * 64)), j = f | 0; return W.tab[j] + (W.tab[j + 1] - W.tab[j]) * (f - j); }

  // ---- Zustand ---------------------------------------------------------------------------------------------------------
  function vfLpNeu(W) {
    const F = (x) => { const a = new Float64Array(4); if (x) a.fill(x); return a; };
    return { W, vx: 0, vy: 0, r: 0, ax: 0, ay: 0, fxS: 0, fyV: 0, fyH: 0,
      w: F(), sx: F(), sy: F(), fx: F(), fy: F(), fz: F(), zs: F(), zsV: F(), hub: F(), hubV: F(), mu: F(1), zieh: F(), rho: F(), rhoX: F(), rhoY: F(), vg: F(), mz: F(),
      T: F(80), Tk: F(80), ver: F(),
      z: 0, vz: 0, ni: 0, vni: 0, wa: 0, vwa: 0,
      delta: 0, nachl: 0, mLenk: 0, tasten: 0,
      gang: 0, n: VF_LP_NLEER, kup: 0, last: 0, begr: 0, sPh: 0, sT: 0, sR: 0, sSeit: 9, nachS: 1, wunsch: 0, wunschT: 0,
      absP: F(1), absAn: F(), absZeit: 0, tcI: 0, tcC: 0, tcAn: 0, gas: 0, bremse: 0,
      kmhAus: NaN, vyAus: 0, rAus: 0, gangAus: -9, gangNeu: false, gasKappe: 1, bremsMin: 0, merk: {}, E: vfLpEingabeNeu(),
      takt: 0, idx: -1, ortNeu: true, gelNeu: true, quer: 0, laengs: 0, nx: 0, ny: 0, hwR: 1e9, hwL: 1e9, kerbR: 0, kerbL: 0, kerbHR: 0.048, kerbHL: 0.048, kerbH: F(),
      p: 0, q: 0, dp: 0, ratt: 0, kerbAn: 0, belag: [9, 9, 9, 9],
      rad: [0, 1, 2, 3].map(() => vfLcRad(80)) };
  }
  // Alles auf Stand (Startplatz, Zuruecksetzen, Startsperre).
  function vfLpStand(z) {
    z.vx = z.vy = z.r = z.ax = z.ay = z.fxS = z.fyV = z.fyH = 0;
    for (const a of [z.w, z.sx, z.sy, z.fx, z.fy, z.hubV, z.absAn]) a.fill(0);
    z.absP.fill(1); z.n = VF_LP_NLEER; z.kup = 0; z.tcI = z.tcC = 0; z.sPh = 0; z.nachS = 1;
    z.ni = z.vni = z.wa = z.vwa = z.vz = 0; z.mLenk = 0; z.nachl = 0; z.delta = 0; z.ortNeu = z.gelNeu = true;   // der Wagen kann woanders stehen
  }

  // ---- ABS und TC: Zielschlupf je Stufe (Anteil am Schlupf der groessten Kraft) ----------------------------------------
  // Hohe Stufe = frueher Eingriff: viel Lenkung beim Bremsen und ein ruhiges Heck, aber laengerer Weg und weniger Vortrieb.
  // Niedrige Stufe = spaeter Eingriff: das Rad darf ueber die Spitze der Kurve. 0 = aus, dann blockieren die Raeder wirklich.
  const VF_LP_ABS = [0, 1.62, 1.44, 1.28, 1.14, 1.01, 0.90, 0.80, 0.70, 0.61, 0.53];
  const VF_LP_TC = [0, 1.70, 1.46, 1.26, 1.09, 0.95, 0.84, 0.74, 0.65, 0.56, 0.48];

  // ---- EIN TEILSCHRITT (2 ms) --------------------------------------------------------------------------------------------
  // E: gas, bremse (0..1), tc, abs (Stufe), masse (Faktor), grip, luftV (Rest des Abtriebs vorn hinter einem Auto), sog
  // (0..1 Windschatten), cw, bremsV (Anteil vorn), bremsK (Bremskraftfaktor), leistung, schwere (m/s^2), gx, gy (Hangabtrieb),
  // auto (Automatik), leer (kein Gang), rueck (Rueckwaertsgang), warm (Reifentemperatur rechnen), nass, halten (Pruefstand:
  // vx bleibt vorgegeben), dreck (Schmutzluft fuer den Selbsttest).
  function vfLpSchritt(z, E, dt) {
    const W = z.W, w = z.w, sx = z.sx, sy = z.sy, fx = z.fx, fy = z.fy, fz = z.fz, hub = z.hub, hubV = z.hubV, zs = z.zs;
    const G = 9.81, m = W.m * E.masse, mA = m - 4 * W.mRad, L = W.l;
    let vx = z.vx, vy = z.vy, r = z.r;
    const vq = vx * vx + vy * vy, v = Math.sqrt(vq);
    // ---- 1. Luft: Abtrieb haengt am Bodenabstand, schraeg angestroemt bricht er ein --------------------------------------
    const q = 0.6 * Math.min(vq, 8200), quer = vq > 4 ? vy * vy / vq : 0, gerade = Math.max(0, 1 - 2.6 * quer);
    const tiefV = z.ni * W.a - z.z, tiefH = -z.ni * W.b - z.z;
    const faV = q * W.caV * gerade * E.luftV * (1 + Math.max(-0.10, Math.min(0.16, tiefV * W.nickV)));
    const faH = q * W.caH * gerade * E.luftH * (1 + Math.max(-0.08, Math.min(0.08, tiefH * W.nickH)));
    const fw = q * W.cwA * E.cw * (1 - 0.30 * E.sog) * (1 + 1.4 * quer);
    // ---- 2. Aufbau, Raeder senkrecht: daraus die vier Radlasten ----------------------------------------------------------
    const dG = E.schwere - G, fxS = z.fxS;
    let sumF = 0, mNi = -fxS * W.h * (1 - W.anti) + faV * W.a - faH * W.b, mWa = 0, ratt = 0;
    const nickR = W.anti * fxS * W.h / (2 * L);
    for (let a = 0; a < 2; a++) {
      const l = a * 2, e = l + 1, xA = a ? -W.b : W.a, t2 = (a ? W.spurH : W.spurV) * 0.5, kF = a ? W.kH : W.kV, dF = a ? W.dH : W.dV;
      const fyA = a ? z.fyH : z.fyV, rz = a ? W.rzH : W.rzV;
      const f0 = m * G * (a ? 1 - W.vorn : W.vorn) * 0.5, feder0 = f0 - W.mRad * G;
      const zA = z.z - z.ni * xA, vA = z.vz - z.vni * xA;
      const dl = hub[l] - (zA + z.wa * t2), dr = hub[e] - (zA - z.wa * t2), ul = hubV[l] - (vA + z.vwa * t2), ur = hubV[e] - (vA - z.vwa * t2);
      const st = (a ? W.sH : W.sV) * (dl - dr), hubMax = W.hubMax || 0.045;
      let fl = kF * dl + dF * ul * (ul > 0 ? W.druck : W.zug) + st, fr = kF * dr + dF * ur * (ur > 0 ? W.druck : W.zug) - st;
      if (dl > hubMax) fl += (dl - hubMax) * 9e5; if (dr > hubMax) fr += (dr - hubMax) * 9e5;   // Anschlag
      if (fl < -feder0) fl = -feder0; if (fr < -feder0) fr = -feder0;                        // Feder zieht nicht
      let nl = f0 + W.kR * (zs[l] - hub[l]) + W.dR * (z.zsV[l] - hubV[l]), nr = f0 + W.kR * (zs[e] - hub[e]) + W.dR * (z.zsV[e] - hubV[e]);
      if (nl < 0) nl = 0; if (nr < 0) nr = 0;
      const geo = fyA * rz / (2 * t2), nk = a ? -nickR : nickR;   // Teil der Verlagerung, der ueber die Lenker direkt ans Rad geht
      const al = (nl - f0 - fl - geo + nk) / W.mRad - dG, ar = (nr - f0 - fr + geo + nk) / W.mRad - dG;
      hubV[l] += al * dt; hubV[e] += ar * dt;
      hub[l] += hubV[l] * dt; hub[e] += hubV[e] * dt;
      ratt += Math.abs(ul) + Math.abs(ur);
      fz[l] = nl; fz[e] = nr;
      sumF += fl + fr; mNi -= (fl + fr) * xA; mWa += (fl - fr) * t2 - fyA * (W.h - rz);
    }
    z.vz += ((sumF - faV - faH) / mA - dG) * dt; z.vni += mNi / W.iy * dt; z.vwa += mWa / W.ix * dt;
    z.z += z.vz * dt; z.ni += z.vni * dt; z.wa += z.vwa * dt;
    z.ratt += (ratt * 0.25 - z.ratt) * Math.min(1, dt * 18);
    // ---- 3. Lenkung: das Rueckstellmoment biegt die Spurstangen und Buchsen (die Vorderachse gibt etwas nach) -----------
    const de = z.delta - z.mLenk * W.lenkWeich, cd = Math.cos(de), sd = Math.sin(de);
    // ---- 4. Motor, Kupplung, Getriebe ------------------------------------------------------------------------------------
    const lauf = E.leer ? 0 : 1, i = E.rueck ? W.iR : W.i[z.gang];
    const istFwd = W.antrieb === 'fwd', istAwd = W.antrieb === 'awd', sv = istAwd ? (W.splitV || 0.40) : (istFwd ? 1 : 0), sh = 1 - sv;
    const wAntr = istFwd ? (w[0] + w[1]) * 0.5 : (istAwd ? sv * (w[0] + w[1]) * 0.5 + sh * (w[2] + w[3]) * 0.5 : (w[2] + w[3]) * 0.5);
    const nRad = i * wAntr / VF_LP_RAD;                                     // Drehzahl, die die Antriebsraeder verlangen
    z.sSeit += dt;
    const gas = E.gas;
    // v2.1.24: Mechanische Autos ohne TC bekommen eine etwas sanftere Gas-Aufbaurampe (gutmuetige Dosierbarkeit an Pad/Tastatur).
    const tauGasAuf = E.tc === 0 && !W.hatTc ? Math.max(W.tauAuf, 0.095) : W.tauAuf;
    z.last += (gas - z.last) * Math.min(1, dt / (gas > z.last ? tauGasAuf : 0.030));
    if (z.n > VF_LP_NMAX) z.begr = 1; else if (z.n < VF_LP_NMAX - 130) z.begr = 0;
    const schl = W.schlepp * (0.35 + 0.65 * z.n / VF_LP_NMAX) * Math.max(0, Math.min(1, (z.n - VF_LP_NLEER) / 900));
    let voll = vfLpMoment(W, z.n) * E.leistung * (z.begr ? 0 : 1) * z.nachS;
    // Traktionskontrolle: Zuendung nimmt Moment weg, bis der Schlupf der Antriebsraeder am Ziel liegt.
    // v2.1.72: Praediktiver Haftkreis-Drehmoment-Deckel verhindert schlagartiges Durchdrehen bei Leistungsmonstern (z. B. 720-kW-F1 mit Fahrhilfe-TC).
    const vR = Math.max(3.0, Math.abs(vx)), rl = W.rA || W.R[2];
    if (E.tc > 0 && !E.leer) {
      let s = 0, ry = 0, kaRef = W.kaH;
      if (!E.rueck) {
        if (istFwd) {
          const s0 = (w[0] * W.R[0] - (vx - r * W.y[0])) / vR, s1 = (w[1] * W.R[1] - (vx - r * W.y[1])) / vR;
          s = Math.max((s0 + s1) * 0.5, 0.58 * Math.max(s0, s1));
          ry = Math.min(1.25, (z.rhoY[0] * fz[0] + z.rhoY[1] * fz[1]) / Math.max(200, fz[0] + fz[1]));
          kaRef = W.kaV;
        } else if (istAwd) {
          const s0 = (w[0] * W.R[0] - (vx - r * W.y[0])) / vR, s1 = (w[1] * W.R[1] - (vx - r * W.y[1])) / vR;
          const s2 = (w[2] * W.R[2] - (vx - r * W.y[2])) / vR, s3 = (w[3] * W.R[3] - (vx - r * W.y[3])) / vR;
          s = Math.max((s0 + s1 + s2 + s3) * 0.25, 0.52 * Math.max(s0, s1, s2, s3));
          ry = Math.min(1.25, (z.rhoY[0] * fz[0] + z.rhoY[1] * fz[1] + z.rhoY[2] * fz[2] + z.rhoY[3] * fz[3]) / Math.max(200, fz[0] + fz[1] + fz[2] + fz[3]));
        } else {
          const s2 = (w[2] * rl - (vx - r * W.y[2])) / vR, s3 = (w[3] * rl - (vx - r * W.y[3])) / vR;
          s = Math.max((s2 + s3) * 0.5, 0.58 * Math.max(s2, s3));
          ry = Math.min(1.25, (z.rhoY[2] * fz[2] + z.rhoY[3] * fz[3]) / Math.max(200, fz[2] + fz[3]));
        }
      }
      const ziel = kaRef * VF_LP_TC[E.tc] * Math.sqrt(Math.max(0.05, 1 - Math.min(1.4, 0.40 + 0.17 * E.tc) * ry * ry));
      const e = s / ziel - 1;
      z.tcI = Math.max(0, Math.min(0.92, z.tcI + (e > 0 ? Math.min(e, 1.5) * 7.5 : Math.max(e, -1) * 3.2) * dt));
      let cut = gas > 0.02 ? Math.max(0, Math.min(0.97, z.tcI + Math.max(0, e + 0.12) * 0.92)) : 0;
      if (gas > 0.02 && !E.rueck) {
        const fzAntr = istFwd ? (fz[0] + fz[1]) : (istAwd ? (fz[0] + fz[1] + fz[2] + fz[3]) : (fz[2] + fz[3]));
        const muAntr = istFwd ? W.muLV : W.muLH;
        const latRest = Math.sqrt(Math.max(0.07, 1 - Math.min(0.93, (0.50 + 0.044 * E.tc) * ry * ry)));
        const fxCap = Math.max(600, fzAntr * muAntr * E.grip * latRest * (1.28 - 0.042 * E.tc));
        const mCap = fxCap * rl / Math.max(0.5, Math.abs(i) * W.wirk);
        const mSoll = voll * z.last;
        if (mSoll > mCap) {
          const ffCut = Math.max(0, Math.min(0.92, 1 - mCap / Math.max(1, mSoll)));
          cut = Math.max(cut, ffCut * (!W.hatTc ? 0.90 : 0.78));
        }
      }
      z.tcC += (cut - z.tcC) * Math.min(1, dt / (!W.hatTc ? 0.008 : 0.014));
    } else { z.tcI = 0; z.tcC = 0; }
    let mot = voll * z.last * (1 - z.tcC) - schl * (1 - z.last * (1 - z.tcC));   // Moment an der Kurbelwelle
    if (z.n < VF_LP_NLEER + 200) mot += (VF_LP_NLEER + 200 - z.n) * 0.35;           // Leerlaufregler
    let mAchse = 0, eMot = 0;                                                       // Moment an der Achse, Schwungmasse an der Achse
    if (E.leer) { z.kup = 0; z.n += mot / W.jMot / VF_LP_RAD * dt; }
    else if (z.sPh === 1) {
      // Schalten, Teil 1: Zuendunterbrechung (hoch) bzw. Zwischengas (runter), die Klauen sind offen.
      z.kup = 0; z.sT -= dt;
      const nZ = nRad;
      let mb = -schl * 1.6;
      if (z.sR < 0) mb = Math.max(-schl, Math.min(voll * 0.95, (nZ * 1.01 - z.n) * 0.9));
      z.n += mb / W.jMot / VF_LP_RAD * dt;
      if (z.sT <= 0 && (z.sR > 0 || Math.abs(z.n - nZ) < 260 || z.sT < -0.07)) z.sPh = 2;
    } else if (z.kup === 1) {
      if (nRad < VF_LP_NLEER + 250) z.kup = 0;
      else { eMot = W.jMot * i * i / (4 * dt); mAchse = mot * i * W.wirk; }
    }
    if (!E.leer && z.kup === 0 && z.sPh !== 1) {
      // Kupplung schleift: Anfahren, oder die Drehzahlen gleichen sich nach dem Schalten an.
      const dn = z.n - nRad;
      let mk;
      if (z.sPh === 2) { mk = Math.sign(dn) * W.mMax * (z.sR > 0 ? 0.62 : 0.5); if (z.sR > 0) mot = Math.min(mot, 0); }
      else {
        // v2.1.39: Natuerliches Anfahren statt hochdrehendem CVT-Plateau (vorher 3300+3300*last = 6600/min ueber ~70 km/h):
        // Kupplung greift progressiv ab ~2050-2300/min (Strasse ~2900/min, Rennwagen ~3550/min) sauber zu, sodass die Drehzahl
        // hoerbar mit dem Tempo hochzieht.
        const stra = W.art === 'klassik_strasse' || W.art === 'bus' || W.kW < 220;
        const nS = (stra ? 2050 : 2300) + (stra ? 850 : 1250) * z.last;
        const zu = Math.max(0, Math.min(1, (z.n - 1750) / (nS - 1750)));
        mk = Math.sign(dn) * W.mMax * 1.65 * zu * Math.sqrt(zu) * (gas > 0.02 || nRad > 1950 ? 1 : 0) * (1 - 0.85 * z.tcC);
      }
      const vor = dn;
      z.n += (mot - mk) / W.jMot / VF_LP_RAD * dt;
      mAchse = mk * i * W.wirk;
      const nach = z.n - nRad;
      if (vor * nach <= 0 && nRad > VF_LP_NLEER + 300) { z.kup = 1; if (z.sPh === 2) { z.sPh = 0; z.nachS = 0.25; } }
      else if (z.sPh === 2 && nRad < VF_LP_NLEER + 300) z.sPh = 0;
    }
    if (z.nachS < 1) z.nachS = Math.min(1, z.nachS + dt / 0.030);
    // ---- 5. Bremse: Druck je Rad, das ABS senkt ihn nach dem Schlupf; ohne ABS progressive Druckpunkt-Kennlinie (v2.1.24 / v2.1.72) -
    const pedRoh = E.bremse, bGes = W.bremsM * E.bremsK, regelt = E.abs > 0 && vx > 2.4;
    // Ohne ABS: fuehlbares Druckpunkt-Plateau bei 70-82 % Pedalweg; bei High-Downforce-Formelautos skaliert Brake-by-Wire sanft mit dem Abtrieb.
    const aeroBbw = (E.abs === 0 && (W.art === 'formel' || W.ca >= 2.8) && pedRoh <= 0.85)
      ? (0.58 + 0.42 * Math.min(1, (fz[0] + fz[1] + fz[2] + fz[3]) / Math.max(1, m * G * 2.15)))
      : 1;
    const ped = (E.abs === 0 && pedRoh > 0.002)
      ? (pedRoh <= 0.70 ? pedRoh * 0.88 : (pedRoh <= 0.82 ? 0.616 + (pedRoh - 0.70) * 0.80 : 0.712 + (pedRoh - 0.82) * 1.60)) * aeroBbw
      : pedRoh;
    // Ohne ABS in der Kurve ganz leicht nach vorn stabilisiert (+2,4 %), damit starkes Anbremsen eher schiebt als unkontrolliert auskeilt
    const bremsVEff = (E.abs === 0 && pedRoh > 0.25)
      ? Math.min(0.76, E.bremsV + 0.024 * Math.min(1, Math.abs(z.delta) / 0.14))
      : E.bremsV;
    let mB0 = 0, mB1 = 0, mB2 = 0, mB3 = 0, absHit = 0;
    if (ped > 0.002 || z.absP[0] < 1 || z.absP[1] < 1 || z.absP[2] < 1) {
      const bVRad = Math.max(1, bGes * bremsVEff * 0.5), bHRad = Math.max(1, bGes * (1 - bremsVEff) * 0.5);
      for (let k = 0; k < 3; k++) {
        let p = z.absP[k];
        if (regelt && ped > 0.03) {
          const j = k, vk = Math.max(1.5, vx - r * W.y[j]);
          let s = (vk - w[j] * W.R[j]) / vk, ry = z.rhoY[j];
          if (k === 2) { const v3 = Math.max(1.5, vx - r * W.y[3]), s3 = (v3 - w[3] * W.R[3]) / v3; if (s3 > s) s = s3; ry = Math.max(ry, z.rhoY[3]); }   // hinten: das schlechtere Rad bestimmt beide
          // v2.1.72: Dynamische Radlast-/Abtriebs-Druckdecke fuer ABS/Fahrhilfe-ABS -> Carbonbremsen (F1) blockieren bei wenig Abtrieb nicht schlagartig!
          const fzK = k === 2 ? Math.min(fz[2], fz[3]) : fz[j];
          const muK = (k === 2 ? W.muLH : W.muLV) * E.grip * Math.sqrt(Math.max(0.24, 1 - 0.55 * Math.min(1.1, ry * ry)));
          const pMaxK = Math.max(0.14, Math.min(1, (fzK * muK * (1.06 + (10 - E.abs) * 0.024)) / (k === 2 ? bHRad : bVRad)));
          if (p > pMaxK && ped > pMaxK * 0.96) { p = pMaxK; z.absAn[k] = Math.max(z.absAn[k], 0.55); }
          const ziel = (k === 2 ? W.kaH * 0.88 : W.kaV) * VF_LP_ABS[E.abs] * Math.sqrt(Math.max(0.22, 1 - (0.20 + 0.045 * E.abs) * Math.min(1.2, ry * ry)));
          const x = s / ziel;
          if (x > 1.12) { p = Math.min(p, ped, pMaxK) - dt * (9 + 30 * Math.min(1.6, x - 1.12)); z.absAn[k] = 1; }
          else if (x < 0.90 || !(z.absAn[k] > 0.05)) p = Math.min(pMaxK, p + dt * (z.absAn[k] > 0.05 ? 3.5 : 8));
          p = Math.max(0.04, Math.min(1, p));
        } else p = Math.min(1, p + dt * 10);
        z.absP[k] = p;
        z.absAn[k] = Math.max(0, z.absAn[k] - dt / 0.22);
        if (z.absAn[k] > 0.05 && ped > p - 0.02) absHit = Math.max(absHit, k === 2 ? 0.6 * z.absAn[k] : z.absAn[k]);
      }
      const bv = bVRad * W.rV, bh = bHRad * W.rH;
      mB0 = Math.min(ped, z.absP[0]) * bv; mB1 = Math.min(ped, z.absP[1]) * bv; mB2 = mB3 = Math.min(ped, z.absP[2]) * bh;
    } else { z.absAn[0] = z.absAn[1] = z.absAn[2] = 0; }
    z.absZeit = absHit;
    // ---- 6. Reifen und Raddrehzahlen (halb-implizit: steif, darf im Stand nicht zittern) -----------------------------------
    const nassF = E.nass ? 1.15 : 1, ruhe = 0.10 / (1 + v * v * 0.25);
    let FX = 0, FY = 0, MZ = 0, FyV = 0, FyH = 0, nutzV = 0, nutzH = 0, mL = 0, block = 0;
    let a0 = 0, b0 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0, a3 = 0, b3 = 0;
    for (let k = 0; k < 4; k++) {
      const vorn = k < 2, R = W.R[k], xk = W.x[k], yk = W.y[k];
      const vxi = vx - r * yk, vyi = vy + r * xk;
      const Vx = vorn ? vxi * cd + vyi * sd : vxi, Vy = vorn ? vyi * cd - vxi * sd : vyi;
      const F = fz[k], u = F / W.fzN[k] - 1, ls = Math.max(0.55, 1 - W.last * u), ws = 1 + 0.10 * Math.max(-0.8, Math.min(1.5, u));
      const g = E.grip * z.mu[k] * vfLcTempGriff(0.55 * z.T[k] + 0.45 * z.Tk[k]) * (1 - z.ver[k]) * ls * (vorn ? E.dreck : 1) / (1 + W.gleitV * z.vg[k]);
      const Dx = W.muL[k] * g * F, Dy = W.mu[k] * g * F;
      const ap = W.al[k] * ws * nassF, kp = W.ka[k] * ws * nassF;
      // Bezugstempo: das groessere aus Fahrt und Umfang; Schlupf laeuft ueber die Einlauflaenge ein.
      const Vr = Math.max(Math.abs(Vx), Math.abs(w[k] * R), 0.35 * Math.abs(Vy)) + 0.02;
      const sY = (sy[k] + dt * Vy / W.einl[k]) / (1 + dt * Vr / W.einl[k]);
      sy[k] = Math.max(-3, Math.min(3, sY));
      const yE = sy[k] + ruhe * Vy;
      const rx0 = (sx[k] + ruhe * (w[k] * R - Vx)) / kp, ry0 = yE / ap, rho0 = Math.sqrt(rx0 * rx0 + ry0 * ry0) + 1e-6;
      const Gx = Dx * vfLpKurve(rho0, vorn ? W.abV : W.abH, vorn ? W.wV : W.wH) / rho0 / kp;                      // Sehnensteifigkeit
      const n1 = 1 / (1 + dt * Vr / W.einlL), A = (sx[k] - dt * Vx / W.einlL) * n1, B = dt * R / W.einlL * n1;
      // Radgleichung: J w' = J w + dt (Antrieb - R Fx - Bremse); Fx haengt am neuen w'.
      const Jd = W.J[k] / dt, K = R * Gx * (B + ruhe * R), c = R * Gx * (A - ruhe * Vx);
      const aR = Jd + K; let bR = Jd * w[k] - c;
      z.rho[k] = ap; z.rhoX[k] = kp;                                     // fuer den zweiten Durchgang gemerkt
      z.vg[k] = Vx; z.mz[k] = Vy;
      if (vorn && !istFwd && !istAwd) {
        const mb = (k === 0 ? mB0 : mB1) + W.roll * F * R;
        const s = w[k] > 1e-4 ? 1 : w[k] < -1e-4 ? -1 : 0;
        if (s) { let wn = (bR - s * mb) / aR; if (wn * s < 0) wn = 0; w[k] = wn; }
        else w[k] = Math.abs(bR) <= mb ? 0 : (bR - Math.sign(bR) * mb) / aR;
      } else if (!vorn && istFwd) {
        const mb = (k === 2 ? mB2 : mB3) + W.roll * F * R;
        const s = w[k] > 1e-4 ? 1 : w[k] < -1e-4 ? -1 : 0;
        if (s) { let wn = (bR - s * mb) / aR; if (wn * s < 0) wn = 0; w[k] = wn; }
        else w[k] = Math.abs(bR) <= mb ? 0 : (bR - Math.sign(bR) * mb) / aR;
      } else if (k === 0) { a0 = aR; b0 = bR; } else if (k === 1) { a1 = aR; b1 = bR; }
      else if (k === 2) { a2 = aR; b2 = bR; } else { a3 = aR; b3 = bR; }
      fx[k] = Dx; fy[k] = Dy;                                            // Haftung (zweiter Durchgang macht Kraefte daraus)
    }
    const loeseAchse = (kL, kR, aL, bL, aR_, bR_, mL_, mR_, mA, eA, spZ, spS, vor) => {
      const wA = w[kL], wB = w[kR], half = mA * 0.5;
      const mrL = mL_ + W.roll * fz[kL] * W.R[kL], mrR = mR_ + W.roll * fz[kR] * W.R[kR];
      let qL = bL + half + eA * (wA + wB), qR = bR_ + half + eA * (wA + wB);
      const sL = wA > 1e-4 ? 1 : wA < -1e-4 ? -1 : 0, sR = wB > 1e-4 ? 1 : wB < -1e-4 ? -1 : 0;
      qL = sL ? qL - sL * mrL : Math.abs(qL) <= mrL ? 0 : qL - Math.sign(qL) * mrL;
      qR = sR ? qR - sR * mrR : Math.abs(qR) <= mrR ? 0 : qR - Math.sign(qR) * mrR;
      const det = (aL + eA) * (aR_ + eA) - eA * eA;
      let wL = (qL * (aR_ + eA) - eA * qR) / det, wR = (qR * (aL + eA) - eA * qL) / det;
      const kapa = 0.5 * (vor + (mA * (E.rueck ? -1 : 1) > 0 ? spZ : spS) * Math.abs(mA) + (mA <= 0 ? 0.06 * (mL_ + mR_) : 0));
      const tE = (wL - wR) / (1 / aL + 1 / aR_), tS = Math.max(-kapa, Math.min(kapa, tE));
      wL -= tS / aL; wR += tS / aR_;
      if (sL && wL * sL < 0 && Math.abs(half) < mrL) wL = 0;
      if (sR && wR * sR < 0 && Math.abs(half) < mrR) wR = 0;
      w[kL] = wL; w[kR] = wR;
    };
    if (istFwd) {
      loeseAchse(0, 1, a0, b0, a1, b1, mB0, mB1, mAchse, eMot, W.sperrZug, W.sperrSchub, W.vorspann);
      if (z.kup === 1 && !E.leer) z.n = Math.max(VF_LP_NLEER * 0.6, i * (w[0] + w[1]) * 0.5 / VF_LP_RAD);
    } else if (istAwd) {
      loeseAchse(0, 1, a0, b0, a1, b1, mB0, mB1, mAchse * sv, eMot * sv, W.sperrZug * 0.72, W.sperrSchub * 0.65, W.vorspann * 0.65);
      loeseAchse(2, 3, a2, b2, a3, b3, mB2, mB3, mAchse * sh, eMot * sh, W.sperrZug, W.sperrSchub, W.vorspann);
      if (z.kup === 1 && !E.leer) z.n = Math.max(VF_LP_NLEER * 0.6, i * (sv * (w[0] + w[1]) * 0.5 + sh * (w[2] + w[3]) * 0.5) / VF_LP_RAD);
    } else {
      loeseAchse(2, 3, a2, b2, a3, b3, mB2, mB3, mAchse, eMot, W.sperrZug, W.sperrSchub, W.vorspann);
      if (z.kup === 1 && !E.leer) z.n = Math.max(VF_LP_NLEER * 0.6, i * (w[2] + w[3]) * 0.5 / VF_LP_RAD);
    }
    for (let k = 0; k < 4; k++) {
      const vorn = k < 2, R = W.R[k], Vx = z.vg[k], Vy = z.mz[k], ap = z.rho[k], kp = z.rhoX[k], Dx = fx[k], Dy = fy[k], F = fz[k];
      const Vr = Math.max(Math.abs(Vx), Math.abs(w[k] * R), 0.35 * Math.abs(Vy)) + 0.02, vs = w[k] * R - Vx;
      sx[k] = Math.max(-1.6, Math.min(1.6, (sx[k] + dt * vs / W.einlL) / (1 + dt * Vr / W.einlL)));
      const rx = (sx[k] + ruhe * vs) / kp, ry = (sy[k] + ruhe * Vy) / ap, rho = Math.sqrt(rx * rx + ry * ry) + 1e-6, gk = vfLpKurve(rho, vorn ? W.abV : W.abH, vorn ? W.wV : W.wH) / rho;
      const Fx = Dx * gk * rx, Fy = -Dy * gk * ry;
      // Rueckstellmoment: der Reifennachlauf faellt mit dem Schlupf auf null, uebrig bleibt der Nachlauf der Achse.
      const trail = W.nachlauf * Math.max(-0.06, 1 - rho / 1.12), M = -Fy * trail;
      if (vorn) mL += Fy * (trail + W.nachlaufM);
      let bx = vorn ? Fx * cd - Fy * sd : Fx, by = vorn ? Fx * sd + Fy * cd : Fy;
      if (z.zieh[k] > 0) {   // weicher Boden: das Rad pfluegt, der Widerstand steht gegen seine Bewegung
        const px = vx - r * W.y[k], py = vy + r * W.x[k], pv = Math.sqrt(px * px + py * py), pk = z.zieh[k] * F / Math.max(1, pv);
        bx -= pk * px; by -= pk * py;
      }
      FX += bx; FY += by; MZ += W.x[k] * by - W.y[k] * bx + M;
      if (vorn) FyV += by; else FyH += by;
      z.rho[k] = rho; z.rhoX[k] = Math.abs(rx); z.rhoY[k] = Math.abs(ry); z.vg[k] = Math.sqrt(vs * vs + Vy * Vy) * Math.min(1, rho);
      fx[k] = Fx; fy[k] = Fy;
      const o = z.rad[k];
      o.fz = F; o.d = Dy; o.dx = Dx; o.fx = Fx; o.fy = Fy; o.al = Math.atan2(Vy, Math.max(0.5, Math.abs(Vx))); o.alL = Math.atan(sy[k]);
      o.kap = Math.min(1.5, Math.abs(sx[k])); o.nutz = rho; o.gleit = z.vg[k]; o.sq = Math.sqrt(sy[k] * sy[k] / 0.0092 + sx[k] * sx[k] / 0.0144); o.temp = 0.5 * (z.T[k] + z.Tk[k]);
      if (vorn) {
        if (F > 300 && rho > nutzV) nutzV = rho;
        if (vx > 3 && w[k] * R < 0.78 * vx) {
          const slipB = 1 - w[k] * R / vx;
          block = Math.max(block, slipB >= 0.55 ? slipB : (slipB - 0.22) * 0.75);
        }
      }
      else if (F > 300 && rho > nutzH) nutzH = rho;
      if (E.warm) vfLpWaerme(z, k, F, Math.abs(Fx * vs) + Math.abs(Fy * Vy), v, vorn ? (k === 0 ? mB0 : mB1) : mB2, E, dt);
    }
    // ---- 7. Wagen in der Ebene ---------------------------------------------------------------------------------------------
    // v2.1.72: Dezente ESC-Gierstabilisierung fuer Autos ohne Werks-TC (z. B. F1 / Klassiker), sobald Fahrhilfe-TC aktiv ist.
    if (E.tc > 0 && !W.hatTc && vx > 8 && !E.rueck) {
      const beta = Math.atan2(vy, vx);
      const rZiel = (vx / Math.max(1.5, W.l)) * Math.tan(de) / (1 + (vx * vx) / 900);
      const rErr = r - rZiel;
      const ueber = (beta * r < 0 ? Math.abs(beta) : 0) + Math.max(0, Math.abs(rErr) - 0.14) * 0.55;
      if (ueber > 0.055) {
        const escK = (E.tc / 10) * Math.min(1, (ueber - 0.055) * 4.2);
        MZ -= Math.sign(rErr || r) * Math.min(Math.abs(rErr) * W.iz * 6.5, m * G * W.l * 0.48) * escK;
      }
    }
    const fl = v > 0.05 ? fw / v : 0;
    const aX = (FX - fl * vx) / m, aY = (FY - fl * vy) / m;
    z.fxS = FX; z.fyV = FyV; z.fyH = FyH;
    const dvx = aX + r * vy + E.gx, dvy = aY - r * vx + E.gy;
    if (!E.halten) vx += dvx * dt;
    vy += dvy * dt; r += MZ / W.iz * dt;
    if (r > 6) r = 6; else if (r < -6) r = -6;
    z.vx = vx; z.vy = vy; z.r = r; z.ax = aX; z.ay = aY;
    z.mLenk += (mL - z.mLenk) * Math.min(1, dt / 0.012);
    z.nutzV = nutzV; z.nutzH = nutzH; z.blockV = block; z.mGas = mAchse;
    z.tcAn = E.tc > 0 && gas > 0.05 ? z.tcC : 0;
  }
  // Reifenwaerme: die Laufflaeche (T) folgt dem Gleiten in Sekunden, der Kern (Tk) in ein bis zwei Minuten (Walken, Bremse und
  // was von der Laufflaeche kommt). Kalt = wenig Griff, Fenster um 83 Grad; sauber gefahren bleibt er darin, wer viel
  // rutscht, landet bei 100 Grad und verliert Griff, bis es ihm die Laufflaeche und dann der Kern wieder zurueckgeben.
  function vfLpWaerme(z, k, F, pGleit, v, mBrems, E, dt) {
    const T = z.T[k], C = z.Tk[k], amb = E.nass ? 17 : 24, fahrt = 0.55 + 0.0100 * v;
    z.T[k] = Math.min(150, T + dt * (pGleit * 0.00022 - (T - C) * 0.42 - (T - amb) * 0.0040 * (E.nass ? 4 : 1)));
    z.Tk[k] = Math.max(amb, C + dt * ((T - C) * 0.034 + F * v * 3.1e-6 + mBrems * v * 0.5e-6 - (C - amb) * 0.0110 * fahrt * (E.nass ? 1.5 : 1)));
  }

  // ---- STRASSE, RANDSTEIN UND BODEN UNTER JEDEM RAD -----------------------------------------------------------------------
  // Die Fahrbahn ist nicht glatt: lange Wellen, kurze Wellen, feine Rauheit, alles eine feste Funktion des ORTES (dieselbe
  // Stelle ist jede Runde gleich uneben, im Stand bewegt sich nichts). Dazu der Randstein mit Rampe und Zaehnen und der
  // weiche Boden daneben. Einheit m im Massstab der Physik.
  const VF_LP_RAUSCH = (() => { const T = new Float32Array(4096); let s = 20261223; for (let i = 0; i < 4096; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; T[i] = (s >>> 8) / 8388607.5 - 1; } return T; })();
  function vfLpRausch(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, a = ix & 63, a1 = (a + 1) & 63, b = (iy & 63) << 6, b1 = ((iy + 1) & 63) << 6;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), T = VF_LP_RAUSCH, p = T[b + a] + (T[b + a1] - T[b + a]) * u, q = T[b1 + a] + (T[b1 + a1] - T[b1 + a]) * u;
    return p + (q - p) * v;
  }
  const VF_LP_BODEN = {
    // Fahrbahn: Wellenlaenge (m) und Hoehe (m); rau: Nordschleife
    w1: 23, h1: 0.0065, w2: 6.1, h2: 0.0022, w3: 1.25, h3: 0.0006, rau: 1.7,
    // Randstein: flache Rampe bis breitF, dahinter steigt er auf hoch2 (dort wird es unruhig); Zaehne alle zahnL
    breitF: 0.60, hoch1: 0.024, hoch2: 0.050, zahn: 0.0030, zahnL: 0.55, mu: 0.96,
    // Rasen und Kies: Griff und Pflugwiderstand (Anteil der Radlast) ohne / mit der Option "Tempoverlust neben der Bahn"
    muRasen: 0.76, muKies: 0.66, muRasenAn: 0.52, muKiesAn: 0.45, ziehRasen: 0.12, ziehKies: 0.62,
  };
  // Tangente, Normale und Bogenlaenge je Punkt der Mittellinie (einmal je Strecke).
  let vfLpBahnMerk = null;
  function vfLpBahn() {
    const P = VF.pts, N = VF.nrm, M = vfLpBahnMerk, gegen = !!(typeof VF !== 'undefined' && VF.gegen);
    if (!P || !N || P.length < 4) return null;
    if (M && M.pts === P && M.nrm === N && M.gegen === gegen) return M;
    const n = P.length, s = new Float64Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    // Karussell-/Steilkurven-Betonplatten-Abschnitte (bankSonder) fuer spuerbare 2-m-Plattenfugen-Stuesse auf den Innenraedern.
    const bankS = VF.frei && VF.frei.echt && VF.frei.echt.info && Array.isArray(VF.frei.echt.info.bankSonder) && VF.frei.echt.info.bankSonder.length ? VF.frei.echt.info.bankSonder : null;
    let karFrac = null, karSg = null;
    if (bankS && n > 4) {
      const mN = n - 1;
      karFrac = new Float32Array(n); karSg = new Int8Array(n);
      for (const sp of bankS) {
        const bi0 = ((sp[0] | 0) % mN + mN) % mN, bi1 = ((sp[1] | 0) % mN + mN) % mN;
        const sgIn = (sp[3] > 0 ? -1 : 1) * (gegen ? -1 : 1);
        const frac = sp[4] > 0.2 && sp[4] < 0.85 ? sp[4] : 0.55;
        const span = (bi1 - bi0 + mN) % mN;
        for (let k_ = 0; k_ <= span; k_++) {
          const origI = (bi0 + k_) % mN;
          const idxM = gegen ? (mN - origI) % mN : origI;
          karFrac[idxM] = frac; karSg[idxM] = sgIn;
        }
      }
    }
    return (vfLpBahnMerk = { pts: P, nrm: N, n, s, gegen, karFrac, karSg });
  }
  // Randsteinhoehe (m) bei u Metern jenseits der Fahrbahnkante, b = Breite des Randsteins, s = Weg laengs (m).
  function vfLpKerbHoehe(u, b, s) {
    const K = VF_LP_BODEN;
    if (u <= 0 || u >= b) return 0;
    const f = Math.min(1, u / K.breitF), g = Math.max(0, Math.min(1, (u - K.breitF) / Math.max(0.3, b - K.breitF)));
    const z = s / K.zahnL, zahn = Math.abs(z - Math.floor(z) - 0.5) * 4 - 1;
    return K.hoch1 * f * f * (3 - 2 * f) + (K.hoch2 - K.hoch1) * g + K.zahn * (1 + 1.2 * g) * f * zahn;
  }
  function vfLpGrund(z, E, jeM, dt) {
    const W = z.W, K = VF_LP_BODEN, h = VF.h * Math.PI / 180, fx = Math.sin(h), fy = -Math.cos(h), rx = -fy, ry = fx, je = VF_EINHEITEN_JE_M;
    const B = vfLpBahn(), neu = z.takt % 5 === 0 || z.idx < 0;
    if (neu) {
      if (B) {   // eigener Punkt auf der Mittellinie, vom letzten aus weitergesucht (die Strecke kann sich kreuzen)
        const P = B.pts, n = B.n, x = VF.x, y = VF.y, v = Math.min(n - 1, VF.idx || 0);
        let i = z.idx, ab = Math.abs(i - v); ab = Math.min(ab, n - ab);
        if (i < 0 || i >= n || ab > 14) i = v;
        let d = (P[i].x - x) * (P[i].x - x) + (P[i].y - y) * (P[i].y - y);
        for (let ri = 1; ri >= -1; ri -= 2) {
          let ging = false;
          for (let k = 0; k < 24; k++) { const j = (i + ri + n) % n, e = (P[j].x - x) * (P[j].x - x) + (P[j].y - y) * (P[j].y - y); if (e < d) { d = e; i = j; ging = true; } else break; }
          if (ging) break;
        }
        const N = B.nrm[i];
        z.idx = i; z.nx = N.x; z.ny = N.y; z.quer = (x - P[i].x) * N.x + (y - P[i].y) * N.y; z.laengs = B.s[i] + (x - P[i].x) * N.y - (y - P[i].y) * N.x;
        // Randstein an dieser Stelle: rechts (+) und links; aufgemalte Streifen (flach) haben keine Hoehe
        const half = vfHalbW(), bucht = VF.boxBucht && VF.boxBucht.b ? VF.boxBucht.b[i] || 0 : 0, bs = VF.boxSeite || (typeof VF_BOX_SEITE !== 'undefined' ? VF_BOX_SEITE : -1);
        z.hwR = half + (bs > 0 ? bucht : 0); z.hwL = half + (bs < 0 ? bucht : 0);
        const ek = VF.echtKerb;
        if (ek && ek.s && ek.s.length === n) {
          z.kerbR = ek.s[i] & 1 ? (ek.w[i] || 2.3) / je : 0; z.kerbL = ek.s[i] & 2 ? (ek.w[i] || 2.3) / je : 0;
          z.kerbHR = ek.hR ? (ek.hR[i] || 0.048) : 0.048; z.kerbHL = ek.hL ? (ek.hL[i] || 0.048) : 0.048;
        } else if (E.kerbHoch) {
          const o = VF.ohneKerb ? VF.ohneKerb[i] : 0;
          z.kerbR = o > 0 ? 0 : half * 0.19 / je; z.kerbL = o < 0 ? 0 : half * 0.19 / je;
          z.kerbHR = z.kerbHL = 0.048;
        } else { z.kerbR = z.kerbL = 0; z.kerbHR = z.kerbHL = 0.048; }
      } else { z.idx = 0; z.quer = 0; z.hwR = z.hwL = 1e9; z.kerbR = z.kerbL = 0; z.kerbHR = z.kerbHL = 0.048; }
      // Gelaende: Steigung und Querneigung unter dem Auto (100 Hz, weich ueber den Radstand), daraus Hangabtrieb und Kuppe/Senke
      const H = vfHzSpieler(), p0 = z.p, a = z.gelNeu ? 1 : 1 - Math.exp(-5 * dt / 0.05);
      z.p += ((H.p || 0) - z.p) * a; z.q += ((H.r || 0) - z.q) * a;
      const dp = z.gelNeu ? 0 : Math.max(-1.2, Math.min(1.2, (z.p - p0) / (5 * dt)));
      z.dp += (dp - z.dp) * (1 - Math.exp(-5 * dt / 0.04)); z.gelNeu = false;
      const sp = Math.sin(z.p), sq = Math.sin(z.q);
      E.gx = -9.81 * sp; E.gy = -9.81 * sq;
      E.schwere = Math.max(2.5, Math.min(21, 9.81 * Math.cos(z.p) * Math.cos(z.q) + z.vx * z.dp - z.ay * sq));
    } else {
      z.quer += ((fx * z.vx + rx * z.vy) * z.nx + (fy * z.vx + ry * z.vy) * z.ny) * jeM * dt;
      z.laengs += ((fx * z.vx + rx * z.vy) * z.ny - (fy * z.vx + ry * z.vy) * z.nx) * jeM * dt;
    }
    const c1 = fx * z.nx + fy * z.ny, c2 = rx * z.nx + ry * z.ny, rau = E.rau, ort = je / jeM, X0 = VF.x / jeM, Y0 = VF.y / jeM;
    const kfKar = B && B.karFrac && z.idx >= 0 ? B.karFrac[z.idx] : 0;
    const sgKar = kfKar > 0 ? B.karSg[z.idx] : 0;
    const halfKar = kfKar > 0 ? vfHalbW() : 0;
    let hart = 0;
    for (let k = 0; k < 4; k++) {
      const xk = W.x[k], yk = W.y[k], X = X0 + (fx * xk + rx * yk) * ort, Y = Y0 + (fy * xk + ry * yk) * ort;
      const q = z.quer + (xk * c1 + yk * c2) * je, re = q >= 0, u = ((re ? q : -q) - (re ? z.hwR : z.hwL)) / je, kb = re ? z.kerbR : z.kerbL;
      const sRad = z.laengs + (xk * (fx * z.ny - fy * z.nx) + yk * (rx * z.ny - ry * z.nx)) * je;
      let zn = rau * (K.h1 * vfLpRausch(X / K.w1, Y / K.w1 + 7) + K.h2 * vfLpRausch(X / K.w2 + 31, Y / K.w2) + K.h3 * vfLpRausch(X / K.w3, Y / K.w3 + 19)), kh = 0;
      if (kfKar > 0 && sgKar) {
        const qIn = q * sgKar;
        if (qIn >= halfKar * (1 - 2 * kfKar) && qIn <= halfKar + 0.65) {
          // Karussell-Betonplatten: periodische Querfugen-Impulse alle ~2,0 m + leichter Plattenversatz auf den Innenraedern.
          const sM = sRad / jeM, ph = ((sM * 0.5) % 1 + 1) % 1, fd = Math.min(ph, 1 - ph);
          zn += (fd < 0.065 ? -0.0042 * (1 - fd / 0.065) : 0) + ((Math.floor(sM * 0.5) & 1) ? 0.0014 : -0.0014);
        }
      }
      if (u > 0 && kb > 0 && u < kb) {
        const kScale = Math.max(0.45, Math.min(2.6, (re ? (z.kerbHR || 0.048) : (z.kerbHL || 0.048)) / 0.048));
        kh = vfLpKerbHoehe(u, kb, sRad / je) * kScale;
        hart = Math.max(hart, Math.min(1, u / 0.9));
      }
      if (neu) {
        if (typeof vfOwAktiv === 'function' && vfOwAktiv() && typeof vfOwBoden === 'function') {
          // v2.1.61 Costa Corsa Open World: exakter 12-Belag-Grip, Rollwiderstand & refYM je Rad (inkl. Tunnel & Bruecken-Stapelung)
          const wx = VF.x + (fx * xk + rx * yk) * je, wy = VF.y + (fy * xk + ry * yk) * je;
          const ob = vfOwBoden(wx, wy, VF.owLastYM);
          const mId = ob ? (ob.mat | 0) : 10;
          z.belag[k] = mId >= 9 ? 9 : (mId === 8 ? 8 : (mId === 4 || mId === 7 ? 1 : 0));
          z.owRough = z.owRough || [0, 0, 0, 0];
          z.owRough[k] = ob ? (ob.rough || 0) : 0;
          const regenOw = (ob && ob.inTunnel) ? 0 : (typeof wxRainLevel === 'function' ? wxRainLevel() : (E.nass ? 1 : 0));
          z.mu[k] = (ob ? Math.max(0.45, Math.min(1.04, ob.grip || 1.0)) : 1.0) * (1 - 0.20 * Math.max(0, Math.min(1, regenOw || 0)));
          z.zieh[k] = ob ? Math.max(0, ob.drag || 0) : 0;
        } else {
          // Belag unter dem Rad: 9 Fahrbahn, 0 Rasen, 1 Kies, 2 Asphalt, 3 Beton (60d3); ohne Raster zaehlt der Abstand zur Kante
          let b = 9;
          if (u > kb + 0.12) b = VF.gel ? vfGelBelag(VF.x + (fx * xk + rx * yk) * je, VF.y + (fy * xk + ry * yk) * je) : 0;
          z.belag[k] = b;
          if (b === 0) { z.mu[k] = E.abAn ? K.muRasenAn : K.muRasen; z.zieh[k] = E.abAn ? K.ziehRasen : 0; }
          else if (b === 1) { z.mu[k] = E.abAn ? K.muKiesAn : K.muKies; z.zieh[k] = E.abAn || E.kiesImmer ? K.ziehKies : 0; }
          else { z.mu[k] = u > 0 && kb > 0 && u < kb ? K.mu : 1; z.zieh[k] = 0; }
        }
      }
      const b = z.belag[k];
      if (b === 8) zn += 0.008 * Math.sin(X * 19.0) * Math.cos(Y * 19.0) + 0.004 * vfLpRausch(X / 0.35, Y / 0.35);
      else if (b === 0) zn += 0.017 * vfLpRausch(X / 2.3, Y / 2.3) + 0.007 * vfLpRausch(X / 0.8 + 11, Y / 0.8);
      else if (b === 1) zn += 0.013 * vfLpRausch(X / 1.7, Y / 1.7) + 0.006 * vfLpRausch(X / 0.6 + 11, Y / 0.6) - 0.02;
      if (z.owRough && z.owRough[k] > 0.02) {
        zn += z.owRough[k] * (0.045 * vfLpRausch(X / 1.4 + k * 3.1, Y / 1.4) + 0.020 * Math.sin(X * 14.0 + Y * 9.0));
      }
      zn += kh; z.kerbH[k] = kh;
      if (z.ortNeu) { z.zsV[k] = 0; z.hub[k] = zn; z.hubV[k] = 0; } else z.zsV[k] = Math.max(-3.5, Math.min(3.5, (zn - z.zs[k]) / dt));
      z.zs[k] = zn;
    }
    if (z.ortNeu) { z.z = (z.zs[0] + z.zs[1] + z.zs[2] + z.zs[3]) * 0.25; z.vz = 0; z.ortNeu = false; }
    z.kerbAn = hart;
  }

  // ---- LENKUNG -------------------------------------------------------------------------------------------------------------
  // Der volle Stick reicht bei jedem Tempo ein Stueck UEBER die Haftgrenze der Vorderachse (dort wird es weniger statt mehr,
  // das Auto schiebt), bei langsamer Fahrt bis zum Anschlag. Die Hand am Lenkrad ist schnell, aber nicht beliebig schnell
  // (Grad je Sekunde am Rad, bei Tempo langsamer), zurueck und gegen den Rutsch schneller als hinein.
  // Im Rutsch: der Nachlauf dreht die Vorderraeder in die Fahrtrichtung, sobald der Fahrer das Lenkrad locker laesst. Am echten
  // Lenkrad geschieht das von allein, am Stick rechnet es die Lenkung: L.nachlauf dieses Wegs, mit der Traegheit der Lenkung
  // (L.tauNach), und NUR, wenn der Fahrer nicht mehr in die Kurve lenkt. Wer weiter hineinlenkt oder auf dem Gas bleibt, dreht
  // sich; wer loslaesst, haelt den Rutsch; wer gegenlenkt, faengt ihn. Voller Stick gegen den Rutsch zeigt L.gegen (Anteil des
  // Schlupfs der groessten Kraft) ueber die Fahrtrichtung hinaus.
  const VF_LP_LENK = { ueber: 1.34, taste: 0.86, gegen: 0.50, tauRein: 0.055, tauTempo: 0.095, tauRaus: 0.042, grad: 90, gradTempo: 20, ueberTempo: 1.12, gradRaus: 125, nachlauf: 0.85, tauNach: 0.075 };
  function vfLpLenkung(z, u, E, taste, dt, ohneHilfe) {
    const W = z.W, L = VF_LP_LENK, G = Math.PI / 180, maxGrad = typeof STEER_MAX_DEG === 'number' ? STEER_MAX_DEG : 45;
    const lock = Math.min(maxGrad, W.lenk) * G, vx = Math.max(0, z.vx), v2 = Math.max(16, vx * vx);
    if (taste) {   // Tasten kennen nur ganz oder gar nicht: die Hand faehrt den Weg ab, bei Tempo langsamer
      const rate = Math.abs(u) > Math.abs(z.tasten) && u * z.tasten >= 0 ? 4.6 / (1 + vx / 38) : 7.5;
      z.tasten += Math.max(-rate * dt, Math.min(rate * dt, u - z.tasten)); u = z.tasten;
    } else z.tasten = u;
    // bf: Fahrtrichtung der Vorderachse gegen den Wagen. Nur wenn sie ENTGEGEN der Drehung zeigt, rutscht das Heck.
    const spV = W.alV * G, bf = vx > 5 ? Math.atan2(z.vy + W.a * z.r, vx) : 0, rutscht = bf * z.r < 0 ? Math.abs(bf) : 0, gegen = u * bf > 0;
    const rutsch = Math.min(1, Math.max(0, rutscht - 1.2 * G) / (2.5 * G));
    const selbst = ohneHilfe ? 0 : L.nachlauf * rutsch * bf * (gegen ? 1 : Math.max(0, 1 - 2.2 * Math.abs(u)));
    z.nachl += (selbst - z.nachl) * (1 - Math.exp(-dt / L.tauNach));
    const ueberF = ohneHilfe ? 1.55 : 1;
    let voll = W.l * (W.gQuer + W.gQuerV * v2) * 9.81 * Math.min(1, E.grip) / v2 + (taste ? L.taste : (L.ueber + (L.ueberTempo - L.ueber) * Math.min(1, vx / 62)) * ueberF) * spV - 0.8 * W.alH * G + 0.02;
    if (gegen && rutsch > 0 && !ohneHilfe) voll += (Math.abs(bf - z.nachl) + L.gegen * spV - voll) * rutsch;
    const ziel = Math.max(-lock, Math.min(lock, u * Math.min(lock, voll) + z.nachl));
    const raus = Math.abs(ziel) < Math.abs(z.delta) || ziel * z.delta < 0 || rutsch > 0 && ziel * bf > 0;
    const tau = (raus ? L.tauRaus : L.tauRein + (L.tauTempo - L.tauRein) * Math.min(1, vx * vx / 3600)) / W.lenkTempo, r = (raus ? L.gradRaus : L.grad + (L.gradTempo - L.grad) * Math.min(1, Math.sqrt(vx / 62))) * G * W.lenkTempo * dt;
    const d = (ziel - z.delta) * (1 - Math.exp(-dt / tau));
    z.delta += d > r ? r : d < -r ? -r : d;
  }

  // ---- GETRIEBE: Automatik wie ein Rennfahrer, von Hand mit Schutz vor dem Ueberdrehen --------------------------------------
  function vfLpDrehzahl(z, g) { return z.W.i[g] * Math.max(0, z.vx) / (z.W.rA || z.W.rH) / VF_LP_RAD; }   // Drehzahl in Gang g beim Tempo des Autos
  function vfLpGangFuer(z) { const n = z.W.i.length; let g = 0; while (g < n - 1 && vfLpDrehzahl(z, g) > 8000) g++; return g; }
  function vfLpSchalten(z, ziel, e) {
    const dir = Math.sign(ziel - z.gang);
    if (!dir) return;
    z.gang = ziel; z.sR = dir; z.sPh = 1;
    z.sT = dir > 0 ? (z.W.sUp || 0.030) : (z.W.sDown || 0.050);
    z.kup = 0; z.sSeit = 0; z.wunschT = 0;
    if (e) { e.ruck(0.15, 0.1, 40, 'schalt'); e.schaltTon(dir); }
  }
  function vfLpGetriebe(z, E, st, e, dt) {
    if (typeof VF !== 'undefined' && VF && VF.aktiv && st.driveMode === 'neutral' && E.gas > 0.02) {
      st.driveMode = 'forward';
      st.currentGear = 0;
    }
    const W = z.W, nG = W.i.length - 1, vor = st.driveMode !== 'reverse' && st.driveMode !== 'neutral';
    E.leer = st.driveMode === 'neutral'; E.rueck = st.driveMode === 'reverse';
    if (!vor) { if (z.gang || z.sPh) { z.gang = 0; z.sPh = 0; z.kup = 0; } z.gangAus = -9; return; }
    if (z.gang > nG) z.gang = nG;
    if (!e.config.autoShift) {
      const soll = Math.max(0, Math.min(nG, st.currentGear || 0));
      if (z.gangAus === -9) z.gang = soll;
      else if (soll !== z.gangAus && soll !== z.gang) vfLpSchalten(z, soll, null);   // Ton und Ruck kamen schon vom Schaltknopf
      if (z.wunschT > 0) {   // zu frueh heruntergeschaltet: das Getriebe legt den Gang ein, sobald die Drehzahl passt
        z.wunschT -= dt;
        if (z.gang > 0 && z.sPh === 0 && vfLpDrehzahl(z, z.gang - 1) < 9250) vfLpSchalten(z, z.gang - 1, e);
      }
    } else {
      if (z.gangAus === -9 || z.gangNeu) { z.gang = vfLpGangFuer(z); z.sPh = 0; z.kup = 0; z.gangNeu = false; }
      else if (z.sPh === 0) {
        const n = vfLpDrehzahl(z, z.gang), nu = z.gang > 0 ? vfLpDrehzahl(z, z.gang - 1) : 1e9;
        if (z.gang < nG && E.gas > 0.12 && z.n > 8780 && n > 0.86 * 8780 && z.sSeit > 0.12) vfLpSchalten(z, z.gang + 1, e);
        else if (z.gang > 0 && z.sSeit > (E.bremse > 0.05 ? 0.10 : 0.30)) {
          const bis = E.bremse > 0.05 || E.gas < 0.05 ? 8250 : E.gas > 0.5 ? 7500 : 6100;
          if (nu < (z.gang === 1 ? Math.min(bis, 5500) : bis)) vfLpSchalten(z, z.gang - 1, e);
        }
      }
    }
    z.gangNeu = false;
  }

  // ---- ABGLEICH: was hat die App seit dem letzten Teilschritt geaendert? ------------------------------------------------------
  function vfLpAbgleich(z, st, skala) {
    const D = VF.dyn || (VF.dyn = { vy: 0, r: 0 }), kmh = +st.speedKmh || 0, vy = D.vy || 0, r = D.r || 0;
    const quer = vy !== z.vyAus, dreh = r !== z.rAus;   // Querbewegung oder Drehung von aussen geaendert
    if (kmh !== z.kmhAus) {
      const neu = kmh * skala, alt = z.kmhAus === z.kmhAus ? z.kmhAus * skala : 0;
      if (Math.abs(neu) < 0.02) { vfLpStand(z); D.vy = D.r = 0; z.vyAus = z.rAus = 0; z.kmhAus = kmh; if (Math.abs(alt) > 3) z.gangNeu = true; return; }
      if ((quer || dreh) && vy === 0 && r === 0) { vfLpStand(z); z.vx = neu; for (let k = 0; k < 4; k++) z.w[k] = neu / z.W.R[k]; }   // neu hingestellt (auch nach einem Dreher rueckwaerts)
      else if (Math.abs(alt) > 0.5 && neu * alt > 0) { const f = neu / alt; z.vx *= f; z.vy *= f; for (let k = 0; k < 4; k++) z.w[k] *= f; }
      else { z.vx = neu; z.vy = 0; for (let k = 0; k < 4; k++) z.w[k] = neu / z.W.R[k]; }
      if (Math.abs(neu - alt) > 4) z.gangNeu = true;
    }
    if (quer) z.vy = vy;
    if (dreh) z.r = r;
  }
  // v2.1.51 (ACC-Kollisionsphysik): Direkter Starrkoerper-Stossimpuls auf LibreCorsa (m/s, rad/s im Fahrzeugsystem)
  // inklusive Raddrehzahl-Kopplung und sofortiger Synchronisation von kmhAus/vyAus/rAus, damit vfLpAbgleich den Stoss
  // im naechsten 500-Hz-Teilschritt niemals verwirft oder ueberskaliert.
  function vfLpStossAnwenden(dvxMs, dvyMs, drRad) {
    const z = VF && VF.lp;
    if (!z || !z.W) return false;
    z.vx += dvxMs || 0;
    z.vy += dvyMs || 0;
    z.r = Math.max(-7.0, Math.min(7.0, z.r + (drRad || 0)));
    // Raeder folgen dem Laengsstoss zu 70 % (restlicher kurzer Reifenschlupf wirkt natuerlich ueber Reifenmodell).
    if (dvxMs) {
      for (let k = 0; k < 4; k++) {
        const Rk = z.W.R && z.W.R[k] > 0.1 ? z.W.R[k] : 0.34;
        z.w[k] += (dvxMs * 0.70) / Rk;
      }
      if (Math.abs(dvxMs) > 6.0) z.gangNeu = true;
    }
    const skala = TACHO_SCALE / 3.6;
    const v = Math.sqrt(z.vx * z.vx + z.vy * z.vy);
    const st = typeof physEngine !== 'undefined' && physEngine ? physEngine.state : null;
    if (st) {
      const rueck = z.vx < -0.15;
      st.speedKmh = z.kmhAus = (rueck ? -v : v) / skala;
    } else {
      z.kmhAus = v / skala;
    }
    const D = VF.dyn || (VF.dyn = { vy: 0, r: 0 });
    D.vy = z.vyAus = z.vy;
    D.r = z.rAus = z.r;
    return true;
  }

  // ---- EINGABE: Pedale, Setup, Tank, Verschleiss, Windschatten -> E --------------------------------------------------------------
  function vfLpEingabeNeu() {
    return { gas: 0, bremse: 0, tc: 5, abs: 5, masse: 1, grip: 1, luftV: 1, luftH: 1, sog: 0, cw: 1, bremsV: 0.665, bremsK: 1, leistung: 1, schwere: 9.81, gx: 0, gy: 0,
      leer: false, rueck: false, warm: true, nass: false, halten: false, dreck: 1, vMax: 1e9, kerbHoch: false, abAn: false, kiesImmer: false, rau: 1 };
  }
  function vfLpEingabe(z, st, e, skala, jeM, dt) {
    const E = z.E, C = e.config, ty = typeof throttleY === 'number' ? throttleY : 0;
    let g = Math.max(0, ty), b = Math.max(0, -ty);
    if (pedalRawGas > 0.01 && pedalRawBrake > 0.01 && !(VF.p2 && VF.p2.getauscht)) { g = pedalRawGas; b = pedalRawBrake; }   // linker Fuss bremst: beide Pedale zugleich
    if (z.takt % 10 === 0) {   // alles, was sich nur langsam aendert (50-mal je Sekunde)
      const S = vfLcEffektivStufen(z.W && z.W.id), F = VF.frei;
      const istOwF = !!(F && F.openWorld);
      E.tc = S.tc; E.abs = S.abs;
      E.masse = istOwF
        ? (st.ballastFaktor || 1)
        : (1 + 0.065 * Math.max(0, Math.min(2, C.fuelWeightEffect === undefined ? 1 : C.fuelWeightEffect)) * Math.max(0, Math.min(1, st.fuelLoad || 0))) * (st.ballastFaktor || 1);
      E.leistung = st.setupLeistung || 1; E.cw = (st.setupDrag || 1) / Math.pow(st.setupVmax || 1, 3);
      const dreck = (C.dirtyAirMax || 0) * Math.max(0, Math.min(2, C.dirtyAirEffect || 0)) * Math.max(0, Math.min(1, st.dirtyAir || 0));
      E.luftV = (1 + 0.6 * (st.setupAero || 0)) * Math.max(0.35, 1 - 2.6 * dreck); E.luftH = (1 + 1.3 * (st.setupAero || 0)) * (1 - 0.5 * dreck);
      const bias = st.setupBias > 0 ? st.setupBias : C.brakeBias;
      E.bremsV = bias > 0.4 && bias < 0.85 ? Math.max(0.55, Math.min(0.76, z.W.bremsV + (bias - 0.62) * 0.8)) : z.W.bremsV;
      E.bremsK = (1 - (st.brakeFade || 0)) * (1 - (st.brakeKalt || 0)) * (st.setupBremsF || 1);
      E.grip = istOwF ? 1 : (C.gripScale > 0 ? C.gripScale : 1); E.nass = typeof weather !== 'undefined' && weather === 'rain';
      E.warm = !istOwF;
      if (!E.warm) { z.T.fill(83); z.Tk.fill(83); }
      const vz = istOwF ? 0 : (C.tyreWearPenalty || 0) * Math.max(0, Math.min(1, C.tyreEffect || 0));
      // Verschleiss: zwei Drittel gleich auf alle Raeder, ein Drittel je Rad. Der Verschleiss der App trifft die Hinterraeder viel
      // staerker; ganz einzeln gerechnet waere jedes Auto nach wenigen Runden ein Uebersteuerer.
      const A4 = st.tyreWear4, mitte = A4 && A4.length === 4 ? (A4[0] + A4[1] + A4[2] + A4[3]) * 0.25 : 0;
      for (let k = 0; k < 4; k++) z.ver[k] = istOwF ? 0 : Math.max(0, Math.min(0.6, vz * (mitte + 0.33 * (((A4 && A4[k]) || 0) - mitte))));
      E.kerbHoch = !vfRandFlach(); E.abAn = vfAbseitsBremseAn(); E.kiesImmer = !!(F && F.kiesImmer); E.rau = (typeof vfIstNordschleife === 'function' && vfIstNordschleife()) ? VF_LP_BODEN.rau * 1.18 : F && F.massstab > 0 ? 1 : 0.8;
      E.vMax = C.speedLimitFactor < 1 ? (C.topSpeedKmh || 4) * C.speedLimitFactor * skala : 1e9;
      if (z.takt % 30 === 0) E.sog += (vfLpSog(jeM) - E.sog) * 0.25;
    }
    g = gasKennlinie(g, C.throttleGamma) * z.gasKappe; b = Math.max(gasKennlinie(b, C.brakeGamma), z.bremsMin);
    if (st && st.driveMode === 'reverse' && st.brakeRevAuto) { const tmpG = g; g = b; b = tmpG; }
    if (z.vx > E.vMax * 0.985) { g = 0; if (z.vx > E.vMax * 1.01) b = Math.max(b, Math.min(0.28, (z.vx / E.vMax - 1) * 5)); }   // Tempolimit (Box): Zuendung aus, sanft herunter
    // Fuss und Hydraulik: der Bremsdruck steht in 50 bis 70 ms, das Gas folgt fast sofort
    E.gas += Math.max(-dt * 16, Math.min(dt * 11, g - E.gas)); E.bremse += Math.max(-dt * 18, Math.min(dt * 15, b - E.bremse));
    // Im Stand haelt der Fuss die Bremse leicht (kein Wegrollen am Hang), ausser im Leerlauf
    if (g < 0.02 && b < 0.14 && st.driveMode !== 'neutral' && Math.abs(z.vx) < 1.1) E.bremse = Math.max(E.bremse, 0.14);
  }
  // Windschatten 0..1: ein Auto voraus in derselben Spur (bis 55 m im Massstab der Physik). Weniger Luftwiderstand.
  function vfLpSogVon(x, y, jeM, fx, fy) {
    const dx = x - VF.x, dy = y - VF.y, l = dx * fx + dy * fy, reich = 55 * jeM;
    if (l < VF_AUTO.L * 0.5 || l > reich) return 0;
    const q = Math.abs(-dx * fy + dy * fx) / (VF_AUTO.B * (0.9 + 0.8 * l / reich));
    return q >= 1 ? 0 : (1 - q * q) * Math.pow(1 - l / reich, 0.8);
  }
  function vfLpSog(jeM) {
    const h = VF.h * Math.PI / 180, fx = Math.sin(h), fy = -Math.cos(h);
    let s = 0;
    for (const n of (VF.npcs || [])) if (!n.koAus && !n.derbyAus && !n.raus) s = Math.max(s, vfLpSogVon(n.x, n.y, jeM, fx, fy));
    if (VF.p2 && VF.p2.s) s = Math.max(s, vfLpSogVon(VF.p2.s.x, VF.p2.s.y, jeM, fx, fy));
    if (VF.mpHostNpc && typeof eoNpcWeltListe === 'function') for (const n of eoNpcWeltListe()) s = Math.max(s, vfLpSogVon(n.x, n.y, jeM, fx, fy));
    return s;
  }

  // ---- DER MOTOR DER APP (physEngine) WAEHREND EINER LIBRECORSA-FAHRT ------------------------------------------------------------
  // 40-physics.js bleibt, wie es ist (dort faehrt das echte Auto). Nur an der Instanz des Spielers werden update() und
  // triggerShift() fuer die Dauer der Fahrt uebersteuert: das Original rechnet weiter Verschleiss, Bremsentemperatur, Tank und
  // Licht, danach stehen Tempo, Gang, Drehzahl und Last wieder so da, wie sie das Fahrzeugmodell gerechnet hat.
  function vfLpMotorGilt(e) { return !!(e.vfLp && VF.aktiv && !VF.rallye && vfHandling() === 'librecorsa'); }
  function vfLpMotorAus(e) { if (e.vfLp) { delete e.update; delete e.triggerShift; e.vfLp = null; } }
  function vfLpMotorAn(e, z) { e.vfLp = z; e.update = vfLpMotorUpdate; e.triggerShift = vfLpMotorSchalten; }
  const VF_LP_MERK = ['speedKmh', 'currentGear', 'rpm', 'rpmFrac', 'isShifting', 'shiftLeft', 'onLimiter', 'engineLoad', 'neutralRpm', 'gLong', 'gLongV', 'virtualSpeed'];
  function vfLpMotorUpdate(ein, dt) {
    const K = Object.getPrototypeOf(this);
    if (!vfLpMotorGilt(this)) { vfLpMotorAus(this); return K.update.call(this, ein, dt); }
    const st = this.state, z = this.vfLp, C = this.config, M = z.merk;
    // Was Tank, Schaden, Autopilot, rote Ampel und Strafen vom Pedal uebrig lassen, gilt auch fuer das Modell.
    const ty = this.spieler === 2 ? (typeof p2Throttle === 'number' ? p2Throttle : 0) : (typeof throttleY === 'number' ? throttleY : 0);
    const g0 = gasKennlinie(Math.max(0, ty), C.throttleGamma), b0 = gasKennlinie(Math.max(0, -ty), C.brakeGamma);
    z.gasKappe = g0 > 0.02 ? Math.max(0, Math.min(1, ein.throttle / g0)) : 1; z.bremsMin = ein.brake > b0 + 0.02 ? ein.brake : 0;
    for (const f of VF_LP_MERK) M[f] = st[f];
    const T4 = st.tyreTemp4 ? st.tyreTemp4.slice() : null, TC = st.tyreTempC, modus = st.driveMode;
    st.currentGear = Math.max(0, Math.min(C.gears.length - 1, z.gang)); st.lastAbsRumble = Date.now();   // das ABS meldet das Modell selbst
    const aus = K.update.call(this, ein, dt);
    if (st.driveMode === modus) for (const f of VF_LP_MERK) st[f] = M[f];
    else { st.speedKmh = M.speedKmh; st.currentGear = 0; }
    if (T4) { st.tyreTemp4 = T4; st.tyreTempC = TC; }
    st.absActive = (VF.dyn && VF.dyn.absAktiv || 0) > 0.08;
    return aus;
  }
  function vfLpMotorSchalten(dir, quelle) {
    const K = Object.getPrototypeOf(this);
    if (!vfLpMotorGilt(this)) { vfLpMotorAus(this); return K.triggerShift.call(this, dir, quelle); }
    if (quelle === 'auto') return undefined;   // die Automatik rechnet vfLpGetriebe
    const z = this.vfLp, st = this.state;
    if (!this.config.autoShift && st.driveMode === 'forward') {
      if (dir < 0 && st.currentGear === 0) return K.triggerShift.call(this, dir, quelle);   // 1. Gang -> Leerlauf
      if (dir < 0 && z.gang > 0 && vfLpDrehzahl(z, z.gang - 1) >= 9250) { z.wunschT = 0.45; return undefined; }
      const next = (st.currentGear || 0) + dir;
      if (next < 0 || next >= z.W.i.length) return undefined;   // fahrzeugeigene Gangzahl (4/5/6/7/8) einhalten!
      st.currentGear = next;
      st.isShifting = true;
      st.shiftLeft = dir > 0 ? (z.W.sUp || 0.030) : (z.W.sDown || 0.050);
      this.ruck(0.15, 0.1, 40, 'schalt');
      this.schaltTon(dir);
      return undefined;
    }
    return K.triggerShift.call(this, dir, quelle);
  }
  // Uebersetzungen fuer Getriebe mit anderer Gangzahl (nur fuer generisches Grundauto ohne eigenes Fahrzeugprofil).
  function vfLpGangzahl(W, n) {
    if (W.i.length === n || !(n > 0)) return;
    const a = W.gaenge[0], b = W.gaenge[W.gaenge.length - 1], rA = W.rA || W.rH;
    W.i = Array.from({ length: n }, (x, g) => VF_LP_NMAX * VF_LP_RAD * rA / ((n === 1 ? b : a + (b - a) * Math.pow(g / (n - 1), 0.96)) / 3.6));
  }

  // ---- EIN TEILSCHRITT DER FAHRT (aus vfFahrTeilschritt, 500-mal je Sekunde) ---------------------------------------------------------
  // u: Lenkwunsch -1..1 nach Totzone und Lenkkurve. Tempo, Ort, Kurs, Gang und Drehzahl kommen ab hier aus dem Modell.
  let vfLpStandard = null;
  function vfLpTeil(dt, st, u) {
    const W = (VF.P && VF.P.wagen) || vfLpStandard || (vfLpStandard = vfLpWagen('', 0)), e = physEngine, echt = !!(VF.frei && VF.frei.massstab > 0);
    let z = VF.lp;
    if (!z || z.W !== W) { const T0 = (VF.frei && VF.frei.openWorld) ? 83 : (e.config.tyreBlankets ? 80 : 62); z = VF.lp = vfLpNeu(W); z.T.fill(T0); z.Tk.fill(T0); }
    if (e.vfLp !== z || e.update !== vfLpMotorUpdate) vfLpMotorAn(e, z);
    // v2.1.11: Jedes Fahrzeug mit eigenem Profil (W.id) behaelt sein echtes Getriebe (z. B. 412P = 5 Gaenge, F1 = 8, 499P = 7, Fusca/Mini = 4)!
    if (!W.id && e.config.gears && e.config.gears.length !== W.i.length) vfLpGangzahl(W, e.config.gears.length);
    // v2.1.38: 100 % echte Fahrzeugphysik und exakte Massstabs- & Tachoparitaet auf allen Strecken:
    // skala = TACHO_SCALE / 3.6 -> Tacho (st.speedKmh * TACHO_SCALE) === z.vx * 3.6 (0 % Abweichung).
    // jeM = VF.frei.massstab auf 1:1-Rennstrecken, VF_EINHEITEN_JE_M auf gebauten 1:50-Bahnen (exakt 1:50,
    // identische Bahngeschwindigkeit, Kurvenradien und Raddrehung wie beim echten 1:50-Auto).
    const skala = TACHO_SCALE / 3.6, jeM = echt ? VF.frei.massstab : VF_EINHEITEN_JE_M, E = z.E;
    vfLpAbgleich(z, st, skala);
    vfLpEingabe(z, st, e, skala, jeM, dt);
    vfLpGetriebe(z, E, st, e, dt);
    vfLpLenkung(z, u, E, !(VF.p2 && VF.p2.getauscht) && !!steerClaim[SRC.KEY], dt, e.config.lenkHilfe === false);
    vfLpGrund(z, E, jeM, dt);
    vfLpSchritt(z, E, dt);
    z.takt++;
    // Weg auf der Bahn: Kurs vorn (sin h, -cos h), rechts (cos h, sin h)
    const h = VF.h * Math.PI / 180, s = Math.sin(h), c = Math.cos(h);
    VF.x += (s * z.vx + c * z.vy) * jeM * dt; VF.y += (s * z.vy - c * z.vx) * jeM * dt; VF.h += z.r * dt * 180 / Math.PI;
    // zurueck an die App
    const D = VF.dyn, v = Math.sqrt(z.vx * z.vx + z.vy * z.vy), steht = v < 0.06 && E.gas < 0.02;
    st.speedKmh = z.kmhAus = steht ? 0 : (E.rueck ? -v : v) / skala;
    D.vy = z.vyAus = z.vy; D.r = z.rAus = z.r;
    if (!E.leer && !E.rueck) st.currentGear = z.gang;
    z.gangAus = E.leer || E.rueck ? -9 : z.gang;
    const n = Math.max(VF_LP_NLEER, Math.min(VF_LP_NMAX, z.n)), rf = (n - VF_LP_NLEER) / (VF_LP_NMAX - VF_LP_NLEER);
    st.rpm = IDLE_RPM + rf * (REDLINE_RPM - IDLE_RPM); st.rpmFrac = rf; if (E.leer) st.neutralRpm = rf;
    st.isShifting = z.sPh > 0; st.shiftLeft = 0; st.onLimiter = !!z.begr;
    st.engineLoad = z.sPh === 1 ? (z.sR < 0 ? 0.55 : 0) : z.last * (1 - z.tcC) * (z.begr ? 0.3 : 1);
    st.virtualSpeed = Math.abs(st.speedKmh) / (e.config.topSpeedKmh || 4);
    const a = Math.min(1, dt / 0.030);
    VF.ax = (VF.ax || 0) + (z.ax - (VF.ax || 0)) * a; VF.ay = (VF.ay || 0) + (z.ay - (VF.ay || 0)) * a;
    st.gLong = st.gLongV = VF.ax / 15;
    // Zustand der Reifen fuer Anzeige, Rumpeln, Trigger, Rauch und Spuren
    if (D.rad !== z.rad) { D.rad = z.rad; for (let k = 0; k < 4; k++) { z.rad[k].x = W.x[k]; z.rad[k].y = W.y[k]; } }
    const f = Math.min(1, dt / 0.020);
    D.nutzV = z.nutzV; D.nutzH = z.nutzH; D.nutzung = Math.max(z.nutzV, z.nutzH); D.blockV = z.blockV;
    D.tcAktiv = (D.tcAktiv || 0) + (z.tcAn - (D.tcAktiv || 0)) * f; D.absAktiv = (D.absAktiv || 0) + (z.absZeit - (D.absAktiv || 0)) * f;
    D.absPh = z.absZeit > 0.05 ? ((D.absPh || 0) + dt * 14) % 1 : 0;
    D.aV = (z.rad[0].alL + z.rad[1].alL) * 0.5; D.aH = (z.rad[2].alL + z.rad[3].alL) * 0.5;
    if (z.takt % 5 === 0) {
      const lockRad = Math.min(typeof STEER_MAX_DEG === 'number' ? STEER_MAX_DEG : 45, W.lenk) * Math.PI / 180;
      VF.lenkIst = z.delta / lockRad;
      if (st.tyreTemp4 && st.tyreTemp4.length === 4) { for (let k = 0; k < 4; k++) st.tyreTemp4[k] = z.rad[k].temp; st.tyreTempC = (z.rad[0].temp + z.rad[1].temp + z.rad[2].temp + z.rad[3].temp) / 4; }
      vfRauchSchritt(dt * 5, v, false);
    }
  }
  // Handling gewechselt oder Fahrt zu Ende: alles wieder wie ohne das Modell.
  function vfLpEnde() {
    VF.lp = null; VF.feder = null;
    if (typeof physEngine !== 'undefined' && physEngine) vfLpMotorAus(physEngine);
    if (typeof physEngine2 !== 'undefined' && physEngine2) vfLpMotorAus(physEngine2);
  }

  // ---- BILD (einmal je Bild, nach den Teilschritten) ----------------------------------------------------------------------------------
  // Der Aufbau steht dort, wo ihn die Physik hat: Hub, Nicken, Wanken, etwas ueberzeichnet (VF_LP_SICHT), weil ein GT3 so straff
  // steht, dass man es bei Modellgroesse sonst kaum sieht. Jedes Rad hat seine eigene Hoehe, seinen Sturz und seine Drehzahl:
  // blockiert es, steht es im Bild, dreht es durch, sieht man es auch.
  const VF_LP_SICHT = 1.0;
  function vfLpBild(dt) {
    const z = VF.lp, d = VF.modell && VF.modell.d;
    if (!z) return;
    const W = z.W, je = VF_EINHEITEN_JE_M, echt = !!(VF.frei && VF.frei.massstab > 0), jeM = echt ? VF.frei.massstab : je;
    VF.lenkWinkel = z.delta; VF.pitch = 0;
    VF.raddreh = ((VF.raddreh || 0) + (z.w[0] + z.w[1]) * 0.5 * W.rV * jeM / (0.335 * je) * dt) % (Math.PI * 2);
    if (!d || !d.reifen || !d.reifen.vorn) return;
    let fe = VF.feder;
    if (!fe || !fe.lp) fe = VF.feder = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0, lp: true, flug: 0, rad4: [0, 0, 0, 0], sturz4: [0, 0, 0, 0], dreh4: [0, 0, 0, 0], q4: [0.02, 0.02, 0.02, 0.02], lauf4: [0, 0, 0, 0] };
    const g = typeof vfFederSicht === 'function' ? vfFederSicht() : 1, mehr = VF_LP_SICHT * (1 + 0.3 * (g - 1)), v = Math.abs(z.vx);
    for (let k = 0; k < 4; k++) {
      const vorn = k < 2, rr = vorn ? d.reifen.vorn : d.reifen.hinten, f0 = W.m * 9.81 * (vorn ? W.vorn : 1 - W.vorn) * 0.5;
      fe.rad4[k] = z.fz[k] > 50 ? 0.6 * z.kerbH[k] : Math.max(0.6 * z.kerbH[k], z.hub[k] + 0.010);   // ohne Last haengt es heraus
      const ein = z.hub[k] - (z.z - z.ni * W.x[k] - z.wa * W.y[k]);
      fe.sturz4[k] = Math.max(-0.02, Math.min(0.09, 0.034 + 0.5 * ein));
      fe.dreh4[k] = (fe.dreh4[k] + z.w[k] * W.R[k] * jeM / (rr.radius * je) * dt) % (Math.PI * 2);
      fe.lauf4[k] = Math.min(1, Math.abs(z.w[k] * W.R[k]) / Math.max(3, v * 0.8));
      fe.q4[k] += (Math.max(0, Math.min(0.06, 0.02 * z.fz[k] / f0)) - fe.q4[k]) * Math.min(1, dt * 20);
    }
    fe.flug = Math.max(0, Math.min(fe.rad4[0], fe.rad4[1], fe.rad4[2], fe.rad4[3]));
    fe.th = z.ni * mehr / (0.55 * g); fe.ph = z.wa * mehr / g; fe.z = (fe.flug - z.z * mehr) / g;
  }

  // ---- PRUEFSTAND: dieselben Reifen, dieselbe Bremse, dieselben Regler bei vorgegebenem Tempo -------------------------------------------
  // vfDynamik(z, vx, ax, antrieb, lenk, dt, mu, P, muVorn) aus 60d-virtuell.js landet hier (Selbsttests, Messungen): vx gibt der
  // Aufrufer vor, ax < 0 ist die verlangte Verzoegerung (-15 = volles Pedal, bis -5 nur Motorbremse und Lupfen).
  function vfLpPruefstand(z, vx, ax, antrieb, lenk, dt, mu, P, muVorn) {
    const W = (P && P.wagen) || vfLpStandard || (vfLpStandard = vfLpWagen('', 0));
    let q = z.lp;
    if (!q || q.W !== W) { q = z.lp = vfLpNeu(W); const T0 = z.tempStart !== undefined ? z.tempStart : 83; q.T.fill(T0); q.Tk.fill(T0); z.vyAlt = z.rAlt = 0; }
    const E = q.E, S = vfLcEffektivStufen(W && W.id), n = Math.max(1, Math.round(dt / 0.002)), h = dt / n;
    q.vy += (z.vy || 0) - z.vyAlt; q.r += (z.r || 0) - z.rAlt;
    if (!(Math.abs(q.vx - vx) < 1.5)) for (let k = 0; k < 4; k++) q.w[k] = vx / W.R[k];
    q.vx = vx; q.delta = Math.max(-1, Math.min(1, lenk)) * P.lenkGrad * Math.PI / 180;
    E.halten = true; E.tc = S.tc; E.abs = S.abs; E.grip = mu === undefined ? 1 : mu; E.dreck = muVorn === undefined ? 1 : muVorn;
    E.gas = Math.max(0, Math.min(1, antrieb || 0)); E.bremse = ax < -5 ? Math.min(1, (-ax - 5) / 10) : 0; E.warm = !!z.temp4An; E.nass = !!z.nass;
    E.schwere = 9.81 * (z.kompG > 0 ? z.kompG : 1);
    if (q.sPh === 0) { const g = vfLpGangFuer(q); if (g !== q.gang) { q.gang = g; q.kup = 0; q.sPh = 0; q.n = Math.max(VF_LP_NLEER, vfLpDrehzahl(q, g)); q.kup = 1; } }
    for (let i = 0; i < n; i++) {
      q.laengs += vx * h;
      for (let k = 0; k < 4; k++) {
        const ks = z.kerbSeite || 0, kh = ks && Math.sign(W.y[k]) === ks ? vfLpKerbHoehe(0.75, 1.3, q.laengs + W.x[k]) : 0;
        q.zsV[k] = Math.max(-3.5, Math.min(3.5, (kh - q.zs[k]) / h)); q.zs[k] = kh; q.mu[k] = z.radMu && z.radMu[k] > 0 ? z.radMu[k] : 1;
      }
      vfLpSchritt(q, E, h);
    }
    z.vy = z.vyAlt = q.vy; z.r = z.rAlt = q.r; z.rad = q.rad; for (let k = 0; k < 4; k++) { q.rad[k].x = W.x[k]; q.rad[k].y = W.y[k]; }
    z.nutzV = q.nutzV; z.nutzH = q.nutzH; z.nutzung = Math.max(q.nutzV, q.nutzH); z.blockV = q.blockV; z.tcAktiv = q.tcAn; z.absAktiv = q.absZeit;
    z.absPh = q.absZeit > 0.05 ? ((z.absPh || 0) + dt * 14) % 1 : 0; z.aV = (q.rad[0].alL + q.rad[1].alL) * 0.5; z.aH = (q.rad[2].alL + q.rad[3].alL) * 0.5; z.lenkGyro = q.delta;
    return z;
  }

  // ---- ECHT-AUTO LIBRECORSA (v2.0.52): 1:1 SKALIERUNG, RUNDENZEITEN & FAHRZEUGPROFILE WIE VIRTUELL ------------------------
  // BESTELLT: "Kannst du die Skalierung vom librecorsa Fahrmodus im echten fahren an das virtuelle fahren anpassen?
  // Also die rundenzeiten im virtuellen librecorsa sind ja ziemlich realistisch. Nun sollten die echten librecorsa zeiten
  // und das fahrverhalten exakt wie bei librecorsa sein. Hier duerfen sich die autos auch unterscheiden."
  //
  // 1. BAHNGESCHWINDIGKEIT 1:1: Virtuelles LibreCorsa bewegt das Auto auf einer gebauten Bahn mit
  //    v_bahn = v_real / REAL_SCALE (st.speedKmh in km/h auf der Bahn). Ein echtes Carrera-Hybrid-Auto faehrt bei
  //    Byte 127 (motorPWM = 1,0, topSpeedScale = 1,0) gemessen 1,514 m/s = 5,45 km/h (= 4,0 * TACHO_SCALE / 50,
  //    30-input.js). Daher liefert motorPWM = st.speedKmh / LC_ECHT_VOLL_KMH exakt dieselbe Bahngeschwindigkeit
  //    und dieselben Rundenzeiten wie im virtuellen LibreCorsa (bei jedem Tempo von 0 bis 330+ km/h).
  // 2. KURVENKRUEMMUNG 1:1: Die echte 1:50-Lenkung bildet die Bahnkruemmung kappa_bahn = REAL_SCALE * (z.r / vx)
  //    auf den Radstand (~5,4 cm) und mechanischen Anschlag (~26 Grad) des Carrera-Hybrid-Autos ab.
  // 3. FAHRZEUGPROFILE: Jedes zugeordnete Modell aus der Garage (CAR_MODELLE) faehrt mit seinem eigenen
  //    VF_LP_AUTOS-Datensatz (Leistung, Masse, Radstand, Balance, Aero, Getriebe, Bremsen, Reifen).
  const LC_ECHT_AUTO_KARTE = {
    porsche911:  'p992gt3r',
    bmw:         'bmwm4gt3',
    fordmustang: 'mustanggt3',
    ferrari:     'ferrari296gt3',
    audi:        'audirs5',
    mclaren:     'lynx220',
    mercedes:    'amggt3evo',
    redbull:     'formel26',
    vwkaefer:    'kaefer',
  };
  const LC_ECHT_LAYOUT_ART = { front: 'front', mid: 'mitte', rear: 'heck' };
  // v2.1.38: 100 % echte Fahrzeugphysik ohne kuenstliche Faktoren (Echt & Virtuell identisch):
  // - LC_ECHT_VOLL_KMH = 4.0 -> 4.0 * TACHO_SCALE = 272.5 km/h (= 50 * 5.45 km/h gemessene Vollgas-Bodengeschwindigkeit).
  // - Leistung 1.0x, Bremse 1.0x, identische Gas-/Bremsrampen wie virtuell (11/16, 15/18).
  // - Einzige technische Grenzen des echten Carrera-Hybrid-Autos: Lenkung max. 45 Grad (STEER_MAX_DEG)
  //   und technischer Hoechstgeschwindigkeits-Deckel bei vollKmh * TACHO_SCALE (1:50 = 272,5 km/h, 1:43 = 234,4, 1:36 = 196,2).
  // - Virtuelle Autos nutzen exakt dasselbe 4-Rad-Modell auf exaktem 1:50-Massstab (ohne Hardware-Vmax-Deckel).
  const LC_ECHT_VOLL_KMH = 4.0;
  const LC_ECHT_LEISTUNG_FAKTOR = 1.0;
  const LC_ECHT_BREMS_FAKTOR = 1.0;
  const LC_ECHT_GAS_AUF = 11, LC_ECHT_GAS_AB = 16;
  const LC_ECHT_BREMS_AUF = 15, LC_ECHT_BREMS_AB = 18;
  // v2.1.37 / v2.1.38: Massstabs-Preset fuer echte BLE-Autos im Modus Simulation (Standard 1:50 = Faktor 1,00;
  // 1:43 = 50/43 = 1,1628; 1:36 = 50/36 = 1,3889). Skaliert BLE-Tempo, Vmax-Deckel und Ackermann-Kruemmung
  // gemeinsam exakt geometrisch fuer den gewaehlten Massstab M; virtuelles Fahren bleibt 1:50 bzw. 1:1.
  const LC_ECHT_MASSSTAB_BASIS = 50;
  function lcEchtMassstab(cfg) {
    const m = cfg && Number(cfg.lcEchtMassstab);
    return m === 43 || m === 36 ? m : LC_ECHT_MASSSTAB_BASIS;
  }
  function lcEchtMassstabFaktor(cfg) {
    return LC_ECHT_MASSSTAB_BASIS / lcEchtMassstab(cfg);
  }
  function lcEchtVollKmh(cfg) {
    const f = cfg && cfg.lcEchtTempo > 0 ? Math.max(0.8, Math.min(1.2, cfg.lcEchtTempo)) : 1;
    return LC_ECHT_VOLL_KMH / (f * lcEchtMassstabFaktor(cfg));
  }
  const LC_CH_RADSTAND_M = 0.054;
  // v2.1.41: Reale Carrera-Hybrid-Lenkgeometrie & Servo-Kennlinie (gemessen auf echter CH-Bahn):
  //  - Mechanischer Vorderrad-Volleinschlag bei Byte 7 = 127 liegt bei ~25 Grad (Wendekreis ~11,6 cm), NICHT 45 Grad
  //    (STEER_MAX_DEG = 45 ist nur der nominelle Anzeigemassstab aus 40-physics.js).
  //  - Reale CH-Autos haben ab Werk eine geschwindigkeitsabhaengige Firmware-Lenkdaempfung + Starrachsen-Schieben
  //    proportional zur Boden-PWM (vf = v_boden / 1,514 m/s) sowie ein mechanisches Lenkspiel / Totband (~Byte 28..35).
  //  - lcEchtServoAusWinkel invertiert genau diese CH-Hardware-Kennlinie C^inf-stetig (0 -> 0, linear um die Mitte,
  //    streng monoton in Kruemmung und Tempo), sodass das echte Auto auf derselben CH-Bahn exakt dieselben Kurvenradien
  //    und Rundenzeiten wie der virtuelle Simulationsmodus faehrt.
  const LC_CH_LOCK_RAD = 25 * Math.PI / 180;
  const LC_CH_FW_K = 4.6;
  const LC_CH_TOT = 0.28;
  const LC_CH_KNIE = 0.14;
  function lcEchtServoAusWinkel(deltaBahn, vFloorMs) {
    const sgn = Math.sign(deltaBahn);
    if (!sgn) return 0;
    const vf = Math.max(0, vFloorMs || 0) / 1.514;
    const y = Math.min(1, (Math.abs(deltaBahn) / LC_CH_LOCK_RAD) * (1 + LC_CH_FW_K * vf));
    const s = Math.min(1, y + LC_CH_TOT * Math.tanh(y / LC_CH_KNIE) * (1 - y));
    return sgn * s;
  }

  function lcEchtAutoFuer(modellId) {
    if (!modellId) return '';
    if (LC_ECHT_AUTO_KARTE[modellId]) return LC_ECHT_AUTO_KARTE[modellId];
    if (VF_LP_AUTOS[modellId]) return modellId;
    return '';
  }
  function lcEchtWagen(autoId, layoutName, gearCount) {
    const id = lcEchtAutoFuer(autoId);
    let W;
    if (id) {
      // v2.1.11: Zugeordnete Fahrzeuge nutzen immer ihr eigenes authentisches Getriebe (z. B. F1 = 8, 412P = 5, GT3 = 6, Fusca = 4).
      W = vfLpWagen(id, 0);
    } else {
      const art = LC_ECHT_LAYOUT_ART[layoutName] || '';
      if (art && VF_LP_ART[art]) {
        const tmp = Object.assign({ id: '', art }, VF_LP_GRUND, VF_LP_ART[art]);
        W = vfLpWagen('', 0);
        Object.assign(W, tmp);
        W.a = W.l * (1 - W.vorn); W.b = W.l * W.vorn;
        W.caV = W.ca * (W.vorn - W.caH0); W.caH = W.ca - W.caV;
        W.x = new Float64Array([W.a, W.a, -W.b, -W.b]);
        W.fzN = new Float64Array([W.fzV, W.fzV, W.fzH, W.fzH]);
        W.al = new Float64Array([Math.tan(W.alV * Math.PI / 180), Math.tan(W.alV * Math.PI / 180), Math.tan(W.alH * Math.PI / 180), Math.tan(W.alH * Math.PI / 180)]);
        const T = VF_LP_MOTOR[W.motor] || VF_LP_MOTOR.grund; let pm = 0;
        for (let k = 0; k < 66; k++) { const f = Math.min(1, k / 64) * 8, j = Math.min(7, Math.floor(f)), s = f - j; W.tab[k] = T[j] + (T[j + 1] - T[j]) * (s * s * (3 - 2 * s)); }
        for (let k = 0; k <= 64; k++) pm = Math.max(pm, W.tab[k] * (VF_LP_NLEER + (VF_LP_NMAX - VF_LP_NLEER) * k / 64) * VF_LP_RAD);
        W.mMax = W.kW * 1000 / pm;
        for (let k = 0; k < 66; k++) W.tab[k] *= W.mMax;
      } else {
        W = vfLpWagen('', 0);
      }
      if (gearCount > 0 && gearCount !== W.i.length) vfLpGangzahl(W, gearCount);
    }
    return W;
  }

  function lcEchtSchritt(engine, inputs, dt) {
    const st = engine.state, cfg = engine.config;
    const safeDt = Math.max(0.001, Math.min(0.25, Number.isFinite(dt) ? dt : 0.045));
    const skala = TACHO_SCALE / 3.6;
    const gLen = cfg.gears && cfg.gears.length ? cfg.gears.length : 6;
    const autoId = lcEchtAutoFuer(engine.lcAutoId || '');
    const sig = autoId + '|' + (engine.layoutName || 'neutral') + '|' + gLen;
    let z = engine.lcEcht;
    if (!z || engine.lcEchtSig !== sig) {
      const W = lcEchtWagen(autoId, engine.layoutName, gLen);
      const T0 = cfg.tyreBlankets ? 80 : 62;
      z = engine.lcEcht = vfLpNeu(W);
      engine.lcEchtSig = sig;
      z.T.fill(T0); z.Tk.fill(T0);
      if (Math.abs(st.speedKmh || 0) > 0.02) {
        const v0 = st.speedKmh * skala;
        z.vx = v0;
        for (let k = 0; k < 4; k++) z.w[k] = v0 / W.R[k];
        z.gang = vfLpGangFuer(z);
        z.n = Math.max(VF_LP_NLEER, vfLpDrehzahl(z, z.gang));
        z.kup = 1;
        z.kmhAus = st.speedKmh;
      }
    }
    const W = z.W, E = z.E;

    // Automatik im Leerlauf: Gas legt sofort den 1. Gang ein (wie 40-physics.js).
    if (cfg.autoShift && st.driveMode === 'neutral' && inputs.throttle > 0.02) {
      st.driveMode = 'forward';
      st.currentGear = 0;
      st.neutralRpm = 0;
    }

    // Extern geaenderte Geschwindigkeit uebernehmen (Not-Halt, Box, Kollision, Autopilot, Tests).
    const kmhIn = +st.speedKmh || 0;
    if (kmhIn !== z.kmhAus) {
      const neu = kmhIn * skala;
      if (Math.abs(neu) < 0.02) {
        vfLpStand(z);
        z.kmhAus = kmhIn;
      } else {
        const alt = z.kmhAus === z.kmhAus ? z.kmhAus * skala : 0;
        if (Math.abs(alt) > 0.5 && neu * alt > 0 && Math.abs(neu - alt) <= 4) {
          const f = neu / alt;
          z.vx *= f; z.vy *= f;
          for (let k = 0; k < 4; k++) z.w[k] *= f;
        } else {
          z.vx = neu; z.vy = 0; z.r = 0; z.delta = 0; z.nachl = 0;
          E.bremse = 0; E.gas = 0;
          z.sx.fill(0); z.sy.fill(0);
          for (let k = 0; k < 4; k++) z.w[k] = neu / W.R[k];
        }
        if (Math.abs(neu - alt) > 4) z.gangNeu = true;
      }
    }

    // Eingaben & Umgebung exakt nach 60d5-librecorsa.js
    const gasIn = Math.max(0, Math.min(1, inputs.throttle || 0));
    const bremsIn = Math.max(0, Math.min(1, inputs.brake || 0));
    const rohLenk = Math.max(-1, Math.min(1, inputs.steering === undefined ? 0 : inputs.steering));
    const u = typeof lenkKennlinie === 'function' ? lenkKennlinie(rohLenk, cfg.steerExpo) : rohLenk;
    const rawAbs = typeof lcAbsStufeLies === 'function' ? lcAbsStufeLies(cfg, st) : 5;
    const rawTc = typeof lcTcStufeLies === 'function' ? lcTcStufeLies(cfg, st) : 5;
    const effHilfen = vfLcEffektivStufen(W.id);
    const absLvl = effHilfen.werkAbs ? rawAbs : effHilfen.abs;
    const tcLvl = effHilfen.werkTc ? rawTc : effHilfen.tc;
    E.abs = absLvl;
    E.tc = tcLvl;
    // v2.1.41: Identische Tankmassen-Formel wie virtuell (vfLpEingabe: max. +6,5 % statt 40-physics.js +30 %),
    // damit Beschleunigung, Bremsweg und Rundenzeiten bei vollem Tank exakt 1:1 zu Virtuell sind.
    const fwEcht = Math.max(0, Math.min(2, cfg.fuelWeightEffect === undefined ? 1 : cfg.fuelWeightEffect));
    E.masse = (1 + 0.065 * fwEcht * Math.max(0, Math.min(1, st.fuelLoad || 0))) * (st.ballastFaktor || 1);
    E.leistung = (st.setupLeistung || 1) * (cfg.accelerationFactor > 0 ? cfg.accelerationFactor : 1) * LC_ECHT_LEISTUNG_FAKTOR;
    E.cw = (st.setupDrag || 1) / Math.pow(st.setupVmax || 1, 3);
    const dreck = (cfg.dirtyAirMax || 0) * Math.max(0, Math.min(2, cfg.dirtyAirEffect || 0)) * Math.max(0, Math.min(1, st.dirtyAir || 0));
    E.luftV = (1 + 0.6 * (st.setupAero || 0)) * Math.max(0.35, 1 - 2.6 * dreck);
    E.luftH = (1 + 1.3 * (st.setupAero || 0)) * (1 - 0.5 * dreck);
    const bias = st.setupBias > 0 ? st.setupBias : (cfg.brakeBias || 0.62);
    E.bremsV = bias > 0.4 && bias < 0.85 ? Math.max(0.55, Math.min(0.76, W.bremsV + (bias - 0.62) * 0.8)) : W.bremsV;
    const bremsSlider = Math.max(0.25, Math.min(2.5, (cfg.brakeDecelBase || 0.72) / 0.72));
    E.bremsK = (1 - (st.brakeFade || 0)) * (1 - (st.brakeKalt || 0)) * (st.setupBremsF || 1) * bremsSlider * LC_ECHT_BREMS_FAKTOR;
    E.grip = cfg.gripScale > 0 ? cfg.gripScale : 1;
    E.nass = (typeof weather !== 'undefined' && weather === 'rain') || E.grip < 0.75;
    E.warm = cfg.tyreEffect > 0;
    if (!E.warm) { z.T.fill(83); z.Tk.fill(83); }
    E.dreck = 1;
    E.schwere = 9.81; E.gx = 0; E.gy = 0; E.sog = 0;
    const vz = (cfg.tyreWearPenalty || 0) * Math.max(0, Math.min(1, cfg.tyreEffect || 0));
    const A4 = st.tyreWear4, mitte = A4 && A4.length === 4 ? (A4[0] + A4[1] + A4[2] + A4[3]) * 0.25 : 0;
    for (let k = 0; k < 4; k++) z.ver[k] = Math.max(0, Math.min(0.6, vz * (mitte + 0.33 * (((A4 && A4[k]) || 0) - mitte))));
    const oelMu = cfg.zevOel > 0 ? Math.max(0.45, 1 - 0.45 * cfg.zevOel) : 1;
    z.mu.fill(oelMu); z.zieh.fill(0); z.zs.fill(0); z.zsV.fill(0);
    if (z.ortNeu) { z.z = 0; z.vz = 0; z.ortNeu = false; }

    // Tempolimit (Boxengasse, Gelb, Abseits) und technischer Hardware-Deckel des echten BLE-Autos
    // (1:50: 4.0 * TACHO_SCALE = 272,5 km/h = 5,45 km/h echt; 1:43: 234,4 km/h; 1:36: 196,2 km/h).
    const vollKmh = lcEchtVollKmh(cfg);
    const echtVmaxMs = vollKmh * skala;
    const revAnteil = inputs.apFaehrt ? 1 : Math.max(0.05, Math.min(1, cfg.reverseTempo === undefined ? 1 : cfg.reverseTempo));
    const limitMs = cfg.speedLimitFactor < 1
      ? (cfg.topSpeedKmh || 4) * cfg.speedLimitFactor * skala
      : (st.driveMode === 'reverse' ? (W.rueck / 3.6) * revAnteil : 1e9);
    const hartDeckel = st.driveMode !== 'reverse' && echtVmaxMs < limitMs;
    E.vMax = Math.min(limitMs, echtVmaxMs);

    const isKey = typeof steerClaim !== 'undefined' && typeof SRC !== 'undefined' && !!steerClaim[SRC.KEY] && engine.spieler === 1;
    const ohneHilfe = cfg.lenkHilfe === false;
    const nSub = Math.max(1, Math.round(safeDt / 0.002));
    const h = safeDt / nSub;
    let maxNutzV = 0, maxNutzH = 0, maxAbs = 0, maxBlock = 0, maxTc = 0;

    const autoRevPedal = st.driveMode === 'reverse' && !!st.brakeRevAuto;
    const effGasIn = autoRevPedal ? bremsIn : gasIn;
    const effBremsIn = autoRevPedal ? gasIn : bremsIn;
    for (let s = 0; s < nSub; s++) {
      let g = effGasIn, b = effBremsIn;
      if (st.driveMode === 'reverse') {
        // Im Rueckwaertsgang: manuell faehrt Gas rueckwaerts, bei Auto-Rueckwaerts (brakeRevAuto) die Bremse.
        if (Math.abs(z.vx) > E.vMax * 0.985) { g = 0; if (Math.abs(z.vx) > E.vMax * 1.01) b = Math.max(b, 0.25); }
      } else if (hartDeckel) {
        // Technischer Vmax-Deckel des echten Autos: volle Beschleunigung bis direkt davor, dann sanft bei 100 % PWM halten.
        if (z.vx > E.vMax * 0.992) {
          const rest = Math.max(0, (E.vMax - z.vx) / (0.008 * E.vMax));
          g = Math.min(g, rest);
        }
      } else if (z.vx > E.vMax * 0.985) {
        g = 0;
        const boxAnfLc = typeof pitBoxEinfahrtThrottleDeckel === 'function' && pitBoxEinfahrtThrottleDeckel() < 1;
        if (z.vx > E.vMax * 1.01) b = Math.max(b, Math.min(boxAnfLc ? 0.58 : 0.28, (z.vx / E.vMax - 1) * (boxAnfLc ? 8 : 5)));
      }
      E.gas += Math.max(-h * LC_ECHT_GAS_AB, Math.min(h * LC_ECHT_GAS_AUF, g - E.gas));
      E.bremse += Math.max(-h * LC_ECHT_BREMS_AB, Math.min(h * LC_ECHT_BREMS_AUF, b - E.bremse));
      if (g < 0.02 && b < 0.14 && st.driveMode !== 'neutral' && Math.abs(z.vx) < 1.1) E.bremse = Math.max(E.bremse, 0.14);

      vfLpGetriebe(z, E, st, engine, h);
      vfLpLenkung(z, u, E, isKey, h, ohneHilfe);
      vfLpSchritt(z, E, h);
      if (hartDeckel && z.vx > E.vMax) {
        z.vx = E.vMax;
        for (let k = 0; k < 4; k++) if (z.w[k] * W.R[k] > E.vMax) z.w[k] = E.vMax / W.R[k];
      }

      // Ohne Schalter "Uebersteuern" bleibt das Heck sicher eingefangen (kein unkontrollierter Dreher auf der Bahn),
      // wobei die Ziel-Gierrate strikt am realen Reifen- und Abtriebslimit bleibt (nie unphysikalische rKin bei Hochtempo).
      if (!cfg.pacejkaUebersteuern && !cfg.zevOel && z.vx > 4) {
        const beta = Math.atan2(z.vy, z.vx);
        if (Math.abs(beta) > 0.13) {
          z.vy *= Math.max(0, 1 - 14 * h);
          const rMax = ((W.gQuer || 1.6) + (W.gQuerV || 1.6e-4) * z.vx * z.vx) * 9.81 * Math.min(1, E.grip) / z.vx;
          const rKin = Math.max(-rMax, Math.min(rMax, Math.tan(z.delta) * z.vx / W.l));
          z.r += (rKin - z.r) * Math.min(1, 8 * h);
        }
      }
      if (z.nutzV > maxNutzV) maxNutzV = z.nutzV;
      if (z.nutzH > maxNutzH) maxNutzH = z.nutzH;
      if (z.absZeit > maxAbs) maxAbs = z.absZeit;
      if (z.blockV > maxBlock) maxBlock = z.blockV;
      if (z.tcAn > maxTc) maxTc = z.tcAn;
      z.takt++;
    }

    // Zustand an App, Cockpit, Ton, Telemetrie, Rumble & DualSense zurueckschreiben
    const v = Math.hypot(z.vx, z.vy);
    const steht = v < 0.06 && effGasIn < 0.02;
    st.speedKmh = z.kmhAus = steht ? 0 : (E.rueck ? -v : v) / skala;
    st.virtualSpeed = Math.abs(st.speedKmh) / (cfg.topSpeedKmh || 4);
    if (!E.leer && !E.rueck) st.currentGear = z.gang;
    z.gangAus = E.leer || E.rueck ? -9 : st.currentGear;
    const nRpm = Math.max(VF_LP_NLEER, Math.min(VF_LP_NMAX, z.n));
    const rf = (nRpm - VF_LP_NLEER) / (VF_LP_NMAX - VF_LP_NLEER);
    st.rpm = IDLE_RPM + rf * (REDLINE_RPM - IDLE_RPM);
    st.rpmFrac = rf;
    if (E.leer) st.neutralRpm = rf;
    st.isShifting = z.sPh > 0;
    st.shiftLeft = 0;
    st.onLimiter = !!z.begr;
    st.engineLoad = z.sPh === 1 ? (z.sR < 0 ? 0.55 : 0) : z.last * (1 - z.tcC) * (z.begr ? 0.3 : 1);
    st.gLong = st.gLongV = Math.max(-1.6, Math.min(1.6, z.ax / 15));
    st.gLat = Math.max(-1, Math.min(1, z.ay / Math.max(1, (W.gQuer || 1.6) * 9.81)));
    st.latUse = Math.min(1, Math.max(maxNutzV, maxNutzH));
    st.yawRate = z.r;
    const fzSum = Math.max(100, z.fz[0] + z.fz[1] + z.fz[2] + z.fz[3]);
    st.loadFront = Math.max(0.08, Math.min(0.92, (z.fz[0] + z.fz[1]) / fzSum));
    if (st.load4 && st.load4.length === 4) {
      for (let k = 0; k < 4; k++) st.load4[k] = z.fz[k] / fzSum * 4;
    }
    if (st.tyreTemp4 && st.tyreTemp4.length === 4) {
      for (let k = 0; k < 4; k++) st.tyreTemp4[k] = z.rad[k].temp;
      st.tyreTempC = (z.rad[0].temp + z.rad[1].temp + z.rad[2].temp + z.rad[3].temp) * 0.25;
      st.tyreGrip = vfLcTempGriff(st.tyreTempC);
    }

    st.lcAutoId = W.id || '';
    st.lcAbsLvl = absLvl;
    st.lcTcLvl = tcLvl;
    st.lcAbsAn = maxAbs;
    st.lcAbsPh = maxAbs > 0.04 ? (((st.lcAbsPh || 0) + safeDt * 14) % 1) : 0;
    st.lcRadBlock = maxBlock;
    st.lcTcAn = maxTc;
    st.lcTcCut = z.tcC;
    st.lcTcPh = maxTc > 0.03 ? (((st.lcTcPh || 0) + safeDt * 23) % 1) : 0;
    st.lcNick = Math.max(-1, Math.min(1, z.ni * 20));
    st.absActive = absLvl > 0 && maxAbs > 0.08;
    if (st.absActive) {
      const now = Date.now();
      if (now - st.lastAbsRumble > 72) {
        st.lastAbsRumble = now;
        engine.ruck(0.16 + 0.14 * maxAbs, 0.08, 55, 'abs');
      }
    }

    const maxGrad = typeof STEER_MAX_DEG === 'number' ? STEER_MAX_DEG : 45;
    const lock = Math.min(maxGrad, W.lenk) * Math.PI / 180;
    st.dampedSteering = Math.max(-1, Math.min(1, z.delta / lock));
    st.pacNutzV = maxNutzV;
    st.pacNutzH = maxNutzH;
    const wirkV = (rho) => (rho <= 1 ? 1 : vfLpKurve(rho, W.abV, W.wV) / rho);
    const zielU = maxNutzV <= 1 ? 1 : ((!ohneHilfe && maxBlock < 0.15) ? (1 / maxNutzV) : wirkV(maxNutzV));
    st.pacUnter = zielU;
    const betaEnd = z.vx > 4 ? Math.atan2(z.vy, z.vx) : 0;
    const ueberAn = !!(cfg.pacejkaUebersteuern || cfg.zevOel > 0);
    if (ueberAn && maxNutzH > 1.02 && Math.abs(betaEnd) > 0.04) {
      st.pacUeber = Math.min(cfg.pacejkaUeberMax || 0.35, Math.abs(betaEnd) * 1.4);
      st.pacRichtung = Math.sign(z.r || u || st.pacRichtung);
      st.pacLeistung = gasIn > 0.4;
      st.pacZustand = 'ueber';
    } else {
      st.pacUeber = 0;
      st.pacLeistung = false;
      st.pacZustand = maxNutzV > 1.02 ? 'unter' : '';
      if (!st.pacZustand) st.pacRichtung = 0;
    }

    // Exakte 1:M-Bahngeschwindigkeit -> BLE motorPWM (1:50: 4.0 * TACHO_SCALE = 272.5 km/h = 5.45 km/h echt)
    let output;
    if (E.rueck) {
      output = -Math.min(cfg.reverseOutputSpan, Math.abs(st.speedKmh) / vollKmh);
      if (effGasIn > 0.02 && !(effBremsIn > 0.02)) output = Math.min(output, -cfg.minMoveThrottle * effGasIn * cfg.reverseOutputSpan);
      output = Math.max(-cfg.reverseOutputSpan, Math.min(0, output));
    } else {
      output = Math.min(1, Math.max(0, st.speedKmh) / vollKmh);
      if (gasIn > 0.02 && !E.leer) output = Math.max(output, cfg.minMoveThrottle * gasIn);
      if (gasIn <= 0.02 && Math.abs(st.speedKmh) < cfg.crawlCutoffKmh && v < 2.0) output = 0;
    }

    // Kalibrierte physikalische 1:M-Kurvenkruemmung -> BLE servoAngle (v2.1.41)
    //  - Im Mitlenken-Modus ('quer'/'voll') bedeutet Byte 7 die gewuenschte QUERLAGE (-1..+1), keinen Radwinkel.
    //  - In Selbststeuern ('aus'): reale Bahn-Kruemmung kappa_bahn = M * (z.r / v) ueber den Radstand des
    //    Carrera-Hybrid-Autos (5,4 cm) und die inverse CH-Servo-/Firmware-Kennlinie (lcEchtServoAusWinkel)
    //    auf Byte 7 abgebildet. Untersteuern, ABS=0-Blockieren, Reifengrip, Abtrieb, Fahrzeugunterschiede
    //    und Massstab (1:50/1:43/1:36) kommen unmittelbar aus dem 4-Rad-Modell (z.r & z.delta).
    const trim = (cfg.steerResponse || 3.0) / 3.0;
    const zug = (st.tyrePull || 0) * Math.min(1, Math.abs(st.speedKmh) / (cfg.topSpeedKmh * 0.15));
    const lcAuto = (typeof physEngine !== 'undefined' && engine === physEngine)
      ? (typeof playerCar !== 'undefined' ? playerCar : null)
      : (typeof zusatzPlaetze === 'function' ? ((zusatzPlaetze().find((z) => z && z.motor === engine) || {}).car || null) : null);
    const fhJetzt = typeof fahrhilfeModusVon === 'function'
      ? fahrhilfeModusVon(lcAuto)
      : (typeof fahrhilfeModus === 'string' ? fahrhilfeModus : 'aus');
    const istEchtQuer = (fhJetzt === 'quer' || fhJetzt === 'voll')
      && !(typeof vfAktiv === 'function' && vfAktiv());
    let servoOut;
    if (istEchtQuer) {
      servoOut = u + zug * 0.4;
    } else {
      const M = lcEchtMassstab(cfg);
      const vAbs = Math.hypot(z.vx, z.vy);
      const tanKin = (LC_CH_RADSTAND_M * M / Math.max(1.5, W.l)) * Math.tan(z.delta);
      const tanDyn = vAbs > 0.25 ? (LC_CH_RADSTAND_M * M * z.r / vAbs) : tanKin;
      const dynBlend = Math.max(0, Math.min(1, (vAbs - 0.8) / 1.2));
      let tanBahn = E.rueck ? tanKin : (tanKin + (tanDyn - tanKin) * dynBlend);
      if (!ueberAn) {
        if (Math.abs(u) < 0.03) tanBahn = 0;
        else if (u !== 0 && tanBahn * u < 0) tanBahn = 0;
      }
      const deltaBahn = Math.atan(tanBahn);
      const vFloorMs = E.rueck ? 0 : (vAbs / M);
      servoOut = lcEchtServoAusWinkel(deltaBahn, vFloorMs) * trim + zug;
    }
    engine.outputs.servoAngle = Math.max(-1, Math.min(1, servoOut));
    engine.outputs.motorPWM = Math.max(-1, Math.min(1, output));
    engine.outputs.lights.head = !!inputs.headlights;
    engine.outputs.lights.brake = !E.rueck && bremsIn > 0.02;
    return engine.outputs;
  }
