  // =========================================================================
  // DER KLANGRAUM (v2.1.6, WIP): der gemeinsame Ausgang aller Toene, der Platz im Auto, die Kamera am Streckenrand
  // =========================================================================
  // BESTELLT (28.12.2026): "sound könnte noch etwas satter sein. Aktuell klingt es zwar sehr gut, aber ein bisschen wie aus einem
  // schlechten lautsprecher." und "Cockpitsound sollte 3d audio sein (v.a. in VR) und auf realistische weise anders klingen als
  // verfolgerkamera. Lass mich für echte autos in den optionen wählen zwischen der aktuellen Variante und den neuen".
  //
  // GEMESSEN gegen echte Aufnahmen: dem Motor fehlten 6 bis 9 dB um 2 kHz und 12 bis 20 dB ueber 4 kHz, zwischen den Obertoenen war
  // Stille, und alles klang trocken und ohne Raum. Genau das ist der "schlechte Lautsprecher".
  //
  // tonZiel(art) ist der Ausgang fuer jeden Ton der App, statt audioCtx.destination. Die Arten:
  //   motor     alle Motoren ausser dem eigenen, Flugzeuge und Hubschrauber      reifen    Reifen, Bremsen, Abrollen, Lader des eigenen Autos
  //   chassis   was man im eigenen Auto als Schlag spuert (Schalten, Randstein)  fx        Boxenstopp, Aufprall anderer, Hupe, Knaller
  //   umgebung  Publikum, Regen, Donner, Vorbeifahrten                           ui        Ansagen, Signaltoene, Musik: ohne Raum
  // Der Motor des eigenen Autos geht ueber tonEigen(), dort trennen sich drei Wege:
  //   aussen    Verfolgerkamera: Klangregler, Bass, Stroemungsrauschen und der Nachhall der Strecke
  //   innen     Innenraum und Motorhaube: der Auspuff liegt hinter einem, gedaempft durch die Karosserie, Ansaugung und Mechanik dort, wo
  //             der Motor sitzt, dazu Koerperschall, Fahrtwind an beiden Fenstern und der enge Raum. Alles hat einen festen Platz um den
  //             Kopf (HRTF) und bleibt dort, wenn man sich umsieht oder in VR den Kopf dreht.
  //   fern      TV-Kamera und Fahrer am Rand: Entfernung, Richtung und der echte Doppler der Vorbeifahrt
  // Variante "wie bisher": jede Art haengt direkt am Ausgang, nichts davon ist im Weg.
  //
  // `var`: Dateien davor duerfen schon beim Start danach fragen.
  var KR = null;
  const KLANG_ARTEN = ['motor', 'reifen', 'chassis', 'fx', 'umgebung', 'ui'];
  const KLANG_INNEN = {   // Daemmung der Karosserie (Hz), Fahrtwind, was an Obertoenen vom Motorraum kommt
    renn: { hz: 3300, wind: 1, mech: 1 }, strasse: { hz: 1500, wind: 0.6, mech: 0.6 }, klassik: { hz: 3800, wind: 1.1, mech: 1 }, offen: { hz: 9000, wind: 1.7, mech: 0.8 }, haube: { hz: 7000, wind: 1.6, mech: 1.1 },
  };

  // ---- Bausteine ----------------------------------------------------------------------------------------------------
  function klangIstOffline(c) { return typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext; }
  function klangHz(c, f) { const nyq = ((c && c.sampleRate) || 48000) * 0.47; return Math.max(20, Math.min(Number(f) || 20, nyq)); }
  function klangKurve(f, n) { n = n || 2049; return Float32Array.from({ length: n }, (_, i) => f(i / (n - 1) * 2 - 1)); }
  function klangZufall(s) { return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
  // Zwei Spuren Rauschen, links und rechts verschieden, ohne hoerbare Naht.
  function klangRauschen(c, sek) {
    const n = Math.round(c.sampleRate * sek), b = c.createBuffer(2, n, c.sampleRate), zu = klangZufall(90210);
    for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = zu() * 2 - 1; }
    return b;
  }
  // DER RAUM als Antwort zum Falten. strecke: einzelne Rueckwuerfe von Boden, Mauer und Tribuene (11 bis 95 ms), dahinter ein duenner
  // Ausklang, dessen Hoehen zuerst verschwinden. kabine: ein harter, sehr kurzer Raum aus Blech und Glas.
  // v2.1.17: Auf Handy/Tablet kuerzere Streckenantwort (0,45 s statt 1,05 s) gegen Knacken/Last auf schwaecheren Tablet-CPUs.
  function klangRaumAntwort(c, art) {
    const sr = c.sampleRate, kabine = art === 'kabine', mobil = !klangIstOffline(c) && typeof tonIstMobil === 'function' && tonIstMobil();
    const n = Math.round(sr * (kabine ? 0.14 : mobil ? 0.45 : 1.05)), b = c.createBuffer(2, n, sr), zu = klangZufall(kabine ? 77 : 4711), rausch = () => (zu() + zu() + zu() - 1.5) * 1.15;
    for (let k = 0; k < 2; k++) {
      const d = b.getChannelData(k), N = kabine ? 11 : 15;
      for (let i = 0; i < N; i++) {
        const t = kabine ? 0.0012 + 0.022 * (i + zu()) / N : 0.011 + 0.084 * Math.pow((i + zu()) / N, 1.15), j = Math.round(t * sr), l = Math.round(sr * (kabine ? 0.0004 : 0.0005 + 0.013 * t)) + 2, g = (kabine ? 0.8 * Math.exp(-t / 0.009) : 0.62 * Math.exp(-t / 0.05)) * (zu() < 0.4 ? -1 : 1) * (0.6 + 0.4 * zu());
        let e = 0; const w = Array.from({ length: l }, (_, q) => { const v = rausch() * (0.5 - 0.5 * Math.cos(2 * Math.PI * (q + 0.5) / l)); e += v * v; return v; });
        for (let q = 0; q < l && j + q < n; q++) d[j + q] += g * w[q] / Math.sqrt(e + 1e-9);
      }
      let tief = 0; const a = 1 - Math.exp(-6.2832 * (kabine ? 1800 : 2400) / sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr, an = kabine ? Math.min(1, t / 0.004) : Math.max(0, Math.min(1, (t - 0.03) / 0.05)), v = rausch(); tief += (v - tief) * a;
        d[i] += an * (kabine ? 0.05 * Math.exp(-t / 0.02) * v : 0.016 * Math.exp(-t / 0.19) * (tief * 1.6 + v * Math.exp(-t / 0.06)));
      }
      // Tiefen heraus: ein Hall unter 170 Hz macht nur Matsch
      const hp = 1 - Math.exp(-6.2832 * (kabine ? 110 : 170) / sr); for (let r = 0; r < 2; r++) { let x = 0; for (let i = 0; i < n; i++) { x += (d[i] - x) * hp; d[i] -= x; } }
      let e = 0; for (let i = 0; i < n; i++) { d[i] *= i > n - 400 ? (n - i) / 400 : 1; e += d[i] * d[i]; } e = 1 / Math.sqrt(e + 1e-12); for (let i = 0; i < n; i++) d[i] *= e;
    }
    return b;
  }
  // Der Kompressor hebt von sich aus an (Vorschrift der WebAudio-API, in allen Browsern gleich): was er bei Vollpegel wegnaehme, hoch 0,6.
  // Hier nachgerechnet, um es wieder abzuziehen - sonst waere mit dem Umschalten einfach alles lauter.
  function klangKompressorHub(schwelle, knie, verh) {
    const lin = (d) => Math.pow(10, d / 20), dB = (x) => 20 * Math.log10(x), s = lin(schwelle), bogen = (x, k) => (x < s ? x : s + (1 - Math.exp(-k * (x - s))) / k);
    const steil = (x, k) => (dB(bogen(x * 1.001, k)) - dB(bogen(x, k))) / (dB(x * 1.001) - dB(x)), ende = lin(schwelle + knie);
    let a = 0.1, b = 10000, k = 5; for (let i = 0; i < 15; i++) { if (steil(ende, k) < 1 / verh) b = k; else a = k; k = Math.sqrt(a * b); }
    const voll = 1 < ende ? bogen(1, k) : lin(dB(bogen(ende, k)) + (0 - schwelle - knie) / verh);
    return Math.pow(1 / voll, 0.6);
  }

  // ---- Aufbau, einmal je Tonkontext ------------------------------------------------------------------------------------
  function klangraumBauen(c) {
    const R = { ctx: c, art: '', g: {}, kann: false, innen: null, lage: null, fern: null }, gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    for (const a of KLANG_ARTEN) R.g[a] = gain(1);
    R.eigen = gain(1);
    R.kann = !!(c.createConvolver && c.createDynamicsCompressor && c.createBiquadFilter && c.createWaveShaper && c.createStereoPanner && c.createBuffer && c.createBufferSource);
    return R;
  }
  // Der neue Weg, erst wenn er gebraucht wird.
  function klangraumKette(R) {
    if (R.kette) return R.kette;
    const c = R.ctx, gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q, g) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = klangHz(c, f); if (q !== undefined) b.Q.value = q; if (g !== undefined) b.gain.value = g; return b; };
    const form = (kurve) => { const w = c.createWaveShaper(); w.curve = kurve; return w; }, mono = () => { const g = gain(1); g.channelCount = 1; g.channelCountMode = 'explicit'; return g; };
    const K = R.kette = { knoten: [] };
    // Ausgang: sanfter Kompressor, dann ein weicher Deckel. Bis 0,8 aendert der Deckel nichts.
    K.decke = gain(0.25); const deckel = form(klangKurve((x) => { const y = x * 4, a = Math.abs(y); return Math.sign(y) * (a <= 0.8 ? a : 0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17)); }, 4097)); K.decke.connect(deckel); K.aus = deckel;
    K.summe = gain(1); K.komp = c.createDynamicsCompressor(); K.komp.threshold.value = -15; K.komp.knee.value = 14; K.komp.ratio.value = 2.2; K.komp.attack.value = 0.008; K.komp.release.value = 0.19;
    K.hub = klangKompressorHub(-15, 14, 2.2); const ab = gain(1 / K.hub * 1.2); K.unter = gain(1); K.summe.connect(K.komp).connect(ab).connect(K.unter).connect(K.decke);   // K.unter: leiser, solange gesprochen wird (80m)
    // Der Raum der Strecke
    K.raum = c.createConvolver(); K.raum.normalize = false; K.raum.buffer = klangRaumAntwort(c, 'strecke'); K.raumEin = filter('highpass', 150, 0); K.nassMotor = gain(0.2); K.nassFx = gain(0.16);
    K.nassMotor.connect(K.raumEin); K.nassFx.connect(K.raumEin); K.raumEin.connect(K.raum); K.raum.connect(K.summe);
    // MOTOREN: vier Klangregler, Bass aus Obertoenen und das Rauschen des Abgases
    K.motorEin = gain(1); K.motorAus = gain(1);
    K.eq = [filter('lowshelf', 100, undefined, 4.5), filter('peaking', 480, 0.9, -2), filter('peaking', 1500, 0.5, 3), filter('highshelf', 4000, undefined, 5.5)];
    let z = K.motorEin; for (const f of K.eq) z = z.connect(f); z.connect(K.motorAus);
    const m = mono(); K.motorEin.connect(m);
    // Bass: aus dem Tiefsten entstehen Obertoene zwischen 90 und 420 Hz. Die hoert man auch auf einem Handy, und das Ohr ergaenzt den Grundton.
    const kasten = form(klangKurve((x) => Math.tanh(3 * x + 0.25) - Math.tanh(0.25))); K.bass = gain(0.16);
    m.connect(filter('lowpass', 150, 0)).connect(filter('highpass', 30, 0)).connect(kasten).connect(filter('highpass', 90, 0)).connect(filter('lowpass', 420, 0)).connect(K.bass).connect(K.motorAus);
    // Rauschen im Takt der Zuendungen: die Huellkurve des Motors oeffnet es. Es fuellt die Stille zwischen den Obertoenen.
    K.zisch = gain(0); K.zischTiefe = gain(0.075); m.connect(form(klangKurve(Math.abs))).connect(filter('lowpass', 180, 0)).connect(K.zischTiefe).connect(K.zisch.gain);
    K.rauschen = c.createBufferSource(); K.rauschen.buffer = klangRauschen(c, 3); K.rauschen.loop = true; K.rauschen.start();
    K.rauschen.connect(filter('bandpass', 3400, 0.4)).connect(filter('highpass', 1000, 0)).connect(filter('lowpass', 12000, 0)).connect(K.zisch).connect(K.motorAus);
    // Ueber 6 kHz hoert die Auspuffantwort auf (gemessen: eine harte Kante, wie bei einem alten Radio). Die Obertoene darueber kommen aus dem Band darunter.
    K.glanz = gain(0.34); m.connect(filter('highpass', 2600, 0)).connect(form(klangKurve((x) => Math.tanh(4 * Math.max(0, x)) - 0.25 * Math.tanh(2 * x)))).connect(filter('highpass', 5200, 0)).connect(filter('lowpass', 13000, 0)).connect(K.glanz).connect(K.motorAus);
    // Alles, was draussen ist, geht durch die Karosserie, wenn man drinnen sitzt (sonst offen).
    K.wand = filter('lowpass', 20000, -3); K.wandG = gain(1); K.motorAus.connect(K.wand).connect(K.wandG).connect(K.summe); K.wandG.connect(K.nassMotor);
    K.aussen = {};
    for (const a of ['reifen', 'fx', 'umgebung']) { const e = gain(1), f = filter('lowpass', 20000, -3), g = gain(1); e.connect(f).connect(g).connect(K.summe); if (a === 'fx') g.connect(K.nassFx); K.aussen[a] = { e, f, g }; }
    K.chassis = gain(1); K.chassis.connect(K.summe);
    // DAS EIGENE AUTO aussen: normalerweise ohne Wirkung; von der TV-Kamera aus mit Entfernung und Richtung.
    K.eLuft = filter('lowpass', 20000, -3); K.eLaut = gain(1); K.eSeite = c.createStereoPanner(); K.eLuft.connect(K.eLaut).connect(K.eSeite);
    return K;
  }
  // ---- Der Platz im Auto ------------------------------------------------------------------------------------------------
  // v2.1.17: Auf Handy/Tablet ohne VR kein HRTF (spart bis zu 20 gleichzeitige Faltungspanner und klingt auf Tablet-Lautsprechern sauberer).
  function klangPlatzModell(c) {
    if (typeof MS !== 'undefined' && MS.leicht) return 'equalpower';
    if (!klangIstOffline(c) && typeof tonIstMobil === 'function' && tonIstMobil() && !(KR && KR.vr)) return 'equalpower';
    return 'HRTF';
  }
  function klangPlatz(c, x, y, z) {   // eine Quelle mit festem Ort um den Kopf; nur die Richtung zaehlt, die Lautstaerke mischt die App
    const p = c.createPanner(); p.panningModel = klangPlatzModell(c); p.distanceModel = 'linear'; p.rolloffFactor = 0; klangOrt(p, x, y, z); return p;
  }
  function klangraumLeicht() {
    const R = KR; if (!R || !R.innen) return;
    for (const p of [R.innen.auspuff, R.innen.motorraum, ...(R.innen.fenster || [])]) {
      if (p) try { p.panningModel = 'equalpower'; } catch (e) { /* egal */ }
    }
  }
  function klangOrt(p, x, y, z, t) {
    if (p.positionX) { const a = t === undefined ? 0 : 0.03; for (const [q, v] of [[p.positionX, x], [p.positionY, y], [p.positionZ, z]]) if (a) q.setTargetAtTime(v, t, a); else q.value = v; } else if (p.setPosition) p.setPosition(x, y, z);
  }
  function klangraumInnen(R) {
    if (R.innen) return R.innen;
    const c = R.ctx, K = klangraumKette(R), gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q, g) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = klangHz(c, f); if (q !== undefined) b.Q.value = q; if (g !== undefined) b.gain.value = g; return b; };
    const mono = (v) => { const g = gain(v); g.channelCount = 1; g.channelCountMode = 'explicit'; return g; };
    const I = R.innen = {}, klemme = c.createWaveShaper(); klemme.curve = motorSynthKurveKlemme();
    I.ein = gain(0.25 * 1.35); I.ein.connect(klemme); I.mix = gain(1); I.aus = gain(0);
    // Auspuff: hinter einem, die Karosserie nimmt die Hoehen
    I.daemm = filter('lowpass', 2300, -4); I.auspuffG = mono(1.05); I.auspuff = klangPlatz(c, 0.3, -0.5, 2.2); klemme.connect(I.daemm).connect(filter('peaking', 330, 0.8, 2)).connect(I.auspuffG).connect(I.auspuff).connect(I.mix);
    // Koerperschall: Boden, Sitz und Lenkrad schwingen mit; eine Kabine droehnt bei ihren eigenen Toenen. Ohne Richtung.
    I.koerper = mono(0.62); klemme.connect(filter('lowpass', 210, 0)).connect(filter('peaking', 62, 2.2, 4)).connect(filter('peaking', 107, 2.8, 3.5)).connect(filter('peaking', 158, 3.2, 3)).connect(I.koerper).connect(I.mix);
    // Motorraum: Ansaugung und Mechanik kommen als eigene Spuren aus dem Kern (80f). Spielt eine Schleife oder die Tafel, vertritt sie ein Ausschnitt.
    I.motorraum = klangPlatz(c, 0.3, -0.3, 0.8); I.motorraum.connect(I.mix); I.stamm = gain(1); const teil = c.createChannelSplitter(2); I.stamm.connect(teil);
    I.saug = gain(0); I.mech = gain(0); teil.connect(I.saug, 0); teil.connect(I.mech, 1); I.saug.connect(filter('peaking', 330, 0.8, 4)).connect(filter('lowpass', 620, -3)).connect(I.motorraum);   // ohne den Tiefpass pfiffe die Rohrresonanz um 900 Hz
    I.mech.connect(filter('peaking', 1900, 0.7, 3)).connect(filter('highshelf', 3000, undefined, 6)).connect(I.motorraum);
    // Stroemung und feines Rasseln im Takt der Zuendungen, sonst klaenge die Kabine wie unter einer Decke
    I.zisch = gain(0); const hk = c.createWaveShaper(); hk.curve = klangKurve(Math.abs); I.zischT = mono(0.26); klemme.connect(I.zischT).connect(hk).connect(filter('lowpass', 180, 0)).connect(I.zisch.gain); K.rauschen.connect(filter('bandpass', 2900, 0.35)).connect(filter('highpass', 700, 0)).connect(I.zisch); I.zisch.connect(I.motorraum); I.zisch.connect(I.auspuff);
    I.ersatz = mono(0); klemme.connect(filter('bandpass', 1300, 0.5)).connect(I.ersatz).connect(I.motorraum);
    // Fahrtwind an beiden Seitenfenstern, Abrollen im Boden
    I.windL = gain(0); I.windR = gain(0); I.windF = [filter('lowpass', 500, 0), filter('lowpass', 500, 0)]; const spur = c.createChannelSplitter(2); K.rauschen.connect(spur);
    spur.connect(I.windF[0], 0); spur.connect(I.windF[1], 1); I.fenster = [klangPlatz(c, -0.55, 0.05, -0.35), klangPlatz(c, 1.0, 0.05, -0.35)];
    I.windF[0].connect(filter('highpass', 190, 0)).connect(I.windL).connect(I.fenster[0]).connect(I.mix); I.windF[1].connect(filter('highpass', 190, 0)).connect(I.windR).connect(I.fenster[1]).connect(I.mix);
    I.roll = mono(0); I.rollF = filter('lowpass', 150, 0); spur.connect(I.rollF, 0); I.rollF.connect(filter('highpass', 38, 0)).connect(filter('peaking', 85, 1.4, 5)).connect(I.roll).connect(I.mix);
    // Der enge Raum
    I.kabine = c.createConvolver(); I.kabine.normalize = false; I.kabine.buffer = klangRaumAntwort(c, 'kabine'); I.nass = gain(0.34); I.mix.connect(I.nass).connect(I.kabine).connect(I.aus); I.mix.connect(I.aus);
    return I;
  }
  // Wo sitzt der Motor, wie dicht ist das Auto? Aus der Fahrzeugtabelle (60d5); beim echten Fahren ueber den gewaehlten Motor.
  function klangAutoLage() {
    let id = '';
    try { if (VF.aktiv) id = vfAutoWahl(); else { const D = MOTOR_SYNTH[sampleEngine.car]; id = D && D.autos && D.autos[0] || ''; } } catch (e) { id = ''; }
    const art = typeof vfLpArt === 'function' ? vfLpArt(id) : 'grund', A = typeof VF_LP_AUTOS !== 'undefined' && VF_LP_AUTOS[id] || null;
    const hinten = art === 'heck' || art === 'bus' || (art === 'klassik_strasse' && A && A.vorn < 0.42), mitte = !hinten && (art === 'mitte' || art === 'formel' || !!(A && A.vorn < 0.475));
    return { id, art, sitz: hinten ? 'hinten' : mitte ? 'mitte' : 'vorn', wand: art === 'formel' ? 'offen' : /strasse|bus/.test(art) ? 'strasse' : /klassik/.test(art) ? 'klassik' : 'renn' };
  }

  // ---- Welche Variante gilt gerade? ---------------------------------------------------------------------------------------
  function klangWahl(virtuell) { const el = $(virtuell ? 'setting-klang-virtuell' : 'setting-klang-echt'); return el && el.value ? el.value : virtuell ? 'auto' : 'aussen'; }
  // { art: 'alt' | 'aussen' | 'innen' | 'fern', offen, vr } - ohne Ton, fuer den Selbsttest
  function klangraumSoll() {
    const virt = typeof vfAktiv === 'function' && vfAktiv(), w = klangWahl(virt), S = { art: 'aussen', haube: false, vr: false };
    if (w === 'alt') { S.art = 'alt'; return S; }
    if ((typeof zweiSpieler !== 'undefined' && zweiSpieler) || (virt && VF.p2)) return S;   // zwei Fahrer, ein Lautsprecher: niemand sitzt im Auto
    if (!virt) { if (w === 'cockpit') S.art = 'innen'; return S; }
    if (w !== 'auto') return S;
    const vr = typeof vfVrLaeuft !== 'undefined' && vfVrLaeuft && vfVrLaeuft.session ? vfVrLaeuft : null;
    const kam = vr ? VF_VR_MODI[vr.modus] : vfKameraId();
    S.vr = !!vr && kam === 'verfolger';   // Verfolgerkamera in VR: aussen, aber die Gegner aus ihrer Richtung
    if (kam === 'cockpit') S.art = 'innen'; else if (kam === 'haube') { S.art = 'innen'; S.haube = true; }
    else if (!VF.rallye && ((kam === 'tv' && VF.tv && VF.tv.posten && VF.tv.posten.length) || ((kam === 'fahrer' || kam === 'fahrerzoom') && VF.fahrer))) S.art = 'fern';
    return S;
  }
  // Umschalten. Zwischen "wie bisher" und neu werden die Wege umgesteckt (kurz ausgeblendet, sonst knackt es); zwischen aussen und innen wird
  // ueberblendet, und der Weg, den man nicht hoert, danach abgehaengt, damit er nichts kostet.
  function klangraumStellen(R, S, sofort) {
    const c = R.ctx, t = c.currentTime, neu = S.art !== 'alt', warNeu = R.art !== '' && R.art !== 'alt', erst = R.art === '';
    if (R.art === S.art && R.haube === S.haube && R.vr === !!S.vr) return R;
    const umstecken = () => {
      for (const a of KLANG_ARTEN) try { R.g[a].disconnect(); } catch (e) { /* egal */ }
      try { R.eigen.disconnect(); } catch (e) { /* egal */ }
      if (R.kette) { try { R.kette.aus.disconnect(); } catch (e) {} try { R.kette.eSeite.disconnect(); } catch (e) {} }
      if (neu) {
        const K = klangraumKette(R); K.aus.connect(c.destination); R.g.motor.connect(K.motorEin); R.g.chassis.connect(K.chassis); R.g.ui.connect(K.decke); for (const a of ['reifen', 'fx', 'umgebung']) R.g[a].connect(K.aussen[a].e);
        R.eigen.connect(K.eLuft); K.eSeite.connect(klangMotorBus(R)); R.innenAn = false;
      } else { for (const a of KLANG_ARTEN) R.g[a].connect(c.destination); R.eigen.connect(klangMotorBus(R)); R.innenAn = false; }
    };
    R.art = S.art; R.haube = S.haube; R.vr = !!S.vr;
    if (erst || neu !== warNeu) {
      if (erst || sofort) umstecken();
      else {
        const alle = [...KLANG_ARTEN.map((a) => R.g[a]), R.eigen], nr = R.umsteckt = (R.umsteckt || 0) + 1;
        for (const g of alle) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.008); }
        setTimeout(() => { if (R.umsteckt !== nr) return; const da = R.art !== 'alt'; if (da === neu) umstecken(); for (const g of alle) { const q = c.currentTime; g.gain.cancelScheduledValues(q); g.gain.setTargetAtTime(R.pause && g !== R.g.ui ? 0 : 1, q + 0.02, 0.012); } klangraumLageAnwenden(R); }, 60);
        return R;
      }
    }
    if (neu) klangraumLageAnwenden(R);
    return R;
  }
  function klangraumLageAnwenden(R) {
    if (R.art === 'alt' || !R.kette) return;
    const c = R.ctx, t = c.currentTime, K = R.kette, drin = R.art === 'innen', zieh = (p, v, tau) => { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tau || 0.04); };
    const L = R.lage = klangAutoLage(), W = KLANG_INNEN[drin && R.haube ? 'haube' : L.wand], offen = drin && (R.haube || L.wand === 'offen');
    if (drin) {
      const I = klangraumInnen(R), z = L.sitz === 'vorn' ? -1.5 : L.sitz === 'mitte' ? 0.85 : 1.9, hz = R.haube && L.sitz === 'vorn' ? -0.6 : z;
      if (!R.innenAn) { R.eigen.connect(I.ein); I.aus.connect(K.summe); R.innenAn = true; }
      klangOrt(I.motorraum, 0.3, R.haube ? -0.7 : -0.3, R.haube ? hz : z, t); klangOrt(I.auspuff, 0.3, -0.5, R.haube ? 3.2 : 2.2, t);
      zieh(I.daemm.frequency, klangHz(c, W.hz)); zieh(I.koerper.gain, R.haube ? 0.3 : L.wand === 'offen' ? 0.5 : 0.62); zieh(I.nass.gain, offen ? 0.06 : 0.34); I.W = W;
    }
    if (R.innen) zieh(R.innen.aus.gain, drin && !R.pause ? 0.76 : 0, 0.05);
    zieh(K.eLaut.gain, drin ? 0 : 1, 0.05); if (!drin) { zieh(K.eLuft.frequency, klangHz(c, 20000)); zieh(K.eSeite.pan, 0); }
    // Von drinnen klingt alles, was draussen ist, dumpfer und leiser.
    const hz = !drin ? 20000 : offen ? 12000 : W.hz * 1.15, g = !drin ? 1 : offen ? 0.9 : 0.62;
    zieh(K.wand.frequency, klangHz(c, hz)); zieh(K.wandG.gain, g); zieh(K.nassMotor.gain, drin ? (offen ? 0.14 : 0.08) : R.art === 'fern' ? 0.3 : 0.2);
    for (const [a, f, v] of [['reifen', offen ? 12000 : W.hz * 1.4, offen ? 0.9 : 0.75], ['fx', offen ? 12000 : W.hz * 1.6, offen ? 0.95 : 0.8], ['umgebung', offen ? 12000 : W.hz, offen ? 0.9 : 0.6]]) { zieh(K.aussen[a].f.frequency, klangHz(c, drin ? f : 20000)); zieh(K.aussen[a].g.gain, drin ? v : 1); }
    zieh(K.chassis.gain, drin ? 1.2 : 1);
    if (!drin && R.innenAn) setTimeout(() => { if (R.art === 'innen' || !R.innenAn) return; R.innenAn = false; try { R.eigen.disconnect(R.innen.ein); R.innen.aus.disconnect(); } catch (e) { /* schon weg */ } }, 500);
    klangraumStamm(sampleEngine.kern);
    klangraumHoerer(true);
  }

  // ---- Was die anderen Dateien rufen -----------------------------------------------------------------------------------------
  function klangraumDa() {
    const c = audioCtx; if (KR && KR.ctx === c) return KR;
    if (!c || !c.createGain) return null;
    const alle = klangraumDa.alle || (klangraumDa.alle = new WeakMap()), da = alle.get(c); if (da) return KR = da;
    KR = klangraumBauen(c); alle.set(c, KR);
    try { klangraumStellen(KR, KR.kann ? klangraumSoll() : { art: 'alt', haube: false }, true); } catch (e) { klangraumRueckfall(e); }
    return KR;
  }
  function klangMotorBus(R) { try { return motorAusgang(); } catch (e) { return R.g.motor; } }
  // Baut ein Browser den neuen Weg nicht, gilt der bisherige: Ton geht vor.
  function klangraumRueckfall(e) {
    const R = KR; if (R.kann) log('Klangraum aus (' + (e && e.message) + '), Ton wie bisher.', 'warn');
    R.kann = false; R.art = 'alt'; R.haube = false; R.innenAn = false;
    for (const g of [...KLANG_ARTEN.map((a) => R.g[a]), R.eigen]) { try { g.gain.value = 1; g.disconnect(); } catch (f) { /* egal */ } }
    try { for (const a of KLANG_ARTEN) R.g[a].connect(R.ctx.destination); R.eigen.connect(klangMotorBus(R)); } catch (f) { /* ohne Ton */ }
  }
  function tonZiel(art) { const R = klangraumDa(); return R ? R.g[art] || R.g.fx : audioCtx.destination; }
  function tonEigen() { const R = klangraumDa(); return R ? R.eigen : motorAusgang(); }
  // Die Spuren Ansaugung und Mechanik des eigenen Motors an den Innenraum haengen (80g ruft es bei jedem Start einer Stimme).
  function klangraumStamm(kern) {
    const R = KR; if (!R || R.ctx !== audioCtx) return;
    const drin = R.art === 'innen' && !!R.innen, live = !!(kern && kern.stamm && !kern.leicht);
    if (kern && kern.stamm && drin && kern.stammAn !== R.innen) { kern.stamm.connect(R.innen.stamm); kern.stammAn = R.innen; }
    if (kern && kern.stamm && kern.stammSagt !== drin) { kern.stammSagt = drin; kern.node.port.postMessage({ innen: drin }); }
    if (!R.innen) return;
    const t = R.ctx.currentTime, m = R.innen.W ? R.innen.W.mech : 1, v = (p, x) => p.setTargetAtTime(x, t, 0.05), I = R.innen;
    v(I.saug.gain, live ? 1.2 * m : 0); v(I.mech.gain, live ? 1.7 * m : 0); v(I.ersatz.gain, live ? 0 : 0.5 * m);
  }
  // Rennpause: die Strecke verstummt, nur Ampel und Ansagen bleiben. Der Fahrtakt steht dann, und bisher liefen der Motor mit seiner letzten
  // Drehzahl und in der Box die Tankpumpe die ganze Pause weiter.
  function klangPause(an) {
    const R = KR; if (!R || R.ctx !== audioCtx || !!R.pause === !!an) return;
    R.pause = !!an; const t = R.ctx.currentTime, wege = [...KLANG_ARTEN.filter((a) => a !== 'ui').map((a) => R.g[a]), R.eigen];
    for (const g of wege) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(an ? 0 : 1, t, an ? 0.05 : 0.09); }
    if (R.innen) { const g = R.innen.aus.gain; g.cancelScheduledValues(t); g.setTargetAtTime(!an && R.art === 'innen' ? 0.76 : 0, t, 0.06); }
  }
  // Der Fahrtakt (extrasTick, 45 ms): Variante nachstellen, Wind und Abrollen. anteil = Tempo gegen Hoechsttempo.
  function klangraumTakt(anteil) {
    const R = klangraumDa(); if (!R || !R.kann) return;
    try {
      klangraumStellen(R, klangraumSoll());
      if (R.art !== 'innen' || !R.innen) return;
      if (R.lage && R.lage.id !== klangAutoLage().id) klangraumLageAnwenden(R);
      klangraumStamm(sampleEngine.kern);
      const I = R.innen, W = I.W || KLANG_INNEN.renn, t = R.ctx.currentTime, a = Math.max(0, Math.min(1, anteil || 0)), laut = extrasOn ? Math.min(1, (typeof engineVolume === 'number' ? engineVolume : 1) * 1.2) : 0, w = 0.13 * W.wind * Math.pow(a, 1.8) * laut;
      const B = klangBoe(); I.windL.gain.setTargetAtTime(w * B.l, t, 0.12); I.windR.gain.setTargetAtTime(w * 0.72 * B.r, t, 0.12); for (const f of I.windF) f.frequency.setTargetAtTime(320 + 2300 * a * Math.min(1.3, W.wind), t, 0.15);
      I.roll.gain.setTargetAtTime(a > 0.02 ? 0.2 * Math.pow(a, 0.9) * laut : 0, t, 0.12); I.rollF.frequency.setTargetAtTime(110 + 130 * a, t, 0.15);
    } catch (e) { klangraumRueckfall(e); }
  }
  // Je Bild der virtuellen Fahrt: wohin schaut der Kopf, wie weit ist das Auto von der Kamera am Streckenrand weg?
  function klangraumBild() {
    const R = KR; if (!R || R.ctx !== audioCtx || !R.kann || R.art === 'alt') return;
    klangraumHoerer(false);
    if (R.art === 'fern') klangraumFern(R);
  }
  // Blickrichtung und Kopfoben im Rahmen des Autos (x rechts, y oben, z nach hinten), wie WebAudio sie will.
  function klangKopf() {
    const virt = typeof vfAktiv === 'function' && vfAktiv(), vr = virt && typeof vfVrLaeuft !== 'undefined' && vfVrLaeuft && vfVrLaeuft.session ? vfVrLaeuft : null;
    if (vr && vr.letztePose) {
      const m = vr.letztePose, q = -((vr.recenter && vr.recenter.yaw) || 0), c = Math.cos(q), s = Math.sin(q), dreh = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
      return { vor: dreh(-m[8], -m[9], -m[10]), oben: dreh(m[4], m[5], m[6]) };
    }
    if (virt && !vr && (vfKameraId() === 'cockpit' || vfKameraId() === 'haube')) { const D = vfDreh(), cg = Math.cos(D.g), sg = Math.sin(D.g), cn = Math.cos(D.n), sn = Math.sin(D.n); return { vor: [sg * cn, -sn, -cg * cn], oben: [sg * sn, cn, -cg * sn] }; }
    return { vor: [0, 0, -1], oben: [0, 1, 0] };
  }
  function klangraumHoerer(hart) {
    const R = KR; if (!R || R.ctx !== audioCtx) return;
    const H = R.art === 'innen' || R.vr ? klangKopf() : { vor: [0, 0, -1], oben: [0, 1, 0] }, w = [...H.vor, ...H.oben], alt = R.kopf;
    if (!hart && alt && w.every((v, i) => Math.abs(v - alt[i]) < 0.004)) return;
    R.kopf = w; const l = R.ctx.listener, t = R.ctx.currentTime;
    if (l.forwardX) [l.forwardX, l.forwardY, l.forwardZ, l.upX, l.upY, l.upZ].forEach((p, i) => p.setTargetAtTime(w[i], t, 0.012)); else if (l.setOrientation) l.setOrientation(...w);
  }
  // DIE KAMERA AM RAND. Lauter und heller, je naeher das Auto kommt, aus der Richtung im Bild, und die Tonhoehe faellt im Vorbeifahren: die
  // Annaeherung wird am Bild gemessen, nicht am Tacho, und stimmt deshalb auf jeder Strecke.
  // Ein Teleobjektiv holt das Auto heran, und die Mikrofone des Fernsehens stehen an der Strecke: der Abstand zaehlt mit der Wurzel des Zooms.
  // Ohne das war die Uebertragung aus 110 m Abstand 14 dB leiser als die Verfolgerkamera (gemessen).
  function klangZoom() { const R = KR, f = VF.fovJetzt; return R && R.ctx === audioCtx && R.art === 'fern' && f > 0 ? Math.max(0.3, Math.min(1, Math.sqrt(Math.tan(Math.min(120, f) * Math.PI / 360) / Math.tan(Math.PI / 6)))) : 1; }
  function klangFernWerte(auge, ziel, x, z, y, zoom) {
    const E = VF_EINHEITEN_JE_M, dx = (x - auge[0]) / E, dy = ((y || 0) - auge[1]) / E, dz = (z - auge[2]) / E, d = Math.max(0.5, Math.hypot(dx, dy, dz)), w = d * (zoom || 1);
    let fx = ziel[0] - auge[0], fz = ziel[2] - auge[2]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    return { d, seite: Math.max(-1, Math.min(1, (dx * -fz + dz * fx) / d)), laut: Math.pow(16 / Math.max(16, w), 0.55), hz: Math.max(2400, 20000 * Math.pow(20 / Math.max(20, w), 0.75)) };
  }
  function klangDoppler(M, d, jetzt) {   // M merkt Abstand und Zeit; ein Kameraschnitt ist kein Tempo
    if (!M.t) { M.t = jetzt; M.d = d; return M.f = 1; }
    const dt = (jetzt - M.t) / 1000; if (!(dt > 0.004)) return M.f || 1;
    const v = dt < 0.3 ? (M.d - d) / dt : 1e9; M.d = d; M.t = jetzt;
    if (Math.abs(v) > 160) { M.v = undefined; return M.f = 1; }
    M.v = M.v === undefined ? v : M.v + (v - M.v) * (1 - Math.exp(-dt / 0.07)); return M.f = Math.max(0.74, Math.min(1.36, 343 / (343 - Math.max(-120, Math.min(90, M.v)))));
  }
  function klangraumFern(R) {
    const auge = VF.augeJetzt, ziel = VF.zielJetzt; if (!auge || !ziel) return;
    const K = R.kette, t = R.ctx.currentTime, W = klangFernWerte(auge, ziel, VF.x, VF.y, VF.z || 0, klangZoom()), M = R.fern || (R.fern = {}); klangDoppler(M, W.d, performance.now());
    K.eLaut.gain.setTargetAtTime(W.laut, t, 0.05); K.eLuft.frequency.setTargetAtTime(klangHz(R.ctx, W.hz), t, 0.06); K.eSeite.pan.setTargetAtTime(W.seite * 0.85, t, 0.05);
    for (const a of ['reifen']) { K.aussen[a].g.gain.setTargetAtTime(W.laut, t, 0.05); K.aussen[a].f.frequency.setTargetAtTime(klangHz(R.ctx, W.hz), t, 0.06); } K.chassis.gain.setTargetAtTime(W.laut * 0.5, t, 0.05);
  }
  // Der Doppler des eigenen Autos fuer die Kamera am Rand; null, wenn keine zusieht (dann gilt der kleine Schwung an der Linie, 80-sound.js).
  function klangraumDoppler() { const R = KR; return R && R.art === 'fern' && R.fern && R.fern.f ? R.fern.f : null; }
  // Von wo hoert man die Gegner? Am Rand steht das Ohr bei der Kamera, sonst faehrt es im eigenen Auto mit.
  function klangraumOhr() {
    const R = KR; if (!R || R.ctx !== audioCtx || R.art !== 'fern' || !VF.augeJetzt || !VF.zielJetzt) return null;
    const a = VF.augeJetzt, z = VF.zielJetzt; return { x: a[0], y: a[2], h: Math.atan2(z[0] - a[0], -(z[2] - a[2])) * 180 / Math.PI };
  }
  // Der Platz eines Gegners um den Kopf: innen eine Richtung (HRTF), sonst null (dann bleibt der Stereoregler der Stimme).
  function klangraumGegner(st, rechts, vorn) {
    const R = KR; if (!R || R.ctx !== audioCtx) return false;
    const drin = (R.art === 'innen' || R.vr) && R.kann;
    if (!drin) { if (st.ort) { try { st.vol.disconnect(); st.ort.disconnect(); } catch (e) { /* egal */ } st.ort = null; st.vol.connect(motorAusgang()); } return false; }
    if (!st.ort) { st.ort = klangPlatz(R.ctx, rechts * 3, -0.2, -vorn * 3); try { st.vol.disconnect(); } catch (e) { /* egal */ } st.vol.connect(st.ort).connect(motorAusgang()); }
    klangOrt(st.ort, rechts * 3, -0.2, -vorn * 3, R.ctx.currentTime); return true;
  }
  function klangraumZustand() { const R = KR; return R ? { art: R.art, haube: !!R.haube, vr: !!R.vr, kann: R.kann, innenAn: !!R.innenAn, lage: R.lage, kopf: R.kopf || null, neu: !!R.kette } : null; }
  for (const id of ['setting-klang-echt', 'setting-klang-virtuell']) { const el = $(id); if (el) el.addEventListener('change', () => { if (audioCtx) klangraumTakt(0); }); }
