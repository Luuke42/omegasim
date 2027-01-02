  // =========================================================================
  // Das Protokoll: was hinausgeht
  // =========================================================================
  // Das 20-Byte-Kommandopaket, die CRC-8 darueber, und die Bedeutung der Bytes, soweit
  // sie gemessen ist. Der teuerste Fund dieses Projekts steht hier: Byte 14 Bit 7
  // schaltet den Streckensensor AB, und diese App hat es zwoelf Aufzeichnungen lang
  // gesendet. Wer hier etwas aendert, aendert, was das Auto tut.
  //
  // Nach aussen braucht dieser Teil fast nichts - er ist der am leichtesten
  // herausloesbare der ganzen Datei.

  // ---- Byte 14: the light field ----
  // Decoded from an HCI snoop log (2026-08-19) in which the user switched the headlights
  // off, then on, then pressed the brake. The three states captured were 0x80, 0x82 and
  // 0x83, and crc8() below reproduces all three recorded checksums exactly (0xA4, 0x33,
  // 0xE0), which is what confirms the reading.
  const LIGHT_HEAD  = 0x02;  // bit 1 = headlights
  const LIGHT_BRAKE = 0x01;  // bit 0 = brake light

  // ---- Byte 14 Bit 7 und Bit 5: der Streckensensor ----
  // Hier stand eine Fassung lang LIGHT_BASE = 0x80, mit der Begruendung "bit 7 was set in
  // every captured packet". Das war der Fehler, der ein Dutzend Sitzungen lang jede
  // Streckenlesung verhindert hat: Bit 7 schaltet den Sensor unter dem Auto AB.
  //
  // Gemessen innerhalb EINER Aufzeichnung (btsnoop_hci_202608211949_old), nur Meldungen
  // gezaehlt, deren zuletzt gesendetes Gas mindestens 12 Stufen von der Neutralstellung
  // 0xdf abwich - das Auto fuhr also in jeder Zeile:
  //
  //     Byte 14        Meldungen   Lesungen        Kachelschritte
  //     Bit 7 gesetzt        551      0   (0 %)       0   (0 %)
  //     Bit 7 aus, Bit 5 aus 178    163  (92 %)      12   (7 %)
  //     Bit 7 aus, Bit 5 an 1194   1103  (92 %)    1033  (87 %)
  //
  // Gleiche Bahn, gleiches Auto, dieselbe Minute. Damit kann weder "das Auto stand" noch
  // "andere Bahn, anderer Tag" das Ergebnis erklaeren - genau die beiden Erklaerungen, an
  // denen die Lichthypothese vorher gescheitert ist.
  //
  // Deutung, und sie passt auf die beiden Modi der Original-App:
  //     Bit 5 (0x20) = "Auf der Bahn"  - Sensor an, und das Auto haelt sich selbst auf der
  //                                      Bahn (87 % Kachelschritte gegen 7 %)
  //     Bit 7 (0x80) = "Ohne Bahn"     - Sensor aus, Byte 12 bleibt dauerhaft 0xff
  // Bit 6 (0x40) kommt in beiden Zustaenden vor und gehoert zu etwas anderem; es bleibt 0.
  // Byte 14 waehlt die LESEART, es schaltet den Sensor nicht ab. Gemessen am 26.08. mit
  // der Original-App: ein gedrucktes Muster wird nur mit Bit 7 erkannt, mit Bit 5 nicht.
  //
  // Die alten Namen ON und OFF standen fuer eine Deutung, die zu weit ging. Beide Messungen,
  // auf die sie sich stuetzte, waren auf der ECHTEN BAHN gemacht: mit Bit 5 kamen 87 %
  // Kachelwechsel, mit Bit 7 null Lesungen in 551 Fahrmeldungen. Daraus wurde "Sensor aus" -
  // ein Schluss ueber die Fahrbahn hinaus, den die Daten nicht tragen.
  //
  // Richtig sind zwei Lesearten fuer zwei Untergruende:
  //   Bit 5  liest die Kodierung der Kunststoffschiene. Ein Blatt Papier darauf ist keine
  //          Schiene, also kommt 0x00 - genau der Befund "nur 0x00 ueber dem Ausdruck".
  //   Bit 7  liest gedruckte Muster. Auf der Schiene gibt es keine, also kommt nichts -
  //          genau die 551er-Messung.
  //
  // Die Namen sagen jetzt, was gemeint ist. Die Werte bleiben, sie sind gemessen.
  const TRACK_BIT_RAIL  = 0x20;   // Schiene lesen, und das Auto haelt sich selbst darauf
  const TRACK_BIT_PRINT = 0x80;   // gedruckte Muster lesen
  // Die alten Namen bleiben als Verweis stehen: sie stehen an vielen Stellen im Code und in
  // der Doku, und ein stiller Umbenennungsdurchlauf wuerde die Herkunft verwischen.
  const TRACK_BIT_ON  = TRACK_BIT_RAIL;
  const TRACK_BIT_OFF = TRACK_BIT_PRINT;
  // Standard: auf der Bahn. Alles, was diese App interessant macht - Rundenzeiten,
  // Streckenscan, Ghosts mit Vorausblick - haengt daran.
  let trackMode = 'on';
  function trackModeBit() { return trackMode === 'on' ? TRACK_BIT_ON : TRACK_BIT_OFF; }
  let lightBits = TRACK_BIT_ON;

  // ---- Packet-variant probe ----
  // Seven recorded sessions produced not a single track code, while a snoop of the original
  // app is full of them. The write packet at the exact moment the original app got its first
  // code is byte-for-byte the form we send, so nothing in the steady state explains it. What
  // the original app DID send and we never do:
  //   byte 10 = 0x20 (we always send 0x60)
  //   byte 14 with bit 7 clear and upper bits set: 0x02, 0x22, 0x42, 0x62
  //   bytes 16-18 = 01 04 04
  //   byte 9 independent of byte 7 (we duplicate byte 7 into it)
  // Any of those could be a mode the car has to be put into. This probe sends one variant at
  // a time and watches whether byte 12 ever leaves 0xff, which turns the question into a
  // two-minute experiment instead of another snoop capture.
  // Declared HERE because buildCommandPacket() below reads it.
  let probeOverride = null;   // e.g. { 10: 0x20 } — byte index -> value
  let probeStats = { since: 0, sent: 0, codes: 0, lastCode: null, label: '' };

  // Unregelmaessiges Flackern einer defekten Lampe, DETERMINISTISCH aus der Uhrzeit
  // gerechnet und ausdruecklich nicht aus Math.random(): ein Zufallswert je Paket haengt an
  // der Senderate, und bei 45 ms Takt ergaebe das ein gleichmaessiges Grau statt eines
  // Flackerns. Ueber Zeitabschnitte gehasht bleibt die Folge dagegen bei jeder Rate gleich.
  //
  // 70 ms je Abschnitt und eine Trefferquote von 14 % - also lange dunkle Strecken mit
  // vereinzelten kurzen Zuckungen. Ein Rechteck mit fester Periode waere ein Blinker, und
  // ein Blinker heisst am Auto etwas anderes.
  function lampFlicker(seed) {
    const bucket = Math.floor(Date.now() / 70) + seed * 977;
    return (((bucket * 2654435761) >>> 0) / 4294967296) > 0.86;
  }

  // `schadenLicht` ist der Lampenschaden DIESES Autos. Ohne Angabe gilt der globale - also
  // der von Auto 1, und damit bleibt jeder vorhandene Aufruf Wort fuer Wort derselbe.
  function buildCommandPacket(steerFloat, throttleFloat, lightOverride, byteOverride,
                              schadenLicht) {
    // Full mechanical lock. The old "Maximaler Lenkausschlag" option scaled this down to
    // 85 of 127 steps by default, i.e. the car was never asked for more than two thirds
    // of the steering it has.
    const steerDelta = Math.max(-127, Math.min(127, Math.round(steerFloat * 127)));
    const throttleDelta = Math.max(MIN_THROTTLE_DELTA, Math.min(127, Math.round(throttleFloat * 127)));
    const steerByte = steerDelta & 0xff;
    const throttleByte = (0xdf + throttleDelta) & 0xff;
    let lb = (lightOverride === undefined ? lightBits : lightOverride) & 0xff;
    // Broken lamps are masked here, at the one place every packet passes through, rather
    // than wherever lightBits happens to be assembled. A light that is out has to be out in
    // every packet, including the ones sent by the ghost driver and the probe.
    //
    // Kein hartes Aus mehr, sondern ein Wackelkontakt: ueberwiegend dunkel mit kurzen
    // Zuckungen. Die Maskierung bleibt an dieser Stelle, und dadurch gilt weiterhin, was
    // eine UND-Verknuepfung ohnehin leistet - ist das Licht gar nicht eingeschaltet, aendert
    // das Flackern nichts, weil das Bit dann so oder so nicht gesetzt ist.
    //
    // ---- UND SIE FRAGT SEIT v0.6.47 DAS AUTO --------------------------------------
    //
    // Hier stand `lightDamage`, die globale Groesse - und die gehoert dem Fahrerauto. Folge,
    // und sie ist ein echter Fehler unabhaengig vom Zwei-Spieler-Modus: sobald das
    // Fahrerauto ueber 50 Prozent Schaden hatte, flackerten die Scheinwerfer ALLER Ghosts
    // mit. Aufgefallen ist es erst, als Auto 2 seinen eigenen Schaden bekam.
    //
    // Die Maske bleibt an dieser Stelle, das Argument darueber ist richtig. Sie fragt nur
    // nicht mehr eine globale Groesse, sondern das Auto - siehe lichtSchadenVon() in
    // 70-race.js und den Aufruf in writeToCar().
    const ls = schadenLicht || lightDamage;
    if (ls.front && !lampFlicker(0)) lb &= ~LIGHT_HEAD & 0xff;
    if (ls.rear && !lampFlicker(1)) lb &= ~LIGHT_BRAKE & 0xff;
    // Byte 8: 0x80 = Standard-Firmware-Begrenzung (geschwindigkeitsabhaengiger Lenkwinkeldeckel).
    // Entdeckung von antsinmypants (v2.1.73 / Korrektur v2.1.75):
    // - Byte 8 = 0xFF hebt die geschwindigkeitsabhaengige Lenkwinkelbegrenzung der Fahrzeugfirmware
    //   auf (echtes mechanisches Uebersteuern im Modus 'Ants (WIP)').
    // - Interner Gyro der Fahrzeugfirmware: immer aktiv, sobald der Motor laeuft (nicht per Byte 10
    //   abgeschaltet); Empfindlichkeit variiert leicht mit der Geschwindigkeit, Vorzeichen dreht sich
    //   mit der Fahrtrichtung um (sonst waere Rueckwaertsfahren instabil). Eine schnelle Gyro-Regelung
    //   muss daher direkt auf dem Fahrzeug laufen (ueber die BLE-Funkstrecke eignet sich eher das
    //   simulierte traegere Verhalten von 1:1-Autos).
    // - Das Gyro selbst ist in den untersuchten BLE-Notify-Paketen nicht sichtbar (Notify Bytes 2-4
    //   liefern 3-Achsen-Beschleunigungsdaten in 0,01-g-Schritten: 0x64 = +1 g, 0x9C = -1 g).
    const body = [0xaf, 0x00, 0x00, 0x00, 0x00, 0x00, throttleByte, steerByte, 0x80, steerByte, 0x60, 0x00, 0x01, 0x00, lb, 0x04, 0x00, 0x00, 0x00];
    // The probe rewrites individual bytes BEFORE the checksum, so every variant still
    // carries a valid CRC — otherwise the car would simply drop the packet and the
    // experiment would look like a negative result.
    if (probeOverride) {
      for (const k in probeOverride) body[k | 0] = probeOverride[k] & 0xff;
      probeStats.sent++;
    }
    // Per-car mode bytes (a ghost in guard-rail mode). Same rule: before the checksum.
    if (byteOverride) for (const k in byteOverride) body[k | 0] = byteOverride[k] & 0xff;
    if (rennPauseAktiv()) {
      body[6] = 0xdf; body[7] = 0; body[9] = 0; body[14] |= LIGHT_BRAKE;
    }
    body.push(crc8(body));
    return new Uint8Array(body);
  }

  // SINGLE WRITER. Every BLE control write in the app funnels through here, and only
  // one write may be in flight at a time. Previously five independent sources wrote
  // concurrently (gamepad rAF at ~60Hz unthrottled, keyboard interval, pointer events,
  // tilt events, physics loop) with no coordination — overlapping writes produced
  // "GATT operation already in progress", were silently dropped, and the resulting
  // command gaps made the car stutter and rattle. Input handlers now only update state;
  // controlHeartbeat() below is what actually transmits, at the car's expected cadence.
  let writeInFlight = false;

  // ---- EIN Schreibvorgang, aber der NEUESTE Wert --------------------------------------
  //
  // Hier stand an zwei Stellen "if (writeInFlight) return;", und das ist der teuerste Satz
  // im ganzen Steuerweg gewesen. GEMESSEN an einem Ziel, dessen Schreibvorgang eine
  // einstellbare Zeit braucht (OMEGA_TEST.sendeUnterLast, 2,5 s je Zeile):
  //
  //       Schreibdauer     Pakete/s     Abstand
  //             5 ms         22,4        47 ms
  //            30 ms         22,4        48 ms
  //            46 ms         11,2        95 ms
  //           100 ms          7,6       142 ms
  //
  // EINE Millisekunde ueber dem Takt halbiert die Befehlsrate. Das ist keine sanfte
  // Verschlechterung, sondern eine Stufe: bei 45 ms kommt jeder Daumenbefehl durch, bei
  // 46 ms wartet jeder zweite einen ganzen Takt laenger. Genau so faellt eine gemeldete
  // "leichte Eingabeverzoegerung" an, sobald ein zweites und drittes Auto denselben
  // Funkadapter benutzen - die Rechnung hat damit nichts zu tun, die kostet 0,3 ms von 45.
  //
  // Statt zu verwerfen wird das neueste Paket GEMERKT und abgesetzt, sobald der Funk frei
  // ist. TIEFE EINS, und das ist der Punkt: ein zweites wartendes Paket ueberschreibt das
  // erste und wird nicht angehaengt. Eine Warteschlange wuerde alte Daumenstellungen
  // nachliefern, und ein verspaeteter Lenkbefehl ist schlimmer als gar keiner.
  //
  // DIE SENDERATE BLEIBT DAMIT BEGRENZT, und zwar von selbst: es geht nie ein zweiter
  // Schreibvorgang los, bevor der erste fertig ist. Mehr als 1/Schreibdauer kann also nicht
  // hinaus, und mehr als ein Paket je Takt entsteht ohnehin nicht. Was wegfaellt, ist nur
  // das Aufrunden auf ganze Takte - die Leerzeit zwischen "Funk wieder frei" und "naechster
  // Takt", und genau die war die Verzoegerung.
  //
  // GEMERKT WIRD DAS FERTIGE PAKET. Alles, was am Bauen haengt - Verbrauch, Motorton,
  // Aufnahme - ist beim Bauen schon gelaufen und darf nicht ein zweites Mal laufen.
  // ---- EIN SCHLOSS JE MERKMAL, MIT WACHHUND (v0.8.41) ----------------------------------
  //
  // GEMELDET: "Multiplayer erstellen und beitreten klappt, aber danach reagiert das Auto nicht
  // und faehrt nicht mehr" und "auf meinem schwaecheren Handy ist die Verzoegerung sehr gross"
  // (nur in der App). Das Bluetooth-Plugin der App haelt je Merkmal EINE offene Antwort
  // (Device.kt: callbackMap["write|svc|char"]). Ueberlappen zwei Schreibvorgaenge ans selbe
  // Merkmal, wird die erste Antwort ueberschrieben, ihr Promise endet nie - und die alte,
  // globale Sperre blieb fuer immer gesetzt: kein Paket mehr ans Auto.
  //
  // Jetzt: ein Zustand JE MERKMAL (alle Wege ans Fahrerauto gehen hindurch, auch Blinken und
  // Stopp aus writeToCar), und ein Wachhund - ist ein Schreibvorgang nach FUNK_HAENGT_MS nicht
  // zurueck, gilt er als verloren, und der naechste geht los. `gen` sorgt dafuer, dass ein
  // spaet doch noch ankommendes Ende den neuen Zustand nicht freigibt. Das Wartende ueberlebt
  // jetzt einen Fehler (vorher wurde es verworfen). writeInFlight bleibt als Spiegel fuer die
  // Pruefbank.
  const FUNK_HAENGT_MS = 300;
  const funkLage = new WeakMap();
  // Rundlauf je Schreibvorgang, fuer die Anzeige unter Optionen > System.
  const funkMess = { werte: [], haenger: 0 };
  function funkZustand(ziel) {
    let z = funkLage.get(ziel);
    if (!z) { z = { unterwegs: false, seit: 0, gen: 0, wartendes: null }; funkLage.set(ziel, z); }
    return z;
  }
  function funkMessen(ms) {
    funkMess.werte.push(ms);
    if (funkMess.werte.length > 200) funkMess.werte.shift();
  }
  function funkStatistik() {
    const w = funkMess.werte.slice().sort((a, b) => a - b);
    if (!w.length) return null;
    const mittel = w.reduce((a, b) => a + b, 0) / w.length;
    return { n: w.length, mittel, p95: w[Math.min(w.length - 1, Math.floor(w.length * 0.95))], haenger: funkMess.haenger };
  }
  async function funkSchreiben(ziel, payload, notiz) {
    payload = rennPausePaket(payload);
    // v1.1.3: getrennt, Neuverbinden laeuft (reconnectCar) - nichts senden.
    if (ziel && ziel.verbindungWeg) return;
    const z = funkZustand(ziel);
    const jetzt = performance.now();
    if (z.unterwegs && jetzt - z.seit < FUNK_HAENGT_MS) { z.wartendes = { payload, notiz }; return; }
    if (z.unterwegs) {
      funkMess.haenger++;
      log('Funk: Schreiben hing ' + Math.round(jetzt - z.seit) + ' ms, freigegeben.', 'warn');
    }
    const gen = ++z.gen;
    z.unterwegs = true;
    writeInFlight = true;
    let auf = { payload, notiz };
    while (auf) {
      // Auch ein vor der Pause wartendes Gas-Paket muss neutral werden.
      auf.payload = rennPausePaket(auf.payload);
      z.seit = performance.now();
      try {
        if (ziel.properties.writeWithoutResponse) await ziel.writeValueWithoutResponse(auf.payload);
        else await ziel.writeValueWithResponse(auf.payload);
        funkMessen(performance.now() - z.seit);
        if (auf.notiz) log(`WRITE ${auf.notiz}: ${bufToHex(auf.payload)}`, 'write');
      } catch (err) {
        log('Steuer-Schreibfehler: ' + err.message, 'err');
      }
      if (gen !== z.gen) return;          // der Wachhund hat inzwischen neu begonnen
      auf = z.wartendes;
      z.wartendes = null;
    }
    z.unterwegs = false;
    writeInFlight = false;
  }

  // v2.1.73 (antsinmypants): Byte 8 = 0xFF im Modus 'Ants (WIP)' (nicht unter Autopilot).
  function antsModeBytes(baseBytes, motor, apFaehrt) {
    if (apFaehrt || !(motor && motor.config && motor.config.ants)) return baseBytes;
    return baseBytes ? Object.assign({}, baseBytes, { 8: 0xff }) : { 8: 0xff };
  }

  let keinZielLetzte = 0;   // Rate-Limit fuer die "(kein Ziel)"-Meldung, s.u.
  async function sendControlValue(overrideSteer, overrideThrottle) {
    const steer = overrideSteer !== undefined ? overrideSteer : steerX;
    let throttle = overrideThrottle !== undefined ? overrideThrottle : throttleY;
    if (recording) {
      macro.push({ t: rennZeitJetzt() - recordStartTime, steer, throttle });
    }
    // "Geschwindigkeit" setting — a simple top-speed cap applied at this single choke
    // point so every input source respects it consistently. Defaults to 1 (no effect).
    //
    // NUR nach vorn. throttle ist vorzeichenbehaftet (bis MIN_THROTTLE_DELTA = -64), und
    // der Faktor drosselte deshalb auch die BREMSE und den Rueckwaertsgang: bei 20 %
    // Hoechstgeschwindigkeit bremste das Auto mit einem Fuenftel. Das ist nicht, was ein
    // Regler namens "Geschwindigkeit" verspricht, und es fuehlte sich an, als stimme mit
    // ihm etwas nicht - was es auch tat, nur nicht in der Richtung.
    // v1.0.25 GEMELDET: "Spieler-1-Auto faehrt bei gelber Flagge schneller als die NPCs,
    // sollte aber genauso schnell fahren." Jedes Fahrgefuehl setzt diesen Faktor (1,1 bis
    // 1,8), und er lag auch auf dem Gas, das der Autopilot gerechnet hat - die NPCs bekommen
    // ihn nicht. Faehrt der Autopilot (Gelb, Einfuehrungsrunde, Aufstellung, Scan), geht das
    // Gas also ungestreckt hinaus, wie bei einem NPC.
    const apFaehrt = overrideThrottle !== undefined && typeof autopilotGreiftFuer === 'function'
      && autopilotGreiftFuer(1);
    if (throttle > 0 && !apFaehrt) throttle *= topSpeedScale;
    // v1.0.28: unter Autopilot auch ohne Akku-Ausgleich - den haben die NPCs nicht, und er nimmt
    // bei vollem Akku Gas weg (GEMELDET: "bei gelber Flagge ist mein Auto langsamer als der NPC").
    if (!apFaehrt) throttle *= batteryCompensationScale();
    // v2.1.54: Carrera Hybrid Boxengasse (Mitlenken/Selbstfahren + Pit-Limiter):
    // Reales BLE-Gasbyte NACH topSpeedScale (bis 1,8 in Sport!) und batteryCompensationScale() hart unter 100 km/h
    // deckeln (<= 0,31 = ~84 km/h; auf 0x0F sofort 0), sonst faehrt das Auto an der 1. Pit-Schiene vorbei!
    if (throttle > 0 && !apFaehrt && typeof pitBoxEinfahrtThrottleDeckel === 'function') {
      const einDeckel = pitBoxEinfahrtThrottleDeckel();
      if (einDeckel < 1) throttle = Math.min(throttle, einDeckel);
    }
    // v2.0.43: Nach Ausfahrt aus der Carrera Hybrid Boxengasse (Mitlenken-Modus) den Firmware-Schub sanft deckeln.
    if (throttle > 0 && !apFaehrt && typeof pitBoxExitThrottleDeckel === 'function') {
      const bxDeckel = pitBoxExitThrottleDeckel();
      if (bxDeckel < 1) throttle = Math.min(throttle, bxDeckel);
    }
    // NUR den Verbrauch zaehlen. Die Drosselung sitzt in physicsStep(), also vor der
    // Physik - sonst zeigt der Tacho die Simulation und das Auto bekommt weniger.
    fuelTankTick(throttle);
    updateEngineSound(throttle);
    // ---- MIT VORAUSBLICK, seit v0.5.54 -------------------------------------------
    //
    // Hier standen zwei Argumente, und damit ging das Paket des Fahrerautos OHNE die Bytes
    // 16-18 hinaus - ohne den Drei-Kachel-Vorausblick, den jeder Ghost bekommt. Im
    // Leitplanken-Modus braucht das Auto ihn, um zu wissen, was kommt; ohne ihn faehrt es
    // geradeaus. Genau das war die Meldung "gelbe Flagge klappt noch nicht, mein Auto
    // faehrt nur geradeaus".
    //
    // Gesetzt wird playerCar.modeBytes von spielerOrtTick() in 90-ghosts.js, im selben
    // Takt wie dieses Paket. Ist keine Strecke eingescannt oder der Leitplanken-Modus aus,
    // ist es null - und dann ist das Paket wieder genau das von vorher.
    //
    // lightOverride bleibt undefined, damit buildCommandPacket() wie bisher das modulweite
    // lightBits nimmt. Ein durchgereichtes null waere hier NICHT dasselbe: die Funktion
    // prueft auf undefined.
    const modeBytes = (typeof playerCar !== 'undefined' && playerCar)
      ? playerCar.modeBytes : null;
    // v2.1.73 (antsinmypants): Im Modus 'Ants (WIP)' Byte 8 auf 0xFF setzen (hebt das
    // geschwindigkeitsabhaengige Lenkwinkel-Limit der Fahrzeugfirmware auf), ohne playerCar.modeBytes zu mutieren.
    const sendBytes = antsModeBytes(modeBytes, typeof physEngine !== 'undefined' ? physEngine : null, apFaehrt);
    // ---- DIE QUERLAGE DES FAHRERAUTOS, fuer die Ghosts -----------------------------
    //
    // BESTELLT: "Ghosts sollen auch dem Fahrerauto ausweichen, wenn es langsamer faehrt."
    //
    // Ein Ghost, der zum Ueberholen ansetzt, waehlt seine Seite aus g.querSoll des
    // VORAUSFAHRENDEN - dessen angeforderter Querlage (90-ghosts.js, ghostSpice). Das
    // Fahrerauto hatte keine: sein Ortungssatz aus spielerOrt() fuehrt nur den Ort, und
    // querSoll entsteht sonst in der Ghost-Fahrschleife, die fuer ihn nie laeuft.
    //
    // Folge: qAnder fiel auf 0 zurueck, und der Angreifer ging IMMER nach links vorbei -
    // auch wenn der Fahrer genau dort war. Die Seitenwahl war also nicht falsch berechnet,
    // sie war gar nicht informiert.
    //
    // Hier steht dieselbe Groesse wie bei einem Ghost, und zwar aus demselben Grund: keine
    // MESSUNG - das Auto meldet seine Querlage nicht -, sondern das, was die App ihm
    // geschickt hat. Beim Ghost ist das der Lenkbefehl aus seiner Fahrschleife, hier der
    // Lenkbefehl des Fahrers. Dieselbe Glaettung (0,25) und dieselbe Klemme (-1..1),
    // damit die beiden Zahlen vergleichbar sind und nicht nur gleich heissen.
    if (typeof playerCar !== 'undefined' && playerCar && playerCar.ghost) {
      const pg = playerCar.ghost;
      // v2.1.69: Wenn OmegaSim Open Firmware echte optische Querlage meldet (< 350 ms frisch),
      // diese direkte Messung uebernehmen statt der blinden Lenkbefehl-Schaetzung.
      const hatMessQuer = typeof playerCar.querIst === 'number' && playerCar.querIstAt
        && (rennZeitJetzt() - playerCar.querIstAt) < 350;
      if (hatMessQuer) {
        pg.querIst = playerCar.querIst;
        pg.querSoll = playerCar.querIst;
      } else if (playerCar.tileCode !== 0x00) {
        const roh = Math.max(-1, Math.min(1, steer));
        pg.querSoll = (pg.querSoll || 0) + (roh - (pg.querSoll || 0)) * 0.25;
      }
    }
    const payload = buildCommandPacket(steer, throttle, undefined, sendBytes);
    recWrite(payload);
    // A car given the "Steuern" role in the garage becomes the write target. Falls back to
    // the BLE explorer's selection so the developer workflow keeps working untouched.
    if (typeof playerCar !== 'undefined' && playerCar && playerCar.rx) {
      await funkSchreiben(playerCar.rx, payload, null);
      return;
    }
    const uuid = controlSelect.value;
    if (!uuid) {
      // Nur melden, wenn wirklich Eingaben anliegen (Lenken/Gas), und hoechstens alle 1,5 s.
      // Vorher spammte diese Zeile bei jedem Takt - im virtuellen Fahren ohne Schreibziel
      // waren das tausende "steer=0.00 throttle=0.00"-Zeilen pro Fahrt, die die Diagnose-Zeilen
      // (Virtuell-Diagnose, Herzschlag-Ausreisser) im Log verschluckten.
      const nichtIdle = Math.abs(steer) > 0.005 || Math.abs(throttle) > 0.005;
      const jetzt = performance.now();
      if (nichtIdle && jetzt - keinZielLetzte > 1500) {
        keinZielLetzte = jetzt;
        log(`(kein Ziel) steer=${steer.toFixed(2)} throttle=${throttle.toFixed(2)} bytes=${bufToHex(payload)}`, 'info');
      }
      return;
    }
    const entry = charByUuid.get(uuid);
    if (!entry) return;
    // Die Notiz reist MIT dem Paket, nicht mit dem Aufruf: ein gemerktes Paket wird spaeter
    // geschrieben, und dann muss im Protokoll stehen, was wirklich hinausging.
    await funkSchreiben(entry.char, payload, uuid);
  }

  // Physics mode is on by default now; the loop writes its shaped output into these
  // vars and the heartbeat transmits them, instead of the loop writing to BLE itself.
  let physicsEnabled = true;
  // Der Drift-Modus faehrt wie "Aus" (physicsEnabled false), unterscheidet sich davon aber
  // im Sendeweg: dort kommt das Gegensteuern dazu. Zwei getrennte Groessen und kein
  // dreiwertiger Zustand, damit die neun bestehenden Verzweigungen auf physicsEnabled
  // unveraendert bleiben.
  let driftModus = false;
  // ---- RC-MODUS (v0.10.5) -------------------------------------------------------------
  // BESTELLT: "Drift-Modus weg, Roh-Input-Modus aendern: wenn ich vom Gas gehe, dann nicht
  // direkt auf 0, sondern nur sehr schnell (in 2 s), und beim Bremse-Druecken sofort. Wenn
  // das Auto steht und ich nochmal Bremse druecke, dann Rueckwaertsgang. Nenn den Modus RC."
  // Das Auto meldet sein Tempo nicht; "steht" heisst deshalb: der Befehl ist seit RC_STEHT_MS
  // null. Die Bremse ist im Rohmodus der negative Befehl (Motor gegen die Fahrtrichtung) -
  // beim ersten Druck nur RC_BREMS_MS lang, danach null, damit das Auto nicht von selbst
  // rueckwaerts losfaehrt.
  // v1.1.3 BESTELLT: "RC-Modus: linker Trigger soll auf 0 runterbremsen. Wenn Geschwindigkeit = 0
  // und ich nochmal druecke, dann rueckwaerts fahren. Lenkwinkel nie begrenzen." Vorher bremste der
  // erste Druck fest RC_BREMS_MS (600 ms) lang - aus voller Fahrt zu kurz, aus langsamer Fahrt zu
  // lang. Jetzt fuehrt rcGas eine GESCHAETZTE Geschwindigkeit mit (das Auto meldet keine): sie folgt
  // dem Gasbefehl (RC_V_AUF_S beim Beschleunigen, RC_V_AB_S beim Ausrollen) und faellt beim
  // Bremsen um Bremstiefe * dt / RC_BREMS_VOLL_MS. Gebremst (Gegenstrom) wird, bis sie null ist,
  // dann Leerlauf. Erst ein NEUER Druck im Stand faehrt rueckwaerts.
  const RC_AUSLAUF_MS = 2000, RC_STEHT_MS = 150, RC_BREMS_VOLL_MS = 700, RC_V_AUF_S = 0.5, RC_V_AB_S = 0.8;
  function rcLageNeu() { return { wert: 0, at: 0, bremseVorher: false, bremsen: false, rueck: false, nullSeit: 0, v: 0 }; }
  const rcLage = rcLageNeu();
  // lage: Zustand je Auto (Vorgabe Auto 1; die Zusatzspieler haben je einen eigenen, z.rcLage).
  function rcGas(y, jetztTest, lageArg) {
    const lage = lageArg || rcLage;
    const jetzt = jetztTest === undefined ? performance.now() : jetztTest;
    const dt = lage.at ? Math.min(200, Math.max(0, jetzt - lage.at)) : 45;
    lage.at = jetzt;
    const gas = Math.max(0, y || 0), bremse = Math.max(0, -(y || 0));
    const gedrueckt = bremse > 0.05;
    const flanke = gedrueckt && !lage.bremseVorher;
    lage.bremseVorher = gedrueckt;
    if (gas > 0.02) {
      lage.rueck = false; lage.bremsen = false;
      lage.wert = gas >= lage.wert ? gas : Math.max(gas, lage.wert - dt / RC_AUSLAUF_MS);
    } else if (gedrueckt) {
      if (flanke) {
        const steht = lage.v < 0.02 && lage.wert === 0 && lage.nullSeit && jetzt - lage.nullSeit >= RC_STEHT_MS;
        if (steht) lage.rueck = true;
        else if (!lage.rueck) lage.bremsen = true;
      }
      if (lage.bremsen) {
        lage.v = Math.max(0, lage.v - bremse * dt / RC_BREMS_VOLL_MS);
        if (lage.v <= 0) lage.bremsen = false;
      }
      lage.wert = lage.rueck ? -bremse : (lage.bremsen ? -bremse : 0);
    } else {
      lage.rueck = false; lage.bremsen = false;
      lage.wert = lage.wert > 0 ? Math.max(0, lage.wert - dt / RC_AUSLAUF_MS) : 0;
    }
    // Die Schaetzung folgt dem Vorwaertsbefehl (rueckwaerts und beim Bremsen nicht).
    if (lage.wert > 0) {
      const tau = lage.wert > lage.v ? RC_V_AUF_S : RC_V_AB_S;
      lage.v += (lage.wert - lage.v) * (1 - Math.exp(-dt / 1000 / tau));
    } else if (!lage.bremsen && !lage.rueck) {
      lage.v = Math.max(0, lage.v * Math.exp(-dt / 1000 / RC_V_AB_S) - 0.0005 * dt);
    }
    if (lage.wert !== 0) lage.nullSeit = 0;
    else if (!lage.nullSeit) lage.nullSeit = jetzt;
    return lage.wert;
  }
  function rcZuruecksetzen() { Object.assign(rcLage, rcLageNeu()); }
  let gegenlenkStaerke = 0.5;
  // DER QUERLAGE-PRUEFSTAND. Er wird in 90-ghosts.js gelesen und von einem Regler in
  // 80-sound.js geschrieben - und 80 kommt VOR 90. Eine Deklaration bei der Leseseite waere
  // deshalb zu spaet: der Regler schreibt beim Aufbau, und ein Zugriff vor der Deklaration
  // nimmt in einer zusammengefuegten IIFE die ganze Datei mit. Hier, in der fruehesten
  // Datei, die ihn braucht, kann das nicht passieren.
  let ghostQuerTest = 0;
  let physOutSteer = 0, physOutThrottle = 0;
  // v1.0.25: true, wenn physicsStep() diesen Takt NUR fuer den Autopiloten gerechnet hat
  // (Steuerungsmodus "Aus", z. B. Fahrgefuehl RC, unter Gelb oder beim Scan).
  let physApTakt = false;
  // v1.1.3: lenkt der Autopilot in diesem Takt selbst (ap.lenkt)? Sonst bleibt RC beim rohen Stick.
  let physApLenkt = false;
  // Und dasselbe Paar fuer Spieler 2. Es steht neben dem ersten, weil es dieselbe Rolle
  // hat: der geformte Ausgang der Physik, den der Herzschlag verschickt.
  let physOut2Steer = 0, physOut2Throttle = 0, physOut2Brake = false;

  const CONTROL_SEND_INTERVAL_MS = 45; // matches the real app's observed command cadence

  // Wann hat der Herzschlag zuletzt gefeuert? Die Ghosts richten ihre Sendezeitpunkte
  // daran aus (siehe ghostTaktSetzen in 90-ghosts.js). Hier und nicht dort, weil nur hier
  // bekannt ist, wann es war - und der Versatz wurde bis v0.5.8 vom KLICK aus gemessen,
  // was mit dieser Phase nichts zu tun hat.
  let herzschlagAt = 0;

  // ---- Gegensteuern im Drift-Modus ---------------------------------------------------
  //
  // GEREGELT WIRD GEGEN DAS GEMESSENE Drehsignal (gyroRaw.x aus Byte 3 der Meldungen) und
  // NICHT gegen das Einspurmodell. Der Unterschied ist der ganze Punkt: das Modell rechnet
  // Kurvenschraeglauf, beobachtet ist aber ein Ausbrechen aus dem Stand bei Vollgas - zwei
  // verschiedene Bewegungen, und die eine gegen die andere zu regeln waere die Korrektur
  // von etwas, das gerade nicht stattfindet.
  //
  // DER NORMIERTE WERT, nicht der rohe: gyroRaw.span wird selbst nachgefuehrt, weil die
  // wirkliche Amplitude des Bytes unbekannt ist. Folge, die man aussprechen muss - die
  // Staerke des Gegensteuerns haengt davon ab, welchen groessten Gierwert die Sitzung
  // bisher gesehen hat.
  //
  // NULL, WENN ES NICHTS ZU REGELN GIBT: ohne Signal, im Stand oder ohne Verbindung wird
  // nichts zugeschlagen. Ein geschaetzter Zuschlag waere schlimmer als keiner.
  const DRIFT_STAND_KMH = 6;         // darunter gibt es keine Drift, nur Wackeln
  function driftGegenlenken(steer) {
    let g = 0, v = 0;
    try {
      if (typeof gyroRaw === 'object' && gyroRaw && gyroRaw.span > 0) {
        g = Math.max(-1, Math.min(1, gyroRaw.x / gyroRaw.span));
      }
      v = Math.abs(physEngine.state.speedKmh) * REAL_SCALE;
    } catch (e) { return steer; }
    if (!g || v < DRIFT_STAND_KMH) return steer;
    // Der Zuschlag ist ADDITIV und gedeckelt. Ein Wert ueber 1 waere nicht wirkungslos,
    // sondern schaedlich: Byte 7 ist vorzeichenbehaftet und braeche in die ANDERE Richtung
    // um - siehe CARRERA_HYBRID.md, "Die Lenkgrenze".
    const zu = -g * gegenlenkStaerke;
    return Math.max(-1, Math.min(1, steer + zu));
  }

  // v0.10.4: TAKTMESSUNG fuer "Funk-Rundlauf". Wie weit liegen zwei Herzschlaege wirklich
  // auseinander (Soll 45 ms)? Ein ueberlasteter Hauptthread (App: Bluetooth-Meldungen ueber
  // die Bruecke) zeigt sich hier als Ausreisser - eine Eingabe wartet dann bis zum naechsten.
  const herzMess = { werte: [], dauer: [] };
  // DIAGNOSE (temporaer, Latenz): sammelt, was den Hauptthread zwischen zwei Herzschlaegen belegt -
  // die Verarbeitung der eingehenden Meldungen in onCarNotify (90-ghosts.js). Nur fuer einen
  // Diagnose-Build, wird nach der Messung wieder entfernt. Aendert den Sendeweg nicht.
  // v1.5.158 (Review): nur noch eingeschaltet (localStorage 'omegasim-diag' = 'an', Entwickler). Vorher lief sie immer,
  // loggte im Hintergrund jede Sekunde und lag VOR dem verspaeteten Paket im heissen Pfad.
  window.MT_DIAG = (() => { try { return localStorage.getItem('omegasim-diag') === 'an'; } catch (e) { return false; } })()
    ? { notifyN: 0, notifyMs: 0, padLog: 0 } : null;
  let herzDiagLogAt = 0;
  function herzStatistik() {
    const w = herzMess.werte.slice().sort((a, b) => a - b);
    if (!w.length) return null;
    const d = herzMess.dauer.slice().sort((a, b) => a - b);
    return { mittel: w.reduce((a, b) => a + b, 0) / w.length, p95: w[Math.floor(w.length * 0.95)] || w[w.length - 1],
             max: w[w.length - 1], ueber60: w.filter((x) => x > 60).length / w.length,
             arbeitP95: d.length ? d[Math.floor(d.length * 0.95)] || d[d.length - 1] : 0 };
  }
  function controlHeartbeat() {
    const herzJetzt = performance.now();
    if (herzschlagAt) {
      const abstand = herzJetzt - herzschlagAt;
      herzMess.werte.push(abstand);
      if (herzMess.werte.length > 400) herzMess.werte.shift();
      // DIAGNOSE (temporaer, Latenz): bei einem Ausreisser melden, was den Hauptthread belegt hat.
      // Nur mit Diagnose, sichtbarer Seite, nicht nach einer Pause (> 2 s), hoechstens alle 2 s, und NACH dem Paket.
      const m = window.MT_DIAG;
      if (m && abstand > 60 && abstand < 2000 && !document.hidden && herzJetzt - herzDiagLogAt > 2000) {
        herzDiagLogAt = herzJetzt;
        const n = m.notifyN || 0, ms = typeof m.notifyMs === 'number' ? m.notifyMs : 0;
        setTimeout(() => log('Herzschlag-Ausreisser: ' + Math.round(abstand) + ' ms (Soll 45) · Meldungen seit letztem Takt: '
          + n + ' (' + ms.toFixed(1) + ' ms)', 'warn'), 0);
      }
    }
    herzschlagAt = herzJetzt;
    // DIAGNOSE (temporaer, Latenz): Zaehler fuer das naechste Intervall zuruecksetzen.
    if (window.MT_DIAG) { window.MT_DIAG.notifyN = 0; window.MT_DIAG.notifyMs = 0; }
    try { controlHeartbeatInnen(); } finally {
      herzMess.dauer.push(performance.now() - herzJetzt);
      if (herzMess.dauer.length > 400) herzMess.dauer.shift();
    }
  }
  function controlHeartbeatInnen() {
    // The calibration runner drives its own carefully-timed sequence; stay out of its way.
    if (typeof calibRunning !== 'undefined' && calibRunning) return;
    // Safety watchdog: gamepad sampling runs on rAF, which the browser suspends while the
    // page isn't composited. If it has stalled while a pad was driving, release the
    // controls rather than letting the heartbeat re-send the last throttle value forever.
    if (padConnected && performance.now() - padLastPollTime > PAD_STALE_MS) {
      // Release only the PAD's claim, and at most once. Zeroing everything here would
      // also wipe a value the keyboard is legitimately holding.
      releaseInput(SRC.PAD);
      // v2.1.60: auch Zusatzspieler (P2..P4) neutralisieren, wenn rAF haengt (kein klebendes Vollgas).
      if (typeof zusatzPlaetze === 'function') {
        for (const z of zusatzPlaetze()) { z.steer = 0; z.throttle = 0; }
      }
      if (padLoopRunning) schedulePadTick(); // self-heal if the frame chain ever broke
    }
    // PAD FRISCH LESEN, UNMITTELBAR VOR DER PHYSIK (v0.9.26, Plan Schritt 2): bisher fuhr der
    // Takt mit dem Wert vom letzten Bildschirmbild (bis zu ein Frame alt, auf schwachen
    // Handys mehr). Nur im Cockpit: in den Menues gehoert das Pad der Menuefuehrung, und die
    // laeuft weiter im Bildtakt. Doppelt gelesen schadet nicht - alle Knopfaktionen sind
    // flankengetriggert, ein zweites Lesen desselben Zustands loest nichts aus.
    if (padLoopRunning && typeof kAktiverTab === 'function' && kAktiverTab() === 'race') {
      try { pollGamepad(); } catch (e) { /* der Bildtakt liest weiter */ }
    }
    // v0.9.57: der Spielerort wird im Herzschlag gesetzt, VOR der Physik - sonst laeuft der
    // Vorausblick einen Takt hinterher. Vorher sass das in einem eigenen setInterval in
    // 90-ghosts.js und konnte das Paket dieses Takts verpassen.
    // v0.9.87: in try/finally. Eine Ausnahme im Spielerteil (Physik, Senden) liess sonst
    // den ganzen Rest aus - die Ghosts bekamen keinen Takt und fuhren mit ihrem letzten
    // Befehl weiter, auch neben der Bahn.
    if (rennPauseAktiv() && !rennPauseWache()) {
      physLastTime = null;
      // v1.7.116: auch die Zusatzspieler brauchen nach der Pause einen frischen Zeitstempel (kein riesiges dt).
      for (const z of zusatzPlaetze()) z.lastTime = null;
      rennPauseSenden();
      if (typeof cockpitNachSenden === 'function') {
        cockpitMalFaellig = true; cockpitNachSenden();
      }
      return;
    }
    try {
      if (typeof spielerOrtTick === 'function') {
        spielerOrtTick(playerCar);
        if (typeof zusatzAktiv === 'function') {
          for (const z of zusatzAktiv()) spielerOrtTick(z.car);
        }
      }
      physicsStep();
      pitLaneTick();
      // v1.0.25: im Modus "Aus" (RC) rechnet physicsStep() nur, wenn der Autopilot faehrt -
      // dann gilt dessen Ausgabe (physApTakt), sonst der rohe Stick.
      const physJetzt = physicsEnabled || physApTakt;
      // v1.1.3 / v2.0.58: im RC-Modus nie begrenzt - unter Autopilot geht der rohe Stick hinaus, ausser der
      // Autopilot lenkt selbst (Aufstellung, Scan: physApLenkt). Im Modus 'voll' (Selbstfahren ohne Lenken)
      // wird der Roh-Stick auch ohne Physik auf 0 gesetzt; pitBoxMitlenkLenk greift NACH physOutSteer direkt
      // auf Byte 7 (am Servoweg/LibreCorsa vorbei, genau wie pitRandByte bei NPCs!).
      let steer = (physicsEnabled || physApLenkt) ? physOutSteer
        : ((typeof fahrhilfeVollGilt === 'function' && fahrhilfeVollGilt()) ? 0 : steerX);
      if (!physApLenkt && typeof pitBoxMitlenkLenk === 'function') steer = pitBoxMitlenkLenk(steer);
      // v0.10.5: der Rohmodus heisst jetzt RC und laeuft durch rcGas() (Auslaufen, Bremse,
      // Rueckwaerts nach zweitem Druck). Drift gibt es nicht mehr.
      let throttle = physJetzt ? physOutThrottle : rcGas(pitThrottleLock && throttleY > 0 ? 0 : throttleY);
      if (pitThrottleLock && throttle > 0) throttle = 0;
      // v1.3.132: Ampel rot auch im RC-Modus - physicsStep() kehrt dort vor der Sperre zurueck.
      if (!physJetzt) { try { if (fruehstartGasPruefen(1, throttleY)) throttle = 0; } catch (e) { /* beim Laden */ } }
      if (driftModus) steer = driftGegenlenken(steer);
      // v1.1.26: eine laufende Fahrtenwiedergabe sendet genau das Aufgenommene (siehe runPlayback).
      const mw = typeof macroWiedergabeWert === 'function' ? macroWiedergabeWert() : null;
      if (mw) { steer = mw.steer; throttle = mw.throttle; }
      // v2.0.47: Waehrend in der Garage ein weiteres Auto per BLE verbunden wird und alle Autos ruhen,
      // Leerlauf-Pakete kurz auf ~4 Hz drosseln, damit der Bluetooth-Adapter Luft fuer gatt.connect() hat.
      const bleVerbindet = typeof garVerbindetGerade !== 'undefined' && garVerbindetGerade.size > 0;
      const zusatzFahren = typeof zweiSpieler !== 'undefined' && zweiSpieler
        && typeof zusatzAktiv === 'function'
        && zusatzAktiv().some((z) => Math.abs(z.steer || 0) >= 0.01 || Math.abs(z.throttle || 0) >= 0.01 || Math.abs(z.outThrottle || 0) >= 0.01);
      const imLeerlauf = bleVerbindet && !zusatzFahren && Math.abs(steer) < 0.01 && Math.abs(throttle) < 0.01
        && typeof raceState !== 'undefined' && raceState !== 'racing' && raceState !== 'countdown' && raceState !== 'finishing'
        && (typeof garage === 'undefined' || !garage.some((c) => c && c.ghost && c.ghost.running));
      const jetztFunk = performance.now();
      const evoUebernimmt = typeof evoOwnsCar === 'function' && typeof playerCar !== 'undefined' && evoOwnsCar(playerCar);
      if (!evoUebernimmt && (!imLeerlauf || jetztFunk - (controlHeartbeatInnen.leerAt || 0) >= 250)) {
        if (imLeerlauf) controlHeartbeatInnen.leerAt = jetztFunk;
        // v1.7.116: abgelehnte Zusagen nicht verschlucken.
        sendControlValue(steer, throttle).catch(e => log('Senden fehlgeschlagen: ' + (e && e.message || e), 'err'));
        spielerZweiSenden();
      } else if (evoUebernimmt) {
        spielerZweiSenden();
      }
    } finally {
      // v0.9.57: die Ghost-Takte aus demselben Herzschlag, NACH dem Spielerpaket.
      if (typeof ghostHerzschlag === 'function') ghostHerzschlag();
      if (typeof evoHerzschlag === 'function') evoHerzschlag();
    }
    // ERST SENDEN, DANN MALEN (v0.8.41): das Cockpit wird nach dem Absetzen gezeichnet und
    // gedrosselt - in der App zeichnet die WebView auf dem UI-Thread, und jede Malarbeit vor
    // dem Senden verzoegert dort die Bluetooth-Antworten (50-drive.js, cockpitNachSenden).
    if (typeof cockpitNachSenden === 'function') cockpitNachSenden();
  }

  // ---- SPIELER 2 FAEHRT AUS DEM SELBEN HERZSCHLAG ------------------------------------
  //
  // UND DAS IST KEINE ORDNUNGSFRAGE. Vor v0.5.8 hatte das Fahrerauto einen eigenen
  // Sendeweg, und das Ergebnis war das gemeldete Stottern mit echtem Controller: zwei
  // Quellen schrieben ungetaktet in dieselbe BLE-Kennung, Pakete ueberholten sich, und der
  // Wagen ruckelte. Ein eigener Takt fuer Spieler 2 waere genau derselbe Fehler noch
  // einmal - nur diesmal mit zwei Autos, bei denen niemand sagen koennte, welches der
  // beiden stottert.
  //
  // Zwei Autos, EIN Takt, zwei Kennungen: die Reihenfolge im Takt ist fest (erst 1, dann
  // 2), und jedes Auto hat sein eigenes writeInFlight in writeToCar(). Damit kann ein
  // langsamer Funkweg das andere Auto nicht aufhalten - er laesst nur beim eigenen Auto
  // einen Takt aus, und das ist genau das Verhalten, das die Ghosts seit einem Jahr haben.
  //
  // NICHT ueber sendControlValue(): die Funktion ist der Weg des FAHRERAUTOS und tut auf
  // dem Weg noch sechs Dinge, die es nur einmal gibt - Makro mitschneiden, Spritverbrauch
  // zaehlen, den Motorton nachfuehren, die Hoechstgeschwindigkeit deckeln, die
  // Batteriekompensation und die Querlage fuer die Ghosts. Jedes davon fuer zwei Autos
  // hiesse: zwei Makros, zwei Tanks, zwei Toene. Spieler 2 nimmt deshalb writeToCar() -
  // denselben Weg, den jeder Ghost nimmt.
  //
  // WAS ER DAMIT NICHT HAT, und es gehoert ausgesprochen statt versteckt: keinen
  // Motorton (es gibt einen Tongenerator), keinen Spritverbrauch, keinen Makro-
  // Mitschnitt und keinen Hoechstgeschwindigkeitsregler. Das steht so im Hilfetext der
  // Kachel.
  // Alle Zusatzspieler im selben Takt, in fester Reihenfolge (v0.9.17).
  function spielerZweiSenden() {
    if (!zweiSpieler) return;
    for (const z of zusatzPlaetze()) spielerSendenVon(z);
  }
  function spielerSendenVon(z) {
    if (!z.car) return;
    physicsStepVon(z);
    // v1.0.25: auch im Modus "Aus" (RC) die Physik-Ausgabe, solange der Autopilot faehrt.
    const physJetzt = spielerPhysikAn(z) || !!z.apTakt;   // v1.2.4: eigener Modus je Spieler
    // v1.1.3 / v2.1.60: RC wie Auto 1 - Lenkung roh (ausser Selbstfahren 'voll'), Gas durch rcGas + Boxensperre.
    let steer = physJetzt ? z.outSteer
      : ((typeof fahrhilfeVollGilt === 'function' && fahrhilfeVollGilt(z.car)) ? 0 : z.steer);
    if (!(z.apTakt && z.apLenkt) && typeof boxMitlenkLenkVon === 'function') steer = boxMitlenkLenkVon(z, steer);   // 28.12.2026: in die Boxenbucht wie Auto 1
    if (!z.rcLage) z.rcLage = rcLageNeu();
    const boxGesp = typeof boxGesperrtVon === 'function' && boxGesperrtVon(z);
    let throttle = physJetzt ? z.outThrottle : rcGas(boxGesp && z.throttle > 0 ? 0 : z.throttle, undefined, z.rcLage);
    if (!physJetzt) {
      boxTickVon(z); throttle = Math.min(throttle, boxDeckelVon(z));   // 28.12.2026: Boxenstopp auch im RC-Modus (sonst aus physicsStepVon)
      if (boxGesp && throttle > 0) throttle = 0;
      try { if (fruehstartGasPruefen(z.nr, z.throttle)) throttle = 0; } catch (e) { /* beim Laden */ }
    }
    // ---- DIE ZWEI GLOBALEN, DIE NICHT IN config STEHEN -----------------------------
    //
    // BESTELLT: "Globale einstellungen gelten für beide autos gleichermaßen."
    //
    // Die Abstimmung wandert ueber physEngine2Abgleichen() von selbst herueber (siehe den
    // Zuhoerer in 50-drive.js). Diese zwei nicht: sie sitzen im Sendeweg von Auto 1, und
    // den nimmt Auto 2 gar nicht - es geht ueber writeToCar(), wie ein Ghost.
    //
    //   topSpeedScale             der Regler "Geschwindigkeit". NUR nach vorn, aus
    //                             demselben Grund wie bei Auto 1: er drosselte sonst auch
    //                             die BREMSE und den Rueckwaertsgang, und bei 20 Prozent
    //                             bremste das Auto mit einem Fuenftel.
    //   batteryCompensationScale  gleicht den sinkenden Akku aus. Sie liest den Akkustand
    //                             des FAHRERAUTOS; fuer Auto 2 ist das eine Naeherung, und
    //                             eine gemeinsame Naeherung ist hier besser als gar keine -
    //                             zwei Autos mit verschieden kompensierten Akkus waeren im
    //                             Rennen ungleich schnell, ohne dass man den Grund sieht.
    // Unter Autopilot ungestreckt, wie bei Auto 1 (sendControlValue).
    if (throttle > 0 && !(typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(z.nr))) throttle *= topSpeedScale;
    if (!(typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(z.nr))) throttle *= batteryCompensationScale();
    if (throttle > 0 && !(typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(z.nr))
        && typeof pitBoxEinfahrtThrottleDeckelVon === 'function') {
      const einDeckel2 = pitBoxEinfahrtThrottleDeckelVon(z);
      if (einDeckel2 < 1) throttle = Math.min(throttle, einDeckel2);
    }
    if (throttle > 0 && !(typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(z.nr))
        && typeof pitBoxExitThrottleDeckelVon === 'function') {
      const bxDeckel2 = pitBoxExitThrottleDeckelVon(z);
      if (bxDeckel2 < 1) throttle = Math.min(throttle, bxDeckel2);
    }
    // Kein Drift-Gegenlenken fuer Auto 2 (v0.9.15): driftGegenlenken liest den Kreisel und das
    // Tempo von AUTO 1 - fuer Auto 2 lenkte es also nach den Daten des falschen Autos.
    // ---- MIT VORAUSBLICK, seit v0.6.46 ---------------------------------------------
    //
    // Hier stand "KEIN VORAUSBLICK, und das ist eine Entscheidung und kein Vergessen" -
    // mit der Begruendung, die Ortung haenge an playerCar. Das war richtig beschrieben und
    // ist behoben: spielerOrtTick() nimmt jetzt ein Auto (90-ghosts.js) und laeuft im
    // selben Takt fuer beide. Damit hat Auto 2 Fahrhilfe und Leitplanken-Modus.
    //
    // Gesetzt wird z.car.modeBytes dort, im selben 45-ms-Takt wie dieses Paket - und
    // null, wenn keine Strecke eingescannt ist oder der Wagen neben der Bahn liegt. Dann
    // ist das Paket genau das von vorher.
    //
    // ---- UND DIE QUERLAGE, damit die Ghosts ihn sehen ------------------------------
    //
    // Dieselben drei Zeilen wie fuer Auto 1 in sendControlValue(), aus demselben Grund:
    // ein Ghost, der zum Ueberholen ansetzt, waehlt seine Seite aus g.querSoll des
    // Vorausfahrenden. Ohne diese Zahl faellt sie auf 0 zurueck, und der Angreifer geht
    // immer links vorbei - auch wenn Auto 2 genau dort faehrt. Keine MESSUNG, sondern das,
    // was die App geschickt hat; dieselbe Glaettung (0,25) und dieselbe Klemme, damit die
    // Zahlen der beiden Autos vergleichbar sind und nicht nur gleich heissen.
    if (z.car.ghost) {
      const pg = z.car.ghost;
      // v2.1.69: OmegaSim Open Firmware optische Querlage auch fuer P2..P4 direkt uebernehmen (wie bei P1).
      const hatMessQuerZ = typeof z.car.querIst === 'number' && z.car.querIstAt
        && (rennZeitJetzt() - z.car.querIstAt) < 350;
      if (hatMessQuerZ) {
        pg.querIst = z.car.querIst;
        pg.querSoll = z.car.querIst;
      } else if (z.car.tileCode !== 0x00) {
        const roh = Math.max(-1, Math.min(1, steer));
        pg.querSoll = (pg.querSoll || 0) + (roh - (pg.querSoll || 0)) * 0.25;
      }
    }
    // Die Lichthupe von Auto 2 legt sich UEBER z.licht (Auto 2s EIGENES Dauerlicht,
    // seit die beiden Autos unabhaengig voneinander schalten), genau wie resolveLights()
    // es fuer Auto 1 mit headlightsOn tut - defensiv gerufen, weil headlichtZwei() in
    // 70-race.js steht, einer SPAETEREN Datei; zur Laufzeit (dieser Takt laeuft erst nach
    // dem vollstaendigen Aufbau) ist sie da.
    const kopflicht2 = headlichtVon(z, z.licht)
      && !(typeof akkuBlinkAus === 'function' && akkuBlinkAus(z.car, Date.now()));
    const apZ = typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(z.nr);
    writeToCar(z.car, steer, throttle,
               trackModeBit() | (kopflicht2 ? LIGHT_HEAD : 0)
                 | (z.outBrake ? LIGHT_BRAKE : 0),
               antsModeBytes(z.car.modeBytes || null, z.motor, apZ))
      .catch(e => log('Senden P' + z.nr + ' fehlgeschlagen: ' + (e && e.message || e), 'err'));
  }
  setInterval(controlHeartbeat, CONTROL_SEND_INTERVAL_MS);

  const stickOuter = $('stick-outer'), stickInner = $('stick-inner');
  const R = 73; // usable radius for stick center travel inside 216px inner box
  let stickDragging = false;

  // v1.7.116: Anzeigeelemente zwischenspeichern und DOM nur bei geaendertem Wert schreiben.
  let stickReadoutEl = null, stickLetztNx = NaN;
  function setStick(nx, ny) {
    nx = Math.max(-1, Math.min(1, Number(nx) || 0));
    ny = Math.max(-1, Math.min(1, Number(ny) || 0));
    steerX = nx;
    if (nx === stickLetztNx) return;
    stickLetztNx = nx;
    if (!stickReadoutEl) stickReadoutEl = $('stick-readout');
    stickInner.style.left = (73 + nx * R) + 'px';
    stickInner.style.top = (73 + ny * R * 0.0) + 'px'; // vertical fixed for steering-only stick
    stickReadoutEl.textContent = `x: ${nx.toFixed(2)}`;
  }
  function stickPointer(e) {
    const rect = stickOuter.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    let dx = (e.clientX - cx) / R;
    dx = Math.max(-1, Math.min(1, dx));
    applySteerInput(SRC.MOUSE, dx);
  }
  function releaseStick() {
    stickDragging = false;
    releaseSteerInput(SRC.MOUSE);
  }
  stickOuter.addEventListener('pointerdown', (e) => { stickDragging = true; stickPointer(e); });
  window.addEventListener('pointermove', (e) => {
    if (!stickDragging) return;
    // SAFETY: if the mouse button was released outside this window/tab (e.g. alt-tab,
    // or clicking a different UI control), 'pointerup' may never fire here, leaving the
    // drag "stuck" — any later mouse movement (even while just using the keyboard) would
    // then silently inject stray steering. Verify the primary button is still actually
    // held; if not, self-heal by releasing immediately instead of trusting stale state.
    if ((e.buttons & 1) === 0) { releaseStick(); return; }
    stickPointer(e);
  });
  window.addEventListener('pointerup', () => { if (stickDragging) releaseStick(); });
  window.addEventListener('pointercancel', () => { if (stickDragging) releaseStick(); });
  window.addEventListener('blur', () => {
    if (stickDragging) releaseStick();
    // keyup does NOT fire when the window loses focus (alt-tab, clicking another app), so
    // a held ArrowUp would otherwise stay in the set and command full throttle forever
    // with the user looking somewhere else entirely.
    keys.clear();
    releaseInput(SRC.KEY);
  });

  const throttleOuter = $('throttle-outer'), throttleInner = $('throttle-inner'), throttleFill = $('throttle-fill');
  const TR = 91; // travel range in px from center inside 216px inner box
  let throttleDragging = false;

  // Set by the pit-stop state machine far below. A plain flag rather than a function that
  // reads the pit state: setThrottle(0) runs during LOAD, thousands of lines before those
  // `let` declarations are reached, and calling into them from here aborts the whole IIFE in
  // the temporal dead zone. That trap has been sprung in this file more than once, so the
  // dependency is inverted instead of ordered.
  let pitThrottleLock = false;
  // Boxen-Minigame (70-race.js): waehrend des ganzen Stopps weder Gas noch Rueckwaerts.
  let pitVollSperre = false;

  let thrReadoutEl = null, thrLetztNy = NaN;
  function setThrottle(ny) {
    ny = Math.max(-1, Math.min(1, Number(ny) || 0));
    // Wheels off: the request is dropped rather than damped, and the pedal snaps back to
    // zero so the display does not show a throttle the car is not getting.
    if (pitThrottleLock && -ny > 0) { ny = 0; }
    if (pitVollSperre) { ny = 0; }
    throttleY = -ny; // up = positive
    if (ny === thrLetztNy) return; // v1.7.116: unveraenderter Wert, keine DOM-Schreibzugriffe
    thrLetztNy = ny;
    const topPx = 91 + ny * TR;
    throttleInner.style.top = topPx + 'px';
    if (ny < 0) {
      throttleFill.style.bottom = '50%';
      throttleFill.style.height = (-ny * TR) + 'px';
    } else {
      throttleFill.style.bottom = (50 - ny * TR / 216 * 100) + '%';
      throttleFill.style.height = (ny * TR) + 'px';
    }
    if (!thrReadoutEl) thrReadoutEl = $('throttle-readout');
    thrReadoutEl.textContent = `y: ${throttleY.toFixed(2)}`;
  }

  // Logical-space setter (forward = positive), for input sources that already think in
  // "throttle" terms rather than screen coordinates: gamepad, keyboard, macro playback.
  // setThrottle() above takes SCREEN-space (down = positive) because it was written for
  // the mouse-drag slider — passing a logical value straight into it silently inverts
  // the direction, which is exactly why gamepad throttle used to drive the car backwards.
  function setThrottleLogical(v) {
    setThrottle(-v);
  }

