  // ===== SELBSTTESTS: DER FAHRER IM VIRTUELLEN GEGNER (60d6-npc-fahrer.js), v2.1.24 =====
  // BESTELLT (28.12.2026): "Dann mache das virtuelle NPC Verhalten so realistisch wie möglich".
  // Ganze Rennen mit gestellter Uhr und festem Zufall, ohne Bild und Ton; danach steht alles wieder wie vorher.
  // o: { bahn: Streckencode oder geladene freie Strecke, n: Gegner, stufe, saat, wetter, box: Boxenstopps an, runden }
  function nfPruefstand(o, fn) {
    const alt = Object.assign({}, VF), e = physEngine, m = { rnd: Math.random, zeit: rennZeitJetzt, hud: showHudToast, pad: padRumble, fx: playCrashFxStaerke, klang: crashKlang, funken: vfUltraFunken, box: boxNpc, stufe: vfNpcStufe, hand: vfHandling, zahl: vfNpcAnzahl,
      dv: vfDvListe, daten: vfModellDaten, stimme: vfNpcStimmeVorladen, boxAn: vfNpcBoxAn, schaden: vfSchadenAn, wetter: weather, rs: raceState, flag: flagState, form: raceFormationLap, kmh: e.state.speedKmh, top: e.config.topSpeedKmh, seite: VF_BOX_SEITE, drain: fuelDrainPerSec, reifen: tyres, eff: e.config.tyreEffect };
    let s = ((o.saat || 1) * 7919 + 13) | 0; const u = { T: 5000000, t: 0, nn: 0, kontakte: 0, hart: 0, spieler: 0, spielerHart: 0, neben: 0, dreher: 0, paare: [] }, zuletzt = {};
    try {
      Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      rennZeitJetzt = () => u.T; showHudToast = padRumble = playCrashFxStaerke = crashKlang = vfUltraFunken = boxNpc = vfNpcStimmeVorladen = () => {};
      vfNpcStufe = () => o.stufe || 'leicht'; vfHandling = () => 'gt3'; vfNpcAnzahl = () => o.n; vfDvListe = () => []; vfModellDaten = () => new Promise(() => {}); vfNpcBoxAn = () => !!o.box; vfSchadenAn = () => true;
      weather = o.wetter || 'dry'; raceState = 'racing'; flagState = 'green'; raceFormationLap = false; e.config.topSpeedKmh = 4; e.config.tyreEffect = 1; fuelDrainPerSec = 1;
      const F = typeof o.bahn === 'object' ? o.bahn : null, tiles = F ? F.tiles : codeToTrack(o.bahn).tiles; VF_BOX_SEITE = F ? F.seite || -1 : -1;
      const pts = vfSchliessstelle(F ? F.pts : trackCenterline(tiles)), nrm = trackNormals(pts), bg = vfNpcBogen(pts), bu = vfBoxBucht(pts, tiles); let bm = 0; for (const b of bu.b) bm = Math.max(bm, b || 0);
      Object.assign(VF, { pts, nrm, tiles, zielIdx: 0, gegen: false, frei: F, gel: null, npcBogen: bg.bogen, npcRunde: bg.runde, npcIdeal: null, npcKorr: null, hubschrauber: false, zuschauer: false, mpHostNpc: false, mpGitter: null, modus: 'laps', limit: o.runden || 50,
        laedt: false, ampel: null, ampelAn: 0, extern: null, schicht: null, aktiv: false, tprog: {}, gl: null, npcs: [], weg: 0, runden: 0, fort: 0, idx: 0, modell: null, p2: null, rauch: [], npcCrashBis: 0, npcVerbremserBis: 0, rennenEnde: false, x: 1e6, y: 1e6, h: 0,
        boxBucht: bu, boxMax: bm, boxN: bm > 0 ? bu.b.filter((x) => (x || 0) > bm * 0.5).length : 0, boxSeite: VF_BOX_SEITE, npcBoxOrt: null, npcBoxPfad: null });
      VF.tempoFaktor = vfTempoFaktor(F); vfNpcStarten({}, 0);
      const I = vfNpcIdeallinie(pts, nrm), K = vfPfadK(), halb = vfHalbW();
      Object.assign(u, { I, K, halb, R: I.runde, N: VF.npcs, pts, nrm });
      // Der gestellte Spieler steht auf der Ideallinie bei der Bogenlaenge s0.
      u.spielerSteht = (s0) => { const p = vfNpcIdealPunkt(I, s0, 0, {}), q = vfNpcIdealPunkt(I, s0 + 3, p.j, {}); VF.x = p.cx + p.nx * p.q; VF.y = p.cy + p.ny * p.q; VF.h = Math.atan2(q.cx + q.nx * q.q - VF.x, -(q.cy + q.ny * q.q - VF.y)) * 180 / Math.PI; VF.idx = p.j; VF.fort = s0 / I.runde; VF.aktiv = true; VF.tprog = null; e.state.speedKmh = 0; };
      const trifft = (a, b) => (Math.abs(a.x - b.x) > 14 || Math.abs(a.y - b.y) > 14 ? null : vfKontakt2(a.x, a.y, a.h, VF_AUTO.L, VF_AUTO.B, b.x, b.y, b.h, VF_AUTO.L, VF_AUTO.B));
      const tempo = (a) => { const h = a.h * Math.PI / 180, v = (a === VF ? 0 : a.kmh || 0) * K, vy = a === VF ? 0 : a.vy || 0; return [Math.sin(h) * v + Math.cos(h) * vy, -Math.cos(h) * v + Math.sin(h) * vy]; };
      const zaehle = (a, b, key, sp) => { const k = trifft(a, b); if (!k) return; const va = tempo(a), vb = tempo(b), v = -((va[0] - vb[0]) * k.nx + (va[1] - vb[1]) * k.ny) / nfMeter(); if (v > 0.3 && !(u.t - (zuletzt[key] || -9) < 1)) { if (sp) { u.spieler++; if (v > 2) u.spielerHart++; } else { u.kontakte++; if (v > 2) { u.hart++; u.paare.push([+u.t.toFixed(1), key, +v.toFixed(1), !!((a.box && a.box.phase) || (b.box && b.box.phase))]); } } } zuletzt[key] = u.t; };
      // Rechnet s Sekunden in Bildern zu 1/60 s; bricht ab, sobald jeBild() wahr liefert. Rueckgabe: vergangene Sekunden.
      u.lauf = (sek, jeBild) => {
        const dt = 1 / 60, z = Math.round(sek * 60);
        for (let i = 1; i <= z; i++) {
          u.T += dt * 1000; u.t += dt; vfNpcVerkehrPlanen(dt);
          for (const q of u.N) { if (q.raus) vfNpcRausSchritt(q, dt); else vfNpcSteuern(q, dt, pts, nrm); }
          for (let a = 0; a < u.N.length; a++) { for (let b = a + 1; b < u.N.length; b++) zaehle(u.N[a], u.N[b], a + '-' + b, false); if (VF.aktiv) zaehle(u.N[a], VF, 's' + a, true); if (!u.N[a].raus && !(u.N[a].box && u.N[a].box.phase) && Math.abs(u.N[a].qIst) > halb + 0.3) u.neben += dt; }
          if (VF.aktiv) vfVerkehr(dt); else vfNpcGegenseitig(dt, halb);
          if (jeBild && jeBild(dt)) return i * dt;
        }
        return sek;
      };
      return fn(u);
    } finally {
      for (const k of Object.keys(VF)) if (!(k in alt)) delete VF[k];
      Object.assign(VF, alt);
      Math.random = m.rnd; rennZeitJetzt = m.zeit; showHudToast = m.hud; padRumble = m.pad; playCrashFxStaerke = m.fx; crashKlang = m.klang; vfUltraFunken = m.funken; boxNpc = m.box; vfNpcStufe = m.stufe; vfHandling = m.hand; vfNpcAnzahl = m.zahl; vfDvListe = m.dv; vfModellDaten = m.daten;
      vfNpcStimmeVorladen = m.stimme; vfNpcBoxAn = m.boxAn; vfSchadenAn = m.schaden; weather = m.wetter; raceState = m.rs; flagState = m.flag; raceFormationLap = m.form; e.state.speedKmh = m.kmh; e.config.topSpeedKmh = m.top; VF_BOX_SEITE = m.seite; fuelDrainPerSec = m.drain; tyres = m.reifen; e.config.tyreEffect = m.eff;
    }
  }
  const NF_TEST_BAHN = 'SG2RLGR3LGHLGLJR4G3R2@270', NF_TEST_HAAR = 'SG8R3G9R3', NF_TEST_BOX = 'SRG2R2JGLRHLGRG2RBRGRJH';

  stAdd('NPC-Fahrer v2.1.24: Start - jeder reagiert anders, keiner im selben Bild, im Mittel ein Viertel bis eine halbe Sekunde', () => nfPruefstand({ bahn: NF_TEST_BAHN, n: 7, saat: 3 }, (u) => {
    const f = [], ab = u.N.map(() => null), soll = u.N.map((n) => n.fahrer && n.fahrer.reaktion);
    u.lauf(3, () => { u.N.forEach((n, i) => { if (ab[i] === null && (n.kmh || 0) > 0.02) ab[i] = u.t; }); });
    if (soll.some((x) => !(x >= 0.16))) f.push('Reaktionszeit fehlt: ' + soll.join(' '));
    ab.forEach((x, i) => { if (x === null) f.push('NPC ' + i + ' faehrt nicht los'); else if (Math.abs(x - soll[i]) > 0.08) f.push('NPC ' + i + ': los nach ' + x.toFixed(2) + ' s statt ' + soll[i].toFixed(2)); });
    if (new Set(ab.map((x) => (x || 0).toFixed(2))).size < 5) f.push('zu viele im selben Bild: ' + ab.map((x) => (x || 0).toFixed(2)).join(' '));
    if (u.N.some((n) => !(n.kmh > 0.4))) f.push('nach 3 s noch langsam: ' + u.N.map((n) => (n.kmh || 0).toFixed(2)).join(' '));
    // Viele Fahrer: Mittel und Grenzen der Reaktion, gute Starter schneller als schlechte.
    const gut = [], schlecht = []; for (let i = 0; i < 400; i++) { gut.push(nfFahrer('aggressor').reaktion); schlecht.push(nfFahrer('rookie').reaktion); }
    const mi = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    if (!(mi(gut) > 0.22 && mi(gut) < 0.34 && mi(schlecht) > mi(gut) + 0.04 && mi(schlecht) < 0.48)) f.push('Reaktion im Mittel ' + mi(gut).toFixed(3) + ' / ' + mi(schlecht).toFixed(3));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'los nach ' + ab.map((x) => x.toFixed(2)).join(' ') + ' s; Aggressor im Mittel ' + mi(gut).toFixed(2) + ' s, Rookie ' + mi(schlecht).toFixed(2) + ' s' };
  }));

  stAdd('NPC-Fahrer v2.1.24: ein stehendes Auto auf der Ideallinie wird umfahren, auf der Geraden und in der Haarnadel, ohne Beruehrung und ohne Stau', () => {
    const f = [], aus = [];
    for (const [bahn, wo, saat] of [[NF_TEST_BAHN, 0.42, 1], [NF_TEST_BAHN, 0.12, 2], [NF_TEST_HAAR, 0.5, 1], [NF_TEST_HAAR, 0.93, 2]]) nfPruefstand({ bahn, n: 5, saat }, (u) => {
      const s0 = u.R * wo; u.spielerSteht(s0); const los = u.N.map((n) => n.weg || 0);
      // vorbei: eine ganze Runde und noch einmal am Hindernis vorbei
      const dauer = u.lauf(150, () => u.N.every((n) => n.raus || (n.weg || 0) > u.R + s0 + VF_AUTO.L * 3));
      const fest = u.N.filter((n) => !((n.weg || 0) > u.R + s0)).length, name = bahn.slice(0, 7) + ' bei ' + wo;
      if (fest) f.push(name + ': ' + fest + ' von 5 nach ' + dauer.toFixed(0) + ' s nicht zweimal vorbei');
      if (u.spieler) f.push(name + ': stehendes Auto ' + u.spieler + 'x beruehrt'); if (u.hart) f.push(name + ': ' + u.hart + ' harte Beruehrungen im Feld');
      aus.push(name + ' zweimal vorbei in ' + dauer.toFixed(0) + ' s');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : aus.join(', ') };
  });

  stAdd('NPC-Fahrer v2.1.24: ein Feld faehrt Rennen - Zweikaempfe und Plaetze wechseln, keine harten Beruehrungen, alle bleiben auf der Bahn', () => {
    const f = [], aus = [];
    for (const [bahn, n, saat] of [[NF_TEST_BAHN, 7, 1], [NF_TEST_HAAR, 7, 2], [NF_TEST_BAHN, 14, 3]]) nfPruefstand({ bahn, n, saat }, (u) => {
      let wechsel = 0, folge = null, naechste = 0; const modi = {};
      u.lauf(110, () => {
        if (u.t < naechste) return false; naechste = u.t + 0.5;
        for (const q of u.N) modi[q.duell.modus] = (modi[q.duell.modus] || 0) + 1;
        const neu = u.N.map((_, i) => i).sort((a, b) => (u.N[b].weg || 0) - (u.N[a].weg || 0));
        if (folge && u.t > 8) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (neu.indexOf(folge[a]) > neu.indexOf(folge[b])) wechsel++;
        folge = neu; return false;
      });
      const name = bahn.slice(0, 7) + ' mit ' + n, rd = u.N.map((q) => (q.weg || 0) / u.R);
      if (Math.min(...rd) < 1.5) f.push(name + ': langsamster nur ' + Math.min(...rd).toFixed(2) + ' Runden'); if (u.hart > 1 || u.kontakte > 3) f.push(name + ': ' + u.kontakte + ' Beruehrungen, ' + u.hart + ' ueber 2 m/s');
      if (u.neben > 4) f.push(name + ': ' + u.neben.toFixed(1) + ' s neben der Bahn'); if (!(wechsel >= 1)) f.push(name + ': niemand ueberholt'); if (!(modi.angriff_innen || modi.angriff_aussen)) f.push(name + ': kein Angriff');
      aus.push(name + ': ' + wechsel + ' Platzwechsel, ' + u.kontakte + ' Beruehrungen, ' + u.N.reduce((x, q) => x + (q.fehlerZahl || 0), 0) + ' Fahrfehler');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : aus.join(' | ') };
  });

  stAdd('NPC-Fahrer v2.1.24: Fahrfehler nach Typ, Regen, kalten Reifen und Druck; ohne Fahrer (Studie, gestellte Autos) keiner', () => {
    const f = [], rnd = Math.random, wAlt = weather; let s = 77;
    try {
      Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const quote = (typ, wetter, F2, npc2) => { weather = wetter; let z = 0; const F = Object.assign(nfFahrer(typ), { warm: 1 }, NF_TYP[typ], F2 || {}), npc = Object.assign({ reifen: 0, duell: { modus: 'frei' } }, npc2 || {}); for (let i = 0; i < 20000; i++) { F.sperre = 0; F.vorsicht = 0; nfKurveZiehen(npc, F, { winkel: 60 }); if (F.plan) z++; } return z / 200; };
      const q = { metronom: quote('metronom', 'dry'), veteran: quote('veteran', 'dry'), aggressor: quote('aggressor', 'dry'), rookie: quote('rookie', 'dry') }, regen = quote('rookie', 'rain'), kalt = quote('rookie', 'dry', { warm: 0 }), druck = quote('rookie', 'dry', { druck: 1 }), alt = quote('rookie', 'dry', null, { reifen: 1 });
      if (!(q.metronom > 0.15 && q.metronom < 0.8 && q.metronom < q.aggressor && q.aggressor < q.rookie && q.rookie < 3)) f.push('Reihenfolge der Typen: ' + JSON.stringify(q));
      if (!(regen > q.rookie * 1.6 && kalt > q.rookie * 1.4 && druck > q.rookie * 1.6 && alt > q.rookie * 1.6)) f.push('Regen ' + regen + ', kalt ' + kalt + ', Druck ' + druck + ', alte Reifen ' + alt + ' gegen ' + q.rookie);
      if (NF_NEUTRAL.tempo !== 1 || NF_NEUTRAL.gripV !== 1 || NF_NEUTRAL.steht || !Object.isFrozen(NF_NEUTRAL)) f.push('NF_NEUTRAL ist nicht neutral');
      return { ok: !f.length, mass: f.length ? f.join(' | ') : 'je 100 Kurven: Metronom ' + q.metronom.toFixed(2) + ', Veteran ' + q.veteran.toFixed(2) + ', Aggressor ' + q.aggressor.toFixed(2) + ', Rookie ' + q.rookie.toFixed(2) + ' (Regen ' + regen.toFixed(2) + ', kalt ' + kalt.toFixed(2) + ', unter Druck ' + druck.toFixed(2) + ')' };
    } finally { Math.random = rnd; weather = wAlt; }
  });

  stAdd('NPC-Fahrer v2.1.24: Stufen - Realistisch ist Vorgabe (Studien: Leicht), Leicht so schnell wie bisher, Mittel und Realistisch schneller, Texte DE/EN/ES', () => {
    const f = [], zeit = {};
    if (VF_NPC_STUFEN.map((x) => x.id).join() !== 'leicht,mittel,dynamisch,realistisch') f.push('Stufen ' + VF_NPC_STUFEN.map((x) => x.id).join());
    { const a = localStorage.getItem(VF_NPC_STUFE_STORE); try { localStorage.removeItem(VF_NPC_STUFE_STORE); if (vfNpcStufe() !== (VF_STUDIE ? 'leicht' : 'realistisch')) f.push('Vorgabe ist ' + vfNpcStufe()); localStorage.setItem(VF_NPC_STUFE_STORE, 'leicht'); if (vfNpcStufe() !== 'leicht') f.push('eigene Wahl Leicht gilt nicht'); localStorage.removeItem(VF_NPC_STUFE_STORE); } finally { if (a !== null) localStorage.setItem(VF_NPC_STUFE_STORE, a); } }
    for (const x of VF_NPC_STUFEN) if (!x.en || !x.es) f.push('ohne Uebersetzung: ' + x.id);
    for (const stufe of ['leicht', 'mittel', 'realistisch']) nfPruefstand({ bahn: NF_TEST_BAHN, n: 1, saat: 5, stufe }, (u) => {
      const n = u.N[0]; n.faktor = 1; n.fahrer = null; let start = null, alt = n.s;
      u.lauf(200, () => { const um = n.s < alt - u.R / 2; alt = n.s; if (!um) return false; if (start === null) { start = u.t; return false; } zeit[stufe] = u.t - start; return true; });
      if (u.neben > 0.2) f.push(stufe + ': ' + u.neben.toFixed(1) + ' s neben der Bahn');
    });
    if (!(zeit.realistisch < zeit.leicht * 0.985 && zeit.mittel < zeit.leicht * 0.95)) f.push('Rundenzeiten ' + JSON.stringify(zeit)); if (!(zeit.leicht > 33 && zeit.leicht < 41)) f.push('Leicht ' + (zeit.leicht || 0).toFixed(1) + ' s (bisher rund 38 s)');
    // Koennen im Feld: Mittelwert fest, damit die Stufe so stark bleibt, dazu Streuung.
    for (const [n, soll] of [[3, 0.975], [7, 0.953], [10, 0.953]]) { const a = nfStartfeld(n), mi = a.reduce((x, y) => x + y.tempo, 0) / n; if (a.length !== n || Math.abs(mi - (vfNpcStufe() === 'realistisch' ? 0.985 : soll)) > 1e-9) f.push('Mittel im Feld mit ' + n + ': ' + mi); if (!(Math.max(...a.map((x) => x.tempo)) - Math.min(...a.map((x) => x.tempo)) > 0.015)) f.push('kein Unterschied im Feld'); }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Runde allein: Leicht ' + zeit.leicht.toFixed(1) + ' s, Mittel ' + zeit.mittel.toFixed(1) + ' s, Realistisch ' + zeit.realistisch.toFixed(1) + ' s' };
  });

  stAdd('NPC-Fahrer v2.1.24: Schaden macht langsamer und fuehrt an die Box, Reparatur kostet Zeit; im Ziel zaehlt die Ankunft', () => nfPruefstand({ bahn: NF_TEST_BOX, n: 3, saat: 2, box: true, runden: 20 }, (u) => {
    const f = [], n = u.N[0];
    if (vfNpcBoxNoetig(n, 10)) f.push('frisch schon an die Box: ' + vfNpcBoxNoetig(n, 10));
    // Hoher Verbrauch: schon die erste Runde zaehlt (62 % je Runde = sofort an die Box), und mit 45 % je Runde kommt er jede zweite statt jede.
    { const a = u.N[1], fA = a.fahrer.frueh, tA = a.tank, wA = a.weg; vfNpcBoxStart(a, 1); a.fahrer.frueh = 0; a.tank = 43; a.weg = 0.92 * u.R; if (vfNpcBoxEntscheiden(a, a.box) !== 'tank') f.push('nach Runde 1 mit 43 % Tank nicht an die Box (' + a.proRundeTank.toFixed(0) + ' % je Runde)');
      vfNpcBoxStart(a, 1); a.proRundeTank = 45; a.tank = 55; if (vfNpcBoxNoetig(a, 8)) f.push('mit Sprit fuer 1,2 Runden schon an die Box'); a.tank = 48; if (vfNpcBoxNoetig(a, 8) !== 'tank') f.push('mit Sprit fuer 1,07 Runden nicht an die Box'); vfNpcBoxStart(a, 1); a.fahrer.frueh = fA; a.tank = tA; a.weg = wA; }
    n.fahrer.schaden = 50; if (vfNpcBoxNoetig(n, 10) !== 'schaden') f.push('mit 50 % Schaden nicht an die Box: "' + vfNpcBoxNoetig(n, 10) + '"'); if (vfNpcBoxNoetig(n, 1)) f.push('in der letzten Runde noch an die Box');
    if (!(nfReparaturS(50) > nfReparaturS(20) && nfReparaturS(20) > 0.5 && nfReparaturS(0) === 0)) f.push('Reparaturzeit ' + nfReparaturS(20) + ' / ' + nfReparaturS(50));
    nfSchaden(n, 1.5); if (n.fahrer.schaden !== 50) f.push('leichte Beruehrung macht Schaden'); nfSchaden(n, 12); if (!(n.fahrer.schaden > 60 && n.fahrer.schaden <= 95)) f.push('12 m/s: Schaden ' + n.fahrer.schaden);
    // Ergebnis: B ist zuerst im Ziel, A hat danach mehr Weg (Auslaufrunde).
    VF.weg = 0; u.N[0].weg = 30 * u.R; u.N[0].zielT = 2000; u.N[1].weg = 20.4 * u.R; u.N[1].zielT = 1000; u.N[2].weg = 19 * u.R;
    const L = vfErgebnisFeld(), namen = u.N.map((q) => vfAutoName(q.auto));
    if (!L || L.length !== 4 || L[0].name !== namen[1] || L[1].name !== namen[0] || !L[3].ich) f.push('Reihenfolge ' + JSON.stringify((L || []).map((x) => x.name)));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Reparatur 20 %: ' + nfReparaturS(20).toFixed(1) + ' s, 50 %: ' + nfReparaturS(50).toFixed(1) + ' s; zuerst im Ziel = vorn' };
  }));

  stAdd('NPC-Fahrer v2.1.24: Boxengasse gebauter Strecken - glatter Weg ohne Sprung, jeder an seinem Platz, niemand faehrt durch ein stehendes Auto', () => nfPruefstand({ bahn: NF_TEST_BOX, n: 5, saat: 4, box: true, runden: 30 }, (u) => {
    const f = [], O = vfNpcBoxOrt(u.pts), W = O.weg; if (!W) return { ok: false, mass: 'kein Weg durch die Boxengasse' };
    let winkel = 0, sprung = 0, rand = 0; const plaetze = {}, vor = u.N.map((n) => [n.x, n.y]); u.N.forEach((n) => { n.tank = n.messTank = 14; });
    const dauer = u.lauf(200, () => {
      u.N.forEach((n, i) => {
        const X = n.box, weg = Math.hypot(n.x - vor[i][0], n.y - vor[i][1]); vor[i] = [n.x, n.y];
        if (!X.phase || n.raus) return;
        if (weg > Math.max(0.9, (n.kmh || 0) * u.K / 60 * 1.6 + 0.35)) sprung = Math.max(sprung, weg);
        if (X.phase === 'stand') { if (X.rest > 1) plaetze[i] = n.s; return; }
        const nr = u.nrm[n.idx], h = n.h * Math.PI / 180, quer = Math.sin(h) * nr.x - Math.cos(h) * nr.y; if (X.phase === 'rein' || X.phase === 'raus') winkel = Math.max(winkel, Math.abs(Math.asin(Math.max(-1, Math.min(1, quer)))) * 180 / Math.PI);
        rand = Math.max(rand, Math.abs(n.qIst) + VF_AUTO.B / 2 - u.halb - (vfNpcBucht(u.pts.length)[n.idx] || 0));
      });
      return u.N.every((n) => n.stopps >= 1 && !n.box.phase);
    });
    if (u.N.some((n) => !(n.stopps >= 1))) f.push('ohne Stopp: ' + u.N.map((n) => n.stopps).join(' ')); if (winkel > 50) f.push('Winkel zur Bahn ' + winkel.toFixed(0) + ' Grad'); if (sprung) f.push('Sprung um ' + sprung.toFixed(2)); if (rand > 1.2) f.push(rand.toFixed(1) + ' Einheiten ueber den Rand');
    if (u.hart) f.push(u.hart + ' harte Beruehrungen');
    const orte = Object.values(plaetze).map((s) => (((s - u.N[0].box.geo.ein) % u.R) + u.R) % u.R); for (const o of orte) if (!W.stops.some((x) => Math.abs(x - o) < 0.6)) f.push('steht bei ' + o.toFixed(1) + ' statt ' + W.stops.map((x) => x.toFixed(1)).join('/'));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : W.stops.length + ' Plaetze, 5 Stopps in ' + dauer.toFixed(0) + ' s, hoechstens ' + winkel.toFixed(0) + ' Grad zur Bahn, ' + u.kontakte + ' leichte Beruehrungen' };
  }));

  stAdd('NPC-Fahrer v2.1.28: fuenf Gegner zugleich an der Box - in zehn Rennen auf Leicht und Realistisch beruehrt sich an der Box niemand, und alle kommen dran', () => {
    const f = [], aus = [];
    for (const stufe of ['leicht', 'realistisch']) {
      let zeit = 0, renn = 0;
      for (let saat = 1; saat <= 5; saat++) nfPruefstand({ bahn: NF_TEST_BOX, n: 5, saat, box: true, runden: 30, stufe }, (u) => {
        u.N.forEach((n) => { n.tank = n.messTank = 14; });
        zeit = Math.max(zeit, u.lauf(200, () => u.N.every((n) => n.stopps >= 1 && !n.box.phase)));
        if (u.N.some((n) => !(n.stopps >= 1))) f.push(stufe + ' ' + saat + ': ohne Stopp ' + u.N.map((n) => n.stopps).join(' '));
        for (const p of u.paare) if (p[3]) f.push(stufe + ' ' + saat + ': ' + p[1] + ' nach ' + p[0] + ' s mit ' + p[2] + ' m/s'); else renn++;
      });
      aus.push(stufe + ' alle fertig nach hoechstens ' + zeit.toFixed(0) + ' s' + (renn ? ', ' + renn + ' Beruehrungen im Rennen' : ''));
    }
    return { ok: !f.length, mass: f.length ? f.slice(0, 5).join(' | ') : aus.join('; ') };
  });

  stAdd('NPC-Fahrer v2.1.28: Anfahrt zur Box - so lang wie der Bremsweg (nicht 40 % der Runde), und zum Rand erst, wenn dort niemand neben ihm faehrt', () => {
    const f = [], aus = [];
    for (const stufe of ['leicht', 'realistisch']) nfPruefstand({ bahn: NF_TEST_BOX, n: 2, saat: 1, box: true, stufe }, (u) => {
      u.lauf(1); const [a, b] = u.N, G = a.box.geo; if (!G) { f.push('keine Box'); return; }
      if (!(G.vor < u.R * 0.2 && G.vor > VF_AUTO.L * 5)) f.push(stufe + ': Anfahrt ' + G.vor.toFixed(0) + ' von ' + u.R.toFixed(0));
      const sg = VF.boxSeite, L = VF_AUTO.L; NF_AUTOS.length = 0;
      const ich = nfAuto(a, 'npc:0', 0, (G.ein - G.vor * 0.9 + u.R) % u.R, -sg * 2, 25, 1, false), er = nfAuto(b, 'npc:1', 0, (ich.s + L * 0.3) % u.R, sg * 5, 25, 1, false);
      a.box.phase = b.box.phase = 'anfahrt'; a.box.abD = Infinity; a.vSicher = b.vSicher = Infinity; nfAnfahrt(a, ich, G, u.R, L); nfAnfahrt(b, er, b.box.geo || G, u.R, L);
      if (!(a.box.abD < Infinity && a.vSicher < 25)) f.push(stufe + ': zieht trotz Nachbar hinueber'); if (b.vSicher < 25) f.push(stufe + ': der vordere am Rand bremst');
      er.s = (ich.s - L * 0.3 + u.R) % u.R; a.box.abD = b.box.abD = Infinity; a.vSicher = b.vSicher = Infinity; nfAnfahrt(a, ich, G, u.R, L); nfAnfahrt(b, er, b.box.geo || G, u.R, L);
      if (!(b.vSicher < 25) || a.vSicher < 25) f.push(stufe + ': liegt der am Rand hinten, muss er nachgeben'); if (!(a.box.abD < Infinity)) f.push(stufe + ': zieht vor ihm hinueber');
      er.s = (ich.s + L * 4) % u.R; a.box.abD = Infinity; nfAnfahrt(a, ich, G, u.R, L); if (a.box.abD < Infinity) f.push(stufe + ': wartet, obwohl niemand neben ihm ist');
      aus.push(stufe + ' ' + G.vor.toFixed(0) + ' von ' + u.R.toFixed(0) + ' Einheiten');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : aus.join(', ') };
  });

  stAdd('NPC-Fahrer v2.1.24: besetzte Boxen - jeder sucht einen freien Platz, der Spieler zaehlt mit, sind alle voll, faehrt er weiter (gebaute Strecke, Gravel Park)', async () => {
    const f = [], aus = [], bahnen = [NF_TEST_BOX]; if (/^https?:/.test(location.protocol)) bahnen.push(await vfFreiLaden('gravelpark'));
    for (const bahn of bahnen) nfPruefstand({ bahn, n: 4, saat: 1, box: true }, (u) => {
      const name = typeof bahn === 'string' ? 'gebaut' : 'Gravel Park', O = vfNpcBoxOrt(u.pts), frei = VF.frei && O.felder && O.felder.length >= 2, feld = (p) => (frei && !O.weg ? vfNpcFeldK(p % 3, O.felder.length) : p % O.plaetze), belegt = new Set();
      const zahl = new Set(Array.from({ length: O.plaetze }, (_, p) => feld(p))).size;   // Gravel Park: drei Plaetze in zwei gezeichneten Feldern (eins gehoert dem Fahrer)
      if (zahl !== (typeof bahn === 'string' ? 3 : 2)) f.push(name + ': ' + zahl + ' Felder');
      for (let i = 0; i < zahl; i++) { const p = nfBoxPlatz(u.N[i]); if (p < 0) { f.push(name + ': Nr. ' + i + ' findet keinen Platz'); continue; } if (belegt.has(feld(p))) f.push(name + ': Feld ' + feld(p) + ' doppelt'); belegt.add(feld(p)); u.N[i].boxPlatz = p; u.N[i].box.phase = i ? 'rein' : 'stand'; }
      if (nfBoxPlatz(u.N[3]) !== -1) f.push(name + ': der naechste bekommt Platz ' + nfBoxPlatz(u.N[3]) + ', obwohl alles besetzt ist');
      u.N[3].tank = 40; u.N[3].messTank = 48; u.N[3].reifen = 0.95; u.N[3].box.phase = ''; const g = vfNpcBoxEntscheiden(u.N[3], u.N[3].box); if (g || u.N[3].box.phase) f.push(name + ': faehrt an die volle Box (' + g + ')');
      u.N[1].box.phase = 'zurueck'; if (feld(nfBoxPlatz(u.N[3])) !== feld(u.N[1].boxPlatz)) f.push(name + ': nimmt den frei gewordenen Platz nicht');
      aus.push(name + ': Felder ' + [...belegt].join(' '));
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : aus.join(', ') };
  });

  stAdd('NPC-Fahrer v2.1.24: Boxengasse echter Strecken - zwischen Boxenmauer und Belagkante hindurch (Zolder, Hockenheim, Sachsenring, Meppen, Nordschleife), nichts steht im Weg', async () => {
    if (!/^https?:/.test(location.protocol)) return { skip: true, mass: 'nur ueber http' };
    const f = [], aus = [];
    for (const k of ['zolder', 'hockenheim', 'sachsenring', 'meppen', 'nordschleife']) {
      const F = await vfFreiLaden(k); F.massstab = F.massstab || VF_FREIE[k].massstab;
      nfPruefstand({ bahn: F, n: 1, saat: 1, box: true }, (u) => {
        const O = vfNpcBoxOrt(u.pts), W = O.weg; if (!W) { f.push(k + ': kein Weg'); return; }
        const n = u.pts.length, von = (O.ein - 1 + n) % n, zahl = ((O.aus - O.ein + n) % n) + 3, X = []; let x = 0; for (let i = 0; i < zahl; i++) { X.push(x); const a = u.pts[(von + i) % n], b = u.pts[(von + i + 1) % n]; x += Math.hypot(b.x - a.x, b.y - a.y); } const x0 = X[1]; for (let i = 0; i < zahl; i++) X[i] -= x0;
        const M = nfBoxMauer(u.pts, von, zahl, X), bb = vfNpcBucht(n); if (!M) { f.push(k + ': Mauer nicht gefunden'); return; }
        let mauer = Infinity, kante = Infinity, steil = 0; const o = { q: 0, p: 0, k: 0 };
        for (let i = 1; i < zahl - 1; i++) { nfBoxForm(W, X[i], 0, false, o); steil = Math.max(steil, Math.abs(o.p)); kante = Math.min(kante, u.halb + (bb[(von + i) % n] || 0) - o.q - VF_AUTO.B / 2); if (X[i] > M.a && X[i] < M.e) mauer = Math.min(mauer, o.q - VF_AUTO.B / 2 - nfMauerBei(M, X[i])); }
        if (!(mauer > 0.2)) f.push(k + ': Abstand zur Mauer ' + mauer.toFixed(2)); if (!(kante > (k === 'hockenheim' ? -2.8 : -1.9))) f.push(k + ': ueber die Belagkante ' + kante.toFixed(2)); if (!(steil < 0.6)) f.push(k + ': Rampe zu steil ' + steil.toFixed(2)); if (!(W.stops.length >= 4)) f.push(k + ': nur ' + W.stops.length + ' Plaetze');
        for (let i = 1; i < W.stops.length; i++) if (W.stops[i] - W.stops[i - 1] < VF_AUTO.L * 1.8) f.push(k + ': Plaetze zu dicht');
        aus.push(k + ' ' + W.stops.length + ' Plaetze, Mauer ' + mauer.toFixed(1));
      });
    }
    // Hardtwaldring (v2.1.69 OSM + Blender 5.3 Eigenbau): keine Szenerie-Dreiecke auf der Boxen-Durchfahrtsspur.
    const K = VF_KMODELLE.hockszene, meta = await (await fetch(K.pfad + K.basis + '.json')).json(), bin = await (await fetch(K.pfad + K.basis + '.bin')).arrayBuffer(), ecken = new Float32Array(bin, 0, meta.ecken * 8), idx = new Uint16Array(bin, meta.ecken * 32, meta.indizes);
    const weg = K.ohne ? vfSzeneOhne(K.ohne, meta, ecken, idx) : 0; if (!(weg >= 0 && weg < 1200)) f.push('Szenerie: ' + weg + ' Dreiecke entfernt');
    const H = await vfFreiLaden('hockenheim');
    nfPruefstand({ bahn: H, n: 1, saat: 1, box: true }, (u) => {
      const O = vfNpcBoxOrt(u.pts), W = O.weg, G = VF.npcBogen, o = { q: 0, p: 0, k: 0 }, gel = H.echt ? vfGelaendeBauen(H.echt) : null; let nah = 0; if (!W) return;
      const P = []; for (let x = W.r1; x < W.e1; x += 4) { const s = ((G[O.ein] + x) % u.R + u.R) % u.R; let j = 0; while (j < G.length - 2 && G[j + 1] < s) j++; nfBoxForm(W, x, 0, false, o); const p = vfNpcIdealPunkt(u.I, s, j, {}), q = VF.boxSeite * o.q; P.push([p.cx + p.nx * q, p.cy + p.ny * q]); }
      for (const T of meta.teile) if (T.stufe === 'q') for (let k = T.index0; k < T.index0 + T.indizes; k += 3) { if (idx[k] === idx[k + 1]) continue; const a = (T.ecke0 + idx[k]) * 8, x = ecken[a] * 100, y = ecken[a + 2] * 100, h = ecken[a + 1] * 100 - (gel ? vfGelWert(gel.g, gel, x, y) : 0); if (h < 0.4 || h > 4) continue; for (const p of P) if (Math.abs(p[0] - x) < 1.7 && Math.abs(p[1] - y) < 1.7) { nah++; break; } }
      if (nah) f.push('Hockenheim: ' + nah + ' Dreiecke der Szenerie auf der Durchfahrtsspur');
    });
    return { ok: !f.length, mass: f.length ? f.join(' | ') : aus.join(', ') + '; ' + weg + ' Dreiecke der Mauer an der Ausfahrt entfernt' };
  });
