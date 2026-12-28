  // =========================================================================
  // REIFEN UND BREMSEN (v2.1.9, WIP): Schaben, Quietschen, Blockieren, Zischen auf Nässe, ABS, Beläge
  // =========================================================================
  // GEFRAGT (28.12.2026): "Reifenrutschen und Bremstöne machst du auch oder hast du schon?"
  //
  // Vorher: zwei gerechnete Schleifen, eine wurde mit der Lenkung lauter, die andere mit dem Pedal, und in LibreCorsa vier Stimmen aus
  // gefiltertem Rauschen. Jetzt Aufnahmen (tools/strecken_boden.py, Teil "reifen") in der Reihenfolge eines echten Reifens: geht er über
  // den Scheitel, schabt er erst dumpf, dann quietscht er. Blockiert oder dreht ein Rad durch, gleitet es viel schneller: lauter und höher.
  // Auf Nässe quietscht nichts, dort zischt das Wasser. Auf losem Boden macht 80k das Rutschen.
  //
  // WAS IM VIRTUELLEN FAHREN GILT, steht seit langem fest: v1.6.83 "nimm das hohe Quietschen raus, und mach, dass es nicht bei jedem
  // Lenkvorgang quietscht", v1.6.91 kein Quietschen im Drift, v1.6.114 "im virtuellen Fahren komplett das Reifenquietschen ausschalten",
  // v1.8.13 in LibreCorsa "je Reifen", die Tonhöhe an der Rutschgeschwindigkeit. Darum ab Werk: das dumpfe Schaben überall, Quietschen
  // nur in LibreCorsa. Die Option "Reifen beim virtuellen Fahren" kann mehr oder gar nichts.
  //
  // Solange die Dateien fehlen, gelten die alten Schleifen (80-sound.js).
  var RB = {
    lage: { virt: false, hand: '', v: 0, nass: 0, bremse: 0, abs: 0, box: false, rad: [0, 1, 2, 3].map(() => ({ n: 0, gl: 0, last: 1, fest: 0, block: 0 })), zahl: 2 },
    mix: { schub: [0, 0, 0, 0], tempoS: [1, 1, 1, 1], quietsch: [0, 0, 0, 0], tempoQ: [1, 1, 1, 1], zisch: 0, tempoZ: 1, abs: 0, reib: 0, tempoR: 1 },
    s: [0, 0, 0, 0], q: [0, 0, 0, 0], schnell: -1e9, zuletzt: -1e9, offen: false,
  };
  // Je Rad (VL, VR, HL, HR) ein Platz um den Kopf, sonst je Achse einer in der Mitte.
  const RB_RAD = [[-0.9, -0.7, -1.5], [1.4, -0.7, -1.5], [-0.9, -0.7, 1.3], [1.4, -0.7, 1.3]], RB_ACHSE = [[0.25, -0.7, -1.5], [0.25, -0.7, 1.3]];
  const rbWeich = (x) => x * x * (3 - 2 * x);
  function reifenDa() { return skDa('reifen_schub') && skDa('reifen_quietsch_0') && skDa('reifen_quietsch_1'); }
  function reifenVirtuell() { const el = $('setting-reifen-virtuell'); return el && el.value ? el.value : 'dumpf'; }

  // ---- 1. WAS TUN DIE REIFEN? --------------------------------------------------------------------------------------------------------------
  // n: 1 = am Scheitel der Reifenkurve, darüber rutscht er. gl: wie schnell er gleitet (m/s). last: 1 = normale Radlast. fest: Anteil auf
  // Asphalt. block: 1 = das Rad steht. B ist die Lage aus 80k (Belag, Tempo, Nässe).
  function reifenLage(B) {
    const L = RB.lage, st = physEngine.state, D = VF.dyn, setz = (k, n, gl, last, fest, block) => { const R = L.rad[k]; R.n = bkKlemme(n, 0, 9); R.gl = bkKlemme(gl, 0, 90); R.last = bkKlemme(last, 0, 1.8); R.fest = fest; R.block = block; };
    L.virt = B.virt; L.hand = B.virt ? vfHandling() : 'echt'; L.v = B.v; L.nass = bkKlemme(B.nass, 0, 1); L.abs = 0; L.zahl = 2; L.bremse = physicsEnabled ? bkKlemme(-throttleY, 0, 1) : 0;
    L.box = B.virt ? !!VF.inBox : pitState !== 'off';
    let boden = 0; for (const k in B.art) boden += B.art[k];
    const fest = B.art.asphalt * B.traegt;
    if (!(boden > 0) || B.flug) { L.v = 0; L.bremse = 0; for (let k = 0; k < 4; k++) setz(k, 0, 0, 1, 0, 0); return L; }   // Pause, Laden, Zuschauer, Fliegen
    if (!B.virt) {
      // Echtes Auto: aus der Querausnutzung, wie bisher ab 60 Prozent (0,6 = etwa 98 km/h bei vollem Lenkausschlag). Pacejka kennt beide Achsen.
      const pac = !!physEngine.config.pacejka, uV = Math.max(st.latUse || 0, pac ? 0.8 * (st.pacNutzV || 0) : 0), uH = pac ? 0.8 * (st.pacNutzH || 0) : 0.92 * (st.latUse || 0), n = (u) => 0.92 + (u - 0.6) * 1.5;
      L.abs = st.absActive ? bkKlemme(st.lcAbsAn || 0.8, 0.4, 1) : 0;
      const steht = bkKlemme(st.lcRadBlock || 0, 0, 1), nV = Math.max(n(uV), L.abs > 0 ? 1.08 : 0, steht > 0.4 ? 1 + steht : 0);
      setz(0, nV, B.v * Math.max(0.1 * nV, steht), 1, fest, steht); setz(1, n(uH), B.v * 0.1 * n(uH), 1, fest, 0);
      return L;
    }
    if (!D) { for (let k = 0; k < 2; k++) setz(k, 0, 0, 1, 0, 0); return L; }
    if (L.hand === 'librecorsa' && D.rad) {   // das Fahrzeugmodell rechnet jedes Rad
      const z = VF.lp, W = z && z.W; L.zahl = 4; if (z && z.E) L.bremse = bkKlemme(z.E.bremse, 0, 1); L.abs = D.absAktiv > 0.08 ? bkKlemme(D.absAktiv, 0.4, 1) : 0;
      for (let k = 0; k < 4; k++) { const w = D.rad[k], b = z && z.belag ? z.belag[k] : 9; setz(k, w.sq !== undefined ? w.sq : w.nutz, w.gleit, W && W.fzN ? w.fz / W.fzN[k] : w.fz === undefined ? 1 : w.fz / 3300, b > 1 ? 1 : 0, B.v > 2 && L.bremse > 0.05 ? bkRampe(w.kap, 0.5, 0.95) : 0); }
      return L;
    }
    if (VF.rallye) { const v = Math.max(B.v, B.rad); setz(0, D.nutzV, v * Math.abs(Math.sin(D.aV || 0)) + 0.1 * v * bkRampe(D.nutzV, 1, 2), 1, fest, 0); setz(1, D.nutzH, v * Math.abs(Math.sin(D.aH || 0)) + (B.rad > B.v + 0.5 ? B.rad - B.v : 0) + (VF.handbremse ? B.v : 0), 1, fest, VF.handbremse && B.v > 2 ? 1 : 0); return L; }
    const P = VF.P || VF_GT3, sp = (C, Bs) => Math.tan(Math.PI / (2 * (C || 1.35))) / (Bs || 10);
    L.abs = st.absActive ? 0.7 : 0;
    setz(0, Math.max(Math.abs(D.aV || 0) / sp(P.CV || P.C, P.BV), L.abs > 0 ? 1.05 : 0), B.v * Math.min(1, Math.abs(D.aV || 0)), 1, fest, 0); setz(1, Math.abs(D.aH || 0) / sp(P.CH || P.C, P.BH), Math.max(B.v, 2) * Math.min(1, Math.abs(D.aH || 0)), 1, fest, 0);
    return L;
  }

  // ---- 2. WAS HÖRT MAN DAVON? Nur gerechnet, ohne Ton (Selbsttest) -----------------------------------------------------------------------------------
  function reifenMischung(L, wahl) {
    const M = RB.mix, lc = L.hand === 'librecorsa', drift = L.hand === 'drift' || L.hand === 'rcdrift', aus = L.virt && wahl === 'aus', trocken = 1 - L.nass, je = L.zahl === 4 ? 0.8 : 1;
    const quietscht = aus || drift ? 0 : !L.virt || lc || wahl === 'voll' ? 1 : 0; let nassSumme = 0;
    for (let k = 0; k < 4; k++) {
      const R = L.rad[k]; M.schub[k] = M.quietsch[k] = 0; if (k >= L.zahl || aus || !(R.fest > 0.02)) continue;
      const g = je * R.fest * Math.sqrt(R.last), gleit = bkRampe(R.gl, 0.25, 3.2), weg = Math.min(1, R.gl / 12);
      const s = g * Math.sqrt(gleit) * rbWeich(bkRampe(R.n, lc ? 0.8 : 0.92, 1.5)) * (drift ? 0.45 : 1) * (1 + 0.35 * R.block);
      M.schub[k] = s * (1 - 0.6 * L.nass); M.tempoS[k] = 0.85 + 0.3 * weg; nassSumme += s * s * L.nass;
      M.quietsch[k] = quietscht * g * gleit * rbWeich(bkRampe(R.n, 1.1, 1.65)) * trocken * trocken; M.tempoQ[k] = 0.84 + 0.42 * Math.sqrt(weg) + 0.08 * R.block;
    }
    M.zisch = Math.min(1, 0.7 * Math.sqrt(nassSumme)); M.tempoZ = 1.05 + 0.25 * Math.min(1, L.v / 50);
    const fest = Math.max(L.rad[0].fest, L.zahl === 4 ? L.rad[1].fest : 0), block = L.zahl === 4 ? Math.min(L.rad[0].block, L.rad[1].block) : L.rad[0].block;
    M.abs = L.v > 2 ? L.abs * (0.55 + 0.45 * Math.min(1, L.v / 25)) * (0.4 + 0.6 * fest) * (1 - 0.4 * L.nass) : 0;
    M.reib = L.bremse > 0.04 && L.v > 0.6 ? Math.pow(L.bremse, 0.8) * Math.min(1.2, Math.pow(L.v / 30, 0.7)) * (1 - 0.9 * block) : 0; M.tempoR = bkKlemme(Math.pow(L.v / 30, 0.45), 0.5, 1.5);   // steht das Rad, reibt kein Belag
    return M;
  }

  // ---- 3. DER TAKT (45 ms, aus bodenWetterTakt) ---------------------------------------------------------------------------------------------------------
  // Das Quietschen bleibt leise (v1.6.83: "auf 50% des aktuellen Levels"), das dumpfe Schaben trägt. echt: Faktor beim echten Auto, das in fast jeder
  // Kurve voll einlenkt.
  const RB_LAUT = { schub: 0.62, quietsch: 0.36, zisch: 0.8, abs: 0.55, reib: 0.34, halt: 0.4, echt: 0.7 };
  function reifenTakt(B, dt, jetzt) {
    if (!reifenDa()) return;
    const L = reifenLage(B), wahl = reifenVirtuell(), M = reifenMischung(L, wahl), vol = tyreVolume / 0.35, vb = brakeVolume / 0.2, vr = vol * (L.virt ? 1 : RB_LAUT.echt), folge = (x, soll, auf, ab) => x + (soll - x) * (1 - Math.exp(-dt / (soll > x ? auf : ab)));
    for (let k = 0; k < 4; k++) {
      // Ein kurzer Lenkstoß soll nicht quietschen: das Schaben kommt sofort, das Quietschen erst, wenn der Reifen wirklich weiterrutscht.
      RB.s[k] = folge(RB.s[k], M.schub[k], 0.05, 0.07); RB.q[k] = folge(RB.q[k], M.quietsch[k], 0.16, 0.06);
      const vier = L.zahl === 4, am = vier ? RB_RAD[k] : RB_ACHSE[k] || RB_ACHSE[0], hinten = vier ? k > 1 : k === 1;
      bett('schub' + k, 'reifen_schub', RB.s[k] * RB_LAUT.schub * vr, M.tempoS[k] * (0.97 + 0.02 * k), { art: 'reifen', am, tau: 0.035 });
      bett('quietsch' + k, 'reifen_quietsch_' + (hinten ? 1 : 0), RB.q[k] * RB_LAUT.quietsch * vr, M.tempoQ[k] * (k % 2 ? 1.035 : 1), { art: 'reifen', am, tau: 0.035 });
    }
    if (skDa('boden_nass')) bett('zisch', 'boden_nass', M.zisch * RB_LAUT.zisch * vol, M.tempoZ, { art: 'reifen', tau: 0.05 });
    if (skDa('reifen_abs')) bett('abs', 'reifen_abs', M.abs * RB_LAUT.abs * vb, 1, { art: 'chassis', tau: 0.02 });
    if (skDa('bremse_reib')) bett('reib', 'bremse_reib', M.reib * RB_LAUT.reib * vb, M.tempoR, { art: 'reifen', am: RB_ACHSE[0], tau: 0.05 });
    bremsHalt(L, wahl, vb, jetzt);
  }
  // Kurz bevor das Auto steht, quietschen die Beläge manchmal: einmal, leise und nur nach einer richtigen Bremsung. In der Box immer. Im
  // virtuellen Fahren nur dort (und mit "Mit Quietschen" überall), und dann der tiefste der drei Töne.
  function bremsHalt(L, wahl, vb, jetzt) {
    if (L.v > 8.3) { RB.schnell = jetzt; RB.offen = true; return false; }
    if (!RB.offen || L.v > 3.9 || L.v < 0.25 || !(L.bremse > 0.15 || L.box)) return false;
    RB.offen = false;
    if (jetzt - RB.schnell > 9000 || jetzt - RB.zuletzt < 6000 || !(vb > 0) || (L.virt ? !L.box && wahl !== 'voll' : false) || (!L.box && Math.random() > 0.6)) return false;
    RB.zuletzt = jetzt;
    return !!skSpiel('bremse_quietsch_' + (L.virt ? 0 : Math.floor(Math.random() * 3)), { art: 'reifen', am: RB_ACHSE[0], laut: RB_LAUT.halt * skZufall(0.7, 1) * vb, tempo: skZufall(0.93, 1.03), an: 0.03 });
  }
  function reifenZustand() { return { lage: RB.lage, mix: RB.mix, wahl: reifenVirtuell() }; }
