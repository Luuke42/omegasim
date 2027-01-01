  // ============ INFINITE AUTOBAHN - BAB A 7 (Flensburg <-> Fuessen, endlos prozedural) ====
  //
  // Features:
  //   1. Endlos prozedurale 2x3-spurige deutsche Bundesautobahn BAB A 7 (962 km Flensburg -> Fuessen
  //      mit nahtloser Nord-Rueckfahrt) inkl. 3,40 m Standstreifen, sanften Hochgeschwindigkeitskurven
  //      (R = 520..1450 m) mit eigenstaendiger Querneigung je Richtungsfahrbahn und sanften Mittelgebirgs-Huegeln.
  //   2. Sichtbare 3-spurige Gegenfahrbahn auf gleicher Hoehenebene ueber schlanken Mittelstreifen
  //      mit reduziertem Blendschutz, klaren Fahrbahnmarkierungen, wenig Gegenverkehr & leuchtenden Scheinwerfern.
  //   3. Authentisches deutsches Rechtsfahrgebot: ~67 % Verkehr rechts (Lkw/Bus/Transporter 82..95 km/h,
  //      Pkw 98..122 km/h), ~26 % schneller in der Mitte (132..168 km/h), ~7 % sehr schnell links
  //      (195..255 km/h), inkl. Ueberholmanoevern, Wiedereinordnen nach rechts, dynamischen Verkehrswellen
  //      (Wenig / Mittel / Sehr viel), Baustellen-Einfaedeln & OBB-Kollision.
  //   4. Echte BAB A 7 Anschlussstellen alle 2,4..3,6 km mit authentischer StVO/DIN-Beschilderung:
  //      1000 m Ankuendigungstafel (Z.448), 500 m Vorwegweiser-Schilderbruecke (Z.449), 300/200/100 m
  //      Ankuendigungsbaken (Z.450), Ausfahrt-Schilderbruecke (Z.332), Teilungsinsel-Ausfahrtschild (Z.333)
  //      und Entfernungstafeln (Z.453) mit blauem A 7 Sechseck und E 45 Plakette.
  //   5. 100 % deterministische Weltgenerierung je Seed fuer Multiplayer-Sync, volle Splitscreen-P2-
  //      Unterstuetzung, Hubschrauber-/Drohnen-/Flugzeug-Luftschritt und Multi-Actor-Chunk-Streaming.

  const VF_AB_MASSSTAB = 1.845;          // 1:1 Welt-Einheiten je Meter (identisch zu echten Strecken & Infinite Rallye)
  const VF_AB_DS = 5.0;                  // 5 m Stuetzpunktabstand entlang der Mittellinie
  const VF_AB_CHUNK_N = 32;              // 32 Segmente je Chunk = 160 m Chunklaenge
  const VF_AB_CHUNKS_VOR = 4;            // 4 Chunks voraus (~640 m freie Sichtweite am Boden)
  const VF_AB_CHUNKS_HINTEN = 2;         // 2 Chunks hinter dem Spieler (~320 m fuer Rueckspiegel)
  const VF_AB_CHUNKS_VOR_LUFT = 5;       // 5 Chunks voraus (~800 m Horizont im Flugmodus)
  const VF_AB_CHUNKS_HINTEN_LUFT = 3;    // 3 Chunks hinterher im Flugmodus
  const VF_AB_DEFAULT_SEED = 0x00A7F707; // Deterministischer Standard-Seed fuer BAB A 7
  const VF_AB_REKORD_STORE = 'omegasim-vf-autobahn-rekord';

  // Querschnitt der deutschen 3-spurigen Autobahn (in Metern, q > 0 = RECHTS, q < 0 = LINKS):
  //   Gegenfahrbahn:  q = -25.6 .. -11.2 (3 Spuren + Standstreifen, eigene Querneigung auf gleicher Hoehe)
  //   Mittelstreifen: q = -11.2 .. -7.6  (flaches Gruen + schlanke W-Profil-Schutzplanken bei -7.85 / -10.95)
  //   Spur 3 (Links): q = -7.00 .. -3.35 (Mitte -5.175)
  //   Spur 2 (Mitte): q = -3.35 .. +0.30 (Mitte -1.525)
  //   Spur 1 (Rechts):q = +0.30 .. +4.05 (Mitte +2.175)
  //   Standstreifen:  q = +4.05 .. +7.45 (Mitte +5.75, 3,40 m breit, Startposition)
  //   Leitplanke R:   q = +8.10          (oeffnet sich weich an Ausfahrten)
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
    // Wenn genau bei Fuessen (idx === n - 1), geht es danach Richtung Norden weiter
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
      // Sichtbare Gegenfahrbahn links + Hauptfahrbahn rechts
      + '<polygon points="104,102 132,102 2,180 0,180 0,152" fill="url(#abRd)" opacity="0.92"/>'
      + '<polygon points="138,102 186,102 318,180 36,180" fill="url(#abRd)"/>'
      + '<polygon points="177,102 186,102 318,180 264,180" fill="#272b33"/>'
      + '<line x1="177" y1="102" x2="264" y2="180" stroke="#f0f2f5" stroke-width="2.4"/>'
      + '<line x1="160" y1="102" x2="184" y2="180" stroke="#e4e8ee" stroke-width="1.6" stroke-dasharray="10,10"/>'
      + '<line x1="147" y1="102" x2="108" y2="180" stroke="#e4e8ee" stroke-width="1.6" stroke-dasharray="10,10"/>'
      + '<line x1="138" y1="102" x2="36" y2="180" stroke="#cfd6de" stroke-width="2.1"/>'
      // Blaue BAB A 7 Schilderbruecke mit Sechseck
      + '<rect x="86" y="52" width="148" height="24" rx="2" fill="#0b4a99" stroke="#eef4ff" stroke-width="1.5"/>'
      + '<polygon points="97,64 102,58 112,58 117,64 112,70 102,70" fill="#0b4a99" stroke="#ffffff" stroke-width="1.2"/>'
      + '<text x="107" y="67" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="9" font-weight="900">7</text>'
      + '<rect x="124" y="57" width="98" height="5" rx="1" fill="#ffffff" opacity="0.9"/>'
      + '<rect x="124" y="66" width="70" height="4" rx="1" fill="#cfe4ff" opacity="0.82"/>'
      + '<line x1="94" y1="76" x2="94" y2="112" stroke="#8a96a3" stroke-width="2.5"/>'
      + '<line x1="226" y1="76" x2="226" y2="112" stroke="#8a96a3" stroke-width="2.5"/>'
      // Gegenverkehr Scheinwerfer links
      + '<circle cx="62" cy="138" r="2.2" fill="#fff5cc"/><circle cx="70" cy="138" r="2.2" fill="#fff5cc"/>'
      // Verkehr vor allem rechts, schneller Mitte, selten links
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
  function vfAbHillY(sM, seedOff) {
    // Sanfte deutsche Mittelgebirgs-Autobahn (z.B. Kasseler Berge auf der A 7, max. ca. +-4.5 % Steigung)
    const p = sM + seedOff;
    const y = Math.sin(p * 0.00145) * 14.5
      + Math.sin(p * 0.00315 + 1.4) * 7.8
      + Math.cos(p * 0.00072 + 2.6) * 12.0;
    const fade = vfAbSmooth(0, 260, sM);
    return y * fade;
  }

  // ---- 100 % Deterministischer Strecken-Zustand (getrennte PRNG-Streams fuer Welt & Verkehr!) ----
  function vfAbStateNeu(seedOpt) {
    const seed = vfAbHashSeed(seedOpt);
    // Getrennte deterministische PRNG-Streams garantieren bit-identische Kurven, Huegel,
    // Ausfahrten, Baustellen, Bruecken & Schilderbruecken auf allen Multiplayer-Clients!
    const initRng = vfAbPrng((seed ^ 0x11a70001) >>> 0);
    const curveRng = vfAbPrng((seed ^ 0x22a70002) >>> 0);
    const exitRng = vfAbPrng((seed ^ 0x33a70003) >>> 0);
    const bauRng = vfAbPrng((seed ^ 0x44a70004) >>> 0);
    const brueckeRng = vfAbPrng((seed ^ 0x55a70005) >>> 0);
    const gantryRng = vfAbPrng((seed ^ 0x66a70006) >>> 0);
    const trafficRng = vfAbPrng((seed ^ 0x77a70007) >>> 0);

    let rekordM = 0;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        rekordM = Math.max(0, parseFloat(localStorage.getItem(VF_AB_REKORD_STORE)) || 0);
      }
    } catch (e) { rekordM = 0; }

    const A = {
      seed,
      rng: trafficRng,         // Abwaertskompatibler Alias fuer Verkehrs-RNG
      curveRng,
      exitRng,
      bauRng,
      brueckeRng,
      gantryRng,
      trafficRng,
      hillOff: initRng() * 6000,
      pts: [],
      sNext: 0,
      xCur: 0,
      yCur: 0,
      hCur: 0,                 // Radiant (0 = Norden / -Z)
      kappaCur: 0,
      curvePlan: [],           // { s0, s1, kappaMax }
      curveBuiltTo: 0,
      baustellen: [],          // { id, s0, s1, side (+1 rechts, -1 links), taperLen }
      baustelleNextS: 3050 + Math.round(bauRng() * 350),
      ausfahrten: [],          // { id, as, name, kmA7, direction, fernziel, fernziel2, distKm1, distKm2, sStart, sSplit, sEnd, passed }
      ausfahrtNextS: 2180 + Math.round(exitRng() * 180), // Erste A 7 Ausfahrt nach ~2.2 km fuer schnelle Sichtbarkeit!
      ausfahrtStep: 0,         // Start bei AS 2 Flensburg -> Sueden Richtung Fuessen -> nahtlos Nord
      bruecken: [],            // { s }
      brueckeNextS: 440 + Math.round(brueckeRng() * 140),
      gantries: [],            // { s, kind, title, sub, asNum, fernziel, fernziel2, side }
      gantryNextS: 220,
      roadsideSigns: [],       // { s, kind, asNum, title, sub, fernziel, fernziel2, distKm1, distKm2, qOff }
      roadsideInit: false,
      chunks: new Map(),
      u3Stand: 0,
      res: null,
      traffic: [],
      trafficIdSeq: 1,
      trafficPhase: initRng() * Math.PI * 2,
      densityNow: 0.50,
      densityLabel: 'Mittel',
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
      lastQ: VF_AB_SHOULDER_Q,
      onShoulder: true,
      isAirborne: false,
      // Spieler 2 (Splitscreen) Zustand
      p2Active: false,
      p2S: 10,
      p2Idx: 2,
      p2Q: VF_AB_SHOULDER_Q,
      p2PrevQ: VF_AB_SHOULDER_Q,
      p2PrevX: null,
      p2PrevY: null,
      p2OnShoulder: true,
      p2RumbleCooldown: 0,
      baustelleWarned: new Set(),
      ausfahrtWarned: new Set(),
      hudEl: null,
    };

    // Fruehe Entfernungstafel (Zeichen 453) direkt nach dem Start bei s = 460 m (A 7 / E 45 Richtung Hamburg / Hannover)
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
        // Erste 340 m gerade zum sicheren Losfahren vom Standstreifen oder Start mit Flugzeug
        A.curvePlan.push({ s0, s1: 340, kappaMax: 0 });
        A.curveBuiltTo = 340;
        continue;
      }
      // Abwechselnd lange Geraden (380..840 m) und sanfte Hochgeschwindigkeitskurven (R = 540..1460 m)
      const isCurve = rng() < 0.52;
      if (!isCurve) {
        const len = 380 + rng() * 460;
        A.curvePlan.push({ s0, s1: s0 + len, kappaMax: 0 });
        A.curveBuiltTo = s0 + len;
      } else {
        const len = 360 + rng() * 420;
        const dir = rng() < 0.5 ? 1 : -1;
        const radius = 540 + rng() * 920;
        A.curvePlan.push({ s0, s1: s0 + len, kappaMax: dir / radius });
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
    // Strikt azyklische Planungs-Kaskade mit gestaffeltem Vorlauf -> 100 % schrittweiten-unabhaengige Deterministik!
    //   1. Ausfahrten (+3600 m) -> 2. Baustellen (+1200 m) -> 3. Bruecken (+900 m) -> 4. Regulaere Schilderbruecken (+600 m)
    const gLenBefore = A.gantries.length;

    // 1. Echte BAB A 7 Anschlussstellen alle 2.4..3.6 km (erste bereits bei ~2.2 km!)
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
        passed: false,
      };
      A.ausfahrten.push(ex);

      // Zeichen 448: 1000 m Ankuendigungstafel rechts am Rand
      A.roadsideSigns.push({
        s: sSplit - 1000,
        kind: 'exit1000',
        asNum: ex.as,
        title: ex.name,
        sub: '1000 m',
        qOff: 9.15,
      });

      // Zeichen 449: 500 m Vorwegweiser Schilderbruecke (A 7 Fernziel geradeaus + Ausfahrt rechts)
      A.gantries.push({
        s: sSplit - 500,
        kind: 'exit500',
        asNum: ex.as,
        title: ex.name,
        sub: '500 m',
        fernziel: ex.fernziel,
        fernziel2: ex.fernziel2,
      });

      // Zeichen 332: Ausfahrt Schilderbruecke bei sSplit - 80 m
      A.gantries.push({
        s: sSplit - 80,
        kind: 'exitNow',
        asNum: ex.as,
        title: ex.name,
        sub: 'Ausfahrt',
        fernziel: ex.fernziel,
        fernziel2: ex.fernziel2,
      });

      // Zeichen 333: Klassisches blaues Ausfahrtschild sauber in der Sperrflaeche an der Teilungsinsel (q = 8.75 m)
      A.roadsideSigns.push({
        s: sSplit + 92,
        kind: 'exitGore',
        asNum: ex.as,
        title: ex.name,
        sub: 'Ausfahrt',
        qOff: 8.75,
        isGore: true,
      });

      // Zeichen 453: Entfernungstafel ~340 m nach der Ausfahrt fuer die naechsten Fernziele
      const nextInfo = vfAbA7ExitAtStep(A.ausfahrtStep);
      A.roadsideSigns.push({
        s: ex.sEnd + 340,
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
    while (A.baustelleNextS < bisS + 1200) {
      const s0 = A.baustelleNextS;
      const len = 540 + Math.round(A.bauRng() * 260);
      let clash = false;
      for (let i = 0; i < A.ausfahrten.length; i++) {
        const ex = A.ausfahrten[i];
        if (s0 + len + 670 > ex.sSplit && s0 - 360 < ex.sEnd + 160) { clash = true; break; }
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
      A.baustelleNextS = s0 + len + 2600 + Math.round(A.bauRng() * 1600);
    }

    // 3. Autobahn-Ueberfuehrungsbruecken (haengen nur von Ausfahrten & Baustellen-Schildern ab)
    while (A.brueckeNextS < bisS + 900) {
      const sb = A.brueckeNextS;
      let clash = false;
      for (let i = 0; i < A.ausfahrten.length; i++) {
        if (sb > A.ausfahrten[i].sStart - 100 && sb < A.ausfahrten[i].sEnd + 100) { clash = true; break; }
      }
      for (let i = 0; !clash && i < A.gantries.length; i++) {
        if (A.gantries[i].kind !== 'highway' && Math.abs(A.gantries[i].s - sb) < 95) { clash = true; break; }
      }
      if (!clash) A.bruecken.push({ s: sb });
      A.brueckeNextS = sb + 1350 + Math.round(A.brueckeRng() * 950);
    }

    // 4. Regulaere BAB A 7 Fernziel-Schilderbruecken zwischen Ausfahrten (haengen nur von 1..3 ab)
    while (A.gantryNextS < bisS + 600) {
      const sg = A.gantryNextS;
      let clash = false;
      for (let i = 0; i < A.gantries.length; i++) {
        if (Math.abs(A.gantries[i].s - sg) < 340) { clash = true; break; }
      }
      for (let i = 0; !clash && i < A.bruecken.length; i++) {
        if (Math.abs(A.bruecken[i].s - sg) < 95) { clash = true; break; }
      }
      if (!clash) {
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
      A.gantryNextS = sg + 1150 + Math.round(A.gantryRng() * 480);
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
      if (sM >= ex.sStart && sM <= ex.sEnd) return ex;
    }
    return null;
  }
  function vfAbAusfahrtBreite(ex, sM) {
    if (!ex || sM < ex.sStart || sM > ex.sEnd) return 0;
    if (sM < ex.sSplit) {
      return 4.2 * vfAbSmooth(ex.sStart, ex.sSplit, sM);
    }
    const t = vfAbClamp((sM - ex.sSplit) / Math.max(1, ex.sEnd - ex.sSplit), 0, 1);
    return 4.2 + 14.5 * t * t;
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

    // Bei weitem Abflug (Heli/Flugzeug), Splitscreen-Abstand oder Randkontakt globale Grobsuche + Feinscan!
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

    // 2 Newton-Raphson-Iterationen fuer millimetergenaue Orthogonalprojektion (Roundtrip < 0.005 m!)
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
    // Hauptfahrbahn & Gegenfahrbahn liegen auf gleicher Hoehenebene (jeweils eigene Querneigung),
    // damit die Gegenfahrbahn auch in Kurven jederzeit klar ueber den Mittelstreifen sichtbar bleibt!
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
      // Gegenfahrbahn mit eigener Querneigung um Mittelachse q = -18.4 m
      yM = p.zM + (qM + 18.4) * p.bank;
    } else if (qM > -11.0 && qM < -7.8) {
      // Flacher Gruen-Mittelstreifen (+0.06 m) fuer uneingeschraenkte Sicht auf die Gegenfahrbahn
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

  // Exakte Boden-/Strassenhoehe in OmegaSim-Welteinheiten (fuer vfLuftBodenZ -> Heli/Drohne/Flugzeug!)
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

  // Multiplayer-Koordinatenhelfer (97c-internet.js): Welt (x, y[, h]) <-> A 7 Spline (sM, qM[, dh])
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

  // ---- Geometrie-Hilfsfunktionen (Fachwerk-Portale, Brueckenpfeiler, W-Profil-Planken, Warnanhaenger) ----
  function vfAbQuad6(arr, a, b, c, d, col) {
    const r = col[0], g = col[1], bl = col[2];
    arr.push(
      a[0], a[1], a[2], r, g, bl, b[0], b[1], b[2], r, g, bl, c[0], c[1], c[2], r, g, bl,
      a[0], a[1], a[2], r, g, bl, c[0], c[1], c[2], r, g, bl, d[0], d[1], d[2], r, g, bl
    );
  }
  function vfAbBox6(arr, cx, cy, cz, fx, fz, rx, rz, hw, hh, hl, col, colTop) {
    const ct = colTop || col;
    const p = (sx, sy, sz) => [
      cx + rx * sx * hw + fx * sz * hl,
      cy + sy * hh,
      cz + rz * sx * hw + fz * sz * hl,
    ];
    const p000 = p(-1, -1, -1), p100 = p(1, -1, -1), p101 = p(1, -1, 1), p001 = p(-1, -1, 1);
    const p010 = p(-1, 1, -1), p110 = p(1, 1, -1), p111 = p(1, 1, 1), p011 = p(-1, 1, 1);
    vfAbQuad6(arr, p010, p110, p111, p011, ct);
    vfAbQuad6(arr, p001, p101, p111, p011, col);
    vfAbQuad6(arr, p100, p000, p010, p110, col);
    vfAbQuad6(arr, p000, p001, p011, p010, col);
    vfAbQuad6(arr, p101, p100, p110, p111, col);
  }
  // Gefaste Strebe zwischen zwei 3D-Punkten (fuer Stahlfachwerk-Schilderbruecken)
  function vfAbStrut6(arr, a, b, rad, fx, fz, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    // Zwei orthogonale Quervektoren
    let px = uy * fz - uz * 0, py = uz * fx - ux * fz, pz = ux * 0 - uy * fx;
    const pl = Math.hypot(px, py, pz);
    if (pl > 1e-4) { px /= pl; py /= pl; pz /= pl; } else { px = 0; py = 1; pz = 0; }
    const qx = fx * rad, qy = 0, qz = fz * rad;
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
  function vfAbPlankeSeg(arr, x0, y0, z0, x1, y1, z1, qx, qz, sc, lowProfile) {
    const u = (lowProfile ? 0.34 : 0.42) * sc;
    const o = (lowProfile ? 0.64 : 0.76) * sc;
    const depth = (lowProfile ? 0.11 : 0.14) * sc;
    if (typeof vfU3Planke === 'function') {
      const zinkCol = (typeof VF !== 'undefined' && VF && VF.u3) ? null : [0.68, 0.70, 0.73];
      vfU3Planke(arr, x0, y0, z0, x1, y1, z1, qx, qz, u, o, depth, zinkCol);
    } else {
      const c = [0.68, 0.70, 0.73];
      vfAbQuad6(arr, [x0, y0 + u, z0], [x1, y1 + u, z1], [x1, y1 + o, z1], [x0, y0 + o, z0], c);
    }
  }

  // ---- Authentische deutsche StVO / DIN-Autobahnschilder (High-DPI Canvas-Texturen, BAB A 7!) ----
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

  // Offizielles deutsches Autobahn-Nummernschild (blaues Sechseck mit weissem Rand & fetter "7")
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

  // Offizielles gruenes Europastrassen-Schild (E 45 - die BAB A 7 ist Teil der E 45!)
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

  // Offizielles weisses Ausfahrt-Gabelsymbol (StVO)
  function vfAbDrawExitForkIcon(ctx, x, y, sz) {
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    const sw = sz * 0.14;
    // Senkrechter Hauptpfeil
    ctx.fillRect(x + sz * 0.18, y + sz * 0.24, sw, sz * 0.70);
    ctx.beginPath();
    ctx.moveTo(x + sz * 0.18 + sw * 0.5, y + sz * 0.02);
    ctx.lineTo(x + sz * 0.18 + sw * 1.9, y + sz * 0.30);
    ctx.lineTo(x + sz * 0.18 - sw * 0.9, y + sz * 0.30);
    ctx.closePath();
    ctx.fill();
    // Abzweigender Pfeil nach rechts oben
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

  // Offizieller AS-Kreis (weisser Kreis mit dunkelblauer Ausfahrtnummer)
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

  // DIN-Pfeil (geradeaus oder schraeg nach rechts oben)
  function vfAbDrawDinArrow(ctx, x, yBot, h, angledRight) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    if (angledRight) {
      // Schraeger Ausfahrt-Pfeil nach rechts oben (~38 deg)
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

  // Auto-Fit-Schrift fuer lange deutsche Ortsnamen (z.B. "Rothenburg ob der Tauber")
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
    else if (kind === 'exit1000' || kind === 'distance') { cw = 640; ch = 400; }
    else if (kind === 'exitGore') { cw = 512; ch = 256; }

    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');

    if (kind === 'baustelle') {
      // Gelbe Baustellen-Warnbruecke mit StVO-Warndreieck (Z.123), 80er-Tempolimit (Z.274) & Spurverengungs-Grafik
      ctx.fillStyle = '#f2c12e';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 14, 14, cw - 28, ch - 28, 22);
      ctx.strokeStyle = '#14171c';
      ctx.lineWidth = 14;
      ctx.stroke();

      // Rotes Warndreieck links (Z.123)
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

      // Tempolimit 80 rechts (Z.274)
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d32f2f';
      ctx.lineWidth = 20;
      ctx.beginPath(); ctx.arc(872, 166, 86, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#141414';
      ctx.font = '900 94px "Bahnschrift", "DIN Alternate", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('80', 872, 172);

      // Text Mitte + Spurverengungs-Piktogramm
      ctx.fillStyle = '#14171c';
      vfAbFitText(ctx, title || 'BAUSTELLE', 512, 92, 460, 68, 42, '900', 'center');
      vfAbFitText(ctx, sub || 'SPURVERENGUNG', 512, 162, 460, 42, 26, '800', 'center');

      // Authentische 3-Spur-Einfaedelgrafik unten Mitte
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
      // Offizielle hochformatige Zeichen 450 Ankuendigungsbake (300 m / 200 m / 100 m)
      const nBar = kind === 'baken3' ? 3 : kind === 'baken2' ? 2 : 1;
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 10, 10, cw - 20, ch - 20, 16);
      ctx.strokeStyle = '#0b4a99';
      ctx.lineWidth = 14;
      ctx.stroke();
      // Entfernungsangabe oben
      ctx.fillStyle = '#0b4a99';
      ctx.font = '900 72px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((nBar * 100) + ' m', cw * 0.5, 86);
      // 3, 2 oder 1 diagonale blaue Balken nach links unten (zur Fahrbahn hin abfallend!)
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
      // Zeichen 448: 1000 m Ankuendigungstafel (rechts neben der Fahrbahn)
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 14, 14, cw - 28, ch - 28, 22);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();

      vfAbDrawExitForkIcon(ctx, 42, 38, 92);
      vfAbDrawAsCircle(ctx, 194, 84, 42, info.asNum);

      // Kleines A 7 Sechseck rechts oben als Orientierung
      vfAbDrawA7Hexagon(ctx, cw - 92, 82, 92, 56);

      // Ortsname gross in der Mitte
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, title || 'Flensburg', cw * 0.5, 206, cw - 84, 62, 34, '900', 'center');

      // Weisse Trennlinie + 1000 m unten
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(40, 272, cw - 80, 6);
      vfAbFitText(ctx, sub || '1000 m', cw * 0.5, 330, cw - 80, 62, 42, '900', 'center');
    } else if (kind === 'exitGore') {
      // Zeichen 333: Klassisches blaues Ausfahrtschild an der Teilungsinsel (Sperrflaeche)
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
      // Zeichen 453: Entfernungstafel nach der Ausfahrt (A 7 Sechseck + E 45 + 2 Fernziele mit km)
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
      // Zeichen 449 (500 m Vorwegweiser) & Zeichen 332 (Ausfahrt-Schilderbruecke): authentisch 2-teilig!
      ctx.fillStyle = '#0b4a99';
      ctx.fillRect(0, 0, cw, ch);
      vfAbDrawRoundRect(ctx, 12, 12, cw - 24, ch - 24, 20);
      ctx.strokeStyle = '#f5f7fa';
      ctx.lineWidth = 12;
      ctx.stroke();

      const splitX = 636;
      // Vertikale weisse Trennlinie zwischen Durchgangsfahrbahn (links) und Ausfahrt (rechts)
      ctx.fillStyle = '#f5f7fa';
      ctx.fillRect(splitX - 5, 16, 10, ch - 32);

      // LINKER/MITTLERER BEREICH: BAB A 7 Sechseck + naechste Fernziele + 3 gerade Pfeile
      vfAbDrawA7Hexagon(ctx, 102, 92, 118, 72);
      vfAbDrawE45Badge(ctx, 44, 152, 116, 54);
      ctx.fillStyle = '#ffffff';
      vfAbFitText(ctx, info.fernziel || 'Hannover', 184, 88, splitX - 214, 62, 36, '900', 'left');
      if (info.fernziel2) {
        ctx.fillStyle = '#d8e9ff';
        vfAbFitText(ctx, info.fernziel2, 184, 162, splitX - 214, 46, 28, '800', 'left');
      }
      // 3 geradeaus-Pfeile ueber Spur 3, Spur 2 und Spur 1
      vfAbDrawDinArrow(ctx, 132, 344, 108, false);
      vfAbDrawDinArrow(ctx, 326, 344, 108, false);
      vfAbDrawDinArrow(ctx, 518, 344, 108, false);

      // RECHTER BEREICH: Ausfahrt-Gabelsymbol / AS-Kreis + echter A 7 Ortsname + 500 m oder Ausfahrt + Schraegpfeil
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
      // Regulaere BAB A 7 Schilderbruecke (Sechseck 7 + E 45 + 2 echte A 7 Fernziele + 3 gerade Pfeile)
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

  // ---- Photorealistische Autobahn-Terrain-Shader (Ultra PBR + Quality/Perf Fallback) ----
  const VF_AB_TERR_STRIDE = 12;

  function vfAbMarkingsGlsl() {
    // Praezise deutsche StVO-Autobahnmarkierungen (Haupt- & Gegenfahrbahn, Spurrillen, Standstreifen, Ausfahrt-Sperrflaeche, Baustelle gelb)
    return ''
      + 'vec4 abRoadEval(float q, float s, float bau, float exW, float exSplit, float gr, float n2, float n3){'
      + ' float rMax = 7.65 + exW;'
      + ' float isMain = smoothstep(-7.75, -7.52, q) * (1.0 - smoothstep(rMax - 0.18, rMax + 0.08, q));'
      + ' float isOnc = smoothstep(-25.85, -25.60, q) * (1.0 - smoothstep(-11.35, -11.10, q));'
      + ' float isRoad = clamp(max(isMain, isOnc) * (1.0 - gr), 0.0, 1.0);'
      + ' float rut = exp(-pow((q + 5.175) * 0.95, 2.0)) + exp(-pow((q + 1.525) * 0.95, 2.0)) + exp(-pow((q - 2.175) * 0.95, 2.0));'
      + ' rut += 0.78 * (exp(-pow((q + 13.025) * 0.95, 2.0)) + exp(-pow((q + 16.675) * 0.95, 2.0)) + exp(-pow((q + 20.375) * 0.95, 2.0)));'
      + ' float isShdMain = smoothstep(4.02, 4.24, q) * (1.0 - smoothstep(7.35, 7.65, q)) * (exSplit < 0.0 ? 1.0 : (1.0 - smoothstep(0.0, 6.0, exSplit)));'
      + ' float isShdOnc = smoothstep(-25.60, -25.30, q) * (1.0 - smoothstep(-22.45, -22.20, q));'
      + ' float isShoulder = max(isShdMain, isShdOnc);'
      + ' float fw = max(fwidth(q), 0.025);'
      + ' float dash18 = smoothstep(0.0, 0.22, mod(s, 18.0)) * (1.0 - smoothstep(5.78, 6.0, mod(s, 18.0)));'
      + ' float dashExit = smoothstep(0.0, 0.18, mod(s, 6.0)) * (1.0 - smoothstep(2.82, 3.0, mod(s, 6.0)));'
      // Hauptfahrbahn-Markierungen
      + ' float lLeft = 1.0 - smoothstep(0.12, 0.12 + fw, abs(q + 7.00));'
      + ' float lMid1 = (1.0 - smoothstep(0.08, 0.08 + fw, abs(q + 3.35))) * dash18;'
      + ' float lMid2 = (1.0 - smoothstep(0.08, 0.08 + fw, abs(q - 0.30))) * dash18;'
      + ' float exitBreak = (exW > 0.35 && exSplit < 0.0) ? dashExit : 1.0;'
      + ' float lRight = (1.0 - smoothstep(0.15, 0.15 + fw, abs(q - 4.05))) * exitBreak;'
      + ' float lRampEdge = exW > 0.5 ? (1.0 - smoothstep(0.13, 0.13 + fw, abs(q - (7.45 + exW - 0.45)))) : 0.0;'
      // Ausfahrt-Sperrflaeche (weisse Schraffur zwischen Hauptfahrbahn und abzweigender Rampe)
      + ' float gore = 0.0;'
      + ' if (exSplit > 0.0 && exW > 4.2) {'
      + '  float g0 = 7.45, g1 = 7.45 + min(exW - 3.6, 8.0);'
      + '  if (q > g0 && q < g1) {'
      + '   float edge = max(1.0 - smoothstep(0.13, 0.13 + fw, abs(q - g0)), 1.0 - smoothstep(0.13, 0.13 + fw, abs(q - g1)));'
      + '   float hatch = smoothstep(0.42, 0.52, fract((s - q * 1.4) * 0.28));'
      + '   gore = max(edge, hatch * 0.85);'
      + '  }'
      + ' }'
      // Klar sichtbare weisse Gegenfahrbahn-Markierungen (3 Spuren + Standstreifen)
      + ' float oL = 1.0 - smoothstep(0.12, 0.12 + fw, abs(q + 11.55));'
      + ' float oM1 = (1.0 - smoothstep(0.085, 0.085 + fw, abs(q + 14.85))) * dash18;'
      + ' float oM2 = (1.0 - smoothstep(0.085, 0.085 + fw, abs(q + 18.50))) * dash18;'
      + ' float oR = 1.0 - smoothstep(0.15, 0.15 + fw, abs(q + 22.25));'
      + ' float whiteLine = clamp(max(max(max(lLeft, lRight), max(lMid1, lMid2)), max(max(lRampEdge, gore), max(max(oL, oR), max(oM1, oM2)))), 0.0, 1.0);'
      // Gelbe Baustellen-Markierungen (nur Hauptfahrbahn)
      + ' float abau = abs(bau); float yellowLine = 0.0;'
      + ' if (abau > 0.08 && q > -8.0) {'
      + '  float shift = bau > 0.0 ? -1.45 * abau : 1.45 * abau;'
      + '  float y1 = 1.0 - smoothstep(0.11, 0.11 + fw, abs(q - (-6.85 + shift)));'
      + '  float y2 = (1.0 - smoothstep(0.08, 0.08 + fw, abs(q - (-3.35 + shift)))) * dash18;'
      + '  float y3 = 1.0 - smoothstep(0.11, 0.11 + fw, abs(q - (0.35 + shift)));'
      + '  yellowLine = clamp(max(y1, max(y2, y3)) * smoothstep(0.08, 0.35, abau), 0.0, 1.0);'
      + '  whiteLine *= (1.0 - 0.55 * abau);'
      + ' }'
      + ' float wear = 0.82 + 0.18 * n2;'
      + ' return vec4(isRoad, whiteLine * wear * isRoad, yellowLine * wear * isRoad, clamp(rut * 0.48 + isShoulder * 0.45, 0.0, 1.0));'
      + '}';
  }

  function vfAbU3TerrainProg(gl) {
    if (!VF.u3 || (typeof vfU3Leicht === 'function' && vfU3Leicht()) || typeof vfU3Bereit !== 'function' || !vfU3Bereit(gl) || typeof vfU3FlaechenKopf !== 'function') return null;
    try {
      const K = vfU3FlaechenKopf(gl);
      const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 mt; attribute vec2 ex;'
        + 'uniform mat4 m; uniform mat4 schM;'
        + 'varying vec3 vw; varying vec3 vn; varying vec3 vsp; varying vec4 vmt; varying vec2 vex;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vn = n; vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5; vmt = mt; vex = ex; }';
      const fs = K.gem + VF_U3_WIESE_GLSL
        + 'varying vec3 vn; varying vec4 vmt; varying vec2 vex;'
        + 'uniform sampler2D korn; uniform sampler2D gras; uniform samplerCube umwU;'
        + 'uniform float umwAn; uniform float maske; uniform float nass; uniform vec3 mittel;'
        + 'vec3 spiegel(vec3 r, float ra){ if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0)); vec3 h = vonBild(' + (K.lod ? 'textureCubeLodEXT(umwU, r, clamp(log2(ra * ra * 330.0), 0.0, 6.0))' : 'textureCube(umwU, r, 3.0)') + '.rgb); return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))), h, 0.72); }'
        + vfAbMarkingsGlsl()
        + 'void main(){'
        + ' vec3 V = auge - vw; float w = length(V); V /= max(w, 1e-4);'
        + ' vec2 P = vw.xz, R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829);'
        + ' vec4 r1 = texture2D(rausch, P * 0.0123), r2 = texture2D(rausch, P * 0.171 + 0.31), r3 = texture2D(rausch, P * 0.0031 + 0.17);'
        + ' vec3 Ng = normalize(vn), k = karte(vw, 0.0);'
        + ' vec4 ev = abRoadEval(vmt.x, vmt.y, vmt.z, vmt.w, vex.x, vex.y, r2.r, r1.g);'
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
        + ' }'
        + ' if (e > 0.005) {'
        + '  vec4 a1 = texture2D(korn, P * 0.34, -0.7), a2 = texture2D(korn, R * 0.085, -0.7);'
        + '  float shdMain = smoothstep(4.02, 4.30, vmt.x) * (1.0 - smoothstep(7.35, 7.65, vmt.x));'
        + '  float shdOnc = smoothstep(-25.60, -25.30, vmt.x) * (1.0 - smoothstep(-22.45, -22.20, vmt.x));'
        + '  float shd = max(shdMain, shdOnc);'
        + '  float seam = 1.0 - smoothstep(0.0, 0.06, abs(fract(vmt.y * 0.04) - 0.5));'
        + '  vec3 asp = vec3(0.084, 0.086, 0.091) * (a1.r * 0.72 + a2.r * 0.38) * (0.76 + 0.34 * r1.r + 0.24 * r3.g);'
        + '  asp *= mix(1.0, 0.82, clamp(rutS * (1.0 - shd), 0.0, 1.0));'
        + '  asp *= mix(1.0, 1.18, shd);'
        + '  asp *= mix(1.0, 0.58, seam * 0.55);'
        + '  float rAsp = clamp(a1.a * mix(0.84, 0.96, shd) - rutS * 0.14 * (1.0 - shd), 0.36, 0.94);'
        + '  vec2 nAsp = (a1.gb - 0.5) * 0.82 * exp(-w * 0.025) + (a2.gb - 0.5) * 0.14;'
        + '  asp = mix(asp, vec3(0.78, 0.79, 0.77), wl * 0.93);'
        + '  asp = mix(asp, vec3(0.92, 0.68, 0.05), yl * 0.95);'
        + '  rAsp = mix(rAsp, 0.42, max(wl, yl));'
        + '  al = mix(al, asp, e); ra = mix(ra, rAsp, e); f0 = mix(f0, 0.042, e); nd = mix(nd, nAsp, e); hal *= (1.0 - e);'
        + ' }'
        + ' if (nass > 0.01) {'
        + '  float pf = smoothstep(0.48, 0.66, r1.r * 0.55 + r2.g * 0.30 + rutS * 0.35 * e) * nass * (0.20 + 0.80 * e);'
        + '  al *= mix(1.0, 0.54, nass * (0.35 + 0.65 * e));'
        + '  ra = mix(mix(ra, ra * 0.50, nass), 0.05, pf);'
        + '  nd *= (1.0 - 0.52 * nass - 0.45 * pf);'
        + '  mk = max(mk, nass * (0.22 * e + 0.74 * pf));'
        + ' }'
        + ' vec3 N = normalize(Ng + vec3(nd.x, 0.0, nd.y) * max(Ng.y, 0.25));'
        + ' ra = clamp(sqrt(ra * ra + min(w * 0.0005, 0.09)), 0.05, 1.0);'
        + ' float nv = max(dot(N, V), 0.03), nr = dot(N, SONNE), nl = max(nr, 0.0);'
        + ' float ao = unterAuto(vw), so = k.r * (1.0 - autoSchatten(vsp));'
        + ' vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + ' lampen(vw, N, V, nv, ra, f0);'
        + ' vec3 retro = (vec3(0.75, 0.78, 0.82) * wl + vec3(0.95, 0.72, 0.12) * yl) * (lDif * 1.45);'
        + ' vec3 di = al * (sonF * (nl * so) + himF * ((0.55 + 0.45 * N.y) * k.g * ao) + vec3(0.025) * sonF.g + lDif + strahl(vw, N, 0.28)) + retro;'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' float F = fres(f0, nv, ra) * mix(1.0, 0.35, hal);'
        + ' vec3 sp = spiegel(Q, ra) * (F * mix(0.65, 1.0, k.g) * ao * (1.0 - 0.55 * ra)) + lSpe;'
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
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 mt; attribute vec2 ex;'
      + 'uniform mat4 m; varying vec3 vw; varying vec3 vn; varying vec4 vmt; varying vec2 vex;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vn = n; vmt = mt; vex = ex; }';
    const fs = kopf + 'precision highp float; varying vec3 vw; varying vec3 vn; varying vec4 vmt; varying vec2 vex;'
      + 'uniform vec3 aug; uniform vec3 sonne; uniform vec3 himmel; uniform vec3 nebel; uniform float nass; uniform float nacht;'
      + ((!vfGlIst2(gl) && !ext) ? 'float fwidth(float x){ return 0.04; }' : '')
      + vfAbMarkingsGlsl()
      + 'float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'void main(){'
      + ' vec3 V = aug - vw; float w = length(V); V /= max(w, 1e-4);'
      + ' float n2 = hash2(floor(vw.xz * 2.4)); float n3 = hash2(floor(vw.xz * 0.25));'
      + ' vec4 ev = abRoadEval(vmt.x, vmt.y, vmt.z, vmt.w, vex.x, vex.y, n2, n3);'
      + ' float e = ev.r, wl = ev.g, yl = ev.b, rutS = ev.a;'
      + ' vec3 grass = mix(vec3(0.18, 0.30, 0.13), vec3(0.24, 0.34, 0.16), n3);'
      + ' float shdMain = smoothstep(4.02, 4.30, vmt.x) * (1.0 - smoothstep(7.35, 7.65, vmt.x));'
      + ' float shdOnc = smoothstep(-25.60, -25.30, vmt.x) * (1.0 - smoothstep(-22.45, -22.20, vmt.x));'
      + ' float shd = max(shdMain, shdOnc);'
      + ' vec3 asp = vec3(0.175, 0.180, 0.190) * (0.90 + 0.16 * n2) * mix(1.0, 0.86, rutS * (1.0 - shd)) * mix(1.0, 1.12, shd);'
      + ' asp = mix(asp, vec3(0.93, 0.94, 0.91), wl * 0.93);'
      + ' asp = mix(asp, vec3(0.98, 0.76, 0.08), yl * 0.95);'
      + ' vec3 al = mix(grass, asp, e) * mix(1.0, 0.65, nass * e);'
      + ' vec3 N = normalize(vn); vec3 S = normalize(vec3(0.45, 0.76, 0.36));'
      + ' float nl = max(dot(N, S), 0.0);'
      + ' vec3 lit = al * (sonne * nl * 0.85 + himmel * 0.42);'
      + ' if (nacht > 0.15) { float hl = exp(-w * 0.011) * (0.35 + 1.1 * max(wl, yl)); lit += al * vec3(1.0, 0.95, 0.84) * hl * nacht; }'
      + ' float f = 1.0 - exp(-w * 0.00095);'
      + ' gl_FragColor = vec4(mix(lit, nebel, clamp(f, 0.0, 0.92)), 1.0);'
      + '}';
    const p = vfProgHolen(gl, vs, fs);
    const u = {};
    ['m', 'aug', 'sonne', 'himmel', 'nebel', 'nass', 'nacht'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u, u3: false,
      ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'),
      amt: gl.getAttribLocation(p, 'mt'), aex: gl.getAttribLocation(p, 'ex'),
      pv: new Float32Array(16),
    };
  }

  function vfAbSignProg(gl) {
    const vs = 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv; varying vec3 vw;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vw = p; }';
    const fs = 'precision highp float; varying vec2 vuv; varying vec3 vw; uniform sampler2D tx; uniform vec3 aug; uniform vec3 nebel; uniform float hell;'
      + 'void main(){ vec4 c = texture2D(tx, vuv); float w = length(aug - vw); float f = 1.0 - exp(-w * 0.00080);'
      + ' vec3 lit = c.rgb * hell; gl_FragColor = vec4(mix(lit, nebel, clamp(f, 0.0, 0.86)), c.a); }';
    const p = vfProgHolen(gl, vs, fs);
    return {
      p,
      m: gl.getUniformLocation(p, 'm'), tx: gl.getUniformLocation(p, 'tx'),
      aug: gl.getUniformLocation(p, 'aug'), nebel: gl.getUniformLocation(p, 'nebel'),
      hell: gl.getUniformLocation(p, 'hell'),
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'),
      pv: new Float32Array(16),
    };
  }

  // Subtiler Scheinwerfer-DRL-/Lichtkranz-Shader fuer entgegenkommende Fahrzeuge auf der Gegenfahrbahn
  function vfAbGlowProg(gl) {
    const vs = 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; }';
    const fs = 'precision mediump float; varying vec2 vuv; uniform vec4 col;'
      + 'void main(){ float r2 = dot(vuv, vuv); if (r2 > 1.0) discard;'
      + ' float core = exp(-r2 * 5.2); float halo = (1.0 - r2) * (1.0 - r2) * 0.42;'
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

  // ---- Chunk-Generator (Fahrbahn + sichtbare Gegenfahrbahn + Schutzplanken + Fachwerk-Portale + StVO-Schilder + Bruecken + Baeume) ----
  const VF_AB_Q_BASE = [-260, -155, -88, -56, -38, -28.0, -25.8, -22.25, -18.5, -14.85, -11.2, -9.4, -7.6, -5.2, -1.5, 2.2, 4.05, 5.75, 7.65];

  function vfAbSignTexPrune(A, gl) {
    if (!A || !A.res || !A.res.signTexCache || A.res.signTexCache.size <= 54) return;
    const active = new Set();
    A.chunks.forEach((ch) => {
      if (ch.signs) {
        for (let i = 0; i < ch.signs.length; i++) active.add(ch.signs[i].tx);
      }
    });
    const toDrop = [];
    A.res.signTexCache.forEach((tx, key) => {
      if (!active.has(tx) && key.indexOf('baken') !== 0 && key.indexOf('exitGore') !== 0) toDrop.push(key);
    });
    for (let i = 0; i < toDrop.length && A.res.signTexCache.size > 40; i++) {
      const k = toDrop[i];
      const tx = A.res.signTexCache.get(k);
      if (tx && gl) gl.deleteTexture(tx);
      A.res.signTexCache.delete(k);
    }
  }

  function vfAbChunkBauen(A, gl, cid) {
    const i0 = cid * VF_AB_CHUNK_N;
    const i1 = i0 + VF_AB_CHUNK_N;
    if (i1 >= A.pts.length) vfAbVorausBauen(A, (i1 + 8) * VF_AB_DS);
    const sc = VF_AB_MASSSTAB;
    const tVerts = [];
    const propVerts = [];
    const flashVerts = [];
    const signs = [];
    const baeume = [];
    const rng = vfAbPrng((A.seed ^ Math.imul(cid + 17, 2654435761)) >>> 0);

    // 1. Fahrbahn- & Gelaendegitter (breiter Horizontstreifen bis +-260 m fuer Heli/Flugzeug-Sicht)
    const cols = VF_AB_Q_BASE.length + 6;
    const grid = [];
    for (let i = i0; i <= i1; i++) {
      const p = A.pts[i];
      const exW = p.exW || 0;
      const qs = VF_AB_Q_BASE.concat([7.65 + exW + 0.15, 7.65 + exW + 4.5, 7.65 + exW + 24.0, 7.65 + exW + 66.0, 7.65 + exW + 145.0, 7.65 + exW + 252.0]);
      const row = [];
      for (let j = 0; j < cols; j++) {
        const qM = qs[j];
        const wxM = p.xM + p.rx * qM;
        const wyM = p.yM + p.ry * qM;
        const wzM = vfAbTerrainHeightAt(p, qM);
        const isGrass = (qM < -25.85 || (qM > -11.15 && qM < -7.65) || qM > 7.68 + exW) ? 1.0 : 0.0;
        row.push({ x: wxM * sc, y: wzM * sc, z: wyM * sc, qM, sM: p.s, bau: p.bauMask, exW, exSplit: p.exSplit, gr: isGrass, nx: 0, ny: 1, nz: 0 });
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

    // 2. W-Profil-Schutzplanken (schlanker Mittelstreifen fuer beste Sicht auf die Gegenfahrbahn!)
    const postCol = [0.49, 0.52, 0.55], galvCol = [0.64, 0.67, 0.70], whiteCol = [0.92, 0.93, 0.92];
    const darkCol = [0.14, 0.15, 0.17], signBackCol = [0.34, 0.37, 0.40];
    const reflCol = [0.95, 0.62, 0.12], orangeCol = [0.94, 0.36, 0.06], redCol = [0.85, 0.12, 0.10];
    const concreteCol = [0.64, 0.64, 0.62], concreteTop = [0.74, 0.74, 0.71];
    const greenScreenCol = [0.14, 0.34, 0.20];

    for (let i = i0; i < i1; i++) {
      const p0 = A.pts[i], p1 = A.pts[i + 1];
      const addRail = (q0, q1, dirSign, lowProfile) => {
        const y0 = vfAbTerrainHeightAt(p0, q0) * sc, y1 = vfAbTerrainHeightAt(p1, q1) * sc;
        const x0 = (p0.xM + p0.rx * q0) * sc, z0 = (p0.yM + p0.ry * q0) * sc;
        const x1 = (p1.xM + p1.rx * q1) * sc, z1 = (p1.yM + p1.ry * q1) * sc;
        vfAbPlankeSeg(propVerts, x0, y0, z0, x1, y1, z1, p0.rx * dirSign, p0.ry * dirSign, sc, lowProfile);
        if ((i & 1) === 0) {
          const ph = (lowProfile ? 0.31 : 0.37) * sc;
          vfAbBox6(propVerts, x0 - p0.rx * dirSign * 0.11 * sc, y0 + ph, z0 - p0.ry * dirSign * 0.11 * sc,
            p0.fx, p0.fy, p0.rx, p0.ry, 0.055 * sc, ph, 0.055 * sc, postCol);
        }
      };
      // Schlanke, niedrigere Mittelstreifen-Schutzplanken -> klarer Blick auf Gegenfahrbahn!
      addRail(-7.85, -7.85, 1, true);
      addRail(-10.95, -10.95, -1, true);
      // Blendschutz-Lamellen nur alle 20 m (i % 4 === 0) und niedriger (0.55 m ueber Planke)
      if (i % 4 === 0) {
        const mx = (p0.xM + p0.rx * -9.4) * sc, mz = (p0.yM + p0.ry * -9.4) * sc;
        const my = vfAbTerrainHeightAt(p0, -9.4) * sc;
        vfAbBox6(propVerts, mx, my + 0.56 * sc, mz, p0.fx, p0.fy, p0.rx, p0.ry, 0.05 * sc, 0.05 * sc, 0.12 * sc, postCol);
        vfAbBox6(propVerts, mx, my + 0.87 * sc, mz, p0.fx, p0.fy, p0.rx, p0.ry, 0.025 * sc, 0.275 * sc, 0.14 * sc, greenScreenCol);
      }
      // Rechte Schutzplanke (oeffnet sich weich entlang Ausfahrt) + Aussenplanke Gegenfahrbahn
      const rq0 = 8.10 + (p0.exW || 0), rq1 = 8.10 + (p1.exW || 0);
      addRail(rq0, rq1, -1, false);
      addRail(-25.95, -25.95, 1, false);

      // Deutsche Leitpfosten alle 50 m rechts und am linken Fahrbahnrand
      if (i % 10 === 0) {
        const lq = 7.75 + (p0.exW || 0);
        const lx = (p0.xM + p0.rx * lq) * sc, lz = (p0.yM + p0.ry * lq) * sc;
        const ly = vfAbTerrainHeightAt(p0, lq) * sc;
        vfAbBox6(propVerts, lx, ly + 0.48 * sc, lz, p0.fx, p0.fy, p0.rx, p0.ry, 0.065 * sc, 0.48 * sc, 0.045 * sc, whiteCol);
        vfAbBox6(propVerts, lx, ly + 0.72 * sc, lz, p0.fx, p0.fy, p0.rx, p0.ry, 0.072 * sc, 0.11 * sc, 0.052 * sc, darkCol);
        vfAbBox6(propVerts, lx - p0.fx * 0.05 * sc, ly + 0.74 * sc, lz - p0.fy * 0.05 * sc, p0.fx, p0.fy, p0.rx, p0.ry, 0.04 * sc, 0.06 * sc, 0.02 * sc, reflCol);
      }
    }

    // 3. Baustellen-Ausstattung (Leitbaken, New-Jersey-Betonwaende, detaillierter Warnleitanhanger)
    const sChunk0 = A.pts[i0].s, sChunk1 = A.pts[i1].s;
    for (let bi = 0; bi < A.baustellen.length; bi++) {
      const b = A.baustellen[bi];
      if (b.s1 + 80 < sChunk0 || b.s0 - b.taperLen > sChunk1) continue;
      for (let sP = Math.max(sChunk0, b.s0 - b.taperLen); sP <= Math.min(sChunk1, b.s1); sP += 15) {
        const sp = vfAbSampleS(A, sP);
        if (!sp) continue;
        let qB;
        if (sP < b.s0) {
          const tt = vfAbClamp((sP - (b.s0 - b.taperLen)) / b.taperLen, 0, 1);
          qB = b.side > 0 ? (7.40 - tt * 6.95) : (-7.20 + tt * 4.10);
        } else {
          qB = b.side > 0 ? 0.45 : -3.10;
        }
        const bx = (sp.xM + sp.rx * qB) * sc, bz = (sp.yM + sp.ry * qB) * sc;
        const by = vfAbTerrainHeightAt(sp, qB) * sc;
        vfAbBox6(propVerts, bx, by + 0.06 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.24 * sc, 0.06 * sc, 0.24 * sc, darkCol);
        vfAbBox6(propVerts, bx, by + 0.56 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.14 * sc, 0.46 * sc, 0.04 * sc, whiteCol);
        vfAbBox6(propVerts, bx, by + 0.72 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.145 * sc, 0.12 * sc, 0.045 * sc, redCol);
        vfAbBox6(propVerts, bx, by + 0.36 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.145 * sc, 0.12 * sc, 0.045 * sc, redCol);
        if ((Math.round(sP / 15) & 1) === 0) {
          vfAbBox6(flashVerts, bx, by + 1.12 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.11 * sc, 0.11 * sc, 0.08 * sc, [1.0, 0.65, 0.04]);
        }
        if (sP >= b.s0 && sP + 15 <= b.s1) {
          const sp2 = vfAbSampleS(A, sP + 15);
          if (sp2) {
            const qW = b.side > 0 ? 1.15 : -3.85;
            const xA = (sp.xM + sp.rx * qW) * sc, zA = (sp.yM + sp.ry * qW) * sc, yA = vfAbTerrainHeightAt(sp, qW) * sc;
            const xB = (sp2.xM + sp2.rx * qW) * sc, zB = (sp2.yM + sp2.ry * qW) * sc, yB = vfAbTerrainHeightAt(sp2, qW) * sc;
            const hw = 0.28 * sc, hh = 0.84 * sc;
            vfAbQuad6(propVerts, [xA - sp.rx * hw, yA, zA - sp.ry * hw], [xB - sp2.rx * hw, yB, zB - sp2.ry * hw],
              [xB - sp2.rx * hw * 0.5, yB + hh, zB - sp2.ry * hw * 0.5], [xA - sp.rx * hw * 0.5, yA + hh, zA - sp.ry * hw * 0.5], concreteCol);
            vfAbQuad6(propVerts, [xB + sp2.rx * hw, yB, zB + sp2.ry * hw], [xA + sp.rx * hw, yA, zA + sp.ry * hw],
              [xA + sp.rx * hw * 0.5, yA + hh, zA + sp.ry * hw * 0.5], [xB + sp2.rx * hw * 0.5, yB + hh, zB + sp2.ry * hw * 0.5], concreteCol);
            vfAbQuad6(propVerts, [xA - sp.rx * hw * 0.5, yA + hh, zA - sp.ry * hw * 0.5], [xB - sp2.rx * hw * 0.5, yB + hh, zB - sp2.ry * hw * 0.5],
              [xB + sp2.rx * hw * 0.5, yB + hh, zB + sp2.ry * hw * 0.5], [xA + sp.rx * hw * 0.5, yA + hh, zA + sp.ry * hw * 0.5], concreteTop);
          }
          if (Math.round(sP - b.s0) % 120 < 15) {
            const qC = b.side > 0 ? 4.3 : -5.5;
            const cx = (sp.xM + sp.rx * qC) * sc, cz = (sp.yM + sp.ry * qC) * sc, cy = vfAbTerrainHeightAt(sp, qC) * sc;
            vfAbBox6(propVerts, cx, cy + 1.15 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 1.15 * sc, 1.15 * sc, 2.8 * sc, orangeCol, [0.96, 0.52, 0.14]);
            vfAbBox6(propVerts, cx, cy + 2.34 * sc, cz, sp.fx, sp.fy, sp.rx, sp.ry, 1.22 * sc, 0.08 * sc, 2.88 * sc, postCol);
          }
        }
      }
      // Detaillierter Warnleitanhanger mit Fahrwerk, rot-weissem Warnbalken & blinkender LED-Pfeiltafel
      if (b.s0 >= sChunk0 && b.s0 < sChunk1) {
        const sp = vfAbSampleS(A, b.s0 + 6);
        if (sp) {
          const qT = b.side > 0 ? 2.5 : -5.1;
          const tx = (sp.xM + sp.rx * qT) * sc, tz = (sp.yM + sp.ry * qT) * sc, ty = vfAbTerrainHeightAt(sp, qT) * sc;
          // Fahrgestell + Raeder
          vfAbBox6(propVerts, tx, ty + 0.52 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 0.96 * sc, 0.34 * sc, 1.45 * sc, [0.95, 0.72, 0.05]);
          vfAbBox6(propVerts, tx - sp.rx * 1.02 * sc, ty + 0.32 * sc, tz - sp.ry * 1.02 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.12 * sc, 0.32 * sc, 0.32 * sc, darkCol);
          vfAbBox6(propVerts, tx + sp.rx * 1.02 * sc, ty + 0.32 * sc, tz + sp.ry * 1.02 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.12 * sc, 0.32 * sc, 0.32 * sc, darkCol);
          // Rot-weisser Warnstreifen unterhalb der LED-Tafel
          vfAbBox6(propVerts, tx - sp.fx * 1.46 * sc, ty + 0.88 * sc, tz - sp.fy * 1.46 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 1.08 * sc, 0.22 * sc, 0.05 * sc, whiteCol);
          vfAbBox6(propVerts, tx - sp.fx * 1.50 * sc, ty + 0.88 * sc, tz - sp.fy * 1.50 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.36 * sc, 0.22 * sc, 0.04 * sc, redCol);
          // Schwarze LED-Matrixtafel + Rahmen
          vfAbBox6(propVerts, tx, ty + 2.15 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 1.16 * sc, 1.18 * sc, 0.14 * sc, darkCol);
          vfAbBox6(propVerts, tx, ty + 3.42 * sc, tz, sp.fx, sp.fy, sp.rx, sp.ry, 1.16 * sc, 0.10 * sc, 0.14 * sc, postCol);
          // 2 obere Blitzleuchten + 6 LED-Pfeil-Lichter
          vfAbBox6(flashVerts, tx - sp.rx * 0.86 * sc - sp.fx * 0.14 * sc, ty + 3.62 * sc, tz - sp.ry * 0.86 * sc - sp.fy * 0.14 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.16 * sc, 0.16 * sc, 0.10 * sc, [1.0, 0.72, 0.05]);
          vfAbBox6(flashVerts, tx + sp.rx * 0.86 * sc - sp.fx * 0.14 * sc, ty + 3.62 * sc, tz + sp.ry * 0.86 * sc - sp.fy * 0.14 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.16 * sc, 0.16 * sc, 0.10 * sc, [1.0, 0.72, 0.05]);
          const dir = b.side > 0 ? -1 : 1;
          const arrowPts = [[-0.65 * dir, 0], [-0.25 * dir, 0], [0.20 * dir, 0], [0.65 * dir, 0], [0.25 * dir, 0.42], [0.25 * dir, -0.42]];
          for (let k = 0; k < arrowPts.length; k++) {
            const ax = tx + sp.rx * arrowPts[k][0] * sc - sp.fx * 0.17 * sc;
            const az = tz + sp.ry * arrowPts[k][0] * sc - sp.fy * 0.17 * sc;
            const ay = ty + (2.15 + arrowPts[k][1]) * sc;
            vfAbBox6(flashVerts, ax, ay, az, sp.fx, sp.fy, sp.rx, sp.ry, 0.14 * sc, 0.14 * sc, 0.08 * sc, [1.0, 0.72, 0.05]);
          }
        }
      }
    }

    // 4. Autobahn-Ueberfuehrungsbruecken (Betondeck mit Gesims, Doppel-Mittelpfeiler + Pfeilerkopf, Stahlgelaender)
    for (let bi = 0; bi < A.bruecken.length; bi++) {
      const sb = A.bruecken[bi].s;
      if (sb < sChunk0 || sb >= sChunk1) continue;
      const sp = vfAbSampleS(A, sb);
      if (!sp) continue;
      const bx = (sp.xM + sp.rx * -9.2) * sc, bz = (sp.yM + sp.ry * -9.2) * sc;
      const by = sp.zM * sc;
      // Hauptueberbau + auskragende Kappen + Schattenfuge
      vfAbBox6(propVerts, bx, by + 6.42 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 22.8 * sc, 0.56 * sc, 4.1 * sc, concreteCol, concreteTop);
      vfAbBox6(propVerts, bx, by + 7.05 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 23.2 * sc, 0.16 * sc, 4.55 * sc, concreteTop);
      // Gelaender-Holme & Pfosten
      for (const sgn of [-1, 1]) {
        const gFx = sp.fx * 4.35 * sgn * sc, gFz = sp.fy * 4.35 * sgn * sc;
        vfAbBox6(propVerts, bx + gFx, by + 7.98 * sc, bz + gFz, sp.fx, sp.fy, sp.rx, sp.ry, 22.8 * sc, 0.07 * sc, 0.07 * sc, galvCol);
        vfAbBox6(propVerts, bx + gFx, by + 7.56 * sc, bz + gFz, sp.fx, sp.fy, sp.rx, sp.ry, 22.8 * sc, 0.05 * sc, 0.05 * sc, postCol);
        for (let qP = -28; qP <= 10; qP += 4.75) {
          const px = (sp.xM + sp.rx * qP) * sc + gFx, pz = (sp.yM + sp.ry * qP) * sc + gFz;
          vfAbBox6(propVerts, px, by + 7.58 * sc, pz, sp.fx, sp.fy, sp.rx, sp.ry, 0.06 * sc, 0.44 * sc, 0.06 * sc, postCol);
        }
      }
      // Doppel-Mittelpfeiler im Mittelstreifen + breiter Pfeilerkopf
      const pmx = (sp.xM + sp.rx * -9.4) * sc, pmz = (sp.yM + sp.ry * -9.4) * sc;
      vfAbBox6(propVerts, pmx - sp.fx * 1.65 * sc, by + 2.85 * sc, pmz - sp.fy * 1.65 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.48 * sc, 2.95 * sc, 0.56 * sc, concreteCol);
      vfAbBox6(propVerts, pmx + sp.fx * 1.65 * sc, by + 2.85 * sc, pmz + sp.fy * 1.65 * sc, sp.fx, sp.fy, sp.rx, sp.ry, 0.48 * sc, 2.95 * sc, 0.56 * sc, concreteCol);
      vfAbBox6(propVerts, pmx, by + 5.75 * sc, pmz, sp.fx, sp.fy, sp.rx, sp.ry, 0.85 * sc, 0.36 * sc, 3.35 * sc, concreteTop);
      // Aussenwiderlager links & rechts
      vfAbBox6(propVerts, (sp.xM + sp.rx * 11.8) * sc, by + 3.1 * sc, (sp.yM + sp.ry * 11.8) * sc, sp.fx, sp.fy, sp.rx, sp.ry, 1.9 * sc, 3.6 * sc, 4.7 * sc, concreteCol, concreteTop);
      vfAbBox6(propVerts, (sp.xM + sp.rx * -29.2) * sc, by + 3.1 * sc, (sp.yM + sp.ry * -29.2) * sc, sp.fx, sp.fy, sp.rx, sp.ry, 1.9 * sc, 3.6 * sc, 4.7 * sc, concreteCol, concreteTop);
    }

    // 5. Blaue BAB A 7 Fachwerk-Schilderbruecken, 1000m-Tafeln, 300/200/100m-Baken, Gore-Schilder & Entfernungstafeln
    const addSignBoard = (sp, qCenter, yBot, halfW, height, kind, title, sub, frontOff, meta, baseYM) => {
      const fOff = (frontOff || 0.36) * sc;
      const cx = (sp.xM + sp.rx * qCenter) * sc, cz = (sp.yM + sp.ry * qCenter) * sc;
      const refYM = Number.isFinite(baseYM) ? baseYM : sp.zM;
      const y0 = (refYM + yBot) * sc, y1 = y0 + height * sc;
      const xL = cx - sp.rx * halfW * sc - sp.fx * fOff, zL = cz - sp.ry * halfW * sc - sp.fy * fOff;
      const xR = cx + sp.rx * halfW * sc - sp.fx * fOff, zR = cz + sp.ry * halfW * sc - sp.fy * fOff;
      // Alublech-Rueckwand knapp hinter der Schildflaeche (kein schwebendes Papier-Quad!)
      const bOff = fOff - 0.06 * sc;
      vfAbBox6(propVerts, cx - sp.fx * bOff, (y0 + y1) * 0.5, cz - sp.fy * bOff,
        sp.fx, sp.fy, sp.rx, sp.ry, (halfW + 0.05) * sc, (height * 0.5 + 0.05) * sc, 0.04 * sc, signBackCol);

      const verts = new Float32Array([
        xL, y0, zL, 0, 1,  xR, y0, zR, 1, 1,  xR, y1, zR, 1, 0,
        xL, y0, zL, 0, 1,  xR, y1, zR, 1, 0,  xL, y1, zL, 0, 0,
      ]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      const mKey = meta ? ((meta.asNum || '') + '|' + (meta.fernziel || '') + '|' + (meta.fernziel2 || '') + '|' + (meta.distKm1 || '') + '|' + (meta.distKm2 || '') + '|' + (meta.side || '')) : '';
      const cacheKey = kind + '|' + (title || '') + '|' + (sub || '') + '|' + mKey;
      let tx = A.res && A.res.signTexCache.get(cacheKey);
      if (!tx && A.res) {
        tx = vfAbSignTexMake(gl, kind, title, sub, meta);
        A.res.signTexCache.set(cacheKey, tx);
        vfAbSignTexPrune(A, gl);
      }
      signs.push({ buf, n: 6, tx, emissive: kind === 'baustelle' ? 1.06 : 0.98 });
    };

    // Verzinktes Stahlfachwerk-Portal fuer jede Schilderbruecke
    for (let gi = 0; gi < A.gantries.length; gi++) {
      const g = A.gantries[gi];
      if (g.s < sChunk0 || g.s >= sChunk1) continue;
      const sp = vfAbSampleS(A, g.s);
      if (!sp) continue;
      const yBase = sp.zM * sc;
      const qL = -8.65, qR = 9.05 + (sp.exW || 0);
      const yL = vfAbTerrainHeightAt(sp, qL) * sc;
      const yR = vfAbTerrainHeightAt(sp, qR) * sc;
      const xL = (sp.xM + sp.rx * qL) * sc, zL = (sp.yM + sp.ry * qL) * sc;
      const xR = (sp.xM + sp.rx * qR) * sc, zR = (sp.yM + sp.ry * qR) * sc;

      // Stuetzen links & rechts mit Betonsockel und doppelten Stahlgurten
      vfAbBox6(propVerts, xL, yL + 0.55 * sc, zL, sp.fx, sp.fy, sp.rx, sp.ry, 0.42 * sc, 0.55 * sc, 0.42 * sc, concreteCol);
      vfAbBox6(propVerts, xR, yR + 0.55 * sc, zR, sp.fx, sp.fy, sp.rx, sp.ry, 0.42 * sc, 0.55 * sc, 0.42 * sc, concreteCol);
      vfAbBox6(propVerts, xL, yBase + 4.45 * sc, zL, sp.fx, sp.fy, sp.rx, sp.ry, 0.22 * sc, 4.35 * sc, 0.24 * sc, galvCol);
      vfAbBox6(propVerts, xR, yBase + 4.45 * sc, zR, sp.fx, sp.fy, sp.rx, sp.ry, 0.22 * sc, 4.35 * sc, 0.24 * sc, galvCol);

      // Ober- und Untergurt des Fachwerk-Riegels hinter der Schildtafel
      const qM = (qL + qR) * 0.5, spanH = (qR - qL) * 0.5;
      const mx = (sp.xM + sp.rx * qM) * sc + sp.fx * 0.12 * sc, mz = (sp.yM + sp.ry * qM) * sc + sp.fy * 0.12 * sc;
      vfAbBox6(propVerts, mx, yBase + 8.35 * sc, mz, sp.fx, sp.fy, sp.rx, sp.ry, spanH * sc, 0.16 * sc, 0.22 * sc, galvCol);
      vfAbBox6(propVerts, mx, yBase + 6.75 * sc, mz, sp.fx, sp.fy, sp.rx, sp.ry, spanH * sc, 0.16 * sc, 0.22 * sc, galvCol);
      // Diagonale Fachwerk-Streben entlang des Brueckenriegels
      const nBays = 8;
      for (let bIdx = 0; bIdx < nBays; bIdx++) {
        const qa = qL + (qR - qL) * (bIdx / nBays);
        const qb = qL + (qR - qL) * ((bIdx + 1) / nBays);
        const pBotA = [(sp.xM + sp.rx * qa) * sc + sp.fx * 0.12 * sc, yBase + 6.78 * sc, (sp.yM + sp.ry * qa) * sc + sp.fy * 0.12 * sc];
        const pTopB = [(sp.xM + sp.rx * qb) * sc + sp.fx * 0.12 * sc, yBase + 8.32 * sc, (sp.yM + sp.ry * qb) * sc + sp.fy * 0.12 * sc];
        const pTopA = [(sp.xM + sp.rx * qa) * sc + sp.fx * 0.12 * sc, yBase + 8.32 * sc, (sp.yM + sp.ry * qa) * sc + sp.fy * 0.12 * sc];
        const pBotB = [(sp.xM + sp.rx * qb) * sc + sp.fx * 0.12 * sc, yBase + 6.78 * sc, (sp.yM + sp.ry * qb) * sc + sp.fy * 0.12 * sc];
        vfAbStrut6(propVerts, (bIdx & 1) === 0 ? pBotA : pTopA, (bIdx & 1) === 0 ? pTopB : pBotB, 0.065 * sc, sp.fx, sp.fy, postCol);
      }

      const isExitGantry = g.kind === 'exit500' || g.kind === 'exitNow';
      const boardQ = isExitGantry ? 0.15 : -1.25;
      const boardHW = isExitGantry ? 6.35 : 5.65;
      const boardH = isExitGantry ? 3.05 : 2.85;
      addSignBoard(sp, boardQ, 5.55, boardHW, boardH, g.kind, g.title, g.sub, 0.36, {
        asNum: g.asNum,
        fernziel: g.fernziel,
        fernziel2: g.fernziel2,
        side: g.side,
      }, sp.zM);
    }

    // 1000 m Ankuendigungstafeln (Z.448), Entfernungstafeln (Z.453) & Gore-Ausfahrtschilder (Z.333)
    for (let ri = 0; ri < A.roadsideSigns.length; ri++) {
      const rs = A.roadsideSigns[ri];
      if (rs.s < sChunk0 || rs.s >= sChunk1) continue;
      const sp = vfAbSampleS(A, rs.s);
      if (!sp) continue;
      const qB = rs.isGore ? rs.qOff : (rs.qOff + (sp.exW || 0));
      const baseYM = vfAbTerrainHeightAt(sp, qB);
      let hw = 1.95, h = 2.40, yBot = 1.85;
      if (rs.kind === 'exitGore') { hw = 1.15; h = 1.15; yBot = 1.50; }
      else if (rs.kind === 'distance') { hw = 1.85; h = 2.30; yBot = 1.80; }
      // Doppelte verzinkte Rohrpfosten links und rechts unter der Tafel
      for (const sgn of [-0.62, 0.62]) {
        const qp = qB + hw * sgn;
        const px = (sp.xM + sp.rx * qp) * sc, pz = (sp.yM + sp.ry * qp) * sc;
        const py = vfAbTerrainHeightAt(sp, qp) * sc;
        const postH = (yBot + h * 0.72) * sc;
        vfAbBox6(propVerts, px, py + postH * 0.5, pz, sp.fx, sp.fy, sp.rx, sp.ry, 0.065 * sc, postH * 0.5, 0.065 * sc, galvCol);
      }
      addSignBoard(sp, qB, yBot, hw, h, rs.kind, rs.title, rs.sub, 0.14, {
        asNum: rs.asNum,
        distKm1: rs.distKm1,
        distKm2: rs.distKm2,
      }, baseYM);
    }

    // Ausfahrt 300 m / 200 m / 100 m Ankuendigungsbaken (Z.450, authentisch hochformatig!)
    for (let ei = 0; ei < A.ausfahrten.length; ei++) {
      const ex = A.ausfahrten[ei];
      const marks = [[ex.sSplit - 300, 'baken3'], [ex.sSplit - 200, 'baken2'], [ex.sSplit - 100, 'baken1']];
      for (let m = 0; m < marks.length; m++) {
        const sm = marks[m][0];
        if (sm < sChunk0 || sm >= sChunk1) continue;
        const sp = vfAbSampleS(A, sm);
        if (!sp) continue;
        const qB = 8.95 + (sp.exW || 0);
        const baseYM = vfAbTerrainHeightAt(sp, qB);
        const bx = (sp.xM + sp.rx * qB) * sc, bz = (sp.yM + sp.ry * qB) * sc;
        vfAbBox6(propVerts, bx, baseYM * sc + 1.35 * sc, bz, sp.fx, sp.fy, sp.rx, sp.ry, 0.06 * sc, 1.35 * sc, 0.06 * sc, galvCol);
        addSignBoard(sp, qB, 1.15, 0.55, 2.05, marks[m][1], '', '', 0.12, null, baseYM);
      }
    }

    // 6. Photorealistische Ultra-Baeume auf den Huegeln & Boeschungen links und rechts
    const treeStep = (typeof vfU3IstIgpu === 'function' && vfU3IstIgpu(gl)) ? 3 : 2;
    for (let i = i0; i < i1; i += treeStep) {
      const p = A.pts[i];
      for (const side of [-1, 1]) {
        const count = rng() < 0.72 ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const dist = 10.5 + rng() * 52.0;
          const qT = side > 0 ? (8.6 + (p.exW || 0) + dist) : (-26.8 - dist);
          const wxM = p.xM + p.rx * qT, wyM = p.yM + p.ry * qT;
          const wzM = vfAbTerrainHeightAt(p, qT);
          const nadel = rng() < 0.52;
          const h = (7.5 + rng() * 9.5) * sc;
          if (typeof vfU3RallyeBaum === 'function') {
            vfU3RallyeBaum(baeume, wxM * sc, (wzM - 1.95) * sc, wyM * sc, h, nadel, 0, dist * sc, rng, null);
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
      tBuf: mkBuf(tVerts), tN: (tVerts.length / VF_AB_TERR_STRIDE) | 0,
      pBuf: mkBuf(propVerts), pN: (propVerts.length / 6) | 0,
      fBuf: mkBuf(flashVerts), fN: (flashVerts.length / 6) | 0,
      signs,
      baeume,
    };
  }

  function vfAbChunkFrei(gl, ch) {
    if (!ch || !gl) return;
    if (ch.tBuf) gl.deleteBuffer(ch.tBuf);
    if (ch.pBuf) gl.deleteBuffer(ch.pBuf);
    if (ch.fBuf) gl.deleteBuffer(ch.fBuf);
    if (ch.signs) ch.signs.forEach((s) => { if (s.buf) gl.deleteBuffer(s.buf); });
  }

  // Sammelt nahe Multiplayer-Peer-Positionen entlang der A 7 (fuer Multi-Actor-Chunk-Streaming & Verkehrsabstand)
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

  // Berechnet deterministisch die Vereinigungsmenge aller benoetigten Chunk-IDs fuer P1, P2 & zusaetzliche Akteure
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
    let combined = Array.isArray(extraSList) ? extraSList.slice() : [];
    for (let i = 0; i < peers.length; i++) {
      if (Math.abs(peers[i].s - A.s) <= 950) combined.push(peers[i].s);
    }
    const { wanted, maxCid } = vfAbWantedChunkIds(A, combined.length ? combined : null);
    const needS = (maxCid + 2) * VF_AB_CHUNK_N * VF_AB_DS;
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
    if (changed) A.u3Stand++;
    return wanted;
  }

  // ---- Authentische deutsche Autobahn-Verkehrssimulation (Rechtsfahrgebot, Wellen, wenig Gegenverkehr) ----
  function vfAbTrafficDensity(A) {
    // Organische Verkehrswellen zwischen "Wenig" (0.22..0.37), "Mittel" (0.38..0.67) und "Sehr viel" (0.68..0.96)
    // Niemals leer: auch bei "Wenig" fliesst sichtbarer Lkw-/Pkw-Verkehr rechts + einzelne schnellere Fahrzeuge!
    const w1 = Math.sin(A.s * 0.00145 + A.trafficPhase);
    const w2 = Math.cos(A.s * 0.00068 - A.trafficPhase * 0.6 + A.timeS * 0.022);
    const d = vfAbClamp(0.55 + 0.30 * w1 + 0.14 * w2, 0.22, 0.96);
    A.densityNow = d;
    A.densityLabel = d < 0.38 ? 'Wenig' : d < 0.68 ? 'Mittel' : 'Sehr viel';
    return d;
  }

  // Gewichtete Spurverteilung nach deutschem Rechtsfahrgebot:
  //   ~67 % Rechte Spur (laneIdx 2), ~26 % Mittelspur (laneIdx 1), ~7 % Linke Spur (laneIdx 0)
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
    // Gegenfahrbahn ebenfalls ueberwiegend rechts (laneIdx 2) & Mitte (laneIdx 1), selten links (laneIdx 0)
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
        // Rechte Spur (q = +2.175 m): Lkw/Busse/Transporter (82..95 km/h) & gemuetliche Pkw (98..122 km/h)
        if (r < 0.28) {
          kind = 4; // Reisebus / schweres Nutzfahrzeug
          baseKmh = 82 + rng() * 11; // 82..93 km/h
        } else if (r < 0.56) {
          kind = 3; // Lieferwagen / Transporter
          baseKmh = 85 + rng() * 10; // 85..95 km/h
        } else if (r < 0.80) {
          kind = 0; // Kompaktwagen
          baseKmh = 98 + rng() * 20; // 98..118 km/h
        } else {
          kind = rng() < 0.55 ? 5 : 1; // SUV / Limousine entspannt rechts
          baseKmh = 102 + rng() * 20; // 102..122 km/h
        }
      } else if (laneIdx === 1) {
        // Mittelspur (q = -1.525 m): schnellere Limousinen & SUVs (132..168 km/h)
        if (r < 0.44) kind = 1;
        else if (r < 0.76) kind = 5;
        else if (r < 0.92) kind = 0;
        else kind = 2;
        baseKmh = 132 + rng() * 36; // 132..168 km/h
      } else {
        // Linke Spur (q = -5.175 m): seltene sehr schnelle Sport-/GT-Fahrzeuge (195..255 km/h!)
        if (r < 0.62) kind = 2;      // Sport Coupe
        else if (r < 0.88) kind = 1; // Schnelle Reise-Limousine
        else kind = 5;               // Performance-SUV
        baseKmh = 195 + rng() * 60;  // 195..255 km/h
      }
    } else {
      // Gegenfahrbahn (wenig Verkehr, ebenfalls realistisch geschichtet)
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

    const car = {
      id: A.trafficIdSeq++,
      dir,
      laneIdx,
      spawnLane: laneIdx,
      targetLane: laneIdx,
      preferredLane: (kind === 4 || kind === 3) ? 2 : (laneIdx === 0 ? 1 : 2),
      isHeavy: kind === 4 || kind === 3,
      s: sM,
      q: qLane,
      qVel: 0,
      v: vDes * (0.90 + rng() * 0.10),
      vDes,
      laneChangeCd: 2.2 + rng() * 4.5,
      passedByPlayer: sM < A.s,
      slot,
      // Felder fuer direkte Kompatibilitaet mit vfVerkehrMalen (60d9-verkehr.js):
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
    return car;
  }

  // Start-Verkehr entlang s = 40..560 m mit exaktem Rechtsfahrgebot + 3..4 sparsamen Gegenfahrzeugen vorbefuellen
  function vfAbPopulateInitialTraffic(A) {
    const rng = A.trafficRng || A.rng;
    A.traffic = [];
    const lastSByLane = { '1:0': -999, '1:1': -999, '1:2': -999, '-1:0': -999, '-1:1': -999, '-1:2': -999 };
    let leftSpawned = 0;

    // 1. Vorwaertsverkehr entlang s = 45..555 m (~67 % rechts, ~26 % Mitte, ~7 % links)
    for (let sP = 48; sP <= 555; sP += 24) {
      const sJit = sP + (rng() - 0.5) * 10;
      const bau = vfAbBaustelleBei(A, sJit + 100);
      let laneIdx = vfAbPickForwardLane(rng, bau);
      // Mindestens 1 schnelles Fahrzeug links im Startfenster (s ~ 160..280) sichtbar garantieren
      if (leftSpawned === 0 && sP >= 165 && sP <= 245 && !(bau && bau.side < 0)) {
        laneIdx = 0;
      }
      const key = '1:' + laneIdx;
      const minSp = laneIdx === 2 ? 32 : (laneIdx === 1 ? 52 : 110);
      if (sJit - lastSByLane[key] < minSp) {
        // Auf freie rechte Spur ausweichen, wenn rechts genuegend Platz ist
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

    // 2. Wenig Gegenverkehr (3..4 Fahrzeuge, Abstand 110..165 m, meist Gegen-Rechts/-Mitte)
    let sOnc = 95 + rng() * 35;
    let oncN = 0;
    while (sOnc < 535 && oncN < 4) {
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
        c.crashT = 3.2;
        c.brakeLight = 1.0;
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

  function vfAbTrafficStep(A, dt, playerX, playerY, playerVxM, playerVzM, st, nr, aglM) {
    const rng = A.trafficRng || A.rng;
    const dens = vfAbTrafficDensity(A);
    const isPerf = typeof vfGrafik === 'function' && vfGrafik() === 'perf';
    // Auch bei "Wenig" stets lebendiger Rechts-Verkehr; gesamt <= 53 Fahrzeuge (< 64 Instanz-/Schattenlimit!)
    const maxSame = Math.min(46, Math.round((isPerf ? 11 : 16) + dens * (isPerf ? 18 : 30)));
    // Wenig Gegenverkehr auf der Gegenfahrbahn (4..7 Fahrzeuge, locker verteilt)
    const maxOnc = isPerf ? 4 : Math.round(4 + dens * 3);

    const refMinS = A.p2Active ? Math.min(A.s, A.p2S) : A.s;
    const refMaxS = A.p2Active ? Math.max(A.s, A.p2S) : A.s;
    const minS = Math.max(5, refMinS - 190);
    const maxS = refMaxS + 560;

    // 1. Fahrzeuge ausserhalb der aktiven Blase entfernen
    let sameCount = 0, oncCount = 0;
    for (let i = A.traffic.length - 1; i >= 0; i--) {
      const c = A.traffic[i];
      if (c.s < minS - 35 || c.s > maxS + 45 || c.s < 2) {
        A.traffic.splice(i, 1);
      } else {
        if (c.dir > 0) sameCount++; else oncCount++;
      }
    }

    // Aktive Boden-Akteure (P1, Splitscreen P2, nahe MP-Peers) fuer Abstand & Spurwechsel-Sicherheit sammeln
    const groundActors = [];
    const p1Air = Number.isFinite(aglM) && aglM > 3.2;
    const playerSpeedM = Math.hypot(playerVxM || 0, playerVzM || 0);
    if (!p1Air) groundActors.push({ s: A.s, q: A.lastQ, v: playerSpeedM });
    if (A.p2Active && !(typeof VF !== 'undefined' && VF && VF.hubschrauber)) {
      groundActors.push({ s: A.p2S, q: A.p2Q, v: 30 });
    }
    const mpPeers = vfAbSammleMpPeers(A);
    for (let i = 0; i < mpPeers.length; i++) {
      if (mpPeers[i].aglM <= 3.2) groundActors.push({ s: mpPeers[i].s, q: mpPeers[i].q, v: 32 });
    }

    // 2. Neue Fahrzeuge nach deutschem Rechtsfahrgebot nachfuellen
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
        if (o.dir === dir && (o.laneIdx === laneIdx || o.targetLane === laneIdx) && Math.abs(o.s - sTest) < gap) return false;
      }
      return true;
    };

    for (let tries = 0; tries < 8 && sameCount < maxSame; tries++) {
      const bauPeek = vfAbBaustelleBei(A, A.s + 380);
      const laneIdx = vfAbPickForwardLane(rng, bauPeek);
      // Sehr schnelle Links-Fahrer spawnen zu 45 % auch hinter dem Spieler, damit sie eindrucksvoll links vorbeifliegen!
      const behindProb = laneIdx === 0 ? 0.45 : (laneIdx === 1 ? 0.20 : 0.10);
      const canBehind = A.s > 175 && rng() < behindProb;
      const sSpawn = canBehind
        ? Math.max(18, A.s - 85 - rng() * 75)
        : (refMaxS + 260 + rng() * 270);
      const bau = vfAbBaustelleBei(A, sSpawn + 120);
      if (bau && ((bau.side > 0 && laneIdx === 2) || (bau.side < 0 && laneIdx === 0))) continue;
      if (!isSlotFree(1, laneIdx, sSpawn)) continue;
      const car = vfAbSpawnVehicle(A, 1, laneIdx, sSpawn);
      if (car) { A.traffic.push(car); sameCount++; }
    }

    // Sparsamer Gegenverkehr (90..180 m Abstand)
    for (let tries = 0; tries < 3 && oncCount < maxOnc; tries++) {
      const laneIdx = vfAbPickOncomingLane(rng);
      const sSpawn = refMaxS + 290 + rng() * 250;
      if (!isSlotFree(-1, laneIdx, sSpawn)) continue;
      const car = vfAbSpawnVehicle(A, -1, laneIdx, sSpawn);
      if (car) { A.traffic.push(car); oncCount++; }
    }

    // Hilfsfunktion: Prueft, ob eine Zielspur fuer Spurwechsel frei ist (mit Sicherheitsabstand voraus & hinten)
    const isLaneClear = (car, candLane, aheadNeed, behindNeed) => {
      const qCand = VF_AB_LANES[candLane];
      for (let j = 0; j < A.traffic.length; j++) {
        const o = A.traffic[j];
        if (o === car || o.dir !== 1) continue;
        if (Math.abs(o.q - qCand) < 2.55 || o.targetLane === candLane) {
          const ds = o.s - car.s;
          if (ds >= -behindNeed && ds <= aheadNeed) return false;
          // Schnell herannahendes Fahrzeug auf der Zielspur (besonders linke Spur!) schuetzen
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

    // 3. IDM-Abstandsregelung, Rechtsfahrgebot, Ueberholen, Baustellen-Einfaedeln & Positionsupdate
    for (let i = 0; i < A.traffic.length; i++) {
      const c = A.traffic[i];
      c.fade = Math.min(1, c.fade + dt * 2.4);
      if (c.s > maxS - 55) c.fade = Math.min(c.fade, vfAbClamp((maxS - c.s) / 55, 0, 1));
      if (c.s < minS + 32) c.fade = Math.min(c.fade, vfAbClamp((c.s - minS) / 32, 0, 1));
      if (c.crashT > 0) c.crashT = Math.max(0, c.crashT - dt);

      let vTarget = c.vDes;
      if (c.dir > 0) {
        // Bei dichter Verkehrswelle leichte kollektive Geschwindigkeitsdaempfung (organische Stauwellen)
        if (dens > 0.74) {
          vTarget *= (1.0 - (dens - 0.74) * 0.65);
        }
        // Baustelle voraus? Spur rechtzeitig raeumen & auf ~80 km/h bremsen
        const bauAhead = vfAbBaustelleBei(A, c.s + 175) || vfAbBaustelleBei(A, c.s);
        if (bauAhead) {
          vTarget = Math.min(vTarget, 22.8);
          if (bauAhead.side > 0 && c.targetLane === 2) c.targetLane = 1;
          else if (bauAhead.side < 0 && c.targetLane === 0) c.targetLane = 1;
        }

        // Naechstes vorausfahrendes Fahrzeug & schnellen Hintermann in derselben Spur pruefen
        let leadGap = 200, leadV = vTarget;
        let rearFastApproaching = false;
        for (let j = 0; j < A.traffic.length; j++) {
          if (i === j) continue;
          const o = A.traffic[j];
          if (o.dir !== 1) continue;
          if (Math.abs(o.q - c.q) > 2.35) continue;
          const ds = o.s - c.s - (o.slot.halfL + c.slot.halfL);
          if (ds > 0 && ds < leadGap) { leadGap = ds; leadV = o.v; }
          const dsBack = c.s - o.s - (o.slot.halfL + c.slot.halfL);
          if (dsBack > 0 && dsBack < 95 && (o.v - c.v) > 4.2) rearFastApproaching = true;
        }
        for (let k = 0; k < groundActors.length; k++) {
          const ga = groundActors[k];
          if (Math.abs(ga.q - c.q) < 2.25) {
            const dsP = ga.s - c.s - (2.3 + c.slot.halfL);
            if (dsP > 0 && dsP < leadGap) { leadGap = dsP; leadV = ga.v; }
            const dsBackP = c.s - ga.s - (2.3 + c.slot.halfL);
            if (dsBackP > 0 && dsBackP < 105 && (ga.v - c.v) > 4.2) rearFastApproaching = true;
          }
        }

        const safeGap = 8.5 + c.v * 1.12;
        let acc = 2.0 * (1.0 - Math.pow(c.v / Math.max(6, vTarget), 4));
        if (leadGap < safeGap * 2.2) {
          const dv = c.v - leadV;
          const sStar = safeGap + Math.max(0, c.v * 0.85 + (c.v * dv) / 6.5);
          acc -= 2.8 * Math.pow(sStar / Math.max(2.5, leadGap), 2);
        }
        acc = vfAbClamp(acc, -7.8, 2.6);
        c.v = vfAbClamp(c.v + acc * dt, 4.0, 74.0);
        c.brakeLight = acc < -1.25 ? vfAbClamp(-acc / 4.2, 0.25, 1.0) : Math.max(0, c.brakeLight - dt * 3.5);

        // Authentisches Rechtsfahrgebot & Ueberhol-KI:
        c.laneChangeCd -= dt;
        if (c.laneChangeCd <= 0 && !bauAhead) {
          // 1) Ueberholen nach links, wenn langsameres Fahrzeug bremst (Lkw/Bus nie auf die linke Spur!)
          if (leadGap < safeGap * 1.45 && c.v < vTarget - 3.2 && c.laneIdx > 0) {
            const candLeft = c.laneIdx - 1;
            const allowed = !(c.isHeavy && candLeft === 0);
            if (allowed && isLaneClear(c, candLeft, 44, 48)) {
              c.targetLane = candLeft;
              c.laneChangeCd = 4.2 + rng() * 4.5;
            }
          }
          // 2) Rechtsfahrgebot: Zurueck nach rechts wechseln, wenn grosse freie Luecke (> 85 m voraus)
          //    oder wenn auf der linken Spur ein noch schnelleres Auto von hinten auflaeuft!
          else if (c.laneIdx < 2) {
            const candRight = c.laneIdx + 1;
            const aheadReq = (c.laneIdx === 0 && rearFastApproaching) ? 55 : (c.laneIdx === 1 ? 88 : 105);
            const behindReq = (c.laneIdx === 0 && rearFastApproaching) ? 24 : 36;
            const wantsRight = (c.laneIdx === 0 && rearFastApproaching)
              || (c.laneIdx === 1 && c.vDes < 49.0)
              || (c.laneIdx === 0 && c.vDes < 62.0 && rng() < 0.35);
            if (wantsRight && isLaneClear(c, candRight, aheadReq, behindReq)) {
              c.targetLane = candRight;
              c.laneChangeCd = 4.5 + rng() * 5.0;
            }
          }
        }

        const spNow = vfAbSampleS(A, c.s);
        const bauShift = (bauAhead && spNow) ? (bauAhead.side > 0 ? -0.9 : 0.9) * Math.abs(spNow.bauMask || 0) : 0;
        const qGoal = VF_AB_LANES[c.targetLane] + bauShift;
        const dq = qGoal - c.q;
        const maxLat = 1.85 * dt;
        const stepQ = vfAbClamp(dq, -maxLat, maxLat);
        c.q += stepQ;
        c.qVel = dt > 1e-4 ? (stepQ / dt) : 0;
        if (Math.abs(dq) < 0.15) c.laneIdx = c.targetLane;

        // Ueberhol-Zaehler (still fuer Ausfahrt-Statistik, KEIN Trick-Banner!)
        if (!c.passedByPlayer && A.s > c.s + 4.0) {
          c.passedByPlayer = true;
          A.overtakes++;
        }
      } else {
        // Leichtes IDM auf der Gegenfahrbahn, damit Gegenverkehr nie ineinander faehrt!
        let leadGap = 160, leadV = c.vDes;
        for (let j = 0; j < A.traffic.length; j++) {
          if (i === j) continue;
          const o = A.traffic[j];
          if (o.dir !== -1 || Math.abs(o.q - c.q) > 2.35) continue;
          const ds = c.s - o.s - (o.slot.halfL + c.slot.halfL);
          if (ds > 0 && ds < leadGap) { leadGap = ds; leadV = o.v; }
        }
        const safeGap = 10.0 + c.v * 1.1;
        let acc = 1.6 * (1.0 - Math.pow(c.v / Math.max(6, c.vDes), 4));
        if (leadGap < safeGap * 2.0) {
          const dv = c.v - leadV;
          const sStar = safeGap + Math.max(0, c.v * 0.8 + (c.v * dv) / 6.5);
          acc -= 2.6 * Math.pow(sStar / Math.max(3.0, leadGap), 2);
        }
        c.v = vfAbClamp(c.v + vfAbClamp(acc, -6.5, 2.0) * dt, 6.0, 68.0);
        c.qVel = 0;
      }

      c.s += c.dir * c.v * dt;
      c.wheelAngle = (c.wheelAngle + (c.v / Math.max(0.25, c.slot.wheelR)) * dt) % (Math.PI * 2);

      const sp = vfAbSampleS(A, c.s);
      if (!sp) continue;
      c.xM = sp.xM + sp.rx * c.q;
      c.zM = sp.yM + sp.ry * c.q;
      c.yM = vfAbTerrainHeightAt(sp, c.q);

      // Leichte Spurwechsel-Drehung beim Ueberholen/Wiedereinordnen (wirkt extrem natuerlich!)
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

    // 4. OBB-Kollision fuer P1 (in der Luft > 3.2 m automatisch deaktiviert)
    vfAbTrafficCollidePlayer(A, playerX, playerY, playerVxM, playerVzM, st, nr, aglM);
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
        return;
      }
    }
    if (!isP2) {
      A._freezeX = VF.x;
      A._freezeY = VF.y;
    }

    A.isAirborne = false;
    const hint = isP2 ? A.p2Idx : A.idx;
    const o = vfAbProj(A, VF.x, VF.y, hint, false);
    if (!o) return;

    const sc = VF_AB_MASSSTAB;
    const kmhNow = (typeof vfAnzeigeKmh === 'function' && st)
      ? Math.abs(vfAnzeigeKmh(st.speedKmh || 0))
      : Math.abs((st && st.speedKmh) || 0) * 50;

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
      const maxSNeed = Math.max(A.s, A.p2Active ? A.p2S : 0) + 920;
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
      if (A.p2S + 920 > A.sNext) vfAbVorausBauen(A, A.p2S + 920);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, [A.p2S]);
    }

    // Sanftes Fahrwerk-Nick & -Roll fuer P1 & P2
    const Hb = vfAbHz(VF.x, VF.y, VF.h);
    if (dt > 1e-4) {
      const aL = 1 - Math.exp(-dt / 0.055);
      VF.gelP = VF.gelP === undefined ? (Hb.p || 0) : VF.gelP + ((Hb.p || 0) - VF.gelP) * aL;
      VF.gelR = VF.gelR === undefined ? (Hb.r || 0) : VF.gelR + ((Hb.r || 0) - VF.gelR) * aL;
    }

    // Standstreifen-Rumble-Strip bei q = +4.05 m (fuer P1 & P2 getrennt)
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

    // Abseits-Status & Schutzplanken-Kollision fuer P1 & P2
    const rightLim = VF_AB_RIGHT_WALL_Q + (o.exW || 0);
    VF.abseits = (o.qM < -7.35 || o.qM > 7.65 + (o.exW || 0));

    if (o.qM < VF_AB_LEFT_WALL_Q + 0.92) {
      const corr = (VF_AB_LEFT_WALL_Q + 0.92) - o.qM;
      VF.x += o.rx * corr * sc; VF.y += o.ry * corr * sc;
      if (st) st.speedKmh *= Math.max(0.75, 1.0 - dt * 1.4);
      if (kmhNow > 25 && typeof padRumble === 'function') padRumble(0.32, 0.45, 70, 'stoss', nr || 1);
    } else if (o.qM > rightLim - 0.92) {
      const corr = o.qM - (rightLim - 0.92);
      VF.x -= o.rx * corr * sc; VF.y -= o.ry * corr * sc;
      if (st) st.speedKmh *= Math.max(0.75, 1.0 - dt * 1.4);
      if (kmhNow > 25 && typeof padRumble === 'function') padRumble(0.32, 0.45, 70, 'stoss', nr || 1);
    }

    // Baustellen-Betonwand-Kollision fuer P1 & P2
    const sNow = o.s;
    const bauNow = vfAbBaustelleBei(A, sNow);
    if (bauNow && sNow >= bauNow.s0 && sNow <= bauNow.s1) {
      if (bauNow.side > 0 && o.qM > 0.35) {
        const corr = o.qM - 0.35;
        VF.x -= o.rx * corr * sc; VF.y -= o.ry * corr * sc;
        if (st) st.speedKmh *= 0.82;
        if (typeof padRumble === 'function') padRumble(0.45, 0.55, 85, 'stoss', nr || 1);
      } else if (bauNow.side < 0 && o.qM < -3.05) {
        const corr = -3.05 - o.qM;
        VF.x += o.rx * corr * sc; VF.y += o.ry * corr * sc;
        if (st) st.speedKmh *= 0.82;
        if (typeof padRumble === 'function') padRumble(0.45, 0.55, 85, 'stoss', nr || 1);
      }
    }

    // Verkehr: Bewegung EINMAL pro Bild (bei P1), OBB-Kollision fuer BEIDE Spieler!
    if (!isP2) {
      const pVxM = (VF.vxW || 0) / sc, pVzM = (VF.vyW || 0) / sc;
      vfAbTrafficStep(A, dt, VF.x, VF.y, pVxM, pVzM, st, 1, 0);
    } else {
      let p2VxM = 0, p2VzM = 0;
      if (A.p2PrevX !== null && A.p2PrevY !== null && dt > 1e-4) {
        p2VxM = (VF.x - A.p2PrevX) / (dt * sc);
        p2VzM = (VF.y - A.p2PrevY) / (dt * sc);
      }
      A.p2PrevX = VF.x;
      A.p2PrevY = VF.y;
      vfAbTrafficCollidePlayer(A, VF.x, VF.y, p2VxM, p2VzM, st, 2, 0);
    }

    // Echte BAB A 7 Ausfahrt erkennen!
    const exNow = vfAbAusfahrtBei(A, sNow);
    if (exNow && sNow > exNow.sSplit + 35 && o.qM > 11.2) {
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
              const spNext = vfAbSampleS(VF.autobahn, exNow.sEnd + 25);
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
        // Im Splitscreen / Multiplayer andere Spieler nicht einfrieren -> Toast & sauber weiter auf A 7!
        const spNext = vfAbSampleS(A, exNow.sEnd + 25);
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

    // Weite Projektion (wideSearch = true), damit auch weite Kurvenfluege abseits der Trasse nie die Spur verlieren!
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

      // 5 Chunks voraus & 3 hinterher streamen -> weite Fernsicht aus der Luft!
      const maxSNeed = Math.max(A.s, A.p2Active ? A.p2S : 0) + 1200;
      vfAbVorausBauen(A, maxSNeed);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, A.p2Active ? [A.p2S] : null);

      // Verkehr weiterbewegen; in der Luft (> 3.2 m AGL) KEINE OBB-Autokollision & kein Leitplanken-Clamp!
      vfAbTrafficStep(A, dt, VF.x, VF.y, vxM, vzM, null, 1, aglM);
    } else {
      A.p2Active = true;
      A.p2Idx = o.idx;
      A.p2S = o.s;
      A.p2Q = o.qM;
      A.p2PrevX = VF.x;
      A.p2PrevY = VF.y;
      if (A.p2S + 1200 > A.sNext) vfAbVorausBauen(A, A.p2S + 1200);
      if (VF.gl) vfAbChunksAktualisieren(A, VF.gl, [A.p2S]);
      if (aglM <= 3.2) {
        vfAbTrafficCollidePlayer(A, VF.x, VF.y, vxM, vzM, null, 2, aglM);
      }
    }

    // Im Flugmodus gibt es kein "Neben der Bahn" und kein Leitplanken-Clamping ueber Boden + 0.35!
    if (inAir) VF.abseits = false;
  }

  // ---- Haupt-Renderpass (Terrain + Props + Schilderbruecken + Blinklichter + 3D-Verkehr + Gegenverkehr-Scheinwerfer) ----
  function vfAutobahnMalen(gl, pv, auge) {
    const A = VF.autobahn;
    if (!A || !A.res) return;
    const R = A.res;
    const sc = VF_AB_MASSSTAB;
    const tz = typeof vfTz === 'function' ? vfTz() : { horizont: [0.66, 0.78, 0.90], sonne: [1, 0.96, 0.9], himmel: [0.5, 0.65, 0.85] };
    const nass = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    const nacht = typeof vfNachtLicht === 'function' ? vfNachtLicht() : 0;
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

    // 1. Fahrbahn, Gegenfahrbahn & Huegel-Terrain (Ultra PBR oder Fallback)
    const TP = R.u3Prog || R.stdProg;
    if (TP) {
      gl.useProgram(TP.p);
      for (let i = 0; i < 16; i++) TP.pv[i] = pv[i];
      if (TP.u3) {
        const U = VF.u3P, T = U && U.T, u = TP.u;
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
        const u = TP.u;
        if (u.m) gl.uniformMatrix4fv(u.m, false, TP.pv);
        if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
        if (u.sonne) gl.uniform3f(u.sonne, sunCol[0], sunCol[1], sunCol[2]);
        if (u.himmel) gl.uniform3f(u.himmel, skyCol[0], skyCol[1], skyCol[2]);
        if (u.nebel) gl.uniform3f(u.nebel, horCol[0], horCol[1], horCol[2]);
        if (u.nass) gl.uniform1f(u.nass, nass);
        if (u.nacht) gl.uniform1f(u.nacht, nacht);
      }
      const stride = VF_AB_TERR_STRIDE * 4;
      A.chunks.forEach((ch) => {
        if (!ch.tBuf || !ch.tN) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.tBuf);
        if (TP.ap >= 0) { gl.enableVertexAttribArray(TP.ap); gl.vertexAttribPointer(TP.ap, 3, gl.FLOAT, false, stride, 0); }
        if (TP.an >= 0) { gl.enableVertexAttribArray(TP.an); gl.vertexAttribPointer(TP.an, 3, gl.FLOAT, false, stride, 12); }
        if (TP.amt >= 0) { gl.enableVertexAttribArray(TP.amt); gl.vertexAttribPointer(TP.amt, 4, gl.FLOAT, false, stride, 24); }
        if (TP.aex >= 0) { gl.enableVertexAttribArray(TP.aex); gl.vertexAttribPointer(TP.aex, 2, gl.FLOAT, false, stride, 40); }
        gl.drawArrays(gl.TRIANGLES, 0, ch.tN);
      });
      if (TP.ap >= 0) gl.disableVertexAttribArray(TP.ap);
      if (TP.an >= 0) gl.disableVertexAttribArray(TP.an);
      if (TP.amt >= 0) gl.disableVertexAttribArray(TP.amt);
      if (TP.aex >= 0) gl.disableVertexAttribArray(TP.aex);
      if (TP.u3 && typeof vfU3RallyeEnde === 'function') vfU3RallyeEnde(gl);
    }

    // 2. Schutzplanken, Leitpfosten, Bruecken, Fachwerk-Portale, Baustellen-Baken & Betonwaende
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
    if (u3F) {
      const L = u3F.loc;
      for (let i = 0; i < 16; i++) { L.pv[i] = pv[i]; L.w16[i] = VF_EINS[i]; }
      gl.uniformMatrix4fv(L.m, false, L.pv);
      gl.uniformMatrix4fv(L.w, false, L.w16);
      A.chunks.forEach((ch) => {
        if (!ch.pBuf || !ch.pN) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.pBuf);
        gl.enableVertexAttribArray(L.p); gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(L.c); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, ch.pN);
      });
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    } else if (VF.prog && VF.loc) {
      const L = VF.loc;
      gl.useProgram(VF.prog);
      for (let i = 0; i < 16; i++) { L.pv[i] = pv[i]; L.w16[i] = VF_EINS[i]; }
      gl.uniformMatrix4fv(L.m, false, L.pv);
      if (L.w) gl.uniformMatrix4fv(L.w, false, L.w16);
      if (L.alf) gl.uniform1f(L.alf, 1);
      if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, L);
      if (L.aug && auge) gl.uniform3f(L.aug, auge[0], auge[1], auge[2]);
      A.chunks.forEach((ch) => {
        if (!ch.pBuf || !ch.pN) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.pBuf);
        gl.enableVertexAttribArray(L.p); gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(L.c); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, ch.pN);
      });
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }

    // 3. Blinkende gelbe Baustellen-Warnleuchten & LED-Pfeile (1.8 Hz Takt)
    const blinkOn = (Math.floor((performance.now() || 0) / 360) & 1) === 0;
    if (blinkOn && VF.prog && VF.loc) {
      const L = VF.loc;
      gl.useProgram(VF.prog);
      for (let i = 0; i < 16; i++) { L.pv[i] = pv[i]; L.w16[i] = VF_EINS[i]; }
      gl.uniformMatrix4fv(L.m, false, L.pv);
      if (L.w) gl.uniformMatrix4fv(L.w, false, L.w16);
      if (L.alf) gl.uniform1f(L.alf, 1);
      if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, L);
      A.chunks.forEach((ch) => {
        if (!ch.fBuf || !ch.fN) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.fBuf);
        gl.enableVertexAttribArray(L.p); gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(L.c); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.TRIANGLES, 0, ch.fN);
      });
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }

    // 4. Blaue BAB A 7 Schilderbruecken, 1000m-Tafeln, 300/200/100m-Baken, Gore-Schilder & Entfernungstafeln
    if (R.signProg) {
      const SP = R.signProg;
      gl.useProgram(SP.p);
      for (let i = 0; i < 16; i++) SP.pv[i] = pv[i];
      gl.uniformMatrix4fv(SP.m, false, SP.pv);
      gl.uniform1i(SP.tx, 0);
      if (SP.aug && auge) gl.uniform3f(SP.aug, auge[0], auge[1], auge[2]);
      if (SP.nebel) gl.uniform3f(SP.nebel, horCol[0], horCol[1], horCol[2]);
      gl.activeTexture(gl.TEXTURE0);
      A.chunks.forEach((ch) => {
        if (!ch.signs || !ch.signs.length) return;
        for (let k = 0; k < ch.signs.length; k++) {
          const sg = ch.signs[k];
          if (!sg.buf || !sg.tx) continue;
          gl.bindTexture(gl.TEXTURE_2D, sg.tx);
          gl.uniform1f(SP.hell, (nacht > 0.35 ? 0.78 : 1.0) * (sg.emissive || 1.0));
          gl.bindBuffer(gl.ARRAY_BUFFER, sg.buf);
          gl.enableVertexAttribArray(SP.ap); gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 20, 0);
          gl.enableVertexAttribArray(SP.auv); gl.vertexAttribPointer(SP.auv, 2, gl.FLOAT, false, 20, 12);
          gl.drawArrays(gl.TRIANGLES, 0, sg.n);
        }
      });
      gl.disableVertexAttribArray(SP.ap); gl.disableVertexAttribArray(SP.auv);
    }

    // 5. 3D-PBR Autobahn-Verkehr (alle 6 europaeischen Fahrzeugklassen in max. 6 Instanced Drawcalls!)
    if (A.traffic.length && typeof vfVerkehrMalen === 'function') {
      vfVerkehrMalen(gl, pv, auge, nacht, A.traffic, sc);
    }

    // 6. Klare Tagfahrlicht-/Scheinwerfer-Lichter auf der Gegenfahrbahn (weithin ueber den Mittelstreifen sichtbar!)
    if (R.glowProg && A.traffic.length && auge && !VF.umwPass && !VF.spiegelPass) {
      const GP = R.glowProg;
      const data = GP.data;
      let ptr = 0;
      const radM = 0.34 + nacht * 0.56;
      const radW = radM * sc;
      for (let i = 0; i < A.traffic.length && ptr + 60 <= data.length; i++) {
        const c = A.traffic[i];
        if (c.dir >= 0 || c.fade < 0.25) continue;
        // Frontposition + seitliche Scheinwerfer-Offsets in Welteinheiten
        const lx = -c.fz, lz = c.fx;
        const frontX = (c.xM + c.fx * (c.slot.halfL + 0.08)) * sc;
        const frontY = (c.yM + Math.min(0.92, c.slot.heightM * 0.44)) * sc;
        const frontZ = (c.zM + c.fz * (c.slot.halfL + 0.08)) * sc;
        const sideW = c.slot.halfW * 0.72 * sc;
        // Kamera-Billboard-Achsen fuer sauberen Lichtkranz aus jeder Perspektive
        const vx = auge[0] - frontX, vy = auge[1] - frontY, vz = auge[2] - frontZ;
        const vl = Math.hypot(vx, vy, vz);
        if (vl < 2.0 || vl > 680 * sc) continue;
        // Nur zeichnen, wenn das Gegenfahrzeug von vorn sichtbar ist
        if ((vx * c.fx + vz * c.fz) / vl < 0.08) continue;
        const rxB = vz / Math.max(0.01, Math.hypot(vx, vz));
        const rzB = -vx / Math.max(0.01, Math.hypot(vx, vz));
        const distBoost = vfAbClamp(1.0 + (vl / (190 * sc)) * 0.75, 1.0, 1.85);
        const r = radW * distBoost;
        for (const sgn of [-1, 1]) {
          const hx = frontX + lx * sideW * sgn;
          const hy = frontY;
          const hz = frontZ + lz * sideW * sgn;
          const x0 = hx - rxB * r, z0 = hz - rzB * r;
          const x1 = hx + rxB * r, z1 = hz + rzB * r;
          const y0 = hy - r, y1 = hy + r;
          data[ptr++] = x0; data[ptr++] = y0; data[ptr++] = z0; data[ptr++] = -1; data[ptr++] = -1;
          data[ptr++] = x1; data[ptr++] = y0; data[ptr++] = z1; data[ptr++] =  1; data[ptr++] = -1;
          data[ptr++] = x1; data[ptr++] = y1; data[ptr++] = z1; data[ptr++] =  1; data[ptr++] =  1;
          data[ptr++] = x0; data[ptr++] = y0; data[ptr++] = z0; data[ptr++] = -1; data[ptr++] = -1;
          data[ptr++] = x1; data[ptr++] = y1; data[ptr++] = z1; data[ptr++] =  1; data[ptr++] =  1;
          data[ptr++] = x0; data[ptr++] = y1; data[ptr++] = z0; data[ptr++] = -1; data[ptr++] =  1;
        }
      }
      if (ptr > 0) {
        gl.useProgram(GP.p);
        for (let i = 0; i < 16; i++) GP.pv[i] = pv[i];
        gl.uniformMatrix4fv(GP.m, false, GP.pv);
        gl.uniform4f(GP.col, 1.0, 0.96, 0.84, 0.42 + nacht * 0.48);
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
        gl.disableVertexAttribArray(GP.ap);
        gl.disableVertexAttribArray(GP.auv);
      }
    }

    if (gl2 && typeof vfGl2VaoEnde === 'function') vfGl2VaoEnde(gl);
  }

  // ---- Kompaktes HUD oben links (BAB A 7, KEINE Trick-Banner, KEINE Geviertstriche!) ----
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

  // ---- Start, Start-Slots (P1 / Splitscreen P2 / Multiplayer / Flugzeug), Reset & Beenden ----
  function vfAutobahnStarten(gl, schicht, opts) {
    const seedOpt = opts && opts.seed !== undefined ? opts.seed : undefined;
    const A = vfAbStateNeu(seedOpt);
    if (gl) {
      A.res = {
        u3Prog: vfAbU3TerrainProg(gl),
        stdProg: vfAbStdTerrainProg(gl),
        signProg: vfAbSignProg(gl),
        glowProg: vfAbGlowProg(gl),
        signTexCache: new Map(),
      };
      vfAbChunksAktualisieren(A, gl);
    }
    vfAbPopulateInitialTraffic(A);
    if (schicht) schicht.classList.add('vf-autobahn-aktiv');
    return A;
  }

  // Startposition fuer P1 (slotIdx=0), Splitscreen P2 (slotIdx=1) & Multiplayer-Gitter (slotIdx >= 0)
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
      // Multiplayer-Startplaetze >= 2 sauber mit 12 m (bzw. 20 m fuer Luftfahrzeuge) Abstand gestaffelt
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
    const sCur = isP2 && A.p2Active ? A.p2S : A.s;
    const sReset = Math.max(20, Number.isFinite(sCur) ? sCur : 22);
    const qReset = (isP2 && isAir) ? 2.2 : VF_AB_SHOULDER_Q;
    const sp = vfAbSampleS(A, sReset);
    const sc = VF_AB_MASSSTAB;

    if (sp) {
      VF.x = (sp.xM + sp.rx * qReset) * sc;
      VF.y = (sp.yM + sp.ry * qReset) * sc;
      VF.h = sp.h;
    }

    A.exitDialogOpen = false;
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

    // Verkehr im direkten Reset-Bereich freiraeumen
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
      if (A.res) {
        if (A.res.signTexCache) A.res.signTexCache.forEach((tx) => { if (tx) gl.deleteTexture(tx); });
        if (A.res.u3Prog && A.res.u3Prog.p) gl.deleteProgram(A.res.u3Prog.p);
        if (A.res.stdProg && A.res.stdProg.p) gl.deleteProgram(A.res.stdProg.p);
        if (A.res.signProg && A.res.signProg.p) gl.deleteProgram(A.res.signProg.p);
        if (A.res.glowProg) {
          if (A.res.glowProg.buf) gl.deleteBuffer(A.res.glowProg.buf);
          if (A.res.glowProg.p) gl.deleteProgram(A.res.glowProg.p);
        }
      }
    }
    if (typeof VF !== 'undefined' && VF) VF.autobahn = null;
  }
