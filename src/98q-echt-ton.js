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
  //
  // v1.8.105 BESTELLT: "echtes Fahren: führe auch eine direkte Zuordnung zwischen gewähltem Auto und Sound durch. Frag
  // mich, falls du irgendwo unsicher bist. Blende die Sound-Spalte aus, aber erlaube Sound-Einstellungen im Töne-Menü
  // (dort will ich die anderen Töne auswählen können und im Engine-Sim dann auch Konfigurationen speichern, die dann in
  // der Auswahl vorkommen unter dem von mir ausgesuchten Namen)".
  //   - Die Zuordnung steht jetzt DIREKT in einer Tabelle (ECHT_TON_MODELLE), ohne Umweg ueber VF_MOTOR_FEST: ein
  //     Klangwechsel bei einem virtuellen Auto aenderte vorher still den Klang des echten.
  //   - Die Motorsound-Zeile der Garage ist ausgeblendet (GAR_MOTOR_ZEILE in 90-ghosts.js).
  //   - Optionen > Ton > Motorton: je Fahrzeugmodell "Passend zum Auto" (= Nach Fahrzeug) oder ein anderer Motor oder
  //     ein in der Motorwerkstatt gespeicherter Motor (unter seinem Namen), siehe unten (je Auto, BESTELLT: "Motorton
  //     be a separate choice per car"). #sound-modus bleibt als Datenhaltung (ausgeblendete Zeile) fuer das Getriebe.
  const ECHT_TON_STORE = 'omegasim-echt-ton-modus';
  const ECHT_TON_STANDARD = { motor: 'p992gt3r', getriebe: 'gt3' };
  // v1.8.105: modellId (CAR_MODELLE) -> { motor (Wert in #sound-profile), getriebe (GEARBOXES) }. Alle Zuordnungen
  // sind vom Nutzer bestaetigt.
  const ECHT_TON_MODELLE = {
    // Porsche 911 (Carrera: 911 GT3 R / RSR): Boxer-6 des 911 GT3 R. Alternative: sd_boxer_dunkel (wie der virtuelle GT3).
    porsche911:  { motor: 'p992gt3r',     getriebe: 'gt3' },
    // Ford Mustang GT3: V8 Cross-Plane, eigene Aufnahme des Nutzers (mustang2v). Vom Nutzer bestaetigt (v1.8.105).
    fordmustang: { motor: 'mustang2v',    getriebe: 'gt3' },
    // Ferrari: 296 GT3 (V6 120 Grad). Vom Nutzer bestaetigt (v1.8.105).
    ferrari:     { motor: 'f296gt3',      getriebe: 'gt3' },
    // Audi: RS5 DTM (Reihen-4 Turbo). Vom Nutzer bestaetigt (v1.8.105).
    audi:        { motor: 'rs5dtm',       getriebe: 'gt3' },
    // Red Bull: Formel 1, V6 Turbo-Hybrid nach Reglement 2026, 8-Gang.
    redbull:     { motor: 'f1_2026',      getriebe: 'f1' },
    // VW Kaefer: der getunte 1303 RS mit Boxster-Motor (BESTELLT 13.11.2026), Getriebe 5-Gang. Alternative fuer einen
    // Serien-Kaefer: kaefer1300.
    vwkaefer:    { motor: 'boxster986',   getriebe: 'p412' },
    // BMW: M4 GT3 (Reihen-6). Vom Nutzer bestaetigt (v1.8.105).
    bmw:         { motor: 'm4gt3',        getriebe: 'gt3' },
    // Mercedes: Mercedes-AMG GT3, V8, eigene Aufnahme des Nutzers. Alternativen: amg_gt3_dunkel (wie das virtuelle
    // AMG GT), amggt3 (gerechnet).
    mercedes:    { motor: 'amg_gt3',      getriebe: 'gt3' },
    // McLaren: kein eigener Klang; der Nutzer hat die Cavallo-Aufnahme (Ferrari-360-V8, Speed Dreams) bestaetigt (v1.8.105).
    mclaren:     { motor: 'sd_cavallo',   getriebe: 'gt3' },
  };
  function echtTonFuerModell(id) {
    const m = ECHT_TON_MODELLE[id];
    // v2.0.12: ein neues Modell bekommt seinen Motor aus dem Motorenkatalog (`autos: ['<modellId>']`, 80f2).
    if (!m) return { motor: MOTOR_SYNTH_AUTO[id] && SAMPLE_CARS.includes(MOTOR_SYNTH_AUTO[id]) ? MOTOR_SYNTH_AUTO[id] : ECHT_TON_STANDARD.motor, getriebe: ECHT_TON_STANDARD.getriebe };
    return { motor: m.motor, getriebe: m.getriebe };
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
      for (const id of ['sound-profile', 'sound-profile-2', 'sound-profile-3', 'sound-profile-4']) {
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
  // ============================ v1.8.105: MOTORTON JE AUTO (WIP) ============================
  // BESTELLT: "Motorton be a separate choice per car" (je Garage-Modell eine eigene Wahl statt einer fuer alle).
  // Die Wahl liegt je Fahrzeugmodell (CAR_MODELLE) in omegasim-echt-motorton als Objekt { modellId: Wahl } (nur
  // Abweichungen von "Passend zum Auto"; "Nicht zugeordnet" steht unter 'ohne'). Wahl: 'auto' (Passend zum Auto, die
  // Tabelle oben), ein Motor aus #sound-profile, oder 'mw:<Name>' fuer einen gespeicherten Motor der Motorwerkstatt
  // (Ablage chc.motorwerkstatt.v1, 94-engine-workshop.js). Ein Werkstattmotor wird bei Bedarf gerechnet
  // (mwBaenderRechnen, drei Baender wie beim Uebernehmen) und als Motor 'mwslot:<Name>' in #sound-profile, -2, -3
  // angemeldet. Welcher Spieler ein Auto dieses Modells faehrt, bekommt dessen Wahl (echtTonAnwenden).
  // Altwert (v1.8.105 vor der Umstellung): eine Zeichenkette fuer alle Autos. Sie wird beim Lesen zur Wahl fuer jedes
  // Modell (die Vorgabe oder nichts heisst: alle "Passend zum Auto").
  // Das Getriebe von Spieler 1 folgt dem Modell nur bei "Passend zum Auto" und solange es nicht von Hand gewaehlt
  // wurde (#sound-modus = Eigene, ausgeblendete Datenhaltung); "Passend zum Auto" waehlen gibt es wieder frei.
  const ECHT_MOTORTON_STORE = 'omegasim-echt-motorton';
  const ECHT_MW_PRAEFIX = 'mwslot:';
  const ECHT_MOTORTON_PROFILE = ['sound-profile', 'sound-profile-2', 'sound-profile-3', 'sound-profile-4'];
  const echtMwGerechnet = {};   // Name -> JSON der Werte, aus denen die Baender gerade gerechnet sind
  const echtMwLaeuft = {};      // Name -> Versprechen der laufenden Rechnung
  const echtMwFehler = {};      // Name -> JSON der Werte, deren Rechnung scheiterte (kein Dauerlauf je Sekunde)

  function echtMotortonSchluessel(modellId) { return carModellWert(modellId) || 'ohne'; }
  function echtMotortonModelle() { return CAR_MODELLE.map((m) => m.id); }
  function echtMwAblage() {
    try { return (typeof mwSlots === 'function' ? mwSlots() : null) || {}; } catch (e) { return {}; }
  }
  // Die Karte { Schluessel: Wahl } lesen. Eine alte Zeichenkette wird dabei einmalig umgesetzt und zurueckgeschrieben.
  function echtMotortonKarte() {
    let roh = null;
    try { roh = localStorage.getItem(ECHT_MOTORTON_STORE); } catch (e) { return {}; }
    if (roh === null || roh === '') return {};
    let obj = null;
    if (roh.charAt(0) === '{') {
      try { obj = JSON.parse(roh); } catch (e) { obj = null; }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    } else {
      // Migration: ein Wert fuer alle Autos -> gleiche Wahl fuer jedes Modell.
      obj = {};
      if (roh !== 'auto') for (const id of echtMotortonModelle()) obj[echtMotortonSchluessel(id)] = roh;
      try { localStorage.setItem(ECHT_MOTORTON_STORE, JSON.stringify(obj)); } catch (e) { /* privat */ }
    }
    const k = {};
    for (const key of Object.keys(obj)) if (typeof obj[key] === 'string' && obj[key] && obj[key] !== 'auto') k[key] = obj[key];
    return k;
  }
  function echtMotortonKarteSchreiben(k) {
    try { localStorage.setItem(ECHT_MOTORTON_STORE, JSON.stringify(k)); } catch (e) { /* privat */ }
  }
  function echtMotortonWahl(modellId) {
    return echtMotortonKarte()[echtMotortonSchluessel(modellId)] || 'auto';
  }
  function echtMotortonWahlMerken(modellId, w) {
    const k = echtMotortonKarte();
    const key = echtMotortonSchluessel(modellId);
    if (!w || w === 'auto') delete k[key]; else k[key] = w;
    echtMotortonKarteSchreiben(k);
  }
  function echtMotortonAusProfil(v) {
    return v && v.indexOf(ECHT_MW_PRAEFIX) === 0 ? 'mw:' + v.slice(ECHT_MW_PRAEFIX.length) : (v || 'auto');
  }

  // Zustand eines Werkstattmotors: sind seine Baender gerechnet (mit den Werten der Ablage) und angemeldet?
  function echtMwFertig(name) {
    const cfg = echtMwAblage()[name];
    if (!cfg) return false;
    const motor = ECHT_MW_PRAEFIX + name;
    if (!(sampleEngine.buffers[motor] && echtMwGerechnet[name] === JSON.stringify(cfg))) return false;
    return ECHT_MOTORTON_PROFILE.every((id) => { const s = $(id); return !s || [...s.options].some((o) => o.value === motor); });
  }
  // Einen gespeicherten Werkstattmotor rechnen (falls noch nicht oder mit anderen Werten) und als Motor anmelden.
  // Gibt { motor, neu } zurueck oder null, wenn es den Platz nicht gibt.
  async function echtMwBereit(name) {
    const cfg = echtMwAblage()[name];
    if (!cfg || typeof mwBaenderRechnen !== 'function') return null;
    const motor = ECHT_MW_PRAEFIX + name;
    const sig = JSON.stringify(cfg);
    let neu = false;
    if (!(sampleEngine.buffers[motor] && echtMwGerechnet[name] === sig)) {
      const r = await mwBaenderRechnen(cfg, cfg.preset || null);
      sampleEngine.buffers[motor] = r.built;
      echtMwGerechnet[name] = sig;
      neu = true;
    }
    if (!SAMPLE_CARS.includes(motor)) SAMPLE_CARS.push(motor);
    for (const id of ECHT_MOTORTON_PROFILE) {
      const s = $(id);
      if (!s || [...s.options].some((o) => o.value === motor)) continue;
      const o = document.createElement('option');
      o.value = motor;
      o.textContent = name + ' (' + t('Motorwerkstatt') + ')';
      o.setAttribute('data-i18n-skip', '');
      s.appendChild(o);
    }
    return { motor, neu };
  }
  // Wie echtMwBereit, aber nur eine Rechnung je Name zugleich und mit Folgen: danach wird die Wahl angewendet, und
  // spielt dieser Motor gerade mit alten Werten, startet er neu. Gibt das Versprechen zurueck oder null (nichts zu tun).
  function echtMwVorbereiten(name) {
    const cfg = echtMwAblage()[name];
    if (!cfg || echtMwFertig(name)) return null;
    const sig = JSON.stringify(cfg);
    if (echtMwFehler[name] === sig) return null;
    if (!echtMwLaeuft[name]) {
      echtMwLaeuft[name] = (async () => {
        let ok = false;
        try {
          const r = await echtMwBereit(name);
          if (r) {
            ok = true;
            if (r.neu && sampleEngine.car === r.motor && typeof startSampleEngine === 'function') startSampleEngine(r.motor);
          } else echtMwFehler[name] = sig;
        } catch (e) { echtMwFehler[name] = sig; }
        delete echtMwLaeuft[name];
        if (ok) { try { echtTonAnwenden(); echtMotortonZeigen(); } catch (e) { /* nie die Fahrt stoeren */ } }
      })();
    }
    return echtMwLaeuft[name];
  }
  // Einen Werkstattmotor abmelden (umbenannt oder geloescht): Optionen und Baender weg.
  function echtMwAbmelden(name) {
    const motor = ECHT_MW_PRAEFIX + name;
    for (const id of ECHT_MOTORTON_PROFILE) {
      const s = $(id);
      if (!s) continue;
      for (const o of [...s.options]) if (o.value === motor) o.remove();
    }
    const i = SAMPLE_CARS.indexOf(motor);
    if (i >= 0) SAMPLE_CARS.splice(i, 1);
    delete sampleEngine.buffers[motor];
    delete echtMwGerechnet[name];
    delete echtMwFehler[name];
  }

  // v2.0.49: Konkreten Motorklang fuer ein beliebiges verbundenes Auto ermitteln (Spieler, NPC, Safety Car).
  // Beruecksichtigt Modellzuordnung, eigene Wahl je Modell (inkl. Motorwerkstatt) und ghostMotor-Rueckfall.
  function echtTonMotorFuerAuto(car) {
    if (car) {
      const modell = typeof carModellWert === 'function' ? carModellWert(car.modellId) : '';
      const wahl = echtMotortonWahl(modell);
      if (wahl.indexOf('mw:') === 0) {
        const name = wahl.slice(3);
        if (echtMwFertig(name)) return ECHT_MW_PRAEFIX + name;
        if (echtMwAblage()[name]) echtMwVorbereiten(name);
      } else if (wahl !== 'auto') {
        return wahl;
      }
      if (modell) return echtTonFuerModell(modell).motor;
      if (car.ghostMotor) return car.ghostMotor;
    }
    return ($('sound-profile') && $('sound-profile').value) || ECHT_TON_STANDARD.motor;
  }

  function echtTonAnwenden() {
    // Virtuell hat seinen eigenen festen Klang (VF_MOTOR_FEST); die echte Motorwahl bleibt unberuehrt.
    if (typeof vfAktiv === 'function' && vfAktiv()) return false;
    // Das Tutorial fuehrt den Klangwechsel vor; der Abgleich darf ihn nicht zuruecknehmen.
    if (typeof tut !== 'undefined' && tut && tut.an) return false;
    const karte = echtMotortonKarte();
    const gearboxFrei = echtTonModus() === 'modell';
    let geaendert = false;
    for (let nr = 1; nr <= (typeof SPIELER_MAX === 'number' ? SPIELER_MAX : 4); nr++) {
      const car = echtTonAuto(nr);
      if (!car) continue;
      const modell = carModellWert(car.modellId);
      const w = echtTonFuerModell(modell);
      let wahl = karte[echtMotortonSchluessel(modell)] || 'auto';
      let motor = w.motor;
      if (wahl.indexOf('mw:') === 0) {
        const name = wahl.slice(3);
        if (!echtMwAblage()[name]) {
          // Der Platz ist weg (z. B. aus einer Sicherung, die ihn nicht enthielt): zurueck auf Passend zum Auto.
          echtMotortonWahlMerken(modell, 'auto');
          wahl = 'auto';
        } else if (echtMwFertig(name)) motor = ECHT_MW_PRAEFIX + name;
        else { echtMwVorbereiten(name); motor = null; }   // erst rechnen, der Klang bleibt bis dahin, wie er ist
      } else if (wahl !== 'auto') motor = wahl;
      if (motor !== null && echtTonSetzen($(ECHT_MOTORTON_PROFILE[nr - 1]), motor)) geaendert = true;
      if (nr === 1 && wahl === 'auto' && gearboxFrei && echtTonSetzen($('setting-gearbox'), w.getriebe)) geaendert = true;
    }
    return geaendert;
  }

  // ---- Die Auswahl: je Fahrzeugmodell eine Zeile (#echt-motorton-liste) ----
  // Eine Zeile je Modell mit dem Namen und einer Auswahl: Passend zum Auto, dann alle Motoren aus #sound-profile in
  // ihren Gruppen (ohne angemeldete Werkstattmotoren), dann die gespeicherten Werkstattmotoren unter ihrem Namen.
  function echtMotortonVorlage() {
    const quelle = $('sound-profile');
    const sel = document.createElement('select');
    sel.setAttribute('data-preset-skip', '');
    const auto = document.createElement('option');
    auto.value = 'auto';
    auto.textContent = 'Passend zum Auto';
    sel.appendChild(auto);
    if (!quelle) return sel;
    const motorOk = (o) => o.tagName === 'OPTION' && !o.disabled && o.value && o.value.indexOf(ECHT_MW_PRAEFIX) !== 0;
    const kopie = (o) => { const k = o.cloneNode(true); k.selected = false; k.removeAttribute('selected'); return k; };
    for (const kind of quelle.children) {
      if (kind.tagName === 'OPTGROUP') {
        const g = document.createElement('optgroup');
        g.label = kind.label;
        for (const o of kind.children) if (motorOk(o)) g.appendChild(kopie(o));
        if (g.children.length) sel.appendChild(g);
      } else if (motorOk(kind)) sel.appendChild(kopie(kind));
    }
    const namen = Object.keys(echtMwAblage()).sort();
    if (namen.length) {
      const g = document.createElement('optgroup');
      g.label = t('Motorwerkstatt');
      for (const n of namen) {
        const o = document.createElement('option');
        o.value = 'mw:' + n;
        o.textContent = n;            // textContent: der Name kommt aus einem Textfeld
        o.setAttribute('data-i18n-skip', '');
        g.appendChild(o);
      }
      sel.appendChild(g);
    }
    return sel;
  }
  function echtMotortonListe() {
    const box = $('echt-motorton-liste');
    if (!box || !$('sound-profile')) return;
    box.textContent = '';
    const vorlage = echtMotortonVorlage();
    for (const m of CAR_MODELLE) {
      const zeile = document.createElement('div');
      zeile.className = 'opt-row';
      const label = document.createElement('div');
      label.className = 'opt-label';
      label.textContent = m.name;
      const sel = vorlage.cloneNode(true);
      sel.setAttribute('data-modell', m.id);
      sel.setAttribute('aria-label', m.name);
      zeile.appendChild(label);
      zeile.appendChild(sel);
      box.appendChild(zeile);
    }
    echtMotortonZeigen(true);
  }
  // Die Auswahlen auf den gespeicherten Stand bringen.
  function echtMotortonZeigen(nachListe) {
    const box = $('echt-motorton-liste');
    if (!box) return;
    const karte = echtMotortonKarte();
    const ablage = echtMwAblage();
    for (const sel of box.querySelectorAll('select[data-modell]')) {
      let w = karte[echtMotortonSchluessel(sel.getAttribute('data-modell'))] || 'auto';
      if (w.indexOf('mw:') === 0 && !ablage[w.slice(3)]) w = 'auto';   // Platz weg: zeigt Passend zum Auto
      if (sel.value === w) continue;
      if (![...sel.options].some((o) => o.value === w)) {
        // Ein Motor, den die Liste noch nicht kennt (z. B. eben in der Werkstatt gespeichert): Liste neu bauen.
        if (!nachListe && w.indexOf('mw:') === 0) { echtMotortonListe(); return; }
        continue;
      }
      sel.value = w;
    }
  }
  // Die Wahl fuer ein Modell setzen und anwenden. Gibt true zurueck, wenn sie gilt (ein fehlender Werkstattmotor
  // faellt auf Passend zum Auto zurueck und gibt false zurueck).
  async function echtMotortonSetzen(modellId, w) {
    w = w || 'auto';
    let ok = true;
    if (w.indexOf('mw:') === 0 && !echtMwAblage()[w.slice(3)]) { w = 'auto'; ok = false; }
    echtMotortonWahlMerken(modellId, w);
    if (w === 'auto') {
      // Passend zum Auto gibt auch das Getriebe wieder frei (eine Handwahl hatte es festgehalten).
      const modus = $('sound-modus');
      if (modus && modus.value !== 'modell') {
        modus.value = 'modell';
        try { localStorage.setItem(ECHT_TON_STORE, 'modell'); } catch (e) { /* privat */ }
      }
    } else if (w.indexOf('mw:') === 0) {
      const p = echtMwVorbereiten(w.slice(3));
      if (p) await p;
    }
    echtTonAnwenden();
    echtMotortonZeigen();
    return ok;
  }
  // Von der Motorwerkstatt gerufen (mwAblageGeaendert): gespeichert, umbenannt oder geloescht.
  function echtMotortonAblageGeaendert(was) {
    was = was || {};
    const k = echtMotortonKarte();
    const betrifft = (name) => Object.keys(k).filter((key) => k[key] === 'mw:' + name);
    if (was.alt && was.neu) {
      const ablage = echtMwAblage();
      // Die gerechneten Baender wandern mit dem Namen, solange die Werte gleich sind (kein Neurechnen).
      const alt = ECHT_MW_PRAEFIX + was.alt, neu = ECHT_MW_PRAEFIX + was.neu;
      const baender = sampleEngine.buffers[alt], sig = echtMwGerechnet[was.alt];
      const gleich = baender && ablage[was.neu] && sig === JSON.stringify(ablage[was.neu]);
      const betroffen = betrifft(was.alt);
      echtMwAbmelden(was.alt);
      if (gleich) { sampleEngine.buffers[neu] = baender; echtMwGerechnet[was.neu] = sig; }
      for (const key of betroffen) k[key] = 'mw:' + was.neu;
      echtMotortonKarteSchreiben(k);
    } else if (was.geloescht) {
      const betroffen = betrifft(was.geloescht);
      echtMwAbmelden(was.geloescht);
      for (const key of betroffen) delete k[key];       // dieses Auto: zurueck auf Passend zum Auto
      echtMotortonKarteSchreiben(k);
    }
    echtMotortonListe();
    echtTonAnwenden();
  }
  function echtMotortonStart() {
    const box = $('echt-motorton-liste');
    if (!box) return;
    echtMotortonListe();
    box.addEventListener('change', (e) => {
      const sel = e.target;
      if (sel && sel.tagName === 'SELECT' && sel.hasAttribute('data-modell')) echtMotortonSetzen(sel.getAttribute('data-modell'), sel.value);
    });
    if (typeof i18nOnLangChange === 'function') i18nOnLangChange(echtMotortonListe);
  }

  (function echtTonStart() {
    const modus = $('sound-modus');
    if (!modus) return;
    modus.value = echtTonStartModus();
    modus.addEventListener('change', () => {
      try { localStorage.setItem(ECHT_TON_STORE, echtTonModus()); } catch (e) { /* privat */ }
      echtTonAnwenden();
      echtMotortonZeigen();
    });
    // Eine Handwahl eines Klangs (Cockpit-Knopf Motor) ist die neue Wahl fuer das Modell dieses Spielers; eine
    // Handwahl des Getriebes haelt es fest (Eigene), bis "Passend zum Auto" wieder gewaehlt wird.
    ECHT_MOTORTON_PROFILE.forEach((id, i) => {
      const el = $(id);
      if (el) el.addEventListener('change', () => {
        if (echtTonAnwendend) return;
        if (typeof vfAktiv === 'function' && vfAktiv()) return;
        if (typeof tut !== 'undefined' && tut && tut.an) return;
        const car = echtTonAuto(i + 1);
        if (car) echtMotortonWahlMerken(car.modellId, echtMotortonAusProfil(el.value));
        echtMotortonZeigen();
      });
    });
    const gb = $('setting-gearbox');
    if (gb) gb.addEventListener('change', () => {
      if (echtTonAnwendend || echtTonModus() !== 'modell') return;
      modus.value = 'eigene';
      modus.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Das Auto wechselt an vielen Stellen (Garage, Verbinden, Spielerplatz): ein billiger Abgleich je Sekunde statt
    // Haken an jeder davon. Er tut nichts, solange alles schon stimmt.
    setInterval(() => { try { echtTonAnwenden(); echtMotortonZeigen(); } catch (e) { /* nie die Fahrt stoeren */ } }, 1000);
    echtTonAnwenden();
    echtMotortonStart();
  })();
