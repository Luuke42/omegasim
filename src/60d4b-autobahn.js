  // ============ INFINITE AUTOBAHN - BAB A 7 (Flensburg <-> Fuessen, endlos prozedural) ====
  //
  // Features:
  //   1. Endlos prozedurale 2x3-spurige deutsche Bundesautobahn BAB A 7 (962 km Flensburg -> Fuessen
  //      mit nahtloser Nord-Rueckfahrt) inkl. 3,40 m Standstreifen, sanften Hochgeschwindigkeitskurven
  //      (R = 540..1460 m, gebundener Kurs-Korridor ohne Selbstschnitt) und sanften Mittelgebirgs-Huegeln.
  //   2. Sichtbare 3-spurige Gegenfahrbahn auf gleicher Hoehenebene ueber betoniertem Mittelstreifen
  //      mit Blendschutz-Lamellen, klaren StVO-Markierungen, Gegenverkehr & kameraausgerichteten DRL/Scheinwerfern.
  //   3. Authentisches deutsches Rechtsfahrgebot (~67 % rechts, ~26 % Mitte, ~7 % sehr schnell links),
  //      Richtungsblinker mit 1-s-Vorankuendigung, Baustellen-Reissverschlussverfahren, echte Staus mit
  //      Stauende-Warnblinkern, Windschatten & Lkw-Sogwelle bei 200+ km/h.
  //   4. Echte BAB A 7 Anschlussstellen alle 2,4..3,6 km mit DIN-RA3-retroreflektierenden StVO-Schildern,
  //      alternierenden VBA-LED-Schilderbruecken (120/100/80 + gruene Spurpfeile), Anpralldaempfer-Keil,
  //      Laermschutzwanden, Notrufsaeulen, Betriebskilometern, fiktiven Omega-Rasthof/NovaOil-Anlagen
  //      und rotierenden Windkraftanlagen auf fernen Huegelkaemmen.
  //   5. 100 % deterministische Weltgenerierung je Seed fuer Multiplayer-Sync, Dual-Bubble-Splitscreen-P2,
  //      Hubschrauber-/Drohnen-/Flugzeug-Luftschritt, Far-LOD-Horizontband & Frustum-Culling.

  const VF_AB_MASSSTAB = 1.845;          // 1:1 Welt-Einheiten je Meter (identisch zu echten Strecken & Infinite Rallye)
  const VF_AB_DS = 5.0;                  // 5 m Stuetzpunktabstand entlang der Mittellinie
  const VF_AB_CHUNK_N = 32;              // 32 Segmente je Chunk = 160 m Chunklaenge
  const VF_AB_CHUNKS_VOR = 4;            // 4 Detail-Chunks voraus (~640 m) + Far-LOD-Band bis ~1.760 m
  const VF_AB_CHUNKS_HINTEN = 2;         // 2 Chunks hinter dem Spieler (~320 m fuer Rueckspiegel)
  const VF_AB_CHUNKS_VOR_LUFT = 5;       // 5 Detail-Chunks voraus (~800 m) im Flugmodus
  const VF_AB_CHUNKS_HINTEN_LUFT = 3;    // 3 Chunks hinterher im Flugmodus
  const VF_AB_FAR_LOD_COUNT = 7;         // 7 guenstige Far-LOD-Chunks (+5..+11 -> +1.120 m Horizontband!)
  const VF_AB_DEFAULT_SEED = 0x00A7F707; // Deterministischer Standard-Seed fuer BAB A 7
  const VF_AB_REKORD_STORE = 'omegasim-vf-autobahn-rekord';

  // Querschnitt der deutschen 3-spurigen Autobahn (in Metern, q > 0 = RECHTS, q < 0 = LINKS):
  //   Gegenfahrbahn:  q = -25.6 .. -11.2 (3 Spuren + Standstreifen, eigene Querneigung auf gleicher Hoehe)
  //   Mittelstreifen: q = -11.2 .. -7.6  (Gruen + Betonschutzwand mit Blendschutz + W-Profil-Schutzplanken)
  //   Spur 3 (Links): q = -7.00 .. -3.35 (Mitte -5.175)
  //   Spur 2 (Mitte): q = -3.35 .. +0.30 (Mitte -1.525)
  //   Spur 1 (Rechts):q = +0.30 .. +4.05 (Mitte +2.175)
  //   Standstreifen:  q = +4.05 .. +7.45 (Mitte +5.75, 3,40 m breit, Startposition)
  //   Leitplanke R:   q = +8.10          (oeffnet sich an Ausfahrten + Anpralldaempfer an Teilungsinsel)
  const VF_AB_LANES = [-5.175, -1.525, 2.175];           // 0 = Links (sehr schnell), 1 = Mitte (schneller), 2 = Rechts (Hauptverkehr)
  const VF_AB_ONCOMING_LANES = [-13.025, -16.675, -20.375]; // 0 = Gegen-Links, 1 = Gegen-Mitte, 2 = Gegen-Rechts
  const VF_AB_SHOULDER_Q = 5.75;
  const VF_AB_LEFT_WALL_Q = -7.60;
  const VF_AB_RIGHT_WALL_Q = 7.95;

  // Reale BAB A 7 Anschlussstellen (962 km, Deutschlands laengste Autobahn: Flensburg -> Fuessen und nahtlos zurueck)
  const VF_AB_A7_EXITS = [
    { as: 2,   name: 'Flensburg',                kmA7: 4,   fernzielS: 'Hamburg',  fernzielS2: 'Hannover', fernzielN: 'Flensburg', fernzielN2: 'Grenze DK' },
    { as: 5,   name: 'Schleswig / Schuby',       kmA7: 33,  fernzielS: 'Hamburg',  fernzielS2: 'Hannover', fernzielN: 'Flensburg', fernzielN2: 'Schleswig' },
    { as: 8,   name: 'Rendsburg / Büdelsdorf',   kmA7: 60,  fernzielS: 'Hamburg',  fernzielS2: 'Hannover', fernzielN: 'Flensburg', fernzielN2: 'Schleswig' },
    { as: 14,  name: 'Neumünster-Mitte',         kmA7: 98,  fernzielS: 'Hamburg',  fernzielS2: 'Hannover', fernzielN: 'Flensburg', fernzielN2: 'Kiel' },
    { as: 26,  name: 'Hamburg-Stellingen',       kmA7: 152, fernzielS: 'Hannover', fernzielS2: 'Kassel',   fernzielN: 'Flensburg', fernzielN2: 'Kiel' },
    { as: 39,  name: 'Bispingen',                kmA7: 214, fernzielS: 'Hannover', fernzielS2: 'Kassel',   fernzielN: 'Hamburg',   fernzielN2: 'Flensburg' },
    { as: 45,  name: 'Soltau-Süd',               kmA7: 242, fernzielS: 'Hannover', fernzielS2: 'Kassel',   fernzielN: 'Hamburg',   fernzielN2: 'Flensburg' },
    { as: 56,  name: 'Hannover-Kirchhorst',      kmA7: 299, fernzielS: 'Kassel',   fernzielS2: 'Würzburg', fernzielN: 'Hamburg',   fernzielN2: 'Flensburg' },
    { as: 62,  name: 'Hildesheim',               kmA7: 331, fernzielS: 'Kassel',   fernzielS2: 'Würzburg', fernzielN: 'Hannover',  fernzielN2: 'Hamburg' },
    { as: 73,  name: 'Göttingen',                kmA7: 394, fernzielS: 'Kassel',   fernzielS2: 'Würzburg', fernzielN: 'Hannover',  fernzielN2: 'Hamburg' },
    { as: 79,  name: 'Kassel-Mitte',             kmA7: 433, fernzielS: 'Fulda',    fernzielS2: 'Würzburg', fernzielN: 'Hannover',  fernzielN2: 'Hamburg' },
    { as: 86,  name: 'Bad Hersfeld-West',        kmA7: 486, fernzielS: 'Fulda',    fernzielS2: 'Würzburg', fernzielN: 'Kassel',    fernzielN2: 'Hannover' },
    { as: 91,  name: 'Fulda-Nord',               kmA7: 525, fernzielS: 'Würzburg', fernzielS2: 'Ulm',      fernzielN: 'Kassel',    fernzielN2: 'Hannover' },
    { as: 101, name: 'Würzburg / Estenfeld',     kmA7: 604, fernzielS: 'Ulm',      fernzielS2: 'Füssen',   fernzielN: 'Fulda',     fernzielN2: 'Kassel' },
    { as: 108, name: 'Rothenburg ob der Tauber', kmA7: 663, fernzielS: 'Ulm',      fernzielS2: 'Füssen',   fernzielN: 'Würzburg',  fernzielN2: 'Kassel' },
    { as: 110, name: 'Feuchtwangen-West',        kmA7: 691, fernzielS: 'Ulm',      fernzielS2: 'Füssen',   fernzielN: 'Würzburg',  fernzielN2: 'Kassel' },
    { as: 118, name: 'Ulm-West',                 kmA7: 786, fernzielS: 'Kempten',  fernzielS2: 'Füssen',   fernzielN: 'Würzburg',  fernzielN2: 'Kassel' },
    { as: 128, name: 'Memmingen-Süd',            kmA7: 856, fernzielS: 'Kempten',  fernzielS2: 'Füssen',   fernzielN: 'Ulm',       fernzielN2: 'Würzburg' },
    { as: 135, name: 'Kempten',                  kmA7: 896, fernzielS: 'Füssen',   fernzielS2: 'Reutte',   fernzielN: 'Ulm',       fernzielN2: 'Würzburg' },
    { as: 139, name: 'Füssen',                   kmA7: 960, fernzielS: 'Füssen',   fernzielS2: 'Reutte',   fernzielN: 'Ulm',       fernzielN2: 'Würzburg' },
  ];

  // Fiktive markenfreie OmegaSim-Rasthoefe entlang der A 7
  const VF_AB_RASTHOF_NAMEN = [
    'Omega-Rasthof Nordheide',
    'Autohof Bergblick',
    'Omega-Rasthof Kasseler Höhen',
    'Rasthof Rhöntal',
    'Autohof Mainblick',
    'Omega-Rasthof Allgäutor',
  ];

  // Realistische Betriebskilometer-Anker fuer Entfernungstafeln (Z.453)
  const VF_AB_A7_FERNZIEL_KM = {
    'Grenze DK': 0,
    'Flensburg': 4,
    'Schleswig': 33,
    'Kiel': 96,
    'Hamburg': 152,
    'Hannover': 299,
    'Kassel': 433,
    'Fulda': 525,
    'Würzburg': 604,
    'Ulm': 786,
    'Kempten': 896,
    'Füssen': 962,
    'Reutte': 978,
  };

  function vfAbT(str) {
    return typeof t === 'function' ? t(str) : str;
  }

  function vfIstAutobahnModus() {
    try { return typeof vfStreckeWahl === 'function' && vfStreckeWahl() === 'autobahn'; } catch (e) { return false; }
  }
  function vfAutobahnAktiv() {
    return !!(typeof VF !== 'undefined' && VF && VF.autobahn);
  }

  // ---- Nahtlose Ping-Pong-Sequenz entlang der BAB A 7 (Nord -> Sued -> Nord -> ...) ----
  function vfAbA7ExitAtStep(stepIdx) {
    const n = VF_AB_A7_EXITS.length;
    const period = Math.max(1, (n - 1) * 2);
    const k = ((stepIdx | 0) % period + period) % period;
    const southbound = k < n;
    const idx = southbound ? k : (period - k);
    const entry = VF_AB_A7_EXITS[idx];
    const dirSign = southbound ? 1 : -1;
    const fernziel = (southbound && idx < n - 1) ? entry.fernzielS : entry.fernzielN;
    const fernziel2 = (southbound && idx < n - 1) ? entry.fernzielS2 : entry.fernzielN2;
    const d1 = Math.max(8, Math.round(Math.abs((VF_AB_A7_FERNZIEL_KM[fernziel] !== undefined ? VF_AB_A7_FERNZIEL_KM[fernziel] : entry.kmA7 + 60) - entry.kmA7)));
    const d2 = Math.max(d1 + 24, Math.round(Math.abs((VF_AB_A7_FERNZIEL_KM[fernziel2] !== undefined ? VF_AB_A7_FERNZIEL_KM[fernziel2] : entry.kmA7 + 160) - entry.kmA7)));
    return {
      stepIdx: stepIdx | 0,
      idx,
      as: entry.as,
      name: entry.name,
      kmA7: entry.kmA7,
      direction: (southbound && idx < n - 1) ? 'S' : 'N',
      dirSign,
      fernziel,
      fernziel2,
      distKm1: d1,
      distKm2: d2,
    };
  }

  // ---- Vorschau-SVG fuer Streckenwahl & Ladebild ----
  function vfAutobahnVorschauSvg() {
    return '<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg">'
      + '<defs>'
      + '<linearGradient id="abSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1b3e6e"/><stop offset="52%" stop-color="#5a88b8"/><stop offset="100%" stop-color="#d8c5a0"/></linearGradient>'
      + '<linearGradient id="abRd" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#454a52"/><stop offset="100%" stop-color="#1d2026"/></linearGradient>'
      + '</defs>'
      + '<rect width="320" height="180" fill="url(#abSky)"/>'
      + '<path d="M0 98 Q70 74 148 92 T320 84 L320 180 L0 180 Z" fill="#2c4430"/>'
      + '<path d="M0 108 Q90 92 175 104 T320 98 L320 180 L0 180 Z" fill="#243826"/>'
      + '<polygon points="104,102 132,102 2,180 0,180 0,152" fill="url(#abRd)" opacity="0.92"/>'
      + '<polygon points="138,102 186,102 318,180 36,180" fill="url(#abRd)"/>'
      + '<polygon points="177,102 186,102 318,180 264,180" fill="#272b33"/>'
      + '<line x1="177" y1="102" x2="264" y2="180" stroke="#f0f2f5" stroke-width="2.4"/>'
      + '<line x1="160" y1="102" x2="184" y2="180" stroke="#e4e8ee" stroke-width="1.6" stroke-dasharray="10,10"/>'
      + '<line x1="147" y1="102" x2="108" y2="180" stroke="#e4e8ee" stroke-width="1.6" stroke-dasharray="10,10"/>'
      + '<line x1="138" y1="102" x2="36" y2="180" stroke="#cfd6de" stroke-width="2.1"/>'
      + '<rect x="86" y="52" width="148" height="24" rx="2" fill="#0b4a99" stroke="#eef4ff" stroke-width="1.5"/>'
      + '<polygon points="97,64 102,58 112,58 117,64 112,70 102,70" fill="#0b4a99" stroke="#ffffff" stroke-width="1.2"/>'
      + '<text x="107" y="67" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="9" font-weight="900">7</text>'
      + '<rect x="124" y="57" width="98" height="5" rx="1" fill="#ffffff" opacity="0.9"/>'
      + '<rect x="124" y="66" width="70" height="4" rx="1" fill="#cfe4ff" opacity="0.82"/>'
      + '<line x1="94" y1="76" x2="94" y2="112" stroke="#8a96a3" stroke-width="2.5"/>'
      + '<line x1="226" y1="76" x2="226" y2="112" stroke="#8a96a3" stroke-width="2.5"/>'
      + '<circle cx="62" cy="138" r="2.2" fill="#fff5cc"/><circle cx="70" cy="138" r="2.2" fill="#fff5cc"/>'
      + '<rect x="200" y="138" width="22" height="10" rx="3" fill="#b82520"/>'
      + '<circle cx="204" cy="144" r="2.2" fill="#ff3b2f"/><circle cx="218" cy="144" r="2.2" fill="#ff3b2f"/>'
      + '<rect x="150" y="122" width="14" height="7" rx="2" fill="#d8dde4"/>'
      + '<circle cx="153" cy="126" r="1.4" fill="#ff4030"/><circle cx="161" cy="126" r="1.4" fill="#ff4030"/>'
      + '<rect x="242" y="152" width="28" height="12" rx="3" fill="#f5b800"/>'
      + '<circle cx="248" cy="158" r="2.4" fill="#ff2a1f"/><circle cx="264" cy="158" r="2.4" fill="#ff2a1f"/>'
      + '</svg>';
  }

  // ---- Deterministische PRNG, Seed-Hash & Noise Helfer ----
  function vfAbHashSeed(seedOpt) {
    if (seedOpt === undefined || seedOpt === null || seedOpt === '') return VF_AB_DEFAULT_SEED;
    if (typeof seedOpt === 'number' && Number.isFinite(seedOpt)) {
      return (seedOpt >>> 0) || VF_AB_DEFAULT_SEED;
    }
    const str = String(seedOpt);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h >>> 0) || VF_AB_DEFAULT_SEED;
  }

  function vfAbPrng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function vfAbClamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function vfAbSmooth(a, b, x) {
    const t = vfAbClamp((x - a) / (b - a || 1), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function vfAbWrapDeg(d) {
    return ((((d || 0) % 360) + 540) % 360) - 180;
  }
  function vfAbHash2(ix, iz) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vfAbNoise2(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = vfAbHash2(ix, iz), b = vfAbHash2(ix + 1, iz);
    const c = vfAbHash2(ix, iz + 1), d = vfAbHash2(ix + 1, iz + 1);
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uz;
  }
  function vfAbHillRaw(p) {
    return Math.sin(p * 0.00145) * 14.5
      + Math.sin(p * 0.00315 + 1.4) * 7.8
      + Math.cos(p * 0.00072 + 2.6) * 12.0;
  }
  function vfAbHillY(sM, seedOff) {
    // Sanfte deutsche Mittelgebirgs-Autobahn (z.B. Kasseler Hoehen auf der A 7, max. ca. +-4.5 % Steigung)
    // rawHill(0) subtrahieren, damit s = 0..260 m niemals eine steile Startrampe bildet!
    const y = vfAbHillRaw(sM + seedOff) - vfAbHillRaw(seedOff);
    const fade = vfAbSmooth(0, 260, sM);
    return y * fade;
  }

  // ---- 100 % Deterministischer Strecken-Zustand (getrennte PRNG-Streams fuer Welt & Verkehr!) ----
  function vfAbStateNeu(seedOpt) {
    const seed = vfAbHashSeed(seedOpt);
    const initRng = vfAbPrng((seed ^ 0x11a70001) >>> 0);
    const curveRng = vfAbPrng((seed ^ 0x22a70002) >>> 0);
    const exitRng = vfAbPrng((seed ^ 0x33a70003) >>> 0);
    const bauRng = vfAbPrng((seed ^ 0x44a70004) >>> 0);
    const brueckeRng = vfAbPrng((seed ^ 0x55a70005) >>> 0);
    const gantryRng = vfAbPrng((seed ^ 0x66a70006) >>> 0);
    const trafficRng = vfAbPrng((seed ^ 0x77a70007) >>> 0);
    const worldRng = vfAbPrng((seed ^ 0x88a70008) >>> 0);

    let rekordM = 0;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        rekordM = Math.max(0, parseFloat(localStorage.getItem(VF_AB_REKORD_STORE)) || 0);
      }
    } catch (e) { rekordM = 0; }

    const A = {
      seed,
      rng: trafficRng,
      curveRng,
      exitRng,
      bauRng,
      brueckeRng,
      gantryRng,
      trafficRng,
      worldRng,
      hillOff: initRng() * 6000,
      pts: [],
      sNext: 0,
      xCur: 0,
      yCur: 0,
      hCur: 0,                 // Radiant (0 = Norden / -Z)
      hPlan: 0,                // Kumulativer geplanter Kurs (gebunden in [-0.88, +0.88] rad -> nie Selbstschnitt!)
      kappaCur: 0,
      curvePlan: [],           // { s0, s1, kappaMax }
      curveBuiltTo: 0,
      baustellen: [],          // { id, s0, s1, side (+1 rechts, -1 links), taperLen }
      baustelleNextS: 3050 + Math.round(bauRng() * 350),
      ausfahrten: [],          // { id, as, name, kmA7, direction, fernziel, fernziel2, distKm1, distKm2, sStart, sSplit, sEnd, sTaperEnd, passed }
      ausfahrtNextS: 2180 + Math.round(exitRng() * 180),
      ausfahrtStep: 0,
      bruecken: [],            // { s }
      brueckeNextS: 440 + Math.round(brueckeRng() * 140),
      gantries: [],            // { s, kind, title, sub, asNum, fernziel, fernziel2, side, vbaSpeed, vbaBauSide }
      gantryNextS: 220,
      gantrySeq: 0,
      roadsideSigns: [],       // { s, kind, asNum, title, sub, fernziel, fernziel2, distKm1, distKm2, qOff, isGore }
      roadsideInit: false,
      soundWalls: [],          // { s0, s1, side (+1 rechts, -1 links) }
      soundWallNextS: 920 + Math.round(worldRng() * 480),
      rasthofe: [],            // { id, sCenter, name }
      rasthofNextS: 4100 + Math.round(worldRng() * 750),
      staus: [],               // { id, s0, s1, baseMs }
      stauNextS: 5600 + Math.round(worldRng() * 1600),
      chunks: new Map(),
      farChunks: new Map(),
      u3Stand: 0,
      res: null,
      traffic: [],
      trafficIdSeq: 1,
      trafficPhase: initRng() * Math.PI * 2,
      densityNow: 0.50,
      densityLabel: 'Mittel',
      stauActive: false,
      stauDistM: Infinity,
      // Spieler 1 Zustand
      s: 22,
      idx: 4,
      distM: 0,
      rekordM,
      timeS: 0,
      topKmh: 0,
      overtakes: 0,
      exited: false,
      exitDialogOpen: false,
      rumbleCooldown: 0,
      wallRumbleCd: 0,
      wakeRumbleCd: 0,
      lastQ: VF_AB_SHOULDER_Q,
      onShoulder: true,
      isAirborne: false,
      wrongWayT: 0,
      wrongWay: false,
      wrongWayToastCd: 0,
      slipstreamNow: 0,
      // Spieler 2 (Splitscreen) Zustand
      p2Active: false,
      p2S: 10,
      p2Idx: 2,
      p2Q: VF_AB_SHOULDER_Q,
      p2V: 0,
      p2PrevQ: VF_AB_SHOULDER_Q,
      p2PrevX: null,
      p2PrevY: null,
      p2OnShoulder: true,
      p2RumbleCooldown: 0,
      p2WallRumbleCd: 0,
      baustelleWarned: new Set(),
      ausfahrtWarned: new Set(),
      hudEl: null,
    };

    // Fruehe Entfernungstafel (Zeichen 453) direkt nach dem Start bei s = 460 m
    const firstInfo = vfAbA7ExitAtStep(0);
    A.roadsideSigns.push({
      s: 460,
      kind: 'distance',
      asNum: firstInfo.as,
      title: firstInfo.fernziel,
      sub: firstInfo.fernziel2,
      distKm1: firstInfo.distKm1,
      distKm2: firstInfo.distKm2,
      qOff: 9.25,
    });
    A.roadsideInit = true;

    vfAbVorausBauen(A, 960);
    return A;
  }

  function vfAbKurvenPlanen(A, bisS) {
    const rng = A.curveRng;
    while (A.curveBuiltTo < bisS) {
      const s0 = A.curveBuiltTo;
      if (s0 < 340) {
        A.curvePlan.push({ s0, s1: 340, kappaMax: 0 });
        A.curveBuiltTo = 340;
        continue;
      }
      const isCurve = rng() < 0.52;
      if (!isCurve) {
        const len = 380 + rng() * 460;
        A.curvePlan.push({ s0, s1: s0 + len, kappaMax: 0 });
        A.curveBuiltTo = s0 + len;
      } else {
        const len = 360 + rng() * 420;
        const radius = 540 + rng() * 920;
        // Gebundener Kurs-Random-Walk: bei |hPlan| > 0.72 rad (~41 deg) Richtung zuruecklenken -> nie Schleife/Selbstschnitt!
        let dir;
        if (A.hPlan > 0.72) dir = -1;
        else if (A.hPlan < -0.72) dir = 1;
        else {
          const probPos = 0.5 - vfAbClamp(A.hPlan / 1.44, -0.42, 0.42);
          dir = rng() < probPos ? 1 : -1;
        }
        let kappaMax = dir / radius;
        const dH = 0.5 * kappaMax * len;
        if (Math.abs(A.hPlan + dH) > 0.88) {
          dir = A.hPlan >= 0 ? -1 : 1;
          kappaMax = dir / radius;
        }
        A.hPlan += 0.5 * kappaMax * len;
        A.curvePlan.push({ s0, s1: s0 + len, kappaMax });
        A.curveBuiltTo = s0 + len;
      }
    }
  }

  function vfAbKappaAt(A, sM) {
    for (let i = A.curvePlan.length - 1; i >= 0; i--) {
      const c = A.curvePlan[i];
      if (sM >= c.s0 && sM <= c.s1) {
        if (!c.kappaMax) return 0;
        const u = (sM - c.s0) / Math.max(1, c.s1 - c.s0);
        const env = Math.sin(u * Math.PI);
        return c.kappaMax * env * env;
      }
    }
    return 0;
  }

  function vfAbFernzielBei(A, sM) {
    for (let i = 0; i < A.ausfahrten.length; i++) {
      const ex = A.ausfahrten[i];
      if (ex.sSplit >= sM - 80) {
        return {
          fernziel: ex.fernziel,
          fernziel2: ex.fernziel2,
          distKm1: ex.distKm1,
          distKm2: ex.distKm2,
          direction: ex.direction,
          nextAs: ex.as,
          nextName: ex.name,
        };
      }
    }
    const fb = vfAbA7ExitAtStep(A.ausfahrtStep);
    return {
      fernziel: fb.fernziel,
      fernziel2: fb.fernziel2,
      distKm1: fb.distKm1,
      distKm2: fb.distKm2,
      direction: fb.direction,
      nextAs: fb.as,
      nextName: fb.name,
    };
  }

  function vfAbEventsPlanen(A, bisS) {
    // Strikt azyklische Planungs-Kaskade -> 100 % schrittweiten-unabhaengige Deterministik!
    //   1. Ausfahrten (+3600 m) -> 2. Baustellen (+1400 m) -> 3. Bruecken (+1000 m)
    //   -> 4. Schilder- & VBA-LED-Bruecken (+800 m) -> 5. Rasthoefe, Laermschutzwaende & Staus (+1000 m)
    const gLenBefore = A.gantries.length;

    // 1. Echte BAB A 7 Anschlussstellen alle 2.4..3.6 km
    while (A.ausfahrtNextS < bisS + 3600) {
      const sSplit = A.ausfahrtNextS;
      const info = vfAbA7ExitAtStep(A.ausfahrtStep++);
      const ex = {
        id: A.ausfahrten.length + 1,
        as: info.as,
        name: info.name,
        kmA7: info.kmA7,
        direction: info.direction,
        fernziel: info.fernziel,
        fernziel2: info.fernziel2,
        distKm1: info.distKm1,
        distKm2: info.distKm2,
        sStart: sSplit - 220,
        sSplit,
        sEnd: sSplit + 240,
        sTaperEnd: sSplit + 350, // Sanftes Auslaufen der Rampe statt abrupter 18,7-m-Abbruchkante!
        passed: false,
      };
      A.ausfahrten.push(ex);

      A.roadsideSigns.push({
        s: sSplit - 1000,
        kind: 'exit1000',
        asNum: ex.as,
        title: ex.name,
        sub: '1000 m',
        qOff: 9.15,
      });

      A.gantries.push({
        s: sSplit - 500,
        kind: 'exit500',
        asNum: ex.as,
        title: ex.name,
        sub: '500 m',
        fernziel: ex.fernziel,
        fernziel2: ex.fernziel2,
      });

      A.gantries.push({
        s: sSplit - 80,
        kind: 'exitNow',
        asNum: ex.as,
        title: ex.name,
        sub: 'Ausfahrt',
        fernziel: ex.fernziel,
        fernziel2: ex.fernziel2,
      });

      A.roadsideSigns.push({
        s: sSplit + 86,
        kind: 'exitGore',
        asNum: ex.as,
        title: ex.name,
        sub: 'Ausfahrt',
        qOff: 9.05,
        isGore: true,
      });

      const nextInfo = vfAbA7ExitAtStep(A.ausfahrtStep);
      A.roadsideSigns.push({
        s: ex.sTaperEnd + 240,
        kind: 'distance',
        asNum: nextInfo.as,
        title: nextInfo.fernziel,
        sub: nextInfo.fernziel2,
        distKm1: nextInfo.distKm1,
        distKm2: nextInfo.distKm2,
        qOff: 9.25,
      });

      A.ausfahrtNextS = sSplit + 2400 + Math.round(A.exitRng() * 1200);
    }

    // 2. Baustellen planen (alle ~2.8..4.4 km, niemals kollidierend mit Ausfahrt-Rampe oder 500-m-Vorwegweiser)
    while (A.baustelleNextS < bisS + 1400) {
      const s0 = A.baustelleNextS;
      const len = 540 + Math.round(A.bauRng() * 260);
      let clash = false;
      for (let i = 0; i < A.ausfahrten.length; i++) {
        const ex = A.ausfahrten[i];
        if (s0 + len + 680 > ex.sSplit && s0 - 420 < ex.sTaperEnd + 160) { clash = true; break; }
      }
      if (clash) {
        A.baustelleNextS = s0 + 750;
        continue;
      }
      const side = (A.baustellen.length % 2 === 0) ? 1 : -1;
      const b = {
        id: A.baustellen.length + 1,
        s0,
        s1: s0 + len,
        taperLen: 150,
        side,
      };
      A.baustellen.push(b);
      A.gantries.push({
        s: s0 - 340,
        kind: 'baustelle',
        title: 'BAUSTELLE',
        sub: side > 0 ? 'RECHTS GESPERRT' : 'LINKS GESPERRT',
        side,
      });
      // Zusaetzliche VBA-LED-Schilderbruecke (80 + Spurpfeile) 620 m vor der Baustelle
      let vbaClash = false;
      const sVba = s0 - 620;
      for (let i = 0; i < A.gantries.length; i++) {
        if (Math.abs(A.gantries[i].s - sVba) < 160) { vbaClash = true; break; }
      }
      if (!vbaClash && sVba > 350) {
        A.gantries.push({
          s: sVba,
          kind: 'vba',
          vbaSpeed: 80,
          vbaBauSide: side,
          title: '80',
          sub: 'VBA',
        });
      }
      A.baustelleNextS = s0 + len + 2600 + Math.round(A.bauRng() * 1600);
    }

    // 3. Autobahn-Ueberfuehrungsbruecken
    while (A.brueckeNextS < bisS + 1000) {
      const sb = A.brueckeNextS;
      let clash = false;
      for (let i = 0; i < A.ausfahrten.length; i++) {
        if (sb > A.ausfahrten[i].sStart - 110 && sb < A.ausfahrten[i].sTaperEnd + 110) { clash = true; break; }
      }
      for (let i = 0; !clash && i < A.gantries.length; i++) {
        if (A.gantries[i].kind !== 'highway' && Math.abs(A.gantries[i].s - sb) < 95) { clash = true; break; }
      }
      if (!clash) A.bruecken.push({ s: sb });
      A.brueckeNextS = sb + 1350 + Math.round(A.brueckeRng() * 950);
    }

    // 4. Regulaere BAB A 7 Fernziel-Schilderbruecken alternierend mit modernen VBA-LED-Schilderbruecken
    while (A.gantryNextS < bisS + 800) {
      const sg = A.gantryNextS;
      let clash = false;
      for (let i = 0; i < A.gantries.length; i++) {
        if (Math.abs(A.gantries[i].s - sg) < 340) { clash = true; break; }
      }
      for (let i = 0; !clash && i < A.bruecken.length; i++) {
        if (Math.abs(A.bruecken[i].s - sg) < 95) { clash = true; break; }
      }
      if (!clash) {
        const seq = A.gantrySeq++;
        if ((seq & 1) === 1) {
          const spd = (seq % 4 === 1) ? 120 : 100;
          A.gantries.push({
            s: sg,
            kind: 'vba',
            vbaSpeed: spd,
            vbaBauSide: 0,
            title: String(spd),
            sub: 'VBA',
          });
        } else {
          const fz = vfAbFernzielBei(A, sg);
          A.gantries.push({
            s: sg,
            kind: 'highway',
            title: fz.fernziel,
            sub: fz.fernziel2,
            fernziel: fz.fernziel,
            fernziel2: fz.fernziel2,
          });
        }
      }
      A.gantryNextS = sg + 1150 + Math.round(A.gantryRng() * 480);
    }

    // 5a. Fiktive Omega-Rasthof / NovaOil Rasthoefe alle ~6.5 km
    while (A.rasthofNextS < bisS + 1100) {
      const sr = A.rasthofNextS;
      let clash = false;
      for (let i = 0; i < A.ausfahrten.length; i++) {
        if (sr + 220 > A.ausfahrten[i].sStart - 200 && sr - 220 < A.ausfahrten[i].sTaperEnd + 200) { clash = true; break; }
      }
      for (let i = 0; !clash && i < A.bruecken.length; i++) {
        if (Math.abs(A.bruecken[i].s - sr) < 150) { clash = true; break; }
      }
      for (let i = 0; !clash && i < A.baustellen.length; i++) {
        if (sr + 140 > A.baustellen[i].s0 - 220 && sr - 140 < A.baustellen[i].s1 + 160) { clash = true; break; }
      }
      if (clash) {
        A.rasthofNextS = sr + 620;
        continue;
      }
      const id = A.rasthofe.length + 1;
      const name = VF_AB_RASTHOF_NAMEN[(id - 1) % VF_AB_RASTHOF_NAMEN.length];
      A.rasthofe.push({ id, sCenter: sr, name });
      // Blaues Rasthof-Vorankuendigungsschild 500 m voraus (P + WC + Tankstelle)
      A.roadsideSigns.push({
        s: sr - 500,
        kind: 'rasthof',
        title: name,
        sub: '500 m',
        qOff: 9.25,
      });
      A.rasthofNextS = sr + 6100 + Math.round(A.worldRng() * 900);
    }

    // 5b. Modulare Laermschutzwaende (~400..650 m Abschnitte, ohne Konflikt mit Ausfahrten, Bruecken oder Rasthoefen)
    while (A.soundWallNextS < bisS + 1000) {
      const sw0 = A.soundWallNextS;
      const swLen = 400 + Math.round(A.worldRng() * 250);
      const sw1 = sw0 + swLen;
      const side = (A.soundWalls.length & 1) === 0 ? 1 : -1;
      let clash = false;
      if (side > 0) {
        for (let i = 0; i < A.ausfahrten.length; i++) {
          if (sw1 > A.ausfahrten[i].sStart - 60 && sw0 < A.ausfahrten[i].sTaperEnd + 60) { clash = true; break; }
        }
        for (let i = 0; !clash && i < A.rasthofe.length; i++) {
          if (sw1 > A.rasthofe[i].sCenter - 160 && sw0 < A.rasthofe[i].sCenter + 160) { clash = true; break; }
        }
      }
      for (let i = 0; !clash && i < A.bruecken.length; i++) {
        if (A.bruecken[i].s > sw0 - 30 && A.bruecken[i].s < sw1 + 30) { clash = true; break; }
      }
      if (!clash) {
        A.soundWalls.push({ s0: sw0, s1: sw1, side });
      }
      A.soundWallNextS = sw1 + 2600 + Math.round(A.worldRng() * 1900);
    }

    // 5c. Deterministische Stau-Zonen (alle ~9..12 km ab ~5,6 km)
    while (A.stauNextS < bisS + 1200) {
      const st0 = A.stauNextS;
      const stLen = 480 + Math.round(A.worldRng() * 340);
      A.staus.push({
        id: A.staus.length + 1,
        s0: st0,
        s1: st0 + stLen,
        baseMs: 1.8 + A.worldRng() * 4.2, // ~6..22 km/h Stop-and-Go!
      });
      A.stauNextS = st0 + stLen + 8800 + Math.round(A.worldRng() * 3000);
    }

    if (A.gantries.length !== gLenBefore) {
      A.gantries.sort((a, b) => a.s - b.s);
    }
  }

  function vfAbBaustelleBei(A, sM) {
    for (let i = 0; i < A.baustellen.length; i++) {
      const b = A.baustellen[i];
      if (sM >= b.s0 - b.taperLen && sM <= b.s1 + 90) return b;
    }
    return null;
  }
  function vfAbAusfahrtBei(A, sM) {
    for (let i = 0; i < A.ausfahrten.length; i++) {
      const ex = A.ausfahrten[i];
      const endS = ex.sTaperEnd !== undefined ? ex.sTaperEnd : ex.sEnd;
      if (sM >= ex.sStart && sM <= endS) return ex;
    }
    return null;
  }
  function vfAbAusfahrtBreite(ex, sM) {
    if (!ex || sM < ex.sStart) return 0;
    const endT = ex.sTaperEnd !== undefined ? ex.sTaperEnd : ex.sEnd;
    if (sM > endT) return 0;
    if (sM < ex.sSplit) {
      return 4.2 * vfAbSmooth(ex.sStart, ex.sSplit, sM);
    }
    if (sM <= ex.sEnd) {
      const t = vfAbClamp((sM - ex.sSplit) / Math.max(1, ex.sEnd - ex.sSplit), 0, 1);
      return 4.2 + 14.5 * t * t;
    }
    // Sanftes Auslaufen hinter ex.sEnd ohne 18,7-m-Abbruchwand!
    return 18.7 * (1.0 - vfAbSmooth(ex.sEnd, endT, sM));
  }
  function vfAbStauBei(A, sM) {
    if (!A || !A.staus) return null;
    for (let i = 0; i < A.staus.length; i++) {
      const st = A.staus[i];
      if (sM >= st.s0 && sM <= st.s1) return st;
    }
    return null;
  }
  function vfAbBrueckeNah(A, sM, pad) {
    const p = pad || 7.5;
    for (let i = 0; i < A.bruecken.length; i++) {
      if (Math.abs(A.bruecken[i].s - sM) < p) return true;
    }
    return false;
  }

  function vfAbVorausBauen(A, zielS) {
    vfAbKurvenPlanen(A, zielS + 220);
    vfAbEventsPlanen(A, zielS + 220);
    const sc = VF_AB_MASSSTAB;
    while (A.sNext <= zielS) {
      const sM = A.sNext;
      const kappa = vfAbKappaAt(A, sM);
      const zM = vfAbHillY(sM, A.hillOff);
      const dzDs = (vfAbHillY(sM + 2.0, A.hillOff) - vfAbHillY(sM - 2.0, A.hillOff)) / 4.0;
      const bank = vfAbClamp(-kappa * 18.0, -0.045, 0.045);
      const fx = Math.sin(A.hCur), fy = -Math.cos(A.hCur);
      const rx = Math.cos(A.hCur), ry = Math.sin(A.hCur);
      const bau = vfAbBaustelleBei(A, sM);
      const ex = vfAbAusfahrtBei(A, sM);
      const exW = vfAbAusfahrtBreite(ex, sM);
      let bauMask = 0;
      if (bau) {
        if (sM >= bau.s0 && sM <= bau.s1) bauMask = bau.side > 0 ? 1 : -1;
        else if (sM >= bau.s0 - bau.taperLen && sM < bau.s0) {
          const tt = vfAbSmooth(bau.s0 - bau.taperLen, bau.s0, sM);
          bauMask = (bau.side > 0 ? 1 : -1) * tt;
        } else if (sM > bau.s1 && sM <= bau.s1 + 90) {
          const tt = 1 - vfAbSmooth(bau.s1, bau.s1 + 90, sM);
          bauMask = (bau.side > 0 ? 1 : -1) * tt;
        }
      }
      A.pts.push({
        s: sM,
        x: A.xCur * sc,
        y: A.yCur * sc,
        z: zM * sc,
        xM: A.xCur,
        yM: A.yCur,
        zM,
        h: A.hCur * 180 / Math.PI,
        hRad: A.hCur,
        fx, fy, rx, ry,
        kappa,
        pitch: Math.atan(dzDs),
        bank,
        bauMask,
        exW,
        exSplit: ex && sM >= ex.sSplit ? (sM - ex.sSplit) : -1,
      });
      const kMid = vfAbKappaAt(A, sM + VF_AB_DS * 0.5);
      const hMid = A.hCur + kMid * VF_AB_DS * 0.5;
      A.xCur += Math.sin(hMid) * VF_AB_DS;
      A.yCur += -Math.cos(hMid) * VF_AB_DS;
      A.hCur += kMid * VF_AB_DS;
      A.sNext += VF_AB_DS;
    }
  }

  // ---- Spline-Abfrage, hochpraezise Projektion & Welt<->Spline-Konvertierung (< 0.01 m) ----
  function vfAbSampleS(A, sM) {
    const pts = A.pts;
    if (!pts.length) return null;
    const f = vfAbClamp(sM / VF_AB_DS, 0, pts.length - 1.0001);
    const i = Math.floor(f), tt = f - i;
    const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)];
    const xM = a.xM + (b.xM - a.xM) * tt;
    const yM = a.yM + (b.yM - a.yM) * tt;
    const zM = a.zM + (b.zM - a.zM) * tt;
    const fx = a.fx + (b.fx - a.fx) * tt, fy = a.fy + (b.fy - a.fy) * tt;
    const fl = Math.hypot(fx, fy) || 1;
    const fxs = fx / fl, fys = fy / fl;
    return {
      s: vfAbClamp(sM, 0, (pts.length - 1) * VF_AB_DS),
      xM, yM, zM,
      x: xM * VF_AB_MASSSTAB,
      y: yM * VF_AB_MASSSTAB,
      z: zM * VF_AB_MASSSTAB,
      fx: fxs, fy: fys,
      rx: -fys, ry: fxs,
      h: Math.atan2(fxs, -fys) * 180 / Math.PI,
      kappa: a.kappa + (b.kappa - a.kappa) * tt,
      pitch: a.pitch + (b.pitch - a.pitch) * tt,
      bank: a.bank + (b.bank - a.bank) * tt,
      bauMask: a.bauMask + (b.bauMask - a.bauMask) * tt,
      exW: a.exW + (b.exW - a.exW) * tt,
      exSplit: (a.exSplit >= 0 || b.exSplit >= 0) ? Math.max(a.exSplit, b.exSplit) : -1,
    };
  }

  function vfAbProj(A, xW, yW, hintIdx, wideSearch) {
    const pts = A.pts;
    if (pts.length < 2) return null;
    const sc = VF_AB_MASSSTAB;
    const xM = xW / sc, yM = yW / sc;
    const maxSeg = pts.length - 2;
    const centerIdx = vfAbClamp(
      (hintIdx !== undefined && hintIdx !== null && Number.isFinite(hintIdx)) ? (hintIdx | 0) : (A.idx || 0),
      0, maxSeg
    );

    const scanRange = (lo, hi) => {
      let bI = lo, bT = 0, bD2 = Infinity;
      for (let i = lo; i <= hi; i++) {
        const p = pts[i], q = pts[i + 1];
        const dx = q.xM - p.xM, dy = q.yM - p.yM;
        const l2 = dx * dx + dy * dy || 1;
        const tt = vfAbClamp(((xM - p.xM) * dx + (yM - p.yM) * dy) / l2, 0, 1);
        const px = p.xM + dx * tt, py = p.yM + dy * tt;
        const d2 = (xM - px) * (xM - px) + (yM - py) * (yM - py);
        if (d2 < bD2) { bD2 = d2; bI = i; bT = tt; }
      }
      return { i: bI, t: bT, d2: bD2 };
    };

    const i0 = Math.max(0, centerIdx - 48);
    const i1 = Math.min(maxSeg, centerIdx + 84);
    let best = scanRange(i0, i1);

    const hitEdge = (best.i === i0 && i0 > 0) || (best.i === i1 && i1 < maxSeg);
    if (wideSearch || hitEdge || best.d2 > 65 * 65) {
      let coarseI = best.i, coarseD2 = best.d2;
      const stride = pts.length > 400 ? 6 : 2;
      for (let i = 0; i <= maxSeg; i += stride) {
        const p = pts[i];
        const d2 = (xM - p.xM) * (xM - p.xM) + (yM - p.yM) * (yM - p.yM);
        if (d2 < coarseD2) { coarseD2 = d2; coarseI = i; }
      }
      const gLo = Math.max(0, coarseI - stride * 2);
      const gHi = Math.min(maxSeg, coarseI + stride * 2);
      const wideBest = scanRange(gLo, gHi);
      if (wideBest.d2 < best.d2) best = wideBest;
    }

    const maxS = (pts.length - 1) * VF_AB_DS;
    let sEst = vfAbClamp(pts[best.i].s + VF_AB_DS * best.t, 0, maxS);
    for (let iter = 0; iter < 2; iter++) {
      const spN = vfAbSampleS(A, sEst);
      if (!spN) break;
      const dx = xM - spN.xM, dy = yM - spN.yM;
      const along = dx * spN.fx + dy * spN.fy;
      const qEst = dx * spN.rx + dy * spN.ry;
      const denom = Math.max(0.25, 1.0 - spN.kappa * qEst);
      sEst = vfAbClamp(sEst + along / denom, 0, maxS);
    }

    const sp = vfAbSampleS(A, sEst);
    if (!sp) return null;
    const qM = (xM - sp.xM) * sp.rx + (yM - sp.yM) * sp.ry;
    const bestIdx = vfAbClamp(Math.floor(sp.s / VF_AB_DS), 0, maxSeg);
    return {
      idx: bestIdx,
      s: sp.s,
      qM,
      pxM: sp.xM, pyM: sp.yM, pzM: sp.zM,
      px: sp.x, py: sp.y, pz: sp.z,
      fx: sp.fx, fy: sp.fy, rx: sp.rx, ry: sp.ry,
      h: sp.h,
      kappa: sp.kappa,
      pitch: sp.pitch,
      bank: sp.bank,
      bauMask: sp.bauMask,
      exW: sp.exW,
      exSplit: sp.exSplit,
    };
  }

  function vfAbTerrainHeightAt(p, qM) {
    const roadRightEdge = 7.8 + (p.exW || 0);
    let yM;
    if (qM >= -7.8 && qM <= roadRightEdge) {
      yM = p.zM + (qM + 1.5) * p.bank;
    } else if (qM > roadRightEdge) {
      const d = qM - roadRightEdge;
      const wx = p.xM + p.rx * qM, wy = p.yM + p.ry * qM;
      const n = (vfAbNoise2(wx * 0.014, wy * 0.014) - 0.38) * 14.0
        + (vfAbNoise2(wx * 0.042 + 7.1, wy * 0.042 - 3.3) - 0.5) * 3.5;
      const ditch = -0.45 * Math.sin(vfAbClamp(d / 6.0, 0, 1) * Math.PI);
      const hill = vfAbSmooth(3.5, 42.0, d) * Math.max(-2.5, n + 2.2);
      yM = p.zM + (roadRightEdge + 1.5) * p.bank + ditch + hill;
    } else if (qM >= -26.0 && qM <= -11.0) {
      yM = p.zM + (qM + 18.4) * p.bank;
    } else if (qM > -11.0 && qM < -7.8) {
      const u = (qM + 11.0) / 3.2;
      const yLeft = p.zM + (-11.0 + 18.4) * p.bank;
      const yRight = p.zM + (-7.8 + 1.5) * p.bank;
      yM = yLeft + (yRight - yLeft) * u + 0.06 * Math.sin(u * Math.PI);
    } else {
      const d = -26.0 - qM;
      const wx = p.xM + p.rx * qM, wy = p.yM + p.ry * qM;
      const n = (vfAbNoise2(wx * 0.014 + 3.2, wy * 0.014 + 5.7) - 0.38) * 15.0
        + (vfAbNoise2(wx * 0.042 - 4.2, wy * 0.042 + 2.1) - 0.5) * 3.5;
      const ditch = -0.45 * Math.sin(vfAbClamp(d / 6.0, 0, 1) * Math.PI);
      const hill = vfAbSmooth(3.5, 42.0, d) * Math.max(-2.5, n + 2.5);
      yM = p.zM + (-26.0 + 18.4) * p.bank + ditch + hill;
    }
    return yM;
  }

  function vfAbBodenHoehe(xW, yW, AOpt) {
    const A = AOpt || (typeof VF !== 'undefined' && VF ? VF.autobahn : null);
    if (!A || !A.pts || A.pts.length < 2) return 0;
    const o = vfAbProj(A, xW, yW, undefined, false);
    if (!o) return 0;
    const zM = vfAbTerrainHeightAt(
      { xM: o.pxM, yM: o.pyM, zM: o.pzM, rx: o.rx, ry: o.ry, bank: o.bank, exW: o.exW },
      o.qM
    );
    return zM * VF_AB_MASSSTAB;
  }

  function vfAbWeltZuSpline(xW, yW, hDegOrA, AOpt) {
    let hDeg = 0;
    let A = AOpt || null;
    if (hDegOrA && typeof hDegOrA === 'object') {
      A = hDegOrA;
    } else if (typeof hDegOrA === 'number' && Number.isFinite(hDegOrA)) {
      hDeg = hDegOrA;
    }
    if (!A) A = (typeof VF !== 'undefined' && VF) ? VF.autobahn : null;
    if (!A || !A.pts || A.pts.length < 2) return null;
    const o = vfAbProj(A, xW, yW, undefined, false);
    if (!o) return null;
    const zM = vfAbTerrainHeightAt(
      { xM: o.pxM, yM: o.pyM, zM: o.pzM, rx: o.rx, ry: o.ry, bank: o.bank, exW: o.exW },
      o.qM
    );
    const dh = vfAbWrapDeg(hDeg - o.h);
    return {
      s: o.s,
      q: o.qM,
      dh,
      h: o.h,
      x: xW,
      y: yW,
      zM,
      z: zM * VF_AB_MASSSTAB,
      idx: o.idx,
    };
  }

  function vfAbSplineZuWelt(sM, qM, dhDegOrA, AOpt) {
    let dhDeg = 0;
    let A = AOpt || null;
    if (dhDegOrA && typeof dhDegOrA === 'object') {
      A = dhDegOrA;
    } else if (typeof dhDegOrA === 'number' && Number.isFinite(dhDegOrA)) {
      dhDeg = dhDegOrA;
    }
    if (!A) A = (typeof VF !== 'undefined' && VF) ? VF.autobahn : null;
    if (!A) return null;
    const sClean = Math.max(0, Number.isFinite(sM) ? sM : 0);
    const qClean = Number.isFinite(qM) ? qM : 0;
    if (sClean + 40 > A.sNext) vfAbVorausBauen(A, sClean + 160);
    const sp = vfAbSampleS(A, sClean);
    if (!sp) return null;
    const sc = VF_AB_MASSSTAB;
    const xM = sp.xM + sp.rx * qClean;
    const yM = sp.yM + sp.ry * qClean;
    const zM = vfAbTerrainHeightAt(sp, qClean);
    return {
      x: xM * sc,
      y: yM * sc,
      z: zM * sc,
      xM,
      yM,
      zM,
      h: sp.h + dhDeg,
      roadH: sp.h,
      s: sp.s,
      q: qClean,
      fx: sp.fx,
      fy: sp.fy,
      rx: sp.rx,
      ry: sp.ry,
      pitch: sp.pitch,
      bank: sp.bank,
    };
  }

  function vfAbHz(xW, yW, hDeg) {
    const A = typeof VF !== 'undefined' && VF ? VF.autobahn : null;
    if (!A) return { z: 0, p: 0, r: 0 };
    const o = vfAbProj(A, xW, yW);
    if (!o) return { z: 0, p: 0, r: 0 };
    const sc = VF_AB_MASSSTAB;
    const zM = vfAbTerrainHeightAt(
      { xM: o.pxM, yM: o.pyM, zM: o.pzM, rx: o.rx, ry: o.ry, bank: o.bank, exW: o.exW },
      o.qM
    );
    const hr = (hDeg || 0) * Math.PI / 180;
    const fCarX = Math.sin(hr), fCarY = -Math.cos(hr);
    const align = fCarX * o.fx + fCarY * o.fy;
    const cross = fCarX * o.rx + fCarY * o.ry;
    return {
      z: zM * sc,
      p: o.pitch * align + o.bank * cross,
      r: o.bank * align - o.pitch * cross,
    };
  }

  // ---- Geometrie-Hilfsfunktionen (alle 6 Flaechen sauber CCW nach aussen, Zylinder, Extrusionen, Fachwerk) ----
  function vfAbQuad6(arr, a, b, c, d, col) {
    const r = col[0], g = col[1], bl = col[2];
    arr.push(
      a[0], a[1], a[2], r, g, bl, b[0], b[1], b[2], r, g, bl, c[0], c[1], c[2], r, g, bl,
      a[0], a[1], a[2], r, g, bl, c[0], c[1], c[2], r, g, bl, d[0], d[1], d[2], r, g, bl
    );
  }
  function vfAbTri6(arr, a, b, c, col) {
    const r = col[0], g = col[1], bl = col[2];
    arr.push(a[0], a[1], a[2], r, g, bl, b[0], b[1], b[2], r, g, bl, c[0], c[1], c[2], r, g, bl);
  }
  function vfAbQuad7(arr, a, b, c, d, col, phase) {
    const r = col[0], g = col[1], bl = col[2], ph = phase || 0;
    arr.push(
      a[0], a[1], a[2], r, g, bl, ph, b[0], b[1], b[2], r, g, bl, ph, c[0], c[1], c[2], r, g, bl, ph,
      a[0], a[1], a[2], r, g, bl, ph, c[0], c[1], c[2], r, g, bl, ph, d[0], d[1], d[2], r, g, bl, ph
    );
  }
  function vfAbBox7(arr, cx, cy, cz, fx, fz, rx, rz, hw, hh, hl, col, phase) {
    const p = (sx, sy, sz) => [
      cx + rx * sx * hw + fx * sz * hl,
      cy + sy * hh,
      cz + rz * sx * hw + fz * sz * hl,
    ];
    const p000 = p(-1, -1, -1), p100 = p(1, -1, -1), p101 = p(1, -1, 1), p001 = p(-1, -1, 1);
    const p010 = p(-1, 1, -1), p110 = p(1, 1, -1), p111 = p(1, 1, 1), p011 = p(-1, 1, 1);
    vfAbQuad7(arr, p010, p110, p111, p011, col, phase); // +Y
    vfAbQuad7(arr, p001, p101, p100, p000, col, phase); // -Y
    vfAbQuad7(arr, p101, p001, p011, p111, col, phase); // +F
    vfAbQuad7(arr, p000, p100, p110, p010, col, phase); // -F
    vfAbQuad7(arr, p001, p000, p010, p011, col, phase); // -R
    vfAbQuad7(arr, p100, p101, p111, p110, col, phase); // +R
  }
  // Vollstaendige 6-Seiten-Box (inkl. -Y Unterseite fuer Bruecken & Schilderbruecken!) mit konsistenter CCW-Ausrichtung nach aussen
  function vfAbBox6(arr, cx, cy, cz, fx, fz, rx, rz, hw, hh, hl, col, colTop, colBot) {
    const ct = colTop || col;
    const cb = colBot || col;
    const p = (sx, sy, sz) => [
      cx + rx * sx * hw + fx * sz * hl,
      cy + sy * hh,
      cz + rz * sx * hw + fz * sz * hl,
    ];
    const p000 = p(-1, -1, -1), p100 = p(1, -1, -1), p101 = p(1, -1, 1), p001 = p(-1, -1, 1);
    const p010 = p(-1, 1, -1), p110 = p(1, 1, -1), p111 = p(1, 1, 1), p011 = p(-1, 1, 1);
    vfAbQuad6(arr, p010, p110, p111, p011, ct);  // Top (+Y)
    vfAbQuad6(arr, p001, p101, p100, p000, cb);  // Bottom (-Y)
    vfAbQuad6(arr, p101, p001, p011, p111, col); // Front (+F)
    vfAbQuad6(arr, p000, p100, p110, p010, col); // Back (-F)
    vfAbQuad6(arr, p001, p000, p010, p011, col); // Left (-R)
    vfAbQuad6(arr, p100, p101, p111, p110, col); // Right (+R)
  }
  // 16..24-Segment-Zylinder / Kegelstumpf entlang beliebiger Achse (ax, ay, az) fuer Raeder, Walzen, Windraeder, Z.222-Scheibe
  function vfAbCyl6(arr, cx, cy, cz, ax, ay, az, rBot, rTop, halfLen, segs, col, colCap) {
    const n = Math.max(8, segs | 0);
    const al = Math.hypot(ax, ay, az) || 1;
    const nx = ax / al, ny = ay / al, nz = az / al;
    const refX = Math.abs(ny) < 0.9 ? 0 : 1, refY = Math.abs(ny) < 0.9 ? 1 : 0, refZ = 0;
    let ux = refY * nz - refZ * ny, uy = refZ * nx - refX * nz, uz = refX * ny - refY * nx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const bx = cx - nx * halfLen, by = cy - ny * halfLen, bz = cz - nz * halfLen;
    const tx = cx + nx * halfLen, ty = cy + ny * halfLen, tz = cz + nz * halfLen;
    const cc = colCap || col;
    const bc = [bx, by, bz], tc = [tx, ty, tz];
    const step = (Math.PI * 2) / n;
    for (let i = 0; i < n; i++) {
      const a0 = i * step, a1 = (i + 1) * step;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const d0x = ux * c0 + vx * s0, d0y = uy * c0 + vy * s0, d0z = uz * c0 + vz * s0;
      const d1x = ux * c1 + vx * s1, d1y = uy * c1 + vy * s1, d1z = uz * c1 + vz * s1;
      const b0 = [bx + d0x * rBot, by + d0y * rBot, bz + d0z * rBot];
      const b1 = [bx + d1x * rBot, by + d1y * rBot, bz + d1z * rBot];
      const t0 = [tx + d0x * rTop, ty + d0y * rTop, tz + d0z * rTop];
      const t1 = [tx + d1x * rTop, ty + d1y * rTop, tz + d1z * rTop];
      vfAbQuad6(arr, b0, b1, t1, t0, col);
      if (rTop > 1e-4) vfAbTri6(arr, tc, t0, t1, cc);
      if (rBot > 1e-4) vfAbTri6(arr, bc, b1, b0, cc);
    }
  }
  // Extrusion eines 2D-Querschnitts (im Uhrzeigersinn in R-U-Ebene) entlang (spA -> spB) mit sauberen Endkappen
  function vfAbProfileSeg6(arr, ax, ay, az, arx, arz, bx, by, bz, brx, brz, prof, colSide, colTop, capStart, capEnd) {
    const m = prof.length;
    const pA = new Array(m), pB = new Array(m);
    for (let k = 0; k < m; k++) {
      const q = prof[k][0], y = prof[k][1];
      pA[k] = [ax + arx * q, ay + y, az + arz * q];
      pB[k] = [bx + brx * q, by + y, bz + brz * q];
    }
    for (let k = 0; k < m; k++) {
      const kn = (k + 1) % m;
      const isTop = prof[k][1] > 0 && Math.abs(prof[k][1] - prof[kn][1]) < 0.05 && prof[kn][0] > prof[k][0];
      vfAbQuad6(arr, pA[k], pA[kn], pB[kn], pB[k], isTop && colTop ? colTop : colSide);
    }
    if (capStart) {
      for (let k = 1; k + 1 < m; k++) vfAbTri6(arr, pA[0], pA[k + 1], pA[k], colSide);
    }
    if (capEnd) {
      for (let k = 1; k + 1 < m; k++) vfAbTri6(arr, pB[0], pB[k], pB[k + 1], colSide);
    }
  }
  // Gefaste Strebe zwischen zwei 3D-Punkten (fuer Stahlfachwerk-Schilderbruecken & Baggerarm)
  function vfAbStrut6(arr, a, b, rad, fx, fz, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    let px = uy * fz, py = uz * fx - ux * fz, pz = -uy * fx;
    const pl = Math.hypot(px, py, pz);
    if (pl > 1e-4) { px /= pl; py /= pl; pz /= pl; } else { px = 0; py = 1; pz = 0; }
    let qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;
    const ql = Math.hypot(qx, qy, qz) || 1;
    qx = (qx / ql) * rad; qy = (qy / ql) * rad; qz = (qz / ql) * rad;
    const wx = px * rad, wy = py * rad, wz = pz * rad;
    const a0 = [a[0] - wx - qx, a[1] - wy - qy, a[2] - wz - qz];
    const a1 = [a[0] + wx - qx, a[1] + wy - qy, a[2] + wz - qz];
    const a2 = [a[0] + wx + qx, a[1] + wy + qy, a[2] + wz + qz];
    const a3 = [a[0] - wx + qx, a[1] - wy + qy, a[2] - wz + qz];
    const b0 = [b[0] - wx - qx, b[1] - wy - qy, b[2] - wz - qz];
    const b1 = [b[0] + wx - qx, b[1] + wy - qy, b[2] + wz - qz];
    const b2 = [b[0] + wx + qx, b[1] + wy + qy, b[2] + wz + qz];
    const b3 = [b[0] - wx + qx, b[1] - wy + qy, b[2] - wz + qz];
    vfAbQuad6(arr, a0, a1, b1, b0, col);
    vfAbQuad6(arr, a1, a2, b2, b1, col);
    vfAbQuad6(arr, a2, a3, b3, b2, col);
    vfAbQuad6(arr, a3, a0, b0, b3, col);
  }
  function vfAbPlankeSeg(arr, x0, y0, z0, x1, y1, z1, qx, qz, sc, lowProfile, zink) {
    const u = (lowProfile ? 0.34 : 0.42) * sc;
    const o = (lowProfile ? 0.64 : 0.76) * sc;
    const depth = (lowProfile ? 0.11 : 0.14) * sc;
    const useZink = zink !== undefined ? zink : (typeof vfU3Zink === 'function' ? vfU3Zink() : 0);
    if (typeof vfU3Planke === 'function') {
      const zinkCol = useZink > 0 ? null : [0.68, 0.70, 0.73];
      vfU3Planke(arr, x0, y0, z0, x1, y1, z1, qx, qz, u, o, depth, zinkCol);
    } else {
      const c = useZink > 0 ? [2.60, 2.615, 2.62] : [0.68, 0.70, 0.73];
      vfAbQuad6(arr, [x0, y0 + u, z0], [x1, y1 + u, z1], [x1, y1 + o, z1], [x0, y0 + o, z0], c);
    }
  }

  // Mehrstufiger 3D-Fallback-Nadel-/Laubbaum fuer Quality/Performance-Modi ohne Ultra-Natur-Atlas
  function vfAbFallbackTree6(arr, wx, wy, wz, hW, nadel, rng) {
    const trunkH = hW * (nadel ? 0.28 : 0.36);
    const trunkR = hW * (nadel ? 0.036 : 0.044);
    const bark = [0.27 + (rng() - 0.5) * 0.04, 0.20 + (rng() - 0.5) * 0.03, 0.14];
    vfAbCyl6(arr, wx, wy + trunkH * 0.5 - 0.3, wz, 0, 1, 0, trunkR * 1.25, trunkR * 0.75, trunkH * 0.5 + 0.3, 6, bark, bark);
    const toneShift = (rng() - 0.5) * 0.06;
    if (nadel) {
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const y0 = wy + trunkH * 0.72 + t * (hW * 0.25);
        const th = hW * (0.34 - t * 0.04);
        const rB = hW * (0.24 - t * 0.055);
        const shade = 0.78 + t * 0.14;
        const col = [
          vfAbClamp((0.11 + toneShift) * shade, 0.06, 0.35),
          vfAbClamp((0.23 + toneShift) * shade, 0.12, 0.45),
          vfAbClamp((0.12 + toneShift * 0.5) * shade, 0.06, 0.30),
        ];
        vfAbCyl6(arr, wx, y0 + th * 0.5, wz, 0, 1, 0, rB, rB * 0.06, th * 0.5, 7, col, col);
      }
    } else {
      const c1 = [vfAbClamp(0.16 + toneShift, 0.08, 0.38), vfAbClamp(0.29 + toneShift, 0.15, 0.48), vfAbClamp(0.11, 0.06, 0.25)];
      const c2 = [vfAbClamp(0.22 + toneShift, 0.10, 0.44), vfAbClamp(0.35 + toneShift, 0.18, 0.54), vfAbClamp(0.13, 0.07, 0.28)];
      const cr = hW * 0.27;
      vfAbCyl6(arr, wx, wy + trunkH + cr * 0.55, wz, 0, 1, 0, cr * 0.75, cr * 0.96, cr * 0.55, 7, c1, c2);
      vfAbCyl6(arr, wx, wy + trunkH + cr * 1.45, wz, 0, 1, 0, cr * 0.96, cr * 0.42, cr * 0.48, 7, c2, c2);
    }
  }

  // Gemeinsames 3-Blatt-Windrad-Rotor-Mesh (Radius 1.0, dreht um lokale +Z-Achse)
  function vfAbRotorMeshMake(gl, zink) {
    const arr = [];
    const white = [0.91, 0.92, 0.93];
    const bladeLight = [0.94, 0.95, 0.96];
    const tipRed = [0.84, 0.14, 0.11];
    const hubCol = zink > 0 ? [0.82 + zink, 0.84 + zink, 0.86 + zink] : [0.82, 0.84, 0.86];
    // Aerodynamischer Spinner-Kegel nach vorn (+Z)
    vfAbCyl6(arr, 0, 0, 0.04, 0, 0, 1, 0.075, 0.012, 0.095, 12, hubCol, white);
    for (let k = 0; k < 3; k++) {
      const ang = k * (Math.PI * 2 / 3);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = -sa, ry = ca; // Querrichtung senkrecht zum Blatt in XY
      // 3 verjuengte Blattsegmente (Wurzel -> Blattmitte -> rote Warnspitze)
      const segs = [
        [0.05, 0.34, 0.052, 0.044, 0.018, white],
        [0.34, 0.82, 0.044, 0.022, 0.013, bladeLight],
        [0.82, 1.00, 0.022, 0.008, 0.008, tipRed],
      ];
      for (let s = 0; s < segs.length; s++) {
        const [r0, r1, w0, w1, th, col] = segs[s];
        const ax = ca * r0, ay = sa * r0;
        const bx = ca * r1, by = sa * r1;
        // Vorder- & Rueckseite + Nasen-/Endkante fuer saubere 3D-Dicke aus allen Blickwinkeln
        const p0f = [ax - rx * w0, ay - ry * w0, th], p1f = [ax + rx * w0 * 0.45, ay + ry * w0 * 0.45, th];
        const p2f = [bx + rx * w1 * 0.45, by + ry * w1 * 0.45, th * 0.7], p3f = [bx - rx * w1, by - ry * w1, th * 0.7];
        const p0b = [ax - rx * w0, ay - ry * w0, -th], p1b = [ax + rx * w0 * 0.45, ay + ry * w0 * 0.45, -th];
        const p2b = [bx + rx * w1 * 0.45, by + ry * w1 * 0.45, -th * 0.7], p3b = [bx - rx * w1, by - ry * w1, -th * 0.7];
        vfAbQuad6(arr, p0f, p1f, p2f, p3f, col);
        vfAbQuad6(arr, p1b, p0b, p3b, p2b, col);
        vfAbQuad6(arr, p0b, p0f, p3f, p3b, col);
        vfAbQuad6(arr, p1f, p1b, p2b, p2f, col);
      }
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    return { buf, n: (arr.length / 6) | 0, zink };
  }

  // ---- Authentische deutsche StVO / DIN-Autobahnschilder & VBA-LED-Tafeln (High-DPI Canvas, BAB A 7!) ----
  function vfAbDrawRoundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function vfAbDrawA7Hexagon(ctx, cx, cy, w, h) {
    const hw = w * 0.5, hh = h * 0.5;
    const bevel = w * 0.18;
    const trace = (inset) => {
      const iw = hw - inset, ih = hh - inset, ib = Math.max(4, bevel - inset * 0.35);
      ctx.beginPath();
      ctx.moveTo(cx - iw + ib, cy - ih);
      ctx.lineTo(cx + iw - ib, cy - ih);
      ctx.lineTo(cx + iw, cy);
      ctx.lineTo(cx + iw - ib, cy + ih);
      ctx.lineTo(cx - iw + ib, cy + ih);
      ctx.lineTo(cx - iw, cy);
      ctx.closePath();
    };
    ctx.save();
    trace(0);
    ctx.fillStyle = '#083b80';
    ctx.fill();
    ctx.lineWidth = Math.max(4, h * 0.085);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 ' + Math.round(h * 0.72) + 'px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('7', cx, cy + h * 0.04);
    ctx.restore();
  }

  function vfAbDrawE45Badge(ctx, x, y, w, h) {
    ctx.save();
    vfAbDrawRoundRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#1b7a3d';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 ' + Math.round(h * 0.62) + 'px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E 45', x + w * 0.5, y + h * 0.54);
    ctx.restore();
  }

  function vfAbDrawExitForkIcon(ctx, x, y, sz) {
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    const sw = sz * 0.14;
    ctx.fillRect(x + sz * 0.18, y + sz * 0.24, sw, sz * 0.70);
    ctx.beginPath();
    ctx.moveTo(x + sz * 0.18 + sw * 0.5, y + sz * 0.02);
    ctx.lineTo(x + sz * 0.18 + sw * 1.9, y + sz * 0.30);
    ctx.lineTo(x + sz * 0.18 - sw * 0.9, y + sz * 0.30);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = sw * 0.95;
    ctx.beginPath();
    ctx.moveTo(x + sz * 0.18 + sw * 0.5, y + sz * 0.76);
    ctx.quadraticCurveTo(x + sz * 0.26, y + sz * 0.52, x + sz * 0.70, y + sz * 0.28);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + sz * 0.88, y + sz * 0.18);
    ctx.lineTo(x + sz * 0.74, y + sz * 0.44);
    ctx.lineTo(x + sz * 0.56, y + sz * 0.20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function vfAbDrawAsCircle(ctx, cx, cy, r, asNum) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#083b80';
    ctx.lineWidth = Math.max(3, r * 0.11);
    ctx.stroke();
    ctx.fillStyle = '#092c5c';
    const txt = String(asNum || '');
    const px = txt.length >= 3 ? Math.round(r * 0.92) : Math.round(r * 1.15);
    ctx.font = '900 ' + px + 'px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, cy + r * 0.06, r * 1.75);
    ctx.restore();
  }

  function vfAbDrawDinArrow(ctx, x, yBot, h, angledRight) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    if (angledRight) {
      ctx.translate(x, yBot);
      ctx.rotate(0.58);
      const w = h * 0.17, hw = h * 0.42, hh = h * 0.44;
      ctx.moveTo(-w, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, -(h - hh));
      ctx.lineTo(hw, -(h - hh - h * 0.06));
      ctx.lineTo(0, -h);
      ctx.lineTo(-hw, -(h - hh - h * 0.06));
      ctx.lineTo(-w, -(h - hh));
    } else {
      const w = h * 0.14, hw = h * 0.36, hh = h * 0.42;
      ctx.moveTo(x - w, yBot);
      ctx.lineTo(x + w, yBot);
      ctx.lineTo(x + w, yBot - (h - hh));
      ctx.lineTo(x + hw, yBot - (h - hh - h * 0.05));
      ctx.lineTo(x, yBot - h);
      ctx.lineTo(x - hw, yBot - (h - hh - h * 0.05));
      ctx.lineTo(x - w, yBot - (h - hh));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function vfAbFitText(ctx, text, x, y, maxW, startPx, minPx, weight, align) {
    const str = String(text || '');
    const wgt = weight || '800';
    let px = startPx;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    while (px > minPx) {
      ctx.font = wgt + ' ' + px + 'px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
      if (ctx.measureText(str).width <= maxW) break;
      px -= 2;
    }
    ctx.font = wgt + ' ' + px + 'px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
    ctx.fillText(str, x, y, maxW);
  }

  function vfAbSignTexMake(gl, kind, title, sub, meta) {
    const info = meta || {};
    let cw = 1024, ch = 384;
    if (kind === 'baken3' || kind === 'baken2' || kind === 'baken1') { cw = 256; ch = 512; }
    else if (kind === 'exit1000' || kind === 'distance' || kind === 'rasthof') { cw = 640; ch = 400; }
    else if (kind === 'exitGore') { cw = 512; ch = 256; }
    else if (kind === 'kmMarker') { cw = 128; ch = 128; }
    else if (kind === 'vba') { cw = 1024; ch = 320; }

    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');

    if (kind === 'vba') {
      // Verkehrsbeeinflussungsanlage (VBA): 3 schwarze LED-Matrix-Displays ueber den 3 Fahrspuren
      ctx.fillStyle = '#0c0f14';
      ctx.fillRect(0, 0, cw, ch);
      const spd = info.vbaSpeed || 120;
      const bauSide = info.vbaBauSide || 0;
      const centers = [184, 512, 840];
      for (let k = 0; k < 3; k++) {
        const cx = centers[k];
        // Matrix-Gehaeuserahmen
        vfAbDrawRoundRect(ctx, cx - 144, 14, 288, ch - 28, 12);
        ctx.fillStyle = '#090b0f';
        ctx.fill();
        ctx.strokeStyle = '#2a303a';
        ctx.lineWidth = 6;
        ctx.stroke();

        // Leuchtender roter Tempolimit-Ring (Z.274 als LED-Anzeige)
        const cy = 122, rad = 78;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.strokeStyle = '#ff2218';
        ctx.lineWidth = 20;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 ' + (spd >= 100 ? '74' : '86') + 'px "Bahnschrift", "DIN Alternate", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(spd), cx, cy + 4);

        // Unteres LED-Spurfeld: gruener Fahrpfeil oder gelber Einfaedelpfeil vor Baustelle
        const isClosing = (bauSide > 0 && k === 2) || (bauSide < 0 && k === 0);
        ctx.save();
        if (isClosing) {
          ctx.translate(cx, 256);
          ctx.rotate(bauSide > 0 ? 0.65 : -0.65);
          ctx.fillStyle = '#ffaa00';
          ctx.beginPath();
          ctx.moveTo(-11, -34); ctx.lineTo(11, -34); ctx.lineTo(11, 8);
          ctx.lineTo(28, 8); ctx.lineTo(0, 38); ctx.lineTo(-28, 8); ctx.lineTo(-11, 8);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#18f058';
          ctx.beginPath();
          ctx.moveTo(cx - 12, 222); ctx.lineTo(cx + 12, 222); ctx.lineTo(cx + 12, 260);
          ctx.lineTo(cx + 30, 260); ctx.lineTo(cx, 294); ctx.lineTo(cx - 30, 260); ctx.lineTo(cx - 12, 260);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      // Subtiles LED-Matrix-Raster
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      for (let y = 0; y < ch; y += 6) ctx.fillRect(0, y, cw, 2);
    } else if (kind === 'kmMarker') {
      // Offizielles blaues Stationszeichen (Betriebskilometer alle 500 m)
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#f2f5fa';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, cw - 12, ch - 12);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(14, 16, cw - 28, 30);
      ctx.fillStyle = '#0b4a99';
      ctx.font = '900 22px "Bahnschrift", "DIN Alternate", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A 7', cw * 0.5, 32);
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || '5,0', cw * 0.5, 86, cw - 22, 42, 24, '900', 'center');
    } else if (kind === 'rasthof') {
      // Blaues Rasthof-Ankuendigungsschild (P + WC + Tankstelle + Restaurant, fiktive OmegaSim-Namen!)
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 14, 14, cw - 28, ch - 28, 22);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();

      // Piktogramm-Leiste oben (weisse Boxen: P, Zapfsaeule, WC)
      const drawBadge = (x, label) => {
        vfAbDrawRoundRect(ctx, x, 38, 126, 94, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.fillStyle = '#0b4a99';
        ctx.font = '900 58px "Bahnschrift", "DIN Alternate", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + 63, 88);
      };
      drawBadge(52, 'P');
      // Zapfsaeule (stilisierte Piktogramm-Grafik)
      vfAbDrawRoundRect(ctx, 206, 38, 126, 94, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.fillStyle = '#141920';
      ctx.fillRect(244, 52, 40, 64);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(250, 58, 28, 22);
      ctx.strokeStyle = '#141920';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(284, 68); ctx.lineTo(298, 68); ctx.lineTo(298, 102); ctx.lineTo(288, 102);
      ctx.stroke();
      drawBadge(360, 'WC');
      // NovaOil-Emblem (fiktiv, blau-tuerkis-gelb)
      vfAbDrawRoundRect(ctx, 502, 38, 86, 94, 12);
      ctx.fillStyle = '#0d7e8c';
      ctx.fill();
      ctx.fillStyle = '#ffd038';
      ctx.beginPath(); ctx.arc(545, 76, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px "Bahnschrift", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NOVA', 545, 114);

      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || 'Omega-Rasthof', cw * 0.5, 206, cw - 76, 54, 30, '900', 'center');
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(42, 266, cw - 84, 6);
      vfAbFitText(ctx, sub || '500 m', cw * 0.5, 326, cw - 80, 60, 40, '900', 'center');
    } else if (kind === 'baustelle') {
      ctx.fillStyle = '#f2c12e';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 14, 14, cw - 28, ch - 28, 22);
      ctx.strokeStyle = '#14171c';
      ctx.lineWidth = 14;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d32f2f';
      ctx.lineWidth = 18;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(156, 60); ctx.lineTo(254, 242); ctx.lineTo(58, 242); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#151515';
      ctx.fillRect(144, 118, 24, 62);
      ctx.fillRect(144, 194, 24, 24);

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d32f2f';
      ctx.lineWidth = 20;
      ctx.beginPath(); ctx.arc(872, 166, 86, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.font = '900 94px "Bahnschrift", "DIN Alternate", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('80', 872, 172);

      ctx.fillStyle = '#14171c';
      vfAbFitText(ctx, title || 'BAUSTELLE', 512, 92, 460, 68, 42, '900', 'center');
      vfAbFitText(ctx, sub || 'SPURVERENGUNG', 512, 162, 460, 42, 26, '800', 'center');

      const rightClosed = info.side === undefined ? (String(sub || '').indexOf('RECHTS') >= 0) : (info.side > 0);
      ctx.strokeStyle = '#14171c';
      ctx.fillStyle = '#14171c';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      const drawMergeLane = (x0, x1, blocked) => {
        ctx.beginPath();
        ctx.moveTo(x0, 344);
        if (blocked) {
          ctx.lineTo(x0, 300);
          ctx.lineTo(x1, 250);
        } else {
          ctx.lineTo(x0, 224);
        }
        ctx.stroke();
        if (!blocked) {
          ctx.beginPath();
          ctx.moveTo(x0, 204); ctx.lineTo(x0 + 20, 240); ctx.lineTo(x0 - 20, 240);
          ctx.closePath(); ctx.fill();
        }
      };
      drawMergeLane(412, 492, !rightClosed);
      drawMergeLane(512, 512, false);
      drawMergeLane(612, 532, rightClosed);
    } else if (kind === 'baken3' || kind === 'baken2' || kind === 'baken1') {
      const nBar = kind === 'baken3' ? 3 : kind === 'baken2' ? 2 : 1;
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 10, 10, cw - 20, ch - 20, 16);
      ctx.strokeStyle = '#0b4a99';
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.fillStyle = '#0b4a99';
      ctx.font = '900 72px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((nBar * 100) + ' m', cw * 0.5, 86);
      ctx.fillStyle = '#0b4a99';
      const startY = 176;
      const stepY = 104;
      for (let k = 0; k < nBar; k++) {
        const y0 = startY + k * stepY;
        ctx.beginPath();
        ctx.moveTo(26, y0 + 46);
        ctx.lineTo(cw - 26, y0 - 16);
        ctx.lineTo(cw - 26, y0 + 28);
        ctx.lineTo(26, y0 + 90);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === 'exit1000') {
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 14, 14, cw - 28, ch - 28, 22);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();
      vfAbDrawExitForkIcon(ctx, 42, 38, 92);
      vfAbDrawAsCircle(ctx, 194, 84, 42, info.asNum);
      vfAbDrawA7Hexagon(ctx, cw - 92, 82, 92, 56);
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || 'Flensburg', cw * 0.5, 206, cw - 84, 62, 34, '900', 'center');
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(40, 272, cw - 80, 6);
      vfAbFitText(ctx, sub || '1000 m', cw * 0.5, 330, cw - 80, 62, 42, '900', 'center');
    } else if (kind === 'exitGore') {
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 12, 12, cw - 24, ch - 24, 20);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, 'Ausfahrt', 40, 102, 315, 76, 48, '900', 'left');
      if (title) {
        ctx.fillStyle = '#dbeaff';
        vfAbFitText(ctx, title, 40, 184, 315, 36, 22, '800', 'left');
      }
      vfAbDrawDinArrow(ctx, 412, 206, 146, true);
    } else if (kind === 'distance') {
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 14, 14, cw - 28, ch - 28, 22);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();
      vfAbDrawA7Hexagon(ctx, cw * 0.5 - 76, 82, 112, 68);
      vfAbDrawE45Badge(ctx, cw * 0.5 + 16, 48, 128, 68);
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(40, 142, cw - 80, 6);
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || 'Hamburg', 50, 212, cw - 210, 56, 34, '900', 'left');
      vfAbFitText(ctx, String(info.distKm1 || 120), cw - 50, 212, 130, 56, 36, '900', 'right');
      vfAbFitText(ctx, sub || 'Hannover', 50, 310, cw - 210, 54, 34, '800', 'left');
      vfAbFitText(ctx, String(info.distKm2 || 240), cw - 50, 310, 130, 54, 36, '800', 'right');
    } else if (kind === 'exit500' || kind === 'exitNow') {
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 12, 12, cw - 24, ch - 24, 20);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();
      const splitX = 636;
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(splitX - 5, 16, 10, ch - 32);
      vfAbDrawA7Hexagon(ctx, 102, 92, 118, 72);
      vfAbDrawE45Badge(ctx, 44, 152, 116, 54);
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, info.fernziel || 'Hannover', 184, 88, splitX - 214, 62, 36, '900', 'left');
      if (info.fernziel2) {
        ctx.fillStyle = '#d8e9ff';
        vfAbFitText(ctx, info.fernziel2, 184, 162, splitX - 214, 46, 28, '800', 'left');
      }
      vfAbDrawDinArrow(ctx, 132, 344, 108, false);
      vfAbDrawDinArrow(ctx, 326, 344, 108, false);
      vfAbDrawDinArrow(ctx, 518, 344, 108, false);
      const rX = splitX + 24;
      const rW = cw - rX - 28;
      if (kind === 'exit500') {
        vfAbDrawExitForkIcon(ctx, rX + 4, 34, 72);
        vfAbDrawAsCircle(ctx, rX + 124, 70, 34, info.asNum);
      } else {
        vfAbDrawAsCircle(ctx, rX + 42, 70, 34, info.asNum);
        ctx.fillStyle = '#d8e9ff';
        vfAbFitText(ctx, 'Ausfahrt', rX + 92, 72, rW - 100, 36, 24, '800', 'left');
      }
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || 'Flensburg', rX + 4, 168, rW - 8, 48, 26, '900', 'left');
      if (kind === 'exit500') {
        ctx.fillStyle = '#ffffff';
        vfAbFitText(ctx, '500 m', rX + 8, 296, 190, 56, 36, '900', 'left');
        vfAbDrawDinArrow(ctx, cw - 116, 336, 114, true);
      } else {
        vfAbDrawDinArrow(ctx, rX + rW * 0.45, 342, 128, true);
      }
    } else {
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 12, 12, cw - 24, ch - 24, 20);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();
      vfAbDrawA7Hexagon(ctx, 118, 98, 132, 80);
      vfAbDrawE45Badge(ctx, 54, 160, 128, 56);
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || 'Hamburg', 224, 92, cw - 270, 72, 42, '900', 'left');
      if (sub) {
        ctx.fillStyle = '#d8e9ff';
        vfAbFitText(ctx, sub, 224, 174, cw - 270, 54, 34, '800', 'left');
      }
      vfAbDrawDinArrow(ctx, 210, 344, 108, false);
      vfAbDrawDinArrow(ctx, 512, 344, 108, false);
      vfAbDrawDinArrow(ctx, 814, 344, 108, false);
    }

    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const an = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
    return tx;
  }

  // ---- Photorealistische Autobahn-Terrain-Shader (Ultra PBR + Quality/Perf Fallback + Analytische Brueckenschatten) ----
  const VF_AB_TERR_STRIDE = 12;

  function vfAbMarkingsGlsl() {
    // Praezise deutsche StVO-Autobahnmarkierungen, Doppel-Spurrillen, Bitumenfugen, Reparaturflicken,
    // Standstreifen-Ruettelstreifen, Bruecken-Uebergangsprofile, analytische Bruecken-/Schilderbrueckenschatten
    // und Patchwork-Ackerfelder (Voronoi) fuer die Mittelgebirgshuegel!
    return ''
      + 'float abH1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }'
      + 'vec2 abH2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }'
      + 'float abNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(abH1(i), abH1(i + vec2(1.0, 0.0)), f.x), mix(abH1(i + vec2(0.0, 1.0)), abH1(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'float abWheelPair(float q, float lc){ float d1 = q - (lc - 0.78), d2 = q - (lc + 0.78); return exp(-d1 * d1 * 4.4) + exp(-d2 * d2 * 4.4); }'
      + 'float abOilCenter(float q, float lc){ float d = q - lc; return exp(-d * d * 8.5); }'
      + 'vec2 abBridgeShadow(float s, float q, vec4 brS, vec4 brOff, vec4 gaS, vec4 gaOff){'
      + ' float sunK = 1.0, aoK = 1.0;'
      + ' float onDeckSpan = smoothstep(-32.0, -29.5, q) * (1.0 - smoothstep(12.0, 14.5, q));'
      + ' if (onDeckSpan > 0.01) {'
      + '  for (int i = 0; i < 4; i++) {'
      + '   float bs = (i == 0) ? brS.x : (i == 1 ? brS.y : (i == 2 ? brS.z : brS.w));'
      + '   float bo = (i == 0) ? brOff.x : (i == 1 ? brOff.y : (i == 2 ? brOff.z : brOff.w));'
      + '   if (bs > -1000.0) {'
      + '    float sh = 1.0 - smoothstep(4.0, 5.5, abs(s - (bs - bo)));'
      + '    float ao = 1.0 - smoothstep(3.8, 7.6, abs(s - bs));'
      + '    sunK = min(sunK, 1.0 - sh * 0.86 * onDeckSpan);'
      + '    aoK = min(aoK, 1.0 - ao * 0.52 * onDeckSpan);'
      + '   }'
      + '  }'
      + ' }'
      + ' float onGantrySpan = smoothstep(-8.8, -7.8, q) * (1.0 - smoothstep(8.2, 9.4, q));'
      + ' if (onGantrySpan > 0.01) {'
      + '  for (int i = 0; i < 4; i++) {'
      + '   float gs = (i == 0) ? gaS.x : (i == 1 ? gaS.y : (i == 2 ? gaS.z : gaS.w));'
      + '   float go = (i == 0) ? gaOff.x : (i == 1 ? gaOff.y : (i == 2 ? gaOff.z : gaOff.w));'
      + '   if (gs > -1000.0) {'
      + '    float sh = 1.0 - smoothstep(0.95, 1.95, abs(s - (gs - go)));'
      + '    float ao = 1.0 - smoothstep(1.2, 3.6, abs(s - gs));'
      + '    sunK = min(sunK, 1.0 - sh * 0.58 * onGantrySpan);'
      + '    aoK = min(aoK, 1.0 - ao * 0.22 * onGantrySpan);'
      + '   }'
      + '  }'
      + ' }'
      + ' return vec2(sunK, aoK);'
      + '}'
      + 'vec4 abFieldVoronoi(vec2 P){'
      + ' vec2 p = vec2(P.x * 0.0052 - P.y * 0.0024, P.x * 0.0024 + P.y * 0.0052);'
      + ' vec2 i = floor(p), f = fract(p);'
      + ' float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);'
      + ' for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {'
      + '  vec2 o = vec2(float(x), float(y)), g = i + o;'
      + '  vec2 r = o + 0.14 + 0.72 * abH2(mod(g, 256.0)) - f;'
      + '  float d = dot(r, r);'
      + '  if (d < d1) { d2 = d1; d1 = d; id = g; } else if (d < d2) d2 = d;'
      + ' }'
      + ' float edge = smoothstep(0.0, 0.075, sqrt(d2) - sqrt(d1));'
      + ' float kind = abH1(mod(id, 256.0) + 17.3);'
      + ' float ang = abH1(mod(id, 256.0) + 51.7) * 3.14159;'
      + ' float furrow = 0.5 + 0.5 * sin((P.x * cos(ang) + P.y * sin(ang)) * 0.52);'
      + ' return vec4(kind, edge, furrow, abH1(mod(id, 256.0) + 93.1));'
      + '}'
      + 'vec4 abRoadEval(float q, float s, float bau, float exW, float exSplit, float gr, float n2, float n3){'
      + ' float sMod = mod(s, 180.0);'
      + ' float rMax = 7.65 + exW;'
      + ' float isMain = smoothstep(-7.75, -7.52, q) * (1.0 - smoothstep(rMax - 0.16, rMax + 0.08, q));'
      + ' float isOnc = smoothstep(-25.85, -25.60, q) * (1.0 - smoothstep(-11.35, -11.10, q));'
      + ' float isRoad = clamp(max(isMain, isOnc) * (1.0 - gr), 0.0, 1.0);'
      // Doppel-Spurrillen je Fahrspur (LKW-Rechtsspur am staerksten ausgepraegt!) + leichte Oelspur in Spurmitte
      + ' float rut = abWheelPair(q, 2.175) * 1.00 + abWheelPair(q, -1.525) * 0.72 + abWheelPair(q, -5.175) * 0.48;'
      + ' rut += 0.74 * (abWheelPair(q, -20.375) * 0.95 + abWheelPair(q, -16.675) * 0.68 + abWheelPair(q, -13.025) * 0.46);'
      + ' float oil = abOilCenter(q, 2.175) * 0.36 + abOilCenter(q, -1.525) * 0.22 + abOilCenter(q, -5.175) * 0.14;'
      + ' oil += 0.22 * (abOilCenter(q, -20.375) + abOilCenter(q, -16.675) * 0.6);'
      + ' float isShdMain = smoothstep(4.02, 4.24, q) * (1.0 - smoothstep(7.35, 7.65, q)) * (exSplit < 0.0 ? 1.0 : (1.0 - smoothstep(0.0, 6.0, exSplit)));'
      + ' float isShdOnc = smoothstep(-25.60, -25.30, q) * (1.0 - smoothstep(-22.45, -22.20, q));'
      + ' float isShoulder = max(isShdMain, isShdOnc);'
      + ' float fw = max(fwidth(q), 0.025);'
      + ' float dash18 = smoothstep(0.0, 0.22, mod(sMod, 18.0)) * (1.0 - smoothstep(5.78, 6.0, mod(sMod, 18.0)));'
      + ' float dashExit = smoothstep(0.0, 0.18, mod(sMod, 6.0)) * (1.0 - smoothstep(2.82, 3.0, mod(sMod, 6.0)));'
      + ' float lLeft = 1.0 - smoothstep(0.12, 0.12 + fw, abs(q + 7.00));'
      + ' float lMid1 = (1.0 - smoothstep(0.08, 0.08 + fw, abs(q + 3.35))) * dash18;'
      + ' float lMid2 = (1.0 - smoothstep(0.08, 0.08 + fw, abs(q - 0.30))) * dash18;'
      + ' float exitBreak = (exW > 0.35 && exSplit < 0.0) ? dashExit : 1.0;'
      + ' float lRight = (1.0 - smoothstep(0.15, 0.15 + fw, abs(q - 4.05))) * exitBreak;'
      + ' float lRampEdge = exW > 0.5 ? (1.0 - smoothstep(0.13, 0.13 + fw, abs(q - (7.45 + exW - 0.45)))) : 0.0;'
      // Ausfahrt-Sperrflaeche (scharfe weisse Schraffur zwischen Hauptfahrbahn und Rampe!)
      + ' float gore = 0.0;'
      + ' if (exSplit > 0.0 && exW > 4.2) {'
      + '  float g0 = 7.45, g1 = 7.45 + min(exW - 3.6, 8.2);'
      + '  if (q > g0 && q < g1) {'
      + '   float edge = max(1.0 - smoothstep(0.13, 0.13 + fw, abs(q - g0)), 1.0 - smoothstep(0.13, 0.13 + fw, abs(q - g1)));'
      + '   float hatch = smoothstep(0.42, 0.52, fract((sMod - q * 1.4) * 0.28));'
      + '   gore = max(edge, hatch * 0.88);'
      + '  }'
      + ' }'
      + ' float oL = 1.0 - smoothstep(0.12, 0.12 + fw, abs(q + 11.55));'
      + ' float oM1 = (1.0 - smoothstep(0.085, 0.085 + fw, abs(q + 14.85))) * dash18;'
      + ' float oM2 = (1.0 - smoothstep(0.085, 0.085 + fw, abs(q + 18.50))) * dash18;'
      + ' float oR = 1.0 - smoothstep(0.15, 0.15 + fw, abs(q + 22.25));'
      + ' float whiteLine = clamp(max(max(max(lLeft, lRight), max(lMid1, lMid2)), max(max(lRampEdge, gore), max(max(oL, oR), max(oM1, oM2)))), 0.0, 1.0);'
      // Praezise gelbe Baustellen-Markierungen (abgestimmt auf verschobene Baustellenspuren!)
      + ' float abau = abs(bau); float yellowLine = 0.0;'
      + ' if (abau > 0.08 && q > -8.0) {'
      + '  float tB = smoothstep(0.08, 1.0, abau);'
      + '  float qY1 = bau > 0.0 ? mix(-7.00, -7.35, tB) : mix(-3.35, -2.45, tB);'
      + '  float qY2 = bau > 0.0 ? mix(-3.35, -4.25, tB) : mix( 0.30,  1.22, tB);'
      + '  float qY3 = bau > 0.0 ? mix( 0.30, -0.60, tB) : mix( 4.05,  4.90, tB);'
      + '  float y1 = 1.0 - smoothstep(0.11, 0.11 + fw, abs(q - qY1));'
      + '  float y2 = (1.0 - smoothstep(0.08, 0.08 + fw, abs(q - qY2))) * dash18;'
      + '  float y3 = 1.0 - smoothstep(0.11, 0.11 + fw, abs(q - qY3));'
      + '  yellowLine = clamp(max(y1, max(y2, y3)) * smoothstep(0.08, 0.35, abau), 0.0, 1.0);'
      + '  whiteLine *= (1.0 - 0.62 * abau);'
      + ' }'
      + ' float wear = 0.84 + 0.16 * n2;'
      + ' return vec4(isRoad, whiteLine * wear * isRoad, yellowLine * wear * isRoad, clamp(rut * 0.65 + oil * 0.25 + isShoulder * 0.30, 0.0, 1.0));'
      + '}';
  }

  function vfAbU3TerrainProg(gl) {
    if (!VF.u3 || (typeof vfU3Leicht === 'function' && vfU3Leicht()) || typeof vfU3Bereit !== 'function' || !vfU3Bereit(gl) || typeof vfU3FlaechenKopf !== 'function') return null;
    try {
      const K = vfU3FlaechenKopf(gl);
      const igpu = typeof vfU3IstIgpu === 'function' && vfU3IstIgpu(gl);
      const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 mt; attribute vec2 ex;'
        + 'uniform mat4 m; uniform mat4 schM;'
        + 'varying vec3 vw; varying vec3 vn; varying vec3 vsp; varying vec4 vmt; varying vec2 vex;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vn = n; vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5; vmt = mt; vex = ex; }';
      const fs = K.gem + VF_U3_WIESE_GLSL
        + 'varying vec3 vn; varying vec4 vmt; varying vec2 vex;'
        + 'uniform sampler2D korn; uniform sampler2D gras; uniform samplerCube umwU;'
        + 'uniform float umwAn; uniform float umwHdr; uniform float maske; uniform float nass; uniform vec3 mittel;'
        + 'uniform vec4 uBridgeS; uniform vec4 uBridgeOff; uniform vec4 uGantryS; uniform vec4 uGantryOff;'
        // Korrigierter HDR-IBL-Check (umwHdr -> niemals doppelt vonBild() anwenden!)
        + 'vec3 spiegel(vec3 r, float ra){'
        + ' if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0));'
        + ' float st = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(max(ra * ra * 330.0, 1.0)), 0.0, 6.0);'
        + ' vec3 raw = ' + (K.lod ? 'textureCubeLodEXT(umwU, r, st).rgb' : 'textureCube(umwU, r, st).rgb') + ';'
        + ' vec3 h = umwHdr > 0.5 ? raw : vonBild(raw);'
        + ' return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))), h, 0.72); }'
        + vfAbMarkingsGlsl()
        // Animierte konzentrische Regentropfen-Ringe in stehenden Spurrillen-Pfuetzen
        + 'vec2 abRegenRinge(vec2 p, float t){ vec2 acc = vec2(0.0); for (int k = 0; k < ' + (igpu ? 1 : 2) + '; k++) {'
        + ' float fk = float(k); vec2 sc = p * (1.35 + fk * 0.85) + vec2(fk * 17.3, fk * 31.7);'
        + ' vec2 ci = floor(sc), cf = fract(sc), rn = abH2(mod(ci, 512.0) + fk * 13.1);'
        + ' float ph = fract(t * (0.95 + 0.55 * rn.x) + rn.y); vec2 d = cf - (0.22 + 0.56 * rn);'
        + ' float di = length(d) + 1e-4, rd = ph * 0.46;'
        + ' float rg = sin((di - rd) * 44.0) * exp(-abs(di - rd) * 16.0) * (1.0 - ph) * smoothstep(0.0, 0.08, ph) * smoothstep(0.48, 0.12, di);'
        + ' acc += (d / di) * rg; } return acc; }'
        + 'void main(){'
        + ' vec3 V = auge - vw; float w = length(V); V /= max(w, 1e-4);'
        + ' vec2 P = vw.xz, R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829);'
        + ' vec4 r1 = texture2D(rausch, P * 0.0123), r2 = texture2D(rausch, P * 0.171 + 0.31), r3 = texture2D(rausch, P * 0.0031 + 0.17);'
        + ' vec3 Ng = normalize(vn), k = karte(vw, 0.0);'
        + ' float qM = vmt.x, sM = vmt.y;'
        + ' vec4 ev = abRoadEval(qM, sM, vmt.z, vmt.w, vex.x, vex.y, r2.r, r1.g);'
        + ' float e = ev.r, wl = ev.g, yl = ev.b, rutS = ev.a;'
        + ' vec3 al = vec3(0.18); float ra = 0.88, f0 = 0.032, mk = 0.0, hal = 0.0; vec2 nd = vec2(0.0);'
        + ' if (e < 0.995) {'
        + '  float er, hang = 1.0 - clamp(Ng.y, 0.0, 1.0);'
        + '  vec3 to = wiese(P, clamp(max(k.b, smoothstep(0.02, 0.35, e)), 0.0, 1.0), er);'
        + '  vec4 g1 = texture2D(gras, P * ' + (1 / VF_U3_GRAS.kachel).toFixed(5) + ', -0.8);'
        + '  vec3 q1 = g1.rgb / mittel; float s1 = dot(q1, vec3(0.3, 0.6, 0.1));'
        + '  vec3 gr = to * pow(max(s1, 0.02), 1.18) * mix(vec3(1.0), clamp(q1 / max(s1, 0.05), 0.65, 1.45), 0.55);'
        + '  vec3 erd = ERDE * (0.55 + 0.42 * r2.a + 0.25 * r1.g);'
        + '  er = max(clamp(er * (1.2 - 0.7 * g1.a), 0.0, 1.0), smoothstep(0.12, 0.28, hang));'
        + '  al = mix(gr, erd, clamp(er, 0.0, 1.0)); ra = 0.93; hal = 1.0 - clamp(er, 0.0, 1.0);'
        // Mittelgebirgs-Patchwork-Felder & Weiden jenseits der Autobahnboschung (Voronoi + Ackerfurchen)
        + '  float outerD = max(qM - (16.0 + vmt.w), -34.0 - qM);'
        + '  float fieldMask = smoothstep(4.0, 22.0, outerD) * vex.y * (1.0 - smoothstep(0.18, 0.34, hang));'
        + '  if (fieldMask > 0.01) {'
        + '   vec4 fv = abFieldVoronoi(P);'
        + '   vec3 colPasture = vec3(0.062, 0.106, 0.026) * (0.86 + 0.28 * r3.r);'
        + '   vec3 colRape = vec3(0.245, 0.195, 0.036) * (0.88 + 0.18 * fv.z);'
        + '   vec3 colWheat = vec3(0.195, 0.158, 0.062) * (0.86 + 0.20 * fv.z);'
        + '   vec3 colLoam = vec3(0.088, 0.062, 0.040) * (0.82 + 0.28 * fv.z);'
        + '   vec3 fCol = fv.x < 0.38 ? colPasture : (fv.x < 0.62 ? colWheat : (fv.x < 0.80 ? colLoam : colRape));'
        + '   fCol *= mix(0.62, 1.0, fv.y) * (0.85 + 0.30 * r1.g);'
        + '   al = mix(al, fCol, fieldMask * 0.72);'
        + '  }'
        + ' }'
        + ' float rutW = 0.0;'
        + ' if (e > 0.005) {'
        + '  vec4 a1 = texture2D(korn, P * 0.34, -0.7), a2 = texture2D(korn, R * 0.085, -0.7);'
        + '  float shdMain = smoothstep(4.02, 4.30, qM) * (1.0 - smoothstep(7.35, 7.65, qM)) * (vex.x < 0.0 ? 1.0 : (1.0 - smoothstep(0.0, 6.0, vex.x)));'
        + '  float shdOnc = smoothstep(-25.60, -25.30, qM) * (1.0 - smoothstep(-22.45, -22.20, qM));'
        + '  float shd = max(shdMain, shdOnc);'
        + '  float sMod = mod(sM, 180.0);'
        // Laengs-Einbaunaehte zwischen Asphaltbahnen
        + '  float lSeam = max(max(exp(-pow((qM + 3.35) * 14.0, 2.0)), exp(-pow((qM - 0.30) * 14.0, 2.0))), exp(-pow((qM - 4.05) * 12.0, 2.0)));'
        + '  lSeam = max(lSeam, max(exp(-pow((qM + 14.85) * 14.0, 2.0)), exp(-pow((qM + 18.50) * 14.0, 2.0))));'
        // Quernaht + deterministische Asphalt-Reparaturflicken
        + '  float qSeam = 1.0 - smoothstep(0.0, 0.055, abs(fract(sMod * 0.04) - 0.5));'
        + '  float patchCell = floor(sM / 42.0);'
        + '  float patchHash = abH1(vec2(mod(patchCell, 256.0), floor((qM + 28.0) / 3.7)));'
        + '  float patchS = fract(sM / 42.0);'
        + '  float isPatch = step(0.84, patchHash) * smoothstep(0.08, 0.12, patchS) * (1.0 - smoothstep(0.36, 0.42, patchS)) * (1.0 - shd);'
        // Glaenzende dunkle Bitumenfugen (Teerrisse)
        + '  float warp = r1.r * 2.4 + r2.g * 0.55;'
        + '  float crack1 = 1.0 - smoothstep(0.0, 0.022, abs(fract(qM * 0.24 + warp * 0.38) - 0.5));'
        + '  float crack2 = 1.0 - smoothstep(0.0, 0.020, abs(fract(sMod * 0.055 + warp * 0.45) - 0.5));'
        + '  float tarCrack = max(crack1, crack2) * smoothstep(0.56, 0.78, r3.r) * (1.0 - isPatch * 0.7);'
        // Gefraester Standstreifen-Ruettelstreifen bei q = 4.05 m
        + '  float rumbleBand = smoothstep(3.84, 3.92, qM) * (1.0 - smoothstep(4.18, 4.26, qM));'
        + '  float rumbleGroove = rumbleBand * smoothstep(0.35, 0.65, sin(sMod * 20.0));'
        // Bruecken-Uebergangsprofile (Dehnfugen nahe Ueberfuehrungen)
        + '  float expJoint = 0.0;'
        + '  for (int bi = 0; bi < 4; bi++) {'
        + '   float bs = (bi == 0) ? uBridgeS.x : (bi == 1 ? uBridgeS.y : (bi == 2 ? uBridgeS.z : uBridgeS.w));'
        + '   if (bs > -1000.0) expJoint = max(expJoint, 1.0 - smoothstep(0.09, 0.20, abs(abs(sM - bs) - 18.0)));'
        + '  }'
        + '  rutW = clamp(rutS * (1.0 - shd), 0.0, 1.0);'
        + '  vec3 asp = vec3(0.086, 0.088, 0.094) * (a1.r * 0.72 + a2.r * 0.38) * (0.78 + 0.30 * r1.r + 0.22 * r3.g);'
        + '  asp *= mix(1.0, 0.78, rutW);'
        + '  asp *= mix(1.0, 1.18, shd);'
        + '  asp *= mix(1.0, 0.70, isPatch * 0.85);'
        + '  asp *= mix(1.0, 0.62, lSeam * 0.55 + qSeam * 0.35);'
        + '  asp *= mix(1.0, 0.38, tarCrack * 0.85);'
        + '  asp *= mix(1.0, 0.76, rumbleGroove * 0.55);'
        + '  asp = mix(asp, vec3(0.14, 0.145, 0.155), expJoint * 0.82);'
        + '  float rAsp = clamp(a1.a * mix(0.84, 0.96, shd), 0.42, 0.94);'
        + '  rAsp = mix(rAsp, 0.40, rutW * 0.68);'
        + '  rAsp = mix(rAsp, 0.26, tarCrack * 0.85);'
        + '  rAsp = mix(rAsp, 0.34, expJoint * 0.75);'
        + '  vec2 nAsp = (a1.gb - 0.5) * 0.86 * exp(-w * 0.025) + (a2.gb - 0.5) * 0.14;'
        + '  nAsp.y += rumbleGroove * 0.22 * exp(-w * 0.04);'
        + '  asp = mix(asp, vec3(0.80, 0.81, 0.79), wl * 0.94);'
        + '  asp = mix(asp, vec3(0.94, 0.70, 0.05), yl * 0.96);'
        + '  rAsp = mix(rAsp, 0.40, max(wl, yl));'
        + '  float f0Asp = 0.042 + tarCrack * 0.016 + rutW * 0.008;'
        + '  al = mix(al, asp, e); ra = mix(ra, rAsp, e); f0 = mix(f0, f0Asp, e); nd = mix(nd, nAsp, e); hal *= (1.0 - e);'
        + ' }'
        // Regen-Naesse: Pfuetzen bevorzugt in den Doppel-Spurrillen + animierte Regentropfen-Ringe
        + ' float pf = 0.0;'
        + ' if (nass > 0.01) {'
        + '  pf = smoothstep(0.42, 0.65, r1.r * 0.42 + r2.g * 0.22 + rutW * 0.55 * e) * nass * (0.16 + 0.84 * e);'
        + '  al *= mix(1.0, 0.50, nass * (0.35 + 0.65 * e)) * (1.0 - 0.12 * pf);'
        + '  ra = mix(mix(ra, ra * 0.46, nass), 0.032, pf);'
        + '  nd *= (1.0 - 0.56 * nass) * (1.0 - 0.72 * pf);'
        + '  if (pf > 0.06 && w < ' + (igpu ? '45.0' : '68.0') + ') {'
        + '   float rFade = (1.0 - smoothstep(' + (igpu ? '16.0, 45.0' : '20.0, 68.0') + ', w)) * pf * smoothstep(0.15, 0.65, nass);'
        + '   nd += abRegenRinge(P, uZeitG) * (0.14 * rFade);'
        + '  }'
        + '  f0 = mix(f0, mix(0.036, 0.050, pf), nass);'
        + '  mk = max(mk, nass * (0.28 * e + 0.70 * pf));'
        + ' }'
        + ' vec3 N = normalize(Ng + vec3(nd.x, 0.0, nd.y) * max(Ng.y, 0.25));'
        + ' ra = clamp(sqrt(ra * ra + min(w * 0.0005, 0.09)), 0.032, 1.0);'
        + ' float nv = max(dot(N, V), 0.03), nr = dot(N, SONNE), nl = max(nr, 0.0);'
        + ' vec2 brSh = abBridgeShadow(sM, qM, uBridgeS, uBridgeOff, uGantryS, uGantryOff);'
        + ' float ao = unterAuto(vw) * brSh.y;'
        + ' float so = k.r * (1.0 - autoSchatten(vsp)) * wolkenSchatten(P) * brSh.x;'
        + ' vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + ' lampen(vw, N, V, nv, ra, f0);'
        + ' vec3 retro = (vec3(0.78, 0.81, 0.85) * wl + vec3(0.98, 0.74, 0.12) * yl) * (lDif * 1.55);'
        + ' vec3 di = al * (sonF * (nl * so) + himF * ((0.55 + 0.45 * N.y) * k.g * ao) + vec3(0.025) * sonF.g * brSh.y + lDif + strahl(vw, N, 0.28)) + retro;'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' float F = fres(f0, nv, ra) * mix(1.0, 0.35, hal);'
        + ' vec3 sp = spiegel(Q, ra) * (F * mix(0.65, 1.0, k.g) * ao * (1.0 - 0.50 * ra) * (1.0 + 0.32 * pf)) + lSpe;'
        + ' sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(max(nr, 0.02), nv, ra), 40.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.7 * hal);'
        + ' vec3 c = dunst(di * (1.0 - F) + sp, -V, w);'
        + ' gl_FragColor = vec4(raus(c), maske > 0.5 ? 1.0 - clamp(mk, 0.0, 1.0) : 1.0);'
        + '}';
      const P = vfU3Prog(gl, vs, fs, K.kopf), a = P.a, da = (x) => (x === undefined ? -1 : x);
      return { p: P.p, u: P.u, u3: true, ap: da(a.p), an: da(a.n), amt: da(a.mt), aex: da(a.ex), pv: new Float32Array(16) };
    } catch (e) {
      if (typeof log === 'function') log('Virtuell: Ultra-Autobahn-Shader Rueckfall: ' + String(e && e.message || e).slice(0, 180), 'warn');
      return null;
    }
  }

  function vfAbStdTerrainProg(gl) {
    const ext = gl.getExtension('OES_standard_derivatives');
    const kopf = (!vfGlIst2(gl) && ext) ? '#extension GL_OES_standard_derivatives : enable\n' : '';
    const roh = typeof VF_ROH !== 'undefined' ? VF_ROH : '';
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 mt; attribute vec2 ex;'
      + 'uniform mat4 m; varying vec3 vw; varying vec3 vn; varying vec4 vmt; varying vec2 vex;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vn = n; vmt = mt; vex = ex; }';
    const fs = kopf + 'precision highp float;\n' + roh
      + 'varying vec3 vw; varying vec3 vn; varying vec4 vmt; varying vec2 vex;'
      + 'uniform vec3 aug; uniform vec3 sonne; uniform vec3 himmel; uniform vec3 nebel;'
      + 'uniform float nass; uniform float nacht; uniform float uHdrOut;'
      + 'uniform vec4 uBridgeS; uniform vec4 uBridgeOff; uniform vec4 uGantryS; uniform vec4 uGantryOff;'
      + ((!vfGlIst2(gl) && !ext) ? 'float fwidth(float x){ return 0.04; }' : '')
      + vfAbMarkingsGlsl()
      + 'void main(){'
      + ' vec3 V = aug - vw; float w = length(V); V /= max(w, 1e-4);'
      + ' vec2 Pm = mod(vw.xz, 512.0);'
      + ' float n2 = abNoise(Pm * 1.35) * 0.65 + abNoise(Pm * 4.2) * 0.35;'
      + ' float n3 = abNoise(Pm * 0.085) * 0.60 + abNoise(Pm * 0.28) * 0.40;'
      + ' float qM = vmt.x, sM = vmt.y;'
      + ' vec4 ev = abRoadEval(qM, sM, vmt.z, vmt.w, vex.x, vex.y, n2, n3);'
      + ' float e = ev.r, wl = ev.g, yl = ev.b, rutS = ev.a;'
      + ' vec3 grass = mix(vec3(0.18, 0.30, 0.12), vec3(0.26, 0.36, 0.16), n3);'
      + ' float outerD = max(qM - (16.0 + vmt.w), -34.0 - qM);'
      + ' float fieldMask = smoothstep(4.0, 22.0, outerD) * vex.y;'
      + ' if (fieldMask > 0.01) {'
      + '  vec4 fv = abFieldVoronoi(vw.xz);'
      + '  vec3 fCol = fv.x < 0.38 ? vec3(0.19, 0.31, 0.13) : (fv.x < 0.62 ? vec3(0.45, 0.40, 0.22) * (0.9 + 0.15 * fv.z) : (fv.x < 0.80 ? vec3(0.28, 0.22, 0.16) * (0.88 + 0.18 * fv.z) : vec3(0.54, 0.46, 0.16) * (0.9 + 0.15 * fv.z)));'
      + '  fCol *= mix(0.70, 1.0, fv.y);'
      + '  grass = mix(grass, fCol, fieldMask * 0.68);'
      + ' }'
      + ' float shdMain = smoothstep(4.02, 4.30, qM) * (1.0 - smoothstep(7.35, 7.65, qM)) * (vex.x < 0.0 ? 1.0 : (1.0 - smoothstep(0.0, 6.0, vex.x)));'
      + ' float shdOnc = smoothstep(-25.60, -25.30, qM) * (1.0 - smoothstep(-22.45, -22.20, qM));'
      + ' float shd = max(shdMain, shdOnc);'
      + ' float sMod = mod(sM, 180.0);'
      + ' float lSeam = max(exp(-pow((qM + 3.35) * 12.0, 2.0)), exp(-pow((qM - 0.30) * 12.0, 2.0)));'
      + ' float rumble = smoothstep(3.84, 3.92, qM) * (1.0 - smoothstep(4.18, 4.26, qM)) * smoothstep(0.35, 0.65, sin(sMod * 20.0));'
      + ' float tar = (1.0 - smoothstep(0.0, 0.024, abs(fract(qM * 0.24 + n3 * 0.9) - 0.5))) * smoothstep(0.56, 0.78, n3);'
      + ' vec3 asp = vec3(0.172, 0.178, 0.188) * (0.88 + 0.20 * n2) * mix(1.0, 0.82, rutS * (1.0 - shd)) * mix(1.0, 1.14, shd);'
      + ' asp *= mix(1.0, 0.76, lSeam * 0.55 + rumble * 0.35) * mix(1.0, 0.52, tar * 0.7);'
      + ' asp = mix(asp, vec3(0.93, 0.94, 0.91), wl * 0.94);'
      + ' asp = mix(asp, vec3(0.98, 0.76, 0.08), yl * 0.96);'
      + ' vec3 al = mix(grass, asp, e) * mix(1.0, 0.62, nass * e);'
      + ' vec3 N = normalize(vn); vec3 S = normalize(vec3(0.45, 0.76, 0.36));'
      + ' vec2 brSh = abBridgeShadow(sM, qM, uBridgeS, uBridgeOff, uGantryS, uGantryOff);'
      + ' float nl = max(dot(N, S), 0.0) * brSh.x;'
      + ' vec3 lit = al * (sonne * nl * 0.88 + himmel * 0.44 * brSh.y);'
      + ' if (nass > 0.05 && e > 0.5) { vec3 H = normalize(V + S); float sp = pow(max(dot(N, H), 0.0), 36.0) * nass * brSh.x * (0.25 + 0.55 * rutS); lit += sonne * sp * 0.45; }'
      + ' if (nacht > 0.12) { float hl = exp(-w * 0.010) * (0.35 + 1.25 * max(wl, yl)); lit += al * vec3(1.0, 0.95, 0.84) * hl * nacht; }'
      + ' float f = 1.0 - exp(-w * 0.00088);'
      + ' vec3 outC = mix(lit, nebel, clamp(f, 0.0, 0.92));'
      + ' if (uHdrOut > 0.5) outC = pow(max(outC, vec3(0.0)), vec3(2.2));'
      + ' gl_FragColor = vec4(outC, 1.0);'
      + '}';
    const p = vfProgHolen(gl, vs, fs);
    const u = {};
    ['m', 'aug', 'sonne', 'himmel', 'nebel', 'nass', 'nacht', 'uHdrOut', 'uBridgeS', 'uBridgeOff', 'uGantryS', 'uGantryOff'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u, u3: false,
      ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'),
      amt: gl.getAttribLocation(p, 'mt'), aex: gl.getAttribLocation(p, 'ex'),
      pv: new Float32Array(16),
    };
  }

  // Retroreflektierender DIN-RA3 + VBA-LED Schilder-Shader (matched Ultra dunst() + HDR + Nacht-Scheinwerferkegel)
  function vfAbSignProg(gl) {
    const roh = typeof VF_ROH !== 'undefined' ? VF_ROH : '';
    const vs = 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv; varying vec3 vw;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vw = p; }';
    const fs = 'precision highp float;\n' + roh
      + 'varying vec2 vuv; varying vec3 vw;'
      + 'uniform sampler2D tx; uniform vec3 aug;'
      + 'uniform vec3 uFogCol; uniform vec3 uFogSun; uniform float uFogK;'
      + 'uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSkyCol;'
      + 'uniform float uNacht; uniform vec3 uCarPos; uniform vec3 uCarFwd;'
      + 'uniform float uEmissive; uniform float uRetro; uniform float uHdrOut;'
      + 'void main(){'
      + ' vec4 c = texture2D(tx, vuv);'
      + ' vec3 V = vw - aug; float w = length(V); vec3 r = V / max(w, 1e-4);'
      + ' vec3 texLin = pow(max(c.rgb, vec3(0.0)), vec3(2.2));'
      + ' vec3 amb = uSunCol * 0.56 + uSkyCol * 1.18 + vec3(0.015);'
      + ' vec3 lit = texLin * amb;'
      // DIN RA3 Retroreflexion im Scheinwerferkegel des Spielers
      + ' vec3 toS = vw - uCarPos; float dCar = length(toS);'
      + ' float cone = dot(toS / max(dCar, 1e-4), uCarFwd);'
      + ' float beam = smoothstep(0.82, 0.985, cone) + smoothstep(0.64, 0.94, cone) * 0.34;'
      + ' float distAtt = exp(-dCar * 0.0040) * smoothstep(780.0, 220.0, dCar) * smoothstep(4.0, 18.0, dCar);'
      + ' lit += texLin * vec3(1.06, 1.00, 0.88) * (beam * distAtt * uRetro * (0.14 + 2.75 * uNacht));'
      // Selbstleuchtende VBA-LED-Elemente (leuchten klar am Tag & mit HDR-Bloom bei Nacht!)
      + ' if (uEmissive > 1.05) {'
      + '  float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));'
      + '  float sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);'
      + '  float ledMask = smoothstep(0.22, 0.65, max(luma, sat * 1.25));'
      + '  lit += texLin * ledMask * (uEmissive * (0.95 + 0.95 * uNacht));'
      + ' }'
      // Exakter Ultra-Dunst-Abgleich
      + ' float fogF = 1.0 - exp(-pow(w * uFogK, 1.18));'
      + ' vec2 hDir = normalize(r.xz + vec2(1e-5)), sDir = normalize(uSunDir.xz + vec2(1e-5));'
      + ' float sunA = max(dot(hDir, sDir), 0.0);'
      + ' vec3 fogC = mix(uFogCol, uFogSun, sunA * sunA * 0.8);'
      + ' vec3 outC = mix(lit, fogC, clamp(fogF, 0.0, 0.94));'
      + ' if (uHdrOut > 0.5) {'
      + '  gl_FragColor = vec4(outC, c.a);'
      + ' } else {'
      + '  vec3 mapped = (outC * (2.51 * outC + 0.03)) / (outC * (2.43 * outC + 0.59) + 0.14);'
      + '  gl_FragColor = vec4(pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2)), c.a);'
      + ' }'
      + '}';
    const p = vfProgHolen(gl, vs, fs);
    return {
      p,
      m: gl.getUniformLocation(p, 'm'), tx: gl.getUniformLocation(p, 'tx'),
      aug: gl.getUniformLocation(p, 'aug'),
      uFogCol: gl.getUniformLocation(p, 'uFogCol'), uFogSun: gl.getUniformLocation(p, 'uFogSun'),
      uFogK: gl.getUniformLocation(p, 'uFogK'), uSunDir: gl.getUniformLocation(p, 'uSunDir'),
      uSunCol: gl.getUniformLocation(p, 'uSunCol'), uSkyCol: gl.getUniformLocation(p, 'uSkyCol'),
      uNacht: gl.getUniformLocation(p, 'uNacht'), uCarPos: gl.getUniformLocation(p, 'uCarPos'),
      uCarFwd: gl.getUniformLocation(p, 'uCarFwd'), uEmissive: gl.getUniformLocation(p, 'uEmissive'),
      uRetro: gl.getUniformLocation(p, 'uRetro'), uHdrOut: gl.getUniformLocation(p, 'uHdrOut'),
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'),
      pv: new Float32Array(16),
    };
  }

  // HDR-Emissiv-Shader fuer sequentielle Baustellen-Lauflichter (2.5 Hz), Warnanhaenger, Windrad-Hindernisfeuer & Rasthof-Lichter
  function vfAbEmissiveProg(gl) {
    const roh = typeof VF_ROH !== 'undefined' ? VF_ROH : '';
    const vs = 'attribute vec3 p; attribute vec3 c; attribute float ph; uniform mat4 m;'
      + 'varying vec3 vc; varying float vph; varying vec3 vw;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vc = c; vph = ph; vw = p; }';
    const fs = 'precision highp float;\n' + roh
      + 'varying vec3 vc; varying float vph; varying vec3 vw;'
      + 'uniform vec3 aug; uniform vec3 uFogCol; uniform float uFogK;'
      + 'uniform float uTime; uniform float uNacht; uniform float uHdrOut;'
      + 'void main(){'
      + ' float intensity = 0.0;'
      + ' if (vph >= -0.25) {'
      // Sequentielle 4-Phasen-Lauflichtwelle entlang Baustellen-Leitbaken (2.5 Hz)
      + '  float cyc = fract(uTime * 2.5 - vph * 0.25);'
      + '  intensity = cyc < 0.28 ? (1.0 - cyc * 1.4) : 0.06;'
      + ' } else if (vph > -1.5) {'
      // Warnleitanhanger Blitzleuchten & LED-Pfeil (2.0 Hz Doppelblitz)
      + '  float cyc = fract(uTime * 2.0);'
      + '  intensity = (cyc < 0.22 || (cyc > 0.30 && cyc < 0.50)) ? 1.15 : 0.14;'
      + ' } else if (vph > -2.5) {'
      // Windkraftanlage rotes Luftfahrt-Hindernisfeuer (0.8 Hz)
      + '  float cyc = fract(uTime * 0.8);'
      + '  intensity = (cyc < 0.38 ? 1.0 : 0.08) * (0.28 + 1.25 * uNacht);'
      + ' } else {'
      // Rasthof Tankdach-Downlights & warme Gebaeudefenster (Daemmerung/Nacht)
      + '  intensity = 0.18 + 1.35 * smoothstep(0.08, 0.72, uNacht);'
      + ' }'
      + ' if (intensity < 0.05) discard;'
      + ' float w = length(vw - aug); float fogF = 1.0 - exp(-pow(w * uFogK, 1.18));'
      + ' vec3 colLin = pow(max(vc, vec3(0.0)), vec3(2.2)) * intensity * (uHdrOut > 0.5 ? (2.8 + 1.4 * uNacht) : 1.35);'
      + ' vec3 outC = mix(colLin, uFogCol, clamp(fogF, 0.0, 0.88));'
      + ' if (uHdrOut > 0.5) gl_FragColor = vec4(outC, 1.0);'
      + ' else gl_FragColor = vec4(pow(clamp(outC / (1.0 + outC * 0.35), 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);'
      + '}';
    const p = vfProgHolen(gl, vs, fs);
    return {
      p,
      m: gl.getUniformLocation(p, 'm'), aug: gl.getUniformLocation(p, 'aug'),
      uFogCol: gl.getUniformLocation(p, 'uFogCol'), uFogK: gl.getUniformLocation(p, 'uFogK'),
      uTime: gl.getUniformLocation(p, 'uTime'), uNacht: gl.getUniformLocation(p, 'uNacht'),
      uHdrOut: gl.getUniformLocation(p, 'uHdrOut'),
      ap: gl.getAttribLocation(p, 'p'), ac: gl.getAttribLocation(p, 'c'), aph: gl.getAttribLocation(p, 'ph'),
      pv: new Float32Array(16),
    };
  }

  // Kameraausgerichteter DRL-/Scheinwerfer-Lichtkranz fuer entgegenkommende Fahrzeuge
  function vfAbGlowProg(gl) {
    const roh = typeof VF_ROH !== 'undefined' ? VF_ROH : '';
    const vs = 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; }';
    const fs = 'precision mediump float;\n' + roh
      + 'varying vec2 vuv; uniform vec4 col;'
      + 'void main(){ float r2 = dot(vuv, vuv); if (r2 > 1.0) discard;'
      + ' float core = exp(-r2 * 5.8); float halo = (1.0 - r2) * (1.0 - r2) * 0.36;'
      + ' gl_FragColor = vec4(col.rgb, (core + halo) * col.a); }';
    const p = vfProgHolen(gl, vs, fs);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, 24 * 2 * 6 * 5 * 4, gl.DYNAMIC_DRAW);
    return {
      p, buf,
      data: new Float32Array(24 * 2 * 6 * 5),
      m: gl.getUniformLocation(p, 'm'),
      col: gl.getUniformLocation(p, 'col'),
      ap: gl.getAttribLocation(p, 'p'),
      auv: gl.getAttribLocation(p, 'uv'),
      pv: new Float32Array(16),
    };
  }

  // ---- Chunk-Generator (Nahtlose Normalen + Ausfahrt-Rampe + Bruecken + VBA + Baustellen + Rasthoefe + Windraeder) ----
  const VF_AB_Q_BASE = [-260, -155, -88, -56, -38, -28.0, -25.8, -22.25, -18.5, -14.85, -11.2, -9.4, -7.6, -5.2, -1.5, 2.2, 4.05, 5.75, 7.65];

  function vfAbSignTexPrune(A, gl) {
    if (!A || !A.res || !A.res.signTexCache || A.res.signTexCache.size <= 72) return;
    const active = new Set();
    A.chunks.forEach((ch) => {
      if (ch.signs) {
        for (let i = 0; i < ch.signs.length; i++) active.add(ch.signs[i].tx);
      }
    });
    const toDrop = [];
    A.res.signTexCache.forEach((tx, key) => {
      if (!active.has(tx) && key.indexOf('baken') !== 0 && key.indexOf('exitGore') !== 0 && key.indexOf('vba|') !== 0) toDrop.push(key);
    });
    for (let i = 0; i < toDrop.length && A.res.signTexCache.size > 52; i++) {
      const k = toDrop[i];
      const tx = A.res.signTexCache.get(k);
      if (tx && gl) gl.deleteTexture(tx);
      A.res.signTexCache.delete(k);
    }
  }

  // Guenstiges Far-LOD-Horizontband (20-m-Schritt, 9 Querschnittspunkte -> ~128 Dreiecke/Chunk)
  function vfAbFarChunkBauen(A, gl, cid) {
    const i0 = cid * VF_AB_CHUNK_N;
    const i1 = i0 + VF_AB_CHUNK_N;
    if (i1 + 4 >= A.pts.length) vfAbVorausBauen(A, (i1 + 12) * VF_AB_DS);
    const sc = VF_AB_MASSSTAB;
    const step = 4; // 20 m Laengsschritt
    const qCols = [-260, -90, -25.8, -11.2, -7.6, 4.05, 7.65, 90, 260];
    const cols = qCols.length;
    const grid = [];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let i = i0; i <= i1; i += step) {
      const p = A.pts[Math.min(A.pts.length - 1, i)];
      const exW = p.exW || 0;
      const row = [];
      for (let j = 0; j < cols; j++) {
        const qM = j >= 6 ? (qCols[j] + exW) : qCols[j];
        const wx = (p.xM + p.rx * qM) * sc;
        const wz = (p.yM + p.ry * qM) * sc;
        const wy = vfAbTerrainHeightAt(p, qM) * sc;
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        const isGrass = (qM < -25.85 || (qM > -11.15 && qM < -7.65) || qM > 7.68 + exW) ? 1.0 : 0.0;
        row.push({ x: wx, y: wy, z: wz, qM, sM: p.s, bau: p.bauMask, exW, exSplit: p.exSplit, gr: isGrass, nx: 0, ny: 1, nz: 0 });
      }
      grid.push(row);
    }
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < cols; c++) {
        const L = grid[r][Math.max(0, c - 1)], R = grid[r][Math.min(cols - 1, c + 1)];
        const B = grid[Math.max(0, r - 1)][c], F = grid[Math.min(grid.length - 1, r + 1)][c];
        const ax = R.x - L.x, ay = R.y - L.y, az = R.z - L.z;
        const bx = F.x - B.x, by = F.y - B.y, bz = F.z - B.z;
        let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1;
        grid[r][c].nx = nx / nl; grid[r][c].ny = ny / nl; grid[r][c].nz = nz / nl;
      }
    }
    const tVerts = [];
    const pushV = (v) => {
      tVerts.push(v.x, v.y, v.z, v.nx, v.ny, v.nz, v.qM, v.sM, v.bau, v.exW, v.exSplit, v.gr);
    };
    for (let r = 0; r < grid.length - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
        pushV(a); pushV(b); pushV(d);
        pushV(a); pushV(d); pushV(e);
      }
    }
    const tBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tVerts), gl.STATIC_DRAW);
    return {
      cid,
      tBuf,
      tN: (tVerts.length / VF_AB_TERR_STRIDE) | 0,
      b: [minX, minY - 8 * sc, minZ, maxX, maxY + 12 * sc, maxZ],
    };
  }

  function vfAbChunkBauen(A, gl, cid) {
    const i0 = cid * VF_AB_CHUNK_N;
    const i1 = i0 + VF_AB_CHUNK_N;
    if (i1 + 2 >= A.pts.length) vfAbVorausBauen(A, (i1 + 10) * VF_AB_DS);
    const sc = VF_AB_MASSSTAB;
    const tVerts = [];
    const propVerts = [];
    const flashVerts = [];
    const signs = [];
    const baeume = [];
    const turbines = [];
    const rng = vfAbPrng((A.seed ^ Math.imul(cid + 17, 2654435761)) >>> 0);
    const zink = typeof vfU3Zink === 'function' ? vfU3Zink() : 0;

    // 1. Nahtloses Fahrbahn- & Gelaendegitter (1 Ghost-Zeile vor i0 & nach i1 -> 0 Normalenkanten an 160-m-Chunkgrenzen!)
    //    Zusaetzlich 2 Zwischenspalten (7.65 + exW*0.5, 7.65 + exW) mit isGrass = 0.0 -> messerscharfe Ausfahrt-Rampe & Sperrflaeche!
    const cols = VF_AB_Q_BASE.length + 8;
    const grid = [];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let i = i0 - 1; i <= i1 + 1; i++) {
      const idx = vfAbClamp(i, 0, A.pts.length - 1);
      const p = A.pts[idx];
      const exW = p.exW || 0;
      const qRM = exW > 0.05 ? (7.65 + exW * 0.5) : 7.66;
      const qRE = exW > 0.05 ? (7.65 + exW) : 7.67;
      const qs = VF_AB_Q_BASE.concat([
        qRM, qRE,
        7.65 + exW + 0.15, 7.65 + exW + 4.5, 7.65 + exW + 24.0,
        7.65 + exW + 66.0, 7.65 + exW + 145.0, 7.65 + exW + 252.0,
      ]);
      const row = [];
      for (let j = 0; j < cols; j++) {
        const qM = qs[j];
        const wxM = p.xM + p.rx * qM;
        const wyM = p.yM + p.ry * qM;
        const wzM = vfAbTerrainHeightAt(p, qM);
        const wx = wxM * sc, wy = wzM * sc, wz = wyM * sc;
        if (i >= i0 && i <= i1) {
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        }
        const isGrass = (qM < -25.85 || (qM > -11.15 && qM < -7.65) || qM > 7.68 + exW) ? 1.0 : 0.0;
        row.push({ x: wx, y: wy, z: wz, qM, sM: p.s, bau: p.bauMask, exW, exSplit: p.exSplit, gr: isGrass, nx: 0, ny: 1, nz: 0 });
      }
      grid.push(row);
    }
    // Zentraldifferenz-Normalen ueber alle Innenzeilen 1..grid.length-2 (exakt identisch an Nachbarchunk-Grenze!)
    for (let r = 1; r <= grid.length - 2; r++) {
      for (let c = 0; c < cols; c++) {
        const L = grid[r][Math.max(0, c - 1)], R = grid[r][Math.min(cols - 1, c + 1)];
        const B = grid[r - 1][c], F = grid[r + 1][c];
        const ax = R.x - L.x, ay = R.y - L.y, az = R.z - L.z;
        const bx = F.x - B.x, by = F.y - B.y, bz = F.z - B.z;
        let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1;
        grid[r][c].nx = nx / nl; grid[r][c].ny = ny / nl; grid[r][c].nz = nz / nl;
      }
    }
    const pushV = (v) => {
      tVerts.push(v.x, v.y, v.z, v.nx, v.ny, v.nz, v.qM, v.sM, v.bau, v.exW, v.exSplit, v.gr);
    };
    for (let r = 1; r < grid.length - 2; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
        pushV(a); pushV(b); pushV(d);
        pushV(a); pushV(d); pushV(e);
      }
    }

    // Farbpalette (+2.0 Zink-Metallkodierung fuer vfU3FarbProg, automatisch 0 im Fallback!)
    const postCol = [0.49 + zink, 0.52 + zink, 0.55 + zink];
    const galvCol = [0.64 + zink, 0.67 + zink, 0.70 + zink];
    const steelDark = [0.24 + zink, 0.27 + zink, 0.30 + zink];
    const whiteCol = [0.92, 0.93, 0.92];
    const darkCol = [0.14, 0.15, 0.17];
    const signBackCol = [0.34 + zink * 0.5, 0.37 + zink * 0.5, 0.40 + zink * 0.5];
    const reflCol = [0.96, 0.64, 0.12];
    const reflWhite = [0.98, 0.98, 0.96];
    const orangeCol = [0.94, 0.38, 0.05];
    const yellowCol = [0.94, 0.74, 0.06];
    const redCol = [0.85, 0.12, 0.10];
    const blueCol = [0.07, 0.32, 0.68];
    const concreteCol = [0.63, 0.63, 0.60];
    const concreteDark = [0.48, 0.49, 0.47];
    const concreteTop = [0.74, 0.74, 0.71];
    const greenScreenCol = [0.13, 0.33, 0.19];
    const earthGreen = [0.23, 0.33, 0.15];
    const earthTop = [0.27, 0.37, 0.18];
    const asphaltDeckCol = [0.21, 0.22, 0.24];

    // New-Jersey-Profil (gefastes Mehrneigungs-Betonprofil)
    const njProf = [
      [-0.31 * sc, -0.06 * sc], [-0.31 * sc, 0.08 * sc], [-0.18 * sc, 0.32 * sc],
      [-0.09 * sc, 0.84 * sc], [0.09 * sc, 0.84 * sc],
      [0.18 * sc, 0.32 * sc], [0.31 * sc, 0.08 * sc], [0.31 * sc, -0.06 * sc],
    ];
    // Mittelstreifen-Betonschutzwand (niedriger fuer beste Sicht auf die Gegenfahrbahn)
    const medProf = [
      [-0.24 * sc, -0.18 * sc], [-0.24 * sc, 0.06 * sc], [-0.14 * sc, 0.26 * sc],
      [-0.08 * sc, 0.66 * sc], [0.08 * sc, 0.66 * sc],
      [0.14 * sc, 0.26 * sc], [0.24 * sc, 0.06 * sc], [0.24 * sc, -0.18 * sc],
    ];

    const sChunk0 = A.pts[i0].s, sChunk1 = A.pts[i1].s;

    // 2. W-Profil-Schutzplanken, geerdete Mittelstreifen-Betonschutzwand + Blendschutz,
    //    entkoppelte Ausfahrt-Planken + Anpralldaempfer-Keil & beidseitige Leitpfosten
    for (let i = i0; i < i1; i++) {
      const p0 = A.pts[i], p1 = A.pts[i + 1];
      const addRail = (q0, q1, dirSign, lowProfile) => {
        const y0 = vfAbTerrainHeightAt(p0, q0) * sc, y1 = vfAbTerrainHeightAt(p1, q1) * sc;
        const x0 = (p0.xM + p0.rx * q0) * sc, z0 = (p0.yM + p0.ry * q0) * sc;
        const x1 = (p1.xM + p1.rx * q1) * sc, z1 = (p1.yM + p1.ry * q1) * sc;
        vfAbPlankeSeg(propVerts, x0, y0, z0, x1, y1, z1, p0.rx * dirSign, p0.ry * dirSign, sc, lowProfile, zink);
        if ((i & 1) === 0) {
          const topH = (lowProfile ? 0.64 : 0.76) * sc;
          const footH = -0.22 * sc;
          const cy = y0 + (topH + footH) * 0.5, hh = (topH - footH) * 0.5;
          vfAbBox6(propVerts, x0 - p0.rx * dirSign * 0.11 * sc, cy, z0 - p0.ry * dirSign * 0.11 * sc,
            p0.fx, p0.fy, p0.rx, p0.ry, 0.055 * sc, hh, 0.055 * sc, postCol);
        }
      };

      // Mittelstreifen-W-Planken
      addRail(-7.85, -7.85, 1, true);
      addRail(-10.95, -10.95, -1, true);

      // Durchgehende Betonschutzwand & Blendschutz-Lamellen im Mittelstreifen (sauber ausgespart an Bruecken-Mittelpfeilern!)
      const nearBridge = vfAbBrueckeNah(A, p0.s + VF_AB_DS * 0.5, 7.2);
      if (!nearBridge) {
        const mx0 = (p0.xM + p0.rx * -9.4) * sc, mz0 = (p0.yM + p0.ry * -9.4) * sc, my0 = vfAbTerrainHeightAt(p0, -9.4) * sc;
        const mx1 = (p1.xM + p1.rx * -9.4) * sc, mz1 = (p1.yM + p1.ry * -9.4) * sc, my1 = vfAbTerrainHeightAt(p1, -9.4) * sc;
        const prevBr = vfAbBrueckeNah(A, p0.s - VF_AB_DS * 0.5, 7.2);
        const nextBr = vfAbBrueckeNah(A, p1.s + VF_AB_DS * 0.5, 7.2);
        vfAbProfileSeg6(propVerts, mx0, my0, mz0, p0.rx, p0.ry, mx1, my1, mz1, p1.rx, p1.ry, medProf, concreteCol, concreteTop, prevBr, nextBr);
        if (i % 4 === 0) {
          vfAbBox6(propVerts, mx0, my0 + 0.72 * sc, mz0, p0.fx, p0.fy, p0.rx, p0.ry, 0.055 * sc, 0.06 * sc, 0.14 * sc, postCol);
          vfAbBox6(propVerts, mx0, my0 + 1.04 * sc, mz0, p0.fx, p0.fy, p0.rx, p0.ry, 0.024 * sc, 0.28 * sc, 0.14 * sc, greenScreenCol);
        }
      }

      // Entkoppelte rechte Schutzplanke (Hauptfahrbahn vs. abzweigende Ausfahrtsrampe!)
      const ex0 = vfAbAusfahrtBei(A, p0.s);
      if (ex0 && p0.s >= ex0.sSplit + 14) {
        // Hauptfahrbahn-Planke startet ab Teilungsinsel sauber bei q = 8.10!
        addRail(8.10, 8.10, -1, false);
        // Aeussere Ausfahrt-Planke begleitet die Rampe sauber bis ex0.sEnd (kein ploetzlicher Querabriss!)
        if (p1.s <= ex0.sEnd) {
          addRail(8.10 + (p0.exW || 0), 8.10 + (p1.exW || 0), -1, false);
        }
      } else {
        addRail(8.10 + (p0.exW || 0), 8.10 + (p1.exW || 0), -1, false);
      }
      addRail(-25.95, -25.95, 1, false);

      // Beidseitige deutsche StVO-Leitpfosten alle 50 m (RECHTS + MITTELSTREIFEN, ohne Band-Z-Fighting!)
      if (i % 10 === 0) {
        const emitLeitpfosten = (qL, isRightSide) => {
          const lx = (p0.xM + p0.rx * qL) * sc, lz = (p0.yM + p0.ry * qL) * sc;
          const ly = vfAbTerrainHeightAt(p0, qL) * sc;
          // Unterer weisser Schaft (0..0.60 m)
          vfAbBox6(propVerts, lx, ly + 0.28 * sc, lz, p0.fx, p0.fy, p0.rx, p0.ry, 0.062 * sc, 0.32 * sc, 0.044 * sc, whiteCol);
          // Schwarzer Reflex-Kopfband-Abschnitt sauber darueber (0.60..0.82 m, kein Ueberlappen!)
          vfAbBox6(propVerts, lx, ly + 0.71 * sc, lz, p0.fx, p0.fy, p0.rx, p0.ry, 0.064 * sc, 0.11 * sc, 0.046 * sc, darkCol);
          // Weisser schraeger Kopfbereich (0.82..0.98 m)
          vfAbBox6(propVerts, lx, ly + 0.90 * sc, lz, p0.fx, p0.fy, p0.rx, p0.ry, 0.060 * sc, 0.08 * sc, 0.042 * sc, whiteCol);
          // StVO-Reflektor vorn (-F): rechts weisses Rechteck, links weisser Doppelpunkt
          if (isRightSide) {
            vfAbBox6(propVerts, lx - p0.fx * 0.050 * sc, ly + 0.71 * sc, lz - p0.fy * 0.050 * sc, p0.fx, p0.fy, p0.rx, p0.ry, 0.026 * sc, 0.075 * sc, 0.010 * sc, reflWhite);
          } else {
            vfAbBox6(propVerts, lx - p0.fx * 0.050 * sc, ly + 0.745 * sc, lz - p0.fy * 0.050 * sc, p0.fx, p0.fy, p0.rx, p0.ry, 0.022 * sc, 0.022 * sc, 0.010 * sc, reflWhite);
            vfAbBox6(propVerts, lx - p0.fx * 0.050 * sc, ly + 0.675 * sc, lz - p0.fy * 0.050 * sc, p0.fx, p0.fy, p0.rx, p0.ry, 0.022 * sc, 0.022 * sc, 0.010 * sc, reflWhite);
          }
          // Rueckseitiger orangefarbener Reflektor (+F)
          vfAbBox6(propVerts, lx + p0.fx * 0.050 * sc, ly + 0.71 * sc, lz + p0.fy * 0.050 * sc, p0.fx, p0.fy, p0.rx, p0.ry, 0.024 * sc, 0.040 * sc, 0.010 * sc, reflCol);
        };
        const rQ = (ex0 && p0.s >= ex0.sSplit + 14) ? 7.78 : (7.75 + (p0.exW || 0));
        emitLeitpfosten(rQ, true);
        emitLeitpfosten(-7.52, false);
      }
    }

    // 2b. Gelb-schwarzer Anpralldaempfer (Gore Crash Cushion) an jeder Ausfahrt-Teilungsinsel (s = ex.sSplit + 14)
    for (let ei = 0; ei < A.ausfahrten.length; ei++) {
      const ex = A.ausfahrten[ei];
      const sNose = ex.sSplit + 14;
      if (sNose < sChunk0 || sNose >= sChunk1) continue;
      const sp = vfAbSampleS(A, sNose);
      if (!sp) continue;
      const qN = 8.15;
      const baseY = vfAbTerrainHeightAt(sp, qN) * sc;
      // 5 hintereinander gestaffelte energieabsorbierende Stahl-/Kunststoff-Module (nach vorn spitz zulaufend)
      for (let m = 0; m < 5; m++) {
        const sOff = -m * 0.78 * sc;
        const hw = (0.52 - m * 0.065) * sc;
        const cx = (sp.xM + sp.rx * qN) * sc + sp.fx * sOff;
        const cz = (sp.yM + sp.ry * qN) * sc + sp.fy * sOff;
        const cBody = (m & 1) === 0 ? yellowCol : darkCol;
        vfAbBox6(propVerts, cx, baseY + 0.44 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, hw, 0.44 * sc, 0.36 * sc, cBody, yellowCol);
        // Seiten-Stahlfuehrungsschiene
        vfAbBox6(propVerts, cx - sp.rx * (hw + 0.03 * sc), baseY + 0.46 * sc, cz - sp.ry * (hw + 0.03 * sc), sp.fx, sp.fy, sp.rx, sp.ry, 0.03 * sc, 0.14 * sc, 0.38 * sc, galvCol);
        vfAbBox6(propVerts, cx + sp.rx * (hw + 0.03 * sc), baseY + 0.46 * sc, cz + sp.ry * (hw + 0.03 * sc), sp.fx, sp.fy, sp.rx, sp.ry, 0.03 * sc, 0.14 * sc, 0.38 * sc, galvCol);
      }
      // Reflektierende Front-Warntafel mit gelb-schwarzem Chevron & blauem Pfeilschild oben
      const nx = (sp.xM + sp.rx * qN) * sc - sp.fx * 3.55 * sc;
      const nz = (sp.yM + sp.ry * qN) * sc - sp.fy * 3.55 * sc;
      vfAbBox6(propVerts, nx, baseY + 0.46 * sc, nz, sp.fx, sp.fy, sp.rx, sp.ry, 0.28 * sc, 0.44 * sc, 0.08 * sc, yellowCol);
      vfAbBox6(propVerts, nx - sp.fx * 0.09 * sc, baseY + 0.52 * sc, nz - sp.fy * 0.09 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.26 * sc, 0.10 * sc, 0.02 * sc, darkCol);
      vfAbBox6(propVerts, nx - sp.fx * 0.09 * sc, baseY + 0.26 * sc, nz - sp.fy * 0.09 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.26 * sc, 0.10 * sc, 0.02 * sc, darkCol);
      vfAbCyl6(propVerts, nx, baseY + 1.22 * sc, nz, sp.fx, 0, sp.fy, 0.28 * sc, 0.28 * sc, 0.03 * sc, 14, blueCol, blueCol);
    }

    // 3. Hochdetaillierte Baustellen (global ausgerichtet auf b.s0 - b.taperLen + k*15 -> 0 Chunk-Duplikate / 0 Z-Fighting!)
    for (let bi = 0; bi < A.baustellen.length; bi++) {
      const b = A.baustellen[bi];
      const sStartB = b.s0 - b.taperLen;
      if (b.s1 + 80 < sChunk0 || sStartB > sChunk1) continue;
      const kMin = Math.max(0, Math.ceil((sChunk0 - sStartB) / 15));
      const kMax = Math.floor((Math.min(sChunk1 - 0.001, b.s1) - sStartB) / 15);
      for (let k = kMin; k <= kMax; k++) {
        const sP = sStartB + k * 15;
        if (sP < sChunk0 || sP >= sChunk1) continue;
        const sp = vfAbSampleS(A, sP);
        if (!sp) continue;
        let qB;
        if (sP < b.s0) {
          const tt = vfAbClamp((sP - sStartB) / b.taperLen, 0, 1);
          qB = b.side > 0 ? (7.40 - tt * 6.95) : (-7.20 + tt * 4.10);
        } else {
          qB = b.side > 0 ? 0.45 : -3.10;
        }
        const bx = (sp.xM + sp.rx * qB) * sc, bz = (sp.yM + sp.ry * qB) * sc;
        const by = vfAbTerrainHeightAt(sp, qB) * sc;
        // StVO Z.605 Leitbake: schwere Recycling-Fussplatte, gestaffelte rot-weisse Schwaerzung + festes Lampengehaeuse
        vfAbBox6(propVerts, bx, by + 0.06 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.25 * sc, 0.06 * sc, 0.34 * sc, darkCol);
        vfAbBox6(propVerts, bx, by + 0.14 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.09 * sc, 0.04 * sc, 0.09 * sc, postCol);
        vfAbBox6(propVerts, bx, by + 0.58 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.14 * sc, 0.44 * sc, 0.035 * sc, whiteCol);
        // Rot-weisse Z.605 Streifen (sauber vor dem Schildblatt ohne Z-Fighting!)
        for (let stIdx = 0; stIdx < 3; stIdx++) {
          const sy = by + (0.28 + stIdx * 0.28) * sc;
          vfAbBox6(propVerts, bx - sp.fx * 0.040 * sc, sy, bz - sp.fy * 0.040 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.135 * sc, 0.075 * sc, 0.008 * sc, redCol);
        }
        // Persistentes dunkles Lampengehaeuse + sequentielle HDR-Lauflicht-Linse (Phase k & 3 -> 2.5 Hz Wanderwelle!)
        vfAbBox6(propVerts, bx, by + 1.12 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.10 * sc, 0.10 * sc, 0.065 * sc, darkCol);
        vfAbBox7(flashVerts, bx - sp.fx * 0.072 * sc, by + 1.12 * sc, bz - sp.fy * 0.072 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.075 * sc, 0.075 * sc, 0.015 * sc, [1.0, 0.66, 0.06], k & 3);

        // Gefaste Mehrneigungs-New-Jersey-Betonwand mit Endkappen
        if (sP >= b.s0 && sP < b.s1) {
          const sNext = Math.min(b.s1, sP + 15);
          const sp2 = vfAbSampleS(A, sNext);
          if (sp2) {
            const qW = b.side > 0 ? 1.15 : -3.85;
            const xA = (sp.xM + sp.rx * qW) * sc, zA = (sp.yM + sp.ry * qW) * sc, yA = vfAbTerrainHeightAt(sp, qW) * sc;
            const xB = (sp2.xM + sp2.rx * qW) * sc, zB = (sp2.yM + sp2.ry * qW) * sc, yB = vfAbTerrainHeightAt(sp2, qW) * sc;
            vfAbProfileSeg6(propVerts, xA, yA, zA, sp.rx, sp.ry, xB, yB, zB, sp2.rx, sp2.ry, njProf, concreteCol, concreteTop, sP <= b.s0 + 1, sNext >= b.s1 - 1);
          }

          // Baustellen-Ausruestung in der gesperrten Spur (Containerbuero, gelber Kettenbagger, Tandem-Asphaltwalze — 0 primitive orange Boxen!)
          const relIdx = Math.round((sP - b.s0) / 15);
          if (relIdx > 1 && relIdx % 8 === 0) {
            const qC = b.side > 0 ? 4.4 : -5.5;
            const cx = (sp.xM + sp.rx * qC) * sc, cz = (sp.yM + sp.ry * qC) * sc, cy = vfAbTerrainHeightAt(sp, qC) * sc;
            const propType = (relIdx / 8) % 3;
            if (propType === 0) {
              // Gerippter Baustellen-Buero-Container (OmegaBau: Stahlrahmen, gerippte Waende, Fenster mit Rahmen, Tuer & Stufen)
              const cabWall = [0.76, 0.77, 0.74], cabStripe = [0.88, 0.56, 0.08], glassCol = [0.16, 0.24, 0.30];
              vfAbBox6(propVerts, cx, cy + 0.14 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 1.24 * sc, 0.14 * sc, 2.95 * sc, steelDark);
              vfAbBox6(propVerts, cx, cy + 1.38 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 1.18 * sc, 1.12 * sc, 2.86 * sc, cabWall, concreteTop);
              // Vertikale Wellblech-Rippen & gelber OmegaBau-Zierstreifen
              for (let rS = -2.4; rS <= 2.4; rS += 0.60) {
                const rxP = cx + sp.fx * rS * sc, rzP = cz + sp.fy * rS * sc;
                vfAbBox6(propVerts, rxP, cy + 1.38 * sc, rzP, sp.fx, sp.fy, sp.rx, sp.ry, 1.21 * sc, 1.04 * sc, 0.05 * sc, concreteCol);
              }
              vfAbBox6(propVerts, cx, cy + 2.55 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 1.26 * sc, 0.09 * sc, 2.98 * sc, steelDark);
              vfAbBox6(propVerts, cx, cy + 2.28 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 1.22 * sc, 0.12 * sc, 2.88 * sc, cabStripe);
              // 2 gerahmte Fenster zur Fahrbahnseite + Einstiegstuer
              const faceSign = b.side > 0 ? -1 : 1;
              const fOff = faceSign * 1.21 * sc;
              for (const wS of [-1.25, 0.65]) {
                const wx = cx + sp.rx * fOff + sp.fx * wS * sc, wz = cz + sp.ry * fOff + sp.fy * wS * sc;
                vfAbBox6(propVerts, wx, cy + 1.56 * sc, wz, sp.fx, sp.fy, sp.rx, sp.ry, 0.04 * sc, 0.44 * sc, 0.56 * sc, whiteCol);
                vfAbBox6(propVerts, wx + sp.rx * faceSign * 0.03 * sc, cy + 1.56 * sc, wz + sp.ry * faceSign * 0.03 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.025 * sc, 0.36 * sc, 0.48 * sc, glassCol);
              }
              const dx = cx + sp.rx * fOff + sp.fx * 2.05 * sc, dz = cz + sp.ry * fOff + sp.fy * 2.05 * sc;
              vfAbBox6(propVerts, dx, cy + 1.18 * sc, dz, sp.fx, sp.fy, sp.rx, sp.ry, 0.04 * sc, 0.92 * sc, 0.44 * sc, steelDark);
              vfAbBox6(propVerts, dx + sp.rx * faceSign * 0.22 * sc, cy + 0.16 * sc, dz + sp.ry * faceSign * 0.22 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.22 * sc, 0.06 * sc, 0.48 * sc, galvCol);
            } else if (propType === 1) {
              // Mehrteiliger gelber Kettenbagger (Raupenketten, Oberwagen, Kabine, 2-teiliger Hydraulikarm & Schaufel)
              const exYel = [0.92, 0.68, 0.05], exDark = [0.16, 0.17, 0.19], cabGlass = [0.14, 0.21, 0.27];
              // 2 Raupenketten mit Laufrollen
              for (const sgn of [-1, 1]) {
                const tx = cx + sp.rx * sgn * 0.92 * sc, tz = cz + sp.ry * sgn * 0.92 * sc;
                vfAbBox6(propVerts, tx, cy + 0.36 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 0.26 * sc, 0.34 * sc, 1.82 * sc, exDark);
                vfAbCyl6(propVerts, tx + sp.fx * 1.75 * sc, cy + 0.36 * sc, tz + sp.fy * 1.75 * sc, sp.rx, 0, sp.ry, 0.34 * sc, 0.34 * sc, 0.27 * sc, 12, exDark, steelDark);
                vfAbCyl6(propVerts, tx - sp.fx * 1.75 * sc, cy + 0.36 * sc, tz - sp.fy * 1.75 * sc, sp.rx, 0, sp.ry, 0.34 * sc, 0.34 * sc, 0.27 * sc, 12, exDark, steelDark);
              }
              // Drehkranz + gelbes Kontergewicht / Motorhaube
              vfAbCyl6(propVerts, cx, cy + 0.78 * sc, cz, 0, 1, 0, 0.88 * sc, 0.88 * sc, 0.14 * sc, 14, steelDark, steelDark);
              vfAbBox6(propVerts, cx - sp.fx * 0.45 * sc, cy + 1.44 * sc, cz - sp.fy * 0.45 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 1.12 * sc, 0.54 * sc, 1.48 * sc, exYel, yellowCol);
              vfAbBox6(propVerts, cx - sp.fx * 1.68 * sc, cy + 1.42 * sc, cz - sp.fy * 1.68 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 1.10 * sc, 0.46 * sc, 0.32 * sc, exDark);
              // Verglaste ROPS-Kabine links vorn
              const kx = cx - sp.rx * 0.54 * sc + sp.fx * 0.38 * sc, kz = cz - sp.ry * 0.54 * sc + sp.fy * 0.38 * sc;
              vfAbBox6(propVerts, kx, cy + 2.02 * sc, kz, sp.fx, sp.fy, sp.rx, sp.ry, 0.52 * sc, 0.66 * sc, 0.72 * sc, cabGlass, exYel);
              vfAbBox6(propVerts, kx, cy + 2.72 * sc, kz, sp.fx, sp.fy, sp.rx, sp.ry, 0.56 * sc, 0.08 * sc, 0.78 * sc, exYel);
              // Auspuffrohr + Dach-Rundumleuchte
              vfAbCyl6(propVerts, cx + sp.rx * 0.62 * sc - sp.fx * 1.15 * sc, cy + 2.30 * sc, cz + sp.ry * 0.62 * sc - sp.fy * 1.15 * sc, 0, 1, 0, 0.07 * sc, 0.06 * sc, 0.48 * sc, 10, exDark, exDark);
              vfAbBox7(flashVerts, kx, cy + 2.90 * sc, kz, sp.fx, sp.fy, sp.rx, sp.ry, 0.11 * sc, 0.11 * sc, 0.11 * sc, [1.0, 0.65, 0.05], -1);
              // 2-teiliger Hydraulikausleger (Ausleger + Stiel + Hydraulikzylinder + Tiefloeffel)
              const pBase = [cx + sp.rx * 0.25 * sc + sp.fx * 0.85 * sc, cy + 1.35 * sc, cz + sp.ry * 0.25 * sc + sp.fy * 0.85 * sc];
              const pKnee = [cx + sp.rx * 0.25 * sc + sp.fx * 2.55 * sc, cy + 3.45 * sc, cz + sp.ry * 0.25 * sc + sp.fy * 2.55 * sc];
              const pTip  = [cx + sp.rx * 0.25 * sc + sp.fx * 3.85 * sc, cy + 1.45 * sc, cz + sp.ry * 0.25 * sc + sp.fy * 3.85 * sc];
              vfAbStrut6(propVerts, pBase, pKnee, 0.20 * sc, sp.rx, sp.ry, exYel);
              vfAbStrut6(propVerts, pKnee, pTip,  0.15 * sc, sp.rx, sp.ry, exYel);
              vfAbStrut6(propVerts, [pBase[0], pBase[1] + 0.45 * sc, pBase[2]], [pKnee[0] - sp.fx * 0.55 * sc, pKnee[1] - 0.55 * sc, pKnee[2] - sp.fy * 0.55 * sc], 0.07 * sc, sp.rx, sp.ry, galvCol);
              vfAbBox6(propVerts, pTip[0], cy + 0.65 * sc, pTip[2], sp.fx, sp.fy, sp.rx, sp.ry, 0.46 * sc, 0.42 * sc, 0.52 * sc, exDark);
            } else {
              // Tandem-Asphaltwalze (2 breite 16-Segment-Stahlbandagen, Knickgelenk-Chassis, ROPS-Buegel, Blitzleuchte)
              const rYel = [0.93, 0.70, 0.06], drumCol = [0.22, 0.23, 0.25];
              vfAbCyl6(propVerts, cx + sp.fx * 1.45 * sc, cy + 0.62 * sc, cz + sp.fy * 1.45 * sc, sp.rx, 0, sp.ry, 0.62 * sc, 0.62 * sc, 0.92 * sc, 16, drumCol, steelDark);
              vfAbCyl6(propVerts, cx - sp.fx * 1.45 * sc, cy + 0.62 * sc, cz - sp.fy * 1.45 * sc, sp.rx, 0, sp.ry, 0.62 * sc, 0.62 * sc, 0.92 * sc, 16, drumCol, steelDark);
              vfAbBox6(propVerts, cx, cy + 1.28 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 0.88 * sc, 0.42 * sc, 1.85 * sc, rYel, yellowCol);
              vfAbBox6(propVerts, cx - sp.fx * 0.65 * sc, cy + 1.72 * sc, cz - sp.fy * 0.65 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.72 * sc, 0.26 * sc, 0.82 * sc, darkCol);
              // ROPS-Ueberrollbuegel
              for (const sgn of [-1, 1]) {
                vfAbBox6(propVerts, cx + sp.rx * sgn * 0.74 * sc + sp.fx * 0.25 * sc, cy + 2.25 * sc, cz + sp.ry * sgn * 0.74 * sc + sp.fy * 0.25 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.07 * sc, 0.62 * sc, 0.07 * sc, darkCol);
              }
              vfAbBox6(propVerts, cx + sp.fx * 0.25 * sc, cy + 2.86 * sc, cz + sp.fy * 0.25 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.80 * sc, 0.07 * sc, 0.14 * sc, darkCol);
              vfAbBox7(flashVerts, cx + sp.fx * 0.25 * sc, cy + 3.04 * sc, cz + sp.fy * 0.25 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.12 * sc, 0.12 * sc, 0.12 * sc, [1.0, 0.65, 0.05], -1);
            }
          }
        }
      }

      // Aufgewerteter Warnleitanhanger (16-Seg-Reifen + Felgen, Deichsel, Z.605-Chevron, Z.222-Blaue-Pfeilscheibe & HDR-LED-Pfeil)
      if (b.s0 >= sChunk0 && b.s0 < sChunk1) {
        const sp = vfAbSampleS(A, b.s0 + 6);
        if (sp) {
          const qT = b.side > 0 ? 2.5 : -5.1;
          const tx = (sp.xM + sp.rx * qT) * sc, tz = (sp.yM + sp.ry * qT) * sc, ty = vfAbTerrainHeightAt(sp, qT) * sc;
          // Fahrgestell + Deichsel (V-Deichsel nach vorn + Stuetzrad)
          vfAbBox6(propVerts, tx, ty + 0.56 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 0.96 * sc, 0.24 * sc, 1.48 * sc, yellowCol, yellowCol);
          vfAbBox6(propVerts, tx, ty + 0.36 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 0.92 * sc, 0.07 * sc, 1.54 * sc, steelDark);
          vfAbStrut6(propVerts, [tx - sp.rx * 0.52 * sc + sp.fx * 1.45 * sc, ty + 0.38 * sc, tz - sp.ry * 0.52 * sc + sp.fy * 1.45 * sc],
            [tx + sp.fx * 2.55 * sc, ty + 0.44 * sc, tz + sp.fy * 2.55 * sc], 0.055 * sc, sp.rx, sp.ry, galvCol);
          vfAbStrut6(propVerts, [tx + sp.rx * 0.52 * sc + sp.fx * 1.45 * sc, ty + 0.38 * sc, tz + sp.ry * 0.52 * sc + sp.fy * 1.45 * sc],
            [tx + sp.fx * 2.55 * sc, ty + 0.44 * sc, tz + sp.fy * 2.55 * sc], 0.055 * sc, sp.rx, sp.ry, galvCol);
          vfAbBox6(propVerts, tx + sp.fx * 2.25 * sc, ty + 0.22 * sc, tz + sp.fy * 2.25 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.04 * sc, 0.22 * sc, 0.04 * sc, galvCol);
          // 16-Segment runde Reifen + silberne Felgen auf beiden Seiten!
          for (const sgn of [-1, 1]) {
            const wx = tx + sp.rx * sgn * 1.04 * sc, wz = tz + sp.ry * sgn * 1.04 * sc;
            vfAbCyl6(propVerts, wx, ty + 0.34 * sc, wz, sp.rx, 0, sp.ry, 0.34 * sc, 0.34 * sc, 0.13 * sc, 16, darkCol, darkCol);
            vfAbCyl6(propVerts, wx + sp.rx * sgn * 0.015 * sc, ty + 0.34 * sc, wz + sp.ry * sgn * 0.015 * sc, sp.rx, 0, sp.ry, 0.18 * sc, 0.18 * sc, 0.132 * sc, 14, galvCol, galvCol);
          }
          // Reflektierende rot-weisse Z.605-Warnapron-Tafel unten hinten (-F)
          vfAbBox6(propVerts, tx - sp.fx * 1.50 * sc, ty + 0.88 * sc, tz - sp.fy * 1.50 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 1.16 * sc, 0.28 * sc, 0.04 * sc, whiteCol);
          for (let rs = -0.82; rs <= 0.84; rs += 0.55) {
            vfAbBox6(propVerts, tx + sp.rx * rs * sc - sp.fx * 1.55 * sc, ty + 0.88 * sc, tz + sp.ry * rs * sc - sp.fy * 1.55 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.15 * sc, 0.27 * sc, 0.012 * sc, redCol);
          }
          // Schwarze LED-Matrix-Warntafel + Hubrahmen
          vfAbBox6(propVerts, tx, ty + 2.25 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 1.18 * sc, 1.24 * sc, 0.13 * sc, darkCol);
          vfAbBox6(propVerts, tx, ty + 3.55 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 1.22 * sc, 0.08 * sc, 0.15 * sc, galvCol);
          // Blaue runde StVO Z.222 Vorbeifahrt-Pfeilscheibe in der unteren Haelfte der Tafel (16-Seg-Kreis + weisser Schragpfeil!)
          const z222x = tx - sp.fx * 0.15 * sc, z222z = tz - sp.fy * 0.15 * sc, z222y = ty + 1.62 * sc;
          vfAbCyl6(propVerts, z222x, z222y, z222z, sp.fx, 0, sp.fy, 0.46 * sc, 0.46 * sc, 0.025 * sc, 16, whiteCol, whiteCol);
          vfAbCyl6(propVerts, z222x - sp.fx * 0.018 * sc, z222y, z222z - sp.fy * 0.018 * sc, sp.fx, 0, sp.fy, 0.41 * sc, 0.41 * sc, 0.020 * sc, 16, blueCol, blueCol);
          const dir = b.side > 0 ? -1 : 1;
          vfAbStrut6(propVerts,
            [z222x - sp.fx * 0.045 * sc - sp.rx * dir * 0.20 * sc, z222y + 0.20 * sc, z222z - sp.fy * 0.045 * sc - sp.ry * dir * 0.20 * sc],
            [z222x - sp.fx * 0.045 * sc + sp.rx * dir * 0.22 * sc, z222y - 0.22 * sc, z222z - sp.fy * 0.045 * sc + sp.ry * dir * 0.22 * sc],
            0.055 * sc, sp.fx, sp.fy, whiteCol);
          // 2 obere Xenon-Blitzgehaeuse + 2 HDR-Blitzleuchten + 7 HDR-LED-Pfeillichter oben auf der Matrix
          for (const sgn of [-1, 1]) {
            const lx = tx + sp.rx * sgn * 0.88 * sc, lz = tz + sp.ry * sgn * 0.88 * sc;
            vfAbBox6(propVerts, lx, ty + 3.74 * sc, lz, sp.fx, sp.fy, sp.rx, sp.ry, 0.17 * sc, 0.17 * sc, 0.10 * sc, darkCol);
            vfAbBox7(flashVerts, lx - sp.fx * 0.12 * sc, ty + 3.74 * sc, lz - sp.fy * 0.12 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.14 * sc, 0.14 * sc, 0.03 * sc, [1.0, 0.72, 0.06], -1);
          }
          const arrowPts = [[-0.68 * dir, 0], [-0.28 * dir, 0], [0.16 * dir, 0], [0.62 * dir, 0], [0.24 * dir, 0.34], [0.24 * dir, -0.34], [0.42 * dir, 0.17], [0.42 * dir, -0.17]];
          for (let ak = 0; ak < arrowPts.length; ak++) {
            const ax = tx + sp.rx * arrowPts[ak][0] * sc - sp.fx * 0.16 * sc;
            const az = tz + sp.ry * arrowPts[ak][0] * sc - sp.fy * 0.16 * sc;
            const ay = ty + (2.78 + arrowPts[ak][1]) * sc;
            vfAbBox7(flashVerts, ax, ay, az, sp.fx, sp.fy, sp.rx, sp.ry, 0.11 * sc, 0.11 * sc, 0.03 * sc, [1.0, 0.72, 0.05], -1);
          }
        }
      }
    }

    // 4. Autobahn-Ueberfuehrungsbruecken (geerdete Widerlager & Mittelpfeiler, verjuengter Hohlkasten-Ueberbau,
    //    Brueckenkappen, Asphaltdecke, verzinkte Gelaender & angebundene Erd-Rampenboeschungen bis q = +42 / -60 m!)
    for (let bi = 0; bi < A.bruecken.length; bi++) {
      const sb = A.bruecken[bi].s;
      if (sb < sChunk0 || sb >= sChunk1) continue;
      const sp = vfAbSampleS(A, sb);
      if (!sp) continue;
      const bx = (sp.xM + sp.rx * -9.2) * sc, bz = (sp.yM + sp.ry * -9.2) * sc;
      const by = sp.zM * sc;
      const yDeckBot = by + 5.92 * sc, yDeckTop = by + 7.12 * sc;

      // Verjuengter Beton-Hohlkasten-Ueberbau (oben breiter 4.25 m, unten schmaler 2.85 m -> echte Bruecken-Silhouette!)
      const girderProf = [
        [-2.85 * sc, 0.0], [-4.25 * sc, 0.88 * sc], [-4.55 * sc, 0.92 * sc], [-4.55 * sc, 1.20 * sc],
        [ 4.55 * sc, 1.20 * sc], [ 4.55 * sc, 0.92 * sc], [ 4.25 * sc, 0.88 * sc], [ 2.85 * sc, 0.0],
      ];
      // Hohlkasten quer ueber die Autobahn von q = -31.8 bis q = +14.2 extrudieren
      const gxA = (sp.xM + sp.rx * -31.8) * sc, gzA = (sp.yM + sp.ry * -31.8) * sc;
      const gxB = (sp.xM + sp.rx *  14.2) * sc, gzB = (sp.yM + sp.ry *  14.2) * sc;
      vfAbProfileSeg6(propVerts, gxA, yDeckBot, gzA, -sp.fx, -sp.fy, gxB, yDeckBot, gzB, -sp.fx, -sp.fy, girderProf, concreteCol, concreteTop, true, true);
      // Dunkles Asphaltband oben auf der Ueberfuehrung + seitliche Beton-Bruestungskappen + Stahl-Dehnfugen
      vfAbBox6(propVerts, bx, yDeckTop + 0.05 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 23.0 * sc, 0.05 * sc, 3.65 * sc, asphaltDeckCol);
      for (const sgn of [-1, 1]) {
        const gFx = sp.fx * 4.22 * sgn * sc, gFz = sp.fy * 4.22 * sgn * sc;
        // Beton-Bruestungskappe (Parapet)
        vfAbBox6(propVerts, bx + gFx, yDeckTop + 0.24 * sc, bz + gFz, sp.fx, sp.fy, sp.rx, sp.ry, 23.0 * sc, 0.24 * sc, 0.34 * sc, concreteTop);
        // Verzinkte Gelaender-Holme & Pfosten
        const rFx = sp.fx * 4.38 * sgn * sc, rFz = sp.fy * 4.38 * sgn * sc;
        vfAbBox6(propVerts, bx + rFx, yDeckTop + 1.05 * sc, bz + rFz, sp.fx, sp.fy, sp.rx, sp.ry, 22.8 * sc, 0.065 * sc, 0.065 * sc, galvCol);
        vfAbBox6(propVerts, bx + rFx, yDeckTop + 0.66 * sc, bz + rFz, sp.fx, sp.fy, sp.rx, sp.ry, 22.8 * sc, 0.048 * sc, 0.048 * sc, postCol);
        for (let qP = -29; qP <= 12; qP += 4.55) {
          const px = (sp.xM + sp.rx * qP) * sc + rFx, pz = (sp.yM + sp.ry * qP) * sc + rFz;
          vfAbBox6(propVerts, px, yDeckTop + 0.74 * sc, pz, sp.fx, sp.fy, sp.rx, sp.ry, 0.055 * sc, 0.36 * sc, 0.055 * sc, postCol);
        }
      }
      // Stahl-Dehnfugen ueber beiden Widerlagern
      for (const qJ of [-29.4, 11.8]) {
        vfAbBox6(propVerts, (sp.xM + sp.rx * qJ) * sc, yDeckTop + 0.08 * sc, (sp.yM + sp.ry * qJ) * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.16 * sc, 0.06 * sc, 4.45 * sc, steelDark);
      }

      // Doppel-Mittelpfeiler (tief geerdet bis min(yTerr - 2.5, sp.zM - 2.5)!) + abgeschrägter Pfeilerkopf
      const pmTerr = vfAbTerrainHeightAt(sp, -9.4);
      const pmFootM = Math.min(pmTerr - 2.5, sp.zM - 2.5);
      const pmTopM = sp.zM + 5.65;
      const pmCy = (pmFootM + pmTopM) * 0.5 * sc, pmHh = (pmTopM - pmFootM) * 0.5 * sc;
      const pmx = (sp.xM + sp.rx * -9.4) * sc, pmz = (sp.yM + sp.ry * -9.4) * sc;
      vfAbBox6(propVerts, pmx - sp.fx * 1.65 * sc, pmCy, pmz - sp.fy * 1.65 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.50 * sc, pmHh, 0.58 * sc, concreteCol, concreteTop, concreteDark);
      vfAbBox6(propVerts, pmx + sp.fx * 1.65 * sc, pmCy, pmz + sp.fy * 1.65 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.50 * sc, pmHh, 0.58 * sc, concreteCol, concreteTop, concreteDark);
      vfAbBox6(propVerts, pmx, by + 5.76 * sc, pmz, sp.fx, sp.fy, sp.rx, sp.ry, 0.92 * sc, 0.34 * sc, 3.38 * sc, concreteTop, concreteTop, concreteDark);

      // Tief geerdete Aussenwiderlager links & rechts + Beton-Fluegelmauern + begruente Erd-Rampenboeschungen!
      const buildAbutmentAndRamp = (qAbut, qRampStart, qRampEnd) => {
        const yAbTerr = vfAbTerrainHeightAt(sp, qAbut);
        const abFootM = Math.min(yAbTerr - 2.8, sp.zM - 2.8);
        const abTopM = sp.zM + 7.05;
        const abCy = (abFootM + abTopM) * 0.5 * sc, abHh = (abTopM - abFootM) * 0.5 * sc;
        vfAbBox6(propVerts, (sp.xM + sp.rx * qAbut) * sc, abCy, (sp.yM + sp.ry * qAbut) * sc,
          sp.fx, sp.fy, sp.rx, sp.ry, 2.0 * sc, abHh, 4.8 * sc, concreteCol, concreteTop, concreteDark);

        // 3 abgestufte Erd-Rampenabschnitte, die das Brueckendeck nahtlos ins Huegelgelaende ueberfuehren (nie schwebend!)
        const segs = 3;
        const yEndTerr = vfAbTerrainHeightAt(sp, qRampEnd);
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs, t1 = (s + 1) / segs;
          const qa = qRampStart + (qRampEnd - qRampStart) * t0;
          const qb = qRampStart + (qRampEnd - qRampStart) * t1;
          const yaTerr = vfAbTerrainHeightAt(sp, qa), ybTerr = vfAbTerrainHeightAt(sp, qb);
          const yTopA = (sp.zM + 7.05) + (yEndTerr - (sp.zM + 7.05)) * (t0 * t0);
          const yTopB = (sp.zM + 7.05) + (yEndTerr - (sp.zM + 7.05)) * (t1 * t1);
          const yFoot = Math.min(yaTerr, ybTerr, sp.zM) - 3.5;
          const hA = Math.max(0.6, yTopA - yFoot), hB = Math.max(0.6, yTopB - yFoot);
          const wTop = 4.4 * sc, wBotA = (4.4 + hA * 1.15) * sc, wBotB = (4.4 + hB * 1.15) * sc;
          const ax = (sp.xM + sp.rx * qa) * sc, az = (sp.yM + sp.ry * qa) * sc;
          const bxR = (sp.xM + sp.rx * qb) * sc, bzR = (sp.yM + sp.ry * qb) * sc;
          const yFA = yFoot * sc, yTA = yTopA * sc, yTB = yTopB * sc;
          const dirOut = qRampEnd > qRampStart ? 1 : -1;
          const pA0 = [ax - sp.fx * wBotA, yFA, az - sp.fy * wBotA], pA1 = [ax - sp.fx * wTop, yTA, az - sp.fy * wTop];
          const pA2 = [ax + sp.fx * wTop, yTA, az + sp.fy * wTop],  pA3 = [ax + sp.fx * wBotA, yFA, az + sp.fy * wBotA];
          const pB0 = [bxR - sp.fx * wBotB, yFA, bzR - sp.fy * wBotB], pB1 = [bxR - sp.fx * wTop, yTB, bzR - sp.fy * wTop];
          const pB2 = [bxR + sp.fx * wTop, yTB, bzR + sp.fy * wTop],  pB3 = [bxR + sp.fx * wBotB, yFA, bzR + sp.fy * wBotB];
          if (dirOut > 0) {
            vfAbQuad6(propVerts, pA1, pA2, pB2, pB1, asphaltDeckCol);
            vfAbQuad6(propVerts, pA0, pA1, pB1, pB0, earthGreen);
            vfAbQuad6(propVerts, pA2, pA3, pB3, pB2, earthGreen);
            if (s === segs - 1) vfAbQuad6(propVerts, pB0, pB1, pB2, pB3, earthTop);
          } else {
            vfAbQuad6(propVerts, pB1, pB2, pA2, pA1, asphaltDeckCol);
            vfAbQuad6(propVerts, pB0, pB1, pA1, pA0, earthGreen);
            vfAbQuad6(propVerts, pB2, pB3, pA3, pA2, earthGreen);
            if (s === segs - 1) vfAbQuad6(propVerts, pB3, pB2, pB1, pB0, earthTop);
          }
        }
      };
      buildAbutmentAndRamp(12.2, 12.6, 42.0);
      buildAbutmentAndRamp(-29.6, -30.0, -60.0);
    }

    // 5. Blaue BAB A 7 Fachwerk-Schilderbruecken, VBA-LED-Schilderbruecken, 1000m-Tafeln, Baken, Rasthof- & km-Schilder
    const addSignBoard = (sp, qCenter, yBot, halfW, height, kind, title, sub, frontOff, meta, baseYM) => {
      const fOff = (frontOff || 0.36) * sc;
      const cx = (sp.xM + sp.rx * qCenter) * sc, cz = (sp.yM + sp.ry * qCenter) * sc;
      const refYM = Number.isFinite(baseYM) ? baseYM : sp.zM;
      const y0 = (refYM + yBot) * sc, y1 = y0 + height * sc;
      const xL = cx - sp.rx * halfW * sc - sp.fx * fOff, zL = cz - sp.ry * halfW * sc - sp.fy * fOff;
      const xR = cx + sp.rx * halfW * sc - sp.fx * fOff, zR = cz + sp.ry * halfW * sc - sp.fy * fOff;
      // 10 cm Abstand vor Rueckwand (0.03 m halbe Dicke -> 7 cm lichter Spalt -> 0 Fern-Z-Fighting!)
      const bOff = fOff - 0.10 * sc;
      const backThick = kind === 'vba' ? 0.12 * sc : 0.03 * sc;
      const backCol = kind === 'vba' ? darkCol : signBackCol;
      vfAbBox6(propVerts, cx - sp.fx * (bOff - (kind === 'vba' ? 0.09 * sc : 0)), (y0 + y1) * 0.5, cz - sp.fy * (bOff - (kind === 'vba' ? 0.09 * sc : 0)),
        sp.fx, sp.fy, sp.rx, sp.ry, (halfW + 0.06) * sc, (height * 0.5 + 0.06) * sc, backThick, backCol);

      const verts = new Float32Array([
        xL, y0, zL, 0, 1,  xR, y0, zR, 1, 1,  xR, y1, zR, 1, 0,
        xL, y0, zL, 0, 1,  xR, y1, zR, 1, 0,  xL, y1, zL, 0, 0,
      ]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      const mKey = meta ? ((meta.asNum || '') + '|' + (meta.fernziel || '') + '|' + (meta.fernziel2 || '') + '|' + (meta.distKm1 || '') + '|' + (meta.distKm2 || '') + '|' + (meta.side || '') + '|' + (meta.vbaSpeed || '') + '|' + (meta.vbaBauSide || '')) : '';
      const cacheKey = kind + '|' + (title || '') + '|' + (sub || '') + '|' + mKey;
      let tx = A.res && A.res.signTexCache.get(cacheKey);
      if (!tx && A.res) {
        tx = vfAbSignTexMake(gl, kind, title, sub, meta);
        A.res.signTexCache.set(cacheKey, tx);
        vfAbSignTexPrune(A, gl);
      }
      const isVba = kind === 'vba';
      signs.push({
        buf, n: 6, tx,
        emissive: isVba ? 2.35 : (kind === 'baustelle' ? 1.04 : 1.0),
        retro: isVba ? 0.10 : (kind === 'kmMarker' ? 0.78 : 1.05),
      });
    };

    // Verzinktes Stahlfachwerk-Portal fuer jede Schilderbruecke (inkl. VBA-LED-Bruecken, geschlossene Montage-Schienen & geerdete Sockel!)
    for (let gi = 0; gi < A.gantries.length; gi++) {
      const g = A.gantries[gi];
      if (g.s < sChunk0 || g.s >= sChunk1) continue;
      const sp = vfAbSampleS(A, g.s);
      if (!sp) continue;
      const yBase = sp.zM * sc;
      const qL = -8.65, qR = 9.05 + (sp.exW || 0);
      const yLM = vfAbTerrainHeightAt(sp, qL), yRM = vfAbTerrainHeightAt(sp, qR);
      const xL = (sp.xM + sp.rx * qL) * sc, zL = (sp.yM + sp.ry * qL) * sc;
      const xR = (sp.xM + sp.rx * qR) * sc, zR = (sp.yM + sp.ry * qR) * sc;

      // Tief verankerte Betonsockel + Stahlsaeulen bis in den Sockel (0 schwebende Stuetzen!)
      const footLM = Math.min(yLM - 1.2, sp.zM - 1.2), footRM = Math.min(yRM - 1.2, sp.zM - 1.2);
      const plTopLM = Math.max(yLM + 0.65, sp.zM + 0.45), plTopRM = Math.max(yRM + 0.65, sp.zM + 0.45);
      vfAbBox6(propVerts, xL, (footLM + plTopLM) * 0.5 * sc, zL, sp.fx, sp.fy, sp.rx, sp.ry, 0.44 * sc, (plTopLM - footLM) * 0.5 * sc, 0.44 * sc, concreteCol, concreteTop);
      vfAbBox6(propVerts, xR, (footRM + plTopRM) * 0.5 * sc, zR, sp.fx, sp.fy, sp.rx, sp.ry, 0.44 * sc, (plTopRM - footRM) * 0.5 * sc, 0.44 * sc, concreteCol, concreteTop);
      const colTopM = sp.zM + 8.65;
      vfAbBox6(propVerts, xL, (footLM + colTopM) * 0.5 * sc, zL, sp.fx, sp.fy, sp.rx, sp.ry, 0.22 * sc, (colTopM - footLM) * 0.5 * sc, 0.24 * sc, galvCol);
      vfAbBox6(propVerts, xR, (footRM + colTopM) * 0.5 * sc, zR, sp.fx, sp.fy, sp.rx, sp.ry, 0.22 * sc, (colTopM - footRM) * 0.5 * sc, 0.24 * sc, galvCol);

      // Ober- und Untergurt des Fachwerk-Riegels + Diagonalstreben
      const qM = (qL + qR) * 0.5, spanH = (qR - qL) * 0.5;
      const mx = (sp.xM + sp.rx * qM) * sc + sp.fx * 0.14 * sc, mz = (sp.yM + sp.ry * qM) * sc + sp.fy * 0.14 * sc;
      vfAbBox6(propVerts, mx, yBase + 8.38 * sc, mz, sp.fx, sp.fy, sp.rx, sp.ry, spanH * sc, 0.16 * sc, 0.22 * sc, galvCol);
      vfAbBox6(propVerts, mx, yBase + 6.72 * sc, mz, sp.fx, sp.fy, sp.rx, sp.ry, spanH * sc, 0.16 * sc, 0.22 * sc, galvCol);
      const nBays = 8;
      for (let bIdx = 0; bIdx < nBays; bIdx++) {
        const qa = qL + (qR - qL) * (bIdx / nBays);
        const qb = qL + (qR - qL) * ((bIdx + 1) / nBays);
        const pBotA = [(sp.xM + sp.rx * qa) * sc + sp.fx * 0.14 * sc, yBase + 6.76 * sc, (sp.yM + sp.ry * qa) * sc + sp.fy * 0.14 * sc];
        const pTopB = [(sp.xM + sp.rx * qb) * sc + sp.fx * 0.14 * sc, yBase + 8.34 * sc, (sp.yM + sp.ry * qb) * sc + sp.fy * 0.14 * sc];
        const pTopA = [(sp.xM + sp.rx * qa) * sc + sp.fx * 0.14 * sc, yBase + 8.34 * sc, (sp.yM + sp.ry * qa) * sc + sp.fy * 0.14 * sc];
        const pBotB = [(sp.xM + sp.rx * qb) * sc + sp.fx * 0.14 * sc, yBase + 6.76 * sc, (sp.yM + sp.ry * qb) * sc + sp.fy * 0.14 * sc];
        vfAbStrut6(propVerts, (bIdx & 1) === 0 ? pBotA : pTopA, (bIdx & 1) === 0 ? pTopB : pBotB, 0.065 * sc, sp.fx, sp.fy, postCol);
      }

      const isExitGantry = g.kind === 'exit500' || g.kind === 'exitNow';
      const isVba = g.kind === 'vba';
      const boardQ = isExitGantry ? 0.15 : (isVba ? -1.525 : -1.25);
      const boardHW = isExitGantry ? 6.35 : (isVba ? 5.65 : 5.65);
      const boardH = isExitGantry ? 3.05 : (isVba ? 2.55 : 2.85);
      const boardYBot = isVba ? 5.85 : 5.55;

      // Vertikale verzinkte Montageschienen schliessen den 16-cm-Luftspalt zwischen Fachwerkriegel und Schildrueckwand vollstaendig!
      for (const frac of [-0.72, -0.24, 0.24, 0.72]) {
        const rq = boardQ + boardHW * frac;
        const rvx = (sp.xM + sp.rx * rq) * sc - sp.fx * 0.06 * sc;
        const rvz = (sp.yM + sp.ry * rq) * sc - sp.fy * 0.06 * sc;
        vfAbBox6(propVerts, rvx, yBase + (boardYBot + boardH * 0.5) * sc, rvz, sp.fx, sp.fy, sp.rx, sp.ry, 0.075 * sc, (boardH * 0.48) * sc, 0.22 * sc, galvCol);
      }

      addSignBoard(sp, boardQ, boardYBot, boardHW, boardH, g.kind, g.title, g.sub, 0.38, {
        asNum: g.asNum,
        fernziel: g.fernziel,
        fernziel2: g.fernziel2,
        side: g.side,
        vbaSpeed: g.vbaSpeed,
        vbaBauSide: g.vbaBauSide,
      }, sp.zM);
    }

    // 1000 m Tafeln (Z.448), Entfernungstafeln (Z.453), Rasthof-Tafeln & Gore-Schilder (Z.333) mit exakter Pfostenhoehe
    for (let ri = 0; ri < A.roadsideSigns.length; ri++) {
      const rs = A.roadsideSigns[ri];
      if (rs.s < sChunk0 || rs.s >= sChunk1) continue;
      const sp = vfAbSampleS(A, rs.s);
      if (!sp) continue;
      const qB = rs.isGore ? rs.qOff : (rs.qOff + (sp.exW || 0));
      const baseYM = vfAbTerrainHeightAt(sp, qB);
      let hw = 1.95, h = 2.40, yBot = 1.85;
      if (rs.kind === 'exitGore') { hw = 1.15; h = 1.15; yBot = 1.50; }
      else if (rs.kind === 'distance' || rs.kind === 'rasthof') { hw = 1.90; h = 2.35; yBot = 1.82; }
      const postTopM = baseYM + yBot + h * 0.72;
      for (const sgn of [-0.62, 0.62]) {
        const qp = qB + hw * sgn;
        const px = (sp.xM + sp.rx * qp) * sc, pz = (sp.yM + sp.ry * qp) * sc;
        const pyM = vfAbTerrainHeightAt(sp, qp);
        const footM = Math.min(pyM - 0.65, baseYM - 0.65);
        const cy = (footM + postTopM) * 0.5 * sc, hh = Math.max(0.2, (postTopM - footM) * 0.5) * sc;
        vfAbBox6(propVerts, px, cy, pz, sp.fx, sp.fy, sp.rx, sp.ry, 0.068 * sc, hh, 0.068 * sc, galvCol);
      }
      addSignBoard(sp, qB, yBot, hw, h, rs.kind, rs.title, rs.sub, 0.16, {
        asNum: rs.asNum,
        distKm1: rs.distKm1,
        distKm2: rs.distKm2,
      }, baseYM);
    }

    // Ausfahrt 300 m / 200 m / 100 m Ankuendigungsbaken (Z.450, bezogen auf Beginn Verzoegerungsstreifen ex.sStart!)
    for (let ei = 0; ei < A.ausfahrten.length; ei++) {
      const ex = A.ausfahrten[ei];
      const marks = [
        [Math.max(60, ex.sStart - 300), 'baken3'],
        [Math.max(60, ex.sStart - 200), 'baken2'],
        [Math.max(60, ex.sStart - 100), 'baken1'],
      ];
      for (let m = 0; m < marks.length; m++) {
        const sm = marks[m][0];
        if (sm < sChunk0 || sm >= sChunk1) continue;
        const sp = vfAbSampleS(A, sm);
        if (!sp) continue;
        const qB = 8.95 + (sp.exW || 0);
        const baseYM = vfAbTerrainHeightAt(sp, qB);
        const bx = (sp.xM + sp.rx * qB) * sc, bz = (sp.yM + sp.ry * qB) * sc;
        const footM = baseYM - 0.55;
        const topM = baseYM + 1.15 + 2.05 * 0.72;
        vfAbBox6(propVerts, bx, (footM + topM) * 0.5 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.062 * sc, (topM - footM) * 0.5 * sc, 0.062 * sc, galvCol);
        addSignBoard(sp, qB, 1.15, 0.55, 2.05, marks[m][1], '', '', 0.14, null, baseYM);
      }
    }

    // 5b. Blaue A 7 Betriebskilometer-Tafeln alle 500 m & orange Notrufsaeulen alle 2 km!
    const kmStart = Math.max(500, Math.ceil(sChunk0 / 500) * 500);
    for (let sKm = kmStart; sKm < sChunk1; sKm += 500) {
      if (vfAbAusfahrtBei(A, sKm) || vfAbBrueckeNah(A, sKm, 16)) continue;
      const sp = vfAbSampleS(A, sKm);
      if (!sp) continue;
      const qK = 8.48;
      const baseYM = vfAbTerrainHeightAt(sp, qK);
      const kx = (sp.xM + sp.rx * qK) * sc, kz = (sp.yM + sp.ry * qK) * sc;
      const kmVal = (4.0 + sKm / 1000).toFixed(1).replace('.', ',');
      const topKM = baseYM + 1.25 + 0.52 * 0.72;
      vfAbBox6(propVerts, kx, ((baseYM - 0.4) + topKM) * 0.5 * sc, kz, sp.fx, sp.fy, sp.rx, sp.ry, 0.036 * sc, (topKM - (baseYM - 0.4)) * 0.5 * sc, 0.036 * sc, galvCol);
      addSignBoard(sp, qK, 1.25, 0.28, 0.52, 'kmMarker', kmVal, '', 0.09, null, baseYM);
    }

    // Orange Notrufsaeulen (SOS-Telefon) alle 2 km (bei 1200, 3200, 5200, ...)
    const sosStart = Math.max(1200, Math.ceil((sChunk0 - 1200) / 2000) * 2000 + 1200);
    for (let sSos = sosStart; sSos < sChunk1; sSos += 2000) {
      if (vfAbAusfahrtBei(A, sSos) || vfAbBrueckeNah(A, sSos, 18)) continue;
      const sp = vfAbSampleS(A, sSos);
      if (!sp) continue;
      const qS = 8.85;
      const baseY = vfAbTerrainHeightAt(sp, qS) * sc;
      const sx = (sp.xM + sp.rx * qS) * sc, sz = (sp.yM + sp.ry * qS) * sc;
      // Betonsockel + orange gefaste Saeule + dunkle Sprechklappe + schwarzer Streifen + Wetterhaube
      vfAbBox6(propVerts, sx, baseY + 0.04 * sc, sz, sp.fx, sp.fy, sp.rx, sp.ry, 0.34 * sc, 0.14 * sc, 0.34 * sc, concreteCol);
      vfAbBox6(propVerts, sx, baseY + 0.96 * sc, sz, sp.fx, sp.fy, sp.rx, sp.ry, 0.16 * sc, 0.88 * sc, 0.16 * sc, orangeCol, orangeCol);
      vfAbBox6(propVerts, sx, baseY + 1.56 * sc, sz, sp.fx, sp.fy, sp.rx, sp.ry, 0.17 * sc, 0.08 * sc, 0.17 * sc, darkCol);
      vfAbBox6(propVerts, sx, baseY + 1.88 * sc, sz, sp.fx, sp.fy, sp.rx, sp.ry, 0.19 * sc, 0.06 * sc, 0.21 * sc, orangeCol);
      vfAbBox6(propVerts, sx - sp.rx * 0.165 * sc, baseY + 1.24 * sc, sz - sp.ry * 0.165 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.025 * sc, 0.24 * sc, 0.12 * sc, darkCol);
      vfAbBox6(propVerts, sx - sp.rx * 0.185 * sc, baseY + 1.14 * sc, sz - sp.ry * 0.185 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.015 * sc, 0.06 * sc, 0.09 * sc, yellowCol);
    }

    // 5c. Modulare Laermschutzwaende (Betonsockel + verzinkte H-Traeger + gerippte Akustikpaneele + obere Glas-Elemente)
    const acousticCol = [0.36, 0.43, 0.41], acousticRib = [0.30, 0.36, 0.35], glassTint = [0.42, 0.56, 0.62];
    for (let wi = 0; wi < A.soundWalls.length; wi++) {
      const sw = A.soundWalls[wi];
      if (sw.s1 < sChunk0 || sw.s0 > sChunk1) continue;
      const qW = sw.side > 0 ? 9.45 : -27.25;
      const sA0 = Math.max(sChunk0, Math.ceil(sw.s0 / VF_AB_DS) * VF_AB_DS);
      const sA1 = Math.min(sChunk1, sw.s1);
      for (let sW = sA0; sW + VF_AB_DS <= sA1 + 0.01; sW += VF_AB_DS) {
        const sp0 = vfAbSampleS(A, sW), sp1 = vfAbSampleS(A, sW + VF_AB_DS);
        if (!sp0 || !sp1) continue;
        const x0 = (sp0.xM + sp0.rx * qW) * sc, z0 = (sp0.yM + sp0.ry * qW) * sc, y0 = vfAbTerrainHeightAt(sp0, qW) * sc;
        const x1 = (sp1.xM + sp1.rx * qW) * sc, z1 = (sp1.yM + sp1.ry * qW) * sc, y1 = vfAbTerrainHeightAt(sp1, qW) * sc;
        const xm = (x0 + x1) * 0.5, zm = (z0 + z1) * 0.5, ym = Math.min(y0, y1);
        // Betonsockel (tief im Boden verankert)
        vfAbBox6(propVerts, xm, ym + 0.16 * sc, zm, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.18 * sc, 0.56 * sc, (VF_AB_DS * 0.5 + 0.04) * sc, concreteCol, concreteTop);
        // Geripptes Akustikpaneel (0.72..2.85 m)
        vfAbBox6(propVerts, xm, ym + 1.78 * sc, zm, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.11 * sc, 1.08 * sc, (VF_AB_DS * 0.5 - 0.05) * sc, acousticCol);
        vfAbBox6(propVerts, xm, ym + 1.32 * sc, zm, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.13 * sc, 0.06 * sc, (VF_AB_DS * 0.5 - 0.06) * sc, acousticRib);
        vfAbBox6(propVerts, xm, ym + 2.24 * sc, zm, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.13 * sc, 0.06 * sc, (VF_AB_DS * 0.5 - 0.06) * sc, acousticRib);
        // Getoentes Polycarbonat-Oberlicht (2.85..3.95 m) + verzinkter Abschluss-Holm
        vfAbBox6(propVerts, xm, ym + 3.40 * sc, zm, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.045 * sc, 0.52 * sc, (VF_AB_DS * 0.5 - 0.06) * sc, glassTint);
        vfAbBox6(propVerts, xm, ym + 3.96 * sc, zm, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.11 * sc, 0.07 * sc, (VF_AB_DS * 0.5 + 0.02) * sc, galvCol);
        // Verzinkter H-Traeger-Pfosten alle 5 m
        vfAbBox6(propVerts, x0, y0 + 1.90 * sc, z0, sp0.fx, sp0.fy, sp0.rx, sp0.ry, 0.16 * sc, 2.15 * sc, 0.11 * sc, galvCol);
      }
    }

    // 5d. Fiktive Omega-Rasthof / NovaOil Service-Anlagen (alle ~6.5 km rechts neben der Trasse, 100 % markenfrei!)
    for (let rfi = 0; rfi < A.rasthofe.length; rfi++) {
      const rf = A.rasthofe[rfi];
      if (rf.sCenter < sChunk0 || rf.sCenter >= sChunk1) continue;
      const sp = vfAbSampleS(A, rf.sCenter);
      if (!sp) continue;
      // Sicheres Bodenplateau oberhalb aller Eckpunkte mit tiefer Beton-Stuetzmauer (0 Schweben, 0 Versinken!)
      let yMaxTerr = sp.zM + 0.25, yMinTerr = sp.zM;
      for (const qT of [13.5, 22.0, 32.0, 41.0]) {
        const yt = vfAbTerrainHeightAt(sp, qT);
        if (yt > yMaxTerr) yMaxTerr = yt;
        if (yt < yMinTerr) yMinTerr = yt;
      }
      const padYM = yMaxTerr + 0.18;
      const padFootM = Math.min(yMinTerr - 3.5, sp.zM - 3.5);
      const padY = padYM * sc;
      const pcx = (sp.xM + sp.rx * 27.5) * sc, pcz = (sp.yM + sp.ry * 27.5) * sc;
      vfAbBox6(propVerts, pcx, (padFootM + padYM) * 0.5 * sc, pcz, sp.fx, sp.fy, sp.rx, sp.ry, 15.5 * sc, (padYM - padFootM) * 0.5 * sc, 54.0 * sc, concreteCol, asphaltDeckCol);
      // Parkplatz-Markierungsstreifen & Begrenzungspoller
      for (let ps = -40; ps <= -18; ps += 5.5) {
        vfAbBox6(propVerts, (sp.xM + sp.rx * 18.5) * sc + sp.fx * ps * sc, padY + 0.03 * sc, (sp.yM + sp.ry * 18.5) * sc + sp.fy * ps * sc,
          sp.fx, sp.fy, sp.rx, sp.ry, 2.8 * sc, 0.03 * sc, 0.09 * sc, whiteCol);
      }

      // 1) NovaOil Freitragendes Tankstellendach (fiktiv: Petrol-Tuerkis / Weiss / warmes Sonnengelb, 0 reale Marken!)
      const novaTeal = [0.06, 0.48, 0.54], novaCream = [0.93, 0.94, 0.92], novaAmber = [0.96, 0.72, 0.10];
      const fcx = (sp.xM + sp.rx * 20.5) * sc + sp.fx * 16.0 * sc;
      const fcz = (sp.yM + sp.ry * 20.5) * sc + sp.fy * 16.0 * sc;
      // 4 schlanke Stahlsaeulen + 2 Zapf-Inseln mit je 2 Saeulen
      for (const sOff of [-6.8, 6.8]) {
        for (const qOff of [-3.4, 3.4]) {
          const sx = fcx + sp.rx * qOff * sc + sp.fx * sOff * sc;
          const sz = fcz + sp.ry * qOff * sc + sp.fy * sOff * sc;
          vfAbBox6(propVerts, sx, padY + 2.65 * sc, sz, sp.fx, sp.fy, sp.rx, sp.ry, 0.24 * sc, 2.65 * sc, 0.24 * sc, galvCol);
        }
        // Zapfinsel + 2 fiktive NovaOil-Zapfsaeulen
        const ix = fcx + sp.fx * sOff * sc, iz = fcz + sp.fy * sOff * sc;
        vfAbBox6(propVerts, ix, padY + 0.14 * sc, iz, sp.fx, sp.fy, sp.rx, sp.ry, 4.6 * sc, 0.14 * sc, 0.75 * sc, concreteTop);
        for (const qP of [-1.8, 1.8]) {
          const px = ix + sp.rx * qP * sc, pz = iz + sp.ry * qP * sc;
          vfAbBox6(propVerts, px, padY + 1.05 * sc, pz, sp.fx, sp.fy, sp.rx, sp.ry, 0.42 * sc, 0.85 * sc, 0.34 * sc, novaCream, novaTeal);
          vfAbBox6(propVerts, px, padY + 1.50 * sc, pz, sp.fx, sp.fy, sp.rx, sp.ry, 0.44 * sc, 0.16 * sc, 0.36 * sc, darkCol);
        }
      }
      // Tankdach-Blende (weiss + tuerkis + amber Zierstreifen) + warme emissive Decken-Downlights bei Daemmerung/Nacht!
      vfAbBox6(propVerts, fcx, padY + 5.65 * sc, fcz, sp.fx, sp.fy, sp.rx, sp.ry, 6.2 * sc, 0.48 * sc, 13.5 * sc, novaCream, concreteTop, whiteCol);
      vfAbBox6(propVerts, fcx, padY + 5.98 * sc, fcz, sp.fx, sp.fy, sp.rx, sp.ry, 6.32 * sc, 0.18 * sc, 13.62 * sc, novaTeal);
      vfAbBox6(propVerts, fcx, padY + 5.34 * sc, fcz, sp.fx, sp.fy, sp.rx, sp.ry, 6.30 * sc, 0.08 * sc, 13.60 * sc, novaAmber);
      for (const ls of [-8.5, -3.0, 3.0, 8.5]) {
        for (const lq of [-3.0, 3.0]) {
          vfAbBox7(flashVerts, fcx + sp.rx * lq * sc + sp.fx * ls * sc, padY + 5.15 * sc, fcz + sp.ry * lq * sc + sp.fy * ls * sc,
            sp.fx, sp.fy, sp.rx, sp.ry, 0.55 * sc, 0.04 * sc, 0.55 * sc, [1.0, 0.92, 0.72], -3);
        }
      }

      // 2) Modernes Holz-und-Glas Rasthof-Gebaeude (Omega-Rasthof)
      const timberCol = [0.56, 0.38, 0.22], timberDark = [0.40, 0.26, 0.15], roofDark = [0.22, 0.24, 0.27];
      const hcx = (sp.xM + sp.rx * 33.5) * sc - sp.fx * 10.0 * sc;
      const hcz = (sp.yM + sp.ry * 33.5) * sc - sp.fy * 10.0 * sc;
      vfAbBox6(propVerts, hcx, padY + 0.22 * sc, hcz, sp.fx, sp.fy, sp.rx, sp.ry, 6.6 * sc, 0.22 * sc, 16.5 * sc, concreteDark);
      vfAbBox6(propVerts, hcx, padY + 2.75 * sc, hcz, sp.fx, sp.fy, sp.rx, sp.ry, 6.2 * sc, 2.35 * sc, 15.8 * sc, timberCol, roofDark);
      // Vertikale Holzlamellen-Akzente + auskragendes Flachdach
      for (let ls = -14; ls <= 14; ls += 3.5) {
        vfAbBox6(propVerts, hcx + sp.fx * ls * sc, padY + 2.75 * sc, hcz + sp.fy * ls * sc, sp.fx, sp.fy, sp.rx, sp.ry, 6.32 * sc, 2.30 * sc, 0.14 * sc, timberDark);
      }
      vfAbBox6(propVerts, hcx, padY + 5.38 * sc, hcz, sp.fx, sp.fy, sp.rx, sp.ry, 7.6 * sc, 0.28 * sc, 17.4 * sc, roofDark, roofDark, timberDark);
      // Grosse verglaste Schaufensterfront Richtung Autobahn mit warmem Innenlicht bei Daemmerung/Nacht!
      for (let ws = -11.5; ws <= 11.5; ws += 4.6) {
        const wx = hcx - sp.rx * 6.28 * sc + sp.fx * ws * sc;
        const wz = hcz - sp.ry * 6.28 * sc + sp.fy * ws * sc;
        vfAbBox6(propVerts, wx, padY + 2.35 * sc, wz, sp.fx, sp.fy, sp.rx, sp.ry, 0.08 * sc, 1.55 * sc, 1.85 * sc, steelDark);
        vfAbBox7(flashVerts, wx - sp.rx * 0.09 * sc, padY + 2.35 * sc, wz - sp.ry * 0.09 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.03 * sc, 1.40 * sc, 1.70 * sc, [1.0, 0.84, 0.56], -3);
      }
      // Schlanker 12-m-Rasthof-Pylon-Totem an der Einfahrt (NovaOil Petrol + Warmes Leuchtfeld)
      const tpx = (sp.xM + sp.rx * 13.8) * sc - sp.fx * 34.0 * sc;
      const tpz = (sp.yM + sp.ry * 13.8) * sc - sp.fy * 34.0 * sc;
      vfAbBox6(propVerts, tpx, padY + 5.8 * sc, tpz, sp.fx, sp.fy, sp.rx, sp.ry, 0.85 * sc, 5.8 * sc, 0.32 * sc, novaTeal, novaTeal);
      vfAbBox7(flashVerts, tpx - sp.fx * 0.35 * sc, padY + 9.2 * sc, tpz - sp.fy * 0.35 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.68 * sc, 1.45 * sc, 0.04 * sc, [1.0, 0.86, 0.36], -3);
    }

    // 5e. Deutsche Windkraftanlagen auf fernen Huegelkaemmen (konischer Mast + Gondel + rotierender 3-Blatt-Rotor + rotes Hindernisfeuer!)
    if (cid > 0 && (cid % 3 === 1 || cid % 5 === 0)) {
      const nTurb = (cid % 6 === 1) ? 2 : 1;
      for (let ti = 0; ti < nTurb; ti++) {
        const pT = A.pts[Math.min(A.pts.length - 1, i0 + 8 + ti * 14)];
        const sideT = ((cid + ti) & 1) === 0 ? 1 : -1;
        const distT = 76 + rng() * 68;
        const qT = sideT > 0 ? (8.6 + (pT.exW || 0) + distT) : (-26.8 - distT);
        const wxM = pT.xM + pT.rx * qT, wyM = pT.yM + pT.ry * qT;
        const wzM = vfAbTerrainHeightAt(pT, qT);
        const mastH = (54 + rng() * 18) * sc;
        const rotorR = (21 + rng() * 7);
        const wx = wxM * sc, wz = wyM * sc, wy = wzM * sc;
        const wtWhite = [0.90, 0.91, 0.92], wtBase = [0.80, 0.82, 0.84];
        // Oktogonales Betonfundament (tief im Hang verankert!) + konischer 12-Segment-Stahlmast
        vfAbCyl6(propVerts, wx, wy - 0.8 * sc, wz, 0, 1, 0, 3.8 * sc, 3.1 * sc, 1.8 * sc, 8, concreteCol, concreteTop);
        vfAbCyl6(propVerts, wx, wy + mastH * 0.5, wz, 0, 1, 0, 2.05 * sc, 1.05 * sc, mastH * 0.5, 12, wtWhite, wtBase);
        // Rotes Luftfahrt-Warnband in Mastmitte
        vfAbCyl6(propVerts, wx, wy + mastH * 0.56, wz, 0, 1, 0, 1.56 * sc, 1.50 * sc, 1.45 * sc, 12, redCol, redCol);
        // Aerodynamische Gondel (Nacelle), ausgerichtet gegen Windrichtung
        const yawW = 0.65 + (rng() - 0.5) * 0.35;
        const wFx = Math.sin(yawW), wFz = -Math.cos(yawW);
        const wRx = Math.cos(yawW), wRz = Math.sin(yawW);
        const hubY = wy + mastH + 1.1 * sc;
        vfAbBox6(propVerts, wx - wFx * 1.4 * sc, hubY, wz - wFz * 1.4 * sc, wFx, wFz, wRx, wRz, 1.55 * sc, 1.45 * sc, 3.6 * sc, wtWhite, whiteCol);
        // Blinkendes rotes Luftfahrt-Hindernisfeuer auf der Gondel (Phase -2 -> 0.8 Hz)
        vfAbBox7(flashVerts, wx - wFx * 3.8 * sc, hubY + 1.85 * sc, wz - wFz * 3.8 * sc, wFx, wFz, wRx, wRz, 0.34 * sc, 0.34 * sc, 0.34 * sc, [1.0, 0.08, 0.06], -2);
        const hubX = wx + wFx * 2.45 * sc, hubZ = wz + wFz * 2.45 * sc;
        if (hubY + rotorR * sc > maxY) maxY = hubY + rotorR * sc;
        turbines.push({
          hubX, hubY, hubZ,
          fx: wFx, fz: wFz, rx: wRx, rz: wRz,
          radius: rotorR,
          phase: rng() * Math.PI * 2,
          speed: 0.62 + rng() * 0.34,
        });
      }
    }

    // 6. Photorealistische Ultra-Baeume + Boeschungs-Straucher bis 155 m auf die Huegel + 3D-Fallback-Baeume ohne Ultra-Natur!
    const u3NaturOk = typeof vfU3NaturDa === 'function' && vfU3NaturDa();
    const treeStep = (typeof vfU3IstIgpu === 'function' && vfU3IstIgpu(gl)) ? 3 : 2;
    const isNearRasthof = (sTest, side) => {
      if (side <= 0) return false;
      for (let rfi = 0; rfi < A.rasthofe.length; rfi++) {
        if (Math.abs(A.rasthofe[rfi].sCenter - sTest) < 72) return true;
      }
      return false;
    };

    for (let i = i0; i < i1; i += treeStep) {
      const p = A.pts[i];
      const brNear = vfAbBrueckeNah(A, p.s, 14);
      for (const side of [-1, 1]) {
        if (brNear) continue;
        const rfNear = isNearRasthof(p.s, side);
        // Boeschungs-Straucher entlang des Autobahnrandes (4.5..14 m)
        if (!rfNear && u3NaturOk && typeof vfU3RallyeBusch === 'function' && rng() < 0.62) {
          const bDist = 4.6 + rng() * 9.5;
          const qB = side > 0 ? (8.8 + (p.exW || 0) + bDist) : (-27.0 - bDist);
          const bxM = p.xM + p.rx * qB, byM = p.yM + p.ry * qB;
          const bzM = vfAbTerrainHeightAt(p, qB);
          vfU3RallyeBusch(baeume, bxM * sc, bzM * sc, byM * sc, 0, rng);
        }
        // Nahe & tiefe Mittelgebirgs-Baeume bis 155 m den Hang hinauf!
        const count = u3NaturOk ? (rng() < 0.68 ? 3 : 2) : (rng() < 0.45 ? 2 : 1);
        for (let k = 0; k < count; k++) {
          const farLayer = (k === count - 1 && count >= 2);
          const dist = farLayer ? (48.0 + rng() * 107.0) : (10.5 + rng() * 39.0);
          if (rfNear && dist < 44.0) continue;
          const qT = side > 0 ? (8.8 + (p.exW || 0) + dist) : (-26.8 - dist);
          const wxM = p.xM + p.rx * qT, wyM = p.yM + p.ry * qT;
          const wzM = vfAbTerrainHeightAt(p, qT);
          const nadel = rng() < 0.54;
          const h = (8.0 + rng() * 10.5) * sc;
          if (u3NaturOk && typeof vfU3RallyeBaum === 'function') {
            // Basis angehoben von (wzM - 1.95)*sc -> (wzM - 0.15)*sc (keine versunkenen Staemme mehr!)
            vfU3RallyeBaum(baeume, wxM * sc, (wzM - 0.15) * sc, wyM * sc, h, nadel, 0, dist * sc, rng, null);
          } else if (!u3NaturOk) {
            vfAbFallbackTree6(propVerts, wxM * sc, (wzM - 0.15) * sc, wyM * sc, h, nadel, rng);
          }
        }
      }
    }

    if (baeume.length && typeof vfU3BaumLicht === 'function') {
      vfU3BaumLicht(baeume);
    }
    for (let bi = 0; bi < baeume.length; bi++) {
      if (!baeume[bi].li) baeume[bi].li = [1, 1, 1, 0];
    }

    const mkBuf = (arr) => {
      if (!arr.length) return null;
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return b;
    };

    return {
      cid,
      zink,
      hasU3Trees: u3NaturOk,
      b: [minX, minY - 12 * sc, minZ, maxX, Math.max(maxY, minY) + 32 * sc, maxZ],
      tBuf: mkBuf(tVerts), tN: (tVerts.length / VF_AB_TERR_STRIDE) | 0,
      pBuf: mkBuf(propVerts), pN: (propVerts.length / 6) | 0,
      fBuf: mkBuf(flashVerts), fN: (flashVerts.length / 7) | 0,
      signs,
      baeume,
      turbines,
    };
  }

  function vfAbChunkFrei(gl, ch) {
    if (!ch || !gl) return;
    if (ch.tBuf) gl.deleteBuffer(ch.tBuf);
    if (ch.pBuf) gl.deleteBuffer(ch.pBuf);
    if (ch.fBuf) gl.deleteBuffer(ch.fBuf);
    if (ch.signs) ch.signs.forEach((s) => { if (s.buf) gl.deleteBuffer(s.buf); });
  }

  // Sammelt nahe Multiplayer-Peer-Positionen entlang der A 7
  function vfAbSammleMpPeers(A) {
    const out = [];
    const sc = VF_AB_MASSSTAB;
    const addSrc = (src) => {
      if (!src || typeof src !== 'object') return;
      const keys = Object.keys(src);
      for (let i = 0; i < keys.length; i++) {
        const g = src[keys[i]];
        if (!g) continue;
        let pos = null;
        if (typeof imGeistLage === 'function' && g.anz !== undefined) {
          try { pos = imGeistLage(g, g.anz); } catch (e) { pos = null; }
        }
        if (!pos && g.o) pos = g.o;
        if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) continue;
        const proj = vfAbProj(A, pos.x, pos.y, A.idx, false);
        if (!proj) continue;
        if (Math.abs(proj.s - A.s) > 1200) continue;
        const aglM = Number.isFinite(pos.z)
          ? (pos.z - vfAbTerrainHeightAt({ xM: proj.pxM, yM: proj.pyM, zM: proj.pzM, rx: proj.rx, ry: proj.ry, bank: proj.bank, exW: proj.exW }, proj.qM) * sc) / sc
          : 0;
        out.push({ s: proj.s, q: proj.qM, aglM });
      }
    };
    if (typeof im !== 'undefined' && im && im.an && im.geister) addSrc(im.geister);
    if (typeof mp !== 'undefined' && mp && mp.an && typeof mg !== 'undefined' && mg && mg.geister) addSrc(mg.geister);
    return out;
  }

  function vfAbWantedChunkIds(A, extraSList, airborneOpt) {
    const chunkLenM = VF_AB_CHUNK_N * VF_AB_DS;
    const isAir = airborneOpt !== undefined
      ? !!airborneOpt
      : !!(A.isAirborne || (typeof VF !== 'undefined' && VF && VF.hubschrauber));
    const vor = isAir ? VF_AB_CHUNKS_VOR_LUFT : VF_AB_CHUNKS_VOR;
    const hinten = isAir ? VF_AB_CHUNKS_HINTEN_LUFT : VF_AB_CHUNKS_HINTEN;

    const sActors = [Math.max(0, Number.isFinite(A.s) ? A.s : 0)];
    if (A.p2Active && Number.isFinite(A.p2S)) sActors.push(Math.max(0, A.p2S));
    if (Array.isArray(extraSList)) {
      for (let i = 0; i < extraSList.length; i++) {
        const sv = extraSList[i];
        if (Number.isFinite(sv) && sv >= 0) sActors.push(sv);
      }
    }

    const wanted = new Set();
    let maxCid = 0;
    for (let i = 0; i < sActors.length; i++) {
      const cidCur = Math.floor(sActors[i] / chunkLenM);
      const lo = Math.max(0, cidCur - hinten);
      const hi = cidCur + vor;
      if (hi > maxCid) maxCid = hi;
      for (let cid = lo; cid <= hi; cid++) wanted.add(cid);
    }
    return { wanted, maxCid };
  }

  function vfAbChunksAktualisieren(A, gl, extraSList) {
    const peers = vfAbSammleMpPeers(A);
    const combined = Array.isArray(extraSList) ? extraSList.slice() : [];
    for (let i = 0; i < peers.length; i++) {
      if (Math.abs(peers[i].s - A.s) <= 950) combined.push(peers[i].s);
    }
    const { wanted, maxCid } = vfAbWantedChunkIds(A, combined.length ? combined : null);

    // Far-LOD-Band (+5..+11) fuer weiten Horizont bis ~1.760 m
    const farWanted = new Set();
    for (let fCid = maxCid + 1; fCid <= maxCid + VF_AB_FAR_LOD_COUNT; fCid++) {
      if (!wanted.has(fCid)) farWanted.add(fCid);
    }

    const needS = (maxCid + VF_AB_FAR_LOD_COUNT + 2) * VF_AB_CHUNK_N * VF_AB_DS;
    if (needS > A.sNext) vfAbVorausBauen(A, needS);

    let changed = false;
    A.chunks.forEach((ch, cid) => {
      if (!wanted.has(cid)) {
        if (gl) vfAbChunkFrei(gl, ch);
        A.chunks.delete(cid);
        changed = true;
      }
    });
    if (gl) {
      wanted.forEach((cid) => {
        if (!A.chunks.has(cid)) {
          A.chunks.set(cid, vfAbChunkBauen(A, gl, cid));
          changed = true;
        }
      });
    }

    if (!A.farChunks) A.farChunks = new Map();
    A.farChunks.forEach((fc, cid) => {
      if (!farWanted.has(cid)) {
        if (gl && fc && fc.tBuf) gl.deleteBuffer(fc.tBuf);
        A.farChunks.delete(cid);
      }
    });
    if (gl) {
      farWanted.forEach((cid) => {
        if (!A.farChunks.has(cid)) {
          A.farChunks.set(cid, vfAbFarChunkBauen(A, gl, cid));
        }
      });
    }

    if (changed) A.u3Stand++;
    return wanted;
  }

  // ---- Authentische deutsche Autobahn-Verkehrssimulation (Rechtsfahrgebot, Blinker, Reissverschluss, Staus) ----
  function vfAbTrafficDensity(A) {
    const w1 = Math.sin(A.s * 0.00145 + A.trafficPhase);
    const w2 = Math.cos(A.s * 0.00068 - A.trafficPhase * 0.6 + A.timeS * 0.022);
    const d = vfAbClamp(0.55 + 0.30 * w1 + 0.14 * w2, 0.22, 0.96);
    A.densityNow = d;
    let inStau = d > 0.86;
    let nearestDist = Infinity;
    if (A.staus) {
      for (let i = 0; i < A.staus.length; i++) {
        const st = A.staus[i];
        if (A.s >= st.s0 - 120 && A.s <= st.s1) { inStau = true; nearestDist = Math.max(0, st.s0 - A.s); break; }
        const dist = st.s0 - A.s;
        if (dist > 0 && dist < nearestDist) nearestDist = dist;
      }
    }
    A.stauActive = inStau;
    A.stauDistM = nearestDist;
    A.densityLabel = inStau ? 'Stau' : (d < 0.38 ? 'Wenig' : d < 0.68 ? 'Mittel' : 'Sehr viel');
    return d;
  }

  function vfAbPickForwardLane(rng, bau) {
    const r = rng();
    let laneIdx = r < 0.67 ? 2 : (r < 0.93 ? 1 : 0);
    if (bau) {
      if (bau.side > 0 && laneIdx === 2) laneIdx = rng() < 0.82 ? 1 : 0;
      else if (bau.side < 0 && laneIdx === 0) laneIdx = rng() < 0.68 ? 2 : 1;
    }
    return laneIdx;
  }

  function vfAbPickOncomingLane(rng) {
    const r = rng();
    return r < 0.56 ? 2 : (r < 0.89 ? 1 : 0);
  }

  function vfAbSpawnVehicle(A, dir, laneIdx, sM) {
    const klassen = typeof VF_VERKEHR_KLASSEN !== 'undefined' ? VF_VERKEHR_KLASSEN : null;
    const lacke = typeof VF_VERKEHR_LACKE !== 'undefined' ? VF_VERKEHR_LACKE : null;
    const klLacke = typeof VF_VERKEHR_KLASSEN_LACKE !== 'undefined' ? VF_VERKEHR_KLASSEN_LACKE : null;
    if (!klassen || !lacke) return null;

    const rng = A.trafficRng || A.rng;
    const r = rng();
    let kind;
    let baseKmh;

    if (dir > 0) {
      if (laneIdx === 2) {
        if (r < 0.28) {
          kind = 4;
          baseKmh = 82 + rng() * 11;
        } else if (r < 0.56) {
          kind = 3;
          baseKmh = 85 + rng() * 10;
        } else if (r < 0.80) {
          kind = 0;
          baseKmh = 98 + rng() * 20;
        } else {
          kind = rng() < 0.55 ? 5 : 1;
          baseKmh = 102 + rng() * 20;
        }
      } else if (laneIdx === 1) {
        if (r < 0.44) kind = 1;
        else if (r < 0.76) kind = 5;
        else if (r < 0.92) kind = 0;
        else kind = 2;
        baseKmh = 132 + rng() * 36;
      } else {
        if (r < 0.62) kind = 2;
        else if (r < 0.88) kind = 1;
        else kind = 5;
        baseKmh = 195 + rng() * 60;
      }
    } else {
      if (laneIdx === 2) {
        kind = r < 0.25 ? 4 : r < 0.52 ? 3 : r < 0.80 ? 0 : 5;
        baseKmh = (kind === 4 || kind === 3) ? (84 + rng() * 12) : (100 + rng() * 20);
      } else if (laneIdx === 1) {
        kind = r < 0.45 ? 1 : r < 0.78 ? 5 : 0;
        baseKmh = 130 + rng() * 34;
      } else {
        kind = r < 0.65 ? 2 : 1;
        baseKmh = 185 + rng() * 55;
      }
    }

    const cls = klassen[kind];
    const pal = (klLacke && klLacke[kind]) || [0, 1, 2, 3];
    const paintDef = lacke[pal[Math.floor(rng() * pal.length)] % lacke.length];

    const vDes = vfAbClamp(baseKmh / 3.6, 22.0, 72.5);
    const qLane = dir > 0 ? VF_AB_LANES[laneIdx] : VF_AB_ONCOMING_LANES[laneIdx];
    const sp = vfAbSampleS(A, sM);
    if (!sp) return null;

    const slot = {
      kind,
      lengthM: cls.lengthM,
      widthM: cls.widthM,
      heightM: cls.heightM,
      halfL: cls.lengthM * 0.5,
      halfW: cls.widthM * 0.5,
      wheelR: cls.wheelR,
      paint: paintDef.c,
      accent: paintDef.a,
    };

    const stauHere = dir > 0 ? vfAbStauBei(A, sM) : null;
    const vInit = stauHere ? Math.min(vDes, stauHere.baseMs + rng() * 2.5) : vDes * (0.90 + rng() * 0.10);

    return {
      id: A.trafficIdSeq++,
      dir,
      laneIdx,
      spawnLane: laneIdx,
      targetLane: laneIdx,
      pendingLane: laneIdx,
      preferredLane: (kind === 4 || kind === 3) ? 2 : (laneIdx === 0 ? 1 : 2),
      isHeavy: kind === 4 || kind === 3,
      s: sM,
      q: qLane,
      qVel: 0,
      v: vInit,
      vDes,
      laneChangeCd: 2.2 + rng() * 4.5,
      passedByPlayer: sM < A.s,
      slot,
      // Richtungsblinker & Warnblinker (Hooks fuer 60d9-verkehr.js: blinkerDir -1=R, +1=L, 0=Aus; haz 2=Warnblinker!)
      blinkerDir: 0,
      blinkerT: 0,
      haz: 0,
      hazT: 0,
      isStauTail: false,
      // Felder fuer vfVerkehrMalen (60d9-verkehr.js):
      xM: sp.xM + sp.rx * qLane,
      yM: vfAbTerrainHeightAt(sp, qLane),
      zM: sp.yM + sp.ry * qLane,
      fx: sp.fx * dir,
      fy: Math.sin(sp.pitch) * dir,
      fz: sp.fy * dir,
      nx: 0, ny: 1, nz: 0,
      wheelAngle: rng() * 6.28,
      brakeLight: 0,
      fade: 0.05,
      fadePhase: 0,
      crashT: 0,
      shoved: false,
      shoveVx: 0,
      shoveVz: 0,
    };
  }

  // Start-Verkehr ab s = 110..560 m (genuegend Anfahrraum vor dem Standstreifen-Start bei s = 22 m!)
  function vfAbPopulateInitialTraffic(A) {
    const rng = A.trafficRng || A.rng;
    A.traffic = [];
    const lastSByLane = { '1:0': -999, '1:1': -999, '1:2': -999, '-1:0': -999, '-1:1': -999, '-1:2': -999 };
    let leftSpawned = 0;

    for (let sP = 110; sP <= 560; sP += 24) {
      const sJit = sP + (rng() - 0.5) * 10;
      const bau = vfAbBaustelleBei(A, sJit) || vfAbBaustelleBei(A, sJit + 140);
      let laneIdx = vfAbPickForwardLane(rng, bau);
      if (leftSpawned === 0 && sP >= 180 && sP <= 260 && !(bau && bau.side < 0)) {
        laneIdx = 0;
      }
      const key = '1:' + laneIdx;
      const minSp = laneIdx === 2 ? 32 : (laneIdx === 1 ? 52 : 110);
      if (sJit - lastSByLane[key] < minSp) {
        if (laneIdx !== 2 && !(bau && bau.side > 0) && (sJit - lastSByLane['1:2'] >= 32)) {
          laneIdx = 2;
        } else {
          continue;
        }
      }
      const c = vfAbSpawnVehicle(A, 1, laneIdx, sJit);
      if (c) {
        c.fade = 1.0;
        A.traffic.push(c);
        lastSByLane['1:' + laneIdx] = sJit;
        if (laneIdx === 0) leftSpawned++;
      }
    }

    let sOnc = 115 + rng() * 35;
    let oncN = 0;
    while (sOnc < 545 && oncN < 4) {
      const laneIdx = vfAbPickOncomingLane(rng);
      const c = vfAbSpawnVehicle(A, -1, laneIdx, sOnc);
      if (c) {
        c.fade = 1.0;
        A.traffic.push(c);
        oncN++;
      }
      sOnc += 115 + rng() * 55;
    }
  }

  // OBB-Kollisionspruefung fuer beliebigen Spieler (P1 oder Splitscreen P2); wird in der Luft > 3.2 m uebersprungen!
  function vfAbTrafficCollidePlayer(A, playerX, playerY, playerVxM, playerVzM, st, nr, aglM) {
    if (Number.isFinite(aglM) && aglM > 3.2) return false;
    const sc = VF_AB_MASSSTAB;
    const pxM = playerX / sc, pzM = playerY / sc;
    let hitAny = false;

    for (let i = 0; i < A.traffic.length; i++) {
      const c = A.traffic[i];
      if (c.dir <= 0 || c.fade <= 0.4) continue;
      const dx = pxM - c.xM, dz = pzM - c.zM;
      const d2 = dx * dx + dz * dz;
      const maxR = c.slot.halfL + 3.2;
      if (d2 >= maxR * maxR) continue;
      const lx = -c.fz, lz = c.fx;
      const locF = dx * c.fx + dz * c.fz;
      const locL = dx * lx + dz * lz;
      const extL = c.slot.halfL + 2.05;
      const extW = c.slot.halfW + 0.92;
      const penF = extL - Math.abs(locF);
      const penW = extW - Math.abs(locL);
      if (penF > 0 && penW > 0) {
        hitAny = true;
        let nxW, nzW, pen;
        if (penW < penF) {
          const sgn = locL >= 0 ? 1 : -1;
          nxW = lx * sgn; nzW = lz * sgn; pen = penW;
        } else {
          const sgn = locF >= 0 ? 1 : -1;
          nxW = c.fx * sgn; nzW = c.fz * sgn; pen = penF;
        }
        VF.x += nxW * (pen + 0.08) * sc;
        VF.y += nzW * (pen + 0.08) * sc;
        const relV = Math.hypot(playerVxM - c.fx * c.v, playerVzM - c.fz * c.v);
        const dmp = Math.max(0.45, 1.0 - Math.min(0.48, relV / 34));
        if (st) st.speedKmh *= dmp;
        if (VF.lp) VF.lp.vx *= dmp;
        if (VF.moto) VF.moto.vx *= dmp;
        if (VF.dp && typeof vfDriftExtern === 'function') vfDriftExtern(dmp, 0, 0);
        c.crashT = 4.2;
        c.brakeLight = 1.0;
        c.haz = 2;
        c.hazT = 4.2;
        const nowT = typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : Date.now();
        if (relV > 3.0 && (VF.verkStossSeit === undefined || nowT - VF.verkStossSeit > 260)) {
          VF.verkStossSeit = nowT;
          if (typeof padRumble === 'function') padRumble(Math.min(0.85, relV / 20), Math.min(0.7, relV / 24), 130, 'stoss', nr);
          if (typeof vfUltraFunken === 'function') vfUltraFunken(VF.x, VF.y, 12, Math.min(1, relV / 18));
        }
      }
    }
    return hitAny;
  }

  function vfAbTrafficStep(A, dt, playerX, playerY, playerVxM, playerVzM, st, nr, aglM, playerVAlongM) {
    const rng = A.trafficRng || A.rng;
    const dens = vfAbTrafficDensity(A);
    const isPerf = typeof vfGrafik === 'function' && vfGrafik() === 'perf';
    const maxSame = Math.min(46, Math.round((isPerf ? 11 : 16) + dens * (isPerf ? 18 : 30)));
    const maxOnc = isPerf ? 4 : Math.round(4 + dens * 3);

    const dualBubble = !!(A.p2Active && Math.abs(A.s - A.p2S) > 450);
    const refMinS = A.p2Active ? Math.min(A.s, A.p2S) : A.s;
    const refMaxS = A.p2Active ? Math.max(A.s, A.p2S) : A.s;
    const minS = Math.max(2, refMinS - 190);
    const maxS = refMaxS + 560;

    const inAnyBubble = (sVal) => {
      if (sVal < 2) return false;
      if (!dualBubble) return sVal >= minS - 35 && sVal <= maxS + 45;
      const in1 = sVal >= Math.max(2, A.s - 220) && sVal <= A.s + 580;
      const in2 = sVal >= Math.max(2, A.p2S - 220) && sVal <= A.p2S + 580;
      return in1 || in2;
    };

    // 1. Fahrzeuge ausserhalb der aktiven Blase(n) entfernen
    let sameCount = 0, oncCount = 0;
    for (let i = A.traffic.length - 1; i >= 0; i--) {
      const c = A.traffic[i];
      if (!inAnyBubble(c.s)) {
        A.traffic.splice(i, 1);
      } else {
        if (c.dir > 0) sameCount++; else oncCount++;
      }
    }

    // Aktive Boden-Akteure (mit vorzeichenbehafteter Laengsgeschwindigkeit vAlong -> Falschfahrer werden erkannt & gebremst!)
    const groundActors = [];
    const p1Air = Number.isFinite(aglM) && aglM > 3.2;
    let p1V = Number.isFinite(playerVAlongM) ? playerVAlongM : Math.hypot(playerVxM || 0, playerVzM || 0);
    if (!p1Air) groundActors.push({ s: A.s, q: A.lastQ, v: p1V });
    if (A.p2Active && !(typeof VF !== 'undefined' && VF && VF.hubschrauber)) {
      groundActors.push({ s: A.p2S, q: A.p2Q, v: Number.isFinite(A.p2V) ? A.p2V : 0 });
    }
    const mpPeers = vfAbSammleMpPeers(A);
    for (let i = 0; i < mpPeers.length; i++) {
      if (mpPeers[i].aglM <= 3.2) groundActors.push({ s: mpPeers[i].s, q: mpPeers[i].q, v: 32 });
    }

    // 2. Neue Fahrzeuge nach deutschem Rechtsfahrgebot (inkl. Dual-Bubble-Spawn fuer Splitscreen P2!)
    const minGapRight = 22 + (1.0 - dens) * 34;
    const minGapMid = 34 + (1.0 - dens) * 48;
    const minGapLeft = 75 + (1.0 - dens) * 70;
    const minOncGap = 95 + (1.0 - dens) * 60;

    const isSlotFree = (dir, laneIdx, sTest) => {
      for (let k = 0; k < groundActors.length; k++) {
        if (Math.abs(sTest - groundActors[k].s) < 62) return false;
      }
      const gap = dir < 0 ? minOncGap : (laneIdx === 2 ? minGapRight : (laneIdx === 1 ? minGapMid : minGapLeft));
      for (let i = 0; i < A.traffic.length; i++) {
        const o = A.traffic[i];
        if (o.dir === dir && (o.laneIdx === laneIdx || o.targetLane === laneIdx || o.pendingLane === laneIdx) && Math.abs(o.s - sTest) < gap) return false;
      }
      return true;
    };

    for (let tries = 0; tries < 8 && sameCount < maxSame; tries++) {
      const anchorS = (dualBubble && (tries & 1) === 1) ? A.p2S : A.s;
      const bauPeek = vfAbBaustelleBei(A, anchorS + 380);
      const laneIdx = vfAbPickForwardLane(rng, bauPeek);
      const behindProb = laneIdx === 0 ? 0.45 : (laneIdx === 1 ? 0.20 : 0.10);
      const canBehind = anchorS > 175 && rng() < behindProb;
      const sSpawn = canBehind
        ? Math.max(18, anchorS - 85 - rng() * 75)
        : ((dualBubble ? anchorS : refMaxS) + 260 + rng() * 270);
      // Niemals in Baustellen-Betonwaenden oder -Taper spawnen!
      const bauAt = vfAbBaustelleBei(A, sSpawn) || vfAbBaustelleBei(A, sSpawn + 140);
      if (bauAt && ((bauAt.side > 0 && laneIdx === 2) || (bauAt.side < 0 && laneIdx === 0))) continue;
      if (!isSlotFree(1, laneIdx, sSpawn)) continue;
      const car = vfAbSpawnVehicle(A, 1, laneIdx, sSpawn);
      if (car) { A.traffic.push(car); sameCount++; }
    }

    for (let tries = 0; tries < 3 && oncCount < maxOnc; tries++) {
      const anchorS = (dualBubble && (tries & 1) === 1) ? A.p2S : refMaxS;
      const laneIdx = vfAbPickOncomingLane(rng);
      const sSpawn = anchorS + 290 + rng() * 250;
      if (!isSlotFree(-1, laneIdx, sSpawn)) continue;
      const car = vfAbSpawnVehicle(A, -1, laneIdx, sSpawn);
      if (car) { A.traffic.push(car); oncCount++; }
    }

    const isLaneClear = (car, candLane, aheadNeed, behindNeed) => {
      const qCand = VF_AB_LANES[candLane];
      for (let j = 0; j < A.traffic.length; j++) {
        const o = A.traffic[j];
        if (o === car || o.dir !== 1) continue;
        if (Math.abs(o.q - qCand) < 2.55 || o.targetLane === candLane || o.pendingLane === candLane) {
          const ds = o.s - car.s;
          if (ds >= -behindNeed && ds <= aheadNeed) return false;
          if (ds < 0 && ds > -115 && (o.v - car.v) > 5.0) return false;
        }
      }
      for (let k = 0; k < groundActors.length; k++) {
        const ga = groundActors[k];
        if (Math.abs(ga.q - qCand) < 2.65) {
          const ds = ga.s - car.s;
          if (ds >= -(behindNeed + 20) && ds <= (aheadNeed + 15)) return false;
          if (ds < 0 && ds > -120 && (ga.v - car.v) > 5.0) return false;
        }
      }
      return true;
    };

    // 3. IDM-Abstandsregelung, Stau, Blinker-Vorankuendigung, Baustellen-Reissverschluss & Positionsupdate
    for (let i = 0; i < A.traffic.length; i++) {
      const c = A.traffic[i];
      c.fade = Math.min(1, c.fade + dt * 2.4);
      // Nur sanft ausblenden am fernen Horizont oder wirklich HINTER dem Spieler (Gegenverkehr verpufft nicht mehr 15 m vor dem Start!)
      if (!dualBubble) {
        if (c.s > maxS - 55) c.fade = Math.min(c.fade, vfAbClamp((maxS - c.s) / 55, 0, 1));
        if (c.s < minS + 32 && c.s < refMinS - 25) c.fade = Math.min(c.fade, vfAbClamp((c.s - minS) / 32, 0, 1));
      } else {
        const d1 = Math.abs(c.s - A.s), d2 = Math.abs(c.s - A.p2S);
        const dNear = Math.min(d1, d2);
        if (dNear > 495) c.fade = Math.min(c.fade, vfAbClamp((550 - dNear) / 55, 0, 1));
      }
      if (c.crashT > 0) c.crashT = Math.max(0, c.crashT - dt);
      if (c.hazT > 0) c.hazT = Math.max(0, c.hazT - dt);

      let vTarget = c.vDes;
      if (c.dir > 0) {
        c.isStauTail = false;

        // A) Dynamische oder deterministische Stau-Zonen (0..25 km/h Stop-and-Go!)
        const stauZone = vfAbStauBei(A, c.s);
        const stauAhead = stauZone || vfAbStauBei(A, c.s + 220);
        if (stauZone) {
          const wave = Math.max(0.0, stauZone.baseMs + 3.2 * Math.sin(A.timeS * 0.45 + c.s * 0.032 + c.laneIdx * 0.7));
          vTarget = Math.min(vTarget, wave);
        } else if (dens > 0.84) {
          const dynWave = Math.max(0.0, (1.0 - (dens - 0.84) / 0.12) * 14.0 + 3.8 * Math.sin(A.timeS * 0.50 + c.s * 0.028));
          vTarget = Math.min(vTarget, dynWave);
        } else if (dens > 0.74) {
          vTarget *= (1.0 - (dens - 0.74) * 0.65);
        }

        // B) Baustelle voraus (380 m Vorlauf fuer rechtzeitiges Blinken & Reissverschluss-Einfaedeln!)
        const bauFar = vfAbBaustelleBei(A, c.s + 380) || vfAbBaustelleBei(A, c.s);
        const bauNear = vfAbBaustelleBei(A, c.s + 175) || vfAbBaustelleBei(A, c.s);
        let blockedAtMerge = false;
        if (bauFar) {
          const closingLane = bauFar.side > 0 ? 2 : 0;
          if (bauNear) vTarget = Math.min(vTarget, 22.8);
          if (c.laneIdx === closingLane || c.targetLane === closingLane) {
            // Fruehzeitig blinken ab b.s0 - 380 m!
            if (c.s >= bauFar.s0 - 380) {
              c.pendingLane = 1;
              c.blinkerDir = bauFar.side > 0 ? 1 : -1;
              if (isLaneClear(c, 1, 22, 18)) {
                c.targetLane = 1;
                c.laneChangeCd = 3.5;
              } else if (c.s > bauFar.s0 - 150) {
                // Kein freier Platz -> sanft vor b.s0 - 20 m abbremsen statt in die Betonwand zu fahren!
                blockedAtMerge = true;
                const remM = Math.max(0, (bauFar.s0 - 22) - c.s);
                vTarget = Math.min(vTarget, remM * 0.28);
              }
            }
          }
        }

        // C) Nach Unfall (crashT > 0): Abbremsen bis zum Stillstand mit Warnblinker statt auf 200 km/h zu beschleunigen!
        if (c.crashT > 0) {
          vTarget = 0;
          c.hazT = Math.max(c.hazT, c.crashT);
        }

        // D) IDM-Vorausfahrzeug (prueft sowohl aktuelle Spur c.q als auch Zielspur targetLane + Ueberlappung ds <= 0!)
        let leadGap = 200, leadV = vTarget;
        let rearFastApproaching = false;
        const qTargetCheck = VF_AB_LANES[c.targetLane];
        for (let j = 0; j < A.traffic.length; j++) {
          if (i === j) continue;
          const o = A.traffic[j];
          if (o.dir !== 1) continue;
          const sameCur = Math.abs(o.q - c.q) < 2.35;
          const sameTgt = (c.targetLane !== c.laneIdx) && (Math.abs(o.q - qTargetCheck) < 2.35 || o.targetLane === c.targetLane);
          // Reissverschluss-Entgegenkommen: Spur 1 laesst blinkenden Baustellen-Einfaedler knapp voraus ein!
          const zipperYield = !!(bauFar && c.laneIdx === 1 && c.s >= bauFar.s0 - 280 && c.s <= bauFar.s0 + 15
            && o.pendingLane === 1 && o.laneIdx !== 1 && o.s > c.s + 2.0 && o.s - c.s < 30.0);
          if (!sameCur && !sameTgt && !zipperYield) continue;
          const ds = o.s - c.s - (o.slot.halfL + c.slot.halfL);
          if (o.s > c.s) {
            const effGap = ds <= 0 ? 0.5 : ds;
            if (effGap < leadGap) { leadGap = effGap; leadV = o.v; }
          }
          if (sameCur) {
            const dsBack = c.s - o.s - (o.slot.halfL + c.slot.halfL);
            if (dsBack > 0 && dsBack < 95 && (o.v - c.v) > 4.2) rearFastApproaching = true;
          }
        }
        for (let k = 0; k < groundActors.length; k++) {
          const ga = groundActors[k];
          if (Math.abs(ga.q - c.q) < 2.30 || (c.targetLane !== c.laneIdx && Math.abs(ga.q - qTargetCheck) < 2.30)) {
            const dsP = ga.s - c.s - (2.3 + c.slot.halfL);
            if (ga.s > c.s) {
              const effGap = dsP <= 0 ? 0.5 : dsP;
              if (effGap < leadGap) { leadGap = effGap; leadV = ga.v; }
            }
            const dsBackP = c.s - ga.s - (2.3 + c.slot.halfL);
            if (dsBackP > 0 && dsBackP < 105 && (ga.v - c.v) > 4.2) rearFastApproaching = true;
          }
        }

        const safeGap = 6.5 + c.v * 1.08;
        let acc;
        if (vTarget <= 0.25) {
          acc = c.v > 0.2 ? -5.8 : 0.0;
        } else {
          acc = 2.0 * (1.0 - Math.pow(c.v / Math.max(2.0, vTarget), 4));
        }
        if (leadGap < safeGap * 2.2) {
          const dv = c.v - leadV;
          const sStar = safeGap + Math.max(0, c.v * 0.85 + (c.v * dv) / 6.2);
          acc -= 3.0 * Math.pow(sStar / Math.max(1.2, leadGap), 2);
        }
        acc = vfAbClamp(acc, -8.2, 2.6);
        // Untergrenze 0.0 m/s -> echtes Anhalten im Stau & nach Unfaellen!
        c.v = vfAbClamp(c.v + acc * dt, 0.0, 74.0);
        c.brakeLight = (acc < -1.20 || (c.v < 0.8 && (stauZone || c.crashT > 0)))
          ? vfAbClamp(Math.max(-acc / 4.2, c.v < 0.8 ? 0.85 : 0.25), 0.25, 1.0)
          : Math.max(0, c.brakeLight - dt * 3.5);

        // Stauende-Warnblinker (haz = 2): beim harten Abbremsen aufs Stauende!
        if ((stauAhead && acc < -2.4 && c.v > 5.0) || (leadV < 8.5 && leadGap < 68 && acc < -2.5) || (dens > 0.84 && acc < -2.6 && c.v < 16.0)) {
          c.isStauTail = true;
          c.hazT = Math.max(c.hazT, 4.0);
        }
        c.haz = (c.crashT > 0 || c.hazT > 0) ? 2 : 0;

        // E) Blinker-Vorankuendigung (0.9..1.2 s) vor regulaerem Spurwechsel + Rechtsfahrgebot
        if (c.pendingLane !== c.targetLane && !bauFar) {
          c.blinkerDir = c.pendingLane < c.laneIdx ? 1 : -1;
          c.blinkerT -= dt;
          if (c.blinkerT <= 0) {
            const aheadNeed = c.pendingLane < c.laneIdx ? 40 : 62;
            const behindNeed = c.pendingLane < c.laneIdx ? 44 : 26;
            if (isLaneClear(c, c.pendingLane, aheadNeed, behindNeed)) {
              c.targetLane = c.pendingLane;
              c.laneChangeCd = 4.2 + rng() * 4.5;
            } else {
              c.pendingLane = c.targetLane;
              c.blinkerDir = 0;
              c.laneChangeCd = 1.6;
            }
          }
        } else {
          c.laneChangeCd -= dt;
          if (c.laneChangeCd <= 0 && !bauFar && c.crashT <= 0 && c.v > 6.0) {
            if (leadGap < safeGap * 1.45 && c.v < vTarget - 3.2 && c.laneIdx > 0) {
              const candLeft = c.laneIdx - 1;
              const allowed = !(c.isHeavy && candLeft === 0);
              if (allowed && isLaneClear(c, candLeft, 44, 48)) {
                c.pendingLane = candLeft;
                c.blinkerDir = 1; // Links blinken
                c.blinkerT = 0.90 + rng() * 0.30;
              }
            } else if (c.laneIdx < 2) {
              const candRight = c.laneIdx + 1;
              const aheadReq = (c.laneIdx === 0 && rearFastApproaching) ? 55 : (c.laneIdx === 1 ? 88 : 105);
              const behindReq = (c.laneIdx === 0 && rearFastApproaching) ? 24 : 36;
              const wantsRight = (c.laneIdx === 0 && rearFastApproaching)
                || (c.laneIdx === 1 && c.vDes < 49.0)
                || (c.laneIdx === 0 && c.vDes < 62.0 && rng() < 0.35);
              if (wantsRight && isLaneClear(c, candRight, aheadReq, behindReq)) {
                c.pendingLane = candRight;
                c.blinkerDir = -1; // Rechts blinken
                c.blinkerT = 0.90 + rng() * 0.30;
              }
            }
          }
        }

        const spNow = vfAbSampleS(A, c.s);
        const bauShift = (bauNear && spNow) ? (bauNear.side > 0 ? -0.9 : 0.9) * Math.abs(spNow.bauMask || 0) : 0;
        const qGoal = VF_AB_LANES[c.targetLane] + bauShift;
        const dq = qGoal - c.q;
        const maxLat = (blockedAtMerge ? 0.6 : 1.85) * dt;
        const stepQ = vfAbClamp(dq, -maxLat, maxLat);
        c.q += stepQ;
        c.qVel = dt > 1e-4 ? (stepQ / dt) : 0;
        if (Math.abs(dq) < 0.15) {
          c.laneIdx = c.targetLane;
          if (c.pendingLane === c.targetLane) c.blinkerDir = 0;
        } else if (c.targetLane !== c.laneIdx) {
          c.blinkerDir = c.targetLane < c.laneIdx ? 1 : -1;
        }

        // Ueberhol-Zaehler (zuruecksetzen, wenn das KI-Fahrzeug den Spieler wieder ueberholt!)
        if (!c.passedByPlayer && A.s > c.s + 4.0) {
          c.passedByPlayer = true;
          A.overtakes++;
        } else if (c.passedByPlayer && A.s < c.s - 10.0) {
          c.passedByPlayer = false;
        }
      } else {
        // Gegenfahrbahn-IDM inkl. Bremslichtern
        let leadGap = 160, leadV = c.vDes;
        for (let j = 0; j < A.traffic.length; j++) {
          if (i === j) continue;
          const o = A.traffic[j];
          if (o.dir !== -1 || Math.abs(o.q - c.q) > 2.35) continue;
          const ds = c.s - o.s - (o.slot.halfL + c.slot.halfL);
          if (c.s > o.s) {
            const effGap = ds <= 0 ? 0.5 : ds;
            if (effGap < leadGap) { leadGap = effGap; leadV = o.v; }
          }
        }
        const safeGap = 10.0 + c.v * 1.1;
        let acc = 1.6 * (1.0 - Math.pow(c.v / Math.max(6, c.vDes), 4));
        if (leadGap < safeGap * 2.0) {
          const dv = c.v - leadV;
          const sStar = safeGap + Math.max(0, c.v * 0.8 + (c.v * dv) / 6.5);
          acc -= 2.6 * Math.pow(sStar / Math.max(2.0, leadGap), 2);
        }
        acc = vfAbClamp(acc, -6.5, 2.0);
        c.v = vfAbClamp(c.v + acc * dt, 4.0, 68.0);
        c.brakeLight = acc < -1.25 ? vfAbClamp(-acc / 4.2, 0.25, 1.0) : Math.max(0, c.brakeLight - dt * 3.5);
        c.qVel = 0;
        c.blinkerDir = 0;
        c.haz = 0;
      }

      c.s += c.dir * c.v * dt;
      c.wheelAngle = (c.wheelAngle + (c.v / Math.max(0.25, c.slot.wheelR)) * dt) % (Math.PI * 2);

      const sp = vfAbSampleS(A, c.s);
      if (!sp) continue;
      c.xM = sp.xM + sp.rx * c.q;
      c.zM = sp.yM + sp.ry * c.q;
      c.yM = vfAbTerrainHeightAt(sp, c.q);

      const latAng = c.dir > 0 ? vfAbClamp(c.qVel / Math.max(10, c.v), -0.11, 0.11) : 0;
      const fxBase = sp.fx * c.dir + sp.rx * latAng;
      const fzBase = sp.fy * c.dir + sp.ry * latAng;
      const fLen = Math.hypot(fxBase, fzBase) || 1;
      c.fx = fxBase / fLen;
      c.fz = fzBase / fLen;
      c.fy = Math.sin(sp.pitch) * c.dir;

      const ny = Math.cos(sp.pitch) * Math.cos(sp.bank);
      c.nx = -sp.rx * Math.sin(sp.bank) - sp.fx * Math.sin(sp.pitch);
      c.nz = -sp.ry * Math.sin(sp.bank) - sp.fy * Math.sin(sp.pitch);
      c.ny = ny > 0.2 ? ny : 1;
    }

    // 4. OBB-Kollision fuer P1 (liefert hitAny zurueck fuer Nach-Clamping an Leitplanken!)
    return vfAbTrafficCollidePlayer(A, playerX, playerY, playerVxM, playerVzM, st, nr, aglM);
  }

  // ---- Gemeinsamer Leitplanken- & kontinuierlicher Baustellen-Taper-Kollisions-Clamp (gierwinkelabhaengig!) ----
  function vfAbEnforceBarriers(A, o, dt, st, nr, kmhNow, isP2) {
    const sc = VF_AB_MASSSTAB;
    const dhRad = vfAbWrapDeg(VF.h - o.h) * Math.PI / 180;
    const cosDh = Math.cos(dhRad), sinDh = Math.sin(dhRad);
    // Gierwinkelabhaengige Fahrzeug-Halbbreite (0.92 m laengs, 2.25 m quer!)
    const carHW = 0.92 * Math.abs(cosDh) + 2.25 * Math.abs(sinDh);
    const cdKey = isP2 ? 'p2WallRumbleCd' : 'wallRumbleCd';

    const hitWall = (pushSignQ, penM, dragRate, rLow, rHigh) => {
      VF.x += o.rx * pushSignQ * penM * sc;
      VF.y += o.ry * pushSignQ * penM * sc;
      const drag = Math.max(0.72, 1.0 - dt * dragRate);
      if (st) st.speedKmh *= drag;
      if (VF.lp) { VF.lp.vx *= drag; VF.lp.vy *= 0.25; }
      if (VF.moto) { VF.moto.vx *= drag; VF.moto.vy *= 0.25; }
      if (VF.dp && typeof vfDriftExtern === 'function') vfDriftExtern(drag, 0, 0);
      if (VF.dyn) { VF.dyn.vy *= 0.25; VF.dyn.r *= 0.50; }
      // Sanfte Ablenkung von VF.h zur Fahrbahntangente o.h (bzw. o.h + 180 bei Rueckwaertsfahrt)
      const tanH = cosDh >= 0 ? o.h : (o.h + 180);
      const errH = vfAbWrapDeg(tanH - VF.h);
      VF.h += vfAbClamp(errH, -22, 22) * Math.min(1.0, dt * 6.5);
      if (kmhNow > 22 && (A[cdKey] || 0) <= 0) {
        A[cdKey] = 0.20; // 200 ms Rumble-Cooldown
        if (typeof padRumble === 'function') padRumble(rLow, rHigh, 75, 'stoss', nr || 1);
        if (typeof vfUltraFunken === 'function' && kmhNow > 45) vfUltraFunken(VF.x, VF.y, 6, Math.min(1, kmhNow / 180));
      }
    };

    // 1. Aeussere Schutzplanken (links Mittelstreifen + rechts bzw. entkoppelte Haupt-/Ausfahrtsplanke ab Teilungsinsel!)
    const sNow = o.s;
    const exNowB = vfAbAusfahrtBei(A, sNow);
    let leftLim = VF_AB_LEFT_WALL_Q;
    let rightLim = VF_AB_RIGHT_WALL_Q + (o.exW || 0);
    if (exNowB && sNow >= exNowB.sSplit + 14) {
      if (o.qM < 8.15) {
        // Spieler bleibt auf Hauptfahrbahn -> neu gestartete rechte Schutzplanke bei q = 8.10 ist solide!
        rightLim = VF_AB_RIGHT_WALL_Q;
      } else if (sNow <= exNowB.sEnd) {
        // Spieler faehrt auf der Ausfahrtsrampe -> Gore-Planke links bei 8.25, Aussenplanke rechts bei 7.95 + exW
        leftLim = 8.25;
        rightLim = VF_AB_RIGHT_WALL_Q + (o.exW || 0);
      }
    }
    if (o.qM - carHW < leftLim) {
      hitWall(1, (leftLim + carHW) - o.qM, 1.5, 0.34, 0.46);
    } else if (o.qM + carHW > rightLim) {
      hitWall(-1, (o.qM + carHW) - rightLim, 1.5, 0.34, 0.46);
    }

    // 2. Kontinuierliche Baustellen-Wand ueber Taper (s0 - taperLen .. s0) UND Kernzone (s0 .. s1)
    const bauNow = vfAbBaustelleBei(A, sNow);
    if (bauNow && sNow >= bauNow.s0 - bauNow.taperLen && sNow <= bauNow.s1) {
      const tt = sNow < bauNow.s0 ? vfAbClamp((sNow - (bauNow.s0 - bauNow.taperLen)) / bauNow.taperLen, 0, 1) : 1.0;
      if (bauNow.side > 0) {
        const qWall = 7.40 - tt * (7.40 - 0.85);
        if (o.qM + carHW > qWall) {
          hitWall(-1, (o.qM + carHW) - qWall, 2.4, 0.46, 0.58);
        }
      } else {
        const qWall = -7.20 + tt * (7.20 - 3.45);
        if (o.qM - carHW < qWall) {
          hitWall(1, qWall - (o.qM - carHW), 2.4, 0.46, 0.58);
        }
      }
    }
  }

  // ---- Boden-Spielerschritt (unterstuetzt P1 nr=1 UND Splitscreen P2 nr=2!) ----
  function vfAutobahnSpielerSchritt(dt, st, nr) {
    const A = VF.autobahn;
    if (!A) return;
    const isP2 = nr === 2;
    const isSplit = !!(typeof VF !== 'undefined' && VF && VF.p2);
    const isMp = !!((typeof im !== 'undefined' && im && im.an) || (typeof mp !== 'undefined' && mp && mp.an));

    if (!isP2 && A.exitDialogOpen) {
      if (typeof konsoleFrageOffen === 'function' && !konsoleFrageOffen()) {
        A.exitDialogOpen = false;
      } else {
        if (Number.isFinite(A._freezeX) && Number.isFinite(A._freezeY)) {
          VF.x = A._freezeX;
          VF.y = A._freezeY;
        }
        if (st) st.speedKmh = 0;
        if (VF.lp) { VF.lp.vx = 0; VF.lp.vy = 0; }
        if (VF.moto) { VF.moto.vx = 0; VF.moto.vy = 0; }
        if (VF.dp && typeof vfDriftExtern === 'function') vfDriftExtern(0, 0, 0);
        if (VF.dyn) { VF.dyn.vy = 0; VF.dyn.r = 0; }
        return;
      }
    }
    if (!isP2) {
      A._freezeX = VF.x;
      A._freezeY = VF.y;
    }

    A.isAirborne = false;
    const hint = isP2 ? A.p2Idx : A.idx;
    let o = vfAbProj(A, VF.x, VF.y, hint, false);
    if (!o) return;

    const sc = VF_AB_MASSSTAB;
    const kmhNow = (typeof vfAnzeigeKmh === 'function' && st)
      ? Math.abs(vfAnzeigeKmh(st.speedKmh || 0))
      : Math.abs((st && st.speedKmh) || 0) * 50;

    if (!isP2) {
      if (A.wallRumbleCd > 0) A.wallRumbleCd -= dt;
      if (A.wakeRumbleCd > 0) A.wakeRumbleCd -= dt;
      if (A.wrongWayToastCd > 0) A.wrongWayToastCd -= dt;
    } else {
      if (A.p2WallRumbleCd > 0) A.p2WallRumbleCd -= dt;
    }

    // Falschfahrer-Erkennung & harter Umkehr-Clamp bei s < 8 m
    const dhDeg = vfAbWrapDeg(VF.h - o.h);
    const cosH = Math.cos(dhDeg * Math.PI / 180);
    if (!isP2) {
      if (cosH < -0.5 && kmhNow > 12) {
        A.wrongWayT += dt;
        if (A.wrongWayT > 1.5) {
          if (!A.wrongWay && A.wrongWayToastCd <= 0 && typeof showHudToast === 'function') {
            showHudToast(vfAbT('Falschfahrer!') + ' · BAB A 7');
            A.wrongWayToastCd = 6.0;
          }
          A.wrongWay = true;
        }
      } else {
        A.wrongWayT = Math.max(0, A.wrongWayT - dt * 2.5);
        if (A.wrongWayT < 0.2) A.wrongWay = false;
      }
    }
    if (o.s < 8.0) {
      const pushS = 8.0 - o.s;
      VF.x += o.fx * pushS * sc;
      VF.y += o.fy * pushS * sc;
      if (cosH < -0.2) {
        VF.h = o.h;
        if (st) st.speedKmh = 0;
        if (VF.lp) { VF.lp.vx = 0; VF.lp.vy = 0; }
        if (VF.moto) { VF.moto.vx = 0; VF.moto.vy = 0; }
        if (VF.dp && typeof vfDriftExtern === 'function') vfDriftExtern(0, 0, 0);
      }
      o = vfAbProj(A, VF.x, VF.y, o.idx, false) || o;
    }

    let prevQ;
    if (!isP2) {
      A.timeS += dt;
      A.idx = o.idx;
      A.s = o.s;
      prevQ = A.lastQ;
      A.lastQ = o.qM;
      A.onShoulder = o.qM >= 4.05 && o.qM <= 7.55 + (o.exW || 0);
      if (kmhNow > A.topKmh) A.topKmh = kmhNow;
      if (o.s > A.distM) {
        A.distM = o.s;
        if (A.distM > A.rekordM) {
          A.rekordM = A.distM;
          try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(VF_AB_REKORD_STORE, String(Math.round(A.rekordM))); } catch (e) { /* egal */ }
        }
      }
      const maxSNeed = Math.max(A.s, A.p2Active ? A.p2S : 0) + 1150;
      vfAbVorausBauen(A, maxSNeed);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, A.p2Active ? [A.p2S] : null);
    } else {
      A.p2Active = true;
      A.p2Idx = o.idx;
      A.p2S = o.s;
      prevQ = A.p2PrevQ;
      A.p2Q = o.qM;
      A.p2PrevQ = o.qM;
      A.p2OnShoulder = o.qM >= 4.05 && o.qM <= 7.55 + (o.exW || 0);
      if (A.p2S + 1150 > A.sNext) vfAbVorausBauen(A, A.p2S + 1150);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, [A.p2S]);
    }

    // Sanftes Fahrwerk-Nick & -Roll fuer P1 & P2
    const Hb = vfAbHz(VF.x, VF.y, VF.h);
    if (dt > 1e-4) {
      const aL = 1 - Math.exp(-dt / 0.055);
      VF.gelP = VF.gelP === undefined ? (Hb.p || 0) : VF.gelP + ((Hb.p || 0) - VF.gelP) * aL;
      VF.gelR = VF.gelR === undefined ? (Hb.r || 0) : VF.gelR + ((Hb.r || 0) - VF.gelR) * aL;
    }

    // Standstreifen-Rumble-Strip bei q = +4.05 m
    if (!isP2) {
      if (A.rumbleCooldown > 0) A.rumbleCooldown -= dt;
      if (A.rumbleCooldown <= 0 && kmhNow > 30 && ((prevQ < 4.05 && o.qM >= 4.05) || (prevQ >= 4.05 && o.qM < 4.05))) {
        A.rumbleCooldown = 0.25;
        if (typeof padRumble === 'function') padRumble(0.14, 0.22, 65, 'kerb', 1);
      }
    } else {
      if (A.p2RumbleCooldown > 0) A.p2RumbleCooldown -= dt;
      if (A.p2RumbleCooldown <= 0 && kmhNow > 30 && ((prevQ < 4.05 && o.qM >= 4.05) || (prevQ >= 4.05 && o.qM < 4.05))) {
        A.p2RumbleCooldown = 0.25;
        if (typeof padRumble === 'function') padRumble(0.14, 0.22, 65, 'kerb', 2);
      }
    }

    // Hochgeschwindigkeits-Windschatten (> 187 km/h) & LKW-/Bus-Sogwelle (> 180 km/h)
    const vMs = kmhNow / 3.6;
    if (!isP2) A.slipstreamNow = 0;
    if (vMs > 50.0 && cosH > 0.85 && A.traffic.length) {
      let bestDraft = 0;
      let wakeLat = 0;
      for (let i = 0; i < A.traffic.length; i++) {
        const c = A.traffic[i];
        if (c.dir <= 0 || c.fade < 0.5) continue;
        // 1. Windschatten (4..38 m direkt hinter vorausfahrendem Fahrzeug bei v > 52 m/s)
        if (vMs > 52.0) {
          const dsF = c.s - o.s - (c.slot.halfL + 2.2);
          const dqF = Math.abs(c.q - o.qM);
          if (dsF >= 4.0 && dsF <= 38.0 && dqF < 1.8) {
            const dF = (1.0 - vfAbClamp((dsF - 4.0) / 34.0, 0, 1))
              * (1.0 - dqF / 1.8)
              * vfAbClamp((vMs - 52.0) / 16.0, 0, 1)
              * (c.isHeavy ? 1.35 : 1.0);
            if (dF > bestDraft) bestDraft = dF;
          }
        }
        // 2. Seitliche LKW-/Bus-Druck-/Sogwelle beim schnellen Vorbeifahren (> 180 km/h, |ds| < 12 m, |dq| < 4.6 m)
        if (c.isHeavy) {
          const dsH = o.s - c.s;
          const dqS = o.qM - c.q;
          const dqA = Math.abs(dqS);
          if (Math.abs(dsH) < 12.0 && dqA > 1.2 && dqA < 4.6) {
            const wk = (1.0 - Math.abs(dsH) / 12.0) * (1.0 - (dqA - 1.2) / 3.4) * vfAbClamp((vMs - 50.0) / 22.0, 0, 1);
            const pushSign = (dqS >= 0 ? 1 : -1) * (dsH > 2.0 ? 1.0 : -0.65);
            wakeLat += pushSign * wk;
          }
        }
      }
      if (bestDraft > 0.02) {
        if (!isP2) A.slipstreamNow = bestDraft;
        if (VF.lp && VF.lp.vx > 45 && typeof vfLpStossAnwenden === 'function') {
          vfLpStossAnwenden(bestDraft * 1.40 * dt, 0, 0);
        } else if (st && st.speedKmh > 0) {
          st.speedKmh += st.speedKmh * 0.020 * bestDraft * dt;
        }
      }
      if (Math.abs(wakeLat) > 0.04) {
        const wClamp = vfAbClamp(wakeLat, -1.2, 1.2);
        if (VF.lp) VF.lp.vy = (VF.lp.vy || 0) + wClamp * 0.52 * dt;
        if (VF.dyn) VF.dyn.vy = (VF.dyn.vy || 0) + wClamp * 0.45 * dt;
        if (VF.dp && typeof vfDriftExtern === 'function') vfDriftExtern(1.0, wClamp * 0.38 * dt, 0);
        if (!isP2 && A.wakeRumbleCd <= 0 && typeof padRumble === 'function') {
          A.wakeRumbleCd = 0.28;
          padRumble(0.08 * Math.abs(wClamp), 0.14 * Math.abs(wClamp), 55, 'kerb', nr || 1);
        }
      }
    }

    // Abseits-Status & Schutzplanken-/Baustellen-Taper-Kollision (Vor-Clamp)
    VF.abseits = (o.qM < -7.35 || o.qM > 7.65 + (o.exW || 0));
    vfAbEnforceBarriers(A, o, dt, st, nr, kmhNow, isP2);

    // Verkehr: Bewegung EINMAL pro Bild (bei P1), OBB-Kollision fuer BEIDE Spieler + Nach-Clamp an Leitplanken!
    let trafficHit = false;
    if (!isP2) {
      const pVxM = (VF.vxW || 0) / sc, pVzM = (VF.vyW || 0) / sc;
      const pVAlong = pVxM * o.fx + pVzM * o.fy;
      trafficHit = vfAbTrafficStep(A, dt, VF.x, VF.y, pVxM, pVzM, st, 1, 0, pVAlong);
    } else {
      let p2VxM = 0, p2VzM = 0;
      if (A.p2PrevX !== null && A.p2PrevY !== null && dt > 1e-4) {
        p2VxM = (VF.x - A.p2PrevX) / (dt * sc);
        p2VzM = (VF.y - A.p2PrevY) / (dt * sc);
      }
      A.p2V = p2VxM * o.fx + p2VzM * o.fy;
      A.p2PrevX = VF.x;
      A.p2PrevY = VF.y;
      trafficHit = vfAbTrafficCollidePlayer(A, VF.x, VF.y, p2VxM, p2VzM, st, 2, 0);
    }
    // Leitplanken-Clamp nach Verkehrskollision erneut pruefen -> Spieler kann nie durch die Planke geschoben werden!
    if (trafficHit) {
      const oPost = vfAbProj(A, VF.x, VF.y, o.idx, false);
      if (oPost) {
        o = oPost;
        vfAbEnforceBarriers(A, oPost, dt, st, nr, kmhNow, isP2);
      }
    }

    // Sanfter BAB A 7 Ausfahrt-Trigger (s > sSplit + 75 && qM > 9.4 ODER Ueberqueren von sEnd - 18 bei qM > 7.4)
    const sNow = o.s;
    const exNow = vfAbAusfahrtBei(A, sNow);
    const exitTriggered = !!(exNow && ((sNow > exNow.sSplit + 75 && o.qM > 9.4) || (sNow >= exNow.sEnd - 18 && sNow <= exNow.sEnd + 22 && o.qM > 7.4)));
    if (exitTriggered) {
      const resumeS = (exNow.sTaperEnd || exNow.sEnd) + 25;
      if (!isP2 && !isSplit && !isMp && !exNow.passed) {
        exNow.passed = true;
        A.exitDialogOpen = true;
        const kmTxt = (A.distM / 1000).toFixed(2) + ' km';
        const rekTxt = (A.rekordM / 1000).toFixed(2) + ' km';
        const mm = Math.floor(A.timeS / 60), ss = Math.floor(A.timeS % 60).toString().padStart(2, '0');
        const info = 'BAB A 7 · AS ' + exNow.as + ' ' + exNow.name + ' · ' + kmTxt + ' · ' + mm + ':' + ss
          + ' · Max ' + Math.round(A.topKmh) + ' km/h · ' + A.overtakes + ' ' + vfAbT('überholt')
          + ' · ' + vfAbT('Rekord') + ': ' + rekTxt;
        if (typeof konsoleFrage === 'function') {
          konsoleFrage(vfAbT('Autobahn abgefahren'), info, [
            [vfAbT('Weiterfahren'), () => {
              if (!VF.autobahn) return;
              const spNext = vfAbSampleS(VF.autobahn, resumeS);
              if (spNext) {
                VF.x = (spNext.xM + spNext.rx * VF_AB_SHOULDER_Q) * VF_AB_MASSSTAB;
                VF.y = (spNext.yM + spNext.ry * VF_AB_SHOULDER_Q) * VF_AB_MASSSTAB;
                VF.h = spNext.h;
              }
              VF.autobahn.exitDialogOpen = false;
            }],
            [vfAbT('Nochmal'), () => { virtuellBeenden(); virtuellStarten(); }],
            [vfAbT('Beenden'), () => { virtuellBeenden(); }],
          ]);
        } else {
          if (typeof showHudToast === 'function') showHudToast(info);
          A.exitDialogOpen = false;
        }
      } else if (isSplit || isMp) {
        const spNext = vfAbSampleS(A, resumeS);
        if (spNext) {
          VF.x = (spNext.xM + spNext.rx * VF_AB_SHOULDER_Q) * sc;
          VF.y = (spNext.yM + spNext.ry * VF_AB_SHOULDER_Q) * sc;
          VF.h = spNext.h;
        }
        if (typeof showHudToast === 'function') {
          showHudToast((isP2 ? (vfAbT('Spieler') + ' 2 · ') : '') + 'AS ' + exNow.as + ' ' + exNow.name);
        }
      }
    }
  }

  // ---- Luftfahrzeug-Schritt fuer Hubschrauber, Drohne & Flugzeug auf der BAB A 7 ----
  function vfAutobahnLuftSchritt(dt, nr) {
    const A = typeof VF !== 'undefined' && VF ? VF.autobahn : null;
    if (!A) return;
    const isP2 = nr === 2;
    const sc = VF_AB_MASSSTAB;
    A.isAirborne = true;

    const hint = isP2 ? A.p2Idx : A.idx;
    const o = vfAbProj(A, VF.x, VF.y, hint, true);
    if (!o) return;

    const bodenZ = vfAbTerrainHeightAt(
      { xM: o.pxM, yM: o.pyM, zM: o.pzM, rx: o.rx, ry: o.ry, bank: o.bank, exW: o.exW },
      o.qM
    ) * sc;
    const curZ = Number.isFinite(VF.z) ? VF.z : bodenZ;
    const aglM = (curZ - bodenZ) / sc;
    const inAir = curZ > bodenZ + 0.35;

    let vxM = 0, vzM = 0;
    if (!isP2) {
      vxM = (VF.vxW || 0) / sc;
      vzM = (VF.vyW || 0) / sc;
    } else if (A.p2PrevX !== null && A.p2PrevY !== null && dt > 1e-4) {
      vxM = (VF.x - A.p2PrevX) / (dt * sc);
      vzM = (VF.y - A.p2PrevY) / (dt * sc);
    }

    if (!isP2) {
      A.timeS += dt;
      A.idx = o.idx;
      A.s = o.s;
      A.lastQ = o.qM;
      A.onShoulder = !inAir && o.qM >= 4.05 && o.qM <= 7.55 + (o.exW || 0);

      const kmhAir = Math.hypot(vxM, vzM) * 3.6;
      if (kmhAir > A.topKmh) A.topKmh = kmhAir;
      if (o.s > A.distM) {
        A.distM = o.s;
        if (A.distM > A.rekordM) {
          A.rekordM = A.distM;
          try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(VF_AB_REKORD_STORE, String(Math.round(A.rekordM))); } catch (e) { /* egal */ }
        }
      }

      const maxSNeed = Math.max(A.s, A.p2Active ? A.p2S : 0) + 1400;
      vfAbVorausBauen(A, maxSNeed);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, A.p2Active ? [A.p2S] : null);

      const vAlongAir = vxM * o.fx + vzM * o.fy;
      vfAbTrafficStep(A, dt, VF.x, VF.y, vxM, vzM, null, 1, aglM, vAlongAir);
    } else {
      A.p2Active = true;
      A.p2Idx = o.idx;
      A.p2S = o.s;
      A.p2Q = o.qM;
      A.p2V = vxM * o.fx + vzM * o.fy;
      A.p2PrevX = VF.x;
      A.p2PrevY = VF.y;
      if (A.p2S + 1400 > A.sNext) vfAbVorausBauen(A, A.p2S + 1400);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, [A.p2S]);
      if (aglM <= 3.2) {
        vfAbTrafficCollidePlayer(A, VF.x, VF.y, vxM, vzM, null, 2, aglM);
      }
    }

    if (inAir) VF.abseits = false;
  }

  // Sammelt die 4 naechsten Bruecken & Schilderbruecken samt Sonnen-Schattenversatz fuer analytische Schatten im Terrain-Shader
  const vfAbBrS4 = new Float32Array(4);
  const vfAbBrO4 = new Float32Array(4);
  const vfAbGaS4 = new Float32Array(4);
  const vfAbGaO4 = new Float32Array(4);

  function vfAbCollectShadowBands(A, refS, sunDir) {
    for (let i = 0; i < 4; i++) {
      vfAbBrS4[i] = -1e5; vfAbBrO4[i] = 0;
      vfAbGaS4[i] = -1e5; vfAbGaO4[i] = 0;
    }
    const sx = sunDir[0], sy = Math.max(0.24, sunDir[1]), sz = sunDir[2];
    let nb = 0;
    for (let i = 0; i < A.bruecken.length && nb < 4; i++) {
      const sb = A.bruecken[i].s;
      if (sb >= refS - 220 && sb <= refS + 780) {
        const sp = vfAbSampleS(A, sb);
        const sDotF = sp ? (sx * sp.fx + sz * sp.fy) : 0;
        vfAbBrS4[nb] = sb;
        vfAbBrO4[nb] = vfAbClamp((sDotF / sy) * 6.5, -14.0, 14.0);
        nb++;
      }
    }
    let ng = 0;
    for (let i = 0; i < A.gantries.length && ng < 4; i++) {
      const sg = A.gantries[i].s;
      if (sg >= refS - 200 && sg <= refS + 760) {
        const sp = vfAbSampleS(A, sg);
        const sDotF = sp ? (sx * sp.fx + sz * sp.fy) : 0;
        vfAbGaS4[ng] = sg;
        vfAbGaO4[ng] = vfAbClamp((sDotF / sy) * 7.2, -14.0, 14.0);
        ng++;
      }
    }
  }

  // ---- Haupt-Renderpass (Frustum-Culling + Far-LOD-Horizont + Analytische Schatten + Rotierende Windraeder + HDR-Lichter + 3D-Verkehr) ----
  const vfAbRotorW16 = new Float32Array(16);

  function vfAutobahnMalen(gl, pv, auge) {
    const A = VF.autobahn;
    if (!A || !A.res) return;
    const R = A.res;
    const sc = VF_AB_MASSSTAB;
    const tz = typeof vfTz === 'function' ? vfTz() : { horizont: [0.66, 0.78, 0.90], sonne: [1, 0.96, 0.9], himmel: [0.5, 0.65, 0.85] };
    const nass = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const nacht = typeof vfNachtLicht === 'function' ? vfNachtLicht() : 0;
    const hdrOut = VF.hdrZiel ? 1 : 0;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    if (gl2 && typeof vfGl2VaoEnde === 'function') vfGl2VaoEnde(gl);

    const sunCol = (tz && tz.sonne) || [1.0, 0.96, 0.90];
    const horCol = (tz && tz.horizont) || [0.66, 0.78, 0.90];
    const zenCol = (tz && tz.zenit) || [0.22, 0.42, 0.72];
    const skyCol = (tz && tz.himmel) || [
      0.5 * (horCol[0] + zenCol[0]),
      0.5 * (horCol[1] + zenCol[1]),
      0.5 * (horCol[2] + zenCol[2]),
    ];
    const sunDir = typeof vfSonne === 'function' ? vfSonne() : [0.3509, 0.9023, 0.2506];
    const eb = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv) : null;
    const hasFrustum = !!(eb && typeof vfBoxImFrustum === 'function');
    const timeSec = (typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((performance.now() * 0.001) % 3600);

    // Sichtbare Detail-Chunks einmal je Pass sammeln (spart doppelte Frustum-Pruefung!)
    const visChunks = [];
    A.chunks.forEach((ch) => {
      if (!hasFrustum || !ch.b || vfBoxImFrustum(eb, ch.b)) visChunks.push(ch);
    });

    // Analytische Bruecken- & Schilderbrueckenschatten fuer aktuellen Kamerabereich
    vfAbCollectShadowBands(A, A.s, sunDir);

    // 1. Fahrbahn, Gegenfahrbahn, Huegel-Terrain & Far-LOD-Horizontband (Ultra PBR oder Std Fallback)
    const TP = R.u3Prog || R.stdProg;
    if (TP) {
      gl.useProgram(TP.p);
      for (let i = 0; i < 16; i++) TP.pv[i] = pv[i];
      const u = TP.u;
      if (TP.u3) {
        const U = VF.u3P, T = U && U.T;
        if (U && T) {
          for (let i = 0; i < 16; i++) U.pv[i] = pv[i];
          vfU3Beginn(gl, { echt: false }, TP, auge);
          const bind = (e, tex, nm) => { if (!u[nm]) return; gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u[nm], e); };
          bind(4, T.asphalt, 'korn');
          bind(7, T.gras, 'gras');
          if (typeof vfU3WieseSetzen === 'function' && typeof VF_U3_RALLYE !== 'undefined') vfU3WieseSetzen(gl, u, VF_U3_RALLYE.wiese);
          if (u.mittel && T.mittel) gl.uniform3f(u.mittel, T.mittel[0], T.mittel[1], T.mittel[2]);
          if (u.maske) gl.uniform1f(u.maske, VF.zielFb && !VF.umwPass ? 1 : 0);
          if (u.nass) gl.uniform1f(u.nass, nass);
          gl.activeTexture(gl.TEXTURE0);
        }
      } else {
        if (u.m) gl.uniformMatrix4fv(u.m, false, TP.pv);
        if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
        if (u.sonne) gl.uniform3f(u.sonne, sunCol[0], sunCol[1], sunCol[2]);
        if (u.himmel) gl.uniform3f(u.himmel, skyCol[0], skyCol[1], skyCol[2]);
        if (u.nebel) gl.uniform3f(u.nebel, horCol[0], horCol[1], horCol[2]);
        if (u.nass) gl.uniform1f(u.nass, nass);
        if (u.nacht) gl.uniform1f(u.nacht, nacht);
        if (u.uHdrOut) gl.uniform1f(u.uHdrOut, hdrOut);
      }
      if (u.uBridgeS) gl.uniform4fv(u.uBridgeS, vfAbBrS4);
      if (u.uBridgeOff) gl.uniform4fv(u.uBridgeOff, vfAbBrO4);
      if (u.uGantryS) gl.uniform4fv(u.uGantryS, vfAbGaS4);
      if (u.uGantryOff) gl.uniform4fv(u.uGantryOff, vfAbGaO4);

      const stride = VF_AB_TERR_STRIDE * 4;
      const drawTerrBuf = (buf, n) => {
        if (!buf || !n) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        if (TP.ap >= 0) { gl.enableVertexAttribArray(TP.ap); gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, stride, 0); }
        if (TP.an >= 0) { gl.enableVertexAttribArray(TP.an); gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, stride, 12); }
        if (TP.amt >= 0) { gl.enableVertexAttribArray(TP.amt); gl.vertexAttribPointer(TP.amt, 4, gl.FLOAT, false, stride, 24); }
        if (TP.aex >= 0) { gl.enableVertexAttribArray(TP.aex); gl.vertexAttribPointer(TP.aex, 2, gl.FLOAT, false, stride, 40); }
        gl.drawArrays(gl.TRIANGLES, 0, n);
      };
      for (let i = 0; i < visChunks.length; i++) {
        drawTerrBuf(visChunks[i].tBuf, visChunks[i].tN);
      }
      if (A.farChunks) {
        A.farChunks.forEach((fc) => {
          if (hasFrustum && fc.b && !vfBoxImFrustum(eb, fc.b)) return;
          drawTerrBuf(fc.tBuf, fc.tN);
        });
      }
      if (TP.ap >= 0) gl.disableVertexAttribArray(TP.ap);
      if (TP.an >= 0) gl.disableVertexAttribArray(TP.an);
      if (TP.amt >= 0) gl.disableVertexAttribArray(TP.amt);
      if (TP.aex >= 0) gl.disableVertexAttribArray(TP.aex);
      if (TP.u3 && typeof vfU3RallyeEnde === 'function') vfU3RallyeEnde(gl);
    }

    // 2. Schutzplanken, Bruecken, Fachwerk-Portale, Baustellen, Laermschutzwaende, Rasthoefe, Windraeder + rotierende Rotoren!
    if (VF.prog && !VF.loc) {
      VF.loc = {
        m: gl.getUniformLocation(VF.prog, 'm'), w: gl.getUniformLocation(VF.prog, 'w'),
        nebel: gl.getUniformLocation(VF.prog, 'nebel'), alf: gl.getUniformLocation(VF.prog, 'alf'),
        sonne: gl.getUniformLocation(VF.prog, 'sonne'), dunst: gl.getUniformLocation(VF.prog, 'dunst'),
        aug: gl.getUniformLocation(VF.prog, 'aug'),
        p: gl.getAttribLocation(VF.prog, 'p'), c: gl.getAttribLocation(VF.prog, 'c'),
        pv: new Float32Array(16), w16: new Float32Array(16),
      };
    }
    const u3F = (VF.u3 && typeof vfU3Farbe === 'function') ? vfU3Farbe(gl, auge, 0.5) : null;
    if (!u3F && R.rotor && R.rotor.zink > 0) {
      if (R.rotor.buf) gl.deleteBuffer(R.rotor.buf);
      R.rotor = vfAbRotorMeshMake(gl, 0);
    }
    const propL = u3F ? u3F.loc : (VF.prog && VF.loc ? VF.loc : null);
    if (propL) {
      if (!u3F) {
        gl.useProgram(VF.prog);
        if (propL.alf) gl.uniform1f(propL.alf, 1);
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, propL);
        if (propL.aug && auge) gl.uniform3f(propL.aug, auge[0], auge[1], auge[2]);
      }
      for (let i = 0; i < 16; i++) { propL.pv[i] = pv[i]; propL.w16[i] = VF_EINS[i]; }
      gl.uniformMatrix4fv(propL.m, false, propL.pv);
      if (propL.w) gl.uniformMatrix4fv(propL.w, false, propL.w16);
      for (let i = 0; i < visChunks.length; i++) {
        let ch = visChunks[i];
        if (!u3F && ch.zink > 0) {
          vfAbChunkFrei(gl, ch);
          ch = vfAbChunkBauen(A, gl, ch.cid);
          A.chunks.set(ch.cid, ch);
          visChunks[i] = ch;
        }
        if (!ch.pBuf || !ch.pN) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.pBuf);
        gl.enableVertexAttribArray(propL.p); gl.vertexAttribPointer(propL.p, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(propL.c); gl.vertexAttribPointer(propL.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, ch.pN);
      }
      // Animierte 3-Blatt-Windrad-Rotoren (Hardware-Matrix-Rotation, 1 Drawcall pro sichtbarem Windrad!)
      if (R.rotor && R.rotor.buf && R.rotor.n && propL.w) {
        gl.bindBuffer(gl.ARRAY_BUFFER, R.rotor.buf);
        gl.enableVertexAttribArray(propL.p); gl.vertexAttribPointer(propL.p, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(propL.c); gl.vertexAttribPointer(propL.c, 3, gl.FLOAT, false, 24, 12);
        const W = vfAbRotorW16;
        for (let i = 0; i < visChunks.length; i++) {
          const ts = visChunks[i].turbines;
          if (!ts || !ts.length) continue;
          for (let ti = 0; ti < ts.length; ti++) {
            const tb = ts[ti];
            const ang = tb.phase + timeSec * tb.speed;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const rSc = tb.radius * sc;
            W[0] = tb.rx * ca * rSc;  W[1] = sa * rSc;  W[2] = tb.rz * ca * rSc;  W[3] = 0;
            W[4] = -tb.rx * sa * rSc; W[5] = ca * rSc;  W[6] = -tb.rz * sa * rSc; W[7] = 0;
            W[8] = tb.fx * rSc;       W[9] = 0;         W[10] = tb.fz * rSc;      W[11] = 0;
            W[12] = tb.hubX;          W[13] = tb.hubY;  W[14] = tb.hubZ;          W[15] = 1;
            gl.uniformMatrix4fv(propL.w, false, W);
            gl.drawArrays(gl.TRIANGLES, 0, R.rotor.n);
          }
        }
        gl.uniformMatrix4fv(propL.w, false, propL.w16);
      }
      gl.disableVertexAttribArray(propL.p); gl.disableVertexAttribArray(propL.c);
    }

    // Gemeinsame lineare Nebel-/Lichtwerte (abgeglichen auf Ultra dunst()!) fuer Emissiv- & Schilder-Shader
    const u3L = (VF.u3 && typeof vfU3Licht === 'function') ? vfU3Licht() : null;
    const fogColLin = u3L ? u3L.hz : [horCol[0] * horCol[0], horCol[1] * horCol[1], horCol[2] * horCol[2]];
    const fogSunLin = u3L ? u3L.d : fogColLin;
    const sunColLin = u3L ? u3L.s : [sunCol[0] * sunCol[0], sunCol[1] * sunCol[1], sunCol[2] * sunCol[2]];
    const skyColLin = u3L ? u3L.h : [skyCol[0] * skyCol[0], skyCol[1] * skyCol[1], skyCol[2] * skyCol[2]];
    const baseDk = (typeof VF_U3_DUNST !== 'undefined' && VF_U3_DUNST.dichte) ? VF_U3_DUNST.dichte : (1 / 4700);
    const fogK = u3L ? (baseDk * (1 + 0.7 * u3L.k * u3L.k + 4.3 * (u3L.R || 0) * (u3L.R || 0))) : (baseDk * (1 + 4.3 * nass * nass));

    // 3. Sequentielle HDR-Baustellen-Lauflichter (2.5 Hz), Warnanhaenger, Windrad-Hindernisfeuer & Rasthof-Lichter
    if (R.emissiveProg) {
      const EP = R.emissiveProg;
      gl.useProgram(EP.p);
      for (let i = 0; i < 16; i++) EP.pv[i] = pv[i];
      gl.uniformMatrix4fv(EP.m, false, EP.pv);
      if (EP.aug && auge) gl.uniform3f(EP.aug, auge[0], auge[1], auge[2]);
      if (EP.uFogCol) gl.uniform3f(EP.uFogCol, fogColLin[0], fogColLin[1], fogColLin[2]);
      if (EP.uFogK) gl.uniform1f(EP.uFogK, fogK);
      if (EP.uTime) gl.uniform1f(EP.uTime, timeSec);
      if (EP.uNacht) gl.uniform1f(EP.uNacht, nacht);
      if (EP.uHdrOut) gl.uniform1f(EP.uHdrOut, hdrOut);
      for (let i = 0; i < visChunks.length; i++) {
        const ch = visChunks[i];
        if (!ch.fBuf || !ch.fN) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.fBuf);
        if (EP.ap >= 0) { gl.enableVertexAttribArray(EP.ap); gl.vertexAttribPointer(EP.ap, 3, gl.FLOAT, false, 28, 0); }
        if (EP.ac >= 0) { gl.enableVertexAttribArray(EP.ac); gl.vertexAttribPointer(EP.ac, 3, gl.FLOAT, false, 28, 12); }
        if (EP.aph >= 0) { gl.enableVertexAttribArray(EP.aph); gl.vertexAttribPointer(EP.aph, 1, gl.FLOAT, false, 28, 24); }
        gl.drawArrays(gl.TRIANGLES, 0, ch.fN);
      }
      if (EP.ap >= 0) gl.disableVertexAttribArray(EP.ap);
      if (EP.ac >= 0) gl.disableVertexAttribArray(EP.ac);
      if (EP.aph >= 0) gl.disableVertexAttribArray(EP.aph);
    }

    // 4. DIN-RA3 Retroreflektierende BAB A 7 Schilder & selbstleuchtende VBA-LED-Schilderbruecken
    if (R.signProg) {
      const SP = R.signProg;
      gl.useProgram(SP.p);
      for (let i = 0; i < 16; i++) SP.pv[i] = pv[i];
      gl.uniformMatrix4fv(SP.m, false, SP.pv);
      gl.uniform1i(SP.tx, 0);
      if (SP.aug && auge) gl.uniform3f(SP.aug, auge[0], auge[1], auge[2]);
      if (SP.uFogCol) gl.uniform3f(SP.uFogCol, fogColLin[0], fogColLin[1], fogColLin[2]);
      if (SP.uFogSun) gl.uniform3f(SP.uFogSun, fogSunLin[0], fogSunLin[1], fogSunLin[2]);
      if (SP.uFogK) gl.uniform1f(SP.uFogK, fogK);
      if (SP.uSunDir) gl.uniform3f(SP.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
      if (SP.uSunCol) gl.uniform3f(SP.uSunCol, sunColLin[0], sunColLin[1], sunColLin[2]);
      if (SP.uSkyCol) gl.uniform3f(SP.uSkyCol, skyColLin[0], skyColLin[1], skyColLin[2]);
      if (SP.uNacht) gl.uniform1f(SP.uNacht, nacht);
      if (SP.uHdrOut) gl.uniform1f(SP.uHdrOut, hdrOut);
      // Scheinwerfer-Position & -Richtung des Spielers fuer DIN RA3 Retroreflexion
      const carHr = ((typeof VF.h === 'number' ? VF.h : 0) * Math.PI) / 180;
      const carZ = (typeof VF.z === 'number' && Number.isFinite(VF.z)) ? VF.z : (auge ? auge[1] - 1.2 : 1.0);
      if (SP.uCarPos) gl.uniform3f(SP.uCarPos, VF.x || 0, carZ + 0.75 * sc, VF.y || 0);
      if (SP.uCarFwd) gl.uniform3f(SP.uCarFwd, Math.sin(carHr), 0.03, -Math.cos(carHr));
      gl.activeTexture(gl.TEXTURE0);
      for (let i = 0; i < visChunks.length; i++) {
        const ch = visChunks[i];
        if (!ch.signs || !ch.signs.length) continue;
        for (let k = 0; k < ch.signs.length; k++) {
          const sg = ch.signs[k];
          if (!sg.buf || !sg.tx) continue;
          gl.bindTexture(gl.TEXTURE_2D, sg.tx);
          if (SP.uEmissive) gl.uniform1f(SP.uEmissive, sg.emissive || 1.0);
          if (SP.uRetro) gl.uniform1f(SP.uRetro, sg.retro !== undefined ? sg.retro : 1.0);
          gl.bindBuffer(gl.ARRAY_BUFFER, sg.buf);
          gl.enableVertexAttribArray(SP.ap); gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 20, 0);
          gl.enableVertexAttribArray(SP.auv); gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 20, 12);
          gl.drawArrays(gl.TRIANGLES, 0, sg.n);
        }
      }
      gl.disableVertexAttribArray(SP.ap); gl.disableVertexAttribArray(SP.auv);
    }

    // 5. 3D-PBR Autobahn-Verkehr (alle 6 europaeischen Fahrzeugklassen, inkl. blinkerDir & haz!)
    if (A.traffic.length && typeof vfVerkehrMalen === 'function') {
      vfVerkehrMalen(gl, pv, auge, nacht, A.traffic, sc);
    }

    // 6. Echte kameraausgerichtete DRL-/Scheinwerfer-Billboards auf der Gegenfahrbahn (Boden-Clamp + CULL_FACE-Restore!)
    if (R.glowProg && A.traffic.length && auge && !VF.umwPass && !VF.spiegelPass) {
      const GP = R.glowProg;
      const data = GP.data;
      let ptr = 0;
      const radM = 0.22 + nacht * 0.52;
      const radW = radM * sc;
      for (let i = 0; i < A.traffic.length && ptr + 60 <= data.length; i++) {
        const c = A.traffic[i];
        if (c.dir >= 0 || c.fade < 0.25) continue;
        const lx = -c.fz, lz = c.fx;
        const roadY = c.yM * sc;
        const frontX = (c.xM + c.fx * (c.slot.halfL + 0.08)) * sc;
        const frontY = (c.yM + Math.min(0.92, c.slot.heightM * 0.44)) * sc;
        const frontZ = (c.zM + c.fz * (c.slot.halfL + 0.08)) * sc;
        const sideW = c.slot.halfW * 0.72 * sc;
        const vx = auge[0] - frontX, vy = auge[1] - frontY, vz = auge[2] - frontZ;
        const vl = Math.hypot(vx, vy, vz);
        if (vl < 2.0 || vl > 680 * sc) continue;
        if ((vx * c.fx + vz * c.fz) / vl < 0.08) continue;
        // Vollstaendige 3D-Kamera-Billboard-Basis (right + up orthogonal zu Sichtvektor V!)
        const vxN = vx / vl, vyN = vy / vl, vzN = vz / vl;
        const hLen = Math.max(0.001, Math.hypot(vxN, vzN));
        const rxB = vzN / hLen, rzB = -vxN / hLen;
        const uxB = vyN * rzB;
        const uyB = vzN * rxB - vxN * rzB;
        const uzB = -vyN * rxB;
        const distBoost = vfAbClamp(1.0 + (vl / (210 * sc)) * 0.70, 1.0, 1.75);
        const r = radW * distBoost;
        const minY = roadY + 0.05 * sc;
        for (const sgn of [-1, 1]) {
          const hx = frontX + lx * sideW * sgn;
          const hy = frontY;
          const hz = frontZ + lz * sideW * sgn;
          const ax = hx - rxB * r - uxB * r, ay = Math.max(minY, hy - uyB * r), az = hz - rzB * r - uzB * r;
          const bx = hx + rxB * r - uxB * r, by = Math.max(minY, hy - uyB * r), bz = hz + rzB * r - uzB * r;
          const cx = hx + rxB * r + uxB * r, cy = Math.max(minY, hy + uyB * r), cz = hz + rzB * r + uzB * r;
          const dx = hx - rxB * r + uxB * r, dy = Math.max(minY, hy + uyB * r), dz = hz - rzB * r + uzB * r;
          data[ptr++] = ax; data[ptr++] = ay; data[ptr++] = az; data[ptr++] = -1; data[ptr++] = -1;
          data[ptr++] = bx; data[ptr++] = by; data[ptr++] = bz; data[ptr++] =  1; data[ptr++] = -1;
          data[ptr++] = cx; data[ptr++] = cy; data[ptr++] = cz; data[ptr++] =  1; data[ptr++] =  1;
          data[ptr++] = ax; data[ptr++] = ay; data[ptr++] = az; data[ptr++] = -1; data[ptr++] = -1;
          data[ptr++] = cx; data[ptr++] = cy; data[ptr++] = cz; data[ptr++] =  1; data[ptr++] =  1;
          data[ptr++] = dx; data[ptr++] = dy; data[ptr++] = dz; data[ptr++] = -1; data[ptr++] =  1;
        }
      }
      if (ptr > 0) {
        const hadCull = gl.isEnabled(gl.CULL_FACE);
        gl.useProgram(GP.p);
        for (let i = 0; i < 16; i++) GP.pv[i] = pv[i];
        gl.uniformMatrix4fv(GP.m, false, GP.pv);
        const hdrScale = hdrOut ? (1.0 + nacht * 1.45) : 1.0;
        const cR = (0.96 + nacht * 0.04) * hdrScale;
        const cG = (0.98 - nacht * 0.04) * hdrScale;
        const cB = (1.00 - nacht * 0.16) * hdrScale;
        gl.uniform4f(GP.col, cR, cG, cB, 0.24 + nacht * 0.58);
        gl.bindBuffer(gl.ARRAY_BUFFER, GP.buf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, ptr));
        gl.enableVertexAttribArray(GP.ap); gl.vertexAttribPointer(GP.ap, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(GP.auv); gl.vertexAttribPointer(GP.auv, 2, gl.FLOAT, false, 20, 12);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES, 0, (ptr / 5) | 0);
        gl.depthMask(true);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.BLEND);
        if (hadCull) gl.enable(gl.CULL_FACE);
        gl.disableVertexAttribArray(GP.ap);
        gl.disableVertexAttribArray(GP.auv);
      }
    }

    if (gl2 && typeof vfGl2VaoEnde === 'function') vfGl2VaoEnde(gl);
  }

  // ---- Kompaktes HUD oben links (BAB A 7, Stau-/Baustellen-/Falschfahrer-Hinweis, KEINE Trick-Banner!) ----
  function vfAutobahnHud() {
    const A = VF.autobahn;
    const u = VF.ui;
    if (!A || !u) return;
    if (!A._hudLast) A._hudLast = {};
    const setT = (el, key, val) => {
      if (el && A._hudLast[key] !== val) { A._hudLast[key] = val; el.textContent = val; }
    };
    setT(u.modus, 'm', vfAbT('Infinite Autobahn') + ' · A 7');
    setT(u.runde, 'r', (A.distM / 1000).toFixed(2) + ' km');
    setT(u.delta, 'd', vfAbT(A.densityLabel));
    if (u.letzte) {
      const fz = vfAbFernzielBei(A, A.s);
      let hinweis = A.onShoulder
        ? vfAbT('Standstreifen')
        : ('A 7 · ' + (fz ? fz.fernziel : 'Hamburg'));
      if (A.wrongWay) {
        hinweis = vfAbT('Falschfahrer!');
      } else {
        if (A.stauActive) {
          hinweis = vfAbT('Stau') + ' · A 7';
        } else if (A.stauDistM < 650) {
          hinweis = vfAbT('Stau') + ' ' + Math.round(A.stauDistM / 10) * 10 + ' m';
        }
        for (let i = 0; i < A.baustellen.length; i++) {
          const b = A.baustellen[i];
          if (b.s0 - A.s > 0 && b.s0 - A.s < 900) {
            hinweis = vfAbT('Baustelle') + ' ' + Math.round((b.s0 - A.s) / 10) * 10 + ' m';
            break;
          }
          if (A.s >= b.s0 && A.s <= b.s1) {
            hinweis = vfAbT('Baustelle') + ' (80)';
            break;
          }
        }
        for (let i = 0; i < A.ausfahrten.length; i++) {
          const ex = A.ausfahrten[i];
          const d = ex.sSplit - A.s;
          if (d > -20 && d < 1100) {
            hinweis = 'AS ' + ex.as + ' ' + ex.name + (d > 25 ? ' · ' + Math.round(d / 10) * 10 + ' m' : '');
            break;
          }
        }
      }
      setT(u.letzte, 'l', hinweis);
    }
    setT(u.beste, 'b', (A.rekordM / 1000).toFixed(2) + ' km');
    if (u.abseits) {
      const hideAb = !VF.abseits || !!VF.hubschrauber;
      if (u.abseits.hidden !== hideAb) u.abseits.hidden = hideAb;
    }

    if (VF.hud && !A._hudLblSet) {
      A._hudLblSet = true;
      const lbls = VF.hud.querySelectorAll('.vf-z .vf-lbl');
      if (lbls[0]) lbls[0].textContent = vfAbT('Distanz');
      if (lbls[1]) lbls[1].textContent = vfAbT('Verkehr');
      if (lbls[2]) lbls[2].textContent = vfAbT('Hinweis');
      if (lbls[3]) lbls[3].textContent = vfAbT('Rekord');
    }
  }

  // ---- Diagnose- & Inspektions-Helfer ----
  function vfAbDebugInfo() {
    const A = typeof VF !== 'undefined' && VF ? VF.autobahn : null;
    if (!A) return null;
    const nextItem = (list, key) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i][key] >= A.s - 20) return list[i];
      }
      return null;
    };
    return {
      seed: A.seed,
      s: Math.round(A.s * 10) / 10,
      q: Math.round(A.lastQ * 100) / 100,
      hPlanDeg: Math.round((A.hPlan || 0) * 180 / Math.PI),
      chunks: A.chunks ? A.chunks.size : 0,
      farChunks: A.farChunks ? A.farChunks.size : 0,
      traffic: A.traffic ? A.traffic.length : 0,
      density: Math.round(A.densityNow * 100) / 100,
      densityLabel: A.densityLabel,
      stauActive: !!A.stauActive,
      wrongWay: !!A.wrongWay,
      slipstream: Math.round((A.slipstreamNow || 0) * 100) / 100,
      overtakes: A.overtakes,
      nextExit: nextItem(A.ausfahrten || [], 'sSplit'),
      nextBaustelle: nextItem(A.baustellen || [], 's0'),
      nextBridge: nextItem(A.bruecken || [], 's'),
      nextRasthof: nextItem(A.rasthofe || [], 'sCenter'),
    };
  }
  if (typeof window !== 'undefined') window.vfAbDebugInfo = vfAbDebugInfo;

  // ---- Start, Start-Slots (P1 / Splitscreen P2 / Multiplayer / Flugzeug), Reset & Beenden ----
  function vfAutobahnStarten(gl, schicht, opts) {
    const seedOpt = opts && opts.seed !== undefined ? opts.seed : undefined;
    const A = vfAbStateNeu(seedOpt);
    if (gl) {
      const zink = typeof vfU3Zink === 'function' ? vfU3Zink() : 0;
      A.res = {
        u3Prog: vfAbU3TerrainProg(gl),
        stdProg: vfAbStdTerrainProg(gl),
        signProg: vfAbSignProg(gl),
        emissiveProg: vfAbEmissiveProg(gl),
        glowProg: vfAbGlowProg(gl),
        rotor: vfAbRotorMeshMake(gl, zink),
        signTexCache: new Map(),
      };
      vfAbChunksAktualisieren(A, gl);
    }
    vfAbPopulateInitialTraffic(A);
    if (schicht) schicht.classList.add('vf-autobahn-aktiv');
    return A;
  }

  function vfAutobahnStartPose(A, slotIdx, isAircraftOpt) {
    const slot = Math.max(0, Number.isFinite(slotIdx) ? (slotIdx | 0) : 0);
    const isAir = isAircraftOpt !== undefined
      ? !!isAircraftOpt
      : !!(typeof VF !== 'undefined' && VF && VF.hubschrauber);

    let sM, qM;
    if (slot === 0) {
      sM = 22;
      qM = VF_AB_SHOULDER_Q;
    } else if (slot === 1) {
      sM = 10;
      qM = isAir ? 2.2 : VF_AB_SHOULDER_Q;
    } else {
      const step = slot - 2;
      if (isAir) {
        sM = 38 + Math.floor(step / 2) * 20;
        qM = (step % 2 === 0) ? VF_AB_SHOULDER_Q : 2.2;
      } else {
        sM = 34 + step * 12;
        qM = VF_AB_SHOULDER_Q;
      }
    }

    if (A && sM + 40 > A.sNext) vfAbVorausBauen(A, sM + 120);
    const sp = A ? vfAbSampleS(A, sM) : null;
    const sc = VF_AB_MASSSTAB;
    if (!sp) {
      return { x: qM * sc, y: -sM * sc, z: 0, h: 0, s: sM, q: qM, idx: Math.max(0, Math.floor(sM / VF_AB_DS)) };
    }
    const zM = vfAbTerrainHeightAt(sp, qM);
    return {
      x: (sp.xM + sp.rx * qM) * sc,
      y: (sp.yM + sp.ry * qM) * sc,
      z: zM * sc,
      h: sp.h,
      s: sM,
      q: qM,
      idx: Math.max(0, Math.floor(sM / VF_AB_DS)),
    };
  }

  function vfAutobahnReset(nr) {
    const A = typeof VF !== 'undefined' && VF ? VF.autobahn : null;
    if (!A) return;
    const isP2 = nr === 2;
    const isAir = !!(typeof VF !== 'undefined' && VF && VF.hubschrauber);
    if (A.exitDialogOpen) {
      A.exitDialogOpen = false;
      if (typeof konsoleFrageZu === 'function') konsoleFrageZu();
    }
    const sCur = isP2 && A.p2Active ? A.p2S : A.s;
    let sReset = Math.max(22, Number.isFinite(sCur) ? sCur : 22);
    // Niemals innerhalb einer Baustelle / Betonwand respawnen!
    const bauAt = vfAbBaustelleBei(A, sReset);
    if (bauAt) {
      const beforeS = bauAt.s0 - bauAt.taperLen - 35;
      sReset = beforeS >= 22 ? beforeS : (bauAt.s1 + 95);
    }
    if (sReset + 60 > A.sNext) vfAbVorausBauen(A, sReset + 160);
    const qReset = (isP2 && isAir) ? 2.2 : VF_AB_SHOULDER_Q;
    const sp = vfAbSampleS(A, sReset);
    const sc = VF_AB_MASSSTAB;

    if (sp) {
      VF.x = (sp.xM + sp.rx * qReset) * sc;
      VF.y = (sp.yM + sp.ry * qReset) * sc;
      VF.h = sp.h;
    }

    A.wrongWayT = 0;
    A.wrongWay = false;
    VF.dyn = { vy: 0, r: 0 };
    VF.abseits = false;
    VF.dp = null;

    if (isAir) {
      const groundZ = vfAbBodenHoehe(VF.x, VF.y, A);
      const planeOff = (VF.flieger && typeof vfFlugBodenZ === 'function')
        ? vfFlugBodenZ(typeof vfFlugSpornWinkel === 'function' ? vfFlugSpornWinkel() : 0)
        : 0;
      VF.z = groundZ + planeOff;
      VF.roll = 0;
      VF.pitch = 0;
      VF.hubLuft = false;
      if (VF.hubWrack && VF.gl && !(VF.gl.isContextLost && VF.gl.isContextLost())) {
        for (const T of VF.hubWrack.teile || []) {
          if (T && T.pu) {
            if (typeof vfGl2VaoWeg === 'function') vfGl2VaoWeg(VF.gl, T.pu);
            if (T.pu.b) VF.gl.deleteBuffer(T.pu.b);
          }
        }
      }
      VF.hubWrack = null;
      VF.flug = (VF.flieger && typeof vfFlugStartFuer === 'function') ? vfFlugStartFuer(VF.h) : null;
      if (typeof showHudToast === 'function') showHudToast(vfAbT('Zurück auf dem Randstreifen'));
      return;
    }

    A.traffic = A.traffic.filter((c) => Math.abs(c.s - sReset) > 45 || c.dir < 0);
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.state) physEngine.state.speedKmh = 0;
    if (VF.lp) { VF.lp.vx = 0; VF.lp.vy = 0; }
    if (VF.moto && typeof vfMotoResetState === 'function') vfMotoResetState(VF.moto);
    if (typeof showHudToast === 'function') showHudToast(vfAbT('Zurück auf dem Randstreifen'));
  }

  function vfAutobahnBeenden(gl) {
    const A = typeof VF !== 'undefined' && VF ? VF.autobahn : null;
    if (A && A.exitDialogOpen && typeof konsoleFrageZu === 'function') {
      A.exitDialogOpen = false;
      konsoleFrageZu();
    }
    if (typeof VF !== 'undefined' && VF && VF.schicht) VF.schicht.classList.remove('vf-autobahn-aktiv');
    if (A && gl && !(gl.isContextLost && gl.isContextLost())) {
      A.chunks.forEach((ch) => vfAbChunkFrei(gl, ch));
      A.chunks.clear();
      if (A.farChunks) {
        A.farChunks.forEach((fc) => { if (fc && fc.tBuf) gl.deleteBuffer(fc.tBuf); });
        A.farChunks.clear();
      }
      if (A.res) {
        if (A.res.signTexCache) A.res.signTexCache.forEach((tx) => { if (tx) gl.deleteTexture(tx); });
        if (A.res.u3Prog && A.res.u3Prog.p) gl.deleteProgram(A.res.u3Prog.p);
        if (A.res.stdProg && A.res.stdProg.p) gl.deleteProgram(A.res.stdProg.p);
        if (A.res.signProg && A.res.signProg.p) gl.deleteProgram(A.res.signProg.p);
        if (A.res.emissiveProg && A.res.emissiveProg.p) gl.deleteProgram(A.res.emissiveProg.p);
        if (A.res.rotor && A.res.rotor.buf) gl.deleteBuffer(A.res.rotor.buf);
        if (A.res.glowProg) {
          if (A.res.glowProg.buf) gl.deleteBuffer(A.res.glowProg.buf);
          if (A.res.glowProg.p) gl.deleteProgram(A.res.glowProg.p);
        }
      }
    }
    if (typeof VF !== 'undefined' && VF) VF.autobahn = null;
  }
