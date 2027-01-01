  // ===== SELBSTTESTS: BODEN, WETTER, NATUR (80k), REIFEN UND BREMSEN (80l), v2.1.9 =====
  // Bühne: Klänge landen in T.L statt im Lautsprecher, die Uhr steht (T.uhr, T.vor(ms)), Dateien gelten als da (T.da). Danach ist alles wie vorher.
  function streckenProbe(fn) {
    const T = { L: [], uhr: 1e6, da: true, warten: [], geladen: [] }, zahl = () => { const P = { value: 0, f: [], cancelScheduledValues() { P.f = []; }, setTargetAtTime(v, t) { P.f.push([v, t]); }, setValueAtTime(v) { P.value = v; } }; return P; };
    T.ton = (o) => (o.g.gain.f.length ? o.g.gain.f[0][0] : o.g.gain.value); T.namen = () => T.L.map((x) => x.n); T.z = (n) => T.L.filter((x) => x.n.indexOf(n) === 0).length; T.vor = (ms) => { T.uhr += ms; }; T.neu = () => { T.L = []; };
    const vf = Object.assign({}, VF), m = { spiel: skSpiel, da: skDa, laden: skLaden, now: performance.now, ctx: audioCtx, an: soundEnabled, kr: KR, bk: BK, rb: RB, wx: wxFront, wetter: weather, phys: physicsEnabled, spur: trackMode, hand: vfHandling, schnee: vfSchneeAktiv, amb: ambienceEnabled, ambA: ambienceAktiv, rad: padRumble, blitz: triggerLightning, zeit: window.setTimeout, tv: tyreVolume, bv: brakeVolume, rv: rainVolume, gas: throttleY, tempo: physEngine.state.speedKmh, box: pitState, pause: rennPauseAktiv };
    const blitzEl = $('setting-blitz'), blitzAn = blitzEl && blitzEl.checked, reifEl = $('setting-reifen-virtuell'), reifWahl = reifEl && reifEl.value;
    try {
      for (const k of Object.keys(VF)) delete VF[k];
      BK = { betten: {}, geholt: {}, uhr: 0, ab: 0, kerb: { menge: 0, takt: 0, at: 0, aus: 0, s: null }, stein: 1, platsch: 2, ruf: 4, boe: { l: 1, r: 1, zl: 1, zr: 1, ab: 0 }, laub: { drin: false, ab: 0, at: 0 }, lage: { art: { asphalt: 0, gras: 0, kies: 0, schotter: 0, erde: 0, matsch: 0, schnee: 0, eis: 0 }, v: 0, rad: 0, nass: 0, rutsch: 0, traegt: 1, virt: false, flug: false }, blitz: null, rallyeRegen: false, donner: [] };
      RB = { lage: { virt: false, hand: '', v: 0, nass: 0, bremse: 0, abs: 0, box: false, rad: [0, 1, 2, 3].map(() => ({ n: 0, gl: 0, last: 1, fest: 0, block: 0 })), zahl: 2 }, mix: { schub: [0, 0, 0, 0], tempoS: [1, 1, 1, 1], quietsch: [0, 0, 0, 0], tempoQ: [1, 1, 1, 1], zisch: 0, tempoZ: 1, abs: 0, reib: 0, tempoR: 1 }, s: [0, 0, 0, 0], q: [0, 0, 0, 0], schnell: -1e9, zuletzt: -1e9, offen: false };
      performance.now = () => T.uhr; audioCtx = { get currentTime() { return T.uhr / 1000; }, state: 'running', sampleRate: 48000 }; soundEnabled = true; KR = { art: 'aussen' }; wxFront = -1; weather = 'dry'; tyreVolume = 0.35; brakeVolume = 0.2; rainVolume = 0.25; throttleY = 0; pitState = 'off'; physicsEnabled = true;
      skDa = () => T.da; skLaden = (g) => { T.geladen.push(g); return Promise.resolve(true); }; vfSchneeAktiv = () => false; ambienceEnabled = true; ambienceAktiv = () => true; padRumble = () => {}; triggerLightning = () => {}; rennPauseAktiv = () => false; window.setTimeout = (f, ms) => { T.warten.push({ f, ms }); return T.warten.length; };
      if (blitzEl) blitzEl.checked = true; if (reifEl) reifEl.value = 'dumpf';
      skSpiel = (n, o) => { const x = { n, o: o || {}, aus: false, q: { playbackRate: zahl() }, g: { gain: zahl() }, W: { p: { pan: zahl() } }, ende() { x.aus = true; } }; x.g.gain.value = o && o.laut || 0; T.L.push(x); return x; };
      return fn(T);
    } finally {
      for (const k of Object.keys(VF)) delete VF[k]; Object.assign(VF, vf); skSpiel = m.spiel; skDa = m.da; skLaden = m.laden; performance.now = m.now; audioCtx = m.ctx; soundEnabled = m.an; KR = m.kr; BK = m.bk; RB = m.rb; wxFront = m.wx; weather = m.wetter; physicsEnabled = m.phys; trackMode = m.spur; vfHandling = m.hand; vfSchneeAktiv = m.schnee; ambienceEnabled = m.amb; ambienceAktiv = m.ambA; padRumble = m.rad; triggerLightning = m.blitz; window.setTimeout = m.zeit; tyreVolume = m.tv; brakeVolume = m.bv; rainVolume = m.rv; throttleY = m.gas; physEngine.state.speedKmh = m.tempo; pitState = m.box; rennPauseAktiv = m.pause;
      if (blitzEl) blitzEl.checked = blitzAn; if (reifEl) reifEl.value = reifWahl;
    }
  }

  stAdd('Klang v2.1.9: jeder Boden klingt nach sich, mit dem Tempo lauter; Kies erst einzeln, dann prasselnd; nass zischt es; in der Luft ist Ruhe', () => streckenProbe((T) => {
    const f = [], art = (k, o) => { const A = {}; for (const x in BK.lage.art) A[x] = 0; A[k] = 1; return Object.assign({ art: A, v: 20, rad: 20, nass: 0, rutsch: 0, traegt: 1 }, o); };
    const M = (k, o) => bodenMischung(art(k, o)), laut = (x) => Math.sqrt(Object.keys(x).reduce((s, n) => s + x[n].laut ** 2, 0)), vorn = (x) => Object.keys(x).sort((a, b) => x[b].laut - x[a].laut)[0];
    for (const [k, n] of [['asphalt', 'boden_asphalt'], ['gras', 'boden_gras'], ['kies', 'boden_kies_s'], ['schotter', 'boden_kies_s'], ['erde', 'boden_erde'], ['matsch', 'boden_matsch'], ['schnee', 'boden_schnee'], ['eis', 'boden_eis']]) {
      if (vorn(M(k)) !== n) f.push(k + ' klingt nach ' + vorn(M(k))); if (!(laut(M(k, { v: 32, rad: 32 })) > laut(M(k, { v: 8, rad: 8 })) * 1.15)) f.push(k + ' wird nicht lauter');
      if (laut(M(k, { v: 0, rad: 0 })) > 0) f.push(k + ' im Stand'); if (laut(M(k, { traegt: 0 })) > 0) f.push(k + ' in der Luft');
      const rutscht = laut(M(k, { rutsch: 1 })) / laut(M(k)); if (k === 'asphalt' || k === 'eis' ? rutscht !== 1 : rutscht < 1.2) f.push(k + ' beim Rutschen x' + rutscht.toFixed(2));
    }
    const l = M('kies', { v: 3, rad: 3 }), s = M('kies', { v: 25, rad: 25 }), dazw = M('kies', { v: 10, rad: 10 }); if (!(l.boden_kies_l.laut > 0.2 && !(l.boden_kies_s && l.boden_kies_s.laut > 0.01)) || !(s.boden_kies_s.laut > 0.8 && !(s.boden_kies_l && s.boden_kies_l.laut > 0.01)) || !(dazw.boden_kies_l.laut > 0.05 && dazw.boden_kies_s.laut > 0.05)) f.push('Kies langsam/schnell');
    const nass = M('asphalt', { v: 40, nass: 1 }); if (M('asphalt', { v: 40 }).boden_nass || !(nass.boden_nass.laut > nass.boden_asphalt.laut * 1.5)) f.push('nasse Bahn');
    // Woher die App den Boden kennt: echtes Auto, LibreCorsa je Rad, Kunststoffboden, Sand und Panzerspur, Rallye, Sprung, Pause.
    const st = physEngine.state, lage = () => { const L = bodenLage(), a = {}; for (const k in L.art) if (L.art[k] > 0.001) a[k] = +L.art[k].toFixed(2); return JSON.stringify(a); }, soll = (was, ist, x) => { if (ist !== JSON.stringify(x)) f.push(was + ': ' + ist); };
    st.speedKmh = 20 * 3.6 / TACHO_SCALE; trackMode = 'off'; soll('echt', lage(), { asphalt: 1 }); if (Math.abs(BK.lage.v - 20) > 0.01) f.push('Tempo ' + BK.lage.v);
    VF.aktiv = true; VF.frei = {}; soll('virtuell', lage(), { asphalt: 1 }); VF.abseits = true; soll('neben der Bahn', lage(), { gras: 1 }); VF.frei = null; soll('neben der Bahn auf dem Boden', lage(), { asphalt: 1 });
    vfHandling = () => 'librecorsa'; VF.frei = {}; VF.lp = { belag: [9, 9, 0, 1] }; soll('LibreCorsa je Rad', lage(), { asphalt: 0.5, gras: 0.25, kies: 0.25 }); vfHandling = () => 'gt3'; VF.lp = null; VF.abseits = false;
    VF.frei = { raster: { x0: 0, y0: 0, d: 1, nx: 3, ny: 1, b: [2, 6, 1] } }; VF.x = 0; VF.y = 0; soll('Sand', lage(), { schotter: 0.25, erde: 0.75 }); VF.x = 1; soll('Panzerspur', lage(), { erde: 0.65, matsch: 0.35 }); VF.x = 2; soll('Raster Asphalt', lage(), { asphalt: 1 }); VF.frei = null;
    VF.rallye = { lastMix: { von: 'schotter', nach: 'asphalt', misch: 0.3 } }; VF.rp = { vx: 3, vy: 4, wV: 0, wH: 40, slide: 0.5, fw: {}, fz4: [900, 900, 900, 900] }; soll('Rallye', lage(), { asphalt: 0.3, schotter: 0.7 }); if (BK.lage.v !== 5 || BK.lage.rad !== 22 || BK.lage.traegt !== 1) f.push('Rallye: ' + JSON.stringify(BK.lage));
    VF.rp.fz4 = [0, 0, 0, 0]; bodenLage(); if (laut(bodenMischung(BK.lage)) > 0) f.push('Sprung nicht still'); rennPauseAktiv = () => true; soll('Pause', lage(), {}); rennPauseAktiv = () => false; VF.rallye = null; VF.rp = null;
    // Betten: der neue Boden kommt, der alte geht und wird abgebaut; im Cockpit dröhnt loser Boden im Blech mit; Steine nur auf losem Grund.
    const zus = art('asphalt', { v: 40, rad: 40 }); bodenTakt(zus, 0.05); if (!(BK.betten.boden_asphalt.laut > 0.2)) f.push('kein Bett'); T.vor(50); bodenTakt(art('gras'), 0.05); if (BK.betten.boden_asphalt.laut !== 0 || !(BK.betten.boden_gras.laut > 0.3)) f.push('Wechsel auf Gras');
    const alt = T.L.find((x) => x.n === 'boden_asphalt'); for (let i = 0; i < 40; i++) { T.vor(50); bodenTakt(art('gras'), 0.05); } if (!alt.aus || BK.betten.boden_asphalt) f.push('altes Bett bleibt'); if (T.z('boden_steine')) f.push('Steine auf Gras');
    KR.art = 'innen'; bodenTakt(art('kies'), 0.05); if (!BK.betten['boden_kies_s*'] || BK.betten['boden_kies_s*'].s.o.art !== 'chassis') f.push('Blech stumm'); for (let i = 0; i < 100; i++) { T.vor(45); bodenTakt(art('kies'), 0.045); } const st1 = T.z('boden_steine'); if (!(st1 > 12 && st1 < 70)) f.push('Steine: ' + st1);
    const kein = T.L.length; setOffroad(1); if (offroadNode) f.push('das alte Rauschen läuft mit'); T.da = false; T.vor(50); bodenTakt(art('gras'), 0.05); if (T.L.length !== kein) f.push('spielt ohne Dateien');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'acht Beläge, Übergänge, je Rad, Sprung und Pause still, Steine nur auf Kies (' + st1 + ' in 4,5 s)' };
  }));

  stAdd('Klang v2.1.9: Randstein aus einzelnen dumpfen Schlägen im Takt der Rippen, ein Stoß beim Auffahren, danach still - ohne Dateien der alte Klang', async () => {
    const f = [], mass = [];
    streckenProbe((T) => {
      T.da = false; if (kerbKlang(0.8, 15)) f.push('ohne Dateien kein Rückfall'); T.da = true; T.vor(1000);
      if (!kerbKlang(0.8, 15)) f.push('spielt nicht'); const K = T.L.filter((x) => /^kerb_\d/.test(x.n)); if (K.map((x) => x.n).join() !== 'kerb_10,kerb_20,kerb_40' || T.z('kerb_stoss') !== 1) { f.push('Beginn: ' + T.namen().join()); return; }
      if (K.some((x) => x.o.ab !== 0 || !x.o.schleife) || K.some((x, i) => Math.abs(x.o.tempo - 15 / [10, 20, 40][i]) > 1e-6)) f.push('Schleifen nicht im selben Takt');
      const p = (takt) => { T.vor(120); kerbKlang(0.8, takt); return K.map((x) => T.ton(x)); }; let v = p(10); if (!(v[0] > 0.5 && v[1] === 0 && v[2] === 0)) f.push('Takt 10: ' + v); v = p(Math.SQRT2 * 10); if (!(Math.abs(v[0] / v[1] - 1) < 0.02 && v[2] === 0)) f.push('Takt 14: ' + v); v = p(40); if (!(v[2] > 0.5 && v[0] === 0 && v[1] === 0)) f.push('Takt 40: ' + v);
      T.vor(120); kerbKlang(0, 40); if (K.some((x) => T.ton(x) !== 0)) f.push('klingt nach'); T.vor(100); kerbKlang(0.8, 40); if (T.z('kerb_stoss') !== 1) f.push('Stoß bei jeder Rippe'); T.vor(100); kerbKlang(0, 40); T.vor(500); kerbKlang(0, 40); if (K.some((x) => !x.aus)) f.push('Schleifen bleiben offen'); kerbKlang(0.5, 20); if (T.z('kerb_stoss') !== 2) f.push('kein Stoß beim nächsten Mal');
    });
    // Die Aufnahmen selbst: dumpf (GEMELDET v1.3.39: "ein hohes Klicken ... Es soll dumpf sein") und wirklich so viele Schläge je Sekunde.
    if (location.protocol !== 'file:' && window.OfflineAudioContext) {
      const kat = (await (await fetch('audio/strecke.json', { cache: 'no-store' })).json()).boden, C = new OfflineAudioContext(1, 4800, 48000);
      for (const n of [10, 20, 40]) {
        const D = kat['kerb_' + n], x = (await C.decodeAudioData(await (await fetch('audio/' + D.file, { cache: 'no-store' })).arrayBuffer())).getChannelData(0), h = klangHell(x, 0.05, 1), H = [], q = 240; if (D.takt !== n || Math.abs(D.seconds * n - Math.round(D.seconds * n)) > 0.05) f.push('kerb_' + n + ' passt nicht zum Takt');
        for (let i = 0; i + q <= x.length; i += q) H.push(klangRms(x, i / 48000, (i + q) / 48000)); const je = (hz) => { let a = 0, b = 0; H.forEach((v, i) => { const w = 2 * Math.PI * hz * i * q / 48000; a += v * Math.cos(w); b += v * Math.sin(w); }); return Math.hypot(a, b); }, takt = je(n), da = Math.max(je(n * 0.71), je(n * 1.37));
        if (!(h < 0.16)) f.push('kerb_' + n + ' zu hell ' + h.toFixed(2)); if (!(takt > 2.5 * da)) f.push('kerb_' + n + ' ohne klaren Takt ' + (takt / da).toFixed(1)); mass.push(n + '/s: Helligkeit ' + h.toFixed(2) + ', Takt x' + (takt / da).toFixed(0));
      }
    }
    if (!/kerbKlang\(menge, takt\)\) return/.test(randsteinKlang.toString())) f.push('randsteinKlang ruft kerbKlang nicht'); return { ok: !f.length, mass: f.length ? f.join(' | ') : 'drei Schleifen im selben Takt, ein Stoß je Kontakt; ' + mass.join(', ') };
  });

  stAdd('Klang v2.1.9: Regen leicht und stark, Dach nur im Cockpit, Schnee lautlos, virtuell immer, echt nur mit Strecken-Ambience; Rallye-Geräusche und Landung', () => streckenProbe((T) => {
    const f = [], mittel = (lvl, k) => { let s = 0; for (let i = 0; i < 60; i++) s += regenWerte(lvl, i * 700)[k]; return s / 60; }, b = (k) => (BK.betten[k] ? BK.betten[k].laut : 0), takt = (ms) => { T.vor(ms || 50); wetterTakt(BK.lage, T.uhr); };
    if (regenWerte(0, 0).leicht || regenWerte(0, 0).stark) f.push('Regen ohne Regen'); if (!(mittel(0.2, 'leicht') > 5 * mittel(0.2, 'stark'))) f.push('Nieseln rauscht'); if (!(mittel(1, 'stark') > 5 * mittel(1, 'leicht') && mittel(1, 'stark') > 1.5 * mittel(0.5, 'stark'))) f.push('starker Regen');
    let min = 9, max = 0; for (let i = 0; i < 200; i++) { const s = regenWerte(0.8, i * 300).st; min = Math.min(min, s); max = Math.max(max, s); } if (!(max / min > 1.15 && max <= 1)) f.push('Schauer immer gleich stark');
    wxFront = 0; weather = 'rain'; takt(); if (!T.geladen.includes('wetter') || !(b('regen_s1') > 0.3 && b('regen_s2') > 0.3)) f.push('echt: kein Regen'); if (BK.betten.regen_dach) f.push('Dach von aussen'); if (!(BK.betten.regen_s1.s.o.seite < 0 && BK.betten.regen_s2.s.o.seite > 0)) f.push('nicht breit');
    KR = { art: 'innen' }; takt(); const dach = b('regen_dach'); if (!(dach > 0.3)) f.push('Cockpit ohne Dach'); BK.lage.v = 55; takt(); if (!(b('regen_dach') > dach * 1.3)) f.push('Regen auf der Scheibe nicht lauter'); KR = { art: 'innen', haube: true }; takt(); if (!(b('regen_dach') < dach)) f.push('Haube wie Dach');
    ambienceEnabled = false; takt(); if (b('regen_s1')) f.push('echt trotz abgeschalteter Ambience'); VF.aktiv = true; takt(); if (!(b('regen_s1') > 0.3)) f.push('virtuell still'); vfSchneeAktiv = () => true; takt(); if (b('regen_s1') || b('regen_dach')) f.push('Schnee prasselt');
    T.neu(); for (const x of ['pfosten', 'band', 'chevron']) rallyTon(x); if (T.namen().join() !== 'rally_pfosten,rally_band,rally_schild') f.push('Rallye: ' + T.namen().join());
    T.neu(); landeKlang(0.2, false); const leise = T.L[0]; landeKlang(1, true); if (T.namen().join() !== 'rally_landung,rally_landung,rally_steine' || !(T.L[1].o.laut > 1.5 * leise.o.laut)) f.push('Landung: ' + T.namen().join()); T.da = false; if (rallyTon('band') || landeKlang(1, true)) f.push('ohne Dateien kein Rückfall');
    if (vfRallyePollerTon.toString().indexOf('if (rallyTon(typ)) return') < 0 || vfRallyeLandeTon.toString().indexOf('if (landeKlang(k, lose)) return true') < 0) f.push('Rallye ruft die neuen Klänge nicht');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Tropfen, dann Rauschen, schwankt um ' + Math.round((max / min - 1) * 100) + ' %, Dach mit dem Tempo, Schnee still, Rallye mit Rückfall' };
  }));

  stAdd('Klang v2.1.9: der Donner kommt mit dem Schall (343 m/s), der Blitz flackert zweimal und erhellt die virtuelle Welt, der Schalter gilt', () => streckenProbe((T) => {
    const f = [];
    for (const [nah, z] of [[true, 0], [true, 1], [false, 0], [false, 0.5], [false, 1]]) { const P = donnerPlan(nah, z); if (Math.abs(P.warte - P.km / 0.343) > 1e-9 || !(P.hell > 0.15 && P.hell <= 1)) f.push('Plan ' + JSON.stringify(P)); }
    const n = donnerPlan(true, 1), w = donnerPlan(false, 1); if (!(n.nah && n.warte < 2 && !w.nah && w.warte > 5 && w.hell < n.hell * 0.5)) f.push('nah ' + n.warte.toFixed(1) + ' s, fern ' + w.warte.toFixed(1) + ' s');
    const P = blitzDonner(true); if (T.warten.length !== 1 || Math.abs(T.warten[0].ms - P.warte * 1000) > 1 || T.L.length) f.push('Donner nicht verzögert'); T.warten[0].f(); if (!/^donner_nah_/.test(T.namen()[0])) f.push('naher Donner: ' + T.namen()); T.neu(); donnerKlang(w); if (!/^donner_fern_/.test(T.namen()[0]) || !(T.L[0].o.hz < 1500)) f.push('ferner Donner: ' + T.namen());
    // Flackern: hell, fast dunkel, noch einmal hell, dunkel.
    T.vor(5000); blitzen(1); const zwei = BK.blitz.zwei, bei = (s) => { T.uhr = BK.blitz.ab + s * 1000; return blitzHell(); }, K = [bei(0), bei(zwei - 0.01), bei(zwei + 0.005), bei(0.6)]; if (!(K[0] > 0.95 && K[1] < 0.12 && K[2] > 0.6 && K[3] < 0.05)) f.push('Verlauf ' + K.map((x) => x.toFixed(2)).join('/')); T.vor(2000); if (blitzHell() || BK.blitz) f.push('hört nicht auf');
    if (vfBlitzLicht() !== 1) f.push('Fotolook heller ohne Blitz'); blitzen(1); if (!(vfBlitzLicht() > 2.5)) f.push('Fotolook ' + vfBlitzLicht());
    const el = $('setting-blitz'); if (el) { BK.blitz = null; el.checked = false; if (blitzen(1) || BK.blitz) f.push('Blitz trotz Schalter'); el.checked = true; }
    if (setWeather.toString().indexOf('blitzDonner(true)') < 0) f.push('Regenbeginn ohne Blitz'); if (!/bel, (?:belAuto|\(VF\.belKam \|\| 1\)) \* vfBlitzLicht\(\)/.test(vfFotoNach.toString())) f.push('Fotolook ohne Blitzlicht');
    // Gemalt: ein mittelgraues Bild wird heller, im Fotolook (HDR-Ziel) nicht.
    let bild = 'kein WebGL'; const c = document.createElement('canvas'); c.width = c.height = 4; const gl = c.getContext('webgl');
    if (gl) {
      const px = () => { const d = new Uint8Array(4); gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); return d[0] + d[1] + d[2]; }, malen = () => { gl.clearColor(0.25, 0.25, 0.25, 1); gl.clear(gl.COLOR_BUFFER_BIT); vfBlitzMalen(gl); return px(); };
      BK.blitz = null; const vorher = malen(); blitzen(1); const mit = malen(); VF.hdrZiel = {}; const foto = malen(); VF.hdrZiel = null; if (!(mit > vorher * 1.5) || foto !== vorher) f.push('Bild ' + [vorher, mit, foto].join('/')); if (gl.getError()) f.push('WebGL-Fehler'); bild = 'Bild ' + vorher + ' -> ' + mit; const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'nah bis ' + n.warte.toFixed(1) + ' s, fern bis ' + w.warte.toFixed(1) + ' s; Verlauf ' + K.map((x) => x.toFixed(2)).join('/') + '; ' + bild };
  }));

  stAdd('Klang v2.1.9: beim Fliegen peitschen die Zweige einmal je Baumkrone, daneben rauscht das Laub, weit weg ist Ruhe; Wind, Vögel, Grillen', () => streckenProbe((T) => {
    const f = []; VF.aktiv = true; VF.hubschrauber = true; VF.flieger = true; VF.flugTempo = 25 * VF_EINHEITEN_JE_M; VF.h = 90; VF.z = 24; VF.y = 0; VF.baumOrte = [[0, 0, 40]];
    const flug = (von, bis, y) => { T.neu(); BK.betten = {}; let max = 0, seite = 0; for (let x = von; x <= bis; x += 4) { VF.x = x; VF.y = y; T.vor(50); laubFlug(); if (BK.betten.laub && BK.betten.laub.laut > max) { max = BK.betten.laub.laut; seite = laubNaehe(x, y, VF.z, VF.h, 5.5).seite; } } return { durch: T.z('laub_durch'), max, seite }; };
    const mitten = flug(-120, 120, 0), knapp = flug(-120, 120, 22), fern = flug(-120, 120, 160); if (!T.geladen.includes('natur')) f.push('lädt nicht');
    if (mitten.durch !== 1 || !(mitten.max > 0.2)) f.push('durch die Krone: ' + JSON.stringify(mitten)); if (knapp.durch || !(knapp.max > 0.03 && knapp.max < mitten.max)) f.push('knapp daneben: ' + JSON.stringify(knapp)); if (!(Math.abs(knapp.seite) > 0.5)) f.push('Seite ' + knapp.seite); if (fern.durch || fern.max) f.push('weit weg: ' + JSON.stringify(fern));
    VF.x = 0; VF.y = 0; T.vor(300); laubFlug(); VF.x = 200; T.vor(300); laubFlug(); T.neu(); VF.x = 0; T.vor(300); laubFlug(); if (T.z('laub_durch') !== 1) f.push('zweiter Durchflug');
    // Am Boden: Wind in den Bäumen, bei Fahrt übertönt ihn der Fahrtwind; tags Vögel, nachts Grillen, im Regen keins von beiden.
    VF.hubschrauber = VF.flieger = false; VF.frei = {}; BK.betten = {}; T.neu(); BK.ruf = 0; const L = BK.lage, wie = (v, tz, regen) => { L.virt = true; L.v = v; VF.tz = tz; wxFront = regen ? 0 : -1; T.vor(50); naturTakt(L, 0.05, T.uhr); const b = (k) => (BK.betten[k] ? BK.betten[k].laut : 0); return { baum: b('wind_baeume'), fahrt: b('wind_fahrt'), grillen: b('grillen') }; };
    const steht = wie(0, {}, false); if (T.z('voegel') !== 1) f.push('keine Vögel'); const faehrt = wie(70, {}, false), nacht = wie(0, { nacht: true }, false), regen = wie(0, { nacht: true }, true); if (!(steht.baum > 0.08 && steht.fahrt === 0 && faehrt.fahrt > 0.5 && faehrt.baum < steht.baum * 0.6)) f.push('Wind ' + JSON.stringify([steht, faehrt])); if (steht.grillen || !(nacht.grillen > 0.2) || regen.grillen || !(regen.baum > nacht.baum * 1.8)) f.push('Nacht und Regen ' + JSON.stringify([nacht, regen]));
    ambienceAktiv = () => false; if (wie(0, { nacht: true }, false).grillen) f.push('Grillen trotz Schalter'); let lo = 9, hi = 0; for (let i = 0; i < 400; i++) { T.vor(50); const B = klangBoe(); lo = Math.min(lo, B.l, B.r); hi = Math.max(hi, B.l, B.r); } if (!(lo >= 0.6 && hi <= 1.4 && hi - lo > 0.25)) f.push('Böen ' + lo.toFixed(2) + ' bis ' + hi.toFixed(2));
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'eine Krone = einmal Zweige (Laub ' + mitten.max.toFixed(2) + ', knapp daneben ' + knapp.max.toFixed(2) + '), Fahrtwind, Vögel am Tag, Grillen nachts, Böen ' + lo.toFixed(2) + ' bis ' + hi.toFixed(2) };
  }));

  stAdd('Klang v2.1.9: Reifen schaben erst dumpf, dann quietschen sie; virtuell nur in LibreCorsa, im Drift nie; auf Nässe zischt es; ABS und Beläge', () => streckenProbe((T) => {
    const f = [], lage = (hand, n, gl, o) => { const L = RB.lage; Object.assign(L, { virt: hand !== 'echt', hand, v: 30, nass: 0, bremse: 0, abs: 0, box: false, zahl: hand === 'librecorsa' ? 4 : 2 }, o); L.rad.forEach((R) => { R.n = n; R.gl = gl; R.last = 1; R.fest = o && o.fest !== undefined ? o.fest : 1; R.block = o && o.block || 0; }); return L; };
    const M = (hand, n, gl, o, wahl) => { const m = reifenMischung(lage(hand, n, gl, o), wahl || 'dumpf'); return { s: m.schub[0], q: m.quietsch[0], z: m.zisch, a: m.abs, r: m.reib, tq: m.tempoQ[0] }; };
    for (const h of ['echt', 'librecorsa', 'gt3', 'pacejka', 'gran', 'schnell', 'drift', 'rcdrift']) {
      const ruhig = M(h, 0.75, 0.2), grenze = M(h, 1.05, 1.4), weg = M(h, 1.9, 8), voll = M(h, 1.9, 8, {}, 'voll'), aus = M(h, 1.9, 8, {}, 'aus'), drift = /drift/.test(h), laut = h === 'echt' || h === 'librecorsa';
      if (ruhig.s > 0.001 || ruhig.q) f.push(h + ': Reifen melden sich ohne Not'); if (!(weg.s > grenze.s && grenze.s > 0) || grenze.q) f.push(h + ': an der Grenze ' + JSON.stringify(grenze));
      if (laut ? !(weg.q > 0.3) : weg.q) f.push(h + ': Quietschen ' + weg.q); if (drift ? voll.q : !(voll.q > 0.3)) f.push(h + ' mit Quietschen: ' + voll.q); if (h === 'echt' ? !aus.s : aus.s || aus.q || aus.z) f.push(h + ' aus: ' + JSON.stringify(aus)); if (drift && !(weg.s < 0.5)) f.push(h + ' schabt laut');
    }
    const tr = M('librecorsa', 1.9, 8), na = M('librecorsa', 1.9, 8, { nass: 1 }), bl = M('librecorsa', 1.9, 8, { block: 1 }), ki = M('librecorsa', 1.9, 8, { fest: 0 }); if (na.q || !(na.z > 0.3) || !(na.s < tr.s * 0.5) || tr.z) f.push('Nässe ' + JSON.stringify(na)); if (!(bl.s > tr.s * 1.2 && bl.tq > tr.tq)) f.push('blockiert nicht lauter'); if (ki.s || ki.q) f.push('Quietschen auf Kies'); if (!(M('librecorsa', 1.9, 12).tq > M('librecorsa', 1.9, 1).tq * 1.15)) f.push('Tonhöhe ohne Rutschtempo');
    const br = (b, v, o) => M('gt3', 0, 0, Object.assign({ bremse: b, v }, o)); if (br(0, 60).r || br(1, 0.3).r || !(br(1, 70).r > br(0.4, 70).r && br(1, 70).r > br(1, 15).r) || !(br(1, 40, { block: 1 }).r < br(1, 40).r * 0.2)) f.push('Beläge'); if (!(M('gt3', 1, 1, { abs: 0.7 }).a > 0.3) || M('gt3', 1, 1, { abs: 0.7, v: 1 }).a) f.push('ABS');
    // Im Takt: das Schaben ist gleich da, das Quietschen erst, wenn der Reifen weiterrutscht. In Pause, Flug und auf losem Boden nichts.
    vfHandling = () => 'librecorsa'; VF.aktiv = true; const rad = () => ({ sq: 1.8, gleit: 8, fz: 3300, kap: 0 }); VF.dyn = { rad: [rad(), rad(), rad(), rad()], absAktiv: 0 }; VF.lp = { belag: [9, 9, 9, 9], E: { bremse: 0 } }; physEngine.state.speedKmh = 30 * 3.6 / TACHO_SCALE;
    let t = 0; const schritt = () => { T.vor(45); t += 45; reifenTakt(bodenLage(), 0.045, T.uhr); }; schritt(); const s1 = RB.s[0], q1 = RB.q[0]; for (let i = 0; i < 12; i++) schritt(); if (!(s1 > 0.4 * RB.s[0] && q1 < 0.35 * RB.q[0] && RB.q[0] > 0.3)) f.push('Reihenfolge ' + [s1, q1, RB.s[0], RB.q[0]].map((x) => x.toFixed(2)).join('/'));
    const N = T.namen(); if (!N.includes('reifen_schub') || !N.includes('reifen_quietsch_0') || !N.includes('reifen_quietsch_1')) f.push('spielt ' + N.join()); VF.lp.belag = [1, 1, 1, 1]; schritt(); if (Math.max(...RB.mix.schub)) f.push('Schaben auf Kies'); VF.lp.belag = [9, 9, 9, 9]; rennPauseAktiv = () => true; schritt(); if (Math.max(...RB.mix.schub, ...RB.mix.quietsch)) f.push('Pause'); rennPauseAktiv = () => false;
    // Kurz vor dem Stehen: einmal, mit Pause bis zum nächsten Mal; virtuell nur in der Box und immer der tiefste Ton.
    const halt = (virt, o, wahl) => { T.neu(); T.vor(20000); const L = lage(virt ? 'gt3' : 'echt', 0, 0, Object.assign({ bremse: 0.5 }, o)); L.v = 20; bremsHalt(L, wahl || 'dumpf', 1, T.uhr); T.vor(3000); L.v = 2; for (let i = 0; i < 5; i++) bremsHalt(L, wahl || 'dumpf', 1, T.uhr + i * 45); return T.z('bremse_quietsch'); };
    let oft = 0; for (let i = 0; i < 40; i++) oft += halt(false); if (!(oft > 10 && oft < 38)) f.push('echt ' + oft + ' von 40'); if (halt(false, { box: true }) !== 1) f.push('Box echt'); if (halt(true)) f.push('virtuell ausserhalb der Box'); if (halt(true, { box: true }) !== 1 || T.L[0].n !== 'bremse_quietsch_0') f.push('Box virtuell'); if (halt(false, { bremse: 0 })) f.push('Ausrollen quietscht');
    const L = lage('echt', 0, 0, { bremse: 0.5, box: true }); T.neu(); for (let i = 0; i < 6; i++) { L.v = 20; bremsHalt(L, 'dumpf', 1, T.uhr += 500); L.v = 2; bremsHalt(L, 'dumpf', 1, T.uhr += 500); } if (T.L.length > 1) f.push('quietscht ' + T.L.length + '-mal in sechs Sekunden');
    // Fehlen die Dateien, gelten die alten Schleifen; mit Dateien nie beide zugleich.
    const U = updateEngineSound.toString(); if (!/setBrakeSqueal\(reifenDa\(\) \? 0 : brakeAmt\)/.test(U) || !/reifenDa\(\)/.test(U)) f.push('alt und neu zugleich'); T.neu(); BK.betten = {}; T.da = false; reifenTakt(bodenLage(), 0.045, T.uhr); if (T.L.length) f.push('spielt ohne Dateien');
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'acht Fahrgefühle geprüft; Schaben sofort, Quietschen später; echt ' + oft + ' von 40 Halten mit Quietschen, virtuell nur in der Box' };
  }));

  stAdd('Klang v2.1.9: Optionen und Texte (WIP, übersetzt), Motoren ohne eigene Schleifen leihen eine passende', async () => {
    const f = [], el = $('setting-reifen-virtuell'), br = $('brake-volume');
    if (!el || !br) return { ok: false, mass: 'Option fehlt' }; if ([...el.options].map((o) => o.value).join() !== 'dumpf,voll,aus' || [...el.options].findIndex((o) => o.defaultSelected) > 0) f.push('Auswahl ' + [...el.options].map((o) => o.value).join());
    for (const e of [el, br]) { const z = e.closest('.opt-row') || e.parentNode, k = z.querySelector('small'); if (!z.querySelector('.wip-tag')) f.push(e.id + ' ohne WIP'); if (!k || !klangDeutsch(k.textContent)) f.push(e.id + ': Erklärung ohne Übersetzung'); } for (const o of el.options) if (!klangDeutsch(o.textContent)) f.push('ohne Übersetzung: ' + o.textContent);
    if (location.protocol === 'file:') return { ok: !f.length, mass: f.join(' | ') || 'Texte da (Dateien ungeprüft: file://)' };
    const liste = document.createElement('div'), n = await skListe(liste), kat = await skKatalog(), soll = Object.keys(kat || {}).reduce((x, g) => x + Object.keys(kat[g]).length, 0); if (!n || n !== soll || liste.querySelectorAll('audio').length !== n || Object.keys(kat).some((g) => !SK_GRUPPEN[g] || !klangDeutsch(SK_GRUPPEN[g]))) f.push('Liste der Aufnahmen: ' + n + ' von ' + soll);
    const man = await (await fetch('audio/loops.json', { cache: 'no-store' })).json(), leiht = []; for (const k of ['mustang2v', 'amg_gt3', 'amg_gt3_dunkel', 'huracan_gt3_evo']) { const q = motorSchleifenQuelle(k, man); if (man[k]) f.push(k + ' steht noch im Manifest'); if (!man[q]) f.push(k + ' leiht nichts'); if (!motorSynthSatz(k)) f.push(k + ' wird nicht gerechnet'); if (q !== MOTOR_SYNTH[k].schleifen) f.push(k + ' leiht ' + q); leiht.push(k + ' bei ' + q); }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Texte da, ' + n + ' Aufnahmen zum Anhören; ' + leiht.join(', ') };
  });
