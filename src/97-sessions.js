  // ============================== SITZUNGSDATEN ==============================
  //
  // Bis v0.4 ueberlebte KEINE einzige Rundenzeit ein Neuladen. raceLapTimes, dashLapTimes und
  // car.race.laps waren einfache Variablen im Modulbereich; in chc.cars.v1 standen nur Farbe
  // und Name. Ein Neuladen - oder auch nur ein Verbindungsabbruch, weil garage im Speicher
  // lebt - verlor alles, und der CSV-Export war der einzige Weg, etwas zu retten. Man musste
  // also VOR dem Fahren wissen, dass man exportieren will.
  //
  // Drei Entscheidungen, die den Aufbau bestimmen:
  //
  // 1. GESCHRIEBEN WIRD AM RENNENDE, nicht laufend. Ein Schreibvorgang je Runde waere bei
  //    einem Zwei-Minuten-Rennen ein Dutzend Zugriffe auf localStorage, und localStorage ist
  //    synchron - es blockiert den Faden, der den 45-ms-Sendetakt haelt. Genau dieser Takt
  //    war schon einmal die Ursache fuer ruckelndes Fahren.
  //
  // 2. DIE ZAHL DER SITZUNGEN IST BEGRENZT. localStorage hat je Ursprung ein paar Megabyte,
  //    und eine unbegrenzte Liste laeuft irgendwann dagegen - dann schlaegt der naechste
  //    Schreibvorgang fehl, und zwar der, der gerade wichtig war. 200 Sitzungen sind bei
  //    dieser Groesse reichlich und kosten nach oben nichts.
  //
  // 3. GESPEICHERT WIRD JE GERAET, wie schon bei Farbe und Name. Verbindet man in anderer
  //    Reihenfolge, gehoeren die Kilometer weiter zum richtigen Auto.
  const SESSION_STORE = 'chc.sessions.v1';
  const SESSION_MAX = 200;

  // KILOMETER-KORREKTUR (v0.9.25): bis hier bekam trackDistance() das Tempo schon auf der
  // Tachoskala (mal REAL_SCALE) und rechnete selbst noch einmal mal REAL_SCALE - jede
  // gespeicherte Strecke war genau um 73,75 zu gross (seit Block H, 31.08.). Einmalig
  // zurueckgerechnet; kmV: 2 merkt, dass es geschehen ist (auch nach dem Laden einer alten
  // Sicherung, die das Feld nicht hat, wird korrekt neu gerechnet). Der Faktor ist FEST auf
  // 73,75 und darf NICHT dem heutigen REAL_SCALE folgen: die Daten wurden unter dem alten
  // Massstab gespeichert, und die Korrektur soll genau diesen Umrechnen.
  const SESSION_KM_V = 2;
  const SESSION_KM_KORREKTUR = 1 / 73.75;   // der damalige REAL_SCALE, historisch fixiert
  function sessionKmKorrigieren(o) {
    if (o.kmV === SESSION_KM_V) return false;
    const f = SESSION_KM_KORREKTUR;
    for (const id of Object.keys(o.cars)) {
      const c = o.cars[id];
      if (typeof c.km === 'number') c.km = +(c.km * f).toFixed(3);
      if (typeof c.realKm === 'number') c.realKm = +(c.realKm * f).toFixed(5);
    }
    for (const e of o.sessions) {
      if (typeof e.simKm === 'number') e.simKm = +(e.simKm * f).toFixed(3);
      if (typeof e.realKm === 'number') e.realKm = +(e.realKm * f).toFixed(5);
    }
    o.kmV = SESSION_KM_V;
    return true;
  }
  function sessionStore() {
    try {
      const roh = JSON.parse(localStorage.getItem(SESSION_STORE) || '{}');
      const o = { cars: roh.cars || {}, sessions: Array.isArray(roh.sessions) ? roh.sessions : [], kmV: roh.kmV };
      if (!o.sessions.length && !Object.keys(o.cars).length) { o.kmV = SESSION_KM_V; return o; }
      if (sessionKmKorrigieren(o)) {
        try { localStorage.setItem(SESSION_STORE, JSON.stringify(o)); } catch (e) { /* naechstes Mal */ }
        log('Sitzungsdaten: gespeicherte Kilometer korrigiert (waren 73,75-fach zu gross).', 'info');
      }
      return o;
    } catch (e) { return { cars: {}, sessions: [], kmV: SESSION_KM_V }; }
  }

  function sessionSave(o) {
    try {
      if (o.sessions.length > SESSION_MAX) {
        o.sessions = o.sessions.slice(-SESSION_MAX);
      }
      localStorage.setItem(SESSION_STORE, JSON.stringify(o));
      return true;
    } catch (e) {
      // Ein voller Speicher ist kein Grund, das Rennen zu verlieren - aber er ist ein Grund,
      // es zu SAGEN. Still zu scheitern waere hier das Schlimmste: man faehrt weiter und
      // merkt es erst, wenn man die Zahlen sucht.
      log('Sitzung konnte nicht gespeichert werden: ' + e.message, 'err');
      showHudToast('SPEICHER VOLL');
      return false;
    }
  }

  // ---- Gefahrene Strecke -------------------------------------------------------------
  //
  // ZWEI Zahlen, und beide sind interessant, weil sie verschiedene Fragen beantworten:
  //
  //   simKm   die Strecke im MASSSTAB, also was der Tacho behauptet. Das ist die Zahl, die
  //           zu einer Rundenzeit passt: eine Runde in 8 s bei 200 km/h angezeigt sind
  //           440 simulierte Meter.
  //   realKm  die Strecke, die das Modellauto wirklich auf dem Teppich gefahren ist. Bei
  //           REAL_SCALE 73,75 ist das ein 74stel davon, und es ist die Zahl, die etwas
  //           ueber Reifen und Getriebe sagt.
  //
  // Nur eine von beiden zu speichern waere eine willkuerliche Wahl, und die jeweils andere
  // liesse sich nicht rekonstruieren, ohne REAL_SCALE zu kennen.
  let simMeters = 0;
  let realMeters = 0;

  // Aufgerufen aus physicsStep(), also im Fahrtakt. Absichtlich ohne jeden Speicherzugriff -
  // hier wird nur gezaehlt, geschrieben wird am Rennende.
  function trackDistance(kmh, dt) {
    if (!(dt > 0) || !isFinite(kmh)) return;
    const v = Math.abs(kmh);
    realMeters += v / 3.6 * dt;
    simMeters += v * REAL_SCALE / 3.6 * dt;
  }

  function distanceSnapshot() {
    return { simKm: +(simMeters / 1000).toFixed(3),
             realKm: +(realMeters / 1000).toFixed(4) };
  }

  // ---- Eine Sitzung ablegen ----------------------------------------------------------
  //
  // Der Aufruf steht in finishRace(), also an der einen Stelle, an der ein Rennen wirklich
  // vorbei ist. Er greift auf raceAllCars() zu, also auf dieselbe Funktion, aus der auch
  // die Ergebnistabelle und der CSV-Export lesen - damit gibt es keine zweite Wahrheit
  // darueber, wer welche Runden gefahren hat.
  // Zaehler auf null beim Rennstart (70-race.js) - vorher lief er seit dem letzten
  // gespeicherten Rennen weiter, auch ohne Auto und ohne Bahn.
  function distanceReset() { simMeters = 0; realMeters = 0; }
  function sessionRecord() {
    // v0.9.87: auch Autos ohne vollendete Runde, solange sie mitgefahren sind (gesteuert
    // oder Ghost) - GEMELDET: "es wird ein Auto nicht angezeigt".
    const alle = raceAllCars();
    if (!alle.some(c => c.laps.length)) return null;
    const autos = alle.filter(c => c.laps.length || /^player|^ghost$/.test(c.role || ''));
    const o = sessionStore();
    const weg = distanceSnapshot();

    // Die Strecke als CODE und nicht als Name: ein Name kann sich aendern oder fehlen, der
    // Code beschreibt das Layout und laesst es auf einem anderen Geraet wieder aufbauen.
    let strecke = '';
    try {
      strecke = (typeof trackToCode === 'function' && currentTrackTiles.length > 1)
        ? trackToCode(currentTrackTiles) : '';
    } catch (e) { strecke = ''; }

    const eintrag = {
      // ISO, weil es sortierbar und zeitzonenfest ist. Der Anzeigetext wird daraus
      // gerechnet und nicht mitgespeichert - sonst haette man zwei Wahrheiten ueber ein
      // Datum, und die eine waere in der Sprache von damals.
      zeit: new Date().toISOString(),
      modus: raceMode,
      limit: raceLimit,
      strecke,
      wetter: typeof weather !== 'undefined' ? weather : null,
      simKm: weg.simKm,
      realKm: weg.realKm,
      // v1.3.118: Verbrauch des Fahrerautos in dieser Sitzung (Liter). Nur wenn die
      // Tanksimulation an war; sonst null, damit alte Sitzungen und Sim-aus gleichermassen
      // nichts vortaeuschen. raceFuelBilanz() in 70-race.js kennt Start, Nachfuell- und
      // Restmenge und rechnet daraus den Verbrauch.
      verbrauchL: (typeof raceFuelBilanz === 'function'
                   && typeof fuelSimOn === 'function' && fuelSimOn())
        ? raceFuelBilanz().consumedL : null,
      autos: autos.map(c => ({
        name: c.name, kennung: c.kennung, rolle: c.role,
        // v1.1.3: Kennung und Farbe des Autos, fuer die Statistik (Foto, Farbe, km je Auto).
        id: c.id || null, farbe: c.farbe || null,
        // Nur die Millisekunden, nicht die ganzen Objekte: die Rundennummer ist der Index
        // plus eins, und sie zweimal zu speichern ist die Gelegenheit, dass sie
        // auseinanderlaufen.
        laps: c.laps.map(l => l.ms),
        // Ereignisse je Runde, nur fuer das gesteuerte Auto: Boxenstopps und Crashs werden
        // fuer den Fahrer erfasst, nicht fuer die Ghosts. Bei denen bleibt das Feld leer,
        // und der Plot zeichnet sie dann ohne Markierungen - ehrlicher, als fehlende Daten
        // als "kein Stopp" zu zeigen.
        ereignisse: (c.role === 'player' && typeof raceLapEvents !== 'undefined')
          ? raceLapEvents.slice(0, c.laps.length) : [],
      })),
      // Die Zeitstrafe der Sitzung, als EINE Zahl. Sie wird am Rennende vergeben und
      // gehoert keiner Runde - im Plot steht sie deshalb in der Fussnote.
      strafeS: (typeof racePenaltyMs === 'function') ? Math.round(racePenaltyMs() / 1000) : null,
      // Die Abstimmung mit. Ohne sie ist eine Rundenzeit eine Zahl ohne Bedingungen, und
      // dann kann man zwei Sitzungen nicht vergleichen.
      einstellungen: (typeof presetRead === 'function') ? presetRead() : null,
      // v1.1.3: Fahrstil-Kennwerte von Spieler 1 (97b-fahrstil.js), null bei zu kurzer Fahrt.
      fahrstil: (typeof fahrstilWerte === 'function') ? fahrstilWerte() : null,
    };
    o.sessions.push(eintrag);

    // Und die Summen je Auto. Sie stehen NEBEN den Sitzungen und werden nicht daraus
    // gerechnet: die Sitzungsliste ist begrenzt, die Summen sollen es nicht sein.
    const streckeM = (typeof trackLaengeM === 'function' && currentTrackTiles && currentTrackTiles.length > 2)
      ? trackLaengeM(currentTrackTiles) : 0;
    for (const c of autos) {
      // v0.9.87: ueber die Geraetekennung, nicht ueber den Namen - zwei Autos mit gleichem
      // Namen wurden sonst zusammengelegt.
      const auto = c.id ? garage.find(g => String(g.device.id) === c.id) : garage.find(g => garageLabel(g) === c.name);
      const id = auto ? String(auto.device.id) : ('name:' + c.name);
      // Die eigene Strecke je Auto: Spieler 1 aus der Physik, alle anderen aus ihren Runden
      // (Runden x Streckenlaenge). Vorher bekam jedes Auto die des Fahrerautos.
      const eigenReal = c.role === 'player' ? weg.realKm : +(c.laps.length * streckeM / 1000).toFixed(4);
      const eigenSim = c.role === 'player' ? weg.simKm : +(eigenReal * REAL_SCALE).toFixed(3);
      const e = o.cars[id] || { name: c.name, km: 0, realKm: 0, runden: 0, besteMs: null,
                                sitzungen: 0 };
      e.name = c.name;
      if (c.farbe) e.farbe = c.farbe;          // v1.1.3: Farbe fuer die Statistik
      e.runden += c.laps.length;
      e.sitzungen += 1;
      // Die Strecke wird auf ALLE Autos gebucht, weil nur das Fahrerauto eine Physik hat und
      // die Ghosts dieselbe Runde fahren. Das ist eine Naeherung, und sie steht hier als
      // solche: ein Ghost fuhr nicht genau dieselbe Linie.
      e.km = +(e.km + eigenSim).toFixed(3);
      e.realKm = +(e.realKm + eigenReal).toFixed(4);
      // v1.7.116: Runden unter der kuerzesten moeglichen Zeit (Fehlzaehlung) zaehlen nicht als Bestzeit.
      const gueltigeMs = c.laps.map(l => l.ms).filter(ms => typeof rundeMinMs !== 'function' || ms >= rundeMinMs());
      if (gueltigeMs.length) {
        const beste = Math.min.apply(null, gueltigeMs);
        if (e.besteMs === null || beste < e.besteMs) e.besteMs = beste;
      }
      // Exakte Buchung fuer selektives Loeschen: nicht aus den letzten 200
      // Sitzungen neu summieren, weil die Lebenszeit-Summen weiter zurueckreichen.
      eintrag.autos[autos.indexOf(c)].statistikBuchung = {
        id, km: eigenSim, realKm: eigenReal, runden: c.laps.length, sitzungen: 1
      };
      o.cars[id] = e;
    }

    if (!sessionSave(o)) return null;
    simMeters = 0;
    realMeters = 0;
    log('Sitzung gespeichert: ' + autos.length + ' Auto'
        + (autos.length === 1 ? '' : 's') + ', '
        + autos.reduce((a, c) => a + c.laps.length, 0) + ' Runden, '
        + weg.simKm.toFixed(1) + ' km simuliert ('
        + (weg.realKm * 1000).toFixed(0) + ' m auf dem Teppich).', 'ok');
    return eintrag;
  }

  // ---- Anzeige -----------------------------------------------------------------------
  function sessionFmt(ms) { return (ms / 1000).toFixed(2) + 's'; }

  // ---- Rundenzeit-Plot ----------------------------------------------------------------
  //
  // BALKEN und keine Linie: eine Runde ist eine abgeschlossene Einheit, keine stetige
  // Groesse. Eine Linie zwischen zwei Runden behauptet Zwischenwerte, die es nicht gibt.
  //
  // DIE Y-ACHSE BEGINNT NICHT BEI NULL, und das ist eine Entscheidung mit Begruendung: bei
  // null gestaucht sehen alle Runden gleich hoch aus, und der Unterschied zwischen 12,1 und
  // 12,8 Sekunden ist genau das, was interessiert. Die Achse ist beschriftet, damit die
  // Stauchung sichtbar ist und nicht taeuscht - eine unbeschriftete abgeschnittene Achse
  // waere eine Luege.
  //
  // ALS SVG und nicht als Canvas: es skaliert mit der Blattbreite, laesst sich mit den
  // Augen pruefen, und es gibt kein zweites Zeichensystem in diesem Projekt.
  function plotAufbauen(sitzung, autoName) {
    const host = $('sess-plot');
    const note = $('sess-plot-note');
    if (!host) return;
    if (!sitzung) {
      host.innerHTML = '';
      if (note) note.textContent = t('Noch keine Sitzung aufgezeichnet.');
      return;
    }
    const auto = (sitzung.autos || []).find(a => a.name === autoName)
              || (sitzung.autos || [])[0];
    const zeiten = (auto && auto.laps) || [];
    if (zeiten.length < 1) {
      host.innerHTML = '';
      if (note) note.textContent = t('Diese Sitzung hat keine gemessenen Runden.');
      return;
    }
    const ev = (auto && auto.ereignisse) || [];
    const beste = Math.min.apply(null, zeiten);
    const schlecht = Math.max.apply(null, zeiten);
    // Untere Kante etwas UNTER der besten Runde, obere etwas ueber der langsamsten: sonst
    // klebt der schnellste Balken auf der Achse und der langsamste am Rand.
    const spanne = Math.max(1, schlecht - beste);
    const yMin = Math.max(0, beste - spanne * 0.25);
    const yMax = schlecht + spanne * 0.18;
    const B = 34, hoehe = 150, links = 52, oben = 22, unten = 26;
    const breite = links + zeiten.length * B + 14;
    const yPos = (ms) => oben + (yMax - ms) / (yMax - yMin) * hoehe;
    const teile = [];
    teile.push('<svg viewBox="0 0 ' + breite + ' ' + (oben + hoehe + unten)
               // width:100% streckte die SVG auf die Blattbreite und height:auto zog die
               // Hoehe mit - aus 198 Einheiten wurden ueber 500 Pixel. Feste Breite mit
               // max-width: auf dem Telefon wird sie kleiner, auf dem Bildschirm nicht
               // groesser als vorgesehen.
               + '" style="width:' + breite + 'px;max-width:100%;height:auto"'
               + ' role="img" aria-label="Rundenzeiten je Runde">');
    // Bezugslinie auf der Bestzeit: so liest man den Abstand jeder Runde ohne zu rechnen.
    const yB = yPos(beste);
    teile.push('<line x1="' + links + '" y1="' + yB.toFixed(1) + '" x2="' + (breite - 8)
               + '" y2="' + yB.toFixed(1) + '" stroke="#3ddc84" stroke-width="1"'
               + ' stroke-dasharray="3 3"/>');
    teile.push('<text x="4" y="' + (yB + 3.5).toFixed(1) + '" font-size="9" fill="#3ddc84"'
               + ' font-family="monospace">' + formatLapTime(beste) + '</text>');
    // Und die obere Kante beschriftet, damit die abgeschnittene Achse sichtbar ist.
    teile.push('<text x="4" y="' + (oben + 4) + '" font-size="9" fill="#6f7a94"'
               + ' font-family="monospace">' + formatLapTime(Math.round(yMax)) + '</text>');
    teile.push('<line x1="' + links + '" y1="' + (oben + hoehe) + '" x2="' + (breite - 8)
               + '" y2="' + (oben + hoehe) + '" stroke="#2b3547" stroke-width="1"/>');
    for (let i = 0; i < zeiten.length; i++) {
      const ms = zeiten[i];
      const e = ev[i] || {};
      const x = links + i * B + 4;
      const w = B - 10;
      const y = yPos(ms);
      const h = Math.max(1, oben + hoehe - y);
      // Gelb bei Boxenstopp, gruen bei der schnellsten Runde, sonst blau. Die Reihenfolge
      // entscheidet: ein Boxenstopp erklaert eine lange Runde, und das ist die wichtigere
      // Aussage als "war nicht die schnellste".
      const farbe = e.pit ? '#ffb02e' : (ms === beste ? '#3ddc84' : '#5aa9ff');
      teile.push('<rect x="' + x + '" y="' + y.toFixed(1) + '" width="' + w + '" height="'
                 + h.toFixed(1) + '" fill="' + farbe + '" opacity="0.85" rx="1"/>');
      // Crashs als Blitz ueber dem Balken, mit Zahl ab zwei.
      if (e.crash) {
        teile.push('<text x="' + (x + w / 2) + '" y="' + (y - 3).toFixed(1)
                   + '" text-anchor="middle" font-size="11" fill="#ff5c5c">\u26a1'
                   + (e.crash > 1 ? '<tspan font-size="8">' + e.crash + '</tspan>' : '')
                   + '</text>');
      }
      teile.push('<text x="' + (x + w / 2) + '" y="' + (oben + hoehe + 11)
                 + '" text-anchor="middle" font-size="9" fill="#6f7a94"'
                 + ' font-family="monospace">' + (i + 1) + '</text>');
    }
    teile.push('<text x="' + links + '" y="' + (oben + hoehe + 23) + '" font-size="8.5"'
               + ' fill="#6f7a94">Runde</text>');
    teile.push('</svg>');
    host.innerHTML = teile.join('');

    // Die Fussnote traegt, was NICHT im Bild steht: die Zeitstrafe (sie gehoert keiner
    // Runde) und der Hinweis, wenn eine alte Sitzung keine Ereignisse mitbringt.
    if (note) {
      const stueck = [];
      const stopps = ev.reduce((a, x) => a + (x.pit || 0), 0);
      const crashs = ev.reduce((a, x) => a + (x.crash || 0), 0);
      // Ueber t() und nicht als deutsche Zeichenketten: die Fussnote entsteht im CODE, also
      // greift die Textknoten-Uebersetzung nicht von selbst - sie waere im englischen Modus
      // deutsch geblieben. Genau solche Stellen findet der Uebersetzungs-Selbsttest.
      stueck.push(zeiten.length + ' ' + t('gemessene Runden, beste') + ' '
                  + formatLapTime(beste));
      if (!ev.length) {
        stueck.push(t('diese Sitzung wurde vor v0.5 aufgezeichnet und trägt keine Ereignisse'));
      } else {
        stueck.push(stopps + ' ' + t(stopps === 1 ? 'Boxenstopp (gelb)' : 'Boxenstopps (gelb)'));
        stueck.push(crashs + ' ' + t(crashs === 1 ? 'Abgang (Blitz)' : 'Abgänge (Blitz)'));
      }
      if (sitzung.strafeS) {
        stueck.push(sitzung.strafeS + ' ' + t('s Zeitstrafe am Rennende'));
      }
      stueck.push(t('y-Achse abgeschnitten, siehe Beschriftung'));
      note.textContent = stueck.join(' \u00b7 ') + '.';
    }
  }

  // Die Auswahl fuellen und den Plot zeichnen. Neueste Sitzung zuerst, weil man die sucht.
  function plotAuswahl() {
    const pick = $('sess-plot-pick');
    if (!pick) return;
    const o = sessionStore();
    const eintraege = [];
    for (let i = o.sessions.length - 1; i >= 0; i--) {
      const st = o.sessions[i];
      for (const a of (st.autos || [])) {
        if (!a.laps || !a.laps.length) continue;
        eintraege.push({ i, name: a.name,
                         text: new Date(st.zeit).toLocaleString() + ' \u2013 ' + a.name });
      }
    }
    const vorher = pick.value;
    pick.innerHTML = eintraege.map((e, k) =>
      '<option value="' + k + '">' + e.text + '</option>').join('');
    const row = $('sess-plot-row');
    if (row) row.style.display = eintraege.length ? '' : 'none';
    if (!eintraege.length) { plotAufbauen(null); return; }
    if (vorher && pick.querySelector('option[value="' + vorher + '"]')) pick.value = vorher;
    const wahl = eintraege[parseInt(pick.value, 10) || 0];
    plotAufbauen(o.sessions[wahl.i], wahl.name);
    // Die Liste am ELEMENT ablegen und nicht in der Abschlussumgebung des Zuhoerers.
    //
    // Vorher hielt der Zuhoerer die eintraege des ERSTEN Verdrahtens fest. Nach einem
    // weiteren Rennen fuellt plotAuswahl die Auswahl neu, der Zuhoerer arbeitete aber
    // weiter mit der alten Liste - und ein Wechsel in der Auswahl haette die falsche
    // Sitzung gezeichnet. Gefunden beim Durchsehen, nicht beim Fahren: der Fehler zeigt
    // sich erst ab der zweiten Sitzung.
    pick.__eintraege = eintraege;
    if (!pick.__verdrahtet) {
      pick.__verdrahtet = true;
      pick.addEventListener('change', () => {
        const liste = pick.__eintraege || [];
        const e = liste[parseInt(pick.value, 10) || 0];
        if (e) plotAufbauen(sessionStore().sessions[e.i], e.name);
      });
    }
  }

  // Pruefzugang: den Plot mit GEGEBENEN Daten zeichnen, ohne den Sitzungsspeicher
  // anzufassen. Ein Test, der echte Sitzungen anlegt, veraendert die Daten des Nutzers.
  if (window.OMEGA_TEST) {
    window.OMEGA_TEST.plotZeichnen = (sitzung, name) => {
      plotAufbauen(sitzung, name);
      const host = $('sess-plot');
      const note = $('sess-plot-note');
      const html = host ? host.innerHTML : '';
      return { balken: (html.match(/<rect/g) || []).length,
               gelb: (html.match(/#ffb02e/g) || []).length,
               blitze: (html.match(/\u26a1/g) || []).length,
               fussnote: note ? note.textContent : '' };
    };
  }

  // Beim Sprachwechsel neu zeichnen: die Fussnote des Plots wird im Code zusammengesetzt und
  // ist damit fuer den Textknoten-Uebersetzer unerreichbar.
  if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { renderSessions(); mpStartKnopfAktualisieren(); });

  function renderSessions() {
    const host = $('sess-list');
    if (!host) return;
    // Der Plot zieht MIT der Liste nach und nicht auf eigenem Weg: eine Stelle, die die
    // Ergebnisse zeichnet, und zwei Darstellungen desselben Speichers.
    plotAuswahl();
    const o = sessionStore();
    const datenAutos = typeof statCleanAutos === 'function' ? statCleanAutos(o) : null;
    const autos = Object.keys(o.cars).filter(id => !datenAutos || datenAutos.has(id)).map(id => o.cars[id]);
    const kopf = $('sess-summary');
    if (kopf) {
      kopf.textContent = o.sessions.length
        ? o.sessions.length + ' Sitzung' + (o.sessions.length === 1 ? '' : 'en') + ', '
          + autos.reduce((a, c) => a + c.runden, 0) + ' Runden, '
          + autos.reduce((a, c) => a + c.km, 0).toFixed(1) + ' km simuliert'
        : 'noch nichts gespeichert';
    }
    if (!o.sessions.length) { host.innerHTML = ''; return; }

    // Nach TAG gruppiert, neueste zuerst. Eine flache Liste von 200 Zeilen ist keine
    // Uebersicht, und der Tag ist die Einheit, in der man sich erinnert ("letzten Samstag").
    const tage = {};
    for (const s of o.sessions) {
      const tag = (s.zeit || '').slice(0, 10);
      (tage[tag] = tage[tag] || []).push(s);
    }
    const teile = [];
    teile.push('<table class="doc-tab"><thead><tr><th>Auto</th><th>Runden</th>'
               + '<th>Beste</th><th>km sim</th><th>m echt</th></tr></thead><tbody>');
    for (const c of autos.sort((a, b) => b.runden - a.runden)) {
      teile.push('<tr><td>' + String(c.name).replace(/</g, '&lt;') + '</td><td>' + c.runden
                 + '</td><td>' + (c.besteMs === null ? '–' : sessionFmt(c.besteMs))
                 + '</td><td>' + c.km.toFixed(1) + '</td><td>'
                 + (c.realKm * 1000).toFixed(0) + '</td></tr>');
    }
    teile.push('</tbody></table>');

    for (const tag of Object.keys(tage).sort().reverse()) {
      const liste = tage[tag];
      teile.push('<h3 style="font-size:13px; margin:16px 0 5px 0">' + tag + ' &middot; '
                 + liste.length + ' Sitzung' + (liste.length === 1 ? '' : 'en') + '</h3>');
      for (const s of liste.slice().reverse()) {
        const zeit = (s.zeit || '').slice(11, 16);
        const runden = s.autos.reduce((a, c) => a + c.laps.length, 0);
        const alle = s.autos.reduce((a, c) => a.concat(c.laps), []);
        const beste = alle.length ? Math.min.apply(null, alle) : null;
        teile.push('<div class="sess-row"><b>' + zeit + '</b> '
                   + (RACE_MODES[s.modus] ? RACE_MODES[s.modus].label : s.modus)
                   + ' &middot; ' + runden + ' Runden'
                   + (beste !== null ? ' &middot; beste ' + sessionFmt(beste) : '')
                   + (s.strecke ? ' &middot; <code>' + s.strecke + '</code>' : '')
                   + ' &middot; ' + s.simKm.toFixed(1) + ' km'
                   + (s.verbrauchL != null ? ' &middot; ' + s.verbrauchL.toFixed(1) + ' l' : '')
                   + '</div>');
      }
    }
    host.innerHTML = teile.join('');
  }

  // ---- Export ------------------------------------------------------------------------
  //
  // Dasselbe Format wie der vorhandene Rennergebnis-Export: Semikolon, Komma als
  // Dezimaltrenner, BOM. Das ist nicht Geschmack, sondern was ein deutsches Excel ohne
  // Nachfrage richtig oeffnet - und ein Export, den man erst reparieren muss, ist keiner.
  function sessionCsv() {
    const o = sessionStore();
    const z = (x) => String(x === null || x === undefined ? '' : x)
      .replace(/[";\n]/g, ' ');
    const komma = (x) => String(x).replace('.', ',');
    const zeilen = ['Datum;Zeit;Modus;Strecke;Auto;Kennung;Rolle;Runde;Zeit (s);km sim;m echt;Verbrauch (l)'];
    for (const s of o.sessions) {
      const tag = (s.zeit || '').slice(0, 10);
      const uhr = (s.zeit || '').slice(11, 19);
      for (const c of s.autos) {
        c.laps.forEach((ms, i) => {
          zeilen.push([tag, uhr, z(s.modus), z(s.strecke), z(c.name), z(c.kennung),
                       z(c.rolle), i + 1, komma((ms / 1000).toFixed(3)),
                       komma(s.simKm.toFixed(3)), komma((s.realKm * 1000).toFixed(1)),
                       komma(s.verbrauchL != null ? s.verbrauchL.toFixed(1) : '')].join(';'));
        });
      }
    }
    zeilen.push('');
    zeilen.push('Summe je Auto');
    zeilen.push('Auto;Sitzungen;Runden;Beste (s);km sim;m echt');
    for (const c of Object.values(o.cars)) {
      zeilen.push([z(c.name), c.sitzungen, c.runden,
                   c.besteMs === null ? '' : komma((c.besteMs / 1000).toFixed(3)),
                   komma(c.km.toFixed(3)), komma((c.realKm * 1000).toFixed(1))].join(';'));
    }
    return '﻿' + zeilen.join('\r\n');
  }

  if ($('sess-export')) {
    $('sess-export').addEventListener('click', () => {
      const blob = new Blob([sessionCsv()], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'omegasim-sitzungen-' + new Date().toISOString().slice(0, 10) + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }

  if ($('sess-clear')) {
    $('sess-clear').addEventListener('click', () => {
      // Ohne Rueckfrage waere das die einzige Stelle in der App, an der ein Klick
      // unwiederbringlich Daten loescht. Und geloescht wird wirklich alles, auch die
      // Geraetekennungen - genau deshalb gibt es den Knopf.
      if (!confirm('Alle gespeicherten Sitzungen und Kilometerstände löschen? '
                   + 'Das lässt sich nicht zurücknehmen.')) return;
      try { localStorage.removeItem(SESSION_STORE); } catch (e) { /* privat */ }
      renderSessions();
      showHudToast('SITZUNGEN GELÖSCHT');
      log('Alle Sitzungsdaten gelöscht.', 'info');
    });
  }

  renderSessions();

  // ============================== MEHRSPIELER (Version A) ==============================
  //
  // WAS UEBER DIE LEITUNG GEHT: Rundenzahl, letzte und beste Rundenzeit, Abgaenge, Name.
  // Keine Physik, keine Lenkwerte, keine Position. Jedes Telefon rechnet seine eigene Physik
  // und haelt seine eigene Bluetooth-Verbindung; reisst das WLAN ab, faehrt jeder weiter und
  // nur die Rangliste steht still.
  //
  // GEMELDET WIRD BEIM RUNDENSCHLUSS, dazu einmal je fuenf Sekunden als Lebenszeichen. Ein
  // Bericht je Sendetakt waere 22 Anfragen je Sekunde fuer eine Zahl, die sich alle paar
  // Sekunden aendert - und er wuerde denselben Faden belasten, der den 45-ms-Sendetakt haelt.
  // Genau der war schon einmal die Ursache fuer ruckelndes Fahren.
  //
  // SOLANGE KEIN HOST EINGETRAGEN IST, PASSIERT GAR NICHTS: kein Zeitgeber, keine Anfrage.
  // Eine Mehrspielerfunktion, die im Hintergrund pollt, obwohl niemand mehrspielt, ist eine
  // Last ohne Gegenwert.
  const MP_STORE = 'chc.mp.v1';
  const MP_POLL_MS = 1500;      // Rangliste holen
  const MP_HEARTBEAT_MS = 5000; // Lebenszeichen, damit die eigene Zeile nicht blass wird
  const mp = { host: '', name: '', id: '', an: false, timer: null, letzterBericht: 0,
               zuschauer: 0, posTimer: null, bekannt: null, umg: null };
  // v1.3.5: laeuft dieses Telefon als Host (Plugin OmegaHost, 97b-app.js), und unter welcher
  // Adresse? Fuer den Stand in der Autos-Kachel (konsoleMpStatus).
  const mpAppHost = { laeuft: false, url: '' };
  function mpStatusMelden() {
    if (typeof konsoleMpStatus === 'function') konsoleMpStatus();
  }
  // POSITIONEN NUR, WENN JEMAND ZUSIEHT. Der Host zaehlt die Info-Screens (zuschauer in
  // /mp/state); ist keiner da, bleibt es bei Rundenschluss und Lebenszeichen wie bisher.
  // Mit Zuschauer drei Berichte je Sekunde - der Info-Screen rechnet dazwischen weiter.
  const MP_POS_MS = 330;
  // v0.9.41 GEMELDET: "Latenz bei aelterem Geraet ist im Multiplayer etwas hoch." Jeder Abruf
  // ist Netz, JSON und DOM auf demselben Faden wie der 45-ms-Steuertakt. Waehrend das Rennen
  // laeuft, also seltener: Rangliste alle 3 s statt 1,5 s (eine Runde dauert laenger, das
  // Rennende kommt also weiter rechtzeitig an), Positionen fuer Zuschauer alle 500 ms, und die
  // Ranglisten-Tabelle im Mehrspieler-Reiter wird erst nach dem Rennen wieder gezeichnet.
  const MP_POLL_RENNEN_MS = 3000, MP_POS_RENNEN_MS = 500;
  function mpImRennen() {
    return typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'finishing');
  }
  mp.abrufAt = 0; mp.posAt = 0;

  function mpLaden() {
    try {
      const o = JSON.parse(localStorage.getItem(MP_STORE) || '{}');
      mp.host = o.host || '';
      mp.name = o.name || '';
      // Die Kennung wird EINMAL erzeugt und bleibt. Ohne sie waere jeder Neustart ein neuer
      // Fahrer in der Rangliste, und nach drei Ladevorgaengen stehen dort vier Mal dieselbe
      // Person.
      mp.id = o.id || ('p' + Math.random().toString(36).slice(2, 10));
      mpSpeichern();
    } catch (e) { mp.id = 'p' + Math.random().toString(36).slice(2, 10); }
  }

  function mpSpeichern() {
    try {
      localStorage.setItem(MP_STORE, JSON.stringify(
        { host: mp.host, name: mp.name, id: mp.id }));
    } catch (e) { /* privater Modus */ }
  }

  function mpSay(text, schlecht) {
    const el = $('mp-status');
    if (!el) return;
    el.textContent = text;
    el.style.color = schlecht ? 'var(--bad)' : '';
  }

  // Die Adresse aufraeumen: Schraegstriche hinten weg, Schema davor, wenn keines da ist.
  // HERAUSGEZOGEN, weil es zwei Aufrufer gibt - den Meldeweg (aus mp.host, also dem
  // GESPEICHERTEN Wert) und die Anleitung (aus dem Eingabefeld, das schon etwas enthaelt,
  // bevor jemand auf Mitmachen gedrueckt hat). Genau diese Verwechslung hat die
  // Uebersichtsadresse zuerst als blosses "/mp-overview.html" ausgegeben.
  function mpBasis(roh) {
    let h = String(roh || '').trim().replace(/\/+$/, '');
    if (h && !/^https?:\/\//.test(h)) h = 'http://' + h;
    return h;
  }

  function mpUrl(pfad) {
    return mpBasis(mp.host) + pfad;
  }

  // Der eigene Stand. Er kommt aus DENSELBEN Variablen, aus denen das Cockpit liest -
  // dashLapTimes und die Rundenzahl. Eine zweite Zaehlung waere eine zweite Wahrheit.
  function mpEigenerStand() {
    // Im Rennen die RENNRUNDEN (mit Fruehstart-Strafe auf Runde 1), sonst die Ueberfahrten.
    const imRennen = typeof raceLapTimes !== 'undefined' && raceLapTimes.length
      && ['racing', 'finishing', 'finished'].indexOf(raceState) >= 0;
    const zeiten = imRennen ? raceLapTimes.map((l) => l.ms)
      : ((typeof dashLapTimes !== 'undefined' && dashLapTimes) || []);
    // v1.7.116: Runden unter rundeMinMs() (Fehlzaehlung) nicht als beste Runde melden.
    const gueltigZ = typeof rundeMinMs === 'function' ? zeiten.filter((ms) => ms >= rundeMinMs()) : zeiten;
    const beste = gueltigZ.length ? Math.min.apply(null, gueltigZ) / 1000 : null;
    const letzte = zeiten.length ? zeiten[zeiten.length - 1] / 1000 : null;
    // v1.0.12: Gesamtzeit und Strafe fuer verpasste Pflichtstopps (Meisterschaft des Leiters).
    // v1.4.54: ab Gruen (Vorlauf bis zur ersten Runde), wie die lokale Wertung.
    const summe = imRennen ? zeiten.reduce((a, b) => a + b, 0) + (zeiten.length && typeof raceVorlaufMs === 'number' ? raceVorlaufMs : 0) : null;
    const strafe = imRennen && typeof racePenaltyMs === 'function' ? racePenaltyMs() : null;
    // Fruehstart-Zusatzrunde (v1.3.132): eine Runde weniger melden, solange sie nicht gefahren ist -
    // die anderen Telefone pruefen das Ziel gegen raceLimit (mpZielPruefen), der Host kennt kein Feld dafuer.
    const zielPlus = imRennen && typeof fruehstartZielPlus === 'function' ? fruehstartZielPlus(1) : 0;
    return { id: mp.id, name: mp.name || 'ohne Namen', laps: Math.max(0, zeiten.length - zielPlus),
             letzte, beste, summe, strafe,
             abgaenge: (typeof offtrackZaehler !== 'undefined') ? offtrackZaehler : 0,
             // v1.4.33: Abflug eines EIGENEN Autos unter automatischer Gelber Flagge ('' = keiner).
             gelb: typeof autoGelbMpFeld === 'function' ? autoGelbMpFeld() : '' };
  }

  async function mpBerichten() {
    if (!mp.an) return;
    mp.letzterBericht = Date.now();
    try {
      await fetch(mpUrl('/mp/report'), {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mpEigenerStand()),
      });
    } catch (e) { /* die Rangliste zeigt es beim naechsten Holen */ }
  }

  // Die Kartenpunkte dieses Telefons: das eigene Auto und seine Ghosts, knapp kodiert
  // (i Kachel, f Anteil darin, c Farbe, k Kuerzel, g Ghost). Das eigene Auto traegt das
  // Kuerzel des Fahrernamens, damit man es auf dem Info-Screen wiedererkennt.
  //
  // BESTELLT: "Multiplayer mit Ghosts bestaetigen" (v0.8.96). GEPRUEFT PER CODE, NICHT AUF
  // ECHTEN GERAETEN: Der Host hat die Ghosts in seiner Garage, launchGhosts() startet sie
  // beim Gruen (startRaceCountdown), trackCarMarks() liefert ihre Positionen, und
  // mpPositionen() schickt sie mit g:1 an die Zuschauer. Auf der Gegenseite legt mpiHolen()
  // sie in mpi.spur ab (g: p.g), und mpiBild() zeichnet sie auf der Karte. Ein Tischtest mit
  // zwei Geräten steht noch aus - die Zustandsübertragung ist damit belegt, das Zusammenspiel
  // von Host und mehreren Fahrern plus Ghosts auf der Strecke bleibt Hardware-verifikation.
  function mpPositionen() {
    const alle = (typeof trackCarMarks === 'function') ? trackCarMarks() : [];
    let marken = alle
      // v1.8.166/v1.8.249: WLAN-Gegner senden ihren Punkt selbst an den Host (kein Doppelpunkt auf dem Info-Screen),
      // und lokale Zwillingsautos (zwilling: true) spiegeln nur einen ohnehin gemeldeten Gegner;
      // Internet-Multiplayer-Gegner (quelle 'im') gehen mit g:1 durch, damit auch ein lokaler Info-Screen sie zeigt.
      .filter((m) => m && m.index !== null && m.index !== undefined && !m.zwilling && !(m.fern && m.quelle === 'mp'));
    if (typeof eoNpcWlanPunkte === 'function') marken = marken.concat(eoNpcWlanPunkte());   // v1.9.32: virtuelle NPCs (97f)
    // v1.8.130: die eigene Probe fuer die Mitspieler-Autos (97d-wlan-geister.js) haengt als Feld w am EIGENEN
    // Punkt, der dafuer vorne steht (der PC-Host behaelt nur 8). Kein eigener Eintrag: ein Info-Screen, auch einer
    // alter Fassung, zeichnet also keinen zusaetzlichen Punkt, und alte Telefone lesen w nicht.
    if (typeof mgPunktMitProbe === 'function') marken = mgPunktMitProbe(marken);
    // v1.9.32: der Zwilling geht NICHT als eigener Punkt raus (ein alter Info-Screen zeichnete ihn als weiteres Auto), sondern als
    // Feld zw am ersten Punkt: { i, f, p: Kennung des Vorbilds }. Ein neuer Info-Screen malt daraus den Schatten (mpiHolen).
    const zw = alle.filter((m) => m && m.zwilling).slice(0, 4)
      .map((m) => ({ i: m.index, f: Math.round((m.phase || 0) * 1000) / 1000, p: String(m.onlineId || '').slice(0, 60) }));
    return marken.slice(0, 8)
      .map((m, k) => {
        const o = { i: m.index, f: Math.round((m.phase || 0) * 1000) / 1000,
                    c: m.farbe || '#ffffff',
                    k: String(m.rolle === 'player' ? (mp.name || m.kuerzel || '') : (m.kuerzel || ''))
                         .slice(0, 3),
                    g: (m.rolle === 'ghost' || m.rolle === 'online') ? 1 : 0 };
        if (m.w) o.w = m.w;
        // v1.9.32: nur weitergereicht (o: 1, faehrt nicht hier), und Runden/Zeiten der eigenen NPCs (97f-online-npcs.js).
        if (m.fern) { o.o = 1; if (zw.length) o.p = String(m.onlineId || '').slice(0, 60); }
        if (k === 0 && zw.length) o.zw = zw;
        if (m.nRunden) { o.n = m.nRunden; o.l = m.nLetzte || 0; o.b = m.nBeste || 0; }
        return o;
      });
  }

  function mpStreckenCode() {
    try {
      const tiles = currentTrackTiles;
      return (tiles && tiles.length > 1 && typeof trackToCode === 'function') ? trackToCode(tiles) : '';
    } catch (e) { return ''; }
  }

  function mpPosBerichten() {
    // v1.8.130/v1.8.175: in der virtuellen Fahrt (oder echt, wenn auf derselben Strecke jemand virtuell faehrt) auch ohne
    // Zuschauer, im Takt von mgSendeMs (97d-wlan-geister.js). In-Flight-Sperre verhindert Request-Stau bei 50-ms-LAN-Takt.
    const geist = typeof mgSendenSoll === 'function' && mgSendenSoll();
    if (!mp.an || (mp.zuschauer <= 0 && !geist)) return;
    const takt = geist ? mgSendeMs() : MP_POS_RENNEN_MS;
    if (mp.posSendet && Date.now() - (mp.posAt || 0) < 2000) return;
    if (geist ? Date.now() - mp.posAt < Math.max(0, takt - 10)
      : (mpImRennen() && Date.now() - mp.posAt < MP_POS_RENNEN_MS - 40)) return;
    mp.posAt = Date.now();
    mp.posSendet = true;
    fetch(mpUrl('/mp/report'), {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: mp.id, pos: mpPositionen(), strecke: mpStreckenCode() }),
    }).catch(() => { /* naechster Takt */ }).finally(() => { mp.posSendet = false; });
  }

  function mpPosTakt() {
    // v1.8.130: mit eigener Probe fuer die Mitspieler-Autos eigener Takt (virtuell 250 ms, echt 500 ms); ohne sie
    // wie bisher nur mit Zuschauer und MP_POS_MS.
    const geist = typeof mgSendenSoll === 'function' && mgSendenSoll();
    const soll = mp.an && (mp.zuschauer > 0 || geist);
    const ms = geist ? mgSendeMs() : MP_POS_MS;
    if (mp.posTimer !== null && (!soll || (mp.posTaktMs || MP_POS_MS) !== ms)) { clearInterval(mp.posTimer); mp.posTimer = null; }
    if (soll && mp.posTimer === null) { mp.posTaktMs = ms; mp.posTimer = setInterval(mpPosBerichten, ms); }
  }

  // Aus playerLapCrossed gerufen. Eine Runde ist der Moment, in dem sich die Rangliste
  // wirklich aendert - alles andere ist Lebenszeichen.
  function mpRundeGefahren() {
    if (mp.an) mpBerichten();
  }

  // ---- GEMEINSAMER START (v0.8.42) ----------------------------------------------------
  // BESTELLT: "Im Multiplayer muss das Wetter fuer das eingestellte Rennen bei anderen
  // Spielern synchronisiert sein. Ausserdem muss die Ampel ueberall gleichzeitig kommen."
  // Uhrabgleich: jede Abfrage liefert die Host-Uhr (zeitMs); Versatz = zeitMs - Mitte der
  // Anfrage. Genommen wird die Probe mit dem kuerzesten Hin- und Rueckweg der letzten acht,
  // Wege ueber 300 ms zaehlen nicht.
  const MP_VORLAUF_MS = 12000;
  mp.proben = []; mp.offset = 0; mp.rennenId = null; mp.frageUmgehen = false;
  function mpUhrProbe(t0, t1, zeitMs) {
    if (!Number.isFinite(zeitMs)) return;
    const weg = t1 - t0;
    if (weg < 0 || weg > 300) return;
    mp.proben.push({ weg, off: zeitMs - (t0 + t1) / 2 });
    if (mp.proben.length > 8) mp.proben.shift();
    mp.offset = mp.proben.reduce((a, x) => (x.weg < a.weg ? x : a)).off;
  }
  // Ein neuer Plan vom Host: uebernehmen, wenn Gruen noch bevorsteht.
  //
  // Erkannt wird ein Rennen an HOST-KENNUNG + Nummer (v0.9.2): die Nummer beginnt nach einem
  // Neustart des Hosts wieder bei 1, und ohne die Kennung (`boot`) hielte ein Telefon das neue
  // Rennen fuer ein schon gefahrenes und liesse es still aus. Die Bereitschaftsphase hat noch
  // keine Startzeit und wird hier nicht genommen (alte Hosts kennen keine `phase`).
  // ---- FEINABGLEICH IM VORLAUF (v0.9.32) ---------------------------------------------
  // Nach der Startankuendigung bleiben zwoelf Sekunden. In denen misst jedes Telefon die
  // Host-Uhr acht Mal im Abstand von 300 ms nach (kuerzester Weg gewinnt, siehe mpUhrProbe)
  // und verschiebt die laufende Ampel um die Abweichung - solange noch keine Lampe brennt.
  mp.startHost = null;
  async function mpStartFeinabgleich(lokal) {
    const startHost = lokal + mp.offset;          // dieselbe Startzeit in Host-Uhr
    let benutzt = lokal;
    for (let i = 0; i < 8; i++) {
      await new Promise((ok) => setTimeout(ok, 300));
      if (!mp.an || raceState !== 'countdown') return;
      try {
        const t0 = Date.now();
        const r = await fetch(mpUrl('/mp/state'), { cache: 'no-store' });
        const t1 = Date.now();
        const d = await r.json();
        mpUhrProbe(t0, t1, d.zeitMs);
      } catch (e) { /* naechste Probe */ }
      const neu = startHost - mp.offset;
      const delta = neu - benutzt;
      if (Math.abs(delta) >= 8 && typeof ampelVerschieben === 'function' && ampelVerschieben(delta)) {
        log('Mehrspieler: Ampel um ' + Math.round(delta) + ' ms nachgestellt (Uhrabgleich).', 'info');
        benutzt = neu;
      }
    }
  }
  // ---- RENNENDE FUER ALLE (v0.9.32) ------------------------------------------------
  // GEMELDET: "Wenn bei 2 Autos, Rundenrennen ueber 10 Runden, eines die 10 hat und das andere
  // ueber Start/Ziel faehrt, sollte das Rennende getriggert werden." Jedes Telefon zaehlt nur
  // seine eigenen Autos; die Runden der anderen stehen in der Rangliste des Hosts. Hat dort
  // jemand das Ziel, gilt hier "letzte Runde" - die naechste Ueberfahrt beendet das Rennen.
  function mpZielPruefen(d) {
    if (!mp.an || !mp.rennenId || raceState !== 'racing' || raceMode !== 'laps') return;
    const andere = ((d && d.fahrer) || []).filter((f) => f.id && f.id !== mp.id && mpAktiv(f));
    const fertig = andere.find((f) => (f.laps || 0) >= raceLimit);
    if (!fertig) return;
    raceState = 'finishing';
    if ($('race-status')) $('race-status').textContent = t('Ein Mitspieler ist im Ziel, laufende Runde zählt noch');
    showHudToast(t('Letzte Runde') + ' · ' + (fertig.name || ''));
  }
  // "Genauso sollte ich das Rennen fuer alle beenden koennen." Der Host kennt keine eigene
  // Ende-Phase; eine Bereitschaftsrunde mit plan.ende traegt die Nachricht aber ohne neue
  // APK zu allen Telefonen, und nach vier Sekunden wird sie wieder abgeraeumt.
  async function mpRennenBeendenFuerAlle() {
    if (!mp.an) { mpSay(t('Erst mitmachen'), true); return; }
    try {
      await fetch(mpUrl('/mp/race'), { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: { ende: true, von: mp.name || '' }, phase: 'bereit', initiator: mp.id }) });
      if (typeof kRennenLaeuft === 'function' && kRennenLaeuft()) requestRaceStop();
      showHudToast(t('Rennen für alle beendet'));
      setTimeout(() => { fetch(mpUrl('/mp/race/cancel'), { method: 'POST', cache: 'no-store' }).catch(() => {}); }, 4000);
    } catch (e) { mpSay(t('kein Kontakt zum Host') + ': ' + e.message, true); }
  }
  mp.endeGesehen = null;
  function mpEndePruefen(d) {
    const r = d && d.rennen;
    if (!r || r.phase !== 'bereit' || !r.plan || !r.plan.ende) return;
    const schl = (d.boot || '') + ':' + r.id;
    if (mp.endeGesehen === schl) return;
    mp.endeGesehen = schl;
    if (r.initiator === mp.id) return;
    if (typeof kRennenLaeuft === 'function' && kRennenLaeuft()) {
      requestRaceStop();
      showHudToast(t('Rennen für alle beendet') + (r.plan.von ? ' (' + r.plan.von + ')' : ''));
    }
  }
  // v1.8.257: Im WLAN-Mehrspieler bei bereits laufendem Rennen "Rennen beitreten" statt "Rennen fuer alle starten".
  function mpKannLaufendemBeitreten(d) {
    d = d || mpLetzterStand;
    if (!mp.an || !d || !d.rennen) return false;
    const r = d.rennen;
    if (!r.id || !r.startAt || !r.plan || r.plan.ende) return false;
    if (r.phase && r.phase !== 'start') return false;
    const schl = (d.boot || '') + ':' + r.id;
    if (mp.rennenId === schl && (typeof kRennenLaeuft === 'function' && kRennenLaeuft())) return false;
    const lokal = r.startAt - mp.offset;
    if (lokal >= Date.now() + 500) return false;
    if (r.plan.modus === 'time' && Number(r.plan.limit) > 0 && Date.now() >= lokal + Number(r.plan.limit) * 60000) return false;
    if (r.plan.modus === 'laps' && Number(r.plan.limit) > 0) {
      const aktive = (d.fahrer || []).filter((f) => f && f.id && mpAktiv(f));
      if (aktive.length && aktive.every((f) => (f.laps || 0) >= Number(r.plan.limit))) return false;
    }
    return true;
  }
  function mpStartKnopfAktualisieren(d) {
    const btn = $('mp-rennen-alle');
    if (!btn) return;
    const beitreten = mpKannLaufendemBeitreten(d);
    const html = (beitreten ? t('Rennen beitreten') : t('Rennen für alle starten'))
      + ' <span class="wip-tag">' + t('experimentell') + '</span>';
    if (btn._mpHtml !== html) {
      btn._mpHtml = html;
      btn.innerHTML = html;
    }
  }
  function mpLaufendemRennenBeitreten() {
    const d = mpLetzterStand;
    if (!mpKannLaufendemBeitreten(d)) return false;
    const r = d.rennen;
    mp.rennenId = (d.boot || '') + ':' + r.id;
    mpRennenUebernehmen(r.plan, Date.now(), { nachstieg: true });
    mpStartKnopfAktualisieren(d);
    return true;
  }
  function mpRennenPruefen(r, boot) {
    if (!r || !r.id || !r.startAt || !r.plan) return false;
    if (r.phase && r.phase !== 'start') return false;
    const schl = (boot || '') + ':' + r.id;
    if (schl === mp.rennenId) return false;
    const lokal = r.startAt - mp.offset;
    // Erst pruefen, dann merken: Wer zu spaet (oder mit falsch geeichter Uhr) kommt,
    // darf den Renn-ID nicht verbrauchen, sonst wuerde der naechste Poll denselben Plan
    // nicht mehr annehmen und das Rennen startete fuer ihn nie. So kann eine verpasste
    // Probe (gedrosselter Tab, langsames WLAN, Uhrversatz) beim naechsten Poll nachziehen.
    if (lokal < Date.now() + 500) return false;          // schon vorbei oder zu knapp
    mp.rennenId = schl;
    mpRennenUebernehmen(r.plan, lokal);
    return true;
  }
  function mpRennenUebernehmen(plan, lokal, opts) {
    const nachstieg = !!(opts && opts.nachstieg);
    if (typeof challengeLaeuft === 'function' && challengeLaeuft()) challengeAbbrechen();
    if (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing') requestRaceStop();
    chSetzen('race-mode', plan.modus);
    // v1.8.175: Training ist immer ohne Limit (0), auch wenn ein alter Host einen Zahlenwert schickt.
    chSetzen('race-limit', plan.modus === 'practice' ? 0 : plan.limit);   // nach dem Modus: der setzt die Laenge zurueck
    chSetzen('race-wx-start', plan.wx);
    chSetzen('race-wx-change', !!plan.wxChange);
    chSetzen('race-flying', !!plan.fliegend);
    chSetzen('race-pit-required', String(plan.pit || 0));
    if (plan.tank) chSetzen('race-fuel-start', plan.tank);
    if (plan.autoGelb) chSetzen('race-auto-gelb', plan.autoGelb);
    if (plan.meister && typeof meisterMpUebernehmen === 'function') meisterMpUebernehmen(plan);
    // BESTELLT: "der Host kann die Renneinstellungen (Tempo, Handling, Beschleunigung,
    // Schaden, Reifenverschleiss) auf alle erzwingen, wie es die Arcade/Pro-Presets bei den
    // Challenges tun." Der Host schickt `preset` (Arcade/Pro ...) im Plan; die Mitglieder
    // wenden ihn an. Controller-Optionen, Tastenbelegung, Empfindlichkeit, Rumble und Sound
    // bleiben unberuehrt - der Preset betrifft nur die Abstimmung des Autos.
    if (plan.preset && typeof applyPreset === 'function') {
      try { applyPreset(plan.preset); } catch (e) { /* ohne Preset bleibt die eigene */ }
    }
    mp.umg = (plan && plan.umg && typeof plan.umg === 'object') ? plan.umg : null;
    showTab('race');
    startRaceCountdown(nachstieg ? Date.now() : lokal, plan);
    if (!nachstieg) mpStartFeinabgleich(lokal);
    showHudToast(nachstieg ? t('Laufendem Rennen beigetreten') : t('Rennen für alle: Ampel kommt gleich'));
    log('Mehrspieler: ' + (nachstieg ? 'laufendem Rennen beigetreten.' : ('gemeinsamer Start in ' + Math.round((lokal - Date.now()) / 100) / 10 + ' s.')), 'info');
  }
  // Fehler sichtbar machen, wo man gerade ist: die Statuszeile steht nur im Mehrspieler-Reiter.
  function mpFehler(text) {
    mpSay(text, true);
    if (typeof showHudToast === 'function') showHudToast(text);
  }
  // EIN Plan (v0.9.2): vorher wurde er beim Ankuendigen und beim Start je neu gewuerfelt - dann
  // stimmten Wetter und Wind nicht mit dem angekuendigten Plan ueberein.
  function mpPlanBauen() {
    const w = Math.random() * 2 * Math.PI;
    const plan = { modus: raceMode, limit: raceMode === 'practice' ? 0 : raceLimit, wx: raceWxStart, wxChange: raceWxChange,
                   fliegend: raceFlying, pit: racePitRequired, tank: raceFuelStartL,
                   wetterPlan: wetterPlanBauen(), wind: { x: Math.cos(w), y: Math.sin(w) },
                   ampelVerzog: 1000 + Math.random() * 2000 };
    // v1.3.88 ZUFALLSEVENTS: das startende Telefon wuerfelt den Plan (Zeitpunkte, Art, Ort-Zufallszahlen,
    // Ziel eines Tank-Lecks) und schickt ihn mit wie den Wetterplan; die anderen wuerfeln nicht selbst
    // (startRaceCountdown -> zevRennStart(plan)). null = aus, auch wenn ein Mitspieler sie an hat.
    plan.zev = typeof zevPlanFuerMp === 'function' ? zevPlanFuerMp() : null;
    // v1.4.33: die automatische Gelbe Flagge gilt fuer alle wie beim startenden Telefon.
    plan.autoGelb = typeof autoGelbModus === 'function' ? autoGelbModus() : 'aus';
    // BESTELLT: "der Host erzwingt die Renneinstellungen auf allen." Wenn der Schalter an ist,
    // schickt der Host seine eigene aktive Abstimmung (Arcade/Pro/...) als `preset` mit; die
    // Mitglieder wenden sie beim Uebernehmen an (mpRennenUebernehmen).
    if ($('mp-force-preset') && $('mp-force-preset').checked
        && typeof window.__presetActive === 'function') {
      const p = window.__presetActive();
      if (p) plan.preset = p;
    }
    // Meisterschaft (73-meisterschaft.js): Event, Strecke und Zwischenstand fuer die anderen,
    // und ein erzwungenes Fahrgefuehl, wenn der Leiter eins gewaehlt hat.
    if (typeof meisterMpInfo === 'function') {
      const m = meisterMpInfo();
      if (m) {
        plan.meister = m;
        const p = meisterMpPreset();
        if (p) plan.preset = p;
      }
    }
    if (typeof vfMpUmgAktuell === 'function') {
      plan.umg = vfMpUmgAktuell(!!(typeof vfFreiWahl === 'function' && vfFreiWahl()));
    }
    return plan;
  }
  async function mpRennenFuerAlle() {
    if (!mp.an) { mpFehler(t('Erst mitmachen, dann für alle starten.')); return; }
    const plan = mpPlanBauen();
    mp.planBereit = plan;
    try {
      const t0 = Date.now();
      // BEREIT-GATE (v0.8.126): zuerst nur den Bereitschaftsschirm ankündigen (phase
      // 'bereit'). Die Startzeit setzt der Host erst mit phase 'start', wenn alle anderen
      // bereit sind.
      const r = await fetch(mpUrl('/mp/race'), { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, phase: 'bereit', initiator: mp.id }) });
      const t1 = Date.now();
      if (r.status === 404 || r.status === 501) throw new Error(t('Der Host kennt das noch nicht, Host bzw. APK aktualisieren'));
      const d = await r.json();
      if (!d.ok) throw new Error(d.fehler || 'abgelehnt');
      mpUhrProbe(t0, t1, d.zeitMs);
      // Ein Host ohne Bereitschaftsrunde (aelter als v0.8.126) startet sofort und schickt die
      // Startzeit gleich mit: dann wie frueher direkt uebernehmen.
      if (d.startAt) { mpRennenPruefen({ id: d.id, startAt: d.startAt, plan }, mpBoot()); return; }
      mpSay(t('Rennen für alle: alle bereit machen, dann startet der Host.'));
      mpHolen();                                         // Schirm sofort zeigen
    } catch (e) {
      mpFehler(t('Start für alle fehlgeschlagen') + ': ' + e.message);
    }
  }
  function mpBoot() { return mpLetzterStand && mpLetzterStand.boot; }
  // Wer zaehlt bei "alle bereit": nur, wer sich in den letzten 15 s gemeldet hat (dieselbe
  // Grenze wie in beiden Hosts). Abgemeldete, schlafende oder abgestuerzte Telefone blockierten
  // sonst den Start fuer immer - sie blieben in der Fahrerliste stehen.
  const MP_AKTIV_S = 15;
  function mpAktiv(f) { return !(f && Number.isFinite(f.alter) && f.alter > MP_AKTIV_S); }
  // ---- BEREITSCHAFTSSCHIRM (v0.8.126) -----------------------------------------------
  // Der Schirm wird aus dem /mp/state-Abruf gespeist (mpBereitSchirm). Jeder tippt
  // "Bereit" (POST /mp/ready); der Initiator sieht "Start", sobald alle anderen bereit sind.
  function mpBereitEsc(x) {
    return String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }
  function mpBereitSchirm(d) {
    const screen = $('mp-ready-screen');
    if (!screen) return;
    const rennen = d && d.rennen ? d.rennen : {};
    if (rennen.phase !== 'bereit' || (rennen.plan && rennen.plan.ende)) { screen.hidden = true; return; }
    const initiator = rennen.initiator;
    const bereitListe = Array.isArray(rennen.bereit) ? rennen.bereit : [];
    const leute = ((d && d.fahrer) || []).filter(mpAktiv);
    const istInitiator = mp.id === initiator;
    const andere = leute.filter((f) => f.id && f.id !== initiator);
    // Meisterschaft: Event und Stand des Leiters; nach dem letzten Event nur der Endstand.
    const ms = $('mp-ready-meister');
    const msHtml = (typeof meisterMpBereitHtml === 'function') ? meisterMpBereitHtml(rennen.plan) : '';
    if (ms) { if (ms.innerHTML !== msHtml) ms.innerHTML = msHtml; ms.hidden = !msHtml; }
    const msEnde = !!(rennen.plan && rennen.plan.meister && rennen.plan.meister.fertig);
    const alleBereit = andere.every((f) => bereitListe.indexOf(f.id) >= 0);
    const host = $('mp-ready-liste');
    if (host) {
      host.innerHTML = leute.map((f) => {
        const bereit = f.id === initiator || bereitListe.indexOf(f.id) >= 0;
        const eigen = f.id === mp.id;
        return '<div class="mp-ready-zeile' + (bereit ? ' bereit' : '') + '">'
          + '<span class="mp-ready-name">' + mpBereitEsc(f.name || f.id) + (eigen ? ' (' + t('du') + ')' : '')
          + (f.id === initiator ? ' · ' + t('startet') : '') + '</span>'
          + '<span class="mp-ready-status">' + (bereit ? '\u2713 ' + t('bereit') : t('wartet …'))
          + '</span></div>';
      }).join('');
    }
    const info = $('mp-ready-info');
    if (info) {
      info.textContent = istInitiator
        ? (alleBereit ? t('Alle bereit, du kannst starten.') : t('Warte, bis alle anderen bereit sind.'))
        : (bereitListe.indexOf(mp.id) >= 0 ? t('Du bist bereit. Warte, bis gestartet wird.')
           : t('Tippe auf „Bereit“, sobald du soweit bist.'));
    }
    // v0.9.42 BESTELLT: Ladeanimation, solange auf die anderen Handys gewartet wird - beim
    // Starter, bis alle bereit sind, bei den anderen, bis gestartet wird (59-lade.js).
    if (typeof ladeAnimationSetzen === 'function') {
      ladeAnimationSetzen($('mp-ready-lade'), istInitiator ? !alleBereit : bereitListe.indexOf(mp.id) >= 0);
    }
    if ($('mp-ready-bereit')) $('mp-ready-bereit').hidden = msEnde || istInitiator || bereitListe.indexOf(mp.id) >= 0;
    if ($('mp-ready-start')) {
      $('mp-ready-start').hidden = msEnde || !istInitiator;
      $('mp-ready-start').disabled = !alleBereit;
    }
    if ($('mp-ready-abbrechen')) $('mp-ready-abbrechen').hidden = !istInitiator;
    if (screen.hidden) {
      screen.hidden = false;
      if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavIndex = 0; menuNavGezeigt = true; menuNavRender(); }
    }
  }
  async function mpBereitMelden() {
    if (!mp.an) return;
    try {
      await fetch(mpUrl('/mp/ready'), { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: mp.id }) });
    } catch (e) { /* der naechste Abruf zeigt es */ }
    mpHolen();
  }
  async function mpBereitStarten() {
    if (!mp.an) return;
    // Derselbe Plan wie angekuendigt; nach einem Neuladen kennt ihn nur der Host (plan: null).
    const plan = mp.planBereit || null;
    try {
      const t0 = Date.now();
      const r = await fetch(mpUrl('/mp/race'), { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, phase: 'start', initiator: mp.id, vorlaufMs: MP_VORLAUF_MS }) });
      const t1 = Date.now();
      if (r.status === 404 || r.status === 501) throw new Error(t('Der Host kennt das noch nicht, Host bzw. APK aktualisieren'));
      const d = await r.json();
      if (!d.ok) throw new Error(d.fehler || 'abgelehnt');
      mpUhrProbe(t0, t1, d.zeitMs);
      mpRennenPruefen({ id: d.id, startAt: d.startAt, plan: d.plan || plan, phase: 'start' }, mpBoot());
      $('mp-ready-screen').hidden = true;
      mp.planBereit = null;
    } catch (e) {
      mpFehler(t('Start für alle fehlgeschlagen') + ': ' + e.message);
    }
  }
  // Nur die Bereitschaftsrunde beenden (v0.9.2). Vorher rief das /mp/reset - und loeschte
  // damit Fahrerliste und Wertung aller Mitspieler.
  async function mpBereitAbbrechen() {
    try {
      await fetch(mpUrl('/mp/race/cancel'), { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: mp.id }) });
    } catch (e) { /* der naechste Abruf zeigt es */ }
    mp.planBereit = null;
    $('mp-ready-screen').hidden = true;
  }
  // Aus toggleRace (70-race.js): im Mehrspieler erst fragen. true = Dialog offen.
  function mpRennenFrage() {
    if (!mp.an || mp.frageUmgehen) return false;
    // v0.9.45 GEMELDET: "Nach Multiplayer-Rennen ein Einspielerrennen starten ist komisch:
    // obwohl ich MP beendet habe, werde ich gefragt, ob ich das Rennen fuer alle starten will."
    // Gefragt wird nur noch, wenn wirklich ANDERE da sind: aktive Fahrer ausser mir in der
    // letzten Rangliste des Hosts. Allein im Raum (oder ohne Kontakt) startet es einfach.
    const andere = ((mpLetzterStand && mpLetzterStand.fahrer) || [])
      .filter((f) => f && f.id && f.id !== mp.id && mpAktiv(f));
    if (!andere.length) return false;
    if (mpKannLaufendemBeitreten(mpLetzterStand)) {
      konsoleFrage(t('Mehrspieler-Rennen'),
        t('Im Raum läuft bereits ein Rennen. Dem laufenden Rennen beitreten oder nur für dich fahren?'),
        [[t('Rennen beitreten'), () => mpLaufendemRennenBeitreten()],
         [t('Nur ich'), () => { mp.frageUmgehen = true; try { toggleRace(); } finally { mp.frageUmgehen = false; } }],
         [t('Abbrechen'), null]], true);
      return true;
    }
    konsoleFrage(t('Mehrspieler-Rennen'),
      t('Für alle zugleich starten (gemeinsame Ampel, gleiches Wetter) oder nur für dich?'),
      [[t('Für alle'), () => mpRennenFuerAlle()],
       [t('Nur ich'), () => { mp.frageUmgehen = true; try { toggleRace(); } finally { mp.frageUmgehen = false; } }],
       [t('Abbrechen'), null]], true);
    return true;
  }

  async function mpHolen(sofort) {
    if (!mp.an) return;
    // v1.8.130: faehrt man virtuell und ein anderer auf derselben Strecke schickt Proben, alle MG_POLL_MS (auch im
    // Rennen); dann auch keine zweite Abfrage, solange die vorige noch unterwegs ist.
    const schnell = typeof mgPollMs === 'function' && mgPollMs() > 0;
    if (sofort !== true && schnell && mp.holt && Date.now() - mp.abrufAt < 4000) return;
    if (sofort !== true && !schnell && mpImRennen() && Date.now() - mp.abrufAt < MP_POLL_RENNEN_MS - 100) return;
    mp.abrufAt = Date.now();
    mp.holt = true;
    // Lebenszeichen, wenn lange kein Rundenschluss war: ohne das wird die eigene Zeile im
    // Ueberblicksschirm nach zehn Sekunden blass, obwohl man faehrt.
    if (Date.now() - mp.letzterBericht > MP_HEARTBEAT_MS) mpBerichten();
    try {
      const t0 = Date.now();
      const r = await fetch(mpUrl('/mp/state'), { cache: 'no-store' });
      // v0.9.32: die Rueckkehr ZAEHLT HIER, beim Eintreffen der Antwort - nicht nach dem
      // Einlesen. Vorher lag die Mitte der Anfrage um die Lesezeit zu spaet, der Versatz war
      // zu klein, und das andere Telefon startete nach dem Host (GEMELDET: ~200 ms).
      const t1 = Date.now();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      mpUhrProbe(t0, t1, d.zeitMs);
      mpRennenPruefen(d.rennen, d.boot);
      mp.zuschauer = d.zuschauer || 0;
      mpLetzterStand = d;
      if (typeof mgAufnehmen === 'function') mgAufnehmen(d);
      mpPosTakt();
      mpPollTakt();
      mpZeichnen(d);
      mpStartKnopfAktualisieren(d);
      mpEndePruefen(d);
      if (typeof autoGelbMpPruefen === 'function') autoGelbMpPruefen(d);
      mpZielPruefen(d);
      mpBereitSchirm(d);
      mpSay(t('verbunden') + ', ' + (d.fahrer || []).length + ' '
            + t('Fahrer'));
    } catch (e) {
      mpSay(t('kein Kontakt zum Host') + ': ' + e.message, true);
    } finally { mp.holt = false; }
  }
  // v1.8.130: den Abruftakt anpassen (schnell nur mit Mitspieler-Autos, sonst MP_POLL_MS). Legt nie selbst einen
  // Takt an, nur mpJoin; so bleibt nach einem Selbsttest mit mp.an kein Zeitgeber zurueck.
  function mpPollTakt() {
    if (!mp.an || mp.timer === null) return;
    const ms = (typeof mgPollMs === 'function' && mgPollMs()) || MP_POLL_MS;
    if ((mp.pollMs || MP_POLL_MS) === ms) return;
    clearInterval(mp.timer);
    mp.pollMs = ms;
    mp.timer = setInterval(mpHolen, ms);
  }

  function mpZeichnen(d) {
    const host = $('mp-rows');
    if (!host) return;
    const leute = d.fahrer || [];
    // Beitritt/Abschied (BESTELLT): wenn ein ANDERER Fahrer dazukommt oder geht, hoeren die
    // schon dabei einen leisen Zwei-Ton. Der erste Abruf setzt nur den Grundstock, damit
    // nicht beim Anmelden gleich der ganze Raum tutet.
    mpSpielerWechsel(leute);
    if (mpImRennen()) return;        // v0.9.41: Tabelle erst nach dem Rennen (siehe MP_POLL_RENNEN_MS)
    if (!leute.length) {
      host.innerHTML = '<tr><td colspan="5" class="muted">' + t('keine Daten') + '</td></tr>';
      return;
    }
    const zeit = (x) => (x === null || x === undefined) ? '&ndash;' : x.toFixed(2) + 's';
    host.innerHTML = leute.map((f, i) =>
      '<tr' + (f.id === mp.id ? ' style="color:var(--good)"' : '') + '>'
      + '<td>' + (i + 1) + '</td><td>' + String(f.name).replace(/</g, '&lt;') + '</td>'
      + '<td>' + f.laps + '</td><td>' + zeit(f.letzte) + '</td><td>' + zeit(f.beste)
      + '</td></tr>').join('');
  }

  // BESTELLT: "im Cockpit die Mehrspieler-Rangliste zeigen". Das Cockpit (70-race.js,
  // ovDaten/ovScreenRender) kann keinen direkten Zugriff auf das `d` des letzten Abrufs
  // haben - hier liegt es als letzter Stand, und nur wenn man mehrspielt.
  let mpLetzterStand = null;
  function mpStand() { return mp.an ? mpLetzterStand : null; }

  // Wer neu in der Fahrerliste steht (nicht man selbst) und wer verschwunden ist. Der eigene
  // Beitritt/Abschied soll nicht tueten - man weiss ja selbst, dass man kommt oder geht.
  function mpSpielerWechsel(leute) {
    const jetzt = new Set(leute.map((f) => f.id).filter(Boolean));
    if (mp.bekannt === null) { mp.bekannt = jetzt; return; }
    let join = false, leave = false;
    jetzt.forEach((id) => { if (!mp.bekannt.has(id) && id !== mp.id) join = true; });
    mp.bekannt.forEach((id) => { if (!jetzt.has(id) && id !== mp.id) leave = true; });
    mp.bekannt = jetzt;
    if (join && typeof spielerWechselTon === 'function') spielerWechselTon(true);
    if (leave && typeof spielerWechselTon === 'function') spielerWechselTon(false);
  }

  function mpJoin() {
    mp.host = ($('mp-host') || { value: '' }).value.trim();
    mp.name = ($('mp-name') || { value: '' }).value.trim();
    if (!mp.host) { mpSay(t('Ohne Host-Adresse geht es nicht.'), true); return; }
    mpSpeichern();
    mp.an = true;
    mp.bekannt = null;
    if (mp.timer === null) { mp.pollMs = MP_POLL_MS; mp.timer = setInterval(mpHolen, MP_POLL_MS); }
    mpBerichten();
    mpHolen();
    log('Mehrspieler: bei ' + mp.host + ' angemeldet als "' + (mp.name || 'ohne Namen')
        + '".', 'info');
    mpStatusMelden();
  }

  function mpLeave() {
    // Beim Host abmelden (v0.9.2), sonst stand man noch in der Fahrerliste und blockierte eine
    // Bereitschaftsrunde. Aeltere Hosts kennen /mp/leave nicht - dann zaehlt die 15-s-Grenze.
    if (mp.an && mp.host) {
      fetch(mpUrl('/mp/leave'), { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ id: mp.id }) }).catch(() => {});
    }
    if ($('mp-ready-screen')) $('mp-ready-screen').hidden = true;
    mp.planBereit = null;
    mp.an = false;
    mp.bekannt = null;
    mp.umg = null;
    mpStartKnopfAktualisieren(null);
    if (typeof mgZuruecksetzen === 'function') mgZuruecksetzen();
    mpPosTakt();
    if (mp.timer !== null) { clearInterval(mp.timer); mp.timer = null; }
    // v1.8.276: Laufendes Mehrspieler-Rennen beim Verlassen sauber beenden, damit kein haengendes "Zurueck ins Rennen" bleibt.
    try { if (typeof vfAktiv === 'function' && vfAktiv() && typeof virtuellBeenden === 'function') virtuellBeenden(); } catch (e) { /* egal */ }
    try { if (typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'countdown' || raceState === 'finishing') && typeof requestRaceStop === 'function') requestRaceStop(); } catch (e) { /* egal */ }
    mpSay(t('nicht verbunden'));
    log('Mehrspieler verlassen.', 'info');
    mpStatusMelden();
    if (typeof konsoleFahrenZeichnen === 'function') { try { konsoleFahrenZeichnen(); } catch (e) { /* egal */ } }
  }

  // ============================== INFO-SCREEN ==============================
  //
  // BESTELLT: "Ich will ein Geraet sich einloggen lassen, das rein als Info-Screen fungiert
  // (Streckenscreen, ohne eigenes Auto; zB ein Tablet)."
  //
  // Ein Info-Screen MELDET NICHTS als Fahrer. Er fragt /mp/state?zuschauer=<id> ab; damit
  // weiss der Host, dass jemand zusieht, und die Fahrer schicken ihre Kartenpunkte mit. Die
  // Strecke kommt als Kurzcode (trackToCode) vom Fahrer, der zuletzt eine gemeldet hat.
  //
  // ZWISCHEN DEN BERICHTEN WIRD WEITERGERECHNET: drei Berichte je Sekunde sind fuer eine Karte
  // zu wenig, ein Punkt, der springt, liest sich als Stottern. Aus den letzten zwei Berichten
  // je Auto folgt ein Tempo in Kacheln je Sekunde, und damit laeuft der Punkt bis zu 0,8 s
  // weiter. Bleiben Berichte laenger aus, bleibt er stehen - das ist ehrlicher als Raten.
  //
  // KEIN BLUETOOTH NOETIG, also auch kein secure context: ein Tablet oeffnet einfach
  // http://<Host>:8080/?info im Browser.
  const MPI_POLL_MS = 400;
  const mpi = { an: false, host: '', id: 'z' + Math.random().toString(36).slice(2, 10),
                timer: null, rahmen: null, daten: null, empfangen: 0,
                schluessel: null, geo: null, spur: new Map(), n: 0 };

  function mpiHolen() {
    if (!mpi.an) return;
    fetch(mpBasis(mpi.host) + '/mp/state?zuschauer=' + encodeURIComponent(mpi.id),
          { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((d) => { mpiAufnehmen(d); })
      .catch((e) => {
        if ($('mpi-status')) $('mpi-status').textContent = t('kein Kontakt zum Host') + ': ' + e.message;
      });
  }

  function mpiAufnehmen(d) {
    const jetzt = performance.now();
    mpi.daten = d;
    mpi.empfangen = jetzt;
    // Strecke nur neu zeichnen, wenn sie sich aendert.
    const code = d.strecke || '';
    if (code !== mpi.schluessel) {
      mpi.schluessel = code;
      mpi.geo = null;
      const host = $('mpi-karte');
      let tiles = null;
      try {
        const gelesen = code && typeof codeToTrack === 'function' ? codeToTrack(code) : null;
        tiles = gelesen ? gelesen.tiles : null;
      } catch (e) { tiles = null; }
      if (host) {
        if (tiles && tiles.length > 1) {
          const r = renderTrackPreview(tiles, null, { detailed: true, cars: [] });
          host.innerHTML = r.html;
          mpi.geo = r.geo || null;
          mpi.n = tiles.length;
        } else {
          host.innerHTML = '<p class="mpi-leer">' + t('Noch keine Strecke gemeldet.') + '</p>';
          mpi.n = 0;
        }
      }
    }
    // Stuetzpunkte je Auto: Ort (Kachel + Anteil) zu dem Zeitpunkt, an dem er gemeldet wurde.
    const gesehen = new Set();
    // v1.8.130: ein Punkt mit Probe (w, Mitspieler-Autos, 97d-wlan-geister.js) von einer ANDEREN Strecke als der
    // gezeigten bleibt weg (virtuelle Fahrt auf einer anderen Strecke: Teil und Anteil passen nicht auf diese Karte).
    const gezeigt = String(code).slice(0, 160);
    (d.fahrer || []).forEach((f) => {
      if (!f.pos || f.posAlter === undefined || f.posAlter > 3) return;
      const t0 = jetzt - f.posAlter * 1000;
      f.pos.forEach((p, k) => {
        if (p && p.w && typeof p.w.c === 'string' && p.w.c !== gezeigt) return;
        const schl = f.id + ':' + k;
        gesehen.add(schl);
        // v1.9.32: der Lokale Zwilling dieses Telefons als Schatten seines Vorbilds (Feld zw, siehe mpPositionen).
        (Array.isArray(p.zw) ? p.zw.slice(0, 4) : []).forEach((z, j) => {
          const zs = schl + ':zw' + j, zOrt = (Number(z && z.i) || 0) + Math.max(0, Math.min(0.999, Number(z && z.f) || 0));
          gesehen.add(zs);
          const zAlt = mpi.spur.get(zs);
          if (!zAlt || t0 > zAlt.t + 50) mpi.spur.set(zs, { ort: zOrt, t: t0, v: 0, c: '#ffffff', k: '', g: 1, zw: String((z && z.p) || '') });
        });
        const ort = (p.i || 0) + Math.max(0, Math.min(0.999, p.f || 0));
        const alt = mpi.spur.get(schl);
        let v = 0;
        if (alt && t0 > alt.t + 50 && mpi.n) {
          let d = ort - alt.ort;
          if (d < -mpi.n / 2) d += mpi.n;          // ueber Start/Ziel
          if (d > mpi.n / 2) d -= mpi.n;
          v = d > 0 ? d / ((t0 - alt.t) / 1000) : 0;
          if (v > 12) v = 0;                         // Sprung (Neustart, Abflug): nicht rechnen
        }
        // Nur ein NEUER Bericht zaehlt (derselbe kann zweimal abgeholt werden). Steht das
        // Auto, ist v = 0, und der Punkt bleibt stehen.
        if (!alt || t0 > alt.t + 50) {
          mpi.spur.set(schl, { ort, t: t0, v, c: p.c, k: p.k, g: p.g, id: p.p ? String(p.p) : (!p.g ? 'mp:' + f.id : '') });
        }
      });
    });
    for (const schl of Array.from(mpi.spur.keys())) if (!gesehen.has(schl)) mpi.spur.delete(schl);
    mpiTabelle(d);
    mpiBild();
  }

  function mpiUhr(sek) {
    if (sek === null || sek === undefined) return '\u2013';
    const m = Math.floor(sek / 60), r = Math.floor(sek % 60);
    return m + ':' + String(r).padStart(2, '0');
  }

  function mpiTabelle(d) {
    const leute = d.fahrer || [];
    const rennen = d.rennen || {};
    if ($('mpi-anzahl')) $('mpi-anzahl').textContent = leute.length;
    if ($('mpi-uhr')) {
      const rest = rennen.restSekunden !== undefined;
      $('mpi-uhr-label').textContent = t(rest ? 'Restzeit' : 'Laufzeit');
      $('mpi-uhr').textContent = mpiUhr(rest ? rennen.restSekunden : rennen.laufzeit);
    }
    if ($('mpi-laenge')) {
      const fuehrend = leute.length ? leute[0].laps : 0;
      $('mpi-laenge').textContent = rennen.laps ? Math.max(0, rennen.laps - fuehrend) + ' / ' + rennen.laps
        : (rennen.minutes ? rennen.minutes + ' min' : t('offen'));
    }
    const zeit = (x) => (x === null || x === undefined) ? '\u2013' : x.toFixed(2) + 's';
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    if ($('mpi-rows')) {
      $('mpi-rows').innerHTML = leute.map((f, i) => {
        const eigen = (f.pos || []).find((p) => !p.g);
        const farbe = eigen && /^#[0-9a-fA-F]{3,8}$/.test(eigen.c) ? eigen.c : '#8b99b4';
        const kl = [];
        if (i === 0 && f.laps > 0) kl.push('fuehrt');
        if (f.alter > 10) kl.push('alt');
        return '<tr class="' + kl.join(' ') + '"><td>' + (i + 1) + '</td><td><span class="mpi-punkt" style="background:'
          + farbe + '"></span>' + esc(f.name) + '</td><td>' + f.laps + '</td><td>' + zeit(f.letzte)
          + '</td><td>' + zeit(f.beste) + '</td></tr>';
      }).join('') || ('<tr><td colspan="5" class="mpi-leer">' + t('Noch kein Fahrer angemeldet.') + '</td></tr>');
    }
    if ($('mpi-status')) {
      $('mpi-status').textContent = mpBasis(mpi.host) + ' \u00b7 ' + t('verbunden');
    }
  }

  // Der Takt ist requestAnimationFrame, dazu ein Bild je Abruf: rAF steht still, wenn der
  // Browser die Seite fuer verdeckt haelt (manche Fernseher, Bildschirmschoner), und dann
  // sollen die Autos wenigstens im Abruftakt weiterlaufen statt einzufrieren.
  function mpiMalen() {
    if (!mpi.an) return;
    mpi.rahmen = requestAnimationFrame(mpiMalen);
    mpiBild();
  }

  function mpiBild() {
    const host = $('mpi-karte');
    const svg = host && host.querySelector('svg');
    if (!svg || !mpi.geo || !mpi.n || typeof karteAutosSetzen !== 'function') return;
    const jetzt = performance.now();
    const marken = [];
    mpi.spur.forEach((s) => {
      const dt = Math.min(0.8, Math.max(0, (jetzt - s.t) / 1000));
      let ort = s.ort + s.v * dt;
      ort = ((ort % mpi.n) + mpi.n) % mpi.n;
      const i = Math.floor(ort);
      marken.push({ index: i, phase: ort - i, farbe: s.c, kuerzel: s.k, quer: 0, onlineId: s.zw || s.id || '', zwilling: !!s.zw });
    });
    // v1.9.32: Schatten in der Farbe seines Vorbilds und unter allen Autos.
    marken.forEach((m) => { const v = m.zwilling ? marken.find((x) => !x.zwilling && x.onlineId === m.onlineId) : null; if (v) m.farbe = v.farbe; });
    marken.sort((a, b) => (b.zwilling ? 1 : 0) - (a.zwilling ? 1 : 0));
    karteAutosSetzen(svg, mpi.geo, marken);
  }

  function mpiStart(host) {
    const h = mpBasis(host || ($('mp-host') ? $('mp-host').value : '') || mp.host);
    if (!h) { mpSay(t('Ohne Host-Adresse geht es nicht.'), true); return false; }
    mpi.host = h;
    mpi.an = true;
    mpi.schluessel = null;
    mpi.spur.clear();
    // Direkt unter <body>: <main> hat z-index 1 und damit einen eigenen Stapel - darin
    // lag die Kopfzeile der App ueber dem Info-Screen, egal welcher z-index hier steht.
    const schirm = $('mp-info');
    if (schirm) {
      if (schirm.parentElement !== document.body) document.body.appendChild(schirm);
      schirm.hidden = false;
    }
    if (mpi.timer === null) mpi.timer = setInterval(mpiHolen, MPI_POLL_MS);
    mpiHolen();
    if (mpi.rahmen === null) mpi.rahmen = requestAnimationFrame(mpiMalen);
    log('Info-Screen: zeigt ' + h + '.', 'info');
    mpStatusMelden();
    return true;
  }

  function mpiStop() {
    mpi.an = false;
    if (mpi.timer !== null) { clearInterval(mpi.timer); mpi.timer = null; }
    if (mpi.rahmen !== null) { cancelAnimationFrame(mpi.rahmen); mpi.rahmen = null; }
    if ($('mp-info')) $('mp-info').hidden = true;
    mpStatusMelden();
  }

  if ($('mp-info-join')) $('mp-info-join').addEventListener('click', () => mpiStart());
  if ($('mpi-zu')) $('mpi-zu').addEventListener('click', mpiStop);

  // /?info in der Adresse: sofort Info-Screen, Host ist die Seite selbst (oder der Wert von
  // info=, wenn einer dasteht). So genuegt auf dem Tablet ein Lesezeichen.
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('info')) {
      const ziel = q.get('info') || (/^https?:$/.test(location.protocol) ? location.origin : '');
      if (ziel) setTimeout(() => mpiStart(ziel), 0);
    }
  } catch (e) { /* ohne URLSearchParams kein Kurzweg */ }

  mpLaden();
  if ($('mp-host')) $('mp-host').value = mp.host;
  if ($('mp-name')) $('mp-name').value = mp.name;
  if ($('mp-join')) $('mp-join').addEventListener('click', mpJoin);
  if ($('mp-leave')) $('mp-leave').addEventListener('click', mpLeave);
  if ($('mp-rennen-alle')) $('mp-rennen-alle').addEventListener('click', () => {
    if (mpKannLaufendemBeitreten()) mpLaufendemRennenBeitreten();
    else mpRennenFuerAlle();
  });
  if ($('mp-rennen-ende')) $('mp-rennen-ende').addEventListener('click', mpRennenBeendenFuerAlle);
  // BEREITSCHAFTSSCHIRM (v0.8.126).
  if ($('mp-ready-bereit')) $('mp-ready-bereit').addEventListener('click', mpBereitMelden);
  if ($('mp-ready-start')) $('mp-ready-start').addEventListener('click', mpBereitStarten);
  if ($('mp-ready-abbrechen')) $('mp-ready-abbrechen').addEventListener('click', mpBereitAbbrechen);

  // ---- DIE ZWEI KOPIERKNOEPFE DER ANLEITUNG ---------------------------------------
  //
  // Der Befehl und die Uebersichtsadresse werden abgetippt, wenn man sie nicht kopieren
  // kann - und beide enthalten Zeichen, die man auf einem Telefon einzeln suchen muss.
  //
  // DIE ADRESSE WIRD ERGAENZT, sobald eine bekannt ist: im Feld steht nach dem ersten
  // Mitmachen der echte Host, und dann ist eine Beispieladresse im Kopierpuffer ein
  // Rueckschritt. Ohne Feld bleibt der Platzhalter stehen - er zeigt die FORM, und die ist
  // das, was man beim ersten Mal braucht.
  function mpUebersichtAdresse() {
    // AUS DEM FELD und nicht aus mp.host: das Feld traegt die Adresse schon, bevor jemand
    // auf Mitmachen gedrueckt hat - und genau dann liest man die Anleitung.
    const basis = mpBasis($('mp-host') ? $('mp-host').value : '');
    if (!basis) return 'http://192.168.1.50:8080/mp-overview.html';
    return basis + '/mp-overview.html';
  }

  function mpKopieren(el, text) {
    if (!el) return;
    el.addEventListener('click', async () => {
      const wert = typeof text === 'function' ? text() : text;
      try {
        await navigator.clipboard.writeText(wert);
        showHudToast('Kopiert');
      } catch (e) {
        // Kein Zugriff auf die Zwischenablage (kein sicherer Kontext, oder verweigert):
        // dann wird wenigstens markiert, damit ein Griff genuegt. Schweigen waere hier
        // das Schlechteste - der Knopf saehe aus, als haette er gewirkt.
        const code = el.parentElement && el.parentElement.querySelector('code');
        if (code && window.getSelection) {
          const r = document.createRange();
          r.selectNodeContents(code);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
        }
        showHudToast('Bitte von Hand kopieren');
      }
    });
  }

  mpKopieren($('mp-cmd-copy'), () => ($('mp-cmd') ? $('mp-cmd').textContent.trim() : ''));
  mpKopieren($('mp-ov-copy'), mpUebersichtAdresse);
  // Und die angezeigte Uebersichtsadresse mitziehen, sobald ein Host eingetragen ist.
  if ($('mp-host') && $('mp-ov')) {
    const zeigen = () => {
      const a = mpUebersichtAdresse();
      if ($('mp-ov').textContent.trim() !== a) $('mp-ov').textContent = a;
    };
    $('mp-host').addEventListener('input', zeigen);
    $('mp-host').addEventListener('change', zeigen);
    zeigen();
  }
