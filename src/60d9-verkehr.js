  // =========================================================================
  // COSTA CORSA OPEN WORLD - ZERO-LAG DETERMINISTIC MULTIPLAYER AI TRAFFIC
  // =========================================================================
  // Deterministischer Server-Clock-Verkehr (0 zusaetzliche Netzwerkpakete!):
  //   - Synchronisierte Basis-Position sBase(tSec) = (phase0 + vNominal * tSec) % laneLen
  //     aus Server-Uhr (imCfJetzt / imRennenServerJetzt) + deterministischem Raum-Seed.
  //   - 480-m-Streaming-Blase um das Spielerfahrzeug mit weichem Bayer-Dither-Fade (430..480 m).
  //   - Lokale IDM-Bremsung & Vorfahrt fuer Spieler, MP-Geister (im.geister) und vorausfahrenden Verkehr
  //     mit dynamischen Bremslichtern, Warnblinker-Unfallerholung (4 s -> Fade -> Spline-Reset) und OBB-Kollision.
  //   - 6 gefaste europaeische 3D-Fahrzeugklassen (Hatchback, Touring Sedan, Sport Coupe,
  //     Delivery Van, Riviera Tour Bus, Alpine 4x4 SUV) mit 24-Segment-Aluraedern, Clearcoat-PBR,
  //     reflektierendem Glas, Scheinwerfern/Bremslichtern/Warnblinkern & weichem Bodenschatten.

  const VF_VERKEHR_STORE = 'omegasim-ow-verkehr';
  const VF_VERKEHR_DEFAULT_SCALE = 1.845;
  const VF_VERKEHR_STREAM_M = 480.0;
  const VF_VERKEHR_FADE_START_M = 430.0;
  const VF_VERKEHR_DENSITY_CAP = [0, 24, 44, 64];
  const VF_VERKEHR_DENSITY_CAP_PERF = [0, 14, 26, 40];
  const VF_VERKEHR_STRIDE = 13; // px,py,pz, nx,ny,nz, cr,cg,cb, gloss,ao,partType,wheelHubZ
  const VF_VERKEHR_INST_FLOATS = 24; // 6 x vec4: iM0, iM1, iM2, iPos, iPaint, iAcc (96 Byte/Instanz)
  const VF_VERKEHR_TICK_MS = 16; // Feste 62.5-Hz-Server-Tick-Quantisierung -> 0 mm Drift bei 60 Hz vs 144 Hz!
  const VF_VERKEHR_TICK_S = 0.016;

  // 6 europaeische Fahrzeugklassen (exakte Vorbildmasse in Metern)
  const VF_VERKEHR_KLASSEN = [
    { kind: 0, id: 'hatch', name: 'Euro Compact Hatchback', lengthM: 4.25, widthM: 1.80, heightM: 1.44, wheelR: 0.32, wheelbaseM: 2.62, maxKmh: 132, busOnly: false },
    { kind: 1, id: 'sedan', name: 'Euro Touring Sedan',     lengthM: 4.75, widthM: 1.86, heightM: 1.42, wheelR: 0.34, wheelbaseM: 2.84, maxKmh: 148, busOnly: false },
    { kind: 2, id: 'coupe', name: 'Sport Coupe',            lengthM: 4.55, widthM: 1.92, heightM: 1.30, wheelR: 0.34, wheelbaseM: 2.72, maxKmh: 158, busOnly: false },
    { kind: 3, id: 'van',   name: 'Mediterranean Van',      lengthM: 5.35, widthM: 2.02, heightM: 2.38, wheelR: 0.37, wheelbaseM: 3.36, maxKmh: 112, busOnly: false },
    { kind: 4, id: 'bus',   name: 'Riviera Tour Bus',       lengthM: 10.20, widthM: 2.48, heightM: 3.05, wheelR: 0.50, wheelbaseM: 5.65, maxKmh: 92,  busOnly: true  },
    { kind: 5, id: 'suv',   name: 'Alpine 4x4 SUV',         lengthM: 4.65, widthM: 1.94, heightM: 1.72, wheelR: 0.39, wheelbaseM: 2.78, maxKmh: 134, busOnly: false },
  ];

  // Authentische europaeische Lackpalette (sRGB 0..1: [mainRGB, accentRGB])
  const VF_VERKEHR_LACKE = [
    { id: 'silver',    c: [0.76, 0.78, 0.81], a: [0.22, 0.24, 0.27] }, // Metallic Silver
    { id: 'white',     c: [0.91, 0.91, 0.89], a: [0.16, 0.20, 0.26] }, // Alpine White
    { id: 'navy',      c: [0.09, 0.16, 0.30], a: [0.76, 0.78, 0.82] }, // Deep Navy
    { id: 'anthracite',c: [0.21, 0.23, 0.26], a: [0.68, 0.70, 0.74] }, // Anthracite Grey
    { id: 'rosso',     c: [0.76, 0.10, 0.09], a: [0.14, 0.14, 0.16] }, // Rosso Corsa
    { id: 'brg',       c: [0.07, 0.25, 0.16], a: [0.78, 0.72, 0.56] }, // British Racing Green
    { id: 'riviera',   c: [0.13, 0.42, 0.68], a: [0.90, 0.90, 0.88] }, // Riviera Blue
    { id: 'sand',      c: [0.74, 0.66, 0.52], a: [0.26, 0.24, 0.22] }, // Warm Sand
    { id: 'champagne', c: [0.72, 0.64, 0.46], a: [0.24, 0.22, 0.20] }, // Champagne Gold
    { id: 'bus_ivory', c: [0.92, 0.90, 0.81], a: [0.11, 0.35, 0.64] }, // Bus Ivory-Blue
  ];

  // Klassen-spezifische Lackgewichte (Indizes in VF_VERKEHR_LACKE)
  const VF_VERKEHR_KLASSEN_LACKE = [
    [0, 1, 2, 3, 4, 6, 7, 1, 0, 3],       // 0: Hatchback
    [0, 1, 2, 3, 5, 6, 8, 0, 2, 3],       // 1: Touring Sedan
    [4, 6, 0, 1, 5, 8, 3, 4, 2, 6],       // 2: Sport Coupe
    [1, 1, 1, 0, 7, 6, 1, 0, 2, 1],       // 3: Delivery Van
    [9, 9, 9, 9, 6, 1, 9, 2, 9, 9],       // 4: Riviera Bus
    [3, 1, 0, 5, 7, 2, 8, 3, 6, 5],       // 5: Alpine 4x4 SUV
  ];

  const vfVerkehrSt = {
    init: false,
    scale: VF_VERKEHR_DEFAULT_SCALE,
    groundFn: null,
    groundInMeters: false,
    lanes: [],
    slots: [],
    activeMap: new Map(),
    activeList: [],
    minimapBuf: [],
    ghostVel: new Map(),
    seedStr: 'costa_corsa',
    seedHash: 0,
    density: 2,
    densityLoaded: false,
    soloClockMs: 0,
    soloRealMs: 0,
    lastClockMs: 0,
    lastTick: -1,
    lastStepClockMs: 0,
    fallbackAccumMs: 0,
    syncedMp: false,
    frameSeq: 0,
    lastPlayerM: null,
    clearBubble: null,
    meshCache: [null, null, null, null, null, null],
    gpu: null,
    eb: new Float32Array(24),
    lastRenderList: null,
    lastRenderScale: VF_VERKEHR_DEFAULT_SCALE,
    lastRenderNight: 0,
  };

  // ---- Deterministische Mathe- & Hash-Helfer ----
  function vfVkClamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function vfVkSmooth(edge0, edge1, x) {
    const t = vfVkClamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function vfVkMod(a, n) {
    if (!(n > 0)) return 0;
    const r = a % n;
    return r < 0 ? r + n : r;
  }
  function vfVkHashStr(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || 'costa_corsa');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function vfVkHashU32(seed, a, b, salt) {
    let h = (seed ^ Math.imul((a | 0) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
    h = Math.imul(h ^ (h >>> 13) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35), 0x27d4eb2d) >>> 0;
    h ^= Math.imul((salt | 0) + 0x165667b1, 0x9e3779b1) >>> 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x846ca68b) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }
  function vfVkRand01(seed, a, b, salt) {
    return vfVkHashU32(seed, a, b, salt) / 4294967296;
  }

  function vfVkScale() {
    if (vfVerkehrSt.scale > 0) return vfVerkehrSt.scale;
    if (typeof VF !== 'undefined' && VF && VF.frei && VF.frei.massstab > 0) return VF.frei.massstab;
    return VF_VERKEHR_DEFAULT_SCALE;
  }

  // ---- Dichte-Einstellung (localStorage 'omegasim-ow-verkehr', 0..3, Default 2) ----
  function vfVerkehrDichteLesen() {
    if (!vfVerkehrSt.densityLoaded) {
      let raw = null;
      try {
        if (typeof vfLsLesen === 'function') raw = vfLsLesen(VF_VERKEHR_STORE);
        else if (typeof localStorage !== 'undefined' && localStorage) raw = localStorage.getItem(VF_VERKEHR_STORE);
      } catch (e) { raw = null; }
      const n = raw !== null && raw !== undefined && raw !== '' ? parseInt(raw, 10) : 2;
      vfVerkehrSt.density = (Number.isFinite(n) && n >= 0 && n <= 3) ? n : 2;
      vfVerkehrSt.densityLoaded = true;
    }
    return vfVerkehrSt.density;
  }

  function vfVerkehrDichteSetzen(d) {
    const val = vfVkClamp(parseInt(d, 10), 0, 3);
    const clean = Number.isFinite(val) ? val : 2;
    vfVerkehrSt.density = clean;
    vfVerkehrSt.densityLoaded = true;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(VF_VERKEHR_STORE, String(clean));
      if (typeof vfLsUngueltig === 'function') vfLsUngueltig(VF_VERKEHR_STORE);
    } catch (e) { /* Speicher gesperrt */ }
    if (clean === 0) {
      vfVerkehrSt.activeMap.clear();
      vfVerkehrSt.activeList.length = 0;
      vfVerkehrSt.minimapBuf.length = 0;
    }
    return clean;
  }

  function vfVkIstPerfModus() {
    if (typeof vfU3Stufe === 'function' && vfU3Stufe() <= 1) return true;
    if (typeof VF !== 'undefined' && VF && VF.grafik === false) return true;
    return false;
  }
  function vfVkMaxActive(density) {
    const caps = vfVkIstPerfModus() ? VF_VERKEHR_DENSITY_CAP_PERF : VF_VERKEHR_DENSITY_CAP;
    return caps[vfVkClamp(density | 0, 0, caps.length - 1)] || 0;
  }

  // ---- Zero-Lag Deterministische Server-Uhr & Raum-Seed (Internet + WLAN MP!) ----
  function vfVkMpRaumInfo() {
    const isIm = (typeof im !== 'undefined' && !!im && !!im.an && !!im.raum);
    if (isIm) {
      const code = (im.raum && (im.raum.code || im.raum.id)) ? String(im.raum.code || im.raum.id) : 'costa_corsa';
      const roomDens = Number.isFinite(im.raum && im.raum.verkehrDichte) ? vfVkClamp(im.raum.verkehrDichte | 0, 0, 3) : 2;
      return { mp: true, mode: 'im', seed: code, density: roomDens };
    }
    const isWlan = (typeof mp !== 'undefined' && !!mp && !!mp.an);
    if (isWlan) {
      const seed = String(mp.rennenId || mp.host || 'wlan_cc');
      const roomDens = Number.isFinite(mp.verkehrDichte) ? vfVkClamp(mp.verkehrDichte | 0, 0, 3) : 2;
      return { mp: true, mode: 'wlan', seed, density: roomDens };
    }
    return { mp: false, mode: 'solo', seed: 'costa_corsa', density: -1 };
  }

  function vfVerkehrUhrMs() {
    const info = vfVkMpRaumInfo();
    if (info.mp) {
      vfVerkehrSt.syncedMp = true;
      let t = NaN;
      if (info.mode === 'wlan') {
        if (typeof mgHostJetzt === 'function') t = mgHostJetzt();
        else t = Date.now() + ((typeof mp !== 'undefined' && mp && Number.isFinite(mp.offset)) ? mp.offset : 0);
      } else {
        const cfReady = (typeof imCf !== 'undefined' && imCf && imCf.clockReady);
        if (cfReady && typeof imCfJetzt === 'function') {
          t = imCfJetzt();
        } else if (typeof imRennenServerJetzt === 'function') {
          t = imRennenServerJetzt();
        } else if (typeof imCfJetzt === 'function') {
          t = imCfJetzt();
        } else {
          t = Date.now();
        }
      }
      if (!Number.isFinite(t)) t = Date.now();
      vfVerkehrSt.lastClockMs = t;
      return t;
    }
    vfVerkehrSt.syncedMp = false;
    const now = Date.now();
    const isPaused = !!((typeof VF !== 'undefined' && VF && VF.pause)
      || (typeof paused !== 'undefined' && paused));
    if (!vfVerkehrSt.soloRealMs) {
      vfVerkehrSt.soloRealMs = now;
      vfVerkehrSt.soloClockMs = now;
    } else if (!isPaused) {
      const delta = now - vfVerkehrSt.soloRealMs;
      if (delta > 0 && delta < 60000) vfVerkehrSt.soloClockMs += delta;
      else if (delta >= 60000) vfVerkehrSt.soloClockMs = now;
    }
    vfVerkehrSt.soloRealMs = now;
    vfVerkehrSt.lastClockMs = vfVerkehrSt.soloClockMs;
    return vfVerkehrSt.soloClockMs;
  }

  // ---- Strassen- & Spur-Bogenlaengentabellen + Deterministische Slots ----
  function vfVkBusErlaubt(lane, road) {
    if (lane && lane.allowBus === false) return false;
    const speedKmh = Number(lane && lane.speedKmh) || Number(road && road.speedKmh) || 50;
    if (speedKmh < 45 || speedKmh > 130) return false;

    const tag = String(
      (lane && (lane.roadType || lane.type || lane.kind || lane.id || lane.roadId)) || ''
    ) + ' ' + String(
      (road && (road.roadType || road.type || road.kind || road.id || road.name)) || ''
    );
    if (/touge|pass|mountain|country|dirt|gravel|offroad|narrow|alley|serpentine|hairpin|trail|berg|cobble|rally|runway|club|causeway|_fast\b|\bmx\b/i.test(tag)) {
      return false;
    }

    const explicitW = Number(lane && (lane.roadWidth || lane.width)) || Number(road && road.width) || 0;
    const lanesRaw = Number(lane && lane.lanes) || Number(road && road.lanes) || 0;
    if (explicitW > 0) {
      if (explicitW < 9.0) return false;
      if (lanesRaw > 0 && lanesRaw < 2) return false;
      return true;
    }
    if (lanesRaw >= 2 && /highway|autobahn|motorway|boulevard|city|avenue|coastal|ring|main/i.test(tag)) {
      return true;
    }
    return lanesRaw >= 3;
  }

  function vfVkSlotBaseS(slot, laneLen, tSec) {
    const breath = slot.modDispM > 0 ? slot.modDispM * Math.sin(slot.modOmega * tSec + slot.modPhase) : 0;
    return vfVkMod(slot.phase0 + slot.vConvoy * tSec + breath, laneLen);
  }
  function vfVkSlotBaseV(slot, tSec) {
    const breathV = slot.modDispM > 0 ? slot.modDispM * slot.modOmega * Math.cos(slot.modOmega * tSec + slot.modPhase) : 0;
    return Math.max(3.5, slot.vConvoy + breathV);
  }

  function vfVkSlotsNeuBauen(seedStr) {
    vfVerkehrSt.seedStr = seedStr || 'costa_corsa';
    vfVerkehrSt.seedHash = vfVkHashStr(vfVerkehrSt.seedStr);
    const seed = vfVerkehrSt.seedHash;
    const slots = [];
    const lanes = vfVerkehrSt.lanes;

    for (let li = 0; li < lanes.length; li++) {
      const lane = lanes[li];
      const len = lane.totalLen;
      if (!(len >= 30)) continue;
      const rLaneSpd = vfVkRand01(seed, lane.hash, 0, 7);
      // Deterministische Spur-Konvoi-Geschwindigkeit (+-8 % Spurvarianz, plus +-12 % lokale Slot-Modulation)
      const vLaneRaw = vfVkClamp((lane.speedKmh || 50) / 3.6, 5.5, 42.0);
      const vConvoy = vfVkClamp(vLaneRaw * (0.92 + rLaneSpd * 0.16), 4.8, lane.allowBus ? 30.5 : 41.0);
      const densMult = vfVkClamp(Number(lane.density) > 0 ? Number(lane.density) : 1.0, 0.15, 3.0);

      // Basis-Abstand je nach Strassentempo & Spurdichte (skaliert fuer Dichte 3 als Vollpool)
      const baseSpacing = (76 + vConvoy * 2.25) / densMult;
      const minSafeGap = Math.max(30, vConvoy * 1.45 + 14);
      const spacing = Math.max(minSafeGap, baseSpacing * 0.65);
      const count = Math.max(1, Math.min(48, Math.floor(len / spacing)));
      const step = len / count;
      const maxBusLen = lane.allowBus ? 10.2 : 5.35;

      for (let si = 0; si < count; si++) {
        const rKind = vfVkRand01(seed, lane.hash, si, 11);
        const rCol  = vfVkRand01(seed, lane.hash, si, 23);
        const rSpd  = vfVkRand01(seed, lane.hash, si, 37);
        const rPh   = vfVkRand01(seed, lane.hash, si, 53);
        const rMod  = vfVkRand01(seed, lane.hash, si, 71);

        // Fahrzeugklasse (Busse ausschliesslich auf breiten Highway/Boulevard/City-Strassen!)
        let kind = 0;
        if (lane.allowBus) {
          if (rKind < 0.24) kind = 0;      // Hatchback
          else if (rKind < 0.50) kind = 1; // Touring Sedan
          else if (rKind < 0.63) kind = 2; // Sport Coupe
          else if (rKind < 0.78) kind = 3; // Delivery Van
          else if (rKind < 0.86) kind = 4; // Riviera Tour Bus
          else kind = 5;                   // Alpine 4x4 SUV
        } else {
          if (rKind < 0.28) kind = 0;      // Hatchback
          else if (rKind < 0.54) kind = 1; // Touring Sedan
          else if (rKind < 0.69) kind = 2; // Sport Coupe
          else if (rKind < 0.82) kind = 3; // Delivery Van
          else kind = 5;                   // Alpine 4x4 SUV
        }

        const cls = VF_VERKEHR_KLASSEN[kind];
        const pal = VF_VERKEHR_KLASSEN_LACKE[kind];
        const lackIdx = pal[Math.floor(rCol * pal.length) % pal.length];
        const lack = VF_VERKEHR_LACKE[lackIdx];

        // Deterministische Tempostreuung +-12 % als beschraenkte harmonische Geschwindigkeitsmodulation
        // -> identische Langzeit-Konvoi-Rate pro Spur (0 Ueberlappungen fuer alle tSec!), aber spuerbare +-12 % Tempodifferenz!
        const spdVar = kind === 4 ? (0.88 + rSpd * 0.10) : (0.88 + rSpd * 0.24);
        const maxV = cls.maxKmh / 3.6;
        const vNominal = Math.min(maxV, Math.max(4.5, vConvoy * spdVar));
        const modOmega = (Math.PI * 2) / (26 + rMod * 20);
        const modPhase = rPh * Math.PI * 2;
        const rawAmpM = Math.abs(vNominal - vConvoy) / modOmega;
        const safeDispM = Math.max(0, (step - maxBusLen - 22) * 0.18);
        const modDispM = Math.min(rawAmpM, safeDispM);

        // Gleichmaessige Startphase mit kleinem Jitter (garantiert > 20 m freien Puffer zwischen Nachbarn)
        const maxJitter = Math.max(0, Math.min(step * 0.12, (step - maxBusLen - 22) * 0.22));
        const phase0 = vfVkMod((si + 0.5) * step + (rPh - 0.5) * 2 * maxJitter, len);

        // Deterministischer Dichte-Tier (1 = immer ab Leicht, 2 = ab Normal, 3 = ab Dicht)
        const tierMod = si % 3;
        const tier = tierMod === 0 ? 1 : (tierMod === 1 ? 2 : 3);

        slots.push({
          uid: (li << 10) | si,
          laneIdx: li,
          slotIdx: si,
          tier,
          kind,
          paint: lack.c,
          accent: lack.a,
          liveryId: lack.id,
          phase0,
          vConvoy,
          vNominal,
          modDispM,
          modOmega,
          modPhase,
          lengthM: cls.lengthM,
          widthM: cls.widthM,
          heightM: cls.heightM,
          halfL: cls.lengthM * 0.5,
          halfW: cls.widthM * 0.5,
          wheelR: cls.wheelR,
        });
      }
    }

    vfVerkehrSt.slots = slots;
    vfVerkehrSt.activeMap.clear();
    vfVerkehrSt.activeList.length = 0;
    vfVerkehrSt.minimapBuf.length = 0;
    vfVerkehrSt.lastTick = -1;
    vfVerkehrSt.fallbackAccumMs = 0;
  }

  function vfVerkehrInit(roadsData, groundFn) {
    vfVerkehrSt.groundFn = typeof groundFn === 'function' ? groundFn : null;
    vfVerkehrSt.groundInMeters = !!(roadsData && roadsData.groundInMeters);
    const metaScale = roadsData && roadsData.meta && roadsData.meta.scale > 0 ? roadsData.meta.scale : 0;
    vfVerkehrSt.scale = (roadsData && roadsData.massstab > 0)
      ? roadsData.massstab
      : ((roadsData && roadsData.scale > 0)
        ? roadsData.scale
        : (metaScale > 0
          ? metaScale
          : ((typeof VF !== 'undefined' && VF && VF.frei && VF.frei.massstab > 0) ? VF.frei.massstab : VF_VERKEHR_DEFAULT_SCALE)));

    const worldToMeters = (roadsData && roadsData.worldUnits) ? (1 / vfVerkehrSt.scale) : 1.0;
    const roadMap = new Map();
    if (roadsData && Array.isArray(roadsData.roads)) {
      for (let i = 0; i < roadsData.roads.length; i++) {
        const r = roadsData.roads[i];
        if (r && r.id !== undefined) roadMap.set(r.id, r);
      }
    }

    const rawLanes = (roadsData && Array.isArray(roadsData.trafficLanes)) ? roadsData.trafficLanes : [];
    const builtLanes = [];

    for (let i = 0; i < rawLanes.length; i++) {
      const L = rawLanes[i];
      if (!L || !Array.isArray(L.pts) || L.pts.length < 2) continue;

      const srcPts = L.pts;
      const pts = [];
      for (let k = 0; k < srcPts.length; k++) {
        const p = srcPts[k];
        if (!p) continue;
        let x, y, z;
        if (Array.isArray(p)) {
          x = Number(p[0]) * worldToMeters;
          y = Number(p[1]) * worldToMeters;
          z = Number(p[2]) * worldToMeters;
        } else {
          x = Number(p.x) * worldToMeters;
          y = Number(p.y !== undefined ? p.y : 0) * worldToMeters;
          z = Number(p.z !== undefined ? p.z : p.y) * worldToMeters;
        }
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        if (!Number.isFinite(y)) y = 0;
        if (pts.length > 0) {
          const prev = pts[pts.length - 1];
          if (Math.hypot(x - prev[0], y - prev[1], z - prev[2]) < 0.05) continue;
        }
        pts.push([x, y, z]);
      }
      if (pts.length < 2) continue;

      const closed = !!L.closed;
      if (closed) {
        const first = pts[0], last = pts[pts.length - 1];
        if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) > 0.25) {
          pts.push([first[0], first[1], first[2]]);
        }
      }

      const n = pts.length;
      const px = new Float32Array(n);
      const py = new Float32Array(n);
      const pz = new Float32Array(n);
      const cumS = new Float32Array(n);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let acc = 0;

      for (let k = 0; k < n; k++) {
        const x = pts[k][0], y = pts[k][1], z = pts[k][2];
        px[k] = x; py[k] = y; pz[k] = z;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        if (k > 0) {
          acc += Math.hypot(x - px[k - 1], y - py[k - 1], z - pz[k - 1]);
        }
        cumS[k] = acc;
      }
      if (!(acc >= 10)) continue;

      const road = L.roadId !== undefined ? roadMap.get(L.roadId) : null;
      const speedKmh = Number(L.speedKmh) > 0 ? Number(L.speedKmh) : (road && Number(road.speedKmh) > 0 ? Number(road.speedKmh) : 60);
      const allowBus = vfVkBusErlaubt(L, road);
      const laneId = L.id !== undefined ? String(L.id) : ('lane_' + i);

      const laneObj = {
        id: laneId,
        roadId: L.roadId !== undefined ? L.roadId : laneId,
        dir: L.dir !== undefined ? Number(L.dir) : 1,
        speedKmh,
        density: Number(L.density) > 0 ? Number(L.density) : 1.0,
        closed,
        allowBus,
        hash: vfVkHashStr(laneId + '#' + i),
        n,
        px, py, pz,
        cumS,
        totalLen: acc,
        minX, maxX, minZ, maxZ,
        vCurve: null,
        turnDir: null,
      };
      vfVkLaneKurvenLimit(laneObj);
      builtLanes.push(laneObj);
    }

    vfVerkehrSt.lanes = builtLanes;
    vfVerkehrSt.init = true;
    vfVerkehrSt.lastPlayerM = null;
    vfVerkehrSt.clearBubble = null;
    vfVerkehrSt.soloRealMs = 0;
    vfVerkehrSt.soloClockMs = 0;
    vfVerkehrSt.ghostVel.clear();
    const info = vfVkMpRaumInfo();
    vfVkSlotsNeuBauen(info.seed);
    vfVerkehrDichteLesen();
    return { laneCount: builtLanes.length, totalSlots: vfVerkehrSt.slots.length };
  }

  // Per-Spur Kruemmungs-Tempolimit & Richtungsblinker-Profil (bremst sauber vor 120..172-Grad-Kehren statt mit 80 km/h durchzubrettern!)
  function vfVkLaneKurvenLimit(lane) {
    const n = lane.n;
    const nSeg = Math.max(1, n - 1);
    const px = lane.px, pz = lane.pz, cumS = lane.cumS;
    const closed = lane.closed;
    const vMax = vfVkClamp((lane.speedKmh || 60) / 3.6, 5.5, 42.0);
    const vCurve = new Float32Array(n);
    const turnDir = new Int8Array(n);
    const aLatMax = 5.4; // ~0.55 g realistisches Alltags-Kurventempo
    const aAcc = 3.0;
    const aBrk = 5.6;

    for (let i = 0; i < nSeg; i++) {
      const hasPrev = closed || i > 0;
      const hasNext = closed || i + 1 < nSeg;
      if (!hasPrev || !hasNext) {
        vCurve[i] = vMax;
        continue;
      }
      const iPrev = i > 0 ? (i - 1) : (nSeg - 1);
      const iNext = (i + 1) % nSeg;
      const dx0 = px[i] - px[iPrev], dz0 = pz[i] - pz[iPrev];
      const dx1 = px[iNext] - px[i], dz1 = pz[iNext] - pz[i];
      const l0 = Math.hypot(dx0, dz0), l1 = Math.hypot(dx1, dz1);
      if (l0 > 0.15 && l1 > 0.15) {
        const dot = vfVkClamp((dx0 * dx1 + dz0 * dz1) / (l0 * l1), -1, 1);
        const ang = Math.acos(dot);
        const ds = Math.max(1.8, 0.5 * (l0 + l1));
        const kappa = ang / ds;
        let vLim = kappa > 1e-4 ? Math.sqrt(aLatMax / kappa) : vMax;
        if (ang > 2.0) vLim = Math.min(vLim, 4.4); // 115..172-Grad-Haarnadel/Knick sauber auf ~16 km/h abbremsen!
        vCurve[i] = vfVkClamp(vLim, 4.0, vMax);
        // Richtungsblinker-Ausloeser bei Abbiegen/Kehren > 28 Grad (crossY < 0 = Links/+1, crossY > 0 = Rechts/-1)
        if (ang > 0.48) {
          const crossY = dx0 * dz1 - dz0 * dx1;
          turnDir[i] = crossY < 0 ? 1 : -1;
        }
      } else {
        vCurve[i] = vMax;
      }
    }
    vCurve[nSeg] = closed ? vCurve[0] : vMax;
    turnDir[nSeg] = closed ? turnDir[0] : 0;

    // Blinker-Vorankuendigung ~22 m vor scharfen Abbiegungen/Kreisverkehren rueckwaerts propagieren
    const rawTurn = new Int8Array(turnDir);
    for (let i = 0; i < nSeg; i++) {
      const td = rawTurn[i];
      if (!td) continue;
      let distBack = 0;
      let j = i;
      for (let step = 0; step < 12 && distBack < 22.0; step++) {
        const jp = j > 0 ? (j - 1) : (closed ? (nSeg - 1) : -1);
        if (jp < 0) break;
        const segL = Math.max(0.1, (j > 0 ? cumS[j] : lane.totalLen) - cumS[jp]);
        distBack += segL;
        if (!turnDir[jp]) turnDir[jp] = td;
        j = jp;
      }
    }

    // 2x Vorwaerts- (Beschleunigung) & Rueckwaerts-Pass (Anbremsen) fuer weiche Geschwindigkeitskurve
    const passes = closed ? 2 : 1;
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < nSeg; i++) {
        const ni = i + 1 < nSeg ? (i + 1) : (closed ? 0 : -1);
        if (ni < 0) continue;
        const segL = Math.max(0.1, cumS[i + 1] - cumS[i]);
        const vLim = Math.sqrt(vCurve[i] * vCurve[i] + 2 * aAcc * segL);
        if (vLim < vCurve[ni]) vCurve[ni] = vLim;
      }
      for (let i = nSeg - 1; i >= 0; i--) {
        const ni = i + 1 < nSeg ? (i + 1) : (closed ? 0 : -1);
        if (ni < 0) continue;
        const segL = Math.max(0.1, cumS[i + 1] - cumS[i]);
        const vLim = Math.sqrt(vCurve[ni] * vCurve[ni] + 2 * aBrk * segL);
        if (vLim < vCurve[i]) vCurve[i] = vLim;
      }
    }
    vCurve[nSeg] = closed ? vCurve[0] : vCurve[Math.max(0, nSeg - 1)];
    lane.vCurve = vCurve;
    lane.turnDir = turnDir;
  }

  // Binaere Suche auf Bogenlaengentabelle (liefert Position, Tangente, Kurvenlimit & Blinker-Hinweis in Metern)
  const vfVkSampleOut = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, hRad: 0, vCurve: 30, turnDir: 0 };
  function vfVkLaneSample(lane, sIn, out) {
    const o = out || vfVkSampleOut;
    const len = lane.totalLen;
    const s = lane.closed ? vfVkMod(sIn, len) : vfVkClamp(sIn, 0, len);
    const cumS = lane.cumS;
    let lo = 0, hi = lane.n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cumS[mid] <= s) lo = mid;
      else hi = mid;
    }
    const s0 = cumS[lo], s1 = cumS[hi];
    const segL = s1 - s0;
    const t = segL > 1e-6 ? vfVkClamp((s - s0) / segL, 0, 1) : 0;

    const x0 = lane.px[lo], y0 = lane.py[lo], z0 = lane.pz[lo];
    const x1 = lane.px[hi], y1 = lane.py[hi], z1 = lane.pz[hi];
    o.x = x0 + (x1 - x0) * t;
    o.y = y0 + (y1 - y0) * t;
    o.z = z0 + (z1 - z0) * t;
    o.vCurve = lane.vCurve ? (lane.vCurve[lo] + (lane.vCurve[hi] - lane.vCurve[lo]) * t) : 30.0;
    o.turnDir = lane.turnDir ? (t < 0.5 ? lane.turnDir[lo] : lane.turnDir[hi]) : 0;

    // Geglaettete Tangente ueber Nachbarsegmente (kuerzester Winkelbogen bei 120..172-Grad-Kehren gegen Vektor-Ausloeschung!)
    let dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const blendDir = (ox, oy, oz, w) => {
      const h0 = Math.hypot(dx, dz) || 1;
      const h1 = Math.hypot(ox, oz) || 1;
      const dotH = (dx * ox + dz * oz) / (h0 * h1);
      if (dotH < -0.35) {
        const a0 = Math.atan2(dx / h0, -dz / h0);
        const a1 = Math.atan2(ox / h1, -oz / h1);
        let da = a1 - a0;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        const aB = a0 + da * w;
        dx = Math.sin(aB);
        dz = -Math.cos(aB);
        dy = dy * (1 - w) + oy * w;
      } else {
        dx = dx * (1 - w) + ox * w;
        dy = dy * (1 - w) + oy * w;
        dz = dz * (1 - w) + oz * w;
      }
    };
    if (segL > 1e-5) {
      const invS = 1 / segL;
      dx *= invS; dy *= invS; dz *= invS;
      if (t < 0.35 && (lo > 0 || lane.closed)) {
        const pi = lo > 0 ? lo - 1 : lane.n - 2;
        const pL = cumS[lo > 0 ? lo : lane.n - 1] - cumS[pi];
        if (pL > 1e-5) {
          const w = (0.35 - t) * 1.1;
          const p0x = (lane.px[lo > 0 ? lo : lane.n - 1] - lane.px[pi]) / pL;
          const p0y = (lane.py[lo > 0 ? lo : lane.n - 1] - lane.py[pi]) / pL;
          const p0z = (lane.pz[lo > 0 ? lo : lane.n - 1] - lane.pz[pi]) / pL;
          blendDir(p0x, p0y, p0z, w);
        }
      } else if (t > 0.65 && (hi < lane.n - 1 || lane.closed)) {
        const ni = hi < lane.n - 1 ? hi + 1 : 1;
        const nBase = hi < lane.n - 1 ? hi : 0;
        const nL = cumS[ni] - cumS[nBase];
        if (nL > 1e-5) {
          const w = (t - 0.65) * 1.1;
          const n0x = (lane.px[ni] - lane.px[nBase]) / nL;
          const n0y = (lane.py[ni] - lane.py[nBase]) / nL;
          const n0z = (lane.pz[ni] - lane.pz[nBase]) / nL;
          blendDir(n0x, n0y, n0z, w);
        }
      }
    }
    const tl = Math.hypot(dx, dy, dz) || 1;
    o.tx = dx / tl;
    o.ty = dy / tl;
    o.tz = dz / tl;
    // OmegaSim Heading-Konvention: fwdX = sin(h), fwdZ = -cos(h) => h = atan2(fx, -fz)
    o.hRad = Math.atan2(o.tx, -o.tz);
    return o;
  }

  // Zero-Alloc Scratch-Objekt fuer vfOwBodenIn
  const vfVkGndScratch = {};

  // Bodenabfrage ueber groundFn(xW, zW, refYM) -> exakte Boden-/Bruecken-/Tunnelhoehe & Flaechennormale (0 Per-Frame-Allokationen!)
  function vfVkGroundSample(xM, zM, refYM, fx, fz, halfL, halfW, outPos, snapExact) {
    const fn = vfVerkehrSt.groundFn;
    outPos.inTunnel = false;
    outPos.onBridge = false;
    if (!fn) {
      outPos.yM = refYM;
      outPos.baseYM = refYM;
      outPos.onRoad = !snapExact;
      outPos.nx = 0; outPos.ny = 1; outPos.nz = 0;
      return;
    }
    const sc = vfVkScale();
    const xW = xM * sc, zW = zM * sc;
    const useOwIn = (typeof vfOwBoden === 'function' && fn === vfOwBoden && typeof vfOwBodenIn === 'function');
    let g = null;
    try {
      g = useOwIn
        ? vfOwBodenIn(xW, zW, Number.isFinite(refYM) ? refYM : undefined, vfVkGndScratch)
        : fn(xW, zW, Number.isFinite(refYM) ? refYM : undefined);
    } catch (e) { g = null; }
    if (g === null || g === undefined) {
      outPos.yM = refYM;
      outPos.baseYM = refYM;
      outPos.onRoad = !snapExact;
      outPos.nx = 0; outPos.ny = 1; outPos.nz = 0;
      return;
    }
    if (typeof g === 'object') {
      let yM = refYM;
      if (Number.isFinite(g.zM)) yM = g.zM - (Number.isFinite(g.surfLift) ? g.surfLift : 0);
      else if (Number.isFinite(g.yM)) yM = g.yM;
      else if (Number.isFinite(g.h)) yM = g.h;
      else if (Number.isFinite(g.z)) yM = g.z / sc;
      else if (Number.isFinite(g.y)) yM = g.y / sc;
      const baseYM = Number.isFinite(yM) ? yM : refYM;
      outPos.inTunnel = !!g.inTunnel;
      outPos.onBridge = !!g.onBridge;
      if (g.onBridge || g.inTunnel) {
        outPos.yM = baseYM + 0.055;
      } else if (g.onRoad) {
        const yRib = Number.isFinite(refYM) ? Math.min(Math.max(baseYM, refYM - 0.15), baseYM + 0.35) : baseYM;
        outPos.yM = yRib + (g.mat === 8 ? 0.082 : 0.105);
      } else {
        outPos.yM = baseYM + 0.036;
      }
      outPos.baseYM = baseYM;
      outPos.onRoad = !!g.onRoad;
      if (Number.isFinite(g.nx) && Number.isFinite(g.ny) && Number.isFinite(g.nz) && g.ny > 0.25) {
        const nl = Math.hypot(g.nx, g.ny, g.nz) || 1;
        outPos.nx = g.nx / nl; outPos.ny = g.ny / nl; outPos.nz = g.nz / nl;
        return;
      }
    } else if (typeof g === 'number' && Number.isFinite(g)) {
      const baseYM = vfVerkehrSt.groundInMeters ? g : (g / sc);
      outPos.yM = baseYM;
      outPos.baseYM = baseYM;
      outPos.onRoad = !snapExact;
    } else {
      outPos.yM = refYM;
      outPos.baseYM = refYM;
      outPos.onRoad = !snapExact;
      outPos.nx = 0; outPos.ny = 1; outPos.nz = 0;
      return;
    }
    // Falls groundFn keine Normale liefert: 4-Punkt-Gradientenabfrage fuer Pitch/Roll
    const dL = Math.max(0.8, halfL * 0.65) * sc;
    const dW = Math.max(0.6, halfW * 0.70) * sc;
    const rx = -fz, rz = fx;
    const readH = (qxW, qzW) => {
      try {
        const r = useOwIn ? vfOwBodenIn(qxW, qzW, outPos.baseYM, vfVkGndScratch) : fn(qxW, qzW, outPos.baseYM);
        if (typeof r === 'number' && Number.isFinite(r)) return vfVerkehrSt.groundInMeters ? r : (r / sc);
        if (r && typeof r === 'object') {
          if (Number.isFinite(r.zM)) return r.zM - (Number.isFinite(r.surfLift) ? r.surfLift : 0);
          if (Number.isFinite(r.yM)) return r.yM;
          if (Number.isFinite(r.h)) return r.h;
          if (Number.isFinite(r.z)) return r.z / sc;
          if (Number.isFinite(r.y)) return r.y / sc;
        }
      } catch (e) { /* egal */ }
      return outPos.yM;
    };
    const hF = readH(xW + fx * dL, zW + fz * dL);
    const hB = readH(xW - fx * dL, zW - fz * dL);
    const hR = readH(xW + rx * dW, zW + rz * dW);
    const hL = readH(xW - rx * dW, zW - rz * dW);
    const dLm = Math.max(0.5, (2 * dL) / sc);
    const dWm = Math.max(0.4, (2 * dW) / sc);
    const pitchSlope = vfVkClamp((hF - hB) / dLm, -0.45, 0.45);
    const rollSlope  = vfVkClamp((hR - hL) / dWm, -0.38, 0.38);
    // Normale = (-slopeF * F - slopeR * R + U) normiert
    const nx = -pitchSlope * fx - rollSlope * rx;
    const ny = 1.0;
    const nz = -pitchSlope * fz - rollSlope * rz;
    const nl = Math.hypot(nx, ny, nz) || 1;
    outPos.nx = nx / nl; outPos.ny = ny / nl; outPos.nz = nz / nl;
  }

  // MP-Geister (im.geister / mg.geister via imGeistLage + mp.an) fuer lokale Vorfahrt sammeln
  const vfVkGhostList = [];
  function vfVkSammleGeister(dt, sc) {
    vfVkGhostList.length = 0;
    const seen = vfVerkehrSt.frameSeq;
    const gFn = vfVerkehrSt.groundFn;
    const addSource = (src, prefix) => {
      if (!src || typeof src !== 'object') return;
      const keys = Object.keys(src);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const g = src[k];
        if (!g) continue;
        let pos = null;
        if (typeof imGeistLage === 'function' && g.anz !== undefined) {
          try { pos = imGeistLage(g, g.anz); } catch (e) { pos = null; }
        }
        if (!pos && g.o) pos = g.o;
        if (!pos) continue;
        const ox = pos.x, oy = pos.y, oz = Number.isFinite(pos.z) ? pos.z : 0;
        if (!Number.isFinite(ox) || !Number.isFinite(oy)) continue;
        // Hoch fliegende Luftfahrzeuge (Heli/Flugzeug > 4.5 m AGL) bremsen keinen Strassenverkehr
        if (oz > 4.5) {
          let isAir = true;
          if (typeof gFn === 'function') {
            try {
              const gb = gFn(ox, oy, oz / sc);
              const gH = (gb && typeof gb === 'object') ? (Number.isFinite(gb.zM) ? gb.zM : 0) : 0;
              if (Math.abs((oz / sc) - gH) < 4.5) isAir = false;
            } catch (e) { /* egal */ }
          }
          if (isAir) continue;
        }
        const xM = ox / sc, zM = oy / sc;
        const gk = prefix + k;
        let prev = vfVerkehrSt.ghostVel.get(gk);
        let vx = 0, vz = 0;
        if (prev && dt > 0.001) {
          const rvx = (xM - prev.x) / dt;
          const rvz = (zM - prev.z) / dt;
          if (Math.hypot(rvx, rvz) < 120) {
            vx = prev.vx * 0.6 + rvx * 0.4;
            vz = prev.vz * 0.6 + rvz * 0.4;
          }
          prev.x = xM; prev.z = zM; prev.vx = vx; prev.vz = vz; prev.seen = seen;
        } else {
          prev = { x: xM, z: zM, vx: 0, vz: 0, seen };
          vfVerkehrSt.ghostVel.set(gk, prev);
        }
        vfVkGhostList.push(prev);
      }
    };
    if (typeof im !== 'undefined' && im && im.an && im.geister) addSource(im.geister, 'i:');
    if (typeof mp !== 'undefined' && mp && mp.an && typeof mg !== 'undefined' && mg && mg.geister) addSource(mg.geister, 'm:');
    if (vfVerkehrSt.ghostVel.size > vfVkGhostList.length + 8) {
      vfVerkehrSt.ghostVel.forEach((v, k) => { if (v.seen !== seen) vfVerkehrSt.ghostVel.delete(k); });
    }
  }

  // Teleport-Puffer: raeumt KI-Verkehr im Radius radM um (xW, zW) sofort frei und haelt 3 s Spawns fern
  function vfVerkehrRaeumeUm(xW, zW, radM) {
    const sc = vfVkScale();
    const cxM = (Number.isFinite(xW) ? xW : 0) / sc;
    const czM = (Number.isFinite(zW) ? zW : 0) / sc;
    const r = (Number.isFinite(radM) && radM > 0) ? radM : 25.0;
    const r2 = r * r;
    const nowMs = vfVerkehrSt.lastClockMs || vfVerkehrUhrMs();
    vfVerkehrSt.clearBubble = { xM: cxM, zM: czM, r2, untilMs: nowMs + 3000 };

    const activeMap = vfVerkehrSt.activeMap;
    const activeList = vfVerkehrSt.activeList;
    for (let i = activeList.length - 1; i >= 0; i--) {
      const c = activeList[i];
      const dx = c.xM - cxM, dz = c.zM - czM;
      if (dx * dx + dz * dz <= r2) {
        activeMap.delete(c.slot.uid);
        activeList.splice(i, 1);
      }
    }
    const mm = vfVerkehrSt.minimapBuf;
    mm.length = 0;
    for (let i = 0; i < activeList.length; i++) {
      const c = activeList[i];
      if (c.fade < 0.15) continue;
      mm.push(c.xM, c.zM, c.headingRad, c.slot.kind);
    }
  }

  // ---- Haupt-Simulationsschritt (480-m-Streaming + Deterministische Server-Sync + Lokales IDM) ----
  const vfVkCandidates = [];
  const vfVkPoseTmp = { yM: 0, baseYM: 0, onRoad: true, inTunnel: false, onBridge: false, nx: 0, ny: 1, nz: 0 };
  const vfVkBaseTmp = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, hRad: 0, vCurve: 30, turnDir: 0 };
  const vfVkAheadTmp = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, hRad: 0, vCurve: 30, turnDir: 0 };

  function vfVerkehrSchritt(dt, playerX, playerZ, playerH, playerVx, playerVz) {
    const clockMs = vfVerkehrUhrMs();
    if (!vfVerkehrSt.init || !vfVerkehrSt.lanes.length) {
      vfVerkehrSt.activeList.length = 0;
      vfVerkehrSt.minimapBuf.length = 0;
      return;
    }

    // Raum-Seed-Wechsel (Solo <-> MP-Raum) automatisch synchronisieren
    const mpInfo = vfVkMpRaumInfo();
    if (mpInfo.seed !== vfVerkehrSt.seedStr) {
      vfVkSlotsNeuBauen(mpInfo.seed);
    }

    // Im MP deterministische Raum-Dichte erzwingen (Clients divergieren nie!)
    const density = mpInfo.mp ? (mpInfo.density >= 0 ? mpInfo.density : 2) : vfVerkehrDichteLesen();
    const maxActive = vfVkMaxActive(density);
    if (maxActive <= 0) {
      vfVerkehrSt.activeMap.clear();
      vfVerkehrSt.activeList.length = 0;
      vfVerkehrSt.minimapBuf.length = 0;
      return;
    }

    const dtClamped = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const sc = vfVkScale();
    const rawPX = Number.isFinite(playerX) ? playerX : ((typeof VF !== 'undefined' && VF && Number.isFinite(VF.x)) ? VF.x : 0);
    const rawPZ = Number.isFinite(playerZ) ? playerZ : ((typeof VF !== 'undefined' && VF && Number.isFinite(VF.y)) ? VF.y : 0);
    const pxM = rawPX / sc;
    const pzM = rawPZ / sc;

    // Spielergeschwindigkeit in m/s (aus Parametern oder Positionsableitung)
    let pVxM = Number.isFinite(playerVx) ? playerVx : NaN;
    let pVzM = Number.isFinite(playerVz) ? playerVz : NaN;
    if (!Number.isFinite(pVxM) || !Number.isFinite(pVzM)) {
      if (vfVerkehrSt.lastPlayerM && dtClamped > 0.001) {
        const dvx = (pxM - vfVerkehrSt.lastPlayerM.x) / dtClamped;
        const dvz = (pzM - vfVerkehrSt.lastPlayerM.z) / dtClamped;
        if (Math.hypot(dvx, dvz) < 140) { pVxM = dvx; pVzM = dvz; }
        else { pVxM = 0; pVzM = 0; }
      } else {
        pVxM = 0; pVzM = 0;
      }
    }
    if (!vfVerkehrSt.lastPlayerM) vfVerkehrSt.lastPlayerM = { x: pxM, z: pzM };
    else { vfVerkehrSt.lastPlayerM.x = pxM; vfVerkehrSt.lastPlayerM.z = pzM; }

    // Spielerhoehe (fuer Bruecken-/Tunnel-/Ueberfuehrungstrennung, Zero-Alloc!)
    let pYM = NaN;
    if (typeof vfVerkehrSt.groundFn === 'function') {
      try {
        const pRef = (typeof VF !== 'undefined' && VF && Number.isFinite(VF.z)) ? (VF.z / sc) : undefined;
        const gP = (typeof vfOwBoden === 'function' && vfVerkehrSt.groundFn === vfOwBoden && typeof vfOwBodenIn === 'function')
          ? vfOwBodenIn(rawPX, rawPZ, pRef, vfVkGndScratch)
          : vfVerkehrSt.groundFn(rawPX, rawPZ, pRef);
        if (gP && typeof gP === 'object') {
          if (Number.isFinite(gP.zM)) pYM = gP.zM;
          else if (Number.isFinite(gP.h)) pYM = gP.h;
          else if (Number.isFinite(gP.z)) pYM = gP.z / sc;
        } else if (typeof gP === 'number' && Number.isFinite(gP)) {
          pYM = vfVerkehrSt.groundInMeters ? gP : (gP / sc);
        }
      } catch (e) { pYM = NaN; }
    }

    const tSec = clockMs * 0.001;
    const targetTick = Math.floor(clockMs / VF_VERKEHR_TICK_MS);
    const tickSecNow = (targetTick * VF_VERKEHR_TICK_MS) * 0.001;
    const streamR = VF_VERKEHR_STREAM_M;
    const streamR2 = streamR * streamR;
    const lanes = vfVerkehrSt.lanes;
    const slots = vfVerkehrSt.slots;
    const activeMap = vfVerkehrSt.activeMap;
    const bubble = (vfVerkehrSt.clearBubble && clockMs < vfVerkehrSt.clearBubble.untilMs) ? vfVerkehrSt.clearBubble : null;
    if (vfVerkehrSt.clearBubble && !bubble) vfVerkehrSt.clearBubble = null;
    vfVerkehrSt.frameSeq++;
    const fSeq = vfVerkehrSt.frameSeq;

    // 1. Kandidaten innerhalb 480-m-Streaming-Blase deterministisch am Server-Tick auswaehlen
    vfVkCandidates.length = 0;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot.tier > density) continue;
      const lane = lanes[slot.laneIdx];
      // Grobes Spur-AABB-Culling gegen 480 m Radius
      if (pxM < lane.minX - streamR - 20 || pxM > lane.maxX + streamR + 20
        || pzM < lane.minZ - streamR - 20 || pzM > lane.maxZ + streamR + 20) {
        continue;
      }
      const existing = activeMap.get(slot.uid);
      const sBaseTick = vfVkSlotBaseS(slot, lane.totalLen, tickSecNow);
      if (existing && (existing.shoved || (existing.fadePhase === 1 && existing.shoveOffDist > 0.05))) {
        const dxS = existing.xM - pxM;
        const dzS = existing.zM - pzM;
        const d2S = dxS * dxS + dzS * dzS;
        if (d2S <= streamR2) {
          vfVkCandidates.push({ slot, lane, sBase: sBaseTick, d2: d2S, existing });
        }
        continue;
      }
      const sProbe = existing ? vfVkMod(sBaseTick + existing.sOffset, lane.totalLen) : sBaseTick;
      vfVkLaneSample(lane, sProbe, vfVkBaseTmp);
      if (bubble) {
        const bdx = vfVkBaseTmp.x - bubble.xM, bdz = vfVkBaseTmp.z - bubble.zM;
        if (bdx * bdx + bdz * bdz <= bubble.r2) continue;
      }
      const dx = vfVkBaseTmp.x - pxM;
      const dz = vfVkBaseTmp.z - pzM;
      const d2 = dx * dx + dz * dz;
      if (d2 <= streamR2) {
        vfVkCandidates.push({ slot, lane, sBase: sBaseTick, d2, existing });
      }
    }

    // Nach Distanz (und deterministischem Tie-Break uid) sortieren, auf maxActive begrenzen
    if (vfVkCandidates.length > maxActive) {
      vfVkCandidates.sort((a, b) => (a.d2 - b.d2) || (a.slot.uid - b.slot.uid));
      vfVkCandidates.length = maxActive;
    }

    // 2. Aktive Fahrzeuge anlegen/markieren & verlassene Slots sauber freigeben
    const activeList = vfVerkehrSt.activeList;
    activeList.length = 0;

    for (let i = 0; i < vfVkCandidates.length; i++) {
      const cand = vfVkCandidates[i];
      const slot = cand.slot;
      const lane = cand.lane;
      let car = cand.existing;
      if (!car) {
        // Frisch in die 480-m-Blase eingetreten: exakt auf deterministischem sBase starten (+ 2D-Ueberlappungspruefung ueber ALLE Spuren!)
        let initOffset = 0;
        for (let pass = 0; pass < 3; pass++) {
          const sTry = lane.closed
            ? vfVkMod(cand.sBase + initOffset, lane.totalLen)
            : vfVkClamp(cand.sBase + initOffset, 0, lane.totalLen);
          vfVkLaneSample(lane, sTry, vfVkBaseTmp);
          let nudged = false;
          for (let k = 0; k < activeList.length; k++) {
            const other = activeList[k];
            const minSep = slot.halfL + other.slot.halfL + 5.0;
            if (other.slot.laneIdx === slot.laneIdx) {
              let diff = sTry - other.sActual;
              if (lane.closed) {
                if (diff > lane.totalLen * 0.5) diff -= lane.totalLen;
                if (diff < -lane.totalLen * 0.5) diff += lane.totalLen;
              }
              if (Math.abs(diff) < minSep) {
                initOffset -= (minSep - diff);
                nudged = true;
                break;
              }
            } else if (Math.abs(vfVkBaseTmp.y - other.yM) < 2.8) {
              const dx = vfVkBaseTmp.x - other.xM, dz = vfVkBaseTmp.z - other.zM;
              if (dx * dx + dz * dz < minSep * minSep) {
                initOffset -= minSep;
                nudged = true;
                break;
              }
            }
          }
          if (!nudged) break;
        }
        const sAct = lane.closed
          ? vfVkMod(cand.sBase + initOffset, lane.totalLen)
          : vfVkClamp(cand.sBase + initOffset, 0, lane.totalLen);
        vfVkLaneSample(lane, sAct, vfVkBaseTmp);
        const vInit = Math.min(vfVkSlotBaseV(slot, tickSecNow), vfVkBaseTmp.vCurve);
        car = {
          slot,
          lane,
          sBase: cand.sBase,
          sOffset: initOffset,
          sOffsetPrev: initOffset,
          sActual: sAct,
          vActual: vInit,
          brakeLight: 0,
          blinkerDir: 0,
          haz: 0,
          inTunnel: false,
          onBridge: false,
          swerveQ: 0,
          swervePrev: 0,
          crashT: 0,
          blockedT: 0,
          fade: 1,
          lifeFade: 1,
          fadePhase: 0, // 0=normal, 1=crash-fadeout, 2=respawn-fadein
          wheelAngle: vfVkMod((slot.phase0 + slot.vConvoy * tSec) / Math.max(0.2, slot.wheelR), Math.PI * 2),
          xM: vfVkBaseTmp.x,
          yM: vfVkBaseTmp.y,
          prevYM: vfVkBaseTmp.y,
          zM: vfVkBaseTmp.z,
          fx: vfVkBaseTmp.tx,
          fy: vfVkBaseTmp.ty,
          fz: vfVkBaseTmp.tz,
          nx: 0, ny: 1, nz: 0,
          headingRad: vfVkBaseTmp.hRad,
          shoved: false,
          shovedByPlayer: false,
          shoveT: 0,
          shoveVx: 0,
          shoveVz: 0,
          shoveYawRate: 0,
          shoveOffDist: 0,
          shoveHard: false,
          takedownReported: false,
          shoveX: vfVkBaseTmp.x,
          shoveZ: vfVkBaseTmp.z,
          shoveH: vfVkBaseTmp.hRad,
          shovePrevX: vfVkBaseTmp.x,
          shovePrevZ: vfVkBaseTmp.z,
          shovePrevH: vfVkBaseTmp.hRad,
          distM: Math.sqrt(cand.d2),
          seenFrame: fSeq,
        };
        activeMap.set(slot.uid, car);
      } else {
        car.sBase = cand.sBase;
        car.seenFrame = fSeq;
      }
      activeList.push(car);
    }

    // Slots ausserhalb der Blase aufraeumen
    if (activeMap.size > activeList.length) {
      activeMap.forEach((c, uid) => {
        if (c.seenFrame !== fSeq) activeMap.delete(uid);
      });
    }

    // Deterministische uid-Reihenfolge fuer identische Fahrzeug-zu-Fahrzeug-Vorfahrt auf allen MP-Clients
    if (activeList.length > 1) {
      activeList.sort((a, b) => a.slot.uid - b.slot.uid);
    }

    vfVkSammleGeister(dtClamped, sc);

    // 3. Feste 16-ms-Server-Tick-Quantisierung fuer IDM-Physik (0 mm Drift bei 60 Hz vs 144 Hz!)
    const aMax = 3.2;
    const bComf = 4.4;
    const bEmerg = 13.0;
    const s0Min = 3.2;
    const headwayT = 1.25;
    const sqrtAB2 = 2 * Math.sqrt(aMax * bComf);

    const runIdmTick = (tickSec, dtTick) => {
      // Kanonische Tick-Positionen am exakten Server-Tick (prevTickSec) berechnen
      // -> 100 % unabhaengig von der Sub-Tick-Render-Interpolation (0.000 mm Drift bei 60 Hz vs 144 Hz!)
      const prevSec = tickSec - dtTick;
      for (let i = 0; i < activeList.length; i++) {
        const c = activeList[i];
        if (c.shoved || (c.fadePhase === 1 && c.shoveOffDist > 0.05)) {
          c.tsAct = c.sActual;
          c.txM = c.shoveX;
          c.tzM = c.shoveZ;
          c.tyM = c.yM;
          c.tfx = Math.sin(c.shoveH);
          c.tfz = -Math.cos(c.shoveH);
          continue;
        }
        const l = c.lane;
        const sb = vfVkSlotBaseS(c.slot, l.totalLen, prevSec);
        const sa = vfVkMod(sb + c.sOffset, l.totalLen);
        vfVkLaneSample(l, sa, vfVkBaseTmp);
        const th = Math.hypot(vfVkBaseTmp.tx, vfVkBaseTmp.tz) || 1;
        const nfx = vfVkBaseTmp.tx / th, nfz = vfVkBaseTmp.tz / th;
        c.tsAct = sa;
        c.txM = vfVkBaseTmp.x + (-nfz) * c.swerveQ;
        c.tzM = vfVkBaseTmp.z + nfx * c.swerveQ;
        c.tyM = Number.isFinite(c.prevYM) ? c.prevYM : vfVkBaseTmp.y;
        c.tfx = nfx;
        c.tfz = nfz;
        c.tVCurve = vfVkBaseTmp.vCurve;
        c.tTurnDir = vfVkBaseTmp.turnDir;
      }

      const heroList = (typeof vfOwHeroes !== 'undefined' && vfOwHeroes && Array.isArray(vfOwHeroes.list))
        ? vfOwHeroes.list : null;

      for (let i = 0; i < activeList.length; i++) {
        const car = activeList[i];
        const slot = car.slot;
        const lane = car.lane;
        const len = lane.totalLen;
        const vBaseNow = vfVkSlotBaseV(slot, tickSec);

        car.sOffsetPrev = car.sOffset;
        car.swervePrev = car.swerveQ;
        if (!car.shoved && car.sOffset === 0 && car.crashT <= 0 && car.fadePhase === 0) {
          car.vActual = Math.min(vfVkSlotBaseV(slot, prevSec), car.tVCurve || 42.0);
        }

        // Kanonische Tick-Position & Vorwaertsrichtung
        const fxH = car.tfx, fzH = car.tfz;
        const rxH = -fzH, rzH = fxH; // rechts in Fahrtrichtung

        // Abgedraengtes Fahrzeug: echte Rutsch-/Schleuderphysik + Wand-/Gebaeude-Kollisionsklemmung & Viadukt-Absturzschutz!
        if (car.shoved) {
          car.shovePrevX = car.shoveX;
          car.shovePrevZ = car.shoveZ;
          car.shovePrevH = car.shoveH;
          car.shoveT = Math.max(0, car.shoveT - dtTick);
          car.shoveX += car.shoveVx * dtTick;
          car.shoveZ += car.shoveVz * dtTick;
          car.shoveH += car.shoveYawRate * dtTick;
          const skidDamp = Math.exp(-2.8 * dtTick);
          car.shoveVx *= skidDamp;
          car.shoveVz *= skidDamp;
          car.shoveYawRate *= Math.exp(-3.1 * dtTick);
          car.vActual = Math.hypot(car.shoveVx, car.shoveVz);
          car.brakeLight = 1.0;
          car.blinkerDir = 0;

          // Statische Gebaeude-/Leitplanken-/Bruestungs-Klemmung fuer geschubste Autos (kein Geistern durch Haeuser!)
          if (typeof vfOwKollisionPruefen === 'function' && typeof vfOwDaten !== 'undefined' && vfOwDaten && vfOwDaten.colGrid) {
            const wHit = vfOwKollisionPruefen(vfOwDaten, car.shoveX, car.shoveZ, (car.shoveH * 180) / Math.PI, car.prevYM, slot.halfW, slot.halfL * 0.62, false);
            if (wHit) {
              const sep = Math.min(1.4, wHit.pen + 0.04);
              car.shoveX += wHit.nx * sep;
              car.shoveZ += wHit.nz * sep;
              const vn = car.shoveVx * wHit.nx + car.shoveVz * wHit.nz;
              if (vn < 0) {
                car.shoveVx -= 1.22 * vn * wHit.nx;
                car.shoveVz -= 1.22 * vn * wHit.nz;
                car.shoveVx *= 0.72;
                car.shoveVz *= 0.72;
                car.shoveYawRate *= 0.55;
              }
            }
          }

          // Exakten seitlichen Abstand offM zur eigenen Fahrspur-Spline berechnen
          vfVkLaneSample(lane, car.sActual, vfVkBaseTmp);
          const lTh = Math.hypot(vfVkBaseTmp.tx, vfVkBaseTmp.tz) || 1;
          const lTx = vfVkBaseTmp.tx / lTh, lTz = vfVkBaseTmp.tz / lTh;
          const dLx = car.shoveX - vfVkBaseTmp.x, dLz = car.shoveZ - vfVkBaseTmp.z;
          const along = dLx * lTx + dLz * lTz;
          car.sActual = lane.closed
            ? vfVkMod(car.sActual + along, len)
            : vfVkClamp(car.sActual + along, 0, len);
          vfVkLaneSample(lane, car.sActual, vfVkBaseTmp);
          const offM = Math.hypot(car.shoveX - vfVkBaseTmp.x, car.shoveZ - vfVkBaseTmp.z);
          if (offM > car.shoveOffDist) car.shoveOffDist = offM;

          // Exakte Bodenabfrage fuer Off-Road-Takedown, Viadukt-Sturzschutz & Tiefwasser-Schutz
          const sfX = Math.sin(car.shoveH), sfZ = -Math.cos(car.shoveH);
          const wasOnBridge = !!car.onBridge;
          vfVkGroundSample(car.shoveX, car.shoveZ, car.prevYM, sfX, sfZ, slot.halfL, slot.halfW, vfVkPoseTmp, true);
          if (wasOnBridge && !vfVkPoseTmp.onBridge && vfVkPoseTmp.baseYM < car.prevYM - 3.0) {
            // Viadukt-Bruestungsschutz: Auto faellt nicht durch die Brueckenkante in den Abgrund!
            car.shoveX = car.shovePrevX;
            car.shoveZ = car.shovePrevZ;
            car.shoveVx *= -0.35;
            car.shoveVz *= -0.35;
            vfVkGroundSample(car.shoveX, car.shoveZ, car.prevYM, sfX, sfZ, slot.halfL, slot.halfW, vfVkPoseTmp, true);
          }
          car.prevYM = vfVkPoseTmp.baseYM;
          car.inTunnel = !!vfVkPoseTmp.inTunnel;
          car.onBridge = !!vfVkPoseTmp.onBridge;

          if (!car.takedownReported && car.shovedByPlayer && !vfVkPoseTmp.onRoad && car.shoveOffDist >= 2.2) {
            car.takedownReported = true;
            if (typeof vfCcTakedownMelden === 'function') vfCcTakedownMelden(slot.uid);
          }

          if (vfVkPoseTmp.yM < -0.30) {
            car.shoveVx *= Math.exp(-5.0 * dtTick);
            car.shoveVz *= Math.exp(-5.0 * dtTick);
            if (car.shoveT > 1.4) car.shoveT = 1.4;
          }

          if (car.shoveT <= 0) {
            car.shoved = false;
            car.fadePhase = 1;
          }
          car.wheelAngle = vfVkMod(car.wheelAngle + (car.vActual * dtTick) / Math.max(0.2, slot.wheelR), Math.PI * 2);
          continue;
        }

        // Unfall-/Warnblinker-Zustandsautomat (4 s Halt -> weich ausblenden -> kollisionsfrei einblenden!)
        if (car.crashT > 0) {
          car.crashT = Math.max(0, car.crashT - dtTick);
          car.vActual = Math.max(0, car.vActual - 14 * dtTick);
          car.brakeLight = 1.0;
          car.blinkerDir = 0;
          car.sOffset += (car.vActual - vBaseNow) * dtTick;
          car.sOffset = vfVkClamp(car.sOffset, -len * 0.48, len * 0.48);
          if (car.crashT <= 0) {
            car.fadePhase = 1;
          }
        } else if (car.fadePhase === 1) {
          // Weiches Ausblenden nach Unfall/Abdraengen/Deadlock
          car.shovePrevX = car.shoveX;
          car.shovePrevZ = car.shoveZ;
          car.shovePrevH = car.shoveH;
          car.vActual = 0;
          car.brakeLight = 1.0;
          car.blinkerDir = 0;
          car.lifeFade = Math.max(0, car.lifeFade - dtTick * 1.45);
          if (car.lifeFade <= 0.001) {
            // 2D-Freiraumpruefung am Respawn-Punkt (verhindert Aufploppen IN einem anderen Auto oder Spieler!)
            const sBaseResp = vfVkSlotBaseS(slot, len, tickSec);
            let respOff = 0;
            let respClear = false;
            for (let tries = 0; tries < 4; tries++) {
              const sTry = lane.closed ? vfVkMod(sBaseResp + respOff, len) : vfVkClamp(sBaseResp + respOff, 0, len);
              vfVkLaneSample(lane, sTry, vfVkBaseTmp);
              let blocked = false;
              const pdx = vfVkBaseTmp.x - pxM, pdz = vfVkBaseTmp.z - pzM;
              if (pdx * pdx + pdz * pdz < 144.0 && (!Number.isFinite(pYM) || Math.abs(vfVkBaseTmp.y - pYM) < 3.0)) {
                blocked = true;
              }
              for (let k = 0; !blocked && k < activeList.length; k++) {
                if (k === i) continue;
                const ot = activeList[k];
                if (ot.fadePhase === 1 && ot.lifeFade < 0.1) continue;
                if (Math.abs(vfVkBaseTmp.y - ot.tyM) > 2.8) continue;
                const dx = vfVkBaseTmp.x - ot.txM, dz = vfVkBaseTmp.z - ot.tzM;
                const rClr = slot.halfL + ot.slot.halfL + 5.5;
                if (dx * dx + dz * dz < rClr * rClr) blocked = true;
              }
              if (!blocked) { respClear = true; break; }
              respOff -= 16.0;
            }
            if (respClear) {
              car.sOffset = respOff;
              car.sOffsetPrev = respOff;
              car.vActual = Math.min(vBaseNow, vfVkBaseTmp.vCurve || vBaseNow);
              car.swerveQ = 0;
              car.swervePrev = 0;
              car.brakeLight = 0;
              car.blockedT = 0;
              car.shoved = false;
              car.shovedByPlayer = false;
              car.shoveT = 0;
              car.shoveVx = 0;
              car.shoveVz = 0;
              car.shoveYawRate = 0;
              car.shoveOffDist = 0;
              car.shoveHard = false;
              car.takedownReported = false;
              car.fadePhase = 2;
            }
          }
        } else {
          if (car.fadePhase === 2) {
            car.lifeFade = Math.min(1, car.lifeFade + dtTick * 1.45);
            if (car.lifeFade >= 0.999) {
              car.lifeFade = 1;
              car.fadePhase = 0;
            }
          } else {
            car.lifeFade = 1;
          }

          // Hindernisse im vorderen Korridor pruefen (dynamischer Brems-Lookahead bis 56 m fuer schnelle Korridore!)
          let hasObs = false;
          let minGap = 999;
          let obsDv = 0;
          let obsLatSign = 0;
          const dynLook = vfVkClamp((car.vActual * car.vActual) / 14.0 + 16.0, 28.0, 56.0);

          // 3a. Spielerfahrzeug
          {
            const dx = pxM - car.txM;
            const dz = pzM - car.tzM;
            const ahead = dx * fxH + dz * fzH;
            if (ahead > -0.5 && ahead < Math.max(48.0, dynLook)) {
              const lat = dx * rxH + dz * rzH;
              const corridor = slot.halfW + 1.45;
              const vertOk = !Number.isFinite(pYM) || Math.abs(pYM - car.tyM) < (slot.heightM + 2.2);
              if (vertOk && Math.abs(lat) < corridor) {
                const gap = Math.max(0.05, ahead - slot.halfL - 2.3);
                if (gap < minGap) {
                  minGap = gap;
                  const pFwdV = pVxM * fxH + pVzM * fzH;
                  obsDv = car.vActual - pFwdV;
                  obsLatSign = lat >= 0 ? -1 : 1;
                  hasObs = true;
                }
              }
            }
          }

          // 3b. Remote MP-Geister (im.geister / mg.geister)
          for (let g = 0; g < vfVkGhostList.length; g++) {
            const gh = vfVkGhostList[g];
            const dx = gh.x - car.txM;
            const dz = gh.z - car.tzM;
            const ahead = dx * fxH + dz * fzH;
            if (ahead <= -0.5 || ahead >= 48.0) continue;
            const lat = dx * rxH + dz * rzH;
            if (Math.abs(lat) >= slot.halfW + 1.45) continue;
            const gap = Math.max(0.05, ahead - slot.halfL - 2.3);
            if (gap < minGap) {
              minGap = gap;
              const gFwdV = gh.vx * fxH + gh.vz * fzH;
              obsDv = car.vActual - gFwdV;
              obsLatSign = lat >= 0 ? -1 : 1;
              hasObs = true;
            }
          }

          // 3b2. Roaming Hero Cars (vfOwHeroes.list) — KI-Verkehr bremst sauber fuer Hero-Fahrzeuge!
          if (heroList && heroList.length) {
            for (let hi = 0; hi < heroList.length; hi++) {
              const hr = heroList[hi];
              if (!hr || Math.abs(hr.yM - car.tyM) > 2.8) continue;
              const dx = hr.mx - car.txM, dz = hr.mz - car.tzM;
              const ahead = dx * fxH + dz * fzH;
              if (ahead <= -0.5 || ahead >= dynLook) continue;
              const lat = dx * rxH + dz * rzH;
              if (Math.abs(lat) >= slot.halfW + (hr.halfW || 1.0) + 0.85) continue;
              const gap = Math.max(0.05, ahead - slot.halfL - (hr.halfL || 2.2));
              if (gap < minGap) {
                minGap = gap;
                const hFwdV = (hr.tx * fxH + hr.tz * fzH) * (hr.vNow || 0);
                obsDv = car.vActual - hFwdV;
                obsLatSign = 0;
                hasObs = true;
              }
            }
          }

          // 3c. Andere aktive Verkehrsfahrzeuge (gleiche Spur + Selbstkreuzungen + 2D-Korridor + deadlockfreie Vorfahrt!)
          for (let j = 0; j < activeList.length; j++) {
            if (i === j) continue;
            const other = activeList[j];
            if (other.fadePhase === 1 && other.lifeFade < 0.25) continue;

            let check2D = (other.slot.laneIdx !== slot.laneIdx);
            if (!check2D) {
              let ds = other.tsAct - car.tsAct;
              if (lane.closed) {
                if (ds > len * 0.5) ds -= len;
                if (ds < -len * 0.5) ds += len;
              }
              const sameLook = Math.max(46.0, dynLook);
              if (ds >= -slot.halfL && ds < sameLook) {
                const gap = Math.max(0.05, ds - slot.halfL - other.slot.halfL);
                const bothSynced = (car.sOffset === 0 && other.sOffset === 0 && other.crashT <= 0);
                const safeSyncGap = Math.max(12.0, vBaseNow * 0.65);
                if ((!bothSynced || gap < safeSyncGap) && gap < minGap) {
                  minGap = gap;
                  obsDv = car.vActual - other.vActual;
                  obsLatSign = 0;
                  hasObs = true;
                }
              } else if (Math.abs(ds) > 25.0) {
                // Selbstkreuzende Schleifen-Spuren pruefen sich ebenfalls im 2D-Raum!
                check2D = true;
              }
            }

            if (check2D) {
              if (Math.abs(other.tyM - car.tyM) > 2.4) continue;
              const dx = other.txM - car.txM;
              const dz = other.tzM - car.tzM;
              const dist2 = dx * dx + dz * dz;
              if (dist2 > 3844.0) continue; // bis 62 m fuer schnelle gemeinsame Korridore!
              const ahead = dx * fxH + dz * fzH;
              const lat = Math.abs(dx * rxH + dz * rzH);
              const align = fxH * other.tfx + fzH * other.tfz;

              // 0. Unmittelbare 2D-OBB-Nahbereichs-Schutzbarriere (eliminiert Auto-durch-Auto-Geistern komplett!)
              const closeR = slot.halfL + other.slot.halfL + 2.4;
              if (dist2 < closeR * closeR && ahead > -slot.halfL && lat < slot.halfW + other.slot.halfW + 0.55) {
                const oAheadC = (-dx) * other.tfx + (-dz) * other.tfz;
                if (ahead > oAheadC || (Math.abs(ahead - oAheadC) <= 0.4 && slot.uid > other.slot.uid)) {
                  const gapC = Math.max(0.05, ahead - slot.halfL - other.slot.halfL);
                  if (gapC < minGap) {
                    minGap = gapC;
                    const oFwdVC = (other.tfx * fxH + other.tfz * fzH) * other.vActual;
                    obsDv = Math.max(car.vActual - oFwdVC, car.vActual * 0.6);
                    obsLatSign = 0;
                    hasObs = true;
                  }
                  continue;
                }
              }

              // 1. Konvergierende Kreuzung / Kreisverkehr (< 18 m, streng antisymmetrische Vorfahrt -> 0 gegenseitige Deadlocks!)
              if (dist2 < 324.0 && align < 0.55 && ahead > -slot.halfL * 0.4) {
                const rvx = other.tfx * other.vActual - fxH * car.vActual;
                const rvz = other.tfz * other.vActual - fzH * car.vActual;
                const rv2 = rvx * rvx + rvz * rvz;
                const tCpa = rv2 > 0.25 ? vfVkClamp(-(dx * rvx + dz * rvz) / rv2, 0, 2.5) : 0;
                const cpx = dx + rvx * tCpa;
                const cpz = dz + rvz * tCpa;
                const minR = (slot.halfW + other.slot.halfW) * 1.15 + 1.35;
                if (cpx * cpx + cpz * cpz < minR * minR) {
                  const oAhead = (-dx) * other.tfx + (-dz) * other.tfz;
                  const tMe = ahead / Math.max(2.5, car.vActual);
                  const tOther = oAhead / Math.max(2.5, other.vActual);
                  const otherInside = oAhead < 2.2 && ahead >= 2.2;
                  const meInside = ahead < 2.2 && oAhead >= 2.2;
                  const mustYield = otherInside
                    || (!meInside && ((tOther < tMe - 0.35) || (Math.abs(tOther - tMe) <= 0.35 && slot.uid > other.slot.uid)));
                  if (mustYield) {
                    const cGap = Math.max(0.08, Math.sqrt(dist2) - slot.halfL - other.slot.halfW - 1.4);
                    if (cGap < minGap) {
                      minGap = cGap;
                      obsDv = car.vActual;
                      obsLatSign = 0;
                      hasObs = true;
                    }
                    continue;
                  }
                }
              }

              // 2. Direkter Korridor bei Einmuendungen / parallelen Fahrbahnen (skaliert mit v^2 bis 56 m!)
              if (ahead <= -slot.halfL * 0.4 || ahead >= dynLook) continue;
              if (lat >= slot.halfW + other.slot.halfW * 0.92) continue;
              if (align < -0.55 && lat > slot.halfW * 0.75) continue;
              const oAhead = (-dx) * other.tfx + (-dz) * other.tfz;
              if (oAhead > 0 && oAhead < dynLook && Math.abs((-dx) * (-other.tfz) + (-dz) * other.tfx) < other.slot.halfW + slot.halfW) {
                if (slot.uid < other.slot.uid && ahead > 9.0) continue;
              }
              const gap = Math.max(0.05, ahead - slot.halfL - other.slot.halfL * 0.90);
              if (gap < minGap) {
                minGap = gap;
                const oFwdV = (other.tfx * fxH + other.tfz * fzH) * other.vActual;
                obsDv = car.vActual - oFwdV;
                obsLatSign = 0;
                hasObs = true;
              }
            }
          }

          // Kurven-Tempolimit + Vorankuendigungs-Blinker (~18 m voraus)
          vfVkLaneSample(lane, car.tsAct + 18.0, vfVkAheadTmp);
          const vCurveLim = Math.min(vBaseNow, Math.min(car.tVCurve || vBaseNow, vfVkAheadTmp.vCurve || vBaseNow));
          const inCurveBrake = vCurveLim < vBaseNow - 0.75;

          // IDM-Laengsbeschleunigung (inkl. sanftem Kurven-Anbremsen)
          let accel = 0;
          let brakeTarget = 0;
          if (hasObs) {
            const sStar = s0Min + Math.max(0, car.vActual * headwayT + (car.vActual * obsDv) / sqrtAB2);
            const vRatio = car.vActual / Math.max(1.0, vCurveLim);
            const freeTerm = 1.0 - vRatio * vRatio * vRatio * vRatio;
            const intTerm = (sStar / Math.max(0.35, minGap));
            accel = vfVkClamp(aMax * (freeTerm - intTerm * intTerm), -bEmerg, aMax);
            if (minGap < 16.0 && obsDv > 0) {
              const reqDecel = (obsDv * obsDv) / Math.max(1.0, 2.0 * Math.max(0.5, minGap - 1.4));
              if (reqDecel > -accel) accel = -Math.min(bEmerg * 1.35, reqDecel);
            }
            if (minGap < 1.8 && obsDv > 0) {
              accel = -bEmerg * 1.5;
            }
            if (accel < -0.75 || (minGap < 14.0 && car.vActual < vCurveLim * 0.75) || car.vActual < 1.2) {
              brakeTarget = 1.0;
            } else if (accel < -0.25) {
              brakeTarget = 0.6;
            }
            let wantSwerve = (obsLatSign !== 0 && minGap < 22.0 && car.vActual > 2.0) ? (obsLatSign * 0.40) : 0;
            if (wantSwerve < 0 && lane && (lane.roadId === 'autostrada_ring' || String(lane.id || '').indexOf('tl_auto_') === 0)) {
              wantSwerve = 0;
            }
            car.swerveQ += (wantSwerve - car.swerveQ) * Math.min(1, dtTick * 3.5);

            if (car.vActual < 0.6 && minGap < 8.0) {
              car.blockedT += dtTick;
              if (car.blockedT > 8.5) {
                car.fadePhase = 1;
              }
            } else {
              car.blockedT = Math.max(0, car.blockedT - dtTick * 2.0);
            }
          } else {
            car.blockedT = Math.max(0, car.blockedT - dtTick * 2.0);
            car.swerveQ += (0 - car.swerveQ) * Math.min(1, dtTick * 2.5);

            if (!inCurveBrake && Math.abs(car.sOffset) < 0.03 && Math.abs(car.vActual - vBaseNow) < 0.25) {
              car.sOffset = 0;
              car.vActual = vBaseNow;
              accel = 0;
            } else {
              const vCatch = inCurveBrake ? vCurveLim : vfVkClamp(vBaseNow - car.sOffset * 0.35, vBaseNow * 0.65, vBaseNow * 1.24);
              const vTarget = Math.min(vCatch, vCurveLim);
              accel = vfVkClamp((vTarget - car.vActual) * 2.0, -bComf * 1.45, aMax * 1.32);
              if (accel < -0.70) brakeTarget = accel < -1.8 ? 1.0 : 0.72;
            }
          }

          if (inCurveBrake && car.vActual > vCurveLim + 0.5) {
            const cAcc = vfVkClamp((vCurveLim - car.vActual) * 2.2, -bComf * 1.5, 0);
            if (cAcc < accel) accel = cAcc;
            if (cAcc < -0.65) brakeTarget = Math.max(brakeTarget, 0.85);
          }

          if (hasObs || inCurveBrake || car.sOffset !== 0) {
            car.vActual = Math.max(0, car.vActual + accel * dtTick);
            if (hasObs && minGap < 1.1 && obsDv > 0 && car.vActual > 0) {
              car.vActual = Math.max(0, car.vActual - 20 * dtTick);
            }
            car.sOffset += (car.vActual - vBaseNow) * dtTick;
            car.sOffset = vfVkClamp(car.sOffset, -len * 0.48, len * 0.48);
            if (!hasObs && !inCurveBrake && Math.abs(car.sOffset) < 0.025 && Math.abs(car.vActual - vBaseNow) < 0.20) {
              car.sOffset = 0;
              car.vActual = vBaseNow;
            }
          } else {
            car.vActual = vBaseNow;
          }
          car.brakeLight += (brakeTarget - car.brakeLight) * Math.min(1, dtTick * 14);
          // Automatischer Richtungsblinker in Open World (Ausweichen oder scharfe Kurve/Kreisverkehr voraus!)
          if (Math.abs(car.swerveQ) > 0.14) {
            car.blinkerDir = car.swerveQ < 0 ? 1 : -1;
          } else {
            car.blinkerDir = car.tTurnDir || vfVkAheadTmp.turnDir || 0;
          }
        }

        car.wheelAngle = vfVkMod(car.wheelAngle + (car.vActual * dtTick) / Math.max(0.2, slot.wheelR), Math.PI * 2);
      }
    };

    if (vfVerkehrSt.lastTick < 0) {
      // Initialer Frame: Tick-Start aus clockMs - dt ableiten (identische Tickfolge bei 60 Hz & 144 Hz!)
      const startMs = dtClamped > 0 ? (clockMs - dtClamped * 1000) : clockMs;
      vfVerkehrSt.lastTick = Math.floor(startMs / VF_VERKEHR_TICK_MS);
      if (targetTick - vfVerkehrSt.lastTick > 10) vfVerkehrSt.lastTick = targetTick;
    }

    let ticksToRun = targetTick - vfVerkehrSt.lastTick;
    if (ticksToRun < 0 || ticksToRun > 30) {
      // Uhrsprung / Tab-Wechsel: sauber neu synchronisieren
      vfVerkehrSt.lastTick = targetTick;
      ticksToRun = 0;
    }

    let interpAlpha = vfVkClamp((clockMs - targetTick * VF_VERKEHR_TICK_MS) / VF_VERKEHR_TICK_MS, 0, 1);

    if (ticksToRun > 0) {
      const capTicks = Math.min(ticksToRun, 12);
      const startT = targetTick - capTicks + 1;
      for (let tk = startT; tk <= targetTick; tk++) {
        runIdmTick((tk * VF_VERKEHR_TICK_MS) * 0.001, VF_VERKEHR_TICK_S);
      }
      vfVerkehrSt.lastTick = targetTick;
      vfVerkehrSt.fallbackAccumMs = 0;
    } else if (clockMs === vfVerkehrSt.lastStepClockMs && dtClamped > 0) {
      // Fallback falls Test-Uhr eingefroren ist, aber dt uebergeben wird
      vfVerkehrSt.fallbackAccumMs += dtClamped * 1000;
      let nFb = 0;
      while (vfVerkehrSt.fallbackAccumMs >= VF_VERKEHR_TICK_MS && nFb < 8) {
        vfVerkehrSt.fallbackAccumMs -= VF_VERKEHR_TICK_MS;
        runIdmTick(tSec, VF_VERKEHR_TICK_S);
        nFb++;
      }
      interpAlpha = vfVkClamp(vfVerkehrSt.fallbackAccumMs / VF_VERKEHR_TICK_MS, 0, 1);
    }
    vfVerkehrSt.lastStepClockMs = clockMs;

    // 4. Stetige Sub-Tick-Auswertung am exakten clockMs + Bodenausrichtung + Fade + Minimap
    for (let i = 0; i < activeList.length; i++) {
      const car = activeList[i];
      const slot = car.slot;
      const lane = car.lane;
      const len = lane.totalLen;

      if (car.shoved || (car.fadePhase === 1 && car.shoveOffDist > 0.05)) {
        car.sBase = vfVkSlotBaseS(slot, len, tSec);
        car.xM = car.shovePrevX + (car.shoveX - car.shovePrevX) * interpAlpha;
        car.zM = car.shovePrevZ + (car.shoveZ - car.shovePrevZ) * interpAlpha;
        car.headingRad = car.shovePrevH + (car.shoveH - car.shovePrevH) * interpAlpha;
        const nFx = Math.sin(car.headingRad);
        const nFz = -Math.cos(car.headingRad);
        car.fx = nFx;
        car.fy = 0;
        car.fz = nFz;

        // Exakte Bankett-/Gelaendehoehe & Oberflaechennormale (kein Schweben, kein Versinken!)
        vfVkGroundSample(car.xM, car.zM, car.prevYM, nFx, nFz, slot.halfL, slot.halfW, vfVkPoseTmp, true);
        car.prevYM = vfVkPoseTmp.baseYM;
        car.inTunnel = !!vfVkPoseTmp.inTunnel;
        car.onBridge = !!vfVkPoseTmp.onBridge;
        car.yM = Math.max(-0.32, vfVkPoseTmp.yM);
        car.nx = vfVkPoseTmp.nx;
        car.ny = vfVkPoseTmp.ny;
        car.nz = vfVkPoseTmp.nz;

        const distM = Math.hypot(car.xM - pxM, car.zM - pzM);
        car.distM = distM;
        const distFade = distM <= VF_VERKEHR_FADE_START_M ? 1.0
          : (distM >= VF_VERKEHR_STREAM_M ? 0.0 : vfVkSmooth(VF_VERKEHR_STREAM_M, VF_VERKEHR_FADE_START_M, distM));
        car.fade = vfVkClamp(distFade * car.lifeFade, 0, 1);
        continue;
      }

      const sOff = car.sOffsetPrev + (car.sOffset - car.sOffsetPrev) * interpAlpha;
      const swQ = car.swervePrev + (car.swerveQ - car.swervePrev) * interpAlpha;
      car.sBase = vfVkSlotBaseS(slot, len, tSec);
      car.sActual = vfVkMod(car.sBase + sOff, len);

      vfVkLaneSample(lane, car.sActual, vfVkBaseTmp);
      const tHor = Math.hypot(vfVkBaseTmp.tx, vfVkBaseTmp.tz) || 1;
      const nFx = vfVkBaseTmp.tx / tHor;
      const nFz = vfVkBaseTmp.tz / tHor;
      const nRx = -nFz, nRz = nFx;

      car.xM = vfVkBaseTmp.x + nRx * swQ;
      car.zM = vfVkBaseTmp.z + nRz * swQ;
      car.fx = vfVkBaseTmp.tx;
      car.fy = vfVkBaseTmp.ty;
      car.fz = vfVkBaseTmp.tz;
      car.headingRad = vfVkBaseTmp.hRad;

      // Exakte Bodenhaltung direkt aus vfOwBoden(..., prevYM) (unterstuetzt Tunnel & gestapelte Bruecken ohne Schweben!)
      vfVkGroundSample(car.xM, car.zM, Number.isFinite(car.prevYM) ? car.prevYM : vfVkBaseTmp.y, nFx, nFz, slot.halfL, slot.halfW, vfVkPoseTmp, false);
      car.prevYM = vfVkPoseTmp.baseYM;
      car.inTunnel = !!vfVkPoseTmp.inTunnel;
      car.onBridge = !!vfVkPoseTmp.onBridge;
      car.yM = vfVkPoseTmp.yM;
      car.nx = vfVkPoseTmp.nx;
      car.ny = vfVkPoseTmp.ny;
      car.nz = vfVkPoseTmp.nz;

      if (dtClamped <= 0 && car.sOffset === 0) {
        car.wheelAngle = vfVkMod((slot.phase0 + slot.vConvoy * tSec) / Math.max(0.2, slot.wheelR), Math.PI * 2);
      }

      // Distanz-Fade (430..480 m) + offene Spur-Enden (22 m) + Unfall-Fade -> null Aufploppen!
      const distM = Math.hypot(car.xM - pxM, car.zM - pzM);
      car.distM = distM;
      const distFade = distM <= VF_VERKEHR_FADE_START_M ? 1.0
        : (distM >= VF_VERKEHR_STREAM_M ? 0.0 : vfVkSmooth(VF_VERKEHR_STREAM_M, VF_VERKEHR_FADE_START_M, distM));
      let endFade = 1.0;
      if (!lane.closed && len > 60) {
        const fIn = vfVkSmooth(0, 22, car.sActual);
        const fOut = vfVkSmooth(len, len - 22, car.sActual);
        endFade = Math.min(fIn, fOut);
      }
      car.fade = vfVkClamp(distFade * endFade * car.lifeFade, 0, 1);
    }

    // 4. Kompakter Minimap-Puffer [xM, zM, headingRad, kind, ...]
    const mm = vfVerkehrSt.minimapBuf;
    mm.length = 0;
    for (let i = 0; i < activeList.length; i++) {
      const c = activeList[i];
      if (c.fade < 0.15) continue;
      mm.push(c.xM, c.zM, c.headingRad, c.slot.kind);
    }
  }

  // ---- OBB-Kollisionsabfrage (Spieler Auto/Motorrad vs. aktiver KI-Verkehr) ----
  function vfVerkehrKollision(xW, zW, yM, radiusM, vxMs, vzMs) {
    const activeList = vfVerkehrSt.activeList;
    if (!activeList.length) {
      return { hit: false, nx: 0, nz: 0, pen: 0, carVx: 0, carVz: 0, speedRel: 0 };
    }
    const sc = vfVkScale();
    const pxM = (Number.isFinite(xW) ? xW : 0) / sc;
    const pzM = (Number.isFinite(zW) ? zW : 0) / sc;
    const pR = (Number.isFinite(radiusM) && radiusM > 0) ? radiusM : 1.15;
    const pVx = Number.isFinite(vxMs) ? vxMs : 0;
    const pVz = Number.isFinite(vzMs) ? vzMs : 0;
    const checkY = Number.isFinite(yM);

    let bestHit = null;
    let bestCar = null;
    let bestMeta = null;

    for (let i = 0; i < activeList.length; i++) {
      const car = activeList[i];
      if (car.fade < 0.25) continue;
      const dx = pxM - car.xM;
      const dz = pzM - car.zM;
      if (dx * dx + dz * dz > 144.0) continue; // 12-m-Vorauswahl

      const slot = car.slot;
      if (checkY && (yM < car.yM - 1.5 || yM > car.yM + slot.heightM + 1.1)) continue;

      const fHor = Math.hypot(car.fx, car.fz) || 1;
      const fx = car.fx / fHor, fz = car.fz / fHor;
      const rx = -fz, rz = fx;

      // Spieler-Mittelpunkt im lokalen OBB-Koordinatensystem des Verkehrsfahrzeugs
      const localZ = dx * fx + dz * fz;
      const localX = dx * rx + dz * rz;
      const cx = vfVkClamp(localX, -slot.halfW, slot.halfW);
      const cz = vfVkClamp(localZ, -slot.halfL, slot.halfL);
      const ox = localX - cx;
      const oz = localZ - cz;
      const dist2 = ox * ox + oz * oz;
      if (dist2 >= pR * pR) continue;

      let lnx = 0, lnz = 0, pen = 0;
      if (dist2 > 1e-8) {
        const dist = Math.sqrt(dist2);
        pen = pR - dist;
        lnx = ox / dist;
        lnz = oz / dist;
      } else {
        // Zentrum innerhalb der OBB: kuerzeste Austrittsachse waehlen (garantiert endliche Einheitsnormale)
        const penX = slot.halfW - Math.abs(localX);
        const penZ = slot.halfL - Math.abs(localZ);
        if (penX < penZ) {
          lnx = localX >= 0 ? 1 : -1;
          lnz = 0;
          pen = penX + pR;
        } else {
          lnx = 0;
          lnz = localZ >= 0 ? 1 : -1;
          pen = penZ + pR;
        }
      }

      let nx = rx * lnx + fx * lnz;
      let nz = rz * lnx + fz * lnz;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;

      const carVx = car.shoved ? car.shoveVx : (fx * car.vActual);
      const carVz = car.shoved ? car.shoveVz : (fz * car.vActual);
      const speedRel = Math.hypot(pVx - carVx, pVz - carVz);

      if (!bestHit || pen > bestHit.pen) {
        bestHit = { hit: true, nx, nz, pen, carVx, carVz, speedRel, carKind: slot.kind, slotId: slot.uid };
        bestCar = car;
        bestMeta = { localX, localZ, lnx, lnz, rx, rz };
      }
    }

    if (bestHit && bestCar && bestMeta) {
      const pSpd = Math.hypot(pVx, pVz);
      const closingDot = (pVx - bestHit.carVx) * (-bestHit.nx) + (pVz - bestHit.carVz) * (-bestHit.nz);
      const inGrace = (typeof vfOwTeleportGraceAktiv === 'function' && vfOwTeleportGraceAktiv());
      const playerRamming = (!inGrace && pSpd >= 7.0 && closingDot > 3.5);
      const pushLat = (-bestHit.nx) * bestMeta.rx + (-bestHit.nz) * bestMeta.rz;
      const sideShunt = (!inGrace && bestHit.speedRel > 2.2 && Math.abs(pushLat) > 0.5 && pSpd >= 5.0);

      if (playerRamming || (!inGrace && pSpd >= 5.0 && (bestHit.speedRel > 4.5 || sideShunt))) {
        // Physischer Rammer / Seitenschub -> realistisches Rutschen & Schleudern von der Fahrbahn!
        let dirX = -bestHit.nx;
        let dirZ = -bestHit.nz;
        if (pSpd > 0.6) {
          dirX = dirX * 0.62 + (pVx / pSpd) * 0.38;
          dirZ = dirZ * 0.62 + (pVz / pSpd) * 0.38;
        }
        // Kraeftiger seitlicher Impuls von der Spur weg, wenn der Schub nahezu laengs erfolgt
        const curLat = dirX * bestMeta.rx + dirZ * bestMeta.rz;
        if (Math.abs(curLat) < 0.42) {
          const latSign = pushLat !== 0 ? (pushLat >= 0 ? 1 : -1) : (bestMeta.localX <= 0 ? 1 : -1);
          dirX += bestMeta.rx * latSign * 0.62;
          dirZ += bestMeta.rz * latSign * 0.62;
        }
        const dl = Math.hypot(dirX, dirZ) || 1;
        dirX /= dl; dirZ /= dl;

        const shoveSpd = vfVkClamp(7.0 + bestHit.speedRel * 0.52, 7.0, 16.0);
        const torque = bestMeta.localX * bestMeta.lnz - bestMeta.localZ * bestMeta.lnx;
        const spinSign = Math.abs(torque) > 0.05 ? (torque >= 0 ? 1 : -1) : ((bestCar.slot.uid & 1) ? 1 : -1);
        const spinMag = vfVkClamp(2.5 + bestHit.speedRel * 0.18, 2.5, 5.5);

        if (!bestCar.shoved) {
          bestCar.shoveX = bestCar.xM;
          bestCar.shoveZ = bestCar.zM;
          bestCar.shoveH = bestCar.headingRad;
          bestCar.shovePrevX = bestCar.xM;
          bestCar.shovePrevZ = bestCar.zM;
          bestCar.shovePrevH = bestCar.headingRad;
        }
        bestCar.shoved = true;
        if (playerRamming) bestCar.shovedByPlayer = true;
        bestCar.shoveT = 5.2;
        bestCar.shoveVx = dirX * shoveSpd;
        bestCar.shoveVz = dirZ * shoveSpd;
        bestCar.shoveYawRate = spinSign * spinMag;
        bestCar.shoveHard = bestCar.shoveHard || (playerRamming && bestHit.speedRel > 7.5);
        bestCar.crashT = 0;
        bestCar.fadePhase = 0;
        bestCar.vActual = shoveSpd;
        bestCar.brakeLight = 1.0;
      } else if (bestHit.speedRel > 1.2) {
        // Parkendes Spielerauto / Teleport-Grace / leichter Streifer -> NPC bremst sauber ab (kein Phantom-Takedown!)
        bestCar.vActual = inGrace || pSpd < 2.0 ? 0 : (bestCar.vActual * 0.4);
        bestCar.brakeLight = 1.0;
      }
      return bestHit;
    }

    return { hit: false, nx: 0, nz: 0, pen: 0, carVx: 0, carVz: 0, speedRel: 0 };
  }

  function vfVerkehrMinimapDaten() {
    return vfVerkehrSt.minimapBuf;
  }

  function vfVerkehrStatus() {
    const mpInfo = vfVkMpRaumInfo();
    const d = mpInfo.mp ? (mpInfo.density >= 0 ? mpInfo.density : 2) : vfVerkehrDichteLesen();
    return {
      active: vfVerkehrSt.activeList.length,
      totalSlots: vfVerkehrSt.slots.length,
      density: d,
      maxActive: vfVkMaxActive(d),
      syncedMp: vfVerkehrSt.syncedMp,
      clockMs: vfVerkehrSt.lastClockMs || vfVerkehrUhrMs(),
      seed: vfVerkehrSt.seedStr,
      laneCount: vfVerkehrSt.lanes.length,
    };
  }

  function vfVerkehrReset() {
    vfVerkehrSt.activeMap.clear();
    vfVerkehrSt.activeList.length = 0;
    vfVerkehrSt.minimapBuf.length = 0;
    vfVerkehrSt.ghostVel.clear();
    vfVerkehrSt.lastPlayerM = null;
    vfVerkehrSt.clearBubble = null;
    vfVerkehrSt.soloRealMs = 0;
    vfVerkehrSt.soloClockMs = 0;
    vfVerkehrSt.lastTick = -1;
    vfVerkehrSt.lastStepClockMs = 0;
    vfVerkehrSt.fallbackAccumMs = 0;
  }

  // =========================================================================
  // 6 FILMREFERENZ GEFASTE EUROPAEISCHE 3D-FAHRZEUG-MESHES (KEINE BOXEN!)
  // =========================================================================
  // Lokales Fahrzeugsystem in Metern: +Z = Front, -Z = Heck, +Y = Oben (y=0 Reifenaufstand), +X = Links.
  // Vertex-Layout (13 Floats): [x, y, z, nx, ny, nz, r, g, b, gloss, ao, partType, wheelHubZ]
  //   partType: 0=Fixmaterial, 1=Hauptlack(uPaint), 2=Akzentlack(uAccent),
  //             3=Reflektierendes Glas, 4=Scheinwerfer(Emissive), 5=Rueck-/Bremslicht,
  //             6=Blinker/Warnblinker, 7=Chrom/Alu-Metall

  function vfVkTri(out, a, b, c, col, gloss, ao, part, hubZ) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz);
    if (!(nl > 1e-8)) return;
    nx /= nl; ny /= nl; nz /= nl;
    const g = gloss, aov = ao, pt = part || 0, hz = hubZ || 0;
    out.push(a[0], a[1], a[2], nx, ny, nz, col[0], col[1], col[2], g, aov, pt, hz);
    out.push(b[0], b[1], b[2], nx, ny, nz, col[0], col[1], col[2], g, aov, pt, hz);
    out.push(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2], g, aov, pt, hz);
  }

  function vfVkTriSmooth(out, a, na, b, nb, c, nc, col, gloss, ao, part, hubZ) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-14) return;
    const norm = (n) => {
      const l = Math.hypot(n[0], n[1], n[2]);
      return l > 1e-7 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0];
    };
    const n1 = norm(na), n2 = norm(nb), n3 = norm(nc);
    const avgX = n1[0] + n2[0] + n3[0], avgY = n1[1] + n2[1] + n3[1], avgZ = n1[2] + n2[2] + n3[2];
    const g = gloss, aov = ao, pt = part || 0, hz = hubZ || 0;
    if (fx * avgX + fy * avgY + fz * avgZ >= 0) {
      out.push(a[0], a[1], a[2], n1[0], n1[1], n1[2], col[0], col[1], col[2], g, aov, pt, hz);
      out.push(b[0], b[1], b[2], n2[0], n2[1], n2[2], col[0], col[1], col[2], g, aov, pt, hz);
      out.push(c[0], c[1], c[2], n3[0], n3[1], n3[2], col[0], col[1], col[2], g, aov, pt, hz);
    } else {
      out.push(a[0], a[1], a[2], n1[0], n1[1], n1[2], col[0], col[1], col[2], g, aov, pt, hz);
      out.push(c[0], c[1], c[2], n3[0], n3[1], n3[2], col[0], col[1], col[2], g, aov, pt, hz);
      out.push(b[0], b[1], b[2], n2[0], n2[1], n2[2], col[0], col[1], col[2], g, aov, pt, hz);
    }
  }

  // Orientiertes Dreieck (garantiert saubere Aussen-Wicklung gegen refOut)
  function vfVkTriRef(out, a, b, c, refOut, col, gloss, ao, part, hubZ) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * refOut[0] + ny * refOut[1] + nz * refOut[2] >= 0) {
      vfVkTri(out, a, b, c, col, gloss, ao, part, hubZ);
    } else {
      vfVkTri(out, a, c, b, col, gloss, ao, part, hubZ);
    }
  }

  // Orientiertes Quad (prueft Normalenrichtung gegen refOut -> garantiert saubere Aussen-Wicklung!)
  function vfVkQuadRef(out, a, b, c, d, refOut, col, gloss, ao, part, hubZ) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * refOut[0] + ny * refOut[1] + nz * refOut[2] >= 0) {
      vfVkTri(out, a, b, c, col, gloss, ao, part, hubZ);
      vfVkTri(out, a, c, d, col, gloss, ao, part, hubZ);
    } else {
      vfVkTri(out, a, c, b, col, gloss, ao, part, hubZ);
      vfVkTri(out, a, d, c, col, gloss, ao, part, hubZ);
    }
  }

  // Gefaster Quader (45-Grad-Bevel oben & seitlich, optionale Verjuengung oben/vorn)
  function vfVkBevelBox(out, cx, cy, cz, sx, sy, sz, bevelFrac, col, gloss, ao, part, hubZ) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const bv = Math.min(hx, hy, hz) * (bevelFrac !== undefined ? bevelFrac : 0.16);
    const ix = Math.max(0.002, hx - bv);
    const iy = Math.max(0.002, hy - bv);
    const iz = Math.max(0.002, hz - bv);
    const P = (x, y, z) => [cx + x, cy + y, cz + z];

    // Unterer Ring, unterer Bevel, oberer Bevel, oberer Ring
    const b00 = P(-ix, -hy, -iz), b10 = P(ix, -hy, -iz), b11 = P(ix, -hy, iz), b01 = P(-ix, -hy, iz);
    const l00 = P(-hx, -iy, -hz), l10 = P(hx, -iy, -hz), l11 = P(hx, -iy, hz), l01 = P(-hx, -iy, hz);
    const u00 = P(-hx,  iy, -hz), u10 = P(hx,  iy, -hz), u11 = P(hx,  iy, hz), u01 = P(-hx,  iy, hz);
    const t00 = P(-ix,  hy, -iz), t10 = P(ix,  hy, -iz), t11 = P(ix,  hy, iz), t01 = P(-ix,  hy, iz);

    const aLo = Math.max(0.42, ao * 0.80);
    const gHi = Math.min(0.98, gloss + 0.06);
    // 4 Seitenwaende
    vfVkQuadRef(out, l01, l11, u11, u01, [0, 0, 1],  col, gloss, ao, part, hubZ);
    vfVkQuadRef(out, l10, l00, u00, u10, [0, 0, -1], col, gloss, ao, part, hubZ);
    vfVkQuadRef(out, l11, l10, u10, u11, [1, 0, 0],  col, gloss, ao, part, hubZ);
    vfVkQuadRef(out, l00, l01, u01, u00, [-1, 0, 0], col, gloss, ao, part, hubZ);
    // 4 obere Fasen
    vfVkQuadRef(out, u01, u11, t11, t01, [0, 1, 1],  col, gHi, ao, part, hubZ);
    vfVkQuadRef(out, u10, u00, t00, t10, [0, 1, -1], col, gHi, ao, part, hubZ);
    vfVkQuadRef(out, u11, u10, t10, t11, [1, 1, 0],  col, gHi, ao, part, hubZ);
    vfVkQuadRef(out, u00, u01, t01, t00, [-1, 1, 0], col, gHi, ao, part, hubZ);
    // 4 untere Fasen
    vfVkQuadRef(out, b01, b11, l11, l01, [0, -1, 1],  col, gloss, aLo, part, hubZ);
    vfVkQuadRef(out, b10, b00, l00, l10, [0, -1, -1], col, gloss, aLo, part, hubZ);
    vfVkQuadRef(out, b11, b10, l10, l11, [1, -1, 0],  col, gloss, aLo, part, hubZ);
    vfVkQuadRef(out, b00, b01, l01, l00, [-1, -1, 0], col, gloss, aLo, part, hubZ);
    // Deckel & Boden
    vfVkQuadRef(out, t01, t11, t10, t00, [0, 1, 0],  col, gloss, ao, part, hubZ);
    vfVkQuadRef(out, b00, b10, b11, b01, [0, -1, 0], col, gloss, aLo * 0.85, part, hubZ);
  }

  // Mehrstufig gelofteter Karosserie-Rumpf aus Laengsstationen (Tumblehome, Schulterkante, Woelbung!)
  // Jede Station: { z, wBot, wLow, wMid, wTop, yBot, yLow, yMid, yBelt, yTop, crown }
  function vfVkLoftBody(out, stations, mainCol, accentCol, beltPart, lowPart, gloss) {
    const profilePts = (s) => [
      [-s.wBot, s.yBot,  s.z], // 0: rechter Schweller unten
      [-s.wLow, s.yLow,  s.z], // 1: untere Flanke rechts
      [-s.wMid, s.yMid,  s.z], // 2: Tuer-Charakterkante rechts
      [-s.wTop, s.yBelt, s.z], // 3: obere Schulterfase rechts
      [-s.wTop * 0.72, s.yTop, s.z],             // 4: Hauben-/Dachkante rechts
      [0,       s.yTop + (s.crown || 0.03), s.z], // 5: gewoelbte Mitte (Power-Dome/Dachkrone)
      [ s.wTop * 0.72, s.yTop, s.z],             // 6: Hauben-/Dachkante links
      [ s.wTop, s.yBelt, s.z], // 7: obere Schulterfase links
      [ s.wMid, s.yMid,  s.z], // 8: Tuer-Charakterkante links
      [ s.wLow, s.yLow,  s.z], // 9: untere Flanke links
      [ s.wBot, s.yBot,  s.z], // 10: linker Schweller unten
    ];
    const rings = stations.map(profilePts);
    const nS = rings.length;
    const nP = 11;

    // Weich interpolierte Vertex-Normalen entlang der Skulptur-Stationen (scharfe Fasen an Schweller/Guertellinie, glatte Karosserieflanken & Haube!)
    const fN = [];
    for (let i = 0; i < nS - 1; i++) {
      const r0 = rings[i], r1 = rings[i + 1];
      const st0 = stations[i], st1 = stations[i + 1];
      const cy = (st0.yBot + st0.yTop + st1.yBot + st1.yTop) * 0.25;
      const row = new Array(nP - 1);
      for (let k = 0; k < nP - 1; k++) {
        const a = r0[k], b = r0[k + 1], c = r1[k + 1], d = r1[k];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const mx = (a[0] + b[0] + c[0] + d[0]) * 0.25;
        const my = (a[1] + b[1] + c[1] + d[1]) * 0.25;
        const rx = mx, ry = my - cy + (k >= 3 && k <= 6 ? 0.35 : 0);
        if (nx * rx + ny * ry < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1;
        row[k] = [nx / nl, ny / nl, nz / nl];
      }
      fN.push(row);
    }
    const smoothN = (iFace, kFace, vi, vk) => {
      const base = fN[iFace][kFace];
      let sx = base[0], sy = base[1], sz = base[2];
      for (let di = -1; di <= 0; di++) {
        const fi = vi + di;
        if (fi < 0 || fi >= nS - 1) continue;
        for (let dk = -1; dk <= 0; dk++) {
          const fk = vk + dk;
          if (fk < 0 || fk >= nP - 1 || (fi === iFace && fk === kFace)) continue;
          const nb = fN[fi][fk];
          if (nb[0] * base[0] + nb[1] * base[1] + nb[2] * base[2] > 0.62) {
            sx += nb[0]; sy += nb[1]; sz += nb[2];
          }
        }
      }
      const sl = Math.hypot(sx, sy, sz) || 1;
      return [sx / sl, sy / sl, sz / sl];
    };

    for (let i = 0; i < nS - 1; i++) {
      const r0 = rings[i], r1 = rings[i + 1];
      for (let k = 0; k < nP - 1; k++) {
        const a = r0[k], b = r0[k + 1], c = r1[k + 1], d = r1[k];
        const na = smoothN(i, k, i, k);
        const nb = smoothN(i, k, i, k + 1);
        const nc = smoothN(i, k, i + 1, k + 1);
        const nd = smoothN(i, k, i + 1, k);
        const isLowerBand = (k === 0 || k === 9);
        const isMidBand = (k === 1 || k === 8);
        const part = isLowerBand ? lowPart : (isMidBand && accentCol ? 2 : beltPart);
        const col = part === 2 ? accentCol : mainCol;
        const ao = isLowerBand ? 0.68 : (isMidBand ? 0.88 : 1.0);
        const gl = isLowerBand && lowPart === 0 ? 0.16 : gloss;
        const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
        const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
        const crx = e1y * e2z - e1z * e2y, cry = e1z * e2x - e1x * e2z, crz = e1x * e2y - e1y * e2x;
        const fn0 = fN[i][k];
        if (crx * fn0[0] + cry * fn0[1] + crz * fn0[2] >= 0) {
          vfVkTriSmooth(out, a, na, b, nb, c, nc, col, gl, ao, part, 0);
          vfVkTriSmooth(out, a, na, c, nc, d, nd, col, gl, ao, part, 0);
        } else {
          vfVkTriSmooth(out, a, na, c, nc, b, nb, col, gl, ao, part, 0);
          vfVkTriSmooth(out, a, na, d, nd, c, nc, col, gl, ao, part, 0);
        }
      }
      // Unterboden-Abschluss
      vfVkQuadRef(out, r0[0], r1[0], r1[nP - 1], r0[nP - 1], [0, -1, 0], [0.09, 0.09, 0.10], 0.12, 0.42, 0, 0);
    }

    // Heck- & Front-Endkappen (faecherfoermig vom Profilzentrum, garantiert wasserdicht)
    const capEnd = (ring, st, zDir) => {
      const mid = [0, (st.yBot + st.yTop) * 0.52, st.z];
      const ref = [0, 0, zDir];
      for (let k = 0; k < nP - 1; k++) {
        const a = ring[k], b = ring[k + 1];
        const ux = b[0] - mid[0], uy = b[1] - mid[1], uz = b[2] - mid[2];
        const vx = a[0] - mid[0], vy = a[1] - mid[1], vz = a[2] - mid[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const part = (k === 0 || k === 9) ? lowPart : beltPart;
        const col = part === 2 && accentCol ? accentCol : mainCol;
        if (nx * ref[0] + ny * ref[1] + nz * ref[2] >= 0) {
          vfVkTri(out, mid, b, a, col, gloss, 0.92, part, 0);
        } else {
          vfVkTri(out, mid, a, b, col, gloss, 0.92, part, 0);
        }
      }
      // Untere Kante zwischen ring[0] und ring[nP-1]
      const a = ring[nP - 1], b = ring[0];
      vfVkTriRef(out, mid, b, a, ref, [0.10, 0.10, 0.11], 0.15, 0.55, 0, 0);
    };
    capEnd(rings[0], stations[0], -1);
    capEnd(rings[nS - 1], stations[nS - 1], 1);
  }

  // Gewölbte verglaste Kabine (Greenhouse) mit Tumblehome, Dachkante & physischen A/B/C/D-Saeulen!
  function vfVkGreenhouse(out, cfg, paintCol, pillarCol, glassCol) {
    const zR = cfg.zRear, zF = cfg.zFront;
    const zRT = cfg.zRoofRear, zFT = cfg.zRoofFront;
    const yB = cfg.yBase, yT = cfg.yTop, cr = cfg.crown || 0.04;
    const wBR = cfg.wBaseRear, wBF = cfg.wBaseFront;
    const wTR = cfg.wTopRear, wTF = cfg.wTopFront;
    const yMid = yB + (yT - yB) * 0.52;

    // 1. Dunkler getoenter Glaskern (leicht eingerueckt fuer echte Fensterrahmen-Tiefe!)
    const ins = 0.018;
    const gR_R = [-wBR + ins, yB, zR],       gR_L = [wBR - ins, yB, zR];
    const gF_R = [-wBF + ins, yB, zF],       gF_L = [wBF - ins, yB, zF];
    const gTR_R = [-wTR + ins, yT - 0.02, zRT], gTR_L = [wTR - ins, yT - 0.02, zRT];
    const gTF_R = [-wTF + ins, yT - 0.02, zFT], gTF_L = [wTF - ins, yT - 0.02, zFT];

    // Windschutzscheibe (2-fach segmentiert fuer leichte Woelbung)
    const gFM_B = [0, yB + 0.015, zF + 0.045];
    const gFM_T = [0, yT - 0.01, zFT + 0.03];
    vfVkQuadRef(out, gF_R, gFM_B, gFM_T, gTF_R, [-0.15, 0.55, 0.85], glassCol, 0.98, 0.96, 3, 0);
    vfVkQuadRef(out, gFM_B, gF_L, gTF_L, gFM_T, [0.15, 0.55, 0.85], glassCol, 0.98, 0.96, 3, 0);

    // Heckscheibe (optional, bei Kastenwagen z. B. Blech)
    const rearPart = cfg.rearGlass === false ? 1 : 3;
    const rearCol = cfg.rearGlass === false ? paintCol : glassCol;
    const rearGloss = cfg.rearGlass === false ? 0.88 : 0.98;
    const gRM_B = [0, yB + 0.01, zR - 0.03];
    const gRM_T = [0, yT - 0.015, zRT - 0.02];
    vfVkQuadRef(out, gR_L, gRM_B, gRM_T, gTR_L, [0.15, 0.55, -0.85], rearCol, rearGloss, 0.94, rearPart, 0);
    vfVkQuadRef(out, gRM_B, gR_R, gTR_R, gRM_T, [-0.15, 0.55, -0.85], rearCol, rearGloss, 0.94, rearPart, 0);

    // Seitenfenster links & rechts
    const sidePart = cfg.sideGlass === false ? 1 : 3;
    const sideCol = cfg.sideGlass === false ? paintCol : glassCol;
    const sideGloss = cfg.sideGlass === false ? 0.88 : 0.98;
    vfVkQuadRef(out, gR_L, gF_L, gTF_L, gTR_L, [1, 0.25, 0], sideCol, sideGloss, 0.94, sidePart, 0);
    vfVkQuadRef(out, gF_R, gR_R, gTR_R, gTF_R, [-1, 0.25, 0], sideCol, sideGloss, 0.94, sidePart, 0);

    // 2. Gewoelbtes Dachpaneel mit gefasten Dachholmen (Cant Rails)
    const cantH = 0.045;
    const rR_R = [-wTR - 0.01, yT - cantH, zRT - 0.02];
    const rR_L = [ wTR + 0.01, yT - cantH, zRT - 0.02];
    const rF_R = [-wTF - 0.01, yT - cantH, zFT + 0.02];
    const rF_L = [ wTF + 0.01, yT - cantH, zFT + 0.02];
    const rTR_R = [-wTR * 0.84, yT, zRT];
    const rTR_L = [ wTR * 0.84, yT, zRT];
    const rTF_R = [-wTF * 0.84, yT, zFT];
    const rTF_L = [ wTF * 0.84, yT, zFT];
    const rCR = [0, yT + cr, zRT];
    const rCF = [0, yT + cr, zFT];

    // Gewoelbtes Dach
    vfVkQuadRef(out, rTR_R, rCR, rCF, rTF_R, [-0.15, 1, 0], paintCol, 0.90, 1.0, 1, 0);
    vfVkQuadRef(out, rCR, rTR_L, rTF_L, rCF, [0.15, 1, 0], paintCol, 0.90, 1.0, 1, 0);
    // Seitliche Dachholme (Bevel)
    vfVkQuadRef(out, rF_R, rR_R, rTR_R, rTF_R, [-1, 0.5, 0], paintCol, 0.90, 0.96, 1, 0);
    vfVkQuadRef(out, rR_L, rF_L, rTF_L, rTR_L, [1, 0.5, 0], paintCol, 0.90, 0.96, 1, 0);
    // Front- & Heck-Dachkante
    vfVkQuadRef(out, rF_R, rF_L, rTF_L, rTF_R, [0, 0.5, 1], paintCol, 0.90, 0.96, 1, 0);
    vfVkQuadRef(out, rR_L, rR_R, rTR_R, rTR_L, [0, 0.5, -1], paintCol, 0.90, 0.96, 1, 0);

    // 3. Physische A-, B-, C- (und optional D-) Saeulen als gefaste Streben
    const addPillar = (side, zBot, zTop, thickZ, isPainted) => {
      const tBot = vfVkClamp((zBot - zR) / (zF - zR || 1), 0, 1);
      const tTop = vfVkClamp((zTop - zRT) / (zFT - zRT || 1), 0, 1);
      const wB = (wBR + (wBF - wBR) * tBot) * side;
      const wT = (wTR + (wTF - wTR) * tTop) * side;
      const hz = thickZ * 0.5;
      const ox = 0.022 * side;
      const p0 = [wB + ox, yB - 0.01, zBot - hz], p1 = [wB + ox, yB - 0.01, zBot + hz];
      const p2 = [wT + ox, yT - 0.02, zTop + hz], p3 = [wT + ox, yT - 0.02, zTop - hz];
      const col = isPainted ? paintCol : pillarCol;
      const pt = isPainted ? 1 : 0;
      const gl = isPainted ? 0.88 : 0.42;
      vfVkQuadRef(out, p0, p1, p2, p3, [side, 0.2, 0], col, gl, 0.92, pt, 0);
      // Vordere & hintere Saeulen-Tiefe
      const i0 = [wB - 0.02 * side, yB - 0.01, zBot - hz], i1 = [wB - 0.02 * side, yB - 0.01, zBot + hz];
      const i2 = [wT - 0.02 * side, yT - 0.02, zTop + hz], i3 = [wT - 0.02 * side, yT - 0.02, zTop - hz];
      vfVkQuadRef(out, p1, i1, i2, p2, [0, 0, 1], col, gl, 0.82, pt, 0);
      vfVkQuadRef(out, i0, p0, p3, i3, [0, 0, -1], col, gl, 0.82, pt, 0);
    };

    for (let side = -1; side <= 1; side += 2) {
      addPillar(side, zF - 0.04, zFT - 0.02, 0.09, true);                 // A-Saeule (lackiert)
      addPillar(side, zR + 0.06, zRT + 0.04, cfg.cThick || 0.16, true);   // C-Saeule (lackiert)
      const bList = cfg.bPillars || [0.46];
      for (let bi = 0; bi < bList.length; bi++) {
        const f = bList[bi];
        const zb = zR + (zF - zR) * f;
        const zt = zRT + (zFT - zRT) * f;
        addPillar(side, zb, zt, cfg.bThick || 0.08, false);               // B-/D-Saeulen (glaenzend schwarz)
      }
      // Chrom-/Schwarz-Fensterleiste an der Guertellinie
      const trimCol = cfg.chromeTrim ? [0.76, 0.78, 0.82] : [0.10, 0.10, 0.12];
      const trimPart = cfg.chromeTrim ? 7 : 0;
      const wMid = (wBR + wBF) * 0.5 + 0.015;
      vfVkBevelBox(out, side * wMid, yB + 0.015, (zR + zF) * 0.5, 0.032, 0.032, Math.abs(zF - zR) * 0.94, 0.2, trimCol, 0.72, 0.88, trimPart, 0);
    }

    // 3. Bremsleuchte oben an der Heckscheibe
    if (cfg.rearGlass !== false) {
      vfVkBevelBox(out, 0, yT - 0.06, zRT - 0.025, 0.36, 0.032, 0.04, 0.2, [0.95, 0.06, 0.04], 0.92, 1.0, 5, 0);
    }
    // Optionale Haifischflossen-Antenne
    if (cfg.sharkFin) {
      const fz = zRT + (zFT - zRT) * 0.22;
      vfVkBevelBox(out, 0, yT + cr + 0.032, fz, 0.028, 0.065, 0.16, 0.3, paintCol, 0.88, 0.95, 1, 0);
    }
    void yMid;
  }

  // 24-Segment gefastes Alurad mit Reifenschulter, Seitenwand, Felgenbett, Bremsscheibe & 5/6 Speichen
  function vfVkAddWheel(out, cx, wheelR, hubZ, tireW, sideSign, spokes, sportyCaliper) {
    const seg = 24; // >= 24 Segmente fuer runde Formen (AGENTS.md Filmreferenz!)
    const hw = tireW * 0.5;
    const sh = tireW * 0.14;
    const rOuter = wheelR;
    const rSh = wheelR * 0.955;
    const rRim = wheelR * 0.67;
    const rRimIn = wheelR * 0.59;
    const rHub = wheelR * 0.19;

    const tireCol = [0.10, 0.10, 0.11];
    const sideCol = [0.13, 0.13, 0.14];
    const rimCol  = [0.78, 0.80, 0.84];
    const discCol = [0.18, 0.19, 0.21];
    const xOut = cx + sideSign * hw;
    const xShO = cx + sideSign * (hw - sh);
    const xShI = cx - sideSign * (hw - sh);
    const xIn  = cx - sideSign * hw;
    const xRimDish = cx + sideSign * (hw - 0.035);
    const xDisc = cx + sideSign * (hw - 0.075);

    const ringPt = (x, r, ang) => [x, wheelR + Math.sin(ang) * r, hubZ + Math.cos(ang) * r];
    const radN = (ang) => [0, Math.sin(ang), Math.cos(ang)];

    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const n0 = radN(a0), n1 = radN(a1);

      // Laufflaeche (glatt schattiert mit exakten Radialnormalen!)
      const t00 = ringPt(xShI, rOuter, a0), t01 = ringPt(xShO, rOuter, a0);
      const t10 = ringPt(xShI, rOuter, a1), t11 = ringPt(xShO, rOuter, a1);
      if (sideSign > 0) {
        vfVkTriSmooth(out, t00, n0, t01, n0, t11, n1, tireCol, 0.08, 0.84, 0, hubZ);
        vfVkTriSmooth(out, t00, n0, t11, n1, t10, n1, tireCol, 0.08, 0.84, 0, hubZ);
      } else {
        vfVkTriSmooth(out, t00, n0, t11, n1, t01, n0, tireCol, 0.08, 0.84, 0, hubZ);
        vfVkTriSmooth(out, t00, n0, t10, n1, t11, n1, tireCol, 0.08, 0.84, 0, hubZ);
      }

      // Aeussere & innere Reifenschulter-Fase
      const so0 = ringPt(xOut, rSh, a0), so1 = ringPt(xOut, rSh, a1);
      const si0 = ringPt(xIn,  rSh, a0), si1 = ringPt(xIn,  rSh, a1);
      const nShO0 = [sideSign * 0.55, n0[1] * 0.83, n0[2] * 0.83];
      const nShO1 = [sideSign * 0.55, n1[1] * 0.83, n1[2] * 0.83];
      const nShI0 = [-sideSign * 0.55, n0[1] * 0.83, n0[2] * 0.83];
      const nShI1 = [-sideSign * 0.55, n1[1] * 0.83, n1[2] * 0.83];
      if (sideSign > 0) {
        vfVkTriSmooth(out, t01, n0, so0, nShO0, so1, nShO1, sideCol, 0.11, 0.88, 0, hubZ);
        vfVkTriSmooth(out, t01, n0, so1, nShO1, t11, n1,    sideCol, 0.11, 0.88, 0, hubZ);
        vfVkTriSmooth(out, si0, nShI0, t00, n0, t10, n1,    sideCol, 0.10, 0.65, 0, hubZ);
        vfVkTriSmooth(out, si0, nShI0, t10, n1, si1, nShI1, sideCol, 0.10, 0.65, 0, hubZ);
      } else {
        vfVkTriSmooth(out, t01, n0, so1, nShO1, so0, nShO0, sideCol, 0.11, 0.88, 0, hubZ);
        vfVkTriSmooth(out, t01, n0, t11, n1, so1, nShO1,    sideCol, 0.11, 0.88, 0, hubZ);
        vfVkTriSmooth(out, si0, nShI0, t10, n1, t00, n0,    sideCol, 0.10, 0.65, 0, hubZ);
        vfVkTriSmooth(out, si0, nShI0, si1, nShI1, t10, n1, sideCol, 0.10, 0.65, 0, hubZ);
      }

      // Aeussere Reifenflanke -> Felgenhorn
      const ro0 = ringPt(xOut, rRim, a0), ro1 = ringPt(xOut, rRim, a1);
      vfVkQuadRef(out, so0, ro0, ro1, so1, [sideSign, 0, 0], sideCol, 0.14, 0.86, 0, hubZ);

      // Gefaster Alu-Felgenring (aussen nach innen zur Bremstrommel/Scheibe)
      const ri0 = ringPt(xRimDish, rRimIn, a0), ri1 = ringPt(xRimDish, rRimIn, a1);
      vfVkQuadRef(out, ro0, ri0, ri1, ro1, [sideSign, -n0[1] * 0.25, -n0[2] * 0.25], rimCol, 0.86, 0.96, 7, hubZ);

      // Dunkler Bremsscheiben-Hintergrund (Faecher)
      const d0 = ringPt(xDisc, rRimIn, a0), d1 = ringPt(xDisc, rRimIn, a1);
      const dC = [xDisc, wheelR, hubZ];
      const oN = [sideSign, 0, 0];
      vfVkTriRef(out, dC, d0, d1, oN, discCol, 0.42, 0.56, 0, hubZ);

      // Innere Rad-Rueckseite (geschlossen)
      const iC = [xIn, wheelR, hubZ];
      vfVkTriRef(out, iC, si1, si0, [-sideSign, 0, 0], [0.08, 0.08, 0.09], 0.08, 0.48, 0, hubZ);
    }

    // Alufelgen-Speichen (5 oder 6 dreidimensionale gefaste Speichen)
    const nSpokes = spokes || 5;
    const spW = wheelR * 0.085;
    const xSp = cx + sideSign * (hw - 0.018);
    const xSpB = cx + sideSign * (hw - 0.052);
    for (let s = 0; s < nSpokes; s++) {
      const ang = (s / nSpokes) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const ty = -ca, tz = sa; // Tangente senkrecht zur Speiche
      const p0a = [xSp,  wheelR + sa * rHub   - ty * spW,      hubZ + ca * rHub   - tz * spW];
      const p0b = [xSp,  wheelR + sa * rHub   + ty * spW,      hubZ + ca * rHub   + tz * spW];
      const p1b = [xSp,  wheelR + sa * rRim   + ty * spW * 0.72, hubZ + ca * rRim + tz * spW * 0.72];
      const p1a = [xSp,  wheelR + sa * rRim   - ty * spW * 0.72, hubZ + ca * rRim - tz * spW * 0.72];
      const b0a = [xSpB, p0a[1], p0a[2]], b0b = [xSpB, p0b[1], p0b[2]];
      const b1b = [xSpB, p1b[1], p1b[2]], b1a = [xSpB, p1a[1], p1a[2]];
      vfVkQuadRef(out, p0a, p0b, p1b, p1a, [sideSign, 0, 0], rimCol, 0.88, 0.98, 7, hubZ);
      vfVkQuadRef(out, p0b, b0b, b1b, p1b, [0, ty, tz],      rimCol, 0.78, 0.84, 7, hubZ);
      vfVkQuadRef(out, b0a, p0a, p1a, b1a, [0, -ty, -tz],    rimCol, 0.78, 0.84, 7, hubZ);
    }

    // Nabenkappe in der Mitte (8-Kant-Ring)
    const hubSeg = 12;
    const xCap = cx + sideSign * (hw - 0.008);
    const capC = [xCap, wheelR, hubZ];
    for (let i = 0; i < hubSeg; i++) {
      const a0 = (i / hubSeg) * Math.PI * 2;
      const a1 = ((i + 1) / hubSeg) * Math.PI * 2;
      const c0 = ringPt(xCap - sideSign * 0.014, rHub, a0);
      const c1 = ringPt(xCap - sideSign * 0.014, rHub, a1);
      vfVkTriRef(out, capC, c0, c1, [sideSign, 0, 0], rimCol, 0.90, 1.0, 7, hubZ);
    }

    // Sport-Bremssattel (roter Akzent beim Sport Coupe)
    if (sportyCaliper) {
      vfVkBevelBox(out, cx + sideSign * (hw - 0.058), wheelR + rRimIn * 0.25, hubZ - rRimIn * 0.45, 0.036, 0.12, 0.08, 0.2, [0.85, 0.10, 0.08], 0.75, 0.9, 0, hubZ);
    }
  }

  // Radhaus-Bogen & dunkle innere Kotfluegel-Nische
  function vfVkAddWheelArch(out, sideX, wheelR, hubZ, archW, flareCol, flarePart, flareGloss) {
    const seg = 10;
    const rIn = wheelR + 0.045;
    const rOut = wheelR + 0.115;
    const sign = sideX >= 0 ? 1 : -1;
    const xInner = sideX - sign * archW;
    const xOuter = sideX + sign * 0.032;

    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI;
      const a1 = ((i + 1) / seg) * Math.PI;
      const y0 = wheelR + Math.sin(a0) * rIn,  z0 = hubZ + Math.cos(a0) * rIn;
      const y1 = wheelR + Math.sin(a1) * rIn,  z1 = hubZ + Math.cos(a1) * rIn;
      const oy0 = wheelR + Math.sin(a0) * rOut, oz0 = hubZ + Math.cos(a0) * rOut;
      const oy1 = wheelR + Math.sin(a1) * rOut, oz1 = hubZ + Math.cos(a1) * rOut;

      // Dunkle innere Radhaus-Schale (verhindert Durchsehen durch den Koerper!)
      vfVkQuadRef(out, [xInner, y0, z0], [sideX, y0, z0], [sideX, y1, z1], [xInner, y1, z1],
        [0, -Math.sin((a0 + a1) * 0.5), -Math.cos((a0 + a1) * 0.5)], [0.05, 0.05, 0.06], 0.08, 0.36, 0, 0);
      // Gefaste Radlauf-Verbreiterung (Kotfluegel-Lippe)
      vfVkQuadRef(out, [sideX, y0, z0], [xOuter, oy0, oz0], [xOuter, oy1, oz1], [sideX, y1, z1],
        [sign, Math.sin((a0 + a1) * 0.5) * 0.3, Math.cos((a0 + a1) * 0.5) * 0.3], flareCol, flareGloss, 0.88, flarePart, 0);
    }
  }

  // Front- & Heckdetails (Kuehlergrill, Scheinwerfer, DRL, Bremslichter, Blinker, Kennzeichen, Auspuff, Spiegel)
  function vfVkAddDetails(out, d) {
    const hl = d.lengthM * 0.5;
    const hw = d.widthM * 0.5;
    const darkTrim = [0.09, 0.09, 0.11];
    const chrome = [0.80, 0.82, 0.86];
    const headCol = [1.00, 0.96, 0.86];
    const tailCol = [0.94, 0.06, 0.04];
    const amberCol = [1.00, 0.54, 0.05];
    const plateCol = [0.92, 0.92, 0.90];
    const euBlue = [0.10, 0.28, 0.72];

    // 1. Front-Kuehlergrill (vertiefte dunkle Nische + horizontale Lamellen + Chromrahmen)
    const gY = d.grilleY, gH = d.grilleH, gW = d.grilleW, gZ = hl - 0.02;
    vfVkBevelBox(out, 0, gY, gZ, gW, gH, 0.07, 0.18, [0.05, 0.05, 0.06], 0.18, 0.45, 0, 0);
    const nSlats = d.grilleSlats || 3;
    for (let s = 0; s < nSlats; s++) {
      const sy = gY - gH * 0.32 + (s / Math.max(1, nSlats - 1)) * (gH * 0.64);
      vfVkBevelBox(out, 0, sy, gZ + 0.028, gW * 0.90, 0.018, 0.032, 0.2, d.chromeGrille ? chrome : [0.16, 0.17, 0.19], d.chromeGrille ? 0.88 : 0.32, 0.88, d.chromeGrille ? 7 : 0, 0);
    }
    if (d.chromeGrille) {
      vfVkBevelBox(out, 0, gY + gH * 0.50, gZ + 0.026, gW * 1.02, 0.022, 0.032, 0.2, chrome, 0.90, 0.95, 7, 0);
      vfVkBevelBox(out, 0, gY - gH * 0.50, gZ + 0.026, gW * 1.02, 0.022, 0.032, 0.2, chrome, 0.90, 0.95, 7, 0);
    }

    // Unterer Lufteinlass / Frontsplitter / Unterfahrschutz
    const spCol = d.skidPlates ? [0.68, 0.71, 0.75] : darkTrim;
    const spPart = d.skidPlates ? 7 : 0;
    vfVkBevelBox(out, 0, d.bumperY - d.bumperH * 0.45, hl - 0.04, d.widthM * 0.84, 0.075, 0.16, 0.22, spCol, d.skidPlates ? 0.72 : 0.22, 0.72, spPart, 0);

    // 2. Scheinwerfer (emissiv, partType = 4) + Frontblinker (partType = 6) + Nebelscheinwerfer
    const hX = hw * d.headXFrac;
    for (let side = -1; side <= 1; side += 2) {
      // Dunkle Scheinwerfer-Fassung
      vfVkBevelBox(out, side * hX, d.headY, hl - 0.055, d.headW + 0.04, d.headH + 0.035, 0.11, 0.22, [0.06, 0.06, 0.08], 0.55, 0.65, 0, 0);
      // Warmweisse LED-Linse (partType 4)
      vfVkBevelBox(out, side * hX, d.headY, hl - 0.022, d.headW, d.headH, 0.055, 0.25, headCol, 0.95, 1.0, 4, 0);
      // Blinker aussen am Scheinwerfer (partType 6)
      vfVkBevelBox(out, side * (hX + d.headW * 0.52), d.headY - d.headH * 0.08, hl - 0.05, 0.075, d.headH * 0.55, 0.075, 0.25, amberCol, 0.88, 1.0, 6, 0);
      // Untere DRL/Nebel-Leiste
      vfVkBevelBox(out, side * (hX * 0.94), d.bumperY + 0.01, hl - 0.015, d.headW * 0.56, 0.045, 0.04, 0.2, headCol, 0.92, 1.0, 4, 0);
    }

    // 3. Rueckleuchten / Bremslichter (partType = 5) + Heckblinker (partType = 6) + Heckdiffusor
    const tX = hw * d.tailXFrac;
    for (let side = -1; side <= 1; side += 2) {
      vfVkBevelBox(out, side * tX, d.tailY, -hl + 0.05, d.tailW + 0.035, d.tailH + 0.03, 0.10, 0.22, [0.10, 0.04, 0.04], 0.50, 0.72, 0, 0);
      vfVkBevelBox(out, side * tX, d.tailY, -hl + 0.018, d.tailW, d.tailH, 0.052, 0.24, tailCol, 0.95, 1.0, 5, 0);
      vfVkBevelBox(out, side * (tX + d.tailW * 0.44), d.tailY - d.tailH * 0.36, -hl + 0.028, 0.085, 0.042, 0.055, 0.22, amberCol, 0.88, 1.0, 6, 0);
    }
    if (d.tailLightBar) {
      vfVkBevelBox(out, 0, d.tailY, -hl + 0.020, tX * 1.9, 0.045, 0.042, 0.22, tailCol, 0.95, 1.0, 5, 0);
    }

    // Heckdiffusor & Auspuffendrohre
    vfVkBevelBox(out, 0, d.bumperY - 0.03, -hl + 0.06, d.widthM * 0.78, 0.14, 0.14, 0.2, spCol, d.skidPlates ? 0.72 : 0.20, 0.62, spPart, 0);
    if (d.diffuserFins) {
      for (let f = -1.5; f <= 1.5; f += 1) {
        vfVkBevelBox(out, f * 0.24, d.bumperY - 0.04, -hl + 0.03, 0.026, 0.12, 0.12, 0.15, [0.07, 0.07, 0.08], 0.25, 0.58, 0, 0);
      }
    }
    if (d.exhaustPairs > 0) {
      const exBase = hw * 0.56;
      for (let side = -1; side <= 1; side += 2) {
        for (let p = 0; p < d.exhaustPairs; p++) {
          const ex = side * (exBase - p * 0.11);
          vfVkBevelBox(out, ex, d.bumperY - 0.05, -hl + 0.02, 0.078, 0.064, 0.10, 0.35, chrome, 0.90, 0.85, 7, 0);
          vfVkBevelBox(out, ex, d.bumperY - 0.05, -hl + 0.004, 0.052, 0.042, 0.04, 0.35, [0.04, 0.04, 0.04], 0.12, 0.38, 0, 0);
        }
      }
    }

    // 4. Europaeische Kennzeichen (vorn & hinten, ohne echte Marken/Laendertexte)
    vfVkBevelBox(out, 0, d.plateFrontY, hl - 0.006, 0.50, 0.11, 0.024, 0.15, plateCol, 0.55, 0.96, 0, 0);
    vfVkBevelBox(out, 0.22, d.plateFrontY, hl - 0.002, 0.055, 0.106, 0.024, 0.12, euBlue, 0.55, 0.96, 0, 0);
    vfVkBevelBox(out, 0, d.plateRearY, -hl + 0.006, 0.50, 0.11, 0.024, 0.15, plateCol, 0.55, 0.96, 0, 0);
    vfVkBevelBox(out, -0.22, d.plateRearY, -hl + 0.002, 0.055, 0.106, 0.024, 0.12, euBlue, 0.55, 0.96, 0, 0);

    // 5. Aussenspiegel links & rechts auf Streben
    for (let side = -1; side <= 1; side += 2) {
      const mx = side * (hw + d.mirrorOut);
      if (d.coachMirrors) {
        // Ausladende Bus-Spiegelarme nach vorn
        vfVkBevelBox(out, side * (hw + 0.09), d.mirrorY + 0.12, d.mirrorZ + 0.14, 0.22, 0.036, 0.34, 0.2, darkTrim, 0.32, 0.85, 0, 0);
        vfVkBevelBox(out, side * (hw + 0.19), d.mirrorY - 0.04, d.mirrorZ + 0.28, 0.075, 0.34, 0.14, 0.24, darkTrim, 0.38, 0.90, 0, 0);
      } else {
        // Pkw-/Van-Spiegel auf Tuerstiel
        vfVkBevelBox(out, side * (hw - 0.02), d.mirrorY - 0.04, d.mirrorZ, 0.14, 0.04, 0.06, 0.2, darkTrim, 0.30, 0.82, 0, 0);
        vfVkBevelBox(out, mx, d.mirrorY, d.mirrorZ - 0.02, 0.16, d.mirrorH || 0.095, 0.11, 0.28, d.blackMirrors ? darkTrim : [1, 1, 1], d.blackMirrors ? 0.32 : 0.90, 0.95, d.blackMirrors ? 0 : 1, 0);
      }
    }

    // 6. Tuergriffe & Schweller-Leiste
    if (!d.noDoorHandles) {
      for (let side = -1; side <= 1; side += 2) {
        const hx = side * (hw - 0.01);
        vfVkBevelBox(out, hx, d.handleY, d.handleZF, 0.038, 0.034, 0.16, 0.25, d.chromeHandles ? chrome : [1, 1, 1], 0.85, 0.92, d.chromeHandles ? 7 : 1, 0);
        if (d.handleZR !== undefined) {
          vfVkBevelBox(out, hx, d.handleY, d.handleZR, 0.038, 0.034, 0.16, 0.25, d.chromeHandles ? chrome : [1, 1, 1], 0.85, 0.92, d.chromeHandles ? 7 : 1, 0);
        }
      }
    }

    // 7. Heckspoiler / Dachspoiler
    if (d.spoiler) {
      const sp = d.spoiler;
      vfVkBevelBox(out, 0, sp.y, sp.z, sp.w, sp.h, sp.d, 0.25, sp.dark ? darkTrim : [1, 1, 1], 0.90, 0.96, sp.dark ? 0 : 1, 0);
    }

    // 8. Dachreling (SUV) / Dachgepaecktraeger (Van) / Klima-Pods (Bus)
    if (d.roofRails) {
      const rr = d.roofRails;
      for (let side = -1; side <= 1; side += 2) {
        vfVkBevelBox(out, side * rr.x, rr.y + 0.045, rr.zMid, 0.042, 0.038, rr.len, 0.28, chrome, 0.84, 0.96, 7, 0);
        for (let k = -1; k <= 1; k++) {
          vfVkBevelBox(out, side * rr.x, rr.y + 0.015, rr.zMid + k * (rr.len * 0.44), 0.046, 0.055, 0.08, 0.2, darkTrim, 0.30, 0.82, 0, 0);
        }
      }
    }
    if (d.vanRack) {
      const vr = d.vanRack;
      vfVkBevelBox(out, 0, vr.y + 0.05, vr.zFront, vr.w, 0.10, 0.42, 0.32, [1, 1, 1], 0.85, 0.95, 1, 0);
      for (let k = 0; k < 3; k++) {
        const bz = vr.zRear + (k / 2) * (vr.zFront - 0.55 - vr.zRear);
        vfVkBevelBox(out, 0, vr.y + 0.06, bz, vr.w, 0.038, 0.055, 0.2, [0.58, 0.60, 0.64], 0.72, 0.92, 7, 0);
        vfVkBevelBox(out, -vr.w * 0.47, vr.y + 0.02, bz, 0.05, 0.06, 0.07, 0.2, darkTrim, 0.25, 0.82, 0, 0);
        vfVkBevelBox(out,  vr.w * 0.47, vr.y + 0.02, bz, 0.05, 0.06, 0.07, 0.2, darkTrim, 0.25, 0.82, 0, 0);
      }
    }
    if (d.busHvac) {
      const ac = d.busHvac;
      for (let k = 0; k < 2; k++) {
        const az = ac.z0 + k * ac.dz;
        vfVkBevelBox(out, 0, ac.y + 0.11, az, 1.56, 0.22, 1.85, 0.28, [0.90, 0.90, 0.88], 0.62, 0.95, 0, 0);
        // Seitliche Lueftungsgitter-Lamellen am Klimagerät
        vfVkBevelBox(out,  0.76, ac.y + 0.11, az, 0.06, 0.11, 1.42, 0.18, [0.16, 0.17, 0.19], 0.24, 0.68, 0, 0);
        vfVkBevelBox(out, -0.76, ac.y + 0.11, az, 0.06, 0.11, 1.42, 0.18, [0.16, 0.17, 0.19], 0.24, 0.68, 0, 0);
      }
      // Beleuchtete Linienanzeige ueber der Bus-Frontscheibe
      vfVkBevelBox(out, 0, ac.destY, hl - 0.11, 1.55, 0.18, 0.06, 0.2, [0.06, 0.06, 0.07], 0.55, 0.78, 0, 0);
      vfVkBevelBox(out, 0, ac.destY, hl - 0.08, 1.28, 0.09, 0.03, 0.15, [1.0, 0.72, 0.22], 0.90, 1.0, 4, 0);
    }
  }

  // Baut das komplette mehrschichtige 3D-Mesh fuer Fahrzeugklasse 0..5 (CPU-Daten, 100 % testbar ohne WebGL!)
  function vfVerkehrMeshBauen(kind) {
    const k = vfVkClamp(kind | 0, 0, VF_VERKEHR_KLASSEN.length - 1);
    if (vfVerkehrSt.meshCache[k]) return vfVerkehrSt.meshCache[k];

    const cls = VF_VERKEHR_KLASSEN[k];
    const L = cls.lengthM, W = cls.widthM, H = cls.heightM;
    const hl = L * 0.5, hw = W * 0.5;
    const wr = cls.wheelR;
    const wbH = cls.wheelbaseM * 0.5;
    const out = [];
    const white = [1, 1, 1];
    const glass = [0.07, 0.10, 0.14];
    const pillar = [0.08, 0.09, 0.11];
    const cladding = [0.15, 0.15, 0.17];

    if (k === 0) {
      // ---- 0: Euro Compact Hatchback (4.25 x 1.80 x 1.44 m) ----
      vfVkLoftBody(out, [
        { z: -hl,      wBot: hw*0.76, wLow: hw*0.86, wMid: hw*0.88, wTop: hw*0.80, yBot: 0.22, yLow: 0.42, yMid: 0.72, yBelt: 0.94, yTop: 0.97, crown: 0.02 },
        { z: -hl+0.28, wBot: hw*0.88, wLow: hw*0.97, wMid: hw*0.99, wTop: hw*0.91, yBot: 0.17, yLow: 0.36, yMid: 0.70, yBelt: 0.96, yTop: 0.98, crown: 0.025 },
        { z: -0.95,    wBot: hw*0.91, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.92, yBot: 0.15, yLow: 0.35, yMid: 0.68, yBelt: 0.94, yTop: 0.95, crown: 0.02 },
        { z:  0.80,    wBot: hw*0.91, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.91, yBot: 0.15, yLow: 0.34, yMid: 0.66, yBelt: 0.91, yTop: 0.92, crown: 0.025 },
        { z:  hl-0.55, wBot: hw*0.87, wLow: hw*0.96, wMid: hw*0.97, wTop: hw*0.87, yBot: 0.16, yLow: 0.33, yMid: 0.62, yBelt: 0.82, yTop: 0.85, crown: 0.03 },
        { z:  hl-0.14, wBot: hw*0.80, wLow: hw*0.89, wMid: hw*0.89, wTop: hw*0.79, yBot: 0.19, yLow: 0.34, yMid: 0.56, yBelt: 0.71, yTop: 0.74, crown: 0.02 },
        { z:  hl,      wBot: hw*0.72, wLow: hw*0.80, wMid: hw*0.80, wTop: hw*0.70, yBot: 0.23, yLow: 0.36, yMid: 0.54, yBelt: 0.65, yTop: 0.67, crown: 0.015 },
      ], white, null, 1, 0, 0.90);
      vfVkGreenhouse(out, {
        zRear: -hl + 0.26, zFront: 0.92, zRoofRear: -hl + 0.62, zRoofFront: 0.24,
        yBase: 0.91, yTop: H - 0.04, crown: 0.04,
        wBaseRear: hw * 0.84, wBaseFront: hw * 0.86, wTopRear: hw * 0.69, wTopFront: hw * 0.70,
        bPillars: [0.48], cThick: 0.18, chromeTrim: false, sharkFin: true,
      }, white, pillar, glass);
      vfVkAddDetails(out, {
        lengthM: L, widthM: W, grilleY: 0.54, grilleH: 0.20, grilleW: 0.78, grilleSlats: 3, chromeGrille: true,
        bumperY: 0.28, bumperH: 0.22, headXFrac: 0.72, headY: 0.68, headW: 0.34, headH: 0.13,
        tailXFrac: 0.72, tailY: 0.82, tailW: 0.36, tailH: 0.14, tailLightBar: false,
        diffuserFins: true, exhaustPairs: 1, plateFrontY: 0.38, plateRearY: 0.52,
        mirrorOut: 0.08, mirrorY: 0.99, mirrorZ: 0.56, handleY: 0.80, handleZF: 0.08, handleZR: -0.78,
        spoiler: { y: H - 0.05, z: -hl + 0.48, w: W * 0.72, h: 0.05, d: 0.22, dark: true },
      });
      const zF = wbH + 0.06, zR = -wbH + 0.06, trackX = hw - 0.10;
      for (let side = -1; side <= 1; side += 2) {
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zF, 0.26, white, 1, 0.90);
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zR, 0.26, white, 1, 0.90);
        vfVkAddWheel(out, side * trackX, wr, zF, 0.22, side, 5, false);
        vfVkAddWheel(out, side * trackX, wr, zR, 0.22, side, 5, false);
      }
    } else if (k === 1) {
      // ---- 1: Euro Touring Sedan (4.75 x 1.86 x 1.42 m) ----
      vfVkLoftBody(out, [
        { z: -hl,      wBot: hw*0.76, wLow: hw*0.86, wMid: hw*0.88, wTop: hw*0.81, yBot: 0.21, yLow: 0.40, yMid: 0.72, yBelt: 0.92, yTop: 0.95, crown: 0.02 },
        { z: -hl+0.36, wBot: hw*0.89, wLow: hw*0.97, wMid: hw*0.99, wTop: hw*0.91, yBot: 0.16, yLow: 0.35, yMid: 0.70, yBelt: 0.93, yTop: 0.96, crown: 0.025 },
        { z: -hl+0.88, wBot: hw*0.91, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.92, yBot: 0.14, yLow: 0.34, yMid: 0.68, yBelt: 0.92, yTop: 0.94, crown: 0.02 },
        { z:  0.88,    wBot: hw*0.91, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.91, yBot: 0.14, yLow: 0.33, yMid: 0.66, yBelt: 0.90, yTop: 0.92, crown: 0.028 },
        { z:  hl-0.64, wBot: hw*0.88, wLow: hw*0.96, wMid: hw*0.97, wTop: hw*0.88, yBot: 0.15, yLow: 0.32, yMid: 0.62, yBelt: 0.81, yTop: 0.84, crown: 0.032 },
        { z:  hl-0.16, wBot: hw*0.80, wLow: hw*0.89, wMid: hw*0.89, wTop: hw*0.79, yBot: 0.18, yLow: 0.33, yMid: 0.55, yBelt: 0.69, yTop: 0.72, crown: 0.02 },
        { z:  hl,      wBot: hw*0.72, wLow: hw*0.80, wMid: hw*0.80, wTop: hw*0.70, yBot: 0.22, yLow: 0.35, yMid: 0.52, yBelt: 0.63, yTop: 0.65, crown: 0.015 },
      ], white, null, 1, 0, 0.92);
      vfVkGreenhouse(out, {
        zRear: -hl + 0.84, zFront: 0.86, zRoofRear: -hl + 1.38, zRoofFront: 0.16,
        yBase: 0.90, yTop: H - 0.04, crown: 0.04,
        wBaseRear: hw * 0.85, wBaseFront: hw * 0.86, wTopRear: hw * 0.69, wTopFront: hw * 0.70,
        bPillars: [0.48], cThick: 0.17, chromeTrim: true, sharkFin: true,
      }, white, pillar, glass);
      vfVkAddDetails(out, {
        lengthM: L, widthM: W, grilleY: 0.50, grilleH: 0.22, grilleW: 0.88, grilleSlats: 4, chromeGrille: true,
        bumperY: 0.27, bumperH: 0.20, headXFrac: 0.73, headY: 0.65, headW: 0.38, headH: 0.11,
        tailXFrac: 0.73, tailY: 0.81, tailW: 0.42, tailH: 0.12, tailLightBar: true,
        diffuserFins: false, exhaustPairs: 1, plateFrontY: 0.36, plateRearY: 0.64,
        mirrorOut: 0.08, mirrorY: 0.98, mirrorZ: 0.54, handleY: 0.79, handleZF: 0.06, handleZR: -0.82,
        chromeHandles: true,
        spoiler: { y: 0.97, z: -hl + 0.16, w: W * 0.76, h: 0.032, d: 0.11, dark: false },
      });
      const zF = wbH + 0.05, zR = -wbH + 0.05, trackX = hw - 0.11;
      for (let side = -1; side <= 1; side += 2) {
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zF, 0.27, white, 1, 0.92);
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zR, 0.27, white, 1, 0.92);
        vfVkAddWheel(out, side * trackX, wr, zF, 0.24, side, 5, false);
        vfVkAddWheel(out, side * trackX, wr, zR, 0.24, side, 5, false);
      }
    } else if (k === 2) {
      // ---- 2: Sport Coupe (4.55 x 1.92 x 1.30 m) ----
      vfVkLoftBody(out, [
        { z: -hl,      wBot: hw*0.78, wLow: hw*0.89, wMid: hw*0.91, wTop: hw*0.84, yBot: 0.18, yLow: 0.38, yMid: 0.68, yBelt: 0.87, yTop: 0.90, crown: 0.02 },
        { z: -hl+0.34, wBot: hw*0.90, wLow: hw*0.99, wMid: hw*1.02, wTop: hw*0.93, yBot: 0.13, yLow: 0.33, yMid: 0.66, yBelt: 0.88, yTop: 0.91, crown: 0.025 },
        { z: -0.75,    wBot: hw*0.91, wLow: hw*0.98, wMid: hw*0.99, wTop: hw*0.90, yBot: 0.11, yLow: 0.31, yMid: 0.62, yBelt: 0.85, yTop: 0.87, crown: 0.02 },
        { z:  0.76,    wBot: hw*0.91, wLow: hw*0.99, wMid: hw*1.01, wTop: hw*0.91, yBot: 0.11, yLow: 0.30, yMid: 0.60, yBelt: 0.82, yTop: 0.85, crown: 0.03 },
        { z:  hl-0.68, wBot: hw*0.88, wLow: hw*0.97, wMid: hw*0.98, wTop: hw*0.88, yBot: 0.12, yLow: 0.28, yMid: 0.54, yBelt: 0.72, yTop: 0.75, crown: 0.035 },
        { z:  hl-0.16, wBot: hw*0.80, wLow: hw*0.89, wMid: hw*0.89, wTop: hw*0.79, yBot: 0.14, yLow: 0.28, yMid: 0.47, yBelt: 0.59, yTop: 0.62, crown: 0.02 },
        { z:  hl,      wBot: hw*0.71, wLow: hw*0.79, wMid: hw*0.79, wTop: hw*0.68, yBot: 0.16, yLow: 0.29, yMid: 0.44, yBelt: 0.53, yTop: 0.55, crown: 0.015 },
      ], white, null, 1, 0, 0.94);
      vfVkGreenhouse(out, {
        zRear: -hl + 0.62, zFront: 0.74, zRoofRear: -0.68, zRoofFront: 0.06,
        yBase: 0.83, yTop: H - 0.04, crown: 0.04,
        wBaseRear: hw * 0.82, wBaseFront: hw * 0.84, wTopRear: hw * 0.64, wTopFront: hw * 0.65,
        bPillars: [0.56], cThick: 0.20, chromeTrim: false, sharkFin: false,
      }, white, pillar, glass);
      vfVkAddDetails(out, {
        lengthM: L, widthM: W, grilleY: 0.36, grilleH: 0.18, grilleW: 0.98, grilleSlats: 3, chromeGrille: false,
        bumperY: 0.22, bumperH: 0.18, headXFrac: 0.73, headY: 0.57, headW: 0.38, headH: 0.10,
        tailXFrac: 0.73, tailY: 0.76, tailW: 0.44, tailH: 0.095, tailLightBar: true,
        diffuserFins: true, exhaustPairs: 2, plateFrontY: 0.30, plateRearY: 0.52,
        mirrorOut: 0.08, mirrorY: 0.91, mirrorZ: 0.46, handleY: 0.73, handleZF: -0.14,
        spoiler: { y: 0.93, z: -hl + 0.14, w: W * 0.80, h: 0.045, d: 0.16, dark: true },
      });
      const zF = wbH + 0.04, zR = -wbH + 0.04, trackX = hw - 0.12;
      for (let side = -1; side <= 1; side += 2) {
        vfVkAddWheelArch(out, side * (hw - 0.015), wr, zF, 0.29, white, 1, 0.94);
        vfVkAddWheelArch(out, side * (hw - 0.015), wr, zR, 0.29, white, 1, 0.94);
        vfVkAddWheel(out, side * trackX, wr, zF, 0.26, side, 5, true);
        vfVkAddWheel(out, side * trackX, wr, zR, 0.28, side, 5, true);
      }
    } else if (k === 3) {
      // ---- 3: Mediterranean Delivery Van (5.35 x 2.02 x 2.38 m) ----
      vfVkLoftBody(out, [
        { z: -hl,      wBot: hw*0.86, wLow: hw*0.95, wMid: hw*0.96, wTop: hw*0.92, yBot: 0.28, yLow: 0.52, yMid: 1.05, yBelt: 1.24, yTop: 1.26, crown: 0.015 },
        { z: -hl+0.22, wBot: hw*0.92, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.96, yBot: 0.24, yLow: 0.48, yMid: 1.05, yBelt: 1.26, yTop: 1.27, crown: 0.015 },
        { z:  1.25,    wBot: hw*0.92, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.96, yBot: 0.22, yLow: 0.48, yMid: 1.05, yBelt: 1.26, yTop: 1.27, crown: 0.02 },
        { z:  hl-0.75, wBot: hw*0.90, wLow: hw*0.98, wMid: hw*0.98, wTop: hw*0.93, yBot: 0.23, yLow: 0.48, yMid: 0.96, yBelt: 1.16, yTop: 1.19, crown: 0.025 },
        { z:  hl-0.16, wBot: hw*0.84, wLow: hw*0.92, wMid: hw*0.92, wTop: hw*0.86, yBot: 0.25, yLow: 0.48, yMid: 0.84, yBelt: 1.02, yTop: 1.05, crown: 0.02 },
        { z:  hl,      wBot: hw*0.76, wLow: hw*0.84, wMid: hw*0.84, wTop: hw*0.78, yBot: 0.28, yLow: 0.48, yMid: 0.78, yBelt: 0.94, yTop: 0.96, crown: 0.015 },
      ], white, null, 1, 0, 0.84);
      // Oberer Hochdach-Laderaum (verblecht) + verglaste Fahrerkabine vorn
      vfVkGreenhouse(out, {
        zRear: -hl + 0.08, zFront: hl - 0.62, zRoofRear: -hl + 0.20, zRoofFront: hl - 1.18,
        yBase: 1.24, yTop: H - 0.06, crown: 0.04,
        wBaseRear: hw * 0.95, wBaseFront: hw * 0.92, wTopRear: hw * 0.85, wTopFront: hw * 0.82,
        bPillars: [0.76], cThick: 0.20, sideGlass: false, rearGlass: false,
      }, white, pillar, glass);
      // Verglaste Fahrer- & Beifahrertuer-Fenster im vorderen Kabinendrittel
      for (let side = -1; side <= 1; side += 2) {
        vfVkBevelBox(out, side * (hw * 0.90), 1.66, hl - 1.38, 0.04, 0.56, 0.92, 0.16, glass, 0.98, 0.92, 3, 0);
        // Schwarze seitliche Scheuerleiste entlang der Flanke
        vfVkBevelBox(out, side * (hw * 0.99), 0.74, -0.35, 0.045, 0.14, L * 0.66, 0.2, cladding, 0.18, 0.78, 0, 0);
        // Vertikale Laderaum-Blechsicken
        vfVkBevelBox(out, side * (hw * 0.93), 1.66, -0.85, 0.03, 0.62, 2.45, 0.15, white, 0.80, 0.94, 1, 0);
      }
      // Heck-Fluegeltuer-Naht & kleine Heckfenster + Trittstufe
      vfVkBevelBox(out, 0, 1.35, -hl + 0.03, 0.025, 1.68, 0.04, 0.1, [0.12, 0.12, 0.14], 0.25, 0.65, 0, 0);
      vfVkBevelBox(out, 0, 0.34, -hl - 0.02, W * 0.76, 0.09, 0.14, 0.2, cladding, 0.18, 0.68, 0, 0);
      vfVkAddDetails(out, {
        lengthM: L, widthM: W, grilleY: 0.74, grilleH: 0.28, grilleW: 1.06, grilleSlats: 3, chromeGrille: false,
        bumperY: 0.38, bumperH: 0.28, headXFrac: 0.76, headY: 0.86, headW: 0.30, headH: 0.22,
        tailXFrac: 0.84, tailY: 1.06, tailW: 0.18, tailH: 0.56, tailLightBar: false,
        diffuserFins: false, exhaustPairs: 1, plateFrontY: 0.44, plateRearY: 0.66,
        mirrorOut: 0.14, mirrorY: 1.48, mirrorZ: hl - 1.10, mirrorH: 0.22, blackMirrors: true,
        handleY: 1.06, handleZF: hl - 1.56, handleZR: 0.25,
        vanRack: { y: H - 0.05, w: W * 0.78, zFront: hl - 1.30, zRear: -hl + 0.55 },
      });
      const zF = wbH + 0.18, zR = -wbH + 0.18, trackX = hw - 0.12;
      for (let side = -1; side <= 1; side += 2) {
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zF, 0.30, cladding, 0, 0.18);
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zR, 0.30, cladding, 0, 0.18);
        vfVkAddWheel(out, side * trackX, wr, zF, 0.25, side, 6, false);
        vfVkAddWheel(out, side * trackX, wr, zR, 0.25, side, 6, false);
      }
    } else if (k === 4) {
      // ---- 4: Riviera City/Tour Bus (10.20 x 2.48 x 3.05 m) ----
      const busAccent = [1, 1, 1]; // partType = 2 nutzt uAccent (Riviera-Blau)
      vfVkLoftBody(out, [
        { z: -hl,      wBot: hw*0.88, wLow: hw*0.97, wMid: hw*0.98, wTop: hw*0.96, yBot: 0.36, yLow: 0.68, yMid: 1.24, yBelt: 1.42, yTop: 1.44, crown: 0.015 },
        { z: -hl+0.26, wBot: hw*0.94, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.98, yBot: 0.30, yLow: 0.64, yMid: 1.24, yBelt: 1.44, yTop: 1.45, crown: 0.015 },
        { z:  hl-0.36, wBot: hw*0.94, wLow: hw*0.99, wMid: hw*1.00, wTop: hw*0.98, yBot: 0.30, yLow: 0.64, yMid: 1.24, yBelt: 1.44, yTop: 1.45, crown: 0.015 },
        { z:  hl-0.12, wBot: hw*0.88, wLow: hw*0.95, wMid: hw*0.96, wTop: hw*0.93, yBot: 0.34, yLow: 0.64, yMid: 1.18, yBelt: 1.38, yTop: 1.40, crown: 0.015 },
        { z:  hl,      wBot: hw*0.82, wLow: hw*0.89, wMid: hw*0.90, wTop: hw*0.87, yBot: 0.38, yLow: 0.66, yMid: 1.14, yBelt: 1.32, yTop: 1.34, crown: 0.012 },
      ], white, busAccent, 1, 0, 0.86);
      // Durchgehendes Panoramafensterband mit 6 dunklen Struktur-Pfosten
      vfVkGreenhouse(out, {
        zRear: -hl + 0.10, zFront: hl - 0.10, zRoofRear: -hl + 0.24, zRoofFront: hl - 0.34,
        yBase: 1.40, yTop: H - 0.24, crown: 0.045,
        wBaseRear: hw * 0.97, wBaseFront: hw * 0.95, wTopRear: hw * 0.91, wTopFront: hw * 0.89,
        bPillars: [0.16, 0.32, 0.48, 0.64, 0.80, 0.90], bThick: 0.10, cThick: 0.26,
        chromeTrim: true, rearGlass: false,
      }, white, pillar, glass);
      // Motor-Lueftungsgitter am Bus-Heck + verglaste Einstiegstuer rechts vorn
      for (let g = 0; g < 4; g++) {
        vfVkBevelBox(out, 0, 0.82 + g * 0.12, -hl + 0.03, 1.42, 0.04, 0.04, 0.15, [0.12, 0.13, 0.15], 0.25, 0.62, 0, 0);
      }
      vfVkBevelBox(out, -hw + 0.01, 1.24, hl - 1.15, 0.04, 1.72, 0.96, 0.12, glass, 0.96, 0.90, 3, 0);
      vfVkAddDetails(out, {
        lengthM: L, widthM: W, grilleY: 0.72, grilleH: 0.22, grilleW: 1.38, grilleSlats: 3, chromeGrille: true,
        bumperY: 0.44, bumperH: 0.26, headXFrac: 0.78, headY: 0.82, headW: 0.38, headH: 0.16,
        tailXFrac: 0.84, tailY: 1.14, tailW: 0.20, tailH: 0.54, tailLightBar: false,
        diffuserFins: false, exhaustPairs: 0, plateFrontY: 0.48, plateRearY: 0.56,
        coachMirrors: true, mirrorOut: 0.18, mirrorY: 1.88, mirrorZ: hl - 0.18,
        noDoorHandles: true,
        busHvac: { y: H - 0.22, z0: -1.65, dz: 3.25, destY: H - 0.42 },
      });
      const zF = wbH + 0.25, zR = -wbH + 0.25, trackX = hw - 0.16;
      for (let side = -1; side <= 1; side += 2) {
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zF, 0.38, cladding, 0, 0.20);
        vfVkAddWheelArch(out, side * (hw - 0.02), wr, zR, 0.38, cladding, 0, 0.20);
        vfVkAddWheel(out, side * trackX, wr, zF, 0.31, side, 6, false);
        vfVkAddWheel(out, side * trackX, wr, zR, 0.34, side, 6, false);
      }
    } else {
      // ---- 5: Alpine 4x4 / SUV (4.65 x 1.94 x 1.72 m) ----
      vfVkLoftBody(out, [
        { z: -hl,      wBot: hw*0.79, wLow: hw*0.88, wMid: hw*0.91, wTop: hw*0.85, yBot: 0.32, yLow: 0.54, yMid: 0.88, yBelt: 1.12, yTop: 1.14, crown: 0.02 },
        { z: -hl+0.26, wBot: hw*0.90, wLow: hw*0.98, wMid: hw*1.00, wTop: hw*0.94, yBot: 0.26, yLow: 0.48, yMid: 0.86, yBelt: 1.13, yTop: 1.15, crown: 0.025 },
        { z:  0.84,    wBot: hw*0.90, wLow: hw*0.98, wMid: hw*1.00, wTop: hw*0.94, yBot: 0.24, yLow: 0.46, yMid: 0.84, yBelt: 1.11, yTop: 1.13, crown: 0.028 },
        { z:  hl-0.60, wBot: hw*0.88, wLow: hw*0.96, wMid: hw*0.97, wTop: hw*0.90, yBot: 0.26, yLow: 0.46, yMid: 0.80, yBelt: 1.04, yTop: 1.07, crown: 0.03 },
        { z:  hl-0.14, wBot: hw*0.81, wLow: hw*0.90, wMid: hw*0.90, wTop: hw*0.82, yBot: 0.29, yLow: 0.48, yMid: 0.74, yBelt: 0.94, yTop: 0.96, crown: 0.02 },
        { z:  hl,      wBot: hw*0.74, wLow: hw*0.82, wMid: hw*0.82, wTop: hw*0.74, yBot: 0.33, yLow: 0.50, yMid: 0.70, yBelt: 0.86, yTop: 0.88, crown: 0.015 },
      ], white, null, 1, 0, 0.88);
      vfVkGreenhouse(out, {
        zRear: -hl + 0.24, zFront: 0.88, zRoofRear: -hl + 0.52, zRoofFront: 0.26,
        yBase: 1.10, yTop: H - 0.09, crown: 0.04,
        wBaseRear: hw * 0.88, wBaseFront: hw * 0.88, wTopRear: hw * 0.74, wTopFront: hw * 0.74,
        bPillars: [0.36, 0.66], cThick: 0.16, chromeTrim: false, sharkFin: true,
      }, white, pillar, glass);
      vfVkAddDetails(out, {
        lengthM: L, widthM: W, grilleY: 0.74, grilleH: 0.28, grilleW: 0.94, grilleSlats: 4, chromeGrille: true,
        bumperY: 0.40, bumperH: 0.26, skidPlates: true, headXFrac: 0.73, headY: 0.88, headW: 0.36, headH: 0.14,
        tailXFrac: 0.74, tailY: 1.00, tailW: 0.38, tailH: 0.16, tailLightBar: false,
        diffuserFins: false, exhaustPairs: 1, plateFrontY: 0.48, plateRearY: 0.72,
        mirrorOut: 0.10, mirrorY: 1.18, mirrorZ: 0.56, mirrorH: 0.12,
        handleY: 0.96, handleZF: 0.10, handleZR: -0.78,
        spoiler: { y: H - 0.10, z: -hl + 0.40, w: W * 0.76, h: 0.055, d: 0.20, dark: true },
        roofRails: { x: hw * 0.66, y: H - 0.09, zMid: -0.45, len: 2.05 },
      });
      const zF = wbH + 0.06, zR = -wbH + 0.06, trackX = hw - 0.13;
      for (let side = -1; side <= 1; side += 2) {
        vfVkAddWheelArch(out, side * (hw - 0.015), wr, zF, 0.32, cladding, 0, 0.16);
        vfVkAddWheelArch(out, side * (hw - 0.015), wr, zR, 0.32, cladding, 0, 0.16);
        vfVkAddWheel(out, side * trackX, wr, zF, 0.27, side, 6, false);
        vfVkAddWheel(out, side * trackX, wr, zR, 0.27, side, 6, false);
      }
    }

    // Winkelgewichtetes Normalen-Glaetten fuer Karosserie-Lack & Glas (bewahrt harte Kanten > 53 Grad, seidiger Klarlack!)
    const nVerts = (out.length / VF_VERKEHR_STRIDE) | 0;
    const buckets = new Map();
    for (let vi = 0; vi < nVerts; vi++) {
      const o = vi * VF_VERKEHR_STRIDE;
      const part = out[o + 11] | 0;
      const gloss = out[o + 9];
      if (part !== 1 && part !== 2 && !(part === 0 && gloss > 0.45)) continue;
      const key = ((Math.round(out[o] * 160) & 0xFFFF) + ',' + (Math.round(out[o + 1] * 160) & 0xFFFF) + ',' + (Math.round(out[o + 2] * 160) & 0xFFFF) + ',' + part);
      let b = buckets.get(key);
      if (!b) { b = []; buckets.set(key, b); }
      b.push(vi);
    }
    const origN = new Float32Array(nVerts * 3);
    for (let vi = 0; vi < nVerts; vi++) {
      const o = vi * VF_VERKEHR_STRIDE;
      origN[vi * 3] = out[o + 3];
      origN[vi * 3 + 1] = out[o + 4];
      origN[vi * 3 + 2] = out[o + 5];
    }
    buckets.forEach((list) => {
      if (list.length < 2) return;
      for (let a = 0; a < list.length; a++) {
        const va = list[a];
        const ax = origN[va * 3], ay = origN[va * 3 + 1], az = origN[va * 3 + 2];
        let sx = ax, sy = ay, sz = az;
        for (let b = 0; b < list.length; b++) {
          if (a === b) continue;
          const vb = list[b];
          const bx = origN[vb * 3], by = origN[vb * 3 + 1], bz = origN[vb * 3 + 2];
          if (ax * bx + ay * by + az * bz > 0.60) {
            sx += bx; sy += by; sz += bz;
          }
        }
        const sl = Math.hypot(sx, sy, sz) || 1;
        const oa = va * VF_VERKEHR_STRIDE;
        out[oa + 3] = sx / sl;
        out[oa + 4] = sy / sl;
        out[oa + 5] = sz / sl;
      }
    });

    // Vertex-Deduplizierung in Uint16Array-IBO (~50 % weniger VBO-RAM!)
    const rawVertCount = (out.length / VF_VERKEHR_STRIDE) | 0;
    const triCount = (rawVertCount / 3) | 0;
    const idxList = new Uint16Array(rawVertCount);
    const uniqVerts = [];
    const vMap = new Map();
    let uniqCount = 0;
    let canIndex = true;
    for (let vi = 0; vi < rawVertCount; vi++) {
      const o = vi * VF_VERKEHR_STRIDE;
      const key =
        Math.round(out[o] * 1000) + '|' + Math.round(out[o + 1] * 1000) + '|' + Math.round(out[o + 2] * 1000) + '|'
        + Math.round(out[o + 3] * 500) + '|' + Math.round(out[o + 4] * 500) + '|' + Math.round(out[o + 5] * 500) + '|'
        + Math.round(out[o + 6] * 255) + '|' + Math.round(out[o + 7] * 255) + '|' + Math.round(out[o + 8] * 255) + '|'
        + Math.round(out[o + 9] * 100) + '|' + Math.round(out[o + 10] * 100) + '|' + (out[o + 11] | 0) + '|' + Math.round(out[o + 12] * 1000);
      let id = vMap.get(key);
      if (id === undefined) {
        if (uniqCount >= 65535) { canIndex = false; break; }
        id = uniqCount++;
        vMap.set(key, id);
        for (let f = 0; f < VF_VERKEHR_STRIDE; f++) uniqVerts.push(out[o + f]);
      }
      idxList[vi] = id;
    }

    const verts = canIndex ? new Float32Array(uniqVerts) : new Float32Array(out);
    const indices = canIndex ? idxList : null;
    const vertCount = (verts.length / VF_VERKEHR_STRIDE) | 0;
    const indexCount = indices ? indices.length : vertCount;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < verts.length; i += VF_VERKEHR_STRIDE) {
      const x = verts[i], y = verts[i + 1], z = verts[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }

    const mesh = {
      kind: k,
      id: cls.id,
      name: cls.name,
      lengthM: L,
      widthM: W,
      heightM: H,
      wheelR: wr,
      verts,
      indices,
      vertCount,
      indexCount,
      triCount,
      stride: VF_VERKEHR_STRIDE,
      bounds: [minX, minY, minZ, maxX, maxY, maxZ],
    };
    vfVerkehrSt.meshCache[k] = mesh;
    return mesh;
  }

  // =========================================================================
  // HIGH-FPS WEBGL 2 / WEBGL 1 RENDERER (ULTRA U3 HDR + PBR CLEARCOAT + SCHATTEN)
  // =========================================================================
  function vfVkU3Aktiv(gl) {
    return !!(typeof VF !== 'undefined' && VF && VF.u3
      && !(gl && gl.__mvCompile)
      && typeof vfU3Glsl === 'function'
      && typeof vfU3LichtSetzen === 'function'
      && typeof VF_ROH !== 'undefined');
  }

  function vfVkCollectUniforms(gl, p, list) {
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
    if (list) {
      for (let i = 0; i < list.length; i++) {
        if (u[list[i]] === undefined) u[list[i]] = gl.getUniformLocation(p, list[i]);
      }
    }
    return u;
  }

  function vfVkCompileShader(gl, typ, src) {
    if (typeof vfShader === 'function') return vfShader(gl, typ, src);
    const s = gl.createShader(typ);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'Verkehr-Shader');
    return s;
  }

  function vfVkInstExt(gl) {
    if (!gl) return null;
    if (typeof gl.drawElementsInstanced === 'function' && typeof gl.vertexAttribDivisor === 'function') {
      return {
        divisor: (loc, d) => gl.vertexAttribDivisor(loc, d),
        draw: (mode, cnt, typ, off, n) => gl.drawElementsInstanced(mode, cnt, typ, off, n),
      };
    }
    if (typeof gl.getExtension === 'function') {
      const e = gl.getExtension('ANGLE_instanced_arrays');
      if (e && typeof e.drawElementsInstancedANGLE === 'function' && typeof e.vertexAttribDivisorANGLE === 'function') {
        return {
          divisor: (loc, d) => e.vertexAttribDivisorANGLE(loc, d),
          draw: (mode, cnt, typ, off, n) => e.drawElementsInstancedANGLE(mode, cnt, typ, off, n),
        };
      }
    }
    return null;
  }

  function vfVkCarProgBauen(gl, instanced) {
    const useU3 = vfVkU3Aktiv(gl);
    const p = gl.createProgram();

    // Einheitlicher Vertex-Shader (dreht alle 4 Raeder in-place; wendet Paint/Accent direkt im VS an -> <= 7 Varyings!)
    const vs = instanced
      ? ('precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec4 mt;'
        + 'attribute vec4 iM0; attribute vec4 iM1; attribute vec4 iM2; attribute vec4 iPos; attribute vec4 iPaint; attribute vec4 iAcc;'
        + 'uniform mat4 m; uniform float uNight;'
        + (useU3 ? '' : 'uniform vec3 aug; uniform vec3 uSunDir;')
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vMt; varying vec4 vState;'
        + (useU3 ? '' : 'varying vec4 vView; varying float vsd;')
        + 'void main(){'
        + ' vec3 lp = p; vec3 ln = n;'
        + ' if (abs(mt.w) > 0.001) {'
        + '  float cw = iM0.w; float sw = iM1.w; float wr = iM2.w;'
        + '  float ly = lp.y - wr; float lz = lp.z - mt.w;'
        + '  lp.y = wr   + ly * cw - lz * sw;'
        + '  lp.z = mt.w + ly * sw + lz * cw;'
        + '  float ny = ln.y * cw - ln.z * sw;'
        + '  float nz = ln.y * sw + ln.z * cw;'
        + '  ln.y = ny; ln.z = nz;'
        + ' }'
        + ' vec3 wp = iM0.xyz * lp.x + iM1.xyz * lp.y + iM2.xyz * lp.z + iPos.xyz;'
        + ' gl_Position = m * vec4(wp, 1.0);'
        + ' vP = wp;'
        + ' vN = normalize(iM0.xyz * ln.x + iM1.xyz * ln.y + iM2.xyz * ln.z);'
        + ' vec3 colOut = c;'
        + ' if (mt.z > 0.5 && mt.z < 1.5) colOut = c * iPaint.rgb;'
        + ' else if (mt.z >= 1.5 && mt.z < 2.5) colOut = c * iAcc.rgb;'
        + ' float inTun = step(1.5, iPaint.a);'
        + ' float brk = clamp(iPaint.a - inTun * 2.0, 0.0, 1.0);'
        + ' float effNight = max(uNight, inTun * 0.95);'
        + ' float bCode = iAcc.a;'
        + ' float blinkOn = (bCode > 1.5) ? 1.0 : (((bCode > 0.5 && lp.x > 0.0) || (bCode < -0.5 && lp.x < 0.0)) ? 1.0 : 0.0);'
        + ' vC = colOut; vMt = mt; vState = vec4(brk, blinkOn, effNight, iPos.w);'
        + (useU3 ? ''
          : ' vView = vec4(aug - wp, gl_Position.w);'
          + ' vec2 dd = wp.xz - aug.xz; vec2 sH = normalize(uSunDir.xz + vec2(0.0001));'
          + ' vsd = max(dot(dd, sH), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);')
        + '}')
      : ('precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec4 mt;'
        + 'uniform mat4 m; uniform mat4 uModel; uniform vec4 uWheel; uniform vec3 uPaint; uniform vec3 uAccent; uniform vec4 uState;'
        + (useU3 ? '' : 'uniform vec3 aug; uniform vec3 uSunDir;')
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vMt; varying vec4 vState;'
        + (useU3 ? '' : 'varying vec4 vView; varying float vsd;')
        + 'void main(){'
        + ' vec3 lp = p; vec3 ln = n;'
        + ' if (abs(mt.w) > 0.001) {'
        + '  float ly = lp.y - uWheel.z; float lz = lp.z - mt.w;'
        + '  lp.y = uWheel.z + ly * uWheel.x - lz * uWheel.y;'
        + '  lp.z = mt.w     + ly * uWheel.y + lz * uWheel.x;'
        + '  float ny = ln.y * uWheel.x - ln.z * uWheel.y;'
        + '  float nz = ln.y * uWheel.y + ln.z * uWheel.x;'
        + '  ln.y = ny; ln.z = nz;'
        + ' }'
        + ' vec4 wp = uModel * vec4(lp, 1.0);'
        + ' gl_Position = m * wp;'
        + ' vP = wp.xyz;'
        + ' vN = normalize(mat3(uModel) * ln);'
        + ' vec3 colOut = c;'
        + ' if (mt.z > 0.5 && mt.z < 1.5) colOut = c * uPaint;'
        + ' else if (mt.z >= 1.5 && mt.z < 2.5) colOut = c * uAccent;'
        + ' float inTun = step(1.5, uState.x);'
        + ' float brk = clamp(uState.x - inTun * 2.0, 0.0, 1.0);'
        + ' float effNight = max(uState.z, inTun * 0.95);'
        + ' float bCode = uState.y;'
        + ' float blinkOn = (bCode > 1.5) ? 1.0 : (((bCode > 0.5 && lp.x > 0.0) || (bCode < -0.5 && lp.x < 0.0)) ? 1.0 : 0.0);'
        + ' vC = colOut; vMt = mt; vState = vec4(brk, blinkOn, effNight, uState.w);'
        + (useU3 ? ''
          : ' vView = vec4(aug - wp.xyz, gl_Position.w);'
          + ' vec2 dd = wp.xz - aug.xz; vec2 sH = normalize(uSunDir.xz + vec2(0.0001));'
          + ' vsd = max(dot(dd, sH), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);')
        + '}');

    // WebGL-1 & WebGL-2 kompatibles 4x4 Bayer-Dither fuer sauberes 430..480-m-Fade ohne Sortierfehler
    const bayerGlsl = 'float vkBayer4(vec2 q){'
      + ' vec2 f = mod(floor(q), 4.0);'
      + ' float a = mod(f.x, 2.0) * 2.0 + mod(f.y, 2.0);'
      + ' float b = floor(f.x * 0.5) * 2.0 + floor(f.y * 0.5);'
      + ' float i0 = (a < 0.5) ? 0.0 : (a < 1.5) ? 2.0 : (a < 2.5) ? 3.0 : 1.0;'
      + ' float i1 = (b < 0.5) ? 0.0 : (b < 1.5) ? 2.0 : (b < 2.5) ? 3.0 : 1.0;'
      + ' return (i0 * 4.0 + i1 + 0.5) * 0.0625; }';

    let fs;
    if (useU3) {
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Fern = typeof vfU3FernSchattenGlsl === 'function' ? vfU3FernSchattenGlsl(gl) : 'float fernSchatten(vec3 p, vec3 N){ return 0.0; }';
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const u3Glanz = (typeof VF_U3_GLANZ_GLSL === 'string' && VF_U3_GLANZ_GLSL.length > 0)
        ? VF_U3_GLANZ_GLSL
        : 'float ggx(float nh, float r){ float a = r*r; float d = nh*nh*(a-1.0)+1.0; return a/(3.14159*d*d+0.0001); }'
          + 'float sicht(float nl, float nv, float r){ float k = (r+1.0)*(r+1.0)*0.125; return 1.0/((nl*(1.0-k)+k)*(nv*(1.0-k)+k)*4.0+0.0001); }'
          + 'float fres(float f0, float nv, float r){ return f0 + (max(1.0-r, f0) - f0) * pow(1.0 - clamp(nv, 0.0, 1.0), 5.0); }';
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();

      fs = (lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '')
        + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vMt; varying vec4 vState;'
        + 'uniform vec3 auge; uniform samplerCube umwU; uniform float umwAn; uniform float umwHdr;'
        + vfU3Glsl(gl) + u3Karte + u3Fern + u3Glanz + bayerGlsl
        + 'vec3 vkLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'vec3 vkEnv(vec3 rf, float ra){'
        + ' vec3 fb = mix(horF * 0.95, himF * 1.35, clamp(rf.y * 1.65 + 0.12, 0.0, 1.0));'
        + ' if (umwAn < 0.5) return fb;'
        + ' float lv = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(max(ra * ra * 280.0, 1.0)), 0.0, 6.0);'
        + ' vec3 raw = ' + (lod ? 'textureCubeLodEXT(umwU, rf, lv).rgb' : 'textureCube(umwU, rf, lv).rgb') + ';'
        + ' vec3 c = umwHdr > 0.5 ? raw : vonBild(raw);'
        + ' return mix(fb, c, 0.82); }'
        + 'void main(){'
        + ' float fade = vState.w; if (fade < 0.995 && vkBayer4(gl_FragCoord.xy) > fade) discard;'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' float gloss = clamp(vMt.x, 0.0, 1.0); float ao = clamp(vMt.y, 0.32, 1.0); float pt = vMt.z;'
        + ' float brake = vState.x; float haz = vState.y; float night = vState.z;'
        + ' vec3 al = vkLin(clamp(vC, 0.0, 1.0));'
        + ' float isPaint = step(0.5, pt) * step(pt, 2.5);'
        + ' float isGlass = step(2.5, pt) * step(pt, 3.5);'
        + ' float isMetal = step(6.5, pt);'
        + ' float ra = clamp(mix(0.84 - gloss * 0.68, 0.06, isGlass), 0.06, 0.88);'
        + ' if (isPaint > 0.5) ra = 0.14;'
        + ' if (isMetal > 0.5) ra = 0.18;'
        + ' float f0 = mix(0.04, 0.095, isGlass);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' if (so > 0.001 && w < 220.0) so *= 1.0 - fernSchatten(vP, N) * 0.82;'
        + ' float nl = max(dot(N, SONNE), 0.0), nv = max(dot(N, V), 0.03);'
        + ' float ob = 0.5 + 0.5 * N.y;'
        + ' vec3 diffCol = al * (1.0 - 0.82 * isMetal) * (1.0 - 0.65 * isGlass);'
        + ' vec3 di = diffCol * ao * (sonF * (nl * so) + himF * ((0.40 + 0.60 * ob) * k.g) + vec3(0.045, 0.042, 0.036) * (1.0 - ob));'
        + ' float F = fres(f0, nv, ra);'
        + ' vec3 Q = reflect(-V, N);'
        + ' vec3 skyR = vkEnv(Q, ra);'
        + ' vec3 reflTint = mix(vec3(1.0), al * 0.75 + vec3(0.25), isMetal);'
        + ' vec3 sp = skyR * reflTint * (F * (1.0 + isGlass * 1.45 + isPaint * 0.78) * k.g * ao * (1.0 - 0.30 * ra));'
        + ' if (nl * so > 0.001) {'
        + '  vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + '  sp += sonF * reflTint * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(nl, nv, ra), 42.0) * fres(mix(f0, 0.68, isMetal), max(dot(H, V), 0.0), 0.0));'
        + '  if (isPaint > 0.5) sp += sonF * (0.68 * nl * so * pow(nh, 128.0) * fres(0.045, nv, 0.04));'
        + ' }'
        + ' vec3 em = vec3(0.0);'
        + ' if (pt >= 3.5 && pt < 4.5) em = vec3(1.0, 0.92, 0.76) * (0.45 + 3.4 * night);'
        + ' else if (pt >= 4.5 && pt < 5.5) em = vec3(1.0, 0.04, 0.02) * (0.14 + 1.15 * night + 3.8 * brake);'
        + ' else if (pt >= 5.5 && pt < 6.5) em = vec3(1.0, 0.42, 0.02) * (3.6 * haz);'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F * 0.65) + sp + em, -V, w)), 1.0); }';
    } else {
      const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)';
      const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
      fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vMt; varying vec4 vState; varying vec4 vView; varying float vsd;'
        + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
        + bayerGlsl
        + 'void main(){'
        + ' float fade = vState.w; if (fade < 0.995 && vkBayer4(gl_FragCoord.xy) > fade) discard;'
        + ' vec3 N = normalize(vN); vec3 V = normalize(vView.xyz); vec3 L = normalize(uSunDir); vec3 H = normalize(L + V);'
        + ' float gloss = clamp(vMt.x, 0.0, 1.0); float ao = clamp(vMt.y, 0.32, 1.0); float pt = vMt.z;'
        + ' float brake = vState.x; float haz = vState.y; float night = vState.z;'
        + ' vec3 baseC = vC;'
        + ' float isPaint = step(0.5, pt) * step(pt, 2.5);'
        + ' float isGlass = step(2.5, pt) * step(pt, 3.5);'
        + ' float isMetal = step(6.5, pt);'
        + ' float ndl = max(dot(N, L), 0.0); float nv = max(dot(N, V), 0.02);'
        + ' vec3 skyAmb = mix(nebel, vec3(0.72, 0.85, 1.0), 0.55);'
        + ' vec3 hemi = mix(vec3(0.24, 0.22, 0.20), skyAmb * 0.95, 0.5 + 0.5 * N.y);'
        + ' vec3 col = baseC * ao * (1.0 - 0.55 * isGlass) * (hemi * 0.52 + sonne * (ndl * 0.88));'
        + ' float spPow = mix(12.0 + gloss * gloss * 72.0, 96.0, max(isPaint, isGlass));'
        + ' float spStr = mix(0.06 + gloss * 0.52, 0.88, max(isGlass, isMetal));'
        + ' col += mix(sonne, baseC * 0.4 + sonne * 0.6, isMetal) * (pow(max(dot(N, H), 0.0), spPow) * spStr * (0.25 + 0.75 * ndl));'
        + ' float fres = pow(1.0 - nv, 4.0);'
        + ' col += skyAmb * (fres * (0.05 + gloss * 0.42 + isGlass * 0.48 + isPaint * 0.18) * ao);'
        + ' if (pt >= 3.5 && pt < 4.5) col += vec3(1.0, 0.95, 0.82) * (0.38 + 1.85 * night);'
        + ' else if (pt >= 4.5 && pt < 5.5) col += vec3(1.0, 0.08, 0.05) * (0.14 + 0.75 * night + 2.1 * brake);'
        + ' else if (pt >= 5.5 && pt < 6.5) col += vec3(1.0, 0.52, 0.05) * (2.2 * haz);'
        + ' float f = ' + nebelExprV + ';'
        + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';
    }

    const vsObj = vfVkCompileShader(gl, gl.VERTEX_SHADER, vs);
    const fsObj = vfVkCompileShader(gl, gl.FRAGMENT_SHADER, fs);
    try {
      gl.attachShader(p, vsObj);
      gl.attachShader(p, fsObj);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Verkehr-Car-Shader');
    } finally {
      if (vsObj) gl.deleteShader(vsObj);
      if (fsObj) gl.deleteShader(fsObj);
    }
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);

    const u = vfVkCollectUniforms(gl, p, [
      'm', 'uModel', 'uWheel', 'uPaint', 'uAccent', 'uState', 'uNight', 'auge', 'aug',
      'nebel', 'dunst', 'sonne', 'uSunDir', 'sbTx', 'sbB', 'sbF', 'sbAn',
      'umwU', 'umwAn', 'umwHdr', 'sch2', 'schM2', 'schatt2', 'schK2',
      'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
    ]);
    return {
      p, u, u3: useU3, instanced: !!instanced,
      u3S: useU3 && typeof vfU3Stufe === 'function' ? vfU3Stufe() : 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      amt: gl.getAttribLocation(p, 'mt'),
      aiM0: instanced ? gl.getAttribLocation(p, 'iM0') : -1,
      aiM1: instanced ? gl.getAttribLocation(p, 'iM1') : -1,
      aiM2: instanced ? gl.getAttribLocation(p, 'iM2') : -1,
      aiPos: instanced ? gl.getAttribLocation(p, 'iPos') : -1,
      aiPaint: instanced ? gl.getAttribLocation(p, 'iPaint') : -1,
      aiAcc: instanced ? gl.getAttribLocation(p, 'iAcc') : -1,
      pv: new Float32Array(16),
      model: new Float32Array(16),
    };
  }

  // Weicher Bodenschatten-Shader (1 Batched-Drawcall fuer alle sichtbaren Fahrzeuge!)
  function vfVkShadowProgBauen(gl) {
    const p = gl.createProgram();
    const vs = 'precision highp float;'
      + 'attribute vec3 p; attribute vec3 uvf; uniform mat4 m; varying vec3 vUvf;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vUvf = uvf; }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vUvf; uniform float uNight;'
      + 'void main(){'
      + ' vec2 q = abs(vUvf.xy);'
      + ' float d = length(max(q - vec2(0.46, 0.56), 0.0));'
      + ' float soft = 1.0 - smoothstep(0.0, 0.48, d);'
      + ' float core = 1.0 - smoothstep(0.18, 0.92, length(q));'
      + ' float a = (soft * 0.58 + core * 0.36) * mix(0.68, 0.30, uNight) * vUvf.z;'
      + ' if (a < 0.01) discard;'
      + ' gl_FragColor = vec4(0.0, 0.0, 0.0, a); }';
    const vsObj = vfVkCompileShader(gl, gl.VERTEX_SHADER, vs);
    const fsObj = vfVkCompileShader(gl, gl.FRAGMENT_SHADER, fs);
    try {
      gl.attachShader(p, vsObj);
      gl.attachShader(p, fsObj);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Verkehr-Shadow-Shader');
    } finally {
      if (vsObj) gl.deleteShader(vsObj);
      if (fsObj) gl.deleteShader(fsObj);
    }
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfVkCollectUniforms(gl, p, ['m', 'uNight']);
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'),
      auvf: gl.getAttribLocation(p, 'uvf'),
      pv: new Float32Array(16),
    };
  }

  function vfVkGpuInit(gl) {
    const instExt = vfVkInstExt(gl);
    let useInst = !!instExt;
    const vbos = [];
    const ibos = [];
    const instVbos = [];
    const vaoOwners = [];
    const vertCounts = [];
    const indexCounts = [];
    const wheelRs = [];

    for (let k = 0; k < VF_VERKEHR_KLASSEN.length; k++) {
      const mesh = vfVerkehrMeshBauen(k);
      if (!mesh.indices) useInst = false;
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.STATIC_DRAW);
      vbos.push(vbo);
      let ibo = null;
      if (mesh.indices) {
        ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      }
      ibos.push(ibo);
      vaoOwners.push({});
      vertCounts.push(mesh.vertCount);
      indexCounts.push(mesh.indexCount);
      wheelRs.push(mesh.wheelR);
    }

    const carProg = vfVkCarProgBauen(gl, useInst);
    const shProg = vfVkShadowProgBauen(gl);

    const maxInstCap = 64;
    const instData = useInst ? new Float32Array(maxInstCap * VF_VERKEHR_INST_FLOATS) : null;
    if (useInst) {
      for (let k = 0; k < VF_VERKEHR_KLASSEN.length; k++) {
        const iv = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, iv);
        gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
        instVbos.push(iv);
      }
    }

    const shMaxVerts = 64 * 6;
    const shData = new Float32Array(shMaxVerts * 6);
    const shVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, shVbo);
    gl.bufferData(gl.ARRAY_BUFFER, shData.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

    return {
      gl,
      u3: carProg.u3,
      u3S: carProg.u3S,
      instExt: useInst ? instExt : null,
      instanced: useInst,
      carProg,
      shProg,
      vbos,
      ibos,
      instVbos,
      instData,
      maxInstCap,
      vaoOwners,
      vertCounts,
      indexCounts,
      wheelRs,
      shVbo,
      shData,
      shVaoOwner: {},
      buckets: [[], [], [], [], [], []],
    };
  }

  // Fallback-Frustum-Ebenen (identisch zu vfFrustumEbenen aus 60d-virtuell.js)
  function vfVkFrustum(pv, out) {
    if (typeof vfFrustumEbenen === 'function') return vfFrustumEbenen(pv, out);
    const e = out;
    e[0] = pv[3] + pv[0]; e[1] = pv[7] + pv[4]; e[2] = pv[11] + pv[8];  e[3] = pv[15] + pv[12];
    e[4] = pv[3] - pv[0]; e[5] = pv[7] - pv[4]; e[6] = pv[11] - pv[8];  e[7] = pv[15] - pv[12];
    e[8] = pv[3] + pv[1]; e[9] = pv[7] + pv[5]; e[10] = pv[11] + pv[9]; e[11] = pv[15] + pv[13];
    e[12] = pv[3] - pv[1]; e[13] = pv[7] - pv[5]; e[14] = pv[11] - pv[9]; e[15] = pv[15] - pv[13];
    e[16] = pv[3] + pv[2]; e[17] = pv[7] + pv[6]; e[18] = pv[11] + pv[10]; e[19] = pv[15] + pv[14];
    e[20] = pv[3] - pv[2]; e[21] = pv[7] - pv[6]; e[22] = pv[11] - pv[10]; e[23] = pv[15] - pv[14];
    return e;
  }

  function vfVkKugelImFrustum(eb, cx, cy, cz, r) {
    for (let i = 0; i < 24; i += 4) {
      const nx = eb[i], ny = eb[i + 1], nz = eb[i + 2];
      const inv = Math.hypot(nx, ny, nz);
      if (inv > 1e-7 && (nx * cx + ny * cy + nz * cz + eb[i + 3]) < -r * inv) return false;
    }
    return true;
  }

  // Orthonormale Fahrzeug-Basis (L, U, F) in Weltkoordinaten fuer uModel & Bodenschatten
  const vfVkBasis = { lx: -1, ly: 0, lz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: -1 };
  function vfVkCarBasis(car) {
    const b = vfVkBasis;
    const nx = car.nx, ny = car.ny, nz = car.nz;
    // Vorwaertsvektor auf Tangentialebene der Boden-Normale projizieren
    const dotNF = car.fx * nx + car.fy * ny + car.fz * nz;
    let fx = car.fx - dotNF * nx;
    let fy = car.fy - dotNF * ny;
    let fz = car.fz - dotNF * nz;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;

    // Lokal +X = Links = normalize(cross(N, F)) -> exakt identisch zu OmegaSim vfLage()!
    let lx = ny * fz - nz * fy;
    let ly = nz * fx - nx * fz;
    let lz = nx * fy - ny * fx;
    const ll = Math.hypot(lx, ly, lz) || 1;
    lx /= ll; ly /= ll; lz /= ll;

    // Lokal +Y = Oben = cross(F, L) (rechts-haendige orthonormale Basis, det = +1)
    const ux = fy * lz - fz * ly;
    const uy = fz * lx - fx * lz;
    const uz = fx * ly - fy * lx;

    b.lx = lx; b.ly = ly; b.lz = lz;
    b.ux = ux; b.uy = uy; b.uz = uz;
    b.fx = fx; b.fy = fy; b.fz = fz;
    return b;
  }

  // Dynamisches Wachsen der GPU-Instanz- & Schattenpuffer ueber 64 Fahrzeuge hinaus (Autobahn & dichte Open World!)
  function vfVkEnsureGpuCap(gl, G, needCap) {
    if (!G || needCap <= G.maxInstCap) return;
    const newCap = Math.max(64, (needCap + 31) & ~31);
    G.maxInstCap = newCap;
    if (G.instanced && G.instVbos) {
      G.instData = new Float32Array(newCap * VF_VERKEHR_INST_FLOATS);
      for (let k = 0; k < G.instVbos.length; k++) {
        if (!G.instVbos[k]) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, G.instVbos[k]);
        gl.bufferData(gl.ARRAY_BUFFER, G.instData.byteLength, gl.DYNAMIC_DRAW);
      }
    }
    G.shData = new Float32Array(newCap * 6 * 6);
    if (G.shVbo) {
      gl.bindBuffer(gl.ARRAY_BUFFER, G.shVbo);
      gl.bufferData(gl.ARRAY_BUFFER, G.shData.byteLength, gl.DYNAMIC_DRAW);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  function vfVerkehrMalen(gl, pv, auge, nachtF, customList, customScale) {
    const activeList = Array.isArray(customList) ? customList : vfVerkehrSt.activeList;
    if (!gl || !pv || !activeList.length) return;
    if (typeof VF !== 'undefined' && VF && VF.umwPass) return;
    if (gl.isContextLost && gl.isContextLost()) return;

    const wantU3 = vfVkU3Aktiv(gl);
    const wantU3S = wantU3 && typeof vfU3Stufe === 'function' ? vfU3Stufe() : 0;
    if (!vfVerkehrSt.gpu || vfVerkehrSt.gpu.gl !== gl || vfVerkehrSt.gpu.u3 !== wantU3 || vfVerkehrSt.gpu.u3S !== wantU3S) {
      if (vfVerkehrSt.gpu) vfVerkehrWeg(vfVerkehrSt.gpu.gl);
      try {
        vfVerkehrSt.gpu = vfVkGpuInit(gl);
      } catch (e) {
        return;
      }
    }

    const G = vfVerkehrSt.gpu;
    const sc = (typeof customScale === 'number' && customScale > 0) ? customScale : vfVkScale();
    if (activeList.length > G.maxInstCap) vfVkEnsureGpuCap(gl, G, activeList.length);
    const eb = vfVkFrustum(pv, vfVerkehrSt.eb);
    const night = Number.isFinite(nachtF)
      ? vfVkClamp(nachtF, 0, 1)
      : (typeof vfNachtLicht === 'function' ? vfNachtLicht() : 0);

    // Letzte Renderliste fuer vfVerkehrNaechsteLichter() merken (funktioniert auf Autobahn & Costa Corsa!)
    if (!(typeof VF !== 'undefined' && VF && VF.spiegelPass)) {
      vfVerkehrSt.lastRenderList = activeList;
      vfVerkehrSt.lastRenderScale = sc;
      vfVerkehrSt.lastRenderNight = night;
    }

    // 1. Frustum-Culling & Gruppierung nach Fahrzeugklasse (0..5) + Bodenschatten-Batch sammeln
    const buckets = G.buckets;
    for (let k = 0; k < 6; k++) buckets[k].length = 0;

    let shFloats = 0;
    const shBuf = G.shData;
    const shCap = shBuf.length;
    let visibleCount = 0;

    for (let i = 0; i < activeList.length; i++) {
      const car = activeList[i];
      if (car.fade < 0.02) continue;
      const slot = car.slot;
      const xW = car.xM * sc;
      const yW = (car.yM + slot.heightM * 0.5) * sc;
      const zW = car.zM * sc;
      const boundR = (slot.halfL + 1.2) * sc;
      if (eb && !vfVkKugelImFrustum(eb, xW, yW, zW, boundR)) continue;

      buckets[slot.kind].push(car);
      visibleCount++;

      // Weichen Bodenschatten-Quad fuer dieses Auto in den Sammel-Puffer schreiben
      if (shFloats + 36 <= shCap) {
        const b = vfVkCarBasis(car);
        const sw = slot.halfW * 1.22 * sc;
        const sl = slot.halfL * 1.12 * sc;
        const lift = 0.036 * sc;
        const cx = car.xM * sc + b.ux * lift;
        const cy = car.yM * sc + b.uy * lift;
        const cz = car.zM * sc + b.uz * lift;
        const f = car.fade;

        const p0x = cx - b.lx * sw - b.fx * sl, p0y = cy - b.ly * sw - b.fy * sl, p0z = cz - b.lz * sw - b.fz * sl;
        const p1x = cx + b.lx * sw - b.fx * sl, p1y = cy + b.ly * sw - b.fy * sl, p1z = cz + b.lz * sw - b.fz * sl;
        const p2x = cx + b.lx * sw + b.fx * sl, p2y = cy + b.ly * sw + b.fy * sl, p2z = cz + b.lz * sw + b.fz * sl;
        const p3x = cx - b.lx * sw + b.fx * sl, p3y = cy - b.ly * sw + b.fy * sl, p3z = cz - b.lz * sw + b.fz * sl;

        shBuf[shFloats++] = p0x; shBuf[shFloats++] = p0y; shBuf[shFloats++] = p0z; shBuf[shFloats++] = -1; shBuf[shFloats++] = -1; shBuf[shFloats++] = f;
        shBuf[shFloats++] = p1x; shBuf[shFloats++] = p1y; shBuf[shFloats++] = p1z; shBuf[shFloats++] =  1; shBuf[shFloats++] = -1; shBuf[shFloats++] = f;
        shBuf[shFloats++] = p2x; shBuf[shFloats++] = p2y; shBuf[shFloats++] = p2z; shBuf[shFloats++] =  1; shBuf[shFloats++] =  1; shBuf[shFloats++] = f;
        shBuf[shFloats++] = p0x; shBuf[shFloats++] = p0y; shBuf[shFloats++] = p0z; shBuf[shFloats++] = -1; shBuf[shFloats++] = -1; shBuf[shFloats++] = f;
        shBuf[shFloats++] = p2x; shBuf[shFloats++] = p2y; shBuf[shFloats++] = p2z; shBuf[shFloats++] =  1; shBuf[shFloats++] =  1; shBuf[shFloats++] = f;
        shBuf[shFloats++] = p3x; shBuf[shFloats++] = p3y; shBuf[shFloats++] = p3z; shBuf[shFloats++] = -1; shBuf[shFloats++] =  1; shBuf[shFloats++] = f;
      }
    }

    if (visibleCount === 0) return;

    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);

    // 2. Alle Bodenschatten in 1 Drawcall zeichnen (vor den Karosserien, Depth-Write aus, Alpha-Kanal geschuetzt!)
    if (shFloats > 0 && G.shProg) {
      const SP = G.shProg, su = SP.u;
      gl.enable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);

      gl.useProgram(SP.p);
      for (let i = 0; i < 16; i++) SP.pv[i] = pv[i];
      if (su.m) gl.uniformMatrix4fv(su.m, false, SP.pv);
      if (su.uNight) gl.uniform1f(su.uNight, night);

      gl.bindBuffer(gl.ARRAY_BUFFER, G.shVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, shBuf.subarray(0, shFloats));
      const nShVerts = (shFloats / 6) | 0;

      if (gl2 && typeof vfGl2VaoHolen === 'function') {
        vfGl2VaoHolen(gl, G.shVaoOwner, typeof vfGl2ProgId === 'function' ? vfGl2ProgId(SP.p) : 1, () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, G.shVbo);
          if (SP.ap >= 0) { gl.enableVertexAttribArray(SP.ap); gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 24, 0); }
          if (SP.auvf >= 0) { gl.enableVertexAttribArray(SP.auvf); gl.vertexAttribPointer(SP.auvf, 3, gl.FLOAT, false, 24, 12); }
        });
        gl.drawArrays(gl.TRIANGLES, 0, nShVerts);
        vfGl2VaoEnde(gl);
      } else {
        if (SP.ap >= 0) { gl.enableVertexAttribArray(SP.ap); gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 24, 0); }
        if (SP.auvf >= 0) { gl.enableVertexAttribArray(SP.auvf); gl.vertexAttribPointer(SP.auvf, 3, gl.FLOAT, false, 24, 12); }
        gl.drawArrays(gl.TRIANGLES, 0, nShVerts);
        if (SP.ap >= 0) gl.disableVertexAttribArray(SP.ap);
        if (SP.auvf >= 0) gl.disableVertexAttribArray(SP.auvf);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // 3. Sichtbare 3D-Fahrzeuge klassenweise per Hardware-Instancing (max. 6 Drawcalls!) + sauberem Fallback
    const CP = G.carProg, cu = CP.u;
    gl.useProgram(CP.p);
    for (let i = 0; i < 16; i++) CP.pv[i] = pv[i];
    if (cu.m) gl.uniformMatrix4fv(cu.m, false, CP.pv);
    if (cu.uNight) gl.uniform1f(cu.uNight, night);

    let boundUmwVk = false;
    if (CP.u3) {
      if (cu.auge && auge) gl.uniform3f(cu.auge, auge[0], auge[1], auge[2]);
      if (typeof vfU3LichtSetzen === 'function') vfU3LichtSetzen(gl, cu);
      if (typeof vfU3KarteBinden === 'function') vfU3KarteBinden(gl, cu, 1);
      if (typeof vfU3FernSchattenBinden === 'function') vfU3FernSchattenBinden(gl, cu, 8);
      if (cu.umwU) {
        const umw = (typeof VF !== 'undefined' && VF && VF.umw && VF.umw.fertig && !VF.umwPass)
          ? ((VF.umw.prefFertig && VF.umw.prefTex) || VF.umw.tex) : null;
        if (cu.umwAn) gl.uniform1f(cu.umwAn, umw ? 1 : 0);
        if (cu.umwHdr) gl.uniform1f(cu.umwHdr, (umw && VF.umw.hdr) ? 1 : 0);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, umw);
        if (cu._umwU !== 5) { gl.uniform1i(cu.umwU, 5); cu._umwU = 5; }
        boundUmwVk = true;
      }
      gl.activeTexture(gl.TEXTURE0);
    } else {
      const sunDir = (typeof vfSonne === 'function' ? vfSonne() : null) || [0.46, 0.76, 0.45];
      if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, cu);
      if (cu.uSunDir) gl.uniform3f(cu.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
      if (cu.aug && auge) gl.uniform3f(cu.aug, auge[0], auge[1], auge[2]);
      if (cu.sonne && typeof vfTzSetzen !== 'function') gl.uniform3f(cu.sonne, 1.0, 0.96, 0.90);
      if (cu.nebel && typeof vfTzSetzen !== 'function') gl.uniform3f(cu.nebel, 0.65, 0.76, 0.88);
      if (cu.dunst && typeof vfTzSetzen !== 'function') gl.uniform3f(cu.dunst, 0.84, 0.82, 0.76);
    }

    gl.enable(gl.CULL_FACE);
    // Im Rueckspiegel-Pass spiegelt die Projektion X (det < 0) -> FRONT cullen, damit KI-Autos nie auf links gedreht erscheinen!
    const isSpiegelPass = (typeof VF !== 'undefined' && VF && !!VF.spiegelPass);
    gl.cullFace(isSpiegelPass ? gl.FRONT : gl.BACK);

    const strideBytes = VF_VERKEHR_STRIDE * 4;
    const instStrideBytes = VF_VERKEHR_INST_FLOATS * 4;
    const pid = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(CP.p) : 0;
    const nowBlinkMs = vfVerkehrSt.lastClockMs || Date.now();
    const hazardPulse = (Math.floor(nowBlinkMs / 250) & 1) ? 1.0 : 0.0;
    const evalBlinkCode = (car, slot) => {
      if (car.haz >= 1.5 || car.crashT > 0 || car.shoved || car.fadePhase === 1) {
        return hazardPulse > 0.5 ? 2.0 : 0.0;
      }
      const dir = car.blinkerDir || 0;
      if (dir !== 0) {
        const uidOff = ((slot && slot.uid ? slot.uid : 0) * 137) & 511;
        const pulse = (Math.floor((nowBlinkMs + uidOff) / 360) & 1) ? 1.0 : 0.0;
        if (pulse > 0.5) return dir > 0 ? 1.0 : -1.0;
      }
      return 0.0;
    };

    if (G.instanced && G.instExt && CP.instanced) {
      const instExt = G.instExt;
      const instBuf = G.instData;
      const maxInst = G.maxInstCap;
      for (let k = 0; k < 6; k++) {
        const list = buckets[k];
        if (!list.length) continue;
        const nDraw = Math.min(list.length, maxInst);
        const idxCount = G.indexCounts[k];
        const wheelR = G.wheelRs[k];

        let ptr = 0;
        for (let i = 0; i < nDraw; i++) {
          const car = list[i];
          const slot = car.slot;
          const b = vfVkCarBasis(car);
          const blinkCode = evalBlinkCode(car, slot);
          const paintA = vfVkClamp(car.brakeLight || 0, 0, 1) + (car.inTunnel ? 2.0 : 0.0);
          // iM0: (lx*sc, ly*sc, lz*sc, cos(wheel))
          instBuf[ptr++] = b.lx * sc; instBuf[ptr++] = b.ly * sc; instBuf[ptr++] = b.lz * sc; instBuf[ptr++] = Math.cos(car.wheelAngle);
          // iM1: (ux*sc, uy*sc, uz*sc, sin(wheel))
          instBuf[ptr++] = b.ux * sc; instBuf[ptr++] = b.uy * sc; instBuf[ptr++] = b.uz * sc; instBuf[ptr++] = Math.sin(car.wheelAngle);
          // iM2: (fx*sc, fy*sc, fz*sc, wheelR)
          instBuf[ptr++] = b.fx * sc; instBuf[ptr++] = b.fy * sc; instBuf[ptr++] = b.fz * sc; instBuf[ptr++] = wheelR;
          // iPos: (xW, yW, zW, fade)
          instBuf[ptr++] = car.xM * sc; instBuf[ptr++] = car.yM * sc; instBuf[ptr++] = car.zM * sc; instBuf[ptr++] = car.fade;
          // iPaint: (r, g, b, brakeLight + inTunnel*2)
          instBuf[ptr++] = slot.paint[0]; instBuf[ptr++] = slot.paint[1]; instBuf[ptr++] = slot.paint[2]; instBuf[ptr++] = paintA;
          // iAcc: (r, g, b, blinkCode: 0=Aus, +1=Links, -1=Rechts, 2=Warnblinker)
          instBuf[ptr++] = slot.accent[0]; instBuf[ptr++] = slot.accent[1]; instBuf[ptr++] = slot.accent[2]; instBuf[ptr++] = blinkCode;
        }

        const instVbo = G.instVbos[k];
        if (gl2 && typeof vfGl2VaoHolen === 'function') {
          vfGl2VaoHolen(gl, G.vaoOwners[k], pid, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, G.vbos[k]);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ibos[k]);
            if (CP.ap >= 0)  { gl.enableVertexAttribArray(CP.ap);  gl.vertexAttribPointer(CP.ap,  3, gl.FLOAT, false, strideBytes, 0);  instExt.divisor(CP.ap, 0); }
            if (CP.an >= 0)  { gl.enableVertexAttribArray(CP.an);  gl.vertexAttribPointer(CP.an,  3, gl.FLOAT, false, strideBytes, 12); instExt.divisor(CP.an, 0); }
            if (CP.ac >= 0)  { gl.enableVertexAttribArray(CP.ac);  gl.vertexAttribPointer(CP.ac,  3, gl.FLOAT, false, strideBytes, 24); instExt.divisor(CP.ac, 0); }
            if (CP.amt >= 0) { gl.enableVertexAttribArray(CP.amt); gl.vertexAttribPointer(CP.amt, 4, gl.FLOAT, false, strideBytes, 36); instExt.divisor(CP.amt, 0); }
            gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
            if (CP.aiM0 >= 0)    { gl.enableVertexAttribArray(CP.aiM0);    gl.vertexAttribPointer(CP.aiM0,    4, gl.FLOAT, false, instStrideBytes, 0);  instExt.divisor(CP.aiM0, 1); }
            if (CP.aiM1 >= 0)    { gl.enableVertexAttribArray(CP.aiM1);    gl.vertexAttribPointer(CP.aiM1,    4, gl.FLOAT, false, instStrideBytes, 16); instExt.divisor(CP.aiM1, 1); }
            if (CP.aiM2 >= 0)    { gl.enableVertexAttribArray(CP.aiM2);    gl.vertexAttribPointer(CP.aiM2,    4, gl.FLOAT, false, instStrideBytes, 32); instExt.divisor(CP.aiM2, 1); }
            if (CP.aiPos >= 0)   { gl.enableVertexAttribArray(CP.aiPos);   gl.vertexAttribPointer(CP.aiPos,   4, gl.FLOAT, false, instStrideBytes, 48); instExt.divisor(CP.aiPos, 1); }
            if (CP.aiPaint >= 0) { gl.enableVertexAttribArray(CP.aiPaint); gl.vertexAttribPointer(CP.aiPaint, 4, gl.FLOAT, false, instStrideBytes, 64); instExt.divisor(CP.aiPaint, 1); }
            if (CP.aiAcc >= 0)   { gl.enableVertexAttribArray(CP.aiAcc);   gl.vertexAttribPointer(CP.aiAcc,   4, gl.FLOAT, false, instStrideBytes, 80); instExt.divisor(CP.aiAcc, 1); }
          });
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, ptr));
          instExt.draw(gl.TRIANGLES, idxCount, gl.UNSIGNED_SHORT, 0, nDraw);
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, G.vbos[k]);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ibos[k]);
          if (CP.ap >= 0)  { gl.enableVertexAttribArray(CP.ap);  gl.vertexAttribPointer(CP.ap,  3, gl.FLOAT, false, strideBytes, 0); }
          if (CP.an >= 0)  { gl.enableVertexAttribArray(CP.an);  gl.vertexAttribPointer(CP.an,  3, gl.FLOAT, false, strideBytes, 12); }
          if (CP.ac >= 0)  { gl.enableVertexAttribArray(CP.ac);  gl.vertexAttribPointer(CP.ac,  3, gl.FLOAT, false, strideBytes, 24); }
          if (CP.amt >= 0) { gl.enableVertexAttribArray(CP.amt); gl.vertexAttribPointer(CP.amt, 4, gl.FLOAT, false, strideBytes, 36); }
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, ptr));
          if (CP.aiM0 >= 0)    { gl.enableVertexAttribArray(CP.aiM0);    gl.vertexAttribPointer(CP.aiM0,    4, gl.FLOAT, false, instStrideBytes, 0);  instExt.divisor(CP.aiM0, 1); }
          if (CP.aiM1 >= 0)    { gl.enableVertexAttribArray(CP.aiM1);    gl.vertexAttribPointer(CP.aiM1,    4, gl.FLOAT, false, instStrideBytes, 16); instExt.divisor(CP.aiM1, 1); }
          if (CP.aiM2 >= 0)    { gl.enableVertexAttribArray(CP.aiM2);    gl.vertexAttribPointer(CP.aiM2,    4, gl.FLOAT, false, instStrideBytes, 32); instExt.divisor(CP.aiM2, 1); }
          if (CP.aiPos >= 0)   { gl.enableVertexAttribArray(CP.aiPos);   gl.vertexAttribPointer(CP.aiPos,   4, gl.FLOAT, false, instStrideBytes, 48); instExt.divisor(CP.aiPos, 1); }
          if (CP.aiPaint >= 0) { gl.enableVertexAttribArray(CP.aiPaint); gl.vertexAttribPointer(CP.aiPaint, 4, gl.FLOAT, false, instStrideBytes, 64); instExt.divisor(CP.aiPaint, 1); }
          if (CP.aiAcc >= 0)   { gl.enableVertexAttribArray(CP.aiAcc);   gl.vertexAttribPointer(CP.aiAcc,   4, gl.FLOAT, false, instStrideBytes, 80); instExt.divisor(CP.aiAcc, 1); }
          instExt.draw(gl.TRIANGLES, idxCount, gl.UNSIGNED_SHORT, 0, nDraw);
          if (CP.aiM0 >= 0)    { instExt.divisor(CP.aiM0, 0);    gl.disableVertexAttribArray(CP.aiM0); }
          if (CP.aiM1 >= 0)    { instExt.divisor(CP.aiM1, 0);    gl.disableVertexAttribArray(CP.aiM1); }
          if (CP.aiM2 >= 0)    { instExt.divisor(CP.aiM2, 0);    gl.disableVertexAttribArray(CP.aiM2); }
          if (CP.aiPos >= 0)   { instExt.divisor(CP.aiPos, 0);   gl.disableVertexAttribArray(CP.aiPos); }
          if (CP.aiPaint >= 0) { instExt.divisor(CP.aiPaint, 0); gl.disableVertexAttribArray(CP.aiPaint); }
          if (CP.aiAcc >= 0)   { instExt.divisor(CP.aiAcc, 0);   gl.disableVertexAttribArray(CP.aiAcc); }
          if (CP.ap >= 0)  gl.disableVertexAttribArray(CP.ap);
          if (CP.an >= 0)  gl.disableVertexAttribArray(CP.an);
          if (CP.ac >= 0)  gl.disableVertexAttribArray(CP.ac);
          if (CP.amt >= 0) gl.disableVertexAttribArray(CP.amt);
        }
      }
    } else {
      // Sauberer Fallback ohne Hardware-Instancing (nutzt indexierte IBOs falls vorhanden)
      const M = CP.model;
      for (let k = 0; k < 6; k++) {
        const list = buckets[k];
        if (!list.length) continue;
        const ibo = G.ibos[k];
        const drawCount = ibo ? G.indexCounts[k] : G.vertCounts[k];
        const wheelR = G.wheelRs[k];

        if (gl2 && typeof vfGl2VaoHolen === 'function') {
          vfGl2VaoHolen(gl, G.vaoOwners[k], pid, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, G.vbos[k]);
            if (ibo) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
            if (CP.ap >= 0)  { gl.enableVertexAttribArray(CP.ap);  gl.vertexAttribPointer(CP.ap,  3, gl.FLOAT, false, strideBytes, 0); }
            if (CP.an >= 0)  { gl.enableVertexAttribArray(CP.an);  gl.vertexAttribPointer(CP.an,  3, gl.FLOAT, false, strideBytes, 12); }
            if (CP.ac >= 0)  { gl.enableVertexAttribArray(CP.ac);  gl.vertexAttribPointer(CP.ac,  3, gl.FLOAT, false, strideBytes, 24); }
            if (CP.amt >= 0) { gl.enableVertexAttribArray(CP.amt); gl.vertexAttribPointer(CP.amt, 4, gl.FLOAT, false, strideBytes, 36); }
          });
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, G.vbos[k]);
          if (ibo) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
          if (CP.ap >= 0)  { gl.enableVertexAttribArray(CP.ap);  gl.vertexAttribPointer(CP.ap,  3, gl.FLOAT, false, strideBytes, 0); }
          if (CP.an >= 0)  { gl.enableVertexAttribArray(CP.an);  gl.vertexAttribPointer(CP.an,  3, gl.FLOAT, false, strideBytes, 12); }
          if (CP.ac >= 0)  { gl.enableVertexAttribArray(CP.ac);  gl.vertexAttribPointer(CP.ac,  3, gl.FLOAT, false, strideBytes, 24); }
          if (CP.amt >= 0) { gl.enableVertexAttribArray(CP.amt); gl.vertexAttribPointer(CP.amt, 4, gl.FLOAT, false, strideBytes, 36); }
        }

        for (let i = 0; i < list.length; i++) {
          const car = list[i];
          const slot = car.slot;
          const b = vfVkCarBasis(car);
          M[0]  = b.lx * sc; M[1]  = b.ly * sc; M[2]  = b.lz * sc; M[3]  = 0;
          M[4]  = b.ux * sc; M[5]  = b.uy * sc; M[6]  = b.uz * sc; M[7]  = 0;
          M[8]  = b.fx * sc; M[9]  = b.fy * sc; M[10] = b.fz * sc; M[11] = 0;
          M[12] = car.xM * sc; M[13] = car.yM * sc; M[14] = car.zM * sc; M[15] = 1;

          if (cu.uModel) gl.uniformMatrix4fv(cu.uModel, false, M);
          if (cu.uPaint) gl.uniform3f(cu.uPaint, slot.paint[0], slot.paint[1], slot.paint[2]);
          if (cu.uAccent) gl.uniform3f(cu.uAccent, slot.accent[0], slot.accent[1], slot.accent[2]);
          if (cu.uWheel) gl.uniform4f(cu.uWheel, Math.cos(car.wheelAngle), Math.sin(car.wheelAngle), wheelR, 0);
          const blinkCode = evalBlinkCode(car, slot);
          const stateX = vfVkClamp(car.brakeLight || 0, 0, 1) + (car.inTunnel ? 2.0 : 0.0);
          if (cu.uState) gl.uniform4f(cu.uState, stateX, blinkCode, night, car.fade);

          if (ibo) gl.drawElements(gl.TRIANGLES, drawCount, gl.UNSIGNED_SHORT, 0);
          else gl.drawArrays(gl.TRIANGLES, 0, drawCount);
        }

        if (!gl2) {
          if (CP.ap >= 0) gl.disableVertexAttribArray(CP.ap);
          if (CP.an >= 0) gl.disableVertexAttribArray(CP.an);
          if (CP.ac >= 0) gl.disableVertexAttribArray(CP.ac);
          if (CP.amt >= 0) gl.disableVertexAttribArray(CP.amt);
        }
      }
    }

    if (gl2 && typeof vfGl2VaoEnde === 'function') vfGl2VaoEnde(gl);
    if (isSpiegelPass) gl.cullFace(gl.BACK);
    gl.disable(gl.CULL_FACE);
    if (boundUmwVk) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); }
    gl.activeTexture(gl.TEXTURE0);
  }

  // Exportierte Lichter-Abfrage fuer dynamische nasse Strassen-Scheinwerfer-/Ruecklicht-Reflexionen (Autobahn & Costa Corsa!)
  function vfVerkehrNaechsteLichter(camX, camZ, maxN) {
    const list = (Array.isArray(vfVerkehrSt.lastRenderList) && vfVerkehrSt.lastRenderList.length)
      ? vfVerkehrSt.lastRenderList : vfVerkehrSt.activeList;
    if (!list || !list.length) return [];
    const cap = (Number.isFinite(maxN) && maxN > 0) ? (maxN | 0) : 12;
    const sc = vfVerkehrSt.lastRenderScale > 0 ? vfVerkehrSt.lastRenderScale : vfVkScale();
    const night = vfVerkehrSt.lastRenderNight > 0
      ? vfVerkehrSt.lastRenderNight
      : (typeof vfNachtLicht === 'function' ? vfNachtLicht() : 0);
    const cx = Number.isFinite(camX) ? camX : 0;
    const cz = Number.isFinite(camZ) ? camZ : 0;
    const maxR2 = (220 * sc) * (220 * sc);
    const cands = [];

    for (let i = 0; i < list.length; i++) {
      const car = list[i];
      if (!car || car.fade < 0.25 || !car.slot) continue;
      const effNight = Math.max(night, car.inTunnel ? 0.95 : 0);
      const brk = vfVkClamp(car.brakeLight || 0, 0, 1);
      if (effNight <= 0.12 && brk <= 0.25) continue;
      const xW = car.xM * sc, zW = car.zM * sc;
      const dx = xW - cx, dz = zW - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxR2) continue;
      cands.push({ car, d2, effNight, brk });
    }
    if (!cands.length) return [];
    cands.sort((a, b) => a.d2 - b.d2);

    const out = [];
    for (let i = 0; i < cands.length && out.length < cap; i++) {
      const it = cands[i];
      const car = it.car, slot = car.slot;
      const fLen = Math.hypot(car.fx || 0, car.fz || 0) || 1;
      const fx = (car.fx || 0) / fLen, fz = (car.fz || -1) / fLen;
      const hlW = (slot.halfL || 2.2) * sc;
      const xW = car.xM * sc, yW = car.yM * sc, zW = car.zM * sc;
      const fFade = car.fade;

      if (it.effNight > 0.12 && out.length < cap) {
        out.push({
          x: xW + fx * hlW,
          y: yW + 0.65 * sc,
          z: zW + fz * hlW,
          fx, fz,
          col: [1.0, 0.94, 0.80],
          power: it.effNight * fFade,
          kind: 'head',
          rad: 22.0 * sc,
        });
      }
      if ((it.effNight > 0.12 || it.brk > 0.25) && out.length < cap) {
        out.push({
          x: xW - fx * hlW,
          y: yW + 0.72 * sc,
          z: zW - fz * hlW,
          fx: -fx, fz: -fz,
          col: [1.0, 0.08, 0.04],
          power: Math.min(1.8, (it.effNight * 0.65 + it.brk * 1.15) * fFade),
          kind: 'tail',
          rad: 11.0 * sc,
        });
      }
    }
    return out;
  }

  function vfVerkehrWeg(gl) {
    const G = vfVerkehrSt.gpu;
    if (!G) return;
    const ctx = gl || G.gl;
    if (ctx && !(ctx.isContextLost && ctx.isContextLost())) {
      try {
        if (G.vaoOwners && typeof vfGl2VaoWeg === 'function') {
          for (let i = 0; i < G.vaoOwners.length; i++) vfGl2VaoWeg(ctx, G.vaoOwners[i]);
          if (G.shVaoOwner) vfGl2VaoWeg(ctx, G.shVaoOwner);
        }
        if (G.vbos) {
          for (let i = 0; i < G.vbos.length; i++) {
            if (G.vbos[i]) ctx.deleteBuffer(G.vbos[i]);
          }
        }
        if (G.ibos) {
          for (let i = 0; i < G.ibos.length; i++) {
            if (G.ibos[i]) ctx.deleteBuffer(G.ibos[i]);
          }
        }
        if (G.instVbos) {
          for (let i = 0; i < G.instVbos.length; i++) {
            if (G.instVbos[i]) ctx.deleteBuffer(G.instVbos[i]);
          }
        }
        if (G.shVbo) ctx.deleteBuffer(G.shVbo);
        if (G.carProg && G.carProg.p) ctx.deleteProgram(G.carProg.p);
        if (G.shProg && G.shProg.p) ctx.deleteProgram(G.shProg.p);
      } catch (e) { /* Kontext evtl. verloren */ }
    }
    vfVerkehrSt.gpu = null;
  }

  // Gibt beim Verlassen alle CPU- & GPU-Verkehrscaches (meshCache, lanes, slots) fuer vfSpeicherFreigeben() frei
  function vfVerkehrCacheFreigeben(gl) {
    vfVerkehrWeg(gl);
    vfVerkehrSt.lanes.length = 0;
    vfVerkehrSt.slots.length = 0;
    vfVerkehrSt.activeMap.clear();
    vfVerkehrSt.activeList.length = 0;
    vfVerkehrSt.minimapBuf.length = 0;
    vfVerkehrSt.ghostVel.clear();
    vfVerkehrSt.lastPlayerM = null;
    vfVerkehrSt.clearBubble = null;
    vfVerkehrSt.init = false;
    vfVerkehrSt.lastTick = -1;
    vfVerkehrSt.fallbackAccumMs = 0;
    vfVerkehrSt.lastRenderList = null;
    vfVerkehrSt.lastRenderNight = 0;
    for (let i = 0; i < vfVerkehrSt.meshCache.length; i++) vfVerkehrSt.meshCache[i] = null;
  }
