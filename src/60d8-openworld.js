  // =========================================================================
  // COSTA CORSA - MEDITERRANEAN-ALPINE OPEN WORLD ENGINE (4.0 x 4.0 km, 16 km2)
  // =========================================================================
  // WebGL 2 / Ultra U3 HDR / WebXR VR-ready Open-World Engine (frei:costa_corsa):
  //   - 1024 x 1024 Hoehenfeld (terrain.bin, Uint16, -30..+310 m) & 12-Klassen-Belagkarte (surface.bin)
  //   - Exakte Boden-, Brueckendeck- (16x16 Raumgitter, < 0,005 ms) & 12-Belag-Physik (vfOwBoden, vfOwHz, vfOwBelag)
  //   - 16 x 16 Frustum-gecullte 3-LOD Terrain-Chunks (24x24 / 12x12 / 6x6 + -4-m Anti-Naht-Schuerzen)
  //   - Multi-Surface PBR-Shader mit steigungsgetriebenem Triplanar-Kalkstein, Makro-Rauschen & Ultra U3 HDR
  //   - Animiertes Tuerkis-Mittelmeer (Doppel-Oktav-Wellen, Fresnel, Sonnenglitzern, Kuestenschaum)
  //   - 4 x 4 Strassenband- & Infrastruktur-Bloecke (Autostrada, Passstrassen, Altstadtpflaster, Club-Kerbs,
  //     Runway, Schotter, MX, Jersey-Barrieren, Leitplanken, Viadukt-Pfeiler, Tunnel-Gewolbe & Steinschlag-Galerien)
  //   - Lazy-Streaming regionaler 3D-Szenen-Kacheln (szene_index.json + szene_chunks/c_tx_tz.bin, max. 2 parallel)
  //   - 5-Arten Mittelmeer-Wald (Pinie, Zypresse, Olive, Bergfichte, Kuestenpalme) in 8x8 Frustum-Zellen
  //   - KI-Verkehrs-Bruecke (vfVerkehrSchritt / vfVerkehrMalen / vfVerkehrMinimapDaten / vfVerkehrDichteSetzen)
  //   - Interaktive Minimap (Kueste + Relief + Strassen + Verkehr + Multiplayer + M1..M6 + Sektoren),
  //     Schnellreise (M1..M6) fuer alle Fahrzeugtypen & spontane Sektor-Zeitnahme (keine Trick-Displays!)

  var VF_OW_PFAD = 'img/strecken/costa_corsa/';
  var VF_OW_TEX_PFAD = VF_OW_PFAD + 'tex/';
  var VF_OW_MASSSTAB = 1.845;
  var VF_OW_SIZE_M = 4000;
  var VF_OW_HALF_M = VF_OW_SIZE_M * 0.5;          // -2000 .. +2000 m
  var VF_OW_GRID = 1024;                          // 1024 x 1024 Hoehen- & Belagkarte
  var VF_OW_STEP_M = VF_OW_SIZE_M / (VF_OW_GRID - 1);
  var VF_OW_INV_MASSSTAB = 1 / VF_OW_MASSSTAB;
  var VF_OW_INV_STEP_M = 1 / VF_OW_STEP_M;
  var VF_OW_TERR_CHUNKS = 16;                     // 16 x 16 Terrain-Chunks (je 250 x 250 m)
  var VF_OW_BRIDGE_CELLS = 16;                    // 16 x 16 Bruecken-Raumgitter
  var VF_OW_INV_BRIDGE_CELL_M = VF_OW_BRIDGE_CELLS / VF_OW_SIZE_M;
  var VF_OW_ROAD_BUCKETS = 4;                     // 4 x 4 Strassen- & Infrastruktur-Kacheln
  var VF_OW_SZENE_GRID = 4;                       // 4 x 4 Lazy-Scenery-Kacheln (je 1 km x 1 km)
  var VF_OW_TREE_CELLS = 8;                       // 8 x 8 Baum-Raumzellen (je 500 x 500 m)

  // Exakte 12-Belag-Physiktabelle (surface.bin 0..11)
  var VF_OW_BELAEGE = [
    { mat: 0,  id: 'wasser',   name: 'Meer / Wasser',         grip: 0.45, drag: 1.20,  rough: 0.08, muMx: 0.45, muStreet: 0.45, dustCol: [0.68, 0.86, 0.94] },
    { mat: 1,  id: 'gras',     name: 'Olivenhain / Wiese',    grip: 0.76, drag: 0.14,  rough: 0.22, muMx: 0.94, muStreet: 0.76, dustCol: [0.56, 0.52, 0.34] },
    { mat: 2,  id: 'wald',     name: 'Pinienwald',            grip: 0.66, drag: 0.20,  rough: 0.30, muMx: 0.88, muStreet: 0.66, dustCol: [0.46, 0.36, 0.24] },
    { mat: 3,  id: 'fels',     name: 'Kalkstein-Fels',        grip: 0.64, drag: 0.12,  rough: 0.42, muMx: 0.78, muStreet: 0.64, dustCol: [0.76, 0.73, 0.68] },
    { mat: 4,  id: 'sand',     name: 'Küstensand / Dünen',    grip: 0.50, drag: 0.42,  rough: 0.28, muMx: 0.84, muStreet: 0.50, dustCol: [0.88, 0.78, 0.56], isSand: true },
    { mat: 5,  id: 'mx',       name: 'Red-Clay MX',           grip: 0.76, drag: 0.10,  rough: 0.18, muMx: 1.14, muStreet: 0.76, dustCol: [0.72, 0.38, 0.24], isMx: true },
    { mat: 6,  id: 'enduro',   name: 'Wald-Enduro',           grip: 0.62, drag: 0.22,  rough: 0.26, muMx: 1.02, muStreet: 0.62, dustCol: [0.42, 0.30, 0.20] },
    { mat: 7,  id: 'schotter', name: 'Schotter-Rallye',       grip: 0.68, drag: 0.14,  rough: 0.24, muMx: 1.00, muStreet: 0.68, dustCol: [0.76, 0.71, 0.62], isGravel: true },
    { mat: 8,  id: 'pflaster', name: 'Altstadt-Pflaster',     grip: 0.78, drag: 0.04,  rough: 0.32, muMx: 0.82, muStreet: 0.78, dustCol: [0.68, 0.64, 0.58], isCobble: true, onRoad: true },
    { mat: 9,  id: 'bergasph', name: 'Passstraße',            grip: 0.92, drag: 0.015, rough: 0.06, muMx: 0.92, muStreet: 0.92, dustCol: [0.54, 0.54, 0.56], onRoad: true },
    { mat: 10, id: 'asphalt',  name: 'Autostrada / Asphalt',  grip: 1.00, drag: 0.00,  rough: 0.02, muMx: 0.98, muStreet: 1.00, dustCol: [0.48, 0.48, 0.50], onRoad: true },
    { mat: 11, id: 'beton',    name: 'Beton / Brücke',        grip: 0.97, drag: 0.005, rough: 0.03, muMx: 0.96, muStreet: 0.97, dustCol: [0.68, 0.67, 0.64], onRoad: true },
  ];

  var VF_OW_VERKEHR_STUFEN = [
    { val: 0, id: 'aus',    label: 'Verkehr: Aus' },
    { val: 1, id: 'leicht', label: 'Verkehr: Leicht' },
    { val: 2, id: 'normal', label: 'Verkehr: Normal' },
    { val: 3, id: 'dicht',  label: 'Verkehr: Dicht' },
  ];

  // Costa Corsa 3x3 Open-World Freischalt-System (9 einzigartige Autos: 1 Auto je Meilenstein 1/3, 2/3, 3/3)
  const VF_CC_FREISCHALT_STORE = 'omegasim-cc-freischalt';
  const VF_CC_BELOHNUNGEN = {
    // Blitzer (> 100 km/h): 1/3, 2/3, 3/3
    testa84:    { id: 'testa84',    key: 'blitzer',  ziel: 1, titel: '1× Blitzer > 100 km/h',        name: 'Bellini Rossa V12 (1984)' },
    carreragt:  { id: 'carreragt',  key: 'blitzer',  ziel: 2, titel: '2× Blitzer > 100 km/h',        name: 'Schwaben V10 Spyder (2004)' },
    corsa40:    { id: 'corsa40',    key: 'blitzer',  ziel: 3, titel: '3× Blitzer > 100 km/h',        name: 'Bellini Quaranta V8 (1987)' },
    // Holzkisten zerstoeren: 1/3, 2/3, 3/3
    cinque65:   { id: 'cinque65',   key: 'kisten',   ziel: 1, titel: '1× Holzkiste zerstören',       name: 'Piccolo Riviera (1965)' },
    dune4x4:    { id: 'dune4x4',    key: 'kisten',   ziel: 2, titel: '2× Holzkisten zerstören',      name: 'Canyon 4x4 Open-Top' },
    highland90: { id: 'highland90', key: 'kisten',   ziel: 3, titel: '3× Holzkisten zerstören',      name: 'Caledonia 90 Expedition (1997)' },
    // NPCs von der Strasse draengen: 1/3, 2/3, 3/3
    g63ram:     { id: 'g63ram',     key: 'takedown', ziel: 1, titel: '1× NPC von der Straße drängen',  name: 'Alpenkraft V8 Bullbar (2020)' },
    bajatrx:    { id: 'bajatrx',    key: 'takedown', ziel: 2, titel: '2× NPCs von der Straße drängen', name: 'Baja Apex V8 Pickup (2021)' },
    charger70:  { id: 'charger70',  key: 'takedown', ziel: 3, titel: '3× NPCs von der Straße drängen', name: 'Ironblock 70 Blower V8 (1970)' },
  };
  const VF_CC_ALLE_IDS = Object.keys(VF_CC_BELOHNUNGEN);

  // Modulzustand (mit var gegen TDZ im gemeinsamen OmegaSim-Scope)
  var vfOwDaten = null;
  var vfOwLadePromise = null;
  var vfOwHud = null;
  var vfOwRescueCooldown = 0;
  var vfOwVerkehrStufe = 2;
  var vfCcState = null;
  var vfCcTakedownLog = {};
  var vfOwChalSt = {
    blitzer: [],
    kisten: [],
    splinters: [],
    dataRef: null,
    blitzerDynDirty: true,
  };
  var vfOwHeroes = {
    list: [],
    out: [],
    dataRef: null,
  };
  var vfOwFallbackAudio = null;
  var vfOwFlashTimer = null;
  var vfOwSektor = {
    aktiv: null,
    startMs: 0,
    elapsedMs: 0,
    nextCp: 0,
    stopZeit: 0,
    ergebnis: null,
    ergebnisRestS: 0,
    cooldownId: '',
    cooldownS: 0,
  };

  // ---- Schnelle, allokationsarme Helfer ----
  function vfOwClamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }
  function vfOwSmooth(t) {
    const c = t <= 0 ? 0 : (t >= 1 ? 1 : t);
    return c * c * (3 - 2 * c);
  }
  function vfOwHash2(ix, iz) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vfOwWinkelDiff(aDeg, bDeg) {
    let d = ((bDeg - aDeg + 540) % 360) - 180;
    if (d < -180) d += 360;
    return d;
  }
  function vfOwT(s) {
    return typeof t === 'function' ? t(s) : s;
  }
  function vfOwIstLittleEndian() {
    const b = new ArrayBuffer(2);
    new DataView(b).setInt16(0, 256, true);
    return new Int16Array(b)[0] === 256;
  }
  function vfOwReadU16LE(buf) {
    if (!buf) return new Uint16Array(VF_OW_GRID * VF_OW_GRID);
    const isView = ArrayBuffer.isView(buf);
    const ab = isView ? buf.buffer : buf;
    const off = isView ? (buf.byteOffset || 0) : 0;
    const n = (buf.byteLength >>> 1);
    if (vfOwIstLittleEndian() && (off & 1) === 0) return new Uint16Array(ab, off, n);
    const dv = new DataView(ab, off, n * 2);
    const out = new Uint16Array(n);
    for (let i = 0; i < n; i++) out[i] = dv.getUint16(i * 2, true);
    return out;
  }
  function vfOwReadI16LE(buf) {
    if (!buf || !buf.byteLength) return new Int16Array(0);
    const isView = ArrayBuffer.isView(buf);
    const ab = isView ? buf.buffer : buf;
    const off = isView ? (buf.byteOffset || 0) : 0;
    const n = (buf.byteLength >>> 1);
    if (vfOwIstLittleEndian() && (off & 1) === 0) return new Int16Array(ab, off, n);
    const dv = new DataView(ab, off, n * 2);
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true);
    return out;
  }
  function vfOwReadF32LE(buf) {
    if (!buf || !buf.byteLength) return new Float32Array(0);
    const isView = ArrayBuffer.isView(buf);
    const ab = isView ? buf.buffer : buf;
    const off = isView ? (buf.byteOffset || 0) : 0;
    const n = (buf.byteLength >>> 2);
    if (vfOwIstLittleEndian() && (off & 3) === 0) return new Float32Array(ab, off, n);
    const dv = new DataView(ab, off, n * 4);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = dv.getFloat32(i * 4, true);
    return out;
  }

  // ---- Aktivitaetspruefung ----
  function vfOwAktiv() {
    return !!(typeof VF !== 'undefined' && VF && VF.frei && VF.frei.openWorld);
  }

  // =========================================================================
  // 0B. COSTA CORSA 3x3 FREISCHALT-SYSTEM, PERSISTENZ & SYNTH-AUDIO
  // =========================================================================

  function vfCcStateLeer() {
    const frei = {};
    for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) frei[VF_CC_ALLE_IDS[i]] = false;
    return {
      blitzer: [],
      kisten: [],
      takedown: 0,
      frei,
    };
  }

  function vfCcZaehler(st, key) {
    if (!st) return 0;
    if (key === 'blitzer') return Array.isArray(st.blitzer) ? st.blitzer.length : 0;
    if (key === 'kisten') return Array.isArray(st.kisten) ? st.kisten.length : 0;
    return st.takedown | 0;
  }

  function vfCcPruefeFreischaltungen(st, keyOpt) {
    const neu = [];
    for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) {
      const id = VF_CC_ALLE_IDS[i];
      const b = VF_CC_BELOHNUNGEN[id];
      if (!b || (keyOpt && b.key !== keyOpt)) continue;
      if (!st.frei[id] && vfCcZaehler(st, b.key) >= b.ziel) {
        st.frei[id] = true;
        neu.push(b);
      }
    }
    return neu;
  }

  function vfCcStateHolen() {
    if (vfCcState) return vfCcState;
    const def = vfCcStateLeer();
    try {
      let raw = null;
      if (typeof vfLsLesen === 'function') raw = vfLsLesen(VF_CC_FREISCHALT_STORE);
      else if (typeof localStorage !== 'undefined' && localStorage) raw = localStorage.getItem(VF_CC_FREISCHALT_STORE);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (Array.isArray(p.blitzer)) {
            const seen = {};
            for (let i = 0; i < p.blitzer.length; i++) {
              const id = String(p.blitzer[i] || '');
              if (id && !seen[id]) { seen[id] = true; def.blitzer.push(id); }
            }
          }
          if (Array.isArray(p.kisten)) {
            const seen = {};
            for (let i = 0; i < p.kisten.length; i++) {
              const id = String(p.kisten[i] || '');
              if (id && !seen[id]) { seen[id] = true; def.kisten.push(id); }
            }
          }
          if (Number.isFinite(p.takedown) && p.takedown > 0) {
            def.takedown = Math.floor(p.takedown);
          }
          if (p.frei && typeof p.frei === 'object') {
            for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) {
              const id = VF_CC_ALLE_IDS[i];
              def.frei[id] = !!p.frei[id];
            }
          }
        }
      }
    } catch (e) { /* In-Memory-Fallback fuer Tests / privaten Modus */ }
    vfCcPruefeFreischaltungen(def, null);
    vfCcState = def;
    return vfCcState;
  }

  function vfCcSpeichern() {
    const st = vfCcStateHolen();
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(VF_CC_FREISCHALT_STORE, JSON.stringify(st));
      }
      if (typeof vfLsUngueltig === 'function') vfLsUngueltig(VF_CC_FREISCHALT_STORE);
    } catch (e) { /* Speicher gesperrt / Node-Test */ }
  }

  function vfCcFortschritt() {
    const st = vfCcStateHolen();
    const frei = {};
    for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) {
      const id = VF_CC_ALLE_IDS[i];
      frei[id] = !!st.frei[id];
    }
    return {
      blitzer: st.blitzer.length,
      kisten: st.kisten.length,
      takedown: st.takedown,
      blitzerIds: st.blitzer.slice(),
      kistenIds: st.kisten.slice(),
      frei,
    };
  }

  function vfCcFreigeschaltet(autoId) {
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return true;
    const st = vfCcStateHolen();
    return !!(st.frei && st.frei[autoId]);
  }

  function vfCcFortschrittText(autoId) {
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return '';
    if (vfCcFreigeschaltet(autoId)) return '';
    const st = vfCcStateHolen();
    const b = VF_CC_BELOHNUNGEN[autoId];
    const cur = b.key === 'blitzer' ? st.blitzer.length : (b.key === 'kisten' ? st.kisten.length : st.takedown);
    return 'Costa Corsa: ' + Math.min(cur, b.ziel) + '/' + b.ziel + ' · ' + vfOwT(b.titel);
  }

  function vfOwToast(msg) {
    if (typeof showHudToast === 'function' && msg) showHudToast(msg);
  }

  function vfOwRumble(strong, weak, ms) {
    try {
      if (typeof triggerRumble === 'function') triggerRumble(strong, weak, ms);
      else if (typeof padRumble === 'function') padRumble(strong, weak, ms, 'stoss');
    } catch (e) { /* egal */ }
  }

  function vfOwAudioCtx() {
    if (typeof soundEnabled !== 'undefined' && soundEnabled === false) return null;
    try {
      if (typeof audioCtx !== 'undefined' && audioCtx) {
        if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') audioCtx.resume();
        return audioCtx;
      }
      if (vfOwFallbackAudio) {
        if (vfOwFallbackAudio.state === 'suspended' && typeof vfOwFallbackAudio.resume === 'function') vfOwFallbackAudio.resume();
        return vfOwFallbackAudio;
      }
      const AC = typeof AudioContext !== 'undefined' ? AudioContext
        : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
      if (!AC) return null;
      vfOwFallbackAudio = new AC();
      return vfOwFallbackAudio;
    } catch (e) { return null; }
  }

  // Synthetisierter DSLR-Kamera-Ausloeser + Radar-Chirp fuer Blitzer
  function vfOwBlitzerTon() {
    const ctx = vfOwAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Zwei knackige Verschluss-Klicks (45 ms Abstand)
      const bufLen = Math.max(128, Math.floor(ctx.sampleRate * 0.025));
      const nBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const ch = nBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
      for (let k = 0; k < 2; k++) {
        const src = ctx.createBufferSource();
        src.buffer = nBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = k === 0 ? 2900 : 2100;
        bp.Q.value = 1.8;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, now + k * 0.048);
        g.gain.exponentialRampToValueAtTime(0.001, now + k * 0.048 + 0.024);
        src.connect(bp); bp.connect(g); g.connect(ctx.destination);
        src.start(now + k * 0.048);
      }
      // Kurzer Radar-Bestatigungston
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, now + 0.015);
      osc.frequency.exponentialRampToValueAtTime(2480, now + 0.095);
      og.gain.setValueAtTime(0.09, now + 0.015);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(og); og.connect(ctx.destination);
      osc.start(now + 0.015);
      osc.stop(now + 0.12);
    } catch (e) { /* Audio optional */ }
  }

  // Synthetisierter knackiger Holzkisten-Aufprall & Splitter-Krach
  function vfOwKisteTon() {
    const ctx = vfOwAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Tiefer Holz-Dumpf-Schlag
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.12);
      og.gain.setValueAtTime(0.24, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(og); og.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.14);

      // 3 versetzte Holzsplitter-Risse
      const bufLen = Math.max(256, Math.floor(ctx.sampleRate * 0.09));
      const nBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const ch = nBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
      const cracks = [[0, 1450, 0.22], [0.032, 2100, 0.17], [0.072, 1150, 0.13]];
      for (let k = 0; k < cracks.length; k++) {
        const src = ctx.createBufferSource();
        src.buffer = nBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = cracks[k][1];
        bp.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(cracks[k][2], now + cracks[k][0]);
        g.gain.exponentialRampToValueAtTime(0.001, now + cracks[k][0] + 0.085);
        src.connect(bp); bp.connect(g); g.connect(ctx.destination);
        src.start(now + cracks[k][0]);
      }
    } catch (e) { /* Audio optional */ }
  }

  function vfOwTakedownTon() {
    const ctx = vfOwAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [440, 659.25];
      for (let i = 0; i < notes.length; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], now + i * 0.07);
        g.gain.setValueAtTime(0.11, now + i * 0.07);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.14);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.15);
      }
    } catch (e) { /* Audio optional */ }
  }

  // Sanfter Freischalt-Akkord (C5-E5-G5-C6)
  function vfOwFanfareTon() {
    const ctx = vfOwAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        const t0 = now + i * 0.085;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 3 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(notes[i], t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.12, t0 + 0.018);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.45);
      }
    } catch (e) { /* Audio optional */ }
  }

  function vfCcTakedownMelden(slotUid) {
    const st = vfCcStateHolen();
    const key = slotUid !== undefined && slotUid !== null ? String(slotUid) : 'npc';
    const now = Date.now();
    const prevMs = vfCcTakedownLog[key];
    if (prevMs !== undefined && (now - prevMs) < 20000) return false;
    vfCcTakedownLog[key] = now;

    st.takedown = (st.takedown | 0) + 1;
    const neu = vfCcPruefeFreischaltungen(st, 'takedown');
    vfCcSpeichern();

    if (neu.length) {
      vfOwFanfareTon();
      vfOwToast(vfOwT('Freigeschaltet') + ': ' + neu.map((b) => b.name).join(', ') + '!');
    } else {
      vfOwTakedownTon();
      vfOwToast(vfOwT('NPC abgedrängt!') + ' (' + Math.min(st.takedown, 3) + '/3)');
    }
    vfOwChalHudAktualisieren();
    return true;
  }

  function vfCcTestReset() {
    vfCcState = vfCcStateLeer();
    vfCcTakedownLog = {};
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.removeItem(VF_CC_FREISCHALT_STORE);
      }
      if (typeof vfLsUngueltig === 'function') vfLsUngueltig(VF_CC_FREISCHALT_STORE);
    } catch (e) { /* egal */ }
    for (let i = 0; i < vfOwChalSt.blitzer.length; i++) {
      vfOwChalSt.blitzer[i].triggered = false;
      vfOwChalSt.blitzer[i].cooldown = 0;
      vfOwChalSt.blitzer[i].flashT = 0;
    }
    for (let i = 0; i < vfOwChalSt.kisten.length; i++) {
      vfOwChalSt.kisten[i].smashed = false;
    }
    vfOwChalSt.splinters.length = 0;
    vfOwChalSt.blitzerDynDirty = true;
    vfOwChalHudAktualisieren();
  }

  function vfCcTestFreischalten(autoId) {
    const st = vfCcStateHolen();
    if (autoId === 'alle' || autoId === 'all') {
      for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) st.frei[VF_CC_ALLE_IDS[i]] = true;
      vfCcSpeichern();
      vfOwChalHudAktualisieren();
      return true;
    }
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return false;
    st.frei[autoId] = true;
    vfCcSpeichern();
    vfOwChalHudAktualisieren();
    return true;
  }

  // =========================================================================
  // 1. DATEN-AUFBEREITUNG, BRUECKEN-RAUMGITTER & ASYNC LOADER
  // =========================================================================

  function vfOwBrueckenIndexBauen(D) {
    const N = VF_OW_BRIDGE_CELLS;
    const grid = new Array(N * N);
    const segs = [];
    const seenIds = {};

    const addSpan = (pts, width, kind, id) => {
      if (!Array.isArray(pts) || pts.length < 2) return;
      const hw = ((Number.isFinite(width) && width > 1 ? width : 11.0) * 0.5) + 0.55;
      const hw2 = hw * hw;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (!a || !b) continue;
        const ax = +a[0], ay = +a[1], az = +a[2];
        const bx = +b[0], by = +b[1], bz = +b[2];
        const dx = bx - ax, dy = by - ay, dz = bz - az;
        const lenXZ2 = dx * dx + dz * dz;
        if (lenXZ2 < 1e-4) continue;
        const lenXZ = Math.sqrt(lenXZ2);
        const len3 = Math.sqrt(lenXZ2 + dy * dy);
        // Exakte Deck-Normale: Rechtsvektor R = (-dz/lenXZ, 0, dx/lenXZ), Tangente T = (dx, dy, dz)/len3
        // N = normalize(cross(R, T)) mit ny > 0
        const rx = -dz / lenXZ, rz = dx / lenXZ;
        const tx = dx / len3, ty = dy / len3, tz = dz / len3;
        let nx = -rz * ty;
        let ny = rz * tx - rx * tz;
        let nz = rx * ty;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        const segIdx = segs.length;
        segs.push({
          id: id || '',
          kind: kind || 'viaduct',
          ax, ay, az,
          bx, by, bz,
          dx, dy, dz,
          lenXZ2,
          invLenXZ2: 1 / lenXZ2,
          hw, hw2,
          nx, ny, nz,
        });

        const minX = Math.min(ax, bx) - hw, maxX = Math.max(ax, bx) + hw;
        const minZ = Math.min(az, bz) - hw, maxZ = Math.max(az, bz) + hw;
        const cellM = VF_OW_SIZE_M / N;
        const cx0 = vfOwClamp(Math.floor((minX + VF_OW_HALF_M) / cellM), 0, N - 1);
        const cx1 = vfOwClamp(Math.floor((maxX + VF_OW_HALF_M) / cellM), 0, N - 1);
        const cz0 = vfOwClamp(Math.floor((minZ + VF_OW_HALF_M) / cellM), 0, N - 1);
        const cz1 = vfOwClamp(Math.floor((maxZ + VF_OW_HALF_M) / cellM), 0, N - 1);
        for (let cz = cz0; cz <= cz1; cz++) {
          for (let cx = cx0; cx <= cx1; cx++) {
            const ci = cz * N + cx;
            if (!grid[ci]) grid[ci] = [segIdx];
            else grid[ci].push(segIdx);
          }
        }
      }
    };

    const bridges = Array.isArray(D.bridges) ? D.bridges : [];
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (!br) continue;
      if (br.id) seenIds[br.id] = true;
      addSpan(br.pts, br.width, br.kind, br.id);
    }
    const roads = Array.isArray(D.roads) ? D.roads : [];
    for (let i = 0; i < roads.length; i++) {
      const rd = roads[i];
      if (!rd || !rd.bridge) continue;
      if (rd.id && seenIds[rd.id]) continue;
      addSpan(rd.pts, rd.width, rd.kind, rd.id);
    }

    D.bridgeSegs = segs;
    D.bridgeGrid = grid;
  }

  function vfOwRettungsPunkteBauen(D) {
    const pts = [];
    const hubs = Array.isArray(D.hubs) ? D.hubs : [];
    for (let i = 0; i < hubs.length; i++) {
      const hb = hubs[i];
      if (hb && Number.isFinite(hb.x) && Number.isFinite(hb.z)) {
        pts.push({ x: +hb.x, z: +hb.z, h: Number.isFinite(hb.h) ? +hb.h : 0 });
      }
    }
    const roads = Array.isArray(D.roads) ? D.roads : [];
    for (let r = 0; r < roads.length; r++) {
      const rd = roads[r];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      let acc = 0;
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const a = rd.pts[i], b = rd.pts[i + 1];
        if (!a || !b) continue;
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz);
        if (segL < 0.1) continue;
        const hDeg = Math.atan2(dx, -dz) * 180 / Math.PI;
        if (acc <= 0 || i === 0) {
          const yM = Number.isFinite(a[1]) ? a[1] : vfOwTerrainHeightM(D, a[0], a[2]);
          if (yM >= 0.45 || rd.bridge) pts.push({ x: +a[0], z: +a[2], h: hDeg });
          acc = 28;
        }
        acc -= segL;
      }
    }
    if (!pts.length) pts.push({ x: 0, z: 0, h: 0 });
    D.rescuePts = pts;
  }

  function vfOwSzeneKachelnParsen(szeneIndex) {
    const N = VF_OW_SZENE_GRID;
    const tileM = VF_OW_SIZE_M / N;
    const s = VF_OW_MASSSTAB;
    const tiles = [];
    const byKey = {};

    if (szeneIndex) {
      const list = Array.isArray(szeneIndex) ? szeneIndex
        : (Array.isArray(szeneIndex.chunks) ? szeneIndex.chunks
          : (Array.isArray(szeneIndex.tiles) ? szeneIndex.tiles : null));
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!item) continue;
          const tx = (item.tx !== undefined ? item.tx : item.x) | 0;
          const tz = (item.tz !== undefined ? item.tz : item.z) | 0;
          if (tx >= 0 && tx < N && tz >= 0 && tz < N) byKey[tx + '_' + tz] = item;
        }
      } else if (typeof szeneIndex === 'object') {
        const map = (szeneIndex.chunks && typeof szeneIndex.chunks === 'object') ? szeneIndex.chunks
          : ((szeneIndex.tiles && typeof szeneIndex.tiles === 'object') ? szeneIndex.tiles : szeneIndex);
        const keys = Object.keys(map);
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          const m = /^(?:c_)?(\d+)_(\d+)$/.exec(k);
          if (m) {
            const tx = m[1] | 0, tz = m[2] | 0;
            if (tx >= 0 && tx < N && tz >= 0 && tz < N) {
              const v = map[k];
              byKey[tx + '_' + tz] = typeof v === 'string' ? { tx, tz, file: v } : Object.assign({ tx, tz }, v);
            }
          }
        }
      }
    }

    const hatIndex = !!(szeneIndex && Object.keys(byKey).length > 0);
    for (let tz = 0; tz < N; tz++) {
      for (let tx = 0; tx < N; tx++) {
        const k = tx + '_' + tz;
        const meta = byKey[k] || null;
        if (hatIndex && !meta) continue;
        if (meta && meta.verts === 0) continue;
        if (meta && meta.bytes === 0) continue;
        let file = (meta && (meta.file || meta.path || meta.url)) || ('szene_chunks/c_' + tx + '_' + tz + '.bin');
        if (file.indexOf('://') < 0 && file.indexOf(VF_OW_PFAD) !== 0 && file[0] !== '/') {
          file = VF_OW_PFAD + file.replace(/^\.\//, '');
        }
        const x0 = (-VF_OW_HALF_M + tx * tileM) * s;
        const z0 = (-VF_OW_HALF_M + tz * tileM) * s;
        const x1 = x0 + tileM * s;
        const z1 = z0 + tileM * s;
        const box = (meta && Array.isArray(meta.box) && meta.box.length === 6)
          ? meta.box.slice()
          : [x0 - 20, -40 * s, z0 - 20, x1 + 20, 340 * s, z1 + 20];
        tiles.push({ tx, tz, key: k, file, box });
      }
    }
    return tiles;
  }

  function vfOwBaeumeParsen(treesBuf) {
    const raw = vfOwReadI16LE(treesBuf);
    const n = (raw.length / 4) | 0;
    if (n <= 0) return { count: 0, mx: new Float32Array(0), yM: new Float32Array(0), mz: new Float32Array(0), kind: new Uint8Array(0), scale: new Float32Array(0) };
    let minSb = 255, maxSb = 0;
    for (let i = 0; i < n; i++) {
      const sb = raw[i * 4 + 3] & 0xFF;
      if (sb < minSb) minSb = sb;
      if (sb > maxSb) maxSb = sb;
    }
    const normByteMode = (maxSb > 195 && minSb < 40);
    const mx = new Float32Array(n);
    const yM = new Float32Array(n);
    const mz = new Float32Array(n);
    const kind = new Uint8Array(n);
    const scale = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      mx[i] = raw[o] * 0.25;
      yM[i] = raw[o + 1] * 0.05;
      mz[i] = raw[o + 2] * 0.25;
      const packed = raw[o + 3] & 0xFFFF;
      kind[i] = ((packed >>> 8) & 0xFF) % 5;
      const sb = packed & 0xFF;
      scale[i] = normByteMode
        ? (0.65 + (sb / 255) * 0.85)
        : vfOwClamp((sb || 100) / 100, 0.55, 1.85);
    }
    return { count: n, mx, yM, mz, kind, scale };
  }

  function vfOwDatenAufbereiten(terrainBuf, surfaceBuf, roadsJson, treesBuf, szeneIndex) {
    const G = VF_OW_GRID;
    const total = G * G;
    const u16 = vfOwReadU16LE(terrainBuf);
    const heightM = new Float32Array(total);
    const scaleH = 340.0 / 65535.0;
    for (let i = 0; i < total; i++) {
      const v = i < u16.length ? u16[i] : 5782; // ~0.0 m Fallback
      heightM[i] = -30.0 + v * scaleH;
    }

    let surface;
    if (surfaceBuf && ArrayBuffer.isView(surfaceBuf) && surfaceBuf.byteLength >= total) {
      surface = new Uint8Array(surfaceBuf.buffer, surfaceBuf.byteOffset || 0, total);
    } else if (surfaceBuf && surfaceBuf.byteLength >= total) {
      surface = new Uint8Array(surfaceBuf, 0, total);
    } else {
      surface = new Uint8Array(total);
      surface.fill(1);
    }

    const rj = roadsJson && typeof roadsJson === 'object' ? roadsJson : {};
    const D = {
      G,
      stepM: VF_OW_STEP_M,
      heightM,
      surface,
      meta: rj.meta || {},
      hubs: Array.isArray(rj.hubs) ? rj.hubs : [],
      zones: Array.isArray(rj.zones) ? rj.zones : [],
      sectors: Array.isArray(rj.sectors) ? rj.sectors : [],
      roads: Array.isArray(rj.roads) ? rj.roads : [],
      bridges: Array.isArray(rj.bridges) ? rj.bridges : [],
      tunnels: Array.isArray(rj.tunnels) ? rj.tunnels : [],
      trafficLanes: Array.isArray(rj.trafficLanes) ? rj.trafficLanes : [],
      trees: vfOwBaeumeParsen(treesBuf),
      szeneTiles: vfOwSzeneKachelnParsen(szeneIndex),
      bridgeSegs: [],
      bridgeGrid: null,
      rescuePts: [],
    };
    vfOwBrueckenIndexBauen(D);
    vfOwRettungsPunkteBauen(D);
    vfOwChallengesBauen(D);
    vfOwHeroInit(D);
    return D;
  }

  function vfOwDatenSetzen(D) {
    vfOwDaten = D || null;
    if (D && !D.bridgeGrid) vfOwBrueckenIndexBauen(D);
    if (D && (!D.rescuePts || !D.rescuePts.length)) vfOwRettungsPunkteBauen(D);
    if (D) {
      vfOwChallengesBauen(D);
      vfOwHeroInit(D);
    }
    return vfOwDaten;
  }

  function vfOwStreckenDaten(D) {
    const data = D || vfOwDaten;
    const s = VF_OW_MASSSTAB;
    const roads = (data && Array.isArray(data.roads)) ? data.roads : [];
    const hubs = (data && Array.isArray(data.hubs)) ? data.hubs : [];

    // Haupt-Autostrada-Schleife (oder laengste geschlossene Asphaltstrasse) als VF_FREIE-Referenzlinie
    let bestRoad = null;
    let bestScore = -1;
    for (let i = 0; i < roads.length; i++) {
      const rd = roads[i];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 4) continue;
      let len = 0;
      for (let j = 1; j < rd.pts.length; j++) {
        len += Math.hypot(rd.pts[j][0] - rd.pts[j - 1][0], rd.pts[j][2] - rd.pts[j - 1][2]);
      }
      const isHw = rd.kind === 'highway' || rd.markings === 'highway4' || (rd.name && /autostrada/i.test(rd.name));
      const score = len * (rd.closed ? 2.2 : 1.0) * (isHw ? 2.5 : 1.0);
      if (score > bestScore) { bestScore = score; bestRoad = rd; }
    }

    let rawPts = [];
    if (bestRoad && bestRoad.pts.length >= 4) {
      rawPts = bestRoad.pts.map((q) => [q[0], q[2]]);
    } else {
      // Fallback-Referenzring falls roads.json leer ist
      const nFb = 64;
      for (let i = 0; i < nFb; i++) {
        const a = (i / nFb) * Math.PI * 2;
        rawPts.push([Math.cos(a) * 620, Math.sin(a) * 480]);
      }
    }

    // Schleife so rotieren, dass Startpunkt moeglichst nahe Hub M1 liegt
    if (hubs.length > 0 && rawPts.length > 2) {
      const h0 = hubs[0];
      let bestI = 0, bestD2 = Infinity;
      for (let i = 0; i < rawPts.length; i++) {
        const dx = rawPts[i][0] - h0.x, dz = rawPts[i][1] - h0.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestI = i; }
      }
      if (bestI > 0) rawPts = rawPts.slice(bestI).concat(rawPts.slice(0, bestI));
    }

    const nSeg = rawPts.length;
    const tiles = [{ type: typeof TILE_TYPE !== 'undefined' ? TILE_TYPE.START : 0, frei: true }];
    for (let k = 1; k < 10; k++) {
      tiles.push({ type: typeof TILE_TYPE !== 'undefined' ? TILE_TYPE.STRAIGHT : 1, frei: true });
    }
    const pts = [];
    for (let i = 0; i < nSeg; i++) {
      const cur = rawPts[i];
      const next = rawPts[(i + 1) % nSeg];
      const prev = rawPts[(i - 1 + nSeg) % nSeg];
      const heading = Math.atan2(next[0] - prev[0], -(next[1] - prev[1])) * 180 / Math.PI;
      const tile = Math.min(9, Math.floor((i / nSeg) * 10));
      pts.push({ x: cur[0] * s, y: cur[1] * s, z: 0, tile, heading });
    }
    if (pts.length > 0) {
      pts.push({ x: pts[0].x, y: pts[0].y, z: 0, tile: 9, heading: pts[0].heading });
    }

    // v2.2.0: 11.528 Mittelmeer-/Alpen-Baeume an OmegaSim Fotobaum-/3D-Raumbaum-Engine (60r-ultra-natur.js) uebergeben
    let baeumeOrte = null;
    if (data && data.trees && data.trees.count > 0) {
      const tr = data.trees;
      const baseH = [11.5, 13.0, 7.2, 13.8, 10.2]; // Pinie, Zypresse, Olive, Fichte, Kueste (m)
      baeumeOrte = new Array(tr.count);
      for (let i = 0; i < tr.count; i++) {
        const k = tr.kind[i] | 0;
        const hW = (baseH[k % 5] || 11.0) * (tr.scale[i] || 1.0) * s;
        baeumeOrte[i] = [tr.mx[i] * s, tr.mz[i] * s, hW, k];
      }
    }

    return {
      name: 'Costa Corsa (Open World)',
      tiles,
      pts,
      seite: 1,
      halb: 6.2 * s,
      gitter: null,
      szene: '',
      himmel: 'baeume',
      fern: 11000,
      nebel: 3.4,
      baeume: baeumeOrte ? 'osm' : 'aus',
      baumMax: baeumeOrte ? Math.max(12000, baeumeOrte.length) : 0,
      baeumeOrte,
      keineBoxMauer: true,
      ohneLinien: true,
      massstab: VF_OW_MASSSTAB,
      offen: true,
      openWorld: true,
      echt: null,
      owDaten: data || null,
    };
  }

  function vfOwLaden() {
    if (vfOwDaten) return Promise.resolve(vfOwStreckenDaten(vfOwDaten));
    if (vfOwLadePromise) return vfOwLadePromise;

    const opt = { cache: 'no-cache' };
    const fetchBin = (url, required) => fetch(url, opt).then((r) => {
      if (!r.ok) {
        if (required) throw new Error(url + ' ' + r.status);
        return null;
      }
      return r.arrayBuffer();
    }).catch((err) => {
      if (required) throw err;
      return null;
    });
    const fetchJson = (url, required) => fetch(url, opt).then((r) => {
      if (!r.ok) {
        if (required) throw new Error(url + ' ' + r.status);
        return null;
      }
      return r.json();
    }).catch((err) => {
      if (required) throw err;
      return null;
    });

    vfOwLadePromise = Promise.all([
      fetchBin(VF_OW_PFAD + 'terrain.bin', true),
      fetchBin(VF_OW_PFAD + 'surface.bin', true),
      fetchJson(VF_OW_PFAD + 'roads.json', true),
      fetchBin(VF_OW_PFAD + 'trees.bin', false),
      fetchJson(VF_OW_PFAD + 'szene_index.json', false),
    ]).then((res) => {
      vfOwDaten = vfOwDatenAufbereiten(res[0], res[1], res[2], res[3], res[4]);
      if (typeof vfVerkehrInit === 'function' && vfOwDaten.trafficLanes) {
        try { vfVerkehrInit(vfOwDaten, vfOwBoden); } catch (e) { /* Verkehr optional */ }
      }
      return vfOwStreckenDaten(vfOwDaten);
    }).catch((err) => {
      vfOwLadePromise = null;
      throw err;
    });

    return vfOwLadePromise;
  }

  // Kartografische Vorschau-SVG fuer Streckenauswahl-Kachel (Fallback ohne vorschau-costa_corsa.webp)
  function vfOwVorschauSvg() {
    return '<svg class="tp-karte vf-ow-karte" viewBox="0 0 160 90" aria-hidden="true" focusable="false">'
      + '<defs>'
      + '<linearGradient id="owSea" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0b3b64"/><stop offset="55%" stop-color="#146d8c"/><stop offset="100%" stop-color="#22a6b3"/></linearGradient>'
      + '<linearGradient id="owLand" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8b8b7a"/><stop offset="40%" stop-color="#5d7748"/><stop offset="100%" stop-color="#b29a68"/></linearGradient>'
      + '</defs>'
      + '<rect x="0" y="0" width="160" height="90" rx="6" fill="url(#owSea)"/>'
      + '<path d="M12,68 Q22,36 42,20 Q68,8 106,12 Q138,16 149,40 Q154,62 134,74 Q112,80 94,64 Q78,52 62,68 Q40,82 18,76 Z" fill="#dfc48a" opacity="0.72"/>'
      + '<path d="M16,65 Q26,38 45,23 Q70,11 104,15 Q134,19 145,41 Q148,59 131,70 Q112,75 94,60 Q78,48 61,64 Q42,77 21,72 Z" fill="url(#owLand)"/>'
      + '<path d="M46,24 Q74,14 106,19 Q124,25 112,35 Q84,38 56,34 Z" fill="#b4b0a4" opacity="0.78"/>'
      + '<path d="M28,62 C26,42 46,26 76,22 C110,18 136,30 138,50 C140,66 116,71 96,57 C78,45 58,72 34,68 Z" fill="none" stroke="#1e293b" stroke-width="3.6" stroke-linejoin="round"/>'
      + '<path d="M28,62 C26,42 46,26 76,22 C110,18 136,30 138,50 C140,66 116,71 96,57 C78,45 58,72 34,68 Z" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-linejoin="round"/>'
      + '<path d="M56,28 L66,22 L58,18 L74,15 L92,21 L108,28" fill="none" stroke="#f8fafc" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<line x1="60" y1="64" x2="96" y2="57" stroke="#e2e8f0" stroke-width="2.0" stroke-dasharray="3 1.5"/>'
      + '<circle cx="34" cy="64" r="2.2" fill="#38bdf8" stroke="#0f172a" stroke-width="0.7"/>'
      + '<circle cx="75" cy="18" r="2.2" fill="#fbbf24" stroke="#0f172a" stroke-width="0.7"/>'
      + '<circle cx="132" cy="48" r="2.2" fill="#fbbf24" stroke="#0f172a" stroke-width="0.7"/>'
      + '<circle cx="112" cy="67" r="2.2" fill="#34d399" stroke="#0f172a" stroke-width="0.7"/>'
      + '<circle cx="52" cy="46" r="2.2" fill="#f97316" stroke="#0f172a" stroke-width="0.7"/>'
      + '<circle cx="104" cy="36" r="2.2" fill="#e2e8f0" stroke="#0f172a" stroke-width="0.7"/>'
      + '</svg>';
  }

  // =========================================================================
  // 2. EXAKTE BODEN-, BRUECKENDECK- & 12-BELAG-PHYSIK-API
  // =========================================================================

  function vfOwTerrainHeightM(D, mx, mz) {
    const G = D.G, H = D.heightM;
    const gx = vfOwClamp((mx + VF_OW_HALF_M) / D.stepM, 0, G - 1.0001);
    const gz = vfOwClamp((mz + VF_OW_HALF_M) / D.stepM, 0, G - 1.0001);
    const ix = gx | 0, iz = gz | 0;
    const fx = gx - ix, fz = gz - iz;
    const i00 = iz * G + ix;
    const h0 = H[i00] + (H[i00 + 1] - H[i00]) * fx;
    const h1 = H[i00 + G] + (H[i00 + G + 1] - H[i00 + G]) * fx;
    return h0 + (h1 - h0) * fz;
  }

  function vfOwBrueckePruefen(D, mx, mz, terrYM, refYM) {
    const grid = D.bridgeGrid;
    if (!grid || !D.bridgeSegs || !D.bridgeSegs.length) return null;
    const N = VF_OW_BRIDGE_CELLS;
    const rxB = (mx + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    const rzB = (mz + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    if (rxB < 0 || rxB >= N || rzB < 0 || rzB >= N) return null;
    const list = grid[(rzB | 0) * N + (rxB | 0)];
    if (!list) return null;

    const segs = D.bridgeSegs;
    const hasRef = (refYM !== undefined && Number.isFinite(refYM));
    let best = null;
    let bestY = -1e9;
    for (let i = 0; i < list.length; i++) {
      const seg = segs[list[i]];
      let tProj = ((mx - seg.ax) * seg.dx + (mz - seg.az) * seg.dz) * seg.invLenXZ2;
      if (tProj < 0) tProj = 0;
      else if (tProj > 1) tProj = 1;
      const ddx = mx - (seg.ax + seg.dx * tProj);
      const ddz = mz - (seg.az + seg.dz * tProj);
      if (ddx * ddx + ddz * ddz > seg.hw2) continue;

      const deckYM = seg.ay + seg.dy * tProj;
      if (deckYM < terrYM - 0.35) continue;
      // Unter einem hohen Viadukt auf trockenem Boden fahrendes Fahrzeug bleibt unten
      if (hasRef && terrYM >= 0.15 && refYM < deckYM - 2.4) continue;
      if (deckYM > bestY) {
        bestY = deckYM;
        best = { zM: deckYM, nx: seg.nx, ny: seg.ny, nz: seg.nz };
      }
    }
    return best;
  }

  function vfOwBoden(xW, zW, refYM) {
    const s = VF_OW_MASSSTAB;
    const D = vfOwDaten;
    if (!D || !D.heightM) {
      const bel0 = VF_OW_BELAEGE[10];
      return {
        z: 0, zM: 0, h: 0,
        nx: 0, ny: 1, nz: 0,
        mat: 10,
        grip: bel0.grip, drag: bel0.drag, rough: bel0.rough,
        onRoad: true, onBridge: false, inWater: false,
        isMx: false, isSand: false, isGravel: false, isCobble: false,
        isWhoop: false, isBerm: false, isLip: false, isLanding: false,
        rut: 0, rutStrength: 0, rutDirX: 0, rutDirZ: 0,
        scaleMx: s, source: 'ow',
      };
    }

    const mx = (Number.isFinite(xW) ? xW : 0) * VF_OW_INV_MASSSTAB;
    const mz = (Number.isFinite(zW) ? zW : 0) * VF_OW_INV_MASSSTAB;
    const G = D.G;
    const maxG = G - 1.0001;
    let gx = (mx + VF_OW_HALF_M) * VF_OW_INV_STEP_M;
    let gz = (mz + VF_OW_HALF_M) * VF_OW_INV_STEP_M;
    if (gx < 0) gx = 0; else if (gx > maxG) gx = maxG;
    if (gz < 0) gz = 0; else if (gz > maxG) gz = maxG;
    const ix = gx | 0, iz = gz | 0;
    const fx = gx - ix, fz = gz - iz;
    const omfx = 1 - fx, omfz = 1 - fz;
    const H = D.heightM;
    const i00 = iz * G + ix, i10 = i00 + 1, i01 = i00 + G, i11 = i01 + 1;
    const h00 = H[i00], h10 = H[i10], h01 = H[i01], h11 = H[i11];
    let zM = (h00 + (h10 - h00) * fx) * omfz + (h01 + (h11 - h01) * fx) * fz;

    // Finite-Differenzen-Flaechennormale (sqrt statt variadic Math.hypot -> 3-4x schneller!)
    const dhdx = ((h10 - h00) * omfz + (h11 - h01) * fz) * VF_OW_INV_STEP_M;
    const dhdz = ((h01 - h00) * omfx + (h11 - h10) * fx) * VF_OW_INV_STEP_M;
    const invL = 1 / Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);
    let nx = -dhdx * invL, ny = invL, nz = -dhdz * invL;

    const mi = (fz > 0.5 ? iz + 1 : iz) * G + (fx > 0.5 ? ix + 1 : ix);
    let mat = D.surface[mi] | 0;
    if (mat < 0 || mat > 11) mat = 1;

    let onBridge = false;
    const bGrid = D.bridgeGrid;
    if (bGrid) {
      const rxB = (mx + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
      const rzB = (mz + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
      if (rxB >= 0 && rxB < VF_OW_BRIDGE_CELLS && rzB >= 0 && rzB < VF_OW_BRIDGE_CELLS && bGrid[(rzB | 0) * VF_OW_BRIDGE_CELLS + (rxB | 0)]) {
        const br = vfOwBrueckePruefen(D, mx, mz, zM, refYM);
        if (br) {
          zM = br.zM;
          nx = br.nx; ny = br.ny; nz = br.nz;
          mat = 11;
          onBridge = true;
        }
      }
    }

    const bel = VF_OW_BELAEGE[mat] || VF_OW_BELAEGE[1];
    const onRoad = onBridge || mat >= 8;
    const inWater = !onBridge && (mat === 0 || zM < -0.15);

    return {
      z: zM * s,
      zM,
      h: zM,
      nx, ny, nz,
      mat,
      grip: bel.grip,
      drag: bel.drag,
      rough: bel.rough,
      onRoad,
      onBridge,
      inWater,
      isMx: mat === 5,
      isSand: mat === 4,
      isGravel: mat === 7,
      isCobble: mat === 8,
      isWhoop: false,
      isBerm: false,
      isLip: false,
      isLanding: false,
      rut: 0,
      rutStrength: 0,
      rutDirX: 0,
      rutDirZ: 0,
      scaleMx: s,
      source: 'ow',
    };
  }

  // OmegaSim-Standard { z, p, r } (Hoehe + Laengs-/Querneigung ueber Radstand)
  function vfOwHz(xW, zW, hDeg, refYM) {
    const rad = (hDeg || 0) * Math.PI / 180;
    const fx = Math.sin(rad), fz = -Math.cos(rad);
    const rx = Math.cos(rad), rz = Math.sin(rad);
    const dL = 1.45 * VF_OW_MASSSTAB;
    const dW = 0.75 * VF_OW_MASSSTAB;
    const bC = vfOwBoden(xW, zW, refYM);
    const useRef = bC.onBridge ? bC.zM : refYM;
    const bF  = vfOwBoden(xW + fx * dL, zW + fz * dL, useRef);
    const bR  = vfOwBoden(xW - fx * dL, zW - fz * dL, useRef);
    const bRt = vfOwBoden(xW + rx * dW, zW + rz * dW, useRef);
    const bLt = vfOwBoden(xW - rx * dW, zW - rz * dW, useRef);

    // Schutz vor Phantom-Kippen am aeussersten Brueckenrand
    let p, roll;
    if (bC.onBridge && ((!bF.onBridge && Math.abs(bF.zM - bC.zM) > 1.5) || (!bR.onBridge && Math.abs(bR.zM - bC.zM) > 1.5))) {
      p = Math.atan2(-(bC.nx * fx + bC.nz * fz), Math.max(bC.ny, 0.1));
    } else {
      p = Math.atan2(bF.z - bR.z, 2 * dL);
    }
    if (bC.onBridge && ((!bRt.onBridge && Math.abs(bRt.zM - bC.zM) > 1.5) || (!bLt.onBridge && Math.abs(bLt.zM - bC.zM) > 1.5))) {
      roll = Math.atan2(-(bC.nx * rx + bC.nz * rz), Math.max(bC.ny, 0.1));
    } else {
      roll = Math.atan2(bRt.z - bLt.z, 2 * dW);
    }
    return { z: bC.z, p, r: roll };
  }

  function vfOwBelag(xW, zW) {
    const b = vfOwBoden(xW, zW);
    return VF_OW_BELAEGE[b.mat] || VF_OW_BELAEGE[1];
  }

  function vfOwZonenInfo(xW, zW) {
    const s = VF_OW_MASSSTAB;
    const mx = (Number.isFinite(xW) ? xW : 0) / s;
    const mz = (Number.isFinite(zW) ? zW : 0) / s;
    const D = vfOwDaten;
    const b = vfOwBoden(xW, zW);
    const bel = VF_OW_BELAEGE[b.mat] || VF_OW_BELAEGE[1];

    let bestZone = null;
    if (D && Array.isArray(D.zones) && D.zones.length > 0) {
      let bestNorm = Infinity;
      let fallbackZone = null, fallbackD2 = Infinity;
      for (let i = 0; i < D.zones.length; i++) {
        const zn = D.zones[i];
        if (!zn) continue;
        const dx = mx - (zn.x || 0), dz = mz - (zn.z || 0);
        const d2 = dx * dx + dz * dz;
        const r = zn.r > 1 ? zn.r : 320;
        if (d2 <= r * r) {
          const norm = d2 / (r * r);
          if (norm < bestNorm) { bestNorm = norm; bestZone = zn; }
        }
        if (d2 < fallbackD2) { fallbackD2 = d2; fallbackZone = zn; }
      }
      if (!bestZone) bestZone = fallbackZone;
    } else if (D && Array.isArray(D.hubs) && D.hubs.length > 0) {
      let bestD2 = Infinity;
      for (let i = 0; i < D.hubs.length; i++) {
        const hb = D.hubs[i];
        const dx = mx - (hb.x || 0), dz = mz - (hb.z || 0);
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestZone = { id: hb.id || 'costa', name: hb.name || 'Costa Corsa' }; }
      }
    }

    return {
      id: (bestZone && bestZone.id) || 'costa_corsa',
      name: (bestZone && bestZone.name) || 'Costa Corsa',
      mx, mz,
      heightM: b.zM,
      mat: b.mat,
      matName: bel.name,
      onRoad: b.onRoad,
      onBridge: b.onBridge,
    };
  }

  function vfOwNaechsterRettungspunkt(mx, mz) {
    const D = vfOwDaten;
    const pts = (D && D.rescuePts && D.rescuePts.length) ? D.rescuePts : [{ x: 0, z: 0, h: 0 }];
    let best = pts[0], bestD2 = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const dx = p.x - mx, dz = p.z - mz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = p; }
    }
    return best;
  }

  function vfOwFahrzeugAnhalten() {
    if (typeof VF === 'undefined' || !VF) return;
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.state) {
      physEngine.state.speedKmh = 0;
      if (physEngine.state.gear > 1) physEngine.state.gear = 1;
    }
    VF.abseits = false;
    VF.abseitsSeit = 0;
    VF.dyn = { vy: 0, r: 0 };
    VF.dp = null;
    VF.handbremse = false;
    VF.feder = null;
    VF.haubeAx = 0;
    VF.vxW = 0;
    VF.vyW = 0;
    if (VF.lp && typeof vfLpStand === 'function') vfLpStand(VF.lp);
    if (VF.moto) {
      if (typeof vfMotoResetState === 'function') {
        vfMotoResetState(VF.moto);
      } else {
        VF.moto.airborne = false; VF.moto.airZ = 0; VF.moto.vz = 0;
        VF.moto.vx = 0; VF.moto.vy = 0; VF.moto.groundZInit = false;
        VF.moto.q = [1, 0, 0, 0]; VF.moto.omega = [0, 0, 0];
        VF.moto.cgZ = null; VF.moto._rbInit = false;
      }
    }
  }

  // Kuesten-Tiefwasser-Rettung & weiche Aussenrand-Rueckfuehrung (+-1940 m, kein harter Wand-Crash!)
  function vfOwWasserGrenze(dt) {
    if (!vfOwAktiv() || typeof VF === 'undefined' || !VF || !VF.aktiv) return;
    const dts = vfOwClamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    if (vfOwRescueCooldown > 0) vfOwRescueCooldown = Math.max(0, vfOwRescueCooldown - dts);

    // Hubschrauber und Flugzeuge duerfen frei ueber das Mittelmeer fliegen
    if (VF.hubschrauber || VF.flieger) return;

    const s = VF_OW_MASSSTAB;
    const mx = VF.x / s;
    const mz = VF.y / s;

    // 1. Tiefwasser-Rettung (yM < -0.65 m, nicht auf Bruecke/Damm)
    const refYM = VF.moto && VF.moto.airborne && Number.isFinite(VF.moto.cgZ) ? (VF.moto.cgZ / s) : undefined;
    const b = vfOwBoden(VF.x, VF.y, refYM);
    if (!b.onBridge && b.zM < -0.65 && vfOwRescueCooldown <= 0) {
      const rp = vfOwNaechsterRettungspunkt(mx, mz);
      VF.x = rp.x * s;
      VF.y = rp.z * s;
      VF.h = rp.h || 0;
      vfOwFahrzeugAnhalten();
      VF.kam = null;
      VF.kamRel = null;
      vfOwRescueCooldown = 1.8;
      if (typeof showHudToast === 'function') showHudToast(vfOwT('Zurück auf die Küstenstraße'));
      return;
    }

    // 2. Sanfte Kurven-Rueckfuehrung am Kartenrand (+-1940 m, sanfter Beginn ab +-1905 m)
    const maxAbs = Math.max(Math.abs(mx), Math.abs(mz));
    if (maxAbs > 1905) {
      const tEdge = vfOwClamp((maxAbs - 1905) / 35, 0, 1);
      let inX = 0, inZ = 0;
      if (mx > 1905) inX -= (mx - 1905);
      else if (mx < -1905) inX += (-1905 - mx);
      if (mz > 1905) inZ -= (mz - 1905);
      else if (mz < -1905) inZ += (-1905 - mz);
      const inL = Math.hypot(inX, inZ) || 1;
      inX /= inL; inZ /= inL;

      const targetH = Math.atan2(inX, -inZ) * 180 / Math.PI;
      const diffH = vfOwWinkelDiff(VF.h || 0, targetH);
      VF.h = ((VF.h || 0) + diffH * Math.min(1, (1.8 + 4.2 * tEdge) * dts) + 360) % 360;

      // Sanfter seitlicher Rueckschub statt harter Wand
      const pushM = tEdge * tEdge * 14 * dts;
      VF.x = vfOwClamp(VF.x + inX * pushM * s, -1955 * s, 1955 * s);
      VF.y = vfOwClamp(VF.y + inZ * pushM * s, -1955 * s, 1955 * s);
    }
  }

  // =========================================================================
  // 3. ULTRA U3 & TEXTUR-HELFER (100% kompatibel zu 60d7-mx-compound.js)
  // =========================================================================

  function vfOwU3Aktiv(gl) {
    return !!(typeof VF !== 'undefined' && VF && VF.u3
      && !(gl && gl.__mvCompile)
      && typeof vfU3Glsl === 'function'
      && typeof vfU3LichtSetzen === 'function'
      && typeof VF_ROH !== 'undefined');
  }

  function vfOwCollectUniforms(gl, p, fallbackList) {
    const u = {};
    if (typeof gl.getProgramParameter === 'function' && typeof gl.getActiveUniform === 'function' && gl.ACTIVE_UNIFORMS !== undefined) {
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(p, i);
        if (info && info.name) {
          const nm = info.name.replace(/\[0\]$/, '');
          u[nm] = gl.getUniformLocation(p, info.name);
        }
      }
    }
    if (fallbackList) {
      for (let i = 0; i < fallbackList.length; i++) {
        const k = fallbackList[i];
        if (u[k] === undefined) u[k] = gl.getUniformLocation(p, k);
      }
    }
    return u;
  }

  function vfOwU3Setzen(gl, P, auge, sbUnit, withAutos) {
    const u = P.u;
    if (u.auge && auge) gl.uniform3f(u.auge, auge[0], auge[1], auge[2]);
    if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
    const L = vfU3LichtSetzen(gl, u);
    if (sbUnit >= 0 && typeof vfU3KarteBinden === 'function') vfU3KarteBinden(gl, u, sbUnit);
    if (withAutos) {
      const S = VF.schatte, hat = !!(S && VF.schM && !VF.umwPass);
      if (u.schM) {
        if (hat) { for (let i = 0; i < 16; i++) P.schM[i] = VF.schM[i]; gl.uniformMatrix4fv(u.schM, false, P.schM); }
        else gl.uniformMatrix4fv(u.schM, false, VF_EINS);
      }
      if (u.schw) {
        const W = hat && S.weich && !S.weichAus ? S.weich.Z[1].t : null;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, W);
        gl.uniform1i(u.schw, 1);
        if (u.schatt) gl.uniform1f(u.schatt, W ? 1 : 0);
      } else if (u.sch) {
        if (u.schatt) gl.uniform1f(u.schatt, hat ? 1 : 0);
        if (u.schK) gl.uniform2f(u.schK, S ? (2.7 + 8 * (L ? L.k : 0)) / S.size : 0.001, typeof VF_SCHATTEN_BIAS === 'number' ? VF_SCHATTEN_BIAS : 0.002);
        if (u.bildNr) gl.uniform1f(u.bildNr, (VF.taa && VF.taa.an) ? VF.taa.n : 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, S ? S.tex : (typeof vfGl2LeerSchatten === 'function' ? vfGl2LeerSchatten(gl) : null));
        gl.uniform1i(u.sch, 1);
      }
      if (u.auN && typeof vfU3AutosSammeln === 'function') {
        const A = VF.umwPass ? null : vfU3AutosSammeln(auge);
        if (typeof vfU3NahUniform === 'function') vfU3NahUniform(gl, u, A);
        const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
        const igpu = typeof vfU3IstIgpu === 'function' && vfU3IstIgpu(gl);
        const maxM = (!leicht && igpu) ? 4 : (typeof VF_U3_AUTOS !== 'undefined' ? VF_U3_AUTOS.autos : 6);
        const maxN = (!leicht && igpu) ? 6 : (typeof VF_U3_AUTOS !== 'undefined' ? VF_U3_AUTOS.lampen : 12);
        gl.uniform1f(u.auN, A ? Math.min(A.m, maxM) : 0);
        if (u.lN) gl.uniform1f(u.lN, A ? Math.min(A.n, maxN) : 0);
        if (u.lGl) gl.uniform1f(u.lGl, VF.spbListe ? 0 : 1);
        if (A) {
          if (u.au) gl.uniform4fv(u.au, maxM < VF_U3_AUTOS.autos ? A.au.subarray(0, maxM * 4) : A.au);
          if (u.auY) gl.uniform1fv(u.auY, maxM < VF_U3_AUTOS.autos ? A.auY.subarray(0, maxM) : A.auY);
          if (u.auM) {
            const isMoto = !!VF.moto;
            const bA = typeof VF_AUTO !== 'undefined' ? VF_AUTO.B : 1.9;
            const lA = typeof VF_AUTO !== 'undefined' ? VF_AUTO.L : 4.5;
            gl.uniform2f(u.auM, isMoto ? 0.58 : bA * 0.47, isMoto ? 1.55 : lA * 0.48);
          }
          if (A.n && u.lp) {
            gl.uniform4fv(u.lp, maxN < VF_U3_AUTOS.lampen ? A.lp.subarray(0, maxN * 4) : A.lp);
            if (u.lf) gl.uniform4fv(u.lf, maxN < VF_U3_AUTOS.lampen ? A.lf.subarray(0, maxN * 4) : A.lf);
            if (u.lr) gl.uniform4fv(u.lr, maxN < VF_U3_AUTOS.lampen ? A.lr.subarray(0, maxN * 4) : A.lr);
          }
        }
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    return L;
  }

  function vfOwTexAniso(gl, anisoReq) {
    if (anisoReq > 1) {
      const an = gl.getExtension('EXT_texture_filter_anisotropic')
        || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
        || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
      if (an) {
        const maxA = gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
        gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(maxA, anisoReq));
      }
    }
  }

  // Asynchroner PBR-Texturlader mit sofortigem 4x4-Korn-Fallback + Mipmaps + Anisotropie
  function vfOwWebpTexLaden(gl, url, baseRgba, grainAmp, anisoReq, wrapMode) {
    const tex = gl.createTexture();
    const wrap = wrapMode || gl.REPEAT;
    const px = new Uint8Array(4 * 4 * 4);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const o = (y * 4 + x) * 4;
        const j = (vfOwHash2(x + baseRgba[0], y + baseRgba[1]) - 0.5) * (grainAmp || 18);
        px[o]     = vfOwClamp(Math.round(baseRgba[0] + j), 0, 255);
        px[o + 1] = vfOwClamp(Math.round(baseRgba[1] + j * 0.92), 0, 255);
        px[o + 2] = vfOwClamp(Math.round(baseRgba[2] + j * 0.85), 0, 255);
        px[o + 3] = baseRgba[3] !== undefined ? baseRgba[3] : 200;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    if (typeof Image === 'function' && url) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!gl || (gl.isContextLost && gl.isContextLost()) || !gl.isTexture(tex)) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        vfOwTexAniso(gl, anisoReq);
      };
      img.src = url;
    }
    return tex;
  }

  // 256 x 256 Kuesten-Tiefenkarte aus terrain.bin fuer exakten Tuerkis-Gradienten & Kuestenschaum
  function vfOwOceanDepthTexBauen(gl, D) {
    const N = 256;
    const px = new Uint8Array(N * N * 4);
    const G = D.G, H = D.heightM;
    for (let z = 0; z < N; z++) {
      const gz = Math.min(G - 1, Math.round((z / (N - 1)) * (G - 1)));
      for (let x = 0; x < N; x++) {
        const gx = Math.min(G - 1, Math.round((x / (N - 1)) * (G - 1)));
        const yM = H[gz * G + gx];
        // R: lineare Hoehe [-30..+20 m] -> [0..255] (0.0 m = 153)
        const hByte = vfOwClamp(Math.round(((yM + 30.0) / 50.0) * 255), 0, 255);
        // G: Kuestennaehe (1.0 bei yM >= -2 m, weich abfallend bis -16 m)
        const shByte = vfOwClamp(Math.round(vfOwSmooth((yM + 16.0) / 14.5) * 255), 0, 255);
        const o = (z * N + x) * 4;
        px[o] = hByte;
        px[o + 1] = shByte;
        px[o + 2] = yM < 0.05 ? 255 : 0;
        px[o + 3] = 255;
      }
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function vfOwTexturenBauen(gl, D, qual) {
    const aniso = qual ? 8 : 4;
    const T = {
      grass:   vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'grass.webp',   [114, 128, 72, 224], 24, aniso),
      rock:    vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'rock.webp',    [176, 170, 156, 218], 26, aniso),
      sand:    vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'sand.webp',    [214, 192, 146, 206], 18, aniso),
      clay:    vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'clay.webp',    [154, 86, 52, 208], 24, aniso),
      gravel:  vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'gravel.webp',  [174, 166, 148, 222], 26, aniso),
      asphalt: vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'asphalt.webp', [66, 68, 72, 186], 14, aniso),
      cobble:  vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'cobble.webp',  [158, 148, 132, 204], 28, aniso),
      atlas:   vfOwWebpTexLaden(gl, VF_OW_PFAD + 'costa_corsa_atlas.webp', [216, 204, 184, 210], 14, aniso, gl.CLAMP_TO_EDGE),
      depth:   vfOwOceanDepthTexBauen(gl, D),
    };
    gl.bindTexture(gl.TEXTURE_2D, null);
    return T;
  }

  // =========================================================================
  // 4. WEBGL SHADER-PROGRAMME (TERRAIN, OZEAN, STRASSEN, SZENE, WALD)
  // =========================================================================

  // ---- 4A. Multi-Surface PBR + Triplanar-Kalkstein Terrain-Shader ----
  // Vertex-Layout (14 Floats = 56 Byte): p(3), n(3), w1(4: grass,sand,clay,gravel), w2(4: asphalt,rock,forest,elev)
  function vfOwTerrainProg(gl, qual) {
    const useU3 = vfOwU3Aktiv(gl);
    const p = gl.createProgram();

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const hasSch = !leicht || S > 1;
      const extHead = lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec4 w1; attribute vec4 w2;'
        + 'uniform mat4 m;' + (hasSch ? ' uniform mat4 schM;' : '')
        + 'varying vec3 vP; varying vec3 vN; varying vec4 vW1; varying vec4 vW2;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'void main(){'
        + ' gl_Position = m * vec4(p, 1.0);'
        + ' vP = p; vN = n; vW1 = w1; vW2 = w2;'
        + (hasSch ? ' vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5;' : '')
        + ' }';

      const u3Autos = leicht
        ? (typeof vfU3AutosGlslL === 'function' ? vfU3AutosGlslL(S, lod) : 'void autos(vec3 p, inout float ao, inout float so){}')
        : ((typeof vfU3SchattenGlsl === 'function' ? vfU3SchattenGlsl(lod, gl) : 'float autoSchatten(vec3 s){ return 0.0; }')
          + (typeof vfU3AutosGlsl === 'function' ? vfU3AutosGlsl(gl, false) : 'float unterAuto(vec3 p){ return 1.0; } vec3 lDif; vec3 lSpe; void lampen(vec3 p, vec3 N, vec3 V, float nv, float ra, float f0){ lDif = vec3(0.0); lSpe = vec3(0.0); }'));
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const u3Nah = typeof vfU3NahGlsl === 'function' ? vfU3NahGlsl() : 'const float nR = 0.0; float nah2(vec2 p){ return 999.0; }';

      const fs = extHead + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec4 vW1; varying vec4 vW2;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'uniform vec3 auge; uniform float regen;'
        + 'uniform sampler2D uGrass; uniform sampler2D uRock; uniform sampler2D uSand;'
        + 'uniform sampler2D uClay; uniform sampler2D uGravel; uniform sampler2D uAsphalt;'
        + vfU3Glsl(gl) + u3Karte + u3Glanz + u3Nah + u3Autos
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'float owHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
        + 'float owNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
        + ' return mix(mix(owHash(i), owHash(i + vec2(1.0, 0.0)), f.x), mix(owHash(i + vec2(0.0, 1.0)), owHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' float slope = 1.0 - clamp(N.y, 0.0, 1.0);'
        + ' vec2 wUv = vP.xz * 0.056;'
        + ' vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.33) + vec2(0.37, 0.71);'
        + ' float distFade = clamp((w - 55.0) / 360.0, 0.0, 0.65);'
        + ' float mN1 = owNoise(vP.xz * 0.014);'
        + ' float mN2 = owNoise(vP.xz * 0.0038 + 13.7);'
        + ' float gMix = clamp(0.26 + distFade * 0.44 + (mN1 - 0.5) * 0.24, 0.08, 0.78);'
        + ' float wSand = clamp(vW1.y, 0.0, 1.0); float wClay = clamp(vW1.z, 0.0, 1.0);'
        + ' float wGrv = clamp(vW1.w, 0.0, 1.0); float wAsph = clamp(vW2.x, 0.0, 1.0);'
        + ' float wRockV = clamp(vW2.y, 0.0, 1.0); float wFor = clamp(vW2.z, 0.0, 1.0);'
        // 1. Basis: Mediterrane Olivenwiese & Pinienwaldboden
        + ' vec4 g1 = texture2D(uGrass, wUv * 1.15); vec4 g2 = texture2D(uGrass, mUv * 1.05);'
        + ' vec3 medTint = mix(vec3(0.74, 0.88, 0.58), vec3(1.12, 1.04, 0.72), smoothstep(0.20, 0.82, mN2 * 0.65 + mN1 * 0.35));'
        + ' vec3 alb = owLin(mix(g1.rgb, g2.rgb, gMix)) * medTint;'
        + ' if (wFor > 0.02) { alb = mix(alb, alb * vec3(0.56, 0.58, 0.42), wFor * 0.76); }'
        + ' float rough = mix(g1.a, g2.a, gMix); float f0 = 0.032; float grassMask = 1.0 - wFor * 0.35;'
        // 2. Kuestensand & Duenen (mit dunkler feuchter Uferzone nahe y = 0)
        + ' if (wSand > 0.01) {'
        + '   vec4 s1 = texture2D(uSand, wUv * 1.35); vec4 s2 = texture2D(uSand, mUv * 1.25);'
        + '   vec3 sAlb = owLin(mix(s1.rgb, s2.rgb, gMix * 0.7)) * (0.94 + 0.14 * mN2);'
        + '   float shoreWet = 1.0 - smoothstep(-0.3, 3.2, vP.y);'
        + '   sAlb *= (1.0 - shoreWet * 0.36);'
        + '   float sEff = smoothstep(0.04, 0.86, wSand);'
        + '   alb = mix(alb, sAlb, sEff); rough = mix(rough, mix(0.84, 0.36, shoreWet), sEff);'
        + '   grassMask *= (1.0 - sEff);'
        + ' }'
        // 3. Red-Clay MX & Wald-Enduro
        + ' if (wClay > 0.01) {'
        + '   vec4 c1 = texture2D(uClay, wUv * 1.25); vec4 c2 = texture2D(uClay, mUv * 1.15);'
        + '   vec3 cAlb = owLin(mix(c1.rgb, c2.rgb, gMix * 0.65)) * mix(vec3(1.06, 0.94, 0.86), vec3(0.62, 0.56, 0.48), wFor);'
        + '   float cEff = smoothstep(0.04, 0.86, wClay);'
        + '   alb = mix(alb, cAlb, cEff); rough = mix(rough, 0.82, cEff); grassMask *= (1.0 - cEff);'
        + ' }'
        // 4. Schotter-Rallye
        + ' if (wGrv > 0.01) {'
        + '   vec4 r1 = texture2D(uGravel, wUv * 1.45); vec4 r2 = texture2D(uGravel, mUv * 1.35);'
        + '   vec3 rAlb = owLin(mix(r1.rgb, r2.rgb, gMix * 0.65)) * (0.90 + 0.20 * mN1);'
        + '   float rEff = smoothstep(0.04, 0.86, wGrv);'
        + '   alb = mix(alb, rAlb, rEff); rough = mix(rough, 0.88, rEff); grassMask *= (1.0 - rEff);'
        + ' }'
        // 5. Steigungsgetriebener Triplanar-Kalkstein (ny < 0.78 + explizite Fels-Flaechen)
        + ' float slopeRock = smoothstep(0.18, 0.42, slope + (mN1 - 0.5) * 0.08);'
        + ' float rockMask = clamp(max(wRockV, slopeRock * (1.0 - wAsph * 0.85)), 0.0, 1.0);'
        + ' if (rockMask > 0.01) {'
        + '   vec3 tw3 = pow(abs(N), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
        + '   vec2 uvX = vP.zy * 0.036; vec2 uvY = vP.xz * 0.040; vec2 uvZ = vP.xy * 0.036;'
        + '   vec4 rk = texture2D(uRock, uvX) * tw3.x + texture2D(uRock, uvY) * tw3.y + texture2D(uRock, uvZ) * tw3.z;'
        + '   float strata = 0.5 + 0.34 * sin(vP.y * 0.24 + mN2 * 3.2) + 0.16 * sin(vP.y * 0.76 - mN1 * 2.0);'
        + '   vec3 stTint = mix(vec3(0.76, 0.74, 0.70), vec3(1.10, 1.04, 0.94), clamp(strata, 0.0, 1.0));'
        + '   vec3 rkAlb = owLin(rk.rgb) * stTint * (0.86 + 0.26 * mN2);'
        + '   float rkEff = smoothstep(0.05, 0.84, rockMask);'
        + '   alb = mix(alb, rkAlb, rkEff); rough = mix(rough, 0.84, rkEff); grassMask *= (1.0 - rkEff);'
        + ' }'
        // 6. Strassen-Unterbau / Asphalt-Bankett (verhindert gruenes Durchbluten neben Strassenbaendern)
        + ' if (wAsph > 0.01) {'
        + '   vec4 a1 = texture2D(uAsphalt, wUv * 2.0);'
        + '   vec3 aAlb = owLin(a1.rgb) * (0.88 + 0.16 * mN1);'
        + '   float aEff = smoothstep(0.06, 0.82, wAsph);'
        + '   alb = mix(alb, aAlb, aEff); rough = mix(rough, 0.62, aEff); f0 = mix(f0, 0.045, aEff); grassMask *= (1.0 - aEff);'
        + ' }'
        // Hoehen- & Makro-Variation (warme Kueste -> kuehle alpine Gipfel ueber 200 m)
        + ' float altF = clamp(vW2.w, 0.0, 1.0);'
        + ' alb *= mix(vec3(1.03, 1.00, 0.95), vec3(0.92, 0.96, 1.02), altF);'
        + ' alb *= (0.90 + 0.20 * mN2);'
        // Regen-Naesse & Pfuetzen
        + ' float nEff = max(regen, uNassG);'
        + ' alb *= (1.0 - nEff * 0.28);'
        + ' rough = mix(rough, max(0.10, rough * 0.42), nEff * 0.72);'
        + ' float ra = clamp(sqrt(rough * rough + min(w * 0.00035, 0.08)), 0.06, 1.0);'
        // Ultra-Beleuchtung, Wolken, Schattenkarte, Auto-Scheinwerfer & AgX-Ausgabe
        + ' vec3 k = karte(vP, 0.0);'
        + ' float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
        + ' float ao = 1.0, so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nq = nah2(vP.xz);'
        + (leicht
          ? ' if (nq < nR) autos(vP, ao, so); vec3 lDif = vec3(0.0), lSpe = vec3(0.0);'
          : ' if (nq < nR) { ao = unterAuto(vP); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); }'
            + ' lDif = vec3(0.0); lSpe = vec3(0.0); if (nq < 175.0) lampen(vP, N, V, nv, ra, f0);')
        + ' float fl = pow(1.0 - max(dot(N, V), 0.0), 4.0) * grassMask;'
        + ' vec3 gndBnc = vec3(0.032, 0.028, 0.020) * (sonF.g * ao);'
        + ' vec3 di = alb * (sonF * (nl * so) * (0.98 + 0.16 * fl) + himF * ((0.48 + 0.52 * N.y) * k.g * ao) + gndBnc + lDif);'
        + ' float F = fres(f0, nv, ra) * mix(1.0, 0.30, grassMask);'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' vec3 skyRef = mix(horF, himF * 1.15, clamp(Q.y * 1.5, 0.0, 1.0));'
        + ' vec3 sp = skyRef * (F * mix(0.65, 1.0, k.g) * ao * pow(max(1.0 - ra, 0.0), 2.1)) + lSpe;'
        + ' if (nl * so > 0.001) {'
        + '   vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + '   sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(nl, nv, ra), 32.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.65 * grassMask);'
        + ' }'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp, -V, w)), 1.0); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Terrain-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'regen', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr',
        'sbTx', 'sbB', 'sbF', 'sbAn', 'nX', 'nZ', 'nR', 'au', 'auY', 'auN', 'auM', 'lp', 'lf', 'lr', 'lN', 'lGl',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
        'uGrass', 'uRock', 'uSand', 'uClay', 'uGravel', 'uAsphalt',
      ]);
      return {
        p, u, qual: !!qual, u3: true, u3S: S,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        aw1: gl.getAttribLocation(p, 'w1'),
        aw2: gl.getAttribLocation(p, 'w2'),
        pv: new Float32Array(16),
        schM: new Float32Array(16),
      };
    }

    // VR / Nicht-U3 Fallback
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 w1; attribute vec4 w2;'
      + 'uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;' + (qual ? 'uniform mat4 schM;' : '')
      + 'varying vec3 vP; varying vec3 vN; varying vec4 vW1; varying vec4 vW2; varying vec4 vView;'
      + (qual ? 'varying vec4 vsp;' : 'varying float vsd;')
      + 'void main(){'
      + ' gl_Position = m * vec4(p, 1.0);'
      + ' vP = p; vN = n; vW1 = w1; vW2 = w2; vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' float sd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);'
      + (qual ? ' vsp = vec4((schM * vec4(p, 1.0)).xyz * 0.5 + 0.5, sd);' : ' vsd = sd;')
      + ' }';

    const hasHwSch = qual && typeof vfGl2HwSchatten === 'function' && vfGl2HwSchatten(gl);
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec4 vW1; varying vec4 vW2; varying vec4 vView;'
      + (qual ? 'varying vec4 vsp; ' + (hasHwSch ? 'uniform highp sampler2DShadow sch;' : 'uniform sampler2D sch;') + ' uniform float schatt; uniform float bias; uniform float biasPixel;' : 'varying float vsd;')
      + 'uniform sampler2D uGrass; uniform sampler2D uRock; uniform sampler2D uSand;'
      + 'uniform sampler2D uClay; uniform sampler2D uGravel; uniform sampler2D uAsphalt;'
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir; uniform float regen;'
      + (qual ? (hasHwSch ? '' : 'float schTiefe(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }')
        + (typeof vfSchattenWeichGlsl === 'function' ? vfSchattenWeichGlsl(gl) : '') : '')
      + 'float owHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float owNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(owHash(i), owHash(i + vec2(1.0, 0.0)), f.x), mix(owHash(i + vec2(0.0, 1.0)), owHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'void main(){'
      + ' vec3 N = normalize(vN); float slope = 1.0 - clamp(N.y, 0.0, 1.0);'
      + ' vec2 wUv = vP.xz * 0.056; vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.33) + vec2(0.37, 0.71);'
      + ' float mN1 = owNoise(vP.xz * 0.014); float mN2 = owNoise(vP.xz * 0.0038 + 13.7);'
      + ' float gMix = clamp(0.28 + clamp((vView.w - 55.0) / 360.0, 0.0, 0.62) * 0.44 + (mN1 - 0.5) * 0.24, 0.08, 0.78);'
      + ' vec3 alb = mix(texture2D(uGrass, wUv * 1.15).rgb, texture2D(uGrass, mUv * 1.05).rgb, gMix);'
      + ' alb *= mix(vec3(0.82, 0.92, 0.72), vec3(1.10, 1.04, 0.80), mN2);'
      + ' if (vW2.z > 0.02) alb = mix(alb, alb * vec3(0.68, 0.70, 0.56), vW2.z * 0.72);'
      + ' if (vW1.y > 0.01) { vec3 sA = mix(texture2D(uSand, wUv * 1.35).rgb, texture2D(uSand, mUv * 1.25).rgb, gMix * 0.7); sA *= (1.0 - (1.0 - smoothstep(-0.3, 3.2, vP.y)) * 0.30); alb = mix(alb, sA, smoothstep(0.04, 0.86, vW1.y)); }'
      + ' if (vW1.z > 0.01) { vec3 cA = texture2D(uClay, wUv * 1.25).rgb; alb = mix(alb, cA, smoothstep(0.04, 0.86, vW1.z)); }'
      + ' if (vW1.w > 0.01) { vec3 rA = texture2D(uGravel, wUv * 1.45).rgb; alb = mix(alb, rA, smoothstep(0.04, 0.86, vW1.w)); }'
      + ' float rkM = clamp(max(vW2.y, smoothstep(0.18, 0.42, slope + (mN1 - 0.5) * 0.08) * (1.0 - vW2.x * 0.85)), 0.0, 1.0);'
      + ' if (rkM > 0.01) { vec3 tw3 = pow(abs(N), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001); vec3 rk = texture2D(uRock, vP.zy * 0.036).rgb * tw3.x + texture2D(uRock, vP.xz * 0.040).rgb * tw3.y + texture2D(uRock, vP.xy * 0.036).rgb * tw3.z; alb = mix(alb, rk * (0.88 + 0.22 * mN2), smoothstep(0.05, 0.84, rkM)); }'
      + ' if (vW2.x > 0.01) alb = mix(alb, texture2D(uAsphalt, wUv * 2.0).rgb, smoothstep(0.06, 0.82, vW2.x));'
      + ' alb *= (0.92 + 0.16 * mN2) * (1.0 - regen * 0.22);'
      + ' vec3 L = normalize(uSunDir); vec3 V = normalize(vView.xyz);'
      + ' float ndl = max(dot(N, L), 0.0); float sh = 1.0;'
      + (qual && typeof vfSchattenWeich === 'function'
        ? ' if (schatt > 0.5 && vsp.x > 0.005 && vsp.x < 0.995 && vsp.y > 0.005 && vsp.y < 0.995 && vsp.z > 0.0 && vsp.z < 0.995) {'
          + ' float sBias = max(bias * 2.2, bias * 5.0 * (1.0 - ndl)); float b = vsp.z - sBias; float s = ' + vfSchattenWeich('biasPixel', 2.4, gl) + '; sh = mix(1.0, 0.45, s); }'
        : '')
      + ' vec3 skyAmb = mix(nebel, vec3(0.70, 0.86, 1.0), 0.52); vec3 hemi = mix(vec3(0.32, 0.30, 0.24), skyAmb * 0.94, 0.5 + 0.5 * N.y);'
      + ' vec3 col = alb * (hemi * 0.54 + sonne * (ndl * 0.86 * sh));'
      + ' float f = ' + nebelExprV + '; float sdV = ' + (qual ? 'vsp.w' : 'vsd') + ';'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, sdV * sdV), f), 1.0); }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Terrain-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfOwCollectUniforms(gl, p, [
      'm', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir', 'regen',
      'schM', 'sch', 'schatt', 'bias', 'biasPixel',
      'uGrass', 'uRock', 'uSand', 'uClay', 'uGravel', 'uAsphalt',
    ]);
    return {
      p, u, qual: !!qual, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      aw1: gl.getAttribLocation(p, 'w1'),
      aw2: gl.getAttribLocation(p, 'w2'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- 4B. Animiertes Tuerkis-Mittelmeer-Shader (Doppel-Oktav-Wellen, Fresnel, Kuestenschaum) ----
  function vfOwOceanProg(gl) {
    const useU3 = vfOwU3Aktiv(gl);
    const p = gl.createProgram();
    const invWorldSpan = (1.0 / (VF_OW_SIZE_M * VF_OW_MASSSTAB)).toFixed(8);
    const halfWorld = (VF_OW_HALF_M * VF_OW_MASSSTAB).toFixed(2);

    const waveLib = ''
      + 'float wHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float wNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'vec3 oceanNormal(vec2 xz, float t, float wind, float dist){'
      + ' float wSp = 0.75 + 0.55 * clamp(wind, 0.0, 2.0);'
      + ' vec2 p1 = xz * 0.058 + vec2(t * 0.62 * wSp, t * 0.34 * wSp);'
      + ' vec2 p2 = xz * 0.142 + vec2(-t * 0.88 * wSp, t * 0.56 * wSp);'
      + ' float e = 0.18;'
      + ' float h0 = sin(p1.x + cos(p1.y * 0.85)) * 0.55 + sin(p2.x * 0.9 - p2.y * 1.15) * 0.30 + (wNoise(xz * 0.19 + t * 0.45) - 0.5) * 0.42;'
      + ' float hx = sin((p1.x + e) + cos(p1.y * 0.85)) * 0.55 + sin((p2.x + e) * 0.9 - p2.y * 1.15) * 0.30 + (wNoise((xz + vec2(1.2, 0.0)) * 0.19 + t * 0.45) - 0.5) * 0.42;'
      + ' float hz = sin(p1.x + cos((p1.y + e) * 0.85)) * 0.55 + sin(p2.x * 0.9 - (p2.y + e) * 1.15) * 0.30 + (wNoise((xz + vec2(0.0, 1.2)) * 0.19 + t * 0.45) - 0.5) * 0.42;'
      + ' float amp = mix(0.16, 0.04, clamp((dist - 120.0) / 1400.0, 0.0, 1.0));'
      + ' return normalize(vec3((h0 - hx) * amp, 1.0, (h0 - hz) * amp)); }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const vs = 'precision highp float; attribute vec3 p; uniform mat4 m; varying vec3 vP;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; }';
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; uniform vec3 auge; uniform float uZeit; uniform sampler2D uDepthTex;'
        + vfU3Glsl(gl) + waveLib
        + 'void main(){'
        + ' vec2 dUv = (vP.xz + vec2(' + halfWorld + ')) * ' + invWorldSpan + ';'
        + ' float inMap = step(0.002, dUv.x) * step(dUv.x, 0.998) * step(0.002, dUv.y) * step(dUv.y, 0.998);'
        + ' vec4 dSample = texture2D(uDepthTex, clamp(dUv, 0.001, 0.999));'
        + ' float terrYM = mix(-24.0, dSample.r * 50.0 - 30.0, inMap);'
        + ' if (terrYM > 0.34) discard;'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = oceanNormal(vP.xz, uZeit, max(uWind, 0.6), w);'
        + ' float depth = max(0.0, -terrYM);'
        + ' vec3 colShallow = vec3(0.045, 0.38, 0.40);'
        + ' vec3 colMid     = vec3(0.015, 0.17, 0.29);'
        + ' vec3 colDeep    = vec3(0.006, 0.055, 0.145);'
        + ' vec3 waterAlb = mix(colShallow, colMid, smoothstep(0.4, 5.5, depth));'
        + ' waterAlb = mix(waterAlb, colDeep, smoothstep(5.0, 18.0, depth));'
        + ' float nv = max(dot(N, V), 0.02); float nl = max(dot(N, SONNE), 0.0);'
        + ' float fresW = clamp(0.024 + 0.976 * pow(1.0 - nv, 4.4), 0.0, 0.96);'
        + ' vec3 R = reflect(-V, N); R.y = max(R.y, 0.02);'
        + ' vec3 skyR = mix(horF * 1.05, himF * 1.28, clamp(pow(R.y, 0.55), 0.0, 1.0));'
        + ' float so = ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + ' float glint = pow(nh, 180.0) * 3.6 + pow(nh, 36.0) * 0.28;'
        + ' vec3 spec = sonF * (glint * so * (0.25 + 0.75 * nl));'
        + ' vec3 baseCol = waterAlb * (sonF * (0.38 + 0.72 * nl * so) + himF * 0.85);'
        + ' vec3 col = mix(baseCol, skyR, fresW * 0.86) + spec;'
        // Sanft pulsierender weisser Kuestenschaum (terrYM in [-0.85 .. +0.25])
        + ' float fN = wNoise(vP.xz * 0.24 + vec2(uZeit * 0.35, -uZeit * 0.22));'
        + ' float surfWave = sin(depth * 7.5 - uZeit * 2.4 + fN * 3.2) * 0.5 + 0.5;'
        + ' float shoreBand = smoothstep(-0.92, -0.05, terrYM) * (1.0 - smoothstep(0.02, 0.28, terrYM));'
        + ' float foam = clamp((shoreBand * (0.52 + 0.48 * surfWave) * smoothstep(0.28, 0.72, fN + shoreBand * 0.45)), 0.0, 1.0);'
        + ' vec3 foamCol = (sonF * (0.65 * nl * so + 0.25) + himF * 0.75) * vec3(0.86, 0.90, 0.92);'
        + ' col = mix(col, foamCol, foam * 0.82);'
        + ' float alpha = clamp(smoothstep(0.28, -0.42, terrYM) + foam * 0.55, 0.0, 0.98);'
        + ' gl_FragColor = vec4(raus(dunst(col, -V, w)), alpha); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Ocean-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'uZeit', 'uDepthTex',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return { p, u, u3: true, u3S: S, ap: gl.getAttribLocation(p, 'p'), pv: new Float32Array(16) };
    }

    // VR / Nicht-U3 Fallback
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec4 vView; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec4 vView; varying float vsd;'
      + 'uniform float uZeit; uniform sampler2D uDepthTex; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + waveLib
      + 'void main(){'
      + ' vec2 dUv = (vP.xz + vec2(' + halfWorld + ')) * ' + invWorldSpan + ';'
      + ' float inMap = step(0.002, dUv.x) * step(dUv.x, 0.998) * step(0.002, dUv.y) * step(dUv.y, 0.998);'
      + ' float terrYM = mix(-24.0, texture2D(uDepthTex, clamp(dUv, 0.001, 0.999)).r * 50.0 - 30.0, inMap);'
      + ' if (terrYM > 0.34) discard;'
      + ' vec3 V = normalize(vView.xyz); vec3 L = normalize(uSunDir);'
      + ' vec3 N = oceanNormal(vP.xz, uZeit, 1.0, vView.w);'
      + ' float depth = max(0.0, -terrYM);'
      + ' vec3 wAlb = mix(vec3(0.14, 0.68, 0.72), vec3(0.06, 0.34, 0.56), smoothstep(0.5, 6.0, depth));'
      + ' wAlb = mix(wAlb, vec3(0.03, 0.16, 0.34), smoothstep(6.0, 18.0, depth));'
      + ' float fresW = clamp(0.04 + 0.92 * pow(1.0 - max(dot(N, V), 0.0), 4.2), 0.0, 0.92);'
      + ' vec3 skyR = mix(nebel, vec3(0.42, 0.70, 0.96), 0.45);'
      + ' vec3 H = normalize(V + L); float spec = pow(max(dot(N, H), 0.0), 140.0) * 1.45;'
      + ' vec3 col = mix(wAlb * (sonne * 0.78 + nebel * 0.32), skyR, fresW * 0.78) + sonne * spec;'
      + ' float fN = wNoise(vP.xz * 0.24 + vec2(uZeit * 0.35, -uZeit * 0.22));'
      + ' float shore = smoothstep(-0.90, -0.05, terrYM) * (1.0 - smoothstep(0.02, 0.28, terrYM));'
      + ' float foam = clamp(shore * (0.55 + 0.45 * sin(depth * 7.5 - uZeit * 2.4 + fN * 3.0)) * smoothstep(0.25, 0.70, fN + shore * 0.45), 0.0, 1.0);'
      + ' col = mix(col, vec3(0.92, 0.95, 0.97) * (sonne * 0.65 + 0.35), foam * 0.85);'
      + ' float f = ' + nebelExprV + ';'
      + ' float alpha = clamp(smoothstep(0.28, -0.42, terrYM) + foam * 0.55, 0.0, 0.98);'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), alpha); }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Ocean-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfOwCollectUniforms(gl, p, ['m', 'aug', 'uZeit', 'uDepthTex', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return { p, u, u3: false, u3S: 0, ap: gl.getAttribLocation(p, 'p'), pv: new Float32Array(16) };
  }

  // ---- 4C. Prozeduraler PBR Strassenband-Shader (highway4, dashed2, solid2, cobble, kerb, runway, gravel, dirt) ----
  // Vertex-Layout (12 Floats = 48 Byte): p(3), n(3), uv(2: u in -1..+1, v = Meter), meta(4: styleId, widthM, flags, edgeFade)
  function vfOwRoadProg(gl, qual) {
    const useU3 = vfOwU3Aktiv(gl);
    const p = gl.createProgram();

    const roadMarkingGlsl = ''
      + 'void owRoadSurface(vec3 vP, vec2 vUv, vec4 vMeta, sampler2D uAsph, sampler2D uCobb, sampler2D uGrv, sampler2D uClay,'
      + ' out vec3 baseAlb, out float rough, out float f0, out float alphaOut){'
      + ' float sty = floor(vMeta.x + 0.5);'
      + ' float au = abs(vUv.x); float sM = vUv.y; float wM = max(vMeta.y, 4.0);'
      + ' float halfM = wM * 0.5; float latM = au * halfM;'
      + ' vec2 tUv = vec2(vUv.x * wM * 0.14, sM * 0.14);'
      + ' float wear = exp(-pow((au - 0.45) * 4.5, 2.0)) * 0.10;'
      + ' baseAlb = texture2D(uAsph, tUv).rgb * (0.94 - wear);'
      + ' rough = 0.62 - wear * 0.6; f0 = 0.042; alphaOut = clamp(vMeta.w, 0.0, 1.0);'
      + ' vec3 paintW = vec3(0.92, 0.92, 0.89); vec3 paintY = vec3(0.94, 0.74, 0.18);'
      + ' float dash36 = step(fract(sM / 9.0), 0.34);'
      + ' float dash35 = step(fract(sM / 8.0), 0.38);'
      // 1 = highway4 (Autostrada 2+2 Spuren, Mittelstreifen, gestrichelte Spurteiler, weisse Randstreifen)
      + ' if (sty > 0.5 && sty < 1.5) {'
      + '   baseAlb *= vec3(0.90, 0.92, 0.96); rough = 0.54;'
      + '   float edgeLine = smoothstep(0.87, 0.89, au) * (1.0 - smoothstep(0.925, 0.945, au));'
      + '   float laneDiv = smoothstep(0.445, 0.460, au) * (1.0 - smoothstep(0.478, 0.493, au)) * dash36;'
      + '   float centerPair = smoothstep(0.055, 0.068, au) * (1.0 - smoothstep(0.088, 0.102, au));'
      + '   float mark = clamp(edgeLine + laneDiv, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, paintW, mark * 0.90);'
      + '   baseAlb = mix(baseAlb, paintY, centerPair * 0.88);'
      + '   rough = mix(rough, 0.46, max(mark, centerPair));'
      // 2 = dashed2 (Kuesten-/Landstrasse: weisse gestrichelte Mittellinie + Randlinien)
      + ' } else if (sty > 1.5 && sty < 2.5) {'
      + '   float edgeLine = smoothstep(0.86, 0.885, au) * (1.0 - smoothstep(0.93, 0.955, au));'
      + '   float centerDash = (1.0 - smoothstep(0.022, 0.036, au)) * dash35;'
      + '   float mark = clamp(edgeLine + centerDash, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, paintW, mark * 0.88); rough = mix(rough, 0.50, mark);'
      // 3 = solid2 (Alpine Passstrasse Passo Alto: durchgehende Mittel- & Randlinien)
      + ' } else if (sty > 2.5 && sty < 3.5) {'
      + '   baseAlb *= vec3(1.06, 1.04, 1.01); rough = 0.68;'
      + '   float edgeLine = smoothstep(0.85, 0.875, au) * (1.0 - smoothstep(0.92, 0.945, au));'
      + '   float centerSolid = (1.0 - smoothstep(0.018, 0.032, au));'
      + '   float mark = clamp(edgeLine + centerSolid * 0.90, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, paintW, mark * 0.84);'
      // 4 = cobble (Warmes Mittelmeer-Altstadtpflaster mit Randstein)
      + ' } else if (sty > 3.5 && sty < 4.5) {'
      + '   baseAlb = texture2D(uCobb, tUv * 1.45).rgb * vec3(1.04, 0.99, 0.92); rough = 0.72;'
      + '   float curb = smoothstep(0.84, 0.90, au);'
      + '   baseAlb = mix(baseAlb, vec3(0.76, 0.72, 0.66), curb * 0.55);'
      // 5 = kerb (Club Circuit mit rot-weissen alternierenden Racing-Kerbs!)
      + ' } else if (sty > 4.5 && sty < 5.5) {'
      + '   baseAlb *= vec3(0.84, 0.86, 0.90); rough = 0.50;'
      + '   float trackEdge = smoothstep(0.76, 0.785, au) * (1.0 - smoothstep(0.815, 0.835, au));'
      + '   baseAlb = mix(baseAlb, paintW, trackEdge * 0.92);'
      + '   float kerbBand = smoothstep(0.82, 0.85, au);'
      + '   float redWhite = step(0.5, fract(sM / 4.4));'
      + '   vec3 kCol = mix(vec3(0.94, 0.94, 0.92), vec3(0.84, 0.12, 0.10), redWhite);'
      + '   baseAlb = mix(baseAlb, kCol, kerbBand * 0.96); rough = mix(rough, 0.56, kerbBand);'
      // 6 = runway (Beton-Start-/Landebahn mit Klavier-Tasten-Schwelle & Mittellinie)
      + ' } else if (sty > 5.5 && sty < 6.5) {'
      + '   baseAlb = mix(texture2D(uAsph, tUv * 0.8).rgb, vec3(0.70, 0.69, 0.65), 0.68); rough = 0.64;'
      + '   float joint = (1.0 - smoothstep(0.015, 0.04, abs(fract(sM / 8.0) - 0.5))) * 0.10;'
      + '   baseAlb *= (1.0 - joint);'
      + '   float edgeL = smoothstep(0.89, 0.91, au) * (1.0 - smoothstep(0.95, 0.97, au));'
      + '   float clDash = (1.0 - smoothstep(0.025, 0.042, au)) * step(fract(sM / 42.0), 0.56);'
      + '   float pianoZone = step(sM, 38.0) * step(4.0, sM);'
      + '   float pianoKeys = pianoZone * step(0.08, au) * (1.0 - step(0.84, au)) * step(0.42, fract(au * 7.0));'
      + '   float mark = clamp(edgeL + clDash + pianoKeys, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, vec3(0.95, 0.95, 0.93), mark * 0.94);'
      // 7 = gravel (Schotter-Rallye mit Fahrspuren & weichem Rand)
      + ' } else if (sty > 6.5 && sty < 7.5) {'
      + '   baseAlb = texture2D(uGrv, tUv * 1.15).rgb;'
      + '   float rut = exp(-pow((au - 0.36) * 5.2, 2.0));'
      + '   baseAlb *= (1.0 - rut * 0.18); rough = 0.86;'
      + '   alphaOut = clamp(vMeta.w * smoothstep(1.0, 0.78, au), 0.0, 1.0);'
      // 8 = dirt / MX (Red-Clay Dirt mit dunklen Spurrillen & weichem Rand)
      + ' } else if (sty > 7.5 && sty < 8.5) {'
      + '   baseAlb = texture2D(uClay, tUv * 1.10).rgb;'
      + '   float rut = exp(-pow((au - 0.34) * 5.0, 2.0));'
      + '   baseAlb *= (1.0 - rut * 0.22); rough = 0.84;'
      + '   alphaOut = clamp(vMeta.w * smoothstep(1.0, 0.76, au), 0.0, 1.0);'
      // 9 = concrete bridge deck (Viadukt-Betondeck + Fahrbahnmarkierung)
      + ' } else if (sty > 8.5) {'
      + '   baseAlb = mix(texture2D(uAsph, tUv).rgb, vec3(0.54, 0.54, 0.53), 0.32); rough = 0.58;'
      + '   float edgeL = smoothstep(0.86, 0.885, au) * (1.0 - smoothstep(0.93, 0.95, au));'
      + '   float cl = (1.0 - smoothstep(0.02, 0.035, au)) * dash36;'
      + '   baseAlb = mix(baseAlb, paintW, clamp(edgeL + cl, 0.0, 1.0) * 0.88);'
      + ' }'
      // Zusaetzlicher Racing-Kerb falls flags Bit 0 gesetzt ist
      + ' if (mod(floor(vMeta.z + 0.5), 2.0) > 0.5 && sty < 4.5) {'
      + '   float kb = smoothstep(0.85, 0.88, au);'
      + '   vec3 kC = mix(vec3(0.94, 0.94, 0.92), vec3(0.84, 0.12, 0.10), step(0.5, fract(sM / 4.2)));'
      + '   baseAlb = mix(baseAlb, kC, kb * 0.95);'
      + ' }'
      + ' if (latM > halfM - 0.05) { baseAlb *= 0.86; }'
      + ' }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const hasSch = !leicht || S > 1;
      const extHead = lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec4 meta;'
        + 'uniform mat4 m;' + (hasSch ? ' uniform mat4 schM;' : '')
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vMeta;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vUv = uv; vMeta = meta;'
        + (hasSch ? ' vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5;' : '')
        + ' }';

      const u3Autos = leicht
        ? (typeof vfU3AutosGlslL === 'function' ? vfU3AutosGlslL(S, lod) : 'void autos(vec3 p, inout float ao, inout float so){}')
        : ((typeof vfU3SchattenGlsl === 'function' ? vfU3SchattenGlsl(lod, gl) : 'float autoSchatten(vec3 s){ return 0.0; }')
          + (typeof vfU3AutosGlsl === 'function' ? vfU3AutosGlsl(gl, false) : 'float unterAuto(vec3 p){ return 1.0; } vec3 lDif; vec3 lSpe; void lampen(vec3 p, vec3 N, vec3 V, float nv, float ra, float f0){ lDif = vec3(0.0); lSpe = vec3(0.0); }'));
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const u3Nah = typeof vfU3NahGlsl === 'function' ? vfU3NahGlsl() : 'const float nR = 0.0; float nah2(vec2 p){ return 999.0; }';

      const fs = extHead + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vMeta;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'uniform vec3 auge; uniform float regen;'
        + 'uniform sampler2D uAsphalt; uniform sampler2D uCobble; uniform sampler2D uGravel; uniform sampler2D uClay;'
        + vfU3Glsl(gl) + u3Karte + u3Glanz + u3Nah + u3Autos
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + roadMarkingGlsl
        + 'void main(){'
        + ' vec3 srgbAlb; float rough; float f0; float alphaOut;'
        + ' owRoadSurface(vP, vUv, vMeta, uAsphalt, uCobble, uGravel, uClay, srgbAlb, rough, f0, alphaOut);'
        + ' if (alphaOut < 0.04) discard;'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' vec3 alb = owLin(clamp(srgbAlb, 0.0, 1.0));'
        + ' float nEff = max(regen, uNassG);'
        + ' alb *= (1.0 - nEff * 0.32);'
        + ' rough = mix(rough, max(0.08, rough * 0.34), nEff * 0.82);'
        + ' float ra = clamp(sqrt(rough * rough + min(w * 0.00025, 0.06)), 0.05, 1.0);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
        + ' float inTun = step(3.5, mod(floor(vMeta.z + 0.5), 8.0));'
        + ' float ao = mix(1.0, 0.55, inTun), so = k.r * (1.0 - inTun * 0.92) * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nq = nah2(vP.xz);'
        + (leicht
          ? ' if (nq < nR) autos(vP, ao, so); vec3 lDif = vec3(0.0), lSpe = vec3(0.0);'
          : ' if (nq < nR) { ao *= unterAuto(vP); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); }'
            + ' lDif = vec3(0.0); lSpe = vec3(0.0); if (nq < 175.0) lampen(vP, N, V, nv, ra, f0);')
        + ' vec3 tunGlow = vec3(0.32, 0.24, 0.14) * inTun * (0.45 + 0.55 * abs(sin(vUv.y * 0.18)));'
        + ' vec3 di = alb * (sonF * (nl * so) + himF * ((0.46 + 0.54 * N.y) * k.g * ao) + tunGlow + lDif);'
        + ' float F = fres(f0, nv, ra);'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' vec3 skyRef = mix(horF, himF * 1.15, clamp(Q.y * 1.5, 0.0, 1.0));'
        + ' vec3 sp = skyRef * (F * k.g * ao * (1.0 - inTun * 0.7) * pow(max(1.0 - ra, 0.0), 1.9)) + lSpe;'
        + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 36.0) * fres(f0, max(dot(H, V), 0.0), 0.0)); }'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp, -V, w)), alphaOut); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Road-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'regen', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr',
        'sbTx', 'sbB', 'sbF', 'sbAn', 'nX', 'nZ', 'nR', 'au', 'auY', 'auN', 'auM', 'lp', 'lf', 'lr', 'lN', 'lGl',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
        'uAsphalt', 'uCobble', 'uGravel', 'uClay',
      ]);
      return {
        p, u, qual: !!qual, u3: true, u3S: S,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        auv: gl.getAttribLocation(p, 'uv'),
        ameta: gl.getAttribLocation(p, 'meta'),
        pv: new Float32Array(16),
        schM: new Float32Array(16),
      };
    }

    // VR / Nicht-U3 Fallback
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec4 meta;'
      + 'uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vMeta; varying vec4 vView; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vUv = uv; vMeta = meta; vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vMeta; varying vec4 vView; varying float vsd;'
      + 'uniform sampler2D uAsphalt; uniform sampler2D uCobble; uniform sampler2D uGravel; uniform sampler2D uClay;'
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir; uniform float regen;'
      + roadMarkingGlsl
      + 'void main(){'
      + ' vec3 alb; float rough; float f0; float alphaOut;'
      + ' owRoadSurface(vP, vUv, vMeta, uAsphalt, uCobble, uGravel, uClay, alb, rough, f0, alphaOut);'
      + ' if (alphaOut < 0.04) discard;'
      + ' vec3 N = normalize(vN); vec3 L = normalize(uSunDir); vec3 V = normalize(vView.xyz); vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' vec3 col = alb * (1.0 - regen * 0.25) * (nebel * 0.44 + sonne * (ndl * 0.82 + 0.12));'
      + ' col += sonne * pow(max(dot(N, H), 0.0), 36.0) * ((1.0 - rough) * 0.42 + regen * 0.35);'
      + ' float f = ' + nebelExprV + ';'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), alphaOut); }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Road-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfOwCollectUniforms(gl, p, [
      'm', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir', 'regen',
      'uAsphalt', 'uCobble', 'uGravel', 'uClay',
    ]);
    return {
      p, u, qual: !!qual, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      auv: gl.getAttribLocation(p, 'uv'),
      ameta: gl.getAttribLocation(p, 'meta'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- 4D. Einheitlicher PBR + Atlas + Emissive Shader (Lazy-Scenery + 3D-Infrastruktur!) ----
  // Vertex-Layout (11 Floats = 44 Byte): [wx, wy, wz, nx, ny, nz, u, v, r, g, b]
  //   u >= 0: Textur aus costa_corsa_atlas.webp * rgb
  //   u <  0: untexturierter PBR-Vertex-Farbwert rgb mit gloss = clamp(-u,0,1), ao = clamp(v,0.2,1.0),
  //           und falls v > 1.5: Emissive-Leuchten (Tunnel-LEDs, Strassenlaternen, beleuchtete Fenster!)
  function vfOwSzeneProg(gl) {
    const useU3 = vfOwU3Aktiv(gl);
    const p = gl.createProgram();

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec3 c; uniform mat4 m;'
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vUv = uv; vC = c; }';
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC;'
        + 'uniform vec3 auge; uniform float uNacht; uniform sampler2D uAtlas;'
        + vfU3Glsl(gl) + u3Karte + u3Glanz
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'float sHash(vec3 q){ return fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' vec3 baseSrgb = vC; float gloss = 0.18; float ao = 1.0; float emis = 0.0;'
        + ' if (vUv.x >= 0.0) {'
        + '   vec4 tx = texture2D(uAtlas, vUv);'
        + '   if (tx.a < 0.25) discard;'
        + '   baseSrgb = tx.rgb * vC;'
        + '   if (vUv.y > 1.5) { emis = vUv.y - 1.5; }'
        + ' } else {'
        + '   gloss = clamp(-vUv.x, 0.0, 1.0);'
        + '   if (vUv.y > 1.5) { emis = vUv.y - 1.5; ao = 1.0; }'
        + '   else { ao = clamp(vUv.y, 0.2, 1.0); }'
        + '   float micro = (sHash(floor(vP * 3.2)) - 0.5) * (0.06 * (1.0 - gloss * 0.65));'
        + '   baseSrgb = clamp(vC * (1.0 + micro), 0.0, 1.0);'
        + ' }'
        + ' vec3 al = owLin(clamp(baseSrgb, 0.0, 1.0)) * 0.90;'
        + ' float ra = clamp(0.86 - gloss * 0.68, 0.14, 0.90);'
        + ' float f0 = mix(0.036, 0.20, gloss * gloss);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nl = max(dot(N, SONNE), 0.0), nv = max(dot(N, V), 0.03);'
        + ' float ob = 0.5 + 0.5 * N.y;'
        + ' vec3 di = al * ao * (sonF * (nl * so) + himF * ((0.42 + 0.58 * ob) * k.g) + vec3(0.034, 0.028, 0.022) * (sonF.g * (1.0 - ob)));'
        + ' float F = fres(f0, nv, ra);'
        + ' vec3 Q = reflect(-V, N);'
        + ' vec3 skyR = mix(horF, himF * 1.18, clamp(Q.y * 1.5, 0.0, 1.0));'
        + ' vec3 sp = skyR * (F * k.g * ao * (1.0 - 0.45 * ra));'
        + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 34.0) * fres(f0, max(dot(H, V), 0.0), 0.0)); }'
        + ' float nightBoost = mix(1.35, 3.80, clamp(uNacht, 0.0, 1.0));'
        + ' vec3 em = owLin(clamp(vC, 0.0, 1.0)) * (emis * 2.4 * nightBoost);'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp + em, -V, w)), 1.0); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Szene-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'uNacht', 'uAtlas', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        auv: gl.getAttribLocation(p, 'uv'),
        ac: gl.getAttribLocation(p, 'c'),
        pv: new Float32Array(16),
      };
    }

    // VR / Nicht-U3 Fallback
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec3 c;'
      + 'uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC; varying vec4 vView; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vUv = uv; vC = c; vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC; varying vec4 vView; varying float vsd;'
      + 'uniform sampler2D uAtlas; uniform float uNacht; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + 'void main(){'
      + ' vec3 baseC = vC; float gloss = 0.18; float ao = 1.0; float emis = 0.0;'
      + ' if (vUv.x >= 0.0) { vec4 tx = texture2D(uAtlas, vUv); if (tx.a < 0.25) discard; baseC = tx.rgb * vC; if (vUv.y > 1.5) emis = vUv.y - 1.5; }'
      + ' else { gloss = clamp(-vUv.x, 0.0, 1.0); if (vUv.y > 1.5) { emis = vUv.y - 1.5; ao = 1.0; } else { ao = clamp(vUv.y, 0.2, 1.0); } }'
      + ' vec3 N = normalize(vN); vec3 V = normalize(vView.xyz); vec3 L = normalize(uSunDir); vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' vec3 hemi = mix(vec3(0.32, 0.29, 0.24), mix(nebel, vec3(0.74, 0.86, 1.0), 0.5) * 0.94, 0.5 + 0.5 * N.y);'
      + ' vec3 col = baseC * ao * (hemi * 0.50 + sonne * (ndl * 0.84 + 0.08));'
      + ' col += sonne * pow(max(dot(N, H), 0.0), 12.0 + gloss * 72.0) * (0.05 + gloss * gloss * 0.52) * (0.3 + 0.7 * ndl);'
      + ' col += vC * (emis * mix(1.2, 2.8, clamp(uNacht, 0.0, 1.0)));'
      + ' float f = ' + nebelExprV + '; gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Szene-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfOwCollectUniforms(gl, p, ['m', 'aug', 'uNacht', 'uAtlas', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return {
      p, u, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      auv: gl.getAttribLocation(p, 'uv'),
      ac: gl.getAttribLocation(p, 'c'),
      pv: new Float32Array(16),
    };
  }

  // ---- 4E. 5-Arten Mittelmeer-Wald-Shader (sanftes Windwiegen + Distanz-Ausblendung + Gegenlicht-Transluzenz!) ----
  // Vertex-Layout (10 Floats = 40 Byte): p(3), n(3), c(3), meta(1: Wind-/Kronen-Faktor 0=Stamm, 1=Krone)
  function vfOwTreeProg(gl) {
    const useU3 = vfOwU3Aktiv(gl);
    const p = gl.createProgram();
    const vs = 'precision highp float;'
      + 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute float sw;'
      + 'uniform mat4 m; uniform vec3 auge; uniform float uZeitV; uniform float uWindV; uniform vec2 uFade;'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vSw;'
      + 'void main(){'
      + ' vec3 wp = p;'
      + ' float d = length(p.xz - auge.xz);'
      + ' float sc = 1.0 - smoothstep(uFade.x, uFade.y, d);'
      + ' wp.y -= (1.0 - sc) * 14.0;'
      + ' float ph = uZeitV * (1.25 + 0.35 * uWindV) + p.x * 0.045 + p.z * 0.038;'
      + ' float sway = (sin(ph) + 0.35 * sin(ph * 2.13)) * sw * 0.36 * max(uWindV, 0.5) * sc;'
      + ' wp.x += sway; wp.z += sway * 0.58;'
      + ' gl_Position = m * vec4(wp, 1.0);'
      + ' vP = wp; vN = n; vC = c; vSw = sw;'
      + ' }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vSw; uniform vec3 auge;'
        + vfU3Glsl(gl)
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' vec3 al = owLin(clamp(vC, 0.0, 1.0)) * (1.0 - uNassG * 0.22);'
        + ' float so = ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nl = clamp((dot(N, SONNE) + 0.26) / 1.26, 0.0, 1.0);'
        + ' float gegen = pow(max(dot(-V, SONNE), 0.0), 3.0) * vSw;'
        + ' float ob = 0.45 + 0.55 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);'
        + ' vec3 di = al * (sonF * (nl * so * 0.96) + himF * (ob * 0.86) + vec3(0.025, 0.022, 0.015) * sonF.g);'
        + ' vec3 trans = al * vec3(1.18, 1.22, 0.56) * sonF * (gegen * so * 0.52);'
        + ' gl_FragColor = vec4(raus(dunst(di + trans, -V, w)), 1.0); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Tree-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'uZeitV', 'uWindV', 'uFade',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        ac: gl.getAttribLocation(p, 'c'),
        asw: gl.getAttribLocation(p, 'sw'),
        pv: new Float32Array(16),
      };
    }

    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((length(auge - vP) - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'length(auge - vP)');
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vSw;'
      + 'uniform vec3 auge; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + 'void main(){'
      + ' vec3 N = normalize(vN); vec3 L = normalize(uSunDir);'
      + ' float nl = clamp((dot(N, L) + 0.25) / 1.25, 0.0, 1.0);'
      + ' vec3 hemi = mix(vec3(0.24, 0.26, 0.18), nebel * 0.92, 0.5 + 0.5 * N.y);'
      + ' vec3 col = vC * (hemi * 0.52 + sonne * (nl * 0.88));'
      + ' float f = ' + nebelExprV + ';'
      + ' gl_FragColor = vec4(mix(col, nebel, f), 1.0); }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'OW-Tree-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfOwCollectUniforms(gl, p, ['m', 'auge', 'uZeitV', 'uWindV', 'uFade', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return {
      p, u, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      asw: gl.getAttribLocation(p, 'sw'),
      pv: new Float32Array(16),
    };
  }

  // =========================================================================
  // 5. GEOMETRIE-GENERATOREN: 16x16 3-LOD TERRAIN, OZEAN, STRASSEN & WALD
  // =========================================================================

  // Gemeinsame Index-Puffer fuer 25x25 Chunk + 4x25 Anti-Naht-Schuerzen (LOD0=24x24, LOD1=12x12, LOD2=6x6)
  function vfOwTerrainLodIboBauen(gl, step) {
    const V = 25;
    const idx = [];
    // Oberflaeche
    for (let j = 0; j < 24; j += step) {
      for (let i = 0; i < 24; i += step) {
        const a = j * V + i;
        const b = a + step;
        const c = (j + step) * V + i;
        const d = c + step;
        idx.push(a, c, b, b, c, d);
      }
    }
    // Nord-Schuerze (j=0, Basis 625)
    for (let i = 0; i < 24; i += step) {
      const t0 = i, t1 = i + step, b0 = 625 + i, b1 = 625 + i + step;
      idx.push(t0, t1, b0, t1, b1, b0);
    }
    // Sued-Schuerze (j=24, Basis 650)
    for (let i = 0; i < 24; i += step) {
      const t0 = 24 * V + i, t1 = 24 * V + i + step, b0 = 650 + i, b1 = 650 + i + step;
      idx.push(t0, b0, t1, t1, b0, b1);
    }
    // West-Schuerze (i=0, Basis 675)
    for (let j = 0; j < 24; j += step) {
      const t0 = j * V, t1 = (j + step) * V, b0 = 675 + j, b1 = 675 + j + step;
      idx.push(t0, b0, t1, t1, b0, b1);
    }
    // Ost-Schuerze (i=24, Basis 700)
    for (let j = 0; j < 24; j += step) {
      const t0 = j * V + 24, t1 = (j + step) * V + 24, b0 = 700 + j, b1 = 700 + j + step;
      idx.push(t0, t1, b0, t1, b1, b0);
    }
    const arr = new Uint16Array(idx);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return { ibo, count: arr.length };
  }

  function vfOwTerrainChunksBauen(gl, D) {
    const C = VF_OW_TERR_CHUNKS;
    const chunkM = VF_OW_SIZE_M / C; // 250 m
    const cellM = chunkM / 24;
    const s = VF_OW_MASSSTAB;
    const G = D.G, invStep = 1 / D.stepM, H = D.heightM, S = D.surface;
    const skirtDropW = 4.0 * s;

    const lodIbos = [
      vfOwTerrainLodIboBauen(gl, 1), // LOD0: 24x24 (< 550 m)
      vfOwTerrainLodIboBauen(gl, 2), // LOD1: 12x12 (< 1550 m)
      vfOwTerrainLodIboBauen(gl, 4), // LOD2: 6x6   (> 1550 m)
    ];

    const stride = 14; // 56 Byte je Vertex
    const vCount = 625 + 100; // 25x25 + 4x25 Schuerzen
    const vertsTmp = new Float32Array(vCount * stride);
    const chunks = [];

    const writeVert = (vIdx, mx, mz) => {
      const gxF = vfOwClamp((mx + VF_OW_HALF_M) * invStep, 0, G - 1.0001);
      const gzF = vfOwClamp((mz + VF_OW_HALF_M) * invStep, 0, G - 1.0001);
      const ix = gxF | 0, iz = gzF | 0;
      const fx = gxF - ix, fz = gzF - iz;
      const i00 = iz * G + ix, i10 = i00 + 1, i01 = i00 + G, i11 = i01 + 1;
      const h00 = H[i00], h10 = H[i10], h01 = H[i01], h11 = H[i11];
      const yM = (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
      const dhdx = ((h10 - h00) * (1 - fz) + (h11 - h01) * fz) * invStep;
      const dhdz = ((h01 - h00) * (1 - fx) + (h11 - h10) * fx) * invStep;
      const invL = 1 / Math.hypot(-dhdx, 1, -dhdz);
      const nx = -dhdx * invL, ny = invL, nz = -dhdz * invL;

      // 3x3 Nachbarschafts-Mittelung der Belagklasse fuer butterweiche PBR-Uebergaenge
      let wGrass = 0, wSand = 0, wClay = 0, wGravel = 0, wAsph = 0, wRock = 0, wForest = 0;
      const cx0 = Math.min(G - 1, Math.round(gxF));
      const cz0 = Math.min(G - 1, Math.round(gzF));
      for (let dz = -1; dz <= 1; dz++) {
        const rz = vfOwClamp(cz0 + dz, 0, G - 1) * G;
        for (let dx = -1; dx <= 1; dx++) {
          const wt = (dx === 0 && dz === 0) ? 2 : 1;
          const m = S[rz + vfOwClamp(cx0 + dx, 0, G - 1)];
          if (m === 0 || m === 4) wSand += wt;
          else if (m === 1) wGrass += wt;
          else if (m === 2) { wGrass += wt * 0.5; wForest += wt; }
          else if (m === 3) wRock += wt;
          else if (m === 5) wClay += wt;
          else if (m === 6) { wClay += wt * 0.65; wForest += wt * 0.5; }
          else if (m === 7) wGravel += wt;
          else if (m === 8) { wAsph += wt * 0.55; wGravel += wt * 0.45; }
          else if (m >= 9) wAsph += wt;
          else wGrass += wt;
        }
      }
      const invW = 1 / 10;
      const o = vIdx * stride;
      vertsTmp[o]     = mx * s;
      vertsTmp[o + 1] = yM * s;
      vertsTmp[o + 2] = mz * s;
      vertsTmp[o + 3] = nx;
      vertsTmp[o + 4] = ny;
      vertsTmp[o + 5] = nz;
      vertsTmp[o + 6] = wGrass * invW;
      vertsTmp[o + 7] = wSand * invW;
      vertsTmp[o + 8] = wClay * invW;
      vertsTmp[o + 9] = wGravel * invW;
      vertsTmp[o + 10] = wAsph * invW;
      vertsTmp[o + 11] = wRock * invW;
      vertsTmp[o + 12] = wForest * invW;
      vertsTmp[o + 13] = vfOwClamp((yM - 20) / 220, 0, 1);
      return yM;
    };

    const copySkirt = (dstIdx, srcIdx) => {
      const doff = dstIdx * stride, soff = srcIdx * stride;
      for (let k = 0; k < stride; k++) vertsTmp[doff + k] = vertsTmp[soff + k];
      vertsTmp[doff + 1] -= skirtDropW;
    };

    for (let cz = 0; cz < C; cz++) {
      for (let cx = 0; cx < C; cx++) {
        const baseX = -VF_OW_HALF_M + cx * chunkM;
        const baseZ = -VF_OW_HALF_M + cz * chunkM;
        let minY = Infinity, maxY = -Infinity;
        for (let j = 0; j <= 24; j++) {
          const mz = baseZ + j * cellM;
          for (let i = 0; i <= 24; i++) {
            const mx = baseX + i * cellM;
            const yM = writeVert(j * 25 + i, mx, mz);
            if (yM < minY) minY = yM;
            if (yM > maxY) maxY = yM;
          }
        }
        // Tiefsee-Chunks vollstaendig unter dem Meeresspiegel ueberspringen (spart Drawcalls!)
        if (maxY < -2.6) continue;

        for (let i = 0; i <= 24; i++) {
          copySkirt(625 + i, i);             // Nord
          copySkirt(650 + i, 24 * 25 + i);   // Sued
          copySkirt(675 + i, i * 25);        // West
          copySkirt(700 + i, i * 25 + 24);   // Ost
        }

        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, vertsTmp, gl.STATIC_DRAW);
        chunks.push({
          vbo,
          box: [
            baseX * s - 2, (minY - 4.5) * s, baseZ * s - 2,
            (baseX + chunkM) * s + 2, (maxY + 2.0) * s, (baseZ + chunkM) * s + 2,
          ],
        });
      }
    }
    return { chunks, lodIbos };
  }

  // Ozean-Ebene (-4500..+4500 m auf y=0, fein unterteilt ueber der Insel + weiter Horizont-Kranz)
  function vfOwOceanBauen(gl) {
    const s = VF_OW_MASSSTAB;
    const coords = [];
    // Feinraster ueber der Insel (-2100..+2100 m in 42 Schritten) + aeusserer Horizont-Ring bis +-4500 m
    coords.push(-4500, -3100);
    for (let i = 0; i <= 40; i++) coords.push(-2100 + (i / 40) * 4200);
    coords.push(3100, 4500);
    const M = coords.length;
    const verts = new Float32Array(M * M * 3);
    let vp = 0;
    for (let j = 0; j < M; j++) {
      const wz = coords[j] * s;
      for (let i = 0; i < M; i++) {
        verts[vp++] = coords[i] * s;
        verts[vp++] = 0.0;
        verts[vp++] = wz;
      }
    }
    const idx = new Uint16Array((M - 1) * (M - 1) * 6);
    let ip = 0;
    for (let j = 0; j < M - 1; j++) {
      for (let i = 0; i < M - 1; i++) {
        const a = j * M + i, b = a + 1, c = a + M, d = c + 1;
        idx[ip++] = a; idx[ip++] = c; idx[ip++] = b;
        idx[ip++] = b; idx[ip++] = c; idx[ip++] = d;
      }
    }
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vbo, ibo, idxCount: idx.length, vaoOwner: {} };
  }

  // ---- Geometrie-Helfer fuer 11-Float Infrastruktur-Props (pos3, norm3, uv2, col3) ----
  function vfOwPropTri(bucket, a, b, c, col, gloss, aoOrEmis) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const uEnc = -vfOwClamp(gloss !== undefined ? gloss : 0.18, 0.01, 1.0);
    const vEnc = aoOrEmis !== undefined ? aoOrEmis : 0.96;
    const arr = bucket.verts;
    arr.push(
      a[0], a[1], a[2], nx, ny, nz, uEnc, vEnc, col[0], col[1], col[2],
      b[0], b[1], b[2], nx, ny, nz, uEnc, vEnc, col[0], col[1], col[2],
      c[0], c[1], c[2], nx, ny, nz, uEnc, vEnc, col[0], col[1], col[2]
    );
    const bx = bucket.box;
    for (let k = 0; k < 3; k++) {
      const q = k === 0 ? a : (k === 1 ? b : c);
      if (q[0] < bx[0]) bx[0] = q[0]; if (q[0] > bx[3]) bx[3] = q[0];
      if (q[1] < bx[1]) bx[1] = q[1]; if (q[1] > bx[4]) bx[4] = q[1];
      if (q[2] < bx[2]) bx[2] = q[2]; if (q[2] > bx[5]) bx[5] = q[2];
    }
  }
  function vfOwPropQuad(bucket, a, b, c, d, col, gloss, aoOrEmis) {
    vfOwPropTri(bucket, a, b, c, col, gloss, aoOrEmis);
    vfOwPropTri(bucket, a, c, d, col, gloss, aoOrEmis);
  }

  // ---- Strassenbaender & 3D-Infrastruktur (4x4 Frustum-Kacheln!) ----
  function vfOwStrasseStyle(rd) {
    const mk = String(rd.markings || '').toLowerCase();
    const kd = String(rd.kind || '').toLowerCase();
    const sf = rd.surf | 0;
    if (mk === 'highway4' || kd === 'highway' || (rd.lanes | 0) >= 4) return 1;
    if (mk === 'runway' || kd === 'runway' || sf === 11) return rd.bridge ? 9 : 6;
    if (rd.kerb || mk === 'kerb' || kd === 'circuit') return 5;
    if (mk === 'cobble' || kd === 'cobble' || sf === 8) return 4;
    if (mk === 'solid2' || kd === 'mountain' || kd === 'pass') return 3;
    if (mk === 'dashed2' || kd === 'coastal' || kd === 'country' || sf === 9 || sf === 10) return 2;
    if (kd === 'gravel' || sf === 7) return 7;
    if (kd === 'dirt' || kd === 'mx' || kd === 'enduro' || sf === 5 || sf === 6) return 8;
    if (rd.bridge) return 9;
    return 2;
  }

  function vfOwStrassenBauen(gl, D) {
    const s = VF_OW_MASSSTAB;
    const B = VF_OW_ROAD_BUCKETS;
    const bucketM = VF_OW_SIZE_M / B;
    const roadBuckets = [];
    const infraBuckets = [];
    for (let i = 0; i < B * B; i++) {
      roadBuckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
      infraBuckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
    }
    const getBucket = (arr, mx, mz) => {
      const bx = vfOwClamp(Math.floor((mx + VF_OW_HALF_M) / bucketM), 0, B - 1);
      const bz = vfOwClamp(Math.floor((mz + VF_OW_HALF_M) / bucketM), 0, B - 1);
      return arr[bz * B + bx];
    };

    const pushRoadV = (bk, wx, wy, wz, nx, ny, nz, u, v, sty, wM, fl, ef) => {
      bk.verts.push(wx, wy, wz, nx, ny, nz, u, v, sty, wM, fl, ef);
      const bx = bk.box;
      if (wx < bx[0]) bx[0] = wx; if (wx > bx[3]) bx[3] = wx;
      if (wy < bx[1]) bx[1] = wy; if (wy > bx[4]) bx[4] = wy;
      if (wz < bx[2]) bx[2] = wz; if (wz > bx[5]) bx[5] = wz;
    };

    const resamplePts = (pts, closed, maxSegM) => {
      if (!Array.isArray(pts) || pts.length < 2) return [];
      const out = [];
      const n = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (!a || !b) continue;
        const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const steps = Math.max(1, Math.ceil(len / maxSegM));
        for (let k = 0; k < steps; k++) {
          const t0 = k / steps;
          out.push([
            a[0] + (b[0] - a[0]) * t0,
            a[1] + (b[1] - a[1]) * t0,
            a[2] + (b[2] - a[2]) * t0,
          ]);
        }
      }
      if (!closed) {
        const last = pts[pts.length - 1];
        if (last) out.push([last[0], last[1], last[2]]);
      }
      return out;
    };

    // 1. Alle Strassenbaender aus roads.json + Jersey-Barrieren & Hang-Leitplanken
    const roads = Array.isArray(D.roads) ? D.roads : [];
    const colConcrete = [0.70, 0.69, 0.66];
    const colConcreteDark = [0.52, 0.51, 0.49];
    const colSteel = [0.66, 0.69, 0.72];
    const colPost = [0.46, 0.49, 0.52];

    for (let r = 0; r < roads.length; r++) {
      const rd = roads[r];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      const closed = !!rd.closed;
      const widthM = Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 9.0;
      const hw = widthM * 0.5;
      const sty = vfOwStrasseStyle(rd);
      const isPaved = sty !== 7 && sty !== 8;
      const isBridge = !!rd.bridge;
      const isTunnel = !!rd.tunnel || !!rd.gallery;
      const flags = (rd.kerb ? 1 : 0) | (isBridge ? 2 : 0) | (isTunnel ? 4 : 0);

      const pts = resamplePts(rd.pts, closed, isBridge ? 18 : 11);
      const nP = pts.length;
      if (nP < 2) continue;

      // Vorberechnete Knoten (Links, Mitte, Rechts + Tangente + Laengsmeter)
      let totalLenM = 0;
      for (let i = 1; i < nP; i++) totalLenM += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
      // Hierarchische Hoehenstaffelung verhindert Z-Fighting & harte Kanten an Kreuzungen/Einmuendungen
      const baseLift = sty === 1 ? 0.105
        : (sty === 2 || sty === 0) ? 0.092
        : (sty === 3 || sty === 5 || sty === 6) ? 0.082
        : (sty === 4 || sty === 9) ? 0.072
        : (sty === 7) ? 0.056
        : 0.046;
      const nodes = new Array(nP);
      let sAcc = 0;
      for (let i = 0; i < nP; i++) {
        const cur = pts[i];
        const prev = pts[i > 0 ? i - 1 : (closed ? nP - 1 : 0)];
        const next = pts[i < nP - 1 ? i + 1 : (closed ? 0 : nP - 1)];
        if (i > 0) sAcc += Math.hypot(cur[0] - pts[i - 1][0], cur[2] - pts[i - 1][2]);
        let tx = next[0] - prev[0], tz = next[2] - prev[2];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        // Rechtsvektor (senkrecht zu Tangente)
        const rx = -tz, rz = tx;
        const lx = cur[0] - rx * hw, lz = cur[2] - rz * hw;
        const rxP = cur[0] + rx * hw, rzP = cur[2] + rz * hw;

        let yL, yC, yR, onBr = isBridge;
        const tC = vfOwTerrainHeightM(D, cur[0], cur[2]);
        const brHit = !isBridge ? vfOwBrueckePruefen(D, cur[0], cur[2], tC) : null;
        if (brHit || cur[1] > tC + 1.1) onBr = true;

        let endFade = 1.0;
        if (onBr) {
          const deckY = brHit ? brHit.zM : cur[1];
          yL = yC = yR = deckY + 0.05;
        } else {
          // Offene Einmuendungen auf den letzten 8 m sanft ausblenden & unter die Hauptstrasse absenken (keine eckigen Stufen!)
          let endTuck = 0;
          if (!closed && totalLenM > 16) {
            const endD = Math.min(sAcc, totalLenM - sAcc);
            if (endD < 8.0) {
              const u = 1.0 - endD / 8.0;
              endTuck = -0.045 * u * u;
              endFade = Math.max(0.0, Math.min(1.0, endD / 7.5));
              endFade = endFade * endFade * (3.0 - 2.0 * endFade);
            }
          }
          const lift = baseLift + endTuck;
          const tL = vfOwTerrainHeightM(D, lx, lz);
          const tR = vfOwTerrainHeightM(D, rxP, rzP);
          // Sanftes Folgen bei Quergefaelle, ohne in steile Haenge einzuschneiden
          yC = Math.max(tC, cur[1] - 0.15) + lift;
          yL = Math.max(tL + lift, yC - hw * 0.16);
          yR = Math.max(tR + lift, yC - hw * 0.16);
          if (Math.abs(yL - yC) > 0.45) yL = yC + vfOwClamp(yL - yC, -0.45, 0.45);
          if (Math.abs(yR - yC) > 0.45) yR = yC + vfOwClamp(yR - yC, -0.45, 0.45);
        }
        const bC = vfOwBoden(cur[0] * s, cur[2] * s);
        nodes[i] = {
          cx: cur[0], cy: yC, cz: cur[2],
          lx, ly: yL, lz,
          rx: rxP, ry: yR, rz: rzP,
          nx: onBr ? (brHit ? brHit.nx : 0) : bC.nx,
          ny: onBr ? (brHit ? brHit.ny : 1) : bC.ny,
          nz: onBr ? (brHit ? brHit.nz : 0) : bC.nz,
          rxDir: rx, rzDir: rz,
          onBr,
          fade: endFade,
          sM: sAcc,
        };
      }

      const nSeg = closed ? nP : nP - 1;
      for (let i = 0; i < nSeg; i++) {
        const a = nodes[i];
        const b = nodes[(i + 1) % nP];
        const bS = (i === nP - 1 && closed) ? (a.sM + Math.hypot(b.cx - a.cx, b.cz - a.cz)) : b.sM;
        const midX = (a.cx + b.cx) * 0.5, midZ = (a.cz + b.cz) * 0.5;
        const bk = getBucket(roadBuckets, midX, midZ);
        const segBr = a.onBr || b.onBr;
        const segFlags = flags | (segBr ? 2 : 0);

        // Linke & rechte Fahrbahnhaelfte in sauberer CCW-Aufwaerts-Wicklung (+Y Normale!)
        pushRoadV(bk, a.lx * s, a.ly * s, a.lz * s, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, a.fade);
        pushRoadV(bk, a.cx * s, a.cy * s, a.cz * s, a.nx, a.ny, a.nz,  0, a.sM, sty, widthM, segFlags, a.fade);
        pushRoadV(bk, b.lx * s, b.ly * s, b.lz * s, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, b.fade);

        pushRoadV(bk, a.cx * s, a.cy * s, a.cz * s, a.nx, a.ny, a.nz,  0, a.sM, sty, widthM, segFlags, a.fade);
        pushRoadV(bk, b.cx * s, b.cy * s, b.cz * s, b.nx, b.ny, b.nz,  0, bS,   sty, widthM, segFlags, b.fade);
        pushRoadV(bk, b.lx * s, b.ly * s, b.lz * s, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, b.fade);

        pushRoadV(bk, a.cx * s, a.cy * s, a.cz * s, a.nx, a.ny, a.nz,  0, a.sM, sty, widthM, segFlags, a.fade);
        pushRoadV(bk, a.rx * s, a.ry * s, a.rz * s, a.nx, a.ny, a.nz,  1, a.sM, sty, widthM, segFlags, a.fade);
        pushRoadV(bk, b.cx * s, b.cy * s, b.cz * s, b.nx, b.ny, b.nz,  0, bS,   sty, widthM, segFlags, b.fade);

        pushRoadV(bk, a.rx * s, a.ry * s, a.rz * s, a.nx, a.ny, a.nz,  1, a.sM, sty, widthM, segFlags, a.fade);
        pushRoadV(bk, b.rx * s, b.ry * s, b.rz * s, b.nx, b.ny, b.nz,  1, bS,   sty, widthM, segFlags, b.fade);
        pushRoadV(bk, b.cx * s, b.cy * s, b.cz * s, b.nx, b.ny, b.nz,  0, bS,   sty, widthM, segFlags, b.fade);

        // Solide gefaste Rand-Boeschung (-0.24 m) an Asphaltstrassen -> keine schwebenden Kanten an Steilhaengen!
        if (isPaved && !segBr && a.fade > 0.85 && b.fade > 0.85) {
          const drop = 0.24;
          const outM = 0.35;
          const aLoX = (a.lx - a.rxDir * outM) * s, aLoZ = (a.lz - a.rzDir * outM) * s, aLoY = (a.ly - drop) * s;
          const bLoX = (b.lx - b.rxDir * outM) * s, bLoZ = (b.lz - b.rzDir * outM) * s, bLoY = (b.ly - drop) * s;
          pushRoadV(bk, aLoX, aLoY, aLoZ, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bk, a.lx * s, a.ly * s, a.lz * s, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bk, bLoX, bLoY, bLoZ, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bk, a.lx * s, a.ly * s, a.lz * s, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bk, b.lx * s, b.ly * s, b.lz * s, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bk, bLoX, bLoY, bLoZ, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, 1);

          const aRoX = (a.rx + a.rxDir * outM) * s, aRoZ = (a.rz + a.rzDir * outM) * s, aRoY = (a.ry - drop) * s;
          const bRoX = (b.rx + b.rxDir * outM) * s, bRoZ = (b.rz + b.rzDir * outM) * s, bRoY = (b.ry - drop) * s;
          pushRoadV(bk, a.rx * s, a.ry * s, a.rz * s, a.nx, a.ny, a.nz, 1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bk, aRoX, aRoY, aRoZ, a.nx, a.ny, a.nz, 1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bk, b.rx * s, b.ry * s, b.rz * s, b.nx, b.ny, b.nz, 1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bk, aRoX, aRoY, aRoZ, a.nx, a.ny, a.nz, 1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bk, bRoX, bRoY, bRoZ, b.nx, b.ny, b.nz, 1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bk, b.rx * s, b.ry * s, b.rz * s, b.nx, b.ny, b.nz, 1, bS,   sty, widthM, segFlags, 1);
        }

        // 3D Autostrada-Mittel-Jersey-Barriere (trapezfoermig gefaster Beton)
        const ib = getBucket(infraBuckets, midX, midZ);
        if (sty === 1 && (closed || (i > 1 && i < nSeg - 2))) {
          const bw = 0.30, tw = 0.11, bh = 0.86;
          const aBL = [(a.cx - a.rxDir * bw) * s, a.cy * s, (a.cz - a.rzDir * bw) * s];
          const aBR = [(a.cx + a.rxDir * bw) * s, a.cy * s, (a.cz + a.rzDir * bw) * s];
          const aTL = [(a.cx - a.rxDir * tw) * s, (a.cy + bh) * s, (a.cz - a.rzDir * tw) * s];
          const aTR = [(a.cx + a.rxDir * tw) * s, (a.cy + bh) * s, (a.cz + a.rzDir * tw) * s];
          const bBL = [(b.cx - b.rxDir * bw) * s, b.cy * s, (b.cz - b.rzDir * bw) * s];
          const bBR = [(b.cx + b.rxDir * bw) * s, b.cy * s, (b.cz + b.rzDir * bw) * s];
          const bTL = [(b.cx - b.rxDir * tw) * s, (b.cy + bh) * s, (b.cz - b.rzDir * tw) * s];
          const bTR = [(b.cx + b.rxDir * tw) * s, (b.cy + bh) * s, (b.cz + b.rzDir * tw) * s];
          vfOwPropQuad(ib, aBL, bBL, bTL, aTL, colConcrete, 0.12, 0.90);
          vfOwPropQuad(ib, aTR, bTR, bBR, aBR, colConcrete, 0.12, 0.90);
          vfOwPropQuad(ib, aTL, bTL, bTR, aTR, [0.78, 0.77, 0.74], 0.15, 1.0);
        }

        // Armco-Stahlleitplanken auf Autostrada-Raendern & steilen Passo-Alto-Abgruenden
        if ((sty === 1 || sty === 3) && !segBr && !isTunnel) {
          for (let side = -1; side <= 1; side += 2) {
            const sxA = side < 0 ? a.lx : a.rx, szA = side < 0 ? a.lz : a.rz, syA = side < 0 ? a.ly : a.ry;
            const sxB = side < 0 ? b.lx : b.rx, szB = side < 0 ? b.lz : b.rz, syB = side < 0 ? b.ly : b.ry;
            const probeX = (sxA + sxB) * 0.5 + side * a.rxDir * 3.5;
            const probeZ = (szA + szB) * 0.5 + side * a.rzDir * 3.5;
            const needRail = (sty === 1) || (vfOwTerrainHeightM(D, probeX, probeZ) < (syA + syB) * 0.5 - 1.1);
            if (!needRail) continue;
            const off = 0.25 * side;
            const r0 = 0.44, r1 = 0.76;
            const pA0 = [(sxA + a.rxDir * off) * s, (syA + r0) * s, (szA + a.rzDir * off) * s];
            const pA1 = [(sxA + a.rxDir * off) * s, (syA + r1) * s, (szA + a.rzDir * off) * s];
            const pB0 = [(sxB + b.rxDir * off) * s, (syB + r0) * s, (szB + b.rzDir * off) * s];
            const pB1 = [(sxB + b.rxDir * off) * s, (syB + r1) * s, (szB + b.rzDir * off) * s];
            if (side < 0) vfOwPropQuad(ib, pA0, pB0, pB1, pA1, colSteel, 0.55, 0.96);
            else vfOwPropQuad(ib, pB0, pA0, pA1, pB1, colSteel, 0.55, 0.96);
            // Leitplanken-Pfosten am Anfang jedes Segments
            const pw = 0.08;
            const px0 = (sxA + a.rxDir * (off + side * 0.06)) * s;
            const pz0 = (szA + a.rzDir * (off + side * 0.06)) * s;
            const tdx = (sxB - sxA), tdz = (szB - szA), tl2 = Math.hypot(tdx, tdz) || 1;
            const uxP = (tdx / tl2) * pw * s, uzP = (tdz / tl2) * pw * s;
            vfOwPropQuad(ib,
              [px0 - uxP, (syA - 0.1) * s, pz0 - uzP],
              [px0 + uxP, (syA - 0.1) * s, pz0 + uzP],
              [px0 + uxP, (syA + 0.78) * s, pz0 + uzP],
              [px0 - uxP, (syA + 0.78) * s, pz0 - uzP],
              colPost, 0.42, 0.85
            );
          }
        }
      }
    }

    // 2. Viadukt-Bruecken (Kastentraeger-Unterbau + Bruestungen + Stahl-Handlauf + Betonpfeiler bis in den Grund!)
    const bridges = Array.isArray(D.bridges) ? D.bridges : [];
    for (let bi = 0; bi < bridges.length; bi++) {
      const br = bridges[bi];
      if (!br || !Array.isArray(br.pts) || br.pts.length < 2) continue;
      const pts = resamplePts(br.pts, false, 15);
      const hw = ((Number.isFinite(br.width) && br.width > 1 ? br.width : 11.0) * 0.5) + 0.35;
      let pierAcc = 22;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz);
        if (segL < 0.2) continue;
        const rx = -dz / segL, rz = dx / segL;
        const midX = (a[0] + b[0]) * 0.5, midZ = (a[2] + b[2]) * 0.5;
        const ib = getBucket(infraBuckets, midX, midZ);

        // Kastentraeger-Seiten, Unterseite (-2.1 m) & solider Beton-Deck-Ruecken (-0.02 m)
        const deckD = 2.1, botHw = hw * 0.68;
        const aTL = [(a[0] - rx * hw) * s, (a[1] - 0.02) * s, (a[2] - rz * hw) * s];
        const aTR = [(a[0] + rx * hw) * s, (a[1] - 0.02) * s, (a[2] + rz * hw) * s];
        const bTL = [(b[0] - rx * hw) * s, (b[1] - 0.02) * s, (b[2] - rz * hw) * s];
        const bTR = [(b[0] + rx * hw) * s, (b[1] - 0.02) * s, (b[2] + rz * hw) * s];
        const aBL = [(a[0] - rx * botHw) * s, (a[1] - deckD) * s, (a[2] - rz * botHw) * s];
        const aBR = [(a[0] + rx * botHw) * s, (a[1] - deckD) * s, (a[2] + rz * botHw) * s];
        const bBL = [(b[0] - rx * botHw) * s, (b[1] - deckD) * s, (b[2] - rz * botHw) * s];
        const bBR = [(b[0] + rx * botHw) * s, (b[1] - deckD) * s, (b[2] + rz * botHw) * s];
        vfOwPropQuad(ib, aTL, aTR, bTR, bTL, [0.54, 0.54, 0.53], 0.14, 0.92);
        vfOwPropQuad(ib, aBL, bBL, bTL, aTL, colConcreteDark, 0.10, 0.80);
        vfOwPropQuad(ib, aTR, bTR, bBR, aBR, colConcreteDark, 0.10, 0.80);
        vfOwPropQuad(ib, aBR, bBR, bBL, aBL, [0.42, 0.42, 0.40], 0.08, 0.62);

        // Linke & Rechte Beton-Bruestungen (+1.05 m)
        for (let side = -1; side <= 1; side += 2) {
          const inO = side * (hw - 0.32), outO = side * (hw + 0.12);
          const pH = 1.05;
          const aI0 = [(a[0] + rx * inO) * s, a[1] * s, (a[2] + rz * inO) * s];
          const bI0 = [(b[0] + rx * inO) * s, b[1] * s, (b[2] + rz * inO) * s];
          const aI1 = [(a[0] + rx * inO) * s, (a[1] + pH) * s, (a[2] + rz * inO) * s];
          const bI1 = [(b[0] + rx * inO) * s, (b[1] + pH) * s, (b[2] + rz * inO) * s];
          const aO0 = [(a[0] + rx * outO) * s, a[1] * s, (a[2] + rz * outO) * s];
          const bO0 = [(b[0] + rx * outO) * s, b[1] * s, (b[2] + rz * outO) * s];
          const aO1 = [(a[0] + rx * outO) * s, (a[1] + pH) * s, (a[2] + rz * outO) * s];
          const bO1 = [(b[0] + rx * outO) * s, (b[1] + pH) * s, (b[2] + rz * outO) * s];
          if (side < 0) {
            vfOwPropQuad(ib, aO0, bO0, bO1, aO1, colConcrete, 0.14, 0.94);
            vfOwPropQuad(ib, bI0, aI0, aI1, bI1, colConcrete, 0.14, 0.94);
            vfOwPropQuad(ib, aO1, bO1, bI1, aI1, [0.78, 0.77, 0.74], 0.18, 1.0);
          } else {
            vfOwPropQuad(ib, bO0, aO0, aO1, bO1, colConcrete, 0.14, 0.94);
            vfOwPropQuad(ib, aI0, bI0, bI1, aI1, colConcrete, 0.14, 0.94);
            vfOwPropQuad(ib, aI1, bI1, bO1, aO1, [0.78, 0.77, 0.74], 0.18, 1.0);
          }
        }

        // Bruecken-Pfeiler alle 45 m bis tief in den Meeres-/Talboden
        pierAcc -= segL;
        if (pierAcc <= 0 && i < pts.length - 2) {
          pierAcc = 45;
          const groundM = Math.min(vfOwTerrainHeightM(D, b[0], b[2]) - 4.0, b[1] - 3.5);
          if (b[1] - groundM > 2.2) {
            const topY = (b[1] - deckD + 0.2) * s;
            const botY = groundM * s;
            const txP = dx / segL, tzP = dz / segL;
            // Zwei schlanke Stahlbeton-Saeulen + Hammerkopf-Kapitell
            for (let ps = -1; ps <= 1; ps += 2) {
              const pcx = b[0] + rx * (ps * botHw * 0.56);
              const pcz = b[2] + rz * (ps * botHw * 0.56);
              const pw = 1.05, pd = 1.35;
              const c0 = [(pcx - rx * pw - txP * pd) * s, botY, (pcz - rz * pw - tzP * pd) * s];
              const c1 = [(pcx + rx * pw - txP * pd) * s, botY, (pcz + rz * pw - tzP * pd) * s];
              const c2 = [(pcx + rx * pw + txP * pd) * s, botY, (pcz + rz * pw + tzP * pd) * s];
              const c3 = [(pcx - rx * pw + txP * pd) * s, botY, (pcz - rz * pw + tzP * pd) * s];
              const t0 = [(pcx - rx * pw * 0.85 - txP * pd * 0.85) * s, topY, (pcz - rz * pw * 0.85 - tzP * pd * 0.85) * s];
              const t1 = [(pcx + rx * pw * 0.85 - txP * pd * 0.85) * s, topY, (pcz + rz * pw * 0.85 - tzP * pd * 0.85) * s];
              const t2 = [(pcx + rx * pw * 0.85 + txP * pd * 0.85) * s, topY, (pcz + rz * pw * 0.85 + tzP * pd * 0.85) * s];
              const t3 = [(pcx - rx * pw * 0.85 + txP * pd * 0.85) * s, topY, (pcz - rz * pw * 0.85 + tzP * pd * 0.85) * s];
              vfOwPropQuad(ib, c0, c1, t1, t0, colConcreteDark, 0.10, 0.78);
              vfOwPropQuad(ib, c1, c2, t2, t1, colConcrete, 0.10, 0.86);
              vfOwPropQuad(ib, c2, c3, t3, t2, colConcreteDark, 0.10, 0.78);
              vfOwPropQuad(ib, c3, c0, t0, t3, colConcrete, 0.10, 0.86);
            }
          }
        }
      }
    }

    // 3. Tunnel-Gewoelbe (mit warm leuchtenden Decken-Lichtbaendern!) & Steinschlag-Galerien (offene Pfeilerseite!)
    const tunnels = Array.isArray(D.tunnels) ? D.tunnels : [];
    const colTunnelIn = [0.24, 0.24, 0.25];
    const colTunnelOut = [0.58, 0.56, 0.52];
    const colLightWarm = [1.0, 0.88, 0.64];

    for (let ti = 0; ti < tunnels.length; ti++) {
      const tn = tunnels[ti];
      if (!tn || !Array.isArray(tn.pts) || tn.pts.length < 2) continue;
      const isGallery = String(tn.kind || '').toLowerCase() === 'gallery';
      const pts = resamplePts(tn.pts, false, isGallery ? 9 : 12);
      const hw = ((Number.isFinite(tn.width) && tn.width > 2 ? tn.width : 11.0) * 0.5) + 0.6;
      const hh = Number.isFinite(tn.height) && tn.height > 2.5 ? tn.height : 5.8;

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz);
        if (segL < 0.2) continue;
        const rx = -dz / segL, rz = dx / segL;
        const midX = (a[0] + b[0]) * 0.5, midZ = (a[2] + b[2]) * 0.5;
        const ib = getBucket(infraBuckets, midX, midZ);

        if (!isGallery) {
          // Halbkreis-Tunnelgewoelbe (10 glatte Segmente) + aeusserer Betonmantel + leuchtendes Decken-Lichtband
          const nArc = 10;
          const thick = 0.72;
          for (let k = 0; k < nArc; k++) {
            const ang0 = (k / nArc) * Math.PI;
            const ang1 = ((k + 1) / nArc) * Math.PI;
            const c0 = -Math.cos(ang0), s0 = Math.sin(ang0);
            const c1 = -Math.cos(ang1), s1 = Math.sin(ang1);
            // Innenschale (zum Fahrer gerichtet)
            const iA0 = [(a[0] + rx * (c0 * hw)) * s, (a[1] + s0 * hh) * s, (a[2] + rz * (c0 * hw)) * s];
            const iA1 = [(a[0] + rx * (c1 * hw)) * s, (a[1] + s1 * hh) * s, (a[2] + rz * (c1 * hw)) * s];
            const iB0 = [(b[0] + rx * (c0 * hw)) * s, (b[1] + s0 * hh) * s, (b[2] + rz * (c0 * hw)) * s];
            const iB1 = [(b[0] + rx * (c1 * hw)) * s, (b[1] + s1 * hh) * s, (b[2] + rz * (c1 * hw)) * s];
            vfOwPropQuad(ib, iA0, iA1, iB1, iB0, colTunnelIn, 0.14, 0.52);

            // Aussenschale (Portal & Hanguebergang)
            const oA0 = [(a[0] + rx * (c0 * (hw + thick))) * s, (a[1] + s0 * (hh + thick)) * s, (a[2] + rz * (c0 * (hw + thick))) * s];
            const oA1 = [(a[0] + rx * (c1 * (hw + thick))) * s, (a[1] + s1 * (hh + thick)) * s, (a[2] + rz * (c1 * (hw + thick))) * s];
            const oB0 = [(b[0] + rx * (c0 * (hw + thick))) * s, (b[1] + s0 * (hh + thick)) * s, (b[2] + rz * (c0 * (hw + thick))) * s];
            const oB1 = [(b[0] + rx * (c1 * (hw + thick))) * s, (b[1] + s1 * (hh + thick)) * s, (b[2] + rz * (c1 * (hw + thick))) * s];
            vfOwPropQuad(ib, oA0, oB0, oB1, oA1, colTunnelOut, 0.12, 0.88);
            if (i === 0) vfOwPropQuad(ib, oA0, oA1, iA1, iA0, colConcrete, 0.14, 0.96);
            if (i === pts.length - 2) vfOwPropQuad(ib, iB0, iB1, oB1, oB0, colConcrete, 0.14, 0.96);
          }
          // Warm leuchtendes Decken-Lichtband im Scheitel (v = 2.45 -> Emissive!)
          const lw = 0.28;
          const lyA = (a[1] + hh - 0.12) * s, lyB = (b[1] + hh - 0.12) * s;
          vfOwPropQuad(ib,
            [(a[0] - rx * lw) * s, lyA, (a[2] - rz * lw) * s],
            [(a[0] + rx * lw) * s, lyA, (a[2] + rz * lw) * s],
            [(b[0] + rx * lw) * s, lyB, (b[2] + rz * lw) * s],
            [(b[0] - rx * lw) * s, lyB, (b[2] - rz * lw) * s],
            colLightWarm, 0.35, 2.45
          );
        } else {
          // Steinschlag-Galerie: Bergseite = massive Rueckwand, Talseite = rhythmische Betonpfeiler + schraeges Schutzdach!
          const hLeft = vfOwTerrainHeightM(D, midX - rx * (hw + 4), midZ - rz * (hw + 4));
          const hRight = vfOwTerrainHeightM(D, midX + rx * (hw + 4), midZ + rz * (hw + 4));
          const wallSide = hLeft >= hRight ? -1 : 1;
          const openSide = -wallSide;
          const rHigh = hh + 0.9, rLow = hh;
          // Rueckwand (Bergseite)
          const wA0 = [(a[0] + rx * wallSide * hw) * s, (a[1] - 0.3) * s, (a[2] + rz * wallSide * hw) * s];
          const wB0 = [(b[0] + rx * wallSide * hw) * s, (b[1] - 0.3) * s, (b[2] + rz * wallSide * hw) * s];
          const wA1 = [(a[0] + rx * wallSide * hw) * s, (a[1] + rHigh) * s, (a[2] + rz * wallSide * hw) * s];
          const wB1 = [(b[0] + rx * wallSide * hw) * s, (b[1] + rHigh) * s, (b[2] + rz * wallSide * hw) * s];
          vfOwPropQuad(ib, wA0, wB0, wB1, wA1, colConcreteDark, 0.10, 0.72);
          vfOwPropQuad(ib, wB0, wA0, wA1, wB1, colConcreteDark, 0.10, 0.72);
          // Schraeges Schwerbeton-Schutzdach (Decke + Oberseite)
          const roofOut = hw + 0.9;
          const dA_W = [(a[0] + rx * wallSide * roofOut) * s, (a[1] + rHigh) * s, (a[2] + rz * wallSide * roofOut) * s];
          const dB_W = [(b[0] + rx * wallSide * roofOut) * s, (b[1] + rHigh) * s, (b[2] + rz * wallSide * roofOut) * s];
          const dA_O = [(a[0] + rx * openSide * roofOut) * s, (a[1] + rLow) * s, (a[2] + rz * openSide * roofOut) * s];
          const dB_O = [(b[0] + rx * openSide * roofOut) * s, (b[1] + rLow) * s, (b[2] + rz * openSide * roofOut) * s];
          vfOwPropQuad(ib, dA_W, dB_W, dB_O, dA_O, colConcrete, 0.12, 0.95);
          vfOwPropQuad(ib, dB_W, dA_W, dA_O, dB_O, colConcreteDark, 0.10, 0.65);
          // Offener Beton-Stuetzpfeiler auf der Talseite je Segment (~9 m Rhythmus)
          const pcx = a[0] + rx * openSide * (hw - 0.15);
          const pcz = a[2] + rz * openSide * (hw - 0.15);
          const txP = dx / segL, tzP = dz / segL;
          const pw = 0.42, pd = 0.48;
          const y0 = (a[1] - 0.3) * s, y1 = (a[1] + rLow + 0.05) * s;
          const p0 = [(pcx - rx * pw - txP * pd) * s, y0, (pcz - rz * pw - tzP * pd) * s];
          const p1 = [(pcx + rx * pw - txP * pd) * s, y0, (pcz + rz * pw - tzP * pd) * s];
          const p2 = [(pcx + rx * pw + txP * pd) * s, y0, (pcz + rz * pw + tzP * pd) * s];
          const p3 = [(pcx - rx * pw + txP * pd) * s, y0, (pcz - rz * pw + tzP * pd) * s];
          const q0 = [p0[0], y1, p0[2]], q1 = [p1[0], y1, p1[2]], q2 = [p2[0], y1, p2[2]], q3 = [p3[0], y1, p3[2]];
          vfOwPropQuad(ib, p0, p1, q1, q0, colConcrete, 0.14, 0.92);
          vfOwPropQuad(ib, p1, p2, q2, q1, colConcreteDark, 0.14, 0.84);
          vfOwPropQuad(ib, p2, p3, q3, q2, colConcrete, 0.14, 0.92);
          vfOwPropQuad(ib, p3, p0, q0, q3, colConcreteDark, 0.14, 0.84);
          // Warmes Galerie-Deckenlicht (Emissive)
          if (i % 2 === 0) {
            const lx = (a[0] + b[0]) * 0.5, lz = (a[2] + b[2]) * 0.5;
            const ly = ((a[1] + b[1]) * 0.5 + hh + 0.25) * s;
            vfOwPropQuad(ib,
              [(lx - rx * 0.22 - txP * 1.1) * s, ly, (lz - rz * 0.22 - tzP * 1.1) * s],
              [(lx + rx * 0.22 - txP * 1.1) * s, ly, (lz + rz * 0.22 - tzP * 1.1) * s],
              [(lx + rx * 0.22 + txP * 1.1) * s, ly, (lz + rz * 0.22 + tzP * 1.1) * s],
              [(lx - rx * 0.22 + txP * 1.1) * s, ly, (lz - rz * 0.22 + tzP * 1.1) * s],
              colLightWarm, 0.35, 2.2
            );
          }
        }
      }
    }

    const finalize = (list, floatsPerV) => {
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (!b.verts.length) continue;
        const arr = new Float32Array(b.verts);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
        out.push({
          vbo,
          count: (arr.length / floatsPerV) | 0,
          box: [b.box[0] - 2, b.box[1] - 2, b.box[2] - 2, b.box[3] + 2, b.box[4] + 2, b.box[5] + 2],
        });
      }
      return out;
    };

    return {
      roadChunks: finalize(roadBuckets, 12),
      infraChunks: finalize(infraBuckets, 11),
    };
  }

  // ---- 5-Arten Mittelmeer-Wald (8x8 Frustum-Zellen, indexierte glatt-schattierte 3D-Baeume!) ----
  function vfOwWaldBauen(gl, D) {
    const trees = D.trees;
    if (!trees || !trees.count) return [];
    const s = VF_OW_MASSSTAB;
    const C = VF_OW_TREE_CELLS;
    const cellM = VF_OW_SIZE_M / C;
    const buckets = new Array(C * C);

    for (let i = 0; i < trees.count; i++) {
      const mx = trees.mx[i], mz = trees.mz[i];
      const cx = vfOwClamp(Math.floor((mx + VF_OW_HALF_M) / cellM), 0, C - 1);
      const cz = vfOwClamp(Math.floor((mz + VF_OW_HALF_M) / cellM), 0, C - 1);
      const ci = cz * C + cx;
      if (!buckets[ci]) buckets[ci] = [];
      buckets[ci].push(i);
    }

    const cells = [];

    const pushCyl = (vOut, iOut, bx, by, bz, r0, r1, h0, h1, leanX, leanZ, seg, colBot, colTop, swBot, swTop) => {
      const base = (vOut.length / 10) | 0;
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        vOut.push(bx + ca * r0, by + h0, bz + sa * r0, ca, 0.12, sa, colBot[0], colBot[1], colBot[2], swBot);
        vOut.push(bx + leanX + ca * r1, by + h1, bz + leanZ + sa * r1, ca, 0.18, sa, colTop[0], colTop[1], colTop[2], swTop);
      }
      for (let k = 0; k < seg; k++) {
        const n = (k + 1) % seg;
        const a0 = base + k * 2, a1 = a0 + 1, b0 = base + n * 2, b1 = b0 + 1;
        iOut.push(a0, a1, b0, b0, a1, b1);
      }
    };

    const pushCanopyDome = (vOut, iOut, cx, cy, cz, rx, ryBot, ryTop, seg, colBot, colMid, colTop, sw) => {
      const base = (vOut.length / 10) | 0;
      // Unterer Pol, mittlerer Ring, oberer Ring, Spitze -> weiche abgerundete 3D-Krone mit radialen Normalen
      vOut.push(cx, cy - ryBot, cz, 0, -1, 0, colBot[0], colBot[1], colBot[2], sw * 0.55);
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rJit = 0.90 + 0.18 * Math.sin(a * 3.0 + cx * 0.13);
        vOut.push(cx + ca * rx * rJit, cy, cz + sa * rx * rJit, ca * 0.92, 0.38, sa * 0.92, colMid[0], colMid[1], colMid[2], sw);
      }
      vOut.push(cx, cy + ryTop, cz, 0, 1, 0, colTop[0], colTop[1], colTop[2], sw * 1.1);
      const topIdx = base + 1 + seg;
      for (let k = 0; k < seg; k++) {
        const m0 = base + 1 + k, m1 = base + 1 + ((k + 1) % seg);
        iOut.push(base, m0, m1);
        iOut.push(m0, topIdx, m1);
      }
    };

    const addTreeMesh = (vOut, iOut, bx, by, bz, kind, sc, seed) => {
      const vTint = 0.88 + 0.24 * seed;
      const yaw = seed * Math.PI * 2;
      const bark = [0.34 * vTint, 0.24 * vTint, 0.16 * vTint];
      const barkTop = [0.42 * vTint, 0.30 * vTint, 0.20 * vTint];

      if (kind === 0) {
        // 0: Mediterrane Schirmpinie (Pinie / Pinus pinea) - hoher Stamm + breite 2-stufige Schirmkrone!
        const hT = 7.4 * sc * s;
        const lx = Math.cos(yaw) * 0.6 * sc * s, lz = Math.sin(yaw) * 0.6 * sc * s;
        pushCyl(vOut, iOut, bx, by - 0.3 * s, bz, 0.38 * sc * s, 0.24 * sc * s, 0, hT, lx, lz, 6, bark, barkTop, 0.0, 0.28);
        const cBot = [0.14 * vTint, 0.26 * vTint, 0.11 * vTint];
        const cMid = [0.22 * vTint, 0.40 * vTint, 0.16 * vTint];
        const cTop = [0.34 * vTint, 0.50 * vTint, 0.20 * vTint];
        pushCanopyDome(vOut, iOut, bx + lx, by + hT * 0.96, bz + lz, 4.4 * sc * s, 0.95 * sc * s, 1.85 * sc * s, 8, cBot, cMid, cTop, 0.95);
        pushCanopyDome(vOut, iOut, bx + lx * 0.5 - lz * 0.8, by + hT * 1.08, bz + lz * 0.5 + lx * 0.8, 3.0 * sc * s, 0.7 * sc * s, 1.45 * sc * s, 7, cBot, cMid, cTop, 1.0);
      } else if (kind === 1) {
        // 1: Toskanische Zypresse - schlanke Flammen-Silhouette mit 3 weichen Etagen!
        const hT = 10.2 * sc * s;
        pushCyl(vOut, iOut, bx, by - 0.2 * s, bz, 0.22 * sc * s, 0.10 * sc * s, 0, hT * 0.35, 0, 0, 5, bark, bark, 0.0, 0.12);
        const cBot = [0.10 * vTint, 0.21 * vTint, 0.12 * vTint];
        const cMid = [0.15 * vTint, 0.31 * vTint, 0.17 * vTint];
        const cTop = [0.24 * vTint, 0.40 * vTint, 0.21 * vTint];
        pushCanopyDome(vOut, iOut, bx, by + hT * 0.30, bz, 1.18 * sc * s, 1.1 * sc * s, 2.8 * sc * s, 7, cBot, cMid, cTop, 0.45);
        pushCanopyDome(vOut, iOut, bx, by + hT * 0.58, bz, 1.02 * sc * s, 1.1 * sc * s, 2.9 * sc * s, 7, cBot, cMid, cTop, 0.78);
        pushCanopyDome(vOut, iOut, bx, by + hT * 0.84, bz, 0.66 * sc * s, 0.8 * sc * s, 2.3 * sc * s, 6, cBot, cMid, cTop, 1.05);
      } else if (kind === 2) {
        // 2: Mediterraner Olivenbaum - knorriger silbergrauer Stamm + 3 runde silbergruene Kronenpolster
        const hT = 3.2 * sc * s;
        const gBark = [0.42 * vTint, 0.40 * vTint, 0.36 * vTint];
        pushCyl(vOut, iOut, bx, by - 0.2 * s, bz, 0.36 * sc * s, 0.24 * sc * s, 0, hT, Math.cos(yaw) * 0.3 * sc * s, Math.sin(yaw) * 0.3 * sc * s, 6, gBark, gBark, 0.0, 0.18);
        const cBot = [0.24 * vTint, 0.34 * vTint, 0.21 * vTint];
        const cMid = [0.38 * vTint, 0.48 * vTint, 0.31 * vTint];
        const cTop = [0.54 * vTint, 0.60 * vTint, 0.42 * vTint];
        pushCanopyDome(vOut, iOut, bx, by + hT * 1.05, bz, 2.75 * sc * s, 1.05 * sc * s, 1.75 * sc * s, 8, cBot, cMid, cTop, 0.72);
        pushCanopyDome(vOut, iOut, bx + Math.cos(yaw) * 1.3 * sc * s, by + hT * 0.92, bz + Math.sin(yaw) * 1.3 * sc * s, 1.95 * sc * s, 0.85 * sc * s, 1.35 * sc * s, 6, cBot, cMid, cTop, 0.80);
      } else if (kind === 3) {
        // 3: Alpine Bergfichte (Passo Alto) - 4 gestufte dichte Nadel-Etagen
        const hT = 11.4 * sc * s;
        pushCyl(vOut, iOut, bx, by - 0.3 * s, bz, 0.32 * sc * s, 0.12 * sc * s, 0, hT * 0.5, 0, 0, 5, [0.28, 0.20, 0.14], [0.26, 0.19, 0.14], 0.0, 0.15);
        const cBot = [0.09 * vTint, 0.19 * vTint, 0.11 * vTint];
        const cMid = [0.14 * vTint, 0.29 * vTint, 0.16 * vTint];
        const cTop = [0.22 * vTint, 0.38 * vTint, 0.20 * vTint];
        for (let tier = 0; tier < 4; tier++) {
          const tf = tier / 3;
          const rT = (2.85 - tf * 1.75) * sc * s;
          const yT = by + (2.4 + tf * 6.4) * sc * s;
          pushCanopyDome(vOut, iOut, bx, yT, bz, rT, 0.45 * sc * s, (2.6 - tf * 0.4) * sc * s, 7, cBot, cMid, cTop, 0.35 + tf * 0.65);
        }
      } else {
        // 4: Kuestenpalme - geschwungener geringelter Stamm + 7 boegenfoermige 3D-Palmwedel!
        const hT = 8.2 * sc * s;
        const dx1 = Math.cos(yaw) * 0.9 * sc * s, dz1 = Math.sin(yaw) * 0.9 * sc * s;
        const dx2 = Math.cos(yaw) * 1.9 * sc * s, dz2 = Math.sin(yaw) * 1.9 * sc * s;
        const pBark = [0.46 * vTint, 0.37 * vTint, 0.26 * vTint];
        pushCyl(vOut, iOut, bx, by - 0.3 * s, bz, 0.34 * sc * s, 0.25 * sc * s, 0, hT * 0.52, dx1, dz1, 6, pBark, pBark, 0.0, 0.22);
        pushCyl(vOut, iOut, bx + dx1, by + hT * 0.50, bz + dz1, 0.25 * sc * s, 0.18 * sc * s, 0, hT * 0.50, dx2 - dx1, dz2 - dz1, 6, pBark, [0.42, 0.34, 0.24], 0.22, 0.62);
        const cx = bx + dx2, cy = by + hT, cz = bz + dz2;
        const fCol0 = [0.22 * vTint, 0.42 * vTint, 0.14 * vTint];
        const fCol1 = [0.34 * vTint, 0.56 * vTint, 0.19 * vTint];
        const nFronds = 7;
        for (let f = 0; f < nFronds; f++) {
          const fa = yaw + (f / nFronds) * Math.PI * 2;
          const ca = Math.cos(fa), sa = Math.sin(fa);
          const px = -sa, pz = ca;
          const fLen = (3.4 + (f % 2) * 0.5) * sc * s;
          const fW = 0.58 * sc * s;
          const base = (vOut.length / 10) | 0;
          // Basis -> gewolbte Mitte -> haengende Spitze (je 2 Dreiecke mit sauberer Normale)
          vOut.push(cx, cy, cz, 0, 1, 0, fCol0[0], fCol0[1], fCol0[2], 0.65);
          vOut.push(cx + ca * fLen * 0.52 - px * fW, cy + 0.72 * sc * s, cz + sa * fLen * 0.52 - pz * fW, -px * 0.25, 0.92, -pz * 0.25, fCol1[0], fCol1[1], fCol1[2], 0.95);
          vOut.push(cx + ca * fLen * 0.52 + px * fW, cy + 0.72 * sc * s, cz + sa * fLen * 0.52 + pz * fW,  px * 0.25, 0.92,  pz * 0.25, fCol1[0], fCol1[1], fCol1[2], 0.95);
          vOut.push(cx + ca * fLen, cy - 0.55 * sc * s, cz + sa * fLen, ca * 0.4, 0.85, sa * 0.4, fCol1[0] * 1.08, fCol1[1] * 1.08, fCol1[2], 1.25);
          iOut.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          iOut.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }
    };

    // Pro Zelle in Uint16-sichere Teil-Batches (max. ~56.000 Vertices) backen
    for (let ci = 0; ci < buckets.length; ci++) {
      const list = buckets[ci];
      if (!list || !list.length) continue;
      let vOut = [], iOut = [];
      let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;

      const flushBatch = () => {
        if (!iOut.length) return;
        const vArr = new Float32Array(vOut);
        const iArr = new Uint16Array(iOut);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, vArr, gl.STATIC_DRAW);
        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iArr, gl.STATIC_DRAW);
        cells.push({
          vbo, ibo, idxCount: iArr.length,
          box: [bx0 - 6 * s, by0 - 2 * s, bz0 - 6 * s, bx1 + 6 * s, by1 + 15 * s, bz1 + 6 * s],
        });
        vOut = []; iOut = [];
        bx0 = Infinity; by0 = Infinity; bz0 = Infinity; bx1 = -Infinity; by1 = -Infinity; bz1 = -Infinity;
      };

      for (let k = 0; k < list.length; k++) {
        const ti = list[k];
        const wx = trees.mx[ti] * s;
        const wy = trees.yM[ti] * s;
        const wz = trees.mz[ti] * s;
        if (wx < bx0) bx0 = wx; if (wx > bx1) bx1 = wx;
        if (wy < by0) by0 = wy; if (wy > by1) by1 = wy;
        if (wz < bz0) bz0 = wz; if (wz > bz1) bz1 = wz;
        addTreeMesh(vOut, iOut, wx, wy, wz, trees.kind[ti], trees.scale[ti], vfOwHash2(ti, trees.kind[ti] * 17 + 3));
        if ((vOut.length / 10) > 56000) flushBatch();
      }
      flushBatch();
    }
    return cells;
  }

  // =========================================================================
  // 6. LAZY-STREAMING REGIONALER 3D-SZENEN-KACHELN (szene_chunks/c_tx_tz.bin)
  // =========================================================================

  function vfOwSzeneStreamUpdate(gl, O, auge) {
    if (!O || !O.szeneTiles || !O.szeneTiles.length || typeof fetch !== 'function') return;
    if (typeof VF !== 'undefined' && VF && (VF.umwPass || VF.spiegelPass)) return;
    if (O.szeneInFlight >= 2) return;

    const ax = auge ? auge[0] : 0, az = auge ? auge[2] : 0;
    const maxDistW = 1600 * VF_OW_MASSSTAB;
    const maxDist2 = maxDistW * maxDistW;

    let bestTile = null, bestD2 = maxDist2;
    for (let i = 0; i < O.szeneTiles.length; i++) {
      const tile = O.szeneTiles[i];
      if (tile.state !== 'idle') continue;
      const d2 = typeof vfBoxDist2XZ === 'function'
        ? vfBoxDist2XZ(tile.box, ax, az)
        : ((ax < tile.box[0] ? tile.box[0] - ax : (ax > tile.box[3] ? ax - tile.box[3] : 0)) ** 2
          + (az < tile.box[2] ? tile.box[2] - az : (az > tile.box[5] ? az - tile.box[5] : 0)) ** 2);
      if (d2 < bestD2) { bestD2 = d2; bestTile = tile; }
    }

    if (!bestTile) return;
    bestTile.state = 'loading';
    O.szeneInFlight++;

    fetch(bestTile.file, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) return null;
      return r.arrayBuffer();
    }).then((buf) => {
      O.szeneInFlight = Math.max(0, O.szeneInFlight - 1);
      if (O.disposed || !gl || (gl.isContextLost && gl.isContextLost())) {
        bestTile.state = 'empty';
        return;
      }
      if (!buf || buf.byteLength < 132) {
        bestTile.state = 'empty';
        return;
      }
      const f32 = vfOwReadF32LE(buf);
      const triVerts = Math.floor(f32.length / 33) * 3;
      if (triVerts <= 0) {
        bestTile.state = 'empty';
        return;
      }
      const sub = (triVerts * 11 === f32.length) ? f32 : f32.subarray(0, triVerts * 11);
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < sub.length; i += 11) {
        const vx = sub[i], vy = sub[i + 1], vz = sub[i + 2];
        if (vx < x0) x0 = vx; if (vx > x1) x1 = vx;
        if (vy < y0) y0 = vy; if (vy > y1) y1 = vy;
        if (vz < z0) z0 = vz; if (vz > z1) z1 = vz;
      }
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, sub, gl.STATIC_DRAW);
      bestTile.vbo = vbo;
      bestTile.count = triVerts;
      bestTile.box = [x0 - 2, y0 - 2, z0 - 2, x1 + 2, y1 + 2, z1 + 2];
      bestTile.state = 'ready';
    }).catch(() => {
      O.szeneInFlight = Math.max(0, O.szeneInFlight - 1);
      bestTile.state = 'empty';
    });
  }

  // =========================================================================
  // 6B. COSTA CORSA CHALLENGES: 6 FILMREFERENZ-3D-BLITZER, 12 HOLZKISTEN MIT
  //     ECHTZEIT-SPLITTERPHYSIK & 3 LIVE ROAMING SKETCHFAB HERO CARS
  // =========================================================================

  var VF_OW_BLITZER_SPECS = [
    { id: 'blitzer_corniche',  name: 'Küsten-Corniche',  roadId: 'coastal_corniche', frac: 0.60, side: 1 },
    { id: 'blitzer_auto_west', name: 'Autostrada West',  roadId: 'autostrada_ring',  frac: 0.22, side: 1 },
    { id: 'blitzer_auto_est',  name: 'Autostrada Ost',   roadId: 'autostrada_ring',  frac: 0.80, side: 1 },
    { id: 'blitzer_centrale',  name: 'Via Centrale',     roadId: 'via_centrale',     frac: 0.60, side: 1 },
    { id: 'blitzer_aerodromo', name: 'Aerodromo Piste',  roadId: 'aero_runway',      frac: 0.50, side: 1 },
    { id: 'blitzer_passo',     name: 'Passo Alto Nord',  roadId: 'passo_west_touge', frac: 0.12, side: 1 },
  ];

  var VF_OW_KISTEN_SPECS = [
    { id: 'kiste_marina',     name: 'Porto Corsa Mole',     roadId: 'porto_harbor_mole',    frac: 0.25, sideOff:  0.0 },
    { id: 'kiste_piazza',     name: 'Piazza del Porto',     roadId: 'porto_piazza_rbt',     frac: 0.25, sideOff:  8.5 },
    { id: 'kiste_borgo',      name: 'Borgo Antico',         roadId: 'porto_oldtown_cobble', frac: 0.35, sideOff:  5.5 },
    { id: 'kiste_baia',       name: 'Baia Causeway',        roadId: 'bay_shore_road',       frac: 0.45, sideOff: -6.5 },
    { id: 'kiste_faro',       name: 'Isola del Faro',       roadId: 'faro_island_loop',     frac: 0.50, sideOff: -6.0 },
    { id: 'kiste_hangar',     name: 'Aerodromo Hangar',     roadId: 'aero_taxiway',         frac: 0.45, sideOff:-10.5 },
    { id: 'kiste_paddock',    name: 'Club Circuit Paddock', roadId: 'aero_club_circuit',    frac: 0.12, sideOff:  8.5 },
    { id: 'kiste_valle_br',   name: 'Valle Pini Brücke',    roadId: 'valle_rally_main',     frac: 0.15, sideOff:  6.0 },
    { id: 'kiste_valle_camp', name: 'Valle Pini Forstcamp', roadId: 'valle_rally_main',     frac: 0.55, sideOff: -6.0 },
    { id: 'kiste_mx_entry',   name: 'Dune & Dirt MX',       roadId: 'mx_track_main',        frac: 0.12, sideOff:  8.0 },
    { id: 'kiste_vigneti',    name: 'Vigneti Aussicht',     roadId: 'vineyard_ridge',       frac: 0.50, sideOff:  5.5 },
    { id: 'kiste_passo',      name: 'Passo Alto Belvedere', roadId: 'passo_nw_belvedere',   frac: 0.45, sideOff: -6.0 },
  ];

  var VF_OW_HERO_SPECS = [
    // Blitzer-Trio (Riviera Supercars)
    { id: 'testa84',    name: 'Bellini Rossa V12',       speedMs: 25.0, wheelR: 0.33, phaseFrac: 0.08, laneIds: ['tl_bay_scenic_1', 'tl_auto_cw_slow'],  roadIds: ['bay_shore_road', 'autostrada_ring'] },
    { id: 'carreragt',  name: 'Schwaben V10 Spyder',     speedMs: 28.5, wheelR: 0.34, phaseFrac: 0.31, laneIds: ['tl_faro_1', 'tl_grand_coast_2'],       roadIds: ['faro_island_loop', 'coastal_corniche'] },
    { id: 'corsa40',    name: 'Bellini Quaranta V8',     speedMs: 27.5, wheelR: 0.33, phaseFrac: 0.14, laneIds: ['tl_grand_coast_1', 'tl_auto_cw_fast'], roadIds: ['coastal_corniche', 'autostrada_ring'] },
    // Holzkisten-Trio (Riviera Classics & Offroad)
    { id: 'cinque65',   name: 'Piccolo Riviera',         speedMs: 13.5, wheelR: 0.27, phaseFrac: 0.22, laneIds: ['tl_oldtown_cobble', 'tl_porto_ring_ccw'], roadIds: ['porto_oldtown_cobble', 'porto_corso_w'] },
    { id: 'dune4x4',    name: 'Canyon 4x4 Open-Top',     speedMs: 18.0, wheelR: 0.40, phaseFrac: 0.55, laneIds: ['tl_canyon_1', 'tl_bay_scenic_2'],      roadIds: ['valle_rally_main', 'bay_shore_road'] },
    { id: 'highland90', name: 'Caledonia 90 Expedition', speedMs: 17.0, wheelR: 0.38, phaseFrac: 0.42, laneIds: ['tl_alpine_grand_1', 'tl_vineyard_1'],  roadIds: ['passo_west_touge', 'vineyard_south'] },
    // Takedown-Trio (Heavy Bullbar, Baja & Muscle)
    { id: 'g63ram',     name: 'Alpenkraft V8 Bullbar',   speedMs: 21.0, wheelR: 0.39, phaseFrac: 0.77, laneIds: ['tl_porto_ring_cw', 'tl_vineyard_2'],   roadIds: ['porto_via_porto_n', 'vineyard_ridge'] },
    { id: 'bajatrx',    name: 'Baja Apex V8 Pickup',     speedMs: 22.0, wheelR: 0.44, phaseFrac: 0.86, laneIds: ['tl_canyon_2', 'tl_west_comm_2'],       roadIds: ['via_centrale', 'valle_rally_main'] },
    { id: 'charger70',  name: 'Ironblock 70 Blower V8',  speedMs: 23.5, wheelR: 0.35, phaseFrac: 0.68, laneIds: ['tl_west_comm_1', 'tl_auto_ccw_fast'],  roadIds: ['via_centrale', 'autostrada_ring'] },
  ];

  function vfOwFindeStrasse(D, roadId, fallbackIdx) {
    const roads = (D && Array.isArray(D.roads)) ? D.roads : [];
    for (let i = 0; i < roads.length; i++) {
      if (roads[i] && roads[i].id === roadId && Array.isArray(roads[i].pts) && roads[i].pts.length >= 2) {
        return roads[i];
      }
    }
    if (roads.length > 0) {
      const idx = Math.abs(fallbackIdx | 0) % roads.length;
      if (roads[idx] && Array.isArray(roads[idx].pts) && roads[idx].pts.length >= 2) return roads[idx];
    }
    return null;
  }

  function vfOwMinVerkehrSpurAbstand(D, mx, mz) {
    const lanes = (D && Array.isArray(D.trafficLanes)) ? D.trafficLanes : [];
    let best2 = Infinity;
    for (let li = 0; li < lanes.length; li++) {
      const l = lanes[li];
      if (!l || !Array.isArray(l.pts) || l.pts.length < 2) continue;
      const pts = l.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (!a || !b) continue;
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const l2 = dx * dx + dz * dz;
        const t = l2 > 1e-4 ? vfOwClamp(((mx - a[0]) * dx + (mz - a[2]) * dz) / l2, 0, 1) : 0;
        const ex = mx - (a[0] + dx * t);
        const ez = mz - (a[2] + dz * t);
        const d2 = ex * ex + ez * ez;
        if (d2 < best2) best2 = d2;
      }
    }
    return Math.sqrt(best2);
  }

  function vfOwChallengesBauen(D) {
    if (!D || !D.heightM) return;
    const prevDaten = vfOwDaten;
    vfOwDaten = D;
    const s = VF_OW_MASSSTAB;
    const st = vfCcStateHolen();
    const blitzer = [];
    const kisten = [];

    // 1. 6 Filmreferenz-3D-Blitzer dynamisch exakt neben 6 schnellen Strassen platzieren
    for (let bi = 0; bi < VF_OW_BLITZER_SPECS.length; bi++) {
      const sp = VF_OW_BLITZER_SPECS[bi];
      const rd = vfOwFindeStrasse(D, sp.roadId, bi);
      let chosen = null;
      if (rd && rd.pts.length >= 2) {
        const pts = rd.pts;
        const nP = pts.length;
        const hw = (Number.isFinite(rd.width) && rd.width > 2 ? rd.width : 9.0) * 0.5;
        const sideOff = hw + 1.95;
        const baseIdx = vfOwClamp(Math.floor(sp.frac * (nP - 1)), 1, Math.max(1, nP - 2));
        const maxScan = Math.min(nP - 1, 80);

        for (let step = 0; step <= maxScan; step++) {
          const candIdxs = step === 0 ? [baseIdx] : [baseIdx + step, baseIdx - step];
          for (let ci = 0; ci < candIdxs.length; ci++) {
            const idx = candIdxs[ci];
            if (idx < 0 || idx >= nP - 1) continue;
            const a = pts[idx], b = pts[idx + 1];
            if (!a || !b) continue;
            const dx = b[0] - a[0], dz = b[2] - a[2];
            const segL = Math.hypot(dx, dz);
            if (segL < 0.5) continue;
            const tx = dx / segL, tz = dz / segL;
            const rx = -tz, rz = tx;
            const side = sp.side || 1;
            const pmx = a[0] + rx * side * sideOff;
            const pmz = a[2] + rz * side * sideOff;
            const tC = vfOwTerrainHeightM(D, a[0], a[2]);
            const brC = vfOwBrueckePruefen(D, a[0], a[2], tC);
            if ((brC && brC.zM > tC + 1.0) || Math.abs(a[1] - tC) > 1.25) continue; // nicht auf erhoehter Bruecke oder im Tunnel
            const gSide = vfOwBoden(pmx * s, pmz * s);
            if (gSide.inWater || gSide.mat === 0 || gSide.zM < 0.5) continue;
            if (Math.abs(gSide.zM - tC) > 1.35) continue;
            // Kamera-Optik blickt direkt in Richtung Gegen-/ankommenden Verkehr (-tx, -tz)
            const fwdX = -tx, fwdZ = -tz;
            const headingDeg = (Math.atan2(fwdX, -fwdZ) * 180 / Math.PI + 360) % 360;
            chosen = {
              id: sp.id,
              name: sp.name,
              roadId: rd.id || sp.roadId,
              mx: pmx,
              yM: gSide.zM,
              mz: pmz,
              xW: pmx * s,
              yW: gSide.zM * s,
              zW: pmz * s,
              passMx: a[0],
              passMz: a[2],
              passXW: a[0] * s,
              passZW: a[2] * s,
              roadOffsetM: sideOff,
              fwdX,
              fwdZ,
              headingDeg,
              cooldown: 0,
              flashT: 0,
              triggered: st.blitzer.indexOf(sp.id) >= 0,
            };
            break;
          }
          if (chosen) break;
        }
      }
      if (!chosen) {
        // Fallback am ersten trockenen Rettungspunkt (sollte bei realer roads.json nie greifen)
        const rp = (D.rescuePts && D.rescuePts.length) ? D.rescuePts[(bi * 7) % D.rescuePts.length] : { x: 400 + bi * 80, z: 1200, h: 90 };
        const pmx = rp.x + 6.5, pmz = rp.z;
        const gSide = vfOwBoden(pmx * s, pmz * s);
        chosen = {
          id: sp.id, name: sp.name, roadId: sp.roadId,
          mx: pmx, yM: Math.max(1.0, gSide.zM), mz: pmz,
          xW: pmx * s, yW: Math.max(1.0, gSide.zM) * s, zW: pmz * s,
          passMx: rp.x, passMz: rp.z, passXW: rp.x * s, passZW: rp.z * s,
          roadOffsetM: 6.5, fwdX: 0, fwdZ: -1, headingDeg: 0,
          cooldown: 0, flashT: 0, triggered: st.blitzer.indexOf(sp.id) >= 0,
        };
      }
      blitzer.push(chosen);
    }

    // 2. 12 Filmreferenz-Holzkisten sicher auf trockenem, flachem Land (ausserhalb KI-Spuren) platzieren
    const allRespawn = st.kisten.length >= VF_OW_KISTEN_SPECS.length;
    for (let ki = 0; ki < VF_OW_KISTEN_SPECS.length; ki++) {
      const sp = VF_OW_KISTEN_SPECS[ki];
      const rd = vfOwFindeStrasse(D, sp.roadId, ki);
      let baseMx = 480 + ki * 25, baseMz = 1200, rx = 1, rz = 0;
      if (rd && rd.pts.length >= 2) {
        const idx = vfOwClamp(Math.floor(sp.frac * (rd.pts.length - 1)), 0, rd.pts.length - 2);
        const a = rd.pts[idx], b = rd.pts[idx + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz) || 1;
        rx = -dz / segL; rz = dx / segL;
        baseMx = a[0] + rx * sp.sideOff;
        baseMz = a[2] + rz * sp.sideOff;
      }

      // Bei Bedarf fein nach aussen/rundherum verschieben bis trocken, flach (slope < 0.25) & frei von KI-Verkehr
      let bestMx = baseMx, bestMz = baseMz, bestB = vfOwBoden(baseMx * s, baseMz * s);
      const isOk = (mx, mz, bd) => {
        if (!bd || bd.inWater || bd.mat === 0 || bd.zM < 0.45) return false;
        const slope = Math.sqrt(Math.max(0, 1 - bd.ny * bd.ny)) / Math.max(0.1, bd.ny);
        if (slope >= 0.25) return false;
        const laneD = vfOwMinVerkehrSpurAbstand(D, mx, mz);
        return laneD >= 3.2;
      };
      if (!isOk(bestMx, bestMz, bestB)) {
        let found = false;
        const sign = sp.sideOff >= 0 ? 1 : -1;
        for (let rStep = 1; rStep <= 10 && !found; rStep++) {
          const dist = rStep * 1.6;
          for (let aStep = 0; aStep < 8; aStep++) {
            const ang = (aStep / 8) * Math.PI * 2;
            const qx = baseMx + (aStep === 0 ? rx * sign * dist : Math.cos(ang) * dist);
            const qz = baseMz + (aStep === 0 ? rz * sign * dist : Math.sin(ang) * dist);
            const qb = vfOwBoden(qx * s, qz * s);
            if (isOk(qx, qz, qb)) {
              bestMx = qx; bestMz = qz; bestB = qb; found = true; break;
            }
          }
        }
      }
      const yawRad = (vfOwHash2(ki * 31 + 7, 19) * Math.PI * 2);
      kisten.push({
        id: sp.id,
        name: sp.name,
        roadId: sp.roadId,
        mx: bestMx,
        yM: bestB.zM,
        mz: bestMz,
        xW: bestMx * s,
        yW: bestB.zM * s,
        zW: bestMz * s,
        nx: bestB.nx,
        ny: bestB.ny,
        nz: bestB.nz,
        yawRad,
        headingDeg: (yawRad * 180 / Math.PI) % 360,
        smashed: allRespawn ? false : (st.kisten.indexOf(sp.id) >= 0),
      });
    }

    vfOwChalSt.blitzer = blitzer;
    vfOwChalSt.kisten = kisten;
    vfOwChalSt.splinters.length = 0;
    vfOwChalSt.dataRef = D;
    vfOwChalSt.blitzerDynDirty = true;
    vfOwDaten = prevDaten;
  }

  function vfOwChallengeDaten() {
    if (vfOwDaten && vfOwChalSt.dataRef !== vfOwDaten) {
      vfOwChallengesBauen(vfOwDaten);
    }
    return {
      blitzer: vfOwChalSt.blitzer.map((b) => ({
        id: b.id, name: b.name, roadId: b.roadId,
        mx: b.mx, yM: b.yM, mz: b.mz,
        xW: b.xW, yW: b.yW, zW: b.zW,
        passMx: b.passMx, passMz: b.passMz,
        passXW: b.passXW, passZW: b.passZW,
        roadOffsetM: b.roadOffsetM,
        headingDeg: b.headingDeg,
        triggered: !!b.triggered,
        flashT: b.flashT,
      })),
      kisten: vfOwChalSt.kisten.map((k) => ({
        id: k.id, name: k.name, roadId: k.roadId,
        mx: k.mx, yM: k.yM, mz: k.mz,
        xW: k.xW, yW: k.yW, zW: k.zW,
        headingDeg: k.headingDeg,
        smashed: !!k.smashed,
      })),
      splinterCount: vfOwChalSt.splinters.length,
    };
  }

  // ---- Lokale Filmreferenz-3D-Geometrie-Helfer (garantiert auswaerts CCW-Wicklung!) ----
  function vfOwLfPt(F, lx, ly, lz) {
    const s = F.s;
    return [
      F.o[0] + (F.r[0] * lx + F.u[0] * ly + F.f[0] * lz) * s,
      F.o[1] + (F.r[1] * lx + F.u[1] * ly + F.f[1] * lz) * s,
      F.o[2] + (F.r[2] * lx + F.u[2] * ly + F.f[2] * lz) * s,
    ];
  }
  function vfOwLfDir(F, dx, dy, dz) {
    return [
      F.r[0] * dx + F.u[0] * dy + F.f[0] * dz,
      F.r[1] * dx + F.u[1] * dy + F.f[1] * dz,
      F.r[2] * dx + F.u[2] * dy + F.f[2] * dz,
    ];
  }
  function vfOwLfTri(bucket, a, b, c, refW, col, gloss, aoOrEmis) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * refW[0] + ny * refW[1] + nz * refW[2] >= 0) {
      vfOwPropTri(bucket, a, b, c, col, gloss, aoOrEmis);
    } else {
      vfOwPropTri(bucket, a, c, b, col, gloss, aoOrEmis);
    }
  }
  function vfOwLfQuad(bucket, a, b, c, d, refW, col, gloss, aoOrEmis) {
    vfOwLfTri(bucket, a, b, c, refW, col, gloss, aoOrEmis);
    vfOwLfTri(bucket, a, c, d, refW, col, gloss, aoOrEmis);
  }

  // Gefaster Quader (14 Flaechen mit 45-Grad-Fasen fuer realistische Glanzkanten!)
  function vfOwLfBevelBox(bucket, F, cx, cy, cz, sx, sy, sz, bevFrac, col, gloss, ao) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const bv = Math.min(hx, hy, hz) * (bevFrac !== undefined ? bevFrac : 0.16);
    const ix = Math.max(0.002, hx - bv), iy = Math.max(0.002, hy - bv), iz = Math.max(0.002, hz - bv);
    const P = (x, y, z) => vfOwLfPt(F, cx + x, cy + y, cz + z);
    const D = (x, y, z) => vfOwLfDir(F, x, y, z);

    const b00 = P(-ix, -hy, -iz), b10 = P(ix, -hy, -iz), b11 = P(ix, -hy, iz), b01 = P(-ix, -hy, iz);
    const l00 = P(-hx, -iy, -hz), l10 = P(hx, -iy, -hz), l11 = P(hx, -iy, hz), l01 = P(-hx, -iy, hz);
    const u00 = P(-hx,  iy, -hz), u10 = P(hx,  iy, -hz), u11 = P(hx,  iy, hz), u01 = P(-hx,  iy, hz);
    const t00 = P(-ix,  hy, -iz), t10 = P(ix,  hy, -iz), t11 = P(ix,  hy, iz), t01 = P(-ix,  hy, iz);
    const aLo = ao > 1.5 ? ao : Math.max(0.35, ao * 0.82);
    const gHi = Math.min(0.98, gloss + 0.06);

    vfOwLfQuad(bucket, l01, l11, u11, u01, D(0, 0, 1),  col, gloss, ao);
    vfOwLfQuad(bucket, l10, l00, u00, u10, D(0, 0, -1), col, gloss, ao);
    vfOwLfQuad(bucket, l11, l10, u10, u11, D(1, 0, 0),  col, gloss, ao);
    vfOwLfQuad(bucket, l00, l01, u01, u00, D(-1, 0, 0), col, gloss, ao);
    vfOwLfQuad(bucket, u01, u11, t11, t01, D(0, 1, 1),  col, gHi, ao);
    vfOwLfQuad(bucket, u10, u00, t00, t10, D(0, 1, -1), col, gHi, ao);
    vfOwLfQuad(bucket, u11, u10, t10, t11, D(1, 1, 0),  col, gHi, ao);
    vfOwLfQuad(bucket, u00, u01, t01, t00, D(-1, 1, 0), col, gHi, ao);
    vfOwLfQuad(bucket, b01, b11, l11, l01, D(0, -1, 1),  col, gloss, aLo);
    vfOwLfQuad(bucket, b10, b00, l00, l10, D(0, -1, -1), col, gloss, aLo);
    vfOwLfQuad(bucket, b11, b10, l10, l11, D(1, -1, 0),  col, gloss, aLo);
    vfOwLfQuad(bucket, b00, b01, l01, l00, D(-1, -1, 0), col, gloss, aLo);
    vfOwLfQuad(bucket, t01, t11, t10, t00, D(0, 1, 0),  col, gloss, ao);
    vfOwLfQuad(bucket, b00, b10, b11, b01, D(0, -1, 0), col, gloss, aLo);
  }

  // Mehrsegment-Zylinder (Y-Achse oder Z-Achse fuer 24-Segment-Optiktuben & Saeulen)
  function vfOwLfCylY(bucket, F, cx, cz, rBot, rTop, y0, y1, seg, col, gloss, ao, capTop, angleOff) {
    const aOff = angleOff || 0;
    const cTop = vfOwLfPt(F, cx, y1, cz);
    const upD = vfOwLfDir(F, 0, 1, 0);
    for (let i = 0; i < seg; i++) {
      const a0 = aOff + (i / seg) * Math.PI * 2;
      const a1 = aOff + ((i + 1) / seg) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const p0 = vfOwLfPt(F, cx + Math.cos(a0) * rBot, y0, cz + Math.sin(a0) * rBot);
      const p1 = vfOwLfPt(F, cx + Math.cos(a1) * rBot, y0, cz + Math.sin(a1) * rBot);
      const q1 = vfOwLfPt(F, cx + Math.cos(a1) * rTop, y1, cz + Math.sin(a1) * rTop);
      const q0 = vfOwLfPt(F, cx + Math.cos(a0) * rTop, y1, cz + Math.sin(a0) * rTop);
      const refW = vfOwLfDir(F, Math.cos(am), 0.08, Math.sin(am));
      vfOwLfQuad(bucket, p0, p1, q1, q0, refW, col, gloss, ao);
      if (capTop) vfOwLfTri(bucket, cTop, q0, q1, upD, col, gloss, ao);
    }
  }

  // 24-Segment-Optik-Tubus & gewoelbte Glaslinse/Strobe-Kuppel in +Z-Richtung
  function vfOwLfLensBarrelZ(bucket, F, cx, cy, zBase, rOut, rIn, depth, seg, bezelCol, innerCol, lensCol, lensGloss, lensAoOrEmis) {
    const fwdW = vfOwLfDir(F, 0, 0, 1);
    const zFront = zBase + depth;
    const zRecess = zBase + depth * 0.25;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const refOut = vfOwLfDir(F, Math.cos(am), Math.sin(am), 0);
      const refIn = vfOwLfDir(F, -Math.cos(am), -Math.sin(am), 0.15);

      // Aeusserer Metall-Tubus + vordere Ringfase + innerer schwarzer Tubus
      const oB0 = vfOwLfPt(F, cx + c0 * rOut, cy + s0 * rOut, zBase);
      const oB1 = vfOwLfPt(F, cx + c1 * rOut, cy + s1 * rOut, zBase);
      const oF0 = vfOwLfPt(F, cx + c0 * rOut, cy + s0 * rOut, zFront);
      const oF1 = vfOwLfPt(F, cx + c1 * rOut, cy + s1 * rOut, zFront);
      const iF0 = vfOwLfPt(F, cx + c0 * rIn,  cy + s0 * rIn,  zFront);
      const iF1 = vfOwLfPt(F, cx + c1 * rIn,  cy + s1 * rIn,  zFront);
      const iB0 = vfOwLfPt(F, cx + c0 * rIn,  cy + s0 * rIn,  zRecess);
      const iB1 = vfOwLfPt(F, cx + c1 * rIn,  cy + s1 * rIn,  zRecess);

      vfOwLfQuad(bucket, oB0, oB1, oF1, oF0, refOut, bezelCol, 0.82, 0.94);
      vfOwLfQuad(bucket, oF0, oF1, iF1, iF0, fwdW,   bezelCol, 0.88, 0.98);
      vfOwLfQuad(bucket, iF0, iF1, iB1, iB0, refIn,  innerCol, 0.42, 0.60);
    }

    // Gewoelbte 24-Segment-Glaslinse (3 konzentrische Ringe -> echte sphaerische Kuppel!)
    const rings = 3;
    const domeH = rIn * 0.36;
    const apex = vfOwLfPt(F, cx, cy, zRecess + domeH);
    for (let r = 0; r < rings; r++) {
      const th0 = (r / rings) * (Math.PI * 0.5);
      const th1 = ((r + 1) / rings) * (Math.PI * 0.5);
      const rad0 = Math.cos(th0) * rIn, z0 = zRecess + Math.sin(th0) * domeH;
      const rad1 = Math.cos(th1) * rIn, z1 = zRecess + Math.sin(th1) * domeH;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2;
        const a1 = ((i + 1) / seg) * Math.PI * 2;
        const am = (a0 + a1) * 0.5;
        const p0 = vfOwLfPt(F, cx + Math.cos(a0) * rad0, cy + Math.sin(a0) * rad0, z0);
        const p1 = vfOwLfPt(F, cx + Math.cos(a1) * rad0, cy + Math.sin(a1) * rad0, z0);
        const refD = vfOwLfDir(F, Math.cos(am) * 0.35, Math.sin(am) * 0.35, 1.0);
        if (r === rings - 1) {
          vfOwLfTri(bucket, p0, p1, apex, refD, lensCol, lensGloss, lensAoOrEmis);
        } else {
          const q1 = vfOwLfPt(F, cx + Math.cos(a1) * rad1, cy + Math.sin(a1) * rad1, z1);
          const q0 = vfOwLfPt(F, cx + Math.cos(a0) * rad1, cy + Math.sin(a0) * rad1, z1);
          vfOwLfQuad(bucket, p0, p1, q1, q0, refD, lensCol, lensGloss, lensAoOrEmis);
        }
      }
    }
  }

  // ---- 6 Filmreferenz-3D-Blitzer-Saeulen (statische Struktur + dynamische 24-Seg-Strobe-VBO) ----
  function vfOwBlitzerBauen(gl) {
    if (vfOwDaten && vfOwChalSt.dataRef !== vfOwDaten) vfOwChallengesBauen(vfOwDaten);
    const list = vfOwChalSt.blitzer;
    if (!list.length) return { blitzerBatch: null, blitzerDyn: null };

    const s = VF_OW_MASSSTAB;
    const bucket = { verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] };

    const colPlinth = [0.64, 0.63, 0.60];
    const colSteel  = [0.24, 0.26, 0.30];
    const colBolt   = [0.74, 0.77, 0.80];
    const colAlu    = [0.77, 0.80, 0.84];
    const colAluDk  = [0.56, 0.60, 0.65];
    const colSeam   = [0.16, 0.18, 0.21];
    const colWarnY  = [0.96, 0.76, 0.08];
    const colWarnB  = [0.10, 0.11, 0.13];
    const colHead   = [0.65, 0.69, 0.74];
    const colHood   = [0.28, 0.31, 0.35];
    const colLens   = [0.06, 0.13, 0.24];
    const colFlash  = [0.62, 0.14, 0.08];
    const colSolar  = [0.07, 0.14, 0.30];
    const colRefl   = [0.96, 0.78, 0.16];

    for (let i = 0; i < list.length; i++) {
      const bz = list[i];
      const fX = bz.fwdX, fZ = bz.fwdZ;
      const rX = -fZ, rZ = fX;
      const F = {
        o: [bz.xW, bz.yW, bz.zW],
        r: [rX, 0, rZ],
        u: [0, 1, 0],
        f: [fX, 0, fZ],
        s,
      };

      // 1. Eingelassenes Betonfundament (-0.65..+0.26 m, gefast)
      vfOwLfBevelBox(bucket, F, 0, -0.195, 0, 0.72, 0.91, 0.72, 0.10, colPlinth, 0.14, 0.86);
      // 2. Gefaste Stahl-Ankerplatte (0.26..0.33 m) + 4 Sechskant-Ankerbolzen
      vfOwLfBevelBox(bucket, F, 0, 0.295, 0, 0.56, 0.07, 0.56, 0.20, colSteel, 0.65, 0.90);
      for (let bx = -1; bx <= 1; bx += 2) {
        for (let bzS = -1; bzS <= 1; bzS += 2) {
          vfOwLfCylY(bucket, F, bx * 0.20, bzS * 0.20, 0.032, 0.028, 0.32, 0.37, 6, colBolt, 0.84, 0.96, true, 0);
        }
      }
      // 3. Gebuerstete achteckig gefaste Aluminium-Radarsaeule (0.33..2.32 m) + seitliche Nuten + Serviceklappe
      vfOwLfCylY(bucket, F, 0, 0, 0.235, 0.205, 0.33, 2.32, 8, colAlu, 0.74, 0.95, true, Math.PI / 8);
      vfOwLfBevelBox(bucket, F, -0.205, 1.32, 0, 0.03, 1.88, 0.07, 0.25, colSeam, 0.45, 0.78);
      vfOwLfBevelBox(bucket, F,  0.205, 1.32, 0, 0.03, 1.88, 0.07, 0.25, colSeam, 0.45, 0.78);
      vfOwLfBevelBox(bucket, F,  0, 0.82, -0.205, 0.22, 0.52, 0.03, 0.18, colAluDk, 0.62, 0.86);
      vfOwLfBevelBox(bucket, F,  0.07, 0.82, -0.222, 0.03, 0.10, 0.025, 0.2, colSteel, 0.76, 0.92);

      // 4. 5-stufiger gelb-schwarzer Warnkragen (1.12..1.62 m) + dezente Seitenreflektoren
      for (let r = 0; r < 5; r++) {
        const y0 = 1.12 + r * 0.10, y1 = y0 + 0.095;
        const rad = 0.242 - r * 0.003;
        const isY = (r & 1) === 0;
        vfOwLfCylY(bucket, F, 0, 0, rad, rad, y0, y1, 8, isY ? colWarnY : colWarnB, isY ? 0.66 : 0.32, 0.96, false, Math.PI / 8);
      }
      vfOwLfBevelBox(bucket, F, -0.225, 1.37, 0.08, 0.025, 0.22, 0.05, 0.2, colRefl, 0.82, 1.66);
      vfOwLfBevelBox(bucket, F,  0.225, 1.37, 0.08, 0.025, 0.22, 0.05, 0.2, colRefl, 0.82, 1.66);

      // 5. Gekapselter Aluminium-Optikkopf (2.26..3.22 m) + Blendschutz-Haube + 5 Kuehlrippen je Seite
      vfOwLfBevelBox(bucket, F, 0, 2.74, 0.02, 0.50, 0.96, 0.48, 0.11, colHead, 0.76, 0.96);
      vfOwLfBevelBox(bucket, F, 0, 2.72, 0.255, 0.40, 0.78, 0.04, 0.18, colSeam, 0.44, 0.74);
      // Angeschraegte Regen-/Blendschutz-Haube ueber den Optiken
      vfOwLfBevelBox(bucket, F, 0, 3.21, 0.16, 0.53, 0.055, 0.42, 0.20, colHood, 0.58, 0.94);
      vfOwLfBevelBox(bucket, F, -0.255, 2.98, 0.26, 0.035, 0.44, 0.22, 0.18, colHood, 0.56, 0.90);
      vfOwLfBevelBox(bucket, F,  0.255, 2.98, 0.26, 0.035, 0.44, 0.22, 0.18, colHood, 0.56, 0.90);
      // 5 Kuehlrippen links & rechts
      for (let f = 0; f < 5; f++) {
        const fy = 2.48 + f * 0.115;
        vfOwLfBevelBox(bucket, F, -0.262, fy, -0.02, 0.032, 0.026, 0.30, 0.22, colSteel, 0.68, 0.88);
        vfOwLfBevelBox(bucket, F,  0.262, fy, -0.02, 0.032, 0.026, 0.30, 0.22, colSteel, 0.68, 0.88);
      }

      // 6. ZWEI versenkte 24-Segment-Optiktuben: obere Radar-/Kamera-Linse + unterer Xenon-Blitz-Reflektor
      vfOwLfLensBarrelZ(bucket, F, 0, 2.90, 0.25, 0.138, 0.108, 0.095, 24, colBolt, colSeam, colLens, 0.98, 0.98);
      vfOwLfLensBarrelZ(bucket, F, 0, 2.52, 0.25, 0.128, 0.100, 0.088, 24, colBolt, colAlu, colFlash, 0.94, 0.95);

      // 7. Schraeg gestelltes Photovoltaik-Solarmodul auf dem Kopf (28 Grad Neigung) + Doppelstrebe
      vfOwLfBevelBox(bucket, F, -0.14, 3.29, -0.08, 0.045, 0.18, 0.055, 0.2, colSteel, 0.70, 0.88);
      vfOwLfBevelBox(bucket, F,  0.14, 3.29, -0.08, 0.045, 0.18, 0.055, 0.2, colSteel, 0.70, 0.88);
      const tilt = 0.48;
      const cT = Math.cos(tilt), sT = Math.sin(tilt);
      const Fs = {
        o: vfOwLfPt(F, 0, 3.41, -0.06),
        r: F.r,
        u: [F.u[0] * cT - F.f[0] * sT, F.u[1] * cT - F.f[1] * sT, F.u[2] * cT - F.f[2] * sT],
        f: [F.f[0] * cT + F.u[0] * sT, F.f[1] * cT + F.u[1] * sT, F.f[2] * cT + F.u[2] * sT],
        s,
      };
      vfOwLfBevelBox(bucket, Fs, 0, 0, 0, 0.68, 0.042, 0.52, 0.22, colAlu, 0.78, 0.96);
      vfOwLfBevelBox(bucket, Fs, 0, 0.020, 0, 0.61, 0.012, 0.45, 0.15, colSolar, 0.92, 0.98);
      for (let g = -1; g <= 1; g++) {
        vfOwLfBevelBox(bucket, Fs, g * 0.19, 0.028, 0, 0.012, 0.006, 0.44, 0.2, colBolt, 0.85, 0.98);
      }
    }

    const arr = new Float32Array(bucket.verts);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const blitzerBatch = {
      vbo,
      count: (arr.length / 11) | 0,
      box: [bucket.box[0] - 2, bucket.box[1] - 2, bucket.box[2] - 2, bucket.box[3] + 2, bucket.box[4] + 2, bucket.box[5] + 2],
    };

    // Dynamische VBO fuer Status-LEDs & 24-Segment-Xenon-Blitz-Kuppel
    const dynCapFloats = list.length * 420 * 11;
    const dynData = new Float32Array(dynCapFloats);
    const dynVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dynVbo);
    gl.bufferData(gl.ARRAY_BUFFER, dynData.byteLength, gl.DYNAMIC_DRAW);
    const blitzerDyn = {
      vbo: dynVbo,
      data: dynData,
      count: 0,
      box: blitzerBatch.box.slice(),
    };
    vfOwChalSt.blitzerDynDirty = true;
    return { blitzerBatch, blitzerDyn };
  }

  function vfOwBlitzerDynUpdate(gl, O) {
    if (!O || !O.blitzerDyn || !vfOwChalSt.blitzer.length) return;
    const list = vfOwChalSt.blitzer;
    let anyFlash = false;
    for (let i = 0; i < list.length; i++) {
      if (list[i].flashT > 0) { anyFlash = true; break; }
    }
    if (!vfOwChalSt.blitzerDynDirty && !anyFlash) return;
    vfOwChalSt.blitzerDynDirty = false;

    const s = VF_OW_MASSSTAB;
    const bk = { verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] };

    for (let i = 0; i < list.length; i++) {
      const bz = list[i];
      const fX = bz.fwdX, fZ = bz.fwdZ;
      const rX = -fZ, rZ = fX;
      const F = { o: [bz.xW, bz.yW, bz.zW], r: [rX, 0, rZ], u: [0, 1, 0], f: [fX, 0, fZ], s };

      // Status-LED neben dem oberen Objektiv (rot = aktiv / smaragdgruen = bereits geblitzt)
      const ledCol = bz.triggered ? [0.16, 0.96, 0.48] : [0.98, 0.22, 0.12];
      vfOwLfBevelBox(bk, F, 0.145, 3.07, 0.285, 0.044, 0.044, 0.028, 0.25, ledCol, 0.9, bz.triggered ? 2.45 : 2.15);

      // Aktiver Xenon-Strobe-Blitz-Ausbruch (24-Segment HDR Emissive Dome + Lichtkranz!)
      if (bz.flashT > 0) {
        const k = vfOwClamp(bz.flashT / 0.22, 0, 1);
        const pulse = Math.pow(k, 0.45);
        const emisV = 1.5 + 2.4 * pulse;
        const rad = 0.11 + 0.14 * pulse;
        const fCol = [1.0, 0.62 + 0.36 * pulse, 0.28 + 0.64 * pulse];
        const seg = 24;
        const zC = 0.355;
        const apex = vfOwLfPt(F, 0, 2.52, zC + 0.11 * pulse);
        for (let a = 0; a < seg; a++) {
          const a0 = (a / seg) * Math.PI * 2;
          const a1 = ((a + 1) / seg) * Math.PI * 2;
          const am = (a0 + a1) * 0.5;
          const p0 = vfOwLfPt(F, Math.cos(a0) * rad, 2.52 + Math.sin(a0) * rad, zC);
          const p1 = vfOwLfPt(F, Math.cos(a1) * rad, 2.52 + Math.sin(a1) * rad, zC);
          const refD = vfOwLfDir(F, Math.cos(am) * 0.3, Math.sin(am) * 0.3, 1.0);
          vfOwLfTri(bk, p0, p1, apex, refD, fCol, 0.95, emisV);
        }
      }
    }

    const nFloats = Math.min(bk.verts.length, O.blitzerDyn.data.length);
    const triFloats = Math.floor(nFloats / 33) * 33;
    for (let i = 0; i < triFloats; i++) O.blitzerDyn.data[i] = bk.verts[i];
    O.blitzerDyn.count = (triFloats / 11) | 0;
    if (triFloats > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, O.blitzerDyn.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, O.blitzerDyn.data.subarray(0, triFloats));
    }
  }

  // ---- 12 Filmreferenz-3D-Holzkisten (1.25 m: 5 gefaste Bretter/Seite + Rahmen + Diagonalstreben + Stahlbeschlaege!) ----
  function vfOwKisteMeshInBucket(bucket, F) {
    const S = 1.25;
    const H = S * 0.5; // 0.625 m
    const yOff = 0.04; // Paletten-Kufen unten
    const cY = yOff + H;

    const plankCols = [
      [0.64, 0.44, 0.24],
      [0.57, 0.38, 0.20],
      [0.68, 0.48, 0.27],
      [0.54, 0.36, 0.19],
      [0.61, 0.42, 0.23],
    ];
    const colFrame = [0.73, 0.53, 0.31];
    const colBrace = [0.68, 0.48, 0.27];
    const colBand  = [0.88, 0.68, 0.18];
    const colIron  = [0.16, 0.17, 0.20];
    const colBolt  = [0.38, 0.41, 0.45];

    // 1. Zwei stabile Boden-Kufen (-0.04 m ins Gelaende eingebettet gegen Schweben)
    vfOwLfBevelBox(bucket, F, -0.44, 0.01, 0, 0.16, 0.10, S * 0.96, 0.16, plankCols[3], 0.16, 0.70);
    vfOwLfBevelBox(bucket, F,  0.44, 0.01, 0, 0.16, 0.10, S * 0.96, 0.16, plankCols[3], 0.16, 0.70);

    // 2. Zurueckgesetzte 5-Bretter-Innenwaende auf allen 6 Seiten (echte 3D-Fugen!)
    const innerSpan = S - 0.18;
    const plankW = innerSpan / 5 - 0.012;
    const inset = H - 0.055;
    for (let p = 0; p < 5; p++) {
      const t = -innerSpan * 0.5 + (p + 0.5) * (innerSpan / 5);
      const col = p === 2 ? colBand : plankCols[p];
      const ao = (p === 0 || p === 4) ? 0.84 : 0.94;
      // Front & Back (+Z / -Z)
      vfOwLfBevelBox(bucket, F, 0, cY + t,  inset, innerSpan, plankW, 0.045, 0.22, col, 0.20, ao);
      vfOwLfBevelBox(bucket, F, 0, cY + t, -inset, innerSpan, plankW, 0.045, 0.22, col, 0.20, ao);
      // Rechts & Links (+X / -X)
      vfOwLfBevelBox(bucket, F,  inset, cY + t, 0, 0.045, plankW, innerSpan, 0.22, col, 0.20, ao);
      vfOwLfBevelBox(bucket, F, -inset, cY + t, 0, 0.045, plankW, innerSpan, 0.22, col, 0.20, ao);
      // Deckel & Boden (+Y / -Y)
      vfOwLfBevelBox(bucket, F, t, yOff + S - 0.055, 0, plankW, 0.045, innerSpan, 0.22, plankCols[p], 0.20, 0.98);
      vfOwLfBevelBox(bucket, F, t, yOff + 0.055,     0, plankW, 0.045, innerSpan, 0.22, plankCols[3], 0.14, 0.65);
    }

    // 3. 12 gefaste aeussere Rahmenbalken entlang aller 12 Wuerfelkanten
    const rail = 0.115;
    const edge = H - rail * 0.5;
    // 4 vertikale Eckpfosten
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        vfOwLfBevelBox(bucket, F, sx * edge, cY, sz * edge, rail, S, rail, 0.18, colFrame, 0.24, 0.94);
      }
    }
    // 4 horizontale X-Riegel & 4 horizontale Z-Riegel (oben & unten)
    for (let sy = -1; sy <= 1; sy += 2) {
      const yPos = cY + sy * edge;
      for (let sSide = -1; sSide <= 1; sSide += 2) {
        vfOwLfBevelBox(bucket, F, 0, yPos, sSide * edge, S - rail * 1.4, rail, rail, 0.18, colFrame, 0.24, sy > 0 ? 0.98 : 0.84);
        vfOwLfBevelBox(bucket, F, sSide * edge, yPos, 0, rail, rail, S - rail * 1.4, 0.18, colFrame, 0.24, sy > 0 ? 0.98 : 0.84);
      }
    }

    // 4. Gefaste Diagonal-Kreuzstreben auf allen 4 vertikalen Waenden (+ Deckel-Diagonalstrebe)
    const diagLen = (S - rail * 2.15) * Math.SQRT2;
    const addDiagFace = (faceDir, flip) => {
      const c45 = Math.SQRT1_2, s45 = flip ? -Math.SQRT1_2 : Math.SQRT1_2;
      let o, r, u, f;
      const off = H - 0.032;
      if (faceDir === 0) { // +Z
        o = vfOwLfPt(F, 0, cY, off);
        r = [F.r[0] * c45 + F.u[0] * s45, F.r[1] * c45 + F.u[1] * s45, F.r[2] * c45 + F.u[2] * s45];
        u = [-F.r[0] * s45 + F.u[0] * c45, -F.r[1] * s45 + F.u[1] * c45, -F.r[2] * s45 + F.u[2] * c45];
        f = F.f;
      } else if (faceDir === 1) { // -Z
        o = vfOwLfPt(F, 0, cY, -off);
        r = [F.r[0] * c45 + F.u[0] * s45, F.r[1] * c45 + F.u[1] * s45, F.r[2] * c45 + F.u[2] * s45];
        u = [-F.r[0] * s45 + F.u[0] * c45, -F.r[1] * s45 + F.u[1] * c45, -F.r[2] * s45 + F.u[2] * c45];
        f = F.f;
      } else if (faceDir === 2) { // +X
        o = vfOwLfPt(F, off, cY, 0);
        r = [F.f[0] * c45 + F.u[0] * s45, F.f[1] * c45 + F.u[1] * s45, F.f[2] * c45 + F.u[2] * s45];
        u = [-F.f[0] * s45 + F.u[0] * c45, -F.f[1] * s45 + F.u[1] * c45, -F.f[2] * s45 + F.u[2] * c45];
        f = F.r;
      } else { // -X
        o = vfOwLfPt(F, -off, cY, 0);
        r = [F.f[0] * c45 + F.u[0] * s45, F.f[1] * c45 + F.u[1] * s45, F.f[2] * c45 + F.u[2] * s45];
        u = [-F.f[0] * s45 + F.u[0] * c45, -F.f[1] * s45 + F.u[1] * c45, -F.f[2] * s45 + F.u[2] * c45];
        f = F.r;
      }
      vfOwLfBevelBox(bucket, { o, r, u, f, s: F.s }, 0, 0, 0, diagLen, 0.095, 0.048, 0.20, colBrace, 0.22, 0.92);
    };
    addDiagFace(0, false);
    addDiagFace(1, true);
    addDiagFace(2, false);
    addDiagFace(3, true);
    // Deckel-Mittelstrebe
    vfOwLfBevelBox(bucket, F, 0, yOff + S - 0.030, 0, S - rail * 1.9, 0.044, 0.095, 0.20, colBrace, 0.22, 0.98);

    // 5. 8 geschmiedete Stahl-Eckbeschlaege (L-Winkel mit Nieten/Bolzenkoepfen!)
    const bLen = 0.175, bTh = 0.022;
    const cPos = H - bLen * 0.5 + 0.012;
    const cOut = H + 0.008;
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          const yC = cY + sy * cPos;
          const yOut = cY + sy * cOut;
          vfOwLfBevelBox(bucket, F, sx * cPos, yC, sz * cOut, bLen, bLen, bTh, 0.22, colIron, 0.70, 0.88);
          vfOwLfBevelBox(bucket, F, sx * cOut, yC, sz * cPos, bTh, bLen, bLen, 0.22, colIron, 0.70, 0.88);
          vfOwLfBevelBox(bucket, F, sx * cPos, yOut, sz * cPos, bLen, bTh, bLen, 0.22, colIron, 0.70, 0.92);
          // 3 erhabene Stahlbolzen je Eckwinkel
          vfOwLfBevelBox(bucket, F, sx * (cPos - 0.03), yC - sy * 0.03, sz * (cOut + 0.014), 0.028, 0.028, 0.018, 0.28, colBolt, 0.84, 0.96);
          vfOwLfBevelBox(bucket, F, sx * (cOut + 0.014), yC - sy * 0.03, sz * (cPos - 0.03), 0.018, 0.028, 0.028, 0.28, colBolt, 0.84, 0.96);
          vfOwLfBevelBox(bucket, F, sx * (cPos - 0.03), yOut + sy * 0.014, sz * (cPos - 0.03), 0.028, 0.018, 0.028, 0.28, colBolt, 0.84, 0.96);
        }
      }
    }
  }

  function vfOwKistenBauen(gl) {
    if (vfOwDaten && vfOwChalSt.dataRef !== vfOwDaten) vfOwChallengesBauen(vfOwDaten);
    const list = vfOwChalSt.kisten;
    if (!list.length) return [];
    const s = VF_OW_MASSSTAB;
    const items = [];

    for (let i = 0; i < list.length; i++) {
      const k = list[i];
      // Orthonormale Boden-Basis fuer exaktes Aufsitzen auf leichtem Gelaendegefaelle
      const uy = Math.max(0.8, k.ny || 1), ux = k.nx || 0, uz = k.nz || 0;
      const ul = Math.hypot(ux, uy, uz) || 1;
      const U = [ux / ul, uy / ul, uz / ul];
      let f0x = Math.sin(k.yawRad), f0y = 0, f0z = -Math.cos(k.yawRad);
      const dotFU = f0x * U[0] + f0y * U[1] + f0z * U[2];
      f0x -= dotFU * U[0]; f0y -= dotFU * U[1]; f0z -= dotFU * U[2];
      const fl = Math.hypot(f0x, f0y, f0z) || 1;
      const Fv = [f0x / fl, f0y / fl, f0z / fl];
      const Rv = [
        U[1] * Fv[2] - U[2] * Fv[1],
        U[2] * Fv[0] - U[0] * Fv[2],
        U[0] * Fv[1] - U[1] * Fv[0],
      ];
      const F = { o: [k.xW, k.yW, k.zW], r: Rv, u: U, f: Fv, s };
      const bk = { verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] };
      vfOwKisteMeshInBucket(bk, F);
      const arr = new Float32Array(bk.verts);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      items.push({
        crate: k,
        vbo,
        count: (arr.length / 11) | 0,
        box: [bk.box[0] - 0.5, bk.box[1] - 0.5, bk.box[2] - 0.5, bk.box[3] + 0.5, bk.box[4] + 0.5, bk.box[5] + 0.5],
      });
    }
    return items;
  }

  // Dynamischer VBO fuer wirbelnde 3D-Holzsplitter (bis 64 Splitter gleichzeitig)
  function vfOwSplitterGpuInit(gl) {
    const maxSplinters = 64;
    const floatsPerSplinter = 12 * 3 * 11; // 6 Quader-Flaechen = 12 Dreiecke = 36 Vertices
    const data = new Float32Array(maxSplinters * floatsPerSplinter);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    return { vbo, data, maxSplinters, count: 0, vaoOwner: {} };
  }

  function vfOwSplitterMalen(gl, O, SP, gl2, pidS) {
    const spl = vfOwChalSt.splinters;
    const D = O && O.splinterDyn;
    if (!D || !spl.length) return;

    const s = VF_OW_MASSSTAB;
    const out = D.data;
    const nDraw = Math.min(spl.length, D.maxSplinters);
    let ptr = 0;

    // Lokale 6-Flaechen-Quader-Definition mit sauberen Auswaerts-Normalen
    const faces = [
      [[-1,-1, 1], [ 1,-1, 1], [ 1, 1, 1], [-1, 1, 1], [ 0, 0, 1]],
      [[ 1,-1,-1], [-1,-1,-1], [-1, 1,-1], [ 1, 1,-1], [ 0, 0,-1]],
      [[ 1,-1, 1], [ 1,-1,-1], [ 1, 1,-1], [ 1, 1, 1], [ 1, 0, 0]],
      [[-1,-1,-1], [-1,-1, 1], [-1, 1, 1], [-1, 1,-1], [-1, 0, 0]],
      [[-1, 1, 1], [ 1, 1, 1], [ 1, 1,-1], [-1, 1,-1], [ 0, 1, 0]],
      [[-1,-1,-1], [ 1,-1,-1], [ 1,-1, 1], [-1,-1, 1], [ 0,-1, 0]],
    ];

    for (let i = 0; i < nDraw; i++) {
      const p = spl[i];
      const lifeRatio = vfOwClamp(p.life / p.maxLife, 0, 1);
      const shrink = lifeRatio < 0.28 ? (lifeRatio / 0.28) : 1.0;
      const hx = p.hx * shrink * s, hy = p.hy * shrink * s, hz = p.hz * shrink * s;
      const cx = p.x * s, cy = p.y * s, cz = p.z * s;

      // 3x3 Rotationsmatrix Rz * Ry * Rx
      const cxR = Math.cos(p.rx), sxR = Math.sin(p.rx);
      const cyR = Math.cos(p.ry), syR = Math.sin(p.ry);
      const czR = Math.cos(p.rz), szR = Math.sin(p.rz);
      const m00 = cyR * czR, m01 = sxR * syR * czR - cxR * szR, m02 = cxR * syR * czR + sxR * szR;
      const m10 = cyR * szR, m11 = sxR * syR * szR + cxR * czR, m12 = cxR * syR * szR - sxR * czR;
      const m20 = -syR,      m21 = sxR * cyR,                   m22 = cxR * cyR;

      const uEnc = -p.gloss;
      const vEnc = 0.92;
      const cr = p.col[0], cg = p.col[1], cb = p.col[2];

      for (let fi = 0; fi < 6; fi++) {
        const fc = faces[fi];
        const fn = fc[4];
        const nx = m00 * fn[0] + m01 * fn[1] + m02 * fn[2];
        const ny = m10 * fn[0] + m11 * fn[1] + m12 * fn[2];
        const nz = m20 * fn[0] + m21 * fn[1] + m22 * fn[2];

        const corners = [null, null, null, null];
        for (let ci = 0; ci < 4; ci++) {
          const lx = fc[ci][0] * hx, ly = fc[ci][1] * hy, lz = fc[ci][2] * hz;
          corners[ci] = [
            cx + m00 * lx + m01 * ly + m02 * lz,
            cy + m10 * lx + m11 * ly + m12 * lz,
            cz + m20 * lx + m21 * ly + m22 * lz,
          ];
        }
        const tris = [0, 1, 2, 0, 2, 3];
        for (let ti = 0; ti < 6; ti++) {
          const v = corners[tris[ti]];
          out[ptr++] = v[0]; out[ptr++] = v[1]; out[ptr++] = v[2];
          out[ptr++] = nx;   out[ptr++] = ny;   out[ptr++] = nz;
          out[ptr++] = uEnc; out[ptr++] = vEnc;
          out[ptr++] = cr;   out[ptr++] = cg;   out[ptr++] = cb;
        }
      }
    }

    const vertCount = (ptr / 11) | 0;
    if (vertCount <= 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, D.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, ptr));
    if (gl2 && typeof vfGl2VaoHolen === 'function') {
      vfGl2VaoHolen(gl, D.vaoOwner, pidS, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, D.vbo);
        gl.enableVertexAttribArray(SP.ap);  gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
        gl.enableVertexAttribArray(SP.an);  gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
        gl.enableVertexAttribArray(SP.auv); gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
        gl.enableVertexAttribArray(SP.ac);  gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
      });
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
    } else {
      gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
      gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
      gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
      gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
    }
  }

  // ---- Spieler-Tempo & Flughoehe ueber Grund ----
  function vfOwSpielerKmh() {
    if (typeof VF === 'undefined' || !VF) return 0;
    if (VF.moto && Number.isFinite(VF.moto.vx) && Math.abs(VF.moto.vx) > 0.05) {
      return Math.abs(VF.moto.vx) * 3.6;
    }
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.state && Number.isFinite(physEngine.state.speedKmh)) {
      const pKmh = typeof vfAnzeigeKmh === 'function'
        ? Math.abs(vfAnzeigeKmh(physEngine.state.speedKmh))
        : Math.abs(physEngine.state.speedKmh);
      if (pKmh > 0.01) return pKmh;
    }
    if (Number.isFinite(VF.vxW) || Number.isFinite(VF.vyW)) {
      return Math.hypot(VF.vxW || 0, VF.vyW || 0) * VF_OW_INV_MASSSTAB * 3.6;
    }
    return 0;
  }

  function vfOwSpielerAglM(xW, zW) {
    if (typeof VF === 'undefined' || !VF) return 0;
    if (VF.hubschrauber || VF.flieger) {
      const b = vfOwBoden(xW, zW);
      const zM = Number.isFinite(VF.z) ? (VF.z * VF_OW_INV_MASSSTAB) : b.zM;
      return Math.max(0, zM - b.zM);
    }
    if (VF.moto && VF.moto.airborne && Number.isFinite(VF.moto.airZ)) {
      return Math.max(0, VF.moto.airZ);
    }
    return 0;
  }

  function vfOwBlitzerFlashUi() {
    if (!vfOwHud || !vfOwHud.flashEl) return;
    const el = vfOwHud.flashEl;
    el.classList.add('on');
    if (vfOwFlashTimer) clearTimeout(vfOwFlashTimer);
    vfOwFlashTimer = setTimeout(() => {
      if (vfOwHud && vfOwHud.flashEl) vfOwHud.flashEl.classList.remove('on');
      vfOwFlashTimer = null;
    }, 220);
  }

  // ---- Blitzer-Ausloesung (>= 100 km/h, <= 17 m zur Fahrbahnmitte, AGL <= 8 m, 8 s Cooldown) ----
  function vfOwBlitzerSchritt(dt) {
    if (!vfOwDaten) return;
    if (vfOwChalSt.dataRef !== vfOwDaten) vfOwChallengesBauen(vfOwDaten);
    const list = vfOwChalSt.blitzer;
    if (!list.length) return;

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);
      if (b.flashT > 0) {
        b.flashT = Math.max(0, b.flashT - dt);
        vfOwChalSt.blitzerDynDirty = true;
      }
    }

    if (typeof VF === 'undefined' || !VF || !VF.aktiv) return;
    const kmh = vfOwSpielerKmh();
    if (kmh < 100) return;
    if (vfOwSpielerAglM(VF.x, VF.y) > 8.0) return;

    const pmx = (VF.x || 0) * VF_OW_INV_MASSSTAB;
    const pmz = (VF.y || 0) * VF_OW_INV_MASSSTAB;
    const st = vfCcStateHolen();

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.cooldown > 0) continue;
      const dx = pmx - b.passMx, dz = pmz - b.passMz;
      if (dx * dx + dz * dz > 17.0 * 17.0) continue;

      b.cooldown = 8.0;
      b.flashT = 0.22;
      vfOwChalSt.blitzerDynDirty = true;
      vfOwBlitzerFlashUi();
      vfOwBlitzerTon();
      vfOwRumble(0.24, 0.34, 95);

      const speedDisp = Math.round(kmh);
      if (st.blitzer.indexOf(b.id) < 0) {
        st.blitzer.push(b.id);
        b.triggered = true;
        const neu = vfCcPruefeFreischaltungen(st, 'blitzer');
        vfCcSpeichern();
        if (neu.length) {
          vfOwFanfareTon();
          vfOwToast(vfOwT('Freigeschaltet') + ': ' + neu.map((x) => x.name).join(', ') + '!');
        } else {
          vfOwToast('Blitzer! ' + speedDisp + ' km/h (' + Math.min(st.blitzer.length, 3) + '/3)');
        }
        vfOwChalHudAktualisieren();
      } else {
        vfOwToast('Blitzer! ' + speedDisp + ' km/h');
      }
    }
  }

  // ---- Holzkisten-Kollision & 16 wirbelnde 3D-Holzsplitter mit Schwerkraft & Bodenabprall ----
  function vfOwKistenSplitterSpawnen(crate, pVxM, pVzM) {
    const woodCols = [
      [0.68, 0.48, 0.27],
      [0.58, 0.39, 0.21],
      [0.74, 0.54, 0.31],
      [0.86, 0.66, 0.19],
    ];
    const ironCol = [0.18, 0.19, 0.22];

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + (vfOwHash2(i * 13, Math.round(crate.mx)) - 0.5) * 0.45;
      const r1 = vfOwHash2(i * 7 + 3, Math.round(crate.mz));
      const r2 = vfOwHash2(i * 17 + 11, Math.round(crate.mx + crate.mz));
      const isIron = i >= 14;
      const outSpd = 3.2 + r1 * 6.2;
      const upSpd = 3.2 + r2 * 5.2;

      vfOwChalSt.splinters.push({
        x: crate.mx + Math.cos(ang) * (0.18 + r1 * 0.36),
        y: crate.yM + 0.18 + r2 * 0.96,
        z: crate.mz + Math.sin(ang) * (0.18 + r1 * 0.36),
        vx: pVxM * 0.62 + Math.cos(ang) * outSpd,
        vy: upSpd,
        vz: pVzM * 0.62 + Math.sin(ang) * outSpd,
        rx: r1 * Math.PI * 2,
        ry: r2 * Math.PI * 2,
        rz: (r1 + r2) * Math.PI,
        wx: (r1 - 0.5) * 18,
        wy: (r2 - 0.5) * 18,
        wz: (vfOwHash2(i, 91) - 0.5) * 18,
        hx: isIron ? 0.095 : (0.24 + r1 * 0.16),
        hy: isIron ? 0.085 : (0.055 + r2 * 0.032),
        hz: isIron ? 0.022 : (0.022 + r1 * 0.015),
        col: isIron ? ironCol : woodCols[i % woodCols.length],
        gloss: isIron ? 0.72 : 0.22,
        life: 1.8,
        maxLife: 1.8,
      });
    }
    if (vfOwChalSt.splinters.length > 64) {
      vfOwChalSt.splinters.splice(0, vfOwChalSt.splinters.length - 64);
    }
  }

  function vfOwKistenSchritt(dt) {
    if (!vfOwDaten) return;
    if (vfOwChalSt.dataRef !== vfOwDaten) vfOwChallengesBauen(vfOwDaten);
    const s = VF_OW_MASSSTAB;

    // 1. Aktive 3D-Holzsplitter mit Schwerkraft (-14 m/s2) & Bodenabprall simulieren
    const spl = vfOwChalSt.splinters;
    for (let i = spl.length - 1; i >= 0; i--) {
      const p = spl[i];
      p.life -= dt;
      if (p.life <= 0) {
        spl.splice(i, 1);
        continue;
      }
      p.vy -= 14.0 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.wx * dt;
      p.ry += p.wy * dt;
      p.rz += p.wz * dt;

      const bd = vfOwBoden(p.x * s, p.z * s);
      const minY = bd.zM + 0.05;
      if (p.y < minY) {
        p.y = minY;
        if (p.vy < -0.5) p.vy = -p.vy * 0.36;
        else p.vy = 0;
        p.vx *= 0.68;
        p.vz *= 0.68;
        p.wx *= 0.70;
        p.wy *= 0.70;
        p.wz *= 0.70;
      }
    }

    // 2. Spieler-Kollision mit unversehrten Holzkisten (<= 2.35 m, Tempo > 5 km/h, AGL < 4 m)
    if (typeof VF === 'undefined' || !VF || !VF.aktiv) return;
    const kmh = vfOwSpielerKmh();
    if (kmh <= 5.0) return;
    if (vfOwSpielerAglM(VF.x, VF.y) >= 4.0) return;

    const pmx = (VF.x || 0) * VF_OW_INV_MASSSTAB;
    const pmz = (VF.y || 0) * VF_OW_INV_MASSSTAB;
    let pVxM = (VF.vxW || 0) * VF_OW_INV_MASSSTAB;
    let pVzM = (VF.vyW || 0) * VF_OW_INV_MASSSTAB;
    if (Math.hypot(pVxM, pVzM) < 0.5) {
      const hRad = ((VF.h || 0) * Math.PI) / 180;
      const spdMs = kmh / 3.6;
      pVxM = Math.sin(hRad) * spdMs;
      pVzM = -Math.cos(hRad) * spdMs;
    }

    const st = vfCcStateHolen();
    const list = vfOwChalSt.kisten;

    for (let i = 0; i < list.length; i++) {
      const k = list[i];
      if (k.smashed) continue;
      const dx = pmx - k.mx, dz = pmz - k.mz;
      if (dx * dx + dz * dz > 2.35 * 2.35) continue;

      k.smashed = true;
      vfOwKistenSplitterSpawnen(k, pVxM, pVzM);
      vfOwKisteTon();
      vfOwRumble(0.55, 0.42, 130);
      if (typeof vfUltraFunken === 'function') {
        try { vfUltraFunken(k.xW, k.zW, 10, 0.65); } catch (e) { /* egal */ }
      }

      if (st.kisten.indexOf(k.id) < 0) {
        st.kisten.push(k.id);
        const neu = vfCcPruefeFreischaltungen(st, 'kisten');
        vfCcSpeichern();
        if (neu.length) {
          vfOwFanfareTon();
          vfOwToast(vfOwT('Freigeschaltet') + ': ' + neu.map((x) => x.name).join(', ') + '!');
        } else {
          vfOwToast(vfOwT('Holzkiste zerstört!') + ' (' + Math.min(st.kisten.length, 3) + '/3)');
        }
        vfOwChalHudAktualisieren();
      } else {
        vfOwToast(vfOwT('Holzkiste zerstört!'));
      }
    }
  }

  // ---- 3 Live Roaming Unique Sketchfab Hero Cars (deterministische MP-Synchronisation!) ----
  function vfOwHeroUhrMs() {
    if (typeof im !== 'undefined' && im && im.an && im.raum) {
      if (typeof imCfJetzt === 'function') {
        const t = imCfJetzt();
        if (Number.isFinite(t)) return t;
      }
      if (typeof imRennenServerJetzt === 'function') {
        const t = imRennenServerJetzt();
        if (Number.isFinite(t)) return t;
      }
    }
    return Date.now();
  }

  function vfOwHeroRouteBauen(D, spec) {
    const lanes = (D && Array.isArray(D.trafficLanes)) ? D.trafficLanes : [];
    const roads = (D && Array.isArray(D.roads)) ? D.roads : [];
    let srcPts = null;

    for (let li = 0; li < spec.laneIds.length && !srcPts; li++) {
      for (let i = 0; i < lanes.length; i++) {
        if (lanes[i] && lanes[i].id === spec.laneIds[li] && Array.isArray(lanes[i].pts) && lanes[i].pts.length >= 4) {
          srcPts = lanes[i].pts;
          break;
        }
      }
    }
    for (let ri = 0; ri < spec.roadIds.length && !srcPts; ri++) {
      for (let i = 0; i < roads.length; i++) {
        if (roads[i] && roads[i].id === spec.roadIds[ri] && Array.isArray(roads[i].pts) && roads[i].pts.length >= 4) {
          srcPts = roads[i].pts;
          break;
        }
      }
    }
    if (!srcPts && lanes.length > 0 && Array.isArray(lanes[0].pts) && lanes[0].pts.length >= 4) {
      srcPts = lanes[0].pts;
    }

    const pts = [];
    if (srcPts) {
      for (let i = 0; i < srcPts.length; i++) {
        const p = srcPts[i];
        if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[2])) continue;
        const y = Number.isFinite(p[1]) ? p[1] : 0;
        if (pts.length > 0) {
          const prev = pts[pts.length - 1];
          if (Math.hypot(p[0] - prev[0], p[2] - prev[2]) < 0.25) continue;
        }
        pts.push([+p[0], +y, +p[2]]);
      }
    }
    if (pts.length < 4) {
      // Synthetische Fallback-Schleife
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push([Math.cos(a) * 520, 10, Math.sin(a) * 420]);
      }
    }
    // Geschlossener Rundkurs
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[2] - last[2]) > 0.5) {
      pts.push([first[0], first[1], first[2]]);
    }

    const n = pts.length;
    const px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n), cumS = new Float32Array(n);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      px[i] = pts[i][0]; py[i] = pts[i][1]; pz[i] = pts[i][2];
      if (i > 0) acc += Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1], pz[i] - pz[i - 1]);
      cumS[i] = acc;
    }
    return { n, px, py, pz, cumS, totalLen: Math.max(10, acc) };
  }

  function vfOwHeroRouteSample(rt, sIn) {
    const len = rt.totalLen;
    let s = sIn % len;
    if (s < 0) s += len;
    const cumS = rt.cumS;
    let lo = 0, hi = rt.n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cumS[mid] <= s) lo = mid; else hi = mid;
    }
    const segL = cumS[hi] - cumS[lo];
    const t = segL > 1e-5 ? vfOwClamp((s - cumS[lo]) / segL, 0, 1) : 0;
    const mx = rt.px[lo] + (rt.px[hi] - rt.px[lo]) * t;
    const yM = rt.py[lo] + (rt.py[hi] - rt.py[lo]) * t;
    const mz = rt.pz[lo] + (rt.pz[hi] - rt.pz[lo]) * t;

    let tx = rt.px[hi] - rt.px[lo], tz = rt.pz[hi] - rt.pz[lo];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    if (t > 0.65 && hi < rt.n - 1) {
      const ni = hi + 1;
      let nx = rt.px[ni] - rt.px[hi], nz = rt.pz[ni] - rt.pz[hi];
      const nl = Math.hypot(nx, nz) || 1;
      const w = (t - 0.65) * 1.1;
      tx = tx * (1 - w) + (nx / nl) * w;
      tz = tz * (1 - w) + (nz / nl) * w;
    } else if (t < 0.35 && lo > 0) {
      const pi = lo - 1;
      let px0 = rt.px[lo] - rt.px[pi], pz0 = rt.pz[lo] - rt.pz[pi];
      const pl = Math.hypot(px0, pz0) || 1;
      const w = (0.35 - t) * 1.1;
      tx = tx * (1 - w) + (px0 / pl) * w;
      tz = tz * (1 - w) + (pz0 / pl) * w;
    }
    const l2 = Math.hypot(tx, tz) || 1;
    tx /= l2; tz /= l2;
    const hDeg = Math.atan2(tx, -tz) * 180 / Math.PI;
    return { mx, yM, mz, tx, tz, hDeg };
  }

  function vfOwHeroInit(D) {
    if (!D) return;
    const list = [];
    const out = [];
    for (let i = 0; i < VF_OW_HERO_SPECS.length; i++) {
      const sp = VF_OW_HERO_SPECS[i];
      const route = vfOwHeroRouteBauen(D, sp);
      const phase0 = route.totalLen * sp.phaseFrac;
      const hero = {
        id: sp.id,
        name: sp.name,
        speedMs: sp.speedMs,
        wheelR: sp.wheelR,
        route,
        phase0,
        sOffset: 0,
        vNow: sp.speedMs,
        rad: 0,
        lenk: 0,
        bremse: false,
        mx: 0, yM: 0, mz: 0, hDeg: 0,
        tx: 0, tz: -1,
        shoved: false,
        shoveT: 0,
        shoveVx: 0,
        shoveVz: 0,
        shoveYawRate: 0,
        shoveOffDist: 0,
        takedownReported: false,
        sActual: phase0,
      };
      list.push(hero);
      out.push({ id: sp.id, x: 0, y: 0, z: 0, h: 0, kmh: sp.speedMs * 3.6, rad: 0, lenk: 0, bremse: false });
    }
    vfOwHeroes.list = list;
    vfOwHeroes.out = out;
    vfOwHeroes.dataRef = D;
    vfOwHeroes.steppedOnce = false;
    vfOwHeroes.lastClockMs = 0;
    vfOwHeroSchritt(0);
  }

  function vfOwHeroSchritt(dt) {
    const D = vfOwDaten;
    if (!D) return;
    if (vfOwHeroes.dataRef !== D || vfOwHeroes.list.length !== VF_OW_HERO_SPECS.length) {
      vfOwHeroInit(D);
      if (dt <= 0) return;
    }
    const list = vfOwHeroes.list;
    const out = vfOwHeroes.out;
    const s = VF_OW_MASSSTAB;
    const dts = vfOwClamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    const clockNow = vfOwHeroUhrMs();
    vfOwHeroes.lastClockMs = clockNow;
    if (dts > 0) vfOwHeroes.steppedOnce = true;
    const tSec = clockNow * 0.001;

    const hasPlayer = (typeof VF !== 'undefined' && VF && VF.aktiv && !VF.hubschrauber && !VF.flieger);
    const pmx = hasPlayer ? (VF.x || 0) * VF_OW_INV_MASSSTAB : 1e9;
    const pmz = hasPlayer ? (VF.y || 0) * VF_OW_INV_MASSSTAB : 1e9;
    const pVxM = hasPlayer ? (VF.vxW || 0) * VF_OW_INV_MASSSTAB : 0;
    const pVzM = hasPlayer ? (VF.vyW || 0) * VF_OW_INV_MASSSTAB : 0;

    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      const rt = h.route;
      const len = rt.totalLen;
      const sBase = ((h.phase0 + h.speedMs * tSec) % len + len) % len;

      if (h.shoved && dts > 0) {
        h.shoveT = Math.max(0, h.shoveT - dts);
        h.mx += h.shoveVx * dts;
        h.mz += h.shoveVz * dts;
        h.hDeg += (h.shoveYawRate * 180 / Math.PI) * dts;
        const damp = Math.exp(-2.8 * dts);
        h.shoveVx *= damp; h.shoveVz *= damp;
        h.shoveYawRate *= Math.exp(-3.0 * dts);
        h.vNow = Math.hypot(h.shoveVx, h.shoveVz);
        h.bremse = true;
        h.lenk = vfOwClamp(h.shoveYawRate * 0.12, -0.45, 0.45);
        const hRad = h.hDeg * Math.PI / 180;
        h.tx = Math.sin(hRad); h.tz = -Math.cos(hRad);

        const refPt = vfOwHeroRouteSample(rt, h.sActual);
        const along = (h.mx - refPt.mx) * refPt.tx + (h.mz - refPt.mz) * refPt.tz;
        h.sActual = ((h.sActual + along) % len + len) % len;
        const refPt2 = vfOwHeroRouteSample(rt, h.sActual);
        const offM = Math.hypot(h.mx - refPt2.mx, h.mz - refPt2.mz);
        if (offM > h.shoveOffDist) h.shoveOffDist = offM;
        if (!h.takedownReported && offM >= 1.9) {
          h.takedownReported = true;
          vfCcTakedownMelden('hero_' + h.id);
        }
        const bd = vfOwBoden(h.mx * s, h.mz * s);
        h.yM = Math.max(-0.25, bd.zM + (bd.onBridge ? 0.05 : 0.04));
        h.rad += (h.vNow * dts) / h.wheelR;
        if (h.shoveT <= 0) {
          h.shoved = false;
          h.sOffset = 0;
          h.vNow = h.speedMs;
          h.shoveOffDist = 0;
          h.takedownReported = false;
        }
      } else {
        const curS = ((sBase + h.sOffset) % len + len) % len;
        const smp = vfOwHeroRouteSample(rt, curS);
        const aheadSmp = vfOwHeroRouteSample(rt, curS + 14.0);
        const bd = vfOwBoden(smp.mx * s, smp.mz * s, smp.yM);
        const yGround = Math.max(bd.zM, smp.yM) + (bd.onBridge ? 0.05 : 0.08);

        // Sanfte Kollisionsvermeidung (Spieler innerhalb 10 m direkt voraus -> weich bremsen)
        let brakeNow = false;
        if (hasPlayer) {
          const dx = pmx - smp.mx, dz = pmz - smp.mz;
          const dist2 = dx * dx + dz * dz;
          if (dist2 < 121.0) {
            const ahead = dx * smp.tx + dz * smp.tz;
            const lat = Math.abs(dx * (-smp.tz) + dz * smp.tx);
            if (ahead > -0.5 && ahead <= 10.0 && lat < 2.6) {
              brakeNow = true;
            }
            // Sanfte Beruehrung / Abdrangen des Hero Cars!
            if (dist2 < 2.55 * 2.55 && dts > 0) {
              const dist = Math.sqrt(dist2) || 0.01;
              const nx = dx / dist, nz = dz / dist; // Hero -> Spieler
              const pen = 2.55 - dist;
              VF.x += nx * (pen * 0.55) * s;
              VF.y += nz * (pen * 0.55) * s;
              const relSpd = Math.hypot(pVxM - smp.tx * h.vNow, pVzM - smp.tz * h.vNow);
              if (relSpd > 4.5) {
                const pSpd = Math.hypot(pVxM, pVzM);
                let dirX = -nx * 0.65 + (pSpd > 0.5 ? (pVxM / pSpd) * 0.35 : 0);
                let dirZ = -nz * 0.65 + (pSpd > 0.5 ? (pVzM / pSpd) * 0.35 : 0);
                const dl = Math.hypot(dirX, dirZ) || 1;
                dirX /= dl; dirZ /= dl;
                const shSpd = vfOwClamp(7.5 + relSpd * 0.45, 7.5, 15.0);
                h.shoved = true;
                h.shoveT = 4.5;
                h.shoveVx = dirX * shSpd;
                h.shoveVz = dirZ * shSpd;
                h.shoveYawRate = ((i & 1) ? 1 : -1) * 3.4;
                h.sActual = curS;
                h.mx = smp.mx; h.mz = smp.mz; h.yM = yGround; h.hDeg = smp.hDeg;
                h.bremse = true;
                vfOwRumble(0.5, 0.35, 120);
              }
            }
          }
        }

        if (!h.shoved) {
          h.bremse = brakeNow;
          if (dts > 0) {
            if (brakeNow) {
              h.vNow = Math.max(0, h.vNow - 16.0 * dts);
              h.sOffset = vfOwClamp(h.sOffset + (h.vNow - h.speedMs) * dts, -len * 0.45, len * 0.45);
            } else if (Math.abs(h.sOffset) > 0.05 || Math.abs(h.vNow - h.speedMs) > 0.15) {
              const vTgt = vfOwClamp(h.speedMs - h.sOffset * 0.45, h.speedMs * 0.6, h.speedMs * 1.25);
              h.vNow += vfOwClamp((vTgt - h.vNow) * 2.2, -6.0, 5.5) * dts;
              h.sOffset = vfOwClamp(h.sOffset + (h.vNow - h.speedMs) * dts, -len * 0.45, len * 0.45);
              if (Math.abs(h.sOffset) < 0.05 && Math.abs(h.vNow - h.speedMs) < 0.2) {
                h.sOffset = 0; h.vNow = h.speedMs;
              }
            } else {
              h.vNow = h.speedMs;
            }
            h.rad += (h.vNow * dts) / h.wheelR;
          } else {
            h.vNow = h.speedMs;
            h.rad = ((h.phase0 + h.speedMs * tSec) / h.wheelR) % (Math.PI * 2000);
          }

          h.sActual = curS;
          h.mx = smp.mx;
          h.yM = yGround;
          h.mz = smp.mz;
          h.tx = smp.tx;
          h.tz = smp.tz;
          h.hDeg = smp.hDeg;
          const dH = vfOwWinkelDiff(smp.hDeg, aheadSmp.hDeg);
          h.lenk = vfOwClamp(dH * Math.PI / 180 * 0.65, -0.45, 0.45);
        }
      }

      const o = out[i];
      o.id = h.id;
      o.x = h.mx * s;
      o.y = h.mz * s;
      o.z = h.yM * s;
      o.h = h.hDeg;
      o.kmh = h.vNow * 3.6;
      o.rad = h.rad;
      o.lenk = h.lenk;
      o.bremse = !!h.bremse;
    }
  }

  function vfOwHeroListe() {
    if (vfOwDaten && (vfOwHeroes.dataRef !== vfOwDaten || !vfOwHeroes.list.length)) {
      vfOwHeroInit(vfOwDaten);
    } else if (vfOwDaten && !vfOwHeroes.steppedOnce && vfOwHeroes.lastClockMs !== vfOwHeroUhrMs()) {
      vfOwHeroSchritt(0);
    }
    return vfOwHeroes.out;
  }

  // =========================================================================
  // 7. HAUPT-RENDERER: vfOwBauen, vfOwMalen, vfOwWeg
  // =========================================================================

  function vfOwBauen(gl) {
    const D = vfOwDaten;
    if (!D || !D.heightM) return null;
    const qual = !!(typeof VF !== 'undefined' && VF && VF.grafik);

    const tex = vfOwTexturenBauen(gl, D, qual);
    const terr = vfOwTerrainChunksBauen(gl, D);
    const ocean = vfOwOceanBauen(gl);
    const roadGeom = vfOwStrassenBauen(gl, D);
    const blitzerGpu = vfOwBlitzerBauen(gl);
    const crateItems = vfOwKistenBauen(gl);
    const splinterDyn = vfOwSplitterGpuInit(gl);
    const useU3Trees = !!(typeof vfU3NaturDa === 'function' && vfU3NaturDa());
    const treeCells = useU3Trees ? [] : vfOwWaldBauen(gl, D);

    const terrProg = vfOwTerrainProg(gl, qual);
    const oceanProg = vfOwOceanProg(gl);
    const roadProg = vfOwRoadProg(gl, qual);
    const szeneProg = vfOwSzeneProg(gl);
    const treeProg = vfOwTreeProg(gl);

    const szeneTiles = (D.szeneTiles || []).map((t0) => ({
      tx: t0.tx, tz: t0.tz, key: t0.key, file: t0.file,
      box: t0.box.slice(),
      state: 'idle',
      vbo: null,
      count: 0,
    }));

    const ow = {
      gl,
      disposed: false,
      u3: !!terrProg.u3,
      u3S: terrProg.u3S || 0,
      terrProg,
      oceanProg,
      roadProg,
      szeneProg,
      treeProg,
      tex,
      terrChunks: terr.chunks,
      lodIbos: terr.lodIbos,
      ocean,
      roadChunks: roadGeom.roadChunks,
      infraChunks: roadGeom.infraChunks,
      blitzerBatch: blitzerGpu.blitzerBatch,
      blitzerDyn: blitzerGpu.blitzerDyn,
      crateItems,
      splinterDyn,
      szeneTiles,
      szeneInFlight: 0,
      treeCells,
      eb: new Float32Array(24),
      tmpOne: [null],
    };
    if (typeof VF !== 'undefined' && VF) VF.ow = ow;
    vfOwHudBauen();
    return ow;
  }

  function vfOwMalen(gl, pv, auge) {
    if (typeof VF === 'undefined' || !VF) return;
    if (!vfOwDaten) return;

    const wantU3 = vfOwU3Aktiv(gl);
    const wantU3S = wantU3 && typeof vfU3Stufe === 'function' ? vfU3Stufe() : 0;
    if (!VF.ow || VF.ow.gl !== gl || VF.ow.u3 !== wantU3 || VF.ow.u3S !== wantU3S) {
      if (VF.ow && VF.ow.gl === gl) vfOwWeg(gl);
      VF.ow = vfOwBauen(gl);
    }
    const O = VF.ow;
    if (!O || !O.terrProg) return;

    const eb = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv, O.eb) : null;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const sunDir = (typeof vfSonne === 'function' ? vfSonne() : null) || [0.46, 0.76, 0.45];
    const T = O.tex;
    const ax = auge ? auge[0] : 0, az = auge ? auge[2] : 0;
    const tSek = (typeof VF.frameZeitS === 'number')
      ? VF.frameZeitS
      : ((typeof performance !== 'undefined' ? performance.now() : 0) * 0.001) % 3600;
    const regenVal = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const tzObj = typeof vfTz === 'function' ? vfTz() : null;
    const tzId = (tzObj && tzObj.id) || 'mittag';
    const nachtF = tzId === 'nacht' ? 1.0 : (tzId === 'abend' || tzId === 'morgen' || tzId === 'daemmerung') ? 0.55 : 0.0;

    const bindT = (unit, texObj, loc) => {
      if (!loc || !texObj) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texObj);
      gl.uniform1i(loc, unit);
    };
    const unbindUnits = (maxUnit) => {
      for (let tu = maxUnit; tu >= 1; tu--) {
        gl.activeTexture(gl.TEXTURE0 + tu);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.activeTexture(gl.TEXTURE0);
    };
    const boxDist2 = (b) => {
      if (typeof vfBoxDist2XZ === 'function') return vfBoxDist2XZ(b, ax, az);
      const dx = ax < b[0] ? b[0] - ax : (ax > b[3] ? ax - b[3] : 0);
      const dz = az < b[2] ? b[2] - az : (az > b[5] ? az - b[5] : 0);
      return dx * dx + dz * dz;
    };

    // Lazy-Scenery-Stream antriggern (max. 2 gleichzeitige Downloads, 0 ms Hitch!)
    vfOwSzeneStreamUpdate(gl, O, auge);

    // -----------------------------------------------------------------------
    // 1. 16 x 16 Frustum-geculltes 3-LOD PBR-Terrain (Anti-Naht-Schuerzen!)
    // -----------------------------------------------------------------------
    {
      const P = O.terrProg, u = P.u;
      gl.useProgram(P.p);
      for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
      if (u.m) gl.uniformMatrix4fv(u.m, false, P.pv);
      if (u.regen) gl.uniform1f(u.regen, regenVal);
      if (T) {
        bindT(0, T.grass,   u.uGrass);
        bindT(2, T.rock,    u.uRock);
        bindT(3, T.sand,    u.uSand);
        bindT(4, T.clay,    u.uClay);
        bindT(5, T.gravel,  u.uGravel);
        bindT(6, T.asphalt, u.uAsphalt);
      }
      if (P.u3) {
        vfOwU3Setzen(gl, P, auge, 7, true);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, u);
        if (u.uSunDir) gl.uniform3f(u.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
        if (P.qual && u.schatt) {
          const hatSch = !!(VF.schatte && VF.schM);
          gl.uniform1f(u.schatt, hatSch ? 1 : 0);
          if (hatSch) { for (let i = 0; i < 16; i++) P.schM[i] = VF.schM[i]; gl.uniformMatrix4fv(u.schM, false, P.schM); }
          else gl.uniformMatrix4fv(u.schM, false, VF_EINS);
          gl.uniform1i(u.sch, 1);
          if (u.bias) gl.uniform1f(u.bias, typeof VF_SCHATTEN_BIAS === 'number' ? VF_SCHATTEN_BIAS : 0.002);
          if (u.biasPixel) gl.uniform1f(u.biasPixel, VF.schatte ? ((typeof VF_SCHATTEN_PCF === 'number' ? VF_SCHATTEN_PCF : 1.5) / VF.schatte.size) : 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, VF.schatte ? VF.schatte.tex : (typeof vfGl2LeerSchatten === 'function' ? vfGl2LeerSchatten(gl) : null));
        }
        gl.activeTexture(gl.TEXTURE0);
      }

      const lod0D2 = (550 * VF_OW_MASSSTAB) * (550 * VF_OW_MASSSTAB);
      const lod1D2 = (1550 * VF_OW_MASSSTAB) * (1550 * VF_OW_MASSSTAB);
      const pidT = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(P.p) : 0;
      if (!gl2) {
        gl.enableVertexAttribArray(P.ap);
        gl.enableVertexAttribArray(P.an);
        gl.enableVertexAttribArray(P.aw1);
        gl.enableVertexAttribArray(P.aw2);
      }
      for (let i = 0; i < O.terrChunks.length; i++) {
        const ch = O.terrChunks[i];
        if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, ch.box)) continue;
        const d2 = boxDist2(ch.box);
        const lod = d2 < lod0D2 ? 0 : (d2 < lod1D2 ? 1 : 2);
        const ib = O.lodIbos[lod];
        if (gl2) {
          vfGl2VaoHolen(gl, ch, pidT * 4 + lod, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.ibo);
            gl.enableVertexAttribArray(P.ap);  gl.vertexAttribPointer(P.ap,  3, gl.FLOAT, false, 56, 0);
            gl.enableVertexAttribArray(P.an);  gl.vertexAttribPointer(P.an,  3, gl.FLOAT, false, 56, 12);
            gl.enableVertexAttribArray(P.aw1); gl.vertexAttribPointer(P.aw1, 4, gl.FLOAT, false, 56, 24);
            gl.enableVertexAttribArray(P.aw2); gl.vertexAttribPointer(P.aw2, 4, gl.FLOAT, false, 56, 40);
          });
          gl.drawElements(gl.TRIANGLES, ib.count, gl.UNSIGNED_SHORT, 0);
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib.ibo);
          gl.vertexAttribPointer(P.ap,  3, gl.FLOAT, false, 56, 0);
          gl.vertexAttribPointer(P.an,  3, gl.FLOAT, false, 56, 12);
          gl.vertexAttribPointer(P.aw1, 4, gl.FLOAT, false, 56, 24);
          gl.vertexAttribPointer(P.aw2, 4, gl.FLOAT, false, 56, 40);
          gl.drawElements(gl.TRIANGLES, ib.count, gl.UNSIGNED_SHORT, 0);
        }
      }
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(P.ap);
        gl.disableVertexAttribArray(P.an);
        gl.disableVertexAttribArray(P.aw1);
        gl.disableVertexAttribArray(P.aw2);
      }
      unbindUnits(7);
    }

    // -----------------------------------------------------------------------
    // 2. Animiertes Tuerkis-Mittelmeer (y = 0, -4500..+4500 m, Kuestenschaum!)
    // -----------------------------------------------------------------------
    if (O.oceanProg && O.ocean && T && T.depth) {
      const OP = O.oceanProg, ou = OP.u;
      gl.useProgram(OP.p);
      for (let i = 0; i < 16; i++) OP.pv[i] = pv[i];
      if (ou.m) gl.uniformMatrix4fv(ou.m, false, OP.pv);
      if (ou.uZeit) gl.uniform1f(ou.uZeit, tSek);
      bindT(0, T.depth, ou.uDepthTex);
      if (OP.u3) {
        vfOwU3Setzen(gl, OP, auge, -1, false);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, ou);
        if (ou.uSunDir) gl.uniform3f(ou.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (ou.aug && auge) gl.uniform3f(ou.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }
      const wasBlend = gl.isEnabled(gl.BLEND);
      const wasCull = gl.isEnabled(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      if (wasCull) gl.disable(gl.CULL_FACE);
      if (gl2) {
        vfGl2VaoHolen(gl, O.ocean.vaoOwner, vfGl2ProgId(OP.p), () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, O.ocean.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, O.ocean.ibo);
          gl.enableVertexAttribArray(OP.ap); gl.vertexAttribPointer(OP.ap, 3, gl.FLOAT, false, 12, 0);
        });
        gl.drawElements(gl.TRIANGLES, O.ocean.idxCount, gl.UNSIGNED_SHORT, 0);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, O.ocean.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, O.ocean.ibo);
        gl.enableVertexAttribArray(OP.ap);
        gl.vertexAttribPointer(OP.ap, 3, gl.FLOAT, false, 12, 0);
        gl.drawElements(gl.TRIANGLES, O.ocean.idxCount, gl.UNSIGNED_SHORT, 0);
        gl.disableVertexAttribArray(OP.ap);
      }
      gl.depthMask(true);
      if (!wasBlend) gl.disable(gl.BLEND);
      if (wasCull) gl.enable(gl.CULL_FACE);
    }

    // -----------------------------------------------------------------------
    // 3. 4 x 4 Frustum-gecullte 3D-Strassenbaender (Autostrada, Pass, Pflaster, Kerbs, Runway)
    // -----------------------------------------------------------------------
    if (O.roadProg && O.roadChunks && O.roadChunks.length > 0) {
      const RP = O.roadProg, ru = RP.u;
      gl.useProgram(RP.p);
      for (let i = 0; i < 16; i++) RP.pv[i] = pv[i];
      if (ru.m) gl.uniformMatrix4fv(ru.m, false, RP.pv);
      if (ru.regen) gl.uniform1f(ru.regen, regenVal);
      if (T) {
        bindT(0, T.asphalt, ru.uAsphalt);
        bindT(2, T.cobble,  ru.uCobble);
        bindT(3, T.gravel,  ru.uGravel);
        bindT(4, T.clay,    ru.uClay);
      }
      if (RP.u3) {
        vfOwU3Setzen(gl, RP, auge, 5, true);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, ru);
        if (ru.uSunDir) gl.uniform3f(ru.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (ru.aug && auge) gl.uniform3f(ru.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }

      const wasPoly = gl.isEnabled(gl.POLYGON_OFFSET_FILL);
      const wasBlendR = gl.isEnabled(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.5);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const pidR = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(RP.p) : 0;
      if (!gl2) {
        gl.enableVertexAttribArray(RP.ap);
        gl.enableVertexAttribArray(RP.an);
        gl.enableVertexAttribArray(RP.auv);
        gl.enableVertexAttribArray(RP.ameta);
      }
      for (let i = 0; i < O.roadChunks.length; i++) {
        const ch = O.roadChunks[i];
        if (!ch.count) continue;
        if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, ch.box)) continue;
        if (gl2) {
          vfGl2VaoHolen(gl, ch, pidR, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
            gl.enableVertexAttribArray(RP.ap);    gl.vertexAttribPointer(RP.ap,    3, gl.FLOAT, false, 48, 0);
            gl.enableVertexAttribArray(RP.an);    gl.vertexAttribPointer(RP.an,    3, gl.FLOAT, false, 48, 12);
            gl.enableVertexAttribArray(RP.auv);   gl.vertexAttribPointer(RP.auv,   2, gl.FLOAT, false, 48, 24);
            gl.enableVertexAttribArray(RP.ameta); gl.vertexAttribPointer(RP.ameta, 4, gl.FLOAT, false, 48, 32);
          });
          gl.drawArrays(gl.TRIANGLES, 0, ch.count);
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
          gl.vertexAttribPointer(RP.ap,    3, gl.FLOAT, false, 48, 0);
          gl.vertexAttribPointer(RP.an,    3, gl.FLOAT, false, 48, 12);
          gl.vertexAttribPointer(RP.auv,   2, gl.FLOAT, false, 48, 24);
          gl.vertexAttribPointer(RP.ameta, 4, gl.FLOAT, false, 48, 32);
          gl.drawArrays(gl.TRIANGLES, 0, ch.count);
        }
      }
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(RP.ap);
        gl.disableVertexAttribArray(RP.an);
        gl.disableVertexAttribArray(RP.auv);
        gl.disableVertexAttribArray(RP.ameta);
      }
      if (!wasPoly) gl.disable(gl.POLYGON_OFFSET_FILL);
      if (!wasBlendR) gl.disable(gl.BLEND);
      unbindUnits(5);
    }

    // -----------------------------------------------------------------------
    // 4. 3D-Infrastruktur (Viadukte, Tunnel, Galerien, Leitplanken) + Lazy-3D-Szene (Atlas + PBR + Emissive)
    // -----------------------------------------------------------------------
    if (O.szeneProg) {
      const SP = O.szeneProg, su = SP.u;
      gl.useProgram(SP.p);
      for (let i = 0; i < 16; i++) SP.pv[i] = pv[i];
      if (su.m) gl.uniformMatrix4fv(su.m, false, SP.pv);
      if (su.uNacht) gl.uniform1f(su.uNacht, nachtF);
      if (T && T.atlas) bindT(0, T.atlas, su.uAtlas);
      if (SP.u3) {
        vfOwU3Setzen(gl, SP, auge, 2, false);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, su);
        if (su.uSunDir) gl.uniform3f(su.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (su.aug && auge) gl.uniform3f(su.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }

      const wasCullS = gl.isEnabled(gl.CULL_FACE);
      if (wasCullS) gl.disable(gl.CULL_FACE);
      const pidS = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(SP.p) : 0;
      if (!gl2) {
        gl.enableVertexAttribArray(SP.ap);
        gl.enableVertexAttribArray(SP.an);
        gl.enableVertexAttribArray(SP.auv);
        gl.enableVertexAttribArray(SP.ac);
      }

      const drawBatch11 = (list, onlyReady) => {
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (onlyReady && item.state !== 'ready') continue;
          if (!item.vbo || !item.count) continue;
          if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, item.box)) continue;
          if (gl2) {
            vfGl2VaoHolen(gl, item, pidS, () => {
              gl.bindBuffer(gl.ARRAY_BUFFER, item.vbo);
              gl.enableVertexAttribArray(SP.ap);  gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
              gl.enableVertexAttribArray(SP.an);  gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
              gl.enableVertexAttribArray(SP.auv); gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
              gl.enableVertexAttribArray(SP.ac);  gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
            });
            gl.drawArrays(gl.TRIANGLES, 0, item.count);
          } else {
            gl.bindBuffer(gl.ARRAY_BUFFER, item.vbo);
            gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
            gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
            gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
            gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
            gl.drawArrays(gl.TRIANGLES, 0, item.count);
          }
        }
      };

      if (O.infraChunks && O.infraChunks.length) drawBatch11(O.infraChunks, false);
      if (O.szeneTiles && O.szeneTiles.length) drawBatch11(O.szeneTiles, true);

      // 6 Filmreferenz-3D-Blitzer + dynamische 24-Segment-Strobe-LEDs
      if (O.blitzerBatch) { O.tmpOne[0] = O.blitzerBatch; drawBatch11(O.tmpOne, false); }
      if (O.blitzerDyn) {
        vfOwBlitzerDynUpdate(gl, O);
        if (O.blitzerDyn.count > 0) { O.tmpOne[0] = O.blitzerDyn; drawBatch11(O.tmpOne, false); }
      }

      // 12 Filmreferenz-3D-Holzkisten (nur unzerstoerte, 420-m- & Frustum-gecullt)
      if (O.crateItems && O.crateItems.length) {
        const maxCrateD2 = (420 * VF_OW_MASSSTAB) * (420 * VF_OW_MASSSTAB);
        for (let ci = 0; ci < O.crateItems.length; ci++) {
          const item = O.crateItems[ci];
          if (!item || !item.crate || item.crate.smashed) continue;
          if (boxDist2(item.box) > maxCrateD2) continue;
          O.tmpOne[0] = item;
          drawBatch11(O.tmpOne, false);
        }
      }

      // Wirbelnde 3D-Holzsplitter zerstoerter Kisten
      if (O.splinterDyn && vfOwChalSt.splinters.length > 0) {
        vfOwSplitterMalen(gl, O, SP, gl2, pidS);
      }

      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(SP.ap);
        gl.disableVertexAttribArray(SP.an);
        gl.disableVertexAttribArray(SP.auv);
        gl.disableVertexAttribArray(SP.ac);
      }
      if (wasCullS) gl.enable(gl.CULL_FACE);
      unbindUnits(2);
    }

    // -----------------------------------------------------------------------
    // 5. Fallback-Mittelmeer-Wald (nur ohne Ultra-Fotobaeume aus 60r-ultra-natur.js)
    // -----------------------------------------------------------------------
    const hatU3Baeume = !!(typeof vfU3NaturDa === 'function' && vfU3NaturDa());
    if (!hatU3Baeume && O.treeProg && O.treeCells && O.treeCells.length > 0) {
      const TP = O.treeProg, tu = TP.u;
      const distM = (VF.umwPass || VF.spiegelPass) ? 320 : (O.u3S === 1 ? 520 : 680);
      const maxDistW = distM * VF_OW_MASSSTAB;
      const fadeStartW = maxDistW * 0.84;
      const maxDist2 = (maxDistW + 40) * (maxDistW + 40);

      gl.useProgram(TP.p);
      for (let i = 0; i < 16; i++) TP.pv[i] = pv[i];
      if (tu.m) gl.uniformMatrix4fv(tu.m, false, TP.pv);
      if (tu.uZeitV) gl.uniform1f(tu.uZeitV, tSek);
      const wStr = (typeof VF_U3_EXT !== 'undefined' && VF_U3_EXT && typeof VF_U3_EXT.wind === 'number') ? VF_U3_EXT.wind : 1.0;
      if (tu.uWindV) gl.uniform1f(tu.uWindV, wStr);
      if (tu.uFade) gl.uniform2f(tu.uFade, fadeStartW, maxDistW);
      if (TP.u3) {
        vfOwU3Setzen(gl, TP, auge, -1, false);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, tu);
        if (tu.uSunDir) gl.uniform3f(tu.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (tu.auge && auge) gl.uniform3f(tu.auge, auge[0], auge[1], auge[2]);
      }

      const pidB = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(TP.p) : 0;
      if (!gl2) {
        gl.enableVertexAttribArray(TP.ap);
        gl.enableVertexAttribArray(TP.an);
        gl.enableVertexAttribArray(TP.ac);
        if (TP.asw >= 0) gl.enableVertexAttribArray(TP.asw);
      }
      for (let i = 0; i < O.treeCells.length; i++) {
        const cell = O.treeCells[i];
        if (boxDist2(cell.box) > maxDist2) continue;
        if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, cell.box)) continue;
        if (gl2) {
          vfGl2VaoHolen(gl, cell, pidB, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, cell.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cell.ibo);
            gl.enableVertexAttribArray(TP.ap); gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, 40, 0);
            gl.enableVertexAttribArray(TP.an); gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, 40, 12);
            gl.enableVertexAttribArray(TP.ac); gl.vertexAttribPointer(TP.ac, 3, gl.FLOAT, false, 40, 24);
            if (TP.asw >= 0) { gl.enableVertexAttribArray(TP.asw); gl.vertexAttribPointer(TP.asw, 1, gl.FLOAT, false, 40, 36); }
          });
          gl.drawElements(gl.TRIANGLES, cell.idxCount, gl.UNSIGNED_SHORT, 0);
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, cell.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cell.ibo);
          gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, 40, 0);
          gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, 40, 12);
          gl.vertexAttribPointer(TP.ac, 3, gl.FLOAT, false, 40, 24);
          if (TP.asw >= 0) gl.vertexAttribPointer(TP.asw, 1, gl.FLOAT, false, 40, 36);
          gl.drawElements(gl.TRIANGLES, cell.idxCount, gl.UNSIGNED_SHORT, 0);
        }
      }
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(TP.ap);
        gl.disableVertexAttribArray(TP.an);
        gl.disableVertexAttribArray(TP.ac);
        if (TP.asw >= 0) gl.disableVertexAttribArray(TP.asw);
      }
    }

    // -----------------------------------------------------------------------
    // 6. KI-Verkehr zeichnen (falls Modul 60d9-verkehr.js aktiv)
    // -----------------------------------------------------------------------
    if (typeof vfVerkehrMalen === 'function') {
      vfVerkehrMalen(gl, pv, auge, nachtF);
    }
  }

  function vfOwWeg(gl) {
    vfOwHudWeg();
    if (typeof VF === 'undefined' || !VF || !VF.ow) return;
    const O = VF.ow;
    O.disposed = true;
    const ctx = gl || O.gl;
    if (ctx && !(ctx.isContextLost && ctx.isContextLost())) {
      try {
        const freeList = (list) => {
          if (!list) return;
          for (let i = 0; i < list.length; i++) {
            if (typeof vfGl2VaoWeg === 'function') vfGl2VaoWeg(ctx, list[i]);
            if (list[i].vbo) ctx.deleteBuffer(list[i].vbo);
            if (list[i].ibo) ctx.deleteBuffer(list[i].ibo);
          }
        };
        freeList(O.terrChunks);
        freeList(O.roadChunks);
        freeList(O.infraChunks);
        freeList(O.szeneTiles);
        freeList(O.treeCells);
        freeList(O.crateItems);
        if (O.blitzerBatch) freeList([O.blitzerBatch]);
        if (O.blitzerDyn) freeList([O.blitzerDyn]);
        if (O.splinterDyn) {
          if (typeof vfGl2VaoWeg === 'function' && O.splinterDyn.vaoOwner) vfGl2VaoWeg(ctx, O.splinterDyn.vaoOwner);
          if (O.splinterDyn.vbo) ctx.deleteBuffer(O.splinterDyn.vbo);
        }
        if (O.lodIbos) {
          for (let i = 0; i < O.lodIbos.length; i++) {
            if (O.lodIbos[i] && O.lodIbos[i].ibo) ctx.deleteBuffer(O.lodIbos[i].ibo);
          }
        }
        if (O.ocean) {
          if (typeof vfGl2VaoWeg === 'function' && O.ocean.vaoOwner) vfGl2VaoWeg(ctx, O.ocean.vaoOwner);
          if (O.ocean.vbo) ctx.deleteBuffer(O.ocean.vbo);
          if (O.ocean.ibo) ctx.deleteBuffer(O.ocean.ibo);
        }
        if (O.tex) {
          ['grass', 'rock', 'sand', 'clay', 'gravel', 'asphalt', 'cobble', 'atlas', 'depth'].forEach((k) => {
            if (O.tex[k]) ctx.deleteTexture(O.tex[k]);
          });
        }
        if (O.terrProg && O.terrProg.p) ctx.deleteProgram(O.terrProg.p);
        if (O.oceanProg && O.oceanProg.p) ctx.deleteProgram(O.oceanProg.p);
        if (O.roadProg && O.roadProg.p) ctx.deleteProgram(O.roadProg.p);
        if (O.szeneProg && O.szeneProg.p) ctx.deleteProgram(O.szeneProg.p);
        if (O.treeProg && O.treeProg.p) ctx.deleteProgram(O.treeProg.p);
      } catch (e) { /* Kontext evtl. verloren */ }
    }
    if (typeof vfVerkehrWeg === 'function') {
      try { vfVerkehrWeg(ctx); } catch (e) { /* egal */ }
    }
    VF.ow = null;
  }

  function vfOwFrei(gl) {
    vfOwWeg(gl);
  }

  // =========================================================================
  // 8. TELEPORT (M1..M6), SPONTANE SEKTOR-ZEITNAHME & SIMULATIONS-SCHRITT
  // =========================================================================

  function vfOwSektorReset() {
    vfOwSektor.aktiv = null;
    vfOwSektor.elapsedMs = 0;
    vfOwSektor.nextCp = 0;
    vfOwSektor.stopZeit = 0;
  }

  function vfOwSektorBesteLesen(id) {
    try {
      const v = localStorage.getItem('omegasim-ow-sec-' + id);
      const n = v ? parseFloat(v) : NaN;
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch (e) { return null; }
  }

  function vfOwSektorBesteSpeichern(id, ms) {
    try { localStorage.setItem('omegasim-ow-sec-' + id, String(Math.round(ms))); } catch (e) { /* egal */ }
  }

  function vfOwZeitFmt(ms) {
    if (typeof vfZeitAcc === 'function') return vfZeitAcc(ms, 1);
    const s = Math.max(0, ms) / 1000;
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }

  function vfOwSektorSchritt(dt) {
    const D = vfOwDaten;
    if (!D || !Array.isArray(D.sectors) || !D.sectors.length) return;
    if (typeof VF === 'undefined' || !VF || !VF.aktiv) return;

    if (vfOwSektor.cooldownS > 0) vfOwSektor.cooldownS = Math.max(0, vfOwSektor.cooldownS - dt);
    if (vfOwSektor.ergebnisRestS > 0) {
      vfOwSektor.ergebnisRestS = Math.max(0, vfOwSektor.ergebnisRestS - dt);
      if (vfOwSektor.ergebnisRestS <= 0) vfOwSektor.ergebnis = null;
    }

    const s = VF_OW_MASSSTAB;
    const mx = VF.x / s, mz = VF.y / s, hDeg = VF.h || 0;
    const kmh = (typeof physEngine !== 'undefined' && physEngine && physEngine.state)
      ? Math.abs(physEngine.state.speedKmh || 0)
      : Math.hypot(VF.vxW || 0, VF.vyW || 0) * 3.6;

    if (!vfOwSektor.aktiv) {
      if (kmh < 8) return;
      for (let i = 0; i < D.sectors.length; i++) {
        const sec = D.sectors[i];
        if (!sec || !Array.isArray(sec.start) || sec.start.length < 2) continue;
        if (vfOwSektor.cooldownS > 0 && vfOwSektor.cooldownId === sec.id) continue;
        const sx = sec.start[0], sz = sec.start[1];
        const sh = sec.start[2], sw = sec.start[3] || 18;
        const rad = Math.max(14, sw * 0.72);
        const dx = mx - sx, dz = mz - sz;
        if (dx * dx + dz * dz > rad * rad) continue;
        if (Number.isFinite(sh) && Math.abs(vfOwWinkelDiff(hDeg, sh)) > 82) continue;
        vfOwSektor.aktiv = sec;
        vfOwSektor.elapsedMs = 0;
        vfOwSektor.nextCp = 0;
        vfOwSektor.stopZeit = 0;
        vfOwSektor.ergebnis = null;
        vfOwSektor.ergebnisRestS = 0;
        return;
      }
      return;
    }

    // Laufender Sektor
    const sec = vfOwSektor.aktiv;
    vfOwSektor.elapsedMs += dt * 1000;
    if (kmh < 2) {
      vfOwSektor.stopZeit += dt;
      if (vfOwSektor.stopZeit > 22) { vfOwSektorReset(); return; }
    } else {
      vfOwSektor.stopZeit = 0;
    }

    const cps = Array.isArray(sec.checkpoints) ? sec.checkpoints : [];
    if (vfOwSektor.nextCp < cps.length) {
      const cp = cps[vfOwSektor.nextCp];
      if (cp) {
        const rCp = Math.max(18, cp[2] || 20);
        const dx = mx - cp[0], dz = mz - cp[1];
        if (dx * dx + dz * dz <= rCp * rCp) {
          vfOwSektor.nextCp++;
        }
      }
      return;
    }

    // Zieltor pruefen
    if (Array.isArray(sec.finish) && sec.finish.length >= 2) {
      const fx = sec.finish[0], fz = sec.finish[1];
      const fw = sec.finish[3] || 20;
      const rFin = Math.max(16, fw * 0.75);
      const dx = mx - fx, dz = mz - fz;
      if (dx * dx + dz * dz <= rFin * rFin) {
        const zeitMs = vfOwSektor.elapsedMs;
        const altBeste = vfOwSektorBesteLesen(sec.id);
        const istNeuBeste = !altBeste || zeitMs < altBeste;
        if (istNeuBeste) vfOwSektorBesteSpeichern(sec.id, zeitMs);
        vfOwSektor.ergebnis = {
          name: sec.name || sec.id,
          ms: zeitMs,
          deltaMs: altBeste ? (zeitMs - altBeste) : null,
          neuBeste: istNeuBeste,
        };
        vfOwSektor.ergebnisRestS = 5.0;
        vfOwSektor.cooldownId = sec.id || '';
        vfOwSektor.cooldownS = 4.5;
        vfOwSektorReset();
      }
    }
  }

  // Schnellreise zu Hub M1..M6 fuer ALLE Fahrzeugtypen (Auto, LibreCorsa, Bike, MX 6-DOF, Heli/Flugzeug)
  function vfOwTeleport(hubIdOrIdx) {
    if (typeof VF === 'undefined' || !VF) return false;
    const D = vfOwDaten;
    const hubs = (D && Array.isArray(D.hubs)) ? D.hubs : [];
    let hub = null;

    if (typeof hubIdOrIdx === 'number' && hubIdOrIdx >= 0 && hubIdOrIdx < hubs.length) {
      hub = hubs[hubIdOrIdx];
    } else if (typeof hubIdOrIdx === 'string') {
      const q = hubIdOrIdx.trim().toLowerCase();
      for (let i = 0; i < hubs.length; i++) {
        const h0 = hubs[i];
        if (!h0) continue;
        if (String(h0.id || '').toLowerCase() === q || String(h0.code || '').toLowerCase() === q) {
          hub = h0; break;
        }
      }
      if (!hub) {
        const m = /^m(\d+)$/.exec(q);
        if (m) {
          const idx = (m[1] | 0) - 1;
          if (idx >= 0 && idx < hubs.length) hub = hubs[idx];
        }
      }
    }
    if (!hub && hubs.length > 0) hub = hubs[0];
    if (!hub) hub = { id: 'start', code: 'M1', name: 'Costa Corsa', x: 0, y: 0, z: 0, h: 0 };

    const s = VF_OW_MASSSTAB;
    const wx = (Number.isFinite(hub.x) ? hub.x : 0) * s;
    const wz = (Number.isFinite(hub.z) ? hub.z : 0) * s;
    const heading = Number.isFinite(hub.h) ? hub.h : 0;

    VF.x = wx;
    VF.y = wz;
    VF.h = heading;
    vfOwFahrzeugAnhalten();

    if (VF.hubschrauber || VF.flieger) {
      const b = vfOwBoden(wx, wz);
      VF.z = b.z;
      VF.roll = 0;
      VF.pitch = 0;
      VF.hubLuft = false;
      VF.hubWrack = null;
      if (VF.flieger && typeof vfFlugStart === 'function') {
        VF.flug = vfFlugStart();
        VF.z = Math.max(VF.z || 0, b.z + 0.4);
      } else {
        VF.flug = null;
      }
    }

    // Kamera sanft auf den neuen Hub einrasten
    VF.kam = null;
    VF.kamRel = null;
    vfOwSektorReset();
    vfOwSektor.ergebnis = null;
    vfOwSektor.ergebnisRestS = 0;

    if (typeof showHudToast === 'function') {
      showHudToast((hub.code ? hub.code + ' · ' : '') + (hub.name || 'Costa Corsa'));
    }
    return true;
  }

  // Haupt-Simulationsschritt je Frame (von 60d-virtuell.js aufgerufen)
  function vfOwSchritt(dt) {
    if (!vfOwAktiv() || !vfOwDaten) return;
    const dts = vfOwClamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.1);
    if (typeof vfVerkehrSchritt === 'function' && typeof VF !== 'undefined' && VF) {
      vfVerkehrSchritt(dts, VF.x, VF.y, VF.h, (VF.vxW || 0) * VF_OW_INV_MASSSTAB, (VF.vyW || 0) * VF_OW_INV_MASSSTAB);
    }
    vfOwBlitzerSchritt(dts);
    vfOwKistenSchritt(dts);
    vfOwHeroSchritt(dts);
    vfOwSektorSchritt(dts);
    vfOwWasserGrenze(dts);
    vfOwHudUpdate(dts);
  }

  // =========================================================================
  // 9. INTERAKTIVE MINIMAP, SCHNELLREISE M1..M6, VERKEHR & SEKTOR-HUD
  //    (STRIKT OHNE TRICK-DISPLAYS / TRICK-NAMEN / COMBO-LINES!)
  // =========================================================================

  function vfOwHudCssSicherstellen() {
    if (typeof document === 'undefined' || !document || !document.head) return;
    if (document.getElementById('vf-ow-style')) return;
    const st = document.createElement('style');
    st.id = 'vf-ow-style';
    st.textContent = ''
      + '.vf-ow-hud{position:absolute;top:52px;right:12px;z-index:16;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;user-select:none}'
      + '.vf-ow-map-wrap{position:relative;width:188px;height:188px;border-radius:12px;overflow:hidden;border:1.5px solid rgba(148,215,235,.48);background:rgba(8,26,44,.78);box-shadow:0 6px 20px rgba(0,0,0,.42);pointer-events:auto;cursor:pointer}'
      + '.vf-ow-map-wrap canvas{display:block;width:100%;height:100%}'
      + '.vf-ow-map-mode{position:absolute;bottom:4px;right:6px;font-size:9px;letter-spacing:.4px;color:rgba(226,242,250,.78);text-shadow:0 1px 2px rgba(0,0,0,.8);pointer-events:none}'
      + '.vf-ow-pill{display:flex;align-items:center;gap:6px;padding:4px 9px;border-radius:9px;background:rgba(10,20,34,.78);border:1px solid rgba(148,215,235,.32);color:#eef6fb;font-size:11px;font-weight:600;backdrop-filter:blur(6px);pointer-events:auto}'
      + '.vf-ow-reg{max-width:188px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#e0f2fe}'
      + '.vf-ow-act{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;max-width:196px;pointer-events:auto}'
      + '.vf-ow-btn{appearance:none;border:1px solid rgba(148,215,235,.35);background:rgba(12,26,44,.82);color:#e2f2fa;border-radius:7px;padding:3px 7px;font-size:10.5px;font-weight:700;cursor:pointer;line-height:1.25}'
      + '.vf-ow-btn:hover,.vf-ow-btn:active{background:rgba(26,95,128,.92);border-color:#7dd3fc}'
      + '.vf-ow-hubs{display:none;flex-direction:column;gap:3px;width:188px;padding:6px;border-radius:10px;background:rgba(8,20,34,.92);border:1px solid rgba(125,211,252,.42);pointer-events:auto;box-shadow:0 8px 22px rgba(0,0,0,.48)}'
      + '.vf-ow-hubs.open{display:flex}'
      + '.vf-ow-hub-item{display:flex;justify-content:space-between;align-items:center;gap:6px;border:1px solid rgba(148,215,235,.2);background:rgba(255,255,255,.04);color:#f1f5f9;border-radius:6px;padding:4px 7px;font-size:11px;cursor:pointer;text-align:left}'
      + '.vf-ow-hub-item:hover{background:rgba(56,189,248,.22);border-color:#38bdf8}'
      + '.vf-ow-hub-code{font-weight:800;color:#fbbf24;flex-shrink:0}'
      + '.vf-ow-sec{display:none;flex-direction:column;align-items:flex-end;gap:2px;padding:5px 10px;border-radius:9px;background:rgba(8,24,38,.86);border:1px solid rgba(52,211,153,.55);color:#ecfdf5;font-size:11px;pointer-events:none}'
      + '.vf-ow-sec.show{display:flex}'
      + '.vf-ow-sec-t{font-size:15px;font-weight:800;font-variant-numeric:tabular-nums;color:#6ee7b7}'
      + '.vf-ow-sec-n{font-size:10px;color:#cbd5e1}'
      + '.vf-ow-btn-star{color:#fde68a;border-color:rgba(251,191,36,.48)}'
      + '.vf-ow-chal{display:none;flex-direction:column;gap:4px;width:236px;padding:7px 8px;border-radius:10px;background:rgba(8,20,34,.92);border:1px solid rgba(251,191,36,.42);pointer-events:auto;box-shadow:0 8px 22px rgba(0,0,0,.48)}'
      + '.vf-ow-chal.open{display:flex}'
      + '.vf-ow-chal-row{display:flex;flex-direction:column;gap:1px;padding:4px 6px;border-radius:6px;background:rgba(255,255,255,.04);border:1px solid rgba(148,215,235,.16);color:#e2e8f0;font-size:10.5px;line-height:1.3}'
      + '.vf-ow-chal-row.done{background:rgba(16,185,129,.14);border-color:rgba(52,211,153,.45);color:#d1fae5}'
      + '.vf-ow-chal-top{display:flex;justify-content:space-between;align-items:center;gap:6px;font-weight:700}'
      + '.vf-ow-chal-rew{font-size:9.5px;color:#93c5fd;padding-left:2px}'
      + '.vf-ow-chal-rew.ok{color:#6ee7b7}'
      + '.vf-ow-chal-row.done .vf-ow-chal-rew{color:#6ee7b7}'
      + '.vf-ow-flash{position:absolute;inset:0;z-index:14;pointer-events:none;opacity:0;background:radial-gradient(circle,rgba(255,248,230,.66) 0%,rgba(255,135,70,.24) 62%,rgba(255,70,35,0) 100%);transition:opacity .22s ease-out}'
      + '.vf-ow-flash.on{opacity:1;transition:none}'
      + '@media (max-width:760px){.vf-ow-hud{top:46px;right:8px}.vf-ow-map-wrap{width:132px;height:132px;border-radius:10px}.vf-ow-reg,.vf-ow-hubs{max-width:142px;width:142px}.vf-ow-chal{width:196px}.vf-ow-act{max-width:176px}.vf-ow-btn{font-size:9.5px;padding:3px 5px}}';
    document.head.appendChild(st);
  }

  // Einmaliges Vor-Rendern der kompletten Kuestenlinie + Hoehenrelief + ~66 km Strassen auf Offscreen-Canvas
  function vfOwMinimapBasisRendern(D) {
    if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
    const N = 256;
    const cv = document.createElement('canvas');
    cv.width = N; cv.height = N;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;

    const img = ctx.createImageData(N, N);
    const data = img.data;
    const G = D.G, H = D.heightM, S = D.surface;

    for (let py = 0; py < N; py++) {
      const gz = Math.min(G - 2, Math.floor((py / (N - 1)) * (G - 1)));
      for (let px = 0; px < N; px++) {
        const gx = Math.min(G - 2, Math.floor((px / (N - 1)) * (G - 1)));
        const idx = gz * G + gx;
        const yM = H[idx];
        const m = S[idx];
        const o = (py * N + px) * 4;

        if (m === 0 || yM < -0.1) {
          // Mittelmeer-Tiefengradient
          const shallow = vfOwSmooth((yM + 14) / 14);
          data[o]     = Math.round(11 + shallow * 24);
          data[o + 1] = Math.round(52 + shallow * 98);
          data[o + 2] = Math.round(92 + shallow * 82);
          data[o + 3] = 255;
        } else {
          // NW-Schummerung (Relief)
          const hx = H[idx + 1] - yM;
          const hz = H[idx + G] - yM;
          const shade = vfOwClamp(0.86 - (hx + hz) * 0.095, 0.52, 1.24);
          let r = 82, g = 112, b = 68;
          if (m === 2) { r = 56; g = 86; b = 52; }
          else if (m === 3) { r = 148; g = 144; b = 134; }
          else if (m === 4) { r = 204; g = 182; b = 132; }
          else if (m === 5 || m === 6) { r = 142; g = 82; b = 54; }
          else if (m === 7) { r = 156; g = 148; b = 132; }
          else if (m >= 8) { r = 112; g = 114; b = 118; }
          const altLift = vfOwClamp(yM / 280, 0, 1) * 46;
          data[o]     = vfOwClamp(Math.round((r + altLift) * shade), 0, 255);
          data[o + 1] = vfOwClamp(Math.round((g + altLift) * shade), 0, 255);
          data[o + 2] = vfOwClamp(Math.round((b + altLift) * shade), 0, 255);
          data[o + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Alle Strassen aus roads.json nach Kategorie gestochen scharf darueberzeichnen
    const toX = (mx) => ((mx + VF_OW_HALF_M) / VF_OW_SIZE_M) * N;
    const toY = (mz) => ((mz + VF_OW_HALF_M) / VF_OW_SIZE_M) * N;
    const roads = Array.isArray(D.roads) ? D.roads : [];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < roads.length; i++) {
        const rd = roads[i];
        if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
        const sty = vfOwStrasseStyle(rd);
        const isHw = sty === 1;
        if (pass === 0 && isHw) continue;
        if (pass === 1 && !isHw) continue;
        ctx.beginPath();
        for (let j = 0; j < rd.pts.length; j++) {
          const x = toX(rd.pts[j][0]), y = toY(rd.pts[j][2]);
          if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        if (rd.closed) ctx.closePath();
        if (isHw) {
          ctx.strokeStyle = 'rgba(15,23,42,0.82)'; ctx.lineWidth = 3.4; ctx.stroke();
          ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.9; ctx.stroke();
        } else if (sty === 7 || sty === 8) {
          ctx.strokeStyle = 'rgba(217,151,92,0.85)'; ctx.lineWidth = 1.25; ctx.stroke();
        } else if (sty === 5) {
          ctx.strokeStyle = '#f87171'; ctx.lineWidth = 1.8; ctx.stroke();
        } else if (sty === 6) {
          ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2.6; ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(241,245,249,0.86)'; ctx.lineWidth = 1.35; ctx.stroke();
        }
      }
    }
    return cv;
  }

  function vfOwHudBauen() {
    if (!vfOwAktiv() || typeof VF === 'undefined' || !VF || !VF.schicht) return;
    if (typeof document === 'undefined' || !document) return;
    if (vfOwHud && vfOwHud.root && vfOwHud.root.parentNode === VF.schicht) return;
    vfOwHudWeg();
    vfOwHudCssSicherstellen();

    const D = vfOwDaten;
    const root = document.createElement('div');
    root.className = 'vf-ow-hud';

    // 1. Kompakte Regions-Anzeige (z.B. "Passo Alto · 242 m") - KEINE Minimap auf Costa Corsa!
    const regPill = document.createElement('div');
    regPill.className = 'vf-ow-pill';
    const regSpan = document.createElement('span');
    regSpan.className = 'vf-ow-reg';
    regSpan.textContent = 'Costa Corsa';
    regPill.appendChild(regSpan);
    root.appendChild(regPill);

    // 3. Schnellaktionen (Schnellreise M1-M6 + Verkehr-Dichte + kompakter Challenge-Button)
    const actRow = document.createElement('div');
    actRow.className = 'vf-ow-act';

    const hubsToggle = document.createElement('button');
    hubsToggle.type = 'button';
    hubsToggle.className = 'vf-ow-btn';
    hubsToggle.textContent = 'M1-M6';

    const trafBtn = document.createElement('button');
    trafBtn.type = 'button';
    trafBtn.className = 'vf-ow-btn';
    if (typeof vfVerkehrDichteLesen === 'function') {
      const curT = vfVerkehrDichteLesen();
      if (Number.isFinite(curT) && curT >= 0 && curT <= 3) vfOwVerkehrStufe = curT | 0;
    }
    const trafLabelFor = (v) => {
      const idx = vfOwClamp(v | 0, 0, VF_OW_VERKEHR_STUFEN.length - 1);
      return vfOwT(VF_OW_VERKEHR_STUFEN[idx].label);
    };
    trafBtn.textContent = trafLabelFor(vfOwVerkehrStufe);

    const chalToggle = document.createElement('button');
    chalToggle.type = 'button';
    chalToggle.className = 'vf-ow-btn vf-ow-btn-star';
    chalToggle.textContent = '★ 0/9';

    actRow.appendChild(hubsToggle);
    actRow.appendChild(trafBtn);
    actRow.appendChild(chalToggle);
    root.appendChild(actRow);

    // 4. Schnellreise-Liste M1..M6 (aufklappbar)
    const hubList = document.createElement('div');
    hubList.className = 'vf-ow-hubs';
    const hubs = (D && Array.isArray(D.hubs) && D.hubs.length) ? D.hubs : [];
    for (let i = 0; i < hubs.length; i++) {
      const hb = hubs[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vf-ow-hub-item';
      const cSp = document.createElement('span');
      cSp.className = 'vf-ow-hub-code';
      cSp.textContent = hb.code || ('M' + (i + 1));
      const nSp = document.createElement('span');
      nSp.textContent = hb.name || ('Hub ' + (i + 1));
      b.appendChild(cSp);
      b.appendChild(nSp);
      if (hb.desc) b.title = hb.desc;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        hubList.classList.remove('open');
        vfOwTeleport(hb.id !== undefined ? hb.id : i);
      });
      hubList.appendChild(b);
    }
    root.appendChild(hubList);

    // 4B. Kompakte Freischalt-Aufgabenkarte (aufklappbar ueber ★ 0/9, je 1 Auto bei 1/3, 2/3 und 3/3)
    const chalCard = document.createElement('div');
    chalCard.className = 'vf-ow-chal';
    const chalDefs = [
      { key: 'blitzer',  label: 'Blitzer (> 100 km/h)', steps: [
        { id: 'testa84',    name: 'Bellini Rossa V12' },
        { id: 'carreragt',  name: 'Schwaben V10 Spyder' },
        { id: 'corsa40',    name: 'Bellini Quaranta V8' },
      ] },
      { key: 'kisten',   label: 'Holzkisten',           steps: [
        { id: 'cinque65',   name: 'Piccolo Riviera' },
        { id: 'dune4x4',    name: 'Canyon 4x4 Open-Top' },
        { id: 'highland90', name: 'Caledonia 90 Expedition' },
      ] },
      { key: 'takedown', label: 'NPCs abdrängen',       steps: [
        { id: 'g63ram',     name: 'Alpenkraft V8 Bullbar' },
        { id: 'bajatrx',    name: 'Baja Apex V8 Pickup' },
        { id: 'charger70',  name: 'Ironblock 70 Blower V8' },
      ] },
    ];
    const chalRows = [];
    for (let i = 0; i < chalDefs.length; i++) {
      const cd = chalDefs[i];
      const row = document.createElement('div');
      row.className = 'vf-ow-chal-row';
      const top = document.createElement('div');
      top.className = 'vf-ow-chal-top';
      const lbl = document.createElement('span');
      lbl.textContent = vfOwT(cd.label);
      const cnt = document.createElement('span');
      cnt.textContent = '0/3';
      top.appendChild(lbl);
      top.appendChild(cnt);
      row.appendChild(top);
      const stepEls = [];
      for (let j = 0; j < cd.steps.length; j++) {
        const stp = cd.steps[j];
        const rew = document.createElement('div');
        rew.className = 'vf-ow-chal-rew';
        rew.textContent = (j + 1) + '. ' + stp.name;
        row.appendChild(rew);
        stepEls.push({ id: stp.id, idx: j + 1, name: stp.name, el: rew });
      }
      chalCard.appendChild(row);
      chalRows.push({ def: cd, row, cnt, stepEls });
    }
    root.appendChild(chalCard);

    // 5. Minimaler spontaner Sektor-Timer (nur bei aktivem Sektor / 5 s nach Zieldurchfahrt, KEINE Tricks!)
    const secBox = document.createElement('div');
    secBox.className = 'vf-ow-sec';
    const secName = document.createElement('span');
    secName.className = 'vf-ow-sec-n';
    const secTime = document.createElement('span');
    secTime.className = 'vf-ow-sec-t';
    secBox.appendChild(secName);
    secBox.appendChild(secTime);
    root.appendChild(secBox);

    hubsToggle.addEventListener('click', (ev) => {
      ev.stopPropagation();
      chalCard.classList.remove('open');
      hubList.classList.toggle('open');
    });
    chalToggle.addEventListener('click', (ev) => {
      ev.stopPropagation();
      hubList.classList.remove('open');
      chalCard.classList.toggle('open');
    });
    trafBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const nextIdx = ((vfOwVerkehrStufe | 0) + 1) % VF_OW_VERKEHR_STUFEN.length;
      const next = VF_OW_VERKEHR_STUFEN[nextIdx];
      vfOwVerkehrStufe = next.val;
      trafBtn.textContent = vfOwT(next.label);
      if (typeof vfVerkehrDichteSetzen === 'function') vfVerkehrDichteSetzen(next.val);
    });

    // Subtiles Blitzer-Foto-Blitz-Overlay (blockiert keine Eingaben)
    const flashEl = document.createElement('div');
    flashEl.className = 'vf-ow-flash';
    VF.schicht.appendChild(flashEl);
    VF.schicht.appendChild(root);

    // Klassisches Zeiten-Fenster oben links (.vf-hud) in der Open World komplett ausblenden
    const hudEl = VF.schicht.querySelector('.vf-hud');
    if (hudEl) {
      hudEl.dataset.owPrevDisplay = hudEl.style.display || '';
      hudEl.style.display = 'none';
      hudEl.hidden = true;
    }

    vfOwHud = {
      root,
      flashEl,
      hudEl,
      regSpan,
      trafBtn,
      chalToggle,
      chalRows,
      secBox,
      secName,
      secTime,
      accum: 0.05,
      lastRegTxt: '',
      lastSecTxt: '',
      lastSecName: '',
      lastSecShow: false,
    };
    vfOwChalHudAktualisieren();
  }

  function vfOwChalHudAktualisieren() {
    if (!vfOwHud || !vfOwHud.chalToggle || !vfOwHud.chalRows) return;
    const p = vfCcFortschritt();
    let freiN = 0;
    for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) {
      if (p.frei[VF_CC_ALLE_IDS[i]]) freiN++;
    }
    vfOwHud.chalToggle.textContent = '★ ' + freiN + '/' + VF_CC_ALLE_IDS.length;
    for (let i = 0; i < vfOwHud.chalRows.length; i++) {
      const r = vfOwHud.chalRows[i];
      const d = r.def;
      const cur = d.key === 'blitzer' ? p.blitzer : (d.key === 'kisten' ? p.kisten : p.takedown);
      let alleDone = true;
      for (let j = 0; j < r.stepEls.length; j++) {
        const sEl = r.stepEls[j];
        const ok = !!p.frei[sEl.id];
        if (!ok) alleDone = false;
        sEl.el.classList.toggle('ok', ok);
        sEl.el.textContent = (ok ? '✓ ' : (sEl.idx + '. ')) + sEl.name;
      }
      r.row.classList.toggle('done', alleDone);
      r.cnt.textContent = alleDone ? '✓ 3/3' : (Math.min(cur, 3) + '/3');
    }
  }

  function vfOwHudUpdate(dt) {
    if (!vfOwAktiv() || typeof VF === 'undefined' || !VF || !VF.aktiv) return;
    if (!vfOwHud && VF.schicht) vfOwHudBauen();
    if (!vfOwHud) return;

    vfOwHud.accum += (Number.isFinite(dt) ? dt : 0.016);
    if (vfOwHud.accum < 0.05) return; // Drosselung auf 20 Hz (null DOM-Layout-Thrash!)
    vfOwHud.accum = 0;

    const D = vfOwDaten;
    if (!D) return;
    const s = VF_OW_MASSSTAB;
    const pmx = (VF.x || 0) / s;
    const pmz = (VF.y || 0) / s;
    const phRad = ((VF.h || 0) * Math.PI) / 180;

    // 1. Regions-Badge + Hoehe (nur bei Aenderung schreiben)
    const zi = vfOwZonenInfo(VF.x, VF.y);
    const altM = Math.round(zi.heightM);
    const regTxt = zi.name + ' · ' + altM + ' m';
    if (regTxt !== vfOwHud.lastRegTxt) {
      vfOwHud.regSpan.textContent = regTxt;
      vfOwHud.lastRegTxt = regTxt;
    }

    // 2. Spontaner Sektor-Timer (blendet sich 5 s nach Ziel automatisch aus)
    let secShow = false, sName = '', sVal = '';
    if (vfOwSektor.aktiv) {
      const cps = Array.isArray(vfOwSektor.aktiv.checkpoints) ? vfOwSektor.aktiv.checkpoints.length : 0;
      secShow = true;
      sName = (vfOwSektor.aktiv.name || vfOwSektor.aktiv.id) + (cps > 0 ? (' · ' + vfOwSektor.nextCp + '/' + cps) : '');
      sVal = vfOwZeitFmt(vfOwSektor.elapsedMs);
    } else if (vfOwSektor.ergebnis && vfOwSektor.ergebnisRestS > 0) {
      const er = vfOwSektor.ergebnis;
      secShow = true;
      const dStr = er.deltaMs !== null
        ? (' (' + (er.deltaMs <= 0 ? '' : '+') + (er.deltaMs / 1000).toFixed(2) + 's)')
        : (er.neuBeste ? ' · Bestzeit' : '');
      sName = er.name + dStr;
      sVal = vfOwZeitFmt(er.ms);
    }
    if (secShow !== vfOwHud.lastSecShow) {
      vfOwHud.secBox.classList.toggle('show', secShow);
      vfOwHud.lastSecShow = secShow;
    }
    if (secShow) {
      if (sName !== vfOwHud.lastSecName) { vfOwHud.secName.textContent = sName; vfOwHud.lastSecName = sName; }
      if (sVal !== vfOwHud.lastSecTxt) { vfOwHud.secTime.textContent = sVal; vfOwHud.lastSecTxt = sVal; }
    }
  }

  function vfOwHudWeg() {
    if (vfOwFlashTimer) {
      clearTimeout(vfOwFlashTimer);
      vfOwFlashTimer = null;
    }
    if (vfOwHud && vfOwHud.hudEl) {
      vfOwHud.hudEl.style.display = vfOwHud.hudEl.dataset.owPrevDisplay || '';
      vfOwHud.hudEl.hidden = false;
      delete vfOwHud.hudEl.dataset.owPrevDisplay;
    }
    if (vfOwHud && vfOwHud.flashEl && vfOwHud.flashEl.parentNode) {
      vfOwHud.flashEl.parentNode.removeChild(vfOwHud.flashEl);
    }
    if (vfOwHud && vfOwHud.root && vfOwHud.root.parentNode) {
      vfOwHud.root.parentNode.removeChild(vfOwHud.root);
    }
    vfOwHud = null;
  }
