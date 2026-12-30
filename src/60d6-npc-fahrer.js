  // ============================== DER FAHRER IM VIRTUELLEN NPC (v2.1.24) ==============================
  // BESTELLT (28.12.2026): "Dann mache das virtuelle NPC Verhalten so realistisch wie möglich".
  //
  // Vorher (gemessen mit omegasim-werkzeug/probes/npc_labor.py, ganze Rennen mit gestellter Uhr):
  //   - alle Gegner reagierten im selben Bild auf Gruen und kamen gleich gut weg;
  //   - jeder fuhr jede Kurve jede Runde gleich, 7 Autos ueberholten sich in 10 Runden ein- bis zweimal;
  //   - sie sahen hoechstens 6,5 Wagenlaengen weit. Bei 200 km/h reicht das nicht zum Bremsen: auf Zolder Auffahrunfaelle mit bis
  //     zu 30 m/s, 7 Dreher in 4 Runden;
  //   - stand ein Auto auf der Ideallinie, hielt das ganze Feld dahinter fuer immer an (620 s, keine einzige Runde).
  // Jetzt sitzt in jedem Gegner ein Fahrer (npc.fahrer) mit denselben Typen wie bei den echten NPCs (KI_TYPEN, 98j):
  //   1. Start: eigene Reaktionszeit (0,16 bis 0,45 s, selten verschlafen) und eigener Antritt mit durchdrehenden Raedern.
  //   2. Form: jede Runde ein wenig anders, jede Kurve mit eigenem Bremspunkt, Kurventempo und Scheitel. Kalte Reifen am Anfang und
  //      nach dem Stopp, schweres Auto mit vollem Tank, Druck von hinten, Schaden.
  //   3. Fehler: zu spaet gebremst, Vorderraeder blockiert, Heck kommt beim Beschleunigen, selten ein Dreher. Haeufiger bei wenig
  //      Konstanz, unter Druck, mit kalten oder abgefahrenen Reifen und im Regen.
  //   4. Verkehr (vfNpcVerkehrPlanen): er sieht so weit, wie er zum Bremsen braucht, haelt einen Zeitabstand, faehrt um stehende und
  //      gedrehte Autos herum, greift dort an, wo es passt (Windschatten auf der Geraden, innen hineinbremsen), bricht ab, wenn er
  //      nicht neben den Gegner kommt, verteidigt hoechstens einmal je Gerade und laesst nebeneinander immer Platz.
  //   5. Schaden macht langsamer und fuehrt zur Reparatur an der Box; Boxenstopps dauern nicht immer gleich lang.
  // Ohne npc.fahrer (Studienmodus VF_STUDIE, gestellte Autos in Selbsttests) gilt NF_NEUTRAL: kein Zufall, keine Fehler.
  var NF = {
    TAKT: 0.1,          // s zwischen zwei Entscheidungen
    BREIT: 1.14,        // Querabstand in Wagenbreiten, ab dem eine Spur frei ist
    NEBEN: 1.36,        // Mindestabstand zum Auto nebenan (Wagenbreiten, Mitte zu Mitte)
    SPUR: 0.84,         // Innen- und Aussenspur: Anteil des nutzbaren Rands
    ZEIT: 0.24,         // s Zeitabstand beim Folgen, dazu bis 0,14 s bei wenig Mut
    VOR0: 0.32,         // Wagenlaengen Luecke bei gleichem Tempo null
    QUER: 3.4,          // Einheiten je s: Spurwechsel ohne Eile
    QUER_EILE: 7.5,     // beim Ausweichen
    LENK: 0.5,          // schneller als dieser Anteil des eigenen Tempos geht es nie zur Seite (langsame Autos brauchen Platz zum Vorbeilenken)
    QUER_A: 11,         // Einheiten je s^2: so weich beginnt und endet er
    LANGSAM: 0.74,      // wer dauerhaft langsamer faehrt als dieser Anteil des Renntempos, wird wie ein Hindernis umfahren
    FEHLER: 0.0036,     // Grundwahrscheinlichkeit je Kurve (sehr konstanter Fahrer, trocken, warm, allein)
  };
  const NF_TYP = {      // Grundwerte je Fahrertyp, jeder Fahrer streut darum
    aggressor: { konstanz: 0.52, mut: 0.92, nerven: 0.60, regen: 0.55, start: 0.80, pflege: 0.30 },
    metronom: { konstanz: 0.94, mut: 0.42, nerven: 0.85, regen: 0.60, start: 0.55, pflege: 0.70 },
    stratege: { konstanz: 0.78, mut: 0.55, nerven: 0.75, regen: 0.65, start: 0.50, pflege: 0.94 },
    rookie: { konstanz: 0.28, mut: 0.62, nerven: 0.22, regen: 0.30, start: 0.35, pflege: 0.40 },
    veteran: { konstanz: 0.86, mut: 0.66, nerven: 0.94, regen: 0.88, start: 0.72, pflege: 0.75 },
  };
  const NF_NEUTRAL = Object.freeze({ tempo: 1, gerade: 1, voraus: 0, gas: 1, gripV: 1, gripH: 1, q: 0, steht: false, sog: 0 });
  function nfGauss() { let s = 0; for (let i = 0; i < 6; i++) s += Math.random(); return (s - 3) * 1.414; }   // rund normalverteilt, hoechstens 4,2 Streuungen
  function nfKlemm(x, a, b) { return x < a ? a : x > b ? b : x; }
  function nfTypName(typ) { const x = typeof KI_TYPEN !== 'undefined' ? KI_TYPEN.find((k) => k.id === typ) : null; return x ? t(x.name) : ''; }
  // Einheiten je echtem Meter: auf echten Strecken deren Massstab, auf gebauten Bahnen der GT3-Massstab.
  function nfMeter() { const m = (VF.frei && VF.frei.massstab > 0 && vfHandling() !== 'schnell') ? VF.frei.massstab : 0; return m > 0 ? m : (100 * TRACK_UNITS_PER_CM / REAL_SCALE); }

  // ---- DER FAHRER --------------------------------------------------------------------------------------------------------
  // Die Typen eines Felds: erst jeder einmal in zufaelliger Reihenfolge, danach frei.
  function nfTypenFeld(n) {
    const alle = Object.keys(NF_TYP), l = alle.slice();
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), x = l[i]; l[i] = l[j]; l[j] = x; }
    while (l.length < n) l.push(alle[Math.floor(Math.random() * alle.length)]);
    return l;
  }
  // fest: Werte dieses Fahrers (v2.1.36, kiFahrerVirtuell in 98j: zu jedem Auto gehoert immer derselbe), was fehlt, streut um den Typ.
  function nfFahrer(typ, fest) {
    const g = NF_TYP[typ] || NF_TYP.veteran, z = (k) => nfKlemm(fest && typeof fest[k] === 'number' ? fest[k] : g[k] + (Math.random() - 0.5) * 0.16, 0.05, 0.98);
    const F = { typ: NF_TYP[typ] ? typ : 'veteran', konstanz: z('konstanz'), mut: z('mut'), nerven: z('nerven'), regen: z('regen'), start: z('start'), pflege: z('pflege'),
      // was vfNpcSteuern in diesem Bild daraus nimmt (Bedeutung wie in NF_NEUTRAL)
      tempo: 1, gerade: 1, voraus: 0, gas: 1, gripV: 1, gripH: 1, q: 0, steht: false, sog: 0,
      // Zustand
      form: 0, k: -1, kTempo: 1, kVoraus: 0, kQ: 0, wurf: 0.5, wurf2: 0.5, plan: '', art: '', seit: 0, stark: 0, fehler: 0, sperre: 0,
      warm: 0, druck: 0, schaden: 0, vorsicht: 0, los: false, warten: 0, reaktion: 0, antritt: 1, seitLos: 0, rauch: 0, verteidigt: -1 };
    F.frueh = Math.random(); F.durst = 1.04 - 0.08 * F.pflege; F.abrieb = 1.15 - 0.30 * F.pflege;   // Boxenrunde, Verbrauch, Verschleiss
    nfStartWuerfeln(F);
    return F;
  }
  // Reaktion und Antritt fuer den naechsten Start.
  function nfStartWuerfeln(F) {
    const echt = !!(VF && VF.frei && VF.frei.massstab > 0 && !VF_STUDIE);
    const sk = echt && typeof vfNpcProzentSkill === 'function' ? vfNpcProzentSkill() : null;
    if (sk) {
      F.reaktion = nfKlemm((0.20 + (1 - F.start) * 0.13 + Math.abs(nfGauss()) * 0.055) * sk.reaktF, 0.14, 0.50);
      if (Math.random() < (0.02 + 0.05 * (1 - F.start)) * sk.reaktF) F.reaktion += (0.26 + Math.random() * 0.36) * sk.reaktF;
      F.antritt = nfKlemm(0.80 + 0.17 * F.start + 0.08 * (sk.u - 0.5) + nfGauss() * 0.045, 0.66, 1);
    } else {
      F.reaktion = nfKlemm(0.20 + (1 - F.start) * 0.13 + Math.abs(nfGauss()) * 0.055, 0.16, 0.5);
      if (Math.random() < 0.02 + 0.05 * (1 - F.start)) F.reaktion += 0.3 + Math.random() * 0.4;   // verschlafen
      F.antritt = nfKlemm(0.80 + 0.17 * F.start + nfGauss() * 0.045, 0.66, 1);
    }
    F.los = false; F.warten = F.reaktion; F.seitLos = 0; F.rauch = 0;
  }

  // Das Startfeld: Koennen je Platz (Tempofaktor) und Typ. Bis 2.1.11 fuhren alle im selben Zug hinter dem Ersten her, jeder hielt jeden auf.
  // Jetzt faehrt jeder sein Tempo; damit Leicht, Mittel und Dynamisch so stark bleiben wie vorher, liegt das Mittel etwas tiefer: gemessen auf
  // drei Bahnen mit 3 und 7 Gegnern gleiche Rundenzeit im Mittel (auf 1 %), der Schnellste rund 2,5 % schneller als der Zug von frueher.
  // Die Reihenfolge kommt aus einem Qualifying mit Streuung: der Schnellste steht meist, aber nicht immer vorn.
  const NF_TYP_TEMPO = { aggressor: 0.003, metronom: 0, stratege: -0.001, rookie: -0.010, veteran: 0.005 };
  // typenVor: Typ je Auto (Reihenfolge des Gegnerplans); nr sagt danach, welches Auto auf dem Startplatz steht. Wie gut einer ist, wird je Rennen gelost.
  function nfStartfeld(n, typenVor) {
    const echt = vfNpcStufe() === 'realistisch', typen = typenVor || nfTypenFeld(n), spanne = echt ? 0.022 : n <= 3 ? 0.012 : 0.016, mitte = echt ? 0.985 : n <= 3 ? 0.975 : 0.953, l = [];
    const rang = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), x = rang[i]; rang[i] = rang[j]; rang[j] = x; }
    for (let i = 0; i < n; i++) l.push({ nr: i, typ: typen[i], tempo: (n > 1 ? spanne * (1 - 2 * rang[i] / (n - 1)) : 0) + NF_TYP_TEMPO[typen[i]] });
    const schnitt = l.reduce((a, x) => a + x.tempo, 0) / Math.max(1, n);
    for (const x of l) { x.tempo = mitte + x.tempo - schnitt; x.quali = x.tempo + nfGauss() * 0.020; }
    return l.sort((a, b) => b.quali - a.quali);
  }
  // Reparatur in Sekunden, dieselbe Rechnung wie beim Spieler (repairRateAt, 70-race.js).
  function nfReparaturS(schaden) { let d = schaden, s = 0; while (d > 0.05 && s < 60) { d -= Math.max(0.01, repairRateAt(d)) * 0.05; s += 0.05; } return s; }
  // Nach dem Dreher: kommt in den naechsten 2,5 s jemand vorbei?
  function nfLueckeFrei(npc) {
    const I = VF.npcIdeal, R = VF.npcRunde || 1, K = vfPfadK();
    if (!I || I.pts !== VF.pts) return true;
    const o = vfNpcProjizieren(I, npc.x, npc.y, npc.idx || 0, NF_PROJ), s = o.s;
    const nah = (sA, v) => { const d = (((s - sA) % R) + R) % R; return d < VF_AUTO.L * 1.5 + v * 2.5; };
    if (VF.aktiv && VF.npcBogen && nah(VF.npcBogen[VF.idx] || 0, Math.max(0, physEngine.state.speedKmh || 0) * K)) return false;
    for (const a of (VF.npcs || [])) if (a !== npc && !a.raus && !a.koAus && !a.derbyAus && isFinite(a.s) && nah(a.s, (a.kmh || 0) * K)) return false;
    return true;
  }

  // ---- DIE KURVEN DER STRECKE --------------------------------------------------------------------------------------------
  // Einmal je Ideallinie: Anfang, Scheitel und Ende (Bogenlaenge der Mittellinie), Seite innen (Vorzeichen der Querlage, + = links),
  // Winkel in Grad. nr[i]: die Kurve, in der Punkt i liegt, sonst die naechste. Kurve = Radius der Ideallinie unter rund 230 m.
  function nfKurven(I) {
    if (I.kurven) return I.kurven;
    const n = I.pts.length, kr = I.kr, bg = I.bogen, R = I.runde, grenze = 1 / (230 * nfMeter()), liste = [];
    const vor = (a, b) => { const d = (b - a) % R; return d < 0 ? d + R : d; };
    let i0 = 0;
    while (i0 < n && Math.abs(kr[i0]) >= grenze) i0++;
    if (i0 < n) {
      let o = null;
      const zu = (bis) => {
        const v = liste[liste.length - 1];
        if (v && v.sg === o.sg && vor(bg[v.bis], bg[o.von]) < 14) { v.bis = bis; v.w += o.w; if (o.max > v.max) { v.max = o.max; v.iS = o.iS; } } else liste.push(Object.assign(o, { bis }));
        o = null;
      };
      for (let z = 0; z <= n; z++) {
        const i = (i0 + z) % n, a = Math.abs(kr[i]), sg = a >= grenze ? Math.sign(kr[i]) : 0;
        if (o && (sg !== o.sg || z === n)) zu((i - 1 + n) % n);
        if (sg && z < n) { if (!o) o = { sg, von: i, bis: i, iS: i, max: 0, w: 0 }; o.w += a * Math.max(0, bg[i + 1] - bg[i]); if (a > o.max) { o.max = a; o.iS = i; } }
      }
    }
    const K = liste.filter((k) => k.w * 180 / Math.PI >= 9).map((k) => ({ von: k.von, bis: k.bis, iS: k.iS, sA: bg[k.von], sS: bg[k.iS], sE: bg[k.bis], innen: -k.sg, winkel: k.w * 180 / Math.PI, kr: k.max }));
    const nr = new Int16Array(n).fill(-1);
    if (K.length) for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let k = 0; k < K.length; k++) { const d = vor(bg[i], K[k].sE); if (d < bd) { bd = d; best = k; } }
      nr[i] = best;
    }
    I.kurven = { liste: K, nr, kM: Float64Array.from(vfNpcKruemmung(I.pts)) };   // kM: Kruemmung der Mittellinie, + = rechts
    return I.kurven;
  }

  // ---- FORM, FEHLER, REIFEN (je Bild einmal, aus vfNpcSteuern) --------------------------------------------------------------
  // Neue Kurve voraus: Bremspunkt, Tempo und Scheitel dieses Mal, und ob ein Fehler kommt.
  function nfKurveZiehen(npc, F, K) {
    const s = 1 - F.konstanz, nass = typeof weather !== 'undefined' && weather === 'rain', eigen = npc.dv ? 0.35 : 1;   // ein Drivatar bringt seine eigene Streuung mit
    const echt = !!(VF && VF.frei && VF.frei.massstab > 0 && !VF_STUDIE && vfNpcStufe() === 'realistisch');
    const sk = echt && typeof vfNpcProzentSkill === 'function' ? vfNpcProzentSkill() : null;
    const streuF = sk ? sk.linieF : 1;
    F.kTempo = 1 + nfGauss() * (0.002 + 0.010 * s) * eigen * (sk ? Math.max(0.55, streuF) : 1);
    F.kVoraus = nfGauss() * (0.012 + 0.055 * s) * eigen * (sk ? Math.max(0.45, streuF * 0.7) : 1);          // s, + = frueher auf der Bremse
    F.kQ = nfGauss() * VF_AUTO.B * (0.03 + 0.11 * s) * eigen * streuF;
    F.wurf = Math.random(); F.wurf2 = Math.random();
    F.plan = '';
    if (!K || F.sperre > 0 || K.winkel < 16) return;
    let p = NF.FEHLER + 0.014 * Math.pow(s, 1.5);
    if (sk) p *= sk.fehlerF;
    p *= 1 + 0.35 * F.mut;
    p *= 1 + 2.4 * F.druck * (1 - F.nerven);
    p *= 1 + 1.4 * (npc.reifen || 0);
    p *= 1 + 0.9 * (1 - F.warm);
    if (nass) p *= 1 + 1.8 * (1 - F.regen);
    if (F.vorsicht > 0) p *= 0.3;                                 // nach einem Fehler erst einmal vorsichtig
    if (npc.duell && /^angriff/.test(npc.duell.modus)) p *= 1.5;
    if (Math.random() >= p * eigen) return;
    const w = Math.random(), dreher = 0.035 * (nass ? 2.4 : 1) * (F.warm < 0.5 ? 1.5 : 1);
    F.plan = w < dreher ? 'dreher' : w < 0.24 ? 'heck' : w < 0.56 ? 'blockiert' : 'spaet';
    F.stark = 0.35 + 0.65 * Math.random();
  }
  function nfFehlerBeginnt(npc, F, art) { F.art = art; F.seit = 0; F.plan = ''; F.fehler++; npc.fehlerZahl = (npc.fehlerZahl || 0) + 1; F.sperre = 9 + Math.random() * 9; F.vorsicht = 14; }
  // Liefert, womit vfNpcSteuern in diesem Bild rechnet. v und top in Modell-km/h, nurRuhe: Gelb, Einfuehrungsrunde, Box.
  function nfTakt(npc, dt, I, v, top, K, nurRuhe) {
    const F = npc.fahrer;
    F.steht = false; F.gas = 1; F.gripV = 1; F.gripH = 1; F.gerade = 1; F.sog = 0;
    // 1. Start: Reaktion, dann der eigene Antritt.
    if (!F.los) {
      F.warten -= dt;
      if (F.warten > 0) { F.steht = true; return F; }
      F.los = true; F.seitLos = 0;
    }
    F.seitLos += dt;
    if (F.seitLos < 2.2 && F.antritt < 1) {
      F.gas = F.antritt + (1 - F.antritt) * nfKlemm((F.seitLos - 1.2) / 1.0, 0, 1);
      if (F.antritt < 0.9 && F.seitLos < 1.1 && (F.rauch -= dt) <= 0) { F.rauch = 0.12; vfNpcRauch(npc.x, npc.y, (npc.h || 0) + 180, 0.75 * (1.15 - F.antritt) * 3); }
    }
    // 2. Reifen warm fahren, Druck und Vorsicht klingen ab.
    const arbeit = Math.min(1, Math.abs(npc.ay || 0) / Math.max(1, vfNpcQuerMax()));
    F.warm = Math.min(1, F.warm + dt * (0.3 + 0.7 * arbeit) / 19);
    F.vorsicht = Math.max(0, F.vorsicht - dt); F.sperre = Math.max(0, F.sperre - dt);
    // 3. Naechste Kurve.
    const KU = nfKurven(I), k = KU.nr[npc.idx || 0], R = I.runde, kurve = k >= 0 ? KU.liste[k] : null;
    if (k !== F.k) {
      if (k <= F.k && F.k >= 0) F.form = F.form * 0.55 + nfGauss() * (0.0008 + 0.0052 * (1 - F.konstanz)) * (npc.dv ? 0.35 : 1);   // neue Runde
      F.k = k;
      nfKurveZiehen(npc, F, kurve);
      if (nurRuhe || VF_STUDIE) F.plan = '';
    }
    let dA = Infinity, inK = false, nachS = false;
    if (kurve) {
      dA = (((kurve.sA - npc.s) % R) + R) % R;
      const lang = (((kurve.sE - kurve.sA) % R) + R) % R, drin = (((npc.s - kurve.sA) % R) + R) % R;
      if (drin <= lang) { inK = true; dA = 0; nachS = drin > (((kurve.sS - kurve.sA) % R) + R) % R; }
    }
    // 4. Tempo in dieser Kurve.
    const nass = typeof weather !== 'undefined' && weather === 'rain';
    let te = F.kTempo + F.form;
    te *= 0.962 + 0.038 * F.warm;
    if (vfNpcSpritAn()) te *= 1 + 0.012 * (0.5 - (npc.tank || 0) / 100);
    if (nass) te *= 1 - 0.03 * (1 - F.regen);
    te *= 1 + F.druck * (0.004 * F.nerven - 0.012 * (1 - F.nerven));
    if (F.vorsicht > 0) te *= 1 - 0.012 * Math.min(1, F.vorsicht / 8);
    if (F.schaden > 0) { te *= 1 - 0.0010 * F.schaden; F.gerade = 1 - 0.0007 * F.schaden; }
    F.voraus = F.kVoraus;
    F.q = F.kQ;
    // 5. Fehler: planen in nfKurveZiehen, hier beginnen und ablaufen lassen.
    if (F.plan && !F.art && F.seitLos > 4 && !nurRuhe) {
      if (F.plan === 'spaet' && !inK && v > top * 0.3 && dA < v * K * 1.6) nfFehlerBeginnt(npc, F, 'spaet');
      else if ((F.plan === 'heck' || F.plan === 'dreher') && nachS && v > top * 0.2) nfFehlerBeginnt(npc, F, F.plan);
    }
    if (F.art) {
      F.seit += dt;
      if (F.art === 'spaet') {
        // Bremspunkt verpasst: zu schnell am Einlenkpunkt, das Auto schiebt ueber die Vorderraeder nach aussen.
        F.voraus -= 0.16 + 0.16 * F.stark;
        te *= 1.03 + 0.05 * F.stark;
        if (inK) { F.gripV = 0.72 - 0.16 * F.stark; F.gas = Math.min(F.gas, 0.35); F.seit = Math.max(F.seit, 2); }
        if (F.seit > 2.55 + 0.5 * F.stark || (F.seit > 1.95 && !inK)) F.art = '';
      } else if (F.art === 'heck') {
        // Zu frueh am Gas: das Heck kommt, er lenkt gegen und geht vom Gas.
        const h1 = 0.16 + 0.12 * F.stark;
        F.gripH = F.seit < h1 ? 0.50 - 0.10 * F.stark : Math.min(1, 0.72 + (F.seit - h1) * 1.1);
        F.gas = F.seit < 0.1 ? 1 : F.seit < 0.75 ? 0.12 : 0.6;
        if (F.seit > 1.25) F.art = '';
      } else if (F.art === 'dreher') {
        F.gripH = 0.34; F.gas = F.seit < 0.2 ? 1 : 0;
        if (F.seit > 0.3) { F.art = ''; nfDreher(npc, v); F.steht = false; return F; }
      }
    }
    F.tempo = te;
    return F;
  }
  // Ein Dreher ohne Beruehrung: derselbe Ablauf wie nach einem Stoss (vfNpcRaus), nur aus dem eigenen Tempo.
  function nfDreher(npc, v) {
    const h = (npc.h || 0) * Math.PI / 180, fx = Math.sin(h), fy = -Math.cos(h), rx = Math.cos(h), ry = Math.sin(h);
    vfNpcRaus(npc, fx, fy, rx, ry, (npc.r || 0) >= 0 ? 0.6 : -0.6, Math.max(0.6, v), 7.5 + 5 * Math.random());
    vfNpcRauch(npc.x, npc.y, npc.h, 0.9);
  }
  // Stoss gegen ein gedrehtes Auto: es wird in Richtung (nx, ny) weggeschoben (vnMs: Aufprall in m/s, hebel: -1 bis 1 dreht mit).
  function nfStossRaus(r, nx, ny, vnMs, hebel) {
    const u = vnMs * 0.62 * (100 * TRACK_UNITS_PER_CM) / REAL_SCALE;
    r.vx += nx * u; r.vy += ny * u; r.wr = nfKlemm(r.wr + (hebel || 0) * vnMs * 9, -245, 245);
    if (r.phase === 'zurueck' && vnMs > 3) { r.phase = 'rutsch'; r.zeit = 0.2; }
  }
  // Schaden durch Beruehrungen (nur mit eingeschaltetem Schadensmodell): leichte Beruehrungen fast nichts, harte bis 45.
  function nfSchaden(npc, vnMs) {
    const F = npc && npc.fahrer;
    if (!F || !vfSchadenAn() || !(vnMs > 2)) return;
    F.schaden = Math.min(100, F.schaden + Math.min(45, (vnMs - 2) * 2.1));
    F.vorsicht = Math.max(F.vorsicht, 8);
  }

  // ---- VERKEHR ------------------------------------------------------------------------------------------------------------
  const NF_AUTOS = [], NF_VORRAT = [];                            // je Bild wiederverwendet, kein neuer Speicher
  const NF_TMP = { j: 0, f: 0, cx: 0, cy: 0, nx: 0, ny: 0, q: 0, kr: 0 }, NF_TMP2 = { j: 0, f: 0, cx: 0, cy: 0, nx: 0, ny: 0, q: 0, kr: 0 };
  const NF_PROJ = { idx: 0, f: 0, s: 0, q: 0, cx: 0, cy: 0, nx: 0, ny: 0 };
  function nfAuto(wer, id, idx, s, q, v, lap, spieler) {
    const i = NF_AUTOS.length, a = NF_VORRAT[i] || (NF_VORRAT[i] = {});
    a.wer = wer; a.id = id; a.idx = idx; a.s = s; a.q = q; a.v = v; a.lap = lap; a.spieler = spieler; a.gedreht = false; a.modus = '';
    a.hw = VF_AUTO.B / 2; a.hl = VF_AUTO.L / 2; a.vq = 0;
    NF_AUTOS.push(a);
    return a;
  }
  // Halbe Breite und Laenge gegen die Fahrtrichtung der Bahn (ein quer stehendes Auto ist breit und kurz) und das Tempo quer
  // (+ = nach links). hGrad: Fahrtrichtung, vy: Quertempo des Autos in Einheiten je s.
  function nfLage(a, hGrad, vy) {
    const nr = VF.nrm && VF.nrm[a.idx];
    if (!nr || !isFinite(hGrad)) return a;
    const h = hGrad * Math.PI / 180, sh = Math.sin(h), ch = Math.cos(h), quer = sh * nr.x - ch * nr.y, laengs = Math.abs(sh * nr.y + ch * nr.x), z = Math.max(0, Math.abs(quer) - 0.12);
    a.hw = Math.min(VF_AUTO.L * 0.52, VF_AUTO.B / 2 + VF_AUTO.L / 2 * z);
    a.hl = z > 0 ? Math.max(VF_AUTO.B / 2, 0.5 * (VF_AUTO.L * laengs + VF_AUTO.B * Math.abs(quer))) : VF_AUTO.L / 2;
    a.vq = a.v * quer + (vy || 0) * (ch * nr.x + sh * nr.y);
    return a;
  }
  // Alle Autos auf der Bahn mit Ort (s laengs, q quer) und Tempo in Einheiten je s: Spieler, Gaeste, NPCs, auch gedrehte.
  function nfAutosSammeln(R, K) {
    NF_AUTOS.length = 0;
    if (VF.aktiv && !VF.hubschrauber && !VF.zuschauer && VF.pts && VF.pts[VF.idx] && VF.nrm && VF.nrm[VF.idx]) {
      const p = VF.pts[VF.idx], nr = VF.nrm[VF.idx];
      nfAuto(null, 'player', VF.idx, VF.npcBogen[VF.idx] || 0, (VF.x - p.x) * nr.x + (VF.y - p.y) * nr.y, Math.max(0, physEngine.state.speedKmh || 0) * K, Math.max(0, (VF.runden || 0) + (VF.fort || 0)), true);
      if (VF.npcIdeal && VF.npcIdeal.pts === VF.pts) { const o = vfNpcProjizieren(VF.npcIdeal, VF.x, VF.y, VF.idx, NF_PROJ), a = NF_AUTOS[0]; if (Math.abs(o.q) < vfHalbW() * 3) { a.s = o.s; a.q = o.q; a.idx = o.idx; } }
      nfLage(NF_AUTOS[0], VF.h, VF.dyn ? VF.dyn.vy : 0);
    }
    // Zweiter Spieler im geteilten Bildschirm.
    if (VF.p2 && VF.aktiv && isFinite(VF.p2.x) && VF.npcIdeal && VF.npcIdeal.pts === VF.pts) {
      const o = vfNpcProjizieren(VF.npcIdeal, VF.p2.x, VF.p2.y, VF.p2.idx || 0, NF_PROJ), e2 = VF.p2.motor || (typeof physEngine2 !== 'undefined' ? physEngine2 : null);
      nfAuto(null, 'player2', o.idx, o.s, o.q, Math.max(0, (VF.p2.kmh !== undefined ? VF.p2.kmh : e2 && e2.state ? e2.state.speedKmh : 0) || 0) * K, Math.max(0, (VF.p2.runden || 0) + (VF.p2.fort || 0)), true);
      if (isFinite(VF.p2.h)) nfLage(NF_AUTOS[NF_AUTOS.length - 1], VF.p2.h, 0);
    }
    // v1.9.52: Host-NPCs nehmen auch auf menschliche Online-Gaeste Ruecksicht (Ueberholen, Abstand, Windschatten).
    if (typeof im !== 'undefined' && im && im.an && im.rennen && im.geister) {
      for (const pid in im.geister) {
        const g = im.geister[pid], o = g && g.o;
        if (!o || !Number.isFinite(o.s)) continue;
        nfAuto(null, 'mp:' + pid, o.idx || 0, o.s, o.q || 0, Math.max(0, Math.min(340 * K, Number(g.rateMittel || g.rate || 0) * R)), Number.isFinite(o.r) ? o.r : 0, true);
      }
    }
    for (let ni = 0; ni < VF.npcs.length; ni++) {
      const n = VF.npcs[ni];
      if (n.koAus || n.derbyAus) continue;
      const lap = Math.max(0, (n.weg || 0) / Math.max(1, R));
      if (n.raus) {
        // Gedreht: ein Hindernis dort, wo es wirklich steht oder rutscht.
        if (!VF.npcIdeal || VF.npcIdeal.pts !== VF.pts) continue;
        const o = vfNpcProjizieren(VF.npcIdeal, n.x, n.y, n.idx || 0, NF_PROJ), vL = Math.max(0, (n.raus.vx || 0) * -o.ny + (n.raus.vy || 0) * o.nx), a = nfAuto(n, 'npc:' + ni, o.idx, o.s, o.q, vL, lap, false);
        nfLage(a, n.h, 0); a.gedreht = true; a.vq = (n.raus.vx || 0) * o.nx + (n.raus.vy || 0) * o.ny;
        continue;
      }
      const q = (typeof n.qIst === 'number' && isFinite(n.qIst)) ? n.qIst : (n.offset || 0) + (n.versatz || 0);
      const s = (typeof n.s === 'number' && isFinite(n.s)) ? n.s : (VF.npcBogen[n.idx] || 0);
      nfLage(nfAuto(n, 'npc:' + ni, n.idx || 0, s, q, (n.kmh || 0) * K * (n.streck || 1), lap, false), n.h, n.vy).modus = n.duell ? n.duell.modus : '';
    }
    return NF_AUTOS;
  }
  // Tempo, mit dem man hinter einem Auto mit Tempo vf in der Luecke g noch sicher bremsen kann (Reaktion tau, Bremse b). Bei
  // gleichem Tempo stellt sich der Abstand vor0 + tau * v ein.
  function nfSicher(g, vor0, vf, b, tau) { const w = b * tau; return Math.max(0, Math.sqrt(Math.max(0, w * w + 2 * b * (g - vor0) + vf * vf)) - w); }
  // Weg bis zu einem Auto, das auf der Mittellinie dV weiter vorn liegt, auf der eigenen Spur gemessen: innen in der Haarnadel ist er
  // nicht einmal halb so lang. Auf der Mittellinie gemessen fuhren sie dort aufeinander auf.
  function nfWeg(I, KU, ich, dV, qB) {
    const bg = I.bogen, n = I.pts.length, m = Math.min(6, Math.max(1, Math.ceil(dV / 7))), ds = dV / m;
    let j = ich.idx, s = ich.s + ds * 0.5, weg = 0;
    for (let i = 0; i < m; i++, s += ds) {
      const x = s >= I.runde ? s - I.runde : s;
      if (x < bg[j]) j = 0;
      while (j < n - 1 && bg[j + 1] <= x) j++;
      weg += ds * Math.max(0.3, 1 + KU.kM[j] * (ich.q + (qB - ich.q) * (i + 0.5) / m));
    }
    return weg;
  }
  // Zusaetzlicher Querabstand nebeneinander in engen Kurven: die Enden des inneren Autos ragen nach aussen.
  function nfKurvPlatz(KU, idx, q) {
    if (!KU) return 0;
    const n = KU.kM.length, k = Math.max(Math.abs(KU.kM[idx]), Math.abs(KU.kM[(idx + 3) % n]), Math.abs(KU.kM[(idx + 6) % n]));
    return k < 0.008 ? 0 : Math.min(2.6, VF_AUTO.L * VF_AUTO.L / 8 * k / Math.max(0.25, 1 - k * Math.abs(q)));
  }
  // Querlage auf dem Weg in die Box, durch sie hindurch und wieder hinaus, bei Bogenlaenge s (Punkt idx).
  function nfBoxQ(n, X, s, idx) {
    const G = X.geo;
    if (!G) return n.qIst || 0;
    if (G.O.weg) return nfBoxSoll(n, X, s, NF_FORM).q;
    const nb = G.O.bucht ? vfNpcBucht(VF.pts.length) : null, bb = nb ? nb[idx] || 0 : 0;
    const q = (VF.boxSeite || VF_BOX_SEITE) * (vfNpcBoxRand(G.O) + bb - (G.wechsel > 0 ? vfNpcBoxGasse(G.O, bb) : 0));
    if (X.phase !== 'anfahrt') return q;
    const d = vfNpcBoxVor(s, G.ein, G.R), u = d > G.R / 2 ? 1 : nfKlemm(1 - d / nfAnlauf(G, X), 0, 1), von = (n.offset || 0) + (X.von || 0);
    return von + (q - von) * u * u * (3 - 2 * u);
  }
  // DER WEG DURCH DIE BOXENGASSE auf gebauten Strecken und auf echten ohne eingezeichnete Boxenfelder. Vorher folgte die Querlage der Buchttiefe Punkt fuer Punkt: die Gegner bogen mit
  // 40 Grad ab, holten vor der Einfahrt nach innen aus und sprangen am Platz in die Laengsrichtung. Jetzt ein glatter Weg: am Rand entlang,
  // Rampe in die Gasse, Schwenk in den eigenen Platz und dasselbe zurueck. x = Weg hinter der Einfahrt (Punkt O.ein), Querlagen ohne Seite.
  function nfBoxWegBauen(pts, O, bb) {
    const n = pts.length, halb = vfHalbW(), B = VF_AUTO.B, L = VF_AUTO.L;
    let mx = 0; for (let k = 0; k < O.len; k++) mx = Math.max(mx, bb[(O.m0 + k) % n]);
    let qP = vfNpcBoxRand(O) + mx, qL = qP - vfNpcBoxGasse(O, mx); const qE = halb - B * 0.62;
    if (!(qL > qE + 0.5)) return null;
    const X = [], T = []; let x = 0; const von = (O.ein - 1 + n) % n, zahl = ((O.aus - O.ein + n) % n) + 3;
    for (let k = 0; k < zahl; k++) { const i = (von + k) % n, j = (i + 1) % n; X.push(x); T.push(bb[i] || 0); x += Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y); }
    const x0 = X[1]; for (let k = 0; k < zahl; k++) X[k] -= x0;                     // 0 = Punkt O.ein
    const tief = (p) => { if (p <= X[0] || p >= X[zahl - 1]) return 0; let k = 0; while (k < zahl - 2 && X[k + 1] < p) k++; return T[k] + (T[k + 1] - T[k]) * (p - X[k]) / Math.max(1e-6, X[k + 1] - X[k]); };
    const M = VF.frei ? nfBoxMauer(pts, von, zahl, X) : null; let F = null;
    if (VF.frei) {
      if (!M) return null;
      const Z = VF.frei.boxMass || {};
      qL = Math.max(qL, M.q + B / 2 + 0.7, Z.spur || 0); qP = Math.max(qP, Math.min(halb + mx - B * 0.75, qL + B * 1.75)); if (Z.platz) qP = Math.min(qP, Z.platz);
      F = nfBoxFelder(pts, O, von, zahl, X); if (F) qP = F.q;
      if (qP - qL < B * 1.2) return null;
    }
    const W = { qE, qL, qP, r0: X[0] + 0.5, r1: 0, e0: 0, e1: X[zahl - 1] - 0.5, w: 15, stops: [] }, lang = W.e1 - W.r0, ramp = Math.min(18, lang * 0.3);
    W.r1 = W.r0 + ramp; W.e0 = W.e1 - ramp;
    // Rampen so legen, dass die Autos mit allen Ecken auf dem Belag bleiben und auf echten Strecken an der Boxenmauer vorbeikommen.
    const passt = (a, b, ueber) => {
      for (let p = a; p <= b; p += 1) {
        nfBoxForm(W, p, 0, false, NF_FORM);
        const c = Math.sqrt(1 + NF_FORM.p * NF_FORM.p), s = Math.abs(NF_FORM.p) / c, sg = Math.sign(NF_FORM.p || 1), q = NF_FORM.q;
        for (let e = -1; e <= 1; e += 2) {
          const pe = p + L / 2 * e / c, qe = q + L / 2 * s * e * sg;
          if (qe + B / 2 / c > halb + tief(pe) + (ueber || 0.1)) return false;
          if (M && pe > M.a && pe < M.e && qe - B / 2 / c < nfMauerBei(M, pe) + 0.3) return false;
        }
      }
      return true;
    };
    if (M) {
      // Echte Strecke: die laengste Rampe, die zwischen Belagkante und Mauer hindurchpasst (hoechstens 70 Einheiten). Steht die Mauer noch,
      // wo die Gasse schon schmaler ist als ein Auto (Hockenheim, Ausfahrt), nimmt er aussen so wenig Streifen neben dem Belag mit wie noetig.
      const suche = (vorn, ueber, kurz) => {
        for (let l = 70; l >= kurz; l -= 4) for (let k = 0; k <= 30; k++) {
          const d = (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 2;
          if (vorn) { W.r0 = X[0] + d; W.r1 = W.r0 + l; if (passt(W.r0 - 4, W.r1 + 3, ueber)) return true; } else { W.e1 = X[zahl - 1] + d; W.e0 = W.e1 - l; if (passt(W.e0 - 3, W.e1 + 4, ueber)) return true; }
        }
        return false;
      };
      // Stufen [Ueberstand, kuerzeste Rampe]: neben der weissen Linie liegt noch gut eine Einheit Asphalt; lieber dort entlang als scharf abbiegen.
      const wahl = [[0.9, 46], [1.8, 30], [0.9, 14], [2.7, 14], [3.6, 14]];
      if (!wahl.some((w) => suche(true, w[0], w[1])) || !wahl.some((w) => suche(false, w[0], w[1]))) return null;
    } else {
      for (let k = 0; k < 14 && !passt(W.r0 - 4, W.r1 + 3); k++) { W.r0 += 0.7; W.r1 += 0.7; }
      for (let k = 0; k < 14 && !passt(W.e0 - 3, W.e1 + 4); k++) { W.e0 -= 0.7; W.e1 -= 0.7; }
    }
    // Halteplaetze im vollen Teil, mit Platz zum Ein- und Ausschwenken.
    const m0 = X[1 + (O.m0 - O.ein + n) % n], m1 = X[Math.min(zahl - 1, 1 + (O.m0 - O.ein + n) % n + O.len - 1)], schwenk = VF.frei ? Math.max(16, (qP - qL) * 3.9) : 16, luft = VF.frei ? schwenk * 0.8 : 4, a = Math.max(m0 + L * 0.65, W.r1 + luft), e = Math.min(m1 - L * 0.65, W.e0 - luft), platz = e - a;
    if (platz < -L * 0.5) return null;
    if (F) {
      // Eingezeichnete Felder: jedes zweite oder dritte, so dass zum Einschwenken Platz bleibt, moeglichst in der Mitte der Gasse.
      const f = F.x.filter((x) => x >= a && x <= e), m = Math.max(1, Math.ceil(schwenk * 0.85 / F.b)), z = Math.min(8, Math.floor((f.length - 1) / m) + 1);
      if (!f.length) return null;
      const los = Math.floor((f.length - 1 - (z - 1) * m) / 2);
      for (let k = 0; k < z; k++) W.stops.push(f[los + k * m]);
      W.w = Math.min(schwenk, z > 1 ? m * F.b * 1.1 : schwenk);
      return W;
    }
    const N = Math.max(1, Math.min(8, Math.floor(Math.max(0, platz) / (L * (VF.frei ? 3.2 : 1.95))) + 1)), ab = N > 1 ? Math.min(L * (VF.frei ? 3.4 : 2.6), platz / (N - 1)) : 0, mitte = (a + e) / 2;
    for (let k = 0; k < N; k++) W.stops.push(mitte + (k - (N - 1) / 2) * ab);
    W.w = N > 1 ? Math.min(schwenk, ab * (VF.frei ? 1.1 : 0.9)) : Math.min(schwenk, Math.max(10, (W.e1 - W.r0) * 0.22));
    return W;
  }
  // Eingezeichnete Boxenfelder (O.felder, 60d) als Weg x je Feld, Breite b und Querlage q der Mitte. Andere Querstriche (Haltelinien) fallen heraus.
  function nfBoxFelder(pts, O, von, zahl, X) {
    const st = O.felder && O.felder.striche, n = pts.length;
    if (!st || O.felder.length < 4) return null;
    const x = (f) => { const k = ((f - von) % n + n) % n, i = Math.min(zahl - 2, Math.floor(k)); return X[i] + (X[i + 1] - X[i]) * (k - i); };
    const sg = VF.boxSeite || VF_BOX_SEITE, nah = (P, i0) => { let b = i0, d = Infinity; for (let r = -6; r <= 6; r++) { const i = (i0 + r + n) % n, w = (pts[i].x - P[0]) ** 2 + (pts[i].y - P[1]) ** 2; if (w < d) { d = w; b = i; } } return b; };
    const L = O.felder.map((f, k) => {
      const i = Math.round(f) % n, l = st[k], q = [];
      for (const s of l) for (const P of s) { const j = nah(P, i), nr = VF.nrm[j]; q.push(sg * ((P[0] - pts[j].x) * nr.x + (P[1] - pts[j].y) * nr.y)); }
      const p = l.map((s) => (s[0][0] + s[1][0]) / 2), r = l.map((s) => (s[0][1] + s[1][1]) / 2);
      return { x: x(f), b: Math.hypot(p[1] - p[0], r[1] - r[0]), q: (Math.min.apply(null, q) + Math.max.apply(null, q)) / 2 };
    });
    const mitte = L.map((o) => o.b).sort((a, b) => a - b)[Math.floor(L.length / 2)], gut = L.filter((o) => Math.abs(o.b - mitte) < mitte * 0.15);
    if (gut.length < 3 || mitte < VF_AUTO.L * 1.2) return null;
    return { x: gut.map((o) => o.x).sort((a, b) => a - b), b: mitte, q: gut.map((o) => o.q).sort((a, b) => a - b)[Math.floor(gut.length / 2)] };
  }
  // Die Boxenmauer einer echten Strecke (steg in img/strecken/*.json) auf dem Weg: Anfang a, Ende e (Einheiten wie X), Aussenkante w je Stelle x und groesste Aussenkante q.
  function nfBoxMauer(pts, von, zahl, X) {
    const ti = (VF.frei && VF.frei.tiles && VF.frei.tiles.length ? VF.frei.tiles : VF.tiles) || [], st = (ti.find((x) => x && x.steg) || {}).steg, n = pts.length;
    if (!st || !st.pts || st.pts.length < 2) return null;
    const sg = VF.boxSeite || VF_BOX_SEITE, M = { a: Infinity, e: -Infinity, q: 0, x: [], w: [] }, V = [];
    for (const p of st.pts) {
      let bd = Infinity, bk = -1; for (let k = 0; k < zahl; k++) { const c = pts[(von + k) % n], d = (c.x - p[0]) ** 2 + (c.y - p[1]) ** 2; if (d < bd) { bd = d; bk = k; } }
      const i = (von + bk) % n, nr = VF.nrm && VF.nrm[i], q = nr ? sg * ((p[0] - pts[i].x) * nr.x + (p[1] - pts[i].y) * nr.y) : Math.sqrt(bd);
      if (!(q > 0)) continue;
      M.a = Math.min(M.a, X[bk]); M.e = Math.max(M.e, X[bk]); M.q = Math.max(M.q, q + (st.b || 2) / 2); V.push([X[bk], q + (st.b || 2) / 2]);
    }
    V.sort((a, b) => a[0] - b[0]);
    for (const v of V) { const z = M.x.length - 1; if (z >= 0 && v[0] - M.x[z] < 0.05) M.w[z] = Math.max(M.w[z], v[1]); else { M.x.push(v[0]); M.w.push(v[1]); } }
    if (!(M.e > M.a)) return null;
    M.a -= (VF.frei && VF.frei.boxMass && VF.frei.boxMass.davor) || 2; M.e += 2;   // vor der Mauer kann ein Anpralldaempfer stehen, am Ende die Ampel
    return M;
  }
  // Aussenkante der Mauer bei x, 0 = dort steht keine.
  function nfMauerBei(M, x) {
    if (!M || x < M.a || x > M.e) return 0;
    let k = 0; while (k < M.x.length - 2 && M.x[k + 1] < x) k++;
    const a = M.x[k], b = M.x[k + 1];
    return b > a ? M.w[k] + (M.w[k + 1] - M.w[k]) * nfKlemm((x - a) / (b - a), 0, 1) : M.w[k];
  }
  // Querlage q, Steigung p und Kruemmung k des Weges bei x (Stufen 6u^5 - 15u^4 + 10u^3: ohne Knick und ohne Lenksprung).
  const NF_FORM = { q: 0, p: 0, k: 0 };
  function nfStufe(x, a, b, h, out) {
    const u = (x - a) / (b - a);
    if (u <= 0) return out;
    if (u >= 1) { out.q += h; return out; }
    const w = b - a, v = 1 - u;
    out.q += h * u * u * u * (u * (6 * u - 15) + 10); out.p += h * 30 * u * u * v * v / w; out.k += h * 60 * u * v * (1 - 2 * u) / (w * w);
    return out;
  }
  function nfBoxForm(W, x, stop, haelt, out) {
    out.q = W.qE; out.p = 0; out.k = 0;
    nfStufe(x, W.r0, W.r1, W.qL - W.qE, out); nfStufe(x, W.e0, W.e1, W.qE - W.qL, out);
    if (haelt) { nfStufe(x, stop - W.w, stop, W.qP - W.qL, out); nfStufe(x, stop, stop + W.w, W.qL - W.qP, out); }
    return out;
  }
  function nfBoxX(G, s) { const R = G.R; return ((s - G.ein + R * 1.5) % R) - R / 2; }
  // Dasselbe fuer einen NPC auf seinem Weg, mit Vorzeichen (+ = links) und Anfahrt vom Rennweg zum Rand.
  function nfBoxSoll(n, X, s, out) {
    const G = X.geo, W = G.O.weg, x = nfBoxX(G, s), sg = VF.boxSeite || VF_BOX_SEITE;
    nfBoxForm(W, x, nfBoxX(G, G.stop), X.dauer > 0, out);
    out.q *= sg; out.p *= sg; out.k *= sg;
    if (X.phase === 'anfahrt' && x < W.r0) {
      const bis = W.r0 - 5, ab = -Math.max(20, Math.min(G.vor, X.abD || Infinity), 16 - bis), von = (n.offset || 0) + (X.von || 0), h = out.q - von;
      out.q = von; out.p = 0; out.k = 0; nfStufe(x, ab, bis, h, out);
    }
    return out;
  }
  // Hoechsttempo (Einheiten je s) auf dem Rest des Weges, so dass jede Biegung mit wenig Querkraft geht.
  function nfBoxTempo(npc, X, G, aB) {
    const I = VF.npcIdeal, KU = nfKurven(I);
    const aQ = VF.frei ? 9 : 13, aL = (VF.frei ? 1 : 1.2) * aB;
    let v2 = 1e6, j = npc.idx || 0;
    for (let d = 0; d <= 36; d += 3) {
      const o = nfBoxSoll(npc, X, npc.s + d, NF_FORM); j = vfNpcIdealPunkt(I, npc.s + d, j, NF_TMP2).j;
      const k = Math.abs(o.k - KU.kM[j] / Math.max(0.35, 1 + KU.kM[j] * o.q));
      if (k > 1e-3) v2 = Math.min(v2, aQ / k + aL * d);
    }
    return Math.sqrt(v2);
  }
  // Lenken auf dem Weg: Vorsteuerung aus der Kruemmung, dazu Fehler in Richtung und Querlage.
  function nfBoxLenken(npc, X, I, achse, v) {
    const kM = nfKurven(I).kM[npc.idx || 0], kr = kM / Math.max(0.35, 1 + kM * (npc.qIst || 0)), o = nfBoxSoll(npc, X, npc.s + v * 0.06, NF_FORM), nr = vfNpcIdealPunkt(I, npc.s, npc.idx, NF_TMP), h = npc.h * Math.PI / 180, quer = Math.sin(h) * nr.nx - Math.cos(h) * nr.ny, laengs = -Math.sin(h) * nr.ny - Math.cos(h) * nr.nx;
    const w = Math.atan2(quer, Math.max(0.2, laengs)), kL = -kr + o.k + 0.40 * nfKlemm(Math.atan(o.p) - w, -0.6, 0.6) + 0.045 * nfKlemm(o.q - (npc.qIst || 0), -3, 3);
    return -Math.atan(achse * kL);
  }
  // Am Halteplatz: der Rest bis zur genauen Lage wird in einer halben Sekunde herausgenommen statt gesprungen.
  function nfEinrasten(npc, X, dt) {
    const E = X.rast;
    if (!E || !(E.f > 0)) return;
    E.f = Math.max(0, E.f - dt / 0.45); const f = E.f * E.f * (3 - 2 * E.f);
    npc.x = E.x + E.dx * f; npc.y = E.y + E.dy * f; npc.h = E.h + E.dh * f;
  }
  // Ausfahrt: wer auf der Strecke ankommt, hat Vorfahrt. Er wartet am Ende der Gasse, hoechstens 6 s.
  function nfAusfahrt(n, ich, G, R, L, Bq, b, h) {
    const X = n.box, W = G.O.weg, x = nfBoxX(G, ich.s), rest = W.e0 - 1 - x;
    if (rest < -1 || rest > L * 4) { X.ausWart = 0; return; }
    if ((X.ausWart || 0) > 6) return;
    const tIch = (Math.max(0, rest) + (W.e1 - W.e0)) / Math.max(8, ich.v), qE = (VF.boxSeite || VF_BOX_SEITE) * W.qE;
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i];
      if (a === ich || a.v < 6 || (a.wer && a.wer.box && a.wer.box.phase && a.wer.box.phase !== 'zurueck')) continue;
      const dA = (((G.ein + W.e1 - a.s) % R) + R) % R, tA = dA / a.v, qA = VF.npcIdeal ? vfNpcIdealPunkt(VF.npcIdeal, G.ein + W.e1, a.idx, NF_TMP).q : a.q;
      if (dA > R / 2 || Math.min(Math.abs(qA - qE), Math.abs(a.q - qE)) > Bq + 0.6 || tA > tIch + 1.1 || tA < tIch - 1.3) continue;
      X.ausWart = (X.ausWart || 0) + h;
      n.vSicher = Math.min(n.vSicher, Math.sqrt(2 * b * 0.6 * Math.max(0, rest)));
      return;
    }
  }
  // Querlage des eigenen Halteplatzes, mit Seite (idx: ein Punkt in seiner Naehe).
  function nfPlatzQ(G, idx) {
    const nb = G.O.bucht && !G.O.weg ? vfNpcBucht(VF.pts.length) : null;
    return (VF.boxSeite || VF_BOX_SEITE) * (G.O.weg ? G.O.weg.qP : vfNpcBoxRand(G.O) + (nb ? nb[idx] || 0 : 0));
  }
  // Auf so vielen Einheiten vor der Einfahrt wechselt er an den Rand (X.abD: spaeter, weil dort noch jemand neben ihm war).
  function nfAnlauf(G, X) { return Math.max(16, Math.min(G.vor, X.abD || Infinity)); }
  // Anfahrt: an den Rand der Boxenseite erst, wenn dort niemand neben ihm faehrt; wer hinten liegt, laesst sich zurueckfallen (v2.1.28).
  // Vorher zogen zwei, die nebeneinander zur Box fuhren, in dieselbe Spur.
  function nfAnfahrt(n, ich, G, R, L) {
    const X = n.box, sg = VF.boxSeite || VF_BOX_SEITE, B = VF_AUTO.B, d = vfNpcBoxVor(ich.s, G.ein, R);
    if (d > R * 0.5) return;
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i];
      if (a === ich) continue;
      const dV = (((a.s - ich.s) % R) + R) % R, dH = R - dV, vorn = dV < dH, weit = sg * (a.q - ich.q), auch = !!(a.wer && a.wer.box && a.wer.box.phase === 'anfahrt');
      if (Math.abs(weit) > B * 4 || (vorn ? dV : dH) > L * 1.25 + Math.max(0, vorn ? ich.v - a.v : a.v - ich.v) * 0.6) continue;
      if (weit > B * 0.35) { X.von = ich.q - (n.offset || 0); X.abD = d; }           // er liegt auf der Boxenseite: noch auf der eigenen Spur bleiben
      if (vorn && a.v > 3 && (weit > B * 0.35 || (auch && weit < -B * 0.35))) n.vSicher = Math.min(n.vSicher, Math.max(4, a.v - 6));
    }
  }
  // Ausscheren aus dem Halteplatz: ist auf der Durchfahrtsspur jemand direkt neben ihm, bleibt er im Platz, bis der vorbei ist (v2.1.28).
  // Vorher fuhren beide im selben Augenblick los und beruehrten sich.
  function nfAusscheren(n, ich, G, R, L) {
    const qP = nfPlatzQ(G, ich.idx), B = VF_AUTO.B;
    if (Math.abs(ich.q - qP) > B * 0.12) return;                 // schon draussen: jetzt hat er Vorrang
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i], d = (((a.s - ich.s) % R) + R) % R, dq = Math.abs(a.q - qP);
      if (a !== ich && Math.min(d, R - d) < L * 1.12 && dq > B * 0.9 && dq < B * 1.9) { n.vSicher = 0; return; }
    }
  }
  // Freigabe an der Box: erst losfahren, wenn auf der Durchfahrtsspur niemand kommt.
  function nfGasseFrei(npc) {
    const R = VF.npcRunde || 1, K = vfPfadK(), L = VF_AUTO.L, X = npc.box;
    const W = X.geo && X.geo.O.weg, sg = VF.boxSeite || VF_BOX_SEITE, qS = W ? sg * W.qL : npc.qIst || 0;
    const im = (s, q, v) => { const dH = (((npc.s - s) % R) + R) % R, dV = R - dH; return Math.min(Math.abs(q - (npc.qIst || 0)), Math.abs(q - qS) + VF_AUTO.B * 0.5) < VF_AUTO.B * 1.9 && (v > 0.5 ? dH < L * 1.25 + v * 1.4 || dV < L * 1.25 : Math.min(dH, dV) < L * 1.12); };
    for (const a of (VF.npcs || [])) if (a !== npc && !a.koAus && !a.derbyAus && !a.raus && a.box && a.box.phase && a.box.phase !== 'stand' && isFinite(a.s) && im(a.s, a.qIst || 0, (a.kmh || 0) * K)) return false;
    if (VF.aktiv && VF.npcIdeal && VF.npcIdeal.pts === VF.pts && X.geo && X.geo.O.bucht) {
      const o = vfNpcProjizieren(VF.npcIdeal, VF.x, VF.y, VF.idx, NF_PROJ);
      if (Math.abs(o.q) > vfHalbW() * 0.9 && im(o.s, o.q, Math.max(0, physEngine.state.speedKmh || 0) * K)) return false;
    }
    return true;
  }
  // Der eigene Halteplatz oder der naechste freie, -1 = alle besetzt. Besetzt ist ein Platz, solange ein anderer auf dem Weg dorthin
  // ist, dort steht oder gerade losfaehrt, oder solange der Spieler dort steht.
  function nfBoxPlatz(npc) {
    const O = VF.npcBoxOrt && VF.npcBoxOrt.pts === VF.pts ? VF.npcBoxOrt : vfNpcBoxOrt(VF.pts), zahl = O.plaetze || 1, frei = VF.frei && O.bucht && !O.weg && O.felder.length >= 2;
    const feld = (p) => frei ? vfNpcFeldK(p % 3, O.felder.length) : p % zahl, belegt = {};
    for (const a of (VF.npcs || [])) if (a !== npc && a.box && a.box.phase && a.box.phase !== 'zurueck' && !a.raus) belegt[feld(a.boxPlatz || 0)] = true;
    const eigen = (npc.boxPlatz || 0) % zahl;
    if (VF.aktiv && O.bucht && (VF.inBox || physEngine.state.speedKmh < 0.3) && VF.npcBogen) {
      const s = VF.npcBogen[VF.idx] || 0, R = VF.npcRunde || 1;
      for (let p = 0; p < zahl; p++) { const G = vfNpcBoxGeo(Object.assign({}, npc, { boxPlatz: p, box: { geo: null } }), npc.bahn && npc.bahn.mitte ? npc.bahn.mitte : npc.bahn, VF.pts), d = Math.abs(((G.stop - s + R * 1.5) % R) - R / 2); if (d < VF_AUTO.L * 1.3) belegt[feld(p)] = true; }
    }
    for (let i = 0; i < zahl; i++) { const p = (eigen + i) % zahl; if (!belegt[feld(p)]) return p; }
    return -1;
  }
  // Wie viele Runden frueher als noetig dieser Fahrer an die Box kommt, ohne dass es einen Stopp mehr kostet: sonst kommen alle in
  // derselben Runde und stehen Schlange.
  function nfBoxFrueh(npc, jeRunde, rest, reicht) {
    const F = npc.fahrer;
    if (!F || !(jeRunde > 0)) return 0;
    const jeTank = 100 / jeRunde, wunsch = F.frueh * Math.min(3, jeTank * 0.25);
    if (!isFinite(rest)) return wunsch;
    const fehlt = Math.max(0, rest - reicht);
    return Math.max(0, Math.min(wunsch, Math.ceil(fehlt / jeTank) * jeTank - fehlt - 0.3));
  }
  // ---- VORAUSSCHAU: wo jedes Auto in 0,4 / 0,8 / 1,2 s quer liegt. Einmal je Bild fuer alle (a.p), damit jeder mit dem Plan der anderen
  // rechnet statt mit ihrer Querlage von jetzt: in der Kurve wandern alle ueber die ganze Bahnbreite.
  const NF_T = [0.4, 0.8, 1.2];
  // So schnell kommt er zur Seite (Einheiten je s).
  function nfQuerTempo(D, v) { return Math.min(D && D.eile ? NF.QUER_EILE * 0.75 : NF.QUER * 0.92, NF.LENK * v + 0.6); }
  // Geplante Querlage eines NPC, wenn er dV weiter vorn ankommt (dort Bogenlaenge s, Punkt nahe idx).
  function nfPlanQ(n, I, a, s, idx, dV) {
    const D = n.duell, v = Math.max(6, a.v), w = nfQuerTempo(D, v) * Math.max(0, dV / v - 0.06);
    if (n.box && n.box.phase && n.box.phase !== 'zurueck') return nfBoxQ(n, n.box, s, idx);
    if (D && D.spur) return a.q + nfKlemm(D.zielQ - a.q, -w, w);
    if (!I) return (n.offset || 0) + (n.versatz || 0);
    const t = Math.max(0, dV / v), off = n.offset || 0, mix = n.idealMix || 0, mixD = n.neben ? mix : Math.min(1, mix + ((n.weg || 0) - (n.wegAb || 0) > VF_AUTO.L * 18 ? 1.6 * t : dV / (14 * VF_AUTO.L)));
    const hier = off * (1 - mix) + vfNpcIdealPunkt(I, a.s, a.idx, NF_TMP2).q * mix, dort = off * (1 - mixD) + vfNpcIdealPunkt(I, s, idx, NF_TMP2).q * mixD;
    if (n.spurM > 0 && isFinite(n.spurQ)) {
      // Er blendet gerade auf die Linie zurueck: dieselbe Kurve wie in nfSpurFahren.
      const u = Math.max(0, (n.spurU === undefined ? 1 : n.spurU) - t / (n.spurDauer || 1.5)), m = Math.min(n.spurM, u * u * (3 - 2 * u));
      return dort * (1 - m) + n.spurQ * m + (a.q - hier * (1 - n.spurM) - n.spurQ * n.spurM) * Math.exp(-2 * t);
    }
    const e = a.q - hier;
    return dort + e - nfKlemm(e, -w, w);
  }
  // Wie schnell ist er im Vergleich zu dem, was hier ueblich ist (1 = Renntempo), ueber rund 1,5 s? Wer dauerhaft schleicht, wird ueberall
  // ueberholt, nicht erst, wenn ein Angriff auf der Geraden passt. Merkt sich VF.npcRel je Auto.
  function nfRelativ(a, K, h) {
    const M = VF.npcRel || (VF.npcRel = {}), n0 = a.wer || VF.npcs[0], B = n0 && n0.bahn, soll = B && B.vIdeal ? B.vIdeal[a.idx] * (n0.faktor || 1) * K : 0;
    const x = soll > 0 ? Math.min(1.2, a.v / soll) : 1, alt = M[a.id];
    return (M[a.id] = alt === undefined ? 1 : alt + (x - alt) * Math.min(1, h / 1.5));
  }
  function nfPlaene(I, R, K, h) {
    const g = VF_AUTO.B * 1.3;
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i], p = a.p || (a.p = [0, 0, 0]);
      a.rel = nfRelativ(a, K, h);
      // Ein Mensch, der gerade die Ideallinie faehrt (nah dran und im selben Takt quer), wird ihr weiter folgen: in der Kurve kreuzt er die Bahn.
      let linie = false, e = 0;
      if (!a.wer && I && a.v > 8) {
        const q0 = vfNpcIdealPunkt(I, a.s, a.idx, NF_TMP2).q, vq0 = (vfNpcIdealPunkt(I, a.s + a.v * 0.2, a.idx, NF_TMP2).q - q0) * 5;
        e = a.q - q0; linie = Math.abs(e) < 3 && (a.id !== 'player' || Math.abs(a.vq - vq0) < 3.5);
      }
      for (let k = 0; k < 3; k++) {
        const t = NF_T[k];
        // Sonst Spieler, Gaeste und gedrehte Autos: ihr Schwung zur Seite, dann bleiben sie dort.
        if (!linie && (!a.wer || a.gedreht || !I)) { p[k] = a.q + nfKlemm(a.vq * Math.min(t, 0.5), -g, g); continue; }
        if (linie) { let s = a.s + a.v * t; if (s >= R) s -= R; p[k] = vfNpcIdealPunkt(I, s, a.idx, NF_TMP2).q + e * (1 - 0.3 * t); continue; }
        const dV = a.v * t; let s = a.s + dV; if (s >= R) s -= R;
        p[k] = nfPlanQ(a.wer, I, a, s, vfNpcIdealPunkt(I, s, a.idx, NF_TMP2).j, dV);
      }
    }
  }
  // Wo liegt a in t Sekunden (0 bis 1,2)?
  function nfDann(a, t) { const x = nfKlemm(t / 0.4, 0, 3), i = Math.min(2, Math.floor(x)), von = i ? a.p[i - 1] : a.q; return von + (a.p[i] - von) * (x - i); }
  // Kommen sich die beiden in den naechsten 1,2 s auf derselben Spur zu nahe? (a liegt dV weiter vorn; wer hinten ist, gibt nach.)
  function nfKreuzt(ich, a, dV, L, Bp) {
    for (let k = 0; k < 3; k++) { const dS = dV + (a.v - ich.v) * NF_T[k]; if (dS > L * 0.45 && dS < L * 1.9 && Math.abs(ich.p[k] - a.p[k]) < Bp * 0.96) return true; }
    return false;
  }
  // Ist die Spur q frei? vorn: Luecke, die sich nicht zu schnell schliesst; hinten: niemand, dem man vor die Nase faehrt.
  function nfSpurFrei(ich, q, R, L, Bq, geduld) {
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i];
      if (a === ich || Math.min(Math.abs(a.q - q), Math.abs(a.p[0] - q), Math.abs(a.p[1] - q)) >= Bq + a.hw - VF_AUTO.B / 2) continue;
      const dV = (((a.s - ich.s) % R) + R) % R, dH = R - dV;
      if (dV < L * 1.2 + Math.max(0, ich.v - a.v) * geduld) return false;
      if (dH < L * (a.spieler ? 1.8 : 1.3) + Math.max(0, a.v - ich.v) * (a.spieler ? 1.2 : 0.8)) return false;
    }
    return true;
  }
  // DIE BESTE SPUR, wenn vorn jemand steht, schleicht oder quer liegt: 15 Spuren ueber die Bahnbreite, genommen wird die, auf der er am
  // schnellsten weiterkommt, mit Abzug fuer den Weg zur Seite. Eine Spur faellt aus, wenn er dafuer durch ein Auto nebenan muesste oder jemandem
  // von hinten vor die Nase faehrt. weit: auch der Streifen neben der Bahn. NaN = alles zu.
  function nfBesteSpur(n, D, ich, U, weit) {
    const L = U.L, W = U.W, R = U.R, will = Math.max(8, U.will), g = weit ? U.rand + W * 0.9 : U.rand, m = weit ? 9 : 7, v = ich.v, b = U.b * 0.86;
    const id = U.I ? vfNpcIdealPunkt(U.I, ich.s + Math.max(L, v), ich.idx, NF_TMP).q : (n.offset || 0), quer = Math.min(NF.QUER_EILE * 0.7 * (U.inK ? 0.75 : 1), NF.LENK * v + 1.2);
    let best = NaN, wert = -1e9;
    for (let i = -m; i <= m; i++) {
      const q = g * i / m, weg = Math.abs(q - ich.q);
      let vF = will, vN = will, ok = true;                       // Tempo auf dieser Spur auf Dauer, Tempo auf dem Weg dorthin
      for (let k = 0; k < NF_AUTOS.length && ok; k++) {
        const a = NF_AUTOS[k];
        if (a === ich) continue;
        const dV = (((a.s - ich.s) % R) + R) % R, dH = R - dV, vorn = dV < dH;
        if (vorn ? dV > L * 4 + v * 1.6 : dH > L * 1.9 + Math.max(0, a.v - v) * 1.4) continue;
        // Wo er liegt, wenn ich bei ihm ankomme.
        const luecke = vorn ? a.lV : dH - L / 2 - a.hl, tR = vorn && luecke > 0 ? luecke / Math.max(4, Math.min(will, v + 6) - a.v) : 0, q1 = nfDann(a, tR - 0.2), q2 = nfDann(a, tR + 0.3);
        const lo = Math.min(q1, q2) - a.Bp, hi = Math.max(q1, q2) + a.Bp, mi = (lo + hi) / 2, drin = q > lo && q < hi;
        if (luecke < 0) {   // nebenan: nicht hinueber, und nicht naeher heran als jetzt
          if ((ich.q < mi) !== (q < mi) || (drin && Math.abs(q - a.q) < Math.abs(ich.q - a.q) - 0.05)) ok = false;
        } else if (vorn) {
          if (drin) vF = Math.min(vF, nfSicher(luecke, L * 0.35, a.v, b, U.tau));
          else { const rest = q >= mi ? hi - ich.q : ich.q - lo; if (rest > 0) vN = Math.min(vN, Math.max(nfSicher(luecke, L * 0.35, a.v, b, U.tau), a.v + Math.max(0, luecke + L * 0.1) / (rest / quer + 0.15))); }
        } else if (drin && !(ich.q > lo && ich.q < hi) && luecke < L * 0.15 + Math.max(0, a.v - v) * 0.9) ok = false;
      }
      if (!ok) continue;
      const w = (vF * 9 + Math.min(vF, vN) * 3) / will - 0.30 * weg - 0.06 * Math.abs(q - id) - (Math.abs(q) > U.rand + 0.01 ? 2 : 0) + (D.spur && Math.abs(q - D.zielQ) < g / m * 0.6 ? 0.9 : 0);
      if (w > wert) { wert = w; best = q; U.vSpur = vF; }
    }
    return best;
  }
  // RANGIEREN. Steht er rund eine Sekunde hinter, neben oder schraeg vor einem stehenden Auto fest, reicht das Denken in Spuren nicht: in der
  // Haarnadel stehen alle schraeg, und jeder wartete auf jeden, fuer immer. Dann faehrt er im Kopf fuer 15 Querlagen das naechste Stueck im
  // Schritttempo ab, mit demselben Lenken wie in vfNpcSteuern, und prueft dabei die Umrisse aller Autos. Genommen wird der beste Weg; gibt es
  // keinen, setzt er so weit zurueck, dass einer frei wird. Wer weiter vorn ist, hat Vorfahrt: sein Weg gilt fuer die hinter ihm als belegt.
  const NF_RANG = { AB: 0.9, LOOK: 1.25, DS: 0.9, WEIT: 3, LUFT: 0.42, LOS: 1.15, WEGE: 7 };
  const NF_NAH = [], NF_NAH_VORRAT = [], NF_PLAN = { q: 0, d: 0, w: 0 }, NF_ORT = { x: 0, y: 0, h: 0, s: 0, idx: 0 };
  // Ueberlappen sich zwei Autos (Mitte, Richtung im Bogenmass, halbe Laenge, halbe Breite)? Trennachsen, ohne neuen Speicher.
  function nfDeckung(ax, ay, ah, al, ab, bx, by, bh, bl, bb) {
    const dx = bx - ax, dy = by - ay, sa = Math.sin(ah), ca = Math.cos(ah), sb = Math.sin(bh), cb = Math.cos(bh), c = Math.abs(sa * sb + ca * cb), s = Math.abs(sa * cb - ca * sb);
    return Math.abs(dx * sa - dy * ca) < al + bl * c + bb * s && Math.abs(dx * ca + dy * sa) < ab + bl * s + bb * c
      && Math.abs(dx * sb - dy * cb) < bl + al * c + ab * s && Math.abs(dx * cb + dy * sb) < bb + al * s + ab * c;
  }
  // Alle Autos im Umkreis mit ihrem genauen Ort, Ergebnis: steht oder schleicht eines davon vor oder neben ihm?
  function nfNahe(n, ich, R, L) {
    NF_NAH.length = 0;
    const mI = vfAutoMass(n.modell), hl = mI.L / 2, hb = mI.B / 2, hi = n.h * Math.PI / 180;
    let steht = false;
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i];
      if (a === ich) continue;
      const dV = (((a.s - ich.s) % R) + R) % R, dH = R - dV, w = a.wer || (a.id === 'player' ? VF : a.id === 'player2' ? VF.p2 : null);
      if (Math.min(dV, dH) > L * 6) continue;
      const o = NF_NAH_VORRAT[NF_NAH.length] || (NF_NAH_VORRAT[NF_NAH.length] = {}), m = vfAutoMass(w && w.modell);
      if (w && isFinite(w.x) && isFinite(w.y) && isFinite(w.h)) { o.x = w.x; o.y = w.y; o.h = w.h * Math.PI / 180; }
      else { const p = vfNpcIdealPunkt(VF.npcIdeal, a.s, a.idx, NF_TMP); o.x = p.cx + p.nx * a.q; o.y = p.cy + p.ny * a.q; o.h = Math.atan2(-p.ny, -p.nx); }
      if (Math.hypot(o.x - n.x, o.y - n.y) > L * 5) continue;
      o.hl = m.L / 2; o.hb = m.B / 2; o.v = a.v; o.a = a; o.dV = dV; o.dH = dH;
      if (a.gedreht && a.wer.raus) { o.vx = a.wer.raus.vx || 0; o.vy = a.wer.raus.vy || 0; } else { o.vx = Math.sin(o.h) * a.v; o.vy = -Math.cos(o.h) * a.v; }
      // Luft: wer schon dichter steht, kommt mit weniger aus.
      o.luft = NF_RANG.LUFT;
      while (o.luft > -0.7 && nfDeckung(n.x, n.y, hi, hl + o.luft, hb + o.luft, o.x, o.y, o.h, o.hl, o.hb)) o.luft -= 0.14;
      o.weg = a.wer && a.wer.rangAn && a.wer.rangWeg && a.wer.rangWeg.n > 0 && dV < dH ? a.wer.rangWeg : null;
      if (a.v < 3 && (dV < L * (n.rangAn ? 3.6 : 2.4) || dH < L * 1.15) && !(a.wer && a.wer.box && a.wer.box.phase === 'stand')) steht = true;
      NF_NAH.push(o);
    }
    return steht;
  }
  // Wie weit kommt er von (x, y, h) aus zur Querlage q, bis er einem Auto zu nahe kommt? merk: den Weg dabei aufschreiben.
  function nfProbefahrt(n, I, x, y, h, s, idx, q, weit, achse, grenze, aussen, merk) {
    const ds = NF_RANG.DS, look = NF_RANG.LOOK * achse, m = vfAutoMass(n.modell), hl = m.L / 2, hb = m.B / 2;
    if (merk) merk.n = 0;
    let k = 0;
    for (let d = ds; d <= weit; d += ds) {
      const o = vfNpcIdealPunkt(I, s + look, idx, NF_TMP), tx = o.cx + o.nx * q - x, ty = o.cy + o.ny * q - y, sh = Math.sin(h), ch = Math.cos(h), lF = tx * sh - ty * ch, lR = tx * ch + ty * sh;
      const delta = nfKlemm(Math.atan2(2 * achse * Math.sin(Math.atan2(lR, Math.max(0.45 * achse, lF))), Math.max(1.1 * achse, Math.hypot(tx, ty))), -grenze, grenze), dh = ds / achse * Math.tan(delta), hm = h + dh / 2;
      x += Math.sin(hm) * ds; y -= Math.cos(hm) * ds; h += dh;
      const p = vfNpcProjizieren(I, x, y, idx, NF_PROJ); s = p.s; idx = p.idx;
      if (Math.abs(p.q) > aussen) return d - ds;
      const tt = Math.min(1.2, d / 5);
      for (let i = 0; i < NF_NAH.length; i++) {
        const b = NF_NAH[i], bx = b.x + b.vx * tt, by = b.y + b.vy * tt;
        if (Math.abs(bx - x) < 20 && Math.abs(by - y) < 20 && nfDeckung(x, y, h, hl + b.luft, hb + b.luft, bx, by, b.h, b.hl, b.hb)) return d - ds;
        if (b.weg) for (let j = 0; j < b.weg.n; j++) if (nfDeckung(x, y, h, hl + 0.2, hb + 0.2, b.weg.x[j], b.weg.y[j], b.weg.h[j], b.hl, b.hb)) return d - ds;
      }
      if (merk && !(k++ & 1) && merk.n < NF_RANG.WEGE) { merk.x[merk.n] = x; merk.y[merk.n] = y; merk.h[merk.n] = h; merk.n++; }
    }
    return weit;
  }
  // Der beste der 15 Wege ab (x, y, h). Wer gerade schnell von hinten kommt, wird erst durchgelassen.
  function nfRangPlan(n, ich, I, x, y, h, s, idx, U, gras, halten) {
    const L = U.L, g = gras ? U.rand + U.W * 0.9 : U.rand, m = gras ? 9 : 7, weit = L * NF_RANG.WEIT, d = n.modell && n.modell.d, achse = d ? (d.a + d.b) * VF_EINHEITEN_JE_M : VF_ACHSE;
    const grenze = Math.max(VF_NPC_LENK.grad, Math.min(45, n.P ? n.P.lenkGrad : 28)) * Math.PI / 180, id = vfNpcIdealPunkt(I, s + L * 2, idx, NF_TMP2).q, aussen = vfHalbW() + (gras ? 2.6 : 1.2);
    NF_PLAN.w = -1e9; NF_PLAN.d = 0; NF_PLAN.q = ich.q;
    for (let i = -m; i <= m; i++) {
      const q = g * i / m;
      let ok = true;
      for (let k = 0; k < NF_NAH.length && ok; k++) { const b = NF_NAH[k]; if (b.v > 6 && b.dH < b.dV && b.dH < L + b.v * 2 && Math.abs(q - b.a.q) < U.Bq + 0.4 && Math.abs(ich.q - b.a.q) > U.Bq * 0.7) ok = false; }
      if (!ok) continue;
      const w0 = nfProbefahrt(n, I, x, y, h, s, idx, q, weit, achse, grenze, aussen, null);
      const w = w0 / L * 1.2 - 0.07 * Math.abs(q - ich.q) - 0.03 * Math.abs(q - id) - (Math.abs(q) > U.rand + 0.01 ? 0.9 : 0) + (halten && Math.abs(q - n.rangQ) < g / m * 0.6 ? 0.35 : 0);
      if (w > NF_PLAN.w) { NF_PLAN.w = w; NF_PLAN.d = w0; NF_PLAN.q = q; }
    }
    if (halten && NF_PLAN.d > 0) nfProbefahrt(n, I, x, y, h, s, idx, NF_PLAN.q, Math.min(weit, NF_PLAN.d + 0.01), achse, grenze, aussen, n.rangWeg);
    return NF_PLAN;
  }
  // Gerade zurueck: wie weit, bis er hinten jemandem zu nahe kommt?
  function nfRueckFrei(n, weit) {
    const m = vfAutoMass(n.modell), h = n.h * Math.PI / 180, sh = Math.sin(h), ch = Math.cos(h);
    for (let d = 0.5; d <= weit; d += 0.5) for (let i = 0; i < NF_NAH.length; i++) {
      const b = NF_NAH[i], t = Math.min(1.2, d / 2.5), luft = Math.min(0.5, b.luft);
      if (nfDeckung(n.x - sh * d, n.y + ch * d, h, m.L / 2 + luft, m.B / 2 + luft, b.x + b.vx * t, b.y + b.vy * t, b.h, b.hl, b.hb)) return d - 0.5;
    }
    return weit;
  }
  function nfRangieren(n, D, ich, U) {
    const { R, L, W, Bq, I, jetzt } = U, off = n.offset || 0;
    if (!nfNahe(n, ich, R, L)) { n.rangAn = false; n.rueck = 0; n.blockSeit = 0; if (n.rangWeg) n.rangWeg.n = 0; return false; }
    if (!n.rangAn) {
      n.rangAn = true; n.rangQ = ich.q; n.rangV = 0; n.rangAb = 0; n.rangFest = jetzt;
      if (!n.rangWeg) n.rangWeg = { n: 0, x: new Float64Array(NF_RANG.WEGE), y: new Float64Array(NF_RANG.WEGE), h: new Float64Array(NF_RANG.WEGE) };
    }
    if (!(n.rueck > 0) && jetzt >= n.rangAb) {
      const fest = n.rangFest ? (jetzt - n.rangFest) / 1000 : 0, h = n.h * Math.PI / 180, P = nfRangPlan(n, ich, I, n.x, n.y, h, ich.s, ich.idx, U, fest > 2.5, true);
      n.rangAb = jetzt + 110 + (U.nr % 5) * 9;
      if (P.d >= (ich.v > 0.6 ? L * 0.35 : L * NF_RANG.LOS)) {
        n.rangQ = P.q; n.rangFest = 0;
        n.rangV = Math.min(5 + 4 * nfKlemm((P.d / L - 1) / 2, 0, 1), Math.sqrt(10 * Math.max(0, P.d - L * 0.2)));
      } else {
        n.rangV = 0; n.rangWeg.n = 0; n.rangFest = n.rangFest || jetzt;
        if (fest > 0.5 + U.nr * 0.12 && ich.v < 0.5) {
          // Zuruecksetzen: das kuerzeste Stueck, nach dem ein Weg offen ist. Blockiert er selbst nur jemanden vor ihm, macht er dem Platz.
          const frei = nfRueckFrei(n, L * 1.7), sh = Math.sin(h), ch = Math.cos(h);
          let w = 0;
          for (let x = 0.3; x < 1.65 && !w; x += 0.27) {
            if (x * L > frei - 0.3) break;
            const px = n.x - sh * x * L, py = n.y + ch * x * L, p = vfNpcProjizieren(I, px, py, ich.idx, NF_PROJ), ps = p.s, pi = p.idx;
            if (nfRangPlan(n, ich, I, px, py, h, ps, pi, U, fest > 2.5, false).d >= L * 2.2) { w = x * L; n.rangQ = NF_PLAN.q; }
          }
          if (!w && frei > L * 0.5) for (let i = 0; i < NF_NAH.length && !w; i++) { const b = NF_NAH[i], c = b.a.wer; if (c && c.rangAn && !(c.rangV > 0) && b.dV < L * 1.7 && Math.abs(b.a.q - ich.q) < Bq * 1.3) w = Math.min(frei - 0.4, L); }
          if (w > 0) { n.rueck = w; n.rangFest = jetzt - 400; }
          n.rangAb = jetzt + 420 + U.nr * 30;
        }
      }
    }
    D.modus = 'ausweichen'; D.spur = true; D.zielQ = n.rangQ; D.eile = true; D.nach = 1; D.bis = jetzt + 400;
    n.spurQ = ich.q; n.spurV = 0; n.spurM = 1; n.spurU = 1; n.spurF = 0; n.versatz = ich.q - off; n.versatzZiel = n.rangQ - off; n.lenkSpur = 0;
    n.vSicher = n.rueck > 0 ? 0 : n.rangV;
    return true;
  }
  // Rueckwaerts aus der Klemme (npc.rueck Einheiten, Schritttempo), aus vfNpcSteuern: zu dicht aufgefahren, um noch herumzulenken.
  function nfRueckwaerts(npc, dt, I) {
    const u = Math.min(npc.rueck, 2.2 * nfMeter() * dt), h = npc.h * Math.PI / 180, a = NF_AUTOS.find((x) => x.wer === npc);
    npc.rueck = npc.rueck - u > 0.02 ? npc.rueck - u : 0;
    if (a) { nfNahe(npc, a, I.runde, VF_AUTO.L); if (nfRueckFrei(npc, 0.5) < 0.5) npc.rueck = 0; }   // hinten ist jemand aufgerueckt
    if (!(npc.rueck > 0)) { npc.kmh = 0; return npc; }
    npc.x -= Math.sin(h) * u; npc.y += Math.cos(h) * u;
    const o = vfNpcProjizieren(I, npc.x, npc.y, npc.idx || 0, NF_PROJ); let d = o.s - npc.s;
    if (d > I.runde / 2) d -= I.runde; else if (d < -I.runde / 2) d += I.runde;
    npc.idx = o.idx; npc.s = o.s; npc.qIst = o.q; npc.weg = (npc.weg || 0) + d;
    npc.kmh = 0; npc.ax = 0; npc.ay = 0; npc.ayU = 0; npc.vy = 0; npc.r = 0; npc.delta = 0; npc.lenkWinkel = 0; npc.spurQ = o.q; npc.spurV = 0;
    if (npc.motor) npc.motor.state.speedKmh = 0;
    npc.raddreh = ((npc.raddreh || 0) - u / (0.335 * VF_EINHEITEN_JE_M)) % (Math.PI * 2);
    return npc;
  }
  const NF_U = {};                                               // Umgebung des Fahrers, der gerade entscheidet
  function vfNpcVerkehrPlanen(dt) {
    const R = VF.npcRunde || 1, L = VF_AUTO.L, W = VF_AUTO.B, Bq = W * NF.BREIT, K = vfPfadK(), halb = vfHalbW();
    const rand = Math.max(1.2, halb - W * 0.55 - 0.35), jetzt = rennZeitJetzt(), nass = typeof weather !== 'undefined' && weather === 'rain';
    const I = VF.pts && VF.nrm && VF.npcBogen ? vfNpcIdeallinie(VF.pts, VF.nrm) : null, KU = I ? nfKurven(I) : null;
    const ruhe = VF.modus === 'derby' || VF.modus === 'knockout', gelb = (typeof flagState !== 'undefined' && flagState !== 'green') || (typeof raceFormationLap !== 'undefined' && raceFormationLap);
    const autos = nfAutosSammeln(R, K), h = Math.max(0, dt || 0);
    nfPlaene(I, R, K, h);
    for (let ni = 0; ni < VF.npcs.length; ni++) {
      const n = VF.npcs[ni], F = n.fahrer || null;
      n.vorder = null; n.windschatten = 0; n.neben = false; n.vSicher = Infinity; n.nach = 1;
      if (!n.duell) n.duell = { modus: 'frei', zielQ: 0, bis: 0, zielId: null, seite: 0 };
      const D = n.duell;
      if (n.koAus || n.derbyAus || n.raus) { D.modus = 'frei'; D.spur = false; n.rueck = 0; n.rangAn = false; n.blockSeit = 0; continue; }
      let ich = null;
      for (let i = 0; i < autos.length; i++) if (autos[i].wer === n) { ich = autos[i]; break; }
      if (!ich) continue;
      const mut = F ? F.mut : (n.aggro || 0.5), pr = n.bahn && n.bahn.profil ? n.bahn.profil : null;
      const b = Math.max(2, VF_NPC_BREMS * (pr ? pr.bremsF : 1) * (nass ? 0.78 : 1) * K * (n.streck || 1));
      const kurve = KU && KU.liste.length ? KU.liste[KU.nr[ich.idx]] : null;
      let dA = Infinity, inK = false;                             // Weg bis zur naechsten Kurve
      if (kurve) {
        dA = (((kurve.sA - ich.s) % R) + R) % R;
        if ((((ich.s - kurve.sA) % R) + R) % R <= (((kurve.sE - kurve.sA) % R) + R) % R) { inK = true; dA = 0; }
      }
      const will = nfWill(n, ich, K);
      // --- Umgebung: wer ist vorn im Weg, wer daneben, wer dahinter ---
      let best = null, bestD = Infinity, neben = null, nebenV = 0, hint = null, hintD = Infinity, engV = Infinity, halt = null;   // halt: das Auto, das ihn festhaelt, engV: Luecke dorthin
      n.gefahr = false;
      const boxFahrt = !!(n.box && n.box.phase), G = boxFahrt ? n.box.geo : null, bisHalt = G && n.box.dauer > 0 && (n.box.phase === 'anfahrt' || n.box.phase === 'rein') ? vfNpcBoxVor(ich.s, G.stop, R) : Infinity, angriff = D.modus === 'angriff_innen' || D.modus === 'angriff_aussen';
      const tau = NF.ZEIT + 0.14 * (1 - mut) - (angriff ? 0.10 : 0) + (nass ? 0.08 : 0), herum = D.modus === 'ausweichen';
      for (let i = 0; i < autos.length; i++) {
        const a = autos[i];
        if (a === ich) continue;
        const dV = (((a.s - ich.s) % R) + R) % R, dH = R - dV, dq = Math.abs(a.q - ich.q);
        const fern = L / 2 + a.hl, wegV = dV < L * 8 && I ? nfWeg(I, KU, ich, dV, a.q) : dV, wegH = dH < L * 3 && I ? dH * Math.max(0.3, 1 + KU.kM[ich.idx] * (ich.q + a.q) / 2) : dH;
        a.lV = wegV - fern;                                       // Luecke nach vorn auf der eigenen Spur und noetiger Querabstand, auch fuer nfBesteSpur
        const Bp = a.Bp = a.hw + W / 2 + (Bq - W + (dV < L * 3 || dH < L * 1.5 ? nfKurvPlatz(KU, a.idx, a.q) * 0.6 : 0)) * (a.v < 6 ? Math.min(1, 0.3 + ich.v / 22) : 1);   // an einem stehenden Auto geht es langsam dichter vorbei
        if ((wegV < fern * 1.55 || wegH < fern * 1.55) && dq < W * 3.2) {
          n.neben = true;
          if ((wegV < fern * 1.10 || wegH < fern * 1.10) && (!neben || dq < Math.abs(neben.q - ich.q))) { neben = a; nebenV = dV < dH ? wegV : -wegH; }
        }
        if (a.gedreht && dV < ich.v * 3.5) n.gefahr = true;
        if (dH < hintD && dH < L * 1.6 + Math.max(ich.v, a.v) * 1.1 && !a.gedreht) { hint = a; hintD = dH; }
        if (dV >= R * 0.5 || dV > L * 6.5 + ich.v * 0.5 + Math.max(0, ich.v * ich.v - a.v * a.v) / (2 * b)) continue;
        // In der Box: was hinter dem eigenen Halteplatz liegt, geht ihn nichts an. Wer aber gerade aus genau diesem Platz ausschert und dabei
        // aufgehalten wird, steht noch halb darin (v2.1.28: bis eine gute Wagenlaenge dahinter; der naechste Platz liegt fast zwei weiter).
        const amPlatz = dV > bisHalt;
        if (dV > bisHalt + L * 1.05) continue;
        // Andere Spur? Gezaehlt wird die eigene Querlage dort vorn gegen seine jetzige und seine in kurzer Zeit (Spurwechsel, Rutschen) und
        // ob sich beide Plaene gleich kreuzen.
        const qIch = amPlatz ? nfPlatzQ(G, a.idx) : nfPlanQ(n, I, ich, a.s, a.idx, dV), tA = Math.min(0.5, Math.max(0, a.lV) / Math.max(4, ich.v)), qA = a.q + a.vq * tA;
        const kreuzt = dV < L * 3.5 && nfKreuzt(ich, a, dV, L, Bp);
        if (!kreuzt && dV < L * 0.75 && dq > W * 0.5 + a.hw * 0.92) continue;                  // schon daneben
        const nah = Math.min(Math.abs(a.q - qIch), Math.abs(qA - qIch)), langsam = nfKlemm(1 - a.v / Math.max(8, will * 0.4), 0, 1);
        const vS = nfSicher(a.lV, L * (NF.VOR0 + (boxFahrt ? 0.2 : herum ? 0.06 : 0.75) * langsam), a.v, b * 0.86, tau + (a.spieler ? 0.07 : 0));
        if (nah >= Bp && !kreuzt) {
          // Dicht an einem stehenden Auto vorbei geht jeder vom Gas: mit einem halben Meter Luft rund 30 km/h, mit zwei Metern fast voll.
          if (a.v < 3 && !(a.wer && a.wer.box && a.wer.box.phase)) {
            const vP = 8 + 9 * Math.max(0, nah - a.hw - W / 2 - 0.4), x = Math.sqrt(vP * vP + 1.7 * b * Math.max(0, a.lV));
            if (x < n.vSicher) n.vSicher = x;
          }
          // Seine Spur fuehrt dort vorn vorbei. Liegt er jetzt noch davor, darf er nur so schnell heran, wie er zur Seite kommt.
          if (dq >= Bp * (a.v > ich.v * 0.75 ? 0.82 : 1)) continue;
          const tN = (Bp - dq) / (nfQuerTempo(D, ich.v) * (inK ? 0.7 : 1)) + 0.12, vN = Math.max(vS, a.v + Math.max(0, a.lV + fern * 0.1) / tN, a.v < 3 && dq > a.hw + W * 0.35 ? 2 : 0);
          if (vN < n.vSicher) n.vSicher = vN;
          if (vN < 3 && a.lV < engV) { engV = a.lV; halt = a; }
          continue;
        }
        if (vS < n.vSicher) n.vSicher = vS;
        if (vS < 3 && a.lV < engV) { engV = a.lV; halt = a; }
        if (wegV < bestD) { bestD = wegV; best = a; }
      }
      const luecke = best ? bestD - L / 2 - best.hl : Infinity, tLuecke = best ? luecke / Math.max(4, ich.v) : Infinity;
      if (best) {
        if (!n.vorderPlatz) n.vorderPlatz = { luecke: 0, kmh: 0, spieler: false, id: null };
        const V = n.vorderPlatz; V.luecke = luecke; V.kmh = best.v / K; V.spieler = best.spieler; V.id = best.id; n.vorder = V;
        // Windschatten-Sog: auf echten 1:1-Strecken wie im realen GT3 bis ~9 Wagenlaengen (40 m), sonst 5,5 Wagenlaengen.
        const sogMaxL = VF.frei && VF.frei.massstab > 0 ? 9.0 : 5.5;
        const sogK = VF.frei && VF.frei.massstab > 0 ? 0.068 : 0.045;
        if (bestD > L * 1.15 && bestD < L * sogMaxL && !best.gedreht) { n.windschatten = sogK * (1 - (bestD - L * 1.15) / (L * (sogMaxL - 1.15))); n.stauZeit = (n.stauZeit || 0) + h; }
        else n.stauZeit = Math.max(0, (n.stauZeit || 0) - h * 0.5);
        // Verwirbelte Luft kostet in der Kurve Abtrieb, je mehr Abtrieb das Auto hat.
        if (inK && pr && tLuecke < 0.8 && !best.gedreht) n.nach = 1 - 0.022 * Math.min(1.6, pr.aeroK / 0.32) * (1 - Math.max(0, tLuecke) / 0.8);
      } else n.stauZeit = Math.max(0, (n.stauZeit || 0) - h);
      if (F) { const eng = hint && hintD - L < ich.v * 0.8 && Math.abs(hint.lap - ich.lap) < 0.9; F.druck = nfKlemm(F.druck + (eng ? h / 7 : -h / 4), 0, 1); }
      // v1.7.115: in der Box kein Ueberholen; zurueck auf die eigene Spur erst, wenn sie vorn und hinten frei ist.
      if (boxFahrt) {
        if (n.box.phase === 'raus' || n.box.phase === 'zurueck') n.box.frei = nfBoxFrei(ich, n.offset || 0, R, L, Bq);
        if (n.box.phase === 'anfahrt' && G) nfAnfahrt(n, ich, G, R, L);
        if (n.box.phase === 'raus' && G && n.box.dauer > 0) nfAusscheren(n, ich, G, R, L);
        if (n.box.phase === 'raus' && G && G.O.weg) nfAusfahrt(n, ich, G, R, L, Bq, b, h);
        D.modus = 'frei'; D.spur = false; n.spurM = 0; n.spurU = 0; n.spurV = 0; n.spurF = 0; n.versatzZiel = 0; n.lenkSpur = 0; n.rueck = 0; n.blockSeit = 0; n.rangAn = false;
        continue;
      }
      // Sitzt er fest? Dann genau rangieren statt in Spuren denken. Unter Gelb und in der Formationsrunde wartet er laenger.
      if (n.rangAn || (ich.v < 2.6 && n.vSicher < 3.2 && h > 0 && !vfNpcStartGesperrt())) n.blockSeit = n.blockSeit || jetzt; else n.blockSeit = 0;
      if (n.blockSeit && I && !ruhe && (n.rangAn || jetzt - n.blockSeit > (gelb ? 6000 : NF_RANG.AB * 1000))) {
        const U = NF_U;
        U.R = R; U.L = L; U.W = W; U.Bq = Bq; U.I = I; U.jetzt = jetzt; U.rand = rand; U.nr = ni;
        if (nfRangieren(n, D, ich, U)) continue;
      }
      // --- Entscheidung ---
      const eilig = best && (best.v < will * 0.55 || best.rel < NF.LANGSAM) && luecke < Math.max(L * 2.4, (ich.v - best.v) * 1.5) && !D.eile;
      if (n.verbremser) {
        // Verbremser: das Auto traegt zur Kurvenaussenseite
        D.modus = 'frei'; D.spur = true; D.zielQ = n.verbremser.aussen * rand * 0.96; D.bis = 0;
      } else if (eilig || !(jetzt < (n.denkAb || 0)) || neben) {
        const U = NF_U;
        n.denkAb = jetzt + NF.TAKT * 1000;
        U.best = best; U.bestD = bestD; U.luecke = luecke; U.tLuecke = tLuecke; U.neben = neben; U.nebenV = nebenV; U.hint = hint; U.hintD = hintD; U.will = will; U.kurve = kurve; U.dA = dA; U.inK = inK;
        U.innen = kurve ? kurve.innen : -1; U.rand = rand; U.R = R; U.L = L; U.W = W; U.Bq = Bq; U.I = I; U.KU = KU; U.jetzt = jetzt; U.mut = mut; U.b = b; U.tau = tau; U.ruhe = ruhe; U.gelb = gelb || n.gefahr; U.engV = engV; U.halt = halt; U.nr = ni;
        nfEntscheiden(n, F, D, ich, U);
      }
      if (D.nach < 1) n.nach *= D.nach;
      if (!inK && (D.modus === 'angriff_innen' || D.modus === 'angriff_aussen') && VF.frei && VF.frei.massstab > 0) n.windschatten = Math.max(n.windschatten || 0, 0.022);
      if (n.gefahr) n.nach *= 0.96;                                  // Unfall voraus: etwas Tempo herausnehmen, nicht ueberholen
      nfSpurFahren(n, D, ich, I, rand, h);
      // Traegt es ihn ueber seine Spur hinaus auf den Nachbarn zu, geht er vom Gas (v2.1.28).
      if (neben && D.spur && n.spurM > 0.5 && !n.verbremser) { const hin = Math.sign(neben.q - ich.q) * (ich.q - n.spurQ); if (hin > 0.6 && Math.abs(neben.q - ich.q) < W * 2.2) n.nach *= 1 - 0.3 * Math.min(1, (hin - 0.6) / 2); }
      if (inK) n.nach *= 1 - 0.07 * Math.min(1, Math.abs((n.spurV || 0) + (n.spurF || 0)) / NF.QUER);   // in der Kurve die Spur wechseln kostet Griff
    }
  }
  // Zieltempo (Einheiten je s), das der Fahrer hier ohne Verkehr faehrt.
  function nfWill(n, ich, K) {
    const B = n.bahn;
    return (B && B.v ? (B.vIdeal ? B.v[ich.idx] * (1 - (n.idealMix || 0)) + B.vIdeal[ich.idx] * (n.idealMix || 0) : B.v[ich.idx]) : (n.kmh || 0)) * (n.faktor || 1) * K * (n.streck || 1);
  }
  function nfBoxFrei(ich, q, R, L, Bq) {
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i];
      if (a === ich || Math.abs(a.q - q) >= Bq) continue;
      const dV = (((a.s - ich.s) % R) + R) % R;
      if (dV < L * 1.5 || R - dV < L * 4 + Math.max(0, a.v - ich.v) * 1.2) return false;
    }
    return true;
  }
  // Fuehrt der Rueckweg zur Linie weiter vorn genau hinter jemanden, der steht oder schleicht? Dann bleibt er auf seiner Spur, bis er vorbei ist.
  function nfLinieFrei(n, ich, U) {
    const { R, L, I, will, b } = U, v = ich.v, mix = n.idealMix || 0;
    if (!I) return true;
    for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i];
      if (a === ich || !(a.v < will * 0.7 || a.rel < NF.LANGSAM)) continue;
      const dV = (((a.s - ich.s) % R) + R) % R;
      if (dV > R / 2 || dV > L * 3 + v * 1.2 + Math.max(0, v * v - a.v * a.v) / (2 * b)) continue;
      const q = vfNpcIdealPunkt(I, a.s, a.idx, NF_TMP2).q * mix + (n.offset || 0) * (1 - mix);
      if (Math.abs(q - a.q) < a.Bp * 1.05 && Math.abs(ich.q - a.q) >= a.Bp * 0.95) return false;
    }
    return true;
  }
  function nfEntscheiden(n, F, D, ich, U) {
    const { best, bestD, luecke, tLuecke, neben, nebenV, hint, hintD, will, dA, inK, innen, rand, R, L, W, Bq, I, KU, jetzt, mut, ruhe, gelb } = U, v = Math.max(3, ich.v), tK = dA / v, wurf = F ? F.wurf : 0.4;
    const angriff = D.modus === 'angriff_innen' || D.modus === 'angriff_aussen';
    D.nach = 1; D.eile = false;
    // 1. Stehendes, gedrehtes oder viel langsameres Auto im Weg: die beste Spur daran vorbei, bis er ganz vorbei ist. Sonst dahinter warten.
    let hin = best && ((best.v < will * 0.55 && luecke < Math.max(L * 2.6, (v - best.v) * 3.0)) || (best.rel < NF.LANGSAM && best.v < will * 0.9 && luecke < L * 2 + v * 0.7)) ? best : null;
    if (!hin && (D.modus === 'ausweichen' || U.halt)) for (let i = 0; i < NF_AUTOS.length; i++) {
      const a = NF_AUTOS[i], dV = (((a.s - ich.s) % R) + R) % R;
      if ((a === U.halt || a.id === D.zielId) && (a.v < will * 0.7 || a.rel < NF.LANGSAM) && (dV < R / 2 ? a.lV < L * 3 : R - dV < L * 1.25)) hin = a;
    }
    if (hin) {
      const q = nfBesteSpur(n, D, ich, U, false);
      // Auch die beste Spur ist zu (alle stehen): da bleiben, wo er ist, mit Platz zum Vorbeilenken nach vorn.
      if (q === q && (U.vSpur > will * 0.12 || Math.abs(q - ich.q) > W * 0.6)) { D.modus = 'ausweichen'; D.zielQ = q; D.eile = true; } else { D.modus = 'windschatten'; D.zielQ = ich.q; }
      D.spur = true; D.zielId = hin.id; D.bis = jetzt + 700;
      return;
    }
    // 2. Blaue Flagge oder Notlauf: Platz machen, von der Linie gehen, auf der Geraden kurz lupfen.
    const notlauf = (n.tank <= 0 && vfNpcSpritAn()) || (F && F.schaden > 60) || !!n.zielT;
    if (!ruhe && hint && ich.v > will * 0.3 && (hint.lap - ich.lap >= 0.75 || (notlauf && hint.v > ich.v)) && hintD < L * 3.2 + v * 0.45 && !neben) {
      if (Math.abs(ich.q - hint.q) < W * 1.9) {
        const seite = ich.q >= hint.q ? 1 : -1;
        let q = nfKlemm(hint.q + seite * W * 1.7, -rand, rand);
        if (Math.abs(q - hint.q) < Bq) q = nfKlemm(hint.q - seite * W * 1.7, -rand, rand);
        if (nfSpurFrei(ich, q, R, L, Bq, 0.6)) { D.modus = 'platz'; D.spur = true; D.zielQ = q; D.bis = jetzt + 900; }
      }
      if (D.modus === 'platz' && !inK && tK > 0.6) D.nach = 0.95;
      if (D.modus === 'platz') return;
    }
    // 3. Jemand liegt daneben: Platz lassen, auch dort, wo er in den naechsten 0,8 s hinwill. Wer nicht weit genug daneben ist, steckt zurueck.
    if (neben && !neben.gedreht) {
      const seite = ich.q >= neben.q ? 1 : -1, kP = nfKurvPlatz(KU, ich.idx, Math.max(Math.abs(ich.q), Math.abs(neben.q))), breit = neben.hw - W / 2;
      let qN = neben.q; for (let k = 0; k < 2; k++) qN = seite > 0 ? Math.max(qN, neben.p[k]) : Math.min(qN, neben.p[k]);
      qN = nfKlemm(qN, neben.q - W * 1.5, neben.q + W * 1.5);
      const sperre = qN + seite * (W * NF.NEBEN + kP + breit), linie = I ? vfNpcIdealPunkt(I, ich.s + v * 0.35, ich.idx, NF_TMP).q : (n.offset || 0), wunsch = angriff ? D.zielQ : linie;
      const q = nfKlemm(seite > 0 ? Math.max(sperre, wunsch) : Math.min(sperre, wunsch), -rand, rand);
      if (!(angriff && jetzt < D.bis && Math.abs(D.zielQ - neben.q) >= Bq * 0.9)) { D.modus = 'nebenan_kurve'; D.bis = jetzt + 450; }
      D.seite = seite; D.spur = true; D.zielQ = q;
      const eng = Math.abs(q - qN) < Bq * 0.96 + kP * 0.8 + breit;
      D.eile = Math.abs(ich.q - qN) < Bq + kP;                       // er kommt herueber: schnell Platz machen
      const echtR = !!(VF.frei && VF.frei.massstab > 0);
      if (eng && nebenV > L * 0.3) D.nach = echtR ? 0.82 : 0.80; else if (nebenV > L * 0.52 && (inK || tK < 0.45)) D.nach = (echtR && angriff) ? 0.98 : 0.93;
      return;
    }
    // 4. Laufendes Manoever: zu Ende fahren, abbrechen, wenn er bis zum Einlenken nicht daneben ist, fertig, wenn er vorbei ist.
    if (angriff) {
      let ziel = null;
      for (let i = 0; i < NF_AUTOS.length; i++) if (NF_AUTOS[i].id === D.zielId) { ziel = NF_AUTOS[i]; break; }
      const vorn = ziel ? (((ziel.s - ich.s) % R) + R) % R : R;
      if (!ziel || (vorn > R * 0.5 && R - vorn > L * 1.35)) { D.modus = 'frei'; D.bis = 0; }
      else if (vorn < R * 0.5 && vorn > L * 0.72 && (inK || tK < 0.22) && (D.kurve === (F ? F.k : -1))) { D.modus = 'windschatten'; D.bis = 0; D.nach = 0.97; n.angriffAb = jetzt + 2500; }
      else if (jetzt < D.bis) return;
    } else if (D.modus === 'verteidigen' && jetzt < D.bis) return;
    // 5. Angriff: im Windschatten auf der Geraden oder innen hineinbremsen, wenn der Schwung bis zum Einlenken reicht.
    const echtAng = !!(VF.frei && VF.frei.massstab > 0);
    if (best && !gelb && !ruhe && !best.gedreht && tLuecke < (echtAng ? 1.15 : 1.0) && jetzt >= (n.angriffAb || 0) && !inK && tK > (echtAng ? 0.38 : 0.4)) {
      const skR = (echtAng && typeof vfNpcProzentSkill === 'function') ? vfNpcProzentSkill() : null;
      const mutEff = skR ? nfKlemm(mut + (skR.u - 0.75) * 0.22, 0.15, 0.98) : mut;
      const ueberrunden = ich.lap - best.lap > 0.75, schneller = Math.max(0, will * (1 + (echtAng ? 0.65 : 0.5) * (n.windschatten || 0)) - best.v);
      const zeit = Math.min(echtAng ? 7.5 : 7, tK) + (echtAng ? 0.32 : 0.3), bremsen = v * ((echtAng ? 0.055 : 0.05) + (echtAng ? 0.145 : 0.13) * mutEff);
      const reicht = schneller * zeit + bremsen + (n.windschatten || 0) * v * zeit * (echtAng ? 0.55 : 0.5) >= bestD - L * 0.45;
      const lust = ueberrunden || (n.stauZeit || 0) > (echtAng ? 0.35 + 2.0 * (1 - mutEff) : 0.6 + 2.2 * (1 - mut));
      if (reicht && lust && wurf < (echtAng ? 0.46 + 0.52 * mutEff : 0.42 + 0.56 * mut)) {
        const qI = innen * rand * NF.SPUR, qA = -qI, frei = (q) => Math.abs(q - best.q) >= Bq && nfSpurFrei(ich, q, R, L, Bq, echtAng ? 0.45 : 0.5);
        const vorbei = schneller * Math.max(0, tK - 0.2) >= bestD + L * 0.6;                   // vor der Kurve ganz vorbei: dann zaehlt nur der kurze Weg
        let q = NaN;
        const neb1 = nfKlemm(best.q + W * NF.NEBEN, -rand, rand), neb2 = nfKlemm(best.q - W * NF.NEBEN, -rand, rand);
        if (vorbei) { const erst = Math.abs(neb1 - ich.q) <= Math.abs(neb2 - ich.q) ? neb1 : neb2, dann = erst === neb1 ? neb2 : neb1; q = frei(erst) ? erst : frei(dann) ? dann : NaN; }
        if (q !== q && frei(qI)) q = qI;
        if (q !== q && (mutEff > (echtAng ? 0.70 : 0.72) || ueberrunden) && frei(qA)) q = qA;
        if (q === q) {
          D.modus = Math.sign(q - best.q) === innen ? 'angriff_innen' : 'angriff_aussen';
          D.spur = true; D.zielQ = q; D.zielId = best.id; D.kurve = F ? F.k : -1;
          D.bis = jetzt + nfKlemm(tK * 1000 + 1100, 1300, 6500);
          return;
        }
      }
    }
    // 6. Verteidigen: hoechstens einmal je Gerade, frueh genug vor der Kurve und nur, solange niemand daneben ist.
    if (hint && !ruhe && !gelb && !inK && F && hintD - L < v * 0.42 && hintD > L * 1.25 && Math.abs(hint.lap - ich.lap) < 0.75 && F.verteidigt !== F.k && tK > 0.7 && tK < 3.2
        && (hint.v > ich.v * 0.995 || /^angriff/.test(hint.modus)) && F.wurf2 < 0.25 + 0.55 * mut) {
      const q = innen * rand * 0.62;
      if (Math.abs(hint.q - q) > W * 0.4 || Math.abs(ich.q - q) < W * 0.5) {
        if (nfSpurFrei(ich, q, R, L, Bq, 0.8)) { D.modus = 'verteidigen'; D.spur = true; D.zielQ = q; D.zielId = hint.id; D.bis = jetzt + nfKlemm(tK * 1000 + 500, 900, 3200); F.verteidigt = F.k; return; }
      }
    }
    // 7. Frei oder dahinter: zurueck auf die Linie, sobald sie frei ist.
    D.modus = best && bestD < L * 5.5 ? 'windschatten' : 'frei';
    if (D.spur) {
      const q = I ? vfNpcIdealPunkt(I, ich.s + v * 0.6, ich.idx, NF_TMP).q * (n.idealMix || 0) + (n.offset || 0) * (1 - (n.idealMix || 0)) : (n.offset || 0);
      if (!nfLinieFrei(n, ich, U)) D.modus = 'ausweichen';
      else if (nfSpurFrei(ich, q, R, L, Bq, 0.9)) D.spur = false;
      else if (Math.abs(q - ich.q) > W) D.zielQ = ich.q;
    }
  }
  // Welchen Anteil des Griffs braucht die staerkste Kurve der naechsten 0,8 s (mit Vorzeichen, + = Aussenseite links von der Mitte, q > 0)?
  function nfKurvenLast(n, ich, I) {
    if (!I) return 0;
    const kM = nfKurven(I).kM, B = n.bahn, soll = B && B.vIdeal ? B.vIdeal : null, K = vfPfadK(), g = nfMeter() * vfNpcQuerMax(); let best = 0;
    for (let i = 0; i < 4; i++) {
      const j = vfNpcIdealPunkt(I, ich.s + ich.v * 0.27 * i, ich.idx, NF_TMP2).j, v = soll ? Math.min(ich.v, soll[j] * (n.faktor || 1) * K * 1.05) : ich.v, a = kM[j] * v * v / g;
      if (Math.abs(a) > Math.abs(best)) best = a;
    }
    return nfKlemm(best, -1, 1);
  }
  // Die gewaehlte Spur weich anfahren: spurQ (Querlage), spurV (Tempo quer), spurM (1 = Spur, 0 = Ideallinie). Zurueck auf die Linie wird
  // ueberblendet (spurU laeuft von 1 nach 0, spurF ist das Tempo quer dabei): der Linie hinterherzufahren trug sie in Schikanen neben die Bahn.
  // versatz bleibt die Querlage gegen die Startspur, wie es Box, Mehrspieler und Selbsttests lesen.
  function nfSpurFahren(n, D, ich, I, rand, h) {
    const off = n.offset || 0, eile = D.eile || !!n.verbremser, kv = n.verbremser ? 0 : nfKurvenLast(n, ich, I), last = Math.min(1, Math.max(Math.abs(n.ay || 0) / vfNpcQuerMax(), Math.abs(kv))), aMax = (eile ? NF.QUER_A * 2.4 : NF.QUER_A) * (1 - 0.6 * last);
    // In der Kurve ist kaum Griff fuer die Seite uebrig, nach aussen am wenigsten: wer beim Einlenken noch hinauszieht, wird weit ueber seine
    // Spur hinausgetragen, bis in den Nachbarn (v2.1.28).
    const nachAussen = D.spur && kv && (D.zielQ - n.spurQ) * kv > 0;
    const vMax = Math.min((eile ? NF.QUER_EILE : NF.QUER) * (1 - (nachAussen ? 0.8 : 0.5) * last), NF.LENK * 1.2 * ich.v + 0.8);
    n.spurF = 0;
    if (D.spur) {
      const grenze = D.modus === 'ausweichen' ? rand + VF_AUTO.B : rand, ziel = nfKlemm(D.zielQ, -grenze, grenze);
      if (!(n.spurM > 0)) { n.spurQ = (n.versatz || 0) !== 0 && n.spurM === undefined ? off + n.versatz : ich.q; n.spurV = 0; }
      else if (n.spurU < 1) { n.spurQ = ich.q; n.spurV = 0; }          // mitten im Zurueckblenden neu angesetzt: von da, wo er ist
      const e = ziel - n.spurQ, soll = nfKlemm(e * 2.6, -vMax, vMax);
      n.spurV = (n.spurV || 0) + nfKlemm(soll - (n.spurV || 0), -aMax * h, aMax * h);
      n.spurQ += n.spurV * h;
      if (Math.abs(ziel - n.spurQ) < 0.004 && Math.abs(n.spurV) < 0.05) { n.spurQ = ziel; n.spurV = 0; }
      n.spurM = Math.min(1, (n.spurM || 0) + h / 0.3); n.spurU = 1;
      n.versatz = n.spurQ - off; n.versatzZiel = ziel - off;
    } else {
      n.versatzZiel = 0;
      if (n.spurM === undefined) {
        // gestelltes Auto (Test) mit altem Versatz: wie frueher gleichmaessig zurueck
        const sp = 2.2 * Math.max(1.2, Math.abs(off || 3)) / VF_NPC_ABSTAND.spurS;
        n.versatz = (n.versatz || 0) - Math.sign(n.versatz || 0) * Math.min(Math.abs(n.versatz || 0), sp * h);
        if (!n.versatz) n.spurM = 0;
      } else if (n.spurM > 0) {
        const mix = n.idealMix || 0, q = I ? vfNpcIdealPunkt(I, ich.s, ich.idx, NF_TMP).q * mix + off * (1 - mix) : off, e = q - n.spurQ, dauer = nfKlemm(Math.abs(e) * 1.5 / NF.QUER, 0.4, 3.2), vor = n.spurM;
        n.spurV *= Math.max(0, 1 - h * 6); n.spurQ += n.spurV * h; n.spurDauer = dauer;
        n.spurU = Math.max(0, (n.spurU === undefined ? 1 : n.spurU) - h / dauer);
        n.spurM = Math.min(vor, n.spurU * n.spurU * (3 - 2 * n.spurU));
        if (h > 0) n.spurF = nfKlemm(e * (vor - n.spurM) / h, -NF.QUER * 1.6, NF.QUER * 1.6);
        n.versatz = n.spurM > 0 ? n.spurQ - off : 0;
        if (!(n.spurM > 0)) n.spurV = 0;
      } else n.versatz = 0;
    }
    n.lenkSpur = h > 0 ? nfKlemm(((n.spurV || 0) + n.spurF) * 0.025, -0.18, 0.18) : 0;
  }

  // ---- TEMPO WIE EIN MENSCH ---------------------------------------------------------------------------------------------------
  // Auf echten Strecken fuhren die Gegner bis 2.1.11 jede Gerade mit gleichbleibend 125 km/h (Stufe 1 mal 0,85): kein Beschleunigen,
  // kein Bremsen, immer dieselbe Drehzahl. Jetzt beschleunigen sie voll bis weit ueber 200 km/h, bremsen dafuer frueher und fahren die
  // Kurven mit weniger Griff - so weit, dass die RUNDENZEIT der eingestellten Staerke dieselbe bleibt. Auf gebauten Bahnen aendert
  // sich nichts (dort sind die Geraden so kurz, dass der Deckel kaum greift).
  // Neue Staerke "Realistisch" (WIP): dasselbe Auto wie deins ohne Deckel, das Tempo macht nur der Fahrer.
  function nfVollgas(npc, key) {
    const C = NF.vollgas || (NF.vollgas = {});
    if (C[key]) return C[key];
    const e = vfNpcMotor(npc), top = e.config.topSpeedKmh || 4, n = 40, a = new Float64Array(n + 1);
    let v0 = 0, j = 1, t0 = 0;
    for (let i = 1; i <= 1500 && j <= n; i++) {
      e.update({ throttle: 1, brake: 0, steering: 0, headlights: false }, 0.02);
      while (j <= n && e.state.speedKmh >= top * j / n) { const t1 = i * 0.02; a[j] = (e.state.speedKmh - v0) / Math.max(0.02, t1 - t0); v0 = e.state.speedKmh; t0 = t1; j++; }
    }
    for (; j <= n; j++) a[j] = 0;
    a[0] = a[1];
    for (let i = 2; i <= n; i++) if (!(a[i] > 0)) a[i] = a[i - 1] * 0.55;
    return (C[key] = { a, top, n });
  }
  // Rundenzeit eines Tempoprofils (km/h je Punkt) mit der Beschleunigung des Autos.
  function nfRundenzeit(v, bogen, K, G) {
    const n = v.length;
    let u = v[0], T = 0;
    for (let r = 0; r < 2; r++) {
      T = 0;
      for (let i = 0; i < n; i++) {
        const ds = Math.max(1e-4, bogen[i + 1] - bogen[i]), a = G.a[Math.min(G.n, Math.max(1, Math.ceil(u / G.top * G.n)))];
        u = Math.min(v[i], u);
        const neu = Math.min(v[(i + 1) % n], Math.sqrt(u * u + 2 * a * ds / K));
        T += ds / (Math.max(0.05, (u + neu) / 2) * K);
        u = neu;
      }
    }
    return T;
  }
  // Deckel, Kurven- und Bremsanteil fuer diesen Gegner. bauen({ deckel, plan, brems, vRef, quer }) liefert das Tempoprofil der Ideallinie.
  // vRef: ab diesem Tempo wirkt der Abtrieb voll (bis 2.1.11 am Deckel gemessen, jetzt an der Hoechstgeschwindigkeit).
  // v2.1.51: KI-Schwierigkeit (50..105 %, Vorgabe 90 % = Profi-GT3-Rundenzeiten auf echten Rennstrecken) skaliert Kurvengriff,
  // Bremsverzoegerung, Bremspunkt-Vorhalt und Geradentempo physikalisch ueberquer ohne Gummiband.
  function nfTempoForm(npc, I, K, deckel, plan, rel, echt, key, bauen) {
    const motTop = npc && npc.motor && npc.motor.config && npc.motor.config.topSpeedKmh > 0 ? npc.motor.config.topSpeedKmh : (physEngine.config.topSpeedKmh || 4) * rel;
    const top = echt ? motTop : (physEngine.config.topSpeedKmh || 4) * rel;
    const alt = { deckel, plan, quer: 1, brems: 1, vRef: Math.max(0.8, deckel * 0.85), voraus: VF_NPC_VORAUS_S };
    const vRef = Math.max(0.8, top * 0.85);
    if (VF_STUDIE) return alt;
    if (vfNpcStufe() === 'realistisch') {
      const sk = typeof vfNpcProzentSkill === 'function' ? vfNpcProzentSkill() : null;
      if (echt && sk) {
        return {
          deckel: top * sk.deckelF,
          plan: 1.0,
          quer: sk.quer,
          brems: sk.brems,
          vRef,
          voraus: sk.voraus,
        };
      }
      // Gebaute Carrera-Bahnen: bei 90 % (Vorgabe) exakt bisheriges Realistisch-Niveau, Slider skaliert sauber darunter/darueber.
      const u = sk ? sk.u : 1.0;
      const pGebaut = Math.max(plan, 0.97) * (u === 1 ? 1 : nfKlemm(0.78 + 0.22 * u, 0.72, 1.12));
      const dGebaut = top * (u === 1 ? 1 : nfKlemm(0.76 + 0.24 * u, 0.70, 1.08));
      const bGebaut = u === 1 ? 1.1 : nfKlemm(0.78 + 0.32 * u, 0.72, 1.28);
      return { deckel: dGebaut, plan: pGebaut, quer: 1, brems: bGebaut, vRef, voraus: VF_NPC_VORAUS_S };
    }
    if (!echt) return alt;
    const C = I.tempoForm || (I.tempoForm = {});
    if (C[key]) return C[key];
    const G = nfVollgas(npc, key), soll = nfRundenzeit(bauen(alt), I.bogen, K, G), d2 = deckel + 0.66 * (top - deckel);
    const form = (m) => ({ deckel: d2, plan: plan * m, quer: 1, brems: 0.8, vRef, voraus: VF_NPC_VORAUS_S }), zeit = (m) => nfRundenzeit(bauen(form(m)), I.bogen, K, G);
    let a = 0.5, b = 1.1;
    for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (zeit(m) > soll) a = m; else b = m; }
    return (C[key] = Object.assign(form((a + b) / 2), { soll, ist: zeit((a + b) / 2) }));
  }
