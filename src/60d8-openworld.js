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
  var VF_OW_TREE_CELLS = 12;                      // 12 x 12 Baum-Raumzellen (je 333 x 333 m)
  var VF_OW_COL_GRID = 64;                        // 64 x 64 Raumgitter fuer Welt-Kollisionen (je 62,5 x 62,5 m)
  var VF_OW_INV_COL_CELL = VF_OW_COL_GRID / VF_OW_SIZE_M;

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
  const VF_ALLES_FREISCHALT_STORE = 'omegasim-alles-freischalten';
  var vfAllesFreischaltCache = null;

  function vfAllesFreischaltenAktiv() {
    if (vfAllesFreischaltCache !== null) return vfAllesFreischaltCache;
    try {
      const el = typeof document !== 'undefined' && document ? document.getElementById('setting-unlock-all') : null;
      let raw = null;
      if (typeof vfLsLesen === 'function') raw = vfLsLesen(VF_ALLES_FREISCHALT_STORE);
      else if (typeof localStorage !== 'undefined' && localStorage) raw = localStorage.getItem(VF_ALLES_FREISCHALT_STORE);
      vfAllesFreischaltCache = raw === '1' || raw === 'true';
      if (el && el.checked !== vfAllesFreischaltCache) el.checked = vfAllesFreischaltCache;
    } catch (e) { vfAllesFreischaltCache = false; }
    return vfAllesFreischaltCache;
  }

  function vfAllesFreischaltenSetzen(an) {
    const val = !!an;
    vfAllesFreischaltCache = val;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        if (val) localStorage.setItem(VF_ALLES_FREISCHALT_STORE, '1');
        else localStorage.removeItem(VF_ALLES_FREISCHALT_STORE);
      }
      if (typeof vfLsUngueltig === 'function') vfLsUngueltig(VF_ALLES_FREISCHALT_STORE);
    } catch (e) { /* privat / Node-Test */ }
    try {
      const el = typeof document !== 'undefined' && document ? document.getElementById('setting-unlock-all') : null;
      if (el && el.checked !== val) el.checked = val;
    } catch (e) { /* egal */ }
    if (typeof vfOwChalHudAktualisieren === 'function') vfOwChalHudAktualisieren();
    if (typeof vfAutoPopupOffen === 'function' && vfAutoPopupOffen() && typeof vfAutoPopupZeichnen === 'function') {
      try { vfAutoPopupZeichnen('auto', ''); } catch (e) { /* egal */ }
    }
    if (typeof vfGarageZeichnen === 'function') {
      try { vfGarageZeichnen(); } catch (e) { /* egal */ }
    }
    return val;
  }

  if (typeof document !== 'undefined' && document && document.getElementById) {
    const _uaEl = document.getElementById('setting-unlock-all');
    if (_uaEl) {
      _uaEl.checked = vfAllesFreischaltenAktiv();
      _uaEl.addEventListener('change', () => { vfAllesFreischaltenSetzen(_uaEl.checked); });
    }
  }
  const VF_CC_BELOHNUNGEN = {
    // 3x3 Costa-Corsa-Aufgaben (je 1 lizenzsauberes CC-BY-4.0-Auto pro Meilenstein 1/3, 2/3, 3/3)
    nordicx8:     { id: 'nordicx8',     key: 'blitzer',  ziel: 1, titel: '1× Blitzer > 100 km/h',        name: 'Nordic X8 Twin-Turbo' },
    furaieclipse: { id: 'furaieclipse', key: 'blitzer',  ziel: 2, titel: '2× Blitzer > 100 km/h',        name: 'Furao Eclipse Konzept' },
    boxer919:     { id: 'boxer919',     key: 'blitzer',  ziel: 3, titel: '3× Blitzer > 100 km/h',        name: 'Boxer 919 Hybrid' },
    fmcmach70:    { id: 'fmcmach70',    key: 'kisten',   ziel: 1, titel: '1× Holzkiste zerstören',       name: 'FMC Mach 70 Fastback' },
    fmc500v8:     { id: 'fmc500v8',     key: 'kisten',   ziel: 2, titel: '2× Holzkisten zerstören',      name: 'FMC 500 V8 Fastback' },
    bavaria46:    { id: 'bavaria46',    key: 'kisten',   ziel: 3, titel: '3× Holzkisten zerstören',      name: 'Bavaria 46 Coupé' },
    vulturezr:    { id: 'vulturezr',    key: 'takedown', ziel: 1, titel: '1× NPC von der Straße drängen', name: 'Vulture GT V8' },
    bellini84:    { id: 'bellini84',    key: 'takedown', ziel: 2, titel: '2× NPCs von der Straße drängen', name: 'Bellini 84 Flat-12' },
    fmc40mk2:     { id: 'fmc40mk2',     key: 'takedown', ziel: 3, titel: '3× NPCs von der Straße drängen', name: 'FMC 40 MkII' },
    // Scheunenfunde: 5 Mittelmeer-Steinscheunen auf Costa Corsa entdecken (verifizierte CC-BY / CC-BY-SA-Originale)
    boxer950:     { id: 'boxer950',     key: 'scheune',  barnId: 'barn_boxer950',    ziel: 1, titel: 'Scheunenfund: Passo Alto',  name: 'Boxer 950 Gruppe-B (1986)' },
    mercora300:   { id: 'mercora300',   key: 'scheune',  barnId: 'barn_mercora300',  ziel: 1, titel: 'Scheunenfund: Faro Corsa',  name: 'Mercora 300 Flügeltürer (1955)' },
    kurogane280:  { id: 'kurogane280',  key: 'scheune',  barnId: 'barn_kurogane280', ziel: 1, titel: 'Scheunenfund: Valle Pini',  name: 'Kurogane Z280 (1975)' },
    archer64:     { id: 'archer64',     key: 'scheune',  barnId: 'barn_archer64',    ziel: 1, titel: 'Scheunenfund: Porto Corsa', name: 'Archer 64 Klassik (1964)' },
    torero85:     { id: 'torero85',     key: 'scheune',  barnId: 'barn_torero85',    ziel: 1, titel: 'Scheunenfund: Costa Sud',   name: 'Torero 85 Keil (1985)' },
  };
  const VF_CC_ALLE_IDS = Object.keys(VF_CC_BELOHNUNGEN);

  // Modulzustand (mit var gegen TDZ im gemeinsamen OmegaSim-Scope)
  var vfOwDaten = null;
  var vfOwLadePromise = null;
  var vfOwHud = null;
  var vfOwRescueCooldown = 0;
  var vfOwTeleportGraceT = 3.0;
  var vfOwVerkehrStufe = 2;
  var vfOwI18nBound = false;
  var VF_OW_ID4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  var vfOwTransSeparat = false;
  var vfOwBelagTmp = {};
  var vfOwZoneTmp = {};
  var vfOwWaterBodenTmp = {};
  var vfOwCrateBodenTmp = {};
  var vfOwHeroBodenTmp = {};
  var vfOwColBodenTmp = {};
  var vfOwAglBodenTmp = {};
  function vfOwTeleportGraceAktiv() {
    return vfOwTeleportGraceT > 0;
  }
  function vfOwCacheFreigeben() {
    if (typeof VF !== 'undefined' && VF && VF.aktiv) return;
    vfOwDaten = null;
    vfOwLadePromise = null;
    vfOwChalSt.blitzer = []; vfOwChalSt.kisten = []; vfOwChalSt.splinters = []; vfOwChalSt.dataRef = null;
    vfOwHeroes.list = []; vfOwHeroes.out = []; vfOwHeroes.dataRef = null;
    vfOwScheunenSt.list = []; vfOwScheunenSt.carsOut = []; vfOwScheunenSt.dataRef = null;
    if (vfOwFallbackAudio) {
      try { if (typeof vfOwFallbackAudio.close === 'function') vfOwFallbackAudio.close(); } catch (e) { /* egal */ }
      vfOwFallbackAudio = null;
    }
  }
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
  var vfOwScheunenSt = {
    list: [],
    carsOut: [],
    dataRef: null,
  };
  var vfOwFallbackAudio = null;
  var vfOwFlashTimer = null;
  var vfOwBannerTimer = null;
  var vfOwBannerQueue = [];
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
      scheunen: [],
      takedown: 0,
      frei,
    };
  }

  function vfCcZaehler(st, key) {
    if (!st) return 0;
    if (key === 'blitzer') return Array.isArray(st.blitzer) ? st.blitzer.length : 0;
    if (key === 'kisten') return Array.isArray(st.kisten) ? st.kisten.length : 0;
    if (key === 'scheune') return Array.isArray(st.scheunen) ? st.scheunen.length : 0;
    return st.takedown | 0;
  }

  function vfCcPruefeFreischaltungen(st, keyOpt) {
    const neu = [];
    for (let i = 0; i < VF_CC_ALLE_IDS.length; i++) {
      const id = VF_CC_ALLE_IDS[i];
      const b = VF_CC_BELOHNUNGEN[id];
      if (!b || (keyOpt && b.key !== keyOpt)) continue;
      if (b.key === 'scheune') {
        if (!st.frei[id] && Array.isArray(st.scheunen) && st.scheunen.indexOf(b.barnId) >= 0) {
          st.frei[id] = true;
          neu.push(b);
        }
      } else if (!st.frei[id] && vfCcZaehler(st, b.key) >= b.ziel) {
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
          if (Array.isArray(p.scheunen)) {
            const seen = {};
            for (let i = 0; i < p.scheunen.length; i++) {
              const id = String(p.scheunen[i] || '');
              if (id && !seen[id]) { seen[id] = true; def.scheunen.push(id); }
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
      scheunen: Array.isArray(st.scheunen) ? st.scheunen.length : 0,
      takedown: st.takedown,
      blitzerIds: st.blitzer.slice(),
      kistenIds: st.kisten.slice(),
      scheunenIds: Array.isArray(st.scheunen) ? st.scheunen.slice() : [],
      frei,
    };
  }

  function vfCcFreigeschaltet(autoId) {
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return true;
    if (vfAllesFreischaltenAktiv()) return true;
    const st = vfCcStateHolen();
    return !!(st.frei && st.frei[autoId]);
  }

  function vfCcFortschrittText(autoId) {
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return '';
    if (vfCcFreigeschaltet(autoId)) return '';
    const st = vfCcStateHolen();
    const b = VF_CC_BELOHNUNGEN[autoId];
    if (b.key === 'scheune') return 'Costa Corsa: ' + vfOwT(b.titel);
    const cur = b.key === 'blitzer' ? st.blitzer.length : (b.key === 'kisten' ? st.kisten.length : st.takedown);
    return 'Costa Corsa: ' + Math.min(cur, b.ziel) + '/' + b.ziel + ' · ' + vfOwT(b.titel);
  }

  // v2.1.73: Ausfuehrliche Freischalt-Anleitung fuer das Doppelklick-Popup im Fahrzeug-Auswahlraster.
  function vfCcFreischaltAnleitung(autoId) {
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return '';
    const st = vfCcStateHolen();
    const b = VF_CC_BELOHNUNGEN[autoId];
    const ortText = vfOwT('Freischaltung auf der Open-World-Karte Costa Corsa (unter „Sonstige“ Strecken):');
    let aufgabe = '';
    let stand = '';
    if (b.key === 'blitzer') {
      const cur = Math.min(st.blitzer.length, b.ziel);
      aufgabe = b.ziel === 1
        ? vfOwT('Fahre mit über 100 km/h an einem Blitzer vorbei.')
        : vfOwT('Fahre mit über 100 km/h an {n} verschiedenen Blitzern vorbei.').replace('{n}', String(b.ziel));
      stand = vfOwT('Aktueller Fortschritt:') + ' ' + cur + ' / ' + b.ziel;
    } else if (b.key === 'kisten') {
      const cur = Math.min(st.kisten.length, b.ziel);
      aufgabe = b.ziel === 1
        ? vfOwT('Zerstöre eine Holzkiste am Straßenrand.')
        : vfOwT('Zerstöre {n} Holzkisten am Straßenrand.').replace('{n}', String(b.ziel));
      stand = vfOwT('Aktueller Fortschritt:') + ' ' + cur + ' / ' + b.ziel;
    } else if (b.key === 'takedown') {
      const cur = Math.min(st.takedown, b.ziel);
      aufgabe = b.ziel === 1
        ? vfOwT('Dränge einen KI-Verkehrsteilnehmer (NPC) von der Straße ab.')
        : vfOwT('Dränge {n} KI-Verkehrsteilnehmer (NPCs) von der Straße ab.').replace('{n}', String(b.ziel));
      stand = vfOwT('Aktueller Fortschritt:') + ' ' + cur + ' / ' + b.ziel;
    } else if (b.key === 'scheune') {
      const ort = String(b.titel || '').replace(/^Scheunenfund:\s*/i, '');
      const gefunden = Array.isArray(st.scheunen) && st.scheunen.indexOf(b.barnId) >= 0;
      aufgabe = vfOwT('Entdecke die versteckte Steinscheune bei {ort} und fahre nah heran.').replace('{ort}', ort || b.titel);
      stand = vfOwT('Aktueller Fortschritt:') + ' ' + (gefunden ? vfOwT('Entdeckt') : vfOwT('Noch nicht entdeckt'));
    }
    const direkt = vfOwT('Mit „Jetzt freischalten“ kannst du das Fahrzeug sofort freigeben und dir das Freischalten ersparen.');
    return [ortText, aufgabe, stand, '', direkt].filter((x, i) => x || i === 3).join('\n');
  }

  function vfCcManuellFreischalten(autoId) {
    if (!autoId || !Object.prototype.hasOwnProperty.call(VF_CC_BELOHNUNGEN, autoId)) return false;
    const st = vfCcStateHolen();
    st.frei[autoId] = true;
    vfCcSpeichern();
    vfOwChalHudAktualisieren();
    return true;
  }

  function vfOwBannerNaechster() {
    if (!vfOwHud || !vfOwHud.bannerEl) { vfOwBannerQueue.length = 0; return; }
    if (vfOwBannerTimer) { clearTimeout(vfOwBannerTimer); vfOwBannerTimer = null; }
    if (!vfOwBannerQueue.length) {
      vfOwHud.bannerEl.classList.remove('show', 'unlock');
      return;
    }
    const item = vfOwBannerQueue.shift();
    const el = vfOwHud.bannerEl;
    el.textContent = item.msg;
    el.classList.toggle('unlock', !!item.unlock);
    el.classList.add('show');
    vfOwBannerTimer = setTimeout(() => {
      vfOwBannerTimer = null;
      if (vfOwBannerQueue.length) {
        vfOwBannerNaechster();
      } else if (vfOwHud && vfOwHud.bannerEl) {
        vfOwHud.bannerEl.classList.remove('show');
      }
    }, item.durMs || 3400);
  }

  function vfOwBannerZeigen(msg, isUnlock, durMs) {
    if (!msg) return;
    if (typeof showHudToast === 'function') showHudToast(msg);
    if (!vfOwHud && typeof VF !== 'undefined' && VF && VF.aktiv && VF.schicht && vfOwAktiv()) {
      vfOwHudBauen();
    }
    if (!vfOwHud || !vfOwHud.bannerEl) return;
    const entry = { msg: String(msg), unlock: !!isUnlock, durMs: durMs || (isUnlock ? 3600 : 2200) };
    if (isUnlock) {
      // Freischaltungen immer sofort anzeigen bzw. in Reihenfolge abspielen (nie von Info-Hinweisen ueberschreiben!)
      if (vfOwBannerTimer && vfOwHud.bannerEl.classList.contains('unlock')) {
        vfOwBannerQueue.push(entry);
      } else {
        vfOwBannerQueue.unshift(entry);
        vfOwBannerNaechster();
      }
    } else {
      if (vfOwBannerTimer && vfOwHud.bannerEl.classList.contains('unlock')) return;
      vfOwBannerQueue.length = 0;
      vfOwBannerQueue.push(entry);
      vfOwBannerNaechster();
    }
  }

  function vfOwFreischaltBanner(neuListe) {
    if (!Array.isArray(neuListe) || !neuListe.length) return;
    const suf = vfOwT('freigeschaltet');
    for (let i = 0; i < neuListe.length; i++) {
      const b = neuListe[i];
      if (!b || !b.name) continue;
      vfOwBannerZeigen(b.name + ' ' + suf, true, 3600);
    }
  }

  function vfOwToast(msg) {
    if (!msg) return;
    vfOwBannerZeigen(msg, false, 2200);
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
      vfOwFreischaltBanner(neu);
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
    for (let i = 0; i < vfOwScheunenSt.list.length; i++) {
      vfOwScheunenSt.list[i].discovered = false;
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
    const cellM = VF_OW_SIZE_M / N;
    const buildGrid = () => ({ grid: new Array(N * N), segs: [] });
    const brData = buildGrid();
    const tunData = buildGrid();
    const galSegs = [];

    const addSpan = (target, pts, width, kind, id, heightOpt) => {
      if (!Array.isArray(pts) || pts.length < 2) return;
      const hw = ((Number.isFinite(width) && width > 1 ? width : 11.0) * 0.5) + 0.55;
      const hw2 = hw * hw;
      const height = Number.isFinite(heightOpt) && heightOpt > 2.0 ? heightOpt : 6.8;
      const rawSegs = [];
      let spanLen = 0;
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

        rawSegs.push({
          id: id || '',
          kind: kind || 'viaduct',
          ax, ay, az,
          bx, by, bz,
          dx, dy, dz,
          lenXZ,
          lenXZ2,
          invLenXZ2: 1 / lenXZ2,
          sStart: spanLen,
          spanLen: 0,
          isStart: false,
          isEnd: false,
          hw, hw2,
          height,
          nx, ny, nz,
        });
        spanLen += lenXZ;
      }
      if (!rawSegs.length) return;
      rawSegs[0].isStart = true;
      rawSegs[rawSegs.length - 1].isEnd = true;
      for (let k = 0; k < rawSegs.length; k++) {
        const seg = rawSegs[k];
        seg.spanLen = spanLen;
        const segIdx = target.segs.length;
        target.segs.push(seg);

        const minX = Math.min(seg.ax, seg.bx) - hw, maxX = Math.max(seg.ax, seg.bx) + hw;
        const minZ = Math.min(seg.az, seg.bz) - hw, maxZ = Math.max(seg.az, seg.bz) + hw;
        const cx0 = vfOwClamp(Math.floor((minX + VF_OW_HALF_M) / cellM), 0, N - 1);
        const cx1 = vfOwClamp(Math.floor((maxX + VF_OW_HALF_M) / cellM), 0, N - 1);
        const cz0 = vfOwClamp(Math.floor((minZ + VF_OW_HALF_M) / cellM), 0, N - 1);
        const cz1 = vfOwClamp(Math.floor((maxZ + VF_OW_HALF_M) / cellM), 0, N - 1);
        for (let cz = cz0; cz <= cz1; cz++) {
          for (let cx = cx0; cx <= cx1; cx++) {
            const ci = cz * N + cx;
            if (!target.grid[ci]) target.grid[ci] = [segIdx];
            else target.grid[ci].push(segIdx);
          }
        }
      }
    };

    // NUR echte D.bridges[]-Spannen in bridgeGrid aufnehmen (NIE ganze D.roads-Eintraege!)
    const bridges = Array.isArray(D.bridges) ? D.bridges : [];
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (!br) continue;
      addSpan(brData, br.pts, br.width, br.kind, br.id, 0);
    }

    // Tunnel-Raumgitter (NUR kind === 'tunnel') + Portal-Cutouts fuer Terrain-Shader + Galerie-Spannen
    const tunnels = Array.isArray(D.tunnels) ? D.tunnels : [];
    const portals = [];
    for (let i = 0; i < tunnels.length; i++) {
      const tn = tunnels[i];
      if (!tn || !Array.isArray(tn.pts) || tn.pts.length < 2) continue;
      const kd = String(tn.kind || '').toLowerCase();
      if (kd === 'tunnel') {
        addSpan(tunData, tn.pts, tn.width, kd, tn.id, tn.height);
        const hw = (Number.isFinite(tn.width) && tn.width > 2 ? tn.width : 12.0) * 0.5;
        const hh = Number.isFinite(tn.height) && tn.height > 2 ? tn.height : 7.0;
        const midPt = tn.pts[Math.floor(tn.pts.length * 0.5)] || tn.pts[0];
        const pushPortal = (mx, mz, yFloor, hxIn, hzIn, halfW, height, slopeIn) => {
          if (portals.length >= 4) return;
          let hx = hxIn, hz = hzIn;
          const hl = Math.hypot(hx, hz) || 1;
          hx /= hl; hz /= hl;
          let slope = Number.isFinite(slopeIn) ? vfOwClamp(slopeIn, -0.25, 0.25) : 0;
          // Tangente (hx, hz) stets tunnel-einwaerts (Richtung Tunnelmitte) orientieren;
          // s0/sE sind bereits tunnel-einwaerts berechnet -> slope NIEMALS invertieren!
          if (midPt && ((midPt[0] - mx) * hx + (midPt[2] - mz) * hz) < 0) {
            hx = -hx; hz = -hz;
          }
          portals.push({ mx, mz, yFloor, halfW, hx, hz, height, slope });
        };
        const p0 = tn.pts[0], p1 = tn.pts[1];
        const pE = tn.pts[tn.pts.length - 1], pP = tn.pts[tn.pts.length - 2];
        const s0 = (p0 && p1) ? ((p1[1] - p0[1]) / Math.max(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), 0.1)) : 0;
        const sE = (pE && pP) ? ((pP[1] - pE[1]) / Math.max(Math.hypot(pP[0] - pE[0], pP[2] - pE[2]), 0.1)) : 0;
        if (Array.isArray(tn.portals) && tn.portals.length > 0) {
          for (let pi = 0; pi < tn.portals.length; pi++) {
            const pt = tn.portals[pi];
            if (!pt) continue;
            const pmx = Number.isFinite(pt.mx) ? pt.mx : (Number.isFinite(pt.x) ? pt.x : 0);
            const pmz = Number.isFinite(pt.mz) ? pt.mz : (Number.isFinite(pt.z) ? pt.z : 0);
            const pyf = Number.isFinite(pt.yFloor) ? pt.yFloor : (Number.isFinite(pt.y) ? pt.y : tn.pts[0][1]);
            const phx = Number.isFinite(pt.hx) ? pt.hx : (Number.isFinite(pt.tx) ? pt.tx : 1);
            const phz = Number.isFinite(pt.hz) ? pt.hz : (Number.isFinite(pt.tz) ? pt.tz : 0);
            const phw = Number.isFinite(pt.halfW) ? pt.halfW : (Number.isFinite(pt.width) ? pt.width * 0.5 : hw);
            const phh = Number.isFinite(pt.height) ? pt.height : hh;
            const d0 = p0 ? Math.hypot(pmx - p0[0], pmz - p0[2]) : 1e9;
            const dE = pE ? Math.hypot(pmx - pE[0], pmz - pE[2]) : 1e9;
            pushPortal(pmx, pmz, pyf, phx, phz, phw, phh, d0 <= dE ? s0 : sE);
          }
        } else {
          if (p0 && p1) pushPortal(+p0[0], +p0[2], +p0[1], p1[0] - p0[0], p1[2] - p0[2], hw, hh, s0);
          if (pE && pP) pushPortal(+pE[0], +pE[2], +pE[1], pP[0] - pE[0], pP[2] - pE[2], hw, hh, sE);
        }
      } else if (kd === 'gallery') {
        const gHw = ((Number.isFinite(tn.width) && tn.width > 1 ? tn.width : 8.2) * 0.5) + 1.4;
        const gHw2 = gHw * gHw;
        for (let k = 0; k < tn.pts.length - 1; k++) {
          const a = tn.pts[k], b = tn.pts[k + 1];
          if (!a || !b) continue;
          const dx = b[0] - a[0], dz = b[2] - a[2];
          const l2 = dx * dx + dz * dz;
          if (l2 < 1e-4) continue;
          galSegs.push({ ax: +a[0], az: +a[2], dx, dz, invL2: 1 / l2, hw2: gHw2 });
        }
      }
    }

    const tunCutP = new Float32Array(16);
    const tunCutD = new Float32Array(16);
    const tunCutS = new Float32Array(4);
    for (let i = 0; i < Math.min(4, portals.length); i++) {
      const pr = portals[i];
      const o = i * 4;
      tunCutP[o]     = pr.mx;
      tunCutP[o + 1] = pr.mz;
      tunCutP[o + 2] = pr.yFloor;
      tunCutP[o + 3] = pr.halfW;
      tunCutD[o]     = pr.hx;
      tunCutD[o + 1] = pr.hz;
      tunCutD[o + 2] = pr.height;
      tunCutD[o + 3] = 1.0;
      tunCutS[i]     = pr.slope || 0;
    }

    D.bridgeSegs = brData.segs;
    D.bridgeGrid = brData.grid;
    D.tunnelSegs = tunData.segs;
    D.tunnelGrid = tunData.grid;
    D.tunnelPortals = portals;
    D.tunCutP = tunCutP;
    D.tunCutD = tunCutD;
    D.tunCutS = tunCutS;
    D.gallerySegs = galSegs;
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
          if (yM >= 0.45 || vfOwBrueckePruefen(D, a[0], a[2], yM)) pts.push({ x: +a[0], z: +a[2], h: hDeg });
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

  function vfOwDatenAufbereiten(terrainBuf, surfaceBuf, roadsJson, treesBuf, szeneIndex, barnManifest, barnMeta, barnBin) {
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
      szeneColliders: (szeneIndex && szeneIndex.colliders && typeof szeneIndex.colliders === 'object') ? szeneIndex.colliders : null,
      barnManifest: barnManifest && typeof barnManifest === 'object' ? barnManifest : null,
      barnMeta: barnMeta && typeof barnMeta === 'object' ? barnMeta : null,
      barnBin: barnBin || null,
      bridgeSegs: [],
      bridgeGrid: null,
      tunnelSegs: [],
      tunnelGrid: null,
      tunnelPortals: [],
      tunCutP: null,
      tunCutD: null,
      gallerySegs: [],
      rescuePts: [],
      colGrid: null,
    };
    vfOwTeleportGraceT = 3.0;
    vfOwBrueckenIndexBauen(D);
    vfOwRettungsPunkteBauen(D);
    vfOwChallengesBauen(D);
    vfOwHeroInit(D);
    vfOwScheunenInit(D);
    vfOwKollisionIndexBauen(D);
    return D;
  }

  function vfOwDatenSetzen(D) {
    vfOwDaten = D || null;
    if (D) vfOwTeleportGraceT = 3.0;
    if (D && (!D.bridgeGrid || !D.tunnelGrid)) vfOwBrueckenIndexBauen(D);
    if (D && (!D.rescuePts || !D.rescuePts.length)) vfOwRettungsPunkteBauen(D);
    if (D) {
      vfOwChallengesBauen(D);
      vfOwHeroInit(D);
      vfOwScheunenInit(D);
      if (!D.colGrid) vfOwKollisionIndexBauen(D);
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
      baumMax: baeumeOrte ? Math.max(32000, baeumeOrte.length) : 0,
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
      fetchJson(VF_OW_PFAD + 'scheunen.json', false),
      fetchJson(VF_OW_PFAD + 'scheune.json', false),
      fetchBin(VF_OW_PFAD + 'scheune.bin', false),
    ]).then((res) => {
      vfOwDaten = vfOwDatenAufbereiten(res[0], res[1], res[2], res[3], res[4], res[5], res[6], res[7]);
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

  const vfOwBrTmp = { zM: 0, nx: 0, ny: 1, nz: 0 };
  function vfOwBrueckePruefen(D, mx, mz, terrYM, refYM, outObj) {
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
    let bestSeg = null;
    let bestY = -1e9;
    let bestDiff = 1e9;
    for (let i = 0; i < list.length; i++) {
      const seg = segs[list[i]];
      const rawT = ((mx - seg.ax) * seg.dx + (mz - seg.az) * seg.dz) * seg.invLenXZ2;
      if ((seg.isStart && rawT < 0) || (seg.isEnd && rawT > 1)) continue;
      const tProj = rawT < 0 ? 0 : (rawT > 1 ? 1 : rawT);
      const ddx = mx - (seg.ax + seg.dx * tProj);
      const ddz = mz - (seg.az + seg.dz * tProj);
      if (ddx * ddx + ddz * ddz > seg.hw2) continue;

      let deckYM = seg.ay + seg.dy * tProj;
      if (seg.spanLen > 7.0) {
        const sAt = seg.sStart + tProj * seg.lenXZ;
        const endDist = Math.min(sAt, seg.spanLen - sAt);
        if (endDist < 3.5 && Math.abs(deckYM - terrYM) < 2.5) {
          deckYM = terrYM + (deckYM - terrYM) * vfOwSmooth(endDist / 3.5);
        }
      }
      if (deckYM < terrYM - 0.35) continue;
      if (hasRef) {
        // Gestapelte Bruecken (z. B. bridge_faro_causeway unter bridge_bay_viaduct) & Unterfuehrungen trennen:
        // Decke > 3.5 m ueber refYM ablehnen (ueber trockenem Boden bereits ab > 2.4 m), sonst naechstes Deck zu refYM waehlen!
        const maxAbove = (terrYM >= 0.15 && Math.abs(refYM - terrYM) < 1.4) ? 2.4 : 3.5;
        if (deckYM > refYM + maxAbove) continue;
        const diff = Math.abs(deckYM - refYM);
        if (diff < bestDiff - 0.02 || (Math.abs(diff - bestDiff) <= 0.02 && deckYM > bestY)) {
          bestDiff = diff;
          bestY = deckYM;
          bestSeg = seg;
        }
      } else if (deckYM > bestY) {
        bestY = deckYM;
        bestSeg = seg;
      }
    }
    if (!bestSeg) return null;
    if (outObj) {
      outObj.zM = bestY; outObj.nx = bestSeg.nx; outObj.ny = bestSeg.ny; outObj.nz = bestSeg.nz;
      return outObj;
    }
    return { zM: bestY, nx: bestSeg.nx, ny: bestSeg.ny, nz: bestSeg.nz };
  }

  // Tunnel-Deckenabfrage fuer die Verfolgerkamera (mit +2.8 m Seitenpuffer, verhindert Kamerasprung auf den Berg!)
  function vfOwTunnelDecke(xW, zW, refYM) {
    const D = vfOwDaten;
    if (!D || !D.tunnelGrid || !D.tunnelSegs || !D.tunnelSegs.length) return null;
    const mx = (Number.isFinite(xW) ? xW : 0) * VF_OW_INV_MASSSTAB;
    const mz = (Number.isFinite(zW) ? zW : 0) * VF_OW_INV_MASSSTAB;
    const N = VF_OW_BRIDGE_CELLS;
    const rxB = (mx + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    const rzB = (mz + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    if (rxB < 0 || rxB >= N || rzB < 0 || rzB >= N) return null;
    const list = D.tunnelGrid[(rzB | 0) * N + (rxB | 0)];
    if (!list) return null;
    const segs = D.tunnelSegs;
    const hasRef = (refYM !== undefined && Number.isFinite(refYM));
    let best = null, bestDiff = 1e9, bestY = 0;
    for (let i = 0; i < list.length; i++) {
      const seg = segs[list[i]];
      const rawT = ((mx - seg.ax) * seg.dx + (mz - seg.az) * seg.dz) * seg.invLenXZ2;
      if ((seg.isStart && rawT < -0.08) || (seg.isEnd && rawT > 1.08)) continue;
      const tProj = rawT < 0 ? 0 : (rawT > 1 ? 1 : rawT);
      const ddx = mx - (seg.ax + seg.dx * tProj);
      const ddz = mz - (seg.az + seg.dz * tProj);
      const padW = seg.hw + 2.8;
      if (ddx * ddx + ddz * ddz > padW * padW) continue;
      const tunYM = seg.ay + seg.dy * tProj;
      if (hasRef && Math.abs(refYM - tunYM) > 8.5) continue;
      const diff = hasRef ? Math.abs(refYM - tunYM) : (ddx * ddx + ddz * ddz);
      if (diff < bestDiff) { bestDiff = diff; bestY = tunYM; best = seg; }
    }
    if (!best) return null;
    const s = VF_OW_MASSSTAB;
    return { floorYM: bestY, ceilYM: bestY + best.height, floorY: bestY * s, ceilY: (bestY + best.height) * s };
  }

  const vfOwTunTmp = { zM: 0, nx: 0, ny: 1, nz: 0 };
  function vfOwTunnelPruefen(D, mx, mz, terrYM, refYM, matchRoadNode, outObj) {
    const grid = D.tunnelGrid;
    if (!grid || !D.tunnelSegs || !D.tunnelSegs.length) return null;
    const N = VF_OW_BRIDGE_CELLS;
    const rxB = (mx + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    const rzB = (mz + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    if (rxB < 0 || rxB >= N || rzB < 0 || rzB >= N) return null;
    const list = grid[(rzB | 0) * N + (rxB | 0)];
    if (!list) return null;

    const segs = D.tunnelSegs;
    const hasRef = (refYM !== undefined && Number.isFinite(refYM));
    let bestSeg = null;
    let bestY = 0;
    let bestDiff = 1e9;
    for (let i = 0; i < list.length; i++) {
      const seg = segs[list[i]];
      const rawT = ((mx - seg.ax) * seg.dx + (mz - seg.az) * seg.dz) * seg.invLenXZ2;
      if ((seg.isStart && rawT < 0) || (seg.isEnd && rawT > 1)) continue;
      const tProj = rawT < 0 ? 0 : (rawT > 1 ? 1 : rawT);
      const ddx = mx - (seg.ax + seg.dx * tProj);
      const ddz = mz - (seg.az + seg.dz * tProj);
      if (ddx * ddx + ddz * ddz > seg.hw2) continue;

      let tunYM = seg.ay + seg.dy * tProj;
      if (seg.spanLen > 7.0) {
        const sAt = seg.sStart + tProj * seg.lenXZ;
        const endDist = Math.min(sAt, seg.spanLen - sAt);
        if (endDist < 3.5 && Math.abs(tunYM - terrYM) < 3.5) {
          tunYM = terrYM + (tunYM - terrYM) * vfOwSmooth(endDist / 3.5);
        }
      }
      if (matchRoadNode) {
        if (hasRef && Math.abs(refYM - tunYM) > 6.5) continue;
        const d = hasRef ? Math.abs(refYM - tunYM) : (ddx * ddx + ddz * ddz);
        if (d < bestDiff) { bestDiff = d; bestY = tunYM; bestSeg = seg; }
      } else {
        // Tunnelboden NUR betreten wenn refYM nahe Tunnelboden (< 6.5 m) ODER am Portal-Eingang (|terrYM - tunYM| < 5.0 m)
        const refMatch = hasRef && Math.abs(refYM - tunYM) < 6.5;
        const portalMatch = !hasRef ? (Math.abs(terrYM - tunYM) < 5.0) : (Math.abs(terrYM - tunYM) < 5.0 && Math.abs(refYM - tunYM) < 8.0);
        if (!refMatch && !portalMatch) continue;
        const d = hasRef ? Math.abs(refYM - tunYM) : Math.abs(terrYM - tunYM);
        if (d < bestDiff) { bestDiff = d; bestY = tunYM; bestSeg = seg; }
      }
    }
    if (!bestSeg) return null;
    if (outObj) {
      outObj.zM = bestY; outObj.nx = bestSeg.nx; outObj.ny = bestSeg.ny; outObj.nz = bestSeg.nz;
      return outObj;
    }
    return { zM: bestY, nx: bestSeg.nx, ny: bestSeg.ny, nz: bestSeg.nz };
  }

  function vfOwInGalerie(D, mx, mz) {
    const segs = D && D.gallerySegs;
    if (!segs || !segs.length) return false;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      let t = ((mx - seg.ax) * seg.dx + (mz - seg.az) * seg.dz) * seg.invL2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const ddx = mx - (seg.ax + seg.dx * t);
      const ddz = mz - (seg.az + seg.dz * t);
      if (ddx * ddx + ddz * ddz <= seg.hw2) return true;
    }
    return false;
  }

  function vfOwBodenIn(xW, zW, refYM, out) {
    const s = VF_OW_MASSSTAB;
    const D = vfOwDaten;
    if (!D || !D.heightM) {
      const bel0 = VF_OW_BELAEGE[10];
      out.z = 0; out.zM = 0; out.h = 0; out.surfLift = 0;
      out.nx = 0; out.ny = 1; out.nz = 0;
      out.mat = 10;
      out.grip = bel0.grip; out.drag = bel0.drag; out.rough = bel0.rough;
      out.onRoad = true; out.onBridge = false; out.inTunnel = false; out.inWater = false;
      out.isMx = false; out.isSand = false; out.isGravel = false; out.isCobble = false;
      out.isWhoop = false; out.isBerm = false; out.isLip = false; out.isLanding = false;
      out.rut = 0; out.rutStrength = 0; out.rutDirX = 0; out.rutDirZ = 0;
      out.scaleMx = s; out.source = 'ow';
      return out;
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
    let inTunnel = false;
    const rxB = (mx + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    const rzB = (mz + VF_OW_HALF_M) * VF_OW_INV_BRIDGE_CELL_M;
    if (rxB >= 0 && rxB < VF_OW_BRIDGE_CELLS && rzB >= 0 && rzB < VF_OW_BRIDGE_CELLS) {
      const ci = (rzB | 0) * VF_OW_BRIDGE_CELLS + (rxB | 0);
      const tGrid = D.tunnelGrid;
      if (tGrid && tGrid[ci]) {
        const tn = vfOwTunnelPruefen(D, mx, mz, zM, refYM, false, vfOwTunTmp);
        if (tn) {
          zM = tn.zM;
          nx = tn.nx; ny = tn.ny; nz = tn.nz;
          mat = 10;
          inTunnel = true;
        }
      }
      if (!inTunnel) {
        const bGrid = D.bridgeGrid;
        if (bGrid && bGrid[ci]) {
          const br = vfOwBrueckePruefen(D, mx, mz, zM, refYM, vfOwBrTmp);
          if (br) {
            zM = br.zM;
            nx = br.nx; ny = br.ny; nz = br.nz;
            mat = 11;
            onBridge = true;
          }
        }
      }
    }

    const bel = VF_OW_BELAEGE[mat] || VF_OW_BELAEGE[1];
    const onRoad = onBridge || inTunnel || mat >= 8;
    const inWater = !onBridge && !inTunnel && (mat === 0 || zM < -0.15);

    // Exakte Oberflaechen-Kontakt-Anhebung passend zu den 3D-Strassenbaendern (verhindert einsinkende Reifen!)
    // Bilineare Glaettung am Fahrbahnrand gegen harte Stufen beim Verlassen der Strasse; sicher innerhalb +-0.75 m Selftest-Toleranz!
    let surfLift = 0;
    if (onBridge || inTunnel) {
      surfLift = 0.05;
    } else {
      const m00 = D.surface[i00], m10 = D.surface[i10], m01 = D.surface[i01], m11 = D.surface[i11];
      const l00 = m00 >= 8 ? 0.082 : (m00 === 7 ? 0.048 : 0);
      const l10 = m10 >= 8 ? 0.082 : (m10 === 7 ? 0.048 : 0);
      const l01 = m01 >= 8 ? 0.082 : (m01 === 7 ? 0.048 : 0);
      const l11 = m11 >= 8 ? 0.082 : (m11 === 7 ? 0.048 : 0);
      surfLift = (l00 + (l10 - l00) * fx) * omfz + (l01 + (l11 - l01) * fx) * fz;
    }
    const zLiftM = zM + surfLift;

    out.z = zLiftM * s;
    out.zM = zLiftM;
    out.h = zLiftM;
    out.surfLift = surfLift;
    out.nx = nx; out.ny = ny; out.nz = nz;
    out.mat = mat;
    out.grip = bel.grip;
    out.drag = bel.drag;
    out.rough = bel.rough;
    out.onRoad = onRoad;
    out.onBridge = onBridge;
    out.inTunnel = inTunnel;
    out.inWater = inWater;
    out.isMx = mat === 5;
    out.isSand = mat === 4;
    out.isGravel = mat === 7;
    out.isCobble = mat === 8;
    out.isWhoop = false;
    out.isBerm = false;
    out.isLip = false;
    out.isLanding = false;
    out.rut = 0;
    out.rutStrength = 0;
    out.rutDirX = 0;
    out.rutDirZ = 0;
    out.scaleMx = s;
    out.source = 'ow';
    return out;
  }

  function vfOwBoden(xW, zW, refYM) {
    return vfOwBodenIn(xW, zW, refYM, {});
  }

  const vfOwHzB = [{}, {}, {}, {}, {}];
  // OmegaSim-Standard { z, p, r } (Hoehe + Laengs-/Querneigung ueber Radstand, ohne Heap-Allokationen in Hot-Loop)
  function vfOwHz(xW, zW, hDeg, refYM) {
    const rad = (hDeg || 0) * Math.PI / 180;
    const fx = Math.sin(rad), fz = -Math.cos(rad);
    const rx = Math.cos(rad), rz = Math.sin(rad);
    const dL = 1.45 * VF_OW_MASSSTAB;
    const dW = 0.75 * VF_OW_MASSSTAB;
    const bC  = vfOwBodenIn(xW, zW, refYM, vfOwHzB[0]);
    const useRef = (bC.onBridge || bC.inTunnel) ? bC.zM : refYM;
    const bF  = vfOwBodenIn(xW + fx * dL, zW + fz * dL, useRef, vfOwHzB[1]);
    const bR  = vfOwBodenIn(xW - fx * dL, zW - fz * dL, useRef, vfOwHzB[2]);
    const bRt = vfOwBodenIn(xW + rx * dW, zW + rz * dW, useRef, vfOwHzB[3]);
    const bLt = vfOwBodenIn(xW - rx * dW, zW - rz * dW, useRef, vfOwHzB[4]);

    // Schutz vor Phantom-Kippen am aeussersten Bruecken- oder Tunnelrand
    const onStruct = bC.onBridge || bC.inTunnel;
    let p, roll;
    if (onStruct && ((!(bF.onBridge || bF.inTunnel) && Math.abs(bF.zM - bC.zM) > 1.5) || (!(bR.onBridge || bR.inTunnel) && Math.abs(bR.zM - bC.zM) > 1.5))) {
      p = Math.atan2(-(bC.nx * fx + bC.nz * fz), Math.max(bC.ny, 0.1));
    } else {
      p = Math.atan2(bF.z - bR.z, 2 * dL);
    }
    if (onStruct && ((!(bRt.onBridge || bRt.inTunnel) && Math.abs(bRt.zM - bC.zM) > 1.5) || (!(bLt.onBridge || bLt.inTunnel) && Math.abs(bLt.zM - bC.zM) > 1.5))) {
      roll = Math.atan2(-(bC.nx * rx + bC.nz * rz), Math.max(bC.ny, 0.1));
    } else {
      roll = Math.atan2(bRt.z - bLt.z, 2 * dW);
    }
    return { z: bC.z, p, r: roll };
  }

  function vfOwBelag(xW, zW, refYM) {
    const b = vfOwBodenIn(xW, zW, refYM, vfOwBelagTmp);
    return VF_OW_BELAEGE[b.mat] || VF_OW_BELAEGE[1];
  }

  function vfOwZonenInfo(xW, zW, refYM) {
    const s = VF_OW_MASSSTAB;
    const mx = (Number.isFinite(xW) ? xW : 0) / s;
    const mz = (Number.isFinite(zW) ? zW : 0) / s;
    const D = vfOwDaten;
    const b = vfOwBodenIn(xW, zW, refYM, vfOwZoneTmp);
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
      physEngine.state.driveMode = 'forward';
      physEngine.state.currentGear = 0;
      if (physEngine.state.gear > 1) physEngine.state.gear = 1;
    }
    VF.owLastYM = undefined;
    VF._owHzC = null;
    VF.abseits = false;
    VF.abseitsSeit = 0;
    VF.dyn = { vy: 0, r: 0 };
    VF.dp = null;
    VF.handbremse = false;
    VF.feder = null;
    VF.haubeAx = 0;
    VF.vxW = 0;
    VF.vyW = 0;
    if (VF.lp) {
      if (typeof vfLpStand === 'function') vfLpStand(VF.lp);
      VF.lp.currentGear = 0;
      VF.lp.driveMode = 'forward';
    }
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

    // 1. Tiefwasser-Rettung (yM < -0.65 m, nicht auf Bruecke/Damm/Tunnel oder MX im Sprung!)
    let skipAirWater = false;
    if (VF.moto && VF.moto.airborne) {
      const airWorldZ = Number.isFinite(VF.moto.worldZ) ? VF.moto.worldZ : (Number.isFinite(VF.moto.cgZ) ? VF.moto.cgZ : 0);
      if (airWorldZ > -0.35) skipAirWater = true;
    }
    const refYM = (VF.moto && Number.isFinite(VF.moto.cgZ))
      ? VF.moto.cgZ
      : (Number.isFinite(VF.z) ? (VF.z * VF_OW_INV_MASSSTAB) : undefined);
    const b = vfOwBodenIn(VF.x, VF.y, refYM, vfOwWaterBodenTmp);
    if (!skipAirWater && !b.onBridge && !b.inTunnel && (b.zM < -1.15 || (b.zM < -0.65 && vfOwRescueCooldown <= 0))) {
      const rp = vfOwNaechsterRettungspunkt(mx, mz);
      VF.x = rp.x * s;
      VF.y = rp.z * s;
      VF.h = rp.h || 0;
      vfOwFahrzeugAnhalten();
      const bNeu = vfOwBodenIn(VF.x, VF.y, undefined, vfOwWaterBodenTmp);
      VF.z = bNeu.z;
      VF.owLastYM = bNeu.zM;
      VF.kam = null;
      VF.kamRel = null;
      vfOwRescueCooldown = 0.65;
      vfOwTeleportGraceT = Math.max(vfOwTeleportGraceT, 2.0);
      if (typeof vfVerkehrRaeumeUm === 'function') vfVerkehrRaeumeUm(VF.x, VF.y, 45);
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
      const S = VF.schatte, leichtPass = !!(VF.umwPass || VF.spiegelPass), hat = !!(S && VF.schM && !leichtPass);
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
        const A = leichtPass ? null : vfU3AutosSammeln(auge);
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

  // 1024 x 1024 Kuesten-Tiefenkarte (3.91 m/Texel, 1:1 zu terrain.bin) fuer scharfen Tuerkis-Gradienten & Kuestenschaum
  function vfOwOceanDepthTexBauen(gl, D) {
    const G = D.G;
    const N = G >= 1024 ? 1024 : G;
    const px = new Uint8Array(N * N * 4);
    const H = D.heightM;
    if (N === G) {
      const total = N * N;
      for (let idx = 0; idx < total; idx++) {
        const yM = H[idx];
        const hByte = vfOwClamp(Math.round(((yM + 30.0) / 50.0) * 255), 0, 255);
        const shByte = vfOwClamp(Math.round(vfOwSmooth((yM + 16.0) / 14.5) * 255), 0, 255);
        const o = idx << 2;
        px[o] = hByte;
        px[o + 1] = shByte;
        px[o + 2] = yM < 0.05 ? 255 : 0;
        px[o + 3] = 255;
      }
    } else {
      for (let z = 0; z < N; z++) {
        const gz = Math.min(G - 1, Math.round((z / (N - 1)) * (G - 1)));
        for (let x = 0; x < N; x++) {
          const gx = Math.min(G - 1, Math.round((x / (N - 1)) * (G - 1)));
          const yM = H[gz * G + gx];
          const hByte = vfOwClamp(Math.round(((yM + 30.0) / 50.0) * 255), 0, 255);
          const shByte = vfOwClamp(Math.round(vfOwSmooth((yM + 16.0) / 14.5) * 255), 0, 255);
          const o = (z * N + x) * 4;
          px[o] = hByte;
          px[o + 1] = shByte;
          px[o + 2] = yM < 0.05 ? 255 : 0;
          px[o + 3] = 255;
        }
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

  // Prozedurale 512x512 Italienische Richtungs-Schilder & Cafe-Tafeln (100 % markenfrei, 2x6 Kachel-Atlas)
  function vfOwSignsTexBauen(gl, anisoReq) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const W = 512, H = 512;
    let uploaded = false;
    try {
      if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
        const cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#183b6e';
          ctx.fillRect(0, 0, W, H);
          const signs = [
            // [bg, border, textCol, title, sub, arrow]
            ['#0f4c8a', '#f4f6f8', '#ffffff', 'PORTO CORSA',    'MARINA · CENTRO',    '→'],
            ['#0f4c8a', '#f4f6f8', '#ffffff', 'MONTE VERDE',    'STRADA PANORAMICA',  '↑'],
            ['#0f4c8a', '#f4f6f8', '#ffffff', 'BAIA CHIARA',    'SPIAGGIA · PORTO',   '←'],
            ['#0f4c8a', '#f4f6f8', '#ffffff', 'PASSO DEL VENTO','ALT. 290 m',         '↗'],
            ['#6c4223', '#f5e8d0', '#fff7e6', 'BORGO ANTICO',   'CENTRO STORICO',     '→'],
            ['#6c4223', '#f5e8d0', '#fff7e6', 'ISOLA DEL FARO', 'FARO · BELVEDERE',   '↑'],
            ['#146c3e', '#ffffff', '#ffffff', 'AUTOSTRADA',     'PORTO SOLE · OVEST', '↑'],
            ['#0f4c8a', '#f4f6f8', '#ffffff', 'PORTO SOLE',     'AERODROMO · CLUB',   '→'],
            ['#8c2d1f', '#f4d9a6', '#fff5e0', 'CAFFÈ DEL PORTO','ESPRESSO · TERRAZZA',''],
            ['#1f6f8b', '#fef3c7', '#ffffff', 'GELATERIA SOLE', 'ARTIGIANALE',        ''],
            ['#1b4d3e', '#f59e0b', '#fef3c7', 'NOVAOIL',        'SERVIZIO · 24H',     ''],
            ['#d97706', '#1e293b', '#111827', 'ATTENZIONE',     'TORNANTI · 50',      '!'],
          ];
          const cw = W / 2, ch = H / 6;
          for (let i = 0; i < signs.length; i++) {
            const col = i & 1, row = i >> 1;
            const x0 = col * cw, y0 = row * ch;
            const sDef = signs[i];
            ctx.fillStyle = sDef[0];
            ctx.fillRect(x0 + 2, y0 + 2, cw - 4, ch - 4);
            ctx.strokeStyle = sDef[1];
            ctx.lineWidth = 4;
            ctx.strokeRect(x0 + 7, y0 + 7, cw - 14, ch - 14);
            ctx.fillStyle = sDef[2];
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
            const txt = sDef[5] ? (sDef[3] + ' ' + sDef[5]) : sDef[3];
            ctx.fillText(txt, x0 + cw * 0.5, y0 + ch * 0.40, cw - 24);
            ctx.font = '600 13px system-ui, -apple-system, sans-serif';
            ctx.fillStyle = sDef[1];
            ctx.fillText(sDef[4], x0 + cw * 0.5, y0 + ch * 0.72, cw - 26);
          }
          // Alpha = 0.52 (satin-painted aluminum sign gloss in vfOwSzeneProg!)
          const idata = ctx.getImageData(0, 0, W, H);
          const dd = idata.data;
          for (let p = 3; p < dd.length; p += 4) dd[p] = 132;
          ctx.putImageData(idata, 0, 0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          vfOwTexAniso(gl, anisoReq);
          uploaded = true;
        }
      }
    } catch (e) { uploaded = false; }
    if (!uploaded) {
      const px = new Uint8Array([18, 74, 138, 132]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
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
      atlas:   vfOwWebpTexLaden(gl, VF_OW_PFAD + 'costa_corsa_atlas.webp', [216, 204, 184, 255], 14, aniso, gl.CLAMP_TO_EDGE),
      barnAlbedo: vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'scheune_albedo.webp', [196, 178, 152, 255], 16, aniso, gl.CLAMP_TO_EDGE),
      barnNrm:    vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'scheune_nrm.webp',    [128, 128, 255, 255], 0,  aniso, gl.CLAMP_TO_EDGE),
      barnOrm:    vfOwWebpTexLaden(gl, VF_OW_TEX_PFAD + 'scheune_orm.webp',    [255, 210, 0,   255], 0,  aniso, gl.CLAMP_TO_EDGE),
      signs:   vfOwSignsTexBauen(gl, aniso),
      depth:   vfOwOceanDepthTexBauen(gl, D),
    };
    gl.bindTexture(gl.TEXTURE_2D, null);
    return T;
  }

  // =========================================================================
  // 4. WEBGL SHADER-PROGRAMME (TERRAIN, OZEAN, STRASSEN, SZENE, WALD)
  // =========================================================================

  function vfOwLinkProg(gl, vsSrc, fsSrc, label) {
    const p = gl.createProgram();
    const vs = vfShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = vfShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    try {
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || label);
    } finally {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
    }
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    return p;
  }

  // ---- 4A. Multi-Surface PBR + Triplanar-Kalkstein Terrain-Shader ----
  // Vertex-Layout (14 Floats = 56 Byte): p(3), n(3), w1(4: cobble-concrete,sand,clay,gravel), w2(4: asphalt,rock,forest,elev)
  function vfOwTerrainProg(gl, qual) {
    const useU3 = vfOwU3Aktiv(gl);
    const maxUnits = (gl && typeof gl.getParameter === 'function') ? (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) || 8) : 16;
    const hasCsm = maxUnits >= 9;
    const hasCobble = maxUnits >= 10;
    const invScaleStr = VF_OW_INV_MASSSTAB.toFixed(8);
    const tunCutDecl = 'uniform float uHasTunCut; uniform vec4 uTunCutP[4]; uniform vec4 uTunCutD[4]; uniform vec4 uTunCutS;';
    const tunCutBody = ''
      + ' if (uHasTunCut > 0.5) {'
      + '  vec3 owPM = vP * ' + invScaleStr + ';'
      + '  for (int owTi = 0; owTi < 4; owTi++) {'
      + '    if (uTunCutD[owTi].w > 0.5) {'
      + '      vec2 owRel = owPM.xz - uTunCutP[owTi].xy;'
      + '      float owAl = dot(owRel, uTunCutD[owTi].xy);'
      + '      float owAc = abs(owRel.x * (-uTunCutD[owTi].y) + owRel.y * uTunCutD[owTi].x);'
      + '      if (owAl > -10.0 && owAl < 48.0 && owAc < uTunCutP[owTi].w * 0.98) {'
      + '        float owUa = owAc / max(uTunCutP[owTi].w * 1.03, 0.1);'
      + '        float owAh = uTunCutD[owTi].z * sqrt(max(0.0, 1.0 - owUa * owUa)) + 0.55;'
      + '        float owSl = (owTi == 0) ? uTunCutS.x : ((owTi == 1) ? uTunCutS.y : ((owTi == 2) ? uTunCutS.z : uTunCutS.w));'
      + '        float owFloorY = uTunCutP[owTi].z + owSl * max(owAl, 0.0);'
      + '        if (owPM.y > owFloorY - 0.8 && owPM.y < owFloorY + owAh) discard;'
      + '      }'
      + '    }'
      + '  }'
      + ' }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      if (gl && typeof gl.getExtension === 'function') gl.getExtension('OES_standard_derivatives');
      const hasSch = !leicht || S > 1;
      const extHead = '#extension GL_OES_standard_derivatives : enable\n' + (lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '');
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
      const u3Fern = (!leicht && hasCsm && typeof vfU3FernSchattenGlsl === 'function') ? vfU3FernSchattenGlsl(gl) : 'float fernSchatten(vec3 p, vec3 N){ return 0.0; }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const u3Nah = typeof vfU3NahGlsl === 'function' ? vfU3NahGlsl() : 'const float nR = 0.0; float nah2(vec2 p){ return 999.0; }';

      const fs = extHead + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + (leicht ? '#define OW_LEICHT 1\n' : '')
        + 'varying vec3 vP; varying vec3 vN; varying vec4 vW1; varying vec4 vW2;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'uniform vec3 auge; uniform float regen;'
        + tunCutDecl
        + 'uniform sampler2D uGrass; uniform sampler2D uRock; uniform sampler2D uSand;'
        + 'uniform sampler2D uClay; uniform sampler2D uGravel; uniform sampler2D uAsphalt;'
        + (hasCobble ? 'uniform sampler2D uCobble;' : '')
        + vfU3Glsl(gl) + u3Karte + u3Fern + u3Glanz + u3Nah + u3Autos
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'float owHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
        + 'float owNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
        + ' return mix(mix(owHash(i), owHash(i + vec2(1.0, 0.0)), f.x), mix(owHash(i + vec2(0.0, 1.0)), owHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
        + 'void main(){'
        + tunCutBody
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' float slope = 1.0 - clamp(N.y, 0.0, 1.0);'
        + ' vec2 wUv = vP.xz * 0.056;'
        + '\n#ifdef OW_LEICHT\n'
        + ' float mN1 = owNoise(vP.xz * 0.011); float mN2 = mN1;'
        + '\n#else\n'
        + ' vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.33) + vec2(0.37, 0.71);'
        + ' float distFade = clamp((w - 55.0) / 360.0, 0.0, 0.65);'
        + ' float mN1 = owNoise(vP.xz * 0.014);'
        + ' float mN2 = owNoise(vP.xz * 0.0038 + 13.7);'
        + ' float gMix = clamp(0.26 + distFade * 0.44 + (mN1 - 0.5) * 0.24, 0.08, 0.78);'
        + '\n#endif\n'
        + ' float wCobb = clamp(vW1.x, 0.0, 1.0); float wConc = clamp(-vW1.x, 0.0, 1.0);'
        + ' float wSand = clamp(vW1.y, 0.0, 1.0); float wClay = clamp(vW1.z, 0.0, 1.0);'
        + ' float wGrv = clamp(vW1.w, 0.0, 1.0); float wAsph = clamp(vW2.x, 0.0, 1.0);'
        + ' float wRockV = clamp(vW2.y, 0.0, 1.0); float wFor = clamp(vW2.z, 0.0, 1.0);'
        // 1. Basis: Sonnengewaermte Mittelmeer-Macchia, Olivenwiese & Pinienwaldboden (mit Hang-Sonnenexposition!)
        + ' float sunAsp = clamp(N.z * 0.55 + N.x * 0.25 + 0.5, 0.0, 1.0);'
        + '\n#ifdef OW_LEICHT\n'
        + ' vec4 g1 = texture2D(uGrass, wUv * 1.08);'
        + ' vec3 medTint = mix(vec3(0.76, 0.89, 0.58), vec3(1.16, 1.05, 0.70), smoothstep(0.18, 0.84, mN1 * 0.72 + sunAsp * 0.28));'
        + ' vec3 alb = owLin(g1.rgb) * medTint;'
        + ' float rough = g1.a;'
        + '\n#else\n'
        + ' vec4 g1 = texture2D(uGrass, wUv * 1.15); vec4 g2 = texture2D(uGrass, mUv * 1.05);'
        + ' float maquis = smoothstep(0.56, 0.82, mN1 * 0.55 + mN2 * 0.45);'
        + ' vec3 medTint = mix(vec3(0.74, 0.88, 0.56), vec3(1.18, 1.06, 0.68), smoothstep(0.18, 0.84, mN2 * 0.58 + mN1 * 0.22 + sunAsp * 0.20));'
        + ' vec3 alb = owLin(mix(g1.rgb, g2.rgb, gMix)) * medTint;'
        + ' alb = mix(alb, alb * vec3(0.70, 0.78, 0.52), maquis * 0.34);'
        + ' float rough = mix(g1.a, g2.a, gMix);'
        + '\n#endif\n'
        + ' if (wFor > 0.02) { alb = mix(alb, alb * vec3(0.58, 0.56, 0.40), wFor * 0.74); }'
        + ' float f0 = 0.032; float grassMask = 1.0 - wFor * 0.35; float bumpStr = 0.26;'
        // 2. Kuestensand & Duenen (hoehengewichtetes Kontrast-Blending fuer scharfe Biomgrenzen!)
        + ' if (wSand > 0.01) {'
        + '\n#ifdef OW_LEICHT\n'
        + '   vec3 sRaw = texture2D(uSand, wUv * 1.30).rgb;'
        + '   vec3 sAlb = owLin(sRaw) * (0.94 + 0.14 * mN1);'
        + '\n#else\n'
        + '   vec4 s1 = texture2D(uSand, wUv * 1.35); vec4 s2 = texture2D(uSand, mUv * 1.25);'
        + '   vec3 sRaw = mix(s1.rgb, s2.rgb, gMix * 0.7);'
        + '   vec3 sAlb = owLin(sRaw) * (0.94 + 0.14 * mN2);'
        + '\n#endif\n'
        + '   float sH = dot(sRaw, vec3(0.3, 0.5, 0.2)) - 0.5;'
        + '   float sEff = smoothstep(0.16, 0.74, wSand + sH * 0.24 + (mN1 - 0.5) * 0.14);'
        + '   alb = mix(alb, sAlb, sEff); rough = mix(rough, 0.84, sEff);'
        + '   grassMask *= (1.0 - sEff); bumpStr = mix(bumpStr, 0.18, sEff);'
        + ' }'
        // 3. Red-Clay MX & Wald-Enduro (skulptierte trockene/feuchte Fahrspuren & Glanzkanten!)
        + ' if (wClay > 0.01) {'
        + '\n#ifdef OW_LEICHT\n'
        + '   vec3 cRaw = texture2D(uClay, wUv * 1.22).rgb;'
        + '   vec3 cAlb = owLin(cRaw) * mix(vec3(1.08, 0.92, 0.82), vec3(0.62, 0.56, 0.48), wFor);'
        + '   float cRut = 0.0;'
        + '\n#else\n'
        + '   vec4 c1 = texture2D(uClay, wUv * 1.25); vec4 c2 = texture2D(uClay, mUv * 1.15);'
        + '   vec3 cRaw = mix(c1.rgb, c2.rgb, gMix * 0.65);'
        + '   float cRut = smoothstep(0.32, 0.78, owNoise(vP.xz * 0.19 + mN1 * 2.2));'
        + '   vec3 cAlb = owLin(cRaw) * mix(vec3(1.10, 0.92, 0.82), vec3(0.62, 0.56, 0.48), wFor) * mix(1.08, 0.74, cRut * (1.0 - wFor));'
        + '\n#endif\n'
        + '   float cH = dot(cRaw, vec3(0.4, 0.4, 0.2)) - 0.45;'
        + '   float cEff = smoothstep(0.16, 0.74, wClay + cH * 0.22 + (mN1 - 0.5) * 0.12);'
        + '   alb = mix(alb, cAlb, cEff); rough = mix(rough, mix(0.84, 0.52, cRut), cEff); grassMask *= (1.0 - cEff); bumpStr = mix(bumpStr, 0.46, cEff);'
        + ' }'
        // 4. Schotter-Rallye
        + ' if (wGrv > 0.01) {'
        + '\n#ifdef OW_LEICHT\n'
        + '   vec3 rRaw = texture2D(uGravel, wUv * 1.40).rgb;'
        + '   vec3 rAlb = owLin(rRaw) * (0.90 + 0.20 * mN1);'
        + '\n#else\n'
        + '   vec4 r1 = texture2D(uGravel, wUv * 1.45); vec4 r2 = texture2D(uGravel, mUv * 1.35);'
        + '   vec3 rRaw = mix(r1.rgb, r2.rgb, gMix * 0.65);'
        + '   vec3 rAlb = owLin(rRaw) * (0.90 + 0.20 * mN1);'
        + '\n#endif\n'
        + '   float rH = dot(rRaw, vec3(0.33, 0.34, 0.33)) - 0.5;'
        + '   float rEff = smoothstep(0.15, 0.74, wGrv + rH * 0.24 + (mN1 - 0.5) * 0.12);'
        + '   alb = mix(alb, rAlb, rEff); rough = mix(rough, 0.88, rEff); grassMask *= (1.0 - rEff); bumpStr = mix(bumpStr, 0.42, rEff);'
        + ' }'
        // 5. Steigungsgetriebener Triplanar-Kalkstein ab abs(N.y) < 0.72 in ALLEN Stufen (null vertikale Texturstreckung an Passo Alto & Steilkuesten!)
        + ' float slopeRock = smoothstep(0.16, 0.36, slope + (mN1 - 0.5) * 0.09);'
        + ' float roadMask = clamp(wAsph + wCobb + wConc, 0.0, 1.0);'
        + ' float rockMask = clamp(max(wRockV, slopeRock * (1.0 - roadMask * 0.88)), 0.0, 1.0);'
        + ' if (rockMask > 0.01) {'
        + '\n#ifdef OW_LEICHT\n'
        + '   vec3 rkSrgb;'
        + '   if (abs(N.y) >= 0.72) { rkSrgb = texture2D(uRock, vP.xz * 0.040).rgb; }'
        + '   else { vec3 tw3 = pow(abs(N), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
        + '     rkSrgb = texture2D(uRock, vP.zy * 0.036).rgb * tw3.x + texture2D(uRock, vP.xz * 0.040).rgb * tw3.y + texture2D(uRock, vP.xy * 0.036).rgb * tw3.z; }'
        + '   float strata = 0.5 + 0.34 * sin(vP.y * 0.24 + mN1 * 3.0) + 0.14 * sin(vP.y * 0.72 - mN1 * 1.8);'
        + '   float crag = smoothstep(0.06, 0.20, abs(fract(vP.y * 0.095 + mN1 * 0.35) - 0.5));'
        + '   strata *= (0.76 + 0.24 * crag);'
        + '\n#else\n'
        + '   vec3 tw3 = pow(abs(N), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
        + '   vec2 uvX = vP.zy * 0.036; vec2 uvY = vP.xz * 0.040; vec2 uvZ = vP.xy * 0.036;'
        + '   vec3 rkLo = texture2D(uRock, uvX).rgb * tw3.x + texture2D(uRock, uvY).rgb * tw3.y + texture2D(uRock, uvZ).rgb * tw3.z;'
        + '   float detF = 1.0 - smoothstep(45.0, 220.0, w);'
        + '   vec3 rkSrgb = rkLo;'
        + '   if (detF > 0.02) {'
        + '     vec3 rkHi = texture2D(uRock, uvX * 3.8).rgb * tw3.x + texture2D(uRock, uvY * 3.8).rgb * tw3.y + texture2D(uRock, uvZ * 3.8).rgb * tw3.z;'
        + '     rkSrgb = mix(rkLo, rkLo * (0.56 + rkHi * 0.88), detF * 0.76);'
        + '   }'
        + '   float strata = 0.5 + 0.34 * sin(vP.y * 0.24 + mN2 * 3.2) + 0.18 * sin(vP.y * 0.78 - mN1 * 2.2);'
        + '   float crag = smoothstep(0.06, 0.22, abs(fract(vP.y * 0.095 + mN1 * 0.35) - 0.5));'
        + '   strata *= (0.76 + 0.24 * crag);'
        + '\n#endif\n'
        + '   vec3 stTint = mix(vec3(0.68, 0.66, 0.62), vec3(1.14, 1.07, 0.95), clamp(strata, 0.0, 1.0));'
        + '   vec3 rkAlb = owLin(clamp(rkSrgb, 0.0, 1.0)) * stTint * (0.86 + 0.26 * mN2);'
        + '   float rkH = dot(rkSrgb, vec3(0.33, 0.34, 0.33)) - 0.5;'
        + '   float rkEff = smoothstep(0.14, 0.72, rockMask + rkH * 0.22);'
        + '   alb = mix(alb, rkAlb, rkEff); rough = mix(rough, 0.82, rkEff); grassMask *= (1.0 - rkEff); bumpStr = mix(bumpStr, 0.58, rkEff);'
        + ' }'
        // 6. Altstadt-Pflaster (SURF_COBBLE = 8) & Heller Beton (SURF_CONCRETE = 11)
        + ' if (wCobb > 0.01) {'
        + (hasCobble
          ? '   vec3 cbAlb = owLin(texture2D(uCobble, wUv * 3.8).rgb) * vec3(1.06, 0.98, 0.88) * (0.92 + 0.14 * mN1);'
          : '   vec3 cbAlb = owLin(texture2D(uGravel, wUv * 2.4).rgb) * vec3(1.08, 0.98, 0.84);')
        + '   float cbEff = smoothstep(0.18, 0.82, wCobb);'
        + '   alb = mix(alb, cbAlb, cbEff); rough = mix(rough, 0.74, cbEff); grassMask *= (1.0 - cbEff); bumpStr = mix(bumpStr, 0.36, cbEff);'
        + ' }'
        + ' if (wConc > 0.01) {'
        + '   vec3 cnAlb = mix(owLin(texture2D(uAsphalt, wUv * 1.4).rgb), vec3(0.47, 0.45, 0.41), 0.72) * (0.94 + 0.12 * mN1);'
        + '   float cnEff = smoothstep(0.18, 0.82, wConc);'
        + '   alb = mix(alb, cnAlb, cnEff); rough = mix(rough, 0.66, cnEff); f0 = mix(f0, 0.040, cnEff); grassMask *= (1.0 - cnEff); bumpStr = mix(bumpStr, 0.14, cnEff);'
        + ' }'
        // 7. Strassen-Unterbau / Asphalt-Bankett
        + ' if (wAsph > 0.01) {'
        + '   vec4 a1 = texture2D(uAsphalt, wUv * 2.0);'
        + '   vec3 aAlb = owLin(a1.rgb) * (0.88 + 0.16 * mN1);'
        + '   float aEff = smoothstep(0.35, 0.88, wAsph);'
        + '   alb = mix(alb, aAlb, aEff); rough = mix(rough, 0.62, aEff); f0 = mix(f0, 0.045, aEff); grassMask *= (1.0 - aEff); bumpStr = mix(bumpStr, 0.16, aEff);'
        + ' }'
        // Hoehen- & Makro-Variation (warme Kueste -> kuehle alpine Gipfel ueber 200 m)
        + ' float altF = clamp(vW2.w, 0.0, 1.0);'
        + ' alb *= mix(vec3(1.03, 1.00, 0.95), vec3(0.92, 0.96, 1.02), altF);'
        + ' alb *= (0.90 + 0.20 * mN2);'
        // Feuchter Kapillar-Gezeitenguertel direkt ueber dem Mittelmeer (0.0 .. 1.35 m -> dunkler nasser Fels/Sand mit Wellenglanz!)
        + ' float yMtr = vP.y * ' + invScaleStr + ';'
        + ' float tideWet = (1.0 - smoothstep(0.15, 1.35, yMtr)) * smoothstep(-3.0, -0.1, yMtr);'
        + ' alb *= (1.0 - tideWet * 0.44);'
        + ' rough = mix(rough, 0.22, tideWet * 0.85);'
        + ' f0 = mix(f0, 0.044, tideWet * 0.6);'
        // Zero-Fetch dFdx/dFdy Mikro-Relief-Bump aus Helligkeitsgradient (Null extra Texturzugriffe, scharfe Felsen/Schotter/Lehm!)
        + '\n#ifndef OW_LEICHT\n'
        + ' if (w < 195.0) {'
        + '   float lumB = dot(alb, vec3(0.299, 0.587, 0.114));'
        + '   vec3 dpx = dFdx(vP), dpy = dFdy(vP); float dlx = dFdx(lumB), dly = dFdy(lumB);'
        + '   vec3 r1b = cross(dpy, N), r2b = cross(N, dpx);'
        + '   float detB = dot(dpx, r1b);'
        + '   if (abs(detB) > 1e-6) {'
        + '     vec3 gradB = (r1b * dlx + r2b * dly) / detB;'
        + '     float bFade = (1.0 - smoothstep(55.0, 195.0, w)) * bumpStr * (1.0 - tideWet * 0.6);'
        + '     N = normalize(N - clamp(gradB, vec3(-1.4), vec3(1.4)) * (bFade * 1.35));'
        + '   }'
        + ' }'
        + '\n#endif\n'
        // Regen-Naesse & Pfuetzen
        + ' float nEff = max(regen, uNassG);'
        + ' alb *= (1.0 - nEff * 0.28);'
        + ' rough = mix(rough, max(0.10, rough * 0.42), nEff * 0.72);'
        + ' float ra = clamp(sqrt(rough * rough + min(w * 0.00035, 0.08)), 0.06, 1.0);'
        // Ultra-Beleuchtung, Wolken, Baum- & 2-Kaskaden-CSM-Schattenkarte, Auto-Scheinwerfer & AgX-Ausgabe
        + ' vec3 k = karte(vP, 0.0);'
        + ' float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
        + ' float ao = 1.0, so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nq = nah2(vP.xz);'
        + (leicht
          ? ' if (nq < nR) autos(vP, ao, so); vec3 lDif = vec3(0.0), lSpe = vec3(0.0);'
          : ' if (nq < nR) { ao = unterAuto(vP); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); }'
            + ' if (so > 0.001 && w < 220.0) so *= 1.0 - fernSchatten(vP, N) * 0.84;'
            + ' lDif = vec3(0.0); lSpe = vec3(0.0); if (nq < 175.0) lampen(vP, N, V, nv, ra, f0);')
        + ' float fl = pow(1.0 - max(dot(N, V), 0.0), 4.0) * grassMask;'
        + ' vec3 gndBnc = vec3(0.032, 0.028, 0.020) * (sonF.g * ao);'
        + ' vec3 di = alb * (sonF * (nl * so) * (0.98 + 0.16 * fl) + himF * ((0.48 + 0.52 * N.y) * k.g * ao) + gndBnc + lDif * 0.45);'
        + '\n#ifdef OW_LEICHT\n'
        + ' float F = (0.04 + 0.25 * pow(1.0 - nv, 4.0)) * mix(1.0, 0.30, grassMask);'
        + ' vec3 sp = lSpe;'
        + ' if (nl * so > 0.001) {'
        + '   vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + '   sp += sonF * (nl * so * pow(nh, mix(8.0, 44.0, 1.0 - ra)) * (0.14 + 0.32 * (1.0 - ra))) * (1.0 - 0.65 * grassMask);'
        + ' }'
        + '\n#else\n'
        + ' float F = fres(f0, nv, ra) * mix(1.0, 0.30, grassMask);'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' vec3 skyRef = mix(horF, himF * 1.15, clamp(Q.y * 1.5, 0.0, 1.0));'
        + ' vec3 sp = skyRef * (F * mix(0.65, 1.0, k.g) * ao * pow(max(1.0 - ra, 0.0), 2.1)) + lSpe * 0.72;'
        + ' if (nl * so > 0.001) {'
        + '   vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + '   sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(nl, nv, ra), 32.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.65 * grassMask);'
        + ' }'
        + '\n#endif\n'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp, -V, w)), 1.0); }';

      const p = vfOwLinkProg(gl, vs, fs, 'OW-Terrain-U3-Shader');
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'regen', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr',
        'sch2', 'schM2', 'schatt2', 'schK2',
        'sbTx', 'sbB', 'sbF', 'sbAn', 'nX', 'nZ', 'nR', 'au', 'auY', 'auN', 'auM', 'lp', 'lf', 'lr', 'lN', 'lGl',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
        'uGrass', 'uRock', 'uSand', 'uClay', 'uGravel', 'uAsphalt', 'uCobble', 'uHasTunCut', 'uTunCutP', 'uTunCutD', 'uTunCutS',
      ]);
      return {
        p, u, qual: !!qual, u3: true, u3S: S, hasCsm, hasCobble,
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
      + tunCutDecl
      + 'uniform sampler2D uGrass; uniform sampler2D uRock; uniform sampler2D uSand;'
      + 'uniform sampler2D uClay; uniform sampler2D uGravel; uniform sampler2D uAsphalt;'
      + (hasCobble ? 'uniform sampler2D uCobble;' : '')
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir; uniform float regen;'
      + (qual ? (hasHwSch ? '' : 'float schTiefe(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }')
        + (typeof vfSchattenWeichGlsl === 'function' ? vfSchattenWeichGlsl(gl) : '') : '')
      + 'float owHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float owNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(owHash(i), owHash(i + vec2(1.0, 0.0)), f.x), mix(owHash(i + vec2(0.0, 1.0)), owHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'void main(){'
      + tunCutBody
      + ' vec3 N = normalize(vN); float slope = 1.0 - clamp(N.y, 0.0, 1.0);'
      + ' vec2 wUv = vP.xz * 0.056; vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.33) + vec2(0.37, 0.71);'
      + ' float mN1 = owNoise(vP.xz * 0.014); float mN2 = owNoise(vP.xz * 0.0038 + 13.7);'
      + ' float gMix = clamp(0.28 + clamp((vView.w - 55.0) / 360.0, 0.0, 0.62) * 0.44 + (mN1 - 0.5) * 0.24, 0.08, 0.78);'
      + ' float wCobb = clamp(vW1.x, 0.0, 1.0); float wConc = clamp(-vW1.x, 0.0, 1.0);'
      + ' vec3 alb = mix(texture2D(uGrass, wUv * 1.15).rgb, texture2D(uGrass, mUv * 1.05).rgb, gMix);'
      + ' alb *= mix(vec3(0.82, 0.92, 0.72), vec3(1.10, 1.04, 0.80), mN2);'
      + ' if (vW2.z > 0.02) alb = mix(alb, alb * vec3(0.68, 0.70, 0.56), vW2.z * 0.72);'
      + ' if (vW1.y > 0.01) { vec3 sA = mix(texture2D(uSand, wUv * 1.35).rgb, texture2D(uSand, mUv * 1.25).rgb, gMix * 0.7); sA *= (1.0 - (1.0 - smoothstep(-0.3, 3.2, vP.y)) * 0.30); alb = mix(alb, sA, smoothstep(0.04, 0.86, vW1.y)); }'
      + ' if (vW1.z > 0.01) { vec3 cA = texture2D(uClay, wUv * 1.25).rgb; alb = mix(alb, cA, smoothstep(0.04, 0.86, vW1.z)); }'
      + ' if (vW1.w > 0.01) { vec3 rA = texture2D(uGravel, wUv * 1.45).rgb; alb = mix(alb, rA, smoothstep(0.04, 0.86, vW1.w)); }'
      + ' float roadM = clamp(vW2.x + wCobb + wConc, 0.0, 1.0);'
      + ' float rkM = clamp(max(vW2.y, smoothstep(0.16, 0.36, slope + (mN1 - 0.5) * 0.08) * (1.0 - roadM * 0.88)), 0.0, 1.0);'
      + ' if (rkM > 0.01) {'
      + '   vec3 tw3 = pow(abs(N), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
      + '   vec3 rk = (abs(N.y) < 0.72) ? (texture2D(uRock, vP.zy * 0.036).rgb * tw3.x + texture2D(uRock, vP.xz * 0.040).rgb * tw3.y + texture2D(uRock, vP.xy * 0.036).rgb * tw3.z) : texture2D(uRock, vP.xz * 0.040).rgb;'
      + '   float stB = 0.82 + 0.28 * sin(vP.y * 0.24 + mN2 * 3.0);'
      + '   alb = mix(alb, rk * stB * (0.88 + 0.22 * mN2), smoothstep(0.14, 0.74, rkM)); }'
      + ' if (wCobb > 0.01) { vec3 cbA = ' + (hasCobble ? 'texture2D(uCobble, wUv * 3.8).rgb * vec3(1.04, 0.99, 0.92)' : 'texture2D(uGravel, wUv * 2.4).rgb * vec3(1.04, 0.98, 0.90)') + '; alb = mix(alb, cbA, smoothstep(0.18, 0.82, wCobb)); }'
      + ' if (wConc > 0.01) { vec3 cnA = mix(texture2D(uAsphalt, wUv * 1.4).rgb, vec3(0.72, 0.70, 0.66), 0.72); alb = mix(alb, cnA, smoothstep(0.18, 0.82, wConc)); }'
      + ' if (vW2.x > 0.01) alb = mix(alb, texture2D(uAsphalt, wUv * 2.0).rgb, smoothstep(0.35, 0.88, vW2.x));'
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

    const p = vfOwLinkProg(gl, vs, fs, 'OW-Terrain-Shader');
    const u = vfOwCollectUniforms(gl, p, [
      'm', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir', 'regen',
      'schM', 'sch', 'schatt', 'bias', 'biasPixel',
      'uGrass', 'uRock', 'uSand', 'uClay', 'uGravel', 'uAsphalt', 'uCobble', 'uHasTunCut', 'uTunCutP', 'uTunCutD', 'uTunCutS',
    ]);
    return {
      p, u, qual: !!qual, u3: false, u3S: 0, hasCsm: false, hasCobble,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      aw1: gl.getAttribLocation(p, 'w1'),
      aw2: gl.getAttribLocation(p, 'w2'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- 4B. Animiertes Tuerkis-Mittelmeer-Shader (Gerstner-Swell, Flachwasser-Kaustik, 2-Pass-Tiefenschreibung, Fresnel, Schaum) ----
  function vfOwOceanProg(gl) {
    const useU3 = vfOwU3Aktiv(gl);
    const invWorldSpan = (1.0 / (VF_OW_SIZE_M * VF_OW_MASSSTAB)).toFixed(8);
    const halfWorld = (VF_OW_HALF_M * VF_OW_MASSSTAB).toFixed(2);
    const scaleStr = VF_OW_MASSSTAB.toFixed(4);
    const innerBound = (1950 * VF_OW_MASSSTAB).toFixed(1);
    const outerBound = (2450 * VF_OW_MASSSTAB).toFixed(1);

    const waveLib = ''
      + 'float wHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float wNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'vec3 oceanNormal(vec2 xz, float t, float wind, float dist){'
      + ' float wSp = 0.75 + 0.55 * clamp(wind, 0.0, 2.0);'
      + ' vec2 p1 = xz * 0.058 + vec2(t * 0.62 * wSp, t * 0.34 * wSp);'
      + ' vec2 p2 = xz * 0.142 + vec2(-t * 0.88 * wSp, t * 0.56 * wSp);'
      + ' vec2 p3 = xz * 0.340 + vec2(t * 1.15 * wSp, -t * 0.92 * wSp);'
      + ' float capF = 1.0 - smoothstep(45.0, 280.0, dist);'
      + ' float e = 0.18;'
      + ' float h0 = sin(p1.x + cos(p1.y * 0.85)) * 0.52 + sin(p2.x * 0.9 - p2.y * 1.15) * 0.28 + sin(p3.x * 1.1 + p3.y * 0.85) * (0.14 * capF) + (wNoise(xz * 0.19 + t * 0.45) - 0.5) * 0.40;'
      + ' float hx = sin((p1.x + e) + cos(p1.y * 0.85)) * 0.52 + sin((p2.x + e) * 0.9 - p2.y * 1.15) * 0.28 + sin((p3.x + e * 1.4) * 1.1 + p3.y * 0.85) * (0.14 * capF) + (wNoise((xz + vec2(1.2, 0.0)) * 0.19 + t * 0.45) - 0.5) * 0.40;'
      + ' float hz = sin(p1.x + cos((p1.y + e) * 0.85)) * 0.52 + sin(p2.x * 0.9 - (p2.y + e) * 1.15) * 0.28 + sin(p3.x * 1.1 + (p3.y + e * 1.4) * 0.85) * (0.14 * capF) + (wNoise((xz + vec2(0.0, 1.2)) * 0.19 + t * 0.45) - 0.5) * 0.40;'
      + ' float amp = mix(0.17, 0.04, clamp((dist - 120.0) / 1400.0, 0.0, 1.0));'
      + ' return normalize(vec3((h0 - hx) * amp, 1.0, (h0 - hz) * amp)); }'
      + 'float owCaustics(vec2 xz, float t){'
      + ' vec2 c1 = xz * 0.24 + vec2(t * 0.26, t * 0.17);'
      + ' vec2 c2 = xz * 0.33 - vec2(t * 0.21, -t * 0.28);'
      + ' float v1 = abs(sin(c1.x + cos(c1.y * 1.25)) * cos(c1.y - sin(c1.x * 1.12)));'
      + ' float v2 = abs(sin(c2.x - cos(c2.y * 1.18)) * cos(c2.y + sin(c2.x * 1.28)));'
      + ' return pow(clamp(1.0 - min(v1, v2) * 1.38, 0.0, 1.0), 3.0); }';

    const gerstnerVs = ''
      + ' float inInner = 1.0 - smoothstep(' + innerBound + ', ' + outerBound + ', max(abs(p.x), abs(p.z)));'
      + ' float gw = (sin(p.x * 0.044 + p.z * 0.031 + uZeit * 1.32) * 0.072 + cos(p.x * 0.030 - p.z * 0.050 + uZeit * 1.05) * 0.048) * ' + scaleStr + ' * inInner;'
      + ' vec3 wp = vec3(p.x, p.y + gw, p.z);';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const vs = 'precision highp float; attribute vec3 p; uniform mat4 m; uniform float uZeit; varying vec3 vP;'
        + 'void main(){' + gerstnerVs + ' gl_Position = m * vec4(wp, 1.0); vP = wp; }';
      const fs = (lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '')
        + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; uniform vec3 auge; uniform float uZeit; uniform float uDeepPass; uniform sampler2D uDepthTex; uniform sampler2D uRausch; uniform float uRauschAn; uniform samplerCube umwU; uniform float umwAn; uniform float umwHdr;'
        + vfU3Glsl(gl) + waveLib
        + 'void main(){'
        // Organische Domain-Warp-Verzerrung kaschiert das 3.91-m-Hoehenraster an Straenden & Felskuesten!
        + ' float fN = wNoise(vP.xz * 0.24 + vec2(uZeit * 0.35, -uZeit * 0.22));'
        + ' float fN2 = wNoise(vP.xz * 0.58 - vec2(uZeit * 0.28, uZeit * 0.19));'
        + ' vec2 warpXZ = vec2(fN - 0.5, fN2 - 0.5) * 3.6;'
        + ' vec2 dUv = (vP.xz + warpXZ + vec2(' + halfWorld + ')) * ' + invWorldSpan + ';'
        + ' float inMap = step(0.002, dUv.x) * step(dUv.x, 0.998) * step(0.002, dUv.y) * step(dUv.y, 0.998);'
        + ' vec4 dSample = texture2D(uDepthTex, clamp(dUv, 0.001, 0.999));'
        + ' float terrYM = mix(-24.0, dSample.r * 50.0 - 30.0, inMap);'
        + ' if (terrYM > 0.36) discard;'
        + ' float depth = max(0.0, -terrYM);'
        // 2-Pass-Tiefentrennung: Tiefwasser (> 1.5 m) opak mit depthMask(true) gegen spaeten Himmel; Flachwasser (<= 1.55 m) weich geblendet!
        + ' if (uDeepPass > 0.5 && uDeepPass < 1.5 && depth <= 1.5) discard;'
        + ' if (uDeepPass > 1.5 && depth > 1.55) discard;'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = oceanNormal(vP.xz, uZeit, max(uWind, 0.6), w);'
        + ' if (uRauschAn > 0.5 && w < 380.0) {'
        + '   float cf = (1.0 - smoothstep(75.0, 380.0, w));'
        + '   vec2 rA = texture2D(uRausch, vP.xz * 0.042 + vec2(uZeit * 0.018, uZeit * 0.011)).gb - 0.5;'
        + '   vec2 rB = texture2D(uRausch, vP.xz * 0.115 + vec2(-uZeit * 0.025, uZeit * 0.019)).rg - 0.5;'
        + '   N = normalize(N + vec3(rA.x + rB.x * 0.65, 0.0, rA.y + rB.y * 0.65) * (0.24 * cf));'
        + ' }'
        // Physikalische Beer-Lambert-Tiefenabsorption + animierte Flachwasser-Meeresboden-Kaustik (< 4.5 m)
        + ' float nv = max(dot(N, V), 0.02); float nl = max(dot(N, SONNE), 0.0);'
        + ' vec3 trans = exp(-depth * vec3(0.42, 0.115, 0.048));'
        + ' vec3 sandBed = vec3(0.38, 0.42, 0.32);'
        + ' float caustM = (1.0 - smoothstep(0.65, 4.5, depth)) * smoothstep(0.02, 0.30, depth) * (1.0 - smoothstep(140.0, 420.0, w));'
        + ' if (caustM > 0.01) { sandBed += vec3(0.42, 0.56, 0.46) * (owCaustics(vP.xz, uZeit) * caustM * (0.38 + 0.62 * nl)); }'
        + ' vec3 deepScat = mix(vec3(0.012, 0.18, 0.34), vec3(0.004, 0.032, 0.135), smoothstep(2.5, 16.0, depth));'
        + ' vec3 waterAlb = mix(deepScat, sandBed * vec3(0.32, 0.92, 0.88), clamp(trans * 0.88, 0.0, 1.0));'
        + ' float fresW = clamp(0.022 + 0.94 * pow(1.0 - nv, 4.6), 0.0, 0.78);'
        + ' vec3 R = reflect(-V, N); R.y = max(R.y, 0.025);'
        + ' vec3 skyR = mix(horF * 1.02, himF * 1.32, clamp(pow(R.y, 0.52), 0.0, 1.0));'
        + ' if (umwAn > 0.5) {'
        + '   float lv = umwHdr > 0.5 ? 0.6 : 1.0;'
        + '   vec3 rawC = ' + (lod ? 'textureCubeLodEXT(umwU, R, lv).rgb' : 'textureCube(umwU, R, lv).rgb') + ';'
        + '   vec3 envC = umwHdr > 0.5 ? rawC : vonBild(rawC);'
        + '   skyR = mix(skyR, envC, 0.72);'
        + ' }'
        + ' float so = ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + ' float sparkle = pow(nh, 320.0) * 6.0 * (0.7 + 0.6 * fN2) + pow(nh, 48.0) * 0.38 + pow(nh, 14.0) * 0.06;'
        + ' vec3 glintCol = mix(sonF, max(sonF, dunF * 1.45), 0.32);'
        + ' vec3 spec = glintCol * (sparkle * so * (0.20 + 0.80 * nl));'
        + ' vec3 sunL = mix(sonF, vec3(dot(sonF, vec3(0.3, 0.6, 0.1))) * vec3(0.92, 1.02, 1.12), 0.22);'
        + ' vec3 baseCol = waterAlb * (sunL * (0.34 + 0.76 * nl * so) + himF * 0.92);'
        + ' vec3 col = mix(baseCol, skyR, fresW) + spec;'
        // 2-Band organischer Brandungs- & Kaimauer-Schaum entlang Ufer & Felsen
        + ' float terrWarp = terrYM + ((fN - 0.5) * 0.26 + (fN2 - 0.5) * 0.16);'
        + ' float surf1 = sin(depth * 7.5 - uZeit * 2.6 + fN * 3.4) * 0.5 + 0.5;'
        + ' float surf2 = sin(depth * 15.0 - uZeit * 3.5 - fN2 * 2.8) * 0.5 + 0.5;'
        + ' float shoreBand = smoothstep(-1.25, -0.05, terrWarp) * (1.0 - smoothstep(0.02, 0.28, terrWarp));'
        + ' float edgeKiss = smoothstep(-0.34, 0.02, terrWarp) * (1.0 - smoothstep(0.04, 0.26, terrWarp));'
        + ' float lace = smoothstep(0.26, 0.72, fN * 0.60 + fN2 * 0.40 + shoreBand * 0.38);'
        + ' float foam = clamp(max(shoreBand * (0.46 + 0.54 * surf1 * (0.55 + 0.45 * surf2)) * lace, edgeKiss * (0.62 + 0.38 * fN2)), 0.0, 1.0);'
        + ' vec3 foamCol = (sonF * (0.70 * nl * so + 0.24) + himF * 0.80) * vec3(0.92, 0.95, 0.97);'
        + ' col = mix(col, foamCol, foam * 0.88);'
        + ' float alpha = (uDeepPass > 0.5 && uDeepPass < 1.5) ? 1.0 : clamp(smoothstep(0.30, -0.45, terrYM) + foam * 0.55, 0.0, 0.985);'
        + ' gl_FragColor = vec4(raus(dunst(col, -V, w)), alpha); }';

      const p = vfOwLinkProg(gl, vs, fs, 'OW-Ocean-U3-Shader');
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'uZeit', 'uDeepPass', 'uDepthTex', 'uRausch', 'uRauschAn', 'umwU', 'umwAn', 'umwHdr',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return { p, u, u3: true, u3S: S, ap: gl.getAttribLocation(p, 'p'), pv: new Float32Array(16) };
    }

    // VR / Nicht-U3 Fallback
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; uniform mat4 m; uniform float uZeit; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec4 vView; varying float vsd;'
      + 'void main(){' + gerstnerVs + ' gl_Position = m * vec4(wp, 1.0); vP = wp; vView = vec4(aug - wp, gl_Position.w);'
      + ' vec2 dd = wp.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec4 vView; varying float vsd;'
      + 'uniform float uZeit; uniform float uDeepPass; uniform sampler2D uDepthTex; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + waveLib
      + 'void main(){'
      + ' vec2 dUv = (vP.xz + vec2(' + halfWorld + ')) * ' + invWorldSpan + ';'
      + ' float inMap = step(0.002, dUv.x) * step(dUv.x, 0.998) * step(0.002, dUv.y) * step(dUv.y, 0.998);'
      + ' float terrYM = mix(-24.0, texture2D(uDepthTex, clamp(dUv, 0.001, 0.999)).r * 50.0 - 30.0, inMap);'
      + ' if (terrYM > 0.34) discard;'
      + ' float depth = max(0.0, -terrYM);'
      + ' if (uDeepPass > 0.5 && uDeepPass < 1.5 && depth <= 1.5) discard;'
      + ' if (uDeepPass > 1.5 && depth > 1.55) discard;'
      + ' vec3 V = normalize(vView.xyz); vec3 L = normalize(uSunDir);'
      + ' vec3 N = oceanNormal(vP.xz, uZeit, 1.0, vView.w);'
      + ' vec3 wAlb = mix(vec3(0.11, 0.74, 0.74), vec3(0.04, 0.32, 0.62), smoothstep(0.4, 5.5, depth));'
      + ' wAlb = mix(wAlb, vec3(0.02, 0.12, 0.36), smoothstep(5.5, 18.0, depth));'
      + ' float caustM = (1.0 - smoothstep(0.6, 4.5, depth)) * smoothstep(0.02, 0.30, depth) * (1.0 - smoothstep(120.0, 340.0, vView.w));'
      + ' if (caustM > 0.01) wAlb += vec3(0.24, 0.38, 0.34) * (owCaustics(vP.xz, uZeit) * caustM);'
      + ' float fresW = clamp(0.04 + 0.92 * pow(1.0 - max(dot(N, V), 0.0), 4.2), 0.0, 0.92);'
      + ' vec3 skyR = mix(nebel, vec3(0.42, 0.70, 0.96), 0.45);'
      + ' vec3 H = normalize(V + L); float nh = max(dot(N, H), 0.0);'
      + ' float spec = pow(nh, 210.0) * 1.95 + pow(nh, 36.0) * 0.24;'
      + ' vec3 col = mix(wAlb * (sonne * 0.78 + nebel * 0.32), skyR, fresW * 0.78) + mix(sonne, dunst, 0.3) * spec;'
      + ' float fN = wNoise(vP.xz * 0.24 + vec2(uZeit * 0.35, -uZeit * 0.22));'
      + ' float fN2 = wNoise(vP.xz * 0.58 - vec2(uZeit * 0.28, uZeit * 0.19));'
      + ' float terrW = terrYM + ((fN - 0.5) * 0.30 + (fN2 - 0.5) * 0.18);'
      + ' float shore = smoothstep(-1.05, -0.05, terrW) * (1.0 - smoothstep(0.02, 0.28, terrW));'
      + ' float foam = clamp(shore * (0.54 + 0.46 * sin(depth * 7.5 - uZeit * 2.4 + fN * 3.0)) * smoothstep(0.22, 0.70, fN * 0.65 + fN2 * 0.35 + shore * 0.45), 0.0, 1.0);'
      + ' col = mix(col, vec3(0.92, 0.95, 0.97) * (sonne * 0.65 + 0.35), foam * 0.86);'
      + ' float f = ' + nebelExprV + ';'
      + ' float alpha = (uDeepPass > 0.5 && uDeepPass < 1.5) ? 1.0 : clamp(smoothstep(0.28, -0.42, terrYM) + foam * 0.55, 0.0, 0.98);'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), alpha); }';

    const p = vfOwLinkProg(gl, vs, fs, 'OW-Ocean-Shader');
    const u = vfOwCollectUniforms(gl, p, ['m', 'aug', 'uZeit', 'uDeepPass', 'uDepthTex', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return { p, u, u3: false, u3S: 0, ap: gl.getAttribLocation(p, 'p'), pv: new Float32Array(16) };
  }

  // ---- 4C. Prozeduraler PBR Strassenband-Shader (highway4, dashed2, solid2, cobble, kerb, runway, gravel, dirt, bridge, sand, taxiway) ----
  // Vertex-Layout (12 Floats = 48 Byte): p(3), n(3), uv(2: u in -1..+1, v = Meter), meta(4: styleId, widthM, flags, edgeFade)
  function vfOwRoadProg(gl, qual) {
    const useU3 = vfOwU3Aktiv(gl);
    const maxUnits = (gl && typeof gl.getParameter === 'function') ? (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) || 8) : 16;
    const hasCsm = maxUnits >= 9;
    const hasSand = maxUnits >= 10;

    const roadMarkingGlsl = ''
      + 'float owRdHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float owRdNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(owRdHash(i), owRdHash(i + vec2(1.0, 0.0)), f.x), mix(owRdHash(i + vec2(0.0, 1.0)), owRdHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'void owRoadSurface(vec3 vP, vec2 vUv, vec4 vMeta, sampler2D uAsph, sampler2D uCobb, sampler2D uGrv, sampler2D uClay'
      + (hasSand ? ', sampler2D uSand' : '')
      + ', out vec3 baseAlb, out float rough, out float f0, out float alphaOut, out float microBump){'
      + ' float sty = floor(vMeta.x + 0.5);'
      + ' float au = abs(vUv.x); float sM = vUv.y; float wM = max(vMeta.y, 4.0);'
      + ' float halfM = wM * 0.5; float latM = au * halfM;'
      + ' float flags = floor(vMeta.z + 0.5);'
      + ' float onBr = step(1.5, mod(flags, 4.0));'
      + ' float inTun = step(3.5, mod(flags, 8.0));'
      + ' vec2 tUv = vec2(vUv.x * halfM * 0.25, sM * 0.25);'
      // Multi-Scale prozedurales Asphalt-Aggregat & feine Teer-Fugen
      + ' float wear = exp(-pow((au - 0.45) * 4.5, 2.0)) * 0.10;'
      + ' float grainLo = owRdNoise(vP.xz * 1.8) - 0.5;'
      + ' float grainHi = owRdNoise(vP.xz * 9.5) - 0.5;'
      + ' float agg = grainLo * 0.07 + grainHi * 0.055;'
      + ' microBump = grainHi * 0.7 + grainLo * 0.3;'
      + ' baseAlb = texture2D(uAsph, tUv).rgb * (0.94 - wear + agg);'
      + ' rough = clamp(0.62 - wear * 0.6 + grainLo * 0.08, 0.35, 0.92); f0 = 0.042; alphaOut = clamp(vMeta.w, 0.0, 1.0);'
      + ' vec3 paintW = vec3(0.92, 0.92, 0.89); vec3 paintY = vec3(0.94, 0.74, 0.18);'
      + ' float dash36 = step(fract(sM / 9.0), 0.34);'
      + ' float dash35 = step(fract(sM / 8.0), 0.38);'
      // Dezente Quer-Teerfugen auf Land-/Passstrassen
      + ' float tarSeam = (1.0 - smoothstep(0.010, 0.032, abs(fract(sM / 18.0 + grainLo * 0.04) - 0.5))) * step(au, 0.84);'
      // 1 = highway4 (Autostrada 2+2 Spuren, Mittelstreifen, gestrichelte Spurteiler, weisse Randstreifen)
      + ' if (sty > 0.5 && sty < 1.5) {'
      + '   baseAlb *= vec3(0.90, 0.92, 0.96); rough = 0.54 + grainLo * 0.06;'
      + '   baseAlb = mix(baseAlb, baseAlb * 0.66, tarSeam * 0.32); rough = mix(rough, 0.32, tarSeam * 0.32);'
      + '   float edgeLine = smoothstep(0.87, 0.89, au) * (1.0 - smoothstep(0.925, 0.945, au));'
      + '   float laneDiv = smoothstep(0.445, 0.460, au) * (1.0 - smoothstep(0.478, 0.493, au)) * dash36;'
      + '   float centerPair = smoothstep(0.055, 0.068, au) * (1.0 - smoothstep(0.088, 0.102, au));'
      + '   float mark = clamp(edgeLine + laneDiv, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, paintW, mark * 0.90);'
      + '   baseAlb = mix(baseAlb, paintY, centerPair * 0.88);'
      + '   rough = mix(rough, 0.46, max(mark, centerPair));'
      // 2 = dashed2 (Kuesten-/Landstrasse: weisse gestrichelte Mittellinie + Randlinien + verwittertes Schotter-Bankett)
      + ' } else if (sty > 1.5 && sty < 2.5) {'
      + '   baseAlb = mix(baseAlb, baseAlb * 0.64, tarSeam * 0.42); rough = mix(rough, 0.30, tarSeam * 0.42);'
      + '   float edgeLine = smoothstep(0.85, 0.875, au) * (1.0 - smoothstep(0.915, 0.94, au));'
      + '   float centerDash = (1.0 - smoothstep(0.022, 0.036, au)) * dash35;'
      + '   float mark = clamp(edgeLine + centerDash, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, paintW, mark * 0.88); rough = mix(rough, 0.50, mark);'
      + '   if (onBr < 0.5 && inTun < 0.5 && au > 0.88) {'
      + '     float shM = smoothstep(0.88, 0.99, au + grainLo * 0.06);'
      + '     baseAlb = mix(baseAlb, texture2D(uGrv, tUv * 1.25).rgb * vec3(1.04, 0.98, 0.88), shM * 0.72); rough = mix(rough, 0.88, shM);'
      + '   }'
      // 3 = solid2 (Alpine Passstrasse Passo Alto: durchgehende Mittel- & Randlinien + Kalkstein-Bankett)
      + ' } else if (sty > 2.5 && sty < 3.5) {'
      + '   baseAlb *= vec3(1.06, 1.04, 1.01); rough = 0.68;'
      + '   baseAlb = mix(baseAlb, baseAlb * 0.62, tarSeam * 0.48); rough = mix(rough, 0.32, tarSeam * 0.48);'
      + '   float edgeLine = smoothstep(0.84, 0.865, au) * (1.0 - smoothstep(0.905, 0.93, au));'
      + '   float centerSolid = (1.0 - smoothstep(0.018, 0.032, au));'
      + '   float mark = clamp(edgeLine + centerSolid * 0.90, 0.0, 1.0);'
      + '   baseAlb = mix(baseAlb, paintW, mark * 0.84);'
      + '   if (onBr < 0.5 && inTun < 0.5 && au > 0.88) {'
      + '     float shM = smoothstep(0.88, 0.99, au + grainLo * 0.06);'
      + '     baseAlb = mix(baseAlb, texture2D(uGrv, tUv * 1.35).rgb * vec3(1.06, 1.02, 0.94), shM * 0.76); rough = mix(rough, 0.90, shM);'
      + '   }'
      // 4 = cobble (Warmes Mittelmeer-Altstadtpflaster & Faro-Damm ~14 cm Sanpietrini + Naturstein-Randstein)
      + ' } else if (sty > 3.5 && sty < 4.5) {'
      + '   baseAlb = texture2D(uCobb, tUv * 2.5).rgb * vec3(1.05, 0.99, 0.91) * (0.96 + grainLo * 0.10); rough = 0.72;'
      + '   float curb = smoothstep(0.84, 0.90, au);'
      + '   baseAlb = mix(baseAlb, vec3(0.79, 0.74, 0.66), curb * 0.62);'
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
      + ' } else if (sty > 8.5 && sty < 9.5) {'
      + '   baseAlb = mix(texture2D(uAsph, tUv).rgb, vec3(0.54, 0.54, 0.53), 0.32); rough = 0.58;'
      + '   float edgeL = smoothstep(0.86, 0.885, au) * (1.0 - smoothstep(0.93, 0.95, au));'
      + '   float cl = (1.0 - smoothstep(0.02, 0.035, au)) * dash36;'
      + '   baseAlb = mix(baseAlb, paintW, clamp(edgeL + cl, 0.0, 1.0) * 0.88);'
      // 10 = coastal sand trail (warmer Kuestensand-Pfad statt rotem MX-Lehm!)
      + ' } else if (sty > 9.5 && sty < 10.5) {'
      + (hasSand
        ? '   baseAlb = texture2D(uSand, tUv * 1.15).rgb * vec3(1.03, 0.99, 0.92);'
        : '   baseAlb = texture2D(uGrv, tUv * 1.15).rgb * vec3(1.18, 1.06, 0.80);')
      + '   float rut = exp(-pow((au - 0.32) * 4.8, 2.0));'
      + '   baseAlb *= (1.0 - rut * 0.16); rough = 0.88;'
      + '   alphaOut = clamp(vMeta.w * smoothstep(1.0, 0.74, au), 0.0, 1.0);'
      // 11 = airfield taxiway (Betonplatten + gelbe Rollweg-Leitlinie, KEINE Klavier-Tasten!)
      + ' } else if (sty > 10.5) {'
      + '   baseAlb = mix(texture2D(uAsph, tUv * 0.85).rgb, vec3(0.68, 0.67, 0.63), 0.62); rough = 0.65;'
      + '   float jX = (1.0 - smoothstep(0.015, 0.04, abs(fract(sM / 7.5) - 0.5))) * 0.10;'
      + '   float jZ = (1.0 - smoothstep(0.012, 0.035, abs(fract(latM / 4.5) - 0.5))) * 0.07;'
      + '   baseAlb *= (1.0 - jX - jZ);'
      + '   float yCenter = 1.0 - smoothstep(0.020, 0.036, au);'
      + '   float yEdge = smoothstep(0.86, 0.88, au) * (1.0 - smoothstep(0.91, 0.93, au));'
      + '   baseAlb = mix(baseAlb, paintY, clamp(yCenter + yEdge * 0.75, 0.0, 1.0) * 0.92);'
      + '   rough = mix(rough, 0.48, max(yCenter, yEdge));'
      + ' }'
      // Zusaetzlicher Racing-Kerb falls flags Bit 0 gesetzt ist
      + ' if (mod(flags, 2.0) > 0.5 && sty < 4.5) {'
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
          + (typeof vfU3AutosGlsl === 'function' ? vfU3AutosGlsl(gl, true) : 'float unterAuto(vec3 p){ return 1.0; } vec3 lDif; vec3 lSpe; void lampen(vec3 p, vec3 N, vec3 V, float nv, float ra, float f0){ lDif = vec3(0.0); lSpe = vec3(0.0); }'));
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Fern = (!leicht && hasCsm && typeof vfU3FernSchattenGlsl === 'function') ? vfU3FernSchattenGlsl(gl) : 'float fernSchatten(vec3 p, vec3 N){ return 0.0; }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const u3Nah = typeof vfU3NahGlsl === 'function' ? vfU3NahGlsl() : 'const float nR = 0.0; float nah2(vec2 p){ return 999.0; }';

      const fs = extHead + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vMeta;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'uniform vec3 auge; uniform float regen; uniform float uMaske;'
        + 'uniform sampler2D uAsphalt; uniform sampler2D uCobble; uniform sampler2D uGravel; uniform sampler2D uClay;'
        + (hasSand ? 'uniform sampler2D uSand;' : '')
        + 'uniform sampler2D uRausch; uniform float uRauschAn; uniform samplerCube umwU; uniform float umwAn; uniform float umwHdr;'
        + vfU3Glsl(gl) + u3Karte + u3Fern + u3Glanz + u3Nah + u3Autos
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'vec2 owH2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }'
        + 'vec2 owRegenRinge(vec2 p, float t){ vec2 sc = p * 1.45, ci = floor(sc), cf = fract(sc), rn = owH2(ci);'
        + ' float ph = fract(t * (0.95 + 0.55 * rn.x) + rn.y); vec2 d = cf - (0.22 + 0.56 * rn); float di = length(d) + 1e-4, rd = ph * 0.46;'
        + ' float rg = sin((di - rd) * 44.0) * exp(-abs(di - rd) * 16.0) * (1.0 - ph) * smoothstep(0.0, 0.08, ph) * smoothstep(0.48, 0.12, di);'
        + ' return (d / di) * rg; }'
        + 'vec3 owRoadEnv(vec3 rf, float ra){'
        + ' vec3 fb = mix(horF * 0.94, himF * 1.22, clamp(rf.y * 1.5, 0.0, 1.0));'
        + ' if (umwAn < 0.5) return fb;'
        + ' float lv = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(max(ra * ra * 300.0, 1.0)), 0.0, 6.0);'
        + ' vec3 raw = ' + (lod ? 'textureCubeLodEXT(umwU, rf, lv).rgb' : 'textureCube(umwU, rf, lv).rgb') + ';'
        + ' vec3 c = umwHdr > 0.5 ? raw : vonBild(raw);'
        + ' return mix(fb, c, 0.88); }'
        + roadMarkingGlsl
        + 'void main(){'
        + ' vec3 srgbAlb; float rough; float f0; float alphaOut; float microBump;'
        + ' owRoadSurface(vP, vUv, vMeta, uAsphalt, uCobble, uGravel, uClay' + (hasSand ? ', uSand' : '') + ', srgbAlb, rough, f0, alphaOut, microBump);'
        + ' if (alphaOut < 0.04) discard;'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' if (w < 68.0) {'
        + '   float bF = (1.0 - smoothstep(18.0, 68.0, w)) * 0.055;'
        + '   float bX = owRdNoise(vP.xz * 9.5 + vec2(0.18, 0.0)) - owRdNoise(vP.xz * 9.5 - vec2(0.18, 0.0));'
        + '   float bZ = owRdNoise(vP.xz * 9.5 + vec2(0.0, 0.18)) - owRdNoise(vP.xz * 9.5 - vec2(0.0, 0.18));'
        + '   N = normalize(N + vec3(bX, 0.0, bZ) * bF);'
        + ' }'
        + ' vec3 alb = owLin(clamp(srgbAlb, 0.0, 1.0));'
        + ' float inTun = step(3.5, mod(floor(vMeta.z + 0.5), 8.0));'
        + ' float sty = floor(vMeta.x + 0.5);'
        + ' float isPaved = step(sty, 6.5) + step(8.5, sty) * (1.0 - step(9.5, sty) * step(sty, 10.5));'
        + ' float nEff = max(regen, uNassG) * (1.0 - inTun);'
        + ' float pf = 0.0; float mk = 0.0;'
        + ' if (nEff > 0.02 && isPaved > 0.5) {'
        + '   float rutWear = exp(-pow((abs(vUv.x) - 0.45) * 4.5, 2.0));'
        + '   vec4 r1 = uRauschAn > 0.5 ? texture2D(uRausch, vP.xz * 0.0125) : vec4(0.55);'
        + '   vec4 r2 = uRauschAn > 0.5 ? texture2D(uRausch, vP.xz * 0.068 + 0.23) : vec4(0.5);'
        + '   float pfRaw = r1.b * 0.62 + r1.g * 0.24 + r2.r * 0.14 - rutWear * 0.12;'
        + '   pf = smoothstep(0.45, 0.66, pfRaw) * nEff;'
        + '   alb *= mix(1.0, 0.48, nEff) * (1.0 - 0.18 * pf);'
        + '   rough = mix(mix(rough, rough * 0.44, nEff), 0.032, pf);'
        + '   f0 = mix(f0, mix(0.034, 0.052, pf), nEff);'
        + '   mk = nEff * (0.44 + 0.52 * pf);'
        + '   if (pf > 0.06 && w < 45.0) {'
        + '     float rFade = (1.0 - smoothstep(14.0, 45.0, w)) * pf * smoothstep(0.15, 0.65, nEff);'
        + '     vec2 rr = owRegenRinge(vP.xz, uZeitG) * (0.12 * rFade);'
        + '     N = normalize(N + vec3(rr.x, 0.0, rr.y));'
        + '   }'
        + ' } else {'
        + '   alb *= (1.0 - nEff * 0.30);'
        + '   rough = mix(rough, max(0.10, rough * 0.44), nEff * 0.72);'
        + ' }'
        + ' float ra = clamp(sqrt(rough * rough + min(w * 0.00025, 0.06)), 0.032, 1.0);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
        + ' float ao = mix(1.0, 0.55, inTun), so = k.r * (1.0 - inTun * 0.92) * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nq = nah2(vP.xz);'
        + (leicht
          ? ' if (nq < nR) autos(vP, ao, so); vec3 lDif = vec3(0.0), lSpe = vec3(0.0);'
          : ' if (nq < nR) { ao *= unterAuto(vP); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); }'
            + ' if (so > 0.001 && w < 220.0) so *= 1.0 - fernSchatten(vP, N) * 0.86;'
            + ' lDif = vec3(0.0); lSpe = vec3(0.0); if (nq < 175.0) lampen(vP, N, V, nv, ra, f0);')
        // Exakt 24.0-m-Periode synchron zu den realen Tunnel-Deckenleuchten (alle 24 m!)
        + ' float tunPool = pow(0.5 + 0.5 * cos(vUv.y * 0.26179939), 1.65);'
        + ' vec3 tunGlow = vec3(0.42, 0.31, 0.17) * inTun * (0.28 + 0.92 * tunPool);'
        + ' vec3 di = alb * (sonF * (nl * so) + himF * ((0.46 + 0.54 * N.y) * k.g * ao) + tunGlow + lDif * 0.52);'
        + ' float F = fres(f0, nv, ra);'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' vec3 skyRef = owRoadEnv(Q, ra);'
        + ' vec3 sp = skyRef * (F * k.g * ao * (1.0 - inTun * 0.72) * (1.0 - 0.30 * ra) * (1.0 + 0.42 * pf)) + lSpe + vec3(0.14, 0.10, 0.05) * (inTun * tunPool * F * 0.8);'
        + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 36.0) * fres(f0, max(dot(H, V), 0.0), 0.0)); }'
        + ' float outA = (uMaske > 0.5) ? (1.0 - clamp(mk, 0.0, 1.0)) : alphaOut;'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp, -V, w)), outA); }';

      const p = vfOwLinkProg(gl, vs, fs, 'OW-Road-U3-Shader');
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'regen', 'uMaske', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr',
        'sch2', 'schM2', 'schatt2', 'schK2',
        'sbTx', 'sbB', 'sbF', 'sbAn', 'nX', 'nZ', 'nR', 'au', 'auY', 'auN', 'auM', 'lp', 'lf', 'lr', 'lN', 'lGl',
        'uRausch', 'uRauschAn', 'umwU', 'umwAn', 'umwHdr',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
        'uAsphalt', 'uCobble', 'uGravel', 'uClay', 'uSand',
      ]);
      return {
        p, u, qual: !!qual, u3: true, u3S: S, hasCsm, hasSand,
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
      + (hasSand ? 'uniform sampler2D uSand;' : '')
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir; uniform float regen;'
      + roadMarkingGlsl
      + 'void main(){'
      + ' vec3 alb; float rough; float f0; float alphaOut; float microBump;'
      + ' owRoadSurface(vP, vUv, vMeta, uAsphalt, uCobble, uGravel, uClay' + (hasSand ? ', uSand' : '') + ', alb, rough, f0, alphaOut, microBump);'
      + ' if (alphaOut < 0.04) discard;'
      + ' float inTun = step(3.5, mod(floor(vMeta.z + 0.5), 8.0));'
      + ' vec3 N = normalize(vN); vec3 L = normalize(uSunDir); vec3 V = normalize(vView.xyz); vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0) * (1.0 - inTun * 0.90);'
      + ' float tunPool = pow(0.5 + 0.5 * cos(vUv.y * 0.26179939), 1.65);'
      + ' vec3 tunGlow = vec3(0.55, 0.42, 0.24) * inTun * (0.28 + 0.85 * tunPool);'
      + ' vec3 col = alb * (1.0 - regen * (1.0 - inTun) * 0.25) * (nebel * (0.44 * (1.0 - inTun * 0.6)) + sonne * (ndl * 0.82 + 0.12 * (1.0 - inTun)) + tunGlow);'
      + ' col += sonne * pow(max(dot(N, H), 0.0), 36.0) * ((1.0 - rough) * 0.42 + regen * 0.35) * (1.0 - inTun * 0.85);'
      + ' float f = ' + nebelExprV + ';'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), alphaOut); }';

    const p = vfOwLinkProg(gl, vs, fs, 'OW-Road-Shader');
    const u = vfOwCollectUniforms(gl, p, [
      'm', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir', 'regen',
      'uAsphalt', 'uCobble', 'uGravel', 'uClay', 'uSand',
    ]);
    return {
      p, u, qual: !!qual, u3: false, u3S: 0, hasCsm: false, hasSand,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      auv: gl.getAttribLocation(p, 'uv'),
      ameta: gl.getAttribLocation(p, 'meta'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- 4D. Einheitlicher PBR + Atlas + Cycles-Normal/ORM + Emissive Shader (Lazy-Scenery, Infrastruktur, Steinscheunen & Props!) ----
  // Vertex-Layout (11 Floats = 44 Byte): [wx, wy, wz, nx, ny, nz, u, v, r, g, b]
  //   u >= 0: Textur aus costa_corsa_atlas.webp / scheune_albedo.webp / signs * rgb; wenn uPbrAn > 0.5: echte Cycles Normal + ORM Maps!
  //   u <  0: untexturierter PBR-Vertex-Farbwert rgb mit gloss = clamp(-u,0,1), ao = clamp(v,0.2,1.0),
  //           und falls v > 1.5: Emissive-Leuchten (Tunnel-LEDs, Strassenlaternen, beleuchtete Fenster, Bojen!)
  function vfOwSzeneProg(gl) {
    const useU3 = vfOwU3Aktiv(gl);
    const maxUnits = (gl && typeof gl.getParameter === 'function') ? (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) || 8) : 16;
    const hasCsm = maxUnits >= 9;
    const hasDeriv = !!(gl && (typeof vfGlIst2 === 'function' && vfGlIst2(gl) || (typeof gl.getExtension === 'function' && gl.getExtension('OES_standard_derivatives'))));

    const tbnGlsl = hasDeriv
      ? ('vec3 owPerturbN(vec3 N, vec3 pos, vec2 uv, vec3 mapN){'
        + ' vec3 dp1 = dFdx(pos); vec3 dp2 = dFdy(pos);'
        + ' vec2 duv1 = dFdx(uv); vec2 duv2 = dFdy(uv);'
        + ' vec3 dp2perp = cross(dp2, N); vec3 dp1perp = cross(N, dp1);'
        + ' vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;'
        + ' vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;'
        + ' float invMax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);'
        + ' return normalize(T * (mapN.x * invMax) + B * (mapN.y * invMax) + N * mapN.z); }')
      : 'vec3 owPerturbN(vec3 N, vec3 pos, vec2 uv, vec3 mapN){ return N; }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Fern = (!leicht && hasCsm && typeof vfU3FernSchattenGlsl === 'function') ? vfU3FernSchattenGlsl(gl) : 'float fernSchatten(vec3 p, vec3 N){ return 0.0; }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec3 c; uniform mat4 m; uniform mat4 uModel;'
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC;'
        + 'void main(){ vec4 wp = uModel * vec4(p, 1.0); gl_Position = m * wp; vP = wp.xyz; vN = normalize(mat3(uModel) * n); vUv = uv; vC = c; }';
      const fs = (hasDeriv ? '#extension GL_OES_standard_derivatives : enable\n' : '')
        + (lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '')
        + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC;'
        + 'uniform vec3 auge; uniform float uNacht; uniform float uPbrAn; uniform sampler2D uAtlas; uniform sampler2D uNrmTex; uniform sampler2D uOrmTex; uniform samplerCube umwU; uniform float umwAn; uniform float umwHdr;'
        + vfU3Glsl(gl) + u3Karte + u3Fern + u3Glanz + tbnGlsl
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'float sHash(vec3 q){ return fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }'
        + 'vec3 szEnv(vec3 rf, float ra){'
        + ' vec3 fb = mix(horF * 0.92, himF * 1.22, clamp(rf.y * 1.5, 0.0, 1.0));'
        + ' if (umwAn < 0.5) return fb;'
        + ' float lv = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(max(ra * ra * 280.0, 1.0)), 0.0, 6.0);'
        + ' vec3 raw = ' + (lod ? 'textureCubeLodEXT(umwU, rf, lv).rgb' : 'textureCube(umwU, rf, lv).rgb') + ';'
        + ' vec3 c = umwHdr > 0.5 ? raw : vonBild(raw);'
        + ' return mix(fb, c, 0.84); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' vec3 baseSrgb = vC; float gloss = 0.22; float ao = 1.0; float emis = 0.0; float pbrRough = -1.0; float pbrMetal = 0.0;'
        + ' if (vUv.x >= 0.0) {'
        + '   vec4 tx = texture2D(uAtlas, vUv);'
        + '   if (tx.a < 0.05) discard;'
        + '   baseSrgb = tx.rgb * vC;'
        + '   if (uPbrAn > 0.5) {'
        + '     vec3 orm = texture2D(uOrmTex, vUv).rgb;'
        + '     ao = clamp(orm.r, 0.20, 1.0);'
        + '     pbrRough = clamp(orm.g, 0.08, 0.96);'
        + '     pbrMetal = clamp(orm.b, 0.0, 1.0);'
        + '     gloss = clamp(1.0 - pbrRough, 0.04, 0.94);'
        + '     if (w < 220.0) {'
        + '       vec3 mapN = texture2D(uNrmTex, vUv).rgb * 2.0 - 1.0;'
        + '       N = owPerturbN(N, vP, vUv, mapN);'
        + '     }'
        + '   } else {'
        + '     gloss = (tx.a > 0.98) ? 0.22 : clamp(tx.a, 0.12, 0.90);'
        + '   }'
        + '   if (vUv.y > 1.5) { emis = vUv.y - 1.5; }'
        + ' } else {'
        + '   gloss = clamp(-vUv.x, 0.0, 1.0);'
        + '   if (vUv.y > 1.5) { emis = vUv.y - 1.5; ao = 1.0; }'
        + '   else { ao = clamp(vUv.y, 0.2, 1.0); }'
        + '   float micro = (sHash(floor(vP * 3.2)) - 0.5) * (0.06 * (1.0 - gloss * 0.65));'
        + '   baseSrgb = clamp(vC * (1.0 + micro), 0.0, 1.0);'
        + ' }'
        + ' vec3 al = owLin(clamp(baseSrgb, 0.0, 1.0));'
        // Gloss-maskiertes dFdx/dFdy Mauerwerk-/Putz-/Dachziegel-Relief (nur wenn keine echte Normalmap aktiv!)
        + ((leicht || !hasDeriv) ? '' : ' if (uPbrAn < 0.5 && vUv.x >= 0.0 && gloss < 0.65 && w < 140.0) {'
          + ' float lumM = dot(baseSrgb, vec3(0.299, 0.587, 0.114));'
          + ' vec3 dpx = dFdx(vP), dpy = dFdy(vP); float dlx = dFdx(lumM), dly = dFdy(lumM);'
          + ' vec3 r1m = cross(dpy, N), r2m = cross(N, dpx); float detM = dot(dpx, r1m);'
          + ' if (abs(detM) > 1e-6) {'
          + '   vec3 gM = clamp((r1m * dlx + r2m * dly) / detM, vec3(-1.4), vec3(1.4));'
          + '   N = normalize(N - gM * ((1.0 - smoothstep(40.0, 140.0, w)) * (1.0 - gloss) * 0.42));'
          + ' } }')
        + ' float wetS = clamp(uNassG * (0.35 + 0.65 * max(N.y, 0.0)), 0.0, 1.0);'
        + ' al *= (1.0 - wetS * 0.24 * (1.0 - gloss * 0.7));'
        + ' float baseRa = (pbrRough >= 0.0) ? pbrRough : (0.86 - gloss * 0.68);'
        + ' float ra = clamp(mix(baseRa, min(baseRa, 0.16), wetS), 0.06, 0.95);'
        + ' float f0 = (pbrRough >= 0.0) ? mix(0.04, 0.80, pbrMetal) : mix(0.036, 0.22, gloss * gloss);'
        + ' vec3 diffAl = al * (1.0 - pbrMetal * 0.85);'
        + ' vec3 specTint = mix(vec3(1.0), al * 0.85 + vec3(0.15), pbrMetal);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + (leicht ? '' : ' if (so > 0.001 && w < 220.0) so *= 1.0 - fernSchatten(vP, N) * 0.78;')
        + ' float nl = max(dot(N, SONNE), 0.0), nv = max(dot(N, V), 0.03);'
        + ' float ob = 0.5 + 0.5 * N.y;'
        + ' vec3 di = diffAl * ao * (sonF * (nl * so) + himF * ((0.42 + 0.58 * ob) * k.g) + vec3(0.038, 0.032, 0.024) * (sonF.g * (1.0 - ob)));'
        + ' float F = fres(f0, nv, ra);'
        + ' vec3 Q = reflect(-V, N);'
        + ' vec3 skyR = szEnv(Q, ra);'
        + ' vec3 sp = skyR * specTint * (F * k.g * ao * (1.0 - 0.40 * ra) * (1.0 + gloss * 0.65 + wetS * 0.35 + pbrMetal * 0.55));'
        + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); sp += sonF * specTint * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 34.0) * fres(f0, max(dot(H, V), 0.0), 0.0)); }'
        + ' float nightBoost = mix(1.35, 3.80, clamp(uNacht, 0.0, 1.0));'
        + ' vec3 em = owLin(clamp(vC, 0.0, 1.0)) * (emis * 2.4 * nightBoost);'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F * (1.0 - pbrMetal * 0.4)) + sp + em, -V, w)), 1.0); }';

      const p = vfOwLinkProg(gl, vs, fs, 'OW-Szene-U3-Shader');
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'uModel', 'auge', 'uNacht', 'uPbrAn', 'uAtlas', 'uNrmTex', 'uOrmTex', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'umwU', 'umwAn', 'umwHdr', 'sch2', 'schM2', 'schatt2', 'schK2',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S, hasCsm,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        auv: gl.getAttribLocation(p, 'uv'),
        ac: gl.getAttribLocation(p, 'c'),
        pv: new Float32Array(16),
      };
    }

    // VR / Nicht-U3 Fallback (ebenfalls mit Cycles Normal + ORM fuer Steinscheunen!)
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec3 c;'
      + 'uniform mat4 m; uniform mat4 uModel; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC; varying vec4 vView; varying float vsd;'
      + 'void main(){ vec4 wp = uModel * vec4(p, 1.0); gl_Position = m * wp; vP = wp.xyz; vN = normalize(mat3(uModel) * n); vUv = uv; vC = c; vView = vec4(aug - wp.xyz, gl_Position.w);'
      + ' vec2 dd = wp.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = (hasDeriv ? '#extension GL_OES_standard_derivatives : enable\n' : '')
      + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vC; varying vec4 vView; varying float vsd;'
      + 'uniform sampler2D uAtlas; uniform sampler2D uNrmTex; uniform sampler2D uOrmTex; uniform float uPbrAn; uniform float uNacht; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + tbnGlsl
      + 'void main(){'
      + ' vec3 N = normalize(vN);'
      + ' vec3 baseC = vC; float gloss = 0.22; float ao = 1.0; float emis = 0.0; float met = 0.0;'
      + ' if (vUv.x >= 0.0) {'
      + '   vec4 tx = texture2D(uAtlas, vUv); if (tx.a < 0.05) discard; baseC = tx.rgb * vC;'
      + '   if (uPbrAn > 0.5) {'
      + '     vec3 orm = texture2D(uOrmTex, vUv).rgb;'
      + '     ao = clamp(orm.r, 0.20, 1.0); gloss = clamp(1.0 - orm.g, 0.04, 0.94); met = clamp(orm.b, 0.0, 1.0);'
      + '     N = owPerturbN(N, vP, vUv, texture2D(uNrmTex, vUv).rgb * 2.0 - 1.0);'
      + '   } else { gloss = (tx.a > 0.98) ? 0.22 : clamp(tx.a, 0.12, 0.90); }'
      + '   if (vUv.y > 1.5) emis = vUv.y - 1.5;'
      + ' } else { gloss = clamp(-vUv.x, 0.0, 1.0); if (vUv.y > 1.5) { emis = vUv.y - 1.5; ao = 1.0; } else { ao = clamp(vUv.y, 0.2, 1.0); } }'
      + ' vec3 V = normalize(vView.xyz); vec3 L = normalize(uSunDir); vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' vec3 hemi = mix(vec3(0.32, 0.29, 0.24), mix(nebel, vec3(0.74, 0.86, 1.0), 0.5) * 0.94, 0.5 + 0.5 * N.y);'
      + ' vec3 col = baseC * (1.0 - met * 0.65) * ao * (hemi * 0.50 + sonne * (ndl * 0.84 + 0.08));'
      + ' col += mix(sonne, baseC, met) * pow(max(dot(N, H), 0.0), 12.0 + gloss * 72.0) * (0.05 + gloss * gloss * 0.52 + met * 0.35) * (0.3 + 0.7 * ndl);'
      + ' col += vC * (emis * mix(1.2, 2.8, clamp(uNacht, 0.0, 1.0)));'
      + ' float f = ' + nebelExprV + '; gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';

    const p = vfOwLinkProg(gl, vs, fs, 'OW-Szene-Shader');
    const u = vfOwCollectUniforms(gl, p, ['m', 'uModel', 'aug', 'uNacht', 'uPbrAn', 'uAtlas', 'uNrmTex', 'uOrmTex', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return {
      p, u, u3: false, u3S: 0, hasCsm: false,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      auv: gl.getAttribLocation(p, 'uv'),
      ac: gl.getAttribLocation(p, 'c'),
      pv: new Float32Array(16),
    };
  }

  // ---- 4E. Instanzierter 5-Arten Mittelmeer-Wald-Shader (sanftes Windwiegen + Bayer-Distanz-Fade statt -14-m-Einsinken!) ----
  // Per-Vertex (10 Floats = 40 Byte): p(3), n(3), c(3), sw(1: Windfaktor 0=Stamm, 1=Krone)
  // Per-Instanz (8 Floats = 32 Byte): iPos(wx, wy, wz, scale), iMeta(cosYaw, sinYaw, tint, 0)
  function vfOwTreeProg(gl, instanced) {
    const useU3 = vfOwU3Aktiv(gl);
    const bayerGlsl = 'float owTrBayer(vec2 q){'
      + ' vec2 f = mod(floor(q), 4.0);'
      + ' float a = mod(f.x, 2.0) * 2.0 + mod(f.y, 2.0);'
      + ' float b = floor(f.x * 0.5) * 2.0 + floor(f.y * 0.5);'
      + ' float i0 = (a < 0.5) ? 0.0 : (a < 1.5) ? 2.0 : (a < 2.5) ? 3.0 : 1.0;'
      + ' float i1 = (b < 0.5) ? 0.0 : (b < 1.5) ? 2.0 : (b < 2.5) ? 3.0 : 1.0;'
      + ' return (i0 * 4.0 + i1 + 0.5) * 0.0625; }';

    const vs = 'precision highp float;'
      + 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute float sw;'
      + (instanced ? 'attribute vec4 iPos; attribute vec4 iMeta;' : 'uniform vec4 uInstPos; uniform vec4 uInstMeta;')
      + 'uniform mat4 m; uniform vec3 auge; uniform float uZeitV; uniform float uWindV; uniform vec2 uFade;'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vSw; varying float vFade;'
      + 'void main(){'
      + (instanced ? ' vec4 ip = iPos; vec4 im = iMeta;' : ' vec4 ip = uInstPos; vec4 im = uInstMeta;')
      + ' float d = length(ip.xz - auge.xz);'
      + ' float fade = 1.0 - smoothstep(uFade.x, uFade.y, d);'
      + ' float sc = ip.w * (0.86 + 0.14 * fade);'
      + ' float cy = im.x, sy = im.y;'
      + ' vec3 lp = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) * sc;'
      + ' vec3 ln = vec3(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);'
      + ' vec3 wp = ip.xyz + lp;'
      + ' float ph = uZeitV * (1.25 + 0.35 * uWindV) + ip.x * 0.045 + ip.z * 0.038;'
      + ' float sway = (sin(ph) + 0.35 * sin(ph * 2.13)) * sw * 0.34 * max(uWindV, 0.5) * fade * ip.w;'
      + ' wp.x += sway; wp.z += sway * 0.58;'
      + ' gl_Position = m * vec4(wp, 1.0);'
      + ' vP = wp; vN = ln; vC = c * im.z; vSw = sw; vFade = fade;'
      + ' }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vSw; varying float vFade; uniform vec3 auge;'
        + vfU3Glsl(gl) + bayerGlsl
        + 'vec3 owLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'void main(){'
        + ' if (vFade <= 0.01 || (vFade < 0.995 && owTrBayer(gl_FragCoord.xy) > vFade)) discard;'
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

      const p = vfOwLinkProg(gl, vs, fs, 'OW-Tree-U3-Shader');
      const u = vfOwCollectUniforms(gl, p, [
        'm', 'auge', 'uZeitV', 'uWindV', 'uFade', 'uInstPos', 'uInstMeta',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S, instanced: !!instanced,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        ac: gl.getAttribLocation(p, 'c'),
        asw: gl.getAttribLocation(p, 'sw'),
        aiPos: instanced ? gl.getAttribLocation(p, 'iPos') : -1,
        aiMeta: instanced ? gl.getAttribLocation(p, 'iMeta') : -1,
        pv: new Float32Array(16),
      };
    }

    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((length(auge - vP) - 380.0) / 4200.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'length(auge - vP)');
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying float vSw; varying float vFade;'
      + 'uniform vec3 auge; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + bayerGlsl
      + 'void main(){'
      + ' if (vFade <= 0.01 || (vFade < 0.995 && owTrBayer(gl_FragCoord.xy) > vFade)) discard;'
      + ' vec3 N = normalize(vN); vec3 L = normalize(uSunDir);'
      + ' float nl = clamp((dot(N, L) + 0.25) / 1.25, 0.0, 1.0);'
      + ' vec3 hemi = mix(vec3(0.24, 0.26, 0.18), nebel * 0.92, 0.5 + 0.5 * N.y);'
      + ' vec3 col = vC * (hemi * 0.52 + sonne * (nl * 0.88));'
      + ' float f = ' + nebelExprV + ';'
      + ' gl_FragColor = vec4(mix(col, nebel, f), 1.0); }';

    const p = vfOwLinkProg(gl, vs, fs, 'OW-Tree-Shader');
    const u = vfOwCollectUniforms(gl, p, ['m', 'auge', 'uZeitV', 'uWindV', 'uFade', 'uInstPos', 'uInstMeta', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return {
      p, u, u3: false, u3S: 0, instanced: !!instanced,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      asw: gl.getAttribLocation(p, 'sw'),
      aiPos: instanced ? gl.getAttribLocation(p, 'iPos') : -1,
      aiMeta: instanced ? gl.getAttribLocation(p, 'iMeta') : -1,
      pv: new Float32Array(16),
    };
  }

  // ---- 4F. Rotierender volumetrischer Leuchtturm-Lichtkegel (Isola del Faro, weiches Fresnel + Axial-Fade) ----
  function vfOwBeamProg(gl) {
    const vs = 'precision highp float;'
      + 'attribute vec3 p; attribute vec3 n; attribute float ax;'
      + 'uniform mat4 m; uniform vec3 uOrigin; uniform float uAng;'
      + 'varying vec3 vP; varying vec3 vN; varying float vAx;'
      + 'void main(){'
      + ' float ca = cos(uAng), sa = sin(uAng);'
      + ' vec3 rp = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);'
      + ' vec3 rn = vec3(n.x * ca - n.z * sa, n.y, n.x * sa + n.z * ca);'
      + ' vec3 wp = uOrigin + rp;'
      + ' gl_Position = m * vec4(wp, 1.0);'
      + ' vP = wp; vN = rn; vAx = ax; }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying float vAx;'
      + 'uniform vec3 uAuge; uniform float uAlpha;'
      + 'void main(){'
      + ' vec3 V = normalize(uAuge - vP);'
      + ' vec3 N = normalize(vN);'
      + ' float fres = pow(abs(dot(N, V)), 1.65);'
      + ' float axial = smoothstep(0.0, 0.08, vAx) * pow(1.0 - clamp(vAx, 0.0, 1.0), 1.85);'
      + ' float a = fres * axial * uAlpha;'
      + ' if (a < 0.004) discard;'
      + ' vec3 col = mix(vec3(1.0, 0.94, 0.72), vec3(0.95, 0.84, 0.56), vAx);'
      + ' gl_FragColor = vec4(col * (1.25 + 0.65 * (1.0 - vAx)), a); }';
    const p = vfOwLinkProg(gl, vs, fs, 'OW-Lighthouse-Beam-Shader');
    const u = vfOwCollectUniforms(gl, p, ['m', 'uOrigin', 'uAng', 'uAuge', 'uAlpha']);
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      aax: gl.getAttribLocation(p, 'ax'),
      pv: new Float32Array(16),
    };
  }

  // =========================================================================
  // 5. GEOMETRIE-GENERATOREN: 16x16 3-LOD TERRAIN, OZEAN, STRASSEN & WALD
  // =========================================================================

  // Gemeinsame Index-Puffer fuer (cells+1)x(cells+1) Chunk + 4x(cells+1) Anti-Naht-Schuerzen
  // (Standard 32x32 -> LOD1 32x32, LOD2 16x16, LOD3 8x8; Nahbereichs-Pool LOD0 64x64 = exakt 3.906 m 1:1!)
  function vfOwTerrainLodIboBauen(gl, cells, step) {
    const V = cells + 1;
    const baseN = V * V;
    const baseS = baseN + V;
    const baseW = baseS + V;
    const baseE = baseW + V;
    const idx = [];
    // Oberflaeche
    for (let j = 0; j < cells; j += step) {
      for (let i = 0; i < cells; i += step) {
        const a = j * V + i;
        const b = a + step;
        const c = (j + step) * V + i;
        const d = c + step;
        idx.push(a, c, b, b, c, d);
      }
    }
    // Nord-Schuerze (j=0)
    for (let i = 0; i < cells; i += step) {
      const t0 = i, t1 = i + step, b0 = baseN + i, b1 = baseN + i + step;
      idx.push(t0, t1, b0, t1, b1, b0);
    }
    // Sued-Schuerze (j=cells)
    for (let i = 0; i < cells; i += step) {
      const t0 = cells * V + i, t1 = cells * V + i + step, b0 = baseS + i, b1 = baseS + i + step;
      idx.push(t0, b0, t1, t1, b0, b1);
    }
    // West-Schuerze (i=0)
    for (let j = 0; j < cells; j += step) {
      const t0 = j * V, t1 = (j + step) * V, b0 = baseW + j, b1 = baseW + j + step;
      idx.push(t0, b0, t1, t1, b0, b1);
    }
    // Ost-Schuerze (i=cells)
    for (let j = 0; j < cells; j += step) {
      const t0 = j * V + cells, t1 = (j + step) * V + cells, b0 = baseE + j, b1 = baseE + j + step;
      idx.push(t0, t1, b0, t1, b1, b0);
    }
    const arr = new Uint16Array(idx);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return { ibo, count: arr.length };
  }

  // Fuellt ein (cells+1)x(cells+1) Terrain-Chunk-Gitter + 4 Schuerzen in vertsOut (56 Byte/Vertex)
  function vfOwTerrainGridFuellen(D, baseX, baseZ, cells, vertsOut) {
    const chunkM = VF_OW_SIZE_M / VF_OW_TERR_CHUNKS; // 250 m
    const cellM = chunkM / cells;
    const V = cells + 1;
    const s = VF_OW_MASSSTAB;
    const G = D.G, invStep = 1 / D.stepM, H = D.heightM, S = D.surface;
    const skirtDropW = 4.0 * s;
    const stride = 14;
    const maxG = G - 1.0001;
    let minY = Infinity, maxY = -Infinity;

    for (let j = 0; j <= cells; j++) {
      const mz = baseZ + j * cellM;
      const gzF = vfOwClamp((mz + VF_OW_HALF_M) * invStep, 0, maxG);
      const iz = gzF | 0, fz = gzF - iz, omfz = 1 - fz;
      const cz0 = Math.min(G - 1, Math.round(gzF));
      const row0 = iz * G, row1 = row0 + G;
      for (let i = 0; i <= cells; i++) {
        const mx = baseX + i * cellM;
        const gxF = vfOwClamp((mx + VF_OW_HALF_M) * invStep, 0, maxG);
        const ix = gxF | 0, fx = gxF - ix, omfx = 1 - fx;
        const h00 = H[row0 + ix], h10 = H[row0 + ix + 1];
        const h01 = H[row1 + ix], h11 = H[row1 + ix + 1];
        const yM = (h00 + (h10 - h00) * fx) * omfz + (h01 + (h11 - h01) * fx) * fz;
        if (yM < minY) minY = yM;
        if (yM > maxY) maxY = yM;

        const dhdx = ((h10 - h00) * omfz + (h11 - h01) * fz) * invStep;
        const dhdz = ((h01 - h00) * omfx + (h11 - h10) * fx) * invStep;
        const invL = 1 / Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);

        let wSand = 0, wClay = 0, wGravel = 0, wAsph = 0, wRock = 0, wForest = 0, wCobble = 0, wConcrete = 0;
        const cx0 = Math.min(G - 1, Math.round(gxF));
        for (let dz = -1; dz <= 1; dz++) {
          const rz = vfOwClamp(cz0 + dz, 0, G - 1) * G;
          for (let dx = -1; dx <= 1; dx++) {
            const wt = (dx === 0 && dz === 0) ? 2 : 1;
            const m = S[rz + vfOwClamp(cx0 + dx, 0, G - 1)];
            if (m === 0 || m === 4) wSand += wt;
            else if (m === 2) wForest += wt;
            else if (m === 3) wRock += wt;
            else if (m === 5) wClay += wt;
            else if (m === 6) { wClay += wt * 0.65; wForest += wt * 0.5; }
            else if (m === 7) wGravel += wt;
            else if (m === 8) wCobble += wt;
            else if (m === 9 || m === 10) wAsph += wt;
            else if (m === 11) wConcrete += wt;
          }
        }
        const invW = 0.1;
        const o = (j * V + i) * stride;
        vertsOut[o]     = mx * s;
        vertsOut[o + 1] = yM * s;
        vertsOut[o + 2] = mz * s;
        vertsOut[o + 3] = -dhdx * invL;
        vertsOut[o + 4] = invL;
        vertsOut[o + 5] = -dhdz * invL;
        vertsOut[o + 6] = (wCobble - wConcrete) * invW;
        vertsOut[o + 7] = wSand * invW;
        vertsOut[o + 8] = wClay * invW;
        vertsOut[o + 9] = wGravel * invW;
        vertsOut[o + 10] = wAsph * invW;
        vertsOut[o + 11] = wRock * invW;
        vertsOut[o + 12] = wForest * invW;
        vertsOut[o + 13] = vfOwClamp((yM - 20) / 220, 0, 1);
      }
    }

    const baseN = V * V, baseS = baseN + V, baseW = baseS + V, baseE = baseW + V;
    const copySkirt = (dstIdx, srcIdx) => {
      const doff = dstIdx * stride, soff = srcIdx * stride;
      for (let k = 0; k < stride; k++) vertsOut[doff + k] = vertsOut[soff + k];
      // Hang-adaptive Anti-Naht-Schuerze (6..16.5 m -> null Spalten an steilen LOD2/LOD3-Klippen!)
      const nyV = vfOwClamp(vertsOut[soff + 4], 0.25, 1.0);
      const dropW = vfOwClamp(6.0 + (1.0 - nyV) * 14.0, 6.0, 16.5) * s;
      vertsOut[doff + 1] -= dropW;
    };
    for (let i = 0; i <= cells; i++) {
      copySkirt(baseN + i, i);
      copySkirt(baseS + i, cells * V + i);
      copySkirt(baseW + i, i * V);
      copySkirt(baseE + i, i * V + cells);
    }
    return { minY, maxY };
  }

  function vfOwTerrainChunksBauen(gl, D) {
    const C = VF_OW_TERR_CHUNKS;
    const chunkM = VF_OW_SIZE_M / C; // 250 m
    const s = VF_OW_MASSSTAB;

    // Standard-Chunks 32x32 (1.221 Verts = ~13 MB ueber ganze Insel) + gemeinsamer 64x64 LOD0-IBO fuer Nahbereichs-Pool (<= 16 aktive Chunks = ~4 MB!)
    const lodIbos = [
      vfOwTerrainLodIboBauen(gl, 32, 1), // LOD1: 32x32 (7.81 m)
      vfOwTerrainLodIboBauen(gl, 32, 2), // LOD2: 16x16 (15.63 m)
      vfOwTerrainLodIboBauen(gl, 32, 4), // LOD3: 8x8   (31.25 m)
    ];
    const lod0Ibo64 = vfOwTerrainLodIboBauen(gl, 64, 1); // LOD0: 64x64 (3.906 m, exakt 1:1 zu terrain.bin!)

    const stride = 14; // 56 Byte je Vertex
    const vCount32 = 33 * 33 + 4 * 33; // 1.221 Verts
    const vertsTmp = new Float32Array(vCount32 * stride);
    const chunks = [];

    for (let cz = 0; cz < C; cz++) {
      for (let cx = 0; cx < C; cx++) {
        const baseX = -VF_OW_HALF_M + cx * chunkM;
        const baseZ = -VF_OW_HALF_M + cz * chunkM;
        const mm = vfOwTerrainGridFuellen(D, baseX, baseZ, 32, vertsTmp);
        // Tiefsee-Chunks vollstaendig unter dem Meeresspiegel ueberspringen (spart Drawcalls!)
        if (mm.maxY < -2.6) continue;

        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, vertsTmp, gl.STATIC_DRAW);
        const chunkIdx = chunks.length;
        // Nur Chunks nahe eines Tunnel-Portals (< 80 m) fuehren den 4-Portal-Shader-Cutout aus (98.5% schneller!)
        let hasTunCut = false;
        const tps = D.tunnelPortals || [];
        for (let pi = 0; pi < tps.length; pi++) {
          const pr = tps[pi];
          if (pr.mx >= baseX - 80 && pr.mx <= baseX + chunkM + 80 && pr.mz >= baseZ - 80 && pr.mz <= baseZ + chunkM + 80) {
            hasTunCut = true;
            break;
          }
        }
        chunks.push({
          vbo,
          baseX,
          baseZ,
          chunkIdx,
          hasTunCut,
          hiSlot: null,
          box: [
            baseX * s - 2, (mm.minY - 17.0) * s, baseZ * s - 2,
            (baseX + chunkM) * s + 2, (mm.maxY + 2.0) * s, (baseZ + chunkM) * s + 2,
          ],
        });
      }
    }
    return { chunks, lodIbos, lod0Ibo64 };
  }

  // Ozean-Ebene (-4500..+4500 m auf y=0, Landzellen > +0.9 m gecullt -> spart ~55% Overdraw!)
  function vfOwOceanBauen(gl, D) {
    const s = VF_OW_MASSSTAB;
    const coords = [];
    // Feinraster ueber der Insel (-2100..+2100 m in 56 Schritten fuer weichen Gerstner-Swell) + Horizont-Ring bis +-4500 m
    coords.push(-4500, -3100);
    for (let i = 0; i <= 56; i++) coords.push(-2100 + (i / 56) * 4200);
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
    const idxArr = [];
    for (let j = 0; j < M - 1; j++) {
      const z0 = coords[j], z1 = coords[j + 1];
      for (let i = 0; i < M - 1; i++) {
        const x0 = coords[i], x1 = coords[i + 1];
        if (D && D.heightM && x0 >= -1995 && x1 <= 1995 && z0 >= -1995 && z1 <= 1995) {
          const h00 = vfOwTerrainHeightM(D, x0, z0);
          const h10 = vfOwTerrainHeightM(D, x1, z0);
          const h01 = vfOwTerrainHeightM(D, x0, z1);
          const h11 = vfOwTerrainHeightM(D, x1, z1);
          const hC  = vfOwTerrainHeightM(D, (x0 + x1) * 0.5, (z0 + z1) * 0.5);
          if (h00 > 1.2 && h10 > 1.2 && h01 > 1.2 && h11 > 1.2 && hC > 1.2) continue;
        }
        const a = j * M + i, b = a + 1, c = a + M, d = c + 1;
        idxArr.push(a, c, b, b, c, d);
      }
    }
    const idx = new Uint16Array(idxArr);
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
  function vfOwPropQuadUv(bucket, a, b, c, d, u0, v0, u1, v1, tint) {
    // a=TL, b=TR, c=BR, d=BL; Normale = (d-a) x (c-a) = (-u) x (+r) = +f (lesbar von +f ohne Spiegelung!)
    const ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const r = tint ? tint[0] : 1, g = tint ? tint[1] : 1, bl = tint ? tint[2] : 1;
    const arr = bucket.verts;
    arr.push(
      a[0], a[1], a[2], nx, ny, nz, u0, v0, r, g, bl,
      d[0], d[1], d[2], nx, ny, nz, u0, v1, r, g, bl,
      c[0], c[1], c[2], nx, ny, nz, u1, v1, r, g, bl,
      a[0], a[1], a[2], nx, ny, nz, u0, v0, r, g, bl,
      c[0], c[1], c[2], nx, ny, nz, u1, v1, r, g, bl,
      b[0], b[1], b[2], nx, ny, nz, u1, v0, r, g, bl
    );
    const bx = bucket.box;
    for (let k = 0; k < 4; k++) {
      const q = k === 0 ? a : (k === 1 ? b : (k === 2 ? c : d));
      if (q[0] < bx[0]) bx[0] = q[0]; if (q[0] > bx[3]) bx[3] = q[0];
      if (q[1] < bx[1]) bx[1] = q[1]; if (q[1] > bx[4]) bx[4] = q[1];
      if (q[2] < bx[2]) bx[2] = q[2]; if (q[2] > bx[5]) bx[5] = q[2];
    }
  }

  // ---- Strassenbaender & 3D-Infrastruktur (4x4 Frustum-Kacheln!) ----
  function vfOwStrasseStyle(rd) {
    const mk = String(rd.markings || '').toLowerCase();
    const kd = String(rd.kind || '').toLowerCase();
    const sf = rd.surf | 0;
    if (mk === 'highway4' || kd === 'highway' || (rd.lanes | 0) >= 4) return 1;
    if (mk === 'runway') return 6;
    if (kd === 'runway' || sf === 11) return rd.bridge ? 9 : 11; // Beton-Rollweg ohne Startbahn-Pianotasten!
    if (rd.kerb || mk === 'kerb' || kd === 'circuit') return 5;
    if (kd === 'causeway' || mk === 'cobble' || kd === 'cobble' || sf === 8) return 4;
    if (mk === 'solid2' || kd === 'mountain' || kd === 'pass') return 3;
    if (mk === 'dashed2' || kd === 'coastal' || kd === 'country' || sf === 9 || sf === 10) return 2;
    if (sf === 4) return 10; // Warmer Kuesten-Sandweg statt roter MX-Ton!
    if (kd === 'gravel' || sf === 7) return 7;
    if (kd === 'dirt' || kd === 'mx' || kd === 'enduro' || sf === 5 || sf === 6) return 8;
    if (rd.bridge) return 9;
    return 2;
  }

  // Adaptives Resampling fuer Strassen, Bruecken & Barrieren (enge Kehren < 35 m mit 4.5 m Schritt)
  function vfOwResamplePts(pts, closed, maxSegM) {
    if (!Array.isArray(pts) || pts.length < 2) return [];
    const out = [];
    const lenPts = pts.length;
    const n = closed ? lenPts : lenPts - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % lenPts];
      if (!a || !b) continue;
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const len = Math.hypot(dx, dz);
      let segStep = maxSegM;
      if (len > 0.5 && lenPts >= 3) {
        const ux = dx / len, uz = dz / len;
        let maxAng = 0;
        if (closed || i > 0) {
          const p = pts[(i - 1 + lenPts) % lenPts];
          if (p) {
            const px = a[0] - p[0], pz = a[2] - p[2], pl = Math.hypot(px, pz);
            if (pl > 0.2) {
              const dot = vfOwClamp((px * ux + pz * uz) / pl, -1, 1);
              maxAng = Math.max(maxAng, Math.acos(dot));
            }
          }
        }
        if (closed || i + 2 < lenPts) {
          const q = pts[(i + 2) % lenPts];
          if (q) {
            const qx = q[0] - b[0], qz = q[2] - b[2], ql = Math.hypot(qx, qz);
            if (ql > 0.2) {
              const dot = vfOwClamp((ux * qx + uz * qz) / ql, -1, 1);
              maxAng = Math.max(maxAng, Math.acos(dot));
            }
          }
        }
        if (maxAng > 0.02 && (len / maxAng) < 35.0) {
          segStep = Math.min(maxSegM, 4.5);
        }
      }
      const steps = Math.max(1, Math.ceil(len / segStep));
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
      const last = pts[lenPts - 1];
      if (last) out.push([last[0], last[1], last[2]]);
    }
    return out;
  }

  // EINE gemeinsame Barrieren-Quelle (Jersey + Armco) fuer Optik (vfOwStrassenBauen) UND Kollision (vfOwKollisionIndexBauen)!
  // Eliminiert 100% der 73 unsichtbaren Phantom-Waende & 19 kreuzungsschneidenden Leitplanken!
  function vfOwBarrierenSegmenteBauen(D) {
    if (!D) return { jersey: [], armco: [], nearOtherRoad: () => false };
    if (D.barrierSegs) return D.barrierSegs;

    const rawRoads = Array.isArray(D.roads) ? D.roads : [];
    const otherRoadSegs = [];
    for (let r = 0; r < rawRoads.length; r++) {
      const rd = rawRoads[r];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      const hwR = ((Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 8.5) * 0.5) + 3.8;
      const nS = rd.closed ? rd.pts.length : rd.pts.length - 1;
      for (let i = 0; i < nS; i++) {
        const p0 = rd.pts[i], p1 = rd.pts[(i + 1) % rd.pts.length];
        if (!p0 || !p1) continue;
        otherRoadSegs.push({
          id: rd.id || r,
          ax: p0[0], ay: p0[1], az: p0[2],
          bx: p1[0], by: p1[1], bz: p1[2],
          minX: Math.min(p0[0], p1[0]) - hwR, maxX: Math.max(p0[0], p1[0]) + hwR,
          minZ: Math.min(p0[2], p1[2]) - hwR, maxZ: Math.max(p0[2], p1[2]) + hwR,
          r2: hwR * hwR,
        });
      }
    }

    const nearOtherRoad = (px, pz, py, selfId, extraPad) => {
      const ex = extraPad || 0;
      for (let k = 0; k < otherRoadSegs.length; k++) {
        const sg = otherRoadSegs[k];
        if (sg.id === selfId) continue;
        if (px < sg.minX - ex || px > sg.maxX + ex || pz < sg.minZ - ex || pz > sg.maxZ + ex) continue;
        const vx = sg.bx - sg.ax, vz = sg.bz - sg.az;
        const v2 = vx * vx + vz * vz;
        const t = v2 > 1e-4 ? vfOwClamp(((px - sg.ax) * vx + (pz - sg.az) * vz) / v2, 0, 1) : 0;
        const qx = sg.ax + vx * t, qz = sg.az + vz * t;
        const dx = px - qx, dz = pz - qz;
        const rad = ex > 0 ? (Math.sqrt(sg.r2) + ex) : 0;
        const r2 = ex > 0 ? (rad * rad) : sg.r2;
        if (dx * dx + dz * dz < r2) {
          const qy = sg.ay + (sg.by - sg.ay) * t;
          if (Math.abs(qy - py) < 3.6) return true;
        }
      }
      return false;
    };

    const tps = Array.isArray(D.tunnelPortals) ? D.tunnelPortals : [];
    const nearPortalM = (mx, my, mz) => {
      for (let pi = 0; pi < tps.length; pi++) {
        const pr = tps[pi];
        const dx = mx - pr.mx, dz = mz - pr.mz;
        if (dx * dx + dz * dz < 22.0 * 22.0 && Math.abs(my - pr.yM) < 6.0) return true;
      }
      return false;
    };

    const jersey = [];
    const armco = [];

    for (let r = 0; r < rawRoads.length; r++) {
      const rd = rawRoads[r];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      const kd = String(rd.kind || '').toLowerCase();
      if ((rd.surf | 0) === 5 || kd === 'mx') continue;
      const sty = vfOwStrasseStyle(rd);
      const isHw = (sty === 1);
      const isGuard = isHw || (kd !== 'causeway' && (sty === 3 || kd === 'touge' || kd === 'mountain'));
      if (!isGuard) continue;

      const closed = !!rd.closed;
      const hw = (Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 9.5) * 0.5;
      const pts = vfOwResamplePts(rd.pts, closed, 11);
      const nP = pts.length;
      if (nP < 2) continue;
      const selfId = rd.id || r;

      const nodes = new Array(nP);
      for (let i = 0; i < nP; i++) {
        const cur = pts[i];
        const prev = pts[i > 0 ? i - 1 : (closed ? nP - 1 : 0)];
        const next = pts[i < nP - 1 ? i + 1 : (closed ? 0 : nP - 1)];
        let tx = next[0] - prev[0], tz = next[2] - prev[2];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const rx = -tz, rz = tx;
        const lx = cur[0] - rx * hw, lz = cur[2] - rz * hw;
        const rxP = cur[0] + rx * hw, rzP = cur[2] + rz * hw;
        const tC = vfOwTerrainHeightM(D, cur[0], cur[2]);
        const tunHit = vfOwTunnelPruefen(D, cur[0], cur[2], tC, cur[1], true);
        const brHit = !tunHit ? vfOwBrueckePruefen(D, cur[0], cur[2], tC, cur[1]) : null;
        const inGal = !tunHit && !brHit && vfOwInGalerie(D, cur[0], cur[2]);
        let yL, yC, yR;
        if (brHit) {
          yL = yC = yR = brHit.zM + 0.05;
        } else if (tunHit) {
          yL = yC = yR = tunHit.zM + 0.05;
        } else {
          const yBaseC = Math.min(Math.max(tC, cur[1] - 0.15), tC + 0.35);
          const downFloor = Math.max(tC - 0.45, yBaseC - Math.min(0.45, hw * 0.16));
          const tL = vfOwTerrainHeightM(D, lx, lz);
          const tR = vfOwTerrainHeightM(D, rxP, rzP);
          yC = yBaseC + 0.08;
          yL = Math.max(tL, downFloor) + 0.08;
          yR = Math.max(tR, downFloor) + 0.08;
        }
        nodes[i] = {
          cx: cur[0], cy: yC, cz: cur[2],
          lx, ly: yL, lz,
          rx: rxP, ry: yR, rz: rzP,
          rxDir: rx, rzDir: rz,
          onBr: !!brHit, inTun: !!tunHit, inGal,
        };
      }

      const nSeg = closed ? nP : nP - 1;

      // A. Autostrada Mittel-Jersey-Barriere (mit Kontinuitaets-Markierung fuer geschlossene Endkappen)
      if (isHw) {
        const jFlags = new Uint8Array(nSeg);
        for (let i = 0; i < nSeg; i++) {
          const a = nodes[i], b = nodes[(i + 1) % nP];
          const midX = (a.cx + b.cx) * 0.5, midY = (a.cy + b.cy) * 0.5, midZ = (a.cz + b.cz) * 0.5;
          const segTun = a.inTun || b.inTun;
          const nearTun = segTun
            || nearPortalM(midX, midY, midZ) || nearPortalM(a.cx, a.cy, a.cz) || nearPortalM(b.cx, b.cy, b.cz)
            || (nodes[(i - 1 + nP) % nP] && nodes[(i - 1 + nP) % nP].inTun && (closed || i >= 1))
            || (nodes[(i + 2) % nP] && nodes[(i + 2) % nP].inTun && (closed || i + 2 < nP));
          if (nearTun) continue;
          if (!closed && (i <= 1 || i >= nSeg - 2)) continue;
          if (nearOtherRoad(midX, midZ, midY, selfId) || nearOtherRoad(a.cx, a.cz, a.cy, selfId) || nearOtherRoad(b.cx, b.cz, b.cy, selfId)) continue;
          jFlags[i] = 1;
        }
        for (let i = 0; i < nSeg; i++) {
          if (!jFlags[i]) continue;
          const a = nodes[i], b = nodes[(i + 1) % nP];
          const prevOn = i > 0 ? !!jFlags[i - 1] : (closed && !!jFlags[nSeg - 1]);
          const nextOn = i + 1 < nSeg ? !!jFlags[i + 1] : (closed && !!jFlags[0]);
          jersey.push({
            ax: a.cx, ay: a.cy, az: a.cz, aRx: a.rxDir, aRz: a.rzDir,
            bx: b.cx, by: b.cy, bz: b.cz, bRx: b.rxDir, bRz: b.rzDir,
            runStart: !prevOn,
            runEnd: !nextOn,
            segIdx: i,
          });
        }
      }

      // B. Aussen-Leitplanken (Autostrada + steile Abgruende auf Berg-/Touge-Strassen)
      for (let side = -1; side <= 1; side += 2) {
        const aFlags = new Uint8Array(nSeg);
        for (let i = 0; i < nSeg; i++) {
          const a = nodes[i], b = nodes[(i + 1) % nP];
          if (a.onBr || b.onBr || a.inTun || b.inTun || a.inGal || b.inGal) continue;
          const sxA = side < 0 ? a.lx : a.rx, szA = side < 0 ? a.lz : a.rz, syA = side < 0 ? a.ly : a.ry;
          const sxB = side < 0 ? b.lx : b.rx, szB = side < 0 ? b.lz : b.rz, syB = side < 0 ? b.ly : b.ry;
          const off = 0.25 * side;
          const ax = sxA + a.rxDir * off, az = szA + a.rzDir * off;
          const bx = sxB + b.rxDir * off, bz = szB + b.rzDir * off;
          const midX = (ax + bx) * 0.5, midY = (syA + syB) * 0.5, midZ = (az + bz) * 0.5;
          if (!isHw) {
            const probeX = midX + side * a.rxDir * 3.5;
            const probeZ = midZ + side * a.rzDir * 3.5;
            if (vfOwTerrainHeightM(D, probeX, probeZ) >= midY - 1.1) continue;
          }
          if (nearOtherRoad(midX, midZ, midY, selfId) || nearOtherRoad(ax, az, syA, selfId) || nearOtherRoad(bx, bz, syB, selfId)) continue;
          aFlags[i] = 1;
        }
        for (let i = 0; i < nSeg; i++) {
          if (!aFlags[i]) continue;
          const a = nodes[i], b = nodes[(i + 1) % nP];
          const sxA = side < 0 ? a.lx : a.rx, szA = side < 0 ? a.lz : a.rz, syA = side < 0 ? a.ly : a.ry;
          const sxB = side < 0 ? b.lx : b.rx, szB = side < 0 ? b.lz : b.rz, syB = side < 0 ? b.ly : b.ry;
          const off = 0.25 * side;
          const prevOn = i > 0 ? !!aFlags[i - 1] : (closed && !!aFlags[nSeg - 1]);
          const nextOn = i + 1 < nSeg ? !!aFlags[i + 1] : (closed && !!aFlags[0]);
          armco.push({
            side,
            ax: sxA + a.rxDir * off, ay: syA, az: szA + a.rzDir * off, aRx: a.rxDir, aRz: a.rzDir,
            bx: sxB + b.rxDir * off, by: syB, bz: szB + b.rzDir * off, bRx: b.rxDir, bRz: b.rzDir,
            runStart: !prevOn,
            runEnd: !nextOn,
            segIdx: i,
          });
        }
      }
    }

    D.barrierSegs = { jersey, armco, nearOtherRoad };
    return D.barrierSegs;
  }

  // Exportierte Strassenlaternen-Liste fuer 60k5-streckenlicht.js (Porto Corsa, Promenade, Hafen, Kuestenstrasse, Leuchtturm)
  function vfOwLampenListe() {
    const D = vfOwDaten;
    if (!D) return [];
    if (Array.isArray(D.lampenListe)) return D.lampenListe;
    const s = VF_OW_MASSSTAB;
    const out = [];
    const addLamp = (mx, yM, mz, col, radM, minSepM) => {
      const sep2 = (minSepM || 12) * (minSepM || 12);
      for (let i = 0; i < out.length; i++) {
        const dx = out[i].mx - mx, dz = out[i].mz - mz;
        if (dx * dx + dz * dz < sep2) return;
      }
      out.push({
        x: mx * s, y: yM * s, z: mz * s,
        mx, yM, mz,
        col: col || [1.0, 0.78, 0.44],
        rad: (radM || 24) * s,
        radM: radM || 24,
      });
    };

    // 1. Alle realen Strassenlaternen-Masten aus szene_index.json (59 Masten in Porto Corsa, Promenade, Piazza & Corniche!)
    const cyls = (D.szeneColliders && Array.isArray(D.szeneColliders.cyls)) ? D.szeneColliders.cyls : [];
    for (let i = 0; i < cyls.length; i++) {
      const c = cyls[i];
      if (!c || c.length < 6) continue;
      const r = +c[2], h = (+c[4]) - (+c[3]), mat = c[5] | 0;
      if (mat === 2 && r <= 0.34 && h >= 4.5 && h <= 10.5) {
        addLamp(+c[0], (+c[4]) - 0.15, +c[1], [1.0, 0.79, 0.45], 25, 11);
      }
    }

    // 2. Zusaetzliche goldene Hafen-, Promenaden- & Faro-Damm-Laternen entlang markanter Kuestenabschnitte
    const lampRoads = ['porto_harbor_mole', 'porto_piazza_rbt', 'porto_corso_w', 'porto_oldtown_cobble', 'faro_causeway', 'coastal_corniche'];
    const roads = Array.isArray(D.roads) ? D.roads : [];
    for (let r = 0; r < roads.length; r++) {
      const rd = roads[r];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      const id = String(rd.id || '');
      if (lampRoads.indexOf(id) < 0) continue;
      const isHarbor = id === 'porto_harbor_mole' || id === 'faro_causeway';
      const stepM = id === 'coastal_corniche' ? 56 : (isHarbor ? 28 : 34);
      const hw = ((Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 8.5) * 0.5) + 1.1;
      const pts = vfOwResamplePts(rd.pts, !!rd.closed, stepM);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
        const rx = -dz / l, rz = dx / l;
        const side = (i & 1) ? 1 : -1;
        const mx = a[0] + rx * side * hw, mz = a[2] + rz * side * hw;
        const yB = Math.max(vfOwTerrainHeightM(D, mx, mz), a[1]);
        addLamp(mx, yB + 6.4, mz, isHarbor ? [1.0, 0.84, 0.52] : [1.0, 0.76, 0.42], 24, 18);
      }
    }

    // 3. Leuchtturm-Kopf Isola del Faro (weiches goldenes Licht am Laternenhaus)
    let lhX = -478, lhY = 52.5, lhZ = 1593;
    for (let i = 0; i < cyls.length; i++) {
      const c = cyls[i];
      if (c && (+c[2]) >= 3.5 && ((+c[4]) - (+c[3])) >= 18) {
        lhX = +c[0]; lhY = (+c[4]) - 1.8; lhZ = +c[1];
        break;
      }
    }
    addLamp(lhX, lhY, lhZ, [1.0, 0.90, 0.62], 42, 6);

    D.lampenListe = out;
    return out;
  }

  // Rotierender 24-Segment Doppel-Lichtkegel fuer den Leuchtturm auf Isola del Faro (in vfOwMalenTrans!)
  function vfOwLeuchtturmStrahlBauen(gl, D) {
    const s = VF_OW_MASSSTAB;
    let lhX = -478, lhY = 52.5, lhZ = 1593;
    const cyls = (D && D.szeneColliders && Array.isArray(D.szeneColliders.cyls)) ? D.szeneColliders.cyls : [];
    for (let i = 0; i < cyls.length; i++) {
      const c = cyls[i];
      if (c && (+c[2]) >= 3.5 && ((+c[4]) - (+c[3])) >= 18) {
        lhX = +c[0]; lhY = (+c[4]) - 1.6; lhZ = +c[1];
        break;
      }
    }
    const seg = 24;
    const lenM = 185.0;
    const r0M = 0.55, r1M = 21.5;
    const pitchY = -7.8; // leicht zur Bucht geneigt
    const verts = [];
    const idx = [];

    for (let dir = -1; dir <= 1; dir += 2) {
      const baseV = (verts.length / 7) | 0;
      const rings = 4;
      for (let ri = 0; ri <= rings; ri++) {
        const t = ri / rings;
        const rad = (r0M + (r1M - r0M) * t) * s;
        const zOff = dir * (0.9 + t * lenM) * s;
        const yOff = t * pitchY * s;
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          verts.push(ca * rad, yOff + sa * rad, zOff, ca, sa, 0.0, t);
        }
      }
      for (let ri = 0; ri < rings; ri++) {
        const rA = baseV + ri * seg;
        const rB = rA + seg;
        for (let k = 0; k < seg; k++) {
          const kn = (k + 1) % seg;
          idx.push(rA + k, rB + k, rA + kn, rA + kn, rB + k, rB + kn);
        }
      }
    }

    const vArr = new Float32Array(verts);
    const iArr = new Uint16Array(idx);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vArr, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iArr, gl.STATIC_DRAW);
    return {
      vbo, ibo, idxCount: iArr.length,
      origin: [lhX * s, lhY * s, lhZ * s],
      vaoOwner: {},
    };
  }

  function vfOwStrassenBauen(gl, D) {
    const s = VF_OW_MASSSTAB;
    const B = VF_OW_ROAD_BUCKETS;
    const bucketM = VF_OW_SIZE_M / B;
    const hasSzene = !!(D.szeneTiles && D.szeneTiles.length > 0);
    const roadOpaqueBuckets = [];
    const roadAlphaBuckets = [];
    const infraBuckets = [];
    const signBuckets = [];
    for (let i = 0; i < B * B; i++) {
      roadOpaqueBuckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
      roadAlphaBuckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
      infraBuckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
      signBuckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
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

    const resamplePts = vfOwResamplePts;

    // Deterministischer hierarchischer Mikro-Lift (roundabout > highway > runway > boulevard > taxiway > city > touge > country > gravel > dirt/sand + eindeutiger Sub-Rang)
    // Eliminiert alle 33 koplanaren Kreuzungs-Z-Fights bei garantiert >= 1.2 mm Hoehenabstand!
    const tierForRoad = (rd, sty) => {
      const kd = String(rd.kind || '').toLowerCase();
      const id = String(rd.id || '').toLowerCase();
      if (kd === 'roundabout' || id.indexOf('rbt') >= 0) return 9;
      if (sty === 1) return 8;
      if (sty === 6) return 7;
      if (kd === 'boulevard' || sty === 5) return 6;
      if (sty === 11 || kd === 'coastal') return 5;
      if (kd === 'city' || kd === 'causeway' || sty === 4) return 4;
      if (sty === 3 || kd === 'touge' || kd === 'mountain') return 3;
      if (sty === 2 || sty === 9) return 2;
      if (sty === 7) return 1;
      return 0;
    };
    const tierBaseLift = [0.042, 0.052, 0.062, 0.072, 0.082, 0.092, 0.100, 0.108, 0.116, 0.126];

    // 1. Alle Strassenbaender aus roads.json nach Hierarchie-Lift sortiert (tiefste zuerst)
    const rawRoads = Array.isArray(D.roads) ? D.roads : [];
    const roads = [];
    const tierCount = new Int32Array(10);
    for (let i = 0; i < rawRoads.length; i++) {
      const rd = rawRoads[i];
      if (!rd || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      if ((rd.surf | 0) === 5 || String(rd.kind || '').toLowerCase() === 'mx') continue;
      const sty = vfOwStrasseStyle(rd);
      const tier = tierForRoad(rd, sty);
      const subRank = tierCount[tier]++;
      const baseLift = tierBaseLift[tier] + subRank * 0.0012;
      roads.push({ rd, sty, tier, baseLift, origIdx: i });
    }
    roads.sort((a, b) => (a.baseLift - b.baseLift) || (a.origIdx - b.origIdx));

    // Kollinearitaets-Check fuer offene Strassenenden (verhindert Felsluecke an Passo-Alto-M3-Einmuendung!)
    const endpointCollinear = (myIdx, ep, tx, tz) => {
      const r2Max = 14.0 * 14.0;
      for (let oi = 0; oi < roads.length; oi++) {
        if (oi === myIdx) continue;
        const oPts = roads[oi].rd.pts;
        const oLen = oPts.length;
        if (oLen < 2) continue;
        const oClosed = !!roads[oi].rd.closed;
        if (!oClosed) {
          const e0 = oPts[0], e1 = oPts[1];
          if (e0 && e1) {
            const dx = ep[0] - e0[0], dz = ep[2] - e0[2];
            if (dx * dx + dz * dz < r2Max) {
              const ox = e1[0] - e0[0], oz = e1[2] - e0[2], ol = Math.hypot(ox, oz) || 1;
              if (Math.abs((tx * ox + tz * oz) / ol) > 0.7) return true;
            }
          }
          const f0 = oPts[oLen - 1], f1 = oPts[oLen - 2];
          if (f0 && f1) {
            const dx = ep[0] - f0[0], dz = ep[2] - f0[2];
            if (dx * dx + dz * dz < r2Max) {
              const ox = f0[0] - f1[0], oz = f0[2] - f1[2], ol = Math.hypot(ox, oz) || 1;
              if (Math.abs((tx * ox + tz * oz) / ol) > 0.7) return true;
            }
          }
        }
      }
      return false;
    };

    const colConcrete = [0.70, 0.69, 0.66];
    const colConcreteDark = [0.52, 0.51, 0.49];
    const colSteel = [0.68, 0.71, 0.75];
    const colSteelHi = [0.80, 0.83, 0.86];
    const colSteelLo = [0.52, 0.55, 0.59];
    const colPost = [0.42, 0.45, 0.48];
    const colStoneWall = [0.76, 0.71, 0.61];
    const colStoneDark = [0.58, 0.53, 0.45];
    const colStoneCap = [0.85, 0.80, 0.70];

    const barrierData = vfOwBarrierenSegmenteBauen(D);
    const nearOtherRoad = barrierData.nearOtherRoad;

    const stoneWallRoads = { coastal_corniche: 1, passo_nw_belvedere: 1, vineyard_ridge: 1, bay_shore_road: 1, faro_island_loop: 1 };

    for (let r = 0; r < roads.length; r++) {
      const entry = roads[r];
      const rd = entry.rd;
      const closed = !!rd.closed;
      const widthM = Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 9.0;
      const hw = widthM * 0.5;
      const sty = entry.sty;
      const isPaved = sty !== 7 && sty !== 8 && sty !== 10;
      const baseLift = entry.baseLift;

      const pts = resamplePts(rd.pts, closed, 11);
      const nP = pts.length;
      if (nP < 2) continue;

      let noStartFade = false, noEndFade = false;
      if (!closed) {
        const sDx = pts[1][0] - pts[0][0], sDz = pts[1][2] - pts[0][2], sL = Math.hypot(sDx, sDz) || 1;
        noStartFade = endpointCollinear(r, pts[0], sDx / sL, sDz / sL);
        const eDx = pts[nP - 1][0] - pts[nP - 2][0], eDz = pts[nP - 1][2] - pts[nP - 2][2], eL = Math.hypot(eDx, eDz) || 1;
        noEndFade = endpointCollinear(r, pts[nP - 1], eDx / eL, eDz / eL);
      }

      let totalLenM = 0;
      for (let i = 1; i < nP; i++) totalLenM += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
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
        const rx = -tz, rz = tx;
        const lx = cur[0] - rx * hw, lz = cur[2] - rz * hw;
        const rxP = cur[0] + rx * hw, rzP = cur[2] + rz * hw;

        const tC = vfOwTerrainHeightM(D, cur[0], cur[2]);
        const tunHit = vfOwTunnelPruefen(D, cur[0], cur[2], tC, cur[1], true);
        const brHit = !tunHit ? vfOwBrueckePruefen(D, cur[0], cur[2], tC, cur[1]) : null;
        const onBr = !!brHit;
        const inTun = !!tunHit;
        const inGal = !inTun && !onBr && vfOwInGalerie(D, cur[0], cur[2]);

        let yL, yC, yR, endFade = 1.0;
        if (onBr) {
          const deckY = brHit.zM;
          yL = yC = yR = deckY + 0.05;
        } else if (inTun) {
          const tunY = tunHit.zM;
          yL = yC = yR = tunY + 0.05;
        } else {
          let endTuck = 0;
          if (!closed && totalLenM > 16) {
            const dStart = noStartFade ? 999 : sAcc;
            const dEnd = noEndFade ? 999 : (totalLenM - sAcc);
            const endD = Math.min(dStart, dEnd);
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
          // Strassenmitte eng ans Terrain binden (max. +0.35 m) & Hang-Kanten >= tL/tR halten -> null Schweben, null Einsinken!
          const yBaseC = Math.min(Math.max(tC, cur[1] - 0.15), tC + 0.35);
          yC = yBaseC + lift;
          const downFloor = Math.max(tC - 0.45, yBaseC - Math.min(0.45, hw * 0.16));
          yL = Math.max(tL, downFloor) + lift;
          yR = Math.max(tR, downFloor) + lift;
        }
        const bC = vfOwBodenIn(cur[0] * s, cur[2] * s, cur[1], vfOwColBodenTmp);
        nodes[i] = {
          cx: cur[0], cy: yC, cz: cur[2],
          lx, ly: yL, lz,
          rx: rxP, ry: yR, rz: rzP,
          nx: onBr ? brHit.nx : (inTun ? tunHit.nx : bC.nx),
          ny: onBr ? brHit.ny : (inTun ? tunHit.ny : bC.ny),
          nz: onBr ? brHit.nz : (inTun ? tunHit.nz : bC.nz),
          rxDir: rx, rzDir: rz,
          onBr,
          inTun,
          inGal,
          fade: endFade,
          sM: sAcc,
        };
      }

      const nSeg = closed ? nP : nP - 1;
      const doStoneWall = !!stoneWallRoads[String(rd.id || '')];
      const selfId = rd.id || entry.origIdx;
      for (let i = 0; i < nSeg; i++) {
        const a = nodes[i];
        const b = nodes[(i + 1) % nP];
        const bS = (i === nP - 1 && closed) ? (a.sM + Math.hypot(b.cx - a.cx, b.cz - a.cz)) : b.sM;
        const midX = (a.cx + b.cx) * 0.5, midZ = (a.cz + b.cz) * 0.5;
        const segBr = a.onBr || b.onBr;
        const segTun = a.inTun || b.inTun;
        const segGal = a.inGal || b.inGal;
        const segFlags = (rd.kerb ? 1 : 0) | (segBr ? 2 : 0) | (segTun ? 4 : 0);
        const segOpaque = isPaved && a.fade >= 0.99 && b.fade >= 0.99;
        const bk = getBucket(segOpaque ? roadOpaqueBuckets : roadAlphaBuckets, midX, midZ);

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

        // Solide gefaste Rand-Boeschung (adaptiv -0.36..-3.0 m) an offenen Asphaltstrassen -> null schwebende Kanten!
        if (isPaved && !segBr && !segTun && a.fade > 0.85 && b.fade > 0.85) {
          const bkSk = getBucket(roadOpaqueBuckets, midX, midZ);
          const dropL = vfOwClamp(Math.max(a.ly - vfOwTerrainHeightM(D, a.lx, a.lz), b.ly - vfOwTerrainHeightM(D, b.lx, b.lz)) + 0.32, 0.36, 3.0);
          const dropR = vfOwClamp(Math.max(a.ry - vfOwTerrainHeightM(D, a.rx, a.rz), b.ry - vfOwTerrainHeightM(D, b.rx, b.rz)) + 0.32, 0.36, 3.0);
          const outM = 0.46;
          const aLoX = (a.lx - a.rxDir * outM) * s, aLoZ = (a.lz - a.rzDir * outM) * s, aLoY = (a.ly - dropL) * s;
          const bLoX = (b.lx - b.rxDir * outM) * s, bLoZ = (b.lz - b.rzDir * outM) * s, bLoY = (b.ly - dropL) * s;
          pushRoadV(bkSk, aLoX, aLoY, aLoZ, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bkSk, a.lx * s, a.ly * s, a.lz * s, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bkSk, bLoX, bLoY, bLoZ, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bkSk, a.lx * s, a.ly * s, a.lz * s, a.nx, a.ny, a.nz, -1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bkSk, b.lx * s, b.ly * s, b.lz * s, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bkSk, bLoX, bLoY, bLoZ, b.nx, b.ny, b.nz, -1, bS,   sty, widthM, segFlags, 1);

          const aRoX = (a.rx + a.rxDir * outM) * s, aRoZ = (a.rz + a.rzDir * outM) * s, aRoY = (a.ry - dropR) * s;
          const bRoX = (b.rx + b.rxDir * outM) * s, bRoZ = (b.rz + b.rzDir * outM) * s, bRoY = (b.ry - dropR) * s;
          pushRoadV(bkSk, a.rx * s, a.ry * s, a.rz * s, a.nx, a.ny, a.nz, 1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bkSk, aRoX, aRoY, aRoZ, a.nx, a.ny, a.nz, 1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bkSk, b.rx * s, b.ry * s, b.rz * s, b.nx, b.ny, b.nz, 1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bkSk, aRoX, aRoY, aRoZ, a.nx, a.ny, a.nz, 1, a.sM, sty, widthM, segFlags, 1);
          pushRoadV(bkSk, bRoX, bRoY, bRoZ, b.nx, b.ny, b.nz, 1, bS,   sty, widthM, segFlags, 1);
          pushRoadV(bkSk, b.rx * s, b.ry * s, b.rz * s, b.nx, b.ny, b.nz, 1, bS,   sty, widthM, segFlags, 1);
        }

        // Mediterrane Trockenstein-Stuetzmauern (Muretti a Secco) an malerischen Berg-/Kuestenboeschungen!
        if (doStoneWall && !segBr && !segTun && !segGal) {
          const ibW = getBucket(infraBuckets, midX, midZ);
          for (let side = -1; side <= 1; side += 2) {
            const sxA = side < 0 ? a.lx : a.rx, szA = side < 0 ? a.lz : a.rz, syA = side < 0 ? a.ly : a.ry;
            const sxB = side < 0 ? b.lx : b.rx, szB = side < 0 ? b.lz : b.rz, syB = side < 0 ? b.ly : b.ry;
            const mxE = (sxA + sxB) * 0.5, myE = (syA + syB) * 0.5, mzE = (szA + szB) * 0.5;
            const prX = mxE + side * a.rxDir * 3.0, prZ = mzE + side * a.rzDir * 3.0;
            const prH = vfOwTerrainHeightM(D, prX, prZ);
            if (prH < myE + 1.05 || prH > myE + 7.5) continue;
            if (nearOtherRoad(mxE, mzE, myE, selfId, 1.5)) continue;
            const wIn = side * 0.45, wOut = side * 0.92, wTop = side * 0.58;
            const hWall = 1.18, hCap = 1.32;
            const tint = 0.93 + 0.14 * vfOwHash2(i * 11 + r, side + 3);
            const cW = [colStoneWall[0] * tint, colStoneWall[1] * tint, colStoneWall[2] * tint];
            const cC = [colStoneCap[0] * tint, colStoneCap[1] * tint, colStoneCap[2] * tint];
            const aB0 = [(sxA + a.rxDir * wIn) * s, (syA - 0.25) * s, (szA + a.rzDir * wIn) * s];
            const bB0 = [(sxB + b.rxDir * wIn) * s, (syB - 0.25) * s, (szB + b.rzDir * wIn) * s];
            const aT0 = [(sxA + a.rxDir * wTop) * s, (syA + hWall) * s, (szA + a.rzDir * wTop) * s];
            const bT0 = [(sxB + b.rxDir * wTop) * s, (syB + hWall) * s, (szB + b.rzDir * wTop) * s];
            const aT1 = [(sxA + a.rxDir * wOut) * s, (syA + hWall) * s, (szA + a.rzDir * wOut) * s];
            const bT1 = [(sxB + b.rxDir * wOut) * s, (syB + hWall) * s, (szB + b.rzDir * wOut) * s];
            const aC0 = [(sxA + a.rxDir * (wTop - side * 0.06)) * s, (syA + hCap) * s, (szA + a.rzDir * (wTop - side * 0.06)) * s];
            const bC0 = [(sxB + b.rxDir * (wTop - side * 0.06)) * s, (syB + hCap) * s, (szB + b.rzDir * (wTop - side * 0.06)) * s];
            const aC1 = [(sxA + a.rxDir * (wOut + side * 0.04)) * s, (syA + hCap) * s, (szA + a.rzDir * (wOut + side * 0.04)) * s];
            const bC1 = [(sxB + b.rxDir * (wOut + side * 0.04)) * s, (syB + hCap) * s, (szB + b.rzDir * (wOut + side * 0.04)) * s];
            if (side < 0) {
              vfOwPropQuad(ibW, aB0, bB0, bT0, aT0, cW, 0.14, 0.88);
              vfOwPropQuad(ibW, aT0, bT0, bC0, aC0, cC, 0.18, 0.96);
              vfOwPropQuad(ibW, aC0, bC0, bC1, aC1, cC, 0.16, 1.0);
            } else {
              vfOwPropQuad(ibW, bB0, aB0, aT0, bT0, cW, 0.14, 0.88);
              vfOwPropQuad(ibW, bT0, aT0, aC0, bC0, cC, 0.18, 0.96);
              vfOwPropQuad(ibW, aC1, bC1, bC0, aC0, cC, 0.16, 1.0);
            }
          }
        }
      }
    }

    // 1B. Einheitliche 3D Jersey-Barrieren (mit abgeschrägten Endkappen & Reflektoren) aus barrierData.jersey!
    const jSegs = barrierData.jersey;
    for (let ji = 0; ji < jSegs.length; ji++) {
      const sg = jSegs[ji];
      const midX = (sg.ax + sg.bx) * 0.5, midZ = (sg.az + sg.bz) * 0.5;
      const ib = getBucket(infraBuckets, midX, midZ);
      const bw = 0.30, mw = 0.17, tw = 0.11, mh = 0.28, bh = 0.86;
      const aBL = [(sg.ax - sg.aRx * bw) * s, (sg.ay - 0.06) * s, (sg.az - sg.aRz * bw) * s];
      const aBR = [(sg.ax + sg.aRx * bw) * s, (sg.ay - 0.06) * s, (sg.az + sg.aRz * bw) * s];
      const aML = [(sg.ax - sg.aRx * mw) * s, (sg.ay + mh) * s,   (sg.az - sg.aRz * mw) * s];
      const aMR = [(sg.ax + sg.aRx * mw) * s, (sg.ay + mh) * s,   (sg.az + sg.aRz * mw) * s];
      const aTL = [(sg.ax - sg.aRx * tw) * s, (sg.ay + bh) * s,   (sg.az - sg.aRz * tw) * s];
      const aTR = [(sg.ax + sg.aRx * tw) * s, (sg.ay + bh) * s,   (sg.az + sg.aRz * tw) * s];
      const bBL = [(sg.bx - sg.bRx * bw) * s, (sg.by - 0.06) * s, (sg.bz - sg.bRz * bw) * s];
      const bBR = [(sg.bx + sg.bRx * bw) * s, (sg.by - 0.06) * s, (sg.bz + sg.bRz * bw) * s];
      const bML = [(sg.bx - sg.bRx * mw) * s, (sg.by + mh) * s,   (sg.bz - sg.bRz * mw) * s];
      const bMR = [(sg.bx + sg.bRx * mw) * s, (sg.by + mh) * s,   (sg.bz + sg.bRz * mw) * s];
      const bTL = [(sg.bx - sg.bRx * tw) * s, (sg.by + bh) * s,   (sg.bz - sg.bRz * tw) * s];
      const bTR = [(sg.bx + sg.bRx * tw) * s, (sg.by + bh) * s,   (sg.bz + sg.bRz * tw) * s];
      // 2-stufiges New-Jersey-Profil (Fuss-Schraege + Steilflanke + Oberkante)
      vfOwPropQuad(ib, aBL, bBL, bML, aML, colConcreteDark, 0.12, 0.84);
      vfOwPropQuad(ib, aML, bML, bTL, aTL, colConcrete, 0.14, 0.92);
      vfOwPropQuad(ib, aTR, bTR, bMR, aMR, colConcrete, 0.14, 0.92);
      vfOwPropQuad(ib, aMR, bMR, bBR, aBR, colConcreteDark, 0.12, 0.84);
      vfOwPropQuad(ib, aTL, bTL, bTR, aTR, [0.80, 0.79, 0.76], 0.16, 1.0);
      // Geschlossene Endkappen an Unterbrechungen (z. B. vor Tunnelportalen & Kreuzungen!)
      if (sg.runStart) {
        vfOwPropQuad(ib, aBR, aBL, aML, aMR, colConcreteDark, 0.14, 0.86);
        vfOwPropQuad(ib, aMR, aML, aTL, aTR, colConcrete, 0.16, 0.94);
      }
      if (sg.runEnd) {
        vfOwPropQuad(ib, bBL, bBR, bMR, bML, colConcreteDark, 0.14, 0.86);
        vfOwPropQuad(ib, bML, bMR, bTR, bTL, colConcrete, 0.16, 0.94);
      }
      // Leitpfosten-Reflektor auf der Oberseite alle 2 Segmente
      if ((sg.segIdx & 1) === 0) {
        const rxC = midX * s, ryC = ((sg.ay + sg.by) * 0.5 + bh) * s, rzC = midZ * s;
        const dx = sg.bx - sg.ax, dz = sg.bz - sg.az, dl = Math.hypot(dx, dz) || 1;
        const tx = (dx / dl) * 0.12 * s, tz = (dz / dl) * 0.12 * s;
        const rwx = sg.aRx * 0.04 * s, rwz = sg.aRz * 0.04 * s;
        const hR = 0.09 * s;
        vfOwPropQuad(ib, [rxC - tx - rwx, ryC, rzC - tz - rwz], [rxC + tx - rwx, ryC, rzC + tz - rwz],
          [rxC + tx - rwx, ryC + hR, rzC + tz - rwz], [rxC - tx - rwx, ryC + hR, rzC - tz - rwz], [1.0, 0.72, 0.16], 0.85, 1.78);
        vfOwPropQuad(ib, [rxC + tx + rwx, ryC, rzC + tz + rwz], [rxC - tx + rwx, ryC, rzC - tz + rwz],
          [rxC - tx + rwx, ryC + hR, rzC - tz + rwz], [rxC + tx + rwx, ryC + hR, rzC + tz + rwz], [1.0, 0.72, 0.16], 0.85, 1.78);
      }
    }

    // 1C. Geschlossene 3D-Wellprofil-Armco-Stahlleitplanken (W-Profil + Endkappen + gefaste H-Pfosten!) aus barrierData.armco
    const aSegs = barrierData.armco;
    const wProf = [
      // [hoeheM, tiefeRichtungStrasseM] - echtes gewelltes W-Profil (6 Profilpunkte)
      [0.44, 0.00], [0.51, -0.085], [0.58, -0.020], [0.64, -0.020], [0.71, -0.085], [0.78, 0.00],
    ];
    for (let ai = 0; ai < aSegs.length; ai++) {
      const sg = aSegs[ai];
      const side = sg.side;
      const midX = (sg.ax + sg.bx) * 0.5, midZ = (sg.az + sg.bz) * 0.5;
      const ib = getBucket(infraBuckets, midX, midZ);
      const backOff = 0.04 * side;

      // 5 Wellprofil-Frontflaechen (obere Welle, Tal, untere Welle) + Rueckseite + Ober-/Unterkante
      for (let k = 0; k < wProf.length - 1; k++) {
        const h0 = wProf[k][0], d0 = wProf[k][1] * side;
        const h1 = wProf[k + 1][0], d1 = wProf[k + 1][1] * side;
        const pA0 = [(sg.ax + sg.aRx * d0) * s, (sg.ay + h0) * s, (sg.az + sg.aRz * d0) * s];
        const pA1 = [(sg.ax + sg.aRx * d1) * s, (sg.ay + h1) * s, (sg.az + sg.aRz * d1) * s];
        const pB0 = [(sg.bx + sg.bRx * d0) * s, (sg.by + h0) * s, (sg.bz + sg.bRz * d0) * s];
        const pB1 = [(sg.bx + sg.bRx * d1) * s, (sg.by + h1) * s, (sg.bz + sg.bRz * d1) * s];
        const colW = (k === 1 || k === 3) ? colSteelLo : (k === 2 ? colSteel : colSteelHi);
        if (side < 0) vfOwPropQuad(ib, pA0, pB0, pB1, pA1, colW, 0.62, 0.96);
        else vfOwPropQuad(ib, pB0, pA0, pA1, pB1, colW, 0.62, 0.96);
      }
      // Geschlossene Rueckseite + Ober-/Unterflansch der W-Schiene
      const bkA0 = [(sg.ax + sg.aRx * backOff) * s, (sg.ay + 0.44) * s, (sg.az + sg.aRz * backOff) * s];
      const bkA1 = [(sg.ax + sg.aRx * backOff) * s, (sg.ay + 0.78) * s, (sg.az + sg.aRz * backOff) * s];
      const bkB0 = [(sg.bx + sg.bRx * backOff) * s, (sg.by + 0.44) * s, (sg.bz + sg.bRz * backOff) * s];
      const bkB1 = [(sg.bx + sg.bRx * backOff) * s, (sg.by + 0.78) * s, (sg.bz + sg.bRz * backOff) * s];
      const frA0 = [sg.ax * s, (sg.ay + 0.44) * s, sg.az * s];
      const frA1 = [sg.ax * s, (sg.ay + 0.78) * s, sg.az * s];
      const frB0 = [sg.bx * s, (sg.by + 0.44) * s, sg.bz * s];
      const frB1 = [sg.bx * s, (sg.by + 0.78) * s, sg.bz * s];
      if (side < 0) {
        vfOwPropQuad(ib, bkB0, bkA0, bkA1, bkB1, colSteelLo, 0.48, 0.84);
        vfOwPropQuad(ib, frA1, frB1, bkB1, bkA1, colSteelHi, 0.64, 0.98);
        vfOwPropQuad(ib, bkA0, bkB0, frB0, frA0, colSteelLo, 0.44, 0.76);
      } else {
        vfOwPropQuad(ib, bkA0, bkB0, bkB1, bkA1, colSteelLo, 0.48, 0.84);
        vfOwPropQuad(ib, bkA1, bkB1, frB1, frA1, colSteelHi, 0.64, 0.98);
        vfOwPropQuad(ib, frA0, frB0, bkB0, bkA0, colSteelLo, 0.44, 0.76);
      }
      // Geschlossene abgewinkelte Endkappen an Anfang & Ende jeder Leitplanken-Kette
      if (sg.runStart) vfOwPropQuad(ib, bkA0, frA0, frA1, bkA1, colSteel, 0.58, 0.92);
      if (sg.runEnd)   vfOwPropQuad(ib, frB0, bkB0, bkB1, frB1, colSteel, 0.58, 0.92);

      // Solider 3D-H-Pfosten (4-seitig geschlossen, -0.22 m tief verankert) + Leitreflektor
      const dx = sg.bx - sg.ax, dz = sg.bz - sg.az, segL = Math.hypot(dx, dz) || 1;
      const ux = (dx / segL) * 0.055 * s, uz = (dz / segL) * 0.055 * s;
      const pRx = sg.aRx * 0.048 * s, pRz = sg.aRz * 0.048 * s;
      const pcX = (sg.ax + sg.aRx * (side * 0.095)) * s;
      const pcZ = (sg.az + sg.aRz * (side * 0.095)) * s;
      const y0 = (sg.ay - 0.22) * s, y1 = (sg.ay + 0.82) * s;
      const p0 = [pcX - ux - pRx, y0, pcZ - uz - pRz], p1 = [pcX + ux - pRx, y0, pcZ + uz - pRz];
      const p2 = [pcX + ux + pRx, y0, pcZ + uz + pRz], p3 = [pcX - ux + pRx, y0, pcZ - uz + pRz];
      const q0 = [p0[0], y1, p0[2]], q1 = [p1[0], y1, p1[2]], q2 = [p2[0], y1, p2[2]], q3 = [p3[0], y1, p3[2]];
      vfOwPropQuad(ib, p0, p1, q1, q0, colPost, 0.45, 0.86);
      vfOwPropQuad(ib, p1, p2, q2, q1, colPost, 0.45, 0.82);
      vfOwPropQuad(ib, p2, p3, q3, q2, colPost, 0.45, 0.86);
      vfOwPropQuad(ib, p3, p0, q0, q3, colPost, 0.45, 0.82);
      vfOwPropQuad(ib, q0, q1, q2, q3, colSteelLo, 0.48, 0.94);
      if ((sg.segIdx & 1) === 0) {
        const refCol = side > 0 ? [0.98, 0.96, 0.90] : [1.0, 0.34, 0.18];
        vfOwPropQuad(ib, [p0[0], y1, p0[2]], [p1[0], y1, p1[2]], [p1[0], y1 + 0.07 * s, p1[2]], [p0[0], y1 + 0.07 * s, p0[2]], refCol, 0.86, 1.76);
      }
    }

    // 2. Viadukt-Bruecken: bei aktiven Filmreferenz-Szene-Kacheln KEINE doppelten Pfeiler/Bruestungen/Kastentraeger!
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

        // Solider flacher Deck-Ruecken (-0.04 m unter Strassenband) immer behalten
        const aTL = [(a[0] - rx * hw) * s, (a[1] - 0.04) * s, (a[2] - rz * hw) * s];
        const aTR = [(a[0] + rx * hw) * s, (a[1] - 0.04) * s, (a[2] + rz * hw) * s];
        const bTL = [(b[0] - rx * hw) * s, (b[1] - 0.04) * s, (b[2] - rz * hw) * s];
        const bTR = [(b[0] + rx * hw) * s, (b[1] - 0.04) * s, (b[2] + rz * hw) * s];
        vfOwPropQuad(ib, aTL, aTR, bTR, bTL, [0.54, 0.54, 0.53], 0.14, 0.92);

        // Steinbogenbruecke baut ihre eigenen gemauerten Boegen & Bruestungen in costa_corsa_szene.py!
        // ALLE Viadukte, Ueberfuehrungen & der Faro-Damm BEHALTEN Kastentraeger (-2.18 m) & Bruestungen (0..1.05 m)!
        if (hasSzene && String(br.kind || '').toLowerCase() === 'arch_stone') continue;

        const isFaroCauseway = String(br.id || '').toLowerCase().indexOf('faro_causeway') >= 0 || String(br.kind || '').toLowerCase() === 'causeway';
        const deckD = isFaroCauseway ? 2.45 : 2.18;
        const botHw = isFaroCauseway ? (hw * 0.92) : (hw * 0.68);
        const aBL = [(a[0] - rx * botHw) * s, (a[1] - deckD) * s, (a[2] - rz * botHw) * s];
        const aBR = [(a[0] + rx * botHw) * s, (a[1] - deckD) * s, (a[2] + rz * botHw) * s];
        const bBL = [(b[0] - rx * botHw) * s, (b[1] - deckD) * s, (b[2] - rz * botHw) * s];
        const bBR = [(b[0] + rx * botHw) * s, (b[1] - deckD) * s, (b[2] + rz * botHw) * s];
        const spandrelCol = isFaroCauseway ? colStoneDark : colConcreteDark;
        vfOwPropQuad(ib, aBL, bBL, bTL, aTL, spandrelCol, 0.12, 0.84);
        vfOwPropQuad(ib, aTR, bTR, bBR, aBR, spandrelCol, 0.12, 0.84);
        vfOwPropQuad(ib, aBR, bBR, bBL, aBL, isFaroCauseway ? [0.46, 0.42, 0.36] : [0.42, 0.42, 0.40], 0.08, 0.62);

        const wallTint = isFaroCauseway ? (0.94 + 0.12 * vfOwHash2(i * 19 + bi, 7)) : 1.0;
        const pColWall = isFaroCauseway ? [colStoneWall[0] * wallTint, colStoneWall[1] * wallTint, colStoneWall[2] * wallTint] : colConcrete;
        const pColTop  = isFaroCauseway ? [colStoneCap[0] * wallTint, colStoneCap[1] * wallTint, colStoneCap[2] * wallTint] : [0.78, 0.77, 0.74];

        for (let side = -1; side <= 1; side += 2) {
          const inO = side * (hw - 0.32), outO = side * (hw + 0.12);
          const pH = isFaroCauseway ? 0.96 : 1.05;
          const aI0 = [(a[0] + rx * inO) * s, a[1] * s, (a[2] + rz * inO) * s];
          const bI0 = [(b[0] + rx * inO) * s, b[1] * s, (b[2] + rz * inO) * s];
          const aI1 = [(a[0] + rx * inO) * s, (a[1] + pH) * s, (a[2] + rz * inO) * s];
          const bI1 = [(b[0] + rx * inO) * s, (b[1] + pH) * s, (b[2] + rz * inO) * s];
          const aO0 = [(a[0] + rx * outO) * s, a[1] * s, (a[2] + rz * outO) * s];
          const bO0 = [(b[0] + rx * outO) * s, b[1] * s, (b[2] + rz * outO) * s];
          const aO1 = [(a[0] + rx * outO) * s, (a[1] + pH) * s, (a[2] + rz * outO) * s];
          const bO1 = [(b[0] + rx * outO) * s, (b[1] + pH) * s, (b[2] + rz * outO) * s];
          if (side < 0) {
            vfOwPropQuad(ib, aO0, bO0, bO1, aO1, pColWall, 0.14, 0.92);
            vfOwPropQuad(ib, bI0, aI0, aI1, bI1, pColWall, 0.14, 0.92);
            vfOwPropQuad(ib, aO1, bO1, bI1, aI1, pColTop, 0.18, 1.0);
          } else {
            vfOwPropQuad(ib, bO0, aO0, aO1, bO1, pColWall, 0.14, 0.92);
            vfOwPropQuad(ib, aI0, bI0, bI1, aI1, pColWall, 0.14, 0.92);
            vfOwPropQuad(ib, aI1, bI1, bO1, aO1, pColTop, 0.18, 1.0);
          }
          // Fuer Faro-Steindamm: ueberhaengende Travertin-Abdeckplatte + Steinpfeiler-Pilaster alle ~15 m!
          if (isFaroCauseway) {
            const cIn = side * (hw - 0.39), cOut = side * (hw + 0.19), cH = pH + 0.14;
            const cAI0 = [(a[0] + rx * cIn) * s, (a[1] + pH) * s, (a[2] + rz * cIn) * s];
            const cBI0 = [(b[0] + rx * cIn) * s, (b[1] + pH) * s, (b[2] + rz * cIn) * s];
            const cAI1 = [(a[0] + rx * cIn) * s, (a[1] + cH) * s, (a[2] + rz * cIn) * s];
            const cBI1 = [(b[0] + rx * cIn) * s, (b[1] + cH) * s, (b[2] + rz * cIn) * s];
            const cAO0 = [(a[0] + rx * cOut) * s, (a[1] + pH) * s, (a[2] + rz * cOut) * s];
            const cBO0 = [(b[0] + rx * cOut) * s, (b[1] + pH) * s, (b[2] + rz * cOut) * s];
            const cAO1 = [(a[0] + rx * cOut) * s, (a[1] + cH) * s, (a[2] + rz * cOut) * s];
            const cBO1 = [(b[0] + rx * cOut) * s, (b[1] + cH) * s, (b[2] + rz * cOut) * s];
            if (side < 0) {
              vfOwPropQuad(ib, cAO0, cBO0, cBO1, cAO1, pColTop, 0.16, 0.96);
              vfOwPropQuad(ib, cBI0, cAI0, cAI1, cBI1, pColTop, 0.16, 0.96);
              vfOwPropQuad(ib, cAO1, cBO1, cBI1, cAI1, pColTop, 0.18, 1.0);
            } else {
              vfOwPropQuad(ib, cBO0, cAO0, cAO1, cBO1, pColTop, 0.16, 0.96);
              vfOwPropQuad(ib, cAI0, cBI0, cBI1, cAI1, pColTop, 0.16, 0.96);
              vfOwPropQuad(ib, cAI1, cBI1, cBO1, cAO1, pColTop, 0.18, 1.0);
            }
            // Steinpfeiler-Pilaster am Segmentanfang
            const txP = dx / segL, tzP = dz / segL;
            const pcx = a[0] + rx * side * (hw - 0.10), pcz = a[2] + rz * side * (hw - 0.10);
            const pw = 0.34, pd = 0.42;
            const py0 = (a[1] - 0.10) * s, py1 = (a[1] + cH + 0.16) * s;
            const q0 = [(pcx - rx * pw - txP * pd) * s, py0, (pcz - rz * pw - tzP * pd) * s];
            const q1 = [(pcx + rx * pw - txP * pd) * s, py0, (pcz + rz * pw - tzP * pd) * s];
            const q2 = [(pcx + rx * pw + txP * pd) * s, py0, (pcz + rz * pw + tzP * pd) * s];
            const q3 = [(pcx - rx * pw + txP * pd) * s, py0, (pcz - rz * pw + tzP * pd) * s];
            const r0 = [q0[0], py1, q0[2]], r1 = [q1[0], py1, q1[2]], r2 = [q2[0], py1, q2[2]], r3 = [q3[0], py1, q3[2]];
            vfOwPropQuad(ib, q0, q1, r1, r0, colStoneWall, 0.14, 0.92);
            vfOwPropQuad(ib, q1, q2, r2, r1, colStoneDark, 0.14, 0.86);
            vfOwPropQuad(ib, q2, q3, r3, r2, colStoneWall, 0.14, 0.92);
            vfOwPropQuad(ib, q3, q0, r0, r3, colStoneDark, 0.14, 0.86);
            vfOwPropQuad(ib, r0, r1, r2, r3, colStoneCap, 0.18, 1.0);
          }
        }

        if (hasSzene) continue;

        // Fallback-Pfeiler (nur falls keine Filmreferenz-Szene-Kacheln vorhanden!)
        pierAcc -= segL;
        if (pierAcc <= 0 && i < pts.length - 2) {
          pierAcc = 45;
          const groundM = Math.min(vfOwTerrainHeightM(D, b[0], b[2]) - 4.0, b[1] - 3.5);
          if (b[1] - groundM > 2.2) {
            const topY = (b[1] - deckD + 0.2) * s;
            const botY = groundM * s;
            const txP = dx / segL, tzP = dz / segL;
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

    // 3. Tunnel-Gewoelbe (mit warm leuchtenden Decken-Lichtbaendern!) & Fallback-Steinschlag-Galerien
    const tunnels = Array.isArray(D.tunnels) ? D.tunnels : [];
    const colTunnelIn = [0.24, 0.24, 0.25];
    const colTunnelOut = [0.58, 0.56, 0.52];
    const colLightWarm = [1.0, 0.88, 0.64];

    for (let ti = 0; ti < tunnels.length; ti++) {
      const tn = tunnels[ti];
      if (!tn || !Array.isArray(tn.pts) || tn.pts.length < 2) continue;
      const isGallery = String(tn.kind || '').toLowerCase() === 'gallery';
      // Filmreferenz costa_corsa_szene.py baut die einseitige Steinschlag-Galerie bereits komplett -> keine Doppelwand!
      if (isGallery && hasSzene) continue;

      const pts = resamplePts(tn.pts, false, isGallery ? 9 : 12);
      const hw = ((Number.isFinite(tn.width) && tn.width > 2 ? tn.width : 11.0) * 0.5) + 0.6;
      const hh = Number.isFinite(tn.height) && tn.height > 2.5 ? tn.height : 5.8;

      // Falls Fallback-Galerie gebaut wird: EINE einheitliche Bergseite (wallSide) fuer gesamte Galerie bestimmen!
      let galleryWallSide = -1;
      if (isGallery) {
        let leftHigher = 0, rightHigher = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const dx = b[0] - a[0], dz = b[2] - a[2], segL = Math.hypot(dx, dz);
          if (segL < 0.2) continue;
          const rx = -dz / segL, rz = dx / segL;
          const mx = (a[0] + b[0]) * 0.5, mz = (a[2] + b[2]) * 0.5;
          const hL = vfOwTerrainHeightM(D, mx - rx * (hw + 4), mz - rz * (hw + 4));
          const hR = vfOwTerrainHeightM(D, mx + rx * (hw + 4), mz + rz * (hw + 4));
          if (hL >= hR) leftHigher++; else rightHigher++;
        }
        galleryWallSide = leftHigher >= rightHigher ? -1 : 1;
      }

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz);
        if (segL < 0.2) continue;
        const rx = -dz / segL, rz = dx / segL;
        const midX = (a[0] + b[0]) * 0.5, midZ = (a[2] + b[2]) * 0.5;
        const ib = getBucket(infraBuckets, midX, midZ);

        if (!isGallery) {
          // Halbkreis-Tunnelgewoelbe (24 glatte Segmente mit weichen Radialnormalen, Filmreferenz!) + Betonmantel + Decken-Lichtband
          const nArc = 24;
          const thick = 0.72;
          const pushSmoothArcQ = (p0, p1, p2, p3, n0, n1, col, gls, aoE) => {
            const uE = -vfOwClamp(gls, 0.01, 1.0);
            const arr = ib.verts;
            arr.push(
              p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], uE, aoE, col[0], col[1], col[2],
              p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], uE, aoE, col[0], col[1], col[2],
              p2[0], p2[1], p2[2], n1[0], n1[1], n1[2], uE, aoE, col[0], col[1], col[2],
              p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], uE, aoE, col[0], col[1], col[2],
              p2[0], p2[1], p2[2], n1[0], n1[1], n1[2], uE, aoE, col[0], col[1], col[2],
              p3[0], p3[1], p3[2], n0[0], n0[1], n0[2], uE, aoE, col[0], col[1], col[2]
            );
            const bx = ib.box;
            for (const q of [p0, p1, p2, p3]) {
              if (q[0] < bx[0]) bx[0] = q[0]; if (q[0] > bx[3]) bx[3] = q[0];
              if (q[1] < bx[1]) bx[1] = q[1]; if (q[1] > bx[4]) bx[4] = q[1];
              if (q[2] < bx[2]) bx[2] = q[2]; if (q[2] > bx[5]) bx[5] = q[2];
            }
          };
          for (let k = 0; k < nArc; k++) {
            const ang0 = (k / nArc) * Math.PI;
            const ang1 = ((k + 1) / nArc) * Math.PI;
            const c0 = -Math.cos(ang0), s0 = Math.sin(ang0);
            const c1 = -Math.cos(ang1), s1 = Math.sin(ang1);
            const nIn0 = [-rx * c0, -s0, -rz * c0], nIn1 = [-rx * c1, -s1, -rz * c1];
            const nOut0 = [rx * c0, s0, rz * c0], nOut1 = [rx * c1, s1, rz * c1];
            // Innenschale: Fuss 0.55 m tief unter Fahrbahn verankert (dichtet Wand-Boden-Fuge) + warmes Natriumdampf-Streulicht
            const h0 = k === 0 ? -0.55 : s0 * hh;
            const h1 = k === nArc - 1 ? -0.55 : s1 * hh;
            const ribShade = ((i & 1) ? 0.94 : 1.04) * (0.72 + 0.34 * ((s0 + s1) * 0.5));
            const colInWarm = [0.46 * ribShade, 0.43 * ribShade, 0.38 * ribShade];
            const iA0 = [(a[0] + rx * (c0 * hw)) * s, (a[1] + h0) * s, (a[2] + rz * (c0 * hw)) * s];
            const iA1 = [(a[0] + rx * (c1 * hw)) * s, (a[1] + h1) * s, (a[2] + rz * (c1 * hw)) * s];
            const iB0 = [(b[0] + rx * (c0 * hw)) * s, (b[1] + h0) * s, (b[2] + rz * (c0 * hw)) * s];
            const iB1 = [(b[0] + rx * (c1 * hw)) * s, (b[1] + h1) * s, (b[2] + rz * (c1 * hw)) * s];
            pushSmoothArcQ(iA0, iA1, iB1, iB0, nIn0, nIn1, colInWarm, 0.14, 0.94);

            // Aussenschale (Portal & Hanguebergang)
            const oh0 = k === 0 ? -0.55 : s0 * (hh + thick);
            const oh1 = k === nArc - 1 ? -0.55 : s1 * (hh + thick);
            const oA0 = [(a[0] + rx * (c0 * (hw + thick))) * s, (a[1] + oh0) * s, (a[2] + rz * (c0 * (hw + thick))) * s];
            const oA1 = [(a[0] + rx * (c1 * (hw + thick))) * s, (a[1] + oh1) * s, (a[2] + rz * (c1 * (hw + thick))) * s];
            const oB0 = [(b[0] + rx * (c0 * (hw + thick))) * s, (b[1] + oh0) * s, (b[2] + rz * (c0 * (hw + thick))) * s];
            const oB1 = [(b[0] + rx * (c1 * (hw + thick))) * s, (b[1] + oh1) * s, (b[2] + rz * (c1 * (hw + thick))) * s];
            pushSmoothArcQ(oA0, oA1, oB1, oB0, nOut0, nOut1, colTunnelOut, 0.12, 0.88);
            if (i === 0) vfOwPropQuad(ib, oA0, oA1, iA1, iA0, colConcrete, 0.14, 0.96);
            if (i === pts.length - 2) vfOwPropQuad(ib, iB0, iB1, oB1, oB0, colConcrete, 0.14, 0.96);
          }
          // Beidseitige Tunnel-Notgehwege (dichten Uebergang Asphalt -> Tunnelwand)
          for (let side = -1; side <= 1; side += 2) {
            const wIn = hw - 0.85, wOut = hw + 0.15, kh = 0.24;
            const cAIn0 = [(a[0] + rx * side * wIn) * s, (a[1] - 0.12) * s, (a[2] + rz * side * wIn) * s];
            const cAIn1 = [(a[0] + rx * side * wIn) * s, (a[1] + kh) * s, (a[2] + rz * side * wIn) * s];
            const cAOut1 = [(a[0] + rx * side * wOut) * s, (a[1] + kh) * s, (a[2] + rz * side * wOut) * s];
            const cBIn0 = [(b[0] + rx * side * wIn) * s, (b[1] - 0.12) * s, (b[2] + rz * side * wIn) * s];
            const cBIn1 = [(b[0] + rx * side * wIn) * s, (b[1] + kh) * s, (b[2] + rz * side * wIn) * s];
            const cBOut1 = [(b[0] + rx * side * wOut) * s, (b[1] + kh) * s, (b[2] + rz * side * wOut) * s];
            if (side < 0) {
              vfOwPropQuad(ib, cAIn0, cBIn0, cBIn1, cAIn1, colConcrete, 0.14, 0.82);
              vfOwPropQuad(ib, cAIn1, cBIn1, cBOut1, cAOut1, colConcrete, 0.14, 0.86);
            } else {
              vfOwPropQuad(ib, cBIn0, cAIn0, cAIn1, cBIn1, colConcrete, 0.14, 0.82);
              vfOwPropQuad(ib, cAOut1, cBOut1, cBIn1, cAIn1, colConcrete, 0.14, 0.86);
            }
          }
          // Gefaste Aluminium-Tunnel-Deckenleuchten exakt alle 24 m (synchron zur 24-m-Lichtkegel-Periode im Strassenshader!)
          if ((i % 2) === 0) {
            const lw = 0.28, hwB = 0.42, t0L = 0.18, t1L = 0.82;
            const lx0 = a[0] + (b[0] - a[0]) * t0L, lz0 = a[2] + (b[2] - a[2]) * t0L;
            const lx1 = a[0] + (b[0] - a[0]) * t1L, lz1 = a[2] + (b[2] - a[2]) * t1L;
            const yTop0 = (a[1] + (b[1] - a[1]) * t0L + hh - 0.02) * s;
            const yTop1 = (a[1] + (b[1] - a[1]) * t1L + hh - 0.02) * s;
            const yBot0 = yTop0 - 0.18 * s, yBot1 = yTop1 - 0.18 * s;
            const hCol = [0.30, 0.32, 0.35];
            // Gefaste Aluminium-Gehaeuse-Flanken
            vfOwPropQuad(ib, [(lx0 - rx * hwB) * s, yTop0, (lz0 - rz * hwB) * s], [(lx0 - rx * lw) * s, yBot0, (lz0 - rz * lw) * s],
              [(lx1 - rx * lw) * s, yBot1, (lz1 - rz * lw) * s], [(lx1 - rx * hwB) * s, yTop1, (lz1 - rz * hwB) * s], hCol, 0.55, 0.82);
            vfOwPropQuad(ib, [(lx0 + rx * lw) * s, yBot0, (lz0 + rz * lw) * s], [(lx0 + rx * hwB) * s, yTop0, (lz0 + rz * hwB) * s],
              [(lx1 + rx * hwB) * s, yTop1, (lz1 + rz * hwB) * s], [(lx1 + rx * lw) * s, yBot1, (lz1 + rz * lw) * s], hCol, 0.55, 0.82);
            // Warmes Natrium-/LED-Lichtband
            vfOwPropQuad(ib,
              [(lx0 - rx * lw) * s, yBot0, (lz0 - rz * lw) * s],
              [(lx0 + rx * lw) * s, yBot0, (lz0 + rz * lw) * s],
              [(lx1 + rx * lw) * s, yBot1, (lz1 + rz * lw) * s],
              [(lx1 - rx * lw) * s, yBot1, (lz1 - rz * lw) * s],
              colLightWarm, 0.42, 2.45
            );
            // Reflektierende rot-weisse Tunnelwand-Leittafeln (Chevrons) alle 24 m beidseitig
            const txT = dx / segL, tzT = dz / segL;
            const cxM = (a[0] + b[0]) * 0.5, czM = (a[2] + b[2]) * 0.5, cyM = (a[1] + b[1]) * 0.5;
            for (let side = -1; side <= 1; side += 2) {
              const wOff = side * (hw - 0.34);
              const pxC = cxM + rx * wOff, pzC = czM + rz * wOff;
              const chY0 = (cyM + 1.12) * s, chY1 = (cyM + 1.62) * s;
              const chHalf = 0.28;
              const cRed = [0.96, 0.16, 0.12], cWht = [0.96, 0.96, 0.94];
              for (let band = 0; band < 2; band++) {
                const s0 = (-chHalf + band * chHalf), s1 = s0 + chHalf;
                const p0 = [(pxC + txT * s0) * s, chY0, (pzC + tzT * s0) * s];
                const p1 = [(pxC + txT * s1) * s, chY0, (pzC + tzT * s1) * s];
                const p2 = [(pxC + txT * s1) * s, chY1, (pzC + tzT * s1) * s];
                const p3 = [(pxC + txT * s0) * s, chY1, (pzC + tzT * s0) * s];
                const colC = (band === 0) ? cRed : cWht;
                if (side < 0) vfOwPropQuad(ib, p0, p1, p2, p3, colC, 0.80, 1.72);
                else vfOwPropQuad(ib, p1, p0, p3, p2, colC, 0.80, 1.72);
              }
            }
          }
          // Katzenaugen-Reflektoren (Cat's-Eye Road Studs) entlang der Tunnel-Bordsteine alle 12 m
          {
            const txT = dx / segL, tzT = dz / segL;
            const cxM = (a[0] + b[0]) * 0.5, czM = (a[2] + b[2]) * 0.5, cyM = (a[1] + b[1]) * 0.5;
            for (let side = -1; side <= 1; side += 2) {
              const sOff = side * (hw - 0.95);
              const sxC = cxM + rx * sOff, szC = czM + rz * sOff;
              const sy0 = (cyM + 0.04) * s, sy1 = (cyM + 0.095) * s;
              const stCol = side > 0 ? [1.0, 0.78, 0.22] : [0.95, 0.97, 1.0];
              const p0 = [(sxC - rx * 0.08 - txT * 0.09) * s, sy1, (szC - rz * 0.08 - tzT * 0.09) * s];
              const p1 = [(sxC + rx * 0.08 - txT * 0.09) * s, sy1, (szC + rz * 0.08 - tzT * 0.09) * s];
              const p2 = [(sxC + rx * 0.08 + txT * 0.09) * s, sy1, (szC + rz * 0.08 + tzT * 0.09) * s];
              const p3 = [(sxC - rx * 0.08 + txT * 0.09) * s, sy1, (szC - rz * 0.08 + tzT * 0.09) * s];
              vfOwPropQuad(ib, p0, p1, p2, p3, stCol, 0.90, 1.98);
              vfOwPropQuad(ib, [p0[0], sy0, p0[2]], [p1[0], sy0, p1[2]], p1, p0, stCol, 0.90, 2.02);
              vfOwPropQuad(ib, [p2[0], sy0, p2[2]], [p3[0], sy0, p3[2]], p3, p2, stCol, 0.90, 2.02);
            }
          }
        } else {
          // Fallback-Steinschlag-Galerie mit konstanter galleryWallSide ueber die gesamte Laenge
          const wallSide = galleryWallSide;
          const openSide = -wallSide;
          const rHigh = hh + 0.9, rLow = hh;
          const wA0 = [(a[0] + rx * wallSide * hw) * s, (a[1] - 0.3) * s, (a[2] + rz * wallSide * hw) * s];
          const wB0 = [(b[0] + rx * wallSide * hw) * s, (b[1] - 0.3) * s, (b[2] + rz * wallSide * hw) * s];
          const wA1 = [(a[0] + rx * wallSide * hw) * s, (a[1] + rHigh) * s, (a[2] + rz * wallSide * hw) * s];
          const wB1 = [(b[0] + rx * wallSide * hw) * s, (b[1] + rHigh) * s, (b[2] + rz * wallSide * hw) * s];
          vfOwPropQuad(ib, wA0, wB0, wB1, wA1, colConcreteDark, 0.10, 0.72);
          vfOwPropQuad(ib, wB0, wA0, wA1, wB1, colConcreteDark, 0.10, 0.72);
          const roofOut = hw + 0.9;
          const dA_W = [(a[0] + rx * wallSide * roofOut) * s, (a[1] + rHigh) * s, (a[2] + rz * wallSide * roofOut) * s];
          const dB_W = [(b[0] + rx * wallSide * roofOut) * s, (b[1] + rHigh) * s, (b[2] + rz * wallSide * roofOut) * s];
          const dA_O = [(a[0] + rx * openSide * roofOut) * s, (a[1] + rLow) * s, (a[2] + rz * openSide * roofOut) * s];
          const dB_O = [(b[0] + rx * openSide * roofOut) * s, (b[1] + rLow) * s, (b[2] + rz * openSide * roofOut) * s];
          vfOwPropQuad(ib, dA_W, dB_W, dB_O, dA_O, colConcrete, 0.12, 0.95);
          vfOwPropQuad(ib, dB_W, dA_W, dA_O, dB_O, colConcreteDark, 0.10, 0.65);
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

    // 4. Mediterrane Strassenschilder (100 % markenfrei), Hafen-Poller, Kanalbojen, Café-Terrassen & Kalkstein-Felsen!
    const buoyBeacons = [];
    const scObbs = (D.szeneColliders && Array.isArray(D.szeneColliders.obbs)) ? D.szeneColliders.obbs : [];
    const nearBuilding = (mx, mz, padM) => {
      for (let i = 0; i < scObbs.length; i++) {
        const o = scObbs[i];
        const dx = mx - o[0], dz = mz - o[1];
        const r = Math.max(o[4], o[5]) + padM;
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    };

    // 4A. Italienische Richtungs- & Orts-Schilder auf Doppel-Stahlmasten (2x6 Atlas T.signs!)
    const signSpecs = [
      { roadId: 'porto_corso_w',        frac: 0.35, side:  1, tile: 0 }, // PORTO CORSA
      { roadId: 'porto_via_porto_n',    frac: 0.45, side:  1, tile: 7 }, // PORTO SOLE
      { roadId: 'porto_oldtown_cobble', frac: 0.25, side: -1, tile: 4 }, // BORGO ANTICO
      { roadId: 'coastal_corniche',     frac: 0.28, side:  1, tile: 2 }, // BAIA CHIARA
      { roadId: 'coastal_corniche',     frac: 0.72, side: -1, tile: 5 }, // ISOLA DEL FARO
      { roadId: 'autostrada_ring',      frac: 0.14, side:  1, tile: 6 }, // AUTOSTRADA
      { roadId: 'autostrada_ring',      frac: 0.38, side:  1, tile: 1 }, // MONTE VERDE
      { roadId: 'autostrada_ring',      frac: 0.64, side:  1, tile: 10 }, // NOVAOIL
      { roadId: 'autostrada_ring',      frac: 0.88, side:  1, tile: 0 }, // PORTO CORSA
      { roadId: 'passo_west_touge',     frac: 0.24, side:  1, tile: 3 }, // PASSO DEL VENTO
      { roadId: 'passo_nw_belvedere',   frac: 0.52, side:  1, tile: 11 }, // ATTENZIONE
      { roadId: 'bay_shore_road',       frac: 0.32, side:  1, tile: 5 }, // ISOLA DEL FARO
      { roadId: 'vineyard_ridge',       frac: 0.40, side:  1, tile: 1 }, // MONTE VERDE
      { roadId: 'via_centrale',         frac: 0.42, side:  1, tile: 7 }, // PORTO SOLE
    ];
    for (let si = 0; si < signSpecs.length; si++) {
      const sp = signSpecs[si];
      let rd = null;
      for (let ri = 0; ri < rawRoads.length; ri++) {
        if (rawRoads[ri] && rawRoads[ri].id === sp.roadId && rawRoads[ri].pts && rawRoads[ri].pts.length >= 2) { rd = rawRoads[ri]; break; }
      }
      if (!rd) continue;
      const pts = rd.pts;
      const idx = vfOwClamp(Math.floor(sp.frac * (pts.length - 1)), 0, pts.length - 2);
      const a = pts[idx], b = pts[idx + 1];
      const dx = b[0] - a[0], dz = b[2] - a[2], segL = Math.hypot(dx, dz) || 1;
      const tx = dx / segL, tz = dz / segL;
      const rx = -tz, rz = tx;
      const hw = (Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 9.0) * 0.5;
      const off = (hw + 2.35) * sp.side;
      const pmx = a[0] + rx * off, pmz = a[2] + rz * off;
      const tH = vfOwTerrainHeightM(D, pmx, pmz);
      if (tH < 0.6 || Math.abs(tH - a[1]) > 2.2) continue;
      if (vfOwBrueckePruefen(D, a[0], a[2], tH, a[1]) || vfOwTunnelPruefen(D, a[0], a[2], tH, a[1], true)) continue;
      if (nearOtherRoad(pmx, pmz, tH, rd.id || -1, 1.0) || nearBuilding(pmx, pmz, 1.5)) continue;

      const ib = getBucket(infraBuckets, pmx, pmz);
      const sb = getBucket(signBuckets, pmx, pmz);
      // Schild blickt dem ankommenden Verkehr entgegen (-tx, -tz), rechtshaendig (r x u = +f)
      const fx = -tx, fz = -tz;
      const sx = fz, sz = -fx;
      const signW = 2.05, signH = 0.72, botY = tH + 2.28, topY = botY + signH;
      // 2 verzinkte 8-eckige Stahlpfosten (-0.35 m verankert) + Aluminium-Rueckrahmen
      for (let pSide = -1; pSide <= 1; pSide += 2) {
        const px = pmx + sx * pSide * 0.62, pz = pmz + sz * pSide * 0.62;
        const Fp = { o: [px * s, tH * s, pz * s], r: [sx, 0, sz], u: [0, 1, 0], f: [fx, 0, fz], s };
        vfOwLfCylY(ib, Fp, 0, 0, 0.048, 0.044, -0.35, 2.95, 8, [0.70, 0.73, 0.77], 0.72, 0.92, true, 0);
      }
      const Fs = { o: [pmx * s, (botY + signH * 0.5) * s, pmz * s], r: [sx, 0, sz], u: [0, 1, 0], f: [fx, 0, fz], s };
      vfOwLfBevelBox(ib, Fs, 0, 0, -0.028, signW + 0.06, signH + 0.06, 0.045, 0.20, [0.68, 0.71, 0.75], 0.62, 0.92);

      // Texturierte Vorderseite aus 2x6 Schild-Atlas (Canvas2D y=0 -> v=0 oben!)
      const colI = sp.tile % 2, rowI = (sp.tile / 2) | 0;
      const u0 = colI * 0.5 + 0.012, u1 = (colI + 1) * 0.5 - 0.012;
      const v0 = rowI / 6 + 0.009, v1 = (rowI + 1) / 6 - 0.009;
      const pTL = vfOwLfPt(Fs, -signW * 0.5,  signH * 0.5, 0.005);
      const pTR = vfOwLfPt(Fs,  signW * 0.5,  signH * 0.5, 0.005);
      const pBR = vfOwLfPt(Fs,  signW * 0.5, -signH * 0.5, 0.005);
      const pBL = vfOwLfPt(Fs, -signW * 0.5, -signH * 0.5, 0.005);
      vfOwPropQuadUv(sb, pTL, pTR, pBR, pBL, u0, v0, u1, v1, [1, 1, 1]);
    }

    // 4B. Porto Corsa Waterfront Café-Terrassen (Caffè del Porto & Gelateria Sole — gestreifte Sonnenschirme + runde Bistrotische!)
    const cafeSpecs = [
      { roadId: 'porto_piazza_rbt', frac: 0.14, sideOff: 9.5, tile: 8, colA: [0.80, 0.24, 0.16], colB: [0.96, 0.93, 0.86] },
      { roadId: 'porto_corso_w',    frac: 0.18, sideOff: 8.5, tile: 9, colA: [0.10, 0.38, 0.66], colB: [0.96, 0.95, 0.91] },
    ];
    for (let ci = 0; ci < cafeSpecs.length; ci++) {
      const cp = cafeSpecs[ci];
      let rd = null;
      for (let ri = 0; ri < rawRoads.length; ri++) {
        if (rawRoads[ri] && rawRoads[ri].id === cp.roadId && rawRoads[ri].pts && rawRoads[ri].pts.length >= 2) { rd = rawRoads[ri]; break; }
      }
      if (!rd) continue;
      const idx = vfOwClamp(Math.floor(cp.frac * (rd.pts.length - 1)), 0, rd.pts.length - 2);
      const a = rd.pts[idx], b = rd.pts[idx + 1];
      const dx = b[0] - a[0], dz = b[2] - a[2], segL = Math.hypot(dx, dz) || 1;
      const tx = dx / segL, tz = dz / segL, rx = -tz, rz = tx;
      let baseMx = a[0] + rx * cp.sideOff, baseMz = a[2] + rz * cp.sideOff;
      let ok = false;
      for (let step = 0; step < 12 && !ok; step++) {
        const ang = step * 0.55;
        const rad = step === 0 ? 0 : (2.2 + step * 1.1);
        const qx = baseMx + Math.cos(ang) * rad, qz = baseMz + Math.sin(ang) * rad;
        const qy = vfOwTerrainHeightM(D, qx, qz);
        if (qy < 0.8 || qy > 28) continue;
        if (nearOtherRoad(qx, qz, qy, -999, 2.2) || nearBuilding(qx, qz, 3.8)) continue;
        baseMx = qx; baseMz = qz; ok = true;
      }
      if (!ok) continue;

      const ib = getBucket(infraBuckets, baseMx, baseMz);
      const sb = getBucket(signBuckets, baseMx, baseMz);
      for (let ti = -1; ti <= 1; ti++) {
        const mx = baseMx + tx * ti * 3.1, mz = baseMz + tz * ti * 3.1;
        const y0 = vfOwTerrainHeightM(D, mx, mz);
        if (y0 < 0.6) continue;
        const Fc = { o: [mx * s, y0 * s, mz * s], r: [tx, 0, tz], u: [0, 1, 0], f: [-rx, 0, -rz], s };
        // Schwerer Steinsockel + Holz-Schirmstange + 24-Segment runder Travertin-Bistrotisch
        vfOwLfCylY(ib, Fc, 0, 0, 0.28, 0.24, -0.08, 0.10, 12, [0.58, 0.56, 0.52], 0.18, 0.85, true, 0);
        vfOwLfCylY(ib, Fc, 0, 0, 0.032, 0.028, 0.10, 2.68, 12, [0.46, 0.30, 0.17], 0.38, 0.90, true, 0);
        vfOwLfCylY(ib, Fc, 0, 0, 0.52, 0.52, 0.72, 0.78, 24, [0.90, 0.87, 0.80], 0.34, 0.98, true, 0);
        vfOwLfCylY(ib, Fc, 0, 0, 0.535, 0.535, 0.73, 0.77, 24, [0.74, 0.64, 0.40], 0.72, 0.96, false, 0);
        // 16-Segment gestreifter Sonnenschirm mit Volant-Rand + Messingspitze
        const uSeg = 16, uRad = 1.48, uBaseY = 2.18, uApexY = 2.74, uValY = 2.02;
        const apexP = vfOwLfPt(Fc, 0, uApexY, 0);
        const underP = vfOwLfPt(Fc, 0, uApexY - 0.06, 0);
        for (let k = 0; k < uSeg; k++) {
          const a0 = (k / uSeg) * Math.PI * 2, a1 = ((k + 1) / uSeg) * Math.PI * 2;
          const p0 = vfOwLfPt(Fc, Math.cos(a0) * uRad, uBaseY, Math.sin(a0) * uRad);
          const p1 = vfOwLfPt(Fc, Math.cos(a1) * uRad, uBaseY, Math.sin(a1) * uRad);
          const v0 = vfOwLfPt(Fc, Math.cos(a0) * (uRad * 1.01), uValY, Math.sin(a0) * (uRad * 1.01));
          const v1 = vfOwLfPt(Fc, Math.cos(a1) * (uRad * 1.01), uValY, Math.sin(a1) * (uRad * 1.01));
          const gCol = (k & 1) ? cp.colB : cp.colA;
          const gColDk = [gCol[0] * 0.76, gCol[1] * 0.76, gCol[2] * 0.76];
          vfOwPropTri(ib, p0, p1, apexP, gCol, 0.16, 0.98);
          vfOwPropTri(ib, p1, p0, underP, gColDk, 0.12, 0.76);
          vfOwPropQuad(ib, v0, v1, p1, p0, gCol, 0.16, 0.92);
        }
        vfOwLfCylY(ib, Fc, 0, 0, 0.04, 0.015, 2.74, 2.86, 8, [0.82, 0.68, 0.30], 0.80, 0.98, true, 0);
        // 2 Bistro-Stuehle je Tisch
        for (let ch = -1; ch <= 1; ch += 2) {
          const cx = ch * 0.78;
          vfOwLfBevelBox(ib, Fc, cx, 0.44, 0, 0.42, 0.045, 0.42, 0.20, [0.50, 0.34, 0.20], 0.30, 0.90);
          vfOwLfBevelBox(ib, Fc, cx + ch * 0.19, 0.72, 0, 0.04, 0.48, 0.40, 0.20, [0.50, 0.34, 0.20], 0.30, 0.92);
          for (let lxS = -1; lxS <= 1; lxS += 2) for (let lzS = -1; lzS <= 1; lzS += 2) {
            vfOwLfBevelBox(ib, Fc, cx + lxS * 0.17, 0.22, lzS * 0.17, 0.036, 0.46, 0.036, 0.2, [0.22, 0.24, 0.26], 0.62, 0.84);
          }
        }
      }
      // Aufstell-Menue-Tafel (Caffè del Porto / Gelateria Sole, rechtshaendig r x u = +f)
      const mX = baseMx + tx * 4.8, mZ = baseMz + tz * 4.8, mY = vfOwTerrainHeightM(D, mX, mZ);
      if (mY > 0.6) {
        const Fm = { o: [mX * s, mY * s, mZ * s], r: [-tx, 0, -tz], u: [0, 1, 0], f: [-rx, 0, -rz], s };
        vfOwLfBevelBox(ib, Fm, 0, 0.62, 0, 1.18, 1.18, 0.10, 0.16, [0.38, 0.24, 0.14], 0.32, 0.90);
        const colI = cp.tile % 2, rowI = (cp.tile / 2) | 0;
        const u0 = colI * 0.5 + 0.012, u1 = (colI + 1) * 0.5 - 0.012;
        const v0 = rowI / 6 + 0.009, v1 = (rowI + 1) / 6 - 0.009;
        vfOwPropQuadUv(sb, vfOwLfPt(Fm, -0.52, 1.12, 0.06), vfOwLfPt(Fm, 0.52, 1.12, 0.06),
          vfOwLfPt(Fm, 0.52, 0.46, 0.06), vfOwLfPt(Fm, -0.52, 0.46, 0.06), u0, v0, u1, v1, [1, 1, 1]);
      }
    }

    // 4C. Hafen-Steinpoller entlang porto_harbor_mole + 6 rot/gruene blinkende Fahrwasser-Kanalbojen
    for (let ri = 0; ri < rawRoads.length; ri++) {
      const rd = rawRoads[ri];
      if (!rd || rd.id !== 'porto_harbor_mole' || !rd.pts || rd.pts.length < 2) continue;
      const mPts = resamplePts(rd.pts, false, 12);
      const hwM = ((Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 7.0) * 0.5) + 0.55;
      for (let i = 0; i < mPts.length - 1; i++) {
        const a = mPts[i], b = mPts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
        const rx = -dz / l, rz = dx / l;
        const hL = vfOwTerrainHeightM(D, a[0] - rx * (hwM + 4), a[2] - rz * (hwM + 4));
        const hR = vfOwTerrainHeightM(D, a[0] + rx * (hwM + 4), a[2] + rz * (hwM + 4));
        const wSide = hL < hR ? -1 : 1;
        const px = a[0] + rx * wSide * hwM, pz = a[2] + rz * wSide * hwM;
        const py = Math.max(a[1], vfOwTerrainHeightM(D, px, pz));
        const ib = getBucket(infraBuckets, px, pz);
        const Fb = { o: [px * s, py * s, pz * s], r: [rx, 0, rz], u: [0, 1, 0], f: [dx / l, 0, dz / l], s };
        vfOwLfCylY(ib, Fb, 0, 0, 0.30, 0.28, -0.15, 0.14, 12, colStoneWall, 0.16, 0.88, true, 0);
        vfOwLfCylY(ib, Fb, 0, 0, 0.15, 0.13, 0.14, 0.52, 12, [0.16, 0.18, 0.21], 0.58, 0.90, true, 0);
        vfOwLfCylY(ib, Fb, 0, 0, 0.21, 0.19, 0.48, 0.60, 12, [0.22, 0.24, 0.28], 0.64, 0.94, true, 0);
      }
      break;
    }

    const buoyCandidates = [
      { mx: 575,  mz: 1275, isRed: true },
      { mx: 615,  mz: 1260, isRed: false },
      { mx: 640,  mz: 1305, isRed: true },
      { mx: 655,  mz: 1285, isRed: false },
      { mx: -175, mz: 1555, isRed: true },
      { mx: -140, mz: 1520, isRed: false },
    ];
    for (let bi = 0; bi < buoyCandidates.length; bi++) {
      const bc = buoyCandidates[bi];
      const hW = vfOwTerrainHeightM(D, bc.mx, bc.mz);
      if (hW > -1.2) continue;
      const ib = getBucket(infraBuckets, bc.mx, bc.mz);
      const colB = bc.isRed ? [0.88, 0.16, 0.12] : [0.10, 0.68, 0.32];
      const colGlow = bc.isRed ? [1.0, 0.22, 0.14] : [0.16, 1.0, 0.46];
      const Fbu = { o: [bc.mx * s, 0.0, bc.mz * s], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], s };
      vfOwLfCylY(ib, Fbu, 0, 0, 0.78, 0.84, -0.35, 0.42, 16, colB, 0.56, 0.94, true, 0);
      vfOwLfCylY(ib, Fbu, 0, 0, 0.85, 0.82, 0.12, 0.28, 16, [0.95, 0.95, 0.93], 0.48, 0.98, false, 0);
      vfOwLfCylY(ib, Fbu, 0, 0, 0.56, 0.24, 0.42, 1.55, 12, colB, 0.52, 0.92, true, 0);
      vfOwLfCylY(ib, Fbu, 0, 0, 0.28, 0.28, 1.55, 1.68, 12, [0.20, 0.22, 0.26], 0.65, 0.90, true, 0);
      buoyBeacons.push({ xW: bc.mx * s, yW: 1.82 * s, zW: bc.mz * s, col: colGlow, phase: bi * 1.15 });
    }

    // 4D. Skulptierte mehrflaechen-Kalkstein-Felsbrocken an Kuestenbuchten & Passo-Alto-Kehren (~72 Cluster, null Primitive!)
    const addLimestoneBoulder = (mx, yM, mz, radM, seed) => {
      const ib = getBucket(infraBuckets, mx, mz);
      const yaw = seed * Math.PI * 2;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const sx = radM * (0.85 + 0.45 * vfOwHash2(seed * 71, 3));
      const syH = radM * (0.58 + 0.36 * vfOwHash2(seed * 53, 11));
      const sz = radM * (0.82 + 0.48 * vfOwHash2(seed * 37, 19));
      const tint = 0.86 + 0.24 * vfOwHash2(seed * 97, 5);
      const colR = [0.70 * tint, 0.67 * tint, 0.61 * tint];
      const colDk = [0.54 * tint, 0.51 * tint, 0.46 * tint];
      const ringSeg = 8;
      const mkPt = (ang, rMul, yFrac) => {
        const j = 0.84 + 0.30 * vfOwHash2(Math.round(ang * 19 + seed * 41), Math.round(yFrac * 17 + 7));
        const lx = Math.cos(ang) * sx * rMul * j;
        const lz = Math.sin(ang) * sz * rMul * j;
        const wx = (mx + lx * cy - lz * sy) * s;
        const wz = (mz + lx * sy + lz * cy) * s;
        const wy = (yM + yFrac * syH) * s;
        return [wx, wy, wz];
      };
      const bot = [], mid = [], top = [];
      for (let k = 0; k < ringSeg; k++) {
        const a = (k / ringSeg) * Math.PI * 2;
        bot.push(mkPt(a, 1.05, -0.32));
        mid.push(mkPt(a + 0.18, 0.96, 0.42));
        top.push(mkPt(a + 0.34, 0.52, 0.92));
      }
      const cap = [mx * s, (yM + syH * 1.08) * s, mz * s];
      for (let k = 0; k < ringSeg; k++) {
        const kn = (k + 1) % ringSeg;
        vfOwPropQuad(ib, bot[k], bot[kn], mid[kn], mid[k], colDk, 0.10, 0.80);
        vfOwPropQuad(ib, mid[k], mid[kn], top[kn], top[k], colR, 0.14, 0.92);
        vfOwPropTri(ib, top[k], top[kn], cap, colR, 0.16, 0.98);
      }
    };
    let bouldersPlaced = 0;
    for (let gi = 0; gi < 260 && bouldersPlaced < 72; gi++) {
      const h1 = vfOwHash2(gi * 17 + 5, 43), h2 = vfOwHash2(gi * 29 + 11, 89);
      const mx = -1680 + h1 * 3360, mz = -1680 + h2 * 3360;
      const yM = vfOwTerrainHeightM(D, mx, mz);
      const isCoast = yM >= -0.35 && yM <= 2.4;
      const isAlpine = yM >= 145 && yM <= 305;
      if (!isCoast && !isAlpine) continue;
      if (nearOtherRoad(mx, mz, yM, -999, 3.8) || nearBuilding(mx, mz, 5.5)) continue;
      const baseR = isCoast ? (1.35 + vfOwHash2(gi, 13) * 1.85) : (1.15 + vfOwHash2(gi, 23) * 1.55);
      addLimestoneBoulder(mx, yM, mz, baseR, h1 + h2);
      if (vfOwHash2(gi, 31) > 0.45) {
        addLimestoneBoulder(mx + baseR * 0.95, vfOwTerrainHeightM(D, mx + baseR * 0.95, mz + baseR * 0.6), mz + baseR * 0.6, baseR * 0.62, h2 * 1.7);
      }
      bouldersPlaced++;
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

    // Dynamischer VBO fuer blinkende Kanalbojen-Lichter
    let buoyDyn = null;
    if (buoyBeacons.length > 0) {
      const bData = new Float32Array(buoyBeacons.length * 48 * 11);
      const bVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, bVbo);
      gl.bufferData(gl.ARRAY_BUFFER, bData.byteLength, gl.DYNAMIC_DRAW);
      buoyDyn = { vbo: bVbo, data: bData, count: 0, beacons: buoyBeacons, vaoOwner: {} };
    }

    return {
      roadChunks: finalize(roadOpaqueBuckets, 12),
      roadAlphaChunks: finalize(roadAlphaBuckets, 12),
      infraChunks: finalize(infraBuckets, 11),
      signChunks: finalize(signBuckets, 11),
      buoyDyn,
    };
  }

  // ---- Kompakter instanzierter 5-Arten Mittelmeer-Wald (< 0.35 MB VRAM statt 56.28 MB!) ----
  function vfOwWaldInstBauen(gl, D) {
    const trees = D.trees;
    if (!trees || !trees.count) return null;
    const s = VF_OW_MASSSTAB;
    const C = VF_OW_TREE_CELLS;
    const cellM = VF_OW_SIZE_M / C;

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
      vOut.push(cx, cy - ryBot, cz, 0, -1, 0, colBot[0], colBot[1], colBot[2], sw * 0.55);
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rJit = 0.90 + 0.16 * Math.sin(a * 3.0 + cx * 0.27);
        vOut.push(cx + ca * rx * rJit, cy, cz + sa * rx * rJit, ca * 0.92, 0.38, sa * 0.92, colMid[0], colMid[1], colMid[2], sw);
      }
      vOut.push(cx, cy + ryTop, cz, 0, 1, 0, colTop[0], colTop[1], colTop[2], sw * 1.1);
      const topIdx = base + 1 + seg;
      for (let k = 0; k < seg; k++) {
        const m0 = base + 1 + k, m1 = base + 1 + ((k + 1) % seg);
        iOut.push(base, m0, m1, m0, topIdx, m1);
      }
    };

    const buildProto = (kind) => {
      const vOut = [], iOut = [];
      const bark = [0.35, 0.25, 0.17], barkTop = [0.43, 0.31, 0.21];
      if (kind === 0) {
        // 0: Mediterrane Schirmpinie (hoher geschwungener Stamm + 3-stufige Schirmkrone)
        const hT = 7.4 * s, lx = 0.55 * s, lz = 0.25 * s;
        pushCyl(vOut, iOut, 0, -0.35 * s, 0, 0.39 * s, 0.24 * s, 0, hT, lx, lz, 10, bark, barkTop, 0.0, 0.28);
        const cB = [0.14, 0.26, 0.11], cM = [0.22, 0.40, 0.16], cT = [0.34, 0.50, 0.20];
        pushCanopyDome(vOut, iOut, lx, hT * 0.95, lz, 4.4 * s, 0.95 * s, 1.85 * s, 12, cB, cM, cT, 0.95);
        pushCanopyDome(vOut, iOut, lx * 0.4 - 1.1 * s, hT * 1.08, lz + 0.9 * s, 3.1 * s, 0.72 * s, 1.45 * s, 10, cB, cM, cT, 1.02);
        pushCanopyDome(vOut, iOut, lx + 1.2 * s, hT * 1.04, lz - 0.8 * s, 2.7 * s, 0.65 * s, 1.32 * s, 10, cB, cM, cT, 1.05);
      } else if (kind === 1) {
        // 1: Schlanke Toskanische Zypresse (4 organische Etagen)
        const hT = 10.4 * s;
        pushCyl(vOut, iOut, 0, -0.25 * s, 0, 0.22 * s, 0.10 * s, 0, hT * 0.35, 0, 0, 8, bark, bark, 0.0, 0.12);
        const cB = [0.10, 0.21, 0.12], cM = [0.15, 0.31, 0.17], cT = [0.24, 0.40, 0.21];
        pushCanopyDome(vOut, iOut, 0, hT * 0.26, 0, 1.18 * s, 1.05 * s, 2.6 * s, 10, cB, cM, cT, 0.38);
        pushCanopyDome(vOut, iOut, 0, hT * 0.50, 0, 1.06 * s, 1.05 * s, 2.7 * s, 10, cB, cM, cT, 0.68);
        pushCanopyDome(vOut, iOut, 0, hT * 0.72, 0, 0.82 * s, 0.90 * s, 2.4 * s, 10, cB, cM, cT, 0.92);
        pushCanopyDome(vOut, iOut, 0, hT * 0.90, 0, 0.46 * s, 0.60 * s, 1.9 * s, 8,  cB, cM, cT, 1.10);
      } else if (kind === 2) {
        // 2: Silbergruener Olivenbaum (knorriger Stamm + 3 Polster)
        const hT = 3.2 * s;
        const gBark = [0.43, 0.41, 0.37];
        pushCyl(vOut, iOut, 0, -0.25 * s, 0, 0.38 * s, 0.24 * s, 0, hT, 0.28 * s, 0.14 * s, 10, gBark, gBark, 0.0, 0.18);
        const cB = [0.24, 0.34, 0.21], cM = [0.39, 0.49, 0.32], cT = [0.55, 0.61, 0.43];
        pushCanopyDome(vOut, iOut, 0.25 * s, hT * 1.04, 0.12 * s, 2.75 * s, 1.05 * s, 1.75 * s, 12, cB, cM, cT, 0.72);
        pushCanopyDome(vOut, iOut, 1.35 * s, hT * 0.92, 0.60 * s, 1.95 * s, 0.85 * s, 1.35 * s, 10, cB, cM, cT, 0.80);
        pushCanopyDome(vOut, iOut, -1.05 * s, hT * 0.96, -0.75 * s, 1.85 * s, 0.80 * s, 1.25 * s, 10, cB, cM, cT, 0.82);
      } else if (kind === 3) {
        // 3: Alpine Bergfichte (5 dichte Nadel-Etagen)
        const hT = 11.4 * s;
        pushCyl(vOut, iOut, 0, -0.35 * s, 0, 0.33 * s, 0.11 * s, 0, hT * 0.55, 0, 0, 8, [0.28, 0.20, 0.14], [0.26, 0.19, 0.14], 0.0, 0.15);
        const cB = [0.09, 0.19, 0.11], cM = [0.14, 0.29, 0.16], cT = [0.22, 0.38, 0.20];
        for (let tier = 0; tier < 5; tier++) {
          const tf = tier / 4;
          const rT = (2.95 - tf * 1.95) * s;
          const yT = (2.2 + tf * 6.9) * s;
          pushCanopyDome(vOut, iOut, 0, yT, 0, rT, 0.48 * s, (2.5 - tf * 0.45) * s, 10, cB, cM, cT, 0.32 + tf * 0.72);
        }
      } else {
        // 4: Kuestenpalme - 3-teilig geschwungener Stamm + 9 gewoelbte doppelte 3D-Palmwedel!
        const hT = 8.4 * s;
        const pBark = [0.47, 0.38, 0.27];
        pushCyl(vOut, iOut, 0, -0.35 * s, 0, 0.35 * s, 0.27 * s, 0, hT * 0.36, 0.52 * s, 0.12 * s, 10, pBark, pBark, 0.0, 0.15);
        pushCyl(vOut, iOut, 0.52 * s, hT * 0.34, 0.12 * s, 0.27 * s, 0.21 * s, 0, hT * 0.34, 0.72 * s, 0.16 * s, 10, pBark, pBark, 0.15, 0.38);
        pushCyl(vOut, iOut, 1.24 * s, hT * 0.66, 0.28 * s, 0.21 * s, 0.16 * s, 0, hT * 0.34, 0.62 * s, 0.14 * s, 10, pBark, [0.41, 0.34, 0.24], 0.38, 0.64);
        const cx = 1.86 * s, cy = hT, cz = 0.42 * s;
        const fCol0 = [0.22, 0.42, 0.14], fCol1 = [0.34, 0.56, 0.19], fCol2 = [0.40, 0.62, 0.22];
        const nFronds = 9;
        for (let f = 0; f < nFronds; f++) {
          const fa = (f / nFronds) * Math.PI * 2;
          const ca = Math.cos(fa), sa = Math.sin(fa), px = -sa, pz = ca;
          const fLen = (3.55 + (f % 3) * 0.32) * s;
          const fW = 0.54 * s;
          const base = (vOut.length / 10) | 0;
          vOut.push(cx, cy, cz, 0, 1, 0, fCol0[0], fCol0[1], fCol0[2], 0.65);
          vOut.push(cx + ca * fLen * 0.36 - px * fW * 0.85, cy + 0.74 * s, cz + sa * fLen * 0.36 - pz * fW * 0.85, -px * 0.22, 0.94, -pz * 0.22, fCol1[0], fCol1[1], fCol1[2], 0.85);
          vOut.push(cx + ca * fLen * 0.36 + px * fW * 0.85, cy + 0.74 * s, cz + sa * fLen * 0.36 + pz * fW * 0.85,  px * 0.22, 0.94,  pz * 0.22, fCol1[0], fCol1[1], fCol1[2], 0.85);
          vOut.push(cx + ca * fLen * 0.72 - px * fW * 0.68, cy + 0.42 * s, cz + sa * fLen * 0.72 - pz * fW * 0.68, -px * 0.28, 0.88, -pz * 0.28, fCol1[0], fCol1[1], fCol1[2], 1.05);
          vOut.push(cx + ca * fLen * 0.72 + px * fW * 0.68, cy + 0.42 * s, cz + sa * fLen * 0.72 + pz * fW * 0.68,  px * 0.28, 0.88,  pz * 0.28, fCol1[0], fCol1[1], fCol1[2], 1.05);
          vOut.push(cx + ca * fLen, cy - 0.68 * s, cz + sa * fLen, ca * 0.45, 0.78, sa * 0.45, fCol2[0], fCol2[1], fCol2[2], 1.28);
          iOut.push(
            base, base + 1, base + 2, base, base + 2, base + 1,
            base + 1, base + 3, base + 2, base + 2, base + 3, base + 4,
            base + 1, base + 2, base + 3, base + 2, base + 4, base + 3,
            base + 3, base + 5, base + 4, base + 3, base + 4, base + 5
          );
        }
      }
      const vArr = new Float32Array(vOut), iArr = new Uint16Array(iOut);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, vArr, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iArr, gl.STATIC_DRAW);
      return { vbo, ibo, idxCount: iArr.length, vaoOwner: {} };
    };

    const protos = [buildProto(0), buildProto(1), buildProto(2), buildProto(3), buildProto(4)];

    // 8x8 Frustum-Zellen mit kompakten 8-Float-Instanzlisten je Baumart (CPU ~1 MB statt 56.28 MB GPU!)
    const rawCells = new Array(C * C);
    for (let i = 0; i < trees.count; i++) {
      const mx = trees.mx[i], mz = trees.mz[i];
      const cx = vfOwClamp(Math.floor((mx + VF_OW_HALF_M) / cellM), 0, C - 1);
      const cz = vfOwClamp(Math.floor((mz + VF_OW_HALF_M) / cellM), 0, C - 1);
      const ci = cz * C + cx;
      let cell = rawCells[ci];
      if (!cell) {
        cell = { lists: [[], [], [], [], []], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] };
        rawCells[ci] = cell;
      }
      const kind = (trees.kind[i] | 0) % 5;
      const wx = mx * s, wy = trees.yM[i] * s, wz = mz * s;
      const sc = trees.scale[i] || 1.0;
      const seed = vfOwHash2(i, kind * 17 + 3);
      const yaw = seed * Math.PI * 2;
      const tint = 0.88 + 0.24 * seed;
      cell.lists[kind].push(wx, wy, wz, sc, Math.cos(yaw), Math.sin(yaw), tint, 0);
      const bx = cell.box;
      if (wx < bx[0]) bx[0] = wx; if (wx > bx[3]) bx[3] = wx;
      if (wy < bx[1]) bx[1] = wy; if (wy > bx[4]) bx[4] = wy;
      if (wz < bx[2]) bx[2] = wz; if (wz > bx[5]) bx[5] = wz;
    }

    const cells = [];
    for (let ci = 0; ci < rawCells.length; ci++) {
      const rc = rawCells[ci];
      if (!rc) continue;
      const byKind = new Array(5);
      for (let k = 0; k < 5; k++) {
        byKind[k] = rc.lists[k].length ? new Float32Array(rc.lists[k]) : null;
      }
      cells.push({
        byKind,
        box: [rc.box[0] - 6 * s, rc.box[1] - 2 * s, rc.box[2] - 6 * s, rc.box[3] + 6 * s, rc.box[4] + 15 * s, rc.box[5] + 6 * s],
      });
    }

    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const instExt = (!gl2 && gl && typeof gl.getExtension === 'function') ? gl.getExtension('ANGLE_instanced_arrays') : null;
    const canInst = !!(gl2 || instExt);
    const maxInst = 6144;
    const instData = canInst ? new Float32Array(maxInst * 8) : null;
    let instVbo = null;
    if (canInst) {
      instVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
    }
    return { protos, cells, canInst, instExt, instVbo, instData, maxInst };
  }

  function vfOwWaldInstWeg(gl, O) {
    if (!O || !O.treeGpu) return;
    const tg = O.treeGpu;
    if (gl && !(gl.isContextLost && gl.isContextLost())) {
      try {
        if (tg.protos) {
          for (let i = 0; i < tg.protos.length; i++) {
            const pr = tg.protos[i];
            if (!pr) continue;
            if (typeof vfGl2VaoWeg === 'function' && pr.vaoOwner) vfGl2VaoWeg(gl, pr.vaoOwner);
            if (pr.vbo) gl.deleteBuffer(pr.vbo);
            if (pr.ibo) gl.deleteBuffer(pr.ibo);
          }
        }
        if (tg.instVbo) gl.deleteBuffer(tg.instVbo);
      } catch (e) { /* egal */ }
    }
    O.treeGpu = null;
  }

  // =========================================================================
  // 6. LAZY-STREAMING REGIONALER 3D-SZENEN-KACHELN (szene_chunks/c_tx_tz.bin)
  // =========================================================================

  function vfOwSzeneStreamUpdate(gl, O, auge) {
    if (!O || !O.szeneTiles || !O.szeneTiles.length || typeof fetch !== 'function') return;
    if (typeof VF !== 'undefined' && VF && (VF.umwPass || VF.spiegelPass)) return;
    if (O.szeneInFlight >= 2) return;

    const ax = auge ? auge[0] : 0, az = auge ? auge[2] : 0;
    const maxDistW = 2400 * VF_OW_MASSSTAB;
    const maxDist2 = maxDistW * maxDistW;

    const nowMs = Date.now();
    let bestTile = null, bestD2 = maxDist2;
    for (let i = 0; i < O.szeneTiles.length; i++) {
      const tile = O.szeneTiles[i];
      if (tile.state !== 'idle') continue;
      if (tile.retryAfter && nowMs < tile.retryAfter) continue;
      const d2 = typeof vfBoxDist2XZ === 'function'
        ? vfBoxDist2XZ(tile.box, ax, az)
        : ((ax < tile.box[0] ? tile.box[0] - ax : (ax > tile.box[3] ? ax - tile.box[3] : 0)) ** 2
          + (az < tile.box[2] ? tile.box[2] - az : (az > tile.box[5] ? az - tile.box[5] : 0)) ** 2);
      if (d2 < bestD2) { bestD2 = d2; bestTile = tile; }
    }

    if (!bestTile) return;
    bestTile.state = 'loading';
    O.szeneInFlight++;

    const scheduleRetry = () => {
      bestTile.retries = (bestTile.retries || 0) + 1;
      if (bestTile.retries < 3) {
        bestTile.state = 'idle';
        bestTile.retryAfter = Date.now() + 3000 * bestTile.retries;
      } else {
        bestTile.state = 'empty';
      }
    };

    fetch(bestTile.file, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) return null;
      return r.arrayBuffer();
    }).then((buf) => {
      O.szeneInFlight = Math.max(0, O.szeneInFlight - 1);
      if (O.disposed || !gl || (gl.isContextLost && gl.isContextLost())) {
        bestTile.state = 'empty';
        return;
      }
      if (!buf) {
        scheduleRetry();
        return;
      }
      if (buf.byteLength < 132) {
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
      O.szeneSchVer = (O.szeneSchVer || 0) + 1;
    }).catch(() => {
      O.szeneInFlight = Math.max(0, O.szeneInFlight - 1);
      scheduleRetry();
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
    // Riviera Supercars & GT-Cup (100 % lizenzsaubere Modelle)
    { id: 'gtr_r34',     name: 'Kurogane K34 Turbo',   speedMs: 25.0, wheelR: 0.33, halfL: 2.30, halfW: 0.90, heightM: 1.36, phaseFrac: 0.08, laneIds: ['tl_bay_scenic_1', 'tl_auto_cw_slow'],  roadIds: ['bay_shore_road', 'autostrada_ring'] },
    { id: 'countach89',  name: 'Torero Cuneo V12',     speedMs: 28.5, wheelR: 0.33, halfL: 2.10, halfW: 1.00, heightM: 1.07, phaseFrac: 0.31, laneIds: ['tl_faro_1', 'tl_grand_coast_2'],       roadIds: ['faro_island_loop', 'coastal_corniche'] },
    { id: 'corvettec8r', name: 'Vulture V8 Cup',       speedMs: 27.5, wheelR: 0.35, halfL: 2.32, halfW: 1.02, heightM: 1.15, phaseFrac: 0.14, laneIds: ['tl_grand_coast_1', 'tl_auto_cw_fast'], roadIds: ['coastal_corniche', 'autostrada_ring'] },
    // Riviera Classics & Offroad
    { id: 'kaefer',      name: 'Hansa Klassik Boxer',  speedMs: 14.5, wheelR: 0.30, halfL: 2.04, halfW: 0.79, heightM: 1.48, phaseFrac: 0.22, laneIds: ['tl_oldtown_cobble', 'tl_porto_ring_ccw'], roadIds: ['porto_oldtown_cobble', 'porto_corso_w'] },
    { id: 'baja',        name: 'Baja-Klassiker',       speedMs: 18.0, wheelR: 0.36, halfL: 2.00, halfW: 0.88, heightM: 1.54, phaseFrac: 0.55, laneIds: ['tl_canyon_1', 'tl_bay_scenic_2'],      roadIds: ['valle_rally_main', 'bay_shore_road'] },
    { id: 'caravelle',   name: 'Hansa Bus',            speedMs: 16.5, wheelR: 0.34, halfL: 2.30, halfW: 0.93, heightM: 1.94, phaseFrac: 0.42, laneIds: ['tl_alpine_grand_1', 'tl_vineyard_1'],  roadIds: ['passo_west_touge', 'vineyard_south'] },
    // Tourenwagen, Proto & Klassik
    { id: 'fmc_bmax',    name: 'FMC Kompakt',          speedMs: 19.5, wheelR: 0.31, halfL: 2.04, halfW: 0.88, heightM: 1.60, phaseFrac: 0.77, laneIds: ['tl_porto_ring_cw', 'tl_vineyard_2'],   roadIds: ['porto_via_porto_n', 'vineyard_ridge'] },
    { id: 'ferrari412p', name: 'Cavallo 67 Proto',     speedMs: 24.5, wheelR: 0.32, halfL: 2.10, halfW: 0.91, heightM: 0.98, phaseFrac: 0.86, laneIds: ['tl_canyon_2', 'tl_west_comm_2'],       roadIds: ['via_centrale', 'valle_rally_main'] },
    { id: 'capri_gr5',   name: 'FMC Gr. 5 Turbo',      speedMs: 23.5, wheelR: 0.33, halfL: 2.28, halfW: 0.98, heightM: 1.24, phaseFrac: 0.68, laneIds: ['tl_west_comm_1', 'tl_auto_ccw_fast'],  roadIds: ['via_centrale', 'autostrada_ring'] },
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
            const tC = vfOwTerrainHeightM(D, a[0], a[2]);
            const brC = vfOwBrueckePruefen(D, a[0], a[2], tC, a[1]);
            const tunC = vfOwTunnelPruefen(D, a[0], a[2], tC, a[1], true);
            if ((brC && brC.zM > tC + 1.0) || tunC || vfOwInGalerie(D, a[0], a[2]) || Math.abs(a[1] - tC) > 1.25) continue; // nicht auf Bruecke, Tunnel oder Galerie
            const prefSide = sp.side || 1;
            const sides = [prefSide, -prefSide];
            for (let si = 0; si < sides.length; si++) {
              const side = sides[si];
              const pmx = a[0] + rx * side * sideOff;
              const pmz = a[2] + rz * side * sideOff;
              const gSide = vfOwBoden(pmx * s, pmz * s);
              if (gSide.inWater || gSide.mat === 0 || gSide.zM < 0.5) continue;
              if (Math.abs(gSide.zM - tC) > 1.35) continue;
              const sideSlope = Math.sqrt(Math.max(0, 1 - gSide.ny * gSide.ny)) / Math.max(0.1, gSide.ny);
              if (sideSlope >= 0.22) continue;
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

  // ---- 6 Filmreferenz-3D-Blitzer-Saeulen (1 gemeinsamer VBO + 6 einzeln gecullte Instanz-Matrizen + dynamische Strobe-VBO) ----
  function vfOwBlitzerBauen(gl) {
    if (vfOwDaten && vfOwChalSt.dataRef !== vfOwDaten) vfOwChallengesBauen(vfOwDaten);
    const list = vfOwChalSt.blitzer;
    if (!list.length) return { blitzerShared: null, blitzerItems: [], blitzerDyn: null };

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

    // Einmalig im lokalen Koordinatensystem bauen (6x weniger VRAM + individuelles 260-m- & Frustum-Culling!)
    const F = { o: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], s };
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
    vfOwLfBevelBox(bucket, F, 0, 3.21, 0.16, 0.53, 0.055, 0.42, 0.20, colHood, 0.58, 0.94);
    vfOwLfBevelBox(bucket, F, -0.255, 2.98, 0.26, 0.035, 0.44, 0.22, 0.18, colHood, 0.56, 0.90);
    vfOwLfBevelBox(bucket, F,  0.255, 2.98, 0.26, 0.035, 0.44, 0.22, 0.18, colHood, 0.56, 0.90);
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

    const arr = new Float32Array(bucket.verts);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const blitzerShared = { vbo, count: (arr.length / 11) | 0, vaoOwner: {} };

    const blitzerItems = [];
    const dynBox = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const padXZ = 1.2 * s, padTop = 4.2 * s, padBot = 1.0 * s;
    for (let i = 0; i < list.length; i++) {
      const bz = list[i];
      const fX = bz.fwdX, fZ = bz.fwdZ;
      const rX = fZ, rZ = -fX; // Rechtshaendige Rotation (det = +1 statt Spiegelung!)
      const model = new Float32Array([
        rX, 0, rZ, 0,
        0,  1, 0,  0,
        fX, 0, fZ, 0,
        bz.xW, bz.yW, bz.zW, 1,
      ]);
      const box = [
        bz.xW - padXZ, bz.yW - padBot, bz.zW - padXZ,
        bz.xW + padXZ, bz.yW + padTop, bz.zW + padXZ,
      ];
      if (box[0] < dynBox[0]) dynBox[0] = box[0]; if (box[3] > dynBox[3]) dynBox[3] = box[3];
      if (box[1] < dynBox[1]) dynBox[1] = box[1]; if (box[4] > dynBox[4]) dynBox[4] = box[4];
      if (box[2] < dynBox[2]) dynBox[2] = box[2]; if (box[5] > dynBox[5]) dynBox[5] = box[5];
      blitzerItems.push({ bz, model, box });
    }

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
      box: dynBox,
    };
    vfOwChalSt.blitzerDynDirty = true;
    return { blitzerShared, blitzerItems, blitzerDyn };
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
      const rX = fZ, rZ = -fX; // Rechtshaendige Basis passend zu model (det = +1)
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

  // 1 gemeinsamer Detail-VBO (~360 KB statt 4.3 MB!) + 12 leichte Instanz-Matrizen & AABBs
  function vfOwKistenBauen(gl) {
    if (vfOwDaten && vfOwChalSt.dataRef !== vfOwDaten) vfOwChallengesBauen(vfOwDaten);
    const list = vfOwChalSt.kisten;
    if (!list.length) return { crateShared: null, crateItems: [] };
    const s = VF_OW_MASSSTAB;

    const unitBk = { verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] };
    vfOwKisteMeshInBucket(unitBk, { o: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], s });
    const arr = new Float32Array(unitBk.verts);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const crateShared = { vbo, count: (arr.length / 11) | 0, vaoOwner: {} };

    const items = [];
    const padXZ = 1.15 * s, padTop = 1.65 * s, padBot = 0.45 * s;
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
      const model = new Float32Array([
        Rv[0], Rv[1], Rv[2], 0,
        U[0],  U[1],  U[2],  0,
        Fv[0], Fv[1], Fv[2], 0,
        k.xW,  k.yW,  k.zW,  1,
      ]);
      items.push({
        crate: k,
        model,
        box: [k.xW - padXZ, k.yW - padBot, k.zW - padXZ, k.xW + padXZ, k.yW + padTop, k.zW + padXZ],
      });
    }
    return { crateShared, crateItems: items };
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

  // Hochgezogene Konstanten & Scratch-Puffer fuer 0 Per-Frame-Allokationen in vfOwSplitterMalen
  var VF_OW_SPLINTER_FACES = [
    [[-1,-1, 1], [ 1,-1, 1], [ 1, 1, 1], [-1, 1, 1], [ 0, 0, 1]],
    [[ 1,-1,-1], [-1,-1,-1], [-1, 1,-1], [ 1, 1,-1], [ 0, 0,-1]],
    [[ 1,-1, 1], [ 1,-1,-1], [ 1, 1,-1], [ 1, 1, 1], [ 1, 0, 0]],
    [[-1,-1,-1], [-1,-1, 1], [-1, 1, 1], [-1, 1,-1], [-1, 0, 0]],
    [[-1, 1, 1], [ 1, 1, 1], [ 1, 1,-1], [-1, 1,-1], [ 0, 1, 0]],
    [[-1,-1,-1], [ 1,-1,-1], [ 1,-1, 1], [-1,-1, 1], [ 0,-1, 0]],
  ];
  var VF_OW_SPLINTER_TRIS = [0, 1, 2, 0, 2, 3];
  var vfOwSplinterCorners = new Float32Array(12);

  function vfOwSplitterMalen(gl, O, SP, gl2, pidS) {
    const spl = vfOwChalSt.splinters;
    const D = O && O.splinterDyn;
    if (!D || !spl.length) return;

    const s = VF_OW_MASSSTAB;
    const out = D.data;
    const nDraw = Math.min(spl.length, D.maxSplinters);
    let ptr = 0;
    const faces = VF_OW_SPLINTER_FACES;
    const tris = VF_OW_SPLINTER_TRIS;
    const corners = vfOwSplinterCorners;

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

        for (let ci = 0; ci < 4; ci++) {
          const lx = fc[ci][0] * hx, ly = fc[ci][1] * hy, lz = fc[ci][2] * hz;
          const co = ci * 3;
          corners[co]     = cx + m00 * lx + m01 * ly + m02 * lz;
          corners[co + 1] = cy + m10 * lx + m11 * ly + m12 * lz;
          corners[co + 2] = cz + m20 * lx + m21 * ly + m22 * lz;
        }
        for (let ti = 0; ti < 6; ti++) {
          const co = tris[ti] * 3;
          out[ptr++] = corners[co]; out[ptr++] = corners[co + 1]; out[ptr++] = corners[co + 2];
          out[ptr++] = nx;          out[ptr++] = ny;              out[ptr++] = nz;
          out[ptr++] = uEnc;        out[ptr++] = vEnc;
          out[ptr++] = cr;          out[ptr++] = cg;              out[ptr++] = cb;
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
    if (VF.moto) {
      if (Number.isFinite(VF.moto.vx)) return Math.abs(VF.moto.vx) * 3.6;
      if (Number.isFinite(VF.vxW) || Number.isFinite(VF.vyW)) {
        return Math.hypot(VF.vxW || 0, VF.vyW || 0) * VF_OW_INV_MASSSTAB * 3.6;
      }
      return 0;
    }
    if (VF.hubschrauber || VF.flieger) {
      if (Number.isFinite(VF.vxW) || Number.isFinite(VF.vyW)) {
        return Math.hypot(VF.vxW || 0, VF.vyW || 0) * VF_OW_INV_MASSSTAB * 3.6;
      }
      return 0;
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
      const b = vfOwBodenIn(xW, zW, undefined, vfOwAglBodenTmp);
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
          vfOwFreischaltBanner(neu);
        } else {
          const bMax = st.blitzer.length > 3 ? Math.max(6, VF_OW_BLITZER_SPECS.length) : 3;
          vfOwToast(vfOwT('Blitzer!') + ' ' + speedDisp + ' km/h (' + st.blitzer.length + '/' + bMax + ')');
        }
        vfOwChalHudAktualisieren();
      } else {
        vfOwToast(vfOwT('Blitzer!') + ' ' + speedDisp + ' km/h');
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

      const bd = vfOwBodenIn(p.x * s, p.z * s, p.y, vfOwCrateBodenTmp);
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

    // 2. Spieler-Kollision mit unversehrten Holzkisten (<= 2 km/h solider Block, > 2 km/h zersplittern + leichter Holz-Bump!)
    if (typeof VF === 'undefined' || !VF || !VF.aktiv) return;
    if (vfOwSpielerAglM(VF.x, VF.y) >= 4.0) return;
    const kmh = vfOwSpielerKmh();

    const pmx = (VF.x || 0) * VF_OW_INV_MASSSTAB;
    const pmz = (VF.y || 0) * VF_OW_INV_MASSSTAB;
    const pRefYM = (VF.moto && Number.isFinite(VF.moto.worldZ)) ? VF.moto.worldZ
      : (Number.isFinite(VF.z) ? (VF.z * VF_OW_INV_MASSSTAB) : undefined);
    const pBdK = vfOwBodenIn(VF.x, VF.y, pRefYM, vfOwCrateBodenTmp);
    const pYM = (VF.moto && VF.moto.airborne && Number.isFinite(VF.moto.worldZ)) ? VF.moto.worldZ
      : ((VF.hubschrauber || VF.flieger) && Number.isFinite(VF.z)) ? (VF.z * VF_OW_INV_MASSSTAB)
      : (Number.isFinite(VF.z) ? Math.max(pBdK.zM, VF.z * VF_OW_INV_MASSSTAB) : pBdK.zM);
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
      const d2 = dx * dx + dz * dz;
      if (d2 > 2.35 * 2.35) continue;
      if (Math.abs(pYM - k.yM) >= 3.0) continue; // 3D-Hoehenpruefung gegen Viadukt-Durchgriffe

      if (kmh <= 2.0) {
        // Kriechtempo / Parken: kein Durchfahren durch unversehrte Holzkisten!
        const minR = VF.moto ? 1.45 : 1.85;
        if (d2 < minR * minR) {
          const d = Math.sqrt(d2);
          const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
          const pen = minR - d + 0.02;
          VF.x += nx * pen * s;
          VF.y += nz * pen * s;
          vfOwImpulsAnwenden(nx, nz, k.mx + nx * 0.65, k.mz + nz * 0.65, 3, null, 0);
        }
        continue;
      }

      k.smashed = true;
      vfOwKistenSplitterSpawnen(k, pVxM, pVzM);
      // Sanfter spuerbarer Holz-Bump (6% Geschwindigkeitsabzug statt Null-Widerstand)
      if (Number.isFinite(VF.vxW)) VF.vxW *= 0.94;
      if (Number.isFinite(VF.vyW)) VF.vyW *= 0.94;
      if (VF.lp && Number.isFinite(VF.lp.vx)) VF.lp.vx *= 0.94;
      if (VF.moto && Number.isFinite(VF.moto.vx)) VF.moto.vx *= 0.94;
      if (typeof physEngine !== 'undefined' && physEngine && physEngine.state && Number.isFinite(physEngine.state.speedKmh)) {
        physEngine.state.speedKmh *= 0.94;
      }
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
          vfOwFreischaltBanner(neu);
        } else {
          const kMax = st.kisten.length > 3 ? Math.max(12, VF_OW_KISTEN_SPECS.length) : 3;
          vfOwToast(vfOwT('Holzkiste zerstört!') + ' (' + st.kisten.length + '/' + kMax + ')');
        }
        vfOwChalHudAktualisieren();
      } else {
        vfOwToast(vfOwT('Holzkiste zerstört!'));
      }
    }
  }

  // ---- 9 Live Roaming Unique Sketchfab Hero Cars (deterministische MP-Synchronisation + Kurventempo!) ----
  function vfOwHeroUhrMs() {
    if (typeof im !== 'undefined' && im && im.an && im.raum) {
      const cfReady = (typeof imCf !== 'undefined' && imCf && imCf.clockReady);
      if (cfReady && typeof imCfJetzt === 'function') {
        const t = imCfJetzt();
        if (Number.isFinite(t)) return t;
      }
      if (typeof imRennenServerJetzt === 'function') {
        const t = imRennenServerJetzt();
        if (Number.isFinite(t)) return t;
      }
      if (typeof imCfJetzt === 'function') {
        const t = imCfJetzt();
        if (Number.isFinite(t)) return t;
      }
    }
    if (typeof mp !== 'undefined' && mp && mp.an) {
      if (typeof mgHostJetzt === 'function') {
        const t = mgHostJetzt();
        if (Number.isFinite(t)) return t;
      }
      return Date.now() + (Number.isFinite(mp.offset) ? mp.offset : 0);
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
    const nSeg = Math.max(1, n - 1);
    const px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n), cumS = new Float32Array(n);
    const vProf = new Float32Array(n), cumT = new Float32Array(n);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      px[i] = pts[i][0]; py[i] = pts[i][1]; pz[i] = pts[i][2];
      if (i > 0) acc += Math.hypot(px[i] - px[i - 1], py[i] - py[i - 1], pz[i] - pz[i - 1]);
      cumS[i] = acc;
    }

    // Deterministisches Kruemmungs-Geschwindigkeitsprofil (max. ~0.85 g Querbeschleunigung, 100 % MP-identisch!)
    const vMax = Number.isFinite(spec.speedMs) && spec.speedMs > 3 ? spec.speedMs : 20.0;
    const aLatMax = 8.3; // ~0.85 g
    const aAcc = 4.6;
    const aBrk = 7.4;
    for (let i = 0; i < nSeg; i++) {
      const iPrev = (i - 1 + nSeg) % nSeg;
      const iNext = (i + 1) % nSeg;
      const dx0 = px[i] - px[iPrev], dz0 = pz[i] - pz[iPrev];
      const dx1 = px[iNext] - px[i], dz1 = pz[iNext] - pz[i];
      const l0 = Math.hypot(dx0, dz0), l1 = Math.hypot(dx1, dz1);
      if (l0 > 0.2 && l1 > 0.2) {
        const dot = vfOwClamp((dx0 * dx1 + dz0 * dz1) / (l0 * l1), -1, 1);
        const ang = Math.acos(dot);
        const ds = Math.max(1.5, 0.5 * (l0 + l1));
        const kappa = ang / ds;
        const vCorner = kappa > 1e-4 ? Math.sqrt(aLatMax / kappa) : vMax;
        vProf[i] = vfOwClamp(vCorner, 6.2, vMax);
      } else {
        vProf[i] = vMax;
      }
    }
    vProf[nSeg] = vProf[0];

    // 2x Vorwaerts- (Beschleunigung) & Rueckwaerts-Pass (Anbremsen) um den geschlossenen Ring
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nSeg; i++) {
        const ni = (i + 1) % nSeg;
        const segL = Math.max(0.1, cumS[i + 1] - cumS[i]);
        const vLim = Math.sqrt(vProf[i] * vProf[i] + 2 * aAcc * segL);
        if (vLim < vProf[ni]) vProf[ni] = vLim;
      }
      for (let i = nSeg - 1; i >= 0; i--) {
        const ni = (i + 1) % nSeg;
        const segL = Math.max(0.1, cumS[i + 1] - cumS[i]);
        const vLim = Math.sqrt(vProf[ni] * vProf[ni] + 2 * aBrk * segL);
        if (vLim < vProf[i]) vProf[i] = vLim;
      }
    }
    vProf[nSeg] = vProf[0];

    let tAcc = 0;
    cumT[0] = 0;
    for (let i = 0; i < nSeg; i++) {
      const segL = Math.max(0.05, cumS[i + 1] - cumS[i]);
      const vAvg = Math.max(4.5, 0.5 * (vProf[i] + vProf[i + 1]));
      tAcc += segL / vAvg;
      cumT[i + 1] = tAcc;
    }

    return { n, px, py, pz, cumS, vProf, cumT, totalLen: Math.max(10, acc), totalTime: Math.max(1.0, tAcc) };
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
    const vProf = rt.vProf ? (rt.vProf[lo] + (rt.vProf[hi] - rt.vProf[lo]) * t) : 18.0;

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
    return { mx, yM, mz, tx, tz, hDeg, vProf };
  }

  function vfOwHeroTimeToS(rt, tIn) {
    const T = rt.totalTime;
    let tt = tIn % T;
    if (tt < 0) tt += T;
    const cumT = rt.cumT;
    let lo = 0, hi = rt.n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cumT[mid] <= tt) lo = mid; else hi = mid;
    }
    const dtSeg = cumT[hi] - cumT[lo];
    const f = dtSeg > 1e-6 ? vfOwClamp((tt - cumT[lo]) / dtSeg, 0, 1) : 0;
    return {
      s: rt.cumS[lo] + (rt.cumS[hi] - rt.cumS[lo]) * f,
      v: rt.vProf[lo] + (rt.vProf[hi] - rt.vProf[lo]) * f,
    };
  }

  function vfOwHeroInit(D) {
    if (!D) return;
    const list = [];
    const out = [];
    for (let i = 0; i < VF_OW_HERO_SPECS.length; i++) {
      const sp = VF_OW_HERO_SPECS[i];
      const route = vfOwHeroRouteBauen(D, sp);
      const phase0 = route.totalLen * sp.phaseFrac;
      const phaseT0 = route.totalTime * sp.phaseFrac;
      const hero = {
        id: sp.id,
        name: sp.name,
        speedMs: sp.speedMs,
        wheelR: sp.wheelR,
        halfL: sp.halfL || 2.2,
        halfW: sp.halfW || 0.96,
        heightM: sp.heightM || 1.45,
        route,
        phase0,
        phaseT0,
        sOffset: 0,
        vNow: sp.speedMs,
        rad: 0,
        lenk: 0,
        bremse: false,
        mx: 0, yM: 0, mz: 0, hDeg: 0,
        prevYM: undefined,
        tx: 0, tz: -1,
        shoved: false,
        shovedByPlayer: false,
        shoveT: 0,
        shoveVx: 0,
        shoveVz: 0,
        shoveYawRate: 0,
        shoveOffDist: 0,
        takedownReported: false,
        recovering: false,
        recoverT: 0,
        recStartX: 0, recStartZ: 0, recStartH: 0,
        sActual: phase0,
      };
      list.push(hero);
      out.push({ id: sp.id, x: 0, y: 0, z: 0, yM: 0, h: 0, kmh: sp.speedMs * 3.6, rad: 0, lenk: 0, bremse: false });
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
    const pSpd = Math.hypot(pVxM, pVzM);
    let pYM = 0;
    if (hasPlayer) {
      const pRefYM = (VF.moto && Number.isFinite(VF.moto.worldZ)) ? VF.moto.worldZ
        : (Number.isFinite(VF.z) ? (VF.z * VF_OW_INV_MASSSTAB) : undefined);
      const pBd = vfOwBodenIn(VF.x, VF.y, pRefYM, vfOwHeroBodenTmp);
      pYM = (VF.moto && VF.moto.airborne && Number.isFinite(VF.moto.worldZ)) ? VF.moto.worldZ
        : (Number.isFinite(VF.z) ? Math.max(pBd.zM, VF.z * VF_OW_INV_MASSSTAB) : pBd.zM);
    }
    const trafList = (typeof vfVerkehrSt !== 'undefined' && vfVerkehrSt && Array.isArray(vfVerkehrSt.activeList))
      ? vfVerkehrSt.activeList : null;
    const inGrace = vfOwTeleportGraceAktiv();

    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      const rt = h.route;
      const len = rt.totalLen;
      const baseSample = vfOwHeroTimeToS(rt, h.phaseT0 + tSec);
      const sBase = baseSample.s;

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

        const bGnd = vfOwBodenIn(h.mx * s, h.mz * s, h.prevYM !== undefined ? h.prevYM : h.yM, vfOwHeroBodenTmp);
        const rawBaseY = bGnd.zM - (bGnd.surfLift || 0);
        h.prevYM = rawBaseY;
        h.yM = Math.max(-0.25, rawBaseY + ((bGnd.onBridge || bGnd.inTunnel) ? 0.055 : (bGnd.onRoad ? 0.098 : 0.04)));

        // Takedown NUR wenn Spieler aktiv gerammt hat + Hero von der Strasse gedraengt + >= 2.2 m off-spline!
        if (!h.takedownReported && h.shovedByPlayer && !bGnd.onRoad && h.shoveOffDist >= 2.2) {
          h.takedownReported = true;
          vfCcTakedownMelden('hero_' + h.id);
        }
        h.rad += (h.vNow * dts) / h.wheelR;
        if (h.shoveT <= 0) {
          h.shoved = false;
          h.shovedByPlayer = false;
          h.shoveOffDist = 0;
          h.takedownReported = false;
          // Sanfte Rueckkehr auf die Spur (ohne ploetzlichen Teleport-Sprung im Sichtfeld!)
          const dPlayer = hasPlayer ? Math.hypot(h.mx - pmx, h.mz - pmz) : 999;
          if (dPlayer > 135) {
            h.sOffset = 0;
            h.vNow = baseSample.v;
            h.recovering = false;
          } else {
            let diffS = h.sActual - sBase;
            if (diffS > len * 0.5) diffS -= len;
            if (diffS < -len * 0.5) diffS += len;
            h.sOffset = vfOwClamp(diffS, -len * 0.45, len * 0.45);
            h.recovering = true;
            h.recoverT = 0;
            h.recStartX = h.mx;
            h.recStartZ = h.mz;
            h.recStartH = h.hDeg;
          }
        }
      } else if (h.recovering && dts > 0) {
        h.recoverT += dts;
        const frac = vfOwSmooth(h.recoverT / 1.8);
        const curS = ((sBase + h.sOffset) % len + len) % len;
        const smp = vfOwHeroRouteSample(rt, curS);
        h.vNow = Math.min(smp.vProf, h.vNow + 4.5 * dts);
        h.sOffset = vfOwClamp(h.sOffset + (h.vNow - baseSample.v) * dts, -len * 0.45, len * 0.45);
        h.mx = h.recStartX + (smp.mx - h.recStartX) * frac;
        h.mz = h.recStartZ + (smp.mz - h.recStartZ) * frac;
        const dhR = vfOwWinkelDiff(h.recStartH, smp.hDeg);
        h.hDeg = h.recStartH + dhR * frac;
        const hRad = h.hDeg * Math.PI / 180;
        h.tx = Math.sin(hRad); h.tz = -Math.cos(hRad);
        const bdR = vfOwBodenIn(h.mx * s, h.mz * s, h.prevYM !== undefined ? h.prevYM : smp.yM, vfOwHeroBodenTmp);
        const rawBaseR = bdR.zM - (bdR.surfLift || 0);
        h.prevYM = rawBaseR;
        h.yM = rawBaseR + ((bdR.onBridge || bdR.inTunnel) ? 0.055 : (bdR.onRoad ? 0.098 : 0.04));
        h.bremse = false;
        h.lenk = vfOwClamp(dhR * Math.PI / 180 * 0.35, -0.45, 0.45);
        h.rad += (h.vNow * dts) / h.wheelR;
        h.sActual = curS;
        if (frac >= 0.999) h.recovering = false;
      } else {
        const curS = ((sBase + h.sOffset) % len + len) % len;
        const smp = vfOwHeroRouteSample(rt, curS);
        const aheadSmp = vfOwHeroRouteSample(rt, curS + 14.0);
        const bd = vfOwBodenIn(smp.mx * s, smp.mz * s, h.prevYM !== undefined ? h.prevYM : smp.yM, vfOwHeroBodenTmp);
        const rawBaseG = bd.zM - (bd.surfLift || 0);
        h.prevYM = rawBaseG;
        const yGround = rawBaseG + ((bd.onBridge || bd.inTunnel) ? 0.055 : (bd.onRoad ? 0.098 : 0.04));
        const vCurve = smp.vProf;

        // Dynamischer Brems-Lookahead + Vertikalpruefung + KI-Verkehr-Ausweichen
        const lookAhead = Math.max(14, (h.vNow * h.vNow) / 18 + 8);
        let brakeNow = (aheadSmp.vProf < vCurve - 1.5);
        let hardBlock = false;
        const rxH = -smp.tz, rzH = smp.tx;

        if (hasPlayer && Math.abs(yGround - pYM) < 2.8) {
          const dx = pmx - smp.mx, dz = pmz - smp.mz;
          const dist2 = dx * dx + dz * dz;
          const checkR = lookAhead + h.halfL + 3.0;
          if (dist2 < checkR * checkR) {
            const ahead = dx * smp.tx + dz * smp.tz;
            const lat = Math.abs(dx * rxH + dz * rzH);
            if (ahead > -h.halfL && ahead <= lookAhead && lat < (h.halfW + 1.45)) {
              brakeNow = true;
              hardBlock = true;
            }
            // Exakte per-Hero OBB-Kollision statt fixer 2.55-m-Kugel
            const localZ = dx * smp.tx + dz * smp.tz;
            const localX = dx * rxH + dz * rzH;
            const cx = vfOwClamp(localX, -h.halfW, h.halfW);
            const cz = vfOwClamp(localZ, -h.halfL, h.halfL);
            const ox = localX - cx, oz = localZ - cz;
            const pR = VF.moto ? 0.85 : 1.12;
            const oD2 = ox * ox + oz * oz;
            if (oD2 < pR * pR && dts > 0) {
              let lnx = 0, lnz = 0, pen = 0;
              if (oD2 > 1e-8) {
                const od = Math.sqrt(oD2);
                pen = pR - od; lnx = ox / od; lnz = oz / od;
              } else {
                const pX = h.halfW - Math.abs(localX), pZ = h.halfL - Math.abs(localZ);
                if (pX < pZ) { lnx = localX >= 0 ? 1 : -1; pen = pX + pR; }
                else { lnz = localZ >= 0 ? 1 : -1; pen = pZ + pR; }
              }
              let nx = rxH * lnx + smp.tx * lnz;
              let nz = rzH * lnx + smp.tz * lnz;
              const nl = Math.hypot(nx, nz) || 1;
              nx /= nl; nz /= nl; // Hero -> Spieler
              VF.x += nx * (pen * 0.55) * s;
              VF.y += nz * (pen * 0.55) * s;
              // Realer physikalischer Kollisionsimpuls auf den Spieler beim Hero-Kontakt!
              vfOwImpulsAnwenden(nx, nz, smp.mx + rxH * cx + smp.tx * cz, smp.mz + rzH * cx + smp.tz * cz, 2, null, 0);

              const rvx = pVxM - smp.tx * h.vNow;
              const rvz = pVzM - smp.tz * h.vNow;
              const closingDot = rvx * (-nx) + rvz * (-nz);
              const playerRam = (!inGrace && pSpd >= 7.0 && closingDot > 3.5);
              if (playerRam) {
                let dirX = -nx * 0.65 + (pVxM / pSpd) * 0.35;
                let dirZ = -nz * 0.65 + (pVzM / pSpd) * 0.35;
                const dl = Math.hypot(dirX, dirZ) || 1;
                dirX /= dl; dirZ /= dl;
                const relSpd = Math.hypot(rvx, rvz);
                const shSpd = vfOwClamp(7.5 + relSpd * 0.45, 7.5, 15.0);
                h.shoved = true;
                h.shovedByPlayer = true;
                h.shoveT = 4.5;
                h.shoveVx = dirX * shSpd;
                h.shoveVz = dirZ * shSpd;
                h.shoveYawRate = ((i & 1) ? 1 : -1) * 3.4;
                h.sActual = curS;
                h.mx = smp.mx; h.mz = smp.mz; h.yM = yGround; h.hDeg = smp.hDeg;
                h.bremse = true;
                vfOwRumble(0.5, 0.35, 120);
              } else {
                // Kein aktiver Rammstoss (z. B. 0 km/h Parken / Teleport-Grace): Hero bremst nur sauber ab!
                h.vNow = Math.min(h.vNow, 1.5);
                brakeNow = true;
                hardBlock = true;
              }
            }
          }
        }

        // Hero-vs-Hero Ausweichen (verhindert Ineinanderfahren auf gemeinsamen Strassenabschnitten!)
        if (!h.shoved && !hardBlock) {
          const hCheckR2 = (lookAhead + h.halfL + 5.0) * (lookAhead + h.halfL + 5.0);
          for (let ji = 0; ji < list.length; ji++) {
            if (ji === i) continue;
            const oh = list[ji];
            if (!oh || Math.abs(oh.yM - yGround) > 2.8) continue;
            const dx = oh.mx - smp.mx, dz = oh.mz - smp.mz;
            if (dx * dx + dz * dz > hCheckR2) continue;
            const ahead = dx * smp.tx + dz * smp.tz;
            if (ahead <= 0.5 || ahead > lookAhead) continue;
            const lat = Math.abs(dx * rxH + dz * rzH);
            if (lat < h.halfW + oh.halfW + 0.55) {
              brakeNow = true;
              hardBlock = true;
              break;
            }
          }
        }

        // Aktive KI-Verkehrsfahrzeuge voraus erkennen, damit Hero Cars nicht durch Verkehr geistern
        if (!h.shoved && !hardBlock && trafList && trafList.length) {
          const checkR2 = (lookAhead + h.halfL + 6.0) * (lookAhead + h.halfL + 6.0);
          for (let ti = 0; ti < trafList.length; ti++) {
            const tc = trafList[ti];
            if (!tc || tc.fade < 0.25) continue;
            if (Math.abs(tc.yM - yGround) > 2.8) continue;
            const dx = tc.xM - smp.mx, dz = tc.zM - smp.mz;
            if (dx * dx + dz * dz > checkR2) continue;
            const ahead = dx * smp.tx + dz * smp.tz;
            if (ahead <= 0 || ahead > lookAhead) continue;
            const lat = Math.abs(dx * rxH + dz * rzH);
            const tcW = tc.slot ? tc.slot.halfW : 1.0;
            if (lat < h.halfW + tcW + 0.55) {
              brakeNow = true;
              hardBlock = true;
              break;
            }
          }
        }

        if (!h.shoved) {
          h.bremse = brakeNow;
          if (dts > 0) {
            if (hardBlock) {
              h.vNow = Math.max(0, h.vNow - 15.0 * dts);
              h.sOffset = vfOwClamp(h.sOffset + (h.vNow - baseSample.v) * dts, -len * 0.45, len * 0.45);
            } else if (Math.abs(h.sOffset) > 0.05 || Math.abs(h.vNow - vCurve) > 0.20) {
              const vTgt = vfOwClamp(vCurve - h.sOffset * 0.40, Math.min(6.0, vCurve * 0.65), Math.min(h.speedMs * 1.18, vCurve * 1.22));
              h.vNow += vfOwClamp((vTgt - h.vNow) * 2.4, -7.5, 5.0) * dts;
              h.sOffset = vfOwClamp(h.sOffset + (h.vNow - baseSample.v) * dts, -len * 0.45, len * 0.45);
              if (Math.abs(h.sOffset) < 0.05 && Math.abs(h.vNow - vCurve) < 0.25) {
                h.sOffset = 0; h.vNow = vCurve;
              }
            } else {
              h.vNow = vCurve;
            }
            h.rad += (h.vNow * dts) / h.wheelR;
          } else {
            h.vNow = vCurve;
            h.rad = (curS / h.wheelR) % (Math.PI * 2000);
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
      o.yM = h.yM;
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

  // ---- 6B. COSTA CORSA MITTELMEER-STEINSCHEUNEN & 5 SCHEUNENFUND-KLASSIKER ----
  function vfOwScheunenInit(D) {
    const list = [];
    const barns = (D && D.barnManifest && Array.isArray(D.barnManifest.barns)) ? D.barnManifest.barns : [];
    const s = VF_OW_MASSSTAB;
    const st = vfCcStateHolen();
    const parkLoc = (D && D.barnManifest && Array.isArray(D.barnManifest.carParkingLocal) && D.barnManifest.carParkingLocal.length === 3)
      ? D.barnManifest.carParkingLocal : [0.0, 0.0, -1.0];
    for (let i = 0; i < barns.length; i++) {
      const b = barns[i];
      if (!b || !b.id || !b.autoId) continue;
      const mx = +b.x || 0, mz = +b.z || 0;
      const yM = (D && D.heightM) ? vfOwTerrainHeightM(D, mx, mz) : (+b.yM || 0);
      const hDeg = Number.isFinite(+b.hDeg) ? +b.hDeg : 0;
      const rad = hDeg * Math.PI / 180;
      const sinR = Math.sin(rad), cosR = Math.cos(rad);
      // vfLage Konvention: lokal +X = (-cosR, 0, -sinR), lokal +Z = (sinR, 0, -cosR)
      const carMx = mx + parkLoc[0] * (-cosR) + parkLoc[2] * sinR;
      const carMz = mz + parkLoc[0] * (-sinR) + parkLoc[2] * (-cosR);
      const carYM = yM + (parkLoc[1] || 0);
      const th = Math.PI - rad;
      const ct = Math.cos(th), stH = Math.sin(th);
      const xW = mx * s, yW = yM * s, zW = mz * s;
      const model = new Float32Array([
        ct,  0, -stH, 0,
        0,   1,  0,   0,
        stH, 0,  ct,  0,
        xW,  yW, zW,  1,
      ]);
      const padXZ = 9.5 * s;
      list.push({
        id: b.id,
        autoId: b.autoId,
        autoName: b.autoName || b.autoId,
        region: b.region || '',
        hint: b.hint || '',
        mx, yM, mz, hDeg, sinR, cosR,
        xW, yW, zW,
        carMx, carYM, carMz,
        carXW: carMx * s, carYW: carYM * s, carZW: carMz * s,
        model,
        box: [xW - padXZ, yW - 2.5 * s, zW - padXZ, xW + padXZ, yW + 7.2 * s, zW + padXZ],
        discovered: Array.isArray(st.scheunen) && st.scheunen.indexOf(b.id) >= 0,
      });
    }
    vfOwScheunenSt.list = list;
    vfOwScheunenSt.carsOut = [];
    vfOwScheunenSt.dataRef = D || null;
  }

  function vfOwScheunenDaten() {
    if (vfOwDaten && vfOwScheunenSt.dataRef !== vfOwDaten) vfOwScheunenInit(vfOwDaten);
    return vfOwScheunenSt.list;
  }

  function vfOwScheunenAutosListe() {
    if (vfOwDaten && vfOwScheunenSt.dataRef !== vfOwDaten) {
      vfOwScheunenInit(vfOwDaten);
      vfOwScheunenSt.cacheKey = '';
    }
    const list = vfOwScheunenSt.list;
    const out = vfOwScheunenSt.carsOut;
    const st = vfCcStateHolen();
    const key = Array.isArray(st.scheunen) ? st.scheunen.join(',') : '';
    if (vfOwScheunenSt.cacheKey === key && out._builtFor === vfOwScheunenSt.dataRef) return out;
    out.length = 0;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const disc = Array.isArray(st.scheunen) && st.scheunen.indexOf(b.id) >= 0;
      b.discovered = disc;
      if (disc) continue;
      out.push({
        id: b.autoId,
        barnId: b.id,
        x: b.carXW,
        y: b.carZW,
        z: b.carYW,
        yM: b.carYM,
        h: b.hDeg,
        kmh: 0,
        rad: 0,
        lenk: 0,
        bremse: false,
      });
    }
    vfOwScheunenSt.cacheKey = key;
    out._builtFor = vfOwScheunenSt.dataRef;
    return out;
  }

  function vfOwScheunenBauen(gl, D) {
    if (D && vfOwScheunenSt.dataRef !== D) vfOwScheunenInit(D);
    const items = vfOwScheunenSt.list;
    if (!D || !D.barnMeta || !D.barnBin || !items.length) return { barnShared: null, barnItems: items };
    const meta = D.barnMeta;
    const buf = D.barnBin;
    const s = VF_OW_MASSSTAB;
    const indexAb = meta.indexAb | 0;
    const teile = Array.isArray(meta.teile) ? meta.teile : [];
    const totalVerts = meta.ecken | 0;
    const totalIdx = meta.indizes | 0;
    if (!totalVerts || !totalIdx || indexAb <= 0 || buf.byteLength < indexAb + totalIdx * 2 || totalVerts > 65535) {
      return { barnShared: null, barnItems: items };
    }
    // Indexierte Uebergabe (23.851 Verts + Uint16 IBO statt 46.836 entpackter Dreieckssuppen-Verts -> ~50% weniger VRAM & Vertex-Last!)
    const f32 = vfOwReadF32LE(buf.slice(0, indexAb));
    const u16 = vfOwReadU16LE(buf.slice(indexAb));
    const verts = new Float32Array(totalVerts * 11);
    const idxOut = new Uint16Array(totalIdx);
    let idxPtr = 0;

    for (let ti = 0; ti < teile.length; ti++) {
      const tp = teile[ti];
      const e0 = tp.ecke0 | 0;
      const eN = tp.ecken | 0;
      const i0 = tp.index0 | 0;
      const iN = tp.indizes | 0;
      const isLamp = tp.rolle === 'scheinwerfer' || Array.isArray(tp.emissive);
      const em = Array.isArray(tp.emissive) ? tp.emissive : [1.0, 0.72, 0.30];
      for (let v = 0; v < eN; v++) {
        const vi = e0 + v;
        if (vi >= totalVerts) break;
        const o = vi * 8;
        const wp = vi * 11;
        verts[wp]     = f32[o] * s;
        verts[wp + 1] = f32[o + 1] * s;
        verts[wp + 2] = f32[o + 2] * s;
        verts[wp + 3] = f32[o + 3];
        verts[wp + 4] = f32[o + 4];
        verts[wp + 5] = f32[o + 5];
        if (isLamp) {
          verts[wp + 6] = -0.85;
          verts[wp + 7] = 2.75;
          verts[wp + 8] = em[0];
          verts[wp + 9] = em[1];
          verts[wp + 10] = em[2];
        } else {
          verts[wp + 6] = f32[o + 6];
          verts[wp + 7] = f32[o + 7];
          verts[wp + 8] = 1.0;
          verts[wp + 9] = 1.0;
          verts[wp + 10] = 1.0;
        }
      }
      for (let k = 0; k < iN; k++) {
        idxOut[idxPtr++] = e0 + u16[i0 + k];
      }
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxPtr === totalIdx ? idxOut : idxOut.subarray(0, idxPtr), gl.STATIC_DRAW);
    return {
      barnShared: { vbo, ibo, idxCount: idxPtr, count: idxPtr, vaoOwner: {} },
      barnItems: items,
    };
  }

  function vfOwScheunenSchritt(dt) {
    const D = vfOwDaten;
    if (!D || typeof VF === 'undefined' || !VF || !VF.aktiv) return;
    if (vfOwScheunenSt.dataRef !== D) vfOwScheunenInit(D);
    const list = vfOwScheunenSt.list;
    if (!list.length) return;
    const s = VF_OW_MASSSTAB;
    const pmx = (VF.x || 0) * VF_OW_INV_MASSSTAB;
    const pmz = (VF.y || 0) * VF_OW_INV_MASSSTAB;
    const isGround = !VF.hubschrauber && !VF.flieger;
    const pYM = isGround
      ? vfOwTerrainHeightM(D, pmx, pmz)
      : (Number.isFinite(VF.z) ? (VF.z * VF_OW_INV_MASSSTAB) : vfOwTerrainHeightM(D, pmx, pmz));
    const st = vfCcStateHolen();

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const dx = pmx - b.mx, dz = pmz - b.mz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 36 * 36) continue;

      const lx = dx * (-b.cosR) + dz * (-b.sinR);
      const lz = dx * b.sinR + dz * (-b.cosR);

      // 1. Scheunenfund-Entdeckung: im Innenraum (<= 9.5 m) oder frontseitig vor dem offenen Tor (lz > -0.5, <= 15.5 m)
      if (!b.discovered && Math.abs(pYM - b.yM) < 8.5
        && (d2 <= 9.5 * 9.5 || (lz > -0.5 && d2 <= 15.5 * 15.5 && Math.abs(lx) < 9.5))) {
        if (!Array.isArray(st.scheunen)) st.scheunen = [];
        if (st.scheunen.indexOf(b.id) < 0) st.scheunen.push(b.id);
        b.discovered = true;
        vfOwScheunenSt.cacheKey = '';
        const neu = vfCcPruefeFreischaltungen(st, 'scheune');
        vfCcSpeichern();
        vfOwFanfareTon();
        vfOwRumble(0.55, 0.45, 220);
        if (neu.length) vfOwFreischaltBanner(neu);
        else vfOwBannerZeigen(b.autoName + ' ' + vfOwT('freigeschaltet'), true, 3600);
        vfOwChalHudAktualisieren();
      }

      // 2. Geparktes Scheunenfund-Klassiker-Auto: solide OBB-Kollision solange unentdeckt (Steinwaende liegen direkt in D.colGrid!)
      if (!b.discovered && isGround && d2 < 9.0 * 9.0 && Math.abs(pYM - b.carYM) < 3.0) {
        const cdx = pmx - b.carMx, cdz = pmz - b.carMz;
        const clx = cdx * (-b.cosR) + cdz * (-b.sinR);
        const clz = cdx * b.sinR + cdz * (-b.cosR);
        const hwC = 0.96, hlC = 2.20, pR = VF.moto ? 0.65 : 0.95;
        const cx = vfOwClamp(clx, -hwC, hwC), cz = vfOwClamp(clz, -hlC, hlC);
        const ox = clx - cx, oz = clz - cz;
        const oD2 = ox * ox + oz * oz;
        if (oD2 < pR * pR) {
          let lnx = 0, lnz = 0, pen = 0;
          if (oD2 > 1e-8) {
            const od = Math.sqrt(oD2);
            pen = pR - od; lnx = ox / od; lnz = oz / od;
          } else {
            const pX = hwC - Math.abs(clx), pZ = hlC - Math.abs(clz);
            if (pX < pZ) { lnx = clx >= 0 ? 1 : -1; pen = pX + pR; }
            else { lnz = clz >= 0 ? 1 : -1; pen = pZ + pR; }
          }
          const nx = lnx * (-b.cosR) + lnz * b.sinR;
          const nz = lnx * (-b.sinR) + lnz * (-b.cosR);
          const nl = Math.hypot(nx, nz) || 1;
          VF.x += (nx / nl) * (pen + 0.02) * s;
          VF.y += (nz / nl) * (pen + 0.02) * s;
          vfOwImpulsAnwenden(nx / nl, nz / nl, b.carMx + cx * (-b.cosR) + cz * b.sinR, b.carMz + cx * (-b.sinR) + cz * (-b.cosR), 2, null, 0);
        }
      }
    }
  }

  // =========================================================================
  // 6E. VOLLSTAENDIGE 3D-RAUMGITTER-KOLLISIONSPHYSIK (BAEUME, GEBAEUDE,
  //     BRUECKEN-BRUESTUNGEN, TUNNELWAENDE, LEITPLANKEN, MASTEN, BLITZER)
  // =========================================================================
  // Material-IDs: 0=Stein/Gebaeude, 1=Beton/Bruecke/Tunnel, 2=Metall/Leitplanke, 3=Holz, 4=Baumstamm, 5=Reifenstapel
  var VF_OW_TREE_TRUNK_R = [0.44, 0.38, 0.48, 0.44, 0.38];   // Pinie, Zypresse, Olive, Fichte, Palme (m)
  var VF_OW_TREE_CANOPY_R = [3.4, 1.35, 2.35, 2.45, 2.15];   // Kronenradius fuer Luftfahrzeuge (m)
  var VF_OW_TREE_BASE_H = [11.5, 13.0, 7.2, 13.8, 10.2];     // Stamm+Kronenhoehe (m)
  var vfOwColLastFxAt = 0;
  var vfOwColStamp = 0;
  var vfOwColPrevMx = NaN;
  var vfOwColPrevMz = NaN;

  function vfOwKollisionIndexBauen(D) {
    if (!D) return null;
    const G = VF_OW_COL_GRID;
    const invC = VF_OW_INV_COL_CELL;
    const cells = new Array(G * G);
    const obbs = [];
    const cyls = [];
    const walls = [];
    const counts = { obbs: 0, cyls: 0, walls: 0, trees: 0, blitzer: 0, bridgeRails: 0, tunnelWalls: 0, guardrails: 0 };

    const getCell = (cx, cz) => {
      const ci = cz * G + cx;
      let c = cells[ci];
      if (!c) cells[ci] = c = { obbs: null, cyls: null, walls: null, trees: null };
      return c;
    };
    const insBox = (key, idx, minX, minZ, maxX, maxZ) => {
      const x0 = vfOwClamp(Math.floor((minX + VF_OW_HALF_M) * invC), 0, G - 1);
      const x1 = vfOwClamp(Math.floor((maxX + VF_OW_HALF_M) * invC), 0, G - 1);
      const z0 = vfOwClamp(Math.floor((minZ + VF_OW_HALF_M) * invC), 0, G - 1);
      const z1 = vfOwClamp(Math.floor((maxZ + VF_OW_HALF_M) * invC), 0, G - 1);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          const cell = getCell(cx, cz);
          if (!cell[key]) cell[key] = [idx];
          else cell[key].push(idx);
        }
      }
    };

    const addObb = (cx, cz, ux, uz, hu, hv, y0, y1, mat) => {
      if (!(hu > 0.04) || !(hv > 0.04) || !(y1 > y0)) return;
      const ul = Math.hypot(ux, uz) || 1;
      const uxn = ux / ul, uzn = uz / ul;
      const extX = Math.abs(uxn) * hu + Math.abs(uzn) * hv;
      const extZ = Math.abs(uzn) * hu + Math.abs(uxn) * hv;
      const idx = obbs.length;
      obbs.push([cx, cz, uxn, uzn, hu, hv, y0, y1, mat | 0]);
      insBox('obbs', idx, cx - extX, cz - extZ, cx + extX, cz + extZ);
    };

    const addCyl = (cx, cz, r, y0, y1, mat) => {
      if (!(r > 0.04) || !(y1 > y0)) return;
      const idx = cyls.length;
      cyls.push([cx, cz, r, y0, y1, mat | 0]);
      insBox('cyls', idx, cx - r, cz - r, cx + r, cz + r);
    };

    const addWall = (ax, az, bx, bz, ay, by, rad, hTop, mat) => {
      if (!(rad > 0.04) || !(hTop > 0.05)) return;
      const idx = walls.length;
      walls.push([ax, az, bx, bz, ay, by, rad, hTop, mat | 0]);
      insBox('walls', idx, Math.min(ax, bx) - rad, Math.min(az, bz) - rad, Math.max(ax, bx) + rad, Math.max(az, bz) + rad);
    };

    // 1. Statische 3D-Szenerie-Kollider aus szene_index.json (inkl. Korrektur von OBB #104 an porto_harbor_mole!)
    const sc = D.szeneColliders;
    if (sc && Array.isArray(sc.obbs)) {
      for (let i = 0; i < sc.obbs.length; i++) {
        const o = sc.obbs[i];
        if (!o || o.length < 9) continue;
        let cx = +o[0], cz = +o[1], ux = +o[2], uz = +o[3], hu = +o[4], hv = +o[5];
        // OBB #104 ([620.13, 1213.11]) ragt 0.66 m auf porto_harbor_mole -> sauber zuruecksetzen & einkuerzen!
        if (Math.abs(cx - 620.13) < 2.5 && Math.abs(cz - 1213.11) < 2.5 && hu > 8.0 && hv < 0.6) {
          cx -= 1.65;
          cz += 1.05;
          hu = 7.35;
        }
        addObb(cx, cz, ux, uz, hu, hv, +o[6], +o[7], o[8] | 0);
      }
      counts.obbs = obbs.length;
    }
    if (sc && Array.isArray(sc.cyls)) {
      for (let i = 0; i < sc.cyls.length; i++) {
        const c = sc.cyls[i];
        if (c && c.length >= 6) addCyl(+c[0], +c[1], +c[2], +c[3], +c[4], c[5] | 0);
      }
      counts.cyls = cyls.length;
    }

    // 1B. Alle 5 Steinscheunen direkt ins 3D-Raumgitter (Seiten-, Rueck-, Front-Torflanken & Dach fuer Luftfahrzeuge; mat=0 Stein!)
    if (D.barnManifest && vfOwScheunenSt.dataRef !== D) vfOwScheunenInit(D);
    const barnList = vfOwScheunenSt && Array.isArray(vfOwScheunenSt.list) ? vfOwScheunenSt.list : [];
    for (let bi = 0; bi < barnList.length; bi++) {
      const b = barnList[bi];
      const rx = -b.cosR, rz = -b.sinR; // lokal +X
      const fx = b.sinR,  fz = -b.cosR; // lokal +Z (aus dem Fronttor)
      const putBarnObb = (lx, lz, hu, hv, y0, y1) => {
        addObb(b.mx + rx * lx + fx * lz, b.mz + rz * lx + fz * lz, rx, rz, hu, hv, y0, y1, 0);
      };
      putBarnObb(-4.70, -0.10, 0.55, 6.10, b.yM - 0.5, b.yM + 4.2); // Linke Steinwand
      putBarnObb( 4.70, -0.10, 0.55, 6.10, b.yM - 0.5, b.yM + 4.2); // Rechte Steinwand
      putBarnObb( 0.00, -5.80, 5.25, 0.55, b.yM - 0.5, b.yM + 4.5); // Rueckwand
      putBarnObb(-3.60,  5.55, 1.65, 0.45, b.yM - 0.5, b.yM + 4.2); // Frontwand links neben 3.9-m-Tor
      putBarnObb( 3.60,  5.55, 1.65, 0.45, b.yM - 0.5, b.yM + 4.2); // Frontwand rechts neben 3.9-m-Tor
      putBarnObb( 0.00, -0.10, 5.40, 6.30, b.yM + 3.6, b.yM + 6.2); // Dach-OBB fuer Hubschrauber/Flugzeuge
    }
    counts.obbs = obbs.length;

    // 2. Alle ~31.500 Wald-Baumstaemme direkt ueber Index aus D.trees (null Extra-Objekte pro Baum!)
    const tr = D.trees;
    if (tr && tr.count > 0) {
      for (let i = 0; i < tr.count; i++) {
        const mx = tr.mx[i], mz = tr.mz[i];
        // 3.6 m Nachbarzellen-Ueberlapp deckt Stamm & Luftfahrzeug-Krone vollstaendig ab
        insBox('trees', i, mx - 3.6, mz - 3.6, mx + 3.6, mz + 3.6);
      }
      counts.trees = tr.count;
    }

    // 3. 6 Blitzer-Saeulen (massiver Aluminium-Gehaeusemast neben der Fahrbahn)
    const blList = vfOwChalSt && Array.isArray(vfOwChalSt.blitzer) ? vfOwChalSt.blitzer : [];
    for (let i = 0; i < blList.length; i++) {
      const bl = blList[i];
      if (!bl) continue;
      addCyl(bl.mx, bl.mz, 0.44, bl.yM - 0.5, bl.yM + 3.4, 2);
      counts.blitzer++;
    }

    // Hilfsfunktion fuer Resampling (wie in vfOwStrassenBauen)
    const resampleWallPts = (ptsIn, closed, maxStepM) => {
      if (!Array.isArray(ptsIn) || ptsIn.length < 2) return ptsIn || [];
      const out = [ptsIn[0]];
      const nSeg = closed ? ptsIn.length : ptsIn.length - 1;
      for (let i = 0; i < nSeg; i++) {
        const a = ptsIn[i], b = ptsIn[(i + 1) % ptsIn.length];
        const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const steps = Math.max(1, Math.ceil(len / maxStepM));
        for (let k = 1; k <= steps; k++) {
          if (closed && i === nSeg - 1 && k === steps) break;
          const t = k / steps;
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        }
      }
      return out;
    };

    // 4. Alle 9 Bruecken: Linke & rechte Bruestung (exakt auf Brueckendeck-Hoehe -> Unterfahrten bleiben 100 % frei!)
    const bridges = Array.isArray(D.bridges) ? D.bridges : [];
    for (let bi = 0; bi < bridges.length; bi++) {
      const br = bridges[bi];
      if (!br || !Array.isArray(br.pts) || br.pts.length < 2) continue;
      const pts = resampleWallPts(br.pts, false, 15);
      const hw = ((Number.isFinite(br.width) && br.width > 1 ? br.width : 11.0) * 0.5) + 0.35;
      const railOff = hw - 0.14;
      const matB = br.kind === 'arch_stone' ? 0 : 1;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz);
        if (segL < 0.25) continue;
        const rx = -dz / segL, rz = dx / segL;
        // Bruecken-Kastentraeger / Deck-Unterseite als OBB (verhindert Fluggeraete-Durchflug durch Viadukte, deckY+0.10 bleibt frei!)
        addObb((a[0] + b[0]) * 0.5, (a[2] + b[2]) * 0.5, dx / segL, dz / segL, segL * 0.52, hw - 0.10,
          Math.min(a[1], b[1]) - 2.25, Math.max(a[1], b[1]) - 0.18, matB);
        for (let side = -1; side <= 1; side += 2) {
          addWall(
            a[0] + rx * side * railOff, a[2] + rz * side * railOff,
            b[0] + rx * side * railOff, b[2] + rz * side * railOff,
            a[1] - 0.45, b[1] - 0.45, 0.26, 2.05, matB
          );
          counts.bridgeRails++;
        }
      }
    }
    counts.obbs = obbs.length;

    // 5. Beide Bergtunnel: Linke & rechte Innenwand (exakt auf Tunnelboden-Hoehe -> Bergstrassen darueber bleiben 100 % frei!)
    const tunnels = Array.isArray(D.tunnels) ? D.tunnels : [];
    for (let ti = 0; ti < tunnels.length; ti++) {
      const tn = tunnels[ti];
      if (!tn || tn.kind !== 'tunnel' || !Array.isArray(tn.pts) || tn.pts.length < 2) continue;
      const pts = resampleWallPts(tn.pts, false, 12);
      const hw = ((Number.isFinite(tn.width) && tn.width > 1 ? tn.width : 13.0) * 0.5) + 0.65;
      const hTun = (Number.isFinite(tn.height) && tn.height > 2 ? tn.height : 7.0) + 0.6;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const segL = Math.hypot(dx, dz);
        if (segL < 0.25) continue;
        const rx = -dz / segL, rz = dx / segL;
        for (let side = -1; side <= 1; side += 2) {
          addWall(
            a[0] + rx * side * hw, a[2] + rz * side * hw,
            b[0] + rx * side * hw, b[2] + rz * side * hw,
            a[1] - 0.45, b[1] - 0.45, 0.42, hTun + 0.45, 1
          );
          counts.tunnelWalls++;
        }
      }
    }

    // 6. Einheitliche Barrieren (Autostrada Jersey + Armco-Leitplanken) aus vfOwBarrierenSegmenteBauen -> 100 % synchron zur Optik!
    const barrierData = vfOwBarrierenSegmenteBauen(D);
    for (let i = 0; i < barrierData.jersey.length; i++) {
      const sg = barrierData.jersey[i];
      addWall(sg.ax, sg.az, sg.bx, sg.bz, sg.ay - 0.25, sg.by - 0.25, 0.28, 1.15, 1);
      counts.guardrails++;
    }
    for (let i = 0; i < barrierData.armco.length; i++) {
      const sg = barrierData.armco[i];
      addWall(sg.ax, sg.az, sg.bx, sg.bz, sg.ay - 0.25, sg.by - 0.25, 0.24, 1.15, 2);
      counts.guardrails++;
    }

    // 7. Porto Corsa Hafen-Kaimauer-Bordstein entlang der Wasserseite von porto_harbor_mole (mat=0 Stein)
    const roadsCol = Array.isArray(D.roads) ? D.roads : [];
    for (let r = 0; r < roadsCol.length; r++) {
      const rd = roadsCol[r];
      if (!rd || rd.id !== 'porto_harbor_mole' || !Array.isArray(rd.pts) || rd.pts.length < 2) continue;
      const mPts = resampleWallPts(rd.pts, false, 10);
      const hwM = ((Number.isFinite(rd.width) && rd.width > 1 ? rd.width : 7.0) * 0.5) + 0.35;
      for (let i = 0; i < mPts.length - 1; i++) {
        const a = mPts[i], b = mPts[i + 1];
        const dx = b[0] - a[0], dz = b[2] - a[2], segL = Math.hypot(dx, dz);
        if (segL < 0.25) continue;
        const rx = -dz / segL, rz = dx / segL;
        const hL = vfOwTerrainHeightM(D, (a[0] + b[0]) * 0.5 - rx * (hwM + 4), (a[2] + b[2]) * 0.5 - rz * (hwM + 4));
        const hR = vfOwTerrainHeightM(D, (a[0] + b[0]) * 0.5 + rx * (hwM + 4), (a[2] + b[2]) * 0.5 + rz * (hwM + 4));
        const wSide = hL < hR ? -1 : 1;
        addWall(
          a[0] + rx * wSide * hwM, a[2] + rz * wSide * hwM,
          b[0] + rx * wSide * hwM, b[2] + rz * wSide * hwM,
          a[1] - 0.35, b[1] - 0.35, 0.28, 0.92, 0
        );
      }
      break;
    }

    counts.walls = walls.length;
    D.colGrid = {
      G,
      invC,
      cells,
      obbs,
      cyls,
      walls,
      obbStamp: new Int32Array(obbs.length),
      cylStamp: new Int32Array(cyls.length),
      wallStamp: new Int32Array(walls.length),
      treeStamp: new Int32Array(tr ? tr.count : 0),
      counts,
    };
    return D.colGrid;
  }

  function vfOwKollisionInfo() {
    const D = vfOwDaten;
    if (!D) return null;
    if (!D.colGrid) vfOwKollisionIndexBauen(D);
    return D.colGrid ? Object.assign({}, D.colGrid.counts) : null;
  }

  // Exakte 3D-Raumgitter-Abfrage fuer ein Bodenfahrzeug (2-Kreis-Huelle fuer Auto, 1 Kreis fuer Motorrad)
  function vfOwKollisionPruefen(D, mx, mz, hDeg, yM, halfW, offL, isMoto) {
    const cg = D && D.colGrid;
    if (!cg) return null;
    const hRad = (hDeg || 0) * Math.PI / 180;
    const fx = Math.sin(hRad), fz = -Math.cos(hRad);
    const circles = isMoto
      ? [[mx, mz, halfW]]
      : [[mx + fx * offL, mz + fz * offL, halfW], [mx - fx * offL, mz - fz * offL, halfW]];
    const yCar0 = yM + 0.10;
    const yCar1 = yM + 1.68;

    const G = cg.G, invC = cg.invC, cells = cg.cells;
    const obbs = cg.obbs, cyls = cg.cyls, walls = cg.walls;
    const trees = D.trees;
    const oSt = cg.obbStamp, cSt = cg.cylStamp, wSt = cg.wallStamp, tSt = cg.treeStamp;

    let bestPen = 0;
    let bestNx = 0, bestNz = 0;
    let bestCx = mx, bestCz = mz;
    let bestMat = 0;
    let bestKind = '';

    for (let ci = 0; ci < circles.length; ci++) {
      const px = circles[ci][0], pz = circles[ci][1], pr = circles[ci][2];
      vfOwColStamp = (vfOwColStamp + 1) | 0;
      if (vfOwColStamp <= 0) {
        vfOwColStamp = 1;
        oSt.fill(0); cSt.fill(0); wSt.fill(0); tSt.fill(0);
      }
      const stp = vfOwColStamp;
      const pad = pr + 0.6;
      const x0 = vfOwClamp(Math.floor((px - pad + VF_OW_HALF_M) * invC), 0, G - 1);
      const x1 = vfOwClamp(Math.floor((px + pad + VF_OW_HALF_M) * invC), 0, G - 1);
      const z0 = vfOwClamp(Math.floor((pz - pad + VF_OW_HALF_M) * invC), 0, G - 1);
      const z1 = vfOwClamp(Math.floor((pz + pad + VF_OW_HALF_M) * invC), 0, G - 1);

      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          const cell = cells[gz * G + gx];
          if (!cell) continue;

          // A. Statische OBBs (Gebaeude, Hangarwaende, Pfeiler, Tunnelportale, Galerie, Mauern, Zaeune, Reifenstapel)
          if (cell.obbs) {
            const lst = cell.obbs;
            for (let k = 0; k < lst.length; k++) {
              const id = lst[k];
              if (oSt[id] === stp) continue;
              oSt[id] = stp;
              const o = obbs[id];
              if (o[7] < yCar0 || o[6] > yCar1) continue;
              const dx = px - o[0], dz = pz - o[1];
              const ux = o[2], uz = o[3], hu = o[4], hv = o[5];
              const lu = dx * ux + dz * uz;
              const lv = dx * (-uz) + dz * ux;
              const cu = vfOwClamp(lu, -hu, hu);
              const cv = vfOwClamp(lv, -hv, hv);
              const ox = lu - cu, oz = lv - cv;
              const d2 = ox * ox + oz * oz;
              if (d2 >= pr * pr) continue;
              let lnx, lnz, pen;
              if (d2 > 1e-8) {
                const d = Math.sqrt(d2);
                pen = pr - d; lnx = ox / d; lnz = oz / d;
              } else {
                const pU = hu - Math.abs(lu), pV = hv - Math.abs(lv);
                if (pU < pV) { lnx = lu >= 0 ? 1 : -1; lnz = 0; pen = pU + pr; }
                else { lnx = 0; lnz = lv >= 0 ? 1 : -1; pen = pV + pr; }
              }
              if (pen > bestPen) {
                bestPen = pen;
                bestNx = ux * lnx + (-uz) * lnz;
                bestNz = uz * lnx + ux * lnz;
                bestCx = o[0] + ux * cu + (-uz) * cv;
                bestCz = o[1] + uz * cu + ux * cv;
                bestMat = o[8];
                bestKind = 'obb';
              }
            }
          }

          // B. Statische Zylinder (Brunnen, Leuchtturm, Masten, Laternen, Helden-Palmen/Zypressen, Blitzer)
          if (cell.cyls) {
            const lst = cell.cyls;
            for (let k = 0; k < lst.length; k++) {
              const id = lst[k];
              if (cSt[id] === stp) continue;
              cSt[id] = stp;
              const c = cyls[id];
              if (c[4] < yCar0 || c[3] > yCar1) continue;
              const dx = px - c[0], dz = pz - c[1];
              const rSum = pr + c[2];
              const d2 = dx * dx + dz * dz;
              if (d2 >= rSum * rSum) continue;
              const d = Math.sqrt(d2);
              const pen = rSum - d;
              if (pen > bestPen) {
                bestPen = pen;
                bestNx = d > 1e-5 ? dx / d : 1;
                bestNz = d > 1e-5 ? dz / d : 0;
                bestCx = c[0] + bestNx * c[2];
                bestCz = c[1] + bestNz * c[2];
                bestMat = c[5];
                bestKind = 'cyl';
              }
            }
          }

          // C. Kontinuierliche Wand-Kapseln (Bruecken-Bruestungen, Tunnelwaende, Autostrada-Jersey & Leitplanken)
          if (cell.walls) {
            const lst = cell.walls;
            for (let k = 0; k < lst.length; k++) {
              const id = lst[k];
              if (wSt[id] === stp) continue;
              wSt[id] = stp;
              const w = walls[id];
              const vx = w[2] - w[0], vz = w[3] - w[1];
              const v2 = vx * vx + vz * vz;
              const t = v2 > 1e-6 ? vfOwClamp(((px - w[0]) * vx + (pz - w[1]) * vz) / v2, 0, 1) : 0;
              const wy0 = w[4] + (w[5] - w[4]) * t;
              const wy1 = wy0 + w[7];
              if (wy1 < yCar0 || wy0 > yCar1) continue;
              const qx = w[0] + vx * t, qz = w[1] + vz * t;
              const dx = px - qx, dz = pz - qz;
              const rSum = pr + w[6];
              const d2 = dx * dx + dz * dz;
              if (d2 >= rSum * rSum) continue;
              const d = Math.sqrt(d2);
              const pen = rSum - d;
              if (pen > bestPen) {
                bestPen = pen;
                bestNx = d > 1e-5 ? dx / d : 1;
                bestNz = d > 1e-5 ? dz / d : 0;
                bestCx = qx + bestNx * w[6];
                bestCz = qz + bestNz * w[6];
                bestMat = w[8];
                bestKind = 'wall';
              }
            }
          }

          // D. Alle ~31.500 Wald-Baumstaemme (D.trees)
          if (cell.trees && trees && trees.count > 0) {
            const lst = cell.trees;
            for (let k = 0; k < lst.length; k++) {
              const ti = lst[k];
              if (tSt[ti] === stp) continue;
              tSt[ti] = stp;
              const tY = trees.yM[ti];
              const tSc = trees.scale[ti] || 1.0;
              const tK = trees.kind[ti] % 5;
              const tH = (VF_OW_TREE_BASE_H[tK] || 11.0) * tSc;
              if (tY + tH < yCar0 || tY - 0.8 > yCar1) continue;
              const tR = (VF_OW_TREE_TRUNK_R[tK] || 0.42) * tSc;
              const dx = px - trees.mx[ti], dz = pz - trees.mz[ti];
              const rSum = pr + tR;
              const d2 = dx * dx + dz * dz;
              if (d2 >= rSum * rSum) continue;
              const d = Math.sqrt(d2);
              const pen = rSum - d;
              if (pen > bestPen) {
                bestPen = pen;
                bestNx = d > 1e-5 ? dx / d : 1;
                bestNz = d > 1e-5 ? dz / d : 0;
                bestCx = trees.mx[ti] + bestNx * tR;
                bestCz = trees.mz[ti] + bestNz * tR;
                bestMat = 4;
                bestKind = 'tree';
              }
            }
          }
        }
      }
    }

    if (bestPen <= 0) return null;
    return { hit: true, pen: bestPen, nx: bestNx, nz: bestNz, cx: bestCx, cz: bestCz, mat: bestMat, kind: bestKind };
  }

  // Einheitlicher Starrkoerper-Stossimpuls auf alle OmegaSim-Fahrzeugphysiken (LibreCorsa, Moto, Drift, Standard)
  function vfOwImpulsAnwenden(nx, nz, cxM, czM, mat, st, nr) {
    if (typeof VF === 'undefined' || !VF) return 0;
    const s = VF_OW_MASSSTAB;
    const hRad = (VF.h || 0) * Math.PI / 180;
    const fwdX = Math.sin(hRad), fwdZ = -Math.cos(hRad);
    const latX = Math.cos(hRad), latZ = Math.sin(hRad);
    const hand = typeof vfHandling === 'function' ? vfHandling() : '';
    const isLc = !!(VF.lp && hand === 'librecorsa' && typeof vfLpStossAnwenden === 'function');
    const isMoto = !!VF.moto;
    const stObj = st || (typeof physEngine !== 'undefined' && physEngine ? physEngine.state : null);
    const skala = (typeof TACHO_SCALE === 'number' && TACHO_SCALE > 0) ? (TACHO_SCALE / 3.6) : (1 / 3.6);

    let vxM = 0, vzM = 0, rNow = 0;
    if (isLc) {
      vxM = fwdX * (VF.lp.vx || 0) + latX * (VF.lp.vy || 0);
      vzM = fwdZ * (VF.lp.vx || 0) + latZ * (VF.lp.vy || 0);
      rNow = VF.lp.r || 0;
    } else if (isMoto) {
      const mvx = VF.moto.vx || 0, mvy = VF.moto.vy || 0;
      vxM = fwdX * mvx + latX * mvy;
      vzM = fwdZ * mvx + latZ * mvy;
      rNow = VF.moto.r || 0;
    } else if (Number.isFinite(VF.vxW) || Number.isFinite(VF.vyW)) {
      vxM = (VF.vxW || 0) * VF_OW_INV_MASSSTAB;
      vzM = (VF.vyW || 0) * VF_OW_INV_MASSSTAB;
      rNow = VF.dyn ? (VF.dyn.r || 0) : 0;
    }

    // Kontaktpunkt-Geschwindigkeit inkl. Gieranteil (r x omega)
    const rxM = cxM - (VF.x || 0) * VF_OW_INV_MASSSTAB;
    const rzM = czM - (VF.y || 0) * VF_OW_INV_MASSSTAB;
    const vpx = vxM - rNow * rzM;
    const vpz = vzM + rNow * rxM;
    const vn = -(vpx * nx + vpz * nz); // > 0 bedeutet Annaeherung in das Hindernis
    if (vn <= 0.04) return 0;

    // Material-Abstimmung: sanftes Leitplanken-Schleifen, harter Baum-/Wand-Aufprall, elastischer Reifenstapel
    const restTab = [0.14, 0.15, 0.16, 0.14, 0.18, 0.28];
    const muTab   = [0.28, 0.22, 0.18, 0.32, 0.34, 0.30];
    const e = restTab[mat] !== undefined ? restTab[mat] : 0.15;
    const mu = muTab[mat] !== undefined ? muTab[mat] : 0.26;

    const rCrossN = rxM * nz - rzM * nx;
    const invIz = isMoto ? 0.65 : 0.38; // effektives m / Iz (1/m^2)
    const jn = ((1 + e) * vn) / (1 + rCrossN * rCrossN * invIz);

    // Tangentiale Gleitreibung (verhindert Kleben und bremst beim Wand-Schleifen natuerlich ab)
    const tx = -nz, tz = nx;
    const vt = vpx * tx + vpz * tz;
    let jt = -vt / (1 + Math.pow(rxM * tz - rzM * tx, 2) * invIz);
    const jtMax = jn * mu;
    jt = vfOwClamp(jt, -jtMax, jtMax);

    const dvx = nx * jn + tx * jt;
    const dvz = nz * jn + tz * jt;
    const dr = vfOwClamp((rxM * dvz - rzM * dvx) * invIz, -4.5, 4.5);

    const dvLong = dvx * fwdX + dvz * fwdZ;
    const dvLat = dvx * latX + dvz * latZ;

    if (isLc) {
      vfLpStossAnwenden(dvLong, dvLat, dr);
    } else if (isMoto) {
      VF.moto.vx = (VF.moto.vx || 0) + dvLong;
      VF.moto.vy = vfOwClamp((VF.moto.vy || 0) + dvLat, -14, 14);
      if (Number.isFinite(VF.moto.r)) VF.moto.r = vfOwClamp(VF.moto.r + dr * 0.65, -4.5, 4.5);
      if (stObj) stObj.speedKmh = VF.moto.vx / skala;
    } else {
      if (stObj) {
        const altKmh = stObj.speedKmh || 0;
        const neuKmh = altKmh + dvLong / skala;
        // Rueckwaerts-Abprall sauber begrenzen, aber niemals in der Wand einfrieren
        stObj.speedKmh = altKmh >= 0 ? Math.max(-18 / (typeof TACHO_SCALE === 'number' ? TACHO_SCALE : 1), neuKmh) : Math.min(18 / (typeof TACHO_SCALE === 'number' ? TACHO_SCALE : 1), neuKmh);
      }
      if (!VF.dyn) VF.dyn = { vy: 0, r: 0 };
      VF.dyn.vy = vfOwClamp((VF.dyn.vy || 0) + dvLat, -16, 16);
      VF.dyn.r = vfOwClamp((VF.dyn.r || 0) + dr, -3.5, 3.5);
      if (VF.dp && typeof vfDriftExtern === 'function') {
        const vTot = Math.hypot(vxM, vzM) || 1;
        const vNeu = Math.hypot(vxM + dvx, vzM + dvz);
        vfDriftExtern(vfOwClamp(vNeu / vTot, 0.15, 1.0), dvLat, dr);
      }
    }
    // Welt-Geschwindigkeit SOFORT aktualisieren -> verhindert 3-fache Impuls-Stapelung in Mehrfach-Kollisionspaessen!
    if (Number.isFinite(VF.vxW)) VF.vxW = (vxM + dvx) * s;
    if (Number.isFinite(VF.vyW)) VF.vyW = (vzM + dvz) * s;

    // Audio, Funken & Controller-Rumble (gedrosselt auf 160 ms, kein Spam beim Leitplanken-Schleifen)
    const now = typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : Date.now();
    if (vn > 1.8 && now - vfOwColLastFxAt > 160) {
      vfOwColLastFxAt = now;
      const longHit = -(nx * fwdX + nz * fwdZ);
      const latHit = -(nx * latX + nz * latZ);
      const richtung = Math.abs(latHit) > Math.abs(longHit) * 1.15 ? (latHit > 0 ? 'rechts' : 'links') : (longHit >= 0 ? 'vorn' : 'hinten');
      const ziel = mat === 2 ? 'planke' : 'wand';
      if (typeof playCrashFxStaerke === 'function') playCrashFxStaerke(vn, { richtung, ziel });
      if (mat === 4 && typeof laubKlang === 'function') laubKlang(Math.min(1, vn / 14));
      if (typeof padRumble === 'function') {
        padRumble(Math.min(0.95, vn / 20), Math.min(0.80, vn / 24), Math.min(220, 80 + vn * 6), 'stoss', nr || 0);
      }
      if ((mat === 1 || mat === 2 || vn > 7.5) && typeof vfUltraFunken === 'function') {
        vfUltraFunken(cxM * s, czM * s, Math.min(18, Math.round(5 + vn * 0.7)), Math.min(1, vn / 18));
      }
    }
    return vn;
  }

  // Haupt-Physikhaken pro Frame fuer Bodenfahrzeuge (bis zu 3 iterative Aufloesungen fuer Ecken)
  function vfOwKollisionSchritt(dt, st, nr) {
    const D = vfOwDaten;
    if (!D || typeof VF === 'undefined' || !VF || !VF.aktiv || VF.hubschrauber || VF.flieger) return null;
    if (!D.colGrid) vfOwKollisionIndexBauen(D);
    if (!D.colGrid) return null;

    const s = VF_OW_MASSSTAB;
    const isMoto = !!VF.moto;
    let halfW = isMoto ? 0.62 : 0.94;
    let offL = isMoto ? 0.0 : 1.26;
    if (!isMoto && VF.P && VF.P.breit > 0 && VF.P.lang > 0) {
      halfW = vfOwClamp((VF.P.breit * 0.5) * VF_OW_INV_MASSSTAB, 0.80, 1.12);
      offL = vfOwClamp((VF.P.lang * 0.5) * VF_OW_INV_MASSSTAB - halfW * 0.88, 0.85, 1.55);
    }

    // Swept-Segment Anti-Tunneling fuer > 200 km/h gegen duenne Leitplanken/Waende (keine Sprung-Fehlausloesung bei Teleport)
    const curMx0 = (VF.x || 0) * VF_OW_INV_MASSSTAB;
    const curMz0 = (VF.y || 0) * VF_OW_INV_MASSSTAB;
    if (Number.isFinite(vfOwColPrevMx) && Number.isFinite(vfOwColPrevMz)) {
      const sdx = curMx0 - vfOwColPrevMx, sdz = curMz0 - vfOwColPrevMz;
      const stepDist = Math.hypot(sdx, sdz);
      if (stepDist > 0.90 && stepDist < 28.0) {
        const subSteps = Math.min(6, Math.ceil(stepDist / 0.85));
        let yBase = (typeof vfHzSpieler === 'function' ? (vfHzSpieler().z || 0) : 0) * VF_OW_INV_MASSSTAB;
        if (VF.moto && VF.moto.airborne) yBase += (VF.moto.airZ || 0);
        else if (!Number.isFinite(yBase) || yBase === 0) yBase = vfOwBodenIn(VF.x || 0, VF.y || 0, undefined, vfOwColBodenTmp).zM;
        for (let si = 1; si < subSteps; si++) {
          const f = si / subSteps;
          const qx = vfOwColPrevMx + sdx * f, qz = vfOwColPrevMz + sdz * f;
          if (vfOwKollisionPruefen(D, qx, qz, VF.h || 0, yBase, halfW, offL, isMoto)) {
            VF.x = qx * s;
            VF.y = qz * s;
            break;
          }
        }
      }
    }

    let firstHit = null;
    for (let pass = 0; pass < 3; pass++) {
      const mx = (VF.x || 0) * VF_OW_INV_MASSSTAB;
      const mz = (VF.y || 0) * VF_OW_INV_MASSSTAB;
      let yM = (typeof vfHzSpieler === 'function' ? (vfHzSpieler().z || 0) : 0) * VF_OW_INV_MASSSTAB;
      if (VF.moto && VF.moto.airborne) yM += (VF.moto.airZ || 0);
      else if (!Number.isFinite(yM) || yM === 0) yM = vfOwBodenIn(VF.x || 0, VF.y || 0, undefined, vfOwColBodenTmp).zM;

      const hit = vfOwKollisionPruefen(D, mx, mz, VF.h || 0, yM, halfW, offL, isMoto);
      if (!hit) break;
      if (!firstHit) firstHit = hit;

      const sep = Math.min(1.25, hit.pen + 0.015);
      VF.x += hit.nx * sep * s;
      VF.y += hit.nz * sep * s;
      vfOwImpulsAnwenden(hit.nx, hit.nz, hit.cx, hit.cz, hit.mat, st, nr);
    }
    vfOwColPrevMx = (VF.x || 0) * VF_OW_INV_MASSSTAB;
    vfOwColPrevMz = (VF.y || 0) * VF_OW_INV_MASSSTAB;
    return firstHit;
  }

  // 3D-Kollisionspruefung fuer Hubschrauber, Drohnen & RC-Flugzeuge auf Costa Corsa (exakt nach Hoehe!)
  function vfOwLuftKollision(xW, zW, yW, rW) {
    const D = vfOwDaten;
    if (!D || !D.colGrid) {
      if (D) vfOwKollisionIndexBauen(D);
      if (!D || !D.colGrid) return null;
    }
    const cg = D.colGrid;
    const px = xW * VF_OW_INV_MASSSTAB;
    const pz = zW * VF_OW_INV_MASSSTAB;
    const py = yW * VF_OW_INV_MASSSTAB;
    const pr = Math.max(0.45, (rW || 2.0) * VF_OW_INV_MASSSTAB);
    const y0 = py - pr * 0.55;
    const y1 = py + pr * 0.65;

    const G = cg.G, invC = cg.invC, cells = cg.cells;
    const pad = pr + 4.5;
    const x0 = vfOwClamp(Math.floor((px - pad + VF_OW_HALF_M) * invC), 0, G - 1);
    const x1 = vfOwClamp(Math.floor((px + pad + VF_OW_HALF_M) * invC), 0, G - 1);
    const z0 = vfOwClamp(Math.floor((pz - pad + VF_OW_HALF_M) * invC), 0, G - 1);
    const z1 = vfOwClamp(Math.floor((pz + pad + VF_OW_HALF_M) * invC), 0, G - 1);

    const obbs = cg.obbs, cyls = cg.cyls, trees = D.trees;
    for (let gz = z0; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const cell = cells[gz * G + gx];
        if (!cell) continue;
        if (cell.obbs) {
          for (let k = 0; k < cell.obbs.length; k++) {
            const o = obbs[cell.obbs[k]];
            if (o[7] < y0 || o[6] > y1) continue;
            const dx = px - o[0], dz = pz - o[1];
            const lu = dx * o[2] + dz * o[3];
            const lv = dx * (-o[3]) + dz * o[2];
            const ox = lu - vfOwClamp(lu, -o[4], o[4]);
            const oz = lv - vfOwClamp(lv, -o[5], o[5]);
            if (ox * ox + oz * oz < pr * pr) return o[8] === 2 ? 'Hangar' : 'Gebäude';
          }
        }
        if (cell.cyls) {
          for (let k = 0; k < cell.cyls.length; k++) {
            const c = cyls[cell.cyls[k]];
            if (c[4] < y0 || c[3] > y1) continue;
            const dx = px - c[0], dz = pz - c[1];
            const rSum = pr + c[2];
            if (dx * dx + dz * dz < rSum * rSum) return c[5] === 4 ? 'Baum' : 'Turm';
          }
        }
        if (cell.trees && trees && trees.count > 0) {
          for (let k = 0; k < cell.trees.length; k++) {
            const ti = cell.trees[k];
            const tY = trees.yM[ti];
            const tSc = trees.scale[ti] || 1.0;
            const tK = trees.kind[ti] % 5;
            const tH = (VF_OW_TREE_BASE_H[tK] || 11.0) * tSc;
            if (tY + tH < y0 || tY > y1) continue;
            // Unten Stammradius, oben realistischer Kronenradius
            const relH = (py - tY) / Math.max(1, tH);
            const tR = (relH > 0.35 ? (VF_OW_TREE_CANOPY_R[tK] || 2.4) : (VF_OW_TREE_TRUNK_R[tK] || 0.42)) * tSc;
            const dx = px - trees.mx[ti], dz = pz - trees.mz[ti];
            const rSum = pr + tR;
            if (dx * dx + dz * dz < rSum * rSum) return 'Baum';
          }
        }
      }
    }
    return null;
  }

  // =========================================================================
  // 7. HAUPT-RENDERER: vfOwBauen, vfOwMalen, vfOwWeg
  // =========================================================================

  // ---- Hochgezogene Render-Helfer (0 Per-Frame-Closures in vfOwMalen!) ----
  function vfOwBindTex(gl, unit, texObj, loc) {
    if (!loc || !texObj) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texObj);
    gl.uniform1i(loc, unit);
  }
  function vfOwBoxDist2(b, ax, az) {
    if (typeof vfBoxDist2XZ === 'function') return vfBoxDist2XZ(b, ax, az);
    const dx = ax < b[0] ? b[0] - ax : (ax > b[3] ? ax - b[3] : 0);
    const dz = az < b[2] ? b[2] - az : (az > b[5] ? az - b[5] : 0);
    return dx * dx + dz * dz;
  }
  function vfOwDrawRoadList(gl, gl2, RP, pidR, eb, list) {
    for (let i = 0; i < list.length; i++) {
      const ch = list[i];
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
  }
  function vfOwDrawBatch11(gl, gl2, SP, pidS, eb, list, onlyReady) {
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
  }
  function vfOwBindShared11(gl, gl2, SP, pidS, shared) {
    if (gl2) {
      vfGl2VaoHolen(gl, shared.vaoOwner, pidS, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, shared.vbo);
        gl.enableVertexAttribArray(SP.ap);  gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
        gl.enableVertexAttribArray(SP.an);  gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
        gl.enableVertexAttribArray(SP.auv); gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
        gl.enableVertexAttribArray(SP.ac);  gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
      });
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, shared.vbo);
      gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
      gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
      gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
      gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
    }
  }
  function vfOwBindShared11Idx(gl, gl2, SP, pidS, shared) {
    if (gl2) {
      vfGl2VaoHolen(gl, shared.vaoOwner, pidS, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, shared.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shared.ibo);
        gl.enableVertexAttribArray(SP.ap);  gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
        gl.enableVertexAttribArray(SP.an);  gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
        gl.enableVertexAttribArray(SP.auv); gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
        gl.enableVertexAttribArray(SP.ac);  gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
      });
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, shared.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shared.ibo);
      gl.vertexAttribPointer(SP.ap,  3, gl.FLOAT, false, 44, 0);
      gl.vertexAttribPointer(SP.an,  3, gl.FLOAT, false, 44, 12);
      gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 44, 24);
      gl.vertexAttribPointer(SP.ac,  3, gl.FLOAT, false, 44, 32);
    }
  }

  // Blinkende Hafen-Kanalbojen-Lichter (0 Per-Frame-Allokationen!)
  function vfOwBuoyDynMalen(gl, O, SP, gl2, pidS, tSek) {
    const bd = O && O.buoyDyn;
    if (!bd || !bd.beacons || !bd.beacons.length) return;
    const s = VF_OW_MASSSTAB;
    const out = bd.data;
    const list = bd.beacons;
    let ptr = 0;
    const rM = 0.24 * s;
    const faces = VF_OW_SPLINTER_FACES;
    const tris = VF_OW_SPLINTER_TRIS;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const cyc = (tSek * 0.65 + b.phase) % 1.0;
      const on = (cyc < 0.28) ? 1.0 : 0.12;
      const emisV = 1.60 + 1.85 * on;
      const cr = b.col[0] * (0.45 + 0.55 * on);
      const cg = b.col[1] * (0.45 + 0.55 * on);
      const cb = b.col[2] * (0.45 + 0.55 * on);
      for (let fi = 0; fi < 6; fi++) {
        const fc = faces[fi];
        const fn = fc[4];
        for (let ti = 0; ti < 6; ti++) {
          const c = fc[tris[ti]];
          out[ptr++] = b.xW + c[0] * rM;
          out[ptr++] = b.yW + c[1] * rM;
          out[ptr++] = b.zW + c[2] * rM;
          out[ptr++] = fn[0]; out[ptr++] = fn[1]; out[ptr++] = fn[2];
          out[ptr++] = -0.88; out[ptr++] = emisV;
          out[ptr++] = cr; out[ptr++] = cg; out[ptr++] = cb;
        }
      }
    }
    const vertCount = (ptr / 11) | 0;
    if (vertCount <= 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, bd.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, ptr));
    if (gl2 && typeof vfGl2VaoHolen === 'function') {
      vfGl2VaoHolen(gl, bd.vaoOwner, pidS, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, bd.vbo);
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

  // Instanziertes Zeichnen des 5-Arten Fallback-Waldes (< 0.35 MB VRAM, glatter Bayer-Fade statt -14-m-Einsinken!)
  function vfOwWaldInstMalen(gl, O, pv, auge, sunDir, tSek, eb, isRefl) {
    const TP = O.treeProg;
    const tg = O.treeGpu;
    if (!TP || !tg || !tg.protos || !tg.cells || !tg.cells.length) return;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const tu = TP.u;
    const ax = auge ? auge[0] : 0, az = auge ? auge[2] : 0;
    const distM = isRefl ? 320 : (O.u3S === 1 ? 520 : 680);
    const maxDistW = distM * VF_OW_MASSSTAB;
    const fadeStartW = maxDistW * 0.80;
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

    const visCells = [];
    for (let i = 0; i < tg.cells.length; i++) {
      const cell = tg.cells[i];
      if (vfOwBoxDist2(cell.box, ax, az) > maxDist2) continue;
      if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, cell.box)) continue;
      visCells.push(cell);
    }
    if (!visCells.length) return;

    const pidB = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(TP.p) : 0;
    const useInst = !!(TP.instanced && tg.canInst && tg.instVbo && TP.aiPos >= 0 && TP.aiMeta >= 0);

    if (useInst) {
      const instData = tg.instData;
      const maxInst = tg.maxInst;
      for (let k = 0; k < 5; k++) {
        let count = 0;
        for (let ci = 0; ci < visCells.length; ci++) {
          const arr = visCells[ci].byKind[k];
          if (!arr) continue;
          const nTree = (arr.length / 8) | 0;
          const take = Math.min(nTree, maxInst - count);
          if (take <= 0) break;
          instData.set(take === nTree ? arr : arr.subarray(0, take * 8), count * 8);
          count += take;
          if (count >= maxInst) break;
        }
        if (count <= 0) continue;
        const pr = tg.protos[k];
        gl.bindBuffer(gl.ARRAY_BUFFER, tg.instVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
        if (gl2) {
          vfGl2VaoHolen(gl, pr.vaoOwner, pidB, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, pr.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pr.ibo);
            gl.enableVertexAttribArray(TP.ap); gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, 40, 0);
            gl.enableVertexAttribArray(TP.an); gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, 40, 12);
            gl.enableVertexAttribArray(TP.ac); gl.vertexAttribPointer(TP.ac, 3, gl.FLOAT, false, 40, 24);
            if (TP.asw >= 0) { gl.enableVertexAttribArray(TP.asw); gl.vertexAttribPointer(TP.asw, 1, gl.FLOAT, false, 40, 36); }
            gl.bindBuffer(gl.ARRAY_BUFFER, tg.instVbo);
            gl.enableVertexAttribArray(TP.aiPos);  gl.vertexAttribPointer(TP.aiPos,  4, gl.FLOAT, false, 32, 0);  gl.vertexAttribDivisor(TP.aiPos, 1);
            gl.enableVertexAttribArray(TP.aiMeta); gl.vertexAttribPointer(TP.aiMeta, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(TP.aiMeta, 1);
          });
          gl.drawElementsInstanced(gl.TRIANGLES, pr.idxCount, gl.UNSIGNED_SHORT, 0, count);
        } else {
          const ext = tg.instExt;
          gl.bindBuffer(gl.ARRAY_BUFFER, pr.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pr.ibo);
          gl.enableVertexAttribArray(TP.ap); gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, 40, 0);
          gl.enableVertexAttribArray(TP.an); gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, 40, 12);
          gl.enableVertexAttribArray(TP.ac); gl.vertexAttribPointer(TP.ac, 3, gl.FLOAT, false, 40, 24);
          if (TP.asw >= 0) { gl.enableVertexAttribArray(TP.asw); gl.vertexAttribPointer(TP.asw, 1, gl.FLOAT, false, 40, 36); }
          gl.bindBuffer(gl.ARRAY_BUFFER, tg.instVbo);
          gl.enableVertexAttribArray(TP.aiPos);  gl.vertexAttribPointer(TP.aiPos,  4, gl.FLOAT, false, 32, 0);  ext.vertexAttribDivisorANGLE(TP.aiPos, 1);
          gl.enableVertexAttribArray(TP.aiMeta); gl.vertexAttribPointer(TP.aiMeta, 4, gl.FLOAT, false, 32, 16); ext.vertexAttribDivisorANGLE(TP.aiMeta, 1);
          ext.drawElementsInstancedANGLE(gl.TRIANGLES, pr.idxCount, gl.UNSIGNED_SHORT, 0, count);
          ext.vertexAttribDivisorANGLE(TP.aiPos, 0);
          ext.vertexAttribDivisorANGLE(TP.aiMeta, 0);
          gl.disableVertexAttribArray(TP.aiPos);
          gl.disableVertexAttribArray(TP.aiMeta);
        }
      }
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(TP.ap);
        gl.disableVertexAttribArray(TP.an);
        gl.disableVertexAttribArray(TP.ac);
        if (TP.asw >= 0) gl.disableVertexAttribArray(TP.asw);
      }
      return;
    }

    // Fallback ohne Instancing-Extension (Uniform-Loop mit strengem Distanzlimit)
    gl.enableVertexAttribArray(TP.ap);
    gl.enableVertexAttribArray(TP.an);
    gl.enableVertexAttribArray(TP.ac);
    if (TP.asw >= 0) gl.enableVertexAttribArray(TP.asw);
    const fbMaxD2 = maxDistW * maxDistW;
    for (let k = 0; k < 5; k++) {
      const pr = tg.protos[k];
      gl.bindBuffer(gl.ARRAY_BUFFER, pr.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pr.ibo);
      gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, 40, 0);
      gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, 40, 12);
      gl.vertexAttribPointer(TP.ac, 3, gl.FLOAT, false, 40, 24);
      if (TP.asw >= 0) gl.vertexAttribPointer(TP.asw, 1, gl.FLOAT, false, 40, 36);
      for (let ci = 0; ci < visCells.length; ci++) {
        const arr = visCells[ci].byKind[k];
        if (!arr) continue;
        for (let o = 0; o < arr.length; o += 8) {
          const dx = arr[o] - ax, dz = arr[o + 2] - az;
          if (dx * dx + dz * dz > fbMaxD2) continue;
          if (tu.uInstPos)  gl.uniform4f(tu.uInstPos,  arr[o], arr[o + 1], arr[o + 2], arr[o + 3]);
          if (tu.uInstMeta) gl.uniform4f(tu.uInstMeta, arr[o + 4], arr[o + 5], arr[o + 6], arr[o + 7]);
          gl.drawElements(gl.TRIANGLES, pr.idxCount, gl.UNSIGNED_SHORT, 0);
        }
      }
    }
    gl.disableVertexAttribArray(TP.ap);
    gl.disableVertexAttribArray(TP.an);
    gl.disableVertexAttribArray(TP.ac);
    if (TP.asw >= 0) gl.disableVertexAttribArray(TP.asw);
  }

  // 2-Pass Ozean-Renderer: Pass A Tiefwasser (depth > 1.5 m, alpha=1.0, depthMask=true!) + Pass B transluzentes Flachwasser
  function vfOwWasserMalen(gl, O, pv, auge, sunDir, tSek, isUmw) {
    const T = O && O.tex;
    if (!O || !O.oceanProg || !O.ocean || !T || !T.depth) return;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const OP = O.oceanProg, ou = OP.u;
    const u3Rausch = (O.u3 && typeof VF !== 'undefined' && VF && VF.u3T && VF.u3T.rausch) ? VF.u3T.rausch : null;
    const owUmwTex = (O.u3 && !isUmw && typeof VF !== 'undefined' && VF && VF.umw && VF.umw.fertig)
      ? ((VF.umw.prefFertig && VF.umw.prefTex) || VF.umw.tex) : null;
    const owUmwHdr = (owUmwTex && VF.umw && VF.umw.hdr) ? 1 : 0;

    gl.useProgram(OP.p);
    for (let i = 0; i < 16; i++) OP.pv[i] = pv[i];
    if (ou.m) gl.uniformMatrix4fv(ou.m, false, OP.pv);
    if (ou.uZeit) gl.uniform1f(ou.uZeit, tSek);
    vfOwBindTex(gl, 0, T.depth, ou.uDepthTex);
    if (OP.u3) {
      vfOwU3Setzen(gl, OP, auge, -1, false);
      if (ou.uRauschAn) gl.uniform1f(ou.uRauschAn, u3Rausch ? 1 : 0);
      if (u3Rausch && ou.uRausch) vfOwBindTex(gl, 2, u3Rausch, ou.uRausch);
      if (ou.umwAn) gl.uniform1f(ou.umwAn, owUmwTex ? 1 : 0);
      if (ou.umwHdr) gl.uniform1f(ou.umwHdr, owUmwHdr);
      if (ou.umwU) {
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, owUmwTex);
        if (ou._umwU !== 5) { gl.uniform1i(ou.umwU, 5); ou._umwU = 5; }
      }
      gl.activeTexture(gl.TEXTURE0);
    } else {
      if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, ou);
      if (ou.uSunDir) gl.uniform3f(ou.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
      if (ou.aug && auge) gl.uniform3f(ou.aug, auge[0], auge[1], auge[2]);
      gl.activeTexture(gl.TEXTURE0);
    }

    gl.disable(gl.CULL_FACE);
    if (gl2) {
      vfGl2VaoHolen(gl, O.ocean.vaoOwner, vfGl2ProgId(OP.p), () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, O.ocean.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, O.ocean.ibo);
        gl.enableVertexAttribArray(OP.ap); gl.vertexAttribPointer(OP.ap, 3, gl.FLOAT, false, 12, 0);
      });
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, O.ocean.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, O.ocean.ibo);
      gl.enableVertexAttribArray(OP.ap);
      gl.vertexAttribPointer(OP.ap, 3, gl.FLOAT, false, 12, 0);
    }

    if (ou.uDeepPass) {
      // Pass A: Opakes Tiefwasser (depth > 1.5 m) MIT depthMask(true) -> verhindert Deferred-Sky-Uebermalung!
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform1f(ou.uDeepPass, 1.0);
      gl.drawElements(gl.TRIANGLES, O.ocean.idxCount, gl.UNSIGNED_SHORT, 0);
      // Pass B: Transluzentes Flachwasser + Kuestenschaum (depth <= 1.55 m, Alpha-Ziel bleibt erhalten!)
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      gl.uniform1f(ou.uDeepPass, 2.0);
      gl.drawElements(gl.TRIANGLES, O.ocean.idxCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES, O.ocean.idxCount, gl.UNSIGNED_SHORT, 0);
    }

    if (gl2) vfGl2VaoEnde(gl);
    else gl.disableVertexAttribArray(OP.ap);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (OP.u3 && ou.umwU) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); }
    gl.activeTexture(gl.TEXTURE0);
  }

  // Rotierender volumetrischer Leuchtturm-Lichtkegel auf Isola del Faro (additiv, weiches Fresnel!)
  function vfOwLeuchtturmStrahlMalen(gl, O, pv, auge, tSek, nachtF, regenVal) {
    if (!O || !O.beamProg || !O.beamGeom || !O.beamGeom.idxCount) return;
    const alpha = Math.min(0.44, 0.045 + nachtF * 0.30 + regenVal * 0.14);
    if (alpha <= 0.02) return;
    const bg = O.beamGeom;
    if (auge) {
      const dx = auge[0] - bg.origin[0], dz = auge[2] - bg.origin[2];
      const maxR = 2600 * VF_OW_MASSSTAB;
      if (dx * dx + dz * dz > maxR * maxR) return;
    }
    const BP = O.beamProg, bu = BP.u;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    gl.useProgram(BP.p);
    for (let i = 0; i < 16; i++) BP.pv[i] = pv[i];
    if (bu.m) gl.uniformMatrix4fv(bu.m, false, BP.pv);
    if (bu.uOrigin) gl.uniform3f(bu.uOrigin, bg.origin[0], bg.origin[1], bg.origin[2]);
    if (bu.uAng) gl.uniform1f(bu.uAng, tSek * 0.45);
    if (bu.uAuge && auge) gl.uniform3f(bu.uAuge, auge[0], auge[1], auge[2]);
    if (bu.uAlpha) gl.uniform1f(bu.uAlpha, alpha);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    if (gl2) {
      vfGl2VaoHolen(gl, bg.vaoOwner, vfGl2ProgId(BP.p), () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, bg.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bg.ibo);
        gl.enableVertexAttribArray(BP.ap);  gl.vertexAttribPointer(BP.ap,  3, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(BP.an);  gl.vertexAttribPointer(BP.an,  3, gl.FLOAT, false, 28, 12);
        gl.enableVertexAttribArray(BP.aax); gl.vertexAttribPointer(BP.aax, 1, gl.FLOAT, false, 28, 24);
      });
      gl.drawElements(gl.TRIANGLES, bg.idxCount, gl.UNSIGNED_SHORT, 0);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, bg.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bg.ibo);
      gl.enableVertexAttribArray(BP.ap);  gl.vertexAttribPointer(BP.ap,  3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(BP.an);  gl.vertexAttribPointer(BP.an,  3, gl.FLOAT, false, 28, 12);
      gl.enableVertexAttribArray(BP.aax); gl.vertexAttribPointer(BP.aax, 1, gl.FLOAT, false, 28, 24);
      gl.drawElements(gl.TRIANGLES, bg.idxCount, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(BP.ap);
      gl.disableVertexAttribArray(BP.an);
      gl.disableVertexAttribArray(BP.aax);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // Exportierter Transparenz- & Ozean-Pass NACH vfU3HimmelSpaet (verhindert Deferred-Sky-Uebermalung des Meeres!)
  function vfOwMalenTrans(gl, pv, cam, sonne, himmel, zeit) {
    vfOwTransSeparat = true;
    if (typeof VF === 'undefined' || !VF || !VF.ow || VF.ow.disposed || VF.ow.gl !== gl) return;
    const O = VF.ow;
    const isUmw = !!VF.umwPass;
    const isRefl = isUmw || !!VF.spiegelPass;
    const sunDir = (Array.isArray(sonne) && sonne.length >= 3) ? sonne
      : ((typeof vfSonne === 'function' ? vfSonne() : null) || [0.46, 0.76, 0.45]);
    const tSek = Number.isFinite(zeit) ? zeit
      : ((typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((typeof performance !== 'undefined' ? performance.now() : 0) * 0.001) % 3600);
    const regenVal = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const tzObj = typeof vfTz === 'function' ? vfTz() : null;
    const tzId = (tzObj && tzObj.id) || 'mittag';
    const nachtF = tzId === 'nacht' ? 1.0 : (tzId === 'abend' || tzId === 'morgen' || tzId === 'daemmerung') ? 0.55 : 0.0;

    vfOwWasserMalen(gl, O, pv, cam, sunDir, tSek, isUmw);
    if (!isRefl) {
      vfOwLeuchtturmStrahlMalen(gl, O, pv, cam, tSek, nachtF, regenVal);
      O.lastOceanMainFrame = O.frameNo;
    }
  }
  // Dynamischer 64x64 LOD0-Pool (max. 16 aktive Nahbereichs-Chunks = ~4 MB VRAM, 1:1 zu terrain.bin!)
  function vfOwAcquireHiSlot(gl, O, D, ch, frameSeq) {
    if (ch.hiSlot && ch.hiSlot.chunkIdx === ch.chunkIdx) {
      ch.hiSlot.lastUsedFrame = frameSeq;
      return ch.hiSlot;
    }
    const pool = O.hiPool;
    let slot = null;
    if (pool.length < 16) {
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, O.hiVertsTmp.byteLength, gl.DYNAMIC_DRAW);
      slot = { vbo, chunkIdx: -1, lastUsedFrame: 0, vaoOwner: {} };
      pool.push(slot);
    } else {
      let oldestF = frameSeq - 1;
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[i];
        if (cand.lastUsedFrame < oldestF) { oldestF = cand.lastUsedFrame; slot = cand; }
      }
      if (!slot) return null;
      if (slot.chunkIdx >= 0 && slot.chunkIdx < O.terrChunks.length) {
        const prevCh = O.terrChunks[slot.chunkIdx];
        if (prevCh && prevCh.hiSlot === slot) prevCh.hiSlot = null;
      }
    }
    vfOwTerrainGridFuellen(D, ch.baseX, ch.baseZ, 64, O.hiVertsTmp);
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, O.hiVertsTmp);
    slot.chunkIdx = ch.chunkIdx;
    slot.lastUsedFrame = frameSeq;
    ch.hiSlot = slot;
    return slot;
  }

  function vfOwBauen(gl) {
    const D = vfOwDaten;
    if (!D || !D.heightM) return null;
    const qual = !!(typeof VF !== 'undefined' && VF && VF.grafik);
    vfOwTeleportGraceT = Math.max(vfOwTeleportGraceT, 3.0);

    const tex = vfOwTexturenBauen(gl, D, qual);
    const terr = vfOwTerrainChunksBauen(gl, D);
    const ocean = vfOwOceanBauen(gl, D);
    const roadGeom = vfOwStrassenBauen(gl, D);
    if (typeof VF !== 'undefined' && VF && VF.u3 && typeof vfU3Texturen === 'function') {
      try { vfU3Texturen(gl); } catch (e) { /* optional */ }
    }
    const blitzerGpu = vfOwBlitzerBauen(gl);
    const crateGpu = vfOwKistenBauen(gl);
    const barnGpu = vfOwScheunenBauen(gl, D);
    const beamGeom = vfOwLeuchtturmStrahlBauen(gl, D);
    const splinterDyn = vfOwSplitterGpuInit(gl);
    const useU3Trees = !!(typeof vfU3NaturDa === 'function' && vfU3NaturDa());
    const treeGpu = useU3Trees ? null : vfOwWaldInstBauen(gl, D);

    const terrProg = vfOwTerrainProg(gl, qual);
    const oceanProg = vfOwOceanProg(gl);
    const roadProg = vfOwRoadProg(gl, qual);
    const szeneProg = vfOwSzeneProg(gl);
    const beamProg = vfOwBeamProg(gl);
    // treeProg nur kompilieren falls keine Ultra-U3-Fotobaeume aktiv (Lazy-Init in vfOwMalen)
    const treeProg = useU3Trees ? null : vfOwTreeProg(gl, !!(treeGpu && treeGpu.canInst));

    const szeneTiles = (D.szeneTiles || []).map((t0) => ({
      tx: t0.tx, tz: t0.tz, key: t0.key, file: t0.file,
      box: t0.box.slice(),
      state: 'idle',
      vbo: null,
      count: 0,
      retries: 0,
      retryAfter: 0,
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
      beamProg,
      treeProg,
      tex,
      terrChunks: terr.chunks,
      lodIbos: terr.lodIbos,
      lod0Ibo64: terr.lod0Ibo64,
      hiPool: [],
      hiVertsTmp: new Float32Array((65 * 65 + 4 * 65) * 14),
      hiFrameSeq: 0,
      frameNo: 0,
      lastOceanMainFrame: -1,
      ocean,
      beamGeom,
      roadChunks: roadGeom.roadChunks,
      roadAlphaChunks: roadGeom.roadAlphaChunks,
      infraChunks: roadGeom.infraChunks,
      signChunks: roadGeom.signChunks,
      buoyDyn: roadGeom.buoyDyn,
      blitzerShared: blitzerGpu.blitzerShared,
      blitzerItems: blitzerGpu.blitzerItems,
      blitzerDyn: blitzerGpu.blitzerDyn,
      crateShared: crateGpu.crateShared,
      crateItems: crateGpu.crateItems,
      barnShared: barnGpu.barnShared,
      barnItems: barnGpu.barnItems,
      barnMatTmp: new Float32Array(16),
      splinterDyn,
      szeneTiles,
      szeneInFlight: 0,
      szeneSchVer: 0,
      treeGpu,
      eb: new Float32Array(24),
      tmpOne: [null],
    };
    if (typeof VF !== 'undefined' && VF) VF.ow = ow;
    vfOwHudBauen();
    return ow;
  }

  // 2-Kaskaden-CSM-Fernschatten-Caster fuer Costa Corsa Architektur (Viadukte, Tunnelportale, Haeuser, Hangars, Leuchtturm!)
  function vfOwSchatten2Malen(gl, SP, mat2, cx, cz) {
    const O = (typeof VF !== 'undefined' && VF) ? VF.ow : null;
    if (!O || !SP || !mat2) return false;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const rMax = 250 * VF_OW_MASSSTAB;
    const rMax2 = rMax * rMax;
    const eb2 = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(mat2, O.eb2 || (O.eb2 = new Float32Array(24))) : null;
    if (gl2 && typeof vfGl2VaoEnde === 'function') vfGl2VaoEnde(gl);
    gl.useProgram(SP.p);
    gl.uniformMatrix4fv(SP.m, false, mat2);
    gl.enableVertexAttribArray(SP.ap);
    const drawList = (list, onlyReady) => {
      if (!list || !list.length) return;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || !item.vbo || !item.count) continue;
        if (onlyReady && item.state !== 'ready') continue;
        if (vfOwBoxDist2(item.box, cx, cz) > rMax2) continue;
        if (eb2 && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb2, item.box)) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, item.vbo);
        gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 44, 0);
        gl.drawArrays(gl.TRIANGLES, 0, item.count);
      }
    };
    drawList(O.infraChunks, false);
    drawList(O.szeneTiles, true);
    // 5 Mittelmeer-Steinscheunen werfen reale 2-Kaskaden-CSM-Sonnenschatten (indexiert ueber Uint16 IBO!)
    if (O.barnShared && O.barnShared.vbo && O.barnShared.ibo && O.barnShared.idxCount > 0 && O.barnItems && O.barnItems.length) {
      let boundBarn = false;
      const tmp = O.barnMatTmp || (O.barnMatTmp = new Float32Array(16));
      for (let i = 0; i < O.barnItems.length; i++) {
        const item = O.barnItems[i];
        if (!item || vfOwBoxDist2(item.box, cx, cz) > rMax2) continue;
        if (eb2 && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb2, item.box)) continue;
        if (!boundBarn) {
          gl.bindBuffer(gl.ARRAY_BUFFER, O.barnShared.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, O.barnShared.ibo);
          gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 44, 0);
          boundBarn = true;
        }
        const A = mat2, B = item.model;
        for (let col = 0; col < 4; col++) {
          const b0 = B[col * 4], b1 = B[col * 4 + 1], b2 = B[col * 4 + 2], b3 = B[col * 4 + 3];
          tmp[col * 4]     = A[0] * b0 + A[4] * b1 + A[8]  * b2 + A[12] * b3;
          tmp[col * 4 + 1] = A[1] * b0 + A[5] * b1 + A[9]  * b2 + A[13] * b3;
          tmp[col * 4 + 2] = A[2] * b0 + A[6] * b1 + A[10] * b2 + A[14] * b3;
          tmp[col * 4 + 3] = A[3] * b0 + A[7] * b1 + A[11] * b2 + A[15] * b3;
        }
        gl.uniformMatrix4fv(SP.m, false, tmp);
        gl.drawElements(gl.TRIANGLES, O.barnShared.idxCount, gl.UNSIGNED_SHORT, 0);
      }
      if (boundBarn) gl.uniformMatrix4fv(SP.m, false, mat2);
    }
    gl.disableVertexAttribArray(SP.ap);
    return true;
  }

  function vfOwMalen(gl, pv, auge) {
    if (typeof VF === 'undefined' || !VF) return;
    if (!vfOwDaten) return;

    const wantU3 = vfOwU3Aktiv(gl);
    const wantU3S = wantU3 && typeof vfU3Stufe === 'function' ? vfU3Stufe() : 0;
    if (!VF.ow || VF.ow.gl !== gl || VF.ow.u3 !== wantU3 || VF.ow.u3S !== wantU3S) {
      if (VF.ow) vfOwWeg(VF.ow.gl);
      VF.ow = vfOwBauen(gl);
    }
    const O = VF.ow;
    if (!O || !O.terrProg) return;

    const D = vfOwDaten;
    const eb = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv, O.eb) : null;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const sunDir = (typeof vfSonne === 'function' ? vfSonne() : null) || [0.46, 0.76, 0.45];
    const T = O.tex;
    const ax = auge ? auge[0] : 0, az = auge ? auge[2] : 0;
    const isUmw = !!VF.umwPass;
    const isRefl = isUmw || !!VF.spiegelPass;
    if (!isRefl) O.frameNo = (O.frameNo + 1) | 0;
    const tSek = (typeof VF.frameZeitS === 'number')
      ? VF.frameZeitS
      : ((typeof performance !== 'undefined' ? performance.now() : 0) * 0.001) % 3600;
    const regenVal = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const tzObj = typeof vfTz === 'function' ? vfTz() : null;
    const tzId = (tzObj && tzObj.id) || 'mittag';
    const nachtF = tzId === 'nacht' ? 1.0 : (tzId === 'abend' || tzId === 'morgen' || tzId === 'daemmerung') ? 0.55 : 0.0;

    // Lazy-Scenery-Stream antriggern (nur Hauptpass, max. 2 parallele Downloads, 0 ms Hitch!)
    if (!isRefl) vfOwSzeneStreamUpdate(gl, O, auge);
    const u3Rausch = (O.u3 && typeof VF !== 'undefined' && VF && VF.u3T && VF.u3T.rausch) ? VF.u3T.rausch : null;
    const owUmwTex = (O.u3 && !isUmw && typeof VF !== 'undefined' && VF && VF.umw && VF.umw.fertig)
      ? ((VF.umw.prefFertig && VF.umw.prefTex) || VF.umw.tex) : null;
    const owUmwHdr = (owUmwTex && VF.umw && VF.umw.hdr) ? 1 : 0;

    // -----------------------------------------------------------------------
    // 1. 16 x 16 Frustum-geculltes 4-LOD PBR-Terrain (64x64 LOD0-Pool + 32/16/8 + Portal-Cutouts + CSM!)
    // -----------------------------------------------------------------------
    {
      const P = O.terrProg, u = P.u;
      gl.useProgram(P.p);
      for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
      if (u.m) gl.uniformMatrix4fv(u.m, false, P.pv);
      if (u.regen) gl.uniform1f(u.regen, regenVal);
      if (u.uTunCutP && D.tunCutP) gl.uniform4fv(u.uTunCutP, D.tunCutP);
      if (u.uTunCutD && D.tunCutD) gl.uniform4fv(u.uTunCutD, D.tunCutD);
      if (u.uTunCutS && D.tunCutS) gl.uniform4fv(u.uTunCutS, D.tunCutS);
      if (T) {
        vfOwBindTex(gl, 0, T.grass,   u.uGrass);
        vfOwBindTex(gl, 2, T.rock,    u.uRock);
        vfOwBindTex(gl, 3, T.sand,    u.uSand);
        vfOwBindTex(gl, 4, T.clay,    u.uClay);
        vfOwBindTex(gl, 5, T.gravel,  u.uGravel);
        vfOwBindTex(gl, 6, T.asphalt, u.uAsphalt);
        if (P.hasCobble && T.cobble && u.uCobble) vfOwBindTex(gl, 9, T.cobble, u.uCobble);
      }
      if (P.u3) {
        vfOwU3Setzen(gl, P, auge, 7, true);
        if (P.hasCsm && typeof vfU3FernSchattenBinden === 'function') vfU3FernSchattenBinden(gl, u, 8);
        gl.activeTexture(gl.TEXTURE0);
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

      // Modus-skalierte LOD-Radien (ultra: 220/820/1650 m; Spiegel/Cubemap stets grobes LOD -> +8 FPS!)
      const isUltra = P.u3 && P.u3S >= 3;
      const isQual = !isUltra && ((P.u3 && P.u3S === 2) || (!P.u3 && P.qual));
      const r0M = isUltra ? 220 : (isQual ? 190 : 160);
      const r1M = isRefl ? 360 : (isUltra ? 820 : (isQual ? 680 : 520));
      const r2M = isRefl ? 900 : (isUltra ? 1650 : (isQual ? 1300 : 950));
      const sOw = VF_OW_MASSSTAB;
      const lod0D2 = (r0M * sOw) * (r0M * sOw);
      const lod1D2 = (r1M * sOw) * (r1M * sOw);
      const lod2D2 = (r2M * sOw) * (r2M * sOw);
      const pidT = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(P.p) : 0;
      const frameSeq = isRefl ? O.hiFrameSeq : ++O.hiFrameSeq;
      let hiUploadsLeft = 1;
      let lastTunCut = -1;

      if (!gl2) {
        gl.enableVertexAttribArray(P.ap);
        gl.enableVertexAttribArray(P.an);
        gl.enableVertexAttribArray(P.aw1);
        gl.enableVertexAttribArray(P.aw2);
      }
      for (let i = 0; i < O.terrChunks.length; i++) {
        const ch = O.terrChunks[i];
        if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, ch.box)) continue;
        const d2 = vfOwBoxDist2(ch.box, ax, az);
        const wantCut = ch.hasTunCut ? 1 : 0;
        if (u.uHasTunCut && wantCut !== lastTunCut) { gl.uniform1f(u.uHasTunCut, wantCut); lastTunCut = wantCut; }

        // LOD0: 64x64 (3.906 m, exakt 1:1 zu terrain.bin) aus dem 16-Slot-Nahbereichs-Pool!
        if (!isRefl && d2 < lod0D2 && O.lod0Ibo64) {
          let slot = (ch.hiSlot && ch.hiSlot.chunkIdx === ch.chunkIdx) ? ch.hiSlot : null;
          if (slot) {
            slot.lastUsedFrame = frameSeq;
          } else if (hiUploadsLeft > 0) {
            slot = vfOwAcquireHiSlot(gl, O, D, ch, frameSeq);
            if (slot) hiUploadsLeft--;
          }
          if (slot) {
            const ib0 = O.lod0Ibo64;
            if (gl2) {
              vfGl2VaoHolen(gl, slot.vaoOwner, pidT, () => {
                gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib0.ibo);
                gl.enableVertexAttribArray(P.ap);  gl.vertexAttribPointer(P.ap,  3, gl.FLOAT, false, 56, 0);
                gl.enableVertexAttribArray(P.an);  gl.vertexAttribPointer(P.an,  3, gl.FLOAT, false, 56, 12);
                gl.enableVertexAttribArray(P.aw1); gl.vertexAttribPointer(P.aw1, 4, gl.FLOAT, false, 56, 24);
                gl.enableVertexAttribArray(P.aw2); gl.vertexAttribPointer(P.aw2, 4, gl.FLOAT, false, 56, 40);
              });
              gl.drawElements(gl.TRIANGLES, ib0.count, gl.UNSIGNED_SHORT, 0);
            } else {
              gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
              gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib0.ibo);
              gl.vertexAttribPointer(P.ap,  3, gl.FLOAT, false, 56, 0);
              gl.vertexAttribPointer(P.an,  3, gl.FLOAT, false, 56, 12);
              gl.vertexAttribPointer(P.aw1, 4, gl.FLOAT, false, 56, 24);
              gl.vertexAttribPointer(P.aw2, 4, gl.FLOAT, false, 56, 40);
              gl.drawElements(gl.TRIANGLES, ib0.count, gl.UNSIGNED_SHORT, 0);
            }
            continue;
          }
        }

        const lod = d2 < lod1D2 ? 0 : (d2 < lod2D2 ? 1 : 2);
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
      gl.activeTexture(gl.TEXTURE0);
    }

    // -----------------------------------------------------------------------
    // 2. Opake 3D-Asphalt-/Pflaster-/Runway-Strassen (Pass 3a: CULL_FACE=BACK, Regen-Spiegelmaske, CSM!)
    // -----------------------------------------------------------------------
    const hasOpRoads = !!(O.roadChunks && O.roadChunks.length > 0);
    const hasAlRoads = !!(O.roadAlphaChunks && O.roadAlphaChunks.length > 0);
    const setupRoadProg = (maskeOn) => {
      const RP = O.roadProg, ru = RP.u;
      gl.useProgram(RP.p);
      for (let i = 0; i < 16; i++) RP.pv[i] = pv[i];
      if (ru.m) gl.uniformMatrix4fv(ru.m, false, RP.pv);
      if (ru.regen) gl.uniform1f(ru.regen, regenVal);
      if (ru.uMaske) gl.uniform1f(ru.uMaske, maskeOn ? 1 : 0);
      if (T) {
        vfOwBindTex(gl, 0, T.asphalt, ru.uAsphalt);
        vfOwBindTex(gl, 2, T.cobble,  ru.uCobble);
        vfOwBindTex(gl, 3, T.gravel,  ru.uGravel);
        vfOwBindTex(gl, 4, T.clay,    ru.uClay);
        if (RP.hasSand && T.sand && ru.uSand) vfOwBindTex(gl, 9, T.sand, ru.uSand);
      }
      if (RP.u3) {
        vfOwU3Setzen(gl, RP, auge, 7, true);
        if (ru.uRauschAn) gl.uniform1f(ru.uRauschAn, u3Rausch ? 1 : 0);
        if (u3Rausch && ru.uRausch) vfOwBindTex(gl, 6, u3Rausch, ru.uRausch);
        if (ru.umwAn) gl.uniform1f(ru.umwAn, owUmwTex ? 1 : 0);
        if (ru.umwHdr) gl.uniform1f(ru.umwHdr, owUmwHdr);
        if (ru.umwU) {
          gl.activeTexture(gl.TEXTURE5);
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, owUmwTex);
          if (ru._umwU !== 5) { gl.uniform1i(ru.umwU, 5); ru._umwU = 5; }
        }
        if (RP.hasCsm && typeof vfU3FernSchattenBinden === 'function') vfU3FernSchattenBinden(gl, ru, 8);
        gl.activeTexture(gl.TEXTURE0);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, ru);
        if (ru.uSunDir) gl.uniform3f(ru.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (ru.aug && auge) gl.uniform3f(ru.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }
      return RP;
    };
    if (O.roadProg && hasOpRoads) {
      const wantMask = !!(VF.zielFb && !isRefl && regenVal > 0.04);
      const RP = setupRoadProg(wantMask);
      const pidR = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(RP.p) : 0;
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.5);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      if (!gl2) {
        gl.enableVertexAttribArray(RP.ap);
        gl.enableVertexAttribArray(RP.an);
        gl.enableVertexAttribArray(RP.auv);
        gl.enableVertexAttribArray(RP.ameta);
      }
      vfOwDrawRoadList(gl, gl2, RP, pidR, eb, O.roadChunks);
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(RP.ap);
        gl.disableVertexAttribArray(RP.an);
        gl.disableVertexAttribArray(RP.auv);
        gl.disableVertexAttribArray(RP.ameta);
      }
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (RP.u3 && RP.u.umwU) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); }
      gl.activeTexture(gl.TEXTURE0);
    }

    // -----------------------------------------------------------------------
    // 2B. Weich auslaufende Schotter-/Sand-/Dirt-Baender & Einmuendungen (VOR Infrastruktur & KI-Verkehr -> uebermalt nie Verkehrsschatten!)
    // -----------------------------------------------------------------------
    if (O.roadProg && hasAlRoads) {
      const RP = setupRoadProg(false);
      const pidR = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(RP.p) : 0;
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.5);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      if (!gl2) {
        gl.enableVertexAttribArray(RP.ap);
        gl.enableVertexAttribArray(RP.an);
        gl.enableVertexAttribArray(RP.auv);
        gl.enableVertexAttribArray(RP.ameta);
      }
      vfOwDrawRoadList(gl, gl2, RP, pidR, eb, O.roadAlphaChunks);
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(RP.ap);
        gl.disableVertexAttribArray(RP.an);
        gl.disableVertexAttribArray(RP.auv);
        gl.disableVertexAttribArray(RP.ameta);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (RP.u3 && RP.u.umwU) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); }
      gl.activeTexture(gl.TEXTURE0);
    }

    // -----------------------------------------------------------------------
    // 3. 3D-Infrastruktur (Viadukte, Tunnel, Leitplanken, Schilder, Cafés) + Lazy-3D-Szene + Cycles-PBR-Scheunen + Blitzer/Kisten
    // -----------------------------------------------------------------------
    if (O.szeneProg) {
      const SP = O.szeneProg, su = SP.u;
      gl.useProgram(SP.p);
      for (let i = 0; i < 16; i++) SP.pv[i] = pv[i];
      if (su.m) gl.uniformMatrix4fv(su.m, false, SP.pv);
      if (su.uModel) gl.uniformMatrix4fv(su.uModel, false, VF_OW_ID4);
      if (su.uNacht) gl.uniform1f(su.uNacht, nachtF);
      if (su.uPbrAn) gl.uniform1f(su.uPbrAn, 0.0);
      if (T && T.atlas) vfOwBindTex(gl, 0, T.atlas, su.uAtlas);
      if (SP.u3) {
        vfOwU3Setzen(gl, SP, auge, 2, false);
        if (su.umwAn) gl.uniform1f(su.umwAn, owUmwTex ? 1 : 0);
        if (su.umwHdr) gl.uniform1f(su.umwHdr, owUmwHdr);
        if (su.umwU) {
          gl.activeTexture(gl.TEXTURE5);
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, owUmwTex);
          if (su._umwU !== 5) { gl.uniform1i(su.umwU, 5); su._umwU = 5; }
        }
        if (SP.hasCsm && typeof vfU3FernSchattenBinden === 'function') vfU3FernSchattenBinden(gl, su, 8);
        gl.activeTexture(gl.TEXTURE0);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, su);
        if (su.uSunDir) gl.uniform3f(su.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (su.aug && auge) gl.uniform3f(su.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }

      gl.disable(gl.CULL_FACE);
      const pidS = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(SP.p) : 0;
      if (!gl2) {
        gl.enableVertexAttribArray(SP.ap);
        gl.enableVertexAttribArray(SP.an);
        gl.enableVertexAttribArray(SP.auv);
        gl.enableVertexAttribArray(SP.ac);
      }

      if (O.infraChunks && O.infraChunks.length) vfOwDrawBatch11(gl, gl2, SP, pidS, eb, O.infraChunks, false);
      if (O.szeneTiles && O.szeneTiles.length) vfOwDrawBatch11(gl, gl2, SP, pidS, eb, O.szeneTiles, true);

      // Italienische Richtungs-Schilder & Café-Tafeln (markenfreier 2x6 Canvas-Atlas T.signs)
      if (!isRefl && O.signChunks && O.signChunks.length && T && T.signs) {
        vfOwBindTex(gl, 0, T.signs, su.uAtlas);
        vfOwDrawBatch11(gl, gl2, SP, pidS, eb, O.signChunks, false);
        if (T.atlas) vfOwBindTex(gl, 0, T.atlas, su.uAtlas);
      }

      // 5 Filmreferenz-Mittelmeer-Steinscheunen (indexierter IBO + echte Cycles Normal- & ORM-PBR-Maps + Laternen-Emissive!)
      if (O.barnShared && O.barnShared.ibo && O.barnShared.idxCount > 0 && O.barnItems && O.barnItems.length && T && T.barnAlbedo) {
        const maxBarnD2 = ((isRefl ? 420 : 880) * VF_OW_MASSSTAB) * ((isRefl ? 420 : 880) * VF_OW_MASSSTAB);
        const hasBarnPbr = !!(T.barnNrm && T.barnOrm && su.uPbrAn && su.uNrmTex && su.uOrmTex);
        let boundBarn = false;
        for (let bi = 0; bi < O.barnItems.length; bi++) {
          const item = O.barnItems[bi];
          if (!item || vfOwBoxDist2(item.box, ax, az) > maxBarnD2) continue;
          if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, item.box)) continue;
          if (!boundBarn) {
            vfOwBindTex(gl, 0, T.barnAlbedo, su.uAtlas);
            if (hasBarnPbr) {
              vfOwBindTex(gl, 3, T.barnNrm, su.uNrmTex);
              vfOwBindTex(gl, 4, T.barnOrm, su.uOrmTex);
              gl.uniform1f(su.uPbrAn, 1.0);
              gl.activeTexture(gl.TEXTURE0);
            }
            vfOwBindShared11Idx(gl, gl2, SP, pidS, O.barnShared);
            boundBarn = true;
          }
          if (su.uModel) gl.uniformMatrix4fv(su.uModel, false, item.model);
          gl.drawElements(gl.TRIANGLES, O.barnShared.idxCount, gl.UNSIGNED_SHORT, 0);
        }
        if (boundBarn) {
          if (su.uModel) gl.uniformMatrix4fv(su.uModel, false, VF_OW_ID4);
          if (su.uPbrAn) gl.uniform1f(su.uPbrAn, 0.0);
          if (T && T.atlas) vfOwBindTex(gl, 0, T.atlas, su.uAtlas);
        }
      }

      // Blitzer, Holzkisten, Splitter & Kanalbojen-Lichter im Umwelt- & Spiegel-Pass ueberspringen!
      if (!isRefl) {
        if (O.buoyDyn) vfOwBuoyDynMalen(gl, O, SP, gl2, pidS, tSek);
        // 6 Filmreferenz-3D-Blitzer: einzeln Distanz- (> 260 m) & Frustum-gecullt ueber 1 gemeinsamen VBO!
        let anyBlitzerVis = false;
        if (O.blitzerShared && O.blitzerShared.count > 0 && O.blitzerItems && O.blitzerItems.length) {
          const maxBzD2 = (260 * VF_OW_MASSSTAB) * (260 * VF_OW_MASSSTAB);
          let boundBz = false;
          for (let bi = 0; bi < O.blitzerItems.length; bi++) {
            const item = O.blitzerItems[bi];
            if (!item || vfOwBoxDist2(item.box, ax, az) > maxBzD2) continue;
            if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, item.box)) continue;
            if (!boundBz) {
              vfOwBindShared11(gl, gl2, SP, pidS, O.blitzerShared);
              boundBz = true;
            }
            if (su.uModel) gl.uniformMatrix4fv(su.uModel, false, item.model);
            gl.drawArrays(gl.TRIANGLES, 0, O.blitzerShared.count);
            anyBlitzerVis = true;
          }
          if (boundBz && su.uModel) gl.uniformMatrix4fv(su.uModel, false, VF_OW_ID4);
        }
        if (anyBlitzerVis && O.blitzerDyn) {
          vfOwBlitzerDynUpdate(gl, O);
          if (O.blitzerDyn.count > 0) {
            O.tmpOne[0] = O.blitzerDyn;
            vfOwDrawBatch11(gl, gl2, SP, pidS, eb, O.tmpOne, false);
          }
        }

        // 12 Filmreferenz-3D-Holzkisten: 1 gemeinsamer Detail-VBO (~360 KB) + per-Kiste Transform & 420-m-Culling!
        if (O.crateShared && O.crateShared.count > 0 && O.crateItems && O.crateItems.length) {
          const maxCrateD2 = (420 * VF_OW_MASSSTAB) * (420 * VF_OW_MASSSTAB);
          let boundCr = false;
          for (let ci = 0; ci < O.crateItems.length; ci++) {
            const item = O.crateItems[ci];
            if (!item || !item.crate || item.crate.smashed) continue;
            if (vfOwBoxDist2(item.box, ax, az) > maxCrateD2) continue;
            if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, item.box)) continue;
            if (!boundCr) {
              vfOwBindShared11(gl, gl2, SP, pidS, O.crateShared);
              boundCr = true;
            }
            if (su.uModel) gl.uniformMatrix4fv(su.uModel, false, item.model);
            gl.drawArrays(gl.TRIANGLES, 0, O.crateShared.count);
          }
          if (boundCr && su.uModel) gl.uniformMatrix4fv(su.uModel, false, VF_OW_ID4);
        }

        // Wirbelnde 3D-Holzsplitter zerstoerter Kisten
        if (O.splinterDyn && vfOwChalSt.splinters.length > 0) {
          vfOwSplitterMalen(gl, O, SP, gl2, pidS);
        }
      }

      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(SP.ap);
        gl.disableVertexAttribArray(SP.an);
        gl.disableVertexAttribArray(SP.auv);
        gl.disableVertexAttribArray(SP.ac);
      }
      if (SP.u3 && su.umwU) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); }
      gl.activeTexture(gl.TEXTURE0);
    }

    // -----------------------------------------------------------------------
    // 4. Kompakter instanzierter Fallback-Mittelmeer-Wald (wird bei aktiven U3-Fotobaeumen sofort freigegeben!)
    // -----------------------------------------------------------------------
    const hatU3Baeume = !!(typeof vfU3NaturDa === 'function' && vfU3NaturDa());
    if (hatU3Baeume) {
      if (O.treeGpu) vfOwWaldInstWeg(gl, O);
    } else {
      if (!O.treeGpu && D.trees && D.trees.count > 0) {
        O.treeGpu = vfOwWaldInstBauen(gl, D);
      }
      if (!O.treeProg && O.treeGpu) {
        O.treeProg = vfOwTreeProg(gl, !!O.treeGpu.canInst);
      }
      if (O.treeProg && O.treeGpu) {
        vfOwWaldInstMalen(gl, O, pv, auge, sunDir, tSek, eb, isRefl);
      }
    }

    // -----------------------------------------------------------------------
    // 5. KI-Verkehr zeichnen (opaker Pass VOR dem transparenten Ozean; nicht in Reflexion/Umwelt!)
    // -----------------------------------------------------------------------
    if (!isRefl && typeof vfVerkehrMalen === 'function') {
      vfVerkehrMalen(gl, pv, auge, nachtF);
    }

    // -----------------------------------------------------------------------
    // 6. Ozean & Leuchtturm-Lichtkegel: im Hauptpass regulär via vfOwMalenTrans NACH vfU3HimmelSpaet!
    //    (Fallback-Schutz fuer Spiegel-/Cubemap-Pass oder falls vfOwMalenTrans nicht separat verdrahtet ist)
    // -----------------------------------------------------------------------
    if (isRefl || !vfOwTransSeparat) {
      vfOwWasserMalen(gl, O, pv, auge, sunDir, tSek, isUmw);
      if (!isRefl) vfOwLeuchtturmStrahlMalen(gl, O, pv, auge, tSek, nachtF, regenVal);
    }
  }

  function vfOwWeg(gl) {
    vfOwHudWeg();
    vfOwSektorReset();
    vfOwSektor.ergebnis = null;
    vfOwSektor.ergebnisRestS = 0;
    vfOwChalSt.splinters.length = 0;
    vfOwColPrevMx = NaN;
    vfOwColPrevMz = NaN;
    // Geschubste Hero-Cars sauber zuruecksetzen fuer sauberen Neustart
    if (vfOwHeroes && Array.isArray(vfOwHeroes.list)) {
      for (let i = 0; i < vfOwHeroes.list.length; i++) {
        const h = vfOwHeroes.list[i];
        if (!h) continue;
        h.shoved = false;
        h.shovedByPlayer = false;
        h.recovering = false;
        h.sOffset = 0;
        h.shoveT = 0;
        h.shoveOffDist = 0;
        h.takedownReported = false;
      }
    }
    if (typeof vfVerkehrReset === 'function') {
      try { vfVerkehrReset(); } catch (e) { /* egal */ }
    }
    if (typeof VF === 'undefined' || !VF || !VF.ow) return;
    const O = VF.ow;
    O.disposed = true;
    const ctx = gl || O.gl;
    if (ctx && !(ctx.isContextLost && ctx.isContextLost())) {
      try {
        const freeList = (list) => {
          if (!list) return;
          for (let i = 0; i < list.length; i++) {
            if (typeof vfGl2VaoWeg === 'function') {
              vfGl2VaoWeg(ctx, list[i]);
              if (list[i].vaoOwner) vfGl2VaoWeg(ctx, list[i].vaoOwner);
            }
            if (list[i].vbo) ctx.deleteBuffer(list[i].vbo);
            if (list[i].ibo) ctx.deleteBuffer(list[i].ibo);
          }
        };
        freeList(O.terrChunks);
        freeList(O.hiPool);
        freeList(O.roadChunks);
        freeList(O.roadAlphaChunks);
        freeList(O.infraChunks);
        freeList(O.signChunks);
        freeList(O.szeneTiles);
        vfOwWaldInstWeg(ctx, O);
        if (O.buoyDyn) freeList([O.buoyDyn]);
        if (O.blitzerShared) freeList([O.blitzerShared]);
        if (O.blitzerDyn) freeList([O.blitzerDyn]);
        if (O.crateShared) freeList([O.crateShared]);
        if (O.barnShared) freeList([O.barnShared]);
        if (O.beamGeom) freeList([O.beamGeom]);
        if (O.splinterDyn) {
          if (typeof vfGl2VaoWeg === 'function' && O.splinterDyn.vaoOwner) vfGl2VaoWeg(ctx, O.splinterDyn.vaoOwner);
          if (O.splinterDyn.vbo) ctx.deleteBuffer(O.splinterDyn.vbo);
        }
        if (O.lodIbos) {
          for (let i = 0; i < O.lodIbos.length; i++) {
            if (O.lodIbos[i] && O.lodIbos[i].ibo) ctx.deleteBuffer(O.lodIbos[i].ibo);
          }
        }
        if (O.lod0Ibo64 && O.lod0Ibo64.ibo) ctx.deleteBuffer(O.lod0Ibo64.ibo);
        if (O.ocean) {
          if (typeof vfGl2VaoWeg === 'function' && O.ocean.vaoOwner) vfGl2VaoWeg(ctx, O.ocean.vaoOwner);
          if (O.ocean.vbo) ctx.deleteBuffer(O.ocean.vbo);
          if (O.ocean.ibo) ctx.deleteBuffer(O.ocean.ibo);
        }
        if (O.tex) {
          ['grass', 'rock', 'sand', 'clay', 'gravel', 'asphalt', 'cobble', 'atlas', 'barnAlbedo', 'barnNrm', 'barnOrm', 'signs', 'depth'].forEach((k) => {
            if (O.tex[k]) ctx.deleteTexture(O.tex[k]);
          });
        }
        if (O.terrProg && O.terrProg.p) ctx.deleteProgram(O.terrProg.p);
        if (O.oceanProg && O.oceanProg.p) ctx.deleteProgram(O.oceanProg.p);
        if (O.roadProg && O.roadProg.p) ctx.deleteProgram(O.roadProg.p);
        if (O.szeneProg && O.szeneProg.p) ctx.deleteProgram(O.szeneProg.p);
        if (O.beamProg && O.beamProg.p) ctx.deleteProgram(O.beamProg.p);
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
    const kmh = vfOwSpielerKmh();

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

  // Schnellreise zu Hub M1..M6 oder Zielkoordinaten {x, z, yM, h} fuer ALLE Fahrzeugtypen
  function vfOwTeleport(hubIdOrIdx) {
    if (typeof VF === 'undefined' || !VF) return false;
    const D = vfOwDaten;
    const hubs = (D && Array.isArray(D.hubs)) ? D.hubs : [];
    let hub = null;

    if (hubIdOrIdx && typeof hubIdOrIdx === 'object' && Number.isFinite(hubIdOrIdx.x) && Number.isFinite(hubIdOrIdx.z)) {
      hub = hubIdOrIdx;
    } else if (typeof hubIdOrIdx === 'number' && hubIdOrIdx >= 0 && hubIdOrIdx < hubs.length) {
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
    const optYM = Number.isFinite(hub.yM) ? hub.yM : (Number.isFinite(hub.y) ? hub.y : undefined);

    VF.x = wx;
    VF.y = wz;
    VF.h = heading;
    vfOwFahrzeugAnhalten();
    const bSpawn = vfOwBoden(wx, wz, optYM);
    VF.z = bSpawn.z;
    VF.owLastYM = bSpawn.zM;

    if (VF.hubschrauber || VF.flieger) {
      VF.roll = 0;
      VF.pitch = 0;
      VF.hubLuft = false;
      VF.hubWrack = null;
      if (VF.flieger && typeof vfFlugStart === 'function') {
        VF.flug = vfFlugStart();
        VF.z = Math.max(VF.z || 0, bSpawn.z + 0.4);
      } else {
        VF.flug = null;
      }
    }

    // Kamera sanft auf den neuen Hub einrasten + 3 s Teleport-Schutz + 65 m Verkehrs-Puffer (auch fuer 145 km/h Autostrada!)
    vfOwTeleportGraceT = 3.0;
    vfOwColPrevMx = NaN;
    vfOwColPrevMz = NaN;
    if (typeof vfVerkehrRaeumeUm === 'function') vfVerkehrRaeumeUm(wx, wz, 65);
    VF.kam = null;
    VF.kamRel = null;
    vfOwSektorReset();
    vfOwSektor.ergebnis = null;
    vfOwSektor.ergebnisRestS = 0;

    if (typeof showHudToast === 'function' && hub.name) {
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
    vfOwScheunenSchritt(dts);
    vfOwHeroSchritt(dts);
    vfOwSektorSchritt(dts);
    vfOwWasserGrenze(dts);
    if (vfOwTeleportGraceT > 0) vfOwTeleportGraceT = Math.max(0, vfOwTeleportGraceT - dts);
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
      + '.vf-ow-banner{position:absolute;top:max(8px,env(safe-area-inset-top));left:50%;transform:translate(-50%,-8px);z-index:24;pointer-events:none;opacity:0;max-width:min(82vw,520px);padding:.48em 1.15em;border:0;border-top:2px solid var(--vf-linie,#00a3e0);border-radius:0;background:var(--vf-bg,rgba(8,10,14,.8));color:#f3f4f6;font-family:var(--k-font,"Bahnschrift SemiCondensed","Bahnschrift","Roboto Condensed","Arial Narrow",system-ui,sans-serif);font-size:calc(var(--vf-s,15px) * .95);font-weight:700;letter-spacing:.08em;text-transform:uppercase;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:opacity .22s ease,transform .22s ease}'
      + '.vf-ow-banner.show{opacity:1;transform:translate(-50%,0)}'
      + '.vf-ow-banner.unlock{border-top-color:#f5c400}'
      + '@media (max-width:760px){.vf-ow-hud{top:46px;right:8px}.vf-ow-banner{top:max(8px,env(safe-area-inset-top));font-size:calc(var(--vf-s,13px) * .85);padding:.4em .85em}.vf-ow-reg,.vf-ow-hubs{max-width:142px;width:142px}.vf-ow-chal{width:196px}.vf-ow-act{max-width:176px}.vf-ow-btn{font-size:9.5px;padding:3px 5px}}';
    document.head.appendChild(st);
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
    chalToggle.textContent = '★ 0/' + VF_CC_ALLE_IDS.length;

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
        { id: 'nordicx8',     name: 'Nordic X8 Twin-Turbo' },
        { id: 'furaieclipse', name: 'Furao Eclipse Konzept' },
        { id: 'boxer919',     name: 'Boxer 919 Hybrid' },
      ] },
      { key: 'kisten',   label: 'Holzkisten',           steps: [
        { id: 'fmcmach70',    name: 'FMC Mach 70 Fastback' },
        { id: 'fmc500v8',     name: 'FMC 500 V8 Fastback' },
        { id: 'bavaria46',    name: 'Bavaria 46 Coupé' },
      ] },
      { key: 'takedown', label: 'NPCs abdrängen',       steps: [
        { id: 'vulturezr',    name: 'Vulture GT V8' },
        { id: 'bellini84',    name: 'Bellini 84 Flat-12' },
        { id: 'fmc40mk2',     name: 'FMC 40 MkII' },
      ] },
      { key: 'scheune',  label: 'Scheunenfunde',        steps: [
        { id: 'boxer950',    name: 'Boxer 950 Gruppe-B' },
        { id: 'mercora300',  name: 'Mercora 300 Flügeltürer' },
        { id: 'kurogane280', name: 'Kurogane Z280' },
        { id: 'archer64',    name: 'Archer 64 Klassik' },
        { id: 'torero85',    name: 'Torero 85 Keil' },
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
      chalRows.push({ def: cd, row, lbl, cnt, stepEls });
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

    // Subtiles Blitzer-Foto-Blitz-Overlay + kurzer Freischalt-Hinweis oben am Bildschirmrand (blockiert keine Eingaben)
    const flashEl = document.createElement('div');
    flashEl.className = 'vf-ow-flash';
    const bannerEl = document.createElement('div');
    bannerEl.className = 'vf-ow-banner';
    bannerEl.setAttribute('role', 'status');
    bannerEl.setAttribute('aria-live', 'polite');
    VF.schicht.appendChild(flashEl);
    VF.schicht.appendChild(bannerEl);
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
      bannerEl,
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
    if (!vfOwI18nBound && typeof i18nOnLangChange === 'function') {
      vfOwI18nBound = true;
      i18nOnLangChange(vfOwHudSpracheAktualisieren);
    }
  }

  function vfOwHudSpracheAktualisieren() {
    if (!vfOwHud) return;
    if (vfOwHud.trafBtn) {
      const idx = vfOwClamp(vfOwVerkehrStufe | 0, 0, VF_OW_VERKEHR_STUFEN.length - 1);
      vfOwHud.trafBtn.textContent = vfOwT(VF_OW_VERKEHR_STUFEN[idx].label);
    }
    if (vfOwHud.chalRows) {
      for (let i = 0; i < vfOwHud.chalRows.length; i++) {
        const r = vfOwHud.chalRows[i];
        if (r && r.lbl && r.def) r.lbl.textContent = vfOwT(r.def.label);
      }
    }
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
      const cur = d.key === 'blitzer' ? p.blitzer : (d.key === 'kisten' ? p.kisten : (d.key === 'scheune' ? (p.scheunen || 0) : p.takedown));
      const zielN = d.steps.length || 3;
      let alleDone = r.stepEls.length > 0 ? true : (cur >= zielN);
      for (let j = 0; j < r.stepEls.length; j++) {
        const sEl = r.stepEls[j];
        const ok = !!p.frei[sEl.id];
        if (!ok) alleDone = false;
        sEl.el.classList.toggle('ok', ok);
        sEl.el.textContent = (ok ? '✓ ' : (sEl.idx + '. ')) + sEl.name;
      }
      r.row.classList.toggle('done', alleDone);
      if (alleDone) {
        if (d.key === 'blitzer') r.cnt.textContent = '✓ ' + cur + '/' + Math.max(6, VF_OW_BLITZER_SPECS.length);
        else if (d.key === 'kisten') r.cnt.textContent = '✓ ' + cur + '/' + Math.max(12, VF_OW_KISTEN_SPECS.length);
        else r.cnt.textContent = '✓ ' + zielN + '/' + zielN;
      } else {
        r.cnt.textContent = Math.min(cur, zielN) + '/' + zielN;
      }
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

    // 1. Regions-Badge + Hoehe (nur bei Aenderung schreiben; im Flug ASL fuer Heli & Flieger!)
    const zi = vfOwZonenInfo(VF.x, VF.y, VF.owLastYM);
    const altM = (VF.hubschrauber || VF.flieger) ? Math.max(0, Math.round((VF.z || 0) / s)) : Math.max(0, Math.round(zi.heightM));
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
    if (vfOwBannerTimer) {
      clearTimeout(vfOwBannerTimer);
      vfOwBannerTimer = null;
    }
    vfOwBannerQueue.length = 0;
    if (vfOwHud && vfOwHud.hudEl) {
      vfOwHud.hudEl.style.display = vfOwHud.hudEl.dataset.owPrevDisplay || '';
      vfOwHud.hudEl.hidden = false;
      delete vfOwHud.hudEl.dataset.owPrevDisplay;
    }
    if (vfOwHud && vfOwHud.flashEl && vfOwHud.flashEl.parentNode) {
      vfOwHud.flashEl.parentNode.removeChild(vfOwHud.flashEl);
    }
    if (vfOwHud && vfOwHud.bannerEl && vfOwHud.bannerEl.parentNode) {
      vfOwHud.bannerEl.parentNode.removeChild(vfOwHud.bannerEl);
    }
    if (vfOwHud && vfOwHud.root && vfOwHud.root.parentNode) {
      vfOwHud.root.parentNode.removeChild(vfOwHud.root);
    }
    vfOwHud = null;
  }
