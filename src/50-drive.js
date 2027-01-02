  // =========================================================================
  // Fahren: Regler, Kalibrierung, Makros
  // =========================================================================
  // Die Instanz der Physik, die Regler aus dem Optionentab, der automatische
  // Kalibrierungslauf und die Aufnahme/Wiedergabe von Fahrten.


  // v1.7.24: let statt const - der geteilte Bildschirm der virtuellen Fahrt (60d-virtuell.js, vfSplitTausch) tauscht fuer
  // die Rechnung von Spieler 2 kurz physEngine und physEngine2 (gleich danach zurueck, im selben Takt).
  let physEngine = new CarreraPhysicsEngine();
  // v1.8.136: kluge Automatik (40-physics.js, AUTO_KLUG) fuer die Fahrerautos, echt und virtuell; Zusatzspieler bekommen
  // sie ueber den Abgleich (Object.assign der Abstimmung). NPCs, Ghosts und Zeitmodelle bleiben bei der alten Regel.
  physEngine.config.autoKlug = true;
  physEngine.config.autoBrakeReverse = true;   // v2.1.52: Automatisches Rueckwaertsfahren (1 s Bremse im Stand) standardmaessig AN
  let physLastTime = null;
  // ---- DIE ZWEITE INSTANZ, fuer Spieler 2 ----------------------------------------
  //
  // Dieselbe Klasse, ein zweites Mal gebaut - genau wie jeder Ghost eine eigene bekommt
  // (startGhost in 90-ghosts.js). Die Klasse ist also nicht nur mehrfach instanziierbar,
  // sie wird es seit Langem auch. Einspielerig war allein DIESER Griff hier.
  //
  // Die Einstellungen werden bei jedem Umschalten uebernommen (siehe zweiSpielerSetzen):
  // beide Autos sollen sich gleich anfuehlen, sonst ist das Rennen entschieden, bevor es
  // losgeht. Die rund sechzig Regler im Optionentab schreiben weiterhin nur auf
  // physEngine.config - sie zu verdoppeln waere ein zweiter Ort fuer jede Zahl.
  let physEngine2 = new CarreraPhysicsEngine();
  let offtrack2RumbleAt = 0;
  // Den Physiktakt von Auto 2 vergessen. Dasselbe Bedürfnis wie beim Tank: ein
  // Prueflauf mit eigener Zeitbasis darf nicht ein dt zwischen zwei Uhren rechnen.
  function phys2TaktVergessen() { phys2LastTime = null; }
  physEngine2.spieler = 2;   // siehe den Konstruktor: Meldung, Ruck und Ton gehen dorthin
  physEngine2.config.autoKlug = true;   // v1.8.136
  physEngine2.config.autoBrakeReverse = true;   // v2.1.52
  let phys2LastTime = null;
  // AN als Standard, weil die Original-App es praktisch immer an hat und ein beleuchtetes
  // Auto auf dem Tisch besser zu sehen ist.
  //
  // NICHT weil der Streckensensor es braucht. Das stand hier eine Fassung lang, gestuetzt auf
  // eine Auszaehlung (Licht an: 11703 Codes in 40075 Paketen; Licht aus: 0 in 422), und es
  // ist widerlegt: in der Original-App wird die Strecke gelesen, ob das Licht an ist oder
  // aus. Die Korrelation war echt, aber nicht ursaechlich - 422 Pakete sind rund 20 Sekunden
  // und lagen am Sitzungsanfang, bevor etwas ueberfahren wurde.
  let headlightsOn = true;
  // ---- AUTO 2 BEKOMMT EIN EIGENES LICHT -----------------------------------------
  //
  // BESTELLT: "splitscreen: Lichter an/aus sollen unabhaengig voneinander klappen."
  //
  // Bis hierher war headlightsOn EINE gemeinsame Variable, siehe headlichtZwei() in
  // 70-race.js: Auto 2 legte nur seine eigene Lichthupe darueber, das Dauerlicht war
  // Auto 1s Schalter. Jetzt hat Auto 2 seinen eigenen - kein UI-Element dafuer noetig,
  // die Gamepad-Taste in pollPad2() reicht (dieselbe Begruendung wie bei der Lichthupe:
  // eine Absicht EINES Fahrers, kein gemeinsamer Zustand).
  let headlightsOn2 = true;
  let raceLampHead = false;  // resolved headlight state, for the racing screen

  // Eine Stelle fuer die Leseart, zwei Bedienelemente darauf: der Schalter in den Optionen
  // und der Knopf im Cockpit. Zwei Orte mit eigener Logik waeren zwei Orte, die
  // auseinanderlaufen - der Knopf setzt deshalb den Schalter und nichts sonst.
  // v1.4.48: beim Wechsel Ausdruck -> Bahn bekommt jedes Fahrerauto die Marke bahnCodeFehlt; bis es
  // danach einen gueltigen Bahncode meldet (onCarNotify loescht sie), gibt der Autopilot ihm kein Gas
  // (apBahnCodeFehlt). Je Auto und nicht als globale Zeit: ein Auto, das erst spaeter verbunden wird,
  // hat mit dem Wechsel nichts zu tun.
  function bahnCodeSperre(an) {
    try {
      const autos = [playerCar].concat(typeof zusatzPlaetze === 'function' ? zusatzPlaetze().map((z) => z.car) : []);
      for (const c of autos) if (c) c.bahnCodeFehlt = !!an;
    } catch (e) { /* beim Laden: die Garage ist noch nicht da */ }
  }
  function applyScanMode() {
    const rail = $('setting-ontrack') ? $('setting-ontrack').checked : true;
    const vorherModus = trackMode;
    trackMode = rail ? 'on' : 'off';
    if (vorherModus === 'off' && trackMode === 'on') bahnCodeSperre(true);
    // Sofort in lightBits eintragen. Die Fahrschleife setzt es ohnehin jeden Takt neu
    // zusammen, aber bis dahin waere der Zustand widerspruechlich: trackMode schon
    // umgeschaltet, das gesendete Byte noch alt. Nur die zwei Modusbits werden angefasst,
    // Scheinwerfer und Bremslicht bleiben stehen - daher die Maske.
    lightBits = (lightBits & ~(TRACK_BIT_RAIL | TRACK_BIT_PRINT)) | trackModeBit();
    // v1.0.21: Safety Car (und Challenger) nur auf der Bahn - beim Wechsel auf "Aus".
    if (!rail && typeof bahnRollenPruefen === 'function') {
      try { bahnRollenPruefen(); } catch (e) { /* beim Laden: Garage noch nicht da */ }
    }
    // v1.9.32: der Lokale Zwilling steht im Ausdruck-Modus und faehrt auf der Bahn wieder mit (97e-echt-online.js).
    if (vorherModus !== trackMode && typeof eoBahnModusGewechselt === 'function') {
      try { eoBahnModusGewechselt(); } catch (e) { /* beim Laden */ }
    }
    const b = $('race-act-scan');
    if (b) {
      // NUR die Spanne, nicht der Knopf: er traegt jetzt ein Sensorbild, und textContent
      // haette es mitgeloescht. Der Fehler faellt beim Lesen nicht auf, weil eine
      // Zuweisung an textContent harmlos aussieht.
      const t = $('race-act-scan-txt');
      if (t) t.textContent = rail ? 'Bahn' : 'Ausdruck';
      // Die Ausdruck-Stellung ist die ungewoehnliche und die, in der das Auto sich nicht
      // selbst haelt. Sie wird angeschrieben, damit man nicht versehentlich darin faehrt.
      b.classList.toggle('warn', !rail);
    }
    // v1.2.4: die Renntypen folgen dem Sensormodus (70-race.js, zur Laufzeit da).
    if (typeof renntypenFiltern === 'function') { try { renntypenFiltern(); } catch (e) { /* beim Laden */ } }
    return rail;
  }

  $('setting-ontrack').addEventListener('change', () => {
    const rail = applyScanMode();
    // Kein 'err' mehr fuer die Ausdruck-Stellung: sie ist kein Fehler, sondern die einzige
    // Stellung, in der ein gedrucktes Muster ueberhaupt gelesen wird. Am 26.08. mit der
    // Original-App gemessen.
    log(rail
        ? 'Leseart: Kunststoffschiene (Byte 14 Bit 5). Das Auto haelt sich selbst auf der '
          + 'Bahn, liest aber keine gedruckten Muster.'
        : 'Leseart: gedruckte Muster (Byte 14 Bit 7). Nur hier werden Ausdrucke gelesen, '
          + 'dafuer haelt sich das Auto nicht selbst auf der Bahn.', 'info');
    showHudToast(rail ? 'LIEST BAHN' : 'LIEST AUSDRUCK');
  });

  // Der Fahrmodus im Cockpit. Er schaltet durch die Voreinstellungen und ruft
  // applyPreset() - dieselbe Funktion wie die Knoepfe in den Optionen und in der Garage.
  // Es gibt damit genau EINEN Weg, eine Abstimmung zu setzen, und die Regler ziehen
  // ueberall nach, weil presetSet() 'input' und 'change' mit bubbles feuert.
  //
  // Die Liste kommt aus PRESETS und nicht aus einem eigenen Array: ein sechster Eintrag
  // dort soll hier ohne Nacharbeit erscheinen.
  let fahrmodusIdx = -1;
  if ($('race-act-mode')) {
    $('race-act-mode').addEventListener('click', () => {
      // In einer Challenge ist die Abstimmung festgelegt (72-challenges.js).
      if (typeof challengeLaeuft === 'function' && challengeLaeuft()) { showHudToast(t('Während der Challenge gesperrt')); return; }
      // v0.10.5: nur die vier Fahren-Abstimmungen (Arcade, Sim+, Pro, Pacejka).
      const keys = window.__presetKeysFahren ? window.__presetKeysFahren()
        : (window.__presetKeys ? window.__presetKeys() : []);
      if (!keys.length) return;
      // Beim ersten Druck da anfangen, wo die Regler stehen: sonst springt der Knopf von
      // einer eingestellten GT3-Abstimmung auf Arcade zurueck. Ist gar keine Variante
      // eingestellt (die Vorgaben sind ein sechster, milderer Satz), bleibt -1 und der
      // erste Druck gibt die erste Variante.
      if (fahrmodusIdx < 0 && window.__presetActive) {
        const aktiv = window.__presetActive();
        if (aktiv) fahrmodusIdx = keys.indexOf(aktiv);
      }
      fahrmodusIdx = (fahrmodusIdx + 1) % keys.length;
      const key = keys[fahrmodusIdx];
      window.__applyPreset(key);
      const txt = $('race-act-mode-txt');
      if (txt) txt.textContent = window.__presetLabel(key);
      showHudToast('ABSTIMMUNG ' + window.__presetLabel(key).toUpperCase());
    });
  }

  // Der Motorklang, durchgeschaltet. Er geht ueber das Bedienelement in den Optionen und
  // dessen 'change'-Ereignis, wie die Reifenkachel und der Leseart-Knopf: damit gibt es
  // keinen zweiten Zustand, und die Optionen ziehen von selbst nach.
  //
  // Die Reihenfolge ist die des MENUES und nicht eine eigene Liste - der erste Eintrag ist
  // damit Mercedes-AMG GT3, und ein neunter Rennmotor erscheint hier ohne Nacharbeit.
  // Ausgeblendete Eintraege werden uebersprungen: ein Knopf, der auf etwas Unsichtbares
  // schaltet, sieht wie ein Fehler aus.
  function motorNamen(opt) {
    // Nur der Wagenname, nicht die technische Beschreibung dahinter: "Mercedes-AMG GT3"
    // statt "Mercedes-AMG GT3: V8, Cross-Plane". Im Cockpit ist der Platz eine Zeile.
    //
    // Getrennt wird am ERSTEN von Doppelpunkt oder Komma. Nur am Doppelpunkt reicht nicht:
    // die acht Rennmotoren heissen "Name: Bauart", die aelteren Eintraege aber
    // "Mustang, V8, Cross-Plane" - dort blieb der ganze Text stehen.
    const t = opt.textContent.trim();
    const kandidaten = [t.indexOf(':'), t.indexOf(',')].filter(i => i > 0);
    let kurz = kandidaten.length ? t.slice(0, Math.min.apply(null, kandidaten)).trim() : t;
    return kurz;
  }

  // ---- DAS ZEICHEN FUER "WECHSELHAFT" ----------------------------------------------
  //
  // NEBEN der Lage und nicht an ihrer Stelle: waehrend des Verlaufs ist es trocken ODER
  // nass, und wer nur "wechselhaft" sieht, weiss nicht, worauf er gerade faehrt. Sonne und
  // Regen bleiben also die Hauptaussage, das Zeichen ist der Zusatz.
  //
  // EINE EIGENE FUNKTION, weil es zwei Aufrufer hat: die Fahrschleife (fuer den Fall, dass
  // der Modus aus den Renneinstellungen kommt) und die Wetterkachel beim Klick. Ohne den
  // zweiten erschien das Zeichen erst im naechsten Fahrtakt - und wenn das Cockpit gar
  // nicht der aktive Schirm ist, nie.
  //
  // raceWxStart steht in einer SPAETEREN Datei. Zur Laufzeit ist es da; die typeof-Pruefung
  // deckt nur den Fall ab, dass jemand diese Funktion beim Aufbau ruft.
  function wxZeichenSetzen() {
    const el = $('race-wx-wechsel');
    if (!el) return;
    el.style.display = (typeof raceWxStart === 'string' && raceWxStart === 'wechsel')
      ? '' : 'none';
  }

  function motorAnzeige() {
    const sel = $('sound-profile'), txt = $('race-act-sound-txt');
    if (!sel || !txt) return;
    const opt = sel.options[sel.selectedIndex];
    if (opt) txt.textContent = motorNamen(opt);
  }

  if ($('race-act-sound')) {
    $('race-act-sound').addEventListener('click', (e) => {
      const sel = $('sound-profile');
      if (!sel) return;
      const brauchbar = Array.prototype.filter.call(sel.options, o => !o.disabled && !o.hidden);
      if (!brauchbar.length) return;
      // ---- LINKE HAELFTE ZURUECK, RECHTE VOR -------------------------------------
      //
      // BESTELLT: "Wenn ich auf die rechte Haelfte des Buttons klicke, geht es zum
      // naechsten und bei der linken Haelfte zum vorherigen Ton."
      //
      // Bei 26 Eintraegen ist eine Richtung zu wenig: wer einen Motor um eins verpasst,
      // muesste sonst 25 mal druecken.
      //
      // EIN KLICK OHNE ORT GILT ALS VORWAERTS. Tastaturbedienung (Enter, Leertaste) und
      // knopf.click() aus einem Prueflauf liefern clientX = 0 - das ist kein Klick auf die
      // linke Haelfte, sondern gar keine Ortsangabe. Ohne diese Unterscheidung waere der
      // Knopf per Tastatur rueckwaerts, und der vorhandene Selbsttest haette still die
      // Gegenrichtung gemessen.
      const kasten = e.currentTarget.getBoundingClientRect();
      const hatOrt = typeof e.clientX === 'number' && (e.clientX > 0 || e.clientY > 0);
      const richtung = (hatOrt && e.clientX < kasten.left + kasten.width / 2) ? -1 : 1;
      const jetzt = brauchbar.findIndex(o => o.value === sel.value);
      const n = brauchbar.length;
      // Modulo mit Vorzeichen: (-1 % n) ist in JavaScript -1 und nicht n-1.
      const naechste = brauchbar[(((jetzt + richtung) % n) + n) % n];
      sel.value = naechste.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      motorAnzeige();
      showHudToast(motorNamen(naechste).toUpperCase());
    });
    motorAnzeige();
    // Auch wenn die Aenderung aus den Optionen kommt: sonst zeigt der Knopf einen Motor an,
    // der nicht spielt, und das ist schlechter als kein Text.
    if ($('sound-profile')) {
      $('sound-profile').addEventListener('change', motorAnzeige);
    }
  }

  if ($('race-act-scan')) {
    $('race-act-scan').addEventListener('click', () => {
      const sw = $('setting-ontrack');
      if (!sw) return;
      sw.checked = !sw.checked;
      sw.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  applyScanMode();

  // ---- Fahrzeuglayout ----------------------------------------------------------------
  //
  // EIGENE Ablage und nicht die der Voreinstellungen: das Layout ist absichtlich kein
  // Preset-Schluessel (siehe data-preset-skip), also wuerde es sonst bei jedem Neuladen
  // zurueckfallen - und ein Auto, das sich beim Neuladen aendert, ist eine Falle.
  const LAYOUT_STORE = 'chc.layout.v1';
  if ($('setting-layout')) {
    const zeigeLayoutDaten = () => {
      const el = $('layout-info');
      if (!el) return;
      const c = physEngine.config;
      const vorn = Math.round(c.loadFrontStatic * 100);
      // Die Nickgrenzen werden GERECHNET angezeigt, damit man sieht, dass sie es sind.
      const gas = Math.round((c.loadFrontStatic - c.transferK) * 100);
      const bremse = Math.round((c.loadFrontStatic + c.transferK) * 100);
      el.textContent = vorn + ':' + (100 - vorn) + ' \u00b7 ' + c.wheelbaseM.toFixed(2)
        + ' m \u00b7 ' + c.yawInertia + ' kg\u00b7m\u00b2'
        + ' \u00b7 ' + t('vorn bei Gas') + ' ' + gas + '% / ' + t('bei Bremse') + ' '
        + bremse + '%'
        + ' \u00b7 ' + t('Lenkd\u00e4mpfung') + ' ' + physEngine.config.steerDaempfungMs + ' ms';
    };
    const anwenden = (melden) => {
      const name = physEngine.applyLayout($('setting-layout').value);
      // Falls der gespeicherte Name unbekannt war, faellt applyLayout auf neutral zurueck -
      // dann muss die Auswahl mitkommen, sonst zeigt sie etwas anderes als das Modell.
      if ($('setting-layout').value !== name) $('setting-layout').value = name;
      // ---- DER REGLER IST DIE AUTORITAET, NICHT DAS LAYOUT ----------------------
      //
      // Hier stand `steerDaempfungSetzen(physEngine.config.steerDaempfungMs, true)`: das
      // Layout hatte die Daempfung gerade aus dem Traegheitsmoment gesetzt, und der Regler
      // kam mit. Das war richtig, solange die Vorgabe ohnehin der abgeleitete Wert war.
      //
      // Seit v0.5.54 steht die Vorgabe auf SOFORT (0 ms, vom Nutzer bestellt). Mit der alten
      // Zeile waere sie nach dem ersten Fahrzeugwechsel wieder weg - man waehlt ein Layout
      // und die Lenkung ist plötzlich wieder traege, ohne dass irgendwo steht, warum. Genau
      // die Sorte stiller Ruecknahme, die man dem Geraet zuschreibt und nicht der App.
      //
      // Also umgekehrt: der Regler wird auf das Modell geschrieben und nicht das Modell auf
      // den Regler. Die Ableitung aus dem Traegheitsmoment (steerDaempfungFor) bleibt im
      // Modell und bleibt richtig - sie ist jetzt ein Vorschlag und keine Vorschrift.
      // Anzeige und Modell stimmen weiter ueberein, und die Pruefung "Regler und Modell
      // sagen beim Laden dasselbe" behaelt ihren Gegenstand.
      if ($('phys-steerdamp')) {
        steerDaempfungSetzen(parseFloat($('phys-steerdamp').value), false);
      }
      zeigeLayoutDaten();
      markDrivetrainChartsDirty();
      if (melden) {
        const opt = $('setting-layout').selectedOptions[0];
        log('Fahrzeuglayout: ' + (opt ? opt.textContent : name) + '.', 'info');
        showHudToast((opt ? opt.textContent : name).toUpperCase());
      }
      try { localStorage.setItem(LAYOUT_STORE, name); } catch (e) { /* privater Modus */ }
    };
    try {
      const gespeichert = localStorage.getItem(LAYOUT_STORE);
      if (gespeichert) $('setting-layout').value = gespeichert;
    } catch (e) { /* privater Modus */ }
    $('setting-layout').addEventListener('change', () => anwenden(true));
    // Beim Sprachwechsel neu zeichnen: die Datenzeile wird aus t()-Stuecken zusammengesetzt
    // und ist damit fuer den Textknoten-Uebersetzer unerreichbar.
    if (typeof i18nOnLangChange === 'function') i18nOnLangChange(zeigeLayoutDaten);
    anwenden(false);
  }

  // ---- Cockpit-Ansicht ---------------------------------------------------------------
  //
  // Sie setzt ein Attribut am body und sonst nichts. Kein Neuaufbau, keine Klasse an
  // einzelnen Kacheln: die drei Ansichten unterscheiden sich ausschliesslich in den acht
  // --gt3-Variablen, und das Umsetzen einer Variable faerbt jede Regel mit, die sie liest.
  //
  // EIGENE ABLAGE, wie beim Layout und beim Getriebe: der Waehler traegt data-preset-skip,
  // weil eine Voreinstellung eine Abstimmung ist und das Aussehen keine.
  const COCKPIT_STORE = 'chc.cockpit.v1';
  // ---- Ueberleitung v1.3.58: ACC wird die Vorgabe ------------------------------------
  //
  // BESTELLT: "Mach diese Ansicht [ACC] zum Standard." Ein neuer Nutzer bekommt sie ueber das
  // selected im Waehler. Ein BESTANDSNUTZER hat aber fast immer 'omega' gespeichert, auch ohne
  // es je gewaehlt zu haben: ansichtAnwenden() schreibt den Wert bei JEDEM Start. Ein
  // gespeichertes 'omega' heisst also nur "die alte Vorgabe" - es wird darum EINMAL auf 'acc'
  // umgestellt. Der Merker sorgt dafuer, dass es bei einem Mal bleibt: wer danach wieder
  // Omega waehlt, behaelt es. Jede andere gespeicherte Ansicht war eine Wahl und bleibt.
  //
  // Als Funktion mit uebergebener Ablage, damit der Selbsttest sie an einer Attrappe fahren
  // kann, ohne die echte Einstellung anzufassen.
  //
  // v1.3.76 GEMELDET: "Wenn ich ins Cockpit gehe (1.3.75), sieht es noch wie das alte aus [...]
  // Standardmaessig sollte das neue da sein." Die erste Ueberleitung griff nur bei 'omega'; wer
  // irgendwann GT3, Modern o. Ae. gewaehlt hatte, blieb dort. Darum ein ZWEITER, einmaliger Merker
  // (v2): JEDE gespeicherte Ansicht wird einmal auf ACC gestellt. Danach gilt wieder die eigene
  // Wahl - wer erneut etwas anderes waehlt, behaelt es.
  const COCKPIT_ACC_VORGABE = 'chc.cockpit.acc.v2';
  function cockpitVorgabeUmstellen(ablage) {
    if (ablage.getItem(COCKPIT_ACC_VORGABE)) return false;
    const vorher = ablage.getItem(COCKPIT_STORE);
    const umgestellt = !!vorher && vorher !== 'acc';
    if (umgestellt) ablage.setItem(COCKPIT_STORE, 'acc');
    ablage.setItem(COCKPIT_ACC_VORGABE, '1');
    return umgestellt;
  }
  if ($('setting-cockpit')) {
    const ansichtAnwenden = (melden) => {
      const v = $('setting-cockpit').value;
      // 'omega' setzt KEIN Attribut: so stehen die Werte aus :root, und Omega ist damit nicht
      // eine zweite Kopie derselben Zahlen. Omega war bis v1.3.57 die Vorgabe (seit v1.3.58
      // ist es ACC, siehe cockpitVorgabeUmstellen) und hiess bis v0.5.16 'gt3'; unter diesem
      // Namen steht jetzt eine ANDERE Ansicht, siehe die Ueberleitung darunter.
      if (v === 'omega') document.body.removeAttribute('data-cockpit');
      else document.body.setAttribute('data-cockpit', v);
      if (melden) {
        const opt = $('setting-cockpit').selectedOptions[0];
        log('Cockpit-Ansicht: ' + (opt ? opt.textContent : v) + '.', 'info');
      }
      try { localStorage.setItem(COCKPIT_STORE, v); } catch (e) { /* privater Modus */ }
    };
    // ---- Ueberleitung: aus dem alten 'gt3' wird 'omega' -----------------------------
    //
    // Der gespeicherte Wert 'gt3' meinte bis v0.5.16 die VORGABE. Ab jetzt ist 'gt3' eine
    // eigene Ansicht mit schwarzen Kacheln - wer die App vorher benutzt hat, bekaeme also
    // beim naechsten Start still ein anderes Cockpit.
    //
    // Der Merker ist noetig und nicht Zierde: OHNE ihn liesse sich nicht unterscheiden, ob
    // ein gespeichertes 'gt3' von frueher stammt oder eine frische Wahl der neuen Ansicht
    // ist - und die Ueberleitung wuerde die neue Ansicht bei jedem Start wieder wegnehmen.
    const COCKPIT_UMBENANNT = 'chc.cockpit.omega.v1';
    try {
      if (!localStorage.getItem(COCKPIT_UMBENANNT)) {
        if (localStorage.getItem(COCKPIT_STORE) === 'gt3') {
          localStorage.setItem(COCKPIT_STORE, 'omega');
          log('Cockpit-Ansicht: die bisherige Vorgabe heisst jetzt "Omega". Unter "GT3" '
              + 'steht seit v0.5.16 eine neue Ansicht mit schwarzen Kacheln.', 'info');
        }
        localStorage.setItem(COCKPIT_UMBENANNT, '1');
      }
    } catch (e) { /* privater Modus */ }
    try {
      if (cockpitVorgabeUmstellen(localStorage)) {
        log('Cockpit-Ansicht: neue Vorgabe ist "ACC". Omega bleibt unter Optionen > '
            + 'Allgemein > Cockpit-Ansicht waehlbar.', 'info');
      }
    } catch (e) { /* privater Modus */ }
    try {
      const gespeichert = localStorage.getItem(COCKPIT_STORE);
      if (gespeichert) $('setting-cockpit').value = gespeichert;
    } catch (e) { /* privater Modus */ }
    $('setting-cockpit').addEventListener('change', () => ansichtAnwenden(true));
    ansichtAnwenden(false);
  }

  // ---- Getriebeart -------------------------------------------------------------------
  //
  // Dieselbe Bauform wie das Layout darueber, und aus demselben Grund eine EIGENE Ablage:
  // der Waehler traegt data-preset-skip, also fasst ihn presetControls() nicht an - und
  // ohne eigene Ablage faellt er bei jedem Neuladen auf GT3 zurueck.
  const GEARBOX_STORE = 'chc.gearbox.v1';
  if ($('setting-gearbox')) {
    const zeigeGetriebeDaten = () => {
      const el = $('gearbox-info');
      if (!el) return;
      const cfg = physEngine.config;
      // Dieselbe Rechnung, die die Doku fuer ihre Gangtabelle benutzt: topFrac mal
      // Hoechstgeschwindigkeit, hier in Tacho-Kilometern, also mit REAL_SCALE.
      const gaenge = cfg.gears.map((g, i) => (i + 1) + '. '
        + Math.round(g.topFrac * cfg.topSpeedKmh * TACHO_SCALE)).join(' \u00b7 ');
      el.textContent = cfg.gears.length + ' ' + t('G\u00e4nge') + ' \u00b7 '
        + gaenge + ' km/h \u00b7 ' + t('Schaltzeit') + ' ' + cfg.shiftMs + ' ms';
    };
    // ZWEI ARGUMENTE UND NICHT EINES, und der Grund ist die Ladereihenfolge: `garage` ist
    // ein const in 90-ghosts.js, also in einer SPAETEREN Quelldatei. Beim ersten Aufruf hier
    // ist es noch in seiner temporalen Todeszone, und dort wirft schon `typeof garage` -
    // was die ganze IIFE mitnimmt und OMEGA_TEST verschwinden laesst. Beim Laden gibt es
    // ausserdem keine Ghosts, also ist der Verzicht nicht nur sicher, sondern richtig.
    const getriebeAnwenden = (melden, mitGhosts) => {
      const name = physEngine.applyGearbox($('setting-gearbox').value);
      // Wie beim Layout: war der abgelegte Name unbekannt, faellt applyGearbox auf gt3
      // zurueck, und dann muss die Auswahl mitkommen.
      if ($('setting-gearbox').value !== name) $('setting-gearbox').value = name;
      if (mitGhosts) {
        // Die Ghosts teilen das UEBERSETZUNGS-ARRAY per Verweis, sind also schon umgestellt.
        // Ihre SKALARE - Schaltpunkte, Schaltzeit, rpmScale, ratioRef - sind aber Kopien aus
        // dem Augenblick ihrer Einrichtung. Ohne diese Schleife schaltet ein fahrender Ghost
        // weiter nach den alten Punkten, und von aussen sieht das aus wie "der Ghost
        // schaltet falsch".
        garage.forEach(c => {
          if (!c.ghost || !c.ghost.engine || c.ghost.engine === physEngine) return;
          const gc = c.ghost.engine.config, pc = physEngine.config;
          gc.ratioRef = pc.ratioRef;
          gc.upshiftRpm = pc.upshiftRpm;
          gc.downshiftRpm = pc.downshiftRpm;
          gc.shiftMs = pc.shiftMs;
          gc.rpmScale = pc.rpmScale;
          // v1.3.5: der NPC-Motor (ghostMaxMotor) setzt Schaltzeit und Rueckschaltpunkt nur beim
          // Stufenwechsel; hier neu anstossen, mit der Schaltzeit des neuen Getriebes als Grundwert.
          c.ghost.basisShiftMs = pc.shiftMs;
          gc.npcMotorArt = null;
          c.ghost.engine.state.currentGear =
            Math.min(c.ghost.engine.state.currentGear, gc.gears.length - 1);
        });
      }
      zeigeGetriebeDaten();
      markDrivetrainChartsDirty();
      if (melden) {
        const opt = $('setting-gearbox').selectedOptions[0];
        log('Getriebe: ' + (opt ? opt.textContent : name) + '.', 'info');
        showHudToast((opt ? opt.textContent : name).toUpperCase());
      }
      try { localStorage.setItem(GEARBOX_STORE, name); } catch (e) { /* privater Modus */ }
    };
    try {
      const gespeichert = localStorage.getItem(GEARBOX_STORE);
      if (gespeichert) $('setting-gearbox').value = gespeichert;
    } catch (e) { /* privater Modus */ }
    $('setting-gearbox').addEventListener('change', () => getriebeAnwenden(true, true));
    if (typeof i18nOnLangChange === 'function') i18nOnLangChange(zeigeGetriebeDaten);
    getriebeAnwenden(false, false);
  }

  // ---- Drei Stellungen, ein abgeleiteter Schalter ------------------------------------
  //
  // physicsEnabled BLEIBT und wird abgeleitet: neun Stellen im Projekt verzweigen darauf
  // (Sendeweg, Fahrschleife, Schalttasten, Motorton), und sie alle auf eine dritte
  // Moeglichkeit umzuschreiben waere neun Gelegenheiten, eine zu vergessen.
  //
  // Der Drift-Modus faehrt wie "Aus" - rohe Stickstellung, keine Gaenge -, deshalb ist
  // physicsEnabled dort false. Was ihn unterscheidet, sitzt im Sendeweg: das Gegensteuern.
  // PACEJKA ist "Physik" plus ein Schritt: dieselbe Kette (Gaenge, Reibkreis, Kennlinien),
  // danach formt pacejkaStep() den Lenkbefehl am Limit. Deshalb physicsEnabled = true, und
  // der Unterschied sitzt allein in config.pacejka - fuer BEIDE Autos.
  // GRAN ACCELERATO: die gran*-Stellschrauben (config, kein DOM-Regler) haengen am MODUS
  // "gran" und nicht am Preset. Bis 1.2.66 leitete setzeGran() sie aus presetAktiv() ab:
  // ein verstellter Regler (dann ist kein Preset mehr "aktiv") oder ein Laden aus der
  // Selbstsicherung schaltete die Gierregelung ab, waehrend der Modus noch "gran" war, und
  // wer "Gran Accelerato" direkt im Auswahlfeld waehlte, bekam sie gar nicht. EINE Stelle:
  // physModusAnwenden() (laeuft bei jedem Wechsel des Auswahlfelds, also auch nach
  // applyPreset() und nach dem Laden). AUS = die Grundwerte aus 40-physics.js.
  // v1.3.5 BESTELLT: "Neues Fahrgefuehl Gran Accelerato pruefen und verbessern. Soll sich anfuehlen
  // wie eine Kombination aus Gran Turismo Sport und Assetto Corsa Competizione. Wenn noetig, mach 2
  // Modi draus (Gran Hybrismo und Assetto Carrera)." Zwei Modi, weil die Benchmarks sich in genau
  // den Punkten widersprechen, die das Gefuehl ausmachen (Hilfen, Lastwechsel, Reifenfenster).
  // Interner Wert bleibt 'gran' (= Gran Hybrismo, gespeicherte Stände laden weiter), neu ist 'acc'.
  //   gran / Gran Hybrismo (GT Sport): viel Grip (granGripPlus, Abtrieb), flacher Reifenscheitel
  //     (C 1,15, E 0), kaum Lastwechsel (starke degressive Lastempfindlichkeit, und granLastGier
  //     -0,12 gleicht den Trail-Bonus der Grundphysik etwa aus: Gas und Bremse verdrehen das Auto kaum),
  //     Stabilitaetshilfe (granStabi nimmt 60 % des Uebersteuerns weg, granGier faengt am
  //     Schwimmwinkel), ABS-Gefuehl (beim Bremsen bleiben 85 % Einschlag), Reifenzustand nur zu
  //     40 % an der Haftgrenze, sanfter Gieraufbau.
  //   acc / Assetto Carrera (ACC): Gier aus der Lastverlagerung (granLastGier: Trail-Braking und
  //     Lupfen drehen ein, Gas schiebt), lockere Lastkopplung (0,5/1,9 statt 0,6/1,6), das Heck
  //     kommt im Modus selbst (granHeck, ohne Halten - das bleibt am Schalter), scharfer Scheitel
  //     (C 1,7, E -1), Reifenfenster (Zustand zu 120 %, +6 % Griff um tyreOptimalC), keine Hilfen.
  const GRAN_WERTE = {
    gran: { granArt: 'gran', granAeroK: 0.2, granLenkTempo: 0.35, granZentrier: 0.12, granGier: 0.8,
            granLastEmpf: 0.3, granTauUeber: 0.45, granYawTau: 0.34, granYawFeed: 0.15,
            granC: 1.15, granE: 0, granGripPlus: 1.12, granHeckReserve: 1.35, granHeck: 0,
            granStabi: 0.6, granLastGier: -0.12, granVornMin: 0.6, granHintenMax: 1.6, granAbs: 0.85,
            granTempEinfluss: 0.4, granTempOpt: 0 },
    acc: { granArt: 'acc', granAeroK: 0.15, granLenkTempo: 0.25, granZentrier: 0.06, granGier: 0.3,
           granLastEmpf: 0.08, granTauUeber: 0.2, granYawTau: 0.22, granYawFeed: 0.3,
           granC: 1.7, granE: -1.0, granGripPlus: 1.0, granHeckReserve: 1.08, granHeck: 1,
           granStabi: 0, granLastGier: 0.5, granVornMin: 0.5, granHintenMax: 1.9, granAbs: 0,
           granTempEinfluss: 1.2, granTempOpt: 0.06 },
    // v1.5.25 / v2.0.32: Echt-Auto LibreCorsa GT3 auf ACC-Niveau (60d5-librecorsa.js): Verbundschlupf (C 1,65,
    // asymmetrischer Abfall), dynamische Nick-Aero-Balance (Trail-Braking), Lamellensperre (Zug/Schub),
    // 14-Hz-Schlupf-ABS (0..10, bei 0 echtes Blockieren) und 23-Hz-Schlupf-TC (0..10). Das Heck kommt NICHT von selbst
    // (granHeck 0): es folgt strikt dem Schalter "Uebersteuern" (Vorgabe aus).
    librecorsa: { granArt: 'librecorsa', granAeroK: 0.26, granLenkTempo: 0.24, granZentrier: 0.11, granGier: 0.48,
           granLastEmpf: 0.13, granTauUeber: 0.22, granYawTau: 0.21, granYawFeed: 0.26,
           granC: 1.65, granE: -0.6, granGripPlus: 1.04, granHeckReserve: 1.16, granHeck: 0,
           granStabi: 0.18, granLastGier: 0.38, granVornMin: 0.54, granHintenMax: 1.85, granAbs: 0.7,
           granTempEinfluss: 1.0, granTempOpt: 0.05,
           lcAbsStufe: 5, lcTcStufe: 5, lcNickAeroV: 0.16, lcNickAeroH: 0.08, lcSperrZug: 0.40, lcSperrSchub: 0.30 },
  };
  // Bisheriger Name fuer die Hybrismo-Werte (Selbsttests, Schnappschuss-Pruefung).
  const GRAN_AN = GRAN_WERTE.gran;
  const GRAN_AUS = { granArt: '', granAeroK: 0, granLenkTempo: 0, granZentrier: 0, granGier: 0,
                     granLastEmpf: 0, granTauUeber: 0.25, granYawTau: 0.28, granYawFeed: 0,
                     granC: 0, granE: null, granGripPlus: 1, granHeckReserve: 0, granHeck: 0,
                     granStabi: 0, granLastGier: 0, granVornMin: 0.6, granHintenMax: 1.6, granAbs: 0,
                     granTempEinfluss: 1, granTempOpt: 0,
                     lcAbsStufe: 5, lcTcStufe: 5, lcNickAeroV: 0.16, lcNickAeroH: 0.08, lcSperrZug: 0.40, lcSperrSchub: 0.30 };
  // Die Physikmodi, die mit granStep() rechnen. Alias: der alte Anzeigename "Gran Accelerato"
  // (und seine Schreibweisen) ist Gran Hybrismo.
  const GRAN_MODI = ['gran', 'acc', 'librecorsa'];
  const PHYS_MODUS_ALIAS = { 'Gran Accelerato': 'gran', 'gran accelerato': 'gran', granaccelerato: 'gran',
                             'Gran Hybrismo': 'gran', 'Assetto Carrera': 'acc', assettocarrera: 'acc', LibreCorsa: 'librecorsa',
                             'Ants (WIP)': 'ants', Ants: 'ants' };
  // v1.5.25: Gran Hybrismo und Assetto Carrera sind entfernt. Ein gespeicherter Stand (Preset, Sicherung, Profil,
  // Challenge) mit diesen Modi faehrt im Auswahlfeld als LibreCorsa weiter. Die Werte GRAN_WERTE.gran/acc bleiben fuer
  // alte Aufrufer und Tests, auswaehlbar sind sie nicht mehr.
  const PHYS_MODUS_ENTFERNT = { gran: 'librecorsa', acc: 'librecorsa' };
  function physModusNormal(v) { return PHYS_MODUS_ALIAS[v] || v; }
  // Rechnet dieser Steuerungsmodus mit der Physik-Kette (Physik, Pacejka, Ants (WIP), Gran Hybrismo, Assetto Carrera, LibreCorsa)?
  function physModusIstPhysik(v) { v = physModusNormal(v); return v === 'physik' || v === 'pacejka' || v === 'ants' || GRAN_MODI.includes(v); }
  // an: 'gran' | 'acc' | true (= 'gran', alte Aufrufer) | false/'' (aus).
  function granWerteSetzen(cfg, an) {
    if (!cfg) return;
    const art = an === true ? 'gran' : (GRAN_MODI.includes(physModusNormal(an)) ? physModusNormal(an) : '');
    Object.assign(cfg, art ? GRAN_WERTE[art] : GRAN_AUS);
    cfg.gran = !!art;
    if (art) cfg.pacejka = true;
  }
  function alleZusatzMotorenSetzen(fn) {
    if (typeof physEngine2 !== 'undefined' && physEngine2) fn(physEngine2);
    if (typeof zusatzCache !== 'undefined' && zusatzCache) {
      for (let n = 3; n <= SPIELER_MAX; n++) {
        if (zusatzCache[n] && zusatzCache[n].motor) fn(zusatzCache[n].motor);
      }
    }
  }
  function physModusAnwenden(melden) {
    let v = $('phys-mode') ? $('phys-mode').value : 'physik';
    // Ein alter Name im Auswahlfeld (Sicherung, Profil) wird auf den Wert umgestellt.
    if (PHYS_MODUS_ALIAS[v] && $('phys-mode')) { v = PHYS_MODUS_ALIAS[v]; $('phys-mode').value = v; }
    if (PHYS_MODUS_ENTFERNT[v] && $('phys-mode')) { v = PHYS_MODUS_ENTFERNT[v]; $('phys-mode').value = v; }
    driftModus = (v === 'drift');
    physicsEnabled = physModusIstPhysik(v);
    const pac = (v === 'pacejka' || v === 'ants' || GRAN_MODI.includes(v));
    const isAnts = (v === 'ants');
    physEngine.config.pacejka = pac;
    physEngine.config.ants = isAnts;
    granWerteSetzen(physEngine.config, v);
    alleZusatzMotorenSetzen((m) => { m.config.pacejka = pac; m.config.ants = isAnts; granWerteSetzen(m.config, v); });
    physLastTime = null;
    if (melden) {
      log('Steuerungsmodus: ' + (v === 'physik' ? 'Physik'
                             : v === 'pacejka' ? 'Pacejka (experimentell)'
                             : v === 'ants' ? 'Ants (WIP)'
                             : v === 'gran' ? 'Gran Hybrismo'
                             : v === 'acc' ? 'Assetto Carrera'
                             : v === 'librecorsa' ? 'LibreCorsa'
                             : 'RC (Auslaufen, Bremse zweimal = rueckwaerts)'), 'info');
    }
  }
  if ($('phys-mode')) {
    $('phys-mode').addEventListener('change', () => physModusAnwenden(true));
    physModusAnwenden(false);
  }

  // Der Knopf ruft DIESELBE Funktion, die auch der Selbsttest benutzt: zwei Wege zu
  // einer Messung waeren zwei Messungen.
  if ($('drift-probe')) {
    $('drift-probe').addEventListener('click', async () => {
      const out = $('drift-probe-out');
      if (!window.OMEGA_TEST || !OMEGA_TEST.driftProbe) {
        out.textContent = 'Messstand nicht vorhanden.';
        return;
      }
      out.textContent = 'Vollgas geradeaus, ohne zu lenken \u2026';
      const r = await OMEGA_TEST.driftProbe(4000);
      if (!r.mitTempo) {
        out.textContent = t('Das Auto ist nicht gefahren – ohne Fahrt gibt es kein Drehsignal, Byte 3 schwankt erst dann.');
        return;
      }
      const teile = [
        r.mitTempo + ' von ' + r.punkte + ' Messpunkten mit Tempo',
        r.geradeaus + ' davon ohne Lenkeingabe',
        'Drehsignal geradeaus: ' + (r.gyroGeradeaus === null ? '\u2013' : r.gyroGeradeaus),
        'insgesamt: ' + (r.gyroInsgesamt === null ? '\u2013' : r.gyroInsgesamt),
        'Massstab: ' + (r.spanEnde === null ? '\u2013' : Math.round(r.spanEnde)),
      ];
      // KEIN URTEIL. Ob 0,3 viel ist, entscheidet das Auto auf dem Teppich; diese Zeile
      // sagt nur, was gemessen wurde.
      out.textContent = teile.join(' \u00b7 ');
      log('Drift-Probe: ' + teile.join(' | '), 'info');
    });
  }

  // Die zwei Stellschrauben des Pacejka-Modus, fuer alle Spieler gleich.
  if ($('setting-pac-ueber')) {
    const ueber = () => {
      const val = $('setting-pac-ueber').checked;
      physEngine.config.pacejkaUebersteuern = val;
      alleZusatzMotorenSetzen((m) => { m.config.pacejkaUebersteuern = val; });
    };
    $('setting-pac-ueber').addEventListener('change', ueber);
    ueber();
  }
  if ($('setting-lc-echt-tempo')) {
    const lcTempo = () => {
      const v = Math.max(0.8, Math.min(1.2, parseFloat($('setting-lc-echt-tempo').value) || 1));
      physEngine.config.lcEchtTempo = v;
      alleZusatzMotorenSetzen((m) => { m.config.lcEchtTempo = v; });
      if ($('setting-lc-echt-tempo-val')) $('setting-lc-echt-tempo-val').textContent = Math.round(v * 100) + '%';
    };
    $('setting-lc-echt-tempo').addEventListener('input', lcTempo);
    $('setting-lc-echt-tempo').addEventListener('change', lcTempo);
    lcTempo();
  }
  if ($('setting-lc-echt-massstab')) {
    const lcMass = () => {
      const raw = parseInt($('setting-lc-echt-massstab').value, 10);
      const v = raw === 43 || raw === 36 ? raw : 50;
      physEngine.config.lcEchtMassstab = v;
      alleZusatzMotorenSetzen((m) => { m.config.lcEchtMassstab = v; });
    };
    $('setting-lc-echt-massstab').addEventListener('input', lcMass);
    $('setting-lc-echt-massstab').addEventListener('change', lcMass);
    lcMass();
  }
  // ---- RUECKWAERTSGANG: GAS UND BREMSE ZUSAMMEN (WIP) ------------------------------------
  // BESTELLT: "Rueckwaertsgang ausloesen, wenn im Stand Gas und Bremse gleichzeitig gedrueckt werden, wie in der
  // Original-App. Ich fahre nur rueckwaerts, wenn beide Tasten gedrueckt sind. Ich fahre wieder vorwaerts, wenn
  // ich beide Tasten fuer zum Beispiel 200 ms nicht betaetige - dazu derselbe Parameter, die Haltezeit."
  //
  // Gas und Bremse laufen in dieser App technisch als EINE vorzeichenbehaftete Zahl (throttleY = Gas minus
  // Bremse): "beides voll" hebt sich darin zu 0 auf und ist von "nichts gedrueckt" nicht zu unterscheiden. Die
  // rohen, UNVERRECHNETEN Werte beider Pedale gibt es nur an der jeweiligen Eingabequelle selbst (Gamepad-
  // Trigger in pollGamepad/pollPadZusatz, Pfeiltasten in der Tastaturabfrage) - dort ruft jede Quelle diese
  // Funktion mit ihren rohen Werten auf, BEVOR sie zu throttleY verrechnet werden.
  //
  // DER ABLAUF, wenn diese Funktion den Rueckwaertsgang eingelegt hat (gbRueck[nr]):
  //   beide Pedale gedrueckt   -> Gas nach hinten (der Rueckgabewert ist der Gaswert; "Gas minus Bremse" waere 0)
  //   nur ein Pedal            -> kein Antrieb (Rueckgabe 0 bzw. die Bremse); die Bremse bremst weiter
  //   beide ganz los           -> nach der Haltezeit zurueck in den 1. Gang, wie die Vorwaerts-Schalttaste (Kreis/B)
  // Ein Rueckwaertsgang, den die Schalttaste eingelegt hat, bleibt unberuehrt: dort gilt wie bisher Gas = rueckwaerts.
  // Nur Automatik, nicht RC, nicht unter Autopilot.
  //
  // JE SPIELER UND JE EINGABEQUELLE EINE EIGENE HALTEZEIT-UHR zum Einlegen (Schluessel "1/pad", "1/tast", "2/pad", ...).
  // GEMELDET: im Cockpit kam das R nie, auf der Optionsseite schon. Die Tastaturabfrage laeuft im Cockpit alle
  // 30 ms auch ohne Taste und meldete dann "kein Pedal" - das setzte die Uhr zurueck, die das Gamepad gerade
  // hochzaehlte. Eine ruhige Quelle darf eine andere nie stoeren. Fuers ZURUECKSCHALTEN gilt dasselbe andersherum:
  // "beide los" heisst, dass ALLE Quellen des Spielers ruhig sind - dafuer merkt sich gbAktivAm[nr] den letzten
  // Zeitpunkt, an dem irgendeine Quelle ein Pedal gedrueckt hatte.
  const gbHaltSeit = Object.create(null);
  const gbToast = Object.create(null);
  const gbRueck = Object.create(null);
  const gbAktivAm = Object.create(null);
  const gbAus = Object.create(null);        // je Spieler: Zeitpunkt des letzten Ausroll-Schritts (0 = nicht am Ausrollen)
  const GB_LOS = 0.1;                       // darunter gilt ein Pedal als ganz losgelassen
  const GB_STEHT_KMH = 0.5;                 // darunter gilt das Auto beim Ausrollen als stehend (Byte dann praktisch 0)
  function gasBremseAn() { const el = $('setting-gasbrake-reverse'); return !!(el && el.checked); }
  function gasBremseDruck() {
    const el = $('setting-gasbrake-reverse-druck');
    const v = el ? parseFloat(el.value) : 50;
    return Number.isFinite(v) ? Math.max(0.1, Math.min(1, v / 100)) : 0.5;
  }
  function gasBremseHaltMs() {
    const el = $('setting-gasbrake-reverse-ms');
    const v = el ? parseFloat(el.value) : 100;
    return Number.isFinite(v) ? Math.max(0, Math.min(500, v)) : 100;
  }
  function gasBremseKmh() {
    const el = $('setting-gasbrake-reverse-kmh');
    const v = el ? parseFloat(el.value) : 10;
    return Number.isFinite(v) ? Math.max(0, Math.min(40, v)) : 10;
  }
  function gasBremseAusMs() {
    const el = $('setting-gasbrake-reverse-aus');
    const v = el ? parseFloat(el.value) : 600;
    return Number.isFinite(v) ? Math.max(0, Math.min(3000, v)) : 600;
  }
  for (const [id, lies, einheit] of [
    ['setting-gasbrake-reverse-druck', () => Math.round(gasBremseDruck() * 100), ' %'],
    ['setting-gasbrake-reverse-ms', () => Math.round(gasBremseHaltMs()), ' ms'],
    ['setting-gasbrake-reverse-kmh', () => Math.round(gasBremseKmh()), ' km/h'],
    ['setting-gasbrake-reverse-aus', () => Math.round(gasBremseAusMs()), ' ms'],
  ]) {
    const reg = $(id);
    if (!reg) continue;
    const zeigen = () => { const v = $(id + '-val'); if (v) v.textContent = lies() + einheit; };
    reg.addEventListener('input', zeigen); zeigen();
  }
  // Live-Anzeige unter der Option (nur Spieler 1): was die App gerade sieht und warum sie (noch) nicht
  // einlegt. Geschrieben wird hoechstens alle 150 ms und nur, solange die Seite sichtbar ist
  // (offsetParent), damit der Takt davon nichts merkt. HINWEIS: kein <small> - optInfoEinrichten()
  // (98c-opt-info.js) versteckt jedes <small> in einem Zeilenlabel hinter dem i-Knopf.
  // Latenz (WIP): offsetParent erzwingt ein Layout, und gbStatus laeuft aus dem 30-ms-Tastaturtakt und der
  // Pad-Abfrage - gemessen 6 % des Hauptfadens (CPU 4x) nur fuer dieses Lesen. Jetzt ZUERST die Uhr, und eine
  // unsichtbare Anzeige wird hoechstens alle GB_SICHT_MS erneut geprueft.
  const GB_SICHT_MS = 250;
  let gbAufrufe = 0, gbStatusAt = 0, gbSichtAt = 0;
  // v1.7.78: Sichtbarkeit ueber Klassen (offene Unterseite im aktiven Tab) statt offsetParent - das erzwang alle 250 ms
  // ein Layout der ganzen Seite (auf der Challenges-Seite gemessen 64 ms je 8 s). Eigene Funktion, damit der Selbsttest
  // die Anzeige "sichtbar" stellen kann.
  function gbSichtbar(el) {
    const sub = el.closest('.subpage'), tab = el.closest('.tabpage');
    return !((sub && !sub.classList.contains('on')) || (tab && !tab.classList.contains('active')) || el.closest('[hidden]'));
  }
  function gbStatus(gasRoh, bremsRoh, kmhAnz, grund) {
    const jetzt = rennZeitJetzt();
    // Springt die Uhr zurueck (jetzt < gbStatusAt), wird trotzdem geschrieben - sonst bliebe die Anzeige
    // stumm, bis die Uhr den alten Zeitpunkt wieder erreicht hat.
    if (jetzt >= gbStatusAt && jetzt - gbStatusAt < 150) return;
    if (jetzt >= gbSichtAt && jetzt - gbSichtAt < GB_SICHT_MS) return;
    const el = $('setting-gasbrake-reverse-status');
    if (!el) return;
    if (!gbSichtbar(el)) { gbSichtAt = jetzt; return; }
    gbSichtAt = 0;
    gbStatusAt = jetzt;
    const st = physEngine.state;
    const aus = (typeof physOutThrottle === 'number') ? physOutThrottle : 0;
    el.textContent = t('Gas') + ' ' + Math.round(gasRoh * 100) + ' % · ' + t('Bremse') + ' ' + Math.round(bremsRoh * 100) + ' % · '
                   + Math.round(st.speedKmh * REAL_SCALE) + ' km/h · ' + t('Gang') + ' ' + gearLabel(st) + ' · '
                   + t('Ausgabe') + ' ' + aus.toFixed(2) + ' · ' + t(grund) + ' · #' + gbAufrufe;
  }
  // gasRoh/bremsRoh: 0..1, UNVERRECHNET. Digitale Quellen (Tastatur) duerfen 0 oder 1 uebergeben.
  // z: der Zusatzplatz von Spieler 2 oder 3 (zusatzPlatz(nr)); ohne z gilt Spieler 1. Jeder Spieler hat seine
  // eigene Physik-Instanz (physEngine bzw. z.motor), eigene Uhren und seinen eigenen Autopilot-Zustand.
  // quelle: 'pad' (Vorgabe) oder 'tast' (Pfeiltasten).
  // RUECKGABE: null = nichts zu aendern (der Aufrufer rechnet wie bisher Gas minus Bremse), sonst die logische
  // Gaszahl (-1..1), die der Aufrufer STATTDESSEN an die Physik gibt.
  function gasBremseRueckwaertsPruefen(gasRoh, bremsRoh, z, quelle) {
    const nr = z ? z.nr : 1;
    const uhrKey = nr + '/' + (quelle || 'pad');
    const motor = z ? z.motor : physEngine;
    const cfg = motor.config, st = motor.state;
    const kmhAnz = Math.abs(st.speedKmh) * REAL_SCALE;
    if (!z) gbAufrufe++;
    if (st.driveMode !== 'reverse') { gbRueck[nr] = false; gbAus[nr] = 0; }   // per Schalttaste oder Reset verlassen: nicht mehr unser Gang
    if (!gasBremseAn()) {
      gbHaltSeit[uhrKey] = 0; gbToast[uhrKey] = null; gbRueck[nr] = false; gbAus[nr] = 0;
      if (!z) gbStatus(gasRoh, bremsRoh, kmhAnz, 'Option aus');
      return null;
    }
    const jetzt = rennZeitJetzt();
    const physZ = z && typeof spielerPhysikAn === 'function' ? spielerPhysikAn(z) : physicsEnabled;
    // Das gilt fuer BEIDE Richtungen: RC unberuehrt, nicht unter Autopilot, nur Automatik.
    const frei = physZ && !driftModus && cfg.autoShift
                 && !(typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(nr));
    const schwelle = gasBremseDruck();
    const beide = gasRoh >= schwelle && bremsRoh >= schwelle;

    // ---- IM RUECKWAERTSGANG, DEN DIESE FUNKTION EINGELEGT HAT -------------------------------------
    if (gbRueck[nr] && frei) {
      if (gasRoh >= GB_LOS || bremsRoh >= GB_LOS) { gbAktivAm[nr] = jetzt; gbAus[nr] = 0; }   // Pedal wieder betaetigt: kein Ausrollen mehr
      else if (!st.isShifting && jetzt - (gbAktivAm[nr] || 0) >= gasBremseHaltMs()) {
        // Beide Pedale (und alle Quellen) waren fuer die Haltezeit ganz los. ZUERST AUSROLLEN, dann vorwaerts.
        // GEMELDET: "er bleibt beim Loslassen abrupt stehen". Das Modell rollt von selbst weich aus, aber
        // triggerShift(1) setzt das Tempo SOFORT auf null (wie beim Druck auf die Schalttaste) - das Auto bekam
        // schlagartig das Byte 0. Darum laeuft das Modelltempo hier ueber die eingestellte Ausrollzeit weich
        // (exponentiell, Zeitkonstante = Ausrollzeit / 3) auf null, und erst wenn es steht, geht es in den
        // 1. Gang. Das Byte folgt dem Tempo, faellt also ohne Sprung. Mit 0 wie vorher: sofort.
        const ausMs = gasBremseAusMs();
        const vAnz = Math.abs(st.speedKmh) * REAL_SCALE;
        if (ausMs > 0 && vAnz > GB_STEHT_KMH) {
          const dt = gbAus[nr] ? Math.max(0, Math.min(200, jetzt - gbAus[nr])) : 0;     // erster Schritt: noch nichts abziehen
          gbAus[nr] = jetzt;
          st.speedKmh *= Math.exp(-dt / (ausMs / 3));
          if (!z) gbStatus(gasRoh, bremsRoh, kmhAnz, 'Rückwärtsgang: rollt aus');
          return 0;
        }
        gbRueck[nr] = false; gbHaltSeit[uhrKey] = 0; gbAus[nr] = 0;
        motor.triggerShift(1);
        if (!z) gbStatus(gasRoh, bremsRoh, kmhAnz, 'vorwärts eingelegt');
        return 0;
      }
      if (!z) {
        gbStatus(gasRoh, bremsRoh, kmhAnz, beide ? 'Rückwärtsfahrt: beide Pedale'
          : (gasRoh >= GB_LOS || bremsRoh >= GB_LOS) ? 'Rückwärtsgang: nur ein Pedal, kein Antrieb' : 'Rückwärtsgang: Pedale los, Haltezeit läuft');
      }
      return beide ? gasRoh : -bremsRoh;                              // nur bei BEIDEN Pedalen Gas nach hinten
    }

    // ---- RUECKWAERTSGANG EINLEGEN: im Stand Gas und Bremse zugleich -------------------------------
    if (!beide) {
      gbHaltSeit[uhrKey] = 0; gbToast[uhrKey] = null;
      if (!z) gbStatus(gasRoh, bremsRoh, kmhAnz, 'ein Pedal fehlt oder unter der Druckschwelle');
      return null;
    }
    // Die Haltezeit-Uhr laeuft NUR, solange auch alle anderen Bedingungen erfuellt sind. Sonst zaehlte sie
    // waehrend eines Autopiloten (Gelb, Scan) oder bei zu hohem Tempo mit, und beim Ende des Autopiloten
    // haette das Auto bei noch gehaltenen Pedalen sofort eingelegt.
    let grund = null;
    if (!physZ || driftModus) grund = 'Fahrgefühl RC';
    else if (typeof autopilotGreiftFuer === 'function' && autopilotGreiftFuer(nr)) grund = 'Autopilot fährt';
    else if (!cfg.autoShift) grund = 'Automatikgetriebe aus';
    else if (st.driveMode === 'reverse') grund = 'Rückwärtsgang liegt schon an';
    else if (kmhAnz >= gasBremseKmh()) grund = 'zu schnell';
    if (grund) {
      gbHaltSeit[uhrKey] = 0;
      if (!z) {
        gbStatus(gasRoh, bremsRoh, kmhAnz, grund);
        // Im Cockpit ist die Optionsseite nicht zu sehen: ein Grund, der das Einlegen verhindert, wird dort
        // einmal je Druck (und bei jedem Wechsel des Grundes) kurz eingeblendet, statt stumm zu bleiben.
        if (grund !== gbToast[uhrKey]) {
          gbToast[uhrKey] = grund;
          if (typeof showHudToast === 'function') showHudToast(t('Gas') + '+' + t('Bremse') + ': ' + t(grund));
        }
      }
      return null;
    }
    if (!gbHaltSeit[uhrKey]) gbHaltSeit[uhrKey] = jetzt;
    if (jetzt - gbHaltSeit[uhrKey] < gasBremseHaltMs()) { if (!z) gbStatus(gasRoh, bremsRoh, kmhAnz, 'Haltezeit läuft'); return null; }
    st.driveMode = 'reverse'; st.currentGear = 0; st.speedKmh = 0; st.neutralRpm = 0;
    st.brakeRevAuto = false; st.brakeRevHold = 0;
    motor.meldung('R\u00fcckw\u00e4rtsgang'); motor.ruck(0.3, 0.2, 90, 'schalt'); motor.schaltTon(-1);
    gbHaltSeit[uhrKey] = 0; gbRueck[nr] = true; gbAktivAm[nr] = jetzt; gbAus[nr] = 0;
    if (!z) gbStatus(gasRoh, bremsRoh, kmhAnz, 'eingelegt');
    return gasRoh;                                                   // beide gedrueckt: gleich Gas nach hinten
  }

  if ($('setting-pac-grenze')) {
    const grenze = (v) => {
      physEngine.config.pacejkaGrenze = v;
      alleZusatzMotorenSetzen((m) => { m.config.pacejkaGrenze = v; });
      $('setting-pac-grenze-val').textContent = Math.round(v * 100) + '%';
    };
    $('setting-pac-grenze').addEventListener('input', (e) => grenze(parseFloat(e.target.value)));
    grenze(parseFloat($('setting-pac-grenze').value));
  }

  // ---- Rueckmeldung aus dem Pacejka-Modus: Vibration ------------------------------------
  //
  // BESTELLT: "Beim Unter- und Uebersteuern soll Controllervibration getriggert werden."
  // Untersteuern ist ein ZUSTAND (die Front schiebt) - ein leises Brummen im leichten Motor,
  // solange es anhaelt. Uebersteuern ist ein EREIGNIS (das Heck kommt) - ein Stoss im starken
  // Motor. Hoechstens alle 250 ms ein Aufruf je Spieler, sonst stapeln sich die Effekte im Pad.
  // `wer` sorgt dafuer, dass nur der eigene Pad ruettelt.
  // v1.5.150: RICHTUNG und SCHWAECHER (wie LibreCorsa). Beim Gripverlust schiebt das Auto zur
  // AUSSENSEITE der Kurve, also vibriert genau die Seite aussen: Rechtskurve -> linke Seite,
  // Linkskurve -> rechte Seite. padRumbleRichtung (40-physics.js) verteilt das auf die Motoren.
  const pacRumbleZuletzt = { 1: 0, 2: 0, 3: 0, 4: 0 };
  function pacejkaRueckmeldung(motor, wer) {
    if (!motor.config.pacejka) return false;
    const st = motor.state;
    const istLc = motor.config.granArt === 'librecorsa';
    const lcTc = istLc && (st.lcTcAn || 0) > 0.15;
    const lcBlk = istLc && (st.lcRadBlock || 0) > 0.15;
    if (!st.pacZustand && !lcTc && !lcBlk) return false;
    // v1.5.125: mit angeschlossenem DualSense uebernimmt die Richtungshaptik auf den Griffmotoren
    // das Unter-/Uebersteuern (Spieler 1); der allgemeine Pad-Rumble wuerde sonst doppelt kommen.
    if (wer === 1 && typeof dsGripAktiv === 'function' && dsGripAktiv()) return false;
    const jetzt = performance.now();
    const takt = st.pacZustand === 'ueber' || lcTc ? 150 : 250;
    if (jetzt - (pacRumbleZuletzt[wer] || 0) < takt) return false;
    pacRumbleZuletzt[wer] = jetzt;
    if (st.pacZustand === 'ueber') {
      // v1.5.150: Richtungs-Rumble und deutlich schwaechere Staerke (wie LibreCorsa). Beim
      // Uebersteuern schiebt das Heck zur AUSSENSEITE der Kurve: Rechtskurve -> linke Seite,
      // Linkskurve -> rechte Seite (padRumbleRichtung in 40-physics.js).
      const k = Math.min(1, st.pacUeber / motor.config.pacejkaUeberMax);
      const dir = st.pacRichtung || Math.sign(st.dampedSteering);
      const mag = 0.3 + 0.2 * k;   // vorher 0,65..1,0 im starken Motor
      const ok = padRumbleRichtung(dir, mag, 170, 'rutschen', wer);
      if (ok && st.pacLeistung) setTimeout(() => padRumbleRichtung(dir, 0.12, 60, 'rutschen', wer), 90);
      return ok;
    }
    if (lcBlk) {
      return padRumble(0.28 + 0.24 * st.lcRadBlock, 0.22 + 0.22 * st.lcRadBlock, 110, 'untersteuern', wer);
    }
    if (lcTc && !st.pacZustand) {
      return padRumble(0.14 + 0.18 * st.lcTcAn, 0.08, 70, 'rutschen', wer);
    }
    // v1.1.42 GEMELDET: "Mein Gamepad rumbled dauerhaft beim Gas geben." pacUnter enthaelt auch die
    // Lenkentlastung unter Gas (pacGasFaktor) - ohne jede Kurve stand der Zustand bei Gas auf 'unter'. Gebrummt
    // wird jetzt nur, wenn die Front wirklich ueber der Haftgrenze ist (pacNutzV > 1), eigene Art 'untersteuern'.
    if (!(st.pacNutzV > 1)) return false;
    const k = Math.min(1, (1 - st.pacUnter) * 4);
    // v1.5.150: auch beim Untersteuern die AUSSENSEITE (Rechtskurve -> links) und schwaechere Staerke.
    const dir = Math.sign(st.dampedSteering);
    return padRumbleRichtung(dir, 0.12 + 0.18 * k, 260, 'untersteuern', wer);
  }

  if ($('setting-countersteer')) {
    const gegen = (v) => {
      gegenlenkStaerke = v;
      $('setting-countersteer-val').textContent = Math.round(v * 100) + '%';
    };
    $('setting-countersteer').addEventListener('input', (e) => gegen(parseFloat(e.target.value)));
    gegen(parseFloat($('setting-countersteer').value));
  }

  $('dash-head-toggle').addEventListener('change', (e) => {
    headlightsOn = e.target.checked;
    // Keine Warnung mehr: die Behauptung, ohne Licht werde nicht gelesen, war falsch.
  });

  // Die Gangzahl im Cockpit schaltet denselben Schalter, den die Optionen zeigen. Ueber
  // click() und nicht ueber physEngine.config: so bleibt der Schalter die einzige Wahrheit,
  // und alles, was an seinem change-Ereignis haengt (Speichern, Anzeige, Voreinstellungen),
  // laeuft mit. Zwei Orte fuer denselben Zustand waeren zwei Orte, die auseinanderlaufen.
  if ($('race-gear')) {
    $('race-gear').addEventListener('click', () => {
      const sw = $('setting-autoshift');
      if (!sw) return;
      sw.checked = !sw.checked;
      sw.dispatchEvent(new Event('change', { bubbles: true }));
      showHudToast(sw.checked ? 'AUTOMATIK' : 'MANUELL, I UND K ODER PAD');
    });
  }

  $('setting-autoshift').addEventListener('change', (e) => {
    physEngine.config.autoShift = e.target.checked;
    showHudToast(e.target.checked ? 'Automatikgetriebe' : 'Manuelles Getriebe');
  });

  if ($('setting-brake-reverse')) {
    physEngine.config.autoBrakeReverse = physEngine2.config.autoBrakeReverse = !!$('setting-brake-reverse').checked;
    $('setting-brake-reverse').addEventListener('change', (e) => {
      physEngine.config.autoBrakeReverse = physEngine2.config.autoBrakeReverse = !!e.target.checked;
    });
  }

  // All three feed the launch model, so each one has to re-solve the calibration.
  $('setting-topspeed-kmh').addEventListener('input', (e) => {
    physEngine.config.topSpeedKmh = parseFloat(e.target.value);
    $('setting-topspeed-kmh-val').textContent = physEngine.config.topSpeedKmh.toFixed(1);
    physEngine.calibrateAccel();
    markDrivetrainChartsDirty();
  });

  // Der Regler steht in SEKUNDEN, weil die Physik damit rechnet und der Wert gegen eine
  // gemessene GT3-Reihe gefittet ist. Angezeigt wird trotzdem eine BESCHLEUNIGUNG in
  // Prozent, denn "weniger ist schneller" liest sich bei einem Regler, der neben
  // "Hoechstgeschwindigkeit" steht, unweigerlich als Fehler. Die Sekunden stehen zur
  // Kontrolle daneben - sie sind die Groesse, gegen die kalibriert wurde, und die will man
  // sehen koennen.
  const ACCEL_REF_S = 3.2;   // Bezugswert = 100 %
  function accelLabel(s) {
    return Math.round(ACCEL_REF_S / s * 100) + ' % ('
         + s.toFixed(1).replace('.', ',') + ' s auf 100)';
  }
  $('setting-zero-to-top').addEventListener('input', (e) => {
    physEngine.config.launchAnchorTimeS = parseFloat(e.target.value);
    $('setting-zero-to-top-val').textContent = accelLabel(physEngine.config.launchAnchorTimeS);
    physEngine.calibrateAccel();
    markDrivetrainChartsDirty();
  });
  $('setting-zero-to-top-val').textContent = accelLabel(+$('setting-zero-to-top').value);

  $('setting-coast-drag').addEventListener('input', (e) => {
    physEngine.config.coastDragPerS = parseFloat(e.target.value);
    $('setting-coast-drag-val').textContent = physEngine.config.coastDragPerS.toFixed(2);
    physEngine.calibrateAccel();
    markDrivetrainChartsDirty();
  });

  // AUS DEM MARKUP LESEN, nicht nur auf Aenderungen hoeren. Der Schalter stand auf an und
  // rumbleOn auf false: die Vibration war tot, bis man ihn zweimal umlegte. Gemeldet als
  // "Controller Vibration ist zwar an, aber es geht nicht" - und genau das war es.
  //
  // Dasselbe Muster wie bei setting-offtrack ein paar Zeilen weiter unten, das es schon
  // richtig macht. Ein Selbsttest prueft jetzt alle 19 gespiegelten Kaestchen.
  rumbleOn = $('setting-vibration').checked;
  $('setting-vibration').addEventListener('change', (e) => { rumbleOn = e.target.checked; });

  // DER PRUEFKNOPF. Er ist die Antwort auf "Vibration geht nicht", und er antwortet mit
  // einer Messung statt mit einer Vermutung: er loest einen Stoss aus und schreibt daneben,
  // was dabei vorgefunden wurde.
  //
  // Warum das noetig ist: zwischen "der Nutzer spuert nichts" und "der Code hat nichts
  // getan" liegen vier Moeglichkeiten, und sie sehen von aussen alle gleich aus - kein
  // Controller, ein Controller ohne Ruettler, der falsche von zwei gemeldeten Zwillingen,
  // oder ein abgeschalteter Hauptschalter. Ohne diese Zeile raet man zwischen ihnen.
  if ($('vib-test')) {
    $('vib-test').addEventListener('click', () => {
      const out = $('vib-test-out');
      const lage = vibrationLage();
      // AUSDRUECKLICH AN padRumble VORBEI, mit einer Art, die es nicht gibt: der Test soll
      // den WEG pruefen und nicht die Schalter. Wer den Hauptschalter aus hat, soll das als
      // Satz lesen und nicht als Schweigen.
      // v1.5 GEMELDET: "the rumble does not do anything when I click the test rumble". ruettle() ohne Ziel hiess
      // "undefined = keiner" (zielPads) - der Knopf hat nie etwas gesendet. null = alle Pads, in der App der
      // Android-Vibrator (nativRuettler).
      const nativ = typeof nativRuettler === 'function' && nativRuettler();
      const stoss = rumbleOn ? ruettle({ duration: 260, startDelay: 0,
                                         strongMagnitude: 0.6, weakMagnitude: 0.4 }, null) : 0;
      const teile = [];
      if (!lage.pads.length) {
        teile.push('Kein Controller gemeldet. Eine Taste dr\u00fccken \u2013 der Browser '
                   + 'zeigt einen Controller erst, wenn er einmal benutzt wurde.');
      } else {
        for (const p of lage.pads) {
          teile.push(p.name + ' \u00b7 ' + p.mapping + ' \u00b7 '
                     + (p.ruettler ? 'R\u00fcttler: ' + (p.arten.length ? p.arten.join(', ')
                                                                        : 'ohne Angabe')
                                   : 'kein R\u00fcttler'));
        }
      }
      if (!lage.hauptschalter) teile.push('Hauptschalter steht AUS \u2013 nichts gesendet.');
      else if (nativ && stoss) teile.push('Stoss \u00fcber Android an den Controller gesendet.');
      else teile.push('Stoss an ' + stoss + ' von ' + lage.pads.length + ' gesendet.');
      out.textContent = teile.join(' | ');
      log('R\u00fcttelprobe: ' + teile.join(' | '), 'info');
    });
  }

  // Ein Kaestchen je Ausloeser. Dieselbe Bauform wie oben: AUS DEM MARKUP lesen und danach
  // auf 'change' hoeren - der fehlende Anfangsabgleich hat hier schon einmal einen toten
  // Schalter ergeben, und mit sechs Kaestchen waeren es sechs.
  const VIB_KAESTCHEN = { 'vib-schalt': 'schalt', 'vib-abs': 'abs', 'vib-crash': 'crash',
                          'vib-abseits': 'abseits', 'vib-box': 'box',
                          'vib-meldung': 'meldung', 'vib-rutschen': 'rutschen',
                          'vib-untersteuern': 'untersteuern', 'vib-quietschen': 'quietschen',
                          'vib-kerb': 'kerb' };
  Object.keys(VIB_KAESTCHEN).forEach((id) => {
    const el = $(id);
    if (!el) return;
    const art = VIB_KAESTCHEN[id];
    RUMBLE_ARTEN[art] = el.checked;
    el.addEventListener('change', (e) => { RUMBLE_ARTEN[art] = e.target.checked; });
  });
  // v1.6.5 BESTELLT: "Der Default sollte sein, dass es nicht neben der Strecke vibriert und nicht, wenn der Reifen
  // quietscht." Einmalig umstellen (nach dem Laden der gespeicherten Einstellungen); danach gilt die eigene Wahl.
  setTimeout(() => {
    try {
      if (localStorage.getItem('omegasim-vib-165')) return;
      localStorage.setItem('omegasim-vib-165', '1');
      ['vib-quietschen', 'vib-abseits'].forEach((id) => {
        const el = $(id);
        if (el && el.checked) { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); }
      });
    } catch (e) { /* privat */ }
  }, 2500);

  // Die Trigger-Vibration, dieselbe Bauform: AUS DEM MARKUP lesen, dann auf 'change'.
  if ($('vib-trigger')) {
    triggerRumbleOn = $('vib-trigger').checked;
    $('vib-trigger').addEventListener('change', (e) => { triggerRumbleOn = e.target.checked; });
  }

  // ---- Was kann der angeschlossene Controller wirklich? -------------------------------
  //
  // AUSGELESEN UND NICHT ANGENOMMEN. `vibrationActuator.effects` ist die Liste der
  // Effektarten, die dieser Pad annimmt. Ohne diese Zeile ist "die Trigger tun nichts"
  // nicht von "die Option ist kaputt" zu unterscheiden - und der haeufigste Fall ist, dass
  // der Pad die Art schlicht nicht kennt.
  //
  // Sie zieht bei jedem An- und Abstecken nach, denn vorher gibt es nichts auszulesen: der
  // Browser meldet einen Controller erst, wenn er einmal benutzt wurde.
  function triggerLageZeigen() {
    const el = $('vib-trigger-lage');
    if (!el) return;
    const lage = vibrationLage();
    if (!lage.pads.length) { el.textContent = 'noch kein Controller gemeldet'; return; }
    el.textContent = lage.pads.map((p) => {
      if (!p.ruettler) return p.name + ': kein R\u00fcttler';
      const kann = p.arten.indexOf('trigger-rumble') >= 0;
      return p.name + ': ' + (kann ? 'Trigger m\u00f6glich'
                                   : 'keine Trigger (' + (p.arten.join(', ') || 'ohne Angabe') + ')');
    }).join(' | ');
  }
  triggerLageZeigen();
  window.addEventListener('gamepadconnected', triggerLageZeigen);
  window.addEventListener('gamepaddisconnected', triggerLageZeigen);

  // ---- DIE INPUT/OUTPUT-KURVE, fuer Gas- UND Lenkkennlinie -------------------------
  //
  // BESTELLT: "Bei beiden die input/output uebersetzungskurve anzeigen." Eine Funktion
  // fuer beide Regler statt zwei fast identischer Zeichenroutinen: beide sind dieselbe
  // Kurvenfamilie (x^gamma, mit oder ohne Vorzeichen), nur mit anderem Wertebereich -
  // 0..1 fuers Gas, -1..1 fuer die Lenkung.
  //
  // GESAMPELT UND NICHT ANALYTISCH GEZEICHNET: eine SVG-Kurve durch 24 Stuetzpunkte
  // sieht bei diesen glatten Potenzfunktionen von einer geraden Linie nicht zu
  // unterscheiden aus, und ein Pfad aus Geradenstuecken bleibt bei jedem Exponenten
  // gleich einfach zu bauen - keine Bezier-Naeherung noetig.
  function kennlinienPlotZeichnen(pathId, fn, xMin, xMax) {
    const el = $(pathId);
    if (!el) return;
    const N = 24;
    const spanne = xMax - xMin;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const x = xMin + spanne * i / N;
      const y = fn(x);
      // x waagerecht 0..100, y senkrecht 60..0 (oben = groesster Wert) - derselbe
      // Wertebereich [xMin, xMax] fuer beide Achsen, weil Eingang und Ausgang bei
      // beiden Kennlinien denselben Bereich teilen.
      const px = (x - xMin) / spanne * 100;
      const py = 60 - (y - xMin) / spanne * 60;
      pts.push(px.toFixed(1) + ',' + py.toFixed(1));
    }
    el.setAttribute('d', 'M' + pts.join(' L'));
  }

  // GASKENNLINIE und ANFAHRSCHUB. Beide lesen ihren Anfangswert AUS DEM MARKUP und
  // haengen sich danach an 'input' - dasselbe Muster wie bei setting-vibration, wo der
  // fehlende Anfangsabgleich schon einmal einen toten Schalter ergeben hat.
  function gasKennlinieAnwenden() {
    const el = $('setting-throttle-gamma');
    if (!el) return;
    const g = parseFloat(el.value);
    physEngine.config.throttleGamma = g;
    const nah = Math.abs(g - 1) < 0.001;
    // Ein Beispiel statt einer nackten Zahl: was gibt ein Viertel Gasweg? Das ist die
    // Groesse, um die es beim Halten eines Tempos geht.
    const viertel = Math.round(100 * Math.pow(0.25, g));
    $('setting-throttle-gamma-val').textContent =
      g.toFixed(2) + (nah ? ' linear' : ' \u00b7 \u00bc Weg = ' + viertel + '%');
    kennlinienPlotZeichnen('setting-throttle-gamma-plot', (x) => gasKennlinie(x, g), 0, 1);
  }
  // LENKKENNLINIE, und der Plot zeigt jetzt, was das AUTO bekommt.
  //
  // GEMELDET: "Lenkkennlinie funktioniert, aber der Plot passt nicht zu dem, was passiert.
  // Ich muss es umdrehen, damit es stimmt." Plot und Formel waren richtig - aber hinter der
  // Kurve steht noch eine Verstaerkung: Lenkansprechen (steerResponse) mal Lenkkalibrierung
  // (steerCalib), in der Vorgabe 3,0 x 2,5. Der volle Einschlag lag deshalb schon bei rund
  // einem Sechstel Stick, und die gezeichnete Kurve (die nur die Form zeigte) sah dagegen
  // "falsch herum" aus. Gezeichnet wird jetzt die WIRKSAME Kurve: Stick -> Lenkwinkel, im
  // Stand und im 1. Gang, gedeckelt bei vollem Einschlag. Gestrichelt daneben dieselbe
  // Verstaerkung ohne Kennlinie (linear) - liegt die Kurve darunter, reagiert ein leicht
  // angetippter Stick weniger als linear. Die Physik selbst ist unveraendert.
  // ---- DER SIMULIERTE G-PUNKT QUER: aus der KURVE, nicht aus dem Stick -------------
  //
  // GEMELDET: "gyro: links/rechts wird beim simulierten nicht wie beim echten angezeigt: der
  // simulierte geht kurz zur Seite und dann zurueck. Der echte bleibt an der Seite." st.gLat
  // ist der GRIFFVERBRAUCH aus Lenkbefehl mal Tempo (40-physics.js) - lenkt man mitten in
  // der Kurve zurueck, faellt er auf null, obwohl die Leitplanke das Auto weiter herum fuehrt.
  // Ist die Strecke bekannt und das Auto geortet, kommt die Anzeige deshalb aus der
  // Kruemmung der Kachel: v^2/R, mit der Drehrichtung als Vorzeichen, bezogen auf eine
  // Normalkurve bei halbem Tempo. Ohne Ortung bleibt der bisherige Wert. Nur Anzeige.
  function gLatAnzeige(st) {
    try {
      const g = playerCar && playerCar.ghost;
      const tiles = currentTrackTiles;
      if (g && tiles && tiles.length >= 3 && g.tileIndex !== null && g.tileIndex !== undefined) {
        const typ = tiles[g.tileIndex % tiles.length].type;
        const dreh = tileTurnDeg(typ);
        if (!dreh) return 0;
        const v = Math.abs(st.speedKmh) / (physEngine.config.topSpeedKmh || 1);
        const bezug = TRACK_RADIUS / tileRadius(typ);
        return Math.sign(dreh) * Math.min(1, v * v * bezug * 4);
      }
    } catch (e) { /* ohne Strecke: bisheriger Wert */ }
    return st.gLat;
  }

  function lenkWirksam(x, e) {
    const c = physEngine.config;
    if (c.steerVoll) return lenkVollAnteil(x, c.steerVoll, e, c.steerResponse);
    const k = (c.steerResponse || 1) * (c.steerCalib || 1);
    return Math.max(-1, Math.min(1, lenkKennlinie(x, e) * k));
  }
  function lenkKennlinieAnwenden() {
    const el = $('setting-steer-expo');
    if (!el) return;
    const e = parseFloat(el.value);
    physEngine.config.steerExpo = e;
    const c = physEngine.config;
    const k = (c.steerResponse || 1) * (c.steerCalib || 1);
    // Ab welchem Stickweg der volle Einschlag erreicht ist - die Zahl, die man spuert. Im neuen
    // Weg: "Voller Einschlag bei" mal der Trimmung durch das Lenkansprechen.
    const faktor = (c.steerResponse || STEER_VOLL_BEZUG) / STEER_VOLL_BEZUG;
    const voll = c.steerVoll
      ? Math.min(1, c.steerVoll * Math.pow(1 / Math.max(1, faktor), 1 / e))
      : Math.min(1, Math.pow(1 / Math.max(1, k), 1 / e));
    $('setting-steer-expo-val').textContent = e.toFixed(2)
      + ' \u00b7 ' + t('voll ab') + ' ' + Math.round(voll * 100) + '%';
    kennlinienPlotZeichnen('setting-steer-expo-plot', (x) => lenkWirksam(x, e), -1, 1);
    kennlinienPlotZeichnen('setting-steer-expo-ref', (x) => lenkWirksam(x, 1), -1, 1);
  }
  // BREMSKENNLINIE, dieselbe Formel und dieselbe Darstellung wie die Gaskennlinie.
  function bremsKennlinieAnwenden() {
    const el = $('setting-brake-gamma');
    if (!el) return;
    const g = parseFloat(el.value);
    physEngine.config.brakeGamma = g;
    if (typeof physEngine2 !== 'undefined' && physEngine2) physEngine2.config.brakeGamma = g;
    const nah = Math.abs(g - 1) < 0.001;
    const viertel = Math.round(100 * Math.pow(0.25, g));
    $('setting-brake-gamma-val').textContent =
      g.toFixed(2) + (nah ? ' linear' : ' \u00b7 \u00bc Weg = ' + viertel + '%');
    kennlinienPlotZeichnen('setting-brake-gamma-plot', (x) => gasKennlinie(x, g), 0, 1);
  }

  // ---- DER LIVE-PUNKT AUF DEN DREI KENNLINIEN --------------------------------------
  //
  // BESTELLT: "wenn ich dann den Stick oder die Trigger druecke, mir angezeigt wird, wie
  // viel Input ich gebe und als was es dann interpretiert wird." steerX/throttleY sind die
  // gemeinsamen Eingaenge aller Quellen (Pad, Tastatur, Touch); die Bremse ist dort der
  // negative Teil von throttleY. Getaktet und nur bei offenem Optionen-Tab: der Punkt ist
  // eine Anzeige, und eine Anzeige, die niemand sieht, braucht keinen Takt.
  function kennlinienPunkt(dotId, liveId, x, y, xMin, xMax) {
    const dot = $(dotId), live = $(liveId);
    if (!dot || !live) return;
    const spanne = xMax - xMin;
    dot.setAttribute('cx', ((x - xMin) / spanne * 100).toFixed(1));
    dot.setAttribute('cy', (60 - (y - xMin) / spanne * 60).toFixed(1));
    live.textContent = t('Eingang') + ' ' + Math.round(x * 100) + '% \u2192 '
      + Math.round(y * 100) + '%';
  }
  setInterval(() => {
    const tab = document.querySelector('.tabpage.active');
    if (!tab || tab.id !== 'tab-options') return;
    const sx = typeof steerX === 'number' ? steerX : 0;
    const ty = typeof throttleY === 'number' ? throttleY : 0;
    const c = physEngine.config;
    kennlinienPunkt('setting-steer-expo-dot', 'setting-steer-expo-live',
                    sx, lenkWirksam(sx, c.steerExpo), -1, 1);
    const gas = Math.max(0, ty), br = Math.max(0, -ty);
    kennlinienPunkt('setting-throttle-gamma-dot', 'setting-throttle-gamma-live',
                    gas, gasKennlinie(gas, c.throttleGamma), 0, 1);
    kennlinienPunkt('setting-brake-gamma-dot', 'setting-brake-gamma-live',
                    br, gasKennlinie(br, c.brakeGamma), 0, 1);
  }, 66);
  function anfahrschubAnwenden() {
    const el = $('setting-minmove');
    if (!el) return;
    const v = parseFloat(el.value);
    physEngine.config.minMoveThrottle = v;
    // Im Massstab, nicht als Anteil: 0,16 sagt niemandem etwas, 47 km/h schon.
    const kmh = Math.round(v * physEngine.config.topSpeedKmh * TACHO_SCALE);
    $('setting-minmove-val').textContent = Math.round(v * 100) + '% \u00b7 ' + kmh + ' km/h';
  }
  if ($('setting-throttle-gamma')) {
    gasKennlinieAnwenden();
    $('setting-throttle-gamma').addEventListener('input', gasKennlinieAnwenden);
  }
  // VOLLER EINSCHLAG BEI (v0.8.40): setzt den neuen Lenkweg fuer beide Autos.
  function lenkVollAnwenden() {
    const el = $('setting-steer-voll');
    if (!el) return;
    const v = parseFloat(el.value);
    physEngine.config.steerVoll = v;
    if (typeof physEngine2 !== 'undefined' && physEngine2) physEngine2.config.steerVoll = v;
    $('setting-steer-voll-val').textContent = Math.round(v * 100) + '%';
    lenkKennlinieAnwenden();
  }
  if ($('setting-steer-voll')) {
    lenkVollAnwenden();
    $('setting-steer-voll').addEventListener('input', lenkVollAnwenden);
  }
  if ($('setting-steer-expo')) {
    lenkKennlinieAnwenden();
    $('setting-steer-expo').addEventListener('input', lenkKennlinieAnwenden);
    // Die wirksame Kurve haengt auch an Lenkansprechen und Kalibrierung.
    ['phys-steerresp', 'setting-steer-calib'].forEach((id) => {
      if ($(id)) $(id).addEventListener('input', () => setTimeout(lenkKennlinieAnwenden, 0));
    });
  }
  if ($('setting-brake-gamma')) {
    bremsKennlinieAnwenden();
    $('setting-brake-gamma').addEventListener('input', bremsKennlinieAnwenden);
  }
  if ($('setting-minmove')) {
    anfahrschubAnwenden();
    $('setting-minmove').addEventListener('input', anfahrschubAnwenden);
  }

  // ---- Die Reifenfarbe: blau kalt, gruen im Fenster, rot zu heiss --------------------
  //
  // EINE FUNKTION FUER ZWEI ANZEIGEN. Sie stand bis v0.5.18 als lokaler Ausdruck in
  // updateRaceScreen(); seit der Boxenschirm dieselben vier Reifen ein zweites Mal zeichnet,
  // waere das eine Kopie - und eine Farbskala, die an zwei Orten steht, laeuft beim naechsten
  // Feinschliff auseinander.
  //
  // Als function-DEKLARATION und nicht als const: 70-race.js ist eine spaetere Datei im
  // zusammengefuegten Modul, und nur Deklarationen werden ueber Dateigrenzen hochgezogen.
  function reifenFarbe(T) {
    const cfgT = physEngine.config;
    if (cfgT.tyreEffect === 0) return '#4a5568';
    const warm = Math.max(0, Math.min(1, (T - cfgT.tyreAmbientC)
                                         / (cfgT.tyreOptimalC - cfgT.tyreAmbientC)));
    if (T > cfgT.tyreOptimalC) {
      const over = Math.min(1, (T - cfgT.tyreOptimalC)
                               / (cfgT.tyreOverheatC - cfgT.tyreOptimalC));
      return 'rgb(' + Math.round(70 + 185 * over) + ', ' + Math.round(209 - 130 * over)
           + ', ' + Math.round(127 - 100 * over) + ')';
    }
    return 'rgb(' + Math.round(60 + 10 * warm) + ', ' + Math.round(140 + 69 * warm)
         + ', ' + Math.round(230 - 103 * warm) + ')';
  }

  // ---- Die Cockpit-Schirme -----------------------------------------------------------
  //
  // Drei Schirme, geblaettert mit dem Steuerkreuz links/rechts. Die WAHRHEIT ist die
  // Variable; das Attribut auf #race-dash gibt es nur, damit CSS auswaehlen kann - dieselbe
  // Bauform wie pitState und updatePitTiles().
  //
  // Ein vierter Schirm ist ein Eintrag in dieser Liste, eine CSS-Regel und ein Block im
  // Markup. Sonst nichts, und genau dafuer ist es eine Liste und keine Kette von if.
  //
  // Die Handlungen stehen als Pfeilfunktionen und nicht als blosse Verweise: die Ziele
  // liegen in 70-race.js, also einer SPAETEREN Datei. Bei function-Deklarationen greift die
  // Hochziehung zwar ohnehin, aber ein Verweis im Array wuerde beim Aufbau ausgewertet, und
  // diese Datei hat schon fuenf Ladeabbrueche an genau dieser Falle gekostet.
  // v1.9.5 BESTELLT: "Den 2. Screen des echten Cockpits (Pit-Planung) bitte ausblenden und in erweiterten Optionen die
  // Moeglichkeit zum Einblenden geben." Der Boxenschirm (id 'pit') ist ab jetzt fuer ALLE ausgeblendet, auch fuer
  // bestehende Nutzer: ein neuer Schluessel ohne Altwert, Vorgabe aus. Ausgeblendet heisst wie beim Onboard-Schirm ohne
  // Kamera: beim Blaettern (Pfeil, Wischen, Steuerkreuz) uebersprungen, kein Punkt, und automatische Spruenge
  // (cockpitScreenZu, Wiederherstellen nach dem Vollbild) landen nie auf ihm. Die Boxenstopps selbst haengen nicht am
  // Schirm (Boxengasse, pitPlan, pitToggle, Box-Menue) und laufen unveraendert. Schalter: Optionen > Allgemein,
  // #setting-cockpit-boxschirm (nicht in OPT_WICHTIG, also nur in der erweiterten Ansicht).
  const COCKPIT_BOXSCHIRM_STORE = 'omegasim-cockpit-boxschirm';
  function cockpitBoxSchirmAn() {
    const el = $('setting-cockpit-boxschirm');
    if (el) return !!el.checked;
    try { return localStorage.getItem(COCKPIT_BOXSCHIRM_STORE) === '1'; } catch (e) { return false; }
  }

  // ---- Gemeinsamer Multi-Touch-Tastenbinder (v2.1.44, virtuell & Spieler-1-Cockpit) ----
  // Bindet ein Tastenpaar (Links/Rechts oder Bremse/Gas) mit sauberem Multi-Touch,
  // nahtlosem Daumen-Gleiten zwischen Nachbartasten und Schutz gegen Textmarkierung.
  function touchTastenPaarBinden(host, attr, keyA, keyB, onChange) {
    if (!host) return () => {};
    const btnA = host.querySelector('[' + attr + '="' + keyA + '"]');
    const btnB = host.querySelector('[' + attr + '="' + keyB + '"]');
    const aktive = new Map();   // pointerId -> keyA | keyB
    const anwenden = () => {
      let a = false, b = false;
      for (const v of aktive.values()) {
        if (v === keyA) a = true;
        else if (v === keyB) b = true;
      }
      if (btnA) btnA.classList.toggle('vf-an', a);
      if (btnB) btnB.classList.toggle('vf-an', b);
      onChange(a, b);
    };
    const trefferAusPunkt = (x, y) => {
      if (!(x || y)) return null;
      const el = document.elementFromPoint(x, y);
      const tEl = el && el.closest ? el.closest('[' + attr + ']') : null;
      if (!tEl || !host.contains(tEl)) return null;
      const k = tEl.getAttribute(attr);
      return (k === keyA || k === keyB) ? k : null;
    };
    const aufDown = (e) => {
      const tEl = e.target && e.target.closest ? e.target.closest('[' + attr + ']') : null;
      if (!tEl || !host.contains(tEl)) return;
      const k = tEl.getAttribute(attr);
      if (k !== keyA && k !== keyB) return;
      const pid = e.pointerId !== undefined ? e.pointerId : 0;
      aktive.set(pid, k);
      try { tEl.setPointerCapture(pid); } catch (err) { /* synthetisch */ }
      anwenden();
      if (e.cancelable) e.preventDefault();
    };
    const aufMove = (e) => {
      const pid = e.pointerId !== undefined ? e.pointerId : 0;
      if (!aktive.has(pid)) return;
      if (!(e.clientX || e.clientY)) return;
      const k = trefferAusPunkt(e.clientX, e.clientY);
      if (k && aktive.get(pid) !== k) {
        aktive.set(pid, k);
        anwenden();
      }
    };
    const aufUp = (e) => {
      const pid = e.pointerId !== undefined ? e.pointerId : 0;
      if (!aktive.has(pid)) return;
      aktive.delete(pid);
      anwenden();
    };
    host.addEventListener('pointerdown', aufDown);
    host.addEventListener('pointermove', aufMove);
    host.addEventListener('pointerup', aufUp);
    host.addEventListener('pointercancel', aufUp);
    host.addEventListener('lostpointercapture', aufUp);
    host.addEventListener('contextmenu', (e) => e.preventDefault());
    return () => {
      if (!aktive.size) return;
      aktive.clear();
      anwenden();
    };
  }

  // ---- Spieler-1-Touch-Cockpitschirm (v2.1.44) ----
  // Nur sichtbar, wenn genau 1 zu steuerndes echtes Auto (Spieler 1) verbunden ist
  // und 0 Gamepads angeschlossen sind. Bietet Tasten- und Regler-Modus direkt um das
  // mittige HUD herum.
  const COCKPIT_TOUCH_MODUS_STORE = 'omegasim-rt-touch';   // 'tasten' | 'touch'
  function cockpitGarageListe() {
    try { return Array.isArray(garage) ? garage : []; } catch (e) { return []; }
  }
  function cockpitGesteuerteAutosZahl() {
    return cockpitGarageListe().filter((c) => c && !c.sim && (c.role === 'player' || /^player[2-9]$/.test(c.role))).length;
  }
  // v2.1.55 / v2.1.60: Phantom-HID-Geraete unter Android/Windows (gpio-keys, Fingerabdruck, Headset,
  // Eingabegeraete ohne echte Gamepad-Achsen/-Tasten) ausfiltern, dabei aber ALLE echten USB- und
  // Bluetooth-Gamepads (inkl. DirectInput-USB-Pads, Lenkraedern & RC-USB-Adaptern) zuverlaessig erkennen.
  const KEIN_GAMEPAD_ID_RE = /gpio|fingerprint|\bfpc\d*|uinput-fpc|touchscreen|\btouchpad\b|stylus|\bs-?pen\b|headset|earphone|avrcp|volume|power\s*key|motion\s*sensor|sensor|accel|gyro|keyboard|mouse|trackpad/i;
  function istEchtesGamepad(p) {
    if (!p || p.connected === false) return false;
    const ax = p.axes ? p.axes.length : 0;
    const bt = p.buttons ? p.buttons.length : 0;
    // v2.1.69: Standard-gemappte Gamepads (z.B. DualSense/Switch mit "Motion"/"Touchpad" im Namen)
    // nie durch den Phantom-HID-Namensfilter blockieren.
    if (p.mapping === 'standard') return ax >= 2 || bt >= 4;
    const id = String(p.id || '');
    if (id && KEIN_GAMEPAD_ID_RE.test(id)) return false;
    return (ax >= 2 && bt >= 2) || ax >= 3 || bt >= 6;
  }
  window.istEchtesGamepad = istEchtesGamepad;
  function cockpitGamepadVerbunden() {
    try {
      if (!navigator.getGamepads) return false;
      const pads = navigator.getGamepads();
      if (!pads) return false;
      for (let i = 0; i < pads.length; i++) {
        if (istEchtesGamepad(pads[i])) return true;
      }
    } catch (e) { /* egal */ }
    return false;
  }
  function cockpitTouchSchirmGilt() {
    const g = cockpitGarageListe();
    const gesteuert = g.filter((c) => c && !c.sim && (c.role === 'player' || /^player[2-9]$/.test(c.role)));
    if (gesteuert.length !== 1) return false;
    if (gesteuert[0].role !== 'player') return false;
    if (cockpitGamepadVerbunden()) return false;
    return true;
  }
  function cockpitTouchModus() {
    try { return localStorage.getItem(COCKPIT_TOUCH_MODUS_STORE) === 'touch' ? 'touch' : 'tasten'; }
    catch (e) { return 'tasten'; }
  }
  let cockpitTouchResetFn = () => {};
  function cockpitTouchModusSetzen(m, mitToast) {
    const neu = m === 'touch' ? 'touch' : 'tasten';
    try { localStorage.setItem(COCKPIT_TOUCH_MODUS_STORE, neu); } catch (e) { /* privat */ }
    cockpitTouchResetFn();
    if (typeof releaseInput === 'function') releaseInput(SRC.TOUCH);
    const sc = $('race-touchscreen');
    if (sc) sc.dataset.rtModus = neu;
    const btn = $('rt-modus-btn');
    const txt = $('rt-modus-txt');
    if (txt) txt.textContent = neu === 'touch' ? t('Regler') : t('Tasten');
    if (btn) {
      const svg = btn.querySelector('svg');
      if (svg) {
        svg.innerHTML = neu === 'touch'
          ? '<path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.5" fill="currentColor"/><circle cx="15" cy="16" r="2.5" fill="currentColor"/>'
          : '<rect x="3" y="6" width="7" height="12" rx="2"/><rect x="14" y="6" width="7" height="12" rx="2"/>';
      }
    }
    if (mitToast && typeof showHudToast === 'function') {
      showHudToast(t('Touch-Steuerung') + ': ' + (neu === 'touch' ? t('Regler') : t('Tasten')));
    }
  }
  function cockpitTouchHudMalen(st) {
    if (!cockpitScreenIst() || cockpitScreenIst().id !== 'touch') return;
    const gN = $('rt-gear-n');
    if (gN) gN.textContent = st ? gearLabel(st) : (($('race-gear-n') && $('race-gear-n').textContent) || 'N');
    const gM = $('rt-gear-m');
    if (gM) gM.textContent = physEngine.config.autoShift ? '' : 'M';
    const spd = $('rt-speed');
    if (spd) spd.textContent = st ? String(Math.round(Math.abs(st.speedKmh) * TACHO_SCALE)) : (($('race-speed') && $('race-speed').textContent) || '0');
    const rpm = $('rt-rpm');
    if (rpm) rpm.textContent = st ? String(Math.round(motorDrehzahl(st))) : (($('race-rpm') && $('race-rpm').textContent) || '1500');
    const absEl = $('rt-abs');
    if (absEl) absEl.classList.toggle('active', !!(st ? st.absActive : ($('race-abs') && $('race-abs').classList.contains('active'))));
    const liEl = $('rt-light');
    if (liEl) liEl.classList.toggle('on', !!raceLampHead);
    const lapEl = $('rt-lap');
    if (lapEl && $('race-lap-count')) lapEl.textContent = $('race-lap-count').textContent;
    const nowEl = $('rt-lap-now');
    if (nowEl && $('race-lap-now')) nowEl.textContent = $('race-lap-now').textContent;
    const bestEl = $('rt-lap-best');
    if (bestEl && $('race-lap-best')) bestEl.textContent = $('race-lap-best').textContent;
    const fuelEl = $('rt-fuel'), fuelBar = $('rt-fuel-bar');
    if (fuelEl) fuelEl.textContent = fuelLiters(fuel) + ' l';
    if (fuelBar) {
      fuelBar.style.width = Math.max(0, Math.min(100, fuel)) + '%';
      fuelBar.style.background = fuel < 20 ? '#ffb02e' : '#2ee06a';
    }
    const health = Math.max(0, Math.min(100, 100 - damage));
    const dmgEl = $('rt-dmg'), dmgBar = $('rt-dmg-bar');
    if (dmgEl) dmgEl.textContent = Math.round(health) + '%';
    if (dmgBar) {
      dmgBar.style.width = health + '%';
      dmgBar.style.background = health <= 20 ? '#ff5252' : (health <= 55 ? '#ffb02e' : '#2ee06a');
    }
    const battPct = dashBattery === null ? null : batteryPercent(dashBattery);
    const battEl = $('rt-batt'), battBar = $('rt-batt-bar');
    if (battEl) battEl.textContent = akkuAnzeige(dashBattery, false);
    if (battBar) {
      battBar.style.width = (battPct === null ? 0 : battPct) + '%';
      battBar.style.background = battPct !== null && battPct < 20 ? '#ffb02e' : '#2ee06a';
    }
    const pitBtn = $('rt-act-pit'), origPit = $('race-act-pit');
    if (pitBtn && origPit) pitBtn.classList.toggle('active', origPit.classList.contains('active'));
    const flagBtn = $('rt-act-flag'), origFlag = $('race-act-flag');
    if (flagBtn && origFlag) flagBtn.classList.toggle('active', origFlag.classList.contains('active'));
  }
  function cockpitTouchSchirmMalen() {
    // v2.1.55: s.malen() laeuft auch im 120-ms-Cockpit-Takt (70-race.js). Darf gehaltene
    // Touch-Eingaben (Gas/Lenken) NICHT zuruecksetzen - Modus nur angleichen, wenn abweichend.
    const sc = $('race-touchscreen');
    const modus = cockpitTouchModus();
    if (!sc || sc.dataset.rtModus !== modus) cockpitTouchModusSetzen(modus, false);
    cockpitTouchHudMalen(typeof physEngine !== 'undefined' ? physEngine.state : null);
  }
  let cockpitTouchGiltMerk = null;
  function cockpitTouchSchirmAktualisieren() {
    const gilt = cockpitTouchSchirmGilt();
    cockpitTouchGiltMerk = gilt;
    if (!gilt && cockpitScreenIst() && cockpitScreenIst().id === 'touch') {
      cockpitTouchResetFn();
      if (typeof releaseInput === 'function') releaseInput(SRC.TOUCH);
      cockpitScreenZu('main', true);
    }
    cockpitPunkteMalen();
  }
  function cockpitTouchSchirmSync() {
    const gilt = cockpitTouchSchirmGilt();
    if (gilt !== cockpitTouchGiltMerk) cockpitTouchSchirmAktualisieren();
  }

  const COCKPIT_SCREENS = [
    // BESTELLT: "statt einem extra cockpit screen für 2 spieler, mach es so dass der
    // standard cockpit screen sich zum 2-spieler screen ändert, wenn in der garage zwei
    // autos als gesteuert angemeldet sind." Der Standardschirm (main) zeigt bei aktivem
    // Zwei-Spieler-Modus den Beide-Schirm (auto2), statt dass man extra dorthin blaettert.
    { id: 'main', name: 'Cockpit', malen: () => cockpitMainMalen() },
    { id: 'pit', name: 'Box',
      pad: (d) => pitScreenPad(d),
      waehlen: () => pitScreenSelect(),
      malen: () => pitScreenRender() },
    { id: 'uebersicht', name: 'Rennen',
      waehlen: () => ovNochmal(),
      malen: () => ovScreenRender() },
    // Onboard-Kamera (75-onboard.js): Livebild aus dem Auto. Blaetterbar nur, solange die
    // Kamera an ist (cockpitScreenGilt); die Waehltaste startet und stoppt die Aufnahme.
    { id: 'onboard', name: 'Onboard',
      waehlen: () => onboardWaehlen(),
      malen: () => onboardMalen() },
    // v2.1.44: Touch-Steuerung fuer Spieler 1 (echtes Auto), nur bei genau 1 gesteuertem
    // echtem Auto und 0 Gamepads blaetterbar.
    { id: 'touch', name: 'Touch-Steuerung',
      malen: () => cockpitTouchSchirmMalen() },
  ];
  let cockpitScreen = 0;

  function cockpitScreenIst() { return COCKPIT_SCREENS[cockpitScreen]; }

  // Der Standardschirm: im Zwei-Spieler-Modus zeigt er die Beide-Ansicht, sonst das normale
  // Cockpit (das ist per CSS an data-screen="main" gebunden und braucht kein malen).
  function cockpitMainMalen() {
    cockpitTouchSchirmSync();
    const el = $('race-dash');
    if (!el) return;
    if (zweiSpielerAktiv()) {
      el.dataset.screen = 'auto2';
      if (typeof p2ScreenRender === 'function') p2ScreenRender();
    } else {
      el.dataset.screen = 'main';
    }
  }

  // NUR DANN ZWEI SPIELER, WENN BEIDE AUTOS WIRKLICH DA SIND. Der Schalter
  // (zweiSpieler) kann anstehen, ohne dass ein zweites Auto verbunden ist - etwa nach
  // dem Trennen oder wenn eine Rolle in der gespeicherten Garage stehen blieb. Das
  // Cockpit soll dann nicht zwei Spieler zeigen, die es nicht gibt. Die Garage haelt
  // nur verbundene Autos, also ist `garage.indexOf(...)` die Verbindungsprobe.
  function zweiSpielerAktiv() {
    if (typeof zweiSpieler === 'undefined' || !zweiSpieler) return false;
    if (typeof garage === 'undefined') return false;
    const p1Da = typeof playerCar !== 'undefined' && !!playerCar && garage.indexOf(playerCar) >= 0;
    const zusN = typeof zusatzAktiv === 'function'
      ? zusatzAktiv().filter((z) => z && z.car && garage.indexOf(z.car) >= 0).length
      : ((typeof playerCar2 !== 'undefined' && !!playerCar2 && garage.indexOf(playerCar2) >= 0) ? 1 : 0);
    return (p1Da && zusN > 0) || zusN >= 2;
  }

  function cockpitScreenSet(i) {
    const n = COCKPIT_SCREENS.length;
    const next = ((i % n) + n) % n;
    if (next === cockpitScreen) return;
    const vorher = COCKPIT_SCREENS[cockpitScreen];
    cockpitScreen = next;
    const s = COCKPIT_SCREENS[next];
    if (vorher && vorher.id === 'touch') {
      cockpitTouchResetFn();
      if (typeof releaseInput === 'function') releaseInput(SRC.TOUCH);
    }
    const el = $('race-dash');
    if (el) el.dataset.screen = s.id;

    // EINEN LAUFENDEN FLAGGEN-LADEBALKEN ABBRECHEN, und das ist kein Feinschliff.
    // flagHoldPaint() laeuft an SEINER EIGENEN Uhr und loest bei voller Ladung aus,
    // unabhaengig davon, was pollGamepad gerade sieht. Wer X haelt und dabei blaettert,
    // bekaeme sonst eine Sekunde spaeter eine gelbe Flagge, waehrend er in ein Menue sieht.
    // Diese Stelle ist die einzige, die beide Richtungen abfaengt.
    if (typeof flagHoldRelease === 'function') flagHoldRelease(false);

    cockpitPunkteMalen();
    if (s.malen) s.malen();
    if (typeof showHudToast === 'function') showHudToast(t(s.name));

    // AUSDRUECKLICH KEIN cockpitPassung(): die Schirme sind Ueberlagerungen und aendern
    // grid-template-rows nicht. Ein Nachmessen waere Arbeit ohne Wirkung - und im Vollbild
    // sechs Layoutlaeufe auf einen Tastendruck waehrend der Fahrt.
  }

  // Ist dieser Schirm gerade blaetterbar? Nur der Schirm von Auto 2 kennt eine Sperre,
  // und ohne sie waere im Einzelspiel ein vierter Schirm zu durchblaettern, auf dem alle
  // Zahlen stehen bleiben - schlimmer als ein Schirm, den es nicht gibt.
  function cockpitScreenGilt(s) {
    if (!s) return false;
    // Den Onboard-Schirm gibt es nur mit Kamera. typeof, weil 75-onboard.js spaeter steht.
    if (s.id === 'onboard') return typeof onboardAktiv === 'function' && onboardAktiv();
    // v1.9.5: der Boxenschirm nur, wenn er in den erweiterten Optionen eingeblendet ist.
    if (s.id === 'pit') return cockpitBoxSchirmAn();
    // v2.1.44: Touch-Steuerung nur bei genau 1 gesteuertem echtem Auto (Spieler 1) und 0 Gamepads.
    if (s.id === 'touch') return cockpitTouchSchirmGilt();
    // Seit dem Cockpit-Umbau ist die Beide-Ansicht der morph(t)e Standardschirm (main)
    // selbst und kein eigener Schirm mehr - es gibt keinen Schirm mehr mit einer Sperre.
    return true;
  }

  // SCHRITTWEISE UND MIT ABBRUCH. Die Schleife laeuft hoechstens so oft, wie es Schirme
  // gibt: sonst dreht sie sich ewig, wenn einmal jeder Schirm gesperrt waere.
  function cockpitScreenStep(d) {
    const n = COCKPIT_SCREENS.length;
    const richtung = d >= 0 ? 1 : -1;
    let i = cockpitScreen;
    for (let k = 0; k < n; k++) {
      i = ((i + richtung) % n + n) % n;
      if (cockpitScreenGilt(COCKPIT_SCREENS[i])) { cockpitScreenSet(i); return; }
    }
  }

  // Was die Waehltaste auf DIESEM Schirm tut. Rueckgabe true heisst "verbraucht".
  //
  // DER SCHIRM ENTSCHEIDET, und zwar hier und an einer Stelle. Bis v0.5.28 stand die
  // Entscheidung im Gamepad-Zweig und hing an einem Merker, der nur auf der naechsten
  // steigenden Flanke fiel - die der Boxenschirm aber selbst verbraucht. Ein Schirm ohne
  // waehlen-Eintrag verbraucht die Taste nicht: auf der Rennuebersicht gibt es nichts zu
  // waehlen, und dort etwas zu erfinden waere schlimmer als nichts zu tun.
  function cockpitScreenWaehlen() {
    const s = cockpitScreenIst();
    return !!(s && s.waehlen && s.waehlen());
  }

  // Die Punkte AUS DER LISTE erzeugen, nicht aus dem Markup: ein vierter Schirm soll an
  // genau einer Stelle nachgetragen werden.
  function cockpitPunkteMalen() {
    const host = $('race-screen-dots');
    if (!host) return;
    // Nur die BLAETTERBAREN Schirme bekommen einen Punkt: der Onboard-Schirm ohne Kamera
    // waere sonst ein Punkt, den man nie erreicht.
    const sichtbar = [];
    COCKPIT_SCREENS.forEach((s, i) => { if (cockpitScreenGilt(s) || i === cockpitScreen) sichtbar.push(i); });
    if (host.children.length !== sichtbar.length) {
      host.innerHTML = sichtbar.map(() => '<i></i>').join('');
    }
    for (let k = 0; k < host.children.length; k++) {
      const idx = sichtbar[k];
      const dot = host.children[k];
      dot.classList.toggle('an', idx === cockpitScreen);
      if (COCKPIT_SCREENS[idx]) {
        dot.dataset.screenId = COCKPIT_SCREENS[idx].id;
        dot.title = t(COCKPIT_SCREENS[idx].name);
      }
    }
  }

  // NUR VORWAERTS mit dem Finger. cockpitScreenStep() rechnet modulo, der letzte Schirm
  // fuehrt also zum ersten zurueck - eine zweite Richtung waere ein zweiter Knopf fuer eine
  // Bewegung, die man mit zwei Tipps ohnehin hat. Auf dem Steuerkreuz bleiben beide.
  //
  // ---- ENTPRELLT, seit v0.6.58 ------------------------------------------------------
  //
  // GEMELDET: "der vierte Screen ist manchmal nicht ansteuerbar" - und nachgestellt:
  // zwei schnelle Klicks auf DIESEN Knopf, von "Rennen" aus, ueberspringen "Beide" und
  // landen auf "Cockpit". cockpitScreenStep() selbst ist zustandslos richtig (jeder
  // einzelne Schritt geht genau einen Schirm weiter) - das Problem ist die FOLGE zweier
  // Schritte in kurzer Zeit, sei es durch einen ungeduldigen Doppel-Tipp (das Umschalten
  // gibt sofort ein Toast und einen neuen Punkt, aber auf einem ausgelasteten Bild kann
  // das einen Wimpernschlag brauchen) oder durch eine doppelt ausgeloeste Click-Meldung
  // des Browsers auf Touch-Geraeten.
  //
  // Eine Sperre von 220 ms nach jedem ERFOLGREICHEN Schritt filtert beides, ohne
  // absichtliches schnelles Weiterblaettern spuerbar zu bremsen - vier Schirme in einer
  // Sekunde bleiben moeglich. Das Steuerkreuz braucht das nicht: es hat seine eigene
  // Flankenerkennung (prevDpad), die pro Poll-Takt (45 ms) hoechstens einmal ausloest.
  let schirmKlickSperreBis = 0;
  if ($('race-screen-next')) {
    $('race-screen-next').addEventListener('click', () => {
      const jetzt = rennZeitJetzt();
      if (jetzt < schirmKlickSperreBis) return;
      schirmKlickSperreBis = jetzt + 220;
      cockpitScreenStep(+1);
    });
  }
  // v2.1.55: Direktes Antippen eines Punkts springt auf diesen Cockpit-Schirm.
  if ($('race-screen-dots')) {
    $('race-screen-dots').addEventListener('click', (e) => {
      const jetzt = rennZeitJetzt();
      if (jetzt < schirmKlickSperreBis) return;
      schirmKlickSperreBis = jetzt + 220;
      const dot = e.target && e.target.closest ? e.target.closest('i[data-screen-id]') : null;
      if (dot && dot.dataset.screenId) cockpitScreenZu(dot.dataset.screenId);
      else cockpitScreenStep(+1);
    });
  }
  cockpitPunkteMalen();

  // Zu einem bestimmten Schirm springen, wenn er existiert. Gerufen beim Rennstart.
  // v1.9.5: nur auf einen blaetterbaren Schirm (cockpitScreenGilt), sonst bleibt der jetzige. erzwingen nur fuer den
  // Prueftisch (OMEGA_TEST), der jeden Schirm messen muss.
  function cockpitScreenZu(id, erzwingen) {
    const i = COCKPIT_SCREENS.findIndex((s) => s.id === id);
    if (i >= 0 && (erzwingen || cockpitScreenGilt(COCKPIT_SCREENS[i]))) cockpitScreenSet(i);
  }
  function cockpitBoxSchirmSetzen(an) {
    const v = !!an;
    try { localStorage.setItem(COCKPIT_BOXSCHIRM_STORE, v ? '1' : '0'); } catch (e) { /* privat */ }
    const el = $('setting-cockpit-boxschirm');
    if (el && el.checked !== v) el.checked = v;
    // Steht man gerade auf dem Boxenschirm und blendet ihn aus: zurueck zum Cockpit, nie auf einem verborgenen Schirm bleiben.
    if (!v && cockpitScreenIst() && cockpitScreenIst().id === 'pit') cockpitScreenZu('main');
    cockpitPunkteMalen();
  }
  // Beim Laden: nur ein ausdruecklich gespeichertes '1' blendet ein (kein Altwert = aus).
  function cockpitBoxSchirmLaden() {
    const el = $('setting-cockpit-boxschirm');
    if (!el) return;
    try { el.checked = localStorage.getItem(COCKPIT_BOXSCHIRM_STORE) === '1'; } catch (e) { el.checked = false; }
    if (!el.checked && cockpitScreenIst() && cockpitScreenIst().id === 'pit') cockpitScreenZu('main');
    cockpitPunkteMalen();
  }
  (function cockpitBoxSchirmInit() {
    const el = $('setting-cockpit-boxschirm');
    if (!el) return;
    cockpitBoxSchirmLaden();
    el.addEventListener('change', () => cockpitBoxSchirmSetzen(!!el.checked));
  })();
  (function cockpitTouchBauen() {
    const sc = $('race-touchscreen');
    if (!sc) return;
    const resetL = touchTastenPaarBinden($('rt-tasten-l'), 'data-rt-taste', 'links', 'rechts', (a, b) => {
      const v = (b ? 1 : 0) - (a ? 1 : 0);
      if (v !== 0) applySteerInput(SRC.TOUCH, v);
      else releaseSteerInput(SRC.TOUCH);
    });
    const resetR = touchTastenPaarBinden($('rt-tasten-r'), 'data-rt-taste', 'bremse', 'gas', (a, b) => {
      const br = a ? 1 : 0, ga = b ? 1 : 0;
      if (ga || br) applyThrottleInput(SRC.TOUCH, ga - br, ga, br);
      else releaseThrottleInput(SRC.TOUCH);
    });
    const lenk = $('rt-lenk');
    let lenkPid = null;
    const lenkReset = () => {
      lenkPid = null;
      const kn = lenk ? lenk.querySelector('.rt-knauf') : null;
      if (kn) kn.style.transform = '';
      releaseSteerInput(SRC.TOUCH);
    };
    if (lenk) {
      const bewegen = (e) => {
        const rect = lenk.getBoundingClientRect(), r = rect.width / 2;
        if (!(r > 0)) return;
        const dx = Math.max(-1, Math.min(1, (e.clientX - (rect.left + r)) / r));
        const a = Math.abs(dx);
        const val = a < 0.02 ? 0 : Math.sign(dx) * Math.min(1, (a - 0.02) / 0.98);
        applySteerInput(SRC.TOUCH, val);
        const kn = lenk.querySelector('.rt-knauf');
        if (kn) kn.style.transform = 'translateX(' + (dx * 95) + '%)';
      };
      const los = (e) => { if (lenkPid === null || (e.pointerId !== undefined && e.pointerId !== lenkPid)) return; lenkReset(); };
      lenk.addEventListener('pointerdown', (e) => { lenkPid = e.pointerId !== undefined ? e.pointerId : 0; try { lenk.setPointerCapture(lenkPid); } catch (err) { /* egal */ } bewegen(e); if (e.cancelable) e.preventDefault(); });
      lenk.addEventListener('pointermove', (e) => { if (lenkPid !== null && (e.pointerId === undefined || e.pointerId === lenkPid)) bewegen(e); });
      lenk.addEventListener('pointerup', los);
      lenk.addEventListener('pointercancel', los);
      lenk.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const gas = $('rt-gas');
    let gasPid = null;
    const gasReset = () => {
      gasPid = null;
      const kn = gas ? gas.querySelector('.rt-knauf') : null;
      if (kn) kn.style.transform = '';
      releaseThrottleInput(SRC.TOUCH);
    };
    if (gas) {
      const bewegen = (e) => {
        const rect = gas.getBoundingClientRect(), r = rect.height / 2;
        if (!(r > 0)) return;
        const dy = Math.max(-1, Math.min(1, (e.clientY - (rect.top + r)) / r));
        applyThrottleInput(SRC.TOUCH, -dy);
        const kn = gas.querySelector('.rt-knauf');
        if (kn) kn.style.transform = 'translateY(' + (dy * 155) + '%)';
      };
      const los = (e) => { if (gasPid === null || (e.pointerId !== undefined && e.pointerId !== gasPid)) return; gasReset(); };
      gas.addEventListener('pointerdown', (e) => { gasPid = e.pointerId !== undefined ? e.pointerId : 0; try { gas.setPointerCapture(gasPid); } catch (err) { /* egal */ } bewegen(e); if (e.cancelable) e.preventDefault(); });
      gas.addEventListener('pointermove', (e) => { if (gasPid !== null && (e.pointerId === undefined || e.pointerId === gasPid)) bewegen(e); });
      gas.addEventListener('pointerup', los);
      gas.addEventListener('pointercancel', los);
      gas.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    cockpitTouchResetFn = () => {
      resetL(); resetR();
      if (lenkPid !== null) lenkReset();
      if (gasPid !== null) gasReset();
    };
    const modusBtn = $('rt-modus-btn');
    if (modusBtn) {
      modusBtn.addEventListener('click', () => {
        cockpitTouchModusSetzen(cockpitTouchModus() === 'tasten' ? 'touch' : 'tasten', true);
      });
    }
    const gearBtn = $('rt-gear');
    if (gearBtn) gearBtn.addEventListener('click', () => { if ($('race-gear')) $('race-gear').click(); });
    const pitBtn = $('rt-act-pit');
    if (pitBtn) pitBtn.addEventListener('click', () => { if ($('race-act-pit')) $('race-act-pit').click(); });
    const flagBtn = $('rt-act-flag');
    if (flagBtn) {
      flagBtn.addEventListener('pointerdown', (e) => {
        if ($('race-act-flag')) $('race-act-flag').dispatchEvent(new PointerEvent('pointerdown', { pointerId: e.pointerId, bubbles: true }));
        if (e.cancelable) e.preventDefault();
      });
      const flagLos = () => {
        if ($('race-act-flag')) $('race-act-flag').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      };
      flagBtn.addEventListener('pointerup', flagLos);
      flagBtn.addEventListener('pointercancel', flagLos);
    }
    cockpitTouchModusSetzen(cockpitTouchModus(), false);
    window.addEventListener('gamepadconnected', cockpitTouchSchirmAktualisieren);
    window.addEventListener('gamepaddisconnected', cockpitTouchSchirmAktualisieren);
    window.addEventListener('blur', () => {
      cockpitTouchResetFn();
      if (cockpitScreenIst() && cockpitScreenIst().id === 'touch' && typeof releaseInput === 'function') {
        releaseInput(SRC.TOUCH);
      }
    });
  })();

  // ---- Das Cockpit auf die Bildschirmhoehe einpassen ---------------------------------
  //
  // GEMELDET: "auf einem Handy sehe ich oben die Lichter nicht." Gemessen in 844 x 390,
  // also einem Handy quer: Kopfzeile 62 px, Cockpit 531 px hoch ab y = 86 - Fensterhoehe
  // 390, und die Seite scrollt dort nicht. 227 px liegen ausserhalb.
  //
  // Verkleinert wird das GANZE Instrumentenbrett und nicht seine Zeilenaufteilung: die
  // Anordnung ist der Sinn der Sache, und wer sie auf kleinen Schirmen umbaut, hat zwei
  // Cockpits zu pflegen.
  //
  // zoom und nicht transform: scale() - zoom aendert die Lage im Layout mit, es entsteht
  // also kein Loch darunter, und Treffer- wie Scrollrechnung stimmen von selbst. Der
  // uebliche Einwand ist die Browserunterstuetzung; hier belanglos, weil Web Bluetooth die
  // App ohnehin auf Chrome festlegt.
  // UNTERGRENZE 0,45, und sie ist gemessen und nicht geschaetzt. zoom verkleinert den
  // gezeichneten Kasten, aber der Inhalt braucht dabei relativ MEHR Zeilen - clamp()-
  // Mindestwerte und vw-Anteile schrumpfen nicht mit. Gemessen an einem Cockpit von
  // 495 px in einem Fenster von 390 px:
  //
  //      zoom   1     0,8   0,65  0,55  0,45  0,35
  //      hoch  495   418   362   323   286   247
  //
  // Fuer die verfuegbaren 298 px braucht es rund 0,47 - mit der frueheren Grenze von 0,55
  // blieb ein Ueberstand von 19 px stehen, und genau der ist der gemeldete Fehler.
  // Tiefer als 0,45 geht es nicht: darunter ist der Tacho nicht mehr zu entziffern, und
  // dann ist Scrollen ehrlicher als eine Anzeige, die man nicht lesen kann.
  const COCKPIT_MIN_ZOOM = 0.45;
  const COCKPIT_LUFT = 6;          // px, damit die untere Blende nicht am Rand klebt

  // `hoeheFuerTest` gibt eine Fensterhoehe vor. Ohne sie gilt die echte; mit ihr laesst
  // sich "passt es auf einem Handy quer" auf JEDEM Schirm pruefen - und ein Test, der nur
  // auf einem kleinen Fenster etwas aussagt, wird nie gefahren.
  // ---- Das Vollbild ist ein eigener Fall, und bis v0.5.16 gab es fuer ihn gar nichts --
  //
  // #race-dash ist im Vollbild position: fixed, und `offsetParent` ist dort NULL - die
  // Zeile unten stieg also sofort aus. Im Vollbild hat nie eine Einpassung stattgefunden.
  //
  // GEMESSEN auf 412 x 915 mit race-fs race-turn: Kasten ungedreht 915 x 412, davon 380
  // nutzbar, Inhalt 652. align-content: center legt den Ueberstand HALB nach oben, also
  // 136 px - und dort sitzen die Drehzahllampen. .gt3 schneidet mit overflow: hidden ab.
  // Genau das ist die Meldung "die Lampen oben sind abgeschnitten".
  //
  // UNTERGRENZE 0,5, aus demselben Grund wie COCKPIT_MIN_ZOOM: darunter ist der Tacho
  // nicht mehr zu entziffern, und dann ist ein abgeschnittener Rand ehrlicher.
  const RACE_FS_MIN_SCALE = 0.5;

  // WIE HOCH IST DER INHALT WIRKLICH? Zwei Antworten waren falsch, bevor die dritte
  // stimmte - beide Male lag der Fehler in der Messung und nicht in der Einpassung.
  //
  // NICHT scrollHeight: .race-rain ist position: absolute, 1134 px hoch und liegt bei
  // top: -162. Der Regenschleier liegt UEBER dem Cockpit und ist kein Inhalt, scrollHeight
  // zaehlt ihn aber mit und meldete 972 statt 528. Damit lief der Faktor bis an die
  // Untergrenze, obwohl laengst alles passte.
  //
  // UND AUCH NICHT die Ausdehnung der sichtbaren Kinder: .gt3 hat ACHT Rasterzeilen, von
  // denen im gedrehten Vollbild fuenf 0 hoch sind (Flagge, Banner, Toast, Fussleiste,
  // Marke). Ihre sieben Zwischenraeume zu je 4 px bleiben trotzdem stehen, und
  // align-content zentriert die ZEILEN samt Zwischenraeumen. Eine Messung vom ersten bis
  // zum letzten sichtbaren Kind laesst rund 20 px davon weg - der Test meldete daraufhin
  // "passt" und gleichzeitig "Lampen 3 px ueber der Kante", und beides war richtig.
  //
  // Gemessen wird deshalb, was das RASTER belegt.
  function cockpitInhaltHoehe(el) {
    const cs = getComputedStyle(el);
    const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const zeilen = (cs.gridTemplateRows || '').split(' ')
      .map((z) => parseFloat(z)).filter((z) => !isNaN(z));
    if (zeilen.length) {
      const luecke = parseFloat(cs.rowGap) || 0;
      return zeilen.reduce((a, b) => a + b, 0) + (zeilen.length - 1) * luecke + pad;
    }
    // RUECKFALL, falls das Cockpit einmal kein Raster ist: die Ausdehnung dessen, was im
    // Fluss liegt. Ueberlagerungen zaehlen auch hier nicht.
    let oben = Infinity, unten = -Infinity;
    for (const k of el.children) {
      if (!(k.offsetHeight > 0)) continue;
      const pos = getComputedStyle(k).position;
      if (pos === 'absolute' || pos === 'fixed') continue;
      oben = Math.min(oben, k.offsetTop);
      unten = Math.max(unten, k.offsetTop + k.offsetHeight);
    }
    if (!(unten > oben)) return 0;
    // offsetTop misst ab dem RANDKASTEN, die Polsterung gehoert also noch dazu.
    return (unten - oben) + pad;
  }

  function cockpitVollbildMasse(el, schirmB, schirmH, s) {
    // Der Kasten GROSS, die Darstellung klein. Unter zoom waere das sinnlos, weil die
    // vw-Anteile mitwachsen; unter scale() bleiben sie, wo sie sind, und der Inhalt
    // bekommt wirklich mehr Platz.
    el.style.width = Math.round(schirmB / s) + 'px';
    el.style.height = Math.round(schirmH / s) + 'px';
    el.style.setProperty('--race-scale', s.toFixed(4));
  }

  // BEIDE MASSE sind vorgebbar, und die Breite ist es aus einem Grund: die acht Kacheln
  // des Streifens haben ein Seitenverhaeltnis, ihre Hoehe waechst also mit der Kastenbreite
  // (gemessen 528 px Inhalt bei 1830 Breite, 841 bei 2560). Ein Test, der nur die Hoehe
  // vorgibt, prueft auf einem breiten Fenster eine Lage, in die ein Handy nie geraet.
  function cockpitVollbildPassung(el, hoeheFuerTest, breiteFuerTest) {
    const gedreht = document.body.classList.contains('race-turn');
    // UNGEDREHT GEDACHT: im gedrehten Vollbild liegt die Breite des Cockpits auf der Hoehe
    // des Schirms und umgekehrt.
    const schirmB = breiteFuerTest || (gedreht ? window.innerHeight : window.innerWidth);
    const schirmH = hoeheFuerTest || (gedreht ? window.innerWidth : window.innerHeight);
    if (!(schirmB > 0) || !(schirmH > 0)) return null;
    // EINE Einpassung, nicht zwei: der Weg in der Seite arbeitet mit zoom, dieser mit
    // Groesse und Skalierung. Beide zugleich waeren zwei Faktoren auf einer Zahl.
    el.style.zoom = '';

    let s = 1, braucht = 0, da = 0;
    for (let i = 0; i < 6; i++) {
      cockpitVollbildMasse(el, schirmB, schirmH, s);
      da = el.clientHeight;
      braucht = cockpitInhaltHoehe(el);
      if (!(da > 0) || !(braucht > 0)) break;
      // DIE SCHLEIFE LAEUFT WEITER, auch wenn es schon passt. Mit dem Faktor waechst der
      // Kasten, mit dem Kasten waechst der Streifen - seine Kacheln haben ein Seiten-
      // verhaeltnis. Wer beim ersten Treffer abbricht, laesst das Cockpit auf 76 % stehen,
      // wo 92 % gepasst haetten; das ist eine Fixpunktiteration und keine Suche nach dem
      // erstbesten Wert.
      const naechst = Math.min(1, Math.max(RACE_FS_MIN_SCALE, s * (da / braucht)));
      const fertig = Math.abs(naechst - s) < 0.002;
      s = naechst;
      if (fertig) break;
    }
    // Der letzte Schritt kann knapp ueber das Ziel gegangen sein. Dann lieber eine Spur
    // kleiner als ein abgeschnittener Rand - abgeschnitten war der gemeldete Fehler.
    cockpitVollbildMasse(el, schirmB, schirmH, s);
    da = el.clientHeight;
    braucht = cockpitInhaltHoehe(el);
    // OHNE TOLERANZ: ein einziger Pixel Ueberstand wird von align-content: center
    // halbiert und landet OBEN, wo die Lampen sitzen. Gemessen kam die Reihe mit einer
    // Toleranz von 1 px auf offsetTop -2.
    if (braucht > da && da > 0 && braucht > 0) {
      s = Math.max(RACE_FS_MIN_SCALE, s * (da / braucht));
      cockpitVollbildMasse(el, schirmB, schirmH, s);
      da = el.clientHeight;
      braucht = cockpitInhaltHoehe(el);
    }
    return { vollbild: true, gedreht, schirmB, schirmH, faktor: +s.toFixed(3),
             braucht: Math.round(braucht), da,
             amBoden: s <= RACE_FS_MIN_SCALE + 1e-6,
             passt: braucht <= da + 1,
             ueberstand: Math.max(0, Math.round(braucht - da)) };
  }

  // Die Vollbildmasse wieder abraeumen. Bleiben sie stehen, sitzt in der Seite ein Cockpit
  // von 915 px Breite in einer Spalte von 412.
  function cockpitFreigeben(el) {
    el.style.width = '';
    el.style.height = '';
    el.style.removeProperty('--race-scale');
  }

  // `breiteFuerTest` gilt nur im Vollbild: in der Seite steht die Breite des Cockpits in
  // der Spalte fest, und eine vorgegebene waere eine Zahl ohne Wirkung.
  function cockpitPassung(hoeheFuerTest, breiteFuerTest) {
    const el = $('race-dash');
    if (!el) return null;
    if (document.body.classList.contains('race-fs')) {
      return cockpitVollbildPassung(el, hoeheFuerTest, breiteFuerTest);
    }
    cockpitFreigeben(el);
    if (!el.offsetParent) return null;
    const fensterH = hoeheFuerTest || window.innerHeight;
    // ERST ZURUECKSETZEN, DANN MESSEN. Mit gesetztem zoom liefert getBoundingClientRect
    // bereits verkleinerte Werte, und die Rechnung liefe sich selbst nach - bei jedem
    // Aufruf ein Stueck kleiner.
    el.style.zoom = '';
    const oben = el.getBoundingClientRect().top;
    const noetig = el.offsetHeight;
    const platz = fensterH - oben - COCKPIT_LUFT;
    if (!(noetig > 0) || !(platz > 0)) return null;

    // NACHMESSEN STATT AUSRECHNEN, und das ist eine Berichtigung an meinem ersten Versuch:
    // der setzte platz/noetig als Faktor und war fertig. Gemessen kam damit ein Cockpit
    // heraus, das immer noch 44 px ueberstand - das Raster schrumpft nicht rein
    // proportional, weil einzelne Zeilen Mindesthoehen und in vh gerechnete Anteile haben.
    //
    // Also: Faktor setzen, WIRKLICHE Unterkante messen, nachbessern. Vier Durchgaenge
    // genuegen (jeder halbiert den Fehler); der Deckel ist dabei kein Schoenheitsfehler,
    // sondern die Zusicherung, dass diese Schleife endet.
    let f = Math.min(1, platz / noetig);
    for (let i = 0; i < 4; i++) {
      f = Math.min(1, Math.max(COCKPIT_MIN_ZOOM, f));
      el.style.zoom = f < 0.999 ? f.toFixed(4) : '';
      const unten = el.getBoundingClientRect().bottom;
      const rest = fensterH - COCKPIT_LUFT - unten;
      if (rest >= -1) break;                       // passt
      if (f <= COCKPIT_MIN_ZOOM + 1e-6) break;     // kleiner wird es nicht, siehe Konstante
      const hoehe = unten - oben;
      if (!(hoehe > 0)) break;
      f *= (hoehe + rest) / hoehe;
    }
    const unten = el.getBoundingClientRect().bottom;
    return { noetig, platz: Math.round(platz), faktor: +f.toFixed(3),
             fensterH, amBoden: f <= COCKPIT_MIN_ZOOM + 1e-6,
             passt: unten <= fensterH + 1,
             ueberstand: Math.max(0, Math.round(unten - fensterH)) };
  }

  // Bei jeder Groessenaenderung, bei jedem Drehen des Geraets, und beim Wechsel auf den
  // Reiter - vorher ist das Cockpit unsichtbar und hat die Hoehe 0.
  // OHNE DIE HUELLE reicht der Zuhoerer das EREIGNIS als erstes Argument durch, und das
  // ist `hoeheFuerTest`. `fensterH` war dann ein Event, `platz` NaN, und die Funktion stieg
  // ueber `!(platz > 0)` still aus - die Einpassung bei Groessenaenderung hat nie
  // stattgefunden.
  window.addEventListener('resize', () => cockpitPassung());
  // syncRaceRotation() und nicht nur cockpitPassung(): eine Drehung des Geraets kann die
  // Hochkant/Quer-Frage selbst aendern (race-turn), nicht nur die Einpassung darin. Vorher
  // stand hier nur cockpitPassung() - die Einpassung zog nach, aber die race-turn-Klasse
  // blieb auf dem Stand vor der Drehung stehen.
  window.addEventListener('orientationchange', () => setTimeout(syncRaceRotation, 120));
  document.querySelectorAll('[data-tab="race"]').forEach((b) => {
    b.addEventListener('click', () => setTimeout(cockpitPassung, 60));
  });
  // Und einmal beim Laden, falls der Reiter schon offen ist.
  setTimeout(cockpitPassung, 300);

  // Der Regler steht in PROZENT vorn, die Physik rechnet mit einem Anteil.
  $('setting-brakebias').addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    physEngine.config.brakeBias = pct / 100;
    $('setting-brakebias-val').textContent = pct + '% vorn';
  });

  // BESTELLT (GT7-Fahrmodus): "mehr Traegheit/Gewichtsverlagerung." transferK/loadTau
  // steuern st.loadFront schon im Fahrtakt (siehe 40-physics.js), hatten aber keinen
  // Regler - beide braucht der neue GT7-Preset.
  if ($('phys-transfer-k')) {
    $('phys-transfer-k').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      physEngine.config.transferK = v;
      $('phys-transfer-k-val').textContent = Math.round(v * 100) + '%';
    });
  }
  if ($('phys-load-tau')) {
    $('phys-load-tau').addEventListener('input', (e) => {
      const ms = parseInt(e.target.value, 10);
      physEngine.config.loadTau = ms / 1000;
      $('phys-load-tau-val').textContent = ms + ' ms';
    });
  }

  // ---- Block 4: Bremstemperatur, Windschatten, Reifen -------------------------------
  //
  // Die Schalter setzen den Effekt auf 0 statt ein eigenes Flag zu fuehren. Ein zweiter
  // Zustand neben dem Wert waere die Gelegenheit, dass beide auseinanderlaufen - und die
  // Physik muesste dann zwei Sachen abfragen statt einer.
  function brakeFadeAnwenden() {
    const an = !$('setting-brake-fade') || $('setting-brake-fade').checked;
    const st = $('setting-brake-fade-strength');
    physEngine.config.brakeFadeEffect = an ? parseFloat(st ? st.value : 1) : 0;
  }
  if ($('setting-brake-fade')) {
    $('setting-brake-fade').addEventListener('change', brakeFadeAnwenden);
  }
  if ($('setting-brake-fade-strength')) {
    $('setting-brake-fade-strength').addEventListener('input', (e) => {
      $('setting-brake-fade-strength-val').textContent =
        Math.round(parseFloat(e.target.value) * 100) + '%';
      brakeFadeAnwenden();
    });
  }
  brakeFadeAnwenden();

  function dirtyAirAnwenden() {
    const an = !$('setting-dirtyair') || $('setting-dirtyair').checked;
    const st = $('setting-dirtyair-strength');
    physEngine.config.dirtyAirEffect = an ? parseFloat(st ? st.value : 1) : 0;
  }
  if ($('setting-dirtyair')) {
    $('setting-dirtyair').addEventListener('change', dirtyAirAnwenden);
  }
  if ($('setting-dirtyair-strength')) {
    $('setting-dirtyair-strength').addEventListener('input', (e) => {
      $('setting-dirtyair-strength-val').textContent =
        Math.round(parseFloat(e.target.value) * 100) + '%';
      dirtyAirAnwenden();
    });
  }
  dirtyAirAnwenden();

  // Der Windschatten braucht ein Streckenlayout, sonst multipliziert er eine Null. Der
  // Schalter wird deshalb GESPERRT und nicht bloss wirkungslos - das ist die Lehre aus dem
  // Ghost-Kapitel.
  //
  // NICHT BEIM LADEN RUFEN. currentTrackTiles steht in 60-track.js, also in einer spaeteren
  // Datei, und ein Zugriff von hier waere zur Ladezeit die temporale Todeszone. Hier stand
  // erst ein Schutz "typeof currentTrackTiles !== 'undefined'" - der schuetzt NICHT: bei
  // einem let in der Todeszone wirft schon typeof, anders als bei var. Die ganze IIFE brach
  // damit ab, OMEGA_TEST war undefiniert, und ein Zeitgeber warf danach im Sekundentakt
  // weiter.
  //
  // Gerufen wird deshalb von aussen: aus refreshTrackPreview(), wo sich die Kachelzahl
  // aendert, und einmal beim Laden aus 98-presets.js, der letzten Datei.
  function dirtyAirVerfuegbar() {
    const row = $('dirtyair-row');
    const sw = $('setting-dirtyair');
    const genug = currentTrackTiles.length >= 3;
    if (sw) sw.disabled = !genug;
    if (row) row.classList.toggle('sim-off', !genug);
  }
  window.__dirtyAirVerfuegbar = dirtyAirVerfuegbar;

  if ($('setting-tyre-asym')) {
    const asymAnwenden = () => {
      physEngine.config.tyreAsymEffect = $('setting-tyre-asym').checked ? 1 : 0;
    };
    $('setting-tyre-asym').addEventListener('change', asymAnwenden);
    asymAnwenden();
  }

  if ($('setting-tyre-pressure')) {
    const druckAnwenden = (v) => {
      physEngine.config.tyrePressureBar = v;
      $('setting-tyre-pressure-val').textContent = v.toFixed(2) + ' bar';
    };
    $('setting-tyre-pressure').addEventListener('input',
      (e) => druckAnwenden(parseFloat(e.target.value)));
    druckAnwenden(parseFloat($('setting-tyre-pressure').value));
  }

  // NUR DER ZUHOERER. Der Anfangsabgleich steht bei der Deklaration von fuelDrainPerSec in
  // 70-race.js - von hier aus waere er eine Zuweisung an ein let einer SPAETEREN Datei, also
  // temporale Todeszone, und die nimmt den ganzen Aufbau mit. Genau das ist mir beim Bauen
  // passiert, und zwei Zeilen darueber stand die Warnung schon.
  $('setting-fuel-drain').addEventListener('input', (e) => {
    fuelDrainPerSec = parseFloat(e.target.value);
    $('setting-fuel-drain-val').textContent = fuelDrainPerSec.toFixed(1);
    // BESTELLT: "Wenn ich Schaden, Reifen, etc. ausstelle, soll der Zustand auf das Ideal
    // zurueckgesetzt werden." Sonst blieb ein leergefahrener Tank leer, obwohl die
    // Simulation aus ist, bis zum naechsten Boxenstopp - ein abgeschaltetes Modell soll
    // keine Spuren hinterlassen.
    if (fuelDrainPerSec === 0) fuel = 100;
  });

  // Der Regler laeuft ueber den INDEX dieser Liste, nicht ueber den Wert: ein
  // Bereichsregler hat eine feste Schrittweite, und 1 2 3 4 5 10 20 50 hat keine. Die
  // Liste steht hier und nicht im Markup, damit Regler und Anzeige nicht auseinanderlaufen.
  const CRASH_STEPS = [1, 2, 3, 4, 5, 10, 20, 50];
  $('setting-crash-count').addEventListener('input', (e) => {
    const i = Math.max(0, Math.min(CRASH_STEPS.length - 1, parseInt(e.target.value, 10)));
    crashesToTotal = CRASH_STEPS[i];
    $('setting-crash-count-val').textContent = crashesToTotal;
  });

  // Der Anfangswert wird NICHT hier gelesen, sondern in 70-race.js neben der Deklaration.
  // Hier stand er einen Anlauf lang, und das war ein ReferenceError: crashDetectionEnabled
  // ist ein let aus 70-race.js, also einer SPAETEREN Datei, und eine Zuweisung vor der
  // ausgefuehrten Deklaration liegt in der temporalen Todeszone. Sie hat den ganzen
  // restlichen Aufbau abgebrochen - sichtbar nur an zwei Folgefehlern zu calibRunning und
  // playing, nicht an der Ursache. Der Listener darf bleiben: er laeuft erst auf eine
  // Nutzergeste, lange nach der Deklaration.
  $('setting-crash-damage').addEventListener('change', (e) => {
    // Umgedreht gegenueber vorher: der Schalter hiess "Crashs ausschalten" und war damit
    // eine doppelte Negation - angehakt bedeutete "kein Schaden". Jetzt heisst er "Schaden"
    // und angehakt bedeutet, dass es welchen gibt.
    //
    // STANDARD AUS, und der Kommentar sagte hier "Standard an": das Markup und die
    // Voreinstellung Pro setzen ihn beide auf false, und die entscheiden. Eine Absicht im
    // Kommentar, die der Vorgabe widerspricht, ist schlimmer als keine.
    crashDetectionEnabled = e.target.checked;
    // Der Zaehler "Crashs bis Schadensbalken voll" ist ohne Schadensmodell bedeutungslos.
    $('setting-crash-count').disabled = !e.target.checked;
    // BESTELLT: "Wenn ich Schaden, Reifen, etc. ausstelle, soll der Zustand auf das Ideal
    // zurueckgesetzt werden." Sonst blieb ein kaputtes Auto kaputt, obwohl das Schadensmodell
    // aus ist, bis zum naechsten Boxenstopp.
    if (!e.target.checked) damage = 0;
    log('Schadensmodell ' + (e.target.checked ? 'an' : 'aus') + '.', 'info');
  });

  // "Kein Schaden im Stand": ab Werk AN. Der Wert wird beim Laden neben der Deklaration in
  // 70-race.js gelesen; dieser Listener laeuft nur auf eine Nutzergeste.
  $('setting-crash-stationary').addEventListener('change', (e) => {
    crashStationarySafe = e.target.checked;
    log('Schaden im Stand ' + (e.target.checked ? 'aus' : 'an') + '.', 'info');
  });

  $('setting-repair-time').addEventListener('input', (e) => {
    pitFullRepairS = parseInt(e.target.value, 10);
    $('setting-repair-time-val').textContent = pitFullRepairS + ' s';
  });

  // Die EINE Stelle, an der aus steerResponse eine Prozentzahl wird. Vorher gab es drei, in
  // zwei Maszstaeben: die Optionen teilten durch den kalibrierten Bezug 2,0 und zeigten
  // 100 %, das Steuerkreuz und die Cockpitkachel nahmen den Rohwert und zeigten 200 %. Wer
  // im Menue 100 % einstellt und dann aufs Steuerkreuz sieht, haelt eines von beiden fuer
  // kaputt.
  //
  // Sie steht ABSICHTLICH hier, direkt unter ihrer Konstante, und nicht bei den
  // Steuerkreuz-Funktionen in 90-ghosts.js. Dort waere sie eine Datei SPAETER als
  // STEER_RESP_REF, und dieselbe Datei ruft sie zur Aufbauzeit auf - genau die temporale
  // Todeszone, die in diesem Projekt schon fuenf Ladeabbrueche gekostet hat. In einer
  // zusammengefuegten IIFE ist das Ende einer Datei nicht das Ende des Moduls.
  function steerRespPct(v) { return Math.round(v / STEER_RESP_REF * 100); }
  // Den Regler und das Modell an EINER Stelle zusammenbringen. steerDaempfungSetzen wird
  // von drei Seiten gebraucht - vom Regler, vom Fahrzeugwechsel und vom Aufbau -, und drei
  // Kopien derselben zwei Zeilen sind der Weg zu einem Regler, der irgendwann etwas anderes
  // anzeigt als das Modell rechnet.
  function steerDaempfungAnzeige(ms) {
    return ms <= 0 ? t('sofort') : ms + ' ms';
  }
  function steerDaempfungSetzen(ms, auchRegler) {
    const v = Math.max(0, Math.min(500, Math.round(ms)));
    physEngine.config.steerDaempfungMs = v;
    if (auchRegler && $('phys-steerdamp')) $('phys-steerdamp').value = String(v);
    if ($('phys-steerdamp-val')) $('phys-steerdamp-val').textContent = steerDaempfungAnzeige(v);
    return v;
  }
  if ($('phys-steerdamp')) {
    $('phys-steerdamp').addEventListener('input', (e) => {
      steerDaempfungSetzen(parseFloat(e.target.value), false);
    });
    // Beim Aufbau aus dem MARKUP lesen und nicht aus dem Modell: so ist der Regler die
    // Wahrheit, und die Pruefung "Regler und Modell sagen beim Laden dasselbe" hat einen
    // Gegenstand. Stimmen die zwei nicht, faellt sie - genau dafuer ist sie da.
    steerDaempfungSetzen(parseFloat($('phys-steerdamp').value), false);
  }

  ['phys-steerresp', 'phys-accel', 'setting-steer-calib', 'setting-brake-steal',
   'setting-throttle-steer-relief', 'phys-brake-tau', 'phys-rueck-tempo'].forEach(id => {
    const input = $(id);
    const readout = $(id + '-val');
    const apply = () => {
      const v = parseFloat(input.value);
      readout.textContent = v.toFixed(2);
      if (id === 'phys-steerresp') {
        physEngine.config.steerResponse = v;
        // Bezug ist die kalibrierte Vorgabe 2.0, nicht der Rohwert. 200 % zu lesen, wo
        // die beste Einstellung liegt, laesst sie wie eine Uebertreibung aussehen.
        //
        // Und was 100 % BEDEUTET, steht jetzt im Modell: steerMaxDeg = 45, der mechanische
        // Anschlag. Bei 100 % fordert voller Stick genau diesen Anschlag an - darunter
        // erreicht man ihn nie, darueber schon vor dem Stickende.
        $('phys-steerresp-val').textContent = steerRespPct(v) + '%';
      }
      if (id === 'phys-accel') physEngine.config.accelerationFactor = v;
      if (id === 'setting-brake-steal') {
        physEngine.config.brakeUseGain = v;
        readout.textContent = Math.round(v * 100) + '%';
      }
      if (id === 'setting-steer-calib') {
        physEngine.config.steerCalib = v;
        // Als Prozent, weil der Wert ein Faktor auf eine Anforderung ist und kein Winkel.
        // Ein Grad-Wert waere hier die falsche Einheit und die naechste Verwechslung: der
        // Winkel ist immer auf 45 Grad gedeckelt, egal was hier steht.
        readout.textContent = Math.round(v * 100) + '%';
      }
      // v1.0.42: Aufbauzeit der Bremse (siehe useTauBrems in 40-physics.js).
      if (id === 'phys-brake-tau') {
        physEngine.config.useTauBrems = v;
        readout.textContent = v.toFixed(2).replace('.', ',') + ' s';
      }
      // v1.1.11 BESTELLT: "Drossele die Geschwindigkeit im Rueckwaertsgang auf 50 % der aktuellen und
      // fuege einen Fahrgefuehl-Regler hinzu." Wirkt in 40-physics.js auf die Tempogrenze rueckwaerts.
      if (id === 'phys-rueck-tempo') {
        physEngine.config.reverseTempo = v / 100;
        readout.textContent = Math.round(v) + '%';
      }
      if (id === 'setting-throttle-steer-relief') {
        physEngine.config.throttleSteerRelief = v;
        readout.textContent = Math.round(v * 100) + '%';
      }
      markDrivetrainChartsDirty();
    };
    input.addEventListener('input', apply);
    apply();
  });

  // ---- Settings sliders matching the official app's Geschwindigkeit/Reifengrip/
  // Bremswirkung concepts, each backed by a real existing lever (no invented settings) ----
  // Beim Laden aus dem Markup gelesen statt hart gesetzt: der Wert stand auf 1 und passte
  // nur zufaellig zum value="1" im Dokument. Eine Aenderung dort waere stillschweigend
  // wirkungslos geblieben, bis jemand den Regler einmal anfasst.
  let topSpeedScale = parseFloat(($('setting-topspeed') || {}).value) || 1;
  const BASE_BRAKE = { base: physEngine.config.brakeDecelBase,
                       aero: physEngine.config.brakeDecelAero };

  $('setting-topspeed').addEventListener('input', (e) => {
    topSpeedScale = parseFloat(e.target.value);
    $('setting-topspeed-val').textContent = Math.round(topSpeedScale * 100) + '%';
  });

  $('setting-grip').addEventListener('input', (e) => {
    const grip = parseFloat(e.target.value);
    $('setting-grip-val').textContent = grip.toFixed(2);
    // Less grip = authority falls off sooner with speed. The old 0.7*(1-grip) collapsed to
    // 0.07 at the default grip, i.e. no falloff worth feeling — the sluggishness came from
    // the damping instead, which is gone. This keeps a real floor so the higher gears
    // actually go flatter, and grip still moves it.
    physEngine.config.speedSteerReduction = 0.20 + 0.30 * (1 - grip);
    // Steering RESPONSE is deliberately not touched here: that is the driver's trim on the
    // D-pad, not a property of the tyres.
  });

  $('setting-brakepower').addEventListener('input', (e) => {
    const mult = parseFloat(e.target.value);
    $('setting-brakepower-val').textContent = mult.toFixed(2);
    physEngine.config.brakeDecelBase = BASE_BRAKE.base * mult;
    physEngine.config.brakeDecelAero = BASE_BRAKE.aero * mult;
    markDrivetrainChartsDirty();
  });

  // ---- Constant-power-over-battery-life compensation ----
  // The motor gets weaker as the pack drains and we cannot add power, so the only way to
  // make the car feel the same all session is to hold it back while the battery is still
  // strong. Deliberately OFF by default because it costs peak speed. Both inputs to this
  // are approximations: the battery percentage comes from an uncalibrated two-point
  // estimate of one status byte, and we have no proof our throttle byte maps linearly to
  // motor RPM — so treat this as "feels more even", not as a measured correction.
  let batteryCompEnabled = false;
  let batteryCompReference = 0.5;

  $('setting-battery-comp').addEventListener('change', (e) => { batteryCompEnabled = e.target.checked; });
  $('setting-battery-ref').addEventListener('input', (e) => {
    batteryCompReference = parseFloat(e.target.value);
    $('setting-battery-ref-val').textContent = Math.round(batteryCompReference * 100) + '%';
  });

  function batteryCompensationScale() {
    if (!batteryCompEnabled || dashBattery === null) return 1;
    const currentFraction = Math.max(0.05, batteryPercent(dashBattery) / 100);
    return Math.max(0.2, Math.min(1, batteryCompReference / currentFraction));
  }


  // Racing screen. Reads only state that already exists and is fed from updateDashboard,
  // i.e. the exact same source as the cockpit — the two cannot drift apart.
  let wakeLock = null;
  async function keepScreenAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch (e) { /* unsupported or refused — the screen just dims as usual */ }
  }

  // A real GT3's tank, so "fuel" reads as litres rather than an abstract percentage.
  // fuel itself STAYS a 0..100 internal quantity everywhere else (bar widths, fuelLoad,
  // massFactor) — only user-facing text is converted, at the point of display.
  const FUEL_TANK_LITERS = 110;
  function fuelLiters(pct) { return Math.round(Math.max(0, pct) / 100 * FUEL_TANK_LITERS); }

  // Fullscreen for the racing screen. Three things can fail independently and all three
  // are handled rather than assumed: the Fullscreen API (older iOS), the Orientation Lock
  // API (iOS Safari and desktop always refuse), and the user leaving fullscreen with the
  // system gesture instead of our button.
  function raceIsPortrait() { return window.innerHeight > window.innerWidth; }

  function syncRaceRotation() {
    const fs = document.body.classList.contains('race-fs');
    document.body.classList.toggle('race-turn', fs && raceIsPortrait());
    // Die Einpassung haengt an DIESER Entscheidung: gedreht liegt die Cockpithoehe auf der
    // Schirmbreite. Sie hier zu rufen und nicht nur am resize-Zuhoerer stellt sicher, dass
    // sie die neue Klasse schon sieht.
    cockpitPassung();
  }

  async function enterRaceFullscreen() {
    const el = document.documentElement;
    try {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) { /* refused: we still lay out as if fullscreen */ }
    try {
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
    } catch (e) { /* refused on iOS and desktop; the CSS rotation covers it */ }
    document.body.classList.add('race-fs');
    syncRaceRotation();
    // Das Vollbild braucht einen Takt, bis der Browser die neue Fenstergroesse meldet.
    // syncRaceRotation() und nicht nur cockpitPassung(): raceIsPortrait() liest
    // window.innerWidth/innerHeight, und die koennen direkt nach requestFullscreen()/
    // orientation.lock() noch die ALTEN Masse zeigen - der erste Aufruf oben setzt
    // race-turn dann falsch, und cockpitPassung() allein haette daran nichts mehr
    // geaendert, weil sie die Klasse nur LIEST statt neu zu entscheiden. GEMELDET: "Full
    // screen im cockpit klappt manchmal nicht, vll wegen gleichzeitigem Drehen."
    setTimeout(() => syncRaceRotation(), 120);
    $('race-fs').hidden = true; $('race-fs-exit').hidden = false;
  }

  async function exitRaceFullscreen() {
    // GEFUNDEN (v1.0.45): Schirm-Zustand UND Vollbild-Layout standen HINTER dem
    // `await document.exitFullscreen()`. Haengt der echte Vollbild-Ausstieg (async, Headless,
    // Geste), bleibt race-fs stehen und ausserhalb des Cockpits ein Box-/Rennschirm, der das
    // Steuerkreuz frass - und der rechte Stick scrollte nicht. Deshalb JETZT zuerst, vor jedem
    // await, und synchron.
    //
    // Der gemerkte Schirm (cockpitScreenMerk) bleibt: wer im Cockpit bleibt (Vollbild per
    // Wischen/Knopf verlassen), bekommt ihn sofort wieder; wer den Tab verlaesst, beim
    // Zurueckkommen (cockpitScreenWiederherstellen, gerufen beim Tabwechsel in
    // 10-ble-explorer.js). Der Grund fuer 'main' bleibt: ausserhalb des Cockpits darf kein
    // Box- oder Rennschirm das Steuerkreuz essen.
    const war = cockpitScreenIst().id;
    cockpitScreenZu('main');
    if (war !== 'main') {
      cockpitScreenMerk = war;
      if (document.body.classList.contains('race-mode')) cockpitScreenWiederherstellen();
    }
    document.body.classList.remove('race-fs', 'race-turn');
    $('race-fs').hidden = false; $('race-fs-exit').hidden = true;
    try {
      // v1.6.63: die AR-Ueberlagerung (60e-ar.js) ist das Vollbild-Element der AR-Sitzung - verlassen hiesse AR beenden.
      const arFs = document.fullscreenElement && document.fullscreenElement.classList && document.fullscreenElement.classList.contains('vf-ar-wurzel');
      if (arFs) { /* AR laeuft */ }
      else if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    } catch (e) { /* already out */ }
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); }
    catch (e) { /* never locked */ }
    cockpitPassung();
    setTimeout(() => cockpitPassung(), 120);
  }
  let cockpitScreenMerk = null;
  function cockpitScreenWiederherstellen() {
    cockpitTouchSchirmAktualisieren();
    if (!cockpitScreenMerk) return;
    const id = cockpitScreenMerk;
    cockpitScreenMerk = null;
    cockpitScreenZu(id);
  }

  $('race-fs').addEventListener('click', enterRaceFullscreen);
  $('race-fs-exit').addEventListener('click', exitRaceFullscreen);
  // The buttons now live inside #race-dash, which the rotation transform also moves, so
  // they stay in the top-right corner of the ROTATED view rather than of the screen.
  window.addEventListener('resize', syncRaceRotation);
  // Leaving fullscreen by swipe or Escape must put the buttons back too.
  // Im Cockpit bleibt das Vollbild-Layout auch dann, wenn das echte Vollbild per Geste endet
  // (v0.8.35: das Cockpit ist immer Vollbild); nur ausserhalb raeumt das hier auf.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('race-fs')
        && !document.body.classList.contains('race-mode')) {
      exitRaceFullscreen();
    }
  });

  // One place decides what the gear reads, so the racing screen and the driving tab can
  // never disagree. No "M" suffix: the mode is visible in the options, and a letter glued
  // to the gear number was noise on a display meant to be read at a glance.
  // v1.5.159 GEMELDET: hohe Latenz mit NPCs oder 2 Spielern lag an zu wenig freiem Speicher auf dem Handy. Beim Start
  // einmal nachsehen: die Speicherquote des Browsers richtet sich nach dem freien Platz (Chrome/WebView: ein Teil davon).
  // Liegt sie unter SPEICHER_WARN_MB, ein Hinweis (einmal je Sitzung) und eine Zeile im Live-Log.
  const SPEICHER_WARN_MB = 800;
  function speicherPruefen() {
    try {
      if (!navigator.storage || !navigator.storage.estimate) return;
      navigator.storage.estimate().then((e) => {
        const frei = ((e && e.quota) || 0) - ((e && e.usage) || 0);
        if (!(frei > 0)) return;
        const mb = Math.round(frei / 1048576);
        log('Speicher: etwa ' + mb + ' MB fuer die App verfuegbar (Quote des Browsers).', 'info');
        if (mb < SPEICHER_WARN_MB) showHudToast(t('Wenig freier Speicher auf dem Gerät: das kann beim Fahren mit mehreren Autos zu Verzögerungen führen.'));
      }).catch(() => {});
    } catch (e) { /* egal */ }
  }
  setTimeout(speicherPruefen, 4000);
  // v1.8.12: Drehzahlanteil, wie ihn der Fahrer sieht und hoert. Im virtuellen Pacejka-Modus rechnet vfAnzeigeAntrieb
  // (60d-virtuell.js) ihn aus dem Tempo mit Tempofaktor (st.anzRpmFrac); sonst ist es der Wert der Physik.
  // v1.8.80: vfAnzeigeAntrieb setzt keine Anzeigewerte mehr (Anzeige ohne Tempofaktor), es gilt immer die Physik.
  function anzRpmFrac(st) { return st.anzRpmFrac !== undefined ? st.anzRpmFrac : st.rpmFrac; }
  function gearLabel(st) {
    if (st.driveMode === 'reverse') return 'R';
    if (st.driveMode === 'neutral') return 'N';
    // v1.8.12: Anzeigegang (Pacejka virtuell, siehe vfAnzeigeAntrieb in 60d-virtuell.js), sonst der Gang der Physik.
    if (st.anzGang !== undefined) return String(st.anzGang + 1);
    return String(st.currentGear + 1);
  }


  // ---- DER SCHIRM VON AUTO 2 ---------------------------------------------------------
  //
  // Alles, was der zweiten Zeile im Hauptschirm nicht passt: Tank, Schaden, Reifen- und
  // Bremsentemperatur, Rundenzeiten. So bestellt - "Drehzahl und Geschwindigkeit fuer
  // beide Autos; alle weiteren Einstellungen auf weiteren Screens."
  //
  // GEZEICHNET WIRD NUR, WENN ER VORNE LIEGT (cockpitScreenSet ruft malen(), und der Takt
  // unten prueft es): neun Werte je 45 ms auf einen unsichtbaren Schirm zu schreiben waere
  // Arbeit fuer niemanden, und der Sendetakt hat Vorrang.
  // ---- DER VERGLEICHSSCHIRM: BEIDE AUTOS NEBENEINANDER ------------------------------
  //
  // BESTELLT: "Statt nur Player 2 soll er das Nötigste von Player 1 und 2 haben:
  // Geschwindigkeit, Drehzahllichter, schaden, reifen, tank, bremse, akku, motorsound."
  //
  // EINE Funktion fuer beide Spalten, mit einem Praefix als Argument. Zwei Kopien waeren
  // zwei Orte, an denen die naechste Groesse nur in einer Spalte landet - und in einem
  // Vergleich ist genau das der Fehler, den man am spaetesten bemerkt, weil die Spalte
  // ja etwas anzeigt.
  //
  // GEZEICHNET WIRD NUR, WENN ER VORNE LIEGT: der Takt in 70-race.js ruft malen() des
  // vorderen Schirms, alle 120 ms. Vierzehn Werte je 45 ms auf einen unsichtbaren Schirm
  // zu schreiben waere Arbeit fuer niemanden, und der Sendetakt hat Vorrang.
  function vglSpalte(pre, car, motor, tank, schaden) {
    const st = motor.state;
    // Die Schaltlichter aus SEINER Drehzahl. Dieselbe Funktion wie die grosse Leiste im
    // Cockpit - siehe schaltLampen(), dort steht auch die Farbregel.
    schaltLampen($(pre + '-shift'), anzRpmFrac(st), st.onLimiter);
    // Latenz (WIP): laufend wechselnde Werte (Tempo, Tank, Temperaturen, Akku) ohne Versatz-Animation -
    // nur Text bei Aenderung. Der Versatz bleibt bei Werten, die SPRINGEN (Gang, Name, Zustand, Runden).
    schreibeWert($(pre + '-speed'), Math.round(Math.abs(st.speedKmh) * TACHO_SCALE), true);
    schreibeWert($(pre + '-gear'), gearLabel(st));
    schreibeWert($(pre + '-name'), car ? garageLabel(car) : 'kein Auto');
    // Tank in Litern, wie ueberall sonst in dieser App.
    schreibeWert($(pre + '-fuel'), fuelLiters(tank) + ' l', true);
    const tb = $(pre + '-fuel-bar');
    if (tb) {
      tb.style.width = Math.max(0, Math.min(100, tank)) + '%';
      tb.style.background = tank < 20 ? '#ffb02e' : '#2ee06a';
    }
    // ZUSTAND und nicht Schaden: voll gruen am Anfang, und jeder Crash nimmt ein Stueck
    // heraus. Ein Balken, der WAECHST, wenn etwas schlechter wird, liest sich rueckwaerts -
    // dieselbe Entscheidung wie beim Schadensbalken von Auto 1.
    const zustand = Math.max(0, 100 - schaden);
    schreibeWert($(pre + '-cond'), Math.round(zustand) + ' %');
    const zb = $(pre + '-cond-bar');
    if (zb) {
      zb.style.width = zustand + '%';
      zb.style.background = zustand < 50 ? '#ff5252' : zustand < 80 ? '#ffb02e' : '#2ee06a';
    }
    // VIER RAEDER, EIN WERT. Das Modell fuehrt tyreTemp4[] und brakeTemp4[] (Rueckfall
    // tyreTempC bzw. brakeTempF/R). Hier steht das Mittel: eine Zahl je Groesse hat Platz,
    // und die Frage "sind die Reifen warm" ist damit beantwortet.
    //
    // `brakeTempC` GIBT ES NICHT - der Name stand hier einen Anlauf lang und ergab 0 Grad,
    // waehrend der Reifen 20 zeigte.
    const mittel = (a) => (a && a.length) ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const reifen = mittel(st.tyreTemp4) !== null ? mittel(st.tyreTemp4) : (st.tyreTempC || 0);
    const bremse = mittel(st.brakeTemp4) !== null ? mittel(st.brakeTemp4)
      : ((st.brakeTempF || 0) + (st.brakeTempR || 0)) / 2;
    schreibeWert($(pre + '-tyre'), Math.round(reifen) + '\u00b0', true);
    // BESTELLT: "Balken fuer die Reifensimulation, um zu sehen, ob die Reifen verschlissen
    // sind." Restprofil und nicht Temperatur, dieselbe Groesse wie in den vier
    // Reifenfeldern des Hauptcockpits (1 - tyreWear), 100 % heisst neu.
    const tyb = $(pre + '-tyre-bar');
    if (tyb) {
      const rest = Math.max(0, Math.min(1, 1 - (typeof st.tyreWear === 'number' ? st.tyreWear : 0))) * 100;
      tyb.style.width = rest + '%';
      tyb.style.background = rest < 30 ? '#ff5252' : rest < 60 ? '#ffb02e' : '#2ee06a';
    }
    schreibeWert($(pre + '-brake'), Math.round(bremse) + '\u00b0', true);
    // Der Akku kommt aus Byte 10 des Autos (car.battery, in 90-ghosts.js je Auto gesetzt) -
    // eine gemessene Groesse und keine gerechnete. Ohne Auto oder ohne Meldung: ein Strich,
    // und keine erfundene Zahl.
    const roh = car && car.battery !== undefined && car.battery !== null ? car.battery : null;
    schreibeWert($(pre + '-batt'), akkuAnzeige(roh, true), true);
  }

  // v2.1.60: Eigener Pit-Limiter- / Boxenstopp-Hinweis je Spieler direkt in dessen Cockpit-Spalte (P1..P4).
  function vglPitBannerMalen(pre, nr, car, motor, lage, deckel, fertig, standS) {
    const el = $(pre + '-pit');
    if (!el) return;
    const aus = !lage || lage === 'off' || lage === 'aus';
    el.hidden = aus;
    if (aus) {
      el.classList.remove('on', 'srv', 'fertig');
      return;
    }
    const istService = lage === 'servicing' || lage === 'service';
    el.classList.add('on');
    el.classList.toggle('srv', istService);
    el.classList.toggle('fertig', istService && !!fertig);
    if (!istService) {
      const topKmh = (motor && motor.config && motor.config.topSpeedKmh) ? motor.config.topSpeedKmh : physEngine.config.topSpeedKmh;
      const kmh = Math.round((deckel || PIT_SPEED_FACTOR) * topKmh * TACHO_SCALE);
      const quer = typeof pitLimiterQuerAktivFuer === 'function' && pitLimiterQuerAktivFuer(car) ? ' \u00b7 QUER' : '';
      const bk = typeof boxKurz === 'function' && boxKurz(nr) ? ' \u00b7 ' + boxKurz(nr) : '';
      schreibeWert(el, 'PIT LIMITER \u00b7 ' + kmh + ' KM/H' + quer + bk, true);
    } else if (fertig) {
      schreibeWert(el, t('FERTIG \u00b7 LOS!'), true);
    } else {
      schreibeWert(el, 'BOXENSTOPP \u00b7 ' + (Number(standS) || 0).toFixed(1) + 's', true);
    }
  }

  function p2ScreenRender() {
    const car1 = typeof playerCar !== 'undefined' ? playerCar : null;
    vglSpalte('vgl1', car1,
              physEngine, typeof fuel === 'number' ? fuel : 0,
              typeof damage === 'number' ? damage : 0);
    vglSpalte('vgl2', typeof playerCar2 !== 'undefined' ? playerCar2 : null,
              physEngine2,
              typeof tankZweiStand === 'function' ? tankZweiStand() : 0,
              typeof schadenVon === 'function' ? schadenVon(2) : 0);

    // ---- DIE RUNDENZAHL, jetzt je Auto neben seinem eigenen Namen -------------------
    // BESTELLT: vorher stand eine gemeinsame Kopfzeile ("Runden 3 : 5") ueber beiden
    // Spalten; die ist mitsamt Titel und Lage-Meldung weg, die Zahl steht jetzt einzeln
    // auf Hoehe von "Spieler 1"/"Spieler 2".
    const car2 = typeof playerCar2 !== 'undefined' ? playerCar2 : null;
    const lage = typeof boxZweiLage === 'function' ? boxZweiLage() : 'aus';
    const z2 = typeof zusatzPlatz === 'function' ? zusatzPlatz(2) : null;
    // v2.1.60: Jeder Spieler (P1..P4) bekommt sein eigenes Live-Pit-Limiter-Banner in seiner Spalte!
    const p1Stand = (typeof pitState !== 'undefined' && pitState === 'servicing' && typeof pitServiceStart === 'number' && pitServiceStart !== null)
      ? Math.max(0, (rennZeitJetzt() - pitServiceStart) / 1000) : 0;
    vglPitBannerMalen('vgl1', 1, car1, physEngine, typeof pitState === 'string' ? pitState : 'off',
      typeof limitPit === 'number' && limitPit < 1 ? limitPit : PIT_SPEED_FACTOR,
      typeof pitReady === 'boolean' && pitReady, p1Stand);
    vglPitBannerMalen('vgl2', 2, car2, physEngine2, lage,
      z2 && typeof boxDeckelVon === 'function' ? boxDeckelVon(z2) : PIT_SPEED_FACTOR,
      typeof boxZweiFertig === 'function' && boxZweiFertig(),
      z2 && z2.box ? z2.box.standS : 0);
    // v0.9.87: Spieler 1 aus raceLapTimes - dieselbe Quelle wie Ergebnis und Cockpit (vorher
    // car.race.laps, und die Zaehlungen konnten auseinanderlaufen). Dazu letzte und beste
    // Runde je Spalte.
    const runden1 = (typeof raceLapTimes !== 'undefined' && raceLapTimes.length) ? raceLapTimes
      : ((typeof playerCar !== 'undefined' && playerCar && playerCar.race && playerCar.race.laps) || []);
    const r1z = $('vgl1-runde');
    if (r1z) r1z.textContent = t('Runde') + ' ' + runden1.length;
    vglZeiten('vgl1', runden1);
    const runden2 = (car2 && car2.race && car2.race.laps) || [];
    const r2z = $('vgl2-runde');
    if (r2z) r2z.textContent = t('Runde') + ' ' + runden2.length;
    vglZeiten('vgl2', runden2);

    // ---- DIE FUSSZEILE SAGT, WAS DER BOXENSTOPP GERADE BRAUCHT -----------------------
    //
    // GEMELDET: "Tanken soll unabhängig bei beiden klappen." Gemessen tut es das - beide
    // Autos tanken gleichzeitig und unabhaengig. Was fehlte, war die RUECKMELDUNG: der
    // Service beginnt erst im Stillstand, und das Auto rollt mit ueber 200 km/h aus. Der
    // Coast-Drag allein bringt es in acht Sekunden nur auf 174 - wer den Knopf drueckt und
    // wartet, sieht nichts passieren und haelt es fuer kaputt.
    //
    // Also steht hier jetzt, WIE WEIT es noch ist: Tempo gegen Schwelle. Und der zweite
    // Teil der Bedingung steht mit dabei, weil er nicht zu erraten ist - waehrend man auf
    // der Bremse steht, beginnt der Service nicht (Math.abs(p2Throttle) < 0.1, dieselbe
    // Regel wie bei Auto 1).
    // ---- DRITTE UND VIERTE SPALTE (v0.9.17 / v1.9.48): nur, wenn Spieler 3 bzw. 4 ein Auto haben ----
    const z3 = typeof zusatzPlatz === 'function' ? zusatzPlatz(3) : null;
    const z4 = typeof zusatzPlatz === 'function' ? zusatzPlatz(4) : null;
    const drei = !!(zweiSpieler && z3 && z3.car);
    const vier = !!(zweiSpieler && z4 && z4.car);
    const spalten = 2 + (drei ? 1 : 0) + (vier ? 1 : 0);
    const gitter = $('race-p2screen') ? $('race-p2screen').querySelector('.vgl-grid') : null;
    if (gitter) {
      gitter.classList.toggle('drei', spalten === 3);
      gitter.classList.toggle('vier', spalten >= 4);
    }
    if ($('vgl3-spalte')) $('vgl3-spalte').hidden = !drei;
    if (drei) {
      vglSpalte('vgl3', z3.car, z3.motor, z3.tank.stand, z3.schaden.wert);
      vglPitBannerMalen('vgl3', 3, z3.car, z3.motor, z3.box.lage,
        typeof boxDeckelVon === 'function' ? boxDeckelVon(z3) : PIT_SPEED_FACTOR,
        !!z3.box.fertig, z3.box.standS);
      const runden3 = (z3.car.race && z3.car.race.laps) || [];
      const r3z = $('vgl3-runde');
      if (r3z) r3z.textContent = t('Runde') + ' ' + runden3.length;
      vglZeiten('vgl3', runden3);
    } else {
      vglPitBannerMalen('vgl3', 3, null, null, 'aus', 1, false, 0);
    }
    if ($('vgl4-spalte')) $('vgl4-spalte').hidden = !vier;
    if (vier) {
      vglSpalte('vgl4', z4.car, z4.motor, z4.tank.stand, z4.schaden.wert);
      vglPitBannerMalen('vgl4', 4, z4.car, z4.motor, z4.box.lage,
        typeof boxDeckelVon === 'function' ? boxDeckelVon(z4) : PIT_SPEED_FACTOR,
        !!z4.box.fertig, z4.box.standS);
      const runden4 = (z4.car.race && z4.car.race.laps) || [];
      const r4z = $('vgl4-runde');
      if (r4z) r4z.textContent = t('Runde') + ' ' + runden4.length;
      vglZeiten('vgl4', runden4);
    } else {
      vglPitBannerMalen('vgl4', 4, null, null, 'aus', 1, false, 0);
    }
    const fuss = $('p2s-fuss');
    // v2.1.60: Alle aktiven Pit-Limiter / Boxenstopps (P1..P4) gleichzeitig sichtbar in der Fusszeile.
    if (fuss) {
      const boxZeileZ = (zb) => {
        if (zb.box.lage === 'angefordert') {
          return t('P{n} Boxenstopp: bremsen und anhalten – {a} km/h, nötig unter {b}, dann Finger vom Gas.')
            .replace('{n}', zb.nr)
            .replace('{a}', Math.round(Math.abs(zb.motor.state.speedKmh) * TACHO_SCALE))
            .replace('{b}', Math.round(PIT_STANDSTILL_KMH * TACHO_SCALE)) + (boxKurz(zb.nr) ? ' \u00b7 ' + boxKurz(zb.nr) : '');
        }
        const offen = [];
        if (zb.tank.stand < 100 - 0.05) offen.push('tankt');
        if (zb.schaden.wert > 0.05) offen.push('repariert');
        if (zb.box.reifenS > 0 && !zb.box.reifenFertig) offen.push('Reifenwechsel');
        return zb.box.fertig ? boxFertigZeile(zb.nr)
          : ('P' + zb.nr + ' Boxenstopp: ' + (offen.join(', ') || 'Standzeit laeuft'));
      };
      const meldungen = [];
      if (typeof pitState === 'string' && pitState !== 'off') {
        if (pitState === 'limited') {
          const kmh1 = Math.round((typeof limitPit === 'number' && limitPit < 1 ? limitPit : PIT_SPEED_FACTOR) * physEngine.config.topSpeedKmh * TACHO_SCALE);
          meldungen.push('P1 PIT LIMITER (' + kmh1 + ' km/h)' + (typeof boxKurz === 'function' && boxKurz(1) ? ' \u00b7 ' + boxKurz(1) : ''));
        } else {
          meldungen.push('P1 Boxenstopp' + (typeof pitReady === 'boolean' && pitReady ? ': ' + t('Fertig, losfahren!') : ''));
        }
      }
      if (zweiSpieler && car2 && lage !== 'aus') {
        if (lage === 'angefordert') {
          const kmh = Math.abs(physEngine2.state.speedKmh) * TACHO_SCALE;
          const schwelle = PIT_STANDSTILL_KMH * TACHO_SCALE;
          meldungen.push(t('P2 Boxenstopp: bremsen und anhalten – {a} km/h, nötig unter {b}, dann Finger vom Gas.')
            .replace('{a}', Math.round(kmh))
            .replace('{b}', Math.round(schwelle)) + (boxKurz(2) ? ' \u00b7 ' + boxKurz(2) : ''));
        } else if (lage === 'service') {
          const offen = [];
          if (tankZweiStand() < 100 - 0.05) offen.push('tankt');
          if (schadenVon(2) > 0.05) offen.push('repariert');
          if (boxZwei.reifenS > 0 && !boxZwei.reifenFertig) offen.push('Reifenwechsel');
          meldungen.push(boxZweiFertig() ? boxFertigZeile(2) : 'P2 Boxenstopp: ' + (offen.join(', ') || 'Standzeit laeuft'));
        }
      }
      if (drei && z3.box.lage !== 'aus') meldungen.push(boxZeileZ(z3));
      if (vier && z4.box.lage !== 'aus') meldungen.push(boxZeileZ(z4));
      if (meldungen.length) {
        fuss.textContent = meldungen.join(' \u00b7 ');
      } else if (!zweiSpieler) {
        fuss.textContent = 'Der 2-Spieler-Modus ist aus \u2013 rechts steht nichts.';
      } else if (!car2 && !drei && !vier) {
        fuss.textContent = 'In der Garage einem Auto die Rolle "Spieler 2" geben.';
      } else {
        fuss.textContent = (drei || vier) ? 'Boxenstopp: jede Spalte f\u00fcr ihr Auto.'
          : 'Boxenstopp: links f\u00fcr Auto 1, rechts f\u00fcr Auto 2.';
      }
    }
    // BESTELLT: "Entferne in der 2-Spieler-Ansicht den Boxenstopp-Button und fuege
    // stattdessen die Vorschaubilder fuer die naechsten Reifen und Menge Tankfuellung ein
    // (Tasten sollten jeweils auch funktionieren)." Der Stopp selbst kommt weiter ueber die
    // Boxentaste des jeweiligen Pads.
    const wahlZeigen = (pre, st) => {
      if (!st || !$(pre + '-tyre-next')) return;
      $(pre + '-tyre-next').textContent = st.mixName;
      $(pre + '-tyre-ring').style.borderColor = st.mixFarbe;
      $(pre + '-act-tyre').classList.toggle('warn', !!st.mixWarnung);
      $(pre + '-fuel-next').textContent = st.tankWort;
    };
    if (typeof pitKachelStand === 'function') wahlZeigen('vgl1', pitKachelStand());
    if (typeof pitKachelStand2 === 'function') wahlZeigen('vgl2', pitKachelStand2());
    if (drei && typeof pitKachelStandVon === 'function') wahlZeigen('vgl3', pitKachelStandVon(z3));
    if (vier && typeof pitKachelStandVon === 'function') wahlZeigen('vgl4', pitKachelStandVon(z4));
    ['vgl2-act-tyre', 'vgl2-act-fuel'].forEach((id) => {
      if ($(id)) $(id).disabled = !zweiSpieler || !car2;
    });
    // BESTELLT: "Spieler 1 und Spieler 2 sollen verschiedene Motorsounds haben duerfen."
    // Zwei Knoepfe statt einem - je einer zeigt SEIN EIGENES Auswahlfeld an.
    const ton1 = $('vgl1-act-sound-txt');
    if (ton1) {
      const sel1 = $('sound-profile');
      const opt1 = sel1 ? sel1.options[sel1.selectedIndex] : null;
      ton1.textContent = opt1 ? motorNamen(opt1) : 'Motor';
    }
    const ton = $('vgl-act-sound-txt');
    if (ton) {
      const sel2 = $('sound-profile-2');
      const opt = sel2 ? sel2.options[sel2.selectedIndex] : null;
      ton.textContent = opt ? motorNamen(opt) : 'Motor';
    }
    const ton3 = $('vgl3-act-sound-txt');
    if (ton3 && drei) {
      const sel3 = $('sound-profile-3');
      const opt3 = sel3 ? sel3.options[sel3.selectedIndex] : null;
      ton3.textContent = opt3 ? motorNamen(opt3) : 'Motor';
    }
    const ton4 = $('vgl4-act-sound-txt');
    if (ton4 && vier) {
      const sel4 = $('sound-profile-4');
      const opt4 = sel4 ? sel4.options[sel4.selectedIndex] : null;
      ton4.textContent = opt4 ? motorNamen(opt4) : 'Motor';
    }
  }

  // Die vier Wahlkacheln: Auto 1 ueber DIESELBEN Funktionen wie LB/RB, Auto 2 ueber seine.
  // Defensiv gerufen: 70-race.js wird SPAETER gebaut. Zur Laufzeit sind die Funktionen da.
  [['vgl1-act-tyre', () => pitMischungWeiter()],
   ['vgl1-act-fuel', () => pitVorwahlSchalten('refuel')],
   ['vgl2-act-tyre', () => pitMischungWeiter2()],
   ['vgl2-act-fuel', () => tankZiel2Weiter()],
   ['vgl3-act-tyre', () => pitMischungWeiterVon(zusatzPlatz(3))],
   ['vgl3-act-fuel', () => tankZielWeiterVon(zusatzPlatz(3))],
   ['vgl4-act-tyre', () => pitMischungWeiterVon(zusatzPlatz(4))],
   ['vgl4-act-fuel', () => tankZielWeiterVon(zusatzPlatz(4))]].forEach(([id, fn]) => {
    if ($(id)) $(id).addEventListener('click', () => { fn(); p2ScreenRender(); });
  });
  // Die zwei Knoepfe fuer Auto 1 leiten auf die vorhandenen weiter, statt ihre Wirkung zu
  // verdoppeln: ein zweiter Weg in den Boxenstopp waere ein zweiter Ort, an dem die
  // Vorwahl entsteht - und die Vorwahl gibt es genau einmal, auf dem Boxenschirm.
  // BESTELLT: eigener Motor-Knopf fuer Auto 1 auf dem Vergleichsschirm, neben dem fuer
  // Auto 2 - genau wie die zwei Boxenstopp-Knoepfe. Leitet weiter wie beim Boxenstopp-
  // Knopf: derselbe Klick-Ort (links/rechts) geht an #race-act-sound, damit es EINEN Weg
  // durch Auto 1s Motorliste gibt statt die Zaehllogik zweimal zu pflegen.
  if ($('vgl1-act-sound')) {
    $('vgl1-act-sound').addEventListener('click', (e) => {
      const q = $('race-act-sound');
      if (!q) return;
      const r = e.currentTarget.getBoundingClientRect();
      const links = (e.clientX - r.left) < r.width / 2;
      const ev = new MouseEvent('click', { bubbles: true, clientX:
        links ? q.getBoundingClientRect().left + 4
              : q.getBoundingClientRect().right - 4 });
      q.dispatchEvent(ev);
      p2ScreenRender();
    });
  }
  // BESTELLT: "Spieler 1 und Spieler 2 sollen verschiedene Motorsounds haben duerfen."
  // Auto 1 hat seine Auswahl schon (#sound-profile, Kachel "Ton"/"Motorwerkstatt") -
  // Auto 2 braucht eine EIGENE, ohne die Motorliste ein zweites Mal von Hand im Markup zu
  // pflegen (drei Orte fuer eine Liste sind schon zwei zu viel, siehe 95-selftest.js).
  // Ein Klon von #sound-profile ist deshalb die ganze Datenhaltung: unsichtbar im DOM,
  // aber mit denselben <option>-Eintraegen und derselben Vorgabe wie Auto 1s Regler, bis
  // der Nutzer hier zum ersten Mal etwas anderes waehlt.
  for (const id of ['sound-profile-2', 'sound-profile-3', 'sound-profile-4']) {
    if ($('sound-profile') && $(id) && !$(id).options.length) {
      $(id).innerHTML = $('sound-profile').innerHTML;
      $(id).value = $('sound-profile').value;
    }
  }
  if ($('vgl-act-sound')) {
    $('vgl-act-sound').addEventListener('click', (e) => vglMotorBlaettern(e, 2));
  }
  if ($('vgl3-act-sound')) {
    $('vgl3-act-sound').addEventListener('click', (e) => vglMotorBlaettern(e, 3));
  }
  if ($('vgl4-act-sound')) {
    $('vgl4-act-sound').addEventListener('click', (e) => vglMotorBlaettern(e, 4));
  }
  function vglMotorBlaettern(e, nr) {
    {
      // Dieselbe Bedienung wie beim Hauptschirm-Knopf (#race-act-sound): linke Haelfte
      // zurueck, rechte vor - aber auf der EIGENEN Liste des Autos, nicht auf Auto 1s.
      const sel = $('sound-profile-' + nr);
      if (!sel) return;
      const brauchbar = Array.prototype.filter.call(sel.options, o => !o.disabled && !o.hidden);
      if (!brauchbar.length) return;
      const kasten = e.currentTarget.getBoundingClientRect();
      const hatOrt = typeof e.clientX === 'number' && (e.clientX > 0 || e.clientY > 0);
      const richtung = (hatOrt && e.clientX < kasten.left + kasten.width / 2) ? -1 : 1;
      const jetzt = brauchbar.findIndex(o => o.value === sel.value);
      const n = brauchbar.length;
      const naechste = brauchbar[(((jetzt + richtung) % n) + n) % n];
      sel.value = naechste.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      p2ScreenRender();
      showHudToast('AUTO ' + nr + ': ' + motorNamen(naechste).toUpperCase());
    }
  }
  // setzen. 80 ms, dann zurueck: eine Anzeige mit Masse setzt sich kurz, ein Textfeld nicht.
  //
  // DER VERGLEICH IST DER GANZE PUNKT. Der Schirm wird jeden Takt neu geschrieben; ohne ihn
  // bekaeme jede Ziffer in jedem Frame die Klasse und zuckte dauernd. Ein MutationObserver
  // haette dasselbe Problem gehabt: textContent auf denselben Wert zu setzen ersetzt den
  // Textknoten trotzdem und feuert.
  //
  // Und NICHT am Tacho. Der aendert sich jeden Takt - dort ist der Versatz ein Dauerzittern
  // und keine Rueckmeldung. Verwendet wird sie fuer die Werte, die SPRINGEN: Gang,
  // Rundenzahl, Rundenzeiten.
  // Letzte und beste Runde einer Spalte des Vergleichsschirms. `runden`: [{ms}] oder [ms].
  function vglZeiten(pre, runden) {
    const ms = (runden || []).map((l) => (typeof l === 'number' ? l : l && l.ms)).filter((x) => x > 0);
    schreibeWert($(pre + '-letzte'), ms.length ? formatLapTime(ms[ms.length - 1]) : '\u2013');
    schreibeWert($(pre + '-beste'), ms.length ? formatLapTime(Math.min.apply(null, ms)) : '\u2013');
  }
  // ohneVersatz = true: nur der Text (fuer laufend wechselnde Werte).
  //
  // Latenz (WIP): Hier stand `classList.remove; void el.offsetWidth; classList.add` - ein ERZWUNGENES
  // LAYOUT je geaendertem Wert, und das im Herzschlag (cockpitNachSenden). Mit 2 Spielern malt der
  // Beide-Schirm je 90 ms bis zu zwanzig Werte: gemessen (CPU 4x) 42 % des Herzschlags in schreibeWert,
  // und 15-25 % der Sendetakte fielen aus. Jetzt die Web-Animations-API: sie startet bei jedem Aufruf
  // neu und braucht kein Layout. Rueckfall ohne el.animate: Klasse im naechsten Bild neu setzen.
  const WERT_VERSATZ = [{ transform: 'translateY(1px)' }, { transform: 'translateY(0)' }];
  const WERT_VERSATZ_OPT = { duration: 80, easing: 'ease-out' };
  function schreibeWert(el, txt, ohneVersatz) {
    if (!el) return;
    const neu = String(txt);
    if (el.textContent === neu) return;
    el.textContent = neu;
    if (ohneVersatz) return;
    if (typeof el.animate === 'function') {
      try { el.animate(WERT_VERSATZ, WERT_VERSATZ_OPT); return; } catch (e) { /* Rueckfall unten */ }
    }
    el.classList.remove('gt3-tick');
    requestAnimationFrame(() => el.classList.add('gt3-tick'));
  }

  // ---- DIE SCHALTLICHTER, EINE WAHRHEIT FUER JEDE LEISTE ------------------------------
  //
  // Herausgeloest, weil es seit v0.6.56 ZWEI Leisten gibt: die grosse im Cockpit und je
  // eine je Auto auf dem Vergleichsschirm. Zwei Kopien dieser Farbregel waeren zwei Orte,
  // an denen jemand die blauen Lampen verschiebt.
  //
  // Gruen, dann rot, dann BLAU fuer die letzten zwei. Das blaue Paar UEBER dem roten und
  // nicht darunter ist das, was echte GT3-Lenkraeder benutzen, und es macht den Streifen
  // lesbar, ohne Lampen zu zaehlen.
  function schaltLampen(host, frac, amBegrenzer) {
    if (!host) return;
    const lamps = host.children;
    const n = lamps.length;
    const f = Math.max(0, Math.min(1, frac || 0));
    for (let i = 0; i < n; i++) {
      const lit = f >= (i + 1) / n;
      let col = '#12161f';
      if (lit) {
        if (i >= n - 2) col = '#3d8bff';
        else if (i >= n - 5) col = '#ff3b3b';
        else col = '#2ee06a';
      }
      lamps[i].style.background = col;
      lamps[i].style.boxShadow = lit
        ? 'inset 0 0 0 1px rgba(255,255,255,.25), 0 0 6px ' + col
        : 'inset 0 0 0 1px #262e3d';
    }
    // On the limiter the whole strip flashes blue, which no steady pattern can be mistaken
    // for.
    if (amBegrenzer && Math.floor(rennZeitJetzt() / 90) % 2 === 0) {
      for (let i = 0; i < n; i++) {
        lamps[i].style.background = '#3d8bff';
        lamps[i].style.boxShadow = '0 0 8px #3d8bff';
      }
    }
  }

  // out ist HERAUS, und zwar weil es nicht benutzt wurde: die Anzeige liest alles aus dem
  // Zustand st, und die Ausgaben des Modells (motorPWM, servoAngle, Lichter) gehen an das
  // Auto und nicht auf den Schirm. Ein Parameter, den der Aufrufer uebergibt und der Rumpf
  // nicht anfasst, liest sich wie eine Zusage.
  function updateRaceScreen(st) {
    const gearEl = $('race-gear');
    if (!gearEl) return;
    // Zahl und Kennzeichnung getrennt, weil die Zahl mittig bleiben muss. textContent auf
    // den Knopf zu schreiben wuerde beide Kindknoten loeschen.
    const nEl = $('race-gear-n');
    if (nEl) schreibeWert(nEl, gearLabel(st));
    else schreibeWert(gearEl, gearLabel(st));
    const mEl = $('race-gear-m');
    if (mEl) mEl.textContent = physEngine.config.autoShift ? '' : 'M';
    // DIESELBE ZAHL, DIE DER TON BEKOMMT. Die Begruendung steht bei motorDrehzahl() in
    // 80-sound.js: die Physik rechnet fuer alle Motoren von 1500 bis 9000, das Vorbild
    // dreht aber bis 5000 (Blazer) oder 12500 (Formel 1). Zwei Zahlen fuer dieselbe Sache
    // waeren eine Anzeige, die dem Ton widerspricht.
    $('race-rpm').textContent = Math.round(motorDrehzahl(st));
    // Shown as the real-world equivalent, at the cars' actual 1:50 scale. This comment used
    // to argue the opposite - "the scale is NOT 1/50" - on the grounds that the acceleration
    // and braking models were calibrated against a GT3 topping out at 285 km/h, so the factor
    // had to be 285/4. That reasoning had it backwards: it derived the scale from a chosen
    // top speed instead of deriving the top speed from the known scale. The cars are 1:50,
    // the measured ground speed at full throttle is about 5.9 km/h, so the dash reads
    // 5.9 x 50 = 295 km/h flat out. See the derivation at REAL_SCALE.
    $('race-speed').textContent = Math.round(Math.abs(st.speedKmh) * TACHO_SCALE);

    // Shift LEDs. Green, then red, then BLUE for the last two. The blue pair above red,
    // not below it, is what real GT3 wheels use for "shift now", and it makes the strip
    // readable without counting lamps.
    const frac = Math.max(0, Math.min(1, anzRpmFrac(st)));
    schaltLampen($('race-shift'), frac, st.onLimiter);

    // ABS is a real flag in the model, so it earns a cell. Traction control does not exist
    // in this drivetrain and therefore gets no cell, rather than a permanent zero.
    $('race-abs').classList.toggle('active', st.absActive);

    // DERBY-COCKPIT (v0.8.126): blendet die Seitenteile aus und malt die Health-Balken,
    // sobald ein Demolition-Derby laeuft. Defensiv gerufen, weil die Funktion in der
    // spaeteren 70-race.js steht.
    if (typeof derbyCockpitMalen === 'function') derbyCockpitMalen();

    // Headlight tell-tale. Reads the real state rather than sniffing the lamp's CSS
    // colour: there are two different "off" colours in this file (#3a4a6b and #444), so a
    // colour comparison silently matched the wrong one and the indicator never went out.
    // raceLampHead is whatever resolveLights() settled on, so a flash, the damage
    // flicker and the empty-tank blink all show up here too.
    $('race-light').classList.toggle('on', !!raceLampHead);

    $('race-fuel').textContent = fuelLiters(fuel) + ' l';
    // BESTELLT: "balken für tank und schaden breiter und vertikal (oben = voll)."
    // .gt3-bar-v verankert die Fuellung unten (align-items:flex-end), height statt
    // width laesst sie also nach OBEN wachsen.
    $('race-fuel-bar').style.height = Math.max(0, fuel) + '%';
    $('race-fuel-bar').style.background = fuel < 20 ? '#ffb02e' : '#2ee06a';
    // Condition, not damage: full green at the start, and every crash takes a piece out.
    // A bar that GROWS as things get worse reads backwards at a glance. Every other bar on
    // this dash empties when something runs out, and this one now behaves the same way.
    // Internally `damage` still counts upward from 0; only the presentation is inverted, so
    // no crash, repair or pit-stop arithmetic had to be touched.
    const health = Math.max(0, Math.min(100, 100 - damage));
    $('race-dmg').textContent = Math.round(health) + '%';
    $('race-dmg-bar').style.height = health + '%';
    $('race-dmg-bar').style.background = health <= 20 ? '#ff5252'
                                       : (health <= 55 ? '#ffb02e' : '#2ee06a');
    // BESTELLT: "f\u00fcr batterie ebenfalls balken machen" - vorher stand hier nur die
    // Prozentzahl. null heisst "noch kein Dashboard-Byte gelesen" (siehe dashBattery in
    // 60-track.js), der Balken bleibt dann leer statt eine falsche Zahl zu zeigen.
    const battPct = dashBattery === null ? null : batteryPercent(dashBattery);
    $('race-batt').textContent = akkuAnzeige(dashBattery, false);
    $('race-batt-bar').style.height = (battPct === null ? 0 : battPct) + '%';
    $('race-batt-bar').style.background = battPct !== null && battPct < 20 ? '#ffb02e' : '#2ee06a';

    const live = !!(device && device.gatt && device.gatt.connected);
    // race-conn und race-track sassen in der entfernten Kachel "Strecke". Der
    // Weather icon plus the fitted tyres. The tyres matter more than the weather here:
    // they are what tells you whether the pit stop is still outstanding.
    const wet = weather === 'rain';
    $('race-wx-sun').style.display = wet ? 'none' : '';
    $('race-wx-rain').style.display = wet ? '' : 'none';
    $('race-wx-rain').style.color = wet ? '#5aa9ff' : '';
    // Das Zeichen fuer "wechselhaft". Siehe wxZeichenSetzen() - es steht als eigene
    // Funktion, weil die Wetterkachel es beim Klick SOFORT braucht und nicht erst im
    // naechsten Fahrtakt.
    wxZeichenSetzen();
    // G plot. Red is the simulation, green the car's own raw motion bytes — the two are
    // scaled independently on purpose: the real numbers are far noisier and much larger
    // relative to their range, so a shared scale would push one of them off the dial.
    const R = 42;
    $('race-g-sim').setAttribute('cx', (50 + Math.max(-1, Math.min(1, gLatAnzeige(st))) * R).toFixed(1));
    $('race-g-sim').setAttribute('cy', (50 + Math.max(-1, Math.min(1, -st.gLong)) * R).toFixed(1));

    // Das Einspurmodell in zwei Zahlen. Beide sind Instrument.
    //
    // Die AUSNUTZUNG traegt den Vorbehalt, den die Messung ergeben hat: der Lenkbereich der
    // App geht bis 45 Grad und gehoert damit zu einem Modellauto, die angezeigten Tempi
    // gehoeren zu einem echten. Gemessen sind 4 Grad bei 120 km/h ein Radius von 36 Metern
    // und damit 3,1 g - richtig gerechnet und fuer ein echtes Auto unmoeglich. Ueber 100
    // Prozent steht deshalb ein Groesserzeichen: die Anzeige sagt dann "so faehrt kein Auto
    // durch diese Kurve" und tut nicht so, als waere es eine feine Abstufung.
    const yawEl = $('race-yaw');
    if (yawEl) {
      if (!(physEngine.config.yawModelEffect > 0)) {
        yawEl.textContent = t('aus');
      } else {
        // GIERRATE gegen ihren STATIONAEREN Wert und nicht die Ausnutzung.
        //
        // Die Ausnutzung stand hier und war gefahren gemessen dauerhaft ueber 100 Prozent -
        // eine Anzeige am Anschlag sagt nichts. Der Grund ist der Skalenwiderspruch der App
        // (Lenkbereich vom Modellauto, Tempi vom echten), und er laesst sich nicht wegrechnen.
        //
        // Ein VERHAELTNIS zweier Modellgroessen ist davon unberuehrt: 100 Prozent heisst
        // eingeschwungen, mehr heisst "dreht noch ein", weniger heisst "schiebt". Genau das
        // hat der Bauplan versprochen, und es ist die eine Aussage, die hier skalenfrei ist.
        const grad = Math.abs(st.yawRate * 180 / Math.PI);
        const soll = Math.abs(st.yawSteady);
        const anteil = soll > 0.02 ? Math.round(100 * Math.abs(st.yawRate) / soll) : null;
        // Im Pacejka-Modus dazu, WAS gerade passiert - das ist dort die eigentliche Aussage.
        const pac = physEngine.config.pacejka
          ? (st.pacZustand === 'ueber' ? ' · ' + t('Übersteuern')
            : st.pacZustand === 'unter' ? ' · ' + t('Untersteuern') : '') : '';
        yawEl.textContent = grad.toFixed(0) + '°/s'
          + (anteil === null ? '' : ' · ' + Math.min(999, anteil) + '%') + pac;
      }
    }
    const gx = Math.max(-1, Math.min(1, gyroRaw.x / gyroRaw.span));
    const gy = Math.max(-1, Math.min(1, gyroRaw.y / gyroRaw.span));
    $('race-g-real').setAttribute('cx', (50 + gx * R).toFixed(1));
    $('race-g-real').setAttribute('cy', (50 + gy * R).toFixed(1));

    // ---- Reifen und Bremsscheiben: vier echte Werte --------------------------------
    //
    // Bis v0.5 zeigten vier Felder ZWEI Werte (links/rechts verklebt) und vier Ringe ZWEI
    // Temperaturen (vorn/hinten verklebt). Das passte zum Modell. Seit der
    // Vierradverlagerung fuehrt es vier Radlasten, vier Reifentemperaturen, vier
    // Verschleisswerte und vier Scheibentemperaturen - also zeigt die Anzeige vier.
    //
    // DIE REIHENFOLGE STEHT AN EINER STELLE: das Modell fuehrt [vorne links, vorne rechts,
    // hinten links, hinten rechts], und dieses Feld hier in derselben. Eine zweite Zuordnung
    // irgendwo waere die Gelegenheit, links und rechts zu tauschen - und ein vertauschtes Rad
    // in einer Anzeige, die plausibel aussieht, findet man erst beim dritten Rennen.
    {
      const cfgT = physEngine.config;
      const aus = cfgT.tyreEffect === 0;
      // Der Fading-Schalter gilt fuer die WIRKUNG und NICHT fuer die Anzeige, und deshalb
      // steht hier keine Abfrage mehr auf ihn. Die Scheibentemperatur wird immer gerechnet
      // (brakeHeatRate * Math.max(1, brakeFadeEffect), also auch bei 0), und sie immer zu
      // zeigen ist die ehrlichere Aufteilung: mit abgeschaltetem Fading sind die Scheiben ein
      // Instrument ohne Folgen - man sieht sie gluehen und der Bremsweg bleibt gleich. Das
      // ist etwas anderes als abgeschaltet.
      //
      // Vorher hing die Farbe am Schalter, und die Pro-Abstimmung schaltet ihn aus: die
      // Scheiben blieben grau, obwohl die Physik lief. Gemeldet als "beim Bremsen von 150
      // auf 0 passiert nichts mit den Bremsscheiben" - und die Ursache war ein Schalter, der
      // zwei Dinge bedeutete.
      const REIFEN = ['race-tyre-fl', 'race-tyre-fr', 'race-tyre-rl', 'race-tyre-rr'];
      const SCHEIBEN = ['race-disc-fl', 'race-disc-fr', 'race-disc-rl', 'race-disc-rr'];

      // Die Reifenfarbe steht seit v0.5.18 als eigene Funktion weiter unten: der Boxenschirm
      // zeichnet dieselben vier Reifen ein zweites Mal, und zwei Kopien derselben Rechnung
      // waeren zwei Orte, an denen die Skala auseinanderlaeuft.

      // SCHEIBENFARBE, auf die gemessenen Temperaturen gelegt und nicht geraten.
      //
      // Die alte Skala spreizte den kalten Bereich ueber 275 Grad. Eine gefahrene Bremsung
      // aus 150 km/h erreicht aber nur 70 Grad, drei erreichen 176 - der ganze Vorgang
      // spielte sich in den ersten 15 bis 55 Prozent der Skala ab, wo sie fast nichts tut.
      // Gemeldet als "beim Bremsen von 150 auf 0 passiert nichts mit den Bremsscheiben", und
      // gemessen war es rgb(44,71,74) gegen rgb(42,51,70) kalt: die Farbe AENDERTE sich, nur
      // nicht sichtbar. Das ist derselbe Fehler wie keine Aenderung.
      //
      // Die Abschnitte, jeder aus einer Messung:
      //   25 bis 200 Grad   normales Fahren, eine bis drei Bremsungen  -> dunkelblau nach gruen
      //   200 bis 520 Grad  harter Renneinsatz, drei aus 250 km/h      -> gruen nach orange
      //   ab 520 Grad       hier setzt das Fading ein                  -> orange nach rot
      //   780 Grad          Fading voll                               -> volles rot
      // Damit sagt die Farbe etwas: rot heisst "die Bremse laesst nach", und ab 520 ist das
      // auch wahr.
      const scheibenFarbe = (T) => {
        const mischen = (a, b, x) => 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * x) + ', '
          + Math.round(a[1] + (b[1] - a[1]) * x) + ', '
          + Math.round(a[2] + (b[2] - a[2]) * x) + ')';
        const KALT = [42, 51, 70], WARM = [62, 209, 106];
        const HEISS = [255, 168, 62], ROT = [255, 48, 32];
        const start = cfgT.brakeFadeStartC, voll = cfgT.brakeFadeFullC;
        if (T >= start) {
          return mischen(HEISS, ROT,
            Math.min(1, (T - start) / Math.max(1, voll - start)));
        }
        if (T >= 200) return mischen(WARM, HEISS, (T - 200) / Math.max(1, start - 200));
        const u = cfgT.brakeAmbientC;
        return mischen(KALT, WARM, Math.max(0, (T - u) / Math.max(1, 200 - u)));
      };

      // Welches Rad gerade abgebaut ist. Beim Boxenstopp laeuft der Schrauberton ueber die
      // ganze Wechseldauer und man hoert darin vier Ansaetze - also zeigt die Anzeige vier
      // Ausfaelle, einen je Rad. Ohne das sieht man vier Toene und keine Bewegung.
      const abListe = typeof pitWheelsOff === 'function' ? pitWheelsOff() : [];
      for (let i = 0; i < 4; i++) {
        const el = $(REIFEN[i]);
        if (el && el.firstChild) {
          const ab = abListe.includes(i);
          el.classList.toggle('t4-ab', ab);
          const w = aus ? 0 : (st.tyreWear4 ? st.tyreWear4[i] : st.tyreWear);
          // Abgebaut heisst leer: es ist kein Reifen da, dessen Profil man zeigen koennte.
          const rest = ab ? 0 : Math.max(0, Math.min(100, 100 - w * 100));
          el.firstChild.style.height = rest + '%';
          el.firstChild.style.background =
            reifenFarbe(st.tyreTemp4 ? st.tyreTemp4[i] : st.tyreTempC);
        }
        const sc = $(SCHEIBEN[i]);
        if (sc) {
          sc.style.background =
            scheibenFarbe(st.brakeTemp4 ? st.brakeTemp4[i]
                                        : (i < 2 ? st.brakeTempF : st.brakeTempR));
        }
      }

      // Eine Zeile fuer beides, und sie nennt den BEREICH statt eines Mittelwerts: bei vier
      // verschiedenen Werten ist der Mittelwert die eine Zahl, die kein Rad hat. Das
      // heisseste Rad und der staerkste Verschleiss sind die Zahlen, auf die man reagiert.
      const tt = $('race-tyre-temp');
      if (tt) {
        if (aus) {
          tt.textContent = 'aus';
        } else {
          const t4 = st.tyreTemp4 || [st.tyreTempC];
          const w4 = st.tyreWear4 || [st.tyreWear];
          const b4 = st.brakeTemp4 || [st.brakeTempF, st.brakeTempR];
          const heiss = Math.round(Math.max.apply(null, t4));
          const kalt = Math.round(Math.min.apply(null, t4));
          const ab = Math.round(Math.max.apply(null, w4) * 100);
          const bmax = Math.round(Math.max.apply(null, b4));
          tt.textContent = (kalt === heiss ? heiss + '\u00b0' : kalt + '\u2013' + heiss + '\u00b0')
            + ' ' + ab + '%' + ' \u00b7 ' + bmax + '\u00b0';
        }
      }
    }

    // Abgeschaltete Simulationen kennzeichnen. Hier und nicht in den Umschaltfunktionen:
    // die Regler lassen sich auch in den Optionen bewegen, und dann muesste die Kachel dort
    // ebenfalls nachgezogen werden. Ein Ort, der jeden Takt aus dem Zustand liest, kann
    // nicht auseinanderlaufen.
    const tankAus = fuelDrainPerSec <= 0;
    const schadenAus = !crashDetectionEnabled;
    // ALLE Treffer und nicht der erste: seit v0.5.18 tragen die Zeilen des Boxenschirms
    // dieselben data-pit-Werte, und ein einzahliges querySelector haette dort nie sim-off
    // gesetzt - die Kachel im Streifen waere grau gewesen, die Zeile daneben nicht.
    // Latenz (WIP): die Listen einmal suchen statt bei jedem Malen das ganze Dokument (rund 11000
    // Knoten) zu durchsuchen - neu nur, wenn ein Element nicht mehr im Dokument steht.
    for (const el of pitKachelnVon('refuel')) el.classList.toggle('sim-off', tankAus);
    for (const el of pitKachelnVon('repair')) el.classList.toggle('sim-off', schadenAus);
    const reifenKachel = $('race-tyre-box');
    if (reifenKachel) reifenKachel.classList.toggle('sim-off',
      physEngine.config.tyreEffect <= 0);

    // ---- DIE ZWEI GROESSEN AUF DEM STEUERKREUZ: REIFENWAHL UND TANKMENGE --------
    //
    // Die Kachel zeigt, was das Kreuz verstellt, und nichts anderes - derselbe Satz wie
    // vorher, nur sind es jetzt andere zwei Groessen. Bremsbalance und Lenkansprechen
    // standen hier bis v0.6.13; beide sind an ihren Reglern in den Optionen geblieben.
    //
    // EINE Abfrage ueber die Dateigrenze: pitKachelStand() steht in 70-race.js und liefert
    // alles Gebrauchte auf einmal. Fuenf einzelne Zugriffe waeren fuenf Stellen, an denen
    // jemand eine vergisst - und die Funktion ist zur Laufzeit da, auch wenn sie in einer
    // spaeteren Datei steht (Funktionsdeklarationen werden hochgezogen).
    if (typeof pitKachelStand === 'function') {
      const ps = pitKachelStand();
      const tn = $('race-pit-tyre');
      if (tn) tn.textContent = ps.mixName;
      const ring = $('race-pit-tyre-ring');
      if (ring) ring.setAttribute('stroke', ps.mixFarbe);
      const rillen = $('race-pit-tyre-rillen');
      if (rillen) rillen.style.display = ps.mixRegen ? '' : 'none';
      const trow = $('race-pit-tyre-row');
      if (trow) trow.classList.toggle('wx-warn', ps.mixWarnung);
      const fn = $('race-pit-fuel');
      if (fn) fn.textContent = ps.tankWort;
      const frow = $('race-pit-fuel-row');
      // "nein" ist kein Fehler, sondern eine Wahl - deshalb keine Warnfarbe, nur gedimmt.
      if (frow) frow.classList.toggle('aus', !ps.tankAn);
    }

    // Pit banner replaces the shift bar while the pit lane is active — impossible to miss,
    // which the old small field was not.
    // The banner has its own full-width row at the bottom now, so it no longer has to hide
    // the shift lights to be seen: losing the rev display on entering the pit lane was a
    // bad trade for a warning.
    const pit = $('gt3-pit');
    // v2.1.60: Auch im Haupt-Cockpit aktive Pit-Limiter / Boxenstopps der Spieler 2..4 anzeigen.
    const extraPit = (typeof zweiSpieler !== 'undefined' && zweiSpieler && typeof zusatzAktiv === 'function')
      ? zusatzAktiv().filter((z) => z && z.box && z.box.lage !== 'aus').map((z) => {
        if (z.box.lage === 'angefordert') {
          const kmh = Math.round((typeof boxDeckelVon === 'function' ? boxDeckelVon(z) : PIT_SPEED_FACTOR) * z.motor.config.topSpeedKmh * TACHO_SCALE);
          return 'P' + z.nr + ' PIT LIMITER \u00b7 ' + kmh + ' KM/H' + (typeof boxKurz === 'function' && boxKurz(z.nr) ? ' \u00b7 ' + boxKurz(z.nr) : '');
        }
        return 'P' + z.nr + (z.box.fertig ? ' ' + t('FERTIG \u00b7 LOS!') : ' PIT STOP ' + z.box.standS.toFixed(1) + 's');
      }) : [];
    if (pitState === 'off' && !extraPit.length) {
      pit.classList.remove('on');
    } else {
      pit.classList.add('on');
      const p1Txt = pitState === 'off' ? '' : (pitState === 'limited'
        ? (extraPit.length ? 'P1 ' : '') + 'PIT LIMITER ENGAGED \u00b7 '
          + Math.round((typeof limitPit === 'number' && limitPit < 1 ? limitPit : PIT_SPEED_FACTOR) * physEngine.config.topSpeedKmh * TACHO_SCALE) + ' KM/H'
          + (boxKurz(1) ? ' \u00b7 ' + boxKurz(1) : '')
        : (pitSpielAktiv()
          ? 'PIT GAME \u00b7 ' + pitSpielRest().toFixed(1) + 's \u00b7 \u2713 ' + pitSpiel.treffer
            + '/' + PIT_SPIEL_ANZAHL
          : (extraPit.length ? 'P1 ' : '') + 'PIT STOP \u00b7 ' + ((rennZeitJetzt() - (pitServiceStart || rennZeitJetzt())) / 1000).toFixed(1) + 's'
          + ' \u00b7 TANK +' + fuelLiters(pitFuelGained) + 'l'
          + ' \u00b7 REP +' + Math.round(pitDamageRepaired) + '%'));
      $('race-pit-text').textContent = (p1Txt ? [p1Txt] : []).concat(extraPit).join('  |  ');
    }

    if (raceState === 'finished' && racePartialMs !== null) {
      // Nach dem Ende steht hier die abgebrochene Runde, mit Klammer als Zeichen dafuer,
      // dass sie nicht zaehlt.
      $('race-lap-now').textContent = '(' + formatLapTime(racePartialMs) + ')';
      return;
    }
    $('race-lap-now').textContent = raceLapStart !== null
      ? formatLapTime(rennZeitJetzt() - raceLapStart)
      : (dashLapStart !== null ? formatLapTime(rennZeitJetzt() - dashLapStart) : '\u2013');
    const laps = raceLapTimes.length ? raceLapTimes : dashLapTimes.map((ms, i) => ({ lap: i + 1, ms }));
    const best = laps.length ? Math.min(...laps.map(l => l.ms)) : null;
    schreibeWert($('race-lap-best'), best === null ? '\u2013' : formatLapTime(best));
    // Mode and remaining time/laps belong on the dash: that is where they are read.
    const modeEl = $('race-clock');
    if (modeEl && raceState !== 'racing') {
      modeEl.textContent = raceState === 'finished' ? 'beendet' : RACE_MODES[raceMode].label;
    }
    schreibeWert($('race-lap-last'), laps.length
      ? formatLapTime(laps[laps.length - 1].ms) : '\u2013');
    // Das Ziel gehoert in dieselbe Kachel: "Runde 3" allein sagt nicht, ob noch 17 oder
    // noch 2 kommen. Bei Endurance und Qualifying ist das Ziel eine ZEIT, also steht dort
    // die verbleibende Zeit - eine Rundenzahl anzuschreiben, die es in diesem Modus nicht
    // gibt, waere eine erfundene Angabe.
    $('race-lap-count').textContent = raceMode === 'knockout'
      ? t('Leben') + ' ' + [knockoutLeben].concat(wertungsMitspieler().map((z) => z.koLeben)).join('/') + ' · ' + t('Geister') + ' ' + knockoutGeister
      : raceMode === 'derby'
        ? 'Health ' + Math.round(derbyHealth) + '% · Kills ' + derbyKills + ' · ' + t('Gegner') + ' ' + derbyGeisterZaehlen()
        : raceLapTarget(laps.length);
    const posEl = $('race-pos');
    if (posEl) {
      const p = raceCockpitPosition();
      posEl.hidden = !p;
      // v1.2.12 BESTELLT: "#X/Y format" statt P3/6.
      if (p) posEl.textContent = '#' + p.pos + '/' + p.von;
    }
    // Latenz (WIP): nur bei Aenderung neu bauen (vorher bei jedem Malen, alle 90 ms, ein innerHTML).
    const lapListe = $('race-lap-list');
    const zuletzt = laps.length ? laps[laps.length - 1] : null;
    const lapSig = laps.length + ':' + (laps.length ? laps[0].lap + '/' + laps[0].ms : '')
      + ':' + (zuletzt ? zuletzt.lap + '/' + zuletzt.ms : '') + ':' + best;
    if (lapListe && lapListe.dataset.sig !== lapSig) {
      lapListe.dataset.sig = lapSig;
      lapListe.innerHTML = laps.slice().reverse().slice(0, 10).map(l =>
        `<li><span>${l.lap}</span><span${l.ms === best ? ' class="gt3-ok"' : ''}>${formatLapTime(l.ms)}</span></li>`
      ).join('');
    }
    // v1.8.179: Live-Verbindungsanzeige im echten Cockpit (max. 1 Hz, ausserhalb von controlHeartbeat).
    if (typeof imHudBadgeUpdate === 'function') imHudBadgeUpdate();
    // v2.1.44 / v2.1.55: Touch-Schirm-Verfuegbarkeit live abgleichen & mittiges HUD aktuell halten.
    cockpitTouchSchirmSync();
    cockpitTouchHudMalen(st);
  }
  const pitKachelCache = {};
  function pitKachelnVon(art) {
    let l = pitKachelCache[art];
    if (!l || l.some((el) => !el.isConnected)) {
      l = pitKachelCache[art] = Array.from(document.querySelectorAll('[data-pit="' + art + '"]'));
    }
    return l;
  }

  // Hier standen sechs setTxt/setSty auf Elemente der entfernten alten Karte
  // (dash-gear, dash-speed, dash-rpm, dash-abs, dash-head, dash-brake). Alle geschuetzt
  // ueber setTxt/setSty, also harmlos - aber die Funktion sah aus, als zeichnete sie ein
  // Armaturenbrett, und das tut sie nicht: das macht updateRaceScreen().
  //
  // resolveLights() bleibt, und zwar nicht als Anzeige: es setzt lightBits und liefert
  // raceLampHead, die BEIDE ins gesendete Paket gehen.
  // Anzeige unter Optionen > System, nur wenn sie offen ist.
  setInterval(() => {
    const el = $('funk-rundlauf');
    if (!el || !el.offsetParent) return;
    const s = typeof funkStatistik === 'function' ? funkStatistik() : null;
    const wv = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1];
    // Schreibweg in der App (v0.9.2): OmegaBle (direkt, ohne Rundlauf) oder das Plugin.
    const ob = window.OMEGA_APP && window.OMEGA_BRUECKE && window.OMEGA_BRUECKE.omegaInfo
      ? window.OMEGA_BRUECKE.omegaInfo() : null;
    const z = ob && ob.zaehler;
    const weg = ob ? ' · ' + t('Weg') + ' ' + ob.weg + (ob.alt ? ' (' + t('alte APK') + ')' : '')
      + (ob.gesperrt ? ' (' + t('{n} Auto(s) fest auf Plugin').replace('{n}', ob.gesperrt) + ')' : '')
      + (z ? ' · ' + z.geschrieben + ' ' + t('geschrieben') + ', ' + z.wiederholt + ' ' + t('wiederholt') + ', ' + z.verworfen + ' ' + t('verworfen') : '') : '';
    // v0.10.4: In der App misst der Schreibwert nur JS (der Aufruf kehrt sofort zurueck) -
    // so gekennzeichnet. Dazu, was wirklich zaehlt: Brueckenzeit (APK), Takt des Herzschlags,
    // Gamepad direkt, Ausgabelatenz des Tons.
    const h = typeof herzStatistik === 'function' ? herzStatistik() : null;
    const takt = h ? ' · ' + t('Takt') + ' ' + Math.round(h.mittel) + '/' + Math.round(h.p95) + '/' + Math.round(h.max) + ' ms'
      + (h.ueber60 ? ' (' + Math.round(h.ueber60 * 100) + ' % > 60)' : '') + ', ' + t('Arbeit') + ' ' + h.arbeitP95.toFixed(1) + ' ms' : '';
    const br = z && typeof z.brueckeMittel === 'number' && z.brueckeMittel >= 0
      ? ' · ' + t('Brücke') + ' ' + z.brueckeMittel.toFixed(1) + '/' + z.brueckeMax + ' ms' : '';
    const ersetzt = z && z.ersetzt ? ', ' + z.ersetzt + ' ' + t('ersetzt') : '';
    const pn = typeof padNativInfo === 'function' ? padNativInfo() : null;
    const pad = pn ? ' · ' + t('Pad direkt') + ' ' + (pn.an ? t('an') : t('aus')) + (pn.zustellMs !== null ? ' (' + pn.zustellMs + ' ms)' : '') : '';
    const ton = (typeof audioCtx !== 'undefined' && audioCtx && typeof audioCtx.baseLatency === 'number')
      ? ' · ' + t('Ton') + ' +' + Math.round(((audioCtx.baseLatency || 0) + (audioCtx.outputLatency || 0)) * 1000) + ' ms' : '';
    const nurJs = ob ? ' (' + t('nur JS') + ')' : '';
    // v1.0.40: sagen, wenn ein Direktweg der APK fehlt (und warum, soweit bekannt).
    const fehlt = ob ? (ob.direkt ? '' : ' · ' + t('Direktweg fehlt') + (ob.neuVersucht ? ' (' + t('nach Neuladen') + ')' : ''))
      + (ob.pad ? '' : ' · ' + t('Pad direkt fehlt')) + (ob.direktFehler ? ' · ' + ob.direktFehler : '') : '';
    el.textContent = (s ? Math.round(s.mittel) + ' / ' + Math.round(s.p95) + ' ms' + nurJs + (s.haenger ? ' · ' + s.haenger + '× hing' : '')
      : t('noch keine Befehle')) + weg + fehlt + ersetzt + br + takt + pad + ton + (wv ? ' · WebView ' + wv : '');
  }, 1000);
  // ---- DIE EIGENE POSITION IM COCKPIT (v1.1.40) ---------------------------------------
  // BESTELLT: "Im Haupt-Cockpit-Screen oben links neben der Runde auch meine Position (bezogen auf das
  // Rennen, also bei Rundenrennen und Endurance nach Runde, bei Quali nach Zeit, bei den anderen Modi
  // nicht)." Rundenrennen und Endurance: dieselbe Reihenfolge wie die Rennuebersicht (ovDaten: Runden,
  // dann Gesamtzeit, dann Ort), damit Cockpit, Uebersicht und Ergebnis denselben Platz nennen.
  // Qualifying: die beste Runde, ohne Runde hinten (dort nach dem Ort). Gezaehlt wird Auto 1.
  // v1.2.12: Time Attack ebenso nach Bestzeit (gefragt: "Auch dort, nach Bestzeit").
  function raceCockpitPosition() {
    if (raceState !== 'racing' && raceState !== 'finished') return null;
    if (raceMode !== 'laps' && raceMode !== 'endurance' && raceMode !== 'qualifying' && raceMode !== 'bestzeit') return null;
    let reihe;
    if (raceMode === 'qualifying' || raceMode === 'bestzeit') {
      const ortVon = (c) => (typeof c.ort === 'number' ? c.ort : -Infinity);
      reihe = raceAllCars().map((c) => ({ rolle: c.role, beste: c.laps.length ? Math.min.apply(null, c.laps.map((l) => l.ms)) : Infinity, ort: ortVon(c) }))
        .sort((a, b) => (a.beste - b.beste) || (b.ort - a.ort));
    } else {
      reihe = typeof ovDaten === 'function' ? ovDaten() : [];
    }
    const i = reihe.findIndex((x) => x.rolle === 'player');
    return i < 0 || reihe.length < 1 ? null : { pos: i + 1, von: reihe.length };
  }
  // COCKPIT GEDROSSELT (v0.8.41): hoechstens alle COCKPIT_MAL_MS, nach dem Senden.
  const COCKPIT_MAL_MS = 90;
  let cockpitMalFaellig = false, cockpitGemaltAt = 0;
  function cockpitNachSenden() {
    if (!cockpitMalFaellig) return;
    const jetzt = performance.now();
    // v1.6.48: waehrend der virtuellen Fahrt liegt das Cockpit verdeckt unter dem 3D-Bild - nur alle 500 ms (Performance).
    if (jetzt - cockpitGemaltAt < (typeof vfAktiv === 'function' && vfAktiv() ? 500 : COCKPIT_MAL_MS)) return;
    cockpitGemaltAt = jetzt;
    cockpitMalFaellig = false;
    updateRaceScreen(physEngine.state);
    // v0.9.28: im Zwei-Spieler-Modus auch der Beide-Schirm HIER, direkt nach dem Senden -
    // der eigene 120-ms-Takt unten malte ihn zu beliebiger Zeit, auch kurz vor dem Paket.
    if (beideSchirmOffen()) p2ScreenRender();
  }
  function beideSchirmOffen() {
    const el = $('race-dash');
    return !!(el && el.dataset.screen === 'auto2' && typeof zweiSpielerAktiv === 'function' && zweiSpielerAktiv());
  }
  function updateDashboard(out) {
    const st = physEngine.state;
    updateRaceScreen(st);
    const lamp = resolveLights(out.lights.head, out.lights.brake);
    raceLampHead = lamp.head;
  }

  // Advances the simulation and publishes its shaped output into physOutSteer/
  // physOutThrottle for controlHeartbeat() to transmit. Driven by the heartbeat itself
  // (NOT requestAnimationFrame) on purpose: rAF is paused by the browser whenever the
  // page isn't being composited (hidden/minimised/background tab).
  //
  // WAS DIESER ABSATZ FRUEHER BEHAUPTETE, war zu viel: "Timer-driven, physics keeps
  // decelerating normally instead." Gemessen stimmt das nur mit Ton. Ein verborgenes
  // Fenster drosselt ALLE Zeitgeber auf 1 Hz - der Herzschlag lieferte dort 1,1 statt
  // 22,2 Pakete je Sekunde, und zwar samt wxTick, pitBoard und dem Tastaturtakt.
  //
  // ES SEI DENN, DIE SEITE TOENT. Mit laufendem Ton fielen in derselben verborgenen Lage
  // 133 Pakete in 6 Sekunden, also volle 22,2 Hz: eine hoerbare Seite ist von der
  // Drosselung ausgenommen. Der Motorton ist standardmaessig an, im Fahrbetrieb ist der
  // Takt also da - aber wer den Ton ausschaltet und das Fenster in den Hintergrund legt,
  // faehrt mit einem Steuertakt von einer Sekunde.
  //
  // Das ist trotzdem sicher, und zwar nicht durch Zufall: rAF steht in dieser Lage ganz,
  // die Gamepad-Abtastung damit auch, und die Wache im Herzschlag gibt nach PAD_STALE_MS
  // das Gas des Controllers frei. Die Tastatur wird beim blur-Ereignis geleert. Es bleibt
  // also kein Gas stehen - das Auto rollt aus, nur langsamer geregelt.
  //
  // Gegen rAF bleibt der Zeitgeber die bessere Wahl: rAF steht IMMER still, wenn die Seite
  // nicht gezeichnet wird, der Zeitgeber nur ohne Ton.
  // Autopilot fuer das FAHRERAUTO waehrend der gelben Flagge.
  //
  // Der Anlass: waehrend Gelb stellt man abgeflogene Ghosts von Hand zurueck auf die Bahn,
  // hat dabei beide Haende voll und keine am Controller - und das eigene Auto bleibt stehen
  // oder faehrt in die Bande.
  //
  // NUR in der Bahn-Stellung (Byte 14 Bit 5). Das ist keine Vorsicht, sondern eine Aussage
  // ueber Gemessenes: dort haelt sich das Auto nachgewiesen selbst auf der Strecke, der
  // Autopilot muss also nur Gas und Bremse stellen. In der Ausdruck-Stellung haelt es sich
  // nicht selbst, und ein Autopilot ohne Querregelung wuerde es geradeaus in die Bande
  // fahren - schlimmer als Stehenbleiben.
  //
  // Der Regler ist DERSELBE wie bei den Ghosts (Verstaerkung 4 auf Gas, 3 auf die Bremse),
  // und zwar aus einem inhaltlichen Grund: waehrend Gelb sollen alle Autos dasselbe tun.
  // Zwei verschiedene Regler, die beide 40 km/h halten wollen, ergeben zwei verschiedene
  // Geschwindigkeiten, und dann faehrt das Feld nicht geschlossen.
  //
  // Nicht waehrend der Anfahrt: sobald die Ampel laeuft, gehoert das Auto wieder dem
  // Fahrer, denn genau dann faengt das Rennen wieder an.
  // ZWEI GRUENDE, aus denen das Auto des Fahrers selbst faehrt, und beide sagen dasselbe:
  // die Haende sollen frei sein. Bei Gelb, um abgeflogene Ghosts zurueckzustellen; in der
  // Einfuehrungsrunde, weil das die Runde VOR dem Fahren ist.
  //
  // BIS v0.4.54 KANNTE DIESE STELLE NUR GELB, und das war eine halbe Umsetzung des
  // fliegenden Starts: die Ghosts rollten im Boxentempo von selbst, das Auto des Fahrers
  // wurde nur GEDROSSELT (limitFormation -> speedLimitFactor) und musste weiter von Hand
  // gelenkt und gegast werden. raceFormationLap kam in dieser Datei gar nicht vor.
  //
  // DER GRUND WIRD ZURUECKGEGEBEN und nicht nur ein Boolean: die Flaggenanzeige in
  // 90-ghosts.js braucht ihn auch, und dort stand die Bedingung bisher ein zweites Mal
  // abgeschrieben - mit dem Vermerk, dass bei einer dritten Stelle eine Funktion daraus
  // gehoert. Das hier ist die dritte Stelle.
  //
  // raceFormationLap und flagState werden ohne typeof gelesen: sie stehen in SPAETEREN
  // Quelldateien, aber diese Funktion laeuft erst zur Laufzeit - physicsStep() haengt am
  // 45-ms-Takt, und updateFlagUi() ruft sie nach dem Laden. Genau das galt fuer flagState
  // schon vorher.
  // Der Zustand des Autopilot-Reglers. MODULWEIT, weil ghostSpeedControl() einen I-Anteil
  // fuehrt - ein Zustand, der je Takt neu entsteht, ist keiner. Zuruecksetzen tut ihn
  // autopilotZuruecksetzen(), gerufen wenn der Autopilot aussetzt: ein I-Anteil, der aus
  // einer alten gelben Phase stehen bleibt, gibt beim naechsten Mal sofort Gas.
  // EIN REGLER JE AUTO, und das ist keine Symmetrie um ihrer selbst willen: der Regler hat
  // einen I-Anteil. Ein gemeinsamer Zustand hiesse, dass die Abweichung von Auto 1 das Gas
  // von Auto 2 mitbestimmt - und umgekehrt. Genau davor warnt der Kommentar in autopilot()
  // schon fuer den Fall "Zustand je Takt neu angelegt": ein Zustand, den man teilt, ist
  // ebenso wenig ein I-Anteil wie einer, den man wegwirft.
  const autopilotRegler = {};
  const autopilotRegler2 = {};
  // `wer` waehlt den Regler. OHNE Angabe werden BEIDE geraeumt, und das ist die richtige
  // Vorgabe: die vorhandenen Aufrufstellen raeumen auf, wenn die gelbe Phase endet oder ein
  // Rennen beginnt - das gilt fuer das ganze Feld und nicht fuer ein Auto.
  function autopilotZuruecksetzen(wer) {
    const leeren = (r) => {
      r.iTerm = 0;
      r.lastThrottle = 0;
      r.lastBrake = 0;
      r.at = 0;
    };
    if (wer === undefined) { leeren(autopilotRegler); for (const z of zusatzPlaetze()) leeren(z.regler); return; }
    leeren(wer >= 2 ? zusatzPlatz(wer).regler : autopilotRegler);
  }

  // ====================================================================================
  // DIE FAHRHILFE: EIN SCHALTER STATT ZWEIER SLIDER
  // ====================================================================================
  //
  // GEMELDET: "Wenn ich jetzt fahre, kann ich gar nicht mehr lenken und das Auto lenkt
  // von alleine." Und dazu die Anweisung: "Gib mir einen Schalter, bei dem ich zwischen
  // Fahrhilfemodus hin und her schalten kann. Wenn er aus ist, will ich ganz normal
  // steuern koennen so wie sonst. Wenn er an ist, soll das Auto alleine lenken. In dem
  // Modus bestimme ich mit dem Lenk-Input nur die Querlage. Vergiss die beiden Slider."
  //
  // ---- DER BEFUND: DIE ORTUNG AUS v0.5.54 HAT ZU WEIT GEGRIFFEN ------------------
  //
  // spielerOrtTick() (90-ghosts.js) haengte dem Fahrerauto seinen Vorausblick
  // (car.modeBytes: Byte 10/15 plus die drei Kacheln in Byte 16-18) an genau EINE
  // Bedingung: trackMode === 'on'. Das ist die "Bahn"/"Ausdruck"-Stellung - die normale
  // Stellung beim Fahren auf der echten Bahn, nicht eine Alles-oder-nichts-Frage der
  // Rennsituation. modeBytes gingen also bei JEDER normalen Fahrt hinaus, nicht nur unter
  // Gelb.
  //
  // Diese Bytes sind aber keine Kleinigkeit: sie sind dieselben, mit denen ein Ghost sich
  // selbst auf der Bahn haelt (AUTO_MODE, gemessen an den eigenen Ghosts der App). Ein
  // echtes Auto, das sie bekommt, faehrt nach seiner eigenen Sensorik und dem Vorausblick -
  // die Lenkung des Fahrers wird dann nicht mehr als Winkel gelesen, sondern (wie beim
  // Ghost) als Querversatz obenauf. Ohne dass der Fahrer das je eingeschaltet haette, war
  // sein Auto damit dauerhaft im selben Modus wie ein autonomer Ghost.
  //
  // ---- DIE LOESUNG: EIN SCHALTER, DEN DER FAHRER SELBST BEDIENT ------------------
  //
  // driverAssistOn ersetzt die Bedingung "trackMode === 'on'" fuer das Fahrerauto. Ab Werk
  // AUS - das stellt "ganz normal steuern koennen so wie sonst" wieder her, unabhaengig
  // von der Bahn/Ausdruck-Stellung, die weiterhin nur bedeutet, ob die Strecke gerade
  // gelesen wird.
  //
  // Ist er AN, gilt fuer das Fahrerauto exakt dasselbe Verfahren wie fuer einen Ghost im
  // Leitplanken-Modus: das Auto haelt sich selbst auf der Bahn, und was im Lenkbyte
  // ankommt, ist keine Radstellung mehr, sondern die Querlage, die der Fahrer haben will.
  // Der Lenk-Input (steerX) geht dafuer UNVERAENDERT durch - nicht die Zahl aendert sich,
  // sondern die Bedeutung, die das Auto ihr gibt, sobald modeBytes dabei sind.
  //
  // AUTOPILOT BLEIBT UNABHAENGIG davon: unter Gelb oder in der Einfuehrungsrunde muss das
  // Auto sich selbst halten, damit die Regelung dort ueberhaupt funktioniert - das war die
  // eigentliche Bestellung hinter v0.5.53. Also ist die Bedingung eine ODER-Verknuepfung:
  // von Hand eingeschaltet, oder der Autopilot ist gerade aktiv. Faehrt man selbst mit
  // ausgeschalteter Fahrhilfe, aendert eine gelbe Flagge daran nichts - sie regelt weiter,
  // wie bestellt.
  //
  // DIE ZWEI SLIDER SIND WEG, wie angewiesen. Die Korrektur-zur-Mitte-Rechnung (lenkHilfe)
  // loeste ein anderes Problem - der Lenkbefehl blieb ein Winkel, nur weicher zur Mitte
  // gezogen - und war eine Software-Kruecke fuer genau das, was die Hardware selbst
  // besser kann, sobald sie den Vorausblick hat. Mit dem Schalter braucht es sie nicht
  // mehr.
  // ---- DREI MODI STATT ZWEI, wie bestellt ---------------------------------------
  //
  // BESTELLT: "Bei Einstellungen -> Fahrgefuehl -> Fahrhilfe: mach 3 Modi draus: aus
  // (standard), voll (auto lenkt komplett selbst), und Querlage (auto lenkt selbst, aber
  // mit nach links und rechts lenken bestimmt man die Querlage). Pass auf, dass du nicht
  // wieder den Standard-Modus kaputt machst."
  //
  //     aus   - Vorgabe. Der Lenk-Input IST der Lenkwinkel, keine modeBytes. Genau der
  //             Zustand, der vorher mit dem ausgeschalteten Schalter galt.
  //     quer  - was vorher der eingeschaltete Schalter war: modeBytes gehen hinaus, und
  //             derselbe Lenk-Input bedeutet fuer das Auto die Querlage.
  //     voll  - neu. Wie 'quer', aber der Lenk-Input wird NICHT weitergegeben: das Auto
  //             bestimmt auch die Querlage selbst.
  //
  // ---- WARUM 'aus' DER ERSTE EINTRAG UND DER VORGABEWERT IST --------------------
  //
  // Weil er genau das bedeuten muss, was er bisher bedeutet hat. Die Warnung war
  // ausdruecklich, und sie hat eine Vorgeschichte: die Fahrhilfe ist ueberhaupt nur
  // entstanden, weil die modeBytes ohne Zutun des Fahrers hinausgingen und er "gar nicht
  // mehr lenken" konnte. Der Vorgabewert ist deshalb nicht Geschmack, sondern der
  // eigentliche Zweck der ganzen Einstellung.
  const FAHRHILFE_MODI = ['aus', 'quer', 'voll'];
  let fahrhilfeModus = 'aus';

  // AN, wenn ein Fahrhilfe-Modus gewaehlt ist ODER der Autopilot gerade greift
  // (Gelb/Formation). autopilotGrund() steht weiter unten in dieser Datei; als
  // Funktionsdeklaration ist sie bereits vorhanden, wenn diese Funktion tatsaechlich zum
  // ersten Mal LAEUFT - das geschieht erst aus einem Zeitgeber, lange nach dem Laden.
  //
  // DER NAME BLEIBT, obwohl es jetzt drei Modi gibt: die Frage, die diese Funktion
  // beantwortet, ist unveraendert "gehen die modeBytes hinaus", und daran haengt genau ein
  // Aufrufer (spielerOrtTick in 90-ghosts.js). 'voll' und 'quer' unterscheiden sich NICHT
  // darin, ob das Auto sich selbst haelt - nur darin, ob der Fahrer die Querlage mitredet.
  // v1.1.3 BESTELLT: "Selbstlenkmodus in der Garage einstellbar." Je Auto (car.fahrhilfe):
  // '' = wie in Optionen, sonst aus/quer/voll. Ohne Auto gilt die Einstellung aus Optionen.
  function fahrhilfeModusVon(car) {
    const basis = car && FAHRHILFE_MODI.indexOf(car.fahrhilfe) >= 0 ? car.fahrhilfe : fahrhilfeModus;
    if (basis === 'aus' && typeof pitLimiterQuerAktivFuer === 'function' && pitLimiterQuerAktivFuer(car)) return 'quer';
    return basis;
  }
  function driverAssistAktiv(car) {
    return fahrhilfeModusVon(car) !== 'aus' || !!autopilotGrund();
  }

  // ---- UND HIER LIEGT DIE FALLE, IN DIE ICH NICHT GETRETEN BIN ------------------
  //
  // 'voll' heisst: der Lenk-Input geht nicht mit hinaus. Das darf aber NUR gelten, wenn
  // die modeBytes tatsaechlich hinausgehen - denn nur dann liest das Auto die Null als
  // "Mitte der Bahn". Ohne modeBytes liest es sie als RADSTELLUNG, und dann faehrt es mit
  // gerade gestellten Raedern in die naechste Bande, ohne dass der Fahrer eingreifen kann.
  //
  // Die modeBytes haengen an drei Dingen (spielerOrtTick, 90-ghosts.js:3936): Bahn-Stellung,
  // driverAssistAktiv(), und einem Vorausblick, den es nur mit eingescannter Strecke gibt.
  // Diese Funktion rechnet das NICHT nach, sondern liest das ERGEBNIS: playerCar.modeBytes.
  // Eine nachgerechnete Bedingung waere eine zweite Fassung derselben Regel - und wenn die
  // beiden auseinanderlaufen, faehrt das Auto in die Bande.
  function fahrhilfeVollGilt(carArg) {
    const c = carArg || (typeof playerCar !== 'undefined' ? playerCar : null);
    return fahrhilfeModusVon(c) === 'voll' && !!(c && c.modeBytes);
  }

  if ($('driver-assist')) {
    $('driver-assist').addEventListener('change', (e) => {
      fahrhilfeModus = FAHRHILFE_MODI.indexOf(e.target.value) >= 0 ? e.target.value : 'aus';
    });
    // Und einmal beim Laden aus dem Markup - dieselbe Regel wie bei jedem anderen Regler:
    // das Bedienelement ist die Wahrheit, das Modell folgt ihm. Ein unbekannter Wert faellt
    // auf 'aus' zurueck und nicht auf den ersten Eintrag: eine Fahrhilfe, die sich aus einer
    // kaputten Sicherung heraus selbst einschaltet, ist genau der gemeldete Fehler.
    const v = $('driver-assist').value;
    fahrhilfeModus = FAHRHILFE_MODI.indexOf(v) >= 0 ? v : 'aus';
  }

  function aufstellRennenLaeuft() { return raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing'; }
  function autopilotGrund() {
    // Ausdruck-Stellung: nicht lenkfaehig. Ohne Leitplanken haelt sich das Auto nicht selbst
    // auf der Bahn, und ein Autopilot ohne Querregelung faehrt es geradeaus in die Bande.
    // trackMode ist ein STRING ('on'/'off') und kein Boolean - ein !trackMode waere hier
    // immer falsch gewesen.
    if (trackMode !== 'on') return null;
    // v0.9.58 (D6): die Aufstellung wird ein Grund. Sie laeuft VOR dem Rennen, also ohne
    // Einfuehrungsrunde und ohne Gelb - das Fahrerauto faehrt mit Spur-Bytes zu seinem
    // Startplatz und wird dort gehalten. Nur wenn SEIN Auto in der Aufstellung steht, sonst
    // wuerde ein fremdes Feld den Cockpit-Schriftzug zeigen.
    // v1.1.20 GEMELDET: "Nach der gelben Flagge konnte ich mein Auto nicht mehr steuern, es ist random
    // losgefahren und hat komisch gelenkt." Die Aufstellung hat hier Vorrang vor allem anderen - im laufenden
    // Rennen darf sie aber nie greifen (eine liegengebliebene Aufstellung fuhr das Auto zum Startplatz).
    if (typeof aufstellenSpielerZiel === 'function' && aufstellenSpielerZiel(playerCar)
        && !aufstellRennenLaeuft()) return 'aufstellen';
    if (raceFormationLap) {
      // Beides kann gelten: wenn in der Einfuehrungsrunde jemand abfliegt. Dann gewinnt der
      // LANGSAMERE, und das ist keine Rangfolge, sondern eine Rechnung.
      return (flagState === 'yellow' && yellowFactor() < formationPace())
        ? 'yellow' : 'formation';
    }
    // v1.0.39 BESTELLT: "Lass mich erst wieder die Kontrolle uebernehmen, nachdem der Toene-
    // Countdown heruntergelaufen ist, wenn die Safety-Car-Phase endet." Die Anfahrt ('restart')
    // gehoert also noch zum Autopiloten.
    if (flagState !== 'yellow' && flagState !== 'restart') return null;
    // v1.0.9 BESTELLT: "Bei meinem Auto sollte bei Safetycar sofort der Autopilot uebernehmen,
    // nicht erst, wenn ich nah am Safetycar bin." Also wie jede gelbe Flagge.
    return 'yellow';
  }

  // ---- UND ER GILT SEIT v0.6.53 FUER BEIDE AUTOS -------------------------------------
  //
  // Der Grund, warum das der wertvollste der offenen Punkte war: ohne ihn faehrt Auto 2
  // bei gelber Flagge mit Vollgas in eine Kolonne, die alle anderen gerade einhalten. Eine
  // gelbe Flagge, die fuer ein Auto im Feld nicht gilt, ist keine gelbe Flagge.
  //
  // Moeglich wurde es durch die Ortung aus v0.6.46: autopilotGrund() ist global (Flagge,
  // Einfuehrungsrunde, Bahn/Ausdruck-Stellung), der Rest haengt am Auto - Motor, Regler,
  // Kolonnenversatz, Abseits-Antwort. `wer` ist 1, wenn nichts dasteht.
  // v1.1.15 GEMELDET: "Die Geschwindigkeit zum Streckenscan ist am unteren Ende der Mindestgeschwindigkeit.
  // In der Haarnadel ist das Auto gerade so schnell genug, dass es noch Balken und Querlage bestimmen
  // kann. Schiebe die Mindestgeschwindigkeit leicht ueber das (2-3 %)." Mal formationPace (damals 0,35):
  // gerade 0,21 -> 0,235, Haarnadel 0,14 -> 0,165 der Hoechstgeschwindigkeit (je 2,5 Prozentpunkte).
  // v1.2.5 BESTELLT: "Streckenscan-Geschwindigkeit etwas erhoehen (ausser in der Haarnadel), da es sonst zu Fehllesungen
  // kommt." Gerade 0,80 statt 0,67 (Delta 36 statt 30), normale Kurven bleiben bei 0,67 (SCAN_TEMPO_KURVE), die
  // Haarnadel bei 0,47 (Delta 21).
  // v1.3.114 BESTELLT: "Erhoehe die Geschwindigkeit in der Scan-Runde leicht." Das Formationstempo (Basis) ist
  // um 20 % gestiegen (formationPace, 90-ghosts.js); damit der Scan nur LEICHT schneller wird, sind die Faktoren
  // hier gegengerechnet: 0,42 * 0,72 = 0,302 statt vorher 0,35 * 0,80 = 0,28 (gut +8 %). Kurve und Haarnadel
  // behalten ihr Verhaeltnis zur Geraden.
  const SCAN_TEMPO = 0.72, SCAN_TEMPO_KURVE = 0.60, SCAN_TEMPO_HAARNADEL = 0.42;
  const scanStopp = { car: null, bis: 0 };
  function scanAnhalten(car) { if (car) { scanStopp.car = car; scanStopp.bis = rennZeitJetzt() + 1500; } }
  // ---- GREIFT DER AUTOPILOT GERADE? (v1.0.25) --------------------------------------
  //
  // GEMELDET: "Streckenscan: das Spielerauto faehrt einfach geradeaus" und "Meine
  // Geschwindigkeit, wenn das Safety Car aktiviert ist, ist viel zu gross." Gemeinsame
  // Ursache: autopilot() wird aus physicsStep() gerufen, und die steigt im Steuerungsmodus
  // "Aus" sofort aus - den setzt das neue Fahrgefuehl RC (v1.0.22). Mit RC gab es also weder
  // Scan noch Aufstellung noch Gelb-Tempo; das Auto fuhr den rohen Stick.
  //
  // Diese Frage beantwortet dieselben Bedingungen wie autopilot(), ohne dessen Regler
  // anzufassen. Ist sie wahr, rechnet physicsStep() auch im Modus "Aus" einen Takt, und der
  // Sendeweg nimmt dessen Ausgabe.
  // Startwert des Modells, wenn es im Modus "Aus" fuer den Autopiloten einsteigt: das Tempo,
  // das der rohe Stick gerade verlangt (bei RC ist das Gas der Tempoanteil).
  function apEinstieg(motor, gas) {
    const st = motor.state, v = Math.max(0, Math.min(1, gas || 0)) * motor.config.topSpeedKmh;
    st.speedKmh = v;
    if ('virtualSpeed' in st) st.virtualSpeed = v;
  }
  // ---- UEBERGABE VOM AUTOPILOTEN AN DEN FAHRER (v1.0.39) ---------------------------------
  // BESTELLT: "Stell meine Geschwindigkeit nicht ploetzlich hoch, denn das faehrt mein Auto von
  // der Bahn. Wenn die Safety-Car-Phase um ist, soll das Auto von der aktuellen Geschwindigkeit
  // entkoppelt werden und von da aus ausrollen (ausser ich gebe Gas)." Unter Autopilot geht das
  // Gas ungestreckt hinaus (ohne topSpeedScale und Akku-Ausgleich, siehe sendControlValue).
  // Mit dem Ende kommen beide Faktoren zurueck - das Modell rollte mit seinem Tempo weiter, und
  // dasselbe Tempo ergab ploetzlich bis zu 1,8-mal so viel Gas. Also wird das Modell beim
  // Uebergang durch denselben Faktor geteilt: es geht genau das Gas von vorher hinaus, und von
  // dort rollt das Auto aus. Im Modus RC (ohne Modell) dasselbe ueber den Auslaufwert.
  let apVorher = false;
  function apUebergabe() {
    const f = Math.max(0.05, (topSpeedScale || 1)
      * (typeof batteryCompensationScale === 'function' ? batteryCompensationScale() : 1));
    if (physicsEnabled) {
      const st = physEngine.state;
      st.speedKmh /= f;
      if (typeof st.virtualSpeed === 'number') st.virtualSpeed /= f;
    } else if (typeof rcLage !== 'undefined') {
      rcLage.wert = Math.max(0, Math.min(1, (physOutThrottle || 0) / f));
    }
    log('Autopilot aus: Tempo uebernommen (Faktor ' + f.toFixed(2) + '), Auto rollt von dort aus.', 'info');
  }
  // v1.7.140 GEMELDET: "Spieler 2 bekommt nach dem Ende der Gelbphase einen starken Schub, bei Spieler 1 war das mal so."
  // Ursache: die Uebergabe aus v1.0.39 (apUebergabe) gab es nur fuer Spieler 1. Unter Autopilot geht das Gas ungestreckt
  // hinaus, danach kommen topSpeedScale und Akku-Ausgleich wieder drauf, und dasselbe Modelltempo ergab bis zu 1,8-mal so
  // viel Gas. Jetzt dieselbe Teilung fuer jeden Zusatzspieler (z.apVorher), im RC-Modus ueber seinen Auslaufwert.
  function apUebergabeVon(z) {
    const f = Math.max(0.05, (topSpeedScale || 1)
      * (typeof batteryCompensationScale === 'function' ? batteryCompensationScale() : 1));
    if (spielerPhysikAn(z)) {
      const st = z.motor.state;
      st.speedKmh /= f;
      if (typeof st.virtualSpeed === 'number') st.virtualSpeed /= f;
    } else if (z.rcLage) {
      z.rcLage.wert = Math.max(0, Math.min(1, (z.outThrottle || 0) / f));
    }
    log('Autopilot aus (Spieler ' + z.nr + '): Tempo uebernommen (Faktor ' + f.toFixed(2) + '), Auto rollt von dort aus.', 'info');
  }
  function autopilotGreiftFuer(wer) {
    const zPl = wer >= 2 ? zusatzPlatz(wer) : null;
    const car = zPl ? zPl.car : playerCar;
    if (!car) return false;
    if (scanStopp.car === car && rennZeitJetzt() < scanStopp.bis) return true;
    if (typeof garageScan !== 'undefined' && garageScan.aktiv && garageScan.car === car) return true;
    if (trackMode === 'on' && typeof aufstellenSpielerZiel === 'function' && aufstellenSpielerZiel(car) && !aufstellRennenLaeuft()) return true;
    return !!autopilotGrund();
  }
  function autopilot(fahrerBremse, wer) {
    const zPl = wer >= 2 ? zusatzPlatz(wer) : null;
    const zwei = !!zPl;
    const motor = zwei ? zPl.motor : physEngine;
    const regler = zwei ? zPl.regler : autopilotRegler;
    const st = motor.state;
    // ---- STRECKENSCAN: EIGENE, FRUEHE ABZWEIGUNG ----------------------------------
    //
    // BESTELLT: "Streckenscan ... mit querlage = 0 in mittlerem Tempo ueber die Strecke
    // fahren und anhalten, wenn ein geschlossener Rundkurs gemessen wurde." Nicht ueber
    // autopilotGrund(): die beantwortet eine GLOBALE Frage (Gelb/Einfuehrungsrunde gelten
    // fuer beide Autos gleichermassen), ein Scan betrifft aber GENAU EIN Auto -
    // garageScan.car in 60-track.js. Ein globales 'scan' wuerde das jeweils andere Auto
    // mit hineinziehen, auch wenn nur eines tatsaechlich gescannt wird.
    const meinAuto = zwei ? zPl.car : playerCar;
    // NACH DEM SCAN ANHALTEN (v0.9.4). BESTELLT: "wenn livescan fertig, dann auto anhalten".
    // 1,5 s Bremse, danach wieder der Fahrer - steht der Gashebel auf null, bleibt das Auto stehen.
    if (scanStopp.car && scanStopp.car === meinAuto && rennZeitJetzt() < scanStopp.bis) {
      return { grund: 'scan', throttle: 0, brake: 1, steer: 0, lenkt: false };
    }
    if (typeof garageScan !== 'undefined' && garageScan.aktiv && garageScan.car === meinAuto) {
      // v0.9.64: beim automatischen Streckenscan soll ein Auto, das von der Bahn kommt,
      // ANHALTEN statt weiterzufahren - sonst faehrt es die Kurve hinaus und der Scan liest
      // nichts mehr. Erst wieder Gas, wenn es wieder auf der Bahn ist.
      if (abseitsJetztFuer(wer || 1)) {
        return { grund: 'scan', throttle: 0, brake: 1, steer: 0, lenkt: false };
      }
      const v = Math.abs(st.speedKmh) / motor.config.topSpeedKmh;
      const dt = Math.max(0.01, Math.min(0.25, (rennZeitJetzt() - (regler.at || rennZeitJetzt())) / 1000));
      regler.at = rennZeitJetzt();
      // formationPace(): dasselbe Mindesttempo wie die Einfuehrungsrunde - hoch genug,
      // um die Streckencodes zuverlaessig zu lesen (siehe GHOST_READ_MIN dort).
      // BESTELLT: "Scan-Modus [...] das Auto faehrt so schnell, dass es aus der
      // Haarnadelkurve rausfaehrt -> drosseln." Insgesamt 85 % der Einfuehrungsrunde, in
      // einer gemeldeten Haarnadel 65 %. Die Leseschwelle 0,35 (GHOST_READ_MIN) ist am
      // GEDRUCKTEN Muster gemessen; der Scan laeuft auf der Bahn (trackMode 'on').
      // v0.9.4: BESTELLT "Streckenscan funktioniert nicht. Das Auto faehrt in der Haarnadelkurve
      // raus. Mach insgesamt langsamer." Waehrend des Scans ist die Strecke unbekannt - eine
      // Haarnadel ist erst zu erkennen, wenn das Auto schon auf ihr steht. Deshalb ueberall
      // langsamer (60 statt 85 %, in der Haarnadel 40 statt 65 %); auf der Bahn liest das Auto
      // die Codes auch darunter (die Schwelle 0,35 gilt fuer das gedruckte Muster).
      const ziel = formationPace() * scanTempoFaktor(meinAuto);
      const geregelt = ghostSpeedControl(regler, ziel, v, dt);
      return { grund: 'scan', throttle: geregelt.throttle, brake: geregelt.brake,
               steer: 0, lenkt: !abseitsJetztFuer(wer || 1) };
    }
    // Automatische Aufstellung (v0.9.24, 90-ghosts.js): zum Startplatz, dort halten.
    // v0.9.87: nur auf der Bahn - im Ausdruck-Modus wuerde die Querlage als Radwinkel gelesen.
    if (trackMode === 'on' && typeof aufstellenSpielerZiel === 'function' && aufstellenSpielerZiel(meinAuto) && !aufstellRennenLaeuft()) {
      // v0.9.58 (D6): mit Spur-Bytes - dieselbe Querlage wie die Ghosts, in maximaler
      // Breite, damit das Auto von selbst auf die Seite seines Startplatzes faellt.
      // v1.0.37 BESTELLT: "Die Autos sollen fuer die automatische Aufstellung mittig fahren und
      // erst kurz vor ihrer Zielposition in die jeweilige Richtung einlenken und dann
      // zuruecklenken." Anfahrt also mit Querlage 0.
      // Anfahrt mittig bis zum Platz (v1.1.19, wie die NPCs).
      const aA = aufstellenSpielerZiel(meinAuto);
      const lenk = 0;
      // v1.0.31: gestaffelter Start der Aufstellung - bis zu seinem Zeitpunkt steht das Auto.
      if (aA && aA.ab && rennZeitJetzt() < aA.ab) {
        return { grund: 'aufstellen', throttle: 0, brake: fahrerBremse > 0.05 ? fahrerBremse : 1, steer: 0, lenkt: false };
      }
      // Angekommen: ein Takt Einschlag zur Seite, ein Takt zurueck (aufstellenSpielerEinlenken),
      // ohne Spur-Bytes (spielerOrtTick), dann stehen. radLenk geht am Fahrzeugmodell vorbei
      // direkt aufs Lenkbyte (physicsStep).
      if (aufstellenSpielerAngekommen(meinAuto)) {
        // v1.1.21: Impuls hin und zurueck mit dem Einparktempo (aufstellenSpielerEinlenken), dann Tempo 0.
        const fo = typeof aufstellenSpielerEinlenken === 'function' ? aufstellenSpielerEinlenken(meinAuto) : null;
        // v1.1.30: die aufgenommene Folge - Lenkung und Gas direkt aufs Byte, am Modell vorbei.
        if (fo && fo.gas === 'skript') {
          return { grund: 'aufstellen', throttle: 0, brake: 0, steer: 0, lenkt: false, radLenk: fo.lenk, radGas: fo.drive };
        }
        if (fo && fo.gas === 'fahrt') {
          const vI = Math.abs(st.speedKmh) / motor.config.topSpeedKmh;
          const gI = ghostSpeedControl(regler, typeof einparkTempo === 'function' ? einparkTempo() : 0.3, vI, 0.045);
          return { grund: 'aufstellen', throttle: gI.throttle, brake: gI.brake, steer: 0, lenkt: false, radLenk: fo.lenk };
        }
        // v1.1.11 BESTELLT: nach dem Impuls DIREKT Tempo 0. Nur bremsen liess das simulierte Tempo (und
        // damit das Gasbyte) erst abklingen, und das Auto rollte weiter - das erste ueber die Ziellinie.
        st.speedKmh = 0;
        return { grund: 'aufstellen', throttle: 0, brake: 1, steer: 0, lenkt: false, radLenk: fo ? fo.lenk : 0 };
      }
      // v1.4.46: lange neben der Bahn (oder auf dem Ruecken) kein Gas, siehe apLangeAbseits().
      // v1.4.48: auch nicht, solange nach einem Wechsel Ausdruck -> Bahn kein Bahncode kam (apBahnCodeFehlt).
      if (apLangeAbseits(wer || 1) || apBahnCodeFehlt(wer || 1)) {
        regler.at = rennZeitJetzt();
        return { grund: 'aufstellen', throttle: 0, brake: Math.max(AP_ABSEITS_BREMSE, fahrerBremse), steer: 0, lenkt: false };
      }
      const vA = Math.abs(st.speedKmh) / motor.config.topSpeedKmh;
      const dtS = Math.max(0.01, Math.min(0.25, (rennZeitJetzt() - (regler.at || rennZeitJetzt())) / 1000));
      regler.at = rennZeitJetzt();
      // v1.0.25: mit Kurven- und Haarnadeldrosselung wie die NPCs (aufstellTempo, 90-ghosts.js).
      const g = ghostSpeedControl(regler, typeof aufstellTempo === 'function' ? aufstellTempo(meinAuto) : formationPace(), vA, dtS);
      if (fahrerBremse > 0.05) return { grund: 'aufstellen', throttle: 0, brake: fahrerBremse, steer: lenk, lenkt: false };
      return { grund: 'aufstellen', throttle: g.throttle, brake: g.brake, steer: lenk,
               lenkt: !abseitsJetztFuer(wer || 1) };
    }
    const grund = autopilotGrund();
    // AUSSETZER RAEUMEN DEN REGLER AUF. Ohne das traegt der I-Anteil ueber das Ende der
    // gelben Phase hinaus und gibt beim naechsten Mal aus dem Stand Gas.
    if (!grund) { autopilotZuruecksetzen(wer); return null; }
    // v1.4.46 GEMELDET: "Das Auto beschleunigt im Bahn-Modus immer auf ca. 100 km/h (zumindest, wenn
    // ich es auf den Ruecken lege)." Einfuehrungsrunde und Gelb behielten das Gas auch neben der Bahn
    // (unten: "GAS UND BREMSE BLEIBEN BEI IHM"), und auf dem Ruecken endet die Einfuehrungsrunde nie -
    // die Raeder drehten dauerhaft im Formationstempo. Kurzes Abkommen (Haarnadel) bleibt unberuehrt.
    // v1.4.48 GEMELDET: "Wenn ich das Auto auf den Boden stelle und freies Training mache und dann von
    // Ausdruck zu Bahn wechsele, faehrt es von selbst los." Und: "Bei Gelb sollen die Autos, die nicht auf
    // der Bahn sind, natuerlich auch nicht fahren!" Unter Gelb/Anfahrt also schon nach der kurzen
    // Entprellung apGelbAbseits(); nach einem Leseart-Wechsel erst mit einem gueltigen Bahncode.
    if (apLangeAbseits(wer || 1) || apBahnCodeFehlt(wer || 1) || (grund === 'yellow' && apGelbAbseits(wer || 1))) {
      regler.at = rennZeitJetzt();
      return { grund, throttle: 0, brake: Math.max(AP_ABSEITS_BREMSE, fahrerBremse || 0), steer: 0, lenkt: false };
    }
    // ---- WIE EIN GHOST, UND DAS IST DER BESTELLTE UNTERSCHIED ---------------------
    //
    // GEMELDET: "gelbe Flagge fuer mein Auto auf der Bahn fixen: es gibt nur Gas, sollte
    // stattdessen aber wie ein Ghost und entsprechend gedrosselt weiterfahren."
    //
    // Hier stand ein roher P-Regler: throttle = err * 4, brake = -err * 3. Ein reiner
    // P-Regler hat eine Beharrungsabweichung - er braucht eine Abweichung, um ueberhaupt Gas
    // zu erzeugen -, und ohne Totband kippt er um den Zielwert. Auf dem Tisch liest sich das
    // als "es gibt nur Gas": das Auto bekommt Gas, laeuft ueber das Ziel, bekommt Bremse,
    // faellt darunter, und so weiter.
    //
    // Ein Ghost hat fuer genau dieses Problem ghostSpeedControl(): PI mit Totband und
    // Ratengrenzen, und die Begruendung dafuer steht dort ausgeschrieben ("Ziel 35 Prozent,
    // erreicht 24" war die gemessene Beharrungsabweichung des alten P-Reglers). Der Fahrer
    // bekommt jetzt DENSELBEN Regler - "wie ein Ghost" ist wortwoertlich gemeint.
    //
    // Der Zustand liegt modulweit: der Regler hat einen I-Anteil, und ein Zustand, der bei
    // jedem Takt neu angelegt wird, ist kein I-Anteil.
    //
    // UND DER LESEBODEN. yellowFactor() ist YELLOW_KMH/Hoechstgeschwindigkeit = 80/327 =
    // 0,244, GHOST_READ_MIN ist 0,35: das Gelb-Tempo liegt unter der Drehzahl, bei der das
    // Auto das gedruckte Muster noch liest. Im Leitplanken-Modus - und nur dort greift
    // dieser Autopilot ueberhaupt - braucht das Auto genau diese Lesung, um sich auf der
    // Bahn zu halten. Ohne den Boden waere der Autopilot also die Ursache dafuer, dass das
    // Auto abfliegt. Dieselbe Zeile steht seit v0.5.51 auch bei den Ghosts.
    // v0.9.51: unter Gelb mit der Kurvendrosselung der Ghosts (autopilotKurvenFaktor) -
    // "mit dem Tempo der Ghosts", nicht mit Geradentempo durch die Haarnadel.
    // v0.9.87: auch die Einfuehrungsrunde mit der Kurvendrosselung der Ghosts - "wie bei
    // gelber Flagge" (BESTELLT fuer den fliegenden Start).
    // v1.0.12: unter Gelb mit Safety Car erst ~45 % zum Aufschliessen (gelbZielFuer).
    // v1.1.41 BESTELLT ("auf gleich schnell bringen"): in der Einfuehrungsrunde dieselbe Formel wie die NPCs -
    // Kurventempo aus dem Grundtempo (ghostCfg.speed x Kurvenabzug), gedeckelt auf das Formationstempo. Vorher
    // Formationstempo x Kurvenabzug: Kurve 0,28 und Haarnadel 0,21 statt 0,35 und 0,33 wie die NPCs.
    const zielBasis = (grund === 'formation'
      ? Math.min(formationPace(), (typeof ghostCfg !== 'undefined' && ghostCfg.speed ? ghostCfg.speed : 0.55) * autopilotKurvenFaktor(meinAuto))
      : (typeof gelbZielFuer === 'function' ? gelbZielFuer(meinAuto) : Math.max(yellowFactor(), GHOST_READ_MIN))
        * autopilotKurvenFaktor(meinAuto))
      // v1.0.28: unter Gelb Abstand zum Vordermann, wie die NPCs (gelbAbstandFaktor).
      * (grund === 'yellow' && typeof gelbAbstandFaktor === 'function' ? gelbAbstandFaktor(meinAuto) : 1);
    // Nie schneller als das Safety Car, wenn dicht dahinter - harte Grenze, siehe scFolgeDeckel (90-ghosts.js).
    const zielSc = (grund === 'yellow' && typeof scFolgeDeckel === 'function')
      ? Math.min(zielBasis, scFolgeDeckel(meinAuto)) : zielBasis;
    // v1.1.39: unter Gelb Mindesttempo und Haarnadel-Obergrenze wie die NPCs (autopilotGelbGrenzen).
    const ziel = grund === 'yellow' && typeof autopilotGelbGrenzen === 'function' ? autopilotGelbGrenzen(meinAuto, zielSc) : zielSc;
    const v = Math.abs(st.speedKmh) / motor.config.topSpeedKmh;
    const dtA = Math.max(0.01, Math.min(0.25,
      (rennZeitJetzt() - (regler.at || rennZeitJetzt())) / 1000));
    regler.at = rennZeitJetzt();
    const geregelt = ghostSpeedControl(regler, ziel, v, dtA);
    let throttle = geregelt.throttle;
    let brake = geregelt.brake;
    // DIE BREMSE DES FAHRERS GEWINNT, aber nur in der Einfuehrungsrunde. Dort rollt das Feld
    // in zwei Kolonnen dicht hintereinander, und ein Auto, das man nicht anhalten kann, ist
    // ein Auto, das rammt. Bei Gelb bleibt es absichtlich beim vollen Eingriff: dort ist der
    // Sinn, dass die Haende ganz frei sind, waehrend man Autos aufsammelt.
    if (grund === 'formation' && fahrerBremse > 0.05) {
      brake = Math.max(brake, fahrerBremse);
      throttle = 0;
    }
    return { grund, throttle, brake,
             // Bei Gelb geradeaus - eine vorhersagbare Spur, damit man ein Auto von Hand
             // dazwischenstellen kann. In der Einfuehrungsrunde wie die Ghosts.
             // Der Kolonnenversatz SEINES Autos: er haengt am Startplatz
             // (gridPosOf) und an einer eigenen Schlaengelphase - zwei Autos in
             // einer Zweierkolonne sollen nicht auf derselben Spur rollen.
             // v1.0.32: am geparkten Safety Car links vorbei (scVorbeiQuer, 90-ghosts.js).
             steer: (typeof scVorbeiQuer === 'function' && scVorbeiQuer(meinAuto) !== null) ? scVorbeiQuer(meinAuto)
               : grund === 'formation' && typeof formationDriverOffset === 'function'
               ? formationDriverOffset(meinAuto) : 0,
             // ---- OB ER UEBERHAUPT LENKEN DARF -------------------------------------
             //
             // Neben der Bahn nicht. Beide Werte, die er liefert - 0 bei Gelb und der
             // Kolonnenversatz in der Einfuehrungsrunde -, sind QUERLAGEN und setzen
             // voraus, dass das Auto sich selbst auf der Bahn haelt. Ohne Streckenlesung
             // gehen die modeBytes nicht hinaus (spielerOrtTick, 90-ghosts.js), und dann
             // liest das Auto dieselbe Null als RADSTELLUNG: es faehrt mit geraden Raedern
             // weiter, und der Fahrer kann nichts dagegen tun.
             //
             // Genau das steht als Argument schon in der Doku ("ein Autopilot ohne
             // Querregelung wuerde es geradeaus in die Bande fahren") - dort als Grund
             // dafuer, dass der Autopilot im Ausdruck-Modus gar nicht anlaeuft. Neben der
             // Bahn gilt es genauso, nur voruebergehend.
             //
             // GAS UND BREMSE BLEIBEN BEI IHM. Eine gelbe Flagge bleibt eine gelbe
             // Flagge; hergegeben wird die Lenkung, damit man zurueckfahren kann, nicht
             // die Tempobegrenzung.
             lenkt: !abseitsJetztFuer(wer || 1) };
  }

  // ---- Abseits der Fahrbahn ----------------------------------------------------------
  //
  // Byte 12 meldet 0x00, wenn der Sensor keinen Streckencode sieht - das ist "neben der
  // Bahn". Bis v0.4 hat das nur die Ghosts angehalten und die Zeitzaehlung gefuettert; fuers
  // Fahrerauto hatte es keine Folge.
  //
  // ENTPRELLT, und das ist der Teil, ohne den es als Ruckeln auffaellt statt als Merkmal:
  // Byte 12 flattert, und ein einzelnes 0x00 zwischen guten Lesungen ist Rauschen. Steht so
  // schon in der Zeitleiste der Codes. Erst nach OFFTRACK_EIN_MS durchgehend abseits gilt
  // es, und nach OFFTRACK_AUS_MS wieder guter Lesung ist es vorbei - asymmetrisch, weil ein
  // verspaeteter Einsatz harmlos und ein verspaetetes Ende aergerlich ist.
  // EINSTELLBAR, Vorgabe 1000 ms. Vorher standen hier 350 ms fest, und das ist kuerzer
  // als das Ueberfahren einer Kachelkante: leichtes Schneiden wurde damit schon als Abflug
  // gedrosselt. Wer ganz ohne Nachsicht fahren will, stellt 0 ein.
  //
  // Es bleibt eine EINSCHALTVERZOEGERUNG und wird kein Mittelwert: 1 s durchgehend abseits
  // heisst abseits, ein einzelnes Paket dazwischen setzt die Uhr zurueck (siehe
  // offtrackMelden). Ein gleitendes Mittel wuerde dauerndes Streifen unsichtbar machen.
  let offtrackEinMs = 1000;
  const OFFTRACK_AUS_MS = 150;
  // 45 % und nicht 0: neben der Bahn muss man ZURUECKKOMMEN. Ein Auto, das dort
  // stehenbleibt, muss man holen, und dann ist die Drosselung eine Strafe statt einer
  // Rueckmeldung.
  const OFFTRACK_GAS = 0.45;
  // Der Rumble wird nachgetriggert, weil playEffect eine Dauer hat. Etwas kuerzer als die
  // Dauer, damit keine Luecke entsteht.
  const OFFTRACK_RUMBLE_MS = 220;
  let offtrackEffekt = true;
  let offtrackSeit = null;      // seit wann durchgehend 0x00
  let offtrackWiederSeit = null; // seit wann durchgehend etwas anderes
  let offtrackAktiv = false;
  let offtrackRumbleAt = 0;
  // Wie oft das Auto die Bahn verlassen hat, seit dem Laden. Als FLANKE gezaehlt: der
  // Zustand allein waere je Takt ein Abgang. Gebraucht wird er von der Mehrspieler-Rangliste,
  // und er ist die Zahl, die man nach einem Rennen wissen will - der Zeitanteil abseits
  // stand schon in der Fusszeile, die ANZAHL nicht.
  let offtrackZaehler = 0;

  // ---- UND DASSELBE FUER AUTO 2 ------------------------------------------------------
  //
  // Die drei Groessen darueber gelten fuer Auto 1 und bleiben, was sie sind: acht Stellen
  // lesen sie, der Pruefstand SCHREIBT sie (offtrackAktiv = true in 93-testbench.js), und
  // vier Selbsttests haengen daran. Sie in Zugriffsfunktionen zu verwandeln waere ein
  // Umbau, der mit dem Zwei-Spieler-Modus nichts zu tun hat.
  //
  // Auto 2 bekommt deshalb einen eigenen Satz derselben drei Zahlen, und `abseitsSatz()`
  // versteckt die Asymmetrie an EINER Stelle. Das ist bewusst die kleine Fassung, und der
  // Grund steht hier, damit niemand sie fuer Schlamperei haelt: ein dritter Spieler waere
  // der Moment, in dem daraus ein Datensatz je Auto werden muss.
  const abseitsZwei = { seit: null, wiederSeit: null, aktiv: false, zaehler: 0 };

  // Gerufen aus dem Meldekanal in 70-race.js (Auto 1) und aus dem Meldestrom je Auto in
  // 90-ghosts.js (Auto 2), also je Paket. `wer` ist 1, wenn nichts dasteht.
  function offtrackMelden(abseits, wer) {
    const jetzt = rennZeitJetzt();
    // v1.4.48: die ersten START_ABSEITS_GNADE_MS eines Rennens zaehlt 0x00 nicht (abseitsStartGnade).
    if (abseits && jetzt < abseitsGnadeBis) abseits = false;
    // v1.4.52: nach dem Schuetteln (spielerGeschuettelt) dieselbe Nachsicht je Auto, damit es anfahren kann.
    if (abseits && jetzt < (wer >= 2 ? (zusatzPlatz(wer).abseits.gnadeBis || 0) : schuettelGnadeBis1)) abseits = false;
    // v1.4.48: und im Ausdruck-Modus nie. Dort steht Byte 12 praktisch immer auf 0x00 (Sensor fuer die
    // Schiene aus), und die Uhr lief trotzdem: beim Wechsel auf Bahn galt das Auto damit sofort als seit
    // Minuten neben der Bahn. GEMELDET: "freies Training, dann von Ausdruck zu Bahn wechseln, faehrt es
    // von selbst los" - die automatische Gelbe Flagge sprang im selben Augenblick an, und ihr Autopilot
    // gab Gas. Ausserdem zaehlte jedes Paket im Ausdruck-Modus als Abflug (offtrackZaehler, Knockout).
    if (abseits && trackMode !== 'on') abseits = false;
    if (wer >= 2) {
      const a = zusatzPlatz(wer).abseits;
      if (abseits) {
        a.wiederSeit = null;
        if (a.seit === null) a.seit = jetzt;
        if (!a.aktiv && jetzt - a.seit >= offtrackEinMs) {
          a.aktiv = true; a.zaehler++;
          if (typeof vorfallMerken === 'function') vorfallMerken('off', wer);
          if (typeof knockoutLebenVerlieren === 'function') knockoutLebenVerlieren(wer);
        }
      } else {
        a.seit = null;
        if (a.wiederSeit === null) a.wiederSeit = jetzt;
        if (a.aktiv && jetzt - a.wiederSeit >= OFFTRACK_AUS_MS) a.aktiv = false;
      }
      // KEINE Anzeige: das Abseits-Schild im Cockpit gehoert Auto 1. Fuer Auto 2 steht es
      // auf dessen eigenem Schirm (siehe den Cockpit-Schirm "Auto 2").
      return;
    }
    if (abseits) {
      offtrackWiederSeit = null;
      if (offtrackSeit === null) offtrackSeit = jetzt;
      if (!offtrackAktiv && jetzt - offtrackSeit >= offtrackEinMs) {
        offtrackAktiv = true;
        offtrackZaehler++;
        // v1.5 (WIP): Vorfallkarte (98g-telemetrie-seite.js).
        if (typeof vorfallMerken === 'function') vorfallMerken('off', 1);
        if (typeof knockoutLebenVerlieren === 'function') knockoutLebenVerlieren(1);
      }
    } else {
      offtrackSeit = null;
      if (offtrackWiederSeit === null) offtrackWiederSeit = jetzt;
      if (offtrackAktiv && jetzt - offtrackWiederSeit >= OFFTRACK_AUS_MS) offtrackAktiv = false;
    }
    offtrackAnzeige();
  }

  // Die zwei Fragen von oben, jetzt mit Adressat. Fuer `wer === 1` ist es Wort fuer Wort
  // dieselbe Antwort wie vorher - deshalb rufen die acht vorhandenen Stellen weiter
  // abseitsJetzt() und offtrackGilt() und muessen nicht angefasst werden.
  // v1.4.46: meldet das Auto seit AP_ABSEITS_STOPP_MS ununterbrochen 0x00 (neben der Bahn, auf dem
  // Ruecken), gibt der Autopilot (Einfuehrungsrunde, Gelb/Anfahrt, Aufstellung) kein Gas mehr, bis
  // wieder ein gueltiger Code kommt. Gemessen an derselben Uhr wie das Abseits (offtrackSeit bzw.
  // abseits.seit je Zusatzspieler), unabhaengig von der einstellbaren Einschaltverzoegerung - kurzes
  // Abkommen in der Haarnadel (unter 1,5 s) faehrt weiter wie bisher. Nur auf der Bahn.
  const AP_ABSEITS_STOPP_MS = 1500, AP_ABSEITS_BREMSE = 0.4;
  function apAbseitsSeit(wer) {
    const zPl = wer >= 2 && typeof zusatzPlatz === 'function' ? zusatzPlatz(wer) : null;
    const seit = wer >= 2 ? (zPl && zPl.abseits ? zPl.abseits.seit : null) : offtrackSeit;
    return seit === undefined ? null : seit;
  }
  function apLangeAbseits(wer) {
    if (trackMode !== 'on') return false;
    const seit = apAbseitsSeit(wer);
    return seit !== null && rennZeitJetzt() - seit >= AP_ABSEITS_STOPP_MS;
  }
  // v1.4.48 BESTELLT: "Bei Gelb sollen die Autos, die nicht auf der Bahn sind, natuerlich auch nicht
  // fahren!" Unter Gelb/Anfahrt reichen AP_GELB_ABSEITS_MS durchgehend 0x00, wenn der letzte gueltige
  // Code eine Gerade war: das Gelb-Tempo liegt ueber der Leseschwelle (gelbZielFuer, mindestens
  // GHOST_READ_MIN), auf der Geraden liest das Auto dort jede Kachel, und 0,5 s sind gut zehn Meldungen
  // ohne Code. War der letzte Code eine Kurve oder Haarnadel, liest ein langsames Auto dort auch AUF der
  // Bahn bis ueber eine Sekunde 0x00 (die NPCs warten deshalb 1,2 bzw. 1,8 s, GHOST_OFFTRACK_KURVE_MS/
  // _HAARNADEL_MS) - dort gilt weiter AP_ABSEITS_STOPP_MS, damit das Gas in der Haarnadel nicht abstirbt.
  const AP_GELB_ABSEITS_MS = 500;
  function apGelbAbseits(wer) {
    if (trackMode !== 'on') return false;
    const seit = apAbseitsSeit(wer);
    if (seit === null) return false;
    const car = wer >= 2 ? (typeof zusatzPlatz === 'function' && zusatzPlatz(wer) ? zusatzPlatz(wer).car : null) : playerCar;
    const kurve = car && car.lastCode !== undefined && car.lastCode !== null && typeof ghostTileInfo === 'function'
      ? ghostTileInfo(car.lastCode).curve : 0;
    return rennZeitJetzt() - seit >= (kurve >= 1 ? AP_ABSEITS_STOPP_MS : AP_GELB_ABSEITS_MS);
  }
  // v1.4.48: nach einem Wechsel Ausdruck -> Bahn (bahnCodeSperre, applyScanMode) gibt der Autopilot erst Gas,
  // wenn das Auto seitdem einen gueltigen Bahncode gemeldet hat (onCarNotify loescht car.bahnCodeFehlt
  // bei allem ausser 0x00/0xff). Auf dem Boden kommt keiner, also faehrt es nicht los - auch nicht die
  // 1,5 s, die apLangeAbseits() sonst braucht, und auch nicht, wenn es dort 0xff statt 0x00 meldet.
  // Ein Rennstart (abseitsStartGnade) und die automatische Aufstellung heben die Sperre auf: dort stehen
  // die Autos absichtlich auf der Bahn, und ein stehendes Auto meldet oft keinen Code.
  function apBahnCodeFehlt(wer) {
    if (trackMode !== 'on') return false;
    const car = wer >= 2 ? (typeof zusatzPlatz === 'function' && zusatzPlatz(wer) ? zusatzPlatz(wer).car : null) : playerCar;
    return !!(car && car.bahnCodeFehlt);
  }
  // ---- RENNSTART: ALTES ABSEITS ZAEHLT NICHT (v1.4.48) ------------------------------------------
  // GEMELDET: "Autos sollten die ersten 2 s eines Rennens toleriert werden, wenn sie noch von einem
  // Vorrennen oder so als 'neben der Bahn' registriert sind ... mein Auto faehrt langsamer los, weil es
  // noch 'neben der Strecke' anzeigt, obwohl ich es auf die Strecke gestellt habe." Der Abseits-Zustand
  // ist eine Uhr je Auto, die nur Meldungen zuruecksetzen: ein Auto, das hochgehoben und hingestellt
  // wurde und im Stand weiter 0x00 meldet (oder nichts Neues), trug das Abseits ins naechste Rennen -
  // samt Gasdeckel (OFFTRACK_GAS), Anzeige und Auto-Gelb. Beim Countdown und beim Gruen wird es deshalb
  // fuer alle Fahrerautos geloescht, und START_ABSEITS_GNADE_MS lang zaehlt 0x00 nicht (offtrackMelden).
  // Danach gilt die normale Logik: wer dann noch 0x00 meldet, ist nach der Entprellung abseits.
  const START_ABSEITS_GNADE_MS = 2000;
  var abseitsGnadeBis = 0;   // var: offtrackMelden() steht weiter oben
  function abseitsInStartGnade() { return rennZeitJetzt() < abseitsGnadeBis; }

  // ---- SCHUETTELN STELLT EIN FAHRERAUTO WIEDER AUF DIE BAHN (v1.4.52) ----------------------------------
  // GEMELDET (zu 1.4.51): "Bleibt ein Auto unter Gelb auf der Geraden stehen und meldet im Stand 'kein
  // Code', gibt der Autopilot ihm erst wieder Gas, wenn es einen Code liest - nein. Es sollte wie sonst
  // auch so funktionieren, dass es losfaehrt, sobald ich es auf die Bahn stelle und 'schuettele', weil
  // dabei der Gyro ausschlaegt." Wie das Entparken der NPCs: shakeNotify() (90-ghosts.js) hoert bei einem
  // Fahrerauto genau dann zu, wenn es fuer den Autopiloten als neben der Bahn gilt
  // (spielerSchuettelBereit) - dieselbe Lernphase, derselbe Ruhewert, dieselbe Schwelle. Ein Auto, das
  // faehrt (auch ueber Randsteine), ist nie in diesem Zustand, und ein abgeflogenes, das still liegt,
  // erreicht die Schwelle nicht, solange es niemand anhebt.
  // Ausgeloest: die Bahncode-Sperre faellt, die Abseits-Uhr beginnt neu, und SCHUETTEL_ANFAHR_MS lang
  // zaehlt 0x00 nicht (das Auto steht noch und liest im Stand nichts). Danach gilt die normale Logik:
  // 0,5 s (Gerade) bzw. 1,5 s (Kurve) 0x00, und es steht wieder.
  const SCHUETTEL_ANFAHR_MS = 1500;
  var schuettelGnadeBis1 = 0;   // var: offtrackMelden() steht weiter oben
  function spielerSchuettelNr(car) {
    if (!car) return 0;
    if (car === playerCar) return 1;
    return typeof zweiSpieler !== 'undefined' && zweiSpieler && typeof spielerNrVon === 'function'
      ? Math.max(0, spielerNrVon(car) | 0) : 0;
  }
  // Die Spielernummer, wenn dieses Auto gerade per Schuetteln "aufgehoben" werden kann, sonst 0.
  function spielerSchuettelBereit(car) {
    if (trackMode !== 'on') return 0;
    const nr = spielerSchuettelNr(car);
    if (nr < 1) return 0;
    if (car.bahnCodeFehlt) return nr;
    const seit = apAbseitsSeit(nr);
    return seit !== null && rennZeitJetzt() - seit >= AP_GELB_ABSEITS_MS ? nr : 0;
  }
  function spielerGeschuettelt(nr, car) {
    const jetzt = rennZeitJetzt();
    car.bahnCodeFehlt = false;
    car.schuettelAt = jetzt;
    if (nr >= 2) {
      const a = zusatzPlatz(nr).abseits;
      a.seit = null; a.wiederSeit = null; a.aktiv = false; a.gnadeBis = jetzt + SCHUETTEL_ANFAHR_MS;
    } else {
      offtrackSeit = null; offtrackWiederSeit = null; offtrackAktiv = false;
      schuettelGnadeBis1 = jetzt + SCHUETTEL_ANFAHR_MS;
      try { offtrackAnzeige(); } catch (e) { /* egal */ }
    }
    log((nr >= 2 ? 'Spieler ' + nr : 'Spieler 1') + ': geschuettelt, wieder auf der Bahn - der Autopilot faehrt an.', 'info');
  }
  function abseitsStartGnade() {
    const jetzt = rennZeitJetzt();
    abseitsGnadeBis = jetzt + START_ABSEITS_GNADE_MS;
    bahnCodeSperre(false);
    offtrackSeit = null; offtrackWiederSeit = null; offtrackAktiv = false;
    if (typeof zusatzPlaetze === 'function') {
      for (const z of zusatzPlaetze()) if (z && z.abseits) { z.abseits.seit = null; z.abseits.wiederSeit = null; z.abseits.aktiv = false; }
    }
    // NPCs: die laufende Abflug-Bestaetigung vergessen und dieselbe Frist; geparkte hebt startGhost() auf.
    if (typeof garage !== 'undefined') {
      for (const c of garage) {
        const g = c && c.ghost;
        if (!g || c.parked || g.nurOrt) continue;
        g.offSince = 0;
        g.gnadeBis = Math.max(g.gnadeBis || 0, jetzt + START_ABSEITS_GNADE_MS);
      }
    }
    try { offtrackAnzeige(); } catch (e) { /* beim Laden */ }
  }
  function abseitsJetztFuer(wer) {
    if (wer >= 2) return zusatzPlatz(wer).abseits.aktiv && trackMode === 'on';
    return abseitsJetzt();
  }

  // v1.8.95 BESTELLT: "Standardmäßig sollen virtuelle Autos neben der Strecke nicht ausgebremst werden." In der virtuellen Fahrt
  // gilt der Gasdeckel neben der Bahn nur mit dem Schalter (Optionen > Virtuell > Kein Tempoverlust neben der Bahn); das echte Auto
  // bleibt wie es war.
  function offtrackVirtuellFrei() {
    try { return typeof vfAktiv === 'function' && vfAktiv() && typeof vfAbseitsBremseAn === 'function' && !vfAbseitsBremseAn(); } catch (e) { return false; }
  }
  function offtrackGiltFuer(wer) {
    return offtrackEffekt && abseitsJetztFuer(wer) && !offtrackVirtuellFrei();
  }

  function abseitsZaehlerFuer(wer) {
    return wer >= 2 ? zusatzPlatz(wer).abseits.zaehler : offtrackZaehler;
  }

  // Wirkt nur im Bahn-Modus. Im Ausdruck-Modus ist der Streckensensor abgeschaltet
  // (gemessen 0 Lesungen in 551 Fahrmeldungen), Byte 12 steht dort praktisch immer auf
  // 0x00 - die Drosselung wuerde also IMMER greifen, und man wuerde den Fehler beim Motor
  // suchen.
  // ZWEI FRAGEN, die vorher eine waren:
  //
  //   abseitsJetzt()  - liegt das Auto neben der Bahn? Eine Tatsache, kein Schalter.
  //   offtrackGilt()  - soll die DROSSELUNG greifen? Die Tatsache plus ihr eigener Schalter.
  //
  // Getrennt, weil das Brummen bis v0.4.55 in derselben Klammer sass: wer die Drosselung
  // abschaltete, verlor auch die Rueckmeldung, obwohl er sie nicht abgeschaltet hatte. Das
  // Brummen haengt jetzt allein am Vibrationsschalter, die Drosselung allein am eigenen.
  function abseitsJetzt() {
    return offtrackAktiv && trackMode === 'on';
  }

  function offtrackGilt() {
    return offtrackEffekt && abseitsJetzt() && !offtrackVirtuellFrei();
  }

  function offtrackAnzeige() {
    const el = $('gt3-offtrack');
    if (!el) return;
    // Nur ein- und ausblenden, den TEXT nie umschreiben. Hier stand einmal
    // t('ABSEITS \u00b7 GAS ' + Prozent + '%') - ein dynamischer Woerterbuchschluessel, und
    // solche gibt es hier nicht: nachgeschlagen werden ganze Textknoten. Eine Aenderung an
    // OFFTRACK_GAS haette die Uebersetzung still ausfallen lassen.
    const an = offtrackGilt();
    if (el.dataset.an === (an ? '1' : '0')) return;   // nur bei Wechsel anfassen
    el.dataset.an = an ? '1' : '0';
    el.style.display = an ? 'block' : 'none';
  }

  // Ist das Auto neben der Bahn? Die entprellte Antwort, und ausdruecklich OHNE
  // offtrackEffekt und ohne den Bahn-Modus - das sind Fragen der Drosselung, nicht der Lage.
  // Die Boxengasse im Modus "Neben der Strecke" liest sie, um zu entscheiden, ob ein
  // angeforderter Stopp anfangen darf.
  function istAbseits() { return offtrackAktiv; }

  if ($('setting-offtrack-delay')) {
    const zeigeVerzoegerung = () => {
      $('setting-offtrack-delay-val').textContent = offtrackEinMs === 0
        ? 'sofort' : (offtrackEinMs / 1000).toFixed(1) + ' s';
    };
    offtrackEinMs = Math.round(parseFloat($('setting-offtrack-delay').value) * 1000);
    zeigeVerzoegerung();
    $('setting-offtrack-delay').addEventListener('input', (e) => {
      offtrackEinMs = Math.round(parseFloat(e.target.value) * 1000);
      zeigeVerzoegerung();
      // Die laufende Uhr NICHT zuruecksetzen: wer den Regler waehrend eines Abflugs
      // verschiebt, soll die neue Schwelle sofort auf die schon vergangene Zeit angewandt
      // sehen und nicht von vorn zaehlen.
      offtrackAnzeige();
    });
  }

  if ($('setting-offtrack')) {
    offtrackEffekt = $('setting-offtrack').checked;
    $('setting-offtrack').addEventListener('change', (e) => {
      offtrackEffekt = e.target.checked;
      offtrackAnzeige();
    });
  }

  // Der laufende Wert des Tankdeckels, siehe fuelCutTarget() in 70-race.js. 1 = offen.
  let fuelCut = 1;

  function physicsStep() {
    if (rennPauseAktiv()) return;
    // v1.0.25: im Modus "Aus" (Fahrgefuehl RC) nur dann rechnen, wenn der Autopilot faehrt -
    // siehe autopilotGreiftFuer(). Beim Einstieg steht das Modell noch auf dem Tempo von
    // vorher; es bekommt deshalb das, was der Stick gerade verlangt, als Startwert.
    physApTakt = false;
    if (!physicsEnabled) {
      if (!autopilotGreiftFuer(1)) { if (apVorher) apUebergabe(); apVorher = false; physLastTime = null; return; }
      physApTakt = true;
      if (physLastTime === null) apEinstieg(physEngine, typeof rcLage !== "undefined" ? rcLage.wert : throttleY);
    }
    const now = performance.now();
    const dt = physLastTime ? Math.min(0.25, (now - physLastTime) / 1000) : CONTROL_SEND_INTERVAL_MS / 1000;
    physLastTime = now;
    // Derated, not raw. Braking is left alone: brakes do not care how much fuel is left,
    // and a damaged car that cannot slow down would be the opposite of a limp mode.
    //
    // DIE RAMPE DES LEEREN TANKS laeuft hier, weil dies die einzige Stelle mit einem
    // verlaesslichen dt ist - dasselbe Argument, das weiter unten fuer die gefahrene Strecke
    // steht. Ein Tank, der leer wird, nimmt das Gas damit ueber knapp zwei Sekunden weg
    // statt in einem Takt, und die Simulation rollt aus.
    const cutZiel = fuelCutTarget();
    if (cutZiel > fuelCut) fuelCut = cutZiel;   // Tanken wirkt sofort
    else fuelCut += (cutZiel - fuelCut) * (1 - Math.exp(-dt / FUEL_CUT_TAU));
    // DIE KENNLINIE ZUERST, vor Tank und Schaden. Sie beschreibt, was der Daumen
    // MEINT; Tank und Schaden beschreiben, was das Auto daraus machen kann. Andersherum
    // wuerde die Kennlinie einen halbleeren Tank mitkruemmen.
    //
    // Nur nach vorn: die Bremse hat ihre eigene Kennlinie, und ein Bremspedal, das sich
    // je nach Gaseinstellung anders anfuehlt, waere eine Falle.
    const gasEingabe = (typeof pitThrottleLock !== 'undefined' && pitThrottleLock) ? 0 : throttleY;
    const gasKurve = gasKennlinie(Math.max(0, gasEingabe), physEngine.config.throttleGamma);
    let rawThrottle = fuelDamageDerate(gasKurve, fuelCut);
    let rawBrake = gasKennlinie(Math.max(0, -throttleY), physEngine.config.brakeGamma);
    // Der rohe Lenk-Input geht unveraendert durch. Steht die Fahrhilfe auf 'quer' (siehe
    // driverAssistAktiv() oben), aendert das NICHT diese Zahl, sondern nur, wie das Auto
    // sie versteht: modeBytes gehen dann mit hinaus (spielerOrtTick in 90-ghosts.js), und
    // dieselbe Zahl wird zur Querlage statt zum Lenkwinkel.
    //
    // NUR 'voll' greift in die Zahl ein, und nur dann, wenn die modeBytes wirklich
    // hinausgehen - die Begruendung steht bei fahrhilfeVollGilt(). In 'aus' und 'quer' ist
    // diese Zeile dieselbe wie vorher.
    let steer = fahrhilfeVollGilt() ? 0 : steerX;
    // v2.0.55: Carrera Hybrid Boxengasse im Mitlenken-Modus ('quer' / 'voll'):
    // gezielter Rechtseinschlag (+1.0) in das Firmware-Einparkmakro bzw. gerades Ausfahren ohne Pit-Loop.
    if (typeof pitBoxMitlenkLenk === 'function') steer = pitBoxMitlenkLenk(steer);
    // Bei gelber Flagge und in der Einfuehrungsrunde faehrt das Auto selbst. Siehe
    // autopilotGrund() fuer die zwei Gruende und autopilot() fuer die Regelung.
    const ap = autopilot(rawBrake);
    if (!ap && apVorher) apUebergabe();
    apVorher = !!ap;
    // VIRTUELLE FAHRT (aus PR 4 von gnen54, GEMELDET: "bei Gelb faehrt das Auto selbst los, stoppt und
    // will zurueck auf die Bahn"): dort faehrt der Autopilot NICHT selbst, er DECKELT nur - Gas hoechstens
    // so viel, wie er geben wuerde, Bremse mindestens so viel. Ohne Gas des Fahrers bleibt das Auto stehen,
    // und die LENKUNG bleibt beim Fahrer. Beim echten Auto uebernimmt der Autopilot beides - die normale
    // Gelb-Regel bleibt unangetastet.
    const apVf = !!ap && typeof vfAktiv === 'function' && vfAktiv();
    if (apVf) {
      rawThrottle = Math.min(rawThrottle, ap.throttle);
      rawBrake = Math.max(rawBrake, ap.brake);
    } else if (ap) {
      rawThrottle = ap.throttle;
      rawBrake = ap.brake;
      // Die Lenkung nur, wenn er sie fuehren DARF - siehe `lenkt` in autopilot().
      if (ap.lenkt) steer = ap.steer;
    }
    physApLenkt = !!(ap && ap.lenkt);
    // Abseits der Bahn gedeckelt, und zwar VOR der Physik. Genau das war der Fehler beim
    // Gasfaktor: er wirkte nach der Physik auf die Ausgabe, der Tacho zeigte volles Tempo
    // und das Auto fuhr langsamer. Hier sagen Anzeige und Auto dasselbe.
    // v2.0.55: Fuer echte Autos mit neuer Firmware NICHT die Beschleunigung aus dem Stand
    // abwuergen (sonst kommt das echte Auto abseits nicht mehr vom Fleck!): volles Anfahrgas
    // bis zum Abseits-Tempolimit, erst ab dort sanft auf das Abseits-Tempo deckeln.
    if (offtrackGilt()) {
      const istVfOff = typeof vfAktiv === 'function' && vfAktiv();
      if (istVfOff) {
        rawThrottle = Math.min(rawThrottle, OFFTRACK_GAS);
      } else {
        const offMaxKmh = (physEngine.config.topSpeedKmh || 4.0) * OFFTRACK_GAS;
        const vOff = Math.abs(physEngine.state.speedKmh || 0);
        if (vOff >= offMaxKmh) rawThrottle = Math.min(rawThrottle, OFFTRACK_GAS);
        else if (vOff > offMaxKmh * 0.85) {
          const uOff = (vOff - offMaxKmh * 0.85) / Math.max(0.05, offMaxKmh * 0.15);
          rawThrottle = Math.min(rawThrottle, 1 - (1 - OFFTRACK_GAS) * uOff);
        }
      }
    }
    // Fruehstart-Strafe (70-race.js): kurz kein Gas und bremsen. try, weil der Takt schon laeuft,
    // bevor 70-race.js seine Konstanten angelegt hat (temporale Todeszone beim Laden).
    let startSperre1 = false;
    try {
      if (fruehstartStrafeAktiv(1)) { rawThrottle = 0; rawBrake = Math.max(rawBrake, FRUEHSTART_BREMSE); }
      // Ampel rot (v1.3.115 / v2.0.45): Gas am Antrieb bleibt gesperrt (Auto steht fest).
      // Im Leerlauf (driveMode === 'neutral') oder ohne Fruehstart-Strafe ist Motorheulen straffrei;
      // im Gang mit aktiver Strafe zaehlt es weiter als Fruehstart, heult aber hoerbar auf.
      const ampelSperre1 = fruehstartGasSperre(1);
      const vfSperre1 = typeof VF !== 'undefined' && VF && VF.aktiv && typeof vfNpcStartGesperrt === 'function' && vfNpcStartGesperrt();
      if (ampelSperre1 || vfSperre1) {
        startSperre1 = true;
        if (ampelSperre1) {
          const straffrei1 = physEngine.state.driveMode === 'neutral' || (typeof fruehstartStrafe === 'function' && fruehstartStrafe() === 'keine');
          if (!straffrei1) fruehstartGasPruefen(1, throttleY);
        }
        rawThrottle = 0;
      }
      // Derby bei 0 % (v0.9.16): das Auto bleibt stehen - vorher wurde nur das Tempo EINMAL auf
      // null gesetzt, danach fuhr es mit dem Gas weiter.
      if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft && derbyTot1) { rawThrottle = 0; rawBrake = 1; }
    } catch (e) { /* beim Laden */ }
    // ... und das Brummen an seinem. padRumble() prueft rumbleOn selbst, also steht hier nur
    // die Frage, OB gebrummt werden soll - nicht, ob der Nutzer Vibration will.
    if (abseitsJetzt()) {
      const jetzt = rennZeitJetzt();
      if (jetzt - offtrackRumbleAt >= OFFTRACK_RUMBLE_MS - 40) {
        offtrackRumbleAt = jetzt;
        // Dauerhaft und schwach, nicht ein Stoss wie beim Crash: ein Dauerrumble in
        // Crash-Staerke ist nach fuenf Sekunden nur noch nervig. Der schwache Motor traegt
        // mehr, das fuehlt sich nach Schotter an und nicht nach Aufprall.
        padRumble(0.12, 0.34, OFFTRACK_RUMBLE_MS, 'abseits');
      }
    }
    // Windschatten: gemessen wird in 90-ghosts.js (nur dort ist bekannt, wo die anderen
    // Autos sind), uebernommen wird hier. MIT Zeitkonstante - ein Windschatten, der zwischen
    // zwei Takten von 0 auf 1 springt, ist ein Grip-Sprung, und den spuert man als Ruck.
    //
    // Der Aufruf ist defensiv, weil 90-ghosts.js SPAETER gebaut wird: zur Ladezeit waere ein
    // direkter Zugriff die temporale Todeszone, zur Laufzeit ist er unproblematisch.
    const ziel = (typeof dirtyAirLevel === 'function') ? dirtyAirLevel() : 0;
    const ps = physEngine.state;
    ps.dirtyAir += (ziel - ps.dirtyAir) * Math.min(1, dt * 4);
    if (typeof lcEchtAutoFuer === 'function') {
      const m1 = (typeof playerCar !== 'undefined' && playerCar && typeof carModellWert === 'function')
        ? carModellWert(playerCar.modellId) : '';
      physEngine.lcAutoId = lcEchtAutoFuer(m1);
    }
    let noAutoRev1 = startSperre1 || (typeof pitThrottleLock !== 'undefined' && !!pitThrottleLock)
      || (typeof gasBremseAn === 'function' && gasBremseAn());
    try {
      if (fruehstartStrafeAktiv(1)) noAutoRev1 = true;
      if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft && derbyTot1) noAutoRev1 = true;
    } catch (e) { /* beim Laden */ }
    const out = (typeof VF !== 'undefined' && VF && VF.aktiv && VF.rallye && typeof vfRallyePhysikAusgabe === 'function')
      ? vfRallyePhysikAusgabe(physEngine.state, steer, rawThrottle, rawBrake, headlightsOn)
      : physEngine.update({ steering: steer, throttle: rawThrottle, brake: rawBrake,
                            headlights: headlightsOn, apFaehrt: !!ap, noAutoRev: noAutoRev1 }, dt);
    // v2.0.45: Motorheulen beim Start (Spieler 1, Echt & Virtuell) - Motor dreht mit dem Pedal hoch,
    // aber motorPWM und speedKmh bleiben strikt 0 (kein Losrollen vor Gruen).
    const heulBlock1 = (typeof VF !== 'undefined' && VF && VF.aktiv && (VF.laedt || VF.hubschrauber))
      || (typeof rennintroAktiv === 'function' && rennintroAktiv());
    if (startSperre1 && !heulBlock1 && typeof startHeulenAn !== 'undefined' && startHeulenAn && typeof startHeulenAnwenden === 'function') {
      startHeulenAnwenden(physEngine, Math.max(0, gasEingabe), dt);
      out.motorPWM = 0;
    } else if (physEngine.state.startHeulRpm && typeof startHeulenAus === 'function') {
      startHeulenAus(physEngine);
    }
    pacejkaRueckmeldung(physEngine, 1);
    // Telemetrie: etwa 10 Proben je Sekunde (Tempo, Gas, Bremse, Gang, Lenkung).
    if (typeof teleProbe === 'function') teleProbe(rawThrottle, rawBrake);
    // v1.1.3: Fahrstil-Kennwerte (97b-fahrstil.js), nur selbst gefahren - nicht unter dem Autopiloten.
    if (typeof fahrstilTakt === 'function' && !apVorher) fahrstilTakt(rawThrottle, rawBrake, steer, dt);
    // Nur die LICHTER hier - sie gehen ins Paket. Das Cockpit malt cockpitNachSenden() nach
    // dem Absetzen (20-protocol.js, controlHeartbeat).
    const lamp = resolveLights(out.lights.head, out.lights.brake);
    raceLampHead = lamp.head;
    cockpitMalFaellig = true;
    // Gefahrene Strecke mitzaehlen, siehe 97-sessions.js. Hier und nicht dort, weil dies
    // der einzige Ort mit einem verlaesslichen dt ist - und ausdruecklich OHNE
    // Speicherzugriff: localStorage ist synchron und wuerde den 45-ms-Sendetakt stoeren.
    // v0.9.25: das Modelltempo (km/h auf der Bahn), NICHT mal REAL_SCALE - trackDistance()
    // skaliert selbst (siehe sessionKmKorrigieren in 97-sessions.js).
    // v0.9.87: nur mit verbundenem Auto - ohne zaehlte die Simulation im Leerlauf mit.
    if (typeof playerCar !== 'undefined' && playerCar) trackDistance(physEngine.state.speedKmh, dt);
    physOutSteer = out.servoAngle;
    physOutThrottle = out.motorPWM;
    // v1.0.37: Einlenk-Takt beim Einparken direkt aufs Lenkbyte (am Modell vorbei).
    if (ap && typeof ap.radLenk === 'number') physOutSteer = ap.radLenk;
    // v1.1.30: das Gas der aufgenommenen Einparkfolge, das Modelltempo laeuft mit.
    if (ap && typeof ap.radGas === 'number') {
      physOutThrottle = ap.radGas;
      physEngine.state.speedKmh = ap.radGas * physEngine.config.topSpeedKmh;
      physEngine.state.virtualSpeed = ap.radGas;
    }
  }

  // ====================================================================================
  // DIE FAHRPHYSIK VON SPIELER 2
  // ====================================================================================
  //
  // ABSICHTLICH SCHMAL. physicsStep() darueber ist gewachsen, weil es alles traegt, was am
  // Fahrerauto haengt: Tank und Schaden, den Autopiloten unter Gelb, die Drosselung abseits
  // der Bahn, das Rumpeln im Controller, den Windschatten und die gefahrene Strecke. Jede
  // dieser Groessen haengt an der ORTUNG des Fahrerautos (spielerOrt in 90-ghosts.js) oder
  // an einem Zaehler, den es nur einmal gibt.
  //
  // Diese Funktion rechnet deshalb genau das, was "beide koennen fahren" braucht:
  // Gaskennlinie, Fahrphysik, Anzeige. Was Spieler 2 in dieser Fassung NICHT hat, steht
  // wortwoertlich im Hilfetext der Kachel, damit es niemand sucht:
  //
  //   kein Sprit und kein Schaden   sie sind globale Zaehler (70-race.js) und waeren fuer
  //                                zwei Autos zwei Zaehler. Ungleiche Regeln waeren
  //                                schlimmer als keine: der Modus soll fair sein.
  //   kein Autopilot unter Gelb     er greift auf die Ortung des Fahrerautos zu
  //   keine Abseits-Drosselung      dieselbe Ortung
  //   kein Windschatten            dito
  //
  // Was er HAT: eine eigene Physikinstanz, also eigene Gaenge, eigene Drehzahl, eigenes
  // Tempo, eigene Reifen- und Bremsentemperatur - alles, was den Wagen fahren laesst.
  function physicsStepVon(z) {
    // v1.7.116: in der Pause den Zeitstempel verwerfen, sonst grosses dt beim Weiterfahren.
    if (rennPauseAktiv()) { z.lastTime = null; return; }
    z.apTakt = false; z.apLenkt = false;
    // v1.2.4: eigener Modus je Spieler (spielerPhysikAn, 49-spieler.js).
    if (!spielerPhysikAn(z)) {
      if (!autopilotGreiftFuer(z.nr)) { if (z.apVorher) apUebergabeVon(z); z.apVorher = false; z.lastTime = null; return; }
      z.apTakt = true;
      if (z.lastTime === null) apEinstieg(z.motor, Math.max(0, z.throttle || 0));
    }
    const now = performance.now();
    const dt = z.lastTime ? Math.min(0.25, (now - z.lastTime) / 1000)
                             : CONTROL_SEND_INTERVAL_MS / 1000;
    z.lastTime = now;
    // Dieselbe Kennlinie und derselbe Regler wie bei Spieler 1: der Daumen soll sich auf
    // beiden Pads gleich anfuehlen.
    const gasKurve = gasKennlinie(Math.max(0, z.throttle), z.motor.config.throttleGamma);
    // ---- ABSEITS DER BAHN AUCH FUER AUTO 2 --------------------------------------------
    //
    // VOR der Physik, genau wie bei Auto 1 - und die Begruendung dort ist es wert,
    // wiederholt zu werden: ein Gasfaktor NACH der Physik zeigte im Tacho volles Tempo,
    // waehrend das Auto langsamer fuhr. Hier sagen Anzeige und Auto dasselbe.
    let gas = gasKurve;
    // ---- SCHADEN KOSTET LEISTUNG, AUCH BEI AUTO 2 ---------------------------------
    //
    // Dieselbe Kennlinie wie bei Auto 1: bis zu 30 Prozent weniger Gas mit dem Schaden,
    // halbe Leistung im Totalschaden, und darunter ein BODEN - sonst liegt der Notlauf
    // unter minMoveThrottle, und dort zuckt das Auto statt zu fahren.
    //
    // ---- UND DER EIGENE TANK, seit v0.6.48 ----------------------------------------
    //
    // Hier stand als zweites Argument eine feste 1 mit dem Vermerk "der eigene Tank kommt
    // im naechsten Schritt". Jetzt ist er da: der Verbrauch laeuft in tankZweiTick(), die
    // Rampe des leeren Tanks in tankZweiCutRampe() - hier, weil dies die einzige Stelle mit
    // einem verlaesslichen dt ist, dasselbe Argument wie bei Auto 1.
    //
    // REIHENFOLGE WIE BEI AUTO 1: erst die Kennlinie (sie beschreibt, was der Daumen
    // MEINT), dann Tank und Schaden (sie beschreiben, was das Auto daraus machen kann).
    // Andersherum wuerde die Kennlinie einen halbleeren Tank mitkruemmen.
    fuelTankTick(z.throttle, z.nr);
    gas = fuelDamageDerate(gas, tankCutRampeVon(z, dt), z.nr);
    // ---- BOXENSTOPP, seit v0.6.54 -------------------------------------------------
    //
    // Der Takt zuerst, der Deckel danach: der Takt entscheidet ueber die Lage (angefordert,
    // Service, aus), und der Deckel liest sie. Umgekehrt haette der Deckel einen Takt lang
    // die alte Lage.
    //
    // EIN EIGENER DECKEL, weil der von Auto 1 ueber topSpeedScale in sendControlValue()
    // laeuft - und diesen Weg nimmt Auto 2 nicht (es geht ueber writeToCar, wie ein Ghost).
    boxTickVon(z);
    gas = Math.min(gas, boxDeckelVon(z));
    // ---- GELBE FLAGGE UND EINFUEHRUNGSRUNDE, seit v0.6.53 -------------------------
    //
    // Der wertvollste der offenen Punkte, und der Grund ist einfach: ohne ihn faehrt
    // Auto 2 bei Gelb mit Vollgas in eine Kolonne, die alle anderen gerade einhalten.
    // Eine gelbe Flagge, die fuer ein Auto im Feld nicht gilt, ist keine.
    //
    // DIESELBE Reihenfolge wie bei Auto 1: der Autopilot setzt Gas und Bremse NACH Tank
    // und Schaden. Ein Notlauf bleibt ein Notlauf, auch unter Gelb.
    // v1.1.3: Selbstlenkung "voll" auch fuer Spieler 2/3 (je Auto einstellbar, siehe fahrhilfeVollGilt).
    let lenkung = fahrhilfeVollGilt(z.car) ? 0 : z.steer;
    let bremse = gasKennlinie(Math.max(0, -z.throttle), z.motor.config.brakeGamma);
    const ap2 = autopilot(bremse, z.nr);
    if (!ap2 && z.apVorher) apUebergabeVon(z);   // v1.7.140: Uebergabe ohne Temposprung auch fuer Spieler 2/3
    z.apVorher = !!ap2; z.apLenkt = !!(ap2 && ap2.lenkt);
    if (ap2) {
      gas = ap2.throttle;
      bremse = ap2.brake;
      // Die Lenkung nur, wenn er sie fuehren DARF - siehe `lenkt` in autopilot().
      if (ap2.lenkt) lenkung = ap2.steer;
    }
    if (offtrackGiltFuer(z.nr)) {
      const istVfOffZ = typeof vfAktiv === 'function' && vfAktiv();
      if (istVfOffZ) {
        gas = Math.min(gas, OFFTRACK_GAS);
      } else {
        const offMaxZ = (z.motor.config.topSpeedKmh || 4.0) * OFFTRACK_GAS;
        const vOffZ = Math.abs(z.motor.state.speedKmh || 0);
        if (vOffZ >= offMaxZ) gas = Math.min(gas, OFFTRACK_GAS);
        else if (vOffZ > offMaxZ * 0.85) {
          const uOffZ = (vOffZ - offMaxZ * 0.85) / Math.max(0.05, offMaxZ * 0.15);
          gas = Math.min(gas, 1 - (1 - OFFTRACK_GAS) * uOffZ);
        }
      }
    }
    let startSperreZ = false;
    try {
      if (fruehstartStrafeAktiv(z.nr)) { gas = 0; bremse = Math.max(bremse, FRUEHSTART_BREMSE); }
      // Ampel rot (v1.3.115 / v2.0.45): Gas gesperrt; im Leerlauf (N) oder ohne Strafe straffreies Motorheulen.
      const ampelSperreZ = fruehstartGasSperre(z.nr);
      const vfSperreZ = typeof VF !== 'undefined' && VF && VF.aktiv && typeof vfNpcStartGesperrt === 'function' && vfNpcStartGesperrt();
      if (ampelSperreZ || vfSperreZ) {
        startSperreZ = true;
        if (ampelSperreZ) {
          const straffreiZ = (z.motor && z.motor.state && z.motor.state.driveMode === 'neutral') || (typeof fruehstartStrafe === 'function' && fruehstartStrafe() === 'keine');
          if (!straffreiZ) fruehstartGasPruefen(z.nr, z.throttle);
        }
        gas = 0;
      }
      if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft && z.derbyTot) { gas = 0; bremse = 1; }
    } catch (e) { /* beim Laden */ }
    if (boxGesperrtVon(z)) gas = 0;   // Raeder ab: auch der Autopilot unter Gelb faehrt nicht los
    // Und das Rumpeln, an seinen eigenen Pad. Bis v0.6.45 waere es der Pad von Spieler 1
    // gewesen; jetzt hat jeder Stoss eine Adresse.
    if (abseitsJetztFuer(z.nr)) {
      const jetzt = rennZeitJetzt();
      if (jetzt - z.rumbleAt >= OFFTRACK_RUMBLE_MS - 40) {
        z.rumbleAt = jetzt;
        padRumble(0.12, 0.34, OFFTRACK_RUMBLE_MS, 'abseits', z.nr);
      }
    }
    if (typeof lcEchtAutoFuer === 'function') {
      const mz = (z && z.car && typeof carModellWert === 'function') ? carModellWert(z.car.modellId) : '';
      z.motor.lcAutoId = lcEchtAutoFuer(mz);
    }
    let noAutoRevZ = startSperreZ || boxGesperrtVon(z) || (typeof gasBremseAn === 'function' && gasBremseAn());
    try {
      if (fruehstartStrafeAktiv(z.nr)) noAutoRevZ = true;
      if (typeof derbyLaeuft !== 'undefined' && derbyLaeuft && z.derbyTot) noAutoRevZ = true;
    } catch (e) { /* beim Laden */ }
    const out = z.motor.update({ steering: lenkung, throttle: gas,
                                     brake: bremse,
                                     headlights: z.licht, apFaehrt: !!ap2, noAutoRev: noAutoRevZ }, dt);
    const heulBlockZ = (typeof VF !== 'undefined' && VF && VF.aktiv && (VF.laedt || VF.hubschrauber))
      || (typeof rennintroAktiv === 'function' && rennintroAktiv());
    if (startSperreZ && !heulBlockZ && typeof startHeulenAn !== 'undefined' && startHeulenAn && typeof startHeulenAnwenden === 'function') {
      startHeulenAnwenden(z.motor, Math.max(0, z.throttle || 0), dt);
      out.motorPWM = 0;
    } else if (z.motor && z.motor.state && z.motor.state.startHeulRpm && typeof startHeulenAus === 'function') {
      startHeulenAus(z.motor);
    }
    pacejkaRueckmeldung(z.motor, z.nr);
    // Der Motorton von Auto 2, aus SEINER Drehzahl - dieselbe Zahl, die seine Anzeige
    // bekommt. Defensiv gerufen, weil 80-sound.js SPAETER gebaut wird: zur Laufzeit ist die
    // Funktion da, zur Ladezeit waere ein Zugriff die temporale Todeszone.
    if (z.nr === 2) { if (typeof updateEngineSound2 === 'function') updateEngineSound2(); }
    else if (typeof updateEngineSoundVon === 'function') updateEngineSoundVon(z);
    z.outSteer = (ap2 && typeof ap2.radLenk === 'number') ? ap2.radLenk : out.servoAngle;
    if (ap2 && typeof ap2.radGas === 'number') {
      z.outThrottle = ap2.radGas;
      z.motor.state.speedKmh = ap2.radGas * z.motor.config.topSpeedKmh;
      z.motor.state.virtualSpeed = ap2.radGas;
    } else {
      z.outThrottle = out.motorPWM;
    }
    z.outBrake = out.lights.brake;
  }
  function physicsStep2() { physicsStepVon(zusatzPlatz(2)); }

  // Beim Umschalten die Einstellungen uebernehmen. Die rund sechzig Regler im Optionentab
  // schreiben nur auf physEngine.config; sie zu verdoppeln waere ein zweiter Ort fuer jede
  // Zahl. Also wird hier kopiert, und zwar bei JEDEM Einschalten - wer zwischendurch am
  // Fahrgefuehl gedreht hat, bekommt es fuer beide Autos.
  //
  // Die Gangtabelle wird MIT kopiert, aber als eigene Objekte: derselbe Satz Zahlen, nicht
  // dieselben Objekte. Sonst schriebe ein Schaltvorgang von Spieler 2 in die Gaenge von
  // Spieler 1 (genau diese Falle steht bei den Ghosts schon einmal beschrieben).
  function physEngine2Abgleichen() {
    // v1.2.4: waehrend ein Preset fuer einen Zusatzspieler durchgerechnet wird (presetSchnappschuss), stehen
    // die Regler kurz auf einem fremden Stand - nicht abgleichen.
    if (typeof window.__presetSchnappLaeuft === 'function' && window.__presetSchnappLaeuft()) return;
    Object.assign(physEngine2.config, physEngine.config);
    if (Array.isArray(physEngine.config.gears)) {
      physEngine2.config.gears = physEngine.config.gears.map(g => Object.assign({}, g));
    }
    spielerGefuehlUeberlagern(2, physEngine2);
    // Und die weiteren Plaetze (v0.9.17): dieselbe Abstimmung fuer alle.
    for (let n = 3; n <= SPIELER_MAX; n++) zusatzMotorAbgleichen(zusatzPlatz(n).motor);
  }

  // ---- GLOBALE EINSTELLUNGEN GELTEN FUER BEIDE AUTOS ---------------------------------
  //
  // BESTELLT: "Globale einstellungen gelten für beide autos gleichermaßen: fahrgefühl
  // optionen, ob tank etc. an/aus".
  //
  // Bis v0.6.55 kopierte physEngine2Abgleichen() die Abstimmung nur BEIM ANSCHALTEN des
  // Modus. Wer danach am Fahrgefuehl drehte, verstellte nur Auto 1 - und zwei Autos mit
  // verschiedener Abstimmung sind kein faires Rennen, sondern ein Fehler, den man erst im
  // Fahren merkt.
  //
  // EIN ZUHOERER STATT SECHSUNDZWANZIG. Die Abstimmung wird an 26 einzelnen Stellen
  // geschrieben (accelerationFactor, brakeBias, steerResponse, tyreEffect, ...). Jede
  // davon um eine Kopierzeile zu ergaenzen waeren 26 Gelegenheiten, die 27. zu vergessen -
  // dieselbe Ueberlegung, die in 98b-sicherung.js zu EINEM Zuhoerer fuer alle Regler
  // gefuehrt hat ("ein Zuhoerer statt einer je Regler").
  //
  // 'input' UND 'change': Schieber melden beides, Auswahlfelder und Ankreuzfelder nur
  // 'change'. Beide zu nehmen kostet nichts, weil das Kopieren billig ist und nur bei
  // eingeschaltetem Modus ueberhaupt laeuft.
  //
  // WAS NICHT UEBER config LAEUFT, steht weiter unten in spielerZweiSenden(): die
  // Hoechstgeschwindigkeit und die Batteriekompensation sitzen im Sendeweg von Auto 1, den
  // Auto 2 gar nicht nimmt.
  let abgleichUhr = null;
  for (const art of ['input', 'change']) {
    document.addEventListener(art, (e) => {
      if (!zweiSpieler) return;
      if (typeof window.__presetSchnappLaeuft === 'function' && window.__presetSchnappLaeuft()) return;
      const el = e.target;
      if (!el || !el.closest || !el.closest('#tab-options, #tab-race')) return;
      // v1.2.4: hat ein Zusatzspieler ein eigenes Preset, ist dessen Abstimmung nach einer Aenderung neu zu rechnen -
      // gesammelt nach 250 ms, damit ein gezogener Schieber nicht bei jedem Schritt alle Regler zweimal setzt.
      const eigen = typeof window.__spielerPreset === 'function'
        && [2, 3, 4].some((n) => window.__spielerPreset(n));
      if (!eigen) { physEngine2Abgleichen(); return; }
      if (typeof window.__presetSchnappLeeren === 'function') window.__presetSchnappLeeren();
      clearTimeout(abgleichUhr);
      abgleichUhr = setTimeout(physEngine2Abgleichen, 250);
    }, false);
  }

  function zweiSpielerSetzen(an) {
    zweiSpieler = !!an;
    if (zweiSpieler) physEngine2Abgleichen();
    // Die zweite Motorstimme. Sie teilt die Schleifenpuffer mit Auto 1 (sie liegen je
    // Motormodell, nicht je Auto), bekommt aber eine eigene Stereoseite - zwei Motoren im
    // selben Drehzahlband aus einem Lautsprecher klingen wie ein verstimmter Motor.
    if (typeof stimmeZweiSetzen === 'function') stimmeZweiSetzen(zweiSpieler);
    // v0.9.15: das Anhalten stand bis hierher im else-Zweig des Stimmen-Aufrufs - und weil es die
    // Funktion zur Laufzeit immer gibt, lief es nie: Auto 2 fuhr nach dem Abschalten mit dem
    // letzten Gas weiter.
    if (!zweiSpieler) {
      for (const z of zusatzPlaetze()) {
        z.steer = 0; z.throttle = 0; z.outSteer = 0; z.outThrottle = 0;
        // AUSSCHALTEN IST EIN HALTEBEFEHL, und zwar aus einem Grund, der beim Bauen leicht
        // untergeht: writeToCar() schickt nur, was es bekommt. Wird der Modus WAEHREND der
        // Fahrt abgeschaltet, hoert der Herzschlag einfach auf zu senden - und das Auto
        // behaelt das letzte Gas und faehrt allein weiter. Genau dieser Fehler ist in diesem
        // Projekt schon einmal passiert (Pad abgezogen, Auto fuhr weiter), deshalb geht die
        // Rolle zurueck: setCarRole('none') schickt dabei die Null - fuer jeden Zusatzspieler.
        if (z.car && typeof setCarRole === 'function') setCarRole(z.car, 'none');
      }
    }
    // Standardschirm morph(t) im Zwei-Spieler-Modus zur Beide-Ansicht: beim Umschalten neu
    // zeichnen, wenn man gerade auf main steht.
    if (cockpitScreenIst() && cockpitScreenIst().id === 'main' && cockpitScreenIst().malen) {
      cockpitScreenIst().malen();
    }
    // DAS KAESTCHEN GEHT MIT. Der Modus laesst sich seit v0.6.45 auch aus der Garage
    // einschalten (siehe setCarRole in 90-ghosts.js), und ein Schalter, der "aus" zeigt,
    // waehrend zwei Autos fahren, ist genau die Luege, die der Selbsttest "Schalter und
    // Spiegel sagen beim Laden dasselbe" sucht.
    //
    // OHNE Ereignis: .checked zu setzen loest kein 'change' aus, der Zuhoerer laeuft also
    // nicht zurueck in diese Funktion. Die Selbstsicherung schreibt gebuendelt auf
    // 'change'/'input' - deshalb wird sie hier von Hand angestossen, sonst ist der Modus
    // nach dem Neuladen wieder aus.
    const kaestchen = $('opt-zwei-an');
    if (kaestchen && kaestchen.checked !== zweiSpieler) {
      kaestchen.checked = zweiSpieler;
      if (typeof autoSicherungPlanen === 'function') autoSicherungPlanen();
    }
    if (typeof renderGarage === 'function') renderGarage();
    if (typeof zweiSpielerKachelZeichnen === 'function') zweiSpielerKachelZeichnen();
    // Der Spieler-Umschalter ueber der Bindungstabelle erscheint/verschwindet mit dem
    // Modus (siehe bindPlayerRowZeichnen in 90-ghosts.js, ueber renderBindTable erreicht).
    // Ohne diesen Ruf blieb er stehen, wie er beim Laden war, bis die naechste Zuordnung
    // oder ein Neuladen ihn zufaellig nachzog.
    if (typeof renderBindTable === 'function') renderBindTable();
    // Die Hoehe des Cockpits aendert sich mit der neuen Zeile, im Vollbild also auch der
    // Skalierungsfaktor. Ohne diesen Ruf steht die Zeile im Vollbild unter dem Rand.
    cockpitPassung();
  }

  // Hier stand die Lenkung ueber den Neigungssensor des Telefons. Sie ist entfernt: mit
  // einem Controller in der Hand wird sie nie benutzt, und ohne Controller ist ein Telefon,
  // das man kippt, kein Lenkrad - der Weg ueber den Schieber auf dem Schirm war in jedem
  // Versuch praeziser. SRC.TILT bleibt in der Quellenliste stehen, die Schiedsstelle in
  // 30-input.js kennt sie generisch und braucht keine Pflege.
  //
  // v1.8.13 BESTELLT (Luuke42/omegasim #23): "Real driving should offer the same phone controls as virtual driving: tilt
  // steering ... centre calibrated on the first reading, including the dead-zone setting". Die Neigungslenkung der echten
  // Fahrt war frueher entfernt (zu ungenau gegen den Schieber); jetzt als Schalter (WIP, aus) wieder da und mit der
  // virtuellen Fahrt geteilt: gleiche Rechnung (vfNeigungWinkel, vfNeigungLenkwert aus 60d-virtuell.js), gleiche Totzone
  // (VF_NEIGEN_TOT_STORE), voller Einschlag bei 35 Grad. Quelle SRC.TILT: ein Gamepad oder die Tastatur sind in der
  // Schiedsstelle gleichberechtigt (die zuletzt bewegte Quelle schreibt). Gas und Bremse bleiben auf Schieber und Pad. Der
  // Touch-Lenkstick (#stick-outer) und der Gas-Schieber (#throttle-outer) laufen schon ueber Zeigerereignisse und damit auch
  // per Finger. Waehrend der virtuellen Fahrt gilt die virtuelle Steuerung (Knopf Steuerung), nicht dieser Schalter.
  const NEIGEN_ECHT_STORE = 'omegasim-neigen-echt';
  let neigenEchtAn = false, neigenEchtMitte = null, neigenEchtLetzt = null;
  function neigenEchtLesen() { try { return localStorage.getItem(NEIGEN_ECHT_STORE) === 'an'; } catch (e) { return false; } }
  function neigenEchtLoslassen() { neigenEchtMitte = null; neigenEchtLetzt = null; try { releaseSteerInput(SRC.TILT); } catch (e) { /* egal */ } }
  function neigenEchtSetzen(an, fragen) {
    neigenEchtAn = !!an;
    try { localStorage.setItem(NEIGEN_ECHT_STORE, an ? 'an' : 'aus'); } catch (e) { /* privat */ }
    neigenEchtLoslassen();
    // iOS 13+: Bewegungsdaten nur nach Erlaubnis, und die Frage nur aus einem Tipp heraus.
    if (an && fragen) {
      try { if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().catch(() => {}); } catch (e) { /* egal */ }
    }
  }
  // Je Messung: Lenkwert aus der Handyneigung (Mitte = erste Messung bzw. Eichen). Rein, ohne Seiteneffekt: gibt den
  // Lenkwert -1..1 zurueck oder null ohne Messung (Handy flach).
  function neigenEchtWert(x, y, winkelGrad, ios) {
    const w = vfNeigungWinkel(x, y, winkelGrad, ios);
    if (w === null) return null;
    neigenEchtLetzt = w;
    if (neigenEchtMitte === null) neigenEchtMitte = w;
    return vfNeigungLenkwert(w, neigenEchtMitte);
  }
  function neigenEchtEreignis(e) {
    if (!neigenEchtAn) return;
    if (typeof VF !== 'undefined' && VF && VF.aktiv) return;   // virtuelle Fahrt: eigene Steuerung
    const g = e.accelerationIncludingGravity;
    if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') return;
    const ang = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (+window.orientation || 0);
    const v = neigenEchtWert(g.x, g.y, ang, vfIstIos);
    if (v === null) return;
    applySteerInput(SRC.TILT, v);
  }
  window.addEventListener('devicemotion', neigenEchtEreignis);
  // Im Hintergrund oder beim Verbinden: loslassen und neu eichen, sonst bleibt die letzte Lenkung stehen.
  document.addEventListener('visibilitychange', () => { if (document.hidden) neigenEchtLoslassen(); });
  if ($('setting-neigen')) {
    neigenEchtAn = neigenEchtLesen();
    $('setting-neigen').checked = neigenEchtAn;
    $('setting-neigen').addEventListener('change', (e) => {
      neigenEchtSetzen(e.target.checked, true);
      showHudToast(e.target.checked ? t('Neigen') + ' (WIP) - ' + t('Handy quer halten und wie ein Lenkrad drehen') : t('Neigen') + ': ' + t('Aus'));
    });
  }
  if ($('setting-neigen-tot')) {
    setTimeout(() => { $('setting-neigen-tot').value = String(vfNeigenTot()); }, 0);   // vfNeigenTot liest Konstanten aus 60d (noch nicht initialisiert)
    $('setting-neigen-tot').addEventListener('change', (e) => { try { localStorage.setItem(VF_NEIGEN_TOT_STORE, String(parseFloat(e.target.value))); } catch (err) { /* privat */ } });
  }
  if ($('setting-neigen-mitte')) {
    $('setting-neigen-mitte').addEventListener('click', () => {
      neigenEchtMitte = neigenEchtLetzt;   // ohne Messung: die naechste wird die Mitte
      showHudToast(neigenEchtLetzt === null ? t('Noch keine Neigungsmessung') : t('Mitte geeicht'));
    });
  }

  // Nicht zu verwechseln mit gyroRaw in 70-race.js: das sind die rohen Bewegungsbytes des
  // AUTOS aus dem Meldekanal, und die speisen weiterhin den gruenen Punkt im G-Diagramm.

  // ---- Automated calibration test run ----
  // Sends a fixed, short test matrix directly (bypassing the physics engine) and
  // correlates the notify channel's bytes 1-3 (candidate yaw/lateral-accel telemetry,
  // see memory) against each known commanded steer/throttle window. Kept deliberately
  // brief/low-power on the forward-motion steps so the whole run fits a small area.
  const CALIB_MATRIX = [
    { label: 'Neutral (Baseline)', steer: 0, throttle: 0, ms: 1000 },
    { label: 'Lenkung 25% rechts (Stand)', steer: 0.25, throttle: 0, ms: 600 },
    { label: 'Lenkung 50% rechts (Stand)', steer: 0.5, throttle: 0, ms: 600 },
    { label: 'Lenkung 75% rechts (Stand)', steer: 0.75, throttle: 0, ms: 600 },
    { label: 'Lenkung 100% rechts (Stand)', steer: 1.0, throttle: 0, ms: 600 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Lenkung 25% links (Stand)', steer: -0.25, throttle: 0, ms: 600 },
    { label: 'Lenkung 50% links (Stand)', steer: -0.5, throttle: 0, ms: 600 },
    { label: 'Lenkung 75% links (Stand)', steer: -0.75, throttle: 0, ms: 600 },
    { label: 'Lenkung 100% links (Stand)', steer: -1.0, throttle: 0, ms: 600 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Mini-Schub vorwärts, geradeaus', steer: 0, throttle: 0.15, ms: 700 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Mini-Schub vorwärts + 50% rechts', steer: 0.5, throttle: 0.15, ms: 700 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Mini-Schub vorwärts + 50% links', steer: -0.5, throttle: 0.15, ms: 700 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Sanfte Bremse (30%)', steer: 0, throttle: -0.3, ms: 500 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 600 },
    { label: 'Gas-Vergleich: 15% (Ratter-Test)', steer: 0, throttle: 0.15, ms: 1000 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Gas-Vergleich: 30% (Ratter-Test)', steer: 0, throttle: 0.30, ms: 1000 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 500 },
    { label: 'Gas-Vergleich: 50% (Ratter-Test)', steer: 0, throttle: 0.50, ms: 1000 },
    { label: 'Neutral', steer: 0, throttle: 0, ms: 600 },
    { label: 'Drehung auf der Stelle (Vollausschlag rechts, wenig Gas)', steer: 1.0, throttle: 0.15, ms: 2000 },
    { label: 'Neutral (Ende)', steer: 0, throttle: 0, ms: 800 },
  ];

  let calibRunning = false;
  let calibNotifyLog = [];
  let calibStepLog = [];

  function calibNotifyListener(e) {
    calibNotifyLog.push({ t: rennZeitJetzt(), bytes: notifyBytes(e.target.value) });
  }

  async function ensureCalibNotifySubscribed() {
    const entry = charByUuid.get(NUS_TX);
    if (!entry) throw new Error('NUS TX nicht gefunden (verbunden?)');
    if (!entry._calibSubscribed) {
      await entry.char.startNotifications();
      entry.char.addEventListener('characteristicvaluechanged', calibNotifyListener);
      entry._calibSubscribed = true;
    }
  }

  function sleep(ms) { return new Promise(resolve => rennZeitTimeout(resolve, ms)); }

  async function runCalibrationStep(step) {
    const tStart = rennZeitJetzt();
    const endAt = tStart + step.ms;
    while (rennZeitJetzt() < endAt && calibRunning) {
      await sendControlValue(step.steer, step.throttle);
      await sleep(45);
    }
    calibStepLog.push({ ...step, tStart, tEnd: rennZeitJetzt() });
  }

  async function runCalibration() {
    const rxEntry = charByUuid.get(NUS_RX);
    if (!rxEntry) { alert('Nicht verbunden / NUS RX nicht gefunden.'); return; }
    try { await ensureCalibNotifySubscribed(); } catch (err) { alert(err.message); return; }

    calibRunning = true;
    calibNotifyLog = [];
    calibStepLog = [];
    $('calib-start').disabled = true;
    $('calib-stop').disabled = false;
    $('calib-results').innerHTML = '';

    for (const step of CALIB_MATRIX) {
      if (!calibRunning) break;
      $('calib-status').textContent = t('Läuft: {s}...').replace('{s}', step.label);
      await runCalibrationStep(step);
    }
    await sendControlValue(0, 0);

    $('calib-status').textContent = calibRunning ? 'Fertig.' : 'Abgebrochen.';
    calibRunning = false;
    $('calib-start').disabled = false;
    $('calib-stop').disabled = true;
    renderCalibResults();
  }

  function s8(b) { return b >= 128 ? b - 256 : b; }
  function meanOf(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : NaN; }

  function renderCalibResults() {
    const rows = calibStepLog.map(step => {
      const samples = calibNotifyLog.filter(n => n.t >= step.tStart && n.t < step.tEnd);
      const b1 = samples.map(s => s8(s.bytes[1]));
      const b2 = samples.map(s => s.bytes[2]);
      const b3 = samples.map(s => s8(s.bytes[3]));
      return `<tr>
        <td>${step.label}</td><td>${step.steer}</td><td>${step.throttle}</td>
        <td>${samples.length}</td>
        <td>${meanOf(b1).toFixed(2)}</td><td>${meanOf(b2).toFixed(2)}</td><td>${meanOf(b3).toFixed(2)}</td>
      </tr>`;
    }).join('');
    $('calib-results').innerHTML = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;font-family:monospace">
        <thead><tr>
          <th style="text-align:left">Schritt</th><th>Lenkung</th><th>Gas</th><th>n</th>
          <th>Byte1 Ø</th><th>Byte2 Ø</th><th>Byte3 Ø</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  $('calib-start').onclick = runCalibration;
  $('calib-stop').onclick = () => { calibRunning = false; sendControlValue(0, 0).catch(e => log('Senden fehlgeschlagen: ' + (e && e.message || e), 'err')); /* v1.7.116 */ };

  // ---- Autonomous tab: record & playback ----
  const MACRO_STORE_KEY = 'carrera-hybrid-macros';
  let recording = false, playing = false;
  let macro = [];          // [{t, steer, throttle}]
  let recordStartTime = 0;
  let playTimers = [];
  // Einmaliger Haken fuer "eine Wiedergabe ist fertig" - gesetzt von 90c-macro-track.js,
  // hier nur aufgerufen und sofort wieder geloescht. Kein neuer Zustand fuer eine spaetere
  // Datei, sondern derselbe Punkt, an dem stopPlayback() ohnehin schon "fertig" weiss.
  let macroPlaybackDoneCallback = null;

  function loadMacroStore() {
    try { return JSON.parse(localStorage.getItem(MACRO_STORE_KEY) || '{}'); }
    catch { return {}; }
  }
  function saveMacroStore(store) {
    localStorage.setItem(MACRO_STORE_KEY, JSON.stringify(store));
  }
  function refreshMacroList() {
    const store = loadMacroStore();
    const sel = $('macro-list');
    sel.innerHTML = '<option value="">-- gespeicherte Fahrten --</option>';
    Object.keys(store).forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = `${name} (${store[name].length} Schritte)`;
      sel.appendChild(opt);
    });
  }
  refreshMacroList();

  function playLog(msg) { $('play-log').textContent = msg; }

  $('btn-record').onclick = () => {
    if (playing) return;
    recording = !recording;
    $('btn-record').textContent = recording ? 'Aufnahme stoppen' : 'Aufnahme starten';
    $('btn-record').classList.toggle('primary', !recording);
    if (recording) {
      macro = [];
      recordStartTime = rennZeitJetzt();
      $('record-status').textContent = 'nimmt auf…';
    } else {
      $('record-status').textContent = `bereit (${macro.length} Schritte aufgezeichnet)`;
    }
    $('btn-play').disabled = macro.length === 0 || recording;
  };

  $('btn-play').onclick = () => {
    if (recording || playing || macro.length === 0) return;
    playing = true;
    $('btn-play').disabled = true;
    $('btn-stop-play').disabled = false;
    runPlayback();
  };

  // v1.1.26 GEMELDET: "Wenn ich sie abspiele, gibt das Auto kein Gas, sondern lenkt nur." Aufgenommen wird
  // in sendControlValue(), also was NACH Fahrgefuehl und Physik ans Auto ging. Die Wiedergabe gab das aber als
  // Stick und Pedal wieder hinein - es lief ein zweites Mal durch Physik/RC-Kennlinie, und vom Gas blieb so
  // wenig, dass das Auto nicht anfuhr. Jetzt sendet der Herzschlag (20-protocol.js) den aufgenommenen Wert
  // unveraendert (macroWiedergabeWert), genau wie aufgenommen.
  let macroWert = null;
  function macroWiedergabeWert() { return playing ? macroWert : null; }
  function runPlayback() {
    playTimers.forEach(rennZeitTimeoutStop);
    playTimers = [];
    const startedAt = rennZeitJetzt();
    macroWert = { steer: 0, throttle: 0 };
    macro.forEach((step, i) => {
      const timer = rennZeitTimeout(() => {
        macroWert = { steer: step.steer, throttle: step.throttle };
        playLog(`Schritt ${i + 1}/${macro.length}  t=${step.t}ms  steer=${step.steer.toFixed(2)}  throttle=${step.throttle.toFixed(2)}`);
        if (i === macro.length - 1) {
          if ($('chk-loop').checked && playing) {
            runPlayback();
          } else {
            stopPlayback();
          }
        }
      }, step.t);
      playTimers.push(timer);
    });
  }

  function stopPlayback() {
    playTimers.forEach(rennZeitTimeoutStop);
    playTimers = [];
    playing = false; // must be cleared BEFORE releasing, or playbackLocked blocks it
    macroWert = null;
    if (typeof physEngine !== 'undefined' && physEngine && typeof physEngine.reset === 'function') physEngine.reset();
    $('btn-play').disabled = macro.length === 0;
    $('btn-stop-play').disabled = true;
    releaseInput(SRC.MACRO);
    playLog(playLog.lastMsg = 'Wiedergabe beendet.');
    if (macroPlaybackDoneCallback) {
      const fn = macroPlaybackDoneCallback;
      macroPlaybackDoneCallback = null;
      fn();
    }
  }

  $('btn-stop-play').onclick = stopPlayback;

  $('btn-save-macro').onclick = () => {
    const name = $('macro-name').value.trim();
    if (!name) { alert('Bitte einen Namen für die Aufnahme eingeben.'); return; }
    if (macro.length === 0) { alert('Keine Aufnahme vorhanden.'); return; }
    const store = loadMacroStore();
    store[name] = macro;
    saveMacroStore(store);
    refreshMacroList();
    log(`Aufnahme "${name}" gespeichert (${macro.length} Schritte).`, 'info');
  };

  $('btn-load-macro').onclick = () => {
    const name = $('macro-list').value;
    if (!name) return;
    const store = loadMacroStore();
    if (!store[name]) return;
    macro = store[name];
    $('macro-name').value = name;
    $('record-status').textContent = `geladen: "${name}" (${macro.length} Schritte)`;
    $('btn-play').disabled = macro.length === 0 || recording;
  };

  $('btn-delete-macro').onclick = () => {
    const name = $('macro-list').value;
    if (!name) return;
    const store = loadMacroStore();
    delete store[name];
    saveMacroStore(store);
    refreshMacroList();
    log(`Aufnahme "${name}" gelöscht.`, 'info');
  };

  // v1.1.26: Teilen oder in die Zwischenablage - in der APK laedt "Export" keine Datei herunter.
  if ($('btn-share-macro')) $('btn-share-macro').onclick = async () => {
    if (macro.length === 0) { alert(t('Keine Aufnahme vorhanden. Erst eine gespeicherte Fahrt laden.')); return; }
    const name = ($('macro-name').value.trim() || ($('macro-list') && $('macro-list').value) || 'aufnahme').replace(/[^\w.-]+/g, '_');
    const text = JSON.stringify({ name, fahrgefuehl: ($('phys-mode') || {}).value || '', schritte: macro });
    try {
      const datei = typeof File === 'function' ? new File([text], name + '.json', { type: 'application/json' }) : null;
      if (datei && navigator.canShare && navigator.canShare({ files: [datei] })) {
        await navigator.share({ files: [datei], title: name });
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(text);
      showHudToast(t('Aufnahme kopiert - zum Beispiel in eine Mail einfügen'));
      log('Aufnahme "' + name + '" in die Zwischenablage kopiert (' + text.length + ' Zeichen).', 'info');
    } catch (e) {
      const feld = $('macro-teilen-text');
      if (feld) { feld.hidden = false; feld.value = text; feld.select(); }
      showHudToast(t('Kopieren nicht erlaubt - Text unten markiert, bitte selbst kopieren'));
    }
  };

  $('btn-export-macro').onclick = () => {
    if (macro.length === 0) { alert('Keine Aufnahme vorhanden.'); return; }
    const name = $('macro-name').value.trim() || 'aufnahme';
    const blob = new Blob([JSON.stringify(macro, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  $('btn-import-macro').onclick = () => $('macro-import').click();
  $('macro-import').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('Ungültiges Format');
      macro = parsed;
      $('macro-name').value = file.name.replace(/\.json$/i, '');
      $('record-status').textContent = `importiert: ${macro.length} Schritte`;
      $('btn-play').disabled = macro.length === 0 || recording;
      log(`Aufnahme aus ${file.name} importiert (${macro.length} Schritte).`, 'info');
    } catch (err) {
      alert('Import fehlgeschlagen: ' + err.message);
    }
    e.target.value = '';
  };

  // ---- Protocol Lab: probe NUS RX/TX for the real command format ----
  const NUS_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
  const NUS_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
  let labBytes = [128, 128];
  let labContinuousTimer = null;
  let labSweepTimer = null;

  function labRenderBytes() {
    const len = parseInt($('lab-len').value, 10);
    while (labBytes.length < len) labBytes.push(0);
    labBytes.length = len;
    const container = $('lab-bytes');
    container.innerHTML = '';
    labBytes.forEach((val, i) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px';
      wrap.innerHTML = `
        <label class="small" style="margin:0">Byte ${i}</label>
        <input type="range" min="0" max="255" value="${val}" style="width:100px" data-idx="${i}">
        <span class="muted" style="font-family:monospace;font-size:12px" data-idx-readout="${i}">${val} (0x${val.toString(16).padStart(2, '0')})</span>
      `;
      container.appendChild(wrap);
    });
    container.querySelectorAll('input[type=range]').forEach(input => {
      input.addEventListener('input', () => {
        labBytes[parseInt(input.dataset.idx, 10)] = parseInt(input.value, 10);
        labUpdatePreview();
      });
    });
    const sweepSel = $('lab-sweep-idx');
    sweepSel.innerHTML = '';
    labBytes.forEach((_, i) => {
      const opt = document.createElement('option');
      opt.value = i; opt.textContent = `Byte ${i}`;
      sweepSel.appendChild(opt);
    });
    labUpdatePreview();
  }

  function labUpdatePreview() {
    $('lab-preview').textContent = labBytes.map(b => b.toString(16).padStart(2, '0')).join(' ');
    const container = $('lab-bytes');
    labBytes.forEach((val, i) => {
      const input = container.querySelector(`input[data-idx="${i}"]`);
      const readout = container.querySelector(`[data-idx-readout="${i}"]`);
      if (input && document.activeElement !== input) input.value = val;
      if (readout) readout.textContent = `${val} (0x${val.toString(16).padStart(2, '0')})`;
    });
  }

  function labLog(msg) {
    const el = $('lab-tx-log');
    const line = document.createElement('div');
    line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
    el.appendChild(line);
    el.scrollTop = el.scrollHeight;
  }

  async function labSend() {
    const entry = charByUuid.get(NUS_RX);
    if (!entry) { labLog('Keine NUS-RX-Characteristic gefunden (verbunden?).'); return; }
    const bytes = new Uint8Array(labBytes);
    try {
      if (entry.char.properties.writeWithoutResponse) await entry.char.writeValueWithoutResponse(bytes);
      else await entry.char.writeValueWithResponse(bytes);
      labLog(`SEND ${bufToHex(bytes)}`);
    } catch (err) {
      labLog('Fehler: ' + err.message);
    }
  }

  $('lab-len').addEventListener('change', labRenderBytes);
  $('lab-send').onclick = labSend;

  // Real sniffed idle/neutral command packet (20 bytes), confirmed authentic — safe to replay verbatim
  // since replaying identical bytes reproduces the same valid checksum without knowing the algorithm.
  // Byte offset 6 = throttle/brake (0xDF=idle, >0xDF=throttle, <0xDF=brake). Steering offset unknown.
  const KNOWN_IDLE_PACKET = [0xbf, 0x0f, 0x00, 0x08, 0x28, 0x00, 0xdf, 0x00, 0x86, 0x00, 0x00, 0x00, 0x00, 0xff, 0x02, 0x00, 0x00, 0x00, 0x00, 0xc1];
  $('lab-load-idle').onclick = () => {
    $('lab-len').value = '20';
    labBytes = KNOWN_IDLE_PACKET.slice();
    labRenderBytes();
    labLog('Bekanntes Idle-Paket geladen (20 Byte, Byte 6 = Gas/Bremse @ 0xDF=Leerlauf).');
  };

  $('lab-continuous').addEventListener('change', (e) => {
    if (e.target.checked) {
      const ms = Math.max(20, parseInt($('lab-interval').value, 10) || 100);
      labContinuousTimer = setInterval(labSend, ms);
    } else {
      clearInterval(labContinuousTimer);
      labContinuousTimer = null;
    }
  });

  $('lab-sweep-start').onclick = () => {
    const idx = parseInt($('lab-sweep-idx').value, 10);
    const speed = Math.max(5, parseInt($('lab-sweep-speed').value, 10) || 30);
    let val = 0;
    $('lab-sweep-start').disabled = true;
    $('lab-sweep-stop').disabled = false;
    labLog(`Sweep gestartet auf Byte ${idx}...`);
    labSweepTimer = setInterval(() => {
      labBytes[idx] = val;
      labUpdatePreview();
      labSend();
      val++;
      if (val > 255) {
        clearInterval(labSweepTimer);
        labSweepTimer = null;
        $('lab-sweep-start').disabled = false;
        $('lab-sweep-stop').disabled = true;
        labLog('Sweep beendet.');
      }
    }, speed);
  };
  $('lab-sweep-stop').onclick = () => {
    clearInterval(labSweepTimer);
    labSweepTimer = null;
    $('lab-sweep-start').disabled = false;
    $('lab-sweep-stop').disabled = true;
    labLog('Sweep gestoppt.');
  };

  async function labSubscribeTx() {
    const entry = charByUuid.get(NUS_TX);
    if (!entry) { labLog('Keine NUS-TX-Characteristic gefunden (verbunden?).'); return; }
    try {
      await entry.char.startNotifications();
      entry.char.addEventListener('characteristicvaluechanged', (e) => {
        labLog(`TX: ${bufToHex(e.target.value.buffer)}  |  ascii: ${bufToAscii(e.target.value.buffer)}`);
      });
      labLog('TX abonniert.');
      $('lab-subscribe').disabled = true;
      $('lab-subscribe').textContent = 'TX abonniert';
    } catch (err) {
      labLog('Notify-Fehler: ' + err.message);
    }
  }
  $('lab-subscribe').onclick = labSubscribeTx;

  labRenderBytes();

