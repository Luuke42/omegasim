  // ============================ ECHTES FAHREN: MOTORSOUND UND GETRIEBE FOLGEN DEM FAHRZEUG (v1.8.13, WIP) ============================
  //
  // BESTELLT: "Real driving: tie the sounds and gearbox to the car selection, and add another option 'Custom' where I
  // can choose the sound myself." Im virtuellen Fahren hat jedes Auto seinen festen Motorklang (VF_MOTOR_FEST, v1.6.39).
  // Beim echten Fahren war die Motorwahl (#sound-profile, -2, -3) und das Getriebe (#setting-gearbox) bisher
  // unabhaengig vom gewaehlten Fahrzeug (Garage: "Marke / Modell", CAR_MODELLE in 90-ghosts.js).
  //
  // Jetzt gibt es in Optionen > Ton die Wahl "Motorsound und Getriebe": "Nach Fahrzeug" (Vorgabe) oder "Eigene".
  //   - Nach Fahrzeug: je Spieler 1 bis 3 folgt der Motorklang dem Modell des gefahrenen Autos, das Getriebe dem Modell
  //     von Spieler 1 (die Physik hat ein gemeinsames Getriebe). Wo es dasselbe Auto virtuell gibt, wird VF_MOTOR_FEST
  //     wiederverwendet; sonst der naechste passende Klang. Ohne Modell ("Nicht zugeordnet") bleibt der alte Standard
  //     (Porsche 911 GT3 R, GT3-Getriebe).
  //   - Eigene: wie bisher, die freie Wahl des Klangs und des Getriebes. Wer einen Klang oder das Getriebe von Hand
  //     waehlt, landet automatisch hier (sonst wuerde die Wahl nach einer Sekunde wieder ueberschrieben).
  //   - Bestandsnutzer: hatte jemand Klang oder Getriebe ausdruecklich gewaehlt (abgelegter Wert ungleich Vorgabe),
  //     beginnt er einmalig auf "Eigene" und behaelt seine Wahl.
  const ECHT_TON_STORE = 'omegasim-echt-ton-modus';
  const ECHT_TON_STANDARD = { motor: 'p992gt3r', getriebe: 'gt3' };
  // modellId (CAR_MODELLE) -> { vf: Schluessel in VF_MOTOR_FEST (gleiches Auto virtuell), motor: Rueckfall, getriebe }.
  const ECHT_TON_MODELLE = {
    porsche911:  { vf: 'boxer96',    motor: 'p992gt3r', getriebe: 'gt3' },
    fordmustang: { vf: 'mustanggt3', motor: 'mustang',  getriebe: 'gt3' },
    ferrari:     { vf: 'lynx220',    motor: 'f296gt3',  getriebe: 'gt3' },
    audi:        { vf: 'audirs5',    motor: 'rs5dtm',   getriebe: 'gt3' },
    redbull:     { vf: 'formel26',   motor: 'f1_2026',  getriebe: 'f1' },
    vwkaefer:    { vf: 'kaefer',     motor: 'kaefer1300', getriebe: 'p412' },
    // Nur echt, kein virtuelles Gegenstueck: naechster passender Klang.
    bmw:         { vf: '',           motor: 'm4gt3',    getriebe: 'gt3' },
    mercedes:    { vf: '',           motor: 'amggt3',   getriebe: 'gt3' },
    mclaren:     { vf: '',           motor: 'z06gt3r',  getriebe: 'gt3' },
  };
  function echtTonFuerModell(id) {
    const m = ECHT_TON_MODELLE[id];
    if (!m) return { motor: ECHT_TON_STANDARD.motor, getriebe: ECHT_TON_STANDARD.getriebe };
    let motor = m.motor;
    if (m.vf && typeof VF_MOTOR_FEST !== 'undefined' && VF_MOTOR_FEST[m.vf]) motor = VF_MOTOR_FEST[m.vf];
    return { motor, getriebe: m.getriebe };
  }
  function echtTonModus() {
    const el = $('sound-modus');
    return el && el.value === 'eigene' ? 'eigene' : 'modell';
  }
  // Einmalige Bestimmung des Anfangsmodus fuer Bestandsnutzer.
  function echtTonStartModus() {
    let v = null;
    try { v = localStorage.getItem(ECHT_TON_STORE); } catch (e) { /* privat */ }
    if (v === 'eigene' || v === 'modell') return v;
    let eigene = false;
    try {
      const cfg = JSON.parse(localStorage.getItem('chc.auto.v1') || '{}') || {};
      for (const id of ['sound-profile', 'sound-profile-2', 'sound-profile-3']) {
        if (typeof cfg[id] === 'string' && cfg[id] && cfg[id] !== ECHT_TON_STANDARD.motor) eigene = true;
      }
      const g = localStorage.getItem('chc.gearbox.v1');
      if (g && g !== ECHT_TON_STANDARD.getriebe) eigene = true;
    } catch (e) { /* kaputte Ablage: dann Vorgabe */ }
    v = eigene ? 'eigene' : 'modell';
    try { localStorage.setItem(ECHT_TON_STORE, v); } catch (e) { /* privat */ }
    return v;
  }
  let echtTonAnwendend = false;
  function echtTonSetzen(sel, wert) {
    if (!sel || sel.value === wert) return false;
    const opt = Array.prototype.find.call(sel.options, (o) => o.value === wert && !o.disabled);
    if (!opt) return false;
    echtTonAnwendend = true;
    try { sel.value = wert; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    finally { echtTonAnwendend = false; }
    return true;
  }
  // Auto des Spielers nr (1..3) oder null.
  function echtTonAuto(nr) {
    if (nr === 1) return (typeof playerCar !== 'undefined' && playerCar) || null;
    try { const z = zusatzPlatz(nr); return (z && z.car) || null; } catch (e) { return null; }
  }
  function echtTonAnwenden() {
    if (echtTonModus() !== 'modell') return false;
    // Virtuell hat seinen eigenen festen Klang (VF_MOTOR_FEST); die echte Motorwahl bleibt unberuehrt.
    if (typeof vfAktiv === 'function' && vfAktiv()) return false;
    // Das Tutorial fuehrt den Klangwechsel vor; der Abgleich darf ihn nicht zuruecknehmen.
    if (typeof tut !== 'undefined' && tut && tut.an) return false;
    let geaendert = false;
    for (let nr = 1; nr <= 3; nr++) {
      const car = echtTonAuto(nr);
      if (!car) continue;
      const w = echtTonFuerModell(carModellWert(car.modellId));
      if (echtTonSetzen($(nr === 1 ? 'sound-profile' : 'sound-profile-' + nr), w.motor)) geaendert = true;
      if (nr === 1 && echtTonSetzen($('setting-gearbox'), w.getriebe)) geaendert = true;
    }
    return geaendert;
  }
  (function echtTonStart() {
    const modus = $('sound-modus');
    if (!modus) return;
    modus.value = echtTonStartModus();
    modus.addEventListener('change', () => {
      try { localStorage.setItem(ECHT_TON_STORE, echtTonModus()); } catch (e) { /* privat */ }
      echtTonAnwenden();
    });
    // Eine Handwahl von Klang oder Getriebe ist "Eigene".
    for (const id of ['sound-profile', 'sound-profile-2', 'sound-profile-3', 'setting-gearbox']) {
      const el = $(id);
      if (el) el.addEventListener('change', () => {
        if (echtTonAnwendend || echtTonModus() !== 'modell') return;
        modus.value = 'eigene';
        try { localStorage.setItem(ECHT_TON_STORE, 'eigene'); } catch (e) { /* privat */ }
        modus.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    // Das Auto wechselt an vielen Stellen (Garage, Verbinden, Spielerplatz): ein billiger Abgleich je Sekunde statt
    // Haken an jeder davon. Er tut nichts, solange alles schon stimmt.
    setInterval(() => { try { echtTonAnwenden(); } catch (e) { /* nie die Fahrt stoeren */ } }, 1000);
    echtTonAnwenden();
  })();
