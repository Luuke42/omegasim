  // =========================================================================
  // Die Strecke: Modell, Geometrie, Editor, Scan
  // =========================================================================
  // Kachelfolge, Mittellinie, Ideallinie (Minimalkruemmung), Bremsprofil, Zeichnung,
  // Streckencode, Teileleiste, Live-Scan und der Rohcode-Monitor.
  //
  // Die Geometrie ist gemessen und nicht gewaehlt: Kachel 43 cm, Bahnbreite 25 cm,
  // Kurvenradius 37 cm, Haarnadel 18,5 cm mit 28 cm gerader Sektion - letzteres aus
  // dem Grundriss der Original-App zurueckgerechnet (0,62 m x 1,02 m).
  //
  // Hier gab es einmal ZWEI Geometriepfade, und der wirksame war der aermere. Wenn
  // hier etwas hinzukommt, gehoert es in trackCenterline() und nirgendwo sonst.

  // ---- Track data model + shared minimap/track-preview renderer ----
  // Tile type byte matches notify-packet byte 12 exactly, so a scanned track's values
  // can be stored verbatim. CURVE_LEFT used to be a guessed 0x08 (the next power of two)
  // "flagged wherever it's shown in the UI" because it had never been observed. It has
  // been observed since: the 21.08 race capture confirms the real wire code is 0x03
  // (see the note by TILE_OFFTRACK below), so CURVE_LEFT is 0x03 here too — restoring the
  // "verbatim" invariant this comment promises. Before this fix, trackScanNotifyHandler's
  // `Object.values(TILE_TYPE).includes(bestType)` guard silently DROPPED every left-curve
  // tile scanned from a real track, because 0x03 was not a member of TILE_TYPE's values —
  // only the ghost's own outgoing lookahead byte used the correct 0x03, via a second,
  // separate constant. One value now, not two.
  const TRACK_STORE_KEY = 'carrera-hybrid-tracks';
  // The first four values double as PROTOCOL codes (byte 12 of the notify packet). PIT is
  // different: it is a layout element only, and no printed pattern is known to report it.
  // It therefore gets a value OUTSIDE the byte range, so it can never be mistaken for
  // something the car actually sent — bytes[12] is 0..255 and can never equal 0x100.
  // PIT sitzt OUTSIDE the byte range on purpose: bytes[12] is 0..255, so it can never be
  // mistaken for something the car actually reported.
  //
  // Die Haarnadel dagegen HAT eigene Codes, und sie sind gemessen (24.08.2026, mit dem
  // Rohcode-Monitor auf der Original-Bahn ueberfahren): 0x05 links, 0x06 rechts. Hier stand
  // vorher, sie trage denselben Barcode wie eine normale Kurve und die Unterscheidung
  // existiere nur in unserer Karte - das war eine Annahme, und sie war falsch. Sie konnte
  // auch nie geprueft werden, solange Byte 14 Bit 7 den Sensor abschaltete.
  //
  // Die Werte fuegen sich in das Muster der anderen: 0x03/0x04 links/rechts fuer die
  // 60-Grad-Kurve, 0x05/0x06 links/rechts fuer die Haarnadel.
  // START ist 0x0a, gemessen am 25.08. mit dem Original-Startziel-Blatt - und zwar am
  // GEDRUCKTEN BLATT im Ausdruck-Modus (Byte 14 Bit 7). Das ist eine Einschraenkung, die
  // dazugehoert: am 26.08. wurde mit der Original-App gemessen, dass ein Ausdruck nur in
  // dieser Leseart erkannt wird. Was die Kunststoffschiene im Bahn-Modus sendet, ist damit
  // NICHT gemessen, und es koennen zwei Codesaetze sein - einer je Untergrund.
  //
  // Genau deshalb blieb 0x01 lange in START_CODES: es war die alte Annahme, und seit dem
  // 26.08. hat es eine plausible Rolle als Code der Schiene.
  //
  // ---- UND SEIT v0.6.14 IST DAS BESTAETIGT, von aussen -------------------------------
  //
  // seVen hat eine byteweise Protokollbeschreibung geteilt, und auf Rueckfrage bestaetigt,
  // dass seine Codetabelle fuer den BAHN-MODUS gilt. Dort steht:
  //
  //     0x01  Start/Ziel        0x0A  Engstelle (NarrowSection)
  //
  // Das passt genau zu dem, was hier gemessen wurde - sobald man die Spalten richtig
  // zuordnet: 0x0a ist am GEDRUCKTEN Blatt im Ausdruck-Modus gemessen, ueber die
  // Kunststoffschiene war nie eine Messung da. (Die Tabelle in CARRERA_HYBRID.md hatte die
  // beiden Spalten vertauscht; sie ist mit dieser Fassung berichtigt.)
  //
  // FOLGE, und sie ist der Grund fuer die Aenderung: eine Liste aus BEIDEN Codes ist
  // modus-blind. Auf der Schiene wuerde damit jede ueberfahrene ENGSTELLE als Ziellinie
  // gelten - eine Phantomrunde je Ueberfahrt, und das Streckenlernen faengt dort neu an.
  //
  // Vorher stand hier 0x01, und das war eine Annahme aus einem Foto - die Doku hat sie auch
  // als solche gekennzeichnet. Die Folgen der falschen Zahl waren erheblich und beide unsichtbar: die
  // Rundenzaehlung prueft auf diesen Wert und hat auf dem Originalblatt nie ausgeloest, und
  // das Streckenlernen faengt erst ab Start/Ziel an mitzuschreiben, also nie.
  //
  // 0x01 bleibt in START_CODES gueltig. Nicht aus Bequemlichkeit: es ist nicht
  // ausgeschlossen, dass eine Kunststoffschiene etwas anderes meldet als das gedruckte
  // Blatt, und einen Wert wegzunehmen, von dem wir nicht wissen ob er vorkommt, waere ein
  // Risiko ohne Gegenwert. Sobald eine Messung ihn ausschliesst, kann er weg.
  // ---- DIE SECHS TEILE AUS seVens BAHN-TABELLE, seit v0.6.19 ----------------------
  //
  // Er hat auf Rueckfrage bestaetigt, dass seine Codetabelle fuer den BAHN-Modus gilt.
  // Damit sind sechs Codes benannt, die hier bisher fehlten:
  //
  //     0x07  Boxengasse / lange Gerade      0x0B / 0x0C  kleine 30-Grad-Kurve L / R
  //     0x08 / 0x09  grosse 30-Grad-Kurve L / R    0x0A  Engstelle
  //
  // ZWEI DAVON BEKOMMEN EINEN KUENSTLICHEN TYP, und zwar aus einem Grund, der sich nicht
  // umgehen laesst: die KARTE fuehrt Start/Ziel seit jeher als 0x0a, und auf der Schiene
  // ist 0x0a die Engstelle. Dieselbe Zahl, zwei Bedeutungen. Den Kartentyp zu aendern
  // hiesse, jede gespeicherte Strecke zu wandern; also bekommt die Engstelle einen Wert
  // ausserhalb des Bytebereichs - genau wie die Boxengasse ihn seit jeher hat.
  //
  // Die Uebersetzung zwischen GEMELDETEM CODE und KARTENTYP macht codeZuTyp() weiter unten,
  // an einer Stelle.
  const TILE_TYPE = { START: 0x0a, STRAIGHT: 0x02, CURVE_RIGHT: 0x04, CURVE_LEFT: 0x03,
                      HAIRPIN_LEFT: 0x05, HAIRPIN: 0x06,
                      // Grosse 30-Grad-Kurve ("Radius 2"): gemeldet als 0x08 / 0x09.
                      WEIT_LEFT: 0x08, WEIT_RIGHT: 0x09,
                      // Kleine 30-Grad-Kurve: gemeldet als 0x0B / 0x0C. Zwei davon ergeben
                      // eine 60-Grad-Kurve - vom Nutzer so angegeben und hier nachgerechnet.
                      KLEIN_LEFT: 0x0b, KLEIN_RIGHT: 0x0c,
                      // Kuenstlich, siehe oben. PIT wird als 0x07 gemeldet, ENGE als 0x0a.
                      PIT: 0x100, ENGE: 0x101 };

  // Was das Auto meldet, ist nicht immer, was die Karte fuehrt. EINE Stelle dafuer.
  // v2.0.43: Carrera Hybrid Boxengasse per Code-Sonde gemessen: 0x0e (Einfahrt / Spur) und 0x0f (Haltebereich / Bucht),
  // gefolgt von 0x02 (Gerade) bei der Ausfahrt. CODE_PIT (0x07) bleibt fuer Altbestand gueltig.
  const CODE_PIT = 0x07;
  const CODE_BOX_EIN = 0x0e;
  const CODE_BOX_BUCHT = 0x0f;
  const CODE_ENGE = 0x0a;

  function isCarreraBoxCode(c) { return c === CODE_BOX_EIN || c === CODE_BOX_BUCHT; }
  function isBoxCode(c) { return c === CODE_PIT || isCarreraBoxCode(c); }
  // v2.0.55: Live-Erkennung einer physischen Carrera Hybrid Boxengasse (0x0E/0x0F), auch wenn das geladene Layout
  // statt B noch zwei Geraden (G2) enthaelt oder Werkseinstellungen aktiv sind.
  let trackBoxLive = { tiles: null, idx: -1 };
  function trackBoxLiveMelden(idx, tiles) {
    const t = tiles || (typeof currentTrackTiles !== 'undefined' ? currentTrackTiles : null);
    if (!Array.isArray(t) || t.length < 3) return;
    const okIdx = (typeof idx === 'number' && idx >= 0 && idx < t.length) ? idx : -1;
    if (trackBoxLive.tiles !== t) {
      trackBoxLive = { tiles: t, idx: okIdx };
    } else if (okIdx >= 0 && trackBoxLive.idx < 0) {
      trackBoxLive.idx = okIdx;
    }
  }
  function trackBoxLiveIndex(tiles) {
    const t = tiles || (typeof currentTrackTiles !== 'undefined' ? currentTrackTiles : null);
    if (!Array.isArray(t) || trackBoxLive.tiles !== t) return -1;
    return (trackBoxLive.idx >= 0 && trackBoxLive.idx < t.length) ? trackBoxLive.idx : -1;
  }
  function trackBoxLiveZuruecksetzen() { trackBoxLive = { tiles: null, idx: -1 }; }
  function trackHatBoxengasse(tiles) {
    const t = tiles || (typeof currentTrackTiles !== 'undefined' ? currentTrackTiles : null);
    if (!Array.isArray(t)) return false;
    if (t.some((x) => x && x.type === TILE_TYPE.PIT)) return true;
    return trackBoxLive.tiles === t;
  }

  function codeZuTyp(code) {
    if (code === undefined || code === null) return code;
    // Start/Ziel haengt an der Leseart - siehe isStartCode().
    if (isStartCode(code)) return TILE_TYPE.START;
    if (isBoxCode(code)) return TILE_TYPE.PIT;
    // NUR AUF DER SCHIENE. Im Ausdruck-Modus IST 0x0a der Startcode, und der ist schon
    // oben abgefangen - diese Zeile kann dort also gar nicht greifen. Sie steht trotzdem
    // mit Bedingung da, weil eine Uebersetzung, die den Modus nicht nennt, die naechste
    // Stelle ist, an der jemand die beiden verwechselt.
    if (typeof trackMode === 'string' && trackMode === 'on' && code === CODE_ENGE) {
      return TILE_TYPE.ENGE;
    }
    return code;
  }
  // Alles, was als Start/Ziel gilt, wenn das AUTO einen Code meldet. Fuer Kacheltypen im
  // Editor gilt weiter TILE_TYPE.START allein.
  const START_CODES = [0x0a, 0x01];
  const START_CODE_LEGACY = 0x01;
  // Je Leseart einer, benannt statt aufgezaehlt: wer das liest, sieht sofort, welcher wo
  // gilt. Die Liste darueber bleibt als Rueckfall und fuer isStartCode() ohne Leseart.
  const START_CODE_RAIL = 0x01;    // Kunststoffschiene, Bahn-Modus (seVen, bestaetigt)
  // Im Ausdruck-Modus melden je nach Vorlage BEIDE Werte das Start/Ziel-Blatt: das
  // Original meldet 0x0a (gemessen 25.08.), die App-Blaetter (startziel-a4.svg, muster-*,
  // spur-*) tragen das Wort, das 0x01 ergibt (siehe tools/make_track_sheets.py und
  // make_pattern_sheets.py). Deshalb zaehlt isStartCode() im Ausdruck-Modus beide.
  const START_CODE_PRINT = 0x0a;   // gedrucktes Blatt, Ausdruck-Modus (gemessen 25.08.)
  // AUS DER LISTE GELESEN und nicht daneben aufgezaehlt. Vorher stand hier
  // "c === 0x0a || c === START_CODE_LEGACY", und damit gab es die Tatsache "was gilt als
  // Start/Ziel" an ZWEI Orten - die Liste hatte keinen einzigen Leser und war die
  // aufgeschriebene Fassung ohne Wirkung. Die Durchsicht auf nicht verdrahtete Teile hat
  // sie als einzige Konstante ohne Leser gefunden.
  //
  // Wer einen dritten Code aufnimmt, aendert jetzt eine Stelle.
  // DIE LESEART ENTSCHEIDET. trackMode steht in 20-protocol.js ('on' = Bahn, 'off' =
  // Ausdruck) und ist zur Laufzeit da; diese Funktion laeuft nie zur Aufbauzeit.
  //
  // Der Rueckfall auf die Liste bleibt fuer den Fall, dass trackMode (noch) nicht gesetzt
  // ist - lieber ein Code zu viel akzeptiert als die Rundenzaehlung verloren, und genau so
  // stand es hier vorher schon.
  function isStartCode(c) {
    if (typeof trackMode === 'string') {
      if (trackMode === 'on') return c === START_CODE_RAIL;
      // Ausdruck: beide Werte. Auf der Schiene bleibt es strikt 0x01, damit die Engstelle
      // (0x0a) keine Phantomrunde zaehlt - der Grund, aus dem v0.6.14 die Leseart einzog.
      return c === START_CODE_PRINT || c === START_CODE_RAIL;
    }
    return START_CODES.indexOf(c) >= 0;
  }
  // Code 0x00 means the sensor is reading NOTHING VALID, i.e. the car has left the track.
  // From the guard-rail capture of 20.08: every departure showed up as 0x00 together with the
  // tile counter racing (6 -> 8 -> 9 -> 15 -> 18 within three seconds), and 16 of 38
  // transitions in that session were of this kind. It is an immediate signal, which makes the
  // old 1.5 s timeout on 0xff unnecessary as the primary detector.
  const TILE_OFFTRACK = 0x00;
  // ---- SEKTOREN DER STRECKE (v1.3.81, WIP): manuelle Wahl im Editor -----------------
  // var und so weit oben: refreshTrackPreview() laeuft schon beim Laden (siehe
  // EDITOR_STRECKE_STORE). null = keine Wahl offen, sonst { sel, vorher } (sekWahlStart).
  var sekWahl = null;
  // The LEFT curve is TILE_TYPE.CURVE_LEFT = 0x03. Established from the race capture of
  // 21.08 on track "az2108": the reported code sequence per lap is S R G R ? R, identical
  // across all 16 laps, and by tile counter the lap is 11 tiles long as S R2 G2 R3 L R2 -
  // exactly the 11 modules the app itself lists for that track. The single 0x03 per lap
  // sits precisely where the single left curve is. (The layout was given as SR2G2R2LR2;
  // the data shows three right curves in that run of the track, not two.)
  // Notify byte 15, bit 3 is the START/FINISH latch, NOT a lateral signal. Read carefully,
  // because an earlier pass here got this wrong: the block length is nearly constant
  // (median 0.91 and 0.94 s, 10th-90th percentile 0.84-1.01 s), there are 17 blocks against
  // 16 laps, and EVERY block begins on lap tile index 0 with code 0x01 - 16 of 17 and 17 of
  // 17 for the two ghosts. It is a fixed timer after reading the start pattern, exactly as
  // the protocol table in the documentation already said.
  // The correlation with the app's next steering command (r = -0.40) that briefly looked
  // like edge feedback was an ARTEFACT OF PLACE: the latch always marks the same point on
  // the track, and the app steers consistently at that point. There is still no lateral
  // report anywhere in the protocol.
  // What the app writes to a car it drives itself. Measured on both ghosts in that race,
  // constant over 2496 and 2457 packets: byte 10 = 0x20 (the human-driven car got 0x60), and
  // byte 15 with bit 3 set (0x0c/0x0e; the human-driven car got 0x04). Bit 1 of byte 15
  // tracks being under power rather than a mode (throttle in 100 % of packets with it set
  // against 69.8 % without), so it is not reproduced here.
  const AUTO_MODE = { b10: 0x20, b15: 0x0c };
  // What the original app sent in guard-rail mode, and ONLY there. From the capture of
  // 20.08, which holds 67 s of traffic to the car: at 37.8 s byte 14 went 0x02 -> 0x22 and
  // stayed that way, and in the SAME packet bytes 16-18 became non-zero for the first time.
  // 552 packets, the two features coincident to the millisecond, and both absent from every
  // other capture. So they are one feature:
  //   bit 5 of byte 14 = guard-rail mode on
  //   bytes 16-18      = the next three tile types, a sliding window over the scanned layout
  // The nine distinct windows observed are all consecutive triples of a single ring,
  // Start-Kurve-Kurve-Gerade-Gerade-Kurve; by chance that would be 1.3e-6. The window steps
  // on at each tile boundary (38.6 s, 45.0 s, 47.7 s - exactly the reported code changes).
  //
  // That is the whole answer to "how does it steer with no lateral report": the lateral
  // reading never leaves the car. It reads the wedge under its own sensor, the app tells it
  // which way the track bends next, and it corrects on board - necessarily, since the report
  // rate is only 14.6 Hz (69 ms median) and our own send loop is 45 ms.
  //
  // Byte 10 is 0x30 here and 0x60 everywhere else, but it is NOT what gates code reporting:
  // in the capture of 19:21 the original app sent 0x60 and byte 14 with bit 7 set - our
  // packet, field for field in all fourteen fixed bytes - and received 463 codes. It is sent
  // as 0x30 only to reproduce this mode exactly, not because it is known to matter.
  const RAIL_MODE = { b10: 0x30, b14bit: 0x20 };
  const TILE_LABEL = {
    [TILE_TYPE.START]: 'Start/Ziel',
    [TILE_TYPE.STRAIGHT]: 'Gerade',
    [TILE_TYPE.CURVE_RIGHT]: 'Rechtskurve',
    [TILE_TYPE.CURVE_LEFT]: 'Linkskurve',
    [TILE_TYPE.PIT]: 'Boxengasse',
    [CODE_PIT]: 'Boxengasse',
    [CODE_BOX_EIN]: 'Boxengasse (Einfahrt)',
    [CODE_BOX_BUCHT]: 'Boxengasse',
    [TILE_TYPE.HAIRPIN]: 'Haarnadel rechts',
    [TILE_TYPE.HAIRPIN_LEFT]: 'Haarnadel links',
    [TILE_TYPE.WEIT_LEFT]: 'Weite Kurve links',
    [TILE_TYPE.WEIT_RIGHT]: 'Weite Kurve rechts',
    [TILE_TYPE.KLEIN_LEFT]: 'Kleine Kurve links',
    [TILE_TYPE.KLEIN_RIGHT]: 'Kleine Kurve rechts',
    [TILE_TYPE.ENGE]: 'Engstelle',
    [TILE_OFFTRACK]: 'abseits der Bahn',
  };

  function loadTrackStore() {
    try { return JSON.parse(localStorage.getItem(TRACK_STORE_KEY) || '{}'); }
    catch { return {}; }
  }
  function saveTrackStore(store) { localStorage.setItem(TRACK_STORE_KEY, JSON.stringify(store)); }

  // Gespeicherte Strecken halten den Kacheltyp als ZAHL fest. Mit START von 0x01 auf 0x0a
  // waere die erste Kachel einer alten Strecke plötzlich kein Start/Ziel mehr, und die
  // Ankerlogik weiter unten haette ihr ein zweites davorgesetzt: eine Kachel mehr, still,
  // in jeder gespeicherten Strecke. Deshalb wird beim Laden gewandert.
  function migrateTiles(tiles) {
    if (!Array.isArray(tiles)) return tiles;
    let n = 0;
    for (const t of tiles) {
      if (t && t.type === START_CODE_LEGACY) { t.type = TILE_TYPE.START; n++; }
    }
    if (n) log('Gespeicherte Strecke gewandert: ' + n + ' mal Start/Ziel von 0x01 auf 0x0a.',
               'info');
    return tiles;
  }

  // A track always begins with the Start/Finish tile — lap timing keys off it, and a
  // track without one can never register a lap.
  function freshTrackTiles() { return [{ type: TILE_TYPE.START }]; }
  let currentTrackTiles = freshTrackTiles(); // [{type}]
  let trackRotationDeg = 0; // whole-track orientation, rotatable in 45° steps (v0.8.28)
  // Zuletzt gebaute Zufallsstrecken (Codes). Nicht nur die letzte: wer mehr merkt, bekommt
  // mehr Abwechslung. Das Fenster ist begrenzt, damit der Schutz die Erzeugung nicht blockiert
  // (s. trackZufall: faellt auf "nur nicht dieselbe wie zuletzt" zurueck).
  let trackZufallCodes = [];
  const TRACK_ZUFALL_CODE_MAX = 12;
  function trackZufallCodeKennt(code) { return trackZufallCodes.indexOf(code) >= 0; }
  function trackZufallCodeMerken(code) {
    // MRU: schon bekannt -> ans Ende, sonst anfuegen. So bleiben die gemerkten Codes ohne
    // Duplikate, und das Fenster zeigt die zuletzt gebauten Strecken.
    const i = trackZufallCodes.indexOf(code);
    if (i >= 0) trackZufallCodes.splice(i, 1);
    trackZufallCodes.push(code);
    if (trackZufallCodes.length > TRACK_ZUFALL_CODE_MAX) trackZufallCodes.shift();
  }

  // Turtle-graphics walk: each tile is a fixed-length/fixed-turn step, always
  // continuing from the previous tile's exact end position and heading — so tiles
  // always connect. Curve turn angle is a fixed, confirmed 60° (matches how the real
  // curve pieces are built); radius is a schematic estimate (not measured from a real
  // track), so overall scale is illustrative rather than geometrically exact.
  // ---- Real track dimensions, measured by the user ----
  // A piece is 25 cm wide and 43 cm long, and one straight plus one 60-degree right curve
  // together occupy 37 x 86 cm. Solving the footprint for the curve radius gives 37 cm,
  // which reproduces 37.2 x 85.9 cm - so the drawing constants below are derived from real
  // measurements rather than chosen to look right. The previously hand-picked radius of 34
  // units turns out to be 36.5 cm and yields 37.0 x 85.5 cm, i.e. it was already correct;
  // it is now expressed in centimetres so it stays checkable.
  const TRACK_TILE_CM = 43, TRACK_WIDTH_CM = 25, TRACK_RADIUS_CM = 37;
  const TRACK_STEP = 40;                                   // drawing units per tile length
  // Das Bauteil hat vor dem Bogen noch ein Geradenstueck - auf dem Foto deutlich zu sehen.
  // Ohne das setzt der Bogen unmittelbar am vorigen Teil an, und die Karte zeigt eine
  // engere Kehre als tatsaechlich liegt. Ein Drittel einer Kachellaenge ist eine ANNAHME,
  // gemessen ist sie nicht; sobald der Grundriss eines Haarnadelteils vorliegt, gehoert hier
  // die echte Zahl hin.
  // Gerade Sektion am Anfang der Haarnadel. EXAKT geloest, nicht abgeschaetzt.
  //
  // Die Strecke SHG4R4LG dreht 180 + 4*60 - 60 = 360 Grad und muss sich deshalb schliessen.
  // Das sind zwei Gleichungen, x und y, mit zwei Unbekannten: Radius und gerade Sektion. Und
  // sie sind entkoppelt - der Radius wirkt in dieser Strecke nur waagerecht, die gerade
  // Sektion nur senkrecht:
  //
  //     je cm Radius            dx = +2.0000   dy =  0.0000
  //     je cm gerader Sektion    dx =  0.0000   dy = -1.0000
  //
  // Geloest: Radius 18,5000 cm und gerade Sektion 21,9141 cm, Restfehler 0,000000 cm. Die
  // geschlossene Form ist 2 * (Kachel - Radius * cos 30 Grad) = 2 * (43 - 32,043).
  //
  // Vorher stand hier 28 cm, aus dem Grundriss 0,62 m x 1,02 m eines Bildschirmfotos
  // zurueckgerechnet. Der Radius war daraus richtig, die gerade Sektion um 6,09 cm zu
  // gross - und das ist genau der Betrag, um den SHG4R4LG nicht zusammenfand. Eine
  // Schliessbedingung ist eine exakte Identitaet, ein abgelesener Grundriss haengt daran,
  // welche Teile man auf dem Bild vermutet und was der Kasten ueberhaupt misst. Bei einem
  // Widerspruch gewinnt die Identitaet.
  const TRACK_HAIRPIN_LEAD_CM = 2 * (TRACK_TILE_CM - TRACK_RADIUS_CM * Math.cos(Math.PI / 6));
  const TRACK_UNITS_PER_CM = TRACK_STEP / TRACK_TILE_CM;   // 0.930
  const TRACK_HAIRPIN_LEAD = TRACK_HAIRPIN_LEAD_CM * TRACK_UNITS_PER_CM;
  const TRACK_RADIUS = TRACK_RADIUS_CM * TRACK_UNITS_PER_CM;
  // "Radius 2": die weite 30-Grad-Kurve. Herleitung bei tileRadius().
  // v1.3.15: DIE ENGSTELLE UND DIE STARTGERADE WIE DIE ORIGINALTEILE. BESTELLT: "Engstelle
  // Bahnteil und Startgerade mit den Bildern aus dem Ordner abgleichen." Vermessen an
  // photos/engstelle.jpg (900x1500, Fahrbahn 721 px) und photos/startgerade.jpg (800x800,
  // Fahrbahn 384 px). Laengs: Anteil der Kachel, 0 Anfang, 1 Ende (die Pfeile zeigen auf
  // den Bildern nach oben, also ist unten der Anfang). Quer: Anteil der halben schwarzen
  // Fahrbahn, +1 linker (blauer) Rand, -1 rechter (roter) Rand.
  //
  // Die Engstelle ist auf dem Original KEINE schmalere Fahrbahn, sondern eine Folge
  // weisser Querbalken: zuerst einer von links bis zur Mitte, dann zehn von rechts, die
  // zur Mitte hin laenger werden. Sie sagen, wo man faehrt: erst rechts, dann links -
  // genau die Linie, die die Engstelle den NPCs schreibt (siehe buildLine).
  // Je Balken: [laengs, quer von, quer bis]. Dicke 22 von 1500 px.
  const ENGE_BALKEN = [
    [0.178, 1, 0],
    [0.456, -1, -0.858], [0.503, -1, -0.761], [0.549, -1, -0.669], [0.596, -1, -0.575],
    [0.642, -1, -0.478], [0.688, -1, -0.381], [0.734, -1, -0.287], [0.781, -1, -0.193],
    [0.827, -1, -0.098], [0.874, -1, 0],
  ];
  const ENGE_BALKEN_DICKE = 0.0147;
  // Die Ziellinie: zwei duenne Linien quer, ueber der oberen eine Reihe weisser Quadrate,
  // unter der unteren eine zweite, um eine halbe Teilung versetzt - zusammen ein Karoband
  // bei 80 % der Kachel. Quadrat 15 x 7 px, Teilung 30 px, Linien 2 px.
  const ZIEL_LAENGS = { reiheOben: 0.8138, linieOben: 0.8081, linieUnten: 0.7956, reiheUnten: 0.79 };
  const ZIEL_QUADRAT_H = 0.00875, ZIEL_LINIE_D = 0.0025;
  const ZIEL_QUADRAT_B = 0.078, ZIEL_TEILUNG = 0.156;
  const ZIEL_ERSTES = { oben: 0.958, unten: 0.875 };
  const TRACK_R2_CM = 112;
  const TRACK_R2 = TRACK_R2_CM * TRACK_UNITS_PER_CM;
  const TRACK_TURN_DEG = 60;
  // Die halbe Kurve. Zwei davon ergeben eine 60-Grad-Kurve, zwoelf einen Kreis.
  const TRACK_30_DEG = 30;

  // One place decides how far a curved piece turns and how tight it is, so
  // trackCenterline() can never disagree about the geometry — they used to hardcode the same
  // two numbers separately.
  function tileTurnDeg(type) {
    if (type === TILE_TYPE.CURVE_RIGHT) return TRACK_TURN_DEG;
    if (type === TILE_TYPE.CURVE_LEFT) return -TRACK_TURN_DEG;
    if (type === TILE_TYPE.HAIRPIN) return TRACK_HAIRPIN_DEG;
    if (type === TILE_TYPE.HAIRPIN_LEFT) return -TRACK_HAIRPIN_DEG;
    // Beide 30-Grad-Teile drehen gleich WEIT; sie unterscheiden sich im RADIUS.
    if (type === TILE_TYPE.WEIT_RIGHT || type === TILE_TYPE.KLEIN_RIGHT) return TRACK_30_DEG;
    if (type === TILE_TYPE.WEIT_LEFT || type === TILE_TYPE.KLEIN_LEFT) return -TRACK_30_DEG;
    return 0;
  }
  function tileRadius(type) {
    if (type === TILE_TYPE.HAIRPIN || type === TILE_TYPE.HAIRPIN_LEFT) {
      return TRACK_HAIRPIN_RADIUS;
    }
    // ---- DIE WEITE KURVE, AUSGEMESSEN ---------------------------------------------
    //
    // Aus einem Bild des Original-Editors: zwoelf dieser Teile plus zwei Geraden bilden ein
    // geschlossenes Oval von 2,49 m x 2,93 m. Die Differenz der beiden Masse ist 0,44 m -
    // also eine Kachellaenge, was TRACK_TILE_CM = 43 bestaetigt und zeigt, dass die Masse
    // Aussenkanten sind. Aus 2R + Bahnbreite = 2,49 folgt R = 1,12 m.
    //
    // GEGENGEPRUEFT an einem Einzelteil: Start-Kachel plus eine Kurve misst im Editor
    // 0,38 x 1,05 m. Gerechnet ergibt der Radius 40 cm Breite (gemessen 38), und die
    // Laengendifferenz zwischen weiter und kleiner Kurve 38 cm (gemessen 37). Die Breite
    // und die Differenz stimmen also; in der absoluten Laenge bleibt ein Versatz von rund
    // 12 cm, der darauf deutet, dass die Start-Kachel kuerzer ist als eine volle Gerade.
    // Das ist NICHT nachgemessen und gehoert auf den Teppich.
    if (type === TILE_TYPE.WEIT_LEFT || type === TILE_TYPE.WEIT_RIGHT) return TRACK_R2;
    // Die kleine 30-Grad-Kurve hat denselben Radius wie die 60-Grad-Kurve: zwei von ihnen
    // ergeben eine. Vom Nutzer so angegeben, und die Zahl faellt damit ohne Messung heraus.
    return TRACK_RADIUS;
  }
  function tileIsCurve(type) {
    return type === TILE_TYPE.CURVE_RIGHT || type === TILE_TYPE.CURVE_LEFT
        || type === TILE_TYPE.HAIRPIN || type === TILE_TYPE.HAIRPIN_LEFT
        || type === TILE_TYPE.WEIT_LEFT || type === TILE_TYPE.WEIT_RIGHT
        || type === TILE_TYPE.KLEIN_LEFT || type === TILE_TYPE.KLEIN_RIGHT;
  }

  // walkTrack() ist hier entfernt. Sie lief NIE - nichts rief sie auf - und sie war der
  // einzige Ort, der die gerade Sektion der Haarnadel kannte. Zwei Geometriepfade, von denen
  // der wirksame der aermere ist, sind schlechter als einer: die Sektion galt als
  // implementiert und war es nicht. Was sie konnte, kann jetzt trackCenterline().

  // ---- Sampled centreline ----
  // walkTrack() returns one point per tile BOUNDARY, which is enough to draw a thin line but
  // not enough for a roadway, kerbs or a racing line. This samples along each tile and is the
  // single source of geometry for all of them — the map and the driving line must not come
  // from two different calculations, or they will disagree.
  // Half the roadway width, derived from the measured 25 cm. Was 13 by guess, which drew
  // the track 12 % too wide.
  const TRACK_HALF_W = (TRACK_WIDTH_CM / 2) * TRACK_UNITS_PER_CM;
  // Kerb width as a FRACTION of the roadway width, measured off the app's own track maps
  // (three screenshots, 5488 kerb/road pairs sampled along rows and columns): median
  // 0.095, quartiles 0.081 to 0.112. Consistent across all three maps, so it is a design
  // ratio and not an artefact of one picture. We had been drawing 5 units on a 23.25-unit
  // roadway, i.e. 0.215 — more than twice too wide, which is what made the kerbs read as
  // part of the track rather than as its edge.
  const TRACK_KERB_RATIO = 0.095;
  const TRACK_KERB_W = TRACK_KERB_RATIO * TRACK_HALF_W * 2;   // ~2.21 units, ~2.4 cm

  // ---- Hairpin ----
  // Always 180 degrees. The RADIUS IS NOT MEASURED: a hairpin has to be tighter than a
  // standard 60-degree curve, or it would be geometrically identical to three of them and
  // pointless as a separate piece — but by how much is unknown. Half the standard radius is
  // an assumption, marked as one in the UI, and a single measured number replaces it (the
  // footprint of one hairpin piece, the way TRACK_RADIUS_CM came from "a straight plus a
  // 60-degree curve occupy 37 x 86 cm").
  // GEMESSEN, nicht mehr angenommen. Der Grundriss aus der Original-App gibt 62 cm
  // Gesamtbreite fuer eine Haarnadel, und 2 * 18,5 + 25 Bahnbreite = 62 trifft das exakt.
  // Die alte Herleitung "halber Kurvenradius" war eine Vermutung und stimmt.
  const TRACK_HAIRPIN_RADIUS_CM = TRACK_RADIUS_CM / 2;   // 18,5 cm, bestaetigt 24.08.
  const TRACK_HAIRPIN_RADIUS = TRACK_HAIRPIN_RADIUS_CM * TRACK_UNITS_PER_CM;
  const TRACK_HAIRPIN_DEG = 180;
  const TRACK_SAMPLES_PER_TILE = 14;

  // ---- Welche Abtastpunkte gehoeren zu welcher Kachel? -------------------------------
  //
  // AUS DEN PUNKTEN SELBST, und das ist die Behebung eines Fehlers, der drei Dinge auf
  // einmal kaputt gemacht hat.
  //
  // Es stand an mehreren Stellen `kachel * TRACK_SAMPLES_PER_TILE` - die Annahme, jede
  // Kachel liefere gleich viele Abtastpunkte. Sie tut es nicht: trackCenterline() vergibt
  // die Punkte nach DREHWINKEL, und gemessen auf SG2H2G2R2G2H2G2R2 sind das
  //
  //     Gerade      14 Punkte
  //     60-Grad     14 Punkte
  //     Haarnadel   49 Punkte
  //
  // 17 Kacheln ergaben so 379 Punkte, waehrend 17 x 14 = 238 gerechnet wurde. Folgen, alle
  // drei gemeldet:
  //
  //   Die weissen Stossfugen zwischen den Kacheln lagen falsch und HOERTEN nach 63 Prozent
  //   der Runde auf - dahinter klemmte Math.min sie alle auf den letzten Punkt.
  //   ("Da fehlen die Uebergaenge zwischen den Schienen")
  //
  //   Die Autopunkte lagen falsch und sprangen am Rundenende auf die Ziellinie, weil
  //   dieselbe Multiplikation ueber das Ende hinauslief.
  //   ("die Ghosts huepfen direkt von der ersten Rechtskurve unten zum Ziel")
  //
  // Die richtige Zuordnung war die ganze Zeit da: jeder Abtastpunkt traegt sein `tile`.
  // Der Pit-Zweig dieser Datei benutzt es schon (`q.p.tile === idx`) - nur die drei anderen
  // Stellen rechneten daran vorbei.
  function trackKachelTabelle(pts, anzahlKacheln) {
    const start = new Array(anzahlKacheln).fill(-1);
    const zahl = new Array(anzahlKacheln).fill(0);
    for (let i = 0; i < pts.length; i++) {
      const t = pts[i].tile;
      if (t === undefined || t === null || t < 0 || t >= anzahlKacheln) continue;
      if (start[t] < 0) start[t] = i;
      zahl[t]++;
    }
    // Kacheln ohne eigene Punkte gibt es nicht, aber ein Rueckfall kostet nichts und
    // verhindert, dass ein kuenftiger Kacheltyp ohne Abtastung hier NaN erzeugt.
    for (let t = 0; t < anzahlKacheln; t++) {
      if (start[t] < 0) {
        start[t] = t > 0 ? start[t - 1] + zahl[t - 1] : 0;
        zahl[t] = 1;
      }
    }
    return { start, zahl };
  }

  // Der Abtastpunkt fuer (Kachel, Phase). Die EINE Stelle, an der diese Rechnung steht.
  function trackPunktIndex(tab, pts, index, phase) {
    if (index === null || index === undefined || !tab) return 0;
    const n = tab.start.length;
    const k = ((Math.floor(index) % n) + n) % n;
    const ph = Math.max(0, Math.min(1, phase || 0));
    // zahl[k] UND NICHT zahl[k]-1, und das ist eine Berichtigung: mit -1 zeigte Phase 1 auf
    // den letzten Punkt DIESER Kachel, waehrend Phase 0 der naechsten auf deren ersten
    // zeigte - zwei benachbarte Abtastpunkte, gemessen 2,9 Einheiten auseinander. Die
    // Kachelgrenze war damit zwei Orte, und der Selbsttest "Autopunkte an der richtigen
    // Kachel" hat es sofort gemeldet: er verlangt, dass Kachel k bei Phase 1 dort liegt, wo
    // Kachel k+1 bei Phase 0 liegt. Zu Recht - ein Auto ueberquert eine Grenze und haelt
    // nicht davor.
    //
    // Mit zahl[k] landet Phase 1 auf start[k] + zahl[k], also genau auf dem ersten Punkt der
    // naechsten Kachel. Fuer jede Phase UNTER 1 bleibt der Punkt auf seiner eigenen Kachel.
    const roh = tab.start[k] + ph * tab.zahl[k];
    return Math.max(0, Math.min(Math.round(roh), pts.length - 1));
  }

  // ---- IST DIE STRECKE GESCHLOSSEN? --------------------------------------------------
  //
  // WARUM DAS SO WICHTIG IST, und das war vorher nicht aufgeschrieben: an dieser einen
  // Wahrheit haengt die Ideallinie. idealLine() klemmt bei `closed: false` die beiden
  // ENDPUNKTE fest und entspannt nur das Dazwischen - auf einer Bahn, die in Wahrheit ein
  // Ring ist, zieht die Kruemmungsminimierung die Linie dann zur Sehne, und `alpha` laeuft
  // ueber lange Stuecke an den Anschlag. Gemessen auf einer 17-Kachel-Strecke: 25 Prozent
  // aller Abtastpunkte am Rand.
  //
  // Genau so wurde es gemeldet: "bei einer laengeren Strecke passen die Schienen am Ende
  // nicht perfekt zusammen. Wenn ich dann Simulation starte, gehen alle Punkte nur an den
  // Rand." Die Punkte sind die Folge, die Schlusspruefung die Ursache.
  //
  // ZWEI BEDINGUNGEN, nicht eine.
  //
  //   LAGE     Wie weit liegen Anfang und Ende auseinander? Bisher die einzige Bedingung,
  //            mit 2 cm Toleranz - das laesst nur Rundungsfehler durch. Ein echtes Layout
  //            hat aber MODELLFEHLER: der angenommene Kurvenradius und die Kachellaenge
  //            stimmen nicht auf den Millimeter, und ueber zwanzig Teile summiert sich das.
  //            Ein Prozent Laengenfehler auf 20 Kacheln sind schon 8,6 cm.
  //
  //   WINKEL   Zeigt das Ende in dieselbe Richtung wie der Anfang? Ohne diese Frage waere
  //            eine groessere Lagetoleranz gefaehrlich: gemessen endet SR2G2R2G2R2G2R2G2
  //            um 120 Grad verdreht, und eine Strecke, die quer zu sich selbst ankommt, ist
  //            kein Ring, auch wenn der Abstand klein waere.
  //
  // DIE ZAHLEN SIND GEWAEHLT, und der Rahmen dafuer ist gemessen: eine FEHLENDE KACHEL sind
  // genau 43 cm - das ist die Luecke, die SR6, SL6 und SG2R3G2R3 zeigen. Die Toleranz muss
  // deutlich darunter bleiben, sonst gilt eine unfertige Strecke als Ring. 15 cm sind ein
  // Drittel davon und lassen den Modellfehler von zwanzig Teilen durch.
  //
  // 12 Grad beim Winkel: gemessen liefert SR6 schon -2,1 Grad allein aus der Abtastung (die
  // Richtung kommt aus den letzten zwei Punkten INNERHALB des Bogens), und der naechste
  // vorkommende Fall sind 120 Grad. Dazwischen ist viel Platz.
  const TRACK_SCHLUSS_CM = 15;
  const TRACK_SCHLUSS_GRAD = 12;
  // Der Zufallsknopf verlangt MEHR als die Scan-Toleranz oben: 15 cm lassen eine sichtbare
  // Luecke durch (eine fehlende Kachel sind 43 cm, also 8-12 cm sind schon ein Drittel davon).
  // Eine selbst gebaute Strecke kann exakt schliessen (A == B, gemessen 0,00 cm) oder bei
  // asymmetrisch knapp darueber - deshalb hier 3 cm, damit "geschlossen" auch so aussieht.
  const TRACK_SCHLUSS_STRENG_CM = 3;

  function trackSchluss(pts) {
    if (!pts || pts.length < 3) return { closed: false, lueckeCm: null, winkel: null };
    const a = pts[0], b = pts[pts.length - 1];
    const lueckeCm = Math.hypot(b.x - a.x, b.y - a.y) / TRACK_UNITS_PER_CM;
    const w = (p1, p2) => Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const wA = w(pts[0], pts[1]);
    const wE = w(pts[pts.length - 2], pts[pts.length - 1]);
    let dw = (wE - wA) * 180 / Math.PI;
    dw = ((dw % 360) + 540) % 360 - 180;
    return {
      closed: lueckeCm <= TRACK_SCHLUSS_CM && Math.abs(dw) <= TRACK_SCHLUSS_GRAD,
      lueckeCm, winkel: dw,
    };
  }

  // v1.6.114 GEMELDET: "virtuelle Strecke schliesst nicht perfekt, echte im Editor evtl. auch nicht". Eine Bahn gilt als
  // geschlossen, wenn trackSchluss() Luecke <= TRACK_SCHLUSS_CM und Knick <= TRACK_SCHLUSS_GRAD meldet; die Restluecke
  // blieb aber sichtbar (ein Keil an Start/Ziel). Hier wird sie gleichmaessig ueber die ganze Runde verteilt: erst eine
  // Drehung um den Startpunkt, dann eine Verschiebung, je Punkt anteilig zur Bogenlaenge. Danach liegt der letzte Punkt
  // genau auf dem ersten und laeuft in dieselbe Richtung. Offene Bahnen bleiben offen (Baufehler bleiben sichtbar).
  // Nur fuers Zeichnen und die virtuelle Fahrt; trackSchluss() und alles Messen nehmen weiter trackCenterline().
  function trackGeschlossen(pts) {
    if (!pts || pts.length < 4) return pts;
    const s = trackSchluss(pts);
    if (!s.closed || (!(s.lueckeCm > 1e-4) && !(Math.abs(s.winkel) > 1e-4))) return pts;
    const n = pts.length, L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const tot = L[n - 1] || 1, ax = pts[0].x, ay = pts[0].y, phi = -s.winkel * Math.PI / 180;
    const neu = pts.map((p, i) => {
      const f = L[i] / tot, c = Math.cos(phi * f), sn = Math.sin(phi * f), dx = p.x - ax, dy = p.y - ay;
      return Object.assign({}, p, { x: ax + dx * c - dy * sn, y: ay + dx * sn + dy * c,
        heading: typeof p.heading === 'number' ? p.heading + phi * f * 180 / Math.PI : p.heading });
    });
    const ex = ax - neu[n - 1].x, ey = ay - neu[n - 1].y;
    neu.forEach((p, i) => { const f = L[i] / tot; p.x += ex * f; p.y += ey * f; });
    return neu;
  }
  function trackCenterline(tiles) {
    const out = [];
    let x = 0, y = 0, heading = trackRotationDeg;
    const push = (px, py, ph, idx) => out.push({ x: px, y: py, heading: ph, tile: idx });
    push(x, y, heading, -1);
    tiles.forEach((tile, idx) => {
      const n = TRACK_SAMPLES_PER_TILE;
      if (tileIsCurve(tile.type)) {
        // Die Haarnadel beginnt mit einer geraden Sektion. Sie stand bisher nur in
        // walkTrack(), und walkTrack() wird nirgends aufgerufen: der wirksame Pfad ist
        // dieser hier, und er kannte sie nicht. Die Haarnadel sass dadurch 28 cm zu kurz,
        // und genau deshalb fuehrte eine Strecke am Ende nicht wieder zusammen.
        // v0.9.27: RUECKWAERTS gefahren (gespiegelte Strecke, leadEnde) liegt das gerade
        // Stueck am AUSGANG - siehe chSpiegelTiles in 72-challenges.js.
        const hairpin = tile.type === TILE_TYPE.HAIRPIN || tile.type === TILE_TYPE.HAIRPIN_LEFT;
        if (hairpin && !tile.leadEnde) {
          const lead = Math.max(2, Math.round(n * TRACK_HAIRPIN_LEAD / TRACK_STEP));
          const rad0 = heading * Math.PI / 180;
          const x0 = x, y0 = y;
          for (let i = 1; i <= lead; i++) {
            push(x0 + Math.sin(rad0) * TRACK_HAIRPIN_LEAD * (i / lead),
                 y0 - Math.cos(rad0) * TRACK_HAIRPIN_LEAD * (i / lead), heading, idx);
          }
          x = out[out.length - 1].x;
          y = out[out.length - 1].y;
        }
        const turn = tileTurnDeg(tile.type);
        const radius = tileRadius(tile.type);
        // Walk the arc in n small steps around the instantaneous centre. A hairpin turns
        // three times as far as a normal curve, so it gets proportionally more samples —
        // otherwise the tightest piece on the track would be the most coarsely drawn, and
        // the ideal line would inherit that coarseness.
        const steps = Math.max(n, Math.round(n * Math.abs(turn) / TRACK_TURN_DEG));
        const sgn = Math.sign(turn);
        const cx = x + Math.cos(heading * Math.PI / 180) * radius * sgn;
        const cy = y + Math.sin(heading * Math.PI / 180) * radius * sgn;
        const a0 = Math.atan2(y - cy, x - cx);
        for (let i = 1; i <= steps; i++) {
          const a = a0 + (turn * Math.PI / 180) * (i / steps);
          const px = cx + Math.cos(a) * radius;
          const py = cy + Math.sin(a) * radius;
          push(px, py, heading + turn * (i / steps), idx);
        }
        heading += turn;
        x = out[out.length - 1].x; y = out[out.length - 1].y;
        if (hairpin && tile.leadEnde) {
          const lead = Math.max(2, Math.round(n * TRACK_HAIRPIN_LEAD / TRACK_STEP));
          const rad1 = heading * Math.PI / 180;
          const x1 = x, y1 = y;
          for (let i = 1; i <= lead; i++) {
            push(x1 + Math.sin(rad1) * TRACK_HAIRPIN_LEAD * (i / lead),
                 y1 - Math.cos(rad1) * TRACK_HAIRPIN_LEAD * (i / lead), heading, idx);
          }
          x = out[out.length - 1].x; y = out[out.length - 1].y;
        }
      } else {
        // ---- DIE ENGSTELLE IST HIER EINE NORMALE GERADE, und das ist eine Luecke ----
        //
        // Sie ist SCHMALER als die uebrige Bahn - daher der Name. Wieviel schmaler, ist
        // nicht gemessen: aus den Bildern des Original-Editors laesst sich ihre Breite
        // nicht ablesen, und eine geratene Zahl waere eine Bahn, die an einer Stelle
        // falsch eng gezeichnet ist. Die Breite steckt ausserdem als Konstante
        // TRACK_HALF_W im Zeichner und nicht je Kachel; eine Breite je Punkt ist eine
        // eigene Aenderung.
        //
        // WAS TROTZDEM SCHON WIRKT, und darum geht es zuerst: der Code 0x0a gilt auf der
        // Schiene nicht mehr als Ziellinie (siehe isStartCode), die Kachel wird benannt und
        // gezaehlt, und eine Ueberfahrt kostet keine Phantomrunde mehr.
        const len = tile.type === TILE_TYPE.PIT ? TRACK_STEP * 2 : TRACK_STEP;
        const rad = heading * Math.PI / 180;
        for (let i = 1; i <= n; i++) {
          push(x + Math.sin(rad) * len * (i / n), y - Math.cos(rad) * len * (i / n),
               heading, idx);
        }
        x += Math.sin(rad) * len; y -= Math.cos(rad) * len;
      }
    });
    return out;
  }

  // Unit normal pointing to the LEFT of the direction of travel.
  //
  // GEMESSEN, weil der Kommentar hier "RIGHT" behauptete und zwei Leser darauf
  // hereingefallen sind: auf einer Geraden nach Norden ist die Tangente (0,-1), die Normale
  // kommt (-1,0) heraus, und auf dem Bildschirm mit y nach unten ist das LINKS. Das
  // Skalarprodukt mit der Fahrtrichtungs-Rechten ist genau -1.
  //
  // Die zwei Leser: die Randsteinbeschriftung (60-track.js, dort schon berichtigt) und die
  // Ghost-Lenkung (ghostLineOffset in 90-ghosts.js) - letztere lenkte dadurch in jeder
  // Kurve nach aussen. Die Funktion bleibt wie sie ist, weil die Zeichnung darauf steht;
  // geaendert ist, was der Kommentar sagt, damit kein dritter Leser darauf baut.
  function trackNormals(pts) {
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L = Math.hypot(dx, dy) || 1;
      return { x: -dy / L * -1, y: dx / L * -1 };   // rotate the tangent by -90 deg
    });
  }

  function offsetPath(pts, nrm, dist) {
    return pts.map((p, i) => [p.x + nrm[i].x * dist, p.y + nrm[i].y * dist]);
  }

  // ---- Ideal line: minimise curvature ----
  // Each point may slide sideways within the roadway. Repeatedly nudging every point toward
  // the midpoint of its neighbours — along the normal only — is curvature smoothing, and it
  // converges to a minimum-curvature line. Clamped to the roadway on every pass, so the
  // result can never leave the track.
  function idealLine(pts, nrm, opts) {
    const o = opts || {};
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    // A movement-based stop criterion is the WRONG one at this sampling density, and the
    // measurements showed why. With 14 samples per tile, neighbouring points sit ~2.9 units
    // apart, so the midpoint of the neighbours is almost exactly on the current point and
    // each pass moves it by a fraction of a millimetre. A 0.5 mm threshold therefore
    // declared victory after ONE iteration, and the resulting "ideal line" used 1.1 cm of a
    // 25 cm wide track - i.e. it was the centreline with a wobble.
    // The displacement accumulates over many passes, so the answer is simply to run enough
    // of them. 140 points x 2000 passes is a few hundred thousand operations, which is
    // nothing, and the meaningful output is not a residual but HOW MUCH of the track width
    // the finished line actually uses.
    const iters = o.iters || 2000;
    const relax = o.relax || 0.35;
    const closed = o.closed;
    const n = pts.length;
    const alpha = new Array(n).fill(0);
    // ---- Why there is no exit heuristic here ----
    // There were two attempts and both were wrong, and the second one taught the real lesson.
    // Attempt 1 weighted the next neighbour more, to shift the line later through a corner.
    // Measured, it did the opposite: on the straight after the corner the offset fell from
    // 5.3 to 1.2 cm. On a straight the midpoint of the neighbours already lies on the line,
    // so a weighting has no purchase there.
    // Attempt 2 prescribed a target offset along the following straight, decaying from the
    // outer edge to the centre. That produced the S-shape the user saw: out at the exit, back
    // to the middle along the straight, and out again for the next exit.
    // Removing that target - prescribing NOTHING on the straights - fixed it, and then the
    // measurements showed the pull was not merely unnecessary but harmful: at the corner exit
    // it gave 7.4 cm where pure minimum curvature gives 8.5 cm of 9.3 available, because a
    // spring toward a fixed target CAPS an excursion the smoother would otherwise push
    // further. The whole heuristic existed to compensate for a defect it had introduced.
    // So: pure minimum curvature, which is the standard method, and it produces the wide exit
    // and the straight straight on its own.
    const at = (i) => {
      const k = closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
      return { x: pts[k].x + nrm[k].x * alpha[k], y: pts[k].y + nrm[k].y * alpha[k] };
    };
    let moved = 0;
    for (let it = 0; it < iters; it++) {
      moved = 0;
      for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) continue;
        const prev = at(i - 1), next = at(i + 1), cur = at(i);
        const midX = (prev.x + next.x) / 2, midY = (prev.y + next.y) / 2;
        // Only the component along the normal is available to us; the point cannot move
        // along the track, or the sampling would bunch up.
        const d = (midX - cur.x) * nrm[i].x + (midY - cur.y) * nrm[i].y;
        const before = alpha[i];
        alpha[i] = Math.max(-limit, Math.min(limit, alpha[i] + relax * d));
        moved = Math.max(moved, Math.abs(alpha[i] - before));
      }
      if (moved === 0) break;   // nothing left to move at all
    }
    // Report the excursion, which is what tells the reader whether the optimisation did
    // anything: a line that never leaves the middle has not found a racing line.
    const span = Math.max(...alpha.map(Math.abs));
    return { alpha, iterations: iters, residual: moved, limit, span };
  }

  // ---------------------------------------------------------------- Rundenzeitmodell
  //
  // Die Zielfunktion ist die Rundenzeit, gerechnet aus einem Geschwindigkeitsprofil. Das ist
  // das uebliche quasistationaere Verfahren:
  //
  //   1. Kruemmung entlang der Linie          -> Kurvengrenze  v = sqrt(a_quer / kappa)
  //   2. Vorwaertslauf, begrenzt durch Zug    -> v(i+1) <= sqrt(v(i)^2 + 2 a_zug ds)
  //   3. Rueckwaertslauf, begrenzt durch Bremse
  //   4. Zeit = Summe ds / v
  //
  // Und daraus folgt der spaete Scheitel von selbst: eine Kurve vor einer langen Geraden
  // bekommt eine niedrigere Scheitelgeschwindigkeit, wenn dafuer die Ausfahrt frueher
  // gerade wird, weil die Zeit auf der Geraden mehr wiegt als die im Bogen. Eine Kurve vor
  // der naechsten Kurve wird anders gefahren als dieselbe Kurve vor einer Geraden - genau
  // das war der Wunsch, "je Kurvenkombination", und es ist hier nicht einprogrammiert,
  // sondern eine Folge der Zielfunktion.
  //
  // Die drei Beschleunigungen sind ein VERHAELTNIS, kein Messwert. Absolut kommt es auf sie
  // nicht an: multipliziert man alle drei mit demselben Faktor, wird die Zeit kleiner und
  // die LINIE bleibt dieselbe. Was die Linie formt, ist a_quer gegen a_zug und a_brems, und
  // dafuer sind die Verhaeltnisse eines GT-Fahrzeugs eingesetzt: querbeschleunigen etwa so
  // stark wie bremsen, antreiben deutlich schwaecher. Das ist eine Modellannahme und keine
  // Messung an diesem Auto, denn kein Byte meldet die Querbeschleunigung.
  const LT_A_LAT = 1.0;     // Querbeschleunigung, Bezugsgroesse
  const LT_A_ACC = 0.45;    // Zug, deutlich schwaecher als Querhaftung
  const LT_A_BRK = 1.10;    // Bremse, etwas stark
  const LT_V_MAX = 12.0;    // Deckel, damit eine Gerade nicht unbegrenzt schnell wird

  // ---- DIE FAHRGRENZEN AUS DEN EINGESTELLTEN WERTEN ---------------------------------
  //
  // Die vier Zahlen darueber sind GT-Verhaeltnisse und ausdruecklich eine Annahme. Zwei von
  // ihnen muessen keine sein: Hoechstgeschwindigkeit und Bremsverzoegerung stehen in der
  // Physikkonfiguration, und die Zugbeschleunigung ist ueber simulateLaunch() ausrechenbar -
  // dieselbe Funktion, gegen die calibrateAccel() den Schubfaktor loest. Damit rechnet das
  // Zeitmodell mit den Werten, die auch gefahren werden, also mit "Pro", "Realismus-GT3"
  // oder was sonst eingestellt ist.
  //
  // GEMESSEN unter Pro: 0 auf 100 angezeigte km/h in 2,295 s bei einem Anker von
  // 1,356 internen km/h, also 0,591 km/h je Sekunde im Mittel. Bremse 0,72, Spitze 4,0.
  // Das Verhaeltnis Zug zu Bremse ist damit 0,82 - die GT-Annahme sagte 0,45/1,10 = 0,41,
  // also die Haelfte. Das ist kein Detail: wie viel ein spaeter Scheitel bringt, haengt
  // genau an diesem Verhaeltnis.
  //
  // WAS ANNAHME BLEIBT, und das gehoert dazugesagt: die QUERbeschleunigung. Kein Byte meldet
  // sie, und das Auto haengt auf einer Schiene - es gibt also nichts zu messen. Sie wird
  // deshalb im bisherigen Verhaeltnis zur Bremse gefuehrt (1,0 zu 1,10), damit die einzige
  // Annahme, die uebrig ist, auch die einzige Aenderung an ihr ist.
  //
  // Einheiten: intern rechnet die Physik in km/h, die Linie in Zeichnungseinheiten.
  // 1 km/h = 27,778 cm/s, und TRACK_UNITS_PER_CM macht daraus Zeichnungseinheiten.
  const KMH_TO_UNITS = (100000 / 3600) * TRACK_UNITS_PER_CM;
  const LT_LAT_ZU_BREMSE = LT_A_LAT / LT_A_BRK;

  function fahrGrenzen() {
    // physEngine steht in 50-drive.js, also in der VORHERIGEN Datei - der Zugriff ist damit
    // in Ordnung. Die umgekehrte Richtung waere die temporale Todeszone.
    const cfg = physEngine.config;
    const aBrk = Math.max(1e-6, cfg.brakeDecelBase + cfg.brakeDecelAero) * KMH_TO_UNITS;
    // simulateLaunch() ist REIN: es liest die Konfiguration und ruehrt den Zustand nicht an.
    // accelerationFactor gehoert dazu, obwohl simulateLaunch ihn fuer die Kalibrierung
    // ausdruecklich auslaesst - hier geht es um das, was gefahren wird, und dort um den
    // Bezug, gegen den kalibriert wird.
    const lauf = physEngine.simulateLaunch(
      cfg.accelCalibration * (cfg.accelerationFactor || 1), false);
    const aAcc = cfg.launchAnchorKmh / Math.max(0.05, lauf.time) * KMH_TO_UNITS;
    return { vMax: cfg.topSpeedKmh * KMH_TO_UNITS, aAcc, aBrk,
             aLat: LT_LAT_ZU_BREMSE * aBrk, t100: lauf.time };
  }

  // Zeit fuer eine gegebene Linie. Gibt auch das Profil zurueck, damit der Editor es
  // zeichnen kann - dieselbe Zahl, die optimiert wurde, ist dann auch die angezeigte.
  function lapTimeOf(path, closed, o) {
    const n = path.length;
    const k = pathCurvature(path, closed);
    // Die Grenzen kommen VON AUSSEN und werden nicht hier geholt: fahrGrenzen() integriert
    // einen Start und kostet damit etwas, und diese Funktion laeuft in der Suche hunderte
    // Male. buildLine() rechnet sie einmal je Linie und legt sie in o. Fehlen sie - etwa
    // wenn ein Prueflauf direkt hierher greift -, gelten die GT-Annahmen von oben, und das
    // ist dann auch die richtige Antwort: ohne Kontext keine Werte aus dem Kontext.
    const aLat = (o && o.aLat) || LT_A_LAT;
    const aAcc = (o && o.aAcc) || LT_A_ACC;
    const aBrk = (o && o.aBrk) || LT_A_BRK;
    const vCap = (o && o.vMax) || LT_V_MAX;
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    // Segmentlaengen: ds[i] ist der Weg von i nach i+1.
    const ds = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = path[i], b = path[at(i + 1)];
      ds[i] = Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const v = new Array(n);
    for (let i = 0; i < n; i++) {
      v[i] = k[i] > 1e-9 ? Math.min(vCap, Math.sqrt(aLat / k[i])) : vCap;
    }
    // Zwei Durchlaeufe je Richtung. Auf einer geschlossenen Runde reicht einer nicht: die
    // Bremszone vor Kurve eins kann hinter der Ziellinie beginnen, und die Information muss
    // einmal herumlaufen. Zwei genuegen, weil kein Bremsweg laenger als eine halbe Runde
    // ist; bei einer offenen Strecke ist der zweite Durchlauf ohne Wirkung und billig.
    const laeufe = closed ? 2 : 1;
    for (let r = 0; r < laeufe; r++) {
      for (let i = 0; i < n; i++) {
        const j = at(i + 1);
        const moeglich = Math.sqrt(v[i] * v[i] + 2 * aAcc * ds[i]);
        if (v[j] > moeglich) v[j] = moeglich;
      }
      for (let i = n - 1; i >= 0; i--) {
        const j = at(i + 1);
        const moeglich = Math.sqrt(v[j] * v[j] + 2 * aBrk * ds[i]);
        if (v[i] > moeglich) v[i] = moeglich;
      }
    }
    let t = 0;
    for (let i = 0; i < n; i++) {
      // Mittlere Geschwindigkeit im Segment, nicht die am Punkt: bei kraeftigem Bremsen
      // waere die Punktgeschwindigkeit deutlich daneben.
      const vm = Math.max(1e-6, (v[i] + v[at(i + 1)]) / 2);
      t += ds[i] / vm;
    }
    return { time: t, v, ds };
  }

  // Die schnellste Linie, gesucht durch oertliche Suche auf der Rundenzeit.
  //
  // Gestoert wird NICHT ein einzelner Punkt, sondern eine glatte Beule (erhobener Kosinus)
  // ueber ein Fenster. Zwei Gruende, und beide sind praktisch: eine punktweise Suche macht
  // die Linie zackig, weil jeder Punkt fuer sich ein klitzekleines Zeitgewinnchen findet,
  // und sie braucht viel mehr Auswertungen fuer dieselbe Bewegung. Eine Beule verschiebt
  // ein ganzes Kurvenstueck auf einmal, und das ist die Bewegung, um die es geht.
  function lapTimeLine(pts, nrm, opts) {
    const o = opts || {};
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const closed = o.closed;
    const n = pts.length;
    // Startpunkt ist die kruemmungsaermste Linie. Bei null anzufangen waere ehrlicher
    // aussehend, aber die oertliche Suche braucht dann viele Male mehr Auswertungen fuer
    // dasselbe Ergebnis - und die Minimalkruemmung ist eine gute Naeherung, nur eben nicht
    // das Optimum.
    const start = idealLine(pts, nrm, { closed, limit });
    const alpha = start.alpha.slice();
    const bahn = (a) => pts.map((p, i) => [p.x + nrm[i].x * a[i], p.y + nrm[i].y * a[i]]);
    let best = lapTimeOf(bahn(alpha), closed, o).time;
    const startZeit = best;

    // Fensterbreite in Punkten. Bei etwa 14 Punkten je Kachel ist 10 knapp eine
    // Kachellaenge - die Groessenordnung eines Kurveneingangs.
    const breiten = o.widths || [18, 10, 6];
    const runden = o.sweeps || 4;
    let schritt = o.step || limit * 0.35;
    let auswertungen = 0, angenommen = 0;

    for (let runde = 0; runde < runden; runde++) {
      for (const w of breiten) {
        // Beulenmitten ueberlappend setzen, sonst bleiben die Naehte zwischen zwei Beulen
        // unangetastet.
        const versatz = Math.max(1, Math.floor(w / 2));
        for (let c = 0; c < n; c += versatz) {
          for (const richtung of [1, -1]) {
            const probe = alpha.slice();
            let irgendwas = false;
            for (let d = -w; d <= w; d++) {
              const i = closed ? ((c + d) % n + n) % n : c + d;
              if (i < 0 || i >= n) continue;
              if (!closed && (i === 0 || i === n - 1)) continue;
              // Erhobener Kosinus: in der Mitte volle Hoehe, an den Raendern null, also
              // kein Knick am Uebergang zur unveraenderten Linie.
              const g = 0.5 * (1 + Math.cos(Math.PI * d / (w + 1)));
              const v = probe[i] + richtung * schritt * g;
              probe[i] = Math.max(-limit, Math.min(limit, v));
              irgendwas = true;
            }
            if (!irgendwas) continue;
            const t = lapTimeOf(bahn(probe), closed, o).time;
            auswertungen++;
            if (t < best - 1e-9) {
              best = t;
              for (let i = 0; i < n; i++) alpha[i] = probe[i];
              angenommen++;
            }
          }
        }
      }
      // Schrittweite halbieren: grob suchen, dann feiner. Ohne das bleibt die Suche bei
      // einer Schrittweite haengen, die zu gross ist, um den letzten Zentimeter zu finden.
      schritt *= 0.5;
    }

    const prof = lapTimeOf(bahn(alpha), closed, o);
    const span = Math.max(...alpha.map(Math.abs));
    return { alpha, limit, span, lapTime: best, startLapTime: startZeit,
             gain: (startZeit - best) / startZeit, v: prof.v,
             evals: auswertungen, accepted: angenommen };
  }

  // ====================================================================================
  // DRITTES MODELL: MINIMUM-TIME MIT LATE-APEX-SCHRANKE
  // ====================================================================================
  //
  // BESTELLT: "Baue eine dritte Ideallinie ein, bei der du Minimum Time Optimization mit
  // Late-Apex Einschraenkung anwendest (gegeben der Pro Simulationseinstellungen). In den
  // aktuellen Ideallinien sind diese komischen Kurven - selbst bei einer Gerade sagst du dem
  // Auto, es solle eine Kurve fahren."
  //
  // WAS DIESES MODELL ANDERS MACHT, und es ist nicht die Zielfunktion - die ist dieselbe
  // Rundenzeit wie in 'laptime'. Anders ist der SUCHRAUM.
  //
  //   'laptime'   optimiert alpha fuer JEDEN der rund 180 Abtastpunkte frei. Damit kann die
  //               Suche auf einer Geraden Zeitgewinne im Mikrometerbereich einsammeln, und
  //               das tut sie: gemessen 16 Vorzeichenwechsel der zweiten Differenz auf
  //               Geraden, groesste 0,557. Das sind die gemeldeten "komischen Kurven".
  //
  //   hier        optimiert VIER Zahlen je Kurve - Eingang, Scheitelversatz, Ausgang,
  //               Scheitellage - und nichts sonst. Die Geraden folgen daraus, sie sind keine
  //               Freiheit. Eine Gerade KANN in diesem Modell keine Kurve werden, weil es
  //               dafuer keinen Parameter gibt.
  //
  // Auf einer Strecke mit vier Kurvenzuegen sind das 16 Zahlen gegen 180 - und der
  // Unterschied ist genau die Glaettung, die man sonst hinterher aufsetzen muesste.
  //
  // DIE LATE-APEX-SCHRANKE ist die Lage des Scheitels in Weganteil des Kurvenzuges, und sie
  // ist eine SCHRANKE und kein Zuschlag: die Suche darf den Scheitel frei waehlen, aber
  // nicht vor 55 Prozent. Warum gefordert und nicht gehofft: die freie Suche in 'laptime'
  // verschiebt den Scheitel gemessen um +0,045 der Kurvenlaenge im Mittel, zwei von zwoelf
  // spaeter und zwei frueher - das ist kein Effekt, und der Grund steht beim Modellvergleich
  // darunter. Auf 25 cm Breite und 43 cm Kachellaenge ist kaum Platz.
  //
  // 0,55 bis 0,85 sind GEWAEHLT. Die untere Grenze ist die Bedeutung von "late apex" (hinter
  // der Mitte), die obere laesst dem Ausgang noch ein Sechstel des Zuges - ohne sie legt die
  // Suche den Scheitel an den Ausgang und die Ausfahrt verschwindet. Genau dieser Fall ist
  // in v0.5.40 schon einmal gemessen worden.
  const LATE_APEX_MIN = 0.55;
  const LATE_APEX_MAX = 0.85;

  // Weichgang statt linear: alpha soll am Scheitel und an den Kachelgrenzen waagerecht
  // ankommen. Sonst hat die Querlage dort einen Knick, und ein Knick in der Querlage ist
  // ein Ruck am Lenkservo.
  function glattStufe(u) {
    const x = Math.max(0, Math.min(1, u));
    return x * x * (3 - 2 * x);
  }

  // Die Abtastpunkte eines Kurvenzuges, samt Weganteil jedes Punktes im Zug. Der WEG und
  // nicht der Index, weil die Punktdichte je Kacheltyp verschieden ist (14 gegen 49).
  function lateApexZug(lauf, pts, tiles, tab, at) {
    const idx = [];
    let haarnadel = false;
    for (let kk = lauf.von; kk <= lauf.bis; kk++) {
      const t = ((kk % tiles.length) + tiles.length) % tiles.length;
      if (istHaarnadel(tiles[t].type)) haarnadel = true;
      for (let d = 0; d < tab.zahl[t]; d++) idx.push(at(tab.start[t] + d));
    }
    const weg = [0];
    for (let q = 1; q < idx.length; q++) {
      const a = pts[idx[q - 1]], b = pts[idx[q]];
      weg.push(weg[q - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    const gesamt = weg[weg.length - 1] || 1;
    return { idx, f: weg.map(function (w) { return w / gesamt; }), haarnadel: haarnadel };
  }

  // ====================================================================================
  // EINE FORMFAMILIE FUER ALLE DREI MODELLE
  // ====================================================================================
  //
  // GEMELDET: "Die Kruemmung und Rundenzeit Ideallinien sehen immernoch komisch aus, willst
  // du da nichts fixen?" - mit einem Bild, auf dem der Zickzack IN den Kurven sitzt.
  //
  // NACHGEMESSEN, zweite Differenz von alpha innerhalb der Kurvenkacheln:
  //
  //     Strecke          Kruemmung        Rundenzeit      Late Apex
  //     SR3GLR2GR2G2   54 Wechsel 16,03  30 / 8,94       11 / 0,23
  //     SHG4HG3        54 /  1,83        16 / 1,00       12 / 0,14
  //     SG4R4G4L4      61 /  1,22        20 / 0,89        4 / 0,23
  //
  // 16,03 bei einem Deckel von 8,63 ist ein Sprung von fast ZWEI Bahnbreiten zwischen zwei
  // benachbarten Abtastpunkten. Die Ursache ist dieselbe wie bei den Geraden und schon dort
  // beschrieben: beide alten Modelle optimieren alpha punktweise. Die geraden Geraden aus
  // v0.5.42 haben nur die Haelfte des Problems behoben.
  //
  // DIE LOESUNG IST NICHT EINE WEITERE GLAETTUNG, sondern derselbe Suchraum fuer alle drei.
  // Ein Nachlauf, der eine zackige Linie glaettet, optimiert etwas anderes als er ausgibt;
  // genau das hat sich bei line.lapTime schon einmal gezeigt. Also: EINE Form, DREI
  // Zielfunktionen.
  //
  //     'curvature'   kleinste groesste Kruemmung   Scheitel frei (0,15 bis 0,85)
  //     'laptime'     kleinste Rundenzeit           Scheitel frei
  //     'lateapex'    kleinste Rundenzeit           Scheitel hinter 0,55
  //
  // Damit ist die Wahl endlich eine Wahl der ZIELFUNKTION und nicht eine zwischen zwei
  // Verfahren mit unterschiedlicher Glattheit.

  // ---- Die Kurvenform: eine KUBIK in der Weglaenge ----------------------------------
  //
  // Vier Bedingungen, vier Koeffizienten:
  //
  //     alpha(0) = ein      an der Kachelgrenze hinein
  //     alpha(p) = sch      am Scheitel
  //     alpha'(p) = 0       und dort waagerecht, das ist die Bedeutung von "Scheitel"
  //     alpha(1) = aus      an der Kachelgrenze hinaus
  //
  // WARUM EINE KUBIK UND NICHT ZWEI WEICHGAENGE, und das ist der Kern: der Beitrag der
  // Querlage zur Kruemmung des GEFAHRENEN Wegs ist ihre zweite Ableitung. Bei einer Kubik
  // ist die linear in s, also ohne Spitze. Der Sonderfall zeigt es am besten: mit ein = aus
  // und Scheitel in der Mitte kommt eine PARABEL heraus, deren zweite Ableitung konstant
  // ist - und eine konstante Kruemmungsminderung ueber die ganze Kurve IST der Bogen mit
  // groesserem Radius, den eine Ideallinie sucht. Zwei aneinandergesetzte Weichgaenge haben
  // dagegen in der Mitte jedes Halbstuecks ein Maximum der zweiten Ableitung und am Scheitel
  // eine Null - also genau die Beulen, die es nicht geben soll.
  //
  // Determinante p^2 (1-p)^2, also nur an den Raendern null - dort greift die Klemme auf
  // den Scheitelbereich.
  function kurvenKubik(ein, sch, aus, p) {
    const S = sch - ein, E = aus - ein;
    const det = p * p * (1 - p) * (1 - p);
    if (!(Math.abs(det) > 1e-12)) return [ein, E, 0, 0];
    const B = (S * p * (2 - 3 * p) + p * p * p * p * E) / det;
    const C = (3 * p * p * S - S - 2 * p * p * p * E) / det;
    const D = (p * p * E + S * (1 - 2 * p)) / det;
    return [ein, B, C, D];
  }

  // ---- Der Aussenboden aus dem Regler "Kurven oeffnen" -------------------------------
  //
  // lineExitStaerke war bis v0.5.42 die Staerke eines NACHLAUFS. Jetzt ist sie eine
  // SCHRANKE im Suchraum: Eingang und Ausgang muessen mindestens so weit aussen liegen.
  //
  // Das ist dieselbe Zusage wie vorher - "Haarnadel von aussen anfahren und aussen
  // verlassen" - nur an der richtigen Stelle. Ein Nachlauf schiebt die Linie hinterher nach
  // aussen und macht sie dabei langsamer, ohne dass die Suche davon weiss; eine Schranke
  // laesst die Suche das Beste finden, was mit dieser Vorgabe moeglich ist. Bei 0 entscheidet
  // die Suche allein.
  // Und der Boden kennt den PLATZ. Ohne das verlangt er auf einer einzelnen 60-Grad-Kachel
  // dasselbe wie in einer Haarnadel - und dort ist kein Platz dafuer.
  //
  // GEMESSEN, zweite Differenz von alpha innerhalb der Kurven, nur wo alle drei Punkte in
  // Kurvenkacheln liegen: auf SHG4HG3 und SG4R4G4L4 (Kurvenzuege von einer Haarnadel bzw.
  // vier Kacheln) 0,010 bis 0,055 - auf SR3GLR2GR2G2 mit seiner EINZELNEN Linkskachel
  // dagegen 9,46. Der Zwang forderte dort ueber 12 cm Querbewegung innerhalb von 43 cm Weg,
  // und das ist kein Zickzack des Optimierers, sondern eine Vorgabe ohne Platz.
  //
  // Der Bezug ist die BOGENLAENGE des Kurvenzuges gegen zwei Kachellaengen, und das ist
  // Geometrie und keine Abstimmung: eine 60-Grad-Kachel hat 34,4 mal pi/3 = 36 Einheiten
  // Bogen und bekommt damit 45 Prozent des Bodens, eine Haarnadel mit 108 Einheiten den
  // ganzen. Die Kachelzahl waere der falsche Bezug - sie sagt nichts ueber den Winkel.
  //
  // DAS VORZEICHEN, und es war falsch. trackNormals() zeigt nach LINKS in Fahrtrichtung,
  // positives alpha bewegt also nach links. Der Mittelpunkt einer Rechtskurve liegt rechts,
  // ihre INNENSEITE ist damit negatives alpha und ihre Aussenseite positives - also
  // aussen = +dreht und nicht -dreht.
  //
  // Mit dem falschen Vorzeichen zwang der Boden Eingang und Ausgang nach INNEN, und in einer
  // Schikane trafen sich dann der nach innen gezwungene Ausgang der Rechtskurve und der nach
  // innen gezwungene Eingang der Linkskurve auf entgegengesetzten Seiten: gemessen an
  // SRRRLLL sprang alpha zwischen zwei benachbarten Abtastpunkten von -0,48 auf +0,48, also
  // um eine ganze Bahnbreite. Das war der letzte verbliebene Zickzack.
  function aussenBoden(dreht, haarnadel, limit, bogen) {
    const f = haarnadel ? LINE_OEFFNUNG_HAARNADEL : LINE_OEFFNUNG_KURVE;
    const platz = Math.max(0, Math.min(1, (bogen || 0) / (2 * TRACK_STEP)));
    return dreht * lineExitStaerke * f * platz * limit;
  }

  // Eine Zahl auf die Seite von `boden` klemmen: mindestens so weit aussen, hoechstens am
  // Rand. boden = 0 heisst keine Schranke.
  function bodenKlemme(v, boden, limit) {
    if (!boden) return Math.max(-limit, Math.min(limit, v));
    return boden > 0 ? Math.max(boden, Math.min(limit, v))
                     : Math.min(boden, Math.max(-limit, v));
  }

  function formLine(pts, nrm, o, ziel, apexMin, apexMax) {
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const closed = !!o.closed;
    const tiles = o.tiles;
    const n = pts.length;
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const laeufe = lineKurvenLaeufe(tiles, closed);
    // ---- EIN LAYOUT OHNE KURVEN ------------------------------------------------------
    //
    // Dann IST die Mittellinie die schnellste und die kruemmungsaermste Linie, und das ist
    // kein Rueckfall, sondern das richtige Ergebnis. Dieser Zweig stand in lateApexLine();
    // beim Zusammenlegen der drei Modelle ist er mir verlorengegangen, und die Folge war
    // kein stiller Fehler, sondern ein Ladeabbruch: alphaAus() greift auf zuege[0].idx zu,
    // und "Cannot read properties of undefined (reading 'idx')" beim Aufbau nimmt die ganze
    // IIFE mit. Eine gerade Strecke im Editor genuegt dafuer.
    if (!laeufe.length) {
      const alpha = new Array(n).fill(0);
      const prof = lapTimeOf(pts.map((p) => [p.x, p.y]), closed, o);
      return { alpha, limit, span: 0, lapTime: prof.time, startLapTime: prof.time,
               gain: 0, v: prof.v, apex: [], par: [], evals: 0, accepted: 0 };
    }
    const tab = trackKachelTabelle(pts, tiles.length);
    const zuege = laeufe.map((l) => lateApexZug(l, pts, tiles, tab, at));
    // EINMAL geplant, dann nur noch angewandt - siehe lineGeradenPlan().
    const gPlan = lineGeradenPlan(pts, closed, tiles);
    const dreht = laeufe.map((l) => l.dreht);
    // Die Bogenlaenge je Zug: lateApexZug gibt Weganteile zurueck, die Laenge selbst wird
    // hier aus den Punkten geholt.
    const bogen = zuege.map((z) => {
      let L = 0;
      for (let q = 1; q < z.idx.length; q++) {
        const a1 = pts[z.idx[q - 1]], b1 = pts[z.idx[q]];
        L += Math.hypot(b1.x - a1.x, b1.y - a1.y);
      }
      return L;
    });
    const bodenVoll = zuege.map((z, c) => aussenBoden(dreht[c], z.haarnadel, limit, bogen[c]));
    // ---- SCHIKANEN: ZWEI KURVEN, EIN UEBERGANGSPUNKT --------------------------------
    //
    // Liegt zwischen zwei Kurvenzuegen KEINE Kachel, dann sind der Ausgang des einen und der
    // Eingang des anderen derselbe Abtastpunkt. Ein Aussenboden auf beiden verlangt dort
    // zwei entgegengesetzte Werte an einer Stelle - und weil der Boden fuer eine Rechtskurve
    // links und fuer eine Linkskurve rechts liegt, ist die Forderung bei einer Schikane
    // genau der Sprung um eine ganze Bahnbreite.
    //
    // GEMESSEN, zweite Differenz von alpha, nur innerhalb von Kurven:
    //
    //     Strecke         mit Boden auf beiden   Kurvenzuege
    //     SHG4HG3               0,056            Haarnadeln, keine Schikane
    //     SG4R4G4L4             0,102            Kurven mit Geraden dazwischen
    //     SRRRLLL              10,552            RRR direkt auf LLL
    //     SR3GLR2GR2G2          5,419            L direkt auf RR
    //
    // Die zwei Layouts mit einer Schikane sind genau die zwei mit dem Ausschlag.
    //
    // In einer Schikane faehrt niemand zweimal aussen-innen-aussen; es gibt EINE durchgehende
    // Linie. Also: an einem direkten Uebergang kein Boden, und die zwei Anker sind EIN Wert.
    const direkt = laeufe.map((l, c) => {
      const nx = laeufe[(c + 1) % laeufe.length];
      if (!nx || laeufe.length < 2) return false;
      // bis kann ueber die Naht hinauszaehlen (siehe lineKurvenLaeufe), also modulo.
      const ende = ((l.bis % tiles.length) + tiles.length) % tiles.length;
      const anfang = ((nx.von % tiles.length) + tiles.length) % tiles.length;
      return anfang === (ende + 1) % tiles.length;
    });
    const bodenEin = bodenVoll.slice();
    const bodenAus = bodenVoll.slice();
    for (let c = 0; c < laeufe.length; c++) {
      if (!direkt[c]) continue;
      bodenAus[c] = 0;
      bodenEin[(c + 1) % laeufe.length] = 0;
    }
    // ---- UND DER SCHEITEL NACH INNEN, gleich weit ------------------------------------
    //
    // Ohne diese Schranke gibt es GAR KEINEN Scheitel, und das ist gemessen und kein
    // Versehen des Optimierers. Alpha je Kurvenzug, auf den Deckel normiert:
    //
    //     Oeffnung 0     R5-8 min -0,11 max 0,00     also die Mittellinie
    //     Oeffnung 0,3   R5-8 min +0,18 max +0,18    also flach aussen, ueber die ganze Kurve
    //
    // Der Grund ist die Geometrie einer Carrera-Kurve: sie ist ein Bogen mit FESTEM Radius
    // von 37 cm. Nachgemessen an einer reinen Rechtskurve, mittlerer Radius der Bahn bei
    // konstantem Versatz: Mittellinie 34,7 Einheiten, alpha +4 gibt 38,8 (aussen, weiter),
    // alpha -4 gibt 30,7 (innen, enger). Nach innen zu tauchen macht den Radius also KLEINER
    // und kostet Kurventempo - auf einer echten Strecke waehlt man mit dem Scheitel den
    // Radius, hier ist er vorgegeben. Die zeitschnellste Linie hat deshalb keinen Scheitel.
    //
    // Wer eine Linie sehen will, die aussieht wie eine Ideallinie, muss die FORM fordern -
    // aussen hinein, innen am Scheitel, aussen hinaus - und den Preis lesen. Genau dafuer
    // ist der Regler da, und die Modellzeit daneben nennt die Kosten. Bei 0 entscheidet die
    // Zielfunktion allein, und dann kommt die Mittellinie heraus.
    const bodenSch = zuege.map((z, c) => -bodenVoll[c]);

    // ---- Der Parametervektor: [Eingang, Scheitel, Ausgang, Scheitellage] je Kurve ----
    //
    // Die ersten drei in Zeichnungseinheiten, die vierte in Weganteil. DREI STARTPUNKTE,
    // und der Grund ist gemessen: mit nur der Lehrbuchlinie blieb der Abstieg auf
    // SR3GLR2GR2G2 bei einer Zeit 4,1 Prozent UEBER der Mittellinie haengen. Von einer weit
    // aussen liegenden Linie aus ist jeder EINZELNE Parameter Richtung Mitte erst einmal
    // schlechter, weil die anderen noch aussen stehen - ein Koordinatenabstieg kann da nicht
    // heraus.
    const starts = [0.8, 0.0, 0.4].map((s) => zuege.map((z, c) => {
      // aussen = +dreht, siehe aussenBoden(): positives alpha ist links, und links ist
      // aussen in einer Rechtskurve.
      const aussen = dreht[c];
      const mitte = (apexMin + apexMax) / 2;
      return [bodenKlemme(aussen * s * limit, bodenEin[c], limit),
              bodenKlemme(-aussen * (s > 0 ? 1 : 0) * limit, bodenSch[c], limit),
              bodenKlemme(aussen * s * limit, bodenAus[c], limit),
              Math.max(apexMin, Math.min(apexMax, s > 0 ? 0.6 : mitte))];
    }));

    const alphaAus = (par) => {
      const alpha = new Array(n).fill(0);
      for (let c = 0; c < zuege.length; c++) {
        const z = zuege[c];
        const p = Math.max(apexMin, Math.min(apexMax, par[c][3]));
        // An einem direkten Uebergang gilt der Ausgang der VORHERIGEN Kurve auch als
        // Eingang dieser - ein Punkt, ein Wert. Der eigene Parameter ist dort wirkungslos;
        // der Abstieg merkt das von selbst, weil seine Aenderung nichts bewirkt.
        const vor = (c - 1 + zuege.length) % zuege.length;
        const ein = (zuege.length > 1 && direkt[vor]) ? par[vor][2] : par[c][0];
        const k = kurvenKubik(ein, par[c][1], par[c][2], p);
        for (let q = 0; q < z.idx.length; q++) {
          const s = z.f[q];
          const v = k[0] + k[1] * s + k[2] * s * s + k[3] * s * s * s;
          alpha[z.idx[q]] = Math.max(-limit, Math.min(limit, v));
        }
      }
      if (!closed) {
        const erst = zuege[0].idx[0];
        const zl = zuege[zuege.length - 1].idx;
        const letzt = zl[zl.length - 1];
        for (let i = 0; i < erst; i++) alpha[i] = alpha[erst];
        for (let i = letzt + 1; i < n; i++) alpha[i] = alpha[letzt];
      }
      return lineGeradenAnwenden(alpha, gPlan);
    };
    const bahnAus = (alpha) => pts.map((p, i) => [p.x + nrm[i].x * alpha[i],
                                                  p.y + nrm[i].y * alpha[i]]);
    let auswertungen = 0;
    const wertVon = (par) => {
      auswertungen++;
      const bahn = bahnAus(alphaAus(par));
      if (ziel === 'kurve') {
        // ---- KRUEMMUNGSENERGIE, NICHT DAS MAXIMUM -----------------------------------
        //
        // Der erste Versuch nahm Math.max(...k), also die engste Stelle. Das klingt richtig
        // - sie bestimmt ja das Kurventempo - und ist als Zielfunktion fuer einen
        // Koordinatenabstieg untauglich: der Wert haengt an EINEM Punkt, jede Aenderung
        // irgendwo sonst laesst ihn unveraendert, und der Abstieg nimmt nichts an. Gemessen
        // blieben auf SR3GLR2GR2G2 alle vier Scheitel auf ihrem Startwert 0,600 stehen, und
        // die zweite Differenz lag bei 19,67 - schlechter als vor dem Umbau.
        //
        // Die Summe der Quadrate ist die uebliche Groesse fuer "kruemmungsaermste Linie",
        // und sie ist das, was die Relaxation in idealLine() ohnehin naeherungsweise
        // minimiert. Jede Verbesserung an jeder Stelle senkt sie, also findet ein Abstieg
        // darauf auch etwas.
        const k = pathCurvature(bahn, closed);
        let summe = 0;
        for (let i = 0; i < k.length; i++) summe += k[i] * k[i];
        return summe;
      }
      return lapTimeOf(bahn, closed, o).time;
    };

    // ---- Koordinatenabstieg, von jedem Startpunkt ------------------------------------
    const absteigen = (P) => {
      let best = wertVon(P);
      let schritt = [0.35 * limit, 0.35 * limit, 0.35 * limit, 0.12];
      const runden = o.runden === undefined ? 5 : o.runden;
      for (let runde = 0; runde < runden; runde++) {
        for (let c = 0; c < P.length; c++) {
          for (let k = 0; k < 4; k++) {
            for (const richtung of [1, -1]) {
              const alt = P[c][k];
              let neu = alt + richtung * schritt[k];
              if (k === 3) neu = Math.max(apexMin, Math.min(apexMax, neu));
              else neu = bodenKlemme(neu, k === 0 ? bodenEin[c]
                                        : k === 1 ? bodenSch[c] : bodenAus[c], limit);
              if (neu === alt) continue;
              P[c][k] = neu;
              const t = wertVon(P);
              if (t < best - 1e-12) best = t; else P[c][k] = alt;
            }
          }
        }
        schritt = schritt.map((s) => s * 0.5);
      }
      return { P, wert: best };
    };
    let bestLauf = null, startWert = null;
    for (const S of starts) {
      const r = absteigen(S);
      if (startWert === null) startWert = r.wert;
      if (!bestLauf || r.wert < bestLauf.wert) bestLauf = r;
    }
    const alpha = alphaAus(bestLauf.P);
    const prof = lapTimeOf(bahnAus(alpha), closed, o);
    return { alpha, limit, span: Math.max.apply(null, alpha.map(Math.abs)),
             lapTime: prof.time, startLapTime: startWert, v: prof.v,
             gain: ziel === 'zeit' ? (startWert - prof.time) / Math.max(1e-9, startWert) : 0,
             apex: bestLauf.P.map((p) => +p[3].toFixed(3)),
             par: bestLauf.P.map((p) => p.map((x) => +(x / limit).toFixed(3))),
             evals: auswertungen, accepted: 0 };
  }

  // =====================================================================================
  // DIE 3-STUFEN-LINIE
  // =====================================================================================
  //
  // BESTELLT: "3 Spuren: links, mitte, aussen. Zusaetzliche Ideallinie '3-stufig', bei der
  // ein Auto immer auf genau einer der Spuren faehrt. Die anderen funktionieren nicht. Bei
  // Links-Rechts-Kombi soll er dann rechts anfahren und zwischen den Kurven nach links
  // wechseln, dann faehrt der Ghost eine gute Linie."
  //
  // ---- WARUM DIE ANDEREN DREI "NICHT FUNKTIONIEREN", GEMESSEN ----------------------
  //
  // Die Vermutung war, dass der Linienversatz gar nicht am Servo ankommt. Das ist NICHT
  // der Fall - gemessen auf SR3GLR2GR2G2 mit dem Rundenzeitmodell:
  //
  //     Linienversatz        Spanne 1,745  (also rund -0,87 bis +0,87)
  //     Wunsch (Summe)       Spanne 1,134
  //     am Servo             Spanne 1,404, also 96 % des Wunsches
  //     je Kachel            Spannen von 16 bis 130 BYTE, von 127 moeglichen
  //
  // Der Befehl ist also gross. Was fehlt, ist etwas anderes, und die Kachelzahlen sagen es:
  // Kachel 2 hat eine Spanne von 130 bei einem MITTELWERT von 41. Der Befehl schwingt - er
  // laeuft in einer Kurve von aussen durch den Scheitel nach aussen und ist im Mittel
  // fast null.
  //
  // Ein Auto auf einer Schiene folgt so etwas nicht. Der Schlitz haelt es, das Servo hat
  // eine Stellzeit, und die Ratenbegrenzung des Ghosts hat noch eine - ein Befehl, der
  // sich staendig aendert, bewegt es kaum. Was es bewegt, ist ein GEHALTENER Befehl, und
  // genau das ist die Beobachtung des Nutzers: "nur wenn ich bei Fahrt die Querlage
  // verschiebe, tut sich was, und beim Ueberholen". Beides sind gehaltene Befehle
  // (ein fester Versatz, und attackSide = +/-1 ueber Sekunden).
  //
  // ---- ALSO: DREI SPUREN, GEHALTEN ------------------------------------------------
  //
  // Diese Linie nimmt nur drei Werte an - links, Mitte, rechts - und haelt jeden ueber ein
  // ganzes Stueck Strecke. Sie ist damit KEINE Optimierung: sie hat keine Zielfunktion und
  // sucht nichts. Sie ist eine Vorschrift, und ihre Begruendung ist nicht die Rundenzeit,
  // sondern dass das Auto ihr folgen KANN.
  //
  // Die Vorschrift je Kurve, in Anteilen des Kurvenstuecks:
  //
  //     erste 35 %    AUSSEN      anfahren
  //     mitte 30 %    INNEN       einlenken
  //     letzte 35 %   AUSSEN      herauskommen
  //
  // Und auf der Geraden zwischen zwei Kurven: die Aussenseite der NAECHSTEN Kurve, ab der
  // Mitte des geraden Stuecks. Bei einer Links-Rechts-Kombination ergibt das genau das
  // bestellte Bild - rechts anfahren (aussen an der Linkskurve), zwischen den Kurven nach
  // links wechseln (aussen an der Rechtskurve).
  //
  // DIE 35 PROZENT SIND DIE SCHIKANE. Gemeldet: "Schikane ist zB so eng, dass Ghosts am
  // besten 500 ms aussen anfahren und dann voll nach innen einlenken, um aussen
  // rauszukommen." Eine Kachel dauert bei Ghost-Vorgabetempo rund 700 ms; 35 Prozent eines
  // zweikacheligen Kurvenstuecks sind 0,7 Kacheln, also rund 500 ms. Die Zahl ist damit
  // nicht gewaehlt, sondern die Uebersetzung der Beobachtung.
  //
  // AUSSEN IST +dreht. Das ist nachgemessen und nicht Konvention: bei konstantem Versatz
  // gibt +4 einen mittleren Bahnradius von 38,8 Einheiten, -4 nur 30,7 - der groessere
  // Radius ist der aeussere. dreht ist +1 fuer eine Rechtskurve.
  const SPUR_EIN = 0.35;      // Anteil des Kurvenstuecks, der aussen angefahren wird
  const SPUR_MITTE = 0.30;    // Anteil, der innen gefahren wird
  // BESTELLT (Phase 12, Punkt 7): "Ideallinie Haarnadel ueberarbeiten (kurz aussen, dann
  // so weit wie moeglich innen)." SPUR_EIN/SPUR_MITTE oben gelten fuer JEDE Kurve
  // gleich, ob 60 Grad oder Haarnadel - eine Haarnadel bekam damit dieselbe kurze
  // Aussenphase wie eine offene Kurve und schwenkte dann schon wieder aussen, bevor der
  // Scheitel ueberhaupt erreicht war.
  //
  // NUR ZWEI STUFEN statt drei, wie bestellt: kurz aussen anstellen (SPUR_EIN_HAARNADEL,
  // deutlich kuerzer als SPUR_EIN), dann fuer den GESAMTEN Rest des Kurvenstuecks innen
  // bleiben - keine dritte, wieder aussen ziehende Stufe innerhalb der Haarnadel selbst.
  // Der Ruecksprung nach aussen fuer die folgende Gerade/Kurve passiert ohnehin schon
  // ausserhalb dieser Funktion (Abschnitt "2. Die Geraden" weiter unten).
  const SPUR_EIN_HAARNADEL = 0.15;
  // Wie weit ein voller Spurwechsel geht. 1,0 heisst: bis an die Schranke, die "Kurven
  // oeffnen" setzt - dieselbe Schranke wie bei den anderen Modellen, damit der Regler auch
  // hier gilt und nicht nur bei drei von vier Linien.
  const SPUR_VOLL = 1.0;
  // Der Anteil einer Geraden, der schon zum Anfahren der naechsten Kurve gehoert. Der Rest
  // ist Mitte. Begruendung an der Anwendungsstelle.
  const SPUR_GERADE_ANFAHRT = 0.40;

  // ---- Geraden zwischen zwei Kurvenlaeufen: MITTE, dann die Aussenseite der naechsten
  // Kurve - herausgezogen aus dreiStufenLine(), weil aussenInnenLine() (Phase 12,
  // Punkt 14: "bei Geradenfolgen sanfter Uebergang zur jeweiligen Aussenseite")
  // denselben Abschnitt unveraendert braucht. `stuecke` ist eine Liste von
  // { idx, dreht }, wie sie beide Aufrufer schon aufbauen.
  //
  // DIE MITTE GEHOERT DAZU, und das ist eine Berichtigung. Der erste Anlauf liess die
  // erste Haelfte der Geraden auf der Aussenseite der VORIGEN Kurve stehen und wechselte
  // dann. Gemessen nahm die Linie damit auf drei geprueften Layouts genau ZWEI Werte an -
  // +/-8,63, die Mitte kam nie vor. Eine "3-stufige" Linie, die nur zwei Stufen benutzt,
  // ist keine, und schlimmer: der Unterschied zum 2-Stufen-Ausweichen beim Ueberholen
  // (SPUR_PASS_AUSSEN in 90-ghosts.js) waere damit leer gewesen. Dort ist die Mitte
  // ausdruecklich verboten, damit sich zwei Autos die Bahn teilen koennen - ein Verbot,
  // das nichts verbietet, ist keine Zusage.
  //
  // Also drei Stufen mit drei Aufgaben:
  //
  //     Kurve     (siehe der jeweilige Aufrufer)     die Kurve selbst
  //     Gerade    MITTE                              bis kurz vor der naechsten Kurve
  //     Gerade    aussen der naechsten Kurve         das letzte Stueck, zum Anfahren
  //
  // Und die Mitte auf der Geraden ist nicht nur Kosmetik: dort ist zu beiden Seiten Platz,
  // also kann ein Verfolger vorbei - egal auf welcher Seite. Ein Auto, das die Gerade am
  // Rand entlangfaehrt, macht genau eine Seite auf.
  //
  // SPUR_GERADE_ANFAHRT ist der Anteil der Geraden, der schon zum Anfahren gehoert. 40
  // Prozent: bei querTempo 4,0 dauert ein voller Spurwechsel 250 ms, eine Kachel bei
  // Vorgabetempo rund 700 ms - 40 Prozent einer einkacheligen Geraden sind 280 ms und
  // damit gerade genug. Kuerzer waere ein Anfahren, das erst am Kurveneingang ankommt.
  function linieGeradenAussenAnfahrt(alpha, stuecke, at, n, limit, spurVoll, closed) {
    const paare = [];
    for (let s = 0; s + 1 < stuecke.length; s++) paare.push([s, s + 1]);
    if (closed && stuecke.length > 1) paare.push([stuecke.length - 1, 0]);
    for (const [a, b] of paare) {
      const vonIdx = stuecke[a].idx[stuecke[a].idx.length - 1];
      const bisIdx = stuecke[b].idx[0];
      // Die Punkte dazwischen, zyklisch.
      const zwischen = [];
      let i = at(vonIdx + 1), sicher = 0;
      while (i !== bisIdx && sicher++ <= n) { zwischen.push(i); i = at(i + 1); }
      if (!zwischen.length) continue;     // Kurven stossen direkt aneinander
      const neu = stuecke[b].dreht * spurVoll * limit;    // aussen der naechsten
      // Ab hier gehoert die Gerade zum Anfahren der naechsten Kurve. Mindestens ein Punkt,
      // damit auch eine sehr kurze Gerade noch vorpositioniert - sonst faehrt das Auto den
      // Kurveneingang aus der Mitte an, und das ist genau der Fall, den SPUR_EIN vermeidet.
      const abAnfahrt = Math.max(0, zwischen.length
                                    - Math.max(1, Math.round(zwischen.length
                                                             * SPUR_GERADE_ANFAHRT)));
      for (let q = 0; q < zwischen.length; q++) {
        alpha[zwischen[q]] = q < abAnfahrt ? 0 : neu;
      }
    }
  }

  function dreiStufenLine(pts, nrm, o) {
    const n = pts.length;
    const tiles = o.tiles || [];
    const closed = o.closed !== false;
    // Dieselbe Schranke wie bei den anderen Modellen - siehe formLine.
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const alpha = new Array(n).fill(0);
    const laeufe = lineKurvenLaeufe(tiles, closed);
    // OHNE KURVEN GIBT ES NICHTS ZU STAFFELN, und dann ist die Mitte richtig - nicht eine
    // willkuerliche Seite. Derselbe Zweig, dessen Fehlen in v0.5.43 die ganze IIFE
    // umgebracht hat, als ich lateApexLine geloescht habe.
    if (!laeufe.length || !tiles.length) {
      return { alpha, limit, span: 0, lapTime: null, startLapTime: null,
               v: null, gain: 0, apex: [], par: [], evals: 0, accepted: 0 };
    }
    const tab = trackKachelTabelle(pts, tiles.length);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    // Je Kurvenlauf die Punktindizes, in Fahrtrichtung - und ob eine Haarnadel/Engstelle
    // darunter ist: ein Lauf kann mehrere gleichsinnige Kacheln zusammenfassen
    // (lineKurvenLaeufe), eine davon reicht, um den ganzen Lauf als Haarnadel zu fahren.
    const stuecke = laeufe.map((lauf) => {
      const idx = [];
      let haarnadel = false;
      for (let kk = lauf.von; kk <= lauf.bis; kk++) {
        const t = ((kk % tiles.length) + tiles.length) % tiles.length;
        if (tileTightness(tiles[t].type) >= 2) haarnadel = true;
        for (let d = 0; d < tab.zahl[t]; d++) idx.push(at(tab.start[t] + d));
      }
      return { idx, dreht: lauf.dreht, haarnadel };
    }).filter((s) => s.idx.length);
    if (!stuecke.length) {
      return { alpha, limit, span: 0, lapTime: null, startLapTime: null,
               v: null, gain: 0, apex: [], par: [], evals: 0, accepted: 0 };
    }
    // ---- 1. Die Kurven selbst: aussen, innen, aussen - ausser bei der Haarnadel -----
    //
    // BESTELLT: "kurz aussen, dann so weit wie moeglich innen." Eine Haarnadel bekommt
    // nur zwei Stufen: kurz aussen anstellen (SPUR_EIN_HAARNADEL), dann innen fuer den
    // GESAMTEN Rest des Kurvenstuecks - keine dritte, wieder aussen ziehende Stufe. Jede
    // andere Kurve faehrt weiter aussen-innen-aussen wie bisher.
    for (const st of stuecke) {
      const m = st.idx.length;
      const aussen = st.dreht * SPUR_VOLL * limit;
      const innen = -st.dreht * SPUR_VOLL * limit;
      if (st.haarnadel) {
        const bisEin = Math.max(1, Math.round(m * SPUR_EIN_HAARNADEL));
        for (let q = 0; q < m; q++) alpha[st.idx[q]] = q < bisEin ? aussen : innen;
        continue;
      }
      const bisEin = Math.max(1, Math.round(m * SPUR_EIN));
      const bisMitte = Math.min(m, bisEin + Math.max(1, Math.round(m * SPUR_MITTE)));
      for (let q = 0; q < m; q++) {
        alpha[st.idx[q]] = q < bisEin ? aussen : (q < bisMitte ? innen : aussen);
      }
    }
    // ---- 2. Die Geraden: MITTE, dann die Aussenseite der naechsten Kurve ----------
    // Siehe linieGeradenAussenAnfahrt() - derselbe Abschnitt, herausgezogen, weil
    // aussenInnenLine() (Phase 12, Punkt 14) ihn unveraendert mitbenutzt.
    linieGeradenAussenAnfahrt(alpha, stuecke, at, n, limit, SPUR_VOLL, closed);
    // Dieselbe Bahn-aus-alpha-Rechnung wie in formLine: Punkt plus Normale mal alpha.
    const bahn = pts.map((p, i) => [p.x + nrm[i].x * alpha[i],
                                    p.y + nrm[i].y * alpha[i]]);
    const prof = lapTimeOf(bahn, closed, o);
    return { alpha, limit, span: Math.max.apply(null, alpha.map(Math.abs)),
             lapTime: prof.time, startLapTime: prof.time, v: prof.v, gain: 0,
             // Kein Scheitel und keine Parameter: dieses Modell sucht nichts. Die Felder
             // bleiben leer statt zu behaupten, es haette welche.
             apex: [], par: [], evals: 0, accepted: 0 };
  }

  // ---- Aussen nach innen: hart an jeder Kurve, sanft auf jeder Geraden --------------
  //
  // BESTELLT (Phase 12, Punkt 14): "Kurvenfolge gleicher Richtung aussen anfahren, mit
  // Kurvenbeginn hart nach innen bis Kurvenende, bei Geradenfolgen sanfter Uebergang zur
  // jeweiligen Aussenseite."
  //
  // Das "aussen anfahren" IST linieGeradenAussenAnfahrt() - dieselbe Funktion, die
  // dreiStufenLine() fuer ihre Geraden benutzt, unveraendert uebernommen. Neu ist nur
  // die Kurve selbst: keine Aussenphase am Kurvenbeginn wie bei dreiStufenLine (dort
  // SPUR_EIN, bei der Haarnadel SPUR_EIN_HAARNADEL) - hier ist JEDE Kurve von der
  // ERSTEN bis zur LETZTEN Kachel voll innen, "hart" im Wortsinn: kein Uebergang
  // innerhalb der Kurve, die volle Staerke steht schon auf der allerersten Kachel.
  function aussenInnenLine(pts, nrm, o) {
    const n = pts.length;
    const tiles = o.tiles || [];
    const closed = o.closed !== false;
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const alpha = new Array(n).fill(0);
    const laeufe = lineKurvenLaeufe(tiles, closed);
    if (!laeufe.length || !tiles.length) {
      return { alpha, limit, span: 0, lapTime: null, startLapTime: null,
               v: null, gain: 0, apex: [], par: [], evals: 0, accepted: 0 };
    }
    const tab = trackKachelTabelle(pts, tiles.length);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const stuecke = laeufe.map((lauf) => {
      const idx = [];
      for (let kk = lauf.von; kk <= lauf.bis; kk++) {
        const t = ((kk % tiles.length) + tiles.length) % tiles.length;
        for (let d = 0; d < tab.zahl[t]; d++) idx.push(at(tab.start[t] + d));
      }
      return { idx, dreht: lauf.dreht };
    }).filter((s) => s.idx.length);
    if (!stuecke.length) {
      return { alpha, limit, span: 0, lapTime: null, startLapTime: null,
               v: null, gain: 0, apex: [], par: [], evals: 0, accepted: 0 };
    }
    // ---- 1. Die Kurven: von der ersten bis zur letzten Kachel voll innen -----------
    for (const st of stuecke) {
      const innen = -st.dreht * SPUR_VOLL * limit;
      for (const idx of st.idx) alpha[idx] = innen;
    }
    // ---- 2. Die Geraden: MITTE, dann die Aussenseite der naechsten Kurve ----------
    linieGeradenAussenAnfahrt(alpha, stuecke, at, n, limit, SPUR_VOLL, closed);
    const bahn = pts.map((p, i) => [p.x + nrm[i].x * alpha[i], p.y + nrm[i].y * alpha[i]]);
    const prof = lapTimeOf(bahn, closed, o);
    return { alpha, limit, span: Math.max.apply(null, alpha.map(Math.abs)),
             lapTime: prof.time, startLapTime: prof.time, v: prof.v, gain: 0,
             apex: [], par: [], evals: 0, accepted: 0 };
  }

  // ---- Fahrbahnmitte: die denkbar einfachste Linie ----------------------------------
  //
  // BESTELLT (Phase 12, Punkt 12): ein Modus, der schlicht die Mitte der Fahrbahn haelt -
  // kein Scheitel, keine Seite, kein Layout noetig. Braucht kein `tiles`, weil es nichts
  // gibt, das es daraus lesen muesste.
  function mitteLine(pts, nrm, o) {
    const n = pts.length;
    const closed = o.closed !== false;
    const alpha = new Array(n).fill(0);
    const bahn = pts.map((p) => [p.x, p.y]);
    const prof = lapTimeOf(bahn, closed, o);
    return { alpha, limit: (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3), span: 0,
             lapTime: prof.time, startLapTime: prof.time, v: prof.v, gain: 0,
             apex: [], par: [], evals: 0, accepted: 0 };
  }

  // ---- Innenseite, gemittelt ueber die naechsten drei Kacheln -----------------------
  //
  // BESTELLT (Phase 12, Punkt 12): "innere Seite gemittelt ueber die naechsten 3 Teile."
  // Anders als dreiStufenLine() (springt an jeder Kachelgrenze hart zwischen aussen und
  // innen) mittelt dieses Modell die Drehrichtung (kurvenDrehung(), -1/0/+1) der
  // aktuellen Kachel und der beiden folgenden zu EINEM weichen Wert je Kachel - eine
  // kurze Kurve zwischen zwei Geraden zieht die Linie also nur teilweise nach innen
  // statt sie hart umzuschalten, und eine Schikane (links-rechts kurz hintereinander)
  // mittelt sich teilweise gegeneinander weg statt zweimal hart zu springen.
  //
  // BESTELLT (Nachtrag): "mach, dass sie schraeg ueber die Geraden geht, nicht dann von
  // jeder Schiene auf die naechste ein Sprung passiert." Der Mittelwert selbst stand
  // schon richtig da, wurde aber als FLACHES Plateau je Kachel aufgetragen - der Sprung
  // sass exakt an jeder Kachelgrenze. Jetzt ist jede Kachel eine eigene Rampe: sie
  // beginnt an ihrem eigenen Wert (drehMittel[t], "wo ich jetzt bin") und lauft bis zum
  // Kachelende linear auf den Wert der NAECHSTEN Kachel zu ("wohin ich als naechstes
  // muss") - am Kachelende, also am Anfang der naechsten, steht dadurch schon derselbe
  // Wert, mit dem die naechste Rampe beginnt. Keine zwei Kacheln behaupten an ihrer
  // gemeinsamen Grenze mehr zwei verschiedene Werte.
  function innenGemitteltLine(pts, nrm, o) {
    const n = pts.length;
    const tiles = o.tiles || [];
    const closed = o.closed !== false;
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const alpha = new Array(n).fill(0);
    if (!tiles.length) {
      const bahn = pts.map((p) => [p.x, p.y]);
      const prof = lapTimeOf(bahn, closed, o);
      return { alpha, limit, span: 0, lapTime: prof.time, startLapTime: prof.time,
               v: prof.v, gain: 0, apex: [], par: [], evals: 0, accepted: 0 };
    }
    const tCount = tiles.length;
    const tab = trackKachelTabelle(pts, tCount);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    // Am offenen Streckenende (nicht closed) wird nicht ueber das Ende hinaus gemittelt -
    // die letzten Kacheln mitteln also ueber weniger als drei, statt faelschlich mit der
    // ersten Kachel der Strecke weiterzurechnen.
    const drehMittel = tiles.map((t, i) => {
      let summe = 0, zahl = 0;
      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        if (!closed && idx >= tCount) break;
        summe += kurvenDrehung(tiles[closed ? idx % tCount : idx].type);
        zahl++;
      }
      return zahl ? summe / zahl : 0;
    });
    for (let t = 0; t < tCount; t++) {
      const m = tab.zahl[t];
      const hatNaechste = closed || t + 1 < tCount;
      const ziel = hatNaechste ? drehMittel[(t + 1) % tCount] : drehMittel[t];
      for (let d = 0; d < m; d++) {
        // Anteil nach INDEX und nicht nach Weglaenge: anders als bei
        // lineGeradenPlan()/lineGeradenAnwenden() (fuer die Geraden ZWISCHEN zwei
        // Kurven bei dreiStufenLine/aussenInnenLine) hat hier JEDE einzelne Kachel
        // ihren eigenen, bedeutungsvollen Zielwert - eine Weglaengen-Gewichtung ueber
        // mehrere Kacheln hinweg wuerde diese einzelnen Ziele wieder verschlucken.
        const frac = m > 0 ? d / m : 0;
        const wert = drehMittel[t] + (ziel - drehMittel[t]) * frac;
        alpha[at(tab.start[t] + d)] = -wert * SPUR_VOLL * limit;
      }
    }
    const bahn = pts.map((p, i) => [p.x + nrm[i].x * alpha[i], p.y + nrm[i].y * alpha[i]]);
    const prof = lapTimeOf(bahn, closed, o);
    return { alpha, limit, span: Math.max.apply(null, alpha.map(Math.abs)),
             lapTime: prof.time, startLapTime: prof.time, v: prof.v, gain: 0,
             apex: [], par: [], evals: 0, accepted: 0 };
  }

  // ---------------------------------------------------------------- Modellwahl
  //
  // 'curvature' ist das bisherige Modell, minimale Kruemmung, also der groesste moegliche
  // Radius. 'laptime' minimiert die Rundenzeit ueber ein Geschwindigkeitsprofil.
  //
  // Was gemessen ist und was nicht, damit die Wahl auf Zahlen steht und nicht auf einem
  // Versprechen:
  //
  //   Gemessen: 'laptime' ist im eigenen Mass auf jedem geprueften Layout schneller, 1,2 bis
  //   7,8 Prozent (SR6, SG2R2G2R2, SGR2GR2GRG, SHG4R4LG, SJG4L4RG). Kosten 15 bis 55 ms.
  //
  //   NICHT belegt: dass der Scheitel dabei spaeter liegt. Ueber zwoelf Kurvenzuege
  //   verschiebt er sich im Mittel um +0,045 der Kurvenlaenge, zwei spaeter und zwei
  //   frueher - das ist kein Effekt. Der Grund ist die Groesse der Bahn: bei 25 cm Breite
  //   und 43 cm Kachellaenge liegt die Linie fast ueber die ganze Kurve am Rand, es ist
  //   also kaum Platz, einen Scheitel zu verschieben. Der Zeitgewinn ist echt, kommt aber
  //   nicht aus dem Mechanismus der Lehrbuchbilder.
  //
  //   Und beides sind MODELLZAHLEN. Ob die Linie auf dem Teppich schneller ist, sagt nur die
  //   Rundenzeit gegen die Abgaenge - dafuer ist der Schalter da.
  // RUNDENZEIT IST DIE VORGABE, und das ist gemessen entschieden:
  //
  //   Kruemmung      Kurvenspanne 0,018 des Lenkbereichs - die Linie liegt ueber die GANZE
  //                  Kurve am Rand. Kein Scheitel, also keine Linie, sondern ein Versatz.
  //   Rundenzeit     Kurvenspanne 0,144, und nach dem Selbsttest messbar schneller.
  //
  // Das Kruemmungsmodell bleibt waehlbar: es ist das Lehrbuchverfahren und braucht keine
  // Annahmen ueber Quer-, Zug- und Bremsbeschleunigung. Auf DIESER Bahnbreite (25 cm) und
  // Kachellaenge (43 cm) hat es aber keinen Platz fuer einen Scheitel, und das steht im
  // Kommentar darueber schon.
  // ---- 3-STUFIG IST JETZT DIE VORGABE ---------------------------------------------
  //
  // Vom Nutzer gesetzt, und der Grund ist gemessen (siehe dreiStufenLine): die drei
  // optimierenden Modelle erzeugen einen Befehl, der SCHWINGT - Kachelspanne 130 Byte bei
  // einem Mittelwert von 41. Ein Auto auf einer Schiene folgt so etwas nicht; was es bewegt,
  // ist ein gehaltener Befehl. Die 3-Stufen-Linie haelt, gemessen Kachelmittelwerte von 80
  // bis 93.
  //
  // Die drei anderen bleiben waehlbar - sie sind als OPTIMIERUNG richtig und zeigen, wo eine
  // schnellste Linie laege. Sie sind nur nicht das, was dieses Fahrzeug fahren kann.
  //
  // ---- LUUKE-LINIE IST DIE VORGABE ------------------------------------------------------
  //
  // v0.7.57 stellte auf "Innen (gemittelt)" um ("ideallinie standard: innen"). GEMELDET
  // danach: die Ghosts "sind tuer an tuer gefahren" - innen3 kommt nie auf die Aussenseite
  // (siehe dort), alle Ghosts draengen sich also auf dieselbe Bahnhaelfte. Und: "Luuke-
  // Modus ist gut". Zurueck auf Luuke - Innen bleibt waehlbar.
  // v1.0.15 BESTELLT: "Mach die neue Ideallinie zum Default." Bis die Suche fertig ist (wenige
  // Sekunden), faehrt simulatorLinie() die Luuke-Linie.
  // v1.3.127 BESTELLT: "Innen (gemittelt) als Vorgabe, mit 90 % Raum zum Aussenkantenrand."
  let lineModel = 'innen3';

  // Die gueltigen Modellnamen an EINER Stelle. Vorher stand die Liste als zwei
  // Vergleiche in setLineModel und ein weiteres Mal als Bedingung in buildLine - beim
  // dritten Modell waeren das drei Orte fuer eine Liste gewesen.
  // 'dreistufig' ist KEINE Optimierung und steht deshalb am Ende: die drei davor suchen
  // ein Optimum, dieses folgt einer Vorschrift. Die Begruendung steht bei dreiStufenLine().
  const LINE_MODELLE = ['curvature', 'laptime', 'lateapex', 'dreistufig', 'mitte', 'innen3',
                        'aussenin', 'luuke', 'simulator', 'neon4'];

  function setLineModel(m) {
    if (LINE_MODELLE.indexOf(m) < 0) return;
    lineModel = m;
  }
  function getLineModel() { return lineModel; }

  // ---- KURVENAUSGANG OEFFNEN ---------------------------------------------------------
  //
  // GEMELDET: "nach der Haarnadelkurve sollten die Autos sich nach aussen tragen lassen und
  // nicht ganz innen wieder losbeschleunigen."
  //
  // NACHGEMESSEN an SHG4HG3 (geschlossen, zwei Haarnadeln), alpha in Anteilen des Deckels,
  // negativ heisst innen:
  //
  //     Haarnadel     -0,75 -0,98 -1,00 -1,00 -1,00 -1,00
  //     Gerade danach -0,90 -0,84 -0,78 -0,70 -0,65 -0,60
  //     dann          -0,54 ... -0,37  und dort bleibt sie
  //
  // Die Linie kommt also NIE auf die Aussenseite. Das ist keine Fehlfunktion der
  // Kruemmungsminimierung, sondern ihre Eigenschaft: sie sucht den kuerzesten glatten Weg,
  // und bei zwei gleichsinnigen Kurven auf 25 cm Bahnbreite liegt der innen. Ein Fahrer
  // faehrt trotzdem weit heraus, weil er BESCHLEUNIGT und dafuer Breite braucht - das ist
  // eine Laengsgroesse, und die kennt der Glaetter nicht.
  //
  // WARUM ALS NACHLAUF UND NICHT IN DER RELAXATION: es gab schon einmal zwei Versuche, das
  // in die Relaxation zu ziehen, und beide sind gescheitert - der Kommentar bei idealLine()
  // haelt sie fest. Der zweite gab eine Zielvorgabe auf der Geraden und erzeugte damit ein
  // S: raus am Ausgang, zurueck zur Mitte, wieder raus. Eine Feder auf ein festes Ziel
  // DECKELT ausserdem den Ausschlag, den der Glaetter sonst weiter treiben wuerde. Deshalb
  // hier: der Glaetter laeuft unveraendert, und danach wird nur der Ausgang geoeffnet.
  //
  // DIE FORM IST GEWAEHLT, nicht abgeleitet - deshalb der Regler daneben. Was gemessen ist:
  // wo der Scheitel liegt (dort ist die Kruemmung der Linie am groessten) und wie lang eine
  // Kachel ist. Die Oeffnung laeuft vom Scheitel ueber eine Kachellaenge aus.
  // 0,8 UND NICHT MEHR 0,5, weil der Regler jetzt eine LAGE angibt und keinen Zuschlag:
  // "am Kurvenein- und -ausgang so viel Prozent des Weges zum Aussenrand". Bei 0,5 stand die
  // Linie hinter einer Haarnadel gemessen noch bei -0,10 des Deckels, also auf der
  // Innenseite - bestellt war "von aussen anfahren und aussen verlassen". Mit 0,8 liegt sie
  // dort bei +0,02 und die Anfahrt bei +0,09.
  // 0 statt 0,8 - vom Nutzer gesetzt. Und es passt zur 3-Stufen-Linie: die Kurvenoeffnung
  // ist eine Schranke auf den Ein- und Ausgangspunkten, die 3-Stufen-Linie setzt sie aber
  // ohnehin auf den Anschlag. Gemessen kostete die Oeffnung dem Rundenzeitmodell 4,9 bis
  // 5,3 Prozent Rundenzeit gegenueber der Mittellinie - sie kauft das AUSSEHEN einer
  // Ideallinie und keine Zeit.
  let lineExitStaerke = 0;
  function setLineExit(v) { lineExitStaerke = Math.max(0, Math.min(1, v || 0)); }
  function getLineExit() { return lineExitStaerke; }

  // Scheitel finden, KURVENAUSGANG finden, und von dort nach aussen blenden.
  //
  // BEIDE PUNKTE KOMMEN AUS DEM LAYOUT und nicht aus einer Kruemmungsschwelle. Eine Kurve
  // besteht aus einer oder mehreren aufeinanderfolgenden Kurvenkacheln - das steht in
  // tiles[i].type, und ihre Grenze ist eine Tatsache und keine Schaetzung. Der Scheitel ist
  // dann der Punkt groesster Linienkruemmung INNERHALB dieses Laufs, der Ausgang seine
  // letzte Kachelgrenze.
  //
  // ERSTER VERSUCH SUCHTE LOKALE MAXIMA MIT SCHWELLE `k > 0.3 * kMax`, und das ist an einem
  // Artefakt gescheitert: auf einer geschlossenen Runde faellt der letzte Abtastpunkt mit
  // dem ersten zusammen, und die Kruemmungsformel lieferte dort 0,6999 gegen 0,13 der
  // Haarnadeln. kMax war also der doppelte Punkt, die Schwelle lag bei 0,21, und keine
  // Haarnadel kam darueber - gemessen wurde GENAU EIN Scheitel gefunden, und der war das
  // Artefakt. Die Schranke in pathCurvature() behebt die Ursache; diese Verankerung macht
  // die Suche ausserdem unabhaengig davon.
  //
  // GEWAEHLT ist nur die Auslauflaenge nach dem Ausgang (eine Kachellaenge) und die Staerke.
  // Deshalb der Regler.
  const LINE_EXIT_AUSLAUF = TRACK_STEP;      // eine Kachellaenge, in Zeichnungseinheiten

  // ---- DIE VORGABESTRECKE -------------------------------------------------------------
  //
  // Bestellt: "Standard Streckenlayout fuer Simulation (wenn nichts eingetragen): Nimm das,
  // was ich dir geschrieben hatte." Dreizehn Kacheln, acht Rechtskurven, eine Linkskurve;
  // gemessen geschlossen mit 0,48 cm Luecke und 0 Grad Winkelfehler.
  //
  // HIER UND NICHT IN 90b-sim.js, obwohl die Simulation der Anlass war: die Linienvorschau
  // in den Ghost-Einstellungen braucht sie auch, und die steht in 90-ghosts.js - also VOR
  // der Simulationsdatei. Ein const in der gemeinsamen IIFE, das von einer frueheren Datei
  // gelesen wird, liegt in seiner temporalen Todeszone; an dieser Falle hat dieses Projekt
  // schon eine ganze IIFE verloren. 60-track.js liest niemand von weiter vorn.
  const TRACK_VORGABE_CODE = 'SR3GLR2GR2G2';

  function istKurvenTyp(t) {
    return t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.CURVE_RIGHT
        || t === TILE_TYPE.HAIRPIN || t === TILE_TYPE.HAIRPIN_LEFT;
  }

  function istHaarnadel(t) {
    return t === TILE_TYPE.HAIRPIN || t === TILE_TYPE.HAIRPIN_LEFT;
  }

  // Die Drehrichtung einer Kachel: +1 rechts, -1 links, 0 keine Kurve.
  function kurvenDrehung(t) {
    if (t === TILE_TYPE.CURVE_RIGHT || t === TILE_TYPE.HAIRPIN) return 1;
    if (t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.HAIRPIN_LEFT) return -1;
    return 0;
  }

  // Wie weit eine Kurve geoeffnet wird, als Anteil der Staerke. GEWAEHLT, und der Grund ist
  // die Bahnbreite: eine 60-Grad-Kurve laesst sich mit 25 cm Breite noch rund fahren, eine
  // Haarnadel nicht - dort ist der Unterschied zwischen aussen und innen der ganze Radius.
  // Gemeldet: "nach der Haarnadelkurve sollten die Autos sich nach aussen tragen lassen",
  // und in derselben Nachricht "Haarnadel von aussen anfahren und aussen verlassen".
  const LINE_OEFFNUNG_HAARNADEL = 1.0;
  const LINE_OEFFNUNG_KURVE = 0.6;

  // Die Kurvenlaeufe eines Layouts: zusammenhaengende Ketten von Kurvenkacheln, ueber das
  // Rundenende hinweg zusammengefasst, wenn die Runde geschlossen ist.
  function lineKurvenLaeufe(tiles, closed) {
    const n = tiles.length;
    const laeufe = [];
    let i = 0;
    while (i < n) {
      const d = kurvenDrehung(tiles[i].type);
      if (!d) { i++; continue; }
      let j = i;
      // ---- NUR GLEICHSINNIGE KACHELN, und das ist eine Berichtigung ------------------
      //
      // Hier stand `istKurvenTyp(tiles[j + 1].type)` ohne Ruecksicht auf die Richtung. Damit
      // wurde aus einer Schikane EINE Kurve: auf SR3GLR2GR2G2 verschmolzen die Kacheln
      // 5 (links) und 6-7 (rechts) zu einem Zug, und das Layout hat dann drei Kurven statt
      // vier. Gefunden hat es das dritte Linienmodell, weil es je Kurve einen Scheitel
      // vergibt und deshalb ZAEHLT - die Oeffnung davor nahm ihr Vorzeichen aus dem
      // Scheitel und funktionierte mit dem falschen Zug halbwegs weiter, also fiel es nicht
      // auf.
      //
      // Eine Links-Rechts-Kombination ist zwei Kurven mit zwei Scheiteln. Dass zwischen
      // ihnen keine Gerade liegt, macht sie nicht zu einer.
      while (j + 1 < n && kurvenDrehung(tiles[j + 1].type) === d) j++;
      laeufe.push({ von: i, bis: j, dreht: d });
      i = j + 1;
    }
    // Ueber die Naht: laeuft die Kette am Ende weiter und beginnt am Anfang wieder, ist es
    // EINE Kurve - aber nur bei GLEICHER Drehrichtung, aus demselben Grund wie oben. Ohne
    // das bekaeme eine Kurve, die auf der Start/Ziel-Kachel liegt, zwei Scheitel und zwei
    // Ausgaenge.
    if (closed && laeufe.length > 1) {
      const erst = laeufe[0], letzt = laeufe[laeufe.length - 1];
      if (erst.von === 0 && letzt.bis === n - 1 && erst.dreht === letzt.dreht) {
        letzt.bis = erst.bis + n;      // ueber die Naht hinaus zaehlen
        laeufe.shift();
      }
    }
    return laeufe;
  }

  // ---- AUF EINER GERADEN WIRD NICHT GELENKT ------------------------------------------
  //
  // GEMELDET: "In den aktuellen Ideallinien sind diese komischen Kurven - selbst bei einer
  // Gerade sagst du dem Auto, es solle eine Kurve fahren. Mach ausserdem, dass bei einer
  // oder mehreren Geraden zwischen zwei Kurven bezueglich der Querlage der Ausgangspunkt der
  // einen mit dem Eingangspunkt der anderen verbunden wird (auf der Zielgeraden fahren alle
  // Autos nach ganz rechts). Das macht keinen Sinn."
  //
  // NACHGEMESSEN an SR3GLR2GR2G2, alpha auf den Deckel normiert:
  //
  //   Kruemmung   Zielgerade: +0,38 -> -0,83, dann -0,81 bis -0,83 die GANZE letzte Kachel.
  //               Auf Geraden 10 Vorzeichenwechsel der zweiten Differenz, groesste 1,16.
  //   Rundenzeit  16 Wechsel, groesste 0,557.
  //
  // Beides ist derselbe Befund: die Glaetter behandeln alpha als freie Funktion des Ortes
  // und haben keinen Begriff von "hier ist gerade". Die Kruemmungsminimierung darf auf einer
  // Geraden alles tun, was den Radius der GESAMTLINIE nicht verschlechtert, und die
  // oertliche Suche findet dort Zeitgewinne im Mikrometerbereich - beides ergibt Ausschlaege,
  // die ein Fahrer nie fahren wuerde und ein Lenkservo als Ruck ausfuehrt.
  //
  // DIE REGEL IST GEOMETRIE UND KEINE ABSTIMMUNG: auf einer Geraden ist der kuerzeste Weg
  // zwischen zwei Querlagen die Verbindungslinie. Sie wird nach WEGLAENGE interpoliert und
  // nicht nach Punktzahl - die Punkte liegen ungleich dicht (gemessen 14 je Gerade, 49 je
  // Haarnadel), und eine Interpolation nach Index waere auf einer Kachelgrenze knickig.
  //
  // DIE ANKER SIND DIE KURVENWERTE an den Kachelgrenzen. Seit v0.5.43 wird diese Funktion
  // INNERHALB von formLine() gerufen, also fuer jede Kandidatenlinie der Suche: die Geraden
  // sind damit nicht mehr ein Nachlauf, sondern Teil dessen, was bewertet wird.
  // ---- IN PLAN UND ANWENDUNG GETEILT, und das ist eine Messung wert ------------------
  //
  // Diese Verbindung laeuft INNERHALB der Optimierung, also einmal je Kandidatenlinie -
  // gemessen 683 Mal auf einer 33-Kachel-Strecke. Sie rechnete dabei jedes Mal dieselbe
  // Geometrie neu: die Kurvenlaeufe, die Kacheltabelle ueber alle Abtastpunkte, die Grenzen
  // je Lauf und die Weglaengen der Geradenstuecke. Nichts davon haengt an alpha.
  //
  // Gemessen kostete ein Editor-Neuaufbau auf 33 Kacheln 549 ms, und der Editor rechnet ihn
  // bei JEDEM Klick auf eine Kachel. Der Plan wird deshalb einmal gebaut und dann nur noch
  // angewandt - dieselbe Linie, weniger Arbeit.
  function lineGeradenPlan(pts, closed, tiles) {
    const n = pts.length;
    if (!tiles || !tiles.length || n < 4) return null;
    const laeufe = lineKurvenLaeufe(tiles, closed);
    if (!laeufe.length) return null;          // keine Kurve, kein Anker
    const tab = trackKachelTabelle(pts, tiles.length);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    // Die Abtastpunkte eines Kurvenlaufs, ueber die Naht hinweg - dieselbe Rechnung wie in
    // lateApexZug(), und sie steht hier ein zweites Mal, weil beide Funktionen sonst ein
    // Datenpaket austauschen muessten, das nur aus zwei Zahlen je Lauf besteht.
    const grenzen = laeufe.map((lauf) => {
      let erst = null, letzt = null;
      for (let kk = lauf.von; kk <= lauf.bis; kk++) {
        const t = ((kk % tiles.length) + tiles.length) % tiles.length;
        for (let d = 0; d < tab.zahl[t]; d++) {
          const i = at(tab.start[t] + d);
          if (erst === null) erst = i;
          letzt = i;
        }
      }
      return { ein: erst, aus: letzt };
    }).filter((g) => g.ein !== null);
    if (!grenzen.length) return null;
    const abst = (i, j) => Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
    // Je Paar aufeinanderfolgender Kurven das Stueck dazwischen. Bei einer geschlossenen
    // Runde auch das Paar (letzte, erste) - sonst bliebe genau die Zielgerade uebrig, und
    // die ist der gemeldete Fall.
    const paare = [];
    for (let g = 0; g + 1 < grenzen.length; g++) {
      paare.push([grenzen[g].aus, grenzen[g + 1].ein]);
    }
    if (closed) paare.push([grenzen[grenzen.length - 1].aus, grenzen[0].ein]);
    const stuecke = [];
    for (const [von, bis] of paare) {
      const weg = [0];
      const idx = [];
      let i = von, sicher = 0;
      while (sicher++ <= n) {
        const j = at(i + 1);
        if (j === bis) break;
        idx.push(j);
        weg.push(weg[weg.length - 1] + abst(i, j));
        i = j;
      }
      if (!idx.length) continue;                 // Kurven stossen direkt aneinander
      const gesamt = weg[weg.length - 1] + abst(i, bis);
      if (!(gesamt > 1e-9)) continue;
      // Der Anteil je Punkt, fertig gerechnet. Danach ist die Anwendung eine Multiplikation.
      stuecke.push({ von, bis, idx, f: idx.map((unused, q) => weg[q + 1] / gesamt) });
    }
    return stuecke.length ? stuecke : null;
  }

  // Anwenden, AN DER STELLE und ohne Kopie: der Aufrufer in formLine() baut alpha ohnehin je
  // Auswertung neu, und eine Kopie je Auswertung war messbar - 683 Mal ein Array von 463
  // Zahlen.
  function lineGeradenAnwenden(alpha, plan) {
    if (!plan) return alpha;
    for (const st of plan) {
      const a0 = alpha[st.von], d = alpha[st.bis] - a0;
      for (let q = 0; q < st.idx.length; q++) alpha[st.idx[q]] = a0 + d * st.f[q];
    }
    return alpha;
  }

  // Die alte Signatur bleibt fuer Aufrufer, die keinen Plan halten - sie kopiert, damit sie
  // das Eingabearray nicht veraendert.
  function lineGeradenVerbinden(alpha, pts, closed, tiles) {
    const plan = lineGeradenPlan(pts, closed, tiles);
    return plan ? lineGeradenAnwenden(alpha.slice(), plan) : alpha;
  }

  // ======================= LUUKE-LINIE ================================================
  //
  // BESTELLT: eigener, von Hand vorgegebener Ideallinien-Modus, aus sechs
  // Beispiel-Streckenverlaeufen mit Querlage-Ankern hergeleitet (-100 = ganz links,
  // +100 = ganz rechts, 0 = Mitte - dieselbe Skala, in der die Beispiele geliefert
  // wurden). Fuenf der sechs Beispiele sind verlaesslich (eines, SR3L3, passte nicht zur
  // eigenen Kachelzahl und ist auf Anweisung fallengelassen):
  //
  //   SGR3G      0, -50, -100, 100, -50, 100
  //   SRLG       0, 100, 0, -100
  //   SGHG       0, -50, -75, 0
  //   SR2GL2G    0, -100, 100, 0, 100, -100, 100
  //   SR2G2RG2   0, -100, 100, -100, -100, 100, 0, -100
  //
  // DIE FUEHRENDE 0 JE ZEILE IST DIE STARTKACHEL - in allen fuenf Beispielen zufaellig 0,
  // aber NICHT als eigene Vorgabe zu lesen (siehe Punkt 7 unten: ihr Anker wird
  // inzwischen berechnet, nicht mehr aus den Beispielen abgeschrieben).
  //
  // DIE REGEL, tileweise hergeleitet und gegen alle 34 Zahlen der fuenf Beispiele
  // geprueft (31 von 34 treffen exakt, zwei Ausreisser bleiben offen - siehe unten):
  //
  //   1. KURVENLAEUFE (lineKurvenLaeufe(), schon vorhanden fuer dreiStufenLine): der
  //      Scheitel sitzt auf Lauf-Position min(1, Lauflaenge-1) - bei Laenge 1 die einzige
  //      Kachel, bei Laenge 2 die zweite, bei Laenge 3 die MITTLERE (nicht die letzte).
  //   2. Scheitel: volles Innen (=Kurvenrichtung), Betrag 100 - AUCH bei Schaerfeklasse 2
  //      (Haarnadel/Enge). Stand hier frueher als Ausnahme bei -75 * Richtung (Aussen,
  //      nur 75), belegt an einem einzelnen Beispiel (SGHG) und als offene Frage markiert
  //      ("Vorzeichen-Dreher oder bewusstes Aussenfahren?"). BESTELLT (Antwort): "in
  //      haarnadel weiter innen" - kein bewusstes Aussenfahren, die Ausnahme ist
  //      aufgehoben. Den kurzen Aussen-Touch am Einstieg einer Haarnadel bildet seither
  //      luukeLinie() selbst ab (eigenes Drei-Phasen-Profil je Kachel statt der
  //      allgemeinen Zwei-Halbrampen-Form, siehe dort), nicht mehr der Anker selbst.
  //   3. Erste Kachel eines Laufs (wenn nicht Scheitel): volles Aussen, Betrag 100 (bzw.
  //      50 bei Schaerfeklasse 0, den weiten Kurven - keine Beispiele dafuer, aus der
  //      Schaerfeklasse selbst hergeleitet: halbe Wirkung fuer ein Drittel der
  //      Querbeschleunigung).
  //   4. Kacheln NACH dem Scheitel, noch im selben Lauf: halbes Aussen (Betrag 50) - nur
  //      mit einem Beleg (SGR3G, Laufl. 3) geprueft, fuer laengere Laeufe unbestaetigt.
  //   5. EIN LAUF DER LAENGE 1, UNMITTELBAR (ohne Gerade dazwischen) einem gegensinnigen
  //      Lauf folgend, ist "gedaempft": seine einzige Kachel wird 0 statt des Scheitels,
  //      und der volle Scheitelwert wandert auf die naechste Kachel weiter, WENN diese
  //      eine einfache Gerade ist (seit v1.2.32 auch Start/Ziel, keine weitere Kurve) - belegt an
  //      SRLG (R triftt L ohne Puffer: R selbst bleibt bei +100, L wird zu 0, die
  //      folgende Gerade traegt den vollen Linksscheitel -100). Nur ein Beleg, als
  //      Sonderfall uebernommen.
  //   6. GERADEN (nicht die Startkachel, siehe Punkt 7): siehe luukeGeradenWert() - weder
  //      reine Interpolation noch symmetrischer Zerfall passten auf die Daten, sondern
  //      ein Blick nach vorn UND zurueck:
  //        - Unmittelbar NACH der Startkachel: halbes Aussen Richtung naechstem Lauf,
  //          aber nur, wenn dieser genau eine Kachel entfernt ist (SGR3G, SGHG).
  //        - Unmittelbar nach dem Verlassen eines Laufs: volles Aussen Richtung des
  //          naechsten Laufs, aber NUR wenn dieser hoechstens zwei Kacheln entfernt ist
  //          UND gleichsinnig zum gerade verlassenen Lauf dreht (SR2G2RG2, beide Luecken)
  //          - sonst 0 (Ruecksprung zur Mitte, SGHG/SR2GL2G/SR2G2RG2).
  //   7. DIE STARTKACHEL selbst steht NICHT fest auf 0 (anders als in den fuenf
  //      Beispielen, wo sie es zufaellig immer war). BESTELLT (Korrektur, nachdem Punkt
  //      6 oben schon stand): "nicht bei Start immer in der Mitte, sondern so, dass man
  //      von der Schiene davor und danach moeglichst wenig lenken muss." Ihr Anker ist
  //      deshalb der MITTELWERT der beiden Nachbarkacheln (davor und danach je einmal um
  //      die Naht herum) - das teilt die noetige Lenkbewegung gleichmaessig auf beide
  //      Rampen auf, statt zusaetzlich ueber die Mitte zu erzwingen. Berechnet NACH allen
  //      anderen Ankern; siehe der Kommentar an der Berechnung selbst, warum das keine
  //      Ringabhaengigkeit ist.
  //      v1.2.32 ABGELOEST: Start/Ziel ist eine Gerade und bekommt die Geradenregel (Punkt 6);
  //      der Mittelwert liess sie hinter einem Scheitel innen stehen. Begruendung und Zahlen
  //      an der Berechnung in luukeLinieAnker().
  //
  //   ZWEI OFFENE RESTFRAGEN, nicht stillschweigend festgelegt (an Luuke zurueckspielen):
  //     - SGR3G und SR2GL2G haben je EINE Gerade unmittelbar vor der Startkachel (nach
  //       dem Verlassen eines Laufs, gleichsinnig zum naechsten Lauf ueber die Naht
  //       hinweg), deren Wert (+100 in beiden Faellen) die Geraden-Regel (Punkt 6) nicht
  //       erklaert - sie wuerde 0 vorhersagen (Ruecksprung zur Mitte). Beide Belege zeigen
  //       ausgerechnet +100, nicht irgendeinen Wert - zu konsistent fuer reines Rauschen,
  //       aber ohne erklaerenden Mechanismus. Vorschlag: 0 lassen (die haeufigere,
  //       bestaetigte Regel), beide Faelle als offene Frage vermerkt. Punkt 7 (Startkachel
  //       nicht mehr fest auf 0) aendert daran nichts: die Restfrage betrifft die Gerade
  //       VOR der Startkachel, nicht die Startkachel selbst.
  //     - Der Haarnadel-Scheitel (-75, Punkt 2 oben) koennte ebenso gut ein
  //       Vorzeichendreher beim Eintippen sein (+75 waere das erwartete Vorzeichen).
  //       Uebernommen wie geliefert, mit derselben Markierung.
  //
  // NEUER RICHTUNGS-HELFER FUER WEITE/KLEINE KURVEN: kurvenDrehung() liefert fuer sie
  // bewusst 0 (siehe dort) - eine echte Luecke, aber dreistufig/innen3/aussenin haengen
  // an genau dieser 0, also wird kurvenDrehung() selbst NICHT angefasst. luukeDrehung()
  // ist ein PARALLELER Helfer, nur fuer dieses Modell.
  function luukeDrehung(t) {
    if (t === TILE_TYPE.CURVE_RIGHT || t === TILE_TYPE.HAIRPIN
        || t === TILE_TYPE.WEIT_RIGHT || t === TILE_TYPE.KLEIN_RIGHT) return 1;
    if (t === TILE_TYPE.CURVE_LEFT || t === TILE_TYPE.HAIRPIN_LEFT
        || t === TILE_TYPE.WEIT_LEFT || t === TILE_TYPE.KLEIN_LEFT) return -1;
    return 0;
  }

  // Kurvenlaeufe wie lineKurvenLaeufe(), nur mit luukeDrehung() statt kurvenDrehung() -
  // sonst wuerden weite/kleine Kurven hier gar nicht erst als Lauf gezaehlt.
  function luukeLaeufe(tiles, closed) {
    const n = tiles.length;
    const laeufe = [];
    let i = 0;
    while (i < n) {
      const d = luukeDrehung(tiles[i].type);
      if (!d) { i++; continue; }
      let j = i;
      while (j + 1 < n && luukeDrehung(tiles[j + 1].type) === d) j++;
      laeufe.push({ von: i, bis: j, dreht: d });
      i = j + 1;
    }
    if (closed && laeufe.length > 1) {
      const erst = laeufe[0], letzt = laeufe[laeufe.length - 1];
      if (erst.von === 0 && letzt.bis === n - 1 && erst.dreht === letzt.dreht) {
        letzt.bis = erst.bis + n;
        laeufe.shift();
      }
    }
    return laeufe;
  }

  // 100 fuer Schaerfeklasse 1 und 2 (Standard-/Kleinkurve, Haarnadel/Enge), 50 fuer
  // Klasse 0 (Weitkurve) - hergeleitet aus der Querbeschleunigung (ein Drittel des
  // Radius bei gleichem Tempo), nicht aus einem Beispiel: keine der fuenf Vorlagen
  // enthaelt eine Weitkurve.
  function luukeBase(tightness) { return tightness === 0 ? 50 : 100; }

  // Geraden - seit v1.2.32 AUCH die Startkachel (siehe Punkt 7 oben) - siehe Punkt 6 oben.
  //
  // startWert: der Anker der Startkachel unmittelbar davor (nur fuer die Kachel nach Start/Ziel).
  // Die Halbregel "unmittelbar nach der Startkachel" stammt aus Luukes Beispielen, in denen die
  // Startkachel auf 0 stand - sie ist die Rampe von dieser Mitte zur naechsten Kurve. Sie gilt
  // deshalb nur noch, wenn die Startkachel tatsaechlich in der Mitte steht; steht sie (als
  // gewoehnliche Gerade) schon aussen, faehrt die Kachel danach wie jede andere Gerade weiter,
  // statt auf halbem Weg zur Mitte zurueckzufallen.
  function luukeGeradenWert(i, tiles, runOf, closed, at, startWert) {
    const n = tiles.length;
    const justAfterS = (closed || i > 0) && tiles[at(i - 1)].type === TILE_TYPE.START
      && tiles[at(i)].type !== TILE_TYPE.START && !startWert;
    let prevRun = null;
    for (let back = 1; back <= n; back++) {
      if (!closed && i - back < 0) break;
      const idx = at(i - back);
      if (runOf[idx]) { prevRun = runOf[idx]; break; }
    }
    let nextRun = null, dist = null;
    for (let fwd = 1; fwd <= n; fwd++) {
      if (!closed && i + fwd >= n) break;
      const idx = at(i + fwd);
      if (runOf[idx]) { nextRun = runOf[idx]; dist = fwd; break; }
    }
    if (justAfterS) {
      if (nextRun && dist === 1) {
        const tight = tileTightness(tiles[at(nextRun.von)].type);
        return -0.5 * luukeBase(tight) * nextRun.dreht;
      }
      return 0;
    }
    if (nextRun && prevRun && dist <= 2 && nextRun.dreht === prevRun.dreht) {
      const tight = tileTightness(tiles[at(nextRun.von)].type);
      return -luukeBase(tight) * nextRun.dreht;
    }
    return 0;
  }

  // Die Querlage-Anker je Kachel, auf der -100..100-Skala der Beispiele (noch keine
  // alpha-Werte - das macht luukeLinie() daraus, mit der Vorzeichenumkehr und der
  // Fahrgrenze).
  function luukeLinieAnker(tiles, closed) {
    const n = tiles.length;
    const anker = new Array(n).fill(0);
    if (!n) return anker;
    const at = (i) => ((i % n) + n) % n;
    const laeufe = luukeLaeufe(tiles, closed);
    const runOf = new Array(n).fill(null);
    laeufe.forEach((lauf) => {
      for (let p = lauf.von; p <= lauf.bis; p++) runOf[at(p)] = lauf;
    });

    const override = new Map();
    laeufe.forEach((lauf) => {
      const len = lauf.bis - lauf.von + 1;
      const d = lauf.dreht;
      const tight = tileTightness(tiles[at(lauf.von)].type);
      const base = luukeBase(tight);
      const apexPos = Math.min(1, len - 1);
      // Unmittelbar (ohne Puffer) einem gegensinnigen Lauf folgend? Siehe Punkt 5 oben.
      let vor = null;
      for (const other of laeufe) {
        if (other !== lauf && at(other.bis + 1) === at(lauf.von)) { vor = other; break; }
      }
      const gedaempft = len === 1 && vor && vor.dreht === -d;
      for (let p = 0; p < len; p++) {
        const idx = at(lauf.von + p);
        let wert;
        // HAARNADEL-SCHEITEL: FRUEHERE SONDERREGEL AUFGEGEBEN. Stand bisher bei -75 * d
        // (AUSSEN statt innen, nur 75 statt 100) - der einzige Beleg dafuer war ein
        // einzelnes Beispiel (SGHG), als offene Frage an Luuke dokumentiert ("entweder
        // Haarnadeln werden bewusst zur Aussenseite hin gefahren, oder es ist ein
        // Vorzeichen-Dreher"). BESTELLT (Antwort, diese Runde): "in haarnadel weiter
        // innen (am anfang kurz aussen, danach sofort nach innen)" - die Frage ist damit
        // beantwortet: Vorzeichen-Dreher, kein bewusstes Aussenfahren. Der Scheitel folgt
        // jetzt derselben allgemeinen Regel wie jede andere Kurve (Betrag 100, volles
        // Innen); den kurzen Aussen-Touch am Anfang bildet stattdessen luukeLinie() selbst
        // ab (das Drei-Phasen-Profil dort, siehe die Begruendung an ihrer eigenen Stelle).
        if (p === apexPos) wert = base * d;
        else if (p === 0) wert = -base * d;
        else {
          // NACH DEM SCHEITEL: BESTELLT (Korrektur), an einem Lauf von vier Rechtskurven
          // beobachtet - "sollte das Auto erst ab der letzten oder vorletzten Kurve nach
          // aussen driften, um herauszubeschleunigen." Die alte Fassung liess JEDE Kachel
          // nach dem Scheitel sofort auf halbes Aussen fallen (-0,5*base*d) - das war nur
          // an einem LAUF DER LAENGE 3 belegt (SGR3G), wo "sofort nach dem Scheitel" und
          // "die letzte Kachel des Laufs" dieselbe Kachel sind und sich nicht
          // unterscheiden liessen. Ab Lauflaenge 4 zeigt sich der Unterschied: die
          // Kacheln VOR den letzten beiden halten jetzt den Scheitel (volles Innen),
          // die vorletzte beginnt den Wechsel, und erst die letzte erreicht den
          // bestaetigten Wert -0,5*base*d. Nur die letzte Kachel ist an Daten (SGR3G)
          // belegt; die vorletzte (0,25*base*d) und "davor voll halten" sind eine
          // Erweiterung nach der obigen Beobachtung, keine zweite Messung.
          const distZumEnde = (len - 1) - p;
          if (distZumEnde >= 2) wert = base * d;
          else if (distZumEnde === 1) wert = 0.25 * base * d;
          else wert = -0.5 * base * d;
        }
        if (gedaempft && p === apexPos) {
          anker[idx] = 0;
          const naechsterIdx = at(lauf.bis + 1);
          // v1.2.32: Start/Ziel ist eine Gerade und traegt den Scheitel genauso weiter.
          if (!runOf[naechsterIdx]) {
            override.set(naechsterIdx, wert);
          }
        } else {
          anker[idx] = wert;
        }
      }
    });

    // ---- START/ZIEL IST EINE GERADE (v1.2.32) ------------------------------------------
    //
    // BESTELLT: "Pruefe, ob beim NPC-Verhalten klar ist, dass Start/Ziel eine Gerade ist [...] Ich habe
    // ausserdem das Gefuehl, dass die Autos dort tendenziell nicht ihre Querlage halten, sondern etwas
    // weiter innen fahren."
    //
    // Hier stand bis v1.2.31 eine eigene Regel fuer die Startkachel: der MITTELWERT ihrer beiden
    // Nachbarn (BESTELLT damals: "nicht bei Start immer in der Mitte, sondern so, dass man von der
    // Schiene davor und danach moeglichst wenig lenken muss"). Folgt Start/Ziel direkt auf einen
    // Kurvenlauf, dessen letzte Kachel der Scheitel ist (Lauflaenge 2), erbt sie damit den halben
    // Scheitel - eine gewoehnliche Gerade an derselben Stelle geht dagegen nach aussen. Gemessen auf
    // dem gleichseitigen Dreieck SR2GR2GR2, wo Start/Ziel und die zwei Geraden dieselbe Lage haben:
    //
    //                  Start/Ziel                   Gerade nach R2 (beide)
    //     v1.2.31      0,00 [-0,99 .. +0,99]        -0,85 [-1,00 .. -0,03]    (Befehl, + = rechts = innen)
    //     v1.2.32      wie die Gerade               -0,85
    //
    // Also 0,85 Bahnhaelften weiter innen, genau die Beobachtung. Jetzt laeuft die Startkachel durch
    // dieselbe Geradenregel (luukeGeradenWert) wie jede Gerade, in einem ersten Durchgang, damit die
    // Kachel danach den Anker der Startkachel kennt (siehe startWert dort). Die alte Absicht bleibt
    // erfuellt: die Geradenregel ist an beiden Nachbarn ausgerichtet und zwingt nicht ueber die Mitte.
    // Mehrere Startkacheln (Sektoren) werden alle so behandelt.
    const istStart = (i) => tiles[i].type === TILE_TYPE.START;
    for (let i = 0; i < n; i++) {
      if (runOf[i] || !istStart(i)) continue;
      anker[i] = override.has(i) ? override.get(i) : luukeGeradenWert(i, tiles, runOf, closed, at);
    }
    for (let i = 0; i < n; i++) {
      if (runOf[i] || istStart(i)) continue;
      if (override.has(i)) { anker[i] = override.get(i); continue; }
      const vor = at(i - 1);
      const startWert = ((closed || i > 0) && istStart(vor)) ? anker[vor] : 0;
      anker[i] = luukeGeradenWert(i, tiles, runOf, closed, at, startWert);
    }
    return anker;
  }

  // Anker -> alpha: dieselbe Vorzeichenabbildung wie innenGemitteltLine() (alpha = -wert
  // * limit, hier auf die -100..100-Skala bezogen statt auf SPUR_VOLL).
  //
  // DER ANKER GILT AN DER KACHELMITTE, nicht am Kachelanfang - BESTELLT (Korrektur,
  // Bild einer Haarnadel mit einem Buckel am Innenrand): die vorige Fassung rampte von
  // "diese Kachel" (bei Abtastpunkt 0) zu "naechste Kachel" (beim ERSTEN Punkt der
  // naechsten Kachel) UEBER DIE GANZE Kachel hinweg - der eigentliche Kachelwert (z. B.
  // der Scheitel einer Haarnadel) war damit nur fuer einen einzigen Abtastpunkt am
  // Kachelanfang wahr und danach sofort wieder auf dem Weg zum naechsten Wert. Bei einer
  // langen Kachel (eine Haarnadel hat 49 statt 14 Abtastpunkte) heisst das: der Scheitel
  // wird nie wirklich GEFAHREN, nur gestreift. Jetzt zwei Halbrampen je Kachel, von der
  // eigenen Mitte zu den GRENZEN (nicht zu den fremden Mitten) - der eigene Wert sitzt an
  // der Kachelmitte, jede Grenze zur Nachbarkachel am MITTELWERT der beiden angrenzenden
  // Kachelwerte.
  //
  // GEFUNDEN BEIM BAUEN, und zwar an einem echten Sprung, nicht nur einem Verdacht: eine
  // erste Fassung liess die zweite Haelfte einer Kachel bis zum vollen Wert der NAECHSTEN
  // Kachel rampen (und die erste Haelfte der naechsten Kachel wieder zurueck bis zum
  // vollen Wert DIESER Kachel) - an der gemeinsamen Grenze trafen sich damit zwei
  // GEGENSAETZLICHE Ziele (der Wert der jeweils ANDEREN Kachel) statt desselben Werts,
  // und alpha sprang dort um bis zu 194 % der gesamten Fahrgrenze in einem einzigen
  // Abtastschritt (gemessen an SR3GLR2GR2G2, Kachel 1/2: Sprung 16,75 bei einer Grenze
  // von 8,63). Der Bericht dazu: "die luuke linie ist nun voellig wirr". Jetzt endet jede
  // Halbrampe am MITTELWERT der eigenen und der Nachbarkachel - denselben Wert, den die
  // Nachbarkachel an IHRER Seite derselben Grenze auch ansteuert. SMOOTHSTEP (3u^2 - 2u^3)
  // je Halbrampe, Steigung null an Kachelmitte UND Kachelgrenze.
  function luukeLinie(pts, nrm, o) {
    const n = pts.length;
    const tiles = o.tiles || [];
    const closed = o.closed !== false;
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const alpha = new Array(n).fill(0);
    if (!tiles.length) {
      const bahn = pts.map((p) => [p.x, p.y]);
      const prof = lapTimeOf(bahn, closed, o);
      return { alpha, limit, span: 0, lapTime: prof.time, startLapTime: prof.time,
               v: prof.v, gain: 0, apex: [], par: [], evals: 0, accepted: 0 };
    }
    const tCount = tiles.length;
    const tab = trackKachelTabelle(pts, tCount);
    const anker = luukeLinieAnker(tiles, closed);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const smooth = (u) => u * u * (3 - 2 * u);
    let grenzeStart = 0;
    for (let t = 0; t < tCount; t++) {
      const m = tab.zahl[t];
      const hatVorherige = closed || t > 0;
      const hatNaechste = closed || t + 1 < tCount;
      const aVor = hatVorherige ? anker[(t - 1 + tCount) % tCount] : anker[t];
      const aHier = anker[t];
      const aNach = hatNaechste ? anker[(t + 1) % tCount] : anker[t];
      // Grenzwerte: der MITTELWERT zu jeder Nachbarkachel, nicht deren voller Wert -
      // dieselbe Zahl, die die Nachbarkachel an ihrer Seite derselben Grenze ansteuert.
      //
      // HAARNADEL: BESTELLT (Korrektur der vorigen Runde): "Haarnadel muss insgesamt enger
      // werden (mittig rein und raus und dazwischen so weit innen wie moeglich)." Jede
      // Grenze, an der eine Haarnadel liegt, sitzt deshalb auf der MITTE (0) - fuer die
      // Haarnadel selbst UND fuer ihre Nachbarkachel, die an derselben Grenze denselben
      // Wert ansteuern muss (sonst springt alpha dort, siehe "voellig wirr" oben).
      const hp = (i) => tileTightness(tiles[((i % tCount) + tCount) % tCount].type) === 2;
      const istHaarnadel = hp(t);
      const grenzeVorn = (hatVorherige && (istHaarnadel || hp(t - 1))) ? 0 : (aVor + aHier) / 2;
      const grenzeHinten = (hatNaechste && (istHaarnadel || hp(t + 1))) ? 0 : (aHier + aNach) / 2;
      if (t === 0) grenzeStart = grenzeVorn;
      // In der Haarnadel: von der Mitte schnell auf volles Innen (bis HOLD_U), halten bis
      // EXIT_U, dann zurueck zur Mitte. Der kurze Aussen-Touch der vorigen Fassung ist weg.
      const HOLD_U = 0.2, EXIT_U = 0.8;
      for (let d = 0; d < m; d++) {
        const u = m > 0 ? (d + 0.5) / m : 0.5;
        let wert;
        if (istHaarnadel) {
          wert = u < HOLD_U
            ? grenzeVorn + (aHier - grenzeVorn) * smooth(u / HOLD_U)
            : u < EXIT_U
              ? aHier
              : aHier + (grenzeHinten - aHier) * smooth((u - EXIT_U) / (1 - EXIT_U));
        } else {
          wert = u < 0.5
            ? grenzeVorn + (aHier - grenzeVorn) * smooth(u / 0.5)
            : aHier + (grenzeHinten - aHier) * smooth((u - 0.5) / 0.5);
        }
        alpha[at(tab.start[t] + d)] = -(wert / 100) * limit;
      }
    }
    // DER VORPUNKT (tile: -1, trackCenterline() haengt ihn vor Kachel 0 an, siehe dort)
    // bekommt NIE einen Anker aus der obigen Schleife - trackKachelTabelle() ueberspringt
    // ihn ausdruecklich. alpha[0] blieb dadurch auf dem Fuellwert 0 stehen, waehrend
    // alpha[1] (der erste echte Punkt der Start-Kachel) jetzt einen echten Ankerwert
    // tragen kann, seit Start ihren Anker aus den Nachbarn mittelt statt fest 0 zu sein.
    // Gemessen an SR4G/SR2G2RG2/SR3GLR2GR2G2: genau dort sprang alpha um den VOLLEN
    // Lenkausschlag zwischen den ersten zwei Punkten - eine Nadel exakt auf der Start/
    // Ziel-Linie, spuerbar als Ruck genau dort. pts[0] liegt geometrisch unmittelbar vor
    // pts[1] (ein Abtastschritt Abstand), bekommt also densselben Grenzwert, den Kachel 0
    // an ihrem eigenen Anfang ansteuert (grenzeStart) - keinen Sprung mehr, weil beide
    // Punkte dann zur selben Grenze zeigen.
    if (n > 0) alpha[0] = -(grenzeStart / 100) * limit;
    const bahn = pts.map((p, i) => [p.x + nrm[i].x * alpha[i], p.y + nrm[i].y * alpha[i]]);
    const prof = lapTimeOf(bahn, closed, o);
    return { alpha, limit, span: Math.max.apply(null, alpha.map(Math.abs)),
             lapTime: prof.time, startLapTime: prof.time, v: prof.v, gain: 0,
             apex: [], par: [], evals: 0, accepted: 0 };
  }

  // ---- NEON 4 (v1.9.56): Hybrid-Ideallinie mit maximaler Aussenlage & Fahrgefuehl ----
  //
  // Beruecksichtigt gleichzeitig:
  //   1. Maximale Aussenlage (Option "NPC: maximale Querlage", ghostCfg.npcQuer, Vorgabe 0,90)
  //      als echten asymmetrischen Sicherheitskorridor [lo[i], hi[i]] VOR der Optimierung
  //      (innen bis 95 % wie NPC_INNEN_MAX, aussen bis maxAussen; in 180-Grad-Haarnadeln aussen
  //      auf 65 % von maxAussen gedrosselt, damit echte Hybrid-Autos nicht abfliegen).
  //   2. Aktives Fahrgefuehl (physEngine.config): Griff, Aero-Abtrieb (granAeroK), Reibkreis
  //      beim Herausbeschleunigen und Anbremsen (corneringLoad, throttleSteerRelief,
  //      pacejkaUebersteuern, granLastGier), sowie Lenktraegheit & Querrate (steerResponse,
  //      steerDaempfungMs, granYawTau, ghostCfg.querTempo).
  const NEON4_INNEN_MAX = 0.95;
  const NEON4_HAARNADEL_AUSSEN = 0.65;

  function neon4MaxAussen(o) {
    if (o && typeof o.maxAussen === 'number' && Number.isFinite(o.maxAussen)) {
      return Math.max(0.5, Math.min(1, o.maxAussen));
    }
    try {
      if (typeof npcQuerFaktor === 'function') {
        const v = npcQuerFaktor();
        if (typeof v === 'number' && v >= 0.5 && v <= 1) return v;
      }
    } catch (e) { /* 90-ghosts.js noch nicht geladen */ }
    try {
      const el = typeof document !== 'undefined' && document.getElementById('npc-querlage');
      if (el) {
        const v = +el.value;
        if (v >= 0.5 && v <= 1) return v;
      }
    } catch (e) { /* egal */ }
    return 0.9;
  }

  function neon4FahrProfil(o, g) {
    let cfg = (o && o.physCfg) || null;
    if (!cfg) {
      try { cfg = (typeof physEngine !== 'undefined' && physEngine && physEngine.config) || null; } catch (e) { cfg = null; }
    }
    let gCfg = null;
    try { gCfg = (typeof ghostCfg !== 'undefined' && ghostCfg) ? ghostCfg : null; } catch (e) { gCfg = null; }
    const maxAussen = neon4MaxAussen(o);
    const istGran = !!(cfg && cfg.gran);
    const istAnts = !!(cfg && cfg.ants);
    const istPacejka = !!(cfg && cfg.pacejka && !cfg.gran);
    const istRc = !!(cfg && !istGran && !istPacejka
      && ((cfg.steerResponse || 0) >= 3.5 || (cfg.corneringLoad !== undefined && cfg.corneringLoad <= 0.45)));
    const istArcade = !!(cfg && !istGran && !istPacejka && !istRc
      && ((cfg.brakeDecelBase || 0.72) >= 1.4 || (cfg.corneringLoad !== undefined && cfg.corneringLoad <= 1.0)));

    const modus = istGran ? 'librecorsa'
      : istAnts ? 'ants'
      : istPacejka ? 'pacejka'
      : istRc ? 'rc'
      : istArcade ? 'arcade'
      : 'physik';
    const name = istGran ? (cfg.granArt === 'acc' ? 'LibreCorsa' : 'LibreCorsa GT3')
      : istAnts ? 'Ants (WIP)'
      : istPacejka ? 'Pacejka'
      : istRc ? 'RC'
      : istArcade ? 'Arcade'
      : 'Physik';

    // Tempo-, Zug- und Bremsbasis aus dem aktiven Fahrzeug (o.physCfg ueberschreibt fahrGrenzen).
    const vMax = (o && o.physCfg && cfg.topSpeedKmh > 0)
      ? cfg.topSpeedKmh * KMH_TO_UNITS
      : ((g && g.vMax) || ((cfg && cfg.topSpeedKmh) || 4) * KMH_TO_UNITS);
    const aBrk = (o && o.physCfg && (cfg.brakeDecelBase || cfg.brakeDecelAero))
      ? Math.max(1e-6, (cfg.brakeDecelBase || 0.72) + (cfg.brakeDecelAero || 0)) * KMH_TO_UNITS
      : ((g && g.aBrk) || LT_A_BRK);
    const accBasis = (g && g.aAcc) || LT_A_ACC;
    const accFaktor = (o && o.physCfg && cfg.accelerationFactor > 0)
      ? Math.max(0.4, Math.min(2.2, cfg.accelerationFactor))
      : 1;
    const aAcc = accBasis * accFaktor;

    // Grundgriff auf der Hybrid-Bahn: bezogen auf reale NPC-Kurvenfahrt (60-Grad-Kurve TRACK_RADIUS)
    // und moduliert durch das aktive Fahrgefuehl (Grip, Pacejka-Grenze, LibreCorsa-Griff, Naesse).
    const gripScale = cfg && cfg.gripScale > 0 ? cfg.gripScale : 1.0;
    const aquaplan = cfg && cfg.aquaplaning > 0 ? Math.min(1, cfg.aquaplaning) : 0;
    const pacGrenze = istPacejka && cfg.pacejkaGrenze > 0 ? (cfg.pacejkaGrenze / 0.7) : 1.0;
    const granGrip = istGran && cfg.granGripPlus > 0 ? cfg.granGripPlus : 1.0;
    const arcadeBonus = istRc ? 1.38 : istArcade ? 1.18 : 1.0;
    const gripMod = Math.max(0.42, Math.min(1.85,
      gripScale * pacGrenze * granGrip * arcadeBonus * (1 - 0.52 * aquaplan)));

    const npcAnteil = gCfg ? Math.max(0.32, Math.min(0.62, (gCfg.speed || 0.55) * (1 - Math.min(0.75, gCfg.curveSlow || 0.2)))) : 0.44;
    const vRef = npcAnteil * vMax;
    const aLat0 = Math.max((g && g.aLat) || LT_A_LAT, (vRef * vRef / TRACK_RADIUS) * gripMod);

    // Abtrieb: hebt in LibreCorsa / Aero-Autos den Grip quadratisch mit (v / vMax)^2 an.
    const aeroK = istGran
      ? Math.max(0, Math.min(1.6, cfg.granAeroK || 0.65))
      : (cfg && cfg.brakeDecelAero > 0 ? Math.min(0.45, cfg.brakeDecelAero / Math.max(0.25, cfg.brakeDecelBase || 0.72)) : 0);

    // Reibkreis beim Beschleunigen (Kurvenausgang) und Anbremsen (Kurveneingang):
    // hoher Wert => spaeter Scheitel & fruehes Oeffnen Richtung maxAussen lohnen sich messbar;
    // kleiner Wert (Arcade/RC) => kuerzerer Weg innen gewinnt.
    const cLoad = cfg && cfg.corneringLoad !== undefined ? Math.max(0.15, Math.min(2.6, cfg.corneringLoad)) : 1.5;
    const relief = cfg && cfg.throttleSteerRelief !== undefined ? Math.max(0, Math.min(1, cfg.throttleSteerRelief)) : 0.75;
    const ueber = (istPacejka && cfg.pacejkaUebersteuern) ? 0.14 : (istGran && cfg.granHeck > 0 ? 0.10 : 0);
    const trail = istGran && cfg.granLastGier > 0 ? Math.min(0.28, cfg.granLastGier * 0.6) : 0;
    const kreisAcc = Math.max(0.18, Math.min(0.95,
      (istRc ? 0.22 : istArcade ? 0.36 : 0.42 + 0.22 * (cLoad / 1.8) + 0.20 * (1 - relief) + (istPacejka ? 0.16 : 0) + (istGran ? 0.12 : 0)) + ueber));
    const kreisBrk = Math.max(0.14, Math.min(0.88,
      (istRc ? 0.18 : istArcade ? 0.28 : 0.36 + 0.20 * (cLoad / 1.8) + (istPacejka ? 0.10 : 0)) - trail));

    // Lenktraegheit & physische Querrate des Hybrid-Autos: verhindert unruhige Haken bei traege
    // abgestimmter Lenkung und nutzt direkte Lenkung (Arcade/RC) sauber aus.
    const steerResp = cfg && cfg.steerResponse > 0 ? cfg.steerResponse : 2.5;
    const steerMs = cfg && cfg.steerDaempfungMs > 0 ? cfg.steerDaempfungMs : 80;
    const yawTau = istGran && cfg.granYawTau > 0 ? cfg.granYawTau : 0.08;
    const lenkTempo = istGran && cfg.granLenkTempo > 0 ? cfg.granLenkTempo : ((cfg && cfg.speedSteerReduction) || 0.35);
    const querTempo = gCfg && gCfg.querTempo > 0 ? gCfg.querTempo : 4.0;
    const querRateE = Math.max(8, querTempo * (TRACK_HALF_W - 3) * Math.max(0.65, Math.min(1.45, steerResp / 2.5)));
    const lenkTraeg = Math.max(0.25, Math.min(2.5,
      (steerMs / 85) * (2.6 / Math.max(0.8, steerResp)) * (1 + 1.4 * yawTau + 0.35 * lenkTempo)));

    // Bevorzugter Scheitelbereich fuer Startpunkte aus dem Fahrgefuehl (Optimierer verfeinert frei).
    const apexStart = Math.max(0.42, Math.min(0.72, 0.44 + 0.26 * kreisAcc - 0.05 * aeroK));

    return {
      modus, name, maxAussen, maxInnen: NEON4_INNEN_MAX,
      vMax, aAcc, aBrk, aLat0, aeroK, kreisAcc, kreisBrk,
      querRateE, lenkTraeg, apexStart,
    };
  }

  function neon4Kennung(o) {
    const g = fahrGrenzen();
    const p = neon4FahrProfil(o, g);
    return [
      p.modus,
      Math.round(p.maxAussen * 1000),
      Math.round(p.vMax * 100),
      Math.round(p.aAcc * 100),
      Math.round(p.aBrk * 100),
      Math.round(p.aLat0 * 100),
      Math.round(p.aeroK * 1000),
      Math.round(p.kreisAcc * 1000),
      Math.round(p.kreisBrk * 1000),
      Math.round(p.lenkTraeg * 1000),
      Math.round(p.querRateE * 100),
    ].join(':');
  }

  // Physikalisches Rundenzeitprofil fuer Neon 4: Aero-Abtrieb + Reibkreis (Laengs/Quer).
  function neon4LapTime(path, closed, prof) {
    const n = path.length;
    const k = pathCurvature(path, closed);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const ds = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = path[i], b = path[at(i + 1)];
      ds[i] = Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const vCap = prof.vMax;
    const vCap2 = vCap * vCap;
    const aLat0 = prof.aLat0;
    const aeroK = prof.aeroK;
    const v = new Array(n);
    for (let i = 0; i < n; i++) {
      const ki = k[i];
      if (ki <= 1e-9) { v[i] = vCap; continue; }
      // Exakte Loesung von v^2 * k = aLat0 * (1 + aeroK * v^2 / vCap^2)
      const nenner = ki - (aLat0 * aeroK) / Math.max(1e-6, vCap2);
      v[i] = nenner <= 1e-9 ? vCap : Math.min(vCap, Math.sqrt(aLat0 / nenner));
    }
    const laeufe = closed ? 2 : 1;
    const kAcc = prof.kreisAcc, kBrk = prof.kreisBrk;
    for (let r = 0; r < laeufe; r++) {
      for (let i = 0; i < n; i++) {
        const j = at(i + 1);
        const vi = v[i];
        const aLatHere = aLat0 * (1 + aeroK * (vi * vi) / Math.max(1e-6, vCap2));
        const latR = Math.min(0.98, (vi * vi * k[i]) / Math.max(1e-6, aLatHere));
        const aEff = prof.aAcc * Math.sqrt(Math.max(0.10, 1 - kAcc * latR * latR));
        const moeglich = Math.sqrt(vi * vi + 2 * aEff * ds[i]);
        if (v[j] > moeglich) v[j] = moeglich;
      }
      for (let i = n - 1; i >= 0; i--) {
        const j = at(i + 1);
        const vj = v[j];
        const aLatHere = aLat0 * (1 + aeroK * (vj * vj) / Math.max(1e-6, vCap2));
        const latR = Math.min(0.98, (vj * vj * k[j]) / Math.max(1e-6, aLatHere));
        const bEff = prof.aBrk * Math.sqrt(Math.max(0.14, 1 - kBrk * latR * latR));
        const moeglich = Math.sqrt(vj * vj + 2 * bEff * ds[i]);
        if (v[i] > moeglich) v[i] = moeglich;
      }
    }
    let t = 0;
    for (let i = 0; i < n; i++) {
      const vm = Math.max(1e-6, (v[i] + v[at(i + 1)]) * 0.5);
      t += ds[i] / vm;
    }
    return { time: t, v, ds, k };
  }

  // Stetiger asymmetrischer Sicherheitskorridor [lo[i], hi[i]] je Abtastpunkt:
  // aussen hoechstens maxAussen * limit (Haarnadel: 0,65 * maxAussen), innen hoechstens maxInnen * limit.
  function neon4Korridor(pts, tiles, closed, limit, maxAussen, maxInnen) {
    const n = pts.length;
    const lo = new Float64Array(n);
    const hi = new Float64Array(n);
    if (!tiles || !tiles.length) {
      const cap = limit * Math.min(maxAussen, maxInnen);
      for (let i = 0; i < n; i++) { lo[i] = -cap; hi[i] = cap; }
      return { lo, hi };
    }
    const tn = tiles.length;
    const atT = (i) => ((i % tn) + tn) % tn;
    const an = new Float64Array(tn), mi = new Float64Array(tn), ab = new Float64Array(tn);
    const hn = new Uint8Array(tn);
    for (let i = 0; i < tn; i++) {
      const w = kurvenDrehung(tiles[i].type);
      hn[i] = istHaarnadel(tiles[i].type) ? 1 : 0;
      if (w) {
        mi[i] = w;
        const wVor = (closed || i > 0) ? kurvenDrehung(tiles[atT(i - 1)].type) : w;
        const wNach = (closed || i + 1 < tn) ? kurvenDrehung(tiles[atT(i + 1)].type) : w;
        an[i] = wVor === -w ? 0 : w;
        ab[i] = wNach === -w ? 0 : w;
        continue;
      }
      let db = 1, df = 1;
      while (db < tn && (closed || i - db >= 0) && !kurvenDrehung(tiles[atT(i - db)].type)) db++;
      while (df < tn && (closed || i + df < tn) && !kurvenDrehung(tiles[atT(i + df)].type)) df++;
      const hatVor = db < tn && (closed || i - db >= 0) && kurvenDrehung(tiles[atT(i - db)].type);
      const hatNach = df < tn && (closed || i + df < tn) && kurvenDrehung(tiles[atT(i + df)].type);
      if (!hatVor && !hatNach) continue;
      const va = hatVor ? kurvenDrehung(tiles[atT(i - db)].type) : kurvenDrehung(tiles[atT(i + df)].type);
      const vb = hatNach ? kurvenDrehung(tiles[atT(i + df)].type) : va;
      const L = Math.max(1, db + df - 1), pos = db - 1;
      an[i] = va + (vb - va) * pos / L;
      ab[i] = va + (vb - va) * (pos + 1) / L;
      mi[i] = (an[i] + ab[i]) * 0.5;
    }
    const tab = trackKachelTabelle(pts, tn);
    const capNeutral = limit * Math.min(maxAussen, maxInnen);
    for (let i = 0; i < n; i++) { lo[i] = -capNeutral; hi[i] = capNeutral; }
    for (let t = 0; t < tn; t++) {
      const m = tab.zahl[t];
      const ausF = hn[t] ? Math.min(maxAussen, maxAussen * NEON4_HAARNADEL_AUSSEN) : maxAussen;
      for (let d = 0; d < m; d++) {
        const p = m > 1 ? d / (m - 1) : 0.5;
        const seite = p < 0.5
          ? an[t] + (mi[t] - an[t]) * (2 * p)
          : mi[t] + (ab[t] - mi[t]) * (2 * p - 1);
        const s = Math.min(1, Math.abs(seite));
        const ausCap = limit * (1 - (1 - ausF) * s);
        const inCap = limit * (1 - (1 - maxInnen) * s);
        const idx = tab.start[t] + d;
        if (idx < 0 || idx >= n) continue;
        // nrm zeigt nach LINKS: Rechtskurve (seite > 0) => aussen = +alpha, innen = -alpha.
        if (seite > 1e-6) {
          hi[idx] = ausCap;
          lo[idx] = -inCap;
        } else if (seite < -1e-6) {
          hi[idx] = inCap;
          lo[idx] = -ausCap;
        } else {
          hi[idx] = capNeutral;
          lo[idx] = -capNeutral;
        }
      }
    }
    if (n > 1) { lo[0] = lo[1]; hi[0] = hi[1]; }
    return { lo, hi };
  }

  function neon4Linie(pts, nrm, o) {
    const limit = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
    const closed = !!o.closed;
    const tiles = o.tiles || [];
    const n = pts.length;
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const prof = neon4FahrProfil(o, o);
    const korr = neon4Korridor(pts, tiles, closed, limit, prof.maxAussen, prof.maxInnen);

    const klemme = (alpha) => {
      for (let i = 0; i < n; i++) {
        if (alpha[i] < korr.lo[i]) alpha[i] = korr.lo[i];
        else if (alpha[i] > korr.hi[i]) alpha[i] = korr.hi[i];
      }
      if (n > 1 && pts[0] && pts[0].tile === -1) alpha[0] = alpha[1];
      return alpha;
    };

    const bahnAus = (alpha) => pts.map((p, i) => [p.x + nrm[i].x * alpha[i],
                                                  p.y + nrm[i].y * alpha[i]]);

    // Zielfunktion (v2.1.73, inspiriert von LibreCorsa planner/lock_line):
    // echte Neon-4-Rundenzeit (Aero + Reibkreis) + physische Querraten-, Lenkruhe-
    // und Haarnadel-Einschlag-Grenzkruemmungs-Strafe fuer ruhige echte NPCs.
    const kLockMax = 1 / 14;
    const kostenVon = (alpha) => {
      const bahn = bahnAus(alpha);
      const lap = neon4LapTime(bahn, closed, prof);
      let ratePen = 0, ruckPen = 0, lockPen = 0;
      const limitRate = prof.querRateE;
      for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) continue;
        const j = at(i + 1), im = at(i - 1);
        const ds1 = Math.max(0.25, lap.ds[i]);
        const ds0 = Math.max(0.25, lap.ds[im]);
        const dA = (alpha[j] - alpha[i]) / ds1;
        const vM = (lap.v[i] + lap.v[j]) * 0.5;
        const qRate = Math.abs(dA) * vM;
        if (qRate > limitRate) {
          const ex = (qRate - limitRate) / Math.max(1, limitRate);
          ratePen += ex * ex * (ds1 / Math.max(1, vM));
        }
        const dA0 = (alpha[i] - alpha[im]) / ds0;
        const d2 = (dA - dA0) / ((ds0 + ds1) * 0.5);
        ruckPen += d2 * d2 * ds1;
        if (lap.k[i] > kLockMax) {
          const exK = (lap.k[i] - kLockMax) / kLockMax;
          lockPen += exK * exK * (ds1 / Math.max(1, vM));
        }
      }
      const wRate = 0.22 * prof.lenkTraeg;
      const wRuck = 0.0025 * prof.lenkTraeg * limit;
      const wLock = 0.06 * prof.lenkTraeg;
      return { kosten: lap.time + wRate * ratePen + wRuck * ruckPen + wLock * lockPen, lap };
    };

    // Stufe 1: C2-glatte minimale Kruemmungslinie direkt im asymmetrischen Korridor [lo, hi].
    // Keine Knicke an Kachelgrenzen: das Einlenken beginnt weich vor der Kurve und laeuft
    // am Ausgang fliessend bis an die erlaubte maxAussen-Grenze aus.
    const dsSeg = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[at(i + 1)];
      dsSeg[i] = Math.max(0.25, Math.hypot(b.x - a.x, b.y - a.y));
    }
    // Vorpunkt (tile === -1) ueberlappt geometrisch mit pts[1] -> beim Relaxieren ueberspringen.
    const iStart = (n > 2 && pts[0] && pts[0].tile === -1) ? 1 : 0;
    const relaxKorridor = (alphaIn, schritte, omega, innenZug) => {
      const a = alphaIn.slice();
      for (let it = 0; it < schritte; it++) {
        for (let i = iStart; i < n; i++) {
          if (!closed && (i === iStart || i === n - 1)) continue;
          const im = (i === iStart && closed) ? (n - 1) : (i - 1);
          const ip = (i === n - 1 && closed) ? iStart : (i + 1);
          const d0 = dsSeg[im], d1 = dsSeg[i];
          const w0 = d1 / (d0 + d1), w1 = d0 / (d0 + d1);
          const mx = w0 * (pts[im].x + nrm[im].x * a[im]) + w1 * (pts[ip].x + nrm[ip].x * a[ip]);
          const my = w0 * (pts[im].y + nrm[im].y * a[im]) + w1 * (pts[ip].y + nrm[ip].y * a[ip]);
          let ziel = (mx - pts[i].x) * nrm[i].x + (my - pts[i].y) * nrm[i].y;
          if (innenZug) ziel += innenZug[i];
          let neu = a[i] + omega * (ziel - a[i]);
          if (neu < korr.lo[i]) neu = korr.lo[i];
          else if (neu > korr.hi[i]) neu = korr.hi[i];
          a[i] = neu;
        }
      }
      if (iStart === 1) a[0] = a[1];
      return klemme(a);
    };

    const alphaMinKr = relaxKorridor(new Array(n).fill(0), 90, 1.35, null);

    const laeufe = tiles.length ? lineKurvenLaeufe(tiles, closed) : [];
    if (!tiles.length || !laeufe.length) {
      const ev = kostenVon(alphaMinKr);
      const mitteZeit = neon4LapTime(pts.map((p) => [p.x, p.y]), closed, prof).time;
      return {
        alpha: alphaMinKr, limit, span: Math.max.apply(null, alphaMinKr.map(Math.abs)),
        lapTime: ev.lap.time, startLapTime: mitteZeit, v: ev.lap.v,
        gain: mitteZeit > 1e-9 ? (mitteZeit - ev.lap.time) / mitteZeit : 0,
        apex: [], par: [], evals: 1, accepted: 0,
        neon4: { maxAussen: prof.maxAussen, modus: prof.modus, name: prof.name,
                 aLat0: prof.aLat0, aeroK: prof.aeroK, kreisAcc: prof.kreisAcc, kreisBrk: prof.kreisBrk },
      };
    }

    // Stufe 2: Kurvenweise C2-glatte Formung fuer das aktive Fahrgefuehl (Eingang/Ausgang
    // im erlaubten Aussenkorridor, spaeter Scheitel fuer Reibkreis/Pacejka/LibreCorsa,
    // S-Kurven-/Schikanen-Uebergangsprioritaet zugunsten der folgenden Gerade,
    // engerer kuerzerer Weg fuer griffstarke Arcade/RC-Setups).
    const tab = trackKachelTabelle(pts, tiles.length);
    const zuege = laeufe.map((l) => lateApexZug(l, pts, tiles, tab, at));
    const dreht = laeufe.map((l) => l.dreht);
    const direkt = laeufe.map((l, c) => {
      const nx = laeufe[(c + 1) % laeufe.length];
      if (!nx || laeufe.length < 2) return false;
      const ende = ((l.bis % tiles.length) + tiles.length) % tiles.length;
      const anfang = ((nx.von % tiles.length) + tiles.length) % tiles.length;
      return anfang === (ende + 1) % tiles.length;
    });

    // Sanftes Ziehen Richtung Ziel-Querlage (ueber die Kachelgrenzen hinaus, C1/C2-stetig).
    const zieheZu = (arr, center, halfW, ziel, staerke) => {
      if (staerke <= 1e-6 || halfW < 2) return;
      for (let d = -halfW; d <= halfW; d++) {
        const j = at(center + d);
        if (!closed && (center + d < 0 || center + d >= n)) continue;
        const w = 0.5 * (1 + Math.cos(Math.PI * d / (halfW + 1)));
        const f = Math.min(1, staerke * w);
        arr[j] = arr[j] + (ziel - arr[j]) * f;
      }
    };

    const formInfo = zuege.map((z, c) => {
      const m = z.idx.length;
      const iEin = z.idx[0];
      const iAus = z.idx[m - 1];
      const bRand = Math.max(9, Math.min(24, Math.round(m * (z.haarnadel ? 0.52 : 0.44))));
      const vor = (c - 1 + zuege.length) % zuege.length;
      const freiEin = !(zuege.length > 1 && direkt[vor]);
      const freiAus = !(zuege.length > 1 && direkt[c]);
      const sUebergang = !!(zuege.length > 1 && direkt[c]);
      // Naechste Gerade nach dieser Kurve: lange Gerade belohnt spaeten Scheitel & weiten Ausgang.
      const endeT = ((laeufe[c].bis % tiles.length) + tiles.length) % tiles.length;
      let geradeNach = 0;
      for (let step = 1; step < tiles.length; step++) {
        const ti = (endeT + step) % tiles.length;
        if (!closed && endeT + step >= tiles.length) break;
        if (kurvenDrehung(tiles[ti].type) !== 0) break;
        geradeNach++;
      }
      return { z, d: dreht[c], m, iEin, iAus, bRand, freiEin, freiAus, sUebergang, geradeNach };
    });

    // Basislinie mit fahrgefuehl-abhaengigem Aussen-Innen-Aussen-Zug (strikt innerhalb [lo, hi]).
    // par[c] = [pEin (0..1), pLate (-0.45..0.88), pAus (0..1), pUeber (-0.85..0.85 S-Kurven-Kompromiss)]
    const alphaAus = (par) => {
      const a = alphaMinKr.slice();
      for (let c = 0; c < formInfo.length; c++) {
        const fi = formInfo[c], d = fi.d, z = fi.z, m = fi.m;
        const ausZiel = d * (z.haarnadel ? NEON4_HAARNADEL_AUSSEN : 1.0) * prof.maxAussen * limit;
        const pEin = par[c][0], pLate = par[c][1], pAus = par[c][2], pUeber = par[c][3] || 0;
        // 1. Kurveneingang weich bis an maxAussen oeffnen (in die Anbremszone hinein).
        if (fi.freiEin && pEin > 0) zieheZu(a, fi.iEin, fi.bRand, ausZiel, pEin);
        // 2. Kurvenausgang weich bis an maxAussen oeffnen (auf die folgende Gerade hinaus).
        if (fi.freiAus && pAus > 0) zieheZu(a, fi.iAus, fi.bRand, ausZiel, pAus);
        // 2b. Direkte S-Kurve / Schikane: Uebergang zwischen Kurve c und c+1 aktiv balancieren
        //     (pUeber > 0 opfert Ausgang von c zugunsten weiterem Eingang/Ausgang von c+1).
        if (fi.sUebergang && Math.abs(pUeber) > 1e-6) {
          const nx = formInfo[(c + 1) % formInfo.length];
          const zielDir = pUeber > 0 ? nx.d : d;
          const capU = Math.min(
            (z.haarnadel ? NEON4_HAARNADEL_AUSSEN : 1.0),
            (nx.z.haarnadel ? NEON4_HAARNADEL_AUSSEN : 1.0)
          ) * prof.maxAussen * limit * 0.92;
          const bU = Math.max(7, Math.min(18, Math.round(Math.min(m, nx.m) * 0.38)));
          zieheZu(a, fi.iAus, bU, zielDir * capU, Math.abs(pUeber));
        }
        // 3. Scheitellage / Spaet-Scheitel: asymmetrische Welle im Kurvenverlauf
        //    (pLate > 0 => erste Haelfte weiter aussen, zweite Haelfte tiefer innen = Late Apex;
        //     vor langer Gerade leicht weiter nach hinten verschoben fuer frueheres Vollgas).
        if (Math.abs(pLate) > 1e-6 && m >= 4) {
          const skew = fi.geradeNach > 0 ? 1.14 : 1.0;
          for (let q = 0; q < m; q++) {
            const u = q / (m - 1);
            const uS = skew === 1 ? u : Math.pow(u, skew);
            const env = Math.sin(Math.PI * u);
            const wave = Math.sin(2 * Math.PI * uS);
            a[z.idx[q]] += d * pLate * limit * 0.56 * env * wave;
          }
        }
      }
      klemme(a);
      // Sanfte C2-Nachglaettung skaliert mit Lenktraegheit (erhaelt Korridor strikt, beseitigt jede Kante).
      const glaett = Math.max(2, Math.min(7, Math.round(2 + 2.2 * prof.lenkTraeg)));
      return relaxKorridor(a, glaett, 0.42, null);
    };

    // Fahrgefuehl-gesteuerte Startkandidaten:
    //   - Hoher Reibkreis (Pacejka/LibreCorsa/Ants) -> weite Oeffnung Richtung maxAussen, spaeter Scheitel & S-Kurven-Exit-Prioritaet.
    //   - Niedriger Reibkreis + hoher Griff (Arcade/RC) -> engere, kuerzere Linie.
    const lateBasis = Math.max(0, Math.min(0.68, (prof.kreisAcc - 0.30) * 0.82 - 0.08 * prof.aeroK));
    const oeffBasis = Math.max(0.15, Math.min(0.95, 0.12 + 0.82 * prof.kreisAcc + 0.14 * prof.aeroK));
    const sBias = (c) => {
      const fi = formInfo[c];
      if (!fi.sUebergang) return 0;
      const nx = formInfo[(c + 1) % formInfo.length];
      if (nx.geradeNach > fi.geradeNach) return Math.min(0.55, 0.25 + 0.30 * prof.kreisAcc);
      return 0.12 * prof.kreisAcc;
    };
    const saaten = [
      formInfo.map((fi, c) => [oeffBasis * (fi.z.haarnadel ? 0.60 : 0.90),
                               lateBasis * (fi.geradeNach > 0 ? 1.18 : 0.72),
                               oeffBasis * (fi.geradeNach > 0 ? 1.00 : 0.80),
                               sBias(c)]),
      formInfo.map((fi, c) => [0.95 * (fi.z.haarnadel ? 0.65 : 1.0),
                               Math.min(0.78, lateBasis + 0.20),
                               0.98 * (fi.z.haarnadel ? 0.75 : 1.0),
                               Math.min(0.70, sBias(c) * 1.35)]),
      formInfo.map(() => [0.30, 0.10, 0.30, 0.0]),
      formInfo.map(() => [0.0, 0.0, 0.0, 0.0]),
    ];

    const mitteZeit0 = neon4LapTime(pts.map((p) => [p.x, p.y]), closed, prof).time;
    const minKrZeit0 = neon4LapTime(bahnAus(alphaMinKr), closed, prof).time;
    const refZeit0 = Math.min(mitteZeit0, minKrZeit0);

    let evals = 0, accepted = 0;
    const wertVon = (par) => {
      evals++;
      const alpha = alphaAus(par);
      const ev = kostenVon(alpha);
      // Fahrgefuehl-Traktionsgewinn am Kurveneingang/-ausgang (Reibkreis + Aero-Schwung):
      // belohnt das Ausnutzen des erlaubten maxAussen-Korridors genau dort, wo das aktive
      // Fahrgefuehl (Pacejka/LibreCorsa/Ants) durch geradeaus laufende Ausgangsbeschleunigung
      // oder Aero-Kurvenschwung profitiert; bei Arcade/RC bleibt der kuerzere Weg stark.
      // v2.1.73 Schutz: der Bonus darf die Linie nie langsamer als die Mittellinie machen.
      let bonus = 0;
      const zugGew = Math.max(0, prof.kreisAcc - 0.28) + 0.25 * prof.aeroK;
      if (zugGew > 0.02) {
        for (let c = 0; c < formInfo.length; c++) {
          const fi = formInfo[c];
          const ausCap = (fi.z.haarnadel ? NEON4_HAARNADEL_AUSSEN : 1.0) * prof.maxAussen * limit;
          const hnF = fi.z.haarnadel ? 0.45 : 1.0;
          if (fi.freiAus) {
            const genutzt = Math.max(0, (alpha[fi.iAus] * fi.d) / Math.max(1e-6, ausCap));
            bonus += 0.24 * zugGew * hnF * (fi.geradeNach > 0 ? 1.35 : 0.85) * genutzt;
          }
          if (fi.freiEin) {
            const genutztE = Math.max(0, (alpha[fi.iEin] * fi.d) / Math.max(1e-6, ausCap));
            bonus += 0.16 * (zugGew + 0.20 * prof.aeroK) * hnF * genutztE;
          }
        }
      }
      const zeitStrafe = ev.lap.time > mitteZeit0 ? (ev.lap.time - mitteZeit0) * 6.0
        : (ev.lap.time > refZeit0 * 1.015 ? (ev.lap.time - refZeit0 * 1.015) * 2.5 : 0);
      return ev.kosten + zeitStrafe - bonus;
    };

    const runden = o.runden === undefined ? 4 : o.runden;
    const grenzenP = [[0, 1.0], [-0.45, 0.88], [0, 1.0], [-0.85, 0.85]];
    const absteigen = (P0) => {
      const P = P0.map((row) => row.slice());
      let best = wertVon(P);
      let schritt = [0.34, 0.28, 0.34, 0.32];
      for (let runde = 0; runde < runden; runde++) {
        for (let c = 0; c < P.length; c++) {
          const fi = formInfo[c];
          for (let k = 0; k < 4; k++) {
            if (k === 0 && !fi.freiEin) continue;
            if (k === 2 && !fi.freiAus) continue;
            if (k === 3 && !fi.sUebergang) continue;
            for (const dir of [1, -1]) {
              const alt = P[c][k];
              const neu = Math.max(grenzenP[k][0], Math.min(grenzenP[k][1], alt + dir * schritt[k]));
              if (Math.abs(neu - alt) < 1e-6) continue;
              P[c][k] = neu;
              const t = wertVon(P);
              if (t < best - 1e-9) { best = t; accepted++; } else P[c][k] = alt;
            }
          }
        }
        schritt = schritt.map((s) => s * 0.52);
      }
      return { P, wert: best };
    };

    let bestLauf = null;
    for (const S of saaten) {
      const r = absteigen(S);
      if (!bestLauf || r.wert < bestLauf.wert) bestLauf = r;
    }

    const alpha = alphaAus(bestLauf.P);
    const fin = kostenVon(alpha);
    const mitteZeit = neon4LapTime(pts.map((p) => [p.x, p.y]), closed, prof).time;
    const apex = formInfo.map((fi) => {
      let bestIdx = fi.z.idx[0], bestIn = -Infinity;
      for (const idx of fi.z.idx) {
        const innen = -alpha[idx] * fi.d;
        if (innen > bestIn) { bestIn = innen; bestIdx = idx; }
      }
      return bestIdx;
    });
    return {
      alpha, limit, span: Math.max.apply(null, alpha.map(Math.abs)),
      lapTime: fin.lap.time, startLapTime: mitteZeit, v: fin.lap.v,
      gain: mitteZeit > 1e-9 ? (mitteZeit - fin.lap.time) / mitteZeit : 0,
      apex, par: bestLauf.P, evals, accepted,
      neon4: { maxAussen: prof.maxAussen, modus: prof.modus, name: prof.name,
               aLat0: prof.aLat0, aeroK: prof.aeroK, kreisAcc: prof.kreisAcc, kreisBrk: prof.kreisBrk },
    };
  }

  // Beide Modelle hinter einem Aufruf. Editor und Ghosts gehen hier durch, damit die
  // gezeichnete und die gefahrene Linie nicht auseinanderlaufen koennen.
  function buildLine(pts, nrm, opts) {
    const o0 = opts || {};
    const m = o0.model || lineModel;
    // DIE FAHRGRENZEN EINMAL JE LINIE, und dann fuer jede Zeitauswertung dieselben.
    // fahrGrenzen() integriert einen Start; in lapTimeOf zu stehen hiesse, das ein paar
    // hundert Mal je Linie zu tun. Ein vom Aufrufer gesetzter Wert gewinnt - so kann eine
    // Pruefung ein bekanntes Fahrzeug vorgeben, statt das eingestellte zu erwischen.
    const g = fahrGrenzen();
    const o = Object.assign({ aLat: g.aLat, aAcc: g.aAcc, aBrk: g.aBrk, vMax: g.vMax }, o0);
    // ---- EINE FORM, DREI ZIELFUNKTIONEN ---------------------------------------------
    //
    // Der Scheitelbereich ist bei den zwei freien Modellen 0,15 bis 0,85 und nicht 0 bis 1:
    // ein Scheitel AUF der Kachelgrenze ist keiner, und was daraus folgt, ist in v0.5.40
    // gemessen worden - dort faellt eine der beiden Rampen ganz aus.
    //
    // OHNE LAYOUT gibt es keine Kurven, und dann gibt es auch nichts je Kurve zu
    // parametrisieren. Dort bleiben die alten punktweisen Verfahren: sie brauchen kein
    // Layout, und ihre Zackigkeit ist ohne Kacheln auch nicht zu beheben.
    const mitLayout = !!(o.tiles && o.tiles.length);
    // 'dreistufig' BRAUCHT das Layout: seine ganze Vorschrift ist "aussen an der naechsten
    // Kurve", und ohne Kacheln gibt es keine naechste Kurve. Ohne Layout faellt es deshalb
    // auf das punktweise Rundenzeitmodell zurueck - wie die anderen zwei layoutgebundenen.
    // 'mitte' braucht kein Layout und wird deshalb VOR der mitLayout-Weiche entschieden -
    // die einzige Ausnahme, weil es die einzige Linie ist, der ein Layout schlicht
    // gleichgueltig ist.
    const line = m === 'mitte' ? mitteLine(pts, nrm, o)
      : m === 'neon4' ? neon4Linie(pts, nrm, o)
      : !mitLayout
        ? (m === 'curvature' ? idealLine(pts, nrm, o) : lapTimeLine(pts, nrm, o))
      : m === 'curvature' ? formLine(pts, nrm, o, 'kurve', 0.15, 0.85)
      : m === 'lateapex' ? formLine(pts, nrm, o, 'zeit', LATE_APEX_MIN, LATE_APEX_MAX)
      : m === 'dreistufig' ? dreiStufenLine(pts, nrm, o)
      : m === 'innen3' ? innenGemitteltLine(pts, nrm, o)
      : m === 'aussenin' ? aussenInnenLine(pts, nrm, o)
      : m === 'luuke' ? luukeLinie(pts, nrm, o)
      // v1.0.14: gefahren statt gerechnet (61-simlinie.js); bis die Suche fertig ist, die Luuke-Linie.
      : m === 'simulator' ? simulatorLinie(pts, nrm, o)
      : formLine(pts, nrm, o, 'zeit', 0.15, 0.85);
    line.model = m;
    line.grenzen = g;
    // ---- KEINE NACHLAEUFE MEHR IM LAYOUT-FALL ---------------------------------------
    //
    // Hier standen die Kurvenoeffnung und die geraden Geraden als Nachlauf hinter den zwei
    // punktweisen Modellen. Beide sind jetzt im Suchraum von formLine(): die Kurvenform IST
    // Eingang, Scheitel und Ausgang, die Geraden entstehen als Teil der Konstruktion, und der
    // Regler "Kurven oeffnen" ist eine Schranke darauf statt einer Verschiebung danach.
    //
    // WARUM DAS BESSER IST ALS EIN NACHLAUF: ein Nachlauf veraendert die Linie, NACHDEM die
    // Zielfunktion sie bewertet hat. Das Ergebnis ist dann weder das Optimum noch bewertet -
    // gemessen kostete die Kurvenoeffnung das Rundenzeitmodell rund 4 Sekunden, ohne dass
    // irgendwo stand, dass sie es tut. Eine Schranke im Suchraum ist dieselbe Zusage,
    // nachgerechnet.
    //
    // Ohne Layout bleiben die alten Verfahren, und dort ist die Zeit noch nachzurechnen:
    // lineGeradenVerbinden braucht Kacheln, also aendert es dort nichts, aber die Zeit aus
    // dem Optimierer beschreibt die ausgegebene Linie.
    if (!mitLayout && m !== 'neon4') {
      const prof = lapTimeOf(
        pts.map((p, i) => [p.x + nrm[i].x * line.alpha[i], p.y + nrm[i].y * line.alpha[i]]),
        !!o.closed, o);
      line.lapTime = prof.time;
      line.v = prof.v;
    }
    // ---- DIE ENGSTELLE SCHREIBT IHRE EIGENE LINIE ---------------------------------
    //
    // BESTELLT: "Engstelle: [...] am Anfang ganz rechts fahren, dann ganz links."
    //
    // UEBER ALLEN MODELLEN, und das ist Absicht: das ist keine Geschmacksfrage der
    // Ideallinie, sondern die Form des Teils. Ein Modell, das hier etwas anderes moechte,
    // moechte durch die Absperrung. Deshalb steht der Griff hier, NACH der Modellwahl, und
    // gilt fuer alle vier - so wie die Kachelart auch nicht vom Modell abhaengt.
    //
    // ---- VORSICHT MIT DEM VORZEICHEN, ich bin gerade selbst darauf hereingefallen ----
    //
    // Im LENKBEFEHL (Byte 7) ist rechts positiv. In alpha NICHT: alpha misst entlang der
    // Normale, und trackNormals() dreht die Tangente um -90 Grad, zeigt also nach LINKS.
    // Deshalb zeichnet die Boxenausbuchtung mit SIDE = -1 auf die rechte Seite, und deshalb
    // steht in ghostLineOffset ein Minus vor alpha.
    //
    // "Ganz rechts" heisst hier also alpha = -gr, "ganz links" alpha = +gr. Wer die beiden
    // Vorzeichenwelten verwechselt, bekommt eine Engstelle, die genau falsch herum faehrt -
    // und sie sieht auf dem Bild plausibel aus, weil sie immer noch von einer Seite zur
    // anderen geht.
    //
    // Der Wechsel laeuft ueber die mittleren 40 Prozent der Kachel und nicht sprunghaft in
    // der Mitte: ein Sprung in der Linie ist ein Sprung im Lenkbefehl, und die Querfuehrung
    // (die Ratenbegrenzung in ghostTick) braucht Weg, um ihm zu folgen.
    //
    // ---- 40 PROZENT SIND KNAPP, UND ZWAR NACHGEMESSEN -----------------------------
    //
    // In der laufenden Simulation braucht ein Ghost 990 ms fuer die Engstelle. Zwei
    // Einheiten Querlage in 40 Prozent davon sind rund 5 Einheiten je Sekunde verlangt;
    // ghostCfg.querTempo erlaubt ab Werk 4,0. Gemessen kam die Fuehrung auf 3,82 - sie
    // laeuft also AM ANSCHLAG, und deshalb erreicht die Lage +0,93 / -0,90 statt genau
    // +1 / -1. Das sieht man nicht, und weich ist es dadurch auch.
    //
    // WAS DARAUS FOLGT, und es steht hier, weil es sonst niemand merkt: wer das Quertempo
    // herunterstellt, bekommt eine flachere Engstelle. Bei 2,0 - dem alten Vorgabewert -
    // waere es noch etwa die halbe Breite. Eine breitere Rampe waere dagegen die falsche
    // Antwort: sie wuerde die Zeit verkuerzen, in der das Auto wirklich ganz aussen steht,
    // und genau die war bestellt.
    if (o.tiles && o.tiles.length) {
      const gr = (o.limit !== undefined ? o.limit : TRACK_HALF_W - 3);
      for (let idx = 0; idx < o.tiles.length; idx++) {
        if (!o.tiles[idx] || o.tiles[idx].type !== TILE_TYPE.ENGE) continue;
        const treffer = [];
        for (let i = 0; i < pts.length; i++) if (pts[i].tile === idx) treffer.push(i);
        if (treffer.length < 2) continue;
        for (let k = 0; k < treffer.length; k++) {
          const u = k / (treffer.length - 1);        // 0 am Anfang, 1 am Ende
          // Rampe: bis 0,30 ganz rechts, ab 0,70 ganz links, dazwischen linear.
          const f = Math.max(0, Math.min(1, (u - 0.30) / 0.40));
          line.alpha[treffer[k]] = gr * (2 * f - 1);   // -gr = rechts  ->  +gr = links
        }
      }
    }
    line.span = Math.max(...line.alpha.map(Math.abs));
    line.exit = lineExitStaerke;
    return line;
  }

  // ---- Generic line chart -> SVG string ----
  // Same contract as renderTrackPreview below: build a template string, let the caller
  // inject it, size the viewBox to the data and NEVER measure the DOM. Not measuring is
  // what makes it safe to render into the Doku tab while that tab is still hidden.
  function renderLineChart(o) {
    const W = 640, H = o.height || 250, L = 58, R = 16, T = 14, B = 34;
    const xs = o.series.flatMap(s => s.points.map(p => p[0]));
    const ys = o.series.flatMap(s => s.points.map(p => p[1]));
    const x0 = o.xMin !== undefined ? o.xMin : Math.min(...xs);
    const x1 = o.xMax !== undefined ? o.xMax : Math.max(...xs);
    const y0 = o.yMin !== undefined ? o.yMin : Math.min(0, Math.min(...ys));
    const y1 = o.yMax !== undefined ? o.yMax : Math.max(...ys) * 1.08;
    const sx = v => L + (v - x0) / ((x1 - x0) || 1) * (W - L - R);
    const sy = v => H - B - (v - y0) / ((y1 - y0) || 1) * (H - T - B);
    let g = '';
    for (let i = 0; i <= 4; i++) {
      const v = x0 + (x1 - x0) * i / 4, X = sx(v);
      g += `<line x1="${X.toFixed(1)}" y1="${T}" x2="${X.toFixed(1)}" y2="${H - B}" stroke="#454d5e" stroke-width="1"/>`
         + `<text x="${X.toFixed(1)}" y="${H - B + 15}" text-anchor="middle" font-size="10" fill="#a9b2c4">${(+v.toFixed(1))}</text>`;
      const w = y0 + (y1 - y0) * i / 4, Y = sy(w);
      g += `<line x1="${L}" y1="${Y.toFixed(1)}" x2="${W - R}" y2="${Y.toFixed(1)}" stroke="#454d5e" stroke-width="1"/>`
         + `<text x="${L - 6}" y="${(Y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#a9b2c4">${(+w.toFixed(2))}</text>`;
    }
    let paths = '';
    for (const s of o.series) {
      const d = s.points.map((p, i) => `${i ? 'L' : 'M'} ${sx(p[0]).toFixed(1)} ${sy(p[1]).toFixed(1)}`).join(' ');
      paths += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}"`
             + `${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round"/>`;
      if (s.label) {
        // DIE BESCHRIFTUNG KIPPT NACH INNEN, wenn sie sonst aus dem Bild laeuft. Sie sitzt am
        // LETZTEN Punkt der Kurve, und der liegt am rechten Rand der Zeichenflaeche - rechts
        // daneben sind nur noch R = 16 Einheiten. Gemessen ragten "1000/min" und "km/h"
        // damit ueber den viewBox-Rand und wurden abgeschnitten; auf einem 320-px-Schirm
        // waren das 11 sichtbare Pixel.
        //
        // Die Textbreite wird GESCHAETZT, mit 0,54 em je Zeichen. Das ist keine Messung -
        // im SVG-Text gibt es zur Bauzeit keine -, aber eine Ueberschaetzung fuer diese
        // Schrift, und Ueberschaetzen ist hier die richtige Richtung: im Zweifel kippt die
        // Beschriftung nach innen, und dort steht sie immer richtig.
        const last = s.points[s.points.length - 1];
        const bx = sx(last[0]);
        const breit = String(s.label).length * 0.54 * 10;
        const innen = bx + 4 + breit > W - 2;
        paths += `<text x="${(innen ? bx - 4 : bx + 4).toFixed(1)}" y="${(sy(last[1]) + 3).toFixed(1)}"`
               + ` text-anchor="${innen ? 'end' : 'start'}"`
               + ` font-size="10" font-weight="700" fill="${s.color}">${s.label}</text>`;
      }
    }
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:640px;height:auto" aria-label="${o.ariaLabel || ''}">`
      + `<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="#14161c"/>${g}${paths}`
      + `<text x="${(L + (W - R)) / 2}" y="${H - 4}" text-anchor="middle" font-size="10.5" fill="#f4f6fb">${o.xLabel}</text>`
      + `<text x="12" y="${(T + H - B) / 2}" text-anchor="middle" font-size="10.5" fill="#f4f6fb"`
      + ` transform="rotate(-90 12 ${(T + H - B) / 2})">${o.yLabel}</text></svg>`;
  }

  // Gears are an ORDINAL quantity, so they get a lightness ramp rather than five unrelated
  // hues, and each line is labelled at its end instead of needing a separate legend.
  // Lightness runs 48..86 %, not 18..64. The plot area is #14161c, i.e. about 9 % lightness,
  // so the old first gear was almost exactly the background: dark lines on a dark field. The
  // charts were not broken, they were invisible.
  function gearColor(i, n) {
    const l = 48 + (i / Math.max(1, n - 1)) * 38;
    return `hsl(212 85% ${l}%)`;
  }


  function renderDrivetrainCharts() {
    if (!$('doku-chart-torque')) return;
    const e = physEngine, cfg = e.config;
    const A = e.accelScale();

    // 1) Engine torque against RPM — read straight from the live table.
    const tq = [];
    for (let r = 1500; r <= 9000; r += 100) tq.push([r, torqueAt(r)]);
    $('doku-chart-torque').innerHTML = renderLineChart({
      series: [{ points: tq, color: '#5aa9ff' }],
      xLabel: 'Motordrehzahl (1/min)', yLabel: 'Drehmoment (Faktor)',
      yMin: 0, yMax: 1.1, ariaLabel: 'Drehmoment über Drehzahl',
    });

    // 2) Wheel thrust per gear against road speed, and 3) the acceleration that leaves
    // once the resistances are subtracted. Both are sampled from the SAME functions the
    // car is driven by, so they cannot drift away from actual behaviour.
    const thrust = [], accel = [];
    cfg.gears.forEach((g, i) => {
      const pts = [], apts = [];
      const band = e.gearBand(i);
      for (let v = 0; v <= cfg.topSpeedKmh; v += cfg.topSpeedKmh / 80) {
        const th = e.thrustAt(v, i, 1, A);
        pts.push([v, th / A]);
        apts.push([v, th - e.resistAt(v, A, true)]);
      }
      const col = gearColor(i, cfg.gears.length);
      thrust.push({ points: pts, color: col, label: String(i + 1) });
      accel.push({ points: apts, color: col, label: String(i + 1) });
    });
    const coast = [];
    for (let v = 0; v <= cfg.topSpeedKmh; v += cfg.topSpeedKmh / 40) coast.push([v, -e.resistAt(v, A, false)]);
    accel.push({ points: coast, color: '#a9b2c4', dash: '4 3', width: 1.5, label: 'Rollen' });
    const brake = [];
    for (let v = 0; v <= cfg.topSpeedKmh; v += cfg.topSpeedKmh / 40) {
      brake.push([v, -(cfg.brakeDecelBase + cfg.brakeDecelAero * (v / cfg.topSpeedKmh))]);
    }
    accel.push({ points: brake, color: '#ff5c5c', dash: '4 3', width: 1.5, label: 'Bremse' });

    $('doku-chart-thrust').innerHTML = renderLineChart({
      series: thrust, xLabel: 'Geschwindigkeit (km/h)', yLabel: 'Radzugkraft (relativ)',
      yMin: 0, ariaLabel: 'Radzugkraft je Gang über Geschwindigkeit',
    });
    $('doku-chart-accel').innerHTML = renderLineChart({
      series: accel, xLabel: 'Geschwindigkeit (km/h)', yLabel: 'Beschleunigung (km/h pro s)',
      ariaLabel: 'Beschleunigung je Gang über Geschwindigkeit',
    });

    // 4) The launch itself, from the very integrator that solves the 0-auf-Vmax slider.
    const sim = e.simulateLaunch(cfg.accelCalibration, true);
    if (sim.trace && sim.trace.length > 1) {
      const step = Math.max(1, Math.floor(sim.trace.length / 220));
      const v = [], rp = [];
      for (let i = 0; i < sim.trace.length; i += step) {
        const p = sim.trace[i];
        v.push([p.t, p.v]);
        rp.push([p.t, e.rpmRawAt(p.v, p.gear) / 1000]);
      }
      $('doku-chart-launch').innerHTML = renderLineChart({
        series: [{ points: v, color: '#5aa9ff', label: 'km/h' },
                 { points: rp, color: '#ff5c5c', dash: '3 3', label: '1000/min' }],
        xLabel: 'Zeit seit Vollgas (s)', yLabel: 'km/h  bzw.  Drehzahl / 1000',
        yMin: 0, ariaLabel: 'Geschwindigkeit und Drehzahl über der Zeit',
      });
    }

    $('doku-chart-params').textContent =
      `Gezeichnet aus den aktuellen Einstellungen: Vmax ${cfg.topSpeedKmh.toFixed(1)} km/h, `
      + `0-auf-100-Anzeige ${cfg.launchAnchorTimeS.toFixed(1)} s (gemessen ${sim.time.toFixed(2)} s), `
      + `Ausrollen x${cfg.coastDragPerS.toFixed(2)} auf `
      + `${cfg.coastRollDecel.toFixed(2)}+${cfg.coastEngineDecel.toFixed(2)}·u`
      + `+${cfg.coastAeroDecel.toFixed(2)}·u², `
      + `Bremse ${cfg.brakeDecelBase.toFixed(2)}+${cfg.brakeDecelAero.toFixed(2)}·v km/h/s, `
      + `Kalibrierfaktor ${cfg.accelCalibration.toFixed(3)}. Gangbaender: `
      + cfg.gears.map((g, i) => `${i + 1}. bis ${(g.topFrac * cfg.topSpeedKmh).toFixed(2)}`).join(', ') + ' km/h.';
    drivetrainChartsDirty = false;
  }

  // ---- Track drawing ----
  // Two modes from one function. `detailed` draws a real roadway for the editor: black
  // surface, white joints between elements, kerbs, ideal line. Without it you get the thin
  // line the dashboard minimap needs, where a 220px map has no room for any of that.
  //
  // Kerb colours follow the direction of travel: LEFT is blue/white, RIGHT is red/white.
  // BESTELLT (erste Runde): "im Strecken-Editor sind die blaue und rote Randbegrenzung
  // vertauscht angegeben" - damals geprueft: Code und Selbsttest stimmten miteinander
  // ueberein (rot links, blau rechts), nur zwei Kommentare behaupteten das Gegenteil, also
  // wurden nur die Kommentare berichtigt.
  // BESTELLT (zweite Runde, nach Gegenpruefung am echten Auto): "Linker Rand soll blau und
  // rechter Rand rot in Fahrtrichtung sein, das ist noch verkehrt herum." Diesmal war die
  // Uebereinstimmung selbst falsch herum - jetzt sind Farbzuordnung UND Kommentare
  // gedreht (kerbLeft/kerbRight weiter unten).
  // They are drawn as a solid white line with a dashed coloured line on top, which is how a
  // real kerb alternates, and it needs no per-block geometry.
  // How hard a car would be braking at each sample of a path, 0 = on the power,
  // 1 = braking hard. Simple by design (first version): look a fixed distance ahead and
  // compare the curvature there with the curvature here. Getting tighter means brake.
  //
  // Curvature from three consecutive points via the circumradius: k = 4A / (a*b*c), with A
  // the triangle area. That is exact for a circle through the three points and needs no
  // derivatives, which matters because the samples are not evenly spaced.
  const BRAKE_LOOKAHEAD = 6;     // samples; ~ half a tile at TRACK_SAMPLES_PER_TILE
  const BRAKE_SMOOTH = 4;        // samples of moving average, so the colour does not flicker

  function pathCurvature(pathPts, closed) {
    const n = pathPts.length;
    const at = (i) => pathPts[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
    const out = new Array(n).fill(0);
    // ---- ENTARTETE ABSTAENDE ZAEHLEN NICHT ------------------------------------------
    //
    // Auf einer GESCHLOSSENEN Runde ist der letzte Abtastpunkt derselbe wie der erste -
    // gemessen ein Abstand von 0,0000 bei einem mittleren Abstand von 2,857 Einheiten. Der
    // Kreis durch drei Punkte, von denen zwei zusammenfallen, hat den Radius null, und die
    // Formel unten liefert dort einen riesigen Wert.
    //
    // GEMESSEN, bevor diese Schranke stand: auf SHG4HG3 kam an dieser einen Stelle eine
    // Kruemmung von 0,6999 heraus, waehrend die beiden Haarnadeln bei 0,12 und 0,13 liegen.
    // Das FUENFFACHE einer Haarnadel, an einer Geraden, allein aus einem doppelten Punkt.
    //
    // Zwei Verbraucher haben das geglaubt: brakeProfile() zeichnete an Start/Ziel eine
    // Bremsung, die es nicht gibt, und die Scheitelsuche des Kurvenausgangs fand nur diesen
    // einen "Scheitel" - ihre Schwelle war ein Anteil von kMax, und kMax war das Artefakt.
    //
    // Die alte Schranke (a*b*c < 1e-6) greift nicht: bei a = 0 und b = c = 2,857 ist das
    // Produkt null, aber bei a = 0,001 ist es 8e-3 und damit darueber. Gebraucht wird eine
    // RELATIVE Schranke, und der Bezug ist der mittlere Abstand dieses Pfades.
    let summe = 0;
    for (let i = 0; i + 1 < n; i++) {
      summe += Math.hypot(pathPts[i + 1][0] - pathPts[i][0],
                          pathPts[i + 1][1] - pathPts[i][1]);
    }
    const mittel = n > 1 ? summe / (n - 1) : 0;
    const klein = Math.max(1e-9, mittel * 0.05);
    for (let i = 0; i < n; i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1);
      const a = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const b = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const c = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]);
      if (a < klein || b < klein) continue;      // bleibt 0: hier ist nichts zu messen
      const area2 = Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]));
      out[i] = (a * b * c) < 1e-6 ? 0 : (2 * area2) / (a * b * c);
    }
    return out;
  }

  function brakeProfile(pathPts, closed) {
    const n = pathPts.length;
    const k = pathCurvature(pathPts, closed);
    const kMax = Math.max(1e-9, ...k);
    const at = (i) => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const raw = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      // Braking demand is the RISE in curvature ahead, normalised. A corner already being
      // held at constant radius needs no braking — that is why this is a difference and
      // not simply "curvature is high".
      const rise = k[at(i + BRAKE_LOOKAHEAD)] - k[i];
      raw[i] = Math.max(0, Math.min(1, rise / (kMax * 0.55)));
    }
    // Moving average, or single noisy samples would speckle the line red.
    const out = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let d = -BRAKE_SMOOTH; d <= BRAKE_SMOOTH; d++) sum += raw[at(i + d)];
      out[i] = sum / (2 * BRAKE_SMOOTH + 1);
    }
    return out;
  }

  // Green through amber to red. Interpolated in RGB, which is crude colour science but
  // exactly right here: the amber midpoint is what makes the transition read as gradual.
  function brakeColour(v) {
    const t = Math.max(0, Math.min(1, v));
    const stops = [[0, 70, 209, 127], [0.5, 232, 176, 46], [1, 214, 45, 45]];
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i + 1 < stops.length; i++) {
      if (t >= stops[i][0] && t <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; }
    }
    const f = (t - a[0]) / Math.max(1e-9, b[0] - a[0]);
    const mix = (i) => Math.round(a[i] + (b[i] - a[i]) * f);
    return `rgb(${mix(1)},${mix(2)},${mix(3)})`;
  }

  // ====================================================================================
  // DIE KAROSSERIE, MASSSTABSGETREU
  // ====================================================================================
  //
  // Gemessen am Fahrzeug: 95 mm lang mit Spoiler, 38 mm breit. Alles andere folgt aus den
  // Bahnmassen, die schon hier stehen - TRACK_UNITS_PER_CM = 40/43 rechnet Zentimeter in
  // Zeichnungseinheiten:
  //
  //     Auto            9,5 cm  ->  8,84 Einheiten lang
  //                     3,8 cm  ->  3,54 Einheiten breit
  //     Bahn           25,0 cm  ->  23,26 Einheiten
  //     Kachel         43,0 cm  ->  40,00 Einheiten
  //
  // Zwei Zahlen daraus sind der eigentliche Gewinn, und beide waren vorher nicht sichtbar:
  //
  //   ZWEI AUTOS NEBENEINANDER brauchen 30,4 Prozent der Bahnbreite. Es ist also reichlich
  //   Platz - wer sich rammt, tut es nicht aus Enge.
  //
  //   EIN AUTO IST 22 PROZENT EINER KACHEL lang. Der Abstandshalter rechnete in Kacheln
  //   (SPICE_GAP_MIN = 0,7), das sind also gut drei Fahrzeuglaengen. Jetzt ist die
  //   Fahrzeuglaenge eine Zahl und kein Gefuehl.
  //
  // DER BISHERIGE PUNKT WAR IRREFUEHREND: Radius 3,2 sind 6,9 cm Durchmesser - breiter als
  // das Auto ist (3,8) und kuerzer als es lang ist (9,5). Er behauptete also ein rundes
  // Fahrzeug, das quer zu dick und laengs zu kurz war, und verschwieg die Fahrtrichtung.
  const AUTO_LANG_CM = 9.5;
  const AUTO_BREIT_CM = 3.8;
  const AUTO_LANG = AUTO_LANG_CM * TRACK_UNITS_PER_CM;
  const AUTO_BREIT = AUTO_BREIT_CM * TRACK_UNITS_PER_CM;
  // Der Spoiler ist in den 95 mm ENTHALTEN und keine Zugabe. Er wird als Balken am Heck
  // gezeichnet, damit man die Fahrtrichtung sieht - bei 8,8 Einheiten Laenge auf einer
  // Karte von 200 Einheiten Breite ist das der einzige Weg, sie zu erkennen.
  const AUTO_SPOILER = 1.4;

  // ---- Die Silhouetten der Kartenautos (v1.2.9) ------------------------------------
  //
  // BESTELLT: "Erstelle Silhouetten (obere Draufsicht) fuer diese Autotypen: Porsche, Ford,
  // BMW, Ferrari (siehe Bild) + die existierende F1-Silhouette ... und mach, dass sie die
  // Farbe haben, die ich im Menue auswaehle". Vorlage sind die GT3-Wagen der HYBRID-Reihe:
  // 911 GT3 R, Mustang GT3, M4 GT3, 296 GT3, alle mit grossem Heckfluegel.
  //
  // Gezeichnet in eigenen Einheiten: x von -50 (Heck) bis +50 (Front), y von -20 bis +20.
  // Das Seitenverhaeltnis ist das des Autos (95 x 38 mm), also passt EIN Faktor fuer beide
  // Achsen, und er steht mit im transform der Autogruppe - keine zweite Gruppe mit eigenem
  // transform, denn die Sonden zaehlen Gruppen mit transform als Autos.
  //
  // Die Karosserie traegt class="auto-koerper" und die Autofarbe; alles Dunkle darauf
  // (Scheiben, Fluegel, Luftauslaesse) ist halbdurchsichtiges Schwarz und nimmt so jede Farbe
  // mit. Modelle ohne eigene Form behalten das Rechteck mit Spoiler.
  const AUTO_FORM_SKALA = AUTO_LANG / 100;
  const AUTO_DUNKEL = '#0b0c0f';

  // Halbe Umrisslinie (y >= 0) von der Front zum Heck -> gespiegelt und als geschlossener
  // Catmull-Rom-Pfad geglaettet. Einmal beim Laden gerechnet, nicht je Bild.
  function autoGeschlossen(p) {
    const n = p.length, f = (v) => +v.toFixed(2);
    let d = 'M' + p[0][0] + ',' + p[0][1];
    for (let i = 0; i < n; i++) {
      const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
      d += 'C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ',' + f(p1[1] + (p2[1] - p0[1]) / 6)
         + ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ',' + f(p2[1] - (p3[1] - p1[1]) / 6)
         + ' ' + p2[0] + ',' + p2[1];
    }
    return d + 'Z';
  }
  const autoUmriss = (halb) => autoGeschlossen(halb.concat(halb.slice(1, -1).reverse().map(([x, y]) => [x, -y])));
  const autoGespiegelt = (p) => p.map(([x, y]) => [x, -y]);
  const autoPfad = (d, fill, op) => `<path d="${d}" fill="${fill}"${op ? ` opacity="${op}"` : ''}/>`;
  const autoRechteck = (x, y, w, h, fill, op, rx) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx || 0}" fill="${fill}"${op ? ` opacity="${op}"` : ''}/>`;
  // Paarweise: oben und gespiegelt unten.
  const autoPaar = (x, y, w, h, fill, op, rx) => autoRechteck(x, y, w, h, fill, op, rx) + autoRechteck(x, -y - h, w, h, fill, op, rx);
  // Der GT3-Heckfluegel: Blatt quer ueber fast die ganze Breite, dazu Endplatten.
  const autoFluegel = (x, breite, tiefe) =>
    autoRechteck(x, -breite, tiefe, 2 * breite, AUTO_DUNKEL, 0.85, 1)
    + autoPaar(x - 0.5, breite - 1.2, tiefe + 1, 2.4, AUTO_DUNKEL, 0.95, 0.6);

  const AUTO_FORMEN = (() => {
    const formen = {};
    // ---- Porsche 911 GT3 R: runde Front mit den Scheinwerfern auf den Kotfluegeln, schmale
    // Taille, breite Hueften hinten, langes Fliessheck bis zum Fluegel.
    {
      const k = autoUmriss([[49, 0], [49.4, 4], [48.6, 8.5], [46.6, 12.6], [43, 15.6], [37, 17.6], [30, 17.9],
        [22, 16.6], [12, 16.0], [0, 16.4], [-10, 17.6], [-19, 19.4], [-30, 19.8], [-39, 19.0], [-45.5, 16.6],
        [-49, 12], [-50, 6], [-50, 0]]);
      const glas = autoUmriss([[16, 0], [15.4, 7], [13.2, 11.6], [8, 12.6], [-2, 12.4], [-12, 11.4], [-21, 9.2],
        [-27, 5.6], [-29, 0]]);
      const dach = autoUmriss([[8, 0], [7.4, 10.4], [-2, 11.4], [-12, 10.4], [-17.5, 7], [-19, 0]]);
      const lichtP = [[47.6, 10.2], [46.2, 13.4], [43.6, 15.2], [41, 14.2], [41.4, 11.8], [44.2, 10]];
      const licht = autoGeschlossen(lichtP), licht2 = autoGeschlossen(autoGespiegelt(lichtP));
      formen.porsche911 = (farbe, rand) =>
        `<path class="auto-koerper" d="${k}" fill="${farbe}" stroke="#fff" stroke-width="${rand}"/>`
        + autoPfad(glas, AUTO_DUNKEL, 0.6) + autoPfad(dach, farbe)
        + autoPfad(licht, '#fff', 0.85) + autoPfad(licht2, '#fff', 0.85)
        // Motordeckel mit Luftschlitzen zwischen Heckscheibe und Fluegel.
        + [0, 1, 2, 3].map((i) => autoRechteck(-33 - i * 2.2, -6.5, 1.1, 13, AUTO_DUNKEL, 0.5, 0.4)).join('')
        + autoRechteck(47, -9, 2.4, 18, AUTO_DUNKEL, 0.5, 1)
        + autoFluegel(-48.5, 18.6, 5.5);
    }
    // ---- Ford Mustang GT3: lange Haube mit zwei grossen Auslaessen, kantige Front,
    // gerade Flanken, Kabine weit hinten, kurzes Heck mit hohem Fluegel.
    {
      const k = autoUmriss([[50, 0], [50, 8], [49.2, 13.4], [46.6, 17], [40, 18.8], [31, 19.2], [22, 18.4],
        [10, 18.0], [-6, 18.0], [-18, 18.4], [-27, 19.4], [-37, 19.4], [-45, 18], [-49.2, 14], [-50, 8], [-50, 0]]);
      const glas = autoUmriss([[4, 0], [3, 10.6], [-2, 13.8], [-12, 14.2], [-22, 13.6], [-28.5, 11.4], [-30.5, 0]]);
      const dach = autoUmriss([[-3, 0], [-3.6, 12.8], [-12, 13.2], [-19.5, 12.4], [-21, 0]]);
      formen.fordmustang = (farbe, rand) =>
        `<path class="auto-koerper" d="${k}" fill="${farbe}" stroke="#fff" stroke-width="${rand}"/>`
        + autoPfad(glas, AUTO_DUNKEL, 0.6) + autoPfad(dach, farbe)
        // Haubenauslaesse und breiter Grill.
        + autoPaar(22, 3.4, 13, 5.2, AUTO_DUNKEL, 0.6, 1.6)
        + autoRechteck(47.4, -11, 2.6, 22, AUTO_DUNKEL, 0.6, 1)
        // Scheinwerfer als schmale Schlitze an den Ecken.
        + autoPaar(44, 13.2, 4.8, 2.4, '#fff', 0.85, 1)
        + autoFluegel(-47.5, 18.8, 6);
    }
    // ---- BMW M4 GT3: kantig, grosse Doppelniere mitten in der Front, Haube mit Auslaessen,
    // Kiemen hinter dem Vorderrad, Kabine mittig, breiter Fluegel.
    {
      const k = autoUmriss([[50, 0], [50, 9], [49, 14.4], [46, 17.8], [39, 19.4], [30, 19.6], [21, 18.6],
        [10, 18.0], [-6, 18.0], [-18, 18.6], [-28, 19.6], [-38, 19.6], [-45.5, 18], [-49.4, 14], [-50, 8], [-50, 0]]);
      const glas = autoUmriss([[9, 0], [7.6, 11.4], [2, 14.2], [-10, 14.4], [-21, 13.4], [-27, 10.6], [-28.6, 0]]);
      const dach = autoUmriss([[1.5, 0], [1, 13], [-10, 13.4], [-18, 12.2], [-19.6, 0]]);
      formen.bmw = (farbe, rand) =>
        `<path class="auto-koerper" d="${k}" fill="${farbe}" stroke="#fff" stroke-width="${rand}"/>`
        + autoPfad(glas, AUTO_DUNKEL, 0.6) + autoPfad(dach, farbe)
        // Doppelniere: zwei hohe, dunkle Felder mitten vorn.
        + autoPaar(44.6, 0.9, 5.4, 6.4, AUTO_DUNKEL, 0.8, 1.2)
        + autoPaar(26, 2.2, 10, 3.6, AUTO_DUNKEL, 0.5, 1.2)
        + autoPaar(19, 15.6, 4.4, 2.2, AUTO_DUNKEL, 0.55, 0.6)
        + autoPaar(45.2, 13.4, 4, 3, '#fff', 0.85, 1)
        + autoFluegel(-48, 19.2, 6);
    }
    // ---- Ferrari 296 GT3: Mittelmotor-Keil - spitze Nase mit Auslass, Kabine weit vorn,
    // schmale Taille mit Lufteinlaessen, sehr breite Hueften, Motordeckel mit Lamellen.
    {
      const k = autoUmriss([[50, 0], [49.4, 4.4], [47.4, 9], [43.6, 13.4], [37.6, 16.8], [30, 18.2], [22, 17.2],
        [14, 15.4], [5, 15.4], [-5, 17.6], [-15, 19.6], [-27, 20], [-38, 19.4], [-45.5, 17], [-49.4, 12], [-50, 6], [-50, 0]]);
      const glas = autoUmriss([[24, 0], [22.6, 7], [18.4, 10.6], [10, 11.6], [0, 11], [-6, 8.4], [-8.4, 0]]);
      const dach = autoUmriss([[12, 0], [11.2, 10.2], [2, 10.4], [-2.6, 7.6], [-3.6, 0]]);
      formen.ferrari = (farbe, rand) =>
        `<path class="auto-koerper" d="${k}" fill="${farbe}" stroke="#fff" stroke-width="${rand}"/>`
        + autoPfad(glas, AUTO_DUNKEL, 0.6) + autoPfad(dach, farbe)
        // Nasenauslass, Seiteneinlaesse, Lamellen auf dem Motordeckel.
        + autoRechteck(33, -4.5, 9, 9, AUTO_DUNKEL, 0.55, 2)
        + '<path d="M9,15.6 L-2,13.2 L-6,17.2 Z M9,-15.6 L-2,-13.2 L-6,-17.2 Z" fill="' + AUTO_DUNKEL + '" opacity=".7"/>'
        + [0, 1, 2, 3, 4].map((i) => autoRechteck(-14 - i * 4, -8, 1.8, 16, AUTO_DUNKEL, 0.5, 0.6)).join('')
        + '<path d="M47,9.4 L41,13.8 L42.6,10 Z M47,-9.4 L41,-13.8 L42.6,-10 Z" fill="#fff" opacity=".85"/>'
        + autoFluegel(-48.5, 19, 5.5);
    }
    // ---- Formelwagen (Modell Red Bull): unveraendert aus dem Vorschlag, der gefiel.
    {
      const k = autoUmriss([[47, 0], [45, 2.6], [30, 4.2], [20, 5.8], [10, 9], [0, 12], [-14, 12.2], [-24, 8],
        [-34, 5.5], [-42, 4.5], [-46, 0]]);
      formen.redbull = (farbe, rand) =>
        `<path class="auto-koerper" d="${k}" fill="${farbe}" stroke="#fff" stroke-width="${rand}"/>`
        + (autoPaar(29, 12, 11, 7.5, '#000', 0, 2) + autoPaar(-43, 11, 13, 8.8, '#000', 0, 2))
          .replace(/\/>/g, ` stroke="#fff" stroke-width="${(0.7 * rand).toFixed(2)}" stroke-opacity=".7"/>`)
        + autoRechteck(43, -19, 7, 38, farbe, 0, 1) + autoPaar(43, 17, 7, 2, AUTO_DUNKEL, 0.7, 0.5)
        + autoRechteck(-50, -12, 6, 24, farbe, 0, 1) + autoRechteck(-50, -12, 1.8, 24, AUTO_DUNKEL, 0.6, 0.5)
        + `<ellipse cx="2" cy="0" rx="7" ry="4.2" fill="${AUTO_DUNKEL}" opacity=".75"/>`
        + `<path d="M12,0 C9,-5 -2,-5.5 -5,-4.5 M12,0 C9,5 -2,5.5 -5,4.5" fill="none" stroke="${AUTO_DUNKEL}" stroke-width="1.6" opacity=".8"/>`;
    }
    return formen;
  })();

  // Das Innere einer Autogruppe: Silhouette des Modells oder das bisherige Rechteck. Der Rand
  // ist 0,5 Karteneinheiten wie bisher, in Silhouetten-Einheiten also 0,5 / Faktor.
  function autoFormInnen(modell, farbe) {
    const f = AUTO_FORMEN[modell];
    if (f) return f(farbe, +(0.5 / AUTO_FORM_SKALA).toFixed(2));
    const L = AUTO_LANG, B = AUTO_BREIT;
    return `<rect class="auto-koerper" x="${(-L / 2).toFixed(2)}" y="${(-B / 2).toFixed(2)}" `
         + `width="${L.toFixed(2)}" height="${B.toFixed(2)}" rx="0.8" `
         + `fill="${farbe}" stroke="#fff" stroke-width="0.5"/>`
         + `<rect x="${(-L / 2).toFixed(2)}" y="${(-B / 2).toFixed(2)}" `
         + `width="${AUTO_SPOILER.toFixed(2)}" height="${B.toFixed(2)}" `
         + `fill="#0b0c0f" opacity="0.55"/>`;
  }
  // Der Massstab gehoert in den transform der Autogruppe, aber nur fuer Silhouetten.
  const autoFormSkala = (modell, gross) => {
    const k = (AUTO_FORMEN[modell] ? AUTO_FORM_SKALA : 1) * (gross || 1);
    return k === 1 ? '' : ' scale(' + k.toFixed(4) + ')';
  };

  // v1.9.32: EIN Zeichner fuer alle Karten, was in der Autogruppe steht (Uebersicht, Cockpit, Info-Screen: karteAutosSetzen;
  // Editor: renderTrackPreview). BESTELLT: "Er soll im Streckenlayout angezeigt werden als "Schatten" des Vorbildes." und
  // "markiere jeweils, welche Autos bei einem selbst mitfahren und welche nicht":
  //   faehrt bei dir          volle Karosserie
  //   Online-Gegner           volle Karosserie mit gestricheltem Ring (bernsteinfarben: neben der Bahn)
  //   NPC eines anderen       hohl (nur Umriss) mit duennem gestricheltem Ring
  //   Zwilling                Schatten seines Vorbilds: dieselbe Farbe, durchscheinend, etwas kleiner, ohne Ring
  const AUTO_SCHATTEN_ALPHA = 0.5, AUTO_SCHATTEN_GROESSE = 0.82, AUTO_SCHATTEN_FREI = 11;
  function autoMarkeForm(a) {
    return (a.modell || '') + '|' + (a.farbe || '#ff5c5c') + (a.fern ? (a.abseits ? '|eo|ab' : '|eo') : '') + (a.npcFern ? '|npc' : '')
      + (a.zwilling ? '|schatten' : '') + (a.titel ? '|' + a.titel : '');
  }
  function autoMarkeInnen(a) {
    const farbe = a.farbe || '#ff5c5c', k = AUTO_FORMEN[a.modell] ? 1 / AUTO_FORM_SKALA : 1;   // Silhouetten liegen in einem groben Massstab
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const titel = a.titel ? '<title>' + esc(a.titel) + '</title>' : '';
    const ring = (r, f, w, d) => '<circle cx="0" cy="0" r="' + (r * k).toFixed(1) + '" fill="none" stroke="' + f + '" stroke-width="' + (w * k).toFixed(2)
      + '" stroke-dasharray="' + d.map((x) => (x * k).toFixed(1)).join(' ') + '"/>';
    const L = AUTO_LANG * k, B = AUTO_BREIT * k;
    const umriss = (w) => '<rect x="' + (-L / 2).toFixed(2) + '" y="' + (-B / 2).toFixed(2) + '" width="' + L.toFixed(2) + '" height="' + B.toFixed(2)
      + '" rx="' + (0.8 * k).toFixed(2) + '" fill="none" stroke="' + farbe + '" stroke-width="' + (w * k).toFixed(2) + '"/>';
    if (a.zwilling) return titel + '<g class="auto-schatten" opacity="' + AUTO_SCHATTEN_ALPHA + '">' + autoFormInnen(a.modell, farbe) + '</g>';
    if (a.npcFern) return titel + ring(7, '#38bdf8', 0.9, [1.4, 2]) + '<g opacity="0.18">' + autoFormInnen(a.modell, farbe) + '</g>' + umriss(1.3);
    return titel + (a.fern ? ring(8.5, a.abseits ? '#ffb02e' : '#38bdf8', 1.6, [2.5, 1.8]) : '') + autoFormInnen(a.modell, farbe);
  }
  // Verbindungslinien Zwilling - Vorbild: nur wenn beide sichtbar auseinander liegen. orte[k] = { x, y } zu liste[k].
  function autoSchattenLinien(liste, orte) {
    const out = [];
    liste.forEach((a, k) => {
      if (!a || !a.zwilling || !orte[k]) return;
      const j = a.onlineId ? liste.findIndex((b) => b && !b.zwilling && !b.npcFern && b.onlineId === a.onlineId) : -1;
      if (j < 0 || !orte[j]) return;
      const d = Math.hypot(orte[k].x - orte[j].x, orte[k].y - orte[j].y);
      out.push({ k, x1: orte[j].x, y1: orte[j].y, x2: orte[k].x, y2: orte[k].y, farbe: a.farbe || '#ff5c5c', frei: d >= AUTO_SCHATTEN_FREI });
    });
    return out;
  }

  // Die Fahrtrichtung an einem Abtastpunkt, in Grad. AUS DEN PUNKTEN und nicht aus der
  // Normalen: die Normale hat eine Vorzeichenkonvention, die in diesem Projekt schon zwei
  // Fehler gekostet hat. Zwei aufeinanderfolgende Punkte haben keine.
  function trackWinkelBei(pts, i) {
    const n = pts.length;
    const a = pts[Math.max(0, Math.min(n - 2, i))];
    const b = pts[Math.max(1, Math.min(n - 1, i + 1))];
    return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  }

  // KLEINER ALS BIS v0.5.17: 6 px Radius deckten auf einer 30 px breiten Bahn die halbe
  // Fahrbahn, und darin ist keine Querlage zu zeigen. 3,2 lassen Platz fuer beides.
  // Als Modulkonstante, weil karteAutosSetzen() denselben Wert braucht.
  const PUNKT_R = 3.2;

  // ---- Der Randstreifen der Originalteile -------------------------------------------
  //
  // Masse aus den Produktfotos, relativ zur Bahnbreite: Streifen ~9,5 % (wie
  // TRACK_KERB_RATIO), Pfeil ~75 % der Streifenhoehe hoch und gut doppelt so lang, Luecke
  // ein Drittel des Pfeils. Der Abstand gilt je SEITE nach Bogenlaenge auf der
  // Streifenmitte; je Teil wird er so gestreckt, dass eine ganze Zahl Pfeile passt.
  const ECHT_STREIFEN = TRACK_KERB_W;
  const ECHT_PFEIL_H = 0.75, ECHT_PFEIL_L = 2.3, ECHT_TAKT = 3.1;   // je Streifenhoehe
  const ECHT_BLAU = '#2f9fe6', ECHT_ROT = '#ff4d22', ECHT_WEISS = '#f3f5f8';
  // ---- DIE BOXENGASSE WIE DAS ORIGINALTEIL (v1.3.5) -----------------------------------
  // BESTELLT: "Neues Symbol fuer die Boxengasse; Vorlage liegt im photos-Ordner mit dem Namen
  // boxengasse". Die Vorlage zeigt zwei gerade Teile hintereinander: links der blaue Streifen
  // durchgehend, rechts weitet sich die rote Kante nach aussen zu einer Bucht und schliesst
  // wieder. In der Bucht eine Reihe Punkte und quer liegende Striche, die zur Teilfuge in der
  // Mitte hin kuerzer werden. Masse aus dem Bild, je halber Bahnbreite bzw. Teillaenge:
  // Bucht ~0,95 tief, oeffnet und schliesst ueber je ~19 % der Laenge (weiches S).
  const BOX_BUCHT = 0.95, BOX_RAMPE = 0.19;
  function boxBucht(u) {
    if (!(u > 0 && u < 1)) return 0;
    const w = (x) => x * x * (3 - 2 * x);
    if (u < BOX_RAMPE) return w(u / BOX_RAMPE);
    if (u > 1 - BOX_RAMPE) return w((1 - u) / BOX_RAMPE);
    return 1;
  }
  // Je Boxenkachel ihr Anfangspunkt s (der letzte Punkt der Kachel davor) und ihr letzter
  // Punkt b; null, wenn die Strecke keine Box hat.
  function boxKacheln(pts, tiles) {
    if (!tiles || !tiles.some((x) => x.type === TILE_TYPE.PIT)) return null;
    const r = {};
    for (let i = 1; i < pts.length; i++) {
      const k = pts[i].tile;
      if (k < 0 || !tiles[k] || tiles[k].type !== TILE_TYPE.PIT) continue;
      if (!r[k]) r[k] = { s: i - 1, b: i };
      else r[k].b = i;
    }
    return r;
  }
  // Eine Kante im Abstand `abstand` (mit Vorzeichen, wie offsetPath), die ueber den
  // Boxenkacheln um `tiefe` * boxBucht() nach aussen geht. Dichter abgetastet (FEIN je
  // Abschnitt), weil eine Boxenkachel nur 14 Punkte auf 86 cm hat - die Rampe laege sonst auf
  // drei Punkten. map[i] ist die Stelle von Originalpunkt i in der dichten Linie.
  function boxKante(pts, nrm, box, abstand, tiefe) {
    const FEIN = 6, linie = [], map = [];
    const u = (i, k) => (i - box[k].s) / Math.max(1, box[k].b - box[k].s);
    for (let i = 0; i < pts.length; i++) {
      const k = pts[i].tile;
      if (i > 0 && box[k]) {
        for (let f = 1; f < FEIN; f++) {
          const q = f / FEIN, a = pts[i - 1], z = pts[i];
          let nx = nrm[i - 1].x + (nrm[i].x - nrm[i - 1].x) * q, ny = nrm[i - 1].y + (nrm[i].y - nrm[i - 1].y) * q;
          const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
          const d = abstand + tiefe * boxBucht(u(i - 1, k) + q / Math.max(1, box[k].b - box[k].s));
          linie.push([a.x + (z.x - a.x) * q + nx * d, a.y + (z.y - a.y) * q + ny * d]);
        }
      }
      map.push(linie.length);
      const d = abstand + (box[k] ? tiefe * boxBucht(u(i, k)) : 0);
      linie.push([pts[i].x + nrm[i].x * d, pts[i].y + nrm[i].y * d]);
    }
    return { linie, map };
  }
  // Bucht, Teilfuge und Boxenmarkierungen jeder Boxenkachel (nur im echten Stil). SIDE -1 =
  // Fahrerrechts, die rote Seite - wie auf dem Originalteil.
  function boxBuchtSvg(pts, nrm, box, half, P2) {
    const SIDE = -1;
    const kante = boxKante(pts, nrm, box, half * SIDE, BOX_BUCHT * half * SIDE);
    let out = '';
    for (const k of Object.keys(box)) {
      const { s, b } = box[k];
      const aussen = kante.linie.slice(kante.map[s], kante.map[b] + 1);
      const innen = [];
      for (let i = b; i >= s; i--) {
        innen.push([pts[i].x + nrm[i].x * (half - 0.6) * SIDE, pts[i].y + nrm[i].y * (half - 0.6) * SIDE]);
      }
      out += `<path class="box-bucht" d="M ${aussen.concat(innen).map(P2).join(' L ')} Z" fill="#0d0f13" stroke="none"/>`;
      // Punkt bei Anteil uu der Kachel, v halbe Bahnbreiten nach rechts.
      const A = pts[s], Z = pts[b], n = nrm[Math.min(b, s + 1)];
      const P = (uu, v) => [A.x + (Z.x - A.x) * uu + n.x * v * half * SIDE,
                            A.y + (Z.y - A.y) * uu + n.y * v * half * SIDE];
      // Die Fuge zwischen den beiden Originalteilen, quer ueber Bahn und Bucht.
      out += `<path d="M ${P2(P(0.5, -1))} L ${P2(P(0.5, 1 + BOX_BUCHT))}" stroke="#3a404b" stroke-width="0.6"/>`;
      let striche = '', punkte = '';
      const pr = 0.3;
      for (const spiegel of [false, true]) {
        for (let j = 0; j < 10; j++) {
          const uu0 = 0.257 + j * 0.215 / 9, uu = spiegel ? 1 - uu0 : uu0;
          const hl = 0.33 - j * (0.33 - 0.155) / 9;          // lang aussen, kurz an der Fuge
          striche += ` M ${P2(P(uu, 1.33 - hl))} L ${P2(P(uu, 1.33 + hl))}`;
        }
        for (let j = 0; j < 8; j++) {
          const uu0 = 0.257 + j * 0.165 / 7, uu = spiegel ? 1 - uu0 : uu0;
          const [x, y] = P2(P(uu, 0.88)).split(' ');
          punkte += `<rect class="box-punkt" x="${(+x - pr).toFixed(1)}" y="${(+y - pr).toFixed(1)}" `
                  + `width="${(pr * 2).toFixed(1)}" height="${(pr * 2).toFixed(1)}" fill="${ECHT_WEISS}"/>`;
        }
      }
      out += `<path class="box-striche" d="${striche.trim()}" stroke="${ECHT_WEISS}" stroke-width="0.45" fill="none"/>`
           + punkte;
    }
    return out;
  }
  // ---- HAARNADEL-KERBS (v1.0.18, dritter Versuch) -------------------------------------------
  // BESTELLT: "Haarnadel-Kerbs passend zu photos/haarnadel.png" - und nach zwei Entwuerfen: "Die
  // Form der Pfeile passt nicht. Es sind keine Pfeile mehr sondern verzerrte Pfeile, der weisse
  // Hintergrund ist breiter an verschiedenen Stellen. Versuche, die Abbildungen exakt
  // nachzuzeichnen."
  //
  // DESHALB NICHT MEHR GERECHNET, SONDERN ABGEMESSEN: Jeder Pfeil und jeder Keil im Bogen ist
  // als Kontur aus dem Foto gelesen (OpenCV: Bogenmittelpunkt, Radius der Aussen- und der
  // Innenkante, Konturen je Farbflaeche). NADEL_FORMEN haelt je Seite die Formen in einem
  // Bahn-Koordinatensystem: a = Winkel im Bogen (0 Eingang, 180 Ausgang), u = laengs in
  // Fahrtrichtung, v = weg von der Bahn, beides in Einheiten des Kantenradius. Gezeichnet wird
  // jede Form STARR (nur gleichmaessig skaliert) an ihrem Winkel - so bleibt jede Form so, wie
  // sie auf dem Teil aussieht. Die weisse Flaeche folgt ebenfalls dem Foto: aussen eine Huelle
  // knapp um die Pfeile, innen der ganze Kreis. Der gewoehnliche weisse Streifen faellt auf
  // Haarnadelteilen weg. Mitte der linken Haarnadel = Spiegelbild: das ergibt sich von selbst,
  // weil u immer in Fahrtrichtung und v immer von der Bahn weg zeigt.
  // v1.0.20 freigegeben ("Haarnadel sieht jetzt super aus"); ?nadel=0 zeigt zum Vergleich die
  // alten kleinen Pfeile.
  const NADEL_KERBS_AN = !/[?&]nadel=0\b/.test(location.search);
  const NADEL_FORMEN = {"aussen":{"formen":[{"a":10.32,"p":[[0.0727,0.0499],[0.0408,0.0841],[-0.0709,0.0866],[-0.0456,0.057],[-0.0714,0.0266],[0.038,0.0208]]},{"a":23.49,"p":[[0.0728,0.0397],[0.0458,0.0739],[-0.0711,0.0751],[-0.0437,0.0473],[-0.0694,0.0147],[0.0387,0.0127]]},{"a":36.78,"p":[[0.0723,0.0401],[0.0449,0.0721],[-0.0736,0.0712],[-0.0456,0.0431],[-0.0687,0.0083],[0.042,0.0104]]},{"a":50.05,"p":[[0.0735,0.0423],[0.0427,0.0754],[-0.0745,0.0711],[-0.0444,0.0459],[-0.0671,0.0099],[0.0421,0.0136]]},{"a":63.26,"p":[[0.0719,0.0496],[0.0431,0.0798],[-0.0749,0.0764],[-0.0461,0.0462],[-0.065,0.0149],[0.0405,0.0183]]},{"a":76.3,"p":[[0.0735,0.0524],[0.0276,0.1012],[-0.0778,0.0835],[-0.0422,0.0518],[-0.0645,0.0196],[0.0431,0.0223]]},{"a":88.69,"p":[[0.085,0.0551],[0.0112,0.1439],[-0.0961,0.1154],[-0.0301,0.055],[-0.0561,0.0246],[0.059,0.0248]]},{"a":100.84,"p":[[-0.1166,0.1565],[-0.0146,0.056],[-0.0396,0.0227],[0.0667,0.0202],[0.1016,0.0468],[-0.0014,0.1815]]},{"a":113.19,"p":[[-0.1325,0.1906],[-0.0009,0.0546],[-0.0256,0.0196],[0.0835,0.0144],[0.1178,0.0413],[-0.0083,0.2072]]},{"a":125.99,"p":[[-0.1412,0.2104],[0.0056,0.0465],[-0.0212,0.0165],[0.0921,0.0086],[0.1245,0.0356],[-0.013,0.2203]]},{"a":139.05,"p":[[-0.1489,0.2095],[0.0099,0.0456],[-0.0155,0.012],[0.0962,0.008],[0.128,0.0361],[-0.0119,0.2132]]},{"a":152.77,"p":[[-0.1459,0.1916],[0.0005,0.0468],[-0.0224,0.0144],[0.0868,0.0119],[0.1185,0.0366],[0.0058,0.1798]]},{"a":167.12,"p":[[-0.1269,0.1511],[-0.0215,0.0578],[-0.0418,0.0193],[0.0656,0.0236],[0.0978,0.0508],[0.0316,0.1263]]},{"a":181.41,"p":[[-0.0817,0.1034],[-0.0415,0.0679],[-0.0631,0.0337],[0.0517,0.0449],[0.0762,0.0764],[0.0474,0.1038]]}],"huelle":[[0,0.1131],[3,0.1131],[6,0.1131],[9,0.1131],[12,0.1131],[15,0.1126],[18,0.1121],[21,0.1098],[24,0.1075],[27,0.105],[30,0.1029],[33,0.1005],[36,0.1006],[39,0.1007],[42,0.1012],[45,0.1017],[48,0.1032],[51,0.1041],[54,0.1057],[57,0.1071],[60,0.1121],[63,0.1164],[66,0.1235],[69,0.1299],[72,0.1419],[75,0.1505],[78,0.1615],[81,0.1698],[84,0.183],[87,0.1905],[90,0.1998],[93,0.2067],[96,0.2168],[99,0.2219],[102,0.2277],[105,0.2317],[108,0.2376],[111,0.2402],[114,0.2429],[117,0.2448],[120,0.2468],[123,0.2468],[126,0.2468],[129,0.2468],[132,0.2468],[135,0.2454],[138,0.244],[141,0.2426],[144,0.2411],[147,0.2354],[150,0.2311],[153,0.2244],[156,0.2177],[159,0.211],[162,0.2029],[165,0.1948],[168,0.1841],[171,0.1734],[174,0.1627],[177,0.159],[180,0.1528]]},"innen":{"formen":[{"a":15.67,"p":[[0.4003,0.2432],[0.3344,0.1138],[0.2668,0.0835],[-0.1922,0.0643],[-0.061,0.1458],[-0.4252,0.5341],[-0.1545,0.6553]]},{"a":94.66,"p":[[0.1486,0.063],[-0.203,0.0725],[-0.3788,0.1345],[-0.2314,0.1891],[-0.1051,0.9216],[0.1638,0.8331],[0.2468,0.2168]]},{"a":163.07,"p":[[-0.3941,0.1397],[-0.2488,0.1837],[0.0361,0.5187],[0.1412,0.4018],[0.2806,0.3349],[0.2096,0.1448],[0.09,0.0487],[-0.2037,0.0684]]}],"huelle":[[0,0.995],[4,0.995],[8,0.995],[12,0.995],[16,0.995],[20,0.995],[24,0.995],[28,0.995],[32,0.995],[36,0.995],[40,0.995],[44,0.995],[48,0.995],[52,0.995],[56,0.995],[60,0.995],[64,0.995],[68,0.995],[72,0.995],[76,0.995],[80,0.995],[84,0.995],[88,0.995],[92,0.995],[96,0.995],[100,0.995],[104,0.995],[108,0.995],[112,0.995],[116,0.995],[120,0.995],[124,0.995],[128,0.995],[132,0.995],[136,0.995],[140,0.995],[144,0.995],[148,0.995],[152,0.995],[156,0.995],[160,0.995],[164,0.995],[168,0.995],[172,0.995],[176,0.995],[180,0.995]]}};
  // Zeichnet die Kerbs EINER Seite eines Haarnadelteils. kante: Punkte der Bahnkante dieser
  // Seite, mitte: die Mittellinie (fuer "weg von der Bahn"). Rueckgabe { weiss, farbe } als
  // SVG-Pfaddaten, oder null, wenn das Teil gar nicht wie eine Haarnadel dreht.
  function nadelKerbs(kante, mitte, i0, i1, aussen, versatz, bw, P2) {
    const n = i1 - i0;
    if (n < 4) return null;
    // Winkel und Laenge an der MITTELLINIE gemessen: die innere Kante ist bei diesem engen
    // Radius zu unruhig (der erste Versuch verklumpte dort alle Keile an einer Stelle).
    const dreh = [0], lang = [0];
    let vorher = null;
    for (let q = 1; q <= n; q++) {
      const a = mitte[i0 + q - 1], b = mitte[i0 + q];
      const h = Math.atan2(b.y - a.y, b.x - a.x);
      lang.push(lang[q - 1] + Math.hypot(b.x - a.x, b.y - a.y));
      if (vorher !== null) {
        let dd = h - vorher;
        while (dd > Math.PI) dd -= 2 * Math.PI;
        while (dd < -Math.PI) dd += 2 * Math.PI;
        dreh.push(dreh[q - 1] + Math.abs(dd));
      } else dreh.push(0);
      vorher = h;
    }
    const gesamt = dreh[n];
    if (gesamt < Math.PI * 0.6) return null;
    // Wo der Bogen beginnt und endet (Indizes ab i0): davor und danach ist das Teil gerade, und
    // dort gelten die gewoehnlichen Pfeile und der weisse Streifen - wie auf dem Foto.
    let von = 0, bis = n;
    while (von < n && dreh[von + 1] <= 1e-6) von++;
    while (bis > 0 && dreh[bis - 1] >= gesamt - 1e-6) bis--;
    // Radius NUR ueber den Bogen (das gerade Stueck wuerde ihn sonst aufblaehen).
    const rMitte = (lang[bis] - lang[von]) / gesamt;
    // Der Radius der GEZEICHNETEN Bahnkante (aussen wie innen): die Formen sitzen auf der Kante,
    // die man sieht. Das gezeichnete Teil hat innen etwas mehr Platz als das Foto.
    const R = Math.max(1e-3, aussen ? rMitte + versatz : rMitte - versatz);
    // Ort auf der Kante, Fahrtrichtung und "weg von der Bahn" beim Winkel alpha (Grad, 0..180).
    const bei = (alpha) => {
      const ziel = Math.max(1e-6, Math.min(gesamt - 1e-6, alpha / 180 * gesamt));
      let q = 1;
      while (q < n && dreh[q] < ziel) q++;
      const f = (ziel - dreh[q - 1]) / Math.max(1e-9, dreh[q] - dreh[q - 1]);
      const ma = mitte[i0 + q - 1], mb = mitte[i0 + q];
      const mx = ma.x + (mb.x - ma.x) * f, my = ma.y + (mb.y - ma.y) * f;
      const dl = Math.hypot(mb.x - ma.x, mb.y - ma.y) || 1;
      const tx = (mb.x - ma.x) / dl, ty = (mb.y - ma.y) / dl;
      const a = kante[i0 + q - 1], b = kante[i0 + q];
      const kx = a[0] + (b[0] - a[0]) * f, ky = a[1] + (b[1] - a[1]) * f;
      const nl = Math.hypot(kx - mx, ky - my) || 1;
      const nx = (kx - mx) / nl, ny = (ky - my) / nl;
      // Die Kante als Mittelpunkt plus Abstand, nicht die versetzte Linie selbst (glatter):
      // aussen um den Versatz nach aussen, innen bis auf R an den Bogenmittelpunkt heran.
      const ab = aussen ? versatz : rMitte - R;
      return { x: mx + nx * ab, y: my + ny * ab, tx, ty, nx, ny };
    };
    const tab = NADEL_FORMEN[aussen ? 'aussen' : 'innen'];
    // NUR SO WEIT WIE DAS TEIL (v1.0.21, GEMELDET: "Haarnadel-Randstreifen ragt auf das naechste
    // Teil rueber. Bitte Rand nur so weit wie Schiene machen"). Das Foto-Teil hat hinter dem Bogen
    // noch ein kurzes gerades Stueck, unser Teil (gerader Vorlauf + 180 Grad) nicht - der letzte
    // Pfeil (bis 185,5 Grad) und der letzte Keil innen (bis 185,9 Grad) lagen deshalb schon auf
    // dem naechsten Teil, und der weisse Uebergang lief ganz hinueber. Jetzt:
    //   - Platz vor und hinter dem Bogen = die geraden Stuecke DIESES Teils (lang[von], Rest);
    //   - die Winkel der Formen werden linear gestaucht, nur so weit, dass alle in diesen Platz
    //     passen (am Ausgang rund 3 %); jede Form bleibt starr, wie abgemessen;
    //   - der weisse Uebergang in die Gerade endet am Teilende.
    const sg = aussen ? 1 : -1;
    const ausdehnung = tab.formen.map((fo) => {
      const th = fo.p.map(([u, v]) => Math.atan2(u, 1 + sg * v) * 180 / Math.PI);
      return { lo: Math.min(...th), hi: Math.max(...th), vmax: Math.max(...fo.p.map((q) => q[1])) };
    });
    const grad = (l) => Math.min(60, l / R * 180 / Math.PI);
    const platzVor = lang[von], platzNach = lang[n] - lang[bis];
    const loA = -grad(platzVor) + 0.5, hiA = 180 + grad(platzNach) - 0.5;
    const lo = Math.min(...tab.formen.map((fo, k) => fo.a + ausdehnung[k].lo));
    const hi = Math.max(...tab.formen.map((fo, k) => fo.a + ausdehnung[k].hi));
    const lo2 = Math.max(lo, loA), hi2 = Math.min(hi, hiA);
    const abb = (a) => lo2 + (a - lo) * (hi2 - lo2) / Math.max(1e-9, hi - lo);
    let farbe = '';
    for (const fo of tab.formen) {
      const m = bei(abb(fo.a));
      const ecken = fo.p.map(([u, v]) => [m.x + (m.tx * u + m.nx * v) * R, m.y + (m.ty * u + m.ny * v) * R]);
      farbe += ` M ${ecken.map(P2).join(' L ')} Z`;
    }
    const vor = [], zurueck = [];
    // UEBERGANG IN DIE GERADE (v1.0.20, GEMELDET: "der Innenrand ist noch etwas komisch und die
    // Stelle, wo der Aussenrand wieder die normale Breite annimmt, da ist ein komischer Schnitt").
    // Die weisse Flaeche laeuft ein Stueck in die Gerade hinein und verjuengt sich dort weich
    // (S-Kurve) auf die Streifenbreite - seit v1.0.21 nur so weit, wie DIESES Teil gerade ist.
    // Fehlt das gerade Stueck (Ausgang), endet die Flaeche am Teilende: aussen laeuft sie auf den
    // letzten 16 Grad auf die Breite aus, die der letzte Pfeil braucht; innen endet der Kreis
    // mit der Teilgrenze (ein Halbkreis bis zur Mitte).
    const band = bw / R;
    const weich = (x) => x * x * (3 - 2 * x);
    const lt = R * (aussen ? 0.75 : 2.2);                        // Laenge des Uebergangs
    const ltVor = Math.min(lt, platzVor), ltNach = Math.min(lt, platzNach);
    const ecke = (m, s, v) => {
      const x = m.x + m.tx * s, y = m.y + m.ty * s;
      vor.push([x, y]);
      zurueck.push([x + m.nx * v * R, y + m.ny * v * R]);
    };
    // Die abgemessene Huelle, mit den Formen gestaucht; ausserhalb ihres Bereichs der Randwert.
    const h = tab.huelle.map(([a, va]) => [abb(a), va]);
    const huelleBei = (a) => {
      if (a <= h[0][0]) return h[0][1];
      for (let k = 1; k < h.length; k++) {
        if (a <= h[k][0]) {
          const f = (a - h[k - 1][0]) / Math.max(1e-9, h[k][0] - h[k - 1][0]);
          return h[k - 1][1] + (h[k][1] - h[k - 1][1]) * f;
        }
      }
      return h[h.length - 1][1];
    };
    // Am Teilende ohne gerades Stueck: so breit, wie die Formen dort brauchen (Pfeil plus Saum),
    // weich ueber die letzten AUSLAUF Grad. Der kleine Absatz zum naechsten Teil liegt damit
    // genau auf der Teilgrenze - wie bei den echten Teilen.
    const AUSLAUF = 16;
    const endBreite = (a0, a1) => {
      let v = band;
      tab.formen.forEach((fo, k) => {
        const am = abb(fo.a), e = ausdehnung[k];
        if (am + e.hi >= a0 && am + e.lo <= a1) v = Math.max(v, e.vmax + 0.015);
      });
      return v;
    };
    const vEndeVor = endBreite(0, 6), vEndeNach = endBreite(174, 180);
    const huelleV = (a) => {
      let v = Math.max(huelleBei(a), band);
      if (aussen) {
        if (ltVor < lt * 0.5 && a < AUSLAUF) v = vEndeVor + (v - vEndeVor) * weich(a / AUSLAUF);
        if (ltNach < lt * 0.5 && a > 180 - AUSLAUF) v = vEndeNach + (v - vEndeNach) * weich((180 - a) / AUSLAUF);
      }
      return v;
    };
    const m0 = bei(0), m1 = bei(180);
    const v0 = huelleV(0), v1 = huelleV(180);
    if (ltVor > 1e-6) {
      for (let k = 8; k >= 1; k--) {                             // vor dem Bogen, auf die Gerade zurueck
        const f = k / 8;
        ecke(m0, -ltVor * f, band + (v0 - band) * weich(1 - f));
      }
    }
    for (let a = 0; a <= 180; a += 2) ecke(bei(a), 0, huelleV(a));
    if (ltNach > 1e-6) {
      for (let k = 1; k <= 8; k++) {                             // nach dem Bogen, in die Gerade hinein
        const f = k / 8;
        ecke(m1, ltNach * f, band + (v1 - band) * weich(1 - f));
      }
    }
    const weiss = `M ${vor.concat(zurueck.reverse()).map(P2).join(' L ')} Z`;
    return { weiss, farbe, von, bis };
  }
  function echtRandstreifen(pts, nrm, half, kachelTab, nTeile, P2, tiles) {
    const bw = ECHT_STREIFEN, mitte = half - bw / 2;
    const ph = bw * ECHT_PFEIL_H, pl = ph * ECHT_PFEIL_L, kerbe = ph / 2;
    const takt = ph * ECHT_TAKT;
    const istNadel = (k) => NADEL_KERBS_AN && !!(tiles && tiles[k]
      && (tiles[k].type === TILE_TYPE.HAIRPIN || tiles[k].type === TILE_TYPE.HAIRPIN_LEFT));
    const mitNadeln = NADEL_KERBS_AN && tiles && tiles.some((x, k) => istNadel(k));
    // v1.2.30: Teil 0 beginnt HIER beim Ursprung pts[0]. trackCenterline() legt ihn mit Kachel -1 an,
    // die Kacheltabelle laesst Teil 0 deshalb erst bei pts[1] beginnen (fuer Ortung und Linie richtig
    // so). Fuer die Zeichnung fehlte damit das Stueck pts[0] -> pts[1]: gemeldet als "bei SHG3R4L
    // passen die Teile am Ende nicht perfekt zusammen", rund 3 cm Luecke im Randstreifen an der
    // letzten Fuge. Die Geometrie schliesst exakt (Haarnadel-Anfahrt 21,91 cm, TRACK_HAIRPIN_LEAD_CM).
    const anfang = (k) => (k === 0 ? 0 : kachelTab.start[k]);
    // v1.3.5: rechts (rot) folgt der Streifen ueber der Boxengasse der Bucht (boxKante).
    const box = boxKacheln(pts, tiles);
    let out = '';
    for (const [seite, farbe] of [[1, ECHT_BLAU], [-1, ECHT_ROT]]) {
      const kb = seite === -1 && box ? boxKante(pts, nrm, box, mitte * seite, BOX_BUCHT * half * seite) : null;
      const linie = kb ? kb.linie : offsetPath(pts, nrm, mitte * seite);
      // Originalpunkt -> Stelle in `linie` (mit Bucht dichter abgetastet, sonst gleich).
      const M = kb ? (i) => kb.map[i] : (i) => i;
      if (!mitNadeln) {
        out += `<path d="M ${linie.map(P2).join(' L ')}" fill="none" stroke="${ECHT_WEISS}" `
             + `stroke-width="${bw.toFixed(2)}" stroke-linecap="butt" stroke-linejoin="round"/>`;
      } else {
        // Der weisse Streifen in Stuecken: ueber Haarnadelteilen nicht (dort die Huelle).
        let stuecke = '', lauf = null;
        for (let k = 0; k <= nTeile; k++) {
          const ende = k === nTeile || istNadel(k);
          const i0 = k < nTeile ? anfang(k) : pts.length - 1;
          if (!ende && lauf === null) lauf = i0;
          if (ende && lauf !== null) {
            const bis = k < nTeile ? kachelTab.start[k] : pts.length - 1;
            if (bis > lauf) stuecke += ` M ${linie.slice(M(lauf), M(bis) + 1).map(P2).join(' L ')}`;
            lauf = null;
          }
        }
        if (stuecke) out += `<path d="${stuecke.trim()}" fill="none" stroke="${ECHT_WEISS}" `
             + `stroke-width="${bw.toFixed(2)}" stroke-linecap="butt" stroke-linejoin="round"/>`;
      }
      const kante = mitNadeln ? offsetPath(pts, nrm, (half - bw) * seite) : null;
      let d = '', zapfen = '', weissNadel = '', streifenGerade = '';
      for (let k = 0; k < nTeile; k++) {
        const i0 = anfang(k);
        const i1 = k + 1 < nTeile ? kachelTab.start[k + 1] : pts.length - 1;
        if (i0 === undefined || i1 === undefined || i1 <= i0) continue;
        // Bogenlaenge entlang DIESER Seite.
        const seg = linie.slice(M(i0), M(i1) + 1), acc = [0];
        for (let q = 1; q < seg.length; q++) {
          acc.push(acc[q - 1] + Math.hypot(seg[q][0] - seg[q - 1][0], seg[q][1] - seg[q - 1][1]));
        }
        const L = acc[acc.length - 1];
        const rand = bw * 0.9;                       // Platz fuer die Steckzapfen
        if (L < pl + 2 * rand) continue;
        const n = Math.max(1, Math.round((L - 2 * rand) / takt)), schritt = (L - 2 * rand) / n;
        const bei = (sv) => {
          let q = 1;
          while (q < acc.length - 1 && acc[q] < sv) q++;
          const t = (sv - acc[q - 1]) / Math.max(1e-9, acc[q] - acc[q - 1]);
          const x = seg[q - 1][0] + (seg[q][0] - seg[q - 1][0]) * t;
          const y = seg[q - 1][1] + (seg[q][1] - seg[q - 1][1]) * t;
          const dl = Math.hypot(seg[q][0] - seg[q - 1][0], seg[q][1] - seg[q - 1][1]) || 1;
          return { x, y, ux: (seg[q][0] - seg[q - 1][0]) / dl, uy: (seg[q][1] - seg[q - 1][1]) / dl };
        };
        // Haarnadel: die abgemessenen Formen statt der kleinen Pfeile. Die laengere Seite
        // (gegen die Mittellinie) ist die Aussenseite.
        let nadelBogen = null;
        if (istNadel(k)) {
          let lc = 0;
          for (let q = i0 + 1; q <= i1; q++) lc += Math.hypot(pts[q].x - pts[q - 1].x, pts[q].y - pts[q - 1].y);
          const r = nadelKerbs(kante, pts, i0, i1, L > lc, half - bw, bw, P2);
          if (r) {
            weissNadel += ' ' + r.weiss; d += r.farbe;
            // Gerade Stuecke des Teils: weisser Streifen und kleine Pfeile wie sonst.
            if (r.von > 0) streifenGerade += ` M ${linie.slice(M(i0), M(i0 + r.von) + 1).map(P2).join(' L ')}`;
            if (r.bis < i1 - i0) streifenGerade += ` M ${linie.slice(M(i0 + r.bis), M(i1) + 1).map(P2).join(' L ')}`;
            nadelBogen = [acc[r.von], acc[r.bis]];
          }
        }
        for (let j = 0; j < n; j++) {
          const svj = rand + (j + 0.5) * schritt;
          if (nadelBogen && svj > nadelBogen[0] - pl * 0.6 && svj < nadelBogen[1] + pl * 0.6) continue;
          const m = bei(svj);
          const vx = -m.uy, vy = m.ux;
          const P = (u, v) => [m.x + m.ux * u + vx * v, m.y + m.uy * u + vy * v];
          const h = ph / 2, l = pl / 2;
          // Gefuellter Pfeil mit gekerbtem Ende: Spitze vorn, Kerbe hinten.
          const ecken = [P(-l, -h), P(l - kerbe, -h), P(l, 0), P(l - kerbe, h), P(-l, h), P(-l + kerbe, 0)];
          d += ` M ${ecken.map(P2).join(' L ')} Z`;
        }
        // Steckzapfen an beiden Enden des Teils.
        for (const sv of [rand * 0.45, L - rand * 0.45]) {
          const m = bei(sv);
          const [cx, cy] = P2([m.x, m.y]).split(' ');
          zapfen += `<circle cx="${cx}" cy="${cy}" r="${(bw * 0.18).toFixed(2)}" fill="#1b1d22"/>`;
        }
      }
      if (streifenGerade) out += `<path d="${streifenGerade.trim()}" fill="none" stroke="${ECHT_WEISS}" `
           + `stroke-width="${bw.toFixed(2)}" stroke-linecap="butt" stroke-linejoin="round"/>`;
      if (weissNadel) out += `<path d="${weissNadel.trim()}" fill="${ECHT_WEISS}" stroke="none"/>`;
      out += `<path d="${d.trim()}" fill="${farbe}" stroke="none"/>` + zapfen;
    }
    return out;
  }

  function renderTrackPreview(tiles, currentIndex, opts) {
    const o = Object.assign({}, opts || {});
    // v0.9.45 BESTELLT: "Die Vorschaubilder aller Strecken sollten im CH-Streckendesign sein
    // und nicht einfach graue Linien. Und nicht nur im Editor sollte das mit den Pfeilen auf
    // dem Randstreifen korrekt sein, sondern ueberall (z.B. FAHREN-Menue in der
    // Streckenkachel)." Also: Originalteile (echt) sind die Vorgabe, und wer gar nichts
    // angibt - bisher die graue Linie -, bekommt sie auch. Fuer diese Vorschaubilder wird die
    // Ideallinie NICHT gerechnet (sie kostet den Grossteil der ~94 ms und wird dort nie
    // gezeigt). Wer den alten Stil will, sagt echt: false.
    if (o.detailed === undefined) { o.detailed = true; o.ohneLinieRechnen = true; }
    if (o.echt === undefined) o.echt = true;
    if (!tiles || tiles.length === 0) {
      return { html: '<p class="muted">Keine Streckenteile.</p>', closed: false };
    }
    // v1.7.10 GEMELDET: "die Haarnadelkurve im Ladebildschirm ist jetzt die haessliche Version". trackGeschlossen() dreht die
    // Punkte leicht und macht die Geraden damit minimal krumm - die abgemessenen Haarnadel-Formen (nadelKerbs) erkennen dann
    // Anlauf und Bogen nicht mehr. Im Editor und im Ladebild deshalb wieder die rohe Mittellinie; verteilt wird nur in 3D.
    const pts = trackCenterline(tiles);
    if (pts.length < 2) {
      return { html: '<p class="muted">Keine Streckenteile.</p>', closed: false };
    }
    const nrm = trackNormals(pts);
    // Welche Punkte zu welcher Kachel gehoeren - einmal je Zeichnung, danach nur gelesen.
    const kachelTab = trackKachelTabelle(pts, tiles.length);
    const first = pts[0], last = pts[pts.length - 1];
    // Lage UND Winkel, mit Toleranz - die Begruendung und die Zahlen stehen bei
    // trackSchluss(). Hier stand eine Toleranz von 2 cm auf die Lage allein; die liess nur
    // Rundungsfehler durch, nicht aber den Modellfehler einer langen Strecke, und dann
    // rechnete die Ideallinie auf einer offenen Bahn.
    const schluss = trackSchluss(pts);
    const closed = schluss.closed;

    const half = TRACK_HALF_W;
    // o.rand: eigener Rand in Kartenpunkten (Ladeanimation: das Teil soll den Platz fuellen).
    const pad = o.rand !== undefined ? o.rand : (o.detailed ? half + 14 : 30);
    const all = [...pts.map(p => [p.x, p.y])];
    // v1.3.5: die Bucht der Boxengasse ragt nach rechts heraus - sie gehoert mit in den Rahmen.
    const box = o.detailed && o.echt ? boxKacheln(pts, tiles) : null;
    if (o.detailed) {
      all.push(...offsetPath(pts, nrm, half + 6), ...offsetPath(pts, nrm, -(half + 6)));
      if (box) all.push(...boxKante(pts, nrm, box, -half, -BOX_BUCHT * half).linie);
    }
    // Raum-Rechteck (o.raum, in Metern): die Zufallsstrecke muss in dieses Rechteck passen.
    // Es wird mittig auf den Umriss der Strecke gelegt und erweitert die Ansicht, damit es
    // nicht am Kartenrand abgeschnitten wird. Nur der Editor (o.raum) zeichnet es.
    let raumRect = null;
    // v0.9.11: auch mit nur EINER begrenzten Richtung (die andere spannt die Strecke auf), und
    // verschiebbar: o.raumVersatz (cm) legt den Raum gegen die Strecke - BESTELLT "Raumgrenzen
    // anzeigen, mich die Strecke mit Fingertouch verschieben lassen und rechter Stick (rechter
    // Stick druecken = zentrieren)".
    if (o.raum && (o.raum.x > 0 || o.raum.y > 0)) {
      const cxs = pts.map(p => p.x), cys = pts.map(p => p.y);
      const cx = (Math.min(...cxs) + Math.max(...cxs)) / 2;
      const cy = (Math.min(...cys) + Math.max(...cys)) / 2;
      const rand = TRACK_HALF_W + 20;
      const rw = o.raum.x > 0 ? o.raum.x * 100 * TRACK_UNITS_PER_CM / 2 : (Math.max(...cxs) - Math.min(...cxs)) / 2 + rand;
      const rh = o.raum.y > 0 ? o.raum.y * 100 * TRACK_UNITS_PER_CM / 2 : (Math.max(...cys) - Math.min(...cys)) / 2 + rand;
      const v = o.raumVersatz || { x: 0, y: 0 };
      raumRect = { x: cx - rw + (v.x || 0) * TRACK_UNITS_PER_CM, y: cy - rh + (v.y || 0) * TRACK_UNITS_PER_CM,
                   w: rw * 2, h: rh * 2, mx: o.raum.x, my: o.raum.y };
      all.push([raumRect.x, raumRect.y], [raumRect.x + raumRect.w, raumRect.y + raumRect.h]);
    }
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = Math.max(1, maxX - minX) + pad * 2, h = Math.max(1, maxY - minY) + pad * 2;
    const ox = pad - minX, oy = pad - minY;
    const P2 = (p) => `${(p[0] + ox).toFixed(1)} ${(p[1] + oy).toFixed(1)}`;
    const poly = (arr) => 'M ' + arr.map(P2).join(' L ');
    const centre = pts.map(p => [p.x, p.y]);

    // EIN RECHTECK QUER ZUR FAHRBAHN auf einer geraden Kachel: bei `u` (Anteil der Kachel),
    // `du` lang (ebenfalls Anteil), quer von `q1` bis `q2` (Einheiten, + = links). Gerechnet
    // aus dem ersten Abtastschritt der Kachel - sie ist gerade, die Schritte sind gleich.
    // Kachel 0 beginnt bei pts[0] (siehe echtRandstreifen), alle anderen bei start[k].
    const querStueck = (k, u, du, q1, q2, farbe, merk) => {
      if (!kachelTab) return '';
      const a = k === 0 ? 0 : kachelTab.start[k];
      const b = k + 1 < tiles.length ? kachelTab.start[k + 1] : kachelTab.start[k] + kachelTab.zahl[k];
      const n = b - a;
      if (!(n > 0) || !pts[a] || !pts[a + 1]) return '';
      const sx = pts[a + 1].x - pts[a].x, sy = pts[a + 1].y - pts[a].y;
      const sl = Math.hypot(sx, sy) || 1;
      const tx = sx / sl, ty = sy / sl, nx = nrm[a].x, ny = nrm[a].y;
      const cx = pts[a].x + sx * u * n, cy = pts[a].y + sy * u * n;
      const h = du * sl * n / 2;
      const ecke = (q, l) => [cx + nx * q + tx * l, cy + ny * q + ty * l];
      return `<path ${merk || ''} d="M ${P2(ecke(q1, -h))} L ${P2(ecke(q2, -h))} L ${P2(ecke(q2, h))} `
           + `L ${P2(ecke(q1, h))} Z" fill="${farbe}" stroke="none"/>`;
    };

    let body = '';
    if (o.detailed) {
      // 1) The roadway itself: one very wide black stroke along the centreline.
      body += `<path d="${poly(centre)}" fill="none" stroke="${o.echt ? '#0d0f13' : '#14181f'}" stroke-width="${half * 2}" stroke-linecap="butt" stroke-linejoin="round"/>`;

      // 2) Pit bulge, on the driver's RIGHT — the blue side, as on the real track. It used
      //    to be drawn on the positive normal, which the sign check above shows is the LEFT.
      //    Hence the -1 factor: same shape, correct side.
      // v1.3.5: im echten Stil wie das Originalteil (boxBuchtSvg), sonst die alte Beule.
      if (box) body += boxBuchtSvg(pts, nrm, box, half, P2);
      if (!o.echt) tiles.forEach((t, idx) => {
        if (t.type !== TILE_TYPE.PIT) return;
        const seg = pts.map((p, i) => ({ p, i })).filter(q => q.p.tile === idx);
        if (seg.length < 3) return;
        const SIDE = -1;   // -1 = driver's right
        const inner = seg.map(q => [q.p.x + nrm[q.i].x * half * SIDE,
                                    q.p.y + nrm[q.i].y * half * SIDE]);
        const outer = seg.map((q, k) => {
          // A smooth bulge: zero at both ends, widest in the middle.
          const u = k / (seg.length - 1);
          const bulge = Math.sin(u * Math.PI) * half * 1.15;
          return [q.p.x + nrm[q.i].x * (half + bulge) * SIDE,
                  q.p.y + nrm[q.i].y * (half + bulge) * SIDE];
        });
        body += `<path d="${poly(inner)} L ${outer.slice().reverse().map(P2).join(' L ')} Z" fill="#14181f" stroke="none"/>`;
        const mid = outer[Math.floor(outer.length / 2)];
        body += `<text x="${(mid[0] + ox).toFixed(1)}" y="${(mid[1] + oy).toFixed(1)}" fill="#ffb02e" font-size="9" font-weight="700" text-anchor="middle">BOX</text>`;
      });

      // 2b) Die Engstelle wie das Originalteil: weisse Querbalken (Masse bei ENGE_BALKEN).
      //     Bis 1.3.14 standen hier zwei braune Sperren mit "ENG" - eine Verengung, die das
      //     echte Teil nicht hat. Die Balken liegen auf der SCHWARZEN Fahrbahn, im echten
      //     Stil also innerhalb der weissen Randstreifen.
      tiles.forEach((tk, idx) => {
        if (tk.type !== TILE_TYPE.ENGE) return;
        const r = o.echt ? half - ECHT_STREIFEN : half;
        for (const [u, von, bis] of ENGE_BALKEN) {
          body += querStueck(idx, u, ENGE_BALKEN_DICKE, von * r, bis * r, '#ffffff', 'data-enge="1"');
        }
      });


      // 3) Joints: a white tick across the roadway at every element boundary, so the
      //    individual pieces are visible instead of one continuous ribbon.
      // JE KACHEL IHR ERSTER PUNKT, aus der Tabelle - nicht k * 14. Begruendung bei
      // trackKachelTabelle(): eine Haarnadel hat 49 Abtastpunkte, eine Gerade 14, und mit
      // der Multiplikation lagen die Fugen falsch und fehlten im letzten Drittel ganz.
      for (let k = 0; k < tiles.length; k++) {
        // v1.2.30: die Fuge von Teil 0 am Ursprung pts[0], nicht bei pts[1] (siehe echtRandstreifen).
        const i = k === 0 ? 0 : kachelTab.start[k];
        const A = [pts[i].x + nrm[i].x * half, pts[i].y + nrm[i].y * half];
        const B = [pts[i].x - nrm[i].x * half, pts[i].y - nrm[i].y * half];
        body += o.echt
          ? `<path d="M ${P2(A)} L ${P2(B)}" stroke="#3a404b" stroke-width="0.6"/>`
          : `<path d="M ${P2(A)} L ${P2(B)}" stroke="#ffffff" stroke-width="1.6" opacity=".85"/>`;
      }

      // 4) Kerbs. Left = blue/white, right = red/white, both relative to travel direction.
      // BESTELLT (nach Gegenpruefung am echten Auto): "Linker Rand soll blau und rechter
      // Rand rot in Fahrtrichtung sein, das ist noch verkehrt herum." Vorher stand hier
      // rot links / blau rechts - das stimmte zwischen Code und Selbsttest ueberein
      // (siehe Phase 9), war aber gegen die reale Bahn beides falsch herum. Nur die
      // Farbzuordnung dreht sich, die Geometrie (SIGN CHECK unten) bleibt unveraendert.
      // SIGN CHECK: trackNormals() rotates the tangent by -90 degrees, so a POSITIVE
      // offset is the driver's LEFT. Heading north the tangent is (0,-1) and the normal
      // comes out (-1,0), which on screen (y downwards) points left.
      const kerbLeft = offsetPath(pts, nrm, half + TRACK_KERB_W / 2);
      const kerbRight = offsetPath(pts, nrm, -(half + TRACK_KERB_W / 2));
      const kw = TRACK_KERB_W;
      // Brighter than the real kerb paint, on purpose: these are drawn on a dark track view
      // now, and the actual #b3131f / #1565c0 came out at under 3:1 against it.
      if (!o.echt) {
        [[kerbLeft, '#5aa9ff'], [kerbRight, '#ff5c5c']].forEach(([path, col]) => {
          body += `<path d="${poly(path)}" fill="none" stroke="#ffffff" stroke-width="${kw}" stroke-linecap="butt"/>`;
          body += `<path d="${poly(path)}" fill="none" stroke="${col}" stroke-width="${kw}" stroke-linecap="butt" stroke-dasharray="7 7"/>`;
        });
      } else {
        // WIE DIE ECHTEN TEILE (Editor). BESTELLT: "Die Teile sollen wie die echten aussehen
        // (also an den Raendern muessen so leichte Pfeile in die Fahrtrichtung sein)".
        //
        // v0.9.39, BESTELLT: "Die Pfeile sind aktuell auf der Innenseite von Kurven enger und
        // aussen weiter gefaechert. Die Teile sollten genau wie die Originalschienen aussehen."
        // Die Pfeile sassen an jedem zweiten Abtastpunkt der MITTELLINIE - in einer Kurve
        // liegen die innen dichter und aussen weiter auseinander. Auf den Originalteilen
        // (Produktfotos) ist es anders: matt schwarze Fahrbahn, ein weisser Randstreifen
        // INNERHALB der 25 cm, darauf gefuellte Pfeile mit gekerbtem Ende, links blau, rechts
        // rot, und zwar in GLEICHEM ABSTAND auf jeder Seite - der Aussenrand einer Kurve hat
        // deshalb mehr Pfeile, nicht weitere. Jedes Teil beginnt seine Pfeilreihe neu und hat
        // an den Enden die Steckzapfen (schwarze Punkte auf dem Streifen).
        // Als einzelne Pfade und NICHT als <g transform>: der Selbsttest zaehlt jede
        // verschobene Gruppe als Auto.
        body += echtRandstreifen(pts, nrm, half, kachelTab, tiles.length, P2, tiles);
      }
      // DAS GEWAEHLTE TEIL (Editor): gelb ueberzogen, damit man sieht, wo eingefuegt und was
      // entfernt wird.
      if (o.auswahl !== null && o.auswahl !== undefined && o.auswahl >= 0 && o.auswahl < tiles.length) {
        const seg = [];
        for (let q = kachelTab.start[o.auswahl]; q < pts.length && (pts[q].tile === o.auswahl || q === kachelTab.start[o.auswahl]); q++) {
          seg.push([pts[q].x, pts[q].y]);
        }
        const naechster = kachelTab.start[o.auswahl + 1];
        if (naechster !== undefined && pts[naechster]) seg.push([pts[naechster].x, pts[naechster].y]);
        if (seg.length >= 2) {
          body += `<path d="${poly(seg)}" fill="none" stroke="#ffd400" stroke-opacity=".5" stroke-width="${(half * 2).toFixed(1)}" stroke-linecap="butt"/>`;
        }
      }

      // 5) The ideal line, from the same geometry, coloured by whether a car would be
      //    braking there. Green = on the power, red = braking, and the transition is drawn
      //    as a gradient rather than a hard switch because braking builds up over metres,
      //    not at a point.
      //
      //    First version deliberately simple, as specified: brake where the curvature AHEAD
      //    is about to rise. Curvature is read from the ideal line itself, not the
      //    centreline — the whole point of the line is that it changes the radius, so using
      //    the centreline would colour a corner the car no longer takes that tightly.
      // tiles MIT: der Kurvenausgang braucht die Kacheltypen, um Scheitel und Ausgang
      // zu finden - siehe formLine().
      const line = o.ohneLinieRechnen ? null : buildLine(pts, nrm, { closed, tiles });
      const ideal = line ? pts.map((p, i) => [p.x + nrm[i].x * line.alpha[i],
                                              p.y + nrm[i].y * line.alpha[i]]) : [];
      const brake = line ? brakeProfile(ideal, closed) : [];
      // One short segment per sample pair, each with its own colour. A single path with a
      // gradient cannot follow an arbitrary curve, so the curve is cut instead.
      const IDEAL_W = 1.1;   // was 2.2; halved on request, the line was heavier than the kerbs
      // v0.9.22, BESTELLT: "Standardmaessig die Ideallinie nirgendwo einblenden ausser im
      // Ghost-Menue und im Editor, wenn ich es angeklickt habe." Gezeichnet wird sie nur noch
      // mit mitLinie: true (oder ohneLinie: false, wie der Editor es setzt).
      const ohneIdeal = o.ohneLinie !== undefined ? o.ohneLinie : !o.mitLinie;
      for (let i = 0; i + 1 < (ohneIdeal ? 0 : ideal.length); i++) {
        const v = (brake[i] + brake[i + 1]) / 2;
        body += `<path d="M ${P2(ideal[i])} L ${P2(ideal[i + 1])}" fill="none" `
              + `stroke="${brakeColour(v)}" stroke-width="${IDEAL_W}" stroke-linecap="round"/>`;
      }
      o.lineInfo = line;
    } else {
      body += `<path d="${poly(centre)}" fill="none" stroke="#7d8698" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    // Start line and the live position marker. Die ERSTE Start/Ziel-Gerade ist die
    // Rundenlinie; jede weitere ist eine Sektorgrenze und wird gelb gezeichnet, damit man
    // sie von der ersten unterscheidet (BESTELLT: "die zweite Start/Ziel-Gerade soll sich
    // deutlich von der ersten unterscheiden").
    //
    // v1.3.15: Die Linie liegt bei 80 % der Startkachel wie auf dem Originalteil (vorher
    // 66 %, geschaetzt; BESTELLT war nur "nicht am Anfang des Teils, sondern ein Stueck
    // spaeter"). Im echten Stil ist sie das Karoband des Originals (ZIEL_*), auf JEDER
    // Startgeraden - jedes echte Teil traegt es. Die Sektorgrenzen bekommen zusaetzlich
    // einen gelben Strich zwischen den beiden Reihen. Die Sektorgrenzen im Kartenstil
    // bleiben an der Kante.
    let ersteStart = true;
    for (let ti = 0; ti < tiles.length; ti++) {
      if (tiles[ti].type !== TILE_TYPE.START) continue;
      if (o.detailed && o.echt && kachelTab) {
        const r = half - ECHT_STREIFEN, Z = ZIEL_LAENGS;
        body += querStueck(ti, Z.linieOben, ZIEL_LINIE_D, r, -r, '#ffffff', 'data-ziel="linie"');
        body += querStueck(ti, Z.linieUnten, ZIEL_LINIE_D, r, -r, '#ffffff', 'data-ziel="linie"');
        if (!ersteStart) {
          body += querStueck(ti, (Z.linieOben + Z.linieUnten) / 2, Z.linieOben - Z.linieUnten - ZIEL_LINIE_D,
                             r, -r, '#ffd400', 'data-ziel="sektor"');
        }
        for (const [reihe, erstes] of [[Z.reiheOben, ZIEL_ERSTES.oben], [Z.reiheUnten, ZIEL_ERSTES.unten]]) {
          for (let q = erstes; q - ZIEL_QUADRAT_B >= -1.001; q -= ZIEL_TEILUNG) {
            body += querStueck(ti, reihe, ZIEL_QUADRAT_H, q * r, (q - ZIEL_QUADRAT_B) * r, '#ffffff', 'data-ziel="karo"');
          }
        }
        ersteStart = false;
        continue;
      }
      let pi = kachelTab && kachelTab.start ? kachelTab.start[ti] : 0;
      if (ersteStart && kachelTab && kachelTab.zahl) {
        pi = kachelTab.start[ti] + Math.round(kachelTab.zahl[ti] * ZIEL_LAENGS.linieOben);
        const maxP = kachelTab.start[ti] + kachelTab.zahl[ti] - 1;
        if (pi > maxP) pi = maxP;
      }
      const p = pts[pi] || pts[0];
      if (!p) continue;
      const sA = [p.x + nrm[pi].x * half, p.y + nrm[pi].y * half];
      const sB = [p.x - nrm[pi].x * half, p.y - nrm[pi].y * half];
      const farbe = ersteStart ? '#3ddc84' : '#ffd400';
      body += o.detailed
        ? `<path d="M ${P2(sA)} L ${P2(sB)}" stroke="${farbe}" stroke-width="4"/>`
        : `<circle cx="${(p.x + ox).toFixed(1)}" cy="${(p.y + oy).toFixed(1)}" r="5" fill="${farbe}"/>`;
      ersteStart = false;
    }

    // ---- AUTOMATISCHE SEKTORGRENZEN (v1.3.81, WIP) ------------------------------------
    // BESTELLT: "zwischen den Teilen, wo ein Sektor wechselt, eine subtile Markierung (z. B.
    // duenne gruene Linie)". Genau auf der Fuge, quer ueber die Fahrbahn (im echten Stil
    // zwischen den Randstreifen), duenn und halb durchsichtig - die gelbe Linie der echten
    // Sektor-Startgeraden bleibt die auffaellige. Nur wenn die automatischen Sektoren fuer
    // diese Strecke gelten (autoSektorPlanFuer), und nur in der Fahrbahn-Zeichnung.
    if (o.detailed && kachelTab && o.sektorMarken !== false) {
      let plan = null;
      try { plan = autoSektorPlanFuer(tiles, closed, !!o.sektorenImmer); } catch (e) { plan = null; }
      const r = o.echt ? half - ECHT_STREIFEN : half;
      for (const k of (plan ? plan.kacheln : [])) {
        const i = k === 0 ? 0 : kachelTab.start[k];
        if (!(i >= 0) || !pts[i] || !nrm[i]) continue;
        const A = [pts[i].x + nrm[i].x * r, pts[i].y + nrm[i].y * r];
        const B = [pts[i].x - nrm[i].x * r, pts[i].y - nrm[i].y * r];
        body += `<path data-sektor="auto" d="M ${P2(A)} L ${P2(B)}" stroke="#3ddc84" `
              + `stroke-width="1.3" stroke-opacity=".8" stroke-linecap="butt"/>`;
      }
    }

    // ---- SEKTOREN AUF DER KARTE (v1.6.27, Issue #12, WIP) ----------------------------
    // BESTELLT: "Karte: Nummer im farbigen Kreis, duenner Farbsaum je Sektor; bei einer Sektor-Ansage wird der Saum
    // dicker und pulsiert." Je Sektor ein duenner Saum in seiner Farbe aussen am linken Rand (jenseits des Randsteins)
    // und am Sektoranfang die Nummer im Kreis. data-sektor-saum / data-sektor-nr tragen die Nummer (1 ..), damit
    // sektorKartePuls() (70-race.js) den Saum in allen offenen Karten pulsieren lassen kann.
    if (o.detailed && kachelTab && o.sektorMarken !== false && closed) {
      let anf = null;
      try { anf = sektorAnfaenge(tiles, closed, !!o.sektorenImmer); } catch (e) { anf = null; }
      if (anf && anf.length > 1) body += sektorSaeumeSvg(anf, pts, nrm, kachelTab, half, P2, ox, oy);
    }

    // ---- Die Autos ----------------------------------------------------------------
    //
    // `currentIndex` zeichnet EIN Auto und bleibt fuer alte Aufrufer; `o.cars` zeichnet
    // beliebig viele, mit Farbe und Kuerzel. Ein Eintrag ist
    // { index, phase, farbe, kuerzel } - phase ist die Lage INNERHALB der Kachel, 0 bis 1.
    //
    // DER VERSATZ: die alte Zeile rechnete (index + 1) * Abtastpunkte, also das ENDE der
    // Kachel, auf der das Auto steht - eine ganze Kachel zu weit. Richtig ist der Anfang
    // plus die Phase. Genauer geht es nicht: das Auto ortet sich nicht, es zaehlt Kacheln.
    // (PUNKT_R steht als Modulkonstante weiter oben - karteAutosSetzen() braucht denselben
    //  Wert, und zwei Zahlen fuer eine Punktgroesse waeren zwei Punktgroessen.)
    const autoPunkt = (a) => {
      const { index, phase, kuerzel, quer, modell } = a;
      if (index === null || index === undefined) return '';
      const i = trackPunktIndex(kachelTab, pts, index, phase);
      const p = pts[i];
      // DIE QUERLAGE als Versatz laengs der Normalen. Auf 85 Prozent der halben Breite
      // begrenzt: ein Punkt auf dem Randstein saehe aus, als laege das Auto daneben, und
      // genau das soll die Karte NICHT behaupten.
      const q = Math.max(-0.85, Math.min(0.85, quer || 0));
      const n = nrm[i] || { x: 0, y: 0 };
      const px = p.x + n.x * q * half, py = p.y + n.y * q * half;
      const x = (px + ox).toFixed(1), y = (py + oy).toFixed(1);
      // ---- DIE KAROSSERIE, gedreht in Fahrtrichtung -------------------------------
      //
      // Ein Rechteck von 8,84 x 3,54 Einheiten, also 95 x 38 mm im Massstab der Bahn, plus
      // ein Balken am Heck fuer den Spoiler. Der weisse Rand bleibt: er traegt das Auto auf
      // der schwarzen Bahn UND auf dem hellen Grund daneben.
      // v1.2.9: mit Silhouette, wenn das Modell eine hat (autoFormInnen), sonst das Rechteck.
      const w = trackWinkelBei(pts, i).toFixed(1);
      let t = `<g transform="translate(${x} ${y}) rotate(${w})${autoFormSkala(modell, a.zwilling ? AUTO_SCHATTEN_GROESSE : 1)}">`
            + autoMarkeInnen(a)
            + `</g>`;
      a.ort = { x: px + ox, y: py + oy };
      if (kuerzel && !a.zwilling) {
        t += `<text x="${x}" y="${(py + oy - 6).toFixed(1)}" text-anchor="middle" `
           + `font-size="9" font-weight="700" fill="#fff" `
           + `stroke="#0b0c0f" stroke-width="2.5" paint-order="stroke"`
           + `>${kuerzel}</text>`;
      }
      return t;
    };
    if (currentIndex != null) body += autoPunkt({ index: currentIndex, phase: 0, farbe: '#ff5c5c', kuerzel: null, quer: 0 });
    if (o.cars) {
      const kopien = o.cars.map((c) => Object.assign({}, c)), punkte = kopien.map(autoPunkt).join('');
      // v1.9.32: die Linie zwischen Zwilling und Vorbild liegt UNTER den Autos.
      for (const l of autoSchattenLinien(kopien, kopien.map((c) => c.ort))) {
        if (l.frei) body += `<line class="auto-schatten-linie" x1="${l.x1.toFixed(1)}" y1="${l.y1.toFixed(1)}" x2="${l.x2.toFixed(1)}" y2="${l.y2.toFixed(1)}" stroke="${l.farbe}" stroke-width="1" stroke-opacity="0.6" stroke-dasharray="2 2"/>`;
      }
      body += punkte;
    }

    // KEIN style-ATTRIBUT MEHR, nur eine Klasse. Groesse, Grund und Rahmen entscheidet
    // der ORT, an dem das Bild haengt - und dieser Zeichner kennt den Ort nicht. Er hat
    // dreien gleichzeitig gedient (Editor, Minikarte, Uebersichtsschirm) und allen dieselbe
    // Breitendeckelung von 520 px aufgeschrieben.
    //
    // Ein Inline-Stil schlaegt jede Regel eines Stylesheets, also blieb den Orten nur
    // !important: der Uebersichtsschirm arbeitete gegen Grund und Rahmen an, das
    // Editor-Vollbild gegen die Deckelung. Beide Behelfe fallen mit dieser Zeile weg.
    //
    // Die zweite Haelfte des Ternaers, das hier stand - `width:220px` fuer den einfachen
    // Fall -, hatte ohnehin keinen Aufrufer mehr: alle fuenf Aufrufe uebergeben
    // detailed: true. Sie sah aus wie eine Zusicherung und war keine. `o.detailed` bleibt
    // fuer die GEOMETRIE zustaendig - Fahrbahn statt Linie -, dort ist der Unterschied echt.
    // ---- 50-cm-Raster im Editor-Hintergrund ------------------------------------------
    // BESTELLT: "generiere einen Hintergrund mit horizontalen und vertikalen Linien alle
    // 50 cm." Der Editor zeichnet die Strecke in echten Bahneinheiten (TRACK_UNITS_PER_CM),
    // also sind 50 cm = 50 * TRACK_UNITS_PER_CM Zeichnungseinheiten. Ein <pattern> in
    // userSpaceOnUse richtet das Raster am Koordinatenursprung der Bahn aus (Start/Ziel),
    // und patternTransform verschiebt es um ox/oy, damit die Linien auf den Kachelmassen
    // liegen statt auf dem Kartenrand. Nur der Editor (o.grid) bekommt es - die Minikarte
    // und der Uebersichtsschirm nicht.
    let gridSvg = '';
    if (o.grid) {
      const grid = (50 * TRACK_UNITS_PER_CM).toFixed(2);
      gridSvg = `<defs><pattern id="tp-grid" width="${grid}" height="${grid}" `
              + `patternUnits="userSpaceOnUse" patternTransform="translate(${ox.toFixed(2)} ${oy.toFixed(2)})">`
              + `<path d="M ${grid} 0 L 0 0 0 ${grid}" fill="none" stroke="rgba(140,155,180,.30)" stroke-width="0.7"/>`
              + `</pattern></defs>`
              + `<rect x="0" y="0" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="url(#tp-grid)"/>`;
    }
    if (raumRect) {
      const fs = Math.max(8, Math.min(w, h) * 0.035);
      const mass = (raumRect.mx > 0 ? String(raumRect.mx).replace('.', ',') : '–') + ' × '
                 + (raumRect.my > 0 ? String(raumRect.my).replace('.', ',') : '–') + ' m';
      // v0.9.39: UNTER die Strecke (vorne in body) und mit den Moebeln aus dem Raumdesigner.
      // Die Flaechen sind <rect>, damit raumRechteckSchieben() sie beim Ziehen mitnimmt.
      // try: eine Zeichnung, die beim Laden scheitert, darf nie wieder die ganze App anhalten.
      let moebel = '';
      try {
        if (typeof raumMoebelSvg === 'function' && raumRect.mx > 0 && raumRect.my > 0) {
          moebel = raumMoebelSvg(raumRect.x + ox, raumRect.y + oy, TRACK_UNITS_PER_CM);
        }
      } catch (e) { moebel = ''; }
      body = `<g class="tp-raum">${moebel}<rect x="${(raumRect.x + ox).toFixed(1)}" y="${(raumRect.y + oy).toFixed(1)}" `
        + `width="${raumRect.w.toFixed(1)}" height="${raumRect.h.toFixed(1)}" fill="none" `
        + `stroke="rgba(110,160,255,.7)" stroke-width="2" stroke-dasharray="7 5"/>`
        + `<text x="${(raumRect.x + ox + fs * 0.4).toFixed(1)}" y="${(raumRect.y + oy + fs * 1.2).toFixed(1)}" `
        + `font-size="${fs.toFixed(1)}" fill="rgba(140,180,255,.85)">${mass}</text></g>`
        // Die Strecke als EINE Gruppe darueber: beim Ziehen verschiebt sich nur sie, per
        // CSS-transform (kein transform-Attribut - der Selbsttest zaehlt solche Gruppen als
        // Autos), und der Raum bleibt liegen.
        + '<g class="tp-strecke">' + body + '</g>';
    }
    const html = `<svg class="tp-karte" viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}">${gridSvg}${body}</svg>`;
    // DIE GEOMETRIE MIT HERAUS, damit ein Aufrufer Punkte setzen kann, ohne die Strecke neu
    // zu rechnen. Gemessen kostet ein Aufruf dieser Funktion rund 94 ms - sie rechnet
    // Mittellinie, Normalen UND die Ideallinie, und die ist eine Optimierung. Das gehoert
    // nicht in einen Anzeigetakt.
    //
    // Es ist DIESELBE Geometrie, mit der oben gezeichnet wurde, kein zweiter Rechenweg.
    return { html, closed, schluss, lineInfo: o.lineInfo,
             // kachelTab statt proSchritt: die Zuordnung Kachel -> Abtastpunkt ist keine
             // Multiplikation, siehe trackKachelTabelle(). proSchritt ist damit weg - eine
             // Zahl, die eine falsche Annahme trug, laesst man nicht "fuer alte Aufrufer"
             // stehen.
             geo: { ox, oy, kachelTab, half, pts, nrm, punktR: PUNKT_R } };
  }


  // ---- Autopunkte in ein fertiges Streckenbild setzen ---------------------------------
  //
  // Sie ZEICHNET die Strecke nicht, sie legt nur Punkte darauf. Gebraucht wird sie vom
  // Uebersichtsschirm, der zehnmal je Sekunde nachzieht - und dort waere ein neuer
  // Streckenaufbau (gemessen 94 ms) der Faden, an dem der Sendetakt haengt.
  //
  // Die Knoten werden WIEDERVERWENDET und nicht neu erzeugt: eine Gruppe je Aufruf zu
  // ersetzen erzeugt zehn Verwerfungen je Sekunde im Layout, und der Browser zeichnet dann
  // den ganzen Baum neu statt zweier Attribute.
  const NS_SVG = 'http://www.w3.org/2000/svg';
  // ---- Von der LENKANFORDERUNG zur QUERLAGE auf der Karte ----------------------------
  //
  // ZWEI GEGENLAEUFIGE KONVENTIONEN, und beide sind fuer sich richtig - nur nicht dieselbe:
  //
  //   g.querSoll   ist eine LENKANFORDERUNG. Positiv heisst RECHTS, so wie Byte 7 und so wie
  //                der Stick, dessen Anzeige `left = 75 + nx * R` nach rechts wandert, wenn
  //                der Wert steigt.
  //   diese Karte  zeichnet entlang der NORMALEN, und trackNormals() zeigt nach LINKS. Das
  //                steht seit der Randstein-Berichtigung auch bei den Kerbs.
  //
  // Wer die eine Zahl als die andere benutzt, spiegelt jedes Auto an der Mittellinie. Genau
  // das ist passiert. Gemeldet wurde es so: "Die simulierten Ghosts fahren keine Ideallinie
  // sondern immer aussen in der Kurve. Da ist eine Ideallinie in der Strecke eingezeichnet,
  // die sollen sie fahren."
  //
  // NACHGEMESSEN, im Modell und ohne jede Hardware-Frage: in einer Rechtskurve liegt die
  // gezeichnete Ideallinie bei alpha = -8,35 Zeichnungseinheiten (negative Normale = rechts
  // = innen), der Autopunkt bei querSoll = +0,97 (positive Normale = links = aussen). Zwei
  // gegenueberliegende Seiten derselben Mittellinie.
  //
  // Dass die LINIE die richtige ist, ist ebenfalls gemessen und nicht gesetzt: der Weg
  // entlang alpha ist 607 Zeichnungseinheiten lang, die Mittellinie 648 - alpha ist also die
  // innere Linie. Und ghostLineOffset() dreht ihr Vorzeichen bewusst, um daraus einen
  // Lenkbefehl zum Scheitel zu machen. Beides bleibt, wie es ist; falsch war nur, den
  // Lenkbefehl ungedreht als Ort zu zeichnen.
  //
  // EINE STELLE FUER DIE UMRECHNUNG. Zwei Zeichner benutzen sie (die Karte hier und die
  // Rennsimulation), und eine zweite Kopie waere die naechste Gelegenheit, das Vorzeichen
  // nur an einem der beiden Orte zu berichtigen.
  function querSollAlsLage(v) { return -(v || 0); }

  // opt (v1.2.12, Karte im Regenradar): { gross: Faktor fuer die Autos, ohneText: Kuerzel weglassen }.
  // Auf einer Karte von wenigen Zentimetern waere ein Auto in Bahnmass nur ein Punkt.
  function karteAutosSetzen(svg, geo, cars, opt) {
    if (!svg || !geo) return 0;
    const gross = opt && opt.gross > 0 ? opt.gross : 1;
    const ohneText = !!(opt && opt.ohneText);
    let g = svg.querySelector('g.karte-autos');
    if (!g) {
      g = document.createElementNS(NS_SVG, 'g');
      g.setAttribute('class', 'karte-autos');
      svg.appendChild(g);
    }
    const liste = cars || [];
    const orte = [];   // v1.9.32: fuer die Linie Zwilling - Vorbild
    // Fehlende Knoten anlegen, ueberzaehlige verbergen. Nicht loeschen: die Zahl der Autos
    // wechselt selten, und ein verborgener Knoten kostet nichts.
    while (g.childNodes.length < liste.length * 2) {
      // EINE GRUPPE JE AUTO, gedreht, mit Karosserie darin - und die Beschriftung DANEBEN
      // und nicht darin: sie darf sich nicht mitdrehen, sonst steht das Kuerzel in einer
      // Linkskurve auf dem Kopf. Den Inhalt (Silhouette oder Rechteck) setzt die Schleife
      // unten, und nur, wenn sich Modell oder Farbe geaendert haben.
      const c = document.createElementNS(NS_SVG, 'g');
      const t = document.createElementNS(NS_SVG, 'text');
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '9');
      t.setAttribute('font-weight', '700');
      t.setAttribute('fill', '#fff');
      t.setAttribute('stroke', '#0b0c0f');
      t.setAttribute('stroke-width', '2.5');
      t.setAttribute('paint-order', 'stroke');
      g.appendChild(c);
      g.appendChild(t);
    }
    for (let k = 0; k < g.childNodes.length / 2; k++) {
      const c = g.childNodes[k * 2], t = g.childNodes[k * 2 + 1];
      const a = liste[k];
      if (!a || a.index === null || a.index === undefined) {
        // VERBERGEN und nicht auf Groesse null setzen: eine Gruppe hat kein r, und ein
        // rect mit width 0 waere ein Strich. hidden ist die Aussage, die gemeint ist.
        c.setAttribute('visibility', 'hidden');
        t.textContent = '';
        continue;
      }
      // v1.2.32 GEMELDET: "Im virtuellen Fahren ist die Autoposition als Silhouette mit im
      // Bild. Da ist irgendwo ein Fehler." Hier stand setAttribute('visibility', 'visible').
      // visible ist kein "nicht mehr verborgen", sondern ein eigener Wert, und der schlaegt
      // das geerbte hidden der Vorfahren: das virtuelle Fahren verbirgt die ganze Seite
      // (body.vf-an main { visibility: hidden }), das Auto im Regenradar des Cockpits stand
      // aber trotzdem ueber dem 3D-Bild - in Bildschirmlage der verborgenen Karte, gemessen
      // 15 x 18 px bei (807, 414) neben dem Auto, mit der Fahrtrichtung der Karte gedreht.
      // Dasselbe gilt fuer jeden anderen verborgenen Vorfahren (eingeklappte Kachel, Tab).
      // Das Attribut entfernen heisst: wieder erben, sichtbar genau dann, wenn die Karte es ist.
      c.removeAttribute('visibility');
      const i = trackPunktIndex(geo.kachelTab, geo.pts, a.index, a.phase);
      const p = geo.pts[i], n = geo.nrm[i] || { x: 0, y: 0 };
      const q = Math.max(-0.85, Math.min(0.85, a.quer || 0));
      const x = p.x + n.x * q * geo.half + geo.ox;
      const y = p.y + n.y * q * geo.half + geo.oy;
      const w = trackWinkelBei(geo.pts, i);
      c.setAttribute('transform',
        'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + w.toFixed(1) + ')' + autoFormSkala(a.modell, gross * (a.zwilling ? AUTO_SCHATTEN_GROESSE : 1)));
      orte[k] = { x, y };
      // Neu zeichnen nur bei anderem Modell oder anderer Farbe: zehnmal je Sekunde den
      // Inhalt zu ersetzen waere genau die Verwerfung, die diese Funktion vermeiden soll.
      const form = autoMarkeForm(a);
      if (c.getAttribute('data-form') !== form) {
        c.innerHTML = autoMarkeInnen(a);
        c.setAttribute('data-form', form);
      }
      t.setAttribute('x', x.toFixed(1));
      t.setAttribute('y', (y - 6).toFixed(1));
      t.textContent = ohneText || a.zwilling ? '' : (a.kuerzel || '');   // der Schatten traegt kein Kuerzel: es stuende auf dem des Vorbilds
    }
    // v1.9.32: duenne Linie vom Vorbild zu seinem Schatten, unter den Autos; Knoten wiederverwendet.
    const linien = autoSchattenLinien(liste, orte);
    let lg = svg.querySelector('g.karte-schatten');
    if (linien.length && !lg) {
      lg = document.createElementNS(NS_SVG, 'g');
      lg.setAttribute('class', 'karte-schatten');
      svg.insertBefore(lg, svg.querySelector('g.karte-ereignis') || g);
    }
    for (let k = 0; lg && k < Math.max(linien.length, lg.childNodes.length); k++) {
      let l = lg.childNodes[k];
      const w = linien[k];
      if (!l) {
        l = document.createElementNS(NS_SVG, 'line');
        l.setAttribute('class', 'auto-schatten-linie');
        l.setAttribute('stroke-width', '1'); l.setAttribute('stroke-opacity', '0.6'); l.setAttribute('stroke-dasharray', '2 2');
        lg.appendChild(l);
      }
      if (!w || !w.frei) { l.setAttribute('visibility', 'hidden'); continue; }
      l.removeAttribute('visibility');
      l.setAttribute('x1', w.x1.toFixed(1)); l.setAttribute('y1', w.y1.toFixed(1));
      l.setAttribute('x2', w.x2.toFixed(1)); l.setAttribute('y2', w.y2.toFixed(1));
      l.setAttribute('stroke', w.farbe);
    }
    return liste.length;
  }

  // ---- ZUFALLSEVENTS AUF DER KARTE (v1.3.88) ---------------------------------------------
  //
  // BESTELLT: "Der Sektor der Fahrbahn soll dann in der Streckenansicht im Cockpit hervorgehoben
  // werden, farblich (verschiedene Farben je Ereignis)." Eine halbdurchsichtige Bahn entlang der
  // Mittellinie genau ueber den Teilen des Bereichs (ev.kacheln), in der Farbe der Ereignisart
  // (ZEV_FARBE, 74-zufallsevents.js); die Fahrbahn bleibt darunter lesbar. Bei Truemmern dazu ein
  // Warndreieck auf der richtigen Seite: die Normalen zeigen nach LINKS (siehe querSollAlsLage),
  // also links = +Normale, rechts = -Normale.
  //
  // NUR BEI EINER AENDERUNG: die Gruppe traegt eine Kennung (data-sig); stimmt sie, passiert nichts.
  // Sie liegt VOR den Autos, damit die Autos darueber gezeichnet werden. ev = null entfernt sie.
  function karteEreignisSetzen(svg, geo, ev) {
    if (!svg || !geo || !geo.kachelTab) return false;
    let g = svg.querySelector('g.karte-ereignis');
    const sig = ev ? String(ev.sig) : '';
    if (!ev) { if (g) g.remove(); return false; }
    if (g && g.getAttribute('data-sig') === sig) return false;
    if (!g) {
      g = document.createElementNS(NS_SVG, 'g');
      g.setAttribute('class', 'karte-ereignis');
      svg.insertBefore(g, svg.querySelector('g.karte-autos'));
    }
    const tab = geo.kachelTab, pts = geo.pts, nT = tab.start.length;
    const P = (p) => (p.x + geo.ox).toFixed(1) + ' ' + (p.y + geo.oy).toFixed(1);
    const liste = ev.kacheln && ev.kacheln.length ? ev.kacheln : null;
    // Die Teile eines Bereichs liegen in Fahrtrichtung hintereinander (auch ueber Start/Ziel hinweg),
    // also ist es EIN Linienzug. Der erste Punkt des folgenden Teils schliesst die Fuge.
    let d = '';
    const zahl = liste ? liste.length : nT;
    for (let j = 0; j < zahl; j++) {
      const k = liste ? liste[j] : j;
      if (!(k >= 0 && k < nT)) continue;
      const von = tab.start[k], bis = von + tab.zahl[k];
      for (let i = von; i < bis && i < pts.length; i++) d += (d ? ' L ' : 'M ') + P(pts[i]);
      if (j === zahl - 1) d += ' L ' + P(pts[bis < pts.length ? bis : 0]);
    }
    const breite = (2 * geo.half * 0.85).toFixed(1);
    let html = d ? '<path d="' + d + '" fill="none" stroke="' + ev.farbe + '" stroke-opacity=".45" stroke-width="'
      + breite + '" stroke-linecap="round" stroke-linejoin="round"/>' : '';
    if (ev.art === 'teile' && ev.teil >= 0 && ev.teil < nT) {
      const i = Math.min(pts.length - 1, tab.start[ev.teil] + Math.floor(tab.zahl[ev.teil] / 2));
      const n = geo.nrm[i] || { x: 0, y: 0 }, q = (ev.seite === 'links' ? 1 : -1) * geo.half * 0.55;
      const x = pts[i].x + n.x * q + geo.ox, y = pts[i].y + n.y * q + geo.oy, r = Math.max(5, geo.half * 0.55);
      html += '<g class="karte-truemmer" data-seite="' + ev.seite + '" transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')">'
        + '<path d="M 0 ' + (-r).toFixed(1) + ' L ' + (r * 0.9).toFixed(1) + ' ' + (r * 0.7).toFixed(1) + ' L '
        + (-r * 0.9).toFixed(1) + ' ' + (r * 0.7).toFixed(1) + ' Z" fill="' + ev.farbe + '" stroke="#111" stroke-width="1.5"/>'
        + '<text y="' + (r * 0.55).toFixed(1) + '" text-anchor="middle" font-size="' + (r * 1.1).toFixed(1)
        + '" font-weight="900" fill="#111">!</text></g>';
    }
    g.innerHTML = html;
    g.setAttribute('data-sig', sig);
    g.setAttribute('data-art', ev.art);
    g.setAttribute('data-farbe', ev.farbe);
    g.setAttribute('data-kacheln', liste ? liste.join(',') : 'alle');
    return true;
  }

  // ---- Short track code ----
  // One letter per element with a run-length count, plus the orientation. Short enough to
  // type over the phone, and readable enough to check by eye: "S G3 R2" is a start, three
  // straights, two right-handers. Deliberately not JSON in base64 — a code you cannot read
  // is a code you cannot verify.
  // H und J fuer die beiden Haarnadeln. Die Linkskurve hatte keinen Buchstaben, also fiel
  // sie beim Kopieren einer Strecke stillschweigend heraus.
  const TRACK_CODE_LETTER = { [TILE_TYPE.START]: 'S', [TILE_TYPE.STRAIGHT]: 'G',
                              [TILE_TYPE.CURVE_RIGHT]: 'R', [TILE_TYPE.CURVE_LEFT]: 'L',
                              [TILE_TYPE.PIT]: 'B', [TILE_TYPE.HAIRPIN]: 'H',
                              [TILE_TYPE.HAIRPIN_LEFT]: 'J',
                              // W/Q = Weite Kurve rechts/links, K/M = Kleine rechts/links,
                              // E = Engstelle. Ausdruecklich KEIN I: es ist von einer 1 im
                              // Code nicht zu unterscheiden, und der Leser nimmt Ziffern
                              // als Wiederholungszahl.
                              [TILE_TYPE.WEIT_RIGHT]: 'W', [TILE_TYPE.WEIT_LEFT]: 'Q',
                              [TILE_TYPE.KLEIN_RIGHT]: 'K', [TILE_TYPE.KLEIN_LEFT]: 'M',
                              [TILE_TYPE.ENGE]: 'E' };
  const TRACK_CODE_TYPE = Object.fromEntries(
    Object.entries(TRACK_CODE_LETTER).map(([k, v]) => [v, Number(k)]));

  function trackToCode(tiles, rotation) {
    let out = '', i = 0;
    while (i < tiles.length) {
      const letter = TRACK_CODE_LETTER[tiles[i].type];
      if (!letter) { i++; continue; }
      let n = 1;
      while (i + n < tiles.length && tiles[i + n].type === tiles[i].type) n++;
      out += letter + (n > 1 ? n : '');
      i += n;
    }
    const rot = ((rotation % 360) + 360) % 360;
    return out + (rot ? '@' + rot : '');
  }

  function codeToTrack(code) {
    // Jeder Buchstabe muss in BEIDE Ausdruecke, und genau davor warnt der Kommentar hier
    // seit der Haarnadel R - und genau das ist mit der Haarnadel L trotzdem passiert: der
    // Kodierer schrieb J, der Leser kannte es nicht, also fiel jede Linkshaarnadel beim
    // Einlesen still heraus und wurde beim naechsten Kopieren ueberschrieben. Die Menge
    // steht deshalb jetzt an EINER Stelle und wird aus TRACK_CODE_LETTER gebildet, statt
    // zweimal von Hand aufgezaehlt zu werden.
    const letters = Object.values(TRACK_CODE_LETTER).join('');
    // 0-9 statt \d, weil der Ausdruck hier aus einer Zeichenkette gebaut wird: in einer
    // JS-Zeichenkette muesste die Rueckwaertsschraege verdoppelt werden, und eine einfache
    // ergibt stillschweigend nur den Buchstaben d - dann faellt jede Zahl im Code durch und
    // "SG2HG2J" gilt als unlesbar. Ein Zeichenbereich braucht keine Maskierung.
    const m = String(code).trim().toUpperCase()
      .match(new RegExp('^([' + letters + '0-9]*)(?:@([0-9]{1,3}))?$'));
    if (!m || !m[1]) return null;
    const tiles = [];
    const re = new RegExp('([' + letters + '])([0-9]*)', 'g');
    let hit;
    while ((hit = re.exec(m[1])) !== null) {
      const type = TRACK_CODE_TYPE[hit[1]];
      const n = hit[2] ? parseInt(hit[2], 10) : 1;
      if (!type || !(n >= 1 && n <= 99)) return null;
      for (let k = 0; k < n; k++) tiles.push({ type });
    }
    if (!tiles.length) return null;
    // A layout always starts at start/finish; the anchor is not optional elsewhere in the
    // app, so importing something without it would break the lap counting.
    if (tiles[0].type !== TILE_TYPE.START) tiles.unshift({ type: TILE_TYPE.START });
    const rot = m[2] ? parseInt(m[2], 10) : 0;
    return { tiles, rotation: (Math.round(rot / 45) * 45) % 360 };
  }

  $('track-code-copy').onclick = async () => {
    const v = $('track-code').value;
    try { await navigator.clipboard.writeText(v); showHudToast('Code kopiert'); }
    catch (e) { $('track-code').select(); showHudToast('Bitte manuell kopieren'); }
  };

  $('track-code-apply').onclick = () => {
    const parsed = codeToTrack($('track-code-in').value);
    if (!parsed) { alert('Code nicht lesbar. Erwartet z. B. SG3R2G2R2@90 (S Start, G Gerade, R rechts, L links, H Haarnadel, B Box)'); return; }
    currentTrackTiles = parsed.tiles;
    trackRotationDeg = parsed.rotation;
    const rv = $('track-rotation-val');
    if (rv) rv.textContent = trackRotationDeg + '\u00b0';
    refreshTrackPreview();
    log(`Strecke aus Code übernommen: ${parsed.tiles.length} Teile, ${parsed.rotation}°`, 'info');
    showHudToast('Strecke übernommen');
  };

  // Wo die Autos gerade stehen, fuer die Karte. Eine Kachelnummer und eine Phase je Auto.
  //
  // ZWEI QUELLEN, und beide zaehlen dasselbe Byte: der Ghost fuehrt tileIndex und tileStart
  // in seinem Zustand mit, das gesteuerte Auto laeuft ueber dashMinimapIndex. Die Phase ist
  // geschaetzt - Zeit seit dem Kachelwechsel durch die erwartete Kacheldauer -, denn das Auto
  // ortet sich nicht. Genau das steht auch in der Doku unter "keine echte Ortung".
  //
  // Defensiv gegen die Ladereihenfolge: 90-ghosts.js wird SPAETER gebaut, garage und ghostCfg
  // sind zur Ladezeit in ihrer temporalen Todeszone. refreshTrackPreview() laeuft aber auch
  // beim Laden, also darf hier nichts davon ungeschuetzt stehen.
  function trackCarMarks() {
    const out = [];
    // Der typeof-Test steht INNEN: bei einem noch nicht ausgewerteten const wirft schon
    // typeof, und diese Funktion laeuft beim Laden mit. Ein Wurf hier nimmt die ganze IIFE
    // mit - genau die Falle, die in diesem Projekt schon OMEGA_TEST verschwinden liess.
    try {
      if (typeof garage === 'undefined') return out;
      garage.forEach(c => {
        const g = c.ghost;
        const ort = (typeof ghostOrt === 'function') ? ghostOrt(c) : null;
        if (ort !== null) {
          const kachel = Math.floor(ort);
          // v1.8.166: echte Rolle beibehalten (spielerOrt legt g.nurOrt auf playerCar an; vorher stand
          // hier fest 'ghost', weshalb imEchtOrt/mgPunktMitProbe das eigene Auto oft uebersahen).
          const rolle = c.role === 'player' ? 'player' : (c.role === 'online' ? 'online' : 'ghost');
          if (c.role === 'online') {
            // v1.8.249: Der echte Online-Partner erscheint IMMER ueber eoKartenMarken() mit seiner wahren
            // Online-Position (|eo). Ist zusaetzlich ein physischer Lokaler Zwilling aktiv und gebunden,
            // wird er als eigener Zwillingspunkt (Z:<Name>, zwilling: true) daneben eingezeichnet, damit
            // man sowohl die wahre Gegnerposition als auch den lokalen Zwilling samt Diskrepanz sieht.
            const zwAn = typeof eoZwillingAktiv === 'function' ? eoZwillingAktiv() : true;
            const eoG = zwAn && typeof eoBindung === 'function' ? eoBindung(c) : null;
            if (!eoG) return;
            const kz = typeof eoKartenKuerzel === 'function' ? ('Z' + eoKartenKuerzel(eoG).slice(0, 2)) : garageLabel(c).slice(0, 3);
            // v1.9.32: als Schatten des Vorbilds, also in DESSEN Farbe (eoGegnerFarbe, dieselbe wie sein Punkt und seine Zeile).
            out.push({ index: kachel, phase: ort - kachel, farbe: typeof eoGegnerFarbe === 'function' ? eoGegnerFarbe(eoG) : carColor(c).hex, modell: carModellWert(c.modellId),
                       kuerzel: kz, quer: querSollAlsLage(g.querSoll), rolle: 'online',
                       fern: false, zwilling: true, quelle: eoG.quelle, onlineId: eoG.key,
                       titel: t('Zwilling') + ': ' + eoG.name + ', ' + t('fährt bei dir') });
            return;
          }
          const runden = rolle === 'ghost' && c.race && Array.isArray(c.race.laps) ? c.race.laps : null;
          out.push({ index: kachel, phase: ort - kachel, farbe: carColor(c).hex, modell: carModellWert(c.modellId),
                     kuerzel: garageLabel(c).slice(0, 3),
                     quer: querSollAlsLage(g.querSoll), rolle,
                     fern: false, quelle: '', onlineId: '',
                     // v1.9.32: fuer die Mitspieler im WLAN (mpPositionen), nur bei NPCs.
                     nRunden: runden ? runden.length : 0, nLetzte: runden && runden.length ? runden[runden.length - 1].ms : 0,
                     nBeste: runden && runden.length ? Math.min.apply(null, runden.map((l) => l.ms)) : 0 });
        } else if (c.role === 'player' && typeof dashMinimapIndex === 'number') {
          out.push({ index: dashMinimapIndex,
                     phase: (typeof dashTilePhase === 'function') ? dashTilePhase() : 0.5,
                     farbe: carColor(c).hex, modell: carModellWert(c.modellId),
                     kuerzel: garageLabel(c).slice(0, 3), quer: 0, rolle: 'player' });
        }
      });
      // v1.8.166/v1.8.249: alle aktiven echten Online-Gegner auf derselben Strecke (Modus 'r') IMMER mit ihrer
      // wahren gemeldeten Position auf der Streckenkarte zeigen (auch wenn ein lokaler Zwilling mitfaehrt).
      if (typeof eoNpcMarken === 'function') {   // v1.9.32: NPCs der anderen, unter den Online-Gegnern (97f-online-npcs.js)
        const npcs = eoNpcMarken();
        for (let i = 0; i < npcs.length; i++) out.push(npcs[i]);
      }
      if (typeof eoKartenMarken === 'function') {
        const fremde = eoKartenMarken();
        for (let i = 0; i < fremde.length; i++) out.push(fremde[i]);
      }
      // v1.0.21: der Soll-Punkt des Challengers (seine Spur), neben dem echten Auto.
      const soll = typeof challengerSollMarke === 'function' ? challengerSollMarke() : null;
      if (soll) out.push(soll);
    } catch (e) { return out; }
    return out;
  }

  // Die Karte auffrischen, WAEHREND gefahren wird - sonst kleben die Autopunkte dort, wo
  // sie beim letzten Streckenwechsel standen.
  //
  // NUR WENN DER STRECKENREITER SICHTBAR IST, und das ist der ganze Trick: der Aufbau der
  // Karte ist ein innerHTML mit gut zwanzig Pfaden, und er laeuft auf demselben Faden wie der
  // 45-ms-Sendetakt. Wer im Cockpit fahrt, soll ihn nicht bezahlen. Vier Mal je Sekunde
  // reicht: schneller kann man einen Punkt auf einer 220-px-Karte nicht unterscheiden.
  setInterval(() => {
    const tab = document.getElementById('tab-track');
    // Latenz (WIP): erst die Klasse (kein Layout), offsetParent nur bei aktivem Reiter.
    if (!tab || !tab.classList.contains('active') || !tab.offsetParent) return;
    if (!currentTrackTiles.length) return;
    if (!trackCarMarks().length) return;
    refreshTrackPreview({ nurAutos: true }); // v1.7.116: ohne Speichern, Palette und Code
  }, 250);

  let trackEditorGeo = null;
  // BESTELLT: "editor: lass mich mit noch freien tasten und w finger touch in die strecke
  // zoomen". Ein Zoom-Faktor auf die Vorschaukarte; + / - (Tastatur) und Zwei-Finger-Pinch
  // aendern ihn, 0 setzt zurueck. var, weil refreshTrackPreview() schon beim Laden laeuft.
  var editorZoom = 1;
  // Verschiebung der gezoomten Karte in Bildpunkten (v0.9.16): ab Zoom > 1 ragt sie ueber den
  // Rand, und ohne Verschieben war der Rest nicht mehr erreichbar.
  var editorPan = { x: 0, y: 0 };
  function trackZoomAnwenden() {
    const k = document.querySelector('#track-preview-svg .tp-karte');
    if (!k) return;
    if (editorZoom <= 1) { editorPan = { x: 0, y: 0 }; }
    k.style.transform = editorZoom === 1 && !editorPan.x && !editorPan.y ? ''
      : 'translate(' + editorPan.x.toFixed(0) + 'px,' + editorPan.y.toFixed(0) + 'px) scale(' + editorZoom + ')';
  }
  function trackZoom(d) {
    editorZoom = Math.max(0.5, Math.min(3, Math.round((editorZoom + d) * 10) / 10));
    trackZoomAnwenden();
    if (typeof editorStreckeMerken === 'function') editorStreckeMerken();
  }
  // ---- Editor-Schalter (v0.8.29): Ideallinie, Tastenkuerzel. Je Geraet gemerkt. ----
  // var und nicht let: refreshTrackPreview() laeuft schon beim Laden, und ein let weiter unten
  // stuende dann noch in der temporalen Todeszone.
  var editorSchalter = (function () {
    // Ideallinie ab v0.9.22 AUS, bis man sie anklickt; ein frueher gespeichertes "an" (ohne
    // v: 2) zaehlt nicht, sonst bliebe sie bei allen an, die den Editor je geoeffnet haben.
    const z = { linie: false, tasten: true, raum: true, v: 2 };
    try {
      const s = JSON.parse(localStorage.getItem('omegasim-editor-schalter') || '{}');
      if (typeof s.linie === 'boolean' && s.v === 2) z.linie = s.linie;
      if (typeof s.tasten === 'boolean') z.tasten = s.tasten;
      if (typeof s.raum === 'boolean') z.raum = s.raum;
    } catch (e) { /* ohne Speicher: an */ }
    return z;
  })();
  function editorSchalterZeigen() {
    [['track-opt-linie', editorSchalter.linie], ['track-opt-tasten', editorSchalter.tasten],
     ['track-opt-raum', editorSchalter.raum]].forEach(([id, an]) => {
      const b = $(id);
      if (b) { b.classList.toggle('an', an); b.setAttribute('aria-pressed', an ? 'true' : 'false'); }
    });
    const host = $('track-fs-host');
    if (host) host.classList.toggle('ohne-tasten', !editorSchalter.tasten);
  }
  function editorSchalterUm(was) {
    editorSchalter[was] = !editorSchalter[was];
    try { localStorage.setItem('omegasim-editor-schalter', JSON.stringify(editorSchalter)); } catch (e) { /* egal */ }
    editorSchalterZeigen();
    if (was === 'linie' || was === 'raum') refreshTrackPreview();
  }

  // DIE STRECKE IM EDITOR UEBERLEBT EINEN NEUSTART (v0.9.6). Vorher stand nach dem Neuladen
  // wieder nur das Startteil da. Gebuendelt geschrieben, weil die Vorschau beim Fahren oft
  // neu gezeichnet wird.
  // var und nicht const/let: refreshTrackPreview() laeuft schon beim Laden (siehe editorZoom).
  var EDITOR_STRECKE_STORE = 'omegasim-editor-strecke';
  var editorStreckeFaellig = null;
  function editorStreckeMerken() {
    if (editorStreckeFaellig !== null) return;
    editorStreckeFaellig = setTimeout(() => {
      editorStreckeFaellig = null;
      try {
        localStorage.setItem(EDITOR_STRECKE_STORE, JSON.stringify(editorStreckeDaten()));
      } catch (e) { /* voll oder privat */ }
    }, 800);
  }
  function editorStreckeMerkenAbbrechen() {
    if (editorStreckeFaellig !== null) {
      clearTimeout(editorStreckeFaellig);
      editorStreckeFaellig = null;
    }
  }
  // v1.3.81: die Sektoren der Strecke mit (Modus und manuelle Sektoranfaenge, siehe
  // trackSektorModus). Fehlt `sek`, ist die Strecke aelter: automatisch.
  function editorStreckeDaten() {
    const sek = { m: currentTrackTiles[0] && currentTrackTiles[0].sm || null, g: [] };
    currentTrackTiles.forEach((x, i) => { if (x.sg) sek.g.push(i); });
    return { tiles: currentTrackTiles.map((x) => x.type), rotation: trackRotationDeg, zoom: editorZoom,
             sek: sek.m || sek.g.length ? sek : undefined };
  }
  function editorStreckeLaden() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(EDITOR_STRECKE_STORE) || 'null'); } catch (e) { return false; }
    if (!d || !Array.isArray(d.tiles) || d.tiles.length < 2) return false;
    const ok = Object.values(TILE_TYPE);
    if (!d.tiles.every((x) => ok.includes(x))) return false;
    currentTrackTiles = d.tiles.map((type) => ({ type }));
    if (d.sek && typeof d.sek === 'object') {
      if (d.sek.m === 'manuell' || d.sek.m === 'aus') currentTrackTiles[0].sm = d.sek.m;
      (Array.isArray(d.sek.g) ? d.sek.g : []).forEach((i) => { if (currentTrackTiles[i]) currentTrackTiles[i].sg = 1; });
    }
    if (Number.isFinite(d.rotation)) trackRotationDeg = d.rotation;
    if (Number.isFinite(d.zoom)) editorZoom = Math.max(0.5, Math.min(3, d.zoom));
    return true;
  }
  // v1.7.116: opts.nurAutos = true (4-Hz-Takt der Live-Karte): nur Karte und Autos auffrischen, ohne die Strecke zu
  // speichern (localStorage), die Palette neu zu bauen oder den Streckencode zu berechnen.
  function refreshTrackPreview(opts) {
    const nurAutos = !!(opts && opts.nurAutos === true);
    const ohneSpeichern = !!(opts && opts.ohneSpeichern === true);
    // Waehrend die Strecke im Raum gezogen wird, nicht neu zeichnen - das setzte den Zug
    // zurueck (GEMELDET: "bewegt sich immer nur ein kleines bisschen"). Nach dem Loslassen.
    if (raumZug) { raumZug.nachher = true; return; }
    if (!nurAutos && !ohneSpeichern) editorStreckeMerken();
    if (!nurAutos && typeof skStreckeGeaendert === 'function') { try { skStreckeGeaendert(); } catch (e) { /* egal */ } }
    // v1.0.17: SIMULATOR-Linie fuer die neue Strecke im Hintergrund anstossen (61-simlinie.js).
    // Beim Laden laeuft das VOR 61-simlinie.js: simVorrechnen ist hochgezogen, und alles, was
    // es sofort anfasst, ist var - der Rest laeuft erst im Zeitgeber nach dem Aufbau.
    if (typeof simVorrechnen === 'function') simVorrechnen();
    // Die Kachelzahl entscheidet, ob der Windschatten ueberhaupt rechnen kann. Hier gerufen
    // und nicht in 50-drive.js beim Laden: dort ist currentTrackTiles noch in der temporalen
    // Todeszone, siehe den Kommentar bei dirtyAirVerfuegbar().
    if (typeof dirtyAirVerfuegbar === 'function') dirtyAirVerfuegbar();
    // MIT den Autos, seit v0.5.1. Vorher stand hier ausdruecklich null, also gar kein
    // Auto - und der gruene Strich auf der Startgeraden, den man dafuer hielt, ist die
    // Start/Ziel-Linie.
    if (trackSel !== null && trackSel >= currentTrackTiles.length) trackSel = null;
    const imEditor = document.body.classList.contains('track-fs');
    const raum = editorSchalter.raum ? teileRaum() : { x: 0, y: 0 };
    const result = renderTrackPreview(currentTrackTiles, null,
      { detailed: true, cars: trackCarMarks(), echt: true,
        // In der manuellen Sektorwahl ist das hervorgehobene Teil der Fokus der Wahl.
        auswahl: imEditor ? (sekWahl ? sekWahl.sel : trackSelIndex()) : null,
        // Der Editor zeigt die Sektoren der Strecke auch im Ausdruck-Modus: sie gehoeren zur
        // Strecke, gemessen werden sie nur auf der Bahn.
        sektorenImmer: true,
        ohneLinie: !editorSchalter.linie, grid: true,
        raum: (raum.x > 0 || raum.y > 0) ? raum : null, raumVersatz });
    $('track-preview-svg').innerHTML = result.html;
    trackZoomAnwenden();
    trackEditorGeo = result.geo || null;
    if (typeof dekoSvgEinfuegen === 'function') { try { dekoSvgEinfuegen(); } catch (e) { /* ohne Deko */ } }   // v1.7.64
    trackInfoZeichnen();
    editorSchalterZeigen();
    if (!nurAutos) renderTrackPalette();
    updateTrackSpace();
    if (!nurAutos) $('track-code').value = trackToCode(currentTrackTiles, trackRotationDeg);
    const info = $('track-line-info');
    if (info) {
      // Residual in millimetres: a bare number in drawing units means nothing to a reader.
      const li = result.lineInfo;
      // UEBER EINE VORLAGE, nicht ueber den fertigen Satz. Im Woerterbuch stand die Zeile
      // mit EINGEBACKENEN ZAHLEN ("0.0 cm von 9.3 cm"), sie traf also genau eine einzige
      // Streckenlage und sonst nie - im englischen Modus stand dort deutscher Text, sobald
      // die Ideallinie irgendeinen anderen Wert hatte. Gefunden hat es der Sprachtest.
      //
      // Die Vorlage traegt Platzhalter und ist damit fuer jede Zahl dieselbe.
      info.textContent = li
        ? t('Ideallinie nutzt {a} cm von {b} cm möglichem Versatz')
            .replace('{a}', (li.span / TRACK_UNITS_PER_CM).toFixed(1))
            .replace('{b}', (li.limit / TRACK_UNITS_PER_CM).toFixed(1))
        : '';
    }
    // Auch hier durch t(): "Geschlossen" stand im Woerterbuch, "Offen" fehlte, und keines
    // von beiden wurde je nachgeschlagen, weil der Text per textContent hineingeschrieben
    // wird. Der Sprachtest sieht "Offen" nicht - es hat weder Umlaut noch deutsches
    // Funktionswort -, falsch ist es trotzdem.
    // DIE LUECKE MIT ANSCHREIBEN, in Zentimetern. "Offen" allein sagt nicht, ob ein Teil
    // fehlt oder ob es zwei Millimeter sind - und genau das ist die Frage, die man beim
    // Bauen hat. Gemeldet als "bei einer laengeren Strecke passen die Schienen am Ende
    // nicht perfekt zusammen": mit der Zahl daneben sieht man sofort, ob das noch in der
    // Toleranz liegt.
    const badge = $('track-closed-badge');
    if (currentTrackTiles.length === 0) {
      badge.textContent = '-';
    } else if (result.closed) {
      badge.textContent = t('Geschlossen ✓');
    } else if (result.schluss && result.schluss.lueckeCm !== null) {
      const l = result.schluss.lueckeCm.toFixed(0);
      const w = Math.abs(result.schluss.winkel).toFixed(0);
      badge.textContent = t('Offen') + ' (' + l + ' cm, ' + w + '°)';
    } else {
      badge.textContent = t('Offen');
    }
    // Die Teile-Liste unter dem Editor ist seit v1.2.61 entfernt (BESTELLT): die Strecke
    // wird direkt in der Karte gebaut, die Liste war nur ein Abbild davon.
    editorOptZeigen();
    $('track-rotation-val').textContent = trackRotationDeg + '°';
  }

  // Genau eine Start/Ziel-Kachel, und sie liegt auf Index 0. freshTrackTiles() legt sie
  // an, der Import und das Laden stellen sie voran - nur addTile() hatte keinen Schutz, und
  // der Start-Knopf in der Palette konnte sie beliebig oft hinten anhaengen. Eine zweite
  // Start-Kachel bricht die Rundenzaehlung, weil sie sich auf die eine Ueberfahrt stuetzt.
  // ---- AUSWAHL, EINFUEGEN, ENTFERNEN, RUECKGAENGIG (v0.8.28) -----------------------
  //
  // BESTELLT: "Ich will einzelne Teile auswaehlen und entfernen koennen und mittendrin ein
  // Teil einfuegen koennen." Gewaehlt ist ein Teil (trackSel, Index; null = das letzte).
  // Neue Teile kommen HINTER das gewaehlte, und das neue ist danach gewaehlt - wer nie
  // waehlt, baut also wie bisher hinten an. Jede Aenderung legt vorher den Stand ab
  // (trackVerlauf); Rueckgaengig holt ihn zurueck, nicht nur "letztes Teil weg".
  let trackSel = null;
  const trackVerlauf = [];
  function trackSelIndex() {
    const n = currentTrackTiles.length;
    if (!n) return null;
    return trackSel === null || trackSel >= n || trackSel < 0 ? n - 1 : trackSel;
  }
  function trackMerken() {
    trackVerlauf.push({ tiles: currentTrackTiles.map((x) => Object.assign({}, x)),
                        rot: trackRotationDeg, sel: trackSel });
    if (trackVerlauf.length > 80) trackVerlauf.shift();
  }
  function addTile(type) {
    // BESTELLT: "lass mich im editor weitere start/ziel geraden einbauen, die dann als
    // sektor gelten". Mehrere Start/Ziel-Kacheln sind jetzt erlaubt - die erste ist die
    // Rundenlinie, die weiteren sind Sektorgrenzen (siehe trackSektorAnzahl).
    const warZu = trackIstGeschlossen();
    trackMerken();
    const at = currentTrackTiles.length ? trackSelIndex() + 1 : 0;
    currentTrackTiles.splice(at, 0, { type });
    trackSel = at;
    // BESTELLT: "beim zusammenfügen ein angenehmes klick geräusch". Ein kurzer, heller Ton.
    if (typeof playTone === 'function') playTone(660, 0.045, 'sine', 0.12);
    // BESTELLT: "wenn die strecke fertig ist, ein noch befriedigenderes klack". Erst beim
    // UEBERGANG von offen zu geschlossen, nicht bei jedem weiteren Teil auf der fertigen Runde.
    if (!warZu && trackIstGeschlossen()) trackFertigKlang();
    refreshTrackPreview();
  }
  // BESTELLT: "im editor weitere start/ziel geraden einbauen, die dann als sektor gelten".
  // Die Zahl der Start/Ziel-Kacheln ist die Zahl der Sektoren: die erste ist die Rundenlinie,
  // die weiteren sind Sektorgrenzen (Zwischenzeit).
  function trackSektorAnzahl(tiles) {
    return (tiles || []).filter((t) => t.type === TILE_TYPE.START).length;
  }

  // ---- SEKTOREN DER STRECKE (v1.3.81, WIP) ---------------------------------------------
  //
  // BESTELLT: automatische Sektoren nach der Teilezahl ("bei 8 Teilen keine Sektoren, bei
  // 100 Teilen nicht mehr als 10"), dann: "Mach es so, dass Sektoren ueber den
  // Streckeneditor bestimmt werden" - ein Knopf "Sektoren" im Editor mit "automatisch
  // festlegen" oder "manuell festlegen" (Teile antippen, an denen ein Sektor beginnt).
  //
  // DIE SEKTOREN GEHOEREN ZUR STRECKE und stehen deshalb IN den Teilen, nicht daneben:
  //   tiles[0].sm   undefined = automatisch (auch jede aeltere Strecke), 'manuell', 'aus'
  //   tiles[k].sg   1 = an diesem Teil beginnt ein Sektor (nur im manuellen Modus gelesen)
  // So wandern sie mit dem Teil, wenn davor etwas eingefuegt oder entfernt wird, gehen mit
  // Rueckgaengig (trackMerken kopiert die Teile), werden mit "Meine Strecken" gespeichert
  // (die Teile liegen dort als Objekte) - und der Streckencode (trackToCode) bleibt gleich,
  // er liest nur den Typ. Weitere Start/Ziel-Teile haben Vorrang (sektorZiel, 70-race.js).
  //
  // Automatisch: die Strecke wird nach LAENGE (nicht nach Teilezahl) in N etwa gleich lange
  // Abschnitte geteilt, jede Grenze liegt auf einer Teilefuge. Gemessen ab der Rundenlinie
  // (ZIEL_LAENGS.linieOben der ersten Start/Ziel-Kachel). N = runde(Teile / 10), 1 bis 10;
  // 1 heisst keine Sektoren (8 -> 1, 15 -> 2, 25 -> 3, 100 -> 10), und nie mehr als
  // Teile / 2 - ein Abschnitt unter zwei Teilen misst nur noch die Meldegenauigkeit.
  // v1.6.56 BESTELLT: "Automatische Sektoren: Die duerfen weniger Teile haben, z.B. bei Balkonia 50 Kilometers sind es
  // 3 Sektoren, dort duerfen es 6 oder 7 sein; insgesamt anpassen, auch die kuerzesten Strecken duerfen 2-3 Sektoren
  // haben wie Homington". Jetzt etwa ein Sektor je 4 Teile, mindestens 2, hoechstens 10 (und weiter nie mehr als
  // Teile / 2): Homington (13 Teile) 3, Balkonia (25) 6, 30 Teile 8, ab 38 Teilen 10.
  function autoSektorFormel(teile) {
    const n = Math.max(2, Math.min(10, Math.round((teile || 0) / 4)));
    return Math.max(1, Math.min(n, Math.floor((teile || 0) / 2)));
  }
  function trackSektorModus(tiles) {
    const m = tiles && tiles[0] ? tiles[0].sm : undefined;
    return m === 'manuell' || m === 'aus' ? m : 'auto';
  }
  // Lage der Fugen, von der Rundenlinie aus gemessen: pos[j] ist die Laenge bis zur Fuge vor
  // Teil s+j (j = 1 .. nT-1).
  function sektorGeo(tiles) {
    const nT = tiles.length;
    let s = tiles.findIndex((t) => t.type === TILE_TYPE.START);
    if (s < 0) s = 0;
    const len = (i) => {
      try { return Math.max(1e-6, tileLength(tiles[(s + i) % nT].type)); } catch (e) { return 1; }
    };
    const linie = ZIEL_LAENGS.linieOben;
    const pos = new Array(nT).fill(0);
    let acc = len(0) * (1 - linie);
    for (let j = 1; j < nT; j++) { pos[j] = acc; acc += len(j); }
    return { s, nT, pos, gesamt: acc + len(0) * linie };
  }
  // Der Plan: `grenzen[i]` ist die Zahl der Kachelwechsel seit der Rundenlinie, nach der
  // Sektor i+1 endet (das Auto hat Teil s+j erreicht); `kacheln[i]` dieselbe Fuge als
  // Teilindex der Strecke (die Fuge VOR diesem Teil), fuer die Zeichnung. Einmal je Strecke
  // gerechnet; im Fahrtakt wird nur noch verglichen.
  function sektorPlanAus(geo, grenzen) {
    if (!grenzen.length) return null;
    const laengen = grenzen.map((j, i) => geo.pos[j] - (i ? geo.pos[grenzen[i - 1]] : 0));
    laengen.push(geo.gesamt - geo.pos[grenzen[grenzen.length - 1]]);
    return { n: grenzen.length + 1, s: geo.s, teile: geo.nT, grenzen,
             kacheln: grenzen.map((j) => (geo.s + j) % geo.nT), laengen, gesamt: geo.gesamt };
  }
  function autoSektorGrenzen(tiles, n) {
    const nT = tiles ? tiles.length : 0;
    if (!(n > 1) || nT < 4) return null;
    const geo = sektorGeo(tiles);
    const grenzen = [];
    let vor = 0;
    for (let i = 1; i < n; i++) {
      const ziel = geo.gesamt * i / n;
      const lo = vor + 1, hi = nT - (n - i);   // fuer jeden folgenden Sektor bleibt ein Teil
      let best = lo;
      for (let j = lo; j <= hi; j++) {
        if (Math.abs(geo.pos[j] - ziel) < Math.abs(geo.pos[best] - ziel)) best = j;
      }
      grenzen.push(best);
      vor = best;
    }
    return sektorPlanAus(geo, grenzen);
  }
  // Die manuell gesetzten Sektoranfaenge als Grenzen (sortiert, ohne das Start/Ziel-Teil).
  function manuelleSektorGrenzen(tiles) {
    const geo = sektorGeo(tiles);
    const out = [];
    for (let k = 0; k < geo.nT; k++) {
      if (!tiles[k].sg || k === geo.s) continue;
      out.push((k - geo.s + geo.nT) % geo.nT);
    }
    out.sort((a, b) => a - b);
    return sektorPlanAus(geo, out);
  }
  // Gelten Sektoren fuer DIESE Strecke, und welche? Nur auf einer geschlossenen Strecke,
  // nur im Bahn-Modus (immer = true: der Editor zeigt sie trotzdem), und nur, wenn keine
  // echten Sektoren gelten: weitere Start/Ziel-Kacheln haben Vorrang.
  function autoSektorPlanFuer(tiles, geschlossen, immer) {
    if (!tiles || tiles.length < 4 || !geschlossen) return null;
    if (!immer && typeof trackMode === 'string' && trackMode !== 'on') return null;
    if (trackSektorAnzahl(tiles) > 1) return null;
    const m = trackSektorModus(tiles);
    if (m === 'aus') return null;
    if (m === 'manuell') return manuelleSektorGrenzen(tiles);
    return autoSektorGrenzen(tiles, autoSektorFormel(tiles.length));
  }
  // v1.6.27 (Issue #12): die Teile, an denen die Sektoren beginnen, in Fahrtreihenfolge ab der Rundenlinie. Weitere
  // Start/Ziel-Teile (Kontakt-Sektoren) haben Vorrang, sonst die automatischen bzw. manuellen (autoSektorPlanFuer).
  const SEKTOR_FARBEN = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#d81b60', '#8d6e63', '#78909c'];
  function sektorAnfaenge(tiles, geschlossen, immer) {
    if (!tiles || tiles.length < 4) return null;
    const starts = [];
    tiles.forEach((t, i) => { if (t.type === TILE_TYPE.START) starts.push(i); });
    if (starts.length > 1) return starts;
    const plan = autoSektorPlanFuer(tiles, geschlossen, immer);
    return plan ? [plan.s].concat(plan.kacheln) : null;
  }
  function sektorSaeumeSvg(anf, pts, nrm, kachelTab, half, P2, ox, oy) {
    const n = pts.length, pIdx = (k) => (k === 0 ? 0 : kachelTab.start[k]);
    const abst = half + TRACK_KERB_W + 1.6, saum = offsetPath(pts, nrm, abst);
    let out = '';
    anf.forEach((k, i) => {
      const a = pIdx(k), b = pIdx(anf[(i + 1) % anf.length]);
      if (!(a >= 0) || !(b >= 0)) return;
      const idx = [];
      for (let j = a, z = 0; z <= n; z++) { idx.push(j); if (j === b && z > 0) break; j = (j + 1) % n; }
      const farbe = SEKTOR_FARBEN[i % SEKTOR_FARBEN.length];
      out += '<path class="sektor-saum" data-sektor-saum="' + (i + 1) + '" d="M ' + idx.map((j) => P2(saum[j])).join(' L ')
           + '" fill="none" stroke="' + farbe + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
      const q = pts[a], m = nrm[a] || { x: 0, y: 0 }, r = half + TRACK_KERB_W + 7.5;
      const cx = (q.x + m.x * r + ox).toFixed(1), cy = (q.y + m.y * r + oy).toFixed(1);
      out += '<g class="sektor-nr" data-sektor-nr="' + (i + 1) + '"><circle cx="' + cx + '" cy="' + cy + '" r="5.2" fill="' + farbe
           + '" stroke="#0b0c0f" stroke-width="1"/><text x="' + cx + '" y="' + cy + '" dy="2.6" text-anchor="middle" font-size="7.5" '
           + 'font-weight="800" fill="#fff" stroke="#0b0c0f" stroke-width="1.6" paint-order="stroke">' + (i + 1) + '</text></g>';
    });
    return out;
  }
  function trackIstGeschlossen() {
    if (currentTrackTiles.length < 3) return false;
    if (typeof trackCenterline !== 'function' || typeof trackSchluss !== 'function') return false;
    // v1.3.87: .closed lesen. Hier stand das ganze Ergebnis von trackSchluss() - ein Objekt, also
    // IMMER wahr: der "Strecke fertig"-Klang beim Schliessen spielte darum nie (warZu war stets wahr).
    try { return !!trackSchluss(trackCenterline(currentTrackTiles)).closed; } catch (e) { return false; }
  }
  // Befriedigendes Klack (ein bisschen wie bei Legovideospielen): drei schnell ansteigende
  // Toene, der letzte laenger und heller.
  function trackFertigKlang() {
    if (typeof playTone !== 'function') return;
    playTone(520, 0.05, 'sine', 0.18);
    setTimeout(() => playTone(780, 0.07, 'sine', 0.2), 55);
    setTimeout(() => playTone(1040, 0.1, 'sine', 0.24), 120);
  }
  function trackTeilEntfernen() {
    const i = trackSelIndex();
    if (!(i > 0)) { showHudToast(t('Start/Ziel bleibt')); return false; }
    trackMerken();
    currentTrackTiles.splice(i, 1);
    trackSel = i - 1;
    refreshTrackPreview();
    return true;
  }
  function trackRueckgaengig() {
    const s = trackVerlauf.pop();
    if (!s) { showHudToast(t('Nichts rückgängig zu machen')); return false; }
    currentTrackTiles = s.tiles;
    trackRotationDeg = s.rot;
    trackSel = s.sel;
    refreshTrackPreview();
    return true;
  }
  function trackAuswahlSchritt(d) {
    const n = currentTrackTiles.length;
    if (!n) return;
    trackSel = ((trackSelIndex() + d) % n + n) % n;
    refreshTrackPreview();
  }
  // LAENGE: die Summe der Teile, dieselbe Laenge, mit der Ghosts und Rundenzeit rechnen
  // (tileLength, 90-ghosts.js). Dazu das 50-fache in km: die Autos sind 1:50.
  function trackLaengeM(tiles) {
    let u = 0;
    for (const k of tiles || []) u += tileLength(k.type);
    return u / TRACK_UNITS_PER_CM / 100;
  }
  function trackLaengeText(tiles) {
    const m = trackLaengeM(tiles);
    const fmt = (x, n) => x.toFixed(n).replace('.', lang === 'en' ? '.' : ',');
    return t('Länge') + ' ' + fmt(m, 2) + ' m · 1:50 = ' + fmt(m * 50 / 1000, 2) + ' km';
  }

  // ---- MEINE TEILE: was im Karton ist, und was die Strecke davon braucht --------------
  const TEILE_KEY = 'omegasim-teile';
  // BESTELLT: "let me determine the maximum size of the room as a rectangle (x and y, in
  // meters, format X.Y)". Die Zufallsstrecke muss in dieses Rechteck passen (45°-Schritte).
  // Default 0 m x 0 m = keine Begrenzung: die Zufallsstrecke ignoriert den Raum, bis der
  // Nutzer eine Groesse eintraegt. Ein Wert 0 je Achse heisst "diese Richtung unbegrenzt".
  const RAUM_KEY = 'omegasim-raum';
  // ---- RAUMGESTALTER-KONSTANTEN, HIER und nicht in 60b-raum.js (v0.9.44) -------------
  // GEMELDET (Start-Diagnose, APK 0.9.43): "Uncaught ReferenceError: Cannot access
  // 'RAUM_ZELLE_CM' before initialization". Die Editor-Vorschau zeichnet beim LADEN schon den
  // Raum mit Moebeln (raumMoebelSvg -> raumFormLaden), und das lief, bevor 60b-raum.js seine
  // const angelegt hatte - temporale Todeszone, die ganze App stand. Die Funktionen sind
  // hochgezogen, die Konstanten nicht; deshalb gehoeren sie vor den ersten Aufruf.
  const RAUM_FORM_KEY = 'omegasim-raum-form';
  const RAUM_ZELLE_CM = 10;
  const RAUM_FIT_CM = 5;                    // Raster der Einpassung
  const RAUM_RAND_CM = 2;                   // Abstand der Bahnkante zu Wand und Moebeln
  const RAUM_STANDARD = { x: 3, y: 2.5 };
  // ---- DIE STRECKE IM RAUM VERSCHIEBEN (v0.9.11) ---------------------------------------
  // Der Versatz (cm) legt das Raum-Rechteck gegen die Strecke - fuers Aufbauen auf dem Boden:
  // wo im Zimmer liegt die Strecke? Er aendert die Strecke nicht. var, weil refreshTrackPreview()
  // schon beim Laden laeuft. Beim Ziehen wird nur das Rechteck im SVG bewegt (eine ganze
  // Vorschau kostet rund 94 ms), neu gezeichnet wird beim Loslassen.
  var RAUM_VERSATZ_KEY = 'omegasim-raum-versatz';
  var raumVersatz = (function () {
    try { const v = JSON.parse(localStorage.getItem('omegasim-raum-versatz') || 'null'); if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return v; } catch (e) { /* privat */ }
    return { x: 0, y: 0 };
  })();
  function raumVersatzSpeichern() {
    try { localStorage.setItem(RAUM_VERSATZ_KEY, JSON.stringify(raumVersatz)); } catch (e) { /* privat */ }
  }
  // Rechteck sofort um (dx, dy) Kartenpunkte verschieben, ohne neu zu zeichnen.
  function raumRechteckSchieben(dxEinh, dyEinh) {
    const g = document.querySelector('#track-preview-svg .tp-raum');
    if (!g) return false;
    g.querySelectorAll('rect, text').forEach((el) => {
      el.setAttribute('x', (parseFloat(el.getAttribute('x')) + dxEinh).toFixed(1));
      el.setAttribute('y', (parseFloat(el.getAttribute('y')) + dyEinh).toFixed(1));
    });
    raumVersatz.x += dxEinh / TRACK_UNITS_PER_CM;
    raumVersatz.y += dyEinh / TRACK_UNITS_PER_CM;
    return true;
  }
  function raumVersatzNull() {
    raumVersatz = { x: 0, y: 0 };
    raumVersatzSpeichern();
    refreshTrackPreview();
  }
  let raumNeuZeichnen = null;
  function raumSpaeterZeichnen() {
    clearTimeout(raumNeuZeichnen);
    raumNeuZeichnen = setTimeout(() => { raumVersatzSpeichern(); refreshTrackPreview(); }, 350);
  }
  // ---- DIE STRECKE IM RAUM ZIEHEN (v0.9.45) -------------------------------------------
  // GEMELDET: "Im Editor klappt das Druecken und Ziehen des Raumumrisses bzw. der Strecke im
  // Raum nicht. Das bewegt sich immer nur ein kleines bisschen." Drei Ursachen: der Zug
  // verschob das Raumrechteck GEGEN die Fingerrichtung, auf Touch brach der Browser die
  // Geste nach wenigen Pixeln ab (kein touch-action: none), und jedes Neuzeichnen mitten im
  // Zug setzte ihn zurueck. Jetzt bleibt der Raum (der Boden) liegen und die STRECKE folgt
  // Finger, Maus und rechtem Stick; neu gezeichnet wird erst nach dem Loslassen.
  var raumZug = null;   // { x, y } Verschiebung in Kartenpunkten, solange gezogen wird
  function streckeImRaumSchieben(dxEinh, dyEinh) {
    const g = document.querySelector('#track-preview-svg .tp-strecke');
    if (!g || !document.querySelector('#track-preview-svg .tp-raum')) return false;
    if (!raumZug) raumZug = { x: 0, y: 0, nachher: false };
    raumZug.x += dxEinh; raumZug.y += dyEinh;
    g.style.transform = 'translate(' + raumZug.x.toFixed(1) + 'px,' + raumZug.y.toFixed(1) + 'px)';
    // Strecke nach rechts = Raum relativ zur Strecke nach links.
    raumVersatz.x -= dxEinh / TRACK_UNITS_PER_CM;
    raumVersatz.y -= dyEinh / TRACK_UNITS_PER_CM;
    return true;
  }
  function raumZugEnde() {
    if (!raumZug) return;
    raumZug = null;
    raumVersatzSpeichern();
    refreshTrackPreview();
  }
  // Rechter Stick im Editor-Vollbild (aus pollGamepad): schiebt mit bis zu 60 cm/s; R3 zentriert.
  let raumStickAt = 0, raumR3Vor = false, raumStickZiel = null;
  function raumVersatzStick(ax, ay, r3) {
    const jetzt = performance.now();
    const dt = Math.min(0.1, (jetzt - (raumStickAt || jetzt)) / 1000);
    raumStickAt = jetzt;
    if (r3 && !raumR3Vor) raumVersatzNull();
    raumR3Vor = r3;
    const tot = 0.2;
    const x = Math.abs(ax) > tot ? ax : 0, y = Math.abs(ay) > tot ? ay : 0;
    if (!x && !y) {
      if (raumZug && raumStickZiel) { clearTimeout(raumStickZiel); raumStickZiel = setTimeout(raumZugEnde, 250); }
      return;
    }
    const cm = 60 * dt;
    if (streckeImRaumSchieben(x * cm * TRACK_UNITS_PER_CM, y * cm * TRACK_UNITS_PER_CM)) {
      clearTimeout(raumStickZiel);
      raumStickZiel = setTimeout(raumZugEnde, 250);
    }
  }
  (function raumZiehenAnbinden() {
    const host = $('track-preview-svg');
    if (!host) return;
    let a = null, gezogen = false;
    host.addEventListener('pointerdown', (e) => {
      const pan = editorZoom > 1;
      if (!e.isPrimary || (!pan && !host.querySelector('.tp-raum'))) { a = null; return; }
      const svg = host.querySelector('svg.tp-karte');
      if (!svg) return;
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
      a = { x: e.clientX, y: e.clientY, k: vb && r.width ? vb.width / r.width : 1, id: e.pointerId, pan };
      gezogen = false;
    });
    host.addEventListener('pointermove', (e) => {
      if (!a || e.pointerId !== a.id) return;
      const dx = e.clientX - a.x, dy = e.clientY - a.y;
      if (!gezogen && Math.hypot(dx, dy) < 6) return;
      if (!gezogen) { try { host.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } }
      gezogen = true;
      e.preventDefault();
      if (a.pan) {
        // Gezoomt: die Ansicht verschieben.
        editorPan.x += dx; editorPan.y += dy;
        trackZoomAnwenden();
      } else {
        streckeImRaumSchieben(dx * a.k, dy * a.k);
      }
      a.x = e.clientX; a.y = e.clientY;
    });
    // Mausrad zoomt im Editor-Vollbild (ausserhalb bleibt es Seitenbildlauf).
    host.addEventListener('wheel', (e) => {
      if (!document.body.classList.contains('track-fs') && !e.ctrlKey) return;
      e.preventDefault();
      trackZoom(e.deltaY < 0 ? 0.1 : -0.1);
    }, { passive: false });
    const ende = () => { if (a && gezogen) raumZugEnde(); a = null; };
    host.addEventListener('pointerup', ende);
    host.addEventListener('pointercancel', ende);
    host.addEventListener('lostpointercapture', ende);
    // Ein Zug ist kein Antippen: den Klick danach nicht als Kachelwahl werten.
    host.addEventListener('click', (e) => { if (gezogen) { e.stopPropagation(); e.preventDefault(); gezogen = false; } }, true);
  })();
  const RAUM_DEFAULT = { x: 0, y: 0 };
  const TEILE_SORTEN = [TILE_TYPE.START, TILE_TYPE.STRAIGHT, TILE_TYPE.CURVE_LEFT, TILE_TYPE.CURVE_RIGHT,
    TILE_TYPE.HAIRPIN_LEFT, TILE_TYPE.HAIRPIN, TILE_TYPE.WEIT_LEFT, TILE_TYPE.WEIT_RIGHT,
    TILE_TYPE.KLEIN_LEFT, TILE_TYPE.KLEIN_RIGHT, TILE_TYPE.PIT, TILE_TYPE.ENGE];
  // Die Pakete, wie sie der Nutzer beschrieben hat: Grundpackung 8 rechts, 2 links,
  // 4 Geraden, 1 Start; Haarnadel-Set links und rechts; 30-Grad-Aussenkurven 2 L, 2 R.
  const TEILE_PAKETE = {
    grund: [[TILE_TYPE.CURVE_RIGHT, 8], [TILE_TYPE.CURVE_LEFT, 2], [TILE_TYPE.STRAIGHT, 4], [TILE_TYPE.START, 1]],
    // Spiegeldbild der Grundpackung: 8 links, 2 rechts, gleiche Geraden - und bewusst KEIN
    // Start/Ziel, weil es das nur einmal gibt und die Grundpackung es schon liefert.
    links: [[TILE_TYPE.CURVE_LEFT, 8], [TILE_TYPE.CURVE_RIGHT, 2], [TILE_TYPE.STRAIGHT, 4]],
    haarnadel: [[TILE_TYPE.HAIRPIN_LEFT, 1], [TILE_TYPE.HAIRPIN, 1]],
    dreissig: [[TILE_TYPE.WEIT_LEFT, 2], [TILE_TYPE.WEIT_RIGHT, 2]],
    enge: [[TILE_TYPE.ENGE, 1]],
  };
  function teileBestand() {
    try {
      const x = JSON.parse(localStorage.getItem(TEILE_KEY) || 'null');
      return x && typeof x === 'object' ? x : null;
    } catch (e) { return null; }
  }
  // Raumgrenzen (m) fuer die Zufallsstrecke. Fehlt der Eintrag oder ist er unbrauchbar,
  // gilt 0 x 0 - also keine Begrenzung. 0 je Achse heisst "diese Richtung unbegrenzt".
  function teileRaum() {
    let r = null;
    try { r = JSON.parse(localStorage.getItem(RAUM_KEY) || 'null'); } catch (e) { r = null; }
    if (!r || typeof r !== 'object') return { x: 0, y: 0 };
    return { x: Math.max(0, +r.x || 0), y: Math.max(0, +r.y || 0) };
  }
  function teileRaumSpeichern(r) {
    try { localStorage.setItem(RAUM_KEY, JSON.stringify({ x: +r.x || 0, y: +r.y || 0 })); } catch (e) { /* privat */ }
  }
  function teileSpeichern(b) {
    try { if (b) localStorage.setItem(TEILE_KEY, JSON.stringify(b)); else localStorage.removeItem(TEILE_KEY); } catch (e) { /* privat */ }
    // Neuer Bestand: die Zufallsstrecken duerfen wiederkommen, sonst blockiert der
    // "nicht zweimal dieselbe"-Schutz die Erzeugung dauerhaft.
    trackZufallCodes = [];
    teileZeichnen();
    refreshTrackPreview();
    // v1.3.5: "Boxengasse erzwingen" haengt am Bestand.
    if (typeof editorOptZeigen === 'function') editorOptZeigen();
  }
  // Je Sorte: vorhanden (null = nicht gezaehlt), gebraucht, Rest.
  function teileBilanz(tiles) {
    const b = teileBestand();
    const braucht = {};
    for (const k of tiles || []) braucht[k.type] = (braucht[k.type] || 0) + 1;
    return TEILE_SORTEN.map((typ) => {
      const hat = b && b[typ] !== undefined && b[typ] !== null ? +b[typ] : null;
      const n = braucht[typ] || 0;
      return { typ, hat, braucht: n, rest: hat === null ? null : hat - n };
    });
  }
  // Symbol je Sorte fuer die "Meine Teile"-Liste. Dieselben Linien wie die Bildleiste im
  // Editor (TRACK_PALETTE), damit das Teil dort und hier gleich aussieht; Start/Ziel fehlt
  // in der Bildleiste und bekommt hier ein Zielflaggen-Band. Bewusst EIN Ort mehr als die
  // Bildleiste, weil diese Liste auch Typen zeigt, die dort nicht anwaehlbar sind.
  const TILE_ICON = {
    [TILE_TYPE.START]: '<path d="M4 9 H20 M4 15 H20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      + '<rect x="4" y="9" width="2" height="3" fill="currentColor"/><rect x="8" y="9" width="2" height="3" fill="currentColor"/>'
      + '<rect x="12" y="9" width="2" height="3" fill="currentColor"/><rect x="16" y="9" width="2" height="3" fill="currentColor"/>'
      + '<rect x="6" y="12" width="2" height="3" fill="currentColor"/><rect x="10" y="12" width="2" height="3" fill="currentColor"/>'
      + '<rect x="14" y="12" width="2" height="3" fill="currentColor"/><rect x="18" y="12" width="2" height="3" fill="currentColor"/>',
    [TILE_TYPE.STRAIGHT]: '<path d="M12 22 L12 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.CURVE_LEFT]: '<path d="M18 22 L18 13 A7 7 0 0 0 11 6 L4 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.CURVE_RIGHT]: '<path d="M6 22 L6 13 A7 7 0 0 1 13 6 L20 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.HAIRPIN_LEFT]: '<path d="M16 22 L16 14 A5 5 0 0 0 6 14 L6 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
      + '<path d="M16 22 L16 19" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
    [TILE_TYPE.HAIRPIN]: '<path d="M8 22 L8 14 A5 5 0 0 1 18 14 L18 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
      + '<path d="M8 22 L8 19" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
    [TILE_TYPE.WEIT_LEFT]: '<path d="M15 22 L15 12 A20 20 0 0 0 9.5 3.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.WEIT_RIGHT]: '<path d="M9 22 L9 12 A20 20 0 0 1 14.5 3.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.KLEIN_LEFT]: '<path d="M16 22 L16 13 A7 7 0 0 0 12.2 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.KLEIN_RIGHT]: '<path d="M8 22 L8 13 A7 7 0 0 1 11.8 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    [TILE_TYPE.PIT]: '<path d="M8 22 L8 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
      + '<path d="M16 20 L16 9 A5 5 0 0 1 21 4" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5" stroke-linecap="round"/>',
    [TILE_TYPE.ENGE]: '<path d="M7 2 L7 8 L10 12 L10 22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M17 2 L17 8 L14 12 L14 22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  // ---- ECHTE TEILEBILDER (v1.3.5) ------------------------------------------------------
  // BESTELLT: "Streckenteile im Streckeneditor durch die echten Renders ersetzen bei den
  // Teileauswahl-Buttons am unteren Bildschirmrand; die Teilebildchen auch im 'Meine Teile'-
  // Menue anzeigen." Derselbe Zeichner wie Editor und Ladeanimation (renderTrackPreview, echt),
  // je Sorte EINMAL gerechnet und als Text gemerkt - die Leiste wird bei jedem Druck aufs
  // Steuerkreuz neu markiert, das darf keine Streckenberechnung ausloesen. Immer nach oben
  // gerichtet (trackRotationDeg kurz 0), egal wie die Strecke im Editor gedreht ist. Das
  // Strichsymbol (TILE_ICON / TRACK_PALETTE.icon) bleibt nur der Rueckfall, falls das Zeichnen
  // scheitert.
  const TEIL_BILD = {};
  function teilBildSvg(typ, klasse) {
    if (TEIL_BILD[typ] === undefined) {
      const rot = trackRotationDeg;
      let html = '';
      try {
        trackRotationDeg = 0;
        html = renderTrackPreview([{ type: typ }], null,
          { detailed: true, echt: true, ohneLinie: true, ohneLinieRechnen: true, rand: 3 }).html;
      } catch (e) { html = ''; } finally { trackRotationDeg = rot; }
      if (!/^<svg/.test(html)) return '';            // nicht merken: beim naechsten Mal neu versuchen
      TEIL_BILD[typ] = html.replace('class="tp-karte"', 'class="teil-bild" aria-hidden="true" focusable="false"');
    }
    return klasse ? TEIL_BILD[typ].replace('class="teil-bild"', 'class="teil-bild ' + klasse + '"') : TEIL_BILD[typ];
  }
  function teileZeichnen() {
    const host = $('teile-liste');
    if (!host) return;
    const b = teileBestand() || {};
    // v1.3.5: stehen die Zeilen schon, nur die Zahlen setzen. Mit den Teilebildern waere ein
    // Neuaufbau je Plus/Minus (beim Halten mehrmals je Sekunde) rund 100 kB SVG zum Parsen.
    const da = host.querySelectorAll('.teile-zeile');
    if (da.length === TEILE_SORTEN.length && [...da].every((z, i) => +z.dataset.teile === TEILE_SORTEN[i])) {
      da.forEach((z, i) => {
        const typ = TEILE_SORTEN[i], v = b[typ];
        z.querySelector('.teile-zahl').textContent = v === undefined || v === null ? 0 : +v;
        z.querySelector('.teile-name').textContent = t(TILE_LABEL[typ] || ('0x' + typ.toString(16)));
      });
      return;
    }
    host.innerHTML = '';
    for (const typ of TEILE_SORTEN) {
      const z = document.createElement('div');
      z.className = 'teile-zeile';
      z.dataset.teile = typ;
      z.tabIndex = 0;
      z.setAttribute('role', 'button');
      const name = t(TILE_LABEL[typ] || ('0x' + typ.toString(16)));
      z.setAttribute('aria-label', name);
      const wert = b[typ] === undefined || b[typ] === null ? 0 : +b[typ];
      // Symbol links, Name in der Mitte, rechts Minus/Zahl/Plus - so aendert man den
      // Bestand mit der Maus oder dem Finger und nicht nur mit dem D-Pad.
      z.innerHTML = (teilBildSvg(typ, 'teile-ic')
          || '<svg class="teile-ic" viewBox="0 0 24 24" aria-hidden="true">' + (TILE_ICON[typ] || '') + '</svg>')
          + '<span class="teile-name"></span>'
          + '<span class="teile-steuer">'
          + '<button class="teile-minus" type="button" aria-label="' + name + ' weniger">&#8722;</button>'
          + '<span class="teile-zahl"></span>'
          + '<button class="teile-plus" type="button" aria-label="' + name + ' mehr">+</button>'
          + '</span>';
      z.querySelector('.teile-name').textContent = name;
      z.querySelector('.teile-zahl').textContent = wert;
      z.querySelector('.teile-minus').onclick = (e) => { e.stopPropagation(); teileAendern(typ, -1); };
      z.querySelector('.teile-plus').onclick = (e) => { e.stopPropagation(); teileAendern(typ, 1); };
      host.appendChild(z);
    }
  }
  // D-Pad links/rechts auf einer Zeile: eine Sorte um d veraendern (unten 0, oben 9999).
  function teileAendern(typ, d) {
    const neu = Object.assign({}, teileBestand() || {});
    const alt = neu[typ] === undefined || neu[typ] === null ? 0 : +neu[typ];
    neu[typ] = Math.max(0, Math.min(9999, alt + d));
    teileSpeichern(neu);
  }
  function teilePaket(name) {
    const neu = Object.assign({}, teileBestand() || {});
    for (const [typ, n] of TEILE_PAKETE[name] || []) neu[typ] = (neu[typ] ? +neu[typ] : 0) + n;
    teileSpeichern(neu);
  }
  const teileKnopf = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  teileKnopf('teile-grund', () => teilePaket('grund'));
  teileKnopf('teile-links', () => teilePaket('links'));
  teileKnopf('teile-haarnadel', () => teilePaket('haarnadel'));
  teileKnopf('teile-dreissig', () => teilePaket('dreissig'));
  teileKnopf('teile-enge', () => teilePaket('enge'));
  teileKnopf('teile-leer', () => { const n = {}; TEILE_SORTEN.forEach((x) => { n[x] = 0; }); teileSpeichern(n); });
  teileZeichnen();

  // Raumgrenze (m) einer Achse um delta aendern (0,1 je Schritt, beim Halten groesser).
  // Top-level, damit das Steuerkreuz in 50b-menu-nav.js (row.kind 'raum') dieselbe Stelle
  // schreibt wie die Minus/Plus-Knoepfe - keine zweite Kopie von teileRaum().
  function raumAendern(achse, delta) {
    const r = teileRaum();
    r[achse] = Math.max(0, Math.min(99, Math.round((r[achse] + delta) * 10) / 10));
    teileRaumSpeichern(r);
    if (typeof raumAnzeigen === 'function') raumAnzeigen();
    // Das Raum-Rechteck zeichnet erst der Editor (refreshTrackPreview). Beim Halten der
    // Knoepfe wuerde jede 0,1-Stufe sonst die teure Streckenberechnung neu ausloesen.
    if (document.body.classList.contains('track-fs')) refreshTrackPreview();
  }

  // Raumgrenzen (m) fuer die Zufallsstrecke: zwei Felder "Breite" und "Tiefe", Format X.Y (z. B. 1,2).
  // 0 (oder leer) heisst "keine Begrenzung". Minus/Plus-Knoepfe aendern um 0,1, beim Halten
  // beschleunigt (erst schneller, dann groessere Schritte) - dasselbe Muster wie das Steuerkreuz.
  const raumX = $('teile-raum-x'), raumY = $('teile-raum-y');
  let raumAnzeigen = () => {};
  if (raumX && raumY) {
    raumAnzeigen = () => {
      const r = teileRaum();
      raumX.value = String(r.x);
      raumY.value = String(r.y);
    };
    const lesen = () => {
      // Punkt und Komma gleichwertig (X.Y oder X,Y); leer oder unlesbar = 0 (keine Begrenzung).
      const parse = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n >= 0 ? Math.min(99, n) : 0; };
      teileRaumSpeichern({ x: parse(raumX.value), y: parse(raumY.value) });
      raumAnzeigen();
      refreshTrackPreview();
    };
    raumX.addEventListener('change', lesen);
    raumY.addEventListener('change', lesen);
    // Minus/Plus je Achse: 0,1 je Klick, beim Halten schneller/groesser (Date.now-Muster).
    const raumHold = (btn, achse, richtung) => {
      let timer = null, start = 0, last = 0;
      const step = (schritt) => { raumAendern(achse, richtung * schritt); };
      const begin = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (btn.setPointerCapture && e.pointerId !== undefined) { try { btn.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } }
        step(0.1);
        start = last = Date.now();
        let delay = 300;
        const tick = () => {
          const now = Date.now();
          const beschleunigt = now - start >= 500;
          const schritt = beschleunigt ? 0.5 : 0.1;
          delay = last === start ? 300 : (beschleunigt ? 70 : 120);
          if (now - last >= delay) { last = now; step(schritt); }
          timer = setTimeout(tick, delay);
        };
        timer = setTimeout(tick, delay);
      };
      const end = () => { if (timer) { clearTimeout(timer); timer = null; } };
      btn.addEventListener('pointerdown', begin);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointerleave', end);
      btn.addEventListener('pointercancel', end);
    };
    const rm = (id, achse, richtung) => { const b = $(id); if (b) raumHold(b, achse, richtung); };
    rm('raum-x-minus', 'x', -1); rm('raum-x-plus', 'x', 1);
    rm('raum-y-minus', 'y', -1); rm('raum-y-plus', 'y', 1);
    raumAnzeigen();
  }

  // Anzeige oben im Vollbild: Laenge, Teilebilanz; dazu die Tastenbelegung.
  function trackInfoZeichnen() {
    const info = $('track-fs-info');
    const bilanz = teileBilanz(currentTrackTiles).filter((x) => x.hat !== null);
    const fehlt = bilanz.filter((x) => x.rest < 0);
    let html = trackLaengeText(currentTrackTiles);
    if (bilanz.length) {
      const uebrig = bilanz.reduce((s, x) => s + Math.max(0, x.rest), 0);
      html += ' · ' + (fehlt.length
        ? '<span class="tp-fehlt">' + t('Fehlt') + ': ' + fehlt.map((x) => (-x.rest) + '× ' + t(TILE_LABEL[x.typ])).join(', ') + '</span>'
        : '<span class="tp-da">' + t('Alle Teile da') + '</span>')
        + ' · ' + uebrig + ' ' + t('übrig');
    }
    if (info) info.innerHTML = html;
    const l = $('track-laenge');
    if (l) l.textContent = trackLaengeText(currentTrackTiles) + ' · ' + currentTrackTiles.length + ' ' + t('Teile');
    const k = $('track-fs-tasten');
    if (k) k.textContent = t('✕/Enter einfügen · □/Entf entfernen · L1 R1/Q E Teil wählen · △/R drehen · ○/Z zurück · L3/Esc schließen');
  }
  // ---- Symbol palette ----
  // The same five actions as the text buttons above, as icons, so they still fit under the
  // map in fullscreen. Order follows the physical layout of a controller's thinking:
  // left curve, straight, start/finish, pit, right curve — turning left on the left.
  // Die Leiste ist wie das Lenkrad angeordnet: was nach LINKS dreht, liegt links, was nach
  // RECHTS dreht, rechts, die Geraden in der Mitte. Die beiden Haarnadeln stehen ganz
  // aussen, weil sie die extremste Drehung sind - und weil man sie so am Rand des Schirms
  // mit dem Daumen trifft. Vorher lagen BEIDE Haarnadeln rechts, eine Linkshaarnadel war
  // also am falschen Ende zu suchen.
  const TRACK_PALETTE = [
    // BESTELLT: "im editor weitere start/ziel geraden einbauen, die dann als sektor gelten".
    // Start/Ziel ist jetzt in der Palette, damit man eine zweite Rundenlinie als Sektor
    // legen kann. Die erste Kachel bleibt die Rundenlinie (siehe sektorZiel()).
    { key: 'start', type: () => TILE_TYPE.START, cap: 'Start/Ziel',
      icon: '<path d="M4 9 H20 M4 15 H20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
          + '<rect x="4" y="9" width="2" height="3" fill="currentColor"/><rect x="8" y="9" width="2" height="3" fill="currentColor"/>'
          + '<rect x="12" y="9" width="2" height="3" fill="currentColor"/><rect x="16" y="9" width="2" height="3" fill="currentColor"/>'
          + '<rect x="6" y="12" width="2" height="3" fill="currentColor"/><rect x="10" y="12" width="2" height="3" fill="currentColor"/>'
          + '<rect x="14" y="12" width="2" height="3" fill="currentColor"/><rect x="18" y="12" width="2" height="3" fill="currentColor"/>' },
    { key: 'hairpin-left', type: () => TILE_TYPE.HAIRPIN_LEFT, cap: 'Haarnadel L',
      icon: '<path d="M16 22 L16 14 A5 5 0 0 0 6 14 L6 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
          + '<path d="M16 22 L16 19" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>' },
    { key: 'left',  type: () => TILE_TYPE.CURVE_LEFT,  cap: 'Links',
      icon: '<path d="M18 22 L18 13 A7 7 0 0 0 11 6 L4 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    // Die kleine 30-Grad-Kurve: derselbe Radius wie die 60-Grad-Kurve, halber Winkel. Das
    // Symbol zeigt deshalb denselben Bogen, nur frueher abgebrochen.
    { key: 'klein-left', type: () => TILE_TYPE.KLEIN_LEFT, cap: '30\u00b0 L',
      icon: '<path d="M16 22 L16 13 A7 7 0 0 0 12.2 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    // Die weite Kurve: gleicher Winkel, dreifacher Radius - also eine viel flachere Linie.
    { key: 'weit-left', type: () => TILE_TYPE.WEIT_LEFT, cap: 'Weit L',
      icon: '<path d="M15 22 L15 12 A20 20 0 0 0 9.5 3.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    { key: 'straight', type: () => TILE_TYPE.STRAIGHT, cap: 'Gerade',
      icon: '<path d="M12 22 L12 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    // Die Engstelle: eine Gerade mit den Querbalken des Originals (ENGE_BALKEN) - einer von
    // links, darueber die von rechts, nach oben laenger.
    { key: 'enge', type: () => TILE_TYPE.ENGE, cap: 'Enge',
      icon: '<path d="M6 2 L6 22 M18 2 L18 22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
          + '<path d="M6 18 H12 M18 13 H16 M18 10 H14.5 M18 7 H13 M18 4 H12" fill="none" stroke="currentColor" stroke-width="1.6"/>' },
    { key: 'pit', type: () => TILE_TYPE.PIT, cap: 'Box',
      icon: '<path d="M8 22 L8 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
          + '<path d="M16 20 L16 9 A5 5 0 0 1 21 4" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5" stroke-linecap="round"/>' },
    { key: 'weit-right', type: () => TILE_TYPE.WEIT_RIGHT, cap: 'Weit R',
      icon: '<path d="M9 22 L9 12 A20 20 0 0 1 14.5 3.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    { key: 'klein-right', type: () => TILE_TYPE.KLEIN_RIGHT, cap: '30\u00b0 R',
      icon: '<path d="M8 22 L8 13 A7 7 0 0 1 11.8 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    { key: 'right', type: () => TILE_TYPE.CURVE_RIGHT, cap: 'Rechts',
      icon: '<path d="M6 22 L6 13 A7 7 0 0 1 13 6 L20 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
    { key: 'hairpin', type: () => TILE_TYPE.HAIRPIN, cap: 'Haarnadel R',
      icon: '<path d="M8 22 L8 14 A5 5 0 0 1 18 14 L18 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
          + '<path d="M8 22 L8 19" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>' },
  ];
  // Die Gerade ist das haeufigste Teil und damit die billigste Vorauswahl. GESUCHT statt
  // gezaehlt: hier stand eine 2, die an der Reihenfolge oben hing, und beim Entfernen der
  // Start-Kachel waere sie beinahe still auf ein anderes Teil gezeigt. Ein Index, der an
  // einer Reihenfolge haengt, wird beim naechsten Umsortieren falsch, ohne dass es auffaellt.
  let trackPaletteSel = Math.max(0, TRACK_PALETTE.findIndex(p => p.key === 'straight'));

  // Hier standen bis v0.5 zwei Tabellen und zwei Linkbauer fuer die Probe- und
  // Vorlaufblaetter zur Musterentzifferung. Sie sind weg, weil die Frage BEANTWORTET
  // ist: die drei fuehrenden duennen Striche lassen sich abschneiden und das Blatt
  // wird weiter gelesen, der Vorlauf ist also kein Nutzdatum, und ein Wort genuegt.
  // Das Ergebnis steht in CARRERA_HYBRID.md und in der Druckvorlagen-Seite.
  //
  // Die Blaetter selbst erzeugt tools/make_patterns.py in einem Aufruf wieder, falls
  // doch noch eine Probe gebraucht wird. Der Generator ist die Quelle, die SVG waren
  // das Ergebnis - und 21 Ergebnisse im Wurzelverzeichnis auszuliefern war der Fehler.

  function renderTrackPalette() {
    const host = $('track-palette');
    if (!host) return;
    const bilanz = teileBilanz(currentTrackTiles);
    const restHtml = (p) => {
      const bil = bilanz.find((x) => x.typ === p.type());
      return bil && bil.hat !== null ? `<span class="tp-rest${bil.rest < 0 ? ' fehlt' : ''}">${bil.rest}</span>` : '';
    };
    // v1.3.5: die Knoepfe tragen die echten Teilebilder (teilBildSvg) und werden nur EINMAL
    // gebaut. Danach setzt jeder Aufruf - bei jedem Druck aufs Steuerkreuz - nur Auswahl und
    // Restzahl; die Bilder neu zu parsen waere je Druck rund 100 kB SVG.
    const da = host.querySelectorAll('.tp-btn');
    if (da.length === TRACK_PALETTE.length) {
      da.forEach((b, i) => {
        b.classList.toggle('sel', i === trackPaletteSel);
        const neu = restHtml(TRACK_PALETTE[i]), alt = b.querySelector('.tp-rest');
        if ((alt ? alt.outerHTML : '') !== neu) {
          if (alt) alt.remove();
          if (neu) b.insertAdjacentHTML('beforeend', neu);
        }
      });
      return;
    }
    host.innerHTML = '';
    // Gruppe je Teil: links drehend, gerade (auch Enge und Box), rechts drehend. Wechselt sie,
    // steht ein feiner Strich davor (BESTELLT: "Trenne die Streckenteile im Editor jeweils
    // nach Typ mit subtilen grauen vertikalen Strichen").
    const gruppe = (p) => Math.sign(tileTurnDeg(p.type()));
    TRACK_PALETTE.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'tp-btn tp-teil' + (i === trackPaletteSel ? ' sel' : '')
        + (i > 0 && gruppe(p) !== gruppe(TRACK_PALETTE[i - 1]) ? ' tp-trenn' : '');
      b.title = p.cap;
      b.setAttribute('aria-label', p.cap);
      b.innerHTML = (teilBildSvg(p.type()) || `<svg viewBox="0 0 24 24" aria-hidden="true">${p.icon}</svg>`)
                  + `<span class="tp-cap">${p.cap}</span>` + restHtml(p);
      b.onclick = () => { trackPaletteSel = i; renderTrackPalette(); addTile(p.type()); };
      host.appendChild(b);
    });
  }

  // How much room the layout needs, in centimetres, from the same geometry the map uses —
  // so the number cannot disagree with the picture. Bounding box of the roadway including
  // its width, not just the centreline: it is the space on the floor that matters.
  function updateTrackSpace() {
    const el = $('track-space');
    if (!el) return;
    if (!currentTrackTiles.length) { el.textContent = ''; return; }
    const pts = trackCenterline(currentTrackTiles);
    if (pts.length < 2) { el.textContent = ''; return; }
    const nrm = trackNormals(pts);
    const all = [];
    pts.forEach((p, i) => {
      all.push([p.x + nrm[i].x * TRACK_HALF_W, p.y + nrm[i].y * TRACK_HALF_W]);
      all.push([p.x - nrm[i].x * TRACK_HALF_W, p.y - nrm[i].y * TRACK_HALF_W]);
    });
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const wCm = (Math.max(...xs) - Math.min(...xs)) / TRACK_UNITS_PER_CM;
    const hCm = (Math.max(...ys) - Math.min(...ys)) / TRACK_UNITS_PER_CM;
    el.textContent = t('{w} × {h} cm · {n} Teile')
      .replace('{w}', Math.round(wCm))
      .replace('{h}', Math.round(hCm))
      .replace('{n}', currentTrackTiles.length);
  }

  // ====================================================================================
  // VOLLBILD FUER DEN EDITOR
  // ====================================================================================
  //
  // GEMELDET: "Du musst noch den Vollbildmodus des Streckeneditors fixen, aktuell sehe ich
  // die Streckenteile unten dann nicht."
  //
  // ---- DER BEFUND, und er war ein Widerspruch im eigenen Code --------------------
  //
  // Hier stand, richtig gedacht: `catch (e) { /* refused: the CSS layout still applies */ }`
  // - verweigert der Browser das echte Vollbild, gilt die CSS-Lage trotzdem, und die ordnet
  // Aktionen oben, Karte in der Mitte, Teile unten.
  //
  // Und drei Zeilen weiter nahm ein Horcher ihm das sofort wieder weg:
  //
  //     document.addEventListener('fullscreenchange', () => {
  //       if (!document.fullscreenElement && body.classList.contains('track-fs')) exit...
  //     });
  //
  // Ein VERWEIGERTER Wunsch loest dieses Ereignis ebenfalls aus (und ein fremdes Vollbild,
  // das jemand verlaesst, auch). Die Bedingung fragte nur, ob die Klasse gesetzt ist - und
  // die war sie gerade eben selbst. Also: Klasse an, Ereignis, Klasse aus. Der Knopf tat
  // sichtbar nichts, die Seite blieb in ihrer normalen Lage, und dort steht die Palette
  // unter dem Falz. GEMESSEN in einem Browser, der das Vollbild verweigert: nach dem Klick
  // war die Klasse nicht gesetzt, die Palette lag bei y = 774 auf einem 768 px hohen
  // Fenster.
  //
  // ---- DIE BEHEBUNG ------------------------------------------------------------
  //
  // Ein eigener Merker "waren wir WIRKLICH drin". Nur dann ist ein fullscreenchange ohne
  // Element ein Verlassen; sonst ist es ein verweigerter Wunsch oder fremdes Rauschen, und
  // die Lage bleibt.
  //
  // UND DIE KLASSE KOMMT ZUERST, vor der Anfrage. Sie ist das, was der Nutzer sieht; das
  // echte Vollbild ist die Zugabe. Vorher wurde erst gewartet und dann geschaltet - bei
  // einer Anfrage, die haengt oder einen Dialog zeigt, blieb der Editor bis dahin in der
  // Seitenlage.
  let trackFsDrin = false;

  async function enterTrackFullscreen() {
    document.body.classList.add('track-fs');
    // Nur noch der Textknopf in der Seite wird geschaltet. Der Umschalter in der Leiste
    // wechselt sein Symbol per CSS an derselben Klasse - eine Wahrheit, ein Ort.
    $('track-fs').hidden = true;
    refreshTrackPreview();
    try {
      const el = document.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) { /* refused: the CSS layout still applies */ }
    // NACH der Anfrage gefragt und nicht vorher: erst jetzt steht fest, ob es geklappt hat.
    trackFsDrin = !!(document.fullscreenElement || document.webkitFullscreenElement);
    // Die Karte noch einmal, weil das echte Vollbild die Fenstergroesse aendert.
    if (trackFsDrin) refreshTrackPreview();
  }

  async function exitTrackFullscreen() {
    if (sekWahl) sekWahlAbbrechen();
    trackFsDrin = false;
    try {
      if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    } catch (e) { /* already out */ }
    document.body.classList.remove('track-fs');
    $('track-fs').hidden = false;
    refreshTrackPreview();
  }

  $('track-fs').onclick = enterTrackFullscreen;
  $('track-fs-toggle').onclick = () => (document.body.classList.contains('track-fs')
    ? exitTrackFullscreen() : enterTrackFullscreen());
  // Verlassen per Escape oder Systemgeste muss die Knoepfe zurueckstellen - aber NUR, wenn
  // wir wirklich drin waren. Siehe den Befund oben.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && trackFsDrin) exitTrackFullscreen();
  });

  // ---- Gamepad, only while the editor is in fullscreen ----
  // Gated on the fullscreen class rather than on the tab being visible: the same buttons
  // mean throttle and shifting while driving, and stealing them because a tab happens to be
  // open would be a nasty surprise. Returns true when a press was consumed.
  // Zwei Reihen, so wie sie auf dem Schirm liegen: oben die Aktionen, unten die Teile.
  // Hoch und runter wechselt die Reihe, links und rechts waehlt darin, X loest aus. Vorher
  // sprang hoch/runter auf das erste bzw. letzte Teil, was niemand erraten kann.
  // NUR DIE ids. Hier stand bei jedem Eintrag noch eine Aufschrift, und die hat NIEMAND
  // gelesen - renderTrackPadFocus und trackEditorPad nehmen beide ausschliesslich `id`.
  // Fuer den Umschalter waere sie ausserdem falsch geworden: er traegt jetzt zwei.
  const TRACK_ACTIONS = [
    { id: 'track-save-toolbar' },
    { id: 'track-opt-linie' },
    { id: 'track-opt-tasten' },
    { id: 'track-opt-raum' },
    { id: 'track-undo' },
    { id: 'track-delete-sel' },
    { id: 'track-rotate-left' },
    { id: 'track-rotate-right' },
    { id: 'track-clear' },
    { id: 'track-sektoren' },
    { id: 'track-deko' },
    { id: 'track-tour' },
    { id: 'track-fs-toggle' },
  ];
  let trackPadRow = 1;      // 0 = Aktionen oben, 1 = Teile unten
  let trackActionSel = 0;

  function renderTrackPadFocus() {
    renderTrackPalette();
    TRACK_ACTIONS.forEach((a, i) => {
      const el = $(a.id);
      if (el) el.classList.toggle('sel', trackPadRow === 0 && i === trackActionSel);
    });
  }

  function trackEditorPad(button) {
    if (!document.body.classList.contains('track-fs')) return false;
    // Ein offener Dialog (konsoleFrage, z. B. "Sektoren") bekommt die Tasten, nicht der Editor.
    if (typeof konsoleFrageOffen === 'function' && konsoleFrageOffen()) return false;
    if (sekWahl) return sekWahlPad(button);
    const n = trackPadRow === 0 ? TRACK_ACTIONS.length : TRACK_PALETTE.length;
    switch (button) {
      case 'up':
      case 'down':
        trackPadRow = trackPadRow === 0 ? 1 : 0;
        renderTrackPadFocus();
        return true;
      case 'left':
        if (trackPadRow === 0) trackActionSel = (trackActionSel + n - 1) % n;
        else trackPaletteSel = (trackPaletteSel + n - 1) % n;
        renderTrackPadFocus();
        return true;
      case 'right':
        if (trackPadRow === 0) trackActionSel = (trackActionSel + 1) % n;
        else trackPaletteSel = (trackPaletteSel + 1) % n;
        renderTrackPadFocus();
        return true;
      case 'confirm':
        if (trackPadRow === 0) {
          const el = $(TRACK_ACTIONS[trackActionSel].id);
          if (el && !el.hidden) el.click();
        } else {
          addTile(TRACK_PALETTE[trackPaletteSel].type());
        }
        return true;
      // Direkttasten (v0.8.28): Kreis rueckgaengig, Quadrat entfernt das gewaehlte Teil,
      // Dreieck dreht um 45 Grad, L1/R1 waehlen das vorige/naechste Teil.
      case 'undo':  trackRueckgaengig(); return true;
      case 'reset': trackReset(); return true;
      case 'rotate': rotateTrack(45); return true;
      case 'delete': trackTeilEntfernen(); return true;
      case 'prev': trackAuswahlSchritt(-1); return true;
      case 'next': trackAuswahlSchritt(1); return true;
      default: return false;
    }
  }

  // Reset is destructive and reachable by a single button press on a pad, so it asks first —
  // but only when there is actually something to lose.
  function trackReset() {
    if (currentTrackTiles.length > 1 && !confirm('Strecke wirklich zurücksetzen?')) return;
    $('track-clear').click();
  }

  // ---- Zufaellige Strecke aus dem vorhandenen Bestand ---------------------------------
  // BESTELLT: "generates a random track given the available pieces (should only work if
  // there are enough pieces)", dann "It works but it generates quite boring tracks. Make
  // this more advanced." und zuletzt: "the track is not overlapping ... make it also have
  // asymmetric tracks. I have a hairpin in my inventory but it is never using that."
  //
  // DIE IDEE, und warum sie schliesst: `S + A + G^m + B + G^(m-1)` ist geschlossen, wenn
  // A und B beide auf +/-180 Grad drehen (zusammen 360). A == B ist der alte symmetrische
  // "Rundkurs mit zwei gleichen Ecken". Fuer A != B wird B gesucht: es muss die
  // Verschiebung von `S + A + G^m` zurueck auf die Startlinie heben. Nachgerechnet
  // (Python-Simulation der echten trackCenterline) schliessen z. B. A = RRR, H, RRLRR und
  // passende B; die Suche findet bei den meisten A nach ein paar Versuchen ein B. Weil A
  // dabei nur EINMAL vorkommt, darf auch eine einzelne Haarnadel im Karton benutzt werden.
  //
  // Damit die Strecke NICHT ueberlappt, wird jede Kandidaten-Strecke geprueft: keine
  // Kreuzung der Mittellinie und kein Punkt naeher als 30 cm an einem nicht benachbarten
  // Abschnitt. Die Challenge-Strecken erfuellen beides ("kreuzungsfrei, Bahnen > 30 cm
  // auseinander") - die Pruefung oben gibt sie alle als gueltig aus.
  // Ein Kandidat ist erst gut, wenn er STRENG schliesst (siehe TRACK_SCHLUSS_STRENG_CM) und
  // kreuzungsfrei ist. Die eine Stelle, an der der Zufallsknopf eine Strecke annimmt.
  // Der Zufallsknopf soll kein Mini-Oval bauen (SR3GR3 und sein Spiegelbild SL3GL3): nur
  // drei Kurven, eine Gerade, drei Kurven - kurz, symmetrisch und langweilig.
  function trackLangweilig(tiles) {
    const c = trackToCode(tiles, 0);
    return c === 'SR3GR3' || c === 'SL3GL3';
  }
  function trackZufallPasst(tiles, bruecken) {
    if (trackLangweilig(tiles)) return false;
    if (!trackEndeNah(tiles)) return false;
    const pts = trackCenterline(tiles);
    const s = trackSchluss(pts);
    if (!(s.closed && s.lueckeCm <= TRACK_SCHLUSS_STRENG_CM)) return false;
    // Bruecken (v1.3.5 statt des Schalters aus 1.2.61): GENAU so viele Kreuzungen wie
    // verlangt, 0 heisst kreuzungsfrei wie bisher.
    const n = bruecken !== undefined ? bruecken : trackEditorOpt.bruecken;
    return n > 0 ? trackBrueckenPasst(pts, n) : trackKreuzungsfrei(pts);
  }
  // Passt die Strecke in den angegebenen Raum? Die Strecke darf in 45°-Schritten gedreht
  // werden, deshalb wird jede der 8 Lagen geprueft. Rueckgabe: die passende Drehung in Grad
  // (0, 45, ...) oder -1, wenn keine Lage in den Raum passt. Die Drehung ist dieselbe wie
  // trackRotationDeg (Startkurs), sodass man die Strecke direkt in die passende Lage drehen kann.
  function trackZufallPasstRaum(tiles) {
    // v0.9.39: mit Bahnbreite, Raumform und Lage - siehe raumEinpassen() (60b-raum.js). Der
    // alte Weg unten verglich nur die Mittellinie, und die Bahn stand bis zu 12,5 cm ueber.
    if (typeof raumEinpassen === 'function') {
      const fit = raumEinpassen(tiles);
      return fit ? fit.rot : -1;
    }
    const r = teileRaum();
    const raumX = r.x * 100, raumY = r.y * 100;  // cm
    // 0 x 0 (oder eine Achse 0): keine Begrenzung in dieser Richtung. Beide 0: gar keine.
    if (raumX <= 0 && raumY <= 0) return 0;
    const pts = trackCenterline(tiles);
    for (let step = 0; step < 8; step++) {
      const rad = step * 45 * Math.PI / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) {
        const x = p.x * cos - p.y * sin;
        const y = p.x * sin + p.y * cos;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const passtX = raumX <= 0 || (maxX - minX) / TRACK_UNITS_PER_CM <= raumX;
      const passtY = raumY <= 0 || (maxY - minY) / TRACK_UNITS_PER_CM <= raumY;
      if (passtX && passtY) return step * 45;
    }
    return -1;
  }
  // =========================================================================
  // Zufallsstrecke: frei zusammenbauen statt "zwei Haelfte".
  //
  // Der Wochenstrecken-Mockup (mockup/wochenstrecken.html) baut JEDE Folge von
  // Kurvenlaeufen, deren Drehungen sich zu +360 addieren, und loest dann die Laengen der
  // Geradenstuecke, damit der Ring schliesst. Genau das wird hier nachgebaut: statt des
  // starren S + A + G^m + B + G^(m-1) (A und B je netto 180) entsteht ein "Rueckgrat" aus
  // beliebigen Kurvenlaeufen (netto +360 oder -360), und die Geradenluecken werden linear
  // geloest.
  //
  // DIE ENDPOSITION IST LINEAR IN DEN GERADENLUECKEN. Jede Gerade verschiebt um einen
  // festen Vektor (Richtung = Kurs vor der Luecke, Kurven aendern den Kurs, Geraden nicht);
  // Kurven verschieben unabhaengig von den Luecken. Also ist
  //
  //     Ende = C + Summe( luecke[g] * v_g )
  //
  // mit C = Verschiebung aller Kurven plus der Start-Kachel (selbst eine Gerade). Ein kleines
  // ganzzahliges Suchen ueber luecke[g] in 0..maxg findet den Schluss, OHNE fuer jeden
  // Kandidaten die teure trackCenterline() zu rechnen - die macht erst die Endabnahme.
  //
  // Die Kurventypen sind die des Mockups (R/L/W/Q/H/J); die "kleine" 30-Grad-Kurve (K/M)
  // kommt in den 80 Wochenstrecken nicht vor und bleibt deshalb aussen vor.

  // Eine zufaellige Aufteilung von dir*360 auf nc Kurvenlaeufe, jeder ein Vielfaches von 30.
  // `schritt` (v0.9.13): 60, wenn keine 30-Grad-Teile im Bestand sind - sonst wuerden Laeufe von
  // 90 oder 150 Grad gewuerfelt, die sich aus 60-Grad-Kurven nicht bauen lassen (gemessen: drei
  // Viertel der Versuche scheiterten daran).
  function trackZufallRunTurns(dir, nc, schritt) {
    const st = schritt || 30;
    let rem = dir * 360;
    const turns = [];
    for (let i = 0; i < nc - 1; i++) {
      const left = nc - 1 - i;
      const lo = st, hi = rem - left * st;
      if (hi < lo) return null;
      const choices = [];
      for (let v = lo; v <= hi; v += st) choices.push(v);
      const v = choices[Math.floor(Math.random() * choices.length)];
      turns.push(v);
      rem -= v;
    }
    if (Math.abs(rem) < st) return null;
    turns.push(rem);
    if (Math.random() < 0.5) {
      for (let i = turns.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [turns[i], turns[j]] = [turns[j], turns[i]];
      }
    }
    return turns;
  }

  // GEGENLAUF (v0.9.13). GEMELDET: "Streckeneditor: Haarnadelkurven (links-rechts) folgen immer
  // aufeinander." Alle Laeufe drehten bisher in Fahrtrichtung (Summe +-360); eine Gegen-Haarnadel
  // kam deshalb nur ueber die Schikane H+J vor - und die steht immer am Stueck. Jetzt wird oft
  // ein eigener Lauf GEGEN die Fahrtrichtung eingesetzt (180 Grad, wenn die passende Haarnadel
  // da ist, sonst 60 oder 120), und ein anderer Lauf dreht um denselben Betrag mehr. Wo er
  // steht, entscheidet das Mischen - die beiden Haarnadeln liegen dann getrennt.
  function trackZufallGegenlauf(turns, dir, b) {
    if (Math.random() < 0.15) return;
    const gegenNadel = dir > 0 ? TILE_TYPE.HAIRPIN_LEFT : TILE_TYPE.HAIRPIN;
    const gegenKurve = dir > 0 ? [TILE_TYPE.CURVE_LEFT, TILE_TYPE.WEIT_LEFT, TILE_TYPE.KLEIN_LEFT]
                               : [TILE_TYPE.CURVE_RIGHT, TILE_TYPE.WEIT_RIGHT, TILE_TYPE.KLEIN_RIGHT];
    const nGegen = gegenKurve.reduce((a, t) => a + Math.max(0, +b[t] || 0), 0);
    let m = 0;
    if ((+b[gegenNadel] || 0) > 0 && Math.random() < 0.9) m = 180;
    else if (nGegen > 0) m = nGegen >= 2 && Math.random() < 0.4 ? 120 : 60;
    if (!m) return;
    // Ein eigener Ausgleichslauf (+m, mit 180 meist die gleichsinnige Haarnadel) und der
    // Gegenlauf (-m), moeglichst NICHT nebeneinander (auch nicht ueber das Rundenende).
    const plusPos = Math.floor(Math.random() * (turns.length + 1));
    turns.splice(plusPos, 0, dir * m);
    const n = turns.length + 1;
    const frei = [];
    for (let q = 0; q < n; q++) {
      // q ist die Einfuegestelle; der neue Lauf steht dann zwischen q-1 und q.
      const nachbarn = [(q - 1 + turns.length) % turns.length, q % turns.length];
      if (!nachbarn.includes(plusPos)) frei.push(q);
    }
    const q = frei.length ? frei[Math.floor(Math.random() * frei.length)] : Math.floor(Math.random() * n);
    turns.splice(q, 0, -dir * m);
  }

  // Ein Kurvenlauf, dessen Drehungen sich zu `target` addieren - nur gleichsinnige Kacheln,
  // damit der Lauf als EINE Ecke liest (wie "RRR" oder "R2" im Mockup). used/b verfolgen,
  // wie viel vom Bestand schon verbraucht ist.
  function trackZufallRun(target, used, b) {
    const same = [TILE_TYPE.CURVE_RIGHT, TILE_TYPE.WEIT_RIGHT, TILE_TYPE.HAIRPIN,
                  TILE_TYPE.KLEIN_RIGHT,
                  TILE_TYPE.CURVE_LEFT, TILE_TYPE.WEIT_LEFT, TILE_TYPE.HAIRPIN_LEFT,
                  TILE_TYPE.KLEIN_LEFT]
      .filter(t => (tileTurnDeg(t) > 0) === (target > 0) && (b[t] || 0) > (used[t] || 0));
    const avail = (t) => (b[t] || 0) - (used[t] || 0);
    const rec = (rem, lst) => {
      if (Math.abs(rem) < 1e-6) return lst.slice();
      if (lst.length >= 8) return null;
      if (Math.abs(rem) < 30) return null;
      let cands = same.filter(t => avail(t) > 0 && Math.abs(tileTurnDeg(t)) <= Math.abs(rem) + 1e-6);
      if (!cands.length) return null;
      for (let i = cands.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [cands[i], cands[j]] = [cands[j], cands[i]];
      }
      // Meistens aus mehreren 60/30-Teilen bauen (laenger, wie der Mockup); eine Haarnadel
      // bleibt moeglich, damit der Lauf nicht immer auf eine Kachel zusammenfällt.
      if (Math.random() < 0.45) cands.sort((a, z) => Math.abs(tileTurnDeg(z)) - Math.abs(tileTurnDeg(a)));
      else cands.sort((a, z) => (Math.abs(tileTurnDeg(a)) !== 60) - (Math.abs(tileTurnDeg(z)) !== 60));
      for (const t of cands) {
        used[t] = (used[t] || 0) + 1;
        const r = rec(rem - tileTurnDeg(t), lst.concat(t));
        if (r) return r;
        used[t]--;
      }
      return null;
    };
    return rec(target, []);
  }

  // Ein netto-0-Schikane-Lauf (H+J oder R+L oder W+Q): dreht hin und zurueck, aendert den
  // Kurs nicht, verschiebt aber die Bahn - genau die "Kerbe", die der Mockup einsetzt.
  function trackZufallWiggle(used, b) {
    const avail = (t) => (b[t] || 0) - (used[t] || 0);
    const patterns = [
      [TILE_TYPE.HAIRPIN, TILE_TYPE.HAIRPIN_LEFT],
      [TILE_TYPE.HAIRPIN_LEFT, TILE_TYPE.HAIRPIN],
      [TILE_TYPE.CURVE_RIGHT, TILE_TYPE.CURVE_LEFT],
      [TILE_TYPE.CURVE_LEFT, TILE_TYPE.CURVE_RIGHT],
      [TILE_TYPE.WEIT_RIGHT, TILE_TYPE.WEIT_LEFT],
      [TILE_TYPE.WEIT_LEFT, TILE_TYPE.WEIT_RIGHT],
      [TILE_TYPE.KLEIN_RIGHT, TILE_TYPE.KLEIN_LEFT],
      [TILE_TYPE.KLEIN_LEFT, TILE_TYPE.KLEIN_RIGHT],
      [TILE_TYPE.KLEIN_RIGHT, TILE_TYPE.WEIT_LEFT],
      [TILE_TYPE.KLEIN_LEFT, TILE_TYPE.WEIT_RIGHT],
    ];
    for (let i = patterns.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [patterns[i], patterns[j]] = [patterns[j], patterns[i]];
    }
    // Die Haarnadel-Schikane (H+J am Stueck) nur noch selten (v0.9.13): die beiden Haarnadeln
    // sollen meist getrennt liegen, siehe trackZufallGegenlauf.
    const nadel = (p) => p.includes(TILE_TYPE.HAIRPIN) && p.includes(TILE_TYPE.HAIRPIN_LEFT);
    for (const p of patterns) if (!nadel(p) && p.every(t => avail(t) > 0)) return p;
    if (Math.random() < 0.1) for (const p of patterns) if (nadel(p) && p.every(t => avail(t) > 0)) return p;
    return null;
  }

  // Rueckgrat-Information: Verschiebung C der Kurven (plus Start-Kachel) und der
  // Verschiebungsvektor v_g je Geradenluecke (Kurs vor der Luecke).
  function trackZufallSpineInfo(runs) {
    let x = 0, y = 0, heading = 0;
    const headings = [0];
    const step = (tile) => {
      const turn = tileTurnDeg(tile);
      const radius = tileRadius(tile);
      if (tile === TILE_TYPE.HAIRPIN || tile === TILE_TYPE.HAIRPIN_LEFT) {
        const rad0 = heading * Math.PI / 180;
        x += Math.sin(rad0) * TRACK_HAIRPIN_LEAD;
        y -= Math.cos(rad0) * TRACK_HAIRPIN_LEAD;
      }
      const sgn = Math.sign(turn);
      const cx = x + Math.cos(heading * Math.PI / 180) * radius * sgn;
      const cy = y + Math.sin(heading * Math.PI / 180) * radius * sgn;
      const a0 = Math.atan2(y - cy, x - cx);
      const a = a0 + turn * Math.PI / 180;
      x = cx + Math.cos(a) * radius;
      y = cy + Math.sin(a) * radius;
      heading += turn;
    };
    for (const run of runs) {
      for (const t of run) step(t);
      headings.push(heading);
    }
    const vs = headings.map(h => {
      const rad = h * Math.PI / 180;
      return { x: Math.sin(rad) * TRACK_STEP, y: -Math.cos(rad) * TRACK_STEP };
    });
    return { C: { x: x + vs[0].x, y: y + vs[0].y }, headings, vs };
  }

  // Sucht die Geradenluecken (je 0..maxg), die Ende nahe 0 bringen. Bevorzugt den engsten
  // Schluss, dann die wenigsten Geraden - so entstehen die kurzen Luecken des Mockups.
  function trackZufallSolveGaps(runs, maxg, tolCm) {
    const info = trackZufallSpineInfo(runs);
    const tx = -info.C.x, ty = -info.C.y;
    const vs = info.vs;
    const n = runs.length;
    const tol = tolCm * TRACK_UNITS_PER_CM;
    let best = null;
    const rec = (g, px, py, gaps, total) => {
      if (g === n + 1) {
        const d = Math.hypot(px - tx, py - ty);
        if (d <= tol) {
          const dr = Math.round(d * 1000) / 1000;
          if (!best || dr < best.d || (dr === best.d && total < best.total)) {
            best = { d: dr, total, gaps: gaps.slice() };
          }
        }
        return;
      }
      const remaining = (n + 1 - g) * maxg * TRACK_STEP;
      if (Math.hypot(px - tx, py - ty) - remaining > tol) return;
      const vx = vs[g].x, vy = vs[g].y;
      for (let k = 0; k <= maxg; k++) {
        gaps.push(k);
        rec(g + 1, px + k * vx, py + k * vy, gaps, total + k);
        gaps.pop();
      }
    };
    rec(0, 0, 0, [], 0);
    return best ? best.gaps : null;
  }

  // Ist ueberhaupt etwas eingetragen? Leer heisst: nichts gespeichert oder alle Zaehler 0.
  function trackZufallTotalLeer(b) {
    if (!b) return true;
    for (const typ of TEILE_SORTEN) if ((+b[typ] || 0) > 0) return false;
    return true;
  }
  // Wie viele Teile des eingetragenen Bestands die Strecke NICHT nutzt. Je kleiner, desto
  // besser - die Zufallsstrecke soll moeglichst den ganzen Karton verbrauchen.
  function trackZufallRest(tiles, b) {
    const braucht = {};
    for (const t of tiles) braucht[t.type] = (braucht[t.type] || 0) + 1;
    let rest = 0;
    for (const typ of TEILE_SORTEN) {
      const hat = b && b[typ] !== undefined && b[typ] !== null ? Math.max(0, Math.floor(+b[typ])) : null;
      if (hat === null) continue;
      rest += Math.max(0, hat - (braucht[typ] || 0));
    }
    return rest;
  }
  // Fuelle eine Luecke von `units` Kachel-Laengen mit den geraden Teilen: PIT ist 2 lang,
  // ENGE und STRAIGHT sind 1 lang. Greedy, damit auch PIT/ENGE aus dem Bestand landen.
  function trackZufallFuellGap(units, verf) {
    const seq = [];
    let rem = units;
    while (rem >= 2 && verf[TILE_TYPE.PIT] > 0) { seq.push(TILE_TYPE.PIT); verf[TILE_TYPE.PIT]--; rem -= 2; }
    while (rem >= 1 && verf[TILE_TYPE.ENGE] > 0) { seq.push(TILE_TYPE.ENGE); verf[TILE_TYPE.ENGE]--; rem -= 1; }
    while (rem >= 1 && verf[TILE_TYPE.STRAIGHT] > 0) { seq.push(TILE_TYPE.STRAIGHT); verf[TILE_TYPE.STRAIGHT]--; rem -= 1; }
    return rem === 0 ? seq : null;
  }
  function trackZufallBaueTiles(runs, gaps, b) {
    const verf = {};
    for (const typ of [TILE_TYPE.STRAIGHT, TILE_TYPE.ENGE, TILE_TYPE.PIT]) {
      verf[typ] = Math.max(0, Math.floor(+b[typ] || 0));
    }
    const tiles = [{ type: TILE_TYPE.START }];
    const g0 = trackZufallFuellGap(gaps[0], verf);
    if (!g0) return null;
    for (const t of g0) tiles.push({ type: t });
    for (let ci = 0; ci < runs.length; ci++) {
      for (const t of runs[ci]) tiles.push({ type: t });
      const g = trackZufallFuellGap(gaps[ci + 1], verf);
      if (!g) return null;
      for (const t of g) tiles.push({ type: t });
    }
    return tiles;
  }
  // Keine Teile eingetragen: ein Dialog statt eines stillen Toasts, mit "Teile eingeben" und
  // "Abbrechen". BESTELLT: "If no track parts are entered, generate an error message pop up
  // saying 'Enter track parts first' with two options: enter track parts, cancel".
  function trackZufallKeineTeile() {
    if (typeof konsoleFrage !== 'function') { showHudToast(t('Erst die Streckenteile eingeben')); return; }
    konsoleFrage(t('Zufall: Keine Streckenteile'), t('Erst die Streckenteile eingeben'), [
      [t('Teile eingeben'), () => {
        if (typeof exitTrackFullscreen === 'function') exitTrackFullscreen();
        showTab('track');
        showSubpage('teile');
      }],
      [t('Abbrechen'), null],
    ]);
  }

  function trackZufallVorbereiten() {
    const b = teileBestand();
    if (trackZufallTotalLeer(b)) { trackZufallKeineTeile(); return null; }
    const hat = (typ) => Math.max(0, Math.floor(+b[typ] || 0));
    if (!(hat(TILE_TYPE.START) > 0)) {
      showHudToast(t('Zufall: Kein Startteil vorhanden'));
      return null;
    }
    if (hat(TILE_TYPE.STRAIGHT) + hat(TILE_TYPE.ENGE) + hat(TILE_TYPE.PIT) * 2 < 1) {
      showHudToast(t('Zufall: Nicht genug Geraden'));
      return null;
    }
    // Beste Kandidaten: einer, der nicht in den letzten Codes vorkommt (Dedup ueber ein Fenster,
    // nicht nur die letzte Strecke), einer, der nur nicht der allerletzte ist (Rueckfall, damit
    // "nicht zweimal dieselbe in Folge" trotzdem gilt), und einer, der es egal ist. Ueber viele
    // Versuche wird der mit den wenigsten ungenutzten Teilen behalten - so naehert sich die
    // Zufallsstrecke dem Ziel, den ganzen Bestand zu verbrauchen.
    const letzte = trackZufallCodes.length ? trackZufallCodes[trackZufallCodes.length - 1] : null;
    // Wenigste uebrige Teile gewinnt; zwei Haarnadeln am Stueck zaehlen dabei wie 1,5 weitere
    // uebrige Teile (v0.9.13) - getrennte Haarnadeln gehen damit vor, ohne dass Strecken ganz
    // ohne Haarnadel kuenstlich bevorzugt werden.
    const wert = (k) => k.rest + (k.nadelPaar ? 1.5 : 0);
    const besser = (a, z) => !a || wert(z) < wert(a) || (wert(z) === wert(a) && Math.random() < 0.4);
    const startZeit = performance.now();
    const zufallSchritt = [TILE_TYPE.WEIT_LEFT, TILE_TYPE.WEIT_RIGHT, TILE_TYPE.KLEIN_LEFT, TILE_TYPE.KLEIN_RIGHT]
      .some((t) => hat(t) > 0) ? 30 : 60;
    return { b, letzte, besser, startZeit, zufallSchritt, versuch: 0,
             beste: null, besteAnders: null, besteGleich: null, raumZuKlein: false,
             ziel: trackEditorOpt.ziel,
             // v1.3.5: Brueckenzahl und Box; die Box nur, wenn sie im Bestand ist (sonst ist die
             // Option ausgegraut, siehe editorOptZeigen). Mit Bruecken mehr Versuche - die Acht
             // braucht volle Schleifen, und davon schliessen weniger.
             bruecken: Math.max(0, Math.floor(+trackEditorOpt.bruecken || 0)),
             box: !!trackEditorOpt.box && hat(TILE_TYPE.PIT) > 0, ohneBox: false,
             // v1.5: genau so viele Boxengassen (Vorgabe: der ganze Bestand).
             boxen: editorBoxenSoll(),
             maxVersuche: trackEditorOpt.bruecken > 0 ? 1500 : 400 };
  }
  // Ein einzelner Versuch der Suche (v0.9.42 aus der Schleife geloest, damit die Suche in
  // Haeppchen laufen und dabei eine Ladeanimation zeigen kann).
  function trackZufallVersuch(z) {
    const b = z.b, zufallSchritt = z.zufallSchritt;
    // Linkslastig (v1.2.61): 75 % der Versuche drehen nach links statt 50/50.
    const dir = trackEditorOpt.linkslastig
      ? (Math.random() < 0.75 ? 1 : -1)
      : (Math.random() < 0.5 ? 1 : -1);
    const r = Math.random();
    const nc = r < 0.05 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : r < 0.93 ? 4 : 5;
    const used = {};
    const turns = trackZufallRunTurns(dir, nc, zufallSchritt);
    if (!turns) return;
    trackZufallGegenlauf(turns, dir, b);
    // BRUECKEN (v1.3.5): eine geschlossene Bahn mit Gesamtdrehung +-360 kreuzt sich immer eine
    // GERADE Anzahl Male (Satz von Whitney), mit 0 Grad (die Acht) eine ungerade. Fuer eine
    // ungerade Brueckenzahl kommt deshalb eine volle Gegenschleife dazu, fuer eine gerade
    // meist ein Paar aus Gegen- und Mitschleife. Ob es genau passt, zaehlt danach
    // trackBrueckenPasst().
    if (z.bruecken > 0) {
      const extra = [];
      const schleife = (d) => {
        const tt = trackZufallRunTurns(d, 1 + Math.floor(Math.random() * 3), zufallSchritt);
        if (tt) extra.push(...tt);
        return !!tt;
      };
      if (z.bruecken % 2 === 1) { if (!schleife(-dir)) return; }
      else if (Math.random() < 0.6 && !(schleife(-dir) && schleife(dir))) return;
      for (const x of extra) turns.splice(Math.floor(Math.random() * (turns.length + 1)), 0, x);
    }
    const runs = [];
    let gut = true;
    for (const t of turns) {
      const run = trackZufallRun(t, used, b);
      if (!run) { gut = false; break; }
      runs.push(run);
    }
    if (!gut) return;
    // Netto-0-Schikanen einsetzen, solange welche passen: verbraucht uebrige Kurvenpaare,
    // damit die Strecke mehr vom Bestand nutzt. Jede Einsetzung muss den Schluss halten.
    for (let wi = 0; wi < 3; wi++) {
      const wig = trackZufallWiggle(used, b);
      if (!wig) break;
      const pos = Math.floor(Math.random() * (runs.length + 1));
      const test = runs.slice();
      test.splice(pos, 0, wig);
      const g = trackZufallSolveGaps(test, 3, TRACK_SCHLUSS_STRENG_CM);
      if (!g) continue;
      runs.splice(pos, 0, wig);
      for (const t of wig) used[t] = (used[t] || 0) + 1;
    }
    const gaps = trackZufallSolveGaps(runs, 3, TRACK_SCHLUSS_STRENG_CM);
    if (!gaps) return;
    // v1.5: nur so viele Boxengassen wie gewuenscht in den Topf, die uebrigen zaehlen nicht als Rest.
    const bZ = z.boxen !== undefined ? Object.assign({}, b, { [TILE_TYPE.PIT]: z.boxen }) : b;
    const tiles = trackZufallBaueTiles(runs, gaps, bZ);
    if (!tiles) return;
    if (z.boxen !== undefined && tiles.filter((x) => x.type === TILE_TYPE.PIT).length !== z.boxen) { z.ohneBox = true; return; }
    // Boxengasse erzwingen (v1.3.5): die Luecken fuellt trackZufallFuellGap() ohnehin zuerst mit
    // der Box, wenn eine da ist - fehlt sie trotzdem, ist es der naechste Versuch.
    if (z.box && !tiles.some((x) => x.type === TILE_TYPE.PIT)) { z.ohneBox = true; return; }
    // Laenge begrenzen (v1.2.61): "max" = unbegrenzt (Ziel Infinity), sonst hoechstens
    // so viele Teile wie der Schieber verlangt.
    if (z.ziel !== Infinity && tiles.length > z.ziel) return;
    trackRotationDeg = 0;
    if (!trackZufallPasst(tiles, z.bruecken)) return;
    // Fussabdruck: die Strecke muss in den angegebenen Raum passen (45°-Schritte).
    const rot = trackZufallPasstRaum(tiles);
    if (rot < 0) { z.raumZuKlein = true; return; }
    const rest = trackZufallRest(tiles, b);
    const code = trackToCode(tiles, 0);
    // Haarnadeln direkt nacheinander (auch ueber das Rundenende)?
    const nadel = (x) => x.type === TILE_TYPE.HAIRPIN || x.type === TILE_TYPE.HAIRPIN_LEFT;
    const nadelPaar = tiles.some((x, i) => nadel(x) && nadel(tiles[(i + 1) % tiles.length]));
    const kandidat = { tiles, rest, code, rot, nadelPaar };
    if (!trackZufallCodeKennt(code) && z.besser(z.beste, kandidat)) z.beste = kandidat;
    if (code !== z.letzte && z.besser(z.besteAnders, kandidat)) z.besteAnders = kandidat;
    if (z.besser(z.besteGleich, kandidat)) z.besteGleich = kandidat;
  }
  function trackZufallRunde(z, bisMs) {
    while (z.versuch < (z.maxVersuche || 400)) {
      const jetzt = performance.now();
      if (jetzt - z.startZeit > z.budgetMs) return true;
      if (jetzt >= bisMs) return false;
      z.versuch++;
      trackZufallVersuch(z);
    }
    return true;
  }
  function trackZufallAbschluss(z) {
    const wahl = z.beste || z.besteAnders;
    if (wahl) {
      trackMerken();
      currentTrackTiles = wahl.tiles;
      trackSel = null;
      trackRotationDeg = wahl.rot || 0;
      // Den Raum so um die Strecke legen, wie sie hineinpasst (v0.9.39). Vorher blieb ein
      // alter Versatz stehen, und die Strecke lag sichtbar ueber dem Rand.
      const fit = typeof raumEinpassen === 'function' ? raumEinpassen(wahl.tiles) : null;
      if (fit && fit.versatz) { raumVersatz = { x: fit.versatz.x, y: fit.versatz.y }; raumVersatzSpeichern(); }
      refreshTrackPreview();
      trackZufallCodeMerken(wahl.code);
      // BESTELLT: "beim zufälliger strecke wenn möglich eine Animation abspielen (max 500ms
      // lang), wie sich die strecke selbst zusammenbaut." Plus das befriedigende Klack.
      trackFertigKlang();
      const pre = $('track-preview-svg');
      if (pre) { pre.classList.remove('track-baut'); void pre.offsetWidth; pre.classList.add('track-baut'); }
      showHudToast(t('Zufällige Strecke gebaut'));
      return true;
    }
    if (z.besteGleich) {
      showHudToast(t('Zufall: Keine neue Variante möglich'));
      return false;
    }
    if (z.raumZuKlein) {
      showHudToast(t('Zufall: Raum zu klein für einen Rundkurs'));
      return false;
    }
    // v1.3.5: Brueckenzahl oder Box liessen sich mit dem Bestand nicht bauen.
    if (z.bruecken > 0) {
      showHudToast(t('Zufall: {n} Brücken mit diesen Teilen nicht möglich').replace('{n}', z.bruecken));
      return false;
    }
    if (z.ohneBox && z.boxen > 0) {
      showHudToast(t('Zufall: {n} Boxengassen mit diesen Teilen nicht möglich').replace('{n}', z.boxen));
      return false;
    }
    showHudToast(t('Zufall: Nicht genug Kurventeile für einen Rundkurs'));
    return false;
  }
  // Am Stueck, wie bisher (Selbsttests und alles, was ein Ergebnis sofort braucht).
  function trackZufall() {
    const z = trackZufallVorbereiten();
    if (!z) return false;
    z.budgetMs = 3000;
    while (!trackZufallRunde(z, Infinity)) { /* bis fertig */ }
    return trackZufallAbschluss(z);
  }
  // ---- MIT LADEANIMATION (v0.9.42) ---------------------------------------------------
  // BESTELLT: "Zeige im Editorfeld eine Ladeanimation (zB ein sich drehendes Carrera Hybrid
  // Streckenteil, oder durchlaufende Streckenteile [gerade, kurve, haarnadel]) waehrend der
  // Zufallsalgorithmus laeuft." Die Suche lief bisher bis zu 3 s am Stueck auf dem
  // Hauptfaden - in der Zeit haette keine Animation laufen koennen. Jetzt in Haeppchen von
  // 40 ms mit einer Pause dazwischen. Das Rechenbudget bleibt 3 s REINE Rechenzeit; die
  // Animation steht mindestens 450 ms, sonst blitzt sie nur auf.
  let trackZufallLaeuft = false;
  async function trackZufallMitAnimation() {
    if (trackZufallLaeuft) return false;
    const z = trackZufallVorbereiten();
    if (!z) return false;
    trackZufallLaeuft = true;
    const host = $('track-preview-svg');
    const lade = typeof ladeAnimationZeigen === 'function' && host
      ? ladeAnimationZeigen(host, t('Strecke wird gesucht …')) : null;
    const anfang = performance.now();
    let gerechnet = 0;
    try {
      z.budgetMs = Infinity;                      // Budget hier selbst nach Rechenzeit
      await ladePause();
      for (;;) {
        const t0 = performance.now();
        const fertig = trackZufallRunde(z, t0 + 40);
        gerechnet += performance.now() - t0;
        if (fertig || gerechnet > 3000) break;
        await ladePause();
      }
      const rest = 450 - (performance.now() - anfang);
      if (rest > 0) await new Promise((ok) => setTimeout(ok, rest));
    } finally {
      if (lade) lade.remove();
      trackZufallLaeuft = false;
    }
    return trackZufallAbschluss(z);
  }
  // Eine Pause, die der Browser auch im verborgenen Reiter nicht auf 1 s streckt
  // (MessageChannel statt setTimeout) - und trotzdem einen Bildaufbau zulaesst.
  function ladePause() {
    return new Promise((ok) => {
      let erledigt = false;
      const weiter = () => { if (!erledigt) { erledigt = true; ok(); } };
      requestAnimationFrame(weiter);
      const k = new MessageChannel();
      k.port1.onmessage = weiter;
      k.port2.postMessage(0);
    });
  }
  // Nur der Endpunkt der Strecke - billig, ohne die 14 Abtastungen je Kachel. Wird als
  // Vorfilter genutzt (doppelte Toleranz), damit nicht jede Kandidaten-Strecke die teure
  // trackCenterline rechnen muss. Autoritativ bleibt trackSchluss(trackCenterline(...)).
  function trackEnde(tiles) {
    let x = 0, y = 0, heading = 0;
    for (const t of tiles) {
      if (tileIsCurve(t.type)) {
        const hp = t.type === TILE_TYPE.HAIRPIN || t.type === TILE_TYPE.HAIRPIN_LEFT;
        if (hp && !t.leadEnde) {
          const rad = heading * Math.PI / 180;
          x += Math.sin(rad) * TRACK_HAIRPIN_LEAD;
          y -= Math.cos(rad) * TRACK_HAIRPIN_LEAD;
        }
        const tw = tileTurnDeg(t.type);
        const r = tileRadius(t.type);
        const rad = heading * Math.PI / 180;
        const sgn = Math.sign(tw);
        const cx = x + Math.cos(rad) * r * sgn;
        const cy = y + Math.sin(rad) * r * sgn;
        const a0 = Math.atan2(y - cy, x - cx);
        const a = a0 + tw * Math.PI / 180;
        x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r;
        heading += tw;
        if (hp && t.leadEnde) {
          const rad1 = heading * Math.PI / 180;
          x += Math.sin(rad1) * TRACK_HAIRPIN_LEAD;
          y -= Math.cos(rad1) * TRACK_HAIRPIN_LEAD;
        }
      } else {
        const len = t.type === TILE_TYPE.PIT ? TRACK_STEP * 2 : TRACK_STEP;
        const rad = heading * Math.PI / 180;
        x += Math.sin(rad) * len; y -= Math.cos(rad) * len;
      }
    }
    return { x, y };
  }
  function trackEndeNah(tiles) {
    const e = trackEnde(tiles);
    return Math.hypot(e.x, e.y) / TRACK_UNITS_PER_CM <= TRACK_SCHLUSS_STRENG_CM * 2;
  }
  // Kreuzt sich die Strecke, oder laufen zwei nicht benachbarte Abschnitte dichter als
  // 30 cm zusammen? Dann ueberlappt die Bahn und die Kandidaten-Strecke wird verworfen.
  function trackKreuzungsfrei(pts, minCm, gap) {
    const min = minCm || 30, gapS = gap || 40;
    const m = pts.length;
    if (m < 6) return true;
    // Kreuzung: zwei nicht benachbarte Segmente schneiden sich.
    for (let i = 0; i < m; i++) {
      const i1 = (i + 1) % m;
      for (let j = i + 2; j < m; j++) {
        if (i === 0 && j === m - 1) continue;
        const j1 = (j + 1) % m;
        if (segKreuz(pts[i], pts[i1], pts[j], pts[j1])) return false;
      }
    }
    // Abstand: zwei nicht benachbarte Punkte naeher als 30 cm.
    for (let i = 0; i < m; i++) {
      for (let j = i + 1; j < m; j++) {
        const arc = Math.min(j - i, m - (j - i));
        if (arc < gapS) continue;
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) / TRACK_UNITS_PER_CM;
        if (d < min) return false;
      }
    }
    return true;
  }
  // ---- BRUECKEN ZAEHLEN (v1.3.5) ----
  // Jede Kreuzung der Mittellinie ist eine Bruecke. Gezaehlt wie in trackKreuzungsfrei(): zwei
  // nicht benachbarte Abschnitte, die sich schneiden. Rueckgabe: die Kreuzungspunkte.
  function trackKreuzungen(pts) {
    const m = pts.length, out = [];
    for (let i = 0; i < m; i++) {
      const i1 = (i + 1) % m;
      for (let j = i + 2; j < m; j++) {
        if (i === 0 && j === m - 1) continue;
        const j1 = (j + 1) % m;
        if (segKreuz(pts[i], pts[i1], pts[j], pts[j1])) {
          out.push({ x: (pts[i].x + pts[i1].x) / 2, y: (pts[i].y + pts[i1].y) / 2 });
        }
      }
    }
    return out;
  }
  // Genau n Kreuzungen, mindestens 60 cm auseinander (zwei Bruecken uebereinander gehen
  // nicht), und abseits davon dieselben 30 cm Abstand wie ohne Bruecken. Nahe einer Kreuzung
  // (45 cm) liegen die Bahnen naturgemaess dichter; ein flacher Winkel liegt laenger dicht und
  // faellt deshalb hier heraus.
  function trackBrueckenPasst(pts, n, minCm, gap) {
    const kr = trackKreuzungen(pts);
    if (kr.length !== n) return false;
    const U = TRACK_UNITS_PER_CM;
    for (let a = 0; a < kr.length; a++) {
      for (let c = a + 1; c < kr.length; c++) {
        if (Math.hypot(kr[a].x - kr[c].x, kr[a].y - kr[c].y) / U < 60) return false;
      }
    }
    const min = minCm || 30, gapS = gap || 40, R = 45 * U, m = pts.length;
    const nah = pts.map((p) => kr.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < R));
    for (let i = 0; i < m; i++) {
      for (let j = i + 1; j < m; j++) {
        const arc = Math.min(j - i, m - (j - i));
        if (arc < gapS || (nah[i] && nah[j])) continue;
        if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) / U < min) return false;
      }
    }
    return true;
  }
  function segKreuz(a, b, c, d) {
    const d1x = b.x - a.x, d1y = b.y - a.y;
    const d2x = d.x - c.x, d2y = d.y - c.y;
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-9) return false;
    const t = ((c.x - a.x) * d2y - (c.y - a.y) * d2x) / den;
    const u = ((c.x - a.x) * d1y - (c.y - a.y) * d1x) / den;
    return t > 0 && t < 1 && u > 0 && u < 1;
  }
  $('track-random').onclick = () => { if (typeof dekoVerwerfen === 'function') dekoVerwerfen(); trackZufallMitAnimation(); };   // v1.7.78: Deko weg

  // ---- Editor-Optionen (v1.2.61) ----
  // Der "Optionen"-Knopf in der Aktionsleiste klappt ein Feld auf: Laenge/Teile-Slider,
  // Linkslastig, Bruecken und "Strecke spiegeln". Die ersten drei wirken auf den Zufallsknopf.
  // v1.3.5: bruecken ist eine ANZAHL (vorher ein Schalter), box erzwingt ein Boxenteil.
  // v1.5: boxen = Anzahl Boxengassen der Zufallsstrecke; null = so viele wie unter "Meine Teile" (Vorgabe).
  // box bleibt als Kurzform fuer "mindestens eine" (Selbsttests, aeltere Aufrufer).
  const trackEditorOpt = { ziel: Infinity, linkslastig: false, bruecken: 0, box: false, boxen: null };
  function editorBoxenBestand() { return Math.max(0, Math.floor(+((teileBestand() || {})[TILE_TYPE.PIT]) || 0)); }
  function editorBoxenSoll() {
    const n = editorBoxenBestand();
    if (trackEditorOpt.boxen === null || trackEditorOpt.boxen === undefined) return n;
    return Math.max(0, Math.min(n, Math.floor(+trackEditorOpt.boxen) || 0));
  }
  const BRUECKEN_MAX = 4;
  function editorOptGesamtTeile() {
    const b = teileBestand() || {};
    let n = 0;
    for (const k in b) n += (+b[k] || 0);
    return n;
  }
  function editorOptMax() { return Math.max(4, editorOptGesamtTeile()); }
  function editorOptZeigen() {
    const ziel = $('track-opt-ziel');
    if (!ziel) return;
    const max = editorOptMax();
    ziel.max = String(max);
    // "max" heisst: der Schieber steht ganz rechts (Wert = max) und ziel = Infinity.
    const akt = trackEditorOpt.ziel === Infinity ? max : Math.min(max, trackEditorOpt.ziel);
    ziel.value = String(Math.max(4, akt));
    const wert = $('track-opt-ziel-wert');
    if (wert) wert.textContent = trackEditorOpt.ziel === Infinity ? 'max' : String(Math.max(4, akt));
    // v1.5: Boxengassen als Anzahl (0 bis Bestand), Vorgabe = Bestand. Ohne Boxengasse im Bestand ausgegraut.
    const bx = $('track-opt-boxen');
    if (bx) {
      const n = editorBoxenBestand();
      bx.max = String(n);
      bx.value = String(editorBoxenSoll());
      bx.disabled = n === 0;
      const gruppe = $('track-opt-boxen-gruppe');
      if (gruppe) {
        gruppe.classList.toggle('tp-opt-aus', n === 0);
        gruppe.querySelectorAll('button').forEach((b) => { b.disabled = n === 0; });
      }
      const hinweis = $('track-opt-box-hinweis');
      if (hinweis) hinweis.hidden = n > 0;
    }
    const br = $('track-opt-bruecken');
    if (br) br.value = String(trackEditorOpt.bruecken);
  }
  function trackOptionenToggle(an) {
    const p = $('track-opt-panel'), b = $('track-opt-toggle');
    if (b) { b.setAttribute('aria-pressed', an ? 'true' : 'false'); b.classList.toggle('an', an); }
    if (p) p.hidden = !an;
    if (an) editorOptZeigen();
  }
  if ($('track-opt-toggle')) {
    $('track-opt-toggle').onclick = () => { trackOptionenToggle($('track-opt-panel').hidden); };
  }
  if ($('track-opt-ziel')) {
    $('track-opt-ziel').oninput = () => {
      const v = +$('track-opt-ziel').value;
      trackEditorOpt.ziel = (v >= editorOptMax()) ? Infinity : v;
      editorOptZeigen();
    };
  }
  if ($('track-opt-links')) {
    $('track-opt-links').onchange = () => { trackEditorOpt.linkslastig = $('track-opt-links').checked; };
  }
  // Bruecken: Zahl 0 bis BRUECKEN_MAX, mit Minus/Plus wie die Zahlenfelder der Einstellungen.
  function brueckenSetzen(v) {
    const n = Math.floor(+v);
    trackEditorOpt.bruecken = isFinite(n) ? Math.max(0, Math.min(BRUECKEN_MAX, n)) : 0;
    editorOptZeigen();
  }
  if ($('track-opt-bruecken')) {
    $('track-opt-bruecken').onchange = () => brueckenSetzen($('track-opt-bruecken').value);
    const steuer = $('track-opt-bruecken').closest('.num-steuer');
    const mi = steuer && steuer.querySelector('.num-minus'), pl = steuer && steuer.querySelector('.num-plus');
    if (mi) mi.onclick = () => brueckenSetzen(trackEditorOpt.bruecken - 1);
    if (pl) pl.onclick = () => brueckenSetzen(trackEditorOpt.bruecken + 1);
  }
  function boxenSetzen(v) {
    const n = Math.floor(+v);
    trackEditorOpt.boxen = isFinite(n) ? Math.max(0, Math.min(editorBoxenBestand(), n)) : null;
    trackEditorOpt.box = false;
    editorOptZeigen();
  }
  if ($('track-opt-boxen')) {
    $('track-opt-boxen').onchange = () => boxenSetzen($('track-opt-boxen').value);
    const steuer = $('track-opt-boxen').closest('.num-steuer');
    const mi = steuer && steuer.querySelector('.num-minus'), pl = steuer && steuer.querySelector('.num-plus');
    if (mi) mi.onclick = () => boxenSetzen(editorBoxenSoll() - 1);
    if (pl) pl.onclick = () => boxenSetzen(editorBoxenSoll() + 1);
  }
  // "Strecke spiegeln": links/rechts tauschen und die Schleife rueckwaerts fahren (chSpiegelTiles).
  if ($('track-spiegel')) {
    $('track-spiegel').onclick = () => {
      if (!currentTrackTiles.length) { showHudToast(t('Erst die Strecke bauen')); return; }
      if (typeof chSpiegelTiles !== 'function') { showHudToast(t('Spiegeln nicht verfügbar')); return; }
      trackMerken();
      currentTrackTiles = chSpiegelTiles(currentTrackTiles);
      trackSel = null;
      refreshTrackPreview();
    };
  }

  // ---- SEKTOREN IM EDITOR (v1.3.81, WIP) ----------------------------------------------
  //
  // BESTELLT: "Dort soll ein Sektoren-Button sein. Ich klicke dann darauf und kann sagen:
  // 'automatisch festlegen' oder 'manuell festlegen'. Bei automatisch nach dem geplanten
  // Algorithmus machen, bei manuell die Strecke anzeigen und Nutzer muss mit D-Pad oder
  // Touch/Maus auf die Streckenteile klicken, die jeweils einen Sektorbeginn darstellen (2x
  // klicken deaktiviert), und da ist dann ein 'Fertig'-Knopf."
  //
  // Dazu als dritte Wahl "Aus" (keine Sektoren auf dieser Strecke) - im manuellen Modus
  // alle Grenzen abzuwaehlen ginge auch, ist aber ein Umweg fuer eine klare Absicht.
  // Die manuelle Wahl laeuft IN der Editor-Karte: die Aktionsleiste wird durch die
  // Sektorleiste (Zaehler, Fertig, Abbrechen) ersetzt, die Teile-Leiste blendet aus.
  function sekStreckeOk() {
    if (currentTrackTiles.length < 4 || !sekGeschlossen()) { showHudToast(t('Erst die Strecke schließen')); return false; }
    if (trackSektorAnzahl(currentTrackTiles) > 1) {
      showHudToast(t('Mehrere Start/Ziel-Geraden bestimmen die Sektoren'));
      return false;
    }
    return true;
  }
  // Seit v1.3.87 liefert trackIstGeschlossen() selbst .closed; dieselbe Pruefung.
  function sekGeschlossen() { return trackIstGeschlossen(); }
  function sekGeaendert() {
    // Neue Grenzen heissen neue Spalten: die bisherigen Sektorzeiten passen nicht mehr.
    if (typeof sektorenNeuAngesetzt === 'function') sektorenNeuAngesetzt();
    refreshTrackPreview();
  }
  function sekPlanEditor() {
    try { return autoSektorPlanFuer(currentTrackTiles, sekGeschlossen(), true); } catch (e) { return null; }
  }
  function sektorenDialog() {
    if (sekWahl) return;
    const p = sekPlanEditor();
    const m = trackSektorModus(currentTrackTiles);
    const jetzt = t('Jetzt: {n} Sektoren ({m}).').replace('{n}', p ? p.n : 1)
      .replace('{m}', t(m === 'manuell' ? 'manuell' : m === 'aus' ? 'aus' : 'automatisch'));
    konsoleFrage(t('Sektoren'), jetzt + ' ' + t('Automatisch: nach Länge in gleich lange Abschnitte, ein Sektor je etwa 10 Teile, höchstens 10. Manuell: die Teile antippen, an denen ein Sektor beginnt.'), [
      [t('Automatisch festlegen'), () => sektorenAutomatisch()],
      [t('Manuell festlegen'), () => sekWahlStart()],
      [t('Aus'), () => sektorenAus()],
      [t('Abbrechen'), null],
    ], true);
  }
  function sektorenAutomatisch() {
    trackMerken();
    currentTrackTiles.forEach((x) => { delete x.sg; });
    if (currentTrackTiles[0]) delete currentTrackTiles[0].sm;
    sekGeaendert();
    const p = sekPlanEditor();
    showHudToast(p ? t('{n} Sektoren').replace('{n}', p.n) : t('Keine Sektoren'));
  }
  function sektorenAus() {
    trackMerken();
    currentTrackTiles.forEach((x) => { delete x.sg; });
    if (currentTrackTiles[0]) currentTrackTiles[0].sm = 'aus';
    sekGeaendert();
    showHudToast(t('Keine Sektoren'));
  }
  // Manuell: Start mit den Grenzen, die gerade gelten (automatisch gesetzte werden zum
  // Ausgangspunkt) - abwaehlen ist ein Tipp, alles neu setzen waeren zehn.
  function sekWahlStart() {
    if (sekWahl || !sekStreckeOk()) return false;
    const tiles = currentTrackTiles;
    const vorher = { sm: tiles[0].sm, sg: tiles.map((x) => !!x.sg) };
    const p = sekPlanEditor();
    tiles.forEach((x) => { delete x.sg; });
    if (p) p.kacheln.forEach((k) => { tiles[k].sg = 1; });
    tiles[0].sm = 'manuell';
    const s = sektorGeo(tiles).s;
    sekWahl = { sel: (s + 1) % tiles.length, vorher };
    document.body.classList.add('track-sek');
    const l = $('track-sek-leiste');
    if (l) l.hidden = false;
    refreshTrackPreview();
    sekLeisteZeigen();
    return true;
  }
  function sekWahlEnde() {
    sekWahl = null;
    document.body.classList.remove('track-sek');
    const l = $('track-sek-leiste');
    if (l) l.hidden = true;
  }
  function sekVorherZurueck(v) {
    currentTrackTiles.forEach((x, i) => { if (v.sg[i]) x.sg = 1; else delete x.sg; });
    if (v.sm) currentTrackTiles[0].sm = v.sm; else delete currentTrackTiles[0].sm;
  }
  function sekWahlFertig() {
    if (!sekWahl) return false;
    // Fuer Rueckgaengig: der Stand VOR der Wahl kommt in den Verlauf, dann der neue zurueck.
    const neu = currentTrackTiles.map((x) => Object.assign({}, x));
    sekVorherZurueck(sekWahl.vorher);
    trackMerken();
    currentTrackTiles.forEach((x, i) => {
      if (neu[i].sg) x.sg = 1; else delete x.sg;
      if (neu[i].sm) x.sm = neu[i].sm; else delete x.sm;
    });
    sekWahlEnde();
    sekGeaendert();
    const p = sekPlanEditor();
    showHudToast(p ? t('{n} Sektoren').replace('{n}', p.n) : t('Keine Sektoren'));
    return true;
  }
  function sekWahlAbbrechen() {
    if (!sekWahl) return false;
    sekVorherZurueck(sekWahl.vorher);
    sekWahlEnde();
    refreshTrackPreview();
    return true;
  }
  // Ein Teil an- oder abwaehlen. Das Start/Ziel-Teil beginnt immer Sektor 1.
  function sekWahlUmschalten(k) {
    if (!sekWahl || !currentTrackTiles[k]) return false;
    if (k === sektorGeo(currentTrackTiles).s) {
      showHudToast(t('Start/Ziel beginnt immer Sektor 1'));
      refreshTrackPreview();
      return false;
    }
    if (currentTrackTiles[k].sg) delete currentTrackTiles[k].sg; else currentTrackTiles[k].sg = 1;
    refreshTrackPreview();
    sekLeisteZeigen();
    return true;
  }
  // Steuerkreuz: links/rechts (auch hoch/runter, L1/R1) wandert entlang der Strecke, X setzt
  // oder entfernt, Dreieck ist Fertig, Kreis verwirft.
  function sekWahlPad(button) {
    if (!sekWahl) return false;
    const n = currentTrackTiles.length;
    switch (button) {
      case 'left': case 'up': case 'prev':
        sekWahl.sel = (sekWahl.sel + n - 1) % n; refreshTrackPreview(); return true;
      case 'right': case 'down': case 'next':
        sekWahl.sel = (sekWahl.sel + 1) % n; refreshTrackPreview(); return true;
      case 'confirm': sekWahlUmschalten(sekWahl.sel); return true;
      case 'rotate': sekWahlFertig(); return true;
      case 'undo': sekWahlAbbrechen(); return true;
      default: return true;   // alles andere tut in der Wahl nichts (kein Entfernen, kein Leeren)
    }
  }
  function sekLeisteZeigen() {
    const z = $('track-sek-zahl');
    if (!z) return;
    const p = sekPlanEditor();
    z.textContent = t('{n} Sektoren').replace('{n}', p ? p.n : 1);
  }
  if ($('track-sektoren')) $('track-sektoren').onclick = () => sektorenDialog();
  if ($('track-sek-fertig')) $('track-sek-fertig').onclick = () => sekWahlFertig();
  if ($('track-sek-abbrechen')) $('track-sek-abbrechen').onclick = () => sekWahlAbbrechen();

  // Hier standen sechs Bindungen auf Knopf-ids, die es seit dem Umbau auf die Bildleiste
  // nicht mehr gibt (track-add-start und fuenf weitere). Sie prueften auf Vorhandensein und
  // taten deshalb nie etwas - toter Code, der wie eine Funktion aussieht. Gebaut wird mit
  // renderTrackPalette().
  // Rueckgaengig nimmt jetzt die letzte AENDERUNG zurueck (Verlauf), nicht nur das letzte
  // Teil. Start/Ziel bleibt dabei immer, weil jeder abgelegte Stand eine hatte.
  $('track-undo').onclick = () => { trackRueckgaengig(); };
  $('track-opt-linie').onclick = () => { editorSchalterUm('linie'); };
  $('track-opt-tasten').onclick = () => { editorSchalterUm('tasten'); };
  // v0.9.45 BESTELLT: "im Editor Option (Toggle) zum Raum ein- und ausblenden (bei
  // ausgeblendet wird er auch nicht beruecksichtigt bei Zufallsstrecken)" - raumEinpassen().
  $('track-opt-raum').onclick = () => { editorSchalterUm('raum'); };
  $('track-delete-sel').onclick = () => { trackTeilEntfernen(); };
  $('track-clear').onclick = () => { trackMerken(); if (typeof dekoVerwerfen === 'function') dekoVerwerfen(); currentTrackTiles = freshTrackTiles(); trackSel = null; refreshTrackPreview(); };   // v1.7.78: Deko weg

  // 45-Grad-Schritte in beide Richtungen. BESTELLT: "Ich will auch 45 Grad drehen koennen."
  // Die Teile selbst haben keine eigene Richtung - sie ergibt sich aus der Reihenfolge -,
  // gedreht wird deshalb die ganze Strecke (die Startrichtung, siehe trackCenterline).
  function rotateTrack(deltaDeg) {
    trackMerken();
    trackRotationDeg = (trackRotationDeg + deltaDeg + 360) % 360;
    refreshTrackPreview();
  }
  $('track-rotate-right').onclick = () => rotateTrack(45);
  $('track-rotate-left').onclick = () => rotateTrack(-45);
  $('track-tour').onclick = () => { if (typeof konsoleTourStart === 'function') konsoleTourStart(K_EDITOR); };
  if ($('track-edit-tour')) {
    $('track-edit-tour').onclick = async () => {
      await enterTrackFullscreen();
      if (typeof konsoleTourStart === 'function') konsoleTourStart(K_EDITOR);
    };
  }

  // MAUS UND FINGER: ein Tipp auf die Karte waehlt das naechstgelegene Teil.
  $('track-preview-svg').addEventListener('click', (e) => {
    if (!document.body.classList.contains('track-fs') || !trackEditorGeo) return;
    const svg = $('track-preview-svg').querySelector('svg');
    if (!svg || !svg.getScreenCTM) return;
    const m = svg.getScreenCTM();
    if (!m) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(m.inverse());
    const g = trackEditorGeo;
    // v1.7.64: im Deko-Editor setzt/waehlt ein Tipp Deko statt eines Teils.
    if (typeof dekoModus !== 'undefined' && dekoModus && typeof dekoKlick === 'function') { dekoKlick(q.x - g.ox, q.y - g.oy); return; }
    let best = null, bestD = Infinity;
    g.pts.forEach((p) => {
      if (p.tile < 0) return;
      const dx = p.x + g.ox - q.x, dy = p.y + g.oy - q.y, d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = p.tile; }
    });
    if (best !== null && bestD < Math.pow(g.half * 3, 2)) {
      // Manuelle Sektorwahl: das angetippte Teil beginnt einen Sektor (nochmal: nicht mehr).
      if (sekWahl) { sekWahl.sel = best; sekWahlUmschalten(best); return; }
      trackSel = best; refreshTrackPreview();
    }
  });

  // TASTATUR IM EDITOR, im Erfassungslauf: die Pfeile sollen hier bauen und nicht fahren.
  window.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('track-fs')) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    const k = (e.key || '').toLowerCase();
    const weg = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    // Tutorial offen: blaettern, schliessen.
    if (typeof konsoleTourOffen === 'function' && konsoleTourOffen()) {
      if (k === 'enter' || k === 'arrowright' || k === ' ') { weg(); konsoleTourWeiter(); }
      else if (k === 'arrowleft' || k === 'backspace') { weg(); konsoleTourZurueck(); }
      else if (k === 'escape') { weg(); konsoleTourZu(false); }
      return;
    }
    if (typeof konsoleFrageOffen === 'function' && konsoleFrageOffen()) return;
    // Manuelle Sektorwahl: Pfeile/Q/E wandern, Enter/Leertaste setzt, F fertig, Esc verwirft.
    if (sekWahl) {
      weg();
      if (['arrowleft', 'arrowup', 'q', ','].includes(k)) sekWahlPad('left');
      else if (['arrowright', 'arrowdown', 'e', '.'].includes(k)) sekWahlPad('right');
      else if ((k === 'enter' || k === ' ') && !e.repeat) sekWahlPad('confirm');
      else if (k === 'f' && !e.repeat) sekWahlFertig();
      else if ((k === 'escape' || k === 'backspace') && !e.repeat) sekWahlAbbrechen();
      return;
    }
    if (e.repeat && !['arrowleft', 'arrowright', 'q', 'e'].includes(k)) return;
    if (k === 'arrowleft') { weg(); trackEditorPad('left'); }
    else if (k === 'arrowright') { weg(); trackEditorPad('right'); }
    else if (k === 'arrowup') { weg(); trackEditorPad('up'); }
    else if (k === 'arrowdown') { weg(); trackEditorPad('down'); }
    else if (k === 'enter' || k === ' ') { weg(); trackEditorPad('confirm'); }
    else if (k === 'delete' || k === 'backspace') { weg(); trackTeilEntfernen(); }
    else if (k === 'z' || (k === 'z' && e.ctrlKey)) { weg(); trackRueckgaengig(); }
    else if (k === 'r') { weg(); rotateTrack(e.shiftKey ? -45 : 45); }
    else if (k === 'q' || k === ',') { weg(); trackAuswahlSchritt(-1); }
    else if (k === 'e' || k === '.') { weg(); trackAuswahlSchritt(1); }
    // BESTELLT: "mit noch freien tasten ... in die strecke zoomen". + / - zoomen, 0 zurueck.
    else if (k === '+' || k === '=') { weg(); trackZoom(0.1); }
    else if (k === '-') { weg(); trackZoom(-0.1); }
    else if (k === '0') { weg(); editorZoom = 1; trackZoomAnwenden(); }
    else if (k === 'h' || k === '?') { weg(); if (typeof konsoleTourStart === 'function') konsoleTourStart(K_EDITOR); }
    else if (k === 'escape') { weg(); exitTrackFullscreen(); }
  }, true);

  // Zwei-Finger-Pinch auf der Vorschau zoomen (der "w-finger touch").
  (function () {
    const host = $('track-preview-svg');
    if (!host) return;
    let a = null;
    host.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const [p1, p2] = e.touches;
        a = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY);
      }
    }, { passive: true });
    host.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || a === null) return;
      const [p1, p2] = e.touches;
      const b = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY);
      if (b > 0) trackZoom(Math.round((b - a) / 40 * 10) / 10);
      a = b;
    }, { passive: true });
    host.addEventListener('touchend', () => { a = null; }, { passive: true });
  })();

  function refreshTrackList() {
    const store = loadTrackStore();
    const cont = $('track-kacheln');
    if (!cont) return;
    cont.innerHTML = '';
    const keys = Object.keys(store).sort();
    if (!keys.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = t('Noch keine Strecken gespeichert.');
      cont.appendChild(p);
      return;
    }
    // BESTELLT: "gespeicherte strecken / strecke laden: nenne das menü 'meine strecken' und
    // stelle sie als kacheln mit vorschaubild dar statt drop down. Klick auf strecke lädt sie
    // in den Editor." Die Kacheln werden als DOM-Elemente gebaut (kein innerHTML fuer den
    // Namen), damit ein Streckenname mit Sonderzeichen die Seite nicht zerreisst.
    keys.forEach(name => {
      const eintrag = store[name];
      const wrap = document.createElement('div');
      wrap.className = 'track-kachel-wrap';
      const btn = document.createElement('button');
      btn.className = 'track-kachel';
      btn.title = t('{n} laden').replace('{n}', name);
      const vor = document.createElement('span');
      vor.className = 'track-kachel-vorschau';
      try {
        const tiles = migrateTiles((eintrag.tiles || []).slice());
        vor.innerHTML = renderTrackPreview(tiles, null, {}).html;
      } catch (e) { /* ohne Vorschau */ }
      const b = document.createElement('b');
      b.textContent = name;
      b.setAttribute('data-i18n-skip', '');
      const em = document.createElement('em');
      em.textContent = (eintrag.tiles ? eintrag.tiles.length : 0) + ' ' + t('Teile');
      em.setAttribute('data-i18n-skip', '');
      btn.appendChild(vor); btn.appendChild(b); btn.appendChild(em);
      btn.addEventListener('click', () => trackLaden(name));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'track-kachel-del';
      del.textContent = '✕';
      del.title = t('Löschen');
      // BESTELLT: "Wenn ich es zum Strecke loeschen klicke, soll noch ein 'bist du sicher?'
      // Fenster kommen."
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        konsoleFrage(t('Strecke löschen?'), t('„{n}“ wird gelöscht. Bist du sicher?').replace('{n}', name),
          [[t('Löschen'), () => trackLoeschen(name)], [t('Abbrechen'), null]]);
      });
      wrap.appendChild(btn); wrap.appendChild(del);
      cont.appendChild(wrap);
    });
  }
  // Klick auf eine Kachel laedt die Strecke in den Editor (vorher das <select>-Laden).
  function trackLaden(name) {
    const store = loadTrackStore();
    if (!store[name]) return;
    // Gewandert, weil gespeicherte Strecken den Kacheltyp als Zahl halten und
    // Start/Ziel von 0x01 auf 0x0a gewechselt ist.
    currentTrackTiles = migrateTiles(store[name].tiles.slice());
    trackRotationDeg = store[name].rotation || 0;
    if (!currentTrackTiles.length || currentTrackTiles[0].type !== TILE_TYPE.START) {
      currentTrackTiles.unshift({ type: TILE_TYPE.START }); // older saves may predate the anchor
    }
    // v1.7.64: mit der Strecke gespeicherte Deko zurueck (60k-deko.js).
    if (Array.isArray(store[name].deko) && typeof dekoSpeichern === 'function') {
      try { dekoLetzterSchluessel = null; dekoSpeichern(currentTrackTiles, store[name].deko); } catch (e) { /* ohne Deko */ }
    }
    $('track-name').value = name;
    refreshTrackPreview();
    // BESTELLT: "bei Strecken laden einen Ton abspielen, wenn die Strecke erfolgreich geladen
    // wurde" - derselbe Klack wie bei einer fertigen Strecke im Editor.
    try { trackFertigKlang(); } catch (e) { /* ohne Ton */ }
    showHudToast(t('Strecke „{n}“ geladen').replace('{n}', name));
  }
  function trackLoeschen(name) {
    const store = loadTrackStore();
    delete store[name];
    saveTrackStore(store);
    refreshTrackList();
  }
  refreshTrackList();

  // Gemeinsames Speichern fuer beide Knoepfe: "Strecke laden" und der Speichern-Knopf im
  // Editor. BESTELLT: "It should save the track like the saving function does in the load
  // track tab" - deshalb derselbe Ablauf (Store, Zeitstempel, Liste aktualisieren, log).
  function trackSpeichern(name) {
    if (!name) return;
    if (currentTrackTiles.length === 0) { alert('Keine Streckenteile vorhanden.'); return; }
    const store = loadTrackStore();
    const now = new Date().toISOString();
    store[name] = { id: name, name, tiles: currentTrackTiles, rotation: trackRotationDeg, createdAt: store[name]?.createdAt || now, updatedAt: now };
    // v1.7.64: Deko der Strecke mitspeichern (60k-deko.js).
    try { const d = typeof dekoListe === 'function' ? dekoListe(currentTrackTiles) : []; if (d.length) store[name].deko = d; } catch (e) { /* ohne Deko */ }
    saveTrackStore(store);
    refreshTrackList();
    log(`Strecke "${name}" gespeichert (${currentTrackTiles.length} Teile).`, 'info');
    // v1.7.140: die Frage nach dem Online-Speichern kommt nicht mehr hier, sondern einmal beim ersten Start
    // (skErsteStartFrage in 72c-strecken-online.js); sonst nur unter Optionen > Online.
  }
  $('track-save').onclick = () => {
    const name = $('track-name').value.trim();
    if (!name) { alert('Bitte einen Namen für die Strecke eingeben.'); return; }
    trackSpeichern(name);
  };
  // Speichern im Editor (oben links): fragt nach einem Namen, schlaegt aber einen vor, wenn
  // man keinen eintippen will. BESTELLT: "Add a save button to the editor that prompts you to
  // enter a track name but if you are too lazy to enter one, provide a suggestion that sounds
  // like a real track and that I can just use to save the track. The button should be at the
  // top on the left side (so that I don't accidentally click on close instead of save)."
  $('track-save-toolbar').onclick = () => {
    if (currentTrackTiles.length === 0) { alert('Keine Streckenteile vorhanden.'); return; }
    // Eine geladene Strecke wird unter ihrem Namen vorgeschlagen (Namensfeld aus Meine Strecken).
    const geladen = ($('track-name') && $('track-name').value.trim()) || '';
    const eingabe = prompt(t('Name der Strecke'), geladen || trackNameVorschlag());
    if (eingabe === null) return; // Abbrechen
    trackSpeichern(eingabe.trim() || trackNameVorschlag());
  };
  // Ein Vorschlag, der nach einer echten Rennstrecke klingt: Orts-/Bildwort + Rennstrecken-Endung.
  const TRACK_NAME_ANFANG = ['Silver', 'Thunder', 'Apex', 'Riverside', 'Lakeside', 'Sunset',
    'Alpine', 'Crimson', 'Iron', 'Golden', 'Wild', 'Storm', 'Summit', 'Falcon', 'Meteor',
    'Comet', 'Hurricane', 'Volt', 'Turbo', 'Granite', 'Cobalt', 'Ember', 'Vortex', 'Horizon',
    'Nova', 'Phoenix', 'Dragon', 'Viper', 'Aurora', 'Beacon', 'Canyon', 'Cedar', 'Willow',
    'Monte', 'Amber', 'Sierra'];
  const TRACK_NAME_ENDUNG = ['ring', 'park', 'speedway', 'raceway', 'circuit', 'cross',
    'field', 'point', 'valley', 'berg', 'burg', 'way', 'view', 'track', 'grund'];
  function trackNameVorschlag() {
    const store = loadTrackStore();
    // Nicht mit einer schon gespeicherten Strecke kollidieren: ein versehentliches OK auf den
    // Vorschlag soll keine vorhandene Strecke ueberschreiben.
    for (let i = 0; i < 30; i++) {
      const n = TRACK_NAME_ANFANG[Math.floor(Math.random() * TRACK_NAME_ANFANG.length)]
        + TRACK_NAME_ENDUNG[Math.floor(Math.random() * TRACK_NAME_ENDUNG.length)];
      if (!Object.prototype.hasOwnProperty.call(store, n)) return n;
    }
    return TRACK_NAME_ANFANG[Math.floor(Math.random() * TRACK_NAME_ANFANG.length)]
      + TRACK_NAME_ENDUNG[Math.floor(Math.random() * TRACK_NAME_ENDUNG.length)];
  }
  refreshTrackList();

  // ---- Rohcode-Monitor ----
  // Absichtlich getrennt vom Streckenscan: der Scan interpretiert (Mehrheit je Kachel,
  // unbekannte Werte verworfen), dieser hier zaehlt nur. Fuer die Frage "welchen Code hat
  // dieses Teil" ist gerade das Verwerfen das Problem - ein Wert, den wir nicht kennen, ist
  // genau der, den man sucht.
  const CODE_NAMES = { 0x00: 'kein Muster', 0x01: 'Start/Ziel', 0x02: 'Gerade',
                       0x03: 'Kurve links', 0x04: 'Kurve rechts',
                       0x05: 'Haarnadel links', 0x06: 'Haarnadel rechts',
                       0x07: 'Boxengasse', 0x0e: 'Boxengasse (Einfahrt)', 0x0f: 'Boxengasse',
                       0xff: 'keine Lesung' };
  let cmOn = false, cmCounts = {}, cmTotal = 0, cmPaint = 0, cmLastCar = null;

  // Drei weitere Signale, weil Byte 12 allein die Frage nicht beantwortet, ob der Sensor
  // ueberhaupt etwas sieht:
  //   Kachelzaehler  Byte 11 aendert sich, sobald das Auto ein neues Teil betritt. Zaehlt er
  //                  hoch, WERDEN Teile erkannt, auch wenn Byte 12 nur 0xff liefert.
  //   Musterkontakt  Byte 15 Bit 3 liegt an, solange das Auto auf einem gedruckten Muster
  //                  steht. Es haengt NICHT an Byte 12 - loest es aus, sieht der Sensor das
  //                  Blatt, und der Fehler sitzt beim Entschluesseln, nicht beim Lesen.
  //   Byte 3         kippte in einer Aufzeichnung mit der Kurvenrichtung. Unbestaetigt, aber
  //                  der einzige Kandidat fuer eine Drehrate - und damit die Grundlage, eine
  //                  Kurve am Lenkverhalten zu erkennen statt am Barcode.
  let cmLastBytes = null, cmSteps = 0, cmMarks = 0, cmPrevCount = null, cmPrevMark = false;
  let cmYawMin = 127, cmYawMax = -128;

  function cmTick(code, bytes, car) {
    if (!cmOn) return;
    if (car) cmLastCar = car;
    if (bytes) {
      cmLastBytes = bytes;
      if (cmPrevCount !== null && bytes[11] !== cmPrevCount) cmSteps++;
      cmPrevCount = bytes[11];
      const mark = (bytes[15] & 0x08) !== 0;
      if (mark && !cmPrevMark) cmMarks++;
      cmPrevMark = mark;
      const y = bytes[3] > 127 ? bytes[3] - 256 : bytes[3];
      if (y < cmYawMin) cmYawMin = y;
      if (y > cmYawMax) cmYawMax = y;
    }
    cmCounts[code] = (cmCounts[code] || 0) + 1;
    cmTotal++;
    $('cm-now').textContent = '0x' + code.toString(16).padStart(2, '0');
    $('cm-now').className = 'cm-now' + (CODE_NAMES[code] === undefined ? ' cm-new' : '');
    // Bei ~22 Paketen je Sekunde ist ein Neuzeichnen pro Paket verschwendet, und es laeuft
    // auf demselben Thread wie der Sendetakt.
    const now = Date.now();
    if (now - cmPaint < 250) return;
    cmPaint = now;
    cmRender();
    cmRenderHex();
    cmRenderExtra();
  }

  function cmRenderExtra() {
    if ($('cm-car')) {
      $('cm-car').textContent = cmLastCar ? garageLabel(cmLastCar) : '–';
    }
    // Der Scheinwerfer steht hier, weil er die haeufigste Ursache fuer "es kommt nichts" ist
    // und nicht in dieser Ansicht sichtbar war.
    const l = $('cm-light');
    if (l) {
      l.textContent = headlightsOn ? 'an' : 'AUS';
      l.style.color = headlightsOn ? 'var(--good)' : 'var(--bad)';
    }
    if ($('cm-steps')) $('cm-steps').textContent = cmSteps;
    if ($('cm-marks')) $('cm-marks').textContent = cmMarks;
    if ($('cm-yaw')) {
      $('cm-yaw').textContent = cmYawMax >= cmYawMin
        ? cmYawMin + ' … ' + cmYawMax : '–';
    }
  }

  function cmRenderHex() {
    const el = $('cm-hex');
    if (!el) return;
    const b = cmLastBytes;
    if (!b) { el.textContent = 'noch kein Paket'; return; }
    let idx = '', hex = '';
    for (let i = 0; i < b.length; i++) {
      const mark = (i === 11 || i === 12);
      const cell = String(i).padStart(2, ' ');
      idx += (mark ? '<b style="color:var(--info)">' + cell + '</b>' : cell) + ' ';
      const h = b[i].toString(16).padStart(2, '0');
      hex += (mark ? '<b style="color:var(--info)">' + h + '</b>' : h) + ' ';
    }
    el.innerHTML = '<span class="muted">Byte </span>' + idx + '<br>'
      + '<span class="muted">Wert </span>' + hex
      + '<br><span class="muted">Laenge ' + b.length + ' Byte</span>';
  }

  function cmRender() {
    $('cm-total').textContent = cmTotal;
    const rows = Object.entries(cmCounts)
      .map(([k, v]) => [parseInt(k, 10), v])
      .sort((a, b) => b[1] - a[1]);
    if (!rows.length) {
      $('cm-rows').innerHTML = '<tr><td colspan="4" class="muted">noch nichts gez\u00e4hlt</td></tr>';
      return;
    }
    const max = rows[0][1];
    $('cm-rows').innerHTML = rows.map(([code, n]) => {
      const known = CODE_NAMES[code];
      const pct = (n / cmTotal * 100).toFixed(1);
      return '<tr><td>0x' + code.toString(16).padStart(2, '0') + '</td>'
        + '<td' + (known === undefined ? ' class="cm-new"' : '') + '>'
        + (known === undefined ? 'UNBEKANNT' : known) + '</td>'
        + '<td>' + n + '</td>'
        + '<td><div class="cm-bar" style="width:' + Math.max(2, n / max * 100) + '%"></div>'
        + '<span class="muted" style="font-size:10.5px">' + pct + ' %</span></td></tr>';
    }).join('');
  }

  function cmReset() {
    cmCounts = {}; cmTotal = 0; cmLastBytes = null;
    cmSteps = 0; cmMarks = 0; cmPrevCount = null; cmPrevMark = false;
    cmYawMin = 127; cmYawMax = -128;
    cmRenderHex();
    cmRenderExtra();
    $('cm-now').textContent = '\u2013';
    $('cm-now').className = 'cm-now';
    cmRender();
  }

  // ---- Strecke beim Fahren lernen ----
  // Nicht dasselbe wie der Streckenscan: der laeuft auf Knopfdruck und schreibt sofort in
  // die Karte. Das hier laeuft nebenbei, waehrend ein Ghost seine Runden dreht, und
  // uebernimmt erst, wenn eine Runde nachweislich geschlossen ist. Ohne diese Bedingung
  // landete eine halbe Runde als Strecke in der Karte und der Vorausblick zeigte in die
  // falsche Richtung.
  // car: genau EIN Auto speist das Lernen. Mit zwei Autos liefen deren Kachelzaehler in
  // dasselbe Objekt, mischten sich und das gelernte Layout waere Unsinn gewesen - eine
  // Kachelfolge aus zwei Fahrzeugen ist keine Runde.
  const learn = { car: null, seq: [], votes: {}, lastCount: null, started: false, laps: 0, boxPaarOffen: false };

  function learnReset() {
    learn.car = null;
    learn.seq = []; learn.votes = {}; learn.lastCount = null;
    learn.started = false; learn.laps = 0; learn.boxPaarOffen = false;
    // Der Vorlauf und der Sperrzustand gehoeren mit zurueckgesetzt: bleiben sie stehen,
    // meldet der naechste Lauf keinen Fortschritt mehr, und eine haengende Sperrflanke
    // wuerde ihn an der falschen Kachel ankern.
    learn.vorlauf = 0; learn.sperreVor = false; learn.sperreFlanke = false;
  }

  // v2.0.47: Carrera Hybrid Boxengasse (0x0e Einfahrt + 0x0f Bucht) ist 86 cm lang (= 2 Geraden = 1 TILE_TYPE.PIT),
  // erzeugt beim Ueberfahren aber ZWEI Kachelzaehler-Uebergaenge (je 43 cm fuer 1. und 2. Haelfte).
  // Ohne Paarbildung schieben garageScanTick/learnTick ZWEI TILE_TYPE.PIT (172 cm) hinein -> ~86 cm Luecke!
  // Zwei direkt aufeinanderfolgende Carrera-Box-Codes werden daher zu EINEM TILE_TYPE.PIT zusammengefasst;
  // vier hintereinander (zwei physische Boxengassen aneinander) ergeben sauber wieder zwei TILE_TYPE.PIT.
  function scanKachelAnhaengen(seq, rawCode, zustand) {
    const typ = codeZuTyp(rawCode);
    if (isCarreraBoxCode(rawCode)) {
      if (zustand && zustand.boxPaarOffen && seq.length > 0 && seq[seq.length - 1].type === TILE_TYPE.PIT) {
        seq[seq.length - 1]._boxHalbe = 2;
        zustand.boxPaarOffen = false;
        return;
      }
      seq.push({ type: TILE_TYPE.PIT, _boxHalbe: 1 });
      if (zustand) zustand.boxPaarOffen = true;
      return;
    }
    if (zustand) zustand.boxPaarOffen = false;
    seq.push({ type: typ });
  }
  function scanSeqBereinigt(seq) {
    return (seq || []).map((t) => ({ type: t.type }));
  }
  // Rueckfall fuer Randfaelle an der 86-cm-Boxengasse (nur wenn die unveraenderte Runde NICHT schliesst):
  //   1) Hauptspur-Vorbeifahrt meldet nur 1x 0x0e/0x0f (_boxHalbe === 1) plus 1x 0x02 (Gerade) fuer die 2. Haelfte
  //      -> 129 cm statt 86 cm (+43 cm Luecke). Nachbar-Gerade in das PIT aufnehmen, falls die Runde dadurch schliesst.
  //   2) 3-Flanken-Uebergang (z. B. 0x0e -> 0x0f -> 0x0e) erzeugt PIT(2) + PIT(1) (+86 cm Luecke)
  //      -> zu einem PIT zusammenlegen, falls die Runde erst dadurch schliesst.
  function scanBoxHalbeBereinigen(seq) {
    const basis = scanSeqBereinigt(seq);
    const s0 = trackSchluss(trackCenterline(basis));
    if (s0.closed || !seq || seq.length < 3) return { tiles: basis, schluss: s0, bereinigt: false };
    let bester = null;
    const pruefe = (cand) => {
      if (cand.length < 3) return;
      const cl = scanSeqBereinigt(cand);
      const sc = trackSchluss(trackCenterline(cl));
      if (sc.closed && (!bester || sc.lueckeCm < bester.schluss.lueckeCm)) {
        bester = { tiles: cl, schluss: sc, bereinigt: true };
      }
    };
    for (let i = 0; i < seq.length; i++) {
      const t = seq[i];
      if (!t || t.type !== TILE_TYPE.PIT) continue;
      if (t._boxHalbe === 1) {
        if (i + 1 < seq.length && seq[i + 1].type === TILE_TYPE.STRAIGHT) {
          pruefe(seq.slice(0, i + 1).concat(seq.slice(i + 2)));
        }
        if (i > 0 && seq[i - 1].type === TILE_TYPE.STRAIGHT) {
          pruefe(seq.slice(0, i - 1).concat(seq.slice(i)));
        }
      }
      if (i + 1 < seq.length && seq[i + 1].type === TILE_TYPE.PIT
          && (t._boxHalbe === 1 || seq[i + 1]._boxHalbe === 1)) {
        pruefe(seq.slice(0, i + 1).concat(seq.slice(i + 2)));
      }
    }
    return bester || { tiles: basis, schluss: s0, bereinigt: false };
  }

  // Die Start/Ziel-Sperre des Autos, Byte 15 Bit 3 - dieselbe, aus der 70-race.js die
  // Runde zaehlt. Sie wird hier als ZWEITER ANKER gelesen: der Byte-12-Startcode ist auf
  // manchen Bahnen nie zu sehen, und dann fing der Scan gar nicht erst an.
  //
  // Gemerkt wird die steigende Flanke ueber den ganzen Kacheldurchlauf, weil die Sperre
  // rund eine Sekunde haelt und in dieser Zeit mehrere Meldungen kommen - ein Blick auf
  // den Momentanwert an der Kachelgrenze wuerde sie je nach Takt verpassen.
  function learnSperre(bytes) {
    const jetzt = (bytes[15] & 0x08) !== 0;
    if (jetzt && !learn.sperreVor) learn.sperreFlanke = true;
    learn.sperreVor = jetzt;
  }

  function learnTick(bytes) {
    if (!ghostCfg.learn) return;
    learnSperre(bytes);
    const counter = bytes[11], type = bytes[12];
    if (learn.lastCount === null) { learn.lastCount = counter; learn.votes = {}; return; }
    if (counter === learn.lastCount) {
      learn.votes[type] = (learn.votes[type] || 0) + 1;
      return;
    }
    // Kachelgrenze: Mehrheit nur unter echten Codes, aus demselben Grund wie beim Scan -
    // 0xff heisst "keine Lesung" und ist der haeufigste Wert von allen.
    let best = null, bestN = -1;
    for (const [t, c] of Object.entries(learn.votes)) {
      const ty = parseInt(t, 10);
      if (ty === 0xff || ty === TILE_OFFTRACK) continue;
      if (c > bestN) { bestN = c; best = ty; }
    }
    learn.lastCount = counter;
    learn.votes = {};
    // Die Flanke der Sperre gilt fuer DIESE Kachelgrenze und wird danach zurueckgesetzt -
    // sonst wuerde sie an der uebernaechsten Grenze ein zweites Mal ankern.
    const sperre = learn.sperreFlanke;
    learn.sperreFlanke = false;
    if (best === null) return;
    // ZWEI ANKER, und der Ring beginnt an dem, der zuerst kommt. Der Byte-12-Startcode ist
    // der alte; die Sperre des Autos ist der zuverlaessigere, weil sie auch dort kommt, wo
    // der Code nie erkannt wird.
    const anker = sperre || isStartCode(best);
    // ---- Vor dem Anker: mitzaehlen, aber nicht mitschreiben --------------------------
    //
    // Die Teile vor dem Anker sind eine angefangene Runde; sie koennen den Ring nicht
    // schliessen und werden verworfen. Gezaehlt werden sie trotzdem, denn sie sind der
    // Beweis, dass ueberhaupt gelesen wird. Vorher war dieser Zustand STILL, und von
    // aussen sah ein Scan, der auf einen nie kommenden Startcode wartet, genauso aus wie
    // ein Scan, der gar nichts empfaengt.
    if (!learn.started) {
      if (!anker) {
        learn.vorlauf = (learn.vorlauf || 0) + 1;
        if (learn.vorlauf === 8 || learn.vorlauf === 25) {
          log('Streckenlernen: ' + learn.vorlauf + ' Teile gelesen, Start/Ziel noch nicht '
              + 'gesehen. Der Ring beginnt erst dort - einmal ueber die Start/Ziel-Gerade '
              + 'fahren.', 'info');
        }
        return;
      }
      learn.started = true;
      learn.vorlauf = 0;
      learn.seq = [{ type: TILE_TYPE.START }];
      learn.boxPaarOffen = false;
      return;
    }
    if (anker) {
      // DIE ZWEI ANKER MEINEN VERSCHIEDENE KACHELN, und das ist ein Kachelversatz wert.
      //
      //   isStartCode(best) sagt: die Kachel, die GERADE ZU ENDE ist, war Start/Ziel.
      //     Sie gehoert nicht mehr in die alte Runde, sie ist der Anfang der neuen.
      //
      //   Die Sperre steigt beim LESEN des Startmusters, also an der Kachelgrenze davor.
      //     Die Kachel, die gerade zu Ende ist, ist eine ganz normale und gehoert noch in
      //     die alte Runde - sonst fehlt sie im Ring.
      //
      // Gemessen: ohne diese Unterscheidung lernte eine Runde aus sechs Teilen nur fuenf.
      // UEBERSETZT und nicht roh: der Scanner schrieb bisher den gemeldeten Code direkt
      // als Kachelart. Fuer Gerade und Kurven ist das dasselbe, fuer Boxengasse (0x07/0x0e/0x0f)
      // und Engstelle (0x0a auf der Schiene) nicht - die Karte fuehrt dafuer eigene Typen,
      // weil 0x0a dort schon Start/Ziel bedeutet.
      if (sperre && !isStartCode(best)) scanKachelAnhaengen(learn.seq, best, learn);
      learn.laps++;
      if (learn.seq.length >= 3) learnCommit();
      learn.seq = [{ type: TILE_TYPE.START }];
      learn.boxPaarOffen = false;
      return;
    }
    // v1.2.12 / v2.0.47: uebersetzt + Carrera-Boxengassen-Paarbildung (0x0e + 0x0f -> 1x TILE_TYPE.PIT).
    scanKachelAnhaengen(learn.seq, best, learn);
    // Eine Runde kann nicht beliebig lang sein. Laeuft es davon, ist die Start/Ziel-Kachel
    // nicht erkannt worden, und weiterzuzaehlen wuerde nur Unsinn ansammeln.
    if (learn.seq.length > 60) {
      log('Streckenlernen: 60 Teile ohne zweite Start/Ziel-Ueberfahrt, Lauf verworfen. '
          + 'Auf sehr langen Bahnen oder bei nicht gelesenem Startmuster kommt das vor.',
          'info');
      learnReset();
    }
  }

  function learnCommit() {
    const got = scanBoxHalbeBereinigen(learn.seq).tiles;
    const had = currentTrackTiles.length;
    // Nur uebernehmen, wenn noch keine richtige Strecke da ist. Eine von Hand gebaute oder
    // gescannte Strecke ueberschreibt man nicht ungefragt.
    if (had > 1) {
      log('Runde gelernt (' + got.length + ' Teile), aber es liegt schon eine Strecke: '
          + 'nicht uebernommen.', 'info');
      return;
    }
    currentTrackTiles = got;
    refreshTrackPreview();
    log('Strecke beim Fahren gelernt: ' + got.length + ' Teile, '
        + got.filter(t => tileIsCurve(t.type)).length + ' davon Kurven. NPCs haben ab '
        + 'jetzt Vorausblick.', 'info');
    showHudToast('STRECKE GELERNT: ' + got.length + ' TEILE');
  }
  // v0.9.64: der Live-Scan-Knopf ist aus der Scan-Unterseite entfernt (nur der automatische
  // Streckenscan bleibt). Der Live-Scan (mitlesen waehrend man selbst faehrt) ist damit aus
  // der Oberflaeche verschwunden; trackScanning/trackScanCar existieren nicht mehr.

  // ---- STRECKENSCAN AUS DER GARAGE: MIT AUTOPILOT, MIT SCHLUSSPRUEFUNG ---------------
  //
  // BESTELLT: "Streckenscan ueberarbeiten: fange mit Scan erst an, wenn auto ueber start
  // gefahren ist. Wenn es dann wieder ueber start faehrt, muss die strecke geschlossen
  // sein. Wenn nicht, dann miss noch eine runde, und pruefe wieder. Ausserdem soll
  // streckenscan ein button in der garage sein neben dem ersten auto. Es soll dann mit
  // querlage = 0 in mittlerem Tempo ueber die strecke fahren und anhalten, wenn ein
  // geschlossener Rundkurs gemessen wurde."
  //
  // EIGENE, KLEINERE ZUSTANDSMASCHINE statt learnTick() wiederzuverwenden: learnTick()
  // haengt am IMMER LAUFENDEN Hintergrundlernen (ghostCfg.learn) und uebernimmt die
  // zweite Ueberfahrt UNGEPRUEFT - genau die Pruefung, die hier verlangt ist, fehlt dort.
  // Ihre Zustaende zu teilen hiesse, das Hintergrundlernen mitten in einem Scan
  // anzuhalten oder zwei Verbraucher an einem Zustand haengen zu lassen; eine eigene,
  // kleine Maschine ist die kleinere Aenderung. trackSchluss()/trackCenterline() (siehe
  // oben) sind bereits gebaut und gemessen - genau das Werkzeug fuer "ist es ein
  // geschlossener Rundkurs".
  const garageScan = { aktiv: false, car: null, seq: [], started: false,
                       sperreVor: false, sperreFlanke: false, versuch: 0,
                       lastCount: null, votes: {} };
  const GARAGE_SCAN_VERSUCHE_MAX = 5;

  function garageScanSperre(bytes) {
    const jetzt = (bytes[15] & 0x08) !== 0;
    if (jetzt && !garageScan.sperreVor) garageScan.sperreFlanke = true;
    garageScan.sperreVor = jetzt;
  }

  function garageScanStatus(text) {
    const el = $('gar-scan-status');
    if (el) el.textContent = text;
  }

  function garageScanAbbrechen(meldung) {
    garageScan.aktiv = false;
    garageScan.car = null;
    if (typeof scanFahrStopp === 'function') scanFahrStopp();     // v1.0.37: NPC-Scanfahrer
    const gehen = $('gar-scan-start'), stopp = $('gar-scan-stop');
    if (gehen) { gehen.hidden = false; gehen.disabled = false; }
    if (stopp) stopp.hidden = true;
    if (meldung) garageScanStatus(meldung);
  }

  function garageScanStart() {
    const car = playerCar || garage.find((c) => c.role === 'player') || garage[0];
    if (!car) { alert('Kein Auto verbunden. Erst in der Garage verbinden.'); return; }
    garageScan.aktiv = true;
    garageScan.car = car;
    garageScan.seq = [];
    garageScan.roh = [];
    garageScan.boxPaarOffen = false;
    garageScan.started = false;
    garageScan.sperreVor = false;
    garageScan.sperreFlanke = false;
    garageScan.versuch = 1;
    garageScan.lastCount = null;
    garageScan.votes = {};
    const gehen = $('gar-scan-start'), stopp = $('gar-scan-stop');
    if (gehen) gehen.hidden = true;
    if (stopp) stopp.hidden = false;
    garageScanStatus('Wartet auf die erste Überfahrt von Start/Ziel …');
    // v1.0.37: ohne Spieler 1 faehrt das erste verbundene Auto mit eigenem Takt (90-ghosts.js).
    if (typeof scanFahrStart === 'function') scanFahrStart(car);
    log('Garagenscan gestartet: ' + garageLabel(car)
        + ' fährt mit Autopilot (Querlage 0, Formationstempo), bis der Rundkurs '
        + 'geschlossen gemessen wurde.', 'info');
  }

  function garageScanStop() {
    garageScanAbbrechen('Scan abgebrochen.');
    log('Garagenscan von Hand abgebrochen.', 'info');
  }

  function garageScanTick(bytes) {
    if (!garageScan.aktiv) return;
    garageScanSperre(bytes);
    const counter = bytes[11], type = bytes[12];
    if (garageScan.lastCount === null) {
      garageScan.lastCount = counter; garageScan.votes = {}; return;
    }
    if (counter === garageScan.lastCount) {
      garageScan.votes[type] = (garageScan.votes[type] || 0) + 1;
      return;
    }
    let best = null, bestN = -1;
    for (const [t, c] of Object.entries(garageScan.votes)) {
      const ty = parseInt(t, 10);
      if (ty === 0xff || ty === TILE_OFFTRACK) continue;
      if (c > bestN) { bestN = c; best = ty; }
    }
    garageScan.lastCount = counter;
    garageScan.votes = {};
    const sperre = garageScan.sperreFlanke;
    garageScan.sperreFlanke = false;
    if (best === null) return;
    // ZWEI ANKER, dieselbe Begruendung wie bei learnTick() oben.
    const anker = sperre || isStartCode(best);
    if (!garageScan.started) {
      if (!anker) return;
      garageScan.started = true;
      garageScan.seq = [{ type: TILE_TYPE.START }];
      garageScan.roh = [best];
      garageScan.boxPaarOffen = false;
      garageScanStatus('Scan läuft: 1 Teil (Auto fährt automatisch) …');
      return;
    }
    if (anker) {
      if (sperre && !isStartCode(best)) {
        scanKachelAnhaengen(garageScan.seq, best, garageScan);
        if (garageScan.roh) garageScan.roh.push(best);
      }
      // ---- DIE SCHLUSSPRUEFUNG, und genau das ist die Bestellung -------------------
      const geprueft = scanBoxHalbeBereinigen(garageScan.seq);
      const schluss = geprueft.schluss;
      if (schluss.closed && geprueft.tiles.length >= 3) {
        currentTrackTiles = geprueft.tiles;
        if (typeof skGelesenLeeren === 'function') skGelesenLeeren();
        if (typeof vfStreckeSetzen === 'function') vfStreckeSetzen('');
        refreshTrackPreview();
        const wie = 'Lücke ' + schluss.lueckeCm.toFixed(1) + ' cm, Winkel '
          + schluss.winkel.toFixed(1) + '°';
        const gescannt = garageScan.car;
        garageScanAbbrechen('Fertig: ' + geprueft.tiles.length + ' Teile, Rundkurs '
          + 'geschlossen (' + wie + ').');
        if (typeof scanAnhalten === 'function') scanAnhalten(gescannt);
        showHudToast('STRECKE GESCANNT: ' + geprueft.tiles.length + ' TEILE');
        log('Garagenscan fertig: ' + geprueft.tiles.length + ' Teile, geschlossen (' + wie
            + ') nach ' + garageScan.versuch + ' Versuch(en).', 'info');
        return;
      }
      // NICHT GESCHLOSSEN: noch eine Runde messen, wie bestellt - statt aufzugeben.
      const rohHex = (garageScan.roh || []).map((c) => '0x' + c.toString(16).padStart(2, '0')).join(' ');
      garageScan.versuch++;
      if (garageScan.versuch > GARAGE_SCAN_VERSUCHE_MAX) {
        garageScanAbbrechen('Abgebrochen: nach ' + GARAGE_SCAN_VERSUCHE_MAX + ' Versuchen '
          + 'schliesst die gemessene Runde nicht (zuletzt ' + geprueft.tiles.length
          + ' Teile, Lücke ' + schluss.lueckeCm.toFixed(1) + ' cm). Bitte von Hand prüfen.');
        log('Garagenscan aufgegeben nach ' + GARAGE_SCAN_VERSUCHE_MAX + ' Versuchen. Codes: ' + rohHex, 'err');
        return;
      }
      garageScanStatus('Runde ' + (garageScan.versuch - 1) + ' schliesst nicht (Lücke '
        + schluss.lueckeCm.toFixed(1) + ' cm, Winkel ' + schluss.winkel.toFixed(1)
        + '°) – miss noch eine Runde …');
      log('Garagenscan: Runde schliesst nicht (Lücke ' + schluss.lueckeCm.toFixed(1)
          + ' cm, Winkel ' + schluss.winkel.toFixed(1) + '°), Versuch ' + garageScan.versuch
          + ' von ' + GARAGE_SCAN_VERSUCHE_MAX + ' … Codes: ' + rohHex, 'info');
      garageScan.seq = [{ type: TILE_TYPE.START }];
      garageScan.roh = [best];
      garageScan.boxPaarOffen = false;
      return;
    }
    scanKachelAnhaengen(garageScan.seq, best, garageScan);
    if (garageScan.roh) garageScan.roh.push(best);
    if (garageScan.seq.length > 60) {
      garageScanAbbrechen('Abgebrochen: 60 Teile ohne zweite Start/Ziel-Überfahrt.');
      log('Garagenscan verworfen: 60 Teile ohne zweite Start/Ziel-Ueberfahrt.', 'err');
    }
  }

  if ($('gar-scan-start')) $('gar-scan-start').onclick = garageScanStart;
  if ($('gar-scan-stop')) $('gar-scan-stop').onclick = garageScanStop;

  // ---- Race dashboard: live battery/off-track/minimap-position/lap-timing ----
  // Battery is a rough two-point estimate (0x9b/155≈100%, 0x90/144≈75%, observed in an
  // earlier session) — not a calibrated formula, just enough for a rough gauge.
  let dashBattery = null;

  // Editor-Strecke aus der letzten Sitzung (v0.9.6).
  if (editorStreckeLaden()) { refreshTrackPreview(); if (typeof trackZoomAnwenden === 'function') trackZoomAnwenden(); }
