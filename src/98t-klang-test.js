  // ===== SELBSTTESTS: KLANGRAUM (80i) UND STRECKENKLANG (80j), v2.1.6 =====
  // Die Wege werden mit einem OfflineAudioContext wirklich gerechnet und gemessen: stumm, ohne Nutzergeste, und der laufende Ton der App
  // bleibt unberührt. bauen(C) steckt Quellen an tonZiel()/tonEigen(); zurück kommen die beiden Spuren.
  async function klangProbe(sek, wahl, bauen) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) return null;
    const C = new OAC(2, Math.round(48000 * sek), 48000), el = $('setting-klang-echt'), feld = ['info', 'ctx', 'puffer', 'laedt', 'staende', 'luft', 'schleif', 'luftLaedt', 'fanfare'];
    const merk = { a: audioCtx, k: KR, w: el.value, an: soundEnabled, bus: MS.bus, kern: sampleEngine.kern, sk: feld.map((f) => SK[f]), crash: SK.crash };
    try {
      audioCtx = C; KR = null; sampleEngine.kern = null; el.value = wahl; soundEnabled = true; SK.crash = { ab: 0, ms: 0, letzter: {} }; SK.fanfare = null; klangraumDa(); skFrisch(); await bauen(C);
    } finally { audioCtx = merk.a; KR = merk.k; sampleEngine.kern = merk.kern; el.value = merk.w; soundEnabled = merk.an; MS.bus = merk.bus; feld.forEach((f, i) => { SK[f] = merk.sk[i]; }); SK.crash = merk.crash; }
    const b = await C.startRendering(); return [b.getChannelData(0), b.getChannelData(1)];
  }
  function klangProbeRauschen(C, dauer, laut, ziel) {   // Rauschstoß ab 0
    const n = Math.round(48000 * dauer), b = C.createBuffer(1, n, 48000), d = b.getChannelData(0), zu = klangZufall(4242); for (let i = 0; i < n; i++) d[i] = (zu() * 2 - 1) * laut;
    const q = C.createBufferSource(); q.buffer = b; q.connect(ziel); q.start(0); return q;
  }
  const klangRms = (x, von, bis) => { let s = 0; const a = Math.round(von * 48000), b = Math.min(x.length, Math.round(bis * 48000)); for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
  const klangSpitze = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  function klangHell(x, von, bis) {   // Anteil über rund 3 kHz: Unterschied benachbarter Werte gegen den Pegel
    let s = 0, d = 0; for (let i = Math.round(von * 48000) + 1; i < Math.round(bis * 48000); i++) { s += x[i] * x[i]; d += (x[i] - x[i - 1]) ** 2; } return Math.sqrt(d / (s + 1e-20));
  }

  // Steht ein Text der Seite (deutsch, oder schon übersetzt, wenn die App nicht auf Deutsch läuft) in beiden Wörterbüchern?
  function klangDeutsch(x) { const k = i18nNorm(x); return !!(I18N_EN[k] && I18N_ES[k]) || Object.keys(I18N_EN).some((d) => I18N_ES[d] && (i18nNorm(I18N_EN[d]) === k || i18nNorm(I18N_ES[d]) === k)); }

  stAdd('Klang v2.1.6: gemeinsamer Ausgang - wie bisher unverändert, neu mit Raum und Deckel, im Cockpit gedämpft und mit Richtung, Pause stumm', async () => {
    const f = [], mass = [];
    if (!window.OfflineAudioContext) return { skip: true, mass: 'kein OfflineAudioContext' };
    // 1. "Wie bisher": was hineingeht, kommt genau so heraus.
    let [l, r] = await klangProbe(0.3, 'alt', (C) => { const b = C.createBuffer(1, 100, 48000); b.getChannelData(0)[10] = 0.5; const q = C.createBufferSource(); q.buffer = b; q.connect(tonZiel('fx')); q.start(0); });
    if (Math.abs(l[10] - 0.5) > 1e-6 || Math.abs(r[10] - 0.5) > 1e-6 || klangRms(l, 0.01, 0.3) > 1e-9) f.push('"wie bisher" verändert den Ton (' + l[10] + ', Rest ' + klangRms(l, 0.01, 0.3) + ')');
    // 2. Neu: nach dem Ton klingt die Strecke nach, und auch viel zu Lautes bleibt unter Vollpegel.
    [l, r] = await klangProbe(0.8, 'aussen', (C) => { klangProbeRauschen(C, 0.1, 0.3, tonZiel('fx')); });
    const da = klangRms(l, 0.02, 0.1), nach = klangRms(l, 0.14, 0.3), spaet = klangRms(l, 0.7, 0.8);
    if (!(nach > da * 0.004 && nach < da * 0.4)) f.push('Nachhall ' + (nach / da).toFixed(4)); if (!(spaet < nach * 0.3)) f.push('Nachhall verklingt nicht');
    [l, r] = await klangProbe(0.3, 'aussen', (C) => { klangProbeRauschen(C, 0.3, 5, tonZiel('fx')); klangProbeRauschen(C, 0.3, 5, tonZiel('motor')); });
    if (!(Math.max(klangSpitze(l), klangSpitze(r)) <= 1.0)) f.push('über Vollpegel: ' + klangSpitze(l).toFixed(2));
    // 3. Cockpit: der eigene Motor ist dumpfer als von aussen, links ist links, und Ansaugung wie Mechanik kommen an.
    const aussen = await klangProbe(0.6, 'aussen', (C) => { klangProbeRauschen(C, 0.6, 0.2, tonEigen()); }), innen = await klangProbe(0.6, 'cockpit', (C) => { klangProbeRauschen(C, 0.6, 0.2, tonEigen()); });
    const ha = klangHell(aussen[0], 0.35, 0.6), hi = klangHell(innen[0], 0.35, 0.6);
    if (!(klangRms(innen[0], 0.35, 0.6) > 0.003)) f.push('Cockpit still'); if (!(hi < ha * 0.75)) f.push('Cockpit nicht dumpfer (' + hi.toFixed(2) + ' gegen ' + ha.toFixed(2) + ')');
    for (const [x, name] of [[-0.9, 'links'], [1.5, 'rechts']]) {
      const [a, b] = await klangProbe(0.4, 'cockpit', (C) => { klangProbeRauschen(C, 0.4, 0.3, skWeg({ art: 'chassis', am: [x, -0.2, 0] }).g); }), v = klangRms(a, 0.1, 0.4) / klangRms(b, 0.1, 0.4);
      if (!(x < 0 ? v > 1.3 : v < 1 / 1.3)) f.push(name + ' kommt nicht von ' + name + ' (' + v.toFixed(2) + ')');
    }
    for (const k of [0, 1]) {
      const [a] = await klangProbe(0.6, 'cockpit', (C) => { const I = KR.innen, g = C.createGain(), n = C.createChannelMerger(2), z = (k ? I.mech : I.saug).gain; klangProbeRauschen(C, 0.6, 0.3, g); g.connect(n, 0, k); n.connect(I.stamm); z.cancelScheduledValues(0); z.value = 1; });
      if (!(klangRms(a, 0.35, 0.6) > 0.002)) f.push((k ? 'Mechanik' : 'Ansaugung') + ' kommt im Cockpit nicht an');
    }
    // 4. Pause: alles verstummt, Ampel und Ansagen (ui) nicht.
    [l] = await klangProbe(0.9, 'aussen', (C) => { klangProbeRauschen(C, 0.9, 0.3, tonZiel('fx')); klangProbeRauschen(C, 0.9, 0.3, tonEigen()); klangPause(true); });
    if (!(klangRms(l, 0.75, 0.9) < 2e-3)) f.push('Pause nicht still: ' + klangRms(l, 0.75, 0.9).toExponential(1));
    [l] = await klangProbe(0.5, 'aussen', (C) => { klangProbeRauschen(C, 0.5, 0.3, tonZiel('ui')); klangPause(true); });
    if (!(klangRms(l, 0.3, 0.5) > 0.05)) f.push('Pause nimmt auch die Ampeltöne weg');
    if (rennPauseUmschalten.toString().indexOf('klangPause(true)') < 0 || rennPauseBeenden.toString().indexOf('klangPause(false)') < 0) f.push('Rennpause ruft klangPause nicht');
    mass.push('Nachhall ' + (20 * Math.log10(nach / da)).toFixed(0) + ' dB', 'Helligkeit aussen/Cockpit ' + ha.toFixed(2) + '/' + hi.toFixed(2));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'wie bisher unverändert; ' + mass.join(', ') + ', Seiten stimmen, Pause stumm' };
  });

  stAdd('Klang v2.1.6: Optionen für echte und virtuelle Autos (WIP, übersetzt), jede Kamera hat ihren Klang, Kopfdrehung in VR', () => {
    const f = [], merk = { aktiv: VF.aktiv, kamera: VF.kamera, tv: VF.tv, p2: VF.p2, rallye: VF.rallye, zwei: zweiSpieler, vr: typeof vfVrLaeuft !== 'undefined' ? vfVrLaeuft : null, kr: KR, fov: VF.fovJetzt };
    const e = $('setting-klang-echt'), v = $('setting-klang-virtuell'), motor = $('setting-pit-motor-aus'), wE = e && e.value, wV = v && v.value;
    try {
      if (!e || !v || !motor) return { ok: false, mass: 'Auswahl fehlt' };
      if ([...e.options].map((o) => o.value).join() !== 'aussen,cockpit,alt') f.push('Auswahl echt: ' + [...e.options].map((o) => o.value).join());
      if ([...v.options].map((o) => o.value).join() !== 'auto,aussen,alt') f.push('Auswahl virtuell: ' + [...v.options].map((o) => o.value).join());
      if ([...e.options].findIndex((o) => o.defaultSelected) > 0 || !motor.defaultChecked) f.push('Vorgabe falsch');
      for (const el of [e, v, motor]) {
        const z = el.closest('.opt-row'), lab = z && z.querySelector('.opt-label'), klein = z && z.querySelector('small'); if (!z || !z.querySelector('.wip-tag') || !klein) { f.push(el.id + ' ohne WIP oder Erklärung'); continue; }
        for (const o of el.options ? [...el.options] : []) if (!klangDeutsch(o.textContent)) f.push('ohne Übersetzung: ' + o.textContent); if (!klangDeutsch(klein.textContent)) f.push(el.id + ': Erklärung ohne Übersetzung');
        if (!lab) f.push(el.id + ' ohne Beschriftung');
      }
      zweiSpieler = false; VF.p2 = null; VF.aktiv = false;
      for (const [w, art] of [['aussen', 'aussen'], ['cockpit', 'innen'], ['alt', 'alt']]) { e.value = w; if (klangraumSoll().art !== art) f.push('echt ' + w + ' -> ' + klangraumSoll().art); }
      e.value = 'cockpit'; zweiSpieler = true; if (klangraumSoll().art !== 'aussen') f.push('zwei Spieler: Cockpit'); zweiSpieler = false;
      VF.aktiv = true; VF.rallye = null; VF.tv = { posten: [1] }; v.value = 'auto';
      for (const [k, art, haube] of [['verfolger', 'aussen'], ['cockpit', 'innen'], ['haube', 'innen', true], ['tv', 'fern'], ['oben', 'aussen']]) { VF.kamera = k; const S = klangraumSoll(); if (S.art !== art || S.haube !== !!haube) f.push('Kamera ' + k + ' -> ' + JSON.stringify(S)); }
      VF.kamera = 'cockpit'; v.value = 'aussen'; if (klangraumSoll().art !== 'aussen') f.push('virtuell "immer aussen" gilt nicht'); v.value = 'alt'; if (klangraumSoll().art !== 'alt') f.push('virtuell "wie bisher" gilt nicht'); v.value = 'auto';
      VF.p2 = { s: {} }; if (klangraumSoll().art !== 'aussen') f.push('Split-Screen: Cockpit'); VF.p2 = null;
      // Kopf in VR 90 Grad nach links gedreht: das Ohr schaut nach links (-x), und die Quelle links liegt vorn.
      if (typeof vfVrLaeuft !== 'undefined') {
        const w = Math.PI / 2, c = Math.cos(w), s = Math.sin(w); vfVrLaeuft = { session: {}, modus: Object.keys(VF_VR_MODI).find((k) => VF_VR_MODI[k] === 'cockpit'), letztePose: [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1], recenter: { yaw: 0 } };
        const K = klangKopf(); if (!(K.vor[0] < -0.99 && Math.abs(K.vor[2]) < 0.01 && K.oben[1] > 0.99)) f.push('VR-Kopf: ' + JSON.stringify(K)); if (klangraumSoll().art !== 'innen') f.push('VR-Cockpit nicht innen');
      }
      // Eine Vorbeifahrt an der Kamera am Rand: von links nach rechts, in der Mitte am lautesten, der Ton fällt.
      const E = VF_EINHEITEN_JE_M, L = klangFernWerte([0, 2, 0], [0, 0, -10], -40 * E, -5 * E, 0), M0 = klangFernWerte([0, 2, 0], [0, 0, -10], 0, -5 * E, 0), R0 = klangFernWerte([0, 2, 0], [0, 0, -10], 40 * E, -5 * E, 0), D = {};
      if (!(L.seite < -0.8 && R0.seite > 0.8 && M0.laut > L.laut * 1.4 && M0.hz > L.hz)) f.push('Vorbeifahrt: ' + JSON.stringify([L, M0, R0]));
      // Das Teleobjektiv der TV-Kamera holt den Ton heran, jede andere Kamera nicht.
      KR = { ctx: audioCtx, art: 'fern' }; VF.fovJetzt = 15; const zT = klangZoom(); VF.fovJetzt = 60; const zW = klangZoom(); KR.art = 'aussen'; VF.fovJetzt = 15; const zA = klangZoom();
      if (!(zT < 0.6 && zT >= 0.3 && Math.abs(zW - 1) < 0.01 && zA === 1) || !(klangFernWerte([0, 2, 0], [0, 0, -10], 0, -120 * E, 0, zT).laut > klangFernWerte([0, 2, 0], [0, 0, -10], 0, -120 * E, 0, 1).laut * 1.15)) f.push('Zoom ' + [zT, zW, zA].map((x) => x.toFixed(2)).join('/'));
      let hin = 1, weg = 1; for (let i = 0; i <= 40; i++) { const x = klangDoppler(D, Math.abs(20 - i) * 2 + 3, 1000 + i * 33); if (i === 18) hin = x; if (i === 40) weg = x; } if (!(hin > 1.08 && weg < 0.92)) f.push('Doppler ' + hin.toFixed(2) + '/' + weg.toFixed(2));
    } finally {
      if (e) e.value = wE; if (v) v.value = wV; VF.aktiv = merk.aktiv; VF.kamera = merk.kamera; VF.tv = merk.tv; VF.p2 = merk.p2; VF.rallye = merk.rallye; zweiSpieler = merk.zwei; if (typeof vfVrLaeuft !== 'undefined') vfVrLaeuft = merk.vr; KR = merk.kr; VF.fovJetzt = merk.fov;
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'drei Varianten für echte Autos, Kamera bestimmt den Klang, VR-Kopf dreht das Ohr, Vorbeifahrt mit Doppler' };
  });

  stAdd('Klang v2.1.6: Boxenstopp hörbar von Anfang bis Ende (Heber, Räder im Takt des Bilds, Tanken, Ablassen als Startzeichen, Motor aus), sonst alter Ton', () => {
    const f = [], merk = { spiel: skSpiel, da: skDa, st: SK.staende, an: soundEnabled, zeit: performance.now, pit: pitState, bereit: pitReady, flare: SK.flare, alt: $('setting-pit-alt-toene') && $('setting-pit-alt-toene').checked, aus: $('setting-pit-motor-aus').checked, ab: pitServiceStart };
    let uhr = 50000, L = [], da = true; const zeit = rennZeitJetzt; const namen = (von) => L.slice(von || 0).map((x) => x.n), z = (n) => L.filter((x) => x.n.indexOf(n) === 0).length;
    try {
      performance.now = () => uhr; rennZeitJetzt = () => uhr; soundEnabled = true; SK.staende = {}; SK.flare = 0; if ($('setting-pit-alt-toene')) $('setting-pit-alt-toene').checked = false; $('setting-pit-motor-aus').checked = true;
      skDa = () => da; skSpiel = (n, o) => { const x = { n, t: uhr / 1000 + (o && o.in || 0), ende: false }; L.push(x); return { q: {}, g: { gain: {} }, laut: 1, ende() { x.ende = true; } }; };
      // Ein ganzer Stopp: 4 s Reifen, 3 s Tanken.
      let a = 0; const t0 = uhr; boxKlang('p1', 'wrench', true, () => a); boxKlang('p1', 'fuel', true);
      if (namen()[0] !== 'box_hoch') f.push('Beginn: ' + namen()[0]);
      if (!L.some((x) => x.n === 'box_tank')) f.push('Tanken ohne Schleife');
      for (let i = 0; i <= 90; i++) { uhr += 45; a = Math.min(1, (uhr - t0) / 4000); if (uhr - t0 > 3000) boxKlang('p1', 'fuel', false); boxKlangTakt(); }
      if (z('box_schrauber_auf') !== 4 || z('box_schrauber_zu') !== 4 || z('box_rad_ab') !== 4 || z('box_rad_an') !== 4) f.push('Räder: ' + [z('box_schrauber_auf'), z('box_rad_ab'), z('box_rad_an'), z('box_schrauber_zu')].join('/'));
      const folge = L.filter((x) => /schrauber|rad_/.test(x.n)).map((x) => x.n.replace(/box_|_\d$|schrauber_/g, '')).filter((n, i, A) => n !== A[i - 1]).join('>');
      if (folge !== 'auf>rad_ab>rad_an>zu>auf>rad_ab>rad_an>zu') f.push('Folge ' + folge);
      const erster = L.find((x) => /schrauber_auf/.test(x.n)).t - t0 / 1000; if (!(erster > 0.2 && erster < 0.6)) f.push('erster Schrauber nach ' + erster.toFixed(2) + ' s');
      if (!L.find((x) => x.n === 'box_tank').ende || z('box_tank_ab') !== 1) f.push('Tankschlauch bleibt dran');
      pitState = 'servicing'; pitReady = false; pitServiceStart = rennZeitJetzt(); if (!boxMotorAus() || !boxMotor(1200, 0, false).silent) f.push('Motor läuft beim Tanken');
      if (z('box_runter')) f.push('zu früh abgelassen');
      const n = L.length; pitReady = true; boxFertig('p1'); if (namen(n)[0] !== 'box_runter') f.push('Ende: ' + namen(n).join()); uhr += 150; const F = boxMotor(1200, 0, true); if (F.silent || !(F.rpm > 1500)) f.push('Motor springt nicht an: ' + JSON.stringify(F));
      // Nur getankt: nichts war aufgebockt, das Zeichen sind zwei Schläge aufs Dach.
      SK.staende = {}; L = []; uhr += 5000; pitReady = false; boxKlang('p1', 'fuel', true); uhr += 3000; boxFertig('p1'); if (z('box_klaps') !== 1 || z('box_hoch')) f.push('nur Tanken: ' + namen().join());
      // Ein Sprung im Fortschritt (Boxen-Minigame) lässt nichts aus und überlappt nicht.
      SK.staende = {}; L = []; uhr += 5000; a = 0; boxKlang('p1', 'wrench', true, () => a); a = 1; boxKlangTakt(); if (L.length !== 17) f.push('Sprung: ' + L.length + ' statt 17 Klänge');
      // Gegner nach der Uhr, mit Abbruch.
      SK.staende = {}; L = []; boxNpc('npc:9', true, { dauer: 6, reifenS: 4, tankS: 2, laut: 0.5, bisEnde: true }); if (z('box_hoch') !== 1) f.push('Gegner ohne Beginn'); boxNpc('npc:9', false); if (z('box_runter') !== 1) f.push('Gegner ohne Ende');
      // Fehlen die Dateien oder sind die alten Signaltöne gewählt, übernimmt der bisherige Ton.
      SK.staende = {}; da = false; if (boxKlang('p1', 'wrench', true) || boxFertig('p1')) f.push('ohne Dateien kein Rückfall'); da = true;
      if ($('setting-pit-alt-toene')) { $('setting-pit-alt-toene').checked = true; if (boxKlang('p1', 'wrench', true)) f.push('alte Signaltöne gewählt, neuer Klang spielt'); }
      for (const u of [0, 0.2, 0.9, 1]) if (pitRadRaus(u) !== 0) f.push('Rad bei ' + u + ' draussen'); if (pitRadRaus(0.5) !== 1) f.push('Rad in der Mitte nicht draussen');
    } finally {
      performance.now = merk.zeit; rennZeitJetzt = zeit; skSpiel = merk.spiel; skDa = merk.da; SK.staende = merk.st; soundEnabled = merk.an; pitState = merk.pit; pitReady = merk.bereit; pitServiceStart = merk.ab; SK.flare = merk.flare;
      if ($('setting-pit-alt-toene')) $('setting-pit-alt-toene').checked = merk.alt; $('setting-pit-motor-aus').checked = merk.aus;
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Heber, 2x lösen, ab, an, festziehen (hinten, vorn), Tankschlauch, Ablassen; nur Tanken: Klaps; Gegner; Rückfall' };
  });

  stAdd('Klang v2.1.6: Crash nach Aufprall (drei Stufen, Reifenstapel, Trümmer), Fanfare nur einmal, Glocke - und ohne Dateien der alte Ton', () => {
    const f = [], merk = { spiel: skSpiel, da: skDa, crash: SK.crash, fern: SK.crashFern, fan: SK.fanfare, zeit: performance.now, an: soundEnabled, info: SK.info };
    let uhr = 90000, L = [], da = true; const hat = (n) => L.some((x) => x.n.indexOf(n) === 0);
    try {
      performance.now = () => uhr; soundEnabled = true; skDa = () => da; skSpiel = (n, o) => { L.push({ n, laut: o && o.laut }); return { ende() {} }; }; SK.crash = { ab: 0, ms: 0, letzter: {} }; SK.crashFern = null; SK.fanfare = null;
      const stoss = (v, o) => { L = []; uhr += 2000; return crashKlang(v, o); };
      stoss(1); if (!hat('crash_leicht') || hat('crash_truemmer')) f.push('Berührung: ' + L.map((x) => x.n)); const leise = L[0].laut;
      stoss(4.5); if (!hat('crash_mittel') || !hat('crash_truemmer')) f.push('Einschlag: ' + L.map((x) => x.n));
      stoss(12); if (!hat('crash_schwer') || !(L[0].laut > leise * 1.5)) f.push('Unfall: ' + L.map((x) => x.n));
      stoss(9, { woran: 'reifen' }); if (L[0].n !== 'crash_reifen' || hat('crash_glas')) f.push('Reifenstapel: ' + L.map((x) => x.n));
      stoss(5); L = []; uhr += 40; crashKlang(5); if (L.length) f.push('derselbe Stoß zweimal'); crashKlang(12); if (!L.length) f.push('ein viel härterer Stoß geht unter');
      L = []; crashKlang(6, { welt: () => ({ x: 0, y: 0 }), eigen: false }); if (!L.length) f.push('Unfall anderer hängt an der eigenen Sperre');
      const n = new Set(); for (let i = 0; i < 12; i++) { stoss(3); n.add(L[0].n); } if (n.size < 3) f.push('immer dieselbe Aufnahme');
      SK.info = { fanfare: { fanfare_sieg: { musik: 3.86 }, fanfare_ziel: { musik: 2.4 } } }; L = []; const F = fanfareKlang(true); uhr += 500; const G = fanfareKlang(false); if (!F || F !== G || L.filter((x) => /fanfare/.test(x.n)).length !== 1) f.push('Fanfare doppelt'); if (!(F.dauer > 1.5 && F.dauer < 4 && F.noten >= 20)) f.push('Fanfare ' + JSON.stringify(F));
      da = false; if (crashKlang(5) || fanfareKlang(true) || crashStueck(1) || schleifKlang(10, 0)) f.push('ohne Dateien kein Rückfall');
    } finally { performance.now = merk.zeit; skSpiel = merk.spiel; skDa = merk.da; SK.crash = merk.crash; SK.crashFern = merk.fern; SK.fanfare = merk.fan; soundEnabled = merk.an; SK.info = merk.info; }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'leicht, mittel, schwer, Reifenstapel gedämpft, kein Doppelstoß, Fanfare einmal, Rückfall' };
  });

  stAdd('Klang v2.1.6: Flugzeuge und Hubschrauber folgen der Drehzahl (Blattschläge je Sekunde), Entfernung und Aus; alle Aufnahmen da und in den Quellen genannt', async () => {
    if (location.protocol === 'file:') return { skip: true, mass: 'file://' };
    const f = [], mass = [], kat = await (await fetch('audio/strecke.json', { cache: 'no-store' })).json(), credR = await fetch('audio/CREDITS.md', { cache: 'no-store' }), cred = credR.ok ? await credR.text() : '';
    const C = window.OfflineAudioContext ? new OfflineAudioContext(1, 4800, 48000) : null, puffer = {}; let kb = 0;
    for (const g of Object.keys(kat)) for (const n of Object.keys(kat[g])) {
      const D = kat[g][n], r = await fetch('audio/' + D.file, { cache: 'no-store' }); if (!r.ok) { f.push(D.file + ' fehlt'); continue; }
      const roh = await r.arrayBuffer(); kb += roh.byteLength / 1024; if (cred && cred.indexOf(D.file) < 0 && cred.indexOf(D.file.replace(/_[a-z0-9]+\.ogg$/, '_*.ogg')) < 0) f.push(D.file + ' ohne Quelle'); if (!C) continue;
      const b = puffer[n] = await C.decodeAudioData(roh), x = b.getChannelData(0), sp = klangSpitze(x); if (Math.abs(b.duration - D.seconds) > 0.06) f.push(n + ' ' + b.duration.toFixed(2) + ' statt ' + D.seconds + ' s'); if (!(sp > 0.2 && sp < 1.25)) f.push(n + ' Spitze ' + sp.toFixed(2));
      // Beginn und Ende des Boxenstopps müssen sofort da sein.
      if (n === 'box_hoch' || n === 'box_runter') { let m = 0; for (let k = 0; k + 480 < x.length; k += 480) m = Math.max(m, klangRms(x, k / 48000, k / 48000 + 0.01)); if (!(Math.max(klangRms(x, 0, 0.01), klangRms(x, 0.01, 0.02), klangRms(x, 0.02, 0.04)) > m * 0.25)) f.push(n + ' beginnt zu leise'); }
    }
    for (const a of Object.keys(LUFT)) for (const k of ['leer', 'voll']) if (LUFT[a][k] && !kat.flug[LUFT[a][k]]) f.push(a + ' ohne ' + k);
    // Ein Vier-Blatt-Hubschrauber schlägt rund 26-mal je Sekunde, ein Kolbenmotor zündet 50- bis 130-mal: nichts pfeift.
    if (Math.abs(LUFT.h135.hz(1) - 26) > 1 || !(LUFT.rc.hz(1) > 45 && LUFT.rc.hz(1) < 70)) f.push('Rotortakt'); for (const a of ['trainer', 'p51', 'stunt']) if (!(LUFT[a].hz(0) >= 30 && LUFT[a].hz(1) <= 135)) f.push(a + ' ' + LUFT[a].hz(0) + ' bis ' + LUFT[a].hz(1) + ' Hz');
    if (C) {
      const lauf = async (o) => klangProbe(0.9, 'aussen', () => { SK.info = kat; SK.puffer = puffer; const L = luftTakt('probe', o.art, o) && SK.luft.probe; if (!L) { f.push(o.art + ' spielt nicht'); return; } const soll = LUFT[o.art].hz(o.rpm, o.gas) * (o.dop || 1) / kat.flug[LUFT[o.art].voll].hz, ist = L.voll.q.playbackRate.value; if (Math.abs(ist / soll - 1) > 0.02) f.push(o.art + ' Tempo ' + ist.toFixed(2) + ' statt ' + soll.toFixed(2)); });
      for (const art of Object.keys(LUFT)) {
        const g = { art, rpm: 0.9, gas: 0.9, load: 0.9, vol: 0.9, dist: 5 * VF_EINHEITEN_JE_M }, nah = await lauf(g), fern = await lauf(Object.assign({}, g, { dist: 80 * VF_EINHEITEN_JE_M })), aus = await lauf(Object.assign({}, g, { active: false })), p = [nah, fern, aus].map((x) => klangRms(x[0], 0.5, 0.9));
        if (!(p[0] > 0.02 && p[1] < p[0] * 0.5 && p[2] < 1e-4)) f.push(art + ' nah/fern/aus ' + p.map((x) => x.toExponential(1)).join('/'));
      }
    }
    mass.push(Object.keys(kat).map((g) => g + ' ' + Object.keys(kat[g]).length).join(', '), Math.round(kb) + ' KB');
    return { ok: !f.length, mass: f.length ? f.slice(0, 12).join(' | ') : mass.join(', ') + '; Takt nach Drehzahl, leiser mit der Entfernung, aus = still' };
  });

  stAdd('Klang v2.1.17: Tablet-Ton robust (iPadOS interrupted/touchend-Unlock, Mobil-Puffer/Convolver/equalpower, Nyquist-Klemme & Ogg-freier Crash-Rueckfall)', async () => {
    const f = [], alt = { ctx: audioCtx, an: soundEnabled, erst: tonErstGeladen, mobil: tonIstMobil, kr: KR, crash: fxBuffers.crash, skDa, ogg: _tonOggOk };
    try {
      // 1. interrupted & suspended werden beide per tonWecken() aufgeweckt (inkl. 1-Sample-Kick auf Mobil/iPadOS)
      let resCalls = 0, kickStarts = 0;
      const fakeCtx = {
        state: 'interrupted', sampleRate: 48000, currentTime: 1, destination: {},
        resume() { resCalls++; this.state = 'running'; return Promise.resolve(); },
        createBuffer(ch, n, sr) { return { numberOfChannels: ch, length: n, sampleRate: sr, getChannelData() { return new Float32Array(n); } }; },
        createBufferSource() { return { connect() { return this; }, start() { kickStarts++; }, stop() {} }; },
        createGain() { return { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return this; } }; },
        createBiquadFilter() { return { type: 'lowpass', frequency: { value: 0, setValueAtTime() {} }, connect() { return this; } }; },
      };
      audioCtx = fakeCtx; soundEnabled = true; tonErstGeladen = true;
      tonIstMobil = () => true;
      const okInt = await tonWecken(true);
      if (!okInt || resCalls !== 1 || kickStarts !== 1) f.push('interrupted-Wecken: ok=' + okInt + ' res=' + resCalls + ' kick=' + kickStarts);
      fakeCtx.state = 'suspended';
      const okSusp = await tonWecken(false);
      if (!okSusp || resCalls !== 2) f.push('suspended-Wecken: ok=' + okSusp + ' res=' + resCalls);

      // 2. Nyquist-Klemme fuer Bluetooth-HFP/16 kHz Abtastraten
      if (tonHz({ sampleRate: 16000 }, 20000) > 7600 || klangHz({ sampleRate: 16000 }, 20000) > 7600) f.push('Nyquist 16kHz nicht geklemmt');
      if (tonHz({ sampleRate: 48000 }, 12000) !== 12000) f.push('Nyquist 48kHz unnoetig veraendert');

      // 3. Tablet/Mobil-Profil: max 4 Gegner-Worklets, equalpower ohne VR, 0,45 s Strecken-IR statt 1,05 s
      tonIstMobil = () => true; KR = { vr: false, innen: { auspuff: { panningModel: 'HRTF' }, motorraum: { panningModel: 'HRTF' }, fenster: [{ panningModel: 'HRTF' }, { panningModel: 'HRTF' }] } };
      if (motorSynthFernDeckel() !== 4) f.push('Mobil fernDeckel=' + motorSynthFernDeckel());
      if (klangPlatzModell(fakeCtx) !== 'equalpower') f.push('Mobil Panner=' + klangPlatzModell(fakeCtx));
      const irMob = klangRaumAntwort(fakeCtx, 'strecke');
      if (Math.abs(irMob.length / 48000 - 0.45) > 0.02) f.push('Mobil Hall-IR=' + (irMob.length / 48000).toFixed(2) + 's');
      klangraumLeicht();
      if (KR.innen.auspuff.panningModel !== 'equalpower' || KR.innen.fenster[1].panningModel !== 'equalpower') f.push('klangraumLeicht stellt Panner nicht um');
      tonIstMobil = () => false;
      if (motorSynthFernDeckel() !== 8 || klangPlatzModell(fakeCtx) !== 'HRTF') f.push('Desktop-Profil beschaedigt');

      // 4. Ogg-freier Crash-Rueckfall (iPadOS Safari ohne Ogg Vorbis)
      fxBuffers.crash = []; skDa = () => false; KR = null;
      const beforeKick = kickStarts;
      const crOk = playCrashFxStaerke(6, { richtung: 'vorn' });
      if (!crOk || kickStarts <= beforeKick) f.push('Crash-Rueckfall ohne Ogg stumm');
      if (motorSynthProzessorText().indexOf('luecke') < 0) f.push('Worklet ohne Aussetzer-Erkennung');
    } finally {
      audioCtx = alt.ctx; soundEnabled = alt.an; tonErstGeladen = alt.erst; tonIstMobil = alt.mobil; KR = alt.kr; fxBuffers.crash = alt.crash; skDa = alt.skDa; _tonOggOk = alt.ogg;
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'interrupted/suspended+1-Sample-Kick, Nyquist 16kHz, Tablet-Profil (4 NPCs, equalpower, 0.45s IR, 85ms Puffer) & Ogg-freier Crash ok' };
  });
