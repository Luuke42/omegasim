  // Nur lokale Fahrer 1-4; keine neue WLAN-Ereignissynchronisierung.
  const rennEreignisAn = { damage: false, pit: false, penalty: false };
  let rennEreignisGrenze = 30;
  const rennEreignisLatch = new Map();
  function rennEreignisGrenzwert(v) {
    if (v === null || String(v).trim() === '') return 30;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? Math.max(1, Math.min(100, Math.round(n))) : 30;
  }
  function rennEreignisAuto(nr) {
    if (nr === 1) return playerCar;
    const z = zweiSpieler && zusatzPlatz(nr);
    return z && z.car || null;
  }
  function rennEreignisIdentitaet(nr) {
    if (![1, 2, 3, 4].includes(nr)) return null;
    const car = rennEreignisAuto(nr);
    if (!car) return null;
    const farbe = carColor(car);
    return { nr, farbeId: farbe.id === 'keine' ? 'unbekannt' : farbe.id,
      modellId: carModellWert(car.modellId) || 'auto' };
  }
  function rennEreignisReset() { rennEreignisLatch.clear(); }
  function rennEreignisSchadenErholen() {
    for (const nr of [1, 2, 3, 4]) {
      const car = rennEreignisAuto(nr), latch = rennEreignisLatch.get(nr);
      if (!car || (latch && (latch.car !== car || 100 - schadenVon(nr) >= Math.min(100, rennEreignisGrenze + 8)))) {
        rennEreignisLatch.delete(nr);
      }
    }
  }
  function rennEreignisSchaden(nr) {
    if (!rennEreignisAn.damage || !crashSchadenAn() || rennPauseAktiv()
        || !['racing', 'finishing'].includes(raceState) || raceFormationLap) return false;
    rennEreignisSchadenErholen();
    if (100 - schadenVon(nr) >= rennEreignisGrenze || rennEreignisLatch.has(nr)) return false;
    const car = rennEreignisAuto(nr);
    if (!car) return false;
    rennEreignisLatch.set(nr, { car });
    return rennEreignisMelden('damage', nr);
  }
  function rennEreignisBox(nr) {
    if (rennPauseAktiv() || !['racing', 'finishing'].includes(raceState) || raceFormationLap) return false;
    return rennEreignisMelden('pit', nr);
  }
  function rennEreignisStrafe(nr, sekunden) {
    if (!Number.isFinite(sekunden) || sekunden <= 0 || rennPauseAktiv()
        || !['countdown', 'racing', 'finishing', 'finished'].includes(raceState) || raceFormationLap) return false;
    return rennEreignisMelden('penalty', nr, sekunden);
  }
  function rennEreignisText(art, x, sekunden, spr) {
    const de = spr === 'de';
    if (art === 'pit') return de ? 'Spieler ' + x.nr + ' ist in der Box.' : 'Player ' + x.nr + ' is in the pits.';
    if (art === 'penalty') return (de ? 'Zeitstrafe von ' : 'Time penalty of ') + ansageSekunden(Math.round(sekunden * 10), de) + (de ? ' für Spieler ' : ' for player ') + x.nr + '.';
    return (de ? 'Schwer beschädigt: ' : 'Badly damaged: ') + ansageAuto(x, spr, true) + '.';
  }
  function rennEreignisMelden(art, nr, sekunden = 0) {
    if (!rennEreignisAn[art] || !soundEnabled) return false;
    const x = rennEreignisIdentitaet(nr), spr = lang;
    if (!x) return false;
    const spielen = (gueltig) => ansagenSprechen(rennEreignisText(art, x, sekunden, stimmeSprache(spr)), spr, 'sprecher', { gueltig });
    const erlaubt = () => rennEreignisAn[art] && soundEnabled && lang === spr;
    // v1.3.39: "Ansagen in Warteschlange" aus - die laufende Ansage endet sofort, die
    // Schlange wird geleert, und die Meldung spielt direkt (keine Wartenden).
    if (!ansageWarteschlange) return ansagenSofort('event-' + art, spielen, erlaubt);
    return rennAnsagen.einreihen('event-' + art, 20, spielen, erlaubt);
  }
  for (const [art, id] of Object.entries({damage: 'setting-announce-event-damage',
      pit: 'setting-announce-event-pit', penalty: 'setting-announce-event-penalty'})) {
    const el = $(id); if (!el) continue;
    rennEreignisAn[art] = el.checked;
    el.addEventListener('change', () => {
      rennEreignisAn[art] = el.checked;
      // v1.3.39: beim Ausschalten sofort still, wenn gerade eine Meldung dieser Art laeuft.
      if (!el.checked) ansagenArtStoppen('event-' + art);
      if (el.checked && audioCtx) stimmeLaden('sprecher', lang);
    });
  }
  const rennEreignisGrenzfeld = $('setting-announce-event-damage-limit');
  if (rennEreignisGrenzfeld) {
    rennEreignisGrenze = rennEreignisGrenzwert(rennEreignisGrenzfeld.value);
    rennEreignisGrenzfeld.addEventListener('input', () => {
      rennEreignisGrenze = rennEreignisGrenzwert(rennEreignisGrenzfeld.value);
    });
    rennEreignisGrenzfeld.addEventListener('change', () => {
      rennEreignisGrenze = rennEreignisGrenzwert(rennEreignisGrenzfeld.value);
      rennEreignisGrenzfeld.value = rennEreignisGrenze;
    });
  }

  numSteuer('setting-announce-event-damage-limit');
