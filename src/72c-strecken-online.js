  // ====================================================================================
  // ONLINE-STRECKENZEITEN (v1.3.15, WIP): Bestzeit und beste 3 Runden fuer JEDE Strecke
  // ====================================================================================
  //
  // BESTELLT: "Ich moechte die Moeglichkeit, Statistiken (wie bei Challenges, also Bestzeiten
  // und beste 3 Runden) fuer jede eingegebene Strecke abzurufen. In den Optionen soll es
  // Online-Optionen geben, darin wie im Challenges-Menue der Name und Option, dass Zeiten online
  // synchronisierbar werden. Standardmaessig aus. Es soll ein Pop-up-Menue kommen, wenn zum
  // ersten Mal eine Strecke im Editor erstellt wurde, mit Frage, ob die Zeiten online gespeichert
  // werden sollen, und sagen, dass der Name und die Strecke dann oeffentlich gespeichert werden.
  // Fuege im Challenges-Menue ein Menue ein, wo alle Strecken, zu denen mehr als 3 verschiedene
  // Leute eine Zeit gefahren haben, aufgelistet werden. Ich will meine lokal gespeicherten Zeiten
  // auch mit den Online-Zeiten [sehen], wenn ich meine nicht online teile."
  //
  // NACHBESSERUNG (nach 1.3.20) BESTELLT: "Gespiegelt sollte dieselbe sein, rueckwaerts eine
  // andere." / "In Challenges -> Community-Strecken sollten auch noch die stehen, die beigetragen
  // wurden." / "Bitte auch die Fahr-Presets (Pacejka und so) beruecksichtigen."
  //
  // DER SCHLUESSEL EINER STRECKE (skSchluessel, eigener Schluessel nur fuer diese Zeiten):
  //   - Streckencode OHNE Drehung (trackToCode(tiles, 0)): die Drehung ist nur die Lage der Karte.
  //   - Von Code und Code des SPIEGELBILDS (skSpiegelLR: jedes Teil links/rechts getauscht, die
  //     Reihenfolge bleibt) gilt der kleinere. Ein Spiegelbild ist dieselbe Strecke.
  //   - RUECKWAERTS gefahren (Reihenfolge umgekehrt) ist eine ANDERE Strecke.
  //   - Die Lage von Start/Ziel bleibt Teil des Codes.
  //   - v1.8.105: Eine Boxengasse (B) zaehlt wie zwei Geraden (skBoxAlsGeraden), siehe unten bei skSchluessel.
  // bestzeitSchluessel() (70-race.js) bleibt unveraendert: an ihm haengen die lokalen Time-Attack-
  // Bestzeiten, die Telemetrie und die Statistik-Bereinigung; ein anderer Schluessel dort wuerde
  // gespeicherte Daten verwaisen lassen. Das Apps Script rechnet denselben Schluessel (stSchluessel)
  // und beim Lesen neu, statt der gespeicherten Spalte zu trauen.
  //
  // FAHRGEFUEHL: Jede Zeit traegt das Preset, mit dem sie gefahren wurde (presetAktiv(),
  // 98-presets.js; 'eigen' bei einer eigenen Abstimmung, 'unbekannt' bei Eintraegen von vor der
  // Nachbesserung). Bestzeit und beste 3 Runden werden je Fahrgefuehl verglichen.
  //
  // LATENZ: Im Rennen wird je Runde und je gelesenem Teil nur ein Wert an ein Feld gehaengt
  // (skRunde, skTeilGelesen). Pruefen, Speichern und Senden laufen erst nach dem Rennen
  // (skSitzungEnde -> setTimeout), Abrufe nur beim Oeffnen einer Ansicht, mit Zwischenspeicher.
  const SK_STORE = 'omegasim-strecken-zeiten';
  const SK_STORE_V = 'omegasim-strecken-zeiten-v';
  // v1.8.105: '4' = Schluessel mit Boxengasse als zwei Geraden (vorher '3'). Wanderung in skMigrieren.
  const SK_STORE_VERSION = '4';
  const SK_OPT_STORE = 'omegasim-strecken-online';
  const SK_CACHE_STORE = 'omegasim-strecken-cache';
  // v1.3.25 BESTELLT: "Nicht nur Strecken mit 3 Personen anzeigen, sondern alle." Vorher 4.
  const SK_MIN_FAHRER = 1;
  const SK_LISTE_MS = 5 * 60000;           // Community-Strecken hoechstens alle 5 min holen
  const SK_ZEITEN_MS = 2 * 60000;          // Zeiten einer Strecke hoechstens alle 2 min
  // Alle Presets aus 98-presets.js plus 'eigen' und 'unbekannt'. Dieselbe Liste steht im Apps
  // Script (ST_FAHRGEFUEHLE); der Selbsttest prueft, dass jedes Preset darin steht.
  const SK_FAHRGEFUEHLE = ['arcade', 'simplus', 'propacejka', 'librecorsa', 'gran', 'acc', 'pro', 'gt3', 'f1', 'realgt3',
                           'omega', 'rc', 'ants', 'eigen', 'unbekannt'];

  // ---- Einstellungen: Schalter (Standard AUS) und die einmalige Frage ----
  function skOpt() {
    const o = chLesen(SK_OPT_STORE, {});
    return { sync: !!(o && o.sync === true), gefragt: !!(o && o.gefragt === true) };
  }
  function skOptSetzen(teil) {
    chSchreiben(SK_OPT_STORE, Object.assign(skOpt(), teil));
    skOptZeichnen();
  }
  function skSyncAn() { return skOpt().sync; }
  function skUrl() { const o = chOnline(); return o && o.url ? o.url : ''; }

  // ---- Schluessel: Spiegelbild = dieselbe Strecke, rueckwaerts = eine andere ----
  function skSpiegelLR(tiles) {
    const tausch = {
      [TILE_TYPE.CURVE_LEFT]: TILE_TYPE.CURVE_RIGHT, [TILE_TYPE.CURVE_RIGHT]: TILE_TYPE.CURVE_LEFT,
      [TILE_TYPE.HAIRPIN]: TILE_TYPE.HAIRPIN_LEFT, [TILE_TYPE.HAIRPIN_LEFT]: TILE_TYPE.HAIRPIN,
      [TILE_TYPE.WEIT_RIGHT]: TILE_TYPE.WEIT_LEFT, [TILE_TYPE.WEIT_LEFT]: TILE_TYPE.WEIT_RIGHT,
      [TILE_TYPE.KLEIN_RIGHT]: TILE_TYPE.KLEIN_LEFT, [TILE_TYPE.KLEIN_LEFT]: TILE_TYPE.KLEIN_RIGHT,
    };
    return tiles.map((x) => (tausch[x.type] !== undefined ? Object.assign({}, x, { type: tausch[x.type] }) : x));
  }
  // v1.8.105 BESTELLT: "Für die Zeiten, führe strecken, die statt einer Geradenfolge eine Boxengasse haben, zusammen, aber
  // wenn eine Strecke start/ziel an anderer stelle hat, sollen die streckenzeiten nicht zusammengelegt werden."
  // Die Boxengasse (B, TILE_TYPE.PIT) ist gerade und so lang wie zwei Geraden (TRACK_STEP * 2, 0,86 m = 2 x 0,43 m).
  // Fuer den Schluessel wird sie deshalb zu zwei Geraden; Start/Ziel bleibt an seiner Stelle im Code (er beginnt immer
  // mit S). Also: "SBR..." und "SG2R..." sind EINE Strecke, "...G2S" (Start/Ziel zwei Geraden spaeter) bleibt eine
  // andere. Die Engstelle (E) bleibt ein eigenes Teil. Das Apps Script rechnet genauso (stSchluessel, ST_BOX_ALS).
  function skBoxAlsGeraden(tiles) {
    const raus = [];
    (tiles || []).forEach((x) => {
      if (x && x.type === TILE_TYPE.PIT) raus.push({ type: TILE_TYPE.STRAIGHT }, { type: TILE_TYPE.STRAIGHT });
      else raus.push(x);
    });
    return raus;
  }
  // Der Schluessel bis 1.8.104 (Boxengasse mit eigenem Buchstaben). Nur noch fuer den Server mit dem alten Skript (seine
  // Pruefung "Strecke passt nicht zum Code" beim Senden) und um alte Spuren derselben Strecke zu finden.
  function skSchluesselAlt(tiles) {
    const a = trackToCode(tiles, 0), b = trackToCode(skSpiegelLR(tiles), 0);
    return a < b ? a : b;
  }
  function skSchluessel(tiles) { return skSchluesselAlt(skBoxAlsGeraden(tiles)); }
  function skSchluesselAusCode(code) {
    const p = codeToTrack(code);
    return p && p.tiles.length >= 3 ? skSchluessel(p.tiles) : '';
  }

  // ---- Fahrgefuehl ----
  // v1.6.60: virtuelle Fahrgefuehle 'vf-<handling>' (vf-gt3, vf-schnell, vf-librecorsa, vf-drift, vf-heli).
  function skFgGueltig(fg) { return SK_FAHRGEFUEHLE.indexOf(fg) >= 0 || /^vf-[a-z0-9]{2,16}$/.test(String(fg)) ? fg : 'unbekannt'; }
  function skVirtuellAn() { return typeof chVirtuell === 'function' && chVirtuell(); }
  // Virtuelle Listen tragen in der App '|v' hinter dem Schluessel (wie die Challenges); der Code-Teil davor.
  function skIstV(key) { return /\|v$/.test(String(key || '')); }
  function skCodeTeil(key) { return String(key || '').split('|')[0]; }
  // Das aktuelle Fahrgefuehl des Spielers. presetRead() liest alle Regler - nur nach dem Rennen
  // und beim Zeichnen einer Ansicht rufen, nie im Fahrtakt.
  function skFgAktuell() {
    // v1.6.114: nach der FAHRT, nicht nach dem Challenges-Schalter (mit dem Schalter auf Virtuell bekam ein echtes Rennen
    // sonst ein vf-Fahrgefuehl und der Server lehnte es ab).
    if (typeof vfAktiv === 'function' && vfAktiv() && typeof vfFahrgefuehlId === 'function') return vfFahrgefuehlId();
    let k = null;
    try { k = typeof presetAktiv === 'function' ? presetAktiv() : null; } catch (e) { k = null; }
    return k && SK_FAHRGEFUEHLE.indexOf(k) >= 0 ? k : 'eigen';
  }
  function skFgName(fg) {
    if (/^vf-/.test(String(fg))) return typeof vfFahrgefuehlName === 'function' ? vfFahrgefuehlName(fg) : fg;
    if (fg === 'eigen') return t('Eigene Abstimmung');
    if (fg === 'unbekannt') return t('unbekannt');
    return typeof window.__presetLabel === 'function' ? t(window.__presetLabel(fg)) : fg;
  }

  // Ein Name: derselbe Wert wie der Name der Challenges-Bestenliste (CH_ONLINE_STORE).
  function skNameSetzen(name) {
    const o = chOnline();
    o.fahrer = String(name || '').trim().slice(0, 16);
    chSchreiben(CH_ONLINE_STORE, o);
    ['ch-fahrer', 'ch-name', 'on-fahrer'].forEach((id) => { const el = $(id); if (el && document.activeElement !== el) el.value = o.fahrer; });
  }
  function skOptZeichnen() {
    const n = $('on-fahrer'), s = $('on-sync');
    if (n && document.activeElement !== n) n.value = chOnline().fahrer || '';
    if (s) s.checked = skSyncAn();
    skHomeZeichnen();
  }
  // BESTELLT: beim ersten Speichern einer Strecke im Editor einmal fragen. Ja schaltet das
  // Synchronisieren ein, Nein laesst es aus; gefragt wird nur einmal (gemerkt). Rueckgabe true,
  // wenn die Frage gezeigt wurde.
  function skErsteStreckeFrage() {
    if (window.OMEGA_EDITION === 'manylaps') return false;   // v1.8.188: ManyLaps fragt nie nach Online-Speichern
    const o = skOpt();
    if (o.gefragt) return false;
    chSchreiben(SK_OPT_STORE, Object.assign(o, { gefragt: true }));
    if (o.sync) return false;
    konsoleFrage(t('Zeiten online speichern?'),
      t('Rundenzeiten online speichern? Dann werden dein Name und die Strecke öffentlich gespeichert.')
        + '\n' + t('Ändern kannst du das jederzeit unter Optionen > Online.'),
      [[t('Ja, online speichern'), () => {
         const feld = $('k-frage-eingabe-feld');
         const name = ((feld ? feld.value : '') || kFrageWert || '').trim();
         if (name) skNameSetzen(name);
         skOnlineSetzen(true);
         showHudToast(t('Zeiten werden online gespeichert'));
       }],
       [t('Nein, nur lokal'), () => skOnlineSetzen(false)]], true, null,
      { label: t('Name in der Bestenliste'), wert: chOnline().fahrer || '' });
    return true;
  }
  // v1.7.140 BESTELLT: "Beim allerersten Start nach dem Online-Speichern fragen, sonst nur im vorhandenen Menue (Optionen >
  // Online), nicht extra bei jeder Challenge." Die Frage kommt einmal beim ersten Start (nicht mehr beim ersten Speichern einer
  // Strecke); ein Fenster, das gerade offen ist, wird abgewartet. Mit WebDriver (Tests) nie von selbst.
  function skErsteStartFrage(n) {
    if (window.OMEGA_EDITION === 'manylaps') return false;   // v1.8.188 BESTELLT: "save times online?" nie in ManyLaps
    try { if (navigator.webdriver) return false; } catch (e) { /* egal */ }
    if (skOpt().gefragt) return false;
    if (typeof kFrageOffen !== 'undefined' && kFrageOffen) {
      if ((n || 0) < 30) setTimeout(() => skErsteStartFrage((n || 0) + 1), 3000);
      return false;
    }
    return skErsteStreckeFrage();
  }
  // Ein Schalter fuer beides: Streckenzeiten (sync) und Challenge-Upload (hochladen im Online-Speicher der Challenges).
  function skOnlineSetzen(an) {
    skOptSetzen({ sync: !!an, gefragt: true });
    try {
      const o = chOnline();
      o.hochladen = !!an;
      chSchreiben(CH_ONLINE_STORE, o);
      const h = $('ch-hochladen');
      if (h) h.checked = !!an;
    } catch (e) { /* egal */ }
  }
  // v1.7.140 BESTELLT: Startseite zeigt, ob Rundenzeiten online gespeichert werden; ein Tipp fuehrt zu Optionen > Online.
  function skHomeZeichnen() {
    // v1.8.13 BESTELLT: "Zeiten-Knopf ... als Symbol, gruen wenn online gespeichert, sonst grau": nur Symbol, der Satz steht im Titel.
    const b = $('home-online');
    if (!b) return;
    const satz = skSyncAn() ? t('Rundenzeiten werden online gespeichert') : t('Rundenzeiten werden nicht online gespeichert');
    b.title = satz; b.setAttribute('aria-label', satz);
    b.classList.toggle('an', skSyncAn());
  }

  // ---- Aufzeichnen im Rennen und in der freien Fahrt (nur Felder fuellen) ----
  let skLauf = null;          // { tiles, runden: [{ ms, gelesen, ungueltig }] }
  let skGelesen = [];         // gelesene Teile seit der letzten Ueberfahrt
  let skFreiLauf = null;      // freie Fahrt auf echter Bahn (raceState === 'idle' | 'finished')
  let skFreiTimer = null;
  let skTrainTimer = null;
  let skSitzungTimer = null;
  let skSitzungPending = null;
  let skLetzterKey = '';
  let skEditorModus = null;   // null = folgt fahrModusVirtuell(), 'r' = Echt, 'v' = Virtuell
  function skGelesenLeeren() { if (skGelesen.length) skGelesen.length = 0; }
  function skTeilGelesen(code) {
    if (typeof garageScan !== 'undefined' && garageScan && garageScan.aktiv) {
      if (skGelesen.length) skGelesen = [];
      return;
    }
    const imRennen = raceState === 'racing' || raceState === 'finishing';
    const imFrei = (raceState === 'idle' || raceState === 'finished')
      && (typeof trackMode === 'undefined' || trackMode === 'on')
      && !(typeof vfAktiv === 'function' && vfAktiv())
      && !(typeof challengeLaeuft === 'function' && challengeLaeuft())
      && typeof currentTrackTiles !== 'undefined' && currentTrackTiles && currentTrackTiles.length >= 3;
    if (!imRennen && !imFrei) { if (skGelesen.length) skGelesen = []; return; }
    if (skGelesen.length < 400 && !isStartCode(code)) skGelesen.push(code);
  }
  function skFreiAbschliessen() {
    if (skFreiTimer !== null) { clearTimeout(skFreiTimer); skFreiTimer = null; }
    const lauf = skFreiLauf;
    skFreiLauf = null;
    if (!lauf || !lauf.runden.length) return null;
    return skAuswerten(lauf);
  }
  function skTrainAbschliessen(ausTimer) {
    if (skTrainTimer !== null) { clearTimeout(skTrainTimer); skTrainTimer = null; }
    const lauf = skLauf;
    skLauf = null;
    if (!lauf || !lauf.runden.length) return null;
    const erg = skAuswerten(lauf);
    // v2.1.39: Im endlosen Training nach einer Ruhepause auch ohne "Abbrechen" senden, sobald das Auto steht.
    if (ausTimer && erg && erg.gesendet && typeof raceMode !== 'undefined' && raceMode === 'practice'
        && !(typeof challengeLaeuft === 'function' && challengeLaeuft())) {
      const steht = !(typeof physEngine !== 'undefined' && physEngine && physEngine.state && Math.abs(physEngine.state.speedKmh || 0) > 1);
      if (steht && typeof chAusgangSenden === 'function') {
        try { chAusgangSenden(true); } catch (e) { /* egal */ }
      }
    }
    return erg;
  }
  function skFreieRunde(ms, ungueltig) {
    if (typeof garageScan !== 'undefined' && garageScan && garageScan.aktiv) return null;
    if (typeof challengeLaeuft === 'function' && challengeLaeuft()) return null;
    if (typeof vfAktiv === 'function' && vfAktiv()) return null;
    if (typeof trackMode !== 'undefined' && trackMode !== 'on') return null;
    const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
    if (tiles.length < 3) return null;
    const key = skSchluessel(tiles);
    if (skFreiLauf && skFreiLauf.key !== key) skFreiAbschliessen();
    if (!skFreiLauf) {
      skFreiLauf = {
        key,
        tiles: tiles.slice(),
        runden: [],
        virtuell: false,
        fahrgefuehl: skFgAktuell(),
        auto: (typeof playerCar !== 'undefined' && playerCar) ? garageLabel(playerCar) : '',
      };
    }
    const gelesen = skGelesen;
    skGelesen = [];
    if (skFreiLauf.runden.length < 200) {
      skFreiLauf.runden.push({ ms: Math.round(ms), gelesen, ungueltig: !!ungueltig });
    }
    if (skFreiTimer !== null) clearTimeout(skFreiTimer);
    const warteMs = Math.max(25000, Math.min(90000, Math.round((Number(ms) || 10000) * 2.2)));
    skFreiTimer = setTimeout(() => {
      skFreiTimer = null;
      try { skFreiAbschliessen(); } catch (e) { if (typeof log === 'function') log('Streckenzeiten: ' + e.message, 'warn'); }
    }, warteMs);
    return skFreiLauf.runden.length;
  }
  function skStreckeGeaendert() {
    const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
    const key = tiles.length >= 3 ? skSchluessel(tiles) : '';
    if (skFreiLauf && skFreiLauf.key !== key) {
      try { skFreiAbschliessen(); } catch (e) { /* egal */ }
    }
    if (skLauf && !skLauf.freiId && Array.isArray(skLauf.tiles) && skLauf.tiles.length >= 3 && skSchluessel(skLauf.tiles) !== key) {
      try { skTrainAbschliessen(false); } catch (e) { /* egal */ }
    }
    if (key !== skLetzterKey) {
      skLetzterKey = key;
      if (typeof raceState !== 'undefined' && (raceState === 'idle' || raceState === 'finished')) skGelesen = [];
      if (skSeiteOffen('edit')) skEditorZeichnen();
    }
  }
  // Aus playerLapCrossed(): Runde i (ab 0) ist gezaehlt, ms ihre Zeit, ungueltig = die
  // Rennmaschine selbst wertet sie nicht (unter der Mindestzeit).
  function skRunde(i, ms, ungueltig) {
    if (typeof challengeLaeuft === 'function' && challengeLaeuft()) { skLauf = null; skGelesen = []; return; }
    if (i === 0 || !skLauf) {
      if (skFreiLauf) { try { skFreiAbschliessen(); } catch (e) { /* egal */ } }
      const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
      // v1.6.114: merkt, ob mit dem virtuellen Auto gefahren wird (Rennen der App im Modus Virtuell) - dann gehen die
      // Zeiten in die virtuellen Listen (skVirtuellFahrtEnde), nicht zu den echten.
      const vfJetzt = typeof vfAktiv === 'function' && vfAktiv();
      const vfTiles = (vfJetzt && typeof VF !== 'undefined' && VF && Array.isArray(VF.tiles) && VF.tiles.length >= 3) ? VF.tiles.slice() : tiles.slice();
      skLauf = (vfJetzt && typeof VF !== 'undefined' && VF && VF.freiId) || vfTiles.length >= 3 ? {
        tiles: vfTiles,
        runden: [],
        virtuell: vfJetzt,
        gegen: !!(vfJetzt && typeof VF !== 'undefined' && VF && VF.gegen),
        freiId: (vfJetzt && typeof VF !== 'undefined' && VF && VF.freiId) ? String(VF.freiId) : '',
        mpZeiten: !!(vfJetzt && typeof VF !== 'undefined' && VF && VF.mpZeiten),
        fahrgefuehl: vfJetzt && typeof vfFahrgefuehlId === 'function' ? vfFahrgefuehlId() : undefined,
        auto: vfJetzt
          ? ((typeof VF !== 'undefined' && VF && VF.flieger) ? t('RC Flugzeug')
            : (typeof VF !== 'undefined' && VF && VF.hubschrauber) ? t('RC Stunt Copter')
              : (typeof vfAutoName === 'function' ? vfAutoName(vfAutoWahl()) : ''))
          : '',
      } : null;
    }
    const gelesen = skGelesen;
    skGelesen = [];
    if (!skLauf || skLauf.runden.length >= 200) return;
    skLauf.runden.push({ ms: Math.round(ms), gelesen, ungueltig: !!ungueltig });
    // v2.1.39: Im Training (ohne Ziellinie) gemessene Runden nach einer Ruhepause sichern & online senden.
    if (typeof raceMode !== 'undefined' && raceMode === 'practice') {
      if (skTrainTimer !== null) clearTimeout(skTrainTimer);
      const warteMs = Math.max(25000, Math.min(90000, Math.round((Number(ms) || 10000) * 2.2)));
      skTrainTimer = setTimeout(() => {
        skTrainTimer = null;
        try { skTrainAbschliessen(true); } catch (e) { if (typeof log === 'function') log('Streckenzeiten: ' + e.message, 'warn'); }
      }, warteMs);
    }
  }
  // Aus finishRace() (nicht bei Challenges, die haben ihre eigenen Listen).
  function skSitzungEnde() {
    if (skTrainTimer !== null) { clearTimeout(skTrainTimer); skTrainTimer = null; }
    const lauf = skLauf;
    skLauf = null; skGelesen = [];
    if (!lauf || !lauf.runden.length) return;
    if (skSitzungTimer !== null) {
      clearTimeout(skSitzungTimer);
      skSitzungTimer = null;
      const alt = skSitzungPending;
      skSitzungPending = null;
      if (alt) { try { skAuswerten(alt); } catch (e) { log('Streckenzeiten: ' + e.message, 'warn'); } }
    }
    skSitzungPending = lauf;
    skSitzungTimer = setTimeout(() => {
      skSitzungTimer = null;
      const l = skSitzungPending;
      skSitzungPending = null;
      if (l) { try { skAuswerten(l); } catch (e) { log('Streckenzeiten: ' + e.message, 'warn'); } }
    }, 250);
  }
  function skAllesFlushJetzt() {
    if (skTrainTimer !== null) { clearTimeout(skTrainTimer); skTrainTimer = null; }
    if (skSitzungTimer !== null) {
      clearTimeout(skSitzungTimer);
      skSitzungTimer = null;
    }
    if (skSitzungPending) {
      const p = skSitzungPending;
      skSitzungPending = null;
      try { skAuswerten(p); } catch (e) { /* egal */ }
    }
    if (skLauf && skLauf.runden && skLauf.runden.length) {
      const l = skLauf;
      skLauf = null; skGelesen = [];
      try { skAuswerten(l); } catch (e) { /* egal */ }
    }
    try { skFreiAbschliessen(); } catch (e) { /* egal */ }
    if (typeof vfZeitenAbschluss === 'function' && typeof VF !== 'undefined' && VF && VF.aktiv && !VF.zuschauer) {
      try { vfZeitenAbschluss(); } catch (e) { /* egal */ }
    }
  }
  // Dieselben Pruefungen wie die Challenges: Mindestrundenzeit aus der Laenge (chMinRundeMs) und
  // 90 % der Teile erkannt (chRundePruefen). Ungueltige Runden bleiben als 0 in der Folge stehen,
  // damit die 3er-Serie nur wirklich aufeinanderfolgende gueltige Runden zusammenzaehlt
  // (chDreierBeste verwirft jede Gruppe mit einer Runde unter der Mindestzeit).
  function skAuswerten(lauf) {
    if (!lauf || !Array.isArray(lauf.runden) || !lauf.runden.length) return null;
    if (lauf.virtuell) {
      // Virtuelle MP-Rennen werten ueber vfZeitenAbschluss() (keine doppelten Eintraege).
      if (lauf.mpZeiten) return null;
      const vtiles = lauf.tiles || [];
      const vcode = lauf.freiId ? '' : (vtiles.length >= 3 ? trackToCode(vtiles, 0) : '');
      const vdef = vcode ? { code: vcode, runden: 1 } : null;
      const vminMs = lauf.freiId ? 1000 : (vdef ? chMinRundeMs(vdef) : 1000);
      // Virtuelle 3D-Fahrten pruefen >= 75 % Streckenfortschritt selbst; die 45-ms-Sensorabtastung darf sie nicht verwerfen.
      const vrunden = lauf.runden.map((r) => (r.ungueltig || !(r.ms >= vminMs) ? 0 : Math.round(r.ms)));
      if (!vrunden.some((x) => x > 0)) return null;
      const basis = lauf.freiId ? 'frei:' + lauf.freiId : skSchluessel(vtiles);
      if (!basis) return null;
      const vkey = basis + (lauf.gegen ? '|gegen' : '');
      const basisName = lauf.freiId && typeof VF_FREIE !== 'undefined' && VF_FREIE[lauf.freiId]
        ? t(VF_FREIE[lauf.freiId].name) : skStreckenName(basis);
      const vname = basisName + (lauf.gegen ? ' (' + t('Gegenrichtung') + ')' : '');
      if (typeof skVirtuellFahrtEnde === 'function') {
        return skVirtuellFahrtEnde({ key: vkey, name: vname, runden: vrunden, fahrgefuehl: lauf.fahrgefuehl, auto: lauf.auto, minMs: vminMs });
      }
      return null;
    }
    const tiles = lauf.tiles;
    const code = trackToCode(tiles, 0);
    const def = { code, runden: 1 };
    const minMs = chMinRundeMs(def);
    let quote = 1;
    const runden = lauf.runden.map((r) => {
      if (r.ungueltig || !(r.ms >= minMs)) return 0;
      const pr = chRundePruefen(def, r.gelesen || []);
      if (!pr.ok) return 0;
      quote = Math.min(quote, pr.quote);
      return r.ms;
    });
    const gueltig = runden.filter((x) => x > 0);
    if (!gueltig.length) return null;
    const o = chOnline();
    const strafenOk = typeof onlineSpeichernErlaubt !== 'function' || onlineSpeichernErlaubt();
    const teilen = skSyncAn() && !!o.url && strafenOk;
    if (skSyncAn() && !!o.url && !strafenOk) showHudToast(t('Online-Speicherung aus: Bahn-Strafen sind deaktiviert'));
    const e = { zeit: Math.min(...gueltig), runden, datum: zeitTagMs(), fahrer: o.fahrer || '',
      auto: lauf.auto !== undefined && lauf.auto !== '' ? String(lauf.auto) : ((typeof playerCar !== 'undefined' && playerCar) ? garageLabel(playerCar) : ''),
      geraet: chGeraet(),
      quote: Math.round(quote * 100) / 100, geteilt: teilen, code,
      fahrgefuehl: skFgGueltig(lauf.fahrgefuehl || skFgAktuell()) };
    const key = skSchluessel(tiles);
    skLokalSpeichern(key, e);
    if (teilen) skHochladen(key, e, o);
    if (skSeiteOffen('edit')) skEditorZeichnen();
    if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (err) { /* egal */ } }
    return { key, eintrag: e, gesendet: teilen };
  }

  // ---- Lokale Zeiten ----
  // Einmalig: Ablagen aus 1.3.20 hatten den alten Schluessel (rueckwaerts = dieselbe). Neu
  // einsortiert nach dem gefahrenen Code, wenn er dabei ist, sonst nach dem alten Schluessel.
  // v1.8.105 (Version '4'): derselbe Weg rechnet jetzt den Schluessel mit Boxengasse = zwei Geraden; Listen, die dabei
  // denselben Schluessel bekommen, werden mit skMischenListen vereint (Doppelte raus). Die virtuelle Ablage
  // (SK_V_STORE: Schluessel ohne '|v', 'frei:<id>', '|gegen') wandert im selben Schritt (skStoreVereinen).
  function skMigrieren(d) {
    let v = null;
    try { v = localStorage.getItem(SK_STORE_V); } catch (e) { v = '2'; }
    if (v === SK_STORE_VERSION) return d;
    const neu = {};
    Object.keys(d).forEach((k) => {
      (Array.isArray(d[k]) ? d[k] : []).forEach((e) => {
        const nk = skSchluesselAusCode(e.code || k) || skSchluesselNorm(k) || k;
        neu[nk] = skMischenListen(neu[nk], [e]);   // v1.7.140: gleiche Schluessel zusammengefuehrt, Doppelte raus
      });
    });
    chSchreiben(SK_STORE, neu);
    try {
      const vd = chLesen(SK_V_STORE, {});
      if (vd && typeof vd === 'object' && !Array.isArray(vd) && Object.keys(vd).length) chSchreiben(SK_V_STORE, skStoreVereinen(vd));
    } catch (e) { /* ohne */ }
    try { localStorage.setItem(SK_STORE_V, SK_STORE_VERSION); } catch (e) { /* privat */ }
    return neu;
  }
  // v1.7.140 BESTELLT: "Wenn zwei Strecken mit demselben Code dazukommen, sollen ihre Zeiten zusammengefuehrt werden."
  // Mehrere Zeitlisten zu einer: gleiche Eintraege (Zeit, Datum, Fahrer, Geraet, Runden) nur einmal, schnellste zuerst,
  // hoechstens 30 (die Bestzeiten bleiben).
  function skMischenListen() {
    const gesehen = new Set(), raus = [];
    [].slice.call(arguments).forEach((l) => (Array.isArray(l) ? l : []).forEach((e) => {
      if (!e || !(+e.zeit > 0)) return;
      const k = [Math.round(e.zeit), e.datum || 0, e.fahrer || '', e.geraet || '', Array.isArray(e.runden) ? e.runden.join(',') : ''].join('|');
      if (gesehen.has(k)) return;
      gesehen.add(k);
      raus.push(e);
    }));
    return raus.sort((a, b) => a.zeit - b.zeit).slice(0, 30);
  }
  // Zwei Ablagen { Schluessel: [Eintraege] } zusammenfuehren; Schluessel verschiedener Schreibweise (gedreht, gespiegelt)
  // mit demselben skSchluesselNorm landen in einer Liste.
  function skStoreVereinen(a, b) {
    const neu = {};
    [a, b].forEach((d) => {
      if (!d || typeof d !== 'object' || Array.isArray(d)) return;
      Object.keys(d).forEach((k) => {
        const nk = skSchluesselNorm(k) || k;
        neu[nk] = skMischenListen(neu[nk], d[k]);
      });
    });
    return neu;
  }
  // Fuer das Einlesen einer Sicherung (98b-sicherung.js): die gesicherte Ablage mit der vorhandenen vereinen.
  function skStoreMischen(storeKey, json) {
    try {
      const fremd = JSON.parse(json);
      const hier = chLesen(storeKey, {});
      return JSON.stringify(skStoreVereinen(hier, fremd));
    } catch (e) { return json; }
  }
  function skLokalAlle() {
    const d = chLesen(SK_STORE, {});
    return skMigrieren(d && typeof d === 'object' && !Array.isArray(d) ? d : {});
  }
  function skLokalSpeichern(key, e) {
    const alle = skLokalAlle();
    alle[key] = skMischenListen(alle[key], [e]);
    const keys = Object.keys(alle);
    if (keys.length > 200) {
      const neu = (k) => Math.max(0, ...alle[k].map((x) => x.datum || 0));
      keys.sort((a, b) => neu(b) - neu(a)).slice(200).forEach((k) => { delete alle[k]; });
    }
    chSchreiben(SK_STORE, alle);
  }
  // Eigene Zeiten dieser Strecke: die neue Ablage plus die Time-Attack-Bestzeiten
  // (omegasim-bestzeiten), deren gespeicherter Code auf denselben Schluessel fuehrt.
  // v1.6.60: virtuelle Zeiten liegen getrennt (SK_V_STORE), Schluessel ohne '|v'.
  const SK_V_STORE = 'omegasim-vf-strecken-zeiten';
  function skVLokalAlle() {
    // v1.8.105: erst wandern (skMigrieren, ueber skLokalAlle), falls die echte Ablage noch nicht gelesen wurde.
    let v = SK_STORE_VERSION;
    try { v = localStorage.getItem(SK_STORE_V); } catch (e) { v = SK_STORE_VERSION; }
    if (v !== SK_STORE_VERSION) skLokalAlle();
    const d = chLesen(SK_V_STORE, {});
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  }
  function skVLokalSpeichern(key, e) {
    const alle = skVLokalAlle();
    alle[key] = skMischenListen(alle[key], [e]);
    const keys = Object.keys(alle);
    if (keys.length > 100) keys.sort((a, b) => Math.max(0, ...alle[b].map((x) => x.datum || 0)) - Math.max(0, ...alle[a].map((x) => x.datum || 0)))
      .slice(100).forEach((k) => { delete alle[k]; });
    chSchreiben(SK_V_STORE, alle);
  }
  function skLokal(key) {
    if (skIstV(key)) {
      return (skVLokalAlle()[key.slice(0, -2)] || []).map((z) => ({ zeit_ms: +z.zeit, fahrer: z.fahrer || '', auto: z.auto || '',
        geraet: z.geraet || chGeraet(), runden_ms: Array.isArray(z.runden) ? z.runden.map(Number) : [], quelle: 'lokal',
        fahrgefuehl: skFgGueltig(z.fahrgefuehl), tag: zeitTagIso(z.datum, { echt: true }) }));
    }
    const eig = (skLokalAlle()[key] || []).map((z) => ({ zeit_ms: +z.zeit, fahrer: z.fahrer || '', auto: z.auto || '',
      geraet: z.geraet || chGeraet(), runden_ms: Array.isArray(z.runden) ? z.runden.map(Number) : [], quelle: 'lokal',
      fahrgefuehl: skFgGueltig(z.fahrgefuehl), tag: zeitTagIso(z.datum, { echt: true }) }));
    const alle = typeof bestzeitLesen === 'function' ? bestzeitLesen() : {};
    Object.keys(alle).forEach((k) => {
      const bz = alle[k];
      if (!bz || !bz.fahrer || skSchluesselAusCode(bz.code || k) !== key) return;
      Object.values(bz.fahrer).forEach((f) => {
        if (f && f.beste > 0) eig.push({ zeit_ms: +f.beste, fahrer: chOnline().fahrer || '', auto: f.name || '',
          geraet: chGeraet(), runden_ms: [], quelle: 'lokal', fahrgefuehl: 'unbekannt', tag: zeitTagIso(f.datum, { echt: true }) });
      });
    });
    return eig;
  }

  // ---- Senden: ueber die Warteschlange der Challenges (CH_AUSGANG, offline-fest) ----
  function skStreckenName(key) {
    try {
      const store = loadTrackStore();
      for (const name of Object.keys(store)) {
        const tl = migrateTiles((store[name].tiles || []).slice());
        if (tl.length >= 3 && skSchluessel(tl) === key) return name.slice(0, 32);
      }
    } catch (e) { /* ohne Namen */ }
    return '';
  }
  function skHochladen(key, e, o) {
    // Die Teilezahl kommt aus dem GEFAHRENEN Code (d.code), denn der Server zaehlt mit stTeile(d.code).
    // Vorher aus codeToTrack(key) konnte sie bei einer Abweichung zwischen key und code (z. B. durch
    // nicht kodierte Kacheln) vom Serverwert abweichen -> "Teilezahl passt nicht zur Strecke".
    const p = codeToTrack(e.code || key);
    // v1.8.105: 'strecke' im Schluessel bis 1.8.104 (Boxengasse = B). Das Skript bis 1.8.104 prueft
    // stSchluessel(strecke) === stSchluessel(code) mit seiner alten Regel und lehnte den neuen Schluessel bei einer
    // Strecke mit Boxengasse ab; das neue Skript rechnet beide mit der neuen Regel und speichert ohnehin seinen eigenen.
    const streckeSenden = p && p.tiles.length >= 3 ? skSchluesselAlt(p.tiles) : key;
    const eintrag = { art: 'strecke-zeit', strecke: streckeSenden, code: e.code || key, teile: p ? p.tiles.length : 0,
      zeit_ms: Math.round(e.zeit), runden_ms: e.runden.map(Math.round), fahrer: e.fahrer, auto: String(e.auto || '').slice(0, 40),
      geraet: e.geraet, quote: e.quote, fahrgefuehl: skFgGueltig(e.fahrgefuehl), streckenname: skStreckenName(key),
      version: ($('app-version') || {}).textContent || '' };
    // v1.7.78: die Spur der schnellsten Runde geht mit (Teilzeiten fuer Drivatare); daraus auch der eigene Drivatar.
    try {
      const spur = typeof teleSpurFuerUpload === 'function' ? teleSpurFuerUpload(e.runden.map((x) => (x > 0 ? x : Infinity))) : null;
      // v1.9.14: mit Herkunft (Streckenzeiten) und Rundenzeiten (Streuung des Drivatars).
      if (spur) { eintrag.spur = spur; if (typeof dvAusSpur === 'function') { let sl = ''; try { sl = 'strecke|' + skSchluessel(p.tiles); } catch (e3) { sl = 'strecke|'; } dvAusSpur(spur, e.fahrer, e.geraet, 'eigen', { liste: sl, runden: e.runden }); } }
    } catch (e2) { /* ohne Spur */ }
    eintrag.nr = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    eintrag.url = o.url;
    chAusgangSchreiben(chAusgangLesen().concat([eintrag]));
    chAusgangZeichnen();
    if (!chNetzErlaubt()) { chSpaeter(); return; }
    chAusgangSenden();
  }
  // Aus chEintragSenden, wenn das Sheet eine Streckenzeit bestaetigt hat.
  // ---- v1.6.60: VIRTUELLE ZEITEN EINER FAHRT -------------------------------------------------------
  // Aus virtuellBeenden (60d-virtuell.js): alle vollen Runden der virtuellen Fahrt (nicht Challenge/Studie, die haben
  // eigene Listen). Lokal immer; online nur mit "Zeiten online synchronisieren" (wie echte Streckenzeiten) und nur, wenn
  // das Apps Script virtuelle Zeiten kennt (chEintragSenden prueft das an fahrt 'virtuell').
  // lauf: { key (ohne '|v'), name, runden: [ms], fahrgefuehl, auto, minMs }
  function skVirtuellFahrtEnde(lauf) {
    if (!lauf || !Array.isArray(lauf.runden)) return null;
    const runden = lauf.runden.map((ms) => (ms >= (lauf.minMs || 1000) ? Math.round(ms) : 0));
    const gueltig = runden.filter((x) => x > 0);
    if (!gueltig.length) return null;
    const o = chOnline();
    const strafenOk = typeof onlineSpeichernErlaubt !== 'function' || onlineSpeichernErlaubt();
    const teilen = skSyncAn() && !!o.url && strafenOk;
    if (skSyncAn() && !!o.url && !strafenOk) showHudToast(t('Online-Speicherung aus: Bahn-Strafen sind deaktiviert'));
    const e = { zeit: Math.min(...gueltig), runden, datum: zeitTagMs(), fahrer: o.fahrer || '', auto: String(lauf.auto || '').slice(0, 40),
      geraet: chGeraet(), geteilt: teilen, fahrgefuehl: skFgGueltig(lauf.fahrgefuehl), name: lauf.name || '' };
    skVLokalSpeichern(lauf.key, e);
    if (teilen) {
      const eintrag = { art: 'strecke-zeit', fahrt: 'virtuell', strecke: lauf.key, zeit_ms: e.zeit, runden_ms: runden, fahrer: e.fahrer,
        auto: e.auto, geraet: e.geraet, fahrgefuehl: e.fahrgefuehl, streckenname: String(lauf.name || '').slice(0, 32),
        version: ($('app-version') || {}).textContent || '' };
      eintrag.nr = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      eintrag.url = o.url;
      chAusgangSchreiben(chAusgangLesen().concat([eintrag]));
      chAusgangZeichnen();
      if (chNetzErlaubt()) chAusgangSenden(); else chSpaeter();
    }
    if (skSeiteOffen('edit')) skEditorZeichnen();
    if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (err) { /* egal */ } }
    return { key: lauf.key, eintrag: e, gesendet: teilen };
  }
  function skNachUpload(key) {
    key = skSchluesselNorm(key) || key;   // v1.8.105: gesendet wird der alte Schluessel (skHochladen), gemerkt der neue
    const z = skOnline.zeiten[key];
    if (z) z.at = 0;
    if (skIstV(key)) skOnline.listeVAt = 0; else skOnline.listeAt = 0;
    if (skSeiteOffen('edit')) skEditorZeichnen();
    if (skSeiteOffen('ch-sk') && skDetail && skDetail.strecke === key) skDetailZeichnen();
    if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (err) { /* egal */ } }
  }

  // ---- Online lesen (auch mit Schalter AUS: Lesen schickt nichts Persoenliches) ----
  const skOnline = { liste: null, listeAt: 0, listeLaedt: false, listeFehler: false, zeiten: {} };
  let skCacheGeladen = false;
  function skCacheLaden() {
    if (skCacheGeladen) return;
    skCacheGeladen = true;
    const c = chLesen(SK_CACHE_STORE, null);
    if (!c || typeof c !== 'object') return;
    if (Array.isArray(c.liste) && !skOnline.liste) { skOnline.liste = c.liste; skOnline.listeAt = 0; }
    if (c.zeiten && typeof c.zeiten === 'object') {
      Object.keys(c.zeiten).forEach((k) => {
        const z = c.zeiten[k];
        if (!skOnline.zeiten[k] && z && Array.isArray(z.zeiten)) skOnline.zeiten[k] = { zeiten: z.zeiten, at: 0, stand: z.stand || 0 };
      });
    }
  }
  function skCacheSchreiben() {
    const keys = Object.keys(skOnline.zeiten).filter((k) => Array.isArray(skOnline.zeiten[k].zeiten))
      .sort((a, b) => (skOnline.zeiten[b].stand || 0) - (skOnline.zeiten[a].stand || 0)).slice(0, 30);
    const zeiten = {};
    keys.forEach((k) => { zeiten[k] = { zeiten: skOnline.zeiten[k].zeiten.slice(0, 100), stand: skOnline.zeiten[k].stand || 0 }; });
    try { localStorage.setItem(SK_CACHE_STORE, JSON.stringify({ liste: skOnline.liste, zeiten })); } catch (e) { /* voll */ }
  }
  function skGet(query) {
    const url = skUrl();
    if (!url) return Promise.reject(new Error('keine Adresse'));
    const holen = () => fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + query, { cache: 'no-store' }).then((r) => r.json());
    // Einmal wiederholen: dieselbe sporadische 404 der Google-Echo-Seite wie bei den Challenges.
    return holen().catch(() => new Promise((ok) => setTimeout(ok, 1200)).then(holen));
  }
  // Community-Strecken: ?strecken=1&geraet=<g> -> { ok, strecken: [{ strecke, name, fahrer, beste_ms,
  // beste_fahrer, laeufe, eigene, je: { <fahrgefuehl>: { fahrer, beste_ms, beste_fahrer } } }] }.
  // Die Geraetekennung (zufaellig, ohne Personenbezug, geht ohnehin mit jeder Zeit mit) laesst den
  // Server auch eigene Strecken mit weniger Fahrern liefern.
  function skListeHolen(frisch) {
    skCacheLaden();
    if (!skUrl() || skOnline.listeLaedt || !chNetzErlaubt()) return Promise.resolve(skOnline.liste);
    if (skVirtuellAn() ? (!frisch && skOnline.listeV && Date.now() - (skOnline.listeVAt || 0) < SK_LISTE_MS)
      : (!frisch && skOnline.liste && Date.now() - skOnline.listeAt < SK_LISTE_MS)) return Promise.resolve(skVirtuellAn() ? skOnline.listeV : skOnline.liste);
    skOnline.listeLaedt = true;
    // v1.6.60: im Modus Virtuell die virtuellen Strecken (?vstrecken=1); deren Schluessel bekommen '|v'.
    const virt = skVirtuellAn();
    if (virt) {
      return skGet('vstrecken=1&geraet=' + encodeURIComponent(chGeraet())).then((j) => {
        if (!j || !j.ok || !Array.isArray(j.strecken)) throw new Error((j && j.fehler) || 'keine Antwort');
        skOnline.listeV = j.strecken.map((s) => Object.assign({}, s, { strecke: s.strecke + '|v' }));
      }).catch(() => { skOnline.listeVFehler = true; })
        .then(() => { skOnline.listeLaedt = false; skOnline.listeVAt = Date.now(); return skOnline.listeV; });
    }
    return skEchteListeLaden().then(() => { skOnline.listeLaedt = false; return skOnline.liste; });
  }
  // Die echte Liste (?strecken=1). v1.8.105: auch aus dem Modus Virtuell (skFahrenListeAuffrischen), denn die
  // Ersatzstrecke kommt aus den neuesten ECHTEN Zeiten; danach wird sie neu gewaehlt (skErsatzNeu).
  function skEchteListeLaden() {
    if (skOnline.echtLaedt) return Promise.resolve(skOnline.liste);
    skOnline.echtLaedt = true;
    return skGet('strecken=1&geraet=' + encodeURIComponent(chGeraet())).then((j) => {
      if (!j || !j.ok || !Array.isArray(j.strecken)) throw new Error((j && j.fehler) || 'keine Antwort');
      skOnline.liste = j.strecken; skOnline.listeFehler = false;
      skCacheSchreiben();
      skErsatzNeu();
    }).catch(() => { skOnline.listeFehler = true; })
      .then(() => { skOnline.echtLaedt = false; skOnline.listeAt = Date.now(); return skOnline.liste; });
  }
  // ---- v1.8.105: Listen und Zeiten des Servers auf den neuen Schluessel bringen ----
  // Solange das Apps Script von 1.8.105 nicht eingespielt ist, fuehrt der Server eine Strecke mit Boxengasse und dieselbe
  // mit zwei Geraden unter zwei Schluesseln. Die App vereint sie beim Lesen: Listeneintraege mit demselben neuen Schluessel
  // werden EIN Eintrag (skListeVereinen, 'varianten' = die Schluessel des Servers), und die Zeiten einer Strecke werden
  // von allen Varianten geholt und ohne Doppelte vereint (skZeitenHolen). Mit dem neuen Skript gibt es je Strecke nur
  // noch einen Schluessel; dann ist das eine einzige Abfrage wie vorher. So geht vor und nach dem Einspielen keine Zeit
  // verloren oder verschwindet.
  function skEintragVereinen(a, b) {
    const je = {};
    [a.je, b.je].forEach((q) => {
      if (!q || typeof q !== 'object') return;
      Object.keys(q).forEach((fg) => {
        const y = q[fg];
        if (!y) return;
        const x = je[fg];
        if (!x) { je[fg] = Object.assign({}, y); return; }
        const neu = +y.beste_ms > 0 && (!(+x.beste_ms > 0) || +y.beste_ms < +x.beste_ms);
        je[fg] = { fahrer: Math.max(+x.fahrer || 0, +y.fahrer || 0), beste_ms: neu ? +y.beste_ms : +x.beste_ms,
                   beste_fahrer: neu ? y.beste_fahrer : x.beste_fahrer };
      });
    });
    const bNeu = +b.beste_ms > 0 && (!(+a.beste_ms > 0) || +b.beste_ms < +a.beste_ms);
    const zu = (s) => +s.zuletzt || Date.parse(s.zuletzt) || 0;
    // Fahrer: dieselben Geraete koennen unter beiden Schluesseln stehen; der groessere Wert zaehlt sie nicht doppelt.
    return Object.assign({}, a, { fahrer: Math.max(+a.fahrer || 0, +b.fahrer || 0), laeufe: (+a.laeufe || 0) + (+b.laeufe || 0),
      beste_ms: bNeu ? +b.beste_ms : +a.beste_ms, beste_fahrer: bNeu ? b.beste_fahrer : a.beste_fahrer,
      eigene: !!(a.eigene || b.eigene), name: a.name || b.name || '', je, zuletzt: Math.max(zu(a), zu(b)),
      varianten: (a.varianten || []).concat((b.varianten || []).filter((v) => (a.varianten || []).indexOf(v) < 0)) });
  }
  const skVereintMerk = new WeakMap();
  function skListeVereinen(liste) {
    if (!Array.isArray(liste)) return [];
    const m = skVereintMerk.get(liste);
    if (m && m.n === liste.length) return m.raus;
    const je = new Map();
    liste.forEach((s) => {
      if (!s || typeof s.strecke !== 'string') return;
      const k = skSchluesselNorm(s.strecke) || s.strecke;
      const s2 = Object.assign({}, s, { strecke: k, varianten: [s.strecke] });
      je.set(k, je.has(k) ? skEintragVereinen(je.get(k), s2) : s2);
    });
    const raus = [...je.values()];
    skVereintMerk.set(liste, { n: liste.length, raus });
    return raus;
  }
  // Weitere Schreibweisen eines Schluessels (z. B. der alte der Strecke im Editor), bevor die Liste geladen ist.
  const skVariantenExtra = {};
  function skVariantenMerken(key, tiles) {
    if (!key || skIstV(key)) return;
    try {
      const alt = skSchluesselAlt(tiles);
      if (!alt || alt === key) return;
      const l = skVariantenExtra[key] || (skVariantenExtra[key] = []);
      if (l.indexOf(alt) < 0) l.push(alt);
    } catch (e) { /* ohne */ }
  }
  function skVarianten(key) {
    const raus = [key];
    const dazu = (v) => { if (typeof v === 'string' && v && raus.indexOf(v) < 0) raus.push(v); };
    skListeVereinen(skIstV(key) ? skOnline.listeV : skOnline.liste).forEach((s) => { if (s.strecke === key) (s.varianten || []).forEach(dazu); });
    (skVariantenExtra[key] || []).forEach(dazu);
    return raus.slice(0, 6);
  }
  // Zeiten einer Strecke: ?strecke=<code> -> { ok, strecke, anzahl, zeiten: [...] }
  // v1.8.105: von jeder Variante des Schluessels (skVarianten), vereint ohne Doppelte.
  function skZeitenHolen(key, frisch) {
    skCacheLaden();
    const z = skOnline.zeiten[key] || (skOnline.zeiten[key] = { zeiten: null, at: 0 });
    if (!skUrl() || z.laedt || !chNetzErlaubt()) return Promise.resolve(z);
    if (!frisch && z.zeiten && Date.now() - z.at < SK_ZEITEN_MS) return Promise.resolve(z);
    z.laedt = true;
    const abfrage = (k) => skGet(skIstV(k) ? 'vstrecke=' + encodeURIComponent(k.slice(0, -2)) : 'strecke=' + encodeURIComponent(k)).then((j) => {
      if (!j || !j.ok || !Array.isArray(j.zeiten)) throw new Error((j && j.fehler) || 'keine Antwort');
      return j;
    });
    const varianten = skVarianten(key);
    // Die erste (der Schluessel selbst) muss gehen; eine fehlende weitere Variante kostet nur ihre Zeiten.
    return Promise.all(varianten.map((k, i) => abfrage(k).catch((e) => { if (i === 0) throw e; return null; }))).then((js) => {
      const gesehen = new Set(), zeiten = [];
      js.forEach((j) => (j ? j.zeiten : []).forEach((x) => {
        const tag = zeitTagIso(x.zeitpunkt, { echt: true });
        const xSauber = x && x.zeitpunkt ? Object.assign({}, x, { zeitpunkt: tag }) : x;
        const rSig = Array.isArray(xSauber.runden_ms) ? xSauber.runden_ms.join(',') : '';
        const id = [xSauber.geraet, xSauber.zeit_ms, tag, xSauber.fahrer, xSauber.fahrgefuehl, rSig].join('|');
        if (gesehen.has(id)) return;
        gesehen.add(id);
        zeiten.push(xSauber);
      }));
      zeiten.sort((a, b) => (+a.zeit_ms || 0) - (+b.zeit_ms || 0));
      z.zeiten = zeiten; z.fehler = false; z.stand = Date.now();
      z.anzahl = js.length === 1 ? (js[0].anzahl || zeiten.length) : zeiten.length;
      skCacheSchreiben();
    }).catch(() => { z.fehler = true; })
      .then(() => { z.laedt = false; z.at = Date.now(); return z; });
  }

  // ---- Zusammenfuehren: online + lokal in EINER Liste ----
  function skAlleZeiten(key) {
    const on = skOnline.zeiten[key];
    const online = on && Array.isArray(on.zeiten) ? on.zeiten.map((z) => ({ zeit_ms: +z.zeit_ms, fahrer: String(z.fahrer || ''),
      auto: String(z.auto || ''), geraet: String(z.geraet || ''), fahrgefuehl: skFgGueltig(z.fahrgefuehl),
      runden_ms: Array.isArray(z.runden_ms) ? z.runden_ms.map(Number) : [], quelle: 'online',
      tag: zeitTagIso(z.zeitpunkt, { echt: true }) })) : [];
    const da = (z) => online.some((x) => x.geraet === z.geraet && Math.abs(x.zeit_ms - z.zeit_ms) < 2);
    const lokal = skLokal(key).filter((z) => !da(z));
    return { eintraege: online.concat(lokal).filter((z) => z.zeit_ms > 0), online: !!(on && Array.isArray(on.zeiten)),
             laedt: !!(on && on.laedt), fehler: !!(on && on.fehler), stand: on ? on.stand : 0 };
  }
  // Je Fahrer (Geraet) die beste Runde, schnellste zuerst.
  function skBestzeiten(eintraege) {
    const beste = new Map();
    eintraege.forEach((z, i) => {
      const wer = z.geraet || ('?' + z.fahrer + '_' + i);
      if (!beste.has(wer) || z.zeit_ms < beste.get(wer).zeit_ms) beste.set(wer, z);
    });
    return [...beste.values()].sort((a, b) => a.zeit_ms - b.zeit_ms);
  }
  // Je Fahrer die beste Summe aus drei aufeinanderfolgenden gueltigen Runden.
  function skDreier(eintraege, minMs) {
    const beste = new Map();
    eintraege.forEach((z, i) => {
      const b = chDreierBeste(z.runden_ms, minMs);
      if (b === null) return;
      const wer = z.geraet || ('?' + z.fahrer + '_' + i);
      if (!beste.has(wer) || b < beste.get(wer).best) beste.set(wer, Object.assign({}, z, { best: b }));
    });
    return [...beste.values()].sort((a, b) => a.best - b.best);
  }
  // Eigene Strecken (lokal gespeicherte Zeiten) als Eintraege wie aus ?strecken=1.
  function skEigeneStrecken() {
    const alle = skLokalAlle();
    // v1.7.140 BESTELLT: Zeiten auch ohne gespeicherte Strecke unter ihrem Code zeigen. Time-Attack-Bestzeiten
    // (omegasim-bestzeiten) einer Strecke ohne Rennzeiten standen bisher nicht in der Liste.
    try {
      const bz = typeof bestzeitLesen === 'function' ? bestzeitLesen() : {};
      Object.keys(bz).forEach((k0) => {
        const e0 = bz[k0];
        if (!e0 || !e0.fahrer) return;
        const k = skSchluesselAusCode(e0.code || k0);
        if (!k || (Array.isArray(alle[k]) && alle[k].length)) return;
        const l = Object.values(e0.fahrer).filter((f) => f && f.beste > 0)
          .map((f) => ({ zeit: +f.beste, fahrer: chOnline().fahrer || '', auto: f.name || '', datum: f.datum || 0, fahrgefuehl: 'unbekannt', runden: [] }));
        if (l.length) alle[k] = l;
      });
    } catch (e) { /* ohne */ }
    return Object.keys(alle).filter((k) => Array.isArray(alle[k]) && alle[k].length && codeToTrack(k)).map((k) => {
      const je = {};
      alle[k].forEach((e) => {
        const fg = skFgGueltig(e.fahrgefuehl);
        if (!je[fg] || e.zeit < je[fg].beste_ms) je[fg] = { fahrer: 1, beste_ms: +e.zeit, beste_fahrer: e.fahrer || '' };
      });
      const best = alle[k].reduce((a, b) => (a.zeit <= b.zeit ? a : b));
      return { strecke: k, name: skStreckenName(k), fahrer: 1, beste_ms: +best.zeit, beste_fahrer: best.fahrer || '',
               je, eigene: true, nurLokal: true };
    });
  }
  // Community-Strecken: alle mit MEHR als 3 verschiedenen Fahrern (auch wenn der Server mehr
  // schickt) und alle, zu denen dieses Geraet Zeiten beigetragen hat (online: eigene=true vom
  // Server, lokal: omegasim-strecken-zeiten). Meiste Fahrer zuerst, dann die schnellere Bestzeit.
  function skCommunityGefiltert(liste, eigene) {
    const raus = [];
    const gesehen = {};
    // v1.8.105: Eintraege mit demselben neuen Schluessel werden vereint (skListeVereinen), nicht mehr verworfen.
    skListeVereinen(liste).forEach((s) => {
      if (!s || typeof s.strecke !== 'string' || !codeToTrack(s.strecke) || gesehen[s.strecke]) return;
      gesehen[s.strecke] = Object.assign({}, s, { eigene: !!s.eigene });
      raus.push(gesehen[s.strecke]);
    });
    (Array.isArray(eigene) ? eigene : []).forEach((s) => {
      if (gesehen[s.strecke]) { gesehen[s.strecke].eigene = true; if (!gesehen[s.strecke].name && s.name) gesehen[s.strecke].name = s.name; return; }
      gesehen[s.strecke] = s;
      raus.push(s);
    });
    return raus.filter((s) => (+s.fahrer || 0) >= SK_MIN_FAHRER || s.eigene)
      .sort((a, b) => ((+b.fahrer || 0) - (+a.fahrer || 0)) || ((+a.beste_ms || 0) - (+b.beste_ms || 0)));
  }

  // ---- Anzeige ----
  let skFgWahl = null;          // gewaehltes Fahrgefuehl in der Streckenansicht (null = das eigene aktuelle)
  function skSeiteOffen(key) { const p = $('sub-' + key); return !!(p && p.classList.contains('on')); }
  function skZelle(tr, txt, kl) {
    const td = document.createElement('td');
    td.textContent = txt;
    td.setAttribute('data-i18n-skip', '');
    if (kl) td.className = kl;
    tr.appendChild(td);
    return td;
  }
  function skWer(z) { return (z.fahrer || t('ohne Namen')) + (z.auto ? ' · ' + z.auto : ''); }
  function skMarke(td, z) {
    const tagTxt = zeitTagAnzeige(z.tag || z.zeitpunkt || z.datum);
    if (tagTxt) {
      const sp = document.createElement('span');
      sp.className = 'sk-tag';
      sp.textContent = tagTxt;
      td.appendChild(document.createTextNode(' '));
      td.appendChild(sp);
    }
    if (z.quelle !== 'lokal') return;
    const m = document.createElement('span');
    m.className = 'sk-lokal';
    m.textContent = t('nur lokal');
    td.appendChild(document.createTextNode(' '));
    td.appendChild(m);
  }
  // Zeichnet Fahrgefuehl-Auswahl, Status, Bestzeiten und beste 3 Runden einer Strecke in `host`.
  function skZeichnen(host, key) {
    if (!host) return;
    const p = codeToTrack(key);
    const minMs = p ? chMinRundeMs({ code: key, runden: 1 }) : 0;
    const a = skAlleZeiten(key);
    const virtListe = skIstV(key);
    const aktuell = virtListe
      ? (typeof vfFahrgefuehlId === 'function' ? vfFahrgefuehlId() : 'vf-gt3')
      : skFgAktuell();
    const wahlPasst = skFgWahl && (virtListe ? /^vf-/.test(skFgWahl) : !/^vf-/.test(skFgWahl));
    const wahl = wahlPasst ? skFgWahl : aktuell;
    // Chips: das eigene aktuelle Fahrgefuehl immer, dazu jedes, zu dem es Zeiten gibt.
    const fgs = [aktuell];
    a.eintraege.forEach((z) => { if (fgs.indexOf(z.fahrgefuehl) < 0) fgs.push(z.fahrgefuehl); });
    if (fgs.indexOf(wahl) < 0) fgs.push(wahl);
    fgs.sort((x, y) => SK_FAHRGEFUEHLE.indexOf(x) - SK_FAHRGEFUEHLE.indexOf(y));
    host.innerHTML = '';
    const chips = document.createElement('div');
    chips.className = 'sk-chips';
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', t('Fahrgefühl'));
    fgs.forEach((fg) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sk-chip' + (fg === wahl ? ' an' : '');
      b.dataset.fg = fg;
      b.setAttribute('aria-pressed', fg === wahl ? 'true' : 'false');
      b.setAttribute('data-i18n-skip', '');
      const n = new Set(a.eintraege.filter((z) => z.fahrgefuehl === fg).map((z) => z.geraet)).size;
      b.textContent = skFgName(fg) + (n ? ' (' + n + ')' : '');
      b.onclick = () => { skFgWahl = fg; skZeichnen(host, key); };
      chips.appendChild(b);
    });
    host.appendChild(chips);
    const eintraege = a.eintraege.filter((z) => z.fahrgefuehl === wahl);
    const st = document.createElement('p');
    st.className = 'muted sk-status';
    st.setAttribute('data-i18n-skip', '');
    const lokalN = eintraege.filter((z) => z.quelle === 'lokal').length;
    st.textContent = (!skUrl() ? t('Nur auf diesem Gerät (keine Online-Adresse eingestellt).')
      : a.laedt && !a.online ? t('Lade Bestenliste …')
      : a.online ? t('Online-Bestenliste') + ': ' + (eintraege.length - lokalN) + ' ' + t('Zeiten')
        + (a.stand && zeitTagAnzeige(a.stand) ? ' · ' + t('Stand') + ' ' + zeitTagAnzeige(a.stand) : '')
      : a.fehler ? t('Online-Bestenliste nicht erreichbar, hier stehen deine eigenen Zeiten.')
      : t('Lade Bestenliste …'))
      + (lokalN ? ' · ' + t('nur lokal') + ': ' + lokalN : '')
      + (skSyncAn() ? '' : ' · ' + t('Deine Zeiten werden nicht geteilt.'));
    host.appendChild(st);
    const ich = chGeraet();
    const tabelle = (kopf, zeilen, leer) => {
      const h = document.createElement('h3');
      h.className = 'ch-zweite';
      h.textContent = kopf;
      host.appendChild(h);
      const tb = document.createElement('table');
      tb.className = 'ch-tabelle';
      const body = document.createElement('tbody');
      tb.appendChild(body);
      host.appendChild(tb);
      if (!zeilen.length) {
        const tr = document.createElement('tr');
        const td = skZelle(tr, leer, 'muted');
        td.colSpan = 4;
        body.appendChild(tr);
      }
      return body;
    };
    const best = skBestzeiten(eintraege);
    const b1 = tabelle(t('Bestzeit'), best, t('Noch keine Zeit auf dieser Strecke.'));
    best.slice(0, 30).forEach((z, i) => {
      const tr = document.createElement('tr');
      if (z.geraet === ich) tr.className = 'du';
      skZelle(tr, String(i + 1));
      skMarke(skZelle(tr, skWer(z)), z);
      skZelle(tr, chZeit(z.zeit_ms));
      skZelle(tr, i ? '+' + chZahl((z.zeit_ms - best[0].zeit_ms) / 1000, 3) : '–');
      b1.appendChild(tr);
    });
    const drei = skDreier(eintraege, minMs);
    const b3 = tabelle(t('Beste 3 Runden'), drei, t('Noch keine 3er-Serie'));
    drei.slice(0, 30).forEach((z, i) => {
      const tr = document.createElement('tr');
      if (z.geraet === ich) tr.className = 'du';
      skZelle(tr, String(i + 1));
      skMarke(skZelle(tr, skWer(z)), z);
      skZelle(tr, chZeit(Math.round(z.best / 3)));
      skZelle(tr, i ? '+' + chZahl((z.best - drei[0].best) / 3000, 3) : '–');
      b3.appendChild(tr);
    });
    const hw = document.createElement('p');
    hw.className = 'muted ch-stats';
    hw.textContent = t('Durchschnitt der drei schnellsten aufeinanderfolgenden Runden.');
    host.appendChild(hw);
  }
  // Im Editor: die Zeiten der Strecke, die gerade im Editor ist (Echt und Virtuell umschaltbar).
  function skEditorEffKey(tiles) {
    const key = skSchluessel(tiles);
    const virt = skEditorModus ? skEditorModus === 'v' : (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell());
    const effKey = virt ? key + (typeof vfGegenAn === 'function' && vfGegenAn() ? '|gegen' : '') + '|v' : key;
    return { key, effKey, virt };
  }
  function skEditorZeichnen() {
    const host = $('sk-editor-inhalt');
    if (!host) return;
    if (typeof raceState !== 'undefined' && (raceState === 'idle' || raceState === 'finished') && skFreiLauf) {
      try { skFreiAbschliessen(); } catch (e) { /* egal */ }
    }
    if (typeof raceMode !== 'undefined' && raceMode === 'practice' && skLauf && skLauf.runden && skLauf.runden.length) {
      try { skTrainAbschliessen(false); } catch (e) { /* egal */ }
    }
    const tiles = (typeof currentTrackTiles !== 'undefined' && currentTrackTiles) || [];
    if (tiles.length < 3) {
      host.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = t('Keine Strecke im Editor. Scanne oder baue zuerst eine Strecke.');
      host.appendChild(p);
      return;
    }
    const { key, effKey, virt } = skEditorEffKey(tiles);
    skVariantenMerken(key, tiles);
    host.innerHTML = '';
    const modusBar = document.createElement('div');
    modusBar.className = 'sk-chips sk-modus-bar';
    modusBar.setAttribute('role', 'group');
    [['r', t('Echt')], ['v', t('Virtuell')]].forEach(([m, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      const aktiv = (m === 'v') === virt;
      b.className = 'sk-chip' + (aktiv ? ' an' : '');
      b.dataset.skModus = m;
      b.setAttribute('aria-pressed', aktiv ? 'true' : 'false');
      b.textContent = label;
      b.onclick = () => { skEditorModus = m; skFgWahl = null; skEditorZeichnen(); };
      modusBar.appendChild(b);
    });
    host.appendChild(modusBar);
    const wrap = document.createElement('div');
    wrap.className = 'sk-editor-liste';
    host.appendChild(wrap);
    skZeichnen(wrap, effKey);
    const z = skOnline.zeiten[effKey];
    if (skUrl() && !(z && z.laedt) && !(z && z.zeiten && Date.now() - z.at < SK_ZEITEN_MS)) {
      skZeitenHolen(effKey, false).then(() => { if (skSeiteOffen('edit')) skEditorZeichnen(); });
    }
  }
  // Die Bestzeit einer Listenzeile: fuer das eigene aktuelle Fahrgefuehl, sonst die schnellste
  // ueberhaupt mit ihrem Fahrgefuehl.
  function skListenBestzeit(s, aktuell) {
    const je = s.je && typeof s.je === 'object' ? s.je : null;
    if (je && je[aktuell] && je[aktuell].beste_ms) return { ms: +je[aktuell].beste_ms, wer: je[aktuell].beste_fahrer || '', fg: aktuell };
    if (je) {
      let b = null;
      Object.keys(je).forEach((fg) => { if (je[fg] && je[fg].beste_ms && (!b || +je[fg].beste_ms < b.ms)) b = { ms: +je[fg].beste_ms, wer: je[fg].beste_fahrer || '', fg }; });
      if (b) return b;
    }
    return s.beste_ms ? { ms: +s.beste_ms, wer: s.beste_fahrer || '', fg: 'unbekannt' } : null;
  }
  // Challenges > Community (v1.3.62: die Strecken stehen in der gemeinsamen Liste mit den Community
  // Challenges, communityZeichnen in 72-challenges.js). Hier Statuszeile, Leertext und eine Zeile.
  function skListeStatus() {
    skCacheLaden();
    const liste = skCommunityGefiltert(skOnline.liste, skEigeneStrecken());
    return (!skUrl() ? t('Nur auf diesem Gerät (keine Online-Adresse eingestellt).')
      : skOnline.listeLaedt && !skOnline.liste ? t('Lade die gemeinsame Liste …')
      : skOnline.listeFehler && !skOnline.liste ? t('Gemeinsame Liste nicht erreichbar.')
      : t('Strecken mit Zeiten: {n}').replace('{n}', liste.filter((s) => (+s.fahrer || 0) >= SK_MIN_FAHRER).length))
      + ' · ' + t('Dein Fahrgefühl') + ': ' + skFgName(skFgAktuell());
  }
  function skListeLeerText() {
    return t('Noch keine Strecke mit Zeiten. Schalte unter Optionen > Online das Synchronisieren ein, damit deine Strecken hier erscheinen.');
  }
  function skZeile(s, aktuell) {
    const row = document.createElement('div');
    row.className = 'community-zeile';
    row.dataset.art = 'strecke';
    const auf = document.createElement('button');
    auf.type = 'button';
    auf.className = 'community-oeffnen';
    auf.setAttribute('aria-label', t('Strecke öffnen') + ': ' + (s.name || s.strecke));
    auf.onclick = () => skDetailOeffnen(s);
    const mini = document.createElement('span');
    mini.className = 'community-mini';
    mini.setAttribute('aria-hidden', 'true');
    // v1.7.119 / v2.1.56: virtuelle Strecken (<code>|v) & Nicht-CH-Strecken (frei:<id>) bekommen ihr Vorschaubild (inkl. Nachladen).
    if (typeof commMiniFuellen === 'function') commMiniFuellen(mini, skCodeTeil(s.strecke));
    else mini.innerHTML = commMiniHtml(skCodeTeil(s.strecke));
    auf.appendChild(mini);
    const tx = document.createElement('div');
    tx.className = 'community-text';
    const b = document.createElement('b');
    b.setAttribute('data-i18n-skip', '');
    b.textContent = s.name ? s.name + ' · ' + s.strecke : s.strecke;
    if (s.eigene) {
      const m = document.createElement('span');
      m.className = 'community-modus sk-eigene';
      m.textContent = s.nurLokal ? t('eigene Zeiten') + ', ' + t('nur lokal') : t('eigene Zeiten');
      b.appendChild(document.createTextNode(' '));
      b.appendChild(m);
    }
    const em = document.createElement('em');
    em.setAttribute('data-i18n-skip', '');
    const bz = skListenBestzeit(s, aktuell);
    em.textContent = t('{n} Fahrer').replace('{n}', +s.fahrer || 0)
      + (bz ? ' · ' + t('Bestzeit') + ' ' + chZeit(bz.ms) + ' (' + (bz.wer ? bz.wer + ', ' : '') + skFgName(bz.fg) + ')' : '');
    tx.appendChild(b); tx.appendChild(em);
    auf.appendChild(tx);
    row.appendChild(auf);
    // v1.7.76 BESTELLT: "Ausserdem moechte ich den 'Zeit fahren' button ueberall haben."
    const z = document.createElement('button');
    z.type = 'button';
    z.className = 'sk-zeitfahren';
    z.textContent = t('Zeit fahren');
    z.onclick = () => skZeitFahren(s);
    row.appendChild(z);
    return row;
  }
  // Eine Strecke der Liste auf Zeit fahren: echte Bahn = Strecke in den Editor und Bestzeit-Rennen; virtuell = gebaute
  // Strecke oder Toernerschleife (frei:<id>, ggf. Gegenrichtung) direkt starten, ebenfalls als Bestzeit.
  function skZeitFahren(s) {
    if (!s) return false;
    if (kRennenLaeuft()) { showHudToast(t('Erst das laufende Rennen beenden')); return false; }
    if (typeof challengeLaeuft === 'function' && challengeLaeuft()) { showHudToast(t('Erst die laufende Challenge beenden')); return false; }
    const key = String(s.strecke || ''), code = skCodeTeil(key), virt = skIstV(key);
    const rm = $('race-mode');
    if (rm && [...rm.options].some((o) => o.value === 'bestzeit')) { rm.value = 'bestzeit'; rm.dispatchEvent(new Event('change', { bubbles: true })); }
    if (code.indexOf('frei:') === 0) {
      const teile = code.slice(5).split('|'), id = teile[0];
      if (typeof VF_FREIE === 'undefined' || !VF_FREIE[id]) return false;
      if (typeof fahrModusSetzen === 'function' && !fahrModusVirtuell()) fahrModusSetzen('virtuell');
      vfStreckeSetzen(id);
      try { localStorage.setItem(VF_RICHTUNG_STORE, teile.indexOf('gegen') >= 0 ? 'gegen' : 'normal'); } catch (e) { /* egal */ }
      return vfFreiLaden(id).then(() => virtuellStarten({}), () => false);
    }
    const p = codeToTrack(code);
    if (!p) return false;
    currentTrackTiles = p.tiles;
    trackRotationDeg = 0;
    if ($('track-name')) $('track-name').value = s.name || '';
    refreshTrackPreview();
    if (virt) {
      if (typeof fahrModusSetzen === 'function' && !fahrModusVirtuell()) fahrModusSetzen('virtuell');
      if (typeof vfStreckeSetzen === 'function') vfStreckeSetzen('');
      return virtuellStarten({ tiles: p.tiles });
    }
    if (typeof konsoleZeige === 'function') konsoleZeige('fahren');
    if (typeof konsoleLosfahren === 'function') konsoleLosfahren();
    return true;
  }
  // v1.7.130 BESTELLT: "im fahren menue in streckenkachel kleines symbol anzeigen, wenn es zeiten gibt. Button einfuegen
  // 'Zeiten anzeigen', der zur seite der strecke im challenges menue fuehrt". Schluessel der Strecke in der FAHREN-Kachel
  // wie beim Hochladen: echt (nur auf der Bahn) skSchluessel der gebauten Bahn; virtuell gebaute Bahn (sonst Balkonia)
  // oder Rollrennstrecke frei:<id>, mit |gegen in Gegenrichtung, dazu |v.
  function skFahrenSchluessel() {
    if (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell()) {
      const id = typeof vfFreiWahl === 'function' ? vfFreiWahl() : '';
      let k = '';
      if (id) k = 'frei:' + id;
      else {
        let tl = currentTrackTiles && currentTrackTiles.length >= 3 ? currentTrackTiles : null;
        if (!tl) { const p = codeToTrack(vfErsatzCode()); tl = p && p.tiles; }   // v1.8.105: Ersatzstrecke
        if (tl && tl.length >= 3) k = skSchluessel(tl);
      }
      return k ? k + (typeof vfGegenAn === 'function' && vfGegenAn() ? '|gegen' : '') + '|v' : '';
    }
    if (!($('setting-ontrack') || {}).checked) return '';
    return currentTrackTiles && currentTrackTiles.length >= 3 ? skSchluessel(currentTrackTiles) : '';
  }
  // Schluessel vergleichbar machen: der Code-Teil gespiegelt/gedreht wie skSchluessel (Server-Eintraege sind schon so).
  function skSchluesselNorm(k) {
    const teile = String(k || '').split('|');
    if (teile[0] && teile[0].indexOf('frei:') !== 0) teile[0] = skSchluesselAusCode(teile[0]) || teile[0];
    return teile.join('|');
  }
  // Der Listeneintrag (wie in Challenges > Community) zur Strecke der Kachel, nur wenn er Zeiten hat; sonst null.
  function skFahrenEintrag() {
    let key = '';
    try { key = skFahrenSchluessel(); } catch (e) { key = ''; }
    if (!key) return null;
    skCacheLaden();
    // v1.8.105: die vereinten Listen (eine Zeile je neuem Schluessel), wie in Challenges > Community.
    const liste = skIstV(key) ? (typeof skVirtuelleStrecken === 'function' ? skVirtuelleStrecken() : skListeVereinen(skOnline.listeV))
      : skCommunityGefiltert(skOnline.liste, skEigeneStrecken());
    const hatZeit = (s) => +s.beste_ms > 0 || (s.je && Object.keys(s.je).some((fg) => s.je[fg] && +s.je[fg].beste_ms > 0));
    for (const s of liste) {
      if (s && typeof s.strecke === 'string' && hatZeit(s) && (s.strecke === key || skSchluesselNorm(s.strecke) === key)) return s;
    }
    return null;
  }
  // Liste im Hintergrund nachladen (hoechstens alle SK_LISTE_MS, auch nach einem Fehler), danach die Kachel neu zeichnen.
  function skFahrenListeAuffrischen() {
    if (!skUrl() || skOnline.listeLaedt || typeof chNetzErlaubt !== 'function' || !chNetzErlaubt()) return false;
    const virt = typeof fahrModusVirtuell === 'function' && fahrModusVirtuell();
    if (Date.now() - ((virt ? skOnline.listeVAt : skOnline.listeAt) || 0) < SK_LISTE_MS) return false;
    // v1.8.105: im Modus Virtuell ohne gebaute Bahn auch die echte Liste (fuer die Ersatzstrecke), danach.
    const echtDazu = virt && !(currentTrackTiles && currentTrackTiles.length >= 3) && Date.now() - (skOnline.listeAt || 0) >= SK_LISTE_MS;
    skListeHolen(false).then(() => (echtDazu && !skOnline.listeLaedt ? skEchteListeLaden() : null))
      .then(() => { if (typeof konsoleFahrenZeichnen === 'function') konsoleFahrenZeichnen(); });
    return true;
  }
  // "Zeiten anzeigen": die Seite der Strecke unter Challenges (Challenges im selben Modus Echt / Virtuell wie FAHREN).
  function skFahrenZeitenZeigen() {
    const s = skFahrenEintrag();
    if (!s) return false;
    if (typeof showTab === 'function') showTab('challenges');
    skDetailOeffnen(s);
    return true;
  }
  // ---- v1.8.105: ERSATZSTRECKE fuer Virtuell (keine Strecke gebaut) ----
  // BESTELLT: "nimm als Fallback-Strecke diejenige, von der die neuesten realen Zeiten kommen (nur, dass du den
  // gerade-ziel-gerade Teil durch pit1, pit2, ziel ersetzt (dazu müsste es online-zeiten geben)."
  // Wahl (skErsatzWaehlen): (1) online die ECHTE Strecke (nicht '|v') mit der juengsten Zeit: Feld 'zuletzt' der Liste
  // (Apps Script ab 1.8.105), sonst der juengste 'zeitpunkt' schon geladener Zeiten; (2) sonst die eigenen lokalen echten
  // Zeiten (datum, auch Time Attack); (3) sonst Balkonia (VF_ERSATZ_CODE). Die Strecke kommt aus ihrem Schluessel.
  // Umbau (skMitBoxengasse): Gerade - Start/Ziel - Gerade wird Boxengasse (B, so lang wie zwei Geraden = "pit1, pit2")
  // und dahinter Start/Ziel. Die Form bleibt gleich (drei Einheiten gerade); Start/Ziel rueckt eine Gerade weiter, die
  // Zeiten darauf gehen also an den Schluessel dieser Strecke (nicht der Originalstrecke, siehe skSchluessel). Ohne
  // Gerade auf beiden Seiten: zwei Geraden vor Start/Ziel (B S, Start/Ziel bleibt), sonst zwei danach; sonst unveraendert.
  // Eine Strecke, die nicht schliesst (trackSchluss), wird uebersprungen.
  // Fest fuer die Sitzung (skErsatz); neu gewaehlt nur, wenn die echte Online-Liste neu geladen wurde und gerade keine
  // virtuelle Fahrt laeuft (skErsatzNeu).
  // var statt let: die FAHREN-Kachel (51-konsole.js) kann schon fragen, bevor diese Datei gelaufen ist.
  var skErsatz = null;
  function skMitBoxengasse(tiles) {
    const T = tiles || [], n = T.length;
    if (n < 4 || !T[0] || T[0].type !== TILE_TYPE.START || T.some((x) => x && x.type === TILE_TYPE.PIT)) return null;
    const G = (i) => !!(T[i] && T[i].type === TILE_TYPE.STRAIGHT);
    const S = { type: TILE_TYPE.START }, B = { type: TILE_TYPE.PIT };
    if (G(n - 1) && G(1) && n >= 4) return [S].concat(T.slice(2, n - 1), [B]);          // G S G -> B S
    if (G(n - 1) && G(n - 2)) return [S].concat(T.slice(1, n - 2), [B]);                 // G G S -> B S
    if (G(1) && G(2)) return [S].concat(T.slice(3), [B]);                                // S G G -> B S
    return null;
  }
  function skErsatzSchliesst(tiles) {
    try { return typeof trackSchluss !== 'function' || !!trackSchluss(trackCenterline(tiles)).closed; } catch (e) { return false; }
  }
  // Kandidaten, juengste zuerst: erst online, dann lokal.
  function skErsatzKandidaten() {
    skCacheLaden();
    const on = {}, lok = {};
    const merk = (m, k, at, name) => {
      if (!k || skIstV(k) || k.indexOf('frei:') === 0 || !(at > 0) || !codeToTrack(k)) return;
      if (!m[k] || at > m[k].at) m[k] = { key: k, at, name: name || (m[k] && m[k].name) || '' };
    };
    skListeVereinen(skOnline.liste).forEach((s) => merk(on, s.strecke, +s.zuletzt || Date.parse(s.zuletzt) || 0, s.name));
    Object.keys(skOnline.zeiten || {}).forEach((k) => {
      const z = skOnline.zeiten[k];
      if (!z || !Array.isArray(z.zeiten)) return;
      const at = Math.max(0, ...z.zeiten.map((x) => Date.parse(x.zeitpunkt) || 0));
      merk(on, skSchluesselNorm(k) || k, at, '');
    });
    const lokal = skLokalAlle();
    Object.keys(lokal).forEach((k) => merk(lok, k, Math.max(0, ...(lokal[k] || []).map((e) => +e.datum || 0)), ''));
    try {
      const bz = typeof bestzeitLesen === 'function' ? bestzeitLesen() : {};
      Object.keys(bz).forEach((k0) => {
        const e0 = bz[k0];
        if (!e0 || !e0.fahrer) return;
        merk(lok, skSchluesselAusCode(e0.code || k0), Math.max(0, ...Object.values(e0.fahrer).map((f) => (f && f.beste > 0 ? +f.datum || 0 : 0))), '');
      });
    } catch (e) { /* ohne */ }
    const sortiert = (m, quelle) => Object.values(m).sort((a, b) => b.at - a.at).map((c) => Object.assign(c, { quelle }));
    return sortiert(on, 'online').concat(sortiert(lok, 'lokal'));
  }
  function skErsatzWaehlen() {
    const k = skErsatzKandidaten();
    for (let i = 0; i < k.length && i < 12; i++) {
      const p = codeToTrack(k[i].key);
      if (!p || p.tiles.length < 3) continue;
      const tl = skMitBoxengasse(p.tiles) || p.tiles;
      if (!skErsatzSchliesst(tl)) continue;
      return { code: trackToCode(tl, 0), quelle: k[i].quelle, key: k[i].key, at: k[i].at,
               name: k[i].name || skStreckenName(k[i].key) || '' };
    }
    return { code: VF_ERSATZ_CODE, quelle: 'fest', key: '', at: 0, name: '' };
  }
  function vfErsatzInfo() {
    if (skErsatz) return skErsatz;
    // Ein Fehler (z. B. noch nicht geladen) wird nicht gemerkt: beim naechsten Mal wird neu gewaehlt.
    try { skErsatz = skErsatzWaehlen(); return skErsatz; } catch (e) { return { code: VF_ERSATZ_CODE, quelle: 'fest', key: '', at: 0, name: '' }; }
  }
  function vfErsatzCode() { return vfErsatzInfo().code; }
  // Anzeige-Name der Ersatzstrecke (FAHREN-Kachel, Streckenwahl).
  function vfErsatzName() {
    const e = vfErsatzInfo();
    return e.quelle === 'fest' ? t('Ersatzstrecke Balkonia') : t('Ersatzstrecke (neueste Zeiten)') + (e.name ? ': ' + e.name : '');
  }
  function skErsatzNeu() {
    if (typeof vfAktiv === 'function' && vfAktiv()) return false;
    skErsatz = null;
    return true;
  }

  // Eine Strecke aus der Liste: Karte, Zeiten, In den Editor laden.
  let skDetail = null;
  function skDetailOeffnen(s) {
    skDetail = s;
    skFgWahl = null;
    showSubpage('ch-sk');
  }
  function skDetailZeichnen() {
    if (!skDetail) { showSubpage('ch-community'); return; }
    const key = skDetail.strecke;
    const codeTeil = skCodeTeil(key);
    const p = codeToTrack(codeTeil);   // v1.6.60: virtuell '|v', freie Strecken ohne Code (frei:...)
    if ($('sk-titel')) $('sk-titel').textContent = skDetail.name || key;
    const karte = $('sk-karte');
    if (karte) {
      delete karte.dataset.freiVorschau;
      karte.innerHTML = '';
      try {
        if (p) { const merk = trackRotationDeg; trackRotationDeg = 0; try { karte.innerHTML = renderTrackPreview(p.tiles, null, { detailed: true, cars: [] }).html; } finally { trackRotationDeg = merk; } }
        else if (typeof chFreiVorschauFuellen === 'function') chFreiVorschauFuellen(karte, codeTeil);
      } catch (e) { /* ohne Bild */ }
    }
    if ($('sk-fakten')) {
      const teile = [];
      if (skDetail.name) teile.push(skDetail.name);
      if (p) {
        teile.push(t('Code') + ' ' + codeTeil);
        teile.push(t('Länge') + ' ' + chZahl(trackLaengeM(p.tiles), 2) + ' m');
        teile.push(p.tiles.length + ' ' + t('Teile'));
      } else if (typeof chFreiIdAusCode === 'function' && chFreiIdAusCode(codeTeil)) {
        teile.push(t('Virtuelle Strecke'));
      }
      teile.push(t('{n} Fahrer').replace('{n}', +skDetail.fahrer || 0));
      $('sk-fakten').textContent = teile.join(' · ');
    }
    skZeichnen($('sk-detail-inhalt'), key);
    const z = skOnline.zeiten[key];
    if (skUrl() && !(z && z.laedt) && !(z && z.zeiten && Date.now() - z.at < SK_ZEITEN_MS)) {
      skZeitenHolen(key, false).then(() => { if (skSeiteOffen('ch-sk') && skDetail && skDetail.strecke === key) skZeichnen($('sk-detail-inhalt'), key); });
    }
  }
  function skInEditorLaden() {
    if (!skDetail) return false;
    if (kRennenLaeuft()) { showHudToast(t('Erst das laufende Rennen beenden')); return false; }
    const p = codeToTrack(skCodeTeil(skDetail.strecke));
    if (!p) return false;
    currentTrackTiles = p.tiles;
    trackRotationDeg = 0;
    const rv = $('track-rotation-val');
    if (rv) rv.textContent = '0°';
    if ($('track-name')) $('track-name').value = skDetail.name || '';
    refreshTrackPreview();
    showHudToast(t('Strecke in den Editor geladen'));
    showTab('track');
    showSubpage('edit');
    return true;
  }

  // ---- Verdrahtung ----
  if ($('on-fahrer')) $('on-fahrer').addEventListener('change', () => skNameSetzen($('on-fahrer').value));
  if ($('on-sync')) $('on-sync').addEventListener('change', () => skOnlineSetzen(!!$('on-sync').checked));
  if ($('home-online')) $('home-online').addEventListener('click', () => {
    if (typeof konsoleZeige === 'function') konsoleZeige('options', 'opt-online'); else if (typeof showTab === 'function') { showTab('options'); showSubpage('opt-online'); }
  });
  if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { try { skHomeZeichnen(); } catch (e) { /* egal */ } });
  if (window.OMEGA_EDITION !== 'manylaps') setTimeout(skErsteStartFrage, 4000);   // v1.8.188
  window.addEventListener('pagehide', skAllesFlushJetzt);
  if ($('sk-zurueck')) $('sk-zurueck').addEventListener('click', () => showSubpage('ch-community'));
  if ($('sk-laden')) $('sk-laden').addEventListener('click', skInEditorLaden);
  if ($('sk-zeitfahren')) $('sk-zeitfahren').addEventListener('click', () => skZeitFahren(skDetail));   // v1.7.76
  if ($('sk-editor-auffrischen')) {
    $('sk-editor-auffrischen').addEventListener('click', () => {
      const tiles = currentTrackTiles || [];
      if (tiles.length < 3) { skEditorZeichnen(); return; }
      const { key, effKey } = skEditorEffKey(tiles);
      skVariantenMerken(key, tiles);
      skZeitenHolen(effKey, true).then(() => skEditorZeichnen());
      skEditorZeichnen();
    });
  }
  skOptZeichnen();
