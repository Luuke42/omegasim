  // =========================================================================
  // BODEN, WETTER UND NATUR (v2.1.9, WIP): worauf die Reifen rollen, Randstein, Rallye, Regen, Gewitter, Wind, Baumkronen
  // =========================================================================
  // BESTELLT (28.12.2026): "Überarbeite beim Sound auch Streckensound (Wind, Randstreifenboppern, Rallyeböden, Regenprasseln, Blitz und
  // Donner, Rascheln der Baumkronen beim Durchfliegen, etc)".
  //
  // Vorher: ein gerechnetes Rauschen für jeden Boden, in der Rallye gar kein Bodengeräusch, ein Randstein aus gefiltertem Rauschen, eine
  // Regenschleife für jede Stärke, Donner genau 200 ms nach jedem Blitz, und in der virtuellen Fahrt weder Regen noch Blitz noch Wind.
  // Jetzt Klänge aus gemeinfreien Aufnahmen (tools/strecken_boden.py, Quellen in audio/CREDITS.md). Diese Datei sagt, wann welcher kommt.
  //
  // DAS BETT: eine Schleife, die nur läuft, solange sie zu hören ist. Jeder Aufruf gilt für eine knappe halbe Sekunde; ruft niemand mehr
  // (Pause, Fahrt beendet, Fenster verdeckt), wird sie von selbst still und danach abgebaut.
  var BK = {
    betten: {}, geholt: {}, uhr: 0, ab: 0, kerb: { menge: 0, takt: 0, at: 0, aus: 0, s: null }, stein: 1, platsch: 2, ruf: 4, boe: { l: 1, r: 1, zl: 1, zr: 1, ab: 0 }, laub: { drin: false, ab: 0, at: 0 },
    lage: { art: { asphalt: 0, gras: 0, kies: 0, schotter: 0, erde: 0, matsch: 0, schnee: 0, eis: 0 }, v: 0, rad: 0, nass: 0, rutsch: 0, traegt: 1, virt: false, flug: false }, blitz: null, rallyeRegen: false, donner: [],
  };

  // ---- Laden: 'boden' mit den Fahrgeräuschen (80j), 'wetter' beim ersten Regen, 'natur' draußen in der virtuellen Fahrt -----------------
  function bodenHolen(g) {
    const c = audioCtx; if (!c || BK.geholt[g] === c) return;
    if (typeof tonKannOgg === 'function' && !tonKannOgg()) return;
    BK.geholt[g] = c;
    skLaden(g).then((ok) => { if (!ok) setTimeout(() => { if (BK.geholt[g] === c) BK.geholt[g] = null; }, 30000); });
  }
  function bodenDa() { return skDa('boden_asphalt') && skDa('boden_gras') && skDa('boden_kies_s'); }

  // ---- Betten ----------------------------------------------------------------------------------------------------------------------------
  function bett(key, name, laut, tempo, o) {
    let B = BK.betten[key]; const jetzt = performance.now();
    if (B && (B.name !== name || B.c !== audioCtx)) { bettWeg(key); B = null; }
    if (!(laut > 0.002)) {
      if (B && B.laut) { B.laut = 0; B.still = jetzt; const t = B.c.currentTime, g = B.s.g.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.09); } else if (B && jetzt - B.still > 1500) bettWeg(key);
      if (B) B.at = jetzt; return false;
    }
    if (!B) {
      const s = skSpiel(name, Object.assign({}, o, { schleife: true, laut: 0, tempo })); if (!s) return false;
      B = BK.betten[key] = { name, s, c: audioCtx, laut: 0, still: 0 };
    }
    const t = B.c.currentTime, g = B.s.g.gain; B.laut = laut; B.at = jetzt;
    g.cancelScheduledValues(t); g.setTargetAtTime(laut, t, o && o.tau || 0.07); g.setTargetAtTime(0, t + 0.45, 0.12);
    B.s.q.playbackRate.setTargetAtTime(tempo, t, 0.09); if (B.s.W.p && o && o.seite !== undefined) B.s.W.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, o.seite)), t, 0.08);
    return true;
  }
  function bettWeg(key) { const B = BK.betten[key]; if (!B) return; delete BK.betten[key]; B.s.ende(0.15); }
  // Was niemand mehr nachstellt, wird abgebaut. alles = sofort (Ton aus).
  function bodenKehren(alles) {
    const jetzt = performance.now(); for (const k of Object.keys(BK.betten)) if (alles || jetzt - BK.betten[k].at > 1500) bettWeg(k);
    if (BK.kerb.s && (alles || jetzt - BK.kerb.at > 1500)) kerbWeg();
  }
  function bodenStille() { if (!BK) return; clearTimeout(BK.uhr); bodenKehren(true); for (const u of BK.donner) clearTimeout(u); BK.donner = []; BK.blitz = null; }

  // ---- 1. WORAUF ROLLEN DIE REIFEN? --------------------------------------------------------------------------------------------------------
  const bkKlemme = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : a)), bkRampe = (v, a, b) => (b > a ? bkKlemme((v - a) / (b - a), 0, 1) : 1);
  function bodenWiese() { return !!(VF.frei || VF.gel || (VF.flaeche && VF.flaeche.art && VF.flaeche.art.art === 'rasen')); }
  // Anteile je Belag (zusammen 1), Tempo über Grund in m/s, Nässe, wie weit das Auto rutscht und wie viele Räder tragen.
  function bodenLage() {
    const L = BK.lage, A = L.art, st = physEngine.state; for (const k in A) A[k] = 0;
    L.v = 0; L.rad = 0; L.nass = 0; L.rutsch = 0; L.traegt = 1; L.flug = false; L.virt = vfAktiv();
    if (!L.virt) {
      if (!physicsEnabled) return L;
      L.v = L.rad = vfAnzeigeKmh(st.speedKmh) / 3.6; L.nass = wxRainLevel();
      if (trackMode === 'on' && abseitsJetzt()) { A.kies = 0.55; A.gras = 0.45; } else A.asphalt = 1;
      return L;
    }
    if (VF.laedt || VF.zuschauer || rennPauseAktiv()) return L;
    L.nass = vfRegenRoh() * (vfSchneeAktiv() ? 0.25 : 1);
    if (VF.hubschrauber) { L.flug = true; if (VF.flieger && !VF.hubLuft && !VF.hubWrack) { L.v = L.rad = (VF.hubSpeed || 0) / VF_EINHEITEN_JE_M; A.gras = 1; } return L; }
    if (VF.rallye) {
      const z = VF.rp || {}, m = VF.rallye.lastMix; if (!m) return L;
      L.v = Math.hypot(z.vx || 0, z.vy || 0); L.rad = Math.max(L.v, 0.55 * Math.max(Math.abs(z.wV || 0), Math.abs(z.wH || 0))); L.rutsch = Math.min(1.5, z.slide || 0);
      if (z.fz4 && z.fw) { let n = 0; for (let k = 0; k < 4; k++) if (z.fz4[k] > 1) n++; L.traegt = n / 4; }
      if (m.von) { A[m.von] = 1 - m.misch; A[m.nach] = m.misch; } else A[m.id] = 1;
      if (VF.abseits) { const rand = (m.snowBank || 0) > 0.5 ? 'schnee' : 'gras'; for (const k in A) A[k] *= 0.4; A[rand] += 0.6; }
      return L;
    }
    L.v = L.rad = vfAnzeigeKmh(st.speedKmh) / 3.6; L.rutsch = bkKlemme(((st.vfNutzung || 0) - 1.05) * 2.5, 0, 1.2);
    const gruen = bodenWiese() ? 'gras' : 'asphalt', je = VF.lp && VF.lp.belag && vfHandling() === 'librecorsa' ? VF.lp.belag : null;
    if (je) { for (let k = 0; k < 4; k++) A[je[k] === 0 ? gruen : je[k] === 1 ? 'kies' : 'asphalt'] += 0.25; return L; }
    const r = vfRasterBelag(VF.x, VF.y);   // InDeQ Gravel Park: fester Sand, Panzerspuren; bei Nässe wird beides zu Matsch
    if (r === 2 || r === 5) { A.matsch = 0.6 * L.nass; A.erde = 0.75 * (1 - A.matsch); A.schotter = 0.25 * (1 - A.matsch); return L; }
    if (r === 6) { A.matsch = 0.35 + 0.5 * L.nass; A.erde = 1 - A.matsch; return L; }
    if (r === 0) { A.kies = 0.5; A.gras = 0.5; return L; }
    const b = !VF.abseits || r > 0 ? 9 : VF.gel ? vfGelBelag(VF.x, VF.y) : 0; A[b === 0 ? gruen : b === 1 ? 'kies' : 'asphalt'] = 1;
    return L;
  }
  // Je Belag seine Aufnahmen: [Datei, Tempo der Aufnahme (m/s), Lautstärke dort, Exponent über dem Tempo, einblenden von, bis, ausblenden von, bis].
  // Kies klingt langsam nach einzelnen Steinen unter dem Reifen und schnell nach Prasseln im Radhaus: zwei Aufnahmen, dazwischen ein Übergang.
  const BODEN_LAGEN = {
    asphalt: [['boden_asphalt', 38, 0.34, 1.25]], gras: [['boden_gras', 18, 0.78, 0.8]],
    kies: [['boden_kies_l', 5, 0.9, 0.6, 0, 0, 7, 16], ['boden_kies_s', 21, 1.08, 0.75, 4, 13]], schotter: [['boden_kies_l', 5, 0.75, 0.6, 0, 0, 7, 16], ['boden_kies_s', 23, 1.05, 0.75, 4, 13]],
    erde: [['boden_erde', 20, 1.1, 0.75]], matsch: [['boden_matsch', 12, 1.2, 0.7]], schnee: [['boden_schnee', 15, 1.1, 0.7]], eis: [['boden_eis', 25, 0.75, 0.9]],
  };
  const BODEN_FEST = { boden_asphalt: 1, boden_nass: 1, boden_eis: 1 };   // hier spritzt nichts gegen den Unterboden
  // Lautstärke und Abspieltempo je Datei. Nur gerechnet, ohne Ton (Selbsttest).
  function bodenMischung(L) {
    const M = {}, dazu = (n, laut, tempo) => { const m = M[n] || (M[n] = { q: 0, tempo: 0 }); m.q += laut * laut; m.tempo = Math.max(m.tempo, tempo); };
    for (const k in L.art) {
      const a = L.art[k]; if (!(a > 0.01)) continue; const fest = k === 'asphalt' || k === 'eis', v = fest ? L.v : L.rad; if (v < 0.4) continue;
      for (const [n, v0, g, p, an0, an1, ab0, ab1] of BODEN_LAGEN[k]) {
        const laut = g * Math.min(1.9, Math.pow(v / v0, p)) * bkRampe(v, an0 || 0, an1 || 0) * (ab1 ? 1 - bkRampe(v, ab0, ab1) : 1) * (fest ? 1 : 1 + 0.45 * L.rutsch) * (k === 'asphalt' ? 1 - 0.5 * L.nass : 1);
        dazu(n, laut * Math.sqrt(a * L.traegt), bkKlemme(Math.pow(v / v0, 0.4), 0.6, 1.5));
      }
      // Nasse Fahrbahn: das Zischen des Wassers unter dem Reifen, viel lauter als trockener Asphalt
      if (k === 'asphalt' && L.nass > 0.03) dazu('boden_nass', 0.75 * L.nass * Math.min(1.5, Math.pow(L.v / 32, 1.2)) * Math.sqrt(a * L.traegt), bkKlemme(Math.pow(L.v / 32, 0.35), 0.65, 1.4));
    }
    for (const n in M) M[n].laut = Math.sqrt(M[n].q);
    return M;
  }
  function bodenTakt(L, dt) {
    if (!bodenDa()) return;
    const M = bodenMischung(L), vol = tyreVolume / 0.35, drin = KR && KR.art === 'innen' && !KR.haube, A = L.art;   // v2.1.72: auf der Haube droehnt kein Kabinenboden
    for (const n in M) {
      bett(n, n, M[n].laut * vol, M[n].tempo, { art: 'reifen' });
      if (drin && !BODEN_FEST[n]) bett(n + '*', n, M[n].laut * vol * 0.8, M[n].tempo * 0.9, { art: 'chassis', hz: 620 });   // unter dem Sitz: Blech und Boden dröhnen mit
    }
    for (const k in BK.betten) if (k.indexOf('boden_') === 0 && !M[k.replace('*', '')]) bett(k, BK.betten[k].name, 0, 1);
    // Einzelne Steine schlagen an den Unterboden, mehr beim Rutschen und beim Durchdrehen; im Matsch und auf nassem Boden platscht es
    const lose = (A.kies + 0.85 * A.schotter + 0.3 * A.erde) * L.traegt;
    if (lose > 0.05 && L.rad > 2) {
      BK.stein -= dt * Math.min(11, 9 * lose * Math.min(1, L.rad / 22) * (1 + 1.4 * L.rutsch));
      if (BK.stein <= 0) { BK.stein = Math.min(2.5, -Math.log(1 - Math.random())); const s = Math.random(); skSpiel('boden_steine', { ab: 0.25 * Math.floor(Math.random() * 10), dauer: 0.25, art: 'chassis', laut: (0.16 + 0.75 * s * s) * Math.min(1, 0.35 + L.rad / 40) * vol, tempo: skZufall(0.8, 1.35), am: [skZufall(-0.9, 1.4), -0.9, skZufall(-1.6, 1.6)] }); }
    }
    const pfuetze = (A.matsch + 0.7 * L.nass * (A.erde + A.schotter + 0.5 * A.gras)) * L.traegt;
    if (pfuetze > 0.05 && L.rad > 3) {
      BK.platsch -= dt * 1.7 * pfuetze * Math.min(1, L.rad / 14);
      if (BK.platsch <= 0) { BK.platsch = Math.min(3, -Math.log(1 - Math.random())); skSpiel('boden_platsch_' + (Math.random() < 0.5 ? 0 : 1), { art: 'reifen', laut: skZufall(0.35, 0.95) * vol, tempo: skZufall(0.85, 1.2), am: [Math.random() < 0.5 ? -0.8 : 1.4, -0.8, skZufall(-1.5, 1.5)] }); }
    }
  }

  // ---- 2. RANDSTEIN ---------------------------------------------------------------------------------------------------------------------------
  // Dumpfe, einzelne Schläge der Räder auf den Rippen. Drei Aufnahmen mit 10, 20 und 40 Schlägen je Sekunde: eine einzige, die man auf den
  // Takt zieht, wandert mit der ganzen Klangfarbe. Sie starten zusammen und laufen im selben Takt, die Schläge fallen also aufeinander und
  // zwischen den Aufnahmen lässt sich blenden. Der erste Kontakt ist ein eigener Schlag aus dem Fahrwerk.
  const KERB_LAUT = 1.15;
  function kerbKlang(menge, takt) {
    if (!skDa('kerb_10') || !skDa('kerb_20') || !skDa('kerb_40')) return false;
    const K = BK.kerb, jetzt = performance.now(), c = audioCtx, t = c.currentTime;
    if (K.s && K.c !== c) K.s = null;
    if (!(menge > 0) || !soundEnabled) {
      if (K.menge > 0) { K.menge = 0; K.aus = jetzt; if (K.s) for (const s of K.s) { s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, 0.03); } } else if (K.s && jetzt - K.aus > 400) kerbWeg();
      return true;
    }
    if (K.menge > 0 && jetzt - K.at < 90 && Math.abs(menge - K.menge) < 0.04 && Math.abs(takt - K.takt) < 0.03 * takt) return true;
    const vol = tyreVolume / 0.35, seite = 0.35 * (VF.lcKerbSeite || 0), neu = !K.s, sek = [10, 20, 40];
    if (!(K.menge > 0) && jetzt - K.aus > 180) skSpiel('kerb_stoss', { art: 'chassis', laut: (0.35 + 0.55 * menge) * vol, tempo: skZufall(0.94, 1.07), seite });
    if (neu) { K.s = sek.map((n) => skSpiel('kerb_' + n, { art: 'chassis', schleife: true, ab: 0, laut: 0, tempo: takt / n, seite })); K.c = c; if (!K.s.every(Boolean)) { K.s = null; return true; } }
    const x = bkKlemme(Math.log2(takt / 10), 0, 2);
    K.s.forEach((s, i) => {
      const w = Math.max(0, 1 - Math.abs(x - i)), g = s.g.gain; g.cancelScheduledValues(t); g.setTargetAtTime(w > 0.02 ? Math.sqrt(w) * menge * KERB_LAUT * vol : 0, t, neu ? 0.006 : 0.025); g.setTargetAtTime(0, t + 0.25, 0.05);
      if (!neu) s.q.playbackRate.setTargetAtTime(takt / sek[i], t, 0.05); if (s.W.p) s.W.p.pan.setTargetAtTime(seite, t, 0.05);
    });
    K.menge = menge; K.takt = takt; K.at = jetzt; return true;
  }
  function kerbWeg() { const K = BK.kerb; if (K.s) for (const s of K.s) s.ende(0.05); K.s = null; K.menge = 0; }

  // ---- 3. RALLYE: Pfosten, Flatterband, Richtungstafel, Landung nach einem Sprung ------------------------------------------------------------------
  function rallyTon(typ) {
    const n = typ === 'band' ? 'rally_band' : typ === 'chevron' ? 'rally_schild' : 'rally_pfosten';
    return skDa(n) && !!skSpiel(n, { art: 'chassis', laut: typ === 'band' ? 0.9 : 0.8, tempo: skZufall(0.92, 1.08), am: [skZufall(-0.8, 1.3), -0.3, -1.9] });
  }
  function landeKlang(k, lose) {
    if (!skDa('rally_landung')) return false;
    if (!skSpiel('rally_landung', { art: 'chassis', laut: 0.35 + 0.65 * k, tempo: skZufall(0.94, 1.05) })) return false;
    if (lose) skSpiel('rally_steine', { art: 'reifen', laut: 0.3 + 0.6 * k, in: 0.03, tempo: skZufall(0.9, 1.1) });
    return true;
  }

  // ---- 4. REGEN --------------------------------------------------------------------------------------------------------------------------------------
  // Leichter Regen sind einzelne Tropfen, starker ein dichtes Rauschen. Ein Schauer ist nie gleich stark: er schwillt an und lässt nach. Jede
  // Schleife läuft zweimal, versetzt und verschieden schnell, links und rechts: so ist der Regen breit und wiederholt sich nicht hörbar.
  // Im Auto trommelt er aufs Dach und gegen die Scheibe, je schneller, desto mehr.
  function regenWerte(lvl, jetzt) {
    const welle = 0.55 * Math.sin(jetzt / 5300) + 0.45 * Math.sin(jetzt / 2100 + 1.3), st = bkKlemme(lvl * (0.88 + 0.16 * welle), 0, 1), x = bkRampe(st, 0.22, 0.85), m = x * x * (3 - 2 * x), da = Math.min(1, st / 0.25);
    return { st, leicht: 0.85 * Math.cos(m * Math.PI / 2) * da, stark: Math.sin(m * Math.PI / 2) * (0.55 + 0.45 * st) };
  }
  function wetterStaerke() { return vfAktiv() ? (VF.laedt || rennPauseAktiv() ? 0 : vfRegenRoh()) : ambienceEnabled ? wxRainLevel() : 0; }
  function wetterTakt(L, jetzt) {
    const roh = wetterStaerke(), schnee = vfSchneeAktiv();
    if (roh > 0.001 || weather === 'rain') bodenHolen('wetter');
    if (!skDa('regen_leicht') || !skDa('regen_stark')) return;
    const vol = rainVolume / 0.25, R = regenWerte(schnee ? 0 : roh, jetzt), drin = KR && KR.art === 'innen', offen = drin && (KR.haube || (KR.lage && KR.lage.wand === 'offen'));
    for (const [k, n, g] of [['l', 'regen_leicht', R.leicht], ['s', 'regen_stark', R.stark]]) { bett('regen_' + k + '1', n, 0.62 * g * vol, 1, { art: 'umgebung', seite: -0.75, tau: 0.4 }); bett('regen_' + k + '2', n, 0.62 * g * vol, 0.93, { art: 'umgebung', seite: 0.75, tau: 0.4 }); }
    bett('regen_dach', 'regen_dach', drin ? R.st * (offen ? 0.35 : 0.75) * (0.8 + 0.7 * Math.min(1, L.v / 55)) * vol : 0, 1 + 0.12 * Math.min(1, L.v / 55), { art: 'chassis', tau: 0.3 });
    // In der Rallye dauert ein Schauer nur zwanzig Sekunden: etwa jeder zweite starke bringt ein Gewitter mit.
    const stark = VF.rallye && L.virt && roh > 0.6 && !schnee; if (stark && !BK.rallyeRegen && Math.random() < 0.5) setTimeout(() => { if (VF.rallye && VF.aktiv && VF.rallye.regen > 0.3) blitzDonner(false); }, skZufall(1500, 6000)); BK.rallyeRegen = stark;
    // v2.1.49: Auch bei Starkregen auf Rundstrecken gelegentliches fernes Wetterleuchten & Donnergrollen (~18..38 s Abstand).
    if (!VF.rallye && L.virt && roh > 0.72 && !schnee) {
      if (!BK.gewitterAb) BK.gewitterAb = jetzt + skZufall(10000, 22000);
      else if (jetzt >= BK.gewitterAb) { BK.gewitterAb = jetzt + skZufall(18000, 38000); blitzDonner(false); }
    } else { BK.gewitterAb = 0; }
  }

  // ---- 5. BLITZ UND DONNER -----------------------------------------------------------------------------------------------------------------------------
  // Der Donner kommt mit dem Schall: 343 m je Sekunde. Ein naher Blitz ist grell und kracht nach einer Sekunde, ein ferner flackert nur
  // und grollt nach fünf. nah: der erste Schlag, wenn der Regen beginnt.
  function donnerPlan(nah, z) { const km = nah ? 0.25 + 0.35 * z : 0.25 + 1.9 * z; return { km, warte: km / 0.343, nah: km < 0.85, hell: bkKlemme(1.1 - 0.42 * km, 0.2, 1), laut: km < 0.85 ? 1.05 - 0.35 * km : 1.15 - 0.3 * km }; }
  function blitzDonner(nah) {
    const P = donnerPlan(nah, Math.random()); blitzen(P.hell);
    if (!audioCtx || !soundEnabled) return P;
    bodenHolen('wetter');
    const u = setTimeout(() => {
      BK.donner = BK.donner.filter((x) => x !== u);
      if ((vfAktiv() || ambienceEnabled) && !document.hidden) donnerKlang(P);
    }, P.warte * 1000); BK.donner.push(u); return P;
  }
  function donnerKlang(P) {
    const n = P.nah ? 'donner_nah_' + Math.floor(Math.random() * 2) : 'donner_fern_' + Math.floor(Math.random() * 3), vol = rainVolume / 0.25;
    return !!skSpiel(n, { art: 'umgebung', laut: P.laut * vol, tempo: skZufall(0.92, 1.06), seite: skZufall(-0.6, 0.6), hz: P.nah ? undefined : 1900 - 500 * P.km });
  }
  function blitzen(hell) {
    const el = $('setting-blitz'); if (el && !el.checked) return false;
    BK.blitz = { ab: performance.now(), hell, zwei: skZufall(0.13, 0.24) }; triggerLightning(); return true;
  }
  // Helligkeit des Blitzes jetzt, 0..1: ein kurzer Schlag, fast dunkel, dann ein schwächerer, der ausflackert.
  function blitzHell() {
    const B = BK.blitz; if (!B) return 0; const t = (performance.now() - B.ab) / 1000; if (t > 0.9) { BK.blitz = null; return 0; }
    return B.hell * Math.max(Math.exp(-t / 0.05), t < B.zwei ? 0 : 0.72 * Math.exp(-(t - B.zwei) / 0.12));
  }
  // Der Blitz in der virtuellen Welt: alles wird kurz heller, kaltes Licht (mal), dazu ein Hauch über das ganze Bild (plus). Am Ende von
  // vfRegenMalen gerufen, also auf jedem Weg, auf dem Regen gemalt wird (auch Fotolook und VR).
  function vfBlitzMalen(gl) {
    const h = blitzHell(); if (h < 0.02 || VF.hdrZiel) return;   // Fotolook: vfBlitzLicht
    if (!VF.blitzP || VF.blitzP.gl !== gl) {
      const p = gl.createProgram();
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, 'precision mediump float; uniform vec3 f; void main(){ gl_FragColor = vec4(f, 1.0); }'));
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      VF.blitzP = { gl, p, b, a: gl.getAttribLocation(p, 'a'), f: gl.getUniformLocation(p, 'f') };
    }
    const S = VF.blitzP, nacht = vfTz().nacht ? 1 : 0, mal = h * (0.75 + 1.6 * nacht), plus = h * (0.05 + 0.05 * nacht);
    gl.useProgram(S.p); gl.bindBuffer(gl.ARRAY_BUFFER, S.b); gl.enableVertexAttribArray(S.a); gl.vertexAttribPointer(S.a, 2, gl.FLOAT, false, 8, 0);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); gl.uniform3f(S.f, Math.min(1, mal * 0.86), Math.min(1, mal * 0.93), Math.min(1, mal)); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.uniform3f(S.f, plus * 0.8, plus * 0.9, plus); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.disableVertexAttribArray(S.a);
  }

  // Im Fotolook ist das Bild lineares Licht: dort öffnet der Blitz die Blende der Ausgabe (60l-foto.js), nach der zeitlichen Kantenglättung.
  // Davor gemalt, verglich sie das helle Bild mit dem dunklen davor und ließ schwarze Regentropfen stehen.
  function vfBlitzLicht() { const h = blitzHell(); return h < 0.02 ? 1 : 1 + h * (vfTz().nacht ? 4 : 2.2); }

  // ---- 6. WIND, VÖGEL, GRILLEN --------------------------------------------------------------------------------------------------------------------------
  // Fahrtwind ist nie gleichmäßig: zwei träge Zufallszahlen, links und rechts verschieden (0,65 bis 1,35). Der Innenraum (80i) nimmt sie für
  // die Seitenfenster.
  function klangBoe() {
    const B = BK.boe, jetzt = performance.now(); if (jetzt > B.ab) { B.ab = jetzt + skZufall(120, 480); B.zl = skZufall(0.65, 1.35); B.zr = 0.5 * B.zl + 0.5 * skZufall(0.65, 1.35); }
    B.l += (B.zl - B.l) * 0.22; B.r += (B.zr - B.r) * 0.22; return B;
  }
  // Außen steht man im Wind der Bäume (stärker, wenn es stürmt, übertönt, wenn man fährt) und hört ab Autobahntempo den Fahrtwind. Vögel am Tag,
  // Grillen in der Nacht gehören zum Schalter "Strecken-Ambience" der virtuellen Fahrt.
  function naturTakt(L, dt, jetzt) {
    if (!L.virt || VF.laedt || rennPauseAktiv() || !bodenWiese() && !VF.rallye) return;
    bodenHolen('natur');
    // v2.1.72: die Haube sitzt im offenen Fahrtwind (die Aufnahme, etwas leiser); nur die Kabine hat ihren eigenen Wind an den Scheiben (80i)
    const v = L.flug ? (VF.flugTempo || VF.hubSpeed || 0) / VF_EINHEITEN_JE_M : L.v, nass = vfRegenRoh(), drin = KR && KR.art === 'innen' && !KR.haube, haube = KR && KR.art === 'innen' && KR.haube;
    if (skDa('wind_fahrt') && !L.flug) bett('wind_fahrt', 'wind_fahrt', drin ? 0 : (haube ? 0.7 : 1) * 0.85 * Math.min(1.2, Math.pow(v / 68, 1.9)) * tyreVolume / 0.35, bkKlemme(0.75 + 0.45 * v / 68, 0.7, 1.35), { art: 'reifen', tau: 0.15 });
    if (!skDa('wind_baeume')) return;
    const boe = 0.8 + 0.3 * Math.sin(jetzt / 7100) * Math.sin(jetzt / 3300 + 0.7);
    bett('wind_baeume', 'wind_baeume', (0.2 + 0.55 * nass) * boe * (1 - 0.65 * Math.min(1, v / 35)) * rainVolume / 0.25, 1 + 0.06 * nass, { art: 'umgebung', tau: 0.4 });
    const leben = ambienceAktiv() && nass < 0.1 && !((VF.rallye && VF.rallye.snowFactor || 0) > 0.4) ? ambienceVolume / 0.1 : 0, nacht = !!vfTz().nacht;
    bett('grillen', 'grillen', nacht ? 0.35 * leben * (1 - 0.7 * Math.min(1, v / 25)) : 0, 1, { art: 'umgebung', seite: 0.3, tau: 0.5 });
    if (leben > 0 && !nacht && v < 30 && skDa('voegel')) { BK.ruf -= dt; if (BK.ruf <= 0) { BK.ruf = skZufall(2, 7); skSpiel('voegel', { ab: 2.2 * Math.floor(Math.random() * 6), dauer: 2.2, art: 'umgebung', laut: skZufall(0.25, 0.7) * leben, tempo: skZufall(0.93, 1.08), seite: skZufall(-0.9, 0.9) }); } }
  }

  // ---- 7. BAUMKRONEN BEIM FLIEGEN ---------------------------------------------------------------------------------------------------------------------------
  // e: Abstand zur Krone, 1 = Tragfläche oder Rotor streifen das Laub, kleiner = mittendrin. Dieselbe Krone wie bei der Kollision (60d).
  function laubNaehe(x, y, z, h, sp) {
    const G = vfFlugplatzBaumGitter(); if (!G) return null;
    const gx = Math.floor(x / G.zelle), gy = Math.floor(y / G.zelle); let e0 = 9, dx0 = 0, dy0 = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const B = G.m.get((gx + i) + ',' + (gy + j)); if (!B) continue;
      for (const b of B) { const dx = b[0] - x, dy = b[1] - y, H = Math.max(8, b[2] || 40), e = Math.hypot(Math.hypot(dx, dy) / (Math.max(5.5, H * 0.27) + sp), (z - H * 0.6) / (Math.max(4.5, H * 0.36) + sp)); if (e < e0) { e0 = e; dx0 = dx; dy0 = dy; } }
    }
    const w = (h || 0) * Math.PI / 180, d = Math.hypot(dx0, dy0); return { e: e0, seite: d > 0.5 ? (dx0 * Math.cos(w) + dy0 * Math.sin(w)) / d : 0 };
  }
  function laubKlang(k, seite) { return !!skSpiel('laub_durch_' + Math.floor(Math.random() * 3), { art: 'fx', laut: 0.35 + 0.75 * k, tempo: skZufall(0.85, 1.05) + 0.2 * k, seite: 0.6 * (seite || 0) }); }
  // Je Bild beim Fliegen. Streift die Maschine eine Krone, peitschen Zweige; daneben und darüber rauschen die Blätter im Wind der Maschine.
  function laubFlug() {
    if (!VF.hubschrauber || !audioCtx || !soundEnabled) return;
    const M = BK.laub, jetzt = performance.now(); if (jetzt - M.at < 40) return; M.at = jetzt;
    const sp = VF.flieger ? 5.5 : VF.heliModell ? 7 : 3, N = VF.hubWrack || VF.laedt ? null : laubNaehe(VF.x, VF.y, VF.z || 0, VF.h, sp); if (!N) return;
    bodenHolen('natur'); if (!skDa('laub')) return;
    const v = (VF.flieger ? VF.flugTempo || 0 : VF.hubSpeed || 0) / VF_EINHEITEN_JE_M, sog = VF.flieger ? 0.12 : Math.min(1, (VF.flug && VF.flug.rpm || 0) * (0.45 + 0.6 * (VF.hubLast || 0))), nah = bkRampe(1.6 - N.e, 0, 0.6);
    bett('laub', 'laub', nah > 0.02 ? nah * Math.min(1.2, 0.1 + 0.6 * sog + 0.7 * Math.min(1, v / 20)) : 0, 0.85 + 0.35 * Math.min(1, v / 25), { art: 'fx', seite: 0.5 * N.seite, tau: 0.05 });
    if (N.e < 1 && !M.drin && jetzt - M.ab > 220) { M.ab = jetzt; const k = Math.min(1, 0.25 + v / 24); laubKlang(k, N.seite); padRumble(0.15 + 0.35 * k, 0.3 + 0.3 * k, 90, 'kerb', 1); }
    M.drin = N.e < (M.drin ? 1.12 : 1);
  }

  // ---- Der Takt (45 ms, updateEngineSound) ---------------------------------------------------------------------------------------------------------------------
  function bodenWetterTakt() {
    if (!audioCtx || !soundEnabled || document.hidden) return;
    const jetzt = performance.now(), dt = Math.min(0.25, Math.max(0, (jetzt - BK.ab) / 1000)); BK.ab = jetzt;
    try { const L = bodenLage(); bodenTakt(L, dt); reifenTakt(L, dt, jetzt); wetterTakt(L, jetzt); naturTakt(L, dt, jetzt); } catch (e) { if (!BK.fehler) { BK.fehler = true; log('Streckenklang: ' + (e && e.message), 'warn'); } }
    if (jetzt - (BK.kehrAt || 0) > 1000) { BK.kehrAt = jetzt; bodenKehren(); }
    clearTimeout(BK.uhr); BK.uhr = setTimeout(bodenKehren, 2500);
  }
  function bodenWetterZustand() { return { lage: BK.lage, betten: Object.keys(BK.betten).map((k) => ({ k, laut: +BK.betten[k].laut.toFixed(3) })), kerb: { menge: BK.kerb.menge, takt: BK.kerb.takt, da: !!BK.kerb.s }, blitz: blitzHell(), donner: BK.donner.length }; }
