  // =========================================================================
  // Die Fahrphysik
  // =========================================================================
  // Eine Klasse, keine Abhaengigkeit nach draussen ausser REAL_SCALE, clamp,
  // CONTROL_SEND_INTERVAL_MS und den Ton-Attrappen. Reibkreis, Gewichtsverlagerung mit
  // zwei Zeitkonstanten, Gaenge, Reifentemperatur, Ausrollen aus drei Anteilen.
  //
  // Alle Zahlen sind an reale Groessen gebunden statt an 0..1-Einheiten, damit man
  // ueber sie reden kann: km/h, Sekunden, Prozent. Wer eine aendert, sollte die
  // Kalibrierung danach nachrechnen lassen (calibrateAccel).

  // Der volle Lenkausschlag, mechanisch. Eine KONSTANTE und kein Konfigurationsfeld: sie
  // ist die Bedeutung von servoAngle = 1 und nichts, woran man dreht.
  const STEER_MAX_DEG = 45;

  // ---- Die Gaskennlinie -----------------------------------------------------------
  //
  // x hoch gamma, und die Familie ist mit Absicht gewaehlt: die Enden liegen fuer JEDES
  // gamma fest - 0 hoch g ist 0, 1 hoch g ist 1 -, es braucht also keine Klemme und keine
  // Pruefung. Eine Kurve mit Stuetzpunkten koennte die Zusicherung "0 bleibt 0, Vollgas
  // bleibt Vollgas" verletzen, diese kann es nicht.
  //
  // gamma > 1 streckt den unteren Bereich (mehr Weg fuer wenig Gas), gamma < 1 macht ihn
  // spitzer. 1 ist die Gerade und bitgleich zum Verhalten vor v0.5.10.
  // EINE FORMEL FUER ALLE DREI KENNLINIEN (Gas, Bremse, Lenkung): x hoch g, mit dem
  // Vorzeichen getrennt, weil ein negativer Betrag hoch einem nicht-ganzen Exponenten NaN
  // waere. GEFRAGT: "warum sind die Kurven bei Lenkkennlinie und Gaskennlinie nicht
  // dieselben mathematischen Formeln?" - sie waren es schon, nur als zwei Abschriften.
  // Jetzt steht die Rechnung einmal; die zwei Namen sagen nur noch den Wertebereich.
  function kennlinie(x, g) {
    if (!(g > 0) || g === 1) return x;
    return Math.sign(x) * Math.pow(Math.abs(x), g);
  }
  function gasKennlinie(x, gamma) {
    return kennlinie(Math.max(0, Math.min(1, x)), gamma);
  }
  function lenkKennlinie(x, expo) {
    return kennlinie(Math.max(-1, Math.min(1, x)), expo);
  }

  // Die Nickgrenzen, GERECHNET aus der statischen Achslast und dem Verlagerungsanteil.
  //
  // Als Funktionen und nicht als Konfigurationsfelder: ein Feld muesste nach jeder Aenderung
  // der statischen Achslast nachgezogen werden, und ein Wert, den man nachziehen muss, ist
  // die Einladung, es zu vergessen. Zwei Leser gibt es im ganzen Programm.
  //
  // Sie sind ausdruecklich NICHT gedeckelt: bei 39:61 ergibt onPower 0,09, und das ist
  // richtig - ein Heckmotor hat unter Vollgas fast keine Vorderachslast mehr. Ein Deckel
  // waere eine erfundene Grenze.
  // ============================== FAHRZEUGLAYOUTS ==============================
  //
  // Fuenf Eintraege: die GT3-Klasse mit ihren drei Motorlagen und ein Formel-1-Monoposto.
  //
  // WARUM DREI GT3 UND NICHT DREI KLASSEN, und das ist wichtiger als es klingt: die drei
  // unterscheiden sich NUR in Achslast, Radstand und Traegheitsmoment, waehrend Leistung,
  // Reifen und Bremse dieselben bleiben. Genau deshalb zeigt der Vergleich, was die MOTORLAGE
  // macht - und nicht, was eine andere Klasse macht.
  //
  // DIE ZAHLEN SIND SCHAETZUNGEN aus der Fahrzeugklasse und keine Messungen. Die drei
  // GT3-Werte stehen so schon in der Doku und sind uebernommen statt neu erfunden. Am
  // unsichersten ist das Traegheitsmoment des F1-Autos. Die App kann keine Gierrate messen,
  // also pruefbar ist die innere Widerspruchsfreiheit und nicht die Uebereinstimmung mit dem
  // echten Auto.
  //
  // NEUTRAL IST DIE VORGABE und reproduziert das bisherige Verhalten genau - die Aenderung
  // ist damit rein additiv, und ein Selbsttest beweist es.
  const LAYOUTS = {
    neutral: { label: 'Neutral, kalibriert', vorn: 0.50, radstand: 2.60, iz: 2000 },
    gt3front: { label: 'GT-Cup, Frontmotor \u2013 Bavaria B4 Cup', vorn: 0.50, radstand: 2.85, iz: 2500 },
    gt3mid: { label: 'GT-Cup, Mittelmotor \u2013 Cavallo V6 Cup', vorn: 0.44, radstand: 2.60, iz: 1800 },
    gt3rear: { label: 'GT-Cup, Heckmotor \u2013 Boxer 990 Cup', vorn: 0.39, radstand: 2.50, iz: 2200 },
    f1: { label: 'Formel-Monoposto', vorn: 0.45, radstand: 3.60, iz: 1000 },
  };
  // Der Bezug, an dem die Lenkgeschwindigkeit haengt: bei diesem Traegheitsmoment gilt genau
  // der kalibrierte Wert.
  const IZ_REF = 2000;
  const STEER_RATE_REF = 6.0;

  // Die kalibrierte Vorgabe fuer das Lenkansprechen. Sie ist der Bezug fuer die Anzeige,
  // damit dort 100 % steht, wo der Wert hingehoert - und nicht 200 %.
  //
  // SIE STEHT HIER UND NICHT MEHR IN 50-drive.js, und das ist eine Zusammenlegung: dort war
  // sie ein zweites Mal deklariert, und seit die Lenkdaempfung sie ebenfalls braucht, waeren
  // es zwei Orte fuer eine Zahl gewesen. Diese Datei ist die FRUEHERE, ein const hier ist
  // also aus 50-drive.js zur Aufbauzeit lesbar - die umgekehrte Richtung ist die temporale
  // Todeszone, gegen die der Kommentar dort argumentiert, und sie bleibt gemieden.
  const STEER_RESP_REF = 2.0;
  // Bezug der Lenkansprechen-Trimmung im neuen Weg (steerVoll gesetzt): bei diesem Wert, der
  // Vorgabe des Reglers, liegt der volle Einschlag genau bei "Voller Einschlag bei". Darueber
  // kommt er frueher, darunter nie ganz.
  const STEER_VOLL_BEZUG = 3.0;
  // Der eine Rechenweg fuer Physik, Plot und Live-Punkt: Stick -> Anteil des vollen Servo-
  // ausschlags, bei vollem Grip und im Stand. s = sign(x) * min(1, (|x|/voll)^e) mal Trimmung.
  function lenkVollAnteil(x, voll, expo, resp) {
    const a = Math.min(1, Math.abs(Math.max(-1, Math.min(1, x))) / Math.max(0.05, voll));
    const s = Math.sign(x) * (expo > 0 && expo !== 1 ? Math.pow(a, expo) : a);
    return Math.max(-1, Math.min(1, s * (resp || STEER_VOLL_BEZUG) / STEER_VOLL_BEZUG));
  }

  // ---- LENKDAEMPFUNG: WIE LANGE VON NULL BIS ZUM VOLLEN AUSSCHLAG ---------------------
  //
  // In Millisekunden, weil das die Groesse ist, die man ausprobieren und vergleichen kann.
  // Vorher hiess sie steerRatePerS und war "Anschlag je Sekunde" - eine Zahl, die kein
  // Regler zeigte und die zusaetzlich mit steerResponse multipliziert wurde. Damit hing die
  // Zeit an zwei Reglern, und keiner von beiden sagte sie.
  //
  // EINE ABSICHTLICHE ABKUERZUNG, und sie gehoert benannt: das ist die Geschwindigkeit des
  // SERVOS und keine Eigenschaft der Fahrzeugmasse. Das Auto rutscht in echt nicht, also
  // gibt es keinen anderen Kanal, ueber den "antwortet schneller" ueberhaupt ausdrueckbar
  // waere. Das ist keine Aussage ueber die Servohardware, sondern die einzige Stelle, an der
  // ein kleines Traegheitsmoment sich zeigen kann.
  //
  // GEDECKELT auf 56 bis 125 ms (das sind die alten 9 bis 4 je Sekunde): ohne Deckel gaebe
  // ein F1-Traegheitsmoment von 1000 den doppelten Wert, und eine Lenkung, die in einem
  // Achtel Sekunde am Anschlag ist, ist kein Fahrzeugverhalten mehr, sondern ein Sprung.
  function steerDaempfungFor(iz) {
    const rate = Math.max(4, Math.min(9, STEER_RATE_REF * (IZ_REF / Math.max(1, iz))));
    return Math.round(1000 / (rate * STEER_RESP_REF));
  }

  // Der Bezug fuer den absoluten Achslastanteil: bei dieser statischen Achslast ist der
  // Faktor genau 1, also die kalibrierte Fassung.
  const FRONT_AXLE_REF = 0.5;

  const loadOnPower = (cfg) => cfg.loadFrontStatic - cfg.transferK;
  const loadOnBrake = (cfg) => cfg.loadFrontStatic + cfg.transferK;

  // ---- Magic Formula, normiert (Pacejka & Bakker 1992) --------------------------------
  // y(u) = sin(C*atan(B*u - E*(B*u - atan(B*u)))). pacB sucht das B, bei dem der Scheitel
  // genau bei u = 1 liegt: dort ist C*atan(...) = pi/2. Das Innere steigt fuer E < 1
  // monoton mit B, deshalb reicht eine Halbierung. Einmal je (C, E) gerechnet.
  function pacY(u, B, C, E) {
    const bu = B * u;
    return Math.sin(C * Math.atan(bu - E * (bu - Math.atan(bu))));
  }
  const pacBCache = {};
  // v1.5.101 (H1): wo die Reifenkurve pacY(u) ihren Scheitel hat (Ausnutzung u), je Form einmal gesucht.
  const pacScheitelCache = {};
  function pacScheitel(B, C, E) {
    const key = B + '|' + C + '|' + E;
    if (pacScheitelCache[key] !== undefined) return pacScheitelCache[key];
    let bestU = 1, bestY = -1;
    for (let u = 0.5; u <= 4; u += 0.005) { const y = pacY(u, B, C, E); if (y > bestY) { bestY = y; bestU = u; } }
    pacScheitelCache[key] = Math.max(1, bestU);
    return pacScheitelCache[key];
  }
  // v1.5.101 (H1): S-Kurve fuer den Lenkwunsch. Gedaempfte Feder zweiter Ordnung (kritisch, omega LC_S_OMEGA) in
  // festen 2-ms-Schritten: der Einschlag laeuft weich an, schnell durch und weich aus, ohne Ueberschwingen.
  // v2.0.32: optionales omega fuer schnelleres Rueckstellen/Gegenlenken in LibreCorsa (Vorgabe bleibt LC_S_OMEGA).
  const LC_S_OMEGA = 26;
  function lcSKurve(st, ziel, dt, omega) {
    if (st.lcS === undefined) { st.lcS = ziel; st.lcV = 0; }
    const w = omega > 0 ? omega : LC_S_OMEGA;
    const n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n;
    for (let i = 0; i < n; i++) {
      st.lcV += (w * w * (ziel - st.lcS) - 2 * w * st.lcV) * h;
      st.lcS += st.lcV * h;
    }
    st.lcS = Math.max(-1, Math.min(1, st.lcS));
    return st.lcS;
  }
  // v2.0.32: ACC / Pirelli-DHE Verbundschlupf-Reifenkurve & Regler-Tabellen fuer Echt-Auto LibreCorsa
  // (angelehnt an 60d5-librecorsa.js). Wirken ausschliesslich bei cfg.gran && cfg.granArt === 'librecorsa'.
  const LC_LP_C = 1.65, LC_LP_B = Math.tan(Math.PI / (2 * 1.65));
  const LC_LP_ABS = [0, 1.62, 1.44, 1.28, 1.14, 1.01, 0.90, 0.80, 0.70, 0.61, 0.53];
  const LC_LP_TC  = [0, 1.70, 1.46, 1.26, 1.09, 0.95, 0.84, 0.74, 0.65, 0.56, 0.48];
  function lcLpKurve(rho, ab, w) {
    if (!(rho > 0)) return 0;
    if (rho <= 1) return Math.sin(LC_LP_C * Math.atan(LC_LP_B * rho));
    const x = (rho - 1) * (rho - 1);
    return Math.max(0.25, 1 - ab * x / (x + w));
  }
  // GT3-Reifenfenster (74..92 °C um optC - 2 = 83 °C): kalt berechenbarer Schlupf, im Fenster starker Biss, ueberhitzt Fading.
  function lcTempGriff(T, optC) {
    const opt = (Number.isFinite(optC) ? optC : 85) - 2;
    const lo = opt - 9, hi = opt + 9;
    if (T < lo) return Math.max(0.76, 1 - 0.0044 * (lo - T));
    if (T <= hi) { const d = (T - opt) / 8.5; return 1 + 0.045 * Math.exp(-d * d); }
    return Math.max(0.76, 1 - 0.0068 * (T - hi));
  }
  function lcAbsStufeLies(cfg, st) {
    if (st && typeof st.lcAbsStufe === 'number' && Number.isFinite(st.lcAbsStufe) && st.lcAbsStufe >= 0) {
      return Math.max(0, Math.min(10, Math.round(st.lcAbsStufe)));
    }
    const sa = st ? st.setupAbs : -1;
    if (typeof sa === 'number' && Number.isFinite(sa) && sa >= 0) {
      if (sa === 0) return 0;
      if (sa < 1) return Math.max(1, Math.min(10, Math.round((sa / 0.85) * 10)));
      return Math.max(1, Math.min(10, Math.round(sa)));
    }
    const c = cfg ? cfg.lcAbsStufe : undefined;
    if (typeof c === 'number' && Number.isFinite(c) && c >= 0) return Math.max(0, Math.min(10, Math.round(c)));
    return (cfg && cfg.granAbs > 0) ? Math.max(1, Math.min(10, Math.round((cfg.granAbs / 0.85) * 10))) : 0;
  }
  function lcTcStufeLies(cfg, st) {
    if (st && typeof st.lcTcStufe === 'number' && Number.isFinite(st.lcTcStufe) && st.lcTcStufe >= 0) {
      return Math.max(0, Math.min(10, Math.round(st.lcTcStufe)));
    }
    const stc = st ? st.setupTc : 0;
    if (typeof stc === 'number' && Number.isFinite(stc) && stc > 0) {
      if (stc <= 1) return Math.max(1, Math.min(10, Math.round(stc * 10)));
      return Math.max(1, Math.min(10, Math.round(stc)));
    }
    const c = cfg ? cfg.lcTcStufe : undefined;
    if (typeof c === 'number' && Number.isFinite(c) && c >= 0) return Math.max(0, Math.min(10, Math.round(c)));
    return 5;
  }
  // v1.1.3: stetige Lenkabschwaechung unter Gas fuer Pacejka (siehe config pacGasMax). g ist die
  // Laengsausnutzung (0..1); der Regler throttleSteerRelief skaliert: 75 % = Vorgabe, 0 % = vierfach,
  // 100 % = keine.
  function pacGasFaktor(cfg, longUse) {
    const g = Math.max(0, Math.min(1, longUse || 0));
    const staerke = cfg.pacGasMax * Math.max(0, 1 - cfg.throttleSteerRelief) / 0.25;
    return Math.max(0.5, 1 - staerke * Math.pow(g, cfg.pacGasExp));
  }
  function pacB(C, E) {
    const key = C + '|' + E;
    if (pacBCache[key]) return pacBCache[key];
    const ziel = Math.tan(Math.PI / (2 * C));
    let lo = 0.01, hi = 50;
    for (let i = 0; i < 60; i++) {
      const b = (lo + hi) / 2;
      if (b - E * (b - Math.atan(b)) < ziel) lo = b; else hi = b;
    }
    return (pacBCache[key] = (lo + hi) / 2);
  }

  // ---- KLUGE AUTOMATIK (v1.8.136) --------------------------------------------------------------------------------------
  // BESTELLT (09.12.2026): "Also look at automatic gears. When I drive in the librecorsa or gt3 modes (virtual) and brake
  // in sixth, the car doesn't shift down but tries to accelerate with very low RPMs. When you checked and potentially
  // revised this, also check the automatic gear shifting for real cars."
  // Gemessen (virtuell, LibreCorsa GT3 mit der Vorgabe Pacejka, pruef/probe_gang.py, Vollbremsung aus dem 5. Gang bei
  // 208 km/h): die Automatik kannte nur "Drehzahl unter downshiftRpm (4200)", also einen Motor kurz vor dem Abwuergen.
  // Sie blieb im 5. bis 106 km/h, im 4. bis 88, im 3. bis 70 und stand nach der Bremsung bei 51 km/h im 2. Gang mit
  // 4249 U/min; das Gas danach zog dort mit Moment 0,69 statt 0,96 (1. Gang, 6550 U/min). Aus dem 6. bleibt sie bis
  // 136 km/h drin (4200 U/min). Das echte Fahren rechnet mit derselben Klasse, hatte also denselben Fehler.
  // Zwei Regeln dazu, beide nur ausserhalb der Schaltpause (isShifting, shiftMs) und beide mit Abstand zur
  // Hochschaltdrehzahl, damit nichts pendelt:
  //   Bremsen (Bremse > 2 %): herunter, sobald der naechstkleinere Gang hoechstens bremsAnteil * upshiftRpm dreht
  //     (GT3 7480). Beim Anbremsen bleibt die Drehzahl damit zwischen rund 4750 und 7480, und am Kurvenausgang liegt der
  //     passende Gang an. Hochschalten braucht Gas und 8800 U/min, also kein Hin und Her.
  //   Kickdown (Gas > kickGas, keine Bremse): unter kickRpm (Spitzenmoment) einen Gang herunter, wenn der kleinere Gang
  //     hoechstens upshiftRpm - kickAbstand dreht (GT3 7800). Direkt nach einem Hochschalten dreht der kleinere Gang genau
  //     upshiftRpm, also nie ein Kickdown nach dem Hochschalten; Vollgas-Beschleunigung schaltet wie bisher.
  //   Ausrollen ohne Pedal bleibt bei der alten Regel: die Motorbremse haengt am Gang, das Ausrollen soll bleiben.
  // Ab Werk AUS (config.autoKlug), damit jede frische Instanz (NPCs, Ghosts, Zeitmodelle, die Fingerabdruecke der
  // bitgleich-Tests) wie bisher schaltet; die Fahrerautos schalten sie in 50-drive.js ein.
  const AUTO_KLUG = { bremsAnteil: 0.85, kickGas: 0.5, kickRpm: 6200, kickAbstand: 1000 };
  // Eine Entscheidung, rein aus Zahlen (auch fuer das Drift-Getriebe in 60d-virtuell.js): r = Drehzahl im Gang, rU = im
  // naechstkleineren, up = Hochschaltdrehzahl. true = einen Gang herunter.
  function autoKlugRunter(r, rU, up, gas, bremse) {
    if (bremse > 0.02) return rU <= AUTO_KLUG.bremsAnteil * up;
    return gas > AUTO_KLUG.kickGas && r < AUTO_KLUG.kickRpm && rU <= up - AUTO_KLUG.kickAbstand;
  }

  class CarreraPhysicsEngine {
    constructor() {
      // ---- WEM GEHOERT DIESE INSTANZ? --------------------------------------------------
      //
      // GEMELDET: "Gamepad 2 hat nichts zu tun, vibriert aber mit, wenn Gamepad 1
      // vibriert." Der Befund liegt hier: seit es physEngine2 gibt, laufen die Meldungen
      // des Getriebes fuer BEIDE Autos durch dieselben drei globalen Wege - showHudToast
      // (ein Band), padRumble (bis v0.6.44 alle Pads) und playShiftSound (eine Stimme).
      // Ein Schaltvorgang von Auto 2 schrieb damit "1. Gang" in das Band von Spieler 1 und
      // ruettelte dessen Pad.
      //
      // Die Nummer steht auf der INSTANZ und ausdruecklich nicht in config: config wird
      // beim Anschalten des Modus von Auto 1 nach Auto 2 KOPIERT
      // (physEngine2Abgleichen in 50-drive.js), und die Besitzernummer mitzukopieren waere
      // genau der Fehler, den dieses Feld behebt. Ausserhalb von config kann das nicht
      // passieren.
      this.spieler = 1;
      this.config = {
        accelerationFactor: 1.0, // fine-tune multiplier on top of the calibrated scale
        // Von null bis zum vollen Ausschlag, in Millisekunden. 83 ist NICHT gewaehlt,
        // sondern der bisherige Wert nachgerechnet: 6,0 Anschlag/s mal dem kalibrierten
        // Lenkansprechen 2,0 sind 12 Anschlaege je Sekunde, also 83 ms. Damit faehrt die
        // App mit der Vorgabe genauso wie vorher.
        steerDaempfungMs: Math.round(1000 / (STEER_RATE_REF * STEER_RESP_REF)),
        // v0.7.9 hatte dies BESTELLT: "Standard beim lenken etwas unempfindlicher bei
        // wenig input", und hob die Vorgabe von 1.15 auf 1.3 an. GEMELDET danach:
        // "beim gas geben ist die Lenkung jetzt extrem schwach... mach es so wie in
        // v0.6.xx" - genau der Bereich, den ein hoeherer Exponent am staerksten trifft,
        // ist KLEINER Lenkausschlag (bei x=0,2 kostet 1.3 statt 1.15 rund ein Viertel
        // Ausschlag, bei vollem Lock 1 kein Unterschied), und kleine Korrekturen beim
        // Herausbeschleunigen sind genau das. Zurueckgesetzt auf 1.15, wie vor v0.7.9 -
        // der Regler #setting-steer-expo bleibt, wer will, stellt haerter selbst ein.
        steerExpo: 1.15,
        // VOLLER EINSCHLAG BEI (v0.8.40). BESTELLT: "Lenkkennlinie so wie Gas/Bremse, nur in
        // beide Richtungen. Ich will es linear einstellen koennen, aber auch, wann 100 %
        // gelenkt wird (idealerweise nicht ab 50 % Input)." Anteil des Stickwegs, bei dem der
        // volle Servoausschlag erreicht ist. null = der alte Weg (Kennlinie mal Lenkansprechen
        // mal Kalibrierung), bitgleich wie vorher - das haelt der Fingerabdruck-Test fest. Das
        // Markup setzt 0,9, siehe #setting-steer-voll.
        steerVoll: null,
        // Der volle Lenkausschlag ist MECHANISCH 45 Grad. Das stand nirgends, und damit
        // war steerResponse eine Zahl ohne Einheit: der Regler ging von 0,5 bis 3,0, und
        // was 2,0 bedeutete, wusste nur die Kalibrierung. Jetzt ist die Groesse im Modell,
        // die Anzeige rechnet in Grad, und der volle Ausschlag ist der Bezug.
        //
        // Der Wert steht als Konstante STEER_MAX_DEG oben in dieser Datei und NICHT in
        // config: er ist Dokumentation und keine Stellschraube, und ein Feld in config,
        // an dem man ohne Wirkung drehen kann, ist genau die Falle, die loadGain und
        // ghostCfg.lineModel schon einmal gestellt haben.
        //
        // servoAngle bleibt normiert (-1 .. 1) - das Protokoll kennt nur Byte 7 als
        // int8, und eine Umrechnung in Grad und zurueck waere ein Rundungsfehler ohne
        // Gegenwert. Die 45 Grad sind die BEDEUTUNG von 1,0, nicht seine Einheit.
        // ---- 3,0 = 150 PROZENT, und die zwei Zahlen sind nicht dieselbe Groesse ----
        //
        // Der Regler zeigt PROZENT, das Modell fuehrt einen FAKTOR: steerRespPct() rechnet
        // v / STEER_RESP_REF * 100 mit REF = 2,0. Die bestellten 150 Prozent sind also 3,0
        // und nicht 1,5 - hier stand eine Fassung lang 2,5 mit einem Kommentar, der 150
        // Prozent behauptete. Das waren 125.
        //
        // Gelesen wird ohnehin der Regler: die Schleife in 50-drive.js ruft apply() schon
        // beim Aufbau, das Markup gewinnt. Dieses Literal steht trotzdem richtig da, weil
        // ein Vorgabewert, der etwas anderes sagt als das Bedienelement, die naechste
        // halbe Stunde Suche ist.
        steerResponse: 3.0,      // live trim on the D-pad, 0.5 .. 3.0 in 10% steps.
        speedSteerReduction: 0.35, // and only weighted by gear, see update()
        autoShift: true,  // Automatik als Standard
        // v1.8.136: kluge Automatik (AUTO_KLUG oben): beim Bremsen frueh herunter, Kickdown beim Gasgeben. Ab Werk aus,
        // 50-drive.js schaltet sie fuer die Fahrerautos ein.
        autoKlug: false,

        // Anchored to real-world numbers instead of abstract 0..1 units, so the feel can
        // be reasoned about: the car tops out around 4 km/h and should take about 3s to
        // get there. Speed is simulated in km/h and the throttle byte is derived from it
        // (see update()), which is what stops the car slamming to full power instantly.
        topSpeedKmh: 4.0,

        // ---- Calibration anchor ----
        // Anchored on 0 -> 100 km/h AS DISPLAYED, because that is the figure everyone
        // actually quotes and judges. The old anchor was "0 -> half of top speed in
        // halfSpeedTimeS", which sounds neutral but hid the problem: 3.0 s to half of
        // A top speed picked as 285 worked out to 0-100 in about 2.2 s, quicker than any real
        // GT3, and the car duly felt far too fast.
        // The display multiplies simulated speed by REAL_SCALE, so 100
        // displayed km/h is the internal speed below. Written as a literal expression
        // rather than referencing REAL_SCALE: that const is declared far below this class
        // and the constructor already calls calibrateAccel(), so reading it from here
        // would be a temporal-dead-zone crash during load.
        launchAnchorKmh: 100 / REAL_SCALE,  // 1.4035 internal = 100 displayed
        // 1.95 und nicht 3.1, obwohl 3.1 der Sollwert ist: dieser Anker wird von
        // calibrateAccel gegen das VEREINFACHTE Modell (thrustAt/resistAt) geloest, und die
        // Fahrt laeuft durch update(). Gemessen sind das 46 % Unterschied - mit Anker 3.2
        // brauchte update() 4,46 s auf 100. Der Anker ist damit keine Zeitangabe mehr,
        // sondern eine Stellschraube, und der Sollwert steht dort, wo er hingehoert: in der
        // Pruefung, die ueber update() messt.
        //
        // Dass die beiden Modelle auseinanderliegen, ist der eigentliche Befund. Es sauber
        // zu machen hiesse, calibrateAccel durch update() integrieren zu lassen - dabei
        // liefen aber Schaltmeldungen und Rumble mit, mitten im Konstruktor.
        launchAnchorTimeS: 2.30,           // gefittet, siehe Kommentar oben

        // Pure normaliser for the thrust scale. Any value works: calibrateAccel() solves
        // accelCalibration against it by bisection, so it cancels out entirely. It used to
        // be called halfSpeedTimeS and used to mean something; keeping that name after the
        // anchor moved would have been a trap.
        accelScaleBasisS: 3.0,
        // ---- Coasting: three terms, because a real car has three ----
        // This used to be `coastDragPerS * |v|` — one term, linear in v, i.e. pure
        // exponential decay. That is the shape of engine braking alone, and using it for
        // everything had two consequences: far too much drag at low speed (momentum
        // vanished the instant the throttle was released) and the wrong falloff at high
        // speed (aero should dominate there and does not scale linearly).
        //   rolling resistance -> roughly CONSTANT deceleration, independent of speed.
        //                         It is also what brings a car to an actual standstill:
        //                         exponential decay never arrives, a constant term does.
        //   engine braking     -> roughly LINEAR in speed, while in gear.
        //   aerodynamic drag   -> QUADRATIC, dominant at speed, negligible when slow.
        // Values are absolute decelerations in km/h/s at their reference point, so they
        // can be read and reasoned about directly rather than as opaque coefficients.
        // Scaled to REAL decelerations. The display multiplies by 71.25, so an internal
        // km/h/s is 71.25 displayed km/h/s -- which makes it easy to be wildly wrong here
        // without noticing. A first pass at 0.18/0.35/0.90 summed to 1.43 internal at top
        // speed = 102 displayed km/h/s = 2.8 g of coasting deceleration, roughly six times
        // what a GT3 actually does. These values sum to 0.25 internal = 17.8 displayed
        // km/h/s at top speed, about 0.5 g, which is the right order for aero drag at
        // 285 km/h. At a quarter of top speed they give ~0.11 g, and near standstill the
        // constant term alone remains -- which is what finally brings the car to rest.
        coastRollDecel: 0.030,   // constant
        coastEngineDecel: 0.065, // x u
        coastAeroDecel: 0.155,   // x u^2
        coastDragPerS: 1.0,      // overall factor over all three, this is the slider
        // Fitted against the user's real GT3 braking table (50km/h in ~1.0s up to
        // 280km/h in ~4.3s, i.e. 1.4g rising to 1.85g as downforce builds). Speed
        // dependent, because a GT3 brakes far harder when it is fast:
        // decel = base + aero*(v/Vmax). Mean error against the scaled table 1.5%.
        // The old flat 6 km/h/s stopped the car in 0.67s — about four times too hard.
        // These finally MATCH the braking table this comment has always claimed to be
        // fitted against (50 km/h in ~1.0 s rising to 280 km/h in ~4.3 s, scaled to our
        // internal speeds). The previous values did not, and neither did the ones before
        // them - measured with the bare formula and with the live loop, which agree
        // because every multiplier is 1.0 in a straight-line dry stop:
        //   0.98 / 1.00 ("the fit")      -> 0.64 s from 50, 2.75 s from 280   (57 % quick)
        //   0.784 / 0.80 (80 % of those) -> 0.80 s from 50, 3.44 s from 280   (25 % quick)
        //   0.627 / 0.64 (these)         -> 1.00 s from 50, 4.30 s from 280   (the table)
        // So the documented "mean error 1.5 %" was never true of the constants underneath
        // it. Braking is now WEAKER than the 80 % that was asked for, which is the same
        // direction that request pointed in; the "Bremskraft" slider (default 1.0) is
        // there for taste in either direction.
        // 0.72, gefittet gegen 100-0 bis 250-0: 2,16 / 3,22 / 4,26 / 5,30 s gegen
        // 2,1 / 3,2 / 4,2 / 5,6 s. RMSE 3,1 %, kein Punkt weiter als 5 % ab.
        //
        // Drei Fitrunden davor waren wertlos, und das ist die eigentliche Lehre: der
        // Messaufbau hat sich selbst verstellt. Erst hatte physCurve gar keinen definierten
        // Zustand und maass die Reihenfolge der Pruefungen. Dann habe ich die
        // Zustandsfelder beim Zuruecklegen AUFGEZAEHLT - und ein Zustandsobjekt hat immer
        // mehr Felder, als einem einfallen; zwei identische Aufrufe lieferten
        // Verschiedenes. Und schliesslich habe ich tyreGrip gesetzt, das update() jeden
        // Takt neu aus dem Reifenzustand bildet, also keinen Takt hielt.
        //
        // Jetzt: der ganze Zustand wird kopiert, tyreEffect stillgelegt, und der
        // Bezugszustand ist ein Rennstart - voller Tank, nominale Reifen, trockene Bahn.
        // Vor und nach einem kompletten Selbsttest messt derselbe Aufruf dasselbe.
        // ---- 0,72 UND NICHT 1,08, und das ist eine Ruecknahme ----------------------
        //
        // Hier stand 1,08. Der Wert kam aus einer fremden Aenderung am Repo, die "Fading
        // plus 50 Prozent" umsetzen wollte - aber das ist NICHT das Fading. brakeDecelBase
        // ist die GRUNDVERZOEGERUNG der Bremse, und BASE_BRAKE in 50-drive.js nimmt genau
        // dieses Literal als Bezug fuer jede spaetere Skalierung. Ein Fuenfzigstel mehr
        // hier heisst: die Bremse packt ueberall um die Haelfte staerker zu.
        //
        // Das Fading sitzt an einem eigenen Regler (setting-brake-fade-strength), und der
        // steht jetzt auf 150 Prozent - dort, wo die Bestellung hingehoerte.
        brakeDecelBase: 0.72,
        // 0, und das ist eine Entscheidung gegen den Fitter: der wollte -0,10, also eine
        // Bremse, die mit der Fahrt schwaecher wird. Der Luftanteil steckt schon im
        // Rollwiderstandsterm, der beim Bremsen mitwirkt - ein zweiter Term dafuer zaehlt ihn
        // doppelt, und ein negativer behauptet etwas Falsches ueber die Bremse.
        brakeDecelAero: 0,
        // ---- Soft launch ----
        // Pulling away was too sharp in the first instant. The softening lives INSIDE
        // thrustAt(), which means calibrateAccel() integrates through it and raises
        // accelCalibration to compensate: the 0 -> half-speed time is preserved while the
        // very first moment is gentler and the middle of the pull correspondingly stronger.
        // That is what "slower at the start" means without also making the car slow.
        // 0.95, gefittet. Vorher 0.55, und damit musste dieser Wert die fehlende Physik
        // der schleifenden Kupplung mitverstecken: 0-50 war doppelt so lang wie bei einem
        // echten GT3. Jetzt liefert die Kupplung das Moment und dieser Boden begrenzt nur
        // noch, wieviel davon am Boden ankommt.
        launchSoftFloor: 0.95, // thrust multiplier at a dead stop
        launchSoftKmh: 0.6,    // ... rising linearly to 1.0 by this road speed
        // DER ANFAHRSCHUB, und er ist jetzt ein Regler. 0,16 vom Gasbyte sind im
        // Massstab rund 47 km/h - gemeldet als "das Auto springt von 0 auf gefuehlt
        // 30 km/h und beschleunigt erst danach realistisch". Es ist das Losbrechmoment
        // und keine Erfindung, aber wie gross es sein muss, haengt am Untergrund: auf
        // Teppich braucht es mehr als auf Laminat.
        // 0,05 STATT 0,16, auf Bitte des Nutzers. 0,16 sind im Massstab rund 47 km/h -
        // das war der gemeldete "Sprung von 0 auf gefuehlt 30". 0,05 sind 15 km/h, also
        // ein Anschieben statt eines Satzes. Wieviel noetig ist, haengt am Untergrund;
        // der Regler steht in den Optionen unter Anfahrschub.
        minMoveThrottle: 0.05, // smallest byte that actually breaks the car away from rest
        // GASKENNLINIE, Ausgang x hoch throttleGamma. 1 = linear und bitgleich zu vorher.
        // Ueber 1 streckt den unteren Bereich: mehr Weg fuer wenig Gas, und genau das
        // braucht ein Trigger mit grosser Totzone, um ein Tempo zu HALTEN.
        // Die Enden liegen fuer jedes Gamma fest - 0 bleibt 0, 1 bleibt 1.
        throttleGamma: 1.0,
        // BREMSKENNLINIE, dieselbe Formel wie die Gaskennlinie. BESTELLT: "noch eine
        // Bremskennlinie einfuegen (standard: etwas unempfindlicher im Anfangsbereich)".
        brakeGamma: 1.3,
        // 10 km/h on the racing display, which reads speedKmh * REAL_SCALE (71.25).
        // Below this the car is walking pace and should simply stop.
        crawlCutoffKmh: 10 / REAL_SCALE,
        // Lowered from 1.2: clearing the cutoff in 0.12 s read as the car being yanked to
        // a halt. 0.45 takes about 0.32 s, which still stops it promptly but lets the last
        // fraction of a km/h bleed away instead of snapping.
        crawlStopDecel: 0.45,  // km/h per second; clears the cutoff in about 0.32 s

        // ---- Fuel mass ----
        // A full tank is dead weight: it costs acceleration and braking alike. Both effects
        // are applied to the finished acceleration in update(), NOT inside thrustAt() —
        // the launch calibration integrates through thrustAt and must keep meaning exactly
        // what it says. The calibrated figure therefore holds for an empty car, and fuel
        // makes it slower, which is the honest way round.
        // 0.5 als Standard, weil ein Rennwagen mit vollem Tank sich anders anfuehlt und
        // das zum Spiel gehoert. Der Regler im Markup steht auf demselben Wert; stuende nur
        // einer von beiden dort, waere die Anzeige bis zur ersten Beruehrung falsch. Die
        // Kalibrierung gegen das echte Auto steht noch aus.
        // 1,0, nachgezogen zur Reglervorgabe im Markup - siehe tyreEffect.
        // ACHTUNG: die GT3-Tabelle im Selbsttest ist gegen 0,5 gefittet. Der Messaufbau
        // stellt diesen Wert deshalb ausdruecklich her, so wie er auch tyreEffect auf 0
        // legt: die Reglerstaerke ist eine Spieleinstellung und keine Eigenschaft des
        // Bezugsautos.
        fuelWeightEffect: 1.0,
        fuelMassSpan: 0.30,    // a full tank is up to 30% more sluggish at effect 1

        // ---- Tyre temperature and wear ----
        // 2,0, nachgezogen zur Reglervorgabe im Markup. Vorher stand hier 0,5 und im
        // Markup 2,0: die Anzeige sagte 200 %, das Modell rechnete mit 50 %, und ein
        // einziges Antippen des Reglers liess das Verhalten springen. Dieselbe Fehlerklasse
        // wie bei topSpeedScale, und die dritte in dieser Sitzung - deshalb prueft der
        // Selbsttest sie jetzt.
        //
        // Ueber 100 % wirken nur die RATEN (Verschleiss, Erwaermung); das Griffdefizit ist
        // bei einfacher Modellstaerke gedeckelt, siehe update().
        tyreEffect: 2.0,       // 0 = aus; 1 = volles Modell; darueber schnellere Raten.
        tyreAmbientC: 20,
        tyreOptimalC: 85,
        // REIFENWAERMER. Aus heisst: Start und Reifenwechsel auf Umgebungstemperatur, wie
        // bisher. An heisst: auf tyreOptimalC, also genau in das Griff-Fenster - das ist,
        // was ein Reifenwaermer tut, und deshalb steht hier kein eigener Zahlenwert. Eine
        // zweite Zahl neben tyreOptimalC waere die Gelegenheit, dass "aufgewaermt" und
        // "optimal" auseinanderlaufen.
        tyreBlankets: false,
        // Balanced so the equilibrium temperature lands where it should: with
        // T = ambient + span * (heat/cool) * work, brisk driving (work ~0.65) settles at
        // 82°C and full attack (~0.95) at 111°C, just into the overheating range. The first
        // pair tried, 4.0/1.5, ran to 171°C on ordinary driving — permanently in the red,
        // which would have made the whole model read as broken.
        tyreHeatRate: 7.0,     // °C/s bei voller Arbeit (v0.4: von 5,0 herauf)
        tyreCoolRate: 3.4,     // °C/s at optimum; time constant ~19 s
        tyreOverheatC: 103,    // v0.4: engeres Fenster, von 110 herunter
        // Zurueck auf 0,35: die 0,42 waren meine Zutat in Block C, und ein Kaltstart mit
        // 42 Prozent weniger Grip ist zusammen mit allem anderen zu viel. Der Regler
        // steigert jetzt die Raten und nicht die Tiefe.
        tyreColdPenalty: 0.35, // Griffverlust auf eiskalten Reifen
        tyreHotPenalty: 0.38,  // Griffverlust bei durchgeheizten Reifen (v0.4: von 0,30)
        // v0.4 von 0,0018 herauf: bei 100 % war der Verschleiss ueber eine Rennlaenge
        // kaum zu merken.
        //
        // ---- UND JETZT AUF DAS DREIFACHE VON 0,0032, wie bestellt -------------------
        //
        // "Reifenverschleiss erhoehen auf die doppelte oder dreifache Geschwindigkeit
        // (simuliere mal, sodass weiche Reifen kaputt sind, lange bevor der Tank leer
        // ist)." Gemessen mit reifenStintProbe (93-testbench.js), Gas 0,85 und wechselndem
        // Lenkeinschlag, Zeit bis der Satz durch ist:
        //
        //     Rate              weich     mittel     hart
        //     0,0032 (1x)       213 s      365 s     595 s
        //     0,0064 (2x)       118 s      194 s     308 s
        //     0,0096 (3x)        86 s      137 s     213 s
        //
        // Das Dreifache, weil erst dort ein Satz weicher Reifen ueber eine uebliche
        // Renndistanz UEBERHAUPT zur Entscheidung wird: 86 Sekunden sind rund zwoelf Runden.
        //
        // ---- WAS DABEI NICHT AUFGEHT, und es gehoert hierher ------------------------
        //
        // Die Klammer der Bestellung geht nicht auf, und zwar in keiner der beiden
        // angebotenen Stufen. Derselbe Prueflauf misst den Tank bei einem Verbrauch von
        // 3 %/s auf 39 Sekunden - der Tank ist also FRUEHER leer als jeder Reifensatz,
        // auch bei 3x. Damit weiche Reifen "lange vor" dem Tank durch waeren, muesste die
        // Rate bei rund 0,021 liegen, dem 6,6-fachen.
        //
        // GEAENDERT WIRD DAS HIER NICHT, aus einem Grund: der Tankverbrauch steht ab Werk
        // auf 0, die Tanksimulation ist also aus, und dann sind die Reifen ohnehin das
        // einzige, was zur Neige geht. Wer den Tank einschaltet, entscheidet mit dem
        // Verbrauchsregler selbst, welche der beiden Groessen zuerst leer ist - unter
        // etwa 1,4 %/s sind es die Reifen.
        tyreWearRate: 0.0096,
        // Faktor der REIFENMISCHUNG auf den Verschleiss, gesetzt von applySurface() in
        // 70-race.js. Eigenes Feld und nicht tyreWearRate selbst: zwei Orte fuer dieselbe
        // Zahl waren in diesem Projekt schon siebzehnmal eine Abweichung.
        tyreWearMix: 1.0,
        tyreWearPenalty: 0.35, // Griffverlust auf voellig abgefahrenen Reifen (v0.4: von 0,30)
        shiftDragFactor: 0.25, // drag during a shift: a slight lull, not a full coast-down
        accelCalibration: 1,   // solved for in calibrateAccel(), see there
        speedLimitFactor: 1,   // pit lane sets this to 0.4; caps speed, so the byte caps too
        // How hard the pit limiter brakes down to that cap when entering above it. Gentler
        // than a full brake application (brakeDecelBase 0.627) — a real limiter eases the
        // car down rather than standing it on its nose.
        pitLimiterDecel: 0.35,

        // EINE EIGENE KOPIE und nicht GT3_GEARS selbst. applyGearbox() aendert dieses
        // Array an der Stelle - das muss es, weil die Ghosts es per Verweis teilen -, und
        // stuende hier die Tabelle, wuerde der erste Wechsel auf Formel 1 die GT3-Tabelle
        // ueberschreiben. Zurueck auf GT3 haette dann acht Gaenge gehabt.
        gears: GT3_GEARS.map(g => ({ ratio: g.ratio, topFrac: g.topFrac })),
        rpmScale: 0,      // derived in rebuildGearModel()
        ratioRef: 0.88,   // top gear's ratio, so 6th has a force factor of exactly 1.0
        // Fitted numerically against the user's real GT3 acceleration table (0-50km/h
        // 1.5s ... 0-285km/h 22s) normalised to fractions of top speed. Reproduces its
        // SHAPE to within 4% on the ratio of full-speed to half-speed time.
        // ---- Schleifende Kupplung beim Start ----
        // rpmRawAt rechnet die Drehzahl aus der Fahrt, im Stand also Leerlauf, und dort
        // liefert die Drehmomentkurve 0,42. Gemessen war 0-50 damit doppelt so lang wie bei
        // einem echten GT3, waehrend die hoeheren Marken mit einem anderen Anker passten.
        //
        // Ein Rennwagen im Start haelt die Drehzahl oben und laesst die Kupplung schleifen:
        // die Kurbelwelle dreht, die Raeder stehen noch fast. Der Antrieb liefert dabei
        // nahezu Spitzenmoment, und begrenzt wird er von der Traktion.
        //
        // Nur im ersten Gang, und nur solange die Raeder noch nicht aufgeholt haben. Danach
        // ist es von selbst wirkungslos - kein zweiter Fall, keine Ausnahme.
        // Zusammen mit launchSoftFloor weiter unten, und die Arbeitsteilung ist gewollt:
        // die Kupplung liefert das MOMENT (Physik, hier), launchSoftFloor begrenzt, wieviel
        // davon am Boden ankommt (Traktion und Fahrgefuehl, dort). Vorher gab es nur den
        // Boden, und der musste die fehlende Physik mitverstecken.
        launchClutchRpm: 6200,   // die Drehzahl mit dem Spitzenmoment
        // 0.25, gefittet gegen 0-200 = 8,5 s. Vorher 0.62, gegen eine aeltere Tabelle.
        // 290 km/h werden in 19,2 s erreicht; die Spitze selbst haengt an topSpeedKmh und
        // bleibt unberuehrt.
        aeroDragK: 0.25,
        onPowerRollK: 0.08,   // rolling term under load, ALSO in units of accelScale
        // Deliberately >1: at 1.0 full lock at top speed would consume exactly the whole
        // budget, but a real GT3 at full lock near Vmax is long past the limit. 1.8 means
        // meaningful cornering already eats a real share, and hard cornering at speed
        // leaves nothing for acceleration.
        corneringLoad: 1.8,
        // Track-surface grip, SEPARATE from the friction circle on purpose: the circle is
        // driving dynamics, this is what the road is doing. Set from the weather/tyre pair.
        gripScale: 1.0,
        // Lenkwinkel-Kalibrierung. Sie sitzt HINTER dem Reibkreis: 1,0 ist die
        // kalibrierte Fassung, 2,0 laesst einen um die Haelfte beschnittenen Lenkwunsch
        // wieder den vollen mechanischen Anschlag erreichen. Gedeckelt bleibt sie ohnehin -
        // Byte 7 kann nicht mehr als 127 tragen, und das ist der Anschlag des Autos.
        steerCalib: 1.0,
        aquaplaning: 0,       // 0 = dry grip, 1 = slicks in standing water
        // ---- PACEJKA-MODUS (experimentell), siehe pacejkaStep() ----
        // Aus heisst: kein einziger Rechenschritt davon laeuft, und "Physik" ist bitgleich
        // mit dem Stand davor (Selbsttest "Physik bitgleich").
        pacejka: false,
        // v1.1.25 BESTELLT: "Schalte bei den Pacejka-Presets aus, dass das Auto uebersteuert, also weiterlenkt,
        // obwohl ich selbst nicht lenke, und gib mir die Option, das wieder anzustellen." Ab Werk aus.
        pacejkaUebersteuern: false,
        // Die Haftgrenze in Einheiten der Querausnutzung (latUse ohne Deckel). 0,7 heisst:
        // voller Einschlag ist ab etwa 115 km/h am Limit, halber ab 230 - dieselbe Skala,
        // die auch das Quietschen benutzt (TYRE_SQUEAL_START 0,6 liegt knapp darunter).
        pacejkaGrenze: 0.7,
        pacejkaC: 1.3,               // Formfaktor der Magic Formula (Seitenkraft: 1,3)
        pacejkaE: -0.5,              // Kruemmung; negativ = ausgepraegter Scheitel
        pacejkaUeberMax: 0.35,       // groesster Zuschlag beim Uebersteuern, in servoAngle
        // Hinten 20 % mehr Seitenhalt als vorn: ab Werk leicht untersteuernd, wie fast jedes
        // Auto abgestimmt ist. Ohne diese Reserve kam das Heck schon beim Rollen mit vollem
        // Einschlag (gemessen: 90 km/h, kein Gas) - das Schleppmoment belastet die Front, und
        // ein neutral verteiltes Auto waere damit immer zuerst hinten am Limit.
        pacejkaHeckReserve: 1.2,
        // UEBERSTEUERN SPUERBAR (v0.8.24). BESTELLT, nach "ich habe nichts davon gemerkt ...
        // Nimmt denn dabei die Beschleunigung ab?": alle vier Punkte, und nur mit dem
        // Schalter "Uebersteuern" (pacejkaUebersteuern). Aus = das Pacejka von vorher.
        //  - Rutscht das Heck, geht Vortrieb verloren: bis zu 55 Prozent weniger Antrieb.
        //  - Leistungsuebersteuern: Vollgas nimmt hinten Seitenhalt. Ab 55 % Gas waechst die
        //    Ausnutzung hinten, bei Vollgas auf das 2,4-fache - so kommt das Heck unter Gas
        //    vor der Front (bei Vollgas ist die Front leicht, ihr Faktor ist auf 1,6
        //    gedeckelt; unter 2,2 bliebe es Schieben). Ausgerechnet, nicht erfahren.
        //  - Der Rutsch haelt, bis gegengelenkt oder vom Pedal gegangen wird (beide unter
        //    20 %), hoechstens 2 s, und nicht unter 15 Prozent des Hoechsttempos.
        pacejkaRutschVortrieb: 0.55,
        pacejkaLeistung: 1.4,
        pacejkaHaltMax: 2.0,
        // ---- ANTS (WIP) (v2.1.73, Entdeckung von antsinmypants) ----
        // Byte 8 = 0xFF im 20-Byte-BLE-Steuerpaket hebt die geschwindigkeitsabhaengige
        // Lenkwinkelbegrenzung der Fahrzeugfirmware auf (echtes mechanisches Uebersteuern).
        // Bei Uebersteuern gibt dieser Modus zusaetzlich einen kurzen Gas- und Lenkschub,
        // der beim Gegenlenken oder Bremsen sofort wieder abgebrochen wird.
        ants: false,
        antsGasSchub: 0.24,          // zusaetzlicher Gasschub auf motorPWM beim Uebersteuern
        antsLenkSchub: 0.22,         // zusaetzlicher Lenkschub in Rutschrichtung (nutzt Byte 8 = 0xFF)

        // ---- GRAN ACCELERATO (v1.2.62): ACC-/GT7-artiges Fahrgefuehl auf Pacejka-Basis ----
        // Eigener Steuerungsmodus "gran": wie Pacejka, aber mit Abtrieb, tempoabhaengiger
        // Lenkung, Selbstzentrierung, starker Lastempfindlichkeit, weicherem Uebersteuern und
        // einer DYNAMISCHEN GIERREGELUNG (das Einspurmodell wird gefahren, nicht nur angezeigt).
        // Die Stellschrauben stehen hier, die Voreinstellung ist das Preset "gran" (98-presets.js).
        gran: false,
        granAeroK: 0.0,          // Abtrieb: wie stark der Griff mit (v/Vmax)^2 waechst
        granLenkTempo: 0.0,      // tempoabhaengige Lenkung: wie stark der Einschlag mit Tempo sinkt
        granZentrier: 0.0,       // Selbstzentrierung: Kraft zur Mitte (0..1, je Takt bei 60 Hz)
        granGier: 0.0,           // Gierdynamik-Rueckfuehrung: wie stark slipAngle stabilisiert
        granLastEmpf: 0.0,       // zusaetzliche Lastempfindlichkeit (Reibwert sinkt mit Last)
        granTauUeber: 0.25,      // weicherer Uebersteuern-Aufbau (Zeitkonstante in s)
        granYawTau: 0.28,        // Traegheit des Gieraufbaus: wie schnell die Gier der Wunsch-Gier folgt (s)
        granYawFeed: 0.0,        // Zuschlag beim Einlenken (0..1): wie stark das Auto "eindreht"
        // v1.3.5: zwei Auspraegungen desselben Schritts, Gran Hybrismo (granArt 'gran', wie Gran
        // Turismo Sport) und Assetto Carrera ('acc', wie Assetto Corsa Competizione). Die Werte je
        // Modus stehen in GRAN_WERTE (50-drive.js); hier die Grundwerte = "aus".
        granArt: '',             // '' | 'gran' | 'acc' (nur zur Anzeige und fuer Tests)
        granC: 0,                // Magic Formula Formfaktor; 0 = pacejkaC
        granE: null,             // Kruemmung; null = pacejkaE
        granGripPlus: 1.0,       // Faktor auf den Grenzgrip (viel Grip = verzeihend)
        granHeckReserve: 0,      // Seitenhalt hinten gegen vorn; 0 = pacejkaHeckReserve
        granHeck: 0,             // 1 = das Heck kommt im Modus selbst, auch ohne Schalter "Uebersteuern"
        granStabi: 0,            // Stabilitaetshilfe: Anteil des Uebersteuerns, den die App wegnimmt (sanftes Gegenlenken)
        granLastGier: 0,         // Gier aus der Laengs-Lastverlagerung (Trail-Braking dreht ein, Gas schiebt)
        granVornMin: 0.6,        // Deckel der Lastkopplung vorn (Pacejka: 0,6)
        granHintenMax: 1.6,      // ... hinten (Pacejka: 1,6)
        granAbs: 0,              // ABS-Gefuehl: so viel Einschlag bleibt beim Bremsen am Limit mindestens
        granTempEinfluss: 1,     // wie stark der Reifenzustand (tyreGrip) auf die Haftgrenze wirkt
        granTempOpt: 0,          // Griff-Zuschlag im warmen Fenster um tyreOptimalC (Glocke, +-12 Grad)
        // v2.0.32: Stellschrauben fuer Echt-Auto LibreCorsa GT3 (ACC-Niveau; nur bei granArt === 'librecorsa').
        lcAbsStufe: 5,           // Schlupf-ABS-Stufe 0..10 (0 = aus / echtes Blockieren, Vorgabe 5)
        lcTcStufe: 5,            // Elektronische Schlupf-TC 0..10 (0 = aus, Vorgabe 5)
        lcNickAeroV: 0.16,       // Nick-Aero-Balance vorn (+ Abtrieb beim Eintauchen)
        lcNickAeroH: 0.08,       // Nick-Aero-Balance hinten (+ Abtrieb unter Zug)
        lcSperrZug: 0.40,        // Lamellensperre Zug (Antrieb)
        lcSperrSchub: 0.30,      // Lamellensperre Schub (Ausrollen/Lupfen)

        // ---- Longitudinal weight transfer ----
        // Under braking the mass pitches onto the front axle, under power onto the rear.
        // TWO time constants on purpose, and the difference between them is the whole
        // point: the body pitches quickly (loadTau) while the tyre actually building the
        // braking force lags behind (useTau). So for the first moments of a brake
        // application the fronts are already loaded but not yet busy — which is exactly the
        // brief turn-in advantage a driver feels — and only afterwards does the brake force
        // eat that grip up again.
        // ---- Bremsbalance ----
        // Anteil der Bremskraft, der an der VORDERACHSE ankommt. 62 % ist ein
        // ueblicher GT3-Wert und zugleich der Bezugswert der Kalibrierung: bei genau
        // diesem Wert rechnet das Modell wie vor v0.4, der Regler ist in Mittelstellung
        // also ein Nichts-Tun. Das ist Absicht - ein neuer Parameter an einem
        // kalibrierten Modell darf die Kalibrierung nicht verschieben.
        brakeBias: 0.62,
        brakeBiasRef: 0.62,
        // Reifen-Lastempfindlichkeit k_sens aus C(Fz) = C0*(Fz/Fz0)*[1 - k*((Fz-Fz0)/Fz0)].
        // Sie ersetzt das lineare loadGain: eine hoeher belastete Achse gewinnt Haftung,
        // aber unterproportional, und genau diese Kruemmung fehlte vorher.
        tyreLoadSens: 0.25,
        // BESTELLT: "bei gas lenkstärke noch besser machen und mir einen slider geben
        // (minimal weniger abschwächen die Lenkung)." Lindert NUR die Gas-Seite von
        // capRaw (siehe dort) - 0 ist unveraendert, 1 hebt die Abschwaechung unter Gas
        // ganz auf. Seit v1.0.67 ist der Wert das MAXIMUM der Lindering, das mit der
        // Beschleunigung skaliert (siehe capRaw2). 0,75 als Vorgabe: die Abschwaechung
        // unter vollem Gas faellt von 0,19 auf 0,14, und sanftes Gas laesst die Lenkung
        // nahezu unberuehrt.
        throttleSteerRelief: 0.75,
        transferK: 0.30,      // share of the load that moves at 1g
        loadTau: 0.08,        // body pitch (squat and dive): fast
        useTau: 0.45,         // longitudinal tyre force build-up: distinctly slower
        // v1.0.42 GEMELDET: "Beim Bremsen nimmt die Lenkung erst ab, wenn ich schon eine 90-Grad-
        // Kurve gefahren bin." Mit 0,45 s fuer Gas UND Bremse kam der Reibkreis erst nach rund
        // einer Sekunde voll an. Ein echter Bremsdruck mit Reifenkraft steht nach 0,1-0,2 s; das
        // weiche Anfahren (useTau) bleibt. BESTELLT: eigener Aufbauwert fuer die Bremse, auch fuer
        // Pro, mit Regler (phys-brake-tau). Omega behaelt 0,45 (eingefroren).
        useTauBrems: 0.12,
        // ---- Rueckwaertsgang in der Automatik ----
        // Bis unter diese Fahrt darf Viereck den Rueckwaertsgang legen, Kreis holt ihn
        // wieder heraus. Als Bruchteil der Spitze, nicht in km/h: st.speedKmh laeuft in
        // Modellmass (0 bis topSpeedKmh = 4,0), und der Schirm zeigt es mit 73,75
        // multipliziert. 0.034 * 4,0 * 73,75 sind die gewuenschten 10 km/h auf der Anzeige.
        autoReverseFrac: 0.034,
        // ---- Nasse Lenkung ----
        // Der Nassverlust greift erst mit der Geschwindigkeit an. Ohne das frisst schon das
        // Motorbremsen den geschrumpften Reibkreis auf, und zwar bei JEDER Fahrt - auf
        // Slicks im Regen war deshalb gar keine Lenkung mehr da, auch im Schritttempo.
        // Physikalisch ist die alte Fassung falsch: ein nasser Reifen traegt seitlich
        // durchaus, nur ist der Grenzbereich frueher erreicht. Unterhalb von wetOnsetFrac
        // ist die Anforderung so klein, dass Nass keinen Unterschied macht.
        // Angezeigte Entsprechung bei 295 km/h Spitze: 50 und 160 km/h.
        wetOnsetFrac: 0.17,
        wetFullFrac: 0.55,
        // ---- Wieviel der Reibkreis ueberhaupt gefuellt wird ----
        // Dieselbe Ueberlegung wie beim Regen, auf die Laengsanforderung angewandt: bei
        // Schrittgeschwindigkeit ist eine Vollbremsung ein Bruchteil der verfuegbaren
        // Haftung, bei Hoechstgeschwindigkeit ist sie alles. Ohne das leert eine Vollbremsung
        // den Kreis bei JEDER Fahrt, und die Lenkung klebt bis zum Stand am Notboden.
        // Angezeigte Entsprechung bei 295 km/h Spitze: 30 und 180 km/h.
        // TEMPOWICHTUNG DER BREMSANFORDERUNG. Sie ist der Grund, warum Bremsen die
        // Lenkung ueberhaupt schwaecht - und war bis v0.5 so flach, dass man es unter
        // 100 km/h nicht gespuert hat: Ansatz bei 29,5 angezeigten km/h, VOLL erst bei 180.
        // Gemessen gab volles Bremsen bei 60 km/h noch 100 % des Rollwerts.
        //
        // Jetzt Ansatz bei 14,8 und voll bei 65 angezeigten km/h. Unter 15 km/h passiert
        // weiterhin NICHTS, und das ist per Konstruktion so: dort ist lastFrac null, der
        // Notboden von 12 % kann also nicht zurueckkommen. Genau der war der Fehler, gegen
        // den diese Wichtung ueberhaupt eingebaut wurde.
        loadOnsetFrac: 0.05,
        loadFullFrac: 0.22,
        // 0.65 und 1.55, gewaehlt und nicht gemessen: gefittet auf Vollbremsung 50 % und
        // Vollgas 59 % des Lenkgrips beim Rollen, weil die Original-App unter Vollbremsung
        // sichtbar weniger lenkt. Vorher waren es 77 und 75 % - die Wirkung war da, nur zu
        // schwach. Ein Sollwert dafuer liegt nicht vor, also ist das eine Gefuehlsangabe und
        // keine Messung; die Zahlen stehen hier, damit sie nachpruefbar sind.
        // 0,85, und die Zahl kommt aus der GEFAHRENEN Bremsung, nicht aus dem
        // festgehaltenen Messaufbau. Das ist der Unterschied, der hier zaehlt: bei
        // festgehaltener Fahrt setzt sich longUse auf die Anforderung (gemessen -0,83), beim
        // wirklichen Verzoegern liegt es rund 25 % hoeher (-1,05 bis -1,10). Mit 1,00 lag die
        // Lenkung in der gefahrenen Vollbremsung zwischen 80 und 110 km/h auf dem Notboden
        // von 12 % - gesaettigt statt abgestuft, also ohne Dosierung.
        //
        // Mit 0,85 bleibt frontUse auch im schlimmsten Fall unter frontCap, und die Lenkung
        // faellt auf rund 43 % statt auf den Boden. Weniger waere zu wenig: der Messaufbau
        // mit festgehaltener Fahrt zeigt dann 73 % und man spuert es kaum.
        // Wieviel von der Vorderachskapazitaet die Bremse frisst - der Reibkreis, und seit
        // v0.5 ueber setting-brake-steal einstellbar.
        //
        // 1,15 und nicht 0,85, GEMESSEN: bei der Lenkkalibrierung 200 Prozent, die Pro
        // fuehrt, kommen mit 0,85 und mit 1,00 rollend WIE bremsend volle 45 Grad am Auto an
        // - der Effekt war vollstaendig unsichtbar. 1,15 nimmt bei 80 km/h und darueber 45
        // auf 26 Grad und laesst 40 bis 60 km/h unberuehrt. Ueber 1,15 faellt es auf den
        // Notboden von 0,12, und dann lenkt das Auto unter Bremsen gar nicht mehr.
        //
        // Dieselbe Zahl steht als Vorgabe im Markup, weil Pro die Vorgabe IST. Hier steht
        // sie fuer calibRef: stuende hier 0,85, meldete physConfigDiff auf frischem Laden
        // eine Abweichung, die niemand verstellt hat. Den Bremsweg beruehrt der Wert nicht -
        // steerGrip geht in die Lenkung und nicht in die Verzoegerung.
        brakeUseGain: 1.15,
        // v1.0.44 BESTELLT: "Bremsen zur Abschwaechung der Lenkung soll von der simulierten
        // Gewichtsverlagerung abhaengen." Bei 1 skaliert frontUse mit der tatsaechlichen
        // Vorderachslast (loadFrontStatic/loadFront): eine eingetauchte Nase traegt mehr
        // Bremse, bevor sie die Lenkung frisst - daraus entsteht Trail-Braking von selbst
        // (Nase taucht schnell, Reifenkraft baut langsam). Schalten tun es die Realismus-
        // Presets (98-presets.js PRESETS_BREMSSTEAL_LAST: Pro, Sim+, Pacejka, GT3, F1,
        // Realismus GT3); Omega bleibt eingefroren und Arcade/RC fahren den einfachen
        // Reibkreis. 0 = der bisherige flache Faktor.
        // Das REIFENMODELL ist ueber die Schlussmultiplikation mit st.tyreGrip gekoppelt
        // (steerGrip weiter unten): kalte/abgefahrene Reifen verkleinern die Kapazitaet,
        // derselbe Bremsbedarf frisst einen groesseren Anteil - die Lenkung leidet mehr.
        brakeStealLast: 1,
        // v1.0.45: Trail-Braking-Bonus. Leichtes Bremsen verlagert Last nach vorn und gibt
        // der Vorderachse kurzzeitig etwas mehr Grip - die Lenkung gewinnt ein Stueck. Der
        // Bonus ist bewusst klein (trailBonusGain) und faellt bei harter Bremse auf 0
        // (trailBonusFade), weil dann der Reibkreis (frontUse) die Lenkung kostet. So bleibt
        // es "leicht merkbar" statt in den alten Fehler (steerGrip 1,25) zurueckzufallen.
        trailBonusGain: 0.08,
        trailBonusFade: 0.7,
        // v1.1.3: OMEGA WIEDER WIE 1.0.42. Seit 1.0.43/1.0.45 (DeepSeek) wirkten Trail-Bonus,
        // die neue Servo-Formel, frontAxleEffect 0,5 und die neue Gas-Formel auch auf Omega -
        // der Preset-Test sah es nicht, weil er nur die Reglerwerte vergleicht. lenkAlt = 1
        // rechnet diese vier Stellen wie in 1.0.42 (gesetzt von 98-presets.js fuer Omega).
        lenkAlt: 0,
        // v1.1.3 BESTELLT (Arcade): "Effekte vom Bremsen und Beschleunigen auf das Lenken weg."
        // 1 = steerGrip folgt nur Untergrund, Reifen und Windschatten, nie Gas/Bremse, und die
        // tempoabhaengige Lenkbegrenzung entfaellt.
        lenkKopplungAus: 0,
        // v1.1.3 PACEJKA UNTER GAS. GEMELDET: "Lenken wird unter Gas abgeschwaecht: grundsaetzlich
        // gut, aber zu stark und eventuell zu abrupt. Bei Vollgas schwaecher, graduell - leicht vom
        // Gas gehen erhoeht leicht den Seitengrip. Aktuell an oder aus, die Schwelle ist schwer zu
        // finden." Vorher kam die Abschwaechung aus zwei Stellen: der Gas-Formel (capRaw2) und der
        // Pacejka-Kurve, deren Nutzung uV mit der entlasteten Vorderachse (vorn bis 1,6) ueber 1
        // sprang - darunter nichts, darueber stark. Jetzt eine stetige Kurve allein aus der
        // Laengsausnutzung: Faktor = 1 - pacGasMax * (1 - Regler) / 0,25 * g^pacGasExp. Mit dem
        // Regler auf 75 %: Vollgas 0,90, Halbgas 0,97 (so abgesprochen).
        pacGasMax: 0.10,
        pacGasExp: 1.74,
        // v1.1.3 LENKUNG AUS DER GEWICHTSVERLAGERUNG (Realismus-Presets, d. h. brakeStealLast = 1:
        // Pro, Sim+, Pacejka, GT3, F1, Realismus GT3; nicht Omega, nicht Arcade/RC). BESTELLT:
        // "Wie Bremsen die Lenkung verringert, fuehlt sich nicht gut an. Sollte von der simulierten
        // Gewichtsverlagerung abhaengen ... Ergebnis z. B. Trail-Braking. Wenn das Auto beim Bremsen
        // nicht lenkt und die Bremse geloest wird, sollte Lenken wieder funktionieren."
        // Seitenkraft vorn nach Reibkreis:  Fy,max = sqrt( cap^2 - use^2 )  (auf statisch normiert)
        //   cap = uFl^(1 - lenkLastSens)   Achslast mit Lastempfindlichkeit des Reifens
        //   uFl = 1 + (uF - 1) * lenkTransferAnteil   (uF = loadFront / statisch, nur Bremsseite)
        //   use = Bremsanteil * brakeUseGain * (Bremsbalance / statische Vorderlast) * Tempoanteil
        // Gerechnet: Bremse 0,2 -> ~1,04 (Trail-Braking), 0,5 -> ~1,0, voll -> ~0,6-0,7. Gas:
        // pacGasFaktor (stetig, Vollgas ~0,90), mit dem Gasanteil, der wirklich beschleunigt
        // (1 - vAnteil^2). Bremse loesen: use faellt mit useTauBrems (0,12 s), die Lenkung kommt
        // stetig zurueck. Der Trail-Bonus (1.0.45) entfaellt hier - das Modell liefert ihn selbst.
        lenkTransferAnteil: 0.66,
        lenkLastSens: 0.15,
        lenkLastMax: 1.12,
        // Tiefpass auf den Griff vor dem Servo: kein Ruck im Lenkwinkel bei Pedalstoessen.
        lenkGlattTau: 0.15,

        // ---- Bremstemperatur und Fading (Block 4.1) ----
        //
        // DIE HEIZRATE IST GEGEN DIE KALIBRIERUNG GEWAEHLT und nicht nach Gefuehl: eine
        // Vollbremsung aus 250 km/h aus kalten Scheiben erreicht damit rund 250 °C, und das
        // Fading beginnt erst bei 520. Die gefittete Bremstabelle (RMSE 3,1 %) ist an EINER
        // Bremsung aus kalten Scheiben gemessen und bleibt deshalb unangetastet. Erst
        // mehrere Bremszonen hintereinander ohne genug Kuehlung kommen ins Fading.
        //
        // Waere die Rate hoeher, wuerde jede Einzelbremsung faden - und dann waere nicht
        // die Simulation tiefer, sondern die Kalibrierung kaputt.
        brakeFadeEffect: 1.0,   // 0 = aus, 1 = Modell, bis 2 = schnellere Raten
        brakeAmbientC: 25,
        // 85 STATT 62, und der Grund ist ein Prueflauf-Artefakt, das erst v0.5.13
        // sichtbar gemacht hat.
        //
        // Bis dahin loeschte ein setTimeout die Schaltunterbrechung. In einer synchronen
        // Messschleife kommt ein Zeitgeber nie dran: st.isShifting blieb nach dem ersten
        // Herunterschalten fuer immer wahr, und weil die Automatik "nicht waehrend eines
        // Gangwechsels" schaltet, fand ueberhaupt nur EIN Herunterschalten statt. Der
        // Prueflauf mass also eine Bremsung im Dauer-Schaltzustand - etwas, das im
        // Fahrbetrieb nie vorkam, weil dort der Zeitgeber feuerte.
        //
        // Mit der Unterbrechung ueber dt zeigt derselbe Prueflauf, was das Auto WIRKLICH
        // tat, und das war ernuechternd (250 km/h, acht Bremsungen):
        //
        //                       eine Bremsung      acht Bremsungen
        //     Artefakt            183 °C            806 °C, 21,7 % Fading, 252,7 m
        //     Wirklichkeit        183 °C            505 °C,  0,0 % Fading, 207,3 m
        //
        // 505 °C ist der PLATEAUWERT - Kuehlung und Heizung halten sich dort die Waage,
        // auch nach sechzehn Bremsungen waren es nur 528. Das Fading beginnt bei 520.
        // Es war also im Fahrbetrieb praktisch unerreichbar, und der Test, der es
        // bestaetigte, mass das Artefakt.
        //
        // Die Rate wird deshalb an der Aussage kalibriert, die zwei Zeilen darueber schon
        // steht: eine Vollbremsung aus 250 km/h soll rund 250 °C erreichen. Mit 62 waren
        // es 183, mit 85 sind es 241. Gemessen bei 85:
        //
        //     eine Bremsung   241 °C, 0,0 % Fading, 205,8 m   (Bremsweg unveraendert)
        //     acht           710 °C, 15,9 % Fading, 224,4 m   (9 % laenger)
        //
        // Damit gilt beides, was der Absatz darueber verlangt: eine Einzelbremsung fadet
        // nicht und laesst die gefittete Bremstabelle unangetastet, mehrere Bremszonen
        // hintereinander kommen ins Fading.
        brakeHeatRate: 85,      // °C/s bei voller Bremsung und voller Fahrt
        // DIREKT die Kuehlkoeffizienten in 1/s, nicht normiert. Hier stand erst eine
        // Normierung ueber eine Spanne, und die machte den Koeffizienten 0,59/s - eine
        // Zeitkonstante von 1,7 s, mit der die Scheiben gar nicht warm werden konnten:
        // gemessen erreichten FUENF Vollbremsungen aus 250 km/h nur 111 Grad.
        //
        // Jetzt: 200 s Zeitkonstante im Stand, 25 s bei voller Fahrt. Das ist die
        // Groessenordnung, in der eine Rennbremse zwischen zwei Bremszonen abkuehlt - genug,
        // um sich zu erholen, zu wenig, um kalt zu werden.
        brakeCoolBase: 0.005,   // 1/s im Stand
        brakeCoolAir: 0.035,    // 1/s zusaetzlich bei voller Fahrt (Fahrtwind)
        brakeFadeStartC: 520,
        brakeFadeFullC: 780,
        brakeFadeMax: 0.35,     // hoechstens 35 % der Bremskraft
        // v1.5.101 (H2) BESTELLT: "Bremstemperatur (kalt schwaecher, ueberhitzt Fading)". Unter brakeColdC
        // bremst die Scheibe schwaecher, bei Umgebungstemperatur um brakeColdMax; linear bis brakeColdC. Haengt am
        // selben Schalter wie das Fading (brakeFadeEffect, 0 = aus). Nur LibreCorsa und Pacejka.
        brakeColdC: 110,
        brakeColdMax: 0.10,

        // ---- Windschatten (Block 4.2) ----
        // Die WIRKUNG steht hier, die Messung nicht: wer vorn faehrt, weiss nur die
        // Ghost-Verwaltung. Sie setzt st.dirtyAir von aussen.
        dirtyAirEffect: 1.0,
        dirtyAirMax: 0.18,      // hoechstens 18 % Kurvengrip weniger

        // ---- Asymmetrischer Reifenverschleiss (Block 4.3) ----
        tyreAsymEffect: 1.0,
        // QUERVERLAGERUNG, das Gegenstueck zu transferK fuer die Laengsrichtung. 0,7 heisst:
        // bei vollem Querbedarf traegt die aeussere Seite 85 % und die innere 15 % - das ist
        // die Groessenordnung eines Rennwagens mit steifen Federn und viel Abtrieb.
        //
        // Wie transferK eine NAEHERUNG: ein echtes Modell haette Federraten, Stabilisatoren
        // und eine Waelzachse. Was hier stimmt, ist die Reihenfolge - eine Rechtskurve
        // belastet die linken Raeder, und mit dem Bremsen zusammen vorne links am meisten.
        tyreAsymShare: 0.7,
        tyreAsymPull: 0.05,     // hoechster Lenk-Offset bei voller Ungleichheit

        // ---- Reifendruck (Block 4.4) ----
        // Kein neuer Zustand: der Druck bildet auf drei vorhandene Groessen ab. Die
        // Referenz ist die Mittelstellung des Reglers und aendert dort nichts.
        tyrePressureBar: 1.8,
        tyrePressureRef: 1.8,
        tyrePressurePeakLoss: 0.06,   // Spitzengriff-Einbusse am Reglerrand
        coastPitch: 0.15,     // engine braking pitches the nose down a little
        // ---- Fahrzeuglayout ----------------------------------------------------------
        //
        // Bis v0.5 hatten alle Autos DASSELBE Fahrwerk: die statische Achslast stand als
        // Literal 0.5 in der Verlagerungszeile weiter unten, und unterschiedlich war nur der
        // Klang. Damit war auch das Einspurmodell nicht baubar - seine Gleichungen brauchen
        // Radstand, Achslasten und Traegheitsmoment.
        //
        // 0,5 ist die Vorgabe und reproduziert das bisherige Verhalten genau.
        loadFrontStatic: 0.5,
        // Radstand in Metern und Giertraegheitsmoment in kg*m^2. Beide sind SCHAETZUNGEN aus
        // der Fahrzeugklasse und keine Messungen; die App kann keine Gierrate messen. Sie
        // setzen relatives Verhalten, und geprueft wird die innere Widerspruchsfreiheit.
        wheelbaseM: 2.60,
        yawInertia: 2000,
        // Wie stark die statische Achslast auf die LENKKAPAZITAET wirkt. 0 heisst
        // gleichgueltig, 1 heisst voll proportional zur Abweichung von 50:50.
        //
        // KEIN PHYSIKALISCHER EXPONENT, und das gehoert dazu: hier stand zuerst 0,85 als
        // Lastempfindlichkeit eines Rennreifens - physikalisch begruendet und in diesem
        // Modell unbrauchbar. Gemessen: bei 39 Prozent vorn ergab das frontCap 0,81, und weil
        // frontUse gegen eine VOLLE Kapazitaet kalibriert ist, wurde die Wurzel null und die
        // Lenkung klebte am Notboden von 0,12 - 5 Grad Einschlag bei 140 km/h, unfahrbar. Der
        // Reibkreis saettigt schon bei zehn Prozent Absenkung.
        //
        // Die Zahl ist also eine Abstimmung und keine Reifeneigenschaft. Sie wird gemessen
        // und nicht hergeleitet, und sie steht hier als das, was sie ist.
        //
        // 0,15 ist gemessen. Uebertragener Winkel bei 140 km/h unter Vollbremsung, mit der
        // Lenkkalibrierung 2,0, die Pro fuehrt:
        //
        //   Staerke   neutral   F1    GT3 Mitte   GT3 Heck
        //   0,15        26       21       20         13     <- geordnet, keiner am Boden
        //   0,30        26       15       11         11     <- zwei am Notboden
        //   0,45        26       11       11         11     <- alle am Notboden
        //
        // Ab 0,30 kleben Layouts am Notboden von 0,12, und dann sind sie nicht mehr
        // unterscheidbar, sondern nur noch alle unfahrbar. Bei 0,15 lenken bei 60 km/h alle
        // noch (45 bis 39 Grad), und die Reihenfolge folgt der Vorderachslast.
        //
        // SEIT v1.0.45 bleibt die Nase unter Bremsen laenger belastet (brakeStealLast, wf),
        // und steerGripRef ist der layout-unabhaengige Kalibrierbezug. Damit ist die alte
        // Messung ("ab 0,30 am Notboden") ueberholt: der gemessene Grip liegt bei 0,5 weit
        // ueber der Trockenreserve (gt3rear 0,77), und die Spanne zwischen neutral und Heck
        // betraegt 5 Grad - genug, um die Layouts zu unterscheiden, ohne dass eines klebt.
        // v1.1.3: zurueck auf 0,15 (1.0.43 hatte 0,5 - dauerhaft bis zu 23 % weniger Lenkung bei
        // nicht neutralen Antriebslayouts).
        frontAxleEffect: 0.15,

        // ---- Einspurmodell (Instrument) ----------------------------------------------
        //
        // Die Schraeglaufsteifigkeit der GANZEN Achse bei voller Last, in Newton je Radiant.
        // Aufgeteilt wird sie nach der Achslast, damit der Eigenlenkgradient allein aus der
        // Verteilung folgt - zwei unabhaengige Zahlen je Achse waeren die Gelegenheit, dass
        // Layout und Eigenlenkverhalten auseinanderlaufen.
        //
        // Der Betrag ist eine Klassenschaetzung fuer einen Rennreifen (etwa 1200 N/Grad je
        // Achse). Er setzt die Zeitkonstante der Gierdynamik; auf sie kommt es an, nicht auf
        // die absolute Kraft, denn eine Kraft kann dieses Modell ohnehin nicht ausgeben.
        corneringStiffness: 140000,
        // Fahrzeugmasse in kg. Nur fuer das Einspurmodell - der Vortrieb rechnet mit
        // massFactor, das gegen eine Messung kalibriert ist und hiervon unberuehrt bleibt.
        vehicleMassKg: 1300,
        // 0 schaltet das Modell ab: dann bleiben alle Anzeigen leer statt zu luegen.
        yawModelEffect: 1,
        // Lastempfindlichkeit der Achssteifigkeit. WESENTLICH und nicht Feinschliff: mit
        // strikter Proportionalitaet (Exponent 1) kuerzt sich der Eigenlenkgradient exakt
        // weg - kU = m*f/(C*f) - m*(1-f)/(C*(1-f)) = 0 fuer JEDE Verteilung -, und das Modell
        // meldete jedes Layout als neutral. 0,85 ist der uebliche Bereich fuer einen
        // Rennreifen.
        stiffnessLoadExp: 0.85,

        // loadFrontOnPower und loadFrontOnBrake standen HIER als eigene Felder (0,20 und
        // 0,80). Sie sind weggefallen, weil sie 0,5 -/+ transferK sind - dieselbe Geometrie
        // an einem zweiten Ort. Mit veraenderlicher statischer Achslast waere jede
        // Layout-Wahl eine stille Verschiebung der Kalibrierung gewesen.
        //
        // Gerechnet wird sie von loadOnPower() und loadOnBrake() weiter unten. Der Grund fuer
        // die Normierung bleibt derselbe wie vorher: der Vortrieb ist auf das
        // Vollgas-Gleichgewicht bezogen und nicht auf 50:50, damit die gemessene Anfahrzeit
        // genau so bleibt, wie kalibriert - und das gilt jetzt fuer JEDES Layout, weil
        // Zaehler und Nenner zusammen wandern.
        upshiftRpm: 8800,
        downshiftRpm: 4200,
        shiftMs: 120,     // a sequential swaps far quicker than the old 180ms

        // Reverse: pulls a little weaker than 1st and is capped well below it. At its cap
        // the byte reaches exactly -0.5 = delta -64, the ONLY reverse depth ever confirmed
        // on the real car.
        neutralRevTau: 0.22,   // free-rev lag out of gear; an engine is not a switch
        reverseStandstillKmh: 0.05,
        // Halved from 0.22: reverse is for manoeuvring on a small floor, so 31 km/h on the
        // display is plenty. reverseOutputSpan below caps the byte on top of this, which
        // makes R both slower and weaker than forward.
        reverseTopFrac: 0.11,
        // v1.1.11: Anteil davon, den der Fahrer rueckwaerts bekommt (Regler "Tempo rueckwaerts",
        // Vorgabe 50 %). Der Autopilot faehrt mit dem vollen Wert (inputs.apFaehrt).
        reverseTempo: 0.5,
        reverseRatio: 3.00,
        reverseOutputSpan: 0.50,
        // v2.1.52: Automatisches Rueckwaertsfahren in Automatik (ab Werk auf frischen Instanzen aus fuer
        // bitgleiche Ghosts/NPCs/Tests; Spieler-Engines schalten es in 50-drive.js standardmaessig ein).
        autoBrakeReverse: false,
        autoBrakeReverseMs: 1000,
      };
      this.state = {
        speedKmh: 0,          // SIGNED: negative means reversing
        virtualSpeed: 0,      // |speedKmh| / topSpeedKmh — deliberately UNSIGNED, because
                              // sound, steering limit and HUD all expect a 0..1 magnitude
        // Three modes now. Neutral is the STARTING state, the way you find a real car:
        // nothing engaged, engine free to rev.
        driveMode: 'neutral', // 'neutral' | 'forward' | 'reverse'
        neutralRpm: 0,        // lagged free-rev value, 0..1 of the usable rev range
        brakeRevHold: 0,      // s gehalten im Stand auf Bremse fuer Auto-Rueckwaerts
        brakeRevAuto: false,  // true: R per 1-s-Bremse eingelegt (Bremse faehrt rueckwaerts, Gas bremst/wechselt vorwaerts)
        currentGear: 0,
        rpm: IDLE_RPM,
        rpmFrac: 0,           // (rpm - idle) / (redline - idle)
        onLimiter: false,
        gripLong: 1, // longitudinal share of the grip budget — see the friction circle
        aquaFactor: 1,
        fuelLoad: 0,      // 0..1, written from outside each tick; 0 keeps the car light
        massFactor: 1,    // >1 = heavier than the calibrated car
        // Erfolgsballast der Meisterschaft (73-meisterschaft.js): beim Rennstart einmal gesetzt, im Takt nur
        // eine Multiplikation auf massFactor. 1 = kein Ballast (ausserhalb eines Meisterschafts-Events immer).
        ballastFaktor: 1,
        // SETUP JE AUTO (98i-setup.js, v1.4.54): beim Start einmal gesetzt, im Takt nur Faktoren. Gelesen wird
        // jedes Feld mit Rueckfall (|| 1 bzw. || 0): Messaufbauten tauschen Zustaende aus, und ein fehlendes Feld
        // darf kein NaN ins Tempo tragen. Die Werte
        // hier sind neutral (das Auto rechnet bitgleich wie ohne Setup): 0 = Bremsbalance aus der
        // Abstimmung, -1 = ABS wie Fahrgefuehl, 0 = keine TC, Leistung/Hoechsttempo/Luftwiderstand/
        // Bremse/Druck/Verbrauch 1, Abtrieb 0.
        setupBias: 0, setupAbs: -1, setupTc: 0, setupLeistung: 1, setupVmax: 1, setupDrag: 1,
        setupAero: 0, setupBremsF: 1, setupDruck: 1, setupVerbrauch: 1,
        tyreTempC: 20,
        // tyreWear bleibt der MITTELWERT aus links und rechts. Alle vorhandenen Leser -
        // der Balken im Cockpit, der Boxenstopp, die Griffrechnung - lesen weiter dieses
        // Feld und brauchen keine Aenderung. Die Aufteilung ist ein Zusatz, kein Umbau.
        tyreWear: 0,      // 0..1
        // Die Seitenmittel bleiben, weil Leser daran haengen - sie werden jetzt aus den vier
        // Raedern GERECHNET und nicht mehr selbst gefuehrt.
        tyreWearL: 0,
        tyreWearR: 0,
        // VIER RAEDER, Reihenfolge vorne links, vorne rechts, hinten links, hinten rechts.
        // Als Feld und nicht als vier Felder: alles, was damit passiert, passiert fuer alle
        // vier gleich, und vier Namen waeren vier Stellen, an denen einer vergessen wird.
        tyreWear4: [0, 0, 0, 0],
        tyreTemp4: [20, 20, 20, 20],
        load4: [1, 1, 1, 1],       // Radlast, 1 = Mittel
        // Der REINE Seitenanteil, ebenfalls 1 im Mittel und ohne die Achsaufteilung. Die
        // Bremsscheiben brauchen genau ihn: ihre Achsaufteilung kommt aus der Bremsbalance,
        // und beides zu multiplizieren hiesse, die Vorderachse zweimal zu bevorzugen.
        latShare4: [1, 1, 1, 1],
        brakeTemp4: [25, 25, 25, 25],
        brakeTempF: 25,
        brakeTempR: 25,
        brakeFade: 0,     // 0..brakeFadeMax, Anteil verlorener Bremskraft
        brakeKalt: 0,     // v1.5.101 (H2): 0..brakeColdMax, Anteil verlorener Bremskraft wegen kalter Scheiben
        // Von aussen gesetzt, siehe dirtyAirEffect. 0 = freie Luft.
        dirtyAir: 0,
        tyrePull: 0,      // Lenk-Offset aus der Ungleichheit, in Servo-Einheiten
        tyreGrip: 1,      // combined temperature and wear factor, 1 = nothing simulated
        // Der RUHEWERT, und er folgt dem Layout: bei einem Heckmotor liegt das Auto im
        // Stand hinten tiefer. Er wird im Konstruktor aus loadFrontStatic gesetzt, nicht
        // hier festgeschrieben - sonst zeigte die Radlastanzeige beim ersten Takt 50:50 und
        // sprang danach.
        loadFront: 0.5,   // wird aus loadFrontStatic gesetzt; >0.5 heisst vorne tiefer
        longUse: 0,       // lagging longitudinal demand, signed: + drive, - brake
        steerGrip: 1,     // front lateral capacity left over, 1 = static baseline
        gLat: 0, gLong: 0, // for the G plot
        // Fuer die Laengs-G-Anzeige: das Tempo des letzten Takts. gLong ist seit v0.4.52 die
        // gemessene Aenderung der Geschwindigkeit und nicht mehr die Bremsanforderung -
        // siehe die Begruendung dort.
        gLongV: undefined,
        engineLoad: 0,        // pedal opening actually applied — drives sound VOLUME
        dampedSteering: 0,
        // Der Lenkwunsch NACH Reibkreis und Aquaplaning, aber VOR der Kalibrierung und vor
        // dem Deckel. Ohne ihn ist nicht messbar, wie viel die Kalibrierung ueberhaupt
        // zurueckholt - und was sich nicht messen laesst, kann man nicht einstellen.
        steerDemand: 0,
        // ---- Einspurmodell. ALLE Instrument, keines stellt die Lenkung. ----
        yawRate: 0,        // rad/s, positiv = Rechtsdrehung
        slipAngle: 0,      // rad, Schwimmwinkel am Schwerpunkt
        alphaFront: 0,     // rad, Schraeglaufwinkel vorn
        alphaRear: 0,      // rad, Schraeglaufwinkel hinten
        ayModel: 0,        // m/s^2, gerechnete Querbeschleunigung
        kU: 0,             // s^2/m, Eigenlenkgradient: >0 untersteuernd
        yawSteady: 0,      // rad/s, stationaere Gierrate zum aktuellen Lenkwinkel
        latUse: 0,         // Querausnutzung des Reibkreises, 0..1 - treibt das Quietschen
        // Pacejka-Modus: Wirkfaktor vorn (1 = voll), Zuschlag hinten, Richtung des Rutschens,
        // Ausnutzung beider Achsen relativ zur Haftgrenze (1 = am Scheitel) und der Zustand
        // fuer Anzeige, Vibration und Quietschen: '' | 'unter' | 'ueber'.
        pacUnter: 1, pacUeber: 0, pacRichtung: 0, pacNutzV: 0, pacNutzH: 0, pacZustand: '',
        // Antriebsfaktor waehrend des Rutschens (1 = voll), wie lange der Rutsch schon haelt,
        // und ob er unter Gas kam (fuer die Vibration).
        pacVortrieb: 1, pacHaltSeit: 0, pacLeistung: false,
        // v2.1.73 Ants (WIP): aktiver Gas- & Lenkschub beim Uebersteuern (klingt ab / bei Gegenlenken 0).
        antsSchub: 0, antsLenk: 0, antsPhase: 0,
        // ayUse und vLimitKmh standen hier und liest jetzt niemand mehr. Sie waren fuer eine
        // Anzeige gedacht, die gefahren gemessen dauerhaft am Anschlag stand - siehe den
        // Skalenwiderspruch in yawStep. Ein Zustandsfeld ohne Leser ist toter Ballast, und
        // eine Groesse, die nur in einer verworfenen Anzeige Sinn hatte, gehoert nicht in den
        // Zustand.
        isShifting: false,
        // Restzeit der Schaltunterbrechung in Sekunden. Sie laeuft ueber dt und nicht
        // ueber einen Zeitgeber - siehe die Herleitung an triggerShift().
        shiftLeft: 0,
        absActive: false,
        lastAbsRumble: 0,
        // v2.0.32: Echt-Auto LibreCorsa Live-Zustand (Nick-Aero, 14-Hz-ABS, Lockup, 23-Hz-TC, Lamellensperre, Nachlauf).
        lcNick: 0, lcAbsAn: 0, lcAbsPh: 0, lcAbsDruck: 1, lcRadBlock: 0,
        lcTcAn: 0, lcTcCut: 0, lcTcI: 0, lcTcPh: 0,
        lcDiff: 0, lcCaster: 0, lcBremsF: 1, lcVortrieb: 1, lcAbsLvl: 5, lcTcLvl: 5,
      };
      this.outputs = { motorPWM: 0, servoAngle: 0, lights: { head: false, brake: false } };
      this.rebuildGearModel(); // must run BEFORE calibrateAccel — it needs rpmScale
      this.calibrateAccel();

      // Der Zustand, GEGEN DEN GEFITTET WURDE. Die Sollwerte der GT3-Tabelle (0-100 in
      // 3,1 s, 100-0 in 2,1 s) gelten fuer genau diese Konfiguration und fuer keine andere.
      // Die Messaufbauten stellen ihn her, bevor sie messen, und legen danach zurueck.
      //
      // Er wird GANZ kopiert und nicht aufgezaehlt: eine Liste von Feldern ist bei einem
      // Konfigurationsobjekt immer unvollstaendig, und die fehlende Zeile faellt erst auf,
      // wenn eine Messung nicht mehr reproduzierbar ist.
      //
      // gears braucht dabei eine EIGENE Kopie, seit es Getriebearten gibt. Object.assign
      // ist flach, also traegt der Bezug sonst denselben Verweis wie die Konfiguration und
      // wandert bei jedem Getriebewechsel mit. Die Folge wuesste man erst spaeter: die
      // Messaufbauten stellen mit Object.assign(cfg, calibRef) den gefitteten Zustand her,
      // und dort snappen ratioRef, rpmScale, upshiftRpm und shiftMs als Skalare
      // automatisch auf die GT3-Werte zurueck. Ohne eigene Kopie blieben die
      // UEBERSETZUNGEN dabei die des gewaehlten Getriebes - GT3-Schaltpunkte auf
      // F1-Zahnraedern, und die Messung waere still falsch statt offen anders.
      //
      // Und er steht HIER, am Ende des Konstruktors, nicht vor rebuildGearModel(): rpmScale
      // und accelCalibration sind ABGELEITETE Groessen, die erst dort entstehen. Weiter oben
      // aufgenommen traegt der Bezug ihre Startwerte - rpmScale = 0 -, und ein Messaufbau,
      // der ihn herstellt, schaltet damit das Drehzahlmodell ab. Gemessen sah das aus wie
      // eine streng lineare Beschleunigung (1,38 / 2,70 / 4,02 / 5,36 s), also wie ein Auto
      // ohne Luftwiderstand. Am Ende aufgenommen braucht der Aufbau keine Ausnahmeliste.
      this.calibRef = Object.assign({}, this.config);
      this.calibRef.gears = this.config.gears.map(g => ({ ratio: g.ratio, topFrac: g.topFrac }));
      // Das Layout ZULETZT anwenden, nach calibRef: die Vorgabe ist neutral und aendert
      // nichts, aber ein Layout, das vor dem Kalibrierbezug gesetzt wuerde, waere danach
      // nicht mehr davon zu unterscheiden - und physConfigDiff() koennte es nicht melden.
      this.applyLayout('neutral');
    }

    // ---- PACEJKA-MODUS: Reifen mit Scheitel, und das formt den Lenkbefehl --------------
    //
    // BESTELLT: "Bau es in dieser Runde mit ein. Nenn den 4. Modus Pacejka. Beim Unter- und
    // Uebersteuern soll Controllervibration getriggert werden und Reifengeraeusche."
    //
    // DIE MAGIC FORMULA (Pacejka & Bakker 1992) beschreibt die Seitenkraft eines Reifens
    // ueber seinem Schraeglauf: erst fast linear, dann ein Scheitel, danach faellt sie ab.
    //     y(u) = sin(C * atan(B*u - E*(B*u - atan(B*u))))
    // Hier NORMIERT: u = 1 ist der Scheitel (B wird dafuer einmal ausgerechnet, siehe
    // pacB), y(1) = 1 ist die groesste Kraft.
    //
    // WARUM NICHT DIREKT IM EINSPURMODELL. yawStep rechnet mit echten Einheiten, und dort
    // steht der Skalenwiderspruch beschrieben: 45 Grad Lenkbereich eines Modellautos bei
    // Tempi eines echten ergeben 21 g. Ein Pacejka-Reifen in diesem Modell waere bei jeder
    // Kurve weit hinter dem Scheitel - der Modus haette dauernd die Lenkung beschnitten.
    // Die Ausnutzung kommt deshalb aus der Groesse, die gefahren kalibriert ist: der
    // Querausnutzung des Reibkreises (latUse, hier ohne den Deckel bei 1), geteilt durch die
    // einstellbare Haftgrenze.
    //
    // JE ACHSE ueber die Achslast, die schon da ist (loadFront): Gas entlastet vorn, also
    // schiebt ein Auto unter Gas frueher ueber die Vorderraeder; Bremsen entlastet hinten,
    // also kommt beim Anbremsen das Heck. Hinten zehrt zusaetzlich der Antrieb am Budget
    // (Heckantrieb): wer mitten in der Kurve Gas gibt, hat hinten weniger Seitenhalt.
    //
    // WAS DARAUS FOLGT, am Befehl an das echte Auto:
    //   Untersteuern: vorn hinter dem Scheitel. Der Winkel wird auf das gekuerzt, was der
    //     Reifen noch an Kraft bringt (y(u)/u). Mehr Einschlag bringt dann nichts mehr -
    //     jenseits des Scheitels sogar weniger.
    //   Uebersteuern: hinten weiter hinter dem Scheitel als vorn. Das Heck kommt, die App
    //     gibt Einschlag IN die Kurve dazu, der Fahrer muss gegenlenken. Gegenlenken faengt
    //     es: dann klingt der Zuschlag schnell ab.
    // Unterhalb des Scheitels aendert sich NICHTS, auch nicht ein bisschen: der Modus soll
    // sich im normalen Fahren anfuehlen wie "Physik" und erst am Limit anders werden.
    pacejkaStep(dt, inputs) {
      // (pacGasFaktor steht als freie Funktion daneben, damit ein Test sie ohne Motor rechnen kann.)
      const st = this.state, cfg = this.config;
      // v1.3.88: auf einer Oelspur (Zufallsevents, cfg.zevOel) kommt das Heck auch ohne den Schalter.
      // v2.1.73: im Modus 'Ants (WIP)' (cfg.ants) ist Uebersteuern immer aktiv.
      const heck = !!cfg.pacejkaUebersteuern || !!cfg.ants || cfg.zevOel > 0;
      const gas = inputs ? Math.max(0, inputs.throttle || 0) : 0;
      const bremse = inputs ? Math.max(0, inputs.brake || 0) : 0;
      const kmhAnteil = Math.abs(st.speedKmh) / cfg.topSpeedKmh;
      const lenk = this.state.dampedSteering;
      const quer = Math.abs(lenk) * kmhAnteil * cfg.corneringLoad
                   / Math.max(0.1, cfg.pacejkaGrenze);
      const grip = Math.max(0.2, (st.tyreGrip === undefined ? 1 : st.tyreGrip) * cfg.gripScale)
        * (1 + (st.setupAero || 0) * kmhAnteil * kmhAnteil);   // v1.4.54 Heckfluegel
      // v1.1.3: die entlastete Vorderachse (vorn > 1, unter Gas) zaehlt hier nicht mehr - sie
      // liess uV ueber 1 springen. Die Gas-Seite kommt stetig ueber pacGasFaktor (siehe config).
      // Die belastete (Bremse, vorn < 1) bleibt.
      const vorn = Math.max(0.6, Math.min(1,
        cfg.loadFrontStatic / Math.max(0.05, st.loadFront)));
      const hinten = Math.max(0.6, Math.min(1.6,
        (1 - cfg.loadFrontStatic) / Math.max(0.05, 1 - st.loadFront)));
      // Der Antrieb nimmt hinten Seitenhalt: Reibkreis, 0,7 ist sein Anteil am Budget.
      const antrieb = Math.max(0, Math.min(1, st.longUse)) * 0.7;
      const rest = Math.sqrt(Math.max(0.2, 1 - antrieb * antrieb));
      const uV = quer * vorn / grip;
      let uH = quer * hinten / grip / rest / Math.max(0.5, cfg.pacejkaHeckReserve);
      // LEISTUNGSUEBERSTEUERN: viel Gas nimmt hinten zusaetzlich Seitenhalt (siehe config).
      // v1.1.3: stetig ab 40 % Gas (Smoothstep bis Vollgas) statt Knick bei 55 %.
      const leistung = heck && gas > 0.4;
      if (leistung) {
        const x = Math.min(1, (gas - 0.4) / 0.6);
        // v1.4.54 TC aus dem Setup: nimmt dem Leistungsuebersteuern bis 80 %.
        uH *= 1 + cfg.pacejkaLeistung * x * x * (3 - 2 * x) * (1 - 0.8 * (st.setupTc || 0));
      }
      st.pacNutzV = uV; st.pacNutzH = uH;
      const C = cfg.pacejkaC, E = cfg.pacejkaE, B = pacB(C, E);
      const wirk = (u) => (u <= 1 ? 1 : pacY(u, B, C, E) / u);
      // Vorn: Wirkfaktor auf den Winkel, weich nachgefuehrt (80 ms), damit es kein Zucken ist.
      // v1.1.3: dazu die stetige Gas-Seite (pacGasMax/pacGasExp, Regler "Lenkentlastung unter Gas").
      let zielU = wirk(uV) * pacGasFaktor(cfg, st.longUse);
      // v1.4.54 ABS aus dem Setup: beim Bremsen bleibt am Limit mindestens so viel Einschlag.
      if (st.setupAbs > 0 && bremse > 0.05) zielU = Math.max(zielU, Math.min(1, st.setupAbs));
      st.pacUnter += (zielU - st.pacUnter) * (1 - Math.exp(-dt / 0.08));
      // Hinten: nur, wenn das Heck WEITER jenseits ist als die Front - sonst ist es Schieben.
      let zielO = 0;
      const richtung = Math.sign(lenk);
      // Gegenlenken: Stick gegen die Rutschrichtung faengt das Auto.
      const gegen = !!(st.pacRichtung && richtung && richtung !== st.pacRichtung);
      if (heck && uH > 1 && uH > uV) {
        if (!st.pacRichtung && richtung) st.pacRichtung = richtung;
        if (!gegen) zielO = Math.min(cfg.pacejkaUeberMax, 1 - wirk(uH));
        if (zielO > 0) st.pacLeistung = leistung;
      }
      // v1.4.54 TC: unter Gas faengt die Regelung das Heck zur Haelfte ab (Stufe 5).
      if (st.setupTc > 0 && gas > 0.4) zielO *= 1 - 0.5 * st.setupTc;
      // DER RUTSCH HAELT. Einmal gekommen, klingt das Heck nicht mehr von selbst ab - auch
      // mit losgelassenem Stick lenkt das Auto weiter ein, bis man gegenlenkt oder vom Pedal
      // geht. Deckel: pacejkaHaltMax Sekunden, und nicht bei Schritttempo.
      // v1.1.3: nicht mehr an/aus an der 20-%-Schwelle - der Rutsch haelt im Verhaeltnis zum
      // Pedal (voll ab 40 %, darunter anteilig), etwas vom Gas gehen faengt ihn also etwas.
      const pedalHalt = Math.min(1, Math.max(gas, bremse) / 0.4);
      if (heck && st.pacUeber > 0.05 && st.pacRichtung && !gegen && pedalHalt > 0
          && kmhAnteil > 0.15 && st.pacHaltSeit < cfg.pacejkaHaltMax) {
        zielO = Math.max(zielO, st.pacUeber * pedalHalt);
        st.pacHaltSeit += dt;
      }
      const tau = zielO > st.pacUeber ? 0.12 : (gegen ? 0.1 : 0.25);
      st.pacUeber += (zielO - st.pacUeber) * (1 - Math.exp(-dt / tau));
      if (st.pacUeber < 0.005 && zielO === 0) {
        st.pacUeber = 0; st.pacRichtung = 0; st.pacHaltSeit = 0; st.pacLeistung = false;
      }
      // VORTRIEB: der Antrieb im naechsten Takt (update() liest ihn beim Schub).
      st.pacVortrieb = heck
        ? 1 - cfg.pacejkaRutschVortrieb * Math.min(1, st.pacUeber / Math.max(0.01, cfg.pacejkaUeberMax))
        : 1;
      st.pacZustand = st.pacUeber > 0.03 ? 'ueber' : (st.pacUnter < 0.97 ? 'unter' : '');
      // v2.1.73 Ants (WIP): bei Uebersteuern gezielter Gas- und Lenkschub (nutzt Byte 8 = 0xFF
      // ohne geschwindigkeitsabhaengige Lenkwinkelbegrenzung der Fahrzeugfirmware). Gegenlenken
      // oder Bremsen bricht beide Schuebe sofort ab, damit das Auto sauber gefangen wird.
      if (cfg.ants) {
        if (st.pacUeber > 0.03 && st.pacRichtung && !gegen && bremse <= 0.05 && kmhAnteil > 0.14) {
          st.antsPhase = Math.min(1.5, (st.antsPhase || 0) + dt);
          const antsSt = Math.min(1, st.pacUeber / Math.max(0.05, cfg.pacejkaUeberMax));
          st.antsLenk = st.pacRichtung * (cfg.antsLenkSchub || 0.22) * antsSt * Math.exp(-st.antsPhase * 0.95);
          st.antsSchub = (cfg.antsGasSchub || 0.24) * antsSt * Math.exp(-st.antsPhase * 1.15);
        } else {
          st.antsLenk = 0; st.antsSchub = 0; st.antsPhase = 0;
        }
      } else {
        st.antsLenk = 0; st.antsSchub = 0; st.antsPhase = 0;
      }
      this.outputs.servoAngle = Math.max(-1, Math.min(1,
        this.outputs.servoAngle * st.pacUnter + st.pacRichtung * st.pacUeber + (st.antsLenk || 0)));
    }

    // ---- GRAN HYBRISMO / ASSETTO CARRERA: der Pacejka-Schritt, verfeinert ------------------
    // v1.2.62 als "Gran Accelerato" (ACC-/GT7-Vorschlaege: Abtrieb, Tempo-Lenkung,
    // Selbstzentrierung, Lastempfindlichkeit, weicheres Uebersteuern, und die GIERRATE wird
    // gefahren statt nur angezeigt). Seit v1.3.5 zwei Auspraegungen mit eigenen Werten
    // (GRAN_WERTE, 50-drive.js):
    //   Gran Hybrismo (granArt 'gran', wie Gran Turismo Sport): viel Grip, flacher Reifenscheitel,
    //     kaum Lastwechsel, Stabilitaetshilfe (Uebersteuern wird sanft gegengelenkt), ABS-Gefuehl.
    //   Assetto Carrera ('acc', wie Assetto Corsa Competizione): Gier aus der Lastverlagerung
    //     (Trail-Braking dreht ein, Lupfen laesst das Heck kommen), scharfer Scheitel, Reifen
    //     mit warmem Fenster, Untersteuern beim Ueberfahren, keine Hilfen.
    // KORREKTUREN v1.3.5 (vorher wirkungslos oder verkehrt):
    //   - Tempo-Lenkung und Selbstzentrierung formten nur die Rechengroesse lenk, NICHT
    //     servoAngle - am Auto kam keins von beiden an. Jetzt Faktoren auf den Servo.
    //   - granLastEmpf verstaerkte die Lastwechsel (1 + k*(vorn-1)), obwohl der Kommentar das
    //     Gegenteil versprach. Jetzt degressiv: die entlastete Achse behaelt relativ mehr Griff.
    //   - Der Schalter "Uebersteuern" (pacejkaUebersteuern) wurde ignoriert: das Heck kam immer,
    //     und der Rutsch hielt auch ohne Stick. Jetzt nur mit Schalter oder im Modus selbst
    //     (granHeck), und HALTEN nur mit Schalter (v1.1.25 BESTELLT: kein Weiterlenken ohne Stick).
    //   - pacLeistung (Rumble "rutschen") stand bei jedem Uebersteuern auf true, auch ohne Gas.
    granStep(dt, inputs) {
      if (this.config.granArt === 'librecorsa') { this.libreCorsaStep(dt, inputs); return; }
      const st = this.state, cfg = this.config;
      const gas = inputs ? Math.max(0, inputs.throttle || 0) : 0;
      const bremse = inputs ? Math.max(0, inputs.brake || 0) : 0;
      const kmhAnteil = Math.abs(st.speedKmh) / Math.max(0.1, cfg.topSpeedKmh);
      const roh = inputs ? (inputs.steering === undefined ? 0 : inputs.steering) : 0;
      const tempo = kmhAnteil * kmhAnteil;
      // Tempoabhaengige Lenkung: mit Tempo wird der Einschlag feiner.
      const tempoF = 1 / (1 + cfg.granLenkTempo * tempo);
      // Selbstzentrierung (Nachlauf) als Zustand: ohne Lenkeingabe klingt der Faktor ab (bei
      // Tempo schneller), mit Lenkeingabe steht er sofort wieder auf 1. Eine reine Rechnung je
      // Takt (wie bis 1.3.4) sprang bei granZentrier 0,7 in einem Takt auf null.
      if (st.granZentr === undefined) st.granZentr = 1;
      if (Math.abs(roh) < 0.02 && cfg.granZentrier > 0) {
        st.granZentr *= Math.exp(-cfg.granZentrier * 60 * (0.5 + 0.5 * kmhAnteil) * dt);
      } else {
        st.granZentr = 1;
      }
      const lenkF = tempoF * st.granZentr;
      const lenk = st.dampedSteering * lenkF;

      // ---- DYNAMISCHE GIERREGELUNG (Einspurmodell als Stellglied) -------------------------
      // Der Wunsch-Gier folgt aus dem Eigenlenkgradienten des Layouts (vorn/mittel/heck),
      // die Ist-Gier laeuft ihm mit der Traegheit nach. Das ist das "Einlenken" eines echten
      // Autos: erst dreht es ein, dann haelt es. Der Fehler zwischen Wunsch und Ist gibt beim
      // Einlenken einen kleinen Zuschlag (das Auto dreht EIN, statt zu springen); am Limit
      // (vorn schiebt) verpufft er, weil mehr Einschlag dann nichts mehr bringt.
      const v = Math.abs(st.speedKmh) * REAL_SCALE / 3.6;   // m/s, echtes Mass
      let rZiel = 0, gierAufbau = 0;
      if (v > 2) {
        const L = cfg.wheelbaseM, m = cfg.vehicleMassKg, p = cfg.stiffnessLoadExp;
        const Cv = cfg.corneringStiffness * Math.pow(cfg.loadFrontStatic, p);
        const Ch = cfg.corneringStiffness * Math.pow(1 - cfg.loadFrontStatic, p);
        const kU = (m * cfg.loadFrontStatic) / Cv - (m * (1 - cfg.loadFrontStatic)) / Ch;
        const delta = lenk * STEER_MAX_DEG * Math.PI / 180;
        rZiel = delta * v / Math.max(1e-6, L + kU * v * v);
        if (st.granYaw === undefined) st.granYaw = 0;
        const rAlt = st.granYaw;
        st.granYaw = rAlt + (rZiel - rAlt) * Math.min(1, dt / cfg.granYawTau);
        // Aufbauanteil: der Zuschlag, solange die Gier der Wunsch-Gier hinterherhinkt. Vorzeichen
        // behalten, damit der Zuschlag auch in einer Linkskurve nach links lenkt (nicht nur rechts).
        gierAufbau = Math.max(-0.3, Math.min(0.3, (rZiel - st.granYaw) / Math.max(0.1, Math.abs(rZiel))));
      }

      // ---- Reibkreis mit Abtrieb, Reifenfenster und Lastempfindlichkeit -----------------
      const quer = Math.abs(lenk) * kmhAnteil * cfg.corneringLoad
                   / Math.max(0.1, cfg.pacejkaGrenze);
      // Abtrieb (Downforce): der Griff waechst mit dem Quadrat des Tempos.
      const aero = 1 + cfg.granAeroK * tempo;
      // Reifen: granTempEinfluss skaliert, wie stark der Reifenzustand (kalt, heiss, abgefahren)
      // auf die Haftgrenze durchschlaegt (Hybrismo wenig, Assetto Carrera mehr als Pacejka), und
      // granTempOpt legt im warmen Fenster um tyreOptimalC einen Griff-Zuschlag darauf.
      const rallyeOhneSim = typeof VF !== 'undefined' && VF && VF.aktiv && !!VF.rallye;
      const tg = rallyeOhneSim ? 1 : (st.tyreGrip === undefined ? 1 : st.tyreGrip);
      let reifen = 1 + cfg.granTempEinfluss * (tg - 1);
      if (!rallyeOhneSim && cfg.granTempOpt > 0 && cfg.tyreEffect > 0 && typeof st.tyreTempC === 'number') {
        const d = (st.tyreTempC - cfg.tyreOptimalC) / 12;
        reifen *= 1 + cfg.granTempOpt * Math.min(1, cfg.tyreEffect) * Math.exp(-d * d);
      }
      const grip = Math.max(0.2, Math.max(0.3, reifen) * cfg.gripScale) * aero * (cfg.granGripPlus || 1)
        * (1 + (st.setupAero || 0) * tempo);   // v1.4.54 Heckfluegel (tempo = Anteil im Quadrat)
      const vorn = Math.max(cfg.granVornMin, Math.min(1, cfg.loadFrontStatic / Math.max(0.05, st.loadFront)));
      const hinten = Math.max(0.6, Math.min(cfg.granHintenMax, (1 - cfg.loadFrontStatic) / Math.max(0.05, 1 - st.loadFront)));
      // DEGRESSIVE Lastempfindlichkeit: der Reibwert sinkt mit der Radlast, mu = mu0*(1-k*(l-1))
      // mit l = Last/Ruhelast = 1/vorn. Die Ausnutzung bekommt den Kehrwert davon: die belastete
      // Achse gewinnt weniger, die entlastete verliert weniger - das Auto bleibt unter Last gutmuetig.
      const k = cfg.granLastEmpf;
      const lastF = 1 / Math.max(0.5, 1 - k * (1 / vorn - 1));
      const lastH = 1 / Math.max(0.5, 1 - k * (1 / hinten - 1));
      const antrieb = Math.max(0, Math.min(1, st.longUse)) * 0.7;
      const rest = Math.sqrt(Math.max(0.2, 1 - antrieb * antrieb));
      const uV = quer * vorn / grip * lastF;
      let uH = quer * hinten / grip / rest
               / Math.max(0.5, cfg.granHeckReserve || cfg.pacejkaHeckReserve) * lastH;
      // Das Heck kommt nur mit dem Schalter "Uebersteuern" oder im Modus selbst (granHeck).
      const heck = !!cfg.pacejkaUebersteuern || cfg.granHeck > 0 || cfg.zevOel > 0;
      const leistung = heck && gas > 0.4;
      if (leistung) {
        const x = Math.min(1, (gas - 0.4) / 0.6);
        // v1.4.54 TC aus dem Setup: nimmt dem Leistungsuebersteuern bis 80 %.
        uH *= 1 + cfg.pacejkaLeistung * x * x * (3 - 2 * x) * (1 - 0.8 * (st.setupTc || 0));
      }
      st.pacNutzV = uV; st.pacNutzH = uH;
      const C = cfg.granC || cfg.pacejkaC;
      const E = (cfg.granE === null || cfg.granE === undefined) ? cfg.pacejkaE : cfg.granE;
      const B = pacB(C, E);
      const wirk = (u) => (u <= 1 ? 1 : pacY(u, B, C, E) / u);
      // v1.5.101 (H1, nur LibreCorsa): die Lenkhilfe haelt die Vorderachse am Scheitel der Reifenkurve. Ueberlenken
      // bringt dann keinen Kraftverlust mehr (die Kraft bleibt die des Scheitels), statt ueber den Scheitel zu rutschen.
      const lcHilfe = cfg.granArt === 'librecorsa' && cfg.lenkHilfe !== false;
      const uSp = lcHilfe ? pacScheitel(B, C, E) : Infinity;
      let zielU = (uV > uSp ? pacY(uSp, B, C, E) / uV : wirk(uV)) * pacGasFaktor(cfg, st.longUse);
      // ABS-Gefuehl: beim Bremsen bleibt am Limit mindestens granAbs vom Einschlag.
      // v1.4.54: ein ABS aus dem Setup (setupAbs >= 0) ersetzt das des Fahrgefuehls.
      const absW = st.setupAbs >= 0 ? st.setupAbs : cfg.granAbs;
      if (absW > 0 && bremse > 0.05) zielU = Math.max(zielU, Math.min(1, absW));
      st.pacUnter += (zielU - st.pacUnter) * (1 - Math.exp(-dt / 0.08));
      let zielO = 0;
      const richtung = Math.sign(lenk);
      // H1: mit Lenkhilfe zaehlt ein losgelassener Stick wie Gegenlenken (die Raeder stellen sich in Fahrtrichtung),
      // und ein Rutsch baut sich nur zur Haelfte auf (Rutsch einfangen).
      const gegen = !!(st.pacRichtung && richtung && richtung !== st.pacRichtung)
        || (lcHilfe && !!st.pacRichtung && Math.abs(roh) < 0.1);
      if (heck && uH > 1 && uH > uV) {
        if (!st.pacRichtung && richtung) st.pacRichtung = richtung;
        if (!gegen) zielO = Math.min(cfg.pacejkaUeberMax, 1 - wirk(uH));
        if (zielO > 0) st.pacLeistung = leistung;
      }
      // v1.4.54 TC: unter Gas faengt die Regelung das Heck zur Haelfte ab (Stufe 5).
      if (st.setupTc > 0 && gas > 0.4) zielO *= 1 - 0.5 * st.setupTc;
      if (lcHilfe) zielO *= 0.5;   // H1: Rutsch einfangen
      // Gierdynamik-Rueckfuehrung (Einspurmodell-Instrument): der Schwimmwinkel stabilisiert
      // das Heck - zu viel Rutsch wird sanft abgefangen, statt zu kippen.
      if (cfg.granGier > 0 && Math.abs(st.slipAngle) > 0.04 && st.pacRichtung) {
        const richtungSlip = Math.sign(st.slipAngle);
        if (richtungSlip && richtungSlip === st.pacRichtung) {
          zielO *= Math.max(0, 1 - Math.min(1, cfg.granGier * Math.abs(st.slipAngle)));
        }
      }
      // DER RUTSCH HAELT nur mit dem Schalter (wie in pacejkaStep). Ohne ihn klingt er ab,
      // sobald der Stick nicht mehr in die Kurve zeigt - kein Weiterlenken ohne eigene Eingabe.
      const pedalHalt = Math.min(1, Math.max(gas, bremse) / 0.4);
      if (cfg.pacejkaUebersteuern && st.pacUeber > 0.05 && st.pacRichtung && !gegen && pedalHalt > 0
          && kmhAnteil > 0.15 && st.pacHaltSeit < cfg.pacejkaHaltMax) {
        zielO = Math.max(zielO, st.pacUeber * pedalHalt);
        st.pacHaltSeit += dt;
      }
      // Weicherer Aufbau (granTauUeber), schnelleres Abklingen beim Gegenlenken.
      const tau = zielO > st.pacUeber ? cfg.granTauUeber : (gegen ? 0.1 : 0.25);
      st.pacUeber += (zielO - st.pacUeber) * (1 - Math.exp(-dt / tau));
      if (st.pacUeber < 0.005 && zielO === 0) {
        st.pacUeber = 0; st.pacRichtung = 0; st.pacHaltSeit = 0; st.pacLeistung = false;
      }
      st.pacVortrieb = heck
        ? 1 - cfg.pacejkaRutschVortrieb * Math.min(1, st.pacUeber / Math.max(0.01, cfg.pacejkaUeberMax))
        : 1;
      st.pacZustand = st.pacUeber > 0.03 ? 'ueber' : (st.pacUnter < 0.97 ? 'unter' : '');

      // ---- Servo formen ---------------------------------------------------------------
      // Tempo-Lenkung und Selbstzentrierung am uebertragenen Winkel (Korrektur v1.3.5).
      let servo = this.outputs.servoAngle * lenkF;
      // GIER AUS DER LASTVERLAGERUNG (granLastGier, Assetto Carrera): mehr Last vorn = mehr
      // Seitenkraft vorn, weniger hinten = das Auto dreht ein. dl = Verlagerung in Einheiten von
      // transferK (+1 Vollbremsung, -1 Vollgas). Bremsseite als Hoecker: leicht bremsen
      // (Trail-Braking) und Lupfen drehen am meisten ein, voll bremsen nicht mehr (dann
      // blockiert die Front - der Reibkreis kuerzt ohnehin). Gasseite mit 40 %: unter Zug
      // schiebt das Auto etwas, statt sich aufzustellen. Unter 30 % Tempo eingeblendet.
      if (cfg.granLastGier) {
        const dl = Math.max(-1, Math.min(1, (st.loadFront - cfg.loadFrontStatic) / Math.max(0.05, cfg.transferK)));
        const g = dl < 0 ? 0.4 * dl : (dl <= 0.4 ? dl : 0.4 * (1 - dl) / 0.6);
        servo *= 1 + cfg.granLastGier * g * Math.min(1, kmhAnteil / 0.3);
      }
      // Untersteuern kuerzt, Uebersteuern ergaenzt - abzueglich der Stabilitaetshilfe
      // (granStabi, Hybrismo): sie lenkt den Anteil sanft gegen, wie die Hilfe in GT Sport.
      servo = servo * st.pacUnter
              + st.pacRichtung * st.pacUeber * (1 - Math.max(0, Math.min(1, cfg.granStabi)));
      // Gier-Aufbau: beim Einlenken ein kleiner Zuschlag (das Auto dreht EIN), mit dem
      // Vorzeichen der Kurve. Er verpufft, sobald die Front ans Limit kommt (uV > 0,9) - dann
      // schiebt das Auto, und mehr Einschlag hilft nicht mehr. Auch bei Uebersteuern (uH > 0,9)
      // verpufft er: dann dreht das Auto schon zu viel, und der Zuschlag waere ein Fehler.
      // UND nur, solange wirklich gelenkt wird (|roh| > 0,02): sonst lenkt die Rest-Gier aus
      // der vorigen Kurve das Auto weiter, wenn man nur Gas gibt - der gemeldete Drift.
      if (Math.abs(gierAufbau) > 0 && Math.abs(roh) > 0.02 && uV < 0.9 && uH < 0.9) {
        servo += gierAufbau * cfg.granYawFeed * Math.max(0, 1 - Math.max(0, (uV - 0.7) / 0.2));
      }
      this.outputs.servoAngle = Math.max(-1, Math.min(1, servo));
    }

    // ---- LIBRECORSA GT3 ECHT-AUTO (v2.0.32): ACC-Niveau nach 60d5-librecorsa.js ---------
    // Verbundschlupf-Reifenkurve (C = 1,65, abV = 0,32 / abH = 0,20), dynamische Nick-Aero-
    // Balance (Trail-Braking-Biss), Lamellensperre (Zug/Schub), 14-Hz-Schlupf-ABS (0..10,
    // bei 0 echtes Vorderrad-Blockieren), 23-Hz-Schlupf-TC (0..10), GT3-Temperaturfenster
    // (74..92 °C) und schneller Nachlauf-Gegenlenk-Assistent — bei pacejkaUebersteuern = false
    // strikt ohne eigenstaendiges Weiterlenken.
    libreCorsaStep(dt, inputs) {
      const st = this.state, cfg = this.config;
      const safeDt = Math.max(0.001, Math.min(0.25, Number.isFinite(dt) ? dt : 0.045));
      const gas = inputs ? Math.max(0, Math.min(1, inputs.throttle || 0)) : 0;
      const bremse = inputs ? Math.max(0, Math.min(1, inputs.brake || 0)) : 0;
      const roh = inputs ? Math.max(-1, Math.min(1, inputs.steering === undefined ? 0 : inputs.steering)) : 0;
      const vMax = Math.max(0.1, cfg.topSpeedKmh || 4);
      const kmhAnteil = Math.max(0, Math.min(1.5, Math.abs(st.speedKmh || 0) / vMax));
      const kmhEcht = Math.abs(st.speedKmh || 0) * REAL_SCALE;
      const tempo = kmhAnteil * kmhAnteil;
      const absLvl = lcAbsStufeLies(cfg, st);
      const tcLvl = lcTcStufeLies(cfg, st);
      st.lcAbsLvl = absLvl;
      st.lcTcLvl = tcLvl;

      // 1) Tempoabhaengige Lenkung & schnelle Selbstzentrierung (Nachlauf)
      const tempoF = 1 / (1 + (cfg.granLenkTempo || 0) * tempo);
      if (st.granZentr === undefined) st.granZentr = 1;
      if (Math.abs(roh) < 0.02 && cfg.granZentrier > 0) {
        st.granZentr *= Math.exp(-cfg.granZentrier * 78 * (0.55 + 0.55 * kmhAnteil) * safeDt);
      } else {
        st.granZentr = 1;
      }
      const lenkF = tempoF * st.granZentr;
      const lenk = (st.dampedSteering || 0) * lenkF;

      // 2) Dynamische Nick-Lage & Nick-Aero-Balance (Trail-Braking-Biss vs. Vollgas-Traktion)
      const lf = Math.max(0.08, Math.min(0.92, st.loadFront === undefined ? cfg.loadFrontStatic : st.loadFront));
      const loadDiff = (lf - cfg.loadFrontStatic) / Math.max(0.05, cfg.transferK || 0.3);
      const gAnteil = Number.isFinite(st.gLong) ? -Math.max(-1, Math.min(1, st.gLong)) : 0;
      const nickRoh = Math.max(-1, Math.min(1, 0.72 * loadDiff + 0.28 * gAnteil));
      st.lcNick = (st.lcNick || 0) + (nickRoh - (st.lcNick || 0)) * (1 - Math.exp(-safeDt / 0.075));
      const nick = Math.max(-1, Math.min(1, st.lcNick));
      const nickAeroV = 1 + Math.max(-0.10, Math.min(0.16, nick * (cfg.lcNickAeroV === undefined ? 0.16 : cfg.lcNickAeroV)));
      const nickAeroH = 1 + Math.max(-0.08, Math.min(0.08, -nick * (cfg.lcNickAeroH === undefined ? 0.08 : cfg.lcNickAeroH)));
      const setupAero = st.setupAero || 0;
      const aeroV = (1 + (cfg.granAeroK || 0) * tempo * nickAeroV) * (1 + 0.65 * setupAero * tempo);
      const aeroH = (1 + (cfg.granAeroK || 0) * tempo * nickAeroH) * (1 + 1.15 * setupAero * tempo);

      // 3) Dynamische Gierregelung (Einspurmodell als Stellglied fuer praezises GT3-Einlenken)
      const v = kmhEcht / 3.6;
      let rZiel = 0, gierAufbau = 0;
      if (v > 2) {
        const L = cfg.wheelbaseM, m = cfg.vehicleMassKg, p = cfg.stiffnessLoadExp;
        const Cv = cfg.corneringStiffness * Math.pow(cfg.loadFrontStatic, p);
        const Ch = cfg.corneringStiffness * Math.pow(1 - cfg.loadFrontStatic, p);
        const kU = (m * cfg.loadFrontStatic) / Cv - (m * (1 - cfg.loadFrontStatic)) / Ch;
        const delta = lenk * STEER_MAX_DEG * Math.PI / 180;
        rZiel = delta * v / Math.max(1e-6, L + kU * v * v);
        if (st.granYaw === undefined) st.granYaw = 0;
        st.granYaw = st.granYaw + (rZiel - st.granYaw) * Math.min(1, safeDt / Math.max(0.02, cfg.granYawTau || 0.21));
        gierAufbau = Math.max(-0.3, Math.min(0.3, (rZiel - st.granYaw) / Math.max(0.1, Math.abs(rZiel))));
      } else {
        st.granYaw = 0;
      }

      // 4) Grundgriff je Achse (GT3-Reifenfenster aus st.tyreGrip + Nick-Aero + Lastempfindlichkeit)
      const tg = st.tyreGrip === undefined ? 1 : st.tyreGrip;
      const reifen = Math.max(0.35, 1 + (cfg.granTempEinfluss === undefined ? 1 : cfg.granTempEinfluss) * (tg - 1));
      const luftDreck = Math.max(0.35, 1 - (cfg.dirtyAirMax || 0) * Math.max(0, Math.min(2, cfg.dirtyAirEffect || 0)) * Math.max(0, Math.min(1, st.dirtyAir || 0)));
      const basisGrip = Math.max(0.22, reifen * Math.max(0.25, cfg.gripScale || 1)) * (cfg.granGripPlus || 1);
      const gripV = Math.max(0.22, basisGrip * aeroV * luftDreck);
      const gripH = Math.max(0.22, basisGrip * aeroH * (1 - 0.3 * (1 - luftDreck)));

      // Mechanische Achslast-Kopplung mit degressiver Reifen-Lastempfindlichkeit (wie 60d5-librecorsa.js, last = 0.13)
      const vorn = Math.max(cfg.granVornMin || 0.54, Math.min(1.06, cfg.loadFrontStatic / lf));
      const hinten = Math.max(0.58, Math.min(cfg.granHintenMax || 1.85, (1 - cfg.loadFrontStatic) / Math.max(0.08, 1 - lf)));
      const kLast = cfg.granLastEmpf || 0.13;
      const lastF = 1 / Math.max(0.55, 1 - kLast * (1 / vorn - 1));
      const lastH = 1 / Math.max(0.55, 1 - kLast * (1 / hinten - 1));

      // Querbedarf je Achse (normiert auf den Reifenscheitel = 1)
      const quer = Math.abs(lenk) * kmhAnteil * cfg.corneringLoad / Math.max(0.1, cfg.pacejkaGrenze || 0.7);
      const ryV = quer * vorn / gripV * lastF;
      const ryH = quer * hinten / gripH / Math.max(0.5, cfg.granHeckReserve || cfg.pacejkaHeckReserve || 1.16) * lastH;

      // 5) 14-Hz-Schlupf-ABS (Stufe 0..10) + echtes Vorderrad-Blockieren bei ABS = 0
      const bias = st.setupBias > 0 ? st.setupBias : (cfg.brakeBias || 0.62);
      const bEff = bremse * (1 - (st.brakeFade || 0)) * (1 - (st.brakeKalt || 0)) * (st.setupBremsF || 1);
      const vBrems = Math.max(0, Math.min(1, (kmhEcht - 8) / 35));
      const rxVRoh = bEff * vBrems * (bias / 0.62) * 1.56 / Math.max(0.32, gripV);
      let absDruck = st.lcAbsDruck === undefined ? 1 : st.lcAbsDruck;
      let absHit = 0, blockZiel = 0;
      if (bremse > 0.03 && vBrems > 0.05) {
        if (absLvl > 0) {
          const zielAbs = LC_LP_ABS[absLvl] * Math.sqrt(Math.max(0.24, 1 - (0.18 + 0.045 * absLvl) * Math.min(1.2, ryV * ryV)));
          const xAbs = rxVRoh / Math.max(0.15, zielAbs);
          if (xAbs > 1.06) {
            absDruck = Math.max(0.28, Math.min(absDruck, 1 / xAbs + 0.04) - safeDt * (1.8 + 4.5 * Math.min(1.2, xAbs - 1.06)));
            absHit = Math.min(1, 0.45 + 0.65 * Math.min(1, xAbs - 1.0));
          } else if (xAbs < 0.92) {
            absDruck = Math.min(1, absDruck + safeDt * 4.5);
          }
          blockZiel = Math.max(0, (rxVRoh * absDruck - 1.38) * 0.4);
        } else {
          absDruck = Math.min(1, absDruck + safeDt * 12);
          const rhoVRoh = Math.hypot(rxVRoh, ryV);
          if (rhoVRoh > 1.02 && bEff > 0.35) {
            blockZiel = Math.min(1, Math.max(0, (rhoVRoh - 1.02) / 0.42) * Math.min(1, bEff * 1.2));
          }
        }
      } else {
        absDruck = Math.min(1, absDruck + safeDt * 10);
      }
      st.lcAbsDruck = absDruck;
      const aAbs = 1 - Math.exp(-safeDt / (absHit > (st.lcAbsAn || 0) ? 0.025 : 0.085));
      st.lcAbsAn = (st.lcAbsAn || 0) + (absHit - (st.lcAbsAn || 0)) * aAbs;
      if (st.lcAbsAn < 0.01 && absHit === 0) st.lcAbsAn = 0;
      st.lcAbsPh = st.lcAbsAn > 0.04 ? (((st.lcAbsPh || 0) + safeDt * 14) % 1) : 0;
      const aBlk = 1 - Math.exp(-safeDt / (blockZiel > (st.lcRadBlock || 0) ? 0.055 : 0.040));
      st.lcRadBlock = (st.lcRadBlock || 0) + (blockZiel - (st.lcRadBlock || 0)) * aBlk;
      if (st.lcRadBlock < 0.01 && blockZiel === 0) st.lcRadBlock = 0;
      st.absActive = absLvl > 0 && st.lcAbsAn > 0.08;
      if (st.absActive) {
        const now = Date.now();
        if (now - st.lastAbsRumble > 72) {
          st.lastAbsRumble = now;
          this.ruck(0.16 + 0.14 * st.lcAbsAn, 0.08, 55, 'abs');
        }
      }
      st.lcBremsF = absLvl > 0
        ? Math.max(0.88, Math.min(1, 1 - 0.008 * Math.max(0, absLvl - 4) * (st.lcAbsAn > 0.08 ? 1 : 0.3)))
        : Math.max(0.84, 1 - 0.16 * st.lcRadBlock);

      // 6) Lamellensperre (Zug/Schub) & 23-Hz-Schlupf-Traktionskontrolle (TC 0..10)
      const sperrZug = cfg.lcSperrZug === undefined ? 0.40 : cfg.lcSperrZug;
      const schubBasis = cfg.lcSperrSchub === undefined ? 0.30 : cfg.lcSperrSchub;
      const sperrSchub = Math.max(0.14, Math.min(0.45, schubBasis + (cfg.loadFrontStatic - 0.468) * 1.1));
      const diffZiel = gas > 0.08
        ? sperrZug * gas * Math.min(1, Math.abs(lenk) * 1.5 + 0.2)
        : (bremse > 0.04 || kmhAnteil > 0.06 ? -sperrSchub * Math.min(1, (bremse + 0.35) * (Math.abs(lenk) * 1.3 + 0.25)) : 0);
      st.lcDiff = (st.lcDiff || 0) + (diffZiel - (st.lcDiff || 0)) * (1 - Math.exp(-safeDt / 0.06));
      const gIdx = st.driveMode === 'reverse' ? -1 : st.currentGear;
      const gRatio = this.gearRatio(gIdx) / Math.max(0.2, cfg.ratioRef || 0.88);
      const gangF = Math.min(1.65, 0.55 + 0.28 * gRatio);
      const lsdTraktion = 1 + 0.08 * Math.max(0, st.lcDiff);
      // Kurven-Entlastung des inneren Hinterrads (wie 60d5-librecorsa.js): am Kurvenausgang dreht das innere Rad
      // unter Vollgas frueher durch als auf der Geraden; die Zug-Sperre mildert diesen Effekt teilweise.
      const kurvenLast = 1 + 0.68 * Math.min(1.2, quer) * (1 - 0.30 * Math.max(0, st.lcDiff));
      const rxHDriveRoh = (gas > 0.04 && st.driveMode !== 'neutral' && !st.isShifting)
        ? gas * 0.78 * gangF * kurvenLast / Math.max(0.32, gripH * lsdTraktion) : 0;
      const rxHBrems = bEff * vBrems * ((1 - bias) / 0.38) * 0.86 / Math.max(0.32, gripH);
      let tcCut = st.lcTcCut || 0;
      if (tcLvl > 0 && gas > 0.05 && st.driveMode === 'forward' && !st.isShifting) {
        // Geschlossener ACC-Schlupfregler: vergleicht den tatsaechlichen Schlupf nach TC-Cut mit dem Zielschlupf,
        // damit jede Stufe 1..10 sauber abgestuft regelt statt am Anschlag zu kleben.
        const ryTc = Math.min(1.25, Math.max(ryH, 0.72 * quer));
        const zielTc = LC_LP_TC[tcLvl] * Math.sqrt(Math.max(0.08, 1 - Math.min(1.30, 0.36 + 0.14 * tcLvl) * ryTc * ryTc));
        const rxHDriveIst = rxHDriveRoh * (1 - 0.82 * tcCut);
        const eTc = rxHDriveIst / Math.max(0.12, zielTc) - 1;
        st.lcTcI = Math.max(0, Math.min(0.84, (st.lcTcI || 0) + (eTc > 0 ? Math.min(eTc, 1.5) * 3.0 : Math.max(eTc, -1) * 2.6) * safeDt));
        const pTerm = Math.max(-0.20, Math.min(0.42, eTc * 0.32 * Math.min(1, zielTc)));
        const cutZiel = Math.max(0, Math.min(0.85, st.lcTcI + pTerm));
        tcCut += (cutZiel - tcCut) * (1 - Math.exp(-safeDt / 0.032));
      } else {
        st.lcTcI = Math.max(0, (st.lcTcI || 0) - 4.0 * safeDt);
        tcCut += (0 - tcCut) * (1 - Math.exp(-safeDt / 0.035));
      }
      if (tcCut < 0.005) tcCut = 0;
      st.lcTcCut = tcCut;
      st.lcTcAn = (tcLvl > 0 && gas > 0.05 && tcCut > 0.03) ? Math.min(1, tcCut) : 0;
      st.lcTcPh = st.lcTcAn > 0.03 ? (((st.lcTcPh || 0) + safeDt * 23) % 1) : 0;
      const rxV = rxVRoh * absDruck;
      const rxHDrive = rxHDriveRoh * (1 - 0.82 * tcCut);
      const rxH = Math.max(rxHDrive, rxHBrems);
      const spinVerlust = tcLvl === 0 && rxHDriveRoh > 1.02 ? 0.22 * Math.min(1, (rxHDriveRoh - 1.02) / 0.8) : 0;
      st.lcVortrieb = Math.max(0.45, Math.min(1.03, (1 - 0.38 * tcCut - spinVerlust) * (1 + 0.025 * Math.max(0, st.lcDiff))));

      // 7) ACC / Pirelli-DHE Verbundschlupf-Reifenkurve (Reibellipse)
      const rhoV = Math.hypot(rxV, ryV);
      let rhoH = Math.hypot(rxH, ryH);
      const heck = !!cfg.pacejkaUebersteuern || cfg.granHeck > 0 || cfg.zevOel > 0;
      const leistung = heck && gas > 0.4;
      if (leistung) {
        const x = Math.min(1, (gas - 0.4) / 0.6);
        const tcDampf = tcLvl > 0 ? Math.max(0.08, 1 - 0.78 * tcCut - 0.05 * tcLvl) : 1;
        rhoH *= 1 + cfg.pacejkaLeistung * 0.72 * x * x * (3 - 2 * x) * tcDampf;
      }
      st.pacNutzV = rhoV;
      st.pacNutzH = rhoH;

      const wirkV = (u) => (u <= 1 ? 1 : lcLpKurve(u, 0.32, 2.6) / u);
      const wirkH = (u) => (u <= 1 ? 1 : lcLpKurve(u, 0.20, 5.0) / u);
      const lcHilfe = cfg.lenkHilfe !== false;
      const basisU = (lcHilfe && rhoV > 1 && st.lcRadBlock < 0.15) ? (1 / rhoV) : wirkV(rhoV);
      let zielU = basisU * pacGasFaktor(cfg, st.longUse);
      if (absLvl > 0 && bremse > 0.05) {
        const absFloor = Math.min(0.95, 0.50 + 0.045 * absLvl);
        zielU = Math.max(zielU, absFloor * Math.min(1, 0.85 + 0.15 * basisU));
      } else if (st.lcRadBlock > 0.02) {
        zielU *= Math.max(0.32, 1 - 0.62 * st.lcRadBlock);
      }
      st.pacUnter += (zielU - st.pacUnter) * (1 - Math.exp(-safeDt / 0.075));

      // 8) Hinterachse, progressives Abfangen & schneller selbstausrichtender Nachlauf-Gegenlenk
      let zielO = 0;
      const richtung = Math.sign(lenk);
      const gegen = !!(st.pacRichtung && richtung && richtung !== st.pacRichtung)
        || (lcHilfe && !!st.pacRichtung && Math.abs(roh) < 0.10);
      if (heck && rhoH > 1 && rhoH > rhoV * 0.94) {
        if (!st.pacRichtung && richtung) st.pacRichtung = richtung;
        if (!gegen) zielO = Math.min(cfg.pacejkaUeberMax, (1 - wirkH(rhoH)) * 1.15);
        if (zielO > 0) st.pacLeistung = leistung;
      }
      if (tcLvl > 0 && gas > 0.35) {
        zielO *= Math.max(0.05, 1 - 0.82 * tcCut - 0.045 * tcLvl);
      }
      if (lcHilfe) zielO *= 0.52;
      if (cfg.granGier > 0 && Math.abs(st.slipAngle) > 0.04 && st.pacRichtung) {
        const richtungSlip = Math.sign(st.slipAngle);
        if (richtungSlip && richtungSlip === st.pacRichtung) {
          zielO *= Math.max(0, 1 - Math.min(1, (cfg.granGier + 0.25 * Math.max(0, -st.lcDiff)) * Math.abs(st.slipAngle)));
        }
      }
      const pedalHalt = Math.min(1, Math.max(gas, bremse) / 0.4);
      if (cfg.pacejkaUebersteuern && st.pacUeber > 0.05 && st.pacRichtung && !gegen && pedalHalt > 0
          && kmhAnteil > 0.15 && st.pacHaltSeit < cfg.pacejkaHaltMax) {
        zielO = Math.max(zielO, st.pacUeber * pedalHalt);
        st.pacHaltSeit += safeDt;
      }
      const tauO = zielO > st.pacUeber ? (cfg.granTauUeber || 0.22) : (gegen ? 0.060 : 0.20);
      st.pacUeber += (zielO - st.pacUeber) * (1 - Math.exp(-safeDt / tauO));
      if (!heck || (st.pacUeber < 0.005 && zielO === 0)) {
        st.pacUeber = 0; st.pacRichtung = 0; st.pacHaltSeit = 0; st.pacLeistung = false;
      }
      const casterZiel = (heck && st.pacUeber > 0.02 && st.pacRichtung && (gegen || (lcHilfe && Math.abs(roh) < 0.10)))
        ? -st.pacRichtung * Math.min(0.18, st.pacUeber * (gegen ? 0.65 : 0.42)) : 0;
      st.lcCaster = (st.lcCaster || 0) + (casterZiel - (st.lcCaster || 0)) * (1 - Math.exp(-safeDt / 0.055));
      if (!heck) st.lcCaster = 0;

      st.pacVortrieb = heck
        ? 1 - cfg.pacejkaRutschVortrieb * Math.min(1, st.pacUeber / Math.max(0.01, cfg.pacejkaUeberMax))
        : 1;
      st.pacZustand = st.pacUeber > 0.03 ? 'ueber' : ((st.pacUnter < 0.97 && rhoV > 0.95) || st.lcRadBlock > 0.15 ? 'unter' : '');

      // 9) Servo-Ausgang formen: Nick-Aero-Trail-Braking-Biss + Lamellensperre + Unter-/Uebersteuern + Nachlauf
      let servo = this.outputs.servoAngle * lenkF;
      if (cfg.granLastGier) {
        const biasDreh = 1 + (0.62 - bias) * 2.2;
        const gNick = nick < 0
          ? 0.42 * nick
          : (nick <= 0.45 ? nick * 1.15 : 0.45 * 1.15 * Math.max(0, 1 - nick) / 0.55) * (1 - 0.85 * st.lcRadBlock) * biasDreh;
        const diffGier = st.lcDiff < 0 ? -0.10 * st.lcDiff : -0.05 * st.lcDiff;
        servo *= Math.max(0.65, 1 + (cfg.granLastGier * gNick + diffGier) * Math.min(1, kmhAnteil / 0.25));
      }
      servo = servo * st.pacUnter
        + st.pacRichtung * st.pacUeber * (1 - Math.max(0, Math.min(1, cfg.granStabi || 0)))
        + st.lcCaster;
      if (Math.abs(gierAufbau) > 0 && Math.abs(roh) > 0.02 && rhoV < 0.92 && rhoH < 0.92 && st.lcRadBlock < 0.1) {
        servo += gierAufbau * (cfg.granYawFeed || 0) * Math.max(0, 1 - Math.max(0, (rhoV - 0.7) / 0.22));
      }
      this.outputs.servoAngle = Math.max(-1, Math.min(1, servo));
    }

    // ---- EINSPURMODELL, ein Schritt ---------------------------------------------------
    //
    // INSTRUMENT UND KEIN AKTOR. Nichts hiervon stellt die Lenkung.
    //
    // DIE BEGRUENDUNG IST BERICHTIGT, und zwar vom Nutzer am Fahrzeug. Hier stand "das
    // Modellauto rutscht nicht". Das stimmt nicht: auf rutschigem Boden bricht es aus, wenn
    // man aus dem Stand direkt Vollgas gibt.
    //
    // Was trotzdem gilt, und darauf kommt es an: DIESES Modell rechnet den
    // KURVENSCHRAEGLAUF, also das Wegdriften aus Seitenkraft bei Kurvenfahrt. Beobachtet ist
    // etwas anderes, naemlich durchdrehende Raeder aus dem Stand. Ein Gegensteuern aus dem
    // Kurvenmodell waere weiterhin die Korrektur einer Bewegung, die in dem Moment nicht
    // stattfindet - das Auto faehrt geradeaus und dreht durch, die Simulation meldete eine
    // Kurvendrift.
    //
    // Der Drift-Modus (v0.5.18) regelt deshalb gegen das GEMESSENE Drehsignal aus Byte 3
    // und nicht gegen dieses Modell. Siehe driftGegenlenken() in 20-protocol.js.
    //
    // HALBIMPLIZIT und nicht explizit. Die Doku nennt das als den besseren der zwei Wege, und
    // die Begruendung ist nachrechenbar: die Zeitkonstante der Gierdynamik liegt bei 0,2 bis
    // 0,5 s, der Sendetakt bei 45 ms, und explizites Euler wird instabil, sobald die
    // Schraeglaufsteifigkeit hoch wird. Halbimplizit heisst hier: die neuen Zustaende stehen
    // im Nenner mit, und der Schritt bleibt bei jeder Steifigkeit stabil.
    //
    // DIE STEIFIGKEITEN FOLGEN DER ACHSLAST und sind nicht getrennt eingetippt. Damit kommt
    // der Eigenlenkgradient allein aus der Verteilung - genau die Aussage, die das Layout
    // treffen soll. Zwei unabhaengige Zahlen waeren die Gelegenheit, dass Layout und
    // Eigenlenkverhalten auseinanderlaufen.
    yawStep(dt) {
      const st = this.state, cfg = this.config;
      if (!(cfg.yawModelEffect > 0)) {
        st.yawRate = 0; st.slipAngle = 0; st.alphaFront = 0; st.alphaRear = 0;
        st.ayModel = 0; st.kU = 0; st.yawSteady = 0;
        return;
      }
      // ECHTE Einheiten. st.speedKmh ist der Modellmasstab; angezeigt und gerechnet wird mit
      // dem hochskalierten Tempo, weil die Gleichungen fuer ein echtes Auto gelten.
      const v = Math.abs(st.speedKmh) * REAL_SCALE / 3.6;   // m/s
      const L = cfg.wheelbaseM;
      const lv = L * (1 - cfg.loadFrontStatic);   // Abstand Schwerpunkt -> Vorderachse
      const lh = L * cfg.loadFrontStatic;         // ... -> Hinterachse
      const m = cfg.vehicleMassKg;
      const Iz = cfg.yawInertia;
      // DIE STEIFIGKEIT WAECHST UNTERLINEAR MIT DER LAST, und das ist nicht Feinschliff,
      // sondern der Grund, warum das Modell ueberhaupt etwas sagt.
      //
      // Mit strikter Proportionalitaet (Cv = C*f) kuerzt sich der Eigenlenkgradient exakt
      // weg: kU = m*f/(C*f) - m*(1-f)/(C*(1-f)) = m/C - m/C = 0, und zwar fuer JEDE
      // Verteilung. Das Modell haette jedes Layout als neutral gemeldet - eine Anzeige, die
      // aussieht wie eine Messung und immer dasselbe sagt.
      //
      // Ein Reifen traegt Seitenkraft unterlinear zur Last (dieselbe Lastempfindlichkeit,
      // die weiter oben schon frontCap formt). Damit wird
      //   kU = (m/C) * (f^(1-p) - (1-f)^(1-p))
      // und das ist bei f = 0,5 genau null, bei mehr Last hinten negativ - uebersteuernd,
      // wie ein hecklastiges Auto.
      const p = cfg.stiffnessLoadExp;
      const Cv = cfg.corneringStiffness * Math.pow(cfg.loadFrontStatic, p);
      const Ch = cfg.corneringStiffness * Math.pow(1 - cfg.loadFrontStatic, p);

      // Der Eigenlenkgradient. Er haengt NICHT vom Tempo ab und wird deshalb immer gerechnet,
      // auch im Stand: die Anzeige soll sagen, was das Auto IST, und nicht nur, was es
      // gerade tut.
      st.kU = (m * cfg.loadFrontStatic) / Cv - (m * (1 - cfg.loadFrontStatic)) / Ch;

      // Der uebertragene Winkel in Radiant. servoAngle ist auf -1..1 normiert, und 1 ist der
      // mechanische Anschlag von STEER_MAX_DEG.
      const delta = (this.outputs.servoAngle || 0) * STEER_MAX_DEG * Math.PI / 180;

      // Unter einer Mindestfahrt ist das Modell bedeutungslos: die Schraeglaufwinkel haben v
      // im Nenner, und im Stand geht alles gegen unendlich. Dann steht die Gierrate auf null
      // und die Anzeige sagt nichts - was ehrlicher ist, als eine Zahl zu zeigen, die aus
      // einer Division durch fast null kommt.
      if (v < 0.5) {
        st.yawRate = 0; st.slipAngle = 0; st.alphaFront = 0; st.alphaRear = 0;
        st.ayModel = 0; st.yawSteady = 0;
        return;
      }

      // Die stationaere Gierrate zum aktuellen Winkel, aus der Doku-Gleichung
      // delta = L/R + kU * ay, mit ay = v * r und r = v / R:
      //   delta = r * (L + kU * v^2) / v   ->   r = delta * v / (L + kU * v^2)
      st.yawSteady = delta * v / Math.max(1e-6, L + st.kU * v * v);

      // Halbimplizit: die Ableitungen mit den NEUEN Zustaenden aufgestellt und aufgeloest.
      //
      //   m*v*(beta' + r) = Fv + Fh
      //   Iz*r'           = Fv*lv - Fh*lh
      //   Fv = -Cv*(beta + lv*r/v - delta),   Fh = -Ch*(beta - lh*r/v)
      //
      // Zusammengefasst mit a11..a22 und den Eingangsgliedern b1, b2. Ein 2x2-System je
      // Takt - bei 6,7 Mikrosekunden Gesamtphysik ist das nichts.
      const a11 = -(Cv + Ch) / (m * v);
      const a12 = -1 - (Cv * lv - Ch * lh) / (m * v * v);
      const a21 = -(Cv * lv - Ch * lh) / Iz;
      const a22 = -(Cv * lv * lv + Ch * lh * lh) / (Iz * v);
      const b1 = Cv / (m * v);
      const b2 = Cv * lv / Iz;

      // (I - dt*A) * x_neu = x_alt + dt*B*delta
      const m11 = 1 - dt * a11, m12 = -dt * a12;
      const m21 = -dt * a21, m22 = 1 - dt * a22;
      const r1 = st.slipAngle + dt * b1 * delta;
      const r2 = st.yawRate + dt * b2 * delta;
      const det = m11 * m22 - m12 * m21;
      if (Math.abs(det) > 1e-12) {
        st.slipAngle = (r1 * m22 - m12 * r2) / det;
        st.yawRate = (m11 * r2 - r1 * m21) / det;
      }

      // Die Schraeglaufwinkel und die Querbeschleunigung folgen aus den zwei Zustaenden.
      st.alphaFront = st.slipAngle + lv * st.yawRate / v - delta;
      st.alphaRear = st.slipAngle - lh * st.yawRate / v;
      // ay aus den KRAEFTEN und nicht aus v*(r + beta'): dieselbe Groesse, aber ohne einen
      // Differenzenquotienten, der bei 45 ms rauscht.
      const Fv = -Cv * st.alphaFront;
      const Fh = -Ch * st.alphaRear;
      st.ayModel = (Fv + Fh) / m;

      // ---- WAS DAS MODELL EHRLICH SAGEN KANN ------------------------------------------
      //
      // Der BETRAG von ayModel ist fuer sich genommen keine brauchbare Anzeige, und das ist
      // eine Eigenschaft dieser App und kein Rechenfehler. Gemessen bei 120 km/h und 28,8
      // Grad Einschlag: 212 m/s^2, also 21 g. Die Rechnung ist richtig - 28,8 Grad bei
      // 120 km/h IST ein Radius von 5 Metern, und der IST 21 g.
      //
      // Der Widerspruch steckt in den Eingaengen: der Lenkbereich bis 45 Grad gehoert zu
      // einem Modellauto, die angezeigten Kilometer je Stunde gehoeren zu einem echten. Ein
      // echtes Auto braucht bei 120 km/h wenige Grad. Das Modell meldet also korrekt ein
      // unmoegliches Manoever.
      //
      // BRAUCHBAR IST NUR EIN VERHAELTNIS ZWEIER MODELLGROESSEN, und das ist yawSteady
      // weiter oben: die Ist-Gierrate gegen die stationaere. 100 Prozent heisst
      // eingeschwungen, mehr heisst "dreht noch ein", weniger heisst "schiebt". Ein
      // Verhaeltnis ist vom Skalenwiderspruch unberuehrt, ein Betrag nicht.
      //
      // Hier stand eine Ausnutzung (ayModel gegen eine Haftgrenze) und eine
      // Grenzgeschwindigkeit. Beide sind weggefallen: gefahren gemessen stand die Ausnutzung
      // bei 165 km/h dauerhaft ueber 100 Prozent, und eine Anzeige am Anschlag sagt nichts.
      // Das Reifenquietschen laeuft aus demselben Grund ueber latUse und nicht hierueber.
    }

    // Ein Layout anwenden. Setzt die drei Fahrzeugwerte und leitet daraus ab, was abzuleiten
    // ist - die Lenkgeschwindigkeit und den Ruhewert der Achslast.
    //
    // Der RUHEWERT wird mitgesetzt, weil er sonst beim ersten Takt von 50:50 auf den neuen
    // Wert springen wuerde: die Radlastanzeige zeigte kurz das falsche Auto.
    applyLayout(name) {
      const L = LAYOUTS[name] || LAYOUTS.neutral;
      this.config.loadFrontStatic = L.vorn;
      this.config.wheelbaseM = L.radstand;
      this.config.yawInertia = L.iz;
      this.config.steerDaempfungMs = steerDaempfungFor(L.iz);
      this.state.loadFront = L.vorn;
      this.layoutName = LAYOUTS[name] ? name : 'neutral';
      return this.layoutName;
    }

    // Ein Getriebe anwenden. Vier Dinge daran sind keine Geschmacksfrage:
    //
    // 1. DAS ARRAY WIRD AN DER STELLE GEAENDERT, nicht ersetzt. Die Ghosts teilen
    //    config.gears mit dieser Maschine per Verweis - absichtlich, siehe die Begruendung
    //    in 90-ghosts.js: eine Kopie laesst accelScale() zweimal kalibrieren. Ein Splice
    //    erreicht damit jeden Teilhaber auf einmal, auch einen schon fahrenden Ghost. Ein
    //    neues Array haette den Verweis gekappt, und das Feld waere still im alten
    //    Getriebe weitergefahren.
    // 2. NICHT DEN KALIBRIERBEZUG MITVERBIEGEN. Die Messaufbauten stellen den gefitteten
    //    Zustand mit Object.assign(cfg, calibRef) her, und danach zeigen beide auf
    //    dasselbe Array. Ein Splice waere dann eine Aenderung am Bezug selbst - also erst
    //    loesen, dann aendern.
    // 3. ratioRef wird GERECHNET und nicht gehalten. Es ist die Uebersetzung des letzten
    //    Gangs, an der thrustAt() normiert; zwei Orte fuer dieselbe Zahl waren in diesem
    //    Projekt schon oft genug eine Abweichung. Dass sie bei allen drei Getrieben 0,88
    //    ist, macht die Rechnung nicht ueberfluessig, sondern nur unauffaellig.
    // 4. rebuildGearModel() VOR calibrateAccel(). Die Kalibrierung braucht rpmScale, und
    //    rpmScale kommt aus den Uebersetzungen - dieselbe Reihenfolge, die der Konstruktor
    //    einhaelt.
    //
    // Was das Getriebe damit aendert, ist die FORM der Beschleunigung: wo die Stufen sitzen
    // und welcher Gang zieht. Nicht die Schlagzeilenzahl - calibrateAccel() loest gegen die
    // eingestellte Zeit von null auf Hoechstgeschwindigkeit, und die bleibt. Genau wie das
    // Layout die Balance aendert und nicht die Geradeausleistung.
    applyGearbox(name) {
      const G = GEARBOXES[name] || GEARBOXES.gt3;
      const cfg = this.config;
      if (this.calibRef && cfg.gears === this.calibRef.gears) {
        cfg.gears = cfg.gears.map(g => ({ ratio: g.ratio, topFrac: g.topFrac }));
      }
      cfg.gears.splice(0, cfg.gears.length,
        ...G.gears.map(g => ({ ratio: g.ratio, topFrac: g.topFrac })));
      cfg.ratioRef = cfg.gears[cfg.gears.length - 1].ratio;
      cfg.upshiftRpm = G.upshiftRpm;
      cfg.downshiftRpm = G.downshiftRpm;
      // MINDESTENS EIN SENDETAKT. Gemessen sind die 40 ms des F1-Getriebes 0,89 Takte bei
      // 45 ms Sendeintervall - eine Schaltpause, die kuerzer ist als ein Paket, kann zwischen
      // zwei Takten komplett verschwinden, und dann sieht weder die Simulation noch das Auto
      // etwas davon. Die Tabelle behaelt die Angabe; hier steht die Grenze des Programms.
      cfg.shiftMs = Math.max(CONTROL_SEND_INTERVAL_MS, G.shiftMs);
      // Von acht auf fuenf Gaenge zeigt der eingelegte Gang sonst ins Leere, und
      // gearRatio() liest undefined.ratio.
      this.state.currentGear = Math.min(this.state.currentGear, cfg.gears.length - 1);
      this.rebuildGearModel();
      this.calibrateAccel();
      this.gearboxName = GEARBOXES[name] ? name : 'gt3';
      return this.gearboxName;
    }

    // Central reset shared by the E-stop and the pit stop, so the two
    // can't drift apart on which fields they remember to clear.
    reset() {
      const st = this.state;
      st.speedKmh = 0; st.virtualSpeed = 0;
      // Der Ruhewert der Achslast folgt dem LAYOUT und nicht 0,5: bei einem Heckmotor liegt
      // das Auto im Stand hinten tiefer, und nach einem Not-Halt soll die Radlastanzeige
      // nicht kurz ein anderes Auto zeigen.
      st.loadFront = this.config.loadFrontStatic;
      st.driveMode = 'neutral'; st.neutralRpm = 0;
      st.brakeRevHold = 0; st.brakeRevAuto = false;
      st.currentGear = 0; st.rpm = IDLE_RPM; st.rpmFrac = 0;
      st.isShifting = false; st.engineLoad = 0; st.onLimiter = false;
      st.pacUnter = 1; st.pacUeber = 0; st.pacRichtung = 0;
      st.pacNutzV = 0; st.pacNutzH = 0; st.pacZustand = '';
      st.pacVortrieb = 1; st.pacHaltSeit = 0; st.pacLeistung = false;
      st.antsSchub = 0; st.antsLenk = 0; st.antsPhase = 0;
      st.granYaw = 0; st.granZentr = 1;
      st.lcNick = 0; st.lcAbsAn = 0; st.lcAbsPh = 0; st.lcAbsDruck = 1; st.lcRadBlock = 0;
      st.lcTcAn = 0; st.lcTcCut = 0; st.lcTcI = 0; st.lcTcPh = 0;
      st.lcDiff = 0; st.lcCaster = 0; st.lcBremsF = 1; st.lcVortrieb = 1;
      st.lcS = undefined; st.lcV = 0;
      if (this.lcEcht && typeof vfLpStand === 'function') vfLpStand(this.lcEcht);
    }
    setLcAuto(id) { this.lcAutoId = id || ''; }

    // rpm comes from the gear RATIO, not from the band edges. Consequence straight out of
    // the real data: gears 1-5 hit the limiter at their top speed, 6th tops out at
    // ~8300rpm because it is drag-limited. That asymmetry is genuine, so it is preserved.
    rebuildGearModel() {
      let maxProduct = 0;
      for (const g of this.config.gears) maxProduct = Math.max(maxProduct, g.ratio * g.topFrac);
      this.config.rpmScale = REDLINE_RPM / maxProduct;
    }

    gearRatio(gearIdx) {
      return gearIdx < 0 ? this.config.reverseRatio : this.config.gears[Math.min(gearIdx, this.config.gears.length - 1)].ratio;
    }

    rpmRawAt(v, gearIdx) { // gearIdx -1 == reverse
      const cfg = this.config;
      return cfg.rpmScale * this.gearRatio(gearIdx) * (Math.abs(v) / cfg.topSpeedKmh);
    }

    // Always positive, always opposes motion. Linear term = the "Ausrollen" slider
    // (rolling resistance), quadratic term = aero. The aero term is expressed in units of
    // accelScale so that scaling the drivetrain scales thrust and drag together — that is
    // what keeps calibrateAccel solvable for any reachable target time.
    // onPower: under load only a fraction of the ROLLING term applies. Without this split
    // the "Ausrollen" slider doubles as an acceleration brake — at its default it ate so
    // much thrust that no calibration could make a launch last 3s at all, and the solver
    // sat permanently on its feasibility floor. Coasting still gets the full value, which
    // is what that slider is actually for.
    // gearIdx ist neu und aendert das Ausrollen erheblich. Vorher kannte diese Funktion den
    // Gang nicht, also bremste der Motor im ersten Gang genauso schwach wie im sechsten -
    // physikalisch falsch und der Grund, warum das Ausrollen im ersten Gang gefuehlt nicht
    // endete. Gerechnet: bei u = 0.126 (Mitte des ersten Gangs) kam eine Verzoegerung von
    // 3.0 angezeigten km/h pro Sekunde heraus, also rund 25 s bis zum Stillstand.
    //
    // Motorbremsung skaliert mit dem QUADRAT der Uebersetzung: einmal, weil die kurze
    // Uebersetzung den Motor bei gleicher Fahrgeschwindigkeit schneller dreht (und das
    // Schleppmoment mit der Drehzahl steigt), und einmal, weil dasselbe Moment ueber die
    // kurze Uebersetzung staerker am Rad ankommt. 3.75 gegen 0.88 sind Faktor 4.26, im
    // Quadrat 18. Damit kommen im ersten Gang rund 13 angezeigte km/h pro Sekunde heraus,
    // was fuer einen Rennwagen ohne Gas realistisch ist; im sechsten bleibt es wie vorher,
    // dort dominiert ohnehin der Luftwiderstand.
    // drag (v1.4.54, Heckfluegel aus dem Setup): Faktor auf den Luftwiderstand, fehlt er, gilt 1.
    resistAt(v, accelScale, onPower, gearIdx, drag) {
      const cfg = this.config;
      const dk = drag > 0 ? drag : 1;
      const u = Math.abs(v) / cfg.topSpeedKmh;
      if (onPower) {
        // Both terms scale with accelScale so the whole drivetrain scales as one system.
        // With an ABSOLUTE rolling term the constant drag swallowed the thrust as soon as
        // the calibration got small, and "half speed in 3s AND reach top speed" became
        // mathematically impossible — which is exactly what the fit ran into.
        return accelScale * (cfg.onPowerRollK * u + cfg.aeroDragK * dk * u * u);
      }
      // Coasting: rolling + engine braking + aero, see the config for why three.
      // Deliberately NOT scaled by accelScale, unlike the on-power branch: coasting is
      // what the car does when the drivetrain is out of the picture, and the slider is
      // meant to be an absolute deceleration the user can reason about.
      // Nur der Motorbremsanteil haengt am Gang. Rollwiderstand und Luftwiderstand nicht -
      // die wissen nichts davon, welcher Gang eingelegt ist.
      const top = cfg.gears[cfg.gears.length - 1].ratio;
      const r = gearIdx === undefined || gearIdx === null || gearIdx < 0
        ? top                       // Leerlauf oder Rueckwaerts: keine Verstaerkung
        : cfg.gears[Math.min(gearIdx, cfg.gears.length - 1)].ratio;
      const gearAmp = (r / top) * (r / top);
      return cfg.coastDragPerS * (cfg.coastRollDecel
                                  + cfg.coastEngineDecel * gearAmp * u
                                  + cfg.coastAeroDecel * dk * u * u);
    }

    // Wheel thrust as an acceleration in km/h/s: torque(rpm) x gear ratio, with a soft
    // rev limiter. The limiter is what caps each gear's top speed — no artificial clamp.
    thrustAt(v, gearIdx, throttle, accelScale) {
      const cfg = this.config;
      const raw = this.rpmRawAt(v, gearIdx);
      const limiterCut = raw > REDLINE_RPM
        ? Math.max(0, Math.min(1, 1 - (raw - REDLINE_RPM) / LIMITER_SOFT_RPM))
        : 1;
      // Soft launch: see config. Ramps in from launchSoftFloor at a standstill.
      const soft = cfg.launchSoftFloor + (1 - cfg.launchSoftFloor)
                 * Math.min(1, Math.abs(v) / Math.max(1e-6, cfg.launchSoftKmh));
      // Beim Start im ersten Gang wird die Kurve bei der Startdrehzahl abgefragt: die
      // Kupplung schleift, also dreht der Motor schneller als die Raeder es verlangen.
      const fuerMoment = (gearIdx === 0 && raw < cfg.launchClutchRpm)
        ? cfg.launchClutchRpm : raw;
      return throttle * torqueAt(Math.min(fuerMoment, REDLINE_RPM)) * limiterCut
             * (this.gearRatio(gearIdx) / cfg.ratioRef) * accelScale * soft;
    }

    accelScale() {
      const c = this.config;
      return (c.topSpeedKmh / c.accelScaleBasisS) * c.accelerationFactor * c.accelCalibration;
    }

    gearBand(i) {
      const cfg = this.config;
      return {
        bottom: i === 0 ? 0 : cfg.gears[i - 1].topFrac * cfg.topSpeedKmh,
        top: cfg.gears[i].topFrac * cfg.topSpeedKmh,
      };
    }

    update(inputs, dt) {
      const cfg = this.config, st = this.state;
      let isBraking = false;
      st.absActive = false;
      st.onLimiter = false;

      // ---- Die Schaltunterbrechung, ueber dt statt ueber einen Zeitgeber --------------
      //
      // Hier hing ein setTimeout OHNE GRIFF, und das hatte drei Folgen. Der erste
      // Zeitgeber beendete den zweiten Schaltvorgang (beim Herunterschalten unter Bremsen
      // die Regel, und beim 412P mit 350 ms deutlich); im verborgenen Fenster ist
      // setTimeout auf 1 Hz gedrosselt, die Unterbrechung dauerte dort bis zu einer
      // Sekunde; und drei Prueflaeufe mussten sie von Hand nachbauen, weil ein Zeitgeber
      // in einer synchronen Schleife nie dran kommt.
      //
      // Ueber dt gilt: der LETZTE Schaltvorgang bestimmt die Dauer, es gibt nichts zu
      // drosseln, und eine gefaelschte Uhr treibt sie von selbst.
      if (st.shiftLeft > 0) {
        st.shiftLeft = Math.max(0, st.shiftLeft - Math.max(0, dt));
        st.isShifting = st.shiftLeft > 0;
      } else if (st.isShifting) {
        // v1.2.32: OHNE SCHALTPAUSE (shiftMs = 0, seit v1.2.5 beim MAX-NPC, ghostMaxMotor) setzt
        // triggerShift() isShifting = true und shiftLeft = 0 - und der Zweig darueber lief dann nie,
        // der Gang wurde nie fertig geschaltet. Gemessen in der Rennsimulation auf SR3G2R3G: MAX-NPC
        // mit Gas 1 und Ziel 1,0 auf der Geraden blieb nach dem ersten Hochschalten bei 0,24 der
        // Spitze stehen (Drehzahl fallend, kein Antrieb), Stufe mittel fuhr 0,45. Ohne Pause ist der
        // Schaltvorgang im selben Takt vorbei.
        st.isShifting = false;
      }

      // Speed is simulated in real km/h and the throttle byte is DERIVED from it, rather
      // than being the driver's pedal position. That is the key point: the car reaches top
      // speed almost instantly if handed a full-throttle byte, so sending the raw pedal
      // made it slam to 100% at once. Ramping a simulated speed and sending
      // speed/topSpeed produces a real multi-second pull instead.
      const A = this.accelScale() * (st.setupLeistung || 1);   // v1.4.54: Motorkennfeld
      const revTopKmh = cfg.reverseTopFrac * cfg.topSpeedKmh;
      const stopped = Math.abs(st.speedKmh) < cfg.reverseStandstillKmh;

      // Reverse selection: the SHIFT BUTTONS, in automatic exactly as in manual.
      //
      // What used to be here: in automatic, holding the brake at a standstill for
      // a delay timer toggled between D and R, "like an automatic's lever". It was
      // edge-triggered and latched, and it still fired constantly by accident - because
      // coming to a halt IS braking, and keeping the brake on at a standstill is what
      // everyone does. Stop at the line, hold the brake half a second, and the car
      // silently selected reverse. Reported as "it shifts into R by itself", and it did.
      //
      // triggerShift() already owns the whole chain R <- N <- 1 ... <- 6 with its own
      // standstill guard, and the shift bindings are not gated on gearbox mode, so
      // reverse stays reachable in automatic: two downshifts from first. No new binding,
      // one less way to end up in R without asking for it.
      //
      // Und damit ist auch st.reverseLatched weggefallen. Es sollte verhindern, dass eine
      // GEHALTENE Bremse den Gang gleich wieder zurueckkippt - eine Absicherung fuer eine
      // Mechanik, die es hier nicht mehr gibt: triggerShift() wird nur aus Tastendruecken
      // gerufen, ein Dauerzustand kann es nicht wiederholt auslösen. Sechs Schreibstellen
      // ohne eine einzige Lesestelle, also war der Schutz ohnehin keiner.
      // v2.1.52: Automatisches Rueckwaertsfahren in Automatik (Echt & Virtuell, Standard AN):
      // 1 s im Stand auf der Bremse -> legt R ein und faehrt mit gehaltener Bremse rueckwaerts;
      // Gas bremst aus dem Rueckwaertsgang ab und legt im Stand wieder den 1. Gang ein.
      // Im manuellen Getriebe (autoShift === false), im Autopilot oder bei noAutoRev bleibt alles unveraendert.
      if (cfg.autoShift && cfg.autoBrakeReverse && !inputs.apFaehrt && !inputs.noAutoRev) {
        if (st.driveMode === 'reverse' && st.brakeRevAuto) {
          st.brakeRevHold = 0;
          if (inputs.throttle > 0.08 && stopped) {
            st.driveMode = 'forward'; st.currentGear = 0; st.speedKmh = 0; st.neutralRpm = 0;
            st.brakeRevAuto = false;
            this.meldung('Vorw\u00e4rts'); this.ruck(0.2, 0.15, 70, 'schalt');
            this.schaltTon(1);
          }
        } else if (st.driveMode !== 'reverse') {
          if (stopped && inputs.brake > 0.12 && inputs.throttle < 0.05) {
            st.brakeRevHold = (st.brakeRevHold || 0) + dt;
            if (st.brakeRevHold >= (cfg.autoBrakeReverseMs || 1000) / 1000) {
              st.driveMode = 'reverse'; st.currentGear = 0; st.speedKmh = 0; st.neutralRpm = 0;
              st.brakeRevAuto = true; st.brakeRevHold = 0;
              this.meldung('R\u00fcckw\u00e4rtsgang'); this.ruck(0.3, 0.2, 90, 'schalt');
              this.schaltTon(-1);
            }
          } else {
            st.brakeRevHold = 0;
          }
        }
      } else {
        st.brakeRevHold = 0;
        if (st.brakeRevAuto) st.brakeRevAuto = false;
      }

      const reversing = st.driveMode === 'reverse';
      const inNeutral = st.driveMode === 'neutral';
      const gearIdx = reversing ? -1 : st.currentGear;

      // Rev counter. In gear it is geometry: road speed times ratio. Out of gear there is
      // nothing to divide by, so the engine simply follows the pedal — lagged, because an
      // engine has inertia and a step would sound like a switch.
      if (inNeutral) {
        const aN = 1 - Math.exp(-dt / cfg.neutralRevTau);
        st.neutralRpm += (inputs.throttle - st.neutralRpm) * aN;
        st.rpm = IDLE_RPM + st.neutralRpm * (REDLINE_RPM - IDLE_RPM);
        st.rpmFrac = st.neutralRpm;
        st.onLimiter = st.neutralRpm > 0.985;
      } else {
        st.neutralRpm = 0;
        const rpmRaw = this.rpmRawAt(st.speedKmh, gearIdx);
        st.rpm = Math.max(IDLE_RPM, Math.min(REDLINE_RPM, rpmRaw));
        st.rpmFrac = (st.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM);
        st.onLimiter = rpmRaw > REDLINE_RPM - 60;
      }

      // Under load the rolling term is reduced (see resistAt); coasting gets it in full.
      const onPower = inputs.throttle > 0.02 || inputs.brake > 0.02;
      // ---- Tyre friction circle ----
      // A tyre has ONE grip budget. Whatever is spent generating lateral force in a corner
      // is no longer available to accelerate or brake, which is why you cannot floor it
      // mid-corner. Cornering demand rises with both steer angle and speed, so this uses
      // last tick's damped steering (a one-frame lag, 45ms, imperceptible) times the speed
      // fraction. Longitudinal grip is the remaining leg of the circle: sqrt(1 - lat^2).
      // Straight ahead lat = 0 and nothing changes; at full lock near top speed it falls to
      // almost nothing and the car simply will not accelerate — the real behaviour.
      // v1.4.54 Heckfluegel: Abtrieb waechst mit dem Quadrat des Tempos und senkt die Querausnutzung.
      const aeroU = Math.abs(st.speedKmh) / cfg.topSpeedKmh;
      const aeroF = 1 + (st.setupAero || 0) * aeroU * aeroU;
      const latUse = Math.min(1, Math.abs(st.dampedSteering)
                                 * (Math.abs(st.speedKmh) / cfg.topSpeedKmh)
                                 * cfg.corneringLoad / aeroF);
      st.gripLong = Math.sqrt(Math.max(0, 1 - latUse * latUse));
      // Herausgegeben, weil das Reifenquietschen sie braucht: sie ist die Querausnutzung des
      // Reibkreises, auf 1 begrenzt, und damit die einzige Groesse hier, die "am Limit"
      // wirklich mit 1 beziffert. ayUse aus dem Einspurmodell steht gemessen oft ueber 1.
      st.latUse = latUse;
      // Surface grip multiplies on top of the circle. Kept as its own factor so the two
      // effects stay legible: gripLong is how hard you are cornering, gripScale is rain.
      const surf = cfg.gripScale;

      // Signed longitudinal demand: + on throttle, - on brake. Fed through two lags (see
      // config) so pitch leads and tyre force follows.
      const rolling = Math.abs(st.speedKmh) > cfg.topSpeedKmh * 0.02;
      // v1.1.3: leichtes Bremsen nickt nie weniger als Ausrollen (coastPitch) - vorher sprang die
      // Last beim ersten Antippen der Bremse zurueck (Ausrollen -0,15, Bremse 0,05 -> -0,05).
      // (Omega/lenkAlt rechnet wie 1.0.42.)
      const demand = (inputs.brake > 0.02) ? -(cfg.lenkAlt ? inputs.brake : Math.max(inputs.brake, rolling ? cfg.coastPitch : 0))
                   : (inputs.throttle > 0.02 ? inputs.throttle
                   : (rolling ? -cfg.coastPitch : 0));   // coasting: engine braking
      const aL = 1 - Math.exp(-dt / cfg.loadTau);
      // Bremsen (und das Loesen der Bremse) baut mit dem eigenen, kuerzeren Wert auf.
      const tauU = (demand < 0 || st.longUse < -0.02) ? (cfg.useTauBrems || cfg.useTau) : cfg.useTau;
      const aU = 1 - Math.exp(-dt / tauU);
      // Hier stand 0.5 als Literal, und das war die statische Achslastverteilung: der
      // einzige Ort, an dem sie ueberhaupt vorkam. Damit hatten alle Autos dasselbe
      // Fahrwerk.
      st.loadFront += ((cfg.loadFrontStatic - demand * cfg.transferK) - st.loadFront) * aL;
      st.longUse += (demand - st.longUse) * aU;

      // ---- VIER RADLASTEN: Nicken mal Waelzen ----------------------------------------
      //
      // Die Laengsverlagerung stand schon da (loadFront), der Querbedarf auch (latUse) - nur
      // die Information, WELCHE Seite er belastet, lag unbenutzt daneben. Aus beidem fallen
      // vier Radlasten heraus, ohne eine neue Annahme:
      //
      //   Achsanteil   loadFront bzw. 1 - loadFront
      //   Seitenanteil 0,5 +/- latUse * tyreAsymShare / 2, Vorzeichen aus der Lenkrichtung
      //   Radlast      Achsanteil * Seitenanteil * 4, also 1,0 im Mittel
      //
      // Eine Rechtskurve (dampedSteering > 0) belastet die LINKEN Raeder. Das ist der Punkt,
      // an dem sich das Vorzeichen entscheidet, und er ist einen Kommentar wert: das AEUSSERE
      // Rad traegt mehr, und aussen ist bei Rechtskurve links.
      const lenkVz = st.dampedSteering >= 0 ? 1 : -1;
      const rollen = Math.max(0, Math.min(1, latUse)) * cfg.tyreAsymShare / 2;
      const anteilLinks = 0.5 + lenkVz * rollen;
      const anteilRechts = 1 - anteilLinks;
      st.load4[0] = st.loadFront * anteilLinks * 4;          // vorne links
      st.load4[1] = st.loadFront * anteilRechts * 4;         // vorne rechts
      st.load4[2] = (1 - st.loadFront) * anteilLinks * 4;    // hinten links
      st.load4[3] = (1 - st.loadFront) * anteilRechts * 4;   // hinten rechts
      // Derselbe Seitenanteil ohne die Achsaufteilung, auf 1 im Mittel normiert.
      st.latShare4[0] = st.latShare4[2] = anteilLinks * 2;
      st.latShare4[1] = st.latShare4[3] = anteilRechts * 2;

      // How wet it is, from the surface factor itself rather than from a weather flag:
      // GRIP_MATRIX runs 1.00 (dry slicks) down to 0.45 (rain on slicks), so this is 0 in
      // the dry and 1 on slicks in the rain.
      // Wie stark der Nassverlust GERADE wirkt: unter wetOnsetFrac gar nicht, ab
      // wetFullFrac voll. Der Grund steht bei den Reglern: die alte Fassung hat die
      // Kapazitaet der Vorderachse bei jeder Fahrt mit 0,45 multipliziert, das Motorbremsen
      // aber nicht - und damit war der geschrumpfte Reibkreis schon im Schritttempo leer.
      // Auf Slicks im Regen liess sich nur noch geradeaus fahren.
      const vFrac = Math.abs(st.speedKmh) / Math.max(1e-6, cfg.topSpeedKmh);
      const wetBlend = Math.max(0, Math.min(1,
        (vFrac - cfg.wetOnsetFrac) / Math.max(1e-6, cfg.wetFullFrac - cfg.wetOnsetFrac)));
      // Die WIRKSAME Oberflaeche fuer die Lenkung. Die Laengskraefte weiter unten benutzen
      // weiter das ungemilderte surf: dass ein nasser Reifen beim Anfahren durchdreht und
      // laenger bremst, stimmt auch langsam - was nicht stimmte, war die Lenkung.
      const surfSteer = 1 - (1 - surf) * wetBlend;
      const wet = Math.max(0, Math.min(1, (1 - surfSteer) / 0.55));

      // Front axle: capacity scales with the load actually on it; what the brake is already
      // using is taken out of the circle, leaving the lateral share for steering.
      //
      // THE SURFACE MULTIPLIES THE CAPACITY, not the demand. Until now `surf` was applied
      // only to the longitudinal forces (thrust and braking, see below) and never to
      // steering at all, so rain changed how the car accelerated and stopped but not
      // whether it would turn. Shrinking the front axle's capacity with the surface is the
      // friction circle doing its job: the brake's demand is unchanged, so in the wet it
      // eats a far larger share of a smaller circle, and past a point there is nothing
      // left to steer with. In the dry surf is exactly 1.0, so dry behaviour is untouched
      // - which is the property that makes this safe to change.
      //
      // A first attempt amplified `loadGain` in the wet instead (der Wert ist inzwischen
      // weg, die Lastempfindlichkeit hat seine Rolle uebernommen). That was wrong by
      // inspection of the measurement: braking moves load ONTO the front, so a bigger
      // load gain made wet braking steer BETTER (steerGrip 1.006 against 0.464 dry) -
      // the exact opposite of what was asked.
      // GEDECKELT auf 1. Die Lastverlagerung kann Grip UMverteilen, nicht erzeugen, und
      // die Hinterachse wird fuer die Lenkung ohnehin nicht betrachtet - ohne Deckel wurde
      // der Reibkreis beim Bremsen GROESSER als im Normalzustand. Gemessen: steerGrip 1,25
      // beim Anbremsen aus 120 km/h, also mehr Lenkung als rollend. Das ist die eine Haelfte
      // der Beschwerde "erst beim Bremsen kann ich gut lenken".
      // Lastempfindlichkeit statt linearem Zuwachs. u ist Fz/Fz0, im Stand genau 1,
      // beim Anbremsen bis etwa 1,6 und unter Zug bis herunter auf 0,4.
      // uF ist die Last RELATIV ZUR EIGENEN RUHELAST und nicht relativ zu 50:50. Hier
      // stand 0.5 als zweites Literal derselben Geometrie, und es war der Grund, warum die
      // Layouts zunaechst wirkungslos blieben: mit 0,5 als Bezug landeten alle ueber dem
      // Deckel bei 1, und der uebertragene Winkel war fuer alle fuenf gleich - gemessen
      // 45 Grad rollend und 26 Grad bremsend, ohne jeden Unterschied.
      //
      // Auf die eigene Ruhelast bezogen ist uF im Stand fuer JEDES Layout genau 1, und die
      // Verlagerung wirkt relativ: ein Heckmotor mit 39 Prozent vorn verschiebt beim Bremsen
      // auf 69 Prozent, also den Faktor 1,77 - deutlich mehr als die 1,60 des neutralen
      // Autos. Genau das ist die Eigenart eines Heckmotors: er taucht relativ tiefer ein.
      const uF = st.loadFront / Math.max(0.05, cfg.loadFrontStatic);
      const capRaw = uF * (1 - cfg.tyreLoadSens * (uF - 1));
      // BESTELLT (diese Runde): "bei gas lenkstärke noch besser machen und mir einen
      // slider geben (minimal weniger abschwächen die Lenkung)." NUR die Gas-Seite
      // (uF < 1, die Vorderachse entlaedt sich beim Beschleunigen) wird gelindert - die
      // Brems-Seite (uF >= 1) bleibt unberuehrt, siehe die eigene, bereits gemessene
      // Begruendung ("steerGrip 1,25 beim Anbremsen") zwei Absaetze weiter unten: dort
      // deckelt der Deckel bei 1 ohnehin schon, ein Eingriff dort waere wirkungslos oder
      // faelsche genau die Messung, die den Deckel begruendet.
      //
      // cfg.throttleSteerRelief (0..1) ist jetzt das MAXIMUM der Lindering. Die
      // Abschwaechung (1 - capRaw2) ist die Roh-Abschwaechung (1 - capRaw) mal der
      // tatsaechlichen Laengsausnutzung (st.longUse, "wie stark ich beschleunige") mal dem
      // Restfaktor (1 - cfg.throttleSteerRelief): sanftes Gas laesst die Lenkung fast
      // unberuehrt, volles Gas schwaecht am staerksten - und das Maximum faellt mit dem
      // Regler. 0 = volle Abschwaechung wie bisher, 1 = unter Gas keine Abschwaechung mehr,
      // egal wie stark die Vorderachse entlastet ist.
      const gasAnteil = Math.max(0, Math.min(1, st.longUse));
      // lenkAlt (Omega): die Formel von 1.0.42 mit dem damaligen Wert 0,25.
      // Pacejka und Arcade: die Gas-Seite nimmt hier nichts (Pacejka rechnet sie stetig in
      // pacejkaStep, Arcade gar nicht).
      const capRaw2 = uF >= 1 ? capRaw
        : cfg.lenkAlt ? capRaw + 0.25 * (1 - capRaw)
        : (cfg.pacejka || cfg.lenkKopplungAus) ? 1
        : 1 - (1 - capRaw) * gasAnteil * (1 - cfg.throttleSteerRelief);
      // Der Deckel bei 1 bleibt, und er ist eine Aussage ueber das SERVO: steerGrip
      // skaliert den ausgegebenen Lenkwinkel, und ueber Vollausschlag hinaus gibt es dort
      // nichts zu holen. Ohne ihn waere der Reibkreis beim Bremsen groesser als im Rollen,
      // gemessen 1,25 beim Anbremsen aus 120 km/h - die eine Haelfte der Beschwerde
      // "erst beim Bremsen kann ich gut lenken".
      // Windschatten: weniger Abtrieb heisst weniger Kapazitaet an der Vorderachse. Er
      // senkt frontCap und nicht steerGrip direkt - so geht er durch dieselbe Wurzel wie
      // alles andere und kann die Bremse nicht "gratis" mitverbessern.
      const luft = 1 - cfg.dirtyAirMax * Math.max(0, Math.min(2, cfg.dirtyAirEffect))
                       * Math.max(0, Math.min(1, st.dirtyAir));
      // DER ABSOLUTE ACHSLASTANTEIL, und er steht NACH dem Deckel - das ist der Punkt.
      //
      // Der Deckel bei 1 ist eine Aussage ueber das SERVO: mehr als Vollausschlag gibt es
      // nicht. Eine leichte Vorderachse hat aber wirklich weniger Griff, und das ist keine
      // Servogrenze. Vor dem Deckel gerechnet wuerde er es wegschneiden, genau wie er die
      // Layouts vorher wirkungslos gemacht hat.
      //
      // LINEAR und mit einer Staerke, die gemessen ist: frontUse ist gegen eine volle
      // Kapazitaet kalibriert, und der Reibkreis (eine Wurzel aus einer Differenz von
      // Quadraten) saettigt schon bei zehn Prozent Absenkung. Ein physikalisch begruendeter
      // Exponent von 0,85 machte das Auto unfahrbar - siehe frontAxleEffect.
      //
      // NUR VORNE, und das ist eine bewusste Unsymmetrie: frontCap geht ausschliesslich in
      // die Lenkung. Denselben Griff hinten absolut zu rechnen wuerde die Anfahrzeit
      // veraendern - und die ist gegen eine MESSUNG kalibriert (RMSE 7,3 %). Eine gewaehlte
      // Bauform darf eine Messung nicht verschieben.
      const frontAxle = 1 - (cfg.lenkAlt ? 0.15 : cfg.frontAxleEffect)
                            * (1 - cfg.loadFrontStatic / FRONT_AXLE_REF);
      const frontCap = Math.min(1, Math.max(0.15, capRaw2)) * frontAxle * surfSteer * luft;
      // Die Anforderung skaliert mit der Fahrt, und zwar aus demselben Grund wie beim
      // Regen ein paar Zeilen weiter oben: bei 20 km/h braucht eine Vollbremsung einen
      // Bruchteil der verfuegbaren Haftung, das Auto steht nach zwei Metern; bei 250 km/h
      // braucht sie alles. Ohne diese Skalierung uebersteigt die Anforderung die Kapazitaet,
      // die Wurzel wird null, und die Lenkung klebt vom halben Bremsvorgang bis zum Stand am
      // Notboden von 0,12. Gemessen: unter 70 km/h durchgehend 0,12.
      //
      // Dieselben zwei Schwellen wie beim Regen: unterhalb der ersten gar keine Wirkung,
      // ab der zweiten voll. Seit v0.5 bei 14,8 und 65 angezeigten km/h statt 29,5 und 180 -
      // gemessen gab volles Bremsen bei 60 km/h vorher noch 100 % des Rollwerts, und auf
      // einer Wohnzimmerstrecke kommt man kaum ueber 100.
      //
      // UND EINE FALSCHE ERKLAERUNG BERICHTIGT, die hier in der Naehe stand: dass Eintauchen
      // und Bremsanforderung gegeneinander arbeiten, gilt im Trockenen NICHT. frontCap ist
      // mit Math.min(1, ...) gedeckelt und liegt beim Rollen wie beim Bremsen auf 1,0 - das
      // Eintauchen bringt dort gar nichts. Der einzige Grund war diese Wichtung.
      const lastFrac = Math.max(0, Math.min(1,
        (vFrac - cfg.loadOnsetFrac) / Math.max(1e-6, cfg.loadFullFrac - cfg.loadOnsetFrac)));
      // Die Bremsbalance sitzt HIER und nicht an maxSteerLimit. Das ist der Unterschied
      // zum alten Trail-Braking-Bonus: der wirkte auf die erlaubte Lenkvorgabe und wurde
      // von Math.min(1, ...) im 1. Gang und bei niedrigem Tempo vollstaendig weggeschnitten.
      // Die Balance wirkt auf die ANFORDERUNG an die Vorderachse und damit in jedem Gang
      // und bei jedem Tempo.
      // v1.4.54: Bremsbalance aus dem Setup, wenn gesetzt (sonst die Abstimmung).
      const bias = st.setupBias > 0 ? st.setupBias : cfg.brakeBias;
      const biasK = bias / Math.max(1e-6, cfg.brakeBiasRef);
      // v1.0.44: Gewichtsverlagerungs-gekoppelter Bremssteal. `wf` ist 1 (der flache alte
      // Faktor), solange brakeStealLast aus ist; bei 1 skaliert es mit loadFrontStatic/
      // loadFront. Unter Bremsen taucht die Nase (loadFront > static), also wird wf < 1 und
      // die Bremse frisst weniger von der Vorderachskapazitaet - die Lenkung bleibt laenger
      // (Trail-Braking). Loest man die Bremse, faellt loadFront schnell zurueck (loadTau)
      // und longUse geht gegen 0 (useTauBrems) - frontUse wird null und die Lenkung kehrt
      // sofort zurueck. Die Klemme 0,4 haelt die Bremse im Extrem davor, die Vorderachse
      // gar nicht mehr zu belasten. Das Reifenmodell wirkt ueber die Schlussmultiplikation
      // mit st.tyreGrip weiter unten: weniger Grip, weniger Kapazitaet, gleicher Bedarf.
      const wf = cfg.brakeStealLast
        ? Math.max(0.4, Math.min(1, cfg.loadFrontStatic / Math.max(0.05, st.loadFront)))
        : 1;
      // v1.4.54 ABS aus dem Setup: nimmt der Bremse den Anteil absK an der Lenkung (neutral -1 -> 1 - 0).
      // v2.0.32: im Echt-Auto-LibreCorsa bestimmt die aktive ABS-Stufe (0..10) den Lenk-Erhalt direkt.
      const istLc = !!(cfg.gran && cfg.granArt === 'librecorsa');
      const lcAbsLvl = istLc ? lcAbsStufeLies(cfg, st) : 0;
      const absRest = istLc
        ? (lcAbsLvl > 0 ? Math.max(0.28, 1 - 0.065 * lcAbsLvl) : 1)
        : (1 - (st.setupAbs > 0 ? st.setupAbs : 0));
      const frontUse = cfg.lenkKopplungAus ? 0
        : Math.max(0, -st.longUse) * cfg.brakeUseGain * biasK * lastFrac * wf * absRest;
      // v1.0.45: Trail-Braking-Bonus. Nur wenn das Bremspedal wirklich gedrueckt ist (nicht
      // beim Ausrollen) und die Fahrt traegt (lastFrac), verlagert sich Last nach vorn und
      // die Vorderachse beisst kurzzeitig besser. Der Bonus ist eine Dreieckskurve: 0 ohne
      // Druck, Maximum bei mittlerem Druck, 0 bei harter Bremse (dort kostet der Reibkreis).
      const braked = inputs.brake > 0.02;
      const brakeFrac = braked ? Math.max(0, -st.longUse) * lastFrac : 0;
      const trailX = Math.min(1, brakeFrac / Math.max(1e-6, cfg.trailBonusFade));
      const trailBonus = (cfg.lenkAlt || cfg.lenkKopplungAus) ? 0
        : cfg.trailBonusGain * 4 * trailX * (1 - trailX);
      // The 0.12 floor is a dry-weather reserve: it stops the car ever being completely
      // helpless. In the wet there is no such reserve - once the brake has eaten the front
      // axle, the friction circle really is empty and the steering does nothing. So the
      // floor is scaled away with wetness instead of a separate rule being invented.
      if (cfg.brakeStealLast && !cfg.lenkAlt && !cfg.lenkKopplungAus) {
        // v1.1.3: Lenkung aus der Gewichtsverlagerung, siehe config lenkTransferAnteil.
        // Die Verlagerung folgt der WIRKLICHEN Verzoegerung, also wie der Bremsbedarf mit lastFrac.
        const uFl = uF >= 1 ? 1 + (uF - 1) * cfg.lenkTransferAnteil * lastFrac : 1;
        const capL = Math.pow(uFl, 1 - cfg.lenkLastSens);
        const useL = Math.max(0, -st.longUse) * cfg.brakeUseGain
                     * (bias / Math.max(0.05, cfg.loadFrontStatic)) * lastFrac * absRest;
        const gasF = cfg.pacejka ? 1 : pacGasFaktor(cfg, Math.max(0, st.longUse) * (1 - vFrac * vFrac));
        const ziel = Math.max(0.12 * (1 - wet),
          Math.min(cfg.lenkLastMax, Math.sqrt(Math.max(0, capL * capL - useL * useL))) * gasF)
          * frontAxle * surfSteer * luft * st.tyreGrip;
        const aG = 1 - Math.exp(-dt / Math.max(0.01, cfg.lenkGlattTau));
        st.steerGrip = st.steerGripGlatt === undefined ? ziel : st.steerGrip + (ziel - st.steerGrip) * aG;
        st.steerGripGlatt = st.steerGrip;
      } else {
        st.steerGrip = (Math.max(0.12 * (1 - wet), Math.min(1,
          Math.sqrt(Math.max(0, frontCap * frontCap - frontUse * frontUse))))
          + trailBonus) * st.tyreGrip;   // cold or worn tyres will not turn the car either
        st.steerGripGlatt = undefined;
      }
      // v1.0.45: Referenz-Grip fuer die Kalibrierung. Das ist der statische, "normale" Grip
      // der Vorderachse (neutrale Last, kein Reibkreis) - die Kalibrierung gleicht genau ihn
      // aus. Das dynamische Verhaeltnis steerGrip/steerGripRef (Bremssteal, Trail-Bonus,
      // Gas) bleibt daneben sichtbar und kommt am Lenkrad an.
      //
      // OHNE frontAxle: der Referenzwert ist der des NEUTRALEN Layouts und damit layout-
      // unabhaengig. Stuende das frontAxle hier, traegten steerGrip UND steerGripRef dieselbe
      // Achslast, und gripRatio = steerGrip/steerGripRef kuerzte sie heraus - alle Layouts
      // gaeben denselben Lenkwinkel (gemessen: Spanne 0 Grad). So traegt der Zaehler die
      // Achslast und der Referenzwert bleibt der Kalibrierbezug.
      st.steerGripRef = surfSteer * luft * st.tyreGrip;
      // Rear axle drives. Normalised to the on-power equilibrium (see config), so this term
      // is 1 once the car has squatted and below 1 only while the rear is still light — the
      // soft first moments of a throttle application, not a free performance bonus.
      const rearGrip = Math.max(0.35, Math.min(1,
        (1 - st.loadFront) / (1 - loadOnPower(cfg))));

      // ---- Fuel mass ----
      // Ballast (Meisterschaft) wirkt wie das Tankgewicht: traeger beim Beschleunigen und Bremsen, und weil
      // der Fahrwiderstand nicht durch die Masse geteilt wird, auch ein wenig weniger Hoechsttempo.
      // v2.1.19: In Infinite Rallye keine Tank- und keine Reifensimulation.
      const rallyeOhneSim = typeof VF !== 'undefined' && VF && VF.aktiv && !!VF.rallye;
      const effFuelW = rallyeOhneSim ? 0 : cfg.fuelWeightEffect;
      st.massFactor = (1 + effFuelW * cfg.fuelMassSpan * st.fuelLoad) * st.ballastFaktor;
      const asymAn4 = cfg.tyreAsymEffect > 0;

      if (rallyeOhneSim) {
        const optC = cfg.tyreOptimalC;
        st.tyreTemp4 = [optC, optC, optC, optC];
        st.tyreTempC = optC;
        st.tyreWear4 = [0, 0, 0, 0];
        st.tyreWearL = 0;
        st.tyreWearR = 0;
        st.tyreWear = 0;
        st.tyrePull = 0;
        st.tyreGrip = 1;
      } else {

      // ---- Tyre temperature ----
      // Heat comes from the work the tyres are actually doing: cornering load plus
      // longitudinal demand, both only counting once the car is moving. Cooling scales with
      // how far above ambient they already are, so they settle rather than run away.
      const work = Math.min(1, (Math.abs(latUse) + Math.abs(st.longUse))
                               * (Math.abs(st.speedKmh) / cfg.topSpeedKmh));
      const span = cfg.tyreOptimalC - cfg.tyreAmbientC;
      // Auch die Erwaermung skaliert mit dem Regler - aber nur die HEIZseite. Die Kuehlung
      // ist eine Eigenschaft der Umgebung und nicht der Einstellung; sie mitzuskalieren
      // haette die Zeitkonstante unveraendert gelassen und damit gar nichts geaendert.
      // ---- Reifendruck ----------------------------------------------------------------
      // Wenig Druck heisst mehr Walkarbeit: schnellere Erwaermung, mehr Verschleiss,
      // besserer Kaltgriff. Viel Druck umgekehrt. Kein neuer Zustand, nur drei Faktoren auf
      // vorhandene Groessen - und bei der Referenzstellung sind alle drei genau 1, der
      // Regler in der Mitte aendert also nichts.
      // v1.4.54: der Kaltdruck aus dem Setup als Faktor (1 = Abstimmung).
      const pRel = Math.max(0.5, cfg.tyrePressureBar / Math.max(1e-6, cfg.tyrePressureRef) * (st.setupDruck || 1));
      const pHeat = 1 / pRel;      // weniger Druck -> waermer
      const pWear = 1 / pRel;      // weniger Druck -> mehr Verschleiss
      const pCold = pRel;          // mehr Druck -> kalt schlechter

      // VIER Temperaturen, jede mit ihrer eigenen Radlast. Die Arbeit skaliert mit der
      // Last: ein entlastetes Innenrad wird kaum warm, ein belastetes Aussenrad umso mehr.
      // Die Kuehlung ist fuer alle vier dieselbe - sie haengt an der Umgebung und nicht am
      // Rad.
      if (istLc) {
        // v2.0.32: GT3-Temperaturhaushalt fuer Echt-Auto LibreCorsa (Ziel ~80..88 °C bei flotter Fahrt, Ueberhitzen bei viel Schlupf).
        const lcCoolLuft = 0.72 + 0.38 * vFrac;
        const lcRutschV = Math.max(0, (st.pacNutzV || 0) - 0.85) * 0.45 + (st.lcRadBlock || 0) * 1.1;
        const lcRutschH = Math.max(0, (st.pacNutzH || 0) - 0.85) * 0.45 + (st.lcTcCut || 0) * 0.25;
        for (let i = 0; i < 4; i++) {
          const last = asymAn4 ? st.load4[i] : 1;
          const wLc = Math.min(1.6, work + (i < 2 ? lcRutschV : lcRutschH) * Math.min(1, vFrac * 2.5));
          st.tyreTemp4[i] += (cfg.tyreHeatRate * 0.78 * pHeat * Math.max(1, cfg.tyreEffect)
                              * wLc * last
                              - cfg.tyreCoolRate * 1.05 * lcCoolLuft * (st.tyreTemp4[i] - cfg.tyreAmbientC) / span)
                             * dt;
          st.tyreTemp4[i] = Math.max(cfg.tyreAmbientC, Math.min(150, st.tyreTemp4[i]));
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const last = asymAn4 ? st.load4[i] : 1;
          st.tyreTemp4[i] += (cfg.tyreHeatRate * pHeat * Math.max(1, cfg.tyreEffect)
                              * work * last
                              - cfg.tyreCoolRate * (st.tyreTemp4[i] - cfg.tyreAmbientC) / span)
                             * dt;
          st.tyreTemp4[i] = Math.max(cfg.tyreAmbientC, st.tyreTemp4[i]);
        }
      }
      // tyreTempC BLEIBT der Mittelwert. Alle vorhandenen Leser - Griffrechnung,
      // Boxenstopp, die Selbsttests - haengen daran, und ein zweiter Weg zur Temperatur
      // waere eine zweite Wahrheit.
      st.tyreTempC = (st.tyreTemp4[0] + st.tyreTemp4[1] + st.tyreTemp4[2] + st.tyreTemp4[3]) / 4;

      // Wear accumulates with the same work, and faster once they are hot — which is what
      // makes an aggressive stint cost more than a tidy one.
      const hotFactor = 1 + Math.max(0, (st.tyreTempC - cfg.tyreOptimalC) / span);
      // Die RATE skaliert voll mit dem Regler, auch ueber 100 % hinaus: 200 % heisst
      // doppelt so schneller Verschleiss. Das ist die Haelfte des Reglers, die oberhalb von
      // 100 % ueberhaupt eine Bedeutung haben kann - das Griffdefizit ist gedeckelt.
      // ---- Verschleiss, links und rechts getrennt ------------------------------------
      // Eine Rechtskurve laestet die LINKEN Reifen. Die Aufteilung kommt aus der
      // KOMMANDIERTEN Lenkung, weil das die einzige Groesse ist, die wir wirklich kennen -
      // eine gemessene Querbeschleunigung meldet kein Byte.
      //
      // Die Summe der beiden Anteile ist immer 2, also bleibt der Mittelwert genau die
      // alte Rate. Ohne diese Normierung waere "Asymmetrie an" auch "mehr Verschleiss an",
      // und dann waere nicht messbar, was der Schalter tut.
      // VIER Verschleisswerte, jeder mit seiner Radlast. Vorher waren es zwei
      // (links/rechts) aus der Lenkrichtung allein - vorne und hinten waren verklebt,
      // obwohl das Bremsen die Vorderachse laengst belastet.
      // Der Mischungsfaktor multipliziert HIER und nicht in tyreWearRate: weich frisst
      // sich schneller ab als hart, und das ist eine Eigenschaft des Gummis und keine
      // der Grundrate.
      // v1.5: Karriere-Upgrade Reifenprogramm (98l-karriere.js), nur Auto 1, ausserhalb der Karriere 1.
      const karReifen = (typeof karriereUpgrade === 'function' && typeof physEngine !== 'undefined' && st === physEngine.state) ? karriereUpgrade('reifen') : 1;
      const vfReifen = typeof vfReifenFaktor === 'function' ? vfReifenFaktor() : 1;
      const zuwachs = cfg.tyreWearRate * (cfg.tyreWearMix || 1) * pWear
                      * cfg.tyreEffect * work * hotFactor * dt * karReifen * vfReifen;
      const asym = Math.max(0, Math.min(2, cfg.tyreAsymEffect));
      for (let i = 0; i < 4; i++) {
        const last = asym > 0 ? st.load4[i] : 1;
        st.tyreWear4[i] = Math.min(1, st.tyreWear4[i] + zuwachs * last);
      }
      // Die Seitenmittel und der Gesamtmittelwert werden GERECHNET und nicht gefuehrt: so
      // koennen sie per Konstruktion nicht von den vier Raedern abweichen.
      st.tyreWearL = (st.tyreWear4[0] + st.tyreWear4[2]) / 2;
      st.tyreWearR = (st.tyreWear4[1] + st.tyreWear4[3]) / 2;
      st.tyreWear = (st.tyreWearL + st.tyreWearR) / 2;

      // Der Aktorteil: die staerker abgenutzte Seite erzeugt weniger Querkraft, also zieht
      // das Auto dorthin. Das ist die Aussage erster Ordnung; die genaue Groesse braucht das
      // Einspurmodell und steht in Block 7 als Plan, nicht als Zahl. Deshalb ist der Betrag
      // klein und der Regler kann ihn abschalten.
      st.tyrePull = cfg.tyreAsymPull * asym * Math.min(1, cfg.tyreEffect)
                    * (st.tyreWearL - st.tyreWearR);

      // Grip: cold tyres slide, overheated tyres slide, worn tyres slide. Quadratic below
      // the working range so the last few degrees matter less than the first few.
      let tGrip;
      if (istLc) {
        // v2.0.32: GT3 Pirelli-DHE Reifenfenster (74..92 °C, Spitze ~83 °C) fuer Echt-Auto LibreCorsa.
        const baseT = lcTempGriff(st.tyreTempC, cfg.tyreOptimalC);
        tGrip = st.tyreTempC < (cfg.tyreOptimalC - 11)
          ? Math.max(0.65, 1 - (1 - baseT) * pCold)
          : baseT;
      } else {
        const warm = Math.max(0, Math.min(1, (st.tyreTempC - cfg.tyreAmbientC) / span));
        tGrip = 1 - cfg.tyreColdPenalty * pCold * (1 - warm) * (1 - warm);
        if (st.tyreTempC > cfg.tyreOptimalC) {
          const over = Math.min(1, (st.tyreTempC - cfg.tyreOptimalC)
                                   / (cfg.tyreOverheatC - cfg.tyreOptimalC));
          tGrip *= 1 - cfg.tyreHotPenalty * over * over;
        }
      }
      tGrip *= 1 - cfg.tyreWearPenalty * st.tyreWear;
      // Eine kleine Einbusse fuer JEDE Abweichung von der Referenz, nach oben wie nach
      // unten. Ohne sie waere der Druckregler eine Einbahnstrasse: wenig Druck heizt
      // schneller auf und griffe kalt besser, es gaebe also genau eine beste Stellung und
      // keine Abstimmung. Ein Regler ohne Nachteil ist keine Entscheidung.
      tGrip *= 1 - cfg.tyrePressurePeakLoss * Math.min(1, Math.abs(pRel - 1) / 0.25);
      // Der Regler blendet das Modell aus: bei 0 ist das genau 1, also keine Simulation.
      //
      // GEDECKELT bei einfacher Modellstaerke, und das ist der Fehler aus v0.4.13: der
      // Regler geht seit Block B bis 200 %, und ohne Deckel verdoppelte diese Zeile das
      // Griffdefizit. Bei kalten Reifen (und kalt sind sie bei jedem Start) war tGrip 0,58,
      // also tyreGrip 0,16 - und weil steerGrip damit multipliziert wird, lenkte das Auto
      // nach einem Klick auf GT3 praktisch nicht mehr.
      //
      // Mehr als das Modell hergibt gibt es nicht. Ein Reifen, der doppelt so schlecht ist
      // wie ein voellig abgefahrener, ist keine Physik, sondern eine Extrapolation ueber den
      // Rand hinaus. Was der Regler oberhalb von 100 % steigert, sind die RATEN weiter
      // oben - Verschleiss und Erwaermung -, und die wirken ueber eine Rennlaenge.
      st.tyreGrip = 1 + Math.min(1, cfg.tyreEffect) * (tGrip - 1);
      }

      // ---- Bremstemperatur und Fading (Block 4.1) --------------------------------------
      //
      // Zwei Scheiben, vorn und hinten getrennt nach der Bremsbalance. Das ist der Punkt,
      // an dem die Balance eine LANGFRISTIGE Folge bekommt: nach vorn heizt die
      // Vorderscheibe mehr, und wer die ganze Runde vorn bremst, hat am Rundenende weniger
      // Bremse. Damit wird die Balance eine Rennentscheidung statt einer Geschmacksfrage.
      //
      // Der Faktor 2 auf den Anteil ist die Normierung: bei 50:50 bekommt jede Scheibe
      // genau die volle Rate, sonst waere "Balance mittig" auch "halb so heiss".
      const bWork = Math.max(0, -st.longUse)
                    * Math.min(1, Math.abs(st.speedKmh) / cfg.topSpeedKmh);
      const bLuft = cfg.brakeCoolBase
                    + cfg.brakeCoolAir * Math.min(1, Math.abs(st.speedKmh) / cfg.topSpeedKmh);
      const bRate = cfg.brakeHeatRate * Math.max(1, cfg.brakeFadeEffect);
      // VIER Scheiben. Die Achsaufteilung kommt aus der Bremsbalance, die Seitenaufteilung
      // aus derselben Querverlagerung wie bei den Reifen: wer im Bremsen einlenkt, heizt die
      // AEUSSERE Scheibe mehr, weil dort mehr Last liegt und die Bremse mehr Kraft absetzen
      // kann. Genau das sieht man auf dem Schirm eines echten Rennwagens.
      //
      // Der Faktor 2 auf den Achsanteil ist die Normierung: bei 50:50 bekommt jede Achse die
      // volle Rate. Der Seitenanteil ist bereits auf 1 im Mittel normiert (load4).
      const heizAchse = [2 * bias, 2 * bias,
                         2 * (1 - bias), 2 * (1 - bias)];
      // Die Seitenverteilung nimmt den REINEN Seitenanteil und nicht die ganze Radlast:
      // load4 enthaelt die Achsaufteilung schon, und heizAchse enthaelt sie auch - beides
      // multipliziert hat die Vorderachse zweimal bevorzugt, bis vorne-innen kaelter
      // herauskam als hinten-aussen. Vorne bremst immer mehr.
      //
      // Und nur zur Haelfte gewichtet: eine Bremsscheibe sitzt an einer starren Achse und
      // teilt ihre Kraft nicht so ungleich wie ein Reifen seine Haftung. Ein voller
      // Lastfaktor haette die Innenscheibe im Kurvenbremsen kalt gelassen, und das ist nicht,
      // was Telemetrie zeigt.
      for (let i = 0; i < 4; i++) {
        const lastB = 1 + (st.latShare4[i] - 1) * 0.5;
        const heiz = bRate * bWork * heizAchse[i] * (asymAn4 ? lastB : 1);
        st.brakeTemp4[i] += (heiz - bLuft * (st.brakeTemp4[i] - cfg.brakeAmbientC)) * dt;
        st.brakeTemp4[i] = Math.max(cfg.brakeAmbientC, st.brakeTemp4[i]);
      }
      // Die Achsmittel werden GERECHNET: brakeTempF und brakeTempR haengen Leser dran (das
      // Fading unten, die Anzeige, die Selbsttests), und sie duerfen nicht auseinanderlaufen.
      st.brakeTempF = (st.brakeTemp4[0] + st.brakeTemp4[1]) / 2;
      st.brakeTempR = (st.brakeTemp4[2] + st.brakeTemp4[3]) / 2;

      // Der Verlust je Achse, gewichtet mit ihrem Anteil an der Bremskraft: eine glueende
      // Hinterscheibe bei 62 % Balance vorn kostet nur 38 % ihres Verlusts.
      const fadeVon = (T) => Math.max(0, Math.min(1,
        (T - cfg.brakeFadeStartC) / Math.max(1, cfg.brakeFadeFullC - cfg.brakeFadeStartC)))
        * cfg.brakeFadeMax;
      st.brakeFade = Math.min(1, cfg.brakeFadeEffect
        * (bias * fadeVon(st.brakeTempF)
           + (1 - bias) * fadeVon(st.brakeTempR)));
      // H2: kalte Scheiben, je Achse mit ihrem Anteil an der Bremskraft (wie das Fading).
      const kaltVon = (T) => Math.max(0, Math.min(1, (cfg.brakeColdC - T) / Math.max(1, cfg.brakeColdC - cfg.brakeAmbientC)))
        * cfg.brakeColdMax;
      // Nur in den Modi mit Reifenmodell (LibreCorsa, Pacejka): "Omega" und "Physik" bleiben bitgleich mit ihrem
      // festgehaltenen Stand (Selbsttests "bitgleich").
      st.brakeKalt = (cfg.gran || cfg.pacejka) ? Math.min(0.5, Math.min(1, cfg.brakeFadeEffect)
        * (bias * kaltVon(st.brakeTempF) + (1 - bias) * kaltVon(st.brakeTempR))) : 0;

      // v2.0.52: Echt-Auto LibreCorsa nutzt exakt dasselbe 4-Rad-Modell & die 1:1-Bahnskalierung
      // aus 60d5-librecorsa.js (inkl. modellspezifischer Fahrzeugprofile). Virtuelles LibreCorsa
      // fuehrt this.vfLp und bleibt davon unberuehrt; alle anderen Modi laufen bitgleich weiter.
      if (istLc && !this.vfLp && typeof lcEchtSchritt === 'function') {
        return lcEchtSchritt(this, inputs, dt);
      }

      const resist = this.resistAt(st.speedKmh, A, onPower, st.currentGear, st.setupDrag); // always >= 0
      let accel = 0;
      let output = 0;

      if (reversing) {
        // In R: bei manuellem R / Gas+Bremse faehrt Gas rueckwaerts; bei automatischem Brems-R (brakeRevAuto)
        // faehrt die gehaltene Bremse rueckwaerts, waehrend Gas bremst und im Stand wieder vorwaerts einlegt.
        const revThr = st.brakeRevAuto ? inputs.brake : inputs.throttle;
        const revBrk = st.brakeRevAuto ? inputs.throttle : inputs.brake;
        st.engineLoad = revThr;
        // Die Grenze sinkt, die Ausgabe bleibt Tempo / revTopKmh: halbe Grenze heisst halbes Byte, das
        // Auto faehrt also wirklich langsamer und nicht nur die Anzeige.
        const revAnteil = inputs.apFaehrt ? 1 : Math.max(0.05, Math.min(1, cfg.reverseTempo === undefined ? 1 : cfg.reverseTempo));
        const revCeiling = revTopKmh * revAnteil * cfg.speedLimitFactor;
        if (revBrk > 0.02) {
          isBraking = true;
          const uR = Math.abs(st.speedKmh) / cfg.topSpeedKmh;
          accel = +((cfg.brakeDecelBase + cfg.brakeDecelAero * uR) * revBrk
                    * (1 - st.brakeFade) * (1 - (st.brakeKalt || 0)) + resist);
        } else if (revThr > 0.02 && !st.isShifting) {
          accel = -this.thrustAt(st.speedKmh, -1, revThr, A) * st.gripLong * surf + resist;
        } else {
          accel = +resist; // coast back toward standstill
        }
        st.speedKmh = Math.max(-revCeiling, Math.min(0, st.speedKmh + accel * dt));
        const m = -st.speedKmh;
        output = -cfg.reverseOutputSpan * (revTopKmh > 0 ? m / revTopKmh : 0);
        if (revThr > 0.02 && !(revBrk > 0.02)) {
          output = Math.min(output, -cfg.minMoveThrottle * revThr * cfg.reverseOutputSpan);
        }
        output = Math.max(-cfg.reverseOutputSpan, Math.min(0, output));

      } else {
        // Braking is deliberately NOT a command of its own: it only bleeds the simulated
        // speed off faster than coasting does. Because the byte stays speed/topSpeed it
        // simply falls toward zero more quickly and is NEVER negative — which is exactly
        // why the left trigger no longer spins the wheels backwards.
        if (inputs.brake > 0.02) {
          isBraking = true;
          st.engineLoad = 0;
          const uB = Math.abs(st.speedKmh) / cfg.topSpeedKmh;
          // Braking capacity follows the loaded front axle — but normalised to the
          // full-braking equilibrium, so the deceleration fitted to the real GT3 braking
          // table stays exactly that. The term can only bite less, during the moment
          // before the nose is down, never more.
          const dive = Math.max(0.5, Math.min(1, st.loadFront / loadOnBrake(cfg)));
          // (1 - brakeFade) ist der Aktorteil von Block 4.1: heisse Scheiben bremsen
          // schlechter, und weil wir das Bremsbyte selbst stellen, wird der Bremsweg
          // wirklich laenger. Der resist-Anteil bleibt unangetastet - Rollwiderstand und
          // Luftwiderstand haben mit der Bremsscheibe nichts zu tun.
          const bremsSetupF = (st.setupBremsF || 1) * (istLc ? (st.lcBremsF === undefined ? 1 : st.lcBremsF) : 1);
          accel = -(resist + (cfg.brakeDecelBase + cfg.brakeDecelAero * uB)
                             * inputs.brake * st.gripLong * surf * dive
                             * st.tyreGrip * (1 - st.brakeFade) * (1 - (st.brakeKalt || 0)) / st.massFactor * bremsSetupF);
          // ABS is now only an indicator plus a haptic pulse. Modulating the byte here
          // would reintroduce precisely the stutter that took so long to remove.
          // v2.0.32: im Echt-Auto-LibreCorsa regelt libreCorsaStep() das 14-Hz-Schlupf-ABS selbst.
          if (!istLc && inputs.brake > 0.8 && st.speedKmh > cfg.topSpeedKmh * 0.15) {
            st.absActive = true;
            const now = Date.now();
            if (now - st.lastAbsRumble > 140) { st.lastAbsRumble = now; this.ruck(0.18, 0.1, 60, 'abs'); }
          }
        } else if (inNeutral) {
          // Out of gear the engine is disconnected from the wheels: revving it does nothing
          // but noise. The car rolls out exactly as if the pedal were not touched.
          st.engineLoad = inputs.throttle;
          accel = -resist;
        } else if (inputs.throttle > 0.02) {
          st.engineLoad = st.isShifting ? 0 : inputs.throttle;
          accel = st.isShifting
            ? -resist * cfg.shiftDragFactor // a brief lull, not a full coast-down
            : this.thrustAt(st.speedKmh, gearIdx, inputs.throttle, A)
                * st.gripLong * surf * rearGrip * st.tyreGrip / st.massFactor
                // Pacejka: ein rutschendes Heck bringt weniger auf die Strasse. In "Physik"
                // ist der Faktor genau 1 - x * 1 === x, der Fingerabdruck bleibt bitgleich.
                * (cfg.pacejka ? (istLc ? st.pacVortrieb * (st.lcVortrieb === undefined ? 1 : st.lcVortrieb) : st.pacVortrieb) : 1) - resist;
        } else {
          st.engineLoad = 0;
          accel = -resist; // lift off and it rolls out
        }

        // Pit limiter: brake DOWN to the ceiling, don't teleport to it. The previous
        // version clamped speedKmh with Math.min(ceiling, ...) every tick, which snapped
        // the car from top speed to the limit on the very first physics step after
        // speedLimitFactor dropped (1 -> ~0.28) — instant, not "runterbremsen". Above the
        // ceiling it now decelerates at a bounded rate instead; at or under it, the
        // existing rule (no new positive accel) still keeps it from climbing back over.
        // Two different jobs, and conflating them broke acceleration entirely once:
        //   ABOVE the cap (just entered the pit lane at speed) -> bleed off at a bounded
        //     rate, so the limiter brakes the car down instead of snapping it to the cap.
        //   AT the cap -> ordinary ceiling, no climbing past it.
        //   BELOW the cap -> nothing to do at all. This is the case that was missed: an
        //     `else if (accel > 0) accel = 0` fired whenever speed was under the ceiling,
        //     which without a limiter (speedLimitFactor 1, ceiling = topSpeedKmh) is ALWAYS,
        //     so every positive acceleration was zeroed and the car never moved from 0.
        const ceiling = cfg.topSpeedKmh * cfg.speedLimitFactor * (st.setupVmax || 1);
        if (st.speedKmh > ceiling) {
          // v2.1.54: In der Carrera Hybrid Boxengasse (Mitlenken/Selbstfahren + Pit-Limiter) zuegig wie NPCs
          // (< 0,5 s) unter 100 km/h abbremsen, damit die 1. Pit-Schiene sicher erreicht wird statt durchzurutschen.
          const boxAnf = typeof pitBoxEinfahrtThrottleDeckel === 'function' && pitBoxEinfahrtThrottleDeckel() < 1;
          const limDecel = boxAnf ? Math.max(cfg.pitLimiterDecel, cfg.topSpeedKmh * 1.4) : cfg.pitLimiterDecel;
          const eased = st.speedKmh + Math.min(accel, -limDecel) * dt;
          st.speedKmh = Math.max(ceiling, eased); // never undershoot the cap on the way down
        } else {
          if (accel > 0 && st.speedKmh >= ceiling) accel = 0;
          st.speedKmh = Math.max(0, Math.min(ceiling, st.speedKmh + accel * dt));
        }

        output = st.speedKmh / cfg.topSpeedKmh;
        // A real car needs a minimum shove to break away from standstill; without this
        // the first moments of a launch send a byte too small to move the car at all.
        if (inputs.throttle > 0.02 && !inNeutral) {
          output = Math.max(output, cfg.minMoveThrottle * inputs.throttle);
        }

        // No man's land. Rolling out, `output` walks the whole way down to zero, and the
        // stretch below minMoveThrottle is a byte too small to overcome stiction but too
        // large to be nothing: the car creeps, stalls, creeps again. Below the cutoff there
        // is therefore no middle ground — either the driver is asking for movement, and the
        // line above already lifted the byte clear of the break-away point, or nothing is
        // being asked and both byte and speed go cleanly to zero.
        if (inputs.throttle <= 0.02 && st.speedKmh < cfg.crawlCutoffKmh) {
          output = 0;
          // Coasting only. Under braking the deceleration fitted to the real GT3 table is
          // already stronger than this and must not be overridden.
          if (inputs.brake <= 0.02) {
            st.speedKmh = Math.max(0, st.speedKmh - cfg.crawlStopDecel * dt);
          }
          if (st.speedKmh < cfg.crawlCutoffKmh * 0.1) st.speedKmh = 0;
        }
      }

      st.virtualSpeed = Math.abs(st.speedKmh) / cfg.topSpeedKmh;
      // st.commanded und st.pitch standen hier und bekamen beide denselben Wert wie output.
      // Gelesen hat sie nie etwas. st.pitch war dabei nicht bloss ueberzaehlig, sondern eine
      // Falle: seit der Vierradverlagerung heisst "pitch" die Nickverlagerung, und wer
      // st.pitch fuer den Nickwinkel liest, bekommt das Motorbyte. Wer den Ausgabewert
      // braucht, nimmt den Rueckgabewert von update().

      // Automatic gearbox, now on RPM rather than band fraction.
      // FIRST: an automatic must not be able to sit in neutral. Neutral is the starting
      // state, so without this the car would never move in automatic mode at all — the same
      // trap that once made reverse inescapable.
      if (cfg.autoShift && inNeutral && inputs.throttle > 0.02) {
        st.driveMode = 'forward';
        st.currentGear = 0;
        st.neutralRpm = 0;
      }
      if (cfg.autoShift && !st.isShifting && !reversing && !inNeutral) {
        const r = this.rpmRawAt(st.speedKmh, st.currentGear);
        if (st.currentGear < cfg.gears.length - 1 && r >= cfg.upshiftRpm && inputs.throttle > 0.05) {
          this.triggerShift(1, 'auto');
        } else if (st.currentGear > 0 && r <= cfg.downshiftRpm) {
          this.triggerShift(-1, 'auto');
        } else if (cfg.autoKlug && st.currentGear > 0
                   && autoKlugRunter(r, this.rpmRawAt(st.speedKmh, st.currentGear - 1), cfg.upshiftRpm, inputs.throttle, inputs.brake)) {
          // v1.8.136: kluge Automatik, siehe AUTO_KLUG
          this.triggerShift(-1, 'auto');
        }
      }

      // Expo curve for a softer centre. Kept mild: a strong expo is what made the car feel
      // reluctant to turn, and more angle was explicitly wanted. lenkKennlinie() and not
      // the formula inline: the settings slider's curve preview must compute exactly the
      // same thing as the car actually drives.
      const expoSteer = lenkKennlinie(inputs.steering, cfg.steerExpo);

      // Authority falls off with speed, but only in the higher gears. In 1st gear the car
      // keeps everything it has, because that is where the tight stuff gets driven.
      const gearFrac = cfg.gears.length > 1
        ? Math.min(1, st.currentGear / (cfg.gears.length - 1)) : 0;
      // Hier stand bis v0.4 ein Trail-Braking-Bonus auf die Lenkgrenze. Er war im 1. Gang
      // (gearFrac = 0, also maxSteerLimit exakt 1,0) und bei niedrigem Tempo durch das
      // Math.min(1, ...) darunter vollstaendig weggeschnitten und deshalb nicht spuerbar.
      // Sein Nachfolger ist die Bremsbalance im Reibkreis weiter oben, die auf die
      // ANFORDERUNG wirkt statt auf die erlaubte Vorgabe - und damit in jedem Gang.
      const maxSteerLimit = cfg.lenkKopplungAus ? 1 : Math.min(1,
        1.0 - this.state.virtualSpeed * cfg.speedSteerReduction * gearFrac);
      // Neuer Weg (steerVoll gesetzt): der Lenkwunsch IST die neue Kurve (1 = voller
      // Einschlag). Am Servo kommt er unten mal min(1, Kalibrierung x Grip) an: bei vollem
      // Grip genau der Wunsch, bei Gripverlust gleicht die Kalibrierung aus, soweit sie reicht.
      const targetSteer = cfg.steerVoll
        ? Math.max(-1, Math.min(1, lenkVollAnteil(inputs.steering, cfg.steerVoll, cfg.steerExpo, cfg.steerResponse)
                                   * maxSteerLimit))
        : Math.max(-1, Math.min(1, expoSteer * maxSteerLimit * cfg.steerResponse));

      // RATE LIMIT, not exponential smoothing. An exponential lag moves slowest at the very
      // start of a movement — precisely the moment that has to feel immediate. A rate limit
      // moves at full speed from the first tick and only caps how quickly full lock is
      // reached, which separates "how fast does it answer" from "how far does it go".
      // OHNE steerResponse, und das ist eine Berichtigung. Hier stand
      //
      //     const maxStep = cfg.steerRatePerS * cfg.steerResponse * dt;
      //
      // und damit hing die Zeit bis zum vollen Ausschlag an ZWEI Reglern: an der Lenkrate,
      // die keiner sah, und am Lenkansprechen, das laut seinem Namen und seinem Hilfetext
      // den WINKEL bestimmt. Wer das Lenkansprechen von 200 auf 240 Prozent stellte, machte
      // damit unangekuendigt auch die Lenkung schneller (83 ms auf 69 ms).
      //
      // Jetzt macht jeder Regler genau eine Sache: steerResponse skaliert den Zielwinkel,
      // steerDaempfungMs die Zeit dorthin. Die Zahl auf dem Regler ist damit die Zahl, die
      // gilt.
      //
      // 0 ms heisst SOFORT und ist kein Sonderfall im Modell, sondern ein Schritt, der
      // groesser ist als jede moegliche Differenz - fuer Lenkrad und RC-Funke, wie bestellt.
      //
      // ---- BIS ZUM AKTUELL MOEGLICHEN ANSCHLAG, nicht bis zum Kommandowert 1,0 ----------
      //
      // Bestellt war "von 0 zum vollen AKTUELL MOEGLICHEN Lenkausschlag", und das ist nicht
      // dasselbe. Der uebertragene Winkel ist dampedSteering mal steerCalib mal Aquaplaning
      // mal Reibkreis, gedeckelt auf 1,0. Bei der Kalibrierung von 200 Prozent schlaegt er
      // also schon bei einem halben Kommandowert an.
      //
      // GEMESSEN, bevor diese Zeilen da waren: eingestellte 83 ms ergaben 65, 200 ergaben
      // 155, 500 ergaben 385 - durchweg 78 Prozent. Der Regler haette also gelogen, und
      // zwar um einen Faktor, der an einem ganz anderen Regler haengt.
      //
      // `weg` ist die Strecke, die das Kommando wirklich zuruecklegen muss. Bei k > 1 ist
      // sie kuerzer als 1, bei k <= 1 ist der Anschlag ohnehin erst bei vollem Kommando
      // erreicht - in beiden Faellen kommt am Ende dieselbe ZEIT heraus, und genau das ist
      // die Zusage des Reglers.
      //
      // aquaFactor und steerGrip stammen aus dem VORHERIGEN Takt (sie werden weiter unten
      // gesetzt). Bei 20 ms Takt ist das belanglos, und die Alternative waere, die
      // Reihenfolge des ganzen Blocks umzustellen, um eine Groesse zu gewinnen, die sich
      // zwischen zwei Takten kaum aendert.
      const k = Math.max(0.05, cfg.steerCalib * (st.aquaFactor === undefined ? 1 : st.aquaFactor)
                               * (st.steerGrip === undefined ? 1 : st.steerGrip));
      // Im neuen Weg ist der groesste moegliche Wunsch 1 mal die Trimmung durch das
      // Lenkansprechen (lenkVollAnteil deckelt dort) - bis dorthin gilt die eingestellte Zeit.
      const weg = cfg.steerVoll
        ? Math.min(1, (cfg.steerResponse || STEER_VOLL_BEZUG) / STEER_VOLL_BEZUG)
        : Math.min(1, 1 / k);
      const maxStep = cfg.steerDaempfungMs > 0
        ? dt * 1000 / cfg.steerDaempfungMs * weg
        : Infinity;
      // v1.5.101 (H1, nur LibreCorsa): Lenkhilfe fuer Gamepad und Tastatur - der Wunsch laeuft durch eine S-Kurve
      // (gedaempfte Feder zweiter Ordnung) statt als Sprung in den Ratenbegrenzer; v2.0.32 schneller beim Zurueck-/Gegenlenken.
      const lcHilfe = istLc && cfg.lenkHilfe !== false;
      const lcRaus = lcHilfe && this.state.lcS !== undefined && (Math.abs(targetSteer) < Math.abs(this.state.lcS) || targetSteer * this.state.lcS < 0);
      const dS = (lcHilfe ? lcSKurve(this.state, targetSteer, dt, lcRaus ? 36 : LC_S_OMEGA) : targetSteer) - this.state.dampedSteering;
      this.state.dampedSteering += Math.max(-maxStep, Math.min(maxStep, dS));
      this.state.dampedSteering = Math.max(-1, Math.min(1, this.state.dampedSteering));

      // Aquaplaning: above a speed threshold the fronts stop biting and the car simply
      // runs on. Applied to the transmitted angle, not just the simulation — otherwise the
      // real car would keep turning in and the effect would be pure decoration.
      const uA = Math.abs(st.speedKmh) / cfg.topSpeedKmh;
      const over = Math.max(0, Math.min(1, (uA - 0.6) / 0.4));
      st.aquaFactor = 1 - cfg.aquaplaning * over * over;
      // Steering is scaled by what the front axle has left. This is where "cannot steer
      // under heavy braking or full throttle, but turns in nicely at the moment you first
      // hit the brakes" actually comes from.
      // Der Lenk-Offset aus der ungleichen Abnutzung kommt NACH der Griffskalierung und
      // nicht davor: er ist eine Kraft an der Achse und keine Absicht des Fahrers. Vor der
      // Skalierung waere er unter Bremsen verschwunden, und genau dort spuert man ihn.
      //
      // Nur bei Fahrt: im Stand zieht nichts, und ein Auto, das an der Box von selbst
      // einschlaegt, sieht nach einem Servofehler aus.
      const zug = st.tyrePull * Math.min(1, Math.abs(st.speedKmh) / (cfg.topSpeedKmh * 0.15));
      // Die Kalibrierung steht HINTER dem Reibkreis und dem Aquaplaning, und das ist ihr
      // ganzer Sinn: beim Anbremsen einer engen Kurve liegt steerGrip bei 0,5 bis 0,6, und
      // dann kommen am Auto nur 60 Prozent Einschlag an - genau im Moment, in dem man ihn
      // braucht. Bei 2,0 erreicht ein halbierter Wunsch wieder den vollen Anschlag.
      //
      // Der Deckel bleibt: |servoAngle| <= 1 wird zu Byte 7 = 127, dem Maximum des
      // vorzeichenbehafteten Bereichs. Die 45 Grad sind eine Grenze des Autos, nicht der App,
      // und kein Reglerwert kann darueber hinaus.
      st.steerDemand = this.state.dampedSteering * st.aquaFactor * st.steerGrip;
      // v1.0.45: Der Deckel wirkt nur noch auf KALIBRIERUNG mal statischem Grip (steerGripRef),
      // nicht mehr auf den dynamischen Griff (steerGrip). Vorher kappte Math.min(1,
      // steerCalib*steerGrip) bei 250 % Kalibrierung jeden Griff unter 0,4 weg und der
      // Bremssteal/Trail-Bonus war unsichtbar. Das Verhaeltnis steerGrip/steerGripRef bleibt
      // also sichtbar, waehrend die Kalibrierung weiter den statischen Gripverlust ausgleicht.
      const gripRatio = st.steerGrip / Math.max(1e-6, st.steerGripRef);
      this.outputs.servoAngle = Math.max(-1, Math.min(1, cfg.steerVoll
        ? (cfg.lenkAlt
          ? this.state.dampedSteering * Math.min(1, cfg.steerCalib * st.aquaFactor * st.steerGrip) + zug
          : this.state.dampedSteering * Math.min(1, cfg.steerCalib * st.aquaFactor * st.steerGripRef) * gripRatio + zug)
        : st.steerDemand * cfg.steerCalib + zug));
      // Pacejka formt den Befehl NACH dem Deckel, siehe dort. Nur hinter dem Schalter:
      // "Physik" rechnet keinen Schritt davon.
      if (cfg.gran) this.granStep(dt, inputs);
      else if (cfg.pacejka) this.pacejkaStep(dt, inputs);

      // ---- EINSPURMODELL, ein Schritt --------------------------------------------------
      //
      // HIER und nicht weiter oben: der Eingang ist der UEBERTRAGENE Winkel (servoAngle), und
      // der steht erst wenige Zeilen darueber fest. Das Modell soll zeigen, was aus dem
      // Winkel folgt, der wirklich am Auto ankommt - nicht aus dem, den der Daumen wollte.
      this.yawStep(dt);

      // Der G-Plot zeigt jetzt die GERECHNETE Querbeschleunigung statt einer Naeherung.
      //
      // Hier stand dampedSteering * (Tempo / Hoechsttempo) - ein Produkt, das mit der
      // Querbeschleunigung nur die Richtung teilte. Auf 1 g normiert, weil der Plot einen
      // Kreis von -1 bis 1 zeichnet.
      // DER G-PLOT ZEIGT latUse UND NICHT DEN MODELLWERT, und das ist eine Korrektur mit
      // Messung dahinter.
      //
      // Der Versuch, die gerechnete Querbeschleunigung zu zeigen, ist gescheitert: gefahren
      // gemessen bei 165 km/h und Vollausschlag stand der Punkt dauerhaft bei 92 von 100 und
      // die Ausnutzung dauerhaft ueber 100 Prozent. Der Grund ist der Skalenwiderspruch, der
      // in yawStep steht - der Lenkbereich gehoert zu einem Modellauto, die Tempi zu einem
      // echten -, und eine Anzeige, die immer am Anschlag steht, sagt nichts.
      //
      // latUse ist die kalibrierte Querausnutzung des Reibkreises, auf 0..1 begrenzt, und sie
      // beziffert "am Limit" wirklich mit 1. Sie ist damit die einzige Groesse hier, die in
      // einen Kreis von -1 bis 1 gehoert.
      //
      // Was NICHT zurueckgenommen ist: das Vorzeichen kommt jetzt aus der Lenkrichtung und
      // die Groesse aus dem Reibkreis, statt aus dem alten Produkt
      // dampedSteering * (Tempo / Hoechsttempo), das mit einer Querbeschleunigung nur die
      // Richtung teilte.
      st.gLat = Math.sign(this.state.dampedSteering) * Math.max(0, Math.min(1, st.latUse));

      // ---- Laengs-G: DAS ERGEBNIS, nicht die Anforderung ------------------------------
      //
      // Hier stand st.gLong = st.longUse, und longUse ist der ANGEFORDERTE Laengsbedarf
      // (demand = -inputs.brake beim Bremsen). Gemeldet wurde: "warum geht das rote
      // simulierte Gyro nach hinten, wenn ich im Stand bremse?" - weil es die Bremse zeigte
      // und nicht die Verzoegerung. Im Stand gibt es keine.
      //
      // longUse bleibt, wo es hingehoert: es traegt die Lastverlagerung und den Reibkreis,
      // und dort ist eine Anforderung mit Nachlauf richtig - die Bremse drueckt die Nase
      // auch dann nach unten, wenn das Auto steht. Eine G-ANZEIGE zeigt dagegen, was
      // gemessen wuerde, und das ist die Aenderung der Geschwindigkeit.
      //
      // Bezugsgroesse ist die volle Bremsverzoegerung, damit eine Vollbremsung etwa -1
      // ergibt. Beschleunigen faellt dadurch schwaecher aus als Bremsen, und das ist richtig:
      // ein Auto bremst haerter als es beschleunigt.
      //
      // Der kurze Nachlauf (0,12 s) glaettet den numerischen Differenzenquotienten. Ohne ihn
      // zappelt der Punkt bei jedem Schaltvorgang und jeder Reifenschwankung.
      const vJetzt = st.speedKmh;
      const dvdt = (st.gLongV === undefined || dt <= 1e-6)
        ? 0 : (vJetzt - st.gLongV) / dt;
      st.gLongV = vJetzt;
      const bezug = Math.max(0.01, cfg.brakeDecelBase + cfg.brakeDecelAero);
      const roh = Math.max(-1.4, Math.min(1.4, dvdt / bezug));
      const aG = 1 - Math.exp(-dt / 0.12);
      st.gLong = st.gLong + (roh - st.gLong) * aG;
      const antsOut = (cfg.ants && !reversing && !inNeutral && !isBraking && cfg.speedLimitFactor >= 0.99)
        ? (st.antsSchub || 0) : 0;
      this.outputs.motorPWM = Math.max(-1, Math.min(1, output + antsOut));
      this.outputs.lights.head = !!inputs.headlights;
      this.outputs.lights.brake = !reversing && isBraking; // reversing must not light it

      return this.outputs;
    }

    // Integrates a full-throttle launch through the SAME helpers update() uses, so the
    // number the slider promises and the behaviour on track cannot drift apart. Optionally
    // returns the trace, which the Doku launch chart draws.
    simulateLaunch(calib, collectTrace) {
      const cfg = this.config;
      const A = (cfg.topSpeedKmh / cfg.accelScaleBasisS) * calib; // accelerationFactor excluded on purpose
      // Integrate at the SAME step the live loop uses. Forward Euler overshoots at coarse
      // steps, so calibrating at a fine 5ms while the car actually runs at 45ms made the
      // real launch a full second quicker than the slider promised.
      const dt = CONTROL_SEND_INTERVAL_MS / 1000, tMax = 30;
      const vTarget = cfg.launchAnchorKmh; // 100 km/h as displayed, see config
      let v = 0, g = 0, t = 0, shiftUntil = -1;
      const trace = collectTrace ? [{ t: 0, v: 0, gear: 0 }] : null;
      while (v < vTarget && t < tMax) {
        if (t < shiftUntil) {
          v -= this.resistAt(v, A, true) * cfg.shiftDragFactor * dt;
        } else {
          v += (this.thrustAt(v, g, 1, A) - this.resistAt(v, A, true)) * dt;
          if (g < cfg.gears.length - 1 && this.rpmRawAt(v, g) >= cfg.upshiftRpm) {
            g++; shiftUntil = t + cfg.shiftMs / 1000;
          }
        }
        if (v < 0) v = 0;
        t += dt;
        if (trace && trace.length < 4000) trace.push({ t, v, gear: g, shifting: t < shiftUntil });
      }
      return { time: t, trace, reached: v >= vTarget };
    }

    // Solves for the accel scale that makes 0 -> 100 DISPLAYED km/h take
    // launchAnchorTimeS.
    // Bisection, because the drag term broke the inverse proportionality the old
    // proportional update assumed. Since every under-power term now scales with the same
    // factor, any target time is reachable and no feasibility floor is needed.
    calibrateAccel() {
      const cfg = this.config;
      let a = 0.01, b = 60;
      for (let i = 0; i < 30; i++) {
        const mid = Math.sqrt(a * b); // geometric: the scale spans orders of magnitude
        if (this.simulateLaunch(mid, false).time > cfg.launchAnchorTimeS) a = mid; else b = mid;
        if (b / a < 1.001) break;
      }
      cfg.accelCalibration = Math.max(0.01, Math.min(60, b));
    }

    // direction -1/+1. Below 1st gear at a standstill this selects reverse, and out of
    // reverse it returns to 1st — that is how manual mode engages R (the user's spec).
    // The chain is R <- N <- 1 <- 2 ... <- 6. Neutral may be selected at ANY speed —
    // declutching and rolling is a normal thing to do — while reverse still requires a
    // standstill, because engaging it while moving would be a gearbox-destroying request.
    // quelle: 'knopf' (Vorgabe) oder 'auto'. Der Unterschied ist nicht kosmetisch.
    //
    // Die Automatik schaltet ihre Gaenge, indem sie diese Funktion selbst aufruft. Ein
    // Automatikblock, der KNOPFbedeutung durchsetzt, wuerde damit auch die Automatik selbst
    // lahmlegen - genau das ist passiert: nach der Rueckwaertsgang-Aenderung hat die
    // Automatik nie wieder hochgeschaltet, weil ihr eigener triggerShift(1) in dem Block auf
    // ein nacktes return lief.
    //
    // Also werden die zwei Bedeutungen getrennt. Vorgabe ist 'knopf', damit alle vorhandenen
    // Aufrufe von aussen - Tastatur, Pad, Ghosts, Programmierschule - unveraendert bleiben.
    // ---- Die drei Wege nach draussen, je Instanz --------------------------------------
    //
    // SECHZEHN AUFRUFSTELLEN IM GETRIEBE, EINE ADRESSE. Die Alternative waere gewesen, an
    // jeder der sechzehn Stellen `this.spieler` mitzugeben - und die siebzehnte, die
    // jemand spaeter einbaut, haette es vergessen. Dieselbe Ueberlegung wie bei
    // RUMBLE_ARTEN weiter unten: die Frage gehoert an DIE eine Stelle.
    meldung(txt) {
      // MIT KENNZEICHNUNG, nicht verschwiegen: das Meldungsband ist EINES, und "1. Gang"
      // ohne Absender ist im Zwei-Spieler-Modus eine Nachricht, die man auf sein eigenes
      // Auto bezieht. Ein eigenes Band fuer Auto 2 waere der naechste Schritt; das Praefix
      // ist der ehrliche Zwischenstand und kostet keine Flaeche.
      showHudToast(this.spieler >= 2 ? 'P' + this.spieler + ': ' + txt : txt);
    }

    ruck(strong, weak, ms, art) { padRumble(strong, weak, ms, art, this.spieler); }

    // Der Schaltton bekommt den Spieler MIT, obwohl 80-sound.js ihn heute noch nicht
    // auswertet: der Motorton von Auto 2 kommt in einem eigenen Schritt, und dann soll
    // nicht noch einmal die Physikklasse angefasst werden muessen.
    schaltTon(dir) { playShiftSound(dir, this.spieler); }

    triggerShift(direction, quelle) {
      const st = this.state, cfg = this.config;
      if (this.spieler === 1 && !quelle && typeof VF !== 'undefined' && VF && VF.aktiv && VF.rallye && typeof vfRallyeManuellGang === 'function') {
        vfRallyeManuellGang(direction, { autoMode: !!cfg.autoShift });
        return;
      }
      if (cfg.gran && cfg.granArt === 'librecorsa' && this.lcEcht && !this.vfLp) {
        if (quelle === 'auto') return;
        if (!cfg.autoShift && st.driveMode === 'forward' && direction < 0 && this.lcEcht.gang > 0
            && typeof vfLpDrehzahl === 'function' && vfLpDrehzahl(this.lcEcht, this.lcEcht.gang - 1) >= 9250) {
          this.lcEcht.wunschT = 0.45;
          return;
        }
      }
      const stopped = Math.abs(st.speedKmh) < cfg.reverseStandstillKmh;
      const vomGetriebe = quelle === 'auto';

      // ---- Automatik: die beiden Schaltknoepfe machen genau eine Sache ----
      //
      // Vorher war der Rueckwaertsgang in der Automatik NICHT erreichbar, und das lag an
      // zwei Dingen, die zusammenwirkten: ein Herunterschalten aus dem 1. Gang landet im
      // Leerlauf und erst ein zweites legt den Rueckwaertsgang - und die Automatikregel
      // "im Leerlauf und Gas gegeben heisst vorwaerts" hat den Leerlauf im naechsten Takt
      // sofort wieder verlassen. Zwei Tastendruecke waren also nie moeglich, weil der
      // Zwischenzustand keinen Takt ueberlebt.
      //
      // In der Automatik gibt es ohnehin keine Gaenge zu waehlen. Also tun die beiden
      // Knoepfe hier das Einzige, was sinnvoll bleibt: Viereck legt den Rueckwaertsgang
      // (langsam genug), Kreis holt ihn heraus. In EINEM Druck, ohne Leerlauf dazwischen.
      if (cfg.autoShift && !vomGetriebe) {
        const langsam = Math.abs(st.speedKmh) < cfg.autoReverseFrac * cfg.topSpeedKmh;
        if (st.driveMode === 'reverse') {
          if (direction > 0) {
            st.driveMode = 'forward'; st.currentGear = 0;
            st.speedKmh = 0; st.neutralRpm = 0;
            st.brakeRevAuto = false; st.brakeRevHold = 0;
            this.meldung('Vorw\u00e4rts'); this.ruck(0.3, 0.2, 90, 'schalt');
            this.schaltTon(1);
          }
          return;
        }
        if (direction < 0) {
          if (langsam) {
            st.driveMode = 'reverse'; st.currentGear = 0;
            st.speedKmh = 0; st.neutralRpm = 0;
            st.brakeRevAuto = false; st.brakeRevHold = 0;
            this.meldung('R\u00fcckw\u00e4rtsgang'); this.ruck(0.3, 0.2, 90, 'schalt');
            this.schaltTon(-1);
          } else {
            // Sagen, WARUM nichts passiert. Ein Knopf, der schweigend nichts tut, sieht
            // kaputt aus - und genau so ist dieser Fehler gemeldet worden.
            this.meldung('ZU SCHNELL F\u00dcR R');
          }
        }
        return;
      }

      if (st.driveMode === 'reverse') {
        if (direction > 0 && stopped) {
          st.driveMode = 'neutral'; st.speedKmh = 0; st.neutralRpm = 0;
          st.brakeRevAuto = false; st.brakeRevHold = 0;
          this.meldung('Leerlauf'); this.ruck(0.3, 0.2, 90, 'schalt');
          this.schaltTon(1);
        }
        return;
      }

      if (st.driveMode === 'neutral') {
        if (direction > 0) {
          st.driveMode = 'forward'; st.currentGear = 0; st.neutralRpm = 0;
          st.brakeRevAuto = false; st.brakeRevHold = 0;
          st.isShifting = true;
          st.shiftLeft = cfg.shiftMs / 1000;
          this.meldung('1. Gang'); this.ruck(0.15, 0.1, 40, 'schalt');
          this.schaltTon(1);
        } else if (stopped) {
          st.driveMode = 'reverse'; st.speedKmh = 0; st.neutralRpm = 0;
          st.brakeRevAuto = false; st.brakeRevHold = 0;
          this.meldung('Rückwärtsgang'); this.ruck(0.3, 0.2, 90, 'schalt');
          this.schaltTon(-1);
        }
        return;
      }

      if (direction < 0 && st.currentGear === 0) {
        st.driveMode = 'neutral'; st.neutralRpm = 0;
      st.brakeRevHold = 0; st.brakeRevAuto = false;
        this.meldung('Leerlauf'); this.ruck(0.2, 0.12, 60, 'schalt');
        this.schaltTon(-1);
        return;
      }

      const maxGears = (cfg.gran && cfg.granArt === 'librecorsa' && this.lcEcht && this.lcEcht.W && this.lcEcht.W.i)
        ? this.lcEcht.W.i.length : cfg.gears.length;
      const next = st.currentGear + direction;
      if (next < 0 || next >= maxGears) return;
      st.isShifting = true;
      // DER LETZTE SCHALTVORGANG GEWINNT. Genau das konnte die alte Fassung nicht: ihr
      // Zeitgeber lief weiter und beendete die naechste Unterbrechung vorzeitig - beim
      // Herunterschalten unter Bremsen die Regel, und beim 412P mit 350 ms deutlich.
      st.shiftLeft = cfg.shiftMs / 1000;
      st.currentGear = next;
      // Short and light: six shifts inside three seconds with a long pattern is a
      // pneumatic drill in the hand.
      this.ruck(0.15, 0.1, 40, 'schalt');
      this.schaltTon(direction);
    }
  }

  // DER STARTWERT GILT NUR, BIS DAS DOKUMENT DA IST. 50-drive.js liest ihn beim Aufbau aus
  // dem Kaestchen; was hier steht, entscheidet also nur ueber die ersten Millisekunden.
  //
  // Er steht trotzdem auf dem Markup-Wert, und seit v0.5.18 stimmt das auch: bis dahin
  // behauptete diese Zeile "an", waehrend das Kaestchen kein checked trug. Gemessen kam
  // rumbleOn = false heraus, padRumble() stieg in seiner ersten Zeile aus, und die in
  // v0.5.15 bestellten Vorgaben je Ausloeser kamen nie zum Tragen. Genau das war
  // "Vibration ging bei 5.15 und 5.16 nicht".
  let rumbleOn = true;

  // ---- Ein Schalter je Ausloeser ---------------------------------------------------
  //
  // Die sechs Arten sind an den siebzehn Aufrufstellen von padRumble abgelesen, nicht
  // erfunden. Sie stehen hier und nicht bei den Kaestchen, weil padRumble sie liest -
  // und die Abfrage gehoert an DIE eine Stelle und nicht an siebzehn.
  //
  // Vorgaben: Schalten, ABS, Crash und Boxenstopp an; neben der Bahn und Meldungen aus.
  // "Neben der Bahn" und "Meldungen" sind die zwei, die nicht auf ein Ereignis am Auto
  // zeigen, sondern auf einen Zustand bzw. eine Nachricht - ein Dauerbrummen im Gelaende
  // ist Geschmackssache, und ein Wetterwechsel ist keine Kraft.
  // v1.1.42: 'rutschen' ist nur noch das Uebersteuern; dazu 'untersteuern' und 'quietschen' (Kachel Vibration).
  const RUMBLE_ARTEN = { schalt: true, abs: true, crash: true,
                         abseits: false, box: true, meldung: false, rutschen: true,
                         untersteuern: true, quietschen: false, kerb: true };   // v1.6.5: Quietschen ab Werk aus

  // ---- Trigger-Vibration, und WELCHER Trigger zu welcher Art gehoert -----------------
  //
  // Die Zuordnung ist die Aussage: das ABS regelt die BREMSE, also brummt der linke
  // Trigger; geschaltet wird mit der rechten Hand, also der rechte. Eine Tabelle und nicht
  // zwei Sonderfaelle an zwei Aufrufstellen - dieselbe Ueberlegung wie bei RUMBLE_ARTEN.
  //
  // Nur diese zwei Arten. Ein Aufprall auf einem Trigger waere ein Stoss am falschen Ort,
  // und ein Dauerbrummen im Gelaende macht die Bremse schwergaengig.
  const TRIGGER_ARTEN = { abs: [0.30, 0], schalt: [0, 0.45] };
  let triggerRumbleOn = true;

  // Der Rueckgabewert sagt, ob die Schalter den Stoss DURCHGELASSEN haben - nicht, ob ein
  // Controller ihn ausgefuehrt hat. Damit ist die Schalterlogik ohne Hardware pruefbar, und
  // genau die ist bei siebzehn Aufrufstellen die Stelle, an der man sich vertut.
  // ---- WER SOLL ES SPUEREN? ----------------------------------------------------------
  //
  // GEMELDET: "Gamepad 2 hat nichts zu tun, vibriert aber mit, wenn Gamepad 1 vibriert."
  //
  // NACHGESEHEN, und der Befund ist eindeutig: ruettle() lief durch navigator.getGamepads()
  // und stiess JEDEN Pad an, der einen Motor hat. Mit einem Spieler war das richtig und
  // ungeprueft zugleich - es gab nur einen Pad, also traf "alle" immer den richtigen.
  //
  // Schlimmer noch: die vier Schaltstoesse stehen INNERHALB der Physikklasse, und seit es
  // physEngine2 gibt, laufen sie fuer beide Autos. Ein Schaltvorgang von Auto 2 ruettelte
  // damit den Pad von Spieler 1 - und umgekehrt. Das ist keine Kosmetik: ein Stoss, der zu
  // einem Vorgang gehoert, den man nicht ausgeloest hat, liest sich als Fehlfunktion.
  //
  // `wer` ist deshalb ab jetzt Teil des Aufrufs, mit 1 als Vorgabe: die dreiundzwanzig
  // vorhandenen Aufrufstellen bleiben unveraendert und meinen weiterhin Spieler 1.
  //
  // UND OHNE ZWEI-SPIELER-MODUS BLEIBT ES, WIE ES WAR - alle Pads. Das ist Absicht und
  // keine Faulheit: wer mit Lenkrad UND Pad am selben Auto sitzt, hat heute Vibration in
  // beiden, und diese Aenderung soll ihm nichts wegnehmen. Erst wenn es wirklich zwei
  // Spieler gibt, gibt es auch zwei Adressen.
  function rumblePad(wer) {
    if (typeof zweiSpieler === 'undefined' || !zweiSpieler) return null;   // alle
    if (typeof padsFuerSpieler !== 'function') return null;
    const sp = padsFuerSpieler();
    return sp['p' + (wer >= 2 ? wer : 1)] || undefined;   // undefined = niemand
  }

  function padRumble(strong, weak, ms, art, wer) {
    if (!rumbleOn) return false;
    // Eine unbekannte Art brummt - das ist Absicht. Wer eine neue Stelle einbaut und das
    // Etikett vergisst, bekommt ein Brummen und merkt es; ein stilles Verschlucken waere
    // ein Feature, das niemand vermisst, bis es fehlt.
    if (art && RUMBLE_ARTEN[art] === false) return false;
    // v1.6.5: Faehrt der Mischer (41-rumble-mix.js, wie LibreCorsa), uebernimmt er das Dauer-Rumble des Fahrers: die
    // Dauer-Arten gehen hier nicht mehr einzeln raus, ein Stoss geht in seine Huellkurve, Einzelereignisse werden
    // beigemischt. Spieler 2/3 (wer > 1) bleiben beim bisherigen Weg.
    if ((wer === undefined || wer === 1) && typeof rumbleMixAktiv === 'function' && rumbleMixAktiv()) {
      if (art === 'kerb' || art === 'untersteuern' || art === 'rutschen' || art === 'abseits' || art === 'quietschen') return true;
      // Einzelereignisse gehen weiter sofort raus UND in die Huellkurve des Mischers (sonst schnitte sein naechster
      // Takt sie ab).
      if (art === 'crash' || art === 'kill' || art === 'ko') rmStoss(Math.max(strong || 0, weak || 0));
      else rmImpuls(strong, weak, ms);
    }
    const ziel = rumblePad(wer);
    ruettle({
      duration: ms, startDelay: 0,
      strongMagnitude: Math.max(0, Math.min(1, strong)),
      weakMagnitude: Math.max(0, Math.min(1, weak)),
    }, ziel);
    // EIN ZWEITER WEG, KEIN ZWEITER AUFRUF. Die achtzehn Aufrufstellen bleiben unberuehrt;
    // ob eine Art auch die Trigger bewegt, steht in TRIGGER_ARTEN und nicht bei ihnen.
    if (triggerRumbleOn && art && TRIGGER_ARTEN[art]) {
      const [li, re] = TRIGGER_ARTEN[art];
      triggerRuettle(li, re, ms, ziel);
    }
    return true;
  }

  // Richtungs-Rumble fuer Unter-/Uebersteuern (50-drive.js): Beim Gripverlust schiebt das Auto
  // zur AUSSENSEITE der Kurve, also vibriert genau die Seite aussen. dir > 0 = Rechtskurve ->
  // linke Seite, dir < 0 = Linkskurve -> rechte Seite. Auf dem Standard-Pad ist der linke Griff
  // der schwere Motor (strongMagnitude), der rechte der leichte (weakMagnitude) - dieselbe
  // Zuordnung wie beim DualSense (80b-dualsense.js). So brummt EIN Motor statt beide, und die
  // Staerke liegt deutlich unter der alten. `art`/'wer' reichen an padRumble durch (Schalter).
  function padRumbleRichtung(dir, mag, ms, art, wer) {
    const links = dir > 0;
    return padRumble(links ? mag : 0, links ? 0 : mag, ms, art, wer);
  }

  // ---- Der Trigger-Effekt, und warum er still bleiben darf ---------------------------
  //
  // 'trigger-rumble' ist eine ANDERE Effektart als 'dual-rumble', und nicht jeder Pad kann
  // sie. Chrome stellt sie vor allem fuer Xbox-Pads bereit; die adaptiven Trigger eines
  // DualSense sind ueber die Gamepad-API ueberhaupt nicht erreichbar.
  //
  // Deshalb wird GEFRAGT und nicht versucht: `vibrationActuator.effects` ist die Liste der
  // Arten, die dieser Pad annimmt (nachgesehen in Chromium 148 - `canPlayEffectType()` gibt
  // es dort nicht, das waere der naechste Griff ins Leere gewesen). Steht die Art nicht
  // darin, passiert nichts.
  //
  // UND AUSDRUECKLICH KEIN RUECKFALL auf 'dual-rumble': das wuerde vortaeuschen, die Trigger
  // haetten reagiert. Der Nutzer soll in den Optionen lesen koennen, dass sein Pad es nicht
  // kann - und nicht ein Brummen in den Griffen dafuer halten.
  // `ziel` ist DREIWERTIG, und das ist die ganze Bauform:
  //   null       -> alle Pads (ein Spieler, wie bisher)
  //   ein Pad    -> genau dieser
  //   undefined  -> keiner (der Spieler hat gerade keinen Pad)
  // Eine leere Liste und "alle" auseinanderhalten zu koennen ist der Grund, warum hier
  // nicht einfach ein Array steht.
  function zielPads(ziel) {
    if (ziel === undefined) return [];
    if (ziel) return [ziel];
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      return Array.from(pads);
    } catch (e) { return []; }
  }

  function triggerRuettle(links, rechts, ms, ziel) {
    let erreicht = 0;
    try {
      for (const p of zielPads(ziel)) {
        const akt = p && p.vibrationActuator;
        if (!akt || typeof akt.playEffect !== 'function') continue;
        if (!Array.isArray(akt.effects) || akt.effects.indexOf('trigger-rumble') < 0) continue;
        erreicht++;
        akt.playEffect('trigger-rumble', {
          duration: ms, startDelay: 0,
          // Die Griffmotoren bleiben hier auf null: der Stoss in den Griffen kommt schon
          // aus ruettle(). Beides doppelt zu senden waere doppelte Staerke.
          strongMagnitude: 0, weakMagnitude: 0,
          leftTrigger: Math.max(0, Math.min(1, links)),
          rightTrigger: Math.max(0, Math.min(1, rechts)),
        }).catch(() => {});
      }
    } catch (e) { /* Pad mitten im Aufruf verschwunden */ }
    return erreicht;
  }

  // ---- Der eigentliche Stoss, und er geht an ALLE Pads mit Ruettler ------------------
  //
  // BIS v0.5.17 BRACH DIE SCHLEIFE beim ersten Pad ab, der einen Ruettler hatte, und der
  // bevorzugte war der mit mapping === 'standard' - dieselbe Regel wie in pollGamepad().
  // Fuer die EINGABE ist das richtig: dort muss man sich fuer eine Quelle entscheiden.
  // Fuers Ruetteln ist es eine Wette. Windows meldet denselben DualSense ueber Bluetooth
  // zweimal, und welcher der beiden Zwillinge den Motor wirklich bedient, steht nirgends.
  // Traf die Wette daneben, passierte gar nichts, und zwar still.
  //
  // Also alle. Zwei Aufrufe auf dasselbe Geraet sind harmlos - der zweite ueberschreibt den
  // ersten -, ein stiller Fehlgriff ist es nicht.
  // v1.5: in der App direkt an den Android-Vibrator der Gamepads (OmegaPadNativ.ruetteln), wenn die APK ihn kennt und
  // ein Gamepad mit Motor da ist. Grund: die Gamepad-API der WebView kennt den Motor nur, wenn der Controller schon beim
  // Start der App verbunden war (GEMELDET). Nur fuer "alle Pads" (ein Spieler); mit mehreren Spielern bleibt die
  // Zuordnung je Pad bei der Gamepad-API.
  let nativRuettlerStand = { zeit: 0, n: 0 };
  function nativRuettler() {
    const o = window.OmegaPad;
    if (!o || typeof o.ruetteln !== 'function' || typeof o.ruettlerDa !== 'function') return false;
    const jetzt = Date.now();
    if (jetzt - nativRuettlerStand.zeit > 2000) {
      nativRuettlerStand.zeit = jetzt;
      try { nativRuettlerStand.n = +o.ruettlerDa() || 0; } catch (e) { nativRuettlerStand.n = 0; }
    }
    return nativRuettlerStand.n > 0;
  }
  function ruettle(effekt, ziel) {
    if (ziel === null && nativRuettler()) {
      try {
        if (window.OmegaPad.ruetteln(+effekt.strongMagnitude || 0, +effekt.weakMagnitude || 0, Math.round(+effekt.duration || 0))) return 1;
      } catch (e) { /* dann die Gamepad-API */ }
    }
    let erreicht = 0;
    try {
      for (const p of zielPads(ziel)) {
        if (!p || !p.vibrationActuator) continue;
        if (typeof p.vibrationActuator.playEffect !== 'function') continue;
        erreicht++;
        p.vibrationActuator.playEffect('dual-rumble', effekt)
          .catch(() => {}); // manche Browser lehnen ab, solange der Pad beschaeftigt ist
      }
    } catch (e) { /* Pad mitten im Aufruf verschwunden - dann eben nicht */ }
    return erreicht;
  }

  // ---- Was ist ueberhaupt da? --------------------------------------------------------
  //
  // Die Antwort auf "Vibration geht nicht" ist eine MESSUNG und keine Vermutung. Diese
  // Funktion loest einen Stoss aus und gibt zurueck, was sie dabei vorgefunden hat; der
  // Knopf in den Optionen schreibt es hin. Dieselbe Bauform wie bluetoothLageGenau() in
  // der Garage, und aus demselben Grund: der Nutzer soll nicht raten muessen, an welchem
  // Ende er suchen soll.
  function vibrationLage() {
    const roh = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    const pads = roh.filter(p => p);
    const zeilen = pads.map((p) => {
      const akt = p.vibrationActuator;
      const arten = akt && Array.isArray(akt.effects) ? akt.effects.slice()
                  : (akt && akt.type ? [akt.type] : []);
      return {
        name: String(p.id || '').slice(0, 40),
        mapping: p.mapping || '(keine Zuordnung)',
        ruettler: !!(akt && typeof akt.playEffect === 'function'),
        arten,
      };
    });
    return { hauptschalter: rumbleOn, pads: zeilen };
  }
