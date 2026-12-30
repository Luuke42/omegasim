  // ============================== KI-PERSOENLICHKEIT DER NPCs (WIP) ==============================
  //
  // v1.5 BESTELLT (Plan Paket 7): "KI-Persoenlichkeit: Knopf je NPC-Auto in der Garage, analog zu
  // Setup bei Spielerautos, mit genauen Einstellungen (Mut, Konstanz, Nerven, Lerntempo,
  // Reifenschonung) und Streckengedaechtnis."
  //
  // Uebernommen aus Hybrid-Dash 4.0 von Mo Kamit (MIT-Lizenz), Datei 98zd-hd4-ki.js ("The driver
  // brain"), angepasst an OmegaSim 1.5:
  //   - die fuenf Eigenschaften kommen wie bei Mokamit aus dem Namen (bleiben also gleich), lassen
  //     sich aber im Fenster einzeln verstellen;
  //   - engere Grenzen als bei Mokamit (0,85 bis 1,04 statt 0,78 bis 1,14), weil echte Autos unter
  //     etwa 35 % die Bahn nicht mehr lesen und ueber der eingestellten Stufe abfliegen;
  //   - ein Haken statt zwei: kiTempo() in ghostTick (90-ghosts.js) erkennt den Kachelwechsel selbst.
  //
  // v2.1.36 BESTELLT (29.12.2026, Vorschlag 2.2): "Dieselben Fahrer wie im virtuellen Fahren. Angreifer, Metronom, Stratege, Neuling,
  // Routinier gibt es auf beiden Seiten. Ein Auto sollte überall derselbe Fahrer sein, und der Typ sollte in der Rennübersicht stehen.
  // Heute ist die Persönlichkeit je Auto von Hand einzuschalten."
  //   - Der TYP kommt aus dem Namen des Autos, seine Werte aus derselben Tabelle wie beim virtuellen Gegner (NF_TYP, 60d6). Bis v2.1.29
  //     waren die fuenf Werte frei gezogen und der Typ nur die Ueberschrift dazu.
  //   - Faehrt dasselbe Modell virtuell als Gegner mit, sitzt dort derselbe Fahrer (kiFahrerVirtuell, aus vfNpcStarten).
  //   - Er faehrt ab Werk mit, aber DEZENT: Tempowellen, Zoegern unter Druck, Vorsicht nach einem Abflug, Reifenschonung, nie schneller
  //     als die eingestellte Stufe. AUSGEPRAEGT gibt Streckengedaechtnis und Angriffstempo dazu (0,85 bis 1,04). Fuer alle in den Optionen
  //     (ghost-fahrer), je Auto im Fenster.
  //   - Angriffslust, Verteidigung, Fehler, Kurventempo und Boxenfenster wurden je Rennen gewuerfelt (charakterZiehen, 90-ghosts.js).
  //     Jetzt folgen sie dem Fahrer (kiCharakter), in derselben Spanne.
  //
  // Was die KI tut (nur bei Gruen im Rennen, nie unter Gelb, in der Box oder in der Startrunde):
  //   1. Streckengedaechtnis: je Kachel ein Tempofaktor. Neue Strecke: Besichtigungstempo; jede
  //      saubere Durchfahrt gibt etwas Vertrauen, ein Abflug kostet auf der Kachel und der davor.
  //      Gespeichert je Strecke und Auto (die 12 zuletzt gefahrenen Strecken).
  //   2. Gegner: wo ein Ueberholen gegen wen geklappt hat, dort wird wieder angegriffen.
  //   3. Menschliches: Form in Wellen (wenig Konstanz = mehr Welle), Zoegern unter Druck (wenig
  //      Nerven), Vorsicht nach einem Abflug, gleichmaessiger Rhythmus allein auf der Strecke
  //      (Reifenschonung).

  const KI_STORE = 'omegasim-ki.v1';
  const KI_GRENZE = [0.85, 1.04];        // der Faktor auf das Zieltempo, immer
  const KI_SICHT = 0.95;                 // Besichtigungstempo auf einer neuen Strecke
  const KI_STRECKEN_MAX = 12;
  const KI_EIGENSCHAFTEN = [
    { id: 'mut', name: 'Mut', text: 'Spät bremsen, früh angreifen. Hebt auch die Obergrenze des Streckentempos.' },
    { id: 'konstanz', name: 'Konstanz', text: 'Wenig Konstanz: das Tempo schwankt über einen Stint in Wellen um bis zu 2 %.' },
    { id: 'nerven', name: 'Nerven', text: 'Wenig Nerven: zögert, wenn jemand länger dicht dahinter fährt, und bleibt nach einem Abflug länger vorsichtig.' },
    { id: 'lern', name: 'Lerntempo', text: 'Wie schnell eine neue Strecke Kachel für Kachel schneller wird.' },
    { id: 'pflege', name: 'Reifenschonung', text: 'Allein auf der Strecke fährt ein schonender Fahrer einen haltbaren Rhythmus statt Qualifikationsrunden.' },
  ];
  // Die Typen; ihre Grundwerte stehen in NF_TYP (60d6-npc-fahrer.js), nur das Lerntempo gibt es dort nicht.
  const KI_TYPEN = [
    { id: 'aggressor', name: 'Angreifer', text: 'Spät auf der Bremse, als Erster im Angriff.' },
    { id: 'metronom', name: 'Metronom', text: 'Runde für Runde auf eine Zehntel genau.' },
    { id: 'stratege', name: 'Stratege', text: 'Schont die Reifen, schlägt spät im Stint zu.' },
    { id: 'rookie', name: 'Neuling', text: 'Schnell, aber wackelt unter Druck.' },
    { id: 'veteran', name: 'Routinier', text: 'Kennt eine Strecke nach drei Runden und macht selten Fehler.' },
  ];
  const KI_LERN = { aggressor: 0.5, metronom: 0.5, stratege: 0.5, rookie: 0.35, veteran: 0.9 };
  const KI_STAERKEN = ['Aus', 'Dezent', 'Ausgeprägt'];   // 0, 1, 2 wie ghostCfg.fahrer

  function kiLesen() {
    try {
      const s = JSON.parse(localStorage.getItem(KI_STORE) || 'null');
      if (s && typeof s === 'object') return { personen: s.personen || {}, strecken: s.strecken || {} };
    } catch (e) { /* privat oder kaputt */ }
    return { personen: {}, strecken: {} };
  }
  // var: renderGarage (90-ghosts.js) fragt schon beim Laden nach der Garage-Zeile.
  var kiDaten = null;
  let kiSchmutzig = false;
  function kiD() { if (!kiDaten) kiDaten = kiLesen(); return kiDaten; }
  function kiSichern() {
    if (!kiSchmutzig) return;
    const d = kiD();
    const keys = Object.keys(d.strecken).sort((a, b) => (d.strecken[b].datum || 0) - (d.strecken[a].datum || 0));
    keys.slice(KI_STRECKEN_MAX).forEach((k) => delete d.strecken[k]);
    Object.values(d.strecken).forEach((s) => Object.values(s.fahrer).forEach((m) => { m.f = m.f.map((x) => Math.round(x * 1000) / 1000); }));
    try { localStorage.setItem(KI_STORE, JSON.stringify(d)); } catch (e) { /* privat */ }
    kiSchmutzig = false;
  }
  setInterval(kiSichern, 20000);

  function kiHash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function kiZufall01(s, salz) { return (kiHash(String(s) + '|' + salz) % 100000) / 100000; }
  function kiKlemme(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function kiAutoId(car) { return car && car.device ? String(car.device.id) : null; }
  function kiAutoName(car) { try { return car.alias || car.tag || garageLabel(car); } catch (e) { return '?'; } }
  function kiStreckeKey() {
    try { return currentTrackTiles && currentTrackTiles.length >= 3 ? bestzeitSchluessel(currentTrackTiles) : null; } catch (e) { return null; }
  }

  // ---- Persoenlichkeit: Typ aus dem Namen, Werte aus dem Typ, einzeln verstellbar ----
  function kiName(car) { return (car && car.device && car.device.name ? car.device.name : '') + '|' + (kiAutoId(car) || ''); }
  function kiTypAusName(name) { return KI_TYPEN[Math.floor(kiZufall01(name, 'typ') * KI_TYPEN.length)].id; }
  function kiTypGrund(typ) { const g = NF_TYP[typ]; return { mut: g.mut, konstanz: g.konstanz, nerven: g.nerven, lern: KI_LERN[typ], pflege: g.pflege }; }
  // Die Werte eines Fahrers: Grundwert des Typs, je Name hoechstens 0,08 daneben, auf Zehntel wie die Knoepfe im Fenster.
  function kiFahrerWerte(name, typ) {
    const g = kiTypGrund(typ), w = {};
    for (const k of Object.keys(g)) w[k] = Math.round(kiKlemme(g[k] + (kiZufall01(name, k) - 0.5) * 0.16, 0, 1) * 10) / 10;
    return w;
  }
  function kiVorgabe(car, typ) {
    const name = kiName(car), T = typ || kiTypAusName(name);
    return Object.assign({ typ: T }, kiFahrerWerte(name, T));
  }
  // Welcher Typ passt zu den Werten? Der bisherige bleibt, bis ein anderer deutlich naeher liegt (einzelne Werte sind von Hand verstellbar).
  function kiTypNaechster(p, bisher) {
    const abstand = (typ) => { const g = kiTypGrund(typ); return Math.sqrt(Object.keys(g).reduce((s, k) => s + (p[k] - g[k]) * (p[k] - g[k]), 0)); };
    let best = bisher, bd = abstand(bisher) - 0.15;
    for (const x of KI_TYPEN) { const d = abstand(x.id); if (d < bd) { bd = d; best = x.id; } }
    return best;
  }
  function kiEigen(car) { const id = kiAutoId(car), p = id ? kiD().personen[id] : null; return p && typeof p === 'object' ? p : {}; }
  function kiPerson(car) {
    const eigen = kiEigen(car), vor = kiVorgabe(car, NF_TYP[eigen.typ] ? eigen.typ : ''), p = Object.assign({}, vor);
    for (const e of KI_EIGENSCHAFTEN) if (typeof eigen[e.id] === 'number') p[e.id] = eigen[e.id];
    p.lernrate = 0.6 + 0.8 * p.lern;
    p.typ = KI_TYPEN.find((x) => x.id === kiTypNaechster(p, vor.typ));
    return p;
  }
  // Wie stark der Fahrer wirkt: 0 aus, 1 dezent, 2 ausgepraegt. Eigene Wahl je Auto oder null; bis v2.1.29 stand dort true/false.
  function kiStaerkeEigen(car) { const a = kiEigen(car).an; return a === true ? 2 : a === false ? 0 : a === 0 || a === 1 || a === 2 ? a : null; }
  function kiStaerke(car) {
    if (!car || car.role !== 'ghost') return 0;
    const s = kiStaerkeEigen(car);
    return s !== null ? s : ghostCfg.fahrer === 0 || ghostCfg.fahrer === 2 ? ghostCfg.fahrer : 1;
  }
  // Was der Fahrer im Rennen aendert: dieselben fuenf Groessen wie frueher der gewuerfelte Fahrercharakter, in derselben Spanne (0,75 bis
  // 1,25, zwei Runden). Dezent faehrt niemand Kurven schneller als eingestellt.
  function kiCharakter(car) {
    const P = kiPerson(car), r = (x) => Math.round(x * 1000) / 1000, box = Math.round(kiZufall01(kiName(car), 'box') * 2 - 1);
    return {
      angriff: r(0.75 + 0.5 * P.mut),
      verteidigung: r(0.75 + 0.25 * P.mut + 0.25 * P.nerven),
      fehler: r(1.25 - 0.3 * P.konstanz - 0.2 * P.nerven),
      kurvenAbzug: r(kiKlemme(1 + 0.625 * (0.6 - P.mut), kiStaerke(car) === 2 ? 0.85 : 1, 1.25)),
      pitVersatz: kiKlemme(Math.round((P.pflege - 0.6) * 4) + box, -2, 2),
    };
  }
  // Antritt am Start (0 = spaet, 1 = frueh) fuer startReaktionZiehen, null ohne Fahrer.
  function kiStartWert(car) {
    if (!kiStaerke(car)) return null;
    return kiKlemme(NF_TYP[kiPerson(car).typ.id].start + (kiZufall01(kiName(car), 'start') - 0.5) * 0.16, 0, 1);
  }
  // Der Fahrertyp fuer Rennuebersicht und Startaufstellung. Mit Drivatar faehrt dort eine echte Person, ihr Name steht schon da.
  function kiTypKurz(car) {
    if (!kiStaerke(car) || (typeof dvWahlImTakt === 'function' && dvWahlImTakt(car))) return '';
    return t(kiPerson(car).typ.name);
  }
  // Wer sitzt in diesem virtuellen Gegner? Faehrt das Modell als NPC in der Garage, dann dessen Fahrer, sonst immer derselbe zu Auto und
  // Lackierung. belegt: Set der schon vergebenen Garagenautos (zwei gleiche Modelle, zwei Fahrer).
  function kiFahrerVirtuell(auto, livree, belegt) {
    const echt = garage.find((c) => c.role === 'ghost' && !c.sim && !(belegt && belegt.has(c)) && c.modellId && lcEchtAutoFuer(carModellWert(c.modellId)) === auto);
    if (echt) { if (belegt) belegt.add(echt); const P = kiPerson(echt); return { typ: P.typ.id, werte: P, echt }; }
    const name = auto + '|' + (livree || ''), typ = kiTypAusName(name);
    return { typ, werte: kiFahrerWerte(name, typ), echt: null };
  }
  function kiPersonSetzen(car, aenderung) {
    const id = kiAutoId(car);
    if (!id) return;
    const d = kiD();
    if (aenderung === null) delete d.personen[id];
    else {
      const neu = Object.assign({}, d.personen[id] || {}, aenderung);
      // undefined = zurueck auf den Wert aus dem Namen
      Object.keys(neu).forEach((k) => { if (neu[k] === undefined) delete neu[k]; });
      d.personen[id] = neu;
    }
    kiSchmutzig = true; kiSichern();
    if (car.kiZ) car.kiZ.P = null;
    if (car.ghost && typeof charakterZiehen === 'function') car.ghost.charakter = charakterZiehen(car);
  }
  function kiAn(car) { return kiStaerke(car) > 0; }

  // ---- Streckengedaechtnis ----
  function kiSpeicher(car, anlegen) {
    const sk = kiStreckeKey(), id = kiAutoId(car);
    if (!sk || !id || car.sim) return null;
    const n = currentTrackTiles.length;
    const d = kiD();
    let s = d.strecken[sk];
    if (!s) { if (!anlegen) return null; s = d.strecken[sk] = { datum: Date.now(), fahrer: {} }; }
    let m = s.fahrer[id];
    if (!m || !Array.isArray(m.f) || m.f.length !== n) {
      if (!anlegen) return null;
      m = s.fahrer[id] = { f: new Array(n).fill(KI_SICHT), ab: new Array(n).fill(0), runden: 0, rivalen: {} };
    }
    s.datum = Date.now();
    return m;
  }
  function kiWissen(m) {
    if (!m || !m.f.length) return 0;
    const mittel = m.f.reduce((a, b) => a + b, 0) / m.f.length;
    return kiKlemme((mittel - KI_SICHT) / (1.0 - KI_SICHT), 0, 1);
  }
  function kiZustand(car) {
    if (!car.kiZ || car.kiZ.id !== kiAutoId(car)) {
      car.kiZ = { id: kiAutoId(car), P: null, kachel: null, offsVor: null, vorsichtBis: 0, zoegernBis: 0, druckSeit: 0,
                  vorn: null, nah: null, nahAt: 0, phase: kiZufall01(kiAutoId(car) || 'x', 'phase') * 6.28, faktor: 1, letzt: 0 };
    }
    if (!car.kiZ.P) car.kiZ.P = kiPerson(car);
    return car.kiZ;
  }
  function kiNah(car, st, now) {
    if (st.nah && now >= st.nahAt && now - st.nahAt < 220) return st.nah;
    let vorn = null, hinten = null;
    try { vorn = ghostAhead(car); } catch (e) { vorn = null; }
    try { hinten = ghostHinterMir(car); } catch (e) { hinten = null; }
    st.nah = { vorn, hinten }; st.nahAt = now;
    return st.nah;
  }
  // Nur bei Gruen im laufenden Rennen, nicht in der Box und nicht in der Startrunde.
  function kiLage(car) {
    try {
      if (raceState !== 'racing' && raceState !== 'finishing' && !(car.sim && typeof simAn === 'function' && simAn())) return false;   // v2.1.36: auch in der Rennsimulation
      if (flagState !== 'green' || raceFormationLap) return false;
    } catch (e) { return false; }
    return !(car.ghost && car.ghost.pit);
  }

  // Beim Wechsel auf eine neue Kachel: die gerade gefahrene bewerten, Gegner nachfuehren.
  function kiKachel(car, st, k, n, now, voll) {
    const P = st.P;
    const offs = (car.race && car.race.offLap) || 0;
    if (st.offsVor === null) st.offsVor = offs;
    const ab = offs > st.offsVor;
    // Abgeflogen: die naechsten Sekunden vorsichtig.
    if (ab) st.vorsichtBis = now + 3500 + 3000 * (1 - P.nerven);
    const m = voll ? kiSpeicher(car, true) : null;
    if (!m) { st.offsVor = offs; return; }
    if (ab) {
      // Und Kachel und Anfahrt merken.
      m.ab[k] = Math.min(9, (m.ab[k] || 0) + 1);
      m.f[k] = Math.max(0.88, m.f[k] * 0.95);
      const vor = (k - 1 + n) % n;
      m.f[vor] = Math.max(0.90, m.f[vor] * 0.97);
    } else {
      // Sauber: etwas mehr Vertrauen, erst zuegig, dann in Zehnteln. Wo er schon abflog, liegt die Decke tiefer.
      const decke = 1.0 + 0.04 * P.mut - 0.02 * Math.min(3, m.ab[k] || 0) / 3;
      const schritt = (m.f[k] < 0.98 ? 0.010 : 0.003) * P.lernrate;
      m.f[k] = Math.min(decke, m.f[k] + schritt);
    }
    st.offsVor = offs;
    if (k === n - 1) m.runden = (m.runden || 0) + 1;
    // Gegner: war er eben dicht vor mir und ist jetzt dicht hinter mir?
    st.nah = null;
    const nah = kiNah(car, st, now);
    const vornId = nah.vorn && nah.vorn.gap < 2.2 ? kiAutoId(nah.vorn.car) : null;
    const hintenId = nah.hinten && nah.hinten.gap < 2.2 ? kiAutoId(nah.hinten.car) : null;
    if (st.vorn && hintenId === st.vorn && vornId !== st.vorn) {
      const r = m.rivalen[st.vorn] || (m.rivalen[st.vorn] = { vorbei: 0, verloren: 0, zone: {} });
      r.vorbei++; r.zone[k] = (r.zone[k] || 0) + 1;
      const anderer = garage.find((c) => kiAutoId(c) === st.vorn);
      if (anderer && kiStaerke(anderer) === 2) {
        const m2 = kiSpeicher(anderer, true);
        if (m2) { const r2 = m2.rivalen[st.id] || (m2.rivalen[st.id] = { vorbei: 0, verloren: 0, zone: {} }); r2.verloren++; }
      }
    }
    st.vorn = vornId;
    kiSchmutzig = true;
  }

  // ---- Der Haken: Faktor auf das Zieltempo eines NPCs (ghostTick, 90-ghosts.js) ----
  function kiTempo(car) {
    // v1.7.78: Drivatar (98p-drivatar.js). v1.8.151: nicht mehr hier, sondern am Ende der Tempokette in ghostTick
    // (dvZielTempo), damit Kurven- und Haarnadel-Deckel ihn nicht wieder auf das Mittel-Tempo druecken.
    const stark = car && car.ghost ? kiStaerke(car) : 0, voll = stark === 2;
    if (!stark || !kiLage(car)) return 1;
    // Ein Drivatar faehrt die Runde einer Person mit deren eigener Streuung; der dezente Fahrer redet da nicht hinein.
    if (!voll && typeof dvWahlImTakt === 'function' && dvWahlImTakt(car)) return 1;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const ti = car.ghost.tileIndex;
    if (!n || ti === null || ti === undefined) return 1;
    const now = rennZeitJetzt();   // v2.1.36: die Renn-Uhr (vorher performance.now), eine Pause zaehlt nicht mit
    const st = kiZustand(car);
    const dt = st.letzt ? Math.max(0, Math.min(0.2, (now - st.letzt) / 1000)) : 0.045;
    st.letzt = now;
    const k = ((ti % n) + n) % n;
    if (st.kachel !== null && st.kachel !== k) kiKachel(car, st, st.kachel, n, now, voll);
    st.kachel = k;
    const m = voll ? kiSpeicher(car, true) : null;
    const P = st.P;
    let f = 1;
    // 1. was er ueber diese Kachel weiss (und schon ueber die naechste)
    if (m) f *= 0.6 * m.f[k] + 0.4 * m.f[(k + 1) % n];
    // 2. das Menschliche
    st.phase += dt * (0.05 + 0.04 * P.mut);
    const welle = 0.02 * (1 - P.konstanz) * Math.sin(st.phase);
    // Dezent: dieselbe Welle halb so hoch, dazu Grundabstand unterhalb der Stufe nach Mut und Pflege (nie ueber 1,0).
    f *= voll ? 1 + welle : (1 - 0.01 * (1 - P.konstanz) + welle / 2) * (1 - 0.022 * (1 - P.mut) - 0.008 * P.pflege);
    const nah = kiNah(car, st, now);
    const hintenNah = nah.hinten && nah.hinten.gap < 0.7;
    const vornNah = nah.vorn && nah.vorn.gap < 2.5;
    if (hintenNah) {
      if (!st.druckSeit) st.druckSeit = now;
      if (now - st.druckSeit > 5000) {
        if (now > st.zoegernBis && Math.random() < dt * 0.05 * (1 - P.nerven)) st.zoegernBis = now + 450;
        else if (voll && P.nerven > 0.6) f *= 1.008;
      }
    } else st.druckSeit = 0;
    if (now < st.zoegernBis) f *= 0.92;
    if (now < st.vorsichtBis) f *= 0.96;
    const allein = (!nah.vorn || nah.vorn.gap > 2.2) && (!nah.hinten || nah.hinten.gap > 2.2);
    if (allein && (car.ghost.laps || 0) >= 2) f *= 1 - 0.014 * P.pflege;
    // 3. Gegner: angreifen, wo es schon geklappt hat; Geduld, wo es nie klappt
    if (vornNah && m) {
      const r = m.rivalen[kiAutoId(nah.vorn.car)];
      if (r) {
        const hier = (r.zone[k] || 0) + (r.zone[(k + 1) % n] || 0);
        if (hier > 0) f *= 1.01 + 0.006 * Math.min(3, hier) * (0.5 + 0.5 * P.mut);
        else if (r.verloren > r.vorbei + 2) f *= 0.992;
      } else if (nah.vorn.gap < 1.2) f *= 1 + 0.008 * P.mut;
    }
    f = kiKlemme(f, KI_GRENZE[0], voll ? KI_GRENZE[1] : 1);
    st.faktor = f;
    return f;
  }

  // ---- Das Fenster (wie das Setup, 98i-setup.js) ----
  const kiStil = document.createElement('style');
  kiStil.textContent = `
    .ki-fenster .k-pause-dialog { width: min(620px, 94vw); max-height: 94vh; overflow-y: auto; box-sizing: border-box; }
    .ki-fenster .ki-kopf { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .ki-fenster .ki-kopf .wip-tag, .gar-a-ki .wip-tag { margin-left: 6px; font-size: 9px; vertical-align: 1px; }
    .ki-fenster .k-pause-dialog p.ki-typ { display: block; margin: 0 0 4px; font-size: 13px; }
    .ki-fenster .gk-zeile { font-size: 15px; }
    .ki-fenster .gk-zeile .gk-l { letter-spacing: .08em; text-transform: uppercase; font-size: 13px; }
    .ki-fenster .gk-w > b { width: auto; min-width: 8em; text-align: center; font-variant-numeric: tabular-nums; }
    .ki-fenster .ki-balken { display: inline-block; width: 5em; height: .45em; margin-right: .5em; vertical-align: middle;
      background: rgba(255,255,255,.13); position: relative; }
    .ki-fenster .ki-balken > i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--k-blau, #00a3e0); }
    .ki-fenster.ki-aus .gk-zeile.ki-wert { opacity: .55; }
    .ki-fenster .ki-wissen { margin: 4px 0; font-size: 13px; color: var(--muted); }
    .ki-fenster .ki-wissen ul { margin: 2px 0 0 1.2em; padding: 0; }
    .ki-fenster .ki-knoepfe { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
    .ki-fenster .opt-row.menu-nav-sel { outline: 2px solid #fff; outline-offset: -2px; }
    .ki-fenster .k-pause-dialog .opt-info-btn { width: 16px; height: 16px; min-height: 16px; padding: 0; margin-left: 6px;
      text-align: center; justify-content: center; border: 1px solid var(--border); border-radius: 50%; background: var(--panel);
      color: var(--muted); font: italic 11px/1 Georgia, serif; letter-spacing: 0; text-transform: none; }
    .ki-fenster .k-pause-dialog .opt-info-btn:hover { color: var(--ink); border-color: var(--muted); background: var(--panel); }
    @media (min-width: 700px) { .ki-fenster .ki-knoepfe { flex-direction: row; } .ki-fenster .ki-knoepfe .opt-row { flex: 1; }
      .ki-fenster .ki-knoepfe button { width: 100%; } }
    @media (max-height: 420px) {
      .ki-fenster .k-pause-dialog { padding: 6px 12px 8px; gap: 2px; max-height: 98vh; }
      .ki-fenster .k-pause-dialog h2 { font-size: 14px; margin: 0; }
      .ki-fenster .gk-zeile { padding: 0 4px; font-size: 13px; }
      .ki-fenster .gk-zeile .gk-l { font-size: 11px; }
      .ki-fenster .ki-typ, .ki-fenster .ki-wissen { font-size: 11px; margin: 0; }
      .ki-fenster .ki-knoepfe { flex-direction: row; } .ki-fenster .ki-knoepfe .opt-row { flex: 1; }
    }
  `;
  document.head.appendChild(kiStil);
  const kiFenster = document.createElement('div');
  kiFenster.className = 'k-pause ki-fenster';
  kiFenster.id = 'ki-fenster';
  kiFenster.hidden = true;
  kiFenster.setAttribute('data-i18n-skip', '');
  kiFenster.setAttribute('role', 'dialog');
  kiFenster.setAttribute('aria-modal', 'true');
  kiFenster.innerHTML = '<div class="k-pause-dialog" id="ki-dialog"></div>';
  document.body.appendChild(kiFenster);
  kiFenster.addEventListener('click', (e) => { if (e.target === kiFenster) kiSchliessen(); });
  let kiFensterAuto = null;

  // Ueber das Element und nicht ueber die Konstante: das Steuerkreuz (50b-menu-nav.js) fragt schon beim Laden.
  function kiFensterOffen() { const f = document.getElementById('ki-fenster'); return !!(f && !f.hidden); }
  function kiOeffnen(car) {
    if (!car || car.role !== 'ghost' || !kiAutoId(car)) return false;
    kiFensterAuto = car;
    kiFenster.hidden = false;
    kiZeichnen();
    if (typeof menuNavEnsureContext === 'function') {
      menuNavEnsureContext();
      menuNavIndex = 0; menuNavGezeigt = true; menuNavArmed = false;
      menuNavRender();
    }
    return true;
  }
  function kiSchliessen() {
    if (kiFenster.hidden) return false;
    kiFenster.hidden = true;
    kiFensterAuto = null;
    if (typeof renderGarage === 'function') renderGarage();
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    return true;
  }
  function kiWertZeile(klasse, titel, erkl, wertHtml, zurueck, vor) {
    const z = garWertZeile(titel, '', zurueck, vor);
    z.classList.add(klasse);
    const l = z.querySelector('.gk-l');
    l.classList.add('opt-label');
    const sm = document.createElement('small');
    sm.textContent = erkl;
    l.appendChild(sm);
    z.querySelector('b').innerHTML = wertHtml;
    return z;
  }
  function kiZeichnen() {
    const car = kiFensterAuto;
    const d = $('ki-dialog');
    if (!car || !d) return;
    if (garage.indexOf(car) < 0 || car.role !== 'ghost') { kiSchliessen(); return; }
    const P = kiPerson(car), stark = kiStaerke(car), eigen = kiStaerkeEigen(car);
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const scroll = d.scrollTop;
    kiFenster.classList.toggle('ki-aus', !stark);
    d.innerHTML = '';
    const h = document.createElement('h2');
    h.className = 'ki-kopf';
    h.innerHTML = esc(t('KI-Persönlichkeit')) + ' &middot; <span>' + esc(kiAutoName(car)) + '</span> <span class="wip-tag">WIP</span>';
    d.appendChild(h);
    const typ = document.createElement('p');
    typ.className = 'muted ki-typ';
    typ.textContent = t(P.typ.name) + ': ' + t(P.typ.text);
    d.appendChild(typ);
    // Vorgabe (aus den Optionen), aus, dezent, ausgepraegt
    const STUFEN = [undefined, 0, 1, 2], stufe = (r) => { const i = eigen === null ? 0 : eigen + 1; kiPersonSetzen(car, { an: STUFEN[(i + r + 4) % 4] }); kiZeichnen(); };
    d.appendChild(kiWertZeile('ki-an', t('Menschliche KI'),
      t('Die Vorgabe steht in den Optionen unter NPC-Fahrer. Dezent: Das Tempo schwankt leicht, der Fahrer zögert unter Druck, wird nach einem Abflug vorsichtig und schont allein die Reifen, ist aber nie schneller als die eingestellte Stufe. Ausgeprägt: Dazu lernt er die Strecke Teil für Teil, merkt sich Abflüge und Überholstellen und fährt mit 85 bis 104 % der Stufe. Unter Gelb, in der Box und in der Startrunde gilt es nicht.'),
      esc(eigen === null ? t('Vorgabe') + ' (' + t(KI_STAERKEN[stark]) + ')' : t(KI_STAERKEN[stark])), () => stufe(-1), () => stufe(1)));
    // Der Fahrertyp: einer von fuenf, setzt die fuenf Werte darunter
    const typWahl = (r) => {
      const neu = KI_TYPEN[(KI_TYPEN.indexOf(P.typ) + r + KI_TYPEN.length) % KI_TYPEN.length].id;
      kiPersonSetzen(car, { typ: neu === kiTypAusName(kiName(car)) ? undefined : neu, mut: undefined, konstanz: undefined, nerven: undefined, lern: undefined, pflege: undefined });
      kiZeichnen();
    };
    d.appendChild(kiWertZeile('ki-fahrertyp', t('Fahrertyp'),
      t('Kommt aus dem Namen des Autos und bleibt gleich. Fährt dasselbe Modell virtuell als Gegner mit, sitzt dort derselbe Fahrer. Eine andere Wahl setzt die fünf Eigenschaften unten neu.'),
      esc(t(P.typ.name)), () => typWahl(-1), () => typWahl(1)));
    if (typeof dvKiZeilen === 'function') dvKiZeilen(car, d, esc);   // v1.7.78
    // Die fuenf Eigenschaften
    KI_EIGENSCHAFTEN.forEach((e) => {
      const w = P[e.id];
      const setze = (dw) => { kiPersonSetzen(car, { [e.id]: Math.round(kiKlemme(w + dw, 0, 1) * 10) / 10 }); kiZeichnen(); };
      const z = kiWertZeile('ki-wert', t(e.name), t(e.text),
        '<span class="ki-balken"><i style="width:' + Math.round(w * 100) + '%"></i></span>' + Math.round(w * 100) + ' %',
        () => setze(-0.1), () => setze(0.1));
      z.dataset.feld = e.id;
      d.appendChild(z);
    });
    // Was das im Rennen heisst (kiCharakter)
    if (stark) {
      const c = kiCharakter(car), p = (x) => Math.round(x * 100), w = document.createElement('div');
      w.className = 'ki-wissen ki-wirkung';
      w.textContent = t('Im Rennen: Angriffslust {a} %, Verteidigung {v} %, Fehler {f} %, Abzug in Kurven {k} %').replace('{a}', p(c.angriff)).replace('{v}', p(c.verteidigung))
        .replace('{f}', p(c.fehler)).replace('{k}', p(c.kurvenAbzug))
        + (c.pitVersatz ? ', ' + (c.pitVersatz > 0 ? t('Box {n} Rd. später') : t('Box {n} Rd. früher')).replace('{n}', Math.abs(c.pitVersatz)) : '');
      d.appendChild(w);
    }
    // Streckengedaechtnis
    const m = kiSpeicher(car, false);
    const wissen = document.createElement('div');
    wissen.className = 'ki-wissen';
    if (stark !== 2) wissen.textContent = t('Streckengedächtnis nur bei „Ausgeprägt“.');
    else if (!kiStreckeKey()) wissen.textContent = t('Keine Strecke im Editor.');
    else if (!m) wissen.textContent = t('Kennt diese Strecke noch nicht und beginnt mit Besichtigungstempo.');
    else {
      const gefahr = m.ab.map((x, i) => (x > 0 ? 'T' + (i + 1) : null)).filter(Boolean);
      let txt = t('Kennt diese Strecke: {p} % · {r} Runden').replace('{p}', Math.round(kiWissen(m) * 100)).replace('{r}', m.runden || 0);
      txt += ' · ' + (gefahr.length ? t('vorsichtig bei {k}').replace('{k}', gefahr.slice(0, 6).join(', ')) : t('noch kein Abflug'));
      wissen.textContent = txt;
      const rivalen = Object.keys(m.rivalen);
      if (rivalen.length) {
        const ul = document.createElement('ul');
        rivalen.forEach((id) => {
          const r = m.rivalen[id];
          const c = garage.find((x) => kiAutoId(x) === id);
          const li = document.createElement('li');
          li.textContent = t('{n}: {v}× überholt, {l}× verloren').replace('{n}', c ? kiAutoName(c) : '?')
            .replace('{v}', r.vorbei).replace('{l}', r.verloren);
          ul.appendChild(li);
        });
        wissen.appendChild(ul);
      }
    }
    d.appendChild(wissen);
    // Knoepfe
    const knoepfe = document.createElement('div');
    knoepfe.className = 'ki-knoepfe';
    const knopf = (act, txt, fn, aus) => {
      const z = document.createElement('div');
      z.className = 'opt-row opt-breit';
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.act = act; b.textContent = txt; b.disabled = !!aus;
      b.onclick = (ev) => { ev.stopPropagation(); fn(); };
      z.appendChild(b);
      knoepfe.appendChild(z);
    };
    knopf('ki-standard', t('Eigenschaften aus dem Namen'), () => { kiPersonSetzen(car, { typ: undefined, mut: undefined, konstanz: undefined, nerven: undefined, lern: undefined, pflege: undefined }); kiZeichnen(); });
    knopf('ki-vergessen', t('Strecke vergessen'), () => {
      const sk = kiStreckeKey(), dd = kiD();
      if (sk && dd.strecken[sk]) { delete dd.strecken[sk].fahrer[kiAutoId(car)]; kiSchmutzig = true; kiSichern(); }
      kiZeichnen();
    }, !m);
    if (typeof dvLadenKnopf === 'function') dvLadenKnopf(knopf);   // v1.7.78
    knopf('ki-zu', t('Schließen'), kiSchliessen);
    d.appendChild(knoepfe);
    // Erklaerungen nur hinter dem (i), wie ueberall (98c-opt-info.js).
    if (typeof optInfoEinrichten === 'function') optInfoEinrichten();
    d.scrollTop = scroll;
  }
  function kiGarageZeile(car) {
    if (!car || car.role !== 'ghost' || !kiAutoId(car)) return null;
    const z = document.createElement('div');
    z.className = 'opt-row opt-breit gar-a-aktion gar-a-ki';
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.act = 'ki';
    const dvx = typeof dvWahl === 'function' ? dvWahl(car) : null, stark = kiStaerke(car);
    const typ = stark && !(dvx && stark === 1) ? t(kiPerson(car).typ.name) : dvx ? '' : t('Aus');   // dezent und mit Drivatar faehrt die Person allein
    b.appendChild(document.createTextNode(t('KI-Persönlichkeit') + ' · ' + typ + (dvx ? (typ ? ' + ' : '') + t('Drivatar') + ' ' + dvx.fahrer : '')));
    const w = document.createElement('span');
    w.className = 'wip-tag';
    w.textContent = 'WIP';
    b.appendChild(w);
    b.onclick = (e) => { e.stopPropagation(); kiOeffnen(car); };
    z.appendChild(b);
    return z;
  }
  i18nOnLangChange(() => { if (kiFensterOffen()) kiZeichnen(); });

  // ---- Selbsttests ----
  function kiTestRahmen(fn) {
    let roh = null;
    try { roh = localStorage.getItem(KI_STORE); } catch (e) { roh = null; }
    const merk = { auf: garAufAuto, virt: garVirtuellAuf, kam: garKameraAuf, tiles: currentTrackTiles, rs: raceState, fs: flagState, daten: kiDaten };
    const probe = { role: 'ghost', device: { id: 'probe-ki-npc', name: 'Probe KI' }, alias: 'KI Probe', colorId: 'gelb',
                    sim: false, testSenke: [], probe: true, ghost: { tileIndex: 0, laps: 0 }, race: { offLap: 0 } };
    const f = [];
    const aufraeumen = () => {
      kiFenster.hidden = true; kiFensterAuto = null;
      const i = garage.indexOf(probe); if (i >= 0) garage.splice(i, 1);
      garAufAuto = merk.auf; garVirtuellAuf = merk.virt; garKameraAuf = merk.kam; currentTrackTiles = merk.tiles;
      raceState = merk.rs; flagState = merk.fs;
      try { if (roh === null) localStorage.removeItem(KI_STORE); else localStorage.setItem(KI_STORE, roh); } catch (e) { /* privat */ }
      kiDaten = merk.daten; kiSchmutzig = false;
      renderGarage();
      if (typeof menuNavEnsureContext === 'function') menuNavEnsureContext();
    };
    try {
      try { localStorage.removeItem(KI_STORE); } catch (e) { /* privat */ }
      kiDaten = null;
      garage.push(probe);
      fn(f, probe);
    } catch (e) { f.push('Fehler: ' + e.message); }
    aufraeumen();
    return f;
  }

  stAdd('KI-Persoenlichkeit v1.5: Knopf je NPC (WIP), Fenster mit fuenf Eigenschaften, ab Werk dezent', () => {
    const merkF = ghostCfg.fahrer; ghostCfg.fahrer = 1;
    const f = kiTestRahmen((f, car) => {
      garAufAuto = car; garVirtuellAuf = false; garKameraAuf = false; renderGarage();
      const b = $('gar-list').querySelector('.gar-a-rechts [data-act="ki"]');
      if (!b) { f.push('kein KI-Knopf beim NPC'); return; }
      if (!b.querySelector('.wip-tag')) f.push('Knopf ohne WIP');
      if (kiStaerke(car) !== 1 || b.textContent.indexOf(t(kiPerson(car).typ.name)) < 0) f.push('ab Werk nicht dezent: ' + kiStaerke(car) + ', ' + b.textContent);
      if (kiTempo(car) !== 1) f.push('ohne Rennen Faktor ' + kiTempo(car));
      b.click();
      if (!kiFensterOffen()) { f.push('Klick oeffnet nicht'); return; }
      if (typeof menuNavContainer === 'function' && menuNavContainer() !== $('ki-fenster')) f.push('Steuerkreuz bleibt in der Garage');
      const felder = [...$('ki-dialog').querySelectorAll('.ki-wert')].map((z) => z.dataset.feld).join(',');
      if (felder !== 'mut,konstanz,nerven,lern,pflege') f.push('Felder: ' + felder);
      if ([...$('ki-dialog').querySelectorAll('.opt-label small')].some((x) => !x.classList.contains('opt-info-versteckt'))) f.push('Erklaertext sichtbar statt hinter dem (i)');
      const vorher = kiPerson(car).mut;
      $('ki-dialog').querySelector('.ki-wert[data-feld="mut"] [data-d="1"]').click();
      const nachher = kiPerson(car).mut;
      if (Math.abs(nachher - Math.min(1, vorher + 0.1)) > 1e-9) f.push('Mut ' + vorher + ' -> ' + nachher);
      // Vorgabe, aus, dezent, ausgepraegt, wieder Vorgabe
      const st = [kiStaerkeEigen(car)];
      for (let i = 0; i < 4; i++) { $('ki-dialog').querySelector('.ki-an [data-d="1"]').click(); st.push(kiStaerkeEigen(car)); }
      if (st.join() !== ',0,1,2,') f.push('Stufen ' + st.join());
      $('ki-dialog').querySelector('.ki-an [data-d="-1"]').click();
      if (kiStaerke(car) !== 2) f.push('zurueck fuehrt nicht auf ausgepraegt: ' + kiStaerke(car));
      // Bleibt gespeichert, auch nach dem Neuladen der Ablage. Die alte Ablage (true/false) gilt weiter.
      kiSichern(); kiDaten = null;
      if (kiStaerke(car) !== 2 || Math.abs(kiPerson(car).mut - nachher) > 1e-9) f.push('nicht gespeichert');
      kiPersonSetzen(car, { an: false }); if (kiAn(car)) f.push('alt aus wirkt noch'); kiPersonSetzen(car, { an: true }); if (kiStaerke(car) !== 2) f.push('alt an ist nicht ausgepraegt');
      $('ki-dialog').querySelector('[data-act="ki-standard"]').click();
      if (Math.abs(kiPerson(car).mut - kiVorgabe(car).mut) > 1e-9) f.push('Standard stellt Mut nicht zurueck');
      if (!kiAn(car)) f.push('Standard schaltet die KI aus');
      if (typeof konsoleZurueck === 'function' && (!konsoleZurueck() || kiFensterOffen())) f.push('Kreis schliesst nicht');
      // Spieler haben keinen KI-Knopf.
      car.role = 'player'; renderGarage();
      if ($('gar-list').querySelector('.gar-a-rechts [data-act="ki"]')) f.push('Spieler hat einen KI-Knopf');
      car.role = 'ghost';
    });
    ghostCfg.fahrer = merkF;
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'NPC-Knopf mit WIP, ab Werk dezent, vier Stufen je Auto, fuenf Eigenschaften, gespeichert, Kreis schliesst' };
  });

  stAdd('KI-Persoenlichkeit v1.5: lernt die Strecke, Abflug kostet, Faktor bleibt in 0,85 bis 1,04, nie unter Gelb', () => {
    const f = kiTestRahmen((f, car) => {
      const tl = codeToTrack('SSLLSSLL').tiles;
      currentTrackTiles = tl;
      kiPersonSetzen(car, { an: true, mut: 1, konstanz: 1, nerven: 1, lern: 1, pflege: 0 });
      raceState = 'racing'; flagState = 'green';
      const n = tl.length;
      // Fuenf saubere Runden: das Wissen steigt.
      for (let r = 0; r < 5; r++) for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; kiTempo(car); }
      const m = kiSpeicher(car, false);
      if (!m) { f.push('kein Gedaechtnis angelegt'); return; }
      const w1 = kiWissen(m);
      if (!(w1 > 0.3)) f.push('lernt nicht: Wissen ' + w1.toFixed(2));
      if (m.runden < 4) f.push('Runden ' + m.runden);
      // Abflug auf Kachel 2.
      const vor = m.f[2];
      car.ghost.tileIndex = 2; kiTempo(car);
      car.race.offLap = 1;
      car.ghost.tileIndex = 3; kiTempo(car);
      if (!(m.f[2] < vor) || !(m.ab[2] >= 1)) f.push('Abflug ohne Folge: ' + vor + ' -> ' + m.f[2]);
      // Grenzen ueber viele Aufrufe.
      let lo = 9, hi = 0;
      for (let i = 0; i < 400; i++) { car.ghost.tileIndex = i % n; const x = kiTempo(car); lo = Math.min(lo, x); hi = Math.max(hi, x); }
      if (lo < KI_GRENZE[0] - 1e-9 || hi > KI_GRENZE[1] + 1e-9) f.push('Faktor ' + lo.toFixed(3) + '..' + hi.toFixed(3));
      // Unter Gelb: 1.
      flagState = 'yellow';
      if (kiTempo(car) !== 1) f.push('unter Gelb ' + kiTempo(car));
      flagState = 'green'; raceState = 'idle';
      if (kiTempo(car) !== 1) f.push('ohne Rennen ' + kiTempo(car));
      // Gespeichert je Strecke.
      kiSchmutzig = true; kiSichern(); kiDaten = null;
      if (!kiSpeicher(car, false)) f.push('Gedaechtnis nicht gespeichert');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'lernt, Abflug kostet, Grenzen gehalten, unter Gelb und ohne Rennen 1, je Strecke gespeichert' };
  });
