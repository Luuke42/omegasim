  // Lokales Rennintro auf Basis v1.1.44. Kein gemeinsamer Mehrspieler-Vorlauf.
  // Eigener Schalter, gespeichert durch die vorhandene Selbstsicherung.
  let rennintroAn = false, rennintroGeneration = 0, rennintroTimer = null;
  let rennintroStartGeneration = 0;
  let rennintroFertig = null, rennintroQuellen = [], rennintroAktiv = false;
  // Die vollstaendige Aufstellung braucht bei mehreren Autos mehr als 40 Sekunden.
  // Ladelimit 20 s: das Paket des Streckensprechers (80m) ist eine Datei; reisst das Limit, laedt sie fuer den naechsten Start weiter.
  const RENINTRO_LADE_MS = 20000, RENINTRO_MAX_MS = 180000;

  function rennintroAbbrechen() {
    rennintroGeneration++;
    if (rennintroTimer !== null) clearTimeout(rennintroTimer);
    rennintroTimer = null;
    for (const q of rennintroQuellen) {
      q.onended = null;
      try { q.stop(); } catch (e) {}
      try { q.disconnect(); } catch (e) {}
    }
    rennintroQuellen = []; rennintroAktiv = false;
    const fertig = rennintroFertig; rennintroFertig = null;
    if (fertig) fertig(false);
  }

  // Dieselbe Reihenfolge wie auf dem Startschirm, nicht Garage oder Live-Rangliste.
  // Safety Car / Reinigungsauto sind in raceGridCars() bereits ausgeschlossen.
  // Identitaeten einmal kopieren: spaetere Garagenaenderungen aendern das Intro nicht.
  function rennintroStartaufstellung() {
    return raceGridCars().map((car) => {
      const farbe = carColor(car);
      return { farbeId: farbe.id, modellId: carModellWert(car.modellId) };
    });
  }

  const RENNINTRO_MODUS = {
    practice: ['Das Training beginnt gleich.', 'Practice is about to begin.'], laps: ['Das Rundenrennen beginnt gleich.', 'The lap race is about to begin.'],
    endurance: ['Das Endurance-Rennen beginnt gleich.', 'The endurance race is about to begin.'], qualifying: ['Das Qualifying beginnt gleich.', 'Qualifying is about to begin.'],
    bestzeit: ['Der Time Attack beginnt gleich.', 'Time attack is about to begin.'], knockout: ['Das Knockout-Rennen beginnt gleich.', 'The knockout race is about to begin.'],
    derby: ['Das Derby beginnt gleich.', 'The derby is about to begin.'],
  };
  // Das Intro als Liste von Saetzen; ein Satz, den die Aufnahmen nicht hergeben, faellt allein weg (rennintroVorAmpel).
  function rennintroSaetze(modus, limit, wetter, pflichtstopps, aufstellung, spr) {
    const de = spr === 'de', i = de ? 0 : 1, ganz = (x) => (Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0), l = [de ? 'Willkommen am Start!' : 'Welcome to the starting grid!'];
    if (RENNINTRO_MODUS[modus]) l.push(RENNINTRO_MODUS[modus][i]);
    const n = ganz(limit), stopps = ganz(pflichtstopps), cars = Array.isArray(aufstellung) ? aufstellung : [];
    if (modus === 'laps' && n > 0) l.push((de ? 'Die Renndistanz beträgt ' : 'The race distance is ') + (n === 1 ? (de ? 'eine Runde.' : 'one lap.') : n + (de ? ' Runden.' : ' laps.')));
    else if (['practice', 'bestzeit', 'qualifying', 'endurance'].includes(modus)) {
      if (n > 0) l.push((de ? 'Das Zeitlimit beträgt ' : 'The time limit is ') + (n === 1 ? (de ? 'eine Minute.' : 'one minute.') : n + (de ? ' Minuten.' : ' minutes.')));
      else l.push(de ? 'Wir fahren ohne Zeitlimit.' : 'There is no time limit.');
    }
    if (stopps === 1) l.push(de ? 'Ein Boxenstopp ist Pflicht.' : 'One pit stop is mandatory.');
    else if (stopps > 1) l.push(stopps + (de ? ' Boxenstopps sind Pflicht.' : ' pit stops are mandatory.'));
    else if (modus === 'laps' || modus === 'endurance') l.push(de ? 'Es sind keine Pflichtboxenstopps vorgesehen.' : 'There are no mandatory pit stops.');
    l.push(cars.length === 1 ? (de ? 'Wir haben heute einen Teilnehmer am Start.' : 'Today we have one competitor on the grid.')
      : (de ? 'Wir haben heute ' : 'Today we have ') + cars.length + (de ? ' Teilnehmer am Start.' : ' competitors on the grid.'));
    cars.forEach((car, k) => l.push((de ? 'Auf Position ' : 'In position ') + (k + 1) + ': ' + ansageAuto(car || {}, spr, true) + '.'));
    l.push(wetter === 'rain' ? (de ? 'Wir starten im Regen.' : 'We start in the rain.') : (de ? 'Wir starten bei trockener Strecke.' : 'We start on a dry track.'));
    l.push(de ? 'Gleich beginnt die Startampel.' : 'The starting lights will begin shortly.', de ? 'Macht euch bereit!' : 'Get ready!');
    return l;
  }

  // Challenges ausgenommen: sie haben ihren eigenen Ablauf ("Auto muss stehen, dann kommt
  // eine Ampel"), und das Intro lief sonst vor jedem Versuch, beim Knockout vor jedem Start.
  function rennintroErlaubt(gruenZiel, mpPlan) {
    return rennintroAn && !mpPlan && typeof gruenZiel !== 'number'
      && !(typeof mp !== 'undefined' && mp.an) && soundEnabled
      && !(typeof challengeLaeuft === 'function' && challengeLaeuft())
      && rennstandLautstaerke > 0;
  }

  async function rennintroVorAmpel() {
    rennintroAbbrechen();
    const token = rennintroGeneration, spr = lang;
    const aufstellung = rennintroStartaufstellung();
    const saetze = rennintroSaetze(raceMode, raceLimit, raceWxStart, racePitRequired, aufstellung, stimmeSprache(spr));
    rennintroAktiv = true;
    return new Promise((resolve) => {
      let erledigt = false, auf = null;
      const fertig = (ok) => {
        if (erledigt) return;
        erledigt = true;
        if (auf) auf();
        if (token === rennintroGeneration) {
          if (rennintroTimer !== null) clearTimeout(rennintroTimer);
          rennintroTimer = null; rennintroFertig = null;
          rennintroAktiv = false;
          for (const q of rennintroQuellen) {
            q.onended = null;
            try { q.stop(); } catch (e) {}
            try { q.disconnect(); } catch (e) {}
          }
          rennintroQuellen = [];
        }
        resolve(ok);
      };
      rennintroFertig = fertig;
      rennintroTimer = setTimeout(() => {
        log('Rennintro: Ladezeit ueberschritten; Start ohne Intro.', 'info');
        fertig(false);
      }, RENINTRO_LADE_MS);
      (async () => {
        try {
          if (!audioCtx) initEngineSound();
          await audioCtx.resume();
          const geraet = stimmeNurGeraet(), einzeln = geraet ? [] : await Promise.all(saetze.map((x) => stimmeSatz(x, spr, 'sprecher', RENINTRO_LADE_MS)));
          if (erledigt || token !== rennintroGeneration || !rennintroAn || !soundEnabled
              || spr !== lang || raceState !== 'countdown' || rennstandLautstaerke <= 0) {
            fertig(false); return;
          }
          if (geraet) {   // Option "Ansagestimme": nur die Stimme des Geraets
            clearTimeout(rennintroTimer); rennintroTimer = setTimeout(() => fertig(false), RENINTRO_MAX_MS);
            auf = () => { if (ansagenAktuellStop) ansagenAktuellStop(); };
            fertig(await ansagenTextSpielen(saetze.join(' '), spr, RENINTRO_MAX_MS, 'sprecher')); return;
          }
          const fehlend = saetze.filter((x, i) => !einzeln[i]), spielbar = einzeln.filter(Boolean).flat();
          if (fehlend.length) log('Rennintro: ' + fehlend.length + ' Satz/Saetze ohne Aufnahme ausgelassen: ' + fehlend.slice(0, 4).join(' '), 'info');
          if (!spielbar.length) throw new Error('keine Aufnahme ladbar');
          if (audioCtx.state !== 'running') throw new Error('Audiokontext nicht aktiv');
          const dauer = spielbar.reduce((sum, x) => sum + x.buffer.duration + (x.pause || 0), 0) / rennstandTempoWert(rennstandTempo);
          if (!Number.isFinite(dauer) || dauer <= 0 || dauer * 1000 > RENINTRO_MAX_MS)
            throw new Error('Ungueltige oder zu lange Ansage');
          clearTimeout(rennintroTimer);
          rennintroTimer = setTimeout(() => {
            log('Rennintro: Wiedergabe-Timeout; Start ohne weitere Ansage.', 'info');
            fertig(false);
          }, Math.min(RENINTRO_MAX_MS, Math.ceil((dauer + 1) * 1000)));
          rennintroQuellen = stimmePlanen(spielbar, 'sprecher').quellen; auf = stimmeSenken();
          rennintroQuellen[rennintroQuellen.length - 1].onended = () => fertig(true);
        } catch (err) {
          if (!erledigt && token === rennintroGeneration)
            log('Rennintro nicht ladbar (' + err.message + '); Start ohne Intro.', 'info');
          fertig(false);
        }
      })();
    });
  }

  const rennintroSchalter = $('setting-announce-intro');
  if (rennintroSchalter) {
    rennintroAn = rennintroSchalter.checked;
    rennintroSchalter.addEventListener('change', () => {
      rennintroAn = rennintroSchalter.checked;
      if (!rennintroAn) rennintroAbbrechen();
    });
  }
