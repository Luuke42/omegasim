  // =========================================================================
  // Das Rennen: Armaturenbrett, Modi, Boxengasse, Wetter
  // =========================================================================
  // Rundenzaehlung, Ampel, Ergebnisse, Boxenstopp mit Plan und Uhr, Wetter und Reifen.
  //
  // Die Rundenzaehlung haengt an EINEM Signal: Byte 12 meldet die Start/Ziel-Kachel.
  // Es gibt keinen zweiten Detektor in der App, und das ist Absicht.

  let dashOnMarker = false;   // byte 15 bit 3: the car is physically over a marker
  // v0.9.37: Ziellinie auf der Schiene (siehe handleDashboardBytes).
  let dashZielGesehen = false, dashZielAt = 0, dashStartLapAt = 0, dashZielAuto = null;
  // v0.9.39: der Kachelzaehler an der letzten Rundengrenze (siehe die Ziellinie).
  let dashLapZaehler = null;
  // v1.0.36: der Kachelzaehler beim Losfahren - fuer die Frage, ob die erste Ueberfahrt nur
  // der Anlauf zur Linie war (siehe playerLapCrossed).
  let raceAnlaufZaehler = null;
  // Vorheriger Stand des Musterkontakts, fuer die Flankenerkennung im Ausdruck-Modus.
  let dashMarkerPrev = false;
  // Debounce state for the tile code. See dashboardNotifyHandler for why both guards exist.
  const TILE_REPEAT_BLOCK_MS = 1000;
  let dashPendingCode = null, dashPendingSeen = 0;
  let dashLastActedCode = null, dashLastActedAt = 0;
  let dashMinimapIndex = null;
  // Zeitpunkt des letzten Kachelwechsels und die geglaettete Kacheldauer. Beides nur fuer
  // die Positionsschaetzung innerhalb der Kachel; sie ist eine Schaetzung und keine Messung,
  // das Auto meldet keine Position.
  let dashTileAt = 0;
  let dashTileMs = 0;
  let dashLastTileCounter = null;
  let dashLapStart = null;
  let dashLapTimes = [];
  let lastTileCode = null;
  // 3-axis accelerometer readings from the BLE notify packet (historically named gyroRaw).
  // Verified by antsinmypants (v2.1.73 / corrected v2.1.75): laying the car on all 6 faces yields
  // +100 (0x64) / -100 (0x9C) in 0.01 g steps across notify bytes 2, 3, 4 (1-based; 0-based indices
  // 1..3 in stripped payload) — i.e. linear acceleration (accelerometer), NOT gyro rotation rate.
  // The hardware gyro is always active onboard whenever the motor is running (sensitivity varies
  // slightly with speed, sign inverts with driving direction so reversing stays stable; closed-loop
  // gyro stabilization belongs in firmware rather than over BLE link latency, whereas BLE suits
  // simulated sluggish 1:1 car dynamics). Not exposed in the inspected BLE notify bytes.
  let gyroRaw = { x: 0, y: 0, span: 8 };
  function formatLapTime(ms) { return (ms / 1000).toFixed(2) + 's'; }

  // ---- DIE AKKUSKALA, nach seVens Angabe --------------------------------------------
  //
  // Hier stand 111 als untere Grenze. seVen nennt fuer dieselbe Groesse 131 bis 155, und
  // der Unterschied ist keine Kosmetik: bei Rohwert 131 zeigte die App 45 PROZENT, wo der
  // Akku leer ist. Wer sich darauf verlaesst, bleibt mitten im Rennen stehen.
  //
  // BEIDE ZAHLEN SIND SCHAETZUNGEN, unsere war nur aelter. Nachmessen heisst: ein Auto
  // leerfahren und den kleinsten je gemeldeten Rohwert festhalten. Bis dahin ist die
  // vorsichtigere Skala die richtige - eine Anzeige, die zu wenig verspricht, kostet
  // nichts, eine die zu viel verspricht kostet das Rennen.
  // v0.9.87: 138 statt 131. GEMELDET: "Autos blinken und verlieren die Verbindung, bevor
  // der Akku als leer angezeigt wird." Der kleinste Rohwert je Auto wird mitgeschrieben
  // (akkuMinRoh, Garage) - damit laesst sich die Zahl spaeter nachmessen.
  const AKKU_LEER = 138, AKKU_VOLL = 155;
  const AKKU_FENSTER_MS = 5000;
  function akkuGlaetten(halter, roh, now) {
    const h = halter.akkuHist || (halter.akkuHist = []);
    h.push({ t: now, v: roh });
    while (h.length && now - h[0].t > AKKU_FENSTER_MS) h.shift();
    if (halter.akkuMinRoh === undefined || roh < halter.akkuMinRoh) halter.akkuMinRoh = roh;
    let m = 0;
    for (const e of h) if (e.v > m) m = e.v;
    return m;
  }
  const dashAkkuHalter = {};
  // v1.5.6 GEMELDET: "Akku war bei mir laenger auf 12 %, aber das Auto fuhr immer noch." Die Skala ist linear,
  // ein Rohschritt sind rund 6 %, und die Entladekurve ist unten flach: "12 %" ist Rohwert 140, und dort faehrt
  // das Auto noch lange. Eine Scheinzahl dort ist schlechter als der ehrliche Text. Bis eine echte Kennlinie aus
  // einer aufgezeichneten Akkuladung steht, zeigen die Anzeigen bei Rohwert <= AKKU_NIEDRIG_ROH "niedrig".
  const AKKU_NIEDRIG_ROH = 140;
  function akkuAnzeige(roh, mitEinheit) {
    if (roh === null || roh === undefined) return '–';
    if (roh <= AKKU_NIEDRIG_ROH) return t('niedrig');
    return batteryPercent(roh) + (mitEinheit ? ' %' : '%');
  }
  // Das Cockpit liest EINEN Halter (das Fahrerauto). Wechselt das Fahrerauto, mischte sich der Glaettungsspeicher
  // 5 s lang mit dem Vorgaenger (Maximum der letzten 5 s): neu anfangen.
  function dashAkkuFuerAuto() {
    if (dashAkkuHalter.car !== playerCar) { dashAkkuHalter.car = playerCar; dashAkkuHalter.akkuHist = []; }
    return dashAkkuHalter;
  }

  function batteryPercent(raw) {
    return Math.max(0, Math.min(100,
      Math.round((raw - AKKU_LEER) / (AKKU_VOLL - AKKU_LEER) * 100)));
  }

  // Hier stand renderLapList(), und es tat nichts: es schrieb in #dash-lap-list und
  // #dash-lap-best, zwei Elemente der entfernten alten Karte. Die Rundenliste im Cockpit
  // wird von updateRaceScreen() gezeichnet.
  //
  // Eine Funktion, die an drei Stellen gerufen wird und nichts tut, ist schlimmer als keine:
  // wer den Code liest, um die Rundenliste zu finden, landet jedes Mal hier.

  // ---- Race mode: LB/L1 arms a countdown ("Ampel"), RB/R1 ends the race after the lap
  // in progress is finished. A lap counts whenever the car reports crossing the
  // start/finish tile (byte 12 == TILE_TYPE.START in the notify packet) — that byte
  // comes from the car's own sensor reading the physical start/finish pattern, so there
  // is no separate detector in the app; dashboardNotifyHandler below just also feeds it
  // into the race state machine while a race is active. ----
  let raceState = 'idle'; // idle | countdown | racing | finishing | finished
  // Die angefangene, nicht vollendete Runde beim Beenden. Sie zaehlt nicht als Runde - sonst
  // waere eine halbe Runde plotzlich eine schnelle - wird aber gezeigt, weil sonst unklar
  // bleibt, wo das Rennen aufgehoert hat.
  let racePartialMs = null;
  let raceLapStart = null;
  // BESTELLT: "Zeit soll anfangen zu zaehlen, sobald das erste Auto sich in Bewegung
  // setzt." true zwischen Gruen und der ersten erkannten Bewegung - siehe raceGreen()
  // und raceMoveErkannt() weiter unten. raceLapStart/raceStartedAt bleiben in dieser
  // Zeit null.
  let raceAwaitingMove = false;
  let raceLapTimes = []; // [{lap, ms}], oldest first; rendered newest-first
  let raceCountdownTimer = null;

  // ---- Race modes ----
  // All three end the same way: the race goes to 'finishing' and the CURRENT lap is allowed
  // to complete before the flag. A race that stops mid-lap would throw away a lap somebody
  // has already half driven.
  const RACE_MODES = {
    // `timed: false` is what makes practice different: no limit is checked, so it runs
    // until it is stopped. Everything else about it is an ordinary session — the ghosts
    // drive, laps are recorded, the results table fills.
    // v1.8.175 BESTELLT: "Training should have a duration of infinite like it was before"
    // Training laeuft wieder unbedingt ohne Zeitlimit (0 = unendlich, bis zum manuellen Stopp).
    practice:   { label: 'Training', unit: 'ohne Limit', timed: false,
                  hint: 'Läuft ohne Zeitlimit, bis du beendest.' },
    endurance:  { label: 'Endurance', unit: 'Minuten', timed: true, hint: 'Meiste Runden in der Zeit.' },
    // v0.10.6 BESTELLT: "Medaillen fuer eigene Strecken: einen siebten Modus, der nur geht,
    // wenn ich eine Bahn habe (sonst Meldung wie bei NPC Knockout): Bestzeit fuer die
    // eingegebene Strecke mit Medaillen nach der Gold-Formel. Die Strecke wird gespeichert,
    // sodass man bei derselben Strecke wieder seine alten Zeiten hat. Hier fahren nur vom
    // Spieler gesteuerte Autos, keine Ghosts - auch wenn sie verbunden sind, bleiben sie stehen."
    // v1.0.19 BESTELLT: "Den Modus umbenennen in 'Time Attack' (auch auf Deutsch)."
    bestzeit:   { label: 'Time Attack', unit: 'Minuten', timed: false,
                  hint: 'Nur gesteuerte Autos, Medaillen nach der Gold-Formel. Zeitlimit in Minuten, 0 = bis du beendest.' },
    qualifying: { label: 'Qualifying', unit: 'Minuten', timed: true, hint: 'Schnellste Einzelrunde zählt.' },
    laps:       { label: 'Runden', unit: 'Runden', timed: true, hint: 'Wer zuerst die Rundenzahl hat.' },
    // BESTELLT: "neuer rennmodus (experimentell): knockout." Die Wertung ist nicht zeit- oder
    // rundenzahlbasiert (timed:false), sondern eliminiert: Geister fliegen bei Abkommen von
    // der Bahn, Menschen verlieren ein Leben. Ende, wenn alle Geister weg (Sieg) oder alle
    // Menschen raus (Niederlage) sind.
    knockout:   { label: 'NPC Knockout', unit: 'Leben', timed: false,
                  hint: 'Experimentell: Geister von der Bahn rammen, 3 Leben.' },
    // BESTELLT: "weiteren experimentellen rennmodus: demolition derby." Jedes Auto hat Health
    // 0-100; ein Aufprall kostet 10 % (frontal) bzw. 20 % (von der Seite gerammt). Bei 0 %
    // bleibt das Auto stehen, die Lichter flackern nur noch. Kein Boxenstopp, keine Runden.
    // BESTELLT (nachgefragt): Sieger nach Kills (meiste Abschuesse), alle Aufpraelle zaehlen,
    // auch Geister haben Health.
    derby:      { label: 'Demolition Derby', unit: 'Kills', timed: false,
                  hint: 'Experimentell: rammen, Health 0-100, Sieg nach Kills.' },
  };
  let raceMode = 'practice';
  let raceLimit = 0;              // minutes, or laps in 'laps' mode; Training: 0 = ohne Ende

  // ---- Knockout (v0.8.96, experimentell) ----
  // Jeder menschliche Fahrer hat KO_Leben Leben; ein Abkommen kostet eins. Ein Geist ist
  // raus, wenn er von der Bahn ist (der Sensor meldet Offtrack). Sieg = alle Geister raus,
  // Niederlage = alle Menschen raus.
  const KO_LEBEN = 3;
  let knockoutLeben = KO_LEBEN;    // Leben des Spielers (Spieler 1)
  let knockoutLeben2 = KO_LEBEN;   // Leben von Spieler 2 (nur im 2-Spieler-Modus)
  let knockoutGeister = 0;         // noch im Rennen befindliche Geister
  let knockoutLaeuft = false;      // Wertung nur waehrend eines Knockout-Rennens aktiv
  let knockoutSieger = null;       // null | 'menschen' | 'geister'

  // ---- Demolition Derby (v0.8.96, experimentell) ----
  const DERBY_MAX = 100;
  let derbyLaeuft = false;
  let derbyHealth = DERBY_MAX;     // Health von Spieler 1
  let derbyHealth2 = DERBY_MAX;    // Health von Spieler 2
  let derbyKills = 0;              // Abschuesse von Spieler 1
  let derbyKills2 = 0;             // Abschuesse von Spieler 2
  let derbySieger = null;          // null | 'p1' | 'p2' | 'geist'
  let derbyTitel = null;           // gesperrt: Anzeige "Derby beendet"
  let derbyTot1 = false;           // Spieler 1 bei 0 %: Auto steht, Lichter flackern
  let derbyTot2 = false;           // Spieler 2 bei 0 %

  // ---- Race options: weather, mandatory stops, starting fuel ----
  let raceWxStart = 'dry';
  let raceWxChange = false;
  let raceWxSwitchAt = null;   // timestamp of the single scheduled change, null = none
  let racePitRequired = 0;
  let racePitPenaltyS = 10;
  let raceFuelStartL = FUEL_TANK_LITERS;
  let racePitDone = 0;         // completed pit services during THIS race
  var raceWarBahnModus = false;
  var raceBeendetNormal = false;
  var raceRejoinAnlauf = false;
  var imMpRegeln = null;
  var bahnStatP1 = { gelesen: [], fehllesRunden: 0, gepruefteRunden: 0, timeOn: 0, timeOff: 0, offLapSec: 0, timeLast: null };

  function istBahnModusAktiv() {
    const chk = $('setting-ontrack');
    const vf = (typeof vfAktiv === 'function' && vfAktiv()) || (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell());
    return trackMode === 'on' && (!chk || chk.checked) && !vf;
  }
  function bahnStatNeu() {
    return { gelesen: [], fehllesRunden: 0, gepruefteRunden: 0, timeOn: 0, timeOff: 0, offLapSec: 0, timeLast: null };
  }
  function bahnStatResetP1() { bahnStatP1 = bahnStatNeu(); }
  function bahnStatP1Snapshot() {
    return {
      fehllesRunden: bahnStatP1.fehllesRunden | 0,
      gepruefteRunden: bahnStatP1.gepruefteRunden | 0,
      timeOn: bahnStatP1.timeOn || 0,
      timeOff: bahnStatP1.timeOff || 0,
    };
  }
  function bahnStatAbseitsPct(st) {
    if (!st) return null;
    const sum = (st.timeOn || 0) + (st.timeOff || 0);
    if (!(sum > 0)) return null;
    return Math.round(((st.timeOff || 0) / sum) * 1000) / 10;
  }
  function bahnStatP1Stand() {
    if (!raceWarBahnModus) return { fl: null, ab: null };
    return {
      fl: bahnStatP1.gepruefteRunden > 0 || bahnStatP1.fehllesRunden > 0 ? (bahnStatP1.fehllesRunden | 0) : null,
      ab: bahnStatAbseitsPct(bahnStatP1),
    };
  }
  function bahnRundeAuswerten(gelesen, tilesOpt) {
    const tiles = tilesOpt || currentTrackTiles;
    if (!Array.isArray(tiles) || tiles.length < 3) return null;
    if (typeof chKlasse !== 'function' || typeof chLcs !== 'function') return null;
    const soll = tiles.slice(1).map((x) => chKlasse(x.type));
    const ist = (gelesen || []).filter((c) => !isStartCode(c) && c !== TILE_OFFTRACK && c !== 0xff).map(chKlasse);
    const spiegel = soll.slice().reverse().map((k) => (k === 'R' ? 'L' : k === 'L' ? 'R' : k));
    const erkannt = Math.max(chLcs(soll, ist), chLcs(spiegel, ist));
    const nichtGelesen = Math.max(0, soll.length - erkannt);
    const anteilNicht = soll.length > 0 ? nichtGelesen / soll.length : 0;
    return { erkannt, soll: soll.length, gelesen: ist.length, nichtGelesen, anteilNicht, mehrAls10: anteilNicht > 0.10 };
  }
  function raceFehllesUngueltigAn() {
    if (imMpRegeln && typeof imMpRegeln.fl === 'boolean') return imMpRegeln.fl;
    const el = $('race-fehlles-ungueltig');
    return el ? !!el.checked : true;
  }
  function raceStrafenAktiv() { return raceFehllesUngueltigAn(); }
  function onlineSpeichernErlaubt() { return raceStrafenAktiv(); }
  function aktivesAusdruckFoto() {
    try {
      if (typeof im !== 'undefined' && im && im.an && im.raum && typeof imPlanSt === 'function') {
        const st = imPlanSt(im.raum.plan);
        if (st && st.d) {
          const f = (typeof imIstHost === 'function' && imIstHost() && im.druck && im.druck.foto) || (im.foto && im.foto.daten) || '';
          if (f) return f;
        }
      }
    } catch (e) { /* egal */ }
    return (typeof konsoleFoto === 'function' && konsoleFoto()) || '';
  }

  // ---- Flying start ----
  // 'formation' is a fourth live state alongside countdown/racing/finishing: the cars are
  // moving and laps are NOT being counted yet. It ends when any car crosses start/finish,
  // which is what "sobald das erste Auto über Start fährt" means literally.
  let raceFlying = false;
  let raceGridOrder = [];      // device ids, first = pole
  let raceFormationLap = false;
  let raceStartedAt = null;
  // Zeitpunkt von Gruen (stehender Start). Die Reihenstaffel der Ghosts zaehlt davon.
  let raceGreenAt = null;
  // v1.4.54: Zeit von Gruen bis zum Beginn der ersten gewerteten Runde von Spieler 1 (Reaktion, Anlauf bis
  // zur Linie). Die anderen Autos tragen sie in car.race.vorlauf. Die Wertung (Ergebnis, Uebersicht,
  // Meisterschaft) rechnet Vorlauf + Rundensumme = Zeit seit Gruen bis zur letzten Ueberfahrt, damit bei
  // gleicher Rundenzahl gewinnt, wer zuerst ueber die Linie kam - und nicht, wer weiter hinten losfuhr.
  let raceVorlaufMs = 0;
  let raceClockTimer = null;

  // Was in der Rundenkachel steht. Drei Faelle, und der dritte ist der Grund fuer diese
  // Funktion: bei einem Zeitlimit gibt es keine Zielrundenzahl, und eine hinzuschreiben
  // waere erfunden.
  function raceLapTarget(gefahren) {
    if (raceMode === 'laps') return gefahren + ' / ' + (raceLimit + fruehstartZielPlus(1));
    if (RACE_MODES[raceMode].timed && raceStartedAt !== null) {
      const restMs = Math.max(0, raceLimit * 60000 - (rennZeitJetzt() - raceStartedAt));
      const s = Math.floor(restMs / 1000);
      return gefahren + ' \u00b7 ' + Math.floor(s / 60) + ':'
             + String(s % 60).padStart(2, '0');
    }
    return String(gefahren);
  }

  function raceLimitReached() {
    if (raceState !== 'racing') return false;
    // v1.8.175 BESTELLT: "Training should have a duration of infinite like it was before"
    // Training endet nie ueber die Uhr; nur Time Attack (bestzeit) darf noch ein optionales Zeitlimit nutzen.
    if (raceMode === 'practice') return false;
    if (raceMode === 'bestzeit') {
      return raceLimit > 0 && raceStartedAt !== null && (rennZeitJetzt() - raceStartedAt) >= raceLimit * 60000;
    }
    if (!RACE_MODES[raceMode].timed) return false;
    if (raceMode === 'laps') {
      // Je Auto sein Ziel: Fruehstart-Zusatzrunde (v1.3.132) zaehlt nur fuer diesen Fahrer.
      // v1.8.166: ferne Online-Gegner loesen das Ziel ueber imZielPruefen/mpZielPruefen aus.
      return raceAllCars().some(c => c.role !== 'online' && c.laps.length >= raceLimit + fruehstartZielPlus(spielerPlatzVonRolle(c.role)));
    }
    return raceStartedAt !== null && (rennZeitJetzt() - raceStartedAt) >= raceLimit * 60000;
  }

  // ---- Knockout-Wertung (experimentell) ----
  // Die Mitspieler, die in Knockout und Derby zaehlen (v0.9.17): im Mehrspieler-Modus Platz 2
  // wie bisher immer (der Selbsttest setzt nur zweiSpieler und die Leben), weitere Plaetze nur,
  // wenn sie ein Auto fahren.
  function wertungsMitspieler() {
    if (typeof zweiSpieler === 'undefined' || !zweiSpieler) return [];
    return zusatzPlaetze().filter((z) => z.nr === 2 || z.car);
  }
  function knockoutGeisterZaehlen() {
    let n = 0;
    for (const c of garage) if (c && c.role === 'ghost' && c.ghost && c.ghost.running && !c.ghost.eliminated) n++;
    return n;
  }
  // Ein Geist ist raus (von der Bahn gerammt): im Knockout stoppen und Wertung pruefen.
  function knockoutGeistRaus(car) {
    if (!knockoutLaeuft || !car || !car.ghost || car.ghost.eliminated) return;
    car.ghost.eliminated = true;
    if (typeof stopGhost === 'function') stopGhost(car);
    knockoutGeister = knockoutGeisterZaehlen();
    if (typeof playTone === 'function') {   // positiver Ton
      playTone(880, 0.06, 'sine', 0.2);
      rennZeitTimeout(() => playTone(1320, 0.09, 'sine', 0.2), 45);
    }
    showHudToast(t('Geist raus · noch {n} Geister').replace('{n}', knockoutGeister));
    knockoutPruefen();
  }
  // Ein Mensch verliert ein Leben (Abkommen von der Bahn).
  // v0.9.51 BESTELLT: "Leben werden korrekt abgezogen, spiele dazu noch einen traurigen
  // kurzen Ton ab. Wenn alle Leben weg sind, dann Game-over-Ton abspielen und Rennende
  // anzeigen." Der traurige Ton nur, wenn es WEITERGEHT - beim letzten Leben kommt der
  // Game-over-Ton aus knockoutEnde, zwei Toene uebereinander waeren Brei.
  function knockoutLebenVerlieren(wer) {
    if (!knockoutLaeuft) return;
    const z = wer >= 2 ? zusatzPlatz(wer) : null;
    if (z) z.koLeben = Math.max(0, z.koLeben - 1);
    else knockoutLeben = Math.max(0, knockoutLeben - 1);
    showHudToast(t('Spieler {s}: noch {n} Leben').replace('{s}', z ? String(wer) : '1').replace('{n}', z ? z.koLeben : knockoutLeben));
    if (knockoutUrteil() !== 'geister') playLebenWeg();
    knockoutPruefen();
  }
  // Ein Leben weg: zwei fallende Sinustoene, G4 nach Es4 - kurz, traurig, nicht schrill.
  function playLebenWeg() {
    if (typeof playTone !== 'function') return;
    playTone(392, 0.16, 'sine', 0.24);
    rennZeitTimeout(() => playTone(311, 0.26, 'sine', 0.24), 170);
  }
  // Game over: vier absteigende Halbtoene, der letzte lang - das bekannte "wah wah wah
  // waaah". Rechteck, damit es auch aus dem Handylautsprecher kommt (alles ueber 250 Hz).
  const GAME_OVER_NOTEN = [{ hz: 330, ab: 0, dauer: 0.22 }, { hz: 311, ab: 0.26, dauer: 0.22 },
                           { hz: 294, ab: 0.52, dauer: 0.22 }, { hz: 277, ab: 0.78, dauer: 0.8 }];
  function playGameOver() {
    if (typeof playTone !== 'function') return;
    for (const n of GAME_OVER_NOTEN) rennZeitTimeout(() => playTone(n.hz, n.dauer, 'square', 0.15), n.ab * 1000);
  }
  // Ende: alle Geister raus -> Sieg; alle Menschen raus -> Niederlage.
  // Die Entscheidung allein, ohne Folgen (v0.9.16, fuer den Selbsttest): null = weiter.
  function knockoutUrteil() {
    const menschenRaus = knockoutLeben <= 0 && wertungsMitspieler().every((z) => z.koLeben <= 0);
    if (knockoutGeister <= 0) return 'menschen';
    if (menschenRaus) return 'geister';
    return null;
  }
  function knockoutPruefen() {
    if (!knockoutLaeuft) return;
    const u = knockoutUrteil();
    if (u) knockoutEnde(u);
  }
  function knockoutEnde(sieger) {
    if (!knockoutLaeuft || knockoutSieger) return;
    knockoutSieger = sieger;
    knockoutLaeuft = false;
    if (sieger === 'menschen') {
      if (typeof playRaceEndFanfare === 'function') playRaceEndFanfare(true);
      showHudToast(t('Knockout: Menschen gewinnen!'));
    } else {
      if (!fanfareKlang(false)) playGameOver();
      showHudToast(t('Knockout: Geister gewinnen.'));
    }
    if (typeof finishRace === 'function') finishRace(false);
  }

  // ---- Demolition-Derby-Wertung (experimentell) ----
  // Sieg nach Kills (meiste Abschuesse). Health 0-100; frontal -10 %, von der Seite gerammt
  // -20 %. Bei 0 % bleibt das Auto stehen, die Lichter flackern nur noch. Geister haben
  // ebenfalls Health.
  function derbyGeisterZaehlen() {
    let n = 0;
    for (const c of garage) if (c && c.role === 'ghost' && c.ghost && !c.ghost.derbyAus) n++;
    return n;
  }
  // Schaden fuer ein Derby-Auto (wer 1/2 = Spieler, wer = car-Objekt = Geist). `schuetze`
  // ist der Urheber (1 oder 2) fuer die Abschuss-Zuschreibung.
  function derbySchaden(wer, wert, schuetze) {
    if (!derbyLaeuft) return;
    let car = null;
    if (wer === 1) { derbyHealth = Math.max(0, derbyHealth - wert); if (derbyHealth <= 0 && !derbyTot1) { derbyTot1 = true; physEngine.state.speedKmh = 0; } }
    else if (wer >= 2) { const z = zusatzPlatz(wer); z.derbyHealth = Math.max(0, z.derbyHealth - wert); if (z.derbyHealth <= 0 && !z.derbyTot) { z.derbyTot = true; z.motor.state.speedKmh = 0; } }
    else if (wer && wer.ghost) { car = wer; }
    if (car) {
      car.ghost.derbyHealth = Math.max(0, (car.ghost.derbyHealth || DERBY_MAX) - wert);
      if (car.ghost.derbyHealth <= 0 && !car.ghost.derbyAus) derbyGeistRaus(car, schuetze);
    }
    derbyPruefen();
  }
  // Ein Geist ist ausgeschaltet: Abschuss fuer den Spieler, der ihn getroffen hat.
  function derbyGeistRaus(car, schuetze) {
    if (!car || !car.ghost || car.ghost.derbyAus) return;
    car.ghost.derbyAus = true;
    if (typeof stopGhost === 'function') stopGhost(car);
    const zs = schuetze >= 2 ? zusatzPlatz(schuetze) : null;
    if (zs) zs.derbyKills++; else derbyKills++;
    const kills = zs ? zs.derbyKills : derbyKills;
    if (typeof playTone === 'function') {   // positiver Ton fuer den Abschuss
      playTone(880, 0.06, 'sine', 0.2);
      rennZeitTimeout(() => playTone(1320, 0.09, 'sine', 0.2), 45);
    }
    // Die Kills dessen, der getroffen hat (v0.9.16; vorher immer die von Spieler 1).
    showHudToast(t('Geist aus') + ' · ' + t('Spieler {n}').replace('{n}', zs ? schuetze : 1) + ' · Kills ' + kills);
    derbyPruefen();
  }
  // Aufprall-Schaden fuer den Spieler (head-on 10 %, sonst 20 %).
  function derbyAufprall(wer, richtung) {
    if (!derbyLaeuft) return;
    // v0.9.36: mit gemessener Richtung - vorn eingeschlagen kostet 10 %, getroffen 20 %.
    const frontal = richtung && richtung !== 'unbekannt' ? richtung === 'vorn' : derbyFrontal(wer);
    derbySchaden(wer, frontal ? 10 : 20);
  }
  // Head-on, wenn der Gyro stark nach vorne ausschlaegt (x-Achse dominiert). Sonst Seite/Ramme.
  // Der Kreisel ist der von Auto 1 (v0.9.16): fuer Auto 2 gilt deshalb immer "Seite" - vorher
  // entschied dort der Kreisel des falschen Autos.
  function derbyFrontal(wer) {
    if (wer >= 2) return false;
    if (typeof gyroRaw !== 'undefined' && gyroRaw) {
      return Math.abs(gyroRaw.x) >= Math.abs(gyroRaw.y) * 1.3;
    }
    return false;
  }
  // Ende: der Spieler mit den meisten Kills gewinnt. Bei Gleichstand: der mit mehr Health.
  function derbyPruefen() {
    if (!derbyLaeuft) return;
    const u = derbyUrteil();
    if (u) derbyEnde(u);
  }
  // Die Entscheidung allein, ohne Folgen (v0.9.16, fuer den Selbsttest): null = weiter.
  // Alle, die im Derby mitfahren: Spieler 1, die Mitspieler und JEDES Ghost-Auto der Garage
  // (auch eines, dessen Ghost-Zustand noch nicht gebaut ist - dann mit voller Health).
  function derbyTeilnehmer() {
    const tn = [{ id: 'p1', health: derbyHealth, kills: derbyKills, lebt: derbyHealth > 0 }];
    for (const z of wertungsMitspieler()) {
      tn.push({ id: 'p' + z.nr, health: z.derbyHealth, kills: z.derbyKills, lebt: z.derbyHealth > 0 });
    }
    for (const c of garage) {
      if (!c || c.role !== 'ghost') continue;
      const g = c.ghost || {};
      tn.push({ id: 'geist', health: g.derbyHealth === undefined ? DERBY_MAX : g.derbyHealth,
                kills: g.derbyKills || 0, lebt: !g.derbyAus });
    }
    return tn;
  }
  // GEMELDET (v0.9.28): "Wenn ein Auto gegen die Wand faehrt, kommt sofort der Spiel-zu-Ende-
  // Sound." Ohne Ghosts in der Garage galt "alle Geister raus" schon beim ersten Crash als
  // erfuellt, und das erste derbyPruefen() beendete das Derby. Jetzt: Ende nur, wenn jemand
  // das Kill-Ziel hat oder hoechstens noch EIN Teilnehmer faehrt - und allein (ohne Gegner)
  // endet ein Derby nie von selbst, nur von Hand.
  function derbyUrteil() {
    const tn = derbyTeilnehmer();
    const ziel = raceLimit;
    if (ziel > 0) {
      const mensch = tn.find((x) => x.id !== 'geist' && x.kills >= ziel);
      if (mensch) return mensch.id;
      if (tn.some((x) => x.id === 'geist' && x.kills >= ziel)) return 'geist';
    }
    if (tn.length < 2) return null;
    const lebend = tn.filter((x) => x.lebt);
    if (lebend.length >= 2) return null;
    if (lebend.length === 1) return lebend[0].id;
    const reihe = tn.slice().sort((x, y) => y.kills - x.kills || y.health - x.health);
    return reihe[0].id;
  }
  function derbyEnde(sieger) {
    if (!derbyLaeuft || derbySieger) return;
    derbySieger = sieger; derbyLaeuft = false;
    if (sieger === 'p1') { if (typeof playRaceEndFanfare === 'function') playRaceEndFanfare(true); showHudToast(t('Derby: Spieler 1 gewinnt!')); }
    else if (/^p[2-9]$/.test(sieger)) { if (typeof playRaceEndFanfare === 'function') playRaceEndFanfare(true); showHudToast(t('Derby: Spieler {n} gewinnt!').replace('{n}', sieger.slice(1))); }
    else { if (!fanfareKlang(false) && typeof playTone === 'function') { playTone(200, 0.12, 'square', 0.16); rennZeitTimeout(() => playTone(140, 0.16, 'square', 0.14), 70); rennZeitTimeout(() => playTone(110, 0.2, 'square', 0.12), 160); } showHudToast(t('Derby: Geist gewinnt.')); }
    if (typeof finishRace === 'function') finishRace(false);
  }
  // ---- DERBY-COCKPIT (v0.8.126) ----
  // BESTELLT: "nur der Mittelteil (Gang, Tempo, Drehzahl), die Lichter darueber und
  // Health-Balken aller Teilnehmer." Die Klasse `derby` auf #race-dash blendet die
  // Seitenteile und die Reifenleiste aus (CSS in 00-index.head.html); hier wird nur der
  // Balkeninhalt geschrieben. Aufgerufen aus updateRaceScreen() (50-drive.js).
  function derbyCockpitMalen() {
    const dash = $('race-dash');
    const host = $('derby-health');
    if (!dash || !host) return;
    const aktiv = derbyLaeuft && (raceState === 'racing' || raceState === 'countdown');
    dash.classList.toggle('derby', !!aktiv);
    if (!aktiv) { host.innerHTML = ''; return; }
    const nameFarbe = (c) => {
      try { return { name: garageLabel(c), farbe: carColor(c).hex }; }
      catch (e) { return { name: '?', farbe: '#8b99b4' }; }
    };
    const teile = [];
    teile.push({ name: t('Du'), farbe: '#2ee06a', health: derbyHealth, kills: derbyKills,
                 aus: derbyHealth <= 0 });
    for (const z of wertungsMitspieler()) {
      teile.push({ name: t('Spieler {n}').replace('{n}', z.nr), farbe: SPIELER_FARBE[z.nr] || '#ffb02e',
                   health: z.derbyHealth, kills: z.derbyKills, aus: z.derbyHealth <= 0 });
    }
    for (const c of garage) {
      if (c && c.role === 'ghost' && c.ghost) {
        const nf = nameFarbe(c);
        teile.push({ name: nf.name, farbe: nf.farbe, health: c.ghost.derbyHealth || 0,
                     kills: c.ghost.derbyKills || 0, aus: !!c.ghost.derbyAus });
      }
    }
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    // BESTELLT (v0.9.21): "Gesundheit ganz gross anzeigen" - die eigene als grosse Zahl vorn.
    const ich = teile[0];
    const farbeH = ich.health > 50 ? '#2ee06a' : ich.health > 25 ? '#ffb02e' : '#ff5252';
    host.innerHTML = '<div class="derby-gross" style="color:' + farbeH + '">'
      + Math.round(ich.health) + '<small>%</small><span>' + t('Health') + ' \u00b7 ' + ich.kills + ' Kills</span></div>'
      + teile.map((t) =>
      '<div class="derby-balken' + (t.aus ? ' aus' : '') + '">'
      + '<div class="db-kopf"><span class="db-name" style="color:' + esc(t.farbe) + '">'
      + esc(t.name) + '</span><span class="db-wert">' + Math.round(t.health) + '% · ' + t.kills
      + '</span></div>'
      + '<div class="db-leiste"><i style="width:' + Math.max(0, Math.min(100, t.health))
      + '%;background:' + esc(t.farbe) + '"></i></div></div>').join('');
  }
  // Im Derby: nahe Geister werden vom fahrenden Spieler gerammt (sie verlieren 20 % Health).
  const DERBY_RAM_TILES = 4, DERBY_RAM_KMH = 30;
  const DERBY_TREFFER_MS = 1000;
  function derbyTick() {
    if (!derbyLaeuft || raceState !== 'racing') return;
    const ort = typeof spielerOrtGes === 'function' ? spielerOrtGes() : null;
    const tempo = Math.abs(physEngine.state.speedKmh);
    if (ort === null) return;
    for (const c of garage) {
      if (c.role !== 'ghost' || !c.ghost || c.ghost.derbyAus) continue;
      const dist = Math.abs(ghostOrtGes(c) - ort);
      // EIN Treffer je Annaeherung (v0.9.16): vorher zog jeder 45-ms-Takt 20 % ab, ein naher
      // Ghost war nach fuenf Takten (0,2 s) raus. Jetzt hoechstens ein Treffer je Sekunde.
      const jetzt = rennZeitJetzt();
      if (dist < DERBY_RAM_TILES && tempo > DERBY_RAM_KMH && jetzt - (c.ghost.derbyTrefferAt || 0) > DERBY_TREFFER_MS) {
        c.ghost.derbyTrefferAt = jetzt;
        derbySchaden(c, 20, 1);
      }
    }
  }

  // ---- Die erste Bewegung nach Gruen -------------------------------------------------
  //
  // BESTELLT: "Zeit soll anfangen zu zaehlen, sobald das erste Auto sich in Bewegung
  // setzt." Beobachtet wird das FAHRERAUTO (bzw. beide, im Zwei-Spieler-Modus) und nicht
  // die Ghosts: die fahren beim Gruen ohnehin autonom los, waehrend ein Mensch eine echte
  // Reaktionszeit hat - und genau die soll nicht in die erste Rundenzeit einfliessen.
  //
  // FAEHRT NIEMAND, WARTET NIEMAND: ohne ein Auto auf "Steuern" (auch nicht auf "Spieler
  // 2") gibt es keine Reaktion, auf die zu warten waere - dieselbe Bedingung wie bei der
  // Zielflagge weiter oben (finishRace() ohne Fahrer im Feld).
  function raceMoveErkannt() {
    // v0.9.43: 3 ANGEZEIGTE km/h. Hier stand 3 - verglichen mit speedKmh, und das ist das
    // MODELLTEMPO (Vollgas 4,0). Die Rennuhr startete also erst bei 75 % der
    // Hoechstgeschwindigkeit (rund 220 km/h auf dem Tacho); wer das auf einer kurzen Strecke
    // nie erreichte, fuhr Runden, die nicht zaehlten - und das Rennen endete nie. GEMELDET:
    // "Ende des Rennens wird immer noch nicht getriggert ... 3 Runden".
    const SCHWELLE_KMH = 3 / REAL_SCALE;
    const fahrer = (c) => c.role === 'player' || (zweiSpieler && /^player[2-9]$/.test(c.role));
    if (!garage.some(fahrer)) return true;
    if (playerCar && Math.abs(physEngine.state.speedKmh) > SCHWELLE_KMH) return true;
    for (const z of zusatzAktiv()) if (Math.abs(z.motor.state.speedKmh) > SCHWELLE_KMH) return true;
    return false;
  }

  // ---- FRUEHSTART: kurz ausbremsen statt Zeitstrafe (v0.8.38/39) -----------------------
  // BESTELLT: "Bei allen Rennen / Challenges mit Ampel ... fuer Fruehstarts - mach keine
  // Zeitstrafe, sondern bremse das Auto dann nochmal kurz ab, nachdem es angefahren ist."
  // Faehrt ein Auto waehrend des Countdowns an (dieselbe Schwelle wie raceMoveErkannt), ist es
  // ein Fruehstart. Die Ampel laeuft weiter. Nach Gruen, sobald das Auto faehrt, gibt es 2 s
  // kein Gas und eine Bremsung (50-drive.js, physicsStep). Je Auto getrennt.
  // v0.9.43: 3 angezeigte km/h im Modelltempo (siehe raceMoveErkannt) - vorher 3 Modell-km/h,
  // also 75 % der Hoechstgeschwindigkeit, und damit wurde praktisch kein Fruehstart erkannt.
  const FRUEHSTART_KMH = 3 / REAL_SCALE, FRUEHSTART_STRAFE_MS = 2000, FRUEHSTART_BREMSE = 0.6;
  const fruehstart = { 1: { frueh: false, warten: false, bis: 0 }, 2: { frueh: false, warten: false, bis: 0 },
                      3: { frueh: false, warten: false, bis: 0 }, 4: { frueh: false, warten: false, bis: 0 } };
  const FRUEH_SPIELER = [1, 2, 3, 4];
  let fruehstartTimer = null;
  function fruehstartTempo(w) {
    try { return Math.abs(motorVon(w).state.speedKmh || 0); } catch (e) { return 0; }
  }
  function fruehstartReset() {
    if (fruehstartTimer) { clearInterval(fruehstartTimer); fruehstartTimer = null; }
    FRUEH_SPIELER.forEach((w) => Object.assign(fruehstart[w], { frueh: false, warten: false, bis: 0,
      zugeschlagen: false, gas: false, zeit: false, extra: false, extraGefahren: false }));
  }
  // ---- FRUEHSTART ALS STRAFE (v1.3.115, ueberarbeitet 1.3.132) ----------------------
  // BESTELLT: "Wenn die Ampel an ist, erlaube mir nicht, Gas zu geben. Wer Gas gibt
  // (Spieler 1, 2, 3, Multiplayer), soll eine Durchfahrtsstrafe bekommen. Fuege dazu eine
  // Rennoptionen-Option ein (Strafe fuer Fruehstart: pit (Standard), 5 s Zeitstrafe,
  // Zusatzrunde, keine)." Waehrend Rot ist das Gas gesperrt (50-drive.js physicsStep, im
  // RC-Modus 20-protocol.js); der Versuch wird am Gas-INPUT erkannt (fruehstartGasPruefen),
  // nicht an der Bewegung.
  //   pit    die Durchfahrtsstrafe der Zufallsevents (zev.strafe, 74-zufallsevents.js): beim
  //          naechsten Boxenstopp abgeleistet (leerer Plan, 2 s), fuer Spieler 1 UND 2/3; nicht
  //          abgeleistet bis Rennende = +20 s in racePenaltyMs/strafeMsVon (Strafen-Spalte "DT").
  //   5s     +5 s auf die erste Runde (fruehstartZuschlag).
  //   extra  eine Soll-Runde mehr fuer DIESEN Fahrer (fruehstartZielPlus), nur im Rundenrennen;
  //          in allen anderen Modi gilt die Durchfahrt (Option dort ausgegraut).
  // In Challenges gilt immer die Zeitstrafe: dort gibt es weder Strafen-Spalte noch Rundenziel
  // je Fahrer, eine Durchfahrt liefe ins Leere.
  const FRUEHSTART_ZEIT_MS = 5000;
  // Gas-Eingabe, ab der ein Fruehstart zaehlt. throttleY/z.throttle kommen schon NACH der Totzone
  // der Belegung (applyDeadzone mit TRIGGER_DEADZONE, 90-ghosts.js: innerhalb exakt 0, danach von
  // 0 an neu skaliert); die 5 % sind nur ein Rand gegen ein gestreiftes Touch-Pedal.
  const FRUEHSTART_GAS_SCHWELLE = 0.05;
  function fruehstartStrafe() {
    if (typeof challengeLaeuft === 'function' && challengeLaeuft()) return '5s';
    const el = $('race-fruehstart-strafe');
    const v = el ? el.value : 'pit';
    if (v === 'extra' && raceMode !== 'laps') return 'pit';
    return ['pit', '5s', 'extra', 'keine'].indexOf(v) >= 0 ? v : 'pit';
  }
  function fruehstartGasSetzen(w, ja) { const f = fruehstart[w]; if (f) f.gas = !!ja; }
  function fruehstartGas(w) { const f = fruehstart[w]; return !!(f && f.gas); }
  // Rot = Countdown beim stehenden Start. Bei fliegendem Start rollt das Feld in Formation.
  function fruehstartGasSperre(w) { return raceState === 'countdown' && !raceFlying; }
  // IM SENDETAKT gerufen (physicsStep, physicsStepVon, im RC-Modus aus dem Herzschlag): true =
  // Gas sperren. Merkt den Versuch; die Strafe vergibt der 100-ms-Zeitgeber fruehstartBeginnen.
  // Keine Allokation, kein DOM.
  function fruehstartGasPruefen(w, gasEingabe) {
    if (raceState !== 'countdown' || raceFlying) return false;
    if (gasEingabe > FRUEHSTART_GAS_SCHWELLE) { const f = fruehstart[w]; if (f) f.gas = true; }
    return true;
  }
  function fruehstartAnwenden(w) {
    const strafe = fruehstartStrafe(), f = fruehstart[w];
    if (!f) return;
    const wer = w >= 2 ? 'P' + w + ': ' : '';
    if (strafe === '5s') {
      f.zeit = true;
      rennEreignisStrafe(w, FRUEHSTART_ZEIT_MS / 1000);
      showHudToast(wer + t('Frühstart') + ' +' + FRUEHSTART_ZEIT_MS / 1000 + ' s');
    } else if (strafe === 'extra') {
      // NICHT raceLimit += 1: das verlaengerte das Rennen fuer ALLE und blieb fuer das naechste stehen.
      f.extra = true;
      showHudToast(wer + t('Frühstart') + ': ' + t('Zusatzrunde'));
    } else if (strafe === 'pit') {
      if (typeof zevStrafeDazu === 'function') zevStrafeDazu(w);
      showHudToast(wer + t('Frühstart') + ': ' + t('Durchfahrt (Boxengasse)'));
    }
    log(wer + 'Fruehstart: Strafe ' + strafe + '.', 'err');
  }
  // +5 s auf die erste Runde, einmal. Die Meldung kam schon beim Fruehstart (fruehstartAnwenden).
  function fruehstartZuschlag(w, rundenIndex) {
    const f = fruehstart[w];
    if (!f || !f.zeit || f.zugeschlagen || rundenIndex !== 0) return 0;
    f.zugeschlagen = true;
    return FRUEHSTART_ZEIT_MS;
  }
  // Zusatzrunde: so viele Runden mehr braucht Spieler w bis ins Ziel (0 oder 1). Gelesen von
  // raceLimitReached (Flagge je Auto), playerLapCrossed (Ziel von Spieler 1), raceLapTarget/
  // statusRest (Anzeige) und mpEigenerStand (WLAN: gemeldete Runden).
  function fruehstartZielPlus(w) {
    const f = fruehstart[w];
    return f && f.extra && raceMode === 'laps' ? 1 : 0;
  }
  function fruehstartBeginnen() {
    fruehstartReset();
    fruehstartTimer = setInterval(() => {
      if (rennPauseAktiv()) return;
      if (raceState !== 'countdown') return;
      FRUEH_SPIELER.forEach((w) => {
        if (w >= 2 && !(zweiSpieler && zusatzPlatz(w) && zusatzPlatz(w).car)) return;
        if (!fruehstart[w].frueh && fruehstartGas(w)) {
          fruehstart[w].frueh = true;
          fruehstartAnwenden(w);
          showHudToast(w >= 2 ? t('Frühstart Spieler {n}!').replace('{n}', w) : t('Frühstart!'));
          if (typeof ampelFruehstartMelden === 'function') ampelFruehstartMelden();   // v1.6.60: Startampel blinkt gelb
        }
      });
    }, 100);
  }
  function fruehstartGruen() {
    if (fruehstartTimer) { clearInterval(fruehstartTimer); fruehstartTimer = null; }
    let jemand = false;
    FRUEH_SPIELER.forEach((w) => { if (fruehstart[w].frueh) { fruehstart[w].warten = true; jemand = true; } });
    // Das Banner "DURCHFAHRT: BOX" malt zevBannerMalen nur bei 'racing'; der Aufrufer setzt das
    // gleich nach dieser Funktion.
    if (jemand && typeof zevBannerMalen === 'function') rennZeitTimeout(() => zevBannerMalen(true), 0);
  }
  // Kein Ausbremsen mehr: die Strafe ist die gewaehlte Art.
  function fruehstartStrafeAktiv(w) { return false; }
  function fruehstartGab(w) { const f = fruehstart[w || 1]; return !!(f && f.frueh); }

  function raceClockTick() {
    if (rennPauseAktiv()) return;
    if (raceState !== 'racing') return;
    if (raceAwaitingMove) {
      if (!raceMoveErkannt()) {
        const el = $('race-clock');
        if (el) el.textContent = t('wartet auf die erste Bewegung');
        return;
      }
      raceAwaitingMove = false;
      raceLapStart = rennZeitJetzt();
      raceStartedAt = rennZeitJetzt();
      raceVorlaufMs = raceGreenAt !== null ? Math.max(0, raceLapStart - raceGreenAt) : 0;
      // Die Kachel, auf der das Auto beim Start steht: eine Ziellinie darauf ist keine Runde.
      dashLapZaehler = dashLastTileCounter;
      raceAnlaufZaehler = trackMode === 'on' ? dashLastTileCounter : null;
      sectorReset();
    }
    maybeSwitchRaceWeather();
    wxWechselTick();
    if (typeof derbyTick === 'function') derbyTick();
    const el = $('race-clock');
    if (el) {
      if (!RACE_MODES[raceMode].timed) {
        const up = rennZeitJetzt() - raceStartedAt;
        el.textContent = formatLapTime(up) + ' gefahren';
      } else if (raceMode === 'laps') {
        const best = Math.max(0, ...raceAllCars().map(c => c.laps.length));
        el.textContent = `Runde ${best} / ${raceLimit}`;   // best = vollendete Runden
      } else {
        const left = Math.max(0, raceLimit * 60000 - (rennZeitJetzt() - raceStartedAt));
        el.textContent = formatLapTime(left) + ' übrig';
      }
    }
    if (raceLimitReached()) {
      raceState = 'finishing';
      $('race-status').textContent = 'Zeit/Runden erreicht, laufende Runde zählt noch';
      showHudToast('Letzte Runde');
      // v1.1.3 BESTELLT: "einen Ton fuer 'Zeit abgelaufen, jetzt letzte Runde'".
      playLetzteRundeGlocke();
    }
  }

  // ---- Per-car lap recording ----
  // Same two guards as the dashboard: a code must be seen twice before it is believed, and
  // an immediate repeat of start/finish is ignored. Without them a stuttering counter
  // produces phantom laps, and here it would corrupt the results table of every car.
  // ---- Wieviele Ueberfahrten die Einfuehrungsrunde braucht ---------------------------
  //
  // ZWEI, auf Wunsch - und es ist nicht nur eine Zahl. Bei EINER Ueberfahrt endete die
  // Einfuehrungsrunde, sobald irgendein Auto den Zielstreifen meldete, und das kann der
  // Moment des Gruen selbst sein: ein Auto, das auf oder kurz vor dem Streifen steht, setzt
  // die Start/Ziel-Sperre sofort. Die Einfuehrungsrunde war dann vorbei, bevor sie
  // angefangen hatte - "fliegender Start klappt nicht".
  //
  // Zwischen der ersten und der zweiten Ueberfahrt EINES Autos liegt dagegen immer eine
  // volle Runde, egal wo es gestanden hat. Die Regel braucht dafuer weder eine
  // Positionsbestimmung noch die Aufstellung; sie folgt aus der Bahn.
  //
  // BESTELLT (Phase 12, Punkt 1): "Startaufstellung soll laenger in zwei Spalten bleiben."
  // GHOST_GRID_OFFSET/GHOST_WEAVE (90-ghosts.js) bleiben unveraendert - der Zweierzug
  // selbst war schon richtig getrennt (siehe der Test "Fliegender Start: zwei getrennte
  // Spalten..."), nur die Zeit, die das Feld darin verbringt, war mit EINER
  // Einfuehrungsrunde knapp. formationOffset() wird ausschliesslich waehrend
  // raceFormationLap angewendet (90-ghosts.js:6854, 50-drive.js:2239), also verlaengert
  // dieselbe Zahl beides zugleich: die Zweierkolonne UND die gedrosselte Runde vor
  // Gruen - genau wie bei einer echten Formationsrunde ueblich, wenn sie mehr als eine
  // Runde dauert. Von 2 auf 3: eine zusaetzliche volle Runde im Zweierzug.
  const FORMATION_UEBERFAHRTEN = 3;

  // Je Auto gezaehlt, und "der Erste" ist deshalb kein eigener Begriff: wer als Erster bei
  // zwei ankommt, IST der Erste. Eine Rangliste waere ein zweiter Ort fuer dieselbe Aussage.
  // Der Schluessel ist die Geraete-id, fuer das eigene Auto der feste String 'spieler'.
  let formationZaehler = new Map();
  // v0.9.87 BESTELLT: "Fliegender Start: Ghosts und Spieler sollen wie bei gelber Flagge so
  // lange fahren, bis das erste Auto ueber Start/Ziel zum 2. Mal faehrt." Das Feld steht vor
  // der Linie: die erste Ueberfahrt ist die Startlinie, die zweite das Ende der Runde. Mit
  // Sektoren meldet jede Sektorgrenze eine Ueberfahrt - eine Runde sind dann sektorZiel()
  // Kontakte. Vorher endete die Runde mit Sektoren schon nach dem ersten Drittel.
  function formationNoetig() {
    const k = typeof sektorZiel === 'function' ? Math.max(1, sektorZiel()) : 1;
    return 1 + k;
  }

  function formationUeberfahrt(schluessel) {
    if (!raceFormationLap) return;
    const n = (formationZaehler.get(schluessel) || 0) + 1;
    formationZaehler.set(schluessel, n);
    if (n < formationNoetig()) {
      // Ein Zwischenstand, kein Ereignis: die Meldung sagt, dass es noch eine Runde ist,
      // sonst haelt man die stille Vorbeifahrt fuer einen Fehler.
      showHudToast(t('Einführungsrunde: noch eine Runde'));
      return;
    }
    endFormationLap();
  }

  function endFormationLap() {
    if (!raceFormationLap) return;
    raceFormationLap = false;
    limitFormation = 1; applySpeedLimit();
    updateFlagUi();
    raceLapStart = rennZeitJetzt();
    // v1.7.116: das Zeitlimit zaehlt erst ab Freigabe, nicht schon in der Einfuehrungsrunde.
    if (raceStartedAt !== null) raceStartedAt = raceLapStart;
    garage.forEach(c => { if (c.race) c.race.lapStart = rennZeitJetzt(); });
    setRaceLights('go');
    playTone(1046, 0.30, 'square', 0.22);
    showHudToast(t('Frei, volle Fahrt!'));
    log('Einführungsrunde beendet, Rennen freigegeben.', 'info');
    $('race-status').textContent = t('{m} läuft').replace('{m}', t(RACE_MODES[raceMode].label));
    rennZeitTimeout(() => setRaceLights(0), 900);
  }

  // ---- Die Start/Ziel-Sperre des AUTOS: Byte 15, Bit 3 im Meldekanal ------------------
  //
  // Das Auto setzt sie selbst, sobald es das Startmuster liest, und haelt sie rund eine
  // Sekunde. Ihre STEIGENDE FLANKE ist damit ein Punkt auf der Bahn - der Zielstreifen.
  //
  // Gemessen an den Mitschnitten:
  //   Blockdauer     Median 981 bis 1050 ms
  //   Haeufigkeit    17 Bloecke gegen 16 gezaehlte Runden
  //   Lage           420 ms NACH der alten Regel (Bereich 315 bis 980 ms)
  //   Herkunft       Verbindung 0x200: Bit 3 in 0 % der Schreibbefehle, 0,4 % der Meldungen
  //                  Verbindung 0x202: 100 % geschrieben, 12 % gemeldet
  //                  Also kein Echo unseres eigenen Bytes, sondern eine Meldung des Autos.
  const ZIEL_SPERRE_BIT = 0x08;   // Byte 15
  function zielSperreFlanke(r, b) {
    const jetzt = (b[15] & ZIEL_SPERRE_BIT) !== 0;
    const flanke = jetzt && !r.sperreVor;
    r.sperreVor = jetzt;
    return flanke;
  }

  function carRaceNotify(car, b) {
    if (rennPauseAktiv()) return;
    if (!car.race) car.race = { laps: [], lapStart: null, pending: null, seen: 0,
                                lastActed: 0, lastCount: null };
    const r = car.race;
    const now = rennZeitJetzt();
    // Die Kachel, auf der das Auto stand, als diese Wertung begann (tileCount wird erst
    // NACH diesem Aufruf auf das neue Paket gesetzt).
    if (r.lapZaehler === undefined) r.lapZaehler = car.tileCount === undefined ? null : car.tileCount;

    // DIE SPERRE HAT VORRANG, und sobald ein Auto sie einmal gezeigt hat, gilt nur noch
    // sie. Die alte Regel bleibt fuer Autos, die sie nie melden - sie einfach zu loeschen
    // hiesse, ein Verhalten wegzunehmen, das auf anderen Bahnen vielleicht das einzige ist.
    // v0.9.39: wie bei Spieler 1 (handleDashboardBytes) - eine Linie auf der Kachel der
    // letzten Rundengrenze zieht nur die Uhr nach. Ob das Auto die Linie meldet, merkt sich das AUTO
    // (car.zielGesehen), nicht die Wertung: car.race wird bei jedem Rennstart neu angelegt.
    if (zielSperreFlanke(r, b)) {
      // Im Ausdruck-Modus steigt das Bit auf JEDEM Muster - Runde nur am Startmuster.
      if (trackMode === 'off' && !isStartCode(b[12])) return;
      r.sperreGesehen = true;
      car.zielGesehen = true;
      if (now - r.lastActed < TILE_REPEAT_BLOCK_MS) return;
      r.lastActed = now;
      if (trackMode !== 'off' && r.lapZaehler !== null && b[11] === r.lapZaehler) {
        // v1.4.54: steht das Auto beim Start auf Start/Ziel, beginnt Runde 1 hier (Vorlauf bis hierher).
        if (r.anlauf && r.lapStart !== null) r.vorlauf = Math.max(0, now - r.anlauf.seit);
        if (r.lapStart !== null) r.lapStart = now;
        if (r.sek && r.sek.start !== null) r.sek.start = now;
        if (r.as && r.as.z !== null && r.as.i === 0) r.as.start = now;
        return;
      }
      if (boxDoppeltVon(car, now)) return;
      r.lapZaehler = b[11];
      carLapCrossed(car);
      return;
    }

    const code = b[12], count = b[11];
    // Zeitanteil "jenseits der Bahn" + Abseits-Strafe fuer zusaetzliche lokale Autos (Spieler 1 in handleDashboardBytes).
    if (car !== playerCar && (raceState === 'racing' || raceState === 'finishing') && !raceFormationLap) {
      if (!r.bahnStat) r.bahnStat = bahnStatNeu();
      if (r.bahnStat.timeLast !== null) {
        const dtB = Math.min(0.5, Math.max(0, (now - r.bahnStat.timeLast) / 1000));
        if ((code & 0xff) !== TILE_OFFTRACK) r.bahnStat.timeOn += dtB;
        else { r.bahnStat.timeOff += dtB; r.bahnStat.offLapSec = (r.bahnStat.offLapSec || 0) + dtB; }
      }
      r.bahnStat.timeLast = now;
    } else if (r.bahnStat && r.bahnStat.timeLast !== null) {
      r.bahnStat.timeLast = null;
    }
    // Automatische Sektoren (v1.3.81): neben der Bahn merken, siehe autoSekRunde().
    if (code === TILE_OFFTRACK && r.as && r.as.z !== null && r.as.verdacht < 0) r.as.verdacht = r.as.i;
    if (code !== r.pending) { r.pending = code; r.seen = 1; return; }
    if (++r.seen < 2) return;
    if (r.lastCount === null) { r.lastCount = count; return; }
    if (count === r.lastCount) return;
    r.lastCount = count;
    if (car !== playerCar && raceWarBahnModus && (raceState === 'racing' || raceState === 'finishing') && !raceFormationLap
        && !isStartCode(code) && code !== TILE_OFFTRACK && code !== 0xff) {
      if (!r.bahnStat) r.bahnStat = bahnStatNeu();
      r.bahnStat.gelesen.push(code);
    }
    // Automatische Sektoren: ein Vergleich je Kachelwechsel. Spieler 1 misst in
    // handleDashboardBytes (r.as bleibt bei ihm leer).
    if (r.as && r.as.z !== null && ((count - r.as.z) & 0xff) >= r.as.naechste) autoSekGrenze(r.as, count, now);
    // Der Rueckfall zaehlt nur, solange dieses Auto die Sperre noch nie gemeldet hat.
    // Sonst laege die Runde zweimal: einmal am Anfang des Startbereichs und einmal am
    // Streifen, und die Rundenzeiten wuerden abwechselnd zu kurz und zu lang.
    if (r.sperreGesehen || car.zielGesehen) return;
    // isStartCode und nicht der Vergleich mit einem Wert: das Originalblatt meldet 0x0a,
    // die frueher angenommene 0x01 bleibt daneben gueltig.
    if (!isStartCode(code)) return;
    if (now - r.lastActed < TILE_REPEAT_BLOCK_MS) return;
    r.lastActed = now;
    if (boxDoppeltVon(car, now)) return;
    r.lapZaehler = count;
    carLapCrossed(car);
  }

  // Derselbe Grund wie bei playerLapCrossed(): eine Stelle, die eine Runde zaehlt, und die
  // Testtaste nimmt sie mit.
  function carLapCrossed(car) {
    if (rennPauseAktiv()) return;
    // v0.10.7: das Safety Car faehrt keine Runden - es wartet nur auf Start/Ziel nach Gruen.
    if (car.role === 'safetycar') {
      if (car.ghost && typeof safetyCarLinie === 'function') safetyCarLinie(car);
      return;
    }
    if (!car.race) car.race = { laps: [], lapStart: null, pending: null, seen: 0,
                                lastActed: 0, lastCount: null };
    const r = car.race, now = rennZeitJetzt();
    // DIE AUSLAUFRUNDE endet hier, und nur hier: dieses Auto hat Start/Ziel ueberfahren,
    // also gilt die Zielflagge fuer es. Die Runde wird noch GEWERTET - sie ist gefahren
    // worden, und eine gefahrene Runde zu verschweigen waere die zweite Unwahrheit nach der
    // ersten (dem Stehenbleiben mitten auf der Bahn).
    if (raceState === 'finished' && car.ghost && car.ghost.auslauf) {
      car.ghost.auslauf = false;
      // v1.4.54: im Rundenrennen nur, wer die Zielrunde noch nicht hat (der Sieger faehrt keine Extrarunde).
      const zielSchon = raceMode === 'laps' && r.laps.length >= raceLimit + fruehstartZielPlus(spielerPlatzVonRolle(car.role));
      if (car !== playerCar) autoSekAutoRunde(r, now, r.lapStart !== null && !zielSchon);
      if (r.lapStart !== null && !zielSchon) {
        r.laps.push({ lap: r.laps.length + 1, ms: now - r.lapStart, off: r.offLap || 0, crossedAt: now });
      }
      r.lapStart = null;
      r.anlauf = null;
      finishGhost(car);
      ghostAuslaufFertig();
      return;
    }
    if (raceState !== 'racing' && raceState !== 'finishing') {
      // Auch im freien Fahren hoert Spieler 2 seine Runde - wie Auto 1 (dashLapTimes).
      if (spielerNrVon(car) >= 2 && r.lapStart !== null
          && now - r.lapStart > 2000) {
        r.freiBeste = Math.min(r.freiBeste || Infinity, now - r.lapStart);   // fuer die Regel "halbe beste Runde" (boxDoppeltVon)
        playLapChime(false, spielerTonHoehe(spielerNrVon(car)));
      }
      r.lapStart = now;
      return;
    }
    // During the formation lap this crossing is the START of the race, not a lap.
    if (raceFormationLap) {
      if (car !== playerCar && r.bahnStat) r.bahnStat.gelesen = [];
      if (car !== playerCar) autoSekAutoRunde(r, now, false);
      formationUeberfahrt(String(car.device.id));
      return;
    }
    if (r.anlauf) {
      const a = r.anlauf;
      r.anlauf = null;
      const nK = currentTrackTiles ? currentTrackTiles.length : 0;
      const z = r.lapZaehler !== null && r.lapZaehler !== undefined ? r.lapZaehler : car.tileCount;
      const mitZaehler = trackMode === 'on' && nK >= 3 && a.zaehler !== null && typeof z === 'number';
      if (mitZaehler ? ((z - a.zaehler) & 0xff) < nK / 2 : now - a.seit < rundeMinMs()) {
        if (car !== playerCar && r.bahnStat) r.bahnStat.gelesen = [];
        if (car !== playerCar) autoSekAutoRunde(r, now, false);
        if (mitZaehler) { r.vorlauf = Math.max(0, now - a.seit); r.lapStart = now; }
        return;
      }
    }
    // ---- SEKTOREN JE AUTO ------------------------------------------------------
    //
    // BESTELLT: "Sektorenzeiten im Cockpitscreen und im Diagramm auch mit anzeigen und als
    // eine Art Tabelle". Bisher gab es Sektoren nur fuer das Spielerauto (sectorCrossed);
    // hier zaehlte bei eingeschalteten Sektoren JEDE Ueberfahrt als Runde. Jetzt dieselbe
    // Regel je Auto: sectorCount Kontakte sind eine Runde, dazwischen Sektorgrenzen.
    const sektorZahl = sektorZiel();
    if (sektorZahl > 1) {
      if (!r.sek) r.sek = { start: null, zeiten: [], hist: [], n: 0 };
      const k = r.sek;
      if (k.start === null) k.start = r.lapStart !== null ? r.lapStart : now;
      if (k.start !== now) {
        k.zeiten.push(now - k.start);
        k.n += 1;
      }
      k.start = now;
      if (r.lapStart === null) r.lapStart = now;
      if (k.n < sektorZahl) return;
      k.hist.push(k.zeiten.slice());
      k.zeiten = [];
      k.n = 0;
    }
    const warFinishing = raceState === 'finishing';
    // Automatische Sektoren (v1.3.81): mit der Runde ablegen (gleicher Index wie r.laps),
    // dann an der Linie neu ansetzen. Das Spielerauto misst in playerLapCrossed().
    if (car !== playerCar) autoSekAutoRunde(r, now, r.lapStart !== null);
    if (r.lapStart !== null) {
      let bahnUngueltig = false;
      let offSecCar = 0;
      if (car !== playerCar && r.bahnStat) {
        offSecCar = r.bahnStat.offLapSec || 0;
        r.bahnStat.offLapSec = 0;
        if (raceWarBahnModus || r.bahnStat.gelesen.length > 0) {
          const flErg = bahnRundeAuswerten(r.bahnStat.gelesen);
          r.bahnStat.gelesen = [];
          if (flErg) {
            r.bahnStat.gepruefteRunden++;
            if (flErg.mehrAls10) {
              r.bahnStat.fehllesRunden++;
              if (raceStrafenAktiv() && car.role !== 'ghost') bahnUngueltig = true;
            }
          }
          if (bahnUngueltig) {
            if (spielerNrVon(car) >= 2) playLapChimeUngueltig();
            showHudToast(t('Runde ungültig') + ': ' + garageLabel(car) + ' (' + flErg.erkannt + '/' + flErg.soll + ' ' + t('Teile gelesen') + ')');
            r.offLap = 0;
            r.lapStart = now;
            if (typeof imRundeGefahren === 'function') imRundeGefahren();
            return;
          }
        }
      }
      const nrSp = spielerNrVon(car);
      const abStrafeCar = raceStrafenAktiv() && car.role !== 'ghost' ? Math.round(offSecCar * 2000) : 0;
      const ms = now - r.lapStart + (nrSp >= 2 ? fruehstartZuschlag(nrSp, r.laps.length) : 0) + abStrafeCar, offs = r.offLap || 0;
      r.laps.push({ lap: r.laps.length + 1, ms, off: offs, strafeMs: abStrafeCar, crossedAt: now });
      // v0.10.6: Bestzeit-Modus - auch Spieler 2/3 sammeln Zeiten und Medaillen.
      if (raceMode === 'bestzeit' && spielerNrVon(car) >= 2 && ms >= rundeMinMs()) {
        bestzeitMeldung(bestzeitRunde(ms, car), ms, spielerNrVon(car));
      }
      if (spielerNrVon(car) >= 2) {
        const beste2 = r.laps.every((l) => l.ms >= ms);
        const istBest2 = beste2 && r.laps.length > 1;
        playLapChime(istBest2, spielerTonHoehe(spielerNrVon(car)));
        // BESTELLT: "rundenzeiten von beiden ansagen". Spieler 2 bekommt dieselbe Ansage
        // wie Spieler 1, nur mit dem hoeheren Ton.
        speakLap(ms, istBest2);
      }
      // Jedes NPC-/Zusatzspieler-Rundenereignis prueft die Fuehrungsrunde.
      // Spieler 1 erst im akzeptierten Dashboard-Zaehler (kein Doppeltrigger).
      // v1.9.32: der Lokale Zwilling ist kein Teilnehmer, seine Runde zaehlt nicht.
      if (car !== playerCar && car.role !== 'player' && car.role !== 'online') rennstandRunde();
      // Genau hier liegen Rundenzeit und Abgangszahl zusammen vor, und beides braucht die
      // Annahmeregel des Lernens: schneller UND heil. Eine Runde ist eine Auswertung.
      learnSettle(car, ms, offs);
    }
    r.offLap = 0;
    r.lapStart = now;
    // DIE ZIELFLAGGE, wenn kein Fahrer im Feld ist.
    //
    // raceClockTick() setzt bei erreichtem Limit 'finishing', aber finishRace() rief bis
    // v0.4.55 nur playerLapCrossed(). Fahren NUR Ghosts, gibt es niemanden, der die Flagge
    // holt - das Rennen blieb fuer immer in 'finishing' stehen, mit "Letzte Runde" im HUD.
    // Gemeldet als "wenn nur Ghosts ein Rennen fahren, hoeren sie nach den max Runden nicht
    // auf".
    //
    // NUR OHNE FAHRER, und das ist die Bedingung und keine Vorsicht: ist ein Auto auf
    // "Steuern", darf die Flagge nicht fallen, weil ein Ghost zuerst ueber die Linie kommt -
    // dann waere die angefangene Runde des Fahrers abgeschnitten. Mit Fahrer gilt weiter
    // dessen Ueberfahrt, genau wie vorher.
    // ---- UND AUF AUTO 2 EBENSO -----------------------------------------------------
    //
    // Die Bedingung war "nur ohne Fahrer": ist ein Auto auf "Steuern", darf die Flagge
    // nicht fallen, weil ein Ghost zuerst ueber die Linie kommt - sonst waere die
    // angefangene Runde des Fahrers abgeschnitten. Mit zwei Fahrern gilt dasselbe zweimal,
    // und ohne diese Zeile waere die abgeschnittene Runde die von Auto 2.
    const fahrer = (c) => c.role === 'player'
                          || (zweiSpieler && /^player[2-9]$/.test(c.role));
    // v2.1.69: Faehrt kein P1, beendet die Zieldurchfahrt eines aktiven P2..P4 das Rennen in 'finishing' sauber.
    if (warFinishing && (!garage.some(fahrer) || (!garage.some((c) => c.role === 'player') && fahrer(car)))) finishRace();
    if (car !== playerCar && typeof imRundeGefahren === 'function') imRundeGefahren();
  }

  // ---- Testtaste Q: eine Runde zaehlen, ohne sie zu fahren ----
  // Zum Pruefen der Rundenzaehlung, der Ergebnistabelle und des Rennendes, solange das Auto
  // keine Streckencodes liefert. Bewusst kein eigener Zaehler: Q ruft genau die Funktionen,
  // die eine echte Ueberfahrt von Start/Ziel auch ruft.
  //   Q          eine Runde fuer das gesteuerte Auto
  //   Shift+Q    eine Runde fuer JEDES Auto im Rennen, damit die Tabelle mehrspaltig wird
  function debugCountLap(all) {
    if (all) {
      // Auto 2 gehoert dazu, sonst macht Shift+Q die Tabelle mehrspaltig OHNE es - und
      // genau dafuer ist die Taste da.
      const cars = garage.filter(c => c.role === 'player' || c.role === 'ghost'
                                      || (zweiSpieler && /^player[2-9]$/.test(c.role)));
      cars.forEach(c => { if (c !== playerCar) carLapCrossed(c); });
      if (playerCar) carLapCrossed(playerCar);
      playerLapCrossed();
      showHudToast('TESTRUNDE: ' + (cars.length || 1) + ' AUTO(S)');
      log('Testtaste: eine Runde fuer alle ' + cars.length + ' Autos im Rennen gezaehlt.', 'info');
      return;
    }
    if (playerCar) carLapCrossed(playerCar);
    playerLapCrossed();
    showHudToast('TESTRUNDE GEZAEHLT');
    log('Testtaste: eine Runde fuer das gesteuerte Auto gezaehlt.', 'info');
  }

  // Every car that was connected when the race started, plus the player's own lap list so a
  // session without the Garage still produces a table.
  // Farbpunkt aus einem ERGEBNISDATENSATZ. carDot() erwartet ein Auto mit Geraet, und in
  // den Ergebnissen liegen nur Datensaetze - beim Spielerauto ohne Garage sogar ohne Farbe.
  function ergDot(c) {
    return c.farbe ? '<span class="car-dot" style="background:' + c.farbe + '"></span>' : '';
  }

  function raceAllCars() {
    // `ort` MIT HERAUS: der Ort auf der Schiene, monoton ueber Runden. Er entscheidet die
    // Reihenfolge, solange noch keine Runde abgeschlossen ist - bis hierher war sie in der
    // ersten Runde die Reihenfolge der GARAGE, weil alle Rundenzahlen und Summen null waren
    // und die Sortierung stabil ist. Eine Uebersicht, die eine ganze Runde lang eine
    // erfundene Reihenfolge zeigt, ist schlechter als keine.
    // BESTELLT (diese Runde): "renn ende wird nicht richtig getriggert, es geht für immer
    // weiter bei Rundenrennen." raceLimitReached() (siehe dort) prueft im Rundenmodus
    // c.laps.length gegen raceLimit fuer JEDES Auto aus dieser Liste - und fuer das
    // Spielerauto stand hier immer c.race.laps, ein Zaehler, der von carLapCrossed()/
    // carRaceNotify() gefuellt wird (byte-genaue Sperre/Kachel-Erkennung). Der TATSAECHLICH
    // fahrende Rundenzaehler des Spielers ist aber raceLapTimes, gefuellt von
    // playerLapCrossed() - dieselbe Zweiteilung, die weiter oben schon fuer `ort`
    // beruecksichtigt wird (spielerOrtGes() statt ghostOrtGes() fuer den Spieler). Ohne
    // diesen Fix blieb c.race.laps beim Spieler auf 0 stehen, raceLimitReached() konnte nur
    // ueber einen GHOST ausloesen, und ein Rundenrennen ohne (oder mit zu langsamen) Ghosts
    // endete nie.
    const out = garage.filter(c => c.role !== 'safetycar' && c.role !== 'reinig' && c.role !== 'online').map(c => ({ name: garageLabel(c), role: c.role, id: String(c.device && c.device.id),
                                   farbe: carColor(c).hex, farbeId: carColor(c).id, kennung: c.tag, modellId: carModellWert(c.modellId), alias: c.alias || '',
                                   // Der Ort auf der Schiene. Auto 2 geht ueber
                                   // ghostOrtGes(): es hat seit v0.6.46 einen eigenen
                                   // Ortungssatz, und der ist genau der, aus dem ein Ghost
                                   // seinen Ort rechnet. spielerOrtGes() ist die Fassung
                                   // ohne Argument und gilt nur fuer Auto 1.
                                   ort: (c.role === 'player'
                                     ? spielerOrtGes()
                                     : (typeof ghostOrtGes === 'function' ? ghostOrtGes(c) : null)),
                                   laps: (c.role === 'player' && raceLapTimes.length)
                                     ? raceLapTimes
                                     : (c.race && c.race.laps) || [],
                                   // v1.4.54: Gruen bis Beginn der ersten Runde (siehe raceVorlaufMs).
                                   vorlauf: (c.role === 'player' && raceLapTimes.length)
                                     ? raceVorlaufMs
                                     : (c.race && c.race.vorlauf) || 0,
                                   // Sektorzeiten je vollendete Runde: Spielerauto aus
                                   // sectorHistory, alle anderen aus car.race.sek.
                                   sektoren: c.role === 'player'
                                     ? sectorHistory
                                     : ((c.race && c.race.sek && c.race.sek.hist) || []),
                                   fehllesRunden: !raceWarBahnModus ? null
                                     : (c.role === 'player'
                                         ? (bahnStatP1.gepruefteRunden > 0 || bahnStatP1.fehllesRunden > 0 ? bahnStatP1.fehllesRunden : null)
                                         : (c.race && c.race.bahnStat && (c.race.bahnStat.gepruefteRunden > 0 || c.race.bahnStat.fehllesRunden > 0) ? c.race.bahnStat.fehllesRunden : null)),
                                   abseitsPct: !raceWarBahnModus ? null
                                     : (c.role === 'player'
                                         ? bahnStatAbseitsPct(bahnStatP1)
                                         : (c.race && c.race.bahnStat ? bahnStatAbseitsPct(c.race.bahnStat) : null)) }));
    if (!garage.some(c => c === playerCar) && raceLapTimes.length) {
      // Ohne Garage gibt es kein Geraet und damit keine Farbe: dann bleibt das Feld leer,
      // statt eine zu erfinden.
      out.unshift({ name: 'Spielerauto', role: 'player', farbe: null, kennung: null,
                    laps: raceLapTimes, sektoren: sectorHistory, vorlauf: raceVorlaufMs,
                    fehllesRunden: raceWarBahnModus && (bahnStatP1.gepruefteRunden > 0 || bahnStatP1.fehllesRunden > 0) ? bahnStatP1.fehllesRunden : null,
                    abseitsPct: raceWarBahnModus ? bahnStatAbseitsPct(bahnStatP1) : null });
    }
    // v1.8.166: aktive Online-Gegner auf derselben Strecke mit ihren gemeldeten Runden/Zeiten (97e-echt-online.js).
    if (typeof eoStandDaten === 'function') {
      const fremde = eoStandDaten();
      for (let i = 0; i < fremde.length; i++) out.push(fremde[i]);
    }
    return out;
  }

  function raceStats(laps) {
    if (!laps.length) return null;
    const ms = laps.map(l => l.ms);
    const best = Math.min(...ms), worst = Math.max(...ms);
    const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
    const sd = Math.sqrt(ms.reduce((a, b) => a + (b - mean) ** 2, 0) / ms.length);
    return { n: ms.length, best, worst, mean, sd, total: ms.reduce((a, b) => a + b, 0) };
  }

  // Generic short tone for the countdown lights, distinct from the mellow finish-line
  // chime below (this one is meant to sound crisp/urgent, like a starting signal).
  function playTone(freq, dur, type, gainPeak) {
    if (!soundEnabled || !audioCtx) return;
    const osc = audioCtx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const g = audioCtx.createGain();
    const t = audioCtx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gainPeak || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(tonZiel('ui'));
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // Der Ton an der Ziellinie. "Dueuet", nicht "Blip".
  //
  // Vorher war es ein GLEITTON von 520 auf 280 Hz ueber die ganzen 160 ms, und ein Gleitton
  // ohne stehenden Grundton hat keine Tonhoehe, die man behalten kann - er liest sich als
  // "blip" oder "wupp". Die Rundenzeit ist aber die Sache, auf die man beim Fahren hoert.
  //
  // Jetzt: ein kurzer Anlauf HINEIN (30 ms von einer Quinte darunter), dann 170 ms auf der
  // Zieltonhoehe STEHEN, dann ausklingen. Das Stehen ist der Teil, der aus einem Blip einen
  // Ton macht.
  const LAP_TONE_HZ = 392;          // G4, der Grundton der normalen Runde
  const LAP_BEST_RATIO = 1.1892;    // kleine Terz nach oben, 2^(3/12)

  // beste = true macht denselben Ton eine kleine Terz hoeher, mit einem zweiten Teilton
  // eine Oktave darueber.
  //
  // Warum eine kleine Terz und nicht irgendein Abstand: sie ist der kleinste Schritt, den
  // man ohne Vergleich als "anders" hoert, und sie klingt nach oben offen statt nach
  // Fehlermeldung. Ein groesserer Sprung waere ein Signal, und eine Bestzeit ist kein Alarm,
  // sondern eine gute Nachricht.
  //
  // Der Teilton ist LEISER als der Grundton, nicht lauter. Die Bestzeit soll heller klingen,
  // nicht lauter - lauter waere die naheliegende Wahl und die falsche.
  // ---- Die Rennende-Fanfare: Arcade-Jingle ----------------------------------------------
  //
  // BESTELLT: "Baue den Arcade-Jingle ein" (aus mockup/fanfare-vorschlaege.html), als Ersatz
  // fuer den Rundenzaehler (du-di-di ... daaaa), der ueber 4,9 s dauerte und eher nach Zaehler
  // als nach Sieg klang. "Stage clear" wie am Spielautomaten, rund 2,2 s:
  //
  //     drei Dreiklangslaeufe, je eine Stufe hoeher   C - F - G (je vier Sechzehntel)
  //     dann ein Treffer                              C-Dur ueber zwei Oktaven, gehalten
  //     Glitzern obendrauf                            C7 E7 G7
  //
  // Lead ist eine Pulswelle mit 25 % Tastverhaeltnis (der schnarrende 8-Bit-Klang), der Bass
  // ein Dreieck. ALS TABELLE [Startzeit s, Frequenz Hz, Dauer s, Lautstaerke]: so laesst sich
  // die Melodie aendern, ohne die Wiedergabe anzufassen. Die Lautstaerken sind auf die Spitze
  // der alten Fanfare (~0,2) abgeglichen - gemessen im Mock-up, nicht geschaetzt.
  const FANFARE_TON = { C2: 65.41, C4: 261.63, C5: 523.25, E5: 659.26, F5: 698.46, G5: 783.99,
    A5: 880.00, B5: 987.77, C6: 1046.50, D6: 1174.66, F6: 1396.91, G6: 1567.98,
    C7: 2093.00, E7: 2637.02, G7: 3135.96 };
  function fanfarePartitur() {
    // v1.1.3 GEMELDET: "Ton bei Rennende sollte besser hoerbar sein". V war 0,4 (Abgleich auf
    // die alte Fanfare) - der Lauf lag damit 12-15 dB unter dem Rundenton. Jetzt 1,0; die
    // Spitze faengt der Kompressor in playRaceEndFanfare ab.
    const T = FANFARE_TON, n = [], S = 0.065, V = 1.0;
    const q = (t, f, d, v) => n.push([t, f, d, (v || 0.13) * V]);
    const lauf = (t, a, b, c, dd) => {
      q(t, a, 0.07); q(t + S, b, 0.07); q(t + 2 * S, c, 0.07); q(t + 3 * S, dd, 0.11, 0.15);
    };
    lauf(0.00, T.C5, T.E5, T.G5, T.C6);
    lauf(0.30, T.F5, T.A5, T.C6, T.F6);
    lauf(0.60, T.G5, T.B5, T.D6, T.G6);
    const H = 0.98;                                        // der Treffer
    q(H, T.C4, 1.10, 0.15); q(H, T.E5, 1.10); q(H, T.G5, 1.10); q(H, T.C6, 1.10);
    q(H + 0.03, T.C7, 0.10, 0.09); q(H + 0.16, T.E7, 0.10, 0.07); q(H + 0.29, T.G7, 0.20, 0.07);
    q(H, T.C2, 1.20, 0.26);                                // Bass auf Dreieck (f < 120 Hz)
    return n;
  }
  let fanfareWelle = null;
  function playRaceEndFanfare(sieg) {
    if (!soundEnabled || !audioCtx) return null;
    const echt = fanfareKlang(sieg === undefined ? fanfareSieg() : !!sieg); if (echt) return echt;   // v2.1.6: Blechbläser (80j), sonst der Jingle
    const t0 = audioCtx.currentTime + 0.05;
    const noten = fanfarePartitur();
    // Fourierreihe einer Pulswelle mit Tastverhaeltnis 25 %: Cosinus-Glieder 2/(k*pi) * sin(k*pi*d).
    if (!fanfareWelle) {
      const N = 32, re = new Float32Array(N), im = new Float32Array(N);
      for (let k = 1; k < N; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25);
      fanfareWelle = audioCtx.createPeriodicWave(re, im);
    }
    let ende = 0;
    // Alle Noten auf EINEN Bus mit Kompressor, nicht jede einzeln an destination: der
    // Schlussakkord addiert sich sonst auf ueber 1 und zerrt.
    const bus = audioCtx.createDynamicsCompressor();
    bus.threshold.value = -10; bus.knee.value = 6; bus.ratio.value = 6;
    bus.attack.value = 0.003; bus.release.value = 0.15;
    const busGain = audioCtx.createGain();
    busGain.gain.value = 0.9;
    bus.connect(busGain).connect(tonZiel('ui'));
    for (const [t0n, f, d, v] of noten) {
      const t = t0 + t0n;
      const osc = audioCtx.createOscillator();
      if (f < 120) osc.type = 'triangle'; else osc.setPeriodicWave(fanfareWelle);
      osc.frequency.value = f;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.004);
      g.gain.setValueAtTime(v, t + Math.min(d * 0.5, 0.12));
      g.gain.exponentialRampToValueAtTime(0.0008, t + d);
      osc.connect(g).connect(bus);
      osc.start(t);
      osc.stop(t + d + 0.02);
      ende = Math.max(ende, t0n + d);
    }
    // Zurueck kommt die Partitur, damit ein Test sie nachrechnen kann, ohne zu hoeren.
    return { noten: noten.length, dauer: +ende.toFixed(2) };
  }

  // v1.1.3: "Zeit abgelaufen - letzte Runde". Eine Glocke wie an der Rennstrecke: drei
  // Schlaege, jeder ein Grundton mit zwei unharmonischen Obertoenen (Glockenspektrum
  // 1 : 2,76 : 5,40), deutlich lauter als der Rundenton, damit man sie beim Fahren hoert.
  const LETZTE_RUNDE_GLOCKE = { grund: 784, obertoene: [1, 2.76, 5.4], anteile: [1, 0.45, 0.25],
    schlaege: [0, 0.32, 0.64], dauer: 0.9, laut: 0.32 };
  function playLetzteRundeGlocke() {
    if (!soundEnabled || !audioCtx) return null;
    if (glockeKlang()) return { schlaege: 3 };   // v2.1.6: eine echte Glocke (80j)
    const G = LETZTE_RUNDE_GLOCKE, t0 = audioCtx.currentTime + 0.02;
    G.schlaege.forEach((dt) => {
      G.obertoene.forEach((k, i) => {
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = G.grund * k;
        const g = audioCtx.createGain();
        const t = t0 + dt, v = G.laut * G.anteile[i], d = G.dauer / (1 + i * 0.6);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(v, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0008, t + d);
        osc.connect(g).connect(tonZiel('ui'));
        osc.start(t);
        osc.stop(t + d + 0.02);
      });
    });
    return { schlaege: G.schlaege.length };
  }

  // `hoehe`: Faktor auf die Tonhoehe. BESTELLT: "Rundenton fuer Spieler 2 auch abspielen,
  // aber die Toene sollen alle im selben Stil anders klingen (zB hoeher gepitcht)" - Auto 2
  // bekommt denselben Ton eine Quinte hoeher (x1,5), die Bestzeit-Variante inklusive.
  function playLapChime(beste, hoehe) {
    if (!soundEnabled || !audioCtx) return;
    const t = audioCtx.currentTime;
    const f0 = (beste ? LAP_TONE_HZ * LAP_BEST_RATIO : LAP_TONE_HZ) * (hoehe || 1);

    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    // Hoeher als die alten 900 Hz. Bei 900 saesse der Filter UNTER dem zweiten Teilton und
    // haette ihn weggenommen - die Bestzeit waere dann nur hoeher und nicht heller.
    lp.frequency.value = beste ? 2600 : 1600;

    // Der Spitzenpegel wird fuer die Bestzeit ABGESENKT, damit sie nicht lauter wird.
    //
    // Gemessen ohne diese Absenkung: 0,36 gegen 0,31 Spitze, also 16 Prozent lauter - der
    // zweite Teilton addiert sich eben auf. Und lauter war ausdruecklich nicht gemeint: eine
    // Bestzeit soll HELLER klingen. 0,26 bringt beide auf dieselbe Spitze, und dann bleibt
    // als Unterschied genau das, was der Unterschied sein soll - die Tonhoehe und der
    // Oberton.
    const pegel = beste ? 0.26 : 0.30;
    const summe = audioCtx.createGain();
    summe.gain.setValueAtTime(0.001, t);
    summe.gain.linearRampToValueAtTime(pegel, t + 0.03);
    summe.gain.setValueAtTime(pegel, t + 0.20);
    summe.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    summe.connect(lp).connect(tonZiel('ui'));

    const stimme = (hz, pegel) => {
      const o = audioCtx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(hz / 1.5, t);
      o.frequency.exponentialRampToValueAtTime(hz, t + 0.03);
      const g = audioCtx.createGain();
      g.gain.value = pegel;
      o.connect(g).connect(summe);
      o.start(t);
      o.stop(t + 0.36);
    };
    stimme(f0, 1.0);
    if (beste) stimme(f0 * 2, 0.34);
  }

  // Ungueltige Runde (Challenge: Strecke nicht erkannt oder zu schnell). Ein tiefer, dumpfer
  // Ton statt des hellen Runden-/Bestzeit-Klangs - so hoert man sofort, dass die Runde nicht
  // zaehlt, ohne dass ein Fehler-Dialog den Fahrtablauf stoert.
  // v0.9.51 BESTELLT: "Spiele den Sound fuer ungueltige Runde so ab, dass man ihn besser
  // hoert." Vorher ein Sinus von 190 auf 140 Hz bei 0,16: das liegt unter dem, was ein
  // Handylautsprecher ueberhaupt wiedergibt (ab etwa 250 Hz), und war halb so laut wie der
  // Rundenton. Jetzt zwei kurze Summstoesse, die abwaerts gehen - "aeh-aeh", das bekannte
  // Zeichen fuer "falsch" -, als Rechteck mit Obertoenen bis in den Bereich, den kleine
  // Lautsprecher gut spielen, und lauter als der Rundenton.
  const UNGUELTIG_STOESSE = [{ ab: 0, von: 330, bis: 294, dauer: 0.17 },
                             { ab: 0.22, von: 262, bis: 233, dauer: 0.24 }];
  function playLapChimeUngueltig() {
    if (!soundEnabled || !audioCtx) return;
    const t0 = audioCtx.currentTime;
    const tp = audioCtx.createBiquadFilter();
    tp.type = 'lowpass';
    tp.frequency.value = 1800;
    tp.Q.value = 0.7;
    tp.connect(tonZiel('ui'));
    for (const s of UNGUELTIG_STOESSE) {
      const t = t0 + s.ab;
      const o = audioCtx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(s.von, t);
      o.frequency.linearRampToValueAtTime(s.bis, t + s.dauer);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.34, t + 0.012);
      g.gain.setValueAtTime(0.34, t + s.dauer - 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + s.dauer);
      o.connect(g).connect(tp);
      o.start(t);
      o.stop(t + s.dauer + 0.02);
    }
  }

  // ---- Tempolimit: eine Stelle, drei Quellen ----
  // Boxengasse, gelbe Flagge und Einfuehrungsrunde wollen alle das Tempo begrenzen, und
  // vorher schrieb jede von ihnen direkt in speedLimitFactor. Wer waehrend einer gelben
  // Phase die Box verliess, bekam dadurch wieder Vollgas: die Boxenlogik setzte auf 1
  // zurueck, ohne zu wissen, dass gerade Gelb ist. Jetzt gewinnt immer das strengste
  // Limit, und es gibt nur einen Schreiber.
  const YELLOW_KMH = 80;
  // Hier standen PIT_LIMITER_MAX_MS (5000) und ein Zeitgeber, der den Pit-Limiter nach
  // fuenf Sekunden von selbst abschaltete. Beide sind in v0.6.57 entfallen: die Frist traf
  // nicht die Ausfahrt, fuer die sie gedacht war, sondern die ANFAHRT - wer nach dem
  // Druecken nicht binnen fuenf Sekunden anhielt, verlor seinen Boxenstopp lautlos. Die
  // ganze Begruendung steht bei setPitState().
  //
  // `pitLimiterTimer` bleibt als Groesse stehen und wird beim Zustandswechsel geraeumt:
  // ein Zeitgeber, den eine spaetere Fassung wieder stellt, soll nicht ueber einen
  // Zustandswechsel hinweg feuern. Die Zeile kostet nichts und schliesst eine Luecke, die
  // man sonst erst im Betrieb findet.
  let pitLimiterTimer = null;
  let limitPit = 1, limitYellow = 1, limitFormation = 1, limitBoxExit = 1;
  function applySpeedLimit() {
    const f = Math.min(limitPit, limitYellow, limitFormation, limitBoxExit);
    physEngine.config.speedLimitFactor = f;
    // Die Ghosts bekommen ihr Limit nicht ueber die Physik, sondern ueber ihr Zieltempo -
    // siehe ghostTick. Hier steht nur der Wert, den sie dort lesen.
    return f;
  }
  function yellowFactor() {
    const top = physEngine.config.topSpeedKmh * REAL_SCALE;
    return Math.max(0.05, Math.min(1, YELLOW_KMH / top));
  }

  function setRaceLights(step) {
    // step: 0 = alle aus, 1-5 = so viele rote Saeulen (echte Startampel, unten nach oben),
    // 'go' = alle aus (Start; kein Gruen, wie am FIA/GT3-Gantry).
    ['race-light-1', 'race-light-2', 'race-light-3', 'race-light-4', 'race-light-5'].forEach(id => {
      const el = $(id); if (el) el.classList.remove('on-red', 'on-green');
    });
    if (step !== 'go') for (let i = 1; i <= step; i++) { const el = $(`race-light-${i}`); if (el) el.classList.add('on-red'); }
    paintGantry(step);
    // v1.8.200: 3D-Deko-Startampel im virtuellen App-Rennen synchron mit den App-Ampellichtern schalten.
    if (typeof VF !== 'undefined' && VF.aktiv && !VF.ampel) VF.ampelAn = (step === 'go' || !step) ? 0 : Math.min(5, +step || 0);
    // v2.0.45: Echte NPC-Startstimmen (80-sound.js) synchron mit der Ampelstufe fuehren bzw. bei Gruen/Aus stoppen.
    if (typeof ghostStartHeulenStufe === 'function') {
      if (step === 'go' || !step) { if (typeof ghostStartHeulenStoppen === 'function') ghostStartHeulenStoppen(); }
      else ghostStartHeulenStufe(+step || 0);
    }
  }

  // Same state, drawn as the gantry over the cockpit AND as the grosse GT3-Overlay.
  // Fuenf Saeulen, eine je Sekunde (1..5); beim Start gehen alle zusammen aus (kein Gruen).
  // v1.1.3 BESTELLT: "Option fuer Startampel nur Ton ohne Bild (beides standardmaessig an)".
  function ampelArt() {
    const el = $('setting-ampel');
    return el && (el.value === 'ton' || el.value === 'bild') ? el.value : 'beides';
  }
  function ampelTon(f, d, typ, g) { if (ampelArt() !== 'bild') playTone(f, d, typ, g); }
  function paintGantry(stepRoh) {
    // Nur Ton: Bruecke und Overlay bleiben aus.
    // Gnen54 (18.12.2026): mit Startampel an der Bruecke keine eingeblendete Startampel (nur Ton).
    const bruecke = typeof VF !== 'undefined' && VF.aktiv && !!VF.bahnAmpel;
    const step = ampelArt() === 'ton' || bruecke ? 0 : stepRoh;
    const g = $('race-gantry');
    if (g) {
      const lamps = g.querySelectorAll('.gantry-lamp');
      lamps.forEach(l => l.classList.remove('red', 'green'));
      if (step === 'go') { g.classList.add('on'); }
      else if (!step) { g.classList.remove('on'); }
      else {
        g.classList.add('on');
        lamps.forEach(l => { if (+l.dataset.col <= step) l.classList.add('red'); });
      }
    }
    const ov = $('ampel-overlay');
    if (!ov) return;
    ov.classList.toggle('on', step !== 0);
    const lamps = ov.querySelectorAll('.ampel-lamp');
    lamps.forEach(l => l.classList.remove('red'));
    if (step === 'go' || !step) return;
    lamps.forEach(l => { if (+l.dataset.col <= step) l.classList.add('red'); });
  }

  // Results for EVERY car that was connected, which is what was asked for and what did not
  // exist: the old table held only the player's laps.
  function renderRaceResults() {
    const cars = raceAllCars().filter(c => c.laps.length);
    const td = 'padding:5px 10px';
    const tdr = td + '; text-align:right; font-family:monospace';
    const zeigeBahn = raceState === 'finished' && !!raceWarBahnModus;
    document.querySelectorAll('#race-results .erg-bahnstat').forEach((th) => { th.hidden = !zeigeBahn; });

    if (!cars.length) {
      $('race-results-body').innerHTML =
        `<tr><td colspan="${zeigeBahn ? 9 : 7}" style="${td}" class="muted">Keine Runden aufgezeichnet.</td></tr>`;
      return;
    }

    // Ranking depends on the mode. Endurance and Runden: most laps, then quickest to get
    // there. Qualifying: the single fastest lap, nothing else.
    const scored = cars.map(c => ({ c, st: raceStats(c.laps) }));
    // v1.4.54: bei gleicher Rundenzahl die Zeit seit Gruen (Vorlauf + Summe), also wer zuerst ueber die Linie kam.
    scored.sort((a, b) => raceMode === 'qualifying'
      ? a.st.best - b.st.best
      : (b.st.n - a.st.n) || ((a.st.total + (a.c.vorlauf || 0)) - (b.st.total + (b.c.vorlauf || 0))));

    const fastest = Math.min(...scored.map(x => x.st.best));
    $('race-results-body').innerHTML = scored.map((x, i) => {
      const st = x.st, isBest = st.best === fastest;
      const flTxt = x.c.fehllesRunden === null || x.c.fehllesRunden === undefined ? '–' : String(x.c.fehllesRunden);
      const abTxt = x.c.abseitsPct === null || x.c.abseitsPct === undefined ? '–' : (x.c.abseitsPct.toFixed(1).replace('.', ',') + ' %');
      return `<tr>
        <td style="${td}">${i + 1}</td>
        <td style="${td}">${ergDot(x.c)}${x.c.name}${x.c.online && typeof eoBadgeHtml === 'function' ? ' ' + eoBadgeHtml(x.c.quelle) : (x.c.role === 'ghost' ? ' <span class="muted">(NPC)</span>' : '')}${x.c.anders ? ' <span class="muted">(' + t('andere Strecke') + ')</span>' : ''}${typeof dvHelmFuerAuto === 'function' ? dvHelmFuerAuto(x.c) : ''}${rammerLabel(x.c)}</td>
        <td style="${tdr}">${st.n}</td>
        <td style="${tdr}${isBest ? '; color:var(--good); font-weight:700' : ''}">${formatLapTime(st.best)}</td>
        <td style="${tdr}">${formatLapTime(Math.round(st.mean))}</td>
        <td style="${tdr}">${formatLapTime(st.worst)}</td>
        <td style="${tdr}">${(st.sd / 1000).toFixed(2)} s</td>
        ${zeigeBahn ? `<td style="${tdr}">${flTxt}</td><td style="${tdr}">${abTxt}</td>` : ''}
      </tr>`;
    }).join('');

    // Every individual lap underneath, so nothing is hidden behind an average.
    const detail = $('race-results-laps');
    if (detail) {
      const maxLaps = Math.max(...cars.map(c => c.laps.length));
      // ---- DIE SEKTORZEITEN JE RUNDE, wenn es mehrere Sektoren gibt ----------------
      //
      // BESTELLT: "Bei mehreren Sektoren die Sub-Zeiten (also Zeit je Sektor) im
      // Zeiten-Screen anzeigen."
      //
      // NUR FUER DAS FAHRERAUTO, und das ist keine Sparmassnahme: sectorCrossed() haengt an
      // playerLapCrossed(), die Sektorzeiten existieren also ausschliesslich fuer den
      // Fahrer. Fuer einen Ghost eine Spalte zu zeichnen, die immer leer bliebe, waere eine
      // Zusage, die die Messung nicht deckt.
      //
      // Die beste je gefahrene Zeit JE SEKTOR wird mitgerechnet und hervorgehoben - das ist
      // die Zahl, wegen der man Sektorzeiten ueberhaupt ansieht: sie sagt, WO eine Runde
      // verloren ging, und nicht nur dass sie es tat.
      // v1.3.81: auch die automatischen Sektoren (sektorAnzeigeZahl), ungueltige als "–".
      const sekAuto = sektorZiel() <= 1;
      const mehrere = typeof sectorCount === 'number' && sektorAnzeigeZahl() > 1
                      && sectorHistory.length > 0;
      const besteS = [];
      if (mehrere) {
        for (let i = 0; i < sektorAnzeigeZahl(); i++) {
          const werte = sectorHistory.map((r) => r[i]).filter((v) => v !== undefined && v !== null);
          besteS.push(werte.length ? Math.min.apply(null, werte) : null);
        }
      }
      // Welche Spalte ist der Fahrer? Ueber die Rolle und nicht ueber den Namen - ein Auto
      // mit dem Namen "Fahrer" waere sonst genug, um die Zeiten der falschen Spalte
      // unterzuschieben.
      const spielerIdx = cars.findIndex((c) => c.role === 'player');
      const sektorZeile = (k) => {
        if (!mehrere || spielerIdx < 0) return '';
        const r = sectorHistory[k];
        if (!r || !r.length) return '';
        const stuecke = r.map((ms, i) => {
          const best = ms !== null && besteS[i] !== null && ms === besteS[i];
          return '<span style="' + (best ? 'color:var(--good); font-weight:700' : '')
               + '">S' + (i + 1) + ' ' + sekZeitText(ms, sekAuto) + '</span>';
        }).join(' · ');
        return '<div class="muted" style="font-size:11px; margin-top:2px">'
             + stuecke + '</div>';
      };
      const head = '<tr style="background:var(--panel-2)"><th style="' + td + '">Runde</th>'
        + cars.map(c => `<th style="${tdr}">${ergDot(c)}${c.name}</th>`).join('') + '</tr>';
      let body = '';
      for (let k = 0; k < maxLaps; k++) {
        body += `<tr><td style="${td}">${k + 1}</td>`
          + cars.map((c, ci) => `<td style="${tdr}">`
              + (c.laps[k] ? formatLapTime(c.laps[k].ms) : '–')
              + (ci === spielerIdx ? sektorZeile(k) : '')
              + '</td>').join('')
          + '</tr>';
      }
      detail.innerHTML = head + body;
    }
  }

  // One weather change per race, at a random moment in the middle third — early enough to
  // matter, late enough not to make the chosen starting weather pointless. In free practice
  // there is no known end time, so a fixed window from the start is used instead.
  // v1.5.9 (WIP): WETTER-STARTWERT. Mit einem Startwert (Feld in den Renneinstellungen, gemerkt unter
  // omegasim-wx-seed) kommt der Wetterplan aus einem festen Zufallsstrom, der zu Rennbeginn von vorn anfaengt:
  // dieselbe Strecke und derselbe Wert, dasselbe Wetter. Ohne Wert Math.random wie bisher.
  const WX_SEED_STORE = 'omegasim-wx-seed';
  let wxRngZustand = null;
  function wxSeedLesen() {
    try { return String(localStorage.getItem(WX_SEED_STORE) || '').trim(); } catch (e) { return ''; }
  }
  function wxSeedZahl(text) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function wxRngNeu() {
    const t = wxSeedLesen();
    wxRngZustand = t ? wxSeedZahl(t) : null;
  }
  function wxZufall() {
    if (wxRngZustand === null) return Math.random();
    wxRngZustand = (wxRngZustand + 0x6D2B79F5) >>> 0;       // mulberry32
    let z = wxRngZustand;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  }
  function scheduleRaceWeatherChange() {
    wxRngNeu();
    raceWxSwitchAt = null;
    wxWechselAt = null;
    // WECHSELHAFT GEWINNT. Der einmalige Wechsel bleibt aus, siehe die Begruendung bei
    // wxWechselPlanen().
    if (raceWxStart === 'wechsel') {
      wxWechselPlanen(false);
      // In einem Zeitrennen faellt der erste Schauer sicher hinein: spaetestens bei der
      // Haelfte der Renndauer.
      if (RACE_MODES[raceMode].timed && raceMode !== 'laps') {
        wxWechselAt = Math.min(wxWechselAt, rennZeitJetzt() + raceLimit * 60000 * 0.5);
      }
      return;
    }
    if (!raceWxChange) return;
    const total = RACE_MODES[raceMode].timed && raceMode !== 'laps'
      ? raceLimit * 60000
      : 5 * 60000;   // practice / lap races: assume a five-minute window
    raceWxSwitchAt = rennZeitJetzt() + total * (0.35 + wxZufall() * 0.3);
  }

  // ---- WECHSELHAFT ------------------------------------------------------------------
  //
  // Eine dritte Kategorie neben trocken und Regen, wie bestellt: alle 2 bis 6 Minuten faengt
  // es an zu regnen, der Schauer dauert 1 bis 3 Minuten, dann trocknet es ab. Beide Zeiten
  // werden je Phase neu GEZOGEN - ein fester Takt waere ein Metronom und kein Wetter.
  //
  // SIE SCHLIESST DEN EINMALIGEN WECHSEL AUS. "Wetter aendert sich" macht genau einen
  // Wechsel zu einem zufaelligen Zeitpunkt; beides zugleich hiesse, dass mitten in einem
  // Schauer noch ein Wechsel dazwischenfaehrt und die Phasenrechnung nicht mehr sagt, was
  // gerade gilt. Wechselhaft gewinnt, und der Hilfetext sagt das.
  //
  // WARUM MINUTEN UND NICHT RUNDEN: ein Schauer haengt nicht daran, wie schnell jemand
  // faehrt. Bei einem Rennen ueber drei Runden wird man ihn moeglicherweise nie sehen - das
  // ist richtig so und keine Fehlfunktion.
  // GEMELDET: "Regenwahrscheinlichkeit bei wechselhaftem Wetter erhoehen, es hat bei mir
  // bisher nie geregnet (evtl ist da auch was kaputt)." Beides stimmte: wxWechselTick() lief
  // nur im Renntakt (also nie im freien Fahren), und die kuerzeste Trockenphase von 2 min
  // war so lang wie das Vorgabe-Zeitrennen. Jetzt 60-180 s trocken, 30-90 s Schauer - ein
  // Schauer ist stets kuerzer als die Trockenphase davor (BESTELLT: "Schauer bitte kuerzer
  // als Trockenphasen"), und der eigene Takt unten laeuft immer.
  const WX_TROCKEN_MIN_MS = 60000;
  const WX_TROCKEN_MAX_MS = 180000;
  const WX_REGEN_MIN_MS = 30000;
  const WX_REGEN_MAX_MS = 90000;
  let wxWechselAt = null;

  function wxWechselPlanen(nass) {
    const min = nass ? WX_REGEN_MIN_MS : WX_TROCKEN_MIN_MS;
    const max = nass ? WX_REGEN_MAX_MS : WX_TROCKEN_MAX_MS;
    wxWechselAt = rennZeitJetzt() + min + wxZufall() * (max - min);
  }

  // Ein eigener Takt, unabhaengig vom Rennen. Der Aufruf aus raceClockTick() bleibt, er
  // schadet nicht: nach dem ersten Umschalten liegt wxWechselAt in der Zukunft.
  setInterval(() => { wxWechselTick(); }, 1000);
  function wxWechselTick() {
    if (rennPauseAktiv()) return;
    if (mpWetter) { mpWetterTick(); return; }
    if (raceWxStart !== 'wechsel' || wxWechselAt === null) return;
    if (rennZeitJetzt() < wxWechselAt) return;
    const warNass = weather === 'rain';
    setWeather(warNass ? 'dry' : 'rain');
    showHudToast(warNass ? t('Es trocknet ab') : t('Es fängt an zu regnen'));
    log('Wechselhaft: ' + (warNass ? 'es trocknet ab' : 'Schauer'), 'info');
    // Die naechste Phase ist die andere - also die Dauer der NEUEN Lage ziehen.
    wxWechselPlanen(!warNass);
  }

  // ---- GEMEINSAMER WETTERPLAN (v0.8.42) ----
  // BESTELLT: "Im Multiplayer muss das Wetter fuer das eingestellte Rennen bei anderen Spielern
  // synchronisiert sein." Das startende Telefon wuerfelt den Plan mit denselben Regeln wie hier
  // (wechselhaft: trocken 60-180 s, Regen 30-90 s; einmaliger Wechsel im mittleren Drittel) und
  // schickt ihn mit; alle Telefone folgen ihm ab derselben Gruenzeit, statt selbst zu wuerfeln.
  let mpWetter = null;   // { gruen, liste: [{ abMs, wetter }], i }
  function wetterPlanBauen() {
    wxRngNeu();
    const liste = [];
    const zeitRennen = RACE_MODES[raceMode].timed && raceMode !== 'laps';
    if (raceWxStart === 'wechsel') {
      const total = zeitRennen ? raceLimit * 60000 : 2 * 3600000;
      let t = 0, nass = false, erste = true;
      while (t < total && liste.length < 200) {
        const min = nass ? WX_REGEN_MIN_MS : WX_TROCKEN_MIN_MS;
        const max = nass ? WX_REGEN_MAX_MS : WX_TROCKEN_MAX_MS;
        let d = min + wxZufall() * (max - min);
        if (erste && zeitRennen) d = Math.min(d, raceLimit * 60000 * 0.5);
        erste = false;
        t += d;
        nass = !nass;
        liste.push({ abMs: Math.round(t), wetter: nass ? 'rain' : 'dry' });
      }
    } else if (raceWxChange) {
      const total = zeitRennen ? raceLimit * 60000 : 5 * 60000;
      liste.push({ abMs: Math.round(total * (0.35 + wxZufall() * 0.3)), wetter: raceWxStart === 'rain' ? 'dry' : 'rain' });
    }
    return liste;
  }
  function mpWetterTick() {
    if (!mpWetter || (raceState !== 'racing' && raceState !== 'finishing')) return;
    const jetzt = rennZeitJetzt();
    while (mpWetter.i < mpWetter.liste.length && mpWetter.gruen + mpWetter.liste[mpWetter.i].abMs <= jetzt) {
      const e = mpWetter.liste[mpWetter.i++];
      if (e.wetter !== weather) {
        setWeather(e.wetter);
        showHudToast(e.wetter === 'rain' ? t('Es fängt an zu regnen') : t('Es trocknet ab'));
      }
    }
  }

  function maybeSwitchRaceWeather() {
    if (mpWetter) { mpWetterTick(); return; }
    if (raceWxSwitchAt === null || rennZeitJetzt() < raceWxSwitchAt) return;
    raceWxSwitchAt = null;   // once per race
    const next = weather === 'rain' ? 'dry' : 'rain';
    setWeather(next);
    showHudToast(next === 'rain' ? 'Es fängt an zu regnen' : 'Es trocknet ab');
    log(`Wetterwechsel im Rennen: ${next === 'rain' ? 'Regen' : 'trocken'}.`, 'info');
  }

  // Position after each lap, from CUMULATIVE time — which is what actually decides a
  // race. Ranking by lap time alone would show whoever was quickest on that single lap,
  // not who is in front, and those are different things.
  //
  // A car that has not yet completed lap k has no position on lap k: its line simply stops.
  // Inventing a value there (last place, say) would draw a fact that never happened.
  // Every one of these was a dark-theme-era colour on what is now a dark panel. Replaced
  // with a palette measured against #14161c: all six at 4.5:1 or better, and distinguishable
  // from each other rather than merely from the background.
  const RACE_PLOT_COLORS = ['#5aa9ff', '#ff5c5c', '#3ddc84', '#ffb02e', '#c08cff', '#4ad9d9'];

  function renderPositionPlot() {
    const host = $('race-position-plot');
    if (!host) return;
    const cars = raceAllCars().filter(c => c.laps.length);
    const maxLap = Math.max(0, ...cars.map(c => c.laps.length));
    if (cars.length < 1 || maxLap < 2) {
      // Der Punkt nach "Verlauf" fehlte - die beiden Bruchstuecke wurden ohne
      // Satzzeichen aneinandergehaengt, und im Dokument stand "Verlauf Ab der zweiten".
      host.innerHTML = '<p class="muted" style="margin:0">Zu wenige Runden f\u00fcr einen Verlauf. '
                     + 'Ab der zweiten Runde wird hier gezeichnet.</p>';
      return;
    }

    // Cumulative time per car per lap.
    const cum = cars.map(c => {
      let t = 0;
      return c.laps.map(l => (t += l.ms));
    });
    // Position per lap: rank the cars that HAVE that lap by cumulative time.
    const pos = cars.map(() => []);
    for (let k = 0; k < maxLap; k++) {
      const present = [];
      cars.forEach((c, i) => { if (cum[i][k] !== undefined) present.push({ i, t: cum[i][k] }); });
      present.sort((a, b) => a.t - b.t);
      present.forEach((p, rank) => { pos[p.i][k] = rank + 1; });
    }

    const W = 640, H = 40 + cars.length * 6 + Math.max(120, cars.length * 26);
    const padL = 34, padR = 12, padT = 14, padB = 30;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const x = k => padL + (maxLap === 1 ? plotW / 2 : (k / (maxLap - 1)) * plotW);
    const y = p => padT + ((p - 1) / Math.max(1, cars.length - 1)) * plotH;

    let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px; height:auto" `
            + `role="img" aria-label="Position \u00fcber die Runden">`;
    // Horizontal guide per position, labelled on the left.
    for (let p = 1; p <= cars.length; p++) {
      svg += `<line x1="${padL}" y1="${y(p).toFixed(1)}" x2="${W - padR}" y2="${y(p).toFixed(1)}" `
           + `stroke="var(--border)" stroke-width="1"/>`
           + `<text x="${padL - 8}" y="${(y(p) + 4).toFixed(1)}" text-anchor="end" `
           + `font-family="monospace" font-size="11" fill="var(--muted)">${p}.</text>`;
    }
    // Lap numbers along the bottom, thinned so they never collide.
    const stepK = Math.max(1, Math.ceil(maxLap / 12));
    for (let k = 0; k < maxLap; k += stepK) {
      svg += `<text x="${x(k).toFixed(1)}" y="${H - 10}" text-anchor="middle" `
           + `font-family="monospace" font-size="11" fill="var(--muted)">${k + 1}</text>`;
    }
    // ---- EIN HELLER SAUM UNTER JEDER LINIE -----------------------------------------
    //
    // GEMELDET: "Hier sehe ich die schwarze Linie auf schwarzem Hintergrund nicht - ggf
    // weissen Schatten hinzufuegen zu allen Linien."
    //
    // Die Linienfarbe ist die AUTOFARBE, und die darf schwarz sein - der Hintergrund ist
    // es auch (--bg: #000000, und die App hat nur dieses eine Thema). Ein schwarzes Auto
    // war damit unsichtbar, und zwar nicht schlecht lesbar, sondern gar nicht da.
    //
    // ALLE Linien bekommen den Saum und nicht nur die dunklen. Eine Ausnahmeregel braeuchte
    // eine Helligkeitsschwelle, und die waere bei jeder Farbe am Rand Geschmackssache;
    // ausserdem trennt der Saum auch zwei bunte Linien, die sich kreuzen.
    //
    // IN ZWEI DURCHGAENGEN, und das ist der Punkt: erst alle Saeume, dann alle Linien.
    // Zeichnete man je Auto Saum und Linie zusammen, deckte der Saum des zuletzt
    // gezeichneten Autos die Linie der frueheren zu - aus einem Lesbarkeitsmittel waere ein
    // Verdecker geworden.
    const spuren = cars.map((c, i) => {
      const col = c.farbe || RACE_PLOT_COLORS[i % RACE_PLOT_COLORS.length];
      const pts = [];
      for (let k = 0; k < maxLap; k++) {
        if (pos[i][k] === undefined) continue;
        pts.push(`${x(k).toFixed(1)},${y(pos[i][k]).toFixed(1)}`);
      }
      return { col, pts };
    });

    // Durchgang 1: die Saeume. Breiter als die Linie, damit links und rechts etwas
    // stehenbleibt, und halbdurchsichtig - ein deckendes Weiss waere ein zweiter Strich.
    const SAUM = 'rgba(255,255,255,0.55)';
    spuren.forEach(({ pts }) => {
      if (pts.length > 1) {
        svg += `<polyline points="${pts.join(' ')}" fill="none" stroke="${SAUM}" `
             + `stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      pts.forEach(pt => {
        const [px, py] = pt.split(',');
        svg += `<circle cx="${px}" cy="${py}" r="4.6" fill="${SAUM}"/>`;
      });
    });

    // Durchgang 2: die Linien selbst, in der Autofarbe.
    spuren.forEach(({ col, pts }) => {
      if (pts.length > 1) {
        svg += `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" `
             + `stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      pts.forEach(pt => {
        const [px, py] = pt.split(',');
        svg += `<circle cx="${px}" cy="${py}" r="3" fill="${col}"/>`;
      });
    });
    svg += '</svg>';

    // Legend underneath rather than inside: names can be long and would overlap the lines.
    const legend = cars.map((c, i) =>
      `<span style="display:inline-flex; align-items:center; gap:5px; margin-right:14px">`
      // Derselbe Saum wie bei den Linien - ein schwarzes Kaestchen auf schwarzem Grund
      // waere genauso unsichtbar gewesen wie die Linie, zu der es gehoert.
      + `<span style="width:12px; height:3px; box-shadow:0 0 0 1px rgba(255,255,255,0.55); `
      + `background:${cars[i].farbe
           || RACE_PLOT_COLORS[i % RACE_PLOT_COLORS.length]}"></span>`
      + `<span class="muted" style="font-size:12px">${c.name}</span></span>`).join('');
    host.innerHTML = svg + `<div style="margin-top:6px">${legend}</div>`;
  }

  // The grid is stored as device ids, not as indices into `garage`: cars connect and
  // disconnect between races, and an index would silently point at a different car.
  // v1.0.28 BESTELLT: "Das Safety Car sollte bei der Startaufstellung nicht bei den zu
  // sortierenden Autos sein, aber separat als Safety Car unter der Liste angezeigt werden."
  // Es nimmt also keinen Startplatz ein (gridPosOf -1) und faehrt nicht mit auf.
  function raceGridCars() {
    const byId = new Map(garage.filter(c => c.role !== 'safetycar' && c.role !== 'reinig').map(c => [String(c.device.id), c]));
    const ordered = [];
    raceGridOrder.forEach(id => { const c = byId.get(id); if (c) { ordered.push(c); byId.delete(id); } });
    byId.forEach(c => ordered.push(c));   // newly connected cars join at the back
    return ordered;
  }

  function syncRaceGridOrder() {
    raceGridOrder = raceGridCars().map(c => String(c.device.id));
  }

  // Das Bild eines Autos in der Aufstellung: sein Foto (Garage) oder seine Farbe mit Kennbuchstabe.
  function gridAutoBild(car) {
    const f = typeof carColor === 'function' ? carColor(car) : { hex: '#555', ink: '#fff' };
    const foto = typeof autoFoto === 'function' ? autoFoto(car) : null;
    const stil = foto ? 'background-image:url(&quot;' + foto + '&quot;)'
      : 'background:linear-gradient(135deg,' + f.hex + ' 0%,' + f.hex + ' 60%,rgba(0,0,0,.5) 100%);color:' + f.ink;
    return '<span class="grid-auto" style="' + stil + '" aria-hidden="true">' + (foto ? '' : (car.tagChar || '')) + '</span>';
  }
  // v1.1.25 BESTELLT: "Mach eine kleine Animation, wenn ich die Autos neu sortiere, dann ist es einfacher,
  // das nachzuvollziehen." FLIP: vor dem Neuzeichnen die Lage jeder Zeile merken, danach jede verschobene
  // Zeile von ihrer alten Lage an ihren neuen Platz gleiten lassen; das bewegte Auto leuchtet kurz auf.
  function gridLagenMerken(host) {
    const m = new Map();
    host.querySelectorAll('.grid-row[data-id]').forEach((r) => m.set(r.dataset.id, r.getBoundingClientRect()));
    return m;
  }
  function gridGleiten(host, alt, bewegt) {
    if (!alt || !alt.size || typeof Element.prototype.animate !== 'function') return;
    host.querySelectorAll('.grid-row[data-id]').forEach((r) => {
      const a = alt.get(r.dataset.id);
      if (!a) return;
      const n = r.getBoundingClientRect();
      const dx = a.left - n.left, dy = a.top - n.top;
      if (r.dataset.id === bewegt) r.classList.add('grid-bewegt');
      // Auch bei "Bewegung reduzieren" im System: die Animation ist ausdruecklich bestellt und kurz.
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      r.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }],
                { duration: GRID_GLEITEN_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }
  const GRID_GLEITEN_MS = 320;
  function raceGridZeilen(host, bewegt) {
    if (!host) return;
    const cars = raceGridCars();
    if (!cars.length) {
      host.innerHTML = '<p class="muted" style="margin:0">Keine Autos verbunden.</p>';
      return;
    }
    const alt = bewegt ? gridLagenMerken(host) : null;
    host.innerHTML = '';
    cars.forEach((car, i) => {
      const row = document.createElement('div');
      // v1.1.3 BESTELLT: "Startbildschirm: Startaufstellung klarer, groessere Autobilder, leichter
      // seitlicher Versatz, um zu zeigen, wer links und wer rechts steht." Gerader Platz rechts
      // (P1), ungerader links - dieselbe Regel wie formationOffset/gridPosOf.
      row.className = 'grid-row ' + (i % 2 ? 'grid-links' : 'grid-rechts');
      row.draggable = false;
      row.dataset.id = String(car.device.id);
      // v1.0.25: dazu, wo der Platz liegt (Reihe, Seite) - so stellt man von Hand richtig auf.
      const wo = t('Reihe {r}').replace('{r}', Math.floor(i / 2) + 1) + ' · ' + (i % 2 ? t('links') : t('rechts'));
      row.innerHTML = `<span class="grid-pos">${i + 1}.</span>`
        + `<span class="grid-handle" draggable="true" title="Ziehen zum Umsortieren">&#8942;&#8942;</span>`
        + gridAutoBild(car)
        // v1.9.14 BESTELLT: "Verbessere die Drivatars." NPC mit Drivatar: Helm, Name der Person und Herkunft.
        + `<span class="grid-name">${carDot(car)}${garageLabel(car)}${typeof dvHelmFuerAuto === 'function' ? dvHelmFuerAuto(car, false, true) : ''} <small class="grid-wo">${wo}${typeof kiTypKurz === 'function' && kiTypKurz(car) ? ' · ' + kiTypKurz(car) : ''}${typeof meisterBallastGridText === 'function' ? meisterBallastGridText(car) : ''}</small></span>`
        + `<span class="grid-move">`
        + `<button data-mv="up" ${i === 0 ? 'disabled' : ''} aria-label="nach vorn">&#9650;</button>`
        + `<button data-mv="down" ${i === cars.length - 1 ? 'disabled' : ''} aria-label="nach hinten">&#9660;</button>`
        + `</span>`;
      // Arrows as well as dragging: dragging is fiddly on a phone and impossible with a
      // controller, and this list has to be usable both ways.
      row.querySelectorAll('button[data-mv]').forEach(b => {
        b.onclick = () => {
          const order = raceGridCars().map(c => String(c.device.id));
          const from = order.indexOf(row.dataset.id);
          const to = b.dataset.mv === 'up' ? from - 1 : from + 1;
          if (to < 0 || to >= order.length) return;
          order.splice(to, 0, order.splice(from, 1)[0]);
          raceGridOrder = order;
          raceGridZeilen(host, row.dataset.id);
          // Der Fokus bleibt auf dem Pfeil des bewegten Autos, damit man es mehrmals weiterschieben kann.
          const neu = host.querySelector('.grid-row[data-id="' + CSS.escape(row.dataset.id) + '"] button[data-mv="' + b.dataset.mv + '"]');
          if (neu && !neu.disabled && document.activeElement === document.body) neu.focus({ preventScroll: true });
        };
      });
      // v1.1.25 BESTELLT: "Wenn ich dort auf ein Auto druecke, mach, dass es die Lichter blinkt."
      row.addEventListener('click', (e) => {
        if (e.target.closest('button, .grid-handle')) return;
        if (typeof blinkCar === 'function' && car.rx) blinkCar(car);
        row.classList.remove('grid-blinkt');
        void row.offsetWidth;
        row.classList.add('grid-blinkt');
      });
      const handle = row.querySelector('.grid-handle');
      handle.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', row.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
        row.classList.add('dragging');
      });
      handle.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('over'); });
      row.addEventListener('dragleave', () => row.classList.remove('over'));
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('over');
        const dragged = e.dataTransfer.getData('text/plain');
        if (!dragged || dragged === row.dataset.id) return;
        const order = raceGridCars().map(c => String(c.device.id));
        const from = order.indexOf(dragged), to = order.indexOf(row.dataset.id);
        if (from < 0 || to < 0) return;
        order.splice(to, 0, order.splice(from, 1)[0]);
        raceGridOrder = order;
        raceGridZeilen(host, dragged);
      });
      host.appendChild(row);
    });
    gridGleiten(host, alt, bewegt);
    const sc = garage.find(c => c.role === 'safetycar' && c.device);
    if (sc) {
      const row = document.createElement('div');
      row.className = 'grid-row grid-sc';
      row.innerHTML = `<span class="grid-pos">SC</span>`
        + `<span class="grid-name">${carDot(sc)}${garageLabel(sc)} <small class="grid-wo">${t('Safety Car · steht rechts am Rand, fährt bei Gelb')}</small></span>`;
      host.appendChild(row);
    }
  }

  function renderRaceGrid() {
    const wrap = $('race-grid-wrap'), host = $('race-grid');
    if (!wrap || !host) return;
    wrap.style.display = raceFlying ? '' : 'none';
    if (!raceFlying) return;
    raceGridZeilen(host);
  }

  // ---- AUTOS IN POSITION (v0.8.52): Deckfenster vor dem Countdown ----------------------
  // BESTELLT: "Vor jedem Rennen ein Fenster, das alle teilnehmenden Autos und ihre
  // Reihenfolge zeigt, mit der Moeglichkeit die Reihenfolge zu aendern." Titel oben,
  // Streckenbild, Liste mit Sortierpfeilen, Start-Knopf unten. Der Start ruft dann
  // startRaceCountdown() - das eigentliche Rennen beginnt erst nach dem Klick.
  let raceGridWeiter = null;
  function gridBildMalen() {
    const host = $('grid-bild');
    if (!host) return;
    const bahn = ($('setting-ontrack') || {}).checked;
    if (bahn) {
      // Auf der Bahn: das Layout aus Editor oder Challenge (renderTrackPreview).
      const tiles = currentTrackTiles;
      if (tiles && tiles.length >= 2) {
        const r = renderTrackPreview(tiles, null, { detailed: true, cars: [] });
        if (host.innerHTML !== r.html) host.innerHTML = r.html;
      } else if (host.innerHTML) host.innerHTML = '';
      return;
    }
    // Frei: das hochgeladene Streckenfoto (im Ausdruck-Raum das des Hosts), sonst das Bordstein-Foto.
    const foto = aktivesAusdruckFoto();
    host.innerHTML = '';
    const img = document.createElement('img');
    img.alt = 'Streckenfoto';
    img.src = foto || 'img/strecke-frei.jpg';
    host.appendChild(img);
  }
  function raceGridAnzeigen(weiter) {
    raceGridWeiter = typeof weiter === 'function' ? weiter : null;
    if (typeof startAnsageVorwaermen === 'function') startAnsageVorwaermen();
    const gs = $('race-gridscreen');
    if (!gs) { if (raceGridWeiter) raceGridWeiter(); return; }
    // v1.0.29: die angezeigte Reihenfolge IST die Startreihenfolge - auch fuer Autos, die seit
    // dem letzten Start dazukamen (sonst kennt sie die automatische Aufstellung nicht).
    syncRaceGridOrder();
    raceGridZeilen($('grid-liste'));
    gridBildMalen();
    // v1.0.25: im Meisterschafts-Event steht oben, welches Event und nach welcher Regel aufgestellt wird.
    if ($('grid-kopf-info')) $('grid-kopf-info').textContent = typeof meisterGridInfo === 'function' ? meisterGridInfo() : '';
    // v1.3.114 BESTELLT: "Starttyp (stehend/fliegend) auf dem Startbildschirm anzeigen."
    if ($('grid-starttyp')) $('grid-starttyp').textContent = raceFlying ? t('Fliegender Start') : t('Stehend');
    // Time Attack: Medaillenzeiten, bisher Gewonnenes und Bestzeit dieser Strecke.
    const ta = $('grid-timeattack');
    if (ta) {
      const html = raceMode === 'bestzeit' ? bestzeitStartHtml() : '';
      ta.innerHTML = html;
      ta.hidden = !html;
      const tb = ta.querySelector('.ta-tele');
      if (tb) tb.addEventListener('click', () => teleSeiteOeffnen());
      const cs = ta.querySelector('.ta-challenger');
      if (cs) cs.addEventListener('change', () => {
        if ($('race-challenger')) $('race-challenger').value = cs.value;
        if (typeof challengerVorbereiten === 'function') challengerVorbereiten();
      });
    }
    if (typeof challengerVorbereiten === 'function') {
      try { challengerVorbereiten(); } catch (e) { /* ohne Netz */ }
    }
    // v0.9.31: im freien Training gibt es keine Startaufstellung - also auch keinen Knopf.
    // v1.1.45 BESTELLT: "Automatisch-aufstellen-Button nicht anzeigen, wenn ich mit Ausdruck fahre" - die Aufstellung
    // braucht die gelesene Bahn.
    if ($('grid-auto')) $('grid-auto').hidden = raceMode === 'practice' || trackMode !== 'on';
    gs.hidden = false;
    gridFokusIdx = -1;
    raceGridFokus(0);
  }
  // v0.10.5 BESTELLT: "Rennstartmenue: mach Abbrechen und Start anwaehlbar, dann mit X
  // bestaetigen." Steuerkreuz links/rechts (oder hoch/runter) waehlt, X drueckt den gewaehlten
  // Knopf. Ab Werk steht die Auswahl auf Start - wer nur X drueckt, startet wie bisher.
  let gridFokusIdx = -1;
  function gridKnoepfe() {
    return ['grid-abbrechen', 'grid-auto', 'grid-start'].map((id) => $(id)).filter((b) => b && !b.hidden);
  }
  function raceGridFokus(d) {
    const k = gridKnoepfe();
    if (!k.length) return;
    if (gridFokusIdx < 0 || gridFokusIdx >= k.length) gridFokusIdx = k.length - 1;
    gridFokusIdx = Math.max(0, Math.min(k.length - 1, gridFokusIdx + d));
    k.forEach((b, i) => b.classList.toggle('pad-fokus', i === gridFokusIdx));
  }
  function raceGridBestaetigen() {
    const k = gridKnoepfe();
    const b = k.length ? k[gridFokusIdx >= 0 && gridFokusIdx < k.length ? gridFokusIdx : k.length - 1] : null;
    if (b) b.click(); else raceGridStart();
  }
  function raceGridStart() {
    const gs = $('race-gridscreen');
    if (gs) gs.hidden = true;
    if (typeof aufstellenStoppen === 'function') aufstellenStoppen(false);
    syncRaceGridOrder();
    const w = raceGridWeiter; raceGridWeiter = null;
    if (typeof ampelStartKnopf === 'function') ampelStartKnopf();   // v1.6.60: echte Startampel auf Gelb
    // v1.6.46 (gnen54): "Gentlemen, start your engines" sofort, der Countdown erst, wenn der Satz gesprochen ist
    // (ab Beginn der Ansage 2,4 s, spaetestens 4,5 s nach dem Knopf - eine haengende Stimme blockiert den Start nicht).
    if (!w) return;
    let fertig = false;
    const los = () => { if (fertig) return; fertig = true; w(); };
    if (typeof startAnsageSprechen === 'function' && startAnsageSprechen(() => setTimeout(los, 2400))) setTimeout(los, 4500);
    else los();
  }
  // BESTELLT: "X auf dem Controller soll auf dem Autos-in-Position-Schirm funktionieren".
  // flagTasteTick() fragt das ab, bevor es den normalen Cockpit-Weg (Boxenstopp/Gelb) nimmt.
  function raceGridOffen() {
    const gs = $('race-gridscreen');
    return !!(gs && !gs.hidden);
  }
  function raceGridAbbrechen() {
    const gs = $('race-gridscreen');
    if (gs) gs.hidden = true;
    if (typeof ampelStartAbgebrochen === 'function') ampelStartAbgebrochen();   // v1.6.60: Startampel Rot
    if (typeof aufstellenStoppen === 'function') aufstellenStoppen(false);
    // v1.1.23 GEMELDET: "Genauso, wenn ich abbreche, nachdem ich auf automatische Aufstellung gedrueckt
    // habe - es klappt einfach gar nicht." Abbrechen haelt jetzt ALLE fahrenden NPCs und das Safety Car an,
    // nicht nur die, die gerade noch einen Startplatz suchen.
    if (raceState !== 'racing' && raceState !== 'finishing') {
      garage.forEach((c) => {
        if ((c.role === 'ghost' || c.role === 'online' || c.role === 'safetycar') && c.ghost && c.ghost.running) stopGhost(c);
      });
    }
    raceGridWeiter = null;
    // Hing die Challenge gerade in der Ampel-Phase (Autos-in-Position war ihr Start),
    // bricht Abbrechen sie ab - sonst bliebe sie auf Stillstand warten.
    if (typeof challengeAbbrechen === 'function' && typeof challengeLaeuft === 'function'
        && challengeLaeuft()) challengeAbbrechen();
  }
  if ($('grid-start')) $('grid-start').addEventListener('click', raceGridStart);
  if ($('grid-abbrechen')) $('grid-abbrechen').addEventListener('click', raceGridAbbrechen);
  if ($('grid-auto')) $('grid-auto').addEventListener('click', () => aufstellenStarten());

  $('race-flying').addEventListener('change', (e) => {
    raceFlying = e.target.checked;
    syncRaceGridOrder();
    renderRaceGrid();
  });

  // ---- AMPEL NACH FRIST (v0.8.42) ----
  // BESTELLT: "Im Multiplayer muss die Ampel ueberall gleichzeitig kommen." Die Lichter haengen
  // an festen Zeitpunkten vor Gruen statt an einem 1-s-Intervall - so kommt Gruen auf allen
  // Telefonen im selben Moment, wenn alle dieselbe (abgeglichene) Gruenzeit haben. Lokal ist
  // Gruen einfach jetzt + Countdown.
  // Echtes FIA/GT3-Muster: 5 rote Lampen je Sekunde (1..5), dann eine zufaellige 1-3 s Pause
  // (verzog), dann gehen alle gleichzeitig aus = Start (kein Gruen). verzog wird im
  // Mehrspieler vom Host vorgegeben (plan.ampelVerzog), damit es auf allen gleich ist.
  function ampelZeitplan(gruen, verzog) {
    const v = verzog || 1000;
    const a = [];
    for (let i = 1; i <= 5; i++) a.push([gruen - v - (5 - i) * 1000, i]);
    a.push([gruen, 0]);
    return a;
  }
  // gruenZiel: lokale Uhrzeit (ms) fuer Gruen, sonst in 3 s. mpPlan: Wetterplan und Wind eines
  // gemeinsamen Mehrspieler-Rennens (97-sessions.js).
    // launchGhosts() is called from the green-light step below, not here.
  // BESTELLT (v0.9.31): "Bei Knockout Bahnmodus 'auf der Bahn' erzwingen, da es sonst gar
  // nicht funktioniert, und mindestens 1 Ghost erfordern. Menschen fahren gegen KI."
  // Gibt true zurueck, wenn gestartet werden darf.
  function knockoutBereit(melden) {
    if (raceMode !== 'knockout') return true;
    if (!garage.some((c) => c && c.role === 'ghost')) {
      if (melden) showHudToast(t('NPC Knockout braucht mindestens einen NPC'));
      return false;
    }
    const cb = $('setting-ontrack');
    if (cb && !cb.checked) {
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      if (melden) showHudToast(t('NPC Knockout: Bahnmodus „Auf der Bahn“'));
    }
    return true;
  }
  // ---- BESTZEIT-MODUS (v0.10.6) --------------------------------------------------------
  function bestzeitBereit(melden) {
    if (raceMode !== 'bestzeit') return true;
    const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
    if (trackMode !== 'on' || tiles.length < 3) {
      if (melden) showHudToast(t('Time Attack braucht die Bahn: „Auf der Bahn“ und eine eingescannte Strecke'));
      return false;
    }
    return true;
  }
  // Die Strecke als Schluessel: gespiegelt gilt als dieselbe (wie bei den Community-Strecken).
  const BESTZEIT_STORE = 'omegasim-bestzeiten';
  function bestzeitSchluessel(tiles) {
    const a = trackToCode(tiles, 0);
    let b = a;
    try { b = trackToCode(chSpiegelTiles(tiles), 0); } catch (e) { /* ohne Spiegel */ }
    return a < b ? a : b;
  }
  function bestzeitLesen() {
    try { return JSON.parse(localStorage.getItem(BESTZEIT_STORE) || '{}') || {}; } catch (e) { return {}; }
  }
  function bestzeitSchreiben(d) {
    try { localStorage.setItem(BESTZEIT_STORE, JSON.stringify(d)); } catch (e) { /* voll */ }
  }
  function bestzeitDef(tiles) { return { id: 'eigen', code: trackToCode(tiles, 0), runden: 1 }; }
  // Eine gueltige Runde eines gesteuerten Autos. Rueckgabe: { sterne, neu } fuer Ton/Anzeige.
  function bestzeitRunde(ms, car, tilesOpt) {
    const tiles = tilesOpt || currentTrackTiles;
    if (!tiles || tiles.length < 3 || !(ms > 0)) return null;
    const sterne = chSterne(bestzeitDef(tiles), 'hotlap', ms);
    const alle = bestzeitLesen();
    const k = bestzeitSchluessel(tiles);
    const e = alle[k] || (alle[k] = { code: trackToCode(tiles, 0), fahrer: {} });
    const wer = car && car.device ? String(car.device.id) : 'spieler1';
    const f = e.fahrer[wer] || (e.fahrer[wer] = { name: '', beste: null, medaille: 0, runden: 0 });
    f.name = car ? garageLabel(car) : t('Spieler 1');
    const autoName = (typeof vfAktiv === 'function' && vfAktiv() && typeof vfAutoName === 'function' && typeof vfAutoWahl === 'function')
      ? vfAutoName(vfAutoWahl()) : (car ? garageLabel(car) : '');
    f.runden += 1;
    const neu = f.beste === null || ms < f.beste;
    if (neu) { f.beste = Math.round(ms); f.datum = typeof zeitTagMs === 'function' ? zeitTagMs() : Date.now(); if (autoName) f.auto = autoName; }
    if (sterne > f.medaille) f.medaille = sterne;
    bestzeitSchreiben(alle);
    return { sterne, neu };
  }
  // Fuer die FAHREN-Kachel und das Ergebnis: die Bestzeit auf der aktuellen Strecke.
  function bestzeitAktuell(car) {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3) return null;
    const e = bestzeitLesen()[bestzeitSchluessel(tiles)];
    if (!e) return null;
    const wer = car && car.device ? String(car.device.id) : null;
    const liste = Object.entries(e.fahrer).filter(([id]) => !wer || id === wer).map(([, f]) => f)
      .filter((f) => f.beste);
    if (!liste.length) return null;
    return liste.reduce((a, b) => (a.beste <= b.beste ? a : b));
  }
  // ---- TIME ATTACK AUF DEM STARTSCHIRM (v1.0.19) ---------------------------------------
  // BESTELLT: "Bei Bestzeit bitte noch auf dem Startbildschirm anzeigen, welche Medaillen bei
  // welcher Zeit gewonnen werden. Bitte ausserdem anzeigen, welche Medaillen fuer diese Strecke
  // schon gewonnen wurden und was die Bestzeit ist." Die Schwellen sind dieselben wie beim
  // Werten (chSterneSchwellen ueber bestzeitDef), die Zeiten aus omegasim-bestzeiten.
  function bestzeitStartHtml() {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3 || typeof chMedailleHinweis !== 'function') return '';
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    let h = '<div class="ta-kopf">' + esc(t('Medaillen auf dieser Strecke')) + '</div>'
      + '<div class="ta-schwellen">' + chMedailleHinweis(bestzeitDef(tiles), 'hotlap') + '</div>';
    const e = bestzeitLesen()[bestzeitSchluessel(tiles)];
    const fahrer = e ? Object.values(e.fahrer).filter((f) => f && f.beste) : [];
    fahrer.sort((a, b) => a.beste - b.beste);
    if (!fahrer.length) {
      h += '<div class="ta-stand">' + esc(t('Noch keine Zeit auf dieser Strecke.')) + '</div>';
    } else {
      h += '<div class="ta-kopf">' + esc(t('Bisher gewonnen')) + '</div><table class="ta-stand">'
        + fahrer.map((f) => '<tr><td>' + esc(f.name || '?')
          + (f.auto && f.auto !== f.name ? ' <span class="muted">(' + esc(f.auto) + ')</span>' : '')
          + '</td><td>' + esc(formatLapTime(f.beste)) + '</td><td>'
          + (typeof chSterneText === 'function' ? chSterneText(f.medaille) : '') + ' '
          + esc(typeof chSterneName === 'function' ? chSterneName(f.medaille) : '') + '</td></tr>').join('')
        + '</table>';
    }
    // v1.0.21: zur Telemetrie dieser Strecke, sobald es eine aufgezeichnete Runde gibt.
    // v1.0.21: steht ein Challenger in der Garage, hier auch sein Modus.
    // v1.0.28: alle NPCs fahren in Time Attack als Challenger.
    if (typeof challenger === 'function' && challenger()) {
      const m = typeof challengerModus === 'function' ? challengerModus() : 'beste';
      h += '<div class="ta-kopf">' + esc(t('NPCs als Challenger')) + '</div><select class="ta-challenger">'
        + [['beste', t('Gegen meine Bestzeit')], ['rekord', t('Gegen den Rekord')], ['gummiband', t('Gummiband')]]
          .map(([v, txt]) => '<option value="' + v + '"' + (v === m ? ' selected' : '') + '>' + esc(txt) + '</option>').join('')
        + '</select>';
    }
    if (typeof teleBeste === 'function' && teleBeste(playerCar, tiles)) {
      h += '<button type="button" class="ta-tele">' + esc(t('Telemetrie ansehen')) + '</button>';
    }
    return h;
  }
  function bestzeitMeldung(r, ms, nr) {
    if (!r) return;
    const name = typeof chSterneName === 'function' ? chSterneName(r.sterne) : '';
    showHudToast((nr >= 2 ? 'P' + nr + ': ' : '') + (r.neu ? t('Neue Bestzeit auf dieser Strecke!') + ' ' : '')
      + formatLapTime(ms) + (name ? ' · ' + name : ''));
  }
  // ---- ZUSAMMENFASSUNG AM ENDE VON TIME ATTACK (v1.0.25, WIP) -----------------------
  // BESTELLT: "Zeige mir eine Zusammenfassung meiner Ergebnisse, wenn Time Attack vorbei ist."
  // Ein Fenster nach dem Stopp: Runden, beste Runde mit Medaille, Vergleich mit der Bestzeit
  // von VOR dieser Fahrt (darum beim Start gemerkt - waehrend der Fahrt schreibt
  // bestzeitRunde() sie schon fort), Schnitt und Streuung, was zur naechsten Medaille fehlt,
  // und was die Telemetrie aufgezeichnet hat - mit dem Weg dorthin.
  let bestzeitVorher = null;
  function bestzeitVorherMerken() {
    bestzeitVorher = null;
    if (raceMode !== 'bestzeit') return;
    const b = bestzeitAktuell(typeof playerCar !== 'undefined' ? playerCar : null);
    bestzeitVorher = b ? { beste: b.beste, medaille: b.medaille || 0 } : { beste: null, medaille: 0 };
  }
  function bestzeitZusammenfassungText() {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3) return null;
    const minMs = rundeMinMs();
    const alle = raceLapTimes.map((l) => l.ms);
    const gueltig = alle.filter((ms) => ms >= minMs);
    const z = [];
    z.push(t('Runden') + ': ' + alle.length
      + (gueltig.length !== alle.length ? ' (' + t('{n} gewertet').replace('{n}', gueltig.length) + ')' : ''));
    if (!gueltig.length) { z.push(t('Keine gewertete Runde.')); return z.join('\n'); }
    const beste = Math.min.apply(null, gueltig);
    const nr = alle.indexOf(beste) + 1;
    const def = bestzeitDef(tiles);
    const sterne = chSterne(def, 'hotlap', beste);
    z.push(t('Beste Runde') + ': ' + formatLapTime(beste) + ' (' + t('Runde') + ' ' + nr + ') · '
      + chSterneName(sterne) + ' ' + chSterneZeichen(sterne));
    const v = bestzeitVorher;
    if (v && v.beste) {
      z.push((beste < v.beste ? t('Neue Bestzeit auf dieser Strecke!') + ' ' + t('Vorher') : t('Deine Bestzeit hier'))
        + ': ' + formatLapTime(v.beste) + ' (' + teleDeltaText(beste - v.beste) + ' s)');
      if (sterne > (v.medaille || 0)) z.push(t('Neue Medaille') + ': ' + chSterneName(sterne));
    } else {
      z.push(t('Erste Zeit auf dieser Strecke.'));
    }
    if (gueltig.length >= 2) {
      const mittel = gueltig.reduce((a, b) => a + b, 0) / gueltig.length;
      const sd = Math.sqrt(gueltig.reduce((a, b) => a + (b - mittel) * (b - mittel), 0) / (gueltig.length - 1));
      z.push(t('Schnitt') + ': ' + formatLapTime(mittel) + ' · ' + t('Streuung') + ' ±' + (sd / 1000).toFixed(2) + ' s');
    }
    if (sterne < 3) {
      const sch = chSterneSchwellen(def);
      const ziel = sterne >= 2 ? sch.gold : sch.silber;
      z.push(t('Bis {m} fehlen {d} s').replace('{m}', chSterneName(sterne + 1))
        .replace('{d}', ((beste - ziel) / 1000).toFixed(2)));
    }
    if (typeof teleSitzung !== 'undefined') {
      const ts = teleSitzung;
      z.push(t('Telemetrie') + ': ' + t('{n} Runden aufgezeichnet').replace('{n}', ts.gespeichert)
        + (ts.geschaetzt ? ', ' + t('{n} davon mit geschätzten Teilen').replace('{n}', ts.geschaetzt) : '')
        + (ts.verworfen ? ', ' + t('{n} nicht zuzuordnen').replace('{n}', ts.verworfen) : ''));
    }
    return z.join('\n');
  }
  function bestzeitZusammenfassungZeigen() {
    if (raceMode !== 'bestzeit' || typeof konsoleFrage !== 'function') return;
    const text = bestzeitZusammenfassungText();
    if (text === null) return;
    const knoepfe = [];
    if (typeof teleBeste === 'function' && teleBeste(playerCar, currentTrackTiles)) {
      knoepfe.push([t('Telemetrie ansehen'), () => teleSeiteOeffnen()]);
    }
    knoepfe.push([t('Schließen'), null]);
    rennZeitTimeout(() => konsoleFrage(t('Time Attack beendet'), text, knoepfe, true), 900);
  }
  function startRaceCountdown(gruenZiel, mpPlan, mpOpts) {
    const nachstieg = !!(mpOpts && mpOpts.nachstieg);
    const rejoinSnap = mpOpts && mpOpts.rejoinSnap ? mpOpts.rejoinSnap : null;
    // Ein Startplan des Mehrspieler-Hosts geht einer lokalen Pause vor: sonst verpasste
    // dieses Telefon den gemeinsamen Start still. Lokal startet waehrend der Pause nichts.
    if (rennPauseAktiv()) {
      if (mpPlan || typeof gruenZiel === 'number' || rennPauseMehrspieler()) rennPauseBeenden();
      else return;
    }
    if (raceState !== 'idle' && raceState !== 'finished') return; // ignore while armed/racing
    if (!knockoutBereit(true)) return;
    if (!bestzeitBereit(true)) return;
    raceBeendetNormal = false;
    raceRejoinAnlauf = false;
    raceWarBahnModus = istBahnModusAktiv();
    bahnStatResetP1();
    if (typeof npcRennZaehlerNeu === 'function') npcRennZaehlerNeu();
    // v1.8.175: Training hat unbedingt kein Limit (auch nicht aus alten Presets/Plaenen).
    if (raceMode === 'practice') raceLimit = 0;
    // v1.7.116: eine noch ausstehende Sitzung des Vorrennens zuerst ablegen, dann die Nachziel-Reste loeschen,
    // sonst stoppt die alte Frist die NPCs des neuen Rennens.
    sessionNachZielBuchen();
    rennLaufNr++;
    nachZielBis = 0; ghostAuslaufBis = 0;
    for (const c of garage) if (c.ghost) c.ghost.auslauf = false;
    // Rennuhr = Wanduhr ab hier (siehe rennUhrNullen in 15-pause.js): die Mehrspieler-Zielzeit
    // gruenZiel ist Wanduhr und wird unten direkt gegen rennZeitJetzt() gelegt.
    rennUhrNullen();
    // v1.4.48: altes Abseits (Vorrennen, hochgehoben) zaehlt am Start nicht (abseitsStartGnade, 50-drive.js).
    if (typeof abseitsStartGnade === 'function') abseitsStartGnade();
    rennintroAbbrechen();
    const introStartToken = ++rennintroStartGeneration;
    bestzeitVorherMerken();
    // v1.1.3: ein neues Rennen beginnt nie unter Gelb (stand vorher aus dem letzten Rennen).
    if (flagState !== 'green') gelbBeenden();
    // v1.1.20: auch nie mit einer noch laufenden Aufstellung (gestartet ohne den Startschirm, z. B. R1):
    // deren Autopilot haette das Fahrerauto mitten im Rennen zu seinem Startplatz gesteuert.
    if (typeof aufstellenStoppen === 'function') aufstellenStoppen(false);
    weichVerbotAnwenden();
    {
      const w = ausdruckNpcWarnung();
      if (w) { showHudToast(w); log(w, 'warn'); }
    }
    // EINSCHALTRAMPE: der Schirm zieht in 300 ms von schwarz auf Wert hoch, wie ein TFT beim
    // Einschalten. Hier und nicht in raceGreen(), weil der Schirm mit dem Knopfdruck
    // "angeht" und nicht erst bei Gruen - im Countdown will man ihn schon lesen.
    //
    // Die Klasse wird nach 320 ms wieder abgenommen, 20 ms nach dem Ende der Animation: sonst
    // startet sie beim naechsten Rennstart nicht neu, weil sie schon dransteht.
    {
      const schirm = $('race-dash');
      if (schirm) {
        schirm.classList.remove('gt3-warm');
        void schirm.offsetWidth;
        schirm.classList.add('gt3-warm');
        rennZeitTimeout(() => schirm.classList.remove('gt3-warm'), 320);
      }
    }
    // Starting conditions, applied before the lights: weather first, because the tyre
    // choice follows from it, then the tank, then the pit-stop counter.
    // 'wechsel' ist keine Lage, sondern ein Verlauf: er beginnt trocken. setWeather() mit
    // 'wechsel' zu rufen waere ein Wetter, das es nicht gibt.
    setWeather(raceWxStart === 'rain' ? 'rain' : 'dry');
    // NEUE WINDRICHTUNG FUER DIESES RENNEN, wie bestellt - je Rennstart neu gewuerfelt,
    // danach unveraendert bis zum naechsten Start. Vor setWeather() waere auch gegangen;
    // hier direkt danach steht es, weil beides zur selben "was fuer ein Rennen wird das"-
    // Ansage am Start gehoert.
    wxWindWuerfeln();
    const gruenBei = typeof gruenZiel === 'number' && gruenZiel > rennZeitJetzt() + 200 ? gruenZiel : null;
    // Mehrspieler: Wind und Wetterplan fuer alle gleich (v0.8.42).
    mpWetter = null;
    if (mpPlan && gruenBei) {
      if (mpPlan.wind && Number.isFinite(mpPlan.wind.x)) { WX_WIND.x = mpPlan.wind.x; WX_WIND.y = mpPlan.wind.y; }
      mpWetter = { gruen: gruenBei, liste: Array.isArray(mpPlan.wetterPlan) ? mpPlan.wetterPlan : [], i: 0 };
    }
    // BESTELLT (Balkonia): ein Challenge-Wetterfenster (z. B. "Regen von Minute 2 bis 4")
    // laeuft ueber denselben Plan-Mechanismus, den auch der Mehrspieler benutzt. Nur wenn
    // kein Mehrspieler-Plan vorliegt und die Challenge einen mitbringt.
    if (chWetterPlan && gruenBei) {
      mpWetter = { gruen: gruenBei, liste: chWetterPlan, i: 0 };
    }
    // Zufallsevents (v1.3.88): der Plan dieses Rennens - im WLAN-Mehrspieler der des Hosts.
    zevRennStart(mpPlan || null);
    fuel = Math.max(0, Math.min(100, raceFuelStartL / FUEL_TANK_LITERS * 100));
    // BEIDE Autos mit derselben Startmenge und beide schadenfrei. Ein Rennen, in dem das
    // eine Auto voll und das andere halb leer startet, waere kein Rennen - das ist die
    // Zusage, unter der der Zwei-Spieler-Modus gebaut ist.
    // v0.9.51 BESTELLT: "Wenn ich ein Rennen starte, setze die Autos zurueck (voller Tank,
    // kein Schaden, kalte Reifen [wenn kein Reifenwaermer])." Der Kommentar oben versprach
    // "beide schadenfrei", gesetzt wurde aber nur Auto 2 - Auto 1 behielt seinen Schaden,
    // und Spieler 3 behielt Tank und Schaden. Jetzt alle Plaetze.
    raceStartZuruecksetzen(fuel);
    // v1.4.33 (WIP): Setup je Auto (98i-setup.js) - Startmischung und Starttank je Spielerauto, bei
    // vorgegebenem Fahrgefuehl fuer alle Standard. Einmal je Start, nicht im Sendetakt.
    if (typeof setupRennstart === 'function') setupRennstart(mpPlan);
    // v1.4.33: Erfolgsballast der Meisterschaft (73-meisterschaft.js) - bei jedem Start gesetzt, sonst 0.
    if (typeof meisterBallastRennstart === 'function') meisterBallastRennstart(mpPlan);
    updateDamageFuelUI();
    racePitDone = 0;
    pitBilanz = null;   // "Letzter Stopp" im Boxenschirm gehoert zum Rennen
    raceFuelRefuelPct = 0;   // Nachfuellen ueber das Rennen, fuer die Verbrauchs-Statistik
    // v1.0.12 BESTELLT: "Pflichtstopps bitte fuer alle spieler gesteuerten Autos zaehlen."
    if (typeof zusatzPlaetze === 'function') zusatzPlaetze().forEach((z) => { z.pitDone = 0; });
    syncRaceGridOrder();
    scheduleRaceWeatherChange();
    raceLapEvents = [];
    lapEventAkku = { pit: 0, crash: 0 };
    resetTyres();   // a race starts on cold tyres, same as leaving the pits
    // Everyone starts from zero, including cars with no role: they still cross the line and
    // their times belong in the table.
    garage.forEach(c => { c.race = { laps: [], lapStart: null, pending: null, seen: 0,
                                     lastActed: 0, lastCount: null, bahnStat: bahnStatNeu() }; });
    if (typeof npcVerbrauchRennstart === 'function') npcVerbrauchRennstart();   // v1.8.105: NPC-Tank voll, neue Reifen
    if (typeof dashBoxZuruecksetzen === 'function') dashBoxZuruecksetzen();     // v2.0.43: Boxengassen-Zustand frisch
    raceLapTimes = [];
    // v1.3.81: die Sektorzeiten gehoeren zum Rennen wie die Rundenzeiten - die Zeitentabelle
    // ordnet sectorHistory[k] der Runde k zu, und Runden aus dem freien Fahren davor
    // verschoben diese Zuordnung.
    sectorHistory = [];
    sectorReset();
    autoSekSync(autoSekSp, null, 0);
    rennstandReset();
    // ---- UND DIE COCKPIT-RUNDEN AUCH, und das ist ein gemeldeter Fehler ------------
    //
    // dashLapTimes wurde beim Rennstart NIE zurueckgesetzt. Es ist die Liste der
    // Ueberfahrten seit dem Laden der Seite - und genau diese Zahl meldet die App als
    // "Runden" an den Mehrspieler-Host (mpEigenerStand in 97-sessions.js). Wer vor dem
    // Rennen ein paar Runden frei gefahren ist, stand damit schon vor dem Start vorn.
    //
    // Der Kachelzaehler wird mitgenommen: ohne ihn zaehlt die erste Ueberfahrt nach dem
    // Start als Rundenschluss einer Runde, die es nicht gab.
    dashLapTimes = [];
    dashLapStart = null;
    racePartialMs = null;
    // Same moment as the lap times: on/off-track is a statistic about THIS race, and
    // carrying a previous session's minutes into it would make the share meaningless.
    trackTimeReset();
    realSpeedReset();
    learnReset();
    if (typeof skGelesenLeeren === 'function') skGelesenLeeren();
    raceLapStart = null;
    $('race-results').style.display = 'none';
    if ($('race-results-leer')) $('race-results-leer').hidden = false;
    $('race-lap-current-row').style.display = '';
    $('race-lap-current').textContent = '-';
    // Freies Training braucht keine Ampel: es gibt niemanden, gegen den man gleichzeitig
    // losfahren muesste. Drei Sekunden Warten vor einer Trainingsrunde sind nur Wartezeit.
    // Ein aktiviertes lokales Intro bekommt ebenfalls die Ampel nach der Ansage.
    // CHALLENGE "Beste Runde" laeuft als freies Training, aber MIT Ampel: "Auto muss stehen,
    // dann kommt eine Ampel" (72-challenges.js).
    // v1.3.15 (WIP, Optionen > System): Funkprioritaet je Rolle, solange alle stehen - gesteuerte
    // Autos HIGH, NPCs & Co. BALANCED, gestaffelt (funkPrioritaetVorStart, 90-ghosts.js). Latenz (WIP):
    // VOR dem Training-Ruecksprung, damit auch das Training ohne Ampel die Stufen bekommt.
    if (typeof funkPrioritaetVorStart === 'function') funkPrioritaetVorStart();
    if ((nachstieg || raceMode === 'practice') && (nachstieg || (!gruenBei && !(typeof challengeLaeuft === 'function' && challengeLaeuft())
        && !rennintroErlaubt(gruenZiel, mpPlan)))) {
      raceState = 'racing';
      $('race-start-btn').disabled = true;
      $('race-stop-btn').disabled = false;
      raceGreen(rejoinSnap);
      return;
    }
    // Sofort, nicht erst beim naechsten Intervalltick. Der Knopf im Cockpit wurde von einem
    // Intervall alle 400 ms nachgezogen, und in diesem Fenster stand dort noch "Rennen
    // starten", waehrend das Rennen schon lief - ein Druck darauf hat es dann gestoppt. Ein
    // Knopf, der luegt, was er tun wird, ist schlimmer als einer, der langsam ist.
    rennZeitTimeout(updateRaceActButtons, 0);
    // Die Seiten des Zieleinlaufs beginnen bei jedem Rennen von vorn - sonst haengt die
    // Seite eines Autos an der Zahl der Rennen davor, und dieselbe Aufstellung endete beim
    // zweiten Mal anders als beim ersten.
    if (typeof finishSeitenZaehlerZuruecksetzen === 'function') {
      finishSeitenZaehlerZuruecksetzen();
    }
    raceState = 'countdown';
    if (typeof ampelCountdown === 'function') ampelCountdown();   // v1.6.60: Startampel Gelb, falls noch nicht
    // Fruehstart-Erkennung ab HIER, auch waehrend eines Rennintros: raceState ist schon
    // 'countdown', und wer waehrend der Ansage losfaehrt, faehrt genauso zu frueh wie
    // waehrend der Ampel (PR #8 startete die Erkennung erst mit der Ampel, man konnte das
    // ganze Intro lang frei fahren).
    fruehstartBeginnen();
    $('race-start-btn').disabled = true;
    // Abbrechen muss schon im Countdown gehen: requestRaceStop() raeumt den Zaehler mit
    // auf, und ein Countdown, aus dem man nicht herauskommt, ist eine Falle.
    $('race-stop-btn').disabled = false;
    $('race-status').textContent = 'Countdown…';
    rennZeitTimeoutStop(raceCountdownTimer); raceCountdownTimer = null;
    ampelPlan = null; ampelSchritt = null; ampelK = 0;
    setRaceLights(0);
    let ampelGestartet = false;
    const ampelBeginnen = () => {
      if (ampelGestartet || raceState !== 'countdown') return;
      ampelGestartet = true;
      $('race-status').textContent = 'Countdown…';
      // v2.0.45: Echte NPC-Ghosts heulen waehrend der roten Startampel im Stand auf (ohne BLE-Fahrbefehl).
      if (!raceFlying && !(typeof challengeLaeuft === 'function' && challengeLaeuft())
          && !(typeof vfAktiv === 'function' && vfAktiv())
          && typeof ghostStartHeulenStarten === 'function') {
        ghostStartHeulenStarten();
      }
      // Zufaellige 1-3 s Pause vor dem Start; im Mehrspieler gibt der Host sie im Plan vor,
      // damit alle gleichzeitig losfahren (sonst wuerde jedes Telefon anders wuerfeln).
      const ampelVerzog = (mpPlan && Number.isFinite(mpPlan.ampelVerzog)) ? mpPlan.ampelVerzog
                        : (1000 + Math.random() * 2000);
      // Lokal: Gruen so setzen, dass die 1. Lampe 600 ms nach dem Start erscheint
      // (1. Lampe = gruen - verzog - 4000).
      const plan = ampelZeitplan(gruenBei || rennZeitJetzt() + 4600 + ampelVerzog, ampelVerzog);
      rennZeitTimeoutStop(raceCountdownTimer);
      const schritt = (k) => {
        if (raceState !== 'countdown') return;
        ampelK = k;
        const [bei, stufe] = plan[k];
        const warte = bei - rennZeitJetzt();
        if (warte > 4) { raceCountdownTimer = rennZeitTimeout(() => schritt(k), warte); return; }
        // Kommt der Plan spaet an, werden verpasste Lichter uebersprungen - nur Gruen zaehlt.
        if (stufe > 0 && warte < -400 && k + 1 < plan.length) { schritt(k + 1); return; }
        if (stufe > 0) {
          setRaceLights(stufe);
          if (typeof startampelLicht === 'function') startampelLicht(stufe);   // v1.6.60: je Ton eine gruene Spalte mehr
          ampelTon(440 + (stufe - 1) * 60, 0.18, 'square', 0.18);
          schritt(k + 1);
          return;
        }
        raceCountdownTimer = null;
        setRaceLights('go');
        ampelTon(880, 0.35, 'square', 0.22);
        raceGreen();
        rennZeitTimeout(() => setRaceLights(0), 900);
      };
      ampelPlan = plan; ampelSchritt = schritt;
      schritt(0);
    };
    if (rennintroErlaubt(gruenZiel, mpPlan)) {
      $('race-status').textContent = t('Rennintro…');
      const intro = rennintroVorAmpel();
      const weiter = () => {
        // Stop + Neustart darf keinen alten Countdown wiederbeleben.
        // Ausschalten waehrend des Intros darf dagegen zur Ampel weitergehen.
        if (introStartToken !== rennintroStartGeneration) return;
        ampelBeginnen();
      };
      intro.then(weiter, weiter);
    } else ampelBeginnen();
  }
  // v0.9.32: die laufende Ampel um delta ms verschieben (WLAN-Mehrspieler: feinerer
  // Uhrabgleich waehrend des Vorlaufs). Nur solange noch keine Lampe leuchtet.
  let ampelPlan = null, ampelSchritt = null, ampelK = 0;
  function ampelVerschieben(delta) {
    if (!ampelPlan || !ampelSchritt || raceState !== 'countdown' || ampelK > 0) return false;
    if (ampelPlan[0][0] + delta < rennZeitJetzt() + 300) return false;
    for (const p of ampelPlan) p[0] += delta;
    rennZeitTimeoutStop(raceCountdownTimer);
    ampelSchritt(ampelK);
    return true;
  }

  // v1.4.54: beim Gruen (stehender Start) laeuft die Uhr aller anderen Autos ab jetzt, ihre erste Ueberfahrt
  // entscheidet carLapCrossed() wie bei Spieler 1 (Anlauf oder ganze Runde). Beim fliegenden Start setzt
  // endFormationLap() die Uhren, dort gibt es keinen Anlauf.
  function rennAnlaufSetzen(jetzt) {
    raceVorlaufMs = 0;
    garage.forEach((c) => {
      if (!c.race) return;
      c.race.vorlauf = 0;
      c.race.anlauf = null;
      if (raceFlying || c === playerCar) return;
      c.race.lapStart = jetzt;
      c.race.anlauf = { seit: jetzt, zaehler: typeof c.tileCount === 'number' ? c.tileCount : null };
    });
  }

  // Alles, was beim Gruen passiert. Eine Funktion, zwei Aufrufer: der Countdown und das
  // freie Training, das ihn ueberspringt.
  function raceGreen(rejoinSnap) {
    // A flying start goes to the formation lap first: the cars roll at pit-lane speed
    // and no laps count until the field crosses the line.
    raceFormationLap = rejoinSnap ? false : raceFlying;
    raceGreenAt = raceFormationLap ? null : rennZeitJetzt();
    raceWarBahnModus = istBahnModusAktiv();
    if (typeof skFreiAbschliessen === 'function') { try { skFreiAbschliessen(); } catch (e) { /* egal */ } }
    if (typeof skGelesen !== 'undefined' && Array.isArray(skGelesen)) skGelesen.length = 0;
    if (typeof ampelLos === 'function') ampelLos();   // v1.6.60: Startampel aus
    if (typeof ghostStartHeulenStoppen === 'function') ghostStartHeulenStoppen();   // v2.0.45: Uebergabe an fahrende Ghosts
    zevGruen();
    fruehstartGruen();
    rammReset();
    // v1.4.48: die ersten 2 s nach Gruen gilt kein Auto als neben der Bahn (abseitsStartGnade, 50-drive.js).
    if (typeof abseitsStartGnade === 'function') abseitsStartGnade();
    // FRISCH ZAEHLEN. Ohne das traegt ein zweites Rennen die Ueberfahrten des ersten mit
    // sich, und dann ist die Einfuehrungsrunde beim naechsten Start sofort vorbei.
    formationZaehler = new Map();
    raceState = 'racing';
    // BESTELLT: "Zeit soll anfangen zu zaehlen, sobald das erste Auto sich in Bewegung
    // setzt." Vorher liefen raceLapStart/raceStartedAt vom Moment des Gruen an - eine
    // Reaktionszeit am Start ging damit von der ersten Rundenzeit ab. Beide bleiben jetzt
    // null, bis raceClockTick() ueber raceMoveErkannt() die erste Bewegung sieht.
    raceLapStart = null;
    raceAwaitingMove = true;
    raceAnlaufZaehler = null;
    rennAnlaufSetzen(rennZeitJetzt());
    // Wiedereinstieg in laufendes Multiplayer-Rennen (z. B. nach leerem Akku & Autowechsel):
    // Runden, Vorlauf, Boxenstopps, Sektoren und Bahn-Statistik NACH rennAnlaufSetzen() wiederherstellen.
    if (rejoinSnap && Array.isArray(rejoinSnap.laps)) {
      const pauseMs = Math.max(0, Date.now() - (Number(rejoinSnap.savedAt) || Date.now()));
      raceLapTimes = rejoinSnap.laps.map((l, idx) => ({
        lap: l && l.lap ? l.lap : (idx + 1),
        ms: Math.max(0, Math.round(Number(l && l.ms) || 0)),
        crossedAt: rennZeitJetzt(),
      })).filter((l) => l.ms > 0);
      dashLapTimes = raceLapTimes.map((l) => l.ms);
      raceVorlaufMs = (Number(rejoinSnap.vorlauf) || 0) + pauseMs;
      racePitDone = rejoinSnap.pitDone | 0;
      raceLapEvents = Array.isArray(rejoinSnap.lapEvents) ? rejoinSnap.lapEvents.slice() : [];
      sectorHistory = Array.isArray(rejoinSnap.sektoren) ? rejoinSnap.sektoren.slice() : [];
      if (rejoinSnap.bahnStat) {
        bahnStatP1 = Object.assign(bahnStatNeu(), {
          fehllesRunden: rejoinSnap.bahnStat.fehllesRunden | 0,
          gepruefteRunden: rejoinSnap.bahnStat.gepruefteRunden | 0,
          timeOn: Number(rejoinSnap.bahnStat.timeOn) || 0,
          timeOff: Number(rejoinSnap.bahnStat.timeOff) || 0,
        });
      }
      if (typeof im !== 'undefined' && im && im.rennen) {
        if (rejoinSnap.besteMs > 0) im.rennen.besteMs = rejoinSnap.besteMs;
        if (rejoinSnap.besteAuto) im.rennen.besteAuto = rejoinSnap.besteAuto;
      }
      if (Array.isArray(rejoinSnap.extraCars) && rejoinSnap.extraCars.length) {
        const rest = rejoinSnap.extraCars.slice();
        for (const c of garage) {
          if (!c || c === playerCar || c.role === 'safetycar' || c.role === 'reinig' || c.role === 'online') continue;
          const idx = rest.findIndex((x) => (x.deviceId && c.device && String(c.device.id) === x.deviceId) || (x.role && c.role === x.role));
          if (idx >= 0) {
            const x = rest.splice(idx, 1)[0];
            if (!c.race) c.race = { laps: [], lapStart: null, pending: null, seen: 0, lastActed: 0, lastCount: null, bahnStat: bahnStatNeu() };
            c.race.laps = Array.isArray(x.laps) ? x.laps.map((l) => Object.assign({}, l)) : [];
            c.race.vorlauf = (Number(x.vorlauf) || 0) + pauseMs;
            c.race.lapStart = rennZeitJetzt();
            c.race.anlauf = null;
            if (x.bahnStat) c.race.bahnStat = Object.assign(bahnStatNeu(), x.bahnStat);
          }
        }
      }
      raceAwaitingMove = false;
      raceFormationLap = false;
      raceLapStart = rennZeitJetzt();
      raceStartedAt = raceLapStart;
      dashLapStart = raceLapStart;
      raceRejoinAnlauf = true;
      raceAnlaufZaehler = (dashLastTileCounter !== null && dashLastTileCounter !== undefined) ? dashLastTileCounter : null;
      if (typeof imCfStandSendenJetzt === 'function') { try { imCfStandSendenJetzt(true); } catch (e) { /* egal */ } }
      if (typeof imStandZeichnen === 'function') { try { imStandZeichnen(); } catch (e) { /* egal */ } }
      if (typeof ovScreenRender === 'function') { try { ovScreenRender(); } catch (e) { /* egal */ } }
      showHudToast(t('Rennen fortgesetzt · Runde {n}').replace('{n}', String(raceLapTimes.length)));
    }
    // In einer Challenge faehrt man allein: keine Ghosts.
    const imChallenge = typeof challengeLaeuft === 'function' && challengeLaeuft();
    if (!imChallenge) launchGhosts();   // green means green for everyone
    // Knockout-Wertung (experimentell): Leben und Geisterstand zuruecksetzen. Geister zaehlen
    // nach launchGhosts(), weil sie erst dort gestartet werden.
    // GEMELDET (v0.9.27): "nach Derby spielen ist beim normalen Rennen der Cockpit-Schirm noch
    // im Derby-Modus". Ein abgebrochenes Derby (Menue, Rennen beenden) kam nie bei derbyEnde()
    // an, derbyLaeuft blieb wahr - und das naechste Rennen war ein Derby ohne es zu wissen.
    // Jetzt gilt der Modus des NEUEN Rennens, und finishRace() raeumt ohnehin auf.
    derbyLaeuft = false; knockoutLaeuft = false;
    if (raceMode === 'knockout') {
      knockoutLeben = KO_LEBEN;
      for (const z of zusatzPlaetze()) z.koLeben = KO_LEBEN;
      knockoutSieger = null; knockoutLaeuft = true;
      for (const c of garage) if (c && c.ghost) c.ghost.eliminated = false;
      knockoutGeister = knockoutGeisterZaehlen();
      showHudToast('Knockout: ' + knockoutGeister + ' ' + t('Geister') + ' · ' + KO_LEBEN + ' ' + t('Leben'));
    }
    if (raceMode === 'derby') {
      derbyLaeuft = true; derbySieger = null; derbyTitel = null;
      derbyHealth = DERBY_MAX; derbyKills = 0; derbyTot1 = false;
      for (const z of zusatzPlaetze()) { z.derbyHealth = DERBY_MAX; z.derbyKills = 0; z.derbyTot = false; }
      for (const c of garage) if (c && c.ghost) {
        c.ghost.derbyHealth = DERBY_MAX; c.ghost.derbyAus = false; c.ghost.derbyKills = 0;
      }
      showHudToast('Derby: ' + derbyGeisterZaehlen() + ' ' + t('Gegner') + ' · Health 100');
      derbyEinstellungenAn();
    }
    if (raceFormationLap) {
      // formationPace() und nicht PIT_SPEED_FACTOR: der Deckel muss zum Ziel des
      // Autopiloten passen, sonst regelt der gegen eine Wand.
      limitFormation = formationPace(); applySpeedLimit();
      // Der Flaggenstreifen haengt sonst nur an Flaggenwechseln, und die Einfuehrungsrunde
      // ist keiner - ohne diesen Aufruf faehrt das Auto von selbst und nichts sagt es.
      updateFlagUi();
      showHudToast(t('Einführungsrunde'));
    }
    // KEIN SPRUNG MEHR ZUR UEBERSICHT bei Gruen (v0.8.24, vom Nutzer bestaetigt: "alles so
    // machen"): der Schirm, den man sich gewaehlt hat, bleibt stehen.

    // raceStartedAt bleibt null, bis raceClockTick() Bewegung sieht - siehe die
    // Begruendung oben bei raceLapStart.
    raceStartedAt = null;
    // CHALLENGE: die Uhr laeuft ab Gruen und nicht ab der ersten Bewegung - die Reaktion am
    // stehenden Start gehoert zur Zeit, sonst waere ein Zoegern gratis.
    if (imChallenge) {
      raceAwaitingMove = false;
      raceLapStart = rennZeitJetzt();
      raceStartedAt = raceLapStart;
      dashLapZaehler = dashLastTileCounter;
    }
    if (raceClockTimer) clearInterval(raceClockTimer);
    raceClockTimer = setInterval(raceClockTick, 250);
    $('race-status').textContent = raceFormationLap
      ? 'Einführungsrunde, Limit bis Start/Ziel'
      : t('{m} läuft').replace('{m}', t(RACE_MODES[raceMode].label));
    $('race-stop-btn').disabled = false;
    updateRaceActButtons();
  }

  // Stops NOW. This used to set 'finishing' and let the current lap complete, which was
  // the original spec but reads wrong for a button labelled "abbrechen": pressing stop and
  // then watching the car carry on for another lap looks like the button did nothing.
  // The lap in progress is discarded rather than recorded — it was never completed, and
  // counting a partial lap would poison the fastest-lap column.
  function requestRaceStop() {
    if (raceState !== 'racing' && raceState !== 'countdown' && raceState !== 'finishing') return;
    if (raceCountdownTimer) { rennZeitTimeoutStop(raceCountdownTimer); raceCountdownTimer = null; }
    if (typeof ghostStartHeulenStoppen === 'function') ghostStartHeulenStoppen();
    setRaceLights(0);
    // KEIN AUSLAUFEN bei einem Abbruch von Hand. Wer abbricht, will, dass es aufhoert -
    // eine Extrarunde saehe aus, als haette der Knopf nichts getan. Dieselbe Ueberlegung,
    // mit der die laufende Runde hier verworfen und nicht gewertet wird.
    const warChallenge = typeof challengeLaeuft === 'function' && challengeLaeuft();
    finishRace(false);
    showHudToast(warChallenge ? t('Challenge beendet') : 'Rennen abgebrochen');
    updateRaceActButtons();
  }

  // Missed mandatory stops, as a time penalty in whole seconds. Reported separately from
  // the lap times rather than folded into them: a penalty is not a lap, and hiding it
  // inside one would make the fastest lap a lie.
  function racePenaltyMs() {
    const missed = Math.max(0, racePitRequired - racePitDone);
    // v1.3.88: dazu nicht abgeleistete Durchfahrtsstrafen der Zufallsevents (+20 s je Strafe).
    // v2.1.29: und eine nicht abgesessene Tempostrafe aus der Boxengasse.
    return missed * racePitPenaltyS * 1000 + zevStrafeZeitMs(1) + rammTempoOffen(playerCar) * 1000;
  }
  // Dieselbe Strafe fuer Spieler 2/3 (v1.0.12): je verpasstem Pflichtstopp racePitPenaltyS.
  function strafeMsVon(wer) {
    if (!wer || wer === 1) return racePenaltyMs();
    const z = typeof zusatzPlatz === 'function' ? zusatzPlatz(wer) : null;
    if (!z) return 0;
    return Math.max(0, racePitRequired - (z.pitDone || 0)) * racePitPenaltyS * 1000 + zevStrafeZeitMs(wer) + rammTempoOffen(z.car || z) * 1000;
  }
  // Welcher Spielerplatz faehrt dieses Auto (Rolle player, player2, player3)? 0 = keiner.
  function spielerPlatzVonRolle(rolle) {
    const m = /^player(\d?)$/.exec(rolle || '');
    return m ? (parseInt(m[1], 10) || 1) : 0;
  }

  // Wie lange ein Ghost hoechstens noch faehrt, um seine Runde zu beenden. 90 s ist
  // grosszuegig - eine Runde auf einer Wohnzimmerbahn dauert gemessen unter 20 s -, und die
  // Grenze ist nicht fuer den Normalfall da, sondern fuer den Ghost, der neben der Bahn
  // liegt und nie ankommt.
  // v1.1.3 BESTELLT: "20 s nachdem der Sieger im Ziel ist, muessen alle Ghosts stoppen, auch
  // auf / neben der Bahn (Autos, die auf dem Dach liegen, fahren sonst ewig weiter)". Vorher
  // 90 s, und danach haengte finishGhost noch einmal 60 s Rueckweg an.
  const GHOST_AUSLAUF_MAX_MS = 20000;
  // Ein NPC, der danach noch auf dem Rueckweg zum Startplatz ist, darf weiterfahren - aber nur,
  // solange sein Kachelzaehler laeuft (juengster Kachelwechsel nicht aelter als das hier).
  const NACHZIEL_FORTSCHRITT_MS = 2500;
  let ghostAuslaufBis = 0;
  let nachZielBis = 0;
  // v1.7.116: Zaehler je Rennende (gegen verspaetete Timer des Vorrennens) und die noch nicht
  // abgelegte Sitzung, solange NPCs ihre Auslaufrunde fahren.
  let rennLaufNr = 0;
  let sessionAusstehend = false;
  function sessionNachZielBuchen() {
    if (!sessionAusstehend) return;
    sessionAusstehend = false;
    if (typeof sessionRecord === 'function') {
      sessionRecord();
      if (typeof renderSessions === 'function') renderSessions();
    }
  }

  // `auslaufen` = die Ghosts duerfen ihre angefangene Runde zu Ende fahren. Vorgabe ja;
  // requestRaceStop() uebergibt ausdruecklich false.
  // v1.4.54: die Uhren beim Rennende anhalten - ausser bei NPCs, die ihre Runde noch zu Ende fahren. Hier
  // wurden ALLE auf null gesetzt, und carLapCrossed() wertet die Auslaufrunde nur mit laufender Uhr: die
  // letzte Runde eines NPCs, der nach Spieler 1 ueber die Linie kam, fehlte im Ergebnis (das Ziel dort sagt
  // ausdruecklich "Die Runde wird noch GEWERTET").
  function rennUhrenAnhalten(willAuslaufen) {
    garage.forEach((c) => {
      if (!c.race) return;
      const rollt = willAuslaufen && c.role === 'ghost' && c.ghost && !c.parked && !c.ghost.finish;
      if (!rollt) c.race.lapStart = null;
    });
  }
  function finishRace(auslaufen) {
    rennPauseBeenden();
    if (raceState === 'finished') return; // Ergebnisansage nur einmal planen.
    if (auslaufen === false && typeof im !== 'undefined' && im && im.an && im.rennen
        && !(typeof imIstHost === 'function' && imIstHost()) && typeof imRejoinSpeichern === 'function') {
      try { imRejoinSpeichern(true); } catch (e) { /* egal */ }
    }
    raceBeendetNormal = auslaufen !== false;
    rennintroStartGeneration++;
    rennintroAbbrechen();
    rennstandAbbrechen();
    raceState = 'finished';
    // v1.1.3 GEMELDET: "Rennende sollte auch die gelbe Flagge beenden". Nicht ueber
    // setFlag('green') - das zeigt "GRUEN" und schickt das Safety Car heim; es steht hier
    // ohnehin gleich. Ein laufender Neustart-Countdown prueft flagState und verfaellt.
    gelbBeenden();
    if (typeof ampelRennende === 'function') ampelRennende();   // v1.6.60: Startampel wieder Rot
    // Das Safety Car steht beim Rennende - es hat in keinem Ergebnis etwas zu suchen.
    garage.forEach((c) => {
      if ((c.role === 'safetycar' || c.role === 'reinig' || c.role === 'online') && c.ghost && c.ghost.running) {
        stopGhost(c);
        if (c.role === 'safetycar' && typeof safetyCarLichtAus === 'function') safetyCarLichtAus(c);
      }
    });
    raceGreenAt = null;
    fruehstartReset();
    derbyEinstellungenZurueck();
    derbyLaeuft = false; knockoutLaeuft = false;
    if (typeof derbyCockpitMalen === 'function') derbyCockpitMalen();
    mpWetter = null;
    // Zufallsevents: Event beenden, offene Durchfahrtsstrafen werden VOR den Strafansagen unten zu
    // Zeitstrafen (racePenaltyMs/strafeMsVon lesen sie).
    zevRennende();
    // Die laufende Runde festhalten und die Uhr anhalten. Ohne das Nullsetzen von
    // raceLapStart rechnet die Anzeige weiter gegen rennZeitJetzt() und die Runde waechst nach
    // dem Ende einfach weiter.
    const now = rennZeitJetzt();
    racePartialMs = raceLapStart !== null ? now - raceLapStart
                  : (dashLapStart !== null ? now - dashLapStart : null);
    raceLapStart = null;
    raceAwaitingMove = false;
    dashLapStart = null;
    rennUhrenAnhalten(auslaufen !== false);
    // Whatever happened, the formation lap is over and its speed limit goes with it.
    if (raceFormationLap) {
      raceFormationLap = false;
      limitFormation = 1; applySpeedLimit();
    }
    if (raceClockTimer) { clearInterval(raceClockTimer); raceClockTimer = null; }
    raceStartedAt = null;
    // Zielflagge: die Ghosts rollen aus, halten an und blinken dreimal. Vorher stand hier
    // stopGhost(), also "Nullen schreiben und dunkel stehenbleiben".
    //
    // Diese Stelle ist die richtige und die einzige: alle Endbedingungen laufen durch
    // finishRace() (Rundenzahl erreicht, Zeit abgelaufen und letzte Runde beendet, Stopp von
    // Hand), also wird die Sequenz von jeder ausgeloest, ohne sie einzeln zu verdrahten.
    // ---- Die Zielflagge gilt JE AUTO beim Ueberfahren -------------------------------
    //
    // Bis v0.5.17 stand hier finishGhost() fuer jeden, und das ganze Feld blieb mitten auf
    // der Bahn stehen, sobald der Fahrer ueber die Linie kam. Auf einer echten Bahn faehrt
    // jeder seine angefangene Runde zu Ende.
    //
    // Wer schon steht oder gar nicht faehrt, laeuft nicht aus - fuer den gilt die Flagge
    // sofort, sonst wartete das Rennen auf ein Auto, das sich nicht bewegt.
    const willAuslaufen = auslaufen !== false;
    if (!willAuslaufen) ansagenReset();
    ghostAuslaufBis = willAuslaufen ? now + GHOST_AUSLAUF_MAX_MS : 0;
    nachZielBis = willAuslaufen ? now + GHOST_AUSLAUF_MAX_MS : 0;
    // ---- WIE VIELE LAUFEN AUS? Das ist der Nenner der Ausroll-Staffel -------------
    //
    // VOR der Schleife gezaehlt und nicht darin: die Schleife ruft finishGhost() bereits,
    // und die Funktion braucht die Zahl schon beim ersten Aufruf. Dieselbe Bedingung wie
    // unten, damit die beiden nicht auseinanderlaufen koennen.
    const rollende = garage.filter(c => c.role === 'ghost'
      && willAuslaufen && c.ghost && !c.parked && !c.ghost.finish).length;
    if (typeof finishSeitenZaehlerZuruecksetzen === 'function') {
      finishSeitenZaehlerZuruecksetzen(rollende);
    }
    garage.forEach(c => {
      if (c.role !== 'ghost') return;
      const faehrt = willAuslaufen && c.ghost && !c.parked && !c.ghost.finish;
      if (faehrt) {
        c.ghost.auslauf = true;
        return;
      }
      // ABBRUCH VON HAND: sofort anhalten, wie der Knopf "Ghosts anhalten". Kein
      // Ausrollen - wer abbricht, will, dass es aufhoert. Vorher stand hier finishGhost()
      // auch fuer den Abbruch, und die Ghosts rollten noch ein paar Kacheln weiter.
      if (!willAuslaufen) { stopGhost(c); return; }
      finishGhost(c);
    });
    // v1.0.30: mit dem Rennende verstummen die NPCs (80-sound.js).
    if (typeof ghostStimmenRennende === 'function') ghostStimmenRennende();
    // v2.1.37 (Vorschlag 2.1): NPC-Rennbilanz ins Protokoll schreiben (Testabend mit echten Autos).
    if (typeof npcRennZaehler === 'object' && typeof npcRennZaehlerText === 'function') {
      const hatNpc = garage.some((c) => c.role === 'ghost')
        || npcRennZaehler.versuche > 0 || npcRennZaehler.beruehrungen > 0 || npcRennZaehler.abfluege > 0;
      if (hatNpc) log(npcRennZaehlerText(), 'info');
    }
    if (willAuslaufen && garage.some(c => c.role === 'ghost' && c.ghost && c.ghost.auslauf)) {
      showHudToast(t('NPCs fahren die Runde zu Ende'));
    }
    if (willAuslaufen) {
      rennEreignisStrafe(1, racePenaltyMs() / 1000);
      zusatzAktiv().forEach(z => rennEreignisStrafe(z.nr, strafeMsVon(z.nr) / 1000));
    }
    const missed = Math.max(0, racePitRequired - racePitDone);
    $('race-status').textContent =
      `Beendet (${raceLapTimes.length} Runde${raceLapTimes.length === 1 ? '' : 'n'})`
      + (racePartialMs !== null
         ? `, letzte Runde unvollendet nach ${formatLapTime(racePartialMs)}` : '')
      + (missed > 0 ? `, ${missed} Pflichtstopp${missed === 1 ? '' : 's'} verpasst, `
                      + `+${missed * racePitPenaltyS} s Strafe` : '')
      + (rammTempoOffen(playerCar) > 0 ? `, ${t('zu schnell in der Boxengasse')}: +${rammTempoOffen(playerCar)} s` : '')
      + ((typeof zusatzAktiv === 'function' ? zusatzAktiv() : []).map((z) => {
        const s = strafeMsVon(z.nr) / 1000;
        return s > 0 ? `, P${z.nr}: +${s} s Strafe` : '';
      }).join(''));
    // DER RUNDENZAEHLER, aber nur bei einer echten Zielflagge. Wer von Hand abbricht,
    // bekommt keine Fanfare - dieselbe Ueberlegung, mit der die Ghosts dann auch nicht
    // auslaufen: ein Abbruch ist kein Zieleinlauf.
    const ergebnisFanfare = willAuslaufen ? playRaceEndFanfare() : null;
    if (willAuslaufen) rennstandRennende(ergebnisFanfare);
    $('race-start-btn').disabled = false;
    $('race-lap-current-row').style.display = 'none';
    $('race-results').style.display = '';
    if ($('race-results-leer')) $('race-results-leer').hidden = true;
    renderRaceResults();
    renderPositionPlot();
    if (typeof imRundeGefahren === 'function') imRundeGefahren();
    if (typeof imStandZeichnen === 'function') imStandZeichnen();
    // Und einmal sichtbar dort, wo gerade gedrueckt wurde. Ohne das erschien das Ergebnis
    // nur im Tab "Renneinstellungen" - wer im Cockpit auf Stopp drueckt, sah nichts, und
    // beim freien Training sah es deshalb aus, als gebe es ueberhaupt keine Ergebnisse.
    // BESTELLT: kein eigenes Ueberlagerungsfenster mehr - stattdessen ins Cockpit zum
    // Schirm "Rennen" springen, der die Tabelle ohnehin schon zeigt (ovScreenRender()
    // laeuft im 120-ms-Takt weiter und malt die Endstaende sofort).
    // SEIT v0.8.24 KEIN HARTER SPRUNG MEHR aus einem Menue: ist man im Cockpit, kommt die
    // Uebersicht; sonst eine Einblendung "Rennen beendet - Ergebnis ansehen", und Options
    // bzw. ein Klick fuehrt dann ins Cockpit auf die Uebersicht (51-konsole.js).
    // Eine Challenge zeigt ihr Ergebnis selbst (Wertung, Bestenliste, Nochmal).
    // Meisterschaft (73-meisterschaft.js): wertet, sobald alle im Ziel sind, und zeigt danach
    // den Zwischenstand. Das normale Ergebnis kommt trotzdem zuerst.
    if (typeof meisterRennenEnde === 'function') meisterRennenEnde(willAuslaufen);
    // v1.5 (WIP): Karriere (98l-karriere.js), dieselbe Geduld bis alle im Ziel sind.
    if (typeof karriereRennenEnde === 'function') karriereRennenEnde(willAuslaufen);
    // Online-Streckenzeiten (72c-strecken-online.js): nicht fuer Challenges, die haben eigene Listen.
    if (typeof skSitzungEnde === 'function' && !(typeof challengeLaeuft === 'function' && challengeLaeuft())) skSitzungEnde();
    // v1.6.56: ein Rennen mit dem virtuellen Auto (konsoleLosfahren im Modus Virtuell) beendet die virtuelle Fahrt mit.
    // v1.7.116: nur beenden, wenn seitdem kein neues Rennen begonnen hat (rennLaufNr).
    const laufNrEnde = ++rennLaufNr;
    if (typeof VF !== 'undefined' && VF.aktiv && VF.extern === 'rennen') setTimeout(() => { if (laufNrEnde === rennLaufNr && raceState === 'finished' && VF.aktiv && VF.extern === 'rennen') virtuellBeenden(); }, 1200);
    if (typeof challengeRennenEnde === 'function' && challengeRennenEnde(willAuslaufen)) { /* erledigt */ }
    else if (typeof konsoleRennenBeendet === 'function') konsoleRennenBeendet();
    else {
      if (typeof showTab === 'function') showTab('race');
      if (typeof cockpitScreenZu === 'function') cockpitScreenZu('uebersicht');
    }
    // v1.0.25: Time Attack bekommt dazu seine Zusammenfassung.
    bestzeitZusammenfassungZeigen();
    // Und ablegen. Hier, weil dies die eine Stelle ist, an der ein Rennen wirklich vorbei
    // ist - und nach showRaceSummary(), damit ein Fehlschlag beim Speichern das Ergebnis
    // nicht verdeckt.
    // v1.7.116: rollen noch NPCs aus, wird erst nach deren Zielrunden abgelegt (ghostAuslaufFertig, nachZielTick).
    sessionAusstehend = true;
    if (!garage.some(c => c.role === 'ghost' && c.ghost && c.ghost.auslauf)) sessionNachZielBuchen();
  }

  // Wenn der letzte Ghost angekommen ist, steht das Ergebnis fest - also neu zeichnen.
  // Die Tabelle war beim Fallen der Flagge schon gemalt, und die Auslaufrunden kommen erst
  // danach dazu; ohne diesen Aufruf fehlten sie darin.
  function ghostAuslaufFertig() {
    if (garage.some(c => c.role === 'ghost' && c.ghost && c.ghost.auslauf)) return;
    ghostAuslaufBis = 0;
    renderRaceResults();
    renderPositionPlot();
    if (typeof imRundeGefahren === 'function') imRundeGefahren();
    if (typeof imStandZeichnen === 'function') imStandZeichnen();
    showHudToast(t('Alle im Ziel'));
    sessionNachZielBuchen(); // v1.7.116
  }

  // Die Grenze. Ein eigener, langsamer Takt reicht: hier wird auf Sekunden gewartet und
  // nicht auf Millisekunden.
  setInterval(nachZielTick, 1000);
  // v1.1.3: Nach Ablauf der 20 s wird ANGEHALTEN (stopGhost), nicht mehr finishGhost - das
  // schickte den Ghost auf den Rueckweg, also noch eine Runde. Wer da noch auslaeuft, steht.
  // Wer auf dem Rueckweg zum Startplatz ist, faehrt nur weiter, solange sein Kachelzaehler
  // laeuft; ein geparktes, umgekipptes oder neben der Bahn stehendes Auto steht sofort.
  // Der Takt prueft das jede Sekunde weiter, bis kein NPC mehr unterwegs ist.
  function nachZielTick(jetzt) {
    if (rennPauseAktiv()) return;
    // v1.7.116: nur nach einem Rennende; zuerst ausstehende Sitzung ablegen, wenn niemand mehr ausrollt.
    if (raceState !== 'finished') return 0;
    if (sessionAusstehend && !garage.some(c => c.role === 'ghost' && c.ghost && c.ghost.auslauf)) sessionNachZielBuchen();
    const now = jetzt || rennZeitJetzt();
    if (!nachZielBis || now < nachZielBis) return 0;
    let n = 0, gestoppt = 0, unterwegs = 0;
    ghostAuslaufBis = 0;
    garage.forEach(c => {
      if (c.role !== 'ghost' || !c.ghost) return;
      const g = c.ghost;
      if (g.auslauf) {
        g.auslauf = false;
        stopGhost(c);
        n++; gestoppt++;
        return;
      }
      if (!g.running) return;
      const rueckweg = g.nachZiel && g.aufstellZiel !== undefined && g.aufstellZiel !== null;
      const kommtVoran = !c.parked && c.tileAt && (now - c.tileAt) < NACHZIEL_FORTSCHRITT_MS;
      if (rueckweg && kommtVoran) { unterwegs++; return; }
      stopGhost(c);
      gestoppt++;
    });
    if (!unterwegs) nachZielBis = 0;
    if (n) {
      log('Auslaufrunde abgebrochen: ' + n + ' Auto(s) kamen nicht ans Ziel.', 'info');
      renderRaceResults();
      renderPositionPlot();
    }
    sessionNachZielBuchen(); // v1.7.116: alle Auslaeufer sind jetzt gestoppt
    return gestoppt;
  }

  // v1.1.3: die gelbe Flagge ohne Toast und ohne Safety-Car-Heimfahrt aufheben (Rennende,
  // neuer Start). Der Neustart-Countdown (yellowRestart) prueft flagState und verfaellt.
  function gelbBeenden() {
    flagState = 'green';
    limitYellow = 1;
    applySpeedLimit();
    if (typeof updateFlagUi === 'function') updateFlagUi();
    setRaceLights(0);
  }

  // ---- Race mode selector ----
  function applyRaceModeUi() {
    syncRaceModeTiles();
    const m = RACE_MODES[raceMode];
    $('race-limit-label').textContent = t(m.unit);
    $('race-mode-hint').textContent = t(m.hint);
    $('race-start-btn').textContent = `\u{1F3C1} ${m.label} starten`;
    // Free practice has no limit, so the field would be a lie. Disabled, not hidden:
    // a control that vanishes makes people wonder whether they broke something.
    // DERBY (v0.8.126): das Limit ist das KILLS-ZIEL und wird deshalb aktiviert - sonst
    // koennte man es nicht auf 1 setzen. Die Voreinstellung setzt der Moduswechsel unten.
    // v1.8.175: Training ist wieder unbedingt ohne Ende (Feld gesperrt, Wert 0); nur Time Attack erlaubt noch 0 oder Minuten.
    const ohneEnde = raceMode === 'bestzeit';
    if (raceMode === 'practice') { raceLimit = 0; $('race-limit').value = '0'; }
    const limDis = !m.timed && raceMode !== 'derby' && !ohneEnde;
    $('race-limit').disabled = limDis;
    $('race-limit').min = (ohneEnde || raceMode === 'practice') ? '0' : '1';
    const limSteuer = $('race-limit').closest('.num-steuer');
    if (limSteuer) {
      for (const btn of limSteuer.querySelectorAll('.num-minus, .num-plus')) btn.disabled = limDis;
    }
    // Fruehstart-Zusatzrunde gibt es nur im Rundenrennen (sonst gilt Durchfahrt, fruehstartStrafe).
    const fsExtra = document.querySelector('#race-fruehstart-strafe option[value="extra"]');
    if (fsExtra) fsExtra.disabled = raceMode !== 'laps';
    // 0.7, not 0.45. On white 0.45 was a legible grey; on black it collapsed to 2.7:1,
    // and this label still has to be readable while it says which unit is NOT in use.
    $('race-limit-label').style.opacity = (m.timed || raceMode === 'derby') ? '' : '0.7';
  }
  // Kacheln und Wetterknoepfe schreiben in das versteckte Auswahlfeld und loesen change
  // aus. Damit gibt es weiter genau EINE Stelle, die auf eine Aenderung reagiert, und die
  // Voreinstellungen koennen den Modus setzen, ohne die Kacheln zu kennen.
  // ---- RENNTYPEN JE SENSORMODUS (v1.2.4) ---------------------------------------------------
  // BESTELLT: "Mach die auswaehlbaren Renntypen abhaengig vom Sensor-Modus. Also wenn ich auf der Bahn fahre, dann
  // kein Demolition Derby, und wenn ich frei fahre, kein Time Attack." Ein verbotener Typ verschwindet aus Kacheln,
  // Liste und dem Durchschalten auf FAHREN; war er gewaehlt, faellt die Wahl auf Training zurueck.
  function renntypErlaubt(modus) {
    // v1.6.114 BESTELLT: "virtuelles Fahren ... dort nicht NPC Knockout und Derby anzeigen". Im Modus Virtuell gilt der
    // Sensormodus nicht (die virtuelle Bahn liest immer alle Teile).
    if (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell()) {
      if ((typeof vfIstFlugplatzModus === 'function' && vfIstFlugplatzModus()) || (typeof vfIstOpenWorldModus === 'function' && vfIstOpenWorldModus())) return modus === 'practice';
      return modus !== 'knockout' && modus !== 'derby';
    }
    return trackMode === 'on' ? modus !== 'derby' : modus !== 'bestzeit';
  }
  function renntypenFiltern() {
    const s = $('race-mode');
    if (!s) return;
    for (const o of s.options) { o.disabled = !renntypErlaubt(o.value); o.hidden = o.disabled; }
    for (const b of document.querySelectorAll('#race-mode-tiles .mode-tile')) b.hidden = !renntypErlaubt(b.dataset.mode);
    if (!renntypErlaubt(s.value)) {
      const alt = RACE_MODES[s.value] ? RACE_MODES[s.value].label : s.value;
      s.value = 'practice';
      s.dispatchEvent(new Event('change', { bubbles: true }));
      if (typeof showHudToast === 'function') {
        const wo = (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell())
          ? ((typeof vfIstOpenWorldModus === 'function' && vfIstOpenWorldModus()) ? t('gibt es auf Costa Corsa nicht')
            : (typeof vfIstFlugplatzModus === 'function' && vfIstFlugplatzModus()) ? t('gibt es auf dem Modellflugplatz nicht') : t('gibt es im virtuellen Fahren nicht'))
          : trackMode === 'on' ? t('gibt es auf der Bahn nicht') : t('gibt es im Ausdruck-Modus nicht');
        showHudToast(t(alt) + ' ' + wo + ' – ' + t('Training'));
      }
    }
    syncRaceModeTiles();
  }
  // Im Ausdruck-Modus koennen NPCs und Safety Car nicht fahren (sie brauchen die gelesene Bahn). Eine Warnung, wenn
  // trotzdem welche in der Garage stehen - beim Rennstart und beim Meisterschafts-Event.
  function ausdruckNpcWarnung() {
    if (trackMode === 'on' || typeof garage === 'undefined') return '';
    const n = garage.filter((c) => c.device && (c.role === 'ghost' || c.role === 'online' || c.role === 'safetycar')).length;
    return n ? t('Ausdruck-Modus: NPCs und Safety Car fahren hier nicht') + ' (' + n + ')' : '';
  }
  function syncRaceModeTiles() {
    const v = $('race-mode').value;
    for (const b of document.querySelectorAll('#race-mode-tiles .mode-tile')) {
      b.classList.toggle('sel', b.dataset.mode === v);
      b.setAttribute('aria-pressed', b.dataset.mode === v ? 'true' : 'false');
    }
  }
  for (const b of document.querySelectorAll('#race-mode-tiles .mode-tile')) {
    b.addEventListener('click', () => {
      $('race-mode').value = b.dataset.mode;
      $('race-mode').dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  function syncRaceWxPick() {
    const v = $('race-wx-start').value;
    for (const b of document.querySelectorAll('#race-wx-pick button')) {
      b.classList.toggle('sel', b.dataset.wx === v);
      b.setAttribute('aria-pressed', b.dataset.wx === v ? 'true' : 'false');
    }
  }
  for (const b of document.querySelectorAll('#race-wx-pick button')) {
    b.addEventListener('click', () => {
      $('race-wx-start').value = b.dataset.wx;
      $('race-wx-start').dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  $('race-wx-start').addEventListener('change', syncRaceWxPick);
  syncRaceWxPick();

  $('race-mode').addEventListener('change', (e) => {
    // v1.2.4: ein im Sensormodus verbotener Typ (z. B. aus der Sicherung) faellt auf Training zurueck.
    if (!renntypErlaubt(e.target.value)) { renntypenFiltern(); return; }
    raceMode = e.target.value;
    // Sensible default per mode rather than carrying a minute count over into a lap count.
    // DERBY (v0.8.126): das Limit ist das KILLS-ZIEL, Voreinstellung 1.
    raceLimit = raceMode === 'laps' ? 10 : (raceMode === 'derby' ? 1
      : ((raceMode === 'practice' || raceMode === 'bestzeit') ? 0 : 2));
    $('race-limit').value = raceLimit;
    applyRaceModeUi();
    if (raceMode === 'knockout') knockoutBereit(true);
    if (raceMode === 'bestzeit') bestzeitBereit(true);
  });
  // v1.2.4: beim Laden einmal nach dem Sensormodus filtern (applyScanMode lief schon, bevor es diese Datei gab).
  renntypenFiltern();
  $('race-limit').addEventListener('input', (e) => {
    // v1.8.175: Im Training bleibt das Limit immer 0 (unendlich), auch bei programmatischem Setzen.
    if (raceMode === 'practice') { raceLimit = 0; e.target.value = '0'; return; }
    const v = parseInt(e.target.value, 10);
    if (Number.isFinite(v) && (v >= 1 || (v === 0 && raceMode === 'bestzeit'))) raceLimit = v;
  });

  $('race-wx-start').addEventListener('change', (e) => {
    raceWxStart = e.target.value;
    if (typeof vfSchneeSetzen === 'function') vfSchneeSetzen(false);   // v1.8.45: Schnee ist nur virtuell; die virtuelle Garage setzt ihn danach selbst
    // Sofort planen, nicht erst bei der naechsten Rennvorbereitung - sonst passiert im
    // freien Fahren nie etwas.
    if (raceWxStart === 'wechsel' && wxWechselAt === null) wxWechselPlanen(weather === 'rain');
    if (raceWxStart !== 'wechsel') wxWechselAt = null;
  });
  $('race-wx-change').addEventListener('change', (e) => { raceWxChange = e.target.checked; });
  if ($('race-wx-seed')) {
    $('race-wx-seed').value = wxSeedLesen();
    $('race-wx-seed').addEventListener('change', (e) => {
      const v = String(e.target.value || '').trim().slice(0, 20);
      try { if (v) localStorage.setItem(WX_SEED_STORE, v); else localStorage.removeItem(WX_SEED_STORE); } catch (err) { /* privat */ }
    });
  }
  $('race-pit-required').addEventListener('change', (e) => {
    racePitRequired = parseInt(e.target.value, 10) || 0;
  });
  $('race-pit-penalty').addEventListener('input', (e) => {
    const v = parseInt(e.target.value, 10);
    if (Number.isFinite(v) && v >= 0) racePitPenaltyS = v;   // whole seconds, as asked
  });
  $('race-fuel-start').addEventListener('input', (e) => {
    const v = parseInt(e.target.value, 10);
    if (Number.isFinite(v) && v >= 1) raceFuelStartL = Math.min(FUEL_TANK_LITERS, v);
  });
  // Zahleneingaben wie "Meine Teile": Minus/Plus-Knoepfe neben dem Feld schalten je einen
  // Schritt (stepUp/stepDown respektiert min/max/step) und loesen dasselbe 'input'-Ereignis
  // aus wie getippte Werte - die Listener oben bleiben die einzige Wahrheit.
  function numSteuer(id) {
    const input = $(id);
    const steuer = input && input.closest('.num-steuer');
    if (!steuer) return;
    const steuern = (schritt) => {
      if (input.disabled) return;
      if (schritt < 0) input.stepDown(); else input.stepUp();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const minus = steuer.querySelector('.num-minus');
    const plus = steuer.querySelector('.num-plus');
    if (minus) minus.onclick = () => steuern(-1);
    if (plus) plus.onclick = () => steuern(1);
  }
  numSteuer('race-limit');
  numSteuer('race-pit-penalty');
  numSteuer('race-fuel-start');
  applyRaceModeUi();

  // ---- Touch controls on the racing screen ----
  // Everything reachable from the pad or the keyboard should also be reachable with a
  // thumb: on a phone clipped to a wheel there is no keyboard and possibly no pad.
  // One toggle for the whole app: the same action on the touch tile, the settings button
  // and RB/R1. There used to be a second, near-identical abort path inlined here, which is
  // how the two could drift apart.
  function toggleRace() {
    // Wartet eine Challenge noch auf Stillstand, bricht die Rennen-Taste sie ab, statt die Ampel
    // ohne Pruefung zu starten.
    if (typeof challengeToggle === 'function' && challengeToggle()) { updateRaceActButtons(); return; }
    // Im Mehrspieler fragen: fuer alle zugleich oder nur fuer mich (97-sessions.js).
    const laeuft = raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing';
    if (!laeuft && typeof mpRennenFrage === 'function' && mpRennenFrage()) { updateRaceActButtons(); return; }
    // v1.8.105: im Internet-Raum ebenso (97c-internet.js, imRennenFrage).
    if (!laeuft && typeof imRennenFrage === 'function' && imRennenFrage()) { updateRaceActButtons(); return; }
    const live = raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing';
    if (live) requestRaceStop(); else raceGridAnzeigen(startRaceCountdown);
    updateRaceActButtons();
  }
  $('race-act-start').onclick = toggleRace;

  $('race-act-pit').onclick = () => { requestPitStop(); updateRaceActButtons(); };
  // Der KNOPF loest direkt aus, ein Tipp reicht.
  //
  // Hier stand vorher dieselbe Halten-Geste wie auf der Taste X, und die Begruendung war der
  // Fehltipper. Die gilt fuer die TASTE - sie liegt neben allem anderen, und ein Streifer
  // kostet 40 km/h fuer jedes Auto im Feld. Sie gilt NICHT fuer einen beschrifteten Knopf,
  // den man mit dem Finger sucht und trifft: dort ist der Griff selbst schon die Absicht,
  // und eine Sekunde Warten mitten im Rennen ist genau die Sekunde, in der man hinsieht
  // statt zu fahren.
  //
  // Das Halten bleibt auf X, samt Ladebalken in diesem Knopf.
  $('race-act-flag').onclick = () => {
    if (flagState === 'green') setFlag('yellow');
    else if (flagState === 'yellow') yellowRestart();
  };

  $('race-light-box').onclick = () => {
    headlightsOn = !headlightsOn;
    const cb = $('dash-head-toggle');
    if (cb) cb.checked = headlightsOn;
    showHudToast(headlightsOn ? 'Licht an' : 'Licht aus');
  };

  // ====================================================================================
  // DREI WETTERLAGEN AUF EINER KACHEL
  // ====================================================================================
  //
  // BESTELLT: "Lass mich mit der Regenumschalttaste im Cockpitview bzw. durch
  // Tippen/Klicken auf das Symbol auch noch zwischen sonnig, Regen und wechselhaft hin und
  // herschalten (default: Sonne)."
  //
  // ---- "WECHSELHAFT" IST KEINE LAGE, SONDERN EIN VERLAUF -------------------------
  //
  // Das stand schon vor dieser Aenderung im Code, bei der Rennvorbereitung: setWeather()
  // mit 'wechsel' zu rufen waere ein Wetter, das es nicht gibt. Der Verlauf lebt in
  // raceWxStart und wird von wxWechselTick() gefahren, der alle 1-6 Minuten umschaltet.
  //
  // Deshalb schaltet diese Kachel den MODUS und nicht nur die Lage - und sie tut es ueber
  // das Bedienelement race-wx-start samt seinem change-Ereignis, wie jede andere
  // Cockpit-Kachel in dieser App. Ein zweiter Zustand daneben waere die naechste Stelle,
  // an der Kachel und Renneinstellung auseinanderlaufen.
  //
  // BEIM WECHSEL IN 'wechsel' WIRD SOFORT GEPLANT. Ohne das stuende wxWechselAt auf dem
  // Wert der letzten Rennvorbereitung - im freien Fahren also auf null, und dann passiert
  // nie etwas: man waehlt "wechselhaft" und bekommt trocken, fuer immer.
  const WX_MODI = ['dry', 'rain', 'wechsel'];

  function wxModusSetzen(modus) {
    const sel = $('race-wx-start');
    if (sel) {
      sel.value = modus;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      raceWxStart = modus;
    }
    if (modus === 'wechsel') {
      // Der Verlauf beginnt trocken - dieselbe Entscheidung wie bei der Rennvorbereitung.
      setWeather('dry');
      wxWechselPlanen(false);
      showHudToast(t('Wechselhaft'));
    } else {
      wxWechselAt = null;
      setWeather(modus);
    }
    // SOFORT und nicht erst im naechsten Fahrtakt: wer auf die Kachel tippt, will die
    // Antwort sehen. Und wenn das Cockpit nicht der aktive Schirm ist, kommt der Fahrtakt
    // fuer diese Anzeige ohnehin nicht.
    if (typeof wxZeichenSetzen === 'function') wxZeichenSetzen();
    return modus;
  }

  function wxModusWeiter() {
    const i = WX_MODI.indexOf(raceWxStart);
    return wxModusSetzen(WX_MODI[(i < 0 ? 0 : i + 1) % WX_MODI.length]);
  }

  $('race-wx-box').onclick = () => wxModusWeiter();

  // Tank und Zustand sind nur WAEHREND eines Boxenstopps Schalter. Ausserhalb bleibt ein
  // Tipp wirkungslos, statt versehentlich etwas zu verstellen.
  // AUF DEN STREIFEN EINGEENGT. Seit v0.5.18 tragen die Zeilen des Boxenschirms dieselben
  // data-pit-Werte, und dieser Zuhoerer haette sich mit an sie gehaengt - dort wuerde ein
  // Tipp ausserhalb eines Stopps die SIMULATION umschalten statt das zu tun, was die Taste
  // X tut. Der Boxenschirm hat seinen eigenen Weg, und beide laufen durch pitScreenSelect().
  for (const el of document.querySelectorAll('.gt3-strip .pit-tile[data-pit="refuel"], .gt3-strip .pit-tile[data-pit="repair"]')) {
    el.addEventListener('click', () => {
      // Zwei Bedeutungen nach Zustand, wie bei der Reifenkachel: im Boxenstopp der Plan,
      // sonst die Simulation. Der vorhandene Zuhoerer wird ERWEITERT und nicht ein zweiter
      // daneben gestellt - sonst feuerten beide auf denselben Tipp.
      if (pitState === 'servicing' && pitPlan) { pitToggle(el.dataset.pit); return; }
      if (el.dataset.pit === 'refuel') toggleFuelSim();
      else if (el.dataset.pit === 'repair') toggleDamageSim();
    });
  }

  // Tank: der Verbrauch IST der Schalter. 0 %/s heisst, der Tank leert sich nicht, und
  // das ist genau "Simulation aus" - ein zweites Ankreuzfeld daneben waere ein zweiter
  // Zustand fuer dieselbe Aussage.
  let fuelDrainLastNonZero = 0;
  function toggleFuelSim() {
    const input = $('setting-fuel-drain');
    if (!input) return;
    const cur = parseFloat(input.value);
    if (cur !== 0) fuelDrainLastNonZero = cur;
    const next = cur === 0 ? (fuelDrainLastNonZero || 3) : 0;
    input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    showHudToast(next === 0 ? 'TANKSIMULATION AUS'
                            : 'TANKSIMULATION ' + next.toFixed(1) + ' %/S');
  }

  function toggleDamageSim() {
    const sw = $('setting-crash-damage');
    if (!sw) return;
    sw.checked = !sw.checked;
    sw.dispatchEvent(new Event('change', { bubbles: true }));
    showHudToast(sw.checked ? 'SCHADENSSIMULATION AN' : 'SCHADENSSIMULATION AUS');
  }

  // ---- DIE ZIEH-SKALA DER BREMSBALANCE IST HIER HERAUS ---------------------------
  //
  // Sie sass in der Kachel .gt3-trim, und die traegt seit v0.6.13 die Reifenwahl und die
  // Tankmenge - "die neuen Anzeigen ersetzen die alten". Ohne ihren Wirt haette
  // bindeBiasSkala() beim Aufbau still mit `return` aufgehoert: eine Funktion, die nichts
  // tut und danach aussieht, als taete sie etwas.
  //
  // Die Bremsbalance bleibt erreichbar. Der Regler setting-brakebias in den Optionen war
  // ohnehin der zweite Weg dorthin und ist jetzt der einzige.

  $('race-tyre-box').onclick = () => {
    // Waehrend eines Boxenstopps bedeutet ein Tipp auf diese Kachel "Reifenwechsel an/aus",
    // sonst "Reifensimulation an/aus". Nie beides gleichzeitig, und der Titel nennt beides.
    if (pitState === 'servicing' && pitPlan) { pitToggle('tyres'); return; }
    // Toggle between off and the last non-zero setting, so a click does not lose the value
    // that was dialled in on the slider.
    const input = $('setting-tyres');
    const cur = physEngine.config.tyreEffect;
    const restore = tyreLastNonZero || 1;
    const next = cur === 0 ? restore : 0;
    if (cur !== 0) tyreLastNonZero = cur;
    input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    showHudToast(next === 0 ? 'Reifensimulation aus' : `Reifensimulation ${Math.round(next * 100)} %`);
  };
  let tyreLastNonZero = 0;

  // Start/Options: jump to the track view and back, so the layout can be checked without
  // hunting for the tab. Remembers where it came from rather than always returning to the
  // cockpit, which would be wrong if it was opened from the garage.
  let trackViewReturnTab = null;
  function toggleTrackView() {
    const active = document.querySelector('.tabpage.active');
    const cur = active ? active.id.replace(/^tab-/, '') : 'control';
    if (cur === 'track' && trackViewReturnTab) {
      const back = trackViewReturnTab;
      trackViewReturnTab = null;
      const btn = document.querySelector(`[data-tab="${back}"]`);
      if (btn) btn.click();
    } else if (cur !== 'track') {
      trackViewReturnTab = cur;
      const btn = document.querySelector('[data-tab="track"]');
      if (btn) btn.click();
    }
  }

  // Touchpad: put the car back to a known-good state. Deliberately does NOT touch lap
  // times or the race state — it is a "get me driving again" button, not a restart.
  function resetCarState() {
    damage = 0;
    // Alle Zusatzspieler (P2..P4) mit, sonst setzt der Knopf nur einen Teil des Felds zurueck.
    for (const z of zusatzPlaetze()) {
      schadenZuruecksetzenVon(z);
      tankFuellenVon(z, 100);
    }
    fuel = 100;
    resetTyres();
    updateDamageFuelUI();
    showHudToast(`Zurückgesetzt, Tank ${fuelLiters(100)} l, Schaden 0 %, Reifen kalt`);
    log('Auto zurückgesetzt: Schaden 0, Tank voll, Reifen kalt.', 'info');
  }

  function updateRaceActButtons() {
    rennPauseMalen();
    const a = $('race-act-start');
    if (a) {
      const live = raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing';
      // Waehrend des Countdowns zeigt der Knopf, dass er laeuft. Vorher stand dort schon
      // "Rennen abbrechen", ohne dass sichtbar war, dass ueberhaupt etwas laeuft - ein Druck
      // in dieser Zeit brach still ab, und das sah aus wie "der Knopf tut nichts".
      a.textContent = raceState === 'countdown'
        ? 'Countdown … abbrechen'
        : (live ? 'Rennen abbrechen' : 'Rennen starten');
      a.classList.toggle('warn', live);
    }
    const p = $('race-act-pit');
    if (p) {
      // ---- DER KNOPF SAGT, WAS ER GERADE TUT -------------------------------------
      //
      // "2x = Abbruch" stand hier und stimmt seit v0.6.57 nicht mehr: ein Druck genuegt.
      // Und im Doppelausdruck-Modus loest er gar nichts aus - das steht dann AUF dem
      // Knopf, statt dass ein Druck nur eine Meldung erzeugt. Ein Knopf, der aussieht wie
      // immer und nichts tut, ist die Bedienung, die man fuer kaputt haelt.
      const nurDoppelt = pitTriggerWirksam() === 'double' && pitState === 'off';
      const strafe = typeof rammStrafeOffen === 'function' ? rammStrafeOffen(playerCar) : 0;
      // BESTELLT (v0.9.21): "Direkt nach dem Rammen wird das auf dem Pit-Button schon
      // eingeblendet in rot." Im Stand zaehlt der Knopf die Strafe herunter.
      const imStrafStand = pitState === 'servicing' && strafe > 0 && pitStrafeBis !== null;
      p.textContent = imStrafStand ? t('STRAFE') + ' \u00b7 ' + Math.max(0, Math.ceil(pitStrafeBis - pitStandElapsed)) + ' s'
                    : nurDoppelt ? 'Box: 2\u00d7 Ausdruck'
                    : pitState === 'off' ? (strafe > 0 ? 'Boxenstopp \u00b7 ' + t('STRAFE') + ' ' + strafe + ' s' : 'Boxenstopp')
                    : pitState === 'limited' ? 'Limiter aktiv \u00b7 Abbruch'
                    : 'Service \u00b7 Abbruch';
      p.classList.toggle('strafe', strafe > 0);
      p.classList.toggle('armed', pitState !== 'off');
      // Abgeblendet und nicht disabled: ein disabled-Knopf gibt keine Rueckmeldung mehr,
      // und wer ihn trotzdem drueckt, soll den Grund erfahren (requestPitStop meldet ihn).
      p.classList.toggle('gedimmt', nurDoppelt);
      p.title = nurDoppelt
        ? 'Die Ausloesung steht auf "doppelter Ausdruck": zweimal ueber den '
          + 'Start-Ausdruck fahren, innerhalb von ' + (PIT_DOUBLE_WINDOW_MS / 1000) + ' s.'
        : '';
    }
  }
  setInterval(updateRaceActButtons, 400);

  $('race-start-btn').onclick = () => raceGridAnzeigen(startRaceCountdown);
  $('race-stop-btn').onclick = requestRaceStop;
  $('race-export-csv').onclick = () => {
    // Semicolon delimiter + comma decimals: opens directly (no import wizard) in a
    // German-locale Excel, which is the overwhelmingly likely consumer here.
    // All cars, not just the player's: the table shows every connected car, and an export
    // that silently held less than the screen would be worse than none.
    const cars = raceAllCars().filter(c => c.laps.length);
    const num = (ms) => (ms / 1000).toFixed(3).replace('.', ',');
    const header = 'Auto;Kennung;Rolle;Runde;Zeit (s)';
    const lines = [];
    cars.forEach(c => c.laps.forEach(l =>
      lines.push(`${c.name};${c.kennung || '-'};${c.role || '-'};${l.lap};${num(l.ms)}`)));
    // Summary block underneath, matching the statistics column for column.
    lines.push('');
    lines.push('Auto;Kennung;Runden;Beste (s);Mittel (s);Schlechteste (s);Streuung (s)');
    cars.forEach(c => { const st = raceStats(c.laps);
      lines.push(`${c.name};${c.kennung || '-'};${st.n};${num(st.best)};`
               + `${num(Math.round(st.mean))};`
               + `${num(st.worst)};${num(Math.round(st.sd))}`); });
    // Race conditions, so an exported file can still be understood a month later.
    lines.push('');
    lines.push('Rennbedingungen;Wert');
    lines.push(`Modus;${RACE_MODES[raceMode].label}`);
    // Die dritte Kategorie MIT: eine Ausfuhr, die "wechselhaft" als "trocken" auffuehrt,
    // behauptet ueber das gefahrene Rennen etwas Falsches.
    lines.push(`Wetter zu Beginn;${raceWxStart === 'rain' ? 'Regen'
      : raceWxStart === 'wechsel' ? 'wechselhaft' : 'trocken'}`);
    lines.push(`Wetterwechsel;${raceWxStart === 'wechsel' ? 'laufend'
      : raceWxChange ? 'ja' : 'nein'}`);
    lines.push(`Tank beim Start (l);${typeof setupStartTankL === 'function' ? setupStartTankL() : raceFuelStartL}`);
    // On/off track goes into the export because it is the one figure that says whether the
    // lap times above describe driving on a track at all.
    lines.push(`Zeit auf der Strecke (s);${num(Math.round(trackTimeOn * 1000))}`);
    lines.push(`Zeit abseits (s);${num(Math.round(trackTimeOff * 1000))}`);
    lines.push(`Anteil abseits (%);${(trackTimeOn + trackTimeOff > 0
      ? (trackTimeOff / (trackTimeOn + trackTimeOff) * 100) : 0).toFixed(1).replace('.', ',')}`);
    lines.push(`Pflichtboxenstopps;${racePitRequired}`);
    lines.push(`Davon gefahren;${racePitDone}`);
    lines.push(`Strafe je verpasstem Stopp (s);${racePitPenaltyS}`);
    lines.push(`Strafe gesamt (s);${num(racePenaltyMs())}`);
    const csv = [header, ...lines].join('\r\n') + '\r\n';
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `rennergebnis-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  function dashboardNotifyHandler(e) {
    handleDashboardBytes(notifyBytes(e.target.value));
  }

  // ---- Zeitleiste der Mustercodes ----
  // Modulweit, weil die Anzeige aus handleDashboardBytes gefuettert wird und der Knopf zum
  // Leeren woanders sitzt.
  const TILE_TL_MAX = 24;
  let tileTimeline = [];      // [{ code, pakete, von, bis, counter }], neueste zuletzt

  function tileTimelineTick(code, counter) {
    const jetzt = rennZeitJetzt();
    const letzte = tileTimeline[tileTimeline.length - 1];
    if (letzte && letzte.code === code) {
      letzte.pakete++;
      letzte.bis = jetzt;
      letzte.counterBis = counter;
    } else {
      tileTimeline.push({ code, pakete: 1, von: jetzt, bis: jetzt,
                          counterVon: counter, counterBis: counter });
      // Nur die letzten paar behalten: eine Fahrt ueber ein Blatt dauert Sekunden, und was
      // vor einer Minute war, hilft bei der Frage nicht.
      if (tileTimeline.length > TILE_TL_MAX) tileTimeline.shift();
    }
    renderTileTimeline();
  }

  let tileTlDirty = false, tileTlVeraltet = false, tileTlSeite = null;
  {
    const knopf = document.querySelector('.tab-btn[data-tab="probe"]');
    if (knopf) knopf.addEventListener('click', () => { if (tileTlVeraltet) renderTileTimeline(); });
  }
  function renderTileTimeline() {
    // Gebuendelt zeichnen: bei 20 Paketen je Sekunde waere ein Neuaufbau je Paket reine
    // Verschwendung, und die Zeitleiste soll das Fahren nicht stoeren.
    if (tileTlDirty) return;
    tileTlDirty = true;
    rennZeitTimeout(() => {
      tileTlDirty = false;
      const host = $('tile-timeline');
      if (!host) return;
      // Latenz (WIP): die Tabelle steht im Reiter "Probe" - unsichtbar nicht neu bauen (vorher ein innerHTML
      // je Teilwechsel, auch beim Fahren im Cockpit). Beim Oeffnen des Reiters wird nachgeholt.
      if (!tileTlSeite) tileTlSeite = host.closest('.tabpage');
      if (tileTlSeite && !tileTlSeite.classList.contains('active')) { tileTlVeraltet = true; return; }
      tileTlVeraltet = false;
      if (!tileTimeline.length) {
        host.innerHTML = '<tr><td colspan="4" class="muted">noch nichts</td></tr>';
        return;
      }
      const td = 'padding:3px 8px';
      const tdr = td + '; text-align:right';
      host.innerHTML = tileTimeline.slice().reverse().map(z => {
        const dauer = Math.max(0, z.bis - z.von);
        // Ein Einzelpaket ist der interessante Fall und wird angeschrieben, statt dass man
        // die Eins in der Spalte suchen muss.
        const einzeln = z.pakete === 1 ? ' <span class="cm-new">einzeln</span>' : '';
        const zaehler = z.counterVon === z.counterBis
          ? String(z.counterVon)
          : z.counterVon + '\u2013' + z.counterBis;
        return '<tr><td style="' + td + '">0x' + z.code.toString(16).padStart(2, '0')
             // Durch t(), aus demselben Grund wie in der Musterprobe: der rohe Name
             // faerbt den ganzen zusammengesetzten Messwert deutsch.
             + ' ' + t(TILE_LABEL[z.code] || '?') + einzeln + '</td>'
             + '<td style="' + tdr + '">' + z.pakete + '</td>'
             + '<td style="' + tdr + '">' + (dauer >= 1000
                 ? (dauer / 1000).toFixed(1) + ' s' : dauer + ' ms') + '</td>'
             + '<td style="' + tdr + '">' + zaehler + '</td></tr>';
      }).join('');
    }, 120);
  }

  if ($('tile-timeline-clear')) {
    $('tile-timeline-clear').addEventListener('click', () => {
      tileTimeline = [];
      renderTileTimeline();
      log('Zeitleiste der Mustercodes geleert.', 'info');
    });
  }


  function handleDashboardBytes(bytes) {
    if (rennPauseAktiv()) {
      dashBattery = akkuGlaetten(dashAkkuFuerAuto(), bytes[10], rennZeitJetzt());
      dashLastTileCounter = bytes[11];
      dashOnMarker = (bytes[15] & 0x08) !== 0;
      dashMarkerPrev = dashOnMarker;
      return;
    }
    recNotify(bytes);
    if (probeOverride && bytes[12] !== 0xff) {
      probeStats.codes++;
      probeStats.lastCode = bytes[12];
    }
    // dashBattery wird weiter gebraucht: die Akkukachel im Cockpit liest ihn. Die Zeile
    // darunter schrieb in #dash-battery, ein Element der entfernten alten Karte.
    dashBattery = akkuGlaetten(dashAkkuFuerAuto(), bytes[10], rennZeitJetzt());

    // Byte 15 was read as "off track". The 2026-08-19 snoop logs disprove that: on a PRINTED
    // sheet it rises in the same packet as the start pattern. On the RAIL (logs 16.-21.08.)
    // it rises at the finish line, ~455 ms after the barcode, and is then held ~1 s by a
    // timer in the car - only the rising edge is a place (v0.9.37).
    const markerVorher = dashMarkerPrev;
    dashOnMarker = (bytes[15] & 0x08) !== 0;
    dashMarkerPrev = dashOnMarker;

    // ---- Runde im Ausdruck-Modus: die steigende Flanke des Musterkontakts ----
    //
    // Byte 12 rastet ein und zeigt das zuletzt gelesene Muster. Bei der zweiten Ueberfahrt
    // desselben Blattes aendert sich dort nichts, und die Erkennung weiter unten verlangt,
    // dass der Kachelzaehler weiterlaeuft - auf einem Blatt neben der Bahn laeuft er nicht.
    // Ohne diese Flanke wuerde also nur die ERSTE Runde gezaehlt.
    //
    // Nur im Ausdruck-Modus: auf der Schiene laeuft der Kachelzaehler, und dort ist er das
    // bessere Signal, weil er jede Kachel zaehlt und nicht nur die bedruckten.
    //
    // Die Sperre ist dieselbe wie unten (TILE_REPEAT_BLOCK_MS) und aus demselben Grund: ein
    // flackernder Kontakt darf keine Doppelrunde ergeben.
    // Die Sperre ist DIESELBE, die der Weg ueber den Kachelzaehler weiter unten benutzt
    // (dashLastActedCode und dashLastActedAt). Zwei Wege mit je eigener Sperre sperren sich
    // nicht gegenseitig - gemessen kam die erste Ueberfahrt doppelt, weil beide zaehlten.
    // Wer zuerst kommt, zaehlt; der andere ist fuer TILE_REPEAT_BLOCK_MS still.
    if (trackMode === 'off' && dashOnMarker && !markerVorher) {
      const code = bytes[12];
      const jetzt = rennZeitJetzt();
      const frei = !(dashLastActedCode === code
                     && jetzt - dashLastActedAt < TILE_REPEAT_BLOCK_MS);
      if (frei && isStartCode(code)) {
        dashLastActedCode = code; dashLastActedAt = jetzt;
        log('Start/Ziel im Ausdruck-Modus: Musterkontakt gesetzt, Code 0x'
            + code.toString(16).padStart(2, '0') + '.', 'info');
        // ---- DIESER AUFRUF IST KEINE ABFRAGE, und ich habe ihn genau deswegen einmal
        //      versehentlich mitgeloescht -------------------------------------------
        //
        // Hier stand `if (playerLapCrossed()) { refreshMinimap(); }`. Beim Entfernen der
        // Minikarte sah die Zeile wie eine Anzeigeaktualisierung aus und ging mit. Sie
        // ist aber der einzige Weg, auf dem im Ausdruck-Modus eine Runde gezaehlt wird:
        // playerLapCrossed() schiebt die Rundenzeit, meldet an den Mehrspieler-Host,
        // loest den Doppler aus und zaehlt die Rennrunde. Der Rueckgabewert war nur die
        // Frage, ob sich die Karte lohnt.
        //
        // Zwei Selbsttests haben es gemeldet ("Ausdruck-Modus zaehlt jede Ueberfahrt" und
        // "Boxengasse: doppelter Ausdruck nimmt die Runde zurueck", beide 0 Runden). Der
        // Aufruf steht deshalb jetzt fuer sich, ohne if - damit die naechste
        // Anzeigenaufraeumung ihn nicht wieder mitnimmt.
        // Die Doppelpruefung steht VOR dem Zaehlen: ist dieser Kontakt der zweite eines
        // Paares (Boxeneinfahrt), wird er gar nicht erst als Runde gezaehlt und nicht
        // angesagt - BESTELLT: "Rundenzeit nicht ansagen bei zweiter Ueberfahrt [...] und
        // die Ueberfahrt, die den Pit Mode triggert, nicht als Runde zaehlen".
        if (!pitDoubleCheck(jetzt)) playerLapCrossed();
      } else if (frei && code === pitMarkerCode) {
        dashLastActedCode = code; dashLastActedAt = jetzt;
        onPitMarkerCrossed();
      }
    }

    // ---- DIE ZIELLINIE AUF DER SCHIENE (v0.9.37) ---------------------------------------
    // BESTELLT: "Bei Start/Ziel gibt es (nicht am Anfang beim Barcode, sondern spaeter) eine
    // Ziellinie. An der sollte Zeit gemessen und angesagt werden, nicht beim Barcode." Die
    // btsnoop-Mitschnitte der Original-App (13.-21.08.) zeigen: das Auto meldet sie selbst -
    // Byte 15 Bit 3 steigt im Mittel 455 ms nach dem Barcode (78-84 % des Startteils, rund
    // 35 cm weiter) und haelt dann ~1 s. Nur die STEIGENDE Flanke ist ein Ort; das Fallen ist
    // ein Zeitgeber. Ghosts und Spieler 2/3 zaehlen schon so (carRaceNotify); hier jetzt
    // auch Spieler 1. Hat das Auto die Ziellinie einmal gemeldet, zaehlt der Barcode nicht
    // mehr; bis dahin bleibt er der Rueckfall (Autos, die das Bit nie melden).
    //
    // v0.9.39 (gegengeprueft an 44 Ziellinien der Mitschnitte): Barcode und Ziellinie sind
    // EINE Durchfahrt desselben Teils; jede Runde hatte genau eine Linie, auch wenn der
    // Barcode einmal als 0x00 misslesen war. Liegt die Ziellinie auf DERSELBEN Kachel wie die letzte
    // Rundengrenze (Kachelzaehler unveraendert), war das keine neue Runde: entweder hat der
    // Barcode-Rueckfall sie gerade gezaehlt, oder das Auto stand beim Rennstart auf dem
    // Startteil vor dem Streifen. Dann wird nur die Uhr an die Linie nachgezogen. Vorher
    // gab es dort eine Runde von unter einer Sekunde bzw. eine doppelte Runde, wenn das
    // Auto zwischen Barcode und Linie stehen blieb.
    if (dashZielAuto !== playerCar) {
      dashZielAuto = playerCar; dashZielGesehen = false; dashZielAt = 0;
      dashLapZaehler = null;
    }
    if (trackMode !== 'off' && dashOnMarker && !markerVorher) {
      const jetzt = rennZeitJetzt(), zaehler = bytes[11];
      if (!dashZielGesehen) {
        dashZielGesehen = true;
        log('Ziellinie: das Auto meldet sie selbst (Byte 15) - ab jetzt wird dort gemessen.', 'info');
      }
      if (jetzt - dashZielAt < TILE_REPEAT_BLOCK_MS) {
        // Flackern derselben Linie.
      } else if (dashLapZaehler !== null && zaehler === dashLapZaehler) {
        dashZielAt = jetzt;
        zielUhrNachziehen(jetzt);
      } else {
        dashZielAt = jetzt;
        if (!pitDoubleCheck(jetzt)) { dashLapZaehler = zaehler; playerLapCrossed(); }
      }
    }

    // Werkstatt-Anzeigen: im Cockpit unsichtbar, also dort nicht bei jeder Meldung beschreiben.
    const imCockpit = !!document.querySelector('#tab-race.active');
    const badge = $('dash-offtrack');
    if (!imCockpit) {
      badge.textContent = dashOnMarker ? 'Über Muster' : 'Kein Muster';
      badge.style.background = dashOnMarker ? 'rgba(70,209,127,.12)' : 'var(--panel-2)';
      badge.style.borderColor = dashOnMarker ? 'var(--good)' : 'var(--border)';
    }

    // Accelerometer bytes (0.01 g steps, confirmed by antsinmypants via 6-face gravity test:
    // +100 = 0x64, -100 = 0x9C, -99 = 0x9D; NOT gyro — the internal firmware gyro is always active
    // whenever the motor runs, scales slightly with speed, flips sign in reverse, and is not exposed
    // in BLE notify packets).
    //
    // Und hier gehoert die Crasherkennung hin: sie braucht genau diese zwei Beschleunigungs-Bytes. Der
    // Aufruf hat GEFEHLT - detectCrash war definiert, die Schwelle war definiert, der
    // Schalter war da, und niemand rief sie auf. Gemeldet als "Schaden ist angeschaltet,
    // aber wenn ich am Auto ruettele passiert nichts". Toter Code, der wie ein Merkmal
    // aussieht, ist schlimmer als ein fehlendes Merkmal.
    detectCrash(bytes);
    const g1 = s8signed(bytes[1]), g3 = s8signed(bytes[3]);
    gyroRaw.x += (g3 - gyroRaw.x) * 0.35;
    gyroRaw.y += (g1 - gyroRaw.y) * 0.35;
    // Auto-range so the dot stays readable whatever the real amplitude turns out to be.
    gyroRaw.span = Math.max(8, gyroRaw.span * 0.995,
                            Math.abs(gyroRaw.x) * 1.2, Math.abs(gyroRaw.y) * 1.2);

    // On the track or beside it, counted separately. Byte 12 is 0x00 whenever the sensor
    // sees no track code at all, which is what "off the track" means to this car - and until
    // now that only ever stopped the ghosts. Nothing recorded it for the driver, so a lap
    // driven half across the carpet looked exactly like a clean one in the lap list.
    trackTimeTick((bytes[12] & 0xff) !== TILE_OFFTRACK);
    if ((raceState === 'racing' || raceState === 'finishing') && !raceFormationLap && !raceAwaitingMove && !rennPauseAktiv()) {
      const nowB = rennZeitJetzt();
      if (bahnStatP1.timeLast !== null) {
        const dtB = Math.min(0.5, Math.max(0, (nowB - bahnStatP1.timeLast) / 1000));
        if ((bytes[12] & 0xff) !== TILE_OFFTRACK) bahnStatP1.timeOn += dtB;
        else { bahnStatP1.timeOff += dtB; bahnStatP1.offLapSec = (bahnStatP1.offLapSec || 0) + dtB; }
      }
      bahnStatP1.timeLast = nowB;
    } else if (bahnStatP1.timeLast !== null) {
      bahnStatP1.timeLast = null;
    }
    // Dasselbe Byte, zweite Folge: Rumble und Drosselung jenseits der Bahn. Der Zustand
    // liegt in 50-drive.js, weil dort der Fahrtakt sitzt - siehe offtrackMelden().
    offtrackMelden((bytes[12] & 0xff) === TILE_OFFTRACK);
    // Automatische Sektoren: wo das Auto neben der Bahn war, falls die Runde sich verzaehlt.
    if (bytes[12] === TILE_OFFTRACK && autoSekSp.verdacht < 0 && autoSekSp.z !== null) autoSekSp.verdacht = autoSekSp.i;
    realSpeedTick(bytes[11], bytes[12] & 0xff);

    const counter = bytes[11];
    const type = bytes[12];

    // ---- Zeitleiste der Codes ----
    //
    // "Nur 0x00 und ab und zu 0x03" ist keine Beobachtung, mit der man arbeiten kann: es
    // fehlt, WANN. Ein echter Lesevorgang ist ein Buendel gleicher Codes waehrend der
    // Ueberfahrt - bei 45 bis 60 ms Taktrate sind das mehrere Pakete. Ein Stoerwert ist ein
    // einzelnes Paket zwischen Nullen. In einer Anzeige, die nur den letzten Wert zeigt,
    // sieht beides gleich aus, und genau daran ist die Diagnose bisher gescheitert.
    //
    // Zusammengefasst wird nach Code, nicht je Paket: zweihundert Zeilen mit 0x00 sind keine
    // Information, "0x00, 214 Pakete, 11,3 s" ist eine.

    // ---- Der Rohcode, VOR allen Wachen ----
    //
    // Hier stand diese Anzeige vorher NICHT: sie sass hinter vier Ruecksprungen, und einer
    // davon verlangt, dass der Kachelzaehler des Autos weiterlaeuft
    // (counter === dashLastTileCounter -> return). Ueber ein Blatt auf dem Fussboden tut er
    // das offenbar nicht, und dann wurde nie etwas angezeigt - gemeldet als "beim Scanner
    // kommt gar nichts mehr". Ihr eigener Kommentar sagte "den Rohcode zeigen, damit ein
    // unbekanntes Muster durch einmaliges Ueberfahren erkannt wird", und roh war daran
    // nichts.
    //
    // Die Wachen bleiben, wo sie sind: sie sollen Phantomrunden verhindern, und dafuer sind
    // sie richtig. Eine DIAGNOSEANZEIGE darf nur nicht von der Logik gefiltert werden,
    // deren Fehler sie sichtbar machen soll.
    //
    // Mitangezeigt wird der Kachelzaehler, denn genau er war die stille Bedingung: bewegt
    // er sich nicht, sieht man das jetzt.
    // HIER STAND EINE SELBSTAUSLOESUNG, und sie ist absichtlich weg.
    //
    // Vorher galt: 0x00 heisst abseits der Bahn, und abseits der Bahn IST die Boxengasse -
    // also loeste jedes Verlassen der Bahn den Pit-Modus aus. Das heisst aber auch, dass
    // jeder Abflug eine Boxeneinfahrt ist, und das war es nicht wert.
    //
    // Jetzt fordert man den Stopp von Hand an (requestPitStop, Taste oder Options/Start),
    // und die Bahnkante entscheidet nur noch, ob er ANFAENGT - siehe pitLaneTick. Damit hat
    // der Modus eine Aufgabenteilung: der Knopf sagt DASS, die Kante sagt WO.
    lastTileCode = type;
    tileTimelineTick(type, counter);
    // v2.0.43: Carrera Hybrid Boxengasse (0x0e Einfahrt, 0x0f Haltebereich) vor dem Kachelzaehler-Ruecksprung
    // verfolgen: im Stand in der Box wiederholt das Auto 0x0f/0x0e ohne Kachelzaehler-Wechsel.
    dashBoxCodePruefen(type, counter);
    const probe = $('tile-probe');
    if (probe) {
      const bewegt = dashLastTileCounter !== null && counter !== dashLastTileCounter;
      probe.textContent = '0x' + type.toString(16).padStart(2, '0')
        // Durch t() wie der Rest der Zeile. Er war die eine Stelle darin, die roh
        // deutsch blieb, und dadurch faerbte der ganze zusammengesetzte Messwert
        // im englischen Modus deutsch - der Sprachtest hat ihn gemeldet.
        + ' (' + t(TILE_LABEL[type] || 'unbekannt') + ')'
        + '  ' + t('Kachelz\u00e4hler') + ' ' + counter
        + ' ' + (bewegt ? t('bewegt') : t('steht'));
    }

    // ---- Two guards against misread patterns ----
    // 1) CONFIRMATION. A code has to arrive twice in a row before it is believed. The cost
    //    of this is one packet of latency and nothing else: the logs show a tile stays under
    //    the sensor for 0.4 to 2.7 s, which at the ~45-60 ms notify rate is 8 to 60 packets,
    //    so a genuine reading is never a single packet. A one-off wrong byte now cannot
    //    count a lap or drag the car into the pit lane.
    // 2) NO IMMEDIATE REPEAT. After a start/finish or pit marker has been acted on, the same
    //    code is ignored for a second. The counter alone was the only protection before, and
    //    a stuttering counter therefore produced double laps.
    if (type !== dashPendingCode) { dashPendingCode = type; dashPendingSeen = 1; return; }
    if (++dashPendingSeen < 2) return;

    if (dashLastTileCounter === null) { dashLastTileCounter = counter; return; }
    if (counter === dashLastTileCounter) return;
    dashLastTileCounter = counter;
    dashMinimapIndex = dashMinimapIndex === null ? 0 : dashMinimapIndex + 1;
    if (currentTrackTiles.length > 0) dashMinimapIndex = dashMinimapIndex % currentTrackTiles.length;
    // Die Dauer der gerade verlassenen Kachel mitfuehren, geglaettet - dieselbe Rechnung wie
    // ghostNoteTileTime() fuer die Ghosts. Daraus schaetzt dashTilePhase() die Position
    // INNERHALB der Kachel, und die braucht der Windschatten: ein Abstand in ganzen Kacheln
    // ist bei 43 cm Kachellaenge zu grob, um "dicht dahinter" von "eine Laenge dahinter" zu
    // unterscheiden.
    const jetztT = rennZeitJetzt();
    if (dashTileAt) {
      const ms = jetztT - dashTileAt;
      if (ms > 60 && ms < 20000) dashTileMs = dashTileMs ? dashTileMs * 0.7 + ms * 0.3 : ms;
    }
    dashTileAt = jetztT;
    // Automatische Sektoren (v1.3.81): ein Vergleich je Kachelwechsel, siehe autoSekSync().
    if (autoSekSp.z !== null && ((counter - autoSekSp.z) & 0xff) >= autoSekSp.naechste) {
      autoSekGrenze(autoSekSp, counter, jetztT);
      renderSectors();
    }
    // v2.0.55 / v2.1.39: Doppel-Lesung der Carrera Hybrid Boxengasse (0x0E <-> 0x0F = EINE Kachel, beide Richtungen)
    // fuer Telemetrie, Drivatare, Challenges & Streckenzeiten zusammenfassen, sonst verfaelscht die
    // zweite Halbkachel die Teilezahl auf kurzen Strecken (< 90 % Quote -> keine Drivatar-Spur!).
    const boxZweiteHaelfte = typeof isCarreraBoxCode === 'function'
      && isCarreraBoxCode(type) && isCarreraBoxCode(dashLetzteKachelCode) && type !== dashLetzteKachelCode;
    dashLetzteKachelCode = type;
    if (!boxZweiteHaelfte) {
      // Telemetrie (70b-telemetrie.js): jeder bestaetigte Teilwechsel mit Zeit.
      if (typeof teleKachel === 'function') teleKachel(type, jetztT);
      // Challenges: jedes bestaetigte Teil fuer die Rundenpruefung (72-challenges.js).
      if (typeof challengeTeilGelesen === 'function') challengeTeilGelesen(type);
      // Online-Streckenzeiten (72c-strecken-online.js): nur ein Eintrag in ein Feld, geprueft wird nach dem Rennen.
      if (typeof skTeilGelesen === 'function') skTeilGelesen(type);
      if (raceWarBahnModus && (raceState === 'racing' || raceState === 'finishing') && !raceFormationLap && !raceAwaitingMove
          && !isStartCode(type) && type !== TILE_OFFTRACK && type !== 0xff) {
        bahnStatP1.gelesen.push(type);
      }
    }

    // Guard 2 applies only to the two codes that trigger something irreversible; the
    // ordinary straight and curve codes may repeat as often as the track says.
    const nowCode = rennZeitJetzt();
    const repeatBlocked = (isStartCode(type) || type === pitMarkerCode)
      && dashLastActedCode === type
      && nowCode - dashLastActedAt < TILE_REPEAT_BLOCK_MS;
    if (repeatBlocked) {
      log(`Mustercode 0x${type.toString(16)} innerhalb von ${TILE_REPEAT_BLOCK_MS} ms wiederholt, ignoriert.`, 'info');
      return;
    }
    if (isStartCode(type) || type === pitMarkerCode) {
      dashLastActedCode = type; dashLastActedAt = nowCode;
    }

    if (type === pitMarkerCode) onPitMarkerCrossed();

    if (isStartCode(type)) {
      // Die Doppelpruefung auch hier, und genau wie auf dem Ausdruck-Weg VOR dem Zaehlen:
      // bewegt sich der Kachelzaehler zwischen den beiden Kontakten eines Paares, laeuft
      // der zweite ueber DIESEN Weg.
      // Auf der Schiene zaehlt die Ziellinie, sobald das Auto sie meldet (siehe oben).
      if (trackMode !== 'off' && dashZielGesehen) return;
      if (pitDoubleCheck(nowCode)) return;
      dashStartLapAt = nowCode;
      dashLapZaehler = counter;
      const gezaehlt = playerLapCrossed();
      if (gezaehlt) return;
    }
  }

  // Was beim Ueberfahren von Start/Ziel fuer den FAHRER passiert. Herausgezogen, damit die
  // Testtaste Q genau hier hineingeht statt einen zweiten Weg zu nehmen - ein zweiter Weg
  // prueft den ersten nicht. Rueckgabewert: true, wenn der Aufrufer abbrechen soll (die
  // Einfuehrungsrunde endete, das war keine gezaehlte Runde).
  // Eine gerade gezaehlte Runde zuruecknehmen.
  //
  // Gebraucht wird das nur von der Boxengassen-Variante 'double': dort steht erst beim
  // ZWEITEN Kontakt fest, dass der erste eine Boxeneinfahrt war und keine Runde. Die
  // Alternative waere, die Runde drei Sekunden zurueckzuhalten - dann waere aber die
  // Rundenzeit falsch, denn die Rundengrenze ist der Moment der Ueberfahrt und nicht der
  // Moment der Entscheidung. Eine zurueckgenommene Runde ist sichtbar; eine um drei
  // Sekunden verschobene Grenze ist ein stiller Messfehler in JEDER Runde.
  //
  // Die Zeit muss mit zurueck: ohne das faengt die naechste Runde mitten in der
  // zurueckgenommenen an, und dann sind beide falsch.
  function retractLap(warum) {
    // Im freien Fahren gibt es keine Rennrunden, aber sehr wohl die Anzeige-Runden
    // (dashLapTimes). Vorher brach die Ruecknahme dort ab, und die Runde blieb stehen.
    if (!raceLapTimes.length && !dashLapTimes.length) return false;
    const weg = raceLapTimes.length ? raceLapTimes.pop() : null;
    // Die automatischen Sektorzeiten dieser Runde gehen mit (sonst verrutscht die Zuordnung
    // Runde k <-> sectorHistory[k] in der Zeitentabelle).
    if (autoSekSp.gepusht && sectorHistory.length) { sectorHistory.pop(); autoSekSp.gepusht = false; }
    if (weg && raceLapStart !== null) raceLapStart -= weg.ms;
    if (dashLapTimes.length) {
      const d = dashLapTimes.pop();
      if (dashLapStart !== null) dashLapStart -= d;
      // ---- DIE RUECKNAHME GEHT AUCH AN DEN HOST ---------------------------------
      //
      // Ohne diese Zeile zeigte die Rangliste eine zurueckgenommene Runde weiter, bis das
      // naechste Lebenszeichen sie ueberschrieb - bis zu fuenf Sekunden lang stand dort
      // eine Runde, die die App selbst schon verworfen hatte.
      //
      // Defensiv gerufen, weil mpRundeGefahren in 97-sessions.js steht, einer SPAETEREN
      // Datei - dieselbe Vorsicht wie an der Stelle, die eine gefahrene Runde meldet.
      if (typeof mpRundeGefahren === 'function') mpRundeGefahren();
    }
    if (typeof imRundeGefahren === 'function') imRundeGefahren();
    if (weg) rennstandAbbrechen(); // Ein zurueckgenommener Rundenschluss ist kein Zwischenstand.
    if (weg) $('race-status').textContent = t('Rennen läuft, Runde') + ' ' + raceLapTimes.length;
    log('Runde zurueckgenommen' + (weg ? ' (' + formatLapTime(weg.ms) + ')' : '') + ': '
        + warum, 'info');
    showHudToast(t('KEINE RUNDE, BOXENEINFAHRT'));
    return true;
  }

  // ---- Sektoren [experimentell] ----
  //
  // X Ueberfahrten ueber Start/Ziel sind EINE Runde; die Zeiten dazwischen sind
  // Teilstreckenzeiten. Das geht nur ohne Bahn, und nicht weil es riskant waere, sondern
  // weil es mit Bahn bedeutungslos ist: auf der CH-Schiene gibt es genau ein Start/Ziel,
  // also ist jede Ueberfahrt eine Runde. Im Ausdruck-Modus legt man die Muster selbst hin,
  // und drei Ausdrucke ueber eine Runde verteilt sind drei Sektoren.
  //
  // WICHTIG am Entwurf: eine Sektorzeit ist NICHT die Rundenzeit geteilt durch X, sondern
  // die gemessene Zeit zwischen zwei Kontakten. Genau darin liegt der Wert - die Sektoren
  // einer Runde sind ungleich lang, und ihre Streuung sagt, WO Zeit verlorengeht. Eine
  // gerechnete Drittelung waere eine Zahl ohne Information.
  //
  // Und die Rundenzeit ist die SUMME der gemessenen Sektoren, nicht eine zweite Messung.
  // Zwei Uhren fuer dieselbe Strecke laufen auseinander.
  let sectorCount = 1;          // 1 = aus, jede Ueberfahrt ist eine Runde
  let sectorIndex = 0;          // wieviele Kontakte diese Runde schon hatte
  let sectorStart = null;       // Beginn des laufenden Sektors
  let sectorTimes = [];         // die Sektoren der laufenden Runde, in ms
  let sectorHistory = [];       // je vollendete Runde ein Array von Sektorzeiten

  function sectorReset() {
    sectorIndex = 0;
    sectorStart = null;
    sectorTimes = [];
  }

  // BESTELLT: "im editor weitere start/ziel geraden einbauen, die dann als sektor gelten".
  // Die Zahl der Start/Ziel-Kacheln der Editor-Strecke bestimmt die Sektorzahl: die erste
  // ist die Rundenlinie, die weiteren sind Sektorgrenzen (Zwischenzeit).
  //
  // Hat die Strecke MEHRERE Start/Ziel-Kacheln, gilt das Layout (Bahn-Modus, Editor).
  // Sonst bleibt der manuelle Regler (sector-count) massgeblich - er deckt den
  // Ausdruck-Modus ab, wo die Muster auf der Schiene liegen, und eine einzelne
  // Start/Ziel-Kachel (jede Ueberfahrt eine Runde).
  function sektorZiel() {
    let n = 1;
    if (typeof trackSektorAnzahl === 'function' && currentTrackTiles && currentTrackTiles.length) {
      try { n = trackSektorAnzahl(currentTrackTiles); } catch (e) { n = 1; }
    }
    if (n > 1) return n;
    // v1.3.81: DER REGLER GILT NUR IM AUSDRUCK-MODUS. Auf der Schiene hiess sectorCount > 1
    // "jede dritte Ueberfahrt ist eine Runde" - bei genau einem Start/Ziel also drei Runden
    // fuer eine (der Regler warnte selbst: "Sektoren brauchen den Ausdruck-Modus"). Dort
    // gelten jetzt die Start/Ziel-Kacheln oben und sonst die automatischen Sektoren
    // (autoSektorPlanAktuell), und es gibt keine zwei Regler fuer dieselbe Sache.
    if (typeof trackMode === 'string' && trackMode === 'on') return 1;
    return sectorCount > 1 ? sectorCount : 1;
  }

  // ---- AUTOMATISCHE SEKTOREN (v1.3.81, WIP) -------------------------------------------
  //
  // Die Geometrie (Anzahl, Grenzen als Fugen) steht in 60-track.js bei autoSektorGrenzen().
  // Hier die Messung. Sie ist von der Rundenmessung GETRENNT, und das ist Absicht: die
  // Rundenzeit bleibt die gemessene Start/Ziel-Zeit und ist NICHT die Summe der Sektoren -
  // eine ungueltige Sektorzeit (Abflug, verpasste Kacheln) darf die Runde nicht verfaelschen.
  // (Bei den Kontakt-Sektoren ist es auch schon so: rundeMs = now - raceLapStart; die Summe
  // steht nur in der Anzeige.)
  //
  // WIE GEMESSEN WIRD: an der Rundenlinie merkt sich das Auto seinen Kachelzaehler (Byte 11,
  // zaehlt im Auto, laeuft also auch ueber verlorene Meldungen richtig weiter). Bei jedem
  // Kachelwechsel ist k = (Zaehler - Zaehler an der Linie) & 0xff die Zahl der Kacheln seit
  // der Linie; erreicht k die naechste Grenze, endet der Sektor. Im Takt kostet das genau
  // einen Vergleich mit `naechste` - die Grenzen sind einmal je Strecke gerechnet.
  //
  // WIE UNGUELTIG ERKANNT WIRD: an der naechsten Rundenlinie muss k genau die Teilezahl
  // sein. Ist sie es nicht (Abflug - der Zaehler rast dann, siehe TILE_OFFTRACK -, oder
  // verpasste Kacheln), sind die Grenzen ab der Stelle des Fehlers verschoben: alle Sektoren
  // ab dem ersten, in dem das Auto 0x00 (neben der Bahn) gemeldet hat, werden null (in der
  // Anzeige "–"); ohne solche Meldung ist der Ort unbekannt und die ganze Runde ohne
  // Sektorzeiten. Die Runde selbst zaehlt wie bisher, und an der Linie wird neu angesetzt.
  // Wie Kontakt-Sektoren: still, ohne Ansage.
  // Der Plan der GELADENEN Strecke (currentTrackTiles), zwischengespeichert. Die Kennung
  // liest Typ, Sektoranfang (sg) und Modus (sm) jedes Teils - die Sektoren stehen in den
  // Teilen (60-track.js, trackSektorModus). Gerufen an der Rundenlinie und beim Zeichnen,
  // nie je Meldung.
  let autoSekCache = { tiles: null, sig: NaN, tm: null, plan: null };
  function autoSektorPlanAktuell() {
    const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
    let sig = tiles.length;
    for (let i = 0; i < tiles.length; i++) sig = (sig * 31 + (tiles[i].type | 0) * 2 + (tiles[i].sg ? 1 : 0)) | 0;
    const m = trackSektorModus(tiles);
    sig = (sig * 31 + (m === 'auto' ? 1 : m === 'aus' ? 2 : 3)) | 0;
    const c = autoSekCache;
    if (c.tiles === tiles && c.sig === sig && c.tm === trackMode) return c.plan;
    let plan = null;
    if (m !== 'aus' && trackMode === 'on' && tiles.length >= 4 && trackSektorAnzahl(tiles) <= 1) {
      let zu = false;
      try { zu = trackSchluss(trackCenterline(tiles)).closed; } catch (e) { zu = false; }
      if (zu) plan = autoSektorPlanFuer(tiles, true);
    }
    autoSekCache = { tiles, sig, tm: trackMode, plan };
    return plan;
  }
  // Die Zahl der Sektoren, die ANGEZEIGT wird: Kontakt-Sektoren (Start/Ziel-Kacheln oder der
  // Regler im Ausdruck-Modus), sonst die automatischen. sektorZiel() bleibt "Kontakte je
  // Runde" (Einfuehrungsrunde, carLapCrossed) - die automatischen aendern daran nichts.
  function sektorAnzeigeZahl() {
    const z = sektorZiel();
    if (z > 1) return z;
    const p = autoSektorPlanAktuell();
    return p ? p.n : 1;
  }
  // Die Sektoren der Strecke wurden im Editor neu festgelegt (60-track.js): die bisherigen
  // Sektorzeiten gehoeren zu anderen Grenzen.
  function sektorenNeuAngesetzt() {
    sectorHistory = [];
    autoSekSync(autoSekSp, null, 0);
    renderSectors();
  }
  function autoSektorenAktiv() { return sektorZiel() <= 1 && !!autoSektorPlanAktuell(); }
  // Sektorzeit als Text. Automatische Sektoren mit EINER Nachkommastelle weniger als die
  // Rundenzeit: die Kachelmeldung kommt nur auf etwa 50 bis 120 ms genau.
  function sekZeitText(ms, auto) {
    if (ms === null || ms === undefined) return '&ndash;';
    return auto ? (ms / 1000).toFixed(1) + 's' : formatLapTime(ms);
  }

  // Der Messzustand je Auto. naechste = 999 heisst "keine Grenze mehr" (k ist hoechstens 255).
  function autoSekNeu() {
    return { z: null, start: 0, i: 0, naechste: 999, zeiten: null, verdacht: -1, plan: null, gepusht: false };
  }
  const autoSekSp = autoSekNeu();   // Spieler 1; alle anderen Autos in car.race.as
  // An der Rundenlinie (oder beim ersten Kontakt): ab hier zaehlen.
  function autoSekSync(a, zaehler, now) {
    const p = autoSektorPlanAktuell();
    a.plan = p; a.i = 0; a.verdacht = -1; a.start = now;
    if (!p || zaehler === null || zaehler === undefined) {
      a.z = null; a.naechste = 999; a.zeiten = null;
      return;
    }
    a.z = zaehler & 0xff;
    a.naechste = p.grenzen[0];
    a.zeiten = new Array(p.n).fill(null);   // einmal je Runde, nicht je Meldung
  }
  // Nur gerufen, wenn ((zaehler - a.z) & 0xff) >= a.naechste. Wurden mit einem Wechsel zwei
  // Grenzen zugleich erreicht, hat der zweite Sektor keine messbare Dauer: null.
  function autoSekGrenze(a, zaehler, now) {
    const g = a.plan.grenzen, k = (zaehler - a.z) & 0xff;
    let erste = true;
    const vor = a.i;
    while (a.i < g.length && k >= g[a.i]) {
      a.zeiten[a.i] = erste ? now - a.start : null;
      erste = false;
      a.i++;
    }
    a.start = now;
    a.naechste = a.i < g.length ? g[a.i] : 999;
    // v1.6.27 (Issue #12): Spieler 1 - der eben beendete Sektor pulsiert auf der Karte, eine Bestzeit wird angesagt.
    if (a === autoSekSp && a.i > vor) sektorEnde(vor + 1, a.zeiten[vor]);
  }
  // ---- SEKTOR-ENDE: Karte und Ansage (v1.6.27, Issue #12, WIP) ----
  // BESTELLT: "Sektoren automatisch fuer Rennen und Ansagen, echt und virtuell; bei einer Sektor-Ansage wird der Saum
  // dicker und pulsiert." Jeder beendete Sektor laesst seinen Saum kurz pulsieren (1,6 s, in jeder offenen Karte);
  // angesagt wird nur eine persoenliche Sektor-Bestzeit (sonst jede Runde mehrere Saetze), Schalter "Sektor-Bestzeiten
  // ansagen" unter Optionen > Ansagen. Gilt fuer alles, was die Kachelmeldungen schickt - echte Autos wie die virtuelle Fahrt.
  function sektorKartePuls(nr) {
    document.querySelectorAll('[data-sektor-saum="' + nr + '"]').forEach((el) => {
      el.classList.remove('sektor-puls');
      el.getBoundingClientRect();   // die Animation neu beginnen
      el.classList.add('sektor-puls');
      clearTimeout(el._sekPuls);
      el._sekPuls = setTimeout(() => el.classList.remove('sektor-puls'), 1600);
    });
  }
  function sektorBestzeitVorher(i) {
    let b = null;
    for (const r of sectorHistory) { const v = r && r[i]; if (typeof v === 'number' && v > 0 && (b === null || v < b)) b = v; }
    return b;
  }
  function sektorAnsageText(nr, ms) {
    const z = (ms / 1000).toFixed(1), de = lang === 'de';   // gesprochen wird deutsch oder englisch (80m)
    return (de ? 'Sektor ' : 'Sector ') + nr + ': ' + (de ? z.replace('.', ',') + ' Sekunden. Bestzeit!' : z + ' seconds. Best time!');
  }
  function sektorEnde(nr, ms) {
    sektorKartePuls(nr);
    if (typeof ms !== 'number' || !(ms > 0)) return false;
    const b = sektorBestzeitVorher(nr - 1);
    if (b === null || ms >= b) return false;
    return typeof ansagenEinreihen === 'function' ? ansagenEinreihen('sektor', sektorAnsageText(nr, ms)) : false;
  }
  // An der Rundenlinie: die Sektorzeiten der vollendeten Runde, mit null fuer ungueltig.
  // null als Ganzes, wenn fuer diese Runde gar nicht gemessen wurde.
  function autoSekRunde(a, zaehler, now) {
    const p = a.plan;
    if (!p || a.z === null || p !== autoSektorPlanAktuell()) return null;
    const z = a.zeiten;
    if (a.i === p.n - 1) z[a.i] = now - a.start;   // der letzte Sektor endet an der Linie
    const k = (zaehler === null || zaehler === undefined) ? -1 : ((zaehler - a.z) & 0xff);
    if (k !== p.teile) {
      for (let i = a.verdacht >= 0 ? a.verdacht : 0; i < p.n; i++) z[i] = null;
    }
    return z;
  }
  // Spieler 1: an jeder Rundenlinie, die playerLapCrossed() als Runde zaehlt.
  function autoSekSpielerRunde(now) {
    const p = autoSektorPlanAktuell();
    autoSekSp.gepusht = false;
    if (p && sektorZiel() <= 1) {
      const rz = autoSekRunde(autoSekSp, dashLapZaehler, now);
      // v1.6.27: der letzte Sektor endet an der Linie (vor dem Eintrag, damit er gegen die fruehere Bestzeit zaehlt).
      if (rz) sektorEnde(p.n, rz[p.n - 1]);
      sectorHistory.push(rz || new Array(p.n).fill(null));
      autoSekSp.gepusht = true;
    }
    autoSekSync(autoSekSp, dashLapZaehler, now);
    if (p) renderSectors();
  }
  // Jedes andere Auto (Spieler 2/3, NPCs): dieselbe Regel, Zeiten in car.race.sek.hist -
  // dort liest raceAllCars() sie schon fuer die Kontakt-Sektoren.
  function autoSekAutoRunde(r, now, gezaehlt) {
    if (!r.as) r.as = autoSekNeu();
    const p = autoSektorPlanAktuell();
    if (gezaehlt && p && sektorZiel() <= 1) {
      if (!r.sek) r.sek = { start: null, zeiten: [], hist: [], n: 0 };
      r.sek.hist.push(autoSekRunde(r.as, r.lapZaehler, now) || new Array(p.n).fill(null));
    }
    autoSekSync(r.as, r.lapZaehler, now);
  }

  // Gibt true zurueck, wenn dieser Kontakt eine RUNDE vollendet - dann laeuft die normale
  // Rundenlogik. Sonst war es eine Sektorgrenze und die Runde laeuft weiter.
  function sectorCrossed(now) {
    const ziel = sektorZiel();
    if (ziel <= 1) return true;
    // v0.9.39: Im Rennen beginnt der erste Sektor mit dem Start, wie in carLapCrossed() je
    // Auto. Vorher war der erste Kontakt nur der Anfang - mit einer zweiten Start/Ziel-
    // Geraden zaehlte Runde 1 dann erst an der zweiten Ueberfahrt der Rundenlinie.
    if (sectorStart === null && (raceState === 'racing' || raceState === 'finishing')
        && !raceFormationLap && raceLapStart !== null) {
      sectorStart = raceLapStart;
      sectorIndex = 0;
    }
    if (sectorStart === null) {
      // Der erste Kontakt ueberhaupt: er beginnt den ersten Sektor und ist noch keine
      // Sektorgrenze. Ohne diesen Fall waere der erste Sektor die Zeit seit dem Rennstart
      // und damit systematisch zu lang.
      sectorStart = now;
      sectorIndex = 0;
      return false;
    }
    sectorTimes.push(now - sectorStart);
    sectorStart = now;
    sectorIndex += 1;
    if (sectorIndex < ziel) {
      renderSectors();
      // BESTELLT: "zwischenzeit soll nicht angesagt werden". Die Sektorgrenze misst die
      // Zwischenzeit still - kein Toast, kein Ton, keine Stimme. Die Zeiten stehen in der
      // Sektorentabelle (renderSectors) und im Diagramm.
      return false;
    }
    // Runde voll.
    sectorHistory.push(sectorTimes.slice());
    sectorTimes = [];
    sectorIndex = 0;
    renderSectors();
    return true;
  }

  function renderSectors() {
    const host = $('sector-list');
    if (!host) return;
    const ziel = sektorAnzeigeZahl();
    if (ziel <= 1) { host.innerHTML = ''; return; }
    // v1.3.81: automatische Sektoren mit einer Nachkommastelle weniger, ungueltige als "–".
    const auto = sektorZiel() <= 1;
    const fmt = (ms) => sekZeitText(ms, auto);
    const da = (v) => v !== undefined && v !== null;
    const teile = [];
    const laufend = auto ? (autoSekSp.zeiten ? autoSekSp.zeiten.slice(0, autoSekSp.i) : []) : sectorTimes;
    if (laufend.length) {
      teile.push('<div class="sess-row"><b>jetzt</b> '
                 + laufend.map((ms, i) => 'S' + (i + 1) + ' ' + fmt(ms))
                     .join(' &middot; ') + '</div>');
    }
    // Die BESTE je Sektor, ueber alle Runden. Das ist die Zahl, aus der eine
    // Ideal-Rundenzeit entsteht: die Summe der besten Sektoren ist schneller als die beste
    // gefahrene Runde, und die Differenz sagt, wieviel noch drin ist.
    if (sectorHistory.length) {
      const beste = [];
      for (let i = 0; i < ziel; i++) {
        const werte = sectorHistory.map(r => r[i]).filter(da);
        if (werte.length) beste.push(Math.min.apply(null, werte));
        else if (auto) beste.push(null);
      }
      // Ideal nur, wenn jeder Sektor eine Bestzeit hat; Rundensummen nur aus vollstaendigen Runden.
      const vollstaendig = beste.every(da);
      const summe = vollstaendig ? beste.reduce((a, b) => a + b, 0) : null;
      const rundenSummen = sectorHistory.filter(r => r.every(da)).map(r => r.reduce((a, b) => a + b, 0));
      const besteRunde = rundenSummen.length ? Math.min.apply(null, rundenSummen) : null;
      teile.push('<div class="sess-row"><b>beste</b> '
                 + beste.map((ms, i) => 'S' + (i + 1) + ' ' + fmt(ms))
                     .join(' &middot; ')
                 + (summe !== null ? ' &rarr; ideal ' + formatLapTime(summe) : '')
                 + (summe !== null && besteRunde !== null && besteRunde > summe
                    ? ' (' + formatLapTime(besteRunde - summe) + ' schneller als die beste '
                      + 'gefahrene Runde)' : '')
                 + '</div>');
      sectorHistory.slice(-5).reverse().forEach((r, k) => {
        teile.push('<div class="sess-row"><b>R' + (sectorHistory.length - k) + '</b> '
                   + r.map((ms, i) => 'S' + (i + 1) + ' ' + fmt(ms))
                       .join(' &middot; ')
                   + (r.every(da) ? ' = ' + formatLapTime(r.reduce((a, b) => a + b, 0)) : '') + '</div>');
      });
    }
    host.innerHTML = teile.join('');
  }

  // Die Uhr an die Ziellinie nachziehen, ohne eine Runde zu zaehlen (siehe die Ziellinie in
  // handleDashboardBytes): die laufende Runde beginnt an der Linie.
  function zielUhrNachziehen(jetzt) {
    if (dashLapStart !== null) dashLapStart = jetzt;
    if (sectorStart !== null) sectorStart = jetzt;
    if (autoSekSp.z !== null && autoSekSp.i === 0) autoSekSp.start = jetzt;
    if ((raceState === 'racing' || raceState === 'finishing') && raceLapStart !== null
        && !raceAwaitingMove) raceLapStart = jetzt;
  }

  // Die kuerzeste Zeit, in der eine ganze Runde ueberhaupt gefahren werden kann: die Strecke
  // mit 2,5 m/s, rund 50 % ueber dem gemessenen Hoechsttempo der Autos (1,64 m/s) - dieselbe
  // Regel wie chMinRundeMs der Challenges. Ohne bekannte Strecke 1,5 s.
  function rundeMinMs() {
    const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
    if (tiles.length < 3 || typeof trackLaengeM !== 'function') return 1500;
    return Math.max(1500, Math.round(trackLaengeM(tiles) / 2.5 * 1000));
  }
  function raceStartZuruecksetzen(tankProzent) {
    if (typeof distanceReset === 'function') distanceReset();   // Statistik: je Rennen neu
    damage = 0;
    lightDamage.front = false; lightDamage.rear = false;
    zusatzPlaetze().forEach((z) => {
      tankFuellenVon(z, tankProzent);
      schadenZuruecksetzenVon(z);
      // Reifen nur, wo es den Motor schon gibt (Platz 2 immer, weitere wenn belegt): der
      // Zugriff auf z.motor legt sonst einen Motor fuer einen leeren Platz an.
      if (z.nr === 2 || z.car) resetTyres(z.motor);
    });
  }
  function playerLapCrossed() {
    if (rennPauseAktiv()) return;
    const now = rennZeitJetzt();
    // v0.9.43: Wartet die Rennuhr noch auf die erste Bewegung, BEWEIST eine Ueberfahrt die
    // Bewegung - die Uhr startet hier, und diese Ueberfahrt ist der Anfang der ersten Runde.
    if ((raceState === 'racing' || raceState === 'finishing') && raceAwaitingMove && !raceFormationLap) {
      raceAwaitingMove = false;
      raceLapStart = now; raceStartedAt = now;
      raceVorlaufMs = raceGreenAt !== null ? Math.max(0, now - raceGreenAt) : 0;
      bahnStatP1.gelesen = [];
      if (typeof skGelesenLeeren === 'function') skGelesenLeeren();
      if (dashLapStart !== null) dashLapStart = now;
      autoSekSync(autoSekSp, dashLapZaehler, now);
      return false;
    }
    // Nach Wiedereinstieg in ein laufendes MP-Rennen: eine kurze Anlaufueberfahrt (< halbe Strecke oder < rundeMinMs) startet die neue Runde sauber.
    if ((raceState === 'racing' || raceState === 'finishing') && raceRejoinAnlauf && !raceFormationLap) {
      raceRejoinAnlauf = false;
      const nK = currentTrackTiles ? currentTrackTiles.length : 0;
      const gefahren = (raceAnlaufZaehler !== null && dashLastTileCounter !== null && dashLastTileCounter !== undefined)
        ? ((dashLastTileCounter - raceAnlaufZaehler) & 0xff) : null;
      raceAnlaufZaehler = null;
      const kurz = (nK >= 3 && gefahren !== null) ? (gefahren < nK / 2) : (raceLapStart !== null && now - raceLapStart < rundeMinMs());
      if (kurz) {
        if (raceLapStart !== null) raceVorlaufMs += Math.max(0, now - raceLapStart);
        raceLapStart = now;
        bahnStatP1.gelesen = [];
        if (typeof skGelesenLeeren === 'function') skGelesenLeeren();
        if (dashLapStart !== null) dashLapStart = now;
        autoSekSync(autoSekSp, dashLapZaehler, now);
        return false;
      }
    }
    // v0.9.51 GEMELDET: "Wenn ich vor der Startgeraden losfahre (z. B. von Platz 4), wird bei
    // der Geraden und dem Strich gezaehlt und ich kriege eine absurd schnelle Runde (2 s).
    // Meine eigentlichen Bestzeiten werden dann nicht mehr als solche angesagt."
    // Die Aufstellung stellt das Feld VOR die Linie (aufstellZielKachel: Reihe 1 auf der
    // Kachel vor Start/Ziel, jede weitere eine Kachel dahinter). Die erste Ueberfahrt nach dem
    // Losfahren ist dann nur das Ueberqueren der Startlinie, wie bei einem echten Rennen: die
    // Uhr laeuft weiter, Runde 1 geht vom Start bis zum Ende der ersten VOLLEN Runde.
    // Erkannt an der Zeit: schneller als die kuerzeste moegliche Runde (rundeMinMs) kann keine
    // ganze Runde gewesen sein.
    if ((raceState === 'racing' || raceState === 'finishing') && !raceFormationLap
        && raceLapStart !== null && raceLapTimes.length === 0 && now - raceLapStart < rundeMinMs()
        // v1.0.36: mit Kachelzaehler entscheidet die Anlauf-Regel darunter (Runde 1 ab der Linie).
        && raceAnlaufZaehler === null) {
      log('Startlinie ueberquert nach ' + (now - raceLapStart) + ' ms: das war keine Runde, die Uhr laeuft weiter.', 'info');
      autoSekSync(autoSekSp, dashLapZaehler, now);
      return false;
    }
    // v1.0.36 BESTELLT: "Rundenzeiten erst ab Runde 2 zaehlen, damit nicht Runden mit 1 oder 2 s
    // dabei sind." Die Zeitgrenze oben reicht nicht: rundeMinMs ist auf kurzen Strecken 1,5 s,
    // und wer aus Reihe 2 oder 3 nach 2 s die Linie erreicht, bekam eine 2-s-Runde. Jetzt
    // zaehlen die KACHELN seit dem Losfahren (nur auf der Bahn, dort laeuft der Zaehler): weniger
    // als eine halbe Strecke heisst Anlauf, und Runde 1 beginnt an der Linie. Wer hinter der
    // Linie startet, faehrt eine ganze Runde bis zur ersten Ueberfahrt - die zaehlt wie bisher.
    if ((raceState === 'racing' || raceState === 'finishing') && !raceFormationLap
        && raceLapStart !== null && raceLapTimes.length === 0 && raceAnlaufZaehler !== null
        && dashLastTileCounter !== null && dashLastTileCounter !== undefined) {
      const nK = currentTrackTiles ? currentTrackTiles.length : 0;
      const gefahren = (dashLastTileCounter - raceAnlaufZaehler) & 0xff;
      raceAnlaufZaehler = null;
      if (nK >= 3 && gefahren < nK / 2) {
        log('Startlinie nach ' + gefahren + ' Kacheln: Anlauf, Runde 1 beginnt jetzt.', 'info');
        raceLapStart = now;
        raceVorlaufMs = raceGreenAt !== null ? Math.max(0, now - raceGreenAt) : raceVorlaufMs;
        bahnStatP1.gelesen = [];
        if (typeof skGelesenLeeren === 'function') skGelesenLeeren();
        if (dashLapStart !== null) dashLapStart = now;
        autoSekSync(autoSekSp, dashLapZaehler, now);
        return false;
      }
    }
    // Einfuehrungsrunde: JEDER Kontakt zaehlt, wie bei den Ghosts (formationNoetig rechnet
    // die Sektoren ein). Vor dem Sektorfilter, damit beide dieselbe Zaehlweise haben.
    if (raceFormationLap) { autoSekSync(autoSekSp, dashLapZaehler, now); formationUeberfahrt('spieler'); return true; }
    // Sektoren zuerst: war das nur eine Sektorgrenze, ist die Runde nicht vorbei und alles
    // Weitere darf nicht laufen - weder die Rundenzeit noch der Ton noch das Rennende.
    if (!sectorCrossed(now)) return false;
    // Automatische Sektoren (v1.3.81): die Runde ist voll, ihre Sektorzeiten ablegen und an
    // der Linie neu ansetzen. Die Rundenzeit unten bleibt davon unberuehrt.
    autoSekSpielerRunde(now);
    const prevDashLapStart = dashLapStart;
    if (dashLapStart !== null) dashLapTimes.push(now - dashLapStart);
    dashLapStart = now;
    // Mehrspieler: eine Runde ist der Moment, in dem sich die Rangliste wirklich aendert.
    // Defensiv gerufen, weil mpRundeGefahren in 97-sessions.js steht - einer SPAETEREN Datei.
    // Zur Laufzeit ist das unproblematisch, zur Ladezeit waere es die temporale Todeszone,
    // und bei einer function-Deklaration greift die Hochziehung ohnehin.
    if (typeof mpRundeGefahren === 'function') mpRundeGefahren();
    triggerDoppler();

    // Race mode: only count laps while a race is armed. "finishing" means RB/R1 was
    // pressed already — this crossing completes the last lap, then the race ends.
    // (Die Einfuehrungsrunde zaehlt seit v0.9.87 weiter oben, vor dem Sektorfilter.)
    if ((raceState === 'racing' || raceState === 'finishing') && raceLapStart !== null) {
      const wasFinishing = raceState === 'finishing';
      const istVf = typeof vfAktiv === 'function' && vfAktiv();
      const offSecP1 = bahnStatP1.offLapSec || 0;
      bahnStatP1.offLapSec = 0;
      if (!istVf && (raceWarBahnModus || bahnStatP1.gelesen.length > 0)) {
        const flErg = bahnRundeAuswerten(bahnStatP1.gelesen);
        bahnStatP1.gelesen = [];
        if (flErg) {
          bahnStatP1.gepruefteRunden++;
          if (flErg.mehrAls10) {
            bahnStatP1.fehllesRunden++;
            if (raceStrafenAktiv()) {
              raceLapStart = now;
              if (typeof skGelesenLeeren === 'function') skGelesenLeeren();
              playLapChimeUngueltig();
              showHudToast(t('Runde ungültig') + ': ' + flErg.erkannt + '/' + flErg.soll + ' ' + t('Teile gelesen'));
              $('race-status').textContent = t('Runde ungültig (>10% Fehllesungen)');
              if (typeof imRundeGefahren === 'function') imRundeGefahren();
              return false;
            }
          }
        }
      }
      const abStrafeMs = raceStrafenAktiv()
        ? (istVf ? (typeof vfHoleRundeStrafeMs === 'function' ? vfHoleRundeStrafeMs() : 0) : Math.round(offSecP1 * 2000))
        : (istVf && typeof vfHoleRundeStrafeMs === 'function' ? (vfHoleRundeStrafeMs(), 0) : 0);
      if (!istVf && abStrafeMs >= 100) showHudToast('+' + (abStrafeMs / 1000).toFixed(1) + ' s ' + t('Abseits-Strafe'));
      const rundeMs = now - raceLapStart + fruehstartZuschlag(1, raceLapTimes.length) + abStrafeMs;
      // Beste Zeit? VOR dem Einfuegen geprueft, sonst vergleicht die Runde sich mit sich
      // selbst und jede waere die beste.
      // Nur PLAUSIBLE Runden zaehlen als Bestzeit (v0.9.51): eine Runde unter der kuerzest
      // moeglichen Zeit ist ein Zaehlfehler, und als "beste" haette sie jede echte Bestzeit
      // fuer den Rest des Rennens verdeckt.
      const minMs = rundeMinMs();
      const plausibel = raceLapTimes.filter(l => l.ms >= minMs);
      const besteBisher = plausibel.length
        ? Math.min.apply(null, plausibel.map(l => l.ms)) : Infinity;
      raceLapTimes.push({ lap: raceLapTimes.length + 1, ms: rundeMs, strafeMs: abStrafeMs, crossedAt: now });
      // Challenge: Runde gegen die Strecke pruefen. Liefert true, wenn die Runde NICHT zaehlt
      // (Strecke nicht erkannt oder zu schnell) - dann tiefer Ton statt des hellen Rundenklangs.
      const challengeUngueltig = typeof challengeRundeFertig === 'function'
        ? challengeRundeFertig(raceLapTimes.length - 1) : false;
      // Die Ereignisse DIESER Runde festhalten und den Zaehler leeren. Dieselbe Reihenfolge
      // wie raceLapTimes, damit der Index die Rundennummer bleibt.
      raceLapEvents.push({ pit: lapEventAkku.pit, crash: lapEventAkku.crash });
      lapEventAkku = { pit: 0, crash: 0 };
      // Telemetrie: die Spur dieser Runde, gemerkt nur, wenn die Runde selbst zaehlt.
      if (typeof teleRunde === 'function') teleRunde(raceLapStart, now, !challengeUngueltig && rundeMs >= minMs);
      raceLapStart = now;
      // Die erste Runde ist nicht "die beste" - sie ist die einzige, und ein Bestzeit-Ton
      // beim ersten Mal nimmt ihm die Bedeutung fuer alle weiteren.
      const istBest = raceLapTimes.length > 1 && rundeMs >= minMs && rundeMs < besteBisher;
      if (challengeUngueltig) playLapChimeUngueltig();
      else playLapChime(istBest);
      // Die Ansage NEBEN dem Ton und nicht statt ihm: der Ton kommt sofort, die Stimme
      // braucht eine Sekunde. Wer sie abschaltet, hoert weiter, dass eine Runde voll ist.
      if (!challengeUngueltig) speakLap(rundeMs, istBest);
      if (raceMode === 'bestzeit' && !challengeUngueltig && rundeMs >= minMs) {
        bestzeitMeldung(bestzeitRunde(rundeMs, playerCar), rundeMs, 1);
      }
      // Online-Streckenzeiten: die Runde nur merken (Pruefen, Speichern, Senden nach dem Rennen).
      if (typeof skRunde === 'function') skRunde(raceLapTimes.length - 1, rundeMs, challengeUngueltig || rundeMs < minMs);
      rennstandRunde();
      // v0.9.41 GEMELDET: "Das Multiplayer Renn-Ende wird nicht getriggert ... 5-Runden-Rennen."
      // Die Zielrunde schaltete nur auf 'finishing' (raceClockTick), beendet wurde erst bei der
      // NAECHSTEN Ueberfahrt - ein 5-Runden-Rennen ging also ueber 6 Runden. Wer die Zielzahl
      // selbst erreicht, ist im Ziel; die anderen fahren ihre Runde zu Ende (Auslauf/finishing).
      // v1.3.132: mit Fruehstart-Zusatzrunde liegt das eigene Ziel eine Runde weiter; faellt die
      // Flagge durch einen anderen, faehrt dieser Fahrer noch genau eine Runde (einmal).
      const zielPlus = fruehstartZielPlus(1);
      const zielErreicht = !wasFinishing && raceMode === 'laps' && raceLapTimes.length >= raceLimit + zielPlus;
      let strafRunde = false;
      if (wasFinishing && zielPlus && !fruehstart[1].extraGefahren && raceLapTimes.length < raceLimit + zielPlus) {
        fruehstart[1].extraGefahren = true; strafRunde = true;
        showHudToast(t('Frühstart') + ': ' + t('Zusatzrunde'));
      }
      if ((wasFinishing && !strafRunde) || zielErreicht) finishRace();
      // Runde 0, nicht 1: das Feld steht auf der Startgeraden und ueberfaehrt Start/Ziel
      // erst am Ende der ersten Runde. Vor der ersten Ueberfahrt ist also noch keine Runde
      // voll, und raceLapTimes.length ist genau diese Zahl.
      // Ueber t(), weil die Rundenzahl darin steht: ein fester Woerterbuchschluessel
      // koennte diesen Satz nie treffen.
      else $('race-status').textContent =
        t('Rennen läuft, Runde') + ' ' + raceLapTimes.length;
      if (typeof imRundeGefahren === 'function') imRundeGefahren();
    } else if (dashLapTimes.length) {
      // ---- FREIE FAHRT: dieselbe Rueckmeldung wie im Rennen -----------------------
      //
      // BESTELLT: "Ansagen fuer Rundenzeiten auch machen, wenn ich im Cockpit-Modus freie
      // Fahrt mache."
      //
      // DIE ZEIT GAB ES HIER LAENGST: dashLapTimes wird bei JEDER Ueberfahrt gefuellt, ein
      // paar Zeilen weiter oben, auch ohne Rennen. Nur Ton und Stimme hingen am
      // Rennzustand - das Cockpit zeigte die Rundenzeit an und sagte nichts dazu.
      //
      // DER TON KOMMT MIT, nicht nur die Stimme. Im Rennen sind die zwei ein Paar, und der
      // Grund steht dort: der Ton ist sofort da, die Stimme braucht eine Sekunde. Nur die
      // Stimme zu geben hiesse, in der freien Fahrt auf die langsamere der beiden
      // Rueckmeldungen zu warten.
      //
      // BESTZEIT WIRD GEGEN DIE FRUEHEREN gemessen, nicht gegen alle: die gerade gefahrene
      // Runde steht schon in dashLapTimes, und ein Vergleich mit sich selbst macht jede
      // Runde zur besten. Genau dieser Fehler ist im Rennzweig darueber ausdruecklich
      // vermieden, und hier gilt er genauso.
      const rundeMs = dashLapTimes[dashLapTimes.length - 1];
      const minMs = rundeMinMs();
      const frueher = dashLapTimes.slice(0, -1).filter(ms => ms >= minMs);
      const istBest = frueher.length > 0 && rundeMs >= minMs && rundeMs < Math.min.apply(null, frueher);
      playLapChime(istBest);
      speakLap(rundeMs, istBest);
      // v2.0.55: Auch in der freien Fahrt eine Telemetrie-Spur (und damit den eigenen lokalen Drivatar)
      // speichern, sobald eine vollstaendige, plausible Runde gefahren wurde.
      if (prevDashLapStart !== null && typeof teleRunde === 'function') {
        teleRunde(prevDashLapStart, now, rundeMs >= minMs);
      }
      if (typeof skFreieRunde === 'function' && trackMode === 'on'
          && !(typeof vfAktiv === 'function' && vfAktiv())
          && !(typeof challengeLaeuft === 'function' && challengeLaeuft())) {
        skFreieRunde(rundeMs, rundeMs < minMs);
      }
    }
    return false;
  }

  // getMinimapCurrentIndex() stand hier und wurde nach dem Entfernen der Minikarte von
  // niemandem mehr gerufen.

  // Position innerhalb der aktuellen Kachel, 0..1. Wie ghostTilePhase(), mit derselben
  // Laengenkorrektur: eine Haarnadel ist dreimal so lang wie eine Gerade, und ohne die
  // Korrektur stuende die Phase dort nach einem Drittel auf 1.
  // Die Phase des EIGENEN Autos. Sie hat dieselbe Aufgabe wie ghostTilePhase(), aber eine
  // schlechtere Grundlage, und das gehoert hingeschrieben:
  //
  // Ein Ghost fuehrt seit v0.5.18 eine GEMESSENE Dauer je Kacheltyp mit (g.tileMsTyp) - die
  // enthaelt Laenge UND Tempo. Fuer das eigene Auto gibt es nur dashTileMs, ein Mittel ueber
  // alle Kacheln, multipliziert mit dem GEOMETRISCHEN Laengenverhaeltnis. Das ist zu kurz
  // fuer Kurven, weil auch ein Mensch darin abbremst; gemessen an den Ghosts sind es 1,18
  // mal bei einer 60-Grad-Kurve und 1,43 mal bei einer Haarnadel.
  //
  // Die Phase steht deshalb hier laenger am Deckel als bei einem Ghost. Eine Tabelle je Typ
  // waere die Behebung - dafuer muesste dieses Auto seine Kacheldauern je Typ mitfuehren, so
  // wie ein Ghost. Ein eigener Schritt, und keiner, den man nebenbei richtig hinbekommt: das
  // eigene Auto faehrt nicht nach Plan, also streuen seine Zeiten mehr.
  //
  // Gedeckelt wird trotzdem, und aus demselben Grund wie bei ghostTilePhase(): die Phase ist
  // der Index in die Ideallinie, und eine Phase, die die 1 nicht erreicht, reisst dort an
  // jeder Kachelgrenze eine Luecke. Der Grund steht ausfuehrlich bei ghostTilePhase().
  function dashTilePhase() {
    if (!dashTileAt || !dashTileMs) return 0;
    const f = (typeof ghostTileLenFactor === 'function' && dashMinimapIndex !== null)
      ? ghostTileLenFactor(dashMinimapIndex) : 1;
    return Math.max(0, Math.min(1, (rennZeitJetzt() - dashTileAt) / (dashTileMs * f)));
  }

  // Der Ort des eigenen Autos, in derselben Einheit wie ghostOrtGes(): monoton, ueber
  // Runden hinweg. null, solange keine Kachel bekannt ist.
  function spielerOrtGes() {
    if (dashMinimapIndex === null || dashMinimapIndex === undefined) return null;
    const n = currentTrackTiles.length || 1;
    return raceLapTimes.length * n + dashMinimapIndex + dashTilePhase();
  }

  // ---- HIER STAND refreshMinimap() -----------------------------------------------
  //
  // Entfernt mit der Anzeige, die es gezeichnet hat ("Wo steht das Auto" im
  // Streckeneditor), und ZWINGEND mitentfernt: ein Element-Zugriff auf eine id, die es
  // nicht mehr gibt, ist genau, was check_ids() in tools/build.py meldet. Eine Funktion,
  // die nur noch mit einem Rueckfall auf ein fehlendes Element dastuende, waere kein
  // Rest, sondern ein Fehler, der beim naechsten Build anschlaegt.
  //
  // NEBENBEI GELERNT: der Pruefer liest auch Kommentare. Die Aufrufform der Kennung in
  // diesem Text hat ihn ausgeloest - und das ist richtig so, denn ein Pruefer, der
  // Kommentare auslaesst, muesste JavaScript zerlegen koennen.
  //
  // WAS BLEIBT, und der Name verfuehrt zum Gegenteil: dashMinimapIndex ist keine
  // Anzeige. Er ist die Ortung des Fahrerautos und speist den Vorausblick der Ghosts,
  // dashTilePhase() und spielerOrtGes(). Er heisst nur so, weil die Minikarte sein
  // erster Leser war.

  async function ensureDashboardStatusSubscribed() {
    const entry = charByUuid.get(NUS_TX);
    if (!entry || entry._dashSubscribed) return;
    try {
      await entry.char.startNotifications();
      entry.char.addEventListener('characteristicvaluechanged', dashboardNotifyHandler);
      entry._dashSubscribed = true;
    } catch (err) { log('Dashboard-Notify-Fehler: ' + err.message, 'err'); }
  }

  setInterval(() => {
    if ((raceState === 'racing' || raceState === 'finishing') && raceLapStart !== null) {
      $('race-lap-current').textContent = formatLapTime(rennZeitJetzt() - raceLapStart);
    }
  }, 200);

  // ---- Weather and tyres ----
  // The four states the user described, as a 2x2. Wets on a dry track are deliberately
  // WORSE than slicks on a dry track: they overheat and grease over, which is why a second
  // pit stop is needed to get back to the baseline rather than the weather clearing alone.
  // ---- Der Wetterumschwung als FRONT ------------------------------------------------
  //
  // Regen war ein Schalter: gripScale sprang, der Ton sprang, die Tropfen erschienen. Jetzt
  // zieht eine Front ueber uns hinweg, und ihre Lage ist die EINE Zahl, aus der Ton, Griff,
  // Tropfen und das Radarbild kommen:
  //
  //     wxFront  -1 = im Anmarsch     0 = ueber uns     +1 = durch
  //     Staerke  = max(0, 1 - |wxFront|)
  //
  // Eine zweite Groesse fuer das Bild waere ein zweiter Ort, an dem etwas auseinanderlaufen
  // kann - und dann zeigt das Radar Regen, waehrend es trocken faehrt.
  //
  // NACH DEM ABSCHALTEN ZIEHT SIE WEITER, von 0 auf +1, also mit dem Wind davon. Zurueck auf
  // -1 zu laufen saehe aus wie ein zurueckgespultes Band.
  // ZEHN Sekunden, nicht fuenf. Zwei Gruende, und der zweite ist der eigentliche:
  //
  //   Der Umschwung ist gefahren angenehmer, wenn er nicht hetzt.
  //   Und die Regenformen muessen damit nur halb so schnell ziehen. Sie sollen von
  //   ausserhalb des Radars kommen, und ihr Tempo ist WX_AUS / WX_RAMP_S - bei fuenf
  //   Sekunden zogen sie sichtbar schneller als die weissen Wolken.
  const WX_RAMP_S = 10;
  let wxFront = -1;          // wo die Front steht
  let wxFrontTo = -1;        // wohin sie zieht
  let wxTickAt = 0;

  function wxRainLevel() { return Math.max(0, 1 - Math.abs(wxFront)); }
  // v1.5.9 BESTELLT: Regen beim echten Fahren BINAER, "ich will keine Zwischenreifen, das wird zu komplex". Die
  // Front und ihre Rampe (Ton, Tropfen, Regenlicht) bleiben, aber der GRIFF ist nur noch trocken (0) oder nass (1):
  // nass ab der halben Rampe, also rund 5 s nach dem Regenbeginn (die alte Vorgabe "erst nach 5 s soll das
  // Handling reagieren"), und trocken, sobald die Front unter die Haelfte faellt. Statt lvl * lvl gibt es ueberall
  // wxGriff(lvl). WX_NASS_AB ist der einzige Schwellenwert.
  const WX_NASS_AB = 0.5;
  function wxGriff(lvl) { return lvl >= WX_NASS_AB ? 1 : 0; }

  // ---- Das Regenradar ---------------------------------------------------------------
  //
  // ZWEI GETRENNTE SACHEN, und die Trennung ist die Lehre aus dem ersten Anlauf:
  //
  //   wxFront    die Rampe fuer Ton, Griff und Tropfen. Eine Zahl, fuenf Sekunden.
  //   die Formen ziehen mit dem Wind und werden nachgeliefert, solange Regen an ist.
  //
  // Der erste Anlauf hatte die Regenformen in einem BAND, dessen Lage wxFront WAR. Das war
  // eine Zahl fuer alles und als Bild falsch: die Formen standen halb sichtbar im Bild,
  // waehrend die weissen vorbeizogen, und wenn die Rampe fertig war, standen sie still.
  //
  // Entkoppelt sind sie trotzdem nicht: die Regenformen ziehen genau so schnell, dass die
  // erste die Mitte nach fuenf Sekunden erreicht - dieselben fuenf, die die Rampe braucht.
  //
  // WARUM SIE SCHNELLER ZIEHEN ALS DIE WEISSEN: sie sollen von AUSSERHALB des Radars kommen,
  // und mit dem Tempo der weissen Wolken braeuchten sie dafuer vierzehn Sekunden. Auf einem
  // echten Radar ist das ebenso - die Niederschlagsechos ziehen mit der Front, die hohe
  // Wolkendecke steht fast. Die Richtung ist dieselbe.
  //
  // ---- DIE RICHTUNG IST ZUFAELLIG, ABER NICHT WAEHREND DER FAHRT -----------------
  //
  // BESTELLT: "Wind im Regenradar aus zufaelliger Richtung kommen lassen (je Rennstart
  // oder Reload - nicht wechseln waehrend der Simulation)."
  //
  // WX_WIND ist ein Einheitsvektor (cos, sin) eines zufaelligen Winkels - wxRadarDraw()
  // benutzt ihn weiter unten als Drehmatrix, um die Laengs-/Querlage jeder Form (b.l,
  // b.quer) auf Bildkoordinaten zu drehen. Ihn zu aendern heisst also nur, den Winkel neu
  // zu wuerfeln; die Formen selbst wissen nichts von "Wind" und brauchen es auch nicht.
  //
  // GEWUERFELT WIRD AN GENAU ZWEI STELLEN: einmal hier, beim Laden des Skripts (deckt
  // "bei Reload"), und ein zweites Mal in startRaceCountdown() (deckt "je Rennstart").
  // Dazwischen, WAEHREND ein Rennen laeuft, schreibt kein Aufrufer WX_WIND - die Formen
  // ziehen fuer die gesamte Dauer eines Rennens aus derselben Richtung, wie verlangt.
  const WX_WIND = { x: 0.86, y: -0.51 };     // Zugrichtung, normiert - Vorgabe vor dem ersten Wurf
  function wxWindWuerfeln() {
    const winkel = Math.random() * 2 * Math.PI;
    WX_WIND.x = Math.cos(winkel);
    WX_WIND.y = Math.sin(winkel);
  }
  wxWindWuerfeln();
  const WX_AUS = 1.25;                        // ab hier ist eine Form aus dem Bild
  const WX_REGEN_V = WX_AUS / WX_RAMP_S;      // damit die erste nach der Rampe in der Mitte ist
  // 0,18 statt 0,34: die Formen sollen sich UEBERLAPPEN. Mit Luecken dazwischen sieht ein
  // Dauerregen aus wie einzelne Schauer, und gemeldet war genau das - "sonst sind Luecken
  // dazwischen, aber es regnet konstant weiter".
  const WX_ABSTAND = 0.18;

  // Je Form vier radiale Oberwellen. DAS ist die Kontur: r(winkel) = 1 + Summe der Wellen,
  // und jede dreht langsam mit eigener Rate, wodurch der Rand kriecht. Auf dem Canvas ist
  // das dasselbe, was feTurbulence + feDisplacementMap in einem SVG tun.
  //
  // Die Wellenzahlen 2/3/5/7 sind teilerfremd gewaehlt: 2 und 4 zusammen ergeben eine
  // sichtbar zweizaehlige, also kuenstlich wirkende Form.
  //
  // KEINE UNTERSCHEIDUNG MEHR ZWISCHEN REGEN UND WOLKE. Die Regenformen hatten Amplituden
  // bis 0,31, und damit sahen sie nach BLUMEN aus: vier kraeftige Wellen auf einem Kreis
  // ergeben Blaetter, keine Wolke. Die weissen mit bis 0,19 sahen richtig aus, also gilt
  // dieser Satz jetzt fuer beide - gemeldet als "die Regenwolken sehen aus wie Blumen".
  //
  // Und die Drehraten sind grosszuegiger (0,38 statt 0,22): die Form soll sich DAUERHAFT
  // aendern, nicht nur unmerklich kriechen. Vier Wellen mit verschiedenen Raten wiederholen
  // sich praktisch nie.
  function wxWellen() {
    return [2, 3, 5, 7].map((k) => ({
      k,
      a: 0.06 + Math.random() * 0.12,
      p: Math.random() * 6.2832,
      w: (Math.random() * 2 - 1) * 0.38,
    }));
  }

  const wxBlobs = [];
  function wxBlobBauen(n, regen) {
    for (let i = 0; i < n; i++) {
      wxBlobs.push({
        regen,
        wellen: wxWellen(),
        // DOPPELTE GROESSE, wie gewuenscht. Und bei den Regenformen ist sie zugleich das
        // Mittel gegen Luecken: zwei Formen im Abstand 0,18 mit Radius um 0,25 ueberlappen
        // sich sicher.
        basis: (regen ? 0.2 : 0.17) + Math.random() * (regen ? 0.15 : 0.11),
        l: regen ? -WX_AUS - i * WX_ABSTAND : Math.random() * 2 - 1,
        quer: (Math.random() * 2 - 1) * (regen ? 0.7 : 1.0),
        tempo: regen ? WX_REGEN_V : 0.055 + Math.random() * 0.05,
        deck: regen ? 1 : 0.09 + Math.random() * 0.07,
        // Regenformen ziehen nur, wenn sie geschickt wurden. Ohne dieses Flag stehen sie
        // vor dem ersten Klick im Bild - genau der gemeldete Fehler.
        aktiv: !regen,
        weg: 0,           // laeuft aus: ausblenden und dann stilllegen
      });
    }
  }
  wxBlobBauen(14, false);
  // 18 Regenformen statt 11: mit dem dichteren Abstand reicht der Strom damit ueber die
  // ganze Breite, und dazwischen bleibt keine Luecke.
  wxBlobBauen(18, true);

  // Nachschub anschalten: alle Regenformen von aussen losschicken, hintereinander. Solange
  // Regen an ist, wird jede am Ausgang neu hinten angestellt - der Strom hoert nicht auf.
  function wxRegenLosschicken() {
    let k = 0;
    for (const b of wxBlobs) {
      if (!b.regen) continue;
      b.aktiv = true;
      b.weg = 0;
      b.l = -WX_AUS - k * WX_ABSTAND;
      b.quer = (Math.random() * 2 - 1) * 0.7;
      b.wellen = wxWellen();
      k++;
    }
  }

  // Nachschub abschalten. Wer die Mitte noch NICHT erreicht hat, wird ausgeblendet - er
  // gehoert zu einem Regen, der nicht mehr kommt. Wer durch ist, zieht weiter davon: genau
  // das heisst "die Front ist vorbei".
  function wxRegenAbbestellen() {
    for (const b of wxBlobs) {
      if (b.regen && b.aktiv && b.l < -0.05) b.weg = 1;
    }
  }

  // ---- Fortbewegen, GETRENNT vom Zeichnen -------------------------------------------
  //
  // Es stand vorher IN wxRadarDraw, und das war ein Entwurfsfehler: die Zeichenfunktion
  // kehrt bei verstecktem Fenster und bei ungezeichneter Kachel frueh zurueck, und dann
  // standen die Formen still, waehrend die Rampe weiterlief. Ort und Zeit liefen
  // auseinander - beim Zurueckkommen stand die Front woanders als die Zahl sagte.
  //
  // Bewegen ist Zustand, Zeichnen ist Anzeige. Der Takt bewegt immer, gezeichnet wird nur,
  // wenn jemand hinsieht.
  function wxBlobsWeiter(dt) {
    const regenAn = wxFrontTo === 0;
    for (const b of wxBlobs) {
      if (b.regen) {
        if (!b.aktiv) continue;
        b.l += b.tempo * dt;
        if (b.weg) {
          // Ausblenden, dann stilllegen. Sichtbar bleibt eine halbe Sekunde.
          b.weg -= dt / 0.5;
          if (b.weg <= 0) { b.aktiv = false; continue; }
        }
        if (b.l > WX_AUS) {
          // Hinten neu anstellen, solange Regen an ist. Das ist der unendliche Nachschub.
          if (regenAn && !b.weg) {
            b.l = -WX_AUS;
            b.quer = (Math.random() * 2 - 1) * 0.7;
            b.wellen = wxWellen();
          } else {
            b.aktiv = false;
          }
        }
      } else {
        // Weisse Wolken ziehen endlos und werden umgeschlagen. 2,6 ist grosszuegiger als
        // das Bild, damit keine Form sichtbar aus dem Nichts erscheint.
        b.l += b.tempo * dt;
        if (b.l > 1.3) b.l -= 2.6;
      }
    }
  }

  // ---- REGENRADAR AN/AUS (v1.2.39) ------------------------------------------------
  // BESTELLT: "Latenz mit 2 Spielern und mit 1 Spieler und NPCs ist zu hoch. Evtl. kann das vom
  // neuen Strecken+Regenradar kommen, also das bitte rueckgaengig machen sowie mir die Option geben,
  // den Radar auszublenden. Die App muss auf 100-Euro-Handys fluessig laufen." Die Strecke im Radar
  // (v1.2.12) ist wieder entfernt; aus gezeichnet wird gar nichts.
  function wxRadarAn() {
    const s = $('setting-wx-radar');
    return !s || s.checked;
  }
  if ($('setting-wx-radar')) {
    const radarSchalter = () => document.body.classList.toggle('wx-radar-aus', !wxRadarAn());
    $('setting-wx-radar').addEventListener('change', radarSchalter);
    radarSchalter();
  }

  function wxRadarDraw() {
    const cv = $('race-wx-radar');
    // v1.7.78: erst ohne Layout pruefen (Cockpit-Tab aktiv), dann clientWidth - das erzwang sonst auf jeder anderen Seite
    // regelmaessig ein Layout (Challenges: gemessen 61 ms je 8 s).
    const rt = $('tab-race');
    if (!cv || document.hidden || (rt && !rt.classList.contains('active')) || !wxRadarAn() || !cv.clientWidth) return;
    if (typeof vfAktiv === 'function' && vfAktiv()) return;   // v1.6.48: unter der virtuellen Fahrt unsichtbar
    const mitKarte = false;   // v1.2.39: Strecke im Radar entfernt (Latenz), siehe wxRadarAn()
    // Auf die tatsaechliche Anzeigegroesse ziehen: ein Canvas mit falscher Pufferbreite wird
    // von der Grafikkarte skaliert und sieht unscharf aus.
    // v1.2.39: hoechstens 1 Puffer-Pixel je CSS-Pixel - auf einem dpr-2-Handy ein Viertel der Flaeche.
    const dpr = 1;
    const bw = Math.round(cv.clientWidth * dpr), bh = Math.round(cv.clientHeight * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    const g = cv.getContext('2d');
    const W = cv.width, H = cv.height, S = Math.max(W, H);
    g.clearRect(0, 0, W, H);
    // DIE FARBEN AUS DER ANSICHT, nicht aus dem Code. Eine Leinwand kennt kein CSS, also
    // holt sie sich die drei Werte hier ab - einmal je Bild, und das sind bei 80 ms Takt
    // zwoelf Abfragen je Sekunde, gemessen belanglos neben den 0,5 % Gesamtlast.
    const wxCss = getComputedStyle(document.body);
    const wxGrund = (wxCss.getPropertyValue('--wx-grund') || '#0d1219').trim();
    const wxWolke = (wxCss.getPropertyValue('--wx-wolke') || '226, 236, 246').trim();
    const wxRegen = (wxCss.getPropertyValue('--wx-regen') || '104, 166, 186').trim();
    if (!mitKarte) {
      g.fillStyle = wxGrund;
      g.fillRect(0, 0, W, H);
    }

    // Gitter: fein und dunkel, damit die Formen davor stehen.
    g.strokeStyle = 'rgba(255,255,255,0.055)';
    g.lineWidth = 1;
    for (let k = 1; k < 4 && !mitKarte; k++) {
      const x = Math.round(W * k / 4) + 0.5, y = Math.round(H * k / 4) + 0.5;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    const t = rennZeitJetzt() / 1000;
    const mx = W / 2, my = H / 2;

    // GRUNDFAERBUNG, getragen von der Regenstaerke. Sie ist der Teil, der "es regnet HIER"
    // sagt, und sie schliesst die Luecken, die einzelne Formen unvermeidlich lassen: bei
    // Dauerregen ist die ganze Flaeche belegt, nicht ein Muster aus Schauern.
    //
    // Sie ersetzt die Formen nicht, sondern liegt darunter - die Formen geben die Textur und
    // die Bewegung, die Faerbung die Aussage. Nur eines von beiden waere entweder ein
    // gleichmaessiger blauer Kasten oder ein Schauermuster.
    const stk = wxRainLevel();
    if (stk > 0.01) {
      g.fillStyle = 'rgba(' + wxRegen + ',' + ((mitKarte ? 0.2 : 0.3) * stk).toFixed(3) + ')';
      g.fillRect(0, 0, W, H);
    }

    for (const b of wxBlobs) {
      if (b.regen && !b.aktiv) continue;
      const spanne = 0.62;
      const cx = mx + (WX_WIND.x * b.l + -WX_WIND.y * b.quer) * S * spanne;
      const cy = my + (WX_WIND.y * b.l + WX_WIND.x * b.quer) * S * spanne;
      let deck = b.deck;
      if (b.regen && b.weg) deck *= Math.max(0, b.weg);
      // Ueber der Strecke etwas duenner, damit Bahn und Autos durchscheinen.
      if (mitKarte) deck *= b.regen ? 0.85 : 0.6;
      if (deck <= 0.004) continue;

      // ---- zeichnen: drei geschachtelte Zonen, EINFARBIG ----
      // Aus dem Vorbild uebernommen ist die Abstufung, nicht die Farbpalette: ein
      // Niederschlagsecho ist aussen schwach und innen kraeftig. Vier Blautoene waeren eine
      // zweite Vokabel; drei Deckkraftstufen derselben Farbe sagen dasselbe.
      // ZWEI Stufen fuer beide, nicht drei fuer den Regen. Die dritte, engste Fuellung hat
      // die Wellenbaeuche betont und damit den Blumeneindruck verstaerkt.
      const stufen = b.regen
        ? [[1.0, 0.34], [0.68, 0.3]]
        : [[1.0, 0.62], [0.66, 0.5]];
      const N = 44;
      for (const [rf, af] of stufen) {
        g.beginPath();
        for (let i = 0; i <= N; i++) {
          const th = i / N * 6.2832;
          let rr = 1;
          for (const w of b.wellen) rr += w.a * Math.sin(w.k * th + w.p + w.w * t);
          rr = Math.max(0.4, rr) * b.basis * rf * S;
          const x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.closePath();
        const a2 = (deck * af).toFixed(3);
        g.fillStyle = b.regen ? 'rgba(' + wxRegen + ',' + a2 + ')'
                              : 'rgba(' + wxWolke + ',' + a2 + ')';
        g.fill();
      }
    }

    // Das Kreuz und der Punkt: wo WIR sind. Zuletzt gezeichnet, damit es ueber den Formen
    // liegt - es ist der Bezugspunkt fuer alles andere. Mit Karte zeigt das eigene Auto den Ort.
    if (mitKarte) return;
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = Math.max(1, dpr);
    g.beginPath();
    g.moveTo(mx, my - H * 0.18); g.lineTo(mx, my + H * 0.18);
    g.moveTo(mx - W * 0.14, my); g.lineTo(mx + W * 0.14, my);
    g.stroke();
    g.fillStyle = wxRainLevel() > 0.12 ? '#68a6ba' : '#e2ecf6';
    g.beginPath();
    g.arc(mx, my, Math.max(1.6, 2.1 * dpr), 0, 6.2832);
    g.fill();
  }

  // Eigener Zeitgeber und nicht im Fahrtakt: das Wetter zieht auch, wenn niemand faehrt -
  // im Menue, in der Garage, beim Zuschauen. 80 ms sind fuer ziehende Wolken reichlich.
  function wxTick() {
    if (rennPauseAktiv()) return;
    const now = rennZeitJetzt();
    const dt = wxTickAt ? Math.min(0.5, (now - wxTickAt) / 1000) : 0;
    wxTickAt = now;
    if (wxFront !== wxFrontTo) {
      const schritt = dt / WX_RAMP_S;
      const d = wxFrontTo - wxFront;
      wxFront = Math.abs(d) <= schritt ? wxFrontTo : wxFront + Math.sign(d) * schritt;
      applySurface();
    }
    wxBlobsWeiter(dt);
    // Gezeichnet wird jeden dritten Takt (etwa 4 Hz, v0.8.41): das Radar erzwingt beim Zeichnen
    // ein Layout, und in der App bremst das den Faden, auf dem auch die Funkantworten laufen.
    if ((wxZeichenZaehler = (wxZeichenZaehler + 1) % 3) === 0) wxRadarDraw();
  }
  let wxZeichenZaehler = 0;
  setInterval(wxTick, 80);

  // ---- Die vier Zustandsansagen ------------------------------------------------------
  //
  // EIN Zeitgeber fuer alle vier, und er laeuft auch ohne Rennen: ein leerer Tank und ein
  // abgefahrener Reifen sind beim freien Fahren genauso wichtig. Der Takt ist bewusst
  // langsam - gemeldet werden Flanken, und eine Flanke ein halbe Sekunde spaeter zu hoeren
  // faellt niemandem auf, waehrend ein schneller Takt Rechenzeit im Fahrtakt kostet.
  //
  // DIE WERTE WERDEN HIER ZUSAMMENGESUCHT und nicht im Ton gelesen: hier liegen sie, und
  // 80-sound.js soll nicht wissen muessen, dass es Tank, Schaden und Wetter gibt.
  function ansagenZustand() {
    const st = physEngine.state;
    // Der SCHLECHTESTE Reifen. tyreWear4 zaehlt die Abnutzung (1 = hin), gemeldet wird der
    // REST - der Balken im Cockpit zeigt auch den Rest, und zwei Leserichtungen fuer
    // dieselbe Groesse waeren die Gelegenheit fuer einen Vorzeichenfehler.
    let reifen = null;
    if (st.tyreWear4 && st.tyreWear4.length === 4) {
      reifen = 1 - Math.max.apply(null, st.tyreWear4);
    } else if (typeof st.tyreWear === 'number') {
      reifen = 1 - st.tyreWear;
    }
    // Virtuelle Fahrt (aus PR 4 von gnen54): das gefahrene Auto hat keinen Akku. Ein echtes Auto
    // (Ladestation, alter dashBattery-Wert) meldete sonst waehrend und nach der Fahrt "Session
    // abbrechen, Box anfahren!".
    const vfOhneAkku = typeof vfAktiv === 'function' && vfAktiv();
    return { health: Math.max(0, Math.min(100, 100 - damage)) / 100,
             fuel: Math.max(0, Math.min(100, fuel)) / 100,
             tyre: reifen,
             // Es gibt genau zwei Wetter, 'dry' und 'rain'. Ein drittes hier zu erlauben
             // waere ein Zustand, den niemand setzt, und beim naechsten Lesen eine Frage.
             rain: weather === 'rain',
             // Akku als Anteil (0..1); ohne Auto (dashBattery === null) keine Meldung.
             battery: vfOhneAkku || dashBattery === null ? null : batteryPercent(dashBattery) / 100,
             // JEDES Auto mit einem Akku-Wert, nicht nur der Fahrer (BESTELLT "Akku-Ansage
             // < 25 % mit Autonummer"). Das Fahrer-Auto steht auch hier drin, der eine Wert
             // `battery` oben bleibt fuer alte Aufrufer.
             batteries: vfOhneAkku ? [] : (typeof garage !== 'undefined' ? garage : []).filter((c) => c
               && c.battery !== undefined && c.battery !== null)
               .map((c) => ({ car: c,
                              label: typeof garageLabel === 'function' ? garageLabel(c) : '',
                              value: batteryPercent(c.battery) / 100 })) };
  }
  setInterval(() => {
    if (typeof ansagenPruefen !== 'function') return;
    ansagenPruefen(ansagenZustand());
  }, 500);

  // ---- Vier Mischungen statt zweier Reifenarten --------------------------------------
  //
  // Bis v0.5.17 war `tyres` zweiwertig ('slick' | 'wet') und GRIP_MATRIX hatte vier Felder.
  // Daraus werden vier Mischungen, und zwei davon sind BITGLEICH zu vorher:
  //
  //     mittel  ==  der alte slick
  //     regen   ==  der alte wet
  //
  // Damit ist die Vorgabe nicht nur gleichwertig, sondern identisch, und ein Selbsttest
  // rechnet das nach. Die zwei neuen sind gewaehlt - deshalb der Regler darunter.
  //
  // Die Farben nach Pirelli, also nach der Formel 1: rot weich, gelb mittel, weiss hart,
  // blau Regen. Wer Rennsport sieht, liest sie ohne Legende.
  //
  // WARUM NICHT weiss/grau/schwarz/dunkelblau, was auch vorgeschlagen war: .gt3-t4 hat den
  // Grund #04060b, und ein schwarzer Rahmen auf fast schwarzem Feld ist unsichtbar - "hart"
  // waere ausgerechnet die Mischung, die man nicht erkennt. Das ist ein gemessener Grund und
  // keine Vorliebe.
  const TYRE_MIX = {
    // v0.10.5 BESTELLT: "Unterschied zwischen Reifenmischungen staerker machen."
    // v1.1.42 BESTELLT: "Reifenverschleiss bei weichen Reifen staerker machen und bei harten schwaecher" - weich
    // 2,2 -> 2,6, hart 0,5 -> 0,4 (bei Mischungsunterschied 150 %: effektiv 3,4 bzw. 0,1).
    weich:  { griff: 1.20, nass: 0.45, verschleiss: 2.6, aqua: true,
              farbe: '#e5261e', name: 'weich' },
    mittel: { griff: 1.00, nass: 0.45, verschleiss: 1.0, aqua: true,
              farbe: '#f7d117', name: 'mittel' },
    hart:   { griff: 0.85, nass: 0.45, verschleiss: 0.4, aqua: true,
              farbe: '#f2f4f8', name: 'hart' },
    regen:  { griff: 0.88, nass: 0.80, verschleiss: 1.0, aqua: false,
              farbe: '#2f6fd0', name: 'Regen' },
  };
  const MISCHUNG_FOLGE = ['weich', 'mittel', 'hart', 'regen'];

  // Wie stark sich die Mischungen unterscheiden. 0 = alle rechnen wie mittel, 1 = die
  // Tabelle, 2 = doppelt. EINE Interpolation gegen mittel bewegt alle Werte zugleich -
  // deshalb ist "alle gleich" hier eine Zeile und kein Sonderfall.
  // v1.1.42 BESTELLT: "Mach den Reifenmischungsunterschied groesser" - Vorgabe 1,5 (Regler bis 3).
  let tyreMixStaerke = 1.5;

  function mischungStaerke() {
    // OHNE REIFENSIMULATION FAHREN ALLE DEN MITTEL-REIFEN, wie bestellt. Das steht hier und
    // nicht an drei Rechenstellen: eine Bedingung, die dreimal abgefragt wird, wird zweimal
    // richtig und einmal vergessen.
    if (!(physEngine.config.tyreEffect > 0)) return 0;
    return tyreMixStaerke;
  }

  function mischungWert(m, feld) {
    const e = TYRE_MIX[m] || TYRE_MIX.mittel;
    // v1.1.42: Regler bis 3 - harte Reifen kaemen dort auf negativen Verschleiss (1 - 0,5 x 3). Boden 0,1.
    return Math.max(0.1, 1 + (e[feld] - 1) * mischungStaerke());
  }

  function mischungFarbe(m) { return (TYRE_MIX[m] || TYRE_MIX.mittel).farbe; }
  function mischungName(m) { return t((TYRE_MIX[m] || TYRE_MIX.mittel).name); }

  let weather = 'dry';
  let tyres = 'mittel';
  // Auto 2: eigene Mischung, eigene Wahl fuer den naechsten Stopp, eigenes Tankziel.
  let tyres2 = 'mittel';
  let mischungWunsch2 = null;
  let tankZiel2 = 100;
  const TANK_ZIELE_2 = [100, 75, 50, 25];
  const P2_TON_HOEHE = 1.5;

  // ---- Die Mischung als Attribut am Koerper -----------------------------------------
  //
  // CSS zieht daraus die Rahmenfarbe der vier Reifenfelder (body[data-tyre-mix="hart"]
  // .gt3-t4 und die drei Geschwister).
  //
  // EIGENE FUNKTION UND EIN AUFRUF BEIM AUFBAU, und das ist die Behebung eines gemeldeten
  // Fehlers. Die Zuweisung stand nur in applySurface(), und applySurface() laeuft erst bei
  // einem Wetterwechsel, einem Boxenstopp oder an einem Reifenregler. Beim Laden lief sie
  // NIE: das Attribut fehlte am Koerper, alle vier CSS-Regeln hatten keinen Treffer, und der
  // Rahmen zeigte dauerhaft den Rueckfallwert aus .gt3-t4 - Gelb, also "mittel". Gemeldet
  // als "die Umrandung der Reifen im Cockpit entspricht nicht dem Reifentyp", und das war
  // genau richtig beobachtet: sie entsprach nie einem, sie stand nur zufaellig auf dem
  // Anfangswert.
  //
  // Warum nicht einfach applySurface() beim Aufbau rufen: die Funktion greift auch in den
  // Tongraphen (setAmbienceRainLevel) und in die Regensicht, und beides ist zum Ladezeitpunkt
  // noch nicht aufgebaut. Diese eine Zeile hat keine Nebenwirkung.
  function tyreMixAttribut() {
    document.body.dataset.tyreMix = tyres;
  }
  tyreMixAttribut();

  // Griff, Aufschwimmen und Verschleiss EINER Mischung auf EINEN Motor. Fuer Auto 1 genau
  // die Rechnung, die vorher in applySurface() stand.
  function mischungAnwenden(motor, mix, griff) {
    const e = TYRE_MIX[mix] || TYRE_MIX.mittel;
    // Beide Zeilen der Tabelle laufen durch dieselbe Interpolation gegen mittel: bei
    // Staerke 0 sind alle drei Slicks rechnerisch der Mittelreifen.
    const trocken = mischungWert(mix, 'griff');
    motor.config.gripScale = trocken + (e.nass - trocken) * griff;
    // Nur Slicks schwimmen auf; Regenreifen sind geschnitten, um Wasser wegzufuehren.
    motor.config.aquaplaning = e.aqua ? griff : 0;
    // Der Verschleissfaktor der Mischung. Ein EIGENES Feld und nicht tyreWearRate selbst:
    // sonst gaebe es zwei Orte fuer dieselbe Zahl, und der zweite gewaenne beim naechsten
    // Reglerklick.
    motor.config.tyreWearMix = mischungWert(mix, 'verschleiss');
  }

  function applySurface() {
    // DAS PIKTOGRAMM ZEIGT DIE MISCHUNG. Hier und nicht bei fitTyresForWeather(): das ist
    // nur EIN Weg zu einem Reifenwechsel, applySurface() laeuft bei jedem - Boxenstopp,
    // Wetterwechsel, Aufbau. Eine Klasse je Weg zu setzen ist die Gelegenheit, einen zu
    // vergessen, und dann zeigt der Reifen die Mischung von vorletzter Runde.
    document.body.classList.toggle('tyres-wet', tyres === 'regen');
    // Die Mischung als Attribut am Koerper. Hier und nicht bei fitTyres(): das ist nur EIN
    // Weg zu einem Wechsel, applySurface() laeuft bei jedem - und zusaetzlich einmal beim
    // Aufbau, siehe die Begruendung bei tyreMixAttribut().
    tyreMixAttribut();
    // GEMISCHT statt geschaltet. Der Griff wandert zwischen der trockenen und der nassen
    // Zeile der Matrix - dieselben Endwerte wie vorher, nur nicht mehr in einem Sprung.
    //
    // Die Staerke geht QUADRATISCH in den Griff. Das ist kein Feinschliff, sondern die
    // Aussage: Wasser braucht Zeit, sich auf der Bahn zu sammeln. Nach der Haelfte der
    // Rampe ist der Ton schon halb da und zu sehen ist Regen, aber gefahren wird noch fast
    // trocken - nach 2,5 s ein Viertel des Effekts. Genau darum ging es bei "erst nach 5 s
    // soll das Handling reagieren".
    const lvl = wxRainLevel();
    const griff = wxGriff(lvl);
    // v1.3.88: ueber zevMischung(): steht das Auto in einem Zufallsevent (Verschmutzung/Oel), gilt dort
    // die volle Naesse bzw. das Oel (74-zufallsevents.js); sonst genau mischungAnwenden() wie vorher.
    zevMischung(physEngine, tyres, griff, 1);
    // ALLE ZUSATZSPIELER (P2..P4) MIT IHRER EIGENEN MISCHUNG & REGENGRIFF (v2.1.69).
    if (typeof zusatzPlaetze === 'function') {
      for (const z of zusatzPlaetze()) {
        if (z && z.motor) zevMischung(z.motor, z.reifen, griff, z.nr);
      }
    } else if (typeof physEngine2 !== 'undefined' && physEngine2) {
      zevMischung(physEngine2, tyres2, griff, 2);
    }
    setAmbienceRainLevel(lvl);
    // Das Regenlicht und die Tropfen haengen an der SICHTBAREN Front und nicht am
    // quadratischen Griff: man sieht Regen, bevor man ihn faehrt.
    lightFx.rain = lvl > 0.12;
    setRainVisuals(lvl);
  }

  function setWeather(next) {
    if (weather === next) return;
    weather = next;
    const cb = $('setting-rain');
    if (cb) cb.checked = (weather === 'rain'); // keep the options switch in step
    // NUR DAS ZIEL SETZEN, den Weg macht wxTick. Und wenn die Front schon durch ist (+1),
    // faengt eine neue von vorn an - sonst wuerde sie rueckwaerts ueber uns zurueckkommen.
    if (weather === 'rain') {
      if (wxFront >= 0.999) wxFront = -1;
      wxFrontTo = 0;
      wxRegenLosschicken();
    } else {
      // DER KUERZERE WEG, wenn die Front noch nicht angekommen ist.
      //
      // Vorher ging sie immer auf +1, also mit dem Wind weiter. Wer an- und sofort wieder
      // ausschaltet, stand damit bei -0,95 und musste 1,95 Einheiten laufen: gemeldet als
      // "dauert noch 20 Sekunden".
      //
      // Beide Richtungen sind physikalisch sinnvoll, und welche gilt, entscheidet die Lage:
      // eine Front, die noch nicht da ist, kann abdrehen (zurueck auf -1, kurzer Weg); eine,
      // die durch ist, zieht weiter (auf +1). Nur letzteres saehe zurueckgespult aus.
      wxFrontTo = wxFront < 0 ? -1 : 1;
      wxRegenAbbestellen();
    }
    applySurface();
    // Audible confirmation: the switch lives on a controller button, where there is nothing to look at. Rain announces
    // itself with a stroke of lightning nearby and its thunder (v2.1.9, 80k), dry with the rain fading out: the toast and
    // the rumble say it at once. The two beeps that stood here belonged to no race track.
    if (weather === 'rain' && !vfSchneeAktiv()) blitzDonner(true);

    const need = (weather === 'rain' && tyres === 'slick') || (weather === 'dry' && tyres === 'wet');
    showHudToast(weather === 'rain' ? 'Regen' : 'Trocken');
    log('Wetter: ' + (weather === 'rain' ? 'Regen' : 'trocken') + ': Reifen: '
        + (tyres === 'wet' ? 'Regen' : 'Slicks')
        + (need ? ' (Boxenstopp für passende Reifen)' : ''), 'info');
    padRumble(0.2, 0.15, 120, 'meldung');
  }

  // ---- Was beim Boxenstopp montiert wird ---------------------------------------------
  //
  // OHNE AUSDRUECKLICHE WAHL bleibt es beim bisherigen Verhalten: Regen -> Regenreifen,
  // sonst Slicks (jetzt: der Mittelreifen). Das erhaelt die Zusicherung, dass ein Stopp im
  // Regen von selbst das Richtige tut.
  //
  // MIT einer Wahl aus dem Boxenschirm wird diese montiert - auch die vermeintlich falsche.
  // Wer im Trockenen Regenreifen aufziehen will, darf das; die Matrix bestraft es schon.
  let mischungWunsch = null;

  // ---- DIE VORGABE IST, WAS DRAUF IST -------------------------------------------
  //
  // BESTELLT: "D-Pad oben schaltet Reifentypen durch und bestimmt, was beim naechsten
  // Boxenstopp aufgezogen wird (default: aktuelle Reifen)."
  //
  // Hier stand `mischungWunsch || (weather === 'rain' ? 'regen' : 'mittel')`, also
  // wetterpassend. Jetzt die aktuell montierte Mischung.
  //
  // DAS HAT EINE FOLGE, und sie steht hier und nicht im Verborgenen: ein geplanter Stopp
  // im Regen zieht damit NICHT MEHR VON SELBST Regenreifen auf. Der Ausgleich ist keine
  // zweite Automatik, sondern eine Anzeige - pitKachelStand() meldet mixWarnung, wenn die
  // Wahl nicht zum Wetter passt, und die Kachel schreibt es an. Sichtbar ist besser als
  // klug: wer im Regen auf Slicks bleibt, hat es dann selbst entschieden.
  function pitMischungWahl() {
    return mischungWunsch || tyres;
  }

  // Was die Abstimmungskachel im Cockpit zeigt: die Reifenwahl fuer den naechsten Stopp und
  // die Tankmenge. EINE Funktion dafuer, weil die Kachel in einer FRUEHEREN Datei
  // aktualisiert wird (50-drive.js) und sonst fuenf Groessen von hier lesen muesste - fuenf
  // Zugriffe ueber eine Dateigrenze sind fuenf Stellen, an denen jemand eine vergisst.
  function pitKachelStand() {
    const mix = pitMischungWahl();
    const tank = (pitState === 'servicing' && pitPlan)
      ? pitPlan.refuel : pitVorwahlIst('refuel');
    return {
      mix,
      mixName: mischungName(mix),
      mixFarbe: mischungFarbe(mix),
      mixRegen: mix === 'regen',
      // Beide Richtungen sind ein Missverhaeltnis: Slicks im Regen und Regenreifen auf
      // trockener Bahn kosten gleichermassen.
      mixWarnung: (weather === 'rain') !== (mix === 'regen'),
      tankWort: tankZielWort(tank),
      tankAn: !!tankZielNorm(tank),
    };
  }

  // ---- WEICHE REIFEN VERBOTEN (v1.1.42, Renneinstellung) ------------------------------
  // BESTELLT: "Fuehre eine neue Option in den Renneinstellungen ein: 'weiche Reifen verboten', standardmaessig
  // aus." An: die Reifenwahl ueberspringt weich, und wer weich drauf hat oder gewaehlt hat, faehrt mittel -
  // beim Rennstart und bei jedem Wechsel. NPCs fahren ohnehin nur trocken/Regen.
  function weichVerboten() { const el = $('race-weich-verboten'); return !!(el && el.checked); }
  function mischungErlaubt(m) { return weichVerboten() && m === 'weich' ? 'mittel' : m; }
  function mischungNaechste(jetzt) {
    const folge = MISCHUNG_FOLGE.filter((m) => m !== 'weich' || !weichVerboten());
    const i = folge.indexOf(mischungErlaubt(jetzt));
    return folge[(i + 1) % folge.length];
  }
  // Beim Rennstart: weich runter, wenn verboten (Auto 1 und die Zusatzspieler).
  function weichVerbotAnwenden() {
    if (!weichVerboten()) return;
    if (tyres === 'weich') { tyres = 'mittel'; applySurface(); log('Weiche Reifen verboten: mittel montiert.', 'info'); }
    if (mischungWunsch === 'weich') mischungWunsch = 'mittel';
    if (typeof zusatzPlaetze === 'function') {
      for (const z of zusatzPlaetze()) {
        if (z.mischungWunsch === 'weich') z.mischungWunsch = 'mittel';
        if (z.reifen === 'weich' && z.motor) { z.reifen = 'mittel'; mischungAnwenden(z.motor, z.reifen, wxGriff(wxRainLevel())); }
      }
    }
  }

  function pitMischungWeiter() {
    if (typeof vfOwAktiv === 'function' && vfOwAktiv()) return pitMischungWahl();
    mischungWunsch = mischungNaechste(pitMischungWahl());
    // v1.8.95: in der virtuellen Fahrt Reifen- und Tanksymbol (pitWahlAnzeigen, 70c-renntyp-wahl.js) statt des HUD-Texts.
    if (!(typeof pitWahlAnzeigen === 'function' && pitWahlAnzeigen('reifen'))) showHudToast(t('Reifenwahl') + ': ' + mischungName(mischungWunsch));
    return mischungWunsch;
  }

  // Dasselbe fuer Auto 2: Reifenwahl und Tankziel fuer den naechsten Stopp.
  function pitMischungWahlVon(z) { return z.mischungWunsch || z.reifen; }
  function pitMischungWahl2() { return pitMischungWahlVon(zusatzPlatz(2)); }
  function pitMischungWeiterVon(z) {
    z.mischungWunsch = mischungNaechste(pitMischungWahlVon(z));
    showHudToast('P' + z.nr + ' ' + t('Reifenwahl') + ': ' + mischungName(z.mischungWunsch));
    return z.mischungWunsch;
  }
  function pitMischungWeiter2() { return pitMischungWeiterVon(zusatzPlatz(2)); }
  function tankZielWeiterVon(z) {
    const i = TANK_ZIELE_2.indexOf(z.tankZiel);
    z.tankZiel = TANK_ZIELE_2[(i + 1) % TANK_ZIELE_2.length];
    showHudToast('P' + z.nr + ' ' + t('Tank auf') + ' ' + z.tankZiel + ' %');
    return z.tankZiel;
  }
  function tankZiel2Weiter() { return tankZielWeiterVon(zusatzPlatz(2)); }
  function pitKachelStandVon(z) {
    const mix = pitMischungWahlVon(z);
    return { mix, mixName: mischungName(mix), mixFarbe: mischungFarbe(mix),
             mixWarnung: (weather === 'rain') !== (mix === 'regen'),
             tankWort: z.tankZiel + ' %' };
  }
  function pitKachelStand2() { return pitKachelStandVon(zusatzPlatz(2)); }

  function fitTyresForWeather() {
    const want = mischungErlaubt(pitMischungWahl());
    if (tyres === want) return false;
    tyres = want;
    applySurface();
    showHudToast(t('Reifen montiert') + ': ' + mischungName(want));
    log('Boxenstopp: ' + TYRE_MIX[want].name + ' montiert.', 'info');
    return true;
  }

  // ---- Pit lane ----
  // Driving over the marker sheet arms a 40% limiter. Come to a stand while limited and
  // servicing begins; it accrues for as long as you keep still, so a longer stop buys
  // more fuel and more repair. Drive off and the limiter lifts.
  //
  // The marker is identified by the tile-type byte the car reports (byte 12). We know
  // four of those codes for certain now (01 start/finish, 02 straight, 03 left curve,
  // 04 right curve) and we cannot derive a NEW one for the pit marker from the printed
  // pattern alone, so the trigger code is a setting rather than a constant — see the note
  // in the Strecke tab.
  //
  // Default is UNSET (null), not a guess. It used to default to 0x08 — which, at the time,
  // looked like the next plausible code in sequence but has since been PROVEN to never
  // occur on the wire at all (the confirmed alphabet is 0x00/0x01/0x02/0x03/0x04/0xff).
  // A wrong-but-plausible-looking default is worse than an obviously empty one: it silently
  // guarantees the pit lane can never trigger, and nothing in the UI said so. null makes
  // every comparison against it false until the Muster-Sonde has actually measured a value.
  let pitLaneEnabled = true;

  // ---- Wo ist die Boxengasse? Vier Varianten ----
  //
  // 'anywhere'   Vorgabe. Ein angeforderter Boxenstopp wird durch Anhalten bedient, egal wo.
  //              Braucht keinen Ausdruck und keine Schiene.
  // 'boxengasse' Carrera Hybrid Boxengasse (Code 0x0e Einfahrt / 0x0f Bucht). Ist eine
  //              Boxengasse im Streckenlayout eingebaut (TILE_TYPE.PIT), gilt automatisch nur
  //              sie. Im Mitlenken-Modus loest der Stopp beim Einfahren/Halten automatisch aus
  //              und daempft beim Weiterfahren den Firmware-Geschwindigkeitsschub.
  // 'offtrack'   Der Stopp wird von HAND angefordert und beginnt erst, wenn Byte 12 den
  //              Wert 0x00 meldet, das Auto also neben der Bahn steht. Nur auf der
  //              CH-Schiene sinnvoll, weil nur dort "abseits" eine Bedeutung hat.
  //              Loeste bis v0.4.43 von selbst aus, sobald das Auto die Bahn verliess -
  //              damit war jeder Abflug eine Boxeneinfahrt.
  // 'double'     Experimentell: zwei Ausdrucke im Abstand von 50 cm.
  let pitTrigger = 'anywhere';
  function carreraBoxengasseEingebaut() {
    try { if (typeof VF !== 'undefined' && VF && VF.aktiv) return false; } catch (e) { /* egal */ }
    return trackMode === 'on' && typeof trackHatBoxengasse === 'function' && trackHatBoxengasse();
  }
  // v1.8.13 GEMELDET (Luuke42/omegasim #26, gnen54): "Der Boxenstopp wird nicht ausgefuehrt, da in den Einstellungen fuer
  // reelles Fahren nicht Boxenstopp an allen Stellen auf der Strecke eingestellt ist." Die Ausloeser "Neben der Strecke"
  // (Byte 12), "Carrera Hybrid Boxengasse" und "Doppelter Ausdruck" gibt es nur mit dem echten Auto. In der virtuellen
  // Fahrt gilt immer "ueberall halten"; wo der Service beginnt, entscheidet dort die Boxenbucht (vfBoxOrtOk).
  function pitTriggerWirksam() {
    try { if (typeof VF !== 'undefined' && VF && VF.aktiv) return 'anywhere'; } catch (e) { /* VF noch nicht da */ }
    if (pitTrigger === 'boxengasse') return 'boxengasse';
    if (carreraBoxengasseEingebaut()) return 'boxengasse';
    return pitTrigger;
  }
  // v2.1.53: Optional (ab Werk aus!): Aktiver Pit-Limiter schaltet echte Autos auf der Bahn von
  // Fahrhilfe 'aus' voruebergehend in 'quer' ("Auto lenkt, ich bestimme Querlage"), damit die
  // Carrera Hybrid Boxengasse und das Querlagen-Verhalten gezielt getestet werden koennen.
  let pitLimiterQuer = false;
  function pitLimiterQuerAktivFuer(car) {
    if (!pitLimiterQuer) return false;
    try { if (typeof VF !== 'undefined' && VF && VF.aktiv) return false; } catch (e) { /* VF noch nicht da */ }
    if (typeof trackMode !== 'string' || trackMode !== 'on') return false;
    const c = car || (typeof playerCar !== 'undefined' ? playerCar : null);
    if (!c || (typeof playerCar !== 'undefined' && c === playerCar)) {
      return pitState === 'limited' || pitState === 'servicing'
        || (dashInBox && dashBoxStoppErledigt && pitBoxExitBis > 0);
    }
    if (typeof zusatzPlaetze === 'function') {
      const z = zusatzPlaetze().find((x) => x && x.car === c);
      if (z && z.box) {
        const B = z.box;
        return B.lage === 'angefordert' || B.lage === 'service'
          || (B.drin && B.erledigt && B.exitAb > 0);
      }
    }
    return false;
  }
  // Mitlenken-Modus (Fahrhilfe 'quer' = Querlage oder 'voll' = Auto lenkt selbst):
  // Firmware drosselt in der Carrera Hybrid Boxengasse (0x0e/0x0f), haelt an und faehrt weiter.
  function mitlenkenAktiv(car) {
    try {
      const c = car || (typeof playerCar !== 'undefined' ? playerCar : null);
      if (typeof fahrhilfeModusVon === 'function') return fahrhilfeModusVon(c) !== 'aus';
      return typeof fahrhilfeModus === 'string' && fahrhilfeModus !== 'aus';
    } catch (e) { return false; }
  }
  // Zustand der physischen Carrera Hybrid Boxengasse (Codes 0x0e Einfahrt/Hauptspur, 0x0f Boxenbucht).
  let dashInBox = false;
  let dashBoxCode = 0;            // 0 | 0x0e | 0x0f | 0x07
  let dashBoxSeit = 0;            // Eintritt in die Boxengasse
  let dashBoxCodeSeit = 0;        // Zeitpunkt seit letztem Kachelzaehler-Wechsel in der Box
  let dashBoxBuchtSeit = 0;       // v2.0.58: Eintritt in die physische Boxenbucht (0x0f / 0x07), immun gegen Zaehler-Zittern
  let dashBoxBuchtK = -1;         // v2.1.29: welche Bucht das ist (Kachelnummer, siehe boxHier)
  let dashBoxStandSeit = 0;       // v2.0.58: Beginn des Stillstands in 0x0f (auch fuer RC-Auto-Start)
  let dashBoxZaehler = null;      // letzter Kachelzaehler in der Box
  let dashBoxPending = -1;        // Entprellung: letzter Code (ohne 0xff)
  let dashBoxSeen = 0;            // Entprellung: Wiederholungen in Folge
  let dashBoxFremdSeen = 0;       // v2.0.58: aufeinanderfolgende Nicht-Box-Bahnkacheln (auch wechselnde Codes 0x02->0x04!)
  let dashBoxRechtsGelenkt = false; // v2.0.51: ab Bahnteilbeginn der Boxengasse nach rechts gelenkt?
  let dashBoxErstRechts = false;    // Rechtslenkung bereits beim ersten Rohpaket des Boxen-Codes
  let dashBoxTempoGeprueft = false; // v2.1.29: Einfahrtstempo dieses Boxenbesuchs geprueft (boxTempoPruefen)
  let dashBoxStoppErledigt = false; // v2.0.55: Stopp in diesem Boxenbesuch abgeschlossen -> verhindert Endlos-Pit-Loop!
  let dashLetzteKachelCode = -1;    // v2.0.55: fuer 0x0E->0x0F-Deduplizierung in Telemetrie/Drivatar
  let pitBoxAutoAusgeloest = false;
  let pitBoxExitStart = 0;
  let pitBoxExitBis = 0;
  const PIT_BOX_STAND_MS = 220;          // v2.0.58 / v2.1.57: Stillstand auf 1. (0x0e) oder 2. (0x0f) Pit-Teil -> Service
  const PIT_BOX_EIN_HALT_MS = 1050;      // v2.1.57: Selbstfahrend ('voll') + Limiter: Firmware-Halt auf 1. Pit-Teil (0x0e) ohne Zaehlerwechsel
  const PIT_BOX_EIN_STAND_MS = 1400;     // Alt-Konstante
  const PIT_BOX_RECHTS_SCHWELLE = 0.20;  // Rechtslenk-Schwelle fuer Einparkhilfe in 'quer'
  const PIT_BOX_EINFAHRT_FENSTER_MS = 650; // Zeitfenster ab Bahnteilbeginn fuer Stillstand-Abgrenzung
  const PIT_BOX_EINFAHRT_ROLL_MS = 250;  // Erste 250 ms ab Eintritt gelten auch beim Ausrollen im RC-Modus
  const PIT_BOX_ANFAHRT_LIMIT = 0.31;    // v2.1.54: ~84 km/h (wie NPC-Einfahrt, sicher unter 100 km/h fuer die 1. Pit-Schiene!)
  const PIT_BOX_EXIT_RAMPE_MS = 2600;    // Nach Boxenausfahrt in Mitlenken 2,6 s sanft hochregeln gegen Firmware-Schub
  const PIT_BOX_EXIT_MIN_THR = 0.32;     // Start-Gasdeckel beim Herausfahren aus der Boxengasse
  const PIT_BOX_REARM_MS = 4500;         // Sperrfrist nach Boxenstopp gegen sofortigen Re-Trigger auf 0x0F

  // v2.0.58: Physische Boxenbucht (0x0F / Alt-Code 0x07) — streng getrennt von der Einfahrt/Hauptspur 0x0E!
  function dashInBoxBucht() {
    return dashInBox && (dashBoxCode === CODE_BOX_BUCHT || dashBoxCode === CODE_PIT);
  }
  function boxLenktRechtsJetzt() {
    return typeof steerX === 'number' && steerX >= PIT_BOX_RECHTS_SCHWELLE;
  }
  function dashBoxRechtsPruefen(now) {
    if (!dashInBox || dashBoxRechtsGelenkt) return dashBoxRechtsGelenkt;
    const t0 = now !== undefined ? now : rennZeitJetzt();
    const seit = dashBoxSeit ? (t0 - dashBoxSeit) : Infinity;
    const inFahrt = (typeof physicsEnabled !== 'undefined' && physicsEnabled)
      ? Math.abs(physEngine.state.speedKmh) >= PIT_STANDSTILL_KMH
      : throttleY > 0.05;
    if (seit > PIT_BOX_EINFAHRT_FENSTER_MS && !inFahrt) return false;
    const inFahrtOderEintritt = seit <= PIT_BOX_EINFAHRT_ROLL_MS || inFahrt;
    if (inFahrtOderEintritt && boxLenktRechtsJetzt()) {
      dashBoxRechtsGelenkt = true;
    }
    return dashBoxRechtsGelenkt;
  }
  // v2.0.55 / v2.0.58: Direkter Byte-7-Lenk-Assist fuer 'quer' (Querlage) & 'voll' (Selbstfahren ohne Lenken)
  // in der Carrera Hybrid Boxengasse (wird in 20-protocol.js direkt aufs Lenkbyte angewandt — am Servoweg/
  // LibreCorsa-Ackermann vorbei, und auch im RC-Modus!):
  //  1) Waehrend Service oder nach abgeschlossenem Stopp: gerade ausfahren (<= 0), kein Endlos-Pit-Loop.
  //  2) Bei Boxenwunsch (pitState === 'limited'):
  //     - In 'voll' (ohne Lenken): 2 Kacheln vor der Boxengasse (ausser Haarnadel), 1 Kachel davor, auf
  //       der Boxenkachel und auf 0x0E voll rechts (+1.0) — und falls Layout kein B / noch keine Ortung hat,
  //       durchgehend rechts (+1.0) auf der rechten Spur bis 0x0F erreicht ist; in 0x0F gerade (0).
  //     - In 'quer': auf 0x0E bei Rechtslenken voll rechts (+1.0), in 0x0F gerade (0).
  //  3) In 'quer' & 'voll' OHNE Boxenwunsch (pitState === 'off', v2.1.34): an der Boxengasse links bleiben (-0.20),
  //     damit Mitlenken-/Spurhalte-Autos NICHT jede Runde ungewollt in die Boxengasse abbiegen — Pitten NUR mit Pit-Limiter!
  function pitBoxMitlenkLenk(steerIn) {
    try {
      if (typeof VF !== 'undefined' && VF && VF.aktiv) return steerIn;
      if (pitTriggerWirksam() !== 'boxengasse' || !mitlenkenAktiv()) return steerIn;
      // v2.1.69: Bei aktivem pitLimiterQuer auf echtem BLE-Auto erst lenken, wenn Spur-Bytes (modeBytes) anliegen.
      if (typeof playerCar !== 'undefined' && playerCar && playerCar.rx && !playerCar.modeBytes
          && typeof pitLimiterQuerAktivFuer === 'function' && pitLimiterQuerAktivFuer(playerCar)) return steerIn;
      const fh = typeof fahrhilfeModusVon === 'function'
        ? fahrhilfeModusVon(typeof playerCar !== 'undefined' ? playerCar : null)
        : (typeof fahrhilfeModus === 'string' ? fahrhilfeModus : 'aus');
      if (pitState === 'servicing' || (dashBoxStoppErledigt && dashInBox)) {
        return fh === 'voll' ? 0 : Math.min(steerIn, 0);
      }
      if (pitState === 'limited' && !dashBoxStoppErledigt) {
        const rohBucht = typeof playerCar !== 'undefined' && playerCar && (playerCar.tileCode === CODE_BOX_BUCHT || playerCar.tileCode === CODE_PIT);
        const rohBox = typeof playerCar !== 'undefined' && playerCar && typeof isBoxCode === 'function' && isBoxCode(playerCar.tileCode);
        if (dashInBoxBucht() || rohBucht) return 0;
        // 28.12.2026: steht schon jemand in der Bucht, daran vorbei; der Boxenwunsch bleibt fuer die naechste Runde. v2.1.29: mit 'voll' auch an
        // jeder Bucht vorbei, die nicht die zugeteilte ist (boxVorbei). Mit 'quer' waehlt der Fahrer selbst, geholfen wird in jede freie.
        if (!dashInBoxBucht() && (fh === 'voll' ? boxVorbei(1, playerCar) : boxBelegtVon(boxNaechste(playerCar), 1))) return fh === 'voll' && (dashInBox || rohBox || boxNah(playerCar, false)) ? -0.20 : steerIn;
        if (fh === 'voll') {
          const pIdx = (typeof playerCar !== 'undefined' && playerCar && playerCar.ghost) ? playerCar.ghost.tileIndex : null;
          const bIdx = (typeof pitBoxIndizes === 'function') ? pitBoxIndizes() : [];
          const nT = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) ? currentTrackTiles.length : 0;
          if (dashInBox || rohBox || !bIdx.length || pIdx === null || pIdx === undefined || nT < 3) {
            if (dashInBox || rohBox) dashBoxRechtsGelenkt = true;
            return 1.0;
          }
          // v2.1.54: Auch auf der 1. Pit-Schiene sicher treffen: ab 2 Teilen vorher immer (auch in Haarnadel bei 84 km/h)
          // sowie ab 3 Teilen vorher (ausser Haarnadel) frueh voll rechts (+1,0) anlegen.
          const nahBox = bIdx.some((bi) => {
            const d = (bi - pIdx + nT) % nT;
            if (d === 0 || d === 1 || (d === 2 && nT >= 4)) return true;
            if (d === 3 && nT >= 5) {
              return !(typeof tileTightness === 'function' && currentTrackTiles[pIdx] && tileTightness(currentTrackTiles[pIdx].type) >= 2);
            }
            return false;
          });
          if (nahBox) return 1.0;
        } else if (fh === 'quer' && (dashInBox || rohBox) && boxLenktRechtsJetzt()) {
          dashBoxRechtsGelenkt = true;
          return 1.0;
        }
      }
      if (pitState === 'off' && !dashBoxStoppErledigt) {
        const pIdx = (typeof playerCar !== 'undefined' && playerCar && playerCar.ghost) ? playerCar.ghost.tileIndex : null;
        const bIdx = (typeof pitBoxIndizes === 'function') ? pitBoxIndizes() : [];
        const nT = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) ? currentTrackTiles.length : 0;
        const anBox = dashInBox || (pIdx !== null && pIdx !== undefined && nT >= 3
          && bIdx.some((bi) => {
            if (pIdx === bi) return true;
            const vor = (bi - 1 + nT) % nT;
            return pIdx === vor && currentTrackTiles[vor] && typeof tileTightness === 'function'
              && tileTightness(currentTrackTiles[vor].type) === 0;
          }));
        if (anBox) return fh === 'voll' ? -0.20 : Math.min(steerIn, -0.20);
      }
    } catch (e) { /* sicherer Rueckfall */ }
    return steerIn;
  }

  function dashBoxZuruecksetzen() {
    dashInBox = false; dashBoxCode = 0; dashBoxSeit = 0; dashBoxCodeSeit = 0;
    dashBoxBuchtSeit = 0; dashBoxBuchtK = -1; dashBoxStandSeit = 0;
    dashBoxZaehler = null; dashBoxPending = -1; dashBoxSeen = 0; dashBoxFremdSeen = 0;
    dashBoxRechtsGelenkt = false; dashBoxErstRechts = false;
    dashBoxStoppErledigt = false; dashLetzteKachelCode = -1;
    pitBoxAutoAusgeloest = false;
    pitBoxExitStart = 0; pitBoxExitBis = 0;
    if (limitBoxExit !== 1) { limitBoxExit = 1; applySpeedLimit(); }
  }
  function pitBoxExitStarten(now) {
    const t0 = now !== undefined ? now : rennZeitJetzt();
    pitBoxExitStart = t0;
    pitBoxExitBis = t0 + PIT_BOX_EXIT_RAMPE_MS;
    limitBoxExit = PIT_SPEED_FACTOR;
    const maxKmh = physEngine.config.topSpeedKmh * PIT_SPEED_FACTOR;
    if (Math.abs(physEngine.state.speedKmh) > maxKmh) {
      physEngine.state.speedKmh = Math.sign(physEngine.state.speedKmh || 1) * maxKmh;
      if (typeof physEngine.state.virtualSpeed === 'number') {
        physEngine.state.virtualSpeed = Math.min(physEngine.state.virtualSpeed, PIT_SPEED_FACTOR);
      }
    }
    applySpeedLimit();
  }
  function pitBoxExitFortschritt(now) {
    if (!pitBoxExitBis) return 1;
    const t0 = now !== undefined ? now : rennZeitJetzt();
    if (t0 >= pitBoxExitBis) return 1;
    const span = Math.max(1, pitBoxExitBis - pitBoxExitStart);
    return Math.max(0, Math.min(1, (t0 - pitBoxExitStart) / span));
  }
  function pitBoxExitThrottleDeckel(now) {
    if (!pitBoxExitBis) return 1;
    const p = pitBoxExitFortschritt(now);
    if (p >= 1) return 1;
    return PIT_BOX_EXIT_MIN_THR + (1 - PIT_BOX_EXIT_MIN_THR) * p;
  }
  // v2.1.54: Harter BLE-Gasdeckel NACH topSpeedScale (bis 1,8 in Sport!) und batteryCompensationScale(),
  // damit echte Autos im Mitlenken-/Selbstfahr-Modus mit aktivem Pit-Limiter garantiert < 100 km/h (<= 0,31)
  // schon auf der 1. Pit-Schiene einbiegen und auf 0x0F sofort 0 Gas bekommen (kein Nachschieben zum Ausgang).
  function pitBoxEinfahrtThrottleDeckel() {
    try { if (typeof VF !== 'undefined' && VF && VF.aktiv) return 1; } catch (e) { /* egal */ }
    if (pitState !== 'limited' || pitTriggerWirksam() !== 'boxengasse' || !mitlenkenAktiv()) return 1;
    if (dashInBoxBucht() || (typeof playerCar !== 'undefined' && playerCar && (playerCar.tileCode === CODE_BOX_BUCHT || playerCar.tileCode === CODE_PIT))) return 0;
    return PIT_BOX_ANFAHRT_LIMIT;
  }
  function pitBoxEinfahrtThrottleDeckelVon(z) {
    try { if (typeof VF !== 'undefined' && VF && VF.aktiv) return 1; } catch (e) { /* egal */ }
    if (!z || !z.car || !z.box || z.box.lage !== 'angefordert' || pitTriggerWirksam() !== 'boxengasse' || !mitlenkenAktiv(z.car)) return 1;
    if (z.box.buchtSeit || z.car.tileCode === CODE_BOX_BUCHT || z.car.tileCode === CODE_PIT) return 0;
    return PIT_BOX_ANFAHRT_LIMIT;
  }
  // v2.1.60: Sanfte Ausfahrrampe nach Boxenausfahrt in Mitlenken/Voll auch fuer Spieler 2..4 (wie Player 1).
  function pitBoxExitThrottleDeckelVon(z, now) {
    if (!z || !z.box || !z.box.exitAb) return 1;
    const t0 = now !== undefined ? now : rennZeitJetzt();
    const verg = t0 - z.box.exitAb;
    if (verg >= PIT_BOX_EXIT_RAMPE_MS) { z.box.exitAb = 0; return 1; }
    const p = Math.max(0, Math.min(1, verg / Math.max(1, PIT_BOX_EXIT_RAMPE_MS)));
    return PIT_BOX_EXIT_MIN_THR + (1 - PIT_BOX_EXIT_MIN_THR) * p;
  }
  function pitBoxExitTick(now) {
    if (!pitBoxExitBis) return;
    const p = pitBoxExitFortschritt(now);
    if (p >= 1) {
      pitBoxExitStart = 0; pitBoxExitBis = 0;
      if (limitBoxExit !== 1) { limitBoxExit = 1; applySpeedLimit(); }
      return;
    }
    limitBoxExit = PIT_SPEED_FACTOR + (1 - PIT_SPEED_FACTOR) * p;
    applySpeedLimit();
  }
  function dashBoxVerlassen(now) {
    if (!dashInBox) return;
    const warMitlenken = mitlenkenAktiv();
    const warServicing = pitState === 'servicing' && pitTriggerWirksam() === 'boxengasse';
    dashInBox = false;
    dashBoxCode = 0;
    dashBoxSeit = 0;
    dashBoxCodeSeit = 0;
    dashBoxBuchtSeit = 0;
    dashBoxStandSeit = 0;
    dashBoxZaehler = null;
    dashBoxRechtsGelenkt = false;
    dashBoxStoppErledigt = false;
    pitBoxAutoAusgeloest = false;
    if (warMitlenken && warServicing) {
      // Firmware beschleunigt nach einem Boxenstopp z.T. zu stark: sanfte Ausfahrrampe nur nach echtem Service.
      pitBoxExitStarten(now);
      log('Carrera Hybrid Boxengasse verlassen (Mitlenken): Ausfahrrampe '
          + (PIT_BOX_EXIT_RAMPE_MS / 1000).toFixed(1) + ' s gegen Firmware-Schub aktiv.', 'info');
    }
    if (warServicing) {
      setPitState('off');
      showHudToast(t('Boxengasse verlassen'));
    }
  }
  function dashBoxCodePruefen(code, counter) {
    if (code === 0xff || code === undefined || code === null) return;
    const now = rennZeitJetzt();
    const boxJetzt = typeof isBoxCode === 'function' && isBoxCode(code);
    if (boxJetzt) {
      dashBoxFremdSeen = 0;
      if (code !== dashBoxPending) {
        dashBoxErstRechts = !dashInBox && boxLenktRechtsJetzt();
        dashBoxPending = code;
        dashBoxSeen = 1;
        return;
      }
      if (++dashBoxSeen < 2) return;
      // v2.0.55: Physische Carrera Hybrid Boxengasse auf der Strecke live vormerken (auch wenn Layout G2 statt B hat).
      if (typeof trackBoxLiveMelden === 'function' && typeof isCarreraBoxCode === 'function' && isCarreraBoxCode(code)) {
        const idxLive = (typeof playerCar !== 'undefined' && playerCar && playerCar.ghost && playerCar.ghost.tileIndex !== null && playerCar.ghost.tileIndex !== undefined)
          ? playerCar.ghost.tileIndex : dashMinimapIndex;
        trackBoxLiveMelden(idxLive);
      }
      const neu = !dashInBox;
      if (neu || dashBoxCode !== code || (counter !== undefined && counter !== dashBoxZaehler)) {
        dashBoxCodeSeit = now;
      }
      if (code === CODE_BOX_BUCHT || code === CODE_PIT) {
        if (!dashBoxBuchtSeit) { dashBoxBuchtSeit = now; dashBoxBuchtK = boxHier(playerCar); }
      } else {
        dashBoxBuchtSeit = 0;
        if (dashBoxBuchtK < 0) dashBoxBuchtK = boxHier(playerCar);
      }
      if (neu) {
        dashInBox = true;
        dashBoxSeit = now;
        dashBoxStoppErledigt = false; dashBoxTempoGeprueft = false;
        dashBoxRechtsGelenkt = dashBoxErstRechts || boxLenktRechtsJetzt();
        dashBoxErstRechts = false;
        log('Carrera Hybrid Boxengasse erkannt (0x' + code.toString(16).padStart(2, '0') + ').', 'info');
      } else {
        dashBoxRechtsPruefen(now);
      }
      if (dashBoxBuchtSeit && !dashBoxTempoGeprueft) { dashBoxTempoGeprueft = true; if (pitTriggerWirksam() === 'boxengasse') boxTempoPruefen(1); }
      dashBoxCode = code;
      dashBoxZaehler = counter;
      return;
    }
    dashBoxErstRechts = false;
    // 0x00 (Offtrack/Sensor dunkel): im Stand oder waehrend laufendem Service in der Boxenbucht
    // niemals dashInBox loeschen (sonst bricht ein sauberer Boxenstopp bei Sensorrauschen ab!).
    if (code === TILE_OFFTRACK) {
      dashBoxPending = code;
      dashBoxSeen = 1;
      dashBoxFremdSeen = 0;
      if (!dashInBox) return;
      const stehtJetzt = Math.abs(physEngine.state.speedKmh) < PIT_STANDSTILL_KMH && throttleY < 0.1;
      if (stehtJetzt || pitState === 'servicing' || !istAbseits()) return;
      dashBoxVerlassen(now);
      return;
    }
    // v2.0.58: Jede echte Nicht-Box-Bahnkachel (auch wechselnde Codes wie 0x02 -> 0x04!) zaehlt fuer
    // dashBoxFremdSeen. Nach 2 Paketen wird dashInBox sicher geloescht -> kein Pitten anderswo auf der Strecke!
    dashBoxPending = code;
    dashBoxSeen = 1;
    if (++dashBoxFremdSeen < 2) return;
    dashBoxVerlassen(now);
  }
  // Wieviele Runden ein Paar (Boxeneinfahrt) zaehlt. 1 (Vorgabe): der erste Kontakt ist die
  // Runde, der zweite loest nur die Box aus. 0: auch der erste wird zurueckgenommen - fuer
  // eine Boxengasse, die NICHT parallel zu Start/Ziel liegt.
  let pitDoubleRunden = 1;

  // Zwei Kontakte innerhalb des eingestellten Zeitfensters (Slider, 3-10 s, Vorgabe 3 s)
  // bei mindestens 1 s Abstand. Die untere Grenze ist der wichtigere Teil: ein einzelner
  // Ausdruck haelt bei Fahrt etwa eine Sekunde Kontakt, und ohne Mindestabstand wuerde das
  // Flattern EINES Musters als Paar gelesen.
  let PIT_DOUBLE_WINDOW_MS = 3000;
  const PIT_DOUBLE_MIN_MS = 1000;
  // Danach 4 s Tempolimit. Haelt das Auto in dieser Zeit, beginnt der Service von selbst.
  const PIT_DOUBLE_LIMIT_MS = 4000;
  const PIT_DOUBLE_KMH = 60;
  // Dieselbe Rechnung wie PIT_SPEED_FACTOR, nur mit 60 statt 80: der angezeigte Tacho ist
  // speedKmh * REAL_SCALE, und topSpeedKmh ist 4,0.
  const PIT_DOUBLE_SPEED_FACTOR = PIT_DOUBLE_KMH / REAL_SCALE / 4.0;
  // Einmal melden und nicht 22 Mal je Sekunde: der Hinweis "neben die Strecke fahren"
  // kommt aus dem Fahrtakt, und ein Hinweis, der den Bildschirm zunagelt, ist kein Hinweis.
  let pitOrtGemeldet = false;
  let pitDoubleFirstAt = 0;
  let pitDoubleArmedUntil = 0;
  let pitMarkerCode = null;
  // 80 km/h on the racing display, the speed a real pit lane limiter holds. The display
  // reads speedKmh * TACHO_SCALE (68.1), so 80 / 68.1 / 4.0 top speed = 0.2936.
  // v0.9.39: in TACHO-km/h, damit die Box auf dem Tacho 80 zeigt (siehe TACHO_SCALE).
  const PIT_SPEED_FACTOR = 80 / TACHO_SCALE / 4.0;
  let pitState = 'off';        // off | limited | servicing
  let pitWunschAb = 0;         // seit wann Spieler 1 in die Box will (Reihenfolge in boxVergeben)
  let pitModus = 'minigame';   // Boxen-Minigame, siehe pitSpielStart()
  let pitSpiel = null;
  // v1.1.11 BESTELLT: "Pit-Minigame: mach nur 5 Button-Events, nach jedem 250 ms ausblenden. Sieh zu,
  // dass es mit der Zeit noch ungefaehr passt." Fuenf Tasten statt acht; nach jeder (gedrueckt oder
  // abgelaufen) war das Feld 250 ms leer. Jedes Fenster war ein Fuenftel der Standzeit minus diese
  // Pause, so passten alle fuenf in die Zeit. Ein Treffer bringt 8 % statt 5 %: fuenf Treffer sparen
  // wie bisher acht zusammen 40 %.
  // v1.2.47 BESTELLT: "die Wartezeit nach jedem Knopf entfernen." Die 250-ms-Pause faellt weg.
  // Korrektur nach 1.2.66: GANZ ohne Luecke war ein Wechsel auf DASSELBE Symbol (Kreis, Kreis)
  // unsichtbar, und ein spaeter oder doppelter Druck zaehlte schon fuer den naechsten Knopf.
  // Jetzt 90 ms leer (kaum merklich, aber sichtbar als Neuanfang); ein Druck darin gehoert dem
  // Spiel und zaehlt nicht.
  // v1.3.62 BESTELLT: "Zeige [...] die Folge der vier Knoepfe, und je Knopf, den ich druecke,
  // wird dann der Knopf gruen (richtig) oder rot (falsch) umrahmt (+ Feedback-Ton). [...] kein
  // Zeitlimit zum Druecken der Knoepfe. Im Hintergrund soll sich die Schnelligkeit des Drueckens
  // sowie Korrektheit schon noch auf die Pit-Zeit auswirken."
  //
  // VIER Knoepfe statt fuenf, KEIN Fenster je Knopf mehr: der aktuelle wartet, bis gedrueckt
  // wird. Nach einem falschen Druck geht die Folge weiter (wie bisher: jeder Druck verbraucht
  // seinen Knopf), der Knopf bleibt rot markiert.
  //
  // DIE WIRKUNG, je Knopf, auf die Arbeitszeit T (die laengste Einzelarbeit):
  //   richtig:  Gutschrift  PIT_SPIEL_BONUS * T * max(0, 1 - r / PIT_SPIEL_REAKTION)
  //             r = Reaktionszeit, ab dem Moment, in dem der Knopf dran ist
  //   falsch:   Aufschlag   PIT_SPIEL_STRAFE * T  (und 0,3 s mehr Erholung, wie bisher)
  // Fertig ist die Crew, wenn Standzeit + Gutschrift - Aufschlag >= T, danach 1 s Erholung.
  // Vier sofortige richtige Druecke sparen 40 % von T - genau so viel wie bisher fuenf
  // Treffer zu je 8 %. Bei 0,5 s je Knopf sind es 30 %, bei 2 s und mehr nichts mehr.
  // DECKEL GEGEN WARTEN: die Arbeit laeuft in jedem Fall weiter. Ist sie fertig, endet das
  // Spiel, auch wenn nicht alle vier gedrueckt sind - wer nichts drueckt, steht T + 1 s.
  // Laenger als T * (1 + 4 * 10 %) + 2,2 s (vier Fehler) wird es nie.
  //
  // v2.1.29 BESTELLT ("Vorschläge: nicht 1.1, aber alle anderen unter 1."; 1.4: "Ein reiner Reifenwechsel dauert ohne Minispiel 4 Sekunden.
  // Das Minispiel rechnet mit 5 Sekunden plus 1 Sekunde Erholung ... Wer gut spielt, sollte schneller sein als ohne Spiel."):
  // Die Sekunde Erholung gehoert jetzt ZUR Arbeit statt obendrauf, T ist also die Arbeit minus diese Sekunde. Wer nichts drueckt, steht so
  // lange wie im Standardmodus. Reiner Reifenwechsel: ohne Druck 4,0 s, gut gespielt 3,0 s, vier Fehler 6,4 s. Kuerzer als
  // PIT_MANDATORY_STAND_S (3 s, Pflichtstopp) wird kein Stopp mit Arbeit, ohne Arbeit bleiben es PIT_EMPTY_STOP_S (5 s).
  const PIT_SPIEL_ANZAHL = 4;
  const PIT_SPIEL_BONUS = 0.10;
  const PIT_SPIEL_STRAFE = 0.10;
  const PIT_SPIEL_REAKTION = 2.0;
  // Prellschutz: ein Druck in den ersten 90 ms nach dem letzten gehoert dem Spiel und zaehlt
  // nicht - ein doppelter oder prellender Druck trifft so nicht den naechsten Knopf.
  const PIT_SPIEL_PAUSE = 0.09;
  // v1.0.45 BESTELLT: nach dem letzten Knopf mindestens 1 s Erholung, laenger als Strafzeit
  // bei falschen Tasten.
  const PIT_ERHOL_BASE = 1.0;
  const PIT_ERHOL_PRO_FEHLER = 0.3;
  let pitServiceStart = null;
  let pitFuelGained = 0, pitDamageRepaired = 0;
  // Die Nachfuellmenge UEBER DAS GANZE RENNEN, fuer die Statistik. pitFuelGained wird je
  // Boxenstopp zurueckgesetzt (setPitState('servicing')) und kennt am Rennende nur den
  // letzten Stopp; der Verbrauch je Sitzung braucht aber die Summe aller Stopps.
  let raceFuelRefuelPct = 0;
  // Was der Tank in dieser Sitzung hergab: Startmenge plus alles, was in der Box
  // nachgefuellt wurde, minus was am Ende noch drin ist - in Litern (FUEL_TANK_LITERS).
  function raceFuelBilanz() {
    // v1.4.33: mit eigenem Setup (98i-setup.js) startet Auto 1 mit seiner Fuellung.
    const startPct = (typeof setupStartTankL === 'function' ? setupStartTankL() : raceFuelStartL) / FUEL_TANK_LITERS * 100;
    const endPct = Math.max(0, Math.min(100, typeof fuel === 'number' ? fuel : startPct));
    const consumedPct = Math.max(0, startPct + raceFuelRefuelPct - endPct);
    const l = (pct) => +(pct / 100 * FUEL_TANK_LITERS).toFixed(1);
    return { startL: l(startPct), refuelL: l(raceFuelRefuelPct), endL: l(endPct),
             consumedL: l(consumedPct) };
  }
  // Bilanz des letzten vollendeten Stopps in diesem Rennen (ACC-Boxenschirm, v1.3.78):
  // gesetzt beim Verlassen der Box (pitBilanzMerken), geleert beim Rennstart.
  let pitBilanz = null;
  const PIT_FUEL_PER_SEC = 22;
  // Repair speed used to be this flat 18%/s constant; replaced by repairRateAt() above,
  // which is non-linear and driven by the "Vollstaendige Reparatur dauert" setting.
  // Same number the drivetrain calls walking pace, so "the car is standing" means one
  // thing everywhere: 10 km/h on the racing display.
  const PIT_STANDSTILL_KMH = 10 / REAL_SCALE;

  function setPitState(next) {
    // Die Bilanz des Stopps fuer den Boxenschirm (ACC, v1.3.78), VOR dem Leeren von Spiel und
    // Plan: sie liest beide. Einmal je Stopp, beim Verlassen der Box - nicht je Takt.
    if (pitState === 'servicing' && next !== 'servicing' && pitServiceStart !== null) pitBilanzMerken();
    if (next !== 'servicing') {
      pitSpiel = null;
      if (typeof pitSpielMalen === 'function') rennZeitTimeout(pitSpielMalen, 0);
    }
    if (pitState === next) return;
    pitState = next;
    if (next === 'limited') pitWunschAb = rennZeitJetzt();
    // Die Variante 'double' nennt ausdruecklich 60 km/h, die anderen fahren mit den
    // 80 km/h der Boxengasse. Ausnahme v2.0.59: in der Carrera Hybrid Boxengasse mit
    // Fahrhilfe ('quer'/'voll') gilt PIT_BOX_ANFAHRT_LIMIT (0,33 = ~90 km/h) — sicher unter
    // der 100-km/h-Firmware-Schwelle fuers Einbiegen, aber ueber 80 km/h gegen Verhungern.
    const boxMitlenkLimit = (pitTriggerWirksam() === 'boxengasse' && mitlenkenAktiv())
      ? Math.max(PIT_SPEED_FACTOR, PIT_BOX_ANFAHRT_LIMIT) : PIT_SPEED_FACTOR;
    limitPit = (next === 'off') ? 1
             : (pitTriggerWirksam() === 'double' ? PIT_DOUBLE_SPEED_FACTOR : boxMitlenkLimit);
    applySpeedLimit();
    // ---- DER NACHLAUF-WECKER IST WEG, UND ZWAR WEIL ER DEN FALSCHEN FALL TRAF ------
    //
    // GEMELDET: "Boxenstoppknopf: Wenn ich ihn aktiviere, ist er dann nicht solange aktiv,
    // bis ich ihn deaktiviere oder bis ich stehen bleibe? So sollte es sein."
    //
    // Hier stand ein Zeitgeber ueber PIT_LIMITER_MAX_MS (5 s) mit der Begruendung, das
    // AUSFAHRTMUSTER werde nicht immer gelesen und der Limiter bliebe sonst bis zum
    // Rundenende an. Die Begruendung war richtig - fuer einen Uebergang, den es nicht mehr
    // gibt: 'limited' wird heute an genau drei Stellen gesetzt, und alle drei sind
    // ANFAHRTEN (Knopf, Boxenmarker, doppelter Ausdruck). Die Ausfahrt laeuft ueber
    // setPitState('off') in pitLaneTick, sobald das Auto nach dem Service wieder rollt.
    //
    // Der Wecker beendete damit ausschliesslich die ANFAHRT: wer nach dem Druecken nicht
    // binnen fuenf Sekunden zum Stehen kam, verlor seinen Boxenstopp lautlos. Genau das
    // war die Meldung.
    //
    // Der Limiter bleibt jetzt an, bis eines von drei Dingen passiert: anhalten (der
    // Service beginnt), abbrechen (ein Druck auf den Knopf), oder - nur im
    // Doppelausdruck-Modus - das Fenster PIT_DOUBLE_LIMIT_MS laeuft ab. Das prueft
    // pitLaneTick selbst, und dort ist die Frist Teil der Bedienung und kein
    // Sicherheitsnetz.
    if (pitLimiterTimer) { rennZeitTimeoutStop(pitLimiterTimer); pitLimiterTimer = null; }
    if (next === 'servicing') {
      rennEreignisBox(1);
      pitServiceStart = rennZeitJetzt();
      pitFuelGained = 0; pitDamageRepaired = 0;
      pitDone = { refuel: false, tyres: false, repair: false };
      pitTyreElapsed = 0; pitEmptyElapsed = 0; pitStandElapsed = 0; pitReady = false;
      pitStrafeBis = null;
      if (rammStrafeOffen(playerCar) > 0) showHudToast(rammStrafeText(playerCar));
      pitTyreTarget = Math.max(1.5, gaussian(PIT_TYRE_CHANGE_S, PIT_TYRE_CHANGE_SD));
      // MINIGAME: alles, was simuliert wird, und die Tastenfolge (siehe pitSpielStart).
      pitSpiel = null;
      // BESTELLT: "2spielermodus: kein pitgame machen". Im Zwei-Spieler-Modus faehrt
      // jeder seine eigenen Stopps ohne Minispiel.
      // v0.9.87: "kein zweiter Spieler aktiv" statt "Mehrspieler-Schalter aus". GEMELDET:
      // "Pit-Minigame geht nicht mehr." Der Schalter bleibt gespeichert an, sobald einmal eine
      // Spieler-2-Rolle vergeben war - danach gab es das Minispiel auch allein nicht mehr.
      // v1.3.88 STRAFSTOPP (Durchfahrtsstrafe der Zufallsevents): es wird NICHTS am Auto gemacht -
      // leerer Plan, kein Minispiel, nach ZEV_STRAFE_STAND_S frei (losfahren geht jederzeit).
      // Die Fruehstart-Durchfahrt (v1.3.115) steckt seit 1.3.132 in derselben Zaehlung (zevStrafeDazu).
      pitNurStrafe = zevBoxStopp(1);
      if (pitNurStrafe) pitPlan = { refuel: 0, tyres: false, repair: false };
      else if (pitModus === 'minigame' && !(typeof zusatzAktiv === 'function' && zusatzAktiv().length)) pitSpielStart();
      // The plan was chosen while rolling down the pit lane; only now is it locked in.
      if (!pitPlan) pitPlan = makePitPlan();
      if (pitPlan.tyres) {
        fitTyresForWeather();  // automatic, as requested
        resetTyres();          // new tyres come out of the blankets cold and unworn
        setPitLoop('wrench', true);
      }
      if (pitPlan.refuel && tankZielNorm(pitPlan.refuel) > fuel + 0.05) setPitLoop('fuel', true);   // steht der Tank schon über dem Ziel, läuft keine Pumpe
      if (pitPlan.repair) setPitLoop('repair', true);
      if (pitPlanEmpty(pitPlan) && !pitNurStrafe) boxKlang('p1', 'leer', true);   // v2.1.6 (80j): nichts zu tun, die Crew hebt an und sieht nach
      padRumble(0.25, 0.15, 120, 'box');
      log(`Boxenstopp: ${describePitPlan(pitPlan)}.`, 'info');
    } else if (next === 'limited') {
      pitSpiel = null;
      // Arm the plan HERE, not at the service: the quick menu is meant to be used while
      // rolling in, which is the only time there is to think about it.
      pitPlan = makePitPlan();
      pitReady = false;
      log(`Boxengasse: Tempolimit ${Math.round(limitPit * 100)}% aktiv. `
          + `Geplant: ${describePitPlan(pitPlan)}.`, 'info');
    } else {
      stopAllPitLoops();
      // Read before clearing: the standing time decides whether the stop was served.
      const stoodLongEnough = pitStandElapsed >= PIT_MANDATORY_STAND_S;
      pitPlan = null; pitDone = null; pitReady = false;
      if (pitServiceStart !== null) {
        if (!boxRaus('p1') && !pitSignalMechanisch('raus')) {
          playTone(440, 0.12, 'sine', 0.18);
          rennZeitTimeout(() => playTone(660, 0.22, 'sine', 0.18), 120); // rising: throttle released
        }
        padRumble(0.25, 0.15, 120, 'box');
      }
      // A mandatory stop counts after PIT_MANDATORY_STAND_S of standing time. Requiring the
      // whole service to finish would have punished the legitimate choice to take fuel only
      // and go; requiring nothing at all would let a roll-through satisfy the rule. Standing
      // time is the thing the rule is actually about.
      if (pitServiceStart !== null && stoodLongEnough
          && (raceState === 'racing' || raceState === 'finishing')) {
        racePitDone++;
        if (racePitRequired > 0) {
          log(`Pflichtboxenstopp ${Math.min(racePitDone, racePitRequired)} von ${racePitRequired} erledigt `
              + `(${pitStandElapsed.toFixed(1)} s gestanden).`, 'info');
        }
      } else if (pitServiceStart !== null && !stoodLongEnough && racePitRequired > 0
                 && (raceState === 'racing' || raceState === 'finishing')) {
        showHudToast(t('Stopp zu kurz, kein Pflichtstopp'));
        log(`Boxenstopp zu kurz (${pitStandElapsed.toFixed(1)} s von `
            + `${PIT_MANDATORY_STAND_S.toFixed(0)} s), zählt nicht als Pflichtstopp.`, 'err');
      }
      if (pitServiceStart !== null) {
        log(`Boxenstopp beendet nach ${((rennZeitJetzt() - pitServiceStart) / 1000).toFixed(1)}s: ` +
            `+${fuelLiters(pitFuelGained)} l Sprit, -${Math.round(pitDamageRepaired)}% Schaden.`, 'info');
      }
      pitServiceStart = null;
    }
    refreshPitThrottleLock();
    updatePitUI();
  }

  // Variante 'double': ist das der zweite Kontakt eines Paares?
  //
  // Aufgerufen VOR playerLapCrossed(). Rueckgabe true: dieser Kontakt ist die
  // Boxeneinfahrt und wird NICHT gezaehlt und nicht angesagt. false: ein gewoehnlicher
  // Kontakt, der Aufrufer zaehlt ihn - und er wird als moeglicher ERSTER eines Paares
  // gemerkt.
  // Im Rennen die Rennrunden, sonst die Anzeige-Runden. Unter 2 s gibt es keine echte
  // Runde - solche Werte (eine Anzeige-Runde direkt nach dem Start der Uhr) zaehlen nicht.
  function pitDoubleBesteRundeMs() {
    const alle = (raceState === 'racing' ? raceLapTimes.map((l) => l.ms) : dashLapTimes)
      .filter((ms) => ms >= 2000);
    return alle.length ? Math.min.apply(null, alle) : Infinity;
  }
  function pitDoppeltSignal() {
    // Nur HIER abbrechen: eine noch laufende Rundenansage der ersten Ueberfahrt soll der
    // Boxen-Ansage nicht im Weg stehen.
    ansagenArtStoppen('lap'); if ('speechSynthesis' in window) { window.speechSynthesis.cancel(); lapAnsageBeendet(); }
    ansage('pit', lang === 'de' ? 'Boxenstopp eingeleitet' : 'Pit stop initiated');
    if (!pitSignalMechanisch('gasse')) {
      playTone(880, 0.12, 'square', 0.16);
      rennZeitTimeout(() => playTone(880, 0.12, 'square', 0.16), 180);
    }
  }
  function pitDoubleCheck(jetzt) {
    if (!pitLaneEnabled || pitTriggerWirksam() !== 'double') return false;
    const seit = jetzt - pitDoubleFirstAt;
    // Eine sehr kurze Runde darf nicht als Paar gelten: liegt der zweite Kontakt spaeter
    // als eine halbe beste Runde, ist er die naechste Runde und keine Boxeneinfahrt. Sonst
    // wuerde bei einem 10-s-Fenster jede Runde unter 10 s zur Box.
    const kurzGenug = seit < pitDoubleBesteRundeMs() / 2;
    if (pitDoubleFirstAt && seit >= PIT_DOUBLE_MIN_MS && seit <= PIT_DOUBLE_WINDOW_MS
        && kurzGenug) {
      pitDoubleFirstAt = 0;
      // 0 Runden: die erste Ueberfahrt war schon gezaehlt und angesagt, sie wird jetzt
      // zurueckgenommen (Nutzerentscheid: "sofort ansagen, dann zuruecknehmen").
      if (pitDoubleRunden === 0) retractLap('doppelter Start-Ausdruck, Boxeneinfahrt');
      pitDoubleArmedUntil = jetzt + PIT_DOUBLE_LIMIT_MS;
      setPitState('limited');
      pitDoppeltSignal();
      showHudToast(t('BOXENGASSE AKTIV') + ', ' + PIT_DOUBLE_KMH + ' KM/H');
      log('Boxengasse per doppeltem Ausdruck: zweiter Kontakt nach ' + seit
          + ' ms, Tempolimit ' + PIT_DOUBLE_KMH + ' km/h fuer '
          + (PIT_DOUBLE_LIMIT_MS / 1000) + ' s. Anhalten startet den Service.', 'info');
      return true;
    }
    pitDoubleFirstAt = jetzt;
    return false;
  }

  function onPitMarkerCrossed() {
    if (!pitLaneEnabled || pitState !== 'off') return;
    // Just aborted: do not drag the car straight back in while it is still on the marker.
    if (rennZeitJetzt() < pitRearmBlockedUntil) return;
    setPitState('limited');
    showHudToast(t('Boxengasse, Tempolimit'));
  }

  // Driven from the control heartbeat so it advances at a steady rate regardless of how
  // often the car happens to send notifications.
  let pitLastTick = null;
  function pitLaneTick() {
    if (rennPauseAktiv()) return;
    const now = rennZeitJetzt();
    const dt = pitLastTick ? Math.min(0.5, (now - pitLastTick) / 1000) : 0;
    pitLastTick = now;

    // v2.0.43: Ausfahrrampe nach Verlassen der Carrera Hybrid Boxengasse (Mitlenken-Modus).
    pitBoxExitTick(now);

    const trig = pitTriggerWirksam();
    // Variante 'double': das 4-Sekunden-Fenster laeuft ab. Wer in dieser Zeit nicht anhaelt,
    // faehrt durch - und dann ist die Boxengasse wieder aus, statt dass das Tempolimit
    // haengen bleibt.
    if (trig === 'double' && pitDoubleArmedUntil
        && now > pitDoubleArmedUntil && pitState === 'limited') {
      pitDoubleArmedUntil = 0;
      setPitState('off');
      showHudToast(t('BOXENGASSE VORBEI'));
      log('Boxengasse per doppeltem Ausdruck: nicht angehalten, Fenster abgelaufen.', 'info');
      return;
    }

    // v2.1.57: Spieler koennen auf BEIDEN Teilen der physischen Carrera Hybrid Boxengasse tanken:
    //  - 1. Pit-Teil (0x0E) UND 2. Pit-Teil (0x0F / 0x07)!
    //  - Durchfahren auf 0x0E ohne Stillstand loest keinen Fehlstopp aus; Mitlenken ('quer' / 'voll')
    //    pittet weiterhin NUR mit aktiviertem Pit-Limiter (pitState === 'limited').
    dashBoxRechtsPruefen(now);
    const inBucht = dashInBoxBucht();
    const inBoxTeil = dashInBox && !dashBoxStoppErledigt;
    const boxBerechtigt = inBucht && !dashBoxStoppErledigt;
    const stopped = Math.abs(physEngine.state.speedKmh) < PIT_STANDSTILL_KMH && throttleY < 0.1;

    if (inBoxTeil && stopped) {
      if (!dashBoxStandSeit) dashBoxStandSeit = now;
    } else {
      dashBoxStandSeit = 0;
    }

    const buchtMs = inBucht && dashBoxBuchtSeit ? (now - dashBoxBuchtSeit) : 0;
    const standBuchtMs = inBoxTeil && dashBoxStandSeit ? (now - dashBoxStandSeit) : 0;
    const fhJetzt = typeof fahrhilfeModusVon === 'function' ? fahrhilfeModusVon(typeof playerCar !== 'undefined' ? playerCar : null) : fahrhilfeModus;
    const boxVollEinHalt = trig === 'boxengasse' && inBoxTeil && !inBucht && mitlenkenAktiv()
      && fhJetzt === 'voll' && pitState === 'limited' && dashBoxCode === CODE_BOX_EIN
      && dashBoxCodeSeit && (now - dashBoxCodeSeit >= PIT_BOX_EIN_HALT_MS);

    // Im Mitlenken-/Selbstfahr-Modus ('quer' / 'voll', v2.1.34 / v2.1.54 / v2.1.57):
    //  - Pitten NUR wenn der Pit-Limiter aktiviert ist (pitState === 'limited')! Ohne Limiter wird KEIN
    //    automatischer Stopp ausgeloest (verhindert ungewolltes Pitten in jeder Runde).
    //  - Auf 0x0F (2. Pit-Teil) bei aktivem Pit-Limiter sofort in servicing + Gas sperren; auf 0x0E (1. Pit-Teil)
    //    sofort bei Stillstand (alle Modi) oder nach erkanntem Firmware-Halt in 'voll'.
    // Im normalen Lenkmodus ('aus'):
    //  - Mit Knopf: sofort bei Stillstand auf 1. (0x0E) oder 2. (0x0F) Pit-Teil; ohne Knopf: nach 220 ms Stillstand.
    const boxFirmwareHalt = trig === 'boxengasse' && mitlenkenAktiv()
      && ((boxBerechtigt && (pitState === 'limited' || stopped || buchtMs >= PIT_BOX_STAND_MS)) || boxVollEinHalt);
    const boxRcStand = trig === 'boxengasse' && inBoxTeil && !mitlenkenAktiv()
      && stopped && standBuchtMs >= PIT_BOX_STAND_MS;

    if (pitState === 'off' && pitLaneEnabled && trig === 'boxengasse'
        && boxRcStand && now >= pitRearmBlockedUntil) {
      pitBoxAutoAusgeloest = true;
      physEngine.state.speedKmh = 0;
      if (typeof physEngine.state.virtualSpeed === 'number') physEngine.state.virtualSpeed = 0;
      setPitState('servicing');
      return;
    }

    if (pitState === 'off') return;
    if (pitState === 'limited') boxLeitungTick();

    const effektivSteht = stopped || boxFirmwareHalt;
    const vfOrtOk = typeof vfBoxOrtOk !== 'function' || vfBoxOrtOk();
    const amOrt = (trig === 'offtrack' ? istAbseits()
                 : trig === 'boxengasse' ? inBoxTeil
                 : true) && vfOrtOk;
    if (pitState === 'limited' && effektivSteht && amOrt) {
      if (boxFirmwareHalt) {
        physEngine.state.speedKmh = 0;
        if (typeof physEngine.state.virtualSpeed === 'number') physEngine.state.virtualSpeed = 0;
      }
      setPitState('servicing');
      return;
    }
    if (pitState === 'limited' && stopped && !amOrt && !pitOrtGemeldet) {
      pitOrtGemeldet = true;
      const aufEinfahrt = trig === 'boxengasse' && dashInBox && !inBucht;
      showHudToast(pitOrtText(aufEinfahrt, trig === 'boxengasse' || !vfOrtOk));
      log(aufEinfahrt
          ? 'Boxenstopp abgelehnt: Auto steht auf 0x0E (Hauptspur/Einfahrt) statt in der 0x0F-Boxenbucht.'
          : trig === 'boxengasse'
            ? 'Boxenstopp angefordert, aber das Auto steht nicht in der Carrera Hybrid Boxenbucht (0x0F).'
            : 'Boxenstopp angefordert, aber das Auto steht auf der Bahn: der Service beginnt erst neben der Strecke.', 'info');
    }
    if (!stopped) pitOrtGemeldet = false;

    if (pitState === 'servicing') {
      // Im Mitlenken-Modus in der Carrera Hybrid Boxengasse haelt pitThrottleLock das Gas auf 0,
      // bis der Service fertig ist (pitReady). Danach beendet Gasgeben oder physisches Verlassen der Box
      // den Stopp und aktiviert die Ausfahrrampe gegen Firmware-Uebertempo.
      const boxMitlenkHalten = trig === 'boxengasse' && mitlenkenAktiv() && dashInBox && !pitReady;
      const boxVerlassen = trig === 'boxengasse' && !dashInBox;
      if (boxVerlassen || (!stopped && !boxMitlenkHalten && !(pitSpiel && !pitReady))) {
        if (trig === 'boxengasse') {
          if (dashInBox) dashBoxStoppErledigt = true;
          pitRearmBlockedUntil = Math.max(pitRearmBlockedUntil, now + PIT_BOX_REARM_MS);
          if (mitlenkenAktiv()) pitBoxExitStarten(now);
        }
        pitBoxAutoAusgeloest = false;
        setPitState('off');
        showHudToast(t('Boxengasse verlassen'));
        return;
      }
      if (pitSpiel) { pitSpielTick(dt); return; }
      const p = pitPlan || {};
      pitStandElapsed += dt;

      // --- refuel --- auf das GEWAEHLTE Ziel, nicht bis voll
      if (p.refuel && !pitDone.refuel) {
        const ziel = tankZielNorm(p.refuel);
        if (fuel >= ziel - 0.05) {
          // ABTANKEN GIBT ES NICHT. Steht der Tank schon ueber dem Ziel, ist die Arbeit
          // erledigt - ein negatives addFuel waere eine Pumpe, die absaugt, und die hat
          // kein Boxenstopp. Ohne diesen Zweig liefe der Stand rueckwaerts.
          pitDone.refuel = true;
          setPitLoop('fuel', false);
        } else {
          const addFuel = Math.min(ziel - fuel, PIT_FUEL_PER_SEC * dt);
          fuel += addFuel; pitFuelGained += addFuel; raceFuelRefuelPct += addFuel;
          if (fuel >= ziel - 0.05) {
            fuel = ziel; pitDone.refuel = true;
            setPitLoop('fuel', false); pitChimeFuel();
            showHudToast(ziel >= 100 ? `${t('Tank voll')}, ${fuelLiters(100)} l`
                                     : `${t('Getankt auf')} ${fuelLiters(ziel)} l`);
          }
        }
      }
      // --- repair --- non-linear, see repairRateAt()
      if (p.repair && !pitDone.repair) {
        const fixDamage = Math.min(damage, repairRateAt(damage) * dt);
        damage -= fixDamage; pitDamageRepaired += fixDamage;
        if (damage <= 0.05) { damage = 0; pitDone.repair = true;
                              setPitLoop('repair', false); pitChimeRepair();
                              showHudToast(t('Auto repariert')); }
      }
      // --- tyres --- a fixed job with a per-stop duration, and the rattle is its clock
      if (p.tyres && !pitDone.tyres) {
        pitTyreElapsed += dt;
        if (pitTyreElapsed >= pitTyreTarget) {
          pitDone.tyres = true; setPitLoop('wrench', false); pitChimeTyres();
          showHudToast(`${t('Reifen gewechselt')}, ${pitTyreElapsed.toFixed(1)} s`);
        }
      }
      // The pad keeps buzzing while anything is still being worked on.
      pitRumbleWhileWorking((p.refuel && !pitDone.refuel)
                            || (p.repair && !pitDone.repair)
                            || (p.tyres && !pitDone.tyres));
      // --- nothing to do: a flat standing time, so entering the pits still costs something
      if (pitPlanEmpty(p)) pitEmptyElapsed = pitStandElapsed;   // ab dem Halten, auch wenn erst im Stand alles abgewaehlt wurde

      const allDone = pitPlanEmpty(p)
        ? pitEmptyElapsed >= (pitNurStrafe ? ZEV_STRAFE_STAND_S : PIT_EMPTY_STOP_S)
        : (!p.refuel || pitDone.refuel) && (!p.tyres || pitDone.tyres) && (!p.repair || pitDone.repair);

      // Rammstrafe (v0.9.21): ZUSAETZLICH zur Arbeit im Stand, ab dem Moment, wo alles fertig ist.
      if (allDone && !pitReady) {
        if (pitStrafeBis === null) pitStrafeBis = pitStandElapsed + rammStrafeOffen(playerCar);
        if (pitStandElapsed >= pitStrafeBis) pitFertig();
      }

      refreshPitThrottleLock();
      pitBoard();
      updateDamageFuelUI();
      updatePitUI();
    }
  }

  // Fertig: dieselbe Stelle fuer beide Modi.
  function pitFertig() {
    pitReady = true;
    rammStrafeAbsitzen(playerCar);
    // Beim FERTIGWERDEN und nicht beim Einfahren: wer abbricht, hatte keinen Stopp.
    lapEventAkku.pit += 1;
    stopAllPitLoops();
    if (!boxFertig('p1')) pitChimeReady();   // v2.1.6: das Auto fällt von den Hebern (80j)
    padRumble(0.35, 0.2, 200, 'box');
    boxFertigSagen(1);
    log('Boxenstopp fertig.', 'info');
  }

  // ---- BOXEN-MINIGAME (experimentell) -------------------------------------------------
  //
  // BESTELLT: "Weiterer Pit-Modus (aktueller Modus als Standard, neuer Modus Minigame
  // [experimentell]). Wechselt alles, was simuliert wird und braucht dafuer die
  // vollstaendige Zeit. Vorher kann nicht losgefahren werden. Die Zeit kann reduziert
  // werden, wenn eine Reihe von Tasten gedrueckt werden ... Quadrat und Kreis. Eine
  // zufaellige Folge an 10 Knoepfen, die in der Mitte des Bildschirms eins nach dem anderen
  // angezeigt werden. Wenn ich nichts druecke, gehen sie automatisch weg, wenn die Zeit
  // abgelaufen ist." Ab Werk an (fuer den Nutzer zum Testen).
  //
  // DIE ZEIT T ist die laengste geplante Einzelarbeit, genau wie im Standardmodus, ohne die Sekunde Erholung am Ende.
  // Alles laeuft proportional zum Fortschritt p = (Standzeit + Bonus) / T. Die Knoepfe: siehe PIT_SPIEL_ANZAHL.
  // Nur Auto 1 - Spieler 2 und die Ghosts fahren ihre eigenen Stopps.
  // pitModus und pitSpiel stehen oben bei pitState (zeitliche Todeszone: setPitState liest
  // pitSpiel, und das darf nie vor seiner Deklaration laufen).
  function pitSpielAktiv() { return !!pitSpiel && pitState === 'servicing' && !pitReady; }
  // Was ab JETZT noch dauert, bis die Crew fertig ist (beim Start: alles). strafe: der offene Rest der Rammstrafe, ohne Angabe die ganze.
  // erhol: Sekunden je Arbeit, die in die Erholung am Ende fallen; am Anfang jeder Arbeit die ganze Sekunde.
  function pitSpielDauer(pl, strafe, erhol) {
    const e = erhol || pitSpielErhol(), crew = typeof karriereUpgrade === 'function' ? karriereUpgrade('crew') : 1;   // v1.5: Karriere-Upgrade Boxencrew (98l-karriere.js), ausserhalb der Karriere 1
    let t = 0;
    if (pl.tyres) t = Math.max(t, (pitTyreTarget - pitTyreElapsed) * crew - e.tyres);
    if (pl.refuel) t = Math.max(t, Math.max(0, tankZielNorm(pl.refuel) - fuel) / PIT_FUEL_PER_SEC * crew - e.refuel);
    if (pl.repair) {
      let d = damage, sek = 0;
      while (d > 0.05 && sek < 120) { d -= Math.max(0.01, repairRateAt(d)) * 0.05; sek += 0.05; }
      t = Math.max(t, sek * crew - e.repair);
    }
    const wenigstens = (pitPlanEmpty(pl) ? PIT_EMPTY_STOP_S : PIT_MANDATORY_STAND_S) - PIT_ERHOL_BASE - pitStandElapsed;
    return Math.max(wenigstens, t, 0.05) + (strafe === undefined ? rammStrafeOffen(playerCar) : strafe);
  }
  function pitSpielErhol() { return { tyres: PIT_ERHOL_BASE, refuel: PIT_ERHOL_BASE, repair: PIT_ERHOL_BASE }; }
  // Im Stand umgewaehlt: ab hier neu rechnen. Vorher stand die Dauer beim Halten fest und alles lief anteilig mit - eine spaet gewaehlte
  // Arbeit war fast geschenkt. Was getan ist, bleibt getan, auch die erspielte Zeit.
  function pitSpielNeuPlanen() {
    const sp = pitSpiel; if (!sp || sp.erholBis) return;
    const offen = 1 - Math.max(0, Math.min(1, (pitStandElapsed - sp.ab + sp.bonus) / sp.T));
    sp.strafe *= offen;
    for (const k of ['tyres', 'refuel', 'repair']) if (sp.plan[k]) sp.erhol[k] *= offen;   // anteilig wie die Arbeit selbst: Ab- und wieder Anwaehlen gewinnt keine Zeit
    sp.plan = Object.assign({}, pitPlan);
    sp.ab = pitStandElapsed; sp.bonus = 0; sp.fuel0 = fuel; sp.dmg0 = damage; sp.reif0 = pitTyreElapsed; sp.T = pitSpielDauer(pitPlan, sp.strafe, sp.erhol);
  }
  function pitSpielStart() {
    // v1.1.42 GEMELDET: "Es wird immer voll getankt, auch wenn ich ueber den Knopf eingestellt habe, dass
    // nicht getankt werden soll." Hier stand ein eigener Plan (Tanken voll, Reifen ja, immer) - das
    // Minigame ist der Standard-Boxenmodus, also galt die Wahl im Boxenschirm praktisch nie. Jetzt der
    // Plan aus der Boxengasse (bzw. makePitPlan aus der Vorwahl), nur auf das Moegliche beschraenkt.
    const basis = pitPlan || makePitPlan();
    pitPlan = {
      refuel: pitJobAvailable('refuel') && fuel < 99.5 ? tankZielNorm(basis.refuel) : 0,
      tyres: pitJobAvailable('tyres') && !!basis.tyres,
      repair: pitJobAvailable('repair') && !!basis.repair && damage > 0.05,
    };
    const T = pitSpielDauer(pitPlan);
    const folge = [];
    for (let i = 0; i < PIT_SPIEL_ANZAHL; i++) folge.push(Math.random() < 0.5 ? 'quad' : 'kreis');
    // BESTELLT: "the last button is always circle, otherwise I shift into rear gear". Der
    // letzte Knopf im Spiel ist immer Kreis, damit ein danach gedruecktes Quadrat (K) nicht
    // aus Versehen in den Rueckwaertsgang schaltet.
    if (folge.length) folge[folge.length - 1] = 'kreis';
    // ergebnis[k]: 'ok' | 'falsch' je gedruecktem Knopf; dranSeit: seit wann der aktuelle dran ist.
    pitSpiel = { T, bonus: 0, folge, ergebnis: [], reaktion: [], i: 0, fensterAb: 0, dranSeit: 0,
                 vorbei: false, treffer: 0, fehler: 0, erholBis: 0, fuel0: fuel, dmg0: damage, reif0: 0, ab: 0, strafe: rammStrafeOffen(playerCar), erhol: pitSpielErhol(), plan: Object.assign({}, pitPlan) };
    // Die Tipp-Flaechen nur ohne Gamepad (einmal beim Start, nicht je Bild).
    const el = $('pit-spiel');
    if (el) el.classList.toggle('ps-touch', !(typeof padsSortiert === 'function' && padsSortiert().length));
    showHudToast(t('Boxen-Minigame: Quadrat und Kreis!'));
    pitSpielMalen();
  }
  // welche: 'quad' | 'kreis'. true = die Taste gehoert dem Spiel (kein Schalten).
  function pitSpielTaste(welche) {
    if (!pitSpielAktiv()) return false;
    const sp = pitSpiel;
    // Vorbei (alle gedrueckt oder die Arbeit fertig): die Taste gehoert weiter dem Spiel, damit
    // ein spaeter Druck nicht schaltet, zaehlt aber nicht mehr.
    if (sp.vorbei || sp.i >= sp.folge.length) return true;
    if (pitStandElapsed < sp.fensterAb) return true;     // Prellschutz, siehe PIT_SPIEL_PAUSE
    const r = Math.max(0, pitStandElapsed - sp.dranSeit);
    const gut = welche === sp.folge[sp.i], arbeit = Math.max(0, sp.T - sp.strafe);   // eine Zeitstrafe laesst sich nicht wegspielen
    if (gut) {
      sp.bonus += PIT_SPIEL_BONUS * arbeit * Math.max(0, 1 - r / PIT_SPIEL_REAKTION);
      sp.treffer++;
    } else {
      sp.bonus -= PIT_SPIEL_STRAFE * arbeit;
      sp.fehler++;
    }
    sp.ergebnis[sp.i] = gut ? 'ok' : 'falsch';
    sp.reaktion.push(r);
    pitSpielTon(gut, sp.i);
    sp.i++;
    sp.fensterAb = pitStandElapsed + PIT_SPIEL_PAUSE;
    sp.dranSeit = pitStandElapsed;
    if (sp.i >= sp.folge.length) sp.vorbei = true;
    pitSpielMalen();
    return true;
  }
  // BESTELLT: "give positive and negative feedback noises for button presses". v1.3.62
  // ("+ Feedback-Ton", dumpf statt schrill): richtig zwei weiche Sinustoene, eine Quinte
  // aufwaerts, mit jedem Knopf einen Ganzton hoeher (wie seit v1.0.45, nur tiefer), der letzte
  // mit einem dritten Ton. Falsch ein tiefer, abfallender Dreieckston - ohne die scharfen
  // Obertoene des frueheren Rechtecks. playTone() schweigt, wenn der Ton aus ist.
  function pitSpielTon(gut, i) {
    if (boxSpielTon(gut, i)) return;   // v2.1.6: Werkzeug statt Sinustönen (80j)
    if (gut) {
      const f = 392 * Math.pow(2, (2 * i) / 12);
      playTone(f, 0.07, 'sine', 0.18);
      rennZeitTimeout(() => playTone(f * 1.5, 0.10, 'sine', 0.16), 55);
      if (i === PIT_SPIEL_ANZAHL - 1) rennZeitTimeout(() => playTone(f * 2, 0.16, 'sine', 0.14), 115);
    } else {
      playTone(165, 0.13, 'triangle', 0.24);
      rennZeitTimeout(() => playTone(123, 0.16, 'triangle', 0.22), 80);
    }
  }
  function pitSpielTick(dt) {
    const sp = pitSpiel, pl = pitPlan || {};
    pitStandElapsed += dt;
    // v1.3.62: kein Fenster mehr, das abliefe - der aktuelle Knopf wartet auf den Druck.
    const anteil = Math.min(1, (pitStandElapsed - sp.ab + sp.bonus) / sp.T);   // sp.ab: seit wann diese Rechnung gilt (pitSpielNeuPlanen)
    if (pl.refuel) {
      const neu = sp.fuel0 + (tankZielNorm(pl.refuel) - sp.fuel0) * anteil;
      if (neu > fuel) { pitFuelGained += neu - fuel; raceFuelRefuelPct += neu - fuel; fuel = neu; }
    }
    if (pl.repair) {
      const neu = sp.dmg0 * (1 - anteil);
      if (neu < damage) { pitDamageRepaired += damage - neu; damage = neu; }
    }
    if (pl.tyres) pitTyreElapsed = sp.reif0 + Math.max(0, anteil) * (pitTyreTarget - sp.reif0);
    pitRumbleWhileWorking(anteil < 1);
    if (anteil >= 1 && !pitReady) {
      pitDone = { refuel: true, tyres: true, repair: true };
      if (pl.repair) damage = 0;
      if (pl.refuel) fuel = Math.max(fuel, tankZielNorm(pl.refuel));
      // v1.0.45 BESTELLT: nach dem letzten Knopf mindestens 1 s Erholung, laenger je Fehler
      // (Strafzeit). Erst danach ist der Stopp vorbei und das Auto darf losfahren.
      if (!sp.erholBis) {
        sp.erholBis = Math.max(PIT_MANDATORY_STAND_S, pitStandElapsed + PIT_ERHOL_BASE + sp.fehler * PIT_ERHOL_PRO_FEHLER);
        setPitLoop('fuel', false); setPitLoop('repair', false);   // v2.1.6: getankt und repariert ist, nur die Freigabe fehlt noch
      }
      // Die Arbeit ist fertig: das Spiel endet, auch wenn nicht alle Knoepfe gedrueckt sind
      // (Deckel gegen Warten). Die Anzeige bleibt bis zum Losfahren stehen.
      sp.vorbei = true;
    }
    if (anteil >= 1 && !pitReady && sp.erholBis && pitStandElapsed >= sp.erholBis) {
      pitFertig();
      pitSpielMalen();      // blendet aus; sonst malt nur ein Druck (kein Zeitbalken mehr je Takt)
      log('Boxen-Minigame: ' + sp.treffer + ' von ' + PIT_SPIEL_ANZAHL + ' richtig, Reaktion '
          + sp.reaktion.map((x) => x.toFixed(2)).join('/') + ' s, '
          + pitStandElapsed.toFixed(1) + ' s statt ' + (sp.ab + sp.T + PIT_ERHOL_BASE).toFixed(1) + ' s.', 'info');
    }
    refreshPitThrottleLock();
    pitBoard();
    updateDamageFuelUI();
    updatePitUI();
  }
  // Sekunden bis zur Freigabe, mit Erholung (Anzeige im Cockpit). Bis 2.1.27 stand sie in der letzten Sekunde schon auf 0,0.
  function pitSpielRest() {
    const sp = pitSpiel; if (!sp) return 0;
    if (sp.erholBis) return Math.max(0, sp.erholBis - pitStandElapsed);
    return Math.max(PIT_MANDATORY_STAND_S - pitStandElapsed, Math.max(0, sp.T - (pitStandElapsed - sp.ab) - sp.bonus) + PIT_ERHOL_BASE + sp.fehler * PIT_ERHOL_PRO_FEHLER);
  }
  // Gemalt wird nur beim Start, bei jedem Druck und beim Ende - nichts davon im Takt.
  // v1.2.30: jeder Knopf hat seinen FESTEN Platz. v1.3.62: gedrueckte bleiben stehen, gruen
  // oder rot umrahmt; der aktuelle ist blau umrahmt, die kommenden gedaempft.
  function pitSpielMalen() {
    const el = $('pit-spiel');
    if (!el) return;
    const an = pitSpielAktiv();
    el.hidden = !an;
    if (!an) return;
    const sp = pitSpiel;
    el.querySelectorAll('.ps-slot').forEach((s, k) => {
      s.dataset.s = sp.folge[k] || '';
      s.dataset.zustand = sp.ergebnis[k] || (k === sp.i && !sp.vorbei ? 'jetzt' : 'kommt');
    });
  }
  if ($('pit-spiel-quad')) $('pit-spiel-quad').addEventListener('click', () => pitSpielTaste('quad'));
  if ($('pit-spiel-kreis')) $('pit-spiel-kreis').addEventListener('click', () => pitSpielTaste('kreis'));
  if ($('pit-modus')) {
    const modusLesen = () => { pitModus = $('pit-modus').value === 'standard' ? 'standard' : 'minigame'; };
    $('pit-modus').addEventListener('change', modusLesen);
    modusLesen();
  }
  if ($('pit-limiter-quer')) {
    const plqLesen = () => { pitLimiterQuer = !!$('pit-limiter-quer').checked; };
    $('pit-limiter-quer').addEventListener('change', plqLesen);
    plqLesen();
  }

  $('pit-enable').addEventListener('change', (e) => {
    pitLaneEnabled = e.target.checked;
    if (!pitLaneEnabled) {
      setPitState('off');
      for (const z of zusatzPlaetze()) boxEndeVon(z, 'abgebrochen');
    }
  });
  $('sector-count').addEventListener('change', (e) => {
    sectorCount = Math.max(1, parseInt(e.target.value, 10) || 1);
    sectorReset();
    sectorHistory = [];
    renderSectors();
    if (sectorCount > 1 && trackMode === 'on') {
      // Im Bahn-Modus bestimmt die Strecke die Sektorzahl: die Zahl der Start/Ziel-Kacheln
      // im Editor. Der manuelle Regler gilt dort nur fuer den Ausdruck-Modus.
      const imEditor = (typeof trackSektorAnzahl === 'function')
        ? trackSektorAnzahl(currentTrackTiles || []) : 1;
      if (imEditor > 1) {
        log('Bahn: ' + imEditor + ' Start/Ziel-Kacheln = ' + imEditor + ' Sektoren '
            + '(der Regler gilt hier nur fuer den Ausdruck-Modus).', 'info');
      } else {
        showHudToast('SEKTOREN BRAUCHEN DEN AUSDRUCK-MODUS');
        log('Sektoren sind auf ' + sectorCount + ' gestellt, aber die Leseart ist "Bahn". '
            + 'Lege mehrere Start/Ziel-Geraden im Editor an, oder schalte im Cockpit auf '
            + '"Ausdruck" um.', 'err');
      }
    } else {
      log('Sektoren: ' + (sectorCount <= 1 ? 'aus'
          : sectorCount + ' Ueberfahrten je Runde'), 'info');
    }
  });

  $('pit-trigger').addEventListener('change', (e) => {
    pitTrigger = e.target.value;
    // Beim Umschalten aufraeumen: ein halb erkanntes Paar oder ein laufendes Limit der
    // vorigen Variante haette sonst noch Wirkung, obwohl die Variante gewechselt hat.
    pitDoubleFirstAt = 0;
    pitDoubleArmedUntil = 0;
    if (pitState !== 'off') setPitState('off');
    for (const z of zusatzPlaetze()) { z.box.doppeltAb = 0; boxEndeVon(z, 'abgebrochen'); }
    // Die Zusatzoption gilt nur fuer 'double', also wird sie nur dort gezeigt. Ein
    // Ankreuzfeld, das in der gewaehlten Variante nichts bedeutet, ist eine Frage ohne
    // Antwort.
    const wrap = $('pit-double-lap-wrap');
    const wrapW = $('pit-double-window-wrap');
    // '' und nicht 'flex': die Zeile ist jetzt eine .opt-row und traegt ihr display
    // aus dem Stilblock. Ein festes 'flex' waere die dritte Stelle, an der dieses
    // Layout steht.
    if (wrap) wrap.style.display = pitTrigger === 'double' ? '' : 'none';
    if (wrapW) wrapW.style.display = pitTrigger === 'double' ? '' : 'none';
    log('Boxengasse: ' + (pitTrigger === 'anywhere' ? 'ueberall halten'
        : pitTrigger === 'boxengasse' ? 'Carrera Hybrid Boxengasse (0x0E / 0x0F)'
        : pitTrigger === 'offtrack' ? 'neben der Strecke (Byte 12 = 0x00)'
        : 'doppelter Start-Ausdruck, 2 Kontakte in ' + (PIT_DOUBLE_WINDOW_MS / 1000)
          + ' s bei mindestens ' + (PIT_DOUBLE_MIN_MS / 1000) + ' s Abstand'), 'info');
  });
  if ($('pit-double-laps')) {
    const pdl = () => { pitDoubleRunden = $('pit-double-laps').value === '0' ? 0 : 1; };
    pdl();
    $('pit-double-laps').addEventListener('change', pdl);
  }
  // Das Fenster des doppelten Ausdrucks: der Slider steht in Sekunden, das Paar rechnet in
  // Millisekunden. Anfangs- und Laufzeitwert aus dem Markup, wie bei den anderen Schaltern.
  const pwd = $('setting-pit-double-window');
  if (pwd) {
    const pwdVal = $('setting-pit-double-window-val');
    const pwdAnwenden = () => {
      PIT_DOUBLE_WINDOW_MS = Math.round(parseFloat(pwd.value)) * 1000;
      if (pwdVal) pwdVal.textContent = pwd.value + ' s';
    };
    pwdAnwenden();
    pwd.addEventListener('input', pwdAnwenden);
    pwd.addEventListener('change', pwdAnwenden);
  }
  // Beim Laden verstecken, weil die Vorgabe 'anywhere' ist.
  if ($('pit-double-lap-wrap')) $('pit-double-lap-wrap').style.display = 'none';
  if ($('pit-double-window-wrap')) $('pit-double-window-wrap').style.display = 'none';

  // HIER STAND DER LESER FUER pit-marker-code, das Eingabefeld des Boxengassen-Ausloesecodes.
  // Er ist mit der Karte heraus (siehe den auskommentierten Block in 00-index.head.html),
  // und zwar GELOESCHT und nicht mit einer Wache stehengelassen: ein Leser fuer ein Element,
  // das es nicht gibt, ist toter Code, und der Element-Pruefer im Build meldet ihn zu Recht.
  //
  // Was mit der Karte zurueckkommen muss, damit man es nicht neu herleiten muss: ein
  // change-Leser auf dem Feld, der den Text als Hex (0x..) oder Dezimal liest, auf 0..255
  // pruefte, pitMarkerCode setzte und das Feld auf die Hex-Schreibweise normalisierte -
  // bei ungueltiger Eingabe zurueck auf den letzten gueltigen Wert. pitMarkerCode selbst
  // bleibt hier stehen: es ist null, und null vergleicht sich gegen keinen Code, also ist
  // die Boxengasse per eigenem Muster damit sauber aus.

  // ---- Das Schild auf dem Tacho ----
  //
  // Drei Zustaende und nur drei: es wird gearbeitet, es ist gerade fertig geworden, oder
  // das Schild ist weg. Die eine Sekunde GO haengt an einem Zeitpunkt und nicht an einem
  // Zaehler, damit sie auch stimmt, wenn zwischendurch ein Bild ausgelassen wird.
  let pitGoUntil = 0;

  function pitBoard() {
    const el = $('race-board');
    if (!el) return;
    const arbeitet = pitState === 'servicing' && !pitReady;
    if (arbeitet) {
      // Solange noch etwas offen ist. pitReady ist genau dann wahr, wenn Tank, Reifen und
      // Schaden alle abgehakt sind, also braucht es hier keine zweite Bedingung.
      pitGoUntil = 0;
      el.className = 'gt3-board on pit';
      el.textContent = 'PIT';
      return;
    }
    if (pitState === 'servicing' && pitReady) {
      // Erst beim Umschlag den Zeitpunkt setzen, nicht bei jedem Durchlauf: sonst wuerde
      // das GO stehen bleiben, solange das Auto in der Box wartet.
      if (boxAmpel(1) === 'rot') { pitGoUntil = 0; el.className = 'gt3-board on halt'; el.textContent = 'STOP'; return; }   // v2.1.29: ein Auto kommt
      if (!pitGoUntil) pitGoUntil = rennZeitJetzt() + 1000;
    }
    if (pitGoUntil && rennZeitJetzt() < pitGoUntil) {
      el.className = 'gt3-board on go';
      el.textContent = 'GO';
      return;
    }
    el.className = 'gt3-board';
    el.textContent = '';
  }
  // Eigener Takt, weil die Sekunde GO auch dann ablaufen muss, wenn der Boxenzustand sich
  // nicht mehr aendert - die Schleife oben laeuft nur waehrend des Service.
  setInterval(pitBoard, 120);

  // What is happening RIGHT NOW, task by task, with a tick for the finished ones. The old
  // text only said how much fuel and repair had accumulated, which does not answer
  // "what is left".
  // pitTaskText() stand hier und baute den Boxen-Fortschritt als Text. Ihr Abnehmer war
  // #dash-pit, ein Element der entfernten alten Karte - und mit ihm ging der einzige Aufrufer.
  // Der Rumpf wurde damals entfernt, der Textbauer blieb stehen: eine halbe Entfernung, und
  // eine Funktion ohne Aufrufer sieht bei der naechsten Durchsicht aus wie etwas, das jemand
  // braucht. Der Boxenzustand steht heute im Streifen unter dem Tacho, gezeichnet von
  // updateRaceScreen().
  // Der Rumpf schrieb in #dash-pit, ein Element der entfernten alten Karte, und war damit
  // bis auf updatePitTiles() vollstaendig wirkungslos. Der Name bleibt, weil er an einem
  // Dutzend Stellen gerufen wird und "die Boxen-Anzeige auffrischen" weiter die richtige
  // Beschreibung ist - der Boxenzustand steht heute im Streifen unter dem Tacho und im
  // Banner, gezeichnet von updateRaceScreen().
  function updatePitUI() {
    updatePitTiles();
  }

  // ---- Simulated game layer: fuel, damage/crash detection, pit stop ----
  // None of this reflects real car telemetry: the real car has no fuel gauge and no
  // confirmed damage sensor. Crash detection is a magnitude-based heuristic on notify
  // bytes 1/3 (their real meaning is unconfirmed — see BTSR tab) — "something jolted",
  // not a validated impact reading.
  let fuel = 100;
  let damage = 0;
  // ---- DER ERKENNUNGSZUSTAND, JE AUTO ------------------------------------------------
  //
  // Hier standen vier Modulgroessen: crashRollingAvg1/3, lastCrashTime und abseitsBis.
  // Gepruefft habe ich, wer sie ausser detectCrash() liest - niemand im Betrieb, nur ein
  // Selbsttest, der sie sichert und zuruecklegt. Damit war der Umbau auf einen Satz je Auto
  // billig, und er ist die richtige Form: die Alternative waere ein zweiter Detektor
  // gewesen, und zwei Kopien derselben Schwellenlogik laufen auseinander.
  //
  // Der Schluessel ist die Spielernummer und nicht das Auto selbst: die Erkennung haengt am
  // SPIELER (Auto 1 ist immer playerCar), und ein Auto, das die Rolle wechselt, soll nicht
  // seinen halb gefuellten Mittelwert mitnehmen.
  const crashLage = {
    1: { avg1: null, avg3: null, letzter: 0, gnadeBis: 0 },
    2: { avg1: null, avg3: null, letzter: 0, gnadeBis: 0 },
    3: { avg1: null, avg3: null, letzter: 0, gnadeBis: 0 },
    4: { avg1: null, avg3: null, letzter: 0, gnadeBis: 0 },
  };
  function crashLageVon(wer) {
    if (wer >= 1 && !crashLage[wer]) crashLage[wer] = { avg1: null, avg3: null, letzter: 0, gnadeBis: 0 };
    return crashLage[wer] || crashLage[1];
  }
  // Ereignisse JE RUNDE, fuer den Rundenzeit-Plot. raceLapEvents[i] gehoert zu
  // raceLapTimes[i] - die Rundennummer ist der Index, genau wie dort, und sie zweimal zu
  // fuehren waere die Gelegenheit, dass sie auseinanderlaufen.
  //
  // Strafen stehen hier NICHT: die einzige im Modell ist die Zeitstrafe fuer verpasste
  // Pflichtstopps, und die wird am Rennende vergeben. Sie an eine Runde zu haengen waere
  // eine erfundene Angabe.
  let raceLapEvents = [];
  let lapEventAkku = { pit: 0, crash: 0 };
  let fuelLastTickTime = null;
  // Which end took the hit, and whether that end's lights still work. The protocol has
  // exactly two light bits - LIGHT_HEAD for the headlights and LIGHT_BRAKE for the rear -
  // so front against rear is expressible on the real car, while left against right is not.
  // Above the damage threshold the affected bit is masked out in buildCommandPacket, so the
  // car really stops switching that light rather than only the display pretending.
  const LIGHT_DEAD_DAMAGE = 50;
  const lightDamage = { front: false, rear: false };

  // ---- UND DER SCHADEN VON AUTO 2 ----------------------------------------------------
  //
  // `damage` und `lightDamage` bleiben Auto 1: 68 bzw. 16 Fundstellen, daran haengen die
  // Anzeige, der Schadensbalken, die Boxenreparatur, die Ansagen und das Rennergebnis.
  // Auto 2 bekommt einen eigenen Satz derselben zwei Groessen - dieselbe Bauform wie beim
  // Abseits in 50-drive.js und mit derselben Begruendung: ein dritter Spieler waere der
  // Moment, in dem daraus ein Datensatz je Auto wird.
  //
  // Was Auto 2 damit HAT: Crasherkennung, Schadensfortschritt, Tempoverlust beim Aufprall,
  // Leistungsverlust mit dem Schaden, Notlauf ab 100 Prozent, ausgefallene Lampen.
  // Was es NICHT hat: eine Reparatur, denn die gibt es nur in der Boxengasse, und die
  // Boxen-Zustandsmaschine hat 27 Groessen und 633 Fundstellen. Zuruecksetzen geht ueber
  // den Rennstart und ueber die Taste R.
  const schadenZwei = { wert: 0, licht: { front: false, rear: false } };

  // ---- UND DER TANK VON AUTO 2 -------------------------------------------------------
  //
  // Dieselbe Bauform wie beim Schaden und beim Abseits. `stand` ist Prozent wie `fuel`,
  // damit die Zahlen vergleichbar sind und nicht nur gleich heissen.
  //
  // Was Auto 2 damit HAT: Verbrauch nach Gas und Zeit, Tankgewicht in der Fahrphysik, die
  // Warnstufen als Meldung, den Deckel des leeren Tanks und dessen Rampe.
  // Was es NICHT hat: das Nachtanken. Das gibt es nur in der Boxengasse, und deren
  // Zustandsmaschine hat 27 Groessen und 633 Fundstellen - ein zweites Nachtanken ist ein
  // eigenes Vorhaben und kein Anhang. Vollgetankt wird ueber den Ruecksetzknopf, die
  // Taste R und den Rennstart.
  const tankZwei = { stand: 100, cut: 1, letzterTick: null };

  function tankFuellenVon(z, prozent) {
    z.tank.stand = Math.max(0, Math.min(100, prozent === undefined ? 100 : prozent));
    z.tank.cut = 1;
  }
  function tankZweiFuellen(prozent) { tankFuellenVon(zusatzPlatz(2), prozent); }

  // Wessen Lampenschaden gilt fuer die Pakete DIESES Autos?
  //
  // ---- EIN ECHTER FEHLER, BEIM ZWEI-SPIELER-UMBAU GEFUNDEN --------------------------
  //
  // buildCommandPacket() maskiert kaputte Lampen "an der einen Stelle, durch die jedes
  // Paket geht" - und las dabei das globale lightDamage. Folge, unabhaengig vom
  // Zwei-Spieler-Modus: sobald das FAHRERAUTO ueber 50 Prozent Schaden hatte, flackerten
  // die Scheinwerfer ALLER Ghosts mit. Das ist nicht erwuenscht, es war nur nie aufgefallen,
  // weil Schaden und Ghosts selten zusammen gefahren wurden.
  //
  // Die Maske bleibt, wo sie ist - das Argument dort ist richtig. Sie fragt nur nicht mehr
  // eine globale Groesse, sondern das Auto.
  const KEIN_LICHTSCHADEN = { front: false, rear: false };
  function lichtSchadenVon(car) {
    if (!car) return KEIN_LICHTSCHADEN;
    const derby = typeof derbyLicht === 'function' ? derbyLicht(car) : null;
    if (derby) return derby;
    if (typeof playerCar !== 'undefined' && car === playerCar) return lightDamage;
    const nr = spielerNrVon(car);
    if (nr >= 2) return zusatzPlatz(nr).schaden.licht;
    return KEIN_LICHTSCHADEN;
  }

  // Der Schadenswert je Spieler, fuer alles, was ihn nur LIEST.
  function schadenVon(wer) { return wer >= 2 ? zusatzPlatz(wer).schaden.wert : damage; }

  // ====================================================================================
  // DER BOXENSTOPP VON AUTO 2
  // ====================================================================================
  //
  // ABSICHTLICH SCHMAL, und diesmal ist die Begruendung eine gezaehlte: die
  // Zustandsmaschine von Auto 1 hat 27 modulweite Groessen und 633 Fundstellen. Sie traegt
  // die Vorwahl im Boxenschirm, drei Ausloesearten, das Ausfahrtmuster, den
  // Nachlauf-Wecker, vier Tonschleifen, den Reifenwechsel mit gewuerfelter Dauer, das
  // Rad-Abnehmen, die Doppelrunden-Regel und die Rennstatistik. Sie zu verdoppeln waere
  // ein eigenes Vorhaben - und eine halb verdoppelte Zustandsmaschine ist schlimmer als
  // eine schmale eigene, weil man ihr ansieht, dass sie vollstaendig sein wollte.
  //
  // WAS AUTO 2 BEKOMMT, und es ist genau das, was den Modus fair macht: tanken, reparieren und Reifen wechseln, mit denselben Raten und
  // Zeiten wie Auto 1 (PIT_FUEL_PER_SEC, repairRateAt, PIT_TYRE_CHANGE_S). Mischung und Tankziel waehlt jeder an seinem Pad.
  //
  // WAS ES NICHT BEKOMMT: Vorwahl auf dem Boxenschirm, Minigame, den doppelten Ausdruck als Ausloeser (er liest die Runden von Auto 1).
  //
  // WO ES HALTEN DARF UND WER ES HAELT (28.12.2026). BESTELLT: "pruef die Implementierung des Pitstops in verschiedenen Varianten mit dem
  // Pitstop Bahnelement". Gefunden: Auto 2 bis 4 bekamen ihren Service ueberall, auch mit eingebauter Boxengasse; der Reifenwechsel kostete
  // sie keine Zeit, dafuer standen sie immer mindestens 5 s; und mit Fahrhilfe (die Firmware haelt das Auto in der Bucht an und faehrt von
  // selbst wieder los) begann ihr Stopp nicht. Jetzt gelten die Regeln von Auto 1 (pitLaneTick) fuer alle.
  //
  // DER TEMPODECKEL MUSS EIN EIGENER SEIN: der von Auto 1 laeuft ueber topSpeedScale in
  // sendControlValue(), und diesen Weg nimmt Auto 2 gar nicht (es geht ueber writeToCar,
  // wie ein Ghost). Das ist kein Mangel, sondern die Folge des einen Sendetakts - und es
  // heisst umgekehrt auch, dass das Boxenlimit von Auto 1 Auto 2 nicht ausbremst.
  const boxZwei = { lage: 'aus', standS: 0, getankt: 0, repariert: 0,
                    fertig: false, tankFertig: false, reparaturFertig: false,
                    letzterTick: null, gemeldet: false,
                    drin: false, buchtSeit: 0, buchtK: -1, code: 0, codeSeit: 0, pending: null, seen: 0, zaehler: null,
                    stehtSeit: 0, fremd: 0, erledigt: false, sperreBis: 0, exitAb: 0, reifenS: 0, reifenFertig: false, leer: false, ortGemeldet: false };

  function boxZweiLage() { return boxZwei.lage; }
  function boxZweiFertig() { return boxZwei.fertig; }

  // Der Kachelcode DIESES Autos: 0x0e = Einfahrt (und Hauptspur daneben), 0x0f/0x07 = Bucht. 0x00 und 0xff heissen "Sensor dunkel" und
  // zaehlen nicht; heraus ist es erst nach zwei Takten auf einer anderen Kachel. 2-Paket-Entprellung wie bei Spieler 1 (dashBoxCodePruefen).
  function boxKachelTakt(z, now) {
    const B = z.box, c = z.car ? z.car.tileCode : undefined;
    if (!z.car || pitTriggerWirksam() !== 'boxengasse') {
      B.drin = false; B.buchtSeit = 0; B.buchtK = -1; B.erledigt = false;
      B.code = 0; B.codeSeit = 0; B.pending = null; B.seen = 0;
      return;
    }
    if (c === undefined || c === null || c === 0xff || c === TILE_OFFTRACK) return;
    if (isBoxCode(c)) {
      B.fremd = 0;
      if (c !== B.pending) { B.pending = c; B.seen = 1; return; }
      if (++B.seen < 2) return;
      if (typeof trackBoxLiveMelden === 'function' && typeof isCarreraBoxCode === 'function' && isCarreraBoxCode(c)) {
        const idxLive = (z.car.ghost && z.car.ghost.tileIndex !== null && z.car.ghost.tileIndex !== undefined)
          ? z.car.ghost.tileIndex : null;
        if (idxLive !== null) trackBoxLiveMelden(idxLive);
      }
      const neu = !B.drin;
      const cnt = z.car.tileCount;
      if (neu || B.code !== c || (cnt !== undefined && cnt !== null && cnt !== B.zaehler)) B.codeSeit = now;
      B.code = c; B.zaehler = cnt;
      B.drin = true;
      if (c === CODE_BOX_EIN) { B.buchtSeit = 0; if (!(B.buchtK >= 0)) B.buchtK = boxHier(z.car); }
      else if (!B.buchtSeit) { B.buchtSeit = now; B.buchtK = boxHier(z.car); }
      if (B.buchtSeit && !B.tempoGeprueft && now - B.buchtSeit >= 80) { B.tempoGeprueft = true; boxTempoPruefen(z.nr); }   // ein einzelner Fehlleser zaehlt nicht
    } else if (++B.fremd >= 2) {
      B.drin = false; B.buchtSeit = 0; B.buchtK = -1; B.erledigt = false; B.tempoGeprueft = false;
      B.code = 0; B.codeSeit = 0; B.pending = null; B.seen = 0;
    }
  }
  // Geteilter Bildschirm in der virtuellen Fahrt: Spieler 2 hat dort kein echtes Auto.
  function boxSplit(z) { return z.nr === 2 && typeof VF !== 'undefined' && !!VF && VF.aktiv && !!VF.p2; }
  // Darf hier der Service beginnen? Dieselbe Regel wie amOrt bei Auto 1 (v2.1.57: 1. Pit-Teil 0x0E UND 2. Pit-Teil 0x0F).
  function boxOrtVon(z) {
    if (boxSplit(z)) return !VF.boxN || !!VF.p2.inBox;
    const wo = pitTriggerWirksam();
    return !z.car || (wo === 'boxengasse' ? !!(z.box.drin && !z.box.erledigt) : wo === 'offtrack' ? !!z.abseits.aktiv : true);
  }
  function pitOrtText(aufEinfahrt, gasse) { return aufEinfahrt ? t('In die Boxenbucht rechts fahren') : gasse ? t('In die Boxengasse fahren') : t('NEBEN DIE STRECKE FAHREN'); }
  // Mit Fahrhilfe haelt die Firmware das Auto in der Bucht an (und wuerde es von selbst wieder losschicken).
  function boxFirmwareVon(z) { return !!z.car && !!z.box.buchtSeit && mitlenkenAktiv(z.car); }
  // Raeder ab, oder die Firmware wartet auf die Freigabe: kein Gas.
  function boxGesperrtVon(z) { const B = z.box; return B.lage === 'service' && !B.fertig && ((B.reifenS > 0 && !B.reifenFertig) || boxFirmwareVon(z)); }
  // Der Tempodeckel des Stopps, danach mit Fahrhilfe die Ausfahrrampe wie bei Auto 1 (pitBoxExitThrottleDeckel).
  function boxDeckelVon(z) {
    const B = z.box;
    if (B.lage !== 'aus') {
      const wo = B.lage === 'angefordert' ? pitTriggerWirksam() : '';
      return boxGesperrtVon(z) ? 0 : wo === 'double' ? PIT_DOUBLE_SPEED_FACTOR : wo === 'boxengasse' && z.car && mitlenkenAktiv(z.car) ? Math.max(PIT_SPEED_FACTOR, PIT_BOX_ANFAHRT_LIMIT) : PIT_SPEED_FACTOR;
    }
    if (!B.exitAb) return 1;
    const p = Math.max(0, rennZeitJetzt() - B.exitAb) / PIT_BOX_EXIT_RAMPE_MS;
    if (p >= 1) { B.exitAb = 0; return 1; }
    return PIT_BOX_EXIT_MIN_THR + (1 - PIT_BOX_EXIT_MIN_THR) * p;
  }
  // Fuer Auto 2 unter altem Namen (Pruefstand, Selbsttest).
  function boxZweiDeckel() { return boxDeckelVon(zusatzPlatz(2)); }

  // ---- MEHRERE AUTOS, EINE BUCHT (28.12.2026) ----
  // NPCs fuehren Buch ueber ihre Plaetze (pitPlaetze, 90-ghosts.js), Spieler nicht: beide konnten gleichzeitig hinein.
  // Die naechste Bucht in Fahrtrichtung ab diesem Auto, als Kachelnummer (-1: keine im Layout).
  function boxNaechste(car) {
    const bi = pitBoxIndizes(), n = currentTrackTiles ? currentTrackTiles.length : 0, k = car && car.ghost ? car.ghost.tileIndex : null;
    if (!bi.length) return -1;
    return k === null || k === undefined ? bi[0] : bi.reduce((a, b) => ((b - k + n) % n < (a - k + n) % n ? b : a));
  }
  // Zu welcher Bucht gehoert der Ort dieses Autos? Zur naechstgelegenen, im Zweifel zur gerade passierten. Gemerkt wird sie beim Hineinfahren
  // (buchtK, dashBoxBuchtK): beim Losfahren zaehlt der Ort schon weiter, waehrend der Kachelcode noch die Bucht meldet.
  function boxHier(car) {
    const bi = pitBoxIndizes(), n = currentTrackTiles ? currentTrackTiles.length : 0, k = car && car.ghost ? car.ghost.tileIndex : null;
    if (!bi.length) return -1;
    if (k === null || k === undefined) return bi[0];
    const fern = (b) => Math.min((k - b + n) % n, (b - k + n) % n + 0.5);
    return bi.reduce((a, b) => (fern(b) < fern(a) ? b : a));
  }
  // In welcher Bucht steht Spieler nr (-1: in keiner)? Waehrend des Service bleibt er darin, auch wenn der Kachelcode kurz flackert.
  function boxStehtIn(nr) {
    if (nr === 1) return pitState === 'servicing' || dashInBoxBucht() ? (dashBoxBuchtK >= 0 ? dashBoxBuchtK : boxHier(playerCar)) : -1;
    const z = zusatzPlatz(nr);
    return z && z.car && (z.box.lage === 'service' || z.box.buchtSeit) ? (z.box.buchtK >= 0 ? z.box.buchtK : boxHier(z.car)) : -1;
  }
  // Wer steht in Bucht k (ausser Spieler nr)? Name oder ''.
  const BOX_ROLLT_KMH = 0.8;   // ab hier faehrt ein NPC wirklich hinaus und macht den Platz frei
  function boxBelegtVon(k, nr) {
    if (pitTriggerWirksam() !== 'boxengasse') return '';
    pitPlaetzeAufraeumen();
    for (const c of pitPlaetze) if (c && ['box_einfahrt', 'halt', 'stand'].includes(c.ghost.pit.phase) && pitKachelFuer(c.ghost.pit.platz) === k) return garageLabel(c);
    // Ein NPC, der nach seinem Stopp erst anrollt, steht noch im Weg (probes/box_zwei.py: der naechste kam sonst bis auf 10 cm heran).
    const raus = garage.find((c) => c && !spielerNrVon(c) && c.ghost && c.ghost.engine && c.ghost.tileIndex === k && (c.tileCode === CODE_BOX_BUCHT || c.tileCode === CODE_PIT) && Math.abs(c.ghost.engine.state.speedKmh || 0) < BOX_ROLLT_KMH);
    if (raus) return garageLabel(raus);
    if (nr !== 1 && boxStehtIn(1) === k) return 'P1';
    const z = zusatzPlaetze().find((x) => x.nr !== nr && boxStehtIn(x.nr) === k);
    return z ? 'P' + z.nr : '';
  }
  // Will ein Spieler in Bucht k, oder steht er schon darin? Dann bleibt der NPC draussen (pitPlatzSuchen, pitTick).
  function boxSpielerAn(k) {
    if (pitTriggerWirksam() !== 'boxengasse') return false;
    if (boxStehtIn(1) === k || zusatzPlaetze().some((z) => boxStehtIn(z.nr) === k)) return true;
    boxVergeben();
    return Object.keys(boxLeitung).some((nr) => boxLeitung[nr].ziel === k);
  }

  // ---- ZU SCHNELL IN DER BOXENGASSE (v2.1.29) ----
  // BESTELLT ("Vorschlaege: nicht 1.1, aber alle anderen unter 1."), Vorschlag 1.6: "Zu schnell in der Boxengasse gibt eine Zeitstrafe". Geprueft wird
  // einmal je Besuch, bei der Einfahrt in die Bucht: mehr als ein Viertel ueber dem Boxenlimit, auf dem Tacho also ab 100 km/h. Wer den Boxenknopf
  // vorher drueckt, wird vom Limiter gebremst (auch mit Fahrhilfe, 90 km/h) und bekommt nie eine. Abgesessen wird sie wie die Rammstrafe: im selben
  // Stopp laenger stehen, wer durchfaehrt beim naechsten, nach dem Ziel zaehlt sie zur Zeit (racePenaltyMs).
  const PIT_TEMPO_TOLERANZ = 1.25;
  function boxTempoStrafeS() { const el = $('race-pit-tempo'), v = el ? parseFloat(el.value) : 5; return Number.isFinite(v) ? v : 5; }
  function boxTempoPruefen(nr) {
    const z = nr > 1 ? zusatzPlatz(nr) : null, m = z ? z.motor : physEngine, s = boxTempoStrafeS(), v = Math.abs(m.state.speedKmh || 0);
    const rennen = raceState === 'racing' || raceState === 'finishing' || (VF.aktiv && !VF.rennenEnde && (VF.modus === 'laps' || VF.modus === 'endurance'));
    if (!(s > 0) || !rennen || raceFormationLap || !(z ? spielerPhysikAn(z) : physicsEnabled) || v <= m.config.topSpeedKmh * PIT_SPEED_FACTOR * PIT_TEMPO_TOLERANZ) return false;
    const e = rammEintrag(z ? z.car || z : playerCar), P = nr > 1 ? 'P' + nr + ': ' : '';
    e.offen += s; e.tempo = (e.tempo || 0) + s;
    rennEreignisStrafe(nr, s);
    showHudToast(P + t('Zu schnell in der Boxengasse') + ': ' + Math.round(v * TACHO_SCALE) + ' km/h, +' + s + ' s');
    padRumble(0.5, 0.3, 250, 'box', nr);
    log(P + 'zu schnell in der Boxengasse (' + Math.round(v * TACHO_SCALE) + ' km/h), ' + s + ' s Strafe beim Boxenstopp.', 'err');
    return true;
  }

  // ---- AMPEL BEIM LOSFAHREN (v2.1.29) ----
  // BESTELLT (Vorschlag 1.6): "eine kleine Ampel zeigt, ob beim Losfahren jemand kommt." Rot ("STOP" auf dem Boxenschild), solange ein anderes Auto
  // auf der Hauptspur neben der Box ist oder sie in BOX_AMPEL_MS erreicht, gerechnet aus seinem Ort und der Zeit seiner letzten Teile. Sie zeigt nur
  // an, losfahren geht trotzdem. Nur am echten Boxenelement: virtuelle Boxengassen haben ihre Ampel an der Ausfahrt (60k3-boxenampel.js).
  const BOX_AMPEL_MS = 1500, BOX_AMPEL_NACH_MS = 250;
  var boxAmpelRot = {};
  // null = keine Ampel (kein Boxenelement, Auto nicht in der Bucht), '' = frei, sonst der Name des Autos, das kommt.
  function boxVerkehr(nr) {
    const k = pitTriggerWirksam() === 'boxengasse' ? boxStehtIn(nr) : -1, n = currentTrackTiles ? currentTrackTiles.length : 0, now = rennZeitJetzt();
    if (k < 0 || n < 3) return null;
    const ich = nr === 1 ? playerCar : zusatzPlatz(nr).car;
    const c = garage.find((x) => {
      const g = x && x !== ich ? x.ghost : null, i = g ? g.tileIndex : null;
      if (i === null || i === undefined || !g.tileStart) return false;
      const teil = Math.max(150, Math.min(1500, g.tileRing && g.tileRing.length ? Math.min.apply(null, g.tileRing) : 800)), seit = now - g.tileStart, d = (k - i + n) % n;
      if (seit > Math.max(1200, teil * 2.5)) return false;   // steht oder ist weg
      return d === 0 ? x.tileCode !== CODE_BOX_BUCHT && x.tileCode !== CODE_PIT : d * teil - seit < BOX_AMPEL_MS;
    });
    const R = boxAmpelRot[nr] || (boxAmpelRot[nr] = { bis: 0, wer: '', rot: false, mal: 0 });
    if (c) { R.bis = now + BOX_AMPEL_NACH_MS; R.wer = garageLabel(c); }
    return now < R.bis ? R.wer : '';
  }
  // Nach dem Service: 'rot', 'gruen' oder null. Springt sie auf Gruen, sagt sie es (Hinweis und Rumpeln, hoechstens dreimal je Stopp).
  function boxAmpel(nr) {
    const wer = boxVerkehr(nr), R = boxAmpelRot[nr];
    if (wer === null) return null;
    if (wer) { R.rot = true; return 'rot'; }
    if (R.rot) {
      R.rot = false;
      if (++R.mal <= 3) { showHudToast((nr > 1 ? 'P' + nr + ': ' : '') + t('Frei, losfahren!')); padRumble(0.35, 0.2, 200, 'box', nr); }
    }
    return 'gruen';
  }
  function boxFertigZeile(nr) { return (boxVerkehr(nr) ? t('P{n} Boxenstopp: fertig, aber Auto kommt') : t('P{n} Boxenstopp: fertig, losfahren!')).replace('{n}', nr); }
  function boxFertigSagen(nr) {
    delete boxAmpelRot[nr];
    showHudToast((nr > 1 ? 'P' + nr + ': ' : '') + (boxAmpel(nr) === 'rot' ? t('Fertig, aber Auto kommt') : t('Fertig, losfahren!')));
  }

  // ---- WER FAEHRT IN WELCHE BOX (v2.1.29) ----
  // BESTELLT ("Vorschlaege: nicht 1.1, aber alle anderen unter 1."), Vorschlag 1.3: "freie Box vorschlagen ("Box 2 ist frei") und bei zwei
  // besetzten eine Warteschlange statt "Box belegt, naechste Runde"". Wer zuerst fragt, bekommt zuerst: die naechste freie Bucht in
  // Fahrtrichtung, moeglichst keine, auf die gerade ein NPC zufaehrt. Sie bleibt seine, bis jemand anders darin steht oder er an ihr vorbei ist.
  // Ist keine frei, wartet er (ziel -1; platz 1 = der Naechste), sein Boxenwunsch bleibt an. NPCs bekommen nur, was uebrig ist (boxSpielerAn).
  // Eintraege: Spielernummer -> { ziel: Kachel der Bucht oder -1, platz, weg: Teile bis dorthin, gesagt: letzter gemeldeter Stand }.
  var boxLeitung = {}, boxLeitungAb = 0, boxLeitungRedet = 0;
  function boxWuensche() {
    const l = zusatzPlaetze().filter((z) => z.car && z.box.lage === 'angefordert').map((z) => ({ nr: z.nr, car: z.car, ab: z.box.wunschAb || 0 }));
    if (pitState === 'limited' && playerCar) l.push({ nr: 1, car: playerCar, ab: pitWunschAb });
    return l.sort((a, b) => a.ab - b.ab || a.nr - b.nr);
  }
  // Wieviele Teile sind es noch bis Bucht k (0 = auf ihrem Teil, auch ohne bekannten Ort)?
  function boxWeg(car, k) {
    const h = car && car.ghost ? car.ghost.tileIndex : null, n = currentTrackTiles ? currentTrackTiles.length : 0;
    return h === null || h === undefined || !n ? 0 : (k - h + n) % n;
  }
  function boxVergeben() {
    const L = boxLeitung, bi = pitTriggerWirksam() === 'boxengasse' ? pitBoxIndizes() : [], W = bi.length ? boxWuensche() : [];
    for (const nr of Object.keys(L)) if (!W.some((w) => w.nr === +nr)) delete L[nr];
    for (const w of W) {
      const a = L[w.nr] || (L[w.nr] = { ziel: -1, platz: 0, weg: 0, gesagt: null });
      if (a.ziel < 0) continue;
      const d = boxWeg(w.car, a.ziel);
      if (d > a.weg + 1 || bi.indexOf(a.ziel) < 0 || boxBelegtVon(a.ziel, w.nr)) a.ziel = -1; else a.weg = d;
    }
    let wartet = 0;
    for (const w of W) {
      const a = L[w.nr];
      if (a.ziel < 0) {
        const npc = (k) => pitPlaetze.some((c) => c && c.ghost && c.ghost.pit && pitKachelFuer(c.ghost.pit.platz) === k) ? 1 : 0;
        const frei = bi.filter((k) => !W.some((x) => L[x.nr].ziel === k) && !boxBelegtVon(k, w.nr));
        frei.sort((p, q) => npc(p) - npc(q) || boxWeg(w.car, p) - boxWeg(w.car, q));
        if (frei.length) { a.ziel = frei[0]; a.weg = boxWeg(w.car, frei[0]); }
      }
      a.platz = a.ziel < 0 ? ++wartet : 0;
    }
  }
  // Muss dieses Auto an der naechsten Bucht vorbei? Ja, wenn es wartet oder ihm eine andere zugeteilt ist. Weiss die App nicht, wo das Auto ist,
  // und liegen mehrere Buchten auf der Strecke, dann schon, sobald eine davon besetzt ist.
  function boxVorbei(nr, car) {
    boxVergeben();
    const a = boxLeitung[nr], k = car && car.ghost ? car.ghost.tileIndex : null;
    if (!a) return !!boxBelegtVon(boxNaechste(car), nr);
    if (a.ziel < 0) return true;
    return k === null || k === undefined ? pitBoxIndizes().some((b) => !!boxBelegtVon(b, nr)) : boxNaechste(car) !== a.ziel;
  }
  // Was dieser Spieler wissen muss (leer: nichts Besonderes). vorher: seine letzte gemeldete Bucht, -1 = er hat gewartet, null = erste Meldung.
  function boxText(nr, vorher) {
    const a = boxLeitung[nr], bi = pitBoxIndizes();
    if (!a) return '';
    if (a.ziel >= 0) return bi.length > 1 ? t('Box {n} ist frei').replace('{n}', bi.indexOf(a.ziel) + 1) : vorher === -1 ? t('Box ist frei') : '';
    const vorn = Object.keys(boxLeitung).find((x) => boxLeitung[x].ziel >= 0), wer = boxBelegtVon(bi[0], nr) || (vorn ? 'P' + vorn : '');
    return (bi.length > 1 ? t('Alle Boxen besetzt') : t('Box belegt') + (wer ? ': ' + wer : '')) + ', '
      + (a.platz === 1 ? t('du bist als Nächster dran') : t('Platz {n} in der Warteschlange').replace('{n}', a.platz));
  }
  // Kurz fuer die Anzeigen, die waehrend des Boxenwunschs stehen bleiben: "BOX 2" oder "WARTEN: PLATZ 1".
  function boxKurz(nr) {
    const a = boxLeitung[nr], bi = pitBoxIndizes();
    return !a ? '' : a.ziel < 0 ? t('WARTEN: PLATZ {n}').replace('{n}', a.platz) : bi.length > 1 ? 'BOX ' + (bi.indexOf(a.ziel) + 1) : '';
  }
  function boxSagen(nr) {
    const a = boxLeitung[nr], alt = a.gesagt, x = boxText(nr, alt ? alt.ziel : null);
    a.gesagt = { ziel: a.ziel, platz: a.platz };
    if (!x) return '';
    showHudToast((nr > 1 ? 'P' + nr + ': ' : '') + x);
    boxLeitungRedet = rennZeitJetzt() + 1500;
    // Aus der Warteschlange dran: auch zu hoeren (Ratsche) und zu spueren, denn auf den Schirm sieht da niemand.
    if (alt && alt.ziel < 0 && a.ziel >= 0) { pitEinzelklang(fxBuffers.pitRepair, 0, 0.34, 0.5); padRumble(0.35, 0.2, 200, 'box', nr); }
    return x;
  }
  // Aus pitLaneTick und boxTickVon: neu vergeben und sagen, was sich fuer jemanden geaendert hat. Eine Meldung nach der anderen, freie Boxen zuerst.
  function boxLeitungTick() {
    const now = rennZeitJetzt();
    if (now - boxLeitungAb < 200 && now >= boxLeitungAb) return;
    boxLeitungAb = now; boxVergeben();
    if (now < boxLeitungRedet && boxLeitungRedet - now <= 1500) return;
    const neu = Object.keys(boxLeitung).filter((nr) => { const a = boxLeitung[nr], g = a.gesagt; return !g || g.ziel !== a.ziel || g.platz !== a.platz; });
    neu.sort((a, b) => (boxLeitung[a].ziel < 0) - (boxLeitung[b].ziel < 0));
    for (const nr of neu) if (boxSagen(+nr)) return;
  }
  // Gleich nach dem Knopfdruck. Rueckgabe: der gezeigte Text oder ''.
  function boxBelegtMelden(nr) { boxVergeben(); return boxLeitung[nr] ? boxSagen(nr) : ''; }

  // Einlenken in die Bucht mit Fahrhilfe, wie bei Auto 1 (pitBoxMitlenkLenk), aus Ort und Kachel DIESES Autos.
  // Liegt die Bucht auf dieser Kachel oder direkt davor? wunsch: auch zwei Teile vorher; ohne bekannten Ort dann immer.
  function boxNah(car, wunsch) {
    const k = car && car.ghost ? car.ghost.tileIndex : null, n = currentTrackTiles ? currentTrackTiles.length : 0, bi = pitBoxIndizes();
    if (k === null || k === undefined || n < 3 || !bi.length) return wunsch;
    const eng = (d) => tileTightness(currentTrackTiles[(k + d) % n].type);   // das Teil, auf dem das Auto gerade ist (d = 0)
    return bi.some((b) => {
      const d = (b - k + n) % n;
      return d === 0 || (d === 1 && (wunsch || eng(0) === 0)) || (d === 2 && wunsch && n >= 4) || (d === 3 && wunsch && n >= 5 && eng(0) < 2);
    });
  }
  function boxMitlenkLenkVon(z, steer) {
    const B = z.box;
    if (!z.car || pitTriggerWirksam() !== 'boxengasse' || !mitlenkenAktiv(z.car)) return steer;
    if (z.car.rx && !z.car.modeBytes && typeof pitLimiterQuerAktivFuer === 'function' && pitLimiterQuerAktivFuer(z.car)) return steer;
    const voll = fahrhilfeModusVon(z.car) === 'voll', rechts = z.steer || 0;
    const rohBucht = z.car.tileCode === CODE_BOX_BUCHT || z.car.tileCode === CODE_PIT;
    const rohBox = typeof isBoxCode === 'function' && isBoxCode(z.car.tileCode);
    if (B.lage === 'service' || (B.erledigt && B.drin)) return voll ? 0 : Math.min(steer, 0);
    if (B.lage === 'angefordert') {
      if (B.buchtSeit || rohBucht) return 0;
      if (voll) return boxVorbei(z.nr, z.car) ? (B.drin || rohBox || boxNah(z.car, false) ? -0.2 : steer) : B.drin || rohBox || boxNah(z.car, true) ? 1 : steer;
      return (B.drin || rohBox) && rechts >= PIT_BOX_RECHTS_SCHWELLE && !boxBelegtVon(boxNaechste(z.car), z.nr) ? 1 : steer;
    }
    if (B.erledigt) return steer;
    // v2.1.34: Ohne Pit-Limiter (B.lage === 'aus') bleiben 'quer' UND 'voll' links an der Boxengasse vorbei (kein ungewolltes Pitten!)
    return (B.drin || boxNah(z.car, false)) ? (voll ? -0.2 : Math.min(steer, -0.2)) : steer;
  }

  // ---- DAS AUSDRUCKPAAR FUER SPIELER 2 BIS 4 (v2.1.29) ----
  // BESTELLT ("Vorschlaege: nicht 1.1, aber alle anderen unter 1."), Vorschlag 1.5: "Auslöser "Doppelter Ausdruck" für alle Spieler. Das Ausdruckpaar
  // wird nur bei Spieler 1 erkannt. Spieler 2 bis 4 dürfen mit dieser Einstellung überall halten." Dieselben Regeln wie pitDoubleCheck, je Auto.
  // Aufgerufen vor carLapCrossed(). true: der zweite Kontakt eines Paares, er zaehlt nicht als Runde.
  function boxDoppeltVon(car, jetzt) {
    const z = zweiSpieler ? zusatzPlaetze().find((x) => x.car === car) : null;
    if (!z || !pitLaneEnabled || pitTriggerWirksam() !== 'double') return false;
    const B = z.box, r = car.race, seit = jetzt - (B.doppeltAb || 0);
    const beste = Math.min.apply(null, r.laps.map((l) => l.ms).concat(r.freiBeste || Infinity).filter((ms) => ms >= 2000));
    if (B.doppeltAb && seit >= PIT_DOUBLE_MIN_MS && seit <= PIT_DOUBLE_WINDOW_MS && seit < beste / 2) {
      B.doppeltAb = 0;
      if (pitDoubleRunden === 0) boxRundeZurueck(z);
      if (B.lage === 'aus') boxLeeren(z, 'angefordert');
      B.doppeltBis = jetzt + PIT_DOUBLE_LIMIT_MS;
      pitDoppeltSignal(); padRumble(0.35, 0.2, 200, 'box', z.nr);
      showHudToast('P' + z.nr + ': ' + t('BOXENGASSE AKTIV') + ', ' + PIT_DOUBLE_KMH + ' KM/H');
      log('P' + z.nr + ': Boxengasse per doppeltem Ausdruck, zweiter Kontakt nach ' + seit + ' ms, Tempolimit ' + PIT_DOUBLE_KMH + ' km/h fuer '
          + (PIT_DOUBLE_LIMIT_MS / 1000) + ' s. Anhalten startet den Service.', 'info');
      return true;
    }
    B.doppeltAb = jetzt;
    r.doppeltVor = { stand: raceState, lapStart: r.lapStart, n: r.laps.length, offLap: r.offLap, anlauf: r.anlauf, sek: r.sek ? JSON.parse(JSON.stringify(r.sek)) : null };
    return false;
  }
  // "0 Runden": auch die erste Ueberfahrt des Paares zaehlt nicht (retractLap bei Auto 1). Zurueck auf den Stand unmittelbar vor ihr.
  function boxRundeZurueck(z) {
    const r = z.car.race, v = r.doppeltVor;
    r.doppeltVor = null;
    if (!v || v.stand !== raceState) return;
    r.laps.length = Math.min(r.laps.length, v.n);
    r.lapStart = v.lapStart; r.offLap = v.offLap; r.anlauf = v.anlauf; r.sek = v.sek;
    rennstandAbbrechen();
    if (typeof imRundeGefahren === 'function') imRundeGefahren();
    log('P' + z.nr + ': Runde zurueckgenommen, doppelter Start-Ausdruck, Boxeneinfahrt.', 'info');
  }

  function boxLeeren(z, lage) {
    Object.assign(z.box, { doppeltBis: 0, lage, standS: 0, getankt: 0, repariert: 0, fertig: false, tankFertig: false, reparaturFertig: false, gemeldet: false, letzterTick: null,
      reifenS: 0, reifenFertig: false, leer: false, ortGemeldet: false, nurStrafe: false, strafeBis: null, exitAb: 0, wunschAb: lage === 'angefordert' ? rennZeitJetzt() : 0 });
  }
  function boxAnfordernVon(z) {
    if (!zweiSpieler || !(z.car || boxSplit(z))) {
      showHudToast('P' + z.nr + ': ' + t('KEIN AUTO ZUGETEILT'));
      return false;
    }
    if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft) { showHudToast(t('Derby: kein Boxenstopp')); return false; }
    // Mit dem doppelten Ausdruck loest der Knopf nichts aus, wie bei Auto 1 (requestPitStop); abbrechen geht.
    if (z.box.lage === 'aus' && pitTriggerWirksam() === 'double') { showHudToast('P' + z.nr + ': ' + t('NUR ÜBER DEN DOPPELTEN AUSDRUCK')); return false; }
    if (z.box.lage !== 'aus') {
      // Nochmal druecken bricht ab, aber nicht, solange die Raeder ab sind - beides wie bei Auto 1.
      if (z.box.lage === 'service' && z.box.reifenS > 0 && !z.box.reifenFertig) { showHudToast('P' + z.nr + ': ' + t('Reifenwechsel läuft')); return false; }
      boxEndeVon(z, 'abgebrochen');
      return false;
    }
    boxLeeren(z, 'angefordert');
    const kmhZ = Math.round(boxDeckelVon(z) * z.motor.config.topSpeedKmh * TACHO_SCALE);
    if (!boxBelegtMelden(z.nr)) showHudToast('P' + z.nr + ': ' + t('PIT-LIMITER AN') + ' \u00b7 ' + kmhZ + ' km/h');
    padRumble(0.18, 0.12, 90, 'box', z.nr);
    log('P' + z.nr + ': Boxenstopp angefordert, Tempolimit '
        + Math.round(boxDeckelVon(z) * 100) + ' %. Zum Beginnen anhalten.', 'info');
    return true;
  }
  function boxZweiAnfordern() { return boxAnfordernVon(zusatzPlatz(2)); }

  function boxEndeVon(z, warum) {
    if (z.box.lage === 'aus') return;
    const getankt = z.box.getankt, rep = z.box.repariert, stand = z.box.standS, imService = z.box.lage === 'service', now = rennZeitJetzt();
    // Wie bei Auto 1: in diesem Besuch der Boxengasse kein zweiter Stopp, und mit Fahrhilfe sanft hinaus (die Firmware schiebt sonst stark an).
    if (z.car && pitTriggerWirksam() === 'boxengasse') {
      z.box.erledigt = z.box.drin; z.box.sperreBis = now + PIT_BOX_REARM_MS;
      if (z.box.lage === 'service' && mitlenkenAktiv(z.car)) z.box.exitAb = now;
    }
    z.box.lage = 'aus';
    z.box.fertig = false;
    z.box.letzterTick = null;
    stopPitLoopsFuer(z.nr); boxRaus(z.nr);
    // v2.1.29 (Vorschlag 1.2 "Gleiche Zeitregel für alle"): ein Pflichtstopp zaehlt wie bei Auto 1 ab PIT_MANDATORY_STAND_S Stand, ob alles fertig
    // wurde oder nicht. Vorher zaehlte hier jeder fertige Stopp, auch einer von 1 s, und ein abgebrochener von 10 s nicht.
    if (imService && (raceState === 'racing' || raceState === 'finishing')) {
      if (stand >= PIT_MANDATORY_STAND_S) {
        z.pitDone = (z.pitDone || 0) + 1;
        if (racePitRequired > 0 && z.pitDone <= racePitRequired) showHudToast('P' + z.nr + ': ' + t('Pflichtstopp') + ' ' + z.pitDone + '/' + racePitRequired);
      } else if (racePitRequired > 0) showHudToast('P' + z.nr + ': ' + t('Stopp zu kurz, kein Pflichtstopp'));
    }
    if (warum === 'abgebrochen') {
      showHudToast('P' + z.nr + ': ' + t('Boxenstopp abgebrochen'));
      log('P' + z.nr + ': Boxenstopp abgebrochen.', 'info');
      return;
    }
    log('P' + z.nr + ': Boxenstopp beendet nach ' + stand.toFixed(1) + ' s, '
        + fuelLiters(getankt) + ' l getankt, ' + Math.round(rep) + ' % repariert.', 'info');
  }
  function boxZweiEnde(warum) { boxEndeVon(zusatzPlatz(2), warum); }

  // Gerufen aus physicsStep2(), also im 45-ms-Takt von Auto 2 - dort gibt es ein
  // verlaessliches dt, und dieselbe Begruendung steht bei fuelTankTick().
  function boxTickVon(z) {
    const B = z.box, now = rennZeitJetzt();
    boxKachelTakt(z, now);
    // Steht das Auto? Absolutwert, sonst erfuellt Rueckwaertsfahren die Bedingung - genau
    // diese Falle steht bei Auto 1 schon beschrieben.
    // Im RC-Modus rechnet keine Physik mit, da heisst stehen: Finger weg vom Gas.
    const steht = (!(spielerPhysikAn(z) || z.apTakt) || Math.abs(z.motor.state.speedKmh) < PIT_STANDSTILL_KMH) && Math.abs(z.throttle) < 0.1;
    const inTeil = !!B.drin && !B.erledigt;
    const inBucht = !!B.buchtSeit && !B.erledigt;
    const vollEinHalt = pitTriggerWirksam() === 'boxengasse' && inTeil && !inBucht && z.car && mitlenkenAktiv(z.car)
      && fahrhilfeModusVon(z.car) === 'voll' && B.lage === 'angefordert' && B.code === CODE_BOX_EIN
      && B.codeSeit && (now - B.codeSeit >= PIT_BOX_EIN_HALT_MS);
    const haelt = (inBucht && boxFirmwareVon(z) && (B.lage === 'angefordert' || now - B.buchtSeit >= PIT_BOX_STAND_MS)) || vollEinHalt;
    if (!steht || !inTeil) B.stehtSeit = 0; else if (!B.stehtSeit) B.stehtSeit = now;
    if (B.lage === 'aus') {
      B.letzterTick = null;
      // v2.1.34 / v2.1.57: Ohne Pit-Limiter loest NUR manuelles Fahren ('aus') im echten Stand auf 1. (0x0E) oder 2. (0x0F) Pit-Teil aus;
      // mit Fahrhilfe ('quer' / 'voll') wird ausschliesslich bei aktiviertem Pit-Limiter (B.lage === 'angefordert') gepittet!
      if (!inTeil || !pitLaneEnabled || now < B.sperreBis || (z.car && mitlenkenAktiv(z.car)) || !(B.stehtSeit && now - B.stehtSeit >= PIT_BOX_STAND_MS)) return;
      boxLeeren(z, 'angefordert');
    }
    const dt = B.letzterTick !== null ? Math.max(0, Math.min(0.5, (now - B.letzterTick) / 1000)) : 0;
    B.letzterTick = now;

    if (B.lage === 'angefordert') {
      if (B.doppeltBis && now > B.doppeltBis) {   // nach dem Ausdruckpaar nicht angehalten: durchgefahren, wie bei Auto 1
        boxLeeren(z, 'aus'); showHudToast('P' + z.nr + ': ' + t('BOXENGASSE VORBEI'));
        return;
      }
      boxLeitungTick();
      if (!steht && !haelt) { B.ortGemeldet = false; return; }
      if (!boxOrtVon(z)) {
        if (!B.ortGemeldet) { B.ortGemeldet = true; showHudToast('P' + z.nr + ': ' + pitOrtText(B.drin, boxSplit(z) || pitTriggerWirksam() === 'boxengasse')); }
        return;
      }
      if (haelt) { z.motor.state.speedKmh = 0; if (typeof z.motor.state.virtualSpeed === 'number') z.motor.state.virtualSpeed = 0; }
      B.lage = 'service';
      rennEreignisBox(z.nr);
      // v1.3.88 STRAFSTOPP (Zufallsevents): nichts am Auto, nach ZEV_STRAFE_STAND_S frei.
      B.nurStrafe = zevBoxStopp(z.nr);
      if (B.nurStrafe) {
        B.tankFertig = true; B.reparaturFertig = true;
        showHudToast('P' + z.nr + ': ' + t('STRAFSTOPP'));
        return;
      }
      const konto = z.car || z;
      showHudToast('P' + z.nr + ': ' + (rammStrafeOffen(konto) > 0 ? rammStrafeText(konto) : t('Service läuft')));
      // Reifen wie bei Auto 1: die gewaehlte Mischung, frisch und ungebraucht, und der Wechsel dauert so lange wie dort.
      const neu = mischungErlaubt(pitMischungWahlVon(z));
      if (neu !== z.reifen) {
        z.reifen = neu;
        mischungAnwenden(z.motor, z.reifen, wxGriff(wxRainLevel()));
        log('P' + z.nr + ': ' + TYRE_MIX[z.reifen].name + ' montiert.', 'info');
      }
      z.mischungWunsch = null;
      resetTyres(z.motor);
      B.reifenS = tyreSimOn() ? Math.max(1.5, gaussian(PIT_TYRE_CHANGE_S, PIT_TYRE_CHANGE_SD)) : 0;
      const tanken = z.tank.stand < z.tankZiel - 0.05, reparieren = schadenVon(z.nr) > 0.05;
      B.leer = !B.reifenS && !tanken && !reparieren;
      if (B.reifenS) setPitLoopFuer(z.nr, 'wrench', true);
      if (tanken) setPitLoopFuer(z.nr, 'fuel', true);
      if (reparieren) setPitLoopFuer(z.nr, 'repair', true);
      return;
    }

    // lage === 'service': losgefahren (gesperrt geht das nicht) oder aus der Bucht gerollt beendet ihn. Fertig oder nicht - ein Stopp, den man
    // abbricht, ist ein Abbruch.
    if ((!steht && !boxGesperrtVon(z)) || (z.car && pitTriggerWirksam() === 'boxengasse' && !B.drin)) {
      boxEndeVon(z, B.fertig ? 'fertig' : 'abgebrochen');
      return;
    }
    B.standS += dt;
    if (B.reifenS > 0 && !B.reifenFertig && B.standS >= B.reifenS) { B.reifenFertig = true; setPitLoopFuer(z.nr, 'wrench', false); pitChimeTyres(); }

    // --- Tanken, auf VOLL. Dieselbe Rate wie bei Auto 1, und BESTELLT: "Boxensound
    // fuer Player 2 soll da sein" - derselbe Chime wie Auto 1 (pitChimeFuel), Ton ist
    // ohnehin nicht an eine Stereoseite gebunden. Kein Chime, wenn der Tank schon voll
    // war, als der Stopp begann: dann ist nichts geschehen, das eine Meldung verdient -
    // dieselbe Regel wie bei Auto 1s pitDone.refuel.
    if (!z.box.tankFertig) {
      const tank = z.tank.stand;
      if (tank >= z.tankZiel - 0.05) {
        z.box.tankFertig = true;
      } else {
        const dazu = Math.min(z.tankZiel - tank, PIT_FUEL_PER_SEC * dt);
        tankFuellenVon(z, tank + dazu);
        z.box.getankt += dazu;
        if (tank + dazu >= z.tankZiel - 0.05) {
          z.box.tankFertig = true;
          setPitLoopFuer(z.nr, 'fuel', false);
          pitChimeFuel();
        }
      }
    }
    // --- Reparieren, mit derselben nichtlinearen Rate, derselben Regel fuer den Chime.
    if (!z.box.reparaturFertig) {
      const schaden = schadenVon(z.nr);
      if (schaden <= 0.05) {
        z.box.reparaturFertig = true;
      } else {
        const weg = Math.min(schaden, repairRateAt(schaden) * dt);
        schadenSetzenVon(z, schaden - weg);
        z.box.repariert += weg;
        if (schaden - weg <= 0.05) {
          z.box.reparaturFertig = true;
          setPitLoopFuer(z.nr, 'repair', false);
          pitChimeRepair();
        }
      }
    }

    const fertig = z.box.nurStrafe || ((z.box.tankFertig || z.tank.stand >= z.tankZiel - 0.05)
                   && schadenVon(z.nr) <= 0.05 && (!(z.box.reifenS > 0) || z.box.reifenFertig));
    // Und ein FLACHER MINDESTAUFENTHALT, wenn es nichts zu tun gab: sonst ist ein
    // Boxenstopp bei vollem Tank und heilem Auto kostenlos. Dieselbe Regel wie bei Auto 1 (pitPlanEmpty).
    let genug = z.box.standS >= (z.box.nurStrafe ? ZEV_STRAFE_STAND_S : z.box.leer ? PIT_EMPTY_STOP_S : 0);
    if (fertig && genug) {
      if (z.box.strafeBis === null || z.box.strafeBis === undefined) z.box.strafeBis = z.box.standS + rammStrafeOffen(z.car || z);
      genug = z.box.standS >= z.box.strafeBis;
    }
    if (fertig && genug && !z.box.fertig) {
      z.box.fertig = true;
      stopPitLoopsFuer(z.nr);
      rammStrafeAbsitzen(z.car || z);
      boxFertigSagen(z.nr);
      if (!boxFertig(z.nr)) pitChimeReady();
      padRumble(0.35, 0.2, 200, 'box', z.nr);
      log('P' + z.nr + ': Boxenstopp fertig nach ' + z.box.standS.toFixed(1) + ' s.', 'info');
    } else if (z.box.fertig) boxAmpel(z.nr);
    else if (!fertig) {
      // Brummen, solange gearbeitet wird - an SEINEN Pad.
      if (!z.box.gemeldet || now % 1000 < 60) {
        z.box.gemeldet = true;
        padRumble(0.16, 0.10, 200, 'box', z.nr);
      }
    }
  }
  function boxZweiTick() { boxTickVon(zusatzPlatz(2)); }

  // Der Schaden von Auto 2 von innen gesetzt. Eine eigene Funktion, weil
  // schadenZweiZuruecksetzen() auf null setzt und die Lampen mitnimmt - beim Reparieren
  // soll der Wert SINKEN, und die Lampen gehen erst bei null wieder an.
  function schadenSetzenVon(z, wert) {
    z.schaden.wert = Math.max(0, Math.min(100, wert));
    if (z.schaden.wert <= 0.05) {
      z.schaden.wert = 0;
      z.schaden.licht.front = false;
      z.schaden.licht.rear = false;
    }
  }
  function schadenZweiSetzenIntern(wert) { schadenSetzenVon(zusatzPlatz(2), wert); }

  // Zuruecksetzen. Eine eigene Funktion und kein Griff in die Felder von aussen: der
  // Satz hat drei Bestandteile, und wer nur `wert` auf null setzt, laesst ausgefallene
  // Lampen stehen - genau die Falle, die bei lightDamage schon einmal zugeschlagen hat
  // (siehe die Notiz bei updateDamageFuelUI).
  function schadenZuruecksetzenVon(z) {
    z.schaden.wert = 0;
    z.schaden.licht.front = false;
    z.schaden.licht.rear = false;
  }
  function schadenZweiZuruecksetzen() { schadenZuruecksetzenVon(zusatzPlatz(2)); }
  // Einstellbar seit v0.5. Sie stand als Konstante hier - dieselbe Fehlerklasse wie
  // leaderBrakePct und ghostCfg.lineModel: eine Einstellung, die niemand einstellen konnte.
  // Die 40 bleibt die Vorgabe, denn mit ihr ist die Erkennung gebaut und geprueft.
  let crashThreshold = 40;
  const CRASH_ROLLING_ALPHA = 0.15;
  const CRASH_REFRACTORY_MS = 1000; // avoid re-triggering repeatedly off one jolt
  // Anzeige-km/h, unter denen ein Auto als "stehend" gilt und (mit dem Schalter) keinen
  // Schaden nimmt. Dieselbe Schwelle, mit der crashEnd() einen stehenden Einschlag hinten
  // einordnet; dort ist es 12, hier dieselbe Grenze fuer "nicht in Fahrt".
  const CRASH_STATIONARY_KMH = 12;
  // ---- 1,0 %/s, UND DAS IST GEMESSEN -----------------------------------------------
  //
  // BESTELLT: "Tank und Schaden standardmaessig einschalten. Tankverbrauch wieder etwas
  // weniger (so wie vorher)." Vorher stand der Regler auf 3, seit v0.5 auf 0 (also aus).
  //
  // Gemessen mit reifenStintProbe bei Gas 0,85 und der Verschleissrate 0,0096, die seit
  // v0.6.2 gilt - Zeit bis der Tank leer ist gegen die Zeit bis weiche Reifen durch sind:
  //
  //     Verbrauch   Tank leer   weich durch   Reifen zuerst?
  //       3,0 %/s      39 s        92 s        nein  (-53 s)
  //       1,5 %/s      78 s        92 s        nein  (-13 s)
  //       1,3 %/s      90,5 s      92 s        nein  (-1 s)
  //       1,0 %/s     118 s        92 s        JA    (+26 s)
  //
  // 1,0 ist die erste Stufe, bei der die ursprueengliche Bestellung aufgeht: "simuliere mal,
  // sodass weiche Reifen kaputt sind, lange bevor der Tank leer ist". Bei 1,3 - dem Wert,
  // den das GT3-Preset seit Langem traegt - verfehlt sie es um EINE Sekunde.
  //
  // UND DIE WAHL WIRD ECHT: weiche Reifen sind bei 1,0 reifenbegrenzt (92 s), mittlere
  // tankbegrenzt (145 s gegen 118 s Tank). Wer weich faehrt, holt Zeit und muss wegen der
  // Reifen herein; wer mittel faehrt, faehrt laenger und muss wegen des Tanks herein. Das
  // ist der Unterschied, wegen dessen es zwei Mischungen gibt.
  let fuelDrainPerSec = 1;       // % per second at full throttle magnitude (slider)
  // ---- AUS DEM MARKUP LESEN, hier neben der Deklaration ----------------------------
  //
  // DER FEHLER, DEN DAS BEHEBT: es gab nur einen Zuhoerer in 50-drive.js. Das Markup traegt
  // value="0", die Beschriftung daneben sagt 3.0, und diese Variable behielt ihre 3 - bis
  // jemand den Regler anfasste. fuelSimOn() war beim Start also WAHR, obwohl der Regler 0
  // zeigte: der Tank lief mit 3 % je Sekunde leer, und ein Boxenstopp bot Tanken an, das
  // niemand bestellt hatte.
  //
  // Dieselbe Fehlerklasse wie bei setting-tyres (0 gegen 2,0) und setting-vibration, und
  // dieselbe Loesung wie bei crashDetectionEnabled ein paar Zeilen weiter: der Abgleich
  // gehoert neben die Deklaration. Von 50-drive.js aus waere er eine Zuweisung an ein let
  // einer spaeteren Datei - temporale Todeszone, ganzer Aufbau weg.
  if ($('setting-fuel-drain')) {
    fuelDrainPerSec = parseFloat($('setting-fuel-drain').value);
    if ($('setting-fuel-drain-val')) {
      $('setting-fuel-drain-val').textContent = fuelDrainPerSec.toFixed(1);
    }
  }
  let crashesToTotal = 10;       // Crashs bis der Schadensbalken voll ist (Regler, Index in CRASH_STEPS)
  // Der Startwert stand auf true, das Kaestchen im Markup auf AUS (Pro und Arcade setzen
  // 'setting-crash-damage': false). Crashs wurden also gezaehlt, obwohl der Schalter aus
  // war - und ab 50 % Schaden setzt registerCrash() lightDamage.rear, worauf
  // buildCommandPacket das Bremslicht ueber lampFlicker herausmaskiert. Das ist die Ursache
  // von "beim Bremsen blinkt das Bremslicht statt zu leuchten".
  //
  // Gelesen wird jetzt aus dem Kaestchen (siehe die Verdrahtung weiter unten); dieser Wert
  // gilt nur, bis das Dokument da ist, und steht deshalb auf dem Markup-Wert.
  // Ab Werk AN, wie bestellt. Der Wert wird beim Laden ohnehin aus dem Schalter gelesen
  // (ein paar Zeilen weiter); er steht hier trotzdem richtig, weil eine Vorgabe, die etwas
  // anderes sagt als das Bedienelement, die naechste halbe Stunde Suche ist.
  let crashDetectionEnabled = true;
  // AUS DEM MARKUP LESEN, und zwar HIER neben der Deklaration und nicht bei der Verdrahtung
  // in 50-drive.js: von dort waere es eine Zuweisung an ein let einer spaeteren Datei, also
  // temporale Todeszone. Genau das hat einen Anlauf lang den ganzen Aufbau abgebrochen.
  //
  // Der disabled-Zustand des Crash-Zaehlers gehoert mit dazu: der wurde auch nur im
  // change-Listener gesetzt und stand beim Laden frei, obwohl er bedeutungslos war.
  if ($('setting-crash-damage')) {
    crashDetectionEnabled = $('setting-crash-damage').checked;
    if ($('setting-crash-count')) {
      $('setting-crash-count').disabled = !crashDetectionEnabled;
    }
  }
  // KEIN SCHADEN IM STAND (BESTELLT, ab Werk AN): solange das Auto nicht faehrt (0 km/h),
  // zaehlt kein Stoss als Crash - man kann es aufheben, ohne dass es simulierten Schaden
  // nimmt. Genau die Hand, die das stehende Auto hochhebt, erzeugt auf den Bytes 1 und 3
  // dieselbe Abweichung wie ein Aufprall. Ab Werk AN, weil das die haeufigste Beschwerde war.
  let crashStationarySafe = true;
  if ($('setting-crash-stationary')) {
    crashStationarySafe = $('setting-crash-stationary').checked;
  }
  // Total time (s) to repair 100% damage down to 0, non-linear: the schedule is fixed
  // proportions of that total (1/10, 2/10, 3/10, 4/10 for the four 25%-damage quarters,
  // fast-to-slow as the car gets more whole), so changing the total scales every quarter
  // together rather than only the last one. At the default 10 s this is exactly 1/2/3/4 s.
  let pitFullRepairS = 10;
  const REPAIR_QUARTER_SHARE = [1, 2, 3, 4]; // sums to 10; the schedule's raw proportions

  // %/s repair rate for the quarter the CURRENT damage value sits in. Called every tick
  // with the damage BEFORE this tick's repair, so the rate changes exactly at the 75/50/25
  // boundaries rather than drifting with dt.
  function repairRateAt(damagePct) {
    const scale = pitFullRepairS / 10;
    const idx = damagePct > 75 ? 0 : damagePct > 50 ? 1 : damagePct > 25 ? 2 : 3;
    return 25 / (REPAIR_QUARTER_SHARE[idx] * scale);
  }

  function s8signed(b) { return b >= 128 ? b - 256 : b; }

  if ($('setting-crash-threshold')) {
    const anwenden = () => {
      crashThreshold = parseInt($('setting-crash-threshold').value, 10);
      $('setting-crash-threshold-val').textContent = crashThreshold;
    };
    $('setting-crash-threshold').addEventListener('input', anwenden);
    anwenden();
  }

  // NACH DEM ABSEITS NOCH EINEN MOMENT TAUB. Im Augenblick des Aufsetzens liest der Sensor
  // wieder, aber die Hand ist noch am Auto - der Ruck beim Loslassen waere sonst genau der
  // Crash, den man sich beim Zurueckstellen einhandelt.
  const OFFTRACK_GNADE_MS = 1200;
  let abseitsBis = 0;

  // `wer` ist 1, wenn nichts dasteht - die vorhandene Aufrufstelle in
  // handleDashboardBytes() bleibt damit unveraendert. Auto 2 meldet sich aus dem Meldestrom
  // je Auto in 90-ghosts.js.
  function detectCrash(bytes, wer) {
    if (!crashDetectionEnabled) return;
    const L = crashLageVon(wer);
    const v1 = s8signed(bytes[1]), v3 = s8signed(bytes[3]);
    if (L.avg1 === null) { L.avg1 = v1; L.avg3 = v3; return; }
    const dev = Math.abs(v1 - L.avg1) + Math.abs(v3 - L.avg3);
    // Die Richtung des Stosses (v0.9.21, siehe 71-rammen.js): Abweichung je Achse VOR dem
    // Nachziehen des Mittels, und nebenbei lernen, welche Richtung von Byte 1 "vorn" ist.
    const d1 = v1 - L.avg1, d3 = v3 - L.avg3;
    L.avg1 += (v1 - L.avg1) * CRASH_ROLLING_ALPHA;
    L.avg3 += (v3 - L.avg3) * CRASH_ROLLING_ALPHA;
    const now = rennZeitJetzt();

    // ---- Ein Auto neben der Bahn wird AUFGEHOBEN, und das ist kein Crash ---------------
    //
    // GEMELDET: "wenn das Auto einmal von der Strecke gekommen ist, schuettele ich es, dann
    // faehrt es ganz kurz und dann blinkt es wieder."
    //
    // NACHGERECHNET: ein geschutteltes Auto liefert auf den Bytes 1 und 3 genau die
    // Abweichung, auf die diese Funktion wartet - und zwar dauernd. Die Sperrzeit laesst
    // einen Crash je Sekunde durch, und jeder nimmt 10 % Schaden und 70 % Tempo. Nach fuenf
    // Sekunden Zurechtruecken steht der Schaden bei 50 %, das ist LIGHT_DEAD_DAMAGE, und ab
    // da maskiert buildCommandPacket() das Licht ueber lampFlicker heraus. Von aussen ist
    // das ein Blinken, und zwischen zwei Crashs faehrt das Auto genau "ganz kurz".
    //
    // Die Schwelle heraufzusetzen waere dieselbe Falle einen Schritt weiter: ein Aufprall
    // auf der Bahn soll weiter zaehlen. Was hier fehlt, ist der Unterschied zwischen einer
    // Kollision und einer Hand.
    if (typeof abseitsJetztFuer === 'function' && abseitsJetztFuer(wer || 1)) {
      L.gnadeBis = now + OFFTRACK_GNADE_MS;
      // Das gleitende Mittel laeuft weiter (siehe oben), es kommt also nach dem Aufsetzen
      // nicht aus einem kalten Zustand zurueck - sonst waere die erste echte Beruehrung
      // danach unsichtbar.
      return;
    }
    if (now < L.gnadeBis) return;

    if (dev > crashThreshold && now - L.letzter > CRASH_REFRACTORY_MS) {
      // KEIN SCHADEN IM STAND: ein stehendes Auto (0 km/h) bekommt keinen Crash angerechnet.
      // Die Hand, die es aufhebt, erzeugt auf den Bytes 1 und 3 genau die Abweichung, die
      // diese Funktion sonst als Aufprall wertet - nur dass das Auto dabei eben nicht faehrt.
      // DERBY (v0.8.126): hier nimmt auch ein stehendes Auto Schaden - die Ausnahme gilt nur
      // im normalen Betrieb, nicht im Demolition-Derby.
      if (crashStationarySafe && stationaer(wer) && !(typeof derbyLaeuft !== 'undefined' && derbyLaeuft)) return;
      // Der Rundenzaehler der Ereignisse gehoert dem Rennen, und das Rennen faehrt Auto 1.
      L.letzter = now;
      if (!(wer >= 2)) lapEventAkku.crash += 1;
      const richtung = crashRichtung(d1, d3);
      crashEreignis(wer >= 2 ? zusatzPlatz(wer).car : playerCar, richtung);
      registerCrash(wer, { richtung });
      // v1.5 (WIP): Vorfallkarte (98g-telemetrie-seite.js).
      if (typeof vorfallMerken === 'function') vorfallMerken('crash', wer || 1);
    }
  }

  // Ist das Auto (noch) nicht in Fahrt? Ab Werk gilt: wer steht, wird nicht beschadigt.
  // Die gleiche Schwelle, mit der crashEnd() einen stehenden Einschlag hinten einordnet.
  function stationaer(wer) {
    const motor = motorVon(wer || 1);
    const st = motor && motor.state ? motor.state : null;
    if (!st) return true;
    return Math.abs(st.speedKmh) * REAL_SCALE < CRASH_STATIONARY_KMH;
  }

  // Front or rear, decided from the gear and the speed rather than from a sensor byte.
  // Byte 3 does flip sign with cornering in one capture, but that is unconfirmed and it is
  // the wrong axis anyway; the gear and the speed are known exactly and for free.
  //
  //   reversing                 -> rear    (you backed into something)
  //   essentially stationary    -> rear    (something ran into you)
  //   moving forward            -> front
  function crashEnd(wer) {
    const st = motorVon(wer || 1).state;
    if (st.currentGear < 0) return 'rear';
    if (Math.abs(st.speedKmh) * REAL_SCALE < 12) return 'rear';
    return 'front';
  }

  function registerCrash(wer, stoss) {
    const zPl = wer >= 2 ? zusatzPlatz(wer) : null;
    // BESTELLT (v0.9.21): Bremsen und Schaden getrennt schaltbar, und kein Bremsen fuer den,
    // auf den von hinten aufgefahren wurde.
    // v0.9.36, BESTELLT: "Abbremsen nur fuer Rammer, nicht fuer Gerammte." Gerammt heisst:
    // von hinten oder von der Seite getroffen (crashRichtung in 71-rammen.js).
    const richtung = (stoss && stoss.richtung) || 'unbekannt';
    const getroffen = richtung === 'hinten' || richtung === 'seite';
    const geschont = getroffen && crashNurRammerBremst();
    const vonHinten = richtung === 'hinten';
    const bremsen = crashBremseAn() && !geschont;
    const zwei = !!zPl;
    // EINE Funktion fuer beide Autos und nicht zwei: die Schadensrechnung ist dieselbe, nur
    // der Ablageort und der Adressat der Rueckmeldungen unterscheiden sich. Zwei Kopien
    // waeren zwei Orte, an denen der naechste Schadensmechanismus vergessen wird.
    const motor = zwei ? zPl.motor : physEngine;
    const licht = zwei ? zPl.schaden.licht : lightDamage;
    const pre = zwei ? 'P' + wer + ': ' : '';
    // DEMOLITION DERBY (experimentell): kein normaler Schaden, sondern Derby-Health. Der
    // Aufprall stoppt wie ueblich das Tempo, die Health-Regel (frontal 10 %, sonst 20 %)
    // macht der Derby-Block. Bei 0 % wird das Auto gestoppt (siehe derbyTot).
    if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft) {
      // v0.9.41 GEMELDET: "Im Derby nehmen die Autos keinen Schaden. Die Controller ruckeln,
      // aber es bleibt bei 100 %." Auto 1 meldet seinen Crash OHNE Nummer (detectCrash(bytes)
      // in handleDashboardBytes) - derbySchaden() kennt aber nur 1, 2/3 oder einen Geist, und
      // ein undefined traf keinen davon. Ausserhalb des Derbys fiel das nie auf, weil dort
      // jedes "nicht 2/3" als Auto 1 gilt.
      if (typeof derbyAufprall === 'function') derbyAufprall(wer >= 2 ? wer : 1, richtung);
      const wuchtD = Math.max(0, Math.min(1, Math.abs(motor.state.speedKmh) / Math.max(0.01, motor.config.topSpeedKmh)));
      if (bremsen) motor.state.speedKmh *= 0.3;
      if (!zwei) updateDamageFuelUI();
      if (!crashKlang(2.2 + 8 * wuchtD, { richtung, eigen: !zwei, seite: zwei ? spielerPan(wer) : 0 }) && !playCrashFx()) playCrashSound();
      padRumble(0.65 + 0.35 * Math.max(0, Math.min(1, Math.abs(motor.state.speedKmh) / Math.max(0.01, motor.config.topSpeedKmh))), 0.5, 260);
      return;
    }
    const schadenAn = crashSchadenAn();
    if (schadenAn) {
      if (zwei) zPl.schaden.wert = Math.min(100, zPl.schaden.wert + 100 / crashesToTotal);
      else damage = Math.min(100, damage + 100 / crashesToTotal);
    }
    if (schadenAn) rennEreignisSchaden(wer >= 2 ? wer : 1);
    const stand = zwei ? zPl.schaden.wert : damage;
    const end = vonHinten ? 'rear' : crashEnd(wer);
    if (schadenAn && stand >= LIGHT_DEAD_DAMAGE && !licht[end]) {
      licht[end] = true;
      log(pre + (end === 'front' ? 'Frontschaden: Scheinwerfer ausgefallen.'
                                 : 'Heckschaden: Rueckleuchten ausgefallen.'), 'err');
      showHudToast(pre + (end === 'front' ? 'SCHEINWERFER AUS' : 'RUECKLEUCHTEN AUS'));
      // Die Kontrollleuchten im Cockpit gehoeren Auto 1. Fuer Auto 2 steht der Zustand auf
      // seinem eigenen Schirm.
      if (!zwei) updateLightTellTales();
    }
    // DIE WUCHT, und sie wird VOR der naechsten Zeile genommen: die kuerzt das Tempo auf
    // 30 Prozent, und danach waere jeder Aufprall gleich schwach.
    //
    // Hier stand ein fester Wert mit dem Vermerk "medium, per user spec". Eine Groesse fuer
    // die Staerke gibt es aber: mit welchem Tempo man einschlaegt. Ein Einschlag bei
    // Hoechstgeschwindigkeit soll sich nicht anfuehlen wie ein Anstupsen in der Boxengasse.
    const wucht = Math.max(0, Math.min(1, Math.abs(motor.state.speedKmh)
                                          / Math.max(0.01, motor.config.topSpeedKmh)));
    // An impact scrubs off most of the speed at once — the one case where the car should
    // NOT roll out gently. Everything else decays via the coast drag in the engine.
    if (bremsen) motor.state.speedKmh *= 0.3;
    if (!zwei) updateDamageFuelUI();
    // v2.1.6: drei Stufen nach dem Tempo, mit Trümmern und Glas (80j); fehlen die Aufnahmen, wie bisher eine von dreien, sonst Rauschen.
    if (!crashKlang(1 + 9 * wucht, { richtung, eigen: !zwei, seite: zwei ? spielerPan(wer) : 0 }) && !playCrashFx()) playCrashSound();
    // Der untere Wert liegt ueber dem alten festen (0,6 / 0,4 / 220 ms): auch ein
    // langsamer Aufprall soll deutlicher sein als bisher. Oben laeuft es auf den vollen
    // Ausschlag hinaus.
    // AN SEINEN EIGENEN PAD. Bis v0.6.45 ging jeder Stoss an alle - ein Aufprall von Auto 2
    // war damit im Pad von Spieler 1 zu spueren, und das liest sich als eigener Crash.
    padRumble(0.65 + 0.35 * wucht, 0.45 + 0.35 * wucht,
              Math.round(240 + 160 * wucht), 'crash', wer || 1);
    // Hier stand ein Crash-Indikator, dessen Element es nicht mehr gibt: #crash-indicator
    // kam im gebauten Dokument genau einmal vor, naemlich hier. Die Stelle prueft zwar mit
    // if (ind), griff im Zeitgeber danach aber UNGESCHUETZT auf ind.style zu - der Fehler kam
    // also 1,5 Sekunden spaeter und nur bei einem erkannten Crash. Und weil detectCrash nie
    // aufgerufen wurde, konnte er nie auftreten: ein toter Aufruf hat einen anderen toten
    // Code versteckt.
    //
    // Rueckmeldung gibt es genug - Schadensbalken, Geraeusch, Rumble, Protokoll -, nur nicht
    // auf dem Rennschirm. Also dort eine Meldung.
    showHudToast(pre + (geschont ? (vonHinten ? t('AUFFAHRUNFALL') : t('SEITLICH GETROFFEN')) : 'CRASH')
                 + (schadenAn ? ' · SCHADEN ' + Math.round(stand) + ' %' : ''));
    log(pre + 'Crash erkannt (Stoss ' + richtung + ')' + (geschont ? ', gerammt: kein Bremsen' : '')
        + (schadenAn ? `, Schaden +${Math.round(100 / crashesToTotal)}%.` : ', ohne Schaden.'), 'err');
  }

  // PLACEHOLDER: the real BLE command for the car's headlights/brake light is still
  // unknown (never observed changing in any captured packet), so this currently only
  // drives the on-screen indicators. Once the user supplies the real light command,
  // this is the single place that needs to learn how to send it.
  // ---- One resolver, one truth ----
  // Four things want to drive the lamps: the driver's switch, a light flash, the damage
  // warning, the empty-tank warning, plus the rain light. They used to be four separate
  // intervals each calling setCarLights(bool), so whichever fired last won and the state
  // drifted apart from what the car was actually being told. Now every effect only sets a
  // FLAG, and this function derives both the on-screen lamps and byte 14 from them in a
  // fixed priority order. Blink phases come from the clock rather than from timers, so
  // nothing can fall out of step.
  const lightFx = { flashUntil: 0, damage: false, fuel: false, rain: false, batteryUntil: 0 };
  // Drei Impulse in der Taktung, die sich bewaehrt hat. Zwei Anlaeufe davor: zuerst
  // 80-ms-Umschlaege ueber 480 ms, also ein Stroboskop mit 12,5 Hz, das sich als Warnblinken
  // liest; dann ein einzelner Impuls von 280 ms, dessen LAENGE stimmte, der aber nur einmal
  // blitzte. Jetzt beides: 220 ms an, 130 ms aus, dreimal - 2,9 Hz statt 12,5.
  //
  // Getrennt notiert und nicht als eine Zahl, weil "wie lang" und "wie oft" zwei
  // Entscheidungen sind und beim naechsten Mal einzeln nachgezogen werden sollen.
  const FLASH_ON_MS = 220;
  const FLASH_OFF_MS = 130;
  // Akku-Warnblinken: dieselbe Taktung wie blinkCar() in 90-ghosts.js (150 ms je
  // Umschaltphase, zehn Mal an/aus), damit das Fahrerauto und ein anderes Auto dieselbe
  // Warnung zeigen. Ein eigener Zustand statt einer Erweiterung des Blitzes: die Lichthupe
  // ist die Absicht eines Fahrers, die Akku-Warnung eine Meldung des Systems.
  const BATT_BLINK_HALF_MS = 150;
  const BATT_BLINK_TOGGLES = 10;
  const BATT_BLINK_MS = BATT_BLINK_HALF_MS * BATT_BLINK_TOGGLES;
  const FLASH_PULSES = 3;
  const FLASH_PERIOD_MS = FLASH_ON_MS + FLASH_OFF_MS;
  // Die letzte Pause zaehlt nicht mit: nach dem dritten Impuls ist es vorbei, und eine
  // Pause am Ende wuerde die Sperre gegen ein erneutes Ausloesen unnoetig verlaengern.
  const FLASH_MS = FLASH_PULSES * FLASH_PERIOD_MS - FLASH_OFF_MS;

  function resolveLights(baseHead, baseBrake) {
    const now = rennZeitJetzt();
    let head = baseHead, brake = baseBrake;
    if (now < lightFx.flashUntil) {
      // Verstrichene Zeit seit dem Ausloesen, nicht die restliche: die Phase muss vorwaerts
      // laufen, sonst kaeme der erste Impuls am Ende.
      const elapsed = FLASH_MS - (lightFx.flashUntil - now);
      const on = (elapsed % FLASH_PERIOD_MS) < FLASH_ON_MS;
      // Umgekehrt, wenn das Licht schon an ist. Das Protokoll hat genau ein Bit fuer die
      // Scheinwerfer, also gibt es kein Fernlicht, das man aufblenden koennte - bei
      // eingeschaltetem Licht waere "an" nichts Sichtbares. Ein kurzes Aus ist das, was ein
      // Ein-Bit-System an dieser Stelle zeigen kann.
      head = on ? !baseHead : baseHead;
      // v0.9.44 GEMELDET: "Bei der Lichthupe blinken nun die Bremslichter. Mach es so, dass
      // beide Lichter an und aus gehen und nicht das Bremslicht an und das Vorderlicht aus."
      // Hier stand bis v0.9.43 ein erzwungenes Bremslicht-Bit, solange der Scheinwerfer aus
      // war (auf eine fruehere Meldung, das Heck solle nicht mitblinken). Das Protokoll hat
      // kein eigenes Ruecklicht-Bit - die Firmware schaltet das Ruecklicht mit dem
      // Scheinwerfer. Ohne den Eingriff gehen also vorn und hinten GEMEINSAM aus und an;
      // das Bremslicht bleibt beim echten Bremsen. Wie bei Auto 2 (headlichtVon).
    } else if (lightFx.damage) {
      head = Math.floor(now / 90) % 2 === 0;    // fast, agitated flicker
    } else if (lightFx.fuel) {
      head = Math.floor(now / 350) % 2 === 0;   // slow, deliberate blink
    } else if (now < lightFx.batteryUntil) {
      // Akku-Warnblinken: zehn Umschaltphasen wie blinkCar(), aus der Uhr abgeleitet.
      const elapsed = BATT_BLINK_MS - (lightFx.batteryUntil - now);
      head = (Math.floor(elapsed / BATT_BLINK_HALF_MS) % 2 === 0) ? !baseHead : baseHead;
    } else if (pitState !== 'off') {
      // ---- BOXENMODUS: DASSELBE BLINKEN WIE BEI EINEM GHOST -----------------------
      //
      // BESTELLT: "Beim Pit-Modus sowohl bei gesteuertem Auto als auch NPC Lichter passend
      // blinken lassen."
      //
      // "Passend" heisst hier woertlich: DERSELBE Rhythmus, den ein Ghost in der Box
      // zeigt. pitBlinkMuster() steht in 90-ghosts.js und wird von dort mitbenutzt - ein
      // zweiter Doppelblitz mit eigenen Zahlen waere ein zweites Zeichen fuer dieselbe
      // Sache, und spaetestens beim ersten Nachjustieren saehen die beiden verschieden aus.
      //
      // ZUR LADEZEIT gaebe es die Funktion noch nicht (90-ghosts.js ist eine SPAETERE
      // Datei), zur Laufzeit schon: resolveLights() haengt am Fahrtakt. Die typeof-Pruefung
      // ist trotzdem da, und sie ist sicher - bei einer function-Deklaration greift die
      // Hochziehung, anders als bei einem let in der temporalen Todeszone.
      //
      // BEZUG IST DIE UHR und nicht der Beginn des Boxenmodus: der Fahrer faehrt selbst
      // herein, es gibt also keinen Moment, ab dem gezaehlt wuerde. Das Muster ist ohnehin
      // periodisch, die Phase ist damit beliebig.
      //
      // NACH Schaden und Tank, VOR nichts: eine leuchtende Warnung schlaegt eine Anzeige.
      // Und die Lichthupe schlaegt alles, weil sie eine Absicht des Fahrers ist.
      if (typeof pitBlinkMuster === 'function') {
        head = pitBlinkMuster(now % 100000) ? !baseHead : baseHead;
      }
    }
    // Rain light: the FIA-style double pulse on the rear lamp. An actual brake application
    // takes precedence — a rain light must never be mistaken for braking, or the other way
    // round.
    if (!brake && lightFx.rain) {
      const ph = now % 1100;
      brake = (ph < 90) || (ph >= 200 && ph < 290);
    }
    lightBits = trackModeBit() | (head ? LIGHT_HEAD : 0) | (brake ? LIGHT_BRAKE : 0);
    return { head, brake };
  }

  function triggerHeadlightFlash() {
    if (rennZeitJetzt() < lightFx.flashUntil) return;   // already flashing; ignore a double tap
    lightFx.flashUntil = rennZeitJetzt() + FLASH_MS;
    showHudToast('Lichthupe');
    playFlashSound();
  }

  // Akku-Warnblinken fuer das Fahrerauto: zehn Umschaltphasen, ohne Gas oder Lenkung zu
  // beruehren. Andere Autos nutzen blinkCar() aus 90-ghosts.js.
  function lichtBatterieBlink() {
    if (rennZeitJetzt() < lightFx.batteryUntil) return;
    lightFx.batteryUntil = rennZeitJetzt() + BATT_BLINK_MS;
  }

  // ---- DIESELBE LICHTHUPE FUER AUTO 2 -----------------------------------------------
  //
  // BESTELLT: "Spieler 2 soll auch funktionierende Knoepfe haben fuer: ... Lichthupe."
  //
  // EIN EIGENER ZUSTAND, keine Erweiterung von lightFx.flashUntil: die Lichthupe ist die
  // Absicht EINES Fahrers an das Auto vor ihm. Ein gemeinsamer Zustand liesse Spieler 1s
  // Knopf auch Auto 2 blitzen lassen und umgekehrt - zwei Fahrer, ein Blinklicht waere
  // keine Lichthupe mehr, sondern ein Zufall.
  let flash2Until = 0;
  function flashVon(z) {
    if (rennZeitJetzt() < z.flashBis) return;
    z.flashBis = rennZeitJetzt() + FLASH_MS;
    showHudToast('P' + z.nr + ': Lichthupe');
    playFlashSound();
  }
  function triggerHeadlightFlash2() { flashVon(zusatzPlatz(2)); }

  // Der Kopfblitz von Auto 2, gerufen aus spielerZweiSenden() in 20-protocol.js. Dieselbe
  // Rechnung wie im Blitzteil von resolveLights() oben (FLASH_MS/FLASH_PERIOD_MS/
  // FLASH_ON_MS sind gemeinsame Konstanten), aber OHNE Schaden-, Tank- oder Regenlicht -
  // die haengen an Zaehlern, die es fuer Auto 2 in dieser schmalen Fassung nicht gibt.
  function headlichtVon(z, baseHead) {
    const now = rennZeitJetzt();
    if (now >= z.flashBis) return baseHead;
    const elapsed = FLASH_MS - (z.flashBis - now);
    const on = (elapsed % FLASH_PERIOD_MS) < FLASH_ON_MS;
    return on ? !baseHead : baseHead;
  }
  function headlichtZwei(baseHead) { return headlichtVon(zusatzPlatz(2), baseHead); }

  // Drei Toene zur Wahl, alle gerechnet und keine Aufnahme. Pixabay-Material haette ich
  // herunterladen muessen, und das ist ein Schritt nach draussen, den ich nicht ohne
  // Rueckfrage gehe - dazu kommt die Anweisung, Toene selbst zu erzeugen. Standard aus: ein
  // Auto macht bei der Lichthupe kein Geraeusch, das hier ist eine Rueckmeldung fuer den
  // Fahrer und keine Simulation.
  function playFlashSound() {
    const sel = $('flash-sound');
    const kind = sel ? sel.value : 'none';
    if (kind === 'none' || !audioCtx || !soundEnabled) return;
    // Aufnahmen zuerst. Nicht geladen heisst still statt Rueckfall auf einen gerechneten
    // Ton: wer die Ziege gewaehlt hat, will keinen Blip hoeren.
    if (kind.startsWith('horn_')) {
      const buf = fxBuffers.horns[kind];
      if (buf) { playFx(buf, 0.85); return; }
      // Fehlt die Datei, ist fast immer das Verzeichnis veraltet - deshalb steht die Abhilfe
      // gleich dabei, statt nur "nicht geladen".
      const known = Object.keys(fxBuffers.horns).length;
      log('Hupe nicht geladen: ' + kind + (known ? '' : ': es ist keine einzige Hupe '
          + 'geladen. Seite neu laden (Strg+Umschalt+R), dann ist audio/fx.json aktuell.'),
          'err');
      showHudToast('HUPE NICHT GELADEN');
      return;
    }
    // HIER STANDEN DREI GERECHNETE TOENE - Relais-Klacken, Zweiklang, Blip -, und sie
    // sind heraus. Sie waren als Rueckfall gedacht, solange keine Aufnahmen dabei waren;
    // jetzt sind sechs Aufnahmen dabei, und drei synthetische Ersatztoene daneben sind
    // eine Wahl ohne Gewinn.
    //
    // Der Zweig ist damit vollstaendig: 'none' und die sechs horn_*-Aufnahmen. Alles
    // andere kann nicht mehr im Menue stehen, und ein stiller Rueckfall waere hier das
    // Falsche - wer eine Ziege gewaehlt hat, will keinen Blip hoeren.
    log('Unbekannter Lichthupenton: ' + kind, 'err');
  }

  function updateDamageBlink() {
    lightFx.damage = damage >= 100;
    lightFx.fuel = fuel <= 0;
  }

  // Der Lichtschaden wurde bisher gesetzt und nie zurueckgenommen: es gab im ganzen
  // Projekt keine Zuweisung lightDamage.front = false. Boxenstopp-Reparatur,
  // resetCarState() und die Taste R setzen alle nur damage = 0, waehrend der Tooltip
  // ausdruecklich "Boxenstopp repariert" verspricht. Nach einem Crash blieben die Lichter
  // also fuer den Rest der Sitzung aus.
  //
  // Statt an den drei Stellen je eine Ruecknahme einzubauen, wird der Zustand hier aus dem
  // Schaden ABGELEITET. Das ist die eine Stelle, die alle drei Wege ohnehin durchlaufen
  // (updateDamageFuelUI ruft es), es deckt auch das kontinuierliche Absenken waehrend der
  // Reparatur ab, und zwei Werte, von denen einer aus dem anderen folgt, koennen so gar
  // nicht erst auseinanderlaufen.
  //
  // Welches ENDE getroffen wurde, folgt nicht aus dem Schaden - das bleibt in
  // registerCrash(). Hier wird nur geloescht, nie gesetzt.
  function syncLightDamage() {
    if (damage >= LIGHT_DEAD_DAMAGE) return;
    if (!lightDamage.front && !lightDamage.rear) return;
    lightDamage.front = false;
    lightDamage.rear = false;
    updateLightTellTales();
    log('Beleuchtung wieder in Ordnung (Schaden unter ' + LIGHT_DEAD_DAMAGE + ' %).', 'ok');
  }

  // Hier standen fuenf Schreibvorgaenge auf #fuel-bar, #fuel-liters und #damage-bar -
  // Balken der entfernten alten Karte. Die Funktion sah aus, als malte sie drei Balken, und
  // malte keinen einzigen; die echten liegen im Cockpitstreifen und werden von
  // updateRaceScreen() gezeichnet.
  //
  // Was BLEIBT, ist der Grund, warum diese Funktion ueberhaupt existiert: sie ist die eine
  // Stelle, die alle Wege durchlaufen, die Tank oder Schaden aendern. syncLightDamage()
  // haengt daran, und updateDamageBlink() auch.
  function updateDamageFuelUI() {
    syncLightDamage();
    updateDamageBlink();
  }

  // Called from sendControlValue for every command, right after topSpeedScale — depletes
  // fuel proportional to real elapsed time and throttle magnitude, caps output near empty
  // (never a hard stop), and applies a small capped damage penalty.
  // Wall-clock seconds, not packet counts: the notify rate is not constant, so counting
  // packets would weight a slow stretch differently from a fast one.
  let trackTimeOn = 0, trackTimeOff = 0, trackTimeLast = null, trackTimeUiLast = 0;

  // ---- Actual ground speed, measured rather than scaled ----
  // The displayed speed is simulated: internal units times TACHO_SCALE (68.1, v0.9.39), so
  // full throttle reads 272 km/h. It was never checked against the car. Measuring
  // the btsnoop logs says a lap of 3 straights and 8 curves is 4.39 m and takes 7.2 s, i.e.
  // the car really does about 2.2 km/h, and roughly 2 km/h at the moment the display says
  // 100. So a fixed divisor would be somewhere around 1:50 - but the two are not
  // proportional, because the real car saturates with throttle while the simulation does
  // not. Hence no divisor: the tile crossings give the true speed directly and calibrate
  // themselves, and any future drift in REAL_SCALE shows up here instead of hiding.
  // Start/Ziel ~40 cm: in gleichen Computerrunden 6 % kuerzer als eine Gerade (v0.9.39).
  const TILE_LEN_M = { 0x01: 0.40, 0x02: 0.43 };
  const CURVE_LEN_M = TRACK_RADIUS_CM / 100 * (TRACK_TURN_DEG * Math.PI / 180);
  const REAL_SPEED_WINDOW = 3;                       // tiles to average over
  let realTileCount = null, realTileTime = null, realTileType = null;
  let realSpeedSamples = [], realSpeedKmh = null;

  function tileLengthM(type) {
    if (TILE_LEN_M[type] !== undefined) return TILE_LEN_M[type];
    if (type === TILE_TYPE.CURVE_LEFT || type === TILE_TYPE.CURVE_RIGHT) return CURVE_LEN_M;
    // v1.3.132: die 30-Grad-Teile - weit mit Radius 2 (1,12 m), klein mit dem Radius der 60-Grad-Kurve.
    if (type === TILE_TYPE.WEIT_LEFT || type === TILE_TYPE.WEIT_RIGHT) return TRACK_R2_CM / 100 * (Math.PI / 6);
    if (type === TILE_TYPE.KLEIN_LEFT || type === TILE_TYPE.KLEIN_RIGHT) return TRACK_RADIUS_CM / 100 * (Math.PI / 6);
    // v0.9.39: beide Haarnadeln, MIT der geraden Sektion davor (21,9 cm).
    if (type === TILE_TYPE.HAIRPIN || type === TILE_TYPE.HAIRPIN_LEFT) {
      return TRACK_HAIRPIN_RADIUS_CM / 100 * (TRACK_HAIRPIN_DEG * Math.PI / 180)
           + TRACK_HAIRPIN_LEAD_CM / 100;
    }
    return null;                                     // off track, or a code we cannot size
  }

  function realSpeedTick(counter, type) {
    const now = rennZeitJetzt();
    if (realTileCount === null) {
      realTileCount = counter; realTileTime = now; realTileType = type;
      return;
    }
    if (counter === realTileCount) return;
    const step = (counter - realTileCount + 256) % 256;
    const dt = (now - realTileTime) / 1000;
    // The length belongs to the tile just LEFT, whose type was read at the previous
    // increment - the type in this packet is the tile now being entered. Getting that one
    // step wrong is what first gave me a wrong answer when analysing the logs.
    const len = tileLengthM(realTileType);
    realTileCount = counter; realTileTime = now; realTileType = type;
    // A dropped packet makes two tiles look like one and reports double the speed. In the
    // raw log data exactly that produced an apparent 14.25 km/h against a true 2.8. So a
    // step of more than one is thrown away rather than divided by the step count: we do not
    // know WHEN the missed crossing happened, so the average would be a guess.
    if (step !== 1 || len === null || dt <= 0.02 || dt > 6) return;
    realSpeedSamples.push(len / dt * 3.6);
    while (realSpeedSamples.length > REAL_SPEED_WINDOW) realSpeedSamples.shift();
    realSpeedKmh = realSpeedSamples.reduce((a, b) => a + b, 0) / realSpeedSamples.length;
    paintRealSpeed();
  }

  function realSpeedReset() {
    realTileCount = null; realTileTime = null; realTileType = null;
    realSpeedSamples = []; realSpeedKmh = null;
    paintRealSpeed();
  }

  function paintRealSpeed() {
    const el = $('dash-real-kmh');
    if (!el) return;
    if (realSpeedKmh === null) {
      el.textContent = '\u2013';
      $('dash-real-ratio').textContent = '';
      return;
    }
    el.textContent = realSpeedKmh.toFixed(2);
    // The ratio against the simulated figure, with the target named. The cars are 1:50, so
    // 50 is what this should read; anything else is the calibration drifting, and having it
    // on screen means that shows up while driving instead of staying an assumption inside a
    // constant. The two curves have different shapes - the real car is linear in throttle,
    // the simulation has drag - so expect it to wander either side of 50 rather than sit on
    // it. A steady offset in one direction is the signal worth acting on.
    const sim = Math.abs(physEngine.state.speedKmh) * TACHO_SCALE;
    const el2 = $('dash-real-ratio');
    if (sim > 5 && realSpeedKmh > 0.05) {
      const f = sim / realSpeedKmh;
      el2.textContent = '(simuliert ' + Math.round(sim) + ', Faktor ' + f.toFixed(0) + ', soll 50)';
      el2.style.color = Math.abs(f - 50) > 15 ? 'var(--warn)' : '';
    } else {
      el2.textContent = '';
      el2.style.color = '';
    }
  }

  function updateLightTellTales() {
    const el = $('dash-light-dmg');
    if (el) {
      el.textContent = lightDamage.front && lightDamage.rear ? 'VORN + HINTEN DEFEKT'
                     : lightDamage.front ? 'SCHEINWERFER DEFEKT'
                     : lightDamage.rear ? 'RUECKLEUCHTEN DEFEKT' : '';
    }
    // The cockpit headlight symbol goes dark and says why, instead of claiming the lights
    // are on while the car is sending them off.
    const lamp = $('race-light');
    if (lamp) {
      lamp.style.opacity = lightDamage.front ? '0.25' : '';
      lamp.setAttribute('aria-label', lightDamage.front ? 'Scheinwerfer defekt' : 'Scheinwerfer');
      const box = $('race-light-box');
      if (box) box.title = lightDamage.front
        ? 'Scheinwerfer defekt \u2013 geht unter ' + LIGHT_DEAD_DAMAGE + ' % Schaden wieder'
        : 'Licht an/aus';
    }
  }

  function trackTimeTick(onTrack) {
    const now = rennZeitJetzt();
    if (trackTimeLast !== null) {
      // Capped like the fuel tick: a tab that was in the background for a minute must not
      // book that minute as driving.
      const dt = Math.min(0.5, (now - trackTimeLast) / 1000);
      if (onTrack) trackTimeOn += dt; else trackTimeOff += dt;
    }
    trackTimeLast = now;
    if (now - trackTimeUiLast > 400) { trackTimeUiLast = now; paintTrackTime(); }
  }

  function trackTimeReset() {
    trackTimeOn = 0; trackTimeOff = 0; trackTimeLast = null;
    paintTrackTime();
  }

  function mmss(sec) {
    const m = Math.floor(sec / 60), r = Math.floor(sec % 60);
    return m + ':' + String(r).padStart(2, '0');
  }

  function paintTrackTime() {
    const on = $('dash-time-on'), off = $('dash-time-off'), sh = $('dash-time-share');
    if (!on) return;
    on.textContent = mmss(trackTimeOn);
    off.textContent = mmss(trackTimeOff);
    const tot = trackTimeOn + trackTimeOff;
    sh.textContent = tot > 1 ? '(' + Math.round(trackTimeOff / tot * 100) + ' % abseits)' : '';
    // Coloured only once it is worth looking at. A single lost packet is not a cut.
    off.style.color = tot > 5 && trackTimeOff / tot > 0.1 ? 'var(--warn)' : '';
  }

  let fuelUiLastPaint = 0;
  // Two beeps at ten per cent, one at twenty: the count carries the urgency, so the driver
  // does not have to look away from the track to learn which mark went by.
  const FUEL_WARNINGS = [{ pct: 20, beeps: 1 }, { pct: 10, beeps: 2 }];
  // NUR NOCH DER VERBRAUCH, keine Drosselung mehr. Bis v0.4.55 gab diese Funktion am Ende
  // fuelDamageDerate(throttle) zurueck, und der Aufrufer in sendControlValue schrieb das
  // Ergebnis auf das AUSGEHENDE BYTE - nach der Physik.
  //
  // Der Kommentar bei fuelDamageDerate begruendete die Aufspaltung damit, dass die
  // Drosselung "zweimal je Takt gefragt werden kann, ohne den Tank zweimal zu leeren".
  // Genau das war der Fehler: zweimal gefragt heisst zweimal gedrosselt. physOutThrottle ist
  // motorPWM, also simulierte Geschwindigkeit durch Hoechstgeschwindigkeit - wird der noch
  // multipliziert, sagt das Byte etwas anderes als der Tacho. Dieselbe Fehlerklasse, die beim
  // Gasfaktor schon aufgeschrieben ist.
  //
  // Jetzt drosselt nur physicsStep(), also VOR der Physik. Damit fallen Tempo, Drehzahl,
  // Gang und Motorton von selbst mit - sie haengen alle an der simulierten Geschwindigkeit -
  // und das Byte bleibt der Anteil, den der Tacho zeigt.
  //
  // Der Verbrauch bleibt unveraendert an derselben Groesse wie vorher: eine andere Bezugsgroesse
  // haette die Tankreichweite still verschoben, und die ist gegen das Fahren eingestellt.
  // `wer` ist 1, wenn nichts dasteht - die Aufrufstelle in sendControlValue() bleibt
  // unveraendert. Auto 2 ruft es aus physicsStep2().
  //
  // ZWEI DINGE SIND FUER AUTO 2 ABSICHTLICH ANDERS, und beide sind Anzeige und nicht
  // Regel: der Balken im Cockpit gehoert Auto 1 (fuer Auto 2 steht der Stand auf seinem
  // eigenen Schirm), und die Boxen-Ausnahme `pitState !== 'servicing'` gilt nur fuer
  // Auto 1, weil nur Auto 1 in die Box fahren kann.
  function fuelTankTick(throttle, wer) {
    if (rennPauseAktiv()) return;
    if (typeof VF !== 'undefined' && VF && VF.aktiv && (VF.rallye || (VF.frei && VF.frei.openWorld))) {
      physEngine.state.fuelLoad = 0;
      fuelLastTickTime = rennZeitJetzt();
      return;
    }
    if (wer >= 2) return tankTickVon(zusatzPlatz(wer), throttle);
    const now = rennZeitJetzt();
    if (fuelLastTickTime !== null && pitState !== 'servicing') {
      // ---- NIE NEGATIV, und das ist keine Vorsicht, sondern ein gefundener Fehler ----
      //
      // Ein negatives dt laesst den Tank STEIGEN: stand - gas * dt * rate wird mit dt < 0
      // zu einer Addition. Gefunden hat es ein Prueflauf, der die Uhr faelscht und dabei
      // ZURUECK stellte - der Tank ging von 1,5 auf 5,5 Prozent.
      //
      // Im Betrieb laeuft rennZeitJetzt() monoton, der Fall kam also nie vor. "Kam nie vor" ist
      // aber kein Schutz, sondern Glueck: eine Zeitumstellung des Systems, eine
      // Zeitsynchronisierung im Hintergrund oder der naechste Prueflauf genuegen. Und ein
      // Tank, der voller wird, ist ein Fehler, den man niemandem erklaeren kann.
      const dt = Math.max(0, Math.min(0.5, (now - fuelLastTickTime) / 1000));
      const fuelBefore = fuel;
      // zevVerbrauch: 2 bei einem Tank-Leck (Zufallsevents), sonst 1 - ein Array-Zugriff je Takt.
      // v1.4.54: setupVerbrauch = Motorkennfeld aus dem Setup (98i-setup.js), sonst 1.
      // v1.5: Karriere-Upgrade Spritverbrauch (98l-karriere.js), ausserhalb der Karriere 1.
      fuel = Math.max(0, fuel - Math.abs(throttle) * dt * fuelDrainPerSec * zevVerbrauch[1] * (physEngine.state.setupVerbrauch || 1)
        * (typeof vfSpritFaktor === 'function' ? vfSpritFaktor() : 1)   // v1.8.78: Tankverbrauch der virtuellen Garage (ausserhalb 1)
        * (typeof karriereUpgrade === 'function' ? karriereUpgrade('sprit') : 1)
        // v1.6.58 BESTELLT: im virtuellen Drift (X ist die Handbremse, kein Boxenstopp) kein Spritverbrauch.
        * (typeof vfDriftOhneSprit === 'function' && vfDriftOhneSprit() ? 0 : 1));
      // Edge-triggered: without this it would rumble again on every 45ms heartbeat.
      if (fuelBefore > 0 && fuel <= 0) {
        padRumble(0.2, 0.12, 160, 'meldung');
        log('Tank leer.', 'err');
      }
      // Once per tank, each. Falling PAST the mark triggers; rising back above it re-arms,
      // so a partial refuel to 15 % warns again at 10 % but not at 20 %. A single flag per
      // level would have gone quiet for the rest of the session after the first stint.
      for (const w of FUEL_WARNINGS) {
        if (fuelBefore > w.pct && fuel <= w.pct) {
          playFuelWarning(w.beeps);
          showHudToast('Tank ' + fuelLiters(fuel) + ' l');
          log('Tankwarnung bei ' + w.pct + ' %.', 'warn');
        }
      }
      // Repaint at ~5Hz, not on every one of the ~22 heartbeats per second: the bars
      // can't show more detail than that anyway, and the DOM writes were pure overhead
      // on the same thread that has to keep the send cadence steady.
      if (now - fuelUiLastPaint > 200) { fuelUiLastPaint = now; updateDamageFuelUI(); }
    }
    // Hand the tank level to the physics: the engine must not reach out for globals.
    physEngine.state.fuelLoad = Math.max(0, Math.min(1, fuel / 100));
    fuelLastTickTime = now;
  }

  function tankTickVon(z, throttle) {
    if (rennPauseAktiv()) return;
    const now = rennZeitJetzt();
    if (z.tank.letzterTick !== null) {
      const dt = Math.max(0, Math.min(0.5, (now - z.tank.letzterTick) / 1000));
      const vorher = z.tank.stand;
      // DERSELBE Verbrauchsregler wie bei Auto 1. Zwei Regler waeren zwei Zahlen fuer
      // dieselbe Sache - und ungleiche Regeln waeren schlimmer als keine, das ist die
      // Zusage, unter der dieser Modus gebaut ist.
      z.tank.stand = Math.max(0, z.tank.stand
                                   - Math.abs(throttle) * dt * fuelDrainPerSec * zevVerbrauch[z.nr] * (z.motor.state.setupVerbrauch || 1)
                                   * (typeof vfSpritFaktor === 'function' ? vfSpritFaktor() : 1));   // v1.8.78
      // Flankengetriggert, wie bei Auto 1: ohne das brummte es in jedem 45-ms-Takt neu.
      if (vorher > 0 && z.tank.stand <= 0) {
        padRumble(0.2, 0.12, 160, 'meldung', z.nr);
        log('P' + z.nr + ': Tank leer.', 'err');
      }
      for (const w of FUEL_WARNINGS) {
        if (vorher > w.pct && z.tank.stand <= w.pct) {
          // OHNE Tonfolge: playFuelWarning() ist eine Stimme, und zwei Warnfolgen
          // uebereinander sind fuer beide Fahrer nicht mehr zuzuordnen. Der Stoss geht an
          // seinen Pad, die Meldung ins Band - beides hat eine Adresse.
          padRumble(0.2, 0.12, 160, 'meldung', z.nr);
          showHudToast('P' + z.nr + ': Tank ' + fuelLiters(z.tank.stand) + ' l');
          log('P' + z.nr + ': Tankwarnung bei ' + w.pct + ' %.', 'warn');
        }
      }
    }
    z.motor.state.fuelLoad = Math.max(0, Math.min(1, z.tank.stand / 100));
    z.tank.letzterTick = now;
  }
  function tankZweiTick(throttle) { tankTickVon(zusatzPlatz(2), throttle); }

  // The derate ALONE, with no side effects, so it can be asked twice per tick without
  // draining the tank twice. That split is the whole point: physicsStep() was feeding the
  // RAW stick value into the simulation while this reduction only ever reached the car, so
  // an empty tank still read 200 km/h on the display and still set lap times as if nothing
  // were wrong. The car crawled, the simulation did not know.
  // Der Deckel, den ein leerer Tank aufs Gas legt, und die Zeitkonstante, mit der er
  // zugeht. Ohne sie faellt die Gaseingabe in EINEM Takt von 1,0 auf 0,15 - das war der
  // Sprung, der als "abrupt abbremsen" gemeldet war. Mit ihr geht das Gas ueber knapp zwei
  // Sekunden zurueck: der Motor laeuft trocken, statt abgeschaltet zu werden, und die
  // Simulation rollt von selbst aus.
  //
  // NUR IN EINE RICHTUNG langsam. Zugehen darf Zeit brauchen, Aufgehen nicht: nach dem
  // Tanken muss das Gas sofort da sein, sonst faehrt man zwei Sekunden lang aus der Box,
  // ohne zu wissen warum.
  const FUEL_CUT_EMPTY = 0.15;
  const FUEL_CUT_TAU = 0.6;
  function fuelCutTarget(wer) {
    const stand = wer >= 2 ? zusatzPlatz(wer).tank.stand : fuel;
    return stand <= 0 ? FUEL_CUT_EMPTY : 1;
  }

  // Die Rampe von Auto 2. Sie laeuft in physicsStep2(), also dort, wo es ein verlaessliches
  // dt gibt - genau wie bei Auto 1, und aus demselben Grund: ein Tank, der leer wird, soll
  // das Gas ueber knapp zwei Sekunden wegnehmen und nicht in einem Takt.
  function tankCutRampeVon(z, dt) {
    const ziel = fuelCutTarget(z.nr);
    if (ziel > z.tank.cut) z.tank.cut = ziel;          // Tanken wirkt sofort
    else z.tank.cut += (ziel - z.tank.cut) * (1 - Math.exp(-dt / FUEL_CUT_TAU));
    return z.tank.cut;
  }
  function tankZweiCutRampe(dt) { return tankCutRampeVon(zusatzPlatz(2), dt); }

  function tankZweiStand() { return tankZwei.stand; }

  // Den Verbrauchstakt vergessen. Gebraucht von Prueflaeufen mit eigener Zeitbasis:
  // ohne das rechnet der erste Takt ein dt zwischen zwei verschiedenen Uhren.
  function tankZweiTaktVergessen() { tankZwei.letzterTick = null; }

  // `cut` ist ein ARGUMENT und kein Zustand hier drin: diese Funktion ist
  // seitenwirkungsfrei, und das soll sie bleiben. Die Rampe laeuft in physicsStep(), also an
  // der einzigen Stelle mit einem verlaesslichen dt. Waere sie hier, haette sie der
  // Notlauf-Test verbogen - der ruft zweimal synchron hintereinander, und dort ist dt null.
  //
  // Ohne Argument gilt der Sofortwert. Damit sagt fuelDamageDerate(1) bei leerem Tank
  // weiterhin genau FUEL_CUT_EMPTY, und der vorhandene Test prueft unveraendert weiter.
  // `wer` waehlt den Schadenswert und den Motor. Ohne Angabe ist es Auto 1, die vorhandene
  // Aufrufstelle in physicsStep() bleibt also unveraendert.
  function fuelDamageDerate(throttle, cut, wer) {
    let out = throttle;
    const schaden = schadenVon(wer);
    const motor = motorVon(wer || 1);
    const c = cut === undefined ? fuelCutTarget(wer) : cut;
    if (c < 1) out = Math.max(-c, Math.min(c, out));
    // Totalled: limp home. Deliberately still drivable so the car never strands itself
    // out on the track — a pit stop clears it.
    out *= 1 - (schaden / 100) * 0.3;
    if (schaden >= 100) out *= 0.5;
    out = derbyRuckeln(wer || 1, out);
    // ...except it did not. Empty tank AND total damage multiplied down to 0.0525, well
    // below minMoveThrottle (0.16), which is the byte range where the car twitches instead
    // of moving: the same dead band that caused the crawling near standstill, reached by a
    // different path. So while the driver is actually asking for throttle, the limp value
    // gets a FLOOR rather than only a series of reductions. It stays humiliatingly slow,
    // but it moves, which is the entire point of a limp mode.
    const floor = motor.config.minMoveThrottle * 1.05;
    if (throttle > 0.02 && out > 0 && out < floor) out = floor;
    if (throttle < -0.02 && out < 0 && out > -floor) out = -floor;
    return out;
  }

  // There used to be TWO pit stops: a fixed four-second one on this button that simply set
  // fuel to 100 and damage to 0, and the pit-lane service reached by driving over the
  // marker, which scales with how long you actually stand there and changes tyres. Keeping
  // both meant the button quietly handed out a better result than driving in properly. The
  // button now enters the same service, so there is one pit stop with two ways in.
  // Fresh rubber: cold and unworn. Called when the crew fits tyres and at the green light,
  // which is exactly when a real car leaves on new or cooled-down tyres.
  function resetTyres(motor) {
    const m = motor || physEngine;
    // Mit Reifenwaermer auf Betriebstemperatur, ohne auf Umgebung. tyreOptimalC und nicht
    // ein eigener Wert: ein Waermer bringt den Reifen in sein Griff-Fenster, und zwei Zahlen
    // fuer dasselbe Fenster laufen auseinander.
    const startTemp = m.config.tyreBlankets
      ? m.config.tyreOptimalC : m.config.tyreAmbientC;
    m.state.tyreTempC = startTemp;
    m.state.tyreWear = 0;
    // Links und rechts MUESSEN mit. Ohne diese zwei Zeilen setzt der Boxenstopp den
    // Mittelwert auf 0 und die Seiten stehen weiter bei 0,4: das Cockpit zeigt heile Reifen
    // und das Auto zieht immer noch. Genau so laufen zwei Darstellungen derselben Sache
    // auseinander.
    m.state.tyreWearL = 0;
    m.state.tyreWearR = 0;
    m.state.tyrePull = 0;
    // Die VIER Raeder muessen mit, sonst setzt der Boxenstopp die Mittelwerte auf 0 und die
    // vier Felder im Cockpit zeigen weiter Abnutzung. Genau diese Sorte Auslassung hat schon
    // einmal dazu gefuehrt, dass die Kachel dem Toast widersprach - und man glaubt dem, was
    // man sieht. Beim naechsten Takt werden die Mittelwerte aus den vier GERECHNET, also
    // reicht es nicht, nur die Mittelwerte zu nullen: sie waeren sofort wieder da.
    // HINEINSCHREIBEN und nicht ersetzen. Ein neues Array zu setzen laesst jeden Leser,
    // der die alte Referenz haelt, in eine Leiche schreiben - dieselbe Klasse wie die flache
    // Zustandskopie in den Messaufbauten. Hier haelt gerade niemand eine; es so zu lassen
    // waere die Sorte Entscheidung, die beim naechsten Leser teuer wird.
    for (let i = 0; i < 4; i++) {
      m.state.tyreWear4[i] = 0;
      m.state.tyreTemp4[i] = startTemp;
    }
    m.state.tyreGrip = 1;
    // Die BREMSSCHEIBEN werden hier ausdruecklich NICHT gekuehlt. Ein Boxenstopp dauert
    // Sekunden, und Scheiben kuehlen darin nicht auf Umgebungstemperatur. Reifen werden
    // gewechselt, Scheiben nicht - wer nach dem Stopp mit heisser Bremse herausfaehrt, hat
    // sie auch in echt.
  }

  // Pressing the button no longer demands a standstill. It arms the pit lane, exactly as
  // driving over the marker does, and pitLaneTick() takes it from there:
  //   off --(button)--> limited --(car stops)--> servicing --(drive away)--> off
  // That is how a real pit entry works, and it means one state machine serves both ways in.
  // Aborting takes TWO presses in quick succession. A single press used to cancel, which
  // is the wrong default for a button you reach for while driving: one stray press in the
  // pit lane threw away the stop. Two presses inside the window is a deliberate act.
  // PIT_CANCEL_WINDOW_MS (700 ms) ist mit dem Doppeltippen entfallen - siehe
  // requestPitStop(). `pitLastPress` bleibt: es haelt fest, wann zuletzt gedrueckt wurde,
  // und der Pruefstand liest es.
  // After an abort the pit marker must stay quiet for a moment, or cancelling while still
  // standing on the marker would immediately re-arm the limiter.
  const PIT_REARM_BLOCK_MS = 2500;
  let pitLastPress = 0;
  let pitRearmBlockedUntil = 0;

  // ---- What the crew is actually going to do ----
  // The service used to be open-ended: while the car stood still, fuel went up and damage
  // went down, for as long as the driver waited. Nothing said what was happening or when it
  // would be finished, so "when can I go?" had no answer. Now the stop has a PLAN with
  // tasks that complete, and a clear ready state.
  //
  // Tasks are only offered when their simulation is switched on: refuelling makes no sense
  // with fuel consumption off, and a tyre change makes none with tyre wear off. Repair is
  // not a choice — a damaged car gets repaired, that is what a pit stop is for. If there is
  // nothing at all to do, the stop becomes a flat PIT_EMPTY_STOP_S so that entering the pits
  // still costs something, rather than being free.
  // Mean tyre-change time. The ACTUAL time is drawn per stop with a small spread, because
  // a crew that always takes exactly 4.00 s is the one thing a real crew never is - and the
  // variance is what makes a stop feel like an event rather than a timer.
  const PIT_TYRE_CHANGE_S = 4.0;
  const PIT_TYRE_CHANGE_SD = 0.2;
  const PIT_EMPTY_STOP_S = 5.0;
  // A mandatory stop is served after this much standing time, whether or not the crew has
  // finished everything. Serving the stop and choosing to leave early are two decisions,
  // and only the first is what the rule is about.
  const PIT_MANDATORY_STAND_S = 3.0;
  let pitPlan = null;   // { refuel, tyres, repair } while a stop is armed, else null
  let pitDone = null;   // { refuel, tyres, repair } completion flags
  let pitTyreElapsed = 0;
  let pitTyreTarget = PIT_TYRE_CHANGE_S;   // drawn per stop, see PIT_TYRE_CHANGE_SD
  let pitEmptyElapsed = 0;
  let pitStandElapsed = 0;                 // total standing time this stop
  let pitStrafeBis = null;                 // v0.9.21: Standzeit, ab der die Rammstrafe abgesessen ist
  let pitNurStrafe = false;                // v1.3.88: dieser Stopp ist ein Strafstopp (Zufallsevents)
  let pitReady = false;
  // One node per looping sound. They are allowed to overlap: tyres and repair really do
  // happen at the same time, and the two were written to be separable by ear (an even
  // hammer train against slow uneven panel taps).
  const pitLoops = { wrench: null, fuel: null, repair: null };

  // Normal deviate via Box-Muller. Math.random() alone would give a flat spread, which
  // would make 3.6 s and 4.0 s equally likely - not how a pit crew's timing is
  // distributed. Clamped so an unlucky draw can never produce a negative duration.
  function gaussian(mean, sd) {
    const u = Math.max(1e-9, Math.random()), v = Math.random();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function fuelSimOn() { return fuelDrainPerSec > 0 && (typeof vfSpritFaktor !== 'function' || vfSpritFaktor() > 0); }   // v1.8.78: virtuell mit Tankverbrauch Aus: wie Regler 0
  function tyreSimOn() { return physEngine.config.tyreEffect > 0 && (typeof vfReifenFaktor !== 'function' || vfReifenFaktor() > 0); }   // v1.8.214: virtuell mit Reifenverschleiss Aus: wie Regler 0

  // ====================================================================================
  // DIE TANKMENGE: DREI STUFEN STATT JA/NEIN
  // ====================================================================================
  //
  // BESTELLT: "Lass mich beim Tanken nicht zwischen ja und nein, sondern zwischen nein,
  // 55 l (50 %) und voll (100 % / 110 l) waehlen."
  //
  // ---- WARUM DER PLAN TROTZDEM EIN WAHRHEITSWERT BLEIBEN DARF ---------------------
  //
  // pitPlan.refuel traegt jetzt eine ZAHL - 0, 50 oder 100. Und das ist der Grund, warum
  // diese Aenderung so klein ausfaellt: 0 ist falsch, 50 und 100 sind wahr. Jede
  // vorhandene Abfrage der Form `if (p.refuel)`, `!p.refuel` oder `pitPlanEmpty()` bleibt
  // damit unveraendert richtig, ohne angefasst zu werden. Nur die Stellen, die den WERT
  // brauchen - Ziel, Wort, Durchschalten -, muessen ihn lesen.
  //
  // Der Tank selbst bleibt intern 0..100; Liter sind seit v0.4 nur Anzeige
  // (FUEL_TANK_LITERS und fuelLiters() in 50-drive.js).
  const TANK_STUFEN = [0, 50, 100];

  // ---- EIN WAHRHEITSWERT HEISST WEITER, WAS ER HIESS ----------------------------
  //
  // In einer gespeicherten Sicherung oder einer aelteren Voreinstellung steht `true`. Das
  // muss weiter "voll" bedeuten und nicht 1 - sonst tankt ein geladener Plan einen Liter.
  // EINE Stelle dafuer, damit nicht jeder Leser selbst raten muss, was true heisst.
  //
  // Und ein Wert, der auf keiner Stufe liegt (aus einer Datei, von Hand geaendert), wird
  // auf die naechste gezogen statt verworfen: 60 ist erkennbar "halb gemeint".
  function tankZielNorm(v) {
    if (v === true) return 100;
    if (v === false || v === null || v === undefined) return 0;
    const n = Number(v);
    if (!isFinite(n)) return 0;
    let best = TANK_STUFEN[0];
    for (const st of TANK_STUFEN) {
      if (Math.abs(st - n) < Math.abs(best - n)) best = st;
    }
    return best;
  }

  function tankZielWeiter(v) {
    const i = TANK_STUFEN.indexOf(tankZielNorm(v));
    return TANK_STUFEN[(i + 1) % TANK_STUFEN.length];
  }

  // Das Wort in der Zeile. Die Liter werden GERECHNET und nicht geschrieben: 55 steht
  // nirgends als Zahl, es ist die Haelfte von FUEL_TANK_LITERS. Wer den Tank aendert,
  // aendert eine Zahl.
  function tankZielWort(v) {
    const z = tankZielNorm(v);
    if (z <= 0) return t('nein');
    if (z >= 100) return t('voll');
    return fuelLiters(z) + ' l';
  }

  // DIE EINE STELLE, an der aus der Vorwahl ein Plan wird. Was in pitVorwahl auf null
  // steht, entscheidet weiter die Lage - wer nichts vorwaehlt, bekommt genau den Plan von
  // vorher.
  function makePitPlan() {
    const auto = {
      refuel: (fuelSimOn() && fuel < 99.5) ? 100 : 0,
      tyres: tyreSimOn(),
      repair: damage > 0.5,
    };
    if (typeof pitVorwahl !== 'object' || !pitVorwahl) return auto;
    for (const k of ['refuel', 'tyres', 'repair']) {
      if (pitVorwahl[k] !== null && pitVorwahl[k] !== undefined) {
        // Der Tank traegt eine Stufe, die beiden anderen einen Wahrheitswert.
        auto[k] = k === 'refuel' ? tankZielNorm(pitVorwahl[k]) : !!pitVorwahl[k];
      }
    }
    return auto;
  }

  function pitPlanEmpty(p) { return !p || (!p.refuel && !p.tyres && !p.repair); }

  // Each job gets a sound that runs WHILE it runs and stops when it is done. They used to
  // be single one-shots at the start of the service, which said "something began" but never
  // "it is over" - and only the wrench had one at all.
  const PIT_LOOP_SPEC = {
    wrench: { buf: () => fxBuffers.pit, gain: 0.55 },
    fuel:   { buf: () => fxBuffers.pitFuel, gain: 0.40 },
    repair: { buf: () => fxBuffers.pitRepair, gain: 0.45 },
  };

  // ---- DER SCHRAUBER JE RADPAAR (v1.1.42) -----------------------------------------------
  // BESTELLT: "Boxenstopp-Sound: bastle einen besseren Ton aus diesem Pneumatic-Wrench-Ton" (Pixabay,
  // Jun Su; Quelle und Lizenz in audio/CREDITS.md) und "erst beide hinteren, dann beide vorderen Raeder".
  // Statt einer Schleife ueber den ganzen Wechsel spielt jedes Radpaar EINMAL die 2-s-Folge (zwei Muttern
  // loesen, Pause, zwei anziehen): das erste zu Beginn, das zweite zur Haelfte des Wechsels - genau dort,
  // wo pitWheelsOff() vom hinteren auf das vordere Paar wechselt. Rueckgabe: ein Objekt mit stop(), wie
  // eine Quelle, damit setPitLoop(…, false) es wie jede Schleife beendet.
  function schrauberPaare(dauerS, pan) {
    const buf = fxBuffers.pitPaar;
    if (!buf || !audioCtx || !soundEnabled) return null;
    const g = audioCtx.createGain();
    g.gain.value = PIT_LOOP_SPEC.wrench.gain;
    let ziel = tonZiel('fx');
    if (pan && audioCtx.createStereoPanner) {
      const p = audioCtx.createStereoPanner();
      p.pan.value = pan;
      p.connect(tonZiel('fx'));
      ziel = p;
    }
    g.connect(ziel);
    const jetzt = audioCtx.currentTime;
    const quellen = [0, Math.max(buf.duration * 0.9, (dauerS || PIT_TYRE_CHANGE_S) / PIT_RAD_PAARE.length)].map((ab) => {
      const s = audioCtx.createBufferSource();
      s.buffer = buf;
      s.connect(g);
      s.start(jetzt + ab);
      return s;
    });
    return { stop() { quellen.forEach((s) => { try { s.stop(); } catch (e) { /* schon aus */ } }); } };
  }
  function setPitLoop(which, on) {
    const spec = PIT_LOOP_SPEC[which];
    if (!spec) return;
    // v2.1.6: die neuen Boxenklänge (80j). Die alten Schleifen darunter spielen nur, solange jene nicht geladen sind.
    if (boxKlang('p1', which, on, () => pitTyreElapsed / pitTyreTarget) && on) return;
    if (on && which === 'wrench' && fxBuffers.pitPaar) {
      if (pitLoops.wrench) return;
      pitLoops.wrench = schrauberPaare(pitTyreTarget || PIT_TYRE_CHANGE_S, 0);
      return;
    }
    if (on) {
      if (pitLoops[which] || !audioCtx || !soundEnabled) return;
      const buf = spec.buf();
      if (!buf) return;                       // sample missing: silence, not a crash
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = audioCtx.createGain();
      g.gain.value = spec.gain;
      src.connect(g).connect(tonZiel('fx'));
      src.start();
      pitLoops[which] = src;
    } else if (pitLoops[which]) {
      try { pitLoops[which].stop(); } catch { /* already stopped */ }
      pitLoops[which] = null;
    }
  }

  function stopAllPitLoops() { Object.keys(PIT_LOOP_SPEC).forEach(k => setPitLoop(k, false)); }
  // BESTELLT (v0.9.28): "2-Spieler-Modus: spiele auch fuer Auto 2 die Boxenstopp-Toene ab."
  // Dieselben Schleifen wie bei Auto 1, je Spielerplatz eigene Quellen und auf SEINER
  // Stereoseite (spielerPan) - zwei Stopps gleichzeitig sollen sich nicht abschalten.
  const pitLoopsZ = {};
  // nr: Spielerplatz (2, 3) oder ein eigener Schluessel (v1.2.4: 'npc:<id>' fuer NPC-Boxenstopps); pan optional.
  function setPitLoopFuer(nr, which, on, pan) {
    const spec = PIT_LOOP_SPEC[which];
    if (!spec) return;
    if (boxKlang(nr, which, on, () => { const z = zusatzPlatz(nr); return z ? z.box.standS / (z.box.reifenS || PIT_TYRE_CHANGE_S) : 0; }) && on) return;   // v2.1.6 (80j)
    const l = pitLoopsZ[nr] || (pitLoopsZ[nr] = {});
    if (on && which === 'wrench' && fxBuffers.pitPaar) {
      if (l.wrench) return;
      l.wrench = schrauberPaare(PIT_TYRE_CHANGE_S, typeof spielerPan === 'function' ? spielerPan(nr) : 0);
      return;
    }
    if (on) {
      if (l[which] || !audioCtx || !soundEnabled) return;
      const buf = spec.buf();
      if (!buf) return;
      const src = audioCtx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const g = audioCtx.createGain();
      g.gain.value = spec.gain;
      let ziel = tonZiel('fx');
      if (audioCtx.createStereoPanner && (pan !== undefined || typeof spielerPan === 'function')) {
        const p = audioCtx.createStereoPanner();
        p.pan.value = pan !== undefined ? pan : spielerPan(nr);
        p.connect(tonZiel('fx'));
        ziel = p;
      }
      src.connect(g).connect(ziel);
      src.start();
      l[which] = src;
    } else if (l[which]) {
      try { l[which].stop(); } catch { /* schon gestoppt */ }
      l[which] = null;
    }
  }
  function stopPitLoopsFuer(nr) { Object.keys(PIT_LOOP_SPEC).forEach((k) => setPitLoopFuer(nr, k, false)); }

  // Kept as a thin alias: the tyre change is the one loop other code refers to by name.
  // setPitWrench(on) stand hier und war ein Einzeiler um setPitLoop('wrench', on), den
  // niemand rief - der Schrauberton wird direkt ueber setPitLoop gestartet.

  // The pad buzzes for as long as ANY job is running, so the hands know the stop is still
  // going without looking. Re-armed on a timer because a rumble effect has a fixed
  // duration - there is no "hold until further notice" in the Gamepad API.
  let pitRumbleAt = 0;
  function pitRumbleWhileWorking(anyRunning) {
    if (!anyRunning) return;
    const now = rennZeitJetzt();
    if (now - pitRumbleAt < 180) return;
    pitRumbleAt = now;
    padRumble(0.16, 0.10, 200, 'box');
  }

  // Wheels off means the car cannot move, whatever the driver asks for. Once they are back
  // on, the throttle is free again - and using it is how you leave, which is exactly what
  // "sobald das fertig ist bedeutet Gas geben auch Ende" describes.
  // Die Reihenfolge, in der die Raeder gewechselt werden. Indizes wie ueberall im Modell: 0 vorne links,
  // 1 vorne rechts, 2 hinten links, 3 hinten rechts.
  // v1.1.42 BESTELLT: "Mach, dass die Reifen nicht mehr einer nach dem anderen gewechselt werden, sondern
  // erst beide hinteren, dann beide vorderen." Zwei Fenster statt vier; in jedem sind beide Raeder des
  // Paares gleichzeitig ab (zwei Mechaniker). EINE Liste fuer Anzeige und Ton.
  const PIT_RAD_PAARE = [[2, 3], [0, 1]];
  // Wie lange ein Paar innerhalb seines Fensters ABGEBAUT ist. Zwei Drittel: dann sieht man zwei deutliche
  // Ausfaelle, und das letzte Drittel ist das Anziehen der neuen Raeder.
  const PIT_RAD_AB_ANTEIL = 0.66;
  // v2.1.6: wie weit das Rad gerade draussen ist (0..1), u = 0..1 im abgebauten Teil des Fensters. Erst loest der Schrauber, dann geht das
  // alte Rad ab und das neue kommt; dieselben Zeiten wie die Geraeusche (BOX_FOLGE, 80j). Eigenes Auto und virtuelle Gegner.
  function pitRadRaus(u) { return u < 0.24 || u > 0.88 ? 0 : u < 0.44 ? (u - 0.24) / 0.2 : u > 0.6 ? (0.88 - u) / 0.28 : 1; }

  // Die Indizes der Raeder, die GERADE abgebaut sind (leer, wenn keines). Gelesen vom Cockpit-Takt
  // (50-drive.js) und vom Boxenschirm; als Funktionsdeklaration ueber den ganzen Bereich hochgezogen.
  function pitWheelsOff() {
    if (pitState !== 'servicing' || !pitPlan || !pitPlan.tyres) return [];
    if (!pitDone || pitDone.tyres) return [];
    if (!(pitTyreTarget > 0)) return [];
    const anteil = Math.max(0, Math.min(0.999, pitTyreElapsed / pitTyreTarget));
    const fenster = anteil * PIT_RAD_PAARE.length;
    const nr = Math.floor(fenster);
    if (fenster - nr > PIT_RAD_AB_ANTEIL) return [];
    return PIT_RAD_PAARE[nr].slice();
  }
  // Das zuerst abgebaute Rad oder -1 (fuer aeltere Leser).
  function pitWheelOff() {
    const ab = pitWheelsOff();
    return ab.length ? ab[0] : -1;
  }

  function refreshPitThrottleLock() {
    const boxMitlenkSperre = pitState === 'servicing' && !pitReady
      && pitTriggerWirksam() === 'boxengasse' && dashInBox && mitlenkenAktiv();
    pitThrottleLock = !pitReady && ((pitState === 'servicing' && !!pitPlan && pitPlan.tyres
                       && !!pitDone && !pitDone.tyres) || boxMitlenkSperre);
    // Im Minigame: den ganzen Stopp, und auch Rueckwaerts/Bremse (BESTELLT: "Vorher kann
    // nicht losgefahren werden").
    pitVollSperre = pitState === 'servicing' && !!pitSpiel && !pitReady;
    if (pitVollSperre) pitThrottleLock = true;
  }


  // =====================================================================================
  // Der Boxenschirm und der Rennuebersichts-Schirm
  // =====================================================================================
  //
  // Beide malen auf einem EIGENEN Takt und nicht aus updateRaceScreen(). Der Grund ist eine
  // Zeile: physicsStep() kehrt sofort zurueck, wenn der Physik-Modus aus ist, und damit
  // laeuft auch updateRaceScreen() nicht. Ein Boxenschirm, der ohne Simulation leer bleibt,
  // waere genau dann unlesbar, wenn man ihn am ehesten braucht.
  //
  // 120 ms, wie pitBoard(): schneller als das Auge Zahlen liest und langsam genug, dass es
  // dem Sendetakt nichts wegnimmt.

  // ---- Boxenschirm ------------------------------------------------------------------

  const PIT_SCREEN_ROWS = [
    { id: 'go',      art: 'aktion',   el: 'pit-row-go',     wert: 'pit-wert-go' },
    { id: 'tyres',   art: 'schalter', el: 'pit-row-tyres',  wert: 'pit-wert-tyres' },
    { id: 'mix',     art: 'wahl',     el: 'pit-row-mix',    wert: 'pit-wert-mix' },
    { id: 'refuel',  art: 'schalter', el: 'pit-row-refuel', wert: 'pit-wert-refuel' },
    { id: 'repair',  art: 'schalter', el: 'pit-row-repair', wert: 'pit-wert-repair' },
  ];
  let pitScreenSel = 0;

  function pitScreenOffen() {
    return typeof cockpitScreenIst === 'function' && cockpitScreenIst().id === 'pit';
  }

  // Hoch/runter bewegt die Auswahl. Links/rechts wird AUSDRUECKLICH nicht verbraucht: ein
  // Schirm, der die Taste frisst, mit der man ihn verlaesst, ist eine Sackgasse.
  function pitScreenPad(dir) {
    if (!pitScreenOffen()) return false;
    if (dir !== 'up' && dir !== 'down') return false;
    const n = PIT_SCREEN_ROWS.length;
    pitScreenSel = ((pitScreenSel + (dir === 'up' ? -1 : 1)) % n + n) % n;
    pitScreenRender();
    return true;
  }

  // X waehlt. Rueckgabe true heisst "verbraucht", damit der Aufrufer die gelbe Flagge nicht
  // zusaetzlich laedt.
  function pitScreenSelect(idVorgabe) {
    if (!pitScreenOffen() && idVorgabe === undefined) return false;
    const zeile = idVorgabe !== undefined
      ? PIT_SCREEN_ROWS.find((z) => z.id === idVorgabe)
      : PIT_SCREEN_ROWS[pitScreenSel];
    if (!zeile) return false;

    if (zeile.art === 'aktion') {
      // requestPitStop() IST schon eine Druck/Doppeldruck-Maschine: erster Druck scharf,
      // zweiter innerhalb des Fensters bricht ab. Ein "Abwaehlen" muss hier also nicht
      // erfunden werden - es ist der zweite Druck.
      requestPitStop();
      updateRaceActButtons();
    } else if (zeile.art === 'wahl') {
      pitMischungWeiter();
    } else if (pitState === 'servicing' && pitPlan) {
      pitToggle(zeile.id);
    } else {
      // pitToggle() steigt aus, solange kein Plan existiert - und ohne Plan gaebe es hier
      // nichts zu tun. Statt zu schweigen wird VORGEWAEHLT: was hier gesetzt wird, uebernimmt
      // makePitPlan() beim Scharfstellen. Genau dafuer ist der Schirm waehrend der Fahrt da.
      pitVorwahlSchalten(zeile.id);
    }
    pitScreenRender();
    return true;
  }

  // ---- Vorwahl: was beim naechsten Stopp passieren soll -------------------------------
  //
  // null heisst "wie bisher automatisch". makePitPlan() uebernimmt daraus, was nicht null
  // ist - EINE Anwendungsstelle, damit die Vorwahl nicht zu einem zweiten Plan wird.
  let pitVorwahl = { refuel: null, tyres: null, repair: null };

  function pitVorwahlIst(which) {
    if (pitVorwahl[which] !== null) {
      return which === 'refuel' ? tankZielNorm(pitVorwahl[which]) : pitVorwahl[which];
    }
    // Der Vorgabewert ist das, was makePitPlan() ohne Vorwahl entscheiden wuerde.
    if (which === 'refuel') return (fuelSimOn() && fuel < 99.5) ? 100 : 0;
    if (which === 'tyres') return tyreSimOn();
    if (which === 'repair') return damage > 0.5;
    return false;
  }

  // ---- EINEN EINTRAG DER VORWAHL WEITERSCHALTEN ---------------------------------
  //
  // HERAUSGEZOGEN, weil es seit v0.6.13 zwei Bedienwege dorthin gibt: die Waehltaste im
  // Boxenschirm und das Steuerkreuz nach unten. Zwei Kopien derselben Stufenfolge waeren
  // die erste Stelle, an der Kachel und Menue auseinanderlaufen.
  function pitVorwahlSchalten(which) {
    if (typeof vfOwAktiv === 'function' && vfOwAktiv()) return false;
    // ---- LAEUFT SCHON EIN STOPP, GILT DER PLAN UND NICHT DIE VORWAHL -------------
    //
    // Dasselbe, was die Waehltaste im Boxenschirm tut (siehe pitScreenSelect). Ohne diese
    // Weiche wuerde das Steuerkreuz mitten im Stopp die Vorwahl fuer den NAECHSTEN aendern,
    // waehrend die Kachel daneben den LAUFENDEN zeigt - man drueckt, die Anzeige bleibt
    // stehen, und beides ist richtig. Genau so entstehen zwei Wahrheiten.
    if (pitState === 'servicing' && pitPlan) {
      pitToggle(which);
      if (which === 'refuel' && typeof pitWahlAnzeigen === 'function') pitWahlAnzeigen('tank');   // v1.8.95
      return pitPlan[which];
    }
    const jetzt = pitVorwahlIst(which);
    // DIESELBEN WOERTER wie in der Zeile. Eine Meldung, die "AN" sagt, waehrend die Zeile
    // darunter "ja" zeigt, ist ein drittes Vokabular fuer dieselbe Frage.
    if (which === 'refuel') {
      // DREI STUFEN, also durchschalten und nicht umschalten.
      const naechste = tankZielWeiter(jetzt);
      pitVorwahl.refuel = naechste;
      // v1.8.95: virtuell Tank- und Reifensymbol mit der Menge in Litern (pitWahlAnzeigen) statt des HUD-Texts.
      if (!(typeof pitWahlAnzeigen === 'function' && pitWahlAnzeigen('tank'))) showHudToast(t('Tanken') + ': ' + tankZielWort(naechste));
    } else {
      pitVorwahl[which] = !jetzt;
      showHudToast(t(which === 'tyres' ? 'Reifen wechseln' : 'Reparieren')
                   + ': ' + t(!jetzt ? 'ja' : 'nein'));
    }
    // v1.1.42: in der Boxengasse steht der Plan schon (beim Einfahren aus der Vorwahl gebaut) - er muss
    // die neue Wahl mitnehmen, sonst galt beim Halt der alte Plan ("tankt immer voll").
    if (pitState === 'limited' && pitPlan) pitPlan = makePitPlan();
    // Der Boxenschirm zeigt dieselbe Vorwahl; wer sie vom Kreuz aus aendert, soll sie dort
    // nicht veraltet vorfinden.
    pitScreenRender();
    return pitVorwahl[which];
  }

  function pitScreenRender() {
    if (!$('race-pitscreen')) return;
    const lage = pitState === 'off' ? 'aus'
               : pitState === 'limited' ? 'Boxengasse'
               : pitReady ? 'fertig' : 'Arbeit';
    schreibeWert($('pit-kopf-lage'), t(lage));
    // Das grosse P traegt denselben Zustand wie das Wort daneben - eine Quelle, zwei
    // Traeger: Farbe fuer den Blick im Vorbeifahren, Wort fuer die Gewissheit.
    const pz = $('pit-zeichen');
    if (pz) {
      pz.classList.toggle('pz-gasse', pitState === 'limited');
      pz.classList.toggle('pz-arbeit', pitState === 'servicing' && !pitReady);
      pz.classList.toggle('pz-fertig', pitState === 'servicing' && !!pitReady);
    }
    // Der Kopf traegt die Rundenzahl statt der Standzeit: die steht jetzt in der Zeile
    // "Boxenstopp einleiten", wo sie hingehoert - dort ist sie der Messwert.
    schreibeWert($('pit-kopf-zeit'), raceLapTimes.length
      ? t('Runde') + ' ' + raceLapTimes.length : '');

    for (let i = 0; i < PIT_SCREEN_ROWS.length; i++) {
      const z = PIT_SCREEN_ROWS[i];
      const el = $(z.el);
      if (el) el.classList.toggle('pr-sel', i === pitScreenSel);
      const w = $(z.wert);
      if (!w) continue;
      // ZAHL UND ZUSTAND GETRENNT. Sie standen bis v0.5.18 in einer Zeichenkette, und mit
      // der groesseren Schrift passte die nicht mehr in eine Spalte - abgeschnitten wurde
      // ausgerechnet das Wort am Ende, also der Zustand.
      const teil = pitZeilenWert(z);
      // JA HELLT DIE GANZE ZEILE AUF, auf Bitte. Der Ring aus pit-on/pit-off sagt dasselbe,
      // aber erst waehrend eines Stopps und nur als 2-px-Linie; die Aufhellung traegt die
      // Antwort auch davor und ist aus dem Augenwinkel zu lesen - und das ist die Lage, in
      // der man einen Boxenschirm liest.
      if (el) el.classList.toggle('pr-ja', teil.ja === true);
      schreibeWert($('pit-zahl-' + z.id), teil.zahl);
      schreibeWert(w, teil.wort);
    }
    pitScreenBilder();
    // ACC (Entwurf B): Mitte und rechte Spalte. Nur in dieser Ansicht - in den anderen sind
    // die Bloecke verborgen, und Arbeit fuer Unsichtbares kostet den Takt nur Zeit.
    if (document.body.dataset.cockpit === 'acc') pitAccMalen();
    // Die Fusszeile nennt die Taste, mit der gewaehlt wird - und zwar die WIRKLICH belegte.
    // Ist die Flaggenaktion nicht belegt, steht das da, statt dass man raet.
    const fuss = $('pit-fuss');
    if (fuss) {
      const b = (typeof bindings === 'object' && bindings && bindings.yellowflag)
        ? bindingDescription(bindings.yellowflag) : 'nicht belegt';
      fuss.textContent = 'Steuerkreuz hoch/runter waehlt \u00b7 ' + b + ' schaltet';
    }
  }

  // ---- ACC-Boxenschirm nach Entwurf B (v1.3.78) -------------------------------------
  //
  // BESTELLT: "Ja zu Box B [...] Baue das ein." Links bleiben die fuenf Zeilen (der Plan,
  // dieselbe Bedienung), die Mitte traegt Standzeit, Zustand und - an der Stelle des
  // Gangs - das Minispiel, rechts stehen die Messwerte. Pflichtstopp, Strafe und die
  // Bilanz erscheinen nur, wenn die App sie wirklich kennt.
  //
  // KEINE LAYOUTABFRAGE: nur Text, Klassen und hidden, je mit Vergleich vorher. Anders als
  // schreibeWert() ohne Tick-Animation - die erzwingt ein offsetWidth, und das hier sind
  // zwoelf Werte mehr im selben Takt.
  function pitTextSetzen(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function pitVerbergen(el, weg) { if (el && el.hidden !== weg) el.hidden = weg; }

  // Was der Stopp gebracht hat. Eine Zahl nur, wenn der Plan die Arbeit enthielt - ein
  // "+0 l" fuer einen Stopp ohne Tanken waere eine Angabe ueber etwas, das nicht geschah.
  function pitBilanzWerte() {
    const pl = pitPlan || {};
    return {
      stand: pitServiceStart !== null ? (rennZeitJetzt() - pitServiceStart) / 1000 : 0,
      sprit: pl.refuel && pitFuelGained > 0.05 ? fuelLiters(pitFuelGained) : null,
      zustand: pl.repair && pitDamageRepaired > 0.05 ? Math.round(pitDamageRepaired) : null,
      reifen: pl.tyres ? tyres : null,
      spiel: pitSpiel ? pitSpiel.treffer : null,
    };
  }
  function pitBilanzMerken() { pitBilanz = pitBilanzWerte(); }

  function pitAccMalen() {
    const scr = $('race-pitscreen');
    const lage = pitState === 'off' ? 'aus' : pitState === 'limited' ? 'gasse'
               : pitReady ? 'fertig' : 'arbeit';
    if (scr.dataset.lage !== lage) scr.dataset.lage = lage;

    // MITTE: Standzeit gross, darunter das Zustandswort.
    const imStopp = pitState === 'servicing' && pitServiceStart !== null;
    pitTextSetzen($('pit-stand'), imStopp
      ? ((rennZeitJetzt() - pitServiceStart) / 1000).toFixed(1) : '–');
    const box = $('pit-stand-box');
    if (box) box.classList.toggle('leer', !imStopp);
    pitTextSetzen($('pit-mitte-lage'), t(lage === 'aus' ? 'aus' : lage === 'gasse' ? 'Boxengasse'
      : lage === 'fertig' ? 'fertig' : 'Arbeit läuft'));
    // Bilanz: im fertigen Stopp die laufende, ausserhalb der Box die des letzten Stopps.
    const bil = lage === 'fertig' ? pitBilanzWerte() : lage === 'aus' ? pitBilanz : null;
    pitVerbergen($('pit-bilanz'), !bil);
    pitVerbergen($('pit-hinweis'), !!bil || imStopp);
    if (bil) {
      pitTextSetzen($('pit-bil-titel'), lage === 'fertig' ? t('Dieser Stopp')
        : t('Letzter Stopp') + ' · ' + bil.stand.toFixed(1) + ' s');
      pitVerbergen($('pit-bil-sprit'), bil.sprit === null);
      if (bil.sprit !== null) pitTextSetzen($('pit-bil-sprit-z'), '+' + bil.sprit + ' l');
      pitVerbergen($('pit-bil-zustand'), bil.zustand === null);
      if (bil.zustand !== null) pitTextSetzen($('pit-bil-zustand-z'), '+' + bil.zustand + '%');
      pitVerbergen($('pit-bil-reifen'), bil.reifen === null);
      if (bil.reifen !== null) pitTextSetzen($('pit-bil-reifen-z'), mischungName(bil.reifen));
      pitVerbergen($('pit-bil-spiel'), bil.spiel === null);
      if (bil.spiel !== null) pitTextSetzen($('pit-bil-spiel-z'), bil.spiel + '/' + PIT_SPIEL_ANZAHL);
    }

    // RECHTS: Runde und P-Zeichen, dann die Messwerte - dieselben Zahlen wie in den Zeilen.
    pitTextSetzen($('pit-w-runde'), raceLapTimes.length ? String(raceLapTimes.length) : '–');
    const pz = $('pit-w-zeichen');
    if (pz) {
      pz.classList.toggle('pz-gasse', lage === 'gasse');
      pz.classList.toggle('pz-arbeit', lage === 'arbeit');
      pz.classList.toggle('pz-fertig', lage === 'fertig');
    }
    pitTextSetzen($('pit-w-tank'), $('pit-zahl-refuel').textContent);
    pitTextSetzen($('pit-w-rep'), $('pit-zahl-repair').textContent);
    pitTextSetzen($('pit-w-reifen'), $('pit-zahl-tyres').textContent);
    // Pflichtstopp nur, wenn welche verlangt sind; Strafe nur, wenn eine offen ist.
    const pf = $('pit-w-pflicht');
    pitVerbergen(pf, !(racePitRequired > 0));
    if (racePitRequired > 0) {
      const erledigt = racePitDone >= racePitRequired;
      pitTextSetzen($('pit-w-pflicht-z'), Math.min(racePitDone, racePitRequired) + '/'
        + racePitRequired + (erledigt ? ' ✓' : ''));
      pf.classList.toggle('pw-gut', erledigt);
    }
    const offen = typeof rammStrafeOffen === 'function' ? rammStrafeOffen(playerCar) : 0;
    pitVerbergen($('pit-w-strafe'), !(offen > 0));
    if (offen > 0) pitTextSetzen($('pit-w-strafe-z'), '+' + offen + ' s');
  }

  // ---- Die Bilder in den Zeilen ------------------------------------------------------
  //
  // DIESELBEN QUELLEN wie im Streifen, nur ein zweites Mal gezeichnet. Kein eigener
  // Zustand: der Boxenschirm liest st.tyreWear4 und st.tyreTemp4 genau wie die Kachel, und
  // reifenFarbe() ist dieselbe Funktion. Zwei Bilder, eine Wahrheit.
  const PIT_T4 = ['pit-tyre-fl', 'pit-tyre-fr', 'pit-tyre-rl', 'pit-tyre-rr'];

  // ACC (Entwurf B): dasselbe Reifenbild und dieselben Balken ein zweites Mal in der rechten
  // Spalte. Geschrieben nur in dieser Ansicht, im selben Durchlauf und mit denselben Werten.
  const PIT_W_T4 = ['pit-w-tyre-fl', 'pit-w-tyre-fr', 'pit-w-tyre-rl', 'pit-w-tyre-rr'];

  function pitScreenBilder() {
    const st = physEngine.state;
    const aus = !(physEngine.config.tyreEffect > 0);
    const acc = document.body.dataset.cockpit === 'acc';
    const abListe = typeof pitWheelsOff === 'function' ? pitWheelsOff() : [];
    for (let i = 0; i < 4; i++) {
      const el = $(PIT_T4[i]);
      if (!el || !el.firstChild) continue;
      const ab = abListe.includes(i);
      const w = aus ? 0 : (st.tyreWear4 ? st.tyreWear4[i] : st.tyreWear);
      const rest = ab ? 0 : Math.max(0, Math.min(100, 100 - w * 100));
      const farbe = reifenFarbe(st.tyreTemp4 ? st.tyreTemp4[i] : st.tyreTempC);
      el.classList.toggle('t4-ab', ab);
      el.firstChild.style.height = rest + '%';
      el.firstChild.style.background = farbe;
      const el2 = acc ? $(PIT_W_T4[i]) : null;
      if (el2 && el2.firstChild) {
        el2.classList.toggle('t4-ab', ab);
        el2.firstChild.style.height = rest + '%';
        el2.firstChild.style.background = farbe;
      }
    }

    // Die vier Mischungen: die GELTENDE ist umrahmt. Waehrend eines Stopps ist das die
    // montierte, sonst die vorgewaehlte - man soll sehen, was gilt, und nicht, was man
    // einmal angetippt hat.
    const wahl = pitState === 'servicing' ? tyres : pitMischungWahl();
    const feld = document.querySelector('#pit-row-mix .pit-mix-feld');
    if (feld) {
      for (const i of feld.children) i.classList.toggle('an', i.dataset.mix === wahl);
    }

    // Dieselbe Ampel wie am Streifen: unter 20 Prozent gelb, unter 10 rot.
    const tankB = Math.max(0, Math.min(100, fuel)) + '%';
    const tankF = fuel < 10 ? 'var(--bad)' : fuel < 20 ? 'var(--warn)' : 'var(--good)';
    const heil = Math.max(0, Math.min(100, 100 - damage));
    const repB = heil + '%';
    const repF = heil < 25 ? 'var(--bad)' : heil < 60 ? 'var(--warn)' : 'var(--good)';
    pitBalken('pit-bar-refuel', tankB, tankF);
    pitBalken('pit-bar-repair', repB, repF);
    if (acc) {
      pitBalken('pit-w-bar-tank', tankB, tankF);
      pitBalken('pit-w-bar-rep', repB, repF);
    }
  }
  function pitBalken(id, breite, farbe) {
    const el = $(id);
    if (!el) return;
    el.style.width = breite;
    el.style.background = farbe;
  }

  // Zurueck kommen ZWEI Teile: die Zahl und das Zustandswort. Sie stehen in getrennten
  // Spalten fester Breite, damit kein Wortwechsel die Bilder daneben verschiebt.
  function pitZeilenWert(z) {
    if (z.art === 'aktion') {
      const wort = pitState === 'off' ? t('bereit')
                 : pitState === 'limited' ? t('Boxengasse')
                 : pitReady ? t('fertig') : t('Arbeit läuft');
      // Die Standzeit gehoert hier hin und nicht in den Kopf: sie IST der Messwert dieser
      // Zeile, so wie Prozent der Messwert der anderen ist.
      const zahl = (pitState === 'servicing' && pitServiceStart)
        ? ((rennZeitJetzt() - pitServiceStart) / 1000).toFixed(1) + ' s' : '';
      return { zahl, wort };
    }
    if (z.art === 'wahl') {
      // Waehrend eines Stopps steht hier, was MONTIERT ist; sonst, was vorgewaehlt wurde.
      // Der Name steht neben den Farbfeldern und sagt dasselbe zweimal - und das ist
      // gewollt: eine Farbe ohne Namen ist bei vier Feldern eine Ratefrage.
      return { zahl: '', wort: mischungName(pitState === 'servicing' ? tyres : pitMischungWahl()) };
    }
    // Die drei Arbeiten: die Zahl ist der Messwert, das Wort der Plan.
    let zahl = '';
    if (z.id === 'refuel') zahl = fuelLiters(fuel) + ' l';
    else if (z.id === 'repair') zahl = Math.round(100 - damage) + '%';
    else if (z.id === 'tyres') {
      const st = physEngine.state;
      const w = st.tyreWear4 ? Math.max.apply(null, st.tyreWear4) : st.tyreWear;
      zahl = Math.round(100 - w * 100) + '%';
    }
    if (!pitJobAvailable(z.id)) return { zahl, wort: t('Sim aus'), ja: false };
    // JA ODER NEIN auf die Frage, die die Zeile stellt - und dieselben zwei Woerter
    // waehrend eines Stopps wie davor. Hier standen vier: "vorgewaehlt"/"aus" davor,
    // "wird gemacht"/"abgewaehlt" waehrenddessen. Gemeldet als "verstehe ich nicht", und
    // das war keine Geschmacksfrage: "aus" hiess an dieser Stelle etwas anderes als das
    // "aus" der Reifensimulation zwei Zeilen weiter, und der Leser musste raten, welches.
    //
    // Der Unterschied zwischen Plan und Ausfuehrung geht dabei nicht verloren - er steht
    // eine Zeile hoeher, wo "Boxenstopp einleiten" bereit, Boxengasse, Arbeit laeuft oder
    // fertig sagt. Ihn hier ein zweites Mal zu tragen hiess, ihn zweimal lesen zu muessen,
    // um einmal zu wissen, ob getankt wird.
    const roh = (pitState === 'servicing' && pitPlan) ? pitPlan[z.id] : pitVorwahlIst(z.id);
    // Der Tank hat drei Stufen und braucht deshalb sein eigenes Wort; `ja` bleibt fuer die
    // Faerbung ein Wahrheitswert, und 0 ist falsch - das genuegt.
    if (z.id === 'refuel') return { zahl, wort: tankZielWort(roh), ja: !!roh };
    return { zahl, wort: roh ? t('ja') : t('nein'), ja: !!roh };
  }

  // ---- Renneinstellungen-Schirm -------------------------------------------------------
  //
  // BESTELLT: "cockpit: weiteren screen mit Renneinstellungen einfuegen (wie pit screen
  // bedienbar, optionen: renntyp, dauer/runden, start/abbrechen; einstellungen sollten
  // mit denen in renneinstellungen synchronisiert sein)." Dieselbe Bauform wie der
  // Boxenschirm (RACE_SETTINGS_ROWS/raceScreenSel/raceScreenPad/raceScreenSelect/
  // raceScreenRender).
  //
  // GESCHRIEBEN WIRD UEBER DIESELBEN ELEMENTE wie im Renneinstellungen-Tab (#race-mode,
  // #race-limit) statt in eine eigene Kopie - value setzen und dasselbe Ereignis
  // ausloesen, genau wie es die Mode-Kacheln und Wetterknoepfe dort schon tun (siehe
  // syncRaceModeTiles). Eine zweite Kopie von raceMode/raceLimit waere die naechste
  // Stelle, an der Schirm und Tab auseinanderlaufen.
  const RACE_SETTINGS_ROWS = [
    { id: 'mode', el: 'rs-row-mode', wert: 'rs-wert-mode' },
    { id: 'limit', el: 'rs-row-limit', wert: 'rs-wert-limit' },
    { id: 'go', el: 'rs-row-go', wert: 'rs-wert-go' },
  ];
  let raceScreenSel = 0;
  // Dauer/Runden ist seit dieser Fassung anwaehlbar: erst die Waehltaste, dann stellt
  // links/rechts exakt ein. So laesst sich die Rundenzahl auch verringern und nicht nur
  // erhoehen - und links/rechts kann den Schirm weiterblaettern, solange nichts angewaehlt
  // ist.
  let raceScreenLimitArmed = false;
  const RACE_MODE_ORDER = ['practice', 'endurance', 'qualifying', 'laps', 'knockout', 'derby', 'bestzeit'];

  // NUR WENN DAS COCKPIT AUCH ZU SEHEN IST. cockpitScreen bleibt beim Tabwechsel stehen -
  // ohne diese Bedingung schluckte der Schirm auf JEDEM Tab die Pfeiltasten, und Fahren
  // per Tastatur ging nicht mehr, sobald er einmal gewaehlt war.
  function raceScreenOffen() {
    const tab = document.querySelector('.tabpage.active');
    return !!tab && tab.id === 'tab-race'
           && typeof cockpitScreenIst === 'function'
           && cockpitScreenIst().id === 'renneinstellungen';
  }

  // Hoch/runter bewegt die Auswahl, wie beim Boxenschirm. Links/rechts verstellt nur die
  // ANGEWAEHLTE Dauer/Runden-Zeile; ohne Anwahl bleibt die Taste frei, damit der Schirm
  // sie nicht frisst, mit der man ihn verlaesst (Schirmblaettern).
  function raceScreenPad(dir) {
    if (!raceScreenOffen()) return false;
    if (dir === 'up' || dir === 'down') {
      const n = RACE_SETTINGS_ROWS.length;
      raceScreenSel = ((raceScreenSel + (dir === 'up' ? -1 : 1)) % n + n) % n;
      // Wegbewegen gibt die Anwahl auf - sonst verstellt links/rechts an einer Stelle,
      // die man gar nicht mehr im Blick hat.
      raceScreenLimitArmed = false;
      raceScreenRender();
      return true;
    }
    if (dir === 'left' || dir === 'right') {
      const zeile = RACE_SETTINGS_ROWS[raceScreenSel];
      // Der Renntyp schaltet mit links/rechts DIREKT (v0.8.41) - vorher erst nach X, und ohne X
      // blaetterte dieselbe Taste zum naechsten Cockpit-Schirm.
      if (zeile.id !== 'mode' && !raceScreenLimitArmed) return false;
      // BESTELLT: "rennmodi lassen sich noch nicht gut anwaehlen" - der Rennmodus geht jetzt
      // wie die Rundenzahl: anwaehlen, dann links/rechts in BEIDE Richtungen, je ein Schritt.
      if (zeile.id === 'mode') {
        const n = RACE_MODE_ORDER.length;
        const i = RACE_MODE_ORDER.indexOf(raceMode);
        $('race-mode').value = RACE_MODE_ORDER[((i + (dir === 'right' ? 1 : -1)) % n + n) % n];
        $('race-mode').dispatchEvent(new Event('change', { bubbles: true }));
        raceScreenRender();
        return true;
      }
      if (zeile.id !== 'limit') return false;
      // Deaktiviert bei freiem Training, genau wie das Feld im Tab - eine Zahl, die dort
      // ohne Bedeutung ist, soll es hier auch bleiben.
      if ($('race-limit').disabled) return false;
      const max = parseInt($('race-limit').max, 10) || 120;
      const min = parseInt($('race-limit').min, 10) || 1;
      let neu = raceLimit + (dir === 'right' ? 1 : -1);
      if (neu > max) neu = min;
      if (neu < min) neu = max;
      $('race-limit').value = neu;
      $('race-limit').dispatchEvent(new Event('input', { bubbles: true }));
      raceScreenRender();
      return true;
    }
    return false;
  }

  // idVorgabe: derselbe Kunstgriff wie bei pitScreenSelect(idVorgabe) - ein Pruefstand
  // kann damit gezielt EINE Zeile ausloesen, ohne vorher per pad('down') dorthin zu
  // navigieren.
  function raceScreenSelect(idVorgabe) {
    if (!raceScreenOffen() && idVorgabe === undefined) return false;
    const zeile = idVorgabe !== undefined
      ? RACE_SETTINGS_ROWS.find((z) => z.id === idVorgabe)
      : RACE_SETTINGS_ROWS[raceScreenSel];
    if (!zeile) return false;
    if (zeile.id === 'mode') {
      raceScreenLimitArmed = !raceScreenLimitArmed;
      showHudToast(raceScreenLimitArmed
        ? t('Rennmodus: links/rechts wählen')
        : t('Rennmodus: Anwahl beendet'));
    } else if (zeile.id === 'limit') {
      // An- und abwaehlen statt "jeder Druck erhoeht um eins": erst anwaehlen, dann
      // links/rechts verstellt exakt (siehe raceScreenPad). So laesst sich die Rundenzahl
      // auch herunterstellen.
      if (!$('race-limit').disabled) {
        raceScreenLimitArmed = !raceScreenLimitArmed;
        showHudToast(raceScreenLimitArmed
          ? t('Rundenzahl: links/rechts einstellen')
          : t('Rundenzahl: Anwahl beendet'));
      }
    } else if (zeile.id === 'go') {
      raceScreenLimitArmed = false;
      toggleRace();
    }
    raceScreenRender();
    return true;
  }

  function raceScreenRender() {
    if (!$('race-settingsscreen')) return;
    const m = RACE_MODES[raceMode];
    schreibeWert($('rs-kopf-lage'), ($('race-status') || {}).textContent || '');
    for (let i = 0; i < RACE_SETTINGS_ROWS.length; i++) {
      const z = RACE_SETTINGS_ROWS[i];
      const el = $(z.el);
      if (el) {
        el.classList.toggle('pr-sel', i === raceScreenSel);
        el.classList.toggle('pr-armed', i === raceScreenSel && raceScreenLimitArmed);
      }
      const w = $(z.wert);
      if (!w) continue;
      let text = '';
      if (z.id === 'mode') text = m.label;
      else if (z.id === 'limit') {
        text = $('race-limit').disabled ? t('ohne Bedeutung') : (raceLimit + ' ' + m.unit);
      } else if (z.id === 'go') {
        const live = raceState === 'racing' || raceState === 'countdown'
                     || raceState === 'finishing';
        text = live ? t('abbrechen') : t('starten');
      }
      schreibeWert(w, text);
    }
    const fuss = $('rs-fuss');
    if (fuss) {
      const b = (typeof bindings === 'object' && bindings && bindings.yellowflag)
        ? bindingDescription(bindings.yellowflag) : 'nicht belegt';
      fuss.textContent = 'Steuerkreuz hoch/runter waehlt · ' + b + ' schaltet'
        + (raceScreenLimitArmed ? ' · links/rechts einstellen' : '');
    }
  }

  // ---- Rennuebersicht ----------------------------------------------------------------
  //
  // WAS HIER GEMESSEN IST UND WAS NICHT, und das gehoert an den Anfang: Runden, Zeiten und
  // Position kommen aus den gezaehlten Runden jedes Autos, also aus Messwerten. Die
  // Reifenmischung und die Boxenstopps gibt es nur fuer das EIGENE Auto - Ghosts haben
  // weder Reifenmodell noch Boxenstopp. Ihre Felder bleiben deshalb leer, statt dass eine
  // Farbe erfunden wird, die nichts bedeutet.

  function ovDaten() {
    const cars = raceAllCars();
    // Die Position: mehr Runden zuerst, bei gleicher Rundenzahl die kleinere Gesamtzeit.
    // Dasselbe Kriterium wie in der Ergebnistabelle, damit die Uebersicht waehrend des
    // Rennens und das Ergebnis danach nicht verschiedene Sieger nennen.
    const mit = cars.map((c) => {
      const ms = c.laps.map((l) => l.ms);
      // v1.4.54: summe ab Gruen (Vorlauf + Runden), damit Uebersicht, Ergebnis und Meisterschaft denselben Platz nennen.
      return { c, n: ms.length, summe: ms.reduce((a, b) => a + b, 0) + (ms.length ? (c.vorlauf || 0) : 0),
               letzte: ms.length ? ms[ms.length - 1] : null,
               beste: ms.length ? Math.min.apply(null, ms) : null };
    });
    // DRITTES KRITERIUM: der Ort auf der Schiene, weiter vorn zuerst. Die ersten beiden
    // bleiben unangetastet, damit Uebersicht und Ergebnistabelle nicht verschiedene Sieger
    // nennen - sie greifen aber erst, wenn eine Runde abgeschlossen ist. Davor entschied die
    // Garagenreihenfolge.
    const ortVon = (x) => (typeof x.c.ort === 'number' ? x.c.ort : -Infinity);
    mit.sort((a, b) => (b.n - a.n) || (a.summe - b.summe) || (ortVon(b) - ortVon(a)));
    const fuehrer = mit.length ? mit[0] : null;
    return mit.map((x, i) => {
      let luecke = '';
      if (fuehrer && x !== fuehrer) {
        const zurueck = fuehrer.n - x.n;
        if (zurueck > 0) {
          // UEBERRUNDET: eine Sekundenzahl waere hier sinnlos, weil sie eine andere Runde
          // meint. Also die Anzahl Runden, wie auf einer Zeittafel.
          luecke = '+' + zurueck + (zurueck === 1 ? ' Rd' : ' Rd');
        } else {
          // Gemessen an der Zeit bis zur ABGESCHLOSSENEN Runde, wie gewuenscht: beide
          // Summen laufen ueber dieselbe Rundenzahl, also ist der Unterschied ein echter
          // Rueckstand und kein Artefakt verschieden vieler Runden.
          const d = (x.summe - fuehrer.summe) / 1000;
          luecke = (d >= 0 ? '+' : '') + d.toFixed(1);
        }
      } else if (fuehrer && x === fuehrer) {
        luecke = '\u2014';
      }
      return { pos: i + 1, name: x.c.name, farbe: x.c.farbe, rolle: x.c.role, id: x.c.id,
               online: !!x.c.online, anders: !!x.c.anders, quelle: x.c.quelle || '', fernId: x.c.fernId || '',
               // v1.7.95: Helm bei Drivatar. v1.9.14 BESTELLT: "Verbessere die Drivatars." Mit dem Namen der Person (vorher nur
               // im Tooltip, am Handy nicht zu sehen), die Herkunft im Tooltip.
               dv: typeof dvHelmFuerAuto === 'function' ? dvHelmFuerAuto(x.c, 'name') : '',
               runden: x.n, summe: x.summe, luecke, letzte: x.letzte, beste: x.beste,
               fehllesRunden: x.c.fehllesRunden === undefined ? null : x.c.fehllesRunden,
               abseitsPct: x.c.abseitsPct === undefined ? null : x.c.abseitsPct,
               // Die schnellste Runde des ganzen Feldes wird hervorgehoben, wie auf einer
               // Zeittafel. Verglichen wird SPAETER, wenn alle Zeilen vorliegen.
               istBeste: false };
    });
  }

  // ---- Die Karte im Uebersichtsschirm ------------------------------------------------
  //
  // EINMAL ZEICHNEN, DANN NUR PUNKTE BEWEGEN. Gemessen kostet renderTrackPreview rund
  // 94 ms - es rechnet Mittellinie, Normalen und die Ideallinie, und die ist eine
  // Optimierung. Zehnmal je Sekunde waere das der Faden, an dem der 45-ms-Sendetakt haengt.
  //
  // Neu gezeichnet wird nur, wenn sich das LAYOUT aendert. Erkannt an Kachelzahl und
  // Kurzcode: beides zusammen ist eindeutig, und der Kurzcode ist ohnehin da.
  let ovKarteSchluessel = null;
  let ovKarteGeo = null;

  function ovKarteMalen() {
    const host = $('ov-karte');
    if (!host) return;
    // AUSDRUCK-MODUS MIT EIGENEM FOTO (51-konsole.js): das Foto statt des Editor-Layouts.
    // Ohne Autopunkte - auf einem Foto gibt es keine Geometrie, an die man sie setzen koennte.
    // v0.9.31, BESTELLT: "wenn ich nicht auf der Bahn fahre, nicht das Carrera-Hybrid-
    // Streckenlayout anzeigen, sondern das Foto von der Bahn bzw. den Platzhalter".
    const frei = !(($('setting-ontrack') || {}).checked);
    const foto = frei ? (aktivesAusdruckFoto() || 'img/strecke-frei.jpg') : '';
    if (foto) {
      const s = 'foto:' + foto.length + ':' + foto.slice(-24);
      if (s !== ovKarteSchluessel) {
        host.innerHTML = '';
        const img = document.createElement('img');
        img.className = 'ov-foto';
        img.alt = '';
        img.src = foto;
        host.appendChild(img);
        ovKarteSchluessel = s;
        ovKarteGeo = null;
      }
      return;
    }
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 2) {
      if (host.firstChild) { host.innerHTML = ''; ovKarteSchluessel = null; ovKarteGeo = null; }
      return;
    }
    const schluessel = tiles.length + ':' + (typeof trackToCode === 'function'
      ? trackToCode(tiles) : String(tiles.map(t => t.type)))
      // Die automatischen Sektorgrenzen sind Teil der Zeichnung (v1.3.81).
      + ':' + trackSektorModus(tiles) + tiles.map((x) => x.sg ? 1 : 0).join('') + trackMode;
    if (schluessel !== ovKarteSchluessel) {
      const r = renderTrackPreview(tiles, null, { detailed: true, cars: [] });
      host.innerHTML = r.html;
      ovKarteGeo = r.geo;
      ovKarteSchluessel = schluessel;
    }
    const svg = host.firstElementChild;
    if (svg && ovKarteGeo && typeof karteAutosSetzen === 'function') {
      karteAutosSetzen(svg, ovKarteGeo, trackCarMarks());
    }
    // v1.3.88: der Bereich eines Zufallsevents (karteEreignisSetzen vergleicht eine Kennung, also
    // ohne DOM-Arbeit, solange sich nichts aendert).
    if (svg && ovKarteGeo && typeof karteEreignisSetzen === 'function') karteEreignisSetzen(svg, ovKarteGeo, zevKartenInfo());
  }

  // NOCHMAL: nach dem Rennen dasselbe Rennen mit denselben Einstellungen, per Kreuz auf dem
  // Uebersichtsschirm oder dem Knopf darin. Waehrend eines Rennens tut es nichts.
  function ovNochmal() {
    if (raceState !== 'finished') return false;
    toggleRace();
    return true;
  }
  if ($('ov-nochmal')) $('ov-nochmal').addEventListener('click', () => { ovNochmal(); });

  // PODEST DER DREI BESTEN (BESTELLT: "Rennende-Mock-up umsetzen"). Nach dem Rennen steht es
  // ueber der Ergebnistabelle: links Platz 2, Mitte Platz 1 (am hoechsten), rechts Platz 3.
  // Der Sieger bekommt die GESAMTZEIT, Platz 2 und 3 den Rueckstand (luecke) - so liest sich
  // ein Podest, und die Gesamtzeit ist hier die vergleichbare Zahl. Waehrend eines Rennens
  // bleibt das Podest leer und verborgen.
  // BESTELLT (v0.9.31): "Namen groesser, nur Plaetze 1 und 2, wenn keine weiteren Autos da
  // sind, und denk dir was Gutes fuer Rennen mit nur einem Auto aus." Allein gibt es ein
  // Solo-Podest: Gesamtzeit, Runden, beste Runde und der Vergleich mit deiner bisherigen
  // Bestzeit auf derselben Strecke (aus den gespeicherten Sitzungen).
  function ovSoloBestzeit() {
    try {
      const code = currentTrackTiles && currentTrackTiles.length > 1 ? trackToCode(currentTrackTiles) : '';
      if (!code) return null;
      const s = sessionStore().sessions;
      // Die gerade gespeicherte Sitzung (dieses Rennen) zaehlt nicht mit.
      const alt = s.length && Date.now() - Date.parse(s[s.length - 1].zeit) < 120000 ? s.slice(0, -1) : s;
      let best = null;
      for (const e of alt) {
        if (e.strecke !== code) continue;
        for (const a of (e.autos || [])) {
          if (a.rolle !== 'player') continue;
          for (const ms of (a.laps || [])) if (best === null || ms < best) best = ms;
        }
      }
      return best;
    } catch (e) { return null; }
  }
  function ovPodestMalen() {
    const host = $('ov-podest');
    if (!host) return;
    const zeilen = ovDaten();
    const fertig = raceState === 'finished';
    if (!fertig || zeilen.length < 1) {
      host.hidden = true;
      if (host.innerHTML) { host.innerHTML = ''; host._html = ''; }
      return;
    }
    host.hidden = false;
    // v1.1.25 BESTELLT: "Zeige die Autobildchen auf dem Gewinnerbildschirm." Ueber dem Namen das Bild aus der
    // Garage (Foto oder Farbe mit Kennbuchstabe), wie auf dem Aufstellungsschirm.
    const bildHtml = (z) => {
      const car = z && z.id ? garage.find((c) => c.device && String(c.device.id) === z.id) : null;
      return car ? gridAutoBild(car).replace('class="grid-auto"', 'class="grid-auto ov-auto"') : '';
    };
    const nameHtml = (z) => bildHtml(z) + '<span class="name"><i class="ov-farbe" style="background:'
      + (z.farbe || 'transparent') + '"></i>' + z.name + (z.dv || '') + '</span>';
    let html;
    if (zeilen.length === 1) {
      const z = zeilen[0];
      const alt = ovSoloBestzeit();
      let vergleich = '';
      if (z.beste !== null && z.beste !== undefined) {
        if (alt === null) vergleich = t('Erste Wertung auf dieser Strecke');
        else if (z.beste < alt) vergleich = '★ ' + t('Neue Bestzeit!') + ' −' + ((alt - z.beste) / 1000).toFixed(2) + ' s';
        else vergleich = '+' + ((z.beste - alt) / 1000).toFixed(2) + ' s ' + t('auf deine Bestzeit') + ' (' + formatLapTime(alt) + ')';
      }
      html = '<div class="platz platz-solo">' + nameHtml(z)
        + '<span class="solo-zeit">' + (z.summe > 0 ? formatLapTime(z.summe) : '–') + '</span>'
        + '<span class="solo-werte">' + z.runden + ' ' + t('Runden') + (z.beste ? ' · ' + t('Beste Runde') + ' ' + formatLapTime(z.beste) : '') + '</span>'
        + (vergleich ? '<span class="solo-vergleich' + (alt !== null && z.beste < alt ? ' neu' : '') + '">' + vergleich + '</span>' : '')
        + '<span class="block"><b>SOLO</b></span></div>';
      host.classList.add('solo'); host.classList.remove('zwei');
    } else {
      const reihe = zeilen.length === 2 ? [1, 0] : [1, 0, 2];
      html = reihe.map((zi) => {
        const z = zeilen[zi] || null;
        const nr = zi + 1;
        const klasse = 'platz-' + nr;
        const name = z ? nameHtml(z) : '<span class="name leer"></span>';
        const zeit = !z ? '<span class="zeit"></span>'
          : (nr === 1
              ? (z.summe > 0 ? '<span class="zeit zeit-1">' + formatLapTime(z.summe) + '</span>'
                             : '<span class="zeit"></span>')
              : '<span class="zeit">' + (z.luecke || '&ndash;') + '</span>');
        return '<div class="platz ' + klasse + '">' + name + zeit
          + '<span class="block"><b>' + nr + '</b></span></div>';
      }).join('');
      host.classList.toggle('zwei', zeilen.length === 2); host.classList.remove('solo');
    }
    if (host._html !== html) { host._html = html; host.innerHTML = html; } // v1.7.116: gegen den Cache vergleichen, nicht gegen das umkodierte innerHTML
  }

  function ovScreenRender() {
    const tab = $('ov-tab');
    if (!tab) return;
    ovPodestMalen();
    // NACH DEM RENNEN: die Spalte "letzte" wird ausgeblendet (nur die beste zaehlt dann noch),
    // und das eigene Auto bekommt eine Akzentleiste statt einer Umrandung (90-CSS).
    const ovSchirm = $('race-ovscreen');
    if (ovSchirm) ovSchirm.classList.toggle('ov-fertig', raceState === 'finished');
    if ($('ov-nochmal')) $('ov-nochmal').hidden = raceState !== 'finished';
    ovKarteMalen();
    const zeilen = ovDaten();
    // Die schnellste Runde des FELDES, violett wie in der Formel 1. Hier und nicht in
    // ovDaten(): dort ist die Zeile noch allein, und "die schnellste" ist ein Vergleich.
    const bestenListe = zeilen.map((z) => z.beste).filter((v) => v !== null);
    const feldBeste = bestenListe.length ? Math.min.apply(null, bestenListe) : null;
    for (const z of zeilen) z.istBeste = feldBeste !== null && z.beste === feldBeste;
    schreibeWert($('ov-kopf-lage'), t(raceState === 'idle' ? 'kein Rennen'
      : raceState === 'countdown' ? 'Start'
      : raceFormationLap ? 'Einführungsrunde'
      : raceState === 'finishing' ? 'letzte Runde'
      // v1.3.78 BEHOBEN: nach der Zielflagge stand hier "laeuft" - 'finished' fehlte.
      : raceState === 'finished' ? 'beendet' : 'läuft'));
    const bestEl = $('ov-eigen-beste');
    const pitEl = $('ov-kopf-pit');
    if (pitEl) {
      const aktivListe = [];
      let irgendSrv = false;
      if (pitState !== 'off') {
        const srv1 = pitState === 'servicing';
        if (srv1) irgendSrv = true;
        aktivListe.push({ nr: 1, srv: srv1 });
      }
      if (typeof zweiSpieler !== 'undefined' && zweiSpieler && typeof zusatzAktiv === 'function') {
        for (const z of zusatzAktiv()) {
          if (z && z.box && z.box.lage !== 'aus') {
            const srv = z.box.lage === 'service';
            if (srv) irgendSrv = true;
            aktivListe.push({ nr: z.nr, srv });
          }
        }
      }
      pitEl.hidden = !aktivListe.length;
      if (aktivListe.length) {
        pitEl.classList.toggle('ov-kopf-pit-srv', irgendSrv);
        const txt = (aktivListe.length === 1 && aktivListe[0].nr === 1 && !(typeof zweiSpieler !== 'undefined' && zweiSpieler && typeof zusatzAktiv === 'function' && zusatzAktiv().length))
          ? (aktivListe[0].srv ? t('BOX SERVICE') : t('BOX AKTIV'))
          : aktivListe.map((x) => 'P' + x.nr + ' ' + (x.srv ? t('BOX SERVICE') : 'PIT LIMITER')).join(' \u00b7 ');
        schreibeWert(pitEl, txt);
      }
    }
    const eigenZ = zeilen.find((z) => z.rolle === 'player') || null;
    if (bestEl) {
      const zeigen = !!(eigenZ && (eigenZ.beste !== null || raceState !== 'idle'));
      bestEl.hidden = !zeigen;
      if (zeigen) {
        bestEl.classList.toggle('ov-feldbeste', !!eigenZ.istBeste);
        const bestHtml = '<small>' + t('Beste') + '</small><b>'
          + (eigenZ.beste === null ? '&ndash;' : formatLapTime(eigenZ.beste)) + '</b>';
        if (bestEl._html !== bestHtml) { bestEl._html = bestHtml; bestEl.innerHTML = bestHtml; }
      }
    }
    // Die Kachel der Strecke traegt im ACC-Schirm eine Ueberschrift (CSS ::before aus
    // data-titel), damit sie uebersetzt werden kann.
    const karteEl = $('ov-karte');
    if (karteEl && karteEl.dataset.titel !== t('Strecke')) karteEl.dataset.titel = t('Strecke');
    // "Runde 10" statt einer nackten 10 rechts im Kopf (v1.3.78).
    schreibeWert($('ov-kopf-runde'), zeilen.length ? t('Runde') + ' ' + zeilen[0].runden : '');

    ovDiagrammMalen();
    ovSektorenMalen();
    if (!zeilen.length) {
      if (tab.dataset.autos !== '1') tab.dataset.autos = '1';
      if (tab.dataset.leer !== '1') {
        tab.dataset.leer = '1';
        tab._html = null; // v1.7.116: Cache verwerfen, der Inhalt wird ersetzt
        tab.innerHTML = '<div class="ov-zeile"><span class="ov-pos"></span>'
          + '<span></span><span class="ov-name" data-i18n-skip>'
          + t('Noch keine Runde gefahren') + '</span>'
          + '<span></span><span></span><span></span><span></span><span></span>'
          + '<span></span><span class="ov-fehlles"></span><span class="ov-abseits"></span><span class="ov-strafe"></span></div>';
      }
      return;
    }
    tab.dataset.leer = '0';

    // NEU AUFGEBAUT statt eingesetzt: die Zeilen wechseln ihre Reihenfolge, und ein
    // Umsortieren vorhandener Knoten waere mehr Buchhaltung als ein neuer Aufbau von
    // hoechstens acht Zeilen. Element-ids gibt es hier keine, der Zaehltest bleibt heil.
    // STRAFEN (v1.3.78, aus Entwurf A): RAMMER fuer eine offene Rammstrafe, beim eigenen
    // Auto nach dem Ziel die Zeit fuer verpasste Pflichtstopps. Die Spalte erscheint nur,
    // wenn eine Zeile eine Strafe hat (Klasse ov-mit-strafe) - sonst bleibt alles wie es war.
    let mitStrafe = false;
    const strafeVon = (z, eigen) => {
      let txt = '';
      if (typeof rammStrafeOffen === 'function' && z.id) {
        const car = garage.find((c) => c.device && String(c.device.id) === z.id);
        if (car && rammStrafeOffen(car) > rammTempoOffen(car)) txt = t('RAMMER');
        if (car && raceState !== 'finished' && rammTempoOffen(car) > 0) txt += (txt ? ' ' : '') + '+' + rammTempoOffen(car) + ' s';   // nach dem Ziel steckt sie in racePenaltyMs
      }
      if (eigen && raceState === 'finished' && racePenaltyMs() > 0) {
        txt += (txt ? ' ' : '') + '+' + Math.round(racePenaltyMs() / 1000) + ' s';
      }
      // v1.3.88: Spieler 2/3 ebenso, und offene Durchfahrtsstrafen (Zufallsevents) als DT.
      const nrS = eigen ? 1 : spielerPlatzVonRolle(z.rolle);
      if (nrS >= 2 && raceState === 'finished' && strafeMsVon(nrS) > 0) {
        txt += (txt ? ' ' : '') + '+' + Math.round(strafeMsVon(nrS) / 1000) + ' s';
      }
      if (nrS >= 1 && zevStrafeLabel(nrS)) txt += (txt ? ' ' : '') + zevStrafeLabel(nrS);
      if (txt) mitStrafe = true;
      return txt;
    };
    // DIE KOPFZEILE der Spalten. Sichtbar nur in der Ansicht ACC (Timing-Fenster); die
    // anderen Ansichten erklaeren die Spalten wie bisher in der Fusszeile.
    const kopfZeile = '<div class="ov-zeile ov-kopfz" aria-hidden="true"><span class="ov-pos"></span><span></span>'
      + '<span class="ov-name">' + t('Auto') + '</span><span class="ov-runden">' + t('Rd') + '</span>'
      + '<span class="ov-pit">' + t('Stopps') + '</span><span>' + t('Mix') + '</span>'
      + '<span class="ov-zeit ov-letzte">' + t('Letzte') + '</span><span class="ov-zeit">' + t('Beste') + '</span>'
      + '<span class="ov-luecke">' + t('Rückst.') + '</span>'
      + '<span class="ov-fehlles" title="' + t('Runden mit >10% nicht gelesenen Teilen') + '">&gt;10%</span>'
      + '<span class="ov-abseits" title="' + t('Zeit jenseits der Bahn (%)') + '">' + t('Abseits') + '</span>'
      + '<span class="ov-strafe">' + t('Strafe') + '</span></div>';
    // v1.9.32 BESTELLT: "markiere jeweils, welche Autos bei einem selbst mitfahren und welche nicht" (nur mit Online-Autos).
    const mitWo = typeof eoWoHtml === 'function' && (zeilen.some((z) => z.online) || eoNpcFernDa());
    const html = zeilen.map((z) => {
      const eigen = z.rolle === 'player';
      // v1.8.105: NPCs haben Tank und Reifen (90a-npc-verbrauch.js) - ihre Stopps zaehlen, und klein unter dem Namen
      // stehen Tank und Reifenrest in Prozent (nur solange ihr Verbrauch gilt).
      const npcAuto = !eigen && z.id ? garage.find((c) => c.ghost && c.device && String(c.device.id) === z.id) : null;
      const eoZus = z.online && typeof eoOvZusatzText === 'function' ? eoOvZusatzText(z) : '';
      const npcVr = eoZus || (npcAuto && typeof npcVerbrauchKurz === 'function' ? npcVerbrauchKurz(npcAuto) : '');
      const npcTyp = npcAuto && typeof kiTypKurz === 'function' ? kiTypKurz(npcAuto) : '';   // v2.1.36 (Vorschlag 2.2): "der Typ sollte in der Rennübersicht stehen"
      const stops = eigen ? racePitDone : ((npcAuto && npcAuto.ghost.npcStopps) || 0);
      // EIN P UND EINE ZAHL, wie gewuenscht: das P sagt "war drin", die Zahl wie oft. Bei
      // genau einem Stopp bleibt die 1 weg - eine 1 neben einem P liest man als Platz.
      const p = stops > 0 ? 'P' + (stops > 1 ? '<b>' + stops + '</b>' : '') : '';
      // NUR DAS EIGENE AUTO hat eine Mischung: Ghosts haben kein Reifenmodell. Ein Feld,
      // das fuer sie eine Farbe zeigte, waere eine Erfindung - es bleibt leer.
      const mix = eigen
        ? '<span class="ov-mix" style="background:' + mischungFarbe(tyres) + '"></span>'
        : '<span class="ov-mix ov-mix-leer"></span>';
      const flTxt = z.fehllesRunden === null || z.fehllesRunden === undefined ? '&ndash;' : String(z.fehllesRunden);
      const abTxt = z.abseitsPct === null || z.abseitsPct === undefined ? '&ndash;' : (z.abseitsPct.toFixed(1).replace('.', ',') + '%');
      return '<div class="ov-zeile' + (eigen ? ' ov-ich' : '') + (z.online ? ' ov-online' : '') + '">'
        + '<span class="ov-pos">' + z.pos + '</span>'
        + '<span class="ov-farbe" style="background:' + (z.farbe || 'transparent') + '"></span>'
        + '<span class="ov-name" data-i18n-skip>' + z.name
        + (z.online && typeof eoBadgeHtml === 'function' ? ' ' + eoBadgeHtml(z.quelle) : '') + (z.dv || '')
        + (mitWo ? ' ' + eoWoHtml(!z.online) : '')
        + (z.anders ? '<small class="ov-npc-vr">' + t('andere Strecke') + '</small>' : (npcTyp || npcVr ? '<small class="ov-npc-vr">' + (npcTyp ? '<span class="ov-npc-typ">' + npcTyp + '</span>' : '') + (npcTyp && npcVr ? ' · ' : '') + npcVr + '</small>' : '')) + '</span>'
        + '<span class="ov-runden">' + z.runden + '</span>'
        + '<span class="ov-pit">' + p + '</span>'
        + mix
        + '<span class="ov-zeit ov-letzte">' + (z.letzte === null ? '&ndash;' : formatLapTime(z.letzte)) + '</span>'
        + '<span class="ov-zeit' + (z.istBeste ? ' ov-feldbeste' : '') + '">'
        + (z.beste === null ? '&ndash;' : formatLapTime(z.beste)) + '</span>'
        + '<span class="ov-luecke">' + z.luecke + '</span>'
        + '<span class="ov-fehlles" title="' + t('Runden mit >10% nicht gelesenen Teilen') + '">' + flTxt + '</span>'
        + '<span class="ov-abseits" title="' + t('Zeit jenseits der Bahn (%)') + '">' + abTxt + '</span>'
        + '<span class="ov-strafe">' + strafeVon(z, eigen) + '</span>'
        + '</div>';
    }).join('');
    // BESTELLT: "im Mehrspieler alle Spieler mit ihren Zeiten und Positionen zeigen". Die
    // lokalen Zeilen (eigene Autos/Ghosts) bleiben; die anderen Geraete aus der Rangliste
    // kommen als zusaetzliche Zeilen dazu - jede mit ihren gemeldeten Runden/Zeiten.
    let mpHtml = '';
    let mpZeilenZahl = 0;
    // try: mpStand liest mp aus 97-sessions.js - ein Aufruf vor dessen Auswertung (Sprachwechsel
    // beim Laden) waere sonst ein Fehler der Ladereihenfolge (temporale Todeszone).
    let mpStandJetzt = null;
    try { mpStandJetzt = typeof mpStand === 'function' ? mpStand() : null; } catch (e) { /* Ladefolge */ }
    if (mpStandJetzt) {
      const stand = mpStandJetzt;
      const leute = (stand && stand.fahrer) || [];
      const lokale = new Set();
      const fernIds = new Set();
      if (typeof raceAllCars === 'function') {
        raceAllCars().forEach((c) => {
          if (c && c.name) lokale.add(c.name);
          if (c && c.fernId) fernIds.add(String(c.fernId));
        });
      }
      const zeit = (x) => (x === null || x === undefined) ? '&ndash;'
        : formatLapTime(Math.round((x || 0) * 1000));
      leute.forEach((f, i) => {
        // v0.9.41: der EIGENE Eintrag steht schon als lokale Zeile da (das eigene Auto). Der
        // Abgleich ueber den Namen griff nicht, weil der Fahrername nicht der Autoname ist -
        // GEMELDET: "es werden 3 Autos angezeigt: ich mit meinem Namen und dann das Auto".
        // v1.8.166: ferne Online-Gegner derselben Strecke stehen bereits ueber eoStandDaten() in zeilen.
        if (f.id === mp.id || lokale.has(f.name) || fernIds.has(String(f.id))) return;
        mpZeilenZahl++;
        const best = f.beste === null || f.beste === undefined;
        mpHtml += '<div class="ov-zeile ov-mp' + (f.id === mp.id ? ' ov-ich' : '') + '">'
          + '<span class="ov-pos">' + (i + 1) + '</span>'
          + '<span class="ov-farbe" style="background:#8b99b4"></span>'
          + '<span class="ov-name" data-i18n-skip>' + String(f.name).replace(/</g, '&lt;') + '</span>'
          + '<span class="ov-runden">' + f.laps + '</span>'
          + '<span class="ov-pit"></span>'
          + '<span class="ov-mix ov-mix-leer"></span>'
          + '<span class="ov-zeit ov-letzte">' + (f.letzte === null || f.letzte === undefined ? '&ndash;' : formatLapTime(Math.round(f.letzte * 1000))) + '</span>'
          + '<span class="ov-zeit' + (best ? '' : ' ov-feldbeste') + '">' + (best ? '&ndash;' : formatLapTime(Math.round(f.beste * 1000))) + '</span>'
          + '<span class="ov-luecke"></span>'
          + '<span class="ov-fehlles">&ndash;</span>'
          + '<span class="ov-abseits">&ndash;</span>'
          + '<span class="ov-strafe"></span>'
          + '</div>';
      });
    }
    // v1.9.32: die NPCs der anderen unter der Rangliste, ohne Platz (97f-online-npcs.js).
    const eoNpcHtml = typeof eoNpcZeilenHtml === 'function' ? eoNpcZeilenHtml() : '';
    const eoNpcZahl = eoNpcHtml ? (eoNpcHtml.match(/class="ov-zeile/g) || []).length : 0;
    const zeilenZahl = zeilen.length + mpZeilenZahl + eoNpcZahl;
    const autosBucket = zeilenZahl <= 1 ? '1' : zeilenZahl === 2 ? '2' : zeilenZahl === 3 ? '3'
      : zeilenZahl <= 4 ? '4' : zeilenZahl <= 6 ? '6' : 'viel';
    if (tab.dataset.autos !== autosBucket) tab.dataset.autos = autosBucket;
    const zusammen = kopfZeile + html + mpHtml + eoNpcHtml;
    const mitBahnStat = raceState === 'finished' && !!raceWarBahnModus;
    tab.classList.toggle('ov-mit-strafe', mitStrafe);
    tab.classList.toggle('ov-mit-bahnstat', mitBahnStat);
    // Die Mischungsfarbe steht als eigener Balken NEBEN der Zeile, weil sie eine Farbe und
    // keine Zahl ist. Sie wird hier eingesetzt, damit die Spaltenbreiten fest bleiben.
    if (tab._html !== zusammen) { tab._html = zusammen; tab.innerHTML = zusammen; } // v1.7.116: gegen den Cache vergleichen, nicht gegen das umkodierte innerHTML
    const fuss = $('ov-fuss');
    if (fuss) {
      fuss.textContent = 'Platz \u00b7 Runden \u00b7 Stopps \u00b7 Mischung'
        + (raceState === 'finished' ? '' : ' \u00b7 letzte')
        + ' \u00b7 beste \u00b7 R\u00fcckstand'
        + (mitBahnStat ? ' \u00b7 ' + t('>10% = Runden mit >10% Fehllesungen · Abseits = Zeit jenseits der Bahn') : '')
        + ' \u00b7 Reifen und Stopps nur f\u00fcr das'
        + ' eigene Auto simuliert'
        + (mitWo ? ' \u00b7 ' + t('Karte: Ring = nur online, hohl = NPC eines anderen, blass = dein Zwilling') : '');
    }
  }

  // ---- ZEITEN JE RUNDE ALS LINIENDIAGRAMM ---------------------------------------------
  //
  // BESTELLT: "in den Rennuebersicht-Cockpitscreen noch ein Diagramm mit Zeiten je Runde
  // einbauen, sodass es lesbar ist, aber nicht zu voll (x = Runde, y = Zeit in s, mit
  // horizontalen Linien; Liniendiagramm und je Zeit ein Punkt)". Eine Linie je Auto in
  // seiner Farbe. Die y-Achse endet knapp ueber dem Ausreisserzaun: eine Boxenrunde von
  // doppelter Laenge wuerde sonst alle anderen zu einer flachen Linie zusammendruecken - sie
  // wird dann oben am Rand als Pfeil gezeigt. Antippen schaltet um zwischen Runde und den
  // einzelnen Sektoren (nur wenn Sektoren an sind).
  // v1.9.49: Live zeigt der Plot nur die letzten 5 Runden, am Rennende alle Runden + Auswertung.
  const OV_PLOT_LIVE_RUNDEN = 5;
  let ovDiagrammArt = 0;   // 0 = Runde, 1..n = Sektor n
  function ovDiagrammReihen() {
    return raceAllCars().map((c) => {
      const werte = ovDiagrammArt === 0
        ? c.laps.map((l) => l.ms)
        : (c.sektoren || []).map((sek) => sek[ovDiagrammArt - 1]).filter((v) => v > 0);
      return { farbe: c.farbe || '#9aa4b8', rolle: c.role || '', werte: werte.map((ms) => ms / 1000) };
    }).filter((r) => r.werte.length);
  }
  function ovAuswertungHtml() {
    if (raceState !== 'finished') return '';
    const autos = raceAllCars();
    const ziel = autos.find((c) => c.role === 'player' && c.laps.length)
      || autos.find((c) => c.laps.length);
    if (!ziel || !ziel.laps.length) return '';
    const msListe = ziel.laps.map((l) => l.ms);
    const n = msListe.length;
    const bestMs = Math.min.apply(null, msListe);
    const bestRunde = msListe.indexOf(bestMs) + 1;
    const maxMs = Math.max.apply(null, msListe);
    const schnittMs = Math.round(msListe.reduce((a, b) => a + b, 0) / n);
    const stdMs = n > 1
      ? Math.sqrt(msListe.reduce((s, v) => s + (v - schnittMs) * (v - schnittMs), 0) / n)
      : 0;
    return '<div class="ov-auswertung" id="ov-auswertung" data-runden="' + n + '">'
      + '<span class="ov-ausw-feld"><small>' + t('Runden') + '</small><b>' + n + '</b></span>'
      + '<span class="ov-ausw-feld ov-ausw-best"><small>' + t('Beste') + ' R' + bestRunde + '</small><b>'
      + formatLapTime(bestMs) + '</b></span>'
      + '<span class="ov-ausw-feld"><small>' + t('Schnitt') + '</small><b>' + formatLapTime(schnittMs) + '</b></span>'
      + '<span class="ov-ausw-feld" title="' + t('Langsamste') + ' ' + formatLapTime(maxMs) + '"><small>'
      + t('Konstanz') + '</small><b>' + (n > 1 ? '&plusmn;' + (stdMs / 1000).toFixed(2) + ' s' : '&ndash;')
      + '</b></span></div>';
  }
  function ovDiagrammMalen() {
    const host = $('ov-diagramm');
    if (!host) return;
    if (ovDiagrammArt > 0 && sektorAnzeigeZahl() <= 1) ovDiagrammArt = 0;
    const alleReihen = ovDiagrammReihen();
    if (!alleReihen.length) { if (host.innerHTML) { host.innerHTML = ''; host._html = ''; } return; }
    const fertig = raceState === 'finished';
    const nGesamt = Math.max.apply(null, alleReihen.map((r) => r.werte.length));
    const ab = (!fertig && nGesamt > OV_PLOT_LIVE_RUNDEN) ? (nGesamt - OV_PLOT_LIVE_RUNDEN) : 0;
    const reihen = alleReihen
      .map((r) => ({ farbe: r.farbe, rolle: r.rolle, werte: r.werte.slice(ab) }))
      .filter((r) => r.werte.length);
    const alle = reihen.flatMap((r) => r.werte).sort((a, b) => a - b);
    if (!alle.length) { if (host.innerHTML) { host.innerHTML = ''; host._html = ''; } return; }
    const W = 300, H = 110, L = 30, R = 6, T = 8, B = 16;
    const nMax = Math.max.apply(null, reihen.map((r) => r.werte.length));
    // Obergrenze nach Tukey (drittes Quartil + 1,5 x Quartilsabstand), gedeckelt aufs
    // Maximum: auch bei nur fuenf Runden erkennt das eine Boxenrunde als Ausreisser, ein
    // festes 90. Perzentil waere dort schon die langsamste Runde selbst.
    const q = (f) => alle[Math.min(alle.length - 1, Math.floor((alle.length - 1) * f))];
    const zaun = q(0.75) + 1.5 * (q(0.75) - q(0.25));
    let y0 = alle[0], y1 = Math.min(alle[alle.length - 1], Math.max(zaun, q(0.75)));
    if (y1 - y0 < 0.4) { const m = (y0 + y1) / 2; y0 = m - 0.2; y1 = m + 0.2; }
    const pad = (y1 - y0) * 0.12;
    y0 -= pad; y1 += pad;
    const sx = (i) => L + (nMax > 1 ? i / (nMax - 1) : 0.5) * (W - L - R);
    const sy = (v) => T + (1 - (Math.min(v, y1) - y0) / (y1 - y0)) * (H - T - B);
    let g = '';
    for (let k = 0; k <= 3; k++) {
      const v = y0 + (y1 - y0) * k / 3, Y = sy(v);
      g += '<line x1="' + L + '" y1="' + Y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y.toFixed(1)
         + '" class="ov-dia-gitter"/><text x="' + (L - 3) + '" y="' + (Y + 3).toFixed(1)
         + '" text-anchor="end" class="ov-dia-text">' + v.toFixed(1) + '</text>';
    }
    const schritt = Math.max(1, Math.ceil(nMax / 8));
    for (let i = 0; i < nMax; i += schritt) {
      g += '<text x="' + sx(i).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle"'
         + ' class="ov-dia-text">' + (ab + i + 1) + '</text>';
    }
    let linien = '';
    // v0.9.43 GEMELDET: "In den Linienplots sieht man das Auto mit der schwarzen Farbe nicht."
    // Erst fuer ALLE Reihen ein weisser, halbdurchsichtiger Saum (wie im Positionsdiagramm),
    // dann die Linien darueber - sonst deckte ein spaeterer Saum eine fruehere Linie zu.
    const SAUM = 'rgba(255,255,255,0.55)';
    for (const r of reihen) {
      const pts = r.werte.map((v, i) => [sx(i), sy(v)]);
      if (pts.length > 1) {
        linien += '<polyline fill="none" stroke="' + SAUM + '" stroke-width="4" stroke-linejoin="round" '
          + 'stroke-linecap="round" points="' + pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') + '"/>';
      }
      for (const q of pts) {
        linien += '<circle class="ov-dia-saum" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.4" fill="' + SAUM + '"/>';
      }
    }
    for (const r of reihen) {
      const pts = r.werte.map((v, i) => [sx(i), sy(v), v > y1]);
      linien += '<polyline fill="none" stroke="' + r.farbe + '" stroke-width="1.6" points="'
        + pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') + '"/>';
      for (const q of pts) {
        linien += q[2]
          ? '<path d="M' + (q[0] - 3).toFixed(1) + ',' + (q[1] + 4).toFixed(1) + ' L' + q[0].toFixed(1)
            + ',' + q[1].toFixed(1) + ' L' + (q[0] + 3).toFixed(1) + ',' + (q[1] + 4).toFixed(1)
            + '" fill="' + r.farbe + '"/>'
          : '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="2.2" fill="'
            + r.farbe + '"/>';
      }
    }
    if (fertig) {
      const fokus = reihen.find((r) => r.rolle === 'player') || reihen[0];
      if (fokus && fokus.werte.length) {
        const minV = Math.min.apply(null, fokus.werte);
        const minI = fokus.werte.indexOf(minV);
        if (minI >= 0) {
          linien += '<circle class="ov-dia-best" cx="' + sx(minI).toFixed(1) + '" cy="' + sy(minV).toFixed(1)
            + '" r="4.4" fill="none" stroke="#d595ff" stroke-width="1.4"/>';
        }
      }
    }
    const titel = ovDiagrammArt === 0 ? t('Runde') : 'S' + ovDiagrammArt;
    const bereich = fertig
      ? ' (' + t('alle') + ' ' + nGesamt + ')'
      : (ab > 0 ? ' (' + t('letzte 5') + ')' : '');
    const html = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="ov-dia-svg" role="img"'
      + ' data-modus="' + (fertig ? 'alle' : 'live5') + '" data-von="' + (ab + 1) + '" data-bis="' + nGesamt + '"'
      + ' aria-label="' + t('Zeiten je Runde') + '">' + g + linien
      + '<text x="' + (W - R) + '" y="' + (T + 7) + '" text-anchor="end" class="ov-dia-titel">'
      + titel + bereich + ' [s]</text></svg>' + ovAuswertungHtml();
    if (host._html !== html) { host._html = html; host.innerHTML = html; } // v1.7.116: gegen den Cache vergleichen, nicht gegen das umkodierte innerHTML
  }
  if ($('ov-diagramm')) {
    $('ov-diagramm').addEventListener('click', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('.ov-auswertung')) return;
      const sz = sektorAnzeigeZahl();
      ovDiagrammArt = sz > 1 ? (ovDiagrammArt + 1) % (sz + 1) : 0;
      ovDiagrammMalen();
    });
  }

  // ---- SEKTOREN ALS TABELLE -------------------------------------------------------
  //
  // Je Auto die BESTE Zeit jedes Sektors und die beste Runde. Je Spalte: die schnellste
  // gruen, die langsamste rot hinterlegt (BESTELLT: "beste und schlechteste Sektoren und
  // Gesamtzeiten je Auto in gruen und rot hervorheben (Hintergrundfarbe)"). Nur mit
  // eingeschalteten Sektoren - sonst ist die Rundenspalte der Tabelle darueber dasselbe.
  function ovSektorenMalen() {
    const host = $('ov-sektoren');
    if (!host) return;
    const sz = sektorAnzeigeZahl();
    if (sz <= 1) { if (host.innerHTML) { host.innerHTML = ''; host._html = ''; } return; }
    // v1.3.81: automatische Sektoren eine Nachkommastelle kuerzer (Meldegenauigkeit); die
    // Rundenspalte bleibt bei zweien. Ungueltige (null) fallen schon aus dem Filter unten.
    const sekStellen = sektorZiel() <= 1 ? 1 : 2;
    const autos = raceAllCars().map((c) => {
      const beste = [];
      for (let k = 0; k < sz; k++) {
        const v = (c.sektoren || []).map((sek) => sek[k]).filter((x) => x > 0);
        beste.push(v.length ? Math.min.apply(null, v) : null);
      }
      const runden = c.laps.map((l) => l.ms);
      beste.push(runden.length ? Math.min.apply(null, runden) : null);
      return { name: c.name, farbe: c.farbe, werte: beste };
    });
    if (!autos.length) { if (host.innerHTML) { host.innerHTML = ''; host._html = ''; } return; }
    const spalten = sz + 1;
    const grenzen = [];
    for (let k = 0; k < spalten; k++) {
      const v = autos.map((a) => a.werte[k]).filter((x) => x !== null);
      grenzen.push(v.length > 1 ? [Math.min.apply(null, v), Math.max.apply(null, v)] : null);
    }
    const kopf = '<tr><th></th>' + Array.from({ length: sz }, (_, k) => '<th>S' + (k + 1) + '</th>').join('')
      + '<th>' + t('Runde') + '</th></tr>';
    const zeilen = autos.map((a) => '<tr><td><span class="ov-farbe" style="background:'
      + (a.farbe || 'transparent') + '"></span> ' + a.name + '</td>'
      + a.werte.map((v, k) => {
        const gr = grenzen[k];
        const cls = v === null || !gr || gr[0] === gr[1] ? ''
          : v === gr[0] ? ' class="ov-sek-best"' : v === gr[1] ? ' class="ov-sek-schlecht"' : '';
        return '<td' + cls + '>' + (v === null ? '&ndash;' : (v / 1000).toFixed(k < sz ? sekStellen : 2)) + '</td>';
      }).join('') + '</tr>').join('');
    const html = '<table class="ov-sek-tab">' + kopf + zeilen + '</table>';
    if (host._html !== html) { host._html = html; host.innerHTML = html; } // v1.7.116: gegen den Cache vergleichen, nicht gegen das umkodierte innerHTML
  }

  // FINGER UND PAD AUF EINEM WEG. Ein Tipp auf eine Zeile waehlt sie an und schaltet sie -
  // dieselbe Funktion, die die Taste ruft. Zwei Wege mit eigener Logik waeren zwei Wege, die
  // auseinanderlaufen, und pitToggle() sagt in seinem Kommentar schon, warum das nicht sein
  // soll.
  if ($('race-pitscreen')) {
    $('race-pitscreen').addEventListener('click', (ev) => {
      const zeile = ev.target.closest ? ev.target.closest('.pit-row') : null;
      if (!zeile) return;
      const i = PIT_SCREEN_ROWS.findIndex((z) => z.el === zeile.id);
      if (i < 0) return;
      pitScreenSel = i;
      pitScreenSelect(PIT_SCREEN_ROWS[i].id);
    });
  }

  // BEI EINEM SPRACHWECHSEL BEIDE NEU MALEN, nicht nur den sichtbaren. Ihre Werte gehen
  // durch t(), werden aber zur Laufzeit geschrieben - der verborgene Schirm behielte sonst
  // seinen alten Text bis zum naechsten Blaettern, und die Uebersetzungspruefung liest auch
  // verborgene Elemente.
  if (typeof i18nOnLangChange === 'function') {
    i18nOnLangChange(() => { pitScreenRender(); ovScreenRender(); });
  }

  // Beide Schirme auf einem eigenen Takt, aus dem oben genannten Grund.
  setInterval(() => {
    if (typeof cockpitTouchSchirmSync === 'function') cockpitTouchSchirmSync();
    if (typeof cockpitScreenIst !== 'function') return;
    const s = cockpitScreenIst();
    // Der Beide-Schirm malt im Sendetakt (cockpitNachSenden), solange gesendet wird.
    if (s && s.id === 'main' && beideSchirmOffen() && performance.now() - cockpitGemaltAt < 400) return;
    if (s && s.malen) s.malen();
  }, 120);

  // Three distinguishable confirmations, so the ear alone tells you which job finished.
  // ---- MECHANISCHE SIGNALE IN DER BOXENGASSE (v1.2.4) -------------------------------------
  // BESTELLT: "Boxengasse-Sounds: koennen wir das Bling, Blip und Duueet standardmaessig ausschalten oder durch einen
  // mechanischen Ton ersetzen?" Statt Sinus- und Rechtecktoenen kurze Ausschnitte aus den Aufnahmen, die in der Box
  // ohnehin laufen: die Ratsche (pit_repair.ogg) und der Schlagschrauber (pit_wrench_paar.ogg). Die alten Toene gibt
  // es weiter mit dem Schalter "Alte Boxen-Signaltoene" (Optionen > Ton, Standard aus).
  function pitAlteSignale() { const el = $('setting-pit-alt-toene'); return !!(el && el.checked); }
  function pitEinzelklang(buf, ab, dauer, gain) {
    if (!buf || !audioCtx || !soundEnabled) return false;
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const g = audioCtx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(tonZiel('fx'));
    src.start(0, Math.min(ab, Math.max(0, buf.duration - 0.05)), dauer);
    return true;
  }
  // true = mechanisch gespielt (dann kein alter Ton). Faellt eine Aufnahme aus, kommt der alte Ton.
  function pitSignalMechanisch(art) {
    if (pitAlteSignale()) return false;
    if (boxNeu()) return true;   // v2.1.6: jede Arbeit klingt schon selbst zu Ende (80j), dazu braucht es kein Zeichen
    const ratsche = fxBuffers.pitRepair, schrauber = fxBuffers.pitPaar;
    if (art === 'tank') return pitEinzelklang(ratsche, 0, 0.16, 0.5);
    if (art === 'reifen') return pitEinzelklang(schrauber, 1.30, 0.32, 0.5);
    if (art === 'reparatur') return pitEinzelklang(ratsche, 0, 0.34, 0.5);
    if (art === 'fertig') {
      const a = pitEinzelklang(schrauber, 0.02, 0.36, 0.6);
      rennZeitTimeout(() => pitEinzelklang(ratsche, 0, 0.16, 0.55), 380);
      return a;
    }
    if (art === 'raus' || art === 'gasse') return pitEinzelklang(ratsche, 0, 0.2, 0.45);
    return false;
  }
  function pitChimeFuel()   { if (pitSignalMechanisch('tank')) return;
                              playTone(520, 0.10, 'sine', 0.16);
                              rennZeitTimeout(() => playTone(780, 0.16, 'sine', 0.16), 90); }
  function pitChimeTyres()  { if (pitSignalMechanisch('reifen')) return;
                              playTone(300, 0.12, 'triangle', 0.16);
                              rennZeitTimeout(() => playTone(300, 0.16, 'triangle', 0.14), 130); }
  function pitChimeRepair() { if (pitSignalMechanisch('reparatur')) return;
                              playTone(660, 0.10, 'sine', 0.15);
                              rennZeitTimeout(() => playTone(880, 0.10, 'sine', 0.15), 80);
                              rennZeitTimeout(() => playTone(1170, 0.18, 'sine', 0.15), 160); }
  // Deliberately the loudest and most distinct of the four: this is the one that means GO.
  function pitChimeReady()  { if (pitSignalMechanisch('fertig')) return;
                              playTone(880, 0.13, 'square', 0.20);
                              rennZeitTimeout(() => playTone(1320, 0.26, 'square', 0.20), 120); }

  function describePitPlan(p) {
    if (pitPlanEmpty(p)) return `nur ${PIT_EMPTY_STOP_S.toFixed(0)} s Standzeit`;
    const parts = [];
    // Wieviel getankt wird, gehoert in die Meldung: "tanken" allein laesst offen, ob der
    // Stopp vier oder zwei Sekunden dauert, und genau das ist die Entscheidung dahinter.
    if (p.refuel) {
      const z = tankZielNorm(p.refuel);
      parts.push(z >= 100 ? 'tanken' : 'tanken auf ' + fuelLiters(z) + ' l');
    }
    if (p.tyres) parts.push('Reifen');
    if (p.repair) parts.push('reparieren');
    return parts.join(' + ');
  }

  // Dasselbe fuer die Meldung im Bild, in der Sprache der App (die deutsche Fassung oben steht nur im Protokoll).
  function pitPlanWorte(p) {
    if (pitPlanEmpty(p)) return t('Standzeit') + ' ' + PIT_EMPTY_STOP_S.toFixed(0) + ' s';
    const z = tankZielNorm(p.refuel), l = [];
    if (p.refuel) l.push(t('Tanken') + (z >= 100 ? '' : ' ' + fuelLiters(z) + ' l'));
    if (p.tyres) l.push(t('Reifen')); if (p.repair) l.push(t('Reparieren'));
    return l.join(' + ');
  }

  // D-pad while a stop is armed. Returns true if the press was consumed, so the caller can
  // leave the normal D-pad bindings alone the rest of the time — the pad keeps its usual
  // job except during a pit stop, which is what was asked for.
  // Ist diese Arbeit ueberhaupt simuliert? Ohne Tanksimulation gibt es nichts zu tanken,
  // und eine Kachel, die man antippen kann, ohne dass etwas passiert, ist schlimmer als
  // eine graue.
  function pitJobAvailable(which) {
    if (which === 'refuel') return fuelSimOn();
    if (which === 'tyres') return tyreSimOn();
    if (which === 'repair') return crashDetectionEnabled;
    return false;
  }

  // Die EINE Stelle, die den Boxenstopp-Plan aendert. Finger und Steuerkreuz gehen beide
  // hier durch; vorher hatte nur das Steuerkreuz Zugriff, konnte auch nur Tank und Reifen,
  // und die Reparatur war ueberhaupt nicht abwaehlbar.
  function pitReifenwechselLaeuft() {
    return pitState === 'servicing' && !!pitPlan && !!pitPlan.tyres && !!pitDone && !pitDone.tyres;
  }
  // (28.12.2026) IM STAND UMGEWAEHLT. Vorher aenderte sich nur der Plan: neu gewaehlte Reifen liefen ihre 4 s ab und wurden als gewechselt
  // gemeldet, montiert wurde aber nichts; wieder gewaehltes Tanken oder Reparieren blieb stumm.
  function pitUmgewaehlt(which, an) {
    if (which === 'tyres') {
      pitDone.tyres = false; pitTyreElapsed = 0;
      if (an) { fitTyresForWeather(); resetTyres(); }
      setPitLoop('wrench', !!an);
    } else if (which === 'refuel') {
      // Ein neues Ziel kann die Arbeit wieder oeffnen (nein -> voll) oder schliessen (voll -> halb, und es ist schon mehr drin).
      pitDone.refuel = !(tankZielNorm(an) > fuel + 0.05);
      setPitLoop('fuel', !pitDone.refuel);
    } else {
      pitDone.repair = !(an && damage > 0.05);
      setPitLoop('repair', !pitDone.repair);
    }
    pitSpielNeuPlanen();
    refreshPitThrottleLock();
  }
  function pitToggle(which, force) {
    if (pitState === 'off' || !pitPlan) return false;
    const imStand = pitState === 'servicing' && !!pitDone;
    // Fertig ist fertig, und eine abgesessene Strafe ist kein Service: ab da aendert Umwaehlen nichts mehr.
    if (imStand && (pitReady || pitNurStrafe || (pitSpiel && pitSpiel.erholBis))) {
      if (pitReady) showHudToast(t('Fertig, losfahren!')); else if (pitNurStrafe) showHudToast(t('STRAFSTOPP'));
      return true;
    }
    // Die neuen Reifen sind schon drauf, abwaehlen ginge nur noch in der Anzeige.
    if (which === 'tyres' && imStand && pitPlan.tyres && pitDone.tyres) {
      showHudToast(t('Reifen montiert') + ': ' + mischungName(tyres));
      return true;
    }
    // v1.1.42: ein laufender Reifenwechsel laesst sich auch nicht abwaehlen (siehe requestPitStop).
    if (which === 'tyres' && pitReifenwechselLaeuft()) {
      showHudToast(t('Reifenwechsel läuft'));
      return true;
    }
    if (!pitJobAvailable(which)) {
      showHudToast(t(which === 'refuel' ? 'Tanksimulation ist aus'
                   : which === 'tyres' ? 'Reifensimulation ist aus' : 'Schadensmodell ist aus'));
      return true;
    }
    const before = describePitPlan(pitPlan);
    const next = which === 'refuel'
      ? (force === undefined ? tankZielWeiter(pitPlan[which]) : tankZielNorm(force))
      : (force === undefined ? !pitPlan[which] : !!force);
    pitPlan[which] = next;
    if (imStand) pitUmgewaehlt(which, next);
    const after = describePitPlan(pitPlan);
    if (after !== before) showHudToast(`${t('Boxenstopp')}: ${pitPlanWorte(pitPlan)}`);
    updatePitUI();
    return true;
  }


  // Die drei Kacheln faerben. Gruen = wird gemacht, rot = abgewaehlt, grau = nicht
  // simuliert. Ausserhalb eines Boxenstopps traegt keine Kachel eine dieser Klassen: die
  // Faerbung soll nur etwas heissen, wenn gerade tatsaechlich gearbeitet wird.
  function updatePitTiles() {
    const active = pitState === 'servicing' && !!pitPlan;
    for (const el of document.querySelectorAll('.pit-tile')) {
      const which = el.dataset.pit;
      el.classList.remove('pit-on', 'pit-off', 'pit-na');
      if (!active) continue;
      if (!pitJobAvailable(which)) { el.classList.add('pit-na'); continue; }
      el.classList.add(pitPlan[which] ? 'pit-on' : 'pit-off');
    }
  }

  // ---- EIN DRUCK AN, EIN DRUCK AUS ---------------------------------------------------
  //
  // GEMELDET: "Und zum Deaktivieren nur 1x drücken statt 2x."
  //
  // Hier verlangte der Abbruch ein Doppeltippen binnen PIT_CANCEL_WINDOW_MS (700 ms), und
  // der erste Druck meldete nur "Nochmal druecken zum Abbrechen". Das war als Schutz gegen
  // versehentliches Abbrechen gedacht; der Preis ist, dass der haeufige Fall (ich will
  // wieder raus) zwei Handlungen kostet und der seltene (ich habe mich vertippt) keine.
  //
  // DIE SPERRE BLEIBT: pitRearmBlockedUntil verhindert, dass der Boxenmarker das Auto
  // sofort wieder hineinzieht, waehrend es noch auf dem Muster steht. Das ist ein anderer
  // Schutz als das Doppeltippen und hat mit der Bedienung nichts zu tun.
  //
  // ---- UND IM DOPPELAUSDRUCK-MODUS LOEST DER KNOPF NICHTS AUS -----------------------
  //
  // BESTELLT: "Wenn dieser Modus aktiviert ist, sollte Pitten per Knopfdruck deaktiviert
  // sein - nur Pitten durch Ueberfahren von 2 Ausdrucken innerhalb von X Sekunden sollte
  // den Pit-Modus aktivieren."
  //
  // ABBRECHEN bleibt trotzdem moeglich, und das ist Absicht: eine Ausloesung wegzunehmen
  // ist eine Regel, einen laufenden Vorgang nicht beenden zu koennen waere eine Falle.
  // Sichtbar gemacht wird es am Knopf: er ist im Doppelausdruck-Modus abgeblendet, solange
  // nichts laeuft (updateRaceActButtons).
  function requestPitStop() {
    // DERBY (v0.8.126): kein Boxenstopp - das Derby ist ein Ramm-Modus, der Stopp gaebe
    // nur eine Pause, in der man keine Gegner rammt.
    if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft) {
      showHudToast(t('Derby: kein Boxenstopp'));
      return;
    }
    const now = rennZeitJetzt();
    pitLastPress = now;

    if (pitState === 'off') {
      if (pitTriggerWirksam() === 'double') {
        showHudToast(t('NUR ÜBER DEN DOPPELTEN AUSDRUCK'));
        log('Boxenstopp per Knopf abgelehnt: die Ausloesung steht auf "doppelter '
            + 'Ausdruck". Zweimal ueber den Start-Ausdruck fahren, innerhalb von '
            + (PIT_DOUBLE_WINDOW_MS / 1000) + ' s.', 'info');
        return;
      }
      setPitState('limited');
      if (!boxBelegtMelden(1)) {
        const kmh1 = Math.round(limitPit * physEngine.config.topSpeedKmh * TACHO_SCALE);
        const pfx = (typeof zweiSpieler !== 'undefined' && zweiSpieler && typeof zusatzAktiv === 'function' && zusatzAktiv().length) ? 'P1: ' : '';
        showHudToast(pfx + t('PIT-LIMITER AN') + ' \u00b7 ' + kmh1 + ' km/h');
      }
      padRumble(0.18, 0.12, 90, 'box', 1);
      return;
    }
    // v1.1.42 BESTELLT: "Mach, dass ich den Boxenstopp nicht abbrechen kann, wenn Reifen gewechselt
    // werden." Solange die Raeder ab sind, ist der Knopf ohne Wirkung - erst danach bricht er wieder ab.
    if (pitReifenwechselLaeuft()) {
      showHudToast(t('Reifenwechsel läuft'));
      return;
    }
    // Abort. Whatever the crew had started is discarded: no fuel, no repair, and stopping
    // afterwards does nothing, because the state machine is back to off.
    const wasServicing = pitState === 'servicing';
    pitRearmBlockedUntil = now + PIT_REARM_BLOCK_MS;
    if (dashInBox && pitTriggerWirksam() === 'boxengasse') {
      dashBoxStoppErledigt = true;
      pitRearmBlockedUntil = Math.max(pitRearmBlockedUntil, now + PIT_BOX_REARM_MS);
    }
    // Das Fenster des doppelten Ausdrucks mit schliessen: sonst haelt pitLaneTick es fuer
    // offen und meldet gleich darauf "BOXENGASSE VORBEI" fuer einen Stopp, den es nicht
    // mehr gibt.
    pitDoubleArmedUntil = 0;
    pitDoubleFirstAt = 0;
    setPitState('off');
    showHudToast(t(wasServicing ? 'Boxenstopp abgebrochen' : 'Boxengasse abgebrochen'));
    log('Boxenstopp abgebrochen, kein Sprit, keine Reparatur.', 'info');
  }

  updateDamageFuelUI();

