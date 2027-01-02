  // =========================================================================
  // Autonome Gegner, und alles was an ihnen haengt
  // =========================================================================
  // Gamepad-Belegung, die Messung der Querablage, die Ruettelerkennung, die gelbe
  // Flagge, die Rennwuerze und die Ideallinie fuer die Autos.
  //
  // Die Linie ist DIESELBE, die der Editor zeichnet. Sie war einmal doppelt und die
  // beiden Fassungen korrelierten mit r = 0.26 - wer im Editor eine Linie sieht und
  // zuschaut, wie das Auto eine andere faehrt, kann keiner von beiden trauen.

  // ---- Gamepad support with configurable bindings ----
  // Standard Gamepad API mapping (Xbox-style): axes[0]=left-stick X, buttons[6]=LT,
  // buttons[7]=RT (both report analog .value 0..1 even though they're "buttons"),
  // buttons[1]=B (right face button), buttons[2]=X (left face button).
  // Face-button indices are the same on Xbox and DualSense in the standard mapping;
  // only the printed names differ: buttons[0]=A/Cross, [1]=B/Circle, [2]=X/Square,
  // [3]=Y/Triangle. D-pad is buttons[12..15] (up/down/left/right).
  // Bumped when the default layout changes: a saved set from the old layout would keep
  // Boxenstopp on Y and collide with the headlight button that now lives there.
  const GAMEPAD_BINDINGS_KEY = 'carrera-hybrid-gamepad-bindings-v2';
  const DEFAULT_BINDINGS = {
    pause: { type: 'none', index: -1, label: 'nicht belegt' },
    throttle: { type: 'button', index: 7, label: 'Rechter Trigger (R2 / RT)' },
    brake: { type: 'button', index: 6, label: 'Linker Trigger (L2 / LT)' },
    steering: { type: 'axis', index: 0, invert: false, label: 'Linker Stick (X-Achse)' },
    downshift: { type: 'button', index: 2, label: 'Quadrat (PS) / X (Xbox)' },
    upshift: { type: 'button', index: 1, label: 'Kreis (PS) / B (Xbox)' },
    // ---- DIE SCHIRMTASTEN SIND JETZT BELEGBAR ------------------------------------
    //
    // BESTELLT: "erlaube mir, die Tasten zum Durchschalten der Cockpitschirme neu zu
    // belegen oder gar nicht zu belegen."
    //
    // Bis v0.5.53 waren sie FESTVERDRAHTET: der Abfragezweig las das Steuerkreuz direkt
    // (dLeft/dRight) und blaetterte. Man konnte sie deshalb weder verschieben noch
    // loswerden - und wer im Cockpit haeufig quer am Kreuz haengt, blaettert dauernd.
    //
    // Vorgabe bleibt das Steuerkreuz, damit sich fuer niemanden etwas aendert, der zufrieden
    // ist. Sie stehen jetzt aber in derselben Liste wie Gas, Bremse und Lichthupe, also
    // gilt fuer sie auch das Loeschen - eine leere Belegung heisst "gar nicht belegt".
    schirmZurueck: { type: 'button', index: 14, label: 'Steuerkreuz links' },
    schirmVor: { type: 'button', index: 15, label: 'Steuerkreuz rechts' },
    headlights: { type: 'button', index: 3, label: 'Dreieck (PS) / Y (Xbox)' },
    lightflash: { type: 'button', index: 11, label: 'R3 (rechten Stick drücken)' },
    // Boxenstopp auf Start/Options, Streckenansicht auf die linke Schulter.
    //
    // Vorher war es umgekehrt, und das war eine Fehlbedienung mit Ansage: Options hat den
    // Tab gewechselt und damit das Cockpit verlassen, wo man gerade fuhr. Ein Knopf, der
    // mitten im Rennen den Bildschirm wegnimmt, gehoert nicht dorthin, wo die Hand ihn im
    // Vorbeigehen trifft - und ein Boxenstopp ist das, was man an dieser Stelle will.
    //
    // Die rechte Schulter bleibt das Rennen, die Trigger bleiben Gas und Bremse.
    pitstop: { type: 'button', index: 9, label: 'Options (PS) / Start (Xbox)' },
    // LB/RB machen seit Phase 13 (Controller-Umbau) die Reifen-/Tankvorwahl - dieselben
    // zwei Funktionen, die vorher am Steuerkreuz hoch/runter hingen. Das Kreuz ist damit
    // frei fuer die neue Menuenavigation (siehe D-Pad hoch/runter weiter unten).
    //
    // Leseart (Bahn/Ausdruck) und Getriebe (Automatik/von Hand), die vorher hier lagen,
    // haben KEINE Gamepad-Belegung mehr - ersatzlos, wie bestellt ("kein Ersatzknopf,
    // keine Einbindung in die neue Menue-Navigation noetig"). Beide bleiben reine
    // Tipp-/Klick-Schalter in den Optionen.
    //
    // Rennen starten zieht dafuer um, und seit v0.5.1 auf Select: Kreuz traegt die gelbe
    // Flagge, weil "X" in PlayStation-Namen genau diese Taste ist - die alte Beschriftung
    // "X / Quadrat" war mehrdeutig und hat die Flagge auf der falschen Taste gehalten.
    //
    // Die Streckenansicht ist ab Werk UNBELEGT. Sie lag auf L3, und der linke Stick soll
    // beim Lenken nichts ausloesen; ausserdem verlaesst sie das Cockpit. Das Touchpad bleibt
    // ebenfalls frei, weil das System es als Zeiger fuehrt.
    tyreSelect: { type: 'button', index: 4, label: 'L1 (PS) / LB (Xbox)' },
    fuelSelect: { type: 'button', index: 5, label: 'R1 (PS) / RB (Xbox)' },
    // X hat ZWEI Bedeutungen: kurz ist Runterschalten, eine Sekunde gehalten die gelbe
    // Flagge - genau wie die Taste X auf der Tastatur. Das Halten ist der Schutz: die gelbe
    // Flagge bremst jedes Auto auf 40 km/h, und ein Knopf, der das mit einem Antippen tut,
    // liegt zu nah an der Hand.
    // KREUZ und nicht Quadrat. Die alte Beschriftung "X / Quadrat" war mehrdeutig: auf
    // einer Xbox ist Knopf 2 das X, auf einer PlayStation das Quadrat - und "X" bedeutet auf
    // einer PlayStation den Knopf 0. Gemeint war der PlayStation-Name.
    //
    // Damit liegt die gelbe Flagge ALLEIN auf ihrer Taste. Vorher teilte sie sich Quadrat mit
    // dem Runterschalten, unterschieden nur durch die Haltedauer - eine Taste mit zwei
    // Bedeutungen ist mitten im Rennen die falsche Sorte Ueberraschung.
    yellowflag: { type: 'button', index: 0, label: 'Kreuz (PS) / A (Xbox), 1 s halten' },
    // RENNSTART HAT AB WERK KEINE TASTE, und das ist eine Entscheidung ueber Folgen:
    // ein Rennen zu starten oder abzubrechen ist der eingreifendste Knopf der ganzen App -
    // er wirft eine laufende Wertung weg. Ein Knopf mit dieser Folge gehoert nicht dorthin,
    // wo die Hand ihn im Vorbeigehen trifft. Ueber die Oberflaeche ist er zwei Klicks weit
    // weg, und frei zuweisbar bleibt er.
    racestart: { type: 'none', index: -1, label: 'nicht belegt' },
    // Auf Select. BESTELLT (v0.7): "Select Taste fuers Aendern des Bahn-Lesemodus statt
    // des Wetters." Bis dahin lag hier "Wetter umschalten" - siehe audio/CREDITS.md-Stil
    // Kommentar an der Handlerstelle (pollGamepad) fuer die Geschichte davor. Wetter
    // schalten bleibt nur noch per Tipp/Klick auf #race-wx-box erreichbar, ohne
    // Gamepad-Taste (ersatzlos, keine neue Zuweisungsmoeglichkeit).
    trackReadMode: { type: 'button', index: 8, label: 'Select / Share (PS) / Back (Xbox)' },
    // UNBELEGT ab Werk, ausdruecklich: der linke Stick soll nichts ausloesen, wenn man ihn
    // beim Lenken drueckt. Und die Streckenansicht verlaesst das Cockpit - genau der
    // Grund, aus dem L1 sie nicht mehr traegt.
    trackview: { type: 'none', index: -1, label: 'nicht belegt' },
    // L3 (linken Stick eindruecken) sagt seit v1.3.119 den Stand an (L3-Statusansage).
    // Vorher schaltete L3 das Vollbild um (race-fs/track-fs); das ist seitdem UNBELEGT
    // und bleibt ueber die Belegung frei zuweisbar. Der Stand (Bestzeit, Restzeit/-runden,
    // Tank, Schaden, Reifen) wird in den Optionen gewaehlt.
    status: { type: 'button', index: 10, label: 'L3 (linken Stick drücken)' },
    fullscreenToggle: { type: 'none', index: -1, label: 'nicht belegt' },
    // Nicht belegt. Das Touchpad wird vom System als Zeiger erkannt, also loest ein Tippen
    // gleichzeitig einen Klick irgendwo in der Seite aus - eine Belegung darauf kaempft mit
    // dem Cursor. Frei zuweisbar bleibt es, nur eben nicht ab Werk.
    resetcar: { type: 'none', index: -1, label: 'nicht belegt' },
    // Eigene Taste fuer die Kamera der virtuellen Fahrt (aus PR 4 von gnen54): R3 ist dort jetzt die
    // Lichthupe wie am echten Auto. Ab Werk unbelegt.
    vfkamera: { type: 'none', index: -1, label: 'nicht belegt' },
  };
  const BIND_ACTION_LABELS = {
    pause: 'Pause / Fortsetzen',
    throttle: 'Gas', brake: 'Bremse', steering: 'Lenkung',
    downshift: 'Runterschalten', upshift: 'Hochschalten',
    headlights: 'Licht an/aus', lightflash: 'Lichthupe', pitstop: 'Menü (Cockpit ↔ Fahren)',
    schirmZurueck: 'Cockpit-Schirm zurück', schirmVor: 'Cockpit-Schirm vor',
    racestart: 'Rennen starten / abbrechen',
    tyreSelect: 'Reifenwahl weiter',
    fuelSelect: 'Tankmenge weiter',
    yellowflag: 'Boxenstopp (tippen), gelbe Flagge (1 s halten)',
    trackReadMode: 'Bahn-Lesemodus umschalten',
    trackview: 'Streckenansicht',
    fullscreenToggle: 'Vollbild umschalten',
    resetcar: 'Auto zurücksetzen',
    vfkamera: 'Kamera wechseln (virtuell)',
    status: 'L3-Statusansage',
  };

  // Boxenstopp und Streckenansicht haben die Knoepfe getauscht. Gespeichertes liegt UEBER
  // der Vorgabe, eine neue Vorgabe kommt also bei niemandem an, der schon gefahren ist.
  //
  // Getauscht wird deshalb beim Laden, aber NUR wenn beide noch genau auf den alten
  // Vorgaben stehen (Boxenstopp auf 4, Streckenansicht auf 9). Dann hat sie niemand
  // angefasst und das Tauschen ist gefahrlos. Wer selbst zugewiesen hat, behaelt seine
  // Zuweisung - den Speicherschluessel zu erhoehen waere billiger gewesen und haette jede
  // eigene Zuweisung weggeworfen.
  // v0.9.37, GEMELDET: "Kann es sein, dass die Tastenbelegung nicht gespeichert wird?"
  // Gespeichert wurde sie - aber diese Aufraeumregel lief bei JEDEM Laden und setzte einzelne
  // Tasten zurueck, sobald sie auf einer ALTEN Vorgabe lagen: Rennstart auf Kreuz (0) oder
  // Select (8), gelbe Flagge auf Quadrat (2), Streckenansicht auf 10. Wer sich genau so eine
  // Taste gelegt hatte, fand nach dem Neustart wieder die Werksbelegung vor.
  // Jetzt: eine Versionsmarke (__v) in jeder gespeicherten Belegung. Die beiden PAAR-Regeln
  // (alte Werksbelegungen aus der Zeit vor v0.5) greifen nur bei einer Belegung ohne Marke,
  // also hoechstens einmal; die Einzeltasten-Regeln entfallen ganz - sie trafen seit
  // Wochen nur noch eigene Wahl.
  const BINDINGS_V = 2;
  function migrateBindings(b) {
    if (b && b.__v >= BINDINGS_V) return b;
    const ist = (x, i) => x && x.type === 'button' && x.index === i;
    if (ist(b.pitstop, 4) && ist(b.trackview, 9)) {
      b.pitstop = { ...DEFAULT_BINDINGS.pitstop };
      b.trackview = { ...DEFAULT_BINDINGS.trackview };
      b.__migrated = true;
    }
    if (ist(b.racestart, 5) && ist(b.trackview, 4)) {
      b.racestart = { ...DEFAULT_BINDINGS.racestart };
      b.trackview = { ...DEFAULT_BINDINGS.trackview };
      b.__migrated2 = true;
    }
    b.__v = BINDINGS_V;
    return b;
  }

  // Der Fingerabdruck eines Eingangs: Art und Nummer. Die Achsenrichtung gehoert NICHT dazu -
  // zwei Aktionen auf derselben Achse mit verschiedenem Vorzeichen sind trotzdem dieselbe
  // Achse und stoeren sich.
  function bindingKey(x) {
    // type 'none' ist KEIN Eingang. Ohne diese Zeile kollidieren zwei unbelegte Aktionen
    // miteinander, und die zweite wuerde "aufgeloest" - eine Kollision, die es nicht gibt.
    if (!x || x.type === undefined || x.type === 'none') return null;
    return x.type + ':' + x.index + (x.unten ? ':u' : '');
  }

  // KOLLISIONEN AUFLOESEN, allgemein statt Fall fuer Fall.
  //
  // Der Anlass: LB schaltete die Leseart UND die Streckenansicht, und letztere verlaesst das
  // Cockpit und damit das Vollbild. Die Ursache war eine Migration, die nur greift, wenn
  // ZWEI Belegungen zugleich noch auf ihren alten Vorgaben liegen - wer in v0.4 gefahren ist,
  // hatte trackview gespeichert und racestart nicht, also lief sie nicht.
  //
  // Eine dritte Bedingung waere die Gelegenheit fuer den naechsten Fall. Hier gewinnt
  // stattdessen, wer auf seiner EIGENEN Vorgabe liegt; alle anderen auf demselben Eingang
  // gehen auf ihre Vorgabe zurueck. Damit ist es unerheblich, welcher Pfad die Kollision
  // erzeugt hat.
  //
  // Gemeldet wird sie, nicht still behoben: ein Knopf, der heimlich seine Bedeutung
  // wechselt, ist der naechste Fehlerbericht.
  // `defaults` als Parameter (Vorgabe: DEFAULT_BINDINGS) und nicht fest verdrahtet, seit
  // es eine zweite Belegung gibt (bindings2 fuer Spieler 2, siehe dort): beide teilen sich
  // dieselbe Werksbelegung, aber der Aufloeser muss gegen die Vorgaben DER Belegung pruefen,
  // die er gerade aufraeumt, nicht immer gegen die von Spieler 1.
  function resolveBindingCollisions(b, defaults) {
    const VORGABE = defaults || DEFAULT_BINDINGS;
    const namen = Object.keys(VORGABE);
    // Eingang -> Liste der Aktionen, die dort liegen.
    const belegt = new Map();
    const dazu = (k, n) => {
      if (!belegt.has(k)) belegt.set(k, []);
      belegt.get(k).push(n);
    };
    const bericht = [];

    // ERSTER DURCHGANG: wer auf seiner EIGENEN Vorgabe liegt, bekommt den Platz - und zwar
    // ohne Kollisionspruefung untereinander.
    //
    // Das ist der Punkt, an dem mein erster Anlauf falsch war: X traegt ab Werk ABSICHTLICH
    // zwei Aktionen, Runterschalten beim Tippen und die gelbe Flagge beim Halten. Ein
    // Aufloeser, der stur Kollisionen bricht, hat mir dort das Runterschalten freigegeben -
    // eine Verschlechterung, die als Aufraeumen aussah. Was in den Vorgaben zusammenliegt,
    // ist eine Entscheidung und kein Versehen.
    for (const n of namen) {
      const k = bindingKey(b[n]);
      if (k && k === bindingKey(VORGABE[n])) dazu(k, n);
    }

    // ZWEITER DURCHGANG: alle anderen. Wer auf einen schon belegten Eingang zeigt, geht auf
    // seine eigene Vorgabe zurueck; ist die auch besetzt, wird er freigegeben statt still auf
    // einem doppelten Knopf zu liegen.
    for (const n of namen) {
      const k = bindingKey(b[n]);
      if (!k) continue;
      const dort = belegt.get(k) || [];
      if (dort.includes(n)) continue;          // im ersten Durchgang platziert
      if (!dort.length) { dazu(k, n); continue; }
      const vorher = (b[n] && b[n].label) || k;
      const mit = dort.map(x => BIND_ACTION_LABELS[x] || x).join(' und ');
      const vk = bindingKey(VORGABE[n]);
      if (vk && !(belegt.get(vk) || []).length) {
        b[n] = { ...DEFAULT_BINDINGS[n] };
        dazu(vk, n);
        bericht.push((BIND_ACTION_LABELS[n] || n) + ': lag auf ' + vorher + ' zusammen mit '
                     + mit + ', zurueck auf ' + b[n].label);
      } else {
        // Unbelegt heisst type 'none' und nicht null - dieselbe Form wie resetcar ab Werk,
        // damit die Tabelle in den Optionen sie darstellen kann.
        b[n] = { type: 'none', index: -1, label: 'nicht belegt' };
        bericht.push((BIND_ACTION_LABELS[n] || n) + ': lag auf ' + vorher + ' zusammen mit '
                     + mit + ', jetzt unbelegt - bitte neu zuweisen');
      }
    }
    if (bericht.length) b.__kollisionen = bericht;
    return b;
  }

  function loadBindings() {
    try {
      const saved = JSON.parse(localStorage.getItem(GAMEPAD_BINDINGS_KEY) || 'null');
      if (!saved) return { ...DEFAULT_BINDINGS };
      return resolveBindingCollisions(migrateBindings({ ...DEFAULT_BINDINGS, ...saved }));
    } catch { return { ...DEFAULT_BINDINGS }; }
  }
  // BELEGUNG JE CONTROLLER (v0.9.6). GEMELDET (Familie): "Scheinbar wird die Controller-Belegung
  // nirgends gespeichert." Gespeichert war sie - aber je SPIELER. Wer zwischen einem No-Name-Pad
  // (eigene Knopfnummern) und einem Standard-Pad wechselt, bekam deshalb die Belegung des
  // anderen. Jetzt zusaetzlich je Controller-Kennung (pad.id); verbindet sich ein bekanntes Pad
  // als Spieler 1 oder 2, kommt seine Belegung mit (padBelegungAbgleichen in pollGamepad).
  const PAD_BELEGUNG_PRAEFIX = 'carrera-hybrid-gamepad-pad:';
  // v2.1.60: Alle 4 Spielerplaetze erfasst; Spieler 2..4 nutzen eigenen Namensraum ('p2:', 'p3:', 'p4:'),
  // damit baugleiche Controller (identische pad.id) sich niemals gegenseitig ihre Belegung ueberschreiben!
  const padBelegungFuer = { 1: null, 2: null, 3: null, 4: null };
  function padBelegungKey(spielerNr, id) {
    return spielerNr <= 1 ? (PAD_BELEGUNG_PRAEFIX + id) : (PAD_BELEGUNG_PRAEFIX + 'p' + spielerNr + ':' + id);
  }
  function padBelegungSpeichern(spielerNr, b) {
    const id = padBelegungFuer[spielerNr];
    if (!id) return;
    try {
      const k = padBelegungKey(spielerNr, id);
      localStorage.setItem(k, JSON.stringify(b));
      localStorage.setItem(k + ':ts', String(Date.now()));
    } catch (e) { /* voll */ }
  }
  function slotBelegungKey(nr) {
    return nr <= 1 ? GAMEPAD_BINDINGS_KEY : (nr === 2 ? GAMEPAD_BINDINGS_KEY2 : (GAMEPAD_BINDINGS_PRAEFIX + nr));
  }
  // v1.9.31: fuer Proben und den Selbsttest. tryCaptureBinding() speichert sofort, auch in die Kopie des Controllers. Wer nur
  // probiert, merkt sich hier den Speicher und loest die Zuordnung zum Controller; der Rueckgabewert stellt beides zurueck.
  // Ohne das blieb nach der Probe "Bremse auf Dreieck, Licht auf L2" gespeichert und kam beim naechsten Pad-Wechsel zurueck.
  function padBelegungSpeicherMerken() {
    const keys = [GAMEPAD_BINDINGS_KEY, GAMEPAD_BINDINGS_KEY2, GAMEPAD_BINDINGS_PRAEFIX + 3, GAMEPAD_BINDINGS_PRAEFIX + 4,
      GAMEPAD_BINDINGS_KEY + ':ts', GAMEPAD_BINDINGS_KEY2 + ':ts', GAMEPAD_BINDINGS_PRAEFIX + '3:ts', GAMEPAD_BINDINGS_PRAEFIX + '4:ts'];
    const roh = keys.map((k) => localStorage.getItem(k)), fuer = { ...padBelegungFuer };
    Object.keys(padBelegungFuer).forEach((nr) => { padBelegungFuer[nr] = null; });
    return () => {
      keys.forEach((k, i) => { if (roh[i] === null) localStorage.removeItem(k); else localStorage.setItem(k, roh[i]); });
      Object.assign(padBelegungFuer, fuer);
    };
  }
  function saveBindings() {
    localStorage.setItem(GAMEPAD_BINDINGS_KEY, JSON.stringify(bindings));
    try { localStorage.setItem(GAMEPAD_BINDINGS_KEY + ':ts', String(Date.now())); } catch (e) { /* voll */ }
    padBelegungSpeichern(1, bindings);
  }

  let bindings = loadBindings();
  if (bindings.__kollisionen) {
    for (const zeile of bindings.__kollisionen) log('Controller: ' + zeile, 'notify');
    delete bindings.__kollisionen;
    saveBindings();
  }

  // ---- DIESELBE BELEGUNG, EIN ZWEITES MAL - FUER SPIELER 2 -------------------------
  //
  // BESTELLT: "baue ein, dass sich Tasten von 2 Spielern unabhaengig zuweisen lassen."
  // Bis hierher lasen pollGamepad() und pollPad2() dasselbe `bindings`-Objekt; Spieler 2
  // konnte seine Tasten also nur MITAENDERN, nie eigene setzen.
  //
  // KEINE MIGRATION noetig: migrateBindings() raeumt Layouts auf, die es nur fuer Spieler 1
  // je gab (die alten Vorgaben vor v0.5/v0.5.1/v0.4.50) - eine frische zweite Belegung hat
  // diese Geschichte nicht. Kollisionen INNERHALB von Spieler 2s eigener Belegung sind
  // trotzdem moeglich (zwei Aktionen von Hand auf denselben Knopf gelegt), deshalb laeuft
  // resolveBindingCollisions() genauso mit, nur gegen DEFAULT_BINDINGS2 statt DEFAULT_BINDINGS
  // - und DEFAULT_BINDINGS2 ist bewusst dieselbe Werksbelegung wie Spieler 1s, weil beide auf
  // ihrem EIGENEN Pad sitzen und ein gleiches Layout auf zwei Controllern keine Kollision ist.
  const GAMEPAD_BINDINGS_KEY2 = 'carrera-hybrid-gamepad-bindings-v2-p2';
  const DEFAULT_BINDINGS2 = DEFAULT_BINDINGS;
  function loadBindings2() {
    try {
      const saved = JSON.parse(localStorage.getItem(GAMEPAD_BINDINGS_KEY2) || 'null');
      if (!saved) return { ...DEFAULT_BINDINGS2 };
      // v0.9.15: dieselbe Aufraeumung alter Layouts wie bei Spieler 1.
      return resolveBindingCollisions(migrateBindings({ ...DEFAULT_BINDINGS2, ...saved }), DEFAULT_BINDINGS2);
    } catch { return { ...DEFAULT_BINDINGS2 }; }
  }
  function saveBindings2() {
    localStorage.setItem(GAMEPAD_BINDINGS_KEY2, JSON.stringify(bindings2));
    try { localStorage.setItem(GAMEPAD_BINDINGS_KEY2 + ':ts', String(Date.now())); } catch (e) { /* voll */ }
    padBelegungSpeichern(2, bindings2);
  }
  // Spieler 3 und weitere (v0.9.17): eigener Schluessel je Spieler, sonst wie Spieler 2.
  const GAMEPAD_BINDINGS_PRAEFIX = 'carrera-hybrid-gamepad-bindings-v2-p';
  function loadBindingsZusatz(nr) {
    if (nr === 2) return loadBindings2();
    try {
      const saved = JSON.parse(localStorage.getItem(GAMEPAD_BINDINGS_PRAEFIX + nr) || 'null');
      if (!saved) return { ...DEFAULT_BINDINGS2 };
      const b = resolveBindingCollisions(migrateBindings({ ...DEFAULT_BINDINGS2, ...saved }), DEFAULT_BINDINGS2);
      delete b.__kollisionen;
      return b;
    } catch { return { ...DEFAULT_BINDINGS2 }; }
  }
  function bindingsVon(nr) { return nr >= 2 ? zusatzPlatz(nr).bindings : bindings; }
  function saveBindingsVon(nr) {
    if (nr === 2) return saveBindings2();
    if (nr < 2) return saveBindings();
    const b = zusatzPlatz(nr).bindings;
    try {
      localStorage.setItem(GAMEPAD_BINDINGS_PRAEFIX + nr, JSON.stringify(b));
      localStorage.setItem(GAMEPAD_BINDINGS_PRAEFIX + nr + ':ts', String(Date.now()));
    } catch (e) { /* voll */ }
    padBelegungSpeichern(nr, b);
  }
  // Wechselt das Pad eines Spielers, seine gemerkte Belegung laden (falls sie nicht aelter ist als die manuelle Slot-Bearbeitung).
  function padBelegungAbgleichen(spieler) {
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const pad = spieler['p' + nr] || null;
      const id = pad && pad.id ? String(pad.id).slice(0, 120) : null;
      // v0.9.37: faellt ein Bluetooth-Pad kurz aus (id null), bleibt der zuletzt bekannte
      // Controller stehen. Vorher wurde er vergessen; eine Aenderung in diesem Moment landete
      // nicht in SEINER Kopie, und beim Wiederverbinden kam die alte Belegung zurueck.
      if (!id || id === padBelegungFuer[nr]) continue;
      padBelegungFuer[nr] = id;
      let roh = null, padTs = 0, slotTs = 0;
      const pk = padBelegungKey(nr, id);
      try {
        roh = localStorage.getItem(pk);
        padTs = Number(localStorage.getItem(pk + ':ts') || 0) || 0;
        slotTs = Number(localStorage.getItem(slotBelegungKey(nr) + ':ts') || 0) || 0;
      } catch (e) { /* privat */ }
      if (!roh) continue;
      // v2.1.69: Wurde der Slot im Menue manuell neuer bearbeitet als die alte Pad-Kopie,
      // gewinnt der aktuelle Slot-Stand statt still ueberschrieben zu werden.
      if (slotTs > 0 && padTs > 0 && slotTs > padTs) {
        padBelegungSpeichern(nr, bindingsVon(nr));
        continue;
      }
      try {
        const saved = JSON.parse(roh);
        if (nr === 1) { bindings = resolveBindingCollisions(migrateBindings({ ...DEFAULT_BINDINGS, ...saved })); delete bindings.__kollisionen; }
        else { const b = resolveBindingCollisions({ ...DEFAULT_BINDINGS2, ...saved }, DEFAULT_BINDINGS2); delete b.__kollisionen; zusatzPlatz(nr).bindings = b; }
        log('Controller: gemerkte Belegung fuer "' + id + '" geladen (Spieler ' + nr + ').', 'info');
      } catch (e) { /* unlesbar: bleibt die bisherige */ }
    }
  }
  let bindings2 = loadBindings2();
  if (bindings2.__kollisionen) {
    for (const zeile of bindings2.__kollisionen) log('Controller (Spieler 2): ' + zeile, 'notify');
    delete bindings2.__kollisionen;
    saveBindings2();
  }

  // Welche Belegung die Tabelle/Grafik/Erfassung gerade bearbeitet. 1 ist die Vorgabe, weil
  // die Kachel ohne Zwei-Spieler-Modus gar keine Wahl anzeigt (siehe bindPlayerRowZeichnen).
  let bindEditSpieler = 1;
  // ---- ABGLEICH-SITZUNG (v1.1.45) ---------------------------------------------------------
  // GEMELDET: "Waehrend des Abgleichs eines Controllers wird bei manchen Tasten-Eingaben das Abgleich-Menue
  // verlassen. Mach es so, dass erst nachdem ein Uebernehmen-Button bestaetigt wurde, auf die dahinterliegenden
  // Funktionen reagiert wird." Ursache: nach einer Erfassung galt die noch gehaltene Taste im naechsten Takt als
  // neuer Druck ihrer (neuen oder alten) Aktion - Kreis = Zurueck, L1/R1 = Reiter, Options = Cockpit ...
  // Jetzt: der erste Klick auf "Neu zuweisen", "x" oder "Standard" beginnt eine Sitzung. Alle Aenderungen gehen in
  // einen ENTWURF; solange sie laeuft, loesen die Pads nichts anderes aus (bindPadSitzung). Gespeichert wird erst
  // mit "Uebernehmen" (Knopf, oder Options 1 s halten), "Abbrechen" verwirft. Danach bleiben die Pads gesperrt, bis
  // alle Tasten losgelassen sind - sonst feuerte die gehaltene Options-Taste gleich wieder.
  let bindSitzung = null;          // { spieler, entwurf, optionsSeit }
  let bindSperreBisLos = false;
  const BIND_OPTIONS_HALTEN_MS = 1000;
  function activeBindings() {
    return bindSitzung && bindSitzung.spieler === bindEditSpieler ? bindSitzung.entwurf : bindingsVon(bindEditSpieler);
  }
  function activeSaveBindings() {
    if (bindSitzung) return;     // der Entwurf wird erst mit "Uebernehmen" gespeichert
    return saveBindingsVon(bindEditSpieler);
  }
  function bindSitzungStarten() {
    if (bindSitzung) return;
    bindSitzung = { spieler: bindEditSpieler, entwurf: JSON.parse(JSON.stringify(bindingsVon(bindEditSpieler))), optionsSeit: Object.create(null) };
  }
  function bindSitzungEnde(uebernehmen) {
    const s = bindSitzung;
    if (!s) return;
    if (uebernehmen) {
      const live = bindingsVon(s.spieler);
      for (const k of Object.keys(live)) if (!(k in s.entwurf)) delete live[k];
      Object.assign(live, s.entwurf);
      saveBindingsVon(s.spieler);
      log('Tastenbelegung (Spieler ' + s.spieler + ') uebernommen.', 'info');
      if (typeof showHudToast === 'function') showHudToast(t('Belegung übernommen'));
    } else {
      log('Tastenbelegung (Spieler ' + s.spieler + '): Aenderungen verworfen.', 'info');
    }
    bindSitzung = null;
    listeningFor = null;
    bindRuhe = null;
    bindSperreBisLos = true;
    renderBindTable();
  }
  // Alle Knoepfe losgelassen? (Achsen zaehlen nicht: eine RC-Fernbedienung ruht bei -1.)
  // Android (aus PR 4 von gnen54, EasySMX X05 am Tablet als "Xbox Wireless Controller"): die Trigger
  // (Knoepfe 6/7) melden in Ruhe pressed = true mit value 0 bzw. ruhen bei 0,5. "Alle Tasten los" wurde nie
  // wahr: die Abgleich-Sperre blieb an (kein Gas, keine Lenkung). Bei analogen Knoepfen zaehlt deshalb der
  // (auf die gelernte Ruhe bezogene) Wert, nicht pressed - wie in readBindingValue().
  function padAllesLos(pad) {
    return !pad || Array.prototype.every.call(pad.buttons || [], (b, i) =>
      (padKnopfAnalog(pad, i) ? padKnopfWert(pad, i) <= 0.3 && !padTriggerVorn(pad, i) : (!b.pressed && (b.value || 0) <= 0.3)));
  }
  // Trigger nach vorn gedrueckt (unter der gelernten Ruhe um 0,5)? Auch das ist "nicht los".
  function padTriggerVorn(pad, i) {
    const z = padTriggerRuhe[padKnopfSchluessel(pad, i)];
    return !!(z && z.r >= 0.3 && (+pad.buttons[i].value || 0) < z.r - 0.3);
  }
  // Der Takt eines Pads waehrend einer Sitzung: nur erfassen und auf "Options halten" achten. true = der Takt
  // gehoert der Sitzung (oder der Sperre danach), sonst nichts tun.
  function bindPadSitzung(pad, nr, spielerObj) {
    if (!bindSitzung) return bindSperreBisLos;
    const zielOhnePad = spielerObj ? !spielerObj['p' + bindSitzung.spieler] : (padsSortiert().length === 1);
    if (listeningFor && (bindSitzung.spieler === nr || (nr === 1 && zielOhnePad))) {
      tryCaptureBinding(pad);
      return true;
    }
    if (nr === 1 || bindSitzung.spieler === nr) {
      const opt = pad.buttons && pad.buttons[9] && (pad.buttons[9].pressed || (pad.buttons[9].value || 0) > 0.5);
      const jetzt = performance.now();
      if (!bindSitzung.optionsSeit || typeof bindSitzung.optionsSeit !== 'object') bindSitzung.optionsSeit = Object.create(null);
      if (opt) {
        if (!bindSitzung.optionsSeit[nr]) bindSitzung.optionsSeit[nr] = jetzt;
        else if (jetzt - bindSitzung.optionsSeit[nr] >= BIND_OPTIONS_HALTEN_MS) bindSitzungEnde(true);
      } else if (bindSitzung) bindSitzung.optionsSeit[nr] = 0;
    }
    return true;
  }
  if (bindings.__migrated) {
    delete bindings.__migrated;
    saveBindings();
    log('Controller: Boxenstopp liegt jetzt auf Start/Options, Streckenansicht auf LB/L1. '
        + 'Options hat vorher den Tab gewechselt und damit das Cockpit verlassen.', 'info');
  }
  if (bindings.__migrated2) {
    delete bindings.__migrated2;
    saveBindings();
    log('Controller: LB schaltet jetzt die Leseart (Bahn/Ausdruck), RB das Getriebe '
        + '(Automatik/von Hand). Rennen starten liegt auf A/Kreuz, Streckenansicht auf L3. '
        + 'X eine Sekunde halten gibt die gelbe Flagge.', 'info');
  }
  let listeningFor = null; // action key currently waiting for a new input, or null
  let padConnected = false;
  let prevDownshift = false, prevUpshift = false, prevHeadlights = false;
  // Die drei neuen Aktionen. padFlagFired merkt sich, dass die Sekunde in DIESEM Druck schon
  // voll war - ohne das wuerde die Flagge im Takt danach gleich wieder umgeschaltet.
  let prevTyreSelect = false, prevFuelSelect = false, prevYellowFlag = false;
  let prevFsToggle = false;
  let padFlagFired = false;

  function bindingDescription(b) {
    // LEER IST EIN GUELTIGER ZUSTAND, seit die Belegungen loeschbar sind ("oder gar nicht
    // zu belegen"). readBindingValue() gibt fuer eine leere Belegung schon immer 0 zurueck -
    // nur die Beschreibung fehlte, und ein b.label auf null wirft.
    if (!b) return t('nicht belegt');
    if (b.label) return b.label;
    return b.type === 'axis' ? `Achse ${b.index}${b.invert ? ' (invertiert)' : ''}` : `Knopf ${b.index}`;
  }

  // ---- Die Controller-Grafik unter dem Cockpit --------------------------------------
  //
  // DIE ZUORDNUNG LAEUFT UMGEKEHRT zur Bindungstabelle. Die Tabelle sagt "Aktion -> Taste"
  // und kann nachschlagen; die Grafik braucht "Taste -> Aktion" und muss deshalb SUCHEN.
  // Das ist kein Umstand, sondern der Grund, warum es ueberhaupt eine eigene Funktion gibt:
  // eine Taste kann ZWEI Aktionen tragen, und eine Nachschlagetabelle koennte das nicht
  // zeigen.
  //
  // Die Indizes sind die des Standard-Gamepad-Bilds, also dieselben, aus denen die
  // Bindungen bestehen - hier wird nichts umgerechnet, nur benannt. Vertippt man sich, zeigt
  // die Zeile "nicht belegt", und der Selbsttest meldet es.
  const PAD_CONTROLS = [
    { id: 'cross', typ: 'button', index: 0 },   // Kreuz / A
    { id: 'circ', typ: 'button', index: 1 },    // Kreis / B
    { id: 'sq', typ: 'button', index: 2 },      // Quadrat / X
    { id: 'tri', typ: 'button', index: 3 },     // Dreieck / Y
    { id: 'l1', typ: 'button', index: 4 },
    { id: 'r1', typ: 'button', index: 5 },
    { id: 'l2', typ: 'button', index: 6 },
    { id: 'r2', typ: 'button', index: 7 },
    { id: 'select', typ: 'button', index: 8 },  // Select / Share / Back
    { id: 'options', typ: 'button', index: 9 },
    { id: 'l3', typ: 'button', index: 10 },
    { id: 'r3', typ: 'button', index: 11 },
    { id: 'dup', typ: 'button', index: 12 },
    { id: 'ddown', typ: 'button', index: 13 },
    { id: 'dleft', typ: 'button', index: 14 },
    { id: 'dright', typ: 'button', index: 15 },
    { id: 'ps', typ: 'button', index: 16 },
    { id: 'touchpad', typ: 'button', index: 17 },
    // Die Stickachsen. Nur die X-Achsen: die Lenkung liegt auf einer davon, und eine Zeile
    // je Achse waere vier Zeilen fuer zwei Bedienelemente.
    { id: 'lstick', typ: 'axis', index: 0 },
    { id: 'rstick', typ: 'axis', index: 2 },
  ];

  // FESTVERDRAHTETE BELEGUNGEN, die NICHT durch die Bindungstabelle laufen.
  //
  // Sie waeren in der Grafik als "nicht belegt" erschienen, und das ist schlicht falsch: das
  // Steuerkreuz verstellt Bremsbalance und Lenkansprechen im Fahren. Eine Grafik, die eine
  // belegte Taste als frei zeigt, ist schlechter als keine - man probiert dann im Rennen
  // aus, was sie tut.
  //
  // Frei zuweisbar sind sie nicht, deshalb stehen sie hier und nicht in DEFAULT_BINDINGS.
  // Und sie sind nicht ausschliesslich: im Streckeneditor und bei scharfem Boxenstopp
  // greifen erst diese zwei ab (siehe pollGamepad), danach gilt wieder das hier.
  // DIE TABELLE, AUS DER DAS SCHAUBILD LIEST. Sie muss mit der Kette in pollGamepad
  // uebereinstimmen. Der bestehende Selbsttest prueft nur, dass das Steuerkreuz nicht
  // als FREI erscheint - eine falsche Beschriftung bliebe also gruen, und genau das
  // waere beim Umbelegen in v0.5.18 beinahe passiert. Deshalb steht die
  // Uebereinstimmung ab jetzt zusaetzlich als eigene Pruefung.
  const PAD_FIXED = {
    dup: 'Lenkansprechen größer',
    ddown: 'Lenkansprechen kleiner',
    dleft: 'Schirm zurück',
    dright: 'Schirm vor',
  };

  function padDiagramRender() {
    if (!document.getElementById('pad-a-cross')) return;   // Karte nicht im Dokument
    for (const c of PAD_CONTROLS) {
      const el = document.getElementById('pad-a-' + c.id);
      if (!el) continue;
      // Alle Aktionen, die auf diesem Bedienelement liegen. Mehrzahl mit Absicht: eine
      // Doppelbelegung ist erlaubt und soll sichtbar sein, nicht verschwiegen.
      const ab = activeBindings();
      const treffer = Object.keys(BIND_ACTION_LABELS).filter((a) => {
        const b = ab[a];
        return b && b.type === c.typ && b.index === c.index;
      });
      // Durch t(), weil der Text hier ENTSTEHT und nicht im Markup steht - der
      // Textknoten-Uebersetzer findet nur, was in der Vorlage liegt.
      // Reihenfolge: zugewiesen schlaegt festverdrahtet schlaegt frei. Wer eine Aktion auf
      // das Steuerkreuz legt, soll SIE sehen und nicht die Werksfunktion darunter.
      const fest = PAD_FIXED[c.id];
      el.textContent = treffer.length
        ? treffer.map((a) => t(BIND_ACTION_LABELS[a])).join(' + ')
        : (fest ? t(fest) : t('nicht belegt'));
      el.classList.toggle('pad-frei', !treffer.length && !fest);
      el.classList.toggle('pad-fest', !treffer.length && !!fest);
    }
  }

  // Beim Sprachwechsel neu zeichnen. Ohne diese Anmeldung bliebe die Grafik in der Sprache
  // stehen, in der sie zuletzt gezeichnet wurde - genau der Fall, fuer den die Anmeldung
  // gebaut wurde.
  if (typeof i18nOnLangChange === 'function') i18nOnLangChange(padDiagramRender);

  // ---- CONTROLLER-GRAFIK VERGROESSERN (Lightbox) -------------------------------------
  //
  // BESTELLT: "Erlaube mir, per Klick (oder auswaehlen mit X) auf das Controllerbild in der
  // Garage, das Bild zu vergroessern (Vollbild auf Handy und PC)." Dieselbe Lightbox wie die
  // grossen Diagramme (94-engine-workshop.js): der Knoten wird GEKLONT, nicht neu gezeichnet -
  // was gross zu sehen ist, ist damit garantiert dasselbe wie klein.
  function padZoomOpen() {
    const svg = document.querySelector('.pad-wrap .pad-svg');
    if (!svg) return;
    $('lb-title').textContent = t('Controller-Belegung');
    $('lb-note').textContent = t('Antippen oder Klick schließt die Ansicht.');
    const body = $('lb-body');
    body.innerHTML = '';
    const gross = svg.cloneNode(true);
    gross.removeAttribute('style');
    gross.setAttribute('width', '100%');
    body.appendChild(gross);
    $('lb-wrap').classList.add('on');
  }
  const padZoomEl = $('pad-zoom');
  if (padZoomEl) {
    padZoomEl.addEventListener('click', padZoomOpen);
    padZoomEl.addEventListener('keydown', (e) => {
      // Enter, Leertaste oder X - die beiden ersten sind die uebliche Tastatur-Belegung fuer
      // ein role="button", X ist die vom Nutzer gewuenschte Abkuerzung.
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        padZoomOpen();
      }
    });
  }

  // ---- DER SPIELER-UMSCHALTER UEBER DER TABELLE (v2.1.60) ---------------------------
  // Immer sichtbar fuer alle 4 Spieler, damit jeder Spieler jederzeit seine eigene
  // Tastenbelegung konfigurieren kann (inkl. Live-Hinweis auf den zugewiesenen Controller).
  function bindPadHinweisZeichnen() {
    const el = $('bind-player-pad-info');
    if (!el) return;
    let sp = null, sortiert = [];
    try {
      if (typeof padsSortiert === 'function') sortiert = padsSortiert();
      if (typeof padsFuerSpieler === 'function') sp = padsFuerSpieler({ alleSlots: true });
    } catch (e) { /* beim Laden vor Deklaration */ }
    const pad = sp ? sp['p' + bindEditSpieler] : null;
    const pos = pad ? sortiert.indexOf(pad) : -1;
    const label = pad && typeof padKurzName === 'function' ? padKurzName(pad, pos >= 0 ? pos : 0) : '';
    el.textContent = t('Spieler') + ' ' + bindEditSpieler + ' \u00b7 '
      + (label ? (t('Controller') + ': ' + label)
        : (sp && sp.p1 && bindEditSpieler >= 2
          ? t('kein eigener Controller erkannt (Zuweisung mit Controller 1 möglich)')
          : t('kein eigener Controller erkannt')));
  }
  function bindPlayerRowZeichnen() {
    const row = $('bind-player-row');
    if (!row) return;
    row.hidden = false;
    row.querySelectorAll('.bind-player-btn').forEach(b => {
      b.classList.toggle('sel', Number(b.dataset.spieler) === bindEditSpieler);
    });
    bindPadHinweisZeichnen();
  }

  function bindListenAktiv() { return !!listeningFor; }
  function bindListenAbbrechen() {
    if (!listeningFor) return;
    listeningFor = null;
    bindRuhe = null;
    renderBindTable();
  }

  function renderBindTable() {
    // Die Grafik zieht hier mit. renderBindTable() ist die EINE Stelle, die nach jeder
    // Zuweisung laeuft; sie an sieben Aufrufstellen einzeln nachzuziehen waere die
    // Gelegenheit, eine zu vergessen.
    padDiagramRender();
    bindPlayerRowZeichnen();
    const ab = activeBindings();
    const body = $('bind-table-body');
    body.innerHTML = '';
    // Sitzung sichtbar machen: Uebernehmen/Abbrechen nur waehrend einer Sitzung.
    if ($('bind-uebernehmen')) $('bind-uebernehmen').hidden = !bindSitzung;
    if ($('bind-abbrechen')) $('bind-abbrechen').hidden = !bindSitzung;
    if ($('bind-sitzung-hinweis')) $('bind-sitzung-hinweis').hidden = !bindSitzung;
    Object.keys(BIND_ACTION_LABELS).forEach(action => {
      const tr = document.createElement('tr');
      const listening = listeningFor === action;
      tr.innerHTML = `
        <td>${t(BIND_ACTION_LABELS[action])}${action === 'pause' ? ' <span class="wip-tag">WIP</span>' : ''}</td>
        <td><span class="bind-value${listening ? ' bind-listening' : ''}">${listening ? t('Eingabe erwartet…') : bindingDescription(ab[action])}</span></td>
        <td>${listening
          ? `<button type="button" class="bind-cancel-btn" data-cancel-listen="${action}">${t('Abbrechen')}</button>`
          : `<button type="button" data-action="${action}">${t('Neu zuweisen')}</button>`}
        <button type="button" data-loeschen="${action}" ${listening || !ab[action] ? 'disabled' : ''}
          title="${t('Belegung entfernen')}">&times;</button></td>
      `;
      body.appendChild(tr);
    });
    // ---- LOESCHEN, und das ist die zweite Haelfte der Bestellung -----------------
    //
    // "erlaube mir, die Tasten [...] neu zu belegen ODER GAR NICHT ZU BELEGEN." Neu belegen
    // ging schon, loeschen nicht - eine Aktion liess sich nur auf einen anderen Knopf
    // schieben, nie loswerden.
    //
    // Gilt fuer ALLE Aktionen und nicht nur fuer die Schirmtasten: wer sein Gas auf ein
    // Lenkrad legt, braucht das Gamepad-Gas nicht, und eine Doppelbelegung, die man nicht
    // aufloesen kann, ist die Ursache von genau der Sorte Fehler, die man dem Geraet
    // zuschreibt. readBindingValue() gibt fuer eine leere Belegung 0 zurueck, das war schon
    // immer so - es fehlte nur der Weg, eine zu erzeugen.
    body.querySelectorAll('button[data-loeschen]').forEach(btn => {
      btn.onclick = () => {
        const action = btn.dataset.loeschen;
        bindSitzungStarten();
        activeBindings()[action] = null;
        activeSaveBindings();
        renderBindTable();
        log('Belegung entfernt (Spieler ' + bindEditSpieler + '): '
            + BIND_ACTION_LABELS[action], 'info');
      };
    });
    body.querySelectorAll('button[data-action]').forEach(btn => {
      btn.onclick = () => {
        bindSitzungStarten();
        listeningFor = btn.dataset.action;
        // Die Ruhelage wird beim naechsten Takt frisch genommen, nicht jetzt: jetzt haelt
        // die Hand noch die Maus, und der Knueppel steht vielleicht noch nicht in Ruhe.
        bindRuhe = null;
        renderBindTable();
      };
    });
    // v2.1.74 (Vorschlag 1): Einzelne laufende Eingabe-Erfassung direkt in der Zeile abbrechen,
    // ohne bisherige Aenderungen der laufenden Sitzung zu verwerfen.
    body.querySelectorAll('button[data-cancel-listen]').forEach(btn => {
      btn.onclick = () => bindListenAbbrechen();
    });
  }
  if ($('bind-player-row')) {
    $('bind-player-row').querySelectorAll('.bind-player-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const ziel = Number(btn.dataset.spieler);
        if (ziel === bindEditSpieler) return;
        // v1.1.45: mitten in einer Sitzung nicht umschalten - der Entwurf gehoert zu diesem Spieler.
        if (bindSitzung) { if (typeof showHudToast === 'function') showHudToast(t('Erst übernehmen oder abbrechen')); return; }
        // Ein Wechsel mitten in der Erfassung wuerde die Eingabe des naechsten
        // Knopfdrucks der FALSCHEN Belegung zuschreiben - deshalb abbrechen statt
        // umzuschalten.
        listeningFor = null;
        bindRuhe = null;
        bindEditSpieler = ziel;
        renderBindTable();
      });
    });
  }
  renderBindTable();
  // Hier stand der Aufruf von renderHelpPad(): die Controller-Belegung ein zweites Mal, nur
  // lesbar. Sie war doppelt - die zuweisbare Tabelle in derselben Karte zeigt dasselbe und
  // kann es aendern. Die Funktion ist mit weg; eine ohne Aufrufstelle ist dieselbe
  // Fehlerklasse wie eine tote Element-id.

  $('bind-reset').onclick = () => {
    // v1.1.45: auch das Zuruecksetzen ist ein Entwurf, bis "Uebernehmen".
    bindSitzungStarten();
    bindSitzung.entwurf = JSON.parse(JSON.stringify(bindEditSpieler >= 2 ? DEFAULT_BINDINGS2 : DEFAULT_BINDINGS));
    renderBindTable();
    log('Tastenbelegung (Spieler ' + bindEditSpieler + ') auf Standard zurückgesetzt.', 'info');
  };

  if ($('bind-uebernehmen')) $('bind-uebernehmen').onclick = () => bindSitzungEnde(true);
  if ($('bind-abbrechen')) $('bind-abbrechen').onclick = () => bindSitzungEnde(false);

  const AXIS_CAPTURE_THRESHOLD = 0.6;
  const BUTTON_CAPTURE_THRESHOLD = 0.5;
  const DEADZONE = 0.12;

  const TRIGGER_DEADZONE = 0.06; // a slightly drifting trigger shouldn't creep the car
  // Rechter Stick als Bildlauf (Phase 13, BESTELLT). ~18px je Takt bei vollem Ausschlag,
  // bei ueblichen ~60 Takten/s also rund 1000px/s - schnell genug, um eine lange
  // Optionenseite zuegig zu durchqueren, aber nicht so schnell, dass ein kurzer Ausschlag
  // gleich ueber das Ziel hinausschiesst.
  const PAD_SCROLL_SPEED = 18;

  // Rescale rather than hard-cut, so leaving the deadzone eases in from 0 instead of
  // jumping straight to 0.12 — the hard cut made small steering corrections feel notchy.
  function applyDeadzone(v, dz = DEADZONE) {
    const mag = Math.abs(v);
    if (mag < dz) return 0;
    return Math.sign(v) * ((mag - dz) / (1 - dz));
  }

  // Die Ruhelage beim Druck auf "zuordnen". Ohne sie misst die Erfassung den BETRAG,
  // und das ist die Annahme "Achsen ruhen bei null" - die fuer Gamepads stimmt und fuer
  // RC-Fernbedienungen falsch ist.
  let bindRuhe = null;

  function bindRuheNehmen(pad) {
    bindRuhe = {
      achsen: Array.prototype.slice.call(pad.axes || []),
      knoepfe: Array.prototype.map.call(pad.buttons || [],
                                        (b) => (b.value !== undefined ? b.value : (b.pressed ? 1 : 0))),
    };
  }

  // ---- Erfassen, was sich am WEITESTEN von seiner Ruhelage entfernt hat ---------------
  //
  // Nicht "die erste Achse ueber einem Betrag", sondern die groesste AENDERUNG. Das ist
  // der Unterschied, an dem eine RC-Fernbedienung haengt: ihr Gasknueppel rastet unten und
  // meldet dauerhaft -1, und nicht belegte Achsen melden bei vielen HID-Adaptern konstant
  // -1 statt 0. Mit dem Betrag rastet die Erfassung sofort auf so eine Achse ein, ohne dass
  // jemand etwas bewegt hat.
  //
  // Und es wird das MAXIMUM ueber alle Kanaele genommen und nicht der erste Treffer: an
  // einem Knueppel bewegen sich oft zwei Achsen mit, und der Kanal, der wirklich gemeint
  // ist, ist der mit dem groessten Ausschlag - nicht der mit dem kleinsten Index.
  function tryCaptureBinding(pad) {
    if (!listeningFor) return;
    const action = listeningFor;
    const ziel = activeBindings();
    // v1.1.45: die Ruhelage erst nehmen, wenn alle Knoepfe losgelassen sind. Wer "Neu zuweisen" mit X am Pad
    // ausloest, haelt X noch - die Ruhelage hiess dann "X gedrueckt", und das Loslassen wurde als X erfasst.
    if (!bindRuhe) { if (!padAllesLos(pad)) return; bindRuheNehmen(pad); return; }
    let bester = null;
    for (let i = 0; i < pad.axes.length; i++) {
      const ruhe = bindRuhe.achsen[i] === undefined ? 0 : bindRuhe.achsen[i];
      const d = Math.abs(pad.axes[i] - ruhe);
      if (d > AXIS_CAPTURE_THRESHOLD && (!bester || d > bester.d)) {
        bester = { d, art: 'axis', i, ruhe, jetzt: pad.axes[i] };
      }
    }
    for (let i = 0; i < pad.buttons.length; i++) {
      const b = pad.buttons[i];
      const v = b.value !== undefined ? b.value : (b.pressed ? 1 : 0);
      const ruhe = bindRuhe.knoepfe[i] === undefined ? 0 : bindRuhe.knoepfe[i];
      const d = Math.abs(v - ruhe);
      // Ein Knopf schlaegt eine Achse bei gleichem Ausschlag: er ist eindeutiger, und ein
      // Knopfdruck bewegt an manchen Pads eine Hat-Achse mit.
      // Aus PR 4 von gnen54: ein analoger Trigger, der in Ruhe 0,5 meldet (Android), laesst sich auch nach
      // VORN druecken - der Wert faellt dann unter die Ruhe. Das wird als eigene Richtung erfasst ("unten").
      const schwelle = padKnopfAnalog(pad, i) || (ruhe > 0.3 && ruhe < 0.7) ? 0.4 : BUTTON_CAPTURE_THRESHOLD;
      if (d > schwelle && (!bester || d > bester.d + 0.001)) {
        bester = { d, art: 'button', i, unten: v < ruhe - 0.3 };
      }
    }
    if (!bester) return;
    // Pause ist eine Taste, keine potenziell rauschende Lenkachse.
    if (action === 'pause' && bester.art !== 'button') return;
    const vorher = ziel[action] ? { ...ziel[action] } : null;
    if (bester.art === 'axis') {
      // Die Richtung: hat sich die Achse nach unten bewegt, ist sie invertiert. Gemessen
      // wird gegen die RUHELAGE und nicht gegen null.
      const invert = bester.jetzt < bester.ruhe;
      ziel[action] = {
        type: 'axis', index: bester.i, invert,
        // Die gelernte Spanne, siehe achsWert(). Sie startet an dem, was bisher gesehen
        // wurde, und waechst mit jeder Bewegung.
        ruhe: bester.ruhe,
        min: Math.min(bester.ruhe, bester.jetzt),
        max: Math.max(bester.ruhe, bester.jetzt),
        label: `Achse ${bester.i}${invert ? ' (invertiert)' : ''}`,
      };
      log(`Zuordnung gesetzt (Spieler ${bindEditSpieler}): ${BIND_ACTION_LABELS[action]} `
          + `-> Achse ${bester.i} (Ruhe ${bester.ruhe.toFixed(2)}, `
          + `Ausschlag ${bester.d.toFixed(2)})`, 'info');
    } else {
      ziel[action] = bester.unten
        ? { type: 'button', index: bester.i, unten: true, label: `Knopf ${bester.i} (nach vorn)` }
        : { type: 'button', index: bester.i, label: `Knopf ${bester.i}` };
      log(`Zuordnung gesetzt (Spieler ${bindEditSpieler}): ${BIND_ACTION_LABELS[action]} `
          + `-> Knopf ${bester.i}`, 'info');
    }
    if (action === 'pause') rennPause.padSperre[bindEditSpieler] = true;
    bindingKollisionTauschen(ziel, action, vorher);
    activeSaveBindings();
    listeningFor = null;
    bindRuhe = null;
    renderBindTable();
  }
  // v0.9.37, GEMELDET: "Kann es sein, dass die Tastenbelegung nicht gespeichert wird?" - Lag die
  // neue Taste schon auf einer anderen Aktion, wurden BEIDE so gespeichert. Beim naechsten Laden
  // loeste resolveBindingCollisions() das zugunsten der Aktion auf ihrer Werkstaste - die neue
  // Zuweisung fiel zurueck und sah ungespeichert aus. Jetzt wird sofort getauscht: die andere
  // Aktion bekommt die bisherige Taste der neuen (oder ist unbelegt, wenn es keine gab).
  function bindingKollisionTauschen(ziel, action, vorher) {
    const k = bindingKey(ziel[action]);
    if (!k) return [];
    const getauscht = [];
    for (const n of Object.keys(BIND_ACTION_LABELS)) {
      if (n === action || bindingKey(ziel[n]) !== k) continue;
      ziel[n] = vorher && bindingKey(vorher) !== k ? { ...vorher } : null;
      getauscht.push(n);
      log('Controller: ' + BIND_ACTION_LABELS[n] + ' lag auf derselben Taste - '
          + (ziel[n] ? 'jetzt auf der bisherigen von ' + BIND_ACTION_LABELS[action] : 'jetzt unbelegt') + '.', 'info');
    }
    return getauscht;
  }

  // ---- Eine Achse auf ihre gelernte Spanne umrechnen ----------------------------------
  //
  // Ein RC-Gaskanal laeuft von -1 bis +1 und rastet unten. Roh gelesen und mit
  // Math.max(0, ...) beschnitten bekaeme man nur die obere Haelfte - "es geht, aber nur
  // halb", und genau so wurde es gemeldet.
  //
  // Die Spanne WAECHST nur. Sie nie zu schrumpfen ist Absicht: ein Knueppel, der einmal
  // ganz ausgeschlagen war, kann das wieder, und ein Zittern in der Mitte duerfte die
  // Spanne sonst zusammenziehen und den Ausschlag kuenstlich vergroessern.
  function achsWert(binding, roh) {
    if (binding.min === undefined || binding.max === undefined) return roh;
    if (roh < binding.min) binding.min = roh;
    if (roh > binding.max) binding.max = roh;
    const spanne = binding.max - binding.min;
    // Unter einem Zehntel ist noch nichts gelernt: dann lieber roh als eine Spreizung um
    // den Faktor zwanzig, die aus Rauschen Vollgas macht.
    if (spanne < 0.1) return roh;
    // Auf -1..+1, mit der Ruhelage als Null. Wer die Ruhelage am Rand hat (ein rastender
    // Gaskanal), bekommt damit von der Ruhe aus den vollen Weg nach einer Seite.
    const ruhe = binding.ruhe === undefined ? (binding.min + binding.max) / 2 : binding.ruhe;
    const weg = roh - ruhe;
    const nachOben = Math.max(0.05, binding.max - ruhe);
    const nachUnten = Math.max(0.05, ruhe - binding.min);
    return Math.max(-1, Math.min(1, weg >= 0 ? weg / nachOben : weg / nachUnten));
  }

  function readBindingValue(pad, binding) {
    if (!binding) return 0;
    if (binding.type === 'axis') {
      const raw = pad.axes[binding.index] ?? 0;
      const v = achsWert(binding, raw);
      return binding.invert ? -v : v;
    }
    const btn = pad.buttons[binding.index];
    if (!btn) return 0;
    // Nach vorn gedrueckter Trigger (aus PR 4 von gnen54): Weg von der gelernten Ruhe nach unten. Solange
    // keine Ruhe um 0,5 gelernt ist (Chrome meldet vor dem ersten Beruehren 0), zaehlt das nicht - sonst
    // Vollgas beim Start.
    if (binding.unten) {
      padKnopfWert(pad, binding.index);
      const z = padTriggerRuhe[(pad.index | 0) + ':' + binding.index];
      if (!z || z.r < 0.3) return 0;
      const v = +btn.value || 0;
      return Math.max(0, Math.min(1, (z.r - v - 0.03) / (z.r - 0.03)));
    }
    // v1.3.129: manche Controller (v.a. Android-WebView) melden L3/R3 als gedrueckt,
    // aber mit value 0. `value ?? pressed` lasse dann 0 durch und der Druck ginge
    // verloren - die L3-Statusansage kam nie. Deshalb: gedrueckt zaehlt immer,
    // value (analog, z.B. Trigger) bleibt sonst erhalten.
    // v1.4.46: aber NICHT bei analogen Triggern (Standardbelegung Knoepfe 6/7, oder ein Knopf, der
    // schon einmal einen Zwischenwert gemeldet hat). Dort hiesse "gedrueckt mit value 0" Vollgas bzw.
    // Vollbremsung, obwohl der Trigger in Ruhe ist - beim Trigger ist der Wert die Wahrheit.
    if (btn.value > 0) {
      if (btn.value < 1) padAnalogKnoepfe[padKnopfSchluessel(pad, binding.index)] = true;
      return padKnopfWert(pad, binding.index);
    }
    return btn.pressed && !padKnopfAnalog(pad, binding.index) ? 1 : 0;
  }
  function padKnopfSchluessel(pad, index) {
    return (typeof padKennung === 'function' ? padKennung(pad) : String(pad ? (pad.index | 0) : 0)) + ':' + index;
  }
  // Knoepfe, die je einen Zwischenwert (0 < value < 1) gemeldet haben, je Pad: die sind analog.
  const padAnalogKnoepfe = Object.create(null);
  function padKnopfAnalog(pad, index) {
    return (pad.mapping === 'standard' && (index === 6 || index === 7))
      || !!padAnalogKnoepfe[padKnopfSchluessel(pad, index)];
  }
  // Aus PR 4 von gnen54 (Pad-Diagnose "Knoepfe 6(0.50) 7(0.50)" ohne Beruehren): Android meldet die Trigger
  // mancher Pads in Ruhe mit 0,5 (Achse ruht bei 0 statt -1, umgerechnet auf 0..1). Gas und Bremse standen
  // dadurch beide halb. Je Trigger wird deshalb die Ruhe gelernt: was er eine Sekunde lang ruhig bei 0,45
  // bis 0,55 meldet (Chrome meldet vor dem ersten Druck 0, danach 0,5; ein gehaltenes Teilgas wird keine
  // Ruhe). Einmal bei 0,5 gelernt, bleibt die Ruhe dort (0 meldet so ein Trigger nur nach vorn gedrueckt).
  // Der Wert wird dann von der Ruhe bis 1 auf 0..1 gestreckt.
  const padTriggerRuhe = Object.create(null);
  function padKnopfWert(pad, index) {
    const b = pad && pad.buttons ? pad.buttons[index] : null;
    if (!b) return 0;
    const v = +b.value || 0;
    if (!padKnopfAnalog(pad, index) && !(v > 0 && v < 1)) return v > 0 ? v : (b.pressed ? 1 : 0);
    const k = padKnopfSchluessel(pad, index), jetzt = performance.now();
    const z = padTriggerRuhe[k] || (padTriggerRuhe[k] = { r: 0, v, seit: jetzt });
    if (Math.abs(v - z.v) > 0.02) { z.v = v; z.seit = jetzt; }
    else if (jetzt - z.seit > 1000 && v >= 0.45 && v <= 0.55) z.r = v;
    const r = z.r;
    if (r <= 0.02) return v;
    return Math.max(0, Math.min(1, (v - r - 0.03) / (1 - r - 0.03)));
  }

  // Gamepad sampling MUST run on requestAnimationFrame. Chrome refreshes the gamepad
  // snapshot as part of the frame lifecycle, so a decoupled setInterval reads the same
  // snapshot twice or skips one at random — which showed up as the stick and triggers
  // visibly twitching back and forth instead of holding a steady value.
  //
  // rAF is suspended while the page isn't composited, so padLastPollTime + the watchdog
  // in controlHeartbeat() take over that safety job: if sampling stalls, the controller's
  // inputs are treated as released rather than frozen at their last value (otherwise the
  // heartbeat would happily keep re-sending full throttle after you tab away).
  let padLoopRunning = false;
  let padLoopPending = false;
  let padLastPollTime = 0;
  const PAD_STALE_MS = 400;
  function startPadLoop() {
    if (padLoopRunning) return;
    padLoopRunning = true;
    padLastPollTime = performance.now();
    schedulePadTick();
  }
  // padLoopPending keeps exactly one frame in flight, so re-arming from the watchdog can
  // never stack up several concurrent loops (which would double the poll rate).
  function schedulePadTick() {
    if (padLoopPending) return;
    padLoopPending = true;
    requestAnimationFrame(padLoopTick);
  }
  function padText(id, txt) {
    const el = $(id);
    if (el && el.textContent !== txt) el.textContent = txt;
  }
  function padLoopTick() {
    padLoopPending = false;
    if (!padLoopRunning) return;
    try { pollGamepad(); } finally { schedulePadTick(); }
  }

  // v2.1.60: USB- und Bluetooth-Gamepads zuverlaessig erkennen — auch wenn Chrome/WebView fuer
  // ein per USB (DirectInput/XInput/OTG) angeschlossenes Pad kein 'gamepadconnected'-Ereignis feuert.
  let padListeSig = '';
  function padStatusAnzeigen(sortiert) {
    const da = sortiert.length > 0;
    const dot = $('pad-dot'), txt = $('pad-status-text');
    if (dot) dot.classList.toggle('on', da);
    if (txt) {
      if (!da) txt.textContent = 'kein Controller erkannt';
      else if (sortiert.length === 1) {
        const p = sortiert[0];
        txt.textContent = `Verbunden: ${p.id}`
          + (p.mapping === 'standard' ? '' : ' \u00b7 ' + t('ohne Standardbelegung'));
      } else {
        txt.textContent = sortiert.length + ' ' + t('Controller') + ': '
          + sortiert.map((p, i) => padKurzName(p, i)).join(' | ');
      }
    }
  }
  function padUeberwachen() {
    const sortiert = padsSortiert();
    const sig = sortiert.map((p) => padKennung(p)).join('||');
    if (sortiert.length > 0 && !padLoopRunning) startPadLoop();
    if (sig === padListeSig) return;
    padListeSig = sig;
    const warVerbunden = padConnected;
    if (sortiert.length === 0 && warVerbunden) {
      // v2.1.69 (P0-Fix): Sofort alle Pad-Eingaenge (P1..P4) neutralisieren, BEVOR padConnected=false gesetzt wird —
      // sonst ueberspringt pollGamepad() sein `if (padConnected) releaseInput(SRC.PAD)` und Vollgas bleibt haengen!
      if (typeof releaseInput === 'function') releaseInput(SRC.PAD);
      prevLightFlash = false;
      if (typeof VF !== 'undefined' && VF) VF.motoPad = null;
      if (typeof zusatzPlaetze === 'function') {
        for (const z of zusatzPlaetze()) {
          z.steer = 0; z.throttle = 0;
          if (typeof gasBremseRueckwaertsPruefen === 'function') gasBremseRueckwaertsPruefen(0, 0, z);
        }
      }
    }
    padConnected = sortiert.length > 0;
    padStatusAnzeigen(sortiert);
    if (typeof cockpitTouchSchirmAktualisieren === 'function') cockpitTouchSchirmAktualisieren();
    if (typeof triggerLageZeigen === 'function') triggerLageZeigen();
    if (typeof zweiSpielerKachelZeichnen === 'function') zweiSpielerKachelZeichnen();
    if (typeof bindPadHinweisZeichnen === 'function') bindPadHinweisZeichnen();
    if (typeof ctrlSwapIstOffen === 'function' && ctrlSwapIstOffen() && typeof ctrlSwapRender === 'function') ctrlSwapRender();
    if (typeof ctrlStatusIstOffen === 'function' && ctrlStatusIstOffen() && typeof ctrlStatusAktualisieren === 'function') {
      ctrlStatusAktualisieren(padsFuerSpieler({ alleSlots: true }));
    }
    const garTab = $('tab-garage');
    if (garTab && garTab.classList.contains('active') && typeof renderGarage === 'function') renderGarage();
  }
  setInterval(padUeberwachen, 500);

  window.addEventListener('gamepadconnected', (e) => {
    const p = e && e.gamepad;
    if (typeof istEchtesGamepad === 'function' && !istEchtesGamepad(p)) return;
    padConnected = true;
    startPadLoop();
    padUeberwachen();
    if (p) log(`Gamepad verbunden: ${p.id}`, 'info');
    // CONTROLLER OHNE STANDARDBELEGUNG (v0.8.41). GEMELDET: "Die Tab-Wechseltasten gehen im
    // Browser nicht auf dem alten Handy (mit No-Name-Wireless-Controller)." Solche Pads melden
    // andere Knopfnummern, L1/R1 liegen dann nicht auf 4/5. Einmal je Controller ein Hinweis,
    // mit dem Weg zur eigenen Zuordnung.
    if (p && p.mapping !== 'standard') {
      const schl = 'omegasim-pad-hinweis:' + p.id;
      let gesehen = false;
      try { gesehen = localStorage.getItem(schl) === '1'; localStorage.setItem(schl, '1'); } catch (err) { /* privat */ }
      if (!gesehen && typeof konsoleFrage === 'function') {
        setTimeout(() => konsoleFrage(t('Controller ohne Standardbelegung'),
          t('Dieser Controller meldet eigene Knopfnummern. Wechseln L1/R1 die Reiter nicht, weise sie unter Optionen > Controller neu zu: bei „Reifenwahl weiter“ und „Tankmenge weiter“ auf Neu zuweisen tippen und L1 bzw. R1 drücken.'),
          [[t('Zur Controller-Seite'), () => konsoleZeige('options', 'opt-pad')], [t('Später'), null]]), 600);
      }
    }
  });
  window.addEventListener('gamepaddisconnected', () => {
    padUeberwachen();
  });

  // D-pad live tuning (standard mapping): up/down = acceleration factor,
  // left/right = steering damping (left = direct, right = sluggish).
  const DPAD = { up: 12, down: 13, left: 14, right: 15 };
  const prevDpad = { up: false, down: false, left: false, right: false };
  let prevR3Zentrieren = false;   // v1.7.68
  let prevLightFlash = false, prevPitstop = false, prevTrackReadMode = false, vfPadMaskeVor = 0;
  let prevRaceStart = false, prevTrackView = false, prevResetCar = false, prevVfKamera = false;
  let prevStatus = false;
  let gridPadVorher = false;

  function padButtonPressed(pad, index) {
    const btn = pad.buttons[index];
    if (!btn) return false;
    return (btn.value ?? (btn.pressed ? 1 : 0)) > BUTTON_CAPTURE_THRESHOLD;
  }

  // Das Steuerkreuz kommt NICHT auf allen Pads als Knopf. Im Standard-Mapping sind es die
  // Knoepfe 12 bis 15, aber viele Pads melden es als Hat-Achse - und dann war es hier
  // unsichtbar, obwohl Trigger und Knoepfe einwandfrei liefen. Genau dazu passt die
  // Beobachtung "Gamepad im Menue geht nicht, Fahren geht".
  //
  // Also beides: erst die Knoepfe, dann als Rueckfall die Achsen ab Index 4 - die Achsen 0
  // bis 3 sind die beiden Sticks und duerfen das Kreuz nicht ausloesen.
  const DPAD_AXIS_THRESHOLD = 0.6;
  // ---- HAT-SCHALTER (DualShock 4 ohne Standard-Mapping) ---------------------------
  //
  // GEMELDET: "d-pad auf DualSense zur Menue-Navigation klappt, aber auf DualShock 4
  // nicht". Ein DS4 ohne 'standard'-Mapping meldet das Kreuz als EINE Achse mit acht
  // Stufen (-1, -5/7, ... +5/7 im Uhrzeigersinn ab "hoch") und in Ruhe +9/7 = 1,286.
  // Die Paar-Logik darunter las diese Ruhe als "runter gedrueckt" - und eine Taste, die
  // nie losgelassen wird, loest nie aus. Dazu ruhen seine Trigger-Achsen bei -1, was die
  // Paar-Logik als "links" las.
  //
  // Also je Pad gemerkt: eine Achse, die je ueber 1,05 stand, ist ein Hat; eine Achse,
  // die beim ersten Blick bei -1 ruhte, ist ein Trigger und gehoert nicht zum Kreuz.
  // (Aus Chromes HID-Abbildung abgeleitet, nicht an einem DS4 hier gemessen.)
  const padAchsenInfo = new Map();
  function padAchsen(pad) {
    const key = pad.index + '|' + pad.id;
    let info = padAchsenInfo.get(key);
    const ax = pad.axes || [];
    if (!info) {
      info = { hat: new Set(), trigger: new Set() };
      ax.forEach((v, i) => { if (i >= 4 && v < -0.9) info.trigger.add(i); });
      padAchsenInfo.set(key, info);
    }
    ax.forEach((v, i) => { if (v > 1.05) info.hat.add(i); });
    return info;
  }
  const HAT_RICHTUNGEN = [['up'], ['up', 'right'], ['right'], ['down', 'right'], ['down'],
                          ['down', 'left'], ['left'], ['up', 'left']];
  function hatRichtung(v, dir) {
    if (!(v >= -1.05 && v <= 1.05)) return false;       // Ruhe (1,286) oder Unsinn
    const k = Math.round((v + 1) * 3.5);
    return !!HAT_RICHTUNGEN[k] && HAT_RICHTUNGEN[k].indexOf(dir) >= 0;
  }
  function padDpad(pad, dir) {
    if (padButtonPressed(pad, DPAD[dir])) return true;
    const ax = pad.axes || [];
    const info = padAchsen(pad);
    for (const i of info.hat) if (hatRichtung(ax[i], dir)) return true;
    for (let i = 4; i + 1 < ax.length; i += 2) {
      if (info.hat.has(i) || info.hat.has(i + 1)
          || info.trigger.has(i) || info.trigger.has(i + 1)) continue;
      const x = ax[i] || 0, y = ax[i + 1] || 0;
      if (dir === 'left' && x < -DPAD_AXIS_THRESHOLD) return true;
      if (dir === 'right' && x > DPAD_AXIS_THRESHOLD) return true;
      if (dir === 'up' && y < -DPAD_AXIS_THRESHOLD) return true;
      if (dir === 'down' && y > DPAD_AXIS_THRESHOLD) return true;
    }
    return false;
  }

  // HIER STAND nudgeBrakeBias(), und die Funktion ist mit ihren zwei Aufrufern gegangen.
  // Bis v0.5.17 lag die Bremsbalance auf hoch/runter, mit der Begruendung, sie sei die
  // Groesse, die ein Fahrer WAEHREND der Fahrt nachzieht. Das stimmt weiter - sie hat
  // dafuer den Regler in den Optionen und die Zieh-Skala im Cockpit. Was das Steuerkreuz
  // konnte und die zwei nicht koennen, ist Blaettern, und dafuer werden links und rechts
  // gebraucht.
  //
  // Ebenso ausgebaut: pitQuickMenu(). Bliebe es stehen, verschluckte es hoch/runter, sobald
  // ein Stopp scharf ist - der Lenktrimm hoerte also mitten im Rennen ohne sichtbaren Grund
  // auf zu wirken. Was es konnte, kann der Boxenschirm vollstaendig und sichtbar.

  // nudgeSteerResponse() stand hier und hatte nach v0.6.13 keinen Aufrufer mehr: das
  // Steuerkreuz schaltet jetzt Reifenwahl und Tankmenge. Das Lenkansprechen bleibt am
  // Regler phys-steerresp in den Optionen, der ohnehin die Wahrheit trug - die Funktion
  // hat ihn nur nachgezogen.


  // ================= Garage: several cars, and what each one does =================
  // Deliberately asymmetric. The PLAYER car keeps the whole existing path — sendControlValue,
  // the single 45 ms heartbeat, the options UI, the HUD — because that state lives in ~20
  // module variables with over a hundred references, and moving it into a vehicle object
  // would touch every one of them. Ghosts are objects with their own connection, their own
  // write lock and their own physics instance, which is far less code than the refactor
  // would have been.
  const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';

  const garage = [];        // every connected car, in connection order
  let playerCar = null;     // the one the gamepad drives; sendControlValue writes here
  // Das Auto von Spieler 2, im Zwei-Spieler-Modus. Es wird NICHT von sendControlValue
  // beschickt, sondern von writeToCar() aus dem Herzschlag - siehe die Begruendung bei
  // zweiSpieler in 10-ble-explorer.js.
  let playerCar2 = null;

  // ---------------------------------------------------------------- Kennung je Auto
  //
  // Reihenfolge wie gewuenscht, vergeben in der Reihenfolge des Verbindens. Die Werte sind
  // absichtlich kraeftig und nicht "echte" Autofarben: sie sollen sich auf einem dunklen
  // Schirm und auf einem Wohnzimmertisch unterscheiden, nicht schoen sein. Schwarz und
  // Weiss tragen je eine eigene Schriftfarbe mit, sonst waere der Buchstabe im Klecks
  // unlesbar - und eine Kennung, die man nicht liest, ist keine.
  const CAR_COLORS = [
    { id: 'weiss',   name: 'Wei\u00df',  hex: '#f2f4f8', ink: '#14161c' },
    { id: 'schwarz', name: 'Schwarz',    hex: '#15171c', ink: '#f2f4f8' },
    { id: 'rot',     name: 'Rot',        hex: '#e23b3b', ink: '#ffffff' },
    { id: 'blau',    name: 'Blau',       hex: '#3b7fe2', ink: '#ffffff' },
    { id: 'gruen',   name: 'Gr\u00fcn',  hex: '#35b45a', ink: '#0d1015' },
    { id: 'gelb',    name: 'Gelb',       hex: '#e8c72a', ink: '#14161c' },
    { id: 'lila',    name: 'Lila',       hex: '#9b5de5', ink: '#ffffff' },
    { id: 'orange',  name: 'Orange',     hex: '#f08a24', ink: '#14161c' },
    // Sonderoptionen nur bewusst waehlen; keine automatische Vergabe.
    { id: 'keine', name: 'keine', hex: '#7a7a7a', ink: '#ffffff', auto: false },
    { id: 'mehrfarbig', name: 'mehrfarbig', hex: '#b0b0b0', ink: '#14161c', auto: false },
  ];
  const CAR_AUTO_COLORS = CAR_COLORS.filter((c) => c.auto !== false);
  // Ausgeschrieben, nicht als Zeichen: "Alpha" liest sich in einer Ergebnisliste, ein
  // einzelnes Alpha sieht dort nach einem Tippfehler aus. Das Zeichen steht im Farbklecks,
  // wo der Platz fuer ein Wort fehlt. Zwoelf, weil acht Farben plus Doppelbelegung.
  const CAR_TAGS = [
    { wort: 'Alpha', zeichen: '\u03b1' }, { wort: 'Beta', zeichen: '\u03b2' },
    { wort: 'Gamma', zeichen: '\u03b3' }, { wort: 'Delta', zeichen: '\u03b4' },
    { wort: 'Epsilon', zeichen: '\u03b5' }, { wort: 'Zeta', zeichen: '\u03b6' },
    { wort: 'Eta', zeichen: '\u03b7' }, { wort: 'Theta', zeichen: '\u03b8' },
    { wort: 'Iota', zeichen: '\u03b9' }, { wort: 'Kappa', zeichen: '\u03ba' },
    { wort: 'Lambda', zeichen: '\u03bb' }, { wort: 'My', zeichen: '\u03bc' },
  ];

  const GAR_MOTOR_ZEILE = false;   // v1.8.105: Motorsound-Zeile der Garage ausgeblendet (siehe garageAufZeile)
  // Fahrzeugidentitaet, unabhaengig von Alias, Motorsound und Physik.
  const CAR_MODELLE = [
    { id: '', name: 'Nicht zugeordnet' },
    { id: 'bmw', name: 'Bavaria' },
    { id: 'porsche911', name: 'Boxer 911' },
    { id: 'fordmustang', name: 'FMC Stallion' },
    { id: 'ferrari', name: 'Cavallo' },
    { id: 'audi', name: 'Vektor' },
    { id: 'mclaren', name: 'Apex GT' },
    { id: 'mercedes', name: 'Mercora' },
    { id: 'redbull', name: 'Formel GP' },
    { id: 'vwkaefer', name: 'Hansa 1303' },
  ];
  const CAR_MODELL_BILD = {
    bmw: 'img/autos/vortexgt/vorschau.webp',
    porsche911: 'img/autos/boxer_gn/vorschau.webp',
    fordmustang: 'img/autos/fmc_gr5/vorschau.webp',
    ferrari: 'img/autos/cavallo360/vorschau.webp',
    audi: 'img/autos/archerr9/vorschau.webp',
    mclaren: 'img/autos/vulture_v8/vorschau.webp',
    mercedes: 'img/autos/mercora_gn/vorschau.webp',
    redbull: 'img/autos/formel26/vorschau.webp',
    vwkaefer: 'img/autos/hansa_klassik/vorschau.webp',
  };
  function carModellBild(id) {
    const w = carModellWert(id);
    return (w && CAR_MODELL_BILD[w]) || '';
  }
  function carModellWert(id) {
    return CAR_MODELLE.some((m) => m.id === id) ? id : '';
  }
  function carModellName(id) {
    return CAR_MODELLE.find((m) => m.id === carModellWert(id)).name;
  }
  function garageModellWechsel(car, dir) {
    const i = CAR_MODELLE.findIndex((m) => m.id === carModellWert(car.modellId));
    car.modellId = CAR_MODELLE[(i + dir + CAR_MODELLE.length) % CAR_MODELLE.length].id;
    carRemember(car);
    // v1.8.13: Motorsound und Getriebe folgen dem Modell (98q-echt-ton.js), sofort statt erst beim naechsten Abgleich.
    if (typeof echtTonAnwenden === 'function') echtTonAnwenden();
    renderGarage();
    renderRaceGrid();
  }
  const CAR_STORE = 'chc.cars.v1';

  function carStore() {
    try { return JSON.parse(localStorage.getItem(CAR_STORE) || '{}'); }
    catch (e) { return {}; }
  }
  // Gemerkt wird je GERAET, nicht je Platz in der Liste: verbindet man in anderer
  // Reihenfolge, soll dasselbe Auto dieselbe Farbe und denselben Namen haben. Eine
  // Rennaufstellung einmal einzutragen und dann durch eine Funkstoerung zu verlieren waere
  // genau das, was diese Kennung verhindern soll.
  // NUR GEAENDERTES IST EIN PROFIL. BESTELLT: "profile nur speichern, wenn ich den default
  // namen geaendert habe" und in der Auswahl "nur die auflisten, bei denen Farbe oder Name
  // oder beides geaendert wurde". Die automatisch vergebene Farbe haengt an der
  // Verbindungsreihenfolge und ist deshalb keine Eigenschaft des Autos - gemerkt wird sie
  // nur, wenn sie von Hand gewaehlt wurde (car.farbeGewaehlt). Ohne beides wird ein
  // vorhandener Eintrag geloescht statt ein leerer angelegt.
  function carProfilGeaendert(e) { return !!(e && (e.alias || e.farbe || carModellWert(e.modellId))); }
  // ROLLE UND GHOST-TEMPO JE AUTO (v0.9.6). GEMELDET (Familie): Einstellungen muessten am
  // naechsten Tag neu gesetzt werden. Rolle und eigenes Ghost-Tempo lagen nur im Speicher der
  // Sitzung. Eigene Ablage, damit carProfilGeaendert (Name/Farbe) unberuehrt bleibt.
  const CAR_ROLLEN_STORE = 'chc.rollen.v1';
  function carRollenLesen() {
    try { return JSON.parse(localStorage.getItem(CAR_ROLLEN_STORE) || '{}') || {}; } catch (e) { return {}; }
  }
  function carRolleMerken(car) {
    if (!car || !car.device || car.sim) return;
    const alle = carRollenLesen();
    alle[String(car.device.id)] = { role: car.role,
      ghostStufe: car.ghostStufe === undefined || car.ghostStufe === null
        ? 1 : car.ghostStufe,
      // v0.9.64: Ghost-Sound je Auto. Vorgabe an (true); explizit ausgeschaelt bleibt false.
      ghostSound: car.ghostSound === false ? false : true,
      // v1.0.22: der NPC-Motor je Auto ("" = Vorgabe aus Optionen -> Ton).
      ghostMotor: car.ghostMotor || '',
      // v1.1.3: Selbstlenkung je Auto ("" = wie in Optionen).
      fahrhilfe: car.fahrhilfe || '',
      // v2.1.60: Manuelle Controller-Zuordnung je echtem gesteuerten Auto ("" = Automatisch).
      padWahl: car.padWahl || '' };
    try { localStorage.setItem(CAR_ROLLEN_STORE, JSON.stringify(alle)); } catch (e) { /* voll */ }
  }
  function carStoreSchreiben(all) {
    try { localStorage.setItem(CAR_STORE, JSON.stringify(all)); } catch (e) { /* privat */ }
  }
  function carRemember(car) {
    const all = carStore();
    const e = { modellId: carModellWert(car.modellId), color: car.colorId, alias: car.alias || '', farbe: !!car.farbeGewaehlt,
                name: car.device.name || '' };
    if (carProfilGeaendert(e)) all[String(car.device.id)] = e;
    else delete all[String(car.device.id)];
    carStoreSchreiben(all);
    // Die Bestandszeile der Sicherung nennt die gemerkten Autos - sie muss also mitgehen,
    // sobald hier eines dazukommt oder seinen Namen aendert. Defensiv gerufen, weil
    // 98b-sicherung.js SPAETER gebaut wird: zur Laufzeit ist die Funktion da.
    if (typeof lageZeichnen === 'function') lageZeichnen();
    carStoreListeZeichnen();
  }

  // ---- AUTO-VERWALTUNG: die gemerkte Liste ansehen und aufraeumen ------------------
  //
  // BESTELLT: "in garage weiterer button zum Standard..." nein, das ist die Sicherung
  // daneben - hier ist die eigentliche Bestellung: eine manuelle Liste fuer chc.cars.v1,
  // "nur eine manuelle Liste (ansehen, einzeln oder gesammelt loeschen). Kein
  // automatisches Aufraeumen nach Zeit." carStore()/carRemember()/carAssign() konnten
  // bislang nur WACHSEN - kein Weg, eine Karteileiche wieder loszuwerden.
  //
  // Die Geraete-Kennung bleibt im data-id (verschluesselt fuer den Fall eines Doppel-
  // punkts oder Anfuehrungszeichens darin - eine BluetoothDevice.id ist ein UUID-artiger
  // String, aber ungeprueft von aussen), nie im sichtbaren Text: sie sagt niemandem etwas
  // und ist lang genug, um jede Zeile zu sprengen.
  // Alte Eintraege, die nur Standardwerte tragen, einmal beim Laden entfernen - sie
  // stammen aus der Zeit, in der jedes verbundene Auto sofort gemerkt wurde.
  (function carStoreBereinigen() {
    const all = carStore();
    let weg = 0;
    for (const id of Object.keys(all)) {
      if (!carProfilGeaendert(all[id])) { delete all[id]; weg++; }
    }
    if (weg) carStoreSchreiben(all);
  })();

  // ---- EIN GEMERKTES PROFIL VON HAND ZUORDNEN ------------------------------------
  //
  // BESTELLT: "lass mich ein gemerktes Auto anklicken und je verbundenem Auto zuordnen"
  // und "keine Autos merken, das funktioniert nicht. Entweder reparieren, sodass beim
  // Verbinden Farbe und Name wieder da ist, oder weglassen". Der Grund, warum es nicht
  // griff: BluetoothDevice.id ist je Herkunft und ohne dauerhafte Erlaubnis nicht stabil -
  // ein neuer Browserstart gibt dem Auto eine neue Kennung. Die Zuordnung per Klick macht
  // das Profil unabhaengig davon; die neue Kennung wird dazugemerkt.
  function carProfilZuordnen(id, car) {
    const all = carStore();
    const e = all[id];
    if (!e || !car) return;
    const farbe = CAR_COLORS.find((c) => c.id === e.color) || CAR_AUTO_COLORS[0];
    const belegt = farbe.auto !== false
      ? garage.find(c => c !== car && c.colorId === farbe.id) : null;
    if (belegt) belegt.colorId = car.colorId;          // normale Farben wie bisher tauschen
    car.colorId = farbe.id;                           // Sonderoptionen duerfen mehrfach vorkommen
    car.alias = e.alias || '';
    car.modellId = carModellWert(e.modellId);
    car.farbeGewaehlt = !!e.farbe;
    delete all[id];
    all[String(car.device.id)] = Object.assign({}, e, { name: car.device.name || e.name || '' });
    carStoreSchreiben(all);
    carRetag();
    if (typeof renderGarage === 'function') renderGarage();
    if (typeof renderRaceGrid === 'function') renderRaceGrid();
    carStoreListeZeichnen();
    log('Profil "' + (e.alias || e.color) + '" zugeordnet: ' + garageLabel(car) + '.', 'info');
  }

  function carStoreListeZeichnen() {
    const host = $('car-store-liste');
    if (!host) return;
    const roh = carStore();
    const ids = Object.keys(roh).filter((id) => carProfilGeaendert(roh[id]));
    const alleBtn = $('car-store-alle-loeschen');
    if (alleBtn) alleBtn.hidden = ids.length < 2;
    if (!ids.length) {
      host.innerHTML = '<span class="muted" style="font-size:12px">'
                      + t('Keine gemerkten Autos.') + '</span>';
      return;
    }
    host.innerHTML = ids.map((id) => {
      const e = roh[id] || {};
      const f = CAR_COLORS.find((c) => c.id === e.color) || CAR_COLORS[0];
      const wie = ((e.alias ? e.alias : f.name)
        + (carModellWert(e.modellId) ? ' · ' + carModellName(e.modellId) : '')).replace(/</g, '&lt;');
      return '<span class="car-store-zeile" data-id="' + encodeURIComponent(id) + '">'
           + '<span class="car-store-farbe" style="background:' + f.hex + '"></span>'
           + wie
           + '<button type="button" class="car-store-loeschen" title="Löschen"'
           + ' data-i18n-skip>&times;</button></span>';
    }).join('');
    // Klick auf die Zeile (nicht auf das x): verbundene Autos zur Auswahl zeigen. Ist nur
    // eines verbunden, gleich zuordnen.
    host.querySelectorAll('.car-store-zeile').forEach((zeile) => {
      zeile.onclick = (ev) => {
        if (ev.target.closest('.car-store-loeschen') || ev.target.closest('.car-store-ziel')) return;
        const id = decodeURIComponent(zeile.dataset.id);
        const verbunden = garage.filter(c => c.device);
        if (!verbunden.length) { showHudToast(t('Erst ein Auto verbinden')); return; }
        if (verbunden.length === 1) { carProfilZuordnen(id, verbunden[0]); return; }
        const alt = zeile.querySelector('.car-store-ziele');
        if (alt) { alt.remove(); return; }
        const box = document.createElement('span');
        box.className = 'car-store-ziele';
        verbunden.forEach((c) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'car-store-ziel';
          b.textContent = '\u2192 ' + garageLabel(c);
          b.onclick = (e2) => { e2.stopPropagation(); carProfilZuordnen(id, c); };
          box.appendChild(b);
        });
        zeile.appendChild(box);
      };
    });
    host.querySelectorAll('.car-store-loeschen').forEach((btn) => {
      btn.onclick = () => {
        const id = decodeURIComponent(btn.closest('.car-store-zeile').dataset.id);
        const roh2 = carStore();
        delete roh2[id];
        try { localStorage.setItem(CAR_STORE, JSON.stringify(roh2)); } catch (e) { /* privat */ }
        carStoreListeZeichnen();
        if (typeof lageZeichnen === 'function') lageZeichnen();
        log('Gemerktes Auto entfernt.', 'info');
      };
    });
  }
  if ($('car-store-alle-loeschen')) {
    $('car-store-alle-loeschen').addEventListener('click', () => {
      if (!confirm(t('Alle gemerkten Autos wirklich löschen?'))) return;
      try { localStorage.removeItem(CAR_STORE); } catch (e) { /* privat */ }
      carStoreListeZeichnen();
      if (typeof lageZeichnen === 'function') lageZeichnen();
      log('Alle gemerkten Autos entfernt.', 'info');
    });
  }
  carStoreListeZeichnen();

  // Farbe fuer ein neu verbundenes Auto. Gemerktes hat Vorrang, sonst die naechste noch
  // freie Farbe der Reihe - zwei Autos in derselben Farbe waeren keine Zuordnung.
  function carAssign(car) {
    const alle = carStore();
    let merk = alle[String(car.device.id)];
    // RUECKFALL PER GERAETENAME: passt keine Kennung (neuer Browserstart, andere Herkunft),
    // aber GENAU EIN gemerktes Profil traegt denselben Bluetooth-Namen und ist keinem
    // verbundenen Auto zugeordnet, gilt es. Bei zwei gleich heissenden Autos entscheidet
    // der Name nichts - dann bleibt die Zuordnung per Klick.
    if (!merk && car.device.name) {
      const vergeben = new Set(garage.filter(c => c !== car && c.device)
                                      .map(c => String(c.device.id)));
      const treffer = Object.keys(alle).filter((id) => !vergeben.has(id)
        && alle[id].name === car.device.name && carProfilGeaendert(alle[id]));
      if (treffer.length === 1) {
        merk = alle[treffer[0]];
        delete alle[treffer[0]];
        alle[String(car.device.id)] = merk;
        carStoreSchreiben(alle);
      }
    }
    merk = merk || {};
    car.farbeGewaehlt = !!merk.farbe;
    const belegt = new Set(garage.filter(c => c !== car).map(c => c.colorId));
    const farbe = CAR_COLORS.find((c) => c.id === merk.color);
    car.colorId = farbe && (farbe.auto === false || !belegt.has(farbe.id))
      ? farbe.id
      : (CAR_AUTO_COLORS.find(c => !belegt.has(c.id)) || CAR_AUTO_COLORS[0]).id;
    car.alias = merk.alias || '';
    car.modellId = carModellWert(merk.modellId);
    carRetag();
  }

  // Der Buchstabe folgt der Position in der Garage und wird deshalb NICHT gespeichert: er
  // ist die Reihenfolge des Verbindens, keine Eigenschaft des Autos. Trennt man eines aus
  // der Mitte, ruecken die dahinter auf.
  function carRetag() {
    garage.forEach((c, i) => {
      const t = CAR_TAGS[i] || { wort: 'Auto ' + (i + 1), zeichen: String(i + 1) };
      c.tag = t.wort;
      c.tagChar = t.zeichen;
    });
    if (typeof cockpitTouchSchirmAktualisieren === 'function') cockpitTouchSchirmAktualisieren();
  }

  function carColor(car) {
    return CAR_COLORS.find(c => c.id === car.colorId) || CAR_COLORS[0];
  }

  // Der eine Name, den die ganze App benutzt - 23 Aufrufstellen haengen daran.
  // Reihenfolge mit Absicht: der eingetragene Name schlaegt alles, dann der griechische
  // Buchstabe, und erst wenn beides fehlt der BLE-Geraetename. Vorher stand der Geraetename
  // vorn, und in einer Rundenuebersicht sagte "Auto a1b2c3" nichts darueber, welches Auto
  // auf dem Tisch das war.
  function garageLabel(car) {
    if (car.alias) return car.alias;
    if (car.tag) return car.tag;
    return car.device.name || ('Auto ' + String(car.device.id).slice(0, 6));
  }

  // Farbpunkt fuer Listen, in denen die Farbe nur Anzeige und nicht Bedienung ist.
  function carDot(car) {
    if (!car || !car.device) return '';
    return '<span class="car-dot" style="background:' + carColor(car).hex + '"></span>';
  }

  // One write path for every non-player purpose: ghost driving and the identify blink.
  // Same single-writer discipline as the player car, just per car.
  // ---- Messung der Querablage ----
  // Eigener Sendetakt, absichtlich neben dem Ghost-Fahrer: der regelt Tempo und Linie, und
  // beides wuerde die Messung verwischen. Hier geht fuer die Dauer einer Stufe genau ein
  // Wertepaar hinaus - festes Gas, fester Lenkanteil - damit der einzige Unterschied
  // zwischen zwei Stufen der Lenkanteil ist.
  const lat = { on: false, car: null, steer: 0, dir: 1, timer: null, stepAt: 0,
                tiles: 0, lastCount: null, step: 0, rows: [] };

  // Der Deckel, wie er GERADE gilt, und woher er kommt. Ohne diese Anzeige ist nach einer
  // Messung nicht zu sehen, dass sie etwas geaendert hat - und dann wirkt sie wie eine
  // Fleissaufgabe ohne Folge.
  function latCapRender() {
    const el = $('lat-cap');
    if (!el) return;
    const cap = learnSteerCap();
    el.textContent = cap.toFixed(2) + ' (' + Math.round(cap * 127) + ' von 127, '
      + (cap * 45).toFixed(1) + '\u00b0)';
    const zeilen = (lat.rows || []);
    const gekippt = zeilen.find(r => !r.ok);
    const src = $('lat-cap-src');
    if (src) {
      // Durch t(), weil der Text hier ENTSTEHT: der Knoten-Uebersetzer findet nur, was in
      // der Vorlage steht. Der Messwert wird angehaengt und nicht eingesetzt - ein
      // Woerterbuchschluessel mit einer Zahl darin waere fuer jede Zahl ein eigener.
      src.textContent = gekippt
        ? t('gemessen: gekippt bei') + ' ' + gekippt.steer.toFixed(2) + ' \u2013 '
          + t('der Deckel ist die H\u00e4lfte davon')
        : zeilen.length
          ? t('gemessen: nie gekippt \u2013 der Deckel ist der h\u00f6chste gehaltene Wert')
          : t('gesch\u00e4tzt, noch nichts gemessen');
    }
  }

  function latRender() {
    latCapRender();
    $('lat-now').textContent = (lat.steer * lat.dir).toFixed(2);
    $('lat-raw').textContent = Math.round(lat.steer * lat.dir * 127);
    $('lat-step').textContent = lat.on ? String(lat.step) : '\u2013';
    $('lat-tiles').textContent = lat.tiles;
    if (!lat.rows.length) {
      $('lat-rows').innerHTML = '<tr><td colspan="4" class="muted">noch nichts gemessen</td></tr>';
      return;
    }
    $('lat-rows').innerHTML = lat.rows.map(r =>
      '<tr><td>' + r.steer.toFixed(2) + '</td><td>' + Math.round(r.steer * 127) + '</td>'
      + '<td>' + r.tiles + '</td>'
      + '<td' + (r.ok ? '' : ' class="cm-new"') + '>' + (r.ok ? 'hielt' : 'RUNTER') + '</td></tr>'
    ).join('');
  }

  function latStop(why) {
    if (lat.timer) { clearInterval(lat.timer); lat.timer = null; }
    lat.on = false;
    $('lat-start').textContent = 'Messung starten';
    $('lat-start').classList.remove('warn');
    if (lat.car) writeToCar(lat.car, 0, 0, trackModeBit() | LIGHT_HEAD);
    latRender();
    if (why) log('Querablage-Messung beendet: ' + why, 'info');
  }

  // Eine Stufe abschliessen und die naechste beginnen. ok=false heisst: hier ist es
  // gekippt, und dann ist die Messung fertig - weiter zu erhoehen wuerde nur bestaetigen,
  // was schon feststeht.
  function latCommit(ok) {
    if (!lat.on) return;
    lat.rows.push({ steer: lat.steer * lat.dir, tiles: lat.tiles, ok });
    if (!ok) {
      const held = lat.rows.filter(r => r.ok);
      const last = held.length ? held[held.length - 1].steer : 0;
      log('Querablage: gekippt bei ' + (lat.steer * lat.dir).toFixed(2) + ' ('
          + Math.round(lat.steer * 127) + ' von 127). Letzter haltender Wert '
          + last.toFixed(2) + '.', 'err');
      showHudToast('KIPPT BEI ' + (lat.steer * lat.dir).toFixed(2));
      latStop('Bahn verlassen');
      return;
    }
    lat.step++;
    lat.steer = Math.min(1, lat.steer + parseFloat($('lat-inc').value));
    lat.tiles = 0;
    lat.stepAt = rennZeitJetzt();
    latRender();
    if (lat.steer >= 1) latStop('voller Lenkausschlag erreicht, ohne dass es kippte');
  }

  function latTick() {
    if (rennPauseAktiv()) return;
    if (!lat.on || !lat.car) return;
    // Aus der Garage entfernt oder getrennt - dann ist die Messung ungueltig, nicht
    // stillschweigend zu Ende.
    if (!garage.includes(lat.car) || !lat.car.rx) { latStop('Auto nicht mehr verbunden'); return; }
    const hold = parseInt($('lat-hold').value, 10);
    if (rennZeitJetzt() - lat.stepAt >= hold) { latCommit(true); return; }
    writeToCar(lat.car, lat.steer * lat.dir, parseFloat($('lat-throttle').value),
               trackModeBit() | LIGHT_HEAD);
  }

  // Aus dem Meldungsstrom: Kacheln zaehlen und den Abgang erkennen.
  function latNotify(car, b) {
    if (!lat.on || car !== lat.car) return;
    if (lat.lastCount !== null && b[11] !== lat.lastCount) { lat.tiles++; latRender(); }
    lat.lastCount = b[11];
    if (b[12] === TILE_OFFTRACK) latCommit(false);
  }

  async function writeToCar(car, steer, throttle, lightBits, modeBytes) {
    if (rennPauseAktiv()) {
      steer = 0; throttle = 0; lightBits = (lightBits || 0) | LIGHT_BRAKE;
      if (car.rx && !car.testSenke) {
        await funkSchreiben(car.rx, buildCommandPacket(0, 0, lightBits), null);
        return;
      }
    }
    // EINE SENKE FUER DEN PRUEFLAUF. Ohne sie ist nicht pruefbar, WAS hinausgeht - nur, was
    // eine Funktion sich vorgenommen hat. Genau dort lag der Fehler beim Zieleinlauf: die
    // Seite war zugeteilt und landete im Gas-Platz. Ein Prueflauf, der die Zuteilung liest,
    // haette das nicht gesehen.
    if (car.testSenke) {
      car.testSenke.push({ steer, throttle, lightBits });
      return;
    }
    if (!car.rx) return;
    // v1.1.45: waehrend das Auto neu verbunden wird, nicht schreiben. Die Schreibversuche ins Leere liessen die
    // Bruecke den schnellen Weg (OmegaBle) fuer bis zu 10 Minuten sperren - die gemeldete Verzoegerung nach
    // einem Neuverbinden. Das Fahrerauto prueft das schon in funkSchreiben.
    if (car.rx.verbindungWeg) return;
    // Das FAHRERAUTO geht durch dasselbe Schloss wie der Sendetakt (20-protocol.js): Blinken,
    // Stopp und Latenzprobe schrieben sonst neben dem Takt her ans selbe Merkmal - genau die
    // Ueberlappung, bei der das Plugin der App eine Antwort verliert (v0.8.41).
    // v0.9.28: auch Spieler 2 und 3 ueber funkSchreiben - dort ERSETZT ein neuer Befehl den
    // wartenden, statt verworfen zu werden (der Ghost-Weg unten verwirft, solange einer
    // unterwegs ist). Auf dem Rueckfallweg ohne OmegaBle hiess das bisher: jedes zweite
    // Lenkpaket von Auto 2 fiel weg, und die Eingabe kam einen Takt spaeter an.
    if (car === playerCar || (typeof spielerNrVon === 'function' && spielerNrVon(car) >= 2)) {
      const pkt = buildCommandPacket(steer, throttle, lightBits, modeBytes,
                                     typeof lichtSchadenVon === 'function' ? lichtSchadenVon(car) : undefined);
      recWrite(pkt, garageLabel(car));
      await funkSchreiben(car.rx, pkt, null);
      return;
    }
    // WACHHUND: haengt ein Schreibvorgang laenger als FUNK_HAENGT_MS, gilt er als verloren -
    // sonst stuende dieses Auto (Spieler 2, Ghost) fuer immer still.
    // v2.0.58: Exakt auf den bewaehrten v1.9.91-BLE-Stand zurueckgesetzt (keine heuristischen NPC-Prioritaets-
    // Ausnahmen an writeInFlight / npcSendeAbstand vorbei - diese ueberlasteten bei 2 menschlichen Spielern +
    // MAX/schnellen NPCs den BLE-Adapter und verzoegerten Kurven-/Haarnadelpakete).
    const jetzt = performance.now();
    if (car.writeInFlight && jetzt - (car.writeSeit || 0) < FUNK_HAENGT_MS) {
      // BESTELLT: Latenz (Stabilitaet und geringe Latenz auf 100-EUR-Handys, 2 Spieler + 2 NPCs).
      // Korrektur nach 1.2.66: 1.2.50 liess Einpark-/Haltefolgen (randHalt) und den Zieleinlauf
      // (finish) hier IMMER durch. Folge: jeder Takt reihte ein Paket in funkSchreiben() ein,
      // das Auto schrieb Rueckenan-Ruecken und belegte den Funk auch dann, wenn sich nichts
      // aenderte - und das finally unten setzte writeInFlight=false, sobald funkSchreiben() den
      // Befehl nur eingereiht hatte, waehrend das vorige Paket noch unterwegs war (danach lief
      // jeder Takt am Verwerfen vorbei). Jetzt: durchgereicht wird nur ein GEAENDERTER Befehl
      // (andere Bytes fuer Lenkung/Gas/Licht als das zuletzt gesendete oder eingereihte Paket)
      // oder ein Phasenwechsel der Folge - die ~100-ms-Impulse gehen also nicht verloren. Sonst
      // wird wie immer verworfen. Durchgereicht wird OHNE writeInFlight/writeGen anzufassen:
      // funkSchreiben() legt das Paket in den einen Warteplatz (ersetzt dort ein aelteres), und
      // der laufende Aufruf sendet es im selben Durchgang - erst danach faellt writeInFlight.
      const g = car.ghost;
      const folge = g && (g.randHalt || g.finish);
      if (!folge || car.testSenke) return;
      const phase = (g.randHalt ? 'r:' : 'f:') + folge.phase;
      const pktNeu = buildCommandPacket(steer, throttle, lightBits, modeBytes,
                                        typeof lichtSchadenVon === 'function' ? lichtSchadenVon(car) : undefined);
      if (phase === car.letztePhase && funkPaketGleich(pktNeu, car.letztesPaket)) return;
      car.letztePhase = phase;
      car.letztesPaket = pktNeu;
      car.letzterBefehl = [steer, throttle, lightBits];
      car.letzterBefehlAt = jetzt;
      car.funkDurchgereicht = (car.funkDurchgereicht || 0) + 1;
      recWrite(pktNeu, garageLabel(car));
      funkSchreiben(car.rx, pktNeu, null).catch(() => { car.writeErrors = (car.writeErrors || 0) + 1; });
      return;
    }
    // v1.1.24 FUNKLAST: GEMELDET "Mit einem NPC klappt es gut" - mit mehreren nicht (Autos halten nicht,
    // fahren chaotisch, das eigene Auto reagiert nicht). Jedes fahrende Auto schrieb alle 45 ms, mit vier
    // NPCs und dem Fahrer ~110 Pakete/s ueber einen Bluetooth-Adapter; er war belegt, wiederholte und
    // verwarf (1.1.16: 4K geschrieben, 2,4K wiederholt, 1,2K verworfen) - auch die Pakete des Fahrers.
    // Jetzt teilen sich die NPCs ein festes Budget (npcSendeAbstand): ab dem zweiten NPC schreibt jeder
    // seltener, ein unveraenderter Befehl noch seltener. Ein Wechsel auf Gas 0 (Halt) geht immer sofort.
    // Einpark- und Haltefolgen (randHalt) und der Zieleinlauf (finish) bleiben im vollen Takt: ihre
    // Lenkimpulse und Bremsphasen dauern nur ~100 ms.
    if (car.ghost && car.ghost.running && car.role !== 'player' && !car.ghost.randHalt && !car.ghost.finish) {
      const abstand = npcSendeAbstand();
      const gleich = car.letzterBefehl && car.letzterBefehl[0] === steer && car.letzterBefehl[1] === throttle
                     && car.letzterBefehl[2] === lightBits;
      const halt = throttle === 0 && car.letzterBefehl && car.letzterBefehl[1] !== 0;
      const seit = jetzt - (car.letzterBefehlAt || 0);
      if (!halt && seit < (gleich ? Math.max(abstand, NPC_GLEICH_MS) : abstand)) return;
    }
    car.letzterBefehl = [steer, throttle, lightBits];
    car.letzterBefehlAt = jetzt;
    const gen = (car.writeGen || 0) + 1;
    car.writeGen = gen;
    car.writeInFlight = true;
    car.writeSeit = jetzt;
    try {
      // Der Lampenschaden DIESES Autos. Fuer einen Ghost ist das "keiner" - bis v0.6.46
      // erbte er den Schaden des Fahrerautos, und seine Scheinwerfer flackerten mit.
      const pkt = buildCommandPacket(steer, throttle, lightBits, modeBytes,
                                     typeof lichtSchadenVon === 'function'
                                       ? lichtSchadenVon(car) : undefined);
      // Fuer den Vergleich oben (Durchreichen nur bei geaendertem Befehl/Phasenwechsel).
      car.letztesPaket = pkt;
      car.letztePhase = car.ghost && (car.ghost.randHalt || car.ghost.finish)
        ? (car.ghost.randHalt ? 'r:' : 'f:') + (car.ghost.randHalt || car.ghost.finish).phase : null;
      recWrite(pkt, garageLabel(car));
      await funkSchreiben(car.rx, pkt, null);
    } catch (err) {
      // A disconnect mid-drive is normal; do not spam the log from a 22 Hz loop.
      car.writeErrors = (car.writeErrors || 0) + 1;
    } finally {
      if (car.writeGen === gen) car.writeInFlight = false;
    }
  }

  // Zwei Steuerpakete byteweise gleich? (Durchreichen in writeToCar nur bei einer Aenderung.)
  function funkPaketGleich(a, b) {
    if (!a || !b) return false;
    const x = a instanceof Uint8Array ? a : new Uint8Array(a.buffer || a);
    const y = b instanceof Uint8Array ? b : new Uint8Array(b.buffer || b);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  // Identify: blink the headlights of ONE car so it can be matched to its row.
  // ---- AKKU-WARNBLINKEN NUR UEBER DIE LICHTER (v0.9.87) -----------------------------
  // blinkCar() schickt zehn Pakete mit Gas 0 und Lenkung 0 - fuer einen fahrenden Ghost oder
  // Spieler 2/3 hiess das: mitten im Rennen kurz ohne Gas und ohne Spur, also Abflug. Jetzt
  // setzt die Warnung nur ein Zeitfenster, und der normale Sendeweg schaltet darin die
  // Lichter im 150-ms-Takt aus. Nur ein Auto, das gerade nichts faehrt, blinkt wie bisher.
  // Sendebudget der NPCs: zusammen etwa NPC_BUDGET_PRO_S Pakete je Sekunde, einer allein im vollen Takt.
  const NPC_BUDGET_PRO_S = 30, NPC_GLEICH_MS = 200;
  let npcZahlCache = { at: 0, n: 0 };
  function npcSendeAbstand() {
    const jetzt = performance.now();
    if (jetzt - npcZahlCache.at > 500) {
      const npcN = garage.filter((c) => c.rx && !c.rx.verbindungWeg && c.ghost && c.ghost.running && !/^player\d?$/.test(c.role || '')).length;
      const spN = garage.filter((c) => c && !c.sim && c.rx && !c.rx.verbindungWeg && /^player\d?$/.test(c.role || '')).length;
      npcZahlCache = { at: jetzt, n: npcN, sp: spN };
    }
    const n = npcZahlCache.n;
    const sp = npcZahlCache.sp || 0;
    // v2.1.60: Bei 1-2 menschlichen Spielern exakt bewaehrtes Budget (30/s); erst ab 3-4 gleichzeitigen
    // Spielern das NPC-Sendebudget sanft senken, damit die BLE-Funkzeit der Spieler stabil bleibt.
    if (sp < 3) {
      return n <= 1 ? 0 : Math.max(CONTROL_SEND_INTERVAL_MS, Math.round(1000 * n / NPC_BUDGET_PRO_S)) - 5;
    }
    const budget = Math.max(12, NPC_BUDGET_PRO_S - (sp - 2) * 8);
    return n <= 0 ? 0 : Math.max(CONTROL_SEND_INTERVAL_MS, Math.round(1000 * n / budget)) - 5;
  }
  const AKKU_BLINK_MS = 150, AKKU_BLINK_PHASEN = 10;
  function akkuBlinken(car) {
    if (!car) return;
    const faehrt = (car.role === 'ghost' && car.ghost && car.ghost.running)
      || (typeof spielerNrVon === 'function' && spielerNrVon(car) >= 2);
    if (faehrt) car.akkuBlinkBis = rennZeitJetzt() + AKKU_BLINK_MS * AKKU_BLINK_PHASEN;
    else blinkCar(car);
  }
  function akkuBlinkAus(car, now) {
    if (!car || !car.akkuBlinkBis || now >= car.akkuBlinkBis) return false;
    return Math.floor((car.akkuBlinkBis - now) / AKKU_BLINK_MS) % 2 === 1;
  }
  function blinkCar(car) {
    if (car.blinking) return;
    car.blinking = true;
    let n = 0;
    const iv = setInterval(() => {
      const on = n % 2 === 0;
      writeToCar(car, 0, 0, trackModeBit() | (on ? LIGHT_HEAD : 0));
      if (++n >= 10) {
        clearInterval(iv);
        car.blinking = false;
        writeToCar(car, 0, 0, trackModeBit() | LIGHT_HEAD);
        renderGarage();
      }
      renderGarage();
    }, 150);
  }

  // ROLLENNAMEN, und 'player2' ist der vierte. Dass er 'player2' heisst und nicht
  // 'player_2' oder 'spieler2', hat einen Grund: er wird in `chc.cars.v1` gespeichert
  // (97-sessions.js schreibt car.role mit), und ein umbenannter Rollenname wuerde jede
  // gespeicherte Garage einer aelteren Fassung ungueltig machen. Also: englisch wie die
  // drei anderen, und ab jetzt fest.
  // v2.0.47: Merkt, ob der Mehrspieler-Modus nur automatisch beim Durchblaettern der
  // Rollen ueber "Spieler 2..4" eingeschaltet wurde (nicht manuell in Optionen -> 2 Spieler).
  // Sobald kein Auto mehr Spieler 2..4 traegt, schaltet der Modus automatisch wieder aus,
  // damit weder padNativ noch die aktive Pad-Auswahl nach einem Autowechsel verstellt bleiben.
  let zweiSpielerAutoAn = false;
  function setCarRole(car, role) {
    const warPlayerCar = playerCar;
    if (role === 'player') {
      // Exactly one player. Anything that was the player falls back to no role rather than
      // silently becoming a ghost.
      garage.forEach(c => {
        if (c !== car && c.role === 'player') {
          c.role = 'none';
          c.ghost = null;
          c.modeBytes = null;
          c.railLight = null;
          if (c.rx) writeToCar(c, 0, 0, trackModeBit() | LIGHT_HEAD);
          carRolleMerken(c);
        }
      });
      playerCar = car;
    } else if (playerCar === car) {
      playerCar = null;
    }
    // Und dasselbe fuer Auto 2. Die beiden Rollen sind GEGENSEITIG ausschliessend: ein
    // Auto, das zugleich Auto 1 und Auto 2 waere, bekaeme im selben Herzschlag zwei
    // Pakete mit verschiedenem Gas - genau das Stottern, das der eine Herzschlag
    // beseitigt hat.
    //
    // ---- DER KNOPF SCHALTET DEN MODUS SELBST EIN --------------------------------------
    //
    // GEMELDET: "Es werden 2 Autos und 2 Controller erkannt, aber nur eins funktioniert.
    // In der Garage muesste ich doch beim zweiten Auto 'Spieler 2' angeben koennen? Ich
    // kann aber nur eins zum Steuern auswaehlen."
    //
    // Und das war genau so gebaut: der vierte Knopf erschien nur, wenn der Schalter in
    // einem ANDEREN Reiter schon an war. Wer in der Garage anfaengt - und dort faengt
    // jeder an, dort stehen die Autos -, sieht drei Knoepfe und schliesst daraus, dass es
    // den Modus nicht gibt. Die Kachel machte es schlimmer: sie zeigt "2 Controller
    // erkannt" auch bei abgeschaltetem Modus, das liest sich wie "fertig".
    //
    // Zwei Aenderungen, und beide gehen in dieselbe Richtung - die Reihenfolge darf keine
    // Rolle spielen: der Knopf ist jetzt IMMER da, und wer ihn drueckt, schaltet damit den
    // Modus ein. Nichts Verstecktes: es wird gemeldet und ins Band geschrieben, und das
    // Kaestchen in den Optionen geht mit (siehe zweiSpielerSetzen in 50-drive.js).
    const zNeu = zusatzPlatzVonRolle(role);
    if (zNeu && !zweiSpieler) {
      zweiSpielerAutoAn = true;
      if (typeof zweiSpielerSetzen === 'function') zweiSpielerSetzen(true);
      showHudToast(t('MEHRSPIELER-MODUS AN'));
      log('Mehrspieler-Modus eingeschaltet, weil eine Rolle "Spieler ' + zNeu.nr + '" vergeben wurde.',
          'info');
    }
    // Jeder Zusatzplatz, der dieses Auto bisher fuhr und es jetzt nicht mehr faehrt, gibt es
    // frei - mit einem letzten Paket "steh", wie bisher bei Auto 2.
    for (const z of zusatzPlaetze()) {
      if (z.car === car && z !== zNeu) {
        z.car = null; z.steer = 0; z.throttle = 0;
        writeToCar(car, 0, 0, trackModeBit() | (z.licht ? LIGHT_HEAD : 0));
        if (z.nr >= 3 && typeof stimmeStoppenVon === 'function') stimmeStoppenVon(z);
      }
    }
    if (zNeu) {
      garage.forEach(c => {
        if (c !== car && c.role === role) {
          c.role = 'none';
          c.ghost = null;
          c.modeBytes = null;
          c.railLight = null;
          if (c.rx) writeToCar(c, 0, 0, trackModeBit() | LIGHT_HEAD);
          carRolleMerken(c);
        }
      });
      zNeu.car = car;
    }
    car.role = role;
    if (role !== 'ghost') {
      stopGhost(car);
      // (Auch der Challenger beginnt ohne Ghost-Zustand; startGhost legt ihn beim Start an.)
      // v0.9.87 GEMELDET: "Wenn ein Auto ein Ghost war und danach gesteuert wird, lenkt es
      // von alleine." stopGhost haelt nur an; der volle Ghost-Zustand blieb am Auto, und mit
      // ihm die Spur-Bytes (modeBytes) und das Leitplanken-Licht. spielerOrt() erkennt einen
      // Ghost-Zustand nicht als Ortungssatz und kehrte frueh zurueck - die alten Bytes gingen
      // weiter hinaus und das Auto hielt sich selbst in der Spur. Jetzt alles weg; ein
      // Fahrerauto bekommt seinen Ortungssatz beim naechsten Takt neu.
      car.ghost = null;
      car.modeBytes = null;
      car.railLight = null;
      car.parked = null;
    }
    // v2.0.47: Wurde Mehrspieler nur beim Durchschalten ueber Spieler 2..4 eingeschaltet und
    // traegt jetzt kein Auto mehr eine Zusatzspieler-Rolle, wieder sauber abschalten.
    if (zweiSpieler && zweiSpielerAutoAn && !zusatzPlaetze().some((z) => z.car)) {
      zweiSpielerAutoAn = false;
      if (typeof zweiSpielerSetzen === 'function') zweiSpielerSetzen(false);
    }
    // v2.0.47: Beim Wechsel des gesteuerten Autos (Spieler 1) Boxen-Sensorstatus und haengende
    // Pad-Sperren sauber zuruecksetzen sowie Pad-Pollschleife und Motorton absichern.
    if (playerCar !== warPlayerCar) {
      if (typeof dashBoxZuruecksetzen === 'function') dashBoxZuruecksetzen();
      if (typeof rennPauseAktiv === 'function' && !rennPauseAktiv() && typeof rennPause !== 'undefined') {
        rennPause.gasWarten[1] = false;
        rennPause.inputWarten.delete(SRC.PAD);
        rennPause.steerWarten.delete(SRC.PAD);
      }
      if (typeof releaseInput === 'function') { releaseInput(SRC.PAD); releaseInput(SRC.TOUCH); }
      if (!padLoopRunning && navigator.getGamepads && Array.from(navigator.getGamepads()).some(Boolean)) {
        startPadLoop();
      }
      if (typeof echtTonAnwenden === 'function') { try { echtTonAnwenden(); } catch (e) { /* egal */ } }
    }
    // v1.0.25: ein geparktes Safety Car steht dunkel.
    if (role === 'safetycar' && typeof safetyCarLichtAus === 'function') safetyCarLichtAus(car);
    carRolleMerken(car);
    renderGarage();
    const name = role === 'player' ? 'Spieler 1' : zNeu ? 'Spieler ' + zNeu.nr
               : role === 'ghost' ? 'NPC' : role === 'online' ? 'Online-Gegner' : role === 'challenger' ? 'Challenger' : role === 'safetycar' ? 'Safety Car' : role === 'reinig' ? 'Reinigungsfahrzeug' : 'keine';
    log(`${garageLabel(car)}: Rolle ${name}`, 'info');
    // Latenz (WIP): die Funkprioritaet folgt der Rolle - entprellt und nur, solange nichts faehrt.
    if (typeof funkPrioRolleGeaendert === 'function') funkPrioRolleGeaendert();
    // v2.1.55: Touch-Cockpit-Schirm (3. Seite) sofort nach Rollenwechsel aktualisieren.
    if (typeof cockpitTouchSchirmAktualisieren === 'function') cockpitTouchSchirmAktualisieren();
  }

  // ---- Karten der Garage: Rollen, aufgeklappte Zeile, Fotos -------------------------
  const GAR_ROLLEN = [
    { id: 'player', name: 'Spieler 1', kurz: 'SPIELER 1' },
    { id: 'player2', name: 'Spieler 2', kurz: 'SPIELER 2' },
    { id: 'player3', name: 'Spieler 3', kurz: 'SPIELER 3' },
    { id: 'player4', name: 'Spieler 4', kurz: 'SPIELER 4' },
    // v1.0 BESTELLT: "Safetycar-Funktion (experimentell): neben 'Ghost' kann ich Safetycar
    // einstellen." Hoechstens eines - wie die Spielerrollen. Vor "Ghost", damit der Pfeil von
    // Ghost wie bisher zu "Aus" fuehrt.
    { id: 'safetycar', name: 'Safety Car', kurz: 'SAFETY CAR' },
    // v1.0.45 BESTELLT: "Reinigungsfahrzeug (WIP) Modus in Garage, geht nur bei Fahren auf
    // Fahrbahn." Es faehrt eine Reinigungsrunde (Start/Ziel, dann mittig, links, rechts).
    { id: 'reinig', name: 'Reinigungsfahrzeug (WIP)', kurz: 'REINIGUNG' },
    // v1.8.166 BESTELLT: Online-Gegner faehrt als eigenes physisches Auto auf der Matte (97e-echt-online.js).
    // Vor "Ghost", damit der Pfeil von Ghost wie bisher zu "Aus" fuehrt.
    { id: 'online', name: 'Online-Gegner (WIP)', kurz: 'ONLINE' },
    // v1.0.28: keine eigene Rolle "Challenger" mehr. BESTELLT: "Challenger und NPC
    // zusammenlegen, beim Time Attack gelten alle NPCs als Challenger" (90d-challenger.js).
    // Eine gemerkte Rolle 'challenger' ist damit nicht mehr frei und wird beim Verbinden NPC.
    { id: 'ghost', name: 'NPC', kurz: 'NPC' },
    { id: 'none', name: 'Aus', kurz: 'AUS' },
  ];
  // v1.0.21 BESTELLT: Safety Car (und der kommende Challenger) "sollten nur fuer Fahren auf
  // Bahn existieren" - beide fahren mit Spur-Bytes, im Ausdruck-Modus haelt sich kein Auto
  // selbst auf der Bahn. v1.8.166: ebenso Online-Gegner (braucht Kachelzaehler und Leitplanke).
  const BAHN_ROLLEN = ['safetycar', 'reinig', 'online'];
  // Die Rollen, die dieses Auto bekommen darf: Spieler-Rollen nur, wenn kein ANDERES Auto sie hat.
  function garRollenFrei(car) {
    return GAR_ROLLEN.filter((r) => (!/^player\d?$|^safetycar$|^reinig$/.test(r.id)
      || !garage.some((c) => c !== car && c.role === r.id))
      && (trackMode === 'on' || BAHN_ROLLEN.indexOf(r.id) < 0 || (car && car.role === r.id)));
  }
  // Beim Wechsel in den Ausdruck-Modus: Bahn-Rollen auf "Aus" (gerufen aus applyScanMode).
  function bahnRollenPruefen() {
    if (trackMode === 'on') return 0;
    let n = 0;
    garage.forEach((c) => {
      if (BAHN_ROLLEN.indexOf(c.role) >= 0) {
        // v1.9.32: der Lokale Zwilling behaelt seine Rolle, er steht im Ausdruck-Modus nur still (eoZwillingAktiv, 97e) und
        // faehrt nach dem Zurueckschalten ohne neue Zuweisung weiter.
        if (c.role === 'online') return;
        const name = (GAR_ROLLEN.find((r) => r.id === c.role) || {}).name || c.role;
        setCarRole(c, 'none');
        log(garageLabel(c) + ': ' + name + ' gibt es nur auf der Bahn, Rolle jetzt Aus.', 'info');
        n++;
      }
    });
    if (n) showHudToast(t('Safety Car, Reinigungsfahrzeug und Challenger gibt es nur auf der Bahn'));
    return n;
  }
  let garAufAuto = null;
  // v1.1.3 BESTELLT: "Wenn ich virtuell klicke, dann sollen rechts noch Optionen kommen." true = rechts
  // stehen die Optionen der virtuellen Fahrt (60d-virtuell.js) statt eines Autos.
  let garVirtuellAuf = false;
  // v1.5 (WIP): rechts die Optionen der Onboard-Kamera (75-onboard.js) statt eines Autos.
  let garKameraAuf = false;
  let garFotoFuer = null;
  function garageFarbeSetzen(car, id) {
    car.colorId = id;
    car.farbeGewaehlt = true;
    carRemember(car);
    renderGarage();
    renderRaceGrid();
  }
  // Eine Wertzeile im Stil der Menues: Beschriftung .... < Wert >
  // v0.10.5 BESTELLT: "In der Garage Akkustand je Auto anzeigen." Geglaettet (akkuGlaetten),
  // dazu der kleinste je gemeldete Rohwert - mit ihm laesst sich AKKU_LEER nachmessen.
  function garAkkuText(car) {
    if (car.battery === null || car.battery === undefined || typeof batteryPercent !== 'function') return '';
    const p = batteryPercent(car.battery);
    return ' &middot; <span class="gar-akku' + (p < 25 ? ' knapp' : '') + '">' + t('Akku') + ' ' + akkuAnzeige(car.battery, true).replace('\u00a0', '&nbsp;')
      + (car.akkuMinRoh !== undefined ? ' (min ' + car.akkuMinRoh + ')' : '') + '</span>';
  }
  function garWertZeile(titel, wert, zurueck, vor, extra) {
    const z = document.createElement('div');
    // Optionszeile mit einem versteckten Schieber von -1 bis 1 (v0.9.12): so verstellt das
    // Steuerkreuz den Wert mit links/rechts wie in jeder anderen Optionenliste
    // (menuNavAdjust), ohne dass die Menuefuehrung die Garage eigens kennen muss.
    z.className = 'opt-row gk-zeile';
    z.innerHTML = '<span class="gk-l"></span><span class="gk-w"><button type="button" data-d="-1" aria-label="weniger">&#9664;</button>'
      + '<b></b><button type="button" data-d="1" aria-label="mehr">&#9654;</button></span>';
    z.querySelector('.gk-l').textContent = titel;
    z.querySelector('b').textContent = wert;
    z.querySelector('[data-d="-1"]').onclick = (e) => { e.stopPropagation(); zurueck(); };
    z.querySelector('[data-d="1"]').onclick = (e) => { e.stopPropagation(); vor(); };
    if (extra) z.querySelector('.gk-w').appendChild(extra);
    const rg = document.createElement('input');
    rg.type = 'range'; rg.min = '-1'; rg.max = '1'; rg.step = '1'; rg.value = '0';
    rg.hidden = true; rg.className = 'gk-pad'; rg.setAttribute('data-preset-skip', ''); rg.tabIndex = -1;
    rg.addEventListener('input', () => { const v = +rg.value; rg.value = '0'; if (v > 0) vor(); else if (v < 0) zurueck(); });
    z.appendChild(rg);
    return z;
  }
  // BESTELLT: "baue ghost presets, die dann statt den 55% gewaehlt werden in der garage:
  // mittel (so wie aktuell), schnell (...60%), und einfach (...50%)". Statt einer feinen
  // Prozentzahl waehlt man je Ghost eine von drei Stufen. v0.9.56: die Stufe aendert nur das
  // GERADENTEMPO (45/55/65 %); in der Kurve und Haarnadel gilt immer das Mittel-Tempo. Die
  // Werte sind relativ zur Vorgabe aus den Optionen (ghostCfg.speed): Mittel folgt ihr,
  // Einfach und Schnell skalieren sie. Der Reset-Knopf stellt Mittel wieder her.
  // v0.9.64: die Spannweite groesser - 45/55/65 %, damit die Stufen deutlicher zu hoeren sind.
  const GHOST_TEMPO_STUFEN = [
    { label: 'einfach', speed: 0.45 },
    { label: 'mittel',  speed: 0.55 },
    { label: 'schnell', speed: 0.65 },
    // v1.1.42 (WIP): MAX - eigenes Tempoprofil aus den Reglern im NPC-Menue (ghostMaxTempo). speed ist nur
    // die Anzeige (Geradentempo); die Migration alter Werte (ghostStufeAusSpeed) ueberspringt die Stufe.
    { label: 'MAX', speed: 1.0, max: true },
  ];
  const GHOST_STUFE_MAX = 3;
  function garageAufZeile(car) {
    const box = document.createElement('div');
    box.className = 'gk-aufzeile';
    const f = carColor(car);
    const fi = CAR_COLORS.findIndex((c) => c.id === f.id);
    const farbe = (d) => garageFarbeSetzen(car, CAR_COLORS[(fi + d + CAR_COLORS.length) % CAR_COLORS.length].id);
    box.appendChild(garWertZeile('Farbe ' + garageLabel(car), f.name, () => farbe(-1), () => farbe(1)));
    box.appendChild(garWertZeile('Marke / Modell', t(carModellName(car.modellId)),
      () => garageModellWechsel(car, -1), () => garageModellWechsel(car, 1)));
    if (car.role === 'online') {
      const info = document.createElement('div');
      info.className = 'opt-row gk-zeile';
      info.innerHTML = `<span class="gk-l">${t('Online-Gegner')} <span class="wip-tag">WIP</span></span>`
        + `<span class="muted" style="font-size:12px" data-i18n-skip>${typeof eoGarageStatus === 'function' ? eoGarageStatus(car) : ''}</span>`;
      box.appendChild(info);
    }
    if (car.role === 'ghost') {
      const st = GHOST_TEMPO_STUFEN;
      let stufe = (car.ghostStufe === undefined || car.ghostStufe === null)
        ? 1 : car.ghostStufe;
      const tempo = (d) => {
        stufe = (stufe + d + st.length) % st.length;
        car.ghostStufe = stufe;
        carRolleMerken(car);
        renderGarage();
      };
      const rst = document.createElement('button');
      rst.type = 'button';
      rst.className = 'gar-speed-reset';
      rst.innerHTML = '&#8635;';
      rst.title = 'Zurueck auf Mittel (Vorgabe)';
      rst.onclick = (e) => {
        e.stopPropagation();
        car.ghostStufe = 1;
        carRolleMerken(car);
        showHudToast(garageLabel(car).toUpperCase() + ' TEMPO: MITTEL');
        renderGarage();
      };
      const stufeS = st[stufe];
      const anzeige = t(stufeS.label) + ' \u00b7 ' + Math.round(stufeS.speed * 100) + ' %';
      // v1.1.42: MAX zeigt sein Geradentempo aus dem NPC-Menue und traegt das WIP-Zeichen.
      const tz = garWertZeile('NPC-Tempo', stufeS.max ? 'MAX ' + Math.round((ghostCfg.maxGerade || 1) * 100) + ' %' : anzeige,
                              () => tempo(-1), () => tempo(1), rst);
      if (stufeS.max) tz.querySelector('b').insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
      box.appendChild(tz);
      // v0.9.64: Ghost-Sound je Auto (der Schalter in Optionen -> Ton bleibt der Hauptschalter;
      // hier ist es das einzelne Auto). Ein Klick toggelt an/aus, wie links/rechts in der Zeile.
      // v0.9.87: Die Zeile zeigt, was zu HOEREN ist - Hauptschalter UND Auto. Vorher stand
      // "An", waehrend der Hauptschalter (ab Werk aus) alles stumm hielt, und ein Klick
      // aenderte daran nichts. Anschalten hier schaltet den Hauptschalter mit an.
      const hauptSchalter = $('ghost-sound');
      const hoerbar = !!(hauptSchalter && hauptSchalter.checked) && car.ghostSound !== false;
      const soundUmschalten = () => {
        const neu = !hoerbar;
        car.ghostSound = neu;
        carRolleMerken(car);
        if (neu && hauptSchalter && !hauptSchalter.checked) {
          hauptSchalter.checked = true;
          hauptSchalter.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (neu) { if (typeof ghostStimmeStarten === 'function') ghostStimmeStarten(car); }
        else if (typeof ghostStimmeStoppen === 'function') ghostStimmeStoppen(car);
        renderGarage();
      };
      box.appendChild(garWertZeile('NPC-Sound', t(hoerbar ? 'An' : 'Aus'),
        soundUmschalten, soundUmschalten));
      // v1.0.22 BESTELLT: "Lass mich den Motorensound von Ghosts einstellen." Je NPC; "Vorgabe"
      // nimmt die Einstellung aus Optionen -> Ton.
      if (typeof ghostMotorWerte === 'function') {
        const werte = [{ v: '', name: t('Vorgabe') }].concat(ghostMotorWerte().filter((w) => w.v));
        const j = Math.max(0, werte.findIndex((w) => w.v === (car.ghostMotor || '')));
        const motorWahl = (d) => {
          car.ghostMotor = werte[(j + d + werte.length) % werte.length].v;
          carRolleMerken(car);
          if (car.ghost && car.ghost.stimme && typeof ghostStimmeStoppen === 'function') ghostStimmeStoppen(car);
          renderGarage();
        };
        box.appendChild(garWertZeile('NPC-Motor', werte[j].name, () => motorWahl(-1), () => motorWahl(1)));
      }
    } else {
      // v0.10.5 BESTELLT: "Lass mich in der Garage bei gesteuerten Autos das Fahrgefuehl ueber
      // Preset einstellen." Dieselben vier wie im FAHREN-Menue. Die Abstimmung gilt fuer alle
      // gesteuerten Autos zugleich (Spieler 2/3 uebernehmen die von Spieler 1).
      // v1.2.4 BESTELLT: "verschiedene Schwierigkeitsstufen je Spieler (z. B. Spieler 1 Pacejka, Spieler 2 Arcade)."
      // Spieler 1 stellt wie bisher die Regler (und damit alle ohne eigenes Preset); Spieler 2 und 3 waehlen ein
      // EIGENES Preset oder "wie Spieler 1".
      const nrZ = zusatzPlatzVonRolle(car.role) ? Number(String(car.role).replace('player', '')) : 1;
      if (nrZ >= 2 && window.__presetKeysFahren && window.__spielerPresetSetzen) {
        const keys = [null].concat(window.__presetKeysFahren());
        const aktiv = window.__spielerPreset(nrZ);
        const i = Math.max(0, keys.indexOf(aktiv));
        const wahl = (d) => {
          window.__spielerPresetSetzen(nrZ, keys[(i + d + keys.length) % keys.length]);
          renderGarage();
        };
        box.appendChild(garWertZeile('Fahrgefühl', aktiv ? window.__presetLabel(aktiv) : t('wie Spieler 1'),
                                     () => wahl(-1), () => wahl(1)));
      } else if (/^player/.test(car.role) && window.__presetKeysFahren && window.__applyPreset) {
        const keys = window.__presetKeysFahren();
        const aktiv = window.__presetActive ? window.__presetActive() : null;
        const i = keys.indexOf(aktiv);
        const wahl = (d) => {
          const k = keys[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + keys.length) % keys.length];
          window.__applyPreset(k);
          renderGarage();
        };
        box.appendChild(garWertZeile('Fahrgefühl', i >= 0 ? window.__presetLabel(keys[i]) : t('eigene'),
                                     () => wahl(-1), () => wahl(1)));
      }
      // BESTELLT: "garage bedienfreundlich machen, je auto (wenn gesteuert) auch presets
      // anzeigen und motorsound." Presets stehen in der Leiste darunter (#gar-preset); hier
      // kommt der Motorsound des gesteuerten Autos dazu (pro Spieler: sound-profile bzw.
      // sound-profile-2 fuer Spieler 2).
      // v1.8.105 BESTELLT: "Blende die Sound-Spalte aus, aber erlaube Sound-Einstellungen im Töne-Menü": die Zeile
      // Motorsound steht nicht mehr in der Garage (der Motor folgt dem Modell, 98q-echt-ton.js; andere Motoren unter
      // Optionen > Ton > Motorton). Die Daten (#sound-profile, -2, -3) und garMotorZeile bleiben; GAR_MOTOR_ZEILE = true
      // zeigt sie wieder.
      if (GAR_MOTOR_ZEILE && /^player\d?$/.test(car.role)) box.appendChild(garMotorZeile(car));
      // v2.1.60: Controller-Zuordnung je gesteuertem echtem Auto (Automatisch oder gezieltes USB-/BT-Pad).
      if (!car.sim && /^player\d?$/.test(car.role)) {
        const sortiert = padsSortiert();
        const nrAuto = zusatzPlatzVonRolle(car.role) ? Number(String(car.role).replace('player', '')) : 1;
        const aktSp = padsFuerSpieler({ alleSlots: true });
        const aktPad = aktSp['p' + nrAuto] || null;
        const aktPos = aktPad ? sortiert.indexOf(aktPad) : -1;
        const optionen = [{ v: '', name: t('Automatisch') + ' (' + (aktPad ? padKurzName(aktPad, aktPos >= 0 ? aktPos : 0) : t('keiner')) + ')' }];
        sortiert.forEach((p, idx) => {
          optionen.push({ v: padKennung(p), name: padKurzName(p, idx) });
        });
        const wahlJetzt = car.padWahl || '';
        let jPad = optionen.findIndex((o) => o.v === wahlJetzt);
        if (jPad < 0 && wahlJetzt) {
          // Gespeicherte Wahl passt ggf. ueber pad.id auf neuen Index oder ist gerade getrennt.
          const getroffen = padFindeFuerWahl(wahlJetzt, sortiert, new Set());
          if (getroffen) {
            jPad = optionen.findIndex((o) => o.v === padKennung(getroffen));
          } else {
            optionen.push({ v: wahlJetzt, name: t('Automatisch') + ' (' + t('Wahl getrennt') + ')' });
            jPad = optionen.length - 1;
          }
        }
        if (jPad < 0) jPad = 0;
        const padWahlWechsel = (d) => {
          const neu = optionen[(jPad + d + optionen.length) % optionen.length];
          car.padWahl = neu.v;
          if (typeof spielerPadWahlSetzen === 'function') spielerPadWahlSetzen(nrAuto, neu.v, sortiert);
          // Kollisionsschutz: war genau dieses Pad bei einem anderen gesteuerten Auto fest gewaehlt,
          // jenes Auto sauber auf Automatisch zurueckstellen (nie zwei Autos unabsichtlich auf einem Pad).
          if (neu.v) {
            const zielPad = padFindeFuerWahl(neu.v, sortiert, new Set());
            garage.forEach((c) => {
              if (c !== car && !c.sim && c.padWahl && (c.padWahl === neu.v || (zielPad && padFindeFuerWahl(c.padWahl, sortiert, new Set()) === zielPad))) {
                c.padWahl = '';
                carRolleMerken(c);
                log(garageLabel(c) + ': Controller-Zuordnung auf Automatisch zurueckgesetzt.', 'info');
              }
            });
          }
          carRolleMerken(car);
          if (typeof zweiSpielerKachelZeichnen === 'function') zweiSpielerKachelZeichnen();
          if (typeof bindPadHinweisZeichnen === 'function') bindPadHinweisZeichnen();
          renderGarage();
        };
        box.appendChild(garWertZeile(t('Controller'), optionen[jPad].name, () => padWahlWechsel(-1), () => padWahlWechsel(1)));
      }
      // v1.1.3 BESTELLT: "Selbstlenkmodus in der Garage einstellbar." Je Auto; "wie Optionen"
      // folgt Optionen > Fahrgefuehl > "Fahrhilfe: Auto lenkt selbst".
      if (/^player\d?$/.test(car.role)) {
        const modi = ['', 'aus', 'quer', 'voll'];
        const namen = { '': 'wie Optionen', aus: 'aus', quer: 'hält die Spur, du lenkst mit', voll: 'lenkt selbst' };
        const j = Math.max(0, modi.indexOf(car.fahrhilfe || ''));
        const wahl = (d) => {
          car.fahrhilfe = modi[(j + d + modi.length) % modi.length];
          carRolleMerken(car);
          renderGarage();
        };
        box.appendChild(garWertZeile('Selbstlenkung', t(namen[modi[j]]), () => wahl(-1), () => wahl(1)));
      }
      const h = document.createElement('div');
      h.className = 'gk-hinweis';
      h.textContent = /^player\d?$/.test(car.role)
        ? 'Abstimmung und Fahrgefühl stehen unten und unter Optionen.'
        : 'Tempo und Charakter gibt es nur für NPCs.';
      box.appendChild(h);
    }
    return box;
  }
  // Welche Motorwahl zu diesem Auto gehoert: #sound-profile, -2 oder -3.
  function garMotorWahl(car) {
    const z = zusatzPlatzVonRolle(car.role);
    return z ? ($('sound-profile-' + z.nr) || $('sound-profile-2')) : $('sound-profile');
  }
  // Motorsound-Zeile fuer ein gesteuertes Auto: zeigt den Motor und blaettert ihn durch.
  function garMotorZeile(car) {
    const sel = garMotorWahl(car);
    const name = sel && sel.selectedOptions[0]
      ? sel.selectedOptions[0].textContent.split(':')[0].trim() : '–';
    return garWertZeile('Motorsound', name,
      () => garMotorWechsel(car, -1), () => garMotorWechsel(car, 1));
  }
  function garMotorWechsel(car, dir) {
    const sel = garMotorWahl(car);
    if (!sel) return;
    const opts = [...sel.options].filter((o) => !o.disabled);
    if (!opts.length) return;
    const n = opts[(opts.indexOf(sel.selectedOptions[0]) + dir + opts.length) % opts.length];
    sel.value = n.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    renderGarage();
  }
  // EIGENE FOTOS JE AUTO, wie beim Streckenfoto: verkleinert als JPEG im localStorage,
  // unter der Kennung des Autos (in der App die MAC-Adresse, ueber Neustarts stabil).
  const AUTO_FOTO = 'omegasim-autofoto:';
  function autoFoto(car) {
    try { return (car && car.device && localStorage.getItem(AUTO_FOTO + car.device.id)) || ''; } catch (e) { return ''; }
  }
  function autoFotoSetzen(car, daten) {
    // Fokus aus der Garage nehmen, damit renderGarage() das Foto sofort zeigt.
    try { if (document.activeElement && $('gar-list') && $('gar-list').contains(document.activeElement)) document.activeElement.blur(); } catch (e) { /* egal */ }
    try {
      if (daten) localStorage.setItem(AUTO_FOTO + car.device.id, daten);
      else localStorage.removeItem(AUTO_FOTO + car.device.id);
    } catch (e) { return false; }
    renderGarage();
    if (typeof konsoleZeichnen === 'function') konsoleZeichnen();
    return true;
  }
  if ($('gar-foto-datei')) {
    $('gar-foto-datei').addEventListener('change', () => {
      const d = $('gar-foto-datei');
      const datei = d.files && d.files[0];
      const car = garFotoFuer;
      garFotoFuer = null;
      if (!datei || !car) return;
      konsoleFotoLesen(datei, 900).then((daten) => {
        if (!autoFotoSetzen(car, daten)) {
          konsoleFrage(t('Foto zu groß'), t('Der Speicher des Browsers ist voll. Ein kleineres Bild versuchen.'), [[t('Schließen'), null]]);
        }
      }).catch(() => konsoleFrage(t('Kein Bild'), t('Diese Datei ließ sich nicht als Bild lesen.'), [[t('Schließen'), null]]));
    });
  }

  let garFokusZeile = null;
  function garageFokusZeile(el) {
    const r = el && el.closest ? el.closest('.gar-row') : null;
    if (r === garFokusZeile) return;
    garFokusZeile = r;
    // v1.1.40: kein Blinken mehr beim Anwaehlen - dafuer der Knopf "Blinken" rechts unter der Rolle.
  }

  // Farbwahl unter einem Klecks (vorher direkt in renderGarage).
  function garFarbWahl(chip, car) {
    const offen = document.querySelector('.car-pal');
    if (offen) offen.remove();
    const pal = document.createElement('div');
    pal.className = 'car-pal on';
    for (const fb of CAR_COLORS) {
      const b = document.createElement('button');
      b.style.background = fb.id === 'mehrfarbig'
        ? 'linear-gradient(135deg,#e23b3b,#e8c72a,#35b45a,#3b7fe2)' : fb.hex;
      if (fb.id === 'keine') { b.textContent = '∅'; b.style.color = fb.ink; }
      b.className = fb.id === car.colorId ? 'on' : '';
      const wer = fb.auto === false ? null : garage.find(c => c !== car && c.colorId === fb.id);
      b.title = t(fb.name) + (wer ? ' (schon ' + garageLabel(wer) + ')' : '');
      b.setAttribute('aria-label', b.title);
      b.onclick = (ev) => { ev.stopPropagation(); garageFarbeSetzen(car, fb.id); pal.remove(); };
      pal.appendChild(b);
    }
    document.body.appendChild(pal);
    const r = chip.getBoundingClientRect();
    pal.style.top = (r.bottom + window.scrollY + 4) + 'px';
    pal.style.left = Math.min(r.left + window.scrollX,
      window.scrollX + document.documentElement.clientWidth - pal.offsetWidth - 8) + 'px';
    const zu = (ev) => {
      if (pal.contains(ev.target)) return;
      pal.remove();
      document.removeEventListener('pointerdown', zu, true);
    };
    setTimeout(() => document.addEventListener('pointerdown', zu, true), 0);
  }
  // Eine Aktionszeile, die einen vorhandenen Knopf ausloest (Text und Sperre von ihm).
  function garAktionsZeile(id, extraKlasse) {
    const orig = $(id);
    if (!orig) return null;
    const z = document.createElement('div');
    z.className = 'opt-row opt-breit gar-a-aktion' + (extraKlasse ? ' ' + extraKlasse : '');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = (orig.classList.contains('primary') ? 'primary ' : '') + 'gar-a-knopf';
    b.dataset.fuer = id;
    b.textContent = orig.textContent;
    b.disabled = orig.disabled;
    b.onclick = () => orig.click();
    z.appendChild(b);
    return z;
  }
  function garAktionenAbgleichen() {
    document.querySelectorAll('#gar-list .gar-a-knopf[data-fuer]').forEach((b) => {
      const o = $(b.dataset.fuer);
      if (!o) return;
      b.textContent = o.textContent;
      b.disabled = o.disabled;
      b.closest('.gar-a-aktion').hidden = o.hidden;
    });
  }

  // v1.1.39 GEMELDET: "In der Garage ist links mit dem Scrollen noch etwas komisch. Es huepft hoch,
  // wenn ich rechts beim Auto etwas umstelle." Am Rechner hielt die Wiederherstellung von v1.1.30;
  // auf dem Telefon las renderGarage() die Hoehe offenbar schon falsch (0) ab. Darum schreibt jede
  // Spalte ihre Hoehe beim Scrollen selbst mit, und renderGarage() setzt sie aus diesem Merker -
  // sofort und nach dem naechsten Bild noch einmal (spaetes Layout im WebView).
  const garScrollStand = { l: 0, r: 0 };
  function garScrollMitschreiben(el, seite) {
    el.addEventListener('scroll', () => { if (el.isConnected) garScrollStand[seite] = el.scrollTop; }, { passive: true });
  }
  function renderGarage() {
    const list = $('gar-list');
    if (!list) return;
    // Ein gerade fokussiertes Textfeld in der Garage nicht wegreissen: auf Touch loest das
    // Tippen ein synthetisches mouseenter auf der Karte aus, das den Blink anwirft, und der
    // ruft renderGarage() alle 150 ms - das Feld wird ersetzt und die Bildschirmtastatur
    // klappt zu (gemeldet: "auf Android Tablet kann ich keinen Namen eingeben"). Der Name
    // wird beim Verlassen des Feldes gerendert (change-Handler).
    const aktiv = document.activeElement;
    if (aktiv && list.contains(aktiv)
        && (aktiv.tagName === 'INPUT' || aktiv.tagName === 'TEXTAREA')) {
      // v0.9.31: nicht still verwerfen - nach dem Verlassen des Feldes nachholen. Vorher
      // blieb z. B. ein neues Foto unsichtbar, solange das Namensfeld den Fokus hatte.
      if (!aktiv.dataset.garNach) {
        aktiv.dataset.garNach = '1';
        aktiv.addEventListener('blur', () => { delete aktiv.dataset.garNach; setTimeout(renderGarage, 0); }, { once: true });
      }
      return;
    }
    // Ueber das Fenster und nicht direkt: 98-presets.js wird NACH dieser Datei gebaut, die
    // Funktion existiert zur Deklarationszeit hier also noch nicht. Zur Laufzeit ist sie
    // da. Genau dieser Unterschied hat in dieser Datei schon fuenf Ladeabbrueche gekostet.
    if (window.__updateGaragePresetRow) window.__updateGaragePresetRow();
    // Vor dem Zeichnen: die Buchstaben folgen der Reihenfolge, und die aendert sich, wenn
    // ein Auto aus der Mitte getrennt wird.
    carRetag();
    // ---- SIMULATIONSAUTOS ZAEHLEN HIER NICHT MIT ------------------------------------
    //
    // Die Rennsimulation stellt ihre Autos in die GARAGE, und sie muss es: ghostLane(),
    // ghostFeldStaffel() und ghostAhead() finden ihre Nachbarn nur dort. Ein Auto, das in
    // dieser Liste steht, ist aber eine Aussage ueber die Bluetooth-Lage - "vier Autos
    // verbunden", waehrend keines verbunden ist, ist einfach falsch. Also raus aus der
    // Anzeige, drin in der Rechnung.
    const echte = garage.filter((c) => !c.sim);
    $('gar-count').textContent = echte.length
      ? `${echte.length} Auto${echte.length === 1 ? '' : 's'} verbunden`
      : 'keine Autos verbunden';
    // ---- DIE GARAGE ALS KARTEN (v0.8.26, Vorschlag B aus mockup/garage-mp.html) --------
    //
    // BESTELLT: "Garage: Implementiere Vorschlag B. Als Bilder nimm die Farben wie vorher
    // (Blau, Rot, ...) und fuege jeweils einen Button hinzu, bei dem ich ein Foto dafuer
    // hochladen kann." Je Auto eine Karte: Kopf mit Rolle, Bild (Farbe oder eigenes Foto),
    // Name mit Farbklecks, Rolle als Wertzeile mit Pfeilen, Einstellen und Trennen. Unter den
    // Karten klappt fuer das gewaehlte Auto eine Zeile mit Farbe, Ghost-Tempo und Charakter
    // auf. Die Rollenfolge steht an der Karte (data-rollen) - der Selbsttest "jede Zeile hat
    // vier Rollen" liest sie dort.
    // ---- GARAGE VARIANTE A (v0.9.12), abgesegnet am Mock-up mockup/garage.html --------
    // BESTELLT: "Buttons sollten lieber einspaltig sein ... Garage-Menue aufraeumen". Links die
    // Autos untereinander, darunter die Aktionen; rechts die Einstellungen des gewaehlten
    // Autos. Jede Zeile ist eine Optionszeile: Steuerkreuz hoch/runter waehlt, links/rechts
    // aendert (bei einem Auto: seine Rolle, nur freie Rollen), X springt nach rechts.
    // v1.1.30 BESTELLT: "Wenn ich in den Garagenmenues auf etwas klicke, muss ich danach immer wieder von
    // neuem scrollen. Schalte das ab, sodass ich auf der Hoehe bleibe." Beide Spalten werden hier neu
    // gebaut und begannen dann oben. Jetzt: die Hoehe beider Spalten und aller scrollenden Vorfahren merken
    // und danach wiederherstellen (bei kuerzerem Inhalt so weit unten wie moeglich).
    const scrollMerk = { l: garScrollStand.l, r: garScrollStand.r, vorfahren: [] };
    for (let p = list.parentElement; p; p = p.parentElement) if (p.scrollTop) scrollMerk.vorfahren.push([p, p.scrollTop]);
    const onbOpt = $('onboard-optionen'), onbHalter = $('onboard-halter');
    if (onbOpt && onbHalter && onbOpt.parentElement !== onbHalter) onbHalter.appendChild(onbOpt);
    list.innerHTML = '';
    list.classList.remove('gar-karten');
    list.classList.add('gar-a');
    if (garAufAuto && !echte.includes(garAufAuto)) garAufAuto = null;
    if (!garAufAuto && echte.length) garAufAuto = echte[0];
    const links = document.createElement('div');
    links.className = 'gar-a-links';
    const rechts = document.createElement('div');
    rechts.className = 'gar-a-rechts';
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    echte.forEach((car, i) => {
      const row = document.createElement('div');
      row.className = 'opt-row gar-row gar-karte gar-a-zeile' + (car.role === 'player' ? ' is-player'
                                 : zusatzPlatzVonRolle(car.role) ? ' is-zwei'
                                 : car.role === 'ghost' ? ' is-ghost' : car.role === 'online' ? ' is-online' : car.role === 'safetycar' ? ' is-safety' : car.role === 'challenger' ? ' is-challenger' : '')
                    + (garAufAuto === car ? ' gk-auf' : '');
      row.dataset.xSprung = '.gar-a-rechts .opt-row';
      // v1.1.11 BESTELLT: "Das rechte soll automatisch gewaehlt werden, wenn ich ein Auto markiert habe
      // und X druecke, wie bei der Meisterschaft." Vor dem Sprung wird das markierte Auto gewaehlt.
      row._vorSprung = () => {
        if (garAufAuto !== car || garVirtuellAuf || garKameraAuf) { garAufAuto = car; garVirtuellAuf = false; garKameraAuf = false; renderGarage(); }
      };
      const f = carColor(car);
      const foto = autoFoto(car);
      const modellBild = !foto ? carModellBild(car.modellId) : '';
      const bildUrl = foto || modellBild;
      const rolle = GAR_ROLLEN.find((r) => r.id === car.role) || GAR_ROLLEN.find((r) => r.id === 'none');
      const bild = bildUrl
        ? 'background-image:url("' + bildUrl + '")'
        : 'background:linear-gradient(135deg,' + f.hex + ' 0%,' + f.hex + ' 55%,rgba(0,0,0,.55) 100%);color:' + f.ink;
      const name = car.alias || car.tag || garageLabel(car);
      row.innerHTML = `
        <i class="gk-streifen" style="background:${f.hex}"></i>
        <div class="gk-bild${bildUrl ? ' mit-foto' : ''}" style='${bild}'>${bildUrl ? '' : `<span class="gk-zeichen">${car.tagChar || ''}</span>`}</div>
        <div class="gk-text"><b data-i18n-skip>${esc(name)}</b>
          <span class="gar-id" data-i18n-skip>${esc(car.tag || '')} &middot; ${esc(String(car.device.id).slice(0, 10))}${car.blinking ? ' &middot; ' + t('blinkt') : ''}${garAkkuText(car)}</span></div>
        <div class="gk-rolle gk-rolle-nur" data-rollen="${GAR_ROLLEN.map((r) => r.id).join(',')}" data-rolle="${rolle.id}">
          <b>${t(rolle.name)}</b>
        </div>`;
      row._car = car;
      // v1.1.40 GEMELDET: "Garagenmenue links: Ich glaube der Fehler kommt durch den Blink-Klicker. Mach
      // stattdessen einen Button auf der rechten Seite 'Blinken', oben unter Rolle." Auf Touch loeste das
      // Antippen ein mouseenter aus, das Blinken baute die Garage alle 150 ms neu (Etikett "blinkt") -
      // mitten im Scrollen der linken Spalte. Kein Blinken mehr beim Beruehren oder Anwaehlen.
      // Ein Tipp auf die Zeile waehlt das Auto fuer die rechte Seite.
      row.onclick = (e) => {
        if (e.target.closest('button, input, select')) return;
        if (garAufAuto !== car || garVirtuellAuf || garKameraAuf) { garAufAuto = car; garVirtuellAuf = false; garKameraAuf = false; renderGarage(); }
      };
      // v1.1.25 BESTELLT: "Zeige in der Garage links je Auto die Rolle an, aber mach, dass ich sie rechts
      // ganz oben einstelle." Links steht die Rolle nur noch als Etikett; eingestellt wird sie rechts in der
      // ersten Zeile (garRollenZeile).
      links.appendChild(row);
    });
    // Aktionen, einspaltig unter den Autos.
    const plus = document.createElement('div');
    plus.className = 'opt-row opt-breit gar-a-aktion';
    const plusKnopf = document.createElement('button');
    plusKnopf.type = 'button';
    plusKnopf.className = 'gar-karte-neu primary';
    plusKnopf.textContent = '+ ' + t('Auto verbinden');
    plusKnopf.onclick = () => { const c = $('gar-connect'); if (c) c.click(); };
    plus.appendChild(plusKnopf);
    // v1.5.86 BESTELLT: "Garage Buttons unten näher zusammentun, damit ich nicht so viel scrollen muss". Die Knoepfe
    // unter "+ Auto verbinden" stehen in einem Raster mit zwei Spalten und ohne Zeilenabstand (.gar-a-knoepfe).
    const knoepfe = document.createElement('div');
    knoepfe.className = 'gar-a-knoepfe';
    plus.classList.add('gar-a-voll');
    knoepfe.appendChild(plus);
    ['gar-stop-ghosts', 'gar-go', 'gar-disconnect-all', 'gar-to-cockpit'].forEach((id) => {
      const z = garAktionsZeile(id);
      if (z) knoepfe.appendChild(z);
    });
    // v1.1.3: virtuelle Fahrt (60d-virtuell.js) - ein Auto ohne Bluetooth auf der Editor-Strecke.
    // BESTELLT: ganz unten, unter "Zum Cockpit".
    const virt = document.createElement('div');
    virt.className = 'opt-row opt-breit gar-a-aktion gar-a-virtuell' + (garVirtuellAuf ? ' gk-auf' : '');
    virt.dataset.xSprung = '.gar-a-rechts .opt-row';
    virt._vorSprung = () => { if (!garVirtuellAuf) { garVirtuellAuf = true; renderGarage(); } };
    const virtKnopf = document.createElement('button');
    virtKnopf.type = 'button';
    virtKnopf.innerHTML = t('Virtuell fahren') + ' <span class="wip-tag">WIP</span>';
    virtKnopf.setAttribute('aria-pressed', garVirtuellAuf ? 'true' : 'false');
    if (garVirtuellAuf) virtKnopf.classList.add('primary');
    // v1.6.23: der Knopf schaltet auch den Fahrmodus auf FAHREN auf Virtuell (Issue #7).
    // v1.6.32: die virtuelle Garage ist eine eigene Seite (vfGarageZeigen, 60d-virtuell.js).
    virtKnopf.onclick = () => { if (typeof vfGarageZeigen === 'function') vfGarageZeigen(); };
    virt.appendChild(virtKnopf);
    knoepfe.appendChild(virt);
    // v1.5 (WIP) BESTELLT: die Onboard-Kamera "in der Garage verbinden". Wie "Virtuell fahren": links
    // die Zeile, rechts die Optionen (#onboard-optionen aus dem Halter in 00-index.head.html).
    if ($('onboard-optionen')) {
      const kam = document.createElement('div');
      kam.className = 'opt-row opt-breit gar-a-aktion gar-a-kamera' + (garKameraAuf ? ' gk-auf' : '');
      kam.dataset.xSprung = '.gar-a-rechts .opt-row';
      kam._vorSprung = () => { if (!garKameraAuf) { garKameraAuf = true; garVirtuellAuf = false; renderGarage(); } };
      const kamKnopf = document.createElement('button');
      kamKnopf.type = 'button';
      kamKnopf.innerHTML = t('Onboard-Kamera') + ' <span class="wip-tag">WIP</span>';
      kamKnopf.setAttribute('aria-pressed', garKameraAuf ? 'true' : 'false');
      if (garKameraAuf) kamKnopf.classList.add('primary');
      kamKnopf.onclick = () => { garKameraAuf = true; garVirtuellAuf = false; renderGarage(); };
      kam.appendChild(kamKnopf);
      knoepfe.appendChild(kam);
    }
    // v1.5 (WIP): Showroom (98k-showroom.js), Sammelkarten aller bekannten Autos.
    if (typeof showGarageZeile === 'function') knoepfe.appendChild(showGarageZeile());
    // v1.5 (WIP): zweiter Laptop als Bluetooth-Helfer (98m-zwei-laptops.js).
    if (typeof zlGarageZeile === 'function') knoepfe.appendChild(zlGarageZeile());
    links.appendChild(knoepfe);
    // Rechte Seite: das gewaehlte Auto, oder die Optionen der virtuellen Fahrt.
    const car = (garVirtuellAuf || garKameraAuf) ? null : garAufAuto;
    if (garVirtuellAuf && typeof vfGarageOptionen === 'function') {
      vfGarageOptionen(rechts);
    } else if (garKameraAuf && onbOpt) {
      const kopf = document.createElement('h3');
      kopf.className = 'gar-a-titel';
      kopf.textContent = t('Onboard-Kamera');
      rechts.appendChild(kopf);
      rechts.appendChild(onbOpt);
      if (typeof onboardMalen === 'function') onboardMalen();
    } else if (car) {
      const kopf = document.createElement('h3');
      kopf.className = 'gar-a-titel';
      kopf.setAttribute('data-i18n-skip', '');
      kopf.textContent = car.alias || car.tag || garageLabel(car);
      rechts.appendChild(kopf);
      rechts.appendChild(garRollenZeile(car));
      const zb = document.createElement('div');
      zb.className = 'opt-row opt-breit gar-a-aktion gar-a-blinken';
      const bb = document.createElement('button');
      bb.type = 'button';
      bb.dataset.act = 'blinken';
      bb.textContent = t('Blinken');
      bb.onclick = () => blinkCar(car);
      zb.appendChild(bb);
      rechts.appendChild(zb);
      // v1.4.33 (WIP): Setup je Spielerauto (98i-setup.js) - eigenes Fenster mit Reifentyp und Starttank.
      if (typeof setupGarageZeile === 'function') { const zs = setupGarageZeile(car); if (zs) rechts.appendChild(zs); }
      // v1.5 (WIP): KI-Persoenlichkeit je NPC (98j-ki-persoenlichkeit.js), an derselben Stelle wie das Setup.
      if (typeof kiGarageZeile === 'function') { const zk = kiGarageZeile(car); if (zk) rechts.appendChild(zk); }
      // Name
      const zn = document.createElement('div');
      zn.className = 'opt-row gk-zeile gar-a-name';
      zn.innerHTML = `<span class="gk-l">${t('Name')}</span>
        <span class="gk-w car-tag"><button class="car-chip" data-act="color" style="background:${carColor(car).hex};color:${carColor(car).ink}"
          title="${t('Farbe wählen')}">${car.tagChar || ''}</button>
        <input class="car-name-in" data-act="alias" type="text" maxlength="18" placeholder="${esc(car.tag || 'Name')}"
          value="${esc(car.alias || '')}" aria-label="${t('Name für die Rundenübersicht')}"></span>`;
      rechts.appendChild(zn);
      const nf = zn.querySelector('input[data-act="alias"]');
      nf.addEventListener('input', () => { car.alias = nf.value.trim(); carRemember(car); });
      nf.addEventListener('change', () => {
        if (document.activeElement === nf) nf.blur();
        renderGarage(); renderRaceGrid();
      });
      zn.querySelector('button[data-act="color"]').onclick = (e) => { e.stopPropagation(); garFarbWahl(e.currentTarget, car); };
      // Farbe, Ghost-Tempo, Charakter, Motorsound: die bisherigen Wertzeilen.
      rechts.appendChild(garageAufZeile(car));
      // Foto
      const zf = document.createElement('div');
      zf.className = 'opt-row gk-zeile';
      const foto = autoFoto(car);
      zf.innerHTML = `<span class="gk-l">${t('Foto')}</span><span class="gk-w">
        <button type="button" class="gk-foto" data-act="foto">${foto ? t('Foto ändern') : t('Foto aufnehmen')}</button>
        ${foto ? `<button type="button" class="gk-foto-weg" data-act="foto-weg" aria-label="${t('Foto entfernen')}">&#10005;</button>` : ''}</span>`;
      zf.querySelector('[data-act="foto"]').onclick = (e) => {
        e.stopPropagation();
        garFotoFuer = car;
        const d = $('gar-foto-datei');
        if (d) { d.value = ''; d.click(); }
      };
      const weg = zf.querySelector('[data-act="foto-weg"]');
      if (weg) weg.onclick = (e) => { e.stopPropagation(); autoFotoSetzen(car, ''); };
      rechts.appendChild(zf);
      // Blinken und Trennen
      [['drop', t('Trennen'), () => disconnectCar(car)]].forEach(([act, txt, fn]) => {
        const z = document.createElement('div');
        z.className = 'opt-row opt-breit gar-a-aktion';
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.act = act;
        b.textContent = txt;
        b.onclick = fn;
        z.appendChild(b);
        rechts.appendChild(z);
      });
    } else {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = t('Noch kein Auto verbunden. Links auf „+ Auto verbinden“ tippen.');
      rechts.appendChild(p);
    }
    list.appendChild(links);
    list.appendChild(rechts);
    // v1.5.94: Erklaerungen (<small> in .opt-label) der Garagenzeilen hinter das (i), erst wenn sie im Dokument stehen.
    if (rechts.querySelector('.opt-label small:not(.opt-info-versteckt)') && typeof optInfoEinrichten === 'function') optInfoEinrichten();
    refreshGarageGo();
    garAktionenAbgleichen();
    const setzen = () => {
      if (!links.isConnected) return;
      links.scrollTop = scrollMerk.l;
      rechts.scrollTop = scrollMerk.r;
      for (const [p, y] of scrollMerk.vorfahren) p.scrollTop = y;
    };
    setzen();
    // Mitschreiben erst NACH dem Setzen: das Leeren oben hat die Spalten kurz auf 0 gestellt.
    garScrollMitschreiben(links, 'l');
    garScrollMitschreiben(rechts, 'r');
    // Nach dem naechsten Bild noch einmal, falls das WebView das Layout spaeter fertig hat -
    // aber nur, solange niemand dazwischen gescrollt hat (Finger oder menuNavRender).
    requestAnimationFrame(() => {
      if (garScrollStand.l === scrollMerk.l && garScrollStand.r === scrollMerk.r) setzen();
    });
  }

  // Die Rolle des gewaehlten Autos, als erste Zeile rechts: Pfeile wie bisher (nur FREIE Rollen, v0.9.6),
  // dazu das versteckte Feld, das Steuerkreuz links/rechts verstellt (menuNavAdjust).
  function garRollenZeile(car) {
    const rolle = GAR_ROLLEN.find((r) => r.id === car.role) || GAR_ROLLEN.find((r) => r.id === 'none');
    const frei = garRollenFrei(car);
    const z = document.createElement('div');
    z.className = 'opt-row gk-zeile gar-a-rolle' + (car.role === 'player' ? ' is-player'
      : zusatzPlatzVonRolle(car.role) ? ' is-zwei' : car.role === 'ghost' ? ' is-ghost'
      : car.role === 'online' ? ' is-online' : car.role === 'safetycar' ? ' is-safety' : car.role === 'challenger' ? ' is-challenger' : '');
    z.innerHTML = `<span class="gk-l">${t('Rolle')}</span>
      <span class="gk-w gk-rolle" data-rollen="${GAR_ROLLEN.map((r) => r.id).join(',')}" data-rolle="${rolle.id}">
        <button type="button" data-act="rolle" data-d="-1" aria-label="Rolle zurück">&#9664;</button>
        <b>${t(rolle.name)}</b>
        <button type="button" data-act="rolle" data-d="1" aria-label="Rolle vor">&#9654;</button>
      </span>
      <select class="gk-rolle-wahl" hidden data-preset-skip data-blaettern="1" aria-label="Rolle">${frei.map((r) =>
        `<option value="${r.id}"${r.id === car.role ? ' selected' : ''}>${r.name}</option>`).join('')}</select>`;
    z.querySelectorAll('button[data-act="rolle"]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const fr = garRollenFrei(car);
        const k = fr.findIndex((r) => r.id === car.role);
        const n = fr[((k < 0 ? fr.length - 1 : k) + +b.dataset.d + fr.length) % fr.length];
        garAufAuto = car;
        garVirtuellAuf = false; garKameraAuf = false;
        setCarRole(car, n.id);
      };
    });
    z.querySelector('select.gk-rolle-wahl').addEventListener('change', (e) => {
      garAufAuto = car;
      garVirtuellAuf = false; garKameraAuf = false;
      setCarRole(car, e.target.value);
    });
    return z;
  }

  // "Losfahren" is the one button that turns a set of assigned roles into actually driving.
  // It needs a car to steer: ghosts alone would open a cockpit that answers to nothing.
  function refreshGarageGo() {
    const btn = $('gar-go');
    if (!btn) return;
    const player = garage.find(c => /^player\d?$/.test(c.role));
    const ghosts = garage.filter(c => c.role === 'ghost').length;
    // Ein Fahrer ist NICHT mehr Voraussetzung. Vorher war der Knopf ohne "Steuern"-Auto
    // gesperrt, also liess sich ein Feld aus reinen Ghosts nicht losschicken - dabei ist
    // genau das ein sinnvoller Fall: zusehen, wie sie fahren.
    btn.disabled = !player && !ghosts;
    btn.title = !player && !ghosts
      ? (garage.length ? 'Erst ein Auto auf "Steuern" oder "NPC" stellen'
                       : 'Erst ein Auto verbinden')
      : (player ? 'Ins Cockpit' : 'NPCs starten')
        + (ghosts ? ', ' + ghosts + ' NPC' + (ghosts === 1 ? '' : 's') : '');
    btn.textContent = player ? 'Losfahren' : (ghosts ? 'NPCs starten' : 'Losfahren');
    // Anhalten ist nur scharf, wenn wirklich einer faehrt. Gepruefte Bedingung ist der
    // ZEITGEBER und nicht die Rolle: ein Auto auf "Ghost" zu stellen laesst es nicht
    // fahren, und ein Knopf, der dann etwas anzuhalten verspricht, luegt.
    // EIN KNOPF FUER BEIDES. BESTELLT: "Der 'Ghosts anhalten'-Button soll gleichzeitig ein
    // 'Ghosts starten'-Button sein, wenn sie noch nicht fahren."
    const stop = $('gar-stop-ghosts');
    if (stop) {
      const fahren = garage.filter(c => (c.role === 'ghost' || c.role === 'online') && c.ghost && c.ghost.running);
      stop.disabled = !fahren.length && !ghosts;
      stop.textContent = fahren.length ? 'NPCs anhalten' : 'NPCs starten';
      stop.dataset.lage = fahren.length ? 'anhalten' : 'starten';
      if (typeof garAktionenAbgleichen === 'function') setTimeout(garAktionenAbgleichen, 0);
      stop.title = fahren.length
        ? fahren.length + ' NPC' + (fahren.length === 1 ? '' : 's')
          + ' ausrollen lassen und anhalten'
        : (ghosts ? ghosts + ' NPC' + (ghosts === 1 ? '' : 's') + ' losfahren lassen'
                  : 'Erst ein Auto auf "NPC" stellen');
    }
  }

  // GHOSTS ANHALTEN. Er fuehrt dieselbe Sequenz wie die Zielflagge aus - ausrollen,
  // anhalten, dreimal blinken. Ausrollen und nicht sofort stehen: ein Auto, das auf
  // Knopfdruck von Tempo auf null geht, macht einen Ruck, und die 700 ms kosten nichts.
  //
  // Ein ZWEITER Druck waehrend der Sequenz haelt hart an. Wer den Knopf noch einmal
  // drueckt, meint "jetzt" - und ein Knopf, der beim zweiten Mal dasselbe tut wie beim
  // ersten, naemlich nichts Sichtbares, ist der naechste Fehlerbericht.
  $('gar-stop-ghosts').onclick = () => {
    // Faehrt keiner, startet derselbe Knopf sie (wie "Losfahren" es fuer die Ghosts tat).
    if (!garage.some(c => (c.role === 'ghost' || c.role === 'online') && c.ghost && c.ghost.running)) {
      garageGhostsStarten();
      return;
    }
    const ghosts = garage.filter(c => (c.role === 'ghost' || c.role === 'online') && c.ghost);
    if (!ghosts.length) return;
    const laufend = ghosts.filter(c => c.ghost.finish || (c.ghost.nachZiel && c.ghost.running));
    if (laufend.length) {
      for (const c of laufend) { c.ghost.finish = null; c.ghost.freeRun = false; stopGhost(c); }
      log(laufend.length + ' NPC' + (laufend.length === 1 ? '' : 's') + ' sofort gestoppt.',
          'info');
    } else {
      for (const c of ghosts) { c.ghost.freeRun = false; finishGhost(c); }
      log(ghosts.length + ' NPC' + (ghosts.length === 1 ? '' : 's')
          + ': ausrollen, anhalten, dreimal blinken.', 'info');
    }
    refreshGarageGo();
  };

  $('gar-go').onclick = () => { garageGhostsStarten(); };
  function garageGhostsStarten() {
    const player = garage.find(c => /^player\d?$/.test(c.role));
    const ghosts = garage.filter(c => c.role === 'ghost');
    if (!player && !ghosts.length) return;
    // Latenz (WIP): freie Fahrt ohne Ampel - die Prioritaet je Rolle hier, solange noch alle stehen.
    funkPrioritaetVorStart();
    // KEIN showTab('race') mehr - BESTELLT: wer "Losfahren" drueckt, soll dort bleiben,
    // wo er gerade ist (z.B. um noch weitere Autos einzurichten), nicht automatisch ins
    // Cockpit springen. Wer fahren will, wechselt selbst in den Tab.
    // The ghosts are started here rather than left to the race start, because "Losfahren"
    // from the Garage is also the way to drive WITHOUT arming a race - free practice with
    // company. Pressing it again RESTARTS them: startGhost begins with stopGhost, so a
    // second press resets each ghost to the start of its behaviour rather than stacking a
    // second engine on the same car.
    let n = 0;
    for (const c of garage) if (c.role === 'ghost' || (c.role === 'online' && (typeof eoZwillingAktiv === 'function' ? eoZwillingAktiv() : (typeof eoOptionAn !== 'function' || eoOptionAn())))) {
      startGhost(c);
      // Ohne das faehrt der Ghost nicht: ghostTick laesst ihn nur los, wenn ein Rennen
      // scharf ist. Freies Fahren ist genau der Fall, in dem keines laeuft.
      c.ghost.freeRun = true;
      n++;
    }
    log((player ? garageLabel(player) + ' im Cockpit' : 'Nur NPCs')
        + (n ? ', ' + n + ' NPC' + (n === 1 ? '' : 's') + ' gestartet' : ''), 'info');
    refreshGarageGo();
  }

  // Die Lage EINMAL anzeigen, sobald sie bekannt ist - und nicht erst als Fehlermeldung
  // nach dem dritten vergeblichen Klick. bluetoothLageGenau() steht in 10-ble-explorer.js
  // und ist zur Laufzeit erreichbar; die Datei wird vorher gebaut.
  async function garageLageZeigen() {
    const el = $('gar-bt-lage');
    if (!el) return;
    const lage = await bluetoothLageGenau();
    if (lage === 'ok') { el.hidden = true; el.textContent = ''; return; }
    el.textContent = bluetoothLageText(lage);
    el.hidden = false;
  }
  garageLageZeigen();
  // Der Adapter kann waehrend der Sitzung an- und ausgehen. Chrome meldet das, wenn es die
  // Abfrage kennt - und wenn nicht, bleibt es bei der Anzeige vom Start.
  if (navigator.bluetooth && navigator.bluetooth.addEventListener) {
    try {
      navigator.bluetooth.addEventListener('availabilitychanged', garageLageZeigen);
    } catch (e) { /* kennt das Ereignis nicht */ }
  }

  // HIER STAND EIN NOTAUSGANG "alle Geraete zeigen" (acceptAllDevices), und er ist auf
  // Bitte des Nutzers wieder heraus. Der eigentliche Fund von v0.5.16 bleibt: der Filter
  // darunter ist ODER-verknuepft und nimmt ersatzweise den Nordic-UART-Dienst, ein Auto
  // ohne Namen in der Werbung faellt damit nicht mehr durch.
  // opt.stumm: kein alert(), sondern die Lage zurueckgeben - das ACC-Menue zeigt sie in
  // seinem eigenen, mit dem Pad bedienbaren Dialog (samt "Trotzdem starten", 51-konsole.js).
  // ---- AUTO-RECONNECT (v1.0.73) -----------------------------------------------------
  // GEMELDET (Xbox- und PS4-Controller): ein gekoppeltes Bluetooth-Gamepad belegt den BLE-
  // Kanal, und die Verbindung eines Autos kann dann abreissen ("nur kurz verbinden").
  // Statt das Auto zu entfernen, verbindet die App es mit Backoff neu. Die erste HIGH-Prio-
  // Anfrage bleibt; nur die 5-s-Nachverhandlung wird bei gekoppeltem Gamepad ausgelassen
  // (siehe 05-app-bruecke.js).
  const VERBINDE_NEU_MS = 1000;
  const VERBINDE_NEU_MAX = 5;
  // ---- VERBINDUNGSFEHLER SICHTBAR, ZWEITER VERSUCH SCHONEND (v1.5, WIP) --------------------
  // GEMELDET (Pixel 9, App, PS4-Controller): Auto wird gefunden, Lichter 3 s heller, dann "nicht verbunden";
  // im Browser geht es. Hier nicht nachstellbar, deshalb drei Dinge:
  //   1. Jeder Schritt des Verbindens steht im Verbindungsprotokoll (OMEGA_BRUECKE.proto, 05-app-bruecke.js),
  //      und ein Fehlschlag steht SICHTBAR in der Garage und im Fahren-Menue, mit "Protokoll kopieren".
  //   2. In der App (nur dort, erkannt an gatt.omegaBruecke) folgt auf einen Fehlschlag bei Dienstsuche/Abo
  //      oder einen Abriss in den ersten VERBINDE_FRUEH_MS genau EIN zweiter Versuch im schonenden Modus
  //      (600 ms Pause vor der Dienstsuche, keine Prioritaetsanfrage in den ersten 5 s; die Bruecke).
  //   3. Liegt in der App ein Gamepad an, verbindet die Bruecke von Anfang an schonend.
  // Der Web-Bluetooth-Weg im Browser bleibt unveraendert (dort wird nur mitgeschrieben).
  const VERBINDE_FRUEH_MS = 5000;         // Abriss so kurz nach dem Aufbau gilt als gescheiterter Aufbau
  const VERBINDE_ZWEITER_PAUSE_MS = 1500; // vor dem zweiten Versuch: das Auto muss die Trennung erst bemerken
  const VERBINDE_ERREICHBAR_MS = 10000;   // connect lief so lange: nicht erreichbar, ein zweiter Versuch hilft nicht
  const VERB_PROTO_KOPIE_N = 40;
  // Zeitgeber als Variable: der Selbsttest wartet nicht wirklich.
  let verbindeWarten = (ms) => new Promise((ok) => setTimeout(ok, ms));
  function verbProtoName(car) {
    const b = window.OMEGA_BRUECKE;
    const d = (car && car.device) || {};
    const name = (car && (car.alias || car.tag)) || d.name;
    return b && typeof b.protoName === 'function' ? b.protoName(name, d.id) : String(name || d.id || 'Auto');
  }
  function verbProto(car, schritt, ergebnis) {
    const b = window.OMEGA_BRUECKE;
    try { if (b && typeof b.proto === 'function') b.proto(verbProtoName(car), schritt, ergebnis); } catch (e) { /* nur Protokoll */ }
  }
  const verbFehlerText = (e) => String((e && e.message) || e || 'Fehler');
  // Die sichtbare Lage: art '' | 'fehler' | 'hinweis'. Gemerkt werden Grund und Umstand, nicht der fertige
  // Satz - so folgt die Anzeige einem Sprachwechsel.
  const verbLage = { art: '', grund: '', zweiter: false };
  const VERB_SCHRITT_NAME = { connect: 'Verbindung', Dienste: 'Dienste', Abo: 'Abo der Meldungen' };
  function verbGrund(schritt, err) {
    const n = VERB_SCHRITT_NAME[schritt];
    const msg = verbFehlerText(err);
    let text = (n ? t(n) + ': ' : '') + msg;
    // v2.0.47: Viele Windows-/Intel-Bluetooth-Adapter (z. B. AX200) begrenzen auf 6-7 gleichzeitige BLE-Verbindungen.
    const echteAutos = garage.filter((c) => c && !c.sim).length;
    if (schritt === 'connect' && echteAutos >= 6 && /Connection attempt failed|timeout|Zeitüberschreitung/i.test(msg)) {
      text += ' (' + t('Hinweis: Viele Bluetooth-Adapter erlauben höchstens 6-7 gleichzeitige BLE-Verbindungen. Tipp: Controller per USB verbinden oder „Zweiter Laptop“ nutzen.') + ')';
    }
    return text;
  }
  function verbLageText() {
    if (verbLage.art === 'fehler') {
      return t(verbLage.zweiter ? 'Verbinden fehlgeschlagen (zweiter, schonender Versuch): {g}' : 'Verbinden fehlgeschlagen: {g}')
        .replace('{g}', verbLage.grund);
    }
    if (verbLage.art === 'hinweis') return t('Verbunden im zweiten, schonenden Versuch. Erster Versuch: {g}').replace('{g}', verbLage.grund);
    return '';
  }
  function verbLageZeigen() {
    const text = verbLageText();
    const el = $('gar-verb-lage'), tx = $('gar-verb-text');
    if (el && tx) {
      if (tx.textContent !== text) tx.textContent = text;
      el.hidden = !text;
      el.classList.toggle('hinweis', verbLage.art === 'hinweis');
      if (!text && $('gar-verb-proto-text')) $('gar-verb-proto-text').hidden = true;
    }
    if (typeof konsoleVerbLage === 'function') konsoleVerbLage();
  }
  function verbLageSetzen(art, grund, zweiter) {
    verbLage.art = art || ''; verbLage.grund = grund || ''; verbLage.zweiter = !!zweiter;
    verbLageZeigen();
  }
  // Kopf und die letzten Zeilen des Protokolls als Text (fuer die Zwischenablage).
  function verbProtoText() {
    const b = window.OMEGA_BRUECKE || {};
    const zeilen = typeof b.protoZeilen === 'function' ? b.protoZeilen(VERB_PROTO_KOPIE_N) : [];
    let pad = 'nein';
    try {
      const pads = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean);
      if (pads.length) pad = 'ja (' + pads.map((x) => x.id).join('; ') + ')';
      else if (typeof b.gamepadGekoppelt === 'function' && b.gamepadGekoppelt()) pad = 'ja (von der App gemeldet)';
    } catch (e) { /* ohne Gamepad-API */ }
    const app = !!(window.OMEGA_APP && window.OMEGA_APP.nativ);
    const apk = app && $('app-stand-apk') ? String($('app-stand-apk').textContent || '').trim() : '';
    const lage = verbLageText();
    const kopf = [
      'OmegaSim ' + (($('app-version') || {}).textContent || '?') + ' \u00b7 '
        + (app ? 'Android-App' + (apk ? ' (APK ' + apk + ')' : '') : 'Browser'),
      navigator.userAgent,
      'Gamepad verbunden: ' + pad,
      'Funkpriorität beim Start: ' + (funkPrioAn() ? 'an' : 'aus') + ' \u00b7 Autos in der Garage: ' + garage.filter((c) => c && !c.sim).length,
    ];
    if (lage) kopf.push('Anzeige: ' + lage);
    kopf.push('--- Verbindungsprotokoll (letzte ' + zeilen.length + ' Zeilen) ---');
    return kopf.concat(zeilen.length ? zeilen : ['(leer)']).join('\n');
  }
  // opt.schreiben nur fuer den Selbsttest (statt der Zwischenablage). Rueckgabe: true = kopiert.
  async function verbProtoKopieren(opt) {
    const text = verbProtoText();
    let ok = false;
    try {
      if (opt && opt.schreiben) await opt.schreiben(text);
      else await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) { ok = false; }
    const feld = $('gar-verb-proto-text');
    if (ok) {
      if (feld) feld.hidden = true;
      showHudToast(t('Verbindungsprotokoll kopiert'));
    } else {
      if (feld) { feld.hidden = false; feld.value = text; try { feld.select(); } catch (e) { /* egal */ } }
      showHudToast(t('Kopieren nicht erlaubt - Text unten markiert, bitte selbst kopieren'));
    }
    return ok;
  }
  if ($('gar-verb-proto')) $('gar-verb-proto').onclick = () => { verbProtoKopieren(); };
  async function verbindeGatt(car) {
    const gatt = car.device.gatt;
    const t0 = performance.now();
    const seit = () => Math.round(performance.now() - t0) + ' ms';
    car.verbSchritt = 'connect';
    let srv, nus, rx, tx;
    try {
      // Schonend kennt nur die Bruecke der App; ein Web-Bluetooth-Geraet bekommt nichts gesetzt.
      if (car.schonend && gatt && gatt.omegaBruecke) gatt.schonend = true;
      srv = await gatt.connect();
      verbProto(car, 'connect', 'ok (' + seit() + ')' + (gatt && gatt.schonendAktiv ? ', schonend' : ''));
      car.verbSchritt = 'Dienste';
      nus = await srv.getPrimaryService(NUS_SERVICE);
      rx = await nus.getCharacteristic(NUS_RX);
      tx = await nus.getCharacteristic(NUS_TX);
      verbProto(car, 'Dienste', 'ok (' + seit() + ')');
    } catch (e) {
      verbProto(car, car.verbSchritt, 'Fehler nach ' + seit() + ': ' + verbFehlerText(e));
      throw e;
    }
    // v1.1.3: den Zuhoerer des alten Merkmals abmelden - sonst lief nach jedem Neuverbinden
    // jedes Paket einmal mehr durch onCarNotify.
    if (car.tx && car.notifyHandler) car.tx.removeEventListener('characteristicvaluechanged', car.notifyHandler);
    car.server = srv;
    car.rx = rx;
    car.tx = tx;
    rx.verbindungWeg = false;
    // Latenz (WIP): eine neue Verbindung beginnt mit der HIGH-Anfrage der Bruecke - die zuletzt gesetzte
    // Stufe gilt nicht mehr (sonst uebersprang funkPrioEinzeln die Anfrage als "schon gesetzt").
    car.funkPrioStufe = null;
    car.meldeRingN = 0; car.meldungAt = 0;
    car.notifyHandler = (e) => onCarNotify(car, e);
    car.verbSchritt = 'Abo';
    try {
      await tx.startNotifications();
    } catch (e) {
      verbProto(car, 'Abo', 'Fehler nach ' + seit() + ': ' + verbFehlerText(e));
      throw e;
    }
    verbProto(car, 'Abo', 'ok (' + seit() + ')');
    tx.addEventListener('characteristicvaluechanged', car.notifyHandler);
    car.verbSchritt = '';
    car.aufgebautAt = performance.now();
    return car;
  }
  // v1.1.45 GEMELDET: Auto leuchtet hell ("verbunden"), die App ist es aber nicht; nur das Ladegeraet hilft.
  // Ein Verbindungsaufbau, der nach gatt.connect() scheitert (Dienst, Merkmal, Abo) oder haengt, liess die
  // Verbindung stehen. Jetzt: hoechstens 20 s, und bei JEDEM Fehler wird getrennt (die Bruecke schliesst dabei
  // auch den nativen Griff, 05-app-bruecke.js).
  const VERBINDE_FRIST_MS = 20000;
  async function verbindeGattSicher(car) {
    let uhr = null;
    try {
      return await Promise.race([
        verbindeGatt(car),
        new Promise((_, nein) => { uhr = setTimeout(() => {
          verbProto(car, car.verbSchritt || 'Aufbau', 'Zeitüberschreitung nach ' + Math.round(VERBINDE_FRIST_MS / 1000) + ' s');
          nein(new Error('Zeitüberschreitung beim Verbinden'));
        }, VERBINDE_FRIST_MS); }),
      ]);
    } catch (e) {
      try { car.device.gatt.disconnect(); } catch (e2) { /* schon weg */ }
      throw e;
    } finally { clearTimeout(uhr); }
  }
  // Ein Auto endgueltig aufgeben: trennen, aus der Garage nehmen, und der Grund steht sichtbar da.
  function verbindenAufgeben(car, grund, zweiter) {
    verbProto(car, 'aufgegeben', grund);
    car.trennend = true;
    try { car.device.gatt.disconnect(); } catch (e) { /* schon weg */ }
    removeCar(car);
    verbLageSetzen('fehler', grund, zweiter);
  }
  function reconnectCar(car) {
    if (car.trennend || car.reconnectLaeuft) return;
    // v1.5: nach einem Abriss in den ersten 5 s (car.fruehAbriss) gibt es genau EINEN, schonenden Versuch.
    const max = car.fruehAbriss ? 1 : VERBINDE_NEU_MAX;
    if ((car.reconnectVersuche || 0) >= max) {
      log(`${garageLabel(car)}: Neu verbinden nach ${max} Versuch${max === 1 ? '' : 'en'} fehlgeschlagen.`, 'err');
      // v1.1.45: auch beim Aufgeben trennen - sonst blieb eine halbe Verbindung stehen.
      // v1.5: und der Grund steht sichtbar in der Garage.
      verbindenAufgeben(car, car.verbGrundZuletzt || t('Verbindung verloren'), !!car.fruehAbriss);
      return;
    }
    car.reconnectLaeuft = true;
    const versuch = (car.reconnectVersuche || 0) + 1;
    car.reconnectVersuche = versuch;
    const slotStagger = Math.max(0, garage.indexOf(car)) * 450;
    const warte = VERBINDE_NEU_MS * versuch + slotStagger;
    log(`${garageLabel(car)}: Verbinde neu (Versuch ${versuch}/${max}${car.schonend ? ', schonend' : ''}) in ${Math.round(warte / 1000)} s.`, 'info');
    verbProto(car, 'neu verbinden', 'Versuch ' + versuch + '/' + max + (car.fruehAbriss ? ' (zweiter, schonender Versuch)' : car.schonend ? ' (schonend)' : ''));
    setTimeout(async () => {
      if (car.trennend) { car.reconnectLaeuft = false; return; }
      const devId = car.device && car.device.id ? String(car.device.id) : '';
      if (devId && typeof garVerbindetGerade !== 'undefined') garVerbindetGerade.add(devId);
      try {
        await verbindeGattSicher(car);
        car.reconnectVersuche = 0;
        log(`${garageLabel(car)} wieder verbunden.`, 'info');
        if (car.fruehAbriss) verbLageSetzen('hinweis', car.verbGrundZuletzt || '', true);
        funkPrioNachVerbinden(car);
      } catch (e) {
        log(`${garageLabel(car)}: Neu verbinden fehlgeschlagen: ${(e && e.message) || e}`, 'err');
        car.verbGrundZuletzt = verbGrund(car.verbSchritt, e);
        car.reconnectLaeuft = false;
        reconnectCar(car);
        return;
      } finally {
        if (devId && typeof garVerbindetGerade !== 'undefined') garVerbindetGerade.delete(devId);
      }
      car.reconnectLaeuft = false;
    }, warte);
  }
  async function garageConnect(opt) {
    const lage = await bluetoothLageGenau();
    if (lage !== 'ok') {
      garageLageZeigen();
      if (opt && opt.stumm) return lage;
      alert(bluetoothLageText(lage));
      return;
    }
    try {
      // ZWEI FILTER, ODER-verknuepft: der Name UND ersatzweise der Nordic-UART-Dienst.
      // Web Bluetooth zeigt ein Geraet, wenn es IRGENDEINEN der Filter erfuellt - ein Auto,
      // das seinen Namen nur in der Scan-Antwort fuehrt und nicht in der Werbung, faellt
      // damit nicht mehr durch.
      const dev = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'HYBRID' }, { services: [NUS_SERVICE] }],
        optionalServices: [NUS_SERVICE],
      });
      await garageGeraetAufnehmen(dev);
    } catch (err) {
      // v1.5: NotFoundError ohne verbSchritt ist die geschlossene Auswahl; mit verbSchritt kam er aus dem
      // Aufbau (Dienst nicht gefunden) und ist ein echter Fehlschlag.
      if (err && err.name === 'NotFoundError' && !err.verbSchritt) log('Keine Auswahl getroffen.', 'info');
      else {
        log('Verbinden fehlgeschlagen: ' + (err && err.message), 'err');
        // v1.5: nicht mehr nur im Live-Log - sichtbar in der Garage und im Fahren-Menue.
        verbLageSetzen('fehler', verbGrund(err && err.verbSchritt, err), !!(err && err.zweiterVersuch));
      }
    }
  }
  // v1.1.3: der Teil nach der Auswahl, auch fuer das automatische Verbinden beim Start.
  // v1.1.45: Kennungen, die gerade verbunden werden - das automatische Verbinden beim Start und ein Klick auf
  // "Auto verbinden" griffen sonst gleichzeitig zum selben Auto (zwei ueberlappende Aufbauten).
  const garVerbindetGerade = new Set();
  async function garageGeraetAufnehmen(dev, opt) {
    if (garVerbindetGerade.has(String(dev.id))) {
      if (!(opt && opt.auto)) log('Dieses Auto wird gerade verbunden.', 'info');
      return;
    }
    garVerbindetGerade.add(String(dev.id));
    try {
      if (garage.some(c => c.device.id === dev.id)) {
        if (!(opt && opt.auto)) log('Dieses Auto ist bereits verbunden.', 'info');
        return;
      }
      const car = {
        device: dev, server: null, rx: null, tx: null,
        role: 'none', writeInFlight: false, blinking: false,
        // Live telemetry, filled by the notify handler below.
        tileCode: 0xff, tileCount: null, lastCodeAt: 0, yaw: 0,
        ghost: null, timer: null,
        // Auto-Reconnect (v1.0.73): siehe reconnectCar.
        trennend: false, reconnectLaeuft: false, reconnectVersuche: 0,
      };
      // v1.5: scheitert der Aufbau in der App (nicht: Auto gar nicht erreichbar), folgt genau EIN zweiter
      // Versuch im schonenden Modus. Im Browser (kein gatt.omegaBruecke) wie bisher ein Versuch.
      let ersterGrund = '';
      const t0 = performance.now();
      try {
        await verbindeGattSicher(car);
      } catch (e1) {
        const schritt = car.verbSchritt || 'connect';
        e1.verbSchritt = schritt;
        const dauer = performance.now() - t0;
        const lohnt = !!(dev.gatt && dev.gatt.omegaBruecke) && !(schritt === 'connect' && dauer >= VERBINDE_ERREICHBAR_MS);
        if (!lohnt) throw e1;
        ersterGrund = verbGrund(schritt, e1);
        log(`${garageLabel(car)}: Verbinden fehlgeschlagen (${ersterGrund}) - zweiter, schonender Versuch.`, 'warn');
        verbProto(car, 'zweiter Versuch', 'schonend, nach Fehler bei ' + schritt);
        car.schonend = true;
        await verbindeWarten(VERBINDE_ZWEITER_PAUSE_MS);
        try {
          await verbindeGattSicher(car);
        } catch (e2) {
          e2.verbSchritt = car.verbSchritt || 'connect';
          e2.zweiterVersuch = true;
          verbProto(car, 'aufgegeben', 'auch der zweite, schonende Versuch scheiterte');
          throw e2;
        }
      }
      car.verbundenAt = performance.now();
      car.trennHandler = () => {
        if (car.trennend) return;
        // v1.1.3: bis zum Neuverbinden nicht mehr schreiben (siehe funkSchreiben) - vorher
        // ~22 Fehlversuche je Sekunde, jeder mit einer Logzeile.
        if (car.rx) car.rx.verbindungWeg = true;
        // v1.5: wie lange hielt die Verbindung? In der App: ein Abriss in den ersten 5 s ist ein gescheiterter
        // Aufbau - genau EIN zweiter Versuch, schonend; reisst auch der frueh ab, steht der Fehler sichtbar da.
        const hielt = car.aufgebautAt ? performance.now() - car.aufgebautAt : -1;
        verbProto(car, 'getrennt', hielt >= 0 ? 'nach ' + Math.round(hielt) + ' ms' : '');
        if (dev.gatt && dev.gatt.omegaBruecke && hielt >= 0 && hielt < VERBINDE_FRUEH_MS) {
          car.verbGrundZuletzt = t('Verbindung nach {n} s abgerissen').replace('{n}', (hielt / 1000).toFixed(1));
          if (car.fruehAbriss) {
            log(`${garageLabel(car)}: auch der zweite, schonende Versuch riss nach ${Math.round(hielt)} ms ab.`, 'err');
            verbindenAufgeben(car, car.verbGrundZuletzt, true);
            return;
          }
          car.fruehAbriss = true; car.schonend = true; car.reconnectVersuche = 0;
          log(`${garageLabel(car)} nach ${Math.round(hielt)} ms getrennt - zweiter, schonender Versuch.`, 'warn');
          reconnectCar(car);
          return;
        }
        car.fruehAbriss = false;
        log(`${garageLabel(car)} getrennt - verbinde neu.`, 'warn');
        reconnectCar(car);
      };
      dev.addEventListener('gattserverdisconnected', car.trennHandler);
      garage.push(car);
      carAssign(car);
      // First car connected takes the wheel, as requested. BESTELLT: "1. Verbundene auto =
      // steuern, alle weiteren ghost (nicht player 2)" - jedes weitere Auto wird jetzt IMMER
      // Ghost, unabhaengig vom Zwei-Spieler-Modus. Spieler 2 bleibt eine bewusste manuelle
      // Zuweisung ueber den Rollen-Knopf in der Garage (setCarRole schaltet dabei weiterhin
      // von selbst den Zwei-Spieler-Modus an, siehe dort).
      // Gemerkte Rolle zuerst (v0.9.6) - wenn sie frei ist; sonst wie bisher.
      const gemerkt = carRollenLesen()[String(car.device.id)];
      // v0.9.56: Ghost-Stufe aus dem Speicher, mit Migration vom alten ghostSpeed-Wert.
      if (gemerkt) {
        if (typeof gemerkt.ghostStufe === 'number') car.ghostStufe = gemerkt.ghostStufe;
        else if (typeof gemerkt.ghostSpeed === 'number') car.ghostStufe = ghostStufeAusSpeed(gemerkt.ghostSpeed);
        // v0.9.64: Ghost-Sound je Auto.
        if (typeof gemerkt.ghostSound === 'boolean') car.ghostSound = gemerkt.ghostSound;
        if (typeof gemerkt.ghostMotor === 'string') car.ghostMotor = gemerkt.ghostMotor;
        if (typeof gemerkt.fahrhilfe === 'string') car.fahrhilfe = gemerkt.fahrhilfe;
        if (typeof gemerkt.padWahl === 'string') car.padWahl = gemerkt.padWahl;
      }
      const frei = gemerkt && garRollenFrei(car).some((r) => r.id === gemerkt.role);
      // v1.5: VOR der Rolle - setCarRole setzt fuer eine Spielerrolle sonst sofort HOCH, und in den ersten
      // 5 s einer Verbindung fragt nur funkPrioNachVerbinden an (Stufe der Rolle, die das Auto dann hat).
      funkPrioNachVerbinden(car);
      const imRennenOhneSpieler = !playerCar && typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'finishing');
      if (imRennenOhneSpieler) setCarRole(car, 'player');
      else if (frei && gemerkt.role !== 'none') setCarRole(car, gemerkt.role);
      else if (!playerCar) setCarRole(car, 'player');
      else setCarRole(car, 'ghost');
      // v1.5: der Fehler vom letzten Mal verschwindet; brauchte es den zweiten Versuch, steht das da.
      if (ersterGrund) verbLageSetzen('hinweis', ersterGrund, true);
      else verbLageSetzen('');
      log(`${garageLabel(car)} verbunden (${garage.length} insgesamt)` + (opt && opt.auto ? ' - automatisch beim Start.' : '.')
          + (ersterGrund ? ' Zweiter, schonender Versuch.' : ''), 'info');
      // v2.0.49: Motorwahl sofort an das verbundene Auto angleichen und kurz SEINEN Motorklang abspielen.
      if (typeof echtTonAnwenden === 'function') echtTonAnwenden();
      playStartFx(car);
    } finally {
      garVerbindetGerade.delete(String(dev.id));
    }
  }

  // ---- BEKANNTE AUTOS BEIM START VERBINDEN (v1.1.3) ----------------------------------------
  // BESTELLT: "Autoconnect beim Starten der App zu Autos, die schon mal verbunden waren und
  // auffindbar sind (wenn nicht mit anderem Geraet verbunden)." Nur in der APK: dort ist die
  // Kennung die MAC-Adresse und bleibt ueber Neustarts gleich, und das Plugin verbindet ohne
  // Auswahlfenster. Im Browser verlangt Web Bluetooth fuer jede Verbindung einen Klick.
  // "Schon mal verbunden" = eine gemerkte Rolle (chc.rollen.v1) oder ein gemerkter Name
  // (chc.cars.v1). Nacheinander, damit sich die Verbindungsaufbauten nicht gegenseitig stoeren;
  // wer nicht antwortet (aus, ausser Reichweite oder an einem anderen Geraet), wird ausgelassen.
  const MAC_RE = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i;
  function autoVerbindenKennungen() {
    const namen = carStore();
    const ids = new Set(Object.keys(carRollenLesen()).concat(Object.keys(namen)));
    return [...ids].filter((id) => MAC_RE.test(id)).map((id) => ({ id, name: (namen[id] && namen[id].name) || 'HYBRID' }));
  }
  let autoVerbindenLaeuft = false;
  async function autoVerbindenStart() {
    const bt = navigator.bluetooth;
    if (!bt || typeof bt.bekanntesGeraet !== 'function' || autoVerbindenLaeuft) return 0;
    if ($('setting-autoverbinden') && !$('setting-autoverbinden').checked) return 0;
    const liste = autoVerbindenKennungen().filter((k) => !garage.some((c) => String(c.device.id) === k.id));
    if (!liste.length) return 0;
    autoVerbindenLaeuft = true;
    let n = 0;
    try {
      if (await bluetoothLageGenau() !== 'ok') return 0;
      for (const k of liste) {
        try {
          const dev = await bt.bekanntesGeraet(k.id, k.name);
          const vorher = garage.length;
          await garageGeraetAufnehmen(dev, { auto: true });
          if (garage.length > vorher) n++;
        } catch (e) {
          log('Automatisch verbinden: ' + k.name + ' (' + k.id + ') nicht erreichbar.', 'info');
        }
      }
    } finally { autoVerbindenLaeuft = false; }
    if (n) showHudToast(t('{n} Auto(s) automatisch verbunden').replace('{n}', n));
    return n;
  }
  // v1.1.45: vor dem automatischen Verbinden alle Verbindungen schliessen, die das Plugin vom letzten Laden der
  // Seite noch haelt (Neuladen nach Update, Sicherung, Direktweg). Sonst hielten sich diese Autos fuer verbunden
  // ("helles Licht"), warben nicht mehr - und waren nur ueber das Ladegeraet zurueckzuholen.
  setTimeout(async () => {
    try {
      const b = window.OMEGA_BRUECKE;
      if (b && typeof b.alleSchliessen === 'function' && !garage.length) {
        const r = await b.alleSchliessen();
        if (r && r.anzahl) {
          log('Beim Start ' + r.anzahl + ' alte Verbindung(en) geschlossen.', 'info');
          await new Promise((ok) => setTimeout(ok, 1500));   // das Auto wirbt erst wieder, wenn es die Trennung bemerkt
        }
      }
    } catch (e) { /* aeltere APK ohne die Methode */ }
    autoVerbindenStart().catch(() => {});
  }, 1500);
  // Beim Verlassen der Seite (Neuladen, Update) alle Autos trennen, statt die Verbindungen haengen zu lassen.
  window.addEventListener('pagehide', () => {
    for (const c of garage) {
      c.trennend = true;
      try { c.device.gatt.disconnect(); } catch (e) { /* schon weg */ }
    }
  });

  // Per-car telemetry. Byte 12 is the tile code, byte 11 the tile counter, byte 3 a
  // rotation signal. lastCodeAt is what the ghost's off-track cut-out is built on.
  // e.target.value ist ein DataView, und ein DataView muss NICHT bei 0 seines Puffers
  // anfangen. new Uint8Array(v.buffer) ignoriert byteOffset und byteLength und liest damit ab
  // Pufferanfang - bei einem versetzten View sind das die falschen Bytes, und zwar stumm.
  // Genau dazu passt der Befund "Byte 12 meldet ueber 795 Pakete zu 100 Prozent 0x01".
  function notifyBytes(v) {
    return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  }

  // ---- MELDETAKT UEBERWACHEN (v1.1.45) -----------------------------------------------------
  // GEMELDET: mit 3 NPCs und Safety Car wieder Verzoegerung, nach Neuverbinden und einer Runde war es gut.
  // Android geht nach einiger Zeit oft vom schnellen Verbindungsintervall zurueck, und angefordert wurde es nur
  // beim Verbinden (und 5 s danach). Ein Auto meldet sich normal etwa alle 45 ms; liegt der geglaettete Abstand
  // laenger als MELDE_LANGSAM_MS darueber, wird die hohe Prioritaet erneut angefordert - hoechstens alle 20 s.
  // v1.2.45 BESTELLT (Latenz mit 2 Spielern + NPCs): vorher ab 75 ms gleitendem Meldeabstand alle 20 s je
  // Auto neu angefordert. Ein Auto meldet schon allein alle 61-69 ms, mit vier Autos auf einem billigen
  // Adapter lag es dauerhaft darueber - dann handelte das Handy etwa alle 5 s mit irgendeinem Auto die
  // Verbindung neu aus, und jede Neuverhandlung kann den Funk stocken lassen. Jetzt: erst wenn ein Auto
  // MELDE_LANGSAM_DAUER_MS lang ueber MELDE_LANGSAM_MS liegt, und nur EINMAL je Verbindung (car.rx).
  const MELDE_LANGSAM_MS = 120, MELDE_LANGSAM_DAUER_MS = 5000, MELDE_PRIO_COOLDOWN_MS = 4000;
  let meldetaktPrioLetztAt = -Infinity, meldetaktPrioLetztCar = null;
  // Latenz (WIP): die letzten MELDE_RING_N Abstaende je Auto fuer "Funk je Auto" - ein Ringpuffer fester
  // Groesse, einmal je Auto angelegt; je Meldung nur ein Eintrag, keine Allokation.
  const MELDE_RING_N = 64;
  function meldetaktBeobachten(car, jetzt) {
    if (car.meldungAt) {
      const d = Math.min(1000, jetzt - car.meldungAt);
      if (!car.meldeRing) { car.meldeRing = new Float32Array(MELDE_RING_N); car.meldeRingI = 0; car.meldeRingN = 0; }
      car.meldeRing[car.meldeRingI] = d;
      car.meldeRingI = (car.meldeRingI + 1) % MELDE_RING_N;
      if (car.meldeRingN < MELDE_RING_N) car.meldeRingN++;
      car.meldeAbstand = car.meldeAbstand === undefined ? d : car.meldeAbstand + (d - car.meldeAbstand) * 0.05;
      const b = window.OMEGA_BRUECKE;
      if (car.meldeAbstand > MELDE_LANGSAM_MS) {
        if (!car.langsamSeit) car.langsamSeit = jetzt;
      } else car.langsamSeit = 0;
      // v1.3.15 / v2.1.60: mit "Funkprioritaet beim Start" nur noch fuer gesteuerte Autos; ausserdem
      // niemals waehrend ein weiteres Auto gerade verbindet, und nicht fuer mehrere Autos gleichzeitig
      // innerhalb von MELDE_PRIO_COOLDOWN_MS (verhindert BLE-Neuverhandlungs-Stuerme bei 2-4 Spielern).
      const verbindeLaeuft = typeof garVerbindetGerade !== 'undefined' && garVerbindetGerade.size > 0;
      const anderAutoKuerzlich = meldetaktPrioLetztCar && meldetaktPrioLetztCar !== car
        && (jetzt - meldetaktPrioLetztAt) >= 0 && (jetzt - meldetaktPrioLetztAt) < MELDE_PRIO_COOLDOWN_MS;
      if (car.langsamSeit && jetzt - car.langsamSeit > MELDE_LANGSAM_DAUER_MS && car.prioFuerRx !== car.rx
          && !verbindeLaeuft && !anderAutoKuerzlich
          && b && typeof b.prioritaetHoch === 'function' && (!funkPrioAn() || funkPrioGesteuert(car))) {
        car.prioFuerRx = car.rx;
        car.prioAt = jetzt;
        meldetaktPrioLetztAt = jetzt;
        meldetaktPrioLetztCar = car;
        b.prioritaetHoch(car.device.id);
        log(garageLabel(car) + ': Meldungen nur alle ' + Math.round(car.meldeAbstand) + ' ms - schnelles Verbindungsintervall neu angefordert.', 'info');
      }
    }
    car.meldungAt = jetzt;
  }

  // ---- FUNKPRIORITAET BEIM START (v1.3.15, WIP) ----------------------------------------------
  // GEFRAGT: "Waere es sinnvoll, vor dem Rennstart kurz die Bluetooth-Verbindungen zu sortieren, damit die
  // gesteuerten Autos minimale Latenz haben? Klappt das waehrend der Startampel?" Eine Reihenfolge gibt es
  // nicht - Android vergibt je Verbindung ein Verbindungsintervall. Also eine PRIORITAET: gesteuerte Autos
  // (Spieler 1-3) HIGH, alle anderen (NPC, Safety Car, Reinigungswagen, Aus) BALANCED, damit sie dem
  // Adapter nicht dieselben kurzen Zeitfenster abnehmen. Zu Beginn des Countdowns (startRaceCountdown,
  // 70-race.js): dort stehen alle Autos 4-6 s, eine Neuaushandlung stoert niemanden, ein eigener
  // Ladebildschirm ist nicht noetig. GESTAFFELT (FUNK_PRIO_ABSTAND_MS je Auto, gesteuerte zuerst), damit
  // nicht alle Neuaushandlungen auf einmal laufen. Nichts davon im 45-ms-Takt. Im Browser fehlt
  // OMEGA_BRUECKE.prioritaetSetzen (nur in der App), dann geschieht nichts.
  const FUNK_PRIO_ABSTAND_MS = 150;
  function funkPrioAn() {
    const cb = $('setting-funk-prio');
    return !cb || !!cb.checked;
  }
  function funkPrioGesteuert(car) {
    if (!car) return false;
    if (car === playerCar || /^player\d?$/.test(String(car.role || ''))) return true;
    return typeof spielerNrVon === 'function' && spielerNrVon(car) > 0;
  }
  let funkPrioLauf = 0;
  // opt.autos / opt.planen nur fuer den Selbsttest (Attrappen statt garage und setTimeout).
  function funkPrioritaetVorStart(opt) {
    opt = opt || {};
    if (!funkPrioAn()) return 0;
    const b = window.OMEGA_BRUECKE;
    if (!b || typeof b.prioritaetSetzen !== 'function') return 0;
    const planen = opt.planen || ((fn, ms) => setTimeout(fn, ms));
    const verbunden = (c) => !!(c && !c.sim && c.device && c.device.id && c.device.gatt
      && c.device.gatt.connected !== false && !(c.rx && c.rx.verbindungWeg));
    const autos = (opt.autos || garage).filter(verbunden);
    // Gesteuerte zuerst in strikter Spielerreihenfolge (Spieler 1 -> 2 -> 3 -> 4), danach NPCs & Co.
    const spRang = (c) => {
      if (c === playerCar || c.role === 'player') return 1;
      const m = /^player(\d+)$/.exec(String(c.role || ''));
      return m ? Number(m[1]) : 9;
    };
    const gest = autos.filter(funkPrioGesteuert).sort((a, b) => spRang(a) - spRang(b));
    const liste = gest.concat(autos.filter((c) => !funkPrioGesteuert(c)));
    const lauf = ++funkPrioLauf;
    liste.forEach((car, i) => {
      const stufe = funkPrioGesteuert(car) ? 'hoch' : 'ausgewogen';
      const los = () => {
        if (lauf !== funkPrioLauf || !verbunden(car)) return;
        car.funkPrioStufe = stufe;
        let p = null;
        try { p = b.prioritaetSetzen(car.device.id, stufe); } catch (e) { p = Promise.resolve({ ok: false, grund: String(e) }); }
        Promise.resolve(p).then((r) => {
          const ok = !r || r.ok !== false;
          log(garageLabel(car) + ': Funkprioritaet ' + (stufe === 'hoch' ? 'HOCH (gesteuert)' : 'AUSGEWOGEN')
              + (ok ? '' : ' - nicht gesetzt (' + ((r && r.grund) || '?') + ')')
              + (r && r.weg ? ' [' + r.weg + ']' : ''), ok ? 'info' : 'warn');
          verbProto(car, 'Priorität', (stufe === 'hoch' ? 'HOCH' : 'AUSGEWOGEN') + ' (Start)' + (ok ? '' : ' nicht gesetzt: ' + ((r && r.grund) || '?')));
        }, () => {});
      };
      if (i === 0) los(); else planen(los, i * FUNK_PRIO_ABSTAND_MS);
    });
    return liste.length;
  }
  // v1.3.132: EIN Auto auf eine Stufe, nur beim Zustandswechsel (Safety Car: Ein- und Ausparken HOCH, danach
  // AUSGEWOGEN) - nie im Takt. Gleiche Stufe wie zuletzt gesetzt: nichts. Im Browser (ohne Bruecke) nichts.
  // immer = true: auch bei gleicher gemerkter Stufe anfragen (nach dem Verbinden: Android faellt nach der
  // Dienstsuche oft auf 30-50 ms zurueck, siehe 05-app-bruecke.js).
  function funkPrioEinzeln(car, stufe, grund, immer) {
    if (!car || car.sim || (car.funkPrioStufe === stufe && !immer) || !funkPrioAn()) return false;
    const b = window.OMEGA_BRUECKE;
    if (!b || typeof b.prioritaetSetzen !== 'function') return false;
    if (!(car.device && car.device.id && car.device.gatt && car.device.gatt.connected !== false && !(car.rx && car.rx.verbindungWeg))) return false;
    car.funkPrioStufe = stufe;
    let p = null;
    try { p = b.prioritaetSetzen(car.device.id, stufe); } catch (e) { p = Promise.resolve({ ok: false, grund: String(e) }); }
    Promise.resolve(p).then((r) => {
      const ok = !r || r.ok !== false;
      log(garageLabel(car) + ': Funkprioritaet ' + (stufe === 'hoch' ? 'HOCH' : 'AUSGEWOGEN') + ' (' + grund + ')'
          + (ok ? '' : ' - nicht gesetzt (' + ((r && r.grund) || '?') + ')'), ok ? 'info' : 'warn');
      verbProto(car, 'Priorität', (stufe === 'hoch' ? 'HOCH' : 'AUSGEWOGEN') + ' (' + grund + ')' + (ok ? '' : ' nicht gesetzt: ' + ((r && r.grund) || '?')));
    }, () => {});
    return true;
  }
  // ---- FUNKPRIORITAET AUCH OHNE AMPEL (Latenz, WIP) ------------------------------------------
  // GEFRAGT (Latenz mit 2 Spielern + NPCs): "Neu-Priorisierung waehrend Ampel - klappt das auch bei Training?
  // Da gibt es naemlich keine Ampel." Bis hierher setzte nur der Countdown die Stufen; Training, freie Fahrt
  // und jedes (Neu-)Verbinden liessen ALLE Autos auf HIGH (die Bruecke fragte 5 s nach dem Verbinden blind
  // HIGH nach, auch fuer NPCs). Jetzt:
  //   - Trainingsstart und "Losfahren" in der Garage rufen funkPrioritaetVorStart wie der Countdown,
  //   - nach dem (Neu-)Verbinden fragt die APP nach FUNK_PRIO_NACH_VERBINDEN_MS die Stufe der Rolle an
  //     (statt der blinden HIGH-Nachforderung der Bruecke, die dafuer prioNachVerbindenSelbst fragt),
  //   - ein Rollenwechsel setzt die Stufe entprellt nach, aber nur, solange nichts faehrt.
  // Schalter "Funkprioritaet beim Start" aus: alles wie vorher (Bruecke fragt HIGH nach, sonst nichts).
  const FUNK_PRIO_NACH_VERBINDEN_MS = 5000, FUNK_PRIO_ROLLE_MS = 1000;
  function funkPrioSollStufe(car) { return funkPrioGesteuert(car) ? 'hoch' : 'ausgewogen'; }
  // Faehrt gerade etwas? Countdown/Rennen, ein laufender NPC (auch freie Fahrt) oder ein rollendes Spielerauto.
  function funkPrioFahrtLaeuft() {
    if (typeof raceState !== 'undefined' && (raceState === 'countdown' || raceState === 'racing' || raceState === 'finishing')) return true;
    if (garage.some((c) => c && c.ghost && c.ghost.running)) return true;
    try {
      if (Math.abs(physEngine.state.speedKmh) > 0.01) return true;
      for (const z of zusatzPlaetze()) if (z.car && z.motor && Math.abs(z.motor.state.speedKmh) > 0.01) return true;
    } catch (e) { /* beim Laden */ }
    return false;
  }
  // Nach dem (Neu-)Verbinden: die Stufe der Rolle, einmal, nach FUNK_PRIO_NACH_VERBINDEN_MS. Gehoert zum
  // Verbindungsaufbau (die Bruecke fragte an derselben Stelle immer HIGH nach), auch waehrend eines Rennens.
  // opt.planen nur fuer den Selbsttest.
  let funkPrioNachVerbLetztZiel = 0;
  function funkPrioNachVerbinden(car, opt) {
    if (!car || car.sim || !funkPrioAn()) return false;
    const hatTestPlaner = !!(opt && opt.planen);
    const planen = hatTestPlaner ? opt.planen : ((fn, ms) => setTimeout(fn, ms));
    const rx = car.rx;
    let warteMs = FUNK_PRIO_NACH_VERBINDEN_MS;
    if (!hatTestPlaner) {
      // v2.1.60: Bei mehreren Autos (z. B. Auto-Connect) 5-s-Prioritaetsanfragen sauber staffeln
      // (mind. 450 ms Abstand), damit nie zwei GATT-Verhandlungen zugleich auf den BLE-Chip treffen.
      const jetzt = performance.now();
      const soll = Math.max(jetzt + FUNK_PRIO_NACH_VERBINDEN_MS, funkPrioNachVerbLetztZiel + 450);
      funkPrioNachVerbLetztZiel = soll;
      warteMs = Math.max(FUNK_PRIO_NACH_VERBINDEN_MS, Math.round(soll - jetzt));
    }
    car.funkPrioNachVerbindenBis = performance.now() + warteMs + 500;
    const ausfuehren = () => {
      if (garage.indexOf(car) < 0 || car.rx !== rx) { car.funkPrioNachVerbindenBis = 0; return; }
      if (!hatTestPlaner && garVerbindetGerade.size > 0) {
        // Noch ein anderes Auto im Verbindungsaufbau -> schonend 1,5 s warten statt hineinzuverhandeln.
        car.funkPrioNachVerbindenBis = performance.now() + 2000;
        planen(ausfuehren, 1500);
        return;
      }
      car.funkPrioNachVerbindenBis = 0;
      funkPrioEinzeln(car, funkPrioSollStufe(car), 'verbunden', true);
    };
    planen(ausfuehren, warteMs);
    return true;
  }
  // Rollenwechsel: alle verbundenen Autos auf die Stufe ihrer Rolle (nur geaenderte, siehe funkPrioEinzeln).
  // Faehrt etwas, bleibt es beim Stand - der naechste Start (Countdown, Training, Losfahren) setzt ohnehin.
  // Autos im Verbindungsaufbau ueberlaesst es funkPrioNachVerbinden. Rueckgabe: Zahl der Anfragen, -1 = faehrt.
  // v1.5.3: HOCHSTUFEN GILT SOFORT, auch waehrend der Fahrt.
  // v2.1.60: Im Live-Betrieb niemals waehrend eines laufenden BLE-Verbindungsaufbaus und bei >= 2 Autos
  // gestaffelt (FUNK_PRIO_ABSTAND_MS), damit Android nie mehrere Prioritaets-Neuverhandlungen parallel bekommt.
  let funkPrioRolleLauf = 0;
  function funkPrioRolleAnwenden(opt) {
    if (!funkPrioAn()) return 0;
    const testModus = !!(opt && opt.autos);
    if (!testModus && garVerbindetGerade.size > 0) {
      funkPrioRolleGeaendert();
      return 0;
    }
    const faehrt = funkPrioFahrtLaeuft();
    const jetzt = performance.now();
    const faellig = [];
    let offen = false;
    for (const car of (testModus ? opt.autos : garage)) {
      if (!car || car.sim || (car.funkPrioNachVerbindenBis && jetzt < car.funkPrioNachVerbindenBis)) continue;
      const soll = funkPrioSollStufe(car);
      if (faehrt && soll !== 'hoch') { if (car.funkPrioStufe !== soll) offen = true; continue; }
      if (car.funkPrioStufe !== soll) faellig.push({ car, soll });
    }
    if (!faellig.length) return faehrt && offen ? -1 : 0;
    // Gesteuerte Autos (hoch) immer vor Herabstufungen (ausgewogen).
    faellig.sort((a, b) => (a.soll === 'hoch' ? 0 : 1) - (b.soll === 'hoch' ? 0 : 1));
    if (testModus || faellig.length === 1) {
      let n = 0;
      for (const f of faellig) if (funkPrioEinzeln(f.car, f.soll, 'Rolle')) n++;
      return faehrt && !n && offen ? -1 : n;
    }
    const lauf = ++funkPrioRolleLauf;
    let n = 0;
    faellig.forEach((f, i) => {
      const los = () => {
        if (lauf !== funkPrioRolleLauf || garVerbindetGerade.size > 0) return;
        funkPrioEinzeln(f.car, f.soll, 'Rolle');
      };
      if (i === 0) { if (funkPrioEinzeln(f.car, f.soll, 'Rolle')) n++; }
      else { setTimeout(los, i * Math.max(FUNK_PRIO_ABSTAND_MS, 250)); n++; }
    });
    return n;
  }
  let funkPrioRolleUhr = null;
  function funkPrioRolleGeaendert() {
    if (!funkPrioAn()) return;
    if (funkPrioRolleUhr) clearTimeout(funkPrioRolleUhr);
    funkPrioRolleUhr = setTimeout(() => { funkPrioRolleUhr = null; funkPrioRolleAnwenden(); }, FUNK_PRIO_ROLLE_MS);
  }
  // Fuer die Bruecke (05-app-bruecke.js): uebernimmt die App die Prioritaet nach dem Verbinden dieses Geraets?
  // Dann entfaellt dort die blinde HIGH-Nachforderung. Nur fuer Autos der Garage (bzw. im Garagen-Aufbau).
  function funkPrioNachVerbindenSelbst(id) {
    if (!funkPrioAn()) return false;
    const k = String(id);
    return garVerbindetGerade.has(k) || garage.some((c) => c.device && String(c.device.id) === k);
  }
  // v2.1.60: Sagt der Android-Bruecke, ob bereits ein anderes echtes BLE-Auto verbunden ist.
  // Dann verbindet jedes weitere Auto automatisch im schonenden Modus (600 ms Pause, kein 1-s-HIGH-Burst).
  function funkMehrereAutosAktiv(id) {
    const k = String(id || '');
    return garage.some((c) => c && !c.sim && c.device && String(c.device.id) !== k
      && c.device.gatt && c.device.gatt.connected !== false);
  }
  if (window.OMEGA_BRUECKE) {
    window.OMEGA_BRUECKE.prioNachVerbindenSelbst = funkPrioNachVerbindenSelbst;
    window.OMEGA_BRUECKE.mehrereAutosAktiv = funkMehrereAutosAktiv;
  }

  // ---- FUNK JE AUTO (Latenz, WIP) -------------------------------------------------------------
  // BESTELLT: je verbundenes Auto eine Zeile unter Optionen > System - Name/Rolle, Weg (direkt, Plugin,
  // gesperrt mit Restzeit), geschrieben/wiederholt/verworfen, Meldeabstand (Mittel/p95 aus dem Ringpuffer)
  // und die zuletzt gesetzte Funkprioritaet. Gerechnet nur, wenn die Ansicht offen ist, hoechstens 2x/s.
  function funkMeldeStat(car) {
    const n = car && car.meldeRing ? car.meldeRingN : 0;
    if (!n) return null;
    const a = Array.prototype.slice.call(car.meldeRing, 0, n).sort((x, y) => x - y);
    let summe = 0;
    for (let i = 0; i < n; i++) summe += a[i];
    return { mittel: summe / n, p95: a[Math.min(n - 1, Math.floor(n * 0.95))], n };
  }
  function funkJeAutoZeilen(autosArg) {
    const b = window.OMEGA_BRUECKE;
    const autos = (autosArg || garage).filter((c) => c && !c.sim && c.device);
    if (!autos.length) return t('keine Autos verbunden');
    return autos.map((car) => {
      const r = GAR_ROLLEN.find((x) => x.id === car.role);
      const rolle = r ? t(r.name) : String(car.role || '');
      let weg;
      if (b && typeof b.omegaInfoAuto === 'function') {
        const o = b.omegaInfoAuto(car.device.id) || {};
        weg = (o.weg || 'Plugin')
          + (o.gesperrtMs > 0 ? ' (' + t('gesperrt noch {n} s').replace('{n}', Math.ceil(o.gesperrtMs / 1000)) + ')' : '');
        const z = o.zaehler;
        if (z) weg += ' \u00b7 ' + z.geschrieben + ' ' + t('geschrieben') + ', ' + z.wiederholt + ' ' + t('wiederholt')
          + ', ' + z.verworfen + ' ' + t('verworfen');
      } else {
        weg = 'Web Bluetooth';
      }
      const m = funkMeldeStat(car);
      const stufe = car.funkPrioStufe === 'hoch' || car.funkPrioStufe === 'ausgewogen' ? t(car.funkPrioStufe)
        : (car.funkPrioStufe || '\u2013');
      return garageLabel(car) + ' (' + rolle + '): ' + t('Weg') + ' ' + weg
        + ' \u00b7 ' + t('Meldungen') + ' ' + (m ? Math.round(m.mittel) + '/' + Math.round(m.p95) + ' ms' : '\u2013')
        + ' \u00b7 ' + t('Prio') + ' ' + stufe;
    }).join('\n');
  }
  let funkJeAutoSeite = null;
  setInterval(() => {
    const el = $('funk-je-auto');
    if (!el) return;
    if (!funkJeAutoSeite) funkJeAutoSeite = el.closest('.tabpage');
    if (funkJeAutoSeite && !funkJeAutoSeite.classList.contains('active')) return;   // ohne Layout
    if (!el.offsetParent) return;
    const text = funkJeAutoZeilen();
    if (el.textContent !== text) el.textContent = text;
  }, 500);
  function onCarNotify(car, e) {
    const b = notifyBytes(e.target.value);
    if (b.length < 16) return;
    // DIAGNOSE (temporaer, Latenz): wie lange die Verarbeitung einer Meldung dauert.
    const diag = window.MT_DIAG, t0 = diag ? performance.now() : 0;
    try {
    meldetaktBeobachten(car, performance.now());
    if (rennPauseAktiv()) {
      car.tileCode = b[12]; car.tileCount = b[11];
      car.lastCodeAt = rennZeitJetzt();
      car.battery = akkuGlaetten(car, b[10], rennZeitJetzt());
      if (typeof akkuMitschreiben === 'function') akkuMitschreiben(car, b[10], b[11], performance.now());
      if (car.race) zielSperreFlanke(car.race, b);
      if (car === playerCar) handleDashboardBytes(b);
      return;
    }
    recNotify(b, garageLabel(car));
    // Lap timing for EVERY connected car, whatever its role: the start/finish code arrives
    // on its own notify stream, so there is no reason to only count the player's laps.
    carRaceNotify(car, b);
    // The player's car also drives the dashboard. Without this a car connected through the
    // Garage alone had no telemetry at all, because the dashboard subscription hangs off
    // the BLE explorer's discovery, which the Garage does not use.
    if (car === playerCar) handleDashboardBytes(b);
    // Aufnahme-Modus: Start/Ziel-Ueberfahrten waehrend einer laufenden Aufzeichnung
    // mitschreiben (90c-macro-track.js) - EIGENER Zustand, nicht ueber car.race/
    // raceState, die eine laufende Wertung voraussetzen und ausserhalb eines
    // gestarteten Rennens gar nichts in car.race.laps ablegen wuerden.
    if (recording && car === playerCar) aufnahmeRundenTick(b);
    const code = b[12];
    // Der Monitor bekommt JEDEN Wert, auch die, die alles andere hier verwirft - er ist
    // genau dafuer da, einen unbekannten Code zu finden.
    //
    // Und er bekommt sie von JEDEM Auto. Vorher stand hier "nur vom gesteuerten Auto, oder
    // von allen wenn es keines gibt" - wer ein Auto als Ghost ueber ein Muster schiebt und
    // gleichzeitig ein anderes steuert, bekam damit nichts zu sehen und musste glauben, der
    // Monitor sei kaputt. Ein Messwerkzeug, das Pakete nach Rolle verwirft, verwirft genau
    // die, die man messen wollte.
    cmTick(code, b, car);
    latNotify(car, b);
    shakeNotify(car, b);
    if (typeof evoNotify === 'function') evoNotify(car, b);
    // 0x00 is a valid REPORT but not a valid READING, so it must not refresh the
    // last-seen-code timestamp — otherwise a car sitting beside the track looks alive.
    if (code !== 0xff && code !== TILE_OFFTRACK) {
      car.lastCodeAt = rennZeitJetzt();
      // v1.4.48: ein gueltiger Code nach dem Wechsel Ausdruck -> Bahn hebt die Autopilot-Sperre auf (apBahnCodeFehlt).
      if (car.bahnCodeFehlt) car.bahnCodeFehlt = false;
      // v0.9.64: der letzte GUELTIGE Code. Der Abgangsmelder braucht ihn als Gegenprobe:
      // war der zuletzt gelesene Code eine Kurve/Haarnadel, liest der Ghost dort 0x00, weil
      // er (unter der Leseschwelle) langsam ist - nicht, weil er neben der Bahn liegt.
      car.lastCode = code;
    }
    if (code !== car.tileCode) { car.tileCode = code; }
    if (car.tileCount !== b[11]) { car.tileCount = b[11]; car.tileAt = rennZeitJetzt(); }
    // v2.1.69: OmegaSim Open Firmware Telemetrie-Erweiterung (Byte 4 = 0x4F 'O', Byte 5 = Caps,
    // Byte 6 = int8 Querlage -127..+127, Byte 7 = optische Konfidenz 0..255, Byte 8 = extTile).
    // Stock-Autos senden hier immer 0x00 -> 100 % abwaertskompatibel ohne Handshake!
    if (b.length >= 19 && b[4] === 0x4f) {
      car.omegaFwCaps = b[5];
      car.omegaFwExtTile = b[8];
      car.omegaFwVer = b[16] + '.' + b[17] + '.' + b[18];
      if ((b[5] & 0x01) && b[7] > 20) {
        const qRaw = b[6] >= 128 ? b[6] - 256 : b[6];
        const qNorm = Math.max(-1, Math.min(1, qRaw / 127));
        car.querIst = qNorm;
        car.querIstConf = b[7];
        car.querIstAt = rennZeitJetzt();
        if (car.ghost) {
          car.ghost.querIst = qNorm;
          car.ghost.querSoll = qNorm;
        }
      }
    }
    // v2.1.57: Sofortiger 0-ms-Stopp fuer echte NPCs direkt im BLE-Empfang, sobald 0x0F (Boxenbucht) gemeldet wird:
    // verhindert 45-90 ms Nachschub-Pakete (drive=0,32) bis zum naechsten ghostTick, die das Auto weiter Richtung Ausgang schieben.
    if (!car.sim && (code === CODE_BOX_BUCHT || code === CODE_PIT) && car.ghost && car.ghost.running
        && car.ghost.pit && car.ghost.pit.ort === 'boxengasse' && car.ghost.pit.phase === 'box_einfahrt') {
      car.ghost.pit.boxGesehen = true;
      car.ghost.pit.boxBayAt = rennZeitJetzt();
      npcBoxStehen(car);
      if (car.ghost.engine) {
        car.ghost.engine.state.speedKmh = 0;
        car.ghost.engine.state.virtualSpeed = 0;
      }
      if (typeof writeToCar === 'function') {
        const lStop = LIGHT_HEAD | (ghostCfg.railMode ? RAIL_MODE.b14bit : trackModeBit()) | LIGHT_BRAKE;
        writeToCar(car, 0, 0, lStop, car.modeBytes);
      }
    }
    // ---- DAS ABSEITS VON AUTO 2, aus SEINEN Bytes --------------------------------
    //
    // Fuer Auto 1 macht das handleDashboardBytes() in 70-race.js - und das laeuft nur fuer
    // das Fahrerauto (die Zeile `if (car === playerCar)` ein paar Zeilen weiter unten).
    // Auto 2 hat denselben Anspruch auf die entprellte Antwort: davon haengen seine
    // Abseits-Drosselung, sein Rumpeln und die Frage ab, ob die Fahrhilfe die Lenkung
    // hergeben muss.
    //
    // ENTPRELLT und nicht car.tileCode direkt: Byte 12 flattert, ein einzelnes 0x00
    // zwischen guten Lesungen ist Rauschen - dieselbe Begruendung wie bei offtrackEinMs.
    const zNr = zweiSpieler ? spielerNrVon(car) : 0;
    if (zNr >= 2) {
      offtrackMelden((b[12] & 0xff) === TILE_OFFTRACK, zNr);
      // ---- UND DIE CRASHERKENNUNG, aus SEINEN Bytes 1 und 3 ----------------------
      //
      // Dieselbe Funktion wie fuer Auto 1, mit eigenem gleitenden Mittel und eigener
      // Sperrzeit (crashLage in 70-race.js). Ein zweiter Detektor waere eine zweite Kopie
      // derselben Schwellenlogik - und zwei Kopien laufen auseinander.
      //
      // WICHTIG, dass es HIER steht und nicht in handleDashboardBytes(): das laeuft nur
      // fuer das Fahrerauto. Genau deshalb hatte Auto 2 bis v0.6.46 keinen Schaden.
      detectCrash(b, zNr);
    } else if (car.role === 'ghost' && typeof rammMessenGeist === 'function') {
      rammMessenGeist(car, b);
    }
    // BESTELLT: "Streckenscan ... button in der garage." Eigener Verbraucher, siehe die
    // Begruendung bei garageScan in 60-track.js - laeuft nur fuer SEIN Auto.
    if (typeof garageScan !== 'undefined' && garageScan.aktiv && garageScan.car === car) {
      garageScanTick(b);
    }
    // Lernen laeuft nur, wenn nicht gerade aus der Garage gescannt wird - beide gleichzeitig
    // in dieselbe Karte schreiben zu lassen waere ein Wettlauf. Sonst haette der Garagenscan
    // seine eigene, GEPRUEFTE Runde noch nicht fertig, waehrend learnTick() schon eine
    // UNGEPRUEFTE committet - genau die Pruefung, die bestellt wurde.
    const garagenscanLaeuft = typeof garageScan !== 'undefined' && garageScan.aktiv;
    if (!garagenscanLaeuft && (car === playerCar || car.role === 'ghost')) {
      // Das erste passende Auto bekommt das Lernen und behaelt es, bis zurueckgesetzt wird.
      // Der Fahrer hat Vorrang: er faehrt die Runde bewusst, ein Ghost faehrt, was er kann.
      if (!learn.car || (car === playerCar && learn.car !== playerCar)) {
        if (learn.car !== car) { learnReset(); learn.car = car; }
      }
      if (learn.car === car) learnTick(b);
    }
    car.yaw = b[3] > 127 ? b[3] - 256 : b[3];
    // v0.9.87: geglaettet (Maximum der letzten 5 s) - unter Gas sackt die Spannung ab, und
    // der Rohwert sprang dann um bis zu zehn Prozent.
    car.battery = akkuGlaetten(car, b[10], rennZeitJetzt());
    // v1.5 (WIP): Akku-Aufzeichnung fuer die Kennlinie (98n-akku-aufzeichnung.js).
    if (typeof akkuMitschreiben === 'function') akkuMitschreiben(car, b[10], b[11], performance.now());
    } finally {
      if (diag) { diag.notifyN++; diag.notifyMs += performance.now() - t0; }
    }
  }

  function stopGhost(car) {
    npcBoxKlang(car, false);                            // v1.2.4: die Ratsche der Box mit anhalten
    if (car.ghost) car.ghost.aufstellZiel = null;      // v0.9.22: Aufstellung endet mit
    // v0.9.61 (D8): die Motorstimme des Ghosts mit anhalten.
    if (car.ghost && typeof ghostStimmeStoppen === 'function') ghostStimmeStoppen(car);
    // AUCH den wartenden setTimeout, nicht nur den laufenden Zeitgeber - siehe
    // ghostTaktLoeschen(). Ein Halt in den ersten Millisekunden nach dem Start liess sonst
    // einen Zeitgeber zurueck, den niemand mehr kannte.
    ghostTaktLoeschen(car);
    // DEN BOXENSTOPP MIT AUFRAEUMEN, und das ist ein Fehler, der ohne Messung teuer
    // geworden waere. Hier stand nur running und finish. g.pit blieb stehen, und weil
    // pitInhaberGueltig() einen Anspruch nur dann verwirft, wenn das Auto keinen Stopp mehr
    // hat ODER nicht mehr in der Garage steht, blieb der Boxenplatz besetzt: im Rennen
    // bleibt das Auto in der Garage.
    //
    // Folge waere gewesen: wer ein Rennen beendet, waehrend ein Ghost in der Box steht,
    // haette danach nie wieder einen Boxenstopp gesehen - und die Ursache staende nirgends.
    // In der Simulation faellt es nicht auf, weil die dort neue Autos baut und die Heilung
    // ueber die Garage greift.
    if (car.ghost) {
      car.ghost.running = false;
      car.ghost.finish = null;
      car.ghost.pit = null;
      car.ghost.randHalt = null;
      pitPlatzRaeumen(car);
    }
    if (car.rx) writeToCar(car, 0, 0, trackModeBit() | LIGHT_HEAD);
    car.haltPaket = { lenk: 0, licht: trackModeBit() | LIGHT_HEAD };
    stoppNachsenden(car);
    // Der Knopf "Ghosts anhalten" haengt daran. Hier und nicht an den sieben Aufrufstellen:
    // eine davon wird sonst vergessen, und dann steht ein scharfer Knopf ohne Ghost.
    refreshGarageGo();
  }
  // v1.1.20 GEMELDET: "Nach Rennen beenden muessen sofort ALLE NPCs stehen bleiben. Aktuell fahren manche
  // noch weiter." stopGhost() schickte den Halt EINMAL, und writeToCar() verwirft ein Paket, solange das
  // vorige noch unterwegs ist (auf dem Plugin-Weg bis 300 ms) - dann kam der Halt nie an, und das Auto
  // fuhr mit seinem letzten Befehl weiter, bis man es abschaltete. Jetzt geht der Halt STOPP_NACHSENDEN_MS
  // lang im Sendetakt nach, solange das Auto nicht wieder faehrt oder gesteuert wird.
  // v1.1.23: 3 s statt 1,5 s - GEMELDET: "Beim Rennen beenden muessen sofort alle Autos stehen bleiben.
  // Das tun sie jetzt wieder nicht." (Dazu kippte der Funkweg, siehe omegaBleBereit in 05-app-bruecke.js.)
  const STOPP_NACHSENDEN_MS = 3000;
  function stoppNachsenden(car) {
    if (!car || !car.rx) return;
    car.stoppBis = rennZeitJetzt() + STOPP_NACHSENDEN_MS;
    if (car.stoppTakt) return;
    car.stoppTakt = setInterval(() => {
      const gesteuert = car === playerCar || (typeof spielerNrVon === 'function' && spielerNrVon(car) >= 2);
      if (rennZeitJetzt() > car.stoppBis || !car.rx || garage.indexOf(car) < 0 || gesteuert
          || (car.ghost && car.ghost.running)) {
        clearInterval(car.stoppTakt); car.stoppTakt = null;
        return;
      }
      // Das LETZTE Haltpaket (das Safety Car haelt z. B. mit Licht aus und leicht eingeschlagenen Raedern).
      const h = car.haltPaket || { lenk: 0, licht: trackModeBit() | LIGHT_HEAD };
      writeToCar(car, h.lenk, 0, h.licht);
    }, CONTROL_SEND_INTERVAL_MS * 3);   // v1.1.24: alle 135 ms statt 45 ms - bei vielen NPCs verstopfte der Halt sonst selbst den Funk
  }

  function removeCar(car) {
    stopGhost(car);
    const i = garage.indexOf(car);
    if (i >= 0) garage.splice(i, 1);
    if (playerCar === car) {
      if (typeof skFreiAbschliessen === 'function') { try { skFreiAbschliessen(); } catch (e) { /* egal */ } }
      playerCar = null;
    }
    // v0.9.15 / v2.1.69: auch Zusatzspieler (P2..P4) vollstaendig aufraeumen (Motor, RC, Box, Ton, Cockpit).
    for (const z of zusatzPlaetze()) {
      if (z.car === car) {
        if (typeof boxEndeVon === 'function') boxEndeVon(z, 'abgebrochen');
        if (typeof stopPitLoopsFuer === 'function') stopPitLoopsFuer(z.nr);
        z.car = null; z.steer = 0; z.throttle = 0; z.outSteer = 0; z.outThrottle = 0; z.outBrake = 0;
        z.apTakt = false; z.apVorher = false; z.apLenkt = false;
        if (z.motor && typeof z.motor.reset === 'function') z.motor.reset();
        if (z.rcLage && typeof rcLageNeu === 'function') Object.assign(z.rcLage, rcLageNeu());
        if (z.nr === 2 && typeof stimmeZweiStoppen === 'function') stimmeZweiStoppen();
        else if (z.nr >= 3 && typeof stimmeStoppenVon === 'function') stimmeStoppenVon(z);
      }
    }
    if (typeof cockpitScreenIst === 'function' && cockpitScreenIst() && cockpitScreenIst().id === 'main'
        && typeof cockpitMainMalen === 'function') cockpitMainMalen();
    // v1.1.45: der Trennmelder des Geraets gehoert zu diesem Auto - abmelden, sonst laeuft er beim naechsten
    // Verbinden desselben Geraets doppelt.
    if (car.trennHandler) { try { car.device.removeEventListener('gattserverdisconnected', car.trennHandler); } catch (e) { /* egal */ } }
    renderGarage();
    // v2.1.55: Touch-Cockpit-Schirm (3. Seite) nach dem Trennen sofort aktualisieren.
    if (typeof cockpitTouchSchirmAktualisieren === 'function') cockpitTouchSchirmAktualisieren();
  }

  async function disconnectCar(car) {
    stopGhost(car);
    car.trennend = true;
    // v1.1.45: immer trennen, auch wenn das Geraet sich fuer getrennt haelt (siehe 05-app-bruecke.js).
    try { car.device.gatt.disconnect(); } catch (e) { /* gone */ }
    removeCar(car);
  }

  $('gar-connect').onclick = () => garageConnect();
  // v1.1.45: "Alle trennen" raeumt in der App auch haengende Verbindungen auf - Autos, die das System als
  // verbunden meldet, die aber in keiner Garage stehen (helles Licht ohne Verbindung).
  $('gar-disconnect-all').onclick = async () => {
    [...garage].forEach(disconnectCar);
    const b = window.OMEGA_BRUECKE;
    if (b && typeof b.verwaisteTrennen === 'function') {
      try {
        const n = await b.verwaisteTrennen([]);
        if (n) { showHudToast(t('{n} haengende Verbindung(en) getrennt').replace('{n}', n)); log(n + ' haengende Verbindung(en) getrennt.', 'info'); }
      } catch (e) { /* aeltere APK */ }
    }
  };
  renderGarage();


  // ===================== The ghost driver =====================
  // Signals it can actually rely on, all confirmed from the HCI logs:
  //   byte 12 = the tile under the sensor right now, 0xff = nothing being read
  //   byte 11 = tile counter, one step per tile
  //   byte  3 = a rotation signal
  //
  // The one thing the car does NOT report is which WAY a curve turns: 0x04 means "curve",
  // and the sign of byte 3 depends on the direction of travel over the piece, which no byte
  // reveals. Guessing it would send the ghost off the track at the first corner. The turn
  // direction therefore comes from the TRACK LAYOUT the user builds in the Strecke tab,
  // where left and right curves are distinct, and byte 11 says which piece we are on.
  //
  // Consequence, stated plainly: WITHOUT a layout a ghost can only hold a straight line. It
  // will run wide at the first curve and the cut-out below will stop it. That is a real
  // limitation, not a bug.
  // ---- DAS SCHLAENGELN DARF DIE SPALTEN NICHT ZUDECKEN --------------------------
  //
  // GEMELDET: "Das Ganze in 2 Spalten und mit gedrosselter Geschwindigkeit."
  //
  // Die Zaehlung und die Drosselung stimmten - nachgemessen: die Runde endet bei der
  // zweiten Ueberfahrt irgendeines Autos, und das Feld rollt auf formationPace() (damals 0,35, seit
  // 1.3.114 0,42).
  // Die SPALTEN gab es nur in der Formel:
  //
  //     Schlaengeln 0,22 gegen Spaltenversatz 0,16
  //     linke Spalte   -0,38 bis +0,06
  //     rechte Spalte  -0,06 bis +0,38
  //
  // Die beiden Bereiche UEBERLAPPEN. Ein Auto der linken Spalte stand zeitweise rechts von
  // einem der rechten - also kein Zweierzug, sondern ein schwingender Haufen. Der
  // Kommentar am Versatz sagte sogar, er sei "etwas kleiner als die Schlaengelamplitude,
  // damit die beiden Bewegungen sich nicht aufheben" - richtig gedacht fuer die Summe,
  // falsch fuer den Zweck: was sich nicht aufheben darf, ist die TRENNUNG.
  //
  // Jetzt dominiert der Versatz, und die Bereiche beruehren sich nicht einmal:
  //
  //     linke Spalte   -0,48 bis -0,28
  //     rechte Spalte  +0,28 bis +0,48
  //
  // Zwischen ihnen bleiben 0,56 des Anschlags frei, rund sieben Zentimeter Bahn.
  //
  // ---- UND DIE SUMME BLEIBT UNTER 0,5, weil das schon eine Zusage war -------------
  //
  // Ein Selbsttest fordert seit v0.4.53, dass Versatz und Schlaengeln ZUSAMMEN unter 0,5
  // bleiben: was der Formationsversatz an Lenkbereich belegt, fehlt in der Kurve. Ein
  // erster Anlauf hier stand bei 0,45 + 0,12 = 0,57 und hat den Test zu Recht gerissen.
  // Die Grenze anzuheben waere gewesen, das Ziel hinter den Pfeil zu malen - 0,38 + 0,10
  // trennt die Spalten genauso sauber und haelt sie ein.
  //
  // Das Schlaengeln bleibt - es soll nach Reifenwaermen aussehen -, nur kleiner.
  // v1.3.117 hatte die Amplitude auf 0,07 gesenkt, gemeint war mit "NPC ausparken ist zu viel gelenkt -
  // etwas schwaecher und kuerzer" aber das Ausparken aus der BOX. v1.3.132: wieder 0,10; geaendert ist
  // stattdessen die Ausparkfolge (SC_AUS_SKALA, scAusSkript).
  // v1.7.4 BESTELLT: "fliegender Start ... lieber alle wie im Scan-Modus hintereinander abwechselnd links rechts
  // fahren": kein Schlaengeln mehr, nur noch die Seite nach Startplatz (GHOST_GRID_OFFSET).
  const GHOST_WEAVE = 0;
  // Der Versatz der Zweierkolonne, in derselben Einheit wie das Schlaengeln: ein Anteil des
  // vollen Lenkeinschlags. Etwas kleiner als die Schlaengelamplitude, damit die beiden
  // Bewegungen sich nicht aufheben - zusammen bleiben sie unter 0,4, also weit vom Anschlag.
  //
  // Er darf deutlicher ausfallen als der Versatz gegen das Rammen bei voller Fahrt: in der
  // Einfuehrungsrunde geht es mit Boxentempo zu, und dort verzeiht ein seitlicher Versatz
  // mehr.
  const GHOST_GRID_OFFSET = 0.38;
const GHOST_GRID_MAX = 0.9;   // maximale Querlage beim Selbst-Einparken (experimentell)
  // DIE LESESCHWELLE. Unter diesem Anteil der Hoechstgeschwindigkeit faehrt das Auto so
  // langsam, dass es die gedruckte Strecke nicht mehr zuverlaessig liest - dann meldet Byte
  // 12 nur noch 0x00, der Vorausblick faellt aus, und der Abgangsmelder haelt das fuer "Bahn
  // verlassen". Genau darum beginnt der Temporegler bei 0,35 und nicht tiefer.
  //
  // Als Konstante, weil sie jetzt an ZWEI Stellen gilt: beim Regler (dessen min im Markup
  // steht) und beim Formationstempo. Dort fehlte sie, und das war der Fehler.
  // v1.1.40 NACHGEPRUEFT (CARRERA_HYBRID.md, "Tempo-Grenzen"): 0,35 ist NICHT gemessen, sondern die alte
  // Untergrenze des Reglers ghost-speed. Einheit ist das Gasbyte: 0,35 = Delta 44 von 127 (0,52 m/s). Der
  // Scan liest in der Haarnadel mit Delta 21 - die echte Lesegrenze liegt tiefer. Eine Betriebsgrenze.
  const GHOST_READ_MIN = 0.35;
  // Das Tempo der Einfuehrungsrunde. NICHT einfach das Boxentempo: 80 km/h sind 0,271 von
  // 295, also unter der Leseschwelle. Ein Feld, das dort rollt, liest nichts mehr, parkt sich
  // selbst - gemeldet als "sie fahren nicht richtig los und fangen an zu blinken" - und die
  // Runde koennte gar nicht enden, denn ihr Ende ist eine Ueberfahrt von Start/Ziel, und die
  // muss gelesen werden.
  //
  // Das Maximum von beiden ist damit keine Bequemlichkeit, sondern die Bedingung dafuer, dass
  // die Einfuehrungsrunde ueberhaupt zu Ende geht.
  const GHOST_FORMATION_ANTEIL = 0.93;   // v1.7.4: Einfuehrungsrunde etwas langsamer als formationPace() (0,42 -> 0,39)
  function formationPace() {
    // v1.3.114 BESTELLT: "Geschwindigkeit in der Einfuehrungsrunde bei fliegendem Start ist zu langsam."
    // Das Formationstempo ist das Tempo der Einfuehrungsrunde. Vorher max(PIT_SPEED_FACTOR, GHOST_READ_MIN)
    // = 0,35; jetzt 20 % mehr (0,42), damit sich die Einfuehrungsrunde wie eine Rennrunde anfuehlt. Die
    // Scan-Runde nutzt dieselbe Basis mal scanTempoFaktor - dort wird der Faktor gegenlaeufig leicht
    // gesenkt (siehe SCAN_TEMPO in 50-drive.js), damit der Scan nur leicht schneller wird.
    return Math.max(PIT_SPEED_FACTOR, GHOST_READ_MIN) * 1.2;
  }

  // ---- AUTOMATISCHE AUFSTELLUNG (v0.9.22, experimentell) ---------------------------------
  // BESTELLT: "Option fuer automatische Aufstellung als Button, der triggert, dass die Autos
  // in die Startaufstellung fahren." Die Ghosts der Aufstellung rollen im Formationstempo und
  // halten auf ihrer Startkachel: zwei Plaetze je Kachel, Reihe 1 auf der Kachel VOR
  // Start/Ziel (Kachel 0), jede weitere eine Kachel dahinter. Der Ort kommt aus den gelesenen
  // Streckencodes (ghostOrt) - ohne Codes faehrt der Ghost, bis die Zeit (60 s) abgelaufen ist.
  // Fahrerautos stellt man weiter selbst auf.
  const AUFSTELLEN_MAX_MS = 60000;
  let aufstellenTimer = null;
  // v0.9.24, BESTELLT: "die Startaufstellung sollte fuer alle Autos funktionieren, nicht nur
  // fuer Ghosts." Fahrerautos faehrt der Autopilot (50-drive.js, autopilot): Formationstempo
  // bis zur Startkachel, dann haelt er sie mit der Bremse, bis gestartet oder abgebrochen
  // wird. Der Ort kommt aus derselben Ortung (car.ghost) wie bei den Ghosts.
  const aufstellSpieler = new Map();   // car -> { ziel, seit, fertig }
  // Reihe 1 auf der Kachel vor Start/Ziel, jede weitere eine Kachel dahinter. v1.1.21 stand Reihe 1 kurz
  // AUF Start/Ziel; v1.1.22 zurueck - GEMELDET: "Bei 1.1.19 ging es gut, dass die Autos nach dem Zieleinlauf
  // auf der korrekten Hoehe geparkt haben, nur die Querlage war falsch."
  // v1.1.38 GEMELDET: "Fuer die ersten beiden Autos klappt das gut. Die anderen halten aber zu frueh an.
  // Mach es so, dass sie naeher hintereinander halten (4 Autos pro Schiene, also 2 links 2 rechts)."
  // Bis dahin stand jede Reihe eine ganze Kachel hinter der vorigen. Jetzt AUFSTELL_REIHE_KACHEL (eine
  // halbe Kachel): Reihe 1 wie bisher (rechts bei 0,15 der Kachel vor Start/Ziel, links an ihrem
  // Anfang), jede weitere Reihe eine halbe Kachel dahinter - zwei Reihen, vier Autos je Teil. Der Ort ist
  // eine Kommazahl (Kachel + Anteil), aufstellZielKachel() ihr ganzer Teil, aufstellHaltBruch() der Rest.
  const AUFSTELL_REIHE_KACHEL = 0.5;
  // v1.1.39 BESTELLT: "Mach, dass die Autos zur automatischen Aufstellung zumindest nicht in der
  // Haarnadelkurve halten (andere Kurven erstmal erlauben)." GEMELDET dazu: wer in der Haarnadel steht
  // und losfaehrt, fliegt ab - er merkt nicht schnell genug, dass er in der Kurve steht. Faellt ein
  // Platz auf eine Haarnadel oder Engstelle (tileTightness 2), ruecken er und alle Plaetze dahinter um
  // ganze Teile zurueck, bis er davor liegt. Ganze Teile, damit der Haltepunkt im Teil (aufstellHaltBruch)
  // derselbe bleibt; die Reihenfolge bleibt, weil der Versatz sich von Platz zu Platz vererbt.
  function aufstellZielOrt(platz, n) {
    const s = typeof ortStartIndices === 'function' ? (ortStartIndices(currentTrackTiles || [])[0] || 0) : 0;
    const roh = (k) => s - 1 + aufstellSeitenBruch(k) - Math.floor(Math.max(0, k) / 2) * AUFSTELL_REIHE_KACHEL;
    const wickeln = (x) => ((x % n) + n) % n;
    const tiles = currentTrackTiles || [];
    const haarnadel = (x) => {
      if (tiles.length !== n) return false;
      const t = tiles[Math.floor(wickeln(x) + 1e-9) % n];
      return tileTightness(t && t.type) >= 2;
    };
    let versatz = 0, pos = roh(platz);
    for (let k = 0; k <= Math.max(0, platz); k++) {
      pos = roh(k) - versatz;
      for (let i = 0; i < n && haarnadel(pos); i++) { versatz += 1; pos -= 1; }
    }
    return wickeln(pos);
  }
  function aufstellZielKachel(platz, n) {
    return Math.floor(aufstellZielOrt(platz, n) + 1e-9) % n;
  }
  // v0.9.87: ERST NACH DEM STARTTEIL ANHALTEN. startGhost() legt den Ort neu an, und die
  // erste gemeldete Kachel gilt dann als Kachel 0 - der Halt "auf Kachel ziel" traf also
  // eine beliebige Kachel. Ueber das Startteil gefahren ist der Ort sicher abgeglichen.
  function aufstellStartPruefen(halter, car) {
    if (!halter.startGesehen && car && typeof isStartCode === 'function' && isStartCode(car.tileCode)) {
      halter.startGesehen = true;
    }
    return !!halter.startGesehen;
  }
  function aufstellRest(car, ziel) {
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const o = car && car.ghost ? ghostOrt(car) : null;
    if (o === null || !n) return null;
    return ((ziel - Math.floor(o)) % n + n) % n;
  }
  // Volle Querlage erst auf den letzten zwei Kacheln vor dem Platz - vorher ganz aussen durch
  // jede Kurve war ein Abflug mit Ansage.
  function aufstellBreite(halter, car, ziel) {
    const rest = aufstellRest(car, ziel);
    return halter.startGesehen && rest !== null && rest <= 2 ? GHOST_GRID_MAX : GHOST_GRID_OFFSET;
  }
  function aufstellenSpielerBreite(car) {
    const a = aufstellSpieler.get(car);
    return a ? aufstellBreite(a, car, a.ziel) : GHOST_GRID_OFFSET;
  }
  function aufstellenLaeuft() {
    return garage.some((c) => c.ghost && c.ghost.aufstellZiel !== null && c.ghost.aufstellZiel !== undefined
                              && c.role === 'ghost')
      || [...aufstellSpieler.values()].some((a) => !a.fertig);
  }
  function aufstellenSpielerZiel(car) { return car ? (aufstellSpieler.get(car) || null) : null; }
  // true, sobald das Fahrerauto auf seiner Startkachel steht (dann haelt der Autopilot es).
  function aufstellenSpielerAngekommen(car) {
    const a = aufstellSpieler.get(car);
    if (!a) return false;
    if (a.fertig) return true;
    if (!aufstellStartPruefen(a, car)) return false;
    const o = car.ghost ? ghostOrt(car) : null;
    if (aufstellAmPunkt(o, a.ziel, gridPosOf(car)) && rennZeitJetzt() - a.seit > 1200) {
      a.fertig = true;
      a.fertigAt = rennZeitJetzt();
      log(garageLabel(car) + ': steht auf seinem Startplatz.', 'info');
      if (!aufstellenLaeuft()) { rennZeitTimeoutStop(aufstellenTimer); showHudToast(t('Startaufstellung steht')); }
    }
    return a.fertig;
  }
  // Fahrerauto (v1.0.37): nach dem Ankommen ein Takt Uebergang, ein Takt Einlenken zur Seite,
  // ein Takt zurueck, danach stehen. Rueckgabe: der Radwinkel dieses Takts (ohne Spur-Bytes)
  // oder null, solange noch nicht angekommen. aufstellenSpielerOhneSpur() sagt
  // spielerOrtTick(), dass ab dem Ankommen keine Spur-Bytes mehr hinausgehen.
  // v1.1.21: wie die NPCs - einparkMs() zur Seite, einparkMs() zurueck (mit einparkTempo), dann stehen.
  // Rueckgabe { lenk, gas: 'fahrt' | 'halt' } oder null, solange nicht angekommen.
  function aufstellenSpielerEinlenken(car) {
    const a = aufstellSpieler.get(car);
    if (!a || !a.fertig) return null;
    const platz = gridPosOf(car);
    const seite = platz >= 0 && platz % 2 ? -1 : 1;
    const w = EINPARK_LENK * einparkStaerke();
    if (!a.fertigAt) a.fertigAt = rennZeitJetzt();
    const t = rennZeitJetzt() - a.fertigAt, ms = einparkMs();
    // v1.1.30: die Aufnahme (wie bei den NPCs), mit Angleichen vom aktuellen Gas.
    if (aufstellArt() === 'aufnahme') {
      const sk = aufstellSkript(seite);
      if (a.vonDrive === undefined) {
        a.vonDrive = typeof physOutThrottle === 'number' && physOutThrottle > 0 ? Math.min(0.8, physOutThrottle) : sk[0][2];
        log(garageLabel(car) + ': parkt mit der Safety-Car-Folge ' + (seite > 0 ? 'rechts' : 'links (gespiegelt)') + ', Gas ' + Math.round(aufstellScGas() * 100) + ' %.', 'info');
      }
      const h = { at: 0, anpassMs: MANOEVER_ANPASS_MS, vonDrive: a.vonDrive, skript: sk };
      if (t >= MANOEVER_ANPASS_MS + manoeverDauer(sk)) return { lenk: 0, gas: 'halt' };
      const s = skriptSchritt(h, t);
      return { lenk: s.lenk, gas: 'skript', drive: s.drive };
    }
    if (w <= 0 || t >= 2 * ms) return { lenk: 0, gas: 'halt' };
    return { lenk: t < ms ? seite * w : -seite * w, gas: 'fahrt' };
  }
  function aufstellenSpielerOhneSpur(car) {
    const a = car ? aufstellSpieler.get(car) : null;
    return !!(a && a.fertig);
  }
  function aufstellenStarten() {
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (n < 3) { showHudToast(t('Erst eine Strecke laden')); return 0; }
    let zahl = 0;
    aufstellSpieler.clear();
    // v1.4.48: die Aufstellung ist gewollt, die Autos stehen auf der Bahn - keine Bahncode-Sperre (apBahnCodeFehlt).
    if (typeof bahnCodeSperre === 'function') bahnCodeSperre(false);
    // v1.0.29 GEMELDET: "Ein NPC ist bei der automatischen Aufstellung nicht losgefahren, bleibt
    // einfach stehen, Lichter schwarz. Der andere ist sehr schoen an seine Stelle gefahren."
    // Der Platz kam aus raceGridOrder, und die wird erst beim Start abgeglichen. Ein Auto, das
    // seitdem dazukam (spaeter verbunden, oder die Rolle gewechselt - etwa vom Safety Car, das
    // seit v1.0.28 keinen Startplatz hat, oder vom entfallenen Challenger), hatte dort keinen
    // Platz (gridPosOf -1) und wurde STILL uebersprungen, obwohl der Startschirm es zeigte.
    // Ohne Befehl blieben auch seine Lichter, wie sie waren. Jetzt zuerst abgleichen, und jedes
    // Ueberspringen steht im Log.
    if (typeof syncRaceGridOrder === 'function') syncRaceGridOrder();
    // v1.0.37 GEMELDET: "Bei 5 Autos und Spieler 1 ist die Verzoegerung sehr gross." Zwei
    // Ursachen: 1 s Staffel je Auto (das sechste wartete 5 s) und die Pflicht, vor dem Parken
    // einmal ueber Start/Ziel zu fahren (bis zu fast zwei Runden). Jetzt: Staffel 0,5 s und nur
    // gegen Autos, die auf der Bahn nah davor stehen (AUFSTELL_STAFFEL_NAH Kacheln); und wer
    // seinen Ort sicher kennt (Start/Ziel gesehen, Code passt noch), faehrt direkt zum Platz.
    const n2 = n;
    const gestartet = [];
    const aufzustellen = raceGridCars().concat(garage.filter((c) => c.role === 'safetycar' && c.device
      && !(c.ghost && c.ghost.running) && !scOhneStartrunde()));
    for (const car of aufzustellen) {
      const platz = gridPosOf(car);
      if (platz < 0) { log(garageLabel(car) + ': kein Startplatz, faehrt nicht mit auf.', 'info'); continue; }
      const ziel = aufstellZielKachel(platz, n);
      // "Steht schon" nur mit FRISCHER Ortung: ein angehaltener NPC behaelt seinen letzten Ort,
      // auch wenn er seitdem von Hand woandershin gestellt wurde.
      const frisch = !!(car.ghost && car.lastCodeAt && rennZeitJetzt() - car.lastCodeAt < AUFSTELL_ORT_FRISCH_MS
                        && car.ghost.ortAngewandt);
      const o = car.ghost && frisch ? ghostOrt(car) : null;
      if (o !== null && Math.floor(o) === ziel) {
        log(garageLabel(car) + ': steht schon auf Startplatz ' + (platz + 1) + '.', 'info');
        continue;
      }
      // v1.0.31 BESTELLT: "Automatische Aufstellung ist die Vollkatastrophe. Mach es so, dass
      // die Autos in Reihenfolge der Aufstellung nacheinander mit Abstand von 1 s losfahren."
      // raceGridCars() liefert die Startreihenfolge; das k-te Auto, das fahren muss, wartet
      // k * AUFSTELL_STAFFEL_MS (Bremse, Licht an) und faehrt dann los.
      const hier = car.ghost ? ghostOrt(car) : null;
      const nah = hier === null ? gestartet.length
        : gestartet.filter((o) => o === null || Math.min(((hier - o) % n2 + n2) % n2, ((o - hier) % n2 + n2) % n2) <= AUFSTELL_STAFFEL_NAH).length;
      const ab = rennZeitJetzt() + nah * AUFSTELL_STAFFEL_MS;
      gestartet.push(hier);
      if (spielerNrVon(car) >= 1) {
        aufstellSpieler.set(car, { ziel, seit: ab, ab, fertig: false,
                                   startGesehen: !!(car.ghost && car.ghost.ortSicher) });
        zahl++;
        continue;
      }
      if (car.role !== 'ghost' && car.role !== 'safetycar') continue;
      startGhost(car);
      if (!car.ghost) continue;
      if (car.role === 'safetycar') car.ghost.freeRun = false;
      // v1.1.21 BESTELLT: "jeweils 1x ueber Start/Ziel fahren, damit festgelegt werden kann, wo sie sind
      // (Tracking sicherstellen)". Kein Abkuerzen mehr fuer Autos, die ihren Ort schon zu kennen glauben.
      // v1.1.23 wieder wie 1.1.20: ist der Ort schon ueber Start/Ziel abgesichert (ortSicher), faellt die
      // Extrarunde weg. GEMELDET: "Bei automatischer Aufstellung fahren die Autos zig Runden" - seit 1.1.21
      // musste jedes Auto erst ueber Start/Ziel und dann noch einmal fast ganz herum bis vor Start/Ziel.
      car.ghost.startGesehen = !!car.ghost.ortSicher;
      car.ghost.aufstellZiel = ziel;
      car.ghost.aufstellSeit = ab;
      car.ghost.aufstellAb = ab;
      // Wer wartet, steht - und ein stehendes Auto haelt der Abgangsmelder sonst fuer abgeflogen.
      car.ghost.gnadeBis = ab + GHOST_START_GNADE_MS;
      zahl++;
    }
    rennZeitTimeoutStop(aufstellenTimer);
    if (zahl) aufstellenTimer = rennZeitTimeout(() => aufstellenStoppen(true), AUFSTELLEN_MAX_MS + zahl * AUFSTELL_STAFFEL_MS);
    log('Automatische Aufstellung: Staffel ' + AUFSTELL_STAFFEL_MS + ' ms nur bei Autos in '
        + AUFSTELL_STAFFEL_NAH + ' Kacheln Naehe; bekannter Ort spart die Runde ueber Start/Ziel.', 'info');
    showHudToast(zahl ? t('Autos fahren in die Startaufstellung') : t('Alle Autos stehen schon'));
    log('Automatische Aufstellung: ' + zahl + ' Auto(s) fahren auf ihre Startplaetze.', 'info');
    return zahl;
  }
  // v1.0.25: auf dem Startplatz nicht mehr sofort stopGhost() (Lenkbyte ohne Spur-Bytes, das
  // Auto rollte zur Mitte), sondern der Randhalt: bremsen mit der Querlage der Aufstellung.
  function aufstellenPruefen(car) {
    const g = car.ghost;
    if (g.randHalt) return false;
    if (!aufstellStartPruefen(g, car)) return false;
    const o = ghostOrt(car);
    const platz = g.aufstellPlatz !== undefined ? g.aufstellPlatz : gridPosOf(car);
    if (!aufstellAmPunkt(o, g.aufstellZiel, platz) || rennZeitJetzt() - (g.aufstellSeit || 0) < 1200) return false;
    const seite = platz >= 0 && platz % 2 ? -1 : 1;     // wie formationOffset
    // v1.0.37 GEMELDET: "Bei automatischer Aufstellung parkt das erste Auto nicht vor der
    // Startgeraden, sondern dahinter" und BESTELLT: "Die Autos sollen fuer die automatische
    // Aufstellung mittig fahren und erst kurz vor ihrer Zielposition in die jeweilige Richtung
    // einlenken und dann zuruecklenken. Lass das bei 10 ms und lass mich im Schieberegler
    // einstellen, wie stark eingelenkt wird." Die Randfahrt mit 0,5 s Geradeziehen (v1.0.28)
    // trug die erste Reihe ueber die Linie. Jetzt: auf der Zielkachel sofort ein Takt Einschlag
    // zur Seite (EINPARK_MS, Staerke aus dem Regler), ein Takt zurueck, dann bremsen - alles
    // ohne Spur-Bytes, damit die Spurfuehrung das Auto nicht wieder zur Mitte zieht.
    const staerke = einparkStaerke();
    if (aufstellArt() === 'aufnahme') {
      const vors = aufstellVorsprung(o, g.aufstellZiel, platz);
      const nachholF = aufstellNachholFaktor(vors, aufstellSkript(seite));
      const sk = aufstellSkript(seite, nachholF);
      log(garageLabel(car) + ': parkt auf Teil ' + g.aufstellZiel + ' mit der Safety-Car-Folge ' + (seite > 0 ? 'rechts' : 'links (gespiegelt)')
          + ', Gas ' + Math.round(aufstellScGas() * nachholF * 100) + ' %'
          + ' (Platz ' + (platz + 1) + ', Ort ' + (o === null ? '?' : o.toFixed(2)) + ', Haltepunkt '
          + (g.aufstellZiel + aufstellHaltBruch(platz)).toFixed(2)
          + (nachholF < 1 ? ', Vorsprung ' + vors.toFixed(2) + ' Teile, Folge um ' + Math.round((1 - nachholF) * 100) + ' % gekuerzt' : '') + ').', 'info');
      randHaltStarten(car, { phase: 'skript', quer: 0, skript: sk, anpassMs: MANOEVER_ANPASS_MS,
                             vonDrive: letztesGas(car, sk[0][2]), haltMs: AUFSTELL_HALT_MS, sofort: true,
                             fertig: (c) => {
        log(garageLabel(c) + ': steht auf seinem Startplatz (Safety-Car-Folge ' + (seite > 0 ? 'rechts' : 'links') + ').', 'info');
        if (g.nachZiel) blinkCar(c);
        if (!aufstellenLaeuft()) { rennZeitTimeoutStop(aufstellenTimer); showHudToast(t('Startaufstellung steht')); }
      } });
      return false;
    }
    // v1.0.39 BESTELLT: "10 ms in die eine Richtung lenken, dann 10 ms in die andere, dann sofort
    // halten. Bis dahin genau mittig fahren." Ohne Einlenken (Vorgabe 0) gleich halten; die Bremse
    // greift sofort voll (sofort), ohne die Rampe des Boxenstopps.
    // v1.1.3: Impuls zur Seite und zurueck (einparkMs, Vorgabe 45 ms) bei einparkTempo (30 %), dann
    // sofort volle Bremse (sofort) - ohne Kontrolle nach dem Halt.
    // v1.1.21: mittig bis auf die Kachel, dann einparkMs() voll zur eigenen Seite und einparkMs() voll
    // zurueck, beides mit einparkTempo() (Vorgabe 30 %), danach sofort stehen - ohne Gegenschub.
    randHaltStarten(car, Object.assign({ phase: staerke > 0 ? 'rad' : 'halt', quer: 0, tempo: formationPace(), haltMs: AUFSTELL_HALT_MS,
                           sofort: true, nominal: true }, staerke > 0 ? { radLenk: seite * EINPARK_LENK * staerke, radTempo: einparkTempo(),
                           radMs: einparkMs(), gegenMs: einparkMs() } : {}, { fertig: (c) => {
      log(garageLabel(c) + ': steht auf seinem Startplatz.', 'info');
      if (g.nachZiel) blinkCar(c);
      if (!aufstellenLaeuft()) {
        rennZeitTimeoutStop(aufstellenTimer);
        showHudToast(t('Startaufstellung steht'));
      }
    } }));
    return false;
  }
  const AUFSTELL_HALT_MS = 800;
  const RANDHALT_HALBTAKT_MS = 22;
  const AUFSTELL_STAFFEL_MS = 500, AUFSTELL_STAFFEL_NAH = 2;
  const AUFSTELL_ORT_FRISCH_MS = 3000;
  // v1.0.28 GEMELDET: "In der automatischen Aufstellung fahren die Autos zum Teil so langsam,
  // dass sie fast den Kontakt verlieren." Die Scan-Anteile (0,6/0,4) waren zu wenig - beim Scan
  // ist die Strecke unbekannt, hier sorgt der Vorausblick fuer rechtzeitiges Bremsen. Das
  // Abfliegen aus der Haarnadel kam vor allem vom Fahrgefuehl RC, unter dem der Autopilot gar
  // nicht lief (v1.0.27 behoben).
  const AUFSTELL_KURVE = 0.9, AUFSTELL_HAARNADEL = 0.8;
  // ---- DAS TEMPO DER AUFSTELLUNG (v1.0.25) ---------------------------------------------
  // GEMELDET: "Die Geschwindigkeit bei der Startaufstellung ist zu schnell, das Auto fliegt aus
  // der Haarnadel. Pass das an die anderen Erkenntnisse mit min. und max. Geschwindigkeit an."
  // Vorher ueberall Formationstempo - fuer NPCs als Deckel UEBER ihr Kurvenprofil, das bei
  // diesem Tempo nicht mehr greift. Jetzt dieselben Anteile, die beim Streckenscan auf der Bahn
  // erprobt sind (SCAN_TEMPO 0,6 und SCAN_TEMPO_HAARNADEL 0,4 des Formationstempos), mit dem
  // Vorausblick der NPCs: vor einer Haarnadel zwei Kacheln, vor einer Kurve eine. Gerade bleibt
  // beim Formationstempo (das Maximum).
  function aufstellTempo(car) {
    let tight = car && car.tileCode !== null && car.tileCode !== undefined ? ghostTileInfo(car.tileCode).curve : 0;
    if (car && car.ghost && car.ghost.tileIndex !== null && car.ghost.tileIndex !== undefined
        && ortStimmt(car) !== false) {
      const v = ghostAheadTightest(car, 2);
      if (v.dist <= (v.tight >= 2 ? 2 : 1)) tight = Math.max(tight, v.tight);
    }
    const f = tight >= 2 ? AUFSTELL_HAARNADEL : tight > 0 ? AUFSTELL_KURVE : 1;
    return formationPace() * f;
  }
  function aufstellenStoppen(zeitUm) {
    rennZeitTimeoutStop(aufstellenTimer);
    aufstellSpieler.clear();
    for (const c of garage) {
      if (c.ghost && c.ghost.aufstellZiel !== null && c.ghost.aufstellZiel !== undefined) stopGhost(c);
    }
    if (zeitUm) showHudToast(t('Aufstellung abgebrochen: Startplatz nicht gefunden'));
  }

  // Der Startplatz eines Autos, oder -1 fuer "steht nicht in der Aufstellung". Als Funktion,
  // weil ihn jetzt zwei Stellen brauchen: startGhost() und das Auto des Fahrers. Zwei
  // Abschriften von indexOf(String(car.device.id)) waeren die naechste Abweichung.
  function gridPosOf(car) {
    if (!car || !car.device || typeof raceGridOrder === 'undefined') return -1;
    // v1.0.37 BESTELLT: "Mach, dass das Safety Car von der letzten Stelle startet und nach der
    // ersten Runde an seinem Rand parkt." Es steht nicht in der sortierbaren Liste
    // (raceGridCars), bekommt aber den Platz hinter dem letzten Auto.
    if (car.role === 'safetycar') return raceGridCars().length;
    return raceGridOrder.indexOf(String(car.device.id));
  }

  // Der Querversatz in der Einfuehrungsrunde: Schlaengeln zum Reifenwaermen plus die Seite
  // der Zweierkolonne.
  //
  // EINE DEFINITION FUER BEIDE. Seit v0.4.54 faehrt auch das Auto des Fahrers diese Runde
  // selbst, und die zwei Konstanten duerfen nicht an zwei Orten stehen - sonst schlaengelt
  // das Feld anders als der Fahrer, und niemand sieht, warum.
  //
  // `halter` traegt nur die Phase, damit das Feld nicht als ein Block schwingt: fuer einen
  // Ghost ist das sein Ghost-Zustand, fuer den Fahrer ein eigenes Objekt. Er wird beim
  // ersten Aufruf gesetzt und nicht im Konstruktor - ein Auto, das nie in einer
  // Einfuehrungsrunde faehrt, braucht keine Phase.
  function formationOffset(halter, gridPos, now, breite) {
    if (halter.weavePhase === undefined) halter.weavePhase = Math.random() * 6.283;
    let v = Math.sin(now / 700 + halter.weavePhase) * GHOST_WEAVE;
    if (gridPos >= 0) {
      const seit = gridPos % 2 ? -1 : 1;
      // v0.9.58 (D6): die Querlage kommt als Parameter. Die Einfuehrungsrunde nimmt den
      // bisherigen Versatz (GHOST_GRID_OFFSET), die Positionsfahrt der Aufstellung die
      // maximale Breite (GHOST_GRID_MAX) - abwechselnd links/rechts nach Startplatz. Das
      // experimentelle Kästchen gridSelbst entfaellt, die maximale Breite gilt immer.
      v += seit * (breite === undefined ? GHOST_GRID_OFFSET : breite);
    }
    return v;
  }

  // Was das Auto des Fahrers quer tut, waehrend es die Einfuehrungsrunde selbst faehrt.
  // Gerufen aus physicsStep() in 50-drive.js.
  //
  // NUR SCHLAENGELN UND KOLONNE, keine Ideallinie. Das ist kein Nachlassen, sondern
  // dieselbe Wahl, die ein Ghost trifft: er sendet Lenkung null und laesst das Auto die
  // Arbeit machen, weil es sich in der Leitplanken-Stellung selbst auf der Bahn haelt. Der
  // Versatz ist ein kleiner Anstoss auf diese Null. Das Linienmodell der Ghosts haengt an
  // ihrem Kachelzustand in car.ghost, den das Fahrerauto nicht hat - und in einer
  // Einfuehrungsrunde geht es ohnehin ums Rollen in Formation und nicht um die Ideallinie.
  // ZWEI HALTER, weil der Versatz einen ZUSTAND hat: formationOffset() wuerfelt beim ersten
  // Aufruf eine Schlaengelphase und legt sie im Halter ab. Ein gemeinsamer Halter hiesse,
  // dass beide Autos im Gleichschritt schlaengeln - in einer Zweierkolonne ist das genau
  // das, was man nicht will.
  const formationFahrer = {};
  const formationFahrerZwei = {};
  const formationFahrerJe = { 2: formationFahrerZwei, 3: {} };
  function formationDriverOffset(car, breite) {
    const c = car || garage.find(x => x.role === 'player');
    const nr = c ? spielerNrVon(c) : 0;
    const halter = nr >= 2 ? (formationFahrerJe[nr] || formationFahrerZwei) : formationFahrer;
    return formationOffset(halter, gridPosOf(c), rennZeitJetzt(), breite);
  }
  const GHOST_OFFTRACK_MS = 1500;   // measured: tiles last 0.4-2.7 s with no 0xff between
  // Wie lange 0x00 stehen muss, bevor der Ghost anhaelt. Vorher hielt ein EINZIGES 0x00-Paket
  // ihn sofort an, und das war die Ursache dafuer, dass Ghosts unterwegs stehen blieben.
  // Gemessen an den Aufzeichnungen, Dauer zusammenhaengender 0x00-Strecken:
  //     saubere Runden (202608211949):   Median  32 ms, 90 % <= 104 ms, Maximum  174 ms
  //     Sitzung mit echten Ausfluegen:   Median 1013 ms,               Maximum 5845 ms
  // Die beiden Verteilungen ueberschneiden sich nicht. 350 ms liegt dazwischen, doppelt so
  // weit ueber dem groessten Zwischenkachel-Aussetzer wie unter dem kleinsten echten Ausflug.
  // 900 statt 350 ms, und dazu eine zweite Bedingung. Ein Auto ist mitten auf der Bahn
  // stehen geblieben und hat geblinkt: 0x00 heisst "neben der Bahn", kommt aber zwischen zwei
  // Kacheln regelmaessig vor (Median 32 ms, gemessen), und ein etwas laengerer Ausfall reichte
  // fuer einen Fehlalarm.
  //
  // Die eigentliche Verbesserung ist die zweite Bedingung, nicht die Zeit: laeuft der
  // KACHELZAEHLER weiter, faehrt das Auto ueber Kacheln, und dann ist es auf der Bahn - egal
  // was Byte 12 dazwischen meldet. Das unterscheidet, was Zeit allein nicht unterscheiden
  // kann, naemlich einen Ausfall der Lesung von einem Abflug.
  const GHOST_OFFTRACK_CONFIRM_MS = 900;
  // v0.9.74: In einer Kurve/Haarnadel liest der langsame Ghost 0x00, weil er unter der
  // Leseschwelle ist - das ist KEIN Abgang. Aber ein Auto, das wirklich neben der Bahn liegt
  // und gerade aus einer Kurve gekommen ist, liest ebenfalls 0x00 und wurde mit der normalen
  // Schwelle (GHOST_OFFTRACK_CONFIRM_MS) dauerhaft nicht geparkt. Darum gilt in der Kurve
  // eine laengere Frist: wer nach so langer Zeit immer noch 0x00 liest, ist raus.
  // v0.9.87: 1200 statt 3000 - die 3 s liessen jeden Abflug aus einer Kurve weiterfahren
  // (GEMELDET: "Ghosts hoeren nicht auf zu fahren, wenn sie die Bahn verlassen"). Die
  // Haarnadel, in der ein langsamer Ghost auf der Bahn 0x00 liest, hat ihre eigene Frist.
  const GHOST_OFFTRACK_KURVE_MS = 1200;
  const GHOST_OFFTRACK_HAARNADEL_MS = 1800;   // 80 cm bei Schritttempo
  // Laeuft der Kachelzaehler bei 0x00 schneller als jede je gefahrene Kachel, faehrt das
  // Auto auf dem Teppich (die Firmware zaehlt dort weiter): dann nicht lange warten.
  const GHOST_OFFTRACK_RAST_MS = 300;
  // BESTELLT (Phase 12, Punkt 8): "auf Basis der bekannten Strecke und des bekannten
  // Ortes... zurueckfahren, zumindest fuer 3s versuchen - ausser es faehrt in der Zeit
  // irgendwo gegen." Drei Sekunden ab dem bestaetigten Abgang (GHOST_OFFTRACK_CONFIRM_MS
  // davor zaehlt nicht mit, das Auto haelt sich bis dahin noch fuer "auf der Bahn").
  const GHOST_RECOVER_MS = 3000;
  // "Faehrt irgendwo gegen": die vorhandene Kollisionserkennung (detectCrash() in
  // 70-race.js) hilft hier NICHT - sie schaltet sich waehrend abseitsJetzt() bewusst ab,
  // weil sie eine Bordsteinkante sonst staendig als Aufprall meldet (siehe deren eigene
  // Begruendung). Ein Ghost hat ausserdem gar keine echten detectCrash()-Bytes, nur sein
  // simuliertes Tempo. Der Ersatz hier ist gröber, aber robust: WER NICHT VORANKOMMT,
  // OBWOHL GAS ANLIEGT, STEHT VOR ETWAS. Ungeprueft an einem echten Auto - deshalb der
  // Schalter in den Optionen.
  const GHOST_RECOVER_STUCK_V = 0.05;    // Anteil der Hoechstgeschwindigkeit
  const GHOST_RECOVER_STUCK_MS = 500;    // so lange muss es anliegen, kein Fehlalarm
  // Rueckweg MIT Lenkung: mehr Zeit fuer mehrere Versuche (ein Zyklus dauert rund 1,1 s).
  const GHOST_RECOVER_LENK_MS = 4500;
  const GHOST_RECOVER_BAHN_MS = 300;     // zwischen zwei Versuchen: normale Spurfuehrung, damit das Auto die Bahn wieder liest
  // Wie frisch muss der letzte Kachelwechsel sein, damit der Zaehler als LAUFEND gilt?
  // GHOST_TILE_MS_MAX ist die laengste je gefahrene Kachel; wer darueber liegt, steht.
  const GHOST_ZAEHLER_FRISCH_MS = 4000;
  // Wieviele Kachelabstaende in die Plausibilitaet eingehen. Drei genuegen: ein Abflug
  // laesst den Zaehler sofort rasen, und ein Mittel ueber zehn wuerde ihn verschleifen.
  const GHOST_ZAEHLER_FENSTER = 3;
  // Nach einem ausdruecklichen Start darf der Ghost fahren, OHNE schon einen Code gelesen
  // zu haben. Ohne diese Gnade kommt ein einmal geparktes Auto nie wieder hoch: es steht,
  // also liest es nichts, also parkt der Neustart es nach GHOST_OFFTRACK_MS wieder ein.
  // Drei Sekunden reichen fuer mehrere Kacheln - wer bis dahin nichts gelesen hat, liegt
  // wirklich neben der Bahn.
  const GHOST_START_GNADE_MS = 3000;
  // BESTELLT: "wenn ghosts nach abflug losfahren ... ganz kurz die lenkung gerade machen."
  // Ein frisch gestarteter Ghost lenkt sonst sofort voll auf die Ideallinie ein und faellt von
  // der Bahn, bevor er das Muster erkennt (Kachelzaehler steht noch nicht). In den ersten
  // Millisekunden nach dem Anfahren wird die Lenkung deshalb gerade gehalten (steer = 0).
  const GHOST_START_LENK_MS = 600;
  const GHOST_YAW_GAIN = 0.045;     // rotation units -> steering; refined on the real car
  const GHOST_STEER_CURVE = 0.55;   // feed-forward lock in a curve, before the yaw loop

  const ghostCfg = {
    // 0,45, gefahren ermittelt: brauchbar liegt es zwischen 40 und 60 Prozent. Der Bereich
    // beginnt jetzt bei 0,35 und nicht bei 0,30 - darunter faehrt das Auto so langsam, dass
    // es die gedruckte Strecke nicht mehr zuverlaessig LIEST, und dann faellt der ganze
    // Vorausblick aus. Ein Regler, der eine kaputte Einstellung zulaesst, ist eine Falle.
    // 0,50 auf Wunsch (war 0,45).
    // 0,55 statt 0,50 - vom Nutzer gesetzt. Der Regler faengt bei 0,35 an, und die
    // Begruendung dafuer steht bei GHOST_READ_MIN: darunter liest das Auto die gedruckte
    // Strecke nicht mehr.
    speed: 0.55,        // fraction of top speed on a straight
    // v2.1.35: Mindesttempo der NPCs (ghostFahrBoden). Steht hier ausdruecklich, weil Tests es
    // abschalten und danach nur Schluessel zuruecksetzen, die es in den Vorgaben gibt: ohne diese
    // Zeile blieb es fuer alle folgenden Tests aus.
    fahrBoden: true,
    // v1.3.132: maximale NPC-Querlage AUSSEN (Option npc-querlage), beim Laden und bei change gelesen
    // statt je Takt aus dem DOM (npcQuerFaktor/npcQuerBegrenzen).
    npcQuer: 0.9,
    // 0,15, gefahren ermittelt. 0,35 war zu viel: mit der berichtigten Ratenbegrenzung wirkt
    // der Abschlag jetzt wirklich, und die Haarnadel bekommt ohnehin das Doppelte.
    // 0,20 auf Wunsch (war 0,15). Die Haarnadel bekommt davon das Doppelte, also 40
    // Prozent - "in der Haarnadelkurve muss die Drosselung staerker sein" ist die
    // Kachelregel, nicht ein zweiter Regler.
    curveSlow: 0.20,
    // v1.1.37: Hoechsttempo in Haarnadel und Engstelle, das LETZTE Wort (ghostHaarnadelDeckel).
    haarnadelMax: 0.35,
    // v1.1.42 (WIP): Stufe MAX (ghostMaxTempo) - Gerade, Radius-1-Kurve (60 Grad und kleine 30 Grad),
    // Radius-2-Kurve (weite 30 Grad), Bremspunkt 'schiene' (ein Teil vorher) oder 'teil' (am Kurvenbeginn).
    maxGerade: 1.0, maxR1: 0.52, maxR2: 0.9, maxBremspunkt: 'schiene',
    // (v1.2.5 stand hier maxBeschl; seit v1.3.5 faehrt MAX mit den Arcade-Werten, siehe npcMotorWerte.)
    paare: true,        // v1.0.31: Paare links/rechts, Reihe dahinter (ghostPaare); Schalter fuer die Messsonde    // how much of that is given up in a curve
    // 0.5 statt 0. Die Naeherungslogik in ghostAssignBias gab es laengst - gleiche Runde
    // und Kachelindex hoechstens eins auseinander ergibt gegenlaeufige Versaetze - aber sie
    // wurde mit diesem Faktor multipliziert, und der stand auf Null. Das Feature war da und
    // konnte nie wirken.
    // 0,80 auf Wunsch (war 0,50). Der Querversatz ist gefahren bestaetigt - "funktioniert
    // perfekt in beide Richtungen, fuer 4 Ghosts gleichzeitig".
    // 2,0 statt 0,80, also der Anschlag des Reglers - vom Nutzer gesetzt, mit dem
    // Vermerk "aber selbst das reichte nicht fuer gute Ueberholmanoever". Was daran haengt,
    // steht beim 2-Stufen-Ausweichen (SPUR_PASS_AUSSEN in 60-track.js): der Versatz allein
    // hilft nicht, wenn beide Autos auf DERSELBEN Spur bleiben.
    lateral: 2.0,
    // Ideallinie, 0,7 statt 0,35. Gefahren war von 0,35 nichts zu merken, und die Rechnung
    // sagt warum: der Deckel begrenzt den Versatz auf 0,55, danach kam x 0,35 x 0,5 - also
    // 0,096 von 1, ein Sechstel dessen, was die Messung als sicher annimmt. Mit
    // GHOST_LINE_STEER = 1,0 und 0,7 sind es 0,385, viermal so viel; auf 100 Prozent genau
    // der Deckel. 0 = gerade Lenkung und nur der Anti-Ramm-Versatz.
    // 1,00 auf Wunsch (war 0,70) - genau der gemessene Deckel. Darueber wird die Linie
    // gemessen FLACHER und nicht besser, weil sie am Scheitel saettigt.
    // 2,0 statt 1,0 - vom Nutzer gesetzt. Bei der 3-Stufen-Linie ist das kein Feinschliff:
    // ihre Spuren sind gehaltene Befehle, und 200 Prozent schiebt sie ueber die Schranke der
    // Linienbreite hinaus an den mechanischen Anschlag. Genau das soll sie, denn was ein Auto
    // auf der Schiene bewegt, ist ein GROSSER gehaltener Befehl.
    line: 2.0,
    // EIGENE SPUREN. Jeder Ghost haelt eine feste, ihm eigene Linie ueber die Bahnbreite -
    // unabhaengig von Abstand, Strecke und Kachelzahl. Das ist der Unterschied zu den zwei
    // anderen Linieneinstellungen: ghost-lateral wirkt nur bei zwei Autos nebeneinander,
    // ghost-line erst ab drei Streckenteilen. Beides null heisst "alle stumpf in der Mitte",
    // und genau so wurde es gemeldet.
    // 0 auf Wunsch (war 0,50). Die eigenen Spuren bleiben gebaut und einschaltbar; ab
    // Werk fahren alle die Ideallinie, und der Querversatz haelt sie auseinander.
    // 1,0 statt 0 - vom Nutzer gesetzt. Eigene Spuren fuer jedes Auto, damit das Feld
    // nicht auf einer Linie faehrt.
    lanes: 1.0,
    // Rennwuerze. Ein Regler, fuenf Bausteine - siehe ghostSpice() weiter unten.
    // 0 auf Wunsch (war 0,40), und die Rennwuerze ist jetzt als experimentell
    // gekennzeichnet. Sie greift an sechs Stellen gleichzeitig ins Tempo ein, und solange
    // Ortung und Ueberholen nicht sauber sind, ist sie die Zutat, die jede Messung
    // verrauscht.
    // ---- DIE RENNWUERZE, IN EINZELNE SCHALTER ZERLEGT ------------------------------
    //
    // Bis v0.5.33 war das EIN Regler fuer sechs Bausteine. Wer ihn aufdrehte, bekam alle
    // sechs und wusste danach nicht, welcher davon das Gesehene erklaert - deshalb stand er
    // ab Werk auf 0 und war damit praktisch tot. Jetzt je Baustein ein Schalter, alle
    // ausdruecklich experimentell.
    //
    // DIE STAERKEN SIND JETZT DIE KONSTANTEN SELBST. Vorher wurde jeder Baustein mit dem
    // Reglerwert multipliziert; die SPICE_*-Konstanten tragen im Kommentar "volle Wuerze",
    // sind also genau die Werte bei 1. Ein Schalter, der auf 40 Prozent einschaltet, waere
    // eine versteckte zweite Einstellung.
    //
    // DAS GUMMIBAND FEHLT HIER, und das ist Absicht: es ist seit v0.5.32 "Feld
    // zusammenhalten" (ghostFeldStaffel) und dort besser - gestaffelt ueber das ganze Feld
    // statt nur auf den Fuehrenden. Zwei Regeln, die beide den Fuehrenden bremsen, waeren
    // zwei Abschlaege auf dieselbe Groesse.
    // ---- QUERTRAEGHEIT ------------------------------------------------------------
    //
    // Wie schnell ein Ghost seine Querlage aendern DARF, in Anteilen der Bahnbreite je
    // Sekunde. Gemeldet: "sie sollten nicht abrupt nach aussen wechseln, sondern das ganze
    // sollte etwas smoother aussehen. Bau vielleicht sowas wie Traegheit oder Smoothness
    // fuer Aenderung der Querlage im Fahren ein."
    //
    // WARUM ES DAS BRAUCHT: die Ideallinie ist eine Funktion des ORTES, nicht der Zeit. Beim
    // Kachelwechsel springt der gelesene Ort um einen Abtastpunkt, und bei einem Wechsel des
    // Kacheltyps aendert sich der Sollwert dort in einem Takt um bis zu 0,4 der Bahnbreite -
    // gemessen an SHG4HG3 zwischen Haarnadelausgang und Gerade. Ein Servo, der das in einem
    // Takt nachfuehrt, sieht aus wie ein Ruck, und ein Auto auf einer Schiene faehrt es auch
    // so.
    //
    // 2,0 JE SEKUNDE, UND NICHT MEHR 1,2 - eine Berichtigung, und der Grund ist
    // nachgemessen. 1,2 war fuer die ALTE Linie kalibriert, die auf einer Runde voller
    // gleichsinniger Kurven an einer Bahnseite klebte und sich deshalb kaum quer bewegte.
    // Seit die Linie von aussen anfaehrt und nach aussen ausfaehrt, verlangt sie ein
    // Vielfaches davon: der Weg von der Anfahrt (0,8 nach aussen) zum Scheitel (1,0 nach
    // innen) sind 1,8 Bahnbreiten, und bei halbem Gas (34 cm/s, gemessen) dauert eine halbe
    // Kachel rund 0,63 s - also bis zu 2,9 Bahnbreiten je Sekunde.
    //
    // Was 1,2 damit anrichtete, gemessen am Lenkbyte ueber 300 Takte:
    //
    //     Quertempo   min   max   Spanne   Spitze
    //        1,2      -67    46     113      67
    //        2,0      -95    73     168      95
    //        3,0      -96    96     192      96
    //
    // Die Ratenbegrenzung war also der BINDENDE Zwang und nicht die Linie: der Ghost kam
    // nicht mehr dorthin, wo die gezeichnete Linie lag.
    //
    // UND DER GRUND, WARUM SIE JETZT LOCKERER DARF, ist derselbe Umbau. 1,2 war die Antwort
    // auf einen Sollwert, der am Kacheltypwechsel SPRANG; die Rampen ueber eine Kachellaenge
    // machen ihn stetig, und eine Ratenbegrenzung gegen einen stetigen Sollwert muss nicht
    // mehr so eng sein. Sie bleibt trotzdem drin - als Schutz davor, dass ein
    // zurueckgestelltes Auto aus der Hand gerissen wird.
    // ---- TRAEGHEIT AB WERK AUS, wie bestellt --------------------------------------
    //
    // 4,0 ist das Maximum des Reglers, also die volle Bahnbreite in 250 ms statt in 500.
    // Der Grund ist nicht Geschmack: die 3-Stufen-Linie schaltet zwischen drei GEHALTENEN
    // Spuren um, und was zaehlt, ist die Zeit AUF einer Spur - nicht die Zeit auf dem Weg
    // dorthin. Gemessen hat die 3-Stufen-Linie Kachelmittelwerte von 80 bis 93 Byte gegen
    // 23 bis 56 beim Rundenzeitmodell; jede Millisekunde Ueberfahrt frisst davon.
    //
    // Der Regler bleibt: wer es weicher will, dreht ihn herunter. Er faengt bei 0,2 an,
    // und das ist eine ganze Sekunde je Spurwechsel.
    querTempo: 4.0,
    // ---- BREMS- UND GASVERHALTEN ---------------------------------------------------
    //
    // Gemeldet: "Bremsverhalten vor und Beschleunigungsverhalten nach Kurven der Ghosts soll
    // so aehnlich aussehen wie das in den Standardeinstellungen. Wenn Kalibrierung hier
    // schwierig ist, gib mir einen Slider."
    //
    // SIE IST SCHWIERIG, und der Grund ist nicht Faulheit: der Ghost und der Fahrer bekommen
    // ihr Gas aus verschiedenen Quellen. Beide gehen durch DASSELBE Fahrzeugmodell -
    // e.update({throttle, brake}) -, aber der Fahrer drueckt einen Trigger und ist damit
    // sofort am Anschlag, waehrend der Ghost einen PI-Regler auf ein Zieltempo hat, dessen
    // Ausgang zusaetzlich ratenbegrenzt ist.
    //
    // WAS DARAN NACHRECHENBAR IST: GHOST_SLEW_GAS = 1,6 je Sekunde heisst, dass voller
    // Gasbefehl 1/1,6 = 0,63 s braucht. Ein Fahrer am Trigger ist in etwa 0,15 s dort. Der
    // Ghost ist also rund viermal langsamer im Aufbau - und genau das sieht man am
    // Kurvenausgang.
    //
    // 1,0 IST DER GEMESSENE, STABILE ZUSTAND und bleibt deshalb die Vorgabe: alle
    // Tempopruefungen dieser App sind damit gefahren. Wer es fahrerhafter will, dreht auf;
    // bei 4,0 liegt der Aufbau bei 0,16 s und damit dort, wo ein Trigger liegt. Die
    // Ratenbegrenzung ist der Schutz davor, dass ein zurueckgestelltes Auto aus der Hand
    // gerissen wird - wer sie hochdreht, nimmt diesen Schutz zurueck, und der Hilfetext
    // sagt das.
    // Und dasselbe fuer das Gas - "auch zum Beschleunigen" war ausdruecklich bestellt.
    // 4,0 skaliert beide Verstaerkungen und beide Ratengrenzen des Tempo-Reglers, ein Ghost
    // greift damit sofort zu statt sich an sein Ziel heranzutasten.
    //
    // WAS DAS KOSTET, und es gehoert dazu: ein entschlossener Regler schiesst leichter
    // ueber. Der Anti-Windup daneben ist genau dafuer da, und der Boden bei 0,3 laesst den
    // alten, weichen Zustand jederzeit wieder einstellen.
    gasDynamik: 4.0,
    // BESTELLT: "das Feld noch etwas auffächern, indem die Abstände zwischen allen Autos
    // vergrößert werden (dazu slider)" und "Pro 4 Autos ... wie viele Überholmanöver pro
    // Runde ... auf 0m5 setzen". Beide experimentell.
    feldAbstand: 0,        // 0-100 %: vergroessert die Abstaende zwischen den Autos
    ueberholRate: 0.1,     // Ueberholmanoever pro Runde pro 4 Autos (v0.9.55: echte Rate)
    // ---- GHOST-BOXENSTOPP ----------------------------------------------------------
    //
    // pitAn steht auf AN, obwohl es neu und experimentell ist: bestellt war ein Feature, das
    // man sieht, und ein Schalter, der ab Werk aus ist, wird beim ersten Rennen nicht
    // gefunden. Abschaltbar ist er trotzdem, und das Etikett sagt, woran man ist.
    // STANDARD AUS, wie bestellt. Ein Boxenstopp ist ein Auto, das mitten im Rennen
    // stehen bleibt - wer die App zum ersten Mal startet, liest das als Fehler und nicht
    // als Feature. Wer ihn will, schaltet ihn ein.
    // v1.8.105 BESTELLT: "Default should be that NPC fuel and tyres is depleted at approximately the speed of player
    // cars' fuel, so that the cars go for a pit stop in time" - dafuer muss der Boxenstopp ab Werk an sein.
    pitAn: true,
    // Getrennt fuer das freie Fahren, und zwar auf Wunsch: dort stellt man Regler ein und
    // probiert aus, und ein Auto, das dabei ploetzlich zehn Sekunden steht, sieht nach einem
    // Fehler aus. Vorgabe an, damit es nicht versteckt ist.
    pitFrei: true,
    // v2.0.43: Wenn die Carrera Hybrid Boxengasse im Layout eingebaut oder als Option gewaehlt ist,
    // fahren NPCs standardmaessig hinein (im NPC-Menue abschaltbar).
    pitBoxengasse: true,
    // Die Standzeit. 5 s ist die Mitte des bestellten Bandes von 3 bis 10 und keine Messung -
    // wie lange ein Boxenstopp aussehen soll, ist Geschmack, deshalb der Regler.
    pitSek: 5,
    // Alle 5 bis 9 Runden, je Ghost gezogen. Dieselbe Bauform wie der Wetterwechsel (alle
    // 2 bis 6 Minuten, zufaellig gezogen): eine Zahl aus einem Band, bei jedem Stopp neu.
    // Sie braucht nur g.laps, und das ist der Zaehler, den ghostOrtGes ohnehin fuehrt.
    //
    // WARUM NICHT AM REIFENVERSCHLEISS: Ghosts haben keinen. Ihre Motoren werden mit
    // tyreEffect = 0 und fuelWeightEffect = 0 gebaut - "ghosts carry no fuel and take no
    // damage for now". Ein Stopp am Verschleiss des SPIELERS waere ein Ghost-Stopp aus einer
    // fremden Groesse, und mit abgeschalteter Reifensimulation feuerte er nie.
    pitRundenMin: 5,
    pitRundenMax: 9,
    wuerzeUeberholen: true,   // bestellt: an
    wuerzeAbstand: true,      // bestellt: an, "sodass sie sich nicht rammen"
    wuerzeForm: false,
    wuerzeFehler: false,
    wuerzeWindschatten: false,
    // Verteidigen und blaue Flagge. Beide Standard AUS: sie aendern, wer wem Platz macht,
    // und das soll niemand ungefragt bekommen. Welche Vorgabe taugt, entscheidet die
    // Kennzahlensonde in einem eigenen Schritt.
    wuerzeVerteidigen: false,
    wuerzeBlau: false,
    // Der Fahrer im NPC: 0 aus, 1 dezent, 2 ausgepraegt (98j-ki-persoenlichkeit.js, Regler ghost-fahrer). Bis v2.1.29 hiess das
    // `charakter`, wuerfelte je Rennen und war ab Werk aus. Die Startreaktion bleibt ein eigener Schalter, Standard AUS.
    fahrer: 1,
    wuerzeStart: false,
    // v0.9.5 (experimentell): Tempo-Streuung in Prozent (0 = alle gleich), Startversatz je
    // Zweierreihe, und zu zweit in Kurven innen/Mitte. Siehe ghostStreuFaktor, ghostStaffelMs,
    // ghostPaarKurve.
    tempoStreuung: 0,
    staffelStart: true,
    staffelMs: 250,
    paarKurve: true,
    // Lernen von Runde zu Runde, standardmaessig aus: es aendert das Fahrverhalten ueber
    // ein Rennen hinweg, und das soll niemand ungefragt bekommen.
    learnPace: false,
    leaderBrake: true,  // gestaffelt ueber das ganze Feld, siehe ghostFeldStaffel()
    leaderBrakePct: 0.14,
    // Default ON: the measurement says this is the mode in which the car holds the track by
    // itself, which is the only configuration in which a ghost works at all today.
    railMode: true,
    // Lernt der Ghost die Strecke, waehrend er faehrt? Er meldet ohnehin je Kachel ihre Art,
    // also laesst sich das Layout aus einer gefahrenen Runde zusammensetzen - dasselbe, was
    // der Streckenscan von Hand macht, nur nebenbei. Sobald eine Runde geschlossen ist, wird
    // sie als Strecke uebernommen, wenn noch keine da ist, und ab dann hat der Ghost seinen
    // Vorausblick und bremst vor Kurven.
    // BESTELLT: Standard jetzt AUS (vorher AN) - wer needCode nicht eigens einschaltet (siehe
    // direkt darunter), hat ohnehin keinen Streckencode zum Lernen, und automatisches Lernen
    // ohne dessen Wissen ueberraschte mit einer Strecke, die niemand angefordert hatte.
    learn: false,
    // BESTELLT, dann wieder zurueckgenommen: kurzzeitig stand hier AN. "Ich starte das
    // Rennen und nichts passiert" - ein Ghost ohne Streckencode PARKTE einfach, statt
    // ohne Karte weiterzufahren. Standard bleibt deshalb AUS: ohne Streckenwissen soll
    // der Ghost fahren (die Ideallinien-Faelle fallen dann ohnehin auf 0 Lenkversatz
    // zurueck, siehe ghostLineHeuristic()/ghostLineFromCode() - er faehrt also geradeaus/
    // in der Bahnmitte statt zu parken), nicht stehen bleiben. Wer gedruckte Strecke
    // liegen hat, kann es einschalten - dann haelt sich das Auto selbst auf der Bahn und
    // faehrt nur dort, wo es weiss, wo es ist.
    needCode: false,
    // BESTELLT (Phase 12, Punkt 8): "Recovery-Funktion... aber mach einen Schalter, wo
    // ich es abschalten kann." Standard AUS, wie wuerzeVerteidigen/wuerzeBlau: ein
    // missglueckter Rueckweg waere schlimmer als der bisherige, sichere Halt (siehe die
    // Begruendung bei ghostRecoveryVersuchen()), und das ist ungeprueft an einem echten
    // Auto - wer es einschaltet, tut es mit offenen Augen.
    wuerzeRecovery: false,
    // BESTELLT: \"Ziemlich oft bleiben Ghosts am Rand haengen, meist in Aussenkurven, weil Banden dran sind.
    // Er muesste am Streckencode sehen, wie es weitergeht, und nach links oder rechts lenken.\" Erweitert
    // den Rueckweg um aktives Lenken (siehe rwSchritt). Standard AUS, ungeprueft an einem echten Auto.
    rueckwegLenkung: false,
  };

  // ---- Der Anfangsabgleich der fuenf Wuerz-Kaestchen ---------------------------------
  //
  // HIER UND NICHT BEI DEN ZUHOERERN in 80-sound.js. Ein Kaestchen im Markup und sein Feld
  // in ghostCfg sind zwei Orte fuer einen Zustand, und der change-Zuhoerer feuert beim Laden
  // NICHT - ohne diesen Abgleich zeigte die Oberflaeche das eine und der Ghost taete das
  // andere, bis jemand den Schalter zweimal umlegt. Zwei Regler dieser App standen schon
  // einmal so da.
  //
  // Und warum nicht in 80-sound.js, wo die Zuhoerer stehen: ghostCfg ist ein const in DIESER
  // Datei, und 80-sound.js laeuft vorher. Ein Schreibzugriff von dort trifft die temporale
  // Todeszone, wirft, und nimmt den Rest der IIFE mit - gemeldet dann als ein Fehler an
  // ganz anderer Stelle. Genau so ist es mir beim Bauen passiert.
  for (const [id, feld] of (typeof WUERZE_SCHALTER === 'undefined' ? [] : WUERZE_SCHALTER)) {
    const el = document.getElementById(id);
    if (el) ghostCfg[feld] = el.checked;
  }

  // ---- WIE ENG IST DIE KACHEL, DIE DAS AUTO GERADE MELDET? -----------------------
  //
  // GHOST_TILE stand hier frueher als eigene, vom DRAHTCODE aus gelesene Tabelle mit vier
  // Eintraegen (0x01-0x06). Seit den vier 30-Grad-Kurven und der Engstelle fehlte ihr genau
  // das, was tileTightness() (weiter oben, fuer den layoutgestuetzten Vorausblick) laengst
  // richtig kennt - ein Auto, das gerade wirklich auf einer 30-Grad-Kurve oder in der
  // Engstelle stand, galt fuer DIESE Funktion als Gerade.
  //
  // Eine zweite Tabelle nachzutragen haette dieselbe Mehrdeutigkeit gebraucht, die
  // codeZuTyp() (60-track.js) schon loest: Drahtcode 0x0a ist im Ausdruck-Modus START, im
  // Bahn-Modus ENGSTELLE - MODUSABHAENGIG, und eine flache Tabelle ohne Modusbezug kann
  // das nicht unterscheiden (GHOST_TILE haette 0x0a also blind einem der beiden zugewiesen,
  // haette es je einen Eintrag dafuer gehabt).
  //
  // Also keine zweite Tabelle: codeZuTyp() macht aus dem Drahtcode den Kacheltyp, wie
  // ueberall sonst auch, und tileTightness() bewertet ihn auf derselben Skala wie der
  // Vorausblick. Zwei Wege, die dieselbe Frage beantworten, sind zwei Wege, die
  // auseinanderlaufen koennen - jetzt gibt es nur noch einen.
  function ghostTileInfo(code) { return { curve: tileTightness(codeZuTyp(code)) }; }

  // ---- Die Ortung gegen die GEMELDETE Schiene ausrichten ------------------------------
  //
  // WORUM ES GEHT, und es ist die Wurzel von drei gemeldeten Fehlern auf einmal.
  //
  // Der Kachelzaehler (Byte 11) zaehlt zuverlaessig, sagt aber nicht, WELCHE Kachel. Die App
  // setzt beim ersten beobachteten Wechsel g.tileIndex = 0 - sie NIMMT ALSO AN, das Auto
  // stehe an Start/Ziel. Wer seine Autos irgendwo auf die Bahn stellt und startet, hat damit
  // einen Versatz, und der bleibt das ganze Rennen ueber stehen.
  //
  // Folgen, alle drei gemeldet:
  //   "die Punkte sind nicht da, wo sie sein sollten"     - der Versatz IST der Fehler
  //   "Ideallinie klappt nicht, wahrscheinlich deswegen"  - sie liest die falsche Kachel
  //   "Kurvendrosselung hat nicht geklappt"               - sie bremst auf der Geraden
  //
  // WAS ES ZU MESSEN GIBT. Byte 12 ist der Code der Kachel, auf der das Auto STEHT - eine
  // Messung, keine Rechnung. Und die Kacheltypen des Editors SIND diese Codes:
  // TILE_TYPE.STRAIGHT ist 0x02, CURVE_LEFT 0x03, HAIRPIN 0x06. Gemeldeter Code und Layout
  // sind also unmittelbar vergleichbar, und der richtige Versatz ist der, unter dem sie
  // uebereinstimmen.
  //
  // WIE, UND WAS ES KOSTET. Je moeglicher Versatz eine Stimme, aufgesammelt ueber die
  // Kachelwechsel - bei 17 Kacheln also 17 Vergleiche einmal je Kachel, nicht je Sendetakt.
  // Der Versatz ist konstant, deshalb duerfen die Stimmen sich ueber die ganze Fahrt
  // summieren: eine einzelne Kachel unterscheidet kaum (halbe Bahn ist Gerade), eine
  // Folge von acht ist eindeutig.
  //
  // Angewandt wird EINMAL und nur, solange keine Runde gezaehlt ist. Danach waere eine
  // Verschiebung eine Faelschung der Rundenzaehlung, und die Zaehlung ist das, was ein
  // Rennen entscheidet.

  // Passt ein Layout-Typ zu einem gemeldeten Code? Start/Ziel hat zwei Codes (0x0a und der
  // alte 0x01), Boxengassen-Kacheln (0x100) melden nie einen und stimmen deshalb mit nichts.
  // ---- EIN VERGLEICH, EINE UEBERSETZUNG ------------------------------------------
  //
  // Hier standen drei Sonderfaelle nebeneinander, und der letzte war der gefaehrliche:
  // TILE_TYPE.START ist 0x0a, und 0x0a ist im BAHN-Modus die ENGSTELLE. Dieselbe Zahl,
  // zwei Bedeutungen - ein blosses `typ === code` haette jede ueberfahrene Engstelle als
  // Stimme fuer die Start/Ziel-Kachel gezaehlt und die Ortung um genau diese Stelle
  // verschoben.
  //
  // codeZuTyp() (60-track.js) beantwortet das an EINER Stelle, samt Leseart, und deckt
  // dabei auch Boxengasse (0x07) und die vier 30-Grad-Kurven mit ab. Ein zweiter Satz
  // Sonderfaelle hier waere der Ort, an dem die beiden auseinanderlaufen.
  //
  // Eine gespeicherte Strecke kann Start/Ziel noch als 0x01 fuehren (Altbestand);
  // migrateTiles() wandert sie beim Laden auf 0x0a, und isStartCode faengt den Rest.
  function ortPasst(typ, code) {
    if (typ === undefined || typ === null || code === undefined || code === null) return false;
    if (isStartCode(code)) return isStartCode(typ) || typ === TILE_TYPE.START;
    if (typ === TILE_TYPE.PIT && code === TILE_TYPE.STRAIGHT) return true;   // zweite Haelfte des Boxenelements auf der Hauptspur (boxBleibt)
    return typ === codeZuTyp(code);
  }

  // Die Start/Ziel-Kachel im Layout. Es gibt genau eine; gaebe es mehrere, gilt die erste,
  // und dann ist die Rundenzaehlung ohnehin nicht eindeutig.
  function ortStartIndex(tiles) {
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t && (t.type === TILE_TYPE.START || isStartCode(t.type))) return i;
    }
    return -1;
  }

  // ALLE Start/Ziel-Kacheln, nicht nur die erste. Seit v0.9.64 sind weitere START-Kacheln
  // Sektorgrenzen (gelb), nur die erste ist die Rundenlinie (gruen). Ein Ghost, der eine
  // Sektorgrenze ueberfaehrt, liest denselben START-Code wie an der Rundenlinie - und darf
  // den Ort nicht auf die ERSTE Kachel zuruecksetzen und eine Runde zaehlen.
  function ortStartIndices(tiles) {
    const out = [];
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t && (t.type === TILE_TYPE.START || isStartCode(t.type))) out.push(i);
    }
    return out;
  }

  // Mindestens so viele Stimmen, und mindestens so viel Vorsprung vor JEDEM anderen Versatz.
  const ORT_STIMMEN_MIN = 4;
  const ORT_VORSPRUNG = 3;

  // Das Boxenelement (TILE_TYPE.PIT, 86 cm) zaehlt zwei Schritte: 0x0e und dann 0x0f (Bucht) oder 0x02 (Hauptspur). true: das Auto ist noch auf
  // demselben Teil. Bis v2.1.28 galt das nur fuer die Bucht: wer vorbeifuhr, war bis Start/Ziel ein Teil zu weit, und von zwei Elementen direkt
  // hintereinander kannte die Ortung nur eins. boxHalbK: das Teil, dessen zweite Haelfte schon gezaehlt ist; boxVorCode: der vorige Code.
  // code undefined: ein Schritt, dessen Meldung verloren ging (spielerOrtTick kennt nur den letzten Code).
  function boxBleibt(g, code) {
    const tiles = currentTrackTiles, k = g.tileIndex, vor = g.boxVorCode;
    g.boxVorCode = code;
    if (k === null || k === undefined || !tiles || !tiles[k] || tiles[k].type !== TILE_TYPE.PIT) return false;
    const kasten = isCarreraBoxCode(code), halb = g.boxHalbK === k;
    if (code === CODE_BOX_EIN && halb && tiles[(k + 1) % tiles.length].type === TILE_TYPE.PIT) { g.boxHalbK = null; return false; }   // das naechste Element beginnt
    if (code === CODE_BOX_EIN && !isCarreraBoxCode(vor)) { g.boxHalbK = null; return true; }      // erst jetzt wirklich hier
    if (kasten || (!halb && (code === undefined || ((vor === CODE_BOX_EIN || vor === undefined) && code === TILE_TYPE.STRAIGHT)))) { g.boxHalbK = k; return true; }
    g.boxHalbK = null;
    return false;
  }
  function ortAbgleich(car) {
    const g = car.ghost;
    const tiles = currentTrackTiles;
    if (!g || !tiles || tiles.length < 3) return;
    if (g.tileIndex === null || g.tileIndex === undefined) return;
    const code = car.tileCode;
    // Nur GUELTIGE Codes zaehlen. 0x00 heisst "neben der Bahn", 0xff "nichts gelesen" -
    // beide sagen nichts ueber die Kachel und wuerden nur Rauschen beitragen.
    if (code === TILE_OFFTRACK || code === 0xff || code === undefined) return;
    const n = tiles.length;

    // ---- 1. START/ZIEL IST EINDEUTIG, und das ist der starke Teil -------------------
    //
    // Es gibt genau eine Start/Ziel-Kachel. Meldet das Auto ihren Code, ist der Ort nicht
    // zu schaetzen, sondern BEKANNT - keine Abstimmung, keine Schwelle, kein Verdacht. Und
    // es gilt jede Runde neu: verliert der Zaehler unterwegs eine Kachel, ist es beim
    // naechsten Zieldurchgang wieder in Ordnung.
    if (isStartCode(code)) {
      g.ortSicher = true;             // v1.0.37: der Ort ist exakt, nicht geschaetzt
      // v0.9.74: nicht mehr blind auf die ERSTE Start-Kachel. Bei mehreren Start-Kacheln
      // (Rundenlinie + Sektorgrenzen) ist der Ort nur dann eindeutig, wenn man die Kachel
      // nimmt, die der laufende Kachelzaehler gerade meldet - sonst setzt eine Sektorgrenze
      // den Ghost auf die Rundenlinie zurueck und zaehlt ihm eine Runde zu viel.
      const ziele = ortStartIndices(tiles);
      if (!ziele.length) return;
      let ziel = ziele[0], besterD = Infinity;
      for (const z of ziele) {
        let d = Math.abs(z - g.tileIndex);
        d = Math.min(d, n - d);
        if (d < besterD) { besterD = d; ziel = z; }
      }
      // Safety Car von neben der Strecke: der erste Start/Ziel-Code nach dem Losfahren macht aus der
      // Zaehlung einen Ort. Der Startpunkt liegt so viele Kacheln vor Start/Ziel, wie seither
      // gefahren wurden (+-1 Kachel: ob der erste Zaehlerwechsel an der Einfahrt oder eine Kachel
      // dahinter faellt, weiss die App nicht).
      if (car.role === 'safetycar' && g.scBoxK !== undefined && g.scBoxK !== null) {
        const gemessen = (((ziel - g.scBoxK) % n) + n) % n;
        if (car.scBoxRennen === scRennenNr && Number.isInteger(car.scBoxKachel) && car.scBoxN === n) {
          // Zweiter und jeder weitere Einsatz im selben Rennen: der Startpunkt bleibt (kein Wandern).
          log(garageLabel(car) + ': Safety Car behaelt den Startpunkt Kachel ' + car.scBoxKachel
              + ' (jetzt gemessen: ' + gemessen + ', ' + g.scBoxK + ' Kacheln vor Start/Ziel).', 'info');
        } else {
          car.scBoxKachel = gemessen;
          car.scBoxN = n;
          car.scBoxRennen = scRennenNr;
          log(garageLabel(car) + ': Safety Car merkt sich den Startpunkt neben der Strecke: Kachel '
              + car.scBoxKachel + ' (' + g.scBoxK + ' Kacheln vor Start/Ziel).', 'info');
        }
        g.scBoxK = null;
      }
      if (g.tileIndex !== ziel) {
        const vor = g.tileIndex;
        g.tileIndex = ziel;
        // DIE RUNDENZAEHLUNG haengt am Index 0 (siehe die Ueberfahrt in ghostTick). Wurde
        // gerade dorthin ausgerichtet, dann IST das die Ueberfahrt, die der falsche Index
        // verschlafen hat. Ohne diese Zeile zaehlte weiterhin irgendeine Kachel mitten auf
        // der Bahn als Rundenschluss - also genau der Fehler, der die Ortung erst schief
        // gemacht hat, nur eine Ebene hoeher.
        if (ziel === 0 && vor !== 0) g.laps++;
        g.ortAngewandt = true;
        log(garageLabel(car) + ': Ortung an Start/Ziel gesetzt (war Kachel ' + vor
            + ', ist ' + ziel + ').', 'info');
      }
      return;
    }

    // v2.0.43: Carrera Hybrid Boxengasse (0x0e / 0x0f) ist eindeutig, sobald das Layout eine PIT-Kachel hat.
    if (typeof isCarreraBoxCode === 'function' && isCarreraBoxCode(code)) {
      let bestBox = -1, besterD = Infinity;
      for (let i = 0; i < n; i++) {
        if (tiles[i] && tiles[i].type === TILE_TYPE.PIT) {
          let d = Math.abs(i - g.tileIndex);
          d = Math.min(d, n - d);
          if (d < besterD) { besterD = d; bestBox = i; }
        }
      }
      if (bestBox >= 0) {
        g.ortSicher = true;
        if (g.tileIndex !== bestBox) {
          g.tileIndex = bestBox;
          g.ortAngewandt = true;
        }
        return;
      }
    }

    // ---- 2. Die Abstimmung, als VORSCHAU bis zum ersten Zieldurchgang ---------------
    //
    // Sie ist nicht so gut wie Start/Ziel und soll es nicht sein: sie holt die Punkte in der
    // ERSTEN Runde an die richtige Stelle, bevor das Auto die Linie erreicht.
    if (!g.ortStimmen || g.ortStimmen.length !== n) g.ortStimmen = new Array(n).fill(0);
    for (let o = 0; o < n; o++) {
      const t = tiles[(g.tileIndex + o) % n];
      if (t && ortPasst(t.type, code)) g.ortStimmen[o]++;
    }
    if (g.ortAngewandt || g.laps > 0) return;
    let best = 0;
    for (let o = 1; o < n; o++) if (g.ortStimmen[o] > g.ortStimmen[best]) best = o;
    if (best === 0) return;
    if (g.ortStimmen[best] < ORT_STIMMEN_MIN) return;
    // EINDEUTIGKEIT gegen JEDEN anderen Versatz, nicht nur gegen die jetzige Annahme.
    //
    // GEMESSEN, und es war ein Fehler in meinem ersten Entwurf: auf einer symmetrischen
    // Strecke liefern zwei Versaetze dieselben Treffer bis auf die eine Start/Ziel-Kachel.
    // Die Testfolge SG2H2G2R2G2H2G2R2 ist so eine - zweimal G2H2G2R2 -, und der Vergleich
    // nur gegen die Annahme verschob dort FUENF von 17 Versaetzen um genau die halbe Runde.
    // Auf einer solchen Strecke ist die Abstimmung ehrlich unentscheidbar, und warten ist
    // besser als raten: der Zieldurchgang oben klaert es exakt.
    let zweit = -1;
    for (let o = 0; o < n; o++) if (o !== best && g.ortStimmen[o] > zweit) zweit = g.ortStimmen[o];
    if (g.ortStimmen[best] - zweit < ORT_VORSPRUNG) return;
    // Anwenden. Die Stimmen wandern mit, sonst zeigte die 0 weiter auf die widerlegte
    // Annahme.
    const roh = g.tileIndex + best;
    g.tileIndex = roh % n;
    // Verschiebt sich der Index ueber das Rundenende, ist das Auto weiter als angenommen und
    // hat die Linie in Wahrheit schon ueberfahren.
    g.laps += Math.floor(roh / n);
    const alt = g.ortStimmen;
    g.ortStimmen = new Array(n);
    for (let i = 0; i < n; i++) g.ortStimmen[i] = alt[(i + best) % n];
    g.ortAngewandt = true;
    log(garageLabel(car) + ': Ortung um ' + best + ' Kacheln nachgezogen ('
        + g.ortStimmen[0] + ' zu ' + alt[0] + ' Stimmen). Die Startannahme '
        + '"steht an Start/Ziel" war falsch.', 'info');
  }

  // Stimmen gemeldete Kachel und Layout an DIESER Stelle ueberein? Das ist die Auskunft
  // darueber, ob dem gerechneten Ort gerade zu glauben ist - und damit dem Vorausblick, der
  // ohne sie ins Leere bremst. null heisst "nicht entscheidbar" (kein Layout, kein Code).
  function ortStimmt(car) {
    const g = car.ghost;
    const tiles = currentTrackTiles;
    if (!g || !tiles || tiles.length < 2) return null;
    if (g.tileIndex === null || g.tileIndex === undefined) return null;
    const code = car.tileCode;
    if (code === TILE_OFFTRACK || code === 0xff || code === undefined) return null;
    const t = tiles[g.tileIndex % tiles.length];
    return t ? ortPasst(t.type, code) : null;
  }

  // Wie eng ist ein Kachel-TYP? Dieselbe Skala, ob sie aus dem LAYOUT kommt (der
  // Vorausblick kennt nur das) oder aus dem GEMELDETEN CODE (ghostTileInfo() oben liest
  // sie ueber codeZuTyp() aus demselben Typ) - eine Skala fuer beide Wege.
  function tileTightness(t) {
    if (t === TILE_TYPE.HAIRPIN || t === TILE_TYPE.HAIRPIN_LEFT) return 2;
    // ---- DIE ENGSTELLE ZAEHLT WIE EINE HAARNADEL, wie bestellt --------------------
    //
    // "Engstelle: Tempo so drosseln wie in Haarnadelkurve." Und das ist nicht nur eine
    // Ansage, es folgt aus der Sache: sie ist nicht eng im RADIUS, sondern in der BREITE -
    // und was dort Tempo kostet, ist dasselbe wie in der Haarnadel, naemlich fehlender
    // Platz fuer einen Fehler. Die Zwei ist ausserdem die Stufe, ab der die Ueberholsperre
    // greift (SPICE_PASS_KEIN_HAARNADEL_VORAUS), und genau dort will man auch nicht
    // nebeneinander fahren.
    if (t === TILE_TYPE.ENGE) return 2;
    if (t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.CURVE_RIGHT) return 1;
    // Die kleine 30-Grad-Kurve hat DENSELBEN Radius wie die 60-Grad-Kurve, nur den halben
    // Winkel - dieselbe Querbeschleunigung bei gleichem Tempo, also dieselbe Stufe.
    if (t === TILE_TYPE.KLEIN_LEFT || t === TILE_TYPE.KLEIN_RIGHT) return 1;
    // Die weite Kurve hat dreifachen Radius. Bei gleichem Tempo ein Drittel der
    // Querbeschleunigung - sie braucht keine Drosselung, und eine zu verordnen hiesse,
    // das Feld auf einer schnellen Kurve grundlos einzubremsen.
    return 0;
  }

  // Which way does the piece we are on turn? Only the layout knows.
  // Returns -1 (left), +1 (right) or 0 (straight / unknown).
  function ghostTurnDir(car, lookahead) {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 2 || car.ghost.tileIndex === null) return 0;
    const i = (car.ghost.tileIndex + (lookahead || 0)) % tiles.length;
    const t = tiles[i] && tiles[i].type;
    // EINE Tabelle fuer beide: ghostTurnOf steht weiter unten und beantwortet dieselbe
    // Frage fuer einen Typ. Hier stand eine zweite Aufzaehlung, und beim Nachtragen der
    // 30-Grad-Kurven habe ich prompt nur eine der beiden erwischt.
    return ghostTurnOf(t);
  }

  // ---- RUECKWEG MIT LENKUNG (NPC, WIP) --------------------------------------------------
  // Der bestehende Rueckweg (wuerzeRecovery) laesst die Ideallinie lenken und erkennt \"haengt fest\" am
  // MODELLtempo - das steigt mit dem Gas, auch wenn das echte Auto an der Bande steht. Der Autor hat
  // bewusst keine eigene Lenkrichtung erfunden: eine falsch geratene Seite lenkt WEITER weg. Hier ist die
  // Richtung aber nicht geraten: wer in einer AUSSENkurve an der Bande haengt, kommt auf der INNENseite der
  // Kurve weg, und die kennt die App aus dem Streckencode (ghostTurnDir: links -1, rechts +1). Auf der
  // Geraden gilt die Gegenseite der Querlage (am rechten Rand nach links). Ein Versuch ist ein Zyklus aus
  // Zurueckschieben (Rueckwaertsschub wie beim Safety Car), Raeder voll zur Innenseite bei Vorwaertsfahrt
  // (ohne Spur-Bytes) und kurz normaler Spurfuehrung, mit der Querlage zur Innenseite.
  function rwZurueckMs() {
    const el = $('ghost-rw-zurueck-ms');
    const v = el ? parseFloat(el.value) : 250;
    return Number.isFinite(v) ? Math.max(0, Math.min(600, v)) : 250;
  }
  function rwLenkMs() {
    const el = $('ghost-rw-lenk-ms');
    const v = el ? parseFloat(el.value) : 600;
    return Number.isFinite(v) ? Math.max(200, Math.min(1200, v)) : 600;
  }
  if ($('ghost-rw-zurueck-ms')) {
    const zeigenZ = () => { if ($('ghost-rw-zurueck-ms-val')) $('ghost-rw-zurueck-ms-val').textContent = Math.round(rwZurueckMs()) + ' ms'; };
    $('ghost-rw-zurueck-ms').addEventListener('input', zeigenZ);
    zeigenZ();
  }
  if ($('ghost-rw-weich')) {
    const zeigenRW = () => { if ($('ghost-rw-weich-val')) $('ghost-rw-weich-val').textContent = Math.round(rwWeich() * 100) + ' %'; };
    $('ghost-rw-weich').addEventListener('input', zeigenRW);
    zeigenRW();
  }
  if ($('ghost-rw-lenk-ms')) {
    const zeigenL = () => { if ($('ghost-rw-lenk-ms-val')) $('ghost-rw-lenk-ms-val').textContent = Math.round(rwLenkMs()) + ' ms'; };
    $('ghost-rw-lenk-ms').addEventListener('input', zeigenL);
    zeigenL();
  }
  // WEICH. GEMELDET: \"Das Rangieren wirkt etwas hektisch\" - voller Rueckwaertsschub, Raeder sofort voll
  // eingeschlagen, nach 0,3 s der naechste Versuch. Der Regler (0..100 %, Vorgabe 0 = wie getestet) macht
  // drei Dinge: der Rueckwaertsschub laeuft aus, die Raeder werden eingeschlagen und vor dem Ende wieder
  // geloest (Rampe, bis zu 35 % der Lenkzeit je Seite) und die Pause zwischen den Versuchen waechst bis
  // auf 1 s. Dafuer gibt es weniger Versuche in den 4,5 s.
  function rwWeich() {
    const el = $('ghost-rw-weich');
    const v = el ? parseFloat(el.value) : 0;
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : 0;
  }
  // TEMPO UND PAUSE. GEMELDET: \"Kann man das Tempo beim Rangieren reduzieren? Und die Zeit zwischen den Versuchen
  // hoeher einstellen, bis 2 Sekunden?\" Das Gas nach dem Zuruecksetzen kam aus der Fahrsteuerung, die das
  // Modelltempo vom Stehen an der Bande weiterfuehrte - das Modell hatte waehrend des Haengens weiter
  // beschleunigt, das echte Auto bekam dann einen Satz nach vorn. Jetzt begrenzt rwTempo() das Gas, solange
  // die Raeder eingeschlagen sind; zwischen den Versuchen gilt mindestens die Leseschwelle, sonst liest das
  // Auto die Bahn nicht wieder. rwPauseMs() ist die Pause zwischen zwei Versuchen (vorher nur ueber
  // \"weich\" bis 1 s); \"weich\" gibt weiter eine Untergrenze vor.
  function rwTempo() {
    const el = $('ghost-rw-tempo');
    const v = el ? parseFloat(el.value) : 50;
    return Number.isFinite(v) ? Math.max(0.25, Math.min(1, v / 100)) : 0.5;
  }
  function rwPauseMs() {
    const el = $('ghost-rw-pause-ms');
    const v = el ? parseFloat(el.value) : 300;
    return Number.isFinite(v) ? Math.max(300, Math.min(2000, v)) : 300;
  }
  if ($('ghost-rw-tempo')) {
    const zeigenRT = () => { if ($('ghost-rw-tempo-val')) $('ghost-rw-tempo-val').textContent = Math.round(rwTempo() * 100) + ' %'; };
    $('ghost-rw-tempo').addEventListener('input', zeigenRT);
    zeigenRT();
  }
  if ($('ghost-rw-pause-ms')) {
    const zeigenRP = () => { if ($('ghost-rw-pause-ms-val')) $('ghost-rw-pause-ms-val').textContent = Math.round(rwPauseMs()) + ' ms'; };
    $('ghost-rw-pause-ms').addEventListener('input', zeigenRP);
    zeigenRP();
  }
  // WARTEZEIT. GEMELDET: \"Manchmal kommt der Ghost gegen die Bande und koennte weiterfahren, faengt aber schon
  // mit dem Rangieren an. Das ist unrealistisch.\" Der Rueckweg begann sofort mit der Bestaetigung des
  // Abgangs (0,9 s Gerade, 1,2 s Kurve, 1,8 s Haarnadel). Jetzt faehrt das Auto nach der Bestaetigung noch
  // rwWarteMs() normal weiter (Spurfuehrung wie im alten Rueckweg), und die 4,5 s Rangieren beginnen erst
  // danach. Liest es in der Wartezeit wieder einen gueltigen Code, endet der Rueckweg, ohne zu rangieren.
  function rwWarteMs() {
    const el = $('ghost-rw-warte-ms');
    const v = el ? parseFloat(el.value) : 1000;
    return Number.isFinite(v) ? Math.max(0, Math.min(5000, v)) : 1000;
  }
  if ($('ghost-rw-warte-ms')) {
    const zeigenWM = () => { if ($('ghost-rw-warte-ms-val')) $('ghost-rw-warte-ms-val').textContent = Math.round(rwWarteMs()) + ' ms'; };
    $('ghost-rw-warte-ms').addEventListener('input', zeigenWM);
    zeigenWM();
  }
  const rwGlatt = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  // Die Lenkstaerke im Lauf einer Lenkphase (x 0..1): Rampe hoch, voll, Rampe runter.
  function rwRampe(x, w) {
    const f = 0.35 * w;
    if (!(f > 0)) return 1;
    if (x < f) return rwGlatt(x / f);
    if (x > 1 - f) return rwGlatt((1 - x) / f);
    return 1;
  }
  // Die Seite, zu der das Auto sich befreien soll: +1 rechts, -1 links, 0 unbekannt.
  function rwInnen(car) {
    const g = car && car.ghost;
    if (!g) return 0;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (n >= 2 && g.tileIndex !== null && g.tileIndex !== undefined) {
      // letzte bekannte Kachel, dann die naechste, dann die vorige (der Zaehler bleibt beim Ausfall stehen)
      for (const vor of [0, 1, n - 1]) {
        const d = ghostTurnDir(car, vor);
        if (d) return d;
      }
    }
    const q = g.rwLetzteQuer !== undefined ? g.rwLetzteQuer : (g.querIst !== undefined && g.querIst !== null ? g.querIst : g.querSoll);
    return Math.abs(q || 0) >= 0.3 ? (q > 0 ? -1 : 1) : 0;
  }
  // Wo im Versuchszyklus sind wir? null, solange kein Rueckweg mit Lenkung laeuft.
  function rwSchritt(car, now) {
    const g = car && car.ghost;
    if (!ghostCfg.wuerzeRecovery || !ghostCfg.rueckwegLenkung || !g || !g.rwAktiv || !g.recoverUntil || car.parked || now >= g.recoverUntil) return null;
    if (now < (g.rwBeginn || 0)) return null;                               // Wartezeit: noch kein Rangieren
    const zurueck = rwZurueckMs(), lenk = rwLenkMs();
    const bahn = Math.max(rwPauseMs(), GHOST_RECOVER_BAHN_MS + 700 * rwWeich());   // Pause zwischen den Versuchen: eingestellt, mit \"weich\" mindestens bis 1 s
    const p = (now - (g.rwBeginn || g.recoverStart || now)) % (zurueck + lenk + bahn);
    const dir = g.rwInnen || 0;
    if (p < zurueck) return { phase: 'zurueck', dir, anteil: zurueck > 0 ? p / zurueck : 0 };
    if (p < zurueck + lenk) return { phase: 'lenken', dir, anteil: (p - zurueck) / lenk };
    return { phase: 'bahn', dir, anteil: (p - zurueck - lenk) / bahn };
  }
  // Die Querlage zwischen zwei Versuchen: zur Innenseite, damit die Spurfuehrung das Auto von der Bande wegzieht.
  function rwQuer(car, now) {
    const r = rwSchritt(car, now);
    return (r && r.phase === 'bahn' && r.dir) ? r.dir * 0.6 : null;
  }

  // Wie weit sind wir durch die aktuelle Kachel? 0 am Anfang, 1 am Ende.
  //
  // Es gibt kein Byte dafuer, aber die Kachelgrenzen sind bekannt (Byte 11 springt), also
  // laesst sich die Phase aus der Zeit seit dem Sprung geteilt durch die typische
  // Kacheldauer schaetzen. Die Dauer wird gleitend mitgefuehrt statt festgelegt: sie
  // haengt am Tempo, und ein fester Wert waere bei halbem Gas doppelt falsch.
  //
  // Warum die Phase ueberhaupt: fuer die eigenen Ghosts der Original-App erklaeren
  // Kachelindex UND Phase zusammen 85 Prozent der Lenkvarianz (Reststreuung 21.7 gegen
  // 56.7 bei einem der beiden Autos, 55 Prozent beim anderen). Eine Linie, die nur den
  // Kachelindex kennt, kann Anstellen, Scheitel und Herausfahren nicht trennen.
  const GHOST_TILE_MS_MIN = 250;    // schneller ist keine Kachel je gefahren worden
  const GHOST_TILE_MS_MAX = 4000;
  function ghostTilePhaseZeit(car) {
    const g = car.ghost;
    if (!g || !car.tileAt) return 0;
    // Die mitgefuehrte Dauer ist ein Mittel ueber ALLE Kacheln. Eine Haarnadel ist aber
    // dreimal so lang wie eine Gerade, also war die Phase dort nach einem Drittel bei 1 und
    // blieb dort stehen - und beim Kachelwechsel sprang der Linienversatz. Gemessen an der
    // Testfolge SGHGH waren das 0.39 quer ueber die Bahn, gegen 0.12 auf einer Strecke ohne
    // Haarnadel. Die relative Laenge kommt aus der Abtastdichte der Mittellinie, die
    // trackCenterline() ohnehin nach Drehwinkel vergibt.
    return Math.max(0, Math.min(1, (rennZeitJetzt() - car.tileAt) / ghostTileDauer(g)));
  }

  // ====================================================================================
  // DIE PHASE AUS DEM WEG, und warum sie besser schaetzt als die Uhr
  // ====================================================================================
  //
  // Die Zeitschaetzung darueber teilt die verstrichene Zeit durch eine gemessene MITTLERE
  // Dauer dieses Kacheltyps. Sie ist damit genau dort am schlechtesten, wo sie am
  // wichtigsten ist: beim Anbremsen dauert die Kachel laenger als das Mittel, die Phase
  // laeuft also voraus - und sie indexiert die Ideallinie und das Bremsprofil. Der Ghost
  // haelt sich fuer weiter am Scheitel, als er ist. Gemessen klebte sie 3 bis 10 Prozent
  // jeder Kachel am Deckel.
  //
  // DER WEG HAT DIESEN FEHLER NICHT, und zwar aus einem Grund, der keine Feinheit ist: der
  // Weg zwischen zwei Zaehlersprüngen ist eine GEOMETRISCHE KONSTANTE und haengt nicht am
  // Gas, waehrend die Dauer Laenge und Tempo vermischt. Ein langsam gefahrenes Stueck
  // dauert laenger, ist aber nicht laenger.
  //
  // UND ER IST SELBSTKALIBRIEREND. `erwartet` ist nicht die gerechnete Kachellaenge,
  // sondern ein Mittel ueber den TATSAECHLICH aufintegrierten Weg zwischen zwei Sprüngen.
  // Damit kuerzt sich jeder konstante Skalenfehler des Tempomodells heraus - und das ist
  // wichtig, weil das Tempo eines Ghosts kein Messwert ist, sondern der Zustand seines
  // eigenen gerechneten Motors. Dasselbe gilt fuer die bis zu einen Takt (45 ms) spaete
  // Sprungerkennung: sie steckt in Zaehler UND Nenner.
  //
  // ---- WAS DABEI NEU SCHIEFGEHEN KANN, und es ist das Gegenteil von vorher ----------
  //
  // Die Zeitphase kann nur nach OBEN scheitern: sie erreicht 1 und bleibt dort. Die
  // Wegphase kann UNTERSCHREITEN - erreicht sie das Kachelende nicht, fehlt der Ideallinie
  // das letzte Stueck JEDER Kachel, und beim Wechsel springt der Versatz. Genau das
  // verbietet der Kommentar unter ghostTilePhase(), und genau das hat der Selbsttest
  // "Ideallinie stetig" schon einmal mit 2,48 Eigenschritten gefangen.
  //
  // Zwei Sicherungen dagegen:
  //
  //   1. Ein Messwert geht nur in das Mittel ein, wenn er zwischen 0,4 und 2,5 mal der
  //      gerechneten Kachellaenge liegt - dieselbe Bauform wie GHOST_TILE_MS_MIN/MAX bei
  //      der Zeitmessung, aus demselben Grund: ein von Hand zurueckgestelltes oder
  //      angeschobenes Auto liefert sonst EINEN Ausreisser, der diesen Kacheltyp dauerhaft
  //      verbiegt.
  //   2. Zwei Messungen je Typ, bevor der Weg das Sagen hat (GHOST_DAUER_MIN_N, dieselbe
  //      Schwelle wie bei der Dauer). Bis dahin gilt die Uhr.
  //
  // Und das FAHRERAUTO bleibt bei der Uhr, ohne Sonderfall: playerCar.ghost ist `nurOrt`
  // und hat keinen Motor (siehe spielerOrt()), also gibt es dort kein Tempo zu
  // integrieren, g.kachelWeg bleibt undefiniert und ghostTileWegSoll() liefert null.
  //
  // ---- ES BLEIBT BEI EINER ORTSDEFINITION, und das ist eine Entscheidung -----------
  //
  // Damit schaetzen zwei Autos ihre Phase moeglicherweise verschieden: ein Ghost aus dem
  // Weg, das Fahrerauto aus der Uhr. Naheliegend waere, fuer ABSTAENDE beide auf die Uhr
  // zu zwingen, damit die Differenz aus einer Quelle kommt. Das ist hier bewusst NICHT
  // gemacht, aus zwei Gruenden:
  //
  //   1. ghostOrt() ist die EINE Ortsdefinition dieser Datei (siehe den Kommentar dort) -
  //      sie wieder aufzuspalten waere genau der Zustand, aus dem sie entstanden ist.
  //   2. Der Abstand, auf den es ankommt, haengt gar nicht an der Phase: der Abstandhalter
  //      rechnet seit v0.5.47 mit der ZEITLUECKE aus Kachelstempeln
  //      (ghostZeitLuecke), und der Kachelabstand daneben hat unterhalb einer Kachel
  //      ohnehin keine Aufloesung - gemessen meldete er in 1517 nahen Stichproben jedes
  //      Mal glatt 1,00.
  //
  // Beide Seiten die jeweils BESSERE Schaetzung benutzen zu lassen ist deshalb der
  // kleinere Fehler, nicht der groessere.
  const GHOST_WEG_MIN_F = 0.4;
  const GHOST_WEG_MAX_F = 2.5;

  function ghostNoteTileWeg(car, weg, typ) {
    const g = car.ghost;
    if (!g || typ === null || typ === undefined || !(weg > 0)) return;
    const soll = tileLength(typ);
    if (!(soll > 0)) return;
    if (weg < GHOST_WEG_MIN_F * soll || weg > GHOST_WEG_MAX_F * soll) return;
    g.tileWegTyp = g.tileWegTyp || {};
    g.tileWegTypN = g.tileWegTypN || {};
    g.tileWegTyp[typ] = g.tileWegTyp[typ] ? g.tileWegTyp[typ] * 0.7 + weg * 0.3 : weg;
    g.tileWegTypN[typ] = (g.tileWegTypN[typ] || 0) + 1;
  }

  // Der erwartete Weg ueber die Kachel, auf der das Auto GERADE liegt. null heisst "noch
  // nicht genug gemessen" - dann gilt die Uhr, und das ist ein ehrliches Ergebnis.
  function ghostTileWegSoll(g) {
    const tiles = currentTrackTiles;
    const i = g.tileIndex;
    const typ = (tiles && i !== null && i !== undefined && tiles[i]) ? tiles[i].type : null;
    if (typ === null) return null;
    if (!g.tileWegTyp || !g.tileWegTypN) return null;
    if (!(g.tileWegTypN[typ] >= GHOST_DAUER_MIN_N)) return null;
    return g.tileWegTyp[typ] > 0 ? g.tileWegTyp[typ] : null;
  }

  function ghostTilePhaseWeg(car) {
    const g = car.ghost;
    if (!g || g.kachelWeg === undefined) return null;
    const soll = ghostTileWegSoll(g);
    if (soll === null) return null;
    return Math.max(0, Math.min(1, g.kachelWeg / soll));
  }

  function ghostTilePhase(car) {
    const w = ghostTilePhaseWeg(car);
    return w === null ? ghostTilePhaseZeit(car) : w;
  }

  // ---- WARUM DIE PHASE HART BEI 1 ENDET, und zwar mit Absicht ------------------------
  //
  // Hier stand kurzzeitig eine Glaettung: die letzten zehn Prozent gestaucht, sodass der Wert
  // die 1 nur asymptotisch erreicht. Der Gedanke war, dass der Punkt auf der Karte am
  // Kachelende nicht stehenbleibt, wenn die Dauerschaetzung zu kurz war.
  //
  // DAS WAR EIN FEHLKAUF, und gefunden hat es die Pruefung "Ideallinie stetig". Die Phase ist
  // naemlich nicht nur eine Anzeigegroesse - sie ist der INDEX IN DIE IDEALLINIE. Erreicht
  // sie das Kachelende nicht, fehlt der Linie das letzte Stueck JEDER Kachel, und beim
  // Wechsel springt der Versatz. Gemessen auf SG2H2G2J2: 2,48 mal der Eigenschritt der
  // Linie.
  //
  // Dagegen stand ein kleiner Gewinn. Seit v0.5.18 wird die Kacheldauer je KACHELTYP
  // gemessen, und damit steht die Phase nur noch 3 bis 10 Prozent einer Kachel am Deckel -
  // bei 800 ms also 24 bis 80 ms. Eine raeumliche Luecke an jeder Kachelgrenze fuer 24 bis
  // 80 ms Punktbewegung ist kein Handel, den man machen sollte.
  //
  // Das gemeldete Huepfen kam ohnehin von anderswo: die Kartenpunkte rechneten mit der
  // Formel von vor v0.5.18 und lagen auf einer Haarnadel um 43 Prozent daneben. Das behebt
  // ghostOrt() weiter unten, und zwar an der Ursache.

  // ---- Der ORT eines Ghosts auf der Schiene ------------------------------------------
  //
  // EINE DEFINITION, und das ist der ganze Punkt. Dieselbe Groesse - "wo auf der Runde" -
  // wurde an vier Stellen einzeln gerechnet, und sie waren sich nicht einig:
  //
  //   trackCarMarks()    Kartenpunkte    eigene Formel, eigene Uhr (g.tileStart)
  //   dirtyAir()         Windschatten    ghostTilePhase(), Uhr car.tileAt
  //   ghostAssignBias()  Spurvergabe     ganzzahlig, |Delta tilesTotal| <= 1
  //   ghostLeader()      Fuehrender      Runden, dann tileIndex
  //
  // Die Kartenpunkte rechneten dabei noch mit der Formel von vor v0.5.18 - global
  // gemitteltes tileMs mal geometrischem Laengenverhaeltnis, statt der je Kacheltyp
  // GEMESSENEN Dauer. Fuer eine Haarnadel ist die geometrische Vorhersage gemessen 1,43 mal
  // zu kurz: die Karte hielt ihre Phase also nach 70 Prozent der Haarnadel fuer voll, und
  // der Punkt stand den Rest still. Dazu zwei Uhren, die bis zu einen Takt (45 ms)
  // auseinanderliegen - car.tileAt wird gesetzt, sobald das Paket ankommt, g.tileStart erst
  // im naechsten ghostTick.
  //
  // ALS FUNKTION UND NICHT ALS FELD. Ein Feld, das ghostTick einmal je Takt schreibt, waere
  // beim Lesen bis zu 45 ms alt - dieselbe Groessenordnung wie der Fehler, der hier behoben
  // wird - und es waere ein zweiter Ort fuer dieselbe Zahl. Die Rechnung kostet eine
  // Subtraktion, eine Division und einen Tabellenzugriff; teuer war an dieser Ecke nie die
  // Arithmetik, sondern renderTrackPreview() mit 94 ms.
  //
  // WAS ES BLEIBT: eine ERSCHLIESSUNG. Das Auto meldet nur, DASS der Kachelzaehler
  // gewechselt hat (Byte 11) - es ortet sich nicht. Zwischen zwei Wechseln ist die Phase
  // eine Zeitschaetzung, und ihre Guete ist die von ghostTileDauer(). Das aendert sich mit
  // dieser Funktion nicht; es hoert nur auf, an vier Stellen verschieden geschaetzt zu
  // werden.

  // 0 bis n: Kachel und Phase in einer Zahl. null, solange keine Kachel gemeldet wurde -
  // und ausdruecklich nicht 0, denn 0 ist die Start-Ziel-Kachel und waere eine Behauptung.
  //
  // DIE PHASE WIRD HIER KNAPP UNTER 1 GEHALTEN, und das ist kein Widerspruch zum Deckel in
  // ghostTilePhase(): die beiden haben verschiedene Aufgaben, und das ist der Grund, warum
  // eine gemeinsame Messung zwei Abschluesse braucht.
  //
  //   ghostTilePhase()  ist ein INDEX in die Ideallinie. Er MUSS das Kachelende erreichen,
  //                     sonst fehlt der Linie das letzte Stueck jeder Kachel.
  //   ghostOrt()        ist eine POSITION. Sie muss auf ihrer Kachel BLEIBEN, damit floor()
  //                     die Kachel zurueckgibt - und damit ein Auto auf der letzten Kachel
  //                     nicht auf den Index n zeigt, den es nicht gibt.
  //
  // Gefunden hat das der eigene Test: ohne diese Zeile gab ghostOrt() am Kachelende glatt
  // i+1 zurueck, und floor() zeigte auf die naechste Kachel.
  const ORT_RAND = 1e-6;
  function ghostOrt(car) {
    const g = car && car.ghost;
    if (!g || g.tileIndex === null || g.tileIndex === undefined) return null;
    // v1.1.45: der neue Zaehlerstand ist schon da (car.tileAt neu gesetzt), der Index zieht aber erst im
    // naechsten Takt nach. Bis dahin lag die Phase bei ~0 auf der ALTEN Kachel - der Punkt sprang eine Kachel
    // zurueck und gleich wieder vor. Jetzt bleibt er so lange am Ende der alten Kachel stehen.
    if (car.tileCount !== null && car.tileCount !== undefined && g.lastCount !== null
        && g.lastCount !== undefined && car.tileCount !== g.lastCount && !g.recoverUntil) {
      return g.tileIndex + 1 - ORT_RAND;
    }
    return g.tileIndex + Math.min(ghostTilePhase(car), 1 - ORT_RAND);
  }

  // Monoton, ueber Runden hinweg, laeuft nie zurueck. Damit ist ein Abstand eine Subtraktion
  // und ein Ueberholmanoever ein Vorzeichenwechsel.
  function ghostOrtGes(car) {
    const o = ghostOrt(car);
    if (o === null) return null;
    const n = currentTrackTiles.length;
    return (car.ghost.laps || 0) * (n || 1) + o;
  }

  // Kacheln je Sekunde. Aus der gemessenen Kacheldauer, also ohne zweites Tempomodell - und
  // damit wird aus einem Abstand in Kacheln einer in SEKUNDEN. Das ist die Einheit, in der
  // "nah" ueberhaupt eine Bedeutung hat: eine ganze Kachel sind auf der Geraden rund 0,4 s
  // und auf der Haarnadel 1,4 s.
  function ghostOrtRate(car) {
    const g = car && car.ghost;
    if (!g) return 0;
    const ms = g.tileMs || 0;
    return ms > 0 ? 1000 / ms : 0;
  }

  // Der Abstand zwischen zwei Autos in Sekunden, vorzeichenbehaftet: positiv heisst, a ist
  // vorn. null, wenn einer der beiden noch keine Kachel gemeldet hat oder kein Tempo bekannt
  // ist - geraten wird hier nicht.
  function ghostAbstandSek(a, b) {
    const oa = ghostOrtGes(a), ob = ghostOrtGes(b);
    if (oa === null || ob === null) return null;
    // BEIDE muessen ein Tempo haben. Die erste Fassung mittelte ueber beide, und damit ergab
    // ein bekanntes Tempo von 800 ms je Kachel zusammen mit einem unbekannten (0) glatte
    // 0,625 Kacheln je Sekunde - also genau das Raten, das dieser Kommentar ausschliesst.
    // Gefunden hat es der eigene Test.
    const ra = ghostOrtRate(a), rb = ghostOrtRate(b);
    if (!(ra > 0) || !(rb > 0)) return null;
    return (oa - ob) / ((ra + rb) / 2);
  }

  // ---- Wie lange dauert DIESE Kachel? ------------------------------------------------
  //
  // JE TYP GEMESSEN, nicht global geschaetzt. Bis v0.5.18 stand hier ein gleitender
  // Mittelwert ueber ALLE Kacheln, multipliziert mit dem geometrischen Laengenverhaeltnis -
  // und das ist zu kurz fuer Kurven, weil der Ghost darin abbremst (curveSlow). Eine
  // 60-Grad-Kurve dauert dadurch rund 1,18 mal so lang wie ihre Laenge vorhersagt, eine
  // Haarnadel 1,43 mal.
  //
  // ghostTilePhase() deckelt auf 1, also kam die Phase zu frueh am Ende an und blieb dort:
  // der Linienversatz fror auf dem Ausgangswert ein und der Rest der Kurve wurde mit
  // KONSTANTER Schraeglage gefahren. Gemessen 12 Prozent einer Kurve, 20 Prozent einer
  // Haarnadel - und zwar der Ausgang, also die Haelfte, an der man "aussen heraus" saehe.
  //
  // Eine gemessene Dauer JE TYP enthaelt Laenge UND Tempo. Kein zweites Tempomodell, keine
  // zweite Zahl - dieselbe Messung, nur getrennt gefuehrt.
  const GHOST_DAUER_MIN_N = 2;   // aus EINER Messung ist ein Mittelwert kein Mittelwert

  function ghostTileDauer(g) {
    const tiles = currentTrackTiles;
    const i = g.tileIndex;
    const typ = (tiles && i !== null && i !== undefined && tiles[i]) ? tiles[i].type : null;
    const eig = (typ !== null && g.tileMsTyp && g.tileMsTyp[typ]);
    if (eig && g.tileMsTypN[typ] >= GHOST_DAUER_MIN_N) return eig;
    // RUECKFALL, solange dieser Typ noch nicht zweimal gemessen ist: der alte Weg. In der
    // ersten Runde gibt es je Typ hoechstens eine Messung.
    return (g.tileMs || 800) * ghostTileLenFactor(i);
  }

  // Wie lang ist diese Kachel WIRKLICH? In Zeichnungseinheiten, entlang der Mittellinie.
  //
  // Vorher wurde mit der Zahl der Abtastpunkte gerechnet, und die vergibt
  // trackCenterline() nach DREHWINKEL, nicht nach Laenge. Eine Haarnadel dreht dreimal so
  // weit wie eine 60-Grad-Kurve, hat aber nur den halben Radius - ihr Bogen ist also nur
  // eineinhalb mal so lang. Gemessen gegen eine Gerade von 43 cm:
  //
  //     60-Grad-Kurve   37 * pi/3      = 38,8 cm   gerechnet wurde 43 cm
  //     Haarnadel       28 + 18,5 * pi = 86,1 cm   gerechnet wurde 129 cm
  //
  // Die Phase sagt, welche Stelle der Ideallinie das Auto gerade liest. Sie war damit auf
  // JEDER Kurve falsch, nicht nur auf der Haarnadel. Gefunden hat es der Selbsttest.
  function tileLength(type) {
    if (type === TILE_TYPE.PIT) return TRACK_STEP * 2;
    if (!tileIsCurve(type)) return TRACK_STEP;
    const bogen = tileRadius(type) * Math.abs(tileTurnDeg(type)) * Math.PI / 180;
    const lead = (type === TILE_TYPE.HAIRPIN || type === TILE_TYPE.HAIRPIN_LEFT)
      ? TRACK_HAIRPIN_LEAD : 0;
    return bogen + lead;
  }

  function ghostTileLenFactor(tileIndex) {
    if (tileIndex === null || tileIndex === undefined) return 1;
    const tiles = currentTrackTiles;
    if (!tiles || !tiles.length) return 1;
    const n = tiles.length;
    const t = tiles[((tileIndex % n) + n) % n];
    if (!t) return 1;
    let summe = 0;
    for (const x of tiles) summe += tileLength(x.type);
    const mittel = summe / n;
    return mittel > 0 ? tileLength(t.type) / mittel : 1;
  }

  // Beim Kachelwechsel die gemessene Dauer gleitend nachziehen. Ausreisser werden verworfen
  // statt eingerechnet: ein verlorenes Paket sieht wie eine doppelt lange Kachel aus, und
  // genau dieser Fehler hat bei der Geschwindigkeitsmessung schon einmal 14 km/h ergeben.
  function ghostNoteTileTime(car, ms, typ) {
    const g = car.ghost;
    if (!g || !(ms >= GHOST_TILE_MS_MIN && ms <= GHOST_TILE_MS_MAX)) return;
    g.tileMs = g.tileMs ? g.tileMs * 0.7 + ms * 0.3 : ms;
    // UND GETRENNT JE TYP. Derselbe Messwert, zweimal abgelegt: der globale Mittelwert
    // bleibt der Rueckfall und wird auch anderswo gebraucht (Vorausblick, Parkregel), der
    // typeigene traegt die Phase.
    if (typ === null || typ === undefined) return;
    g.tileMsTyp = g.tileMsTyp || {};
    g.tileMsTypN = g.tileMsTypN || {};
    g.tileMsTyp[typ] = g.tileMsTyp[typ] ? g.tileMsTyp[typ] * 0.7 + ms * 0.3 : ms;
    g.tileMsTypN[typ] = (g.tileMsTypN[typ] || 0) + 1;
  }

  // VOLLER LINIENVERSATZ = VOLLER LENKAUSSCHLAG, vorher der halbe.
  //
  // Der Faktor 0,5 war eine zweite Sicherheit auf einer, die es schon gibt: der Versatz ist
  // durch learnSteerCap() ohnehin auf den halben Kippwert begrenzt (unvermessen 0,55). Beides
  // uebereinander ergab eine Anforderung von 0,096 bei der alten Vorgabe - gefahren war davon
  // nichts zu merken, und das war der Bericht.
  //
  // Die Regel der Doku - "die Ideallinie darf nie mehr als etwa die Haelfte des Kippwerts
  // anfordern" - bleibt eingehalten, denn genau die IST der Deckel. Bei 100 Prozent wird er
  // jetzt erreicht statt gedrittelt.
  const GHOST_LINE_STEER = 1.0;   // voller Linienversatz = voller Lenkausschlag

  function ghostTurnOf(t) {
    return t === TILE_TYPE.CURVE_RIGHT || t === TILE_TYPE.HAIRPIN
        || t === TILE_TYPE.KLEIN_RIGHT || t === TILE_TYPE.WEIT_RIGHT ? 1
         : t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.HAIRPIN_LEFT
        || t === TILE_TYPE.KLEIN_LEFT || t === TILE_TYPE.WEIT_LEFT ? -1 : 0;
  }

  // Der ZUSAMMENHAENGENDE Kurvenzug, in dem eine Kachel liegt: Anfang, Laenge, Position
  // darin, und wohin die Kurvenzuege davor und danach drehen.
  //
  // Das ist der Kern der Korrektur. Die erste Fassung behandelte jede Kachel als eigene
  // Kurve, also ging der Ghost in einer Doppelkurve zweimal von aussen nach innen nach
  // aussen - in einer Kurve, die er in einem Zug fahren soll. Aufgefallen ist es an der
  // Sprungmessung: bei SRRRLLL sprang der Versatz an der Nahtstelle um 1.9 von einem
  // Abtastpunkt zum naechsten, und ein Sprung im Versatz ist ein Ruck am Lenkservo.
  function ghostRun(tiles, idx) {
    const n = tiles.length;
    const at = (k) => tiles[((k % n) + n) % n].type;
    const dir = ghostTurnOf(at(idx));
    if (dir === 0) return { dir: 0 };
    let back = 0, fwd = 0;
    while (back < n - 1 && ghostTurnOf(at(idx - back - 1)) === dir) back++;
    while (fwd < n - 1 - back && ghostTurnOf(at(idx + fwd + 1)) === dir) fwd++;
    return {
      dir,
      len: back + fwd + 1,
      pos: back,                                   // Position in diesem Kurvenzug
      prevDir: ghostTurnOf(at(idx - back - 1)),
      nextDir: ghostTurnOf(at(idx + fwd + 1)),
      tight: Math.max.apply(null, Array.from({ length: back + fwd + 1 },
                                             (_, k) => tileTightness(at(idx - back + k)))),
    };
  }

  // Wo soll ein Kurvenzug anfangen und aufhoeren, in Einheiten von -1 (links) bis +1?
  //
  // Regel: aussen hinein, aussen heraus - AUSSER die naechste Kurve dreht andersherum. Dann
  // bleibt man auf der eigenen Innenseite, denn die ist die Aussenseite der naechsten.
  // Genau das ist eine S-Kurve: die erste wird geopfert, damit die zweite passt.
  //
  // Die Ausnahme gehoert NUR an den Ausgang. Am Eingang hatte ich sie auch stehen, und das
  // war ein Vorzeichenfehler: die Aussenseite dieser Kurve IST schon die Innenseite der
  // vorigen, wenn die andersherum dreht (bei entgegengesetzter Drehrichtung ist
  // -dir == prevDir). Der Eingang trifft also von selbst, wo der vorige Kurvenzug endet -
  // die Ausnahme hat ihn genau auf die falsche Seite gelegt. Aufgefallen an der
  // Sprungmessung: SRL und SHJ sprangen an der Nahtstelle um 2.000, also ueber die ganze
  // Bahnbreite, und zwar innerhalb eines Abtastschritts.
  function ghostRunEnds(run) {
    const outside = -run.dir, inside = run.dir;
    return {
      entry: outside,
      exit:  (run.nextDir !== 0 && run.nextDir !== run.dir) ? inside : outside,
    };
  }

  // ---- Ruetteln erkennen: "ich habe das Auto hochgehoben und zurueckgestellt" ----
  //
  // Es gibt keinen Beschleunigungssensor im Protokoll. Was es gibt, sind Byte 1 und Byte 3,
  // die sich aendern, wenn das Auto bewegt wird. Die Frage war, ab welcher Aenderung man
  // "wird geschuettelt" von "liegt nur da" unterscheiden kann.
  //
  // Die Antwort aus den Mitschnitten: mit einer FESTEN Schwelle gar nicht. Gemessen, Summe
  // der Betraege von Byte 1 und 3 ueber neun Meldungen (etwa 400 ms):
  //
  //                       Median   90 %   99 %    max
  //     Gas neutral    B1     3     20    106    390
  //                    B3     0     73    150    569
  //     Gas offen      B1    14     35    292    581
  //                    B3    29     66    168    335
  //
  // Die Verteilungen ueberlappen fast vollstaendig, und der Grund ist der Datensatz selbst:
  // "Gas neutral" enthaelt Ausrollen, Hochheben und Herumtragen durcheinander. Kein
  // Mitschnitt ist mit "liegt still" gegen "wird geschuettelt" beschriftet. Eine feste
  // Zahl waere hier also geraten, und geraten heisst: entweder faehrt der Ghost von selbst
  // wieder los, oder er reagiert nie.
  //
  // Deshalb RELATIV statt absolut: waehrend ein Auto steht, lernt es seinen eigenen
  // Ruhewert, und ausgeloest wird bei einem Vielfachen davon. Das braucht keine
  // Beschriftung und passt sich an, was das einzelne Auto im Ruhezustand meldet. Der
  // absolute Boden darunter verhindert, dass ein voellig stilles Auto (Ruhewert 0) auf
  // jedes Rauschen anspringt. Beides ist in den Optionen einstellbar, und der Rohwert
  // steht im Entwicklertab - schuetteln, ablesen, einstellen.
  const SHAKE_WIN = 9;              // Meldungen im Fenster, etwa 400 ms
  const SHAKE_SETTLE_MS = 1200;     // so lange erst zuhoeren, bevor ausgeloest werden kann
  // Hoechstens so viel ueber dem Boden darf die gelernte Schwelle steigen. Begruendung an
  // der Anwendungsstelle: eine Schwelle, die eine Hand nicht erreicht, ist keine Schwelle.
  const SHAKE_DECKEL_X = 3;
  // So lange Stille im Meldestrom, und das Fenster beschreibt eine Lage, die es nicht mehr
  // gibt. Bei einem Sendetakt von 45 ms sind 1500 ms rund dreiunddreissig ausgefallene
  // Meldungen - das ist keine Luecke mehr, das ist ein Abriss.
  const SHAKE_LUECKE_MS = 1500;
  let shakeFloor = 130;             // absoluter Boden
  let shakeFactor = 6;              // Vielfaches des gelernten Ruhewerts

  function sgn8(v) { return v > 127 ? v - 256 : v; }

  function shakeNotify(car, b) {
    if (!car.shake) car.shake = { p1: null, p3: null, win: [], sum: 0, quiet: [], base: null };
    const sh = car.shake;
    // ---- EINE LUECKE IM STROM MACHT DAS FENSTER WERTLOS ---------------------------
    //
    // GEMELDET: "wenn gyro da ein paar sekunden nichts meldet". Bleiben die Meldungen weg
    // und kommen dann wieder, stammt der erste Unterschied aus zwei Lagen, die Sekunden
    // auseinanderliegen - ein Sprung, der nach Schuetteln aussieht, ohne dass jemand
    // geschuettelt hat. Und die neun Werte im Fenster beschreiben eine Lage, die es nicht
    // mehr gibt.
    //
    // Also verworfen und neu zugehoert. Das kostet die Lernphase von 1,2 Sekunden, und die
    // ist gut angelegt: ohne frischen Ruhewert waere die Schwelle eine Zahl aus einer
    // anderen Situation.
    const jetztSh = rennZeitJetzt();
    if (sh.lastAt && jetztSh - sh.lastAt > SHAKE_LUECKE_MS) {
      sh.win = []; sh.sum = 0; sh.p1 = null; sh.p3 = null;
      sh.parkedAt = 0; sh.base = null;
    }
    sh.lastAt = jetztSh;
    const v1 = sgn8(b[1]), v3 = sgn8(b[3]);
    if (sh.p1 !== null) {
      const d = Math.abs(v1 - sh.p1) + Math.abs(v3 - sh.p3);
      sh.win.push(d);
      sh.sum += d;
      if (sh.win.length > SHAKE_WIN) sh.sum -= sh.win.shift();
    }
    sh.p1 = v1; sh.p3 = v3;
    if (sh.win.length < SHAKE_WIN) return;

    // v1.4.52: ein Fahrerauto, das fuer den Autopiloten neben der Bahn steht, hoert genauso zu wie ein
    // geparkter NPC (spielerSchuettelBereit, 50-drive.js).
    const spielerNr = car.parked ? 0 : (typeof spielerSchuettelBereit === 'function' ? spielerSchuettelBereit(car) : 0);
    // v1.4.54 (Latenz): je Meldung jedes fahrenden Autos stand hier "sh.quiet = []" - eine Allokation fuer ein
    // Feld, das niemand liest. Jetzt nur zuruecksetzen, wenn es etwas zurueckzusetzen gibt.
    if (!car.parked && !spielerNr) { if (sh.base !== null || sh.parkedAt) { sh.base = null; sh.parkedAt = 0; } return; }
    if (!sh.parkedAt) sh.parkedAt = rennZeitJetzt();

    // ---- DER RUHEWERT IST DAS MINIMUM, NICHT DER MEDIAN DER ERSTEN 1,2 SEKUNDEN ----
    //
    // GEMELDET: "Nach mehrmaligem Abfliegen blinken Ghosts nur noch."
    //
    // HIER LAG ES. Der Ruhewert wurde als Median der Fenster in der Lernphase gelernt -
    // also aus den ersten 1,2 Sekunden NACH dem Parken. Und genau in diesen 1,2 Sekunden
    // greift man nach dem Auto: es ist eben abgeflogen, man hebt es auf, dreht es um,
    // stellt es zurueck. Gelernt wurde damit nicht der Ruhewert, sondern der Wert des
    // HERUMTRAGENS.
    //
    // Was danach passiert, ist zwangslaeufig: ausgeloest wird bei base * 6, und ein
    // getragenes Auto meldet schon ein Vielfaches eines liegenden. Die Schwelle steht dann
    // ueber allem, was eine Hand erzeugen kann - das Auto ist bis zum naechsten Parken
    // gesperrt. Und "mehrmaliges Abfliegen" ist genau der Fall, in dem man schnell
    // zugreift, also jedes Mal wieder hoch lernt.
    //
    // Gemessen im Prueflauf (schuettelProbe): getragen in der Lernphase ergab Ruhewert 720
    // und Schwelle 4320, waehrend kraeftiges Schuetteln 2160 erreicht - die Schwelle war
    // um den Faktor zwei ausser Reichweite, dauerhaft.
    //
    // DAS MINIMUM KANN DAS NICHT. Ein liegendes Auto meldet irgendwann seinen echten
    // Ruhewert, und das Minimum nimmt ihn an, sobald er einmal vorkommt. Nach oben laeuft
    // es nie - Herumtragen hebt es also nicht mehr an. Es ist ausserdem die ehrlichere
    // Groesse: gesucht war immer "was meldet dieses Auto, wenn es still liegt", und das
    // ist ein Minimum und kein Mittelwert.
    sh.base = sh.base === null ? sh.sum : Math.min(sh.base, sh.sum);
    if (rennZeitJetzt() - sh.parkedAt < SHAKE_SETTLE_MS) return;

    // ---- UND EIN DECKEL, damit "immer" auch immer heisst -------------------------
    //
    // BESTELLT: "sollen sie IMMER weiterfahren koennen". Das Minimum allein gibt das noch
    // nicht her - ein Auto, das an einer brummenden Stelle liegt, lernt einen echten und
    // trotzdem hohen Ruhewert, und base * 6 waere wieder ausser Reichweite.
    //
    // Der Boden (shakeFloor, ab Werk 130) ist die Zahl, bei der ein absichtliches
    // Schuetteln sicher erkannt wird. Alles darueber ist Zugabe fuer eine unruhige
    // Unterlage, und das Dreifache ist reichlich. Eine Schwelle, die eine Hand nicht
    // erreicht, ist keine Schwelle, sondern ein Schloss.
    const thr = Math.min(shakeFloor * SHAKE_DECKEL_X,
                         Math.max(shakeFloor, sh.base * shakeFactor));
    car.shakeValue = sh.sum;
    car.shakeThreshold = thr;
    if (sh.sum >= thr) {
      if (car.parked) unparkCar(car, 'geruettelt');
      else { spielerGeschuettelt(spielerNr, car); sh.parkedAt = 0; sh.base = null; }
    }
  }

  // ---- Anhalten und wieder losfahren ----
  // Vorher versuchte ein Ghost, nach einem Abgang weiterzufahren, sobald wieder ein
  // Streckencode kam. Auf dem Tisch heisst das: er dreht sich neben der Bahn im Kreis, und
  // wer ihn zurueckstellt, muss ihn im Fahren treffen. Jetzt bleibt er stehen, bis man ihn
  // schuettelt - dieselbe Handbewegung, mit der man ihn ohnehin zurueckstellt.
  const KO_STEHT_MS = 5000;   // Knockout: so lange ohne neue Kachel = steckt fest = raus
  function parkCar(car, reason) {
    if (car.parked === reason) return;
    car.parked = reason;
    if (car.shake) { car.shake.parkedAt = 0; car.shake.quiet = []; car.shake.base = null; }
    if (car.ghost) {
      car.ghost.cutOut = true;
      car.ghost.attackUntil = 0;
      // Den Boxenstopp mit abbrechen und den Platz freigeben. Ohne das haelt ein
      // abgeflogenes Auto den Boxenplatz fuer alle anderen besetzt, und niemand pittet mehr.
      car.ghost.pit = null;
      car.ghost.yieldSide = 0; car.ghost.yieldUntil = 0;
      pitPlatzRaeumen(car);
    }
    if (car.rx) writeToCar(car, 0, 0, trackModeBit() | LIGHT_HEAD);
    // v0.9.51: ABGANG ZAEHLEN UND KNOCKOUT HIER, an der einen Stelle, an der ein Ghost
    // wirklich als "neben der Bahn" stehen bleibt. Beides stand im ghostTick hinter
    // `offTrack && !g.cutOut` - aber offTrack ist car.parked, und parkCar setzt cutOut im
    // selben Zug: der Zweig lief NIE. GEMELDET: "Es wird nicht korrekt erkannt, wenn
    // Geister die Bahn verlassen. Wenn ein Auto steht und blinkt, soll es zaehlen als
    // 'Bahn verlassen'." Ein geparkter Ghost ist genau dieses Auto (er blinkt im 260-ms-Takt).
    if (car.ghost && reason === 'Bahn verlassen') {
      if (!car.race) car.race = { laps: [], lapStart: null, pending: null, seen: 0,
                                  lastActed: 0, lastCount: null };
      car.race.offLap = (car.race.offLap || 0) + 1;
      // v1.9.32: der Lokale Zwilling ist kein Gegner: kein Knockout-Aus und kein NPC-Vorfall.
      if (car.role !== 'online') {
        if (car.role === 'ghost' && typeof npcRennZaehler === 'object') npcRennZaehler.abfluege++;
        if (typeof knockoutGeistRaus === 'function') knockoutGeistRaus(car);
        // v1.5 (WIP): Vorfallkarte (98g-telemetrie-seite.js).
        if (typeof vorfallMerkenAuto === 'function') vorfallMerkenAuto('off', car);
      }
    }
    log(garageLabel(car) + ': steht (' + reason + '). Auto anheben, zur\u00fcckstellen und '
        + 'kurz sch\u00fctteln, dann f\u00e4hrt es weiter.', 'err');
    // ---- UND WORAN ES LAG, MIT ZAHLEN ----------------------------------------------
    //
    // GEMELDET: "Ghosts sind mitten im Rennen stehen geblieben, ca. 1x pro Rennen."
    //
    // Die Kette ist bekannt und steht bei GHOST_READ_MIN: unter etwa 35 Prozent der
    // Hoechstgeschwindigkeit liest das Auto das gedruckte Muster nicht mehr, meldet 0x00,
    // der Kachelzaehler steht - und der Abgangsmelder verlangt einen Wechsel innerhalb von
    // GHOST_ZAEHLER_FRISCH_MS = 4000 ms.
    //
    // WARUM HIER EINE MELDUNG UND KEIN FIX: ich habe versucht, das in der Rennsimulation
    // nachzustellen, und es NICHT reproduziert. Der Grund ist eine Luecke im Modell - die
    // Simulation bildet die Leseschwelle nicht nach: sie setzt car.tileCode immer auf den
    // Typ der Kachel, an der das Auto steht, also liest ein simuliertes Auto auch im
    // Schritttempo. Sie kann diesen Fehler deshalb gar nicht zeigen.
    //
    // Eine Vermutung ohne Nachweis in Code zu gieszen waere hier falsch: der naheliegende
    // Fix - einen Boden auf das Zieltempo - habe ich gemessen, und er machte es schlechter
    // (der Anteil der Takte unter der Schwelle stieg, weil ein Ziel GENAU auf der Schwelle
    // ein Isttempo ergibt, das die halbe Zeit darunter liegt).
    //
    // Also die Zahlen, die beim naechsten echten Rennen entscheiden. Sie kosten nichts:
    // sie werden nur beim Parken gelesen und in ghostTick nur mitgeschrieben.
    if (car.ghost) {
      const g = car.ghost;
      const seit = g.tileStart ? Math.round(rennZeitJetzt() - g.tileStart) : null;
      log('  Diagnose ' + garageLabel(car) + ': Zieltempo '
          + (g.lastTarget === undefined ? '?' : g.lastTarget.toFixed(3))
          + ' (Leseschwelle ' + GHOST_READ_MIN + '), erreicht '
          + ((g.engine && g.engine.state)
              ? (Math.abs(g.engine.state.speedKmh || 0)
                 / Math.max(1e-6, g.engine.config.topSpeedKmh)).toFixed(3) : '?')
          + ', letzter Kachelwechsel vor ' + (seit === null ? '?' : seit + ' ms')
          + ' (Grenze ' + GHOST_ZAEHLER_FRISCH_MS + '), gemeldeter Code 0x'
          + (car.tileCode === null || car.tileCode === undefined
              ? '??' : car.tileCode.toString(16).padStart(2, '0'))
          + ', Kachelabstaende ' + JSON.stringify((g.tileRing || []).slice(-4)), 'info');
    }
    showHudToast(garageLabel(car).toUpperCase() + ' STEHT, SCH\u00dcTTELN');
  }

  // Ueber diese Zeit fuehrt das Ziel-Tempo nach dem Entparken von 0 hoch.
  //
  // Warum ueberhaupt: solange geparkt, wird jede Runde speedKmh = 0 erzwungen. Im ersten
  // Takt danach ist v = 0, also err = target, und wegen throttle = err * GHOST_KP_GAS stand
  // die Gasanforderung ab einem Ziel von etwa einem Viertel sofort auf 1,0. Wer ein
  // abgeflogenes Auto zurueckstellt und schuettelt, bekam es mit Vollgas aus der Hand
  // gerissen.
  //
  // Die Rampe liegt auf dem ZIEL und nicht auf dem Gas. Das Gas ist die Antwort des
  // Reglers; eine Rampe darauf waere ein zweiter Regler, der gegen den ersten arbeitet.
  const GHOST_UNPARK_RAMP_MS = 2500;

  // Ab welchem Anteil der Hoechstgeschwindigkeit das Auto die gedruckte Strecke zuverlaessig
  // LIEST. Das ist keine neue Zahl: es ist die Untergrenze des Reglers ghost-speed, und die
  // steht dort mit genau dieser Begruendung. Hier hat sie einen zweiten Leser bekommen - die
  // Anfahrrampe darf nicht darunter bleiben, sonst kann ein zurueckgestelltes Auto nicht
  // merken, dass es wieder auf der Bahn ist.
  const GHOST_LESE_TEMPO = 0.35;
  // ---- MINDESTTEMPO IM RENNEN (v1.1.3) ---------------------------------------------------
  // GEMELDET: "NPCs bleiben oft einfach stehen mitten im Rennen. Vielleicht fahren sie zu langsam
  // und denken, sie sind nicht auf der Bahn? Etwas schneller ist ok, aber in der Haarnadel muessen
  // sie bremsen." Nachgerechnet: Haarnadel 0,33, mit Nachbar 0,31, im Regen 0,28, unter Gelb in der
  // Kurve 0,17-0,22 - alles unter der Leseschwelle 0,35. Das Auto meldet dort 0x00 und wurde nach
  // 0,9-1,8 s als "Bahn verlassen" geparkt. Jetzt gilt nach allen Abzuegen ein Boden knapp darueber;
  // gebremst wird weiter, nur nicht mehr unter die Schwelle. Ausgenommen sind gewollte Halte (Ziel
  // null: Startreaktion, Reihenstaffel), Box, Randhalt, Aufstellung und die Anfahrrampe.
  const GHOST_FAHR_MIN = 0.37;
  // Liest ein fahrendes Auto trotzdem 0x00, bekommt es nach GHOST_LESE_SCHUB_NACH_MS kurz mehr Tempo,
  // bevor der Abgangsmelder entscheidet - ein Auto auf der Bahn liest dann wieder.
  const GHOST_LESE_SCHUB = 0.40, GHOST_LESE_SCHUB_NACH_MS = 250, GHOST_LESE_SCHUB_BIS_MS = 700;
  // Auf dem Dach oder neben der Bahn liefert ein Auto oft gar nichts mehr: weder Code noch
  // Kachelwechsel. Der 0x00-Melder sieht das nie. Hat es schon einmal gelesen und kommt so lange
  // nichts, obwohl es fahren soll, wird es geparkt (v1.1.3: "Autos, die auf dem Dach liegen,
  // fahren sonst ewig weiter").
  const GHOST_STUMM_MS = 3000;
  // ---- HOECHSTTEMPO IN DER HAARNADEL (v1.1.37) --------------------------------------------
  // GEMELDET: "Die NPCs fliegen mir in der Haarnadel alle paar Runden raus. Wir hatten das Thema
  // schon mal, dass dort eine Obergrenze existiert. Obergrenze in Haarnadel, Untergrenze global,
  // und dazwischen je nach Schwierigkeit und Ideallinie." Die alte Grenze war das Kurvenziel
  // (Grundtempo x (1 - 2 x Kurvendrosselung) = 0,55 x 0,6 = 0,33) - danach kamen aber noch die
  // Feld-Staffel (bis x 1,1) und der Boden GHOST_FAHR_MIN (0,37), und der Boden hob JEDE Haarnadel
  // auf 0,37. Jetzt steht die Obergrenze nach allem anderen: in der Haarnadel und auf den zwei
  // Kacheln davor (dieselbe Reichweite wie der Kurvenabzug) gilt hoechstens haarnadelMax, auch
  // ueber dem Boden. Unter 0,35 liest ein Auto den AUSDRUCK nicht mehr sicher (GHOST_READ_MIN); auf
  // der Bahn geht weniger, darum ein Regler. Nur NPCs: Box, Randhalt und Aufstellung haben eigene,
  // niedrigere Tempi, das Safety Car seins.
  function ghostHaarnadelDeckel(car, target, tight) {
    const g = car && car.ghost;
    if (!g || (car.role !== 'ghost' && car.role !== 'online') || !(tight >= 2) || g.randHalt || g.pit) return target;
    const max = Number.isFinite(ghostCfg.haarnadelMax) ? ghostCfg.haarnadelMax : 0.35;
    return Math.min(target, max);
  }
  function ghostFahrBoden(car, target, now) {
    const g = car.ghost;
    if (!g || car.role !== 'ghost' || !(target > 0.05) || ghostCfg.fahrBoden === false) return target;
    if (g.randHalt || g.pit || g.unparkAt || raceFormationLap) return target;
    if (g.aufstellZiel !== undefined && g.aufstellZiel !== null) return target;
    // Nie ueber das eingestellte Grundtempo: wer die NPCs bewusst langsam stellt, bekommt das.
    // Preis des Bodens: in langsamen Abschnitten kann der Abstandhalter nicht mehr unter
    // 0,37 bremsen (gemessen in der Kennzahlensonde) - darunter parkten sie sich aber selbst.
    let t = Math.max(target, Math.min(GHOST_FAHR_MIN, ghostCfg.speed || GHOST_FAHR_MIN));
    // v1.1.23: der Lese-Schub nur kurz (bis GHOST_LESE_SCHUB_BIS_MS). Liest das Auto laenger 0x00, ist es
    // eher neben der Bahn - dort schob der Boden es mit 40 % weiter vom Weg ab.
    const offMs = g.offSince ? now - g.offSince : 0;
    if (offMs > GHOST_LESE_SCHUB_NACH_MS && offMs < GHOST_LESE_SCHUB_BIS_MS) t = Math.max(t, GHOST_LESE_SCHUB);
    return t;
  }

  // Der Tempo-Regler der Ghosts. Vorher standen die Verstaerkungen 4 und 3 hart im Code und
  // waren nirgends benannt - man konnte sie nicht diskutieren, ohne die Zeile zu suchen.
  //
  // GHOST_DEADBAND ist der Teil, der das Pendeln beendet: ein P-Regler ohne Totband
  // ueberschwingt immer, und bei diesen Verstaerkungen sichtbar. 1,5 Prozent vom
  // Tempobereich sind bei 4 km/h Modellhoechstgeschwindigkeit rund 4 km/h auf dem Tacho.
  const GHOST_DEADBAND = 0.015;
  const GHOST_KP_GAS = 2.2;      // war 4: eine Abweichung von einem Viertel gab Vollgas
  const GHOST_KP_BREMSE = 3.0;   // hoeher als Gas: gebremst wird entschlossen
  const GHOST_SLEW_GAS = 1.6;    // Anteil je Sekunde; voll durchtreten dauert 0,6 s
  const GHOST_SLEW_BREMSE = 4.0; // Bremse darf schneller kommen, 0,25 s auf voll

  // ---- Warum hier KEINE Vorsteuerung steht -----------------------------------------
  //
  // Ein Anlauf hat es versucht: den Gasbefehl ausrechnen, der ein Tempo im
  // Beharrungszustand haelt, aus thrustAt() gegen resistAt() per Bisektion. Das ist falsch,
  // und der Grund ist wichtiger als der Fehler - thrustAt() rechnet mit der INNEREN
  // Gaskennung des Fahrzeugmodells, waehrend e.update() eine andere Groesse bekommt.
  // Dazwischen liegen minMoveThrottle, die Gangbaender und die Abbildung auf das Gasbyte.
  // Gemessen lieferte die Bisektion 2,3 Prozent, wo der Arbeitspunkt bei 23 liegt.
  //
  // Stattdessen ein I-Anteil, siehe ghostSpeedControl. Er muss die Abbildung nicht kennen,
  // weil er sie erlaeuft, und er bleibt richtig, wenn jemand am Antriebsstrang dreht.
  //
  // GHOST_KI_GAS: 1,2 je Sekunde. Bei einer Abweichung von 0,11 - der gemessenen
  // Beharrungsabweichung - baut sich damit in etwa 0,8 s der fehlende Gasanteil auf. Deutlich
  // langsamer als der P-Anteil, wie es sich fuer einen I-Anteil gehoert.
  const GHOST_KI_GAS = 1.2;
  // Wie schnell der I-Anteil beim Bremsen wieder abgebaut wird. Ohne das drueckt er beim
  // Kurvenausgang sofort wieder Vollgas: er ist auf der Geraden davor volllaufen.
  const GHOST_KI_ABBAU = 3.0;

  // Der Tempo-Regler, AUSGELAGERT damit er pruefbar ist.
  //
  // Vorher stand er als sechs Zeilen mitten in ghostTick, und dort ist er nur mit einem
  // vollstaendigen Ghost samt Bluetooth-Verbindung erreichbar - also gar nicht. Eine
  // Behauptung wie "nach dem Entparken gibt er nicht sofort Vollgas" war damit nicht
  // nachweisbar, sondern nur lesbar. Jetzt ist sie messbar.
  //
  // Er ist absichtlich ZUSTANDSBEHAFTET (g.lastThrottle/lastBrake) und nicht rein: die
  // Ratenbegrenzung braucht den letzten Ausgang. Der Zustand liegt am Ghost, nicht in der
  // Funktion, damit mehrere Autos sich nicht gegenseitig stoeren.
  //
  // TOTBAND: vorher waren die Verstaerkungen 4 und 3, und damit ergab eine Abweichung von
  // einem Viertel schon Vollgas beziehungsweise ein Drittel Vollbremsung - der Ghost
  // pendelte zwischen beidem statt zu fahren. Ohne Totband findet ein P-Regler keine Ruhe.
  //
  // ASYMMETRISCH, und das ist eine Aussage ueber Autos: Gas nimmt man weich, gebremst wird
  // entschlossen. Deshalb die hoehere Bremsverstaerkung und die lockerere Ratenbegrenzung
  // fuer die Bremse.
  // v1.1.23: Der NPC-Fahrmodus "Realistisch" (v1.1.3: Sim+-Laengswerte, Gas wie am Trigger) ist wieder
  // entfernt. GEMELDET: "Dabei hast du das Anfahrverhalten so gemacht, dass sie so langsam beschleunigen,
  // dass sie nicht wissen, wo sie auf der Fahrbahn sind und voellig chaotisch von der Bahn fahren."
  function ghostSpeedControl(g, target, v, dtG) {
    const err = target - v;
    // DER I-ANTEIL IST DER ARBEITSPUNKT, der P-Anteil korrigiert darum herum.
    //
    // Ohne ihn musste die Abweichung das ganze Gas erzeugen - und eine Abweichung, die Gas
    // erzeugt, verschwindet nicht. Das ist die Beharrungsabweichung eines reinen P-Reglers,
    // und sie war hier gross: Ziel 35 Prozent, erreicht 24, gemessen auf reiner Gerade ohne
    // jede Lenkung. Jeder Abschlag auf das Zieltempo - Kurve, Windschatten, Gummiband, gelbe
    // Flagge - wurde dadurch in einen Bereich gequetscht, in dem er im Rauschen verschwand.
    //
    // ER STEHT IM TOTBAND AUCH, und das ist der Punkt des Totbands: es soll das Pendeln um
    // den Zielwert beenden, nicht das Gas abstellen. Vorher fiel das Auto im Totband auf
    // null Gas, verlor Tempo, bis die Abweichung das Totband verliess, gab Gas, kam ins
    // Totband, fiel auf null - ein Saegezahn genau um den Zielwert.
    // Die Entschlossenheit wirkt auf BEIDE Verstaerkungen und BEIDE Ratengrenzen. Nur die
    // Rate zu skalieren wuerde einen Regler ergeben, der schnell greift und trotzdem traege
    // zielt; nur die Verstaerkung einen, der will und nicht darf.
    const dyn = Math.max(0.1, ghostCfg.gasDynamik || 1);
    const iAlt = g.iTerm || 0;
    let iNeu = Math.max(0, Math.min(1, iAlt + err * GHOST_KI_GAS * dtG));
    const roh = Math.abs(err) < GHOST_DEADBAND
      ? { t: Math.max(0, Math.min(1, iNeu)), b: 0 }
      : { t: Math.max(0, Math.min(1, iNeu + err * GHOST_KP_GAS * dyn)),
          b: Math.max(0, Math.min(1, -err * GHOST_KP_BREMSE * dyn)) };
    // ANTI-WINDUP, zwei Faelle, und beide sind hier notwendig:
    //
    // 1. Wird gebremst, wird der I-Anteil ABGEBAUT und nicht nur nicht weiter geladen. Er
    //    ist auf der Geraden davor volllaufen, und ohne Abbau drueckt er am Kurvenausgang
    //    sofort wieder Vollgas - genau der Ruck, den ein Ghost nicht haben soll.
    // 2. Steht der Ausgang am Anschlag, wird nicht weiter integriert. Sonst laedt sich der
    //    I-Anteil waehrend einer langen Vollgasphase auf einen Wert, den er danach erst
    //    wieder abbauen muss, und das Auto ueberschiesst sein neues, kleineres Ziel.
    if (roh.b > 0.02) iNeu = Math.max(0, iAlt * (1 - Math.min(1, GHOST_KI_ABBAU * dtG)));
    else if (roh.t >= 1 && err > 0) iNeu = iAlt;
    g.iTerm = iNeu;
    const zieh = (ist, soll, rate) => {
      const max = rate * dtG;
      return soll > ist ? Math.min(soll, ist + max) : Math.max(soll, ist - max);
    };
    const throttle = zieh(g.lastThrottle || 0, roh.t, GHOST_SLEW_GAS * dyn);
    const brake = zieh(g.lastBrake || 0, roh.b, GHOST_SLEW_BREMSE * dyn);
    g.lastThrottle = throttle;
    g.lastBrake = brake;
    return { throttle, brake };
  }

  // ---- Zieleinlauf: ausrollen, anhalten, dreimal blinken -----------------------------
  //
  // Vorher endete ein Rennen fuer die Ghosts mit stopGhost(): Zeitgeber weg, Nullen
  // geschrieben, Auto stand mit dunklem Licht da. Jetzt rollt es aus und meldet sich.
  //
  // ---- ABWECHSELND LINKS UND RECHTS AN DEN RAND -------------------------------------
  //
  // GEMELDET: "Nach dem Rennen rammen die Ghosts alle ineinander hinein. Mache es so, dass
  // sie abwechselnd links und rechts am Rand stehen bleiben."
  //
  // HIER STAND, DASS DAS NICHT GEHT, und der Einwand war halb richtig. Ein frueherer Anlauf
  // liess alle Autos nach rechts einschlagen; das sah nicht nach Herausfahren aus, sondern
  // danach, dass am Ende jedes Rennens alle gleichzeitig eine Rechtskurve fahren, und der
  // Kommentar schloss daraus: ohne Rueckmeldung zur Querlage ist "an den Rand" eine offene
  // Steuerung.
  //
  // DAS BLEIBT WAHR und ist auch jetzt nicht behoben - das Auto meldet seine Querlage nicht,
  // niemand weiss, wo der Rand ist. Aber der bestellte Zweck braucht das gar nicht: gegen
  // Auffahren hilft nicht, den Rand zu TREFFEN, sondern auf VERSCHIEDENEN Seiten zu stehen.
  // Zwei Autos, die entgegengesetzt einschlagen, gehen auseinander, egal wie weit sie
  // kommen. Und "alle fahren dieselbe Kurve" - der eigentliche Einwand von damals - ist
  // gerade das, was ein Wechsel verhindert.
  //
  // Die Seite kommt aus der Reihenfolge des Zieleinlaufs, nicht aus der Startnummer: wer
  // hinter wem einlaeuft, ist die Frage, um die es geht. Der Zaehler beginnt bei jedem
  // Rennen von vorn, sonst haengt die Seite an der Zahl der Rennen davor.
  //
  // ---- UND EIN ZEITVERSATZ, MIT DEM FUEHRENDEN AM LAENGSTEN ------------------------
  //
  // Der Wechsel allein deckt zwei Autos ab; bei vier stehen zwei auf jeder Seite, und die
  // zwei auf derselben Seite koennen sich noch treffen. Also zusaetzlich ein Versatz in der
  // Rollzeit - und seine RICHTUNG ist der Punkt.
  //
  // Vorgeschlagen: "Auto 1 faehrt 2s, Auto 2 faehrt 1.5s, usw." Genau so, und mein erster
  // Anlauf hatte es UMGEKEHRT: dort rollte der Fuehrende 700 ms und der Verfolger 960, also
  // rollte der Hintere laenger. Die Rechnung dazu - beim Zielstrich liegt Auto 1 mit dem
  // Abstand g vorn, und wenn beide ausrollen, ist der Abstand danach
  //
  //     g + (Weg von Auto 1) - (Weg von Auto 2)
  //
  // Rollt der Hintere laenger, wird der zweite Term groesser und der Abstand SCHRUMPFT.
  // Meine Staffelung hat das Auffahren also verschlimmert statt es zu verhindern. Richtig
  // ist: wer vorn ist, rollt am laengsten, dann wachsen die Abstaende.
  //
  // finishGhost() wird je Auto beim Ueberfahren der Ziellinie gerufen (70-race.js:263), die
  // Aufrufreihenfolge IST also die Zielreihenfolge - Platz 0 ist der Fuehrende.
  // ---- GESTAFFELT IN KACHELN UND NICHT IN ZEIT ------------------------------------
  //
  // GEMELDET: "Ghosts nach Rennen: erster faehrt 2 Schienen, zweiter 1, dritter 0 jeweils
  // mit max Rand links. Aktuell rammen sie ineinander rein."
  //
  // Bis v0.5.50 war die Staffel eine ZEIT: der Fuehrende rollte 2000 ms, jeder Platz
  // dahinter 500 ms weniger. Der Fehler daran ist, dass Zeit kein Abstand ist - wie weit
  // ein Auto in 500 ms rollt, haengt davon ab, wie schnell es ueber die Linie kam, und
  // gerade am Rennende sind die Tempi verschieden (einer hat gerade angegriffen, einer
  // haelt Abstand, einer kommt aus der Box). Zwei Autos konnten dieselbe Stelle treffen.
  //
  // Jetzt zaehlt jedes Auto KACHELWECHSEL. Eine Kachel ist 43 cm und ein Auto 9,5 cm lang -
  // ein Kachelabstand ist also mehr als vier Fahrzeuglaengen, und zwar unabhaengig vom
  // Tempo. Die Staffel ist damit eine Aussage ueber den Platz und nicht ueber die Uhr.
  //
  // FINISH_ROLL_MS_MAX bleibt als RUECKFALL: ein Auto, das nicht mehr liest, zaehlt keine
  // Kacheln mehr und wuerde ohne diese Grenze endlos rollen. Der Fall ist keine Theorie -
  // unter der Leseschwelle meldet das Auto 0x00, und dann steht der Zaehler.
  const FINISH_ROLL_MS_MAX = 4000;
  // ---- UND EINE MINDESTROLLZEIT, damit das Auto den Rand ERREICHT -----------------
  //
  // GEMELDET: "die Autos parken mitten auf der Bahn, nicht am Rand."
  //
  // Das ist eine Folge der Kachelstaffel aus v0.5.51, und sie ist nachrechenbar. Der
  // LETZTE im Feld rollt null Kacheln, bremst also im ersten Takt - und die Bremsphase
  // dauert FINISH_BRAKE_MS = 450 ms. In 450 ms schafft kein Auto die Bahnbreite: der
  // Lenkbefehl steht sofort auf voll links, aber das Servo und die Schiene brauchen ihre
  // Zeit, und gemessen ist eine volle Breite rund 500 ms (querTempo 2,0 als Bezug). Es
  // bleibt also stehen, wo es war - in der Mitte.
  //
  // Vorher gab es das Problem nicht, weil die Rollzeit 2000 ms betrug. Der Fehler ist
  // damit nicht die Staffel, sondern dass ich mit der Zeit auch die ZEIT entfernt habe,
  // die das Ausschwenken braucht.
  //
  // 700 ms: die 500 ms fuer die Breite plus Reserve. Sie gelten fuer JEDEN, auch fuer den
  // mit null Kacheln - der Weg zur Seite haengt nicht daran, wie weit man laengs rollt.
  const FINISH_ROLL_MS_MIN = 700;
  // Wieviele Kacheln der VORDERSTE rollt, wenn nur er einlaeuft. Bei mehreren zieht sich
  // die Staffel daraus nach unten: (Feldgroesse - 1 - Platz), gedeckelt hier. Bei drei
  // Autos gibt das genau die bestellten 2, 1, 0.
  const FINISH_KACHELN_MAX = 5;
  const FINISH_BRAKE_MS = 450;
  const FINISH_BLINKS = 3;
  const FINISH_BLINK_MS = 260;
  const FINISH_RAND = 1.0;          // voller Versatz zur Seite, mehr kann Byte 7 nicht
  // ---- ABWECHSELND LINKS UND RECHTS (v0.9.59) -------------------------------------
  //
  // Vorher rollten alle an DENSELBEN Rand und standen dort in einer Reihe. Gemeldet: "2
  // gehen gut, alle weiteren fahren auf die anderen auf." Die Kachelstaffel sichert zwar den
  // Abstand LAENGS, aber bei mehr als zwei Autos staut sich eine Seite voll, und die
  // Nachzuegler fahren auf die Vorderen auf.
  //
  // Jetzt wechselt die Seite je Startplatz (g.seite: ungerader Platz links, gerader rechts,
  // dieselbe Konvention wie formationOffset), und die Staffel liegt darunter. Damit stehen
  // zwei gleichseitige Autos nie direkt hintereinander - sie sind immer zwei Plaetze ausein-
  // ander und haben doppelt so viel Abstand. Die andere Bahnhaelfte bleibt fuer das Auto des
  // Fahrers frei, das ja noch faehrt.
  //
  // LINKS ist Byte 7 negativ (positiv ist rechts, geometrisch nachgemessen: +4 gibt einen
  // Bahnradius von 38,8 Einheiten, -4 nur 30,7).

  // ====================================================================================
  // GHOST-BOXENSTOPP (experimentell)
  // ====================================================================================
  //
  // BESTELLT: ein Ghost haelt auf der Start/Ziel-Kachel am RECHTEN Rand der Bahn, bleibt ein
  // paar Sekunden stehen, und die anderen passen ihre Linie an, damit es keinen Crash gibt.
  // Es pittet immer nur einer.
  //
  // ---- DER BEFUND, AN DEM DIESES FEATURE HAENGT ---------------------------------------
  //
  // GHOST_READ_MIN = 0,35 ist die LESESCHWELLE: unter etwa 35 Prozent der
  // Hoechstgeschwindigkeit liest das Auto das gedruckte Muster nicht mehr und meldet 0x00.
  // Der Abgangsmelder weiter unten parkt es daraufhin, und zwar nach
  //
  //     max(900 ms mit 0x00, 4000 ms seit dem letzten Kachelwechsel)
  //
  // also rund vier Sekunden nach dem Stillstand. Ein Ghost, der 3 bis 10 s steht, trifft das
  // garantiert. Das einzige Veto ist g.gnadeBis, und das dauert 3 s und wurde nie verlaengert.
  //
  // DESHALB WIRD DIE GNADE WAEHREND DES GANZEN STOPPS LAUFEND ERNEUERT. Das ist die
  // eigentliche Arbeit an diesem Feature, nicht die Zustandsmaschine.
  //
  // ---- WARUM DER STOPP DURCH DIE PHYSIK LAEUFT UND NICHT DANEBEN ----------------------
  //
  // Der Zieleinlauf (ghostFinishTick) umgeht alles: er steigt am Anfang von ghostTick aus und
  // schreibt die Bytes direkt. Fuer einen Boxenstopp waere das falsch, und der Grund ist die
  // Rennsimulation: 90b-sim.js bewegt seine Autos aus g.engine.state.speedKmh. Ein Zweig ohne
  // e.update() ergaebe dort ein Auto, das mit unveraendertem Tempo weiterfaehrt, waehrend die
  // Bytes einen Halt behaupten.
  //
  // Der Boxenstopp ist deshalb ein UEBERSCHREIBEN VON ZIEL UND QUERLAGE im normalen Pfad:
  // Zieltempo 0, Querlage +1. Damit stimmt er in der Simulation und auf dem Teppich, und die
  // Quertraegheit blendet den Versatz von selbst weich ein - bei querTempo 2,0 in rund 0,5 s.
  const PIT_RAND = 1.0;          // voller Versatz nach RECHTS (Byte 7 positiv = rechts)
  // v1.4.54 GEMELDET (1.4.53): "Einparken zu nah am Rand." Der Tankort "Streckenrand ueber Querlage"
  // (npcTankort 'rand') zog mit voller Querlage bis an die Kante. Jetzt 75 % davon, also rund ein Viertel
  // weniger Querweg - dieselbe Groessenordnung wie die kalibrierte Einparkfolge (SC_EIN_RECHTS, -24 %).
  // Gerade steht das Auto dort von selbst: die Querlage fuehrt die Firmware an der Spur, ohne Radeinschlag.
  // v1.7.76 BESTELLT: "npc pit stops: ueber Querlage soll hier die maximale Querlage sein ohne Traegheit und mit 1 Bahnteil
  // Vorlauf". Beim Tankort 'rand' wieder die volle Querlage (1,0), sofort gesetzt (pitRandSofort: keine Quertraegheit), und
  // das Ziehen an den Rand beginnt ein Teil vor dem Boxenplatz (Phase 'rand' mit p.vorlauf, gehalten wird erst am Platz).
  const PIT_RAND_ORT = 1.0;
  function pitRandQuer(p) { return p && (p.ort === 'rand' || p.ort === 'boxengasse') ? PIT_RAND_ORT : PIT_RAND; }
  // v2.0.43 / v2.0.51 / v2.0.58 / v2.0.59: Carrera Hybrid Boxengasse (0x0e Einfahrt -> 0x0f Bucht):
  // v2.0.59 / v2.1.54: Die Firmware triggert das Einbiegen in die Boxengasse nur unter 100 km/h (< 0,367 auf dem Tacho!).
  // Darum ab 3 Teilen vor der Box Tempo unter 100 km/h drosseln (Anfahrt 0,31 = ~84 km/h, auf 0x0E 0,32 = ~87 km/h,
  // harter Gas-Deckel 0,34 = ~93 km/h gegen PI-Ueberschwinger). Auf 0x0F (Bucht) SOFORT Gas 0 und Lenkung 0 (0 ms):
  // die Firmware haelt dort bereits selbst an; weiteres Gas wuerde sie als Ausfahr-Befehl lesen und das Auto bis kurz vor
  // den Ausgang schieben.
  const PIT_BOX_ANFAHRT_TEMPO = 0.31;
  const PIT_BOX_EIN_TEMPO = 0.32;
  const PIT_BOX_EIN_FLOOR = 0.28;        // v2.1.57: Stetiger Einfahrts-Mindestvorschub (<100 km/h) gegen PI-iTerm-Einbruch/Zwischenstopp
  const PIT_BOX_EIN_MAX_DRIVE = 0.34;
  // PIT_BOX_EIN_HALT_MS (1050 ms) kommt aus 70-race.js (gemeinsame Schwelle fuer Firmware-Halt auf 1. Pit-Teil 0x0E).
  const PIT_BOX_BAY_ROLL = 0;
  const PIT_BOX_BAY_SETTLE_MS = 0;
  const PIT_BOX_EIN_TIMEOUT_MS = 4500;
  const PIT_BOX_VERLASSEN_MS = 180;
  const PIT_BOX_STAND_VERLASSEN_MS = 250;
  const PIT_BOX_FALLBACK_MS = 1400;
  const PIT_BOX_EXIT_NPC_MS = 2800;
  const PIT_BOX_EXIT_NPC_MIN = 0.32;
  // v1.7.124 BESTELLT: "am rand pitstop bei npcs im echten fahren: abrupter bremsen, vorher langsamer, am anfang des
  // geradenteils maximale rechts querlage und moeglichst auf demselben teil halten. Die rechtslage soll dabei nicht von
  // max querlage begrenzt werden". Beim Tankort 'rand':
  //  - Auf dem Vorlauf-Teil langsamer (PIT_RAND_LANGSAM des Formationstempos, nie unter der Leseschwelle), damit das Auto
  //    am Anfang des Boxenteils schon voll rechts steht und dort kurz anhalten kann.
  //  - Am Anfang des Boxenteils sofort bremsen (keine Randphase mehr auf dem Teil), die Bremse in PIT_RAND_BREMS_RAMPE_MS
  //    voll statt in PIT_BREMS_RAMPE_MS. Ohne Vorlauf (erst auf dem Boxenteil geortet) nur PIT_RAND_KURZ_MS am Rand.
  //  - Die Querlage geht vom Vorlauf bis zum Ende der Standzeit direkt aufs Byte (pitRandByte): voll rechts (127), am
  //    Servoweg vorbei (Expo, Tempobeschneidung, Lenk-Kalibrierung) und ohne die NPC-Grenze "maximale Querlage".
  const PIT_RAND_LANGSAM = 0.85;
  const PIT_RAND_BREMS_RAMPE_MS = 100;
  const PIT_RAND_KURZ_MS = 500;
  function pitRandTempo() { return Math.max(GHOST_READ_MIN * 1.05, formationPace() * PIT_RAND_LANGSAM); }
  // v1.7.140 BESTELLT: "Beim Pitten ueber Querlage: kommt als naechstes eine Linkskurve, erst einen Links-Rechts-Impuls wie
  // beim Safety Car." Liegt beim Beginn der Randfahrt auf dem aktuellen oder dem naechsten Teil eine Linkskurve (rechts ist dort
  // aussen), geht das Querlagen-Byte zuerst SC_AUSPARK_LINKS_MS voll links, dann SC_AUSPARK_RECHTS_MS voll rechts (dieselben
  // Zeiten wie beim Losfahren des Safety Cars) und dann wie bisher voll rechts.
  // v1.8.13 BESTELLT: "Links-Rechts-Impuls-Korrektur: soll NACH dem Pitstop kommen, wenn NACH dem Pit-Teil eine Linkskurve
  // kommt, NICHT davor." Kein Impuls mehr vor dem Halt; stattdessen beim Losfahren (Phase 'raus' des Querlagen-Tankorts),
  // wenn das Teil NACH dem Boxenteil eine Linkskurve ist: dann SC_AUSPARK_LINKS_MS links, SC_AUSPARK_RECHTS_MS rechts
  // wie beim Losfahren des Safety Cars.
  function pitLinksKurveVoraus(g, p) {
    const t = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) ? currentTrackTiles : null;
    if (!t || t.length < 2 || !g || !p) return false;
    const nach = (pitKachelFuer(p.platz) + 1) % t.length;
    return ghostTurnOf(t[nach].type) === -1;
  }
  function pitRandImpuls(p, now) {
    if (!p || !p.lrAt) return 0;
    const seit = now - p.lrAt;
    if (seit < 0 || seit >= SC_AUSPARK_LINKS_MS + SC_AUSPARK_RECHTS_MS) return 0;
    return seit < SC_AUSPARK_LINKS_MS ? -1 : 1;
  }
  function pitRandByte(car) {
    if (car && car.role === 'online' && typeof eoRandByte === 'function') {
      const eb = eoRandByte(car);
      if (eb !== null) return eb;
    }
    const p = car && car.ghost && car.ghost.pit;
    const lr = pitRandImpuls(p, rennZeitJetzt());
    // v1.8.13: der Impuls kommt beim Losfahren (Phase 'raus'), danach blendet die Querlage wie bisher aus.
    if (lr && p.ort === 'rand' && p.phase === 'raus') return lr;
    if (!pitRandSofort(car)) return null;
    return pitQuer(car);
  }
  // Querlage ohne Traegheit: Querlagen-Tankort vom Rand-Ziehen bis zum Ende der Standzeit,
  // Carrera Hybrid Boxengasse bei der Einfahrt (sowie Online-Zwilling beim Randhalt).
  function pitRandSofort(car) {
    if (car && car.role === 'online' && typeof eoRandSofort === 'function' && eoRandSofort(car)) return true;
    const p = car && car.ghost && car.ghost.pit;
    if (!p) return false;
    if (p.ort === 'boxengasse') return p.phase === 'box_einfahrt' || p.phase === 'halt' || p.phase === 'stand';
    return p.ort === 'rand' && (p.phase === 'rand' || p.phase === 'halt' || p.phase === 'stand');
  }
  // ---- DIE BREMSPHASE IST EINE ZEIT UND KEINE SCHWELLE -------------------------------
  //
  // ZWEI ANLAEUFE HABEN DAS FALSCH GEMACHT, und die Messung sagt warum. Erst stand hier
  // "steht, wenn das Tempo unter 0,05 interne km/h liegt", dann "unter dem doppelten Totband
  // des Reglers". Beide warten auf etwas, das nicht kommt.
  //
  // GEMESSEN in der Rennsimulation, ein Halt aus dem Formationstempo:
  //
  //     km/h    1,385   1,359   1,313   ...   0,143   0,139   0,134
  //     Bremse  0,36    0,72    1,00          0,109   0,106   0,102
  //
  // Der Bremsbefehl ist PROPORTIONAL zum Fehler - er faellt mit dem Tempo. Damit klingt das
  // Tempo exponentiell ab und erreicht jede Schwelle nur asymptotisch; gemessen blieb es bei
  // 0,0319 des normierten Tempos gegen eine Schwelle von 0,03 haengen. Eine Schwelle, die ein
  // P-Regler nur im Grenzwert erreicht, ist keine Schwelle, sondern eine Wartezeit.
  //
  // Der Zieleinlauf hat dasselbe Problem laengst geloest: FINISH_BRAKE_MS = 450 ist eine
  // ZEIT. Dasselbe hier, nur laenger - gerechnet aus derselben Messung: mit einer
  // Zeitkonstante von 1/(0,72 * 3,0) = 0,46 s braucht der Weg von 35 Prozent auf 3 Prozent
  // rund 1,1 s. 1500 ms lassen Luft und sind beschraenkt, was eine Schwelle nicht ist.
  //
  // Dass das Auto beim Beginn der Standzeit noch minimal kriecht, ist damit gesagt und kein
  // stiller Rest: das Ziel bleibt 0, und gemessen erreicht es in der Standzeit die Null.
  // ---- ABRUPT UND NICHT WEICH, wie bestellt ---------------------------------------
  //
  // GEMELDET: "maximaler Rand rechts fuer 1s und abruptes Stehenbleiben. Dann ruckartiges
  // Anfahren und zurueck auf die Spur."
  //
  // 1500 ms standen hier, und sie waren begruendet: der Tempo-Regler ist ein PI-Glied und
  // braucht rund 1,1 s, um von 35 auf 3 Prozent zu kommen. Weich WAR also richtig, solange
  // das Ziel "sauber zum Stehen kommen" hiess.
  //
  // Bestellt ist jetzt das Gegenteil, und dafuer reicht der Regler nicht - er kann nicht
  // schneller als seine Zeitkonstante. Also wird in dieser Phase am Regler VORBEI gebremst:
  // Gas null und Bremse voll, direkt aufs Byte. Dieselbe Bauform wie der Zieleinlauf, wo
  // FINISH_BRAKE_MS aus demselben Grund 450 ms hat und direkt schreibt.
  //
  // 1000 ms ist die bestellte Sekunde am Rand: sie deckt das Anbremsen UND das Stehen am
  // Rand, bevor die Standzeit zaehlt.
  const PIT_BREMS_MS = 1000;
  // ---- DIE SEKUNDE AM RAND IST EINE EIGENE PHASE ---------------------------------
  //
  // GEMELDET: "Anhalten fuer Pitstop bei Ghosts ist immernoch mitten auf der Strecke und
  // nicht am Rand. Lass das Auto ruhig 1s lang am Rand FAHREN und dann relativ abrupt
  // bremsen."
  //
  // Der Kommentar an PIT_BREMS_MS behauptete, die 1000 ms deckten "das Anbremsen UND das
  // Stehen am Rand". Das taten sie nicht: pitBremse() gab in der Haltephase sofort volle
  // Bremse, also stand das Auto nach Bruchteilen einer Sekunde - und zwar dort, wo es die
  // Boxenkachel erreicht hat. Die Querbewegung an den Rand braucht bei querTempo 4,0 aber
  // 250 ms UND Fahrt: ein stehendes Auto bewegt sich nicht zur Seite, egal was im Lenkbyte
  // steht. Genau das war "mitten auf der Strecke".
  //
  // Also eine eigene Phase, in der GEFAHREN wird - am Rand, mit Boxentempo.
  //
  // BESTELLT (diese Runde): "so weit wie es geht am rechten Streckenrand stehen." Die
  // feste PIT_RAND_MS reicht nur, wenn das Auto die Bahnbreite in dieser Zeit schafft.
  // Die Querbewegung laeuft ueber querMax * tempoAnteil (ghostTick): ein langsames Auto
  // hat ein kleines tempoAnteil, also einen kleinen querMax - es schafft den Rand nicht in
  // 1000 ms, und die Haltephase bremst es dann mitten auf der Strecke. Deshalb ist die
  // Mindestzeit mit einer RAND-BEDINGUNG verknuepft: die Phase endet erst, wenn die
  // Querlage wirklich am Rand steht (fruehestens nach PIT_RAND_MS), und notfalls nach
  // PIT_RAND_MAX_MS, damit ein Auto, das nie an den Rand kommt, nicht ewig faehrt.
  // v1.0.25 GEMELDET (beim Safety Car): "bleibt mitten auf der Strecke stehen ... so wie die
  // Autos beim Pitten. Lass es die letzten 2 s vor dem Stehenbleiben maximal weit rechts
  // fahren." Dieselben 2 s jetzt auch hier, statt einer Sekunde.
  const PIT_RAND_MS = 2000;
  // v1.3.132: PIT_RAND_MS und SC_RAND_MS sind beim Formationstempo 0,35 abgestimmt. Seit 1.3.114 rollt
  // das Feld mit 0,42 (formationPace, bewusst global), und eine Randphase ist eine ZEIT - sie rollte
  // also 20 % weiter (2 s: ~2,5 statt ~3 Teile) und das Auto stand hinter seinem Platz. Die Dauer wird
  // im Verhaeltnis gekuerzt, damit der WEG bleibt; die Querlage schafft die Bahnbreite in 500 ms
  // (PIT_RAUS_MS), 1,67 s reichen also weiter.
  const RAND_BEZUG_TEMPO = 0.35;
  function randWegMs(ms) { return ms * Math.min(1, RAND_BEZUG_TEMPO / formationPace()); }
  const PIT_RAND_MAX_MS = 3500;    // Sicherheitsgrenze, sonst fuehrt ein Hänger ewig
  const PIT_RAND_TARGET = 0.95;    // Querlage, ab der "am Rand" gilt (Test verlangt 0.95)
  // Und die Bremse laeuft hoch statt zu schlagen. Bestellt: "relativ abrupt bremsen [...]
  // nicht direkt auf 0, dann rutscht es vll und steht zu schraeg." 350 ms sind rund ein
  // Drittel der Haltephase - deutlich kuerzer als die 460 ms Zeitkonstante des Reglers
  // (also immer noch "abrupt"), aber lang genug, dass die Hinterachse nicht wegkommt.
  const PIT_BREMS_RAMPE_MS = 350;
  const PIT_GNADE_MS = 1500;     // laufend erneuert, deckt die 900-ms-Bestaetigung doppelt
  // Querlage von +1 zurueck auf die Linie. KUERZER als die 1200 von vorher: bestellt ist
  // "ruckartiges Anfahren", und 500 ms sind an der Ratenbegrenzung (querTempo 2,0 schafft
  // die volle Breite in 500 ms) - also so ruckartig, wie die Querfuehrung es zulaesst.
  const PIT_RAUS_MS = 500;
  // Wie lange die Lichter beim Herausfahren doppelt blinken. Sie laufen laenger als die
  // Querbewegung: der Ruck ist nach 500 ms vorbei, das Auto ist aber noch langsam und
  // gehoert markiert, bis es wieder im Feld ist.
  const PIT_BLINK_MS = 1600;
  // Ein Doppelblitz: zwei kurze Impulse, dann eine Pause. Dieselbe Bauform wie die
  // Lichthupe, aber deutlich schneller getaktet - ein Warnzeichen und keine Ansage.
  const PIT_BLINK_AN_MS = 90;
  const PIT_BLINK_AUS_MS = 90;
  const PIT_BLINK_PAUSE_MS = 420;
  const PIT_AUSWEICH_MS = 400;   // yieldUntil der anderen, laufend erneuert

  // ====================================================================================
  // DIE BOXENGASSE: MEHRERE PLAETZE HINTEREINANDER
  // ====================================================================================
  //
  // BESTELLT: "Mach, dass mehrere Autos Boxenstopp machen koennen. Wenn ein Auto schon
  // einen Stopp macht, soll das naechste ab der Kachel eins spaeter anfangen (und das
  // andere nicht rammen)."
  //
  // Bis v0.5.46 war das EIN Platz und ein modulweiter Inhaber. Jetzt ist es eine Gasse:
  // Platz 0 auf der Start/Ziel-Kachel, Platz 1 auf der naechsten, Platz 2 auf der danach.
  // Genau die Bauform einer echten Boxengasse - eine Reihe von Boxen an derselben Geraden.
  //
  // WIEVIELE, UND WARUM NICHT MEHR: PIT_PLAETZE_MAX = 4 bei bis zu sechs Ghosts. Die Zahl
  // ist nicht die Zahl der Autos, sondern die Laenge der Gasse, und die Gasse liegt auf der
  // Strecke. Vier Kacheln sind 1,72 m; auf dem gemeldeten Layout SR3GLR2GR2G2 mit 33
  // Kacheln ist das ein Achtel der Runde. Bei sechs waere es ein Fuenftel, und dann steht
  // auf einem kleinen Layout ein merklicher Teil der Bahn voll. Wer als Fuenfter faellig
  // wird, wartet - dieselbe Antwort wie vorher, nur ab dem fuenften statt ab dem zweiten.
  //
  // Zusaetzlich gedeckelt auf n-2: eine Gasse, die laenger ist als das Layout, waere ein
  // Ring aus stehenden Autos.
  //
  // ZURUECKGEDREHT (diese Runde): BESTELLT "ghost pit: immer nur 1 ghost auf einmal" -
  // das Gegenteil der obigen Bestellung. pitPlaetzeZahl() (siehe unten) faengt das
  // automatisch mit ab: Math.min(PIT_PLAETZE_MAX, n-2) wird bei 1 immer 1, die
  // Gassen-Infrastruktur (Heilung, Warteschlange) bleibt unveraendert, sie serialisiert
  // jetzt nur auf einen Platz statt vier.
  const PIT_PLAETZE_MAX = 1;
  // Wieviel Querlage ein Auto benutzt, das noch an einem stehenden vorbei muss. Der
  // Gegenrand, also NEGATIV - der Stopp haelt rechts.
  const PIT_VORBEI = -1.0;

  // Die Plaetze. Index = Platznummer, Wert = das Auto oder null.
  let pitPlaetze = [null, null, null, null];

  // ---- DIE PLAETZE HEILEN SICH SELBST ------------------------------------------------
  //
  // Eine Sperre, die nur an einer Stelle freigegeben wird, bleibt irgendwann haengen. Genau
  // das ist beim Bauen von v0.5.45 passiert: ein Prueflauf raeumte seine Attrappen aus der
  // Garage, liess den Inhaber aber stehen - und danach pittete in einer 41-Runden-Simulation
  // kein einziges Auto mehr, weil der Platz einem Auto gehoerte, das es nicht mehr gab.
  // Gesucht habe ich es zuerst beim Ausloeser.
  //
  // Die Antwort ist keine weitere Freigabestelle, sondern eine PRUEFUNG des Anspruchs: wer
  // keinen Stopp mehr laufen hat oder nicht mehr in der Garage steht, haelt keinen Platz.
  // Mit mehreren Plaetzen ist das noch wichtiger als mit einem - es gibt jetzt vier Sperren,
  // die haengen bleiben koennen.
  function pitPlaetzeAufraeumen() {
    for (let i = 0; i < pitPlaetze.length; i++) {
      const c = pitPlaetze[i];
      if (!c) continue;
      if (!c.ghost || !c.ghost.pit || garage.indexOf(c) < 0) pitPlaetze[i] = null;
    }
  }

  // Alle Kachel-Indizes mit physischer Carrera Hybrid Boxengasse (TILE_TYPE.PIT) im aktuellen Layout
  // (inkl. v2.0.55 live per 0x0E/0x0F erkannter Boxengassen-Kachel, falls Layout G2 statt B hat).
  function pitBoxIndizes() {
    const out = [];
    if (!currentTrackTiles) return out;
    for (let i = 0; i < currentTrackTiles.length; i++) {
      if (currentTrackTiles[i] && currentTrackTiles[i].type === TILE_TYPE.PIT) out.push(i);
    }
    if (!out.length && typeof trackBoxLiveIndex === 'function') {
      const liveIdx = trackBoxLiveIndex(currentTrackTiles);
      if (liveIdx >= 0) out.push(liveIdx);
    }
    return out;
  }

  // Wieviele Plaetze das aktuelle Layout hergibt.
  // v2.0.48: Bei physischer Carrera Hybrid Boxengasse nur so viele Plaetze wie eingebaute Boxengassen
  // (sonst schickt Platz 1 den zweiten NPC auf die normale Gerade hinter der Boxengasse).
  function pitPlaetzeZahl() {
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (n < 3) return 0;
    if (npcBoxengasseAktiv()) {
      const boxN = pitBoxIndizes().length;
      return Math.max(1, Math.min(PIT_PLAETZE_MAX, boxN || 1));
    }
    return Math.max(1, Math.min(PIT_PLAETZE_MAX, n - 2));
  }

  // Der niedrigste freie Platz, oder -1. NIEDRIGSTE ZUERST, und das ist die Bestellung:
  // "ab der Kachel eins spaeter" heisst, dass der zweite direkt hinter dem ersten haelt und
  // nicht irgendwo.
  function pitPlatzSuchen(car) {
    pitPlaetzeAufraeumen();
    const zahl = pitPlaetzeZahl(), gasse = npcBoxengasseAktiv(), boxen = gasse ? pitBoxIndizes() : [];
    // v2.1.29 (Vorschlag 1.3 "Zwei Boxen richtig nutzen"): mit mehreren Boxengassen weiter nur ein NPC auf einmal, er nimmt aber die naechste in
    // Fahrtrichtung, die kein Spieler braucht. Auf dem Teil der Box selbst ist die Einfahrt schon vorbei, dann erst nach einer Runde.
    if (boxen.length > 1) {
      const hat = pitPlaetze.indexOf(car);
      if (hat >= 0) return hat;
      if (pitPlaetze.filter((c) => c).length >= PIT_PLAETZE_MAX) return -1;
      const weg = (k) => boxWeg(car, k) || currentTrackTiles.length, frei = boxen.slice(0, pitPlaetze.length).filter((k) => !boxSpielerAn(k));
      return frei.length ? boxen.indexOf(frei.reduce((a, b) => (weg(b) < weg(a) ? b : a))) : -1;
    }
    for (let i = 0; i < zahl; i++) {
      if (pitPlaetze[i] === car) return i;
      if (!pitPlaetze[i] && !(gasse && boxSpielerAn(pitKachelFuer(i)))) return i;   // 28.12.2026: ein Spieler will oder steht in dieser Bucht
    }
    return -1;
  }

  function pitPlatzFrei(car) { return pitPlatzSuchen(car) >= 0; }

  function pitPlatzRaeumen(car) {
    for (let i = 0; i < pitPlaetze.length; i++) {
      if (pitPlaetze[i] === car) pitPlaetze[i] = null;
    }
  }

  function pitPlatzBelegen(car, platz) { pitPlaetze[platz] = car; }

  // Nur fuer den Prueflauf: alle Plaetze raeumen. Ein Lauf, der einen liegen laesst,
  // blockiert jeden spaeteren Stopp - siehe oben.
  function pitInhaberSetzen(car) {
    pitPlaetze = [null, null, null, null];
    if (car) pitPlaetze[0] = car;
  }
  function pitPlaetzeLesen() {
    return pitPlaetze.map((c) => (c ? (c.alias || 'x') : null));
  }

  // Die Boxenkachel von Platz 0: die Start/Ziel-Kachel des Layouts. NICHT 0 annehmen -
  // ortStartIndex() sucht sie, und auf einem gescannten Layout kann sie irgendwo liegen.
  // v1.2.4 BESTELLT: "NPC-Boxenstopp so wie Safety Car, aber an anderer Stelle, wenn beides an ist." Ohne Safety Car
  // bleibt die Box an Start/Ziel. Steht ein Safety Car in der Garage, parkt es dort (scParkKachel) und braucht danach
  // rund zwei Teile Rollweg - dann liegt die NPC-Box auf dem ersten Stueck mit zwei Geraden ab drei Teilen dahinter.
  function pitKachel() {
    if (!currentTrackTiles || currentTrackTiles.length < 3) return -1;
    // v2.0.43 / v2.0.55: Ist die Carrera Hybrid Boxengasse aktiv, pitten NPCs direkt dort — und fallen
    // NIEMALS auf die Start/Ziel-Gerade (ortStartIndex) zurueck, wenn keine PIT-Kachel im Layout markiert ist!
    if (npcBoxengasseAktiv()) {
      const boxen = pitBoxIndizes();
      return boxen.length ? boxen[0] : -1;
    }
    const s = ortStartIndex(currentTrackTiles);
    const sc = typeof garage !== 'undefined' && garage.some((c) => c.role === 'safetycar' && c.device);
    if (!sc) return s;
    return npcBoxNeben(scParkKachel());
  }
  // Die Boxenkachel, vor der DIESES Auto entscheidet: bei mehreren Boxengassen die, die pitPlatzSuchen() ihm gaebe, sonst die von Platz 0.
  function pitKachelVor(car) {
    const p = npcBoxengasseAktiv() && pitBoxIndizes().length > 1 ? pitPlatzSuchen(car) : 0;
    return p > 0 ? pitKachelFuer(p) : pitKachel();
  }
  // Liegt auf den hoechstens drei Teilen bis zu seiner Box noch eine andere (zwei Boxengassen direkt hintereinander)? Dann erst dahinter nach
  // rechts, sonst zoege es in die falsche.
  function pitFremdeBoxDavor(k, ziel) {
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (k === null || k === undefined || ziel < 0 || !n) return false;
    const d = (ziel - k + n) % n;
    return d > 0 && d <= 3 && pitBoxIndizes().some((b) => b !== ziel && (b - k + n) % n < d);
  }
  // v1.3.132: Engstelle und Box gelten als frei (vorher Wand), als zweites Teil auch eine weite 30-Grad-Kurve
  // (Radius 2) - auf ihr rollt die Folge geradeaus kaum zur Seite (einparkFreiTyp).
  function npcBoxNeben(k) {
    const tiles = currentTrackTiles, n = tiles.length;
    const typ = (i) => { const t = tiles[((i % n) + n) % n]; return t ? einparkFreiTyp(t.type) : 0; };
    for (let d = 3; d < n; d++) {
      const i = (k + d) % n;
      if (typ(i) === 1 && typ(i + 1) > 0) return i;
    }
    return (k + 3) % n;
  }

  // Und die Kachel eines beliebigen Platzes. Platz 1 liegt eine Kachel SPAETER, also in
  // Fahrtrichtung hinter der Linie (bei physischer Boxengasse nur echte TILE_TYPE.PIT-Kacheln).
  function pitKachelFuer(platz) {
    if (npcBoxengasseAktiv()) {
      const boxen = pitBoxIndizes();
      if (boxen.length) return boxen[Math.min(platz || 0, boxen.length - 1)];
    }
    const pk = pitKachel();
    if (pk < 0) return -1;
    const n = currentTrackTiles.length;
    return (pk + (platz || 0)) % n;
  }

  // ---- MUSS ICH NOCH AN EINEM STEHENDEN VORBEI? -------------------------------------
  //
  // DAS IST DER TEIL DER BESTELLUNG, DER "das andere nicht rammen" HEISST, und ohne ihn
  // waere die Gasse ein Auffahrunfall: das Auto fuer Platz 2 faehrt auf demselben rechten
  // Rand an, auf dem auf Platz 0 und 1 schon zwei stehen - es wuerde dem ersten ins Heck
  // fahren.
  //
  // Die Loesung ist die einer echten Boxengasse: man faehrt die Gasse NEBEN den Boxen
  // hinunter und zieht erst am eigenen Platz herein. Hier also: links bleiben, bis die
  // eigene Kachel erreicht ist, und beim Herausfahren genauso, solange hinter mir noch
  // einer steht.
  //
  // Nur STEHENDE Autos zaehlen ('halt' und 'stand'). Eines, das selbst noch anfaehrt, ist
  // in Bewegung und in derselben Gasse - vor dem muss man nicht ausweichen, sondern hinter
  // ihm bleiben, und dafuer sorgt der Abstandhalter.
  function pitVorbeiNoetig(car) {
    const p = car.ghost && car.ghost.pit;
    if (!p) return false;
    const meins = p.platz || 0;
    for (let i = 0; i < pitPlaetze.length; i++) {
      const c = pitPlaetze[i];
      if (!c || c === car) continue;
      const o = c.ghost && c.ghost.pit;
      if (!o) continue;
      if (o.phase !== 'halt' && o.phase !== 'stand') continue;
      // Anfahrt: alles VOR meinem Platz muss ich passieren.
      // Ausfahrt: alles NACH meinem Platz.
      if (p.phase === 'raus' ? i > meins : i < meins) return true;
    }
    return false;
  }

  // Die Querlage, die der Boxenstopp verlangt, oder null wenn keiner laeuft. Positiv ist
  // RECHTS (Byte 7), geometrisch bestaetigt: bei konstantem Versatz gibt +4 einen Bahnradius
  // von 38,8 Einheiten gegen 30,7 bei -4 - der groessere Radius ist der aeussere.
  function pitQuer(car) {
    // v1.0.25: der Randhalt (Safety Car, Aufstellung) haelt dieselbe Querlage wie ein Stopp.
    const rh = car.ghost && car.ghost.randHalt;
    if (rh) return rh.quer;
    // v1.2.4: das Safety Car faehrt vor seinem Parkteil mittig (scVorParkMittig).
    if (scVorParkMittig(car)) return 0;
    const p = car.ghost && car.ghost.pit;
    if (!p) return null;
    // ---- DIE GASSE HINUNTER, DANN HEREIN ------------------------------------------
    //
    // Steht vor mir noch einer, halte ich den GEGENRAND - sonst faehre ich ihm ins Heck.
    // Das gilt in der Anfahrt (an ihm vorbei zu meinem Platz) und beim Herausfahren (an
    // einem vorbei, der hinter mir haelt), und pitVorbeiNoetig() unterscheidet die
    // Richtung.
    //
    // AM EIGENEN PLATZ GILT ES NICHT MEHR: dort ist niemand, sonst haette ich den Platz
    // nicht bekommen. Ohne diese Ausnahme wuerde ein Auto die Gasse hinunterfahren und
    // links stehen bleiben.
    const amPlatz = car.ghost.tileIndex === pitKachelFuer(p.platz);
    if (!amPlatz && pitVorbeiNoetig(car)) return PIT_VORBEI;
    if (p.phase === 'raus') {
      // v2.0.51: Aus der Carrera-Hybrid-Bucht gerade/mittig (0) auf die Hauptspur zurueckfuehren,
      // statt mit +0,5 gegen die sich schliessende rechte Boxenwand zu druecken.
      if (p.ort === 'boxengasse') return 0;
      const f = Math.max(0, 1 - (rennZeitJetzt() - p.at) / PIT_RAUS_MS);
      return pitRandQuer(p) * f;
    }
    if ((p.phase === 'stand' || (p.phase === 'box_einfahrt' && (car.tileCode === CODE_BOX_BUCHT || car.tileCode === CODE_PIT))) && p.ort === 'boxengasse') return 0;
    // v2.0.59: Auf Kachel -3 (fruehe Tempo-Drosselung < 100 km/h vor der Boxengasse) normale Ideallinie halten,
    // noch nicht in Kurven rechts an den Rand druecken; volles Rechtslenken beginnt erst mit box_einfahrt.
    if (p.phase === 'anfahrt' && p.ort === 'boxengasse') return null;
    return pitRandQuer(p);
  }

  // Das Zieltempo, das der Boxenstopp verlangt, oder null. formationPace() ist genau der
  // richtige Wert fuer die Anfahrt: er ist der kleinste, bei dem das Auto die Bahn noch
  // liest - darunter parkt es sich selbst, und dafuer gibt es dort schon eine Pruefung.
  function pitZiel(car) {
    const rh = car.ghost && car.ghost.randHalt;
    if (rh) {
      if (rh.phase === 'skript') return null;      // v1.1.30: das Gas kommt aus der Aufnahme
      // Rand-Vorlauf: vor der eigentlichen Anfahrt gilt kein Randhalt-Tempo, nur die Querlage laeuft.
      if (rh.phase === 'rand' && rh.tempoAb && car.ghost.scRest > rh.tempoAb) return null;
      return rh.phase === 'rand' ? rh.tempo
        : (rh.phase === 'rad' || rh.phase === 'gegen') ? (rh.radTempo || rh.tempo * RANDHALT_RAD_TEMPO) : 0;
    }
    const p = car.ghost && car.ghost.pit;
    if (!p) return null;
    // v2.0.59: Carrera Hybrid Boxengasse: Firmware triggert Einbiegen nur unter 100 km/h (< 0,367).
    // Ab 3 Teilen vorher auf ~84 km/h (0,31) herunterbremsen, auf 0x0E stetig mit ~87 km/h (0,32) einbiegen,
    // und auf 0x0F kurz (260 ms) sanft mit ~76 km/h (0,28) ganz in die Bucht ziehen, dann 0.
    if (p.phase === 'anfahrt' && p.ort === 'boxengasse') return PIT_BOX_ANFAHRT_TEMPO;
    if (p.phase === 'box_einfahrt') {
      if (car.tileCode === CODE_BOX_BUCHT || car.tileCode === CODE_PIT) {
        const seitBay = p.boxBayAt ? (rennZeitJetzt() - p.boxBayAt) : 0;
        return seitBay >= PIT_BOX_BAY_SETTLE_MS ? 0 : PIT_BOX_BAY_ROLL;
      }
      if (p.boxGesehen || car.tileCode === CODE_BOX_EIN) return PIT_BOX_EIN_TEMPO;
      return PIT_BOX_ANFAHRT_TEMPO;
    }
    // 'rand' faehrt weiter - das ist der Sinn der Phase: eine Sekunde am Rand ROLLEN,
    // damit die Querbewegung ueberhaupt stattfinden kann.
    if (p.phase === 'rand' && p.ort === 'rand') return pitRandTempo();   // v1.7.124: vorher langsamer
    if (p.phase === 'anfahrt' || p.phase === 'rand') return formationPace();
    if (p.phase === 'halt' || p.phase === 'stand') return 0;
    return null;               // 'raus' laeuft ueber die Anfahrrampe
  }

  // ---- ABRUPT HALTEN: BREMSE VOLL, AM REGLER VORBEI ------------------------------
  //
  // Bestellt ist ein abruptes Stehenbleiben. Der Tempo-Regler kann das nicht - er ist ein
  // PI-Glied mit rund 0,46 s Zeitkonstante, und ein Ziel von null erreicht er asymptotisch.
  // Genau daran ist die erste Fassung dieses Boxenstopps schon einmal haengen geblieben:
  // die Haltephase wartete auf eine Schwelle, die der Regler nie erreichte.
  //
  // Also dieselbe Loesung wie beim Zieleinlauf: in dieser Phase wird die Bremse direkt
  // aufs Byte geschrieben und nicht ueber das Ziel angefordert. Rueckgabe null heisst
  // "kein Griff", ein Wert heisst "so bremsen".
  function pitBremse(car) {
    const rh = car.ghost && car.ghost.randHalt;
    // 'brems' (Safety Car, Bremsimpuls nach dem Links-Impuls): sofort voll; danach haelt 'halt' die volle Bremse.
    if (rh) return rh.phase === 'brems' ? 1
                 : rh.phase === 'halt' ? ((rh.sofort || rh.bremsMs) ? 1 : Math.max(0, Math.min(1, (makroUhr(car.ghost) - rh.at) / PIT_BREMS_RAMPE_MS))) : null;
    const p = car.ghost && car.ghost.pit;
    if (!p) return null;
    // In der Randphase wird NICHT gebremst - dort wird gefahren.
    if (p.phase === 'stand') return 1;
    if (p.phase !== 'halt') return null;
    // ---- DIE RAMPE, und warum nicht sofort voll ----------------------------------
    //
    // "Relativ abrupt bremsen [...] nicht direkt auf 0, dann rutscht es vll und steht zu
    // schraeg." Ein Schlag auf volle Bremse blockiert, und ein blockiertes Auto dreht sich
    // um seine Hochachse, statt gerade stehen zu bleiben. Ueber PIT_BREMS_RAMPE_MS
    // hochgefahren bleibt es "abrupt" (ein Drittel der Haltephase) und trotzdem gerade.
    const seit = rennZeitJetzt() - (p.at || 0);
    return Math.max(0, Math.min(1, seit / (p.ort === 'rand' ? PIT_RAND_BREMS_RAMPE_MS : PIT_BREMS_RAMPE_MS)));
  }

  // ---- UND DER DOPPELBLITZ BEIM HERAUSFAHREN -------------------------------------
  //
  // GESETZT WIRD ER IN ghostTick, gelesen ueberall - dieselbe Bauform und derselbe Grund
  // wie bei der Lichthupe (ghostHupeSetzen): in der Rennsimulation ist Date.now gefaelscht,
  // und eine Funktion, die die Uhr selbst fragt, gibt je nach Aufrufer eine andere Antwort.
  // Das Muster allein, ohne Enddatum: zwei kurze Impulse, dann eine Pause, endlos.
  // HERAUSGEZOGEN, weil es zwei Aufrufer mit verschiedener Dauer hat - das Herausfahren
  // blinkt begrenzt, die Randfahrt und der Stopp blinken, solange sie dauern. Und einen
  // dritten: das Auto des Fahrers (resolveLights in 70-race.js). Drei Kopien desselben
  // Rhythmus waeren drei Rhythmen, sobald jemand einen davon anfasst.
  function pitBlinkMuster(seit) {
    if (!(seit >= 0)) return false;
    const periode = 2 * (PIT_BLINK_AN_MS + PIT_BLINK_AUS_MS) + PIT_BLINK_PAUSE_MS;
    const t = seit % periode;
    if (t < PIT_BLINK_AN_MS) return true;
    const zwei = PIT_BLINK_AN_MS + PIT_BLINK_AUS_MS;
    return t >= zwei && t < zwei + PIT_BLINK_AN_MS;
  }

  function pitBlinkDunkel(seit) {
    if (!(seit >= 0) || seit >= PIT_BLINK_MS) return false;
    return pitBlinkMuster(seit);
  }

  function pitBlinkSetzen(g, now) {
    const p = g && g.pit;
    if (!p) { g.pitBlink = false; return; }
    // BESTELLT: "Lichter waehrend der 1s und dem Stopp blinken lassen." Also durchgehend,
    // solange die Randfahrt, das Anbremsen oder das Stehen dauert - nicht als begrenzte
    // Folge. Beim Herausfahren bleibt es die begrenzte Folge (PIT_BLINK_MS), weil dort die
    // Dauer nicht von einer Phase vorgegeben wird, sondern das Auto einfach wieder ins
    // Feld faehrt.
    const seit = now - (p.at || 0);
    // v2.0.51: Waehrend box_einfahrt Scheinwerfer ruhig an lassen (gleiches Byte 14 wie Spieler-Mitlenken);
    // Blinken laeuft im Halt, Stand und beim Herausfahren.
    const dauernd = p.phase === 'rand' || p.phase === 'halt' || p.phase === 'stand';
    g.pitBlink = dauernd ? pitBlinkMuster(seit)
                         : !!(p.phase === 'raus' && pitBlinkDunkel(seit));
  }

  // Auf welchem Platz steht dieses Auto gerade still? -1, wenn es nicht steht. Fuer die
  // Messung und fuer die Anzeige - der Fahrbetrieb liest p.platz direkt.
  function pitPlatzVon(car) {
    const p = car.ghost && car.ghost.pit;
    if (!p) return -1;
    return p.platz === undefined ? 0 : p.platz;
  }

  // Steht auf einer Boxenkachel ein Auto? Dann darf dort niemand anders nach rechts.
  //
  // MIT DER GASSE SIND ES MEHRERE KACHELN, und das ist der Punkt: die Sperre deckte vorher
  // die Start/Ziel-Kachel und die davor. Jetzt deckt sie die Kachel jedes BESETZTEN Platzes
  // und die davor - eine Sperre, die nur den ersten Platz kennt, waere fuer die Autos auf
  // Platz 1 bis 3 keine.
  function pitSperreRechts(car) {
    pitPlaetzeAufraeumen();
    const pk = pitKachel();
    if (pk < 0) return false;
    const ort = ghostOrt(car);
    if (ort === null) return false;
    const n = currentTrackTiles.length;
    const meine = Math.floor(ort);
    for (let i = 0; i < pitPlaetze.length; i++) {
      const c = pitPlaetze[i];
      if (!c || c === car) continue;
      const kachel = pitKachelFuer(i);
      // Die Boxenkachel und die davor: dort wird schon ausgewichen, nicht erst daneben.
      const d = ((meine - kachel) % n + n) % n;
      if (d === 0 || d === n - 1) return true;
    }
    return false;
  }

  // Den anderen sagen, dass sie nach LINKS sollen. Push und nicht Poll - dieselbe Bauform und
  // dieselbe Begruendung wie beim Ueberholen: der Vorausfahrende weiss nicht, dass hinter ihm
  // einer ansetzt, und ein Ghost, der jeden Takt selbst nachsieht, waere dieselbe Rechnung
  // n-mal.
  // ====================================================================================
  // EIN STEHENDES AUTO IST EIN HINDERNIS, NICHT NUR EIN EINTRAG
  // ====================================================================================
  //
  // car.parked wurde bisher an fuenf Stellen gelesen - Boxenzulassung, Zielstaffelung,
  // Blinktakt, Abgangszaehler, Anfahrrampe - und an keiner davon von den ANDEREN Autos.
  // Ausgewichen wurde nur in der Boxengasse (pitAusweichenSetzen). Ein Auto, das mitten auf
  // der Strecke liegen bleibt, wurde deshalb gerammt, und zwar wieder und wieder: der
  // Abgangsmelder parkt es, es bleibt liegen, und das ganze Feld faehrt hindurch.
  //
  // DIESELBE BAUFORM WIE BEI DER BOXENGASSE, und aus denselben zwei Gruenden: Push statt
  // Poll (das stehende Auto weiss, dass es steht - die anderen wissen es nicht), und
  // laufend erneuert statt einmal gesetzt (wer erst spaeter herankommt, soll es auch
  // erfahren). Die SEITE kommt hier aber aus seiner letzten Querlage und ist nicht fest
  // links: in der Boxengasse liegt die Box rechts, auf der Strecke kann es ueberall liegen.
  const HINDERNIS_VORAUS = 2.0;    // Kacheln Vorwarnung
  const HINDERNIS_MS = 400;        // wie beim Boxenstopp, laufend erneuert
  function hindernisSetzen(steher) {
    const n = currentTrackTiles.length;
    const ort = ghostOrt(steher);
    if (ort === null || !n) return;
    // Weg von ihm: liegt er rechts, geht es nach links. Ohne bekannte Querlage gilt die
    // Mitte, und dann ist links so gut wie rechts - dieselbe Wahl wie in der Boxengasse.
    const q = ghostQuerLage(steher);
    const seite = (q === null || q >= 0) ? -1 : 1;
    const now = rennZeitJetzt();
    for (const c of garage) {
      if (c === steher || !c.ghost || c.role !== 'ghost' || c.parked) continue;
      const meins = ghostOrt(c);
      if (meins === null) continue;
      let d = (ort - meins) % n;
      if (d < 0) d += n;                        // wie weit VOR mir liegt er
      if (d > HINDERNIS_VORAUS) continue;
      c.ghost.yieldSide = seite;
      c.ghost.yieldUntil = now + HINDERNIS_MS;
    }
  }

  function pitAusweichenSetzen(pitCar) {
    const now = rennZeitJetzt();
    for (const c of garage) {
      if (c === pitCar || !c.ghost || c.role !== 'ghost') continue;
      if (!pitSperreRechts(c)) continue;
      c.ghost.yieldSide = -1;                    // links, weg vom stehenden Auto
      c.ghost.yieldUntil = now + PIT_AUSWEICH_MS;
    }
  }

  // Die naechste Faelligkeit ziehen. Dieselbe Bauform wie der Wetterwechsel: eine Zahl aus
  // einem Band, bei jedem Stopp neu - damit nicht alle Ghosts im Gleichschritt pitten.
  function pitFaelligZiehen(g) {
    const lo = Math.max(1, Math.round(ghostCfg.pitRundenMin));
    const hi = Math.max(lo, Math.round(ghostCfg.pitRundenMax));
    // Das Boxenfenster dieses Fahrers, um seinen Charakter verschoben. Bisher zog jedes
    // Auto aus demselben Band, also stoppten bei fuenf Ghosts regelmaessig zwei in
    // derselben Runde - eine Strategie, die keine ist. Der Versatz haelt das Band, schiebt
    // es aber je Auto; der Boden bei einer Runde bleibt, damit niemand in der ersten Runde
    // pittet.
    //
    // KEIN ghostCharakter(g) hier: diese Funktion bekommt den GHOST-Satz und nicht das
    // Auto, und sie laeuft aus dem Literal heraus, in dem der Satz gerade entsteht.
    const versatz = g.charakter ? (g.charakter.pitVersatz || 0) : 0;
    const zufall = Math.floor(Math.random() * (hi - lo + 1));
    g.pitFaellig = (g.laps || 0) + Math.max(1, lo + zufall + versatz);
  }

  // Darf dieses Auto jetzt pitten? Die Geltung steht hier und nicht verstreut.
  function pitErlaubt(car) {
    const g = car.ghost;
    if (!ghostCfg.pitAn || !g || car.role === 'online' || g.pit || g.finish || car.parked) return false;
    if (raceFormationLap || flagState !== 'green') return false;
    if (pitKachel() < 0) return false;
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    if (!imRennen && !(g.freeRun && ghostCfg.pitFrei)) return false;
    return pitPlatzFrei(car);
  }

  // Ein Takt der Boxenstopp-Maschine. Gibt zurueck, ob ein Stopp laeuft - der Aufrufer
  // braucht das fuer die Gnade und fuer die Ausweichmeldung an die anderen.
  // ---- DER RANDHALT (v1.0.25): AM RAND FAHREN, DANN HALTEN ------------------------------
  //
  // BESTELLT: "Das Safety Car bleibt mitten auf der Strecke stehen, wenn die gelbe Phase vorbei
  // ist, so wie die Autos beim Pitten. Lass es die letzten 2 s vor dem Stehenbleiben maximal
  // weit rechts fahren." Und fuer die Startaufstellung: "die Querlage beim Stehenbleiben passt
  // nicht (wie auch beim Safety Car)".
  //
  // Vorher hielten beide ueber Wege, die am Fahrmodus vorbeigehen: das Safety Car ueber die
  // Zieleinlauf-Folge (rollen mit Gas null, Lenkbyte ohne Spur-Bytes, also als Radwinkel), die
  // Aufstellung ueber stopGhost() sofort auf der Startkachel. In beiden Faellen ohne Fahrt zur
  // Seite - und ein Auto bewegt sich nur in Fahrt quer.
  //
  // Jetzt ueber denselben Weg wie der Boxenstopp (pitQuer/pitZiel/pitBremse): Querlage am Rand
  // im normalen Fahrmodus, erst `randMs` lang mit Fahrt ('rand'), dann Bremse hochgefahren
  // ('halt'), dann stopGhost() und `fertig`. Die Aufstellung beginnt direkt mit 'halt' - sie
  // faehrt die letzten zwei Kacheln schon mit voller Breite (aufstellBreite).
  const RANDHALT_MAX_ZUSATZ_MS = 1500;   // laenger wartet 'rand' nicht auf die Querlage
  const RANDHALT_NACHHOL_MS = 60;        // wie weit ein Phasenwechsel dem Soll hinterherhinken darf (Takt ~45 ms)
  const RANDHALT_RAD_TEMPO = 0.7;        // Anteil des Randtempos beim Einlenken am Rad
  // ---- EINPARKEN: LENKIMPULS (v1.0.33) ---------------------------------------------------
  // BESTELLT: "Gib mir eine Slider-Option fuer das Einparken, die angibt, wie viele
  // Millisekunden das Auto erst maximal in die eine Richtung und dann in die andere lenkt,
  // damit ich kalibrieren kann, dass die Autos am Rand parken, wo sie nicht im Weg stehen,
  // aber auch nicht von der Bahn fahren." Gilt fuer jedes Einparken mit Randhalt: die
  // Aufstellung vor und nach dem Rennen und das Safety Car. 0 = kein Impuls. Ein Befehl
  // dauert mindestens einen Sendetakt (~45 ms), kleinere Werte wirken also wie ein Takt.
  // v1.0.37 BESTELLT: "Lass das bei 10 ms und lass mich im Schieberegler einstellen, wie stark
  // eingelenkt wird (Standard = voll, und dann runterregeln lassen)." Die Dauer ist jetzt fest
  // (EINPARK_MS), der Regler gibt die Staerke des Einschlags (0-100 %).
  // v1.0.39 BESTELLT: "Einlenken bei Startaufstellung standardmaessig auf 0 - das fuehrt nur dazu,
  // dass die Autos runterrollen." Neuer Speicherschluessel, damit auch ein gemerktes 100 % auf 0 geht.
  // v1.1.3 BESTELLT: "Einparken mit Lenkimpuls, aber schwaecher als das Safety Car (das von der
  // Schiene faehrt). 45 ms rechts, 45 ms links, bei ca. 30 % Tempo, dann direkt bremsen auf 0 km/h.
  // Keine Kontrolle nach dem Halt. Kalibrierungsregler: wie schnell das Auto beim Impuls faehrt und
  // wie viele ms der Lenkimpuls dauert." Neue Speicherschluessel (v3), damit die alte Vorgabe 0 %
  // nicht stehen bleibt: der Impuls ist jetzt ab Werk an (100 % Einschlag, 45 ms, 30 %).
  // v1.1.15 BESTELLT: "Fuer die automatische Aufstellung nutze aehnliche Werte [wie das Safety Car: 100 ms,
  // 40 %], nur dass die Autos ca. 2 cm naeher an der Fahrbahnmitte stehen." Die Autos kommen aus der
  // Mittelgasse (das Safety Car vom Rand), mit demselben Impuls stehen sie also weiter innen. Neue
  // Speicherschluessel (v2), damit die neue Vorgabe auch auf Geraeten mit gemerktem Wert gilt.
  // v1.1.21 BESTELLT: "mit ca. 30 % Tempo einlenken in die eine Richtung und dann in die andere und dann
  // sofort stehen bleiben". 100 ms je Richtung (die Werte, mit denen das Safety Car am Rand stand).
  const EINPARK_LENK = 1.0, EINPARK_MS = 100, EINPARK_TEMPO = 0.30, EINPARK_STORE = 'omegasim-einpark-staerke-v3';
  const EINPARK_MS_STORE = 'omegasim-einpark-ms-v3', EINPARK_TEMPO_STORE = 'omegasim-einpark-tempo-v3';
  function einparkWert(id, vorgabe, lo, hi) {
    const el = $(id);
    const v = el ? parseFloat(el.value) : vorgabe;
    return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : vorgabe;
  }
  function einparkMs() { return einparkWert('race-einpark-ms', EINPARK_MS, 10, 300); }
  function einparkTempo() { return einparkWert('race-einpark-tempo', EINPARK_TEMPO, 0.15, 0.6); }
  function einparkStaerke() { return einparkWert('race-einpark-staerke', 1, 0, 1); }
  [['race-einpark-staerke', EINPARK_STORE, (v) => Math.round(v * 100) + ' %'],
   ['race-einpark-ms', EINPARK_MS_STORE, (v) => Math.round(v) + ' ms'],
   ['race-einpark-tempo', EINPARK_TEMPO_STORE, (v) => Math.round(v * 100) + ' %']].forEach(([id, store, text]) => {
    const el = $(id);
    if (!el) return;
    const zeigen = () => { if ($(id + '-val')) $(id + '-val').textContent = text(parseFloat(el.value)); };
    try { const w = localStorage.getItem(store); if (w !== null && w !== '') el.value = w; } catch (e) { /* privat */ }
    el.addEventListener('input', () => {
      zeigen();
      try { localStorage.setItem(store, el.value); } catch (e) { /* privat */ }
    });
    zeigen();
  });
  // ---- WO IN DER KACHEL GEHALTEN WIRD (v1.1.3) --------------------------------------------
  // BESTELLT: "Die Autos muessen so parken, dass sie nicht im Weg stehen." Zwei Autos einer Reihe
  // halten nicht mehr nebeneinander am Kachelanfang, sondern versetzt: rechts (gerader Platz, P1)
  // weiter vorn, links weiter hinten - wie auf einem echten Startplan. Bis dahin fahren alle genau
  // mittig (Mittelgasse), auch an schon geparkten Autos vorbei; erst am eigenen Punkt lenkt das
  // Auto zu seiner Seite (Lenkimpuls) und bremst.
  // v1.1.11 GEMELDET: "Das erste Auto rollt immer ueber die Ziellinie" und BESTELLT "frueher anhalten":
  // die Haltepunkte ruecken vor (rechts 0,55 -> 0,30 der Kachel, links 0,15 -> 0); der Versatz bleibt.
  // Wo auf der Kachel der Impuls beginnt: rechts bei 0,15, links an der Kachelgrenze - die Hoehe aus
  // v1.1.19, die gestimmt hat (v1.1.21 kurz beide bei 0).
  const AUFSTELL_BRUCH_RECHTS = 0.15, AUFSTELL_BRUCH_LINKS = 0.0;
  function aufstellSeitenBruch(platz) { return platz >= 0 && platz % 2 ? AUFSTELL_BRUCH_LINKS : AUFSTELL_BRUCH_RECHTS; }
  // Der Anteil der Kachel, ab dem dieser Platz einparkt - mit dem Reihenversatz (siehe aufstellZielOrt).
  function aufstellHaltBruch(platz) {
    const b = aufstellSeitenBruch(platz) - Math.floor(Math.max(0, platz) / 2) * AUFSTELL_REIHE_KACHEL;
    const r = ((b % 1) + 1) % 1;
    return r > 1 - 1e-9 ? 0 : r;
  }
  // Steht der Ort (Kachel + Phase) auf der Zielkachel und mindestens am Haltepunkt?
  // v1.1.45 GEMELDET: "Startaufstellung: Autos 1 und 2 gehen ganz gut, alle anderen nicht." Reihe 1 haelt an der
  // Kachelkante (Anteil 0,0/0,15) - die ist durch den Zaehlersprung exakt bekannt. Ab Reihe 2 liegt der Haltepunkt
  // mitten in der Kachel (0,5/0,65), und dort ist der Ort eine Schaetzung: erreichte sie den Anteil nicht, bevor der
  // Zaehler weitersprang, fuhr das Auto vorbei und eine weitere Runde. Jetzt gilt auch: der Platz ist schon
  // ueberfahren, aber hoechstens eine halbe Kachel - dann sofort parken, statt eine Runde zu drehen.
  function aufstellAmPunkt(o, ziel, platz) {
    if (o === null || o === undefined) return false;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const k = Math.floor(o);
    if (k === ziel) return (o - k) >= aufstellHaltBruch(platz) - 1e-9;
    return n > 0 && k === (ziel + 1) % n && (o - k) < 0.5;
  }
  // ---- AUFGENOMMENE MANOEVER (v1.1.30, WIP) ------------------------------------------------
  // BESTELLT: "Anbei sind die Aufnahmen fuer Aufstellung (rechts und links) und Safety Car auf dem
  // Randstreifen parken. Baue sie ein und mach es die Standardoption. Die Autos sollen nicht anhalten und
  // dann losfahren, sondern es soll ein fliessender Uebergang sein." Gefahren am 2026-10-21 von Hand im
  // Pacejka-Modus, im Ausdruck-Modus (Lenkwert = Radwinkel), mittig. Je Punkt [ms, Lenkung, Gas]: der Teil
  // jeder Aufnahme ab dem letzten geraden Takt vor dem Einlenken; das Anfahren aus dem Stand davor ist
  // weggelassen. Das Gas ist mit 1,8 multipliziert - dem Faktor "Hoechstgeschwindigkeit" von Pacejka, mit
  // dem sendControlValue() es damals ans Auto gab; NPCs senden ohne diesen Faktor. Safety Car: die Aufnahme
  // war Einparken, Stehen, Zurueckstellen, Ausparken - getrennt in scEin (bis zum Stillstand) und scAus
  // (vom Stand bis die Raeder wieder gerade stehen, danach faehrt es normal weiter).
  const MANOEVER = {
    rechts: [[0,0,0.143],[48,0.159,0.141],[94,0.986,0.139],[140,0.992,0.138],[180,0.995,0.137],[227,0.997,0.135],[273,0.999,0.134],[318,0.999,0.132],[360,1,0.131],[409,1,0.129],[450,1,0.128],[497,1,0.127],[539,1,0.125],[593,1,0.124],[630,1,0.123],[677,0,0.121],[724,-1,0.12],[768,-1,0.118],[810,-1,0.117],[857,-1,0.116],[901,-1,0.115],[948,-1,0.113],[990,-1,0.112],[1042,-1,0.111],[1080,-1,0.11],[1128,-1,0.108],[1174,-1,0.107],[1218,-1,0.106],[1260,-1,0.105],[1309,-1,0.103],[1350,-1,0.102],[1398,0,0.101],[1443,0,0.093],[1490,0,0.083],[1530,0,0.074],[1578,0,0.063],[1624,0,0]],
    links: [[0,0,0.145],[40,-0.511,0.146],[92,-0.908,0.146],[131,-0.929,0.145],[178,-0.956,0.143],[222,-0.974,0.142],[271,-0.986,0.14],[311,-0.991,0.139],[361,-0.995,0.137],[401,-0.997,0.136],[448,-0.998,0.134],[491,-0.999,0.133],[539,-1,0.132],[581,-1,0.13],[628,-0.505,0.129],[673,0.805,0.127],[723,1,0.126],[761,1,0.125],[808,1,0.123],[850,1,0.122],[899,1,0.121],[941,1,0.119],[990,1,0.118],[1031,1,0.117],[1079,1,0.115],[1123,1,0.114],[1169,1,0.113],[1211,1,0.111],[1258,0.044,0.11],[1301,0,0.106],[1348,0,0.097],[1391,0,0.088],[1439,0,0.077],[1481,0,0.068],[1529,0,0]],
    scEin: [[0,0,0.233],[41,0.864,0.231],[92,0.922,0.228],[132,0.95,0.226],[180,0.973,0.224],[222,0.984,0.222],[272,0.991,0.22],[312,0.995,0.218],[359,0.997,0.215],[403,0.509,0.213],[450,0,0.211],[491,0,0.209],[540,-1,0.207],[582,-1,0.205],[630,-1,0.203],[672,-1,0.201],[726,-0.69,0.199],[761,0,0.197],[810,0,0.195],[852,0,0.193],[900,0,0.191],[941,0,0.189],[990,0,0.187],[1032,-0.134,0.186],[1080,-1,0.184],[1122,-1,0.182],[1172,-1,0.173],[1212,0,0.164],[1259,0,0.154],[1304,0,0.144],[1350,0,0.134],[1392,0,0.124],[1439,0,0.113],[1482,0,0.103],[1529,0,0.092],[1572,0,0.082],[1622,0,0.071],[1661,0,0.061],[1710,0,0]],
    scAus: [[0,0,0],[50,-1,0],[269,-1,0.005],[319,-1,0.017],[359,-0.999,0.025],[407,-0.998,0.029],[454,-0.997,0.031],[501,-0.994,0.033],[540,-0.992,0.039],[588,-0.989,0.039],[629,-0.986,0.04],[678,-0.982,0.039],[720,-0.979,0.037],[769,-0.975,0.038],[810,-0.972,0.041],[858,-0.966,0.061],[903,-0.958,0.074],[954,-0.945,0.09],[1038,-0.919,0.09],[1080,-0.906,0.09],[1128,-0.892,0.077],[1170,-0.883,0.073],[1221,-0.874,0.07],[1260,-0.871,0.073],[1307,-0.871,0.076],[1350,-0.869,0.08],[1399,-0.869,0.084],[1439,-0.868,0.087],[1488,-0.868,0.09],[1538,0.236,0.092],[1577,0.88,0.093],[1619,0.888,0.094],[1668,0.898,0.095],[1710,0.906,0.096],[1758,0.913,0.098],[1800,0.918,0.099],[1852,0.923,0.101],[1889,0.925,0.103],[1939,0.928,0.105],[1982,0.93,0.106],[2027,0.932,0.108],[2071,0.933,0.11],[2118,0.598,0.113],[2160,0.104,0.115],[2208,0,0.117]],
  };
  // v1.1.38 GEMELDET: "Safetycar ausparken klappt nicht gut: es lenkt am Anfang, faehrt aber zu spaet los
  // ... nach der Rechtslenkung direkt von der Bahn. Schau, dass die Werte wirklich so ankommen, wie sie
  // aufgenommen wurden." Sie kommen an (Selbsttest "Ausparken v1.1.38": jeder gesendete Takt = Aufnahme
  // x Faktor). Die Aufnahme beginnt aber mit sehr wenig Gas (0,005 bis 0,04 in der ersten halben Sekunde),
  // gefahren im Ausdruck-Modus mit einem anderen Auto; im Rennen faehrt das Safety Car auf der Bahn, und
  // dort kommt es damit spaeter in Fahrt. Darum ein Faktor auf das Gas der Ausparkfolge (Regler im
  // Safety-Car-Menue, Vorgabe 1,5); die Lenkung und die Zeiten bleiben genau die der Aufnahme.
  // ---- EINPARKEN KALIBRIERT (v1.4.54) -------------------------------------------------------
  // GEMELDET (Test am Geraet, 1.4.53): "Einparken zu nah am Rand und Gegenlenken zu wenig -> kalibrieren."
  // Gilt fuer das Safety Car (scEinPassend) und die NPC-Box mit Einparkfolge (pitTick); die Aufstellung
  // faehrt weiter die Aufnahme selbst (aufstellSkript, eigener Gasregler). Im 2D-Modell (Einspurmodell,
  // auf die Aufnahme "Mitte -> Randstreifen = 12,5 cm" kalibriert, Startgas 0,30 bzw. 0,42 gleich):
  //   Aufnahme:      Querversatz 12,6 cm, Endkurs +3,3 Grad (zum Rand hin schraeg)
  //   kalibriert:    Querversatz  9,6 cm (-24 %), Endkurs -0,8 Grad (parallel), Rollweg +0,04 Teile
  // SC_EIN_RECHTS: Faktor auf den Rechtseinschlag (Lenkwerte > 0) - weniger Kurswinkel, also weniger Querweg.
  // SC_EIN_GEGEN_MS: der zweite Gegenlenk-Block (voll links, ab 1080 ms der Aufnahme) haelt so viel laenger,
  // alles ab SC_EIN_GEGEN_ENDE rueckt um diese Zeit nach hinten. Voll eingeschlagen ist er schon, staerker
  // geht nur laenger. Einmal beim Laden gebaut, im Takt nichts zu rechnen.
  const SC_EIN_RECHTS = 0.88, SC_EIN_GEGEN_MS = 40, SC_EIN_GEGEN_ENDE = 1212;
  const SC_EIN_FOLGE = MANOEVER.scEin.map(([ms, lenk, gas]) =>
    [ms >= SC_EIN_GEGEN_ENDE ? ms + SC_EIN_GEGEN_MS : ms, lenk > 0 ? lenk * SC_EIN_RECHTS : lenk, gas]);
  const SC_AUS_GAS_VORGABE = 1.5;
  function scAusGas() { return einparkWert('sc-aus-gas', SC_AUS_GAS_VORGABE, 1, 3); }
  if ($('sc-aus-gas')) {
    const el = $('sc-aus-gas');
    const zeigen = () => { if ($('sc-aus-gas-val')) $('sc-aus-gas-val').textContent = scAusGas().toFixed(1).replace('.', lang === 'de' ? ',' : '.') + '\u00d7'; };
    el.addEventListener('input', zeigen);
    zeigen();
    // v1.5.3: das Dezimalzeichen folgt der Sprache, also beim Sprachwechsel neu zeigen (Englisch ist Vorgabe).
    if (typeof i18nNeuzeichnen !== 'undefined') i18nNeuzeichnen.push(zeigen);
  }
  // v1.3.132 BESTELLT: "NPC ausparken zu viel gelenkt, schwaecher und kuerzer" (gemeint: aus der Box; gilt
  // ebenso fuer das Safety Car, das dieselbe Folge faehrt). Lenkwerte UND Zeiten der Aufnahme mal
  // SC_AUS_SKALA: beide Lenkphasen (links heraus, rechts gerade) schrumpfen im selben Verhaeltnis, das
  // Auto steht am Ende also wieder gerade, schert aber nur etwa halb so weit aus (Lenkung x Dauer). Danach
  // faehrt es mit Spur-Bytes normal weiter und kommt so auf seine Linie zurueck. Das Gas bleibt wie
  // aufgenommen (x scAusGas), damit es weiterhin rechtzeitig in Fahrt kommt.
  const SC_AUS_SKALA = 0.7;
  function scAusSkript() {
    const f = scAusGas();
    return MANOEVER.scAus.map(([ms, lenk, gas]) => [Math.round(ms * SC_AUS_SKALA), lenk * SC_AUS_SKALA, Math.min(1, gas * f)]);
  }
  // So lange gleitet das Tempo vom normalen Fahren auf das Tempo der Aufnahme, geradeaus - statt anzuhalten.
  const MANOEVER_ANPASS_MS = 300;
  function manoeverDauer(m) { return m[m.length - 1][0]; }
  function manoeverWert(m, ms) {
    let w = m[0];
    for (const p of m) { if (p[0] <= ms) w = p; else break; }
    return w;
  }
  // v1.2.50: die Uhr der Makros. Sie laeuft mit der PHYSIK-dt (g.macroMs, ghostTick), nicht
  // mit der Wanduhr: unter Last waere die Folge sonst weiter als das Auto, und die Lenkimpulse
  // kaemen zu einem falschen Zeitpunkt.
  // Korrektur nach 1.2.66 (BESTELLT: Latenz/Stabilitaet auf schwachen Handys): das gilt nur
  // fuer Autos, deren Bewegung die Physik-dt IST - Simulationsautos und die virtuelle Fahrt
  // (g.makroPhysik). Ein ECHTES Auto faehrt in Wanduhrzeit: es haelt den zuletzt gesendeten
  // Befehl, bis der naechste kommt. Die dt ist je Takt auf 0,25 s gedeckelt; stockt der
  // Herzschlag (Last, gedrosselter Hintergrund-Zeitgeber: 1 s), liefe die Makro-Uhr hinter der
  // Wanduhr her, und ein abgestimmter 100-ms-Lenkimpuls laege am echten Auto um die
  // Differenz LAENGER an (bei 1 s Stocken 750 ms) - genau das Abfliegen, das die Folge
  // verhindern soll. Mit der Wanduhr endet die Phase nach dem Stocken sofort. Echte Autos
  // rechnen deshalb wieder wie bis 1.2.49 mit rennZeitJetzt(); Pruefstaende ohne Ghost auch.
  function makroUhr(g) {
    return (g && g.makroPhysik && typeof g.macroMs === 'number') ? g.macroMs : rennZeitJetzt();
  }
  // Der Schritt einer laufenden Folge (randHalt-Phase 'skript'): erst angleichen, dann die Aufnahme.
  function skriptSchritt(h, now) {
    const e = now - h.at;
    if (e < h.anpassMs) {
      const a = Math.max(0, e / h.anpassMs);
      return { lenk: 0, drive: h.vonDrive + (h.skript[0][2] - h.vonDrive) * a };
    }
    const w = manoeverWert(h.skript, e - h.anpassMs);
    return { lenk: w[1] * (h.lenkFaktor === undefined ? 1 : h.lenkFaktor), drive: w[2] };
  }
  // v1.1.41 GEMELDET zu 1.1.40: "Automatische Aufstellung klappt noch immer nicht. Die Autos bleiben einfach
  // alle in der Mitte stehen und rammen sich gegenseitig." BESTELLT: "Spiel exakt das Makro vom Safetycar ab,
  // aber mit geringerer Geschwindigkeit, und fuer die, die in der linken Spalte parken, mit gespiegelten
  // Lenkwerten. Durch die geringere Geschwindigkeit sollten sie weiter innen stehen." Also scEin Takt fuer
  // Takt: Zeiten und Lenkung unveraendert (links mit umgekehrtem Vorzeichen), das Gas mal aufstellScGas()
  // (Regler, Vorgabe 75 %). Immer diese Folge, auch auf Kurventeilen (die Haarnadel ist als Platz ohnehin
  // ausgeschlossen, aufstellZielOrt) - vorher fiel jeder Platz mit Kurve auf den kurzen Lenkimpuls zurueck.
  // v1.1.45 GEMELDET: "Autos 1 und 2 sind minimal zu weit aussen" - Vorgabe 70 % statt 75 %.
  const AUFSTELL_SC_GAS = 0.70, AUFSTELL_SC_GAS_STORE = 'omegasim-aufstell-sc-gas-v2';
  const AUFSTELL_BODEN = 0.28;
  function aufstellScGas() { return einparkWert('race-einpark-sc-gas', AUFSTELL_SC_GAS, 0.4, 1); }
  function aufstellSkript(seite, extra) {
    const f = aufstellScGas() * (extra || 1), s = seite > 0 ? 1 : -1;
    return MANOEVER.scEin.map(([ms, lenk, gas]) => [ms, s * lenk, gas * f]);
  }
  // v1.5.6 GEMELDET: "Aufstellen klappt nach dem Rennen bei Autos 1 bis 3 gut, Auto 4 parkt daneben." Platz 4
  // (links, zweite Reihe) haelt im Teil s-2 bei Anteil 0,5, mitten im Teil, wo der Ort nur geschaetzt ist. Erreicht
  // die Schaetzung 0,5 nicht, bevor der Zaehler weiterspringt, loest aufstellAmPunkt erst im NAECHSTEN Teil (bis
  // zu einer halben Kachel danach) aus - das Auto hat dann bis zu 1 Teil Vorsprung auf seinen Haltepunkt und rollt
  // die Folge (Rollweg rund 1,5 Teile, scRollweg) bis auf den Platz des Autos davor. Jetzt wird die Folge in diesem
  // Fall um den Vorsprung kuerzer gefahren: das Gas (und damit der Rollweg, der etwa linear mit dem Gas waechst) mal
  // 1 - Vorsprung / Rollweg, nie unter AUFSTELL_NACHHOL_MIN (der Querweg waechst mit dem Gas zum Quadrat, zu wenig
  // Gas liesse das Auto zu weit in der Mitte stehen).
  const AUFSTELL_NACHHOL_MIN = 0.7;
  function aufstellVorsprung(o, ziel, platz) {
    if (o === null || o === undefined) return 0;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n) return 0;
    let v = o - (ziel + aufstellHaltBruch(platz));
    v = ((v % n) + n) % n;
    if (v > n / 2) v -= n;
    return v;
  }
  function aufstellNachholFaktor(vorsprung, skript) {
    if (!(vorsprung > 0.05)) return 1;
    const roll = scRollweg(skript, null);
    if (!(roll > 0.5)) return 1;
    return Math.max(AUFSTELL_NACHHOL_MIN, Math.min(1, 1 - vorsprung / roll));
  }
  if ($('race-einpark-sc-gas')) {
    const el = $('race-einpark-sc-gas');
    const zeigen = () => { if ($('race-einpark-sc-gas-val')) $('race-einpark-sc-gas-val').textContent = Math.round(aufstellScGas() * 100) + ' %'; };
    try { const w = localStorage.getItem(AUFSTELL_SC_GAS_STORE); if (w !== null && w !== '') el.value = w; } catch (e) { /* privat */ }
    el.addEventListener('input', () => {
      zeigen();
      try { localStorage.setItem(AUFSTELL_SC_GAS_STORE, el.value); } catch (e) { /* privat */ }
    });
    zeigen();
  }
  function aufstellArt() { const el = $('race-einpark-art'); return el && el.value === 'impuls' ? 'impuls' : 'aufnahme'; }
  function scParkArt() { const el = $('sc-park-art'); return el && el.value === 'impuls' ? 'impuls' : 'aufnahme'; }
  // Das zuletzt gesendete Gas eines NPCs - der Startwert fuer das Angleichen.
  function letztesGas(car, sonst) {
    const v = car && car.letzterBefehl ? car.letzterBefehl[1] : null;
    return typeof v === 'number' && v >= 0 ? Math.min(0.8, v) : sonst;
  }

  function randHaltStarten(car, opt) {
    const g = car.ghost;
    if (!g) return;
    g.randHalt = { phase: opt.phase || 'rand', at: makroUhr(g), quer: opt.quer,
                   tempo: opt.tempo === undefined ? formationPace() : opt.tempo,
                   randMs: opt.randMs || 0, haltMs: opt.haltMs || PIT_BREMS_MS, fertig: opt.fertig || null,
                   nachRandMs: opt.nachRandMs || 0, randErreicht: 0,
                   radLenk: opt.radLenk || 0, radMs: opt.radMs || 0, gegenMs: opt.gegenMs || 0,
                   radTempo: opt.radTempo || 0,
                   bremsMs: opt.bremsMs || 0, endLenk: opt.endLenk || 0, gegenschubMs: opt.gegenschubMs || 0,
                   gegenschubRadMs: opt.gegenschubRadMs || 0, radEnde: 0, nominal: !!opt.nominal,
                   tempoAb: opt.tempoAb || 0, rundTakt: !!opt.rundTakt,
                   sofort: !!opt.sofort,
                   skript: opt.skript || null, anpassMs: opt.anpassMs || 0, vonDrive: opt.vonDrive || 0,
                   lenkFaktor: opt.lenkFaktor, weiter: !!opt.weiter,
                   // v1.2.4: am Ende NICHT abstellen, nur fertig() rufen (NPC-Boxenstopp: danach kommt die Standzeit).
                   ohneStopp: !!opt.ohneStopp };
  }
  // Nach der Randfahrt: mit radLenk erst noch mit eingeschlagenen Raedern an den Rand ('rad'),
  // sonst gleich halten.
  function randHaltWeiter(h, now) {
    h.phase = h.radLenk ? 'rad' : 'halt';
    h.at = now;
  }
  // Die Lenkung am Rad (ohne Spur-Bytes), solange 'rad' oder danach 'halt' laeuft - oder null.
  // v1.0.32: mit gegenMs erst rechts, dann gleich lang links (Raeder wieder gerade), und
  // gehalten wird mit geraden Raedern.
  function randHaltRadLenk(car) {
    const h = car.ghost && car.ghost.randHalt;
    // v1.1.30: eine aufgenommene Folge lenkt selbst; im anschliessenden Halt stehen die Raeder gerade.
    if (h && h.skript) return h.phase === 'skript' ? skriptSchritt(h, makroUhr(car.ghost)).lenk : 0;
    if (!h || !h.radLenk) return null;
    if (h.phase === 'rad') return h.radLenk;
    if (h.phase === 'gegen') return -h.radLenk;
    // Beim Bremsen gerade; im Halt (Safety Car neben der Strecke) leicht nach links, damit es wieder sauber ausfahren kann.
    if (h.phase === 'brems') return h.gegenMs ? 0 : h.radLenk;
    if (h.phase === 'halt') return h.endLenk ? -h.endLenk : (h.gegenMs ? 0 : h.radLenk);
    return null;
  }
  function randHaltTick(car) {
    const g = car.ghost, h = g && g.randHalt;
    if (!h) return false;
    const now = rennZeitJetzt();
    const t = makroUhr(g);                       // v1.2.50: Makro-Uhr (Physik-dt), nicht die Wanduhr
    g.gnadeBis = now + PIT_GNADE_MS;             // langsam am Rand ist kein Abflug
    if (h.phase === 'rand') {
      const seit = t - h.at;
      const amRand = Math.abs(g.querSoll || 0) >= Math.abs(h.quer) * PIT_RAND_TARGET;
      // nachRandMs: so lange NACH dem Erreichen der Querlage weiterfahren, damit das Auto sich
      // gerade zieht (v1.0.28, Aufstellung: "sodass sie gerade stehen und nicht schraeg").
      if (amRand && !h.randErreicht) h.randErreicht = t;
      const gerade = !h.nachRandMs || (h.randErreicht && t - h.randErreicht >= h.nachRandMs);
      if ((seit >= h.randMs && amRand && gerade) || seit >= h.randMs + h.nachRandMs + RANDHALT_MAX_ZUSATZ_MS) {
        randHaltWeiter(h, t);
      }
      return true;
    }
    // Phasenwechsel. Mit h.nominal (Safety Car neben der Strecke) beginnt die naechste Phase zum SOLL-
    // Zeitpunkt der vorigen und nicht erst im Takt, in dem das Ende bemerkt wurde: ein Takt dauert ~45 ms,
    // und jede Phase rundete bisher auf den naechsten Takt auf. Drei Impulse hintereinander summierten
    // diese Rundung auf (je bis 45 ms, bei ~0,2 Grad/ms mehrere Grad Kurswinkel) - so wurde derselbe
    // Ablauf jedes Mal ein bisschen anders. Nachholen hoechstens RANDHALT_NACHHOL_MS, damit nach einer
    // Pause keine kurze Phase uebersprungen wird.
    const naechste = (dauer, phase) => {
      h.at = h.nominal ? Math.max(h.at + dauer, t - RANDHALT_NACHHOL_MS) : t;
      h.phase = phase;
    };
    // v1.1.11 BESTELLT: "nach dem Ende des Lenkimpulses direkt die Geschwindigkeit auf 0". Der Takt
    // (~45 ms) bemerkte das Ende bisher erst im naechsten Takt danach - bis zu 45 ms mehr Fahrt bei
    // 30 % Tempo. Mit rundTakt (Aufstellung) endet eine Phase im Takt, der ihrem Ende am naechsten
    // liegt, und die Bremse greift im selben Takt voll (pitBremse, 'halt' mit sofort).
    const vorbei = (dauer) => t - h.at >= dauer - (h.rundTakt ? RANDHALT_HALBTAKT_MS : 0);
    if (h.phase === 'skript') {
      const dauer = h.anpassMs + manoeverDauer(h.skript);
      if (t - h.at >= dauer) {
        // Ausparken (weiter): ohne Halt in das normale Fahren uebergehen.
        if (h.weiter) { g.randHalt = null; if (h.fertig) h.fertig(car); }
        else naechste(dauer, 'halt');
      }
      return true;
    }
    if (h.phase === 'rad') {
      if (vorbei(h.radMs)) {
        const ziel = h.gegenMs ? 'gegen' : (h.bremsMs ? 'brems' : 'halt');
        naechste(h.radMs, ziel);
        h.radEnde = h.at;
      }
      return true;
    }
    if (h.phase === 'gegen') {
      if (vorbei(h.gegenMs)) naechste(h.gegenMs, h.bremsMs ? 'brems' : 'halt');
      return true;
    }
    if (h.phase === 'brems') {
      if (t - h.at >= h.bremsMs) naechste(h.bremsMs, 'halt');
      return true;
    }
    if (t - h.at >= h.haltMs) {
      g.randHalt = null;
      const fertig = h.fertig;
      if (!h.ohneStopp) stopGhost(car);
      if (fertig) fertig(car);
    }
    return true;
  }

  function pitTick(car) {
    const g = car.ghost, p = g && g.pit;
    if (!p) return false;
    const now = rennZeitJetzt();
    // DIE GNADE, JEDEN TAKT NEU. Ohne diese Zeile parkt sich der Ghost nach vier Sekunden
    // selbst - siehe den Befund oben. Sie steht als ERSTES, damit kein Ausstieg darunter sie
    // ueberspringen kann.
    g.gnadeBis = now + PIT_GNADE_MS;
    pitAusweichenSetzen(car);
    // DIE EIGENE Boxenkachel, nicht die von Platz 0. Bis v0.5.46 gab es nur eine, und
    // pitKachel() war beides - jetzt ist das ein Unterschied, und ein Auto fuer Platz 2, das
    // auf Kachel 0 anhaelt, waere ein Auffahrunfall mit dem, der dort steht.
    const pk = pitKachelFuer(p.platz);

    if (p.phase === 'anfahrt') {
      // v1.2.4 BESTELLT: "NPC-Boxenstopp ueberarbeiten: so wie Safety Car." Am eigenen Platz die Einparkfolge des
      // Safety Cars (scEin, rechts), danach steht das Auto (randHalt ohne Abstellen) und die Standzeit beginnt.
      // v1.2.67 BESTELLT: "Fuer NPCs als Tankort 'Streckenrand ueber Querlage' einstellen (Standard sollte das
      // aktuelle sein)." Der Querlagen-Weg sind die Phasen rand > halt > stand > raus von vor v1.2.4 (pitQuer und
      // pitZiel bedienen sie weiter); Standard bleibt die Einparkfolge.
      const nT = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) ? currentTrackTiles.length : 0;
      const vorPk = (pk >= 0 && nT > 1) ? (pk - 1 + nT) % nT : -1;
      // v2.0.48: Bei physischer Boxengasse schon 2 Teile vorher rechts ansetzen (ausser vor/in einer Haarnadel),
      // damit ein NPC von der linken Spur sicher rechtzeitig die rechte Boxeneinfahrt (0x0E) trifft.
      const vorPk2 = (pk >= 0 && nT >= 4 && tileTightness(currentTrackTiles[(pk - 2 + nT) % nT] && currentTrackTiles[(pk - 2 + nT) % nT].type) < 2)
        ? (pk - 2 + nT) % nT : vorPk;
      const vorPk3 = (pk >= 0 && nT >= 5) ? (pk - 3 + nT) % nT : -1;
      const ort = npcTankort();
      if (ort === 'boxengasse' && boxSpielerAn(pk)) {
        log(garageLabel(car) + ': ein Spieler will in die Box, naechster Versuch in der naechsten Runde.', 'info');
        g.pit = null;
        pitPlatzRaeumen(car);
        return false;
      }
      const fremd = ort === 'boxengasse' && pitFremdeBoxDavor(g.tileIndex, pk);   // erst an der anderen Box vorbei (links, pitBoxengasseMeiden)
      if (ort === 'boxengasse' && !fremd && ((pk >= 0 && (g.tileIndex === pk || g.tileIndex === vorPk || g.tileIndex === vorPk2)) || (typeof isBoxCode === 'function' && isBoxCode(car.tileCode)))) {
        p.ort = 'boxengasse'; p.phase = 'box_einfahrt'; p.at = now;
        p.boxGesehen = typeof isBoxCode === 'function' && isBoxCode(car.tileCode);
        p.boxBayAt = (car.tileCode === CODE_BOX_BUCHT || car.tileCode === CODE_PIT) ? now : 0;
        p.boxEinSeit = (car.tileCode === CODE_BOX_EIN) ? now : 0;
        p.boxVerlassenSeit = 0;
        p.boxCodeSeit = now;
        p.boxZaehler = car.tileCount;
        p.pkSeit = g.tileIndex === pk ? now : 0;
        log(garageLabel(car) + ': zieht rechts in die Carrera Hybrid Boxengasse (<100 km/h).', 'info');
        return true;
      }
      if (ort === 'boxengasse' && p.ort === 'boxengasse' && pk >= 0 && g.tileIndex !== vorPk3 && !fremd && now - p.at > 400) {
        log(garageLabel(car) + ': Boxenanfahrt verpasst - naechster Versuch in der naechsten Runde.', 'info');
        g.pit = null;
        pitPlatzRaeumen(car);
        return false;
      }
      if ((g.tileIndex === pk || g.tileIndex === vorPk) && ort === 'rand') {
        p.ort = 'rand'; p.phase = 'rand'; p.at = now; p.vorlauf = g.tileIndex !== pk;   // v1.7.76: ein Teil Vorlauf
        p.lrAt = 0;   // v1.8.13: kein Impuls vor dem Halt, er kommt beim Losfahren
        log(garageLabel(car) + ': zieht per Querlage an den Rand der Box' + (p.vorlauf ? ' (ein Teil vorher).' : '.'), 'info');
        return true;
      }
      if (g.tileIndex === pk) {
        p.phase = 'einparken'; p.at = now;
        const sk = SC_EIN_FOLGE;
        randHaltStarten(car, { phase: 'skript', quer: 0, skript: sk, anpassMs: MANOEVER_ANPASS_MS,
          vonDrive: letztesGas(car, sk[0][2]), haltMs: 500, sofort: true, ohneStopp: true,
          fertig: (c) => npcBoxStehen(c) });
        log(garageLabel(car) + ': parkt in der Box ein (Safety-Car-Folge).', 'info');
      }
      return true;
    }
    if (p.phase === 'box_einfahrt') {
      const code = car.tileCode;
      const boxCode = typeof isBoxCode === 'function' && isBoxCode(code);
      if (car.tileCount !== p.boxZaehler) {
        p.boxZaehler = car.tileCount;
        p.boxCodeSeit = now;
      }
      if (boxCode) {
        p.boxGesehen = true;
        p.boxVerlassenSeit = 0;
        if (code === CODE_BOX_BUCHT || code === CODE_PIT) {
          // v2.1.54: Auf 0x0F sofort in stand (Gas 0, Lenkung 0) wechseln, sobald die Firmware die Bucht erreicht:
          // kein Nachschub-Gas mehr, damit der NPC am ersten Haltepunkt sauber stehen bleibt statt kurz weiterzufahren.
          if (!p.boxBayAt) p.boxBayAt = now;
          if (now - p.boxBayAt >= PIT_BOX_BAY_SETTLE_MS) {
            npcBoxStehen(car);
            return true;
          }
        } else {
          // v2.1.57: Auf 0x0E (1. Pit-Teil) stetig mit PIT_BOX_EIN_FLOOR..PIT_BOX_EIN_TEMPO einziehen.
          // Haelt die Carrera-Hybrid-Firmware das Auto bereits auf 0x0E im Boxenbereich an (Zaehler steht
          // >= PIT_BOX_EIN_HALT_MS ohne Weiterfahrt auf 0x02/0x0F und ohne Lenkdrehung), sofort in stand
          // wechseln statt das Auto mit Dauer-Gas wieder anzuschieben und erst kurz vor dem Ausgang zu stoppen.
          if (!p.boxEinSeit) p.boxEinSeit = now;
          if (!car.sim && (now - p.boxEinSeit) >= PIT_BOX_EIN_HALT_MS
              && (now - (p.boxCodeSeit || p.boxEinSeit)) >= PIT_BOX_EIN_HALT_MS
              && Math.abs(car.yaw || 0) <= 3) {
            npcBoxStehen(car);
            return true;
          }
          if (!car.sim && now - p.boxEinSeit >= PIT_BOX_EIN_TIMEOUT_MS) {
            log(garageLabel(car) + ': Boxenbucht (0x0F) auf 0x0E nicht erreicht - naechster Versuch in der naechsten Runde.', 'info');
            g.pit = null;
            pitPlatzRaeumen(car);
            return false;
          }
        }
        return true;
      }
      // v2.0.51: Nach 0x0E direkt wieder Nicht-Box-Code (z. B. 0x02/0x01) ohne 0x0F-Bucht ->
      // Auto blieb auf der Hauptspur und hat die Boxenbucht verfehlt -> sauber abbrechen statt stecken zu bleiben.
      if (p.boxGesehen && !car.sim && code !== TILE_OFFTRACK && code !== 0xff) {
        if (!p.boxVerlassenSeit) p.boxVerlassenSeit = now;
        if (now - p.boxVerlassenSeit >= PIT_BOX_VERLASSEN_MS) {
          log(garageLabel(car) + ': Boxenbucht (0x0F) verfehlt (nur 0x0E gesehen) - naechster Versuch in der naechsten Runde.', 'info');
          g.pit = null;
          pitPlatzRaeumen(car);
          return false;
        }
        return true;
      }
      // v2.0.48: Ohne physischen 0x0e/0x0f-Code (Simulation/Pruefstand) weiter ueber Zeit-Fallback auf pk bremsen.
      // Echte Autos (!car.sim) duerfen NICHT am rechten Rand der Hauptschiene halten, wenn sie 0x0e/0x0f verpasst haben:
      // stattdessen sauber abbrechen und in der naechsten Runde erneut die Boxengasse anfahren.
      if (g.tileIndex === pk) {
        if (!p.pkSeit) p.pkSeit = now;
        if (car.sim) {
          if (now - p.pkSeit >= PIT_BOX_FALLBACK_MS) {
            p.phase = 'halt'; p.at = now;
            log(garageLabel(car) + ': bremst in der Boxengasse ab.', 'info');
          }
          return true;
        }
        if (!p.boxGesehen && now - p.pkSeit >= PIT_BOX_FALLBACK_MS * 2.5) {
          log(garageLabel(car) + ': Boxengasse nicht getroffen (kein 0x0E/0x0F) - naechster Versuch in der naechsten Runde.', 'info');
          g.pit = null;
          pitPlatzRaeumen(car);
          return false;
        }
        return true;
      }
      if (pk < 0) return true;
      const nT2 = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) ? currentTrackTiles.length : 0;
      const vorPk1 = nT2 > 1 ? (pk - 1 + nT2) % nT2 : pk;
      const vorPk2b = (nT2 >= 4 && tileTightness(currentTrackTiles[(pk - 2 + nT2) % nT2] && currentTrackTiles[(pk - 2 + nT2) % nT2].type) < 2)
        ? (pk - 2 + nT2) % nT2 : vorPk1;
      if (g.tileIndex !== vorPk1 && g.tileIndex !== vorPk2b && now - p.at > 400) {
        log(garageLabel(car) + ': Boxengasse verpasst - naechster Versuch in der naechsten Runde.', 'info');
        g.pit = null;
        pitPlatzRaeumen(car);
        return false;
      }
      return true;
    }
    if (p.phase === 'einparken') return true;     // die Folge laeuft (randHaltTick)
    if (p.phase === 'rand') {
      // v1.7.76: mit Vorlauf erst am eigenen Platz weiter (dort beginnt die Zeit), bis dahin nur am Rand fahren.
      if (p.vorlauf) {
        if (g.tileIndex !== pk) return true;
        // v1.7.124: seit dem Vorlauf-Teil voll rechts - am Anfang des Boxenteils gleich bremsen, damit es darauf steht.
        p.vorlauf = false; p.phase = 'halt'; p.at = now;
        log(garageLabel(car) + ': am Anfang des Boxenteils, bremst ab.', 'info');
        return true;
      }
      // BIS AN DEN RAND, und erst dann abbremsen - nicht blind nach PIT_RAND_MS. Ein
      // langsames Auto (kleines tempoAnteil) erreicht die Breite erst spaeter; ein
      // schnelles faehrt nach dem Erreichen die restliche Mindestzeit am Rand weiter.
      const seit = now - p.at;
      // v1.4.54: relativ zur verlangten Querlage (PIT_RAND_ORT), sonst waere 0,95 nie erreicht.
      const amRand = (g.querSoll || 0) >= pitRandQuer(p) * PIT_RAND_TARGET;
      const randMin = p.ort === 'rand' ? PIT_RAND_KURZ_MS : randWegMs(PIT_RAND_MS);   // v1.7.124: Querlagen-Box kurz
      if ((seit >= randMin && amRand) || seit >= PIT_RAND_MAX_MS) {
        p.phase = 'halt'; p.at = now;
        log(garageLabel(car) + ': am Rand, bremst ab.', 'info');
      }
      return true;
    }
    if (p.phase === 'halt') {
      // Eine ZEIT, keine Schwelle - siehe PIT_BREMS_MS. Damit ist die Phase beschraenkt, und
      // ein Ghost kann den Boxenplatz nicht dadurch blockieren, dass er nicht ganz stillsteht.
      if (now - p.at >= PIT_BREMS_MS) {
        p.phase = 'stand'; p.at = now;
        npcBoxKlang(car, true);
        // Rammstrafe (v0.9.21): zusaetzlich im Stand.
        const strafe = typeof rammStrafeAbsitzen === 'function' ? rammStrafeAbsitzen(car) : 0;
        if (strafe > 0) p.laenge += strafe * 1000;
        log(garageLabel(car) + ': steht in der Box, ' + (p.laenge / 1000).toFixed(1)
            + ' s' + (strafe > 0 ? ' (davon ' + strafe + ' s Strafe)' : '') + '.', 'info');
      }
      return true;
    }
    if (p.phase === 'stand') {
      // v2.0.58: Kein Stehenbleiben mitten auf der Hauptbahn! Verlaesst ein echtes Auto die
      // Carrera-Hybrid-Boxenbucht vorzeitig auf eine normale Bahnkachel (z. B. 0x02), nicht mitten
      // auf der Strecke weiter parken, sondern geordnet und gedaempft weiterfahren.
      if (p.ort === 'boxengasse' && !car.sim) {
        const codeS = car.tileCode;
        const aufHauptbahn = codeS !== undefined && codeS !== null && codeS !== 0xff
          && codeS !== TILE_OFFTRACK && !(typeof isBoxCode === 'function' && isBoxCode(codeS));
        if (aufHauptbahn) {
          if (!p.standVerlassenSeit) p.standVerlassenSeit = now;
          if (now - p.standVerlassenSeit >= PIT_BOX_STAND_VERLASSEN_MS) {
            const gestandenMs = now - (p.at || now);
            npcBoxKlang(car, false);
            g.unparkAt = now;
            g.boxExitBis = now + PIT_BOX_EXIT_NPC_MS;
            g.iTerm = 0;
            if (gestandenMs >= 1500) {
              p.phase = 'raus'; p.at = now;
              npcBoxDienst(car, p.plan);
              const willE = reifenPassend();
              const neuMixE = (p.plan && p.plan.zielMischung) ? p.plan.zielMischung : (willE === 'regen' ? 'regen' : 'mittel');
              if (g.reifen !== willE || g.npcMischung !== neuMixE) {
                g.reifen = willE;
                if (willE === 'regen') g.npcMischung = 'regen';
                ghostOberflaecheSetzen(car);
              }
              log(garageLabel(car) + ': hat Boxenbucht nach ' + (gestandenMs / 1000).toFixed(1)
                  + ' s verlassen – faehrt gedaempft weiter (kein Halt auf der Bahn).', 'info');
              return true;
            }
            log(garageLabel(car) + ': aus Boxenbucht gerollt (0x' + codeS.toString(16).padStart(2, '0')
                + ') – kein Halt auf der Hauptbahn, naechster Versuch in der naechsten Runde.', 'info');
            g.pit = null;
            pitPlatzRaeumen(car);
            return false;
          }
        } else {
          p.standVerlassenSeit = 0;
        }
      }
      if (now - p.at >= p.laenge) {
        p.phase = 'raus'; p.at = now;
        if (p.ort === 'rand' && pitLinksKurveVoraus(g, p)) p.lrAt = now;   // v1.8.13: Linkskurve nach dem Boxenteil: Links-Rechts-Impuls
        npcBoxKlang(car, false);
        // v1.2.4: Ausparken wie das Safety Car (scAus, mit dem Gasfaktor), ohne Halt in das normale Fahren.
        // v1.2.67: beim Querlagen-Tankort heraus ueber die Querlage (pitQuer blendet in PIT_RAUS_MS aus).
        // v2.0.43: in der Carrera Hybrid Boxengasse ebenfalls direkt vorwaerts heraus ohne Safety-Car-Lenkskript.
        if (p.ort !== 'rand' && p.ort !== 'boxengasse') {
          randHaltStarten(car, { phase: 'skript', quer: 0, skript: scAusSkript(), anpassMs: 0, vonDrive: 0, weiter: true,
            fertig: (c) => { if (c.ghost) { c.ghost.pit = null; } pitPlatzRaeumen(c); if (c.ghost) pitFaelligZiehen(c.ghost); } });
        }
        // ---- DIE REIFEN KOMMEN AM ENDE DER STANDZEIT DRAUF -------------------------
        //
        // Am ENDE und nicht am Anfang: die Standzeit IST die Arbeit, und ein Auto, das mit
        // den neuen Reifen schon dasteht, waehrend die Uhr noch laeuft, haette den Stopp
        // umsonst gemacht.
        //
        // Und NACH DEM AKTUELLEN WETTER, nicht nach dem Grund des Stopps: wer bei Regen
        // planmaessig hereinkommt, faehrt trotzdem auf Regenreifen hinaus - eine Mannschaft,
        // die bei laufendem Regen Slicks aufzieht, weil der Stopp anders begruendet war,
        // gibt es nicht. Damit erledigt ein Planstopp den Reifenwechsel gleich mit, und der
        // Ghost braucht nicht zweimal herein.
        npcBoxDienst(car, p.plan);   // v1.8.105 / v2.0.43: geplante Tankmenge, neue Reifenmischung
        const will = reifenPassend();
        const neuMix = (p.plan && p.plan.zielMischung) ? p.plan.zielMischung : (will === 'regen' ? 'regen' : 'mittel');
        if (g.reifen !== will || g.npcMischung !== neuMix) {
          if (g.reifen !== will) log(garageLabel(car) + ': ' + reifenName(will) + 'reifen aufgezogen.', 'info');
          g.reifen = will;
          if (will === 'regen') g.npcMischung = 'regen';
          // Die Oberflaeche gleich mit, nicht erst im naechsten Takt: der Regler liest sie
          // im selben Durchlauf weiter unten.
          ghostOberflaecheSetzen(car);
        }
        // Die vorhandene Anfahrrampe uebernimmt: sie faehrt das Ziel ueber 2,5 s hoch und hat
        // den Leseschwellen-Boden schon eingebaut. Ein eigener Hochlauf waere ein zweiter Ort
        // fuer dieselbe Rampe.
        g.unparkAt = now;
        if (p.ort === 'boxengasse') g.boxExitBis = now + PIT_BOX_EXIT_NPC_MS;
        g.iTerm = 0;
        log(garageLabel(car) + ': f\u00e4hrt aus der Box.', 'info');
      }
      return true;
    }
    // 'raus': die Ausparkfolge (randHalt 'skript', weiter) raeumt den Stopp in ihrem fertig(). Rueckfall, falls sie
    // nicht laeuft: nach PIT_RAUS_MS wie bisher.
    if (!g.randHalt && now - p.at >= PIT_RAUS_MS) {
      g.pit = null;
      pitPlatzRaeumen(car);
      pitFaelligZiehen(g);
    }
    return true;
  }
  // v2.0.43: Fahren NPCs in die physische Carrera Hybrid Boxengasse?
  // Standardmaessig AN, sobald eine Boxengasse eingebaut (TILE_TYPE.PIT) oder als Boxen-Option gewaehlt ist -
  // ausser der Nutzer schaltet NPC-Boxenstopps (#ghost-pit) oder #ghost-pit-boxengasse im NPC-Menue ab.
  function npcBoxengasseAktiv() {
    if (!ghostCfg.pitAn) return false;
    const s = $('ghost-pit-ort');
    if (s && s.value === 'boxengasse') return true;
    if (ghostCfg.pitBoxengasse === false) return false;
    try { if (typeof VF !== 'undefined' && VF && VF.aktiv) return false; } catch (e) { /* egal */ }
    const mitBox = (typeof trackHatBoxengasse === 'function' && trackHatBoxengasse())
                || (typeof pitTrigger === 'string' && pitTrigger === 'boxengasse');
    return trackMode === 'on' && mitBox;
  }
  function npcTankort() {
    if (npcBoxengasseAktiv()) return 'boxengasse';
    const s = $('ghost-pit-ort');
    return s && s.value === 'rand' ? 'rand' : 'folge';
  }
  // Nicht-pittende NPCs auf der Boxengassen-Kachel links halten, damit sie nicht versehentlich rechts abbiegen.
  // v2.0.58: Die Vorgaenger-Kachel (bi - 1) nur dann links halten, wenn sie eine Gerade ist (tileTightness === 0) -
  // niemals in einer Rechtskurve oder Haarnadel direkt vor der Boxengasse nach links zwingen!
  function pitBoxengasseMeiden(car) {
    if (!npcBoxengasseAktiv() || !car || !car.ghost) return false;
    // v2.1.29: mit eigenem Boxenstopp nur auf der Anfahrt, und nur an fremden Boxen vorbei.
    const p = car.ghost.pit, ziel = p && p.phase === 'anfahrt' && p.ort === 'boxengasse' ? pitKachelFuer(p.platz) : -1;
    if (p && ziel < 0) return false;
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3 || car.ghost.tileIndex === null || car.ghost.tileIndex === undefined) return false;
    const boxen = pitBoxIndizes();
    if (!boxen.length) return typeof isCarreraBoxCode === 'function' && isCarreraBoxCode(car.tileCode);
    const n = tiles.length;
    return boxen.some((bi) => {
      if (bi === ziel) return false;
      if (car.ghost.tileIndex === bi) return true;
      const vor = (bi - 1 + n) % n;
      return car.ghost.tileIndex === vor && tiles[vor] && tileTightness(tiles[vor].type) === 0;
    });
  }
  // v1.3.123: maximale NPC-Querlage (Optionen -> NPCs). BESTELLT: "Bei allen NPC-Linien ca. 5 %
  // der Aussenseite begrenzen ... das Firmware-Update erlaubt den NPCs weit aussen zu fahren,
  // sodass sie nun oefter abfliegen." Anteil der bisherigen Linie auf der AUSSENSEITE.
  // v1.3.127: Vorgabe auf 90 % gestellt ("90 % Raum zum Aussenkantenrand").
  // v1.3.132: 1.3.123 skalierte die ganze Linie, also auch die INNENSEITE (Scheitel) - die bleibt jetzt
  // voll (npcQuerBegrenzen). Der Wert steht in ghostCfg.npcQuer (kein DOM-Lesen im Takt).
  function npcQuerFaktor() { return ghostCfg.npcQuer; }
  if ($('npc-querlage')) {
    const el = $('npc-querlage');
    const setzen = () => {
      const v = +el.value;
      ghostCfg.npcQuer = (v >= 0.5 && v <= 1) ? v : 0.9;
    };
    el.addEventListener('change', () => {
      setzen();
      try { ghostLineCacheLeeren(); } catch (e) { /* egal */ }
      if (typeof getLineModel === 'function' && getLineModel() === 'neon4') {
        try { refreshTrackPreview(); } catch (e) { /* Editor nicht im Dokument */ }
        try { linemodellKarteZeichnen(); } catch (e) { /* Karte nicht im Dokument */ }
      }
    });
    setzen();
  }
  // Die Kurvenseite an der Stelle des Autos, STETIG (-1 links ... +1 rechts): auf Kurventeilen deren
  // Richtung, auf Geraden (auch Engstelle, Box) linear von der Kurve davor zur Kurve danach. Stetig,
  // weil ein Sprung der Seite mitten auf der Geraden die Linie um 10 % springen liesse (Selbsttest
  // "Ideallinie stetig"); so wirkt die Begrenzung dort, wo die Seite wechselt, gar nicht. Stossen zwei
  // gegensinnige Kurven aneinander (S, z. B. Haarnadel rechts + links), laeuft die Seite in der
  // Teilhaelfte zur Fuge auf 0. Je Teil Anfangs-, Mitten- und Endwert, einmal je Strecke gebaut (wie
  // lineCache, Schluessel = Teile-Array).
  const npcSeiteCache = { tiles: null, n: 0, an: null, mi: null, ab: null };
  function npcSeiteBauen(tiles, n) {
    const an = new Float32Array(n), mi = new Float32Array(n), ab = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = ghostTurnOf(tiles[i].type);
      if (w) {
        mi[i] = w;
        an[i] = ghostTurnOf(tiles[(i - 1 + n) % n].type) === -w ? 0 : w;
        ab[i] = ghostTurnOf(tiles[(i + 1) % n].type) === -w ? 0 : w;
        continue;
      }
      let db = 1, df = 1;
      while (db < n && !ghostTurnOf(tiles[(i - db + n) % n].type)) db++;
      while (df < n && !ghostTurnOf(tiles[(i + df) % n].type)) df++;
      if (db >= n) continue;                          // keine einzige Kurve: Seite 0
      const va = ghostTurnOf(tiles[(i - db + n) % n].type), vb = ghostTurnOf(tiles[(i + df) % n].type);
      const L = db + df - 1, pos = db - 1;
      an[i] = va + (vb - va) * pos / L;
      ab[i] = va + (vb - va) * (pos + 1) / L;
      mi[i] = (an[i] + ab[i]) / 2;
    }
    const c = npcSeiteCache;
    c.tiles = tiles; c.n = n; c.an = an; c.mi = mi; c.ab = ab;
  }
  function npcKurvenSeite(k, ph) {
    const tiles = currentTrackTiles, n = tiles ? tiles.length : 0;
    if (!n || k === null || k === undefined) return 0;
    if (npcSeiteCache.tiles !== tiles || npcSeiteCache.n !== n) npcSeiteBauen(tiles, n);
    const c = npcSeiteCache, i = ((k % n) + n) % n, p = ph || 0;
    return p < 0.5 ? c.an[i] + (c.mi[i] - c.an[i]) * 2 * p : c.mi[i] + (c.ab[i] - c.mi[i]) * (2 * p - 1);
  }
  // Querlage v (rechts positiv) auf der Aussenseite der Kurve auf ghostCfg.npcQuer begrenzen, innen voll.
  // Ohne Ort die gerade gemeldete Kachel. Im Takt: keine Allokation, kein DOM.
  // v1.4.54: auch die INNENSEITE nicht ganz bis an die Kante. GEMELDET (1.4.53, 1 Spieler + 1 NPC): "NPC flog ab."
  // Gemessen (headless, Vorgabe innen3, Kippwert-Deckel 1): die Linie liegt in Kurven auf bis zu 17 % der Runde
  // bei Querlage 1,0 innen, also an der Innenkante (Querlage 1,0 = Rand, wie PIT_RAND). Ein kleiner Ueberschwinger
  // des Bordreglers und der Sensor liest innen neben der Bahn. Jetzt hoechstens NPC_INNEN_MAX, gewichtet mit der
  // stetigen Kurvenseite wie die Aussenseite (bei Seite 0 keine Grenze, also auch hier kein Sprung).
  const NPC_INNEN_MAX = 0.95;
  function npcQuerBegrenzen(car, v, ph) {
    if (!v) return v;
    const f = ghostCfg.npcQuer;
    const g = car && car.ghost;
    let seite = 0;
    if (g && g.tileIndex !== null && g.tileIndex !== undefined) {
      seite = npcKurvenSeite(g.tileIndex, ph === undefined ? ghostTilePhase(car) : ph);
    } else if (car) seite = ghostTurnOf(car.tileCode);
    const s = Math.min(1, Math.abs(seite));
    if (v * seite > 0) {
      const max = 1 - (1 - NPC_INNEN_MAX) * s;
      return v > max ? max : (v < -max ? -max : v);
    }
    if (!(f < 1) || !(v * seite < 0)) return v;
    const aussenSk = 1 - (1 - f) * s;
    // Neon 4 optimiert bereits im asymmetrischen Aussenkorridor: hier klemmen statt doppelt skalieren.
    if (typeof getLineModel === 'function' && getLineModel() === 'neon4') {
      return v > aussenSk ? aussenSk : (v < -aussenSk ? -aussenSk : v);
    }
    return v * aussenSk;
  }
  function npcBoxStehen(car) {
    const p = car.ghost && car.ghost.pit;
    if (!p) return;
    p.phase = 'stand'; p.at = rennZeitJetzt();
    const strafe = typeof rammStrafeAbsitzen === 'function' ? rammStrafeAbsitzen(car) : 0;
    if (strafe > 0) p.laenge += strafe * 1000;
    npcBoxKlang(car, true);
    log(garageLabel(car) + ': steht in der Box, ' + (p.laenge / 1000).toFixed(1)
        + ' s' + (strafe > 0 ? ' (davon ' + strafe + ' s Strafe)' : '') + (p.plan && p.plan.klemmt ? ', eine Radmutter klemmt' : '') + '.', 'info');
    if (p.plan && p.plan.klemmt) showHudToast(garageLabel(car) + ': ' + t('Radmutter klemmt'));
  }
  // v1.2.4 BESTELLT: "Es soll dann auch der Sound abgespielt werden von den Ratschen beim NPC-Boxenstopp." Die Ratsche
  // (pit_repair.ogg) als Schleife, solange der NPC steht, auf seiner Stereoseite.
  function npcBoxKlang(car, an) {
    if (typeof setPitLoopFuer !== 'function' || !car || !car.device) return;
    const pan = typeof ghostStimmePan === 'function' ? ghostStimmePan(car) : 0, id = 'npc:' + car.device.id;
    // v2.1.6 BESTELLT (28.12.2026): "nur realistische Sounds, die man auf einer echten Rennstrecke erwarten würde". Der ganze Stopp nach
    // seinem Plan: anheben, Räder, tanken, ablassen beim Losfahren (80j). Ohne die Aufnahmen bleibt die Ratsche.
    const p = car.ghost && car.ghost.pit, plan = p && p.plan, s = Math.max(1, (p && p.laenge || 5000) / 1000);
    if (boxNpc(id, !!an, { seite: pan, laut: 0.55, dauer: s, bisEnde: true, reifenS: !plan || plan.reifenWechsel !== false ? Math.min(plan && plan.reifenS > 0 ? plan.reifenS : PIT_TYRE_CHANGE_S, s * 0.95) : 0, tankS: plan ? Math.min(s * 0.95, (plan.nachfuellPct || 0) / PIT_FUEL_PER_SEC) : 0 }) && an) return;
    setPitLoopFuer(id, 'repair', !!an, pan);
  }

  let finishSeiteZaehler = 0;
  // ---- WIE VIELE AUTOS UEBERHAUPT AUSROLLEN ---------------------------------------
  //
  // GEMELDET: "Ende des Rennens Ghosts anhalten: nicht der Platz soll bestimmen, wie weit
  // die Autos vorm Anhalten am Rand rollen, sondern die Reihenfolge, mit der sie Start/Ziel
  // passieren."
  //
  // Die Staffel rechnet feld - 1 - platz, damit der LETZTE auf 0 herauskommt. "feld" war
  // die Zahl ALLER Ghosts in der Garage - auch der stehenden, die gar nicht mehr rollen.
  // Bei fuenf Autos, von denen zwei abgeflogen sind, bekam der erste Ueberfahrende damit
  // 4 Kacheln statt 2: die zwei Stehenden waren im Nenner, aber nicht auf der Bahn.
  //
  // Hier steht deshalb, wie viele wirklich auslaufen. Gesetzt wird es in dem Moment, in dem
  // die Zielflagge faellt - da ist bekannt, wer noch faehrt.
  let finishRollFeld = 0;
  function finishSeitenZaehlerZuruecksetzen(rollende) {
    finishSeiteZaehler = 0;
    finishRollFeld = rollende === undefined ? 0 : rollende;
  }

  function finishGhost(car) {
    const g = car.ghost;
    if (!g) { stopGhost(car); return; }
    if (g.finish) return;           // laeuft schon, nicht neu anstossen
    // Wer einlaeuft, pittet nicht mehr. ghostTick() steigt bei g.finish frueh aus, pitTick()
    // laeuft also nie wieder - ein Stopp, der hier stehen bleibt, wird nie beendet und haelt
    // den Boxenplatz fuer alle folgenden Rennen besetzt.
    if (g.pit) {
      g.pit = null;
      pitPlatzRaeumen(car);
    }
    // ---- DIE STAFFEL HAENGT AN DER UEBERFAHRT, NICHT AM PLATZ -------------------
    //
    // Wer NICHT mehr rollt - ein abgeflogenes oder stehendes Auto -, nimmt keinen Platz in
    // der Staffel. Vorher tat er es: am Rennende laeuft garage.forEach in GARAGENreihenfolge
    // und ruft finishGhost fuer jeden, der nicht auslaeuft. Diese Autos bekamen also die
    // vorderen Staffelplaetze, und das erste wirklich ueberfahrende Auto fand sie belegt
    // vor. Die Reihenfolge am Rand war damit die der Garage und nicht die der Ziellinie.
    //
    // Jetzt zaehlt nur, wer wirklich faehrt. Ein stehendes Auto rollt null Kacheln - es
    // steht ja schon, und eine Staffel fuer ein stehendes Auto ist eine Zahl ohne Wirkung.
    const rollt = !car.parked;
    const platz = rollt ? finishSeiteZaehler++ : -1;
    // Der Nenner ist die Zahl der WIRKLICH auslaufenden Autos, gesetzt beim Fallen der
    // Zielflagge. Faellt sie weg (freies Fahren, Abbruch), zaehlen wieder alle Ghosts -
    // dann ist die alte Rechnung die einzige verfuegbare und immer noch besser als keine.
    // ---- ZURUECK IN DIE STARTAUFSTELLUNG (v1.0.33) --------------------------------
    // BESTELLT: "Nach Rennende sollen die Autos zurueck in die Startformation fahren", in
    // der Reihenfolge "Nach Zieleinlauf". Wer ueber die Linie kommt, faehrt im Aufstelltempo
    // eine Runde bis zu seinem Startplatz: Platz = Zahl der Fahrerautos + Einlaufplatz (die
    // vorderen Plaetze bleiben fuer die Menschen frei - sie parken selbst). Dieselbe Fahrt wie
    // die automatische Aufstellung (aufstellTempo, Seite, gerade ziehen, Lenkimpuls).
    // Nur auf der Bahn mit Strecke und nur fuer fahrende NPCs; sonst wie bisher ausrollen.
    const nStr = currentTrackTiles ? currentTrackTiles.length : 0;
    // v1.1.3: nur nach einem Rennen. Der Knopf "NPCs anhalten" schickte sie sonst auf eine Runde.
    if (rollt && g.running && trackMode === 'on' && nStr >= 3 && car.role === 'ghost' && raceState === 'finished') {
      const menschen = [playerCar].concat((typeof zusatzAktiv === 'function' ? zusatzAktiv() : []).map((z) => z.car))
        .filter((c) => c && c.device).length;
      const pl = menschen + platz;
      g.auslauf = false;
      g.aufstellZiel = aufstellZielKachel(pl, nStr);
      g.aufstellPlatz = pl;
      g.gridPos = pl;                       // Seite der Querlage (formationOffset)
      g.aufstellSeit = rennZeitJetzt();
      g.aufstellAb = 0;
      g.startGesehen = true;                // steht gerade auf Start/Ziel
      g.aufstellBis = rennZeitJetzt() + AUFSTELLEN_MAX_MS;
      g.nachZiel = true;
      log(garageLabel(car) + ': faehrt zurueck auf Startplatz ' + (pl + 1) + '.', 'info');
      return;
    }
    const feld = finishRollFeld > 0
      ? finishRollFeld
      : garage.filter((c) => c.ghost && c.role === 'ghost').length;
    const kacheln = platz < 0
      ? 0
      : Math.max(0, Math.min(FINISH_KACHELN_MAX, feld - 1 - platz));
    // v0.9.59 (D7): abwechselnd maximal weit links und rechts statt alle links. Vorher
    // rollten alle an denselben Rand und fuhren bei mehr als zwei Autos aufeinander auf.
    // Die Seite kommt aus der Startaufstellung (g.seite: ungerader Platz links, gerader
    // rechts - dieselbe Konvention wie formationOffset); ein Auto ohne Aufstellplatz nimmt
    // die Seite seines Einlaufs (Finish-Reihenfolge), damit die Reihe trotzdem abwechselt.
    // Mit der Kachelstaffel darunter sind zwei gleiche Seiten nie direkte Nachbarn, und die
    // Autos parken weiter auseinander.
    // v0.9.87: nach EINLAUFREIHENFOLGE, nicht nach Startseite - zwei Autos, die direkt
    // nacheinander ankamen, konnten sonst dieselbe Seite haben und aufeinander auffahren.
    const seite = platz >= 0 ? (platz % 2 ? -1 : 1) : (g.seite || 1);
    g.finish = { phase: 'roll', at: rennZeitJetzt(),
                 seite,
                 kacheln,
                 // Der Zaehlerstand beim Einlauf. Byte 11 laeuft ueber, deshalb wird die
                 // Differenz mit & 0xff gerechnet und nicht als Subtraktion zweier Zahlen.
                 kachelStart: car.tileCount === null || car.tileCount === undefined
                   ? null : car.tileCount };
    log(garageLabel(car) + ': rollt ' + kacheln
        + (kacheln === 1 ? ' Kachel' : ' Kacheln') + ' aus und h\u00e4lt ' + (seite < 0 ? 'links' : 'rechts')
        + ' am Rand.',
        'info');
  }

  // Ein Takt der Sequenz. Laeuft im gewohnten Zeitgeber des Ghosts und schreibt die Bytes
  // direkt, nicht durch die Physik: ein Parkmanoever ueber zwei Sekunden braucht kein
  // Fahrzeugmodell, und der Tempo-Regler wuerde bei Ziel 0 nur dagegenarbeiten.
  function ghostFinishTick(car) {
    const g = car.ghost, f = g.finish, now = rennZeitJetzt();
    // ---- VERAENDERLICH, UND ZWAR NOTWENDIG ---------------------------------------
    //
    // Hier stand `const seit`. Seit die Rollphase in dieselben Takt in die Bremsphase
    // DURCHFAELLT, ist das ein Fehler: `seit` traegt dann noch die Dauer der Rollphase,
    // also mindestens FINISH_ROLL_MS_MIN = 700 ms - und die Bremsphase prueft
    // `seit >= FINISH_BRAKE_MS` (450) und schaltet sofort weiter.
    //
    // Gemessen hatte die Bremsphase damit NULL Takte: die Phasenfolge war roll -> blink,
    // und das Auto bekam nie einen Bremsbefehl. Auf dem Teppich heisst das: es rollt und
    // blinkt, aber es bremst nicht.
    //
    // Also wird `seit` beim Phasenwechsel mitgesetzt. Eine Uhr, die nach dem Umschalten
    // noch die alte Phase misst, ist keine Uhr fuer die neue.
    let seit = now - f.at;
    const bit = trackModeBit();
    // Die Seite gilt in BEIDEN Fahrphasen. Nur in der Rollphase zu lenken waere ein
    // halber Versatz: die Bremsphase ist die, in der das Auto noch rund einen halben Meter
    // zurueckliegt, und ein Sprung der Lenkung auf null mitten im Bremsen ist der Ruck, den
    // die Ratenbegrenzung sonst ueberall vermeidet.
    const seiteAus = (f.seite || 0) * FINISH_RAND;
    if (f.phase === 'roll') {
      // ---- ZWEI AUSGAENGE, und der zweite ist der Rueckfall -------------------------
      //
      // Gezaehlt werden KACHELWECHSEL: das ist der Abstand, den die Staffel meint, und er
      // haengt nicht am Tempo. Die Zeitgrenze bleibt daneben, weil ein Auto unter der
      // Leseschwelle 0x00 meldet und dann keine Kacheln mehr zaehlt - ohne sie wuerde es
      // endlos rollen.
      const gefahren = (f.kachelStart === null || car.tileCount === null
                        || car.tileCount === undefined)
        ? null
        : ((car.tileCount - f.kachelStart) & 0xff);
      const weit = gefahren !== null && gefahren >= (f.kacheln || 0);
      // Wer null Kacheln rollen soll, ist sofort weit genug - das ist derselbe Fall und
      // braucht keine eigene Zeile. Der erste Anlauf hatte eine, und sie kehrte zurueck
      // OHNE einen Befehl zu schreiben: das Auto haette in diesem Takt keinen Lenkwert
      // bekommen, also nicht an den Rand gezogen. Der Selbsttest hat es als
      // "steerRoll ist null" gemeldet.
      // ZWEI BEDINGUNGEN, und die Zeit ist die neue: die Kacheln sagen, WIE WEIT laengs
      // gerollt wird, die Mindestzeit gibt dem Ausschwenken seine Dauer. Wer null Kacheln
      // rollt, wartet trotzdem FINISH_ROLL_MS_MIN - sonst haelt er in der Mitte.
      const lang = seit >= FINISH_ROLL_MS_MIN;
      if ((lang && (weit || (f.kacheln || 0) === 0)) || seit >= FINISH_ROLL_MS_MAX) {
        f.phase = 'brake'; f.at = now; seit = 0;
        if (!weit && (f.kacheln || 0) > 0) {
          log(garageLabel(car) + ': Kachelzaehler stand, bremst nach Zeit.', 'info');
        }
        // NICHT ZURUECKKEHREN, sondern durchfallen: die Bremsphase gilt ab diesem Takt,
        // und sie schreibt die Seite mit. Ein Takt ohne Befehl ist ein Takt, in dem das
        // Auto den letzten weiterfaehrt - beim Anhalten also einen mit Gas.
      } else {
        writeToCar(car, seiteAus, 0, bit | LIGHT_HEAD);
        return;
      }
    }
    if (f.phase === 'brake') {
      // ACHTUNG AUF DIE REIHENFOLGE: writeToCar(car, STEER, THROTTLE, ...). Beim ersten
      // Anlauf stand die Seite im Gas-Platz - die Autos waeren am Rennende losgefahren
      // statt zur Seite zu ziehen. Die alte Zeile schrieb zwei Nullen und verriet die
      // Reihenfolge deshalb nicht.
      if (seit >= FINISH_BRAKE_MS) { f.phase = 'blink'; f.at = now; return; }
      writeToCar(car, seiteAus, 0, bit | LIGHT_HEAD | LIGHT_BRAKE);
      return;
    }
    // Dreimal blinken. Ein Blinken ist AN und AUS, also zaehlt der Schritt Halbphasen und
    // die Grenze steht auf dem Doppelten - hier faellt man sonst um den Faktor zwei daneben.
    const schritt = Math.floor(seit / FINISH_BLINK_MS);
    if (schritt >= FINISH_BLINKS * 2) {
      g.finish = null;
      stopGhost(car);               // Zeitgeber aus, Standlicht an
      return;
    }
    // MIT AUS ANFANGEN. Die zwei Phasen davor hatten das Standlicht durchgehend an; ein
    // Blinken, das mit AN beginnt, hat seinen ersten Blitz also unsichtbar an das Standlicht
    // angeklebt - man sieht zwei und zaehlt drei. Ungerade = an ergibt bei sechs Halbphasen
    // genau drei sichtbare Blitze.
    writeToCar(car, 0, 0, bit | (schritt % 2 === 1 ? LIGHT_HEAD : 0));
  }

  function unparkCar(car, why) {
    if (typeof evoAutoZurueckgestellt === 'function' && typeof evoOwnsCar === 'function' && evoOwnsCar(car)) {
      evoAutoZurueckgestellt(why);
    }
    if (!car.parked) return;
    car.parked = null;
    if (car.ghost) {
      car.ghost.cutOut = false; car.ghost.offSince = 0;
      car.ghost.recoverUntil = 0; car.ghost.recoverStuckSince = 0;
      car.ghost.unparkAt = rennZeitJetzt();
      // ---- DIE GNADE GILT AUCH HIER, und das war die gemeldete Luecke ------------------
      //
      // Sie wurde bisher NUR beim Start eines Ghosts erteilt. Wer ein abgeflogenes Auto
      // zuruecksetzt und schuettelt, bekam sie nicht - und damit lief genau der Kreis, gegen
      // den sie gebaut ist:
      //
      //   entparkt  ->  Anfahrrampe von 0  ->  nach 900 ms noch fast im Stand
      //             ->  kein Muster gelesen, 0x00 steht, Kachelzaehler steht
      //             ->  Abgang bestaetigt  ->  parkt wieder
      //
      // Gemeldet mit genau diesem Verlauf: "Ich habe es zurueckgestellt, es hat kurz gelenkt
      // und dann wieder geblinkt." Die Bestaetigung braucht 900 ms, die Rampe 2500 - der
      // Halt kam also immer, bevor das Auto eine Gelegenheit hatte, sich zu widerlegen.
      //
      // DIESELBE Zahl wie beim Start, weil es dieselbe Lage ist: das Auto ist gerade von
      // Hand hingestellt worden.
      car.ghost.gnadeBis = rennZeitJetzt() + GHOST_START_GNADE_MS;
      // Den I-Anteil loeschen. Er ist waehrend des Stillstands nicht gewachsen (geparkt wird
      // ghostSpeedControl nicht gerufen), aber der Wert VOR dem Abflug steht noch da - und
      // der gehoert zu einem Tempo, das dieses Auto gerade nicht hat. Mit ihm wuerde die
      // Anfahrrampe umgangen.
      car.ghost.iTerm = 0;
      if (car.role === 'online' && typeof eoEntparkt === 'function') eoEntparkt(car, rennZeitJetzt());   // v1.9.32
    }
    log(garageLabel(car) + ': ' + why + ', f\u00e4hrt weiter.', 'info');
    showHudToast(garageLabel(car).toUpperCase() + ' F\u00c4HRT');
  }

  // ---- Gelbe Flagge: eine Sekunde halten ----
  //
  // Sie ist die folgenreichste Taste im Cockpit - sie bremst JEDES Auto auf 40 km/h - und
  // X liegt neben allem anderen. Ein Fehltipper mitten in einer Runde ist teuer. Und die
  // Taste war doppelt belegt: derselbe kurze Druck hiess je nach Zustand "Gelb" oder
  // "Anfahrt starten".
  //
  // Eine Sekunde halten macht aus einem Versehen eine Absicht. Der Ladebalken laeuft im
  // Knopf selbst, damit die Rueckmeldung dort ist, wo die Wirkung angeschrieben steht -
  // und nicht in einer Meldezeile, auf die man beim Fahren nicht sieht.
  const FLAG_HOLD_MS = 1000;
  const FLAG_HOLD_TICK_MS = 40;
  let flagHoldStart = null;
  let flagHoldTimer = null;

  // ZEITGEBER und nicht requestAnimationFrame. Erster Versuch war rAF, und der zaehlte
  // nicht: rAF wird vom Browser angehalten, solange die Seite nicht gezeichnet wird
  // (verdeckt, minimiert, Hintergrundtab). Gemessen blieb der Balken bei 0,0 % stehen und
  // die Flagge loeste nie aus.
  //
  // Dieselbe Falle ist in physicsStep() schon aufgeschrieben, mit demselben Schluss - dort
  // haette sie ein Auto weiterfahren lassen, waehrend die Physik stand. Eine Geste, deren
  // Fortschritt an der Bildrate haengt, ist keine Zeitmessung.
  function flagHoldPaint() {
    const b = $('race-act-flag');
    if (!b) return;
    if (flagHoldStart === null) { b.style.removeProperty('--hold'); return; }
    const p = Math.min(1, (rennZeitJetzt() - flagHoldStart) / FLAG_HOLD_MS);
    b.style.setProperty('--hold', (p * 100).toFixed(1) + '%');
    if (p >= 1) flagHoldRelease(true);
  }

  function flagHoldPress() {
    if (flagHoldStart !== null) return;          // schon am Halten
    if (flagState === 'restart') return;         // die Ampel laeuft, nichts umschalten
    flagHoldStart = rennZeitJetzt();
    flagHoldPaint();
    flagHoldTimer = setInterval(flagHoldPaint, FLAG_HOLD_TICK_MS);
  }

  // ausgeloest = true heisst: die Sekunde ist voll. Sonst wurde zu frueh losgelassen, und
  // dann passiert ausdruecklich NICHTS - ein halber Druck darf keine halbe Wirkung haben.
  function flagHoldRelease(ausgeloest) {
    if (flagHoldStart === null) return;
    flagHoldStart = null;
    if (flagHoldTimer !== null) { clearInterval(flagHoldTimer); flagHoldTimer = null; }
    const b = $('race-act-flag');
    if (b) b.style.removeProperty('--hold');
    if (!ausgeloest) return;
    if (flagState === 'green') setFlag('yellow');
    else if (flagState === 'yellow') yellowRestart();
  }

  // ---- Was die Waehltaste bedeutet, entscheidet der SCHIRM ---------------------------
  //
  // Auf dem Cockpitschirm laedt sie die gelbe Flagge, auf jedem anderen waehlt sie dort und
  // die Flagge gibt es nicht. Eine Regel, die man in einem Satz sagen kann - und ablesbar an
  // dem Schirm, in den man ohnehin sieht.
  //
  // ALS EIGENE FUNKTION und nicht als Block in pollGamepad, damit eine Pruefung genau diese
  // Logik fahren kann statt einer nachgebauten zweiten Fassung. Die Vorlaeufer-Fassung stand
  // im Gamepad-Zweig, und der Test aus dem Plan ("X waehlt, und die Flagge laedt dabei
  // nicht") ist deshalb nie gebaut worden: es gab nichts, was man haette aufrufen koennen.
  // Der Prueffstand rief stattdessen pitScreenSelect() direkt - also am Entscheidungsweg
  // vorbei, und damit haette er den gemeldeten Fehler auch dann nicht gesehen, wenn es ihn
  // gegeben haette. Es gab ihn.
  //
  // Sie liest die GEBUNDENE Flaggenaktion und nicht fest Knopf 0. Wer die Flagge auf Dreieck
  // legt, waehlt dann mit Dreieck - ein fest verdrahteter Knopf 0 waere eine zweite
  // Bedeutung auf einer Taste, die das Schaubild als "nicht belegt" zeigt.
  //
  // UND AUSDRUECKLICH KEINE UNTERSCHEIDUNG NACH HALTEDAUER. Genau das war bis v0.5.1 gebaut
  // - Quadrat trug Runterschalten UND die Flagge - und ist als Fehler zurueckgenommen
  // worden. Der Ladebalken startet auf den anderen Schirmen gar nicht erst, statt bei 40
  // Prozent stehenzubleiben.
  let padKreuzSeit = null;
  function flagTasteTick(flagNow) {
    // ALLERERSTE STUFE: ist das Autos-in-Position-Fenster offen (70-race.js), startet dieselbe
    // Taste das Rennen (X statt Touch). Alles dahinter bleibt unberuehrt.
    if (typeof raceGridOffen === 'function' && raceGridOffen()) {
      if (flagNow && !prevYellowFlag) raceGridBestaetigen();
      prevYellowFlag = flagNow;
      return;
    }
    // ALLERERSTE STUFE: ist das Info-Popup offen (98c-opt-info.js), schliesst dieselbe
    // Taste nur IHN - alles dahinter (Menuenavigation, Cockpit-Schirm, gelbe Flagge)
    // bleibt unberuehrt, waehrend ein Modal offen ist.
    if (optInfoOffen()) {
      if (flagNow && !prevYellowFlag) optInfoSchliessen();
      prevYellowFlag = flagNow;
      return;
    }
    // NEUE STUFE (Phase 13): auf dem Optionen-Tab bestaetigt/waehlt dieselbe
    // Taste die fokussierte Zeile der Menuenavigation an - noch vor der Frage, welcher
    // Cockpit-Schirm gerade offen ist (der ist dann ohnehin nicht der aktive Tab).
    if (menuNavActive()) {
      if (flagNow && !prevYellowFlag) menuNavActivate();
    } else if (cockpitScreenIst().id !== 'main'
        && !(cockpitScreenIst().id === 'uebersicht' && raceState !== 'finished')) {
      if (flagNow && !prevYellowFlag) cockpitScreenWaehlen();
    } else {
      // KREUZ TIPPEN = BOXENSTOPP, halten = gelbe Flagge wie bisher. BESTELLT: "X soll pit
      // mode aktivieren (statt OPTIONS)", v1.9.49 auch im Strecken-Screen (uebersicht) solange
      // das Rennen nicht beendet ist (nach Rennende startet X dort weiter "Nochmal"). Getippt
      // heisst: vor Ablauf der Haltesekunde losgelassen - gemessen an der eigenen Uhr des
      // Drucks, weil flagHoldPress() waehrend der Neustart-Ampel gar nicht erst zu laden beginnt.
      if (flagNow && !prevYellowFlag) { padFlagFired = false; padKreuzSeit = rennZeitJetzt(); flagHoldPress(); }
      if (flagNow && !padFlagFired && flagHoldStart !== null
          && rennZeitJetzt() - flagHoldStart >= FLAG_HOLD_MS) {
        padFlagFired = true;
        flagHoldRelease(true);
      }
      if (!flagNow && prevYellowFlag) {
        flagHoldRelease(false);
        if (!padFlagFired && padKreuzSeit !== null && rennZeitJetzt() - padKreuzSeit < FLAG_HOLD_MS) requestPitStop();
        padKreuzSeit = null;
      }
    }
    // DIE SPERRE FAELLT BEIM LOSLASSEN, und das ist die Behebung eines gemeldeten Fehlers.
    // padFlagFired heisst "in DIESEM Druck ist die Sekunde schon voll gewesen", also endet
    // sie mit dem Druck. Vorher fiel sie nur auf der naechsten STEIGENDEN Flanke - und die
    // konnte der Boxenschirm verbrauchen, bevor diese Zeile sie sah. Ein einziger Druck im
    // Boxenmenue liess den Merker also stehen, und jeder weitere Druck auf dem Cockpitschirm
    // lief in eine Bedingung, die ihn nicht mehr durchliess: X war fuer die gelbe Flagge
    // dauerhaft taub, im Boxenmenue aber weiter in Ordnung. Genau so gemeldet, und genau
    // daran zu erkennen.
    if (!flagNow) padFlagFired = false;
    prevYellowFlag = flagNow;
  }

  // ---- Gelbe Flagge ----
  // Wie in der Original-App: alles rollt langsam und mittig weiter, keiner ueberholt, die
  // Lichter blinken. Genau die Phase, in der man ein Auto von Hand zurueckstellt.
  let flagState = 'green';          // green | yellow | restart
  // BESTELLT (v0.9.27): "Option in den Renneinstellungen: gelbe Flagge deaktivieren
  // (Standard: aus)". An: weder Knopf noch Taste rufen Gelb aus.
  function gelbDeaktiviert() { const el = $('race-gelb-aus'); return !!(el && el.checked); }
  // ---- SAFETY CAR (v0.10.7, experimentell) -------------------------------------------
  // BESTELLT: "Das parkt am Streckenrand und faehrt los, wenn Gelb aktiviert wird. Danach
  // faehrt es bei der Startgeraden rechts ran. Es darf nie von Ghosts ueberholt werden."
  // Gefahren wird es von der Ghost-Logik (startGhost/ghostTick): unter Gelb im Gelb-Tempo mit
  // Kurvendrosselung. Nach Gruen faehrt es bis Start/Ziel und haelt dort rechts am Rand
  // (dieselbe Abstellfolge wie der Zieleinlauf: ausrollen, bremsen, blinken, stehen).
  const SC_BLINK_MS = 750, SC_BLINK_AN_MS = 250, SC_NAH_KACHELN = 2;
  function safetyCar() { return garage.find((c) => c.role === 'safetycar') || null; }
  // ---- WO PARKT DAS SAFETY CAR: FAHRBAHN ODER NEBEN DER STRECKE VON HAND ---------------------
  // BESTELLT: "Das Safety Car soll zu Beginn ausserhalb der Strecke warten und diese Position
  // soll gespeichert werden. Bei gelber Flagge faehrt es raus. Nach dem Einsatz soll es
  // versuchen, zum Startpunkt zurueckzukehren." Und: Der Regler sc-parkplatz (Optionen > Safety Car)
  // bestimmt, WO es die Strecke verlaesst: 'fahrbahn' ist das bisherige Verhalten (Startrunde
  // hinter dem Feld, Halt am rechten Rand an Start/Ziel), 'neben' (von Hand neben die Strecke
  // gestellt) das neue: es wartet dort bis Gelb, kehrt danach zu seinem Startpunkt zurueck und
  // VERLAESST dort kurz vorher die Bahn.
  //
  // WAS DIE APP VOM STARTPUNKT WEISS. Ein Auto neben der Bahn liest keinen Code, die App kennt
  // seinen Ort also nicht. Der Kachelzaehler beginnt beim Losfahren mit der ANNAHME "Kachel 0"
  // (siehe die Ortung gegen die gemeldete Schiene), und exakt ist der Ort erst, wenn das Auto
  // den Start/Ziel-Code liest. Deshalb zaehlt das Safety Car die Kacheln seit dem Losfahren
  // (g.scBoxK) und rechnet beim ersten Start/Ziel-Code zurueck: Startpunkt = Start/Ziel minus
  // gefahrene Kacheln (ortAbgleich). Bis dahin gilt als Rueckfall der Halt an Start/Ziel.
  // car.scBoxKachel/scBoxN liegen am Auto und nicht am Ghost-Zustand, weil startGhost() den
  // Zustand bei jedem Losfahren neu anlegt.
  //
  // DIE AUSFAHRT. Das Auto verlaesst die Bahn, indem es ohne Spur-Bytes mit nach rechts
  // eingeschlagenen Raedern rollt - derselbe Weg wie das Einparken am Rand (randHalt, Phase
  // 'rad'), nur lange genug, dass es ueber die Kante kommt (Regler sc-ausfahrt-ms).
  // GEMELDET (Test am Tisch): \"Er faehrt fast 90 Grad raus und kommt so nicht zum Startpunkt
  // zurueck.\" Darum danach ein Gegenlenken nach links, Regler sc-ausfahrt-links-ms (Phase
  // 'gegen', Raeder dann wieder gerade): gleich lang wie die Ausfahrt ist der Startwert. Sie beginnt auf der Kachel Startpunkt + sc-ausfahrt-kachel (Regler, -5..+5,
  // Vorgabe 0; -5..+5; negativ = davor). Bis v1.0.43+ war das fest EINE Kachel DAVOR - im Test war das
  // zu frueh, also ist es jetzt einstellbar. Damit es auf der Kachel des Startpunkts schon
  // Kachel des Startpunkts schon neben der Strecke steht.
  // v1.1.15: Vorgaben aus dem Test am Tisch (Rechts 100 ms, minimal weniger: 90 ms - siehe unten).
  // v1.1.21: Rechts-Impuls wieder 100 ms ("mit den Werten von vorhin hat es gut geklappt").
  const SC_AUSFAHRT_LENK = 1.0, SC_AUSFAHRT_MS_STD = 100, SC_AUSFAHRT_KACHEL_MAX = 5;
  // GEMELDET (zweiter Einsatz im selben Rennen): \"Er war zu schnell und aus der Boxengasse wieder auf
  // die Hauptbahn gerollt.\" URSACHE: der Startpunkt wurde bei JEDEM Losfahren neu gemessen und
  // ueberschrieben. Steht das Auto nach dem Halt ein Stueck hinter der Box, beginnt der naechste Einsatz
  // dort, und der Startpunkt wanderte um genau diesen Versatz weiter (gemessen im Test: 4 -> 5 -> 6).
  // Jetzt wird er EINMAL je Rennen gemessen (erster Einsatz) und bleibt dann stehen. scRennenNr zaehlt
  // die Rennstarts (launchGhosts); ein neues Rennen misst neu, falls das Auto von Hand umgestellt wurde.
  let scRennenNr = 0;
  function scNebenModus() { const el = $('sc-parkplatz'); return !!el && el.value === 'neben'; }
  // 'wartet' (Fahrbahn, wartet bis Gelb): wie 'fahrbahn', nur ohne Mitfahren beim Start. BESTELLT:
  // \"Es faehrt beim Start des Trainings gleich los, obwohl nichts aktiv ist.\" Seit v1.0.37 faehrt das
  // Safety Car die erste Runde hinter dem Feld mit (Absicht des Autors); wer das nicht will, wartet hier.
  function scWartetModus() { const el = $('sc-parkplatz'); return !!el && el.value === 'wartet'; }
  // Keine Startrunde und kein Platz in der automatischen Aufstellung: es wartet bis Gelb.
  function scOhneStartrunde() { return scNebenModus() || scWartetModus(); }
  // Der gemerkte Startpunkt (Kachelindex), oder null: nicht im Modus, nie gemerkt, andere Strecke.
  function scStartpunkt(car) {
    if (!scNebenModus() || !car) return null;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n) return null;
    // v1.1.3: von Hand gewaehltes Teil (sc-ausfahrt-teil) vor dem gemessenen.
    const w = scTeilWahl(n);
    if (w !== null) return w;
    if (!Number.isInteger(car.scBoxKachel) || car.scBoxN !== n) return null;
    return ((car.scBoxKachel % n) + n) % n;
  }
  // ---- EINPARK-TEIL VON HAND (v1.1.3) ----------------------------------------------------
  // BESTELLT: "Safety Car parkt neben der Strecke, elegant: feste Befehlsfolge fuer Ein- und
  // Ausparken und Wahl des Streckenteils, ab dem das Einparkmanoever beginnt." Leer = wie bisher
  // gemessen (die Kachel, auf der es nach dem Losfahren zuerst gelesen wird). Gemerkt wird das Teil
  // zusammen mit der Streckenlaenge: auf einer anderen Strecke gilt es nicht.
  const SC_TEIL_STORE = 'omegasim-sc-einpark-teil';
  const SC_TEIL_NAMEN = { 0x0a: 'Start/Ziel', 0x02: 'Gerade', 0x04: 'Kurve rechts', 0x03: 'Kurve links',
    0x05: 'Haarnadel links', 0x06: 'Haarnadel', 0x08: 'Weite Kurve links', 0x09: 'Weite Kurve rechts',
    0x0b: 'Kleine Kurve links', 0x0c: 'Kleine Kurve rechts', 0x100: 'Box', 0x101: 'Engstelle' };
  function scTeilWahl(n) {
    const el = $('sc-ausfahrt-teil');
    if (!el || el.value === '') return null;
    // v1.1.15: "start" = das Start/Ziel-Teil der geladenen Strecke (Vorgabe), egal welche Strecke.
    if (el.value === 'start') {
      const tiles = currentTrackTiles || [];
      const i = tiles.findIndex((tl) => tl && typeof isStartCode === 'function' && isStartCode(tl.type));
      return i >= 0 && i < n ? i : null;
    }
    const [i, nGemerkt] = el.value.split('/').map((x) => parseInt(x, 10));
    if (!Number.isInteger(i) || nGemerkt !== n || i < 0 || i >= n) return null;
    return i;
  }
  // Fuellt die Auswahl aus der geladenen Strecke. Der Wert ist "Index/Laenge".
  function scTeilAuswahlFuellen() {
    const el = $('sc-ausfahrt-teil');
    if (!el) return;
    const tiles = currentTrackTiles || [];
    const n = tiles.length;
    let gemerkt = el.value;
    if (!gemerkt) { try { const w = localStorage.getItem(SC_TEIL_STORE); gemerkt = w === null ? 'start' : w; } catch (e) { gemerkt = 'start'; } }
    const opts = ['<option value="start">' + stEscSc(t('Start/Ziel (jede Strecke)')) + '</option>',
                  '<option value="">' + stEscSc(t('automatisch (gemessen)')) + '</option>'];
    tiles.forEach((tl, i) => {
      const name = SC_TEIL_NAMEN[tl && tl.type] || ((typeof isStartCode === 'function' && tl && isStartCode(tl.type)) ? 'Start/Ziel' : 'Teil');
      opts.push('<option value="' + i + '/' + n + '">' + (i + 1) + ' · ' + stEscSc(t(name)) + '</option>');
    });
    el.innerHTML = opts.join('');
    el.value = [...el.options].some((o) => o.value === gemerkt) ? gemerkt : 'start';
  }
  function stEscSc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  if ($('sc-ausfahrt-teil')) {
    const el = $('sc-ausfahrt-teil');
    // Beim Oeffnen neu fuellen: die Strecke kann sich seit dem letzten Mal geaendert haben.
    ['focus', 'pointerdown'].forEach((ev) => el.addEventListener(ev, () => {
      const n = currentTrackTiles ? currentTrackTiles.length : 0;
      if (el.options.length !== n + 2) scTeilAuswahlFuellen();
    }));
    el.addEventListener('change', () => { try { localStorage.setItem(SC_TEIL_STORE, el.value); } catch (e) { /* privat */ } });
    setTimeout(scTeilAuswahlFuellen, 0);
  }
  // Verlaesst das Safety Car die Bahn? Nur mit gemerktem Startpunkt - sonst Halt am Rand.
  function scAusfahrt(car) { return scStartpunkt(car) !== null; }
  // Die Kachel, zu der es heimkehrt: der Startpunkt, sonst Start/Ziel (0).
  function scZielKachel(car) {
    const p = scStartpunkt(car);
    if (p !== null) return p;
    // v1.1.3: die Start/Ziel-Kachel der Strecke (wie pitKachel), nicht hart Index 0.
    const s = currentTrackTiles && currentTrackTiles.length >= 3 ? ortStartIndex(currentTrackTiles) : -1;
    return s >= 0 ? s : 0;
  }
  // Die Kachel, auf der das Abstellen BEGINNT: beim Verlassen der Bahn eine Kachel vor dem
  // Startpunkt, sonst die Zielkachel selbst.
  // GEMELDET: \"-4 ist zu frueh und -3 schon fast zu spaet. Ich wuerde es gerne feiner haben.\" Darum ist
  // die Verschiebung jetzt in Viertelkacheln einstellbar. Die Stelle ist eine REELLE Kachelposition
  // (Startpunkt + Verschiebung): scAbstellKachel() ist ihr ganzer Teil, scAbstellFrac() der Bruchteil.
  // Der Bruchteil kommt aus ghostOrt() = Kachelindex + Phase; die Phase ist aus dem zurueckgelegten Weg
  // geschaetzt (selbstkalibrierend, vom Tempo unabhaengig - siehe ghostTilePhase).
  function scAbstellPos(car) {
    const z = scZielKachel(car);
    if (!scAusfahrt(car)) return z;
    const n = currentTrackTiles.length;
    return (((z + scAusfahrtKachel()) % n) + n) % n;
  }
  function scAbstellKachel(car) { return Math.floor(scAbstellPos(car)); }
  function scAbstellFrac(car) { const p = scAbstellPos(car); return p - Math.floor(p); }
  // Ist die Stelle der Ausfahrt erreicht? Ohne Bruchteil: sobald die Kachel erreicht ist (wie bisher).
  // Mit Bruchteil: wenn die Phase auf der Kachel ihn erreicht hat; ist die Phase nicht bekannt, sofort;
  // und als Sicherung, wenn der Zaehler die Kachel schon verlassen hat.
  // Ist der Ort des Safety Cars an Start/Ziel abgeglichen (Zaehler exakt)? Ohne Start/Ziel-Kachel gibt es
  // nichts abzugleichen.
  function scOrtSicher(car) {
    const g = car && car.ghost;
    if (!g) return false;
    if (!ortStartIndices(currentTrackTiles || []).length) return true;
    return !!g.ortSicher;
  }
  // GEMELDET: \"Die Ausfahrt wird NICHT zuverlaessig erkannt und gefahren.\" GEMESSEN (Simulation, Zaehler
  // ueberspringt eine Kachel): Die Ausfahrt verlangte, dass der Zaehler die Ausfahrtkachel GENAU meldet. Ein
  // Zaehler, der sie auslaesst - Byte 11 verpasst eine Kachel, was bei den niedrigen Tempi des Safety Cars
  // (um die Lesegrenze) vorkommt, oder der Abgleich an Start/Ziel springt -, meldete sie nie, und das
  // Safety Car fuhr in vier Runden NIE aus. Jetzt gilt es als erreicht, sobald der Zaehler die Kachel
  // erreicht ODER bis zu SC_AUSFAHRT_NACHHOL_KACHELN Kacheln dahinter steht (dann eine Kachel spaeter,
  // aber ueberhaupt). Die Randfahrt beginnt vor der Kachel, also kann es dahinter nicht fruehzeitig
  // ausloesen. Mit Bruchteil wie bisher: die Phase muss ihn erreicht haben.
  const SC_AUSFAHRT_NACHHOL_KACHELN = 2;
  function scAusfahrtErreicht(car, abstell) {
    const g = car.ghost;
    if (!g) return false;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n) return false;
    const frac = scAbstellFrac(car);
    const dahinter = ((g.tileIndex - abstell) % n + n) % n;       // Kacheln hinter der Ausfahrtkachel (0 = darauf)
    if (dahinter === 0) {
      if (frac <= 0) return true;
      const o = ghostOrt(car);
      return o === null ? true : (o - g.tileIndex) >= frac;
    }
    return dahinter <= SC_AUSFAHRT_NACHHOL_KACHELN;
  }
  // Die Verschiebung der Ausfahrt gegen den Startpunkt in Kacheln: negativ = davor, positiv = dahinter.
  function scAusfahrtKachel() {
    const el = $('sc-ausfahrt-kachel');
    const v = el ? Math.round(parseFloat(el.value) * 4) / 4 : -2.75;   // Viertelkacheln
    return Number.isFinite(v) ? Math.max(-SC_AUSFAHRT_KACHEL_MAX, Math.min(SC_AUSFAHRT_KACHEL_MAX, v)) : -2.75;
  }
  // BESTELLT (Test am Tisch): \"Er faehrt zu weit, ueber den Startpunkt hinaus. Nach dem Linksimpuls
  // die Bremse aktivieren (Parameter Bremsimpuls); nach dem Bremsen die Raeder leicht nach links
  // einschlagen, damit es wieder sauber rausfahren kann.\" Vorher baute sich die Bremse erst im
  // Halt ueber 350 ms auf, und waehrend beider Lenkimpulse lief noch Gas.
  // GEMELDET (mit Bild der Einstellungen): \"Er faehrt zu weit, auch mit 2000 ms Bremsen.\" URSACHE: das
  // Auto hat KEINEN Bremsbefehl. Byte 6 kennt vorwaerts, Neutral (0xDF) und rueckwaerts; die App
  // rechnet die Bremse nur in ihrem Fahrmodell, und das Motorbyte folgt dem simulierten Tempo gegen
  // null. Neben der Bahn (offTrack) geht ohnehin hart null hinaus. Der Bremsimpuls hiess also nur
  // \"Gas weg\": das Auto rollt aus. Wirklich abbremsen laesst es sich nur mit kurzem Rueckwaertsschub
  // (Byte < 0xDF, Delta bis -64, siehe MIN_THROTTLE_DELTA). Darum der Gegenschub: zu Beginn der
  // Bremsphase SC_GEGENSCHUB (volle zulaessige Rueckwaertsstufe) fuer sc-gegenschub-ms, danach Neutral.
  // Vorgabe 0 = aus; zu lang heisst: es faehrt rueckwaerts.
  const SC_GEGENSCHUB = -0.5;
  // Ausrollen nach dem Gegenschub (Neutral, Raeder gerade), bevor die Raeder leicht links gestellt werden.
  // Ersetzt den frueheren Regler \"Bremsimpuls\" (BESTELLT: \"entfernen\"): er bremste nichts - das Auto hat
  // keinen Bremsbefehl -, und seine Dauer war nur Wartezeit. Die Bremsphase ist jetzt Gegenschub nach
  // dem Links-Impuls plus dieses feste Ausrollen.
  const SC_AUSROLL_MS = 300;
  function scGegenschubMs() {
    const el = $('sc-gegenschub-ms');
    const v = el ? parseFloat(el.value) : 450;
    return Number.isFinite(v) ? Math.max(0, Math.min(500, v)) : 450;
  }
  // Zweiter Gegenschub (BESTELLT: \"nach dem Rechtsimpuls schon mal einen Gegenimpuls\"): direkt nach dem
  // Rechts-Impuls, bevor das Links-Lenken beginnt, damit das Auto Tempo abbaut, solange es rollt.
  // Regler sc-gegenschub-rad-ms, Vorgabe 0 = aus. Er laeuft ab dem Ende der Phase 'rad' (h.radEnde),
  // egal ob danach 'gegen', 'brems' oder 'halt' kommt (bei Links-Impuls 0 faellt 'gegen' weg).
  function scGegenschubRadMs() {
    const el = $('sc-gegenschub-rad-ms');
    const v = el ? parseFloat(el.value) : 100;
    return Number.isFinite(v) ? Math.max(0, Math.min(500, v)) : 100;
  }
  // Das Motorbyte fuer die Gegenschuebe, sonst unveraendert. drive0 ist, was ghostTick sonst gesendet haette.
  // v1.1.3 GEMELDET: "das Safety Car faehrt ruppig beim Parken". Der Gegenschub sprang von
  // vorwaerts auf -0,5 und danach sofort wieder auf das Physiktempo (vorwaerts) - zwei harte
  // Richtungswechsel am Motor. Jetzt wird er in SC_GEGENSCHUB_RAMPE_MS eingeblendet, und nach
  // dem Gegenschub in der Bremsphase bleibt der Motor im Leerlauf, statt noch einmal anzuschieben.
  const SC_GEGENSCHUB_RAMPE_MS = 60;
  function scGegenschubWert(seit) { return SC_GEGENSCHUB * Math.min(1, Math.max(0, seit) / SC_GEGENSCHUB_RAMPE_MS + 0.25); }
  function scGegenschubDrive(car, drive0) {
    const h = car && car.ghost && car.ghost.randHalt;
    if (!h) return drive0;
    const jetzt = makroUhr(car.ghost);
    // Nach dem Rechts-Impuls (erster Gegenschub).
    if (h.gegenschubRadMs && h.radEnde && h.phase !== 'rand' && h.phase !== 'rad'
        && (jetzt - h.radEnde) < h.gegenschubRadMs) return scGegenschubWert(jetzt - h.radEnde);
    // Zu Beginn der Bremsphase nach dem Links-Impuls (zweiter Gegenschub).
    if (h.gegenschubMs && h.phase === 'brems' && (jetzt - h.at) < h.gegenschubMs) return scGegenschubWert(jetzt - h.at);
    // Danach (Ausrollen und Halt) nicht wieder vorwaerts: Leerlauf.
    if (h.nominal && (h.phase === 'brems' || h.phase === 'halt')) return Math.min(0, drive0);
    return drive0;
  }
  // ---- WEICHE LENKUNG BEIM EINPARKEN (v1.1.3) -------------------------------------------
  // Die Folge rechts -> links -> gerade -> leicht links sprang bisher von Paket zu Paket um bis zu
  // zwei volle Einschlaege. Jetzt laeuft der Lenkbefehl durch ein gleitendes Mittel ueber
  // SC_LENK_GLATT_MS: aus jedem Sprung wird eine Rampe dieser Laenge. Die Flaeche unter der Kurve
  // (also der Kurswinkel, den das Auto am Ende hat) bleibt GENAU gleich, sie kommt nur um die halbe
  // Rampe spaeter - die am Tisch abgestimmten Zeiten gelten deshalb weiter.
  const SC_LENK_GLATT_MS = 150;
  function randHaltLenkGlatt(h, roh, now) {
    if (!h.lenkVerlauf) h.lenkVerlauf = [[-Infinity, 0]];
    const letzte = h.lenkVerlauf[h.lenkVerlauf.length - 1];
    if (letzte[1] !== roh) h.lenkVerlauf.push([Math.min(now, Math.max(letzte[0], h.at)), roh]);
    const von = now - SC_LENK_GLATT_MS;
    let flaeche = 0;
    for (let i = 0; i < h.lenkVerlauf.length; i++) {
      const a = Math.max(von, h.lenkVerlauf[i][0]);
      const b = i + 1 < h.lenkVerlauf.length ? Math.min(now, h.lenkVerlauf[i + 1][0]) : now;
      if (b > a) flaeche += (b - a) * h.lenkVerlauf[i][1];
    }
    return flaeche / SC_LENK_GLATT_MS;
  }
  // ---- AUSPARKEN (v1.1.3) ----------------------------------------------------------------
  // Bisher fuhr das Safety Car mit geraden Raedern los (Startlenkung 600 ms gerade), obwohl es mit
  // leicht nach links eingeschlagenen Raedern geparkt hat, "damit es wieder sauber ausfahren
  // kann". Jetzt eine feste Folge: die Raeder bleiben auf dem Halt-Einschlag (Regler "Safety Car:
  // Raeder am Ende"), das Auto rollt in SC_AUSPARK_ANLAUF_MS auf SC_AUSPARK_TEMPO an, nach
  // SC_AUSPARK_MS gehen die Raeder in SC_AUSPARK_GERADE_MS weich gerade, dann uebernimmt die Spur.
  // v1.1.21 BESTELLT: "die Geschwindigkeit beim Rausfahr- und Reinfahrmanoever geringer" - 30 % statt 37 %.
  const SC_AUSPARK_MS = 600, SC_AUSPARK_GERADE_MS = 200, SC_AUSPARK_ANLAUF_MS = 200, SC_AUSPARK_TEMPO = 0.30;
  // v1.1.15 BESTELLT: "beim Losfahren automatisch einen Links-Rechts-Impuls (damit es, falls es doch mal
  // neben der Bahn steht, wieder drauffahren kann)". Bei JEDEM Losfahren des Safety Cars, nach der
  // Ausparkfolge (neben der Strecke) bzw. gleich (Fahrbahn): 100 ms voll links, 100 ms voll rechts.
  const SC_AUSPARK_LINKS_MS = 100, SC_AUSPARK_RECHTS_MS = 100;
  function scAusparkSchritt(car, now) {
    const g = car.ghost, a = g && g.scAuspark;
    if (!a) return null;
    if (!a.at) a.at = now;
    const seit = now - a.at;
    const vor = a.lenk > 0 ? SC_AUSPARK_MS + SC_AUSPARK_GERADE_MS : 0;      // Ausparkfolge nur mit Halt-Einschlag
    const ende = vor + SC_AUSPARK_LINKS_MS + SC_AUSPARK_RECHTS_MS;
    if (seit >= ende) { g.scAuspark = null; return null; }
    const drive = SC_AUSPARK_TEMPO * Math.min(1, seit / SC_AUSPARK_ANLAUF_MS);
    if (seit >= vor) return { lenk: seit < vor + SC_AUSPARK_LINKS_MS ? -1 : 1, drive };
    const lenk0 = -a.lenk;
    const lenk = seit < SC_AUSPARK_MS ? lenk0 : lenk0 * (1 - (seit - SC_AUSPARK_MS) / SC_AUSPARK_GERADE_MS);
    return { lenk, drive };
  }
  // Wie weit die Raeder am Ende nach links stehen, 0..1 des vollen Einschlags.
  function scEndLenk() {
    const el = $('sc-endlenk-pct');
    const v = el ? parseFloat(el.value) : 20;
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) / 100 : 0.2;
  }
  // BESTELLT (Test am Tisch): \"Das Auto ist bei der Boxeneinfahrt zu schnell. Kann die Geschwindigkeit
  // schon beim Reinfahren reduziert werden?\" Vorher: bis zwei Kacheln vor der Ausfahrt das normale
  // NPC-Tempo, dann erst das feste Formationstempo (damals 40 %) - und die Bremsung braucht Weg. Jetzt
  // stellbar: ab wie vielen Kacheln vor der Ausfahrt (sc-einfahrt-kacheln, Vorgabe 2 wie bisher)
  // und mit welchem Tempo (sc-einfahrt-tempo, heute 30-100 %, Vorgabe 30 %; NICHT formationPace, das
  // seit 1.3.114 bei 0,42 liegt). Der Boden ist SC_EINFAHRT_MIN (darunter liest das Auto die Bahn
  // nicht mehr sicher, die Kachelzaehlung fuer die Ausfahrt bliebe aus).
  // Untergrenze fuer Einfahrt- und Heimtempo: SC_MIN_TEMPO (0,30) - das Safety Car faehrt unter Gelb schon
  // damit und liest die Bahn dabei noch. (Als eigene Konstante, weil die Regler beim Laden initialisiert
  // werden, bevor SC_MIN_TEMPO weiter unten deklariert ist.)
  const SC_EINFAHRT_MIN = 0.30;
  // BESTELLT: \"Das Safety Car soll sich bei der Anfahrt schon an den rechten Rand einordnen - dann waeren wir
  // stabiler vor dem Rechtsimpuls.\" und \"einen Gegenschubparameter vor dem Rechtsimpuls, bevor das Auto die
  // Strecke verlaesst\". GEMESSEN: der Querlage-Befehl steht ~0,3 s nach Beginn der Randfahrt am Anschlag,
  // aber das ECHTE Auto braucht fuer die Querbewegung Weg - und Abbremsen und Randfahrt begannen zugleich.
  // Jetzt darf die Randfahrt frueher beginnen: Rand-Vorlauf (Kacheln VOR der Anfahrt, Vorgabe 0 = wie bisher).
  // Bis zur eigentlichen Anfahrt (g.scRest <= tempoAb) bleibt das Tempo beim Heimtempo (pitZiel null), nur die
  // Querlage laeuft.
  function scRandVorlauf() {
    const el = $('sc-rand-vorlauf');
    const v = el ? Math.round(parseFloat(el.value)) : 2;
    return Number.isFinite(v) ? Math.max(0, Math.min(6, v)) : 2;
  }
  function scAnfahrtKacheln() {
    const el = $('sc-einfahrt-kacheln');
    const v = el ? Math.round(parseFloat(el.value)) : 3;
    return Number.isFinite(v) ? Math.max(1, Math.min(6, v)) : 3;
  }
  // BESTELLT (mit Bild der Einstellungen): \"Das Safety Car ist in der finalen Runde etwas schneller als
  // in der ersten Runde; deshalb kommt es noch etwas schnell in die Einfahrt.\" Nach Gruen fuhr es mit dem
  // normalen NPC-Tempo heim und wurde erst im Anfahrtsfenster langsamer (Modell: ~1,5 s bis auf das
  // Einfahrtstempo). Neu: Heimtempo (Hoechsttempo nach Gruen, Vorgabe 100 = unbegrenzt wie bisher) und
  // Einfahrtstempo bis 30 %. In der Anfahrt gilt ausserdem nie mehr als die Kurvendrosselung erlaubt (ghostTick).
  function scHeimTempo() {
    const el = $('sc-heimtempo');
    const v = el ? parseFloat(el.value) : 50;
    return Number.isFinite(v) ? Math.max(SC_EINFAHRT_MIN, Math.min(1, v / 100)) : 0.5;
  }
  function scEinfahrtTempo() {
    const el = $('sc-einfahrt-tempo');
    const v = el ? parseFloat(el.value) : 30;
    return Number.isFinite(v) ? Math.max(SC_EINFAHRT_MIN, Math.min(1, v / 100)) : 0.3;
  }
  function scAusfahrtLinksMs() {
    const el = $('sc-ausfahrt-links-ms');
    const v = el ? parseFloat(el.value) : 100;
    return Number.isFinite(v) ? Math.max(0, Math.min(2000, v)) : 100;
  }
  function scAusfahrtMs() {
    const el = $('sc-ausfahrt-ms');
    const v = el ? parseFloat(el.value) : SC_AUSFAHRT_MS_STD;
    return Number.isFinite(v) ? Math.max(0, Math.min(2000, v)) : SC_AUSFAHRT_MS_STD;
  }
  if ($('sc-ausfahrt-kachel')) {
    const zeigenK = () => { if ($('sc-ausfahrt-kachel-val')) { const k = scAusfahrtKachel(); $('sc-ausfahrt-kachel-val').textContent = ((k > 0 ? '+' : '') + String(k)).replace('.', ','); } };
    $('sc-ausfahrt-kachel').addEventListener('input', zeigenK);
    zeigenK();
  }
  if ($('sc-einfahrt-kacheln')) {
    const zeigenA = () => { if ($('sc-einfahrt-kacheln-val')) $('sc-einfahrt-kacheln-val').textContent = String(scAnfahrtKacheln()); };
    $('sc-einfahrt-kacheln').addEventListener('input', zeigenA);
    zeigenA();
  }
  if ($('sc-heimtempo')) {
    const zeigenH = () => { if ($('sc-heimtempo-val')) $('sc-heimtempo-val').textContent = Math.round(scHeimTempo() * 100) + ' %'; };
    $('sc-heimtempo').addEventListener('input', zeigenH);
    zeigenH();
  }
  if ($('sc-einfahrt-tempo')) {
    const zeigenT = () => { if ($('sc-einfahrt-tempo-val')) $('sc-einfahrt-tempo-val').textContent = Math.round(scEinfahrtTempo() * 100) + ' %'; };
    $('sc-einfahrt-tempo').addEventListener('input', zeigenT);
    zeigenT();
  }
  if ($('sc-rand-vorlauf')) {
    const zeigenV = () => { if ($('sc-rand-vorlauf-val')) $('sc-rand-vorlauf-val').textContent = String(scRandVorlauf()); };
    $('sc-rand-vorlauf').addEventListener('input', zeigenV);
    zeigenV();
  }
  if ($('sc-gegenschub-rad-ms')) {
    const zeigenR = () => { if ($('sc-gegenschub-rad-ms-val')) $('sc-gegenschub-rad-ms-val').textContent = Math.round(scGegenschubRadMs()) + ' ms'; };
    $('sc-gegenschub-rad-ms').addEventListener('input', zeigenR);
    zeigenR();
  }
  if ($('sc-gegenschub-ms')) {
    const zeigenG = () => { if ($('sc-gegenschub-ms-val')) $('sc-gegenschub-ms-val').textContent = Math.round(scGegenschubMs()) + ' ms'; };
    $('sc-gegenschub-ms').addEventListener('input', zeigenG);
    zeigenG();
  }
  if ($('sc-endlenk-pct')) {
    const zeigenE = () => { if ($('sc-endlenk-pct-val')) $('sc-endlenk-pct-val').textContent = Math.round(scEndLenk() * 100) + ' %'; };
    $('sc-endlenk-pct').addEventListener('input', zeigenE);
    zeigenE();
  }
  if ($('sc-ausfahrt-links-ms')) {
    const zeigenL = () => { if ($('sc-ausfahrt-links-ms-val')) $('sc-ausfahrt-links-ms-val').textContent = Math.round(scAusfahrtLinksMs()) + ' ms'; };
    $('sc-ausfahrt-links-ms').addEventListener('input', zeigenL);
    zeigenL();
  }
  if ($('sc-ausfahrt-ms')) {
    const zeigen = () => { if ($('sc-ausfahrt-ms-val')) $('sc-ausfahrt-ms-val').textContent = Math.round(scAusfahrtMs()) + ' ms'; };
    $('sc-ausfahrt-ms').addEventListener('input', zeigen);
    zeigen();
  }
  function safetyCarFaehrt() {
    const sc = safetyCar();
    return !!(sc && sc.ghost && sc.ghost.running && !sc.ghost.finish && !sc.ghost.randHalt);
  }
  function safetyCarRaus() {
    const sc = safetyCar();
    if (!sc) return;
    if (sc.ghost && sc.ghost.running) {
      // Gelb, waehrend es gerade an den Rand faehrt: wieder hinaus statt abzustellen.
      // v1.1.15 GEMELDET: "Bei der dritten gelben Flagge ist das Safety Car von der Bahn gefahren und hat
      // nicht gemerkt, wo es parken soll." Kam Gelb, als es schon EINLENKTE (Rechts-/Links-Impuls,
      // Gegenschub, Halt), brach das die Folge mittendrin ab: das Auto stand schraeg am oder neben dem
      // Rand und fuhr von dort ohne Ausparkfolge weiter. Jetzt parkt es die Folge zu Ende und faehrt
      // danach neu los (safetyCarFertig) - mit Ausparkfolge und Links-Rechts-Impuls.
      const rhPhase = sc.ghost.randHalt ? sc.ghost.randHalt.phase : null;
      if (rhPhase && rhPhase !== 'rand') {
        sc.ghost.scGelbNachParken = true;
        log(garageLabel(sc) + ': Gelb waehrend des Einparkens - Safety Car parkt zu Ende und faehrt dann los.', 'info');
        return;
      }
      sc.ghost.scErsteRunde = false;
      if (sc.ghost.randHalt || sc.ghost.scHeim) {
        sc.ghost.randHalt = null; sc.ghost.scHeim = false; sc.ghost.scNeustarts = 0;
        showHudToast(t('Safety Car auf der Strecke'));
      }
      return;
    }
    startGhost(sc);
    if (sc.ghost) { sc.ghost.freeRun = true; sc.ghost.scHeim = false; sc.ghost.scNeustarts = 0; }
    // v1.1.30: stand es geparkt am Rand, faehrt es mit der aufgenommenen Ausparkfolge los und geht danach
    // fliessend ins normale Fahren ueber. Sonst wie bisher (v1.1.3/v1.1.15: feste Folge bzw. Links-Rechts-Impuls).
    if (sc.ghost && sc.scGeparkt && scParkArt() === 'aufnahme' && !scNebenModus()) {
      randHaltStarten(sc, { phase: 'skript', quer: 0, skript: scAusSkript(), anpassMs: 0, vonDrive: 0, weiter: true,
                            fertig: (c) => funkPrioEinzeln(c, 'ausgewogen', 'ausgeparkt') });
      funkPrioEinzeln(sc, 'hoch', 'Ausparken');
      log(garageLabel(sc) + ': Safety Car parkt aus (Aufnahme, Gas x ' + scAusGas().toFixed(2) + ').', 'info');
    } else if (sc.ghost) sc.ghost.scAuspark = { at: 0, lenk: scNebenModus() ? scEndLenk() : 0 };
    sc.scGeparkt = false;
    // Neben der Strecke: ab jetzt die Kacheln zaehlen, bis Start/Ziel gelesen wird (siehe ortAbgleich).
    if (sc.ghost && scNebenModus()) {
      sc.ghost.scBoxK = -1;
      // GEMELDET (Test am Tisch): \"Das Auto faehrt zu spaet raus, trotz -3 Kacheln\" - und mit der
      // festen Kachel davor vorher zu frueh. URSACHE: startGhost() legt den Zustand bei jedem
      // Losfahren NEU an, und der Kachelzaehler beginnt dann mit der ANNAHME \"Kachel 0\" (siehe
      // die Ortung gegen die gemeldete Schiene). Exakt wird er erst, wenn das Auto Start/Ziel
      // liest. Endet die Gelbphase vorher, vergleicht der Heimweg den Startpunkt (wahrer Index)
      // mit einem Zaehler, der bei 0 begann - die Ausfahrt kam an einer beliebigen Stelle. Jetzt
      // beginnt der Zaehler am gemerkten Startpunkt: der erste Zaehlerwechsel setzt die Kachel
      // dann genau auf den Startpunkt (er IST die erste gezaehlte Kachel, siehe ortAbgleich).
      const p0 = scStartpunkt(sc), n0 = currentTrackTiles ? currentTrackTiles.length : 0;
      if (p0 !== null && n0 && (sc.ghost.tileIndex === null || sc.ghost.tileIndex === undefined)) {
        sc.ghost.tileIndex = (p0 - 1 + n0) % n0;
        log(garageLabel(sc) + ': Safety Car faehrt vom Startpunkt los (Kachel ' + p0 + ').', 'info');
      } else if (p0 === null) {
        log(garageLabel(sc) + ': Safety Car faehrt los, Startpunkt noch nicht gemerkt (kommt nach Start/Ziel).', 'info');
      }
    }
    showHudToast(t('Safety Car auf der Strecke'));
    log(garageLabel(sc) + ': Safety Car faehrt los.', 'info');
  }
  function safetyCarHeim() {
    const sc = safetyCar();
    if (sc && sc.ghost && sc.ghost.running) {
      sc.ghost.scHeim = true;
      sc.ghost.scParkPlan = null;                    // v1.3.132: Einparkplan neu (scParkTick)
      sc.ghost.scHeimKacheln = 0;                    // Kacheln seit Gruen (Heimweg, siehe safetyCarHeimTick)
      sc.ghost.scWarteGrund = null;
      showHudToast(t('Safety Car kommt an Start/Ziel herein'));
    }
  }
  // An Start/Ziel nach Gruen: rechts ran und stehen. v1.0.25 BESTELLT: "Lass es die letzten
  // 2 s vor dem Stehenbleiben maximal weit rechts fahren" und "Mach die Lichter vom Safety
  // Car aus, wenn es parkt." Vorher die Zieleinlauf-Folge (rollen mit Gas null) - dabei
  // kam es nie an den Rand. Jetzt der Randhalt (siehe randHaltStarten).
  const SC_RAND_MS = 2000;
  // v1.0.28 GEMELDET: "Das Safety Car hat mitten auf der Strecke und in der Mitte der Fahrbahn
  // angehalten. Es soll bei Start/Ziel halten, und zwar ganz rechts." Die Randfahrt begann
  // erst an der Linie und dauerte 2 s - es stand also gut zwei Kacheln dahinter. Jetzt zieht es
  // SC_RAND_KACHELN vor Start/Ziel nach rechts (safetyCarHeimTick) und haelt an der Linie.
  // Ohne bekannten Ort bleibt die alte Folge (2 s ab der Linie) als Rueckfall.
  const SC_RAND_KACHELN = 2, SC_RAND_WARTE_MS = 12000;
  // v1.0.29 GEMELDET: "Das Safety Car steht nicht weit genug rechts, es muss weiter nach rechts."
  // Die Querlage steht schon am Anschlag (FINISH_RAND = 1, mehr kann Byte 7 im Spurmodus nicht).
  // Also zum Schluss ohne Spur-Bytes, mit den RAEDERN nach rechts eingeschlagen, langsam an den
  // Rand rollen (SC_RAD_MS) und so auch halten.
  // v1.0.32 BESTELLT: "Das Safety Car faehrt zu lange nach rechts, mach es nur fuer 10 ms und
  // dann 10 ms nach links." Eine Phase dauert mindestens einen Sendetakt (~45 ms), es geht also
  // je ein Paket rechts und eines links hinaus, danach halten mit geraden Raedern.
  // v1.0.33: Dauer aus dem Regler "Einparken: Lenkimpuls" (einparkMs), Einschlag voll.
  const SC_RAD_LENK = 1.0;
  const SC_FAHRBAHN_QUER = 0.88, SC_FAHRBAHN_PULS_MS = 45;
  // ---- PARKEN AUF DER FAHRBAHN (v1.1.21) ---------------------------------------------------
  // BESTELLT: "Das Safety-Car-Einparken aus dem Bambi-PR ist voelliger Unsinn. Lass das Feature, dass ich
  // sagen kann, neben welchem Teil es parken soll (experimentell), Standard Start/Ziel." Dazu: "es hat an
  // der falschen Stelle geparkt", "lass den Rueckwaertsschub komplett weg", "Geschwindigkeit beim Raus-
  // und Reinfahren geringer", "es faehrt von der Strecke ... soll mit ca. 30 % Tempo einlenken in die eine
  // Richtung und dann in die andere und dann sofort stehen bleiben".
  // Also: nach Gruen erst ueber Start/Ziel (Ort abgeglichen, scOrtSicher - sonst parkte es nach einem
  // Neustart auf einer geschaetzten Kachel), dann mittig weiter bis auf das gewaehlte Teil (Vorgabe
  // Start/Ziel). Dort mit dem Einparktempo voll rechts (Rechts-Impuls), voll links (Links-Impuls), sofort
  // stehen, Raeder am Ende leicht zur Bahn. Kein Gegenschub, kein Weg neben die Strecke.
  function scParkKachel() {
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const w = n ? scTeilWahl(n) : null;
    if (w !== null) return scParkPlatzPruefen(w);
    const s = typeof ortStartIndices === 'function' ? ortStartIndices(currentTrackTiles || []) : [];
    return scParkPlatzPruefen(s.length ? s[0] : 0);
  }
  // v1.5.36 BESTELLT: "Safety Car einparken muss auch klappen, wenn ich vor und nach der Startgeraden Kurven habe."
  // Reicht der freie Platz am Parkteil nicht fuer den Rollweg der Einparkfolge (scEinPassend staucht dann das Gas, das
  // Auto bleibt schief und zu weit in der Mitte stehen), parkt das Safety Car bei der Vorgabe "Start/Ziel" auf dem
  // naechsten Teil, wo der Platz reicht: zuerst bis drei Teile VOR Start/Ziel (dort wartet es nicht im Feld), dann die
  // naechste Stelle ueberhaupt. Eine ausdrueckliche Wahl eines Teils bleibt, bekommt aber einen Hinweis im Live-Log.
  // Einmal je Strecke gerechnet (Zwischenspeicher), nie im Takt.
  let scParkPlatzMerk = { tiles: null, wahl: -1, ergebnis: -1, hinweis: '' };
  function scParkPlatzPruefen(k) {
    const tiles = currentTrackTiles || [], n = tiles.length;
    if (!n || typeof scEinPassend !== 'function') return k;
    const el = $('sc-ausfahrt-teil');
    const vorgabe = !el || el.value === 'start' || el.value === '';
    if (scParkPlatzMerk.tiles === tiles && scParkPlatzMerk.wahl === k && scParkPlatzMerk.vorgabe === vorgabe) return scParkPlatzMerk.ergebnis;
    let ergebnis = k, hinweis = '';
    // Passt: der Rollweg reicht (kein Stauchen) UND das Teil selbst ist frei (nicht in einer Kurve parken).
    const passt = (i) => { const p = scEinPassend(i, scParkTempo()); return p.faktor >= 1 && p.gerade >= 1; };
    if (!passt(k)) {
      if (vorgabe) {
        const kandidaten = [];
        for (let d = 1; d <= 3; d++) kandidaten.push((k - d + n) % n);
        for (let d = 1; d < n; d++) { kandidaten.push((k + d) % n); kandidaten.push((k - 3 - d + 2 * n) % n); }
        const gut = kandidaten.find((i) => passt(i));
        if (gut !== undefined) {
          ergebnis = gut;
          hinweis = 'Safety Car: an Start/Ziel ist zu wenig Platz zum Einparken, es parkt auf Teil ' + gut + '.';
        } else hinweis = 'Safety Car: auf der ganzen Strecke reicht der Platz zum Einparken nicht ganz, es parkt gestaucht an Start/Ziel.';
      } else hinweis = 'Safety Car: auf dem gewaehlten Teil ' + k + ' ist zu wenig Platz zum Einparken, die Folge wird gestaucht.';
    }
    scParkPlatzMerk = { tiles, wahl: k, vorgabe, ergebnis, hinweis };
    if (hinweis && typeof log === 'function') log(hinweis, 'warn');
    return ergebnis;
  }
  function scParkTempo() { return scEinfahrtTempo(); }
  function scParkTick(car) {
    const g = car.ghost;
    if (!g || !g.scHeim || g.randHalt || g.finish) return;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n || g.tileIndex === null || g.tileIndex === undefined || !scOrtSicher(car)) return;
    const k = scParkKachel();
    if (scParkArt() === 'aufnahme') {
      // v1.3.132: FRUEHER AUSLOESEN statt das Gas zu stauchen. Der Plan (einmal je Heimfahrt) sagt, wo die
      // Folge beginnen muss, damit sie auf dem gewaehlten Teil endet (plan.ab Teile vor seinem Anfang).
      let plan = g.scParkPlan;
      if (!plan || plan.k !== k || plan.tiles !== currentTrackTiles) {
        plan = g.scParkPlan = scEinPassend(k, scParkTempo());
        plan.tiles = currentTrackTiles;
      }
      if (!einparkAusgeloest(car, k, plan.ab)) return;
      g.scHeim = false; g.scParkPlan = null;
      randHaltStarten(car, { phase: 'skript', quer: 0, skript: plan.skript, anpassMs: MANOEVER_ANPASS_MS,
                             vonDrive: letztesGas(car, plan.skript[0][2]), haltMs: SC_PARK_HALT_MS, sofort: true,
                             fertig: safetyCarFertig });
      funkPrioEinzeln(car, 'hoch', 'Einparken');
      const o = ghostOrt(car);
      log(garageLabel(car) + ': Safety Car parkt auf Kachel ' + k + ' (Aufnahme, ausgeloest bei '
          + (o === null ? 'Kachel ' + g.tileIndex : o.toFixed(2)) + ', ' + plan.ab.toFixed(2) + ' Teile vorher geplant, Rollweg '
          + plan.D.toFixed(2) + ' Teile, frei ' + plan.gerade + '+' + plan.vor + ' davor'
          + (plan.faktor < 1 ? ', Gas x ' + plan.faktor.toFixed(2) + ' (Notfall: zu wenig Platz)' : '') + ').', 'info');
      return;
    }
    if (((g.tileIndex % n) + n) % n !== k) return;
    g.scHeim = false;
    funkPrioEinzeln(car, 'hoch', 'Einparken');
    randHaltStarten(car, { phase: 'rad', quer: 0, tempo: scParkTempo(), radTempo: scParkTempo(), radLenk: SC_RAD_LENK,
                           radMs: scAusfahrtMs(), gegenMs: scAusfahrtLinksMs(), endLenk: scEndLenk(),
                           haltMs: SC_PARK_HALT_MS, sofort: true, nominal: true, fertig: safetyCarFertig });
    log(garageLabel(car) + ': Safety Car parkt auf Kachel ' + k + ' (rechts ' + scAusfahrtMs() + ' ms, links '
        + scAusfahrtLinksMs() + ' ms, ' + Math.round(scParkTempo() * 100) + ' %).', 'info');
  }
  const SC_PARK_HALT_MS = 800;
  // ---- PARKEN AUF KURZEN GERADEN (v1.2.4) ------------------------------------------------------
  // GEMELDET: "Safety-Car-Parkplatz: das klappt gerade nur, wenn ich nach Start/Ziel noch zwei Geraden habe. Mach es
  // so, dass das Auto rechtzeitig mittig faehrt und ab Start/Ziel direkt am Rand einparkt (bzw. ab der Schiene, die
  // ich zum Parken gewaehlt habe)." Die Einparkfolge rollt nach dem Start am gewaehlten Teil noch etwa D Teile weiter
  // (Rollweg aus Gas x Zeit: 0,0119 m/s je Gasschritt, also 1,51 m/s bei Vollgas; ein gerades Teil 0,43 m). Liegt
  // dort eine Kurve, faehrt die Folge mit geraden Raedern hinaus. Jetzt: zaehlen, wie viele Geraden ab dem Parkteil
  // frei sind, und das Gas der Folge so stauchen, dass der Rollweg hineinpasst (hoechstens auf die Haelfte). Dazu
  // faehrt das Safety Car ab zwei Teilen vor dem Parkteil mittig (pitQuer).
  // Gerechnet rollt scEin 1,3 Teile; GEMELDET klappt es erst mit Start/Ziel plus zwei Geraden, also eher 2-2,5 Teile
  // (Anfahrt mit Schwung, Nachrollen nach dem Bremsen). Daher die Korrektur 1,7 aus genau dieser Beobachtung.
  const SC_GAS_MPS = 1.51, SC_GERADE_M = 0.43, SC_ROLL_KORREKTUR = 1.7;
  // v1.3.132: das Angleichen (MANOEVER_ANPASS_MS) gleitet LINEAR vom Startgas auf das erste Gas der Folge -
  // gerechnet wird also der Mittelwert, und das Startgas ist das echte (Einfahrttempo des Safety Cars bzw.
  // Formationstempo des NPCs), nicht das erste Gas der Aufnahme.
  function scRollweg(skript, vonDrive) {
    const v0 = vonDrive || skript[0][2];
    let weg = (v0 + skript[0][2]) / 2 * MANOEVER_ANPASS_MS / 1000;
    for (let i = 1; i < skript.length; i++) weg += skript[i - 1][2] * (skript[i][0] - skript[i - 1][0]) / 1000;
    return weg * SC_GAS_MPS / SC_GERADE_M * SC_ROLL_KORREKTUR;
  }
  // ---- WAS GILT ALS FREI FUERS EINPARKEN (v1.3.132) ---------------------------------------------
  // Befund: scGeradenAb und npcBoxNeben werteten alles ausser Gerade und Start/Ziel als Wand - auch die weite
  // 30-Grad-Kurve (Radius 2, 1,12 m), die Engstelle und die Box. Die Folge wurde dann auf Strecken wie
  // "Start/Ziel + weite Kurve" auf die Haelfte gestaucht; der Querweg waechst aber etwa mit dem Gas zum
  // Quadrat, das Safety Car blieb also Richtung Mitte stehen. Jetzt: 1 = frei wie eine Gerade (Gerade,
  // Start/Ziel, Engstelle, Box), 2 = weite Kurve (zaehlt als ein Teil, aber nur die ERSTE in Folge -
  // geradeaus gerollt weicht das Auto dort ~5 cm von der Mitte ab, auf zwei schon ~20 cm), 0 = Wand.
  function einparkFreiTyp(typ) {
    if (typ === TILE_TYPE.STRAIGHT || typ === TILE_TYPE.START || typ === TILE_TYPE.ENGE || typ === TILE_TYPE.PIT) return 1;
    if (typ === TILE_TYPE.WEIT_LEFT || typ === TILE_TYPE.WEIT_RIGHT) return 2;
    return 0;
  }
  // Freie Teile ab k (k mitgezaehlt) bzw. vor k (richtung = -1, k selbst nicht), hoechstens max.
  function einparkFreiZaehlen(k, richtung, max) {
    const tiles = currentTrackTiles || [], n = tiles.length;
    let z = 0, weit = false;
    for (let d = richtung > 0 ? 0 : 1; d < n && z < max; d++) {
      const t = tiles[(((k + richtung * d) % n) + n) % n];
      const f = t ? einparkFreiTyp(t.type) : 0;
      if (!f || (f === 2 && weit)) break;
      if (f === 2) weit = true;
      z++;
    }
    return z;
  }
  function scGeradenAb(k) { return einparkFreiZaehlen(k, 1, (currentTrackTiles || []).length); }
  // So weit darf die Folge VOR dem Parkteil beginnen: die freien Teile davor, hoechstens zwei (die Anfahrt
  // ist ab dann mittig, scVorParkMittig).
  const EINPARK_VORLAUF_MAX = 2;
  // Der Plan: wo die Folge beginnt (ab, Teile relativ zum Anfang von k, <= 0) und mit welchem Gas.
  //   Ziel: das Ende liegt AUF dem gewaehlten Teil (k + 1 - Reserve) - die Aufnahme rollt ~2,3 Teile,
  //   also beginnt sie gut ein Teil davor, wenn dort frei ist. Ist davor nicht genug frei, beginnt sie so
  //   frueh wie moeglich und endet weiter hinten, solange die freien Teile ab k reichen. Erst wenn auch das
  //   nicht reicht, wird das Gas gestaucht - als Notfall-Untergrenze (hoechstens auf die Haelfte).
  const EINPARK_RESERVE = 0.2;
  function scEinPassend(k, vonDrive) {
    const sk = SC_EIN_FOLGE;
    const gerade = scGeradenAb(k);
    const vor = einparkFreiZaehlen(k, -1, EINPARK_VORLAUF_MAX);
    const D = scRollweg(sk, vonDrive);
    const frei = Math.max(0.5, gerade - EINPARK_RESERVE);           // Platz ab dem Anfang von k
    const zielEnde = Math.min(frei, 1 - EINPARK_RESERVE);           // am liebsten auf k
    const ab = Math.max(-vor, Math.min(0, zielEnde - D));
    const platz = frei - ab;                                        // Platz ab dem Ausloesepunkt
    const faktor = D > platz ? Math.max(0.5, platz / D) : 1;
    return { skript: faktor < 1 ? sk.map(([ms, l, gas]) => [ms, l, gas * faktor]) : sk, faktor, gerade, vor, D, ab,
             ende: ab + D * faktor };
  }
  // Ist der Ausloesepunkt (ab Teile relativ zum Anfang von k) erreicht? Mit Nachholen wie die Ausfahrt
  // (scAusfahrtErreicht): auch noch bis EINPARK_NACHHOL_KACHELN dahinter, falls der Zaehler eine Kachel
  // verschluckt. Ohne Phase (Ort unbekannt) wie bisher: sobald k erreicht ist. Im Takt: keine Allokation.
  const EINPARK_NACHHOL_KACHELN = 1.5;
  function einparkAusgeloest(car, k, ab) {
    const g = car.ghost, n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!g || !n) return false;
    const o = ghostOrt(car);
    if (o === null) return ((g.tileIndex % n) + n) % n === k;
    let rel = (o - k) % n;
    if (rel < 0) rel += n;
    if (rel >= n / 2) rel -= n;                                       // -n/2 .. n/2: davor negativ
    // Mindestens bis zum Ende von k: ein verschluckter Zaehler loest dort wie vor 1.3.132 noch aus.
    return rel >= ab - 1e-9 && rel < Math.max(ab + EINPARK_NACHHOL_KACHELN, 1);
  }
  // v1.5.3: die Startrunde endet schon SC_START_HEIM_VORLAUF Teile vor dem Parkteil (statt erst an der Linie),
  // fruehestens nach einer halben Runde. Nur beim Parken auf der Fahrbahn mit bekanntem Ort; sonst bleibt der
  // alte Weg ueber die Linie (safetyCarLinie). Aufruf nur beim Kachelwechsel, nicht im Takt.
  const SC_START_HEIM_VORLAUF = 4;
  function scStartrundeFrueherHeim(car, nk) {
    const g = car && car.ghost;
    if (!g || !g.scErsteRunde || g.scHeim || g.randHalt || scNebenModus()) return false;
    if ((g.scStartKacheln || 0) < Math.max(2, nk / 2)) return false;
    if (g.tileIndex === null || g.tileIndex === undefined) return false;
    const d = ((scParkKachel() - g.tileIndex) % nk + nk) % nk;
    return d === SC_START_HEIM_VORLAUF || d === SC_START_HEIM_VORLAUF - 1;   // -1: der Zaehler hat ein Teil verschluckt
  }
  // Ab zwei Teilen vor dem Parkteil mittig fahren (Querlage 0), solange das Safety Car heimfaehrt.
  function scVorParkMittig(car) {
    const g = car && car.ghost;
    if (!g || car.role !== 'safetycar' || !g.scHeim || g.randHalt) return false;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n || g.tileIndex === null || g.tileIndex === undefined) return false;
    const d = ((scParkKachel() - g.tileIndex) % n + n) % n;
    return d <= EINPARK_VORLAUF_MAX + 1;              // v1.3.132: die Folge beginnt bis zu zwei Teile frueher
  }
  function safetyCarFertig(c) {
    funkPrioEinzeln(c, 'ausgewogen', 'geparkt');
    const gelbWartet = !!(c.ghost && c.ghost.scGelbNachParken);
    c.scGeparkt = true;          // v1.1.30: beim naechsten Losfahren die aufgenommene Ausparkfolge
    // Neben der Strecke: der letzte Befehl haelt die Raeder leicht links (sonst stuende es gerade).
    safetyCarLichtAus(c, scAusfahrt(c) ? -scEndLenk() : 0);
    if (gelbWartet) {
      // Gelb kam waehrend des Einparkens (safetyCarRaus): jetzt, wo es steht, neu losfahren.
      rennZeitTimeout(() => { if (flagState === 'yellow' && safetyCar() === c) safetyCarRaus(); }, 300);
    }
    log(garageLabel(c) + (scAusfahrt(c) ? ': Safety Car steht neben der Strecke, Licht aus.'
                                         : ': Safety Car steht rechts am Rand, Licht aus.'), 'info');
  }
  // ---- REINIGUNGSFAHRZEUG (v1.0.45, WIP) ----------------------------------------------
  // BESTELLT: "Reinigungsfahrzeug (WIP) Modus in Garage, geht nur bei Fahren auf Fahrbahn.
  // Wenn an, dann kann ich dort im Automenue und im Streckenmenue auf 'Reinigungsfahrzeug
  // starten' klicken und dann faehrt es los. Erst bis Start/Ziel kommt, dann mittig, dann
  // links, dann rechts, sodass die Bahn in ihrer Breite sauber ist."
  //
  // Die Rolle ist rein auf der Bahn (BAHN_ROLLEN). Gestartet wird sie ueber den Knopf in den
  // Menues (reinigStarten). Der Ghost faehrt eine Reinigungsrunde: erst bis Start/Ziel
  // (Kachel 0), dann je eine Runde mittig (bias 0), links (bias -1), rechts (bias +1), und
  // bleibt danach stehen (reinigFertig). Das Reinigungsfahrzeug faellt aus dem Rennen und der
  // Wertung heraus, weil es nur von Hand gestartet wird und nie in raceGridCars() landet.
  function reinigStarten() {
    const car = garage.find((c) => c.role === 'reinig');
    if (!car || trackMode !== 'on') return;
    if (car.ghost && car.ghost.running) return;
    startGhost(car);
    if (!car.ghost) return;
    car.ghost.freeRun = true;
    car.ghost.reinigPhase = 'anfahrt';
    car.ghost.reinigAb = null;
    showHudToast(t('Reinigungsfahrzeug startet'));
    log(garageLabel(car) + ': Reinigungsfahrzeug faehrt los.', 'info');
  }
  // Der Zustand der Reinigung. Steht die Phase fest, gilt nur noch sie.
  // v1.1.41 GEMELDET: "Reinigungsfahrzeug klappt nicht wie es soll: Es soll, nachdem es das erste Mal ueber
  // Start/Ziel gefahren ist, erst eine volle Runde mittig fahren, dann eine volle Runde links (nicht 100 %
  // Querlage, aber so 90 %) und dann eine Runde rechts. Dann anhalten. Aktuell faehrt es eher mittig/
  // Ideallinie - das soll hier aber absichtlich ignoriert werden." Zwei Ursachen: die Seite war nur der
  // kleine Spur-Zusatz UEBER der Ideallinie (g.bias), und die Runde hing am Rundenzaehler, der kurz nach
  // der Linie umspringen und die mittige Runde verschlucken konnte. Jetzt gibt reinigQuer() die Querlage
  // allein vor (ghostTick, ohne Linie, Spur oder Wuerze), und jede Runde ist n Teile WEG ab Phasenbeginn.
  const REINIG_QUER = 0.9;
  function reinigQuer(car) {
    const p = car && car.ghost ? car.ghost.reinigPhase : null;
    return p === 'links' ? -REINIG_QUER : p === 'rechts' ? REINIG_QUER : 0;
  }
  function reinigTick(car) {
    const g = car.ghost;
    if (!g || car.role !== 'reinig') return;
    const phase = g.reinigPhase || 'anfahrt';
    if (phase === 'fertig') return;
    g.bias = 0;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n || g.tileIndex === null || g.tileIndex === undefined) return;
    const ort = ghostOrtGes(car);
    if (phase === 'anfahrt') {
      // Erst bis Start/Ziel (Kachel 0), dann beginnt die Reinigung.
      if (g.tileIndex === 0 && ort !== null) { g.reinigPhase = 'mitte'; g.reinigAb = ort; logReinig(car); }
    } else if (ort !== null) {
      if (g.reinigAb === undefined || g.reinigAb === null) g.reinigAb = ort;
      // Je eine volle Runde (n Teile Weg) in dieser Querlage, dann die naechste.
      if (ort - g.reinigAb >= n) {
        g.reinigAb = ort;
        g.reinigPhase = phase === 'mitte' ? 'links' : phase === 'links' ? 'rechts' : 'fertig';
        if (g.reinigPhase === 'fertig') reinigFertig(car);
        else logReinig(car);
      }
    }
  }
  function logReinig(car) {
    log(garageLabel(car) + ': Reinigung, Runde ' + car.ghost.reinigPhase + ' (Querlage ' + reinigQuer(car).toFixed(1) + ').', 'info');
  }
  function reinigFertig(car) {
    stopGhost(car);
    showHudToast(t('Bahn gereinigt'));
    log(garageLabel(car) + ': Reinigungsfahrzeug fertig, Bahn gereinigt.', 'info');
  }
  // An der Linie (carLapCrossed oder Ort = Kachel 0).
  function safetyCarAbstellen(sc) {
    const g = sc.ghost;
    if (!g || g.finish) return;
    if (g.randHalt) {
      if (g.randHalt.scLinie && g.randHalt.phase === 'rand') {
        randHaltWeiter(g.randHalt, makroUhr(g));
        log(garageLabel(sc) + (scAusfahrt(sc)
          ? ': Safety Car lenkt auf Kachel ' + g.tileIndex + ' von der Bahn (Startpunkt ' + scZielKachel(sc)
            + ', Verschiebung ' + scAusfahrtKachel() + ', Rechts ' + scAusfahrtMs() + ' ms, Links ' + scAusfahrtLinksMs() + ' ms, Gegenschub nach Rechts ' + scGegenschubRadMs() + ' ms, nach Links ' + scGegenschubMs() + ' ms, Raeder am Ende ' + Math.round(scEndLenk() * 100) + ' %).'
          : ': Safety Car an Start/Ziel, haelt rechts.'), 'info');
      }
      return;
    }
    if (!g.scHeim) return;
    g.scHeim = false;
    randHaltStarten(sc, { quer: FINISH_RAND, randMs: randWegMs(SC_RAND_MS), radLenk: SC_RAD_LENK * einparkStaerke(), radMs: einparkMs(), gegenMs: einparkMs(), fertig: safetyCarFertig });
    log(garageLabel(sc) + ': Safety Car faehrt rechts ran.', 'info');
  }
  // ---- DIE ERSTE RUNDE (v1.0.37) -----------------------------------------------------------
  // BESTELLT: "Mach, dass das Safety Car von der letzten Stelle startet und nach der ersten Runde
  // an seinem Rand parkt. Dann wissen alle Autos immer, wo es steht, und koennen gut ausweichen."
  // Aus launchGhosts: es faehrt hinter dem Feld los (letzter Startplatz, also auch die letzte
  // Reihe der Startstaffel), zaehlt die erste Ueberfahrt von Start/Ziel (carLapCrossed) und
  // stellt sich danach - eine volle Runde spaeter - rechts an Start/Ziel ab (safetyCarHeimTick).
  function safetyCarStartrunde() {
    const sc = safetyCar();
    if (sc && scOhneStartrunde()) {
      log(garageLabel(sc) + (scNebenModus() ? ': Safety Car wartet neben der Strecke, bis Gelb kommt.'
                                            : ': Safety Car wartet, bis Gelb kommt (kein Mitfahren beim Start).'), 'info');
      return false;
    }
    if (!sc || trackMode !== 'on' || !currentTrackTiles || currentTrackTiles.length < 3) return false;
    if (sc.ghost && sc.ghost.running) return false;
    startGhost(sc);
    if (!sc.ghost) return false;
    sc.ghost.freeRun = true; sc.ghost.scHeim = false; sc.ghost.scErsteRunde = true; sc.ghost.scStartKacheln = 0;
    log(garageLabel(sc) + ': Safety Car faehrt die erste Runde hinter dem Feld mit.', 'info');
    return true;
  }
  // Aus carLapCrossed: die erste Ueberfahrt beendet die Startphase, danach geht es heim.
  function safetyCarLinie(sc) {
    const g = sc.ghost;
    if (!g) return;
    if (g.scErsteRunde) {
      // Fliegender Start: die Ueberfahrten der Einfuehrungsrunde zaehlen nicht - die erste Runde
      // ist die erste RENNrunde.
      if (raceFormationLap) return;
      // v1.1.38 GEMELDET: "Es sollte die erste Runde hinter dem Feld hinterher fahren und erst dann
      // einparken." Es startet vom letzten Platz der Aufstellung, und die steht VOR der Linie: die erste
      // Ueberfahrt kam gleich nach dem Start, und es parkte schon in Runde eins. Jetzt zaehlt erst eine
      // Ueberfahrt nach mindestens einer halben Runde.
      const nk = currentTrackTiles ? currentTrackTiles.length : 0;
      if ((g.scStartKacheln || 0) < Math.max(2, nk / 2)) return;
      g.scErsteRunde = false;
      g.scHeim = true;
      // GEMELDET: "das Einparken nach der ersten Runde klappt nicht gut". Die Startrunde endet an
      // Start/Ziel, und dort ist der Ort BEKANNT - g.ortSicher wird sonst erst weiter unten im
      // selben Takt von ortAbgleich() gesetzt, und scParkTick() verlangt es schon jetzt (siehe
      // scOrtSicher()). Ohne diese Zeile fehlt dem Heimweg in genau diesem Moment die Bestaetigung,
      // er laesst die Kachel verstreichen und faehrt noch eine Runde, bevor er parkt.
      g.ortSicher = true;
      log(garageLabel(sc) + ': Safety Car hat seine Startrunde gefahren, parkt jetzt.', 'info');
      return;
    }
    // Mit gemerktem Startpunkt neben der Strecke parkt nicht Start/Ziel, sondern safetyCarHeimTick.
    // v1.1.21: auf der Fahrbahn ebenfalls safetyCarHeimTick (scParkTick) - hier nur noch im alten Modus.
    if (scNebenModus() && (g.scHeim || g.randHalt) && !scAusfahrt(sc)) safetyCarAbstellen(sc);
  }
  // v1.0.37 GEMELDET: "Das Safety Car hat scheinbar gebremst, um die Autos aufholen zu lassen,
  // dann wurde es gerammt. Falls das beabsichtigt ist, bitte Safety Car nicht anhalten."
  // Langsamer als das Feld ja, aber Abstandsregel und Kurvendrosselung zusammen drueckten es
  // unter die Lesegrenze, bis es stand. Unter Gelb nie langsamer als SC_MIN_TEMPO.
  // v1.1.3: 0,30 lag unter der Lesegrenze (0,35) - in Kurven las das Safety Car 0x00, wurde als
  // "Bahn verlassen" geparkt und startete mit 2,5 s Anlauf neu (Stop-and-go). Jetzt knapp darueber.
  const SC_MIN_TEMPO = 0.37;
  // Aus ghostTick: auf dem Heimweg vor Start/Ziel an den rechten Rand.
  function safetyCarHeimTick(car) {
    const g = car.ghost;
    if (!g) return;
    // v1.1.21: ausser im alten (nicht mehr waehlbaren) Modus "Neben der Strecke" parkt es mit scParkTick.
    if (!scNebenModus()) { scParkTick(car); return; }
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const abstell = scAbstellKachel(car);             // wo das Abstellen beginnt (Start/Ziel, Startpunkt oder eine Kachel davor)
    if (g.randHalt && g.randHalt.scLinie) {
      if (n && g.tileIndex !== null && g.tileIndex !== undefined) g.scRest = ((abstell - g.tileIndex) % n + n) % n;   // Kacheln bis zur Ausfahrtkachel (fuer den Rand-Vorlauf)
      if (g.randHalt.phase === 'rand' && g.scVorLinie && scAusfahrtErreicht(car, abstell)) {
        if (g.tileIndex !== abstell) log(garageLabel(car) + ': Safety Car: Ausfahrtkachel ' + abstell + ' vom Zaehler uebersprungen, faehrt auf Kachel ' + g.tileIndex + ' aus.', 'info');
        safetyCarAbstellen(car);
      }
      if (g.tileIndex !== abstell) g.scVorLinie = true;
      return;
    }
    if (!g.scHeim || g.randHalt || !n || g.tileIndex === null || g.tileIndex === undefined) return;
    const aus = scAusfahrt(car);
    const rest = ((abstell - g.tileIndex) % n + n) % n;  // Kacheln bis zum Abstellen
    // Neben der Strecke beginnt die Anfahrt einstellbar frueher (Regler), sonst zwei Kacheln davor.
    const fenster = aus ? scAnfahrtKacheln() : SC_RAND_KACHELN;
    // Rand-Vorlauf: die Randfahrt darf frueher beginnen als das Abbremsen (hoechstens eine Kachel weniger als die Runde lang).
    const randFenster = aus ? Math.min(fenster + scRandVorlauf(), Math.max(fenster, n - 1)) : fenster;
    if (rest === 0 || rest > randFenster) return;
    if (aus) {
      // GEMELDET: \"Die Einfahrt ist in mehreren Durchlaeufen immer wieder leicht anders, obwohl -2 und
      // Anfahrt 3 eingestellt sind; dadurch klappen die Lenkimpulse nicht mehr richtig.\" Zwei Ursachen,
      // beide gemessen (Simulation je Gruen-Zeitpunkt): (1) Kam Gruen, als das Safety Car schon im
      // Anfahrtsfenster war, begann die Anfahrt nur mit dem Rest - 3, 3, 2, 1 Kacheln lang, also mit
      // wechselndem Tempo am Rechts-Impuls. Jetzt beginnt sie nur, wenn das Fenster VOLL vor dem Auto
      // liegt (rest == fenster); sonst faehrt es eine Runde weiter. (2) Mit einem Zaehler, der noch auf
      // der Annahme beim Losfahren beruht, liegt die Ausfahrtkachel um den Versatz daneben. Jetzt nur mit
      // abgeglichenem Ort (Start/Ziel gelesen). Zur Sicherheit gelten beide Bedingungen nur eine bzw.
      // zwei Runden lang, damit es nie endlos weiterfaehrt.
      const lauf = g.scHeimKacheln || 0;
      const grund = (!scOrtSicher(car) && lauf <= 2 * n) ? 'Ort noch nicht an Start/Ziel abgeglichen'
                  : (rest < randFenster - 1 && lauf <= n) ? 'die Anfahrt wuerde nicht voll beginnen' : null;     // eine uebersprungene Fensterkachel (rest == fenster - 1) ist erlaubt
      if (grund) {
        if (g.scWarteGrund !== grund) {
          g.scWarteGrund = grund;
          log(garageLabel(car) + ': Safety Car faehrt eine Runde weiter: ' + grund + '.', 'info');
        }
        return;
      }
      g.scWarteGrund = null;
    }
    g.scHeim = false;
    g.scVorLinie = true;
    // Am Rand der Fahrbahn: kurzer Lenkimpuls und zurueck. Neben die Strecke: lange voll rechts, dann voll links.
    // v1.1.15: auf der Fahrbahn etwas weniger weit an den Rand (SC_FAHRBAHN_QUER) - es stand ~5 mm zu
    // weit draussen und las "neben der Bahn" - und mit eigenem Impuls statt der Aufstellungswerte.
    randHaltStarten(car, { quer: aus ? FINISH_RAND : SC_FAHRBAHN_QUER, randMs: SC_RAND_WARTE_MS, tempo: aus ? scEinfahrtTempo() : undefined,
                           radLenk: aus ? SC_AUSFAHRT_LENK : SC_RAD_LENK * einparkStaerke(),
                           radMs: aus ? scAusfahrtMs() : SC_FAHRBAHN_PULS_MS, gegenMs: aus ? scAusfahrtLinksMs() : SC_FAHRBAHN_PULS_MS,
                           bremsMs: aus ? scGegenschubMs() + SC_AUSROLL_MS : 0, endLenk: aus ? scEndLenk() : 0,
                           gegenschubMs: aus ? scGegenschubMs() : 0, gegenschubRadMs: aus ? scGegenschubRadMs() : 0,
                           tempoAb: aus ? fenster : 0,
                           nominal: aus, fertig: safetyCarFertig });
    g.randHalt.scLinie = true;
    g.scRest = rest;
    log(garageLabel(car) + (aus ? ': Safety Car zieht zur Ausfahrt nach rechts.' : ': Safety Car zieht vor Start/Ziel nach rechts.'), 'info');
  }
  // ---- AM GEPARKTEN SAFETY CAR LINKS VORBEI (v1.0.32) ---------------------------------
  // BESTELLT: "Wenn ein Auto Safety Car ist, stelle sicher, dass alle Autos mit Querlage
  // weiter links ueber die Startgerade und die Folgeschiene fahren." Es parkt rechts an
  // Start/Ziel; solange es dort steht (oder gerade abstellt), fahren alle anderen auf der
  // Kachel davor, auf Start/Ziel und der naechsten Kachel mit SC_VORBEI_QUER. Waehrend es
  // unter Gelb faehrt, gilt das nicht.
  const SC_VORBEI_QUER = -0.8;
  function scVorbeiQuer(car) {
    const sc = safetyCar();
    if (!sc || sc === car || !car || !car.ghost) return null;
    if (sc.ghost && sc.ghost.running && !sc.ghost.randHalt) return null;
    // Neben der Strecke: solange es dort wartet oder die Bahn verlaesst, gibt es nichts zu umfahren.
    if (scNebenModus() && (!(sc.ghost && sc.ghost.randHalt) || scAusfahrt(sc))) return null;
    // v1.0.35: wer zu seinem Startplatz faehrt, faehrt nicht vorbei - die erste Reihe steht auf
    // der Kachel VOR Start/Ziel, und ihr rechtes Auto wurde sonst nach links gezwungen.
    if (car.ghost.aufstellZiel !== undefined && car.ghost.aufstellZiel !== null) return null;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const i = car.ghost.tileIndex;
    if (!n || i === null || i === undefined) return null;
    // v1.2.4: um das GEWAEHLTE Parkteil herum (vorher fest die Teile 0, 1 und n-1) - eins davor bis zwei danach.
    const d = ((i - scParkKachel()) % n + n) % n;
    return (d <= 2 || d === n - 1) ? SC_VORBEI_QUER : null;
  }
  // lenk: Radstellung beim letzten Befehl (-1..1, negativ = links); Vorgabe gerade.
  function safetyCarLichtAus(sc, lenk) {
    if (sc && sc.rx && !(sc.ghost && sc.ghost.running)) {
      writeToCar(sc, lenk || 0, 0, trackModeBit());
      sc.haltPaket = { lenk: lenk || 0, licht: trackModeBit() };      // so geht auch das Nachsenden hinaus
    }
  }
  // ---- NACH EINEM REMPLER WEITER (v1.0.25) ---------------------------------------------
  // GEMELDET: "Beim Rammen des Safety Car bleibt das einfach stehen." Ein Rempler laesst es
  // die Bahn kurz nicht lesen, der Abgangsmelder parkt es, und ein geparktes Auto wartet
  // aufs Schuetteln. Das Safety Car versucht es stattdessen nach SC_NEUSTART_MS selbst
  // wieder, hoechstens SC_NEUSTARTS_MAX mal je gelber Phase - liegt es wirklich neben der
  // Bahn, bleibt es danach stehen wie jedes andere Auto.
  const SC_NEUSTART_MS = 1500, SC_NEUSTARTS_MAX = 4;
  function safetyCarNeustart(car, now) {
    const g = car.ghost;
    if (!g || car.role !== 'safetycar') return;
    if (!car.parked || car.parked !== 'Bahn verlassen') { g.scGeparktSeit = 0; return; }
    if (!g.scGeparktSeit) { g.scGeparktSeit = now; return; }
    if (now - g.scGeparktSeit < SC_NEUSTART_MS || (g.scNeustarts || 0) >= SC_NEUSTARTS_MAX) return;
    g.scNeustarts = (g.scNeustarts || 0) + 1;
    g.scGeparktSeit = 0;
    unparkCar(car, 'Safety Car startet neu');
  }
  // Ist dieses Auto nah hinter dem Safety Car (hoechstens SC_NAH_KACHELN)?
  function nahAmSafetyCar(car) {
    const sc = safetyCar();
    if (!sc || sc === car || !sc.ghost || !car || !car.ghost) return false;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const a = ghostOrt(car), b = ghostOrt(sc);
    if (!n || a === null || b === null) return true;      // ohne Ort: vorsichtig
    const d = ((b - a) % n + n) % n;
    return d <= SC_NAH_KACHELN;
  }
  // ---- DIE GRENZE DES FAHRERAUTOS UNTER GELB (v0.9.51) -----------------------------
  //
  // GEMELDET: "Gelbe Flagge soll mein Auto mit dem Tempo der Ghosts weiterfahren lassen und
  // auch richtig lenken, das klappt nicht."
  //
  // Der Autopilot zielte auf max(Gelb-Tempo, GHOST_READ_MIN) = 0,35 - wie die Ghosts -,
  // aber die Physik des Fahrerautos war auf yellowFactor() = 0,244 gedeckelt. Das Auto kam
  // also nie ueber 0,244, der Regler stand auf Vollgas, und unter 0,35 liest es die Bahn
  // nicht mehr: es fiel aus der Selbstfuehrung und fuhr geradeaus. Auf der Bahn, wo der
  // Autopilot greift, gilt deshalb dieselbe Grenze wie fuer die Ghosts. Im Ausdruck-Modus
  // faehrt man selbst, dort bleibt es beim Gelb-Tempo.
  // v0.10.5 BESTELLT: "Bei gelber Flagge alle Autos auf ca. 35 % drosseln (so koennen sie
  // gerade noch um die Strecke fahren, ohne anzuhalten)." Also auch im Ausdruck-Modus und fuer
  // jedes Auto dieselbe Grenze - darunter liest das Auto die Bahn nicht mehr.
  // v1.0.32 BESTELLT: "Mach Autos waehrend der gelben Phase etwas schneller, damit sie nicht
  // verhungern." 15 % ueber der Lesegrenze statt genau auf ihr; mit Kurvendrosselung und
  // Abstand lagen sie sonst deutlich darunter und blieben stehen.
  const GELB_ANHEBUNG = 1.15;
  function gelbGrenze() {
    return Math.max(yellowFactor(), GHOST_READ_MIN) * GELB_ANHEBUNG;
  }
  // ---- AUFSCHLIESSEN ZUM SAFETY CAR (v1.0.12, Option, Vorgabe an) ----------------------
  // BESTELLT: "Mach das Ranfahren zum Safetycar als eine Option (Standard = an), also alle mit
  // ~45 % ranfahren und dann mit 35 % weiter. Dabei auch Kurvendrosselung beruecksichtigen,
  // damit sie nicht mit 45 % aus der Haarnadel fliegen." Die Kurvendrosselung kommt danach:
  // bei den Ghosts das Tempoprofil in ghostTick, beim Fahrerauto autopilotKurvenFaktor.
  const SC_AUFSCHLUSS = 0.45;
  function scAufschliessenAn() { const el = $('race-sc-aufschliessen'); return el ? !!el.checked : true; }
  // v1.0.30 GEMELDET: "Das Safety Car faehrt gegen andere Autos. Es sollten lieber alle gleich
  // schnell fahren, wenn das so nicht klappt, oder es sollte langsamer fahren und alle reihen
  // sich dahinter auf (idealerweise)." Also das Zweite: das Safety Car faehrt SC_TEMPO_ANTEIL des
  // Gelb-Tempos und haelt selbst Abstand (gelbAbstandFaktor gilt jetzt auch fuer es). Wer vor
  // ihm liegt, faehrt davon (mit ~45 % zum Aufschliessen), kommt von hinten wieder heran und
  // reiht sich dahinter ein - ueberholt wird das Safety Car nie.
  const SC_TEMPO_ANTEIL = 1;
  function gelbZielFuer(car) {
    // v1.1.41 BESTELLT ("auf gleich schnell bringen"): das Safety Car faehrt das Gelb-Tempo des Feldes. Mit
    // dem Anteil 0,85 (0,342) lag es unter seinem Mindesttempo 0,37 und fuhr ueberall 0,37 - auf der Geraden
    // langsamer als das Feld (0,4025), in der Haarnadel schneller (0,35). SC_TEMPO_ANTEIL ist damit 1.
    if (car && car.role === 'safetycar') return gelbGrenze() * SC_TEMPO_ANTEIL;
    if (car && scAufschliessenAn() && safetyCarFaehrt() && !nahAmSafetyCar(car)) {
      return Math.max(SC_AUFSCHLUSS, gelbGrenze());
    }
    return gelbGrenze();
  }
  // Die Kurvendrosselung der Ghosts fuer ein Fahrerauto im Autopiloten: dieselbe Regel wie
  // die Kachelregel in ghostTick (curveSlow in der 60-Grad-Kurve, doppelt in Haarnadel und
  // Engstelle, hoechstens 85 %), an der GEMELDETEN Kachel unter dem Auto. So faehrt es
  // unter Gelb wirklich im Tempo der Ghosts und nicht mit Geradentempo durch die Kurve.
  // v1.0.21 GEMELDET: "Gibt mein Auto ploetzlich ziemlich Gas und faehrt viel zu schnell und
  // kommt dann von der Bahn." Hier zaehlte nur die Kachel UNTER dem Auto: mit ~45 % zum
  // Aufschliessen kam es ungebremst in die Haarnadel und wurde erst auf ihr langsamer. Jetzt
  // derselbe Vorausblick wie bei den Ghosts (ghostTick): vor einer Haarnadel zwei Kacheln,
  // vor einer normalen Kurve eine - aber nur, wenn der Ort zur gemeldeten Schiene passt.
  function autopilotEnge(car) {
    if (!car || car.tileCode === undefined || car.tileCode === null) return 0;
    const here = ghostTileInfo(car.tileCode).curve;
    let tight = here;
    if (car.ghost && ortStimmt(car) !== false) {
      const ahead = ghostAheadTightest(car, 2);
      const reach = ahead.tight >= 2 ? 2 : 1;
      tight = Math.max(here, ahead.dist <= reach ? ahead.tight : 0);
    }
    return tight;
  }
  function autopilotKurvenFaktor(car) {
    const tight = autopilotEnge(car);
    return tight > 0 ? 1 - Math.min(0.85, ghostCfg.curveSlow * tight) : 1;
  }
  // v1.1.39 GEMELDET: "Bei gelber Flagge fahren manche NPCs schneller als mein Auto, dabei sollten alle
  // gleich schnell fahren." Die NPCs bekommen nach allen Abzuegen das Mindesttempo (ghostFahrBoden,
  // 0,37 - darunter lesen sie die Bahn nicht und parkten sich unter Gelb in Kurven selbst) und in der
  // Haarnadel die Obergrenze (ghostHaarnadelDeckel). Der Autopilot deines Autos hatte beides nicht und
  // fuhr in Kurven Gelb-Tempo x Kurvenabzug, also 0,21 statt 0,37. Jetzt dieselben zwei Zeilen fuer ihn.
  function autopilotGelbGrenzen(car, ziel) {
    let z = Math.max(ziel, Math.min(GHOST_FAHR_MIN, ghostCfg.speed || GHOST_FAHR_MIN));
    if (autopilotEnge(car) >= 2) z = Math.min(z, Number.isFinite(ghostCfg.haarnadelMax) ? ghostCfg.haarnadelMax : 0.35);
    return z;
  }
  // ---- ABSTAND UNTER GELB (v1.0.28) ---------------------------------------------------
  // GEMELDET: "Bei gelber Flagge ist mein Auto langsamer als der NPC, und der NPC schiebt mich
  // an und ueberholt sogar (wir sind beide noch hinter dem Safety Car). Durch das zufaellige
  // Ueberholmanoever schiebt mein Auto danach seins an - baue hier einen Abstand ein."
  // Unter Gelb war die Wuerze ganz aus (alle gleich schnell) - und damit auch das Abstandhalten.
  // Jetzt eine eigene Regel fuer alle ausser dem Safety Car: Abstand zum naechsten Auto vorn
  // AUF DER RUNDE (gewickelt; die Zaehler ueber mehrere Runden stimmen zwischen Fahrerauto und
  // NPCs nicht ueberein). Ab GELB_ABSTAND_VOLL voll, darunter linear weniger, ab
  // GELB_ABSTAND_MIN nur noch GELB_ABSTAND_BODEN des Gelb-Tempos - ganz anhalten wuerde das
  // Auto unter die Leseschwelle bringen und den Abgangsmelder ausloesen.
  // v1.0.32: Boden 0,7 statt 0,55 (BESTELLT: "damit sie nicht verhungern").
  const GELB_ABSTAND_VOLL = 1.5, GELB_ABSTAND_MIN = 0.5, GELB_ABSTAND_BODEN = 0.7;
  function gelbVordermann(car) {
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const a = ghostOrt(car);
    if (!n || a === null) return null;
    let best = null;
    for (const o of ghostFieldRacing()) {
      if (o === car) continue;
      const b = ghostOrt(o);
      if (b === null) continue;
      const d = ((b - a) % n + n) % n;
      if (d > 0 && d < n / 2 && (!best || d < best.gap)) best = { car: o, gap: d };
    }
    return best;
  }
  function gelbAbstandFaktor(car) {
    const v = gelbVordermann(car);
    if (!v || v.gap >= GELB_ABSTAND_VOLL) return 1;
    const x = Math.max(0, Math.min(1, (v.gap - GELB_ABSTAND_MIN) / (GELB_ABSTAND_VOLL - GELB_ABSTAND_MIN)));
    return GELB_ABSTAND_BODEN + (1 - GELB_ABSTAND_BODEN) * x;
  }
  // ---- NIE SCHNELLER ALS DAS SAFETY CAR, WENN DICHT DAHINTER ---------------------------------
  // GEMELDET: \"Bei mehreren Runden Safety Car faehrt das Spielerauto das Safety Car auf und schiebt es
  // an. Es muss sichergestellt sein, dass die Spielerautos nicht schneller sind als das Safety Car,
  // wenn sie bereits dahinter sind.\" Das Safety Car fuhr damals SC_TEMPO_ANTEIL (85 %) des Gelb-Tempos, alle
  // anderen 100 % - im freien Lauf also rund 18 % schneller (seit v1.1.41 gleich schnell, Anteil 1). Die einzige Kopplung war
  // gelbAbstandFaktor(): ein Faktor aus GEMESSENEN Positionen (Kachelindex + geschaetzte Phase), der
  // erst ab 1,5 Kacheln greift und im Boden nur auf 70 % geht. Das ist ein Wunsch, keine Garantie:
  // Regler, Funk und Motor brauchen Weg, und das Safety Car verzoegert vor Kurven frueher.
  // Jetzt zusaetzlich eine HARTE Grenze: wer hoechstens GELB_ABSTAND_VOLL Kacheln hinter dem fahrenden
  // Safety Car liegt, hat nie ein hoeheres ZIEL als dessen aktuelles Ziel (g.lastTarget, also schon nach
  // Kurve und Abstand). Zwischen GELB_ABSTAND_MIN und GELB_ABSTAND_VOLL steigt sie von SC_FOLGE_BODEN
  // (90 %) auf 100 %; naeher als MIN bleibt es bei 90 %. Weiter weg gilt sie nicht - dort schliessen
  // die Autos auf (gelbZielFuer). Gilt fuer NPCs (ghostTick) UND fuer jedes Spielerauto im Autopiloten.
  const SC_FOLGE_BODEN = 0.9;
  function scFolgeDeckel(car) {
    const sc = safetyCar();
    if (!sc || sc === car || !car || !safetyCarFaehrt() || !sc.ghost || !(sc.ghost.lastTarget > 0)) return Infinity;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const a = ghostOrt(car), b = ghostOrt(sc);
    if (!n || a === null || b === null) return Infinity;
    const gap = ((b - a) % n + n) % n;               // Kacheln, die das Safety Car VOR dem Auto liegt
    if (!(gap > 0) || gap >= GELB_ABSTAND_VOLL) return Infinity;
    const x = Math.max(0, Math.min(1, (gap - GELB_ABSTAND_MIN) / (GELB_ABSTAND_VOLL - GELB_ABSTAND_MIN)));
    return sc.ghost.lastTarget * (SC_FOLGE_BODEN + (1 - SC_FOLGE_BODEN) * x);
  }
  function setFlag(next) {
    if (next === flagState) return;
    if (next === 'yellow' && gelbDeaktiviert()) {
      showHudToast(t('Gelbe Flagge ist deaktiviert'));
      return;
    }
    flagState = next;
    if (next === 'yellow') {
      // Mit Safety Car faehrt das Feld normal, bis es aufschliesst; die Grenze fuer das
      // Fahrerauto setzt dann der Autopilot (autopilotGrund), nicht die Physik.
      // v1.0.9 BESTELLT: "~35 % Geschwindigkeit bei allen ohne Messung der Naehe zum
      // Safetycar und keine Ueberholmanoever" - mit und ohne Safety Car dieselbe Grenze.
      limitYellow = (safetyCar() && scAufschliessenAn()) ? Math.max(SC_AUFSCHLUSS, gelbGrenze()) : gelbGrenze();
      safetyCarRaus();
      applySpeedLimit();
      // Angriffe abbrechen: waehrend Gelb wird nicht ueberholt.
      garage.forEach(c => { if (c.ghost) { c.ghost.attackUntil = 0; c.ghost.attackSide = 0; } });
      log('GELBE FLAGGE. Alle Autos ' + YELLOW_KMH + ' km/h, mittig, kein Ueberholen. '
          + 'Stehende Autos bleiben stehen, bis sie geschuettelt werden. Nochmal X startet '
          + 'die Ampel.', 'err');
      showHudToast('GELBE FLAGGE');
      setRaceLights(0);
      if (typeof ampelGelb === 'function') ampelGelb(true);   // v1.6.60: Startampel Gelb
    } else if (next === 'green') {
      if (typeof ampelGelb === 'function') ampelGelb(false);
      limitYellow = 1;
      safetyCarHeim();
      applySpeedLimit();
      log('Gr\u00fcn. Volle Kontrolle.', 'info');
      showHudToast('GR\u00dcN');
    }
    updateFlagUi();
  }

  function updateFlagUi() {
    document.body.classList.toggle('flag-yellow', flagState !== 'green');
    const b = $('race-act-flag');
    if (b) {
      // DURCH t(), und das ist die Hausregel fuer im Code zusammengesetzte Texte: der
      // Uebersetzer laeuft ueber die Textknoten des Dokuments, und was danach per
      // textContent hineingeschrieben wird, hat er nie gesehen. Gefunden hat es der
      // Flaggentest - aber erst, als die App zufaellig auf Englisch stand.
      b.textContent = t(flagState === 'yellow' ? 'Freigeben'
                    : flagState === 'restart' ? 'Anfahrt' : 'Gelbe Flagge');
      b.classList.toggle('flagged', flagState !== 'green');
      b.classList.toggle('gedimmt', flagState === 'green' && gelbDeaktiviert());
      // Waehrend der Anfahrt ist der Knopf gesperrt: die Ampel laeuft, ein zweites
      // Umschalten mitten hinein waere ein Zustand, den niemand gemeint hat.
      b.disabled = flagState === 'restart';
    }
    const el = $('race-flag');
    if (el) {
      // Der Autopilot wird HIER angeschrieben und nicht in einer eigenen Kachel: der
      // Flaggenstreifen ist die einzige Anzeige, die waehrend Gelb etwas Neues sagt, und
      // ein Auto, das von selbst Gas gibt, ohne dass das irgendwo steht, sieht beim ersten
      // Mal wie ein durchgehendes Auto aus.
      //
      // DIE BEDINGUNG STAND HIER ABGESCHRIEBEN, mit dem Vermerk: waeren es drei Stellen,
      // gehoerte eine Funktion daraus. Mit der Einfuehrungsrunde sind es drei, also fragt
      // die Anzeige jetzt die Regelung - autopilotGrund() in 50-drive.js, direkt gerufen,
      // weil Funktionsdeklarationen ueber den einen Skriptblock hinweg hochgezogen werden
      // und 50 ohnehin vor 90 gebaut wird.
      //
      // Und die Einfuehrungsrunde steht MIT DRIN, aus demselben Grund, der schon fuer Gelb
      // aufgeschrieben war: ein Auto, das von selbst Gas gibt, ohne dass das irgendwo steht,
      // sieht beim ersten Mal wie ein durchgehendes Auto aus.
      const grund = autopilotGrund();
      const flaggenText = flagState === 'yellow' ? (grund === 'yellow' ? 'GELB · AUTOPILOT' : 'GELB')
                     : flagState === 'restart' ? 'ANFAHRT'
                     : grund === 'formation' ? 'EINFÜHRUNGSRUNDE · AUTOPILOT'
                     : grund === 'aufstellen' ? 'AUFSTELLUNG · AUTOPILOT'
                     : raceFormationLap ? 'EINFÜHRUNGSRUNDE' : '';
      // v1.4.33: unter einem automatischen Gelb (74b-autogelb.js) steht dahinter, wer neben der Bahn ist
      // bzw. wann die Anfahrt kommt. Der Zusatz ist schon uebersetzt; er wird nur bei Aenderung gesetzt.
      const agText = flagState === 'yellow' && typeof autoGelbBannerText === 'function' ? autoGelbBannerText() : '';
      el.textContent = flaggenText ? t(flaggenText) + (agText ? ' · ' + agText : '') : '';
      el.style.display = el.textContent ? '' : 'none';
    }
  }

  // Aus Gelb heraus wird nicht einfach umgeschaltet, sondern angefahren: dieselbe Ampel wie
  // beim Start, damit der Moment, ab dem wieder ueberholt werden darf, fuer alle derselbe
  // und sichtbar ist. Echtes FIA/GT3-Muster: 5 rote Lampen je Sekunde (1..5), dann eine
  // zufaellige 1-3 s Pause, dann gehen alle aus = Start (kein Gruen).
  // v1.4.33: eine Generation je Anfahrt. Die automatische Gelbe Flagge (74b-autogelb.js) kann waehrend
  // einer Anfahrt wieder Gelb ausrufen und kurz danach erneut anfahren; die Zeitgeber der ERSTEN Anfahrt
  // pruefen sonst nur flagState === 'restart' und schalteten die zweite zu frueh auf Gruen.
  let yellowRestartGen = 0;
  function yellowRestart() {
    if (flagState !== 'yellow') return;
    // Freies virtuelles Fahren (kein Rennen, aus PR 4 von gnen54): Gelb endet sofort mit Gruen, ohne
    // Anfahrt-Ampel - die gehoert zum Rennen ("wenn ich die Gelbphase abbreche, kommt die Startampel").
    if (typeof vfAktiv === 'function' && vfAktiv() && raceState === 'idle') { setFlag('green'); return; }
    flagState = 'restart';
    const gen = ++yellowRestartGen;
    updateFlagUi();
    const verzog = 1000 + Math.random() * 2000;
    for (let i = 1; i <= 5; i++) {
      rennZeitTimeout(() => {
        if (flagState !== 'restart' || gen !== yellowRestartGen) return;
        setRaceLights(i);
        ampelTon(440 + (i - 1) * 60, 0.18, 'square', 0.18);
      }, 600 + (i - 1) * 1000);
    }
    // Nach der 5. Lampe (600 + 4*1000 = 4600 ms) die zufaellige Pause, dann alle aus.
    rennZeitTimeout(() => {
      if (flagState !== 'restart' || gen !== yellowRestartGen) return;
      setRaceLights('go');
      ampelTon(880, 0.35, 'square', 0.22);
      setFlag('green');
      rennZeitTimeout(() => setRaceLights(0), 900);
    }, 4600 + verzog);
  }

  // ---- Rennwuerze ----
  //
  // Warum ueberhaupt: zwei Ghosts mit gleicher Einstellung fahren gleich schnell, ewig
  // hintereinander, und nichts passiert. Ein Rennen entsteht nicht aus Zufall allein,
  // sondern daraus, dass Abstaende sich AENDERN und dass Naehe etwas bewirkt. Deshalb sind
  // es fuenf Bausteine und nicht ein Rauschen:
  //
  //   1. TAGESFORM   Ein begrenzter Zufallslauf je Auto, alle paar Sekunden fortgesetzt.
  //                  Sorgt fuer streuende Rundenzeiten - der Grundstoff, aus dem Abstaende
  //                  entstehen. Ein reines Rauschen pro Takt waere unsichtbar, weil es
  //                  sich innerhalb einer Runde wegmittelt; ein Zufallslauf haelt an.
  //   2. FEHLER      Selten, kurz, deutlich: beim Anbremsen einer Kurve verliert das Auto
  //                  fuer eine halbe Sekunde Tempo. Das ist der Moment, in dem ein
  //                  Rueckstand entsteht, den man SIEHT - anders als bei langsam
  //                  auseinanderdriftenden Rundenzeiten.
  //   3. WINDSCHATTEN Dicht hinter einem anderen wird man schneller. Das ist der Baustein,
  //                  der Ueberholvorgaenge aus der POSITION entstehen laesst statt aus dem
  //                  Wuerfel: wer aufholt, holt schneller weiter auf.
  //   4. ATTACKE     Wer lange klebt, versucht es - auf der anderen Seite der Ideallinie,
  //                  mit einem kurzen Schub. Ohne diesen Baustein kaeme der Verfolger bis
  //                  auf einen Meter und blieb dort, weil beide dieselbe Linie fahren.
  //   5. GUMMIBAND   Der Fuehrende wird gebremst, proportional zum Vorsprung und begrenzt.
  //                  Haelt das Feld zusammen, ohne die Reihenfolge zu verfaelschen.
  //
  // Alles skaliert mit EINEM Regler, und auf 0 ist jeder Baustein wirkungslos - das ist
  // die Einstellung, in der die Ideallinie und die Querablage gemessen werden koennen.
  // Alle Bausteine aus, als Objekt zum Ueberschreiben. Ein Prueffstand, der das
  // Fahrverhalten OHNE Zutaten messen will, nimmt das - und ein sechster Baustein laesst
  // dann nicht neun Prueffstaende still durchfallen, weil jeder seine eigene Liste haette.
  const WUERZE_AUS = { wuerzeUeberholen: false, wuerzeAbstand: false, wuerzeForm: false,
                       wuerzeFehler: false, wuerzeWindschatten: false,
                       wuerzeVerteidigen: false, wuerzeBlau: false,
                       wuerzeStart: false, fahrer: 0 };
  function wuerzeAn() {
    return !!(ghostCfg.wuerzeUeberholen || ghostCfg.wuerzeAbstand || ghostCfg.wuerzeForm
              || ghostCfg.wuerzeFehler || ghostCfg.wuerzeWindschatten
              || ghostCfg.wuerzeVerteidigen || ghostCfg.wuerzeBlau
              || ghostCfg.wuerzeStart);
  }

  const SPICE_FORM_MS = 2600;      // wie oft die Tagesform fortgeschrieben wird
  const SPICE_FORM_AMP = 0.075;    // volle Wuerze: +/- 7.5 % Dauertempo
  const SPICE_FORM_STEP = 0.03;    // Schrittweite des Zufallslaufs
  const SPICE_MISTAKE_P = 0.055;   // Wahrscheinlichkeit je angebremster Kurve
  const SPICE_MISTAKE_MS = [420, 900];
  const SPICE_MISTAKE_CUT = 0.45;  // wieviel Tempo der Fehler kostet
  const SPICE_SLIP_TILES = 1.3;    // bis hierher wirkt Windschatten
  const SPICE_SLIP_GAIN = 0.11;
  const SPICE_ATTACK_MS = 2600;
  // let statt const, aus demselben Grund wie SPICE_ATTACK_RANGE weiter unten: der neue
  // Rennhaerte-Regler (siehe ghostRennhaerteAnwenden()) skaliert sie, und ein Pruefaufruf
  // soll sie ausserdem gezielt setzen koennen.
  let SPICE_ATTACK_ARM_MS = 900;  // so lange muss man kleben, bevor es losgeht
  let SPICE_ATTACK_P = 0.45;      // und dann wird gewuerfelt, sonst ist es kein Rennen
  // WIE NAH "in Reichweite" ist, und das MUSS ueber SPICE_GAP_MIN liegen.
  //
  // Vorher stand hier 0,9 als Zahl im Code, waehrend der Abstandhalter ab 0,7 lupft (plus
  // Zuschlag beim Annaehern). Das Angriffsfenster war damit 0,2 Kacheln breit, und der
  // Abstandhalter druckte den Verfolger genau daraus heraus - er pendelte um 0,8, wurde
  // gelupft, fiel zurueck, und eine Attacke kam fast nie zustande. Zwei Regeln, die
  // dasselbe Band bestreiten.
  //
  // 1,3 loest es an der richtigen Stelle: der Abstandhalter sagt weiter "nicht kleben", die
  // Attacke sagt "du bist in Reichweite". Waehrend einer Attacke ist der Abstandhalter aus,
  // der Verfolger darf also heran - genau dafuer ist die Ausnahme dort.
  // let und nicht const, damit ein Prueflauf sie sweepen kann - sie und SPICE_GAP_MIN
  // bestreiten dasselbe Band, und welches Paar taugt, ist eine Messung und keine Meinung.
  let SPICE_ATTACK_RANGE = 1.3;
  function attackRangeSetzen(v) { SPICE_ATTACK_RANGE = v; }
  function attackRangeLesen() { return SPICE_ATTACK_RANGE; }
  function attackPSetzen(v) { SPICE_ATTACK_P = v; }
  function attackPLesen() { return SPICE_ATTACK_P; }
  function attackArmMsSetzen(v) { SPICE_ATTACK_ARM_MS = v; }
  function attackArmMsLesen() { return SPICE_ATTACK_ARM_MS; }
  // WIE OFT gewuerfelt wird. Vorher alle 4000 ms: bei Wuerze 0,4 ist die
  // Wahrscheinlichkeit 0,18 je Versuch, also eine Attacke pro 22 Sekunden durchgehenden
  // Klebens. Das liest sich nicht als Rennen, sondern als Kolonne.
  //
  // 1200 ms ergeben bei Wuerze 0,4 eine Wartezeit von 6,7 Sekunden und bei voller Wuerze
  // 2,7 - oft genug, um es zu sehen, selten genug, dass es nicht im Sekundentakt zerrt. Die
  // Wahrscheinlichkeit selbst bleibt, damit die Wuerze weiter der eine Regler ist.
  const SPICE_ATTACK_RETRY_MS = 1200;
  const SPICE_ATTACK_GAIN = 0.07;
  // ERST AUSWEICHEN, DANN BESCHLEUNIGEN. Vorher kamen Seitenversatz und Temposchub
  // gleichzeitig, also schob der Angreifer, solange er noch genau hinter dem anderen lag -
  // und dann beruehren sich zwei Autos, statt aneinander vorbeizufahren. 400 ms sind bei
  // GHOST_BIAS_STEP genug, um den Versatz aufzubauen.
  const SPICE_ATTACK_SIDE_MS = 400;
  // Wie stark Angreifer und Vorausfahrender zur Seite gehen. Getrennt von der Ideallinie:
  // das ist ein Ausweichen und keine Linienwahl, und es haengt deshalb an ghostCfg.lateral -
  // dem Regler, der ausdruecklich "Querablage gegen Rammen" heisst. Vorher war der
  // Seitenversatz des Angreifers mit ghostCfg.line skaliert: stand die Ideallinie auf 0,
  // fuhr er OHNE Versatz in den Vorausfahrenden.
  const GHOST_PASS_STEER = 0.8;
  // Die aeussere Spur waehrend eines Ueberholmanoevers. 1,0 ist der Anschlag von Byte 7 -
  // mehr gibt es nicht, und die Begruendung steht an der Anwendungsstelle.
  const SPUR_PASS_AUSSEN = 1.0;

  // ---- UND DER REGLER BLEIBT ZUSTAENDIG ------------------------------------------
  //
  // Der erste Anlauf schrieb SPUR_PASS_AUSSEN fest hin. Damit waere "seitlicher Versatz"
  // fast ein toter Regler geworden - er haette nur noch die Tagesform-Ablage (g.bias)
  // skaliert, waehrend genau er der Regler ist, den der Nutzer auf 200 Prozent gestellt
  // hat. Ein Regler, dessen Zahl nichts mehr tut, ist schlimmer als keiner: man dreht ihn
  // und sucht die Wirkung im Auto.
  //
  // GEDECKELT auf den Anschlag, weil Byte 7 nicht mehr kann. Bei der Vorgabe von 2,0 mal
  // GHOST_PASS_STEER 0,8 sind das 1,6 - also genau 1,0 nach dem Deckel, die volle aeussere
  // Spur. Wer den Regler herunterdreht, bekommt weniger; wer ihn hochdreht, bekommt nicht
  // mehr als das Auto kann, und das ist die Wahrheit und keine Beschneidung.
  function passAussen() {
    return Math.min(SPUR_PASS_AUSSEN, ghostCfg.lateral * GHOST_PASS_STEER);
  }

  // ---- 1. UEBERHOLEN ALS SEQUENZ ----------------------------------------------------
  //
  // Vorher war eine Attacke ein ZUSTAND von 2,6 s: Seitenversatz und Temposchub, dann
  // vorbei - unabhaengig davon, ob das Manoever geglueckt war. Genau die fehlende
  // Abbruchbedingung erzeugt das Nebeneinander-Kleben, in dem Beruehrungen passieren: zwei
  // Autos auf gleicher Hoehe, keines gibt nach, und nach 2,6 s hoert der Versatz einfach auf.
  //
  // Jetzt vier Phasen mit Ausgang:
  //
  //   raus    Seitenversatz aufbauen, NOCH KEIN Schub. 400 ms.
  //   vorbei  Schub an, Versatz gehalten.
  //   rein    vorne heraus - Versatz faehrt ueber 700 ms zurueck auf die eigene Linie.
  //   Abbruch nach 5 s nicht vorbei: Schub aus, einordnen, und eine laengere Sperre, damit
  //           er es nicht sofort wieder versucht. Ein Ghost, der es dreimal in Folge
  //           probiert und dreimal daneben liegt, ist genau der, der rammt.
  const SPICE_PASS_MAX_MS = 5000;      // so lange darf ein Versuch dauern
  const SPICE_PASS_TUCK_MS = 700;      // so lange dauert das Einordnen

  // ====================================================================================
  // DIE LICHTHUPE VOR DEM UEBERHOLMANOEVER
  // ====================================================================================
  //
  // BESTELLT: "Bevor Ghosts zum Ueberholen ansetzen, sollen sie Lichthupe machen."
  //
  // BEVOR heisst hier wirklich vorher, und dafuer gibt es eine eigene Phase. Der Ablauf war
  // raus -> vorbei -> rein; jetzt steht 'ansage' davor, und in ihr bewegt sich das Auto
  // NICHT zur Seite - es kuendigt an und faehrt erst danach heraus. Ein Blitzen waehrend
  // des Ausschwenkens waere keine Ankuendigung, sondern eine Begleitung.
  //
  // ---- WAS EIN SCHEINWERFER-BIT HERGIBT --------------------------------------------
  //
  // Das Protokoll hat GENAU EIN Bit fuer die Scheinwerfer (LIGHT_HEAD, 20-protocol.js),
  // also kein Fernlicht, das man aufblenden koennte. Und ein Ghost faehrt mit Licht AN.
  // Eine Lichthupe ist hier deshalb ein kurzes AUS - dasselbe, was die Lichthupe des
  // Fahrers tut, und dort steht die Begruendung schon (resolveLights in 70-race.js).
  //
  // ---- ZWEI IMPULSE UND NICHT DREI -------------------------------------------------
  //
  // Der Fahrer bekommt drei Impulse von 220 ms mit 130 ms Pause, also 920 ms. Fuer einen
  // Ghost sind zwei genug, und der Grund ist keine Kosmetik, sondern Zeit: die Ansage
  // laeuft VOR dem Manoever, und jede Millisekunde davon ist eine, in der der Verfolger
  // hinter dem anderen klebt, ohne auszuweichen. 570 ms sind zwei klare Impulse und eine
  // knappe halbe Sekunde.
  //
  // Dieselbe Impulslaenge wie beim Fahrer, damit es auf dem Tisch als dieselbe Geste
  // erkennbar ist - zwei verschieden getaktete Lichthupen im selben Rennen waeren zwei
  // Zeichen, und man wuesste nicht, welches was heisst.
  const HUPE_AN_MS = 220;
  const HUPE_AUS_MS = 130;
  const HUPE_IMPULSE = 2;
  const HUPE_PERIODE_MS = HUPE_AN_MS + HUPE_AUS_MS;
  // Die letzte Pause zaehlt nicht mit: nach dem zweiten Impuls ist die Ansage vorbei.
  const SPICE_ANSAGE_MS = HUPE_IMPULSE * HUPE_PERIODE_MS - HUPE_AUS_MS;

  // Ist das Licht in diesem Augenblick AUS, weil gehupt wird? seit ist die verstrichene
  // Zeit seit dem Beginn der Ansage.
  //
  // VORWAERTS gerechnet und nicht aus der Restzeit: rechnet man rueckwaerts, kommt der
  // erste Impuls am Ende. Genau dieser Fehler steht bei der Lichthupe des Fahrers
  // ausdruecklich im Kommentar, und er ist hier derselbe.
  function hupeDunkel(seit) {
    if (!(seit >= 0) || seit >= SPICE_ANSAGE_MS) return false;
    return (seit % HUPE_PERIODE_MS) < HUPE_AN_MS;
  }

  // ---- EIN MERKER UND KEINE UHRFRAGE ----------------------------------------------
  //
  // DER FEHLER, DEN DAS BEHEBT, war gemessen und nicht offensichtlich: die erste Fassung
  // rechnete hier `hupeDunkel(rennZeitJetzt() - g.ansageSeit)`. In der Rennsimulation ist
  // Date.now aber GEFAELSCHT - simSchritt() setzt es auf seine eigene Uhr und stellt es im
  // finally zurueck (90b-sim.js). ghostTick() laeuft innerhalb dieses Fensters, simZeichnen()
  // und simZustand() laufen ausserhalb.
  //
  // Eine Funktion, die die Uhr selbst fragt, gibt also je nach Aufrufer eine andere Antwort:
  // g.ansageSeit stammt von der gefaelschten Uhr, rennZeitJetzt() beim Zeichnen von der echten,
  // und die Differenz ist Unsinn. Gemessen: 650 Takte in der Ansage und NULL dunkle - auf
  // der Karte haette es nie geblitzt.
  //
  // Also wird die Entscheidung dort getroffen, wo die Uhr stimmt (in ghostTick), und alle
  // anderen lesen einen Merker. Dieselbe Bauform wie car.railLight, aus demselben Grund.
  function ghostHupeSetzen(g, now) {
    g.hupt = !!(g.attackUntil && g.passPhase === 'ansage'
                && hupeDunkel(now - (g.ansageSeit || 0)));
  }

  // Hupt dieses Auto gerade? Eine Stelle, weil die Frage an drei gestellt wird - das
  // Lichtbyte, der Prueflauf und die Karte.
  function ghostHupt(car) {
    return !!(car && car.ghost && car.ghost.hupt);
  }
  // Wie weit voraus nach der naechsten Kurve gesucht wird, wenn beide Seiten frei sind.
  // Vier Kacheln sind bei 43 cm gut anderthalb Meter - weiter voraus entscheidet man nicht,
  // auf welcher Seite man JETZT vorbeigeht.
  const SPICE_SEITE_VORAUS = 4;

  // ====================================================================================
  // GELEGENHEIT STATT WUERFEL: GEBAUT, GEMESSEN, VERWORFEN
  // ====================================================================================
  //
  // Angesetzt wird nach 900 ms Kleben alle 1200 ms mit fester Wahrscheinlichkeit. Der
  // naheliegende Einwand: das fragt nicht, ob ueberhaupt Platz zum Vorbeikommen ist - ein
  // Versuch, der zwanzig Zentimeter vor dem Kurveneingang beginnt, ist der, der als "sie
  // haben sich ewig geschoben" endet.
  //
  // Gebaut war ein Gelegenheitsfaktor aus Reststrecke bis zur naechsten engen Kachel
  // (ghostAheadTightest mit groesserer Tiefe) und Annaeherungsrate. Gemessen, vier Autos,
  // 90 s, je drei Laeufe, mit der Seitenwache getrennt geschaltet:
  //
  //     Variante                Ber/min   Ueb/min   Ber je Ueb
  //     nichts davon             17,6       7,8        2,33
  //     nur Seitenwache          17,8      10,9        1,62
  //     nur Gelegenheit (3)       3,3       1,8        2,20
  //     nur Gelegenheit (1)       6,0       3,1        1,99
  //     beides                    2,4       1,3        2,17
  //
  // DER FAKTOR IST EIN REINER UNTERDRUECKER: er senkt Beruehrungen und Ueberholmanoever im
  // gleichen Verhaeltnis (2,2 gegen 2,33 - unveraendert), es passiert nur insgesamt weniger.
  // Der Grund ist die Strecke: auf dreizehn Kacheln mit neun Kurven gibt es keine drei
  // Kacheln Gerade, also gibt es nach dieser Regel nie eine Gelegenheit. Und er widerspricht
  // einer schon gemessenen Entscheidung - seit v0.5.44 haengt die Erlaubnis ausdruecklich
  // NICHT an der Kachelart, sondern am freien Platz, und genau aus diesem Grund.
  //
  // Die Seitenwache dagegen bleibt, und ihre Zahlen sahen gut aus: gleiche Beruehrungen,
  // 40 Prozent mehr Ueberholmanoever, 30 Prozent weniger Beruehrungen je Manoever.
  //
  // NACHTRAG, UND ER GEHOERT DAZU: das Rauschen dieser Sonde ist spaeter gemessen worden
  // (drei IDENTISCHE Einstellungen, siehe ghostSweep in 93-testbench.js) und liegt bei 41
  // Prozent auf den Beruehrungen und 17 Prozent auf den Ueberholmanoevern. Die 40 Prozent
  // oben sind damit NICHT belegt - sie liegen in derselben Groesse wie der Unterschied
  // zweier gleicher Laeufe.
  //
  // Die Wache bleibt trotzdem, und zwar aus dem Grund, der keine Messung braucht: in eine
  // Seite hineinzuschwenken, auf der schon ein Auto liegt, ist falsch, egal was die Statistik
  // dazu sagt. Belegt ist der MECHANISMUS durch den Selbsttest ("eine belegte Seite gilt als
  // belegt"), nicht die Rate. Die Gelegenheitsrechnung ist dagegen um einen FAKTOR
  // eingebrochen (17,6 auf 3,3 Beruehrungen bei 7,8 auf 1,8 Ueberholmanoevern) - das liegt
  // weit ausserhalb des Rauschens und bleibt ein gueltiger Befund.

  // ====================================================================================
  // VERTEIDIGEN, UND ZWAR EINMAL
  // ====================================================================================
  //
  // Bisher gibt der Vorausfahrende IMMER nach: der Angreifer schreibt ihm yieldSide auf das
  // Auto, und zwar auf die Gegenseite seines eigenen Versatzes. Das ist der groesste
  // Unterschied zu einem Rennen - ein Feld, in dem niemand seine Position verteidigt, ist
  // eine Kolonne mit Reihenfolgewechseln.
  //
  // NEU, und mit Absicht klein: mit SPICE_DEFEND_P deckt der Vorausfahrende die angegriffene
  // Seite EINMAL ab, statt zu weichen. Kein Hin-und-Her-Wedeln - die Bahn ist 25 cm breit,
  // zwei Autos brauchen 30,4 Prozent davon, und Wedeln waere auf dieser Breite ein Rammen
  // mit Ansage. Der Angreifer entscheidet daraufhin neu: einmal die Seite wechseln, wenn die
  // andere frei ist, sonst abbrechen (der Abbruchweg mit seiner 6-Sekunden-Sperre ist der,
  // den es ohnehin gibt).
  //
  // IMMER NACHGEBEN BLEIBT PFLICHT in vier Faellen, und keiner davon ist Geschmack:
  //
  //   unter Gelb           dort gilt mittig fahren, damit man ein Auto dazwischenstellen kann
  //   in der Boxengasse    pitAusweichenSetzen() schreibt dort ohnehin jede 400 ms neu
  //   beim Ueberrundet-Werden   dafuer gibt es die blaue Flagge weiter unten
  //   das Fahrerauto       es laesst sich nicht steuern; ein yieldSide darauf ist wirkungslos
  const SPICE_DEFEND_P = 0.5;          // wie oft verteidigt wird, wenn es erlaubt ist

  // ====================================================================================
  // FAHRERCHARAKTER: VIER FAKTOREN UND EIN BOXENFENSTER, JE AUTO
  // ====================================================================================
  //
  // WAS FEHLTE: alle Ghosts sind derselbe Fahrer. Es gibt car.ghostSpeed (ein Tempo je
  // Auto) und car.learn, alles andere steht in EINEM globalen ghostCfg - dieselbe
  // Angriffslust, dieselbe Fehlerneigung, dasselbe Boxenfenster fuer jeden. Zwei Autos mit
  // gleicher Einstellung fahren deshalb gleich, und das Feld wirkt als Kolonne.
  //
  // FUENF WERTE, und jeder skaliert genau eine Groesse, die es schon gibt - kein neues
  // Verhalten, sondern das vorhandene unterschiedlich eingestellt:
  //
  //   angriff        die Wahrscheinlichkeit, ein Ueberholmanoever anzusetzen
  //   verteidigung   die Wahrscheinlichkeit, die angegriffene Seite zu decken
  //   fehler         die Wahrscheinlichkeit, sich zu verbremsen
  //   kurvenAbzug    der Tempoabzug in Kurven. UNTER 1 heisst mutiger: er gibt weniger
  //                  Tempo ab. Der Name sagt, was er multipliziert, und nicht, wie es sich
  //                  anfuehlt - "Mut" waere ein Wert, bei dem groesser besser ist, und
  //                  genau diese Umkehrung vergisst man beim naechsten Lesen.
  //   pitVersatz     Runden, um die das Boxenfenster dieses Autos verschoben ist
  //
  // BIS v2.1.29 JE RENNEN NEU GEWUERFELT. Seit v2.1.36 BESTELLT (29.12.2026, Vorschlag 2.2): "Ein Auto
  // sollte überall derselbe Fahrer sein". Die Werte folgen jetzt dem Fahrertyp des Autos (kiCharakter in
  // 98j-ki-persoenlichkeit.js) und bleiben ueber alle Rennen gleich. Eingetragen werden sie im
  // car.ghost-Literal von startGhost() - das ist der EINZIGE Startweg, den echtes Rennen (launchGhosts)
  // und Rennsimulation (simStart) gemeinsam haben - und nachgezogen, wenn jemand den Fahrer oder den
  // Regler verstellt.
  //
  // DIE SPANNE IST SCHMAL, und das ist Absicht: +/-25 Prozent auf eine Wahrscheinlichkeit
  // sind im Rennen sichtbar, ohne dass ein Auto zum Statisten wird.
  function charakterZiehen(car) { return typeof kiCharakter === 'function' && kiStaerke(car) > 0 ? kiCharakter(car) : Object.assign({}, CHARAKTER_EINS); }
  function ghostFahrerSetzen(stufe) {
    ghostCfg.fahrer = stufe;
    for (const c of garage) if (c.ghost && c.role === 'ghost') c.ghost.charakter = charakterZiehen(c);
  }

  // Der Charakter eines Autos, oder die Eins, wenn es keinen hat. EIN Zugang, damit jeder
  // Aufrufer denselben Rueckfall bekommt: ohne Schalter, ohne Ghost-Satz und beim
  // Fahrerauto gilt ueberall 1,0 - also genau das Verhalten von vorher.
  // ---- STARTREAKTION: nicht alle loesen gleichzeitig aus ---------------------------
  //
  // Es gab kein Reaktionsmodell: alle Ghosts fahren im selben Takt los, sobald gruen ist.
  // Der Start ist aber das erste, was man von einem Rennen sieht - und gemessen ist er
  // ohnehin die dichteste Phase (in den ersten zehn Sekunden 82 Beruehrungen je Minute
  // gegen 34 im Dauerbetrieb, und dabei 2 statt 24 Ueberholmanoever: ein Schiebehaufen).
  //
  // 80 bis 300 ms sind die Spanne, die ein Mensch am Startknopf auch hat. Danach gilt fuer
  // 2,5 s ein Vorsichtsfaktor - die erste Kurve ist die, in der ein Feld sich selbst
  // aufraeumt oder eben nicht. 2500 ms sind dieselbe Zahl, mit der GHOST_START_ENG_MS die
  // Zweispurigkeit am Start begruendet, und aus demselben Grund: nach zwei Kacheln ist die
  // erste Kurve durch.
  //
  // NUR IM ECHTEN RENNEN, und das gehoert gesagt: es haengt an raceStartedAt, das
  // raceGreen() setzt. simStart() geht nicht durch raceGreen - die Kennzahlensonde sieht
  // diesen Baustein also nicht, und eine Messung dazu waere eine Messung von nichts.
  // ---- TEMPO-STREUUNG, STARTVERSATZ, PAAR IN DER KURVE (v0.9.5, experimentell) ---------
  // Streuung: nur auf der Geraden (BESTELLT "im Schnitt minimal schneller auf der Geraden"),
  // Faktor 1 + Prozent * tempoZ. Bei 0 % genau 1 - das Fahrverhalten bleibt dann bitgleich.
  function ghostStreuFaktor(car) {
    const p = ghostCfg.tempoStreuung || 0;
    const g = car && car.ghost;
    if (!p || !g || typeof g.tempoZ !== 'number') return 1;
    if (ghostTurnOf(car.tileCode)) return 1;          // in Kurven gleich
    return 1 + (p / 100) * g.tempoZ;
  }
  // ---- Ghost-Presets (v0.9.56): Stufe statt feiner Prozentzahl ---------------------
  //
  // Drei Stufen je Auto - Einfach/Mittel/Schnell -, die nur das GERADENTEMPO aendern.
  // In Kurven und Haarnadeln gilt immer das Mittel-Tempo (0,55), damit alle Stufen in der
  // Kurve gleich schnell sind und die Kurvendrosselung dieselbe bleibt. Zurueckkommt ein
  // Faktor auf der Geraden (0,45/0,55/0,65) und sonst das Mittel-Tempo.
  // ---- NPC-STUFE MAX (v1.1.42, WIP) --------------------------------------------------------
  // BESTELLT: "Fuehre fuer NPCs eine vierte Schwierigkeitsstufe ein, bei der sie weiterhin alle Regeln
  // befolgen zur Minimalgeschwindigkeit global und Maximalgeschwindigkeit in der Haarnadel, aber auf den
  // Geraden und in den anderen Kurven so schnell wie moeglich fahren. Name 'MAX' mit WIP-Label. Bestimme
  // eine Maximalgeschwindigkeit in Radius-1- und Radius-2-Kurven sowie auf Geraden und gib mir dafuer
  // Slider im NPC-Menue. Dazu den Bremspunkt (Beginn des Kurventeils, eine Schiene vor der Kurve).
  // Vorschlag: Radius 1 so schnell wie NPCs auf Stufe 65 %, Bremspunkt eine Schiene vor der Kurve, auf der
  // Geraden Full Speed."
  // Startwerte: Gerade 1,0 (Vollgas); Radius 1 = 0,52 = Stufe 65 % mit dem Kurvenabzug 20 % (0,65 x 0,8);
  // Radius 2 = 0,8 (dreifacher Radius: gleiche Querkraft erst beim 1,7-fachen Tempo - 0,8 ist vorsichtig);
  // Bremspunkt eine Schiene vorher. Haarnadel und Engstelle (und die zwei Teile davor) laufen ueber die
  // normale NPC-Logik: Kurvenabzug, Obergrenze haarnadelMax, Mindesttempo. Unter Gelb und in der
  // Einfuehrungsrunde fahren MAX-NPCs wie alle anderen.
  // Die Regler im NPC-Menue. AUS DEM MARKUP lesen und dann auf input hoeren. Hier und nicht in 80-sound.js:
  // dort ist ghostCfg beim Laden noch nicht angelegt (Totzone), und der Fehler brach das Laden ab.
  // v1.2.5: das Motormodell eines MAX-NPCs. Das NPC-Modell ist eine Kopie von Spieler 1s Abstimmung, und das
  // gesendete Gas ist sein Tempoanteil - auf einer 43-cm-Geraden (0,3-0,5 s) kam es von 0,5 kaum hoeher, weil Schub
  // mit dem Tempo faellt und jedes Hochschalten 120 ms ohne Antrieb kostet. MAX bekam deshalb keine Schaltpause
  // (bleibt so, siehe den Fix aus 1.2.32 in 40-physics.js: Schaltvorgang ohne Pause im selben Takt fertig).
  // v1.2.5: NPCs schalten frueher zurueck (5200 statt 4200/min). Sie fahren meist 35-60 % und blieben sonst in einem
  // Gang - man hoerte keine Gaenge. 5200 und nicht hoeher: nach dem Hochschalten (bei 8800) faellt die Drehzahl auf
  // 5585 (1->2) bis 7170 (5->6); laege die Grenze darueber, schaltete der NPC sofort zurueck und pendelte.
  const NPC_RUECKSCHALT_RPM = 5200;
  // ---- BESCHLEUNIGUNG UND BREMSE DER NPCs (v1.3.5) -------------------------------------------------
  // BESTELLT: "MAX-NPC-Schwierigkeitsmodus pruefen: er darf schnellere Beschleunigung und bessere Bremsen haben,
  // naemlich Arcade. Ansonsten sollen NPCs mit Sim+-Beschleunigungs- und Bremsparametern fahren."
  // Bis 1.3.4 fuhr jeder NPC mit der Abstimmung von Spieler 1 (wer Realismus GT3 fuhr, hatte langsame NPCs, wer
  // Arcade fuhr, schnelle), und MAX mit maxBeschl (Regler, ab Werk 2,0) mal Spieler 1s Beschleunigungsfaktor.
  // Jetzt feste Werte aus den Presets, unabhaengig von Spieler 1: MAX = Arcade, alle anderen Stufen = Sim+.
  // Was das NPC-Motormodell davon liest (alles Laengsdynamik, die Querlogik bleibt unberuehrt):
  //   setting-zero-to-top -> launchAnchorTimeS (Anfahrzeit, mit calibrateAccel)
  //   phys-accel          -> accelerationFactor
  //   setting-coast-drag  -> coastDragPerS (Ausrollen, Teil der Kalibrierung)
  //   setting-brakepower  -> brakeDecelBase/brakeDecelAero (mal der Grundbremse, wie der Regler)
  //   phys-brake-tau      -> useTauBrems (Bremsaufbau)
  // Nicht: setting-topspeed (Gasfaktor des Fahrersticks; ein NPC sendet seinen Tempoanteil), Lenkung, Reifen.
  // Der Regler "MAX: Beschleunigung" (maxBeschl) ist entfallen: ein Faktor obendrauf waere nicht mehr Arcade,
  // und ein gespeicherter alter Wert (ab Werk 2,0) haette die Arcade-Beschleunigung still verdoppelt.
  const NPC_MOTOR_PRESET = { max: 'arcade', normal: 'simplus' };
  function npcMotorWerte(art) {
    const p = PRESETS[NPC_MOTOR_PRESET[art] || 'simplus'];
    const v = p ? p.v : {};
    const brems = +v['setting-brakepower'] || 1;
    return { launchAnchorTimeS: +v['setting-zero-to-top'], accelerationFactor: +v['phys-accel'],
             coastDragPerS: +v['setting-coast-drag'], useTauBrems: +v['phys-brake-tau'],
             brakeDecelBase: BASE_BRAKE.base * brems, brakeDecelAero: BASE_BRAKE.aero * brems };
  }
  // Gerufen in jedem NPC-Takt, ARBEITET aber nur beim Wechsel der Stufe (oder wenn die Konfiguration neu von
  // Spieler 1 kopiert wurde und die Marke npcMotorArt fehlt): Latenz, keine neue Arbeit im 45-ms-Takt.
  // calibrateAccel() (30 Anfahrsimulationen) nur, wenn Anfahrzeit oder Ausrollen sich wirklich aendern.
  function ghostMaxMotor(car, e) {
    const g = car.ghost;
    if (!g || !e) return;
    const art = ghostIstMax(car) ? 'max' : 'normal';
    if (e.config.npcMotorArt === art) return;
    if (g.basisShiftMs === undefined) g.basisShiftMs = e.config.shiftMs;
    const w = npcMotorWerte(art);
    const neuKalib = w.launchAnchorTimeS !== e.config.launchAnchorTimeS || w.coastDragPerS !== e.config.coastDragPerS;
    Object.assign(e.config, w);
    e.config.downshiftRpm = NPC_RUECKSCHALT_RPM;
    e.config.shiftMs = art === 'max' ? 0 : g.basisShiftMs;
    e.config.npcMotorArt = art;
    if (neuKalib && typeof e.calibrateAccel === 'function') e.calibrateAccel();
  }
  [['ghost-max-gerade', 'maxGerade'], ['ghost-max-r1', 'maxR1'], ['ghost-max-r2', 'maxR2']].forEach(([id, feld]) => {
    const el = $(id);
    if (!el) return;
    const an = () => {
      ghostCfg[feld] = parseFloat(el.value);
      if ($(id + '-val')) $(id + '-val').textContent = Math.round(ghostCfg[feld] * 100) + '%';
    };
    el.addEventListener('input', an);
    an();
  });
  if ($('ghost-max-bremspunkt')) {
    const el = $('ghost-max-bremspunkt');
    const an = () => { ghostCfg.maxBremspunkt = el.value === 'teil' ? 'teil' : 'schiene'; };
    el.addEventListener('change', an);
    an();
  }
  // v2.1.36 (Vorschlag 2.2): der Fahrer in jedem NPC, aus / dezent / ausgepraegt (98j-ki-persoenlichkeit.js).
  if ($('ghost-fahrer')) {
    const el = $('ghost-fahrer'), wert = () => Math.max(0, Math.min(2, parseInt(el.value, 10) || 0));
    el.addEventListener('change', () => { ghostFahrerSetzen(wert()); renderGarage(); ghostVerhaltenSync(); });
    ghostCfg.fahrer = wert();
  }
  // v2.1.37 (Vorschlag 2.1): Schalter "Rennverhalten" (ruhig / Rennen / realistisch / Eigene Einstellungen).
  // Stellt ausschliesslich diese neun Einzelschalter; ghost-w-recovery und ghost-w-recovery-lenk bleiben unberuehrt.
  const GHOST_VERHALTEN = {
    ruhig: {
      'ghost-w-pass': false, 'ghost-w-gap': true, 'ghost-w-form': false, 'ghost-w-fehler': false,
      'ghost-w-slip': false, 'ghost-w-defend': false, 'ghost-w-blau': true, 'ghost-fahrer': '0',
      'ghost-w-start': false,
    },
    rennen: {
      'ghost-w-pass': true, 'ghost-w-gap': true, 'ghost-w-form': false, 'ghost-w-fehler': false,
      'ghost-w-slip': false, 'ghost-w-defend': false, 'ghost-w-blau': false, 'ghost-fahrer': '1',
      'ghost-w-start': false,
    },
    realistisch: {
      'ghost-w-pass': true, 'ghost-w-gap': true, 'ghost-w-form': true, 'ghost-w-fehler': true,
      'ghost-w-slip': true, 'ghost-w-defend': true, 'ghost-w-blau': true, 'ghost-fahrer': '2',
      'ghost-w-start': true,
    },
  };
  let ghostVerhaltenSperre = false;
  function ghostVerhaltenErkennen() {
    for (const stufe of ['ruhig', 'rennen', 'realistisch']) {
      const soll = GHOST_VERHALTEN[stufe];
      let passt = true;
      for (const [id, wert] of Object.entries(soll)) {
        const el = $(id);
        if (!el) { passt = false; break; }
        const ist = el.type === 'checkbox' ? !!el.checked : String(el.value);
        if (ist !== wert) { passt = false; break; }
      }
      if (passt) return stufe;
    }
    return 'eigen';
  }
  function ghostVerhaltenSync() {
    if (ghostVerhaltenSperre) return;
    const el = $('ghost-verhalten');
    if (!el) return;
    const stufe = ghostVerhaltenErkennen();
    if (el.value !== stufe) {
      el.value = stufe;
      if (typeof blaetternAuffrischen === 'function') blaetternAuffrischen();
    }
    return stufe;
  }
  function ghostVerhaltenAnwenden(modus) {
    const soll = GHOST_VERHALTEN[modus];
    if (!soll) return false;
    ghostVerhaltenSperre = true;
    try {
      for (const [id, wert] of Object.entries(soll)) {
        const el = $(id);
        if (!el) continue;
        if (el.type === 'checkbox') {
          if (el.checked !== !!wert) {
            el.checked = !!wert;
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
        } else if (String(el.value) !== String(wert)) {
          el.value = String(wert);
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      const sel = $('ghost-verhalten');
      if (sel) sel.value = modus;
    } finally {
      ghostVerhaltenSperre = false;
    }
    if (typeof blaetternAuffrischen === 'function') blaetternAuffrischen();
    if (typeof optGeaendertMarkieren === 'function') optGeaendertMarkieren($('sub-opt-ghosts'));
    if (typeof autoSicherungPlanen === 'function') autoSicherungPlanen();
    return true;
  }
  if ($('ghost-verhalten')) {
    $('ghost-verhalten').addEventListener('change', (e) => {
      if (ghostVerhaltenSperre) return;
      ghostVerhaltenAnwenden(e.target.value);
    });
    ghostVerhaltenSync();
  }
  // v2.1.37 (Vorschlag 2.1): Rennzaehler fuer echte NPCs (Testabend mit echten Autos und Rennsimulation).
  const npcRennZaehler = { versuche: 0, geschafft: 0, abgebrochen: 0, beruehrungen: 0, abfluege: 0, verhalten: 'rennen' };
  function npcRennZaehlerNeu() {
    npcRennZaehler.versuche = 0;
    npcRennZaehler.geschafft = 0;
    npcRennZaehler.abgebrochen = 0;
    npcRennZaehler.beruehrungen = 0;
    npcRennZaehler.abfluege = 0;
    npcRennZaehler.verhalten = ghostVerhaltenErkennen();
  }
  function npcRennZaehlerText() {
    const z = npcRennZaehler;
    return 'NPC-Bilanz (' + z.verhalten + '): '
      + z.versuche + ' Versuche, '
      + z.geschafft + ' geschafft, '
      + z.abgebrochen + ' abgebrochen, '
      + z.beruehrungen + ' Beruehrungen, '
      + z.abfluege + ' Abfluege.';
  }
  function ghostIstMax(car) { return !!car && car.ghostStufe === GHOST_STUFE_MAX; }
  // Zuschlag auf haarnadelMax je Abstand (Teile) vor einer Haarnadel, fuer MAX-NPCs (ghostMaxTempo).
  var MAX_HAARNADEL_RAMPE = { 2: 0.12, 3: 0.3 };   // var: ghostTick kann beim Laden vor dieser Zeile laufen
  // v2.0.48: Im PC-/Desktop-Browser fehlt Web Bluetooth das Android-CONNECTION_PRIORITY_HIGH (7,5-15 ms vs.
  // 30-60 ms WinRT-Intervall + Mehrfach-Auto-Last). Fuer echte Autos im Browser deshalb etwas frueherer Vorlauf
  // auf der Bremsrampe (3 Teile davor 0,57 statt 0,65; 2 Teile davor 0,43 statt 0,47), damit sie trotz hoeherer
  // BLE-Latenz sicher mit haarnadelMax in die Haarnadel einfahren. Android-App und Sim bleiben unveraendert.
  var MAX_HAARNADEL_RAMPE_BROWSER = { 2: 0.08, 3: 0.22 };
  function ghostMaxArt(typ) {
    if (typ === undefined || typ === null) return 'gerade';
    if (tileTightness(typ) >= 2) return 'haarnadel';
    if (tileTightness(typ) >= 1) return 'r1';
    if (typ === TILE_TYPE.WEIT_LEFT || typ === TILE_TYPE.WEIT_RIGHT) return 'r2';
    return 'gerade';
  }
  function ghostMaxWert(art) {
    const c = ghostCfg;
    if (art === 'haarnadel') return Number.isFinite(c.haarnadelMax) ? c.haarnadelMax : 0.35;
    if (art === 'r1') return c.maxR1;
    if (art === 'r2') return c.maxR2;
    return c.maxGerade;
  }
  function ghostMaxTempo(car) {
    const g = car && car.ghost;
    const tiles = currentTrackTiles || [];
    const n = tiles.length;
    const ortOk = !!(g && n && g.tileIndex !== null && g.tileIndex !== undefined && ortStimmt(car) !== false);
    // Das Teil unter dem Auto: aus dem Layout, wenn der Ort stimmt, sonst aus der gemeldeten Schiene.
    const hierTyp = ortOk ? tiles[g.tileIndex % n].type : (typeof codeZuTyp === 'function' ? codeZuTyp(car.tileCode) : null);
    let v = ghostMaxWert(ghostMaxArt(hierTyp));
    if (ghostCfg.maxBremspunkt !== 'teil' && ortOk) {
      v = Math.min(v, ghostMaxWert(ghostMaxArt(tiles[(g.tileIndex + 1) % n].type)));
    }
    // v1.5.158 GEMELDET: "MAX-NPC hat in der Haarnadel nicht ordentlich abgebremst". Von Vollgas (1,0) auf das
    // Haarnadeltempo (0,35) in ein bis zwei Teilen schafft das echte Auto nicht. Jetzt eine Bremsrampe: drei Teile
    // vor der Haarnadel hoechstens MAX_HAARNADEL_RAMPE[3], zwei Teile davor [2]; ab einem Teil davor gilt wie bisher
    // die normale Haarnadel-Logik (Obergrenze haarnadelMax).
    if (ortOk) {
      const hm = ghostMaxWert('haarnadel');
      const webBleEcht = !(car && car.sim) && !(typeof window !== 'undefined' && window.OMEGA_APP && window.OMEGA_APP.nativ);
      const rampe = webBleEcht ? MAX_HAARNADEL_RAMPE_BROWSER : MAX_HAARNADEL_RAMPE;
      for (let k = 2; k <= 3; k++) {
        if (tileTightness(tiles[(g.tileIndex + k) % n].type) >= 2) { v = Math.min(v, hm + rampe[k]); break; }
      }
    }
    return Math.max(0.05, Math.min(1, v));
  }
  function ghostStufeFaktor(car) {
    if (ghostIstMax(car)) return ghostMaxTempo(car);
    const stufe = car.ghostStufe === undefined || car.ghostStufe === null
      ? 1 : car.ghostStufe;
    const s = GHOST_TEMPO_STUFEN[stufe];
    const stufenTempo = s ? s.speed : 0.55;
    // Stufe aendert nur das Geradentempo; in der Kurve gilt immer das Mittel-Tempo.
    // Die Stufen sind relativ zur Vorgabe (ghostCfg.speed): Mittel folgt ihr, Einfach und
    // Schnell skalieren sie um den Stufenwert gegenueber dem Mittelwert 0,55. Bei der
    // Vorgabe 0,55 ergeben sich damit genau die 45/55/65 Prozent auf der Geraden.
    const basis = ghostCfg.speed || 0.55;
    if (ghostTurnOf(car.tileCode) !== 0) return basis;
    return stufenTempo / 0.55 * basis;
  }
  // Alten ghostSpeed-Wert der naechsten Stufe zuordnen (Migration v0.9.56).
  function ghostStufeAusSpeed(speed) {
    if (speed === undefined || speed === null) return 1;
    let bester = 1, besterD = Infinity;
    for (let i = 0; i < GHOST_TEMPO_STUFEN.length; i++) {
      if (GHOST_TEMPO_STUFEN[i].max) continue;
      const d = Math.abs(GHOST_TEMPO_STUFEN[i].speed - speed);
      if (d < besterD) { besterD = d; bester = i; }
    }
    return bester;
  }
  // Wartezeit nach Gruen fuer dieses Auto: Reihe = Startplatz / 2 (abgerundet).
  function ghostStaffelMs(car) {
    if (!ghostCfg.staffelStart) return 0;
    const pos = gridPosOf(car);
    if (pos < 0) return 0;
    return Math.floor(pos / 2) * (ghostCfg.staffelMs || 0);
  }
  // Zu zweit in einer Kurve: das vordere Auto innen, das hintere in der Mitte. null = keine
  // Vorgabe (allein, Gerade, Schalter aus). Innen ist +dir (siehe ghostLineFromCode).
  const GHOST_PAAR_INNEN = 0.8;
  function ghostPaarKurve(car) {
    if (!ghostCfg.paarKurve || !car || !car.ghost) return null;
    const dir = ghostTurnOf(car.tileCode);
    if (!dir) return null;
    let nb = null;
    for (const o of ghostFieldRacing()) {
      if (o !== car && o.ghost && ghostNahe(car, o)) { nb = o; break; }
    }
    if (!nb) return null;
    // v0.9.56: Innen bekommt das Auto, dessen Startseite zur Kurveninnenseite passt, statt
    // immer das vordere. So bleibt ein Paar in seiner Aufstellungs-Seite, und wer innen
    // liegt, haengt nicht vom Zufall ab, wer gerade voraus ist.
    // v0.9.87: dieselbe Seite wie die Ausweichverteilung (bias), sonst die Startseite. Vorher
    // nur die Startseite - zwei Autos mit gleicher Startseite waren dann BEIDE innen.
    const b = car.ghost.bias || 0;
    const meine = Math.abs(b) > 0.05 ? Math.sign(b) : ghostSeiteVorzug(car);
    return meine === dir ? dir * GHOST_PAAR_INNEN : 0;
  }

  const GHOST_START_REAKTION_MS = [80, 300];
  const GHOST_START_VORSICHT_MS = 2500;
  const GHOST_START_VORSICHT = 0.85;
  // v2.1.36: der Angreifer kommt frueh weg, der Neuling spaet (Startwert des Fahrers), jeder Start ein wenig anders.
  function startReaktionZiehen(car) {
    const [lo, hi] = GHOST_START_REAKTION_MS, z = Math.random(), s = typeof kiStartWert === 'function' ? kiStartWert(car) : null;
    return Math.round(lo + (s === null ? z : 0.65 * (1 - s) + 0.35 * z) * (hi - lo));
  }

  const CHARAKTER_EINS = { angriff: 1, verteidigung: 1, fehler: 1, kurvenAbzug: 1,
                           pitVersatz: 0 };
  function ghostCharakter(car) {
    const g = car && car.ghost;
    return (g && g.charakter) ? g.charakter : CHARAKTER_EINS;
  }

  // ====================================================================================
  // BLAUE FLAGGE: WER EINE RUNDE ZURUECK IST, MACHT PLATZ
  // ====================================================================================
  //
  // Es gab kein Ueberrunden. flagState kennt gruen, gelb und Neustart; ein Rundenrueckstand
  // wurde nirgends gebildet - obwohl ghostProgress() absolute Kacheln seit dem Start liefert
  // und g.laps die Runden zaehlt, die Differenz also eine Subtraktion ist.
  //
  // Die Folge war ein Bild, das es im Rennsport nicht gibt: der Fuehrende kaempft fuenf
  // Sekunden gegen einen Ueberrundeten, bricht ab und ist danach sechs Sekunden gesperrt.
  //
  // Wer eine Runde zurueck ist und einen Schnelleren hinter sich hat, geht deshalb von SELBST
  // zur Seite - nach AUSSEN, damit der Schnellere die Ideallinie bekommt - und lupft leicht.
  // Kein Vier-Phasen-Manoever, keine Wuerfel: das ist keine Attacke, sondern ein Aus-dem-Weg.
  const SPICE_BLAU_REICHWEITE = 1.6;   // Kacheln, ab denen "er kommt" gilt
  const SPICE_BLAU_LIFT = 0.12;        // so viel Tempo gibt der Ueberrundete ab
  const SPICE_BLAU_MS = 1600;          // so lange gilt das Platzmachen je Erneuerung

  const SPICE_PASS_CLEAR = 0.45;       // Kacheln VOR dem anderen = geschafft
  const SPICE_PASS_BLOCK_MS = 6000;    // Sperre nach einem Abbruch

  // ---- UEBERHOLEN AUCH IN KURVEN ----------------------------------------------------
  //
  // BESTELLT: "Ueberarbeite nun die Ueberholmanoever, sodass Autos auch in Kurven ueberholen
  // koennen."
  //
  // Bis v0.5.43 war es zweifach gesperrt: der Vorausblick musste frei sein (onStraight) UND
  // die gemeldete Kachel unter dem Auto durfte keine Kurve sein. Der Grund dafuer war echt
  // und steht in den Mitschnitten: alle drei Abgaenge im Leitplanken-Modus geschahen bei
  // nahezu vollem Lenkanschlag (mittleres |steer| 119,7 von 127), keiner ohne Lenkung. In
  // einer Kurve liegt die Ideallinie schon weit aussen oder innen - ein Ueberholversatz
  // obendrauf ist genau der volle Anschlag.
  //
  // DIE ANTWORT IST NICHT DIE KACHELART, SONDERN DER PLATZ. Was ein Versuch braucht, ist
  // Bahnbreite, die nicht schon von der Linie verbraucht ist:
  //
  //     platz = 1 - |Linienversatz des Angreifers|
  //
  // Damit regelt sich die Kachelart von selbst: auf einer Geraden zieht die Linie kaum
  // (Spurgewicht), in einer 60-Grad-Kurve bleibt Platz, in einer Haarnadel saettigt sie und
  // es bleibt keiner. Das ist gemessen und keine Tabelle, die ich waehle - und es erlaubt
  // genau dort, wo es geht.
  //
  // Die Wahrscheinlichkeit skaliert MIT dem Platz, statt eine Schwelle zu sein: ein Versuch
  // bei 0,35 Platz ist ein anderer als einer bei 0,9, und ein Sprung dazwischen waere eine
  // Behauptung.
  const SPICE_PASS_PLATZ_MIN = 0.30;   // darunter passt kein zweites Auto daneben
  // Nicht in eine HAARNADEL hinein ansetzen. Das bleibt gesperrt, und zwar nicht wegen der
  // Kachelart, sondern weil der Versuch dort zwangslaeufig IN der Haarnadel endet: eine
  // Attacke dauert bis zu 5 s, eine Kachel bei Ghost-Tempo rund 0,7 s - fuer eine
  // abgeschlossene Attacke braucht es also mehrere Kacheln Vorlauf, nicht eine einzige.
  //
  // BESTELLT: "Kein Überholen, wenn eines der nächsten 4 Teile die Haarnadel ist." 1 auf
  // 4 angehoben - deckt damit einen guten Teil, aber nicht die vollen ~7 Kacheln einer
  // kompletten 5-s-Attacke ab; 4 ist die vom Nutzer benannte Zahl und keine Herleitung
  // aus der Zeitrechnung oben.
  const SPICE_PASS_KEIN_HAARNADEL_VORAUS = 4;   // Kacheln Vorausblick

  // ---- 2. ZEITLUECKE STATT KACHELABSTAND -------------------------------------------
  //
  // Der Mindestabstand rechnete in Kacheln. Das ist die falsche Groesse: wer mit hohem
  // Tempodelta auf eine Kachel Abstand zufaehrt, ist gefaehrlich; wer bei gleichem Tempo
  // eine halbe Kachel hinterherfaehrt, nicht. Der noetige Abstand waechst deshalb mit der
  // ANNAEHERUNGSRATE.
  //
  // Die Rate wird numerisch aus dem Abstand gebildet und nicht aus den Tempi: Tempi muessten
  // erst ueber Kachellaengen in Kacheln je Sekunde umgerechnet werden, und diese Umrechnung
  // haengt am Layout. Der Abstand selbst ist schon in Kacheln, seine Ableitung also in
  // Kacheln je Sekunde - ohne eine einzige Annahme.
  const SPICE_GAP_PER_CLOSING = 0.5;   // Kacheln Aufschlag je Kachel/s Annaeherung
  const SPICE_GAP_GLATT = 0.3;         // Glaettung der Ableitung, 0..1

  // ---- 3. SPURDISZIPLIN ------------------------------------------------------------
  //
  // Auf der Geraden soll jeder seine eigene Spur halten - dann faehrt man hintereinander,
  // aber auf verschiedenen Linien. In der Kurve wollen alle zum Scheitel, und dort soll die
  // Ideallinie das Sagen haben. Vorher waren beide Anteile FEST addiert, also galt auf der
  // Geraden dieselbe Mischung wie im Bogen.
  //
  // MIT HYSTERESE, und die ist der Punkt: der Kacheltyp wechselt sprunghaft, und ein
  // sprunghafter Wechsel der Mischung ist ein Ruck am Lenkservo. Der Mix laeuft deshalb mit
  // einer Zeitkonstante nach - 350 ms, etwa eine halbe Kachel bei diesen Tempi.
  const GHOST_MIX_TAU = 0.35;          // s
  const GHOST_LANE_DROP = 0.5;         // in der Kurve bleibt die halbe Spur
  const GHOST_LINE_STRAIGHT = 0.35;    // auf der Geraden wirkt ein Drittel der Linie

  // ---- Was ein Regler ueber 100 Prozent bedeutet -------------------------------------
  //
  // Die zwei Zahlen darueber sind Abschwaechungen mit gutem Grund: alle auf denselben
  // Scheitel zu schicken fuehrt sie zusammen, und Beruehrungen sind nicht zurueckzuregeln,
  // weil das Auto keine Querlage meldet.
  //
  // Ab 100 Prozent ist das aber eine ausdrueckliche Bitte. Der Anteil waechst deshalb linear
  // bis auf voll bei 200 Prozent: dort wirkt die Linie auch auf der Geraden ganz und die
  // eigene Spur auch in der Kurve. Gemeldet war "es sah nicht aus, als fuehren sie die
  // Ideallinie" - und das Anbremsen von aussen, also die Gerade, ist die Haelfte davon.
  //
  // Unter 100 Prozent aendert sich nichts: `ueber` ist dort 0, und die zwei Ausdruecke sind
  // Zeichen fuer Zeichen die alten.
  function ghostUeber(v) { return Math.max(0, Math.min(1, (v || 0) - 1)); }

  // ---- Der Querlage-Pruefstand -------------------------------------------------------
  //
  // Ein FESTER Versatz statt der gerechneten Querlage. Er ueberschreibt und addiert nicht:
  // ein Pruefstand, dessen Wert sich mit Ideallinie, Spur und Ausweichen mischt, misst
  // nicht den Wert, den man eingestellt hat. Bei 0 ist er aus.
  //
  // Er beantwortet die Frage, die die ganze Querlage-Rechnung voraussetzt und die nie
  // gemessen wurde: Byte 7 traegt einen Lenk-WINKEL, keine Position. Dass daraus eine
  // gehaltene Lage neben der Mitte wird, leistet allein die Schienenfuehrung des Autos.
  // (ghostQuerTest steht in 20-protocol.js - der FRUEHESTEN Datei, die es braucht. Der
  //  Regler in 80-sound.js schreibt beim Aufbau darauf, und 80 kommt vor 90: eine
  //  let-Deklaration hier waere zu spaet, und ein Zugriff davor nimmt in einer
  //  zusammengefuegten IIFE die GANZE Datei mit. Genau das ist beim ersten Versuch
  //  passiert - gemeldet als "Cannot access 'padConnected' before initialization", also
  //  an einer ganz anderen Stelle.)
  function ghostQuerTestAn() { return Math.abs(ghostQuerTest) > 0.001; }

  function ghostLinieGewicht(mix) {
    const gerade = GHOST_LINE_STRAIGHT
                 + (1 - GHOST_LINE_STRAIGHT) * ghostUeber(ghostCfg.line);
    return gerade + (1 - gerade) * (mix || 0);
  }

  function ghostSpurGewicht(mix) {
    const drop = GHOST_LANE_DROP * (1 - ghostUeber(ghostCfg.lanes));
    return 1 - drop * (mix || 0);
  }
  // SPICE_BAND_PER_TILE und SPICE_BAND_MAX standen hier und trugen das Gummiband. Es ist
  // seit v0.5.32 "Feld zusammenhalten" (ghostFeldStaffel) - siehe die Begruendung dort.
  // 6. ABSTAND. Es gab keinen Baustein, der Autos auseinander haelt: Windschatten und
  // Attacke ziehen sie zusammen, das Gummiband bremst nur den Fuehrenden. Zwei Ghosts
  // konnten also Stossstange an Stossstange fahren, und genau so wurde es gemeldet.
  //
  // 0,7 Kacheln sind bei 43 cm Kachellaenge etwa 30 cm, also zwei bis drei Fahrzeuglaengen.
  // Der Abzug greift linear ab dieser Schwelle und ist bei Beruehrung am groessten.
  //
  // WAEHREND EINER ATTACKE GILT ER NICHT. Sonst waere das Ueberholen weg, und das
  // funktioniert gerade - der Verfolger muss dichter heran duerfen als der, der nur
  // mitfaehrt. Das ist der ganze Unterschied zwischen Hinterherfahren und Angreifen.
  // ---- DIE AUFLOESUNG SETZT DEN MINDESTABSTAND, NICHT DER GESCHMACK -----------------
  //
  // 0,7 Kacheln stand hier, und das war unerreichbar. Der Ghost kennt seinen Ort nur aus dem
  // Kachelzaehler und einer GESCHAETZTEN Kachelphase; unter einer Kachel hat diese Angabe
  // keine Auflaesung. Gemessen in der Rennsimulation gegen die wahre Bogenlaenge, 3512
  // Abtastungen:
  //
  //     mittlerer Fehler   +0,368 Kacheln  (16 cm zu optimistisch)
  //     Streuung            0,55 Kacheln   (23,6 cm)
  //     und wenn der WAHRE Abstand unter einer Fahrzeuglaenge lag (276 Faelle):
  //     gemeldet            1,000          - in JEDEM einzelnen Fall
  //
  // Zwei Autos hintereinander bei gleichem Tempo haben dieselbe Kachelphase. Der gemeldete
  // Abstand ist dann die Differenz der KACHELZAEHLER, also eine ganze Zahl - waehrend der
  // wahre Abstand irgendwo zwischen 0 und 43 cm liegt. Ein Mindestabstand von 0,7 Kacheln
  // konnte deshalb nie greifen: gemeldet wurde 1,0, und 1,0 ist nicht kleiner als 0,7.
  //
  // Der Wert muss also UEBER der Auflaesung liegen, und das ist eine Ableitung und keine
  // Vorliebe. 1,2 Kacheln sind 52 cm, also gut fuenf Fahrzeuglaengen - und bleiben unter der
  // Angriffsreichweite von 1,3, damit ueberhaupt noch ueberholt wird.
  // Als let und nicht const, damit eine Messreihe ihn durchfahren kann - der Wert ist eine
  // Abwaegung zwischen Beruehrungen und dichtem Fahren, und die entscheidet eine Reihe und
  // nicht ein Kommentar. Der Fahrbetrieb aendert ihn nicht.
  // v0.7.57 hob diesen Wert und SPICE_LUECKE_MIN_S auf 1,5 an ("ghosts etwas mehr
  // abstand"). GEMELDET danach: "danach haben sie sich geschoben (zu geringer Abstand) und
  // sind tuer an tuer gefahren" - also schlechter, genau wie die Messreihe unten es fuer
  // groessere Soll-Luecken zeigt (mehr Bremsen, dann Auflaufen). ZURUECK auf 1,2.
  let SPICE_GAP_MIN = 1.2;      // Kacheln, ab hier wird gelupft (nur noch Rueckfall)
  // ---- DIE ZEITLUECKE IN SEKUNDEN --------------------------------------------------
  //
  // ABGELEITET UND NICHT GEWAEHLT, aus der Fahrzeuglaenge und dem Tempo. Ein Auto ist 9,5 cm
  // lang (siehe AUTO_LANG_CM in 60-track.js), eine Kachel 43 cm. Ein Ghost bei Vorgabetempo
  // braucht rund 400 ms je Kachel, also rund 90 ms je Autolaenge.
  //
  // 0,35 s waeren knapp VIER Autolaengen - der Abstand, bei dem ein Auffahren noch
  // abzufangen ist und bei dem zwei Autos auf dem Tisch erkennbar getrennt aussehen. Zwei
  // Autolaengen waeren zu spaet: der Tempo-Regler braucht selbst rund 0,3 s, bis ein
  // geaenderter Gaswunsch als Tempo ankommt.
  //
  // Der Zuschlag je Annaeherungsrate hat dieselbe Bauform wie vorher, nur in Sekunden: wer
  // mit einer Kachel je Sekunde aufholt, braucht 0,3 s mehr Vorwarnung.
  //
  // ---- UND JETZT 1,2 s, GEMESSEN STATT ABGELEITET --------------------------------
  //
  // BESTELLT: "Abstaende weiter vergroessern zwischen Ghosts, sowohl beim hintereinander
  // als auch nebeneinander fahren."
  //
  // Die Ableitung oben ist richtig gerechnet und trotzdem zu knapp - sie beschreibt, wann
  // ein Auffahren noch ABZUFANGEN ist, und nicht, wann es gar nicht erst entsteht. Was
  // wirklich herauskommt, zeigt nur der Verkehr, also die Rennsimulation. Gemessen ueber je
  // 90 s Rennzeit mit vier Autos, jeder Wert dreimal:
  //
  //     Luecke   Ueberholt/min   Beruehrungen/min   Anteil der Zeit in Beruehrung
  //      0,35 s      25,8              53,5              0,86  (0,88 / 0,85 / 0,86)
  //      0,60 s      17,0              39,9              0,68
  //      0,90 s      14,4              31,4              0,66
  //      1,20 s      22,5              32,5              0,61  (0,65 / 0,61 / 0,59)
  //      1,80 s      17,6              32,0              0,59
  //      2,50 s      19,0              34,6              0,68
  //
  // DIE ZAHL, DIE DEN AUSSCHLAG GAB, ist die letzte Spalte bei 0,35: die Autos waren 86
  // PROZENT DER ZEIT in Beruehrung. Das ist kein Rennen mehr, das ist ein Schiebehaufen -
  // und es deckt sich mit der Meldung.
  //
  // 1,2 s halbiert die Beruehrungen fast (53,5 auf 32,5 je Minute) und kostet nur 13
  // Prozent der Ueberholmanoever (25,8 auf 22,5). Die Streuung der drei Laeufe liegt bei
  // +/-0,03 im Anteil, der Unterschied ist also weit ausserhalb des Rauschens.
  //
  // WARUM NICHT MEHR: darueber wird es wieder schlechter (1,8 und 2,5 liegen hoeher). Das
  // ist plausibel und kein Messfehler - eine sehr grosse Sollluecke laesst die Autos
  // staerker bremsen, und dann laufen sie wieder auf.
  // In v0.7.57 kurz auf 1,5, wieder zurueck auf 1,2 - siehe SPICE_GAP_MIN darueber.
  let SPICE_LUECKE_MIN_S = 1.2;
  const SPICE_LUECKE_PER_CLOSING = 0.30;
  function lueckeMinSetzen(v) { SPICE_LUECKE_MIN_S = v; }
  function lueckeMinLesen() { return SPICE_LUECKE_MIN_S; }
  function gapMinSetzen(v) { SPICE_GAP_MIN = v; }
  function gapMinLesen() { return SPICE_GAP_MIN; }
  const SPICE_GAP_LIFT = 0.26;  // hoechster Tempoabzug bei Beruehrung

  // ---- RENNHAERTE: EIN REGLER FUER FUENF WERTE --------------------------------------
  //
  // BESTELLT (Phase 12, Punkte 5+6): "Weniger Ueberholmanoever, mehr sauberes
  // Hintereinanderfahren (leicht versetzt), mit Regler" und "Ueberholmanoever nur, wenn
  // Autos dicht hintereinander sind."
  //
  // FUENF WERTE STATT EINEM NEUEN VERHALTEN: alle fuenf existieren schon und sind
  // einzeln GEMESSEN eingestellt (SPICE_ATTACK_RANGE gegen SPICE_GAP_MIN, siehe deren
  // eigene Begruendung; SPICE_LUECKE_MIN_S gegen eine Sweep-Tabelle mit Beruehrungen je
  // Minute, siehe darueber). Ein Regler, der sie unabhaengig voneinander verstellt,
  // wuerde diese Messungen zerreissen - deshalb skaliert EIN Faktor alle fuenf gemeinsam,
  // und bei 50 % (Vorgabe) kommt exakt der bisherige, gemessene Wert jedes einzelnen
  // heraus. Wer den Regler nie anfasst, faehrt also unveraendert weiter.
  //
  // RICHTUNG: haerter (>50 %) heisst haeufiger angreifen (SPICE_ATTACK_P hoch), schneller
  // zuenden (SPICE_ATTACK_ARM_MS runter) und eine kleinere Luecke reicht schon
  // (SPICE_LUECKE_MIN_S/SPICE_GAP_MIN runter). Weicher (<50 %) ist die Umkehrung -
  // seltener, geduldiger, mehr Abstand verlangt, damit ein Feld ohne haeufige Attacken
  // sauber und leicht versetzt hintereinander bleibt statt zu kleben.
  //
  // SPICE_ATTACK_RANGE faehrt MIT DEMSELBEN Faktor wie die Luecken-Schwellen (nicht mit
  // dem Angriffsfaktor): das haelt die dokumentierte Ungleichung RANGE > GAP_MIN bei
  // jeder Reglerstellung automatisch ein, weil beide Seiten gleich skaliert werden.
  function ghostRennhaerteAnwenden(intensitaet) {
    const i = Math.max(0, Math.min(1, intensitaet));
    const zu = i / 0.5;         // 0..2, 1 bei 50 % - fuer haeufiger/schneller
    const von = 1.5 - i;        // 1.5..0.5, 1 bei 50 % - fuer Luecken/Reichweite
    attackPSetzen(0.45 * zu);
    attackArmMsSetzen(900 * von);
    // Anker 1,2/1,2/1,3 (v0.9.3 wieder): eine Zwischenfassung hatte 1,5/1,5/1,65 - genau der
    // Wert, der in v0.7.57 schon schlechter gemessen war ("tuer an tuer", siehe SPICE_GAP_MIN).
    // Wer mehr Abstand will, nimmt den Regler "Feld-Abstand" (ghostSpice). Die Ungleichung
    // RANGE > GAP bleibt bei jeder Reglerstellung erfuellt (beide laufen mit demselben `von`).
    lueckeMinSetzen(1.2 * von);
    gapMinSetzen(1.2 * von);
    attackRangeSetzen(1.3 * von);
  }

  // Fortschritt in Kacheln seit dem Start, mit Bruchteil. Absichtlich NICHT ueber den
  // Kachelindex der Karte: ohne eingescannte Strecke gibt es keinen, und Abstaende soll man
  // auch dann messen koennen.
  function ghostProgress(car) {
    const g = car.ghost;
    if (!g) return 0;
    return (g.tilesTotal || 0) + ghostTilePhase(car);
  }

  // ====================================================================================
  // DIE ORTUNG DES FAHRERAUTOS
  // ====================================================================================
  //
  // GEMELDET: "Gelbe Flagge klappt noch nicht, mein Auto fährt nur geradeaus."
  //
  // ---- DER BEFUND, und er ist eine Asymmetrie und kein Rechenfehler --------------
  //
  // Der Autopilot unter Gelb setzt die Lenkung auf 0 - absichtlich, denn im
  // Leitplanken-Modus haelt sich das Auto selbst auf der Bahn. Ghosts fahren unter Gelb
  // genauso, mit quer = 0, und bei ihnen funktioniert es.
  //
  // Der Unterschied liegt nicht im Lenkwert, sondern in dem, was NEBEN ihm im Paket steht:
  //
  //     Ghost         writeToCar(..., car.modeBytes) mit dem Drei-Kachel-Vorausblick
  //                   in den Bytes 16-18 (ghostLookahead)
  //     Fahrerauto    buildCommandPacket(steer, throttle)  - zwei Argumente, kein
  //                   byteOverride, also KEIN Vorausblick
  //
  // Der Leitplanken-Modus des Autos braucht diesen Vorausblick, um zu wissen, was kommt.
  // Ohne ihn faehrt es geradeaus - genau die Meldung. Und der Grund, warum das Fahrerauto
  // ihn nie bekam, ist, dass es keine ORTUNG hatte: ein ghost-Objekt mit tileIndex legt nur
  // startGhost() an, und das laeuft fuer Ghosts.
  //
  // ---- WAS HIER ENTSTEHT ---------------------------------------------------------
  //
  // Dieselbe Ortung, die Ghosts haben, aber OHNE Fahrzeugmodell: ein Satz mit tileIndex,
  // Kachelzaehler und Kachelzeiten. Damit laufen ortAbgleich() (die Ausrichtung ueber den
  // gemeldeten Kachelcode und die Start/Ziel-Kachel) und ghostLookahead() unveraendert -
  // sie fragen beide nur nach dem Ort.
  //
  // `nurOrt` markiert den Satz. Zwei Stellen lesen car.ghost ohne die Rolle zu pruefen, und
  // eine davon (learnPropose) wuerde dem Fahrerauto eine Tempo-Lernkurve anlegen, die es
  // nicht fahren kann. Die Marke ist die Antwort darauf und nicht ein Kommentar, der es
  // hoffentlich niemand tut.
  //
  // NEBENWIRKUNG, UND SIE IST GEWOLLT: das Fahrerauto erscheint damit auch auf der
  // Streckenkarte (trackCarMarks liest car.ghost) und im Feld fuer den Abstandhalter
  // (ghostFieldRacing hat den Fall `c === playerCar` seit jeher vorgesehen - er lief nur
  // nie, weil das Objekt fehlte).
  // ---- UND SEIT v0.6.46 FUER ZWEI AUTOS -----------------------------------------------
  //
  // Der Ortungssatz lag schon immer AUF DEM AUTO (car.ghost), nicht in einer globalen
  // Groesse - nur der Zugriff darauf las `playerCar` fest. Das ist der Grund, warum die
  // Ortung von Auto 2 der billigste der offenen Punkte war: es fehlte ein Argument, kein
  // Datenmodell.
  //
  // Damit bekommt Auto 2: die Ghosts weichen ihm aus (es steht jetzt im Feld), es
  // erscheint auf der Streckenkarte, und die Fahrhilfe samt Leitplanken-Modus gilt auch
  // fuer ihn - alles drei haengt allein an diesem Satz.
  //
  // `car.tileCount` und `car.tileCode` kommen fuer JEDES verbundene Auto aus dem
  // Meldungsstrom (siehe die Stelle bei car.tileAt weiter oben). Es braucht also keinen
  // zweiten Meldungsweg, und genau das war die Sorge, die im Hilfetext der Kachel stand.
  function spielerOrt(car) {
    const c = car || (typeof playerCar !== 'undefined' ? playerCar : null);
    if (!c) return null;
    if (!c.ghost) {
      c.ghost = { nurOrt: true, tileIndex: null, lastCount: c.tileCount,
                  tileStart: 0, tileRing: [], tilesTotal: 0, laps: 0,
                  ortStimmen: null, kurveMix: 0 };
    }
    return c.ghost.nurOrt ? c.ghost : null;
  }

  // Der zuletzt gemeldete Kachelcode als Vorausblick-Byte, nur die bekannten Drahtcodes;
  // alles andere (0x00 beim Stillstand, 0xff neben der Bahn) als Gerade.
  const SCAN_LIVE_BEKANNT = [TILE_TYPE.START, TILE_TYPE.STRAIGHT, TILE_TYPE.CURVE_LEFT, TILE_TYPE.CURVE_RIGHT,
    TILE_TYPE.HAIRPIN_LEFT, TILE_TYPE.HAIRPIN, TILE_TYPE.WEIT_LEFT, TILE_TYPE.WEIT_RIGHT,
    TILE_TYPE.KLEIN_LEFT, TILE_TYPE.KLEIN_RIGHT];
  function scanLiveCode(code) {
    // v1.3.132: auch die 30-Grad-Teile - das Auto meldet sie selbst (0x08/0x09 weit, 0x0b/0x0c klein).
    return SCAN_LIVE_BEKANNT.indexOf(code) >= 0 ? code : 0x02;
  }
  // ---- STRECKENSCAN MIT EINEM AUTO OHNE SPIELERROLLE (v1.0.37) ---------------------------
  // BESTELLT: "Wenn kein Spieler 1 verbunden ist, lass zum Streckenscan das erste verbundene Auto
  // losfahren." garageScanStart() waehlte es schon, aber gefahren hat der Scan nur ueber den
  // Autopiloten der Fahrerautos (autopilot() in 50-drive.js) - ein NPC stand also still. Ein
  // eigener Takt wie dort: Querlage 0 mit Spur-Bytes (Byte 16 = gerade gelesene Kachel), Tempo
  // SCAN_TEMPO bzw. SCAN_TEMPO_HAARNADEL vom Formationstempo, neben der Bahn kein Gas.
  let scanFahrTakt = null, scanFahrAuto = null;
  function scanFahrStart(car) {
    scanFahrStopp();
    if (!car || car === playerCar || spielerNrVon(car) >= 1) return false;
    if (car.ghost && car.ghost.running) stopGhost(car);
    scanFahrAuto = car;
    scanFahrTakt = setInterval(scanFahrTick, CONTROL_SEND_INTERVAL_MS);
    log(garageLabel(car) + ': faehrt den Streckenscan (kein Spieler 1).', 'info');
    return true;
  }
  function scanFahrTick() {
    if (rennPauseAktiv()) return;
    const car = scanFahrAuto;
    if (!car || typeof garageScan === 'undefined' || !garageScan.aktiv || garageScan.car !== car) { scanFahrStopp(); return; }
    const neben = car.tileCode === TILE_OFFTRACK;
    const ziel = formationPace() * scanTempoFaktor(car);
    const gas = neben ? 0 : Math.max(ziel, (physEngine.config.minMoveThrottle || 0.05) * 1.5);
    const spur = trackMode === 'on' && !neben
      ? { 10: AUTO_MODE.b10, 15: AUTO_MODE.b15, 16: scanLiveCode(car.tileCode), 17: 0x02, 18: 0x02 } : null;
    writeToCar(car, 0, gas, trackModeBit() | LIGHT_HEAD | (neben ? LIGHT_BRAKE : 0), spur);
  }
  function scanFahrStopp() {
    if (scanFahrTakt) { clearInterval(scanFahrTakt); scanFahrTakt = null; }
    const car = scanFahrAuto;
    scanFahrAuto = null;
    if (car) writeToCar(car, 0, 0, trackModeBit() | LIGHT_HEAD);
  }
  function scanInHaarnadel(car) {
    const code = car ? car.tileCode : null;
    return code === TILE_TYPE.HAIRPIN || code === TILE_TYPE.HAIRPIN_LEFT;
  }
  // v1.2.5: der Anteil am Formationstempo je gemeldetem Teil - Haarnadel (und Engstelle), Kurve, sonst Gerade.
  function scanTempoFaktor(car) {
    if (scanInHaarnadel(car)) return SCAN_TEMPO_HAARNADEL;
    const k = car && car.tileCode !== null && car.tileCode !== undefined ? ghostTileInfo(car.tileCode).curve : 0;
    return k >= 2 ? SCAN_TEMPO_HAARNADEL : k >= 1 ? SCAN_TEMPO_KURVE : SCAN_TEMPO;
  }

  function spielerOrtTick(auto) {
    // `auto` ist das gemeinte Auto. Ohne Argument ist es das Fahrerauto, damit jeder
    // vorhandene Aufruf unveraendert gueltig bleibt.
    const c = auto || playerCar;
    if (!c) return;
    // ---- STRECKENSCAN: VOR DEM GATE, weil die Strecke waehrend eines Scans per
    // Definition NICHT bekannt ist ---------------------------------------------------
    //
    // BESTELLT: "Wenn ich Strecke scannen druecke, muss sich mein Auto wie ein Ghost mit
    // vorgeschriebener Querlage = 0 verhalten. Aktuell faehrt das Auto einfach geradeaus."
    //
    // GEFUNDEN: garageScan.aktiv laeuft AUSSERHALB von autopilotGrund()/
    // driverAssistAktiv() (ein Scan betrifft genau EIN Auto, eine globale Bedingung
    // wuerde das andere mit hineinziehen, siehe autopilot() in 50-drive.js - dort sendet
    // sie bereits steer:0). Byte 7 = 0 OHNE modeBytes liest das Auto aber als
    // RADSTELLUNG, nicht als "Bahnmitte" (siehe die Warnung bei fahrhilfeVollGilt()) -
    // das allein waere schon der gemeldete Fehler. Der zweite, tiefere Grund: currentTrack-
    // Tiles bleibt waehrend des GANZEN Scans leer (garageScanTick() in 60-track.js
    // schreibt sie erst in dem einen Takt, in dem die Runde als geschlossen erkannt und
    // der Scan sofort beendet wird, siehe dort) - das Gate zwei Zeilen weiter unten
    // (currentTrackTiles.length < 3) haette also JEDEN modeBytes-Versuch fuer die
    // GESAMTE Scandauer abgefangen, waere dieser Zweig nach dem Gate geblieben.
    //
    // Deshalb HIER, vor dem Gate, und OHNE ghostLookahead() (das braucht genau die
    // Kachelkenntnis, die hier fehlt): ein neutraler Vorausblick (Gerade auf allen drei
    // Feldern). Die Bytes 10/15 schalten die Selbstzentrierung ein, 16-18 sind nur die
    // Ansage "was als naechstes kommt" - ohne bekannte Strecke ist "Gerade" die
    // sicherste Annahme (keine Vorausbremsung vor einer Kurve, aber die Bahnmitte stimmt
    // trotzdem), keine Ansage waere schlimmer als eine neutrale.
    const scanAktiv = typeof garageScan !== 'undefined' && garageScan.aktiv
                     && garageScan.car === c;
    if (scanAktiv) {
      const wer = spielerNrVon(c) || 1;
      // Byte 16 ist die AKTUELLE Kachel (siehe ghostLookahead(): at(0)). Die kennt das Auto
      // auch ohne Streckenwissen - es hat sie gerade selbst gemeldet. GEMELDET: "das Auto
      // faehrt so schnell, dass es aus der Haarnadelkurve rausfaehrt" - mit "Gerade" als
      // Ansage mitten in einer Haarnadel bereitet sich das Auto auf nichts vor.
      const jetzt = scanLiveCode(c.tileCode);
      c.modeBytes = (trackMode === 'on' && !abseitsJetztFuer(wer))
        ? { 10: AUTO_MODE.b10, 15: AUTO_MODE.b15, 16: jetzt, 17: 0x02, 18: 0x02 }
        : null;
      // v1.0.25 GEMELDET: "Streckenscan: das Spielerauto faehrt einfach geradeaus. Das klappte
      // mal und ist jetzt wieder kaputt." Die Annahme oben ("currentTrackTiles bleibt waehrend
      // des Scans leer") gilt nicht mehr, seit die Editor-Strecke beim Laden zurueckkommt
      // (v0.9.6): mit einer gelegten Strecke lief dieser Takt weiter bis ganz unten, und dort
      // setzt der letzte Zweig modeBytes = null, weil driverAssistAktiv() waehrend eines Scans
      // falsch ist. Das Auto las die Null dann als Radstellung. Waehrend des Scans gibt es
      // hier nichts weiter zu tun - die Ortung gehoert zu einer Strecke, die gerade neu
      // vermessen wird.
      return;
    } else if (!currentTrackTiles || currentTrackTiles.length < 3) {
      // KEIN Scan, und die Strecke ist (noch) nicht bekannt genug fuer den normalen
      // Zweig unten - das Gate zwei Zeilen weiter unten wuerde ihn ohnehin nie
      // erreichen, liesse dabei aber einen zuvor gesetzten modeBytes-Wert stehen (zum
      // Beispiel von einem gerade abgebrochenen Scan, dessen Strecke nie geschlossen
      // wurde) - das Auto bliebe dann dauerhaft im Scan-Modus haengen, obwohl der
      // Nutzer die Kontrolle zurueckhaben sollte. Ausdruecklich geloescht statt
      // stillschweigend liegengelassen.
      c.modeBytes = null;
    }
    const g = spielerOrt(c);
    if (!g || !currentTrackTiles || currentTrackTiles.length < 3) return;
    const now = rennZeitJetzt();
    // Kachelwechsel: DIESELBE Buchfuehrung wie in ghostTick, nur ohne Antrieb. Sie steht
    // hier ein zweites Mal und nicht als gemeinsame Funktion, weil der Ghost-Zweig noch
    // Lernbilanz, Rundenuhr und Abgangsmelder daran haengt - eine Funktion, die beides
    // bedient, haette fuer den halben Aufrufer immer die falschen Argumente.
    if (c.tileCount !== null && c.tileCount !== undefined
        && c.tileCount !== g.lastCount) {
      // v1.1.45 GEMELDET: "Die Position auf der Strecke sieht zum Teil verbuggt aus." Zwei Ursachen beim eigenen
      // Auto: (1) seine Ortung mass keine Kachelzeiten - die Phase lief mit festen 800 ms je Kachel, blieb bei
      // schneller Fahrt am Kachelende stehen und sprang; jetzt dieselbe Messung je Typ wie bei den NPCs.
      // (2) Unter Funklast gehen Meldungen verloren, und der Zaehler sprang um 2 - gezaehlt wurde trotzdem nur 1.
      // Jetzt der wirkliche Abstand (Byte 11 laeuft ueber, also & 0xff), hoechstens 3.
      const schritte = g.lastCount === null || g.lastCount === undefined
        ? 1 : Math.max(1, Math.min(3, (c.tileCount - g.lastCount) & 0xff));
      if (g.tileStart) {
        g.tileRing.push(now - g.tileStart);
        if (g.tileRing.length > GHOST_ZAEHLER_FENSTER) g.tileRing.shift();
        if (schritte === 1) {
          const verlassen = currentTrackTiles[g.tileIndex] ? currentTrackTiles[g.tileIndex].type : null;
          ghostNoteTileTime(c, now - g.tileStart, verlassen);
        }
      }
      g.tileStart = now;
      g.lastCount = c.tileCount;
      let weiter = false;
      for (let i = schritte; i > 0; i--) {
        if (boxBleibt(g, i > 1 ? undefined : c.tileCode)) continue;
        g.tileIndex = g.tileIndex === null ? 0 : (g.tileIndex + 1) % currentTrackTiles.length;
        weiter = true;
      }
      if (weiter) g.tilesTotal = (g.tilesTotal || 0) + 1;
      // Und die Ausrichtung ueber den gemeldeten Code. Sie braucht einen Startwert, den die
      // Zeile darueber liefert - ortAbgleich() VERFEINERT den Index, es setzt ihn nicht.
      ortAbgleich(c);
      // v2.1.35: Zeitstempel und Teilzeiten wie bei den NPCs. Damit misst ein NPC auch hinter dem Fahrerauto eine
      // Zeitluecke statt ganzer Teile, und der Ueberholplan kann rechnen, ob er an ihm vorbeikommt.
      ghostKachelZeitNotieren(c);
      ghostDauerNotieren(c, now);
    }
    g.hebelSumme = (g.hebelSumme || 0) + 1; g.querSumme = (g.querSumme || 0) + (g.querSoll || 0); g.hebelZeit = (g.hebelZeit || 0) + 1;
    // ---- DER VORAUSBLICK, und nur wenn die Fahrhilfe wirklich greift -------------
    //
    // GEMELDET, NACHDEM DIESE ZEILE FRISCH WAR: "Wenn ich jetzt fahre, kann ich gar nicht
    // mehr lenken und das Auto lenkt von alleine." Hier stand nur `trackMode === 'on'' als
    // Bedingung - und das ist die normale Bahn/Ausdruck-Stellung beim Fahren, nicht eine
    // Frage der Rennsituation. modeBytes gingen damit bei JEDER gewoehnlichen Fahrt
    // hinaus, nicht nur unter Gelb, und setzten das echte Auto dauerhaft in denselben
    // Modus wie einen autonomen Ghost - die Lenkung des Fahrers wurde nicht mehr als
    // Winkel gelesen.
    //
    // driverAssistAktiv() (50-drive.js) ist jetzt die Bedingung: von Hand eingeschaltet,
    // oder der Autopilot greift gerade (Gelb/Formation - dafuer war der Vorausblick
    // urspruenglich gedacht). Ausserhalb beider Faelle hat er keine Bedeutung: das Auto
    // haelt sich dann nicht selbst, und die Bytes 16-18 waeren eine Angabe an eine
    // Funktion, die nicht laeuft.
    // ---- UND NICHT, WENN DAS AUTO NEBEN DER BAHN LIEGT --------------------------
    //
    // BESTELLT: "Wenn das Auto selbst keine Strecke liest und ein Fahrhilfe modus an ist,
    // gib mir die volle Kontrolle, damit ich selbst zurueck auf die Strecke fahren kann."
    //
    // abseitsJetzt() (50-drive.js) ist genau diese Tatsache, und zwar ENTPRELLT: Byte 12
    // flattert, ein einzelnes 0x00 zwischen guten Lesungen ist Rauschen. Die Uebergabe
    // braucht deshalb offtrackEinMs (ab Werk 1 s) - das steht im Hilfetext.
    //
    // ES PASST ZUR BEGRUENDUNG, DIE HIER SCHON STAND: ohne Lesung haelt sich das Auto
    // nicht selbst, und die Bytes 16-18 waeren "eine Angabe an eine Funktion, die nicht
    // laeuft". Neben der Bahn ist genau das der Fall - nur merkt man es dort, weil man
    // zurueckfahren will und nicht kann.
    //
    // WAS DARAUS VON SELBST FOLGT, ohne eine zweite Bedingung: fahrhilfeVollGilt() liest
    // playerCar.modeBytes und rechnet die Bedingung nicht nach. Sind die Bytes weg, gibt
    // auch der Modus 'voll' die Lenkung her. Genau dafuer ist es so gebaut.
    // `wer` entscheidet, WESSEN Abseits gefragt wird. Ohne das haette Auto 2 die Lenkung
    // abgegeben, sobald Auto 1 neben der Bahn liegt - und genau darum ging es bei der
    // Bestellung "gib mir die volle Kontrolle, damit ich selbst zurueck auf die Strecke
    // fahren kann".
    const wer = spielerNrVon(c) || 1;
    // v1.0.37: nach dem Ankommen in der Aufstellung ohne Spur-Bytes (Einlenk-Takt als Radwinkel).
    if (trackMode === 'on' && driverAssistAktiv(c) && !abseitsJetztFuer(wer)
        && !(typeof aufstellenSpielerOhneSpur === 'function' && aufstellenSpielerOhneSpur(c))) {
      // v0.9.51: AUCH OHNE VORAUSBLICK, wie bei den Ghosts (ghostTick). Ohne Vorausblick -
      // das Auto stand oder wurde gerade zurueckgestellt, die Kachel ist noch nicht verortet -
      // gingen gar keine Spur-Bytes hinaus, und der Autopilot schickte steer = 0 als
      // RADWINKEL: das Auto fuhr unter Gelb geradeaus aus der Kurve. Die Bytes 10/15 allein
      // schalten die Selbstfuehrung ein; 16-18 (die Ansage) kommen, sobald der Ort steht.
      const la = ghostLookahead(c);
      c.modeBytes = Object.assign({ 10: AUTO_MODE.b10, 15: AUTO_MODE.b15 }, la || {});
    } else {
      c.modeBytes = null;
    }
  }

  // Im Sendetakt, damit der Vorausblick zu dem Paket passt, mit dem er hinausgeht. Ein
  // eigener, langsamerer Takt waere ein Vorausblick, der der Lenkung nachlaeuft.
  // v0.9.57: spielerOrtTick laeuft jetzt im Herzschlag (controlHeartbeat in 20-protocol.js)
  // VOR der Physik, damit der Vorausblick zum Paket passt. Dieser eigene setInterval faellt
  // weg - ein zweiter Takt waere dieselbe Falle wie zwei Sendewege.

  function ghostFieldRacing() {
    // Auto 2 gehoert ins Feld, sobald es fuehrt UND einen Ortungssatz hat. Beides
    // geprueft und nicht nur die Rolle: ohne eingescannte Strecke gibt es keinen Satz, und
    // ein Auto ohne Ort im Feld waere fuer jeden Abstand eine Null.
    return garage.filter(c => c.ghost && (c.role === 'ghost' || c === playerCar
                                          || (zweiSpieler && spielerNrVon(c) >= 2)
                                          || ((c.role === 'safetycar' || c.role === 'challenger') && c.ghost.running)));
  }

  // ---- Die beste bekannte Querlage EINES Autos, egal welcher Art -------------------
  //
  // EINE Funktion fuer alle drei Aufrufer, und der Grund ist ein behobener Fehler: die
  // Seitenwahl beim Ueberholen las `ah.car.ghost.querSoll` direkt. Fuer einen Ghost ist das
  // richtig; fuer das Fahrerauto entsteht dieselbe Zahl an einer ANDEREN Stelle
  // (sendControlValue in 20-protocol.js fuehrt sie aus dem Lenkbefehl des Fahrers nach),
  // und wer das nicht weiss, haelt das Fahrerauto fuer querlagenlos.
  //
  // Es ist KEINE Messung: kein Byte meldet die Querlage. Es ist das, was die App dem Auto
  // geschickt hat - beim Ghost aus seiner Fahrschleife, beim Fahrer aus dem Stick. Dieselbe
  // Glaettung, dieselbe Klemme, damit die Zahlen vergleichbar sind.
  function ghostQuerLage(car) {
    const g = car && car.ghost;
    if (!g || g.querSoll === undefined || g.querSoll === null) return null;
    return Math.max(-1, Math.min(1, g.querSoll));
  }

  // ---- Welche Seite ist von einem DRITTEN Auto belegt? ------------------------------
  //
  // GEMELDETER ZUSAMMENHANG: "die Autos haben sich viel geschoben", und zwar mit vier
  // Ghosts. ghostAhead() sieht nur den naechsten nach Fortschritt - ein Auto DANEBEN hat
  // praktisch denselben Fortschritt und ist damit unsichtbar. Der Angreifer schwenkte also
  // auf eine Seite aus, auf der schon einer lag.
  //
  // Geprueft werden alle Autos in Reichweite von GHOST_NAH_SEK (0,6 s) - dieselbe
  // Nachbarschaft, die auch die Querverteilung benutzt, damit die zwei nicht verschiedene
  // Vorstellungen von "nebeneinander" haben. Zurueck kommt je Seite, ob sie frei ist.
  //
  // SPICE_PASS_PLATZ_MIN ist das Mass: zwei Autos brauchen 30,4 Prozent der Bahnbreite,
  // eine Seite gilt also als belegt, wenn dort einer innerhalb dieses Abstands liegt.
  function ghostSeitenFrei(car) {
    const frei = { '-1': true, '1': true };
    const feld = ghostFieldRacing();
    for (const o of feld) {
      if (o === car || !o.ghost) continue;
      if (!ghostNahe(car, o)) continue;
      const q = ghostQuerLage(o);
      if (q === null) continue;
      // Wer klar auf einer Seite liegt, belegt sie. Wer mittig liegt, belegt keine - dann
      // ist er das Ziel und nicht das Hindernis, und die Mitte wird beim Manoever ohnehin
      // freigelassen (siehe das 2-Stufen-Modell in ghostTick).
      if (q <= -SPICE_PASS_PLATZ_MIN) frei['-1'] = false;
      if (q >= SPICE_PASS_PLATZ_MIN) frei['1'] = false;
    }
    return frei;
  }

  // ---- HOECHSTENS EIN UEBERHOLEN PRO VIER AUTOS ----------------------------------
  //
  // BESTELLT: "es soll höchstens ein Überholmanöver pro vier Autos gleichzeitig geben."
  // Gemessen war das Gegenteil: bei drei Autos nebeneinander in der Kurve schoben sie sich
  // gegenseitig von der Strecke, weil gleichzeitig mehrere Angreifer aussen oder innen
  // lagen. Gezaehlt werden die AKTIVEN Sequenzen (g.attackUntil gesetzt, Phase 'raus'/'vorbei', seit v2.1.35 auch
  // 'ansage': aus ihr wird immer ein Angriff, und solange sie nicht zaehlte, konnten zwei Autos in derselben halben
  // Sekunde ansetzen. Das Einordnen zaehlt nicht, da ist niemand mehr bedraengt).
  // Bei mehr als einem Viertel der Rennwagen im Angriff wird nicht angesetzt.
  function ghostAttackeAktiv(car) {
    const feld = ghostFieldRacing();
    let n = 0;
    for (const o of feld) {
      if (!o.ghost) continue;
      if (o.ghost.attackUntil && o.ghost.passPhase !== 'rein') n++;
    }
    return n;
  }
  // ---- DIE UEBERHOLRATE ALS KONTINGENT (v0.9.55) -----------------------------------
  //
  // GEMELDET: "Setze Anzahl Ueberholmanoever standardmaessig auf 0.1 pro Runde pro 4 Autos.
  // Bei einem 10-Runden-Rennen waren es immer noch eher 1 pro Runde bei 6 Autos."
  // Der Regler skalierte nur die REICHWEITE, ab der angegriffen wird - jede Annaeherung
  // wurde trotzdem nach gut drei Sekunden zum Angriff. Jetzt ein Guthaben: je gefahrener
  // Feldrunde kommt Rate x (Autos/4) dazu, jeder Angriff kostet eins. 0,1 bei 6 Autos und
  // 10 Runden sind 1,5 Angriffe. Nur im Rennen; ausserhalb wird wie bisher gewuerfelt.
  const ueberholKonto = { guthaben: 0, stand: null, at: 0 };
  function ueberholKontoGilt() { return raceState === 'racing' || raceState === 'finishing'; }
  function ueberholKontoTick(now) {
    if (!ueberholKontoGilt()) { ueberholKonto.guthaben = 0; ueberholKonto.stand = null; return; }
    if (now >= ueberholKonto.at && now - ueberholKonto.at < 200) return;   // nach einer Simulation (eigene Uhr) kann at vorn liegen
    ueberholKonto.at = now;
    const feld = ghostFieldRacing();
    const L = (currentTrackTiles && currentTrackTiles.length) || 0;
    if (feld.length < 2 || L < 3) return;
    const mittel = feld.reduce((s, c) => s + ghostProgress(c), 0) / feld.length / L;
    if (ueberholKonto.stand === null) { ueberholKonto.stand = mittel; return; }
    const d = Math.max(0, Math.min(0.5, mittel - ueberholKonto.stand));
    ueberholKonto.stand = mittel;
    ueberholKonto.guthaben = Math.min(1.5, ueberholKonto.guthaben
      + (ghostCfg.ueberholRate || 0) * (feld.length / 4) * d);
  }
  function ghostAttackeErlaubt(car, ziel) {
    const feld = ghostFieldRacing();
    const autos = feld.filter((o) => o.ghost).length;
    if (autos <= 1) return true;
    // v2.1.35: wer selbst gerade ueberholt wird, setzt nicht an, und niemand greift ein Auto an, das schon in einem
    // Manoever steckt - bei acht und mehr Autos duerfen zwei Angriffe zugleich laufen, aber nicht im selben Knaeuel.
    if (feld.some((o) => o !== car && o.ghost && o.ghost.attackUntil && (o.ghost.passZiel === car || o === ziel || (ziel && o.ghost.passZiel === ziel)))) return false;
    // Faehrt neben dem Vordermann schon ein Drittes, ist die Bahn voll: er koennte nur in dieses hinein ausweichen.
    // Gerechnet mit vier Autos ueber 54 Minuten waren das fuenf der acht Beruehrungen.
    if (ziel && feld.some((o) => o !== car && o !== ziel && o.ghost && ghostNahe(ziel, o))) return false;
    const erlaubt = Math.max(1, Math.floor(autos / 4));
    return ghostAttackeAktiv(car) < erlaubt;
  }

  // ---- Wer faehrt AUF DER RUNDE dicht hinter mir? ----------------------------------
  //
  // NICHT ueber ghostProgress(), und das ist der Kern: der Fortschritt ist absolut
  // (Runden * Kachelzahl + Ort), also hat wer mich ueberrundet MEHR davon als ich. Er waere
  // damit "voraus" - und die blaue Flagge, die ihn finden soll, faende nie jemanden. Genau
  // dieser Denkfehler steckte im ersten Anlauf.
  //
  // Gesucht ist die Lage AUF DER RUNDE (ghostOrt: Kachel plus Phase, ohne Runden), mit
  // Ueberlauf an der Ziellinie. Wer eine Runde zurueck ist, sieht seinen Ueberrunder damit
  // dort, wo er wirklich ist: kurz hinter ihm auf derselben Runde.
  function ghostHinterMir(car) {
    const n = currentTrackTiles.length;
    const me = ghostOrt(car);
    if (me === null || !n) return null;
    let best = null, bestGap = Infinity;
    for (const o of ghostFieldRacing()) {
      if (o === car) continue;
      const seins = ghostOrt(o);
      if (seins === null) continue;
      let gap = (me - seins) % n;
      if (gap < 0) gap += n;                 // ueber die Ziellinie hinweg
      if (gap > 0 && gap < bestGap) { bestGap = gap; best = o; }
    }
    return best ? { car: best, gap: bestGap } : null;
  }

  // Das Auto direkt voraus und der Abstand in Kacheln. null, wenn keiner voraus ist.
  function ghostAhead(car) {
    const me = ghostProgress(car);
    let best = null, bestGap = Infinity;
    for (const o of ghostFieldRacing()) {
      if (o === car) continue;
      const gap = ghostProgress(o) - me;
      if (gap > 0 && gap < bestGap) { bestGap = gap; best = o; }
    }
    return best ? { car: best, gap: bestGap } : null;
  }

  // Wie schnell schrumpft der Abstand, in Kacheln je Sekunde? Numerisch aus dem Abstand
  // selbst, nicht aus den Tempi: der Abstand ist schon in Kacheln, seine Ableitung also in
  // Kacheln je Sekunde - eine Umrechnung ueber Kachellaengen wuerde eine Layout-Annahme
  // einfuehren, die hier keine braucht.
  //
  // Geglaettet, weil eine Ableitung auf einer geschaetzten Groesse rauscht: der Abstand
  // enthaelt die Phase innerhalb der Kachel, und die ist eine Schaetzung aus der gemessenen
  // Kacheldauer.
  function ghostClosing(car, gap) {
    const g = car.ghost;
    const now = rennZeitJetzt();
    if (gap === null) { g.gapLast = undefined; g.naehern = 0; return 0; }
    let roh = 0;
    if (g.gapLast !== undefined && g.gapAt) {
      const dtg = Math.max(0.02, (now - g.gapAt) / 1000);
      roh = (g.gapLast - gap) / dtg;
    }
    g.gapLast = gap; g.gapAt = now;
    g.naehern = (g.naehern || 0) * (1 - SPICE_GAP_GLATT) + roh * SPICE_GAP_GLATT;
    return g.naehern;
  }

  // ====================================================================================
  // DIE ZEITLUECKE: EIN ABSTAND MIT AUFLOESUNG
  // ====================================================================================
  //
  // GEMELDET: "Die Simulation sollte verhindern, dass die Autos sich dauernd rammen." Der
  // Abstandhalter dafuer war da und wirkte nicht, und der Grund ist gemessen:
  //
  //     DER KACHELABSTAND HAT UNTERHALB EINER KACHEL KEINE WERTE. In 1517 Stichproben, in
  //     denen der wahre Abstand unter einer Kachel lag - darunter 155, in denen er unter
  //     einer AUTOLAENGE lag -, meldete ghostAhead() jedes Mal genau 1,00. Nicht 0, nicht
  //     gebrochen: 1,00.
  //
  // Der Grund steht bei ghostProgress(): der Abstand ist die Differenz der Kachelzaehler
  // plus eine geschaetzte Kachelphase, und zwei Autos mit gleichem Tempo haben dieselbe
  // Phase - sie faellt heraus. Uebrig bleibt eine ganze Zahl, und die 0 verwirft
  // ghostAhead().
  //
  // FOLGE: der Abstandhalter hob bei 43 cm genauso stark ab wie bei 0 cm. Er konnte den
  // Unterschied nicht sehen. Der Sweep zeigt das auch von aussen - sechs Ghosts, 180 s:
  //
  //     Mindestabstand 0,7 (feuert nie)   80,6 Beruehrungen   56,7 Ueberholer je min
  //     Mindestabstand 1,2                78,3               43,7
  //     Mindestabstand 1,2 / Reichw. 2,2  65,3               33,0
  //
  // Beruehrungen und Ueberholmanoever bewegen sich ZUSAMMEN, und je Ueberholmanoever wird
  // es sogar schlechter (1,42 -> 1,79 -> 1,98 Beruehrungen). Mit dieser Groesse ist das
  // Rammen also nicht zu beheben, egal wie man die Schwelle stellt.
  //
  // ---- WAS AM TEPPICH WIRKLICH ZU MESSEN IST ----------------------------------------
  //
  // Das Auto meldet zwei Dinge: DASS es eine neue Kachel betreten hat (Byte 11 zaehlt) und
  // WANN das war (der Zeitpunkt des Pakets). Damit gibt es eine Groesse mit echter
  // Aufloesung, und es ist dieselbe, mit der im Rennsport gemessen wird:
  //
  //     Der Vorausfahrende hat Kachel T zum Zeitpunkt t1 betreten.
  //     Ich betrete Kachel T zum Zeitpunkt t2.
  //     Die Zeitluecke ist t2 - t1.
  //
  // Das ist eine Zeitnahme an einer Schleife, kein Schaetzwert - Millisekunden statt
  // Kacheln, also Zentimeter statt halber Meter. Und sie braucht nichts, was nur die
  // Simulation weiss: auf dem Teppich stehen beide Zeitpunkte genauso zur Verfuegung.
  //
  // Sie aktualisiert sich einmal je Kachel, also rund alle 400 ms. Das ist derselbe Takt,
  // in dem sich der Kachelabstand auch aendert - es wird nichts langsamer, nur genauer.
  function ghostKachelZeitNotieren(car) {
    const g = car.ghost;
    if (!g || g.tileIndex === null || g.tileIndex === undefined) return;
    if (!g.kachelZeit) g.kachelZeit = [];
    g.kachelZeit[g.tileIndex] = rennZeitJetzt();
  }

  // Die Zeitluecke zum Vorausfahrenden, in Sekunden. null heisst "nicht messbar" - und das
  // ist ein ehrliches Ergebnis und kein Fehler: in der ersten Runde hat der Vorausfahrende
  // meine Kachel noch nicht mit einem Stempel versehen, und ohne zwei Zeitpunkte gibt es
  // keine Differenz.
  const LUECKE_MAX_S = 5;
  function ghostZeitLuecke(car, ah) {
    const g = car.ghost;
    if (!ah || !ah.car || !ah.car.ghost || !g) return null;
    const t = g.tileIndex;
    if (t === null || t === undefined) return null;
    const meine = g.kachelZeit ? g.kachelZeit[t] : undefined;
    const seine = ah.car.ghost.kachelZeit ? ah.car.ghost.kachelZeit[t] : undefined;
    if (meine === undefined || seine === undefined) return null;
    const d = (meine - seine) / 1000;
    // Nicht positiv heisst: sein Stempel ist neuer als meiner. Das kann vorkommen, wenn er
    // eine ganze Runde vor mir liegt und die Kachel schon wieder betreten hat - dann ist die
    // Differenz keine Luecke, sondern ein Rundenrest, und eine Zahl daraus zu machen waere
    // geraten.
    if (!(d > 0)) return null;
    return d > LUECKE_MAX_S ? null : d;
  }

  // Tagesform fortschreiben. Begrenzter Zufallslauf: er haelt an, laeuft aber nicht weg.
  function ghostFormTick(car) {
    const g = car.ghost, now = rennZeitJetzt();
    if (!g.formAt) { g.formAt = now; g.form = 0; return; }
    if (now - g.formAt < SPICE_FORM_MS) return;
    g.formAt = now;
    if (!ghostCfg.wuerzeForm) { g.form = 0; return; }
    const amp = SPICE_FORM_AMP;
    g.form = Math.max(-amp, Math.min(amp,
      (g.form || 0) + (Math.random() * 2 - 1) * SPICE_FORM_STEP));
  }

  // Alle fuenf Bausteine auf das Zieltempo. Rueckgabe: der Faktor, und ob gerade attackiert
  // wird (das braucht die Linie, nicht das Tempo).
  // haarnadelNah ist OPTIONAL, mit Absicht: alle bestehenden Aufrufer (auch die
  // zahlreichen Pruefstellen, die ghostSpice() direkt mit einem erfundenen aheadTight
  // rufen) sollen ihr altes Verhalten unveraendert behalten. Nur wer die tatsaechliche,
  // laengere Reichweite von SPICE_PASS_KEIN_HAARNADEL_VORAUS braucht (ghostTick(), siehe
  // dort), gibt sie ausdruecklich mit.
  function ghostSpice(car, aheadTight, haarnadelNah) {
    const g = car.ghost, now = rennZeitJetzt();
    if (!wuerzeAn()) { g.attackUntil = 0; return { factor: 1, attack: 0 }; }

    ghostFormTick(car);
    let f = 1 + (g.form || 0);

    // 2. Fehler: gewuerfelt wird EINMAL je angebremster Kurve, nicht je Takt - sonst
    // haengt die Fehlerrate an der Taktfrequenz und nicht am Rennen.
    if (ghostCfg.wuerzeFehler && aheadTight.tight > 0 && aheadTight.dist <= 1) {
      if (g.mistakeArmed !== aheadTight.key) {
        g.mistakeArmed = aheadTight.key;
        // ---- WANN EIN FEHLER WAHRSCHEINLICHER IST ---------------------------------
        //
        // Eine konstante Wahrscheinlichkeit ist die Behauptung, dass Nass, falsche Reifen
        // und Druck von hinten nichts aendern. Alle drei Groessen liegen vor und werden
        // anderswo schon benutzt; hier skalieren sie dieselbe Wuerfelzahl.
        //
        // Der Druck ist der interessante: er macht aus einem Fehler eine FOLGE des
        // Hinterherfahrens, und damit entsteht das Bild, das man aus dem Rennsport kennt -
        // wer bedraengt wird, macht Fehler.
        const nass = ghostNassAnteil(car);
        const druck = (() => {
          const h = ghostHinterMir(car);
          return !!(h && h.gap <= SPICE_BLAU_REICHWEITE);
        })();
        const fehlerFaktor = (1 + 0.8 * nass)
                           * (reifenPassen(car) ? 1 : 1.5)
                           * (druck ? 1.3 : 1);
        if (Math.random() < SPICE_MISTAKE_P * ghostCharakter(car).fehler * fehlerFaktor) {
          const d = SPICE_MISTAKE_MS[0]
                  + Math.random() * (SPICE_MISTAKE_MS[1] - SPICE_MISTAKE_MS[0]);
          g.mistakeUntil = now + d;
          log(garageLabel(car) + ': verbremst sich.', 'info');
        }
      }
    } else if (aheadTight.tight === 0) {
      g.mistakeArmed = null;
    }
    // ---- EIN FEHLER KOSTET TEMPO UND SONST NICHTS (v2.1.35) -------------------------
    //
    // BESTELLT (29.12., Vorschlag 2.7): "Fahrfehler nur als Tempoverlust. Bei echten Autos nie absichtlich von der
    // Bahn fahren lassen, das kostet Autos und Nerven. Einen verpassten Bremspunkt sieht man auch so."
    // Seit v0.6.40 trug der Verbremser das Auto zusaetzlich um ein Drittel der halben Bahnbreite nach aussen. Dass ein
    // Fehler jemanden vorbeilaesst, besorgt jetzt der Ueberholplan: er rechnet den Zeitverlust als Gelegenheit
    // (ghostZielTempo in 90a2-npc-ueberholplan.js).
    //
    // stoer laeuft neben f mit: nur das, was dieses Auto GERADE bremst oder schiebt (Verbremser, Windschatten,
    // Angriff, blaue Flagge, Abstand). Daraus wird die Teilzeit bei freier Fahrt (ghostHebelNotieren).
    let stoer = 1;
    if (g.mistakeUntil && now < g.mistakeUntil) { f *= 1 - SPICE_MISTAKE_CUT; stoer *= 1 - SPICE_MISTAKE_CUT; }

    const ah = ghostAhead(car);
    // BESTELLT (experimentell): "Feld auffächern" (0-100 %) vergrößert den Abstand, die
    // "Überholrate" (0.1er Schritte, Vorgabe 0.5) skaliert die Reichweite, ab der ein
    // Angriff beginnt - kleinere Reichweite = weniger Ueberholmanoever.
    const feldF = 1 + (ghostCfg.feldAbstand || 0) / 100;
    // 0.5 ist die bisherige Abstimmung: bei der Vorgabe bleibt die Reichweite unveraendert.
    // Seit v0.9.55 steuert die Rate das Guthaben (ueberholKonto), nicht mehr die Reichweite.
    const ueberF = 1;
    ueberholKontoTick(now);
    const onStraight = aheadTight.tight === 0;
    // DIE ANNAEHERUNGSRATE GENAU EINMAL JE TAKT, und deshalb steht sie hier oben. Sie ist
    // eine ABLEITUNG mit Zustand (g.gapLast, g.gapAt): ein zweiter Aufruf im selben Takt
    // saehe dt ~ 0 und wuerde die Glaettung mit Unsinn fuettern. Gelesen wird sie vom
    // Abstandhalter weiter unten; sie steht hier oben, damit die Reihenfolge der Aufrufe
    // nicht daran haengt, welcher Zweig gerade laeuft.
    const naehern = ghostClosing(car, ah ? ah.gap : null);

    // 3. Windschatten
    if (ghostCfg.wuerzeWindschatten && ah && ah.gap <= SPICE_SLIP_TILES * feldF && onStraight) {
      const sog = 1 + SPICE_SLIP_GAIN * (1 - ah.gap / (SPICE_SLIP_TILES * feldF));
      f *= sog; stoer *= sog;
    }

    // 4. Attacke
    if (ah && ah.gap <= SPICE_ATTACK_RANGE * feldF * ueberF) {
      if (!g.closeSince) g.closeSince = now;
    } else {
      g.closeSince = 0;
    }
    // ---- Die Ueberholsequenz fortschreiben ----
    if (g.attackUntil) {
      const seit = now - (g.passSince || now);
      const ziel = g.passZiel;
      // Geschafft? Der Fortschritt entscheidet, nicht die Uhr.
      const durch = ziel && ziel.ghost
        && ghostProgress(car) > ghostProgress(ziel) + SPICE_PASS_CLEAR;
      if (g.passPhase !== 'rein' && durch) {
        g.passPhase = 'rein'; g.passAt = now;
        npcRennZaehler.geschafft++;
        // v2.1.35: kein sofortiger Konter - der Ueberholte wartet so lange wie nach einem Abbruch.
        if (!ziel.ghost.nurOrt) ziel.ghost.passBlockUntil = Math.max(ziel.ghost.passBlockUntil || 0, now + SPICE_PASS_BLOCK_MS);
        log(garageLabel(car) + ': vorbei an '
            + (ziel ? garageLabel(ziel) : '?') + ', ordnet sich ein.', 'info');
      } else if (g.passPhase === 'ansage'
                 && now - (g.ansageSeit || 0) >= SPICE_ANSAGE_MS) {
        // Angesagt, jetzt heraus. Und DIE UHR DES VERSUCHS FAENGT HIER AN, nicht bei der
        // Ansage: SPICE_PASS_MAX_MS ist die Zeit, die ein Ueberholmanoever dauern darf,
        // und die Ansage ist keines. Liesse man passSince stehen, haette jeder Versuch
        // 570 ms weniger Zeit - die Ankuendigung wuerde das Manoever verkuerzen, das sie
        // ankuendigt.
        g.passPhase = 'raus';
        g.passSince = now;
      } else if (g.passPhase === 'raus' && seit > SPICE_ATTACK_SIDE_MS) {
        g.passPhase = 'vorbei';
      }
      // ---- GEHT DIE RECHNUNG NOCH AUF? (v2.1.35) --------------------------------------
      // Sonst abbrechen, solange er noch hinten liegt (ghostUeberAbbruch, 90a2-npc-ueberholplan.js). Und solange
      // es weitergeht, haelt der andere seine Seite: bis v2.1.35 wich er feste 2,6 s aus und fuhr dann auf seine Spur
      // zurueck, auch wenn der Angreifer noch daneben lag.
      if (g.passPhase === 'raus' || g.passPhase === 'vorbei') {
        const warum = ghostUeberAbbruch(car, ziel);
        if (warum) {
          g.attackUntil = 0; g.attackSide = 0; g.passZiel = null; g.passPhase = null;
          g.passBlockUntil = now + SPICE_PASS_BLOCK_MS;
          npcRennZaehler.abgebrochen++;
          log(garageLabel(car) + ': bricht ab und bleibt dahinter, ' + warum + '.', 'info');
        } else if (ziel && ziel.ghost && !ziel.ghost.nurOrt && !ziel.ghost.verteidigt && ziel.ghost.yieldSide) {
          ziel.ghost.yieldUntil = Math.max(ziel.ghost.yieldUntil || 0, now + SPICE_PASS_TUCK_MS);
        }
      }
      // ---- WIRD MEINE SEITE GEDECKT? Dann einmal wechseln, sonst abbrechen ----------
      //
      // Der Vorausfahrende kann die angegriffene Seite abdecken (siehe SPICE_DEFEND_P), und
      // dann steht der Angreifer neben ihm statt an ihm vorbei. Gelesen wird dieselbe
      // Groesse wie ueberall, seine Querlage - nicht ein Merker "er verteidigt": ob er
      // WIRKLICH dort liegt, sagt nur die Querlage, und ein Merker waere ein zweiter Ort
      // fuer dieselbe Aussage.
      //
      // EINMAL wechseln, nicht dauernd: zwei Autos, die sich abwechselnd die Seite
      // zuschieben, sind genau das Bild, das der Abbruch verhindern soll.
      if ((g.passPhase === 'raus' || g.passPhase === 'vorbei') && ziel && ziel.ghost
          && g.attackSide) {
        const qz = ghostQuerLage(ziel);
        const gedeckt = qz !== null && Math.abs(qz) >= SPICE_PASS_PLATZ_MIN
                        && Math.sign(qz) === Math.sign(g.attackSide);
        if (gedeckt) {
          const frei = ghostSeitenFrei(car);
          if (!g.seiteGewechselt && frei[String(-g.attackSide)]) {
            g.attackSide = -g.attackSide;
            g.seiteGewechselt = true;
            g.passSince = now;          // der Versuch faengt mit der neuen Seite neu an
            log(garageLabel(car) + ': Seite gedeckt, wechselt.', 'info');
          } else {
            g.attackUntil = 0; g.attackSide = 0; g.passZiel = null; g.passPhase = null;
            g.passBlockUntil = now + SPICE_PASS_BLOCK_MS;
            npcRennZaehler.abgebrochen++;
            log(garageLabel(car) + ': Seite gedeckt, bricht ab.', 'info');
          }
        }
      }
      if (g.passPhase === 'rein' && now - g.passAt > SPICE_PASS_TUCK_MS) {
        g.attackUntil = 0; g.attackSide = 0; g.passZiel = null; g.passPhase = null;
      } else if (g.attackUntil && g.passPhase !== 'rein' && seit > (g.passMaxMs || SPICE_PASS_MAX_MS)
                 // v2.1.35: nicht im schlechtesten Augenblick. Liegt er genau daneben, darf er bis UEB_VERSUCH_MAX_MS zu
                 // Ende fahren - die Zeit ist sonst um, waehrend er gerade vorbeizieht.
                 && !(g.passPlan && seit < UEB_VERSUCH_MAX_MS && ziel && ghostProgress(car) > ghostProgress(ziel) - 0.3)) {
        // ABBRUCH. Der wichtigste Ausgang: ohne ihn klebt der Verfolger neben dem anderen,
        // bis die Uhr ablaeuft, und genau dort beruehren sich zwei Autos.
        g.attackUntil = 0; g.attackSide = 0; g.passZiel = null; g.passPhase = null;
        g.passBlockUntil = now + SPICE_PASS_BLOCK_MS;
        npcRennZaehler.abgebrochen++;
        log(garageLabel(car) + ': kommt nicht vorbei, ordnet sich wieder ein.', 'info');
      }
    }
    // ---- 4. DER PLATZ ENTSCHEIDET, NICHT DIE KACHELART ----------------------------
    //
    // Begruendung und Messung stehen bei SPICE_PASS_PLATZ_MIN. Der Linienversatz ist der
    // Anteil des Anschlags, den die Ideallinie hier schon belegt; was uebrig bleibt, ist der
    // Platz fuer einen Versatz daneben.
    // ====================================================================================
    // DER PLATZ, UND WARUM ER NICHT MEHR DIE LINIE FRAGT
    // ====================================================================================
    //
    // GEMELDET: "Beim Ueberholen [...] das hat diesmal gar nicht geklappt und die Autos
    // haben sich ewig gegenseitig angeschoben." Gemessen: in 120 s mit sechs Ghosts wurde
    // NULL Mal angesetzt - passTakte 0. Es hat nicht schlecht funktioniert, es hat gar nicht
    // stattgefunden.
    //
    // Hier stand:
    //
    //     linieHier = |Linienversatz * line * GHOST_LINE_STEER * Gewicht|
    //     platz     = max(0, 1 - linieHier)
    //     ... && platz >= SPICE_PASS_PLATZ_MIN (0,30)
    //
    // Der Gedanke war richtig fuer eine ADDITIVE Summe: die Linie belegt einen Anteil des
    // Anschlags, und was uebrig bleibt, ist der Platz fuer einen Versatz DANEBEN. Mit den
    // neuen Vorgaben bricht die Rechnung an zwei Stellen zusammen:
    //
    //   1. Die 3-Stufen-Linie belegt IMMER eine ganze Spur - das ist ihr Zweck. linieHier
    //      ist damit rund 1, platz rund 0.
    //   2. Und line steht auf 2,0. linieHier wird also rund 2, platz durch das max() genau
    //      0 - unter jeder Schwelle, fuer immer.
    //
    // Ein Deckel auf linieHier haette nicht geholfen: bei einer Spurlinie ist der Anteil
    // ehrlich 1, und dann ist der Platz ehrlich 0.
    //
    // ---- WAS JETZT GILT ------------------------------------------------------------
    //
    // Seit dem 2-Stufen-Ausweichen (SPUR_PASS_AUSSEN) ADDIERT der Ueberholversatz nicht mehr
    // zur Linie, sondern ERSETZT sie: Angreifer voll auf seine Seite, Vorausfahrender voll
    // auf die andere, die Mitte bleibt leer. Der Platz fuer ein Manoever haengt damit nicht
    // mehr daran, wieviel die Linie gerade belegt - die Linie ist waehrend des Manoevers
    // nicht zustaendig.
    //
    // Was BLEIBT, ist die physische Frage: passen zwei Autos hier nebeneinander? Und die ist
    // gemessen und beantwortet: zwei Autos brauchen 30,4 Prozent der Bahnbreite (AUTO_BREIT
    // in 60-track.js, 2 x 3,8 cm auf 25 cm). Das ist auf JEDER Kachel so. Die Antwort ist
    // also ja, und der einzige Ort, an dem sie nein waere, ist die Haarnadel - und die hat
    // ihre eigene Sperre eine Zeile weiter unten.
    //
    // platz bleibt als NAME erhalten, weil die Wahrscheinlichkeit unten mit ihm rechnet
    // und der Prueflauf ihn herausgibt. Sein Wert ist jetzt 1.
    //
    // Die Rechnung fuer linieHier ist MIT WEG und nicht nur unbenutzt: eine Zeile, die
    // rechnet und deren Ergebnis niemand liest, ist kein Beleg fuer eine Begruendung -
    // sie ist die naechste Stelle, an der jemand denkt, sie taete etwas.
    const platz = 1;
    // In eine Haarnadel hinein wird nicht angesetzt - siehe die Konstante.
    //
    // haarnadelNah kommt, wenn gegeben, aus einem EIGENEN Scan (ghostHaarnadelInSicht)
    // mit der vollen Reichweite von SPICE_PASS_KEIN_HAARNADEL_VORAUS. Der Rueckfall auf
    // aheadTight ist fuer Aufrufer da, die haarnadelNah nicht mitgeben (die Bremskurve in
    // ghostTick() braucht ihr aheadTight mit einer eigenen, KUERZEREN Reichweite, und
    // dieselbe Reichweite auf hier anzuwenden wuerde eine naehere, weniger enge Kurve
    // verschlucken - siehe die Begruendung bei ghostHaarnadelInSicht()). Ohne Layout
    // liefert keiner der beiden Wege eine Haarnadel, und das ist richtig: ohne Karte
    // weiss niemand, was kommt.
    const haarnadelVoraus = haarnadelNah !== undefined ? haarnadelNah
                            : (aheadTight.tight >= 2
                               && aheadTight.dist <= SPICE_PASS_KEIN_HAARNADEL_VORAUS);
    // Auf BEIDEN Seiten einer: dann gibt es keinen Weg vorbei, und ein Versuch endet im
    // Schieben. Die Wahl selbst steht weiter unten; hier wird nur nicht angesetzt.
    const seitenFrei = ghostSeitenFrei(car);
    const irgendeineSeiteFrei = seitenFrei['-1'] || seitenFrei['1'];
    // BESTELLT: "Kein Überholen in der Einführungsrunde." Im Formationstempo faehrt das
    // Feld ohnehin in der Zweierkolonne (formationOffset()) - ein Ueberholversuch wuerde
    // genau diese Kolonne aufloesen, und bei Boxentempo ist dafuer kein Grund: dort geht
    // es nicht um Position, sondern darum, geordnet zur Ziellinie zu kommen.
    if (ghostCfg.wuerzeUeberholen && !raceFormationLap
        && flagState !== 'yellow'                             // unter Gelb (auch Safety Car) nie
        && !(ah && ah.car && ah.car.role === 'safetycar')     // das Safety Car wird nie ueberholt
        && !g.attackUntil && g.closeSince && now - g.closeSince > SPICE_ATTACK_ARM_MS
        && platz >= SPICE_PASS_PLATZ_MIN
        && !haarnadelVoraus
        && irgendeineSeiteFrei
        && ghostAttackeErlaubt(car, ah ? ah.car : null)
        && (!ueberholKontoGilt() || ueberholKonto.guthaben >= 1)
        && now > (g.passBlockUntil || 0)) {
      // ---- RECHNEN STATT WUERFELN (v2.1.35) -------------------------------------------
      // Plan da: es geht vor der naechsten Haarnadel auf, also los. Plan false: es geht nicht auf, dahinter bleiben und
      // am naechsten Teil neu fragen. Plan null: die App weiss zu wenig (keine Strecke, noch keine Teilzeiten), dann
      // gilt die alte Regel mit dem Wuerfel. Begruendung und Rechnung: 90a2-npc-ueberholplan.js.
      const plan = SPICE_ATTACK_P > 0 && ah.car ? ghostUeberPlan(car, ah.car, seitenFrei, ghostUeberReserve(car), false) : null;
      const wuerfel = plan === null && now - (g.attackTriedAt || 0) > SPICE_ATTACK_RETRY_MS;
      if (wuerfel) g.attackTriedAt = now;
      // Die Angriffslust dieses Fahrers multipliziert mit - siehe charakterZiehen().
      if (plan || (wuerfel && Math.random() < SPICE_ATTACK_P * platz * ghostCharakter(car).angriff)) {
        g.passPlan = plan || null; g.planTeil = g.tileIndex; g.planFehl = 0;
        g.passMaxMs = plan ? Math.max(UEB_VERSUCH_MIN_MS, Math.min(UEB_VERSUCH_MAX_MS, plan.zeit * 1400)) : SPICE_PASS_MAX_MS;
        // attackUntil bleibt als "eine Sequenz laeuft"-Marke; die Phasen entscheiden.
        // Die Obergrenze steht jetzt bei SPICE_PASS_MAX_MS, nicht bei SPICE_ATTACK_MS.
        // Die Obergrenze deckt die Ansage MIT ab: attackUntil ist die Marke "eine
        // Sequenz laeuft", und ohne die Ansage darin waere sie einen Wimpernschlag zu
        // frueh abgelaufen.
        g.attackUntil = now + SPICE_ANSAGE_MS + g.passMaxMs + SPICE_PASS_TUCK_MS;
        g.passSince = now;
        if (ueberholKontoGilt()) ueberholKonto.guthaben -= 1;
        // ---- ERST ANSAGEN, DANN AUSSCHWENKEN --------------------------------------
        g.passPhase = 'ansage';
        g.ansageSeit = now;
        // ---- DIE SEITE IST DIE, AUF DER DER ANDERE NICHT IST -------------------------
        //
        // Hier stand "die andere Seite als die, auf der die eigene Linie liegt". Auf einer
        // Geraden ist das dasselbe - beide fahren dieselbe Linie -, in einer Kurve nicht:
        // dort weicht der Vorausfahrende gerade aus, hat eine eigene Spur oder liegt sonst
        // irgendwo, und die eigene Linie sagt darueber nichts.
        //
        // Die Querlage des ANDEREN ist die Groesse, die es dazu gibt (ghostQuerLage): seine
        // angeforderte Querlage, traege nachgefuehrt. Keine Messung - das Auto meldet seine
        // Querlage nicht -, aber das, was die App ihm geschickt hat, und damit die beste
        // verfuegbare Aussage. Ohne Vorausfahrenden bleibt die alte Regel.
        const qAnder = ah.car ? ghostQuerLage(ah.car) : null;
        const lo = ghostLineOffset(car);
        let seite = qAnder !== null ? (qAnder >= 0 ? -1 : 1)
                                    : (lo >= 0 ? -1 : 1);
        // ---- UND JETZT MIT RUECKSICHT AUF DRITTE UND AUF DIE NAECHSTE KURVE ---------
        //
        // 1. Ist die gewaehlte Seite von einem Dritten belegt, wird gewechselt - liegt auf
        //    BEIDEN einer, wird gar nicht angesetzt (die Pruefung steht in der Bedingung
        //    oben, hier ist nur noch die Wahl). Begruendung bei ghostSeitenFrei().
        //
        // 2. Sind beide Seiten frei, gewinnt die INNENSEITE der naechsten Kurve. Ein
        //    Manoever, das aussen zu Ende geht, wird am naechsten Kurvenausgang wieder
        //    eingesammelt: der Ueberholte hat dann die kuerzere Linie und zieht vorbei.
        //    Die Richtung kommt aus demselben Vorausblick, der ohnehin schon gerechnet ist.
        const frei = seitenFrei;
        if (plan) seite = plan.seite;               // v2.1.35: die Seite, auf der es schneller aufgeht
        else if (!frei[String(seite)] && frei[String(-seite)]) seite = -seite;
        else if (frei['-1'] && frei['1']) {
          // Die ERSTE Kurve in Reichweite, nicht die naechste Kachel: dazwischen liegen
          // meist Geraden, und ghostTurnDir() gibt fuer die 0. Gesucht ist die Richtung,
          // in die es als naechstes geht - innen ist die Seite, in die gedreht wird.
          let drehung = 0;
          for (let k = 1; k <= SPICE_SEITE_VORAUS && drehung === 0; k++) {
            drehung = ghostTurnDir(car, k);
          }
          if (drehung !== 0) seite = drehung;
        }
        g.attackSide = seite;
        // ---- WEN WIR UEBERHOLEN, UND WARUM DAS HIER FEHLTE ---------------------------
        //
        // g.passZiel wurde GELESEN (die Erfolgspruefung oben), GELOESCHT (beide Ausgaenge)
        // und im Ghost-Literal auf null gesetzt - aber nirgends zugewiesen. Es war also
        // immer null, und damit war
        //
        //     durch = ziel && ziel.ghost && Fortschritt(ich) > Fortschritt(ziel) + CLEAR
        //
        // IMMER FALSCH. Kein Manoever konnte je ueber den Fortschritt enden; jedes lief in
        // die Zeitsperre SPICE_PASS_MAX_MS und wurde als "kommt nicht vorbei, ordnet sich
        // wieder ein" verbucht - auch ein gelungenes. Dazu setzte jeder Abbruch eine
        // Wiederholsperre, der Angreifer war danach also erst einmal aus dem Rennen.
        //
        // Das erklaert die Meldung "die Autos haben sich ewig gegenseitig angeschoben"
        // besser als die Platzrechnung allein: selbst wenn angesetzt wurde, kam das
        // Manoever nie zum Abschluss, sondern klebte bis zum Ablauf der Uhr nebeneinander.
        //
        // AUFGEFALLEN IST ES AM FAHRERAUTO, und nur weil der neue Prueflauf danach fragte.
        // Der bestehende ghostPassProbe setzt passZiel VON HAND, um die Sequenz zu starten -
        // er hat den Fehler damit jahrelang verdeckt. Ein Prueflauf, der einen Zustand
        // selbst herstellt, prueft nicht mehr, ob ihn jemand herstellt.
        g.passZiel = ah.car || null;
        // UND DER VORAUSFAHRENDE WEICHT MIT AUS, zur anderen Seite. Vorher wich nur einer
        // aus, und zwei Autos auf 25 cm Bahnbreite brauchen beide Haelften - gemeldet als
        // "beim Ueberholen beruehren sie sich stark".
        //
        // Gesetzt wird es am ANDEREN Auto, und das ist Absicht: der Vorausfahrende weiss
        // nicht, dass hinter ihm einer ansetzt, und soll es hier erfahren. Ein Ghost, der
        // jeden Takt selbst nachsieht, ob ihn wer angreift, waere dieselbe Rechnung n-mal.
        //
        // ---- ODER ER VERTEIDIGT, und dann deckt er die angegriffene Seite ab --------
        //
        // Begruendung, Wahrscheinlichkeit und die vier Faelle, in denen Nachgeben Pflicht
        // bleibt, stehen bei SPICE_DEFEND_P. Geschrieben wird dieselbe Groesse wie beim
        // Ausweichen, nur mit umgekehrtem Vorzeichen - der Vorausfahrende geht AUF die
        // Seite, auf der der Angreifer vorbei will.
        let verteidigt = false;
        if (ah.car && ah.car.ghost && !ah.car.ghost.nurOrt && ghostCfg.wuerzeVerteidigen
            && flagState === 'green' && !ah.car.ghost.pit
            && !(ah.car.ghost.laps < g.laps)           // Ueberrundete verteidigen nicht
            // Die Neigung des VORAUSFAHRENDEN entscheidet, nicht die des Angreifers.
            && Math.random() < SPICE_DEFEND_P * ghostCharakter(ah.car).verteidigung) {
          verteidigt = true;
        }
        if (ah.car && ah.car.ghost) {
          ah.car.ghost.yieldSide = verteidigt ? g.attackSide : -g.attackSide;
          ah.car.ghost.yieldUntil = now + SPICE_ATTACK_MS;
          ah.car.ghost.verteidigt = verteidigt;
        }
        g.seiteGewechselt = false;      // einmal wechseln ist erlaubt, siehe unten
        npcRennZaehler.versuche++;
        log(garageLabel(car) + ': setzt zum Ueberholen an, '
            + (ah.car ? garageLabel(ah.car) + (verteidigt ? ' verteidigt.' : ' weicht aus.')
                      : 'freie Bahn.'), 'info');
        showHudToast(garageLabel(car).toUpperCase()
                     + (verteidigt ? ' ATTACKIERT, WIRD GEDECKT' : ' ATTACKIERT'));
      }
    }
    // Der Schub gilt NUR in der Phase 'vorbei': in 'raus' baut sich erst der Versatz auf,
    // in 'rein' ist das Manoever gelaufen und ein Schub waere nur noch Draengeln.
    if (g.attackUntil && g.passPhase === 'vorbei') {
      f *= 1 + SPICE_ATTACK_GAIN; stoer *= 1 + SPICE_ATTACK_GAIN;
    }

    // ---- BLAUE FLAGGE: EINE RUNDE ZURUECK, ALSO AUS DEM WEG ------------------------
    //
    // Begruendung bei SPICE_BLAU_REICHWEITE. Die Rundendifferenz ist eine Subtraktion auf
    // g.laps; wer auf der Runde dicht hinter mir faehrt, kommt aus ghostHinterMir() - und
    // warum das NICHT ueber den Fortschritt geht, steht dort.
    //
    // ZUR SEITE UND NICHT NUR LANGSAMER: ein Ueberrundeter, der nur lupft, bleibt auf der
    // Ideallinie und damit im Weg. Nach AUSSEN - der Schnellere soll die Linie bekommen -,
    // und die Aussenseite ist die Gegenseite der naechsten Kurve. Ohne Kurve in Reichweite
    // bleibt die Gegenseite der eigenen Linie.
    //
    // Und WAEHREND einer eigenen Attacke nicht: wer selbst gerade an einem Dritten vorbei
    // ist, hat ein Manoever laufen, und zwei Querbefehle auf einem Auto sind einer zu viel.
    if (ghostCfg.wuerzeBlau && !g.attackUntil) {
      const hinten = ghostHinterMir(car);
      if (hinten && hinten.car.ghost && hinten.gap <= SPICE_BLAU_REICHWEITE
          && (hinten.car.ghost.laps || 0) > (g.laps || 0)) {
        let drehung = 0;
        for (let k = 1; k <= SPICE_SEITE_VORAUS && drehung === 0; k++) {
          drehung = ghostTurnDir(car, k);
        }
        const lo = ghostLineOffset(car);
        g.yieldSide = drehung !== 0 ? -drehung : (lo >= 0 ? -1 : 1);
        g.yieldUntil = Math.max(g.yieldUntil || 0, now + SPICE_BLAU_MS);
        f *= 1 - SPICE_BLAU_LIFT; stoer *= 1 - SPICE_BLAU_LIFT;
        // Einmal melden, nicht je Takt: der Zustand haelt Sekunden, die Meldung nicht.
        if (!g.blauSeit || now - g.blauSeit > 4000) {
          g.blauSeit = now;
          log(garageLabel(car) + ': eine Runde zurueck, macht Platz fuer '
              + garageLabel(hinten.car) + '.', 'info');
        }
      }
    }

    // 6. Abstand halten, mit ZEITLUECKE statt festem Kachelabstand. Der noetige Abstand
    // waechst mit der Annaeherungsrate: eine Kachel Abstand bei einer Kachel je Sekunde
    // Annaeherung ist eine Sekunde bis zur Beruehrung, eine Kachel bei gleichem Tempo ist
    // unbegrenzt. Nicht waehrend einer Attacke: wer angreift, darf dichter heran, sonst gibt
    // es kein Ueberholen.
    let haeltAbstand = false;
    // ---- ZUERST DIE ZEITLUECKE, DANN DER KACHELABSTAND ALS RUECKFALL ---------------
    //
    // Die Zeitluecke ist die Groesse mit Aufloesung (siehe ghostZeitLuecke). Sie ist aber
    // nicht immer messbar - in der ersten Runde fehlt der Stempel des Vorausfahrenden -, und
    // dann bleibt der Kachelabstand. Er ist grob, aber er ist besser als nichts, und "in der
    // ersten Runde gilt kein Abstand" waere genau die stille Ausnahme, die man spaeter sucht.
    const luecke = ghostZeitLuecke(car, ah);
    g.zeitLuecke = luecke;                 // fuer die Messung und die Anzeige
    if (ghostCfg.wuerzeAbstand && ah && !g.attackUntil && luecke !== null) {
      // Die noetige Luecke waechst mit der Annaeherung: wer schnell aufholt, braucht mehr
      // Vorwarnung. naehern ist in Kacheln je Sekunde; der Beitrag wird in Sekunden
      // gerechnet, indem er mit derselben Kachelzeit skaliert, die die Luecke misst.
      const noetigS = SPICE_LUECKE_MIN_S
                    + SPICE_LUECKE_PER_CLOSING * Math.max(0, naehern);
      if (luecke < noetigS) {
        // DER ABHUB WAECHST JETZT WIRKLICH MIT DER NAEHE. Vorher war ah.gap immer 1,00 und
        // noetig 1,2 - der Abhub also eine Konstante von 0,167 mal LIFT, bei 43 cm wie bei
        // 0 cm. Mit der Zeitluecke geht er gegen den vollen Wert, wenn es eng wird.
        const ab = 1 - SPICE_GAP_LIFT * (1 - luecke / noetigS);
        f *= ab; stoer *= ab;
        haeltAbstand = true;
      }
    } else if (ghostCfg.wuerzeAbstand && ah && !g.attackUntil) {
      const noetig = SPICE_GAP_MIN + SPICE_GAP_PER_CLOSING * Math.max(0, naehern);
      if (ah.gap < noetig) {
        const ab = 1 - SPICE_GAP_LIFT * (1 - ah.gap / noetig);
        f *= ab; stoer *= ab;
        haeltAbstand = true;
      }
    }

    // ---- 5. DAS GUMMIBAND IST HIER ENTFALLEN ---------------------------------------
    //
    // Es bremste den Fuehrenden proportional zu seinem Vorsprung. Seit v0.5.32 tut "Feld
    // zusammenhalten" (ghostFeldStaffel) dasselbe besser: gestaffelt ueber das GANZE Feld
    // und symmetrisch um die Mitte, also ohne das mittlere Tempo zu senken.
    //
    // Beides zugleich waeren zwei Abschlaege auf dieselbe Groesse - der Fuehrende bekaeme
    // sie addiert und faellt zurueck, statt gehalten zu werden. Deshalb weg und nicht als
    // sechster Schalter: ein Schalter, dessen Einschalten eine andere Einstellung kaputt
    // macht, ist keine Wahl.

    // Der Seitenversatz faehrt beim Einordnen ZURUECK statt abzuschalten. Ein Sprung von
    // vollem Versatz auf null ist ein Ruck am Lenkservo und sieht aus wie ein Fehler.
    const versatz = !g.attackUntil ? 0
      // WAEHREND DER ANSAGE NOCH NICHT. Das ist der Unterschied zwischen "kuendigt an" und
      // "schwenkt aus und blinkt dabei" - siehe SPICE_ANSAGE_MS.
      : g.passPhase === 'ansage' ? 0
      : g.passPhase === 'rein'
        ? (g.attackSide || 0) * Math.max(0, 1 - (now - g.passAt) / SPICE_PASS_TUCK_MS)
        : (g.attackSide || 0);
    // haeltAbstand geht mit hinaus, weil der Aufrufer den Vorrang entscheiden muss - siehe
    // dort. Hier waere er falsch: das Feld zusammenzuhalten ist keine Wuerze.
    return { factor: f, attack: versatz, phase: g.passPhase || null, haeltAbstand, stoer };
  }

  // ---- Die Ideallinie ----
  // Rueckgabe: -1 ganz links, +1 ganz rechts, 0 Mitte. Vorzeichen wie bei der Lenkung,
  // positiv = rechts.
  //
  // Aussen anstellen, innen scheiteln, aussen heraus - ueber den GANZEN Kurvenzug, nicht je
  // Kachel. Die Haarnadel scheitelt spaeter als die 60-Grad-Kurve: bei 180 Grad wird tief
  // hineingebremst und der Scheitel liegt hinter der Mitte. 0.62 gegen 0.5.
  //
  // Was hier NICHT behauptet wird: dass die Zahl Zentimeter bedeutet. Es gibt keine
  // Rueckmeldung zur Querlage, also ist das eine offene Steuerung - ein Lenkanteil, den das
  // Auto gegen seine eigene Bahnfuehrung stellt. Die Annahme dahinter, ausgesprochen: ein
  // kleiner anhaltender Lenkanteil verschiebt, wo das Auto sitzt. Ob und wieviel dabei
  // herauskommt, sagen Rundenzeit und Abgaenge im Ergebnisfenster, nicht diese Funktion.
  function ghostLineHeuristic(car) {
    const tiles = currentTrackTiles;
    const g = car.ghost;
    if (!tiles || tiles.length < 3 || !g || g.tileIndex === null) return 0;
    const n = tiles.length;
    const at = (k) => tiles[((g.tileIndex + k) % n + n) % n].type;
    const ph = ghostTilePhase(car);
    const run = ghostRun(tiles, g.tileIndex);

    if (run.dir !== 0) {
      // Ist die ganze Runde eine Kurve, gibt es kein Aussen und kein Innen mehr - dann ist
      // es ein Kreis, und die schnellste Linie darauf ist die innere. Kein Sonderfall aus
      // Vorsicht, sondern weil die Formel unten sonst ueber die ganze Runde einmal
      // durchschwingen wuerde.
      if (run.len >= n) return run.dir;
      const ends = ghostRunEnds(run);
      const apex = run.tight >= 2 ? 0.62 : 0.5;
      const t = (run.pos + ph) / run.len;          // 0 am Kurveneingang, 1 am Ausgang
      return t < apex
        ? ends.entry + (run.dir - ends.entry) * (t / apex)
        : run.dir + (ends.exit - run.dir) * ((t - apex) / (1 - apex));
    }

    // Auf der Geraden: heraustragen, was aus der letzten Kurve kommt, und anstellen fuer
    // die naechste. Beide Anteile liegen in verschiedenen Haelften der Kachel, koennen sich
    // also nicht widersprechen, und an beiden Kachelgrenzen treffen sie genau den Wert, mit
    // dem der Kurvenzug endet bzw. anfaengt - deshalb gibt es dort keinen Sprung.
    let off = 0;
    if (ghostTurnOf(at(-1)) !== 0) {
      const prev = ghostRun(tiles, g.tileIndex - 1);
      off += ghostRunEnds(prev).exit * Math.max(0, 1 - ph / 0.5);
    }
    if (ghostTurnOf(at(1)) !== 0) {
      const next = ghostRun(tiles, g.tileIndex + 1);
      off += ghostRunEnds(next).entry * Math.max(0, (ph - 0.5) / 0.5);
    }
    return Math.max(-1, Math.min(1, off));
  }

  // ---- EINE Ideallinie fuer Bild und Auto ----
  //
  // Hier lagen zwei verschiedene Linien im Programm, und das war ein echter Fehler, kein
  // Schoenheitsproblem: der Editor zeichnete eine Minimalkruemmungslinie (idealLine(),
  // Relaxation ueber die Mittellinie, 2000 Durchlaeufe, auf die Bahnbreite begrenzt), und
  // die Ghosts fuhren meine Handregel "aussen, Scheitel, aussen". Wer im Editor eine Linie
  // sieht und dann zuschaut, wie das Auto eine andere faehrt, kann keiner von beiden
  // trauen.
  //
  // Also: die Ghosts lesen jetzt genau die Linie aus dem Editor. Die Vorzeichen passen ohne
  // Umrechnung bis auf das VORZEICHEN: trackNormals() zeigt nach LINKS in Fahrtrichtung
  // (gemessen, siehe dort), positive Lenkung ist rechts. Deshalb steht in ghostLineOffset()
  // ein Minus. Geteilt durch die Spanne ergibt das den Bereich -1 bis +1, den die
  // Ghost-Lenkung erwartet.
  //
  // Dazu kommt das Bremsprofil, das der Editor ohnehin schon rechnet und rot einfaerbt:
  // brakeProfile() misst den ANSTIEG der Kruemmung voraus, nicht die Kruemmung selbst - eine
  // Kurve, die man schon mit konstantem Radius faehrt, braucht kein Bremsen mehr. Das ist
  // genau die Groesse, die ein Tempoprofil braucht, und sie war da.
  //
  // Die Handregel bleibt als Rueckfall fuer den Fall, dass die Relaxation nichts findet
  // (zu wenige Kacheln), und weil sie ohne Layout-Geometrie auskommt.
  let lineCache = null;

  // Der Zwischenspeicher der Ideallinie, von aussen leerbar. Eine Funktion und keine
  // direkte Zuweisung, weil die Aufrufer in FRUEHEREN Dateien stehen (der Regler fuer
  // den Kurvenausgang in 80-sound.js): ein direkter Schreibzugriff auf dieses let traefe
  // von dort aus die temporale Todeszone. Eine Funktion wird hochgezogen und laeuft erst,
  // wenn jemand klickt.
  function ghostLineCacheLeeren() { lineCache = null; }
  function ghostLine() {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3) return null;
    // Das Modell gehoert in den Schluessel: sonst behaelt der Zwischenspeicher die Linie
    // des alten Modells, und der Schalter waere ohne Wirkung, bis sich das Layout aendert.
    //
    // ---- UND DIE FAHRGRENZEN AUCH, und das war ein stiller Fehler -------------------
    //
    // `lapTime` in diesem Zwischenspeicher ist die Rundenzeit, die buildLine() ueber
    // lapTimeOf() rechnet - und die haengt an vMax, aAcc, aBrk und aLat des EINGESTELLTEN
    // Fahrzeugs (fahrGrenzen() in 60-track.js liest physEngine.config). Wer in der
    // Werkstatt Antrieb, Reifen oder Masse wechselt, aendert damit die Rundenzeit der
    // Linie; der Zwischenspeicher hat es nicht gemerkt, weil Layout und Modell dieselben
    // blieben, und die Anzeige zeigte weiter die Zeit des alten Fahrzeugs.
    //
    // Eine Kennung der vier Zahlen im Schluessel heilt das von selbst - besser als eine
    // weitere Stelle, an der jemand ghostLineCacheLeeren() rufen muss und es irgendwann
    // vergisst.
    const gz = (typeof fahrGrenzen === 'function') ? fahrGrenzen() : null;
    const n4k = (getLineModel() === 'neon4' && typeof neon4Kennung === 'function') ? '|' + neon4Kennung() : '';
    const grenzKennung = (gz
      ? [gz.vMax, gz.aAcc, gz.aBrk, gz.aLat].map((x) => Math.round(x * 1000)).join('/')
      : '') + n4k;
    if (lineCache && lineCache.tiles === tiles
        && lineCache.model === getLineModel()
        && lineCache.grenzKennung === grenzKennung) return lineCache;
    const pts = trackCenterline(tiles);
    if (pts.length < 8) return null;
    const nrm = trackNormals(pts);
    // ---- DIE ZWEITE SCHLUSSPRUEFUNG, und sie war die folgenreichere -----------------
    //
    // Hier stand dieselbe Rechnung wie in 60-track.js, mit derselben Toleranz von 2 cm -
    // zwei Orte fuer eine Wahrheit, und dieser ist der, an dem GEFAHREN wird. Der Editor
    // zeigt bei einer nicht geschlossenen Strecke wenigstens "Offen"; hier hatte es keine
    // Anzeige und die volle Wirkung: bei `closed: false` klemmt idealLine() die Endpunkte
    // fest, und die Kruemmungsminimierung zieht `alpha` ueber lange Stuecke an den Anschlag.
    // Gemessen 25 Prozent aller Abtastpunkte am Rand - und dann faehrt der Ghost am Rand,
    // egal welchen Modus man waehlt.
    //
    // Jetzt EINE Funktion mit Lage UND Winkel; Begruendung und Zahlen stehen bei
    // trackSchluss() in 60-track.js.
    const closed = trackSchluss(pts).closed;
    const line = buildLine(pts, nrm, { closed, tiles });
    const path = pts.map((p, i) => [p.x + nrm[i].x * line.alpha[i],
                                    p.y + nrm[i].y * line.alpha[i]]);
    const brake = brakeProfile(path, closed);
    // Abtastpunkte je Kachel. Sie sind NICHT gleich viele: eine Haarnadel dreht dreimal so
    // weit und bekommt entsprechend mehr Punkte (siehe trackCenterline). Wer hier mit einer
    // festen Zahl je Kachel rechnet, laeuft auf einer Strecke mit Haarnadel aus dem Takt -
    // und zwar schleichend, weil es auf einer Strecke ohne Haarnadel stimmt.
    const ranges = tiles.map(() => ({ start: -1, count: 0 }));
    pts.forEach((p, i) => {
      if (p.tile < 0 || p.tile >= ranges.length) return;
      const r = ranges[p.tile];
      if (r.start < 0) r.start = i;
      r.count++;
    });
    // ---- WARUM DAS TEMPOPROFIL v[] HIER NICHT LIEGT, obwohl es fertig dasteht -------
    //
    // lapTimeOf() rechnet fuer jede Linie ein vollstaendiges Tempoprofil v[] je
    // Abtastpunkt, und jedes Linienmodell gibt es heraus. Der naheliegende Griff waere,
    // es als Tempodeckel zu nehmen. GEMESSEN IST DAS FALSCH, und zwar deutlich - zwei
    // Haarnadeln (SG2H2G2J2), vier Autos, 90 s, je drei Laeufe:
    //
    //     Deckel aus    16,32 s Runde    15,3 Beruehrungen/min     9,8 Ueberholmanoever/min
    //     Deckel an     25,56 s Runde    78,9 Beruehrungen/min     1,5 Ueberholmanoever/min
    //
    // 57 Prozent langsamer, und die Autos schieben statt zu ueberholen. Der Grund ist
    // grundsaetzlich und keine Abstimmungsfrage: die Kurvengrenze im Profil ist
    // sqrt(aLat / Kruemmung), also die Grenze eines FREIEN Fahrzeugs. Ein Auto auf der
    // Schiene bekommt seine Querkraft von der Schiene; seine Grenze liegt weit darueber.
    // Das Profil ist gebaut, um LINIEN ZU VERGLEICHEN - dafuer ist die Annahme richtig und
    // dort bleibt es. Als Tempogrenze fuer ein schienengefuehrtes Auto ist es die falsche
    // Groesse, und ein Feld, das niemand liest, waere die naechste Stelle, an der jemand
    // denkt, es taete etwas.
    //
    // Dasselbe Schicksal hat der Bremspunkt, der aus dem Profil folgen sollte - dort lag
    // es nicht an aLat, sondern am Quadrat des Tempos. Die Zahlen stehen bei
    // ghostAheadTightest() weiter unten.
    lineCache = { tiles, alpha: line.alpha, limit: line.limit, span: line.span,
                  brake, ranges, closed, points: pts.length,
                  model: line.model, lapTime: line.lapTime || null,
                  gain: line.gain || 0,
                  grenzKennung };
    return lineCache;
  }

  // ---- Faehrt das Auto die Strecke ANDERSHERUM, als sie eingetragen ist? --------------
  //
  // WOZU. Gemeldet: "Ghosts fahren komisch: in jeder Kurve ganz aussen und nicht
  // Ideallinie, egal welchen Modus ich waehle." In JEDER Kurve, in beiden Richtungen - und
  // das kann nur eine Ursache haben, die die Kurvenrichtung insgesamt umdreht.
  //
  // Nachgemessen ist die Ideallinie in Ordnung: sie ist mit 607 gegen 648 Zeichnungseinheiten
  // kuerzer als die Mittellinie, also die innere, und ghostLineOffset() dreht ihr Vorzeichen
  // in einen Lenkbefehl zum Scheitel - auf einer Rechtsstrecke gemessen +59 von 127, also
  // nach rechts. Positives Byte 7 ist rechts; das bestaetigt der Stick, dessen Anzeige
  // `left = 75 + nx * R` nach rechts wandert, wenn der Wert steigt.
  //
  // Bleibt eine Erklaerung, die alles umdreht: die Strecke ist SPIEGELBILDLICH eingetragen,
  // oder das Auto faehrt sie in der anderen Richtung. Dann ist jede Kurve, die das Layout
  // als rechts fuehrt, fuer das Auto eine Linkskurve - und die Linie zieht in jeder Kurve
  // nach aussen. Genau das gemeldete Bild.
  //
  // DAS IST MESSBAR, und zwar ohne jede Ausrichtung: Byte 12 unterscheidet links von rechts
  // (0x03 gegen 0x04, 0x05 gegen 0x06). Man zaehlt also, was das AUTO an Kurvenrichtungen
  // meldet, und vergleicht es mit dem, was im Layout steht. Kein Vorausblick, keine Phase,
  // keine Annahme ueber die Ausrichtung - nur zwei Zaehlerstaende.
  //
  // ES WIRD NUR GEMELDET UND NICHTS UMGESTELLT. Ob die Strecke falsch eingetragen ist oder
  // das Auto andersherum fahren soll, kann diese App nicht wissen - beides ist eine
  // Entscheidung des Menschen, der die Bahn gelegt hat. Eine App, die das Layout
  // stillschweigend spiegelt, macht aus einem sichtbaren Fehler einen unsichtbaren.
  const RICHTUNG_MIN = 6;      // so viele gemeldete Kurven, bevor geurteilt wird
  const RICHTUNG_KLAR = 0.8;   // so eindeutig muss es sein

  // v1.3.132: auch die 30-Grad-Teile (weit und klein).
  function kurvenSeite(code) {
    if (code === TILE_TYPE.CURVE_RIGHT || code === TILE_TYPE.HAIRPIN
        || code === TILE_TYPE.WEIT_RIGHT || code === TILE_TYPE.KLEIN_RIGHT) return 1;
    if (code === TILE_TYPE.CURVE_LEFT || code === TILE_TYPE.HAIRPIN_LEFT
        || code === TILE_TYPE.WEIT_LEFT || code === TILE_TYPE.KLEIN_LEFT) return -1;
    return 0;
  }

  function richtungPruefen(car) {
    const g = car.ghost;
    const tiles = currentTrackTiles;
    if (!g || !tiles || tiles.length < 3 || g.richtungGemeldet) return;
    const seite = kurvenSeite(car.tileCode);
    if (!seite) return;
    g.kurvenRechts = (g.kurvenRechts || 0) + (seite > 0 ? 1 : 0);
    g.kurvenLinks = (g.kurvenLinks || 0) + (seite < 0 ? 1 : 0);
    const gesamt = g.kurvenRechts + g.kurvenLinks;
    if (gesamt < RICHTUNG_MIN) return;
    // Was das LAYOUT hergibt.
    let lR = 0, lL = 0;
    for (const t of tiles) {
      const s = kurvenSeite(t.type);
      if (s > 0) lR++; else if (s < 0) lL++;
    }
    if (lR + lL < 2) { g.richtungGemeldet = true; return; }   // fast nur Geraden, nichts zu sagen
    const autoRechts = g.kurvenRechts / gesamt;
    const layoutRechts = lR / (lR + lL);
    // Beide klar, aber gegenlaeufig.
    const klar = (x) => x >= RICHTUNG_KLAR || x <= 1 - RICHTUNG_KLAR;
    if (klar(autoRechts) && klar(layoutRechts)
        && (autoRechts >= RICHTUNG_KLAR) !== (layoutRechts >= RICHTUNG_KLAR)) {
      g.richtungGemeldet = true;
      log(garageLabel(car) + ': Das Auto meldet ' + g.kurvenRechts + ' Rechts- und '
          + g.kurvenLinks + ' Linkskurven, das eingetragene Layout hat ' + lR + ' und ' + lL
          + '. Die Strecke ist also spiegelbildlich eingetragen oder wird andersherum '
          + 'gefahren - dann zieht die Ideallinie in JEDER Kurve nach aussen statt zum '
          + 'Scheitel. Strecke neu einlesen oder in der anderen Richtung starten.', 'err');
      showHudToast('STRECKE ANDERSHERUM');
    } else if (gesamt >= RICHTUNG_MIN * 3) {
      // Genug gesehen und kein Widerspruch: nicht weiter zaehlen.
      g.richtungGemeldet = true;
    }
  }

  // Abtastindex fuer (Kachel, Phase). null, wenn es zu dieser Kachel keine Punkte gibt.
  function ghostLineIndex(lc, tileIndex, phase) {
    if (!lc || tileIndex === null || tileIndex === undefined) return null;
    const r = lc.ranges[((tileIndex % lc.ranges.length) + lc.ranges.length) % lc.ranges.length];
    if (!r || r.start < 0 || !r.count) return null;
    const k = Math.min(r.count - 1, Math.max(0, Math.floor(phase * r.count)));
    return r.start + k;
  }

  // ---------------------------------------------------------------- Lernen je Runde
  //
  // (1+1)-Strategie, das einfachste, was hier funktioniert: ein Elternwert, ein Kind je
  // Runde, behalten oder verwerfen. Kein Verlauf, keine Population - eine Runde ist eine
  // Auswertung, und in einem Rennen gibt es davon zwanzig, nicht zwanzigtausend. Alles
  // Groessere waere ein Verfahren, das nie genug Daten bekommt.
  //
  // Zwei Groessen werden gedreht, und zwar genau die zwei, die dieses Auto ueberhaupt hat:
  //
  //   pace  - Faktor auf das Grundtempo. Mehr Tempo, mehr Risiko.
  //   push  - Faktor auf den Ausschlag der Ideallinie. Weiter aussen anstellen und
  //           weiter innen scheiteln kostet Lenkanteil, und Lenkanteil ist das, was das
  //           Auto von der Bahn holt.
  //
  // Die Annahmeregel ist der eigentliche Inhalt: schneller UND kein Abgang. Ein Abgang
  // macht den Versuch ungueltig, egal wie schnell die Runde war. Sonst lernt das Verfahren
  // zuverlaessig, dass Abfliegen sich lohnt, solange man vorher schnell genug war.
  const LEARN_SIGMA0 = 0.055;   // Anfangsschrittweite, in Anteilen
  const LEARN_SIGMA_MIN = 0.012;
  const LEARN_SIGMA_MAX = 0.10;
  // Harte Deckel. pace nach oben, weil ein Ghost, der schneller faehrt als der Spieler es
  // koennte, kein Gegner mehr ist, sondern ein Aergernis.
  const LEARN_PACE = [0.75, 1.30];
  const LEARN_PUSH = [0.40, 1.25];

  function learnState(car) {
    if (!car.learn) {
      car.learn = { pace: 1, push: 1, sigma: LEARN_SIGMA0,
                    bestMs: null, tryPace: null, tryPush: null,
                    kept: 0, rejected: 0, offs: 0, tries: 0 };
    }
    return car.learn;
  }

  // Der Kippwert aus der Messung im Entwicklertab, als Obergrenze fuer den Lenkanteil.
  // Ohne Messung wird NICHT geraten: dann gilt ein vorsichtiger Vorgabewert, und der Grund
  // steht daneben. Ein erfundener Kippwert waere schlimmer als keiner, weil er wie eine
  // Messung aussieht.
  function learnSteerCap() {
    const zeilen = (typeof lat === 'object' && lat && lat.rows) ? lat.rows : [];
    const gekippt = zeilen.find(r => !r.ok);
    if (gekippt) {
      // Kippwert vorhanden: die Haelfte davon, wie die Doku es fuer die Ideallinie
      // festhaelt.
      return Math.max(0.15, Math.min(1, gekippt.steer * 0.5));
    }
    const hielten = zeilen.filter(r => r.ok);
    if (hielten.length) {
      // Gemessen, aber nie gekippt: dann ist der hoechste haltende Wert selbst die Grenze.
      // Ihn zu halbieren waere zu vorsichtig, ihn zu ueberschreiten unbelegt - wir wissen
      // nur, dass es BIS hierhin haelt, und nicht, wo es aufhoert.
      return Math.max(0.15, Math.min(1, hielten[hielten.length - 1].steer));
    }
    // Keine eigene Messung - aber eine fremde, und die ist besser als ein Vorgabewert aus
    // Vorsicht. Hier stand 0,55 mit dem Vermerk "einen Kippwert zu erfinden waere schlimmer
    // als keinen zu haben". Der Kippwert ist weiterhin nicht gemessen; was jetzt gemessen
    // ist, ist der Lenkbefehl, den die ORIGINAL-APP ihren eigenen Ghosts schickt:
    //
    //     Aufzeichnung 21.08., zwei Ghosts ueber 16 Runden
    //       Ghost 1   |Lenkbyte| im Mittel 32,2 von 127, Spitze 127, ungleich 0 in 56,3 %
    //       Ghost 2   |Lenkbyte| im Mittel 47,3 von 127, Spitze 127, ungleich 0 in 80,0 %
    //
    //     unsere Ghosts, Vorgabe, gemessen mit ghostDriveProbe
    //       mit Karte |Lenkbyte| im Mittel 18,3, Spitze 44
    //
    // Die Original-App faehrt also regelmaessig VOLLEN Anschlag, unsere kamen nie ueber ein
    // Drittel. Gemeldet wurde das als "sie fahren stumpf ihre Spur, keine Querlage" - und
    // das war keine Feinheit, sondern ein Deckel bei 0,55, der obendrein mit line = 0,7
    // multipliziert wird und damit bei 0,385 endete.
    //
    // Ein Deckel, der strenger ist als die App des Herstellers, ist keine Vorsicht, sondern
    // eine Einschraenkung ohne Beleg. Wer sein Auto kippen sieht, misst den Kippwert im
    // Entwicklertab unter "Querablage" - eine ECHTE Messung sticht diesen Wert weiterhin.
    return 1.0;
  }

  // Vor jeder Runde einen Versuch ziehen.
  function learnPropose(car) {
    if (!ghostCfg.learnPace || !car.ghost) return;
    const L = learnState(car);
    const w = () => (Math.random() * 2 - 1 + Math.random() * 2 - 1) / 2;   // grob normal
    L.tryPace = Math.max(LEARN_PACE[0], Math.min(LEARN_PACE[1], L.pace + w() * L.sigma));
    L.tryPush = Math.max(LEARN_PUSH[0], Math.min(LEARN_PUSH[1], L.push + w() * L.sigma));
    L.tries++;
  }

  // Nach jeder Runde bewerten. ms = Rundenzeit, offs = Abgaenge in DIESER Runde.
  function learnSettle(car, ms, offs) {
    if (!ghostCfg.learnPace || !car.ghost) return;
    if (car.role === 'online') return;   // v1.9.32: der Lokale Zwilling faehrt dem Vorbild nach, daraus lernt kein NPC
    const L = learnState(car);
    if (L.tryPace === null) { L.bestMs = L.bestMs === null ? ms : Math.min(L.bestMs, ms); return; }
    if (offs > 0) {
      // Abgang: Versuch verworfen, UND zurueckgenommen. Beides, nicht nur eins: nach einem
      // Abflug ist die Elternstellung selbst verdaechtig, weil der Versuch von ihr nur
      // wenig entfernt war. Ein Prozent Tempo weniger ist billig, ein Abflug nicht.
      L.rejected++; L.offs++;
      L.pace = Math.max(LEARN_PACE[0], L.pace * 0.97);
      L.push = Math.max(LEARN_PUSH[0], L.push * 0.95);
      L.sigma = Math.max(LEARN_SIGMA_MIN, L.sigma * 0.6);
      log(garageLabel(car) + ': Abgang, Versuch verworfen und vorsichtiger.', 'info');
    } else if (L.bestMs === null || ms < L.bestMs) {
      // Schneller und heil: behalten, und den naechsten Schritt etwas groesser wagen.
      L.pace = L.tryPace; L.push = L.tryPush;
      L.bestMs = ms; L.kept++;
      L.sigma = Math.min(LEARN_SIGMA_MAX, L.sigma * 1.15);
    } else {
      L.rejected++;
      L.sigma = Math.max(LEARN_SIGMA_MIN, L.sigma * 0.9);
    }
    L.tryPace = null; L.tryPush = null;
    learnPropose(car);
  }

  // Die zwei Faktoren, die der Fahrer gerade benutzt: waehrend einer Runde der Versuch,
  // sonst der Elternwert.
  function learnFactors(car) {
    if (!ghostCfg.learnPace || !car.learn) return { pace: 1, push: 1 };
    const L = car.learn;
    return { pace: L.tryPace === null ? L.pace : L.tryPace,
             push: L.tryPush === null ? L.push : L.tryPush };
  }

  // ---- Rueckfall ohne Karte: nur der gemeldete Code und die Phase --------------------
  //
  // GEMESSEN WAR DAS PROBLEM: ohne gebaute oder gelernte Strecke bewegte die Ideallinie das
  // Lenkbyte um 0,3 von 127 - also nichts. Mit Strecke sind es 15,3. Beide anderen
  // Linieneinstellungen wirken ohne Karte weiter (eigene Spuren 18,4), und deshalb kam der
  // Eindruck "eigene Linien gehen ein bisschen, Ideallinie gar nicht" - er war richtig.
  //
  // Was OHNE Karte trotzdem bekannt ist: der Code der Kachel, auf der das Auto JETZT liegt
  // (Byte 12), und die Phase darin (aus dem Kachelzaehler und der gemessenen Kacheldauer).
  // Das reicht fuer ein Aussen-Scheitel-Aussen je Kachel.
  //
  // WAS DAS NICHT KANN, und das gehoert dazu: es sieht die Kachel nicht, die kommt. Eine
  // Doppelkurve wird deshalb zweimal einzeln gefahren statt in einem Zug - genau der Fehler,
  // wegen dem die kartengestuetzte Handregel auf ganze Kurvenzuege umgebaut wurde. Ohne
  // Karte ist das nicht zu vermeiden; grob ist besser als nichts, und der Regler sagt
  // jetzt, in welchem der drei Faelle er steckt.
  function ghostLineFromCode(car) {
    const g = car.ghost;
    if (!g || !car.tileAt) return 0;
    const dir = ghostTurnOf(car.tileCode);
    if (!dir) return 0;                       // Gerade, Start/Ziel, keine Lesung
    const tight = ghostTileInfo(car.tileCode).curve;
    const ph = ghostTilePhase(car);
    // Der Scheitel der Haarnadel liegt spaeter, aus demselben Grund wie in der Handregel:
    // bei 180 Grad wird tief hineingebremst.
    const apex = tight >= 2 ? 0.62 : 0.5;
    // Aussen ist -dir, innen +dir. Linear hin und zurueck.
    const v = ph < apex
      ? -dir + 2 * dir * (ph / apex)
      : dir - 2 * dir * ((ph - apex) / (1 - apex));
    return Math.max(-1, Math.min(1, v));
  }

  function ghostLineOffset(car) {
    const lc = ghostLine();
    const g = car.ghost;
    if (!lc || !g) return ghostLineMitDeckel(car, ghostLineHeuristic(car)
                                             || ghostLineFromCode(car));
    const ph = ghostTilePhase(car);
    const i = ghostLineIndex(lc, g.tileIndex, ph);
    if (i === null) return ghostLineMitDeckel(car, ghostLineHeuristic(car)
                                             || ghostLineFromCode(car));
    // ---- DER BEZUG IST DIE BAHNBREITE UND NICHT DIE SPANNE DER LINIE ----------------
    //
    // Hier stand `lc.span || lc.limit` mit der Begruendung, die Relaxation nutze die
    // Bahnbreite nicht immer voll aus und der Ausschlag waere sonst kuenstlich klein. Das
    // war ein Denkfehler mit einer messbaren Folge: eine Normierung auf die eigene Spanne
    // STRECKT jede Linie auf den vollen Anschlag und wirft damit genau die Information weg,
    // die eine Linie ausmacht - wie weit sie sich vom Mittelstreifen entfernt.
    //
    // Aufgefallen ist es erst mit dem dritten Modell, und das erklaert, warum es so lange
    // unbemerkt blieb:
    //
    //     Modell        Spanne   Deckel   Verstaerkung
    //     Kruemmung      9,28     8,63       1,00
    //     Rundenzeit     9,28     8,63       1,00
    //     Late Apex      4,06     8,63       2,29
    //
    // Die alten zwei Modelle legen die Linie ohnehin an den Rand, span und limit sind dort
    // dasselbe, und die Zeile war wirkungslos. Late Apex nutzt 4 cm von 9,3 - und wurde
    // damit auf mehr als das Doppelte gestreckt. Gemeldet als "wenn ich Late Apex waehle und
    // simuliere, fahren die Autos nicht auf der Ideallinie sondern steuern Kurven mal innen
    // und mal aussen an": genau das ist eine um 2,29 verstaerkte Linie.
    //
    // limit ist die halbe nutzbare Bahnbreite und damit die Groesse, in der alpha gemessen
    // ist. Der Regler "Ideallinie" skaliert davon - dafuer ist er da.
    const ref = Math.max(1e-6, lc.limit || lc.span);
    // DAS VORZEICHEN IST GEDREHT, und das war ein echter Fehler, kein Feinschliff.
    //
    // trackNormals() zeigt nach LINKS in Fahrtrichtung. Gemessen: auf der ersten Geraden
    // ist das Skalarprodukt der Normale mit der Fahrtrichtungs-Rechten genau -1, nicht +1.
    // Der Kopfkommentar der Funktion behauptet das Gegenteil, und diese Zeile hat ihm
    // geglaubt - also lenkten die Ghosts in JEDER Kurve nach aussen statt zum Scheitel.
    // In 60-track.js:849 steht der Irrtum fuer die Randsteine schon berichtigt; hier nicht.
    //
    // Die Linie selbst war immer richtig: sie ist mit 581 gegen 648 Zeichnungseinheiten
    // kuerzer als die Mittellinie, also die INNERE - Geometrie, keine Ansichtssache.
    const roh = Math.max(-1, Math.min(1, -lc.alpha[i] / ref));
    // Lernfaktor und die harte Grenze aus dem Kippwert. Die Grenze steht NACH dem Faktor:
    // das Lernen darf das Tempo hochtreiben, aber nicht ueber die Lenkung hinaus, bei der
    // das Auto gemessen die Bahn verlaesst.
    const f = learnFactors(car);
    const cap = learnSteerCap();
    // DER DECKEL SKALIERT, ER SCHNEIDET NICHT AB. Vorher stand hier eine Klemme auf den
    // Wert, und weil die Linie auf dieser Bahnbreite fast ueberall am Rand liegt, kam in der
    // Kurve eine KONSTANTE heraus: die Spanne ueber 16 Abtastpunkte war exakt 0,000, und
    // zwar in beiden Linienmodellen. Zwei unabhaengige Optimierer, die bitgleich dasselbe
    // Konstante liefern, sind der Beweis, dass nicht sie das Ergebnis bestimmen, sondern
    // die Klemme. Der Scheitel war da und wurde weggeschnitten.
    //
    // Skaliert bleibt die Grenze dieselbe (|roh| <= 1, also |Ausgabe| <= cap), aber die Form
    // ueberlebt: gemessen 0,144 Kurvenspanne im Rundenzeitmodell statt 0,000.
    const roh2 = Math.max(-1, Math.min(1, roh * f.push));
    // v1.3.123/1.3.132: maximale NPC-Querlage begrenzt nur die Aussenlage (npcQuerBegrenzen, Vorgabe 0,9).
    return npcQuerBegrenzen(car, roh2 * cap, ph);
  }

  // Lernfaktor und Kippwert-Deckel, fuer die zwei Rueckfallquellen. Sie gingen vorher OHNE
  // Deckel hinaus: die Handregel liefert bis +/-1, die gerechnete Linie war auf 0,55
  // begrenzt - der Rueckfall durfte also fast das Doppelte anfordern, obwohl die Messung
  // sagt, dass das Auto darueber die Bahn verlaesst. Ein Rueckfall, der mehr darf als der
  // Normalfall, ist keine Vorsicht.
  function ghostLineMitDeckel(car, roh) {
    const f = learnFactors(car);
    const cap = learnSteerCap();
    // v1.3.123/1.3.132: maximale NPC-Querlage begrenzt nur die Aussenlage (npcQuerBegrenzen, Vorgabe 0,9).
    return npcQuerBegrenzen(car, Math.max(-1, Math.min(1, roh * f.push)) * cap);
  }

  // Bremsbedarf an der Stelle, an der das Auto gerade ist: 0 = freie Fahrt, 1 = voll
  // anbremsen. Aus demselben Profil, das der Editor rot zeichnet.
  function ghostBrakeDemand(car) {
    const lc = ghostLine();
    const g = car.ghost;
    if (!lc || !g) return null;
    const i = ghostLineIndex(lc, g.tileIndex, ghostTilePhase(car));
    return i === null ? null : lc.brake[i];
  }

  // ====================================================================================
  // EIN BREMSPUNKT WAERE HIER KEINE GROESSE - GEMESSEN, NICHT GEAHNT
  // ====================================================================================
  //
  // Gebremst wird ausschliesslich reaktiv: der Regler sieht eine Abweichung vom Ziel und
  // bremst proportional (GHOST_KP_BREMSE), dazu ein Boden aus dem Bremsprofil der Linie.
  // Einen Bremspunkt - "ab dieser Entfernung muss ich bremsen, um die Kurve zu treffen" -
  // gibt es nirgends, und das sieht nach einer Luecke aus. Sie ist gebaut, gemessen und
  // wieder entfernt worden; die Zahlen stehen hier, damit es niemand ein zweites Mal baut.
  //
  // Gerechnet wurde die Lehrbuchform: noetige Verzoegerung a = (v² - vZiel²) / (2 s),
  // Bremsbefehl a / aBrk. Zieltempo aus der Kachelregel, Entfernung aus tileLength() minus
  // dem auf der Kachel schon gefahrenen Weg (g.kachelWeg), aBrk aus fahrGrenzen(). Vier
  // Kacheln Vorausschau. Gemessen mit ghostDriveProbe auf zwei Haarnadeln (SG2H2G2J2):
  //
  //     Ghost-Tempo   noetiger Bremsweg   hoechster Bremsbefehl
  //        55 %             1,7 cm               0,032
  //        80 %             2,0 cm               0,032
  //       100 %             1,4 cm               0,140
  //
  // EINE KACHEL IST 43 CM LANG. Der Bremsweg betraegt also rund vier Prozent einer Kachel -
  // das Auto legt die Tempodifferenz zur Kurve in zwei Zentimetern ab. Ein Bremspunkt
  // beschreibt damit nichts: er liegt immer INNERHALB des Takts, in dem der reaktive
  // Regler ohnehin schon bremst. In der Rennsimulation war die Wirkung entsprechend:
  // Rundenzeit 16,227 gegen 16,240 s, Beruehrungen 16,2 gegen 16,0 je Minute - beides
  // innerhalb der Streuung von drei Laeufen.
  //
  // WARUM DAS SO IST, und es ist kein Zufall dieser Abstimmung: die Verzoegerung eines
  // Fahrzeugs skaliert mit seiner Groesse nicht mit, die Bremswege aber mit dem QUADRAT
  // des Tempos. Ein Modellauto bei 4 km/h Modelltempo braucht deshalb Zentimeter, wo ein
  // wirkliches Auto bei 200 km/h hundert Meter braucht. Selbst am Anschlag des
  // Spitzentempo-Reglers bleibt es unter einem Sechstel einer Kachel.
  //
  // Was NICHT daran liegt: aBrk. Die Groesse ist richtig - beim Bremsen hilft die Schiene
  // nicht, anders als bei der Querbeschleunigung (siehe den Kommentar bei lineCache). Es
  // liegt an v²: bei diesen Tempi ist der Bremsweg einfach klein.

  // Die engste Kachel in den naechsten n Schritten, und wie weit sie weg ist. Daraus baut
  // ghostTick sein Tempoprofil: vor einer Haarnadel muss frueher und tiefer verzoegert
  // werden als vor einer 60-Grad-Kurve, und danach darf frueher wieder Gas kommen.
  function ghostAheadTightest(car, depth) {
    const tiles = currentTrackTiles;
    const out = { tight: 0, dist: 99 };
    if (!tiles || tiles.length < 2 || !car.ghost || car.ghost.tileIndex === null) return out;
    for (let k = 0; k <= depth; k++) {
      const t = tiles[(car.ghost.tileIndex + k) % tiles.length];
      const tg = tileTightness(t && t.type);
      if (tg > out.tight) { out.tight = tg; out.dist = k; }
    }
    return out;
  }

  // ---- v1.7.4: GROSSE 30-GRAD-KURVE ("RADIUS 2") HINTER EINER GERADEN ------------------------------------------
  // GEMELDET: "NPCs im echten Fahren langsamer vor R2-Kurve, wenn davor Start/Ziel ist (ich hatte ein Setup, wo mir nach
  // einer Kurve hinter Start/Ziel viele Autos rausgeflogen sind)". Gemessen mit ghostDriveProbe: auf WEIT_LEFT/RIGHT
  // zielten die NPCs aufs volle Geradentempo (0,55 wie auf der Geraden), denn tileTightness() ist dort 0 - kein Abzug,
  // und Windschatten, Angriff, Gummiband und Feldstaffel (Faktor ueber 1) blieben an. Nach der langen Start/Ziel-
  // Geraden kamen sie mit Hoechsttempo an. Jetzt gilt unter und bis zwei Kacheln vor einer WEIT-Kachel eine Obergrenze:
  // Grundtempo mal (1 - GHOST_R2_ABZUG * Kurvenabzug des Fahrers), und nichts schiebt darueber hinaus. MAX-NPCs haben
  // ihre eigene R2-Grenze (ghostMaxWert('r2')).
  const GHOST_R2_ABZUG = 0.6;
  function ghostWeitInSicht(car, depth) {
    const tiles = currentTrackTiles;
    const weitCode = car.tileCode === TILE_TYPE.WEIT_LEFT || car.tileCode === TILE_TYPE.WEIT_RIGHT;
    // Ohne Karte oder Ort: wenigstens die gerade gelesene Kachel.
    if (!tiles || tiles.length < 2 || !car.ghost || car.ghost.tileIndex === null || car.ghost.tileIndex === undefined) return weitCode;
    // Ab einer Kachel zurueck: tileIndex ist die zuletzt gezaehlte Kachel, das Auto kann noch auf der vorigen liegen.
    for (let k = -1; k <= depth; k++) {
      const t = tiles[((car.ghost.tileIndex + k) % tiles.length + tiles.length) % tiles.length];
      if (t && (t.type === TILE_TYPE.WEIT_LEFT || t.type === TILE_TYPE.WEIT_RIGHT)) return true;
    }
    return weitCode;
  }
  function ghostWeitDeckel(car, target) {
    if (!ghostWeitInSicht(car, 2) || ghostIstMax(car)) return target;
    const abzug = Math.min(0.5, ghostCfg.curveSlow * ghostCharakter(car).kurvenAbzug * GHOST_R2_ABZUG);
    return Math.min(target, (ghostCfg.speed || 0.55) * (1 - abzug));
  }
  // Eigener, laengerer Vorausblick NUR fuer die Ueberholsperre vor der Haarnadel -
  // ghostAheadTightest() haelt die TIGHTESTE Kachel im Bereich fest und ueberschreibt
  // dabei ihre Distanz, sobald eine engere Kachel WEITER HINTEN gefunden wird. Fuer die
  // Bremskurve (deren Frage ist "was kommt und wie eng") ist das richtig; fuer "liegt
  // UEBERHAUPT eine Haarnadel in den naechsten N Kacheln" waere es falsch - eine normale
  // Kurve auf Kachel 1 wuerde die naeher liegende, weniger enge Kachel verschlucken,
  // sobald bei Kachel 3 eine Haarnadel folgt, und die Bremskurve verloere ihre Kachel 1.
  // Deshalb ein eigener, einfacherer Scan: nur die blosse ANWESENHEIT zaehlt.
  function ghostHaarnadelInSicht(car, depth) {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 2 || !car.ghost || car.ghost.tileIndex === null) return false;
    for (let k = 0; k <= depth; k++) {
      const t = tiles[(car.ghost.tileIndex + k) % tiles.length];
      if (tileTightness(t && t.type) >= 2) return true;
    }
    return false;
  }

  // The three tile types the car is about to meet, in the form the original app sent them.
  // Gemessenes Alphabet: 0x01 Start, 0x02 Gerade, 0x03 Kurve links, 0x04 Kurve rechts,
  // 0x05 Haarnadel links, 0x06 Haarnadel rechts. Die Boxengasse geht als Gerade hinaus,
  // was sie auch ist.
  // ACHTUNG, hier lag ein stiller Fehler: solange HAIRPIN = 0x101 war, ging eine Haarnadel
  // im Vorausblick als (0x101 & 0xff) = 0x01 hinaus, also als START/ZIEL. Das Auto bekam
  // vor jeder Haarnadel die Ansage "Ziellinie". Mit den gemessenen Codes ist es ein
  // Durchreicher, und der Fehler kann nicht wiederkommen.
  function ghostLookahead(car) {
    const tiles = currentTrackTiles;
    const i0 = car.ghost ? car.ghost.tileIndex : null;
    if (!tiles || tiles.length < 3 || i0 === null || i0 === undefined) return null;
    // Every TILE_TYPE value already IS its own wire code (see the constant above), so
    // this is now a plain pass-through for the tile types that can appear here.
    //
    // NACHGETRAGEN: die vier 30-Grad-Kurven fehlten hier, aus demselben Grund wie bei
    // ghostTileInfo() weiter oben - ihr TILE_TYPE-Wert IST ihr Drahtcode, genau wie bei den
    // sechs ohnehin schon durchgereichten Typen, und sie gingen bisher als Gerade (0x02)
    // hinaus: das Auto bekam auf einer 30-Grad-Kurve die Ansage "als Naechstes: Gerade".
    //
    // DIE ENGSTELLE HAT KEINEN FESTEN DRAHTCODE - ihr Code ist modusabhaengig (0x0a nur im
    // Bahn-Modus, siehe codeZuTyp() in 60-track.js). Im Ausdruck-Modus gibt es sie als
    // Schienenteil ohnehin nicht wirklich, also faellt sie dort wie jeder unbekannte Typ auf
    // Gerade zurueck.
    // ---- START/ZIEL GEHT ALS START/ZIEL HINAUS (v1.2.32) ---------------------------
    //
    // Hier ging TILE_TYPE.START unveraendert hinaus, also 0x0a - und 0x0a ist auf der Schiene die
    // ENGSTELLE (codeZuTyp in 60-track.js). Im Bahn-Modus bekam das Auto damit auf Start/Ziel und
    // auf den zwei Teilen davor die Ansage "Engstelle", obwohl dort eine Gerade liegt; das gemessene
    // Alphabet der Original-App (oben) sendet 0x01. Gefunden bei der Pruefung "ist Start/Ziel ueberall
    // eine Gerade" (BESTELLT, v1.2.32). Was die Firmware mit einer angesagten Engstelle tut, ist nicht
    // gemessen; im Ausdruck-Modus bleibt 0x0a (das gedruckte Blatt meldet selbst 0x0a).
    const code = (t) => {
      if (t === TILE_TYPE.START) {
        return (typeof trackMode === 'string' && trackMode === 'on') ? START_CODE_RAIL : START_CODE_PRINT;
      }
      if (t === TILE_TYPE.STRAIGHT
          || t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.CURVE_RIGHT
          || t === TILE_TYPE.HAIRPIN_LEFT || t === TILE_TYPE.HAIRPIN
          || t === TILE_TYPE.WEIT_LEFT || t === TILE_TYPE.WEIT_RIGHT
          || t === TILE_TYPE.KLEIN_LEFT || t === TILE_TYPE.KLEIN_RIGHT) return t;
      if (t === TILE_TYPE.ENGE) {
        return (typeof trackMode === 'string' && trackMode === 'on') ? CODE_ENGE : 0x02;
      }
      return 0x02;
    };
    const at = (k) => code(tiles[(i0 + k) % tiles.length].type);
    return { 16: at(0), 17: at(1), 18: at(2) };
  }

  function startGhost(car) {
    stopGhost(car);
    // GEPARKT UEBERLEBTE DEN NEUSTART, und das war der gemeldete Fehler "ein Ghost hat nach
    // einem Rennen trotz Neustart nur noch geblinkt".
    //
    // Ein geparktes Auto ist offTrack, bekommt also Gas 0, und der Lichtzweig in ghostTick
    // laesst es im 260-ms-Takt blinken. startGhost() legte einen frischen Ghost an, liess
    // car.parked aber stehen - der Ghost war neu, das Parkschild alt, und niemand loeschte
    // es ausser dem Schuetteln.
    //
    // Hier ist die richtige Stelle: startGhost() heisst "dieses Auto faehrt jetzt los", und
    // das gilt fuer beide Wege dorthin (Rennstart und "Losfahren" aus der Garage). Wer
    // startet, hat das Auto zurueckgestellt.
    if (car.parked) {
      log(garageLabel(car) + ': stand (' + car.parked + '), Start hebt es auf.', 'info');
      car.parked = null;
    }
    if (car.ghost) { car.ghost.cutOut = false; car.ghost.offSince = 0; }
    const e = new CarreraPhysicsEngine();
    // Die Abstimmung des gesteuerten Autos UEBERNEHMEN, nicht nur dieselbe Klasse benutzen.
    // Der Kommentar hier behauptete vorher "same acceleration as the player's car", gemeint
    // war aber nur "dieselbe Klasse mit Standardwerten": wer 0 auf 100 oder den
    // Beschleunigungsfaktor verstellte, verstellte damit nur sein eigenes Auto, und die
    // Ghosts blieben auf den Werkseinstellungen. Zwei Autos derselben Klasse, die anders
    // beschleunigen, sind kein Rennen.
    //
    // Kopiert wird das ganze Konfigurationsobjekt, nicht eine Liste einzelner Felder: eine
    // Liste veraltet beim naechsten neuen Regler, und dann faellt genau derselbe Fehler
    // wieder an. Die Ausnahmen stehen darunter und sind einzeln begruendet.
    Object.assign(e.config, physEngine.config);
    // gears und der Drehmomentverlauf sind gemeinsame Tabellen, kein Zustand - sie duerfen
    // nicht kopiert, sondern muessen geteilt werden, sonst rechnet accelScale() zweimal
    // dieselbe Kalibrierung.
    e.config.gears = physEngine.config.gears;

    // Ausnahmen, die NICHT vom Fahrer kommen duerfen:
    e.config.autoShift = true;        // ein Ghost schaltet nicht von Hand
    // v1.8.136: die kluge Automatik (AUTO_KLUG, 40-physics.js) gilt nur fuer Fahrerautos; NPCs behalten ihre
    // abgestimmte Regel (NPC_RUECKSCHALT_RPM), sonst aendern sich ihre Rundenzeiten.
    e.config.autoKlug = false;
    // Der Boxenlimiter des Fahrers gilt nur fuer den Fahrer. Kopiert man ihn mit, kriecht
    // das ganze Feld, sobald der Fahrer in die Box faehrt.
    e.config.speedLimitFactor = 1;
    // Lenkung bleibt frei, wie besprochen: keine Abnahme mit dem Tempo, keine Expo-Kurve.
    e.config.speedSteerReduction = 0;
    e.config.steerExpo = 1;
    e.config.steerResponse = 1;
    // Und der alte Lenkweg: "Voller Einschlag bei" ist eine Einstellung fuer den Stick des
    // Fahrers, ein Ghost hat keinen (v0.8.40).
    e.config.steerVoll = null;
    // UND DIE LENKKALIBRIERUNG AUF 1, was in dieser Liste gefehlt hat.
    //
    // Sie ist dafuer da, dass der STICK des Fahrers auf engen Strecken die 45 Grad des Autos
    // erreicht. Ein Ghost hat keinen Stick: sein Lenkbefehl ist schon ein Anteil des vollen
    // Einschlags, und der Versatz der Ideallinie ist durch learnSteerCap() ausdruecklich auf
    // den halben Kippwert begrenzt. Mit der Kalibrierung des Fahrers wurde dieser Deckel
    // hinterher wieder mit 2,0 multipliziert - gemessen lagen bei Ideallinie 100 % dann 118
    // von 127 an, also praktisch Vollausschlag, statt der gedeckelten 70.
    //
    // Die Folge war eine stille Kopplung: die Stellung eines Reglers fuer das Fahrerauto
    // aenderte, wie stark die Ghosts ihre Linie fahren. Genau die Sorte Verbindung, die man
    // beim Abstimmen nicht findet.
    e.config.steerCalib = 1;
    e.config.fuelWeightEffect = 0;   // ghosts carry no fuel and take no damage for now
    e.config.tyreEffect = 0;
    // UND DIE OBERFLAECHE, die bis hierher in dieser Liste gefehlt hat. Object.assign hat
    // gripScale und aquaplaning des Spielers gerade mitkopiert, also die REIFENWAHL DES
    // SPIELERS - siehe ghostOberflaecheSetzen(). Hier auf trocken; der erste Takt setzt sie
    // dann aus dem eigenen Reifen des Ghosts.
    e.config.gripScale = 1;
    e.config.aquaplaning = 0;
    // v1.3.5: die Fahrgefuehle Gran Hybrismo/Assetto Carrera formen den SERVO des Fahrers (Tempo-Lenkung,
    // Selbstzentrierung, Lastgier, Stabilitaetshilfe). Ein NPC lenkt nach seiner Ideallinie, und die ist gegen
    // Physik/Pacejka abgestimmt - also rechnet er hoechstens Pacejka, nie granStep (pacejka bleibt, wie kopiert).
    granWerteSetzen(e.config, false);
    // Nach dem Kopieren neu kalibrieren: accelScale() haengt an topSpeedKmh, an der
    // Anfahrzeit und an den Gaengen, und die kommen jetzt vom Fahrer.
    if (typeof e.calibrateAccel === 'function') e.calibrateAccel();
    e.state.driveMode = 'forward';
    e.state.currentGear = 0;
    // freeRun: darf dieser Ghost fahren, ohne dass ein Rennen laeuft? "Losfahren" aus der
    // Garage setzt es. Ohne dieses Flag verlangte ghostTick raceState 'racing' und setzte
    // Lenkung, Gas UND die Geschwindigkeit auf null - der Knopf startete also nachweislich
    // einen Ghost, der sich nicht bewegen konnte, obwohl der Kommentar daneben "freies
    // Fahren mit Begleitung" behauptete.
    const gp = gridPosOf(car);
    // v1.0.37: den sicheren Ort des alten Zustands uebernehmen (siehe aufstellenStarten). Nur,
    // wenn er an Start/Ziel abgeglichen war, das Auto gerade liest und der gemeldete Code zur
    // Kachel passt - wer von Hand umgestellt wurde, liest einen anderen Code.
    const altG = car.ghost;
    const tilesJ = currentTrackTiles || [];
    const altOrt = (altG && !altG.nurOrt && altG.ortSicher && altG.tileIndex !== null && altG.tileIndex !== undefined
      && car.lastCodeAt && rennZeitJetzt() - car.lastCodeAt < AUFSTELL_ORT_FRISCH_MS
      && tilesJ[altG.tileIndex] && ortPasst(tilesJ[altG.tileIndex].type, car.tileCode)) ? altG.tileIndex : null;
    car.ghost = { engine: e, tileIndex: null, lastCount: car.tileCount,
                  lastTick: 0, bias: 0, laps: 0, cutOut: false, freeRun: false,
                  // v1.2.50: die Makro-Uhr. Sie laeuft mit der PHYSIK-dt (ghostTick) statt mit
                  // der Wanduhr, damit Einpark-/Haltefolgen mit dem Auto im Gleichschritt
                  // bleiben, auch wenn der Herzschlag unter Last stoelpert (makroUhr()).
                  macroMs: 0,
                  // Nur Sim-/virtuelle Autos fahren nach der Makro-Uhr, echte nach der Wanduhr.
                  makroPhysik: !!(car.sim || (car.device && car.device.id === 'virtuell')),
                  // Recovery-Versuch nach einem Abgang - siehe ghostRecoveryTick().
                  // recoverUntil > 0 heisst "wird gerade versucht", recoverStuckSince > 0
                  // heisst "seit hier steht das Tempo, moeglicherweise ein Aufprall".
                  recoverUntil: 0, recoverStuckSince: 0,
                  // Faehrt dieser Ghost? NICHT car.timer pruefen: der wird erst in einem
                  // setTimeout gesetzt, damit vier Autos nicht in derselben Millisekunde
                  // senden - im Moment des Klicks ist er noch null.
                  // Rundenuhr und Abgangsstand fuer die Lernbilanz.
                  lapStart: 0, offAtLapStart: 0,
                  // Ueberholsequenz und Spurmischung. ansageSeit ist der Beginn der
                  // Lichthupe, mit der ein Ueberholmanoever angekuendigt wird.
                  passPhase: null, passZiel: null, passSince: 0, passBlockUntil: 0,
                  ansageSeit: 0, hupt: false, pitBlink: false,
                  // Zeitluecke: je Kachelindex der Zeitpunkt des Uebertritts, und die
                  // daraus gerechnete Luecke zum Vorausfahrenden in Sekunden.
                  kachelZeit: [], zeitLuecke: null,
                  kurveMix: 0, naehern: 0,
                  // Ausweichen: wird vom Angreifer und vom pittenden Auto von AUSSEN
                  // geschrieben. Hier angelegt, weil beide Felder bisher nirgends angelegt
                  // waren - sie entstanden erst beim ersten Ueberholversuch und verfielen nur
                  // ueber die Uhr. Ein Feld, das es manchmal gibt, ist schwerer zu lesen als
                  // eines, das immer da ist.
                  yieldSide: 0, yieldUntil: 0,
                  // Boxenstopp: { phase, at, laenge, grund } waehrend eines Stopps, sonst null.
                  pit: null, pitFaellig: 0,
                  // Die aufgezogenen Reifen. Ein Ghost kommt auf dem Reifen heraus, der zum
                  // Wetter passt - genau wie das Rennen des Spielers das Wetter vor der Ampel
                  // setzt und dann resetTyres() ruft. Wer mitten im Regen aus der Garage
                  // losfaehrt, faengt also nicht mit einem Nachteil an, den er nicht gewaehlt
                  // hat.
                  reifen: reifenPassend(),
                  // Der Startplatz, EINMAL nachgesehen und nicht je Takt: indexOf ueber die
                  // Aufstellung laeuft sonst 22 Mal je Sekunde je Auto. -1 heisst "steht
                  // nicht in der Liste", und dann gibt es keinen Versatz - eine Paritaet aus
                  // -1 waere geraten und keine Aufstellung.
                  gridPos: gp,
                  // Die Seite aus der Startaufstellung, v0.9.56: dieselbe Konvention wie
                  // formationOffset (gerader Platz links, ungerader rechts). Sie haelt die
                  // Zwei-Spur-Aufteilung stabil - ghostLane() und ghostAssignBias() lesen
                  // sie, und ghostPaarKurve() gibt damit die Kurveninnenseite dem Auto, das
                  // schon auf der richtigen Seite liegt. 0 heisst "nicht in der Aufstellung".
                  seite: gp >= 0 ? (gp % 2 ? -1 : 1) : 0,
                  // Die Kachelabstaende der letzten Wechsel, fuer die Plausibilitaet des
                  // Zaehlers. Leer heisst "noch nichts gesehen", und dann zaehlt er nicht.
                  tileRing: [],
                  // Was der Fahrer dieses Autos im Rennen aendert, ohne Fahrer ueberall 1 -
                  // Begruendung und die fuenf Werte stehen bei charakterZiehen().
                  charakter: charakterZiehen(car),
                  // Die Reaktionszeit dieses Fahrers am Start, in Millisekunden. Auch sie
                  // wird immer gezogen und nur bei eingeschaltetem Schalter gelesen.
                  startReaktion: startReaktionZiehen(car),
                  // Lage dieses Fahrers in der Tempo-Streuung, -1..1, EINMAL je Rennen gezogen
                  // und nur gelesen, wenn der Regler nicht auf 0 steht.
                  tempoZ: Math.random() * 2 - 1,
                  // Der aufintegrierte Weg auf der aktuellen Kachel, in Zeichnungseinheiten.
                  // Er traegt die Kachelphase, sobald dieser Kacheltyp zweimal gemessen ist -
                  // siehe ghostTilePhaseWeg().
                  kachelWeg: 0,
                  // Startgnade: siehe GHOST_START_GNADE_MS. Ohne sie kommt ein geparktes
                  // Auto nie wieder hoch, weil es zum Lesen fahren muesste und zum Fahren
                  // gelesen haben muesste.
                  gnadeBis: rennZeitJetzt() + GHOST_START_GNADE_MS,
                  // Startlenkung gerade: siehe GHOST_START_LENK_MS. startLenkBis ist der
                  // Zeitpunkt, bis zu dem die Lenkung nach dem Anfahren gerade gehalten
                  // wird; armedVorher merkt sich die Flanke, damit die Frist GENAU beim
                  // Anfahren beginnt (nicht beim startGhost-Aufruf, der beim Rennstart lange
                  // vor der Ampel liegt). startLenkEinmalig sorgt dafuer, dass die Frist nur
                  // beim ECHTEN Anfahren gilt - nach einem Zwischenstopp (parken/wieder
                  // anfahren) wuerde sie sonst die Boxen-Ausfahrt mit steer=0 ueberschreiben.
                  startLenkBis: 0, armedVorher: false, startLenkEinmalig: true,
                  // v0.9.61 (D8): eigene Motorstimme. Gleiches Muster wie z.stimme, nur
                  // leiser (laut 0.6 = 40 % leiser) und je Garagenplatz auf der Buehne
                  // verteilt. Entsteht erst, wenn der Schalter in Optionen->Ton an ist.
                  stimme: { master: null, pan: null, nodes: null, over: null, car: null, laut: 0.6 },
                  running: true };
    if (altOrt !== null) {
      car.ghost.tileIndex = altOrt; car.ghost.ortAngewandt = true; car.ghost.ortSicher = true;
    }
    // Die erste Faelligkeit ziehen. Ohne sie steht pitFaellig auf 0 und der Ghost pittet in
    // der ersten Runde - ein Boxenstopp, bevor jemand eine Runde gefahren ist.
    pitFaelligZiehen(car.ghost);
    npcVerbrauchInit(car.ghost, undefined, car);   // v1.8.105 / v2.0.43: Tank, Reifen, Strategie & Mischung
    npcVerbrauchUebernehmen(altG, car.ghost);   // v1.8.105: Neustart mitten im Rennen tankt nicht auf
    // v2.1.49: Den zum NPC-Auto gehoerenden Motorklang sofort vorladen, damit er ab dem ersten Takt stimmt.
    if (typeof ghostSound !== 'undefined' && ghostSound && typeof ghostMotorWunsch === 'function' && typeof motorKlangVorbereiten === 'function') {
      const gm = ghostMotorWunsch(car);
      if (gm) motorKlangVorbereiten(gm, true);
    }
    // Den ersten Versuch ziehen, wenn gelernt werden soll. Ohne ihn steht tryPace auf null,
    // und learnSettle() kehrt in genau diesem Fall frueh zurueck, OHNE einen zu ziehen - das
    // Lernen kaeme also auch mit der neuen Rundenbilanz nie in Gang. Der Schalter selbst ruft
    // learnPropose nur fuer Autos, die beim Umlegen schon verbunden sind; wer ihn vorher
    // einschaltet, bekam gar keinen Lernzustand.
    if (ghostCfg.learnPace) learnPropose(car);

    ghostPhasenSetzen();
  }

  // ---- Der Sendetakt der Ghosts ------------------------------------------------------
  //
  // ZWEI FEHLER STANDEN HIER, und beide waren nur mit einer Messung zu sehen.
  //
  // 1. DER VERSATZ GING VOM KLICK AUS. Der Kommentar sagte "Stagger against the player's
  //    heartbeat"; gemessen hat der setTimeout aber vom Aufruf, und die Phase des
  //    Herzschlags steht seit dem Laden der Seite fest - die zwei hatten nichts
  //    miteinander zu tun. Ueber 4 s mit zwei Ghosts, Abstand jedes Ghost-Pakets zum
  //    naechstgelegenen Spielerpaket:
  //
  //        Ghost 0    Mittel  0,7 ms     58 von 88 Paketen unter 5 ms
  //        Ghost 1    Mittel 15,1 ms
  //
  //    Ein Ghost lag also DAUERHAFT auf dem Sendezeitpunkt des Spielers, und welcher es
  //    traf, hing am Zufall des Klickzeitpunkts (im zweiten Lauf war es der andere). Soll
  //    sind 45/3 = 15 ms. Zwei Zeitgeber gleicher Periode driften kaum gegeneinander,
  //    deshalb blieb eine einmal getroffene Ueberdeckung minutenlang stehen.
  //
  //    WAS ICH DAZU NICHT MESSEN KANN: ob gleichzeitiges Senden auf dem Funk wirklich etwas
  //    kostet. Jede der drei Verbindungen hat ihr eigenes Verbindungsintervall, und der
  //    Adapter teilt sich ohnehin auf. Behoben, weil der Kommentar eine Zusicherung gab,
  //    die der Code nicht einhielt - nicht, weil eine Messung einen Gewinn zeigt.
  //
  // 2. DER WARTENDE ZEITGEBER HATTE KEINEN GRIFF. stopGhost() loeschte car.timer, der in
  //    den ersten Millisekunden aber noch null ist, weil der Zeitgeber erst IM setTimeout
  //    angelegt wird - der Kommentar in startGhost sagte das sogar. Wer in diesem Fenster
  //    anhielt oder neu startete, bekam danach einen 45-ms-Zeitgeber auf einem Auto, das
  //    niemand mehr faehrt, und der tickte bis zum Neuladen weiter.
  //
  //    GEMESSEN, indem setInterval/clearInterval mitgezaehlt wurden: ein Durchlauf der
  //    Selbsttests hinterliess 35 solcher Phantom-Zeitgeber. Sie kosten wenig Rechenzeit -
  //    ein ghostTick sind 0,05 ms -, aber jeder von ihnen schreibt weiter an sein Auto,
  //    und ein Ghost, den man angehalten hat, soll nicht weiterfahren.
  function ghostTaktLoeschen(car) {
    car.imTakt = false;
    car.taktPlatz = 0;
    car.taktTeile = 0;
    if (car.startTimer) { clearTimeout(car.startTimer); car.startTimer = null; }
    if (car.timer) { clearInterval(car.timer); car.timer = null; }
  }

  // Wie lange muss dieses Auto warten, damit sein erster Takt auf seinem Platz landet?
  //
  // ALS REINE RECHNUNG herausgezogen, damit sie ohne Zeitgeber pruefbar ist: ein
  // verborgenes Fenster drosselt setInterval auf 1 Hz, und ein Test, der auf echte Takte
  // wartet, misst dort die Drosselung statt dieser Formel.
  //
  // seitHerz = wie lange der letzte Herzschlag her ist. Das Ergebnis ist so gewaehlt, dass
  // (seitHerz + Wartezeit) modulo Takt genau auf dem Platz liegt - unabhaengig davon, wo
  // die Phase gerade steht. GENAU DAS konnte die alte Zeile nicht: sie mass vom Klick.
  function ghostTaktVersatz(platz, teile, seitHerz) {
    const ziel = CONTROL_SEND_INTERVAL_MS * platz / teile;
    let warten = (ziel - seitHerz) % CONTROL_SEND_INTERVAL_MS;
    if (warten < 0) warten += CONTROL_SEND_INTERVAL_MS;
    return warten;
  }

  // Einen Ghost auf seinen Platz im Takt setzen. platz von 1 an, teile = Zahl der Autos.
  function ghostTaktSetzen(car, platz, teile) {
    ghostTaktLoeschen(car);
    // v0.9.57: der Takt kommt jetzt aus dem Herzschlag (ghostHerzschlag in 90-ghosts.js,
    // gerufen aus controlHeartbeat in 20-protocol.js) statt aus einem eigenen setInterval.
    // car.imTakt meldet den Ghost dort an; der Herzschlag selbst sorgt fuer die Reihenfolge
    // (Spieler zuerst, dann die Ghosts) und writeToCar() fuer das "verwerfen, wenn noch
    // einer laeuft". Platz und Teile bleiben als Beleg der Staffelung erhalten.
    car.imTakt = true;
    car.taktPlatz = platz;
    car.taktTeile = teile;
  }

  // v0.9.57: die Ghost-Takte laufen im selben 45-ms-Herzschlag wie der Spieler, damit der
  // Jitter eigener setInterval nicht mehr in den Spielertakt hineinfunkt. Gerufen aus
  // controlHeartbeat() in 20-protocol.js NACH spielerZweiSenden(). Das Schreiben selbst
  // bleibt beim "verwerfen, wenn noch einer laeuft" in writeToCar().
  function ghostHerzschlag() {
    if (rennPauseAktiv()) return;
    for (const car of garage) {
      if (car.imTakt && car.ghost && car.ghost.running) ghostTick(car);
    }
  }

  // Alle fahrenden Ghosts neu verteilen. Gerufen aus startGhost, also immer dann, wenn sich
  // die Zahl der Autos aendert. NICHT aus stopGhost: startGhost ruft stopGhost als erstes,
  // und dann verteilte jeder Start zweimal. Ein Ghost, der aussteigt, hinterlaesst eine
  // Luecke im Takt, und eine Luecke kostet nichts.
  // v1.0.21 GEMELDET: "Das Safety Car an der Strecke bleibt stehen." startGhost() legte den
  // Ghost-Zustand an, aber den Takt bekamen hier nur Autos mit der Rolle 'ghost' - das Safety
  // Car lief also auf dem Papier (safetyCarFaehrt() war wahr) und bekam nie ein Paket.
  function ghostPhasenSetzen() {
    const fahren = garage.filter(c => (c.role === 'ghost' || c.role === 'online' || c.role === 'safetycar' || c.role === 'challenger' || c.role === 'reinig') && c.ghost && c.ghost.running);
    fahren.forEach((c, i) => ghostTaktSetzen(c, i + 1, fahren.length + 1));
  }

  // ---- Windschatten (Block 4.2) ------------------------------------------------------
  //
  // Wieviel Nachlauf hat das FAHRERAUTO gerade? 0 = freie Luft, 1 = direkt hinter einem
  // Auto. Die Physik in 40-physics.js kennt nur st.dirtyAir und soll nicht wissen muessen,
  // dass es Ghosts gibt; hier steht die Messung, dort die Wirkung.
  //
  // Reichweite eine Kachellaenge (43 cm auf dem Teppich, im Massstab rund 32 m). Der Verlauf
  // ist quadratisch abfallend und nicht linear: Abtrieb im Nachlauf erholt sich mit dem
  // Abstand schnell, und linear haette eine halbe Kachel noch die halbe Wirkung - zu weit
  // weg, um es zu spueren.
  const DIRTY_AIR_REICHWEITE = 1.0;   // in Kachellaengen

  function dirtyAirLevel() {
    const tiles = currentTrackTiles;
    // Unter drei Kacheln gibt es keine Kurvenkennung und keinen sinnvollen Abstand. Genau
    // deshalb ist der Schalter in den Optionen gesperrt und nicht bloss wirkungslos.
    if (!tiles || tiles.length < 3) return 0;
    if (dashMinimapIndex === null) return 0;

    // NUR IN DER KURVE. Auf der Geraden ist Windschatten ein VORTEIL, und den zu simulieren
    // hiesse das Modell in der Gegenrichtung zu erfinden: das Auto beschleunigt in echt
    // nicht besser, weil eines vorausfaehrt. In der Kurve ist der Abtriebsverlust ein
    // Nachteil, und den bildet der Reibkreis ehrlich ab. Ein halbes Modell, das seine
    // Haelfte kennt, ist besser als ein ganzes, das raet.
    if (!tileIsCurve(tiles[dashMinimapIndex].type)) return 0;

    const n = tiles.length;
    const meine = dashMinimapIndex + dashTilePhase();
    let naechster = Infinity;
    for (const c of garage) {
      if (c.role !== 'ghost' || !c.ghost) continue;
      const seine = ghostOrt(c);
      if (seine === null) continue;
      // Nur nach VORN, und modulo Rundenlaenge: wer vorn faehrt, hat freie Luft.
      let d = seine - meine;
      while (d < 0) d += n;
      while (d >= n) d -= n;
      if (d > 0 && d < naechster) naechster = d;
    }
    if (!isFinite(naechster) || naechster > DIRTY_AIR_REICHWEITE) return 0;
    const nah = 1 - naechster / DIRTY_AIR_REICHWEITE;
    return nah * nah;
  }

  // ---- Lenkmessung: wirkt ein gesendeter Lenkbefehl im Bahn-Modus? -------------------
  //
  // Zwei Phasen mit demselben Aufbau, nur der seitliche Versatz unterscheidet sie. Gezaehlt
  // werden Abgaenge und Rundenzeiten je Ghost; die Auswertung ist danach ein Vergleich von
  // zwei Zahlenpaaren und kein Eindruck.
  //
  // Die Zaehlung haengt an ghostTick und nicht an einem eigenen Zeitgeber: dort laufen die
  // Kachelwechsel und der Byte-12-Zustand ohnehin durch, und ein zweiter Takt waere ein
  // zweiter Ort, an dem dasselbe gezaehlt wird.
  const lmState = {
    aktiv: false,
    phase: null,          // 'A' (Versatz 0) oder 'B' (Versatz 1)
    rundenZiel: 5,
    daten: {},            // phase -> kennung -> { runden: [ms], abgaenge, letzteRunde }
    warOff: {},           // kennung -> war im letzten Takt abseits
  };

  function lmLeer(kennung, phase) {
    if (!lmState.daten[phase]) lmState.daten[phase] = {};
    if (!lmState.daten[phase][kennung]) {
      lmState.daten[phase][kennung] = { runden: [], abgaenge: 0, letzteRunde: null };
    }
    return lmState.daten[phase][kennung];
  }

  function lmVersatzSetzen(wert) {
    const el = $('ghost-lateral');
    if (!el) return;
    el.value = String(wert);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function lmSay(text) {
    const el = $('lm-status');
    if (el) el.textContent = text;
  }

  function lmGhosts() {
    return garage.filter(c => c.role === 'ghost' && c.ghost);
  }

  // Die drei Bedingungen werden GEPRUEFT und nicht erwaehnt: unter einer von ihnen misst der
  // Versuch garantiert "keine Wirkung", und zwar aus Gruenden, die mit der Frage nichts zu
  // tun haben.
  function lmPruefen() {
    const fehlt = [];
    if (!currentTrackTiles || currentTrackTiles.length < 3) {
      fehlt.push('mindestens drei Streckenteile (jetzt '
                 + (currentTrackTiles ? currentTrackTiles.length : 0) + ')');
    }
    if (lmGhosts().length < 2) {
      fehlt.push('mindestens zwei NPCs (jetzt ' + lmGhosts().length + ')');
    }
    if (trackMode !== 'on') fehlt.push('Bahn-Modus (jetzt Ausdruck)');
    return fehlt;
  }

  function lmStart() {
    const fehlt = lmPruefen();
    if (fehlt.length) {
      lmSay('Nicht startbar, es fehlt: ' + fehlt.join('; ') + '.');
      log('Lenkmessung nicht startbar: ' + fehlt.join('; '), 'warn');
      return;
    }
    lmState.aktiv = true;
    lmState.phase = 'A';
    lmState.rundenZiel = parseInt(($('lm-laps') || { value: '5' }).value, 10);
    lmState.daten = {};
    lmState.warOff = {};
    lmVersatzSetzen(0);
    lmRender();
    lmSay('Phase A laeuft: Versatz 0 %. Fahre ' + lmState.rundenZiel
          + ' Runden, dann schaltet es selbst um.');
    log('Lenkmessung gestartet, Phase A (Versatz 0 %).', 'info');
  }

  function lmStop(grund) {
    if (!lmState.aktiv) return;
    lmState.aktiv = false;
    lmState.phase = null;
    lmSay(grund || 'abgebrochen');
    lmRender();
  }

  // Aus ghostTick gerufen, je Takt und Ghost.
  function lmTick(car, rundeVoll) {
    if (!lmState.aktiv) return;
    const kennung = garageLabel(car);
    const d = lmLeer(kennung, lmState.phase);
    // Abgang: Flanke auf 0x00. Die Flanke und nicht der Zustand - sonst zaehlt ein langer
    // Abflug hundert Abgaenge.
    const offJetzt = car.tileCode === TILE_OFFTRACK;
    if (offJetzt && !lmState.warOff[kennung]) d.abgaenge++;
    lmState.warOff[kennung] = offJetzt;

    if (rundeVoll) {
      const now = rennZeitJetzt();
      if (d.letzteRunde !== null) d.runden.push(now - d.letzteRunde);
      d.letzteRunde = now;
      lmRender();
      // Phase wechseln, wenn ALLE Ghosts das Ziel haben. Der schnellste allein waere ein
      // ungleicher Vergleich: der langsame haette in Phase B mehr Runden.
      const alle = lmGhosts().every(c => {
        const x = lmState.daten[lmState.phase][garageLabel(c)];
        return x && x.runden.length >= lmState.rundenZiel;
      });
      if (alle) {
        if (lmState.phase === 'A') {
          lmState.phase = 'B';
          lmState.warOff = {};
          lmVersatzSetzen(1);
          lmSay('Phase B laeuft: Versatz 100 %. Noch ' + lmState.rundenZiel + ' Runden.');
          log('Lenkmessung: Phase B (Versatz 100 %).', 'info');
        } else {
          lmStop('fertig. Vergleiche die zwei Phasen: aendern sich Abgaenge und '
                 + 'Rundenzeiten nicht, wertet die Firmware die Lenkung nicht aus.');
          log('Lenkmessung fertig.', 'ok');
        }
      }
    }
  }

  function lmRender() {
    const host = $('lm-rows');
    if (!host) return;
    const zeilen = [];
    for (const phase of ['A', 'B']) {
      const p = lmState.daten[phase];
      if (!p) continue;
      for (const kennung of Object.keys(p)) {
        const d = p[kennung];
        const n = d.runden.length;
        const mittel = n ? d.runden.reduce((a, b) => a + b, 0) / n : null;
        const beste = n ? Math.min.apply(null, d.runden) : null;
        zeilen.push('<tr><td>' + (phase === 'A' ? 'A, Versatz 0 %' : 'B, Versatz 100 %')
          + '</td><td>' + kennung + '</td><td>' + n + '</td><td>'
          + (mittel === null ? '&ndash;' : (mittel / 1000).toFixed(2) + ' s') + '</td><td>'
          + (beste === null ? '&ndash;' : (beste / 1000).toFixed(2) + ' s') + '</td><td>'
          + d.abgaenge + '</td></tr>');
      }
    }
    host.innerHTML = zeilen.length ? zeilen.join('')
      : '<tr><td colspan="6" class="muted">noch nichts gemessen</td></tr>';
  }

  function lmCsv() {
    // Dieselben Konventionen wie der Renn-Export: Semikolon, Komma-Dezimal, BOM. Ein
    // deutsches Excel liest sonst eine Spalte mit Punkten als Text.
    const komma = (x) => String(x).replace('.', ',');
    const z = ['Phase;Versatz;Auto;Runde;Zeit_s;Abgaenge_gesamt'];
    for (const phase of ['A', 'B']) {
      const p = lmState.daten[phase];
      if (!p) continue;
      for (const kennung of Object.keys(p)) {
        const d = p[kennung];
        d.runden.forEach((ms, i) => {
          z.push(phase + ';' + (phase === 'A' ? '0' : '100') + ';' + kennung + ';'
                 + (i + 1) + ';' + komma((ms / 1000).toFixed(3)) + ';' + d.abgaenge);
        });
      }
    }
    if (z.length === 1) { lmSay('nichts zu exportieren'); return; }
    const blob = new Blob(['\ufeff' + z.join(String.fromCharCode(13, 10))],
                          { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lenkmessung.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if ($('lm-start')) $('lm-start').addEventListener('click', lmStart);
  if ($('lm-stop')) $('lm-stop').addEventListener('click', () => lmStop('abgebrochen'));
  if ($('lm-csv')) $('lm-csv').addEventListener('click', lmCsv);

  function ghostTick(car) {
    if (rennPauseAktiv()) return;
    if (typeof evoOwnsCar === 'function' && evoOwnsCar(car)) return;
    const g = car.ghost;
    if (!g) return;
    const now = rennZeitJetzt();
    const dt = g.lastTick ? Math.min(0.25, (now - g.lastTick) / 1000)
                          : CONTROL_SEND_INTERVAL_MS / 1000;
    g.lastTick = now;
    // v1.2.50: die Makro-Uhr im Gleichschritt mit der Physik. `dt` ist gegen den Herzschlag
    // gedeckelt (0,25 s); die Wanduhr `now` ist es nicht. Nur die Makro-Uhr vorruecken lassen,
    // sonst laeuft die Folge der Wanduhr hinterher, waehrend das Auto erst die dt gefahren ist.
    g.macroMs = (g.macroMs || 0) + dt * 1000;
    // Zieleinlauf hat Vorrang vor allem anderen: keine Linie, keine Wuerze, kein
    // Leitplanken-Modus. Steht die Sequenz, gilt nur noch sie.
    if (g.finish) { ghostFinishTick(car); return; }
    if (car.role === 'safetycar') { safetyCarNeustart(car, now); safetyCarHeimTick(car); }
    if (car.role === 'reinig') reinigTick(car);
    // ---- DEN WEG AUF DIESER KACHEL MITFUEHREN, und zwar HIER OBEN --------------------
    //
    // Vor dem Kachelwechselblock, und das ist die richtige Reihenfolge: das Tempo im
    // Motorzustand ist das der VERGANGENEN dt, der Weg dieses Takts gehoert also noch zur
    // alten Kachel. Integriert man nach dem Wechsel, waere er der neuen zugeschlagen.
    //
    // In Zeichnungseinheiten (KMH_TO_UNITS aus 60-track.js), damit der Wert mit
    // tileLength() vergleichbar ist - die Plausibilitaetsgrenzen in ghostNoteTileWeg()
    // brauchen genau diesen Vergleich.
    if (g.engine && g.engine.state) {
      g.kachelWeg = (g.kachelWeg || 0)
        + Math.abs(g.engine.state.speedKmh || 0) * KMH_TO_UNITS * dt;
    }
    const e = g.engine, cfg = e.config;
    ghostMaxMotor(car, e);
    // Die Oberflaeche aus Wetter und aufgezogenem Reifen, JEDEN TAKT. Nicht nur beim
    // Wetterwechsel: wxRainLevel() ist eine Rampe ueber zehn Sekunden (WX_RAMP_S), ein
    // einmaliges Setzen wuerde also einen von hundert Zwischenwerten festhalten. Kostet
    // zwei Multiplikationen.
    ghostOberflaecheSetzen(car);

    // Follow the tile counter so we know where on the layout we are.
    //
    // NICHT WAEHREND EINES RECOVERY-VERSUCHS (g.recoverUntil): GEMESSEN bei
    // GHOST_ZAEHLER_FRISCH_MS/zaehlerLaeuft weiter unten - der Kachelzaehler laeuft auch
    // NEBEN der Bahn weiter, nur ungewoehnlich schnell ("er rast"). Ohne diese Ausnahme
    // wuerde g.tileIndex waehrend des Versuchs dem rasenden Zaehler folgen und "die
    // bekannte Stelle" waere nach wenigen hundert Millisekunden nicht mehr die Stelle, an
    // der die Strecke verlassen wurde, sondern irgendeine spaetere - die Ideallinie
    // laenke dann auf eine falsche, sich staendig aendernde Zielkachel.
    if (!g.recoverUntil && car.tileCount !== null && car.tileCount !== g.lastCount) {
      // Die Dauer der gerade verlassenen Kachel, fuer die Phasenschaetzung der Linie.
      if (g.tileStart) {
        // DER TYP DER GERADE VERLASSENEN Kachel, also der von g.tileIndex - er wird erst
        // weiter unten hochgezaehlt. Den neuen zu nehmen waere die Dauer der alten Kachel
        // unter dem Namen der neuen.
        const verlassen = (currentTrackTiles && currentTrackTiles[g.tileIndex])
          ? currentTrackTiles[g.tileIndex].type : null;
        ghostNoteTileTime(car, now - g.tileStart, verlassen);
        // UND DERSELBE MESSWERT IN WEG. Dieselbe Gelegenheit, derselbe Typ, dieselbe
        // Schwelle von zwei Messungen - nur dass diese Groesse nicht am Gas haengt.
        // Begruendung bei ghostNoteTileWeg().
        ghostNoteTileWeg(car, g.kachelWeg || 0, verlassen);
        // Die letzten Abstaende getrennt mitfuehren: ghostNoteTileTime mittelt fuer den
        // Vorausblick, hier wird die RATE gebraucht, und ein Mittel verschleift genau den
        // Ausschlag, an dem ein Abflug zu erkennen ist.
        g.tileRing = g.tileRing || [];
        g.tileRing.push(now - g.tileStart);
        if (g.tileRing.length > GHOST_ZAEHLER_FENSTER) g.tileRing.shift();
      }
      g.tileStart = now;
      // Der Wegzaehler faengt mit der neuen Kachel neu an. NICHT auf den Restweg gesetzt:
      // der Zaehlersprung IST die Kachelgrenze, und ein Rest waere die Behauptung, man
      // wuesste, wieviel davon noch zur alten gehoerte.
      g.kachelWeg = 0;
      g.lastCount = car.tileCount;
      if (!boxBleibt(g, car.tileCode)) {
        g.tilesTotal = (g.tilesTotal || 0) + 1;
        g.tileIndex = g.tileIndex === null ? 0 : g.tileIndex + 1;
      }
      // Safety Car von neben der Strecke: die Kacheln seit dem Losfahren mitzaehlen (-1 = noch keine).
      if (g.scBoxK !== undefined && g.scBoxK !== null) g.scBoxK++;
      if (g.scHeim) g.scHeimKacheln = (g.scHeimKacheln || 0) + 1;     // Heimweg: Kacheln seit Gruen
      // v1.1.38: die Startrunde des Safety Cars zaehlt Kacheln (siehe safetyCarLinie). Rueckfall, falls
      // keine Ueberfahrt gemeldet wird: nach einer Runde und zwei Kacheln geht es auch so heim.
      if (car.role === 'safetycar' && g.scErsteRunde && !raceFormationLap) {
        g.scStartKacheln = (g.scStartKacheln || 0) + 1;
        const nk = currentTrackTiles ? currentTrackTiles.length : 0;
        if (nk && g.scStartKacheln >= nk + 2) {
          g.scErsteRunde = false; g.scHeim = true;
          log(garageLabel(car) + ': Safety Car hat seine Startrunde gefahren, parkt jetzt.', 'info');
        } else if (nk && scStartrundeFrueherHeim(car, nk)) {
          // v1.5.3 GEMELDET: "Safety Car einparken nach der Fahrt ist perfekt, aber nach der Einfuehrungsrunde
          // zu weit hinter der Startgeraden und nicht nah genug am Rand." Nach Gelb steht scHeim viele Teile
          // vorher (Tempo gedeckelt, mittig, Ausloesen am geplanten Punkt). Nach der Startrunde kam scHeim erst
          // AN der Linie: der geplante Ausloesepunkt (bis zu zwei Teile vor dem Parkteil) war vorbei, das Tempo
          // Renntempo, die Seitenlage nicht mittig. Jetzt derselbe Weg wie nach Gelb, sobald das Safety Car
          // nach mindestens einer halben Runde SC_START_HEIM_VORLAUF Teile vor dem Parkteil ist.
          g.scErsteRunde = false; g.scHeim = true;
          log(garageLabel(car) + ': Safety Car beendet seine Startrunde, faehrt heim (noch '
              + SC_START_HEIM_VORLAUF + ' Teile bis zum Parkteil).', 'info');
        }
      }
      let lmRundeVoll = false;
      if (currentTrackTiles.length) {
        g.tileIndex %= currentTrackTiles.length;
        if (g.tileIndex === 0) {
          g.laps++; lmRundeVoll = true;
          npcVerbrauchRunde(car, now);   // v1.8.105: Tank und Reifen je Runde (90a-npc-verbrauch.js)
          // DIE RUNDENBILANZ DES LERNENS, und sie hatte bis hier keinen Aufrufer im
          // Fahrbetrieb. learnSettle() stand fertig da und wurde nur vom Prueflauf gerufen -
          // also zog das Lernen nie Bilanz, behielt seinen ersten Zufallsversuch fuer immer
          // und konvergierte nie. Gemeldet als "Ghost lernt von Runde zu Runde: merke ich
          // nichts von", und das war nicht Feinheit, sondern ein fehlender Aufruf.
          //
          // Abgaenge werden je RUNDE gebraucht, nicht insgesamt: die Annahmeregel heisst
          // "schneller UND kein Abgang", und ein Abflug aus Runde drei darf Runde neun nicht
          // mehr belasten.
          if (g.lapStart) {
            const abgGesamt = (car.race && car.race.offLap) || 0;
            learnSettle(car, now - g.lapStart, abgGesamt - (g.offAtLapStart || 0));
            g.offAtLapStart = abgGesamt;
          }
          g.lapStart = now;
        }
      }
      // DIE ORTUNG ABGLEICHEN, an derselben Stelle wie alles andere je Kachel. Byte 11
      // und Byte 12 kommen aus DEMSELBEN Paket, sind hier also synchron - und eine Kachel
      // dauert mindestens 250 ms, waehrend dieser Takt alle 45 ms laeuft: zwei Wechsel
      // zwischen zwei Takten kann es nicht geben.
      ortAbgleich(car);
      // v2.0.55: Live-Erkennung physischer 0x0E/0x0F-Boxengasse auch ueber NPCs (damit NPCs selbst dann
      // in die Boxengasse statt auf die Startgerade fahren, wenn das Layout G2 statt B hat).
      if (typeof trackBoxLiveMelden === 'function' && typeof isCarreraBoxCode === 'function' && isCarreraBoxCode(car.tileCode)) {
        trackBoxLiveMelden(g.tileIndex);
      }
      // Und die Richtungsprobe: sie braucht nur den gemeldeten Code und das Layout, also
      // dieselbe Gelegenheit. Begruendung bei richtungPruefen().
      richtungPruefen(car);
      // Den Zeitstempel dieser Kachel setzen - die Grundlage der Zeitluecke. NACH
      // ortAbgleich(), damit g.tileIndex schon die neue Kachel ist: mit der alten waere
      // jeder Stempel eine Kachel zu frueh, und der Abstand systematisch falsch.
      ghostKachelZeitNotieren(car);
      ghostDauerNotieren(car, now);      // v2.1.35: Teilzeiten fuer den Ueberholplan (90a2-npc-ueberholplan.js)
      // Die Lenkmessung zaehlt hier mit, wo Kachelwechsel und Rundenschluss ohnehin
      // durchlaufen. Ein eigener Zeitgeber waere ein zweiter Ort fuer dieselbe Zaehlung.
      lmTick(car, lmRundeVoll);
      // ---- BOXENSTOPP ANSETZEN, auf der letzten Kachel vor Start/Ziel ----------------
      //
      // HIER und nicht in einem Zeitgeber: die Frage "bin ich auf der Kachel vor der Box"
      // kann nur beim Kachelwechsel neu beantwortet werden, und dieser Block laeuft genau
      // dann. ortAbgleich() ist einen Aufruf vorher gelaufen, der Kachelindex ist also so
      // gut wie er wird.
      //
      // Die Anfahrt beginnt VOR der Linie, nicht auf ihr. Ein Auto, das mit Renntempo ueber
      // Start/Ziel kommt und dann anhalten soll, braucht eine Kachel zum Verzoegern - genau
      // so ist eine Boxeneinfahrt gebaut.
      const pk0 = pitKachelVor(car);
      // ---- WARUM GEPITTET WIRD, und die Reifen schlagen den Plan --------------------
      //
      // Zwei Gruende, und der Unterschied ist nicht Kosmetik: der Plan wartet auf seine
      // gezogene Runde, die falschen Reifen warten nicht. "Sobald wie moeglich" heisst hier
      // die naechste Gelegenheit, und eine Gelegenheit ist die Kachel vor der Box - mehr
      // gibt es nicht, denn die Box IST die Start/Ziel-Kachel.
      //
      // DIE WARTESCHLANGE IST GEWOLLT, nicht hingenommen. Bei einem Wetterwechsel haben
      // ALLE Ghosts die falschen Reifen und wollen alle sofort herein, aber es pittet immer
      // nur einer - so bestellt, und so ist auch eine Box gebaut: eine Mannschaft bedient
      // ein Auto. Der Platz ist rund 7 s besetzt (1,5 s Bremsen + 5 s Standzeit + 1,2 s
      // Ausfahrt), eine Runde dauert mehr - es kommt also im Schnitt einer je Runde herein,
      // und ein Feld von vier ist nach vier Runden umgeruestet. Genau das Bild, das ein
      // Regenschauer im Rennsport macht.
      const reifenNot = !reifenPassen(car);
      // v1.8.105: Tank und Reifen (90a-npc-verbrauch.js). Mit Verbrauch gilt das Rundenband nur, wenn es selbst
      // verstellt ist (npcBandGilt); der Verbrauchsgrund ('sprit', 'verschleiss') wird wie der Reifengrund mitgefuehrt.
      // v2.0.51 / v2.0.59: Bei physischer Carrera Hybrid Boxengasse ab 3 Teilen vorher Tempo < 100 km/h
      // drosseln (anfahrt auf Ideallinie, noch ohne Rechtslenken) und ab 2 Teilen vorher rechts ansetzen.
      const nTr = currentTrackTiles.length;
      const boxDreiVor = npcBoxengasseAktiv() && nTr >= 5 && pk0 >= 0;
      const boxZweiVor = npcBoxengasseAktiv() && nTr >= 4 && pk0 >= 0
        && tileTightness(currentTrackTiles[(pk0 - 2 + nTr) % nTr] && currentTrackTiles[(pk0 - 2 + nTr) % nTr].type) < 2;
      const vorBoxDirekt = pk0 >= 0 && g.tileIndex !== null && (g.tileIndex + 1) % nTr === pk0;
      const direktAufLiveBox = npcBoxengasseAktiv() && pk0 < 0 && typeof isCarreraBoxCode === 'function' && isCarreraBoxCode(car.tileCode);
      const vorBox = vorBoxDirekt || direktAufLiveBox
        || (boxZweiVor && g.tileIndex !== null && (g.tileIndex + 2) % nTr === pk0)
        || (boxDreiVor && g.tileIndex !== null && (g.tileIndex + 3) % nTr === pk0);
      const verbrauchGrund = vorBox ? npcBoxGrund(car) : '';
      const planFaellig = (g.laps || 0) >= (g.pitFaellig || 0) && npcBandGilt(car);
      const boxFrei = vorBox && (planFaellig || reifenNot || verbrauchGrund) && pitErlaubt(car);
      // Box besetzt oder gesperrt (Gelb, anderes Auto im Platz): weiterfahren und in der naechsten Runde wieder fragen.
      if (vorBoxDirekt && verbrauchGrund && !boxFrei && !g.pit) {
        g.npcWartet = (g.npcWartet || 0) + 1;
        log(garageLabel(car) + ': will in die Box (' + (verbrauchGrund === 'sprit' ? 'Tank' : 'Reifen')
            + '), sie ist besetzt – nächste Runde.', 'info');
      }
      if (boxFrei) {
        // EINEN PLATZ NEHMEN, den niedrigsten freien. pitErlaubt() hat gerade geprueft, dass
        // einer da ist - der Aufruf hier ist derselbe und liefert deshalb keine -1.
        const platz = pitPlatzSuchen(car);
        pitPlatzBelegen(car, platz);
        const grund = reifenNot ? 'reifen' : (verbrauchGrund || 'plan');
        const plan = typeof npcBoxPlan === 'function' ? npcBoxPlan(car, grund) : null;
        const dauerMs = plan ? plan.dauerMs : Math.max(1, ghostCfg.pitSek) * 1000;
        const inBoxengasse = npcTankort() === 'boxengasse';
        g.pit = { phase: 'anfahrt', at: now, laenge: dauerMs,
                  ort: inBoxengasse ? 'boxengasse' : undefined,
                  // Der Platz, und damit die Kachel, auf der dieses Auto haelt.
                  platz: platz,
                  // Strategie- & Tankplan fuer Standzeit und Service-Uebernahme.
                  plan: plan,
                  // Der Grund wird MITGEFUEHRT und nicht am Ende neu erfragt: bis der Stopp
                  // vorbei ist, kann das Wetter schon wieder gewechselt haben, und dann
                  // haette ein Reifenstopp rueckblickend keinen Grund gehabt.
                  grund: grund };
        const planInfo = plan && typeof npcStrategieAktiv === 'function' && npcStrategieAktiv() && npcVerbrauchAktiv(car)
          ? ' [' + plan.strategieName + ', ' + (typeof mischungName === 'function' ? mischungName(plan.zielMischung) : plan.zielMischung)
            + ', Tank ' + Math.round(plan.tankVor) + '->' + Math.round(plan.tankZiel) + ' %, '
            + (dauerMs / 1000).toFixed(1) + ' s]'
          : '';
        log(garageLabel(car) + ': f\u00e4hrt in die ' + (inBoxengasse ? 'Carrera Hybrid Boxengasse' : 'Box')
            + ', Platz ' + (platz + 1) + ' (Kachel ' + pitKachelFuer(platz) + ')'
            + (inBoxengasse ? '' : ', h\u00e4lt rechts am Rand')
            + (reifenNot ? ' \u2013 ' + reifenName(reifenPassend()) + 'reifen'
               : verbrauchGrund === 'sprit' ? ' \u2013 tanken' : verbrauchGrund === 'verschleiss' ? ' \u2013 neue Reifen' : '')
            + planInfo + '.', 'info');
        showHudToast(garageLabel(car).toUpperCase()
                     + (reifenNot ? ' HOLT ' + reifenName(reifenPassend()).toUpperCase()
                                    + 'REIFEN'
                                  : ' IN DIE BOX'));
      }
    }

    // DER BOXENSTOPP LAEUFT VOR DEM ABGANGSMELDER, und das ist die ganze Pointe: pitTick()
    // erneuert g.gnadeBis, und der Melder darunter fragt genau danach. Andersherum waere die
    // Gnade einen Takt zu spaet.
    const pitLaeuft = pitTick(car);
    randHaltTick(car);
    if (!car.ghost || !car.ghost.running) return;     // gerade abgestellt

    // Cut-out. Two detectors, and the first one is new: code 0x00 IS the off-track report,
    // so there is no need to wait for a timeout. The timeout stays as a backstop for the case
    // where notifications stop arriving altogether, which 0x00 cannot cover.
    // Ohne Streckencode haelt der Ghost an - aber nur, wenn ghostCfg.needCode das verlangt
    // (siehe die Parkbedingung unten). Solange keine gedruckte Strecke liegt, hat das Auto
    // NIE einen Code gemeldet (!car.lastCodeAt), und ein Ghost, der das PARKEN verlangt,
    // faehrt dann gar nicht erst los - von aussen sieht das aus wie ein kaputtes Feature.
    // Deshalb ist needCode standardmaessig AUS: der Ghost faehrt dann auch ohne jedes
    // Streckenwissen weiter (die Ideallinien-Faelle fallen auf 0 Lenkversatz zurueck, er
    // haelt sich also nicht selbst auf der Bahn und ist auf die Leitplanke angewiesen).
    // Wer gedruckte Strecke liegen hat, kann needCode einschalten.
    const noCode = !car.lastCodeAt || (now - car.lastCodeAt > GHOST_OFFTRACK_MS);
    // 0x00 muss STEHEN, nicht nur einmal auftreten. Ohne diese Entprellung hielt ein
    // einzelnes 0x00-Paket den Ghost sofort an, und weil solche Pakete zwischen zwei
    // Kacheln regelmaessig vorkommen (Median 32 ms), blieb er unterwegs immer wieder stehen.
    if (car.tileCode === TILE_OFFTRACK) {
      if (!g.offSince) g.offSince = now;
    } else if (car.tileCode !== 0xff) {
      // 0xff ist "kein Wert", keine Lesung: es darf die Abgangsuhr nicht zuruecksetzen.
      g.offSince = 0;
    }
    // Die Querlage VOR dem Abgang merken: der Rueckweg mit Lenkung braucht sie auf der Geraden (rwInnen),
    // und nach dem Abgang laeuft g.querIst schon wieder ihrem Ziel nach.
    if (!g.offSince && g.querIst !== undefined && g.querIst !== null) g.rwLetzteQuer = g.querIst;
    // Ein bestaetigter Abgang STELLT AB. Vorher war das ein Zustand, der von selbst wieder
    // wegging, sobald ein Code kam - das Auto fuhr dann neben der Bahn weiter, statt auf
    // die Hand zu warten, die es zurueckstellt.
    //
    // ---- DER KACHELZAEHLER, UND JETZT MIT SEINER RATE -----------------------------------
    //
    // Hier stand "zaehlerLaeuft = letzter Kachelwechsel juenger als 900 ms", und daneben der
    // Vermerk, dass ungemessen sei, ob der Zaehler neben der Bahn weiterlaeuft. Er ist jetzt
    // gemessen, an allen sechs 0x00-Strecken ab 300 ms in den Mitschnitten: er laeuft in
    // 6 von 6 Faellen weiter. Das blosse Zaehlen taugt also NICHT als Unterscheider.
    //
    // Die RATE taugt, und sie trennt die gemessenen Faelle vollstaendig:
    //
    //      840 ms 0x00, 420 ms je Kachel   faehrt
    //     5845 ms 0x00, 490 ms je Kachel   faehrt
    //    13580 ms 0x00, 438 ms je Kachel   faehrt
    //      839 ms 0x00, 140 ms je Kachel   Abflug, der Zaehler rast
    //     1013 ms 0x00,  92 ms je Kachel   Abflug, der Zaehler rast
    //    12806 ms 0x00, eine Kachel        steht
    //
    // GEMELDET danach: "stelle sicher, dass Ghosts nach Verlassen der Strecke zuegig
    // anhalten und nicht bis in die staubigste Ecke im Raum fahren, gegen die Wand, und
    // dann immernoch Gas geben." Die drei "faehrt"-Faelle mit langem 0x00 sind eben keine
    // Bahn-Lesungen, sondern ein Auto, das neben der Bahn auf dem Teppich weiterfaehrt -
    // und der Kachelzaehler zaehlt dort weiter, weil die Firmware ihn nicht anhaelt. Wer
    // auf diesen Zaehler hoert, laesst den Ghost genau so weiterfahren, wie gemeldet.
    // Ein bestaetigter Abgang (0x00 steht 900 ms) stellt deshalb jetzt OHNE das Zaehler-
    // Veto ab: eine einzelne 0x00-Luecke zwischen zwei Kacheln dauert im Median 32 ms und
    // reicht nie an die Bestaetigung heran.
    const zaehlerFrisch = g.tileStart && (now - g.tileStart) < GHOST_ZAEHLER_FRISCH_MS;
    const ring = g.tileRing || [];
    const zaehlerPlausibel = ring.length > 0
      && (ring.reduce((a, b) => a + b, 0) / ring.length) >= GHOST_TILE_MS_MIN;
    const zaehlerLaeuft = !!(zaehlerFrisch && zaehlerPlausibel);
    // offSteht steht jetzt ALLEIN, ohne das Zaehler-Veto. Das Veto war die Gegenprobe
    // gegen "ein fahrendes Auto steht und blinkt" - aber ein Auto, das 900 ms lang 0x00
    // liest, ist nicht auf der Bahn, sondern neben ihr (eine einzelne 0x00-Luecke zwischen
    // zwei Kacheln dauert im Median 32 ms). Der Kachelzaehler laeuft neben der Bahn weiter,
    // weil die Firmware ihn nicht anhaelt, und taugt deshalb nicht als Unterscheider.
    // DIE BEWEISLAGE ENTSCHEIDET, und bis v0.4.55 tat sie es nicht - der Ghost blieb neben
    // der Bahn nicht stehen. Zwei Vetos konnten den Halt verhindern, und mindestens eines
    // griff immer:
    //
    //   noCode wird nach GHOST_OFFTRACK_MS ohne GUELTIGEN Code wahr, und car.lastCodeAt wird
    //   bei 0x00 ausdruecklich NICHT gesetzt (siehe recNotify). Ein Auto, das lange genug
    //   neben der Bahn liegt, erfuellt "!noCode" also nie mehr - und mit needCode AUS lautete
    //   die Bedingung (offConfirmed && !noCode). Nach 1,5 s war der Halt unerreichbar.
    //
    //   zaehlerLaeuft schaut auf den KACHELZAEHLER. Zaehlt der neben der Bahn weiter, ist das
    //   Veto dauerhaft aktiv. Ob er das tut, kann diese App nicht entscheiden: es haengt an
    //   der Firmware, und ich habe es nicht gemessen.
    //
    // Also nach der Beweislage getrennt, statt die Vetos zu raten:
    //
    //   offSteht ist ein POSITIVES ZEUGNIS - 0x00 steht 900 ms, und einzelne 0x00-Pakete
    //   zwischen zwei Kacheln dauern im Median 32 ms. Das genuegt allein.
    //   noCode ist das FEHLEN eines Zeugnisses und behaelt beide Gegenproben: nur mit
    //   needCode, und nur wenn der Kachelzaehler auch steht.
    // NICHT WAEHREND DER EINFUEHRUNGSRUNDE. Auch im Formationstempo ist das Lesen
    // grenzwertig, und ein Feld, das sich beim Anrollen selbst abstellt, ist schlimmer als
    // eines, das eine verlorene Kachel uebersieht - es rollt ohnehin nur, und die Leitplanke
    // haelt es. Der Melder ist fuer eine Runde gebaut, in der gefahren wird.
    // ---- DIE STARTGNADE ----------------------------------------------------------------
    //
    // Direkt nach einem ausdruecklichen Start haelt der Ghost NICHT an. Das ist der Ausweg
    // aus einem Kreis, der sonst nicht zu verlassen ist:
    //
    //     geparkt  ->  Gas 0  ->  das Auto bewegt sich nicht  ->  es liest kein Muster
    //              ->  0x00 steht weiter, der Kachelzaehler steht  ->  parkt sofort wieder
    //
    // Gemeldet als "nach einer Weile bleiben sie einfach stehen und blinken. Neustart des
    // Rennens, Zuruecksetzen, usw. funktioniert nicht" - und der zweite Satz ist genau
    // dieser Kreis. Wer auf Start drueckt, hat das Auto gerade in die Hand genommen und
    // hingestellt; drei Sekunden Vertrauen sind die Antwort darauf, nicht ein weiterer
    // Knopf.
    //
    // SIE GILT FUER BEIDE ZWEIGE, und das ist eine Berichtigung an meinem ersten Versuch:
    // ich hatte sie nur auf noCode gelegt, in der Annahme, das sei der Zweig, der zuschlaegt.
    // ghostCfg.needCode ist aber standardmaessig AUS - es parkt also praktisch immer nur
    // der 0x00-Zweig, und eine Gnade, die genau ihn ausspart, waere wirkungslos gewesen.
    //
    // Gefaehrlich ist das nicht: nach dem Entparken laeuft die Anfahrrampe ueber
    // GHOST_UNPARK_RAMP_MS = 2500 ms, das Auto rollt in diesen drei Sekunden also kaum an.
    // Liegt es wirklich neben der Bahn, meldet es weiter 0x00 und steht danach wieder.
    const gnade = g.gnadeBis && now < g.gnadeBis;
    // v0.9.64: Die Haarnadel faehrt der Ghost mit 33 % - unter GHOST_READ_MIN (35 %), also
    // unter der Leseschwelle. Dort meldet das Auto 0x00, obwohl es auf der Bahn ist, und
    // wurde nach 900 ms als "Bahn verlassen" geparkt. Die damalige Gegenprobe (letzter Code
    // eine Kurve / Zieltempo unter der Schwelle) war aber zu grob: ein Ghost, der wirklich
    // neben der Bahn lag, aber gerade aus einer Kurve kam oder langsam geplant war, wurde
    // damit dauerhaft NICHT geparkt und fuhr weiter - genau der gemeldete "sie hoeren nicht
    // auf zu fahren".
    //
    // v0.9.74: Die Frist wird kurvenbewusst. Auf der Geraden (letzter Code keine Kurve) parkt
    // der bestaetigte Abgang nach GHOST_OFFTRACK_CONFIRM_MS wie bisher - und nur, wenn das
    // Zieltempo nicht ohnehin unter der Leseschwelle lag (sonst ist es ein langsamer
    // Bremsbereich, kein Abgang). In einer Kurve liest auch ein Auto auf der Bahn 0x00, weil
    // es unter der Leseschwelle ist - dort erst nach GHOST_OFFTRACK_KURVE_MS parken, und die
    // Zieltempo-Bedingung entfaellt: die laengere Frist ist der Schutz der Haarnadel, und wer
    // nach ihr immer noch 0x00 liest, liegt neben der Bahn - egal wie langsam er geplant war.
    // v0.9.87: DIE FRIST NACH DER KACHEL, OHNE ZIELTEMPO-VETO. Die Bedingung
    // "lastTarget >= GHOST_READ_MIN" (v0.9.64) blockierte das Parken, sobald das geplante
    // Tempo darunter lag - und das wird es neben der Bahn laufend neu gerechnet (vor einer
    // Haarnadel, im Regen, mit Staffel). Jetzt: Gerade 900 ms, Kurve 1,2 s, Haarnadel 1,8 s,
    // und sofort (300 ms), wenn der Zaehler rast. Waehrend der Aufstellung die doppelte Frist.
    // v1.1.3: die engere Stufe aus gelesenem Code und Karte (laut Karte kommt die Haarnadel
    // schon, waehrend der letzte Code noch eine Gerade war - dort galt sonst die kurze Frist).
    const kartePlan = ghostAheadTightest(car, 1);
    const kurvenGrad = Math.max(ghostTileInfo(car.lastCode).curve, kartePlan.dist <= 1 ? kartePlan.tight : 0);
    const aufstellung = g.aufstellZiel !== undefined && g.aufstellZiel !== null;
    const offSchwelle = (kurvenGrad >= 2 ? GHOST_OFFTRACK_HAARNADEL_MS
                         : kurvenGrad > 0 ? GHOST_OFFTRACK_KURVE_MS : GHOST_OFFTRACK_CONFIRM_MS)
                        * (aufstellung ? 2 : 1);
    const offSeit = g.offSince > 0 ? now - g.offSince : 0;
    const ringMs = ring.length ? ring.reduce((a, b) => a + b, 0) / ring.length : null;
    const zaehlerRast = !!(zaehlerFrisch && ringMs !== null && ringMs < GHOST_TILE_MS_MIN);
    const offBestaetigt = g.offSince > 0
      && (offSeit >= offSchwelle || (zaehlerRast && offSeit >= GHOST_OFFTRACK_RAST_MS));
    // Nur ohne frische Lesung: 0xff ("kein Wert") oder der stehengebliebene letzte Code.
    const stumm = trackMode === 'on' && !!car.lastCodeAt && (now - car.lastCodeAt) > GHOST_STUMM_MS
                  && (car.tileCode === 0xff || car.tileCode === car.lastCode)
                  && (!car.tileAt || (now - car.tileAt) > GHOST_STUMM_MS) && (g.lastTarget || 0) > 0.2
                  && !g.offSince;
    const parken = !gnade && !raceFormationLap && car.role !== 'online'
                   && (offBestaetigt || stumm || (ghostCfg.needCode && noCode && !zaehlerLaeuft));
    // ---- RECOVERY: erst versuchen zurueckzufahren, dann erst parken ------------------
    //
    // BESTELLT (Phase 12, Punkt 8): "Auf Basis der bekannten Strecke und des bekannten
    // Ortes, an dem die Strecke verlassen wird, soll das Auto auf die Strecke
    // zurückfahren, zumindest es für 3s versuchen - außer, es fährt in der Zeit irgendwo
    // gegen. Es muss nicht an derselben Stelle wieder auffahren, nur irgendwo auf der
    // Strecke."
    //
    // "AUF BASIS DER BEKANNTEN STRECKE" ist woertlich zu nehmen: car.parked bleibt
    // waehrend des Versuchs ausdruecklich UNGESETZT, also bleibt offTrack unten false,
    // und der normale Fahrblock weiter unten (`if (armed && !offTrack)`) rechnet ganz
    // normal weiter - mit dem letzten bekannten g.tileIndex, der beim Ausfall der Lesung
    // einfach stehenbleibt (siehe "Follow the tile counter" weiter oben). Die Ideallinie
    // lenkt also dahin, wo die Strecke laut Karte an dieser Stelle als naechstes hinfuehrt
    // - genau "auf Basis des bekannten Ortes", ohne eine zweite, eigene Lenkrechnung.
    // Eine eigene Rueckweg-Geometrie zu erfinden waere hier das groessere Risiko gewesen:
    // eine falsch herum geratene Lenkrichtung wuerde das Auto WEITER von der Strecke weg
    // lenken statt zurueck, und genau davor warnt die Bestellung ausdruecklich.
    if (car.role === 'online') {
      // v1.9.32: eigener Melder ohne Gnade und ohne Rueckweg (97e-echt-online.js, Begruendung bei eoAbflugTakt).
      if (typeof eoAbflugTakt === 'function') eoAbflugTakt(car, now, kurvenGrad, zaehlerRast);
    } else if (parken && !car.parked) {
      if (ghostCfg.wuerzeRecovery) {
        if (!g.recoverUntil) {
          // Mit Lenkung nur, wenn die Richtung bekannt ist - sonst waere Zuruecksetzen und Lenken geraten.
          // GEMELDET: \"das Safety Car rangiert beim Rausfahren aus der Boxengasse manchmal, obwohl es schon auf der
          // Strecke ist.\" Es faehrt unter Gelb mit SC_MIN_TEMPO (0,30) UNTER der Leseschwelle, liest in Kurven
          // also auch auf der Bahn 0x00 und galt dann als \"Abgang\" - mit der Lenkung wurde zurueckgesetzt und
          // eingeschlagen. Jetzt nie beim Safety Car, nie bevor das Auto je einen gueltigen Code gelesen hat
          // (aus der Box: rwLetzteQuer undefined) und nie, wenn das Ziel unter der Leseschwelle lag.
          const lenkErlaubt = ghostCfg.rueckwegLenkung && car.role !== 'safetycar' && car.role !== 'online' && g.rwLetzteQuer !== undefined
                              && !(g.lastTarget !== undefined && g.lastTarget < GHOST_READ_MIN);
          const innen = lenkErlaubt ? rwInnen(car) : 0;
          const lenkAn = innen !== 0;
          g.recoverStart = now;
          g.rwBeginn = now + (lenkAn ? rwWarteMs() : 0);                       // erst nach der Wartezeit rangieren
          g.recoverUntil = g.rwBeginn + (lenkAn ? GHOST_RECOVER_LENK_MS : GHOST_RECOVER_MS);
          g.rwInnen = innen; g.rwAktiv = lenkAn;
          if (ghostCfg.rueckwegLenkung) log(garageLabel(car) + ': Rückweg ' + (lenkAn ? 'mit Lenkung, innen ist ' + (innen > 0 ? 'rechts' : 'links') + ', Rangieren nach ' + Math.round(rwWarteMs()) + ' ms.' : 'ohne Lenkung' + (lenkErlaubt ? ', die Richtung ist nicht bekannt.' : '.')), 'info');
        }
        if (now < g.recoverUntil) {
          // "FAEHRT ES IRGENDWO GEGEN": kein Bytesignal verfuegbar (siehe die Begruendung
          // bei GHOST_RECOVER_STUCK_V), also der groebere, aber robuste Ersatz - Gas liegt
          // an (armed weiter unten), aber das Tempo bleibt nahe null.
          const topKmh = g.engine && g.engine.config ? g.engine.config.topSpeedKmh : 0;
          const vAnteil = (g.engine && g.engine.state && topKmh)
            ? Math.abs(g.engine.state.speedKmh || 0) / topKmh : 0;
          if (!g.rwAktiv && vAnteil < GHOST_RECOVER_STUCK_V) {                        // mit Lenkung ist das Stehen der Grund fuer den Versuch
            if (!g.recoverStuckSince) g.recoverStuckSince = now;
            else if (now - g.recoverStuckSince > GHOST_RECOVER_STUCK_MS) {
              log(garageLabel(car) + ': Rückweg abgebrochen, kein Vorankommen (vermutlich '
                  + 'ein Hindernis).', 'err');
              parkCar(car, 'Bahn verlassen');
            }
          } else {
            g.recoverStuckSince = 0;
          }
        } else {
          log(garageLabel(car) + ': Rückweg nach ' + ((g.recoverStart ? g.recoverUntil - g.recoverStart : GHOST_RECOVER_MS) / 1000)
              + ' s nicht gefunden.', 'err');
          parkCar(car, 'Bahn verlassen');
        }
      } else {
        parkCar(car, 'Bahn verlassen');
      }
    } else if (g.recoverUntil) {
      // parken ist nicht (mehr) noetig, waehrend ein Versuch lief - der Rueckweg hat
      // funktioniert, nicht zwingend an derselben Stelle, wie bestellt.
      log(garageLabel(car) + ': Rückweg gefunden, wieder auf der Bahn.', 'info');
      g.recoverUntil = 0; g.recoverStuckSince = 0; g.recoverStart = 0; g.rwBeginn = 0; g.rwInnen = 0; g.rwAktiv = false;
    }
    const offTrack = !!car.parked;
    // Wer steht, warnt die anderen - solange das Rennen laeuft und er nicht in der
    // Boxengasse steht, wo pitAusweichenSetzen() ohnehin jede 400 ms schreibt. Unter Gelb
    // nicht: dort fahren alle mittig, und ein Ausweichbefehl waere wirkungslos (siehe die
    // Auswahl von `quer` weiter unten).
    if (offTrack && !g.pit && flagState === 'green' && car.role !== 'online') hindernisSetzen(car);
    // g.auslauf: das Rennen ist gewertet, dieses Auto faehrt aber seine angefangene Runde
    // noch zu Ende. Ohne diesen Zweig steht es in dem Moment still, in dem die Flagge
    // faellt - und genau das war der Bericht.
    const armed = (raceState === 'racing' || raceState === 'finishing'
                   || g.freeRun || g.auslauf
                   // v0.9.58 (D6): auch die Positionsfahrt der Aufstellung ist "scharf" -
                   // so rollen alle Ghosts und Spielerautos gleichzeitig zu ihren Plaetzen.
                   || (g.aufstellZiel !== undefined && g.aufstellZiel !== null))
                  && !car.parked;
    // Startlenkung gerade: die Frist beginnt an der FLANKE zum Anfahren (armed), nicht beim
    // startGhost-Aufruf - beim Rennstart liegt der lange vor der Ampel. Einmalig: nur der
    // echte Start, nicht jede Wiederaufnahme nach einem Stopp (sonst wuerde die Boxen-
    // Ausfahrt mit steer=0 ueberschrieben). Siehe startGhost.
    if (armed && !g.armedVorher && g.startLenkEinmalig) {
      g.startLenkBis = now + GHOST_START_LENK_MS;
      g.startLenkEinmalig = false;
    }
    g.armedVorher = armed;
    // Abgaenge zaehlen, nicht nur melden. Ohne eine Zahl je Runde ist "die Linie hilft"
    // oder "die Linie schmeisst ihn raus" nicht entscheidbar, und dann wird der Regler nach
    // Gefuehl gedreht. Gezaehlt wird die FLANKE, nicht das Paket - ein zwei Sekunden langer
    // Abgang ist ein Abgang, nicht vierzig.
    // (Die Zaehlung der Abgaenge und das Knockout-Aus stehen seit v0.9.51 in parkCar.)
    // Knockout: ein Ghost, der faehrt, aber KOS_STEHT_MS lang keine Kachel mehr schafft,
    // steckt fest (an der Wand, quer in der Haarnadel) - auch das ist raus, nicht nur das
    // geparkte Auto. Nach der Startgnade, damit das Anrollen nicht zaehlt.
    if (armed && !gnade && !g.pit && !g.finish && car.role !== 'online' && raceState === 'racing' && g.tileStart && now - g.tileStart > KO_STEHT_MS
        && typeof knockoutGeistRaus === 'function') {
      knockoutGeistRaus(car);
    }
    if (offTrack !== g.cutOut) {
      g.cutOut = offTrack;
      log(`${garageLabel(car)}: ${offTrack ? 'kein Streckencode, NPC hält' : 'Streckencode wieder da'}`,
          offTrack ? 'err' : 'info');
    }

    let steer = 0, throttle = 0, brake = 0, weave = 0, boxExitDeckel = 1;
    if (armed && !offTrack) {
      // ---- speed ----
      // Eigenes Tempo je Auto, sonst das globale. So laesst sich ein Feld mit
      // unterschiedlich schnellen Gegnern aufstellen, statt dass alle gleich schnell fahren.
      // v0.9.56: die Ghost-Presets (Einfach/Mittel/Schnell) ersetzen die feine Prozentzahl.
      // Die Stufe aendert nur das Geradentempo, in der Kurve gilt immer das Mittel-Tempo.
      let target = ghostStufeFaktor(car);
      // v1.8.151: Drivatar (98p-drivatar.js) einmal je Takt (misst dabei die Teilzeiten); wirkt erst unten nach allen
      // Deckeln (dvZielTempo), auch bei MAX. Unter Gelb, in der Box und in der Startrunde 1.
      const dvF = typeof dvTempo === 'function' ? dvTempo(car) : 1;
      // Der gelernte Tempofaktor. Er steht VOR der gelben Flagge, damit das Limit unter
      // Gelb wirklich das Limit ist: ein lernender Ghost darf sich nicht ueber eine
      // Neutralisierung hinwegsetzen.
      // v1.2.5: MAX faehrt sein Profil ungedrosselt - weder Lernfaktor noch Streuung nehmen ihm Tempo.
      if (!ghostIstMax(car)) {
        target = Math.max(0.05, Math.min(1, target * learnFactors(car).pace));
        target *= ghostStreuFaktor(car);
        // v1.5 (WIP): KI-Persoenlichkeit je NPC (98j-ki-persoenlichkeit.js), ab Werk aus. Vor der
        // gelben Flagge: unter Gelb gibt kiTempo() ohnehin 1, und das Gelb-Tempo hat das letzte Wort.
        if (typeof kiTempo === 'function') target = Math.min(1, target * kiTempo(car));
        // v1.5 (WIP): Karriere (98l-karriere.js), die Lizenz setzt das Feldtempo; ausserhalb einer Karriere-Sitzung 1.
        if (typeof karriereKlasse === 'function') target = Math.min(1, target * karriereKlasse());
      }
      // Gelbe Flagge: alle auf denselben Wert, und zwar bevor irgendetwas anderes daran
      // dreht. Gleiches Tempo fuer alle heisst von selbst "kein Ueberholen".
      const underYellow = flagState !== 'green';
      // ---- UNTER GELB, MIT LESEBODEN --------------------------------------------
      //
      // DER BEFUND IST ARITHMETIK UND KEINE MESSUNG: yellowFactor() ist YELLOW_KMH geteilt
      // durch die Hoechstgeschwindigkeit, also 80/327 = 0,244. GHOST_READ_MIN ist 0,35 -
      // die Drehzahl, unter der das Auto das gedruckte Muster nicht mehr liest, 0x00 meldet
      // und vom Abgangsmelder nach vier Sekunden geparkt wird.
      //
      // Das Gelb-Tempo lag also SCHON IMMER unter der Leseschwelle. Unter gelber Flagge
      // haette sich das ganze Feld nach vier Sekunden selbst geparkt.
      //
      // Der Boden ist dieselbe Zeile, die formationPace() seit jeher hat - dort steht sie
      // mit derselben Begruendung, nur fuer die Einfuehrungsrunde. Das Gelb-Tempo eines
      // Ghosts ist nach unten nicht frei waehlbar: es ist durch das Fahrzeug begrenzt und
      // nicht durch Geschmack. Wer langsamer will, muss YELLOW_KMH erhoehen koennen - kann
      // er nicht, weil das Auto dann nicht mehr liest.
      // v0.10.7: Faehrt ein Safety Car, drosseln die anderen erst in seiner Naehe auf das
      // Gelb-Tempo (BESTELLT: "normal fahren, bis sie nah am Safety Car sind, dann auf 35 %").
      // v1.0.9: unter Gelb faehrt jeder ~35 %. v1.0.12: mit der Option "aufschliessen" bis
      // zum Safety Car ~45 %, dann 35 % (gelbZielFuer); die Kurvendrosselung folgt unten.
      // v1.0.38 BESTELLT: "Das Safety Car soll die erste Runde etwas langsamer hinterherfahren,
      // damit es niemanden ueberholt. Auch bei fliegendem Start." Hoechstens Formationstempo und
      // Abstand zum Vordermann wie unter Gelb.
      if (car.role === 'safetycar' && g.scErsteRunde && !underYellow) {
        target = Math.min(target, formationPace()) * gelbAbstandFaktor(car);
      }
      if (underYellow) {
        target = Math.min(target, gelbZielFuer(car));
        // v1.0.28: Abstand zum Vordermann (auch zu dir), siehe gelbAbstandFaktor().
        target *= gelbAbstandFaktor(car);
        // Nie schneller als das Safety Car, wenn dicht dahinter (scFolgeDeckel).
        target = Math.min(target, scFolgeDeckel(car));
      }
      // ---- Tempoprofil statt eines einzigen Kurvenabschlags ----
      // Vorher gab es genau zwei Zustaende: "Kurve in Sicht" oder nicht, und beide bekamen
      // denselben Abschlag. Mit den gemessenen Haarnadelcodes geht es genauer, und das ist
      // der Teil einer Ideallinie, den wir ueberhaupt beeinflussen koennen (siehe unten):
      // das LAENGSprofil - wann verzoegert wird, wie tief, und ab wann wieder Gas kommt.
      //
      //   Haarnadel: doppelter Abschlag, und die Verzoegerung beginnt zwei Kacheln vorher
      //   60-Grad:   einfacher Abschlag, eine Kachel vorher
      //   Gerade:    voll, sobald die engste Kachel in Sicht hinter uns liegt
      const here = ghostTileInfo(car.tileCode).curve;
      const ahead = ghostAheadTightest(car, 2);
      // Kennung der naechsten engen Stelle, damit der Fehlerwurf EINMAL je Kurve faellt und
      // nicht zwanzig Mal pro Sekunde.
      ahead.key = (g.tileIndex === null ? -1 : g.tileIndex) + ':' + ahead.dist;
      // Waehrend Gelb keine Wuerze: kein Windschatten, keine Attacke, kein Gummiband, und
      // auch keine Tagesform - sonst waere "alle gleich schnell" wieder aufgehoben.
      // 3. SPURDISZIPLIN: wieviel Kurve ist gerade? 0 = Gerade, 1 = Kurve oder Haarnadel.
      // Nur die Kachel unter dem Auto und die direkt naechste zaehlen - der weitere
      // Vorausblick gehoert zum Bremsen, nicht zur Frage "fahre ich jetzt meine Spur oder die
      // Linie".
      //
      // MIT HYSTERESE. Der Kacheltyp wechselt sprunghaft, und ein sprunghafter Wechsel der
      // Mischung ist ein Ruck am Lenkservo. 350 ms Zeitkonstante sind bei diesen Tempi etwa
      // eine halbe Kachel.
      const kurveJetzt = Math.min(1, Math.max(here, ahead.dist <= 1 ? ahead.tight : 0));
      g.kurveMix = g.kurveMix === undefined ? kurveJetzt
        : g.kurveMix + (kurveJetzt - g.kurveMix) * Math.min(1, dt / GHOST_MIX_TAU);
      // Eigener, laengerer Scan fuer die Ueberholsperre: `ahead` oben ist mit Absicht auf
      // 2 Kacheln gedeckelt (fuer kurveJetzt richtig so), SPICE_PASS_KEIN_HAARNADEL_VORAUS
      // braucht aber bis zu 4 - siehe ghostHaarnadelInSicht() und der dritte Parameter von
      // ghostSpice().
      const haarnadelNah = ghostHaarnadelInSicht(car, SPICE_PASS_KEIN_HAARNADEL_VORAUS);
      // v1.0.38: das Safety Car setzt nie zum Ueberholen an (BESTELLT: "damit es niemanden ueberholt").
      // v1.8.166: Online-Gegner ebenfalls ohne Wuerze/Fehler/Attacken (folgt nur dem fernen Spieler).
      const spice = (underYellow || car.role === 'safetycar' || car.role === 'online') ? { factor: 1, attack: 0 }
                                 : ghostSpice(car, ahead, haarnadelNah);
      // v1.1.37 BESTELLT: "Fuer Ueberholmanoever wird die Geschwindigkeit hochgesetzt, was OK
      // ist, allerdings sollte das nicht fuer die Haarnadelkurve gelten." Ab vier Kacheln vor der
      // Haarnadel (dieselbe Sicht wie die Ueberholsperre) und auf ihr darf die Wuerze nur bremsen.
      const vorHaarnadel = haarnadelNah || here >= 2;
      target *= vorHaarnadel ? Math.min(1, spice.factor) : spice.factor;
      // v1.0.31: hinter einem fremden Paar und vor der Haarnadel hintereinander (ghostReiheFaktor).
      const reiheF = !underYellow && car.role !== 'online' ? ghostReiheFaktor(car) : 1;
      target *= reiheF;
      // Was gilt: die Kachel unter dem Auto, oder die naechste enge in Reichweite. Die
      // Reichweite haengt von der Enge ab - vor einer Haarnadel zwei Kacheln, vor einer
      // normalen Kurve eine.
      // Wenn es eine gerechnete Linie gibt, kommt der Bremsbedarf von dort: er ist stetig
      // und liegt an der richtigen STELLE innerhalb der Kachel, waehrend die Kachelregel nur
      // "enge Kachel in Sicht" kennt und dann die ganze Kachel gleich behandelt.
      // DER STAERKERE DER ZWEI GILT, nicht der eine ODER der andere. Vorher stand hier
      // "if (bd === null && tight > 0)": sobald eine Strecke da war, lieferte
      // ghostBrakeDemand einen Wert und die Kachelregel wurde KOMPLETT uebersprungen.
      //
      // Das war ein echter Verlust, denn die zwei sagen Verschiedenes. Das Bremsprofil misst
      // den ANSTIEG der Kruemmung - eine Kurve, die man schon mit konstantem Radius faehrt,
      // braucht danach kein Bremsen mehr, und das ist fuer eine BREMSE richtig. Der
      // dauerhafte Tempoabschlag einer engen Kurve ist aber keine Bremsung, sondern eine
      // Grenze, und die gilt bis zum Kurvenausgang. Gemeldet als "in der Haarnadel sollte
      // stärker gedrosselt werden als in normalen Kurven" - mit Karte war der Unterschied
      // vollstaendig weg.
      //
      // Addiert werden sie NICHT: zwei Abschlaege auf dieselbe Groesse, die beide dasselbe
      // meinen, ergeben zusammen einen stehenden Ghost. Das Maximum ist die Aussage
      // "so langsam mindestens".
      // ---- DIE GEMELDETE SCHIENE HAT DAS LETZTE WORT --------------------------------
      //
      // Bremsprofil und Vorausblick kommen aus dem GERECHNETEN Ort auf dem Layout. Stimmt
      // der nicht, drosselt der Ghost auf der Geraden und laesst die Haarnadel aus - und
      // weil unten das MAXIMUM der beiden Abschlaege gilt, gewinnt der falsche.
      //
      // Gemeldet: "auch die Kurvendrosselung hat nicht geklappt, wahrscheinlich weil sie an
      // den simulierten Ort gebunden ist. Binde sie stattdessen an die gemeldete Schiene."
      //
      // Der Ausrichter oben behebt die Ursache. Diese Zeilen sind die Absicherung dagegen,
      // dass sie wieder auftritt: solange gemeldete Kachel und Layout NICHT uebereinstimmen,
      // zaehlt nur die Messung - der Vorausblick weiss dann nicht, wovon er redet.
      //
      //   stimmt ueberein   Profil und Kachelregel wie bisher, also mit Vorausblick
      //   weicht ab         nur die gemeldete Kachel unter dem Auto
      //   nicht entscheidbar (kein Layout / kein Code)   wie bisher, sonst faellt alles aus
      const ortOk = ortStimmt(car);
      const bd = ortOk === false ? null : ghostBrakeDemand(car);
      const reach = ahead.tight >= 2 ? 2 : 1;
      const tight = ortOk === false
        ? here
        : Math.max(here, ahead.dist <= reach ? ahead.tight : 0);
      // Bremsprofil: voller Bremsbedarf kostet das Doppelte dessen, was der Regler fuer eine
      // normale Kurve sagt.
      // Der Kurvenabzug dieses Fahrers: unter 1 gibt er weniger Tempo ab als der Regler
      // sagt, ueber 1 mehr. Er wirkt auf BEIDE Abzuege, weil beide dasselbe meinen.
      const curveSlowIch = ghostCfg.curveSlow * ghostCharakter(car).kurvenAbzug;
      const abzugProfil = bd === null ? 0 : Math.min(0.85, 2 * curveSlowIch * bd);
      // Kachelregel: curveSlow beschreibt die 60-Grad-Kurve, Haarnadel und Engstelle
      // bekommen das Doppelte (tileTightness() = 2), gedeckelt damit ein hoher Regler den
      // Ghost nicht zum Stehen bringt. Mit dem Standardregler von 20 Prozent sind das
      // 20 Prozent in der Kurve und 40 in der Haarnadel oder Engstelle.
      const abzugKachel = tight > 0 ? Math.min(0.85, curveSlowIch * tight) : 0;
      // v1.1.42: MAX faehrt ausserhalb der Haarnadel sein eigenes Profil (ghostMaxTempo) - kein Abzug, kein
      // Deckel auf das Mittel-Tempo. Unter Gelb und in der Einfuehrungsrunde wie alle.
      const maxProfil = ghostIstMax(car) && tight < 2 && !underYellow && !raceFormationLap;
      if (!maxProfil) target *= 1 - Math.max(abzugProfil, abzugKachel);
      // v0.9.64: In der Kurve gilt das Mittel-Tempo, nicht das Stufen-Tempo. Der Kachelabzug
      // wirkt bisher auf das GERADENTempo (schnell = 0,65 -> 0,52 vor der Kurve), und der
      // Ghost kommt damit heisser in die Kurve als das Mittel-Tempo (0,44) - er kann sie
      // verlassen. Der Boden nimmt das Kurvenziel (Mittel-Tempo * Abzug) als Obergrenze,
      // damit alle Stufen gleich schnell in die Kurve gehen. Nur wenn ueberhaupt ein Abzug
      // greift - auf einer reinen Geraden bleibt das Stufen-Tempo.
      if (!maxProfil && Math.max(abzugProfil, abzugKachel) > 0) {
        // v2.1.35: der Ueberholschub gilt auch in normalen Kurven. Der Deckel schnitt ihn dort ganz ab, und auf einer
        // Strecke mit vielen Kurven blieb vom Schub nichts uebrig. Vor und in der Haarnadel gilt er weiter nicht.
        const schub = spice.phase === 'vorbei' && !vorHaarnadel ? 1 + SPICE_ATTACK_GAIN : 1;
        target = Math.min(target, (ghostCfg.speed || 0.55) * schub * (1 - Math.max(abzugProfil, abzugKachel)));
      }
      // BESTELLT: "wenn sie nah beieinander fahren ... 5% langsamer fahren in den kurven."
      // Nur in der Kurve (Abzug aktiv) und nur bei nahem Nachbarn.
      if ((tight > 0 || bd !== null) && ghostNah(car)) target *= 1 - 0.05;
      // GESTAFFELT UEBER DAS GANZE FELD, nicht nur der Erste. Begruendung und Formel
      // stehen bei ghostFeldStaffel(); ein Rennen ist ausdruecklich nicht Bedingung, auch im
      // freien Fahren gibt es einen Ersten und einen Letzten.
      // ---- ABSTAND HALTEN SCHLAEGT FELD ZUSAMMENHALTEN --------------------------------
      //
      // GEMELDET: "die Autos rammen sich dauernd." Gemessen in der Rennsimulation, mit der
      // Karosserie als Mass (8,84 x 3,54 Einheiten, also 95 x 38 mm): 7,7 Beruehrungen je
      // Minute, unabhaengig von der Zahl der Autos, und der engste Laengsabstand exakt 0 cm -
      // sie ueberlappten vollstaendig.
      //
      // DIE URSACHE IST EINE VORRANGFRAGE UND KEINE ZAHL. Zwei Bausteine zogen gegeneinander:
      //
      //   Abstand halten       lupft das Gas, wenn der Vorausfahrende zu nah ist
      //   Feld zusammenhalten  beschleunigt den Letzten, damit das Feld nicht auseinanderfaellt
      //
      // Und die Reihenfolge entschied: die Staffel stand HINTER der Wuerze und multiplizierte
      // ihren Abschlag einfach weg. Ein Auto, das gerade Abstand hielt, wurde also
      // hochgezogen, weil es Letzter war - und fuhr auf.
      //
      // Wer Abstand haelt, darf nicht gleichzeitig aufholen muessen. Die Staffel wird deshalb
      // auf 1 gedeckelt, solange der Abstandshalter greift: bremsen darf sie weiter (der
      // Fuehrende soll warten), nur schieben nicht.
      // v1.1.39 GEMELDET: "Bei gelber Flagge fahren manche NPCs schneller als mein Auto, dabei sollten
      // alle gleich schnell fahren." Die Staffel schob den Letzten auch unter Gelb um bis zu 10 % an -
      // unter Gelb gibt es keinen Ersten und Letzten, nur das Gelb-Tempo.
      // v1.1.41: auch in der Einfuehrungsrunde - dort rollen alle im selben Tempo (bestellt: gleich schnell).
      // v1.2.5 GEMELDET: "MAX-NPC kann auf der Geraden eine schnellere Beschleunigung haben - auf vier Geraden war die
      // Geschwindigkeit nicht viel hoeher." Fuehrt ein MAX-NPC, bremste ihn die Staffel um 10 %. Auf Geraden nicht mehr.
      const staffel = (underYellow || raceFormationLap || (ghostIstMax(car) && tight === 0)) ? 1 : ghostFeldStaffel(car);
      // v1.1.37: auch die Staffel schiebt vor und in der Haarnadel nicht mehr an (bremsen darf sie).
      target *= (spice.haeltAbstand || vorHaarnadel) ? Math.min(1, staffel) : staffel;

      // ---- Regen und die aufgezogenen Reifen kosten Tempo -----------------------------
      //
      // Hier stand `if (weather === 'rain') target *= GHOST_REGEN_TEMPO` - ein Schalter mit
      // einer gewaehlten Zahl, weil ein Ghost kein Reifenmodell hatte. Jetzt hat er eines,
      // und die Zahl kommt aus derselben Tabelle wie beim Spieler; die Ableitung steht bei
      // REIFEN_GRIFF. Die zwei bekannten Faelle bleiben dabei bitgleich.
      //
      // Ausdruecklich MULTIPLIKATIV zum Kurvenabzug und nicht als zweiter Deckel: nass ist
      // eine Kurve langsamer als trocken, und beides zusammen ist mehr als jedes einzeln.
      target *= ghostReifenTempo(car);
      // v1.8.105: leerer Tank (bis zur Leseschwelle) und abgefahrene Reifen in Kurven (90a-npc-verbrauch.js).
      target = npcVerbrauchTempo(car, target, tight > 0, dt);
      // Erfolgsballast der Meisterschaft (73-meisterschaft.js): ein beim Rennstart gesetzter Faktor, hier nur
      // die Multiplikation. Nicht unter Gelb - dort fahren alle gleich schnell.
      if (!underYellow) target *= car.ballastTempo || 1;
      // Zufallsevents (v1.3.88): Gelb im Sektor hoechstens Gelb-Tempo, Oel 60 %. Ohne Event ein Vergleich.
      if (zevAktiv !== null && car.role !== 'safetycar') target = zevNpcTempo(car, target);
      // Einfuehrungsrunde: alle rollen im Formationstempo, was ihr eigener Regler auch
      // sagt. Das ist NICHT das Boxentempo - siehe formationPace(): darunter liest das Auto
      // die Bahn nicht mehr.
      // v1.7.4 GEMELDET: "Fliegender Start: vorher etwas langsamer fahren und mit ordentlich Abstand. In der Einfuehrungsrunde
      // wird wie wild ueberholt und dann ploetzlich fahren Autos sehr langsam." Bisher: Formationstempo nur als Deckel ueber
      // dem Kurvenabzug (in Kurven ploetzlich langsam, auf Geraden holten alle auf) und kein Abstand. Jetzt EIN ruhiges
      // Tempo (GHOST_FORMATION_ANTEIL des Formationstempos), ohne Kurvenabzug (die Haarnadel-Obergrenze gilt unten
      // weiter), mal Abstand zum Vordermann wie unter Gelb (gelbAbstandFaktor), nie unter der Leseschwelle.
      if (raceFormationLap) target = Math.max(GHOST_READ_MIN, formationPace() * GHOST_FORMATION_ANTEIL * gelbAbstandFaktor(car));
      // Automatische Aufstellung (v0.9.22): im Formationstempo bis zum eigenen Startplatz.
      if (g.aufstellZiel !== undefined && g.aufstellZiel !== null) {
        // v1.0.33: die Fahrt nach dem Ziel hat ihre eigene Zeitgrenze (ohne aufstellenTimer).
        if (g.aufstellBis && now > g.aufstellBis && !g.randHalt) {
          log(garageLabel(car) + ': Startplatz nicht gefunden, haelt an.', 'info');
          stopGhost(car);
          return;
        }
        // v1.0.31: bis zu seinem Zeitpunkt wartet das Auto (aufstellAb, gestaffelt je 1 s).
        // v1.1.38 GEMELDET: "Automatische Aufstellung nach dem Rennen bei Schwierigkeit langsam (45 %)
        // klappt auch in den ersten beiden Reihen nicht. Das Grund-Tempo sollte sich hier nicht auf das
        // Aufstellen auswirken." Bis dahin galt min(Renntempo, Aufstelltempo): sobald Stufe, Staffel,
        // Reifen oder Abstandhalten das Renntempo unter das Aufstelltempo drueckten, rollte ein langsamer
        // NPC langsamer an seinen Platz - und die Aufnahme setzte bei anderem Tempo ein. Jetzt allein das
        // Aufstelltempo; nur das Abstandhalten zum Vordermann darf es senken (sonst Auffahren in der Schlange).
        // v1.1.39 GEMELDET: "Ausserdem prescht das Safety Car vor und rammt alle weg - die Autos sollten
        // unbedingt alle gleich schnell fahren." Seine Wuerze ist fest 1 (es ueberholt nie), also hielt es
        // auch keinen Abstand. Jetzt der Abstandhalter von Gelb (gelbAbstandFaktor) - und unten greifen
        // waehrend der Aufstellung weder sein Mindesttempo noch sein Heimweg-Tempo.
        const abstand = car.role === 'safetycar' ? gelbAbstandFaktor(car)
          : (spice.haeltAbstand ? Math.min(1, spice.factor) : 1);
        // v1.1.45: ein Boden in der Schlange - hinter einem einparkenden Auto fiel das Tempo sonst unter die
        // Lesegrenze, das Auto meldete 0x00 und wurde als "Bahn verlassen" abgestellt.
        target = g.aufstellAb && now < g.aufstellAb ? 0
          : Math.max(aufstellTempo(car) * abstand, Math.min(aufstellTempo(car), AUFSTELL_BODEN));
        aufstellenPruefen(car);
      }
      // ---- STARTREAKTION UND VORSICHT IN DER ERSTEN KURVE ---------------------------
      //
      // Begruendung und Zahlen stehen bei GHOST_START_REAKTION_MS. Es steht NEBEN der
      // Einfuehrungsrunde, weil es dieselbe Art Griff ist - eine Obergrenze in der
      // Startphase - und vor der Anfahrrampe, die ihre eigene Aufgabe hat.
      // STARTVERSATZ JE REIHE (v0.9.5): Reihe 1 (Platz 1/2) sofort, jede weitere ghostCfg.staffelMs
      // spaeter. Unabhaengig von der Startreaktion und vor ihr - beide addieren sich.
      // v0.9.55: AB GRUEN gezaehlt (raceGreenAt), nicht ab der ersten Bewegung des Fahrers
      // (raceStartedAt) - die steht bei Gruen noch auf null, die Staffel wirkte also nicht,
      // und wenn der Fahrer dann losfuhr, wurden schon rollende hintere Reihen gestoppt.
      const reihenWarten = raceGreenAt && car.role !== 'online' ? ghostStaffelMs(car) : 0;
      if (reihenWarten && now - raceGreenAt < reihenWarten) target = 0;
      if (ghostCfg.wuerzeStart && raceGreenAt && g.startReaktion && car.role !== 'online') {
        const seitGruen = now - raceGreenAt;
        if (seitGruen < g.startReaktion) target = 0;
        else if (seitGruen < g.startReaktion + GHOST_START_VORSICHT_MS) {
          target *= GHOST_START_VORSICHT;
        }
      }

      // ---- Die Anfahrrampe, MIT BODEN ------------------------------------------------
      //
      // Sie greift nur nach einem Entparken und laeuft von selbst aus. Neu ist ihr Boden,
      // und er ist nicht gewaehlt, sondern abgeleitet:
      //
      // Der Regler ghost-speed beginnt bei 0,35 und nicht tiefer, und die Begruendung steht
      // seit jeher daneben - darunter faehrt das Auto so langsam, dass es die GEDRUCKTE
      // STRECKE nicht mehr zuverlaessig liest. Genau das braucht ein zurueckgestelltes Auto
      // aber: es muss lesen, um zu merken, dass es wieder auf der Bahn ist.
      //
      // Eine Rampe, die bei 0 beginnt, haelt es also fuer die erste Sekunde unter der
      // Leseschwelle - und in dieser Sekunde faellt die Abgangsbestaetigung (900 ms). Das
      // ist der gemeldete Fehler, und er war nicht die Gnade allein: ohne Boden waere das
      // Auto auch mit Gnade drei Sekunden lang zu langsam zum Lesen gewesen und danach
      // sofort wieder gestanden.
      //
      // Der Boden ueberschreitet das Ziel nie: ist das Ziel selbst niedriger als die
      // Leseschwelle, gilt das Ziel. Sonst waere die Rampe eine Beschleunigung ueber den
      // Wunsch hinaus.
      if (g.unparkAt) {
        const seit = now - g.unparkAt;
        if (seit >= GHOST_UNPARK_RAMP_MS) {
          g.unparkAt = 0;
        } else {
          const rampe = seit / GHOST_UNPARK_RAMP_MS;
          target = Math.max(target * rampe, Math.min(target, GHOST_LESE_TEMPO));
        }
      }

      // ---- DER BOXENSTOPP UEBERSCHREIBT DAS ZIEL ------------------------------------
      //
      // NACH allen Abschlaegen und NACH der Anfahrrampe: ein Halt ist keine Drosselung, die
      // sich mit Kurvenabzug und Staffel verrechnen laesst, sondern eine Ansage. Vor der
      // Rampe zu stehen waere falsch - die Rampe ist genau das, was den Ghost nach dem Stopp
      // wieder hochfaehrt.
      // v1.0.21: der Challenger folgt seiner Spur oder dir (90d-challenger.js).
      // v1.0.28: jeder NPC mit Challenger-Auftrag (Time Attack), nicht mehr eine eigene Rolle.
      if (g.challenger && typeof challengerZiel === 'function') target = challengerZiel(car, target, spice);
      // v2.1.35: was bremst oder schiebt gerade? Fuer die Teilzeit bei freier Fahrt (90a2-npc-ueberholplan.js).
      ghostHebelNotieren(car, target, (vorHaarnadel ? Math.min(1, spice.stoer || 1) : spice.stoer || 1) * reiheF, dt);
      target = ghostFahrBoden(car, target, now);
      // v2.0.58: Ausfahrrampe aus der Carrera Hybrid Boxengasse NACH ghostFahrBoden (sonst hebt der Fahrboden
      // den Deckel wieder an!) — startet sanft bei 0,32 (in 0x0F <= 0,34) gegen Firmware-Ausschuss.
      if (g.boxExitBis) {
        if (now >= g.boxExitBis) {
          g.boxExitBis = 0;
        } else {
          const pBx = Math.max(0, Math.min(1, 1 - (g.boxExitBis - now) / PIT_BOX_EXIT_NPC_MS));
          boxExitDeckel = PIT_BOX_EXIT_NPC_MIN + (1 - PIT_BOX_EXIT_NPC_MIN) * pBx;
          if (car.tileCode === CODE_BOX_BUCHT || car.tileCode === CODE_PIT) {
            boxExitDeckel = Math.min(boxExitDeckel, 0.34);
          }
          target = Math.min(target, boxExitDeckel);
        }
      }
      // v1.0.37: das Safety Car bleibt unter Gelb nie stehen (SC_MIN_TEMPO).
      const scAufstellung = car.role === 'safetycar' && g.aufstellZiel !== undefined && g.aufstellZiel !== null;
      // v1.1.41: unter Gelb dieselben Grenzen wie das Feld - Mindesttempo 0,37 und Haarnadel-Obergrenze 0,35
      // (autopilotGelbGrenzen; vorher hob SC_MIN_TEMPO es auch in der Haarnadel auf 0,37).
      if (car.role === 'safetycar' && flagState !== 'green' && !g.randHalt && !scAufstellung) target = autopilotGelbGrenzen(car, target);
      // Heimweg nach Gruen (Safety Car neben der Strecke): Hoechsttempo einstellbar (scHeimTempo, Vorgabe 100 %).
      const scVorlaufRand = g.randHalt && g.randHalt.nominal && g.randHalt.phase === 'rand' && g.randHalt.tempoAb && g.scRest > g.randHalt.tempoAb;
      if (car.role === 'safetycar' && !scAufstellung && ((g.scHeim && !g.randHalt) || scVorlaufRand)) target = Math.max(SC_EINFAHRT_MIN, Math.min(target, scHeimTempo()));
      target = ghostHaarnadelDeckel(car, target, Math.max(tight, here));
      if (ortOk !== false && !underYellow && !raceFormationLap) target = ghostWeitDeckel(car, target);   // v1.7.4
      // v1.8.151 BESTELLT: "drivatare: npcs schaffen nicht die zielzeiten, bitte pruefen". Der Drivatar-Faktor nach allen
      // Deckeln, begrenzt auf das MAX-Profil an dieser Stelle (schneller kann das Auto nicht sicher) und den Fahrboden.
      if (dvF !== 1 && typeof dvZielTempo === 'function') target = dvZielTempo(car, target, dvF);
      // v1.8.166: Geschlossener Temporegler fuer physische Online-Gegner (97e-echt-online.js), gedeckelt durch das sichere Profil.
      if (car.role === 'online' && typeof eoZielTempo === 'function') target = eoZielTempo(car, target, Math.max(tight, here), here, now);
      const pz = pitZiel(car);
      if (pz !== null) {
        // Anfahrt neben der Strecke: das Einfahrtstempo ist eine OBERGRENZE, und in Kurven gilt dieselbe
        // Kurvendrosselung wie in der Gelbphase (autopilotKurvenFaktor: Kachel unter dem Auto und Vorausblick,
        // Haarnadel zwei Kacheln vorher). Vorher galt pz fest, auch durch Kurven - dort fuhr das Safety Car
        // beim Heimweg schneller als in der Gelbphase. Untergrenze SC_MIN_TEMPO, damit es nie stehen bleibt.
        if (g.randHalt && g.randHalt.nominal && g.randHalt.phase === 'rand') {
          const kf = typeof autopilotKurvenFaktor === 'function' ? autopilotKurvenFaktor(car) : 1;
          // v1.1.3: Boden ist der Reglerboden (SC_EINFAHRT_MIN), nicht mehr SC_MIN_TEMPO (jetzt 0,37
          // unter Gelb) - sonst waere das am Tisch abgestimmte Einfahrtstempo wirkungslos.
          target = Math.max(SC_EINFAHRT_MIN, Math.min(target, pz * kf));
        } else target = pz;
      }
      const v = Math.abs(e.state.speedKmh) / cfg.topSpeedKmh;
      // DAS dt VON OBEN, und das ist eine Berichtigung. Hier stand
      //
      //     const dtG = Math.max(0.01, Math.min(0.5, (now - (g.lastTick || now)) / 1000));
      //     g.lastTick = now;
      //
      // und g.lastTick war am Anfang derselben Funktion schon auf now gesetzt worden. Die
      // Differenz war also immer genau NULL, und dtG fiel auf seinen Boden von 0,01 s.
      //
      // Folge: die Ratenbegrenzung des Tempo-Reglers lief bei 45-ms-Takten 4,5-fach zu
      // langsam. GHOST_SLEW_GAS = 1,6 je Sekunde sollte "voll durchtreten in 0,6 s" heissen
      // und hiess 2,8 s; die Bremse 0,25 s und hiess 1,1 s. Damit konnte der Ghost einem
      // Zielwechsel an einer Kachelgrenze gar nicht folgen - eine Kachel dauert bei diesen
      // Tempi etwa 700 ms. Genau das war "Kurvengeschwindigkeit drosseln geht nicht so gut":
      // die LOGIK war richtig (Ziel gemessen 35 % Gerade, 22,7 % Kurve, 10,5 % Haarnadel),
      // nur kam das Gas nie dort an.
      //
      // Ein zweiter Zeitgeber in derselben Funktion ist die Ursache. Jetzt gibt es einen.
      const dtG = Math.max(0.01, dt);
      // Herausgegeben fuer den Prueflauf: das ZIEL ist, was die Kurvenlogik entscheidet. Das
      // erreichte Tempo haengt zusaetzlich an der Physik, und ein Prueflauf mit kuenstlicher
      // Kacheluhr verfaelscht es - dann prueft man seinen Prueflauf.
      g.lastTarget = target;
      const st2 = ghostSpeedControl(g, target, v, dtG);
      g.lastFF = g.iTerm || 0;
      throttle = st2.throttle;
      brake = st2.brake;
      // VORSTEUERUNG aus dem Bremsprofil der Linie. Das Profil weiss, dass eine Kurve kommt,
      // BEVOR der Regler eine Abweichung sieht - genau das ist der Unterschied zwischen
      // Bremsen und Hinterherbremsen.
      //
      // Sie ist ausdruecklich ein BODEN auf dem Bremsbefehl und kein zweiter Regler. Ein
      // zweiter Regler auf derselben Groesse arbeitet gegen den ersten; Vorsteuerung plus
      // Rueckfuehrung ist EIN Regler mit zwei Eingaengen, und das ist die uebliche Bauform.
      //
      // Sie greift nur, wo es ein Bremsprofil gibt, also mit gelernter oder gebauter
      // Strecke - deshalb traegt die Kurvendrosselung ihr WIP-Zeichen.
      // ---- UND NUR, WENN DAS AUTO ZU SCHNELL IST -------------------------------------
      //
      // bd sagt "vor dir steigt die Kruemmung". Ob daraus ein Bremsbefehl folgt, entscheidet
      // erst der Vergleich mit dem Ziel - und das Ziel enthaelt den Abzug aus DEMSELBEN bd
      // schon (abzugProfil weiter oben). Ohne den Vergleich bremst die Vorsteuerung auch ein
      // Auto, das noch gar nicht faehrt.
      //
      // GEMESSEN an SR3GLR2GR2G2 aus dem Stand, Takt fuer Takt:
      //
      //     Takt   Gas     Bremse   km/h
      //       0    0,072   0        0,0014
      //       4    0,360   0,0171   0,0234     Bremse noch unter 0,02
      //       5    0       0,0208   0,0230     Schwelle ueberschritten, Gas weg
      //      13    0       0,0267   0,0189     und es kommt nicht wieder
      //
      // Die Vorsteuerung ist hier bd * curveSlow * 1,5 = 0,0736 * 0,2 * 1,5 = 0,0221 und
      // liegt damit GENAU auf der Schwelle von 0,02, unter der die Zeile "nicht gleichzeitig
      // Gas und Bremse" das Gas ganz wegnimmt. Bis v0.5.37 blieb sie darunter, weil
      // brakeProfile seinen kMax auf dem verdoppelten Schlusspunkt einer geschlossenen Runde
      // fand (0,6999 statt 0,0581) und deshalb jeden Bremsbedarf elffach zu klein machte.
      // Die Berichtigung machte die Zahlen richtig, und die richtigen Zahlen kippten die
      // Schwelle - gemeldet als "alle Ghosts bleiben am Anfang haengen".
      //
      // DIE SCHWELLE ANZUHEBEN WAERE DIE FALSCHE ANTWORT: sie stand nur zufaellig richtig,
      // und der naechste richtige Bremsbedarf kippt sie wieder. Falsch ist, ein Auto unter
      // seinem Ziel zu bremsen, und das ist von jeder Schwelle unabhaengig.
      //
      // GHOST_DEADBAND ist der Abstand, den der Regler selbst fuer "nah genug" haelt. Ein
      // eigener zweiter Wert waere ein zweiter Ort fuer dieselbe Frage - und beim Anfahren
      // aus dem Stand ist der Abstand ohnehin riesig (Ziel 0,36 gegen v = 0,006).
      const zuSchnell = v > target + GHOST_DEADBAND;
      if (bd !== null && bd > 0 && zuSchnell) {
        brake = Math.max(brake, Math.min(1, bd * ghostCfg.curveSlow * 1.5));
        if (brake > 0.02) throttle = 0;   // nicht gleichzeitig Gas und Bremse
        g.lastBrake = brake;
        g.lastThrottle = throttle;
      }

      // ---- DER BOXENSTOPP BREMST VOLL, AM REGLER VORBEI ---------------------------
      //
      // Bestellt ist ein ABRUPTES Stehenbleiben. Der Tempo-Regler kann das nicht: er ist
      // ein PI-Glied mit rund 0,46 s Zeitkonstante und erreicht ein Ziel von null nur
      // asymptotisch. Genau daran ist die erste Fassung dieses Boxenstopps haengen
      // geblieben - die Haltephase wartete auf eine Schwelle, die nie kam.
      //
      // ALS LETZTES vor dem Lenken, damit kein Zweig darunter es noch aufweicht. Und Gas
      // ausdruecklich auf null: Gas und Bremse zugleich waere ein Byte, das das Auto nicht
      // versteht.
      const pb = pitBremse(car);
      if (pb !== null) {
        brake = pb;
        throttle = 0;
        g.lastBrake = brake;
        g.lastThrottle = throttle;
      }

      // ---- steering ----
      // In guard-rail mode the CAR steers itself. Comparing the two halves of the 20.08
      // capture - before and after bit 5 came on at 37.8 s - the time spent off the track
      // fell from 18.2 % to 3.1 % (130 of 713 notifies against 17 of 547), and departures
      // from one every 2.9 s to one every 9.8 s. All three departures under guard rail
      // happened at close to full lock (mean |steer| 119.7 of 127), none with no steering
      // at all. So a ghost sends zero steering and lets the car do the work; the layout goes
      // to the car as a lookahead instead of into a steering command here.
      // The transition counts behind the percentages are small (n=8 and n=3) and are not
      // load-bearing; the six-fold difference in time off track rests on 1260 notifies.
      // The offset against ramming stays available, because two cars on one line still
      // collide; it is a small nudge on top of zero, not a control loop.
      // Warming the tyres on the formation lap: a slow weave, phase-shifted per car so the
      // field does not swing as one block. Purely cosmetic — the car holds the track by
      // itself in guard-rail mode, so this is a small offset on top of zero, not steering.
      // ZWEIERKOLONNE plus Schlaengeln, aus formationOffset() - derselbe Satz, den seit
      // v0.4.54 auch das Auto des Fahrers benutzt. Zwei benachbarte Startplaetze gehen auf
      // entgegengesetzte Seiten, also Pole links, Zweiter rechts, Dritter links.
      //
      // Auf die Bahn stellen muss man von Hand - das kann die App nicht -, aber wer fahrend
      // nebeneinander liegt, ist damit gesagt.
      if (raceFormationLap) weave = formationOffset(g, g.gridPos, now);
      else if (g.aufstellZiel !== undefined && g.aufstellZiel !== null) {
        // v1.1.3: Mittelgasse - genau mittig bis zum eigenen Haltepunkt (dort lenkt der Impuls).
        weave = 0;
      }
      if (ghostCfg.railMode) {
        // Zero steering plus the anti-ramming offset. There is no lateral feedback to close
        // a loop with, so this is deliberately the conservative choice rather than a guess.
        //
        // Und jetzt ist sie umgesetzt: die vorwaerts gesteuerte Linie aus Kachelindex und
        // Phase (ghostLineOffset). Genau das Verfahren, das die Original-App nachweislich
        // benutzt - 85 Prozent der Lenkvarianz ihrer eigenen Ghosts erklaeren sich daraus,
        // 55 Prozent beim zweiten Auto. Der Regler steht standardmaessig auf 35 Prozent und
        // auf 0 verhaelt sich der Ghost wie vorher.
        // Bei einer Attacke die ANDERE Seite fahren, nicht die Ideallinie - sonst klebt
        // der Verfolger auf derselben Spur und kommt nie vorbei.
        // Mittig fahren unter Gelb: keine Ideallinie, kein Ausweichen. Das ist der Sinn
        // der Phase - eine vorhersagbare Spur, damit man ein Auto von Hand dazwischen
        // stellen kann.
        // Drei Quellen fuer den Querversatz, und sie sind bewusst an VERSCHIEDENEN Reglern:
        //
        //   Ideallinie   ghostCfg.line     - wo man faehrt, wenn nichts los ist
        //   Ueberholen   ghostCfg.lateral  - Angreifer zur Seite, Vorausfahrender zur andern
        //   eigene Spur  ghostCfg.lanes    - die feste Linie dieses Autos
        //
        // Vorher hing der Seitenversatz des Angreifers an ghostCfg.line. Stand die Ideallinie
        // auf 0, fuhr er ohne Versatz in den Vorausfahrenden - der Regler fuer "Querablage
        // gegen Rammen" konnte daran nichts aendern, obwohl er genau dafuer da ist.
        const weiche = (!underYellow && g.yieldUntil && now < g.yieldUntil)
          ? (g.yieldSide || 0) : 0;
        // SPURDISZIPLIN: auf der Geraden zaehlt die eigene Spur, in der Kurve die Ideallinie.
        // Vorher waren beide fest addiert, also galt auf der Geraden dieselbe Mischung wie im
        // Bogen - und dann faehrt das Feld ueberall dieselbe Linie.
        //
        // Die Spur bleibt in der Kurve zur HAELFTE stehen und nicht bei null: alle auf
        // denselben Scheitel zu schicken waere realistisch und wuerde sie zusammenfuehren -
        // und Beruehrungen sind hier nicht zurueckzuregeln, weil keine Querlage gemeldet wird.
        const mix = g.kurveMix || 0;
        const spurGewicht = ghostSpurGewicht(mix);
        const linieGewicht = ghostLinieGewicht(mix);
        // UEBERKREUZBLENDE zwischen Ueberholversatz und Linie statt einer harten Umschaltung:
        // beim Einordnen faehrt der Versatz zurueck, und ein "attack ? A : B" wuerde am Ende
        // sprunghaft auf die Linie zurueckfallen.
        // DER BOXENSTOPP HAT VORRANG, wie die gelbe Flagge einen Zeilenumbruch weiter. Waehrend
        // eines Stopps gibt es keine Linie, keine Wuerze und keine Spur - nur den Rand.
        // v1.0.31: im Paar ersetzt die Seite die Linie wie ein Boxenstopp (ghostPaarQuer).
        const pqBox0 = pitQuer(car);
        // v1.3.88: Truemmer (Zufallsevents) auf dem naechsten Teil: auf die freie Seite, wie beim
        // Ueberholen voll aussen, und nicht bremsen. Nach dem Boxenstopp, vor allem anderen.
        const pqBox = pqBox0 !== null ? pqBox0 : zevAusweichQuer(car);
        const pqSc = pqBox === null ? scVorbeiQuer(car) : null;     // v1.0.32
        // v1.0.37: Anfahrt zum Startplatz mittig (Querlage 0), siehe aufstellenPruefen.
        // v1.0.37: Anfahrt zum Startplatz mittig (Querlage 0); seit v1.1.19 bis zum Platz, dann der Impuls (aufstellenPruefen).
        const pqAuf = (g.aufstellZiel !== undefined && g.aufstellZiel !== null) ? 0 : null;
        const pqEo = (car.role === 'online' && typeof eoRandQuer === 'function') ? eoRandQuer(car) : null;
        const pqRw = rwQuer(car, now);                                  // Rueckweg mit Lenkung: zur Innenseite
        const pq = pqEo !== null ? pqEo : pqRw !== null ? pqRw : pqBox !== null ? pqBox : pqSc !== null ? pqSc : pqAuf !== null ? pqAuf : ghostPaarQuer(car);
        // ====================================================================================
        // BEIM UEBERHOLEN GILT EIN 2-STUFEN-MODELL
        // ====================================================================================
        //
        // GEMELDET: "Beim Ueberholen auf ein 2-stufiges Modell (nur die beiden aeusseren
        // Spuren benutzen) ausweichen - das hat diesmal gar nicht geklappt und die Autos
        // haben sich ewig gegenseitig angeschoben."
        //
        // ---- WARUM SIE SICH GESCHOBEN HABEN, und es steht in der Zeile darunter -------
        //
        // Die alte Summe addierte DREI Beitraege: den Versatz des Angreifers, die
        // Ideallinie und das Ausweichen des Vorausfahrenden. Fuer den Angreifer ging das
        // auf - anteilA ist 1, die Linie fiel heraus. Fuer den VORAUSFAHRENDEN nicht: er
        // greift nicht an, sein anteilA ist 0, also stand seine Ideallinie mit VOLLEM
        // Gewicht neben dem Ausweichen.
        //
        // Und seit v0.5.54 steht die Ideallinie auf 200 Prozent und die 3-Stufen-Linie haelt
        // eine ganze Spur. Sagt sie "aussen an der naechsten Kurve = rechts" und das
        // Ausweichen "nach links", heben sie sich auf - und beide Autos bleiben auf
        // derselben Spur und schieben, bis SPICE_PASS_MAX_MS ablaeuft. Genau die gemeldete
        // Beobachtung, und sie ist eine Folge der neuen Vorgaben und nicht ihr Zufall.
        //
        // ---- ALSO ENTSCHEIDET WAEHREND EINES MANOEVERS DAS MANOEVER -------------------
        //
        // Zwei Stufen, ein Auto je Stufe: der Angreifer auf seine Seite, der
        // Vorausfahrende auf die andere, beide voll aussen. Die Ideallinie entscheidet
        // dort NICHT mit - nicht abgeschwaecht, sondern gar nicht. Das ist der Unterschied
        // zwischen "die Linie wird ueberstimmt" (was sie manchmal nicht wird) und "die
        // Linie ist nicht zustaendig".
        //
        // VOLLER AUSSCHLAG UND NICHT lateral * GHOST_PASS_STEER: Byte 7 kann nicht mehr als
        // den Anschlag, und der Nutzer hat den seitlichen Versatz schon auf 200 Prozent
        // gestellt mit dem Vermerk "aber selbst das reichte nicht". Es reichte nicht, weil
        // die Linie dagegenstand - nicht, weil der Versatz zu klein war. Mehr als 1,0 gibt
        // es nicht, also ist 1,0 die Antwort.
        //
        // Die MITTLERE Spur bleibt in diesem Zustand ungenutzt, und das ist der Sinn: zwei
        // Autos, die sich auf 25 cm begegnen, brauchen beide Haelften. Eine Mitte, auf die
        // eines von beiden ausweichen kann, ist eine Mitte, auf der sie sich treffen.
        const passSeite = (spice.attack || 0) !== 0 ? Math.sign(spice.attack)
                        : (weiche !== 0 ? Math.sign(weiche) : 0);
        const paar = pq === null && !underYellow && passSeite === 0 ? ghostPaarKurve(car) : null;
        // v0.9.74: Nebeneinander (g.bias wurde von ghostAssignBias gesetzt) soll die
        // SEITENZUTEILUNG gewinnen, nicht die Ideallinie. GEMELDET: "die Autos schieben sich
        // an, wenn sie nah beieinander sind." Die Ideallinie steht seit v0.5.54 auf 200 %
        // und kann den seitlichen Versatz (bias) wieder auslöschen - beide Autos landen auf
        // derselben Linie und schieben. Waehrend einer Gruppe wird die Linie deshalb auf
        // einen kleinen Rest gefahren, damit der Versatz die Seite bestimmt.
        const linieNah = (g.bias !== 0) ? 0.15 : 1;
        const quer = pq !== null ? pq
          : underYellow ? 0
          : passSeite !== 0 ? passSeite * passAussen()
          : paar !== null ? paar * GHOST_LINE_STEER
          : ghostLineOffset(car) * ghostCfg.line * GHOST_LINE_STEER * linieGewicht * linieNah;
        // BESTELLT (diese Runde): "querlage bei boxenstopps klappt nicht, die autos
        // bleiben mitten auf der strecke stehen." Der Kommentar zwei Absaetze ueber pq
        // sagt es schon: "waehrend eines Stopps gibt es keine Linie, keine Wuerze und
        // keine Spur - nur den Rand" - aber quer OBEN wurde zwar korrekt auf pq gesetzt,
        // die Summe hier addierte Spur/Ueberhol-Bias/Verbremser-Fehler trotzdem noch
        // OBENDRAUF und zog das Auto von seinem Randwert wieder Richtung Mitte. Jetzt
        // haelt ein Boxenstopp (pq !== null) exakt den Randwert, ohne Zusatz.
        const querRohSumme = car.role === 'reinig' ? reinigQuer(car) : pq !== null ? quer : (quer
              + g.bias * ghostCfg.lateral * 0.25
              + (paar !== null ? 0 : ghostLane(car) * ghostCfg.lanes * GHOST_LANE_STEER * spurGewicht));
        // ---- QUERTRAEGHEIT: eine RATENBEGRENZUNG und kein Tiefpass ------------------
        //
        // Der Unterschied ist wichtig. Ein Tiefpass (neu = alt + (soll-alt) * k) naehert sich
        // dem Sollwert asymptotisch: er kommt nie ganz an, und wie schnell er sich bewegt,
        // haengt davon ab, WIE WEIT er weg ist. Eine Ratenbegrenzung hat eine feste
        // Hoechstgeschwindigkeit und erreicht den Sollwert exakt - das ist, was ein Servo
        // und ein Reifen tun, und es ist die Groesse, die man in cm/s angeben kann.
        //
        // Auf der Ideallinie selbst wirkt sie fast nicht: die aendert sich ueber eine Kachel
        // hinweg langsam. Sie greift genau dort, wo es gemeldet wurde - am Kacheltypwechsel,
        // am Beginn und Ende einer Attacke, und wenn die Ortung sich neu ausrichtet.
        //
        // ---- UND SIE GILT NUR IN FAHRT, wie bestellt -----------------------------------
        //
        // GEMELDET: "Autos koennen nicht quer hin und herrutschen [...] auch nur die
        // Querlage wechseln, wenn sie sich vorwaerts bewegen." Vorher haengte querMax
        // ausschliesslich an ghostCfg.querTempo und dt - ein Auto bei 0 km/h wechselte die
        // Querlage genauso schnell wie eines bei Vollgas, die volle Bahnbreite in 250 ms,
        // ohne sich vom Fleck zu bewegen.
        //
        // Der Code kannte die Regel schon, nur nicht HIER: der Kommentar bei PIT_RAND_MS
        // sagt "die Querbewegung an den Rand braucht [...] Fahrt: ein stehendes Auto bewegt
        // sich nicht zur Seite, egal was im Lenkbyte steht" - umgesetzt aber nur als
        // ZEITPHASE vor dem Ausweichen, nicht im Querzweig selbst. Ein Auto, das aus einem
        // anderen Grund steht (Start, Vollbremsung, wartend hinter einem anderen), war davon
        // nicht erfasst.
        //
        // PHYSIKALISCH RICHTIG: ein Auto verschiebt sich quer, WEIL es vorwaerts faehrt und
        // die Raeder schraeg stehen - die Rate ist proportional zum Tempo, mit einer
        // Nullstelle bei Stillstand.
        //
        // AB GHOST_READ_MIN (0,35 - derselben Leseschwelle, unter der das Auto die Bahn
        // nicht mehr zuverlaessig liest, siehe dort) GILT DIE VOLLE RATE WIE BISHER. Jede
        // Messung zu querTempo (siehe der Kommentar dort: "bei halbem Gas ... dauert eine
        // halbe Kachel rund 0,63 s") ist an einem FAHRENDEN Auto entstanden - diese Kopplung
        // aendert an keiner davon etwas, sie greift nur unterhalb der Geschwindigkeit, bei
        // der ohnehin schon nichts mehr zuverlaessig funktioniert. `v` ist oben schon
        // berechnet (fuer den Tempo-Regler) und muss hier nicht neu gelesen werden.
        const tempoAnteil = Math.min(1, v / GHOST_READ_MIN);
        const querMax = Math.max(0, ghostCfg.querTempo) * dt * tempoAnteil;
        const querAlt = g.querIst === undefined ? querRohSumme : g.querIst;
        const querDiff = querRohSumme - querAlt;
        g.querIst = (Math.abs(querDiff) <= querMax || pitRandSofort(car))   // v1.7.76: Querlagen-Box ohne Traegheit
          ? querRohSumme
          : querAlt + Math.sign(querDiff) * querMax;
        steer = g.querIst;
        // FUER DIE KARTE. Im Leitplanken-Modus IST diese Summe die Querlage, die die App
        // will - sie besteht ausschliesslich aus Versaetzen quer zur Bahn und enthaelt
        // keinen Lenkwinkel. Im Rueckfallzweig darunter waere dieselbe Zeile falsch: dort
        // beginnt steer mit dir * GHOST_STEER_CURVE, also mit einem WINKEL.
        //
        // Und es bleibt eine ANFORDERUNG: das Auto meldet seine Querlage nicht. Traege
        // nachgefuehrt, damit der Punkt auf der Karte nicht zittert.
        // AUF DEN BEREICH DES BEFEHLS GEKLEMMT. Die Summe aus Linie, Ausweichversatz und
        // Spur kann ueber 1 hinauslaufen - gemessen 1,16 bei Ideallinie 100 Prozent und
        // seitlichem Versatz 80 Prozent. Byte 7 kann das nicht: buildCommandPacket() klemmt
        // auf +/-127. Eine aufgeschriebene Anforderung, die groesser ist als das, was das
        // Auto bekommen kann, ist keine Anforderung, sondern eine Zwischensumme - und die
        // Karte hat sie als Querlage gezeichnet und jeden Punkt auf den Randstein gesetzt.
        // ---- DIE GARANTIE: AUF DER BOXENKACHEL NIEMAND NACH RECHTS -------------------
        //
        // Das Ausweichen ueber yieldSide ist die weiche Haelfte - es hat 0,64 Autoritaet
        // gegen die 0,55 der Linie, gewinnt also meistens, aber nicht sicher. Diese Klemme
        // ist die Zusage. Sie steht NACH der Ratenbegrenzung, damit sie nicht wegen der
        // Traegheit einen Takt zu spaet greift.
        if (pitSperreRechts(car)) steer = Math.min(steer, 0);
        if (pitBoxengasseMeiden(car)) steer = Math.min(steer, -0.15);
        const querRoh = Math.max(-1, Math.min(1, steer));
        // ---- DER NACHLAUF IST JETZT EINE ZEITKONSTANTE UND KEIN TAKTBRUCHTEIL ---------
        //
        // Hier stand ein fester Faktor 0,25 JE AUFRUF - richtig fuer den echten Sendetakt
        // (CONTROL_SEND_INTERVAL_MS = 45 ms), aber in der Simulation falsch: dort ruft
        // simTeilschritt() diese Funktion mit Schritten bis 60 ms auf, und ein fester Faktor
        // je Aufruf haengt dann an der SCHRITTWEITE statt an der ZEIT - bei laengeren
        // Schritten kam derselbe Bruchteil des Rests je Aufruf heraus, obwohl mehr Zeit
        // vergangen war, also mehr haette nachlaufen muessen.
        //
        // 1 - 0,75^(dt / Sendetakt) ist dieselbe Zerfallskurve, nur nach der WIRKLICH
        // vergangenen Zeit statt nach der Zahl der Aufrufe gerechnet: bei dt = Sendetakt
        // kommt exakt 0,25 heraus wie bisher, bei jeder anderen Schrittweite die dazu
        // konsistente Fortsetzung derselben Kurve.
        //
        // ---- UND AUCH DIESER NACHLAUF GILT NUR IN FAHRT ------------------------------
        //
        // GEMESSEN, und es ist der eigentliche Fund hinter der Meldung: g.querIst allein
        // zu bremsen (oben) reicht NICHT. g.querSoll ist die fuer die KARTE gedachte
        // zweite Groesse, und ihr Nachlauf lief bisher rein nach ZEIT, unabhaengig vom
        // Tempo. Ein frisch gestarteter oder neu georteter Ghost setzt g.querIst beim
        // allerersten Tick OHNE Ratenbegrenzung auf sein Ziel (siehe die "undefined"-Weiche
        // oben - das ist gewollt, ein Auto muss irgendwo anfangen), und g.querSoll kroch
        // von dort aus ueber mehrere Zehntelsekunden zu diesem Ziel - SICHTBAR, auch wenn
        // das Auto in dieser Zeit kaum von der Stelle kam.
        //
        // Nachgemessen an einem frisch gestarteten, kaum beschleunigenden Auto (0,005 bis
        // 0,1 km/h ueber 200 ms): g.querSoll wanderte in genau dieser Zeit von 0 auf -0,136 -
        // eine deutlich sichtbare Bewegung des Kartenpunkts, obwohl das Auto praktisch stand.
        // Derselbe tempoAnteil wie bei querMax macht den Nachlauf jetzt genauso langsam wie
        // das Auto selbst: bei v = 0 friert er komplett ein.
        const querSollFaktor = (1 - Math.pow(0.75, dt / (CONTROL_SEND_INTERVAL_MS / 1000)))
                              * tempoAnteil;
        g.querSoll = pitRandSofort(car) ? querRoh : (g.querSoll || 0) + (querRoh - (g.querSoll || 0)) * querSollFaktor;
        // BESTELLT (diese Runde): "querlage bei boxenstopps klappt nicht, die autos
        // bleiben mitten auf der strecke stehen." Gefunden bei der Umstellung des
        // Ideallinien-Vorgabewerts auf innen3: die Klemme oben (steer = min(steer, 0))
        // wirkt auf den ROHEN Befehl, aber g.querSoll folgt ihm nur mit querSollFaktor -
        // und der friert bei v nahe 0 komplett ein (siehe die Begruendung zwei Absaetze
        // ueber diesem Block, "bei v = 0 friert er komplett ein"). Ein Auto, das GENAU IN
        // DEM MOMENT langsam wird, in dem die Sperre beginnt, behaelt seinen alten,
        // ungeklemmten querSoll fuer die ganze Standzeit - gemessen mit innen3 als
        // Ideallinie auf SR3GLR2GR2G2 (+0,385 statt eines negativen Werts, 36 Takte lang).
        // g.querSoll ist aber genau die Groesse, die Karte UND Test lesen - die Klemme
        // muss also auch SIE direkt treffen, nicht nur den rohen Befehl.
        if (pitSperreRechts(car)) g.querSoll = Math.min(g.querSoll, 0);
      } else {
        // Fallback for cars not in guard-rail mode: the old layout-plus-yaw controller.
        const dir = ghostTurnDir(car, 0);
        const yawTarget = dir * 8;
        steer = dir * GHOST_STEER_CURVE + (yawTarget - car.yaw) * GHOST_YAW_GAIN;
        // Dieselbe Aufteilung wie im Leitplanken-Modus, siehe dort.
        // Dieselbe Aufteilung und dieselbe Blende wie im Leitplanken-Modus, siehe dort.
        const weiche2 = (g.yieldUntil && now < g.yieldUntil) ? (g.yieldSide || 0) : 0;
        const mix2 = g.kurveMix || 0;
        // DIESELBE 2-STUFEN-REGEL wie im Leitplanken-Modus, und aus demselben Grund:
        // waehrend eines Ueberholmanoevers entscheidet das Manoever und nicht die Linie.
        // Die ganze Begruendung steht dort bei SPUR_PASS_AUSSEN. Ohne diesen Zweig gaebe es
        // die Regel nur in einer von zwei Betriebsarten - und dann sucht man den Unterschied
        // im Auto statt im Code.
        // v1.3.88: Truemmer (Zufallsevents) - ausweichen wie beim Ueberholen, auf die freie Seite.
        const zevQ2 = zevAusweichQuer(car);
        const passSeite2 = zevQ2 !== null ? Math.sign(zevQ2)
                         : (spice.attack || 0) !== 0 ? Math.sign(spice.attack)
                         : (weiche2 !== 0 ? Math.sign(weiche2) : 0);
        // Auch hier hat der Boxenstopp Vorrang - siehe die Rail-Verzweigung darueber.
        const pqEo2 = (car.role === 'online' && typeof eoRandQuer === 'function') ? eoRandQuer(car) : null;
        const pqBox2 = pitQuer(car);
        const pqSc2 = pqBox2 === null ? scVorbeiQuer(car) : null;
        const pq2 = pqEo2 !== null ? pqEo2 : pqBox2 !== null ? pqBox2 : pqSc2 !== null ? pqSc2
          : (g.aufstellZiel !== undefined && g.aufstellZiel !== null) ? 0 : ghostPaarQuer(car);
        if (pq2 !== null) {
          // Im Boxenstopp ERSETZT der Randversatz alles - auch den Lenkwinkel, mit dem
          // dieser Zweig beginnt. Ein Boxenstopp ist kein Zuschlag auf eine Kurvenfahrt.
          steer = pq2;
        } else {
          const paar2 = passSeite2 === 0 ? ghostPaarKurve(car) : null;
          steer += (passSeite2 !== 0
                    ? passSeite2 * passAussen()
                    : paar2 !== null ? paar2 * GHOST_LINE_STEER
                    : ghostLineOffset(car) * ghostCfg.line * GHOST_LINE_STEER
                      * ghostLinieGewicht(mix2))
                 + g.bias * ghostCfg.lateral * 0.25
                 + (paar2 !== null ? 0 : ghostLane(car) * ghostCfg.lanes * GHOST_LANE_STEER
                   * ghostSpurGewicht(mix2));
        }
      }
      // DER PRUEFSTAND UEBERSCHREIBT ALLES, auch das Schlaengeln: ein fester Versatz, der
      // sich bewegt, ist kein fester Versatz.
      steer = ghostQuerTestAn() ? ghostQuerTest
            : Math.max(-1, Math.min(1, steer + weave));
    }

    // BESTELLT: "wenn ghosts nach abflug losfahren ... ganz kurz die lenkung gerade machen."
    // Kurz nach dem Anfahren geradeaus, bis der Kachelzaehler steht (Muster erkannt) - sonst
    // faellt der Ghost von der Bahn, bevor er die Ideallinie richtig kennt. Der Pruefstand
    // (ghostQuerTestAn) bleibt unberuehrt: ein fester Versatz gehoert nicht in diese Frist.
    if (!ghostQuerTestAn() && now < (g.startLenkBis || 0)) steer = 0;

    const out = e.update({ steering: steer, throttle, brake, headlights: true }, dt);
    // v0.9.61 (D8): die Motorstimme des Ghosts. Sie liest die frische Drehzahl/Last aus
    // e.state und stellt sie auf die eigene Stereoseite - derselbe Takt wie der Ghost.
    if (typeof updateGhostSound === 'function') updateGhostSound(car);
    // Put the car into the mode where it keeps itself on the track: bit 5 of byte 14, plus
    // the three-tile lookahead in bytes 16-18. Bit 7 stays CLEAR, because it was clear
    // throughout the guard-rail capture; the headlight bit and the brake bit are as sent
    // there. Without a scanned layout there is no lookahead to send - the mode bit still
    // goes out, since the car may well hold the track on the pattern alone, but that is
    // untested and the log says so rather than pretending otherwise.
    if (ghostCfg.railMode) {
      const la = ghostLookahead(car);
      // Byte 10 = 0x20 and byte 15 bit 3, as measured on the app's own ghosts - not the 0x30
      // from the human-driven guard-rail session, which was a different mode.
      car.modeBytes = Object.assign({ 10: AUTO_MODE.b10, 15: AUTO_MODE.b15 }, la || {});
      car.railLight = LIGHT_HEAD | RAIL_MODE.b14bit | (brake > 0.05 ? LIGHT_BRAKE : 0);
      if (!la && !g.warnedNoLayout) {
        g.warnedNoLayout = true;
        log(`${garageLabel(car)}: Leitplanken-Modus ohne eingescannte Strecke: `
            + 'Vorausblick fehlt, das Auto bekommt nur das Modus-Bit', 'err');
      }
    } else {
      car.modeBytes = null; car.railLight = null;
    }
    // Off the track or before the green light, send a HARD zero. Letting the physics coast
    // down would keep a byte on the motor for another second or two, and "stops driving"
    // has to mean stops, not eases off — the car is somewhere it should not be.
    // Safety Car neben der Strecke: der Gegenschub in der Bremsphase geht auch ABSEITS hinaus (sonst hart null).
    // v2.0.43: Waehrend der Standphase in der Box (insb. Carrera Hybrid Boxengasse) hart 0 senden,
    // damit die Firmware das Auto nicht vor Ablauf der exakten Standzeit weiterfahren laesst.
    const boxStehtHart = !!(g.pit && g.pit.phase === 'stand');
    let drive = boxStehtHart ? 0
      : (car.role === 'online'
        ? Math.max(0, (armed && !offTrack && !g.onlineWartet) ? out.motorPWM : 0)
        : scGegenschubDrive(car, (armed && !offTrack) ? out.motorPWM : 0));
    // v2.0.59: Harter Gas-Deckel < 100 km/h waehrend Anfahrt/Einfahrt in die Carrera Hybrid Boxengasse
    // (0,34 = ~93 km/h vor/auf 0x0E; 0,28 = ~76 km/h beim 260-ms-Einzug in 0x0F), Bremse bleibt unbegrenzt.
    const boxEinAktiv = !!(g.pit && g.pit.ort === 'boxengasse'
      && (g.pit.phase === 'anfahrt' || g.pit.phase === 'box_einfahrt'));
    if (!boxStehtHart && boxEinAktiv) {
      const aufBucht = g.pit.phase === 'box_einfahrt'
        && (car.tileCode === CODE_BOX_BUCHT || car.tileCode === CODE_PIT);
      const boxEinMax = aufBucht ? PIT_BOX_BAY_ROLL : PIT_BOX_EIN_MAX_DRIVE;
      const boxEinKmh = boxEinMax * cfg.topSpeedKmh;
      if (e.state.speedKmh > boxEinKmh) {
        // Realistische Boxen-Anbremsrate (~1,4 * topSpeed/s -> ~0,45 s von 100 % auf < 95 km/h),
        // damit auch MAX-NPCs vor 0x0E sauber unter 100 km/h (und ohne Dauer-Bremslicht) ankommen.
        e.state.speedKmh = Math.max(boxEinKmh, e.state.speedKmh - cfg.topSpeedKmh * 1.4 * dt);
        e.state.virtualSpeed = Math.abs(e.state.speedKmh) / cfg.topSpeedKmh;
      }
      // v2.1.57: Nach dem Herunterbremsen unter 100 km/h darf der PI-Regler (GHOST_KI_ABBAU) das Gas
      // nicht mehr unter die Anfahrschwelle (0,06) fallen lassen -> kein kurzes Stehenbleiben + Nachrollen!
      if (!aufBucht && armed && !offTrack && (e.state.speedKmh / cfg.topSpeedKmh) <= PIT_BOX_EIN_MAX_DRIVE + 0.03) {
        if ((g.iTerm || 0) < PIT_BOX_EIN_FLOOR) g.iTerm = PIT_BOX_EIN_FLOOR;
        if (drive < PIT_BOX_EIN_FLOOR) drive = PIT_BOX_EIN_FLOOR;
      }
      if (drive > boxEinMax) drive = boxEinMax;
    }
    if (!boxStehtHart && boxExitDeckel < 1 && drive > boxExitDeckel) drive = boxExitDeckel;
    npcVerbrauchTakt(car, drive, dt);   // v1.8.105: Tank und Reifen mit dem Byte, das hinausgeht
    if (boxStehtHart || !armed || offTrack || (car.role === 'online' && g.onlineWartet && drive === 0)) { e.state.speedKmh = 0; e.state.virtualSpeed = 0; }
    let lights = car.railLight !== null && car.railLight !== undefined
      ? car.railLight
      : (trackModeBit() | LIGHT_HEAD | (brake > 0.05 ? LIGHT_BRAKE : 0));
    // ---- DIE LICHTHUPE VOR DEM UEBERHOLMANOEVER ---------------------------------
    //
    // NACH der Grundzusammensetzung und VOR der gelben Flagge, und beide Seiten sind
    // Absicht:
    //
    //   nach railLight, weil der Leitplanken-Modus sein eigenes Lichtbyte baut und die
    //   Hupe sonst in genau der Betriebsart fehlte, in der die Autos ueberhaupt fahren;
    //
    //   vor der gelben Flagge und vor dem Parkblinken, weil beides Vorrang hat. Unter
    //   Gelb wird nicht ueberholt, die Frage stellt sich also kaum - aber "kaum" ist der
    //   Grund, warum die Reihenfolge festgelegt gehoert und nicht dem Zufall.
    //
    // Ausmaskiert und nicht gesetzt: das Protokoll hat ein Bit, das Licht ist an, also ist
    // die Hupe ein Aus. Die Begruendung steht bei hupeDunkel().
    //
    // GESETZT WIRD HIER, gelesen ueberall - siehe ghostHupeSetzen(). `now` ist die Uhr
    // dieses Takts, in der Simulation also die gefaelschte, und genau darauf kommt es an.
    ghostHupeSetzen(g, now);
    if (g.hupt) lights &= ~LIGHT_HEAD & 0xff;
    // Und der Doppelblitz beim Herausfahren aus der Box - siehe pitBlinkSetzen().
    // NACH der Lichthupe: die zwei koennen nicht zugleich laufen (die Hupe braucht eine
    // Attacke, der Blitz einen Stopp), und die Reihenfolge ist trotzdem festgelegt, damit
    // sie nicht dem Zufall gehoert.
    pitBlinkSetzen(g, now);
    if (g.pitBlink) lights &= ~LIGHT_HEAD & 0xff;
    if (akkuBlinkAus(car, now)) lights &= ~(LIGHT_HEAD | LIGHT_BRAKE) & 0xff;
    if (car.role === 'online' && typeof eoLichtSignal === 'function') {
      lights = eoLichtSignal(car, lights, now);
    }
    // Unter Gelb blinken alle, und ein stehendes Auto blinkt schneller - so findet man auf
    // dem Tisch sofort, welches gemeint ist.
    if (car.role === 'safetycar' && !car.parked) {
      // BESTELLT: "Safetycar-Lichter blinken bei gelber Flagge alle 750 ms fuer 250 ms auf."
      const on = flagState !== 'green' && (rennZeitJetzt() % SC_BLINK_MS) < SC_BLINK_AN_MS;
      lights = trackModeBit() | (on ? LIGHT_HEAD : 0);
    } else if (flagState !== 'green' || car.parked) {
      const period = car.parked ? 260 : 520;
      const on = Math.floor(rennZeitJetzt() / period) % 2 === 0;
      lights = trackModeBit() | (on ? LIGHT_HEAD : 0) | (on ? 0 : LIGHT_BRAKE);
    }
    // DER PRUEFSTAND SENDET AM SERVOWEG VORBEI, und das ist der Unterschied zwischen einer
    // Anzeige und einer Messung. out.servoAngle ist die Anforderung NACH Expo,
    // Tempobeschneidung, Ratenbegrenzung und Reibkreis - gemessen kamen bei "rechts 76"
    // dadurch 70 plus/minus 9 an, weil die Beschneidung mit dem Tempo schwankt.
    //
    // Ein Pruefstand, dessen Etikett um zehn Prozent danebenliegt, beantwortet die Frage
    // nicht, fuer die er da ist: welcher BYTEWERT bewegt das Auto wie weit. Also geht der
    // feste Versatz direkt auf Byte 7, und die Anzeige daneben ist dann wirklich das, was
    // ankommt. Das Gas laeuft weiter durch die Physik - gemessen wird die Querlage, nicht
    // die Beschleunigung.
    const randByte = pitRandByte(car);   // v1.7.124: Querlagen-Box voll rechts, am Servoweg vorbei
    const lenkAus = ghostQuerTestAn() ? ghostQuerTest
                  : ((armed && !offTrack) ? (randByte !== null ? randByte : out.servoAngle) : 0);
    // v1.0.29: zum Abstellen (Safety Car) zuletzt mit eingeschlagenen Raedern, ohne Spur-Bytes.
    let radLenk = randHaltRadLenk(car);
    let driveOut = drive;
    // v1.1.30: eine aufgenommene Folge gibt auch das Gas vor. Das Fahrzeugmodell laeuft mit, damit es nach
    // dem Ausparken ohne Sprung weitergeht.
    if (g.randHalt && g.randHalt.phase === 'skript') {
      const sk = skriptSchritt(g.randHalt, makroUhr(g));
      driveOut = sk.drive;
      e.state.speedKmh = sk.drive * e.config.topSpeedKmh;
      e.state.virtualSpeed = sk.drive;
    }
    // v1.1.3: neben der Strecke weich (randHaltLenkGlatt), und die feste Ausparkfolge.
    if (radLenk !== null && g.randHalt && g.randHalt.nominal) radLenk = randHaltLenkGlatt(g.randHalt, radLenk, makroUhr(g));
    if (radLenk === null && armed) {
      const ap = scAusparkSchritt(car, makroUhr(g));
      if (ap) { radLenk = ap.lenk; driveOut = Math.max(drive, ap.drive); }
    }
    // Rueckweg mit Lenkung: zuruecksetzen, Raeder zur Kurveninnenseite, dann wieder auf die Bahn (rwSchritt).
    const rw = radLenk === null ? rwSchritt(car, now) : null;
    if (rw && rw.phase === 'zurueck') { radLenk = 0; driveOut = SC_GEGENSCHUB * (1 - rwWeich() * rwGlatt(rw.anteil)); }
    else if (rw && rw.phase === 'lenken' && rw.dir) radLenk = rw.dir * rwRampe(rw.anteil, rwWeich());
    // Tempo beim Rangieren begrenzen: bei eingeschlagenen Raedern rwTempo(), zwischen den Versuchen mindestens die Leseschwelle.
    if (rw && rw.phase === 'lenken') driveOut = Math.min(driveOut, rwTempo());
    const driveBahn = (rw && rw.phase === 'bahn') ? Math.min(drive, Math.max(rwTempo(), GHOST_READ_MIN)) : drive;
    if (radLenk !== null) writeToCar(car, radLenk, driveOut, lights, null);
    else writeToCar(car, (armed && !offTrack) ? lenkAus : 0, driveBahn, lights, car.modeBytes);
  }

  // ---- ghostLeader() ist ENTFALLEN ---------------------------------------------------
  //
  // Sie war "wer ist vorn" als eigene Rechnung, und ihr einziger Aufrufer war die alte
  // Bremse fuer den Fuehrenden. ghostFeldStaffel() braucht die ganze Reihenfolge und
  // ermittelt sie selbst - der Fuehrende ist deren erstes Element. Eine zweite Funktion, die
  // dieselbe Frage anders beantwortet, ist genau das, was in dieser Ecke schon einmal
  // fuenf Antworten auf "wo bin ich" hervorgebracht hat.

  // Side by side? Then split them: one a little left, the other a little right. This is a
  // guess, not a measurement — nothing reports where on the track width a car is — so it
  // only ever applies a small offset.
  // Wer neben wem faehrt, und wer deshalb wohin ausweicht. Der Vergleich ist der
  // Kachelindex innerhalb der Runde: gleiche Runde und hoechstens eine Kachel Abstand heisst
  // bei 43 cm Kachellaenge, dass sie sich tatsaechlich beruehren koennen.
  // 0.25 bei 200 ms Takt heisst voller Versatz nach 0.8 s. Mit 0.18 bei 500 ms waren es
  // 3 s - und "innerhalb einer Kachel" dauert bei real 2.5 km/h nur ein bis zwei Sekunden,
  // der Versatz waere also nie angekommen.
  const GHOST_BIAS_STEP = 0.25;
  const GHOST_BIAS_MS = 200;
  // So lange nach dem Gruen gilt das Feld als "nebeneinander", egal was die Kachelzaehler
  // sagen. Danach entscheidet der Abstand. Sechs Sekunden sind bei real gut 2 km/h etwa
  // drei Meter Fahrt - lang genug, dass sich die Abstaende bilden.
  const GHOST_GRID_MS = 6000;
  // Die feste Spur EINES Ghosts, -1 bis +1. Gleichmaessig ueber das Feld verteilt und
  // symmetrisch um die Mitte, damit das Feld nicht insgesamt zur Seite wandert.
  //
  // Die Position kommt aus der GARAGE und nicht aus dem Rennstand: eine Spur, die sich mit
  // dem Kachelindex aendert, ist keine Linie, sondern ein Zickzack. Und sie ist nicht
  // gewuerfelt - gewuerfelt waere sie bei jedem Aufruf anders, und dann faehrt kein Auto
  // eine Linie, sondern zittert.
  //
  // Bei EINEM Ghost ist die Spur die Mitte, und das ist richtig: "verschiedene Linien" hat
  // bei einem Auto keine Bedeutung, und ein einzelner Versatz waere ein Lenkfehler.
  // Wieviel Lenkung eine ganze Spurbreite bedeutet. 0,16 in derselben Groessenordnung wie
  // GHOST_LINE_STEER: es ist ein Halten neben der Mitte und kein Ausweichmanoever, und mehr
  // waere auf der Schiene ohnehin nur ein Kampf gegen die Firmware.
  const GHOST_LANE_STEER = 0.16;
  // Wieviel Tempo ein Ghost im Regen abgibt, MIT DEN RICHTIGEN REIFEN. Gewaehlt und
  // abgenommen - deshalb bleibt die Zahl unberuehrt, siehe ghostReifenTempo().
  const GHOST_REGEN_TEMPO = 0.85;

  // ====================================================================================
  // REGENREIFEN FUER GHOSTS
  // ====================================================================================
  //
  // BESTELLT: wenn es regnet, sollen Ghosts sobald wie moeglich pitten (und genauso beim
  // Wechsel zurueck auf trocken), und solange sie die falschen Reifen haben, sollen sie
  // staerker gedrosselt werden - wie das Spieler-Auto.
  //
  // ZWEI ZAHLEN, KEINE WAHL: der Kommentar an GHOST_REGEN_TEMPO stand bis hierher auf
  // "Ein Ghost faehrt ohne Reifenmodell, also gibt es hier nichts zu rechnen". Mit Reifen
  // gibt es das doch, und zwar aus der Tabelle, die das Spieler-Auto ohnehin benutzt
  // (TYRE_MIX in 70-race.js):
  //
  //     trocken auf Slicks    griff 1.00     die Grundlinie
  //     nass auf Regenreifen  nass  0.80
  //     nass auf Slicks       nass  0.45     die falschen Reifen im Regen
  //     trocken auf Regen     griff 0.88     die falschen Reifen im Trockenen
  //
  // Kurventempo geht mit der WURZEL des Griffs, nicht linear: v^2 = a*r, und a haengt am
  // Griff. Also ist der Abzug fuer die falsche Wahl sqrt(falsch/richtig).
  //
  // WARUM ALS VERHAELTNIS UND NICHT ALS ABSOLUTER FAKTOR: sqrt(0.80) = 0,894 waere der
  // abgeleitete Regenfaktor, und er liegt erfreulich nah an den abgenommenen 0,85 - aber
  // nicht darauf. Wer die Ableitung absolut einsetzt, aendert damit still das Regentempo,
  // das schon abgestimmt ist. Als Verhaeltnis angewandt bleiben die zwei bekannten Faelle
  // (trocken/trocken und nass/Regen) BITGLEICH zu vorher, und neu ist nur der Fall, um den
  // es geht. Ein Selbsttest rechnet genau das nach.
  //
  //     trocken + trocken    1.000            unveraendert
  //     nass    + regen      0.850            unveraendert
  //     nass    + trocken    0.850 * 0.750 = 0.637
  //     trocken + regen      1.000 * 0.938 = 0.938
  //
  // DASS DER TROCKENFALL MILDE AUSFAELLT, ist keine Nachlaessigkeit, sondern die Aussage der
  // Tabelle: sie kennt keine ueberhitzenden Regenreifen. In Wirklichkeit koernen Regenreifen
  // auf trockener Bahn in wenigen Runden ab, und dann waere der Abzug groesser. Sichtbar
  // wird der Fall hier trotzdem, aber ueber den Boxenstopp und nicht ueber die Rundenzeit -
  // und der Stopp kostet 5 s, also mehr als eine halbe Runde auf einer kleinen Strecke.
  //
  // EIN UMSCHLAGPUNKT STECKT DARIN, und er ist gemessen und nicht gewollt: der Slick
  // verliert mit der Naesse steil (1,00 -> 0,45), der Regenreifen flach (0,88 -> 0,80). Bei
  // wenig Wasser ist der Slick also NOCH schneller. Gleichstand bei
  //
  //     1,00 - 0,55n = 0,88 - 0,08n   ->   n = 0,255   ->   Front bei 0,505
  //
  // also bei fast genau halber Regenfront (n ist das Quadrat der Front). Gemessen liefert
  // die Sonde dort 0,9639 fuer Slicks gegen 0,9625 fuer Regenreifen - der Slick ist um 0,1
  // Prozent vorn.
  //
  // DAS IST KEIN FEHLER, sondern der Grund, warum ein Reifenwechsel im Rennsport eine
  // Entscheidung ist und keine Rechenaufgabe. Die Folge fuer den Ausloeser: die ersten
  // Sekunden nach dem Wetterwechsel kostet der falsche Reifen praktisch nichts, und das
  // erste Auto in der Warteschlange ist deshalb nicht so stark bevorzugt, wie die
  // Endwerte vermuten lassen.
  const REIFEN_GRIFF = { trocken: { dry: 1.00, rain: 0.45 },
                         regen:   { dry: 0.88, rain: 0.80 } };

  // Welche Reifen gehoeren zum aktuellen Wetter? EINE Stelle, weil die Frage an vier
  // gestellt wird - Start, Ausloeser, Boxenausgang und Anzeige.
  function reifenPassend() {
    // OHNE typeof-WAECHTER auf `weather`: es ist ein let in 70-race.js, und typeof in der
    // temporalen Todeszone WIRFT. Der Waechter half also genau im Fall nicht, fuer den man
    // ihn hinschreibt. Gebraucht wird er nicht - alles hier laeuft aus Zeitgebern.
    return weather === 'rain' ? 'regen' : 'trocken';
  }

  // ---- DARF DIESER GHOST UEBERHAUPT WECHSELN? --------------------------------------
  //
  // DER FALLSTRICK, DEN DAS ZUMACHT: wer die Ghost-Boxenstopps abschaltet und dann Regen
  // bekommt, haette ein Feld, das dauerhaft mit 0,637 herumkriecht - ohne Ausweg, denn der
  // einzige Weg zurueck ist ein Stopp, und den hat er gerade verboten. Ein Schalter, der
  // eine Sache abschaltet und dabei eine zweite dauerhaft verschlechtert, ist eine Falle.
  //
  // Also: wo nicht gewechselt werden KANN, gibt es keine falschen Reifen. Damit faellt das
  // Verhalten bei ausgeschaltetem Boxenstopp genau auf das zurueck, was vor diesem Feature
  // da war - der flache Regenabzug von 0,85 -, und zwar bitgleich. Ein Selbsttest rechnet
  // das nach.
  //
  // GEPRUEFT WERDEN NUR DIE DAUERHAFTEN SPERREN, nicht die vorübergehenden: eine gelbe
  // Flagge oder ein belegter Boxenplatz gehen vorbei, und in der Zeit SOLL der Nachteil
  // wirken - das ist der Sinn der Warteschlange. Dauerhaft sind die zwei Schalter.
  function reifenWechselMoeglich(car) {
    if (!ghostCfg.pitAn) return false;
    const g = car && car.ghost;
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    if (!imRennen && g && g.freeRun && !ghostCfg.pitFrei) return false;
    return true;
  }

  // Der Reifen, der fuer die Rechnung GILT. Normalerweise der aufgezogene; wo nicht
  // gewechselt werden kann, gilt der passende - siehe oben.
  function reifenGefahren(car) {
    const g = car && car.ghost;
    if (!g) return 'trocken';
    if (!reifenWechselMoeglich(car)) return reifenPassend();
    return g.reifen || 'trocken';
  }

  function reifenPassen(car) {
    return reifenGefahren(car) === reifenPassend();
  }

  // Der Anzeigename. Gross am Wortanfang, damit "Regenreifen aufgezogen" und "HOLT
  // REGENREIFEN" beide aus einem Baustein kommen.
  function reifenName(r) { return r === 'regen' ? 'Regen' : 'Trocken'; }

  // Der Tempofaktor aus Wetter und Reifen. Er ERSETZT die alte Zeile
  // `if (weather === 'rain') target *= GHOST_REGEN_TEMPO`.
  //
  // GEMISCHT UND NICHT GESCHALTET, und das ist der Punkt an "wie das Spieler-Auto": dort
  // wandert der Griff ueber wxRainLevel() quadratisch zwischen der trockenen und der nassen
  // Zeile (70-race.js, applyGrip). Ein Ghost, der im Moment des Wetterwechsels springt,
  // waehrend der Spieler fuenf Sekunden lang nass wird, faehrt in einer anderen Welt.
  // Dieselbe Rampe und dieselbe Quadratur - Wasser braucht Zeit, sich zu sammeln.
  // v1.3.88: mit Auto auch die oertliche Naesse eines Zufallsevents (Verschmutzung/Oel im Sektor,
  // 74-zufallsevents.js). Ohne Event ein Vergleich mehr.
  function ghostNassAnteil(car) {
    const lvl = typeof wxRainLevel === 'function' ? wxRainLevel()
              : (weather === 'rain' ? 1 : 0);
    const n = wxGriff(lvl);
    return (zevAktiv !== null && car) ? Math.max(n, zevNassVon(car)) : n;
  }

  // NIMMT DAS AUTO, nicht den Ghost: der gefahrene Reifen haengt an den Schaltern und an
  // g.freeRun, und beides liegt am Auto. Ein Ghost-Objekt allein reichte nicht.
  function ghostReifenTempo(car) {
    const reifen = reifenGefahren(car);
    const z = (typeof npcReifenGriffZeile === 'function')
      ? npcReifenGriffZeile(car)
      : (REIFEN_GRIFF[reifen] || REIFEN_GRIFF.trocken);
    const nass = ghostNassAnteil(car);
    // Der Griff, den DIESER Reifen gerade hat, und der Griff, den der richtige haette.
    const griff = z.dry + (z.rain - z.dry) * nass;
    const soll = REIFEN_GRIFF[reifenPassend()] || REIFEN_GRIFF.trocken;
    const griffSoll = soll.dry + (soll.rain - soll.dry) * nass;
    // Die abgenommene Grundlinie: nass kostet 0,85, trocken nichts. Ueber dieselbe Rampe,
    // damit auch dieser Teil nicht springt.
    const basis = 1 + (GHOST_REGEN_TEMPO - 1) * nass;
    // Und darauf das Verhaeltnis der Griffe. v2.0.58: strikt auf <= 1,00 (basis) gedeckelt, damit kein NPC-Reifen
    // ueber das kalibrierte physikalische Kurvenlimit (v1.9.91) hinaus beschleunigt.
    return basis * Math.min(1, Math.sqrt(Math.max(0.05, griff) / Math.max(1e-6, griffSoll)));
  }

  function ghostOberflaecheSetzen(car) {
    const g = car && car.ghost;
    if (!g || !g.engine) return;
    const reifen = reifenGefahren(car);
    const z = (typeof npcReifenGriffZeile === 'function')
      ? npcReifenGriffZeile(car)
      : (REIFEN_GRIFF[reifen] || REIFEN_GRIFF.trocken);
    const nass = ghostNassAnteil(car);
    // v2.0.58: gripScale niemals > 1,00 fuer NPCs (sonst unterschaetzt der Motor den Bremsweg).
    g.engine.config.gripScale = Math.min(1, z.dry + (z.rain - z.dry) * nass);
    // Oel (Zufallsevents): weniger Griff als nass, wie beim Spieler.
    if (zevAktiv !== null && zevAktiv.art === 'oel' && nass > 0 && zevImBereich(car)) g.engine.config.gripScale *= ZEV_OEL_GRIP;
    // Nur Slicks schwimmen auf; Regenreifen sind geschnitten, um Wasser wegzufuehren -
    // dieselbe Aussage wie beim Spieler (TYRE_MIX .aqua).
    g.engine.config.aquaplaning = reifen === 'regen' ? 0 : nass;
  }

  // ---- Nah heisst in SEKUNDEN und nicht in Kacheln --------------------------------
  //
  // Hier stand |Delta tilesTotal| <= 1, also "eine ganze Kachel". Eine Kachel ist auf der
  // Geraden rund 0,4 s und auf der Haarnadel rund 1,4 s: dieselbe Zahl mit dreifacher
  // Bedeutung, und ausgerechnet in der Haarnadel - wo es eng wird - war sie am
  // grosszuegigsten.
  //
  // 0,6 s ist GEWAEHLT und nicht abgeleitet: etwas mehr als eine Gerade, deutlich weniger
  // als eine Haarnadel. Der Gewinn liegt nicht in der Zahl, sondern darin, dass es jetzt
  // EINE ist.
  //
  // RUECKFALL auf das alte Kachelmass, solange kein Tempo bekannt ist - in der ersten Runde
  // ist tileMs noch leer. Eine Regel, die ohne Messwert gar nicht greift, waere schlechter
  // als eine groebere.
  const GHOST_NAH_SEK = 0.6;
  function ghostNahe(a, b) {
    const d = ghostAbstandSek(a, b);
    if (d !== null) return Math.abs(d) <= GHOST_NAH_SEK;
    return a.ghost.laps === b.ghost.laps
      && Math.abs((a.ghost.tilesTotal || 0) - (b.ghost.tilesTotal || 0)) <= 1;
  }

  // Ist dieses Auto nah an irgendeinem anderen Ghost? BESTELLT: "wenn sie nah beieinander
  // fahren ... 5% langsamer fahren in den kurven."
  function ghostNah(car) {
    const feld = ghostFieldRacing();
    for (const o of feld) {
      if (o !== car && o.ghost && ghostNahe(car, o)) return true;
    }
    return false;
  }

  // ---- Die Feldstaffel: gebremst wird nach PLATZ, nicht nur der Erste ---------------
  //
  // Hier stand "wenn ghostLeader() === car, dann Abschlag". Das zog genau EIN Auto an das
  // Feld heran - gemeldet: "damit nicht nur die ersten beiden beieinander sind". Der Zweite
  // fuhr voll und lief dem gebremsten Ersten auf, alle dahinter blieben, wo sie waren.
  //
  // Jetzt linear ueber den Platz, SYMMETRISCH um die Feldmitte:
  //
  //     Erster        1 - pct
  //     Mitte         1
  //     Letzter       1 + pct
  //
  // Die Symmetrie ist der Punkt und nicht Zierde: das MITTLERE Tempo bleibt unveraendert.
  // Waere nur gebremst, wuerde das Einschalten dieser Option das ganze Feld langsamer
  // machen, und "Fuehrenden bremsen" waere in Wahrheit "alle bremsen". Der Letzte wird
  // schneller, wie bestellt.
  //
  // ERST AB ZWEI GHOSTS. Mit einem einzigen ist dieser eine der Fuehrende UND der Letzte,
  // und beides zugleich ergibt keinen Faktor - er faehrt sein eigenes Tempo.
  //
  // Der Platz kommt aus ghostOrtGes(), also aus derselben Zahl wie alles andere. Autos ohne
  // gemeldete Kachel stehen hinten: sie sind noch nicht losgefahren, und sie vorn
  // einzusortieren wuerde dem Feld einen Fuehrenden geben, der nicht faehrt.
  function ghostFeldStaffel(car) {
    if (!ghostCfg.leaderBrake || (car && car.role === 'online')) return 1;
    // NUR FAHRENDE, und das ist gemessen und nicht vorsichtshalber. Ohne `running` zaehlten
    // auch Ghosts mit, die einmal gestartet und dann gestoppt wurden - `c.ghost` bleibt bei
    // ihnen stehen. Ein einzeln fahrendes Auto war damit "der Fuehrende" eines Feldes aus
    // Stehern und bekam den vollen Abschlag: der Selbsttest "Ghost erreicht sein
    // eingestelltes Tempo" fiel von 98,5 auf 86 Prozent, sobald diese Option ab Werk an war.
    //
    // GEPARKTE zaehlen dagegen MIT: sie sind im Feld, nur gerade nicht in Fahrt, und sie
    // stehen hinten. Wenn sie wieder anfahren, bekommen sie damit den Zuschlag des Letzten -
    // das ist richtig und nicht Zufall.
    const gs = garage.filter(c => c.role === 'ghost' && c.ghost && c.ghost.running);
    if (gs.length < 2) return 1;
    const ort = new Map(gs.map(c => [c, ghostOrtGes(c)]));
    // ---- WAEHREND EINES ANGRIFFS BLEIBEN DIE PLAETZE STEHEN (v2.1.35) -----------------
    // Die Staffel rechnet nach Platz. Sobald der Angreifer eine Nasenlaenge vorn lag, tauschten die beiden ihre Faktoren:
    // er wurde bei vier Autos 9 % langsamer, der andere 9 % schneller, und beide klebten nebeneinander fest, bis die
    // Zeit um war. Der Angreifer zaehlt deshalb bis zum Einordnen als der Hintere.
    for (const c of gs) {
      const zi = c.ghost.attackUntil && c.ghost.passZiel, za = zi ? ort.get(zi) : null, ich = ort.get(c);
      if (za !== null && za !== undefined && ich !== null && ich >= za) ort.set(c, za - 1e-6);
    }
    const sortiert = gs.slice().sort((a, b) => {
      const oa = ort.get(a), ob = ort.get(b);
      if (oa === null && ob === null) return 0;
      if (oa === null) return 1;
      if (ob === null) return -1;
      return ob - oa;                     // vorn zuerst
    });
    const platz = sortiert.indexOf(car);
    if (platz < 0) return 1;
    // -1 fuer den Ersten, +1 fuer den Letzten, 0 in der Mitte.
    const lage = 2 * platz / (sortiert.length - 1) - 1;
    return 1 + ghostCfg.leaderBrakePct * lage;
  }

  // Wie lange nach dem Start die Startaufstellung gilt. Zwei Kacheln bei rund 700 ms sind
  // 1,4 s; 2500 ms decken das mit Reserve und enden, bevor die erste Kurve durch ist.
  const GHOST_START_ENG_MS = 2500;

  function ghostLane(car) {
    // ZWEI SPUREN, dauerhaft (siehe die Begruendung in der Fassung bis v0.9.86: zwei Kolonnen
    // an den Raendern sind die groesste Quertrennung, die 25 cm Bahn hergeben).
    // v0.9.87: Die Spur folgt der aktuellen Ausweichseite (bias), sonst der Startseite. Vorher
    // zog die Spur mit der Startseite gegen den Ausweichversatz, sobald der in die andere
    // Richtung zeigte - zwei Kraefte gegeneinander sind ein Auto in der Mitte.
    // v1.0.45: Das Reinigungsfahrzeug bekommt seine Lane aus der Reinig-Phase (g.bias), nicht
    // aus dem Feld - es faellt aus der ghost/challenger-Liste heraus (siehe reinigTick).
    if (car && car.role === 'reinig') {
      const b = (car.ghost && car.ghost.bias) || 0;
      return Math.abs(b) > 0.05 ? Math.sign(b) : 0;
    }
    const gs = garage.filter(c => (c.role === 'ghost' || c.role === 'challenger') && c.ghost);
    if (gs.length < 2) return 0;
    const k = gs.indexOf(car);
    if (k < 0) return 0;
    const b = car.ghost.bias || 0;
    if (Math.abs(b) > 0.05) return Math.sign(b);
    return ghostSeiteVorzug(car) || (k % 2 === 0 ? -1 : 1);
  }

  // ---- Die Seiten einer Gruppe --------------------------------------------------------
  //
  // GLEICHMAESSIG UEBER DIE BAHNBREITE und symmetrisch um die Mitte. Hier stand `k % 2`,
  // also genau zwei Seiten - und bei VIER Autos nebeneinander bekamen damit Rang 0 und 2
  // beide -1 und Rang 1 und 3 beide +1. Zwei Paare auf derselben Linie, die sich weiter im
  // Weg standen. Gemeldet als "Ueberholen und eigene Spuren klappt auch nicht - die Autos
  // haben sich viel geschoben", und zwar mit vier Ghosts.
  //
  //     2 Autos   -1, +1
  //     3 Autos   -1,  0, +1      das mittlere bleibt mittig - es hat nach beiden Seiten
  //                               gleich viel Platz, und ein Versatz waere eine Erfindung
  //     4 Autos   -1, -1/3, +1/3, +1
  //
  // WAS DAS NICHT KANN: die Bahn ist 25 cm breit, ein Auto knapp 6. Vier Autos nebeneinander
  // sind physisch die Grenze, und die Verteilung schafft keinen Platz - sie nutzt nur den
  // vorhandenen ganz statt zur Haelfte.
  //
  // Als eigene Funktion, damit die Verteilung ohne Garage und ohne Zeitgeber pruefbar ist.
  function ghostSeiten(n) {
    if (n <= 0) return [];
    if (n === 1) return [0];
    const out = new Array(n);
    for (let k = 0; k < n; k++) out[k] = 2 * k / (n - 1) - 1;
    return out;
  }

  // ---- dtSek: NUR gesetzt, wenn die SIMULATION ruft, sonst der echte Zeitgeber ------
  //
  // BESTELLT (mittelbar, ueber die Simulationskorrektur): "Autos [...] sollen sich
  // entsprechend der angegebenen Regeln verhalten." GHOST_BIAS_STEP (0,25) ist fuer den
  // echten Takt kalibriert - setInterval(ghostAssignBias, GHOST_BIAS_MS) ruft alle 200 ms,
  // und der Kommentar bei GHOST_BIAS_STEP rechnet genau damit ("0,25 bei 200 ms Takt heisst
  // voller Versatz nach 0,8 s").
  //
  // DIE SIMULATION LEGT IHRE AUTOS IN DIESELBE garage (90b-sim.js: garage.push), und der
  // echte Zeitgeber sieht sie deshalb MIT - parallel zu dem expliziten Aufruf, den die
  // Simulation selbst schon macht (simSchritt). Zwei Treiber auf demselben Wert heissen:
  // der Versatz baut sich in der Simulation schneller auf, als querTempo hergibt, und zwar
  // ungleichmaessig - abhaengig davon, wie oft der wirkliche Rechner in der Zwischenzeit
  // eine echte Sekunde erlebt hat, nicht davon, wie viel SIMULIERTE Zeit vergangen ist.
  //
  // dtSek === undefined heisst "der echte Zeitgeber hat gerufen" - und genau dann, wenn eine
  // Simulation laeuft, ist das die Doppelspur, die es nicht geben soll: die Simulation ruft
  // explizit mit ihrem eigenen dt, also reicht das.
  function ghostAssignBias(dtSek) {
    if (rennPauseAktiv()) return;
    if (dtSek === undefined && typeof simAn === 'function' && simAn()) return;
    const schritt = GHOST_BIAS_STEP
      * ((dtSek === undefined ? GHOST_BIAS_MS / 1000 : Math.max(0, dtSek)) / (GHOST_BIAS_MS / 1000));
    const gs = garage.filter(c => (c.role === 'ghost' || c.role === 'challenger') && c.ghost);
    // Das Fahrerauto (und Spieler 2/3) belegt eine Seite, bekommt selbst aber keinen Wert.
    let feld = gs;
    const dazu = (auto) => {
      if (auto && auto.ghost && feld.indexOf(auto) < 0) feld = feld.concat([auto]);
    };
    if (typeof playerCar !== 'undefined') dazu(playerCar);
    for (const z of zusatzAktiv()) dazu(z.car);
    const want = new Map(gs.map(c => [c, 0]));
    // ---- v0.9.87: GRUPPEN JE ORT, SEITEN NACH DER AKTUELLEN QUERLAGE ------------------
    //
    // GEMELDET (seit langem): "Ghosts halten nicht den seitlichen Abstand, wenn sie nah
    // aneinander sind, und schieben sich an."
    //
    // Zwei Fehler. (1) "Nah" war EINE Liste ueber die ganze Bahn: zwei Paare an zwei Stellen
    // wurden zusammen auf -1, -1/3, +1/3, +1 verteilt, also jedes Paar nur zur Haelfte
    // getrennt. (2) v0.9.56 setzte bei Naehe jedes Auto auf seine STARTSEITE (Paritaet des
    // Startplatzes) - zwei Autos mit gleicher Paritaet (Platz 1 und 3) fuhren damit an
    // denselben Rand, genau im Moment der groessten Naehe.
    //
    // Jetzt: zusammenhaengende Gruppen (wer nah an wem ist), und in jeder Gruppe die Seiten
    // nach der aktuellen QUERLAGE verteilt. Wer gerade weiter links faehrt, bleibt links -
    // so kreuzt niemand den anderen. Die Startseite entscheidet nur, wenn zwei gleich liegen.
    const fresh = raceStartedAt && (rennZeitJetzt() - raceStartedAt) < GHOST_GRID_MS;
    const gruppen = fresh ? [feld] : ghostNahGruppen(feld);
    for (const gruppe of gruppen) {
      if (gruppe.length < 2) continue;
      const seiten = ghostSeitenVergeben(gruppe, ghostQuerVon, ghostSeiteVorzug,
                                         (c) => ghostOrtGes(c) || 0);
      for (const [c, s] of seiten) if (want.has(c)) want.set(c, s);
    }
    // Nachgezogen statt gesetzt: ein Sprung waere ein Ruck am Lenkservo.
    for (const c of gs) {
      const t = want.get(c) || 0;
      const g = c.ghost;
      const cur = g.bias || 0;
      const d = t - cur;
      g.bias = Math.abs(d) <= schritt ? t : cur + Math.sign(d) * schritt;
      const nearFlag = t !== 0;
      if (nearFlag !== !!g.wasNear) {
        g.wasNear = nearFlag;
        if (nearFlag) log(garageLabel(c) + ': nebeneinander, weicht aus.', 'info');
      }
    }
  }
  // Zusammenhaengende Gruppen ueber ghostNahe (Abstand in Sekunden, sonst Kacheln).
  function ghostNahGruppen(feld) {
    const offen = feld.slice(), gruppen = [];
    while (offen.length) {
      const gruppe = [offen.shift()];
      for (let i = 0; i < gruppe.length; i++) {
        for (let k = offen.length - 1; k >= 0; k--) {
          if (ghostNahe(gruppe[i], offen[k])) gruppe.push(offen.splice(k, 1)[0]);
        }
      }
      gruppen.push(gruppe);
    }
    return gruppen;
  }
  // Die aktuelle Querlage eines Autos: die gesendete (querSoll), sonst der Ausweichversatz.
  function ghostQuerVon(c) {
    const q = ghostQuerLage(c);
    return q !== null ? q : ((c.ghost && c.ghost.bias) || 0);
  }
  // Die bevorzugte Seite: Startseite (g.seite), sonst die Paritaet des Startplatzes.
  function ghostSeiteVorzug(c) {
    if (c.ghost && c.ghost.seite) return c.ghost.seite;
    const p = gridPosOf(c);
    return p >= 0 ? (p % 2 ? -1 : 1) : 0;
  }
  // REINE RECHNUNG (pruefbar): Seiten einer Gruppe nach Querlage, Gleichstand nach Vorzug,
  // dann nach Ort. Liefert eine Map Auto -> Seite (-1 .. +1).
  function ghostSeitenVergeben(gruppe, querVon, vorzug, ort) {
    const liste = gruppe.slice().sort((a, b) => {
      const d = querVon(a) - querVon(b);
      if (Math.abs(d) > 0.1) return d;
      return (vorzug(a) - vorzug(b)) || (ort(a) - ort(b))
        || String(a.device && a.device.id).localeCompare(String(b.device && b.device.id));
    });
    const seiten = ghostSeiten(liste.length);
    return new Map(liste.map((c, k) => [c, seiten[k]]));
  }

  // ====================================================================================
  // PAARE UND REIHE (v1.0.31)
  // ====================================================================================
  //
  // GEMELDET: "Ghosts kleben immer noch seitlich aneinander." VORSCHLAG des Nutzers, geprueft
  // und umgesetzt: "hoechstens 2 Autos mit ca. 1 Kachel Abstand fahren links und rechts verteilt
  // (in den Kurven darf der Aeussere etwas nach innen; in der Haarnadel am besten hintereinander,
  // notfalls aneinanderklebend), und hintereinander am besten auch noch etwas Platz."
  //
  // WARUM ES KLEBTE: die Seitenverteilung (ghostAssignBias) ging nur als kleiner Zuschlag
  // (GHOST_LANE_STEER 0,16 bzw. bias * 0,25) neben die Ideallinie mit 200 %. Zwei nahe Autos
  // landeten also trotzdem auf derselben Linie. Ein Paar ERSETZT jetzt die Linie:
  //   - Paar: zwei Autos, die auf der Runde hoechstens PAAR_NAH Kacheln auseinander liegen;
  //     es loest sich erst bei PAAR_LOESEN (Hysterese - sonst zappeln die Seiten an der Grenze).
  //     Wer gerade weiter links liegt, bekommt links; so kreuzt keiner den anderen. Das
  //     Fahrerauto zaehlt als Partner mit (gelenkt wird nur der NPC).
  //   - Seite: PAAR_QUER auf der Geraden und innen in der Kurve, aussen PAAR_AUSSEN_KURVE.
  //   - Haarnadel (darauf oder in der naechsten Kachel): kein Paar. Der Hintere faellt auf
  //     REIHE_ABSTAND zurueck - hintereinander statt nebeneinander.
  //   - Dritter: wer hinter einem Paar faehrt, das nicht seines ist, haelt REIHE_ABSTAND.
  // Nicht unter Gelb (dort gilt der Gelb-Abstand) und nicht waehrend einer Attacke oder eines
  // Ausweichens (die haben ihre eigene Seite).
  const PAAR_NAH = 1.0, PAAR_LOESEN = 1.4, PAAR_QUER = 0.9, PAAR_AUSSEN_KURVE = 0.55;
  const REIHE_ABSTAND = 1.0, REIHE_MIN = 0.4, REIHE_BODEN = 0.6;
  let paarCache = { at: -1, map: new Map() };
  function paarId(c) { return String(c.device ? c.device.id : (c.tag || '')); }
  // Auf der Haarnadel oder sie in der naechsten Kachel.
  function ghostHaarnadelZone(car) {
    const hier = car.tileCode !== null && car.tileCode !== undefined ? ghostTileInfo(car.tileCode).curve : 0;
    if (hier >= 2) return true;
    if (!car.ghost || car.ghost.tileIndex === null || car.ghost.tileIndex === undefined) return false;
    return ghostAheadTightest(car, 1).tight >= 2;
  }
  // Wer faehrt gerade mit wem als Paar? Map Auto -> { mit, seite }. Je 100 ms neu.
  function ghostPaare() {
    const now = rennZeitJetzt();
    if (paarCache.at >= 0 && now - paarCache.at < 100 && now >= paarCache.at) return paarCache.map;
    const map = new Map();
    paarCache = { at: now, map };
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    if (!n || flagState !== 'green') return map;
    const feld = ghostFieldRacing().filter((c) => c.role !== 'safetycar' && c.role !== 'reinig' && !c.parked && ghostOrt(c) !== null
      && !(c.ghost && (c.ghost.pit || c.ghost.randHalt || c.ghost.finish
                       || (c.ghost.aufstellZiel !== undefined && c.ghost.aufstellZiel !== null))));
    const ort = new Map(feld.map((c) => [c, ghostOrt(c)]));
    const abstand = (a, b) => {
      const d = ((ort.get(b) - ort.get(a)) % n + n) % n;
      return Math.min(d, n - d);
    };
    const darf = (a, b) => !ghostHaarnadelZone(a) && !ghostHaarnadelZone(b);
    const paaren = (a, b) => {
      const qa = ghostQuerVon(a), qb = ghostQuerVon(b);
      let links = qa < qb - 0.1 ? a : qb < qa - 0.1 ? b : null;
      if (!links) links = (ghostSeiteVorzug(a) || -1) <= (ghostSeiteVorzug(b) || 1) ? a : b;
      const rechts = links === a ? b : a;
      map.set(links, { mit: rechts, seite: -1 });
      map.set(rechts, { mit: links, seite: 1 });
    };
    // Erst die bestehenden Paare (bis PAAR_LOESEN), dann neue (bis PAAR_NAH), vorn zuerst.
    for (const a of feld) {
      const g = a.ghost;
      if (!g || !g.paarMit || map.has(a)) continue;
      const b = feld.find((c) => c !== a && paarId(c) === g.paarMit);
      if (b && !map.has(b) && abstand(a, b) <= PAAR_LOESEN && darf(a, b)) paaren(a, b);
    }
    const sortiert = feld.slice().sort((x, y) => ort.get(y) - ort.get(x));
    // Nachbarn auf der Runde, auch ueber Start/Ziel hinweg (der Letzte und der Erste).
    const m = sortiert.length;
    for (let i = 0; m >= 2 && i < (m > 2 ? m : 1); i++) {
      const a = sortiert[i], b = sortiert[(i + 1) % m];
      if (map.has(a) || map.has(b)) continue;
      if (abstand(a, b) <= PAAR_NAH && darf(a, b)) paaren(a, b);
    }
    for (const c of feld) if (c.ghost) c.ghost.paarMit = map.has(c) ? paarId(map.get(c).mit) : null;
    return map;
  }
  // Die Querlage eines NPC im Paar, oder null (kein Paar, Gelb, Attacke, Ausweichen).
  function ghostPaarQuer(car) {
    const g = car && car.ghost;
    if (!ghostCfg.paare || !g || g.nurOrt || flagState !== 'green' || g.attackUntil || (g.yieldUntil && rennZeitJetzt() < g.yieldUntil)) return null;
    const p = ghostPaare().get(car);
    if (!p) return null;
    const dir = ghostTurnOf(car.tileCode);
    if (dir && p.seite !== Math.sign(dir)) return p.seite * PAAR_AUSSEN_KURVE;   // aussen in der Kurve
    return p.seite * PAAR_QUER;
  }
  // Tempofaktor: hinter einem fremden Paar oder vor/in der Haarnadel hintereinander.
  function ghostReiheFaktor(car) {
    if (!ghostCfg.paare || flagState !== 'green' || !car || !car.ghost) return 1;
    const v = gelbVordermann(car);
    if (!v || v.gap >= REIHE_ABSTAND) return 1;
    const paare = ghostPaare();
    const meins = paare.get(car);
    if (meins && meins.mit === v.car) return 1;              // mein Partner
    if (!paare.has(v.car) && !ghostHaarnadelZone(car) && !ghostHaarnadelZone(v.car)) return 1;
    const x = Math.max(0, Math.min(1, (v.gap - REIHE_MIN) / (REIHE_ABSTAND - REIHE_MIN)));
    return REIHE_BODEN + (1 - REIHE_BODEN) * x;
  }

  setInterval(ghostAssignBias, GHOST_BIAS_MS);

  // ---- Pruefzugang ----
  // Absichtlich schmal und absichtlich vorhanden. Bis hierher liess sich an dieser Datei
  // nichts pruefen, ausser von Hand im Browser - die groesste Luecke fuer jeden, der
  // mitarbeiten will, und die Ursache dafuer, dass Fehler wie der Buchstabe J im
  // Streckencode-Leser monatelang unentdeckt blieben.
  //
  // Nur REINE Funktionen, kein Zustand, kein Schreibzugriff. Was hier steht, kann eine
  // Pruefung aufrufen, ohne ein Auto zu verbinden oder auf eine Zeitmessung zu warten.
  // Die Modellnamen fuer die Oberflaeche. Als EINE Tabelle, weil sie an drei Stellen
  // gebraucht werden - Meldung, Vorschau und Selbsttest - und mehrere Kopien einer Zuordnung
  // der Weg zu mehreren verschiedenen Namen fuer dasselbe Modell sind.
  //
  // GEMELDET: "steht 'undefined ist gewaehlt'." 'dreistufig' ist die VORGABE (lineModel in
  // 60-track.js) und fehlte hier - wer die Voreinstellung nie angefasst hatte, sah die
  // Meldung von Anfang an. Derselbe Name wie am Knopf im Streckeneditor ("3-stufig",
  // data-linemodel="dreistufig", 00-index.head.html).
  const LINIENMODELL_NAME = {
    curvature: 'Kr\u00fcmmung', laptime: 'Rundenzeit', lateapex: 'Late Apex',
    dreistufig: '3-stufig', mitte: 'Fahrbahnmitte', innen3: 'Innen (gemittelt)',
    aussenin: 'Außen-Innen', luuke: 'Luuke-Linie', simulator: 'SIMULATOR', neon4: 'Neon 4',
  };

  // ---- Die gewaehlte Linie zeigen, direkt neben der Wahl ----
  //
  // GEMELDET: "Ich habe 2 Ideallinie Modi, aber wenn ich dazwischen waehle, aendert sich die
  // eingezeichnete Linie nicht und gefuehlt auch nicht die der Autos - das muss alles
  // zusammenpassen."
  //
  // SIE AENDERT SICH, und das ist nachgemessen: auf SR3GLR2GR2G2 sitzt der Startpunkt der
  // gezeichneten Linie bei Rundenzeit auf x = 45,9 und bei Kruemmung auf x = 50,5, und die
  // Linien unterscheiden sich um bis zu 7,65 von 8,63 Einheiten Deckel - also um 89 Prozent
  // der nutzbaren halben Bahnbreite. Nicht zu sehen war sie: die Knoepfe stehen in
  // #tab-options (Zeile 7028 des Markups), die einzige gezeichnete Linie in #tab-track
  // (Zeile 7332). Ein Umschalter, dessen Wirkung einen Tab weiter liegt, ist von aussen ein
  // Umschalter ohne Wirkung.
  //
  // ES IST DIESELBE LINIE und keine zweite Rechnung: renderTrackPreview() geht durch
  // buildLine(), genau wie der Editor und wie ghostLine(). Damit kann die gezeigte nicht von
  // der gefahrenen abweichen - was der Kommentar bei buildLine() ausdruecklich zusichert.
  //
  // NUR AUF ANFORDERUNG gezeichnet: renderTrackPreview() kostet gemessen rund 94 ms, weil es
  // Mittellinie, Normalen und die Linie rechnet. Beim Umschalten und beim Oeffnen der Seite
  // ist das nicht zu merken; in refreshTrackPreview() mitzulaufen hiesse, es bei jedem
  // Klick im Streckeneditor zu zahlen.
  function linemodellKarteZeichnen() {
    const halter = $('linemodel-karte');
    if (!halter) return;
    const info = $('linemodel-info');
    // OHNE eigene Strecke die Vorgabe zeigen - dieselbe, auf der die Simulation dann fährt.
    // Ein leeres Feld hier und eine gefahrene Strecke dort waeren zwei Aussagen ueber
    // dasselbe.
    const eigene = currentTrackTiles && currentTrackTiles.length >= 3;
    const tiles = eigene ? currentTrackTiles : (codeToTrack(TRACK_VORGABE_CODE) || {}).tiles;
    if (!tiles || tiles.length < 3) {
      halter.innerHTML = '';
      if (info) info.textContent = t('Keine Strecke eingetragen.');
      return;
    }
    // detailed: true, denn NUR dort zeichnet renderTrackPreview() die Ideallinie - ohne
    // das Flag kommt ein grauer Umriss und sonst nichts, und die Karte waere leer an der
    // Stelle, um die es hier geht. Gemessen: 0 gefaerbte Segmente ohne, 182 mit.
    const r = renderTrackPreview(tiles, null, { detailed: true, mitLinie: true });
    halter.innerHTML = r.html;
    if (!info) return;
    // BEIDE Modelle beziffern, nicht nur das gewaehlte. Die Frage beim Umschalten ist ja
    // "was gewinne ich" - und die ist ohne den Vergleichswert nicht zu beantworten.
    const pts = trackCenterline(tiles);
    const nrm = trackNormals(pts, true);
    const closed = trackSchluss(pts).closed;
    const o = { closed, tiles };
    // ALLE DREI ZEITEN NEBENEINANDER und in derselben Einheit - das ist die Frage beim
    // Umschalten, und sie ist ohne die Vergleichswerte nicht zu beantworten. Vorher stand
    // hier ein einzelner Prozentwert aus lc.gain, der bei jedem Modell etwas anderes
    // bedeutet.
    const cm = (v) => (v / TRACK_UNITS_PER_CM).toFixed(1);
    const teile = [];
    for (const m of ['curvature', 'laptime', 'lateapex']) {
      const L = buildLine(pts, nrm, Object.assign({ model: m }, o));
      teile.push(LINIENMODELL_NAME[m] + ' ' + (L.lapTime ? L.lapTime.toFixed(1) + ' s' : '?')
                 + ' / ' + cm(L.span) + ' cm');
    }
    const n4Text = getLineModel() === 'neon4' ? (() => {
      const L4 = buildLine(pts, nrm, Object.assign({ model: 'neon4' }, o));
      const n4 = L4 && L4.neon4;
      return ' ' + t('Neon 4: {t} s / {c} cm (Außenlage {a} %, Fahrgefühl {f}).')
        .replace('{t}', L4 && L4.lapTime ? L4.lapTime.toFixed(2) : '?')
        .replace('{c}', L4 ? cm(L4.span) : '?')
        .replace('{a}', n4 ? Math.round(n4.maxAussen * 100) : Math.round(npcQuerFaktor() * 100))
        .replace('{f}', n4 ? n4.name : 'Physik');
    })() : '';
    info.textContent = t('{m} ist gewählt. Modellzeit und genutzter Versatz:')
        .replace('{m}', LINIENMODELL_NAME[getLineModel()])
      + ' ' + teile.join(' \u00b7 ') + '. '
      + t('Die Zeiten kommen aus den eingestellten Fahrwerten; die Querbeschleunigung ist '
          + 'darin eine Annahme.')
      + (eigene ? '' : ' ' + t('Gezeigt ist die Vorgabestrecke; im Editor steht noch keine.'))
      + (getLineModel() === 'simulator' ? ' ' + simInfoText() : '')
      + n4Text;
  }
  // v1.0.14: Stand der SIMULATOR-Linie fuer die Vorschau (61-simlinie.js).
  function simInfoText() {
    const s = typeof simStand === 'function' ? simStand() : { laeuft: false };
    if (s.laeuft) return t('SIMULATOR rechnet: {a} von {b} Linien gefahren, bis dahin gilt die Luuke-Linie.')
      .replace('{a}', s.auswertungen).replace('{b}', s.von);
    const e = s.letztes;
    if (e && e.zeit) {
      const luuke = e.saat && e.saat.luuke;
      return t('SIMULATOR: getestetes Beispiel, keine bewiesene Bestlinie. In der Physik gefahren: {z} s je Runde.')
        .replace('{z}', e.zeit.toFixed(2))
        + (luuke ? ' ' + t('Luuke-Linie dort: {l} s.').replace('{l}', luuke.toFixed(2)) : '');
    }
    return t('SIMULATOR: getestetes Beispiel, keine bewiesene Bestlinie.');
  }

  // ---- Linienmodell und Lernen bedienen ----
  //
  // Die Modellwahl geht durch setLineModel(), damit der Editor dieselbe Linie zeichnet, die
  // gefahren wird. Der Zwischenspeicher muss dabei fallen: er haelt sonst die Linie des
  // alten Modells fest, und der Schalter waere ohne Wirkung.
  for (const b of document.querySelectorAll('[data-linemodel]')) {
    b.addEventListener('click', () => {
      const m = b.dataset.linemodel;
      // ghostCfg.lineModel stand hier bis v0.4 daneben und wurde nie gelesen: der echte
      // Zustand liegt in 60-track.js hinter setLineModel(). Ein zweiter Speicherort ohne
      // Leser ist keine Redundanz, sondern eine Falle.
      setLineModel(m);
      lineCache = null;
      for (const o of document.querySelectorAll('[data-linemodel]')) {
        o.classList.toggle('sel', o.dataset.linemodel === m);
      }
      // Editor neu zeichnen: die Linie hat sich gerade geaendert, und die gezeichnete muss
      // die gefahrene sein.
      try { refreshTrackPreview(); } catch (e) { /* Editor nicht im Dokument */ }
      // Und die Vorschau neben der Wahl - das ist die Karte, auf die man dabei sieht.
      try { linemodellKarteZeichnen(); } catch (e) { /* Karte nicht im Dokument */ }
      const lc = ghostLine();
      // Der Prozentwert ist WEG, und das ist eine Berichtigung: lc.gain heisst bei jedem
      // Modell etwas anderes - bei 'laptime' der Gewinn gegen die Kruemmungslinie, bei
      // 'lateapex' der gegen den besten Startpunkt -, und derselbe Satz fuer beide war
      // eine Falschaussage. Verglichen wird in der Vorschau, wo alle drei Zahlen
      // nebeneinander stehen.
      log('Linienmodell: ' + LINIENMODELL_NAME[m]
          + (lc && lc.lapTime ? ', Modellzeit ' + lc.lapTime.toFixed(2) + ' s' : ''),
          'info');
    });
  }

  if ($('ghost-learn-pace')) {
    $('ghost-learn-pace').addEventListener('change', (e) => {
      ghostCfg.learnPace = e.target.checked;
      if (!ghostCfg.learnPace) {
        // Ausschalten heisst zurueck auf Werk: sonst bliebe ein gelernter Faktor stehen,
        // ohne dass irgendwo sichtbar waere, dass er wirkt.
        garage.forEach(c => { c.learn = null; });
        log('NPC-Lernen aus, Faktoren zur\u00fcckgesetzt.', 'info');
      } else {
        // NICHT fuer den Ortungssatz des Fahrerautos: der hat kein Fahrzeugmodell, und
        // eine Tempo-Lernkurve fuer ein Auto, das ein Mensch faehrt, waere eine Kurve ohne
        // Gegenstand. Siehe spielerOrt().
        garage.forEach(c => { if (c.ghost && !c.ghost.nurOrt) learnPropose(c); });
        log('NPC-Lernen an: je Runde ein Versuch, behalten nur wenn schneller und ohne '
            + 'Abgang. Lenkgrenze ' + learnSteerCap().toFixed(2)
            + ((lat.rows && lat.rows.length) ? ' (gemessen).' : ' (Vorgabe, nicht gemessen).'),
            'info');
      }
    });
  }

  // ---- Die Messstaende stehen in 93-testbench.js -------------------------------
  //
  // window.OMEGA_TEST war 2449 Zeilen lang und lag mitten in dieser Datei - 39 % von
  // ihr. Sie heisst "der Ghost-Fahrer" und enthaelt daneben die Garage, die Flaggen,
  // die Lenkmessung und die Controller-Belegung; wer den Fahrer suchte, blaetterte
  // durch die Prueflaeufe hindurch.
  //
  // Der Schnitt ist sauber: der Block ist EIN Ausdruck und haengt an nichts, was nach
  // ihm kommt. Die IIFE geht ueber alle Quelldateien, der Bereich ist also derselbe -
  // die Messstaende sehen weiterhin jede Funktion und jeden Zustand dieser Datei.


  // Ghosts launch on green, not before.
  function launchGhosts() {
    scRennenNr++;                                   // neues Rennen: der Startpunkt des Safety Cars wird neu gemessen
    // v1.0.37: das Safety Car faehrt die erste Runde mit (nicht in Time Attack, Derby, Knockout).
    if (typeof raceMode === 'undefined' || ['laps', 'endurance', 'qualifying', 'practice'].indexOf(raceMode) >= 0) {
      safetyCarStartrunde();
    }
    // v0.10.6: im Bestzeit-Modus fahren nur gesteuerte Autos - die Ghosts bleiben stehen.
    // v1.0.28: ausser auf der Bahn, dort fahren alle NPCs als Challenger (90d-challenger.js).
    if (typeof raceMode !== 'undefined' && raceMode === 'bestzeit') {
      const n = typeof challengerStarten === 'function' ? challengerStarten() : 0;
      if (!n) log('Bestzeit-Modus: NPCs bleiben stehen.', 'info');
      return;
    }
    // Die Seiten des Zieleinlaufs von vorn. Bisher geschah das nur beim Rennstart - wer
    // zweimal "Ghosts losfahren" und "anhalten" drueckt, lief den Zaehler hoch, und ab dem
    // fuenften Einlauf steht die Rollzeit auf ihrem Boden. Dann staffelt nichts mehr.
    finishSeitenZaehlerZuruecksetzen();
    garage.forEach(c => {
      if (c.role === 'ghost') startGhost(c);
      else if (c.role === 'online' && (typeof eoZwillingAktiv === 'function' ? eoZwillingAktiv() : (typeof eoOptionAn !== 'function' || eoOptionAn()))) startGhost(c);
    });
    const n = garage.filter(c => c.role === 'ghost').length;
    // Die haeufigste Ursache fuer "ich starte das Rennen und es passiert nichts": ohne
    // gedruckte Strecke unter dem Auto meldet es NIE einen Streckencode, und mit
    // "Ghost braucht Streckencode" haelt der Ghost dann still. Das stand bisher nur als
    // eine Zeile im Protokoll, wo es niemand sucht. Der Streckenscan ist dafuer NICHT
    // notwendig - der fehlt nur den Vorausblick; entscheidend ist das gedruckte Muster.
    const blind = garage.filter(c => c.role === 'ghost' && !c.lastCodeAt);
    if (blind.length && ghostCfg.needCode) {
      const msg = blind.length === n
        ? 'NPCs stehen: kein Streckencode gelesen. Optionen \u2192 "NPC braucht '
          + 'Streckencode" ausschalten, dann fahren sie auch ohne gedruckte Strecke.'
        : blind.length + ' von ' + n + ' NPCs stehen: kein Streckencode gelesen.';
      log(msg, 'err');
      showHudToast('NPC OHNE STRECKENCODE');
    }
    if (n && !currentTrackTiles.some(t => tileIsCurve(t.type))) {
      log('Warnung: kein Streckenlayout mit Kurven geladen, NPCs können nur geradeaus halten.', 'err');
    }
  }

  // ====================================================================================
  // WELCHES PAD FAEHRT WELCHEN SPIELER?
  // ====================================================================================
  //
  // Die Reihenfolge, in der der Browser die Pads auflistet, IST die Zuordnung: das erste
  // brauchbare fahrt Spieler 1, das naechste andere Spieler 2. Kein Auswahlfeld je Pad, und
  // das ist eine Entscheidung: die Kennungen (`pad.id`) sind bei zwei gleichen Controllern
  // identisch, die Indizes wechseln beim Aus- und Einstecken, und ein Feld, das man nach
  // jedem Neustart neu stellen muss, ist schlechter als ein Knopf zum Tauschen. Den gibt
  // es: padTauschen dreht die beiden um, und die Optionenkachel zeigt, wer gerade welches
  // hat.
  //
  // MIT VORRANG FUER STANDARD-MAPPING, wie bisher: Windows zeigt denselben Controller oft
  // zweimal (einmal gemappt, einmal als rohes HID-Gerät), und das rohe hat sinnlose
  // Achsnummern. Deshalb werden erst die gemappten genommen und die rohen nur, wenn sonst
  // keine da sind - vorher entschied `find()` das fuer ein Pad, jetzt fuer die Liste.
  let padTauschen = false;
  // v0.10.5: "Controller tauschen" ist entfernt (BESTELLT) - auch ein gespeichertes "an"
  // greift nicht mehr. Die Reihenfolge der Pads ergibt sich aus der Rollenvergabe.
  function padTauschenSetzen(v) { padTauschen = false; }
  function padTauschenLesen() { return padTauschen; }
  function padKennung(pad) {
    if (!pad) return '';
    return (pad.index | 0) + '|' + String(pad.id || '').slice(0, 120);
  }
  function padKurzName(pad, pos) {
    if (!pad) return t('keiner');
    const roh = String(pad.id || '').trim();
    const sauber = roh
      .replace(/\s*\([^)]*(?:vendor|product|standard gamepad)[^)]*\)/ig, '')
      .replace(/\s{2,}/g, ' ')
      .trim() || ('Pad ' + ((pos | 0) + 1));
    const usbTag = (/usb/i.test(roh) && !/usb/i.test(sauber)) ? ' USB' : '';
    const kurz = (sauber + usbTag).slice(0, 26);
    return 'Pad ' + ((pos | 0) + 1) + ': ' + kurz;
  }
  function padFindeFuerWahl(wahl, sortiert, belegt) {
    if (!wahl || !sortiert || !sortiert.length) return null;
    const exakt = sortiert.find((p) => !belegt.has(p) && padKennung(p) === wahl);
    if (exakt) return exakt;
    const sep = String(wahl).indexOf('|');
    const idTeil = sep >= 0 ? String(wahl).slice(sep + 1) : '';
    if (idTeil) {
      const nachId = sortiert.find((p) => !belegt.has(p) && String(p.id || '').slice(0, 120) === idTeil);
      if (nachId) return nachId;
    }
    return null;
  }
  function spielerAutoVon(nr) {
    if (nr === 1) return (typeof playerCar !== 'undefined' && playerCar) ? playerCar : null;
    const z = typeof zusatzPlatz === 'function' ? zusatzPlatz(nr) : null;
    return z && z.car ? z.car : null;
  }
  function istImMenueFuerPads() {
    if (typeof konsoleMenue === 'function' && konsoleMenue()) return true;
    if (typeof raceGridOffen === 'function' && raceGridOffen()) return true;
    if (typeof vfAktiv === 'function' && vfAktiv()) return false;
    const tab = typeof kAktiverTab === 'function' ? kAktiverTab() : '';
    return !!tab && tab !== 'race';
  }
  function padVendorProduct(p) {
    const id = String((p && p.id) || '');
    const m = /vendor:\s*([0-9a-f]{4}).*product:\s*([0-9a-f]{4})/i.exec(id) || /^([0-9a-f]{4})-([0-9a-f]{4})-/i.exec(id);
    return m ? (m[1] + ':' + m[2]).toLowerCase() : '';
  }
  function padsSortiert() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const list = Array.from(pads).filter((p) => (typeof istEchtesGamepad === 'function' ? istEchtesGamepad(p) : !!(p && p.connected !== false)));
    const gemappt = list.filter(p => p.mapping === 'standard');
    const roh = list.filter(p => p.mapping !== 'standard');
    if (!gemappt.length) return roh;
    // v2.1.69 (P0-Fix): Windows listet dasselbe Gamepad oft doppelt (einmal 'standard', einmal rohes HID
    // mit derselben Vendor:Product-Kennung). Rohe Doppelgaenger ausfiltern, damit 1 Controller nie 2 Slots belegt.
    const bekannt = new Set(gemappt.map(padVendorProduct).filter(Boolean));
    const eigeneRoh = roh.filter((p) => {
      const vp = padVendorProduct(p);
      return vp && !bekannt.has(vp);
    });
    return gemappt.concat(eigeneRoh);
  }
  function padsAktivBest(sortiert) {
    const gemappt = sortiert.filter(p => p.mapping === 'standard');
    const pool = gemappt.length ? gemappt : sortiert;
    let best = pool[0] || null;
    pool.forEach((p) => { if (best && (p.timestamp || 0) > (best.timestamp || 0)) best = p; });
    return best;
  }
  // v2.1.74: Slot-weite Controller-Zuordnung je Spieler (1..4), damit Controllertausch
  // sowohl mit verbundenen BLE-Autos als auch ohne verbundene Autos / im virtuellen Modus wirkt.
  const SPIELER_PAD_WAHL_KEY = 'omegasim-spieler-padwahl-v1';
  const spielerPadWahl = { 1: '', 2: '', 3: '', 4: '' };
  function spielerPadWahlLaden() {
    try {
      const raw = JSON.parse(localStorage.getItem(SPIELER_PAD_WAHL_KEY) || '{}');
      for (let nr = 1; nr <= SPIELER_MAX; nr++) {
        spielerPadWahl[nr] = typeof raw[nr] === 'string' ? raw[nr] : '';
      }
    } catch (e) { /* privat */ }
  }
  function spielerPadWahlSpeichern() {
    try {
      const out = {};
      for (let nr = 1; nr <= SPIELER_MAX; nr++) {
        if (spielerPadWahl[nr]) out[nr] = spielerPadWahl[nr];
      }
      if (Object.keys(out).length) localStorage.setItem(SPIELER_PAD_WAHL_KEY, JSON.stringify(out));
      else localStorage.removeItem(SPIELER_PAD_WAHL_KEY);
    } catch (e) { /* privat */ }
  }
  function spielerPadWahlSetzen(nr, wahl, sortiert) {
    spielerPadWahl[nr] = wahl || '';
    if (wahl && sortiert && sortiert.length) {
      const zielPad = padFindeFuerWahl(wahl, sortiert, new Set());
      for (let other = 1; other <= SPIELER_MAX; other++) {
        if (other === nr || !spielerPadWahl[other]) continue;
        if (spielerPadWahl[other] === wahl || (zielPad && padFindeFuerWahl(spielerPadWahl[other], sortiert, new Set()) === zielPad)) {
          spielerPadWahl[other] = '';
        }
      }
    }
    spielerPadWahlSpeichern();
  }
  spielerPadWahlLaden();

  function padsFuerSpieler(opt) {
    const sortiert = padsSortiert();
    const out = { p1: null, p2: null, p3: null, p4: null };
    if (!sortiert.length) return out;
    const vergeben = new Set();
    const wahlFuer = (nr) => {
      const c = spielerAutoVon(nr);
      if (c && !c.sim && c.padWahl) return c.padWahl;
      return spielerPadWahl[nr] || '';
    };
    const imMenue = istImMenueFuerPads();
    const alleSlots = !!(opt && opt.alleSlots);
    // Pass 1a: Exakte Controller-Wahl (index|id) je Auto (Garage) oder Spielerplatz (Controllertausch).
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const wahl = wahlFuer(nr);
      if (!wahl) continue;
      const exakt = sortiert.find((p) => !vergeben.has(p) && padKennung(p) === wahl);
      if (exakt) {
        out['p' + nr] = exakt;
        vergeben.add(exakt);
      }
    }
    // Pass 1b: Rueckfall ueber pad.id (falls USB/BT-Index wechselte) — bei baugleichen Pads nicht P1s einzigen Controller wegnehmen.
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      if (out['p' + nr]) continue;
      const wahl = wahlFuer(nr);
      if (!wahl) continue;
      const sep = String(wahl).indexOf('|');
      const idTeil = sep >= 0 ? String(wahl).slice(sep + 1) : '';
      if (!idTeil) continue;
      const kandidaten = sortiert.filter((p) => !vergeben.has(p) && String(p.id || '').slice(0, 120) === idTeil);
      if (!kandidaten.length) continue;
      // Wenn P1 noch keinen Controller hat und genau 1 freier uebrig waere, fuer P2..P4 nicht den letzten Pad wegnehmen, falls P1 im Spiel ist.
      if (nr >= 2 && !out.p1 && (spielerAutoVon(1) || (!alleSlots && imMenue)) && sortiert.length - vergeben.size <= 1) continue;
      const wahlPad = (nr >= 2 && !out.p1 && kandidaten.length > 1) ? kandidaten[kandidaten.length - 1] : kandidaten[0];
      out['p' + nr] = wahlPad;
      vergeben.add(wahlPad);
    }
    const hatManuelleWahl = vergeben.size > 0;
    const mehrAktiv = typeof zweiSpieler !== 'undefined' && zweiSpieler;
    const echtMehr = mehrAktiv && (zusatzAktiv().length > 0 || (typeof VF !== 'undefined' && VF && VF.p2));
    const freie = sortiert.filter((p) => !vergeben.has(p));

    // v2.1.60 / v2.1.69: Im Menue darf P1 niemals ausgesperrt werden (z.B. wenn nur 1 Pad steckt und P2 es manuell gewaehlt hat).
    // Ausnahme alleSlots (Status/Tausch-Ansicht): dort den echten Slot-Zustand ungeschminkt anzeigen.
    if (!alleSlots && imMenue && !out.p1 && !freie.length && sortiert.length > 0) {
      out.p1 = sortiert[0];
      for (let nr = 2; nr <= SPIELER_MAX; nr++) {
        if (out['p' + nr] === out.p1) out['p' + nr] = null;
      }
    }

    // v2.1.60: Sind mehrere Gamepads verbunden, darf im Menue IMMER NUR Spieler 1 (fester Slot p1 bzw.
    // seine gewaehlte Zuordnung) navigieren — kein Uebernehmen durch Pad 2/3/4 per neuerem Zeitstempel!
    // Ebenso strikte Slot-Reihenfolge sobald Mehrspieler aktiv ist oder ein Auto/Slot eine manuelle Wahl hat.
    if (echtMehr || hatManuelleWahl || (imMenue && sortiert.length > 1) || alleSlots) {
      let fi = 0;
      for (let nr = 1; nr <= SPIELER_MAX; nr++) {
        if (!out['p' + nr] && fi < freie.length) out['p' + nr] = freie[fi++];
      }
      if (!mehrAktiv && !alleSlots && !hatManuelleWahl && !(bindSitzung || listeningFor)) {
        out.p2 = null; out.p3 = null; out.p4 = null;
      }
      return out;
    }

    // Einzelfahrt im Cockpit (ohne manuelle Wahl & ohne Zusatzspieler): schlafendes Pad auf Slot 0
    // blockiert aktives Pad auf Slot 1 nicht (v2.0.47).
    const best = padsAktivBest(freie);
    const rest = best ? freie.filter((p) => p !== best) : [];
    if (!mehrAktiv) {
      return { p1: best, p2: null, p3: null, p4: null };
    }
    return { p1: best, p2: rest[0] || null, p3: rest[1] || null, p4: rest[2] || null };
  }

  // ---- v2.1.74: CONTROLLER-STATUSBILDSCHIRM (Vorschlag 2) & CONTROLLERTAUSCH (Vorschlag 3) ----
  let ctrlStatusOffen = false;
  let ctrlSwapOffen = false;
  let ctrlSwapVon = 1;
  let ctrlSwapMit = 2;
  let ctrlSwapBindsWahl = true;
  const CTRL_STATUS_HOLD_MS = 500;
  const CTRL_STATUS_DEADZONE = 0.08;
  const ctrlStatusAktivBis = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const ctrlStatusBasis = { 1: null, 2: null, 3: null, 4: null };
  const ctrlStatusPrev = { 1: null, 2: null, 3: null, 4: null };
  let ctrlStatusDom = null;

  function ctrlStatusIstOffen() { return ctrlStatusOffen; }
  function ctrlSwapIstOffen() { return ctrlSwapOffen; }

  function ctrlStatusSnap(pad) {
    return {
      key: padKennung(pad),
      achsen: Array.prototype.map.call(pad.axes || [], (v) => +v || 0),
      knoepfe: Array.prototype.map.call(pad.buttons || [], (b) => (b && b.value !== undefined ? (+b.value || 0) : (b && b.pressed ? 1 : 0))),
      gedrueckt: Array.prototype.map.call(pad.buttons || [], (b) => !!(b && b.pressed)),
    };
  }

  function ctrlStatusIstKontinuierlich(action, binding, pad) {
    if (!binding || binding.type === 'none') return false;
    if (binding.type === 'axis') return true;
    if (action === 'throttle' || action === 'brake' || action === 'steering') return true;
    if (binding.type === 'button' && pad && padKnopfAnalog(pad, binding.index)) return true;
    return false;
  }

  function ctrlStatusTabelleBauen() {
    const head = $('ctrl-status-head');
    const body = $('ctrl-status-body');
    if (!head || !body) return;
    head.innerHTML = '';
    body.innerHTML = '';
    const dom = {
      colEls: { 1: [], 2: [], 3: [], 4: [] },
      conn: {},
      cells: {},
      ids: {},
    };
    const htr = document.createElement('tr');
    const th0 = document.createElement('th');
    th0.textContent = '';
    htr.appendChild(th0);
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const th = document.createElement('th');
      th.dataset.csCol = String(nr);
      th.textContent = t('Spieler') + ' ' + nr;
      htr.appendChild(th);
      dom.colEls[nr].push(th);
    }
    head.appendChild(htr);

    // Zeile 1: Verbunden (Ja / Nein)
    const trConn = document.createElement('tr');
    const tdConnLbl = document.createElement('td');
    tdConnLbl.textContent = t('Verbunden');
    trConn.appendChild(tdConnLbl);
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const td = document.createElement('td');
      td.dataset.csCol = String(nr);
      td.dataset.csConn = String(nr);
      td.textContent = t('Nein');
      td.className = 'cs-conn-no';
      trConn.appendChild(td);
      dom.colEls[nr].push(td);
      dom.conn[nr] = td;
    }
    body.appendChild(trConn);

    // Funktionszeilen in exakt derselben Reihenfolge wie in Optionen > Controller
    Object.keys(BIND_ACTION_LABELS).forEach((action) => {
      const tr = document.createElement('tr');
      const tdLbl = document.createElement('td');
      tdLbl.textContent = t(BIND_ACTION_LABELS[action]);
      tr.appendChild(tdLbl);
      dom.cells[action] = {};
      for (let nr = 1; nr <= SPIELER_MAX; nr++) {
        const td = document.createElement('td');
        td.dataset.csCol = String(nr);
        td.dataset.csAct = action;
        td.className = 'cs-cell-empty';
        td.textContent = '–';
        tr.appendChild(td);
        dom.colEls[nr].push(td);
        dom.cells[action][nr] = td;
      }
      body.appendChild(tr);
    });

    // Fusszeile: Controller-Systemkennung hochkant (weil oft sehr lang)
    const trId = document.createElement('tr');
    trId.className = 'cs-id-row';
    const tdIdLbl = document.createElement('td');
    tdIdLbl.textContent = t('Controller-ID');
    trId.appendChild(tdIdLbl);
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const td = document.createElement('td');
      td.dataset.csCol = String(nr);
      const div = document.createElement('div');
      div.className = 'cs-id-vert';
      div.textContent = '–';
      td.appendChild(div);
      trId.appendChild(td);
      dom.colEls[nr].push(td);
      dom.ids[nr] = div;
    }
    body.appendChild(trId);
    ctrlStatusDom = dom;
  }

  function ctrlStatusPadAktiv(nr, pad) {
    if (!pad) {
      ctrlStatusBasis[nr] = null;
      ctrlStatusPrev[nr] = null;
      return false;
    }
    const snap = ctrlStatusSnap(pad);
    const basis = ctrlStatusBasis[nr];
    const prev = ctrlStatusPrev[nr];
    if (!basis || basis.key !== snap.key) {
      ctrlStatusBasis[nr] = snap;
      ctrlStatusPrev[nr] = snap;
      return false;
    }
    let aktiv = false;
    for (let i = 0; i < snap.knoepfe.length; i++) {
      const v = snap.knoepfe[i];
      const bv = basis.knoepfe[i] || 0;
      const pv = prev ? (prev.knoepfe[i] || 0) : bv;
      const analog = padKnopfAnalog(pad, i);
      if (Math.abs(v - pv) > CTRL_STATUS_DEADZONE) { aktiv = true; break; }
      if (!analog && snap.gedrueckt[i]) { aktiv = true; break; }
      if (analog && Math.abs(v - bv) > CTRL_STATUS_DEADZONE) { aktiv = true; break; }
    }
    if (!aktiv) {
      for (let i = 0; i < snap.achsen.length; i++) {
        const v = snap.achsen[i];
        const bv = basis.achsen[i] || 0;
        const pv = prev ? (prev.achsen[i] || 0) : bv;
        if (Math.abs(v - pv) > CTRL_STATUS_DEADZONE || Math.abs(v - bv) > 0.14) {
          aktiv = true;
          break;
        }
      }
    }
    ctrlStatusPrev[nr] = snap;
    return aktiv;
  }

  function ctrlStatusAktualisieren(spieler) {
    if (!ctrlStatusOffen) return;
    if (!ctrlStatusDom) ctrlStatusTabelleBauen();
    const dom = ctrlStatusDom;
    if (!dom) return;
    const sp = spieler || padsFuerSpieler({ alleSlots: true });
    const jetzt = performance.now();
    const aktionen = Object.keys(BIND_ACTION_LABELS);
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const pad = sp['p' + nr] || null;
      const connEl = dom.conn[nr];
      if (connEl) {
        const txt = pad ? t('Ja') : t('Nein');
        if (connEl.textContent !== txt) connEl.textContent = txt;
        connEl.classList.toggle('cs-conn-yes', !!pad);
        connEl.classList.toggle('cs-conn-no', !pad);
      }
      if (ctrlStatusPadAktiv(nr, pad)) ctrlStatusAktivBis[nr] = jetzt + CTRL_STATUS_HOLD_MS;
      if (!pad) ctrlStatusAktivBis[nr] = 0;
      const colAktiv = !!pad && jetzt < ctrlStatusAktivBis[nr];
      const colEls = dom.colEls[nr];
      for (let i = 0; i < colEls.length; i++) colEls[i].classList.toggle('cs-col-aktiv', colAktiv);

      const idEl = dom.ids[nr];
      if (idEl) {
        const idTxt = pad && pad.id ? String(pad.id) : '–';
        if (idEl.textContent !== idTxt) {
          idEl.textContent = idTxt;
          idEl.title = pad && pad.id ? String(pad.id) : '';
        }
      }

      const bSet = bindingsVon(nr);
      for (let ai = 0; ai < aktionen.length; ai++) {
        const action = aktionen[ai];
        const td = dom.cells[action][nr];
        if (!td) continue;
        const b = bSet ? bSet[action] : null;
        if (!pad || !b || b.type === 'none') {
          if (td.textContent !== '–') td.textContent = '–';
          td.classList.add('cs-cell-empty');
          td.classList.remove('cs-cell-bin-on', 'cs-cell-axis');
          td.style.boxShadow = '';
          continue;
        }
        td.classList.remove('cs-cell-empty');
        const val = readBindingValue(pad, b);
        if (ctrlStatusIstKontinuierlich(action, b, pad)) {
          td.classList.remove('cs-cell-bin-on');
          td.classList.add('cs-cell-axis');
          let pct = 0, label = '0 %', mag = 0;
          if (action === 'steering') {
            const cl = Math.max(-1, Math.min(1, val));
            pct = Math.round(cl * 100);
            if (Math.abs(cl) < 0.02) pct = 0;
            label = (pct > 0 ? '+' : '') + pct + ' %';
            mag = Math.abs(cl);
          } else {
            const cl = Math.max(0, Math.min(1, val));
            pct = Math.round(cl * 100);
            label = pct + ' %';
            mag = cl;
          }
          if (td.textContent !== label) td.textContent = label;
          td.style.boxShadow = mag > CTRL_STATUS_DEADZONE
            ? 'inset 0 -3px 0 rgba(34, 197, 94, ' + Math.min(1, 0.35 + mag * 0.65).toFixed(2) + ')'
            : '';
        } else {
          td.classList.remove('cs-cell-axis');
          td.style.boxShadow = '';
          const aktiv = val > BUTTON_CAPTURE_THRESHOLD;
          td.classList.toggle('cs-cell-bin-on', aktiv);
          if (td.textContent !== '') td.textContent = '';
        }
      }
    }
  }

  function ctrlStatusOeffnen() {
    if (bindSitzung) {
      if (typeof showHudToast === 'function') showHudToast(t('Erst übernehmen oder abbrechen'));
      return;
    }
    const ov = $('ctrl-status-overlay');
    if (!ov) return;
    listeningFor = null;
    bindRuhe = null;
    ctrlStatusOffen = true;
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      ctrlStatusAktivBis[nr] = 0;
      ctrlStatusBasis[nr] = null;
      ctrlStatusPrev[nr] = null;
    }
    ctrlStatusTabelleBauen();
    ov.hidden = false;
    const sc = $('ctrl-status-scroll');
    if (sc) sc.scrollTop = 0;
    startPadLoop();
    ctrlStatusAktualisieren(padsFuerSpieler({ alleSlots: true }));
  }

  function ctrlStatusSchliessen() {
    const ov = $('ctrl-status-overlay');
    if (ov) ov.hidden = true;
    ctrlStatusOffen = false;
    bindSperreBisLos = true;
  }

  function ctrlSwapHwId(pad) {
    return pad && pad.id ? String(pad.id).trim() : '';
  }

  function ctrlSwapRender() {
    const vonRow = $('ctrl-swap-von-row');
    const mitRow = $('ctrl-swap-mit-row');
    if (vonRow) {
      vonRow.querySelectorAll('.ctrl-swap-btn').forEach((b) => {
        b.classList.toggle('sel', Number(b.dataset.swapVon) === ctrlSwapVon);
      });
    }
    if (mitRow) {
      mitRow.querySelectorAll('.ctrl-swap-btn').forEach((b) => {
        b.classList.toggle('sel', Number(b.dataset.swapMit) === ctrlSwapMit);
      });
    }
    const sortiert = padsSortiert();
    const sp = padsFuerSpieler({ alleSlots: true });
    const padA = sp['p' + ctrlSwapVon] || null;
    const padB = sp['p' + ctrlSwapMit] || null;
    const idA = ctrlSwapHwId(padA);
    const idB = ctrlSwapHwId(padB);
    const verschiedeneHw = idA !== idB;
    const info = $('ctrl-swap-info');
    if (info) {
      const beschreib = (nr, p) => {
        const pos = p ? sortiert.indexOf(p) : -1;
        const name = p ? padKurzName(p, pos >= 0 ? pos : 0) : t('kein Controller verbunden');
        const voll = p && p.id ? ' (' + String(p.id).slice(0, 64) + ')' : '';
        return t('Spieler') + ' ' + nr + ': ' + name + (p ? voll : '');
      };
      info.innerHTML = '';
      const d1 = document.createElement('div');
      d1.textContent = beschreib(ctrlSwapVon, padA);
      const d2 = document.createElement('div');
      d2.textContent = beschreib(ctrlSwapMit, padB);
      info.appendChild(d1);
      info.appendChild(d2);
    }
    const cb = $('ctrl-swap-binds');
    const wrap = $('ctrl-swap-binds-wrap');
    const hint = $('ctrl-swap-binds-hint');
    if (cb) {
      if (verschiedeneHw) {
        cb.checked = true;
        cb.disabled = true;
      } else {
        cb.disabled = false;
        cb.checked = ctrlSwapBindsWahl;
      }
    }
    if (wrap) wrap.classList.toggle('gesperrt', verschiedeneHw);
    if (hint) {
      hint.textContent = verschiedeneHw
        ? t('Unterschiedliche Controller-Typen: Zuweisungen werden immer mitgetauscht.')
        : t('Gleicher Controller-Typ: Abwählen, um persönliche Belegungen beim jeweiligen Spieler zu belassen.');
    }
    const go = $('ctrl-swap-go');
    if (go) go.disabled = (ctrlSwapVon === ctrlSwapMit);
  }

  function ctrlSwapOeffnen() {
    if (bindSitzung) {
      if (typeof showHudToast === 'function') showHudToast(t('Erst übernehmen oder abbrechen'));
      return;
    }
    const ov = $('ctrl-swap-overlay');
    if (!ov) return;
    listeningFor = null;
    bindRuhe = null;
    ctrlSwapVon = bindEditSpieler;
    ctrlSwapMit = bindEditSpieler === 1 ? 2 : 1;
    ctrlSwapBindsWahl = true;
    ctrlSwapOffen = true;
    ov.hidden = false;
    startPadLoop();
    ctrlSwapRender();
  }

  function ctrlSwapSchliessen() {
    const ov = $('ctrl-swap-overlay');
    if (ov) ov.hidden = true;
    ctrlSwapOffen = false;
    bindSperreBisLos = true;
  }

  function ctrlSwapAusfuehren(a, b, tauscheBinds) {
    const nrA = Number(a) | 0, nrB = Number(b) | 0;
    if (nrA < 1 || nrA > SPIELER_MAX || nrB < 1 || nrB > SPIELER_MAX || nrA === nrB) return false;
    const sp = padsFuerSpieler({ alleSlots: true });
    const padA = sp['p' + nrA] || null;
    const padB = sp['p' + nrB] || null;
    const idA = ctrlSwapHwId(padA);
    const idB = ctrlSwapHwId(padB);
    const effektivTauscheBinds = (idA !== idB) ? true : !!tauscheBinds;

    // Alle 4 aktuellen Slot-Zuordnungen einfrieren, damit unbeteiligte Spieler ihr Pad behalten.
    const ziel = {};
    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      const p = sp['p' + nr] || null;
      ziel[nr] = p ? padKennung(p) : (spielerPadWahl[nr] || '');
    }
    const tmp = ziel[nrA];
    ziel[nrA] = ziel[nrB];
    ziel[nrB] = tmp;

    for (let nr = 1; nr <= SPIELER_MAX; nr++) {
      spielerPadWahl[nr] = ziel[nr] || '';
      const car = spielerAutoVon(nr);
      if (car && !car.sim && (nr === nrA || nr === nrB || car.padWahl)) {
        car.padWahl = spielerPadWahl[nr];
        if (typeof carRolleMerken === 'function') carRolleMerken(car);
      }
    }
    spielerPadWahlSpeichern();

    // Belegungs-Cache vor dem Speichern auf die neuen Controller-IDs umhaengen, damit
    // padBelegungAbgleichen() den Tausch im naechsten Takt nicht wieder ueberschreibt.
    padBelegungFuer[nrA] = idB ? idB.slice(0, 120) : null;
    padBelegungFuer[nrB] = idA ? idA.slice(0, 120) : null;

    if (effektivTauscheBinds) {
      const liveA = bindingsVon(nrA);
      const liveB = bindingsVon(nrB);
      const kopieA = JSON.parse(JSON.stringify(liveA));
      const kopieB = JSON.parse(JSON.stringify(liveB));
      for (const k of Object.keys(liveA)) delete liveA[k];
      for (const k of Object.keys(liveB)) delete liveB[k];
      Object.assign(liveA, kopieB);
      Object.assign(liveB, kopieA);
    }
    saveBindingsVon(nrA);
    saveBindingsVon(nrB);

    renderBindTable();
    padStatusAnzeigen(padsSortiert());
    if (typeof zweiSpielerKachelZeichnen === 'function') zweiSpielerKachelZeichnen();
    const garTab = $('tab-garage');
    if (garTab && garTab.classList.contains('active') && typeof renderGarage === 'function') renderGarage();
    if (ctrlSwapOffen) ctrlSwapRender();
    log('Controller getauscht: Spieler ' + nrA + ' <-> Spieler ' + nrB
      + (effektivTauscheBinds ? ' (inkl. Zuweisungen)' : ' (Belegungen beibehalten)'), 'info');
    if (typeof showHudToast === 'function') {
      showHudToast(t('Controller Spieler {a} ↔ Spieler {b} getauscht').replace('{a}', String(nrA)).replace('{b}', String(nrB)));
    }
    return true;
  }

  if ($('ctrl-status-btn')) $('ctrl-status-btn').addEventListener('click', ctrlStatusOeffnen);
  if ($('ctrl-status-back')) $('ctrl-status-back').addEventListener('click', ctrlStatusSchliessen);
  if ($('ctrl-swap-btn')) $('ctrl-swap-btn').addEventListener('click', ctrlSwapOeffnen);
  if ($('ctrl-swap-back')) $('ctrl-swap-back').addEventListener('click', ctrlSwapSchliessen);
  if ($('ctrl-swap-von-row')) {
    $('ctrl-swap-von-row').querySelectorAll('.ctrl-swap-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctrlSwapVon = Number(btn.dataset.swapVon) || 1;
        ctrlSwapRender();
      });
    });
  }
  if ($('ctrl-swap-mit-row')) {
    $('ctrl-swap-mit-row').querySelectorAll('.ctrl-swap-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctrlSwapMit = Number(btn.dataset.swapMit) || 2;
        ctrlSwapRender();
      });
    });
  }
  if ($('ctrl-swap-binds')) {
    $('ctrl-swap-binds').addEventListener('change', (e) => {
      ctrlSwapBindsWahl = !!e.target.checked;
    });
  }
  if ($('ctrl-swap-go')) {
    $('ctrl-swap-go').addEventListener('click', () => {
      const cb = $('ctrl-swap-binds');
      ctrlSwapAusfuehren(ctrlSwapVon, ctrlSwapMit, cb ? cb.checked : true);
    });
  }

  // ---- Die Bedienung der Kachel "2 Spieler" ---------------------------------------
  //
  // Zwei Ankreuzfelder und zwei Textzeilen. Die Felder werden von 98b-sicherung.js von
  // selbst gespeichert und wiederhergestellt (es findet jedes input[id] in einer .opt-row
  // unter #tab-options), und presetSet() feuert dabei 'change' - deshalb genuegt HIER ein
  // Zuhoerer, und es braucht keine eigene Ablage.
  //
  // WARUM DIE LISTE GETAKTET WIRD und nicht auf ein Ereignis wartet: die Gamepad-API
  // liefert keine verlaessliche Meldung, wenn sich ein Pad nach dem ersten Knopfdruck
  // anmeldet ('gamepadconnected' kommt, 'gamepaddisconnected' bei manchen Pads nicht).
  // Eine Sekunde ist fuer eine Anzeige, auf die man beim Einrichten schaut, genug - und
  // sie laeuft nur, wenn die Unterseite offen ist. Genau dafuer gibt es unterseiteOffen().
  function zweiSpielerKachelZeichnen() {
    const padZeile = $('zwei-pads');
    if (padZeile) {
      const sortiert = padsSortiert();
      const spieler = padsFuerSpieler();
      // Der NAME und nicht nur die Zahl: wer zwei verschiedene Pads anschliesst, will
      // sehen, welches welches ist - "Controller 1" sagt darueber nichts.
      const nenn = (pad) => pad ? String(pad.id).slice(0, 40) : 'keiner';
      padZeile.textContent = sortiert.length === 0
        ? 'Kein Controller erkannt.'
        : 'Auto 1: ' + nenn(spieler.p1) + ' — Auto 2: ' + nenn(spieler.p2)
          + (spieler.p3 || zusatzPlatz(3).car ? ' — Auto 3: ' + nenn(spieler.p3) : '')
          + (spieler.p4 || (zusatzPlatz(4) && zusatzPlatz(4).car) ? ' — Auto 4: ' + nenn(spieler.p4) : '')
          + (sortiert.length === 1 ? ' (nur ein Controller erkannt)' : '');
    }
    const autoZeile = $('zwei-autos');
    if (autoZeile) {
      const eins = playerCar ? garageLabel(playerCar) : 'keins';
      const zwei = playerCar2 ? garageLabel(playerCar2) : 'keins';
      const drei = zusatzPlatz(3).car ? ' — Auto 3: ' + garageLabel(zusatzPlatz(3).car) : '';
      const vier = zusatzPlatz(4) && zusatzPlatz(4).car ? ' — Auto 4: ' + garageLabel(zusatzPlatz(4).car) : '';
      autoZeile.textContent = zweiSpieler
        ? 'Auto 1: ' + eins + ' — Auto 2: ' + zwei + drei + vier
          + (playerCar2 ? '' : ' (in der Garage einem Auto die Rolle "Spieler 2" geben)')
        : 'Der Modus ist aus.';
    }
  }

  if ($('opt-zwei-an')) {
    $('opt-zwei-an').addEventListener('change', (e) => {
      zweiSpielerAutoAn = false;
      zweiSpielerSetzen(e.target.checked);
      zweiSpielerKachelZeichnen();
    });
  }
  if ($('opt-zwei-tausch')) {
    $('opt-zwei-tausch').addEventListener('change', (e) => {
      padTauschenSetzen(e.target.checked);
      zweiSpielerKachelZeichnen();
    });
  }
  setInterval(() => {
    // Nur bei offener Unterseite. Ein Takt, der im Fahren durch die Pad-Liste laeuft, waere
    // Arbeit fuer eine Anzeige, die niemand sieht - und der Sendetakt hat Vorrang.
    const seite = $('sub-opt-zwei');
    if (seite && seite.classList.contains('on')) zweiSpielerKachelZeichnen();
  }, 1000);

  // ---- Der ganze Eingang von Spieler 2 -------------------------------------------
  //
  // Dieselben Bindungen wie Spieler 1, und zwar dasselbe Objekt: zwei Controller mit
  // verschiedenen Belegungen waeren zwei Tabellen, zwei Speicherorte und zwei Stellen zum
  // Vergessen. Wer auf gleichen Pads spielt, will ohnehin gleiche Knoepfe.
  //
  // Geschrieben wird DIREKT auf p2Steer/p2Throttle und nicht ueber applySteerInput(): die
  // Schiedsstelle in 30-input.js verteilt EIN Paar Werte unter mehreren Quellen, und
  // Spieler 2 hat nur eine Quelle. Sie hier mitzubenutzen hiesse, dass sein Gas das von
  // Spieler 1 ueberschreibt.
  // Die Flankenmerker (Schalten, Licht, Lichthupe, Box, Reifen, Tank) stehen seit v0.9.17
  // im Spielerplatz (z.prev), weil Spieler 3 denselben Weg nimmt.
  function pollPad2(pad) { pollPadZusatz(pad, zusatzPlatz(2)); }
  function pollPadZusatz(pad, z, spielerObj) {
    const pv = z.prev;
    if (!pad) {
      // Kein zweites Pad: Spieler 2 steht. Ohne diese zwei Zeilen behielte er den letzten
      // Wert und faehrt weiter, wenn man den Controller abzieht - genau der Fehler, der in
      // diesem Projekt schon einmal ein Auto von allein fahren liess.
      z.steer = 0; z.throttle = 0;
      if (z.nr === 2 && typeof vfStickSetzenP2 === 'function') vfStickSetzenP2(null, null);
      if (typeof gasBremseRueckwaertsPruefen === 'function') gasBremseRueckwaertsPruefen(0, 0, z);   // Haltezeit-Uhr zuruecksetzen
      return;
    }
    // v1.1.45: waehrend einer Abgleich-Sitzung (und bis alles losgelassen ist) tut dieses Pad nichts anderes.
    if (bindSitzung || bindSperreBisLos) {
      bindPadSitzung(pad, z.nr, spielerObj);
      z.steer = 0; z.throttle = 0;
      return;
    }
    if (listeningFor && bindEditSpieler === z.nr) {
      z.steer = 0; z.throttle = 0;
      tryCaptureBinding(pad);
      return;
    }
    // v2.1.69 (P1-Fix): Nur Spieler 1 bedient Menues, Modals, Startaufstellung und Rennpause!
    // Solange ein Menue/Modal/Rennpause offen ist, fahren P2..P4 nicht und loesen keine Aktionen aus.
    const menuBlock = istImMenueFuerPads()
      || (typeof rennPauseAktiv === 'function' && rennPauseAktiv())
      || (typeof studieTestAktiv === 'function' && studieTestAktiv())
      || (typeof meisterOffen === 'function' && meisterOffen())
      || (typeof raumDsOffen === 'function' && raumDsOffen());
    if (menuBlock) {
      z.steer = 0; z.throttle = 0;
      if (z.nr === 2 && typeof vfStickSetzenP2 === 'function') vfStickSetzenP2(null, null);
      if (typeof gasBremseRueckwaertsPruefen === 'function') gasBremseRueckwaertsPruefen(0, 0, z);
      pv.down = readBindingValue(pad, z.bindings.downshift) > BUTTON_CAPTURE_THRESHOLD;
      pv.up = readBindingValue(pad, z.bindings.upshift) > BUTTON_CAPTURE_THRESHOLD;
      pv.flash = readBindingValue(pad, z.bindings.lightflash) > BUTTON_CAPTURE_THRESHOLD;
      pv.head = readBindingValue(pad, z.bindings.headlights) > BUTTON_CAPTURE_THRESHOLD;
      pv.pit = readBindingValue(pad, z.bindings.yellowflag) > BUTTON_CAPTURE_THRESHOLD;
      if (z.bindings.tyreSelect) pv.tyre = readBindingValue(pad, z.bindings.tyreSelect) > BUTTON_CAPTURE_THRESHOLD;
      if (z.bindings.fuelSelect) pv.fuel = readBindingValue(pad, z.bindings.fuelSelect) > BUTTON_CAPTURE_THRESHOLD;
      return;
    }
    let gas = applyDeadzone(Math.max(0, readBindingValue(pad, z.bindings.throttle)), TRIGGER_DEADZONE);
    let bremse = applyDeadzone(Math.max(0, readBindingValue(pad, z.bindings.brake)), TRIGGER_DEADZONE);
    [gas, bremse] = rennPauseFilterGas(z.nr, gas, bremse);
    z.steer = applyDeadzone(readBindingValue(pad, z.bindings.steering));
    if (!rennPauseLenkung("p" + z.nr, z.steer)) z.steer = 0;
    // Gas und Bremse getrennt pruefen, BEVOR sie zu einer Zahl werden (siehe 50-drive.js).
    const gbUeber = (typeof gasBremseRueckwaertsPruefen === 'function') ? gasBremseRueckwaertsPruefen(gas, bremse, z) : null;
    z.throttle = gbUeber !== null ? gbUeber : gas - bremse;
    if (z.nr === 2 && typeof vfAktiv === 'function' && vfAktiv() && typeof vfStickSetzenP2 === 'function') vfStickSetzenP2(pad, z.bindings);
    // Schalten, flankengetriggert wie bei Spieler 1 — anhand des EIGENEN Fahrgefuehls (spielerPhysikAn).
    const physZ = typeof spielerPhysikAn === 'function' ? spielerPhysikAn(z) : physicsEnabled;
    const abNow = readBindingValue(pad, z.bindings.downshift) > BUTTON_CAPTURE_THRESHOLD;
    const aufNow = readBindingValue(pad, z.bindings.upshift) > BUTTON_CAPTURE_THRESHOLD;
    if (abNow && !pv.down && physZ && !z.motor.state.isShifting) {
      z.motor.triggerShift(-1);
    }
    if (aufNow && !pv.up && physZ && !z.motor.state.isShifting) {
      z.motor.triggerShift(1);
    }
    pv.down = abNow; pv.up = aufNow;

    // ---- LICHT, LICHTHUPE, BOXENSTOPP - DIESELBE BELEGUNG WIE SPIELER 1 -------------
    //
    // BESTELLT: "Spieler 2 soll auch funktionierende Knoepfe haben fuer: Licht,
    // Boxenstopp, Lichthupe (Belegung auf Gamepad wie Spieler 1)."
    //
    // `bindings` ist EIN gemeinsames Objekt (siehe die Begruendung am Kopf dieser
    // Funktion: "Dieselben Bindungen wie Spieler 1 ... Wer auf gleichen Pads spielt,
    // will ohnehin gleiche Knoepfe"), also liest Spieler 2 dieselben Tasten wie Spieler 1
    // - nur an SEINEM Pad.
    //
    // Lichthupe: eigener Zustand (triggerHeadlightFlash2 in 70-race.js) und keine
    // Erweiterung der Lichthupe von Auto 1 - sie ist die Absicht EINES Fahrers an das
    // Auto vor IHM, und ein gemeinsamer Zustand liesse Spieler 1s Knopf auch Auto 2s
    // Licht blitzen lassen.
    const flashNow2 = readBindingValue(pad, z.bindings.lightflash) > BUTTON_CAPTURE_THRESHOLD;
    if (flashNow2 && !pv.flash) flashVon(z);
    pv.flash = flashNow2;

    // Licht an/aus ist jetzt SEIN EIGENES Licht (z.licht) und nicht mehr das von
    // Auto 1 - siehe die Begruendung bei z.licht in 50-drive.js. Kein Kaestchen zum
    // Mitziehen: #dash-head-toggle gehoert allein Auto 1.
    const headNow2 = readBindingValue(pad, z.bindings.headlights) > BUTTON_CAPTURE_THRESHOLD;
    if (headNow2 && !pv.head) {
      z.licht = !z.licht;
      showHudToast('P' + z.nr + ': ' + (z.licht ? t('Licht an') : t('Licht aus')));
    }
    pv.head = headNow2;

    // Boxenstopp: BESTELLT "pitbutton bei beiden auf X". Derselbe Griff wie bei Spieler 1
    // (bindings.yellowflag = Kreuz/X) - er fordert an und bricht bei erneutem Druck ab,
    // genau wie bei Spieler 1.
    const pitstopNow2 = readBindingValue(pad, z.bindings.yellowflag) > BUTTON_CAPTURE_THRESHOLD;
    if (pitstopNow2 && !pv.pit) boxAnfordernVon(z);
    pv.pit = pitstopNow2;
    // Reifen- und Tankwahl fuer Auto 2 an SEINEM Pad, dieselben Tasten wie bei Auto 1.
    if (z.bindings.tyreSelect) {
      const tyre2 = readBindingValue(pad, z.bindings.tyreSelect) > BUTTON_CAPTURE_THRESHOLD;
      if (tyre2 && !pv.tyre) pitMischungWeiterVon(z);
      pv.tyre = tyre2;
    }
    if (z.bindings.fuelSelect) {
      const fuel2 = readBindingValue(pad, z.bindings.fuelSelect) > BUTTON_CAPTURE_THRESHOLD;
      if (fuel2 && !pv.fuel) tankZielWeiterVon(z);
      pv.fuel = fuel2;
    }
  }

  // ---- DAS GAMEPAD DIREKT AUS DER APP (v0.10.4) -----------------------------------
  //
  // GEMELDET: "Latenz in der APK ist langsamer als im Browser." In der App kommt das Web-
  // Gamepad ueber den Android-Hauptthread, den sich die WebView mit allen Bluetooth-Meldungen
  // teilt. Die APK legt die Achsen jedes Stick-Ereignisses direkt ab (OmegaPadNativ.java);
  // hier werden die vier Stickachsen und die zwei Trigger des EINEN Controllers damit
  // ueberschrieben. Knoepfe und Steuerkreuz bleiben beim Web-Gamepad (sie sind
  // Flankenereignisse, keine Dauerwerte). Mit zwei Controllern (Spieler 2/3) nicht - die
  // Zuordnung Android-Geraet -> Web-Gamepad-Nummer ist nicht sicher.
  const padNativLage = { an: false, letzte: null };
  function padNativ(pad) {
    padNativLage.an = false;
    const o = window.OmegaPad;
    // v2.1.60: Sobald mehr als 1 echtes Gamepad verbunden ist, nativen Einzelgeraete-Direktweg
    // strikt aus lassen, damit ein 2./3./4. Pad niemals ueber OmegaPad in Spieler 1 hineinmischt.
    const mehrPad = padsSortiert().length > 1;
    // DIAGNOSE (temporaer, Latenz): ein paar Mal ausgeben, warum der Direktweg nicht greift.
    if (window.MT_DIAG && window.MT_DIAG.padLog < 3) {
      let dw = null, grund;
      if (!pad) grund = 'kein Web-Pad';
      else if (!o || typeof o.lesen !== 'function') grund = 'kein OmegaPad/lesen';
      else if (pad.mapping !== 'standard') grund = 'mapping=' + pad.mapping;
      else if (mehrPad) grund = 'zweiSpieler-Modus (mehrere Pads)';
      else {
        try { dw = String(o.lesen()).split(',').map(Number); } catch (e) { dw = null; }
        if (!dw || dw.length < 8) grund = 'lesen() leer';
        else if (dw[7] !== 1) grund = 'geraete=' + dw[7];
        else if (!(dw[6] >= 0)) grund = 'alter=' + dw[6] + ' (noch kein Ereignis)';
        else grund = 'unbekannt';
      }
      window.MT_DIAG.padLog++;
      log('[Pad-Diagnose] Direktweg aus: ' + grund + (dw ? ' · geraete=' + dw[7] + ' · ereignisse=' + dw[8] : ''), 'warn');
    }
    if (!pad || !o || typeof o.lesen !== 'function' || pad.mapping !== 'standard') return pad;
    if (mehrPad) return pad;
    let w;
    try { w = String(o.lesen()).split(',').map(Number); } catch (e) { return pad; }
    padNativLage.letzte = w;
    if (w.length < 8 || w[7] !== 1 || !(w[6] >= 0)) return pad;
    padNativLage.an = true;
    const axes = Array.from(pad.axes || []);
    axes[0] = w[0]; axes[1] = w[1]; axes[2] = w[2]; axes[3] = w[3];
    const buttons = Array.from(pad.buttons || []);
    const trig = (i, v) => { if (buttons[i]) buttons[i] = { pressed: v > 0.1, touched: v > 0, value: v }; };
    trig(6, w[4]); trig(7, w[5]);
    return { id: pad.id, index: pad.index, mapping: pad.mapping, connected: pad.connected,
             timestamp: pad.timestamp, axes, buttons, vibrationActuator: pad.vibrationActuator };
  }
  function padNativInfo() {
    const w = padNativLage.letzte;
    if (!window.OmegaPad) return null;
    return { an: padNativLage.an, geraete: w ? w[7] : 0, ereignisse: w ? w[8] : 0, zustellMs: w ? w[9] : null };
  }
  // v1.6.20 (aus gnen54s testversion, 22.11.): PAD-DIAGNOSE. Merkt je Takt, wo pollGamepad aussteigt und was das Pad
  // meldet; padDiagText() zeigt es (virtuell: F8 oder Knopf in der Leiste). Fuer Pads wie den EasySMX X05, deren
  // Trigger in Ruhe 0,5 melden: zeigt bei Achsen die gelernte Ruhelage und Spanne.
  let padDiag = { grund: 'noch kein Takt', t: 0 };
  function padDiagSetzen(grund, pad, gas, bremse, lenk) {
    padDiag = { grund, t: performance.now(), id: pad ? String(pad.id) : '', mapping: pad ? pad.mapping : '', gas, bremse, lenk,
      knoepfe: pad ? [...(pad.buttons || [])].map((b, i) => (b && (b.pressed || b.value > 0) ? i + (b.value < 1 ? '(' + (+b.value).toFixed(2) + ')' : '') : -1)).filter((i) => i !== -1) : [],
      achsen: pad ? [...(pad.axes || [])].map((v) => +v.toFixed(2)) : [] };
  }
  function padDiagText() {
    const alle = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    const d = padDiag, alt = performance.now() - d.t;
    const f2 = (v) => (typeof v === 'number' ? v.toFixed(2) : '?');
    const b = (x) => (x && x.type !== 'none' ? x.type + ' ' + x.index + (x.unten ? ' (nach vorn)' : '')
      + (x.type === 'axis' ? ' (Ruhe ' + f2(x.ruhe) + ', ' + f2(x.min) + '..' + f2(x.max) + (x.invert ? ', inv' : '') + ')' : '') : '-');
    const z = (x) => (typeof x === 'number' ? x.toFixed(2) : '-');
    return [
      'Pads: ' + (alle.length ? alle.map((q) => q.index + ' ' + String(q.id).slice(0, 50) + ' [' + (q.mapping || 'roh') + ']').join(' | ') : 'keins'),
      'Takt: ' + (alt > 500 ? 'seit ' + Math.round(alt) + ' ms kein Takt!' : 'laeuft'),
      'Ausstieg: ' + d.grund,
      'Pad: ' + (d.id ? d.id.slice(0, 60) + ' [' + (d.mapping || 'roh') + ']' : '-'),
      'Gas: ' + b(bindings.throttle), 'Bremse: ' + b(bindings.brake), 'Lenkung: ' + b(bindings.steering),
      'Werte: Gas ' + z(d.gas) + ', Bremse ' + z(d.bremse) + ', Lenkung ' + z(d.lenk),
      'Knoepfe: ' + ((d.knoepfe || []).join(' ') || '-') + '   Achsen: ' + (d.achsen || []).join(' '),
      'Pause: ' + (typeof rennPauseAktiv === 'function' && rennPauseAktiv() ? 'AN' : 'aus')
        + ', Abgleich-Sperre: ' + (bindSitzung || bindSperreBisLos ? 'JA' : 'nein'),
      'Ausgang: Lenkung ' + z(steerX) + ', Gas ' + z(throttleY),
    ].join('\n');
  }
  function pollGamepad() {
    const imBindEdit = !!(bindSitzung || listeningFor || ctrlStatusOffen || ctrlSwapOffen);
    const spieler = padsFuerSpieler(imBindEdit ? { alleSlots: true } : undefined);
    if (spieler.p1) spieler.p1 = padNativ(spieler.p1);
    padBelegungAbgleichen(spieler);
    // v1.1.45: nach einer Abgleich-Sitzung erst wieder reagieren, wenn an KEINEM Pad noch eine Taste gehalten wird.
    if (bindSperreBisLos && !bindSitzung && !ctrlStatusOffen && !ctrlSwapOffen) {
      const alle = [spieler.p1].concat(zusatzPlaetze().map((z) => spieler['p' + z.nr])).filter(Boolean);
      if (alle.every(padAllesLos)) bindSperreBisLos = false;
    }
    // v2.1.74: Auf dem Controller-Status- und Controllertausch-Bildschirm reagieren
    // weder Menue-Navigation noch Fahren auf Gamepad-Eingaben (nur Live-Anzeige).
    if (ctrlStatusOffen || ctrlSwapOffen) {
      releaseInput(SRC.PAD);
      prevLightFlash = false;
      for (const z of zusatzPlaetze()) {
        z.steer = 0; z.throttle = 0;
        if (typeof gasBremseRueckwaertsPruefen === 'function') gasBremseRueckwaertsPruefen(0, 0, z);
      }
      if (ctrlStatusOffen) ctrlStatusAktualisieren(spieler);
      padDiagSetzen(ctrlStatusOffen ? 'Controller-Status (Eingaben blockiert)' : 'Controllertausch (Eingaben blockiert)', spieler.p1 || null);
      return;
    }
    // Spieler 2..4 zuerst, und ohne Bedingung auf `pad`: ihr Eingang muss auch dann auf null
    // gehen, wenn Spieler 1 gar kein Pad hat (der Rumpf darunter kehrt dann frueh zurueck).
    // v2.0.47 / v2.1.60: Ist kein Spieler-1-Auto vergeben, aber genau ein Zusatzspieler-Auto und
    // genau 1 Controller verbunden (ohne abweichende manuelle Wahl), faehrt dieser im Cockpit ueber p1 mit.
    const aktivZ = zweiSpieler ? zusatzAktiv() : [];
    const padAnzahl = padsSortiert().length;
    const alleinZ = (!playerCar && aktivZ.length === 1 && padAnzahl === 1 && spieler.p1 && !spieler['p' + aktivZ[0].nr]
      && !(aktivZ[0].car && aktivZ[0].car.padWahl)
      && !(typeof VF !== 'undefined' && VF && VF.aktiv)
      && !(typeof konsoleMenue === 'function' && konsoleMenue())) ? aktivZ[0] : null;
    for (const z of zusatzPlaetze()) {
      const zPad = spieler['p' + z.nr] || (z === alleinZ ? spieler.p1 : null);
      if (zweiSpieler) {
        pollPadZusatz(zPad, z, spieler);
      } else {
        // v2.1.60: Auch wenn zweiSpieler noch aus ist, Tastenbelegung fuer Spieler 2..4 direkt an deren Pad erfassen!
        if ((bindSitzung || bindSperreBisLos || (listeningFor && bindEditSpieler === z.nr)) && zPad) {
          if (bindSitzung || bindSperreBisLos) bindPadSitzung(zPad, z.nr, spieler);
          else if (listeningFor && bindEditSpieler === z.nr) tryCaptureBinding(zPad);
        }
        z.steer = 0; z.throttle = 0;
        if (typeof gasBremseRueckwaertsPruefen === 'function') gasBremseRueckwaertsPruefen(0, 0, z);
      }
    }
    const pad = spieler.p1;
    if (!pad) {
      // Do NOT tear the loop down here: a Bluetooth pad can drop out of the snapshot for
      // a frame or two, and killing the loop on that would need a fresh connect event to
      // ever come back. Keep polling, just neutralise the inputs meanwhile.
      if (padConnected) {
        releaseInput(SRC.PAD);
        prevLightFlash = false;
        if (typeof VF !== 'undefined' && VF) VF.motoPad = null;
      }
      padConnected = false;
      padDiagSetzen('kein Pad fuer Spieler 1', null);
      return;
    }
    padConnected = true;
    padLastPollTime = performance.now();
    // v1.1.45: Abgleich-Sitzung - das Pad erfasst nur, sonst nichts (siehe bindPadSitzung).
    if ((bindSitzung || bindSperreBisLos) && bindPadSitzung(pad, 1, spieler)) {
      releaseInput(SRC.PAD); padDiagSetzen('Abgleich-Sitzung / warte bis alle Tasten los', pad);
      return;
    }
    if (!(listeningFor && bindEditSpieler < 2) && rennPauseTaste(pad, bindings, 1)) {
      releaseInput(SRC.PAD); padDiagSetzen('Rennpause', pad); return;
    }
    // Startaufstellung offen: das Steuerkreuz waehlt den Knopf (X bestaetigt, flagTasteTick).
    if (typeof raceGridOffen === 'function' && raceGridOffen()) {
      const r = (padDpad(pad, 'left') || padDpad(pad, 'up')) ? -1
        : ((padDpad(pad, 'right') || padDpad(pad, 'down')) ? 1 : 0);
      if (r && !gridPadVorher) raceGridFokus(r);
      gridPadVorher = !!r;
    } else gridPadVorher = false;
    // Meisterschaft offen: Steuerkreuz und Tasten gehoeren ihrem Schirm (73-meisterschaft.js).
    if (typeof meisterPad === 'function' && meisterPad(pad)) { padDiagSetzen('Meisterschaft-Schirm', pad); return; }
    // Reaktionstest der Studie: das Pad gehoert dem Test (er fragt es selbst ab).
    if (typeof studieTestAktiv === 'function' && studieTestAktiv()) { padDiagSetzen('Studie-Reaktionstest', pad); return; }
    // TITELBILDSCHIRM (ACC-Menue): jede Taste fuehrt ins Hauptmenue, links/rechts wechselt die
    // Sprache. Solange danach noch eine Taste gehalten wird, tut dieser Takt nichts weiter -
    // sonst oeffnete dasselbe gehaltene Kreuz im Hauptmenue gleich die naechste Kachel.
    if (typeof konsolePadTitel === 'function' && konsolePadTitel(pad)) { padDiagSetzen('Titelbildschirm', pad); return; }
    // Steuerungs-Fuehrung offen: jede Taste wird dort angezeigt, gefahren wird nicht.
    if (typeof konsoleTourPad === 'function' && konsoleTourPad(pad)) {
      releaseInput(SRC.PAD); padDiagSetzen('Steuerungs-Fuehrung / Einfuehrung', pad);
      return;
    }
    // Raumdesigner offen (60b-raum.js): Stick, Kreuz und Tasten gehoeren ihm.
    if (typeof raumPad === 'function' && raumPad(pad)) {
      releaseInput(SRC.PAD); padDiagSetzen('Raumdesigner', pad);
      return;
    }

    // Nur abfangen, wenn hier Spieler 1s Belegung dran ist (oder der bearbeitete Spielerplatz
    // gerade keinen eigenen Controller hat, damit P3/P4 auch mit Pad 1 vorbelegt werden koennen).
    if (listeningFor && (bindEditSpieler < 2 || !spieler['p' + bindEditSpieler])) {
      releaseInput(SRC.PAD); padDiagSetzen('Tastenzuweisung wartet (Optionen > Controller)', pad);
      tryCaptureBinding(pad);
    } else {
      const imVf = typeof vfAktiv === 'function' && vfAktiv();
      const mxPadAktiv = !!(imVf && !(typeof VF !== 'undefined' && VF && VF.zuschauer)
        && !(typeof konsoleMenue === 'function' && konsoleMenue())
        && typeof vfIstMxBike === 'function' && vfIstMxBike());
      let throttleRaw = applyDeadzone(Math.max(0, readBindingValue(pad, bindings.throttle)), TRIGGER_DEADZONE);
      let brakeRaw = applyDeadzone(Math.max(0, readBindingValue(pad, bindings.brake)), TRIGGER_DEADZONE);
      let mxL1Br = 0, mxR1Br = 0;
      if (mxPadAktiv) {
        const bL1 = readBindingValue(pad, bindings.tyreSelect);
        const bR1 = readBindingValue(pad, bindings.fuelSelect);
        const stdL1 = (pad.mapping === 'standard' && pad.buttons && pad.buttons[4]) ? (pad.buttons[4].value || (pad.buttons[4].pressed ? 1 : 0)) : 0;
        const stdR1 = (pad.mapping === 'standard' && pad.buttons && pad.buttons[5]) ? (pad.buttons[5].value || (pad.buttons[5].pressed ? 1 : 0)) : 0;
        mxL1Br = applyDeadzone(Math.max(0, Math.min(1, Math.max(bL1, stdL1))), TRIGGER_DEADZONE);
        mxR1Br = applyDeadzone(Math.max(0, Math.min(1, Math.max(bR1, stdR1))), TRIGGER_DEADZONE);
      }
      const steerRaw = applyDeadzone(readBindingValue(pad, bindings.steering));
      // v2.1.75 (MX vs. ATV Legends): Auf MX-Bikes ist L2 (brakeRaw) die analoge Kupplung (VF.motoClutch),
      // L1 = Hinterradbremse, R1 = Vorderradbremse — ohne dass L1/R1 den Rueckwaertsgang ausloesen!
      const mxStandRueck = mxPadAktiv && throttleRaw < 0.05 && brakeRaw > 0.25 && mxL1Br < 0.1 && mxR1Br < 0.1
        && (typeof VF !== 'undefined' && VF && VF.moto && Math.abs(VF.moto.vx || 0) < 0.65);
      const mxClutchVal = mxPadAktiv && !mxStandRueck ? brakeRaw : 0;
      let brakePadEff = mxPadAktiv
        ? (mxStandRueck ? brakeRaw : Math.max(mxL1Br * 0.52, mxR1Br * 0.72, (mxL1Br > 0.2 && mxR1Br > 0.2) ? Math.max(mxL1Br, mxR1Br) : 0))
        : brakeRaw;
      [throttleRaw, brakePadEff] = rennPauseFilterGas(1, throttleRaw, brakePadEff);
      if (typeof VF !== 'undefined' && VF) {
        VF.motoClutch = mxPadAktiv ? mxClutchVal : 0;
        VF.motoPad = mxPadAktiv ? { rear: mxL1Br, front: mxR1Br, l2: mxStandRueck ? brakeRaw : 0, clutch: mxClutchVal, t: performance.now() } : null;
      }
      padDiagSetzen('keiner - Pad faehrt', pad, throttleRaw, brakePadEff, steerRaw);

      // v0.9.26 / v2.1.69: Live-Monitor zeigt den im Controller-Tab gewaehlten Spielerplatz (P1..P4).
      const monPad = (bindEditSpieler >= 2 && spieler['p' + bindEditSpieler]) ? spieler['p' + bindEditSpieler] : pad;
      const monBind = (bindEditSpieler >= 2 && spieler['p' + bindEditSpieler]) ? bindingsVon(bindEditSpieler) : bindings;
      const monThr = monPad === pad ? throttleRaw : applyDeadzone(Math.max(0, readBindingValue(monPad, monBind.throttle)), TRIGGER_DEADZONE);
      const monBrk = monPad === pad ? brakePadEff : applyDeadzone(Math.max(0, readBindingValue(monPad, monBind.brake)), TRIGGER_DEADZONE);
      const monStr = monPad === pad ? steerRaw : applyDeadzone(readBindingValue(monPad, monBind.steering));
      padText('pad-live-throttle', monThr.toFixed(2));
      padText('pad-live-brake', monBrk.toFixed(2));
      padText('pad-live-steer', monStr.toFixed(2));
      const dl = ['up', 'down', 'left', 'right'].filter(d => padDpad(monPad, d));
      const asBtn = [12, 13, 14, 15].some(i => padButtonPressed(monPad, i));
      padText('pad-live-dpad', dl.length ? dl.join('+') + (asBtn ? ' (Knopf)' : ' (Achse)')
        : (monPad.buttons.length > 15 ? 'nichts' : 'nichts, Pad hat nur ' + monPad.buttons.length + ' Knoepfe'));
      padText('pad-live-axes', (monPad.axes || []).length + ': '
        + [...(monPad.axes || [])].map(v => v.toFixed(1)).join(' '));
      if ($('pad-live-knoepfe')) {
        const gedr = [...(monPad.buttons || [])].map((b, i) => (b && b.pressed ? i : -1)).filter(i => i >= 0);
        padText('pad-live-knoepfe', (gedr.length ? gedr.join(' ') : '–') + (monPad.mapping === 'standard' ? '' : ' · ' + t('ohne Standardbelegung')));
      }

      // No tab gate any more, and setThrottleLogical (not setThrottle) so that pressing
      // the throttle actually goes FORWARD — setThrottle takes screen-space and was
      // silently inverting the gamepad's logical value.
      // applyDeadzone already returns exactly 0 inside the deadzone, so a pad at rest is
      // silent here and no longer overwrites whatever the keyboard is holding.
      applySteerInput(SRC.PAD, steerRaw);
      // Rueckwaertsgang per Gas+Bremse (50-drive.js): im von dort eingelegten Rueckwaertsgang gilt statt "Gas minus
      // Bremse" (das waere bei beiden Pedalen 0) der Rueckgabewert.
      const gbUeber = (!mxPadAktiv && typeof gasBremseRueckwaertsPruefen === 'function') ? gasBremseRueckwaertsPruefen(throttleRaw, brakePadEff) : null;
      applyThrottleInput(SRC.PAD, gbUeber !== null ? gbUeber : throttleRaw - brakePadEff,
        gbUeber !== null ? undefined : throttleRaw, gbUeber !== null ? undefined : brakePadEff);

      // Headlight flash, edge-triggered: one press = one three-blink burst, the way GT3
      // drivers signal a pass. The handbrake that used to sit on this button is gone, and
      // with it the special case that had to exclude it from selecting reverse.
      const flashNow = readBindingValue(pad, bindings.lightflash) > BUTTON_CAPTURE_THRESHOLD;
      // v1.1.11 schaltete R3 (die Lichthupen-Belegung) in der virtuellen Fahrt die Kamera weiter. Seit PR 4
      // von gnen54 ist R3 auch dort die Lichthupe (das virtuelle Auto blinkt mit, vfLichtMitHupe); die
      // Kamera hat eine eigene Taste (bindings.vfkamera, unten), dazu Knopf und Taste C.
      if (flashNow && !prevLightFlash) triggerHeadlightFlash();
      // v1.7.68 BESTELLT: "R3 Stick auf Gamepad sollte Kamera wieder zentrieren (und gleichzeitig weiterhin Lichthupe
      // machen)". In der virtuellen Fahrt setzt R3 (bzw. die Lichthupen-Belegung) eine gedrehte Kamera zurueck; die
      // Lichthupe kommt trotzdem. Nicht gedreht: nur die Lichthupe (kein Kamerawechsel).
      const r3Roh = !!(pad.mapping === 'standard' && pad.buttons && pad.buttons[11] && pad.buttons[11].pressed);
      if (imVf && ((flashNow && !prevLightFlash) || (r3Roh && !prevR3Zentrieren)) && typeof vfKameraGedreht === 'function' && vfKameraGedreht()) vfKameraStandard();
      prevR3Zentrieren = r3Roh;
      prevLightFlash = flashNow;
      // Rechter Stick dreht in der virtuellen Fahrt die Kamera (nur unbelegte Achsen, siehe vfStickSetzen).
      if (imVf) vfStickSetzen(pad, bindings);

      // Headlights on/off, edge-triggered. Drives the same checkbox the options menu uses
      // so the two can never disagree.
      const headNow = readBindingValue(pad, bindings.headlights) > BUTTON_CAPTURE_THRESHOLD;
      // Dreieck: dreht im Streckeneditor die Strecke, im Cockpit das Licht, ausserhalb des
      // Cockpits (B2, v0.7) die Erklaerung der fokussierten Menuezeile. BESTELLT (Phase
      // 13, Playstation-Belegung): "Dreieck zum Drehen." Reset (die ganze Strecke
      // loeschen) hat seitdem keine eigene Gamepad-Taste mehr - nur noch per Klick auf
      // "Leeren", ausdruecklich: eine so folgenreiche Aktion muss niemand versehentlich
      // mit dem Steuerkreuz-Nachbarn treffen.
      //
      // BESTELLT: "außerhalb des cockpit screens die tastenbelegung so anpassen, dass
      // Dreieck die Infos öffnet". Der Info-Knopf ist seit B2 kein eigener
      // Navigationsschritt mehr (50b-menu-nav.js) - Dreieck oeffnet ihn jetzt direkt.
      if (headNow && !prevHeadlights && trackEditorPad('rotate')) {
        // consumed by the editor
      } else if (headNow && !prevHeadlights && imVf) {
        // Virtuelle Fahrt (aus PR 4 von gnen54): die Licht-Taste wirkt wie der Knopf "Licht" im HUD.
        vfKnopf('licht');
      } else if (headNow && !prevHeadlights
                 && document.querySelector('.tabpage.active') === $('tab-race')) {
        headlightsOn = !headlightsOn;
        const cb = $('dash-head-toggle');
        if (cb) cb.checked = headlightsOn;
        showHudToast(headlightsOn ? 'Licht an' : 'Licht aus');
      } else if (headNow && !prevHeadlights) {
        menuNavOpenInfo();
      }
      prevHeadlights = headNow;

      // BESTELLT (v0.7): "Select Taste fuers Aendern des Bahn-Lesemodus statt des
      // Wetters." Bis dahin schaltete dieselbe Taste das Wetter um - siehe
      // audio/CREDITS.md-Stil-Historie in der Bindungsdefinition oben (trackReadMode).
      // Wetter bleibt erreichbar, nur nicht mehr hier: Tipp/Klick auf #race-wx-box.
      // Dieselben zwei Funktionen wie #race-act-scan's Klick-Handler (50-drive.js) -
      // #setting-ontrack umschalten und ein change-Ereignis feuern, keine zweite Fassung
      // der Umschalt-Logik.
      const trmNow = readBindingValue(pad, bindings.trackReadMode) > BUTTON_CAPTURE_THRESHOLD;
      // v1.8.13 BESTELLT: "Virtuelles Fahren: Select / Stick soll die Kamera wechseln." In der virtuellen Fahrt schaltet die
      // Select-Taste (Belegung "Bahn-Lesemodus", ab Werk Knopf 8) die Kamera weiter; der Lesemodus ist dort ohne Bedeutung.
      // Eine eigene Belegung "Kamera wechseln (virtuell)" (bindings.vfkamera) hat Vorrang und wird nicht doppelt gezaehlt.
      if (trmNow && !prevTrackReadMode && imVf) {
        const eigene = bindings.vfkamera && bindings.vfkamera.type !== 'none';
        if (!eigene && typeof vfKameraTaste === 'function') vfKameraTaste();
      } else if (trmNow && !prevTrackReadMode) {
        const sw = $('setting-ontrack');
        if (sw) { sw.checked = !sw.checked; sw.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      prevTrackReadMode = trmNow;
      // v1.8.13: jede Pad-Taste (ausser Gas/Bremse, die dauernd gehalten werden) zeigt die ausgeblendete Knopfleiste wieder.
      if (imVf && typeof vfLeisteWecken === 'function') {
        let maske = 0;
        for (let i = 0; i < Math.min(17, (pad.buttons || []).length); i++) if (i !== 6 && i !== 7 && padButtonPressed(pad, i)) maske |= (1 << i);
        const neu = maske & ~vfPadMaskeVor;
        if (neu) vfLeisteWecken();
        if (neu && typeof VF !== 'undefined' && VF.zuschauer) {
          if ((neu & ((1 << 4) | (1 << 14))) && typeof vfZuschauerWechsel === 'function') vfZuschauerWechsel(-1);
          else if ((neu & ((1 << 5) | (1 << 15))) && typeof vfZuschauerWechsel === 'function') vfZuschauerWechsel(1);
          else if ((neu & (1 << 1)) && typeof virtuellBeenden === 'function') virtuellBeenden();
        }
        vfPadMaskeVor = maske;
      }

      // Pit stop only from a standstill — a real crew does not service a moving car.
      // LB und RB machen nur noch Autodinge. Sie blaetterten ausserhalb des Cockpits durch
      // die Tabs, und das war eine der Quellen der Fehlbedienungen: ein Griff zum
      // Boxenstopp-Knopf im falschen Moment sprang in einen anderen Tab.
      // ACC-MENUE: Options fuehrt aus dem Cockpit ins Fahren-Menue und von dort zurueck.
      // BESTELLT: "X soll pit mode aktivieren (statt OPTIONS) und options 1x ins menü,
      // nochmal zurück zum cockpit." Der Boxenstopp liegt auf Kreuz (flagTasteTick).
      const pitstopNow = readBindingValue(pad, bindings.pitstop) > BUTTON_CAPTURE_THRESHOLD;
      konsoleOptionsTaste(pitstopNow);
      prevPitstop = pitstopNow;

      // One button, both directions: start when idle, abort when running.
      const raceStartNow = readBindingValue(pad, bindings.racestart) > BUTTON_CAPTURE_THRESHOLD;
      if (raceStartNow && !prevRaceStart) toggleRace();
      prevRaceStart = raceStartNow;

      const trackViewNow = readBindingValue(pad, bindings.trackview) > BUTTON_CAPTURE_THRESHOLD;
      if (trackViewNow && !prevTrackView) toggleTrackView();
      prevTrackView = trackViewNow;

      // LB/RB: Reifenwahl und Tankvorwahl; auf MX-Bikes (v2.1.53) sind L1/R1 Hinterrad- und Vorderradbremse
      // wie in MX vs. ATV Legends (Menues und Streckeneditor bleiben unveraendert).
      const tyreNow = readBindingValue(pad, bindings.tyreSelect) > BUTTON_CAPTURE_THRESHOLD;
      if (tyreNow && !prevTyreSelect) { if (trackEditorPad('prev')) { /* Editor */ } else if (konsoleMenue()) konsoleReiterSchritt(-1); else if (!mxPadAktiv) pitMischungWeiter(); }
      prevTyreSelect = tyreNow;

      const fuelNow = readBindingValue(pad, bindings.fuelSelect) > BUTTON_CAPTURE_THRESHOLD;
      if (fuelNow && !prevFuelSelect) {
        if (trackEditorPad('next')) { /* Editor */ }
        else if (konsoleMenue()) konsoleReiterSchritt(1);
        else if (!mxPadAktiv) pitVorwahlSchalten('refuel');
      }
      prevFuelSelect = fuelNow;

      // L3: Vollbild umschalten - im Cockpit race-fs, im Streckeneditor track-fs. Nach
      // dem aktiven TAB entschieden und nicht nach der Kachel, damit ein Druck ausserhalb
      // beider Tabs (Garage, Optionen, ...) folgenlos bleibt.
      const fsToggleNow = readBindingValue(pad, bindings.fullscreenToggle) > BUTTON_CAPTURE_THRESHOLD;
      if (fsToggleNow && !prevFsToggle) {
        const aktiverTab = document.querySelector('.tab-btn.active');
        const tabName = aktiverTab ? aktiverTab.dataset.tab : null;
        // Im Cockpit nichts mehr: es ist immer Vollbild (v0.8.35).
        if (tabName === 'track') {
          if (document.body.classList.contains('track-fs')) exitTrackFullscreen();
          else enterTrackFullscreen();
        }
      }
      prevFsToggle = fsToggleNow;

      // L3: Statusansage - der Stand (Bestzeit, Restzeit/-runden, Tank, Schaden, Reifen)
      // wird einmal gebaut und gesprochen (80-sound.js). Flanke wie alles hier: ein Druck,
      // eine Ansage, kein Nachplappern im Takt.
      // v2.1.46: Schutz gegen versehentliche L3-Klicks beim starken Lenken (|Lenkachse| >= 0,45)
      // und 2,5 s Sperrzeit gegen Mehrfachausloesung in der Kurve.
      const statusNow = readBindingValue(pad, bindings.status) > BUTTON_CAPTURE_THRESHOLD;
      const lenkAuslenk = Math.abs((pad.axes || [])[0] || 0);
      const statusJetzt = performance.now();
      if (statusNow && !prevStatus && lenkAuslenk < 0.45 && (statusJetzt - (pad._prevStatusAt || 0)) > 2500
          && typeof statusAnsageAusloesen === 'function') {
        pad._prevStatusAt = statusJetzt;
        statusAnsageAusloesen();
      }
      prevStatus = statusNow;

      // Rechter Stick hoch/runter: Bildlauf auf jeder Seite, ausser im Vollbild (Cockpit
      // oder Streckeneditor) - dort soll der Stick nichts tun, weder verstellen noch
      // scrollen. Achse 3 ist im Standard-Mapping die Y-Achse des rechten Sticks.
      // BESTELLT. Ausnahme: der Rennen-Uebersichtsschirm im Cockpit-Vollbild - dort landet
      // seit Kurzem das Rennergebnis statt in einem eigenen Fenster, und mit vielen Autos/
      // Runden reicht die Kachel nicht mehr aus. Dort scrollt der Stick #ov-tab statt der
      // Seite.
      // In der virtuellen Fahrt gehoert der Stick der Kamera: kein Bildlauf unter der 3D-Schicht.
      const rechtsY = imVf ? 0 : applyDeadzone((pad.axes || [])[3] || 0);
      const imUebersichtsVollbild = document.body.classList.contains('race-fs')
        && typeof cockpitScreenIst === 'function'
        && cockpitScreenIst() && cockpitScreenIst().id === 'uebersicht';
      if (rechtsY && imUebersichtsVollbild) {
        const ovTab = $('ov-tab');
        if (ovTab) ovTab.scrollTop += rechtsY * PAD_SCROLL_SPEED;
      } else if (rechtsY && !document.body.classList.contains('race-fs')
          && !document.body.classList.contains('track-fs')) {
        konsoleBildlauf(rechtsY * PAD_SCROLL_SPEED);
      }

      // Gelbe Flagge auf HALTEN, aber im Streckeneditor-Vollbild bestaetigt dieselbe
      // Taste (Kreuz/X) stattdessen die gewaehlte Aktion/Kachel - BESTELLT (Phase 13,
      // Playstation-Belegung): "mit X bestaetigen, dass das Teil gesetzt wird." Die
      // Flanke wird auch dann gemerkt, wenn der Editor sie verbraucht, sonst bestaetigt
      // ein gehaltener Knopf jeden Takt erneut, weil flagTasteTick() (und mit ihr
      // prevYellowFlag) diesen Takt ja gar nicht laeuft.
      const yellowflagNow = readBindingValue(pad, bindings.yellowflag) > BUTTON_CAPTURE_THRESHOLD;
      if (yellowflagNow && !prevYellowFlag && trackEditorPad('confirm')) {
        prevYellowFlag = yellowflagNow;
      } else {
        // Dieselben zwei Funktionen wie die Taste X auf der Tastatur, nicht eine zweite
        // Fassung der Logik: flagHoldPress startet den Ladebalken, flagHoldRelease(true)
        // loest aus. Zu frueh losgelassen passiert nichts - ein halber Druck darf keine
        // halbe Wirkung haben.
        if (imVf) {
          // Virtuelle Fahrt (aus PR 4 von gnen54): getippt = Knopf "Box", 1 s gehalten = Knopf
          // "Gelbe Flagge" im HUD - dieselbe Belegung wie im Cockpit.
          vfFlagTaste(yellowflagNow);
          prevYellowFlag = yellowflagNow;
        } else flagTasteTick(yellowflagNow);
      }

      const resetNow = readBindingValue(pad, bindings.resetcar) > BUTTON_CAPTURE_THRESHOLD;
      if (resetNow && !prevResetCar) resetCarState();
      prevResetCar = resetNow;
      const vfKamNow = readBindingValue(pad, bindings.vfkamera) > BUTTON_CAPTURE_THRESHOLD;
      if (vfKamNow && !prevVfKamera && imVf) vfKameraTaste();
      prevVfKamera = vfKamNow;

      const downshiftNow = readBindingValue(pad, bindings.downshift) > BUTTON_CAPTURE_THRESHOLD;
      const upshiftNow = readBindingValue(pad, bindings.upshift) > BUTTON_CAPTURE_THRESHOLD;
      // No gear-range guards here any more: triggerShift() does its own bounds checking
      // and needs to see a downshift AT gear 0 (that is how manual mode selects reverse)
      // and an upshift while in reverse (how it comes back out).
      // Quadrat/Square ist ab Phase 13 nur noch Runterschalten, ohne Sonderfall im
      // Editor - Bestaetigen liegt jetzt auf Kreuz/X (siehe oben). Kreis/Circle bleibt
      // Hochschalten UND Rueckgaengig im Editor, wie bestellt ("Kreis zum Rueckgaengig
      // ist super").
      //
      // BESTELLT: "verschiedene Tasten (kreis, x, dreieck, quadrat) die infobox wieder
      // schließen." Waehrend das Info-Popup offen ist, schliessen Kreis und Quadrat NUR
      // ihn - kein Schalten, kein Rueckgaengig im Editor - genau wie X das schon ueber
      // flagTasteTick() tut (98c-opt-info.js).
      if (downshiftNow && !prevDownshift) {
        if (optInfoOffen()) {
          optInfoSchliessen();
        } else if (trackEditorPad('delete')) {
          /* Streckeneditor: Quadrat entfernt das gewaehlte Teil */
        } else if (pitSpielTaste('quad')) {
          /* Boxen-Minigame: Quadrat gehoert dem Spiel, es wird nicht geschaltet */
        } else if (konsoleMenue()) {
          // Quadrat im Menue: schneller Wechsel auf einer Kachel (Renntyp, Bahn/Frei, ...).
          konsoleQuadrat();
        } else if (physicsEnabled && !physEngine.state.isShifting) {
          physEngine.triggerShift(-1);
        }
      }
      if (upshiftNow && !prevUpshift) {
        // BESTELLT: "erlaube mir Kreistaste zu druecken, um aus den sub-menues
        // zurueckzugehen, aktuell bleibe ich dabei manchmal stecken." showSubpage('') ist
        // dieselbe Funktion, die auch der sichtbare .subpage-back-Knopf ruft - Kreis tut
        // das jetzt direkt, wozu man sonst erst zur ersten Zeile hochnavigieren und
        // "Waehlen" druecken musste. Nach demselben Muster wie optInfoOffen() oben: erst
        // pruefen (kein Tab-race-Sonderfall noetig, dort gibt es nie ein offenes .subpage).
        // ACC-Menue: Kreis ist in jedem Menue "zurueck", eine Ebene (Unterseite, Stapel,
        // Eltern). Im Streckeneditor-Vollbild bleibt er Rueckgaengig, im Cockpit Hochschalten.
        if (optInfoOffen()) {
          optInfoSchliessen();
        } else if (trackEditorPad('undo')) {
          /* vom Editor verbraucht */
        } else if (pitSpielTaste('kreis')) {
          /* Boxen-Minigame: Kreis gehoert dem Spiel */
        } else if (konsoleMenue()) {
          konsoleZurueck();
        } else if (physicsEnabled && !physEngine.state.isShifting) {
          physEngine.triggerShift(1);
        }
      }
      prevDownshift = downshiftNow;
      prevUpshift = upshiftNow;

      const dUp = padDpad(pad, 'up'), dDown = padDpad(pad, 'down');
      const dLeft = padDpad(pad, 'left'), dRight = padDpad(pad, 'right');
      // Two consumers can claim the D-pad before the normal bindings see it: the track
      // editor in fullscreen, and an armed pit stop. Each returns true when it took the
      // press, so at every other moment the pad keeps its usual job — the meaning is
      // never changed permanently, only while something is genuinely waiting for a
      // decision.
      //
      // ---- PHASE 13: HOCH/RUNTER IST JETZT DIE MENUENAVIGATION -----------------------
      //
      // Der Kommentar, der hier bis Phase 13 stand, dokumentierte genau die Lehre, die
      // diese Phase ernst nimmt: eine FRUEHERE, allgemeine Menuenavigation griff auf
      // JEDEM Tab und JEDEM fokussierbaren Element, und genau daraus kamen die
      // Fehlbedienungen. Diesmal ist sie eng geschnitten:
      //
      //   - Nur auf dem Optionen-Tab passiert ueberhaupt etwas (menuNavMove()/
      //     menuNavActive() pruefen das selbst, siehe 50b-menu-nav.js) - auf jedem
      //     anderen Tab (Cockpit auf dem Hauptschirm, Garage, Strecke, ...) ist
      //     hoch/runter ein Aufruf ins Leere.
      //   - Regler und Auswahlfelder AENDERN SICH NICHT durch den Fokus allein: sie
      //     muessen erst mit der Waehltaste "angewaehlt" werden (menuNavArmed), bevor
      //     links/rechts ihren Wert veraendert. Ein Fokuswechsel kann also nie
      //     versehentlich einen Wert kippen - nur ein zweiter, bewusster Tastendruck.
      //
      // pitScreenPad()/raceScreenPad() bekommen die Taste weiterhin ZUERST: auf dem
      // Boxen- oder Renneinstellungen-Schirm gilt weiter ihre eigene, laengst gemessene
      // Zeilenauswahl - menuNavMove() greift nur, wenn beide ablehnen (auf dem
      // Optionen-Tab tun sie das immer, weil dort keiner der beiden Schirme aktiv ist).
      // ---- ACC-MENUE: Steuerkreuz in den Menues ------------------------------------------
      //
      // Kacheln RAEUMLICH, Einstellungszeilen hoch/runter, und links/rechts verstellt die
      // angewaehlte Zeile DIREKT (die Tabs wechseln jetzt L1/R1). Gehalten wiederholt es.
      //
      // Links/rechts wird NUR in der gedrueckten Richtung gerufen. Hier stand vorher
      // menuNavAdjustPad('left', dLeft); menuNavAdjustPad('right', dRight) - der Aufruf mit
      // false setzte den Haltezustand in JEDEM Takt zurueck, und die gedrueckte Richtung galt
      // dadurch jeden Takt als neuer Druck: ein Auswahlfeld sprang so mehrere Optionen weit.
      // Das war die Ursache von "manche Menues schalten mehrere Optionen auf einmal durch".
      const imEditorVollbild = document.body.classList.contains('track-fs');
      // Rechter Stick im Editor-Vollbild: Strecke im Raum verschieben, R3 zentriert (v0.9.11).
      if (imEditorVollbild && typeof raumVersatzStick === 'function') {
        raumVersatzStick(pad.axes[2] || 0, pad.axes[3] || 0, !!(pad.buttons[11] && pad.buttons[11].pressed));
      }
      if (konsoleMenue() && !imEditorVollbild) {
        if (konsoleWdh('up', dUp)) menuNavMove('up');
        if (konsoleWdh('down', dDown)) menuNavMove('down');
        // v1.3.31 Latenz: menuNavIstRaum() liest alle Zeilen samt Layout - nur, wenn links/rechts
        // wirklich gedrueckt ist, nicht in jedem Takt.
        if (dLeft || dRight) {
          if (menuNavIstRaum()) {
            if (konsoleWdh('left', dLeft)) menuNavRaum('left');
            if (konsoleWdh('right', dRight)) menuNavRaum('right');
          } else if (dLeft) menuNavSeitwaerts('left', true);
          else menuNavSeitwaerts('right', true);
        } else {
          konsoleWdh('left', false); konsoleWdh('right', false);
          menuNavAdjustPad('left', false);
        }
        prevDpad.left = dLeft; prevDpad.right = dRight;
      } else {
        if (dUp && !prevDpad.up && !trackEditorPad('up') && !pitScreenPad('up')
            && !raceScreenPad('up')) {
          /* im Cockpit ohne eigene Zeilenauswahl: nichts */
        }
        if (dDown && !prevDpad.down && !trackEditorPad('down') && !pitScreenPad('down')
            && !raceScreenPad('down')) {
          /* dito */
        }
        const schirmZ = readBindingValue(pad, bindings.schirmZurueck) > BUTTON_CAPTURE_THRESHOLD;
        const schirmV = readBindingValue(pad, bindings.schirmVor) > BUTTON_CAPTURE_THRESHOLD;
        // Cockpit: links/rechts blaettert die Cockpit-Schirme, mit und ohne Vollbild (die
        // Tabs wechseln nicht mehr mit dem Steuerkreuz). Die angewaehlte Rundenzahl auf dem
        // Renneinstellungen-Schirm und der Streckeneditor gehen vor.
        if (dLeft && !prevDpad.left && trackEditorPad('left')) { /* Editor hat sie */ }
        else if (dLeft && !prevDpad.left && raceScreenPad('left')) { /* Rundenzahl */ }
        else if (schirmZ && !prevDpad.left && !imEditorVollbild) cockpitScreenStep(-1);
        if (dRight && !prevDpad.right && trackEditorPad('right')) { /* Editor hat sie */ }
        else if (dRight && !prevDpad.right && raceScreenPad('right')) { /* Rundenzahl */ }
        else if (schirmV && !prevDpad.right && !imEditorVollbild) cockpitScreenStep(+1);
        prevDpad.left = schirmZ || dLeft; prevDpad.right = schirmV || dRight;
      }
      prevDpad.up = dUp; prevDpad.down = dDown;
    }
    // Keep prev-flags fresh even while rebinding, otherwise they go stale and the first
    // press after a rebind is swallowed (or fires twice).
    if (listeningFor) {
      prevDownshift = readBindingValue(pad, bindings.downshift) > BUTTON_CAPTURE_THRESHOLD;
      prevUpshift = readBindingValue(pad, bindings.upshift) > BUTTON_CAPTURE_THRESHOLD;
    }
  }

  // Some browsers/pads (especially USB pads) report as already-connected on page load without firing the event.
  padUeberwachen();














  // Steht ABSICHTLICH am Ende des IIFE: der Ladeaufruf unten liest playerCar und
  // controlSelect, die weiter oben noch in der temporalen Todeszone liegen. Weiter
  // vorne eingehaengt bricht das gesamte Skript beim Laden ab - genau das ist beim
  // ersten Versuch passiert.

  // ================= Programmierschule =================
  // Two editable curves over time, a simulation, and a plot of what the car actually did.
  // The teaching point is the gap between the two: a square input never produces a square
  // movement, because the car has mass, the tyres need time and the steering has a top
  // speed. Everything here reuses the SAME physics instance class the car is driven with —
  // a separate toy model would teach a fiction.
