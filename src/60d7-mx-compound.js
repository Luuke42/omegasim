  // =========================================================================
  // OPEN MX FREESTYLE & MOTOCROSS COMPOUND (650 x 650 m, 4 Zonen, 90 Hz VR)
  // =========================================================================
  // MX-vs-ATV-Legends-inspiriertes Outdoor-National + SX + FMX + Canyon-Compound
  // (frei:mx_compound, massstab: 1.845, offen: true - kein Abseits-Bremsen!):
  //   - 512 x 512 Hoehenfeld (~1,27 m Raster) + kontinuierliche PBR-Splat-Gewichte
  //     + Spur-/Spurrillen-Telemetrie (rutDirX, rutDirZ, rutStrength, onTrack, isWhoop, isLip):
  //       0 = Kalifornisches Trockengras/Chaparral, 1 = MX-Nationals-Loam/Lehm,
  //       2 = tiefer Wuesten-Duenensand, 3 = dunkler Waldboden/Landehuegel-Loam,
  //       4 = gelochte FMX-Stahlrampe, 5 = Schotter-Paddock
  //   - Echte nahtlose 512x512 WebP PBR-Texturen + Tangent-Space-Normal-Maps (img/mx/*.webp)
  //     mit Multi-Scale-Rotation (null Kachelung), steigungsgetriebener Triplanar-Sandstein-Klippe,
  //     Hoehen-Blending, Spurrillen-Feuchtglanz, Schattenkarte & goldenem Horizontdunst!
  //   - Zone A (Mitte): Pro-Factory-Paddock (2 Team-Semi-Hauler, 3 Team-Canopies, Wasser-Tankwagen),
  //       12-Gate-Hydraulik-Startanlage + Starter-Doghouse, Checkered-Truss-Finish-Gantry + LED-Board,
  //       Zuschauertribuenen mit Sonnendach & 8 Stadium-Flutlichtmasten
  //   - Zone B (~1,44 km Outdoor MX + SX Infield): 18-35 m Tabletops, Double/Triple-Rhythm,
  //       Mesa-Sky-Plateau (+5,6 m Step-Up & Step-Down), 12-Wellen-Whoops, 28°-42° Anlieger-Berms
  //       mit 3 parallel eingefraesten Spurrillen, durchgehenden MX-Stakes, Kursband, Bannern & Tuff-Blocks
  //   - Zone C (FMX Freestyle Arena): 3 gestufte Stahl-Truss-FMX-Rampen (18 / 25 / 35 m Gaps, 38°-44°)
  //       + breite verzeihende Landehuegel mit Ziel-Markierungen, Hip-Jump, Quarterpipe & Canyon Step-Up
  //   - Zone D (Duenen, Bowls, 32°-Canyon-Hillclimb & Enduro): Sandduenen, Bowls, Sandstein-Steilhang,
  //       Felsbloecke, Trockenbusch-Chaparral, Holz-Weidezaeune & 480 Perimeter-Kiefern
  //   - 8 x 8 Frustum-gecullte Terrain-Chunks + 1 Batched-VBO fuer alle gefasten 3D-Props (90 Hz VR & Mobil!)

  const VF_MX_MASSSTAB = 1.845;
  const VF_MX_SIZE_M = 650;
  const VF_MX_HALF_M = VF_MX_SIZE_M * 0.5;   // +-325 m
  const VF_MX_GRID = 512;                    // 512 x 512 Hoehenfeld (~1,272 m je Zelle)
  const VF_MX_CHUNKS = 8;                    // 8 x 8 = 64 Frustum-gecullte Terrain-Chunks

  const VF_MX_FLAG_TRACK   = 1;
  const VF_MX_FLAG_WHOOP   = 2;
  const VF_MX_FLAG_LIP     = 4;
  const VF_MX_FLAG_BERM    = 8;
  const VF_MX_FLAG_LANDING = 16;
  const VF_MX_FLAG_BOWL    = 32;

  const VF_MX_BELAEGE = [
    { id: 'gras',     name: 'Chaparral',  muMx: 0.94, muStreet: 0.58, drag: 0.018, dustCol: [0.54, 0.44, 0.28] },
    { id: 'lehm',     name: 'MX-Loam',    muMx: 1.16, muStreet: 0.70, drag: 0.008, dustCol: [0.64, 0.42, 0.26] },
    { id: 'sand',     name: 'Dünensand',  muMx: 0.88, muStreet: 0.46, drag: 0.044, dustCol: [0.84, 0.72, 0.49] },
    { id: 'loam',     name: 'Waldboden',  muMx: 1.05, muStreet: 0.54, drag: 0.022, dustCol: [0.38, 0.26, 0.17] },
    { id: 'rampe',    name: 'FMX-Rampe',  muMx: 1.18, muStreet: 0.96, drag: 0.004, dustCol: [0.55, 0.50, 0.44] },
    { id: 'schotter', name: 'Paddock',    muMx: 1.02, muStreet: 0.66, drag: 0.014, dustCol: [0.68, 0.62, 0.54] },
  ];

  // Deterministische Hilfsfunktionen (schnell, allokationsarm)
  function vfMxSmooth(t) {
    const c = t <= 0 ? 0 : (t >= 1 ? 1 : t);
    return c * c * (3 - 2 * c);
  }
  function vfMxClamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }
  function vfMxHash2(ix, iz) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vfMxNoise2(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = vfMxSmooth(x - ix), fz = vfMxSmooth(z - iz);
    const a = vfMxHash2(ix, iz), b = vfMxHash2(ix + 1, iz);
    const c = vfMxHash2(ix, iz + 1), d = vfMxHash2(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  function vfMxFbm(x, z) {
    return vfMxNoise2(x, z) * 0.56 + vfMxNoise2(x * 2.07 + 19.3, z * 2.07 - 11.7) * 0.30
      + vfMxNoise2(x * 4.19 - 31.1, z * 4.19 + 27.4) * 0.14;
  }
  // Gestufte Sandstein-Mesa-Terrassen fuer realistische Western-USA-Canyon-Waende
  function vfMxTerrace(h, stepH) {
    if (h <= 0) return h;
    const t = h / stepH;
    const fl = Math.floor(t);
    const fr = t - fl;
    const steep = vfMxSmooth(Math.max(0, (fr - 0.52) / 0.48));
    return (fl + steep) * stepH;
  }

  // ---- Zone B: ~1,44 km Outdoor National MX + Compact SX Infield Kontrollpunkte (Meter, null Selbstueberschneidungen!) ----
  const VF_MX_CTRL = [
    [0, 46],       // 0: 12-Gate Startgerade (Blick Nord -Z)
    [0, -18],      // 1: Start/Ziel-Gantry + Finish-Tabletop
    [0, -104],     // 2: Holeshot + 24-m-Tabletop #1
    [-18, -172],   // 3: 35-Grad-Anlieger Berm #1 (3 Spurrillen)
    [-96, -184],   // 4: Pro Double / Step-Triple Rhythm Lane
    [-178, -166],  // 5: Nordwest-Sweeper
    [-218, -112],  // 6: 36-Grad-Anlieger Berm #2
    [-216, -30],   // 7: 12-Wellen-Pro-Whoops (68 m lang!)
    [-196, 36],    // 8: 34-Grad-Berm #3 Richtung SX-Infield
    [-148, 30],    // 9: SX-Infield Einstieg (18-m-SX-Tabletop)
    [-144, -40],   // 10: SX 41-Grad-Hairpin Berm #4 (Tuff-Blocks)
    [-96, -86],    // 11: SX Camelback Double
    [-56, -114],   // 12: SX 42-Grad-Hairpin Berm #5 (Tuff-Blocks)
    [-54, -42],    // 13: SX Dragonback / Rhythm Rollers
    [-82, 18],     // 14: SX 38-Grad-Berm #6
    [-108, 82],    // 15: 35-m-Mega-Sky-Tabletop #2 (Sued-Ridge!)
    [-46, 108],    // 16: Step-Up auf das Mesa-Plateau (+5,6 m!)
    [22, 106],     // 17: Mesa-Sky-Tabletop + 36-Grad-Rim-Berm #7
    [52, 74],      // 18: Step-Down-Drop (-5,6 m ins Tal!)
    [16, 68],      // 19: Einlenken auf Startgerade
  ];

  // Zone C: 3 gestufte FMX-Stahl-Truss-Rampen (18 m / 25 m / 35 m Gaps, 37°-44° echte Klothoiden-Lippen ohne Flachplateau!)
  // Exakt analytisch in vfMxBoden + hochaufloesendem Stahl-Deck-Mesh ausgewertet -> 100 % saubere Absprungkurve bis dz = R.len!
  const VF_MX_FMX_RAMPS = [
    { name: 'fmx18', x: 106, z0: -108, len: 11.4, w: 5.8, h: 4.10, exp: 2.08, angDeg: 37, gap: 18, landW: 21, landH: 4.35, landLen: 28 },
    { name: 'fmx25', x: 152, z0: -116, len: 13.0, w: 6.2, h: 5.20, exp: 2.12, angDeg: 40, gap: 25, landW: 24, landH: 5.45, landLen: 32 },
    { name: 'fmx35', x: 202, z0: -126, len: 14.8, w: 6.8, h: 6.50, exp: 2.16, angDeg: 44, gap: 35, landW: 28, landH: 6.75, landLen: 36 },
  ];

  // 8 Pro Stadium-Flutlichtmasten (Meter-Koordinaten, geteilt zwischen 3D-Tuerme-Bau & vfMxLampenListe() fuer 60k5-streckenlicht.js!)
  const VF_MX_FLOOD_TOWERS = [
    { x: -16,  z: -24,  yaw: 0.7 },
    { x: 14,   z: -44,  yaw: -0.7 },
    { x: -104, z: -32,  yaw: 0.4 },
    { x: -170, z: -102, yaw: 2.3 },
    { x: -144, z: 66,   yaw: -2.4 },
    { x: 76,   z: -98,  yaw: 1.5 },
    { x: 238,  z: -84,  yaw: -1.6 },
    { x: 244,  z: 24,   yaw: -1.9 },
  ];

  // Glatte, C1-stetige Sprungprofile entlang Strecken-Bogenlaenge s (Meter)
  function vfMxTabletop(s, s0, upL, deckL, dnL, h) {
    const d = s - s0;
    if (d <= 0 || d >= upL + deckL + dnL) return 0;
    if (d < upL) {
      const u = d / upL;
      // Klothoiden-aehnlicher sanfter Uebergang in steilere, sauber tragende Absprunglippe
      return h * (0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, 1.18)));
    }
    if (d < upL + deckL) return h;
    const u = (d - upL - deckL) / dnL;
    // Weicher, weitlaeufiger Downslope fuer butterweiche Landungen
    return h * (0.5 + 0.5 * Math.cos(Math.PI * Math.pow(u, 0.92)));
  }
  function vfMxKicker(s, s0, upL, dnL, h) {
    const d = s - s0;
    if (d <= 0 || d >= upL + dnL) return 0;
    if (d < upL) {
      const u = d / upL;
      return h * (0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, 1.24)));
    }
    const u = (d - upL) / dnL;
    return h * (0.5 + 0.5 * Math.cos(Math.PI * Math.pow(u, 0.92)));
  }

  // Analytische 12-Wellen-Pro-Whoops-Wellenfunktion & Ableitung dH/ds (s = 490..558 m, null Nyquist-Aliasing!)
  const VF_MX_WHOOP_S0 = 490.0;
  const VF_MX_WHOOP_LEN = 68.0;
  const VF_MX_WHOOP_S1 = VF_MX_WHOOP_S0 + VF_MX_WHOOP_LEN;
  const VF_MX_WHOOP_N = 12;
  const VF_MX_WHOOP_AMP = 0.80;
  function vfMxWhoopWaveEval(s) {
    if (s <= VF_MX_WHOOP_S0 || s >= VF_MX_WHOOP_S1) return { h: 0, dhds: 0, env: 0 };
    const uw = (s - VF_MX_WHOOP_S0) / VF_MX_WHOOP_LEN;
    const kE = 11.0;
    const a = vfMxClamp(uw * kE, 0, 1), b = vfMxClamp((1 - uw) * kE, 0, 1);
    const sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    const dsa = (uw * kE > 0 && uw * kE < 1) ? (6 * a * (1 - a) * kE / VF_MX_WHOOP_LEN) : 0;
    const dsb = ((1 - uw) * kE > 0 && (1 - uw) * kE < 1) ? (-6 * b * (1 - b) * kE / VF_MX_WHOOP_LEN) : 0;
    const env = sa * sb;
    const dEnvDs = dsa * sb + sa * dsb;
    const omega = VF_MX_WHOOP_N * Math.PI * 2;
    const ph = uw * omega;
    const w = VF_MX_WHOOP_AMP * (0.5 - 0.5 * Math.cos(ph));
    const dwDs = VF_MX_WHOOP_AMP * 0.5 * Math.sin(ph) * (omega / VF_MX_WHOOP_LEN);
    return { h: env * w, dhds: dEnvDs * w + env * dwDs, env };
  }

  // Analytisches Hoehenprofil der gesamten Outdoor-National + SX-Strecke bei exakter Bogenlaenge s (Meter)
  function vfMxTrackProfileH(s, includeWhoopWaves) {
    let h = 0;
    // 1. Finish-Line Tabletop (18 m, sauber vor/unter dem Ziel-Gantry s ~ 26..56.5 m)
    h += vfMxTabletop(s, 26, 8.2, 10.5, 11.8, 3.15);
    // 2. 24 m Holeshot Big Tabletop #1 (Mitte Holeshot-Gerade s ~ 90..129.3 m)
    h += vfMxTabletop(s, 90, 9.8, 14.0, 15.5, 4.15);
    // 3. Pro Double / Step-Triple Rhythm Lane auf der langen Nordgeraden (s ~ 248..356 m)
    h += vfMxKicker(s, 248, 6.8, 5.6, 2.65);
    h += vfMxKicker(s, 272, 6.0, 7.6, 2.45);   // 16 m Double Landing / Roller
    h += vfMxKicker(s, 304, 8.4, 6.4, 3.45);   // Big Step-Triple Launch
    h += vfMxKicker(s, 336, 7.2, 12.5, 3.15);  // 26 m breite verzeihende Triple-Landung!
    // 4. 12-Wellen-Pro-Whoops (s ~ 490..558 m): exakt analytisch in vfMxBoden + hochaufloesendem Mesh-Streifen!
    if (includeWhoopWaves && s >= VF_MX_WHOOP_S0 && s <= VF_MX_WHOOP_S1) {
      h += vfMxWhoopWaveEval(s).h;
    }
    // 5. SX-Infield: 18 m SX Tabletop (Gerade CP9->CP10, s ~ 672..702 m)
    h += vfMxTabletop(s, 672, 7.8, 10.5, 11.5, 3.35);
    // 6. SX Camelback Double (Gerade CP10->CP12, s ~ 760..804 m)
    h += vfMxKicker(s, 760, 6.8, 5.8, 2.85);
    h += vfMxKicker(s, 788, 6.2, 9.5, 2.70);
    // 7. SX Dragonback / Roller Rhythm (s ~ 874..928 m -> 0.5-0.5*cos: NULL negatives Wellental!)
    if (s >= 874 && s <= 928) {
      const ud = (s - 874) / 54;
      const env = vfMxSmooth(ud * 7) * vfMxSmooth((1 - ud) * 7);
      h += env * (1.38 * ud + 0.56 * (0.5 - 0.5 * Math.cos(ud * 5 * Math.PI * 2)));
    }
    // 8. 35 m Mega Sky-Tabletop #2 (Sued-Ausfahrt CP14->CP15, s ~ 972..1021.5 m -> Legends Signature Whip!)
    h += vfMxTabletop(s, 972, 12.5, 19.0, 18.0, 5.35);
    // 9. Natural Mesa Plateau (+5,6 m!): Step-Up (s~1082) -> Mesa Sky-Tabletop (s~1122) -> sauberer Step-Down-Drop (s~1178..1236)!
    if (s >= 1078 && s <= 1244) {
      const upM = vfMxSmooth((s - 1084) / 22);
      const dnM = 1 - vfMxSmooth((s - 1192) / 42);
      const mesa = 5.6 * upM * dnM;
      const lipUp = vfMxKicker(s, 1080, 9.2, 6.0, 1.75);
      const skyTab = vfMxTabletop(s, 1122, 7.8, 10.5, 11.5, 2.65);
      const lipDn = vfMxKicker(s, 1175, 7.8, 9.2, 1.45);
      h += mesa + lipUp + skyTab + lipDn;
    }
    return h;
  }

  // Geschlossene Catmull-Rom-Mittellinie der MX-Strecke (~1,44 km, 1040 Stuetzpunkte -> ~1,38 m Abstand, null Aliasing!)
  function vfMxSplineBauen() {
    const C = VF_MX_CTRL, nC = C.length, sub = 52;
    const raw = [];
    for (let i = 0; i < nC; i++) {
      const p0 = C[(i - 1 + nC) % nC], p1 = C[i], p2 = C[(i + 1) % nC], p3 = C[(i + 2) % nC];
      for (let k = 0; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        raw.push({
          x, z, s: 0, tx: 0, tz: -1, nx: 1, nz: 0, curv: 0,
          hBase: 0, hw: 5.35, bankSign: 0, bankDeg: 0, sx: false,
          isWhoop: false, isLip: false, isLanding: false,
        });
      }
    }
    const N = raw.length;
    let totalS = 0;
    for (let i = 0; i < N; i++) {
      const prev = raw[(i - 1 + N) % N], cur = raw[i], next = raw[(i + 1) % N];
      if (i > 0) totalS += Math.hypot(cur.x - prev.x, cur.z - prev.z);
      cur.s = totalS;
      let dx = next.x - prev.x, dz = next.z - prev.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      cur.tx = dx; cur.tz = dz;
      // Rechts-Normale in (x, z) mit Blick (tx, tz): rechts = (-tz, tx)
      cur.nx = -dz; cur.nz = dx;
    }
    totalS += Math.hypot(raw[0].x - raw[N - 1].x, raw[0].z - raw[N - 1].z);

    // Kruemmung berechnen -> automatische 34°-42° Anlieger-Berms an der Kurvenaussenseite!
    for (let i = 0; i < N; i++) {
      const a = raw[(i - 6 + N) % N], b = raw[(i + 6) % N];
      const ds = Math.max(2, Math.hypot(b.x - a.x, b.z - a.z));
      const cross = a.tx * b.tz - a.tz * b.tx;
      raw[i].curv = cross / ds;
    }
    const sm = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let d = -10; d <= 10; d++) acc += raw[(i + d + N) % N].curv;
      sm[i] = acc / 21;
    }

    const whoopPts = [];
    let wxMin = Infinity, wxMax = -Infinity, wzMin = Infinity, wzMax = -Infinity;
    for (let i = 0; i < N; i++) {
      const p = raw[i], s = p.s, u = s / totalS;
      p.curv = sm[i];
      const absK = Math.abs(p.curv);
      p.sx = (u >= 0.49 && u <= 0.75);
      p.hw = p.sx ? 4.65 : 5.35;
      // Startgatter-Zone (s < 24 m) strikt eben halten fuer sauberen 12-Gate-Start!
      const startFlat = vfMxSmooth((s - 18) / 14) * (1 - vfMxSmooth((s - (totalS - 14)) / 14));
      if (absK > 0.0075 && startFlat > 0.01) {
        const bankF = vfMxSmooth((absK - 0.0075) / 0.020) * startFlat;
        p.bankSign = p.curv < 0 ? 1 : -1;
        p.bankDeg = (p.sx ? 42.0 : 37.5) * bankF;
      }

      if (s >= VF_MX_WHOOP_S0 && s <= VF_MX_WHOOP_S1) p.isWhoop = true;
      if (s >= 874 && s <= 928) p.isWhoop = true;
      if (s >= VF_MX_WHOOP_S0 - 6 && s <= VF_MX_WHOOP_S1 + 6) {
        whoopPts.push(p);
        const padW = p.hw + 4.5;
        if (p.x - padW < wxMin) wxMin = p.x - padW;
        if (p.x + padW > wxMax) wxMax = p.x + padW;
        if (p.z - padW < wzMin) wzMin = p.z - padW;
        if (p.z + padW > wzMax) wzMax = p.z + padW;
      }
      p.hBase = vfMxTrackProfileH(s, true);
    }

    // Exakte geometrische Ableitung von isLip (Absprungflanke bis Kuppe) & isLanding (Landeflanke) fuer Pre-Load & Flow-Boost!
    for (let i = 0; i < N; i++) {
      const p = raw[i];
      if (p.isWhoop) continue;
      const prev = raw[(i - 2 + N) % N], next = raw[(i + 2) % N], next2 = raw[(i + 4) % N];
      const ds = Math.max(0.5, Math.hypot(next.x - prev.x, next.z - prev.z));
      const slope = (next.hBase - prev.hBase) / ds;
      const dsFwd = Math.max(0.5, Math.hypot(next2.x - p.x, next2.z - p.z));
      const slopeFwd = (next2.hBase - p.hBase) / dsFwd;
      if (p.hBase > 0.35 && ((slope > 0.14) || (slope > 0.04 && slopeFwd < slope - 0.08 && p.hBase > 1.0))) {
        p.isLip = true;
      }
      if (p.hBase > 0.18 && slope < -0.10) {
        p.isLanding = true;
      }
    }

    return { pts: raw, totalS, whoopPts, whoopBox: [wxMin, wxMax, wzMin, wzMax] };
  }

  // ---- Zone D: Aeusserer Wald-Enduro-Loop (dunkler Waldboden mat=3 entlang Canyon-Auslaeufer) ----
  function vfMxEnduroBauen() {
    const N = 160, pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = 246 + Math.sin(a * 3 + 0.4) * 14 + Math.cos(a * 5 - 0.8) * 8;
      pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
    return pts;
  }

  // ---- Kern: 512 x 512 Hoehenfeld + PBR-Splat-Gewichte + Spurrillen-Daten ----
  let vfMxCacheDaten = null;

  function vfMxPassBasis(G, stepM, halfM, baseNoise, midNoise, ridgeNoise, NG, heightM) {
    const nScale = (NG - 1) / (G - 1);
    const rInner = 244, rLim2 = rInner * rInner, invRim = 1 / 74;
    for (let iz = 0; iz < G; iz++) {
      const mz = -halfM + iz * stepM, mz2 = mz * mz, amz = Math.abs(mz), rowOff = iz * G;
      const nzF = iz * nScale, nz0 = nzF | 0, nz1 = nz0 < NG - 1 ? nz0 + 1 : nz0, nfz = nzF - nz0, omfz = 1 - nfz;
      const nRow0 = nz0 * NG, nRow1 = nz1 * NG;
      for (let ix = 0; ix < G; ix++) {
        const mx = -halfM + ix * stepM;
        const nxF = ix * nScale, nx0 = nxF | 0, nx1 = nx0 < NG - 1 ? nx0 + 1 : nx0, nfx = nxF - nx0;
        const b00 = baseNoise[nRow0 + nx0], b01 = baseNoise[nRow1 + nx0];
        const nLo = (b00 + (baseNoise[nRow0 + nx1] - b00) * nfx) * omfz + (b01 + (baseNoise[nRow1 + nx1] - b01) * nfx) * nfz;
        const m00 = midNoise[nRow0 + nx0], m01 = midNoise[nRow1 + nx0];
        const nMid = (m00 + (midNoise[nRow0 + nx1] - m00) * nfx) * omfz + (m01 + (midNoise[nRow1 + nx1] - m01) * nfx) * nfz;
        const r2 = mx * mx + mz2;
        const edgeD = Math.max(Math.abs(mx), amz);
        const valleyH = (nLo - 0.5) * 1.35 + (nMid - 0.5) * 0.35;
        if (r2 <= rLim2 && edgeD <= 286) {
          heightM[rowOff + ix] = valleyH;
        } else {
          const g00 = ridgeNoise[nRow0 + nx0], g01 = ridgeNoise[nRow1 + nx0];
          const nRd = (g00 + (ridgeNoise[nRow0 + nx1] - g00) * nfx) * omfz + (g01 + (ridgeNoise[nRow1 + nx1] - g01) * nfx) * nfz;
          let canyonH = 0, rimT = 0;
          if (r2 > rLim2) {
            const r = Math.sqrt(r2);
            // Asymmetrisches Western-USA Canyon-/Butte-Panorama mit markanten Tafelbergen UND offenen Aussichtsscharten
            const ang = Math.atan2(mz, mx);
            const dirBoost = 1.0 + 0.24 * Math.max(0, -Math.sin(ang)) + 0.16 * Math.max(0, -Math.cos(ang));
            const passWave = Math.max(0.28, 0.58 + 0.34 * Math.sin(ang * 3.0 + 0.55) + 0.22 * Math.cos(ang * 5.0 - 0.95) + 0.14 * Math.sin(ang * 7.0 + 2.1));
            rimT = (r - rInner) * invRim;
            rimT = rimT >= 1 ? 1 : rimT * rimT * (3 - 2 * rimT);
            const rawRim = rimT * (22.0 + 24.0 * nLo + 11.0 * nRd) * dirBoost * passWave;
            const terraced = vfMxTerrace(rawRim, 9.0);
            canyonH = terraced * 0.68 + rawRim * 0.32 + (nMid - 0.5) * 3.4 * rimT;
          }
          // Natuerliche konkave Sandstein-Perimeter-Schuessel ab |x|,|z| > 286 m bis +-325 m (KEINE unsichtbare Wand, KEIN Herausfallen!)
          if (edgeD > 286) {
            const rimEdge = vfMxClamp((edgeD - 286) / 39, 0, 1);
            const containRaw = Math.pow(rimEdge, 2.05) * (37.0 + 10.0 * nLo + 5.0 * nRd);
            // Terrassierung nur im unteren/mittleren Bereich; ab rimEdge > 0.55 reine glatte Konkav-Schuessel (>32°), damit Bikes nie am Rand haengen bleiben!
            const terBlend = 0.34 * (1 - vfMxSmooth((rimEdge - 0.35) / 0.35));
            const containTer = vfMxTerrace(containRaw, 10.5) * terBlend + containRaw * (1 - terBlend);
            const diff = canyonH - containTer;
            canyonH = 0.5 * (canyonH + containTer + Math.sqrt(diff * diff + 18.0)) - 2.12;
            rimT = Math.max(rimT, vfMxSmooth(rimEdge * 1.35));
          }
          heightM[rowOff + ix] = valleyH * (1 - rimT * 0.65) + Math.max(0, canyonH);
        }
      }
    }
  }

  function vfMxPassDuenen(G, stepM, halfM, heightM, matArr, wSandArr, rutDirXArr, rutDirZArr, rutStrArr, bermBankArr, flagArr) {
    const ix0 = Math.max(0, Math.floor((-134 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((128 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((120 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((276 + halfM) / stepM));
    const rMax2 = 290 * 290;
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, mz2 = mz * mz, rowOff = iz * G;
      let a = (mz - 120) * (1 / 22); a = a <= 0 ? 0 : (a >= 1 ? 1 : a * a * (3 - 2 * a));
      let b = (276 - mz) * (1 / 24); b = b <= 0 ? 0 : (b >= 1 ? 1 : b * b * (3 - 2 * b));
      const mzA = a * b;
      if (mzA <= 0.005) continue;
      const dz1 = mz - 196, dz12 = dz1 * dz1;
      const dz2 = mz - 190, dz22 = dz2 * dz2;
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        if (mx * mx + mz2 >= rMax2) continue;
        let ax = (mx + 134) * (1 / 22); ax = ax <= 0 ? 0 : (ax >= 1 ? 1 : ax * ax * (3 - 2 * ax));
        let bx = (128 - mx) * (1 / 22); bx = bx <= 0 ? 0 : (bx >= 1 ? 1 : bx * bx * (3 - 2 * bx));
        const dMask = ax * bx * mzA;
        if (dMask <= 0.01) continue;
        // Scharfe aeolische Duenenkaemme + 2 Riesen-Sandbowls + verbindende 90-m-Wuesten-Halfpipe!
        const w1 = Math.sin(mx * 0.050 + mz * 0.028) * 4.0 + Math.cos(mz * 0.064 - mx * 0.022) * 2.8;
        const sCrest = Math.sin(mx * 0.042 - mz * 0.036);
        const crest = 1.0 - Math.sqrt(sCrest * sCrest + 0.06);
        const sharpDune = crest * crest * 2.8;
        let bowlH = 0;
        let bowlBank = 0, bowlLip = false, bowlLand = false, bowlTx = 0, bowlTz = 0;

        // Mega Sand-Bowl West (-44, 196) & Ost (+48, 190) — voll carvebar mit Lippen-Launch & Downslope!
        const bowls = [[-44, dz1, dz12], [48, dz2, dz22]];
        for (let bi = 0; bi < 2; bi++) {
          const dxB = mx - bowls[bi][0], dzB = bowls[bi][1];
          const dB2 = dxB * dxB + bowls[bi][2];
          if (dB2 < 2025) { // r < 45 m
            const br = Math.sqrt(dB2), u = br * (1 / 37);
            if (u < 0.72) {
              bowlH -= 3.1 * (1 - (u / 0.72) * (u / 0.72));
              if (u > 0.36) {
                bowlBank = Math.max(bowlBank, (u - 0.36) / 0.36 * 0.85);
                const invR = 1 / (br || 1);
                bowlTx = -dzB * invR; bowlTz = dxB * invR;
              }
            } else {
              let s1 = (u - 0.72) / 0.28; s1 = s1 >= 1 ? 1 : s1 * s1 * (3 - 2 * s1);
              let s2 = (br - 35.5) / 8.5; s2 = s2 <= 0 ? 0 : (s2 >= 1 ? 1 : s2 * s2 * (3 - 2 * s2));
              bowlH += 8.2 * s1 * (1 - s2);
              if (br <= 36.5) {
                bowlBank = Math.max(bowlBank, 0.92);
                const invR = 1 / (br || 1);
                bowlTx = -dzB * invR; bowlTz = dxB * invR;
                if (br >= 30.5) bowlLip = true;
              } else if (br <= 43.5) {
                bowlLand = true;
              }
            }
          }
        }

        // Verbindende Wuesten-Halfpipe zwischen den beiden Bowls (x = -36..+40, z ~ 193 +- 18 m)!
        if (mx > -38 && mx < 42) {
          const hpX = vfMxSmooth((mx + 38) / 14) * vfMxSmooth((42 - mx) / 14);
          const hpZCenter = 193 - (mx * 0.06);
          const hpDist = Math.abs(mz - hpZCenter);
          if (hpX > 0.01 && hpDist < 26) {
            const hpU = hpDist / 16.5;
            let hpProf = 0;
            if (hpU < 1.0) {
              // Konkaver Halfpipe-Boden + fluessig carvebare 34°-38°-Sandwaende
              hpProf = (-2.4 + 5.6 * Math.pow(hpU, 2.0));
              if (hpU > 0.42) {
                bowlBank = Math.max(bowlBank, ((hpU - 0.42) / 0.58) * 0.88 * hpX);
                bowlTx = 1; bowlTz = -0.06;
              }
              if (hpU > 0.78) bowlLip = true;
            } else {
              const outU = vfMxSmooth((hpDist - 16.5) / 9.5);
              hpProf = 3.2 * (1 - outU);
              if (outU > 0.12 && outU < 0.88) bowlLand = true;
            }
            bowlH = bowlH * (1 - hpX * 0.65) + hpProf * hpX;
          }
        }

        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - dMask) + (2.6 + w1 * (1 - Math.min(0.7, bowlBank * 0.7)) + sharpDune * 0.85 + bowlH) * dMask;
        const sw = Math.round(vfMxClamp((dMask - 0.08) / 0.55, 0, 1) * 255);
        if (sw > wSandArr[idx]) wSandArr[idx] = sw;
        if (dMask > 0.35) matArr[idx] = 2;
        if (dMask > 0.45) {
          if (bowlBank > 0.22) {
            flagArr[idx] |= (VF_MX_FLAG_BERM | VF_MX_FLAG_BOWL);
            const bb = Math.round(vfMxClamp(bowlBank, -1, 1) * 127);
            if (Math.abs(bb) > Math.abs(bermBankArr[idx])) bermBankArr[idx] = bb;
            if (rutStrArr[idx] < 110) {
              rutStrArr[idx] = Math.round(bowlBank * 110);
              rutDirXArr[idx] = Math.round(bowlTx * 127);
              rutDirZArr[idx] = Math.round(bowlTz * 127);
            }
          }
          if (bowlLip) flagArr[idx] |= VF_MX_FLAG_LIP;
          if (bowlLand) flagArr[idx] |= VF_MX_FLAG_LANDING;
        }
      }
    }
  }

  function vfMxPassHillclimb(G, stepM, halfM, heightM, matArr, rutArr, wLoamArr, wSandArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr) {
    const ix0 = Math.max(0, Math.floor((-258 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((-122 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((138 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((278 + halfM) / stepM));
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const hcZ = vfMxSmooth((mz - 138) / 14) * vfMxSmooth((278 - mz) / 18);
      if (hcZ <= 0.005) continue;
      const climbU = vfMxClamp((mz - 148) / 64, 0, 1);
      const descentU = vfMxClamp((mz - 226) / 38, 0, 1);
      const ridgeProfile = climbU < 1
        ? (35.0 * climbU * (0.982 + 0.018 * Math.sin(climbU * Math.PI * 5)))
        : (35.0 * (1 - vfMxSmooth(descentU) * 0.42));
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        const idx = rowOff + ix;
        // Haupt-32-Grad-Hillclimb-Schlucht (x ~ -174 m)
        const hcM = vfMxSmooth((mx + 226) / 22) * vfMxSmooth((-122 - mx) / 22) * hcZ;
        if (hcM > 0.01) {
          const dxC = mx + 174;
          const absDx = Math.abs(dxC);
          const wallBoost = absDx > 14 ? vfMxSmooth((absDx - 14) / 14) * 5.2 * (1 - Math.max(0, (absDx - 34) / 16)) : 0;
          const rutCh = absDx < 9 ? (-0.26 * Math.cos(dxC * 1.25)) : 0;
          const nh = (ridgeProfile + rutCh + wallBoost) * hcM + heightM[idx] * (1 - hcM);
          if (nh > heightM[idx]) heightM[idx] = nh;
          if (hcM > 0.30 && absDx < 14) {
            const chute = 1 - vfMxSmooth((absDx - 8) / 6);
            if (climbU > 0.68) {
              matArr[idx] = 2;
              const sw = Math.round(hcM * chute * 230);
              if (sw > wSandArr[idx]) wSandArr[idx] = sw;
            } else {
              matArr[idx] = 3;
              const lw = Math.round(hcM * chute * 235);
              if (lw > wLoamArr[idx]) wLoamArr[idx] = lw;
            }
            const rr = (hcM * chute * 195) | 0;
            if (rr > rutArr[idx]) rutArr[idx] = rr;
            if (rr > rutStrArr[idx]) {
              rutStrArr[idx] = rr;
              rutDirXArr[idx] = 0;
              rutDirZArr[idx] = 127;
            }
            flagArr[idx] |= VF_MX_FLAG_TRACK;
            if (climbU > 0.88 && climbU < 0.99) flagArr[idx] |= VF_MX_FLAG_LIP;
          }
        }
        // Panorama-Gipfel-Abfahrtsgrat nach West/Nordwest (-180,224 -> -236,162): kein Sackgassen-Gipfel, sondern fluessige Canyon-Abfahrt mit 2 Step-Downs!
        if (mx < -176 && mx > -256 && mz > 150 && mz < 248) {
          // Kurve t = 0 am Gipfel (-178, 224) bis t = 1 am Enduro-Anschluss (-236, 158)
          const t = vfMxClamp((-178 - mx) / 58, 0, 1);
          const zCenter = 224 - t * 66 + Math.sin(t * Math.PI) * 14;
          const distR = Math.abs(mz - zCenter);
          if (distR < 15.5) {
            const lat = 1 - vfMxSmooth((distR - 5.5) / 10.0);
            const endFade = vfMxSmooth(t * 5) * vfMxSmooth((1 - t) * 5);
            const benchM = lat * endFade;
            if (benchM > 0.02) {
              const stepRoll = 1.6 * Math.sin(t * Math.PI * 4) * Math.sin(t * Math.PI);
              const benchH = (34.5 * (1 - vfMxSmooth(t) * 0.78) + 2.2 + stepRoll);
              heightM[idx] = heightM[idx] * (1 - benchM * 0.85) + benchH * (benchM * 0.85);
              if (lat > 0.42) {
                matArr[idx] = 3;
                const lw = Math.round(lat * 225);
                if (lw > wLoamArr[idx]) wLoamArr[idx] = lw;
                flagArr[idx] |= VF_MX_FLAG_TRACK;
                if (t > 0.2 && t < 0.85) flagArr[idx] |= VF_MX_FLAG_LANDING;
              }
            }
          }
        }
      }
    }
  }

  function vfMxPassFmxArena(G, stepM, halfM, heightM, matArr, rutArr, wDirtArr, wLoamArr, wRampArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr) {
    const invS = 1 / stepM;
    const arenaBase = 0.25;
    // 1. Arena-Boden & lange 75-95 m Hochgeschwindigkeits-Anlaeufe (bis z = -214 m!) spiegelglatt planieren!
    const ax0 = Math.max(0, Math.floor((68 + halfM) * invS)), ax1 = Math.min(G - 1, Math.ceil((258 + halfM) * invS));
    const az0 = Math.max(0, Math.floor((-214 + halfM) * invS)), az1 = Math.min(G - 1, Math.ceil((166 + halfM) * invS));
    for (let iz = az0; iz <= az1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      let fz = (mz + 214) * (1 / 12); fz = fz <= 0 ? 0 : (fz >= 1 ? 1 : fz * fz * (3 - 2 * fz));
      let fz2 = (166 - mz) * (1 / 16); fz2 = fz2 <= 0 ? 0 : (fz2 >= 1 ? 1 : fz2 * fz2 * (3 - 2 * fz2));
      const mzA = fz * fz2;
      if (mzA <= 0.005) continue;
      for (let ix = ax0; ix <= ax1; ix++) {
        const mx = -halfM + ix * stepM;
        let fx = (mx - 68) * (1 / 14); fx = fx <= 0 ? 0 : (fx >= 1 ? 1 : fx * fx * (3 - 2 * fx));
        let fx2 = (258 - mx) * (1 / 16); fx2 = fx2 <= 0 ? 0 : (fx2 >= 1 ? 1 : fx2 * fx2 * (3 - 2 * fx2));
        const m = fx * fx2 * mzA;
        if (m <= 0.01) continue;
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - m) + arenaBase * m;
        const dw = Math.round(vfMxClamp((m - 0.12) / 0.55, 0, 1) * 235);
        if (dw > wDirtArr[idx]) wDirtArr[idx] = dw;
        if (m > 0.45) matArr[idx] = 1;
      }
    }
    // 2. 3 gestufte FMX-Stahl-Rampen (18 m / 25 m / 35 m) OHNE flaches Lippen-Plateau!
    //    Exakte Klothoiden-Kurve R.h * u^rExp wird direkt in vfMxBoden + hochaufloesendem Stahl-Deck-Mesh ausgewertet!
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const rExp = R.exp || 2.10;
      const hw = R.w * 0.5;
      const rx0 = Math.max(0, Math.floor((R.x - hw - 1.8 + halfM) * invS)), rx1 = Math.min(G - 1, Math.ceil((R.x + hw + 1.8 + halfM) * invS));
      const rz0 = Math.max(0, Math.floor((R.z0 - 1.0 + halfM) * invS)), rz1 = Math.min(G - 1, Math.ceil((R.z0 + R.len + 2.2 + halfM) * invS));
      for (let iz = rz0; iz <= rz1; iz++) {
        const mz = -halfM + iz * stepM, dzR = mz - R.z0, rowOff = iz * G;
        if (dzR < 0) continue;
        const u = vfMxClamp(dzR / R.len, 0, 1);
        let rampH = 0;
        if (dzR <= R.len) {
          rampH = R.h * Math.pow(u, rExp);
        } else {
          // Steiler rueckwaertiger Abfall hinter der Stahl-Lippe (kein 1,55-m-Flachplateau!)
          const bd = (dzR - R.len) / 1.4;
          rampH = R.h * (1 - vfMxSmooth(bd));
        }
        const rutV = (u * 255) | 0;
        for (let ix = rx0; ix <= rx1; ix++) {
          const dxR = Math.abs(-halfM + ix * stepM - R.x);
          const latM = 1 - vfMxSmooth((dxR - (hw + 0.12)) / 1.15);
          if (latM <= 0.01) continue;
          const idx = rowOff + ix, rh = arenaBase + rampH * latM;
          if (rh > heightM[idx]) heightM[idx] = rh;
          if (dxR <= hw + 0.30 && dzR >= 0 && dzR <= R.len + 0.10) {
            matArr[idx] = 4;
            rutArr[idx] = rutV;
            wRampArr[idx] = Math.round(vfMxClamp(latM * 1.18, 0, 1) * 255);
            rutDirXArr[idx] = 0;
            rutDirZArr[idx] = 127;
            flagArr[idx] |= VF_MX_FLAG_TRACK;
            if (u > 0.35) flagArr[idx] |= VF_MX_FLAG_LIP;
          }
        }
      }
      const zLand0 = R.z0 + R.len + R.gap, halfLW = R.landW * 0.5;
      const lx0 = Math.max(0, Math.floor((R.x - halfLW - 6.5 + halfM) * invS)), lx1 = Math.min(G - 1, Math.ceil((R.x + halfLW + 6.5 + halfM) * invS));
      const lz0 = Math.max(0, Math.floor((zLand0 - 7.5 + halfM) * invS)), lz1 = Math.min(G - 1, Math.ceil((zLand0 + R.landLen + 6.5 + halfM) * invS));
      for (let iz = lz0; iz <= lz1; iz++) {
        const dzL = -halfM + iz * stepM - zLand0, rowOff = iz * G;
        let profL = 0;
        if (dzL < 0) profL = vfMxSmooth((dzL + 7.5) / 7.5);
        else if (dzL < 3.6) profL = 1.0;
        else profL = 0.5 + 0.5 * Math.cos(Math.PI * Math.pow(Math.min(1, (dzL - 3.6) / (R.landLen - 3.6)), 0.86));
        if (profL <= 0.005) continue;
        const onDownslope = dzL >= 2.8 && dzL <= R.landLen - 1.5;
        for (let ix = lx0; ix <= lx1; ix++) {
          const latL = 1 - vfMxSmooth((Math.abs(-halfM + ix * stepM - R.x) - halfLW) / 5.8);
          if (latL <= 0.01) continue;
          const idx = rowOff + ix, lH = arenaBase + R.landH * profL * latL;
          if (lH > heightM[idx]) {
            heightM[idx] = lH;
            if (latL > 0.28 && profL > 0.08) {
              matArr[idx] = 3;
              const lw = Math.round(vfMxClamp(latL * profL * 1.6, 0, 1) * 240);
              if (lw > wLoamArr[idx]) wLoamArr[idx] = lw;
              rutArr[idx] = (profL * 165) | 0;
              flagArr[idx] |= VF_MX_FLAG_TRACK;
              if (onDownslope && latL > 0.45) flagArr[idx] |= VF_MX_FLAG_LANDING;
            }
          }
        }
      }
    }
    // 3. FMX Hip-Jump (mit Lippen-Scheitel-Erhalt + weicher 45°-Downslope-Landung!)
    const hx0 = Math.max(0, Math.floor((94 + halfM) * invS)), hx1 = Math.min(G - 1, Math.ceil((148 + halfM) * invS));
    const hz0 = Math.max(0, Math.floor((12 + halfM) * invS)), hz1 = Math.min(G - 1, Math.ceil((68 + halfM) * invS));
    for (let iz = hz0; iz <= hz1; iz++) {
      const hdz = -halfM + iz * stepM - 36, rowOff = iz * G;
      for (let ix = hx0; ix <= hx1; ix++) {
        const hdx = -halfM + ix * stepM - 118;
        const hAlong = hdx * 0.7071 + hdz * 0.7071, hCross = -hdx * 0.7071 + hdz * 0.7071;
        const idx = rowOff + ix;
        if (hAlong > -12.5 && hAlong < 2.6 && Math.abs(hCross) < 5.8) {
          const lat = 1 - vfMxSmooth((Math.abs(hCross) - 3.4) / 2.4);
          let u = vfMxClamp((hAlong + 12.5) / 12.5, 0, 1);
          let kh = 0;
          if (hAlong <= 0) kh = 3.95 * Math.pow(u, 1.62);
          else if (hAlong <= 0.85) kh = 3.95;
          else kh = 3.95 * (1 - vfMxSmooth((hAlong - 0.85) / 1.75));
          const hh = arenaBase + kh * lat;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (lat > 0.42 && hAlong <= 0.6) {
            matArr[idx] = 4;
            wRampArr[idx] = Math.round(lat * 255);
            flagArr[idx] |= (VF_MX_FLAG_TRACK | (u > 0.45 ? VF_MX_FLAG_LIP : 0));
          }
        } else if (hAlong >= 2.6 && hAlong < 22 && hCross > -11 && hCross < 16) {
          const uA = 1 - Math.abs(hAlong - 11.0) / 10.0, uC = vfMxSmooth((hCross + 6) / 16);
          const hipH = 4.35 * Math.max(0, uA) * (1 - uC * 0.85);
          if (hipH > 0.2) {
            const hh = arenaBase + hipH;
            if (hh > heightM[idx]) heightM[idx] = hh;
            matArr[idx] = 3;
            wLoamArr[idx] = Math.max(wLoamArr[idx], 225);
            flagArr[idx] |= VF_MX_FLAG_TRACK;
            if (hCross > -2 && uA > 0.25) flagArr[idx] |= VF_MX_FLAG_LANDING;
          }
        }
      }
    }
    // 4. Natuerliche Quarterpipe-Wand (8,6 m konkave Lehmwand fuer Riesen-Airs & Wall-Carves!)
    const qx0 = Math.max(0, Math.floor((208 + halfM) * invS)), qx1 = Math.min(G - 1, Math.ceil((248 + halfM) * invS));
    const qz0 = Math.max(0, Math.floor((38 + halfM) * invS)), qz1 = Math.min(G - 1, Math.ceil((118 + halfM) * invS));
    for (let iz = qz0; iz <= qz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const qpZ = vfMxSmooth((mz - 38) / 12) * vfMxSmooth((118 - mz) / 12);
      if (qpZ <= 0.01) continue;
      for (let ix = qx0; ix <= qx1; ix++) {
        const mx = -halfM + ix * stepM;
        const uQ = vfMxClamp((mx - 208) / 17.5, 0, 1);
        const backQ = 1 - vfMxSmooth((mx - 227) / 18);
        const qpH = 8.6 * uQ * uQ * backQ * qpZ;
        if (qpH > 0.1) {
          const idx = rowOff + ix, hh = arenaBase + qpH;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (qpZ > 0.35 && mx < 230) {
            matArr[idx] = 1;
            rutArr[idx] = (uQ * 210) | 0;
            wDirtArr[idx] = Math.max(wDirtArr[idx], Math.round(qpZ * 245));
            if (uQ > 0.62) flagArr[idx] |= VF_MX_FLAG_LIP;
            if (uQ > 0.15 && uQ < 0.72) flagArr[idx] |= VF_MX_FLAG_LANDING;
          }
        }
      }
    }
    // 5. Canyon Step-Up (perfekt getimte 33°-Lippe + Canyon-Schlucht + breites +6,5 m Plateau mit Downslope in die Duenen!)
    const cx0 = Math.max(0, Math.floor((138 + halfM) * invS)), cx1 = Math.min(G - 1, Math.ceil((184 + halfM) * invS));
    const cz0 = Math.max(0, Math.floor((56 + halfM) * invS)), cz1 = Math.min(G - 1, Math.ceil((152 + halfM) * invS));
    for (let iz = cz0; iz <= cz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      for (let ix = cx0; ix <= cx1; ix++) {
        const mx = -halfM + ix * stepM;
        const cLat = vfMxSmooth((mx - 138) / 10) * vfMxSmooth((184 - mx) / 10);
        if (cLat <= 0.01) continue;
        const idx = rowOff + ix;
        if (mz <= 76) {
          const uk = vfMxClamp((mz - 58) / 13.5, 0, 1);
          let kH = 0;
          if (mz <= 71.5) kH = 4.95 * Math.pow(uk, 1.62);
          else if (mz <= 72.4) kH = 4.95;
          else kH = 4.95 * (1 - vfMxSmooth((mz - 72.4) / 3.6));
          const hh = arenaBase + kH * cLat;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (cLat > 0.45 && mz >= 58 && mz <= 72.3) {
            matArr[idx] = 4;
            wRampArr[idx] = Math.round(cLat * 255);
            rutDirXArr[idx] = 0; rutDirZArr[idx] = 127;
            flagArr[idx] |= (VF_MX_FLAG_TRACK | (uk > 0.45 ? VF_MX_FLAG_LIP : 0));
          }
        } else if (mz < 96) {
          heightM[idx] -= 2.4 * Math.sin(((mz - 76) / 20) * Math.PI) * cLat;
        } else {
          const upP = vfMxSmooth((mz - 96) / 8.5);
          const dnP = 1 - vfMxSmooth((mz - 114) / 34);
          const pH = 6.5 * upP * dnP * cLat;
          const hh = arenaBase + pH;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (cLat > 0.32 && pH > 0.25) {
            matArr[idx] = 3;
            wLoamArr[idx] = Math.max(wLoamArr[idx], Math.round(cLat * 235));
            flagArr[idx] |= VF_MX_FLAG_TRACK;
            if (mz >= 104 && mz <= 145) flagArr[idx] |= VF_MX_FLAG_LANDING;
          }
        }
      }
    }
  }

  // ---- NEU: Organische Open-World Free-Roam Connectors (Paddock<->FMX, Warm-Up Tabletop, FMX<->Duenen Sand-Kicker!) ----
  function vfMxPassConnectors(G, stepM, halfM, heightM, matArr, rutArr, wDirtArr, wSandArr, wLoamArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr) {
    const invS = 1 / stepM;
    // Hilfsfunktion: sanfter Lehm-Korridor zwischen (x0,z0) und (x1,z1) mit optionalem Tabletop/Kicker
    function paintTrail(x0, z0, x1, z1, hw, matId, wArr, jumpCfg) {
      const dx = x1 - x0, dz = z1 - z0;
      const L = Math.hypot(dx, dz) || 1;
      const tx = dx / L, tz = dz / L;
      const pad = hw + 5.5;
      const ix0 = Math.max(0, Math.floor((Math.min(x0, x1) - pad + halfM) * invS));
      const ix1 = Math.min(G - 1, Math.ceil((Math.max(x0, x1) + pad + halfM) * invS));
      const iz0 = Math.max(0, Math.floor((Math.min(z0, z1) - pad + halfM) * invS));
      const iz1 = Math.min(G - 1, Math.ceil((Math.max(z0, z1) + pad + halfM) * invS));
      for (let iz = iz0; iz <= iz1; iz++) {
        const mz = -halfM + iz * stepM, rowOff = iz * G;
        for (let ix = ix0; ix <= ix1; ix++) {
          const mx = -halfM + ix * stepM;
          const proj = (mx - x0) * tx + (mz - z0) * tz;
          if (proj < -3 || proj > L + 3) continue;
          const clProj = vfMxClamp(proj, 0, L);
          const dLat = Math.hypot(mx - (x0 + tx * clProj), mz - (z0 + tz * clProj));
          if (dLat > hw + 4.5) continue;
          const latM = 1 - vfMxSmooth((dLat - hw) / 4.2);
          const endM = vfMxSmooth((proj + 3) / 7) * vfMxSmooth((L + 3 - proj) / 7);
          const m = latM * endM;
          if (m <= 0.01) continue;
          const idx = rowOff + ix;
          let baseH = 0.22;
          let jH = 0, isLip = false, isLand = false;
          if (jumpCfg) {
            const jS = proj - jumpCfg.s0;
            if (jS > 0 && jS < jumpCfg.up + jumpCfg.deck + jumpCfg.dn) {
              jH = vfMxTabletop(proj, jumpCfg.s0, jumpCfg.up, jumpCfg.deck, jumpCfg.dn, jumpCfg.h);
              if (jS > jumpCfg.up * 0.42 && jS <= jumpCfg.up + 1.0) isLip = true;
              if (jS >= jumpCfg.up + jumpCfg.deck && jS <= jumpCfg.up + jumpCfg.deck + jumpCfg.dn - 1.0) isLand = true;
            }
          }
          heightM[idx] = heightM[idx] * (1 - m * 0.85) + (baseH + jH) * (m * 0.85) + jH * m * 0.15;
          const wb = Math.round(m * 235);
          if (wb > wArr[idx]) wArr[idx] = wb;
          if (dLat <= hw + 0.6 && m > 0.35) {
            matArr[idx] = matId;
            const rr = Math.round(m * 145);
            if (rr > rutArr[idx]) rutArr[idx] = rr;
            if (rr > rutStrArr[idx]) {
              rutStrArr[idx] = rr;
              rutDirXArr[idx] = Math.round(tx * 127);
              rutDirZArr[idx] = Math.round(tz * 127);
            }
            flagArr[idx] |= VF_MX_FLAG_TRACK;
            if (isLip) flagArr[idx] |= VF_MX_FLAG_LIP;
            if (isLand) flagArr[idx] |= VF_MX_FLAG_LANDING;
          }
        }
      }
    }
    // 1. Paddock <-> FMX Gateway Dirt Transfer (x = 46..94, z = -2, breite 11 m Piste durch das neue Portal!)
    paintTrail(46, -2, 94, -2, 5.5, 1, wDirtArr, null);
    // 2. Paddock Nord -> National Holeshot & FMX Anlauf mit Warm-Up Tabletop (14 m, 2,5 m hoch!)
    paintTrail(44, -28, 62, -138, 4.6, 1, wDirtArr, { s0: 28, up: 7.5, deck: 7.0, dn: 9.5, h: 2.55 });
    paintTrail(62, -138, 106, -162, 5.2, 1, wDirtArr, null);
    // 3. FMX Sued <-> Ost-Sandbowl Transfer-Ruecken mit grossem natuerlichen Sand-Kicker (2,9 m hoch!)
    paintTrail(116, 106, 116, 158, 5.6, 2, wSandArr, { s0: 14, up: 7.8, deck: 6.5, dn: 11.0, h: 2.95 });
    paintTrail(116, 158, 82, 186, 5.8, 2, wSandArr, null);
  }

  function vfMxPassPaddock(G, stepM, halfM, heightM, matArr, rutArr, wPaddockArr) {
    const ix0 = Math.max(0, Math.floor((12 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((60 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((-34 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((44 + halfM) / stepM));
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const pz = vfMxSmooth((mz + 34) / 5) * vfMxSmooth((44 - mz) / 5);
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        const pM = vfMxSmooth((mx - 12) / 5) * vfMxSmooth((60 - mx) / 5) * pz;
        if (pM <= 0.01) continue;
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - pM) + 0.18 * pM;
        const pw = Math.round(vfMxClamp((pM - 0.10) / 0.55, 0, 1) * 255);
        if (pw > wPaddockArr[idx]) wPaddockArr[idx] = pw;
        if (pM > 0.45) { matArr[idx] = 5; rutArr[idx] = 40; }
      }
    }
  }

  function vfMxPassEnduro(G, stepM, halfM, enduro, heightM, matArr, rutArr, wLoamArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr) {
    const eN = enduro.length, pad = 3.8, invStep = 1 / stepM;
    const minD2 = new Float32Array(G * G);
    const bestEi = new Int16Array(G * G);
    const touched = new Int32Array(32000);
    let tCnt = 0;
    for (let i = 0; i < eN; i++) {
      const a = enduro[i], b = enduro[(i + 1) % eN];
      const dx = b.x - a.x, dz = b.z - a.z, invL2 = 1 / (dx * dx + dz * dz || 1);
      const ix0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - pad + halfM) * invStep));
      const ix1 = Math.min(G - 1, Math.ceil((Math.max(a.x, b.x) + pad + halfM) * invStep));
      const iz0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - pad + halfM) * invStep));
      const iz1 = Math.min(G - 1, Math.ceil((Math.max(a.z, b.z) + pad + halfM) * invStep));
      for (let iz = iz0; iz <= iz1; iz++) {
        const mz = -halfM + iz * stepM, rowOff = iz * G;
        for (let ix = ix0; ix <= ix1; ix++) {
          const mx = -halfM + ix * stepM;
          let u = ((mx - a.x) * dx + (mz - a.z) * dz) * invL2;
          if (u < 0) u = 0; else if (u > 1) u = 1;
          const rx = mx - (a.x + dx * u), rz = mz - (a.z + dz * u);
          const d2 = rx * rx + rz * rz;
          if (d2 >= 13.0) continue;
          const idx = rowOff + ix, prev = minD2[idx];
          if (prev === 0) {
            minD2[idx] = d2 + 1e-5; bestEi[idx] = i;
            if (tCnt < touched.length) touched[tCnt++] = idx;
          } else if (d2 + 1e-5 < prev) {
            minD2[idx] = d2 + 1e-5; bestEi[idx] = i;
          }
        }
      }
    }
    for (let k = 0; k < tCnt; k++) {
      const idx = touched[k], d2 = minD2[idx], ei = bestEi[idx];
      const em = 1 - vfMxSmooth((Math.sqrt(d2) - 2.3) / 1.6);
      // Natuerliche Backcountry-Rollers + 3 spassige Enduro-Tabletops/Kicker auf der Nord-/Ost-/West-Canyon-Runde!
      const ang = (ei / eN) * Math.PI * 2;
      let trailJump = 0, isEndLip = false, isEndLand = false;
      const kickerIdx = [14, 112, 134]; // Ost-Nordost, Nordwest-Canyon, Nord-Canyon (abseits FMX/Hillclimb/Track!)
      for (let ki = 0; ki < kickerIdx.length; ki++) {
        const dSeg = ei - kickerIdx[ki];
        if (dSeg >= -1 && dSeg <= 3) {
          const uJ = vfMxClamp((dSeg + 1) / 4, 0, 1);
          trailJump = Math.max(trailJump, 2.15 * Math.sin(uJ * Math.PI));
          if (uJ > 0.18 && uJ < 0.52) isEndLip = true;
          if (uJ > 0.55 && uJ < 0.92) isEndLand = true;
        }
      }
      const roller = trailJump === 0 ? (0.36 * Math.sin(ang * 24.0)) : 0;
      heightM[idx] += em * (-0.20 + roller + trailJump);
      if (em > 0.25 && (matArr[idx] === 0 || matArr[idx] === 3)) {
        const lw = Math.round(em * 245);
        if (lw > wLoamArr[idx]) wLoamArr[idx] = lw;
        if (em > 0.35) matArr[idx] = 3;
        const rr = (em * 185) | 0;
        if (rr > rutArr[idx]) rutArr[idx] = rr;
        if (rr > rutStrArr[idx]) {
          const a = enduro[ei], b = enduro[(ei + 1) % eN];
          const dx = b.x - a.x, dz = b.z - a.z, il = 1 / (Math.hypot(dx, dz) || 1);
          rutStrArr[idx] = rr;
          rutDirXArr[idx] = Math.round(dx * il * 127);
          rutDirZArr[idx] = Math.round(dz * il * 127);
        }
        flagArr[idx] |= VF_MX_FLAG_TRACK;
        if (isEndLip) flagArr[idx] |= VF_MX_FLAG_LIP;
        if (isEndLand) flagArr[idx] |= VF_MX_FLAG_LANDING;
      }
    }
  }

  function vfMxPassMxTrack(G, stepM, halfM, splineObj, heightM, matArr, rutArr, wDirtArr, rutDirXArr, rutDirZArr, rutStrArr, trackQArr, bermBankArr, flagArr) {
    const sPts = splineObj.pts, totalS = splineObj.totalS || 1440;
    const sN = sPts.length, pad = 11.6, invStep = 1 / stepM, N2 = G * G;
    const bestD2 = new Float32Array(N2);
    const bestSi = new Int16Array(N2);
    const bestU = new Float32Array(N2);
    const touched = new Int32Array(82000);
    let tCnt = 0;

    for (let i = 0; i < sN; i++) {
      const a = sPts[i], b = sPts[(i + 1) % sN];
      const ax = a.x, az = a.z, dx = b.x - ax, dz = b.z - az;
      const invL2 = 1 / (dx * dx + dz * dz || 1);
      const ix0 = Math.max(0, Math.floor((Math.min(ax, b.x) - pad + halfM) * invStep));
      const ix1 = Math.min(G - 1, Math.ceil((Math.max(ax, b.x) + pad + halfM) * invStep));
      const iz0 = Math.max(0, Math.floor((Math.min(az, b.z) - pad + halfM) * invStep));
      const iz1 = Math.min(G - 1, Math.ceil((Math.max(az, b.z) + pad + halfM) * invStep));
      for (let iz = iz0; iz <= iz1; iz++) {
        const mz = -halfM + iz * stepM, rowOff = iz * G;
        for (let ix = ix0; ix <= ix1; ix++) {
          const mx = -halfM + ix * stepM;
          let u = ((mx - ax) * dx + (mz - az) * dz) * invL2;
          if (u < 0) u = 0; else if (u > 1) u = 1;
          const rx = mx - (ax + dx * u), rz = mz - (az + dz * u);
          const d2 = rx * rx + rz * rz;
          if (d2 >= 125.0) continue;
          const idx = rowOff + ix, prev = bestD2[idx];
          if (prev === 0) {
            bestD2[idx] = d2 + 1e-5;
            bestSi[idx] = i;
            bestU[idx] = u;
            if (tCnt < touched.length) touched[tCnt++] = idx;
          } else if (d2 + 1e-5 < prev) {
            bestD2[idx] = d2 + 1e-5;
            bestSi[idx] = i;
            bestU[idx] = u;
          }
        }
      }
    }

    // 3 parallele gefraeste Spurrillen in Berms (inside / mid / high outer rail) + sanftes Splat-Blending!
    for (let k = 0; k < tCnt; k++) {
      const idx = touched[k], si = bestSi[idx];
      const iz = (idx / G) | 0, ix = idx - iz * G;
      const mx = -halfM + ix * stepM, mz = -halfM + iz * stepM;
      const u = bestU[idx];
      const a = sPts[si], b = sPts[(si + 1) % sN];
      const bestHw = a.hw + (b.hw - a.hw) * u;
      const bestD = Math.sqrt(bestD2[idx]);
      if (bestD >= bestHw + 5.6) continue;

      const px = a.x + (b.x - a.x) * u, pz = a.z + (b.z - a.z) * u;
      const tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u;
      const tLen = Math.hypot(tx, tz) || 1;
      const utx = tx / tLen, utz = tz / tLen;
      const nx = a.nx + (b.nx - a.nx) * u, nz = a.nz + (b.nz - a.nz) * u;
      const bestQ = ((mx - px) * nx + (mz - pz) * nz) / (Math.hypot(nx, nz) || 1);
      const qNorm = vfMxClamp(bestQ / bestHw, -1.5, 1.5);
      // Exakte analytische Profilauswertung bei Bogenlaenge sExact (scharfe Doubles/Dragonback; 12-Wave Whoops analytisch in vfMxBoden!)
      const sNext = (si + 1 < sN) ? b.s : totalS;
      const sExact = a.s + (sNext - a.s) * u;
      const bestH = vfMxTrackProfileH(sExact, false);
      const bestBankDeg = a.bankDeg + (b.bankDeg - a.bankDeg) * u;
      let tb = (bestD - bestHw) / 5.4;
      const trackBlend = 1 - (tb <= 0 ? 0 : (tb >= 1 ? 1 : tb * tb * (3 - 2 * tb)));

      let bermH = 0;
      let rutDip = 0;
      let rutStr = 0;
      const isBerm = bestBankDeg > 4.0 && a.bankSign !== 0;

      if (bestBankDeg > 1.5 && a.bankSign !== 0) {
        const outSide = bestQ * a.bankSign;
        const outNorm = outSide / bestHw;
        const bankW = vfMxSmooth((bestBankDeg - 3.0) / 14.0);
        if (outSide > -1.2) {
          // Echte tief konkave 34°-42° MX-Anlieger-Fangschuessel + +0,32 m Aussen-Catch-Lip!
          const bu = vfMxClamp((outSide + 1.2) / (bestHw + 1.8), 0, 1);
          const tanB = Math.tan(bestBankDeg * 0.01745329);
          let bd = outSide > (bestHw + 0.55) ? (outSide - (bestHw + 0.55)) / 5.0 : 0;
          const backDrop = bd <= 0 ? 1 : (bd >= 1 ? 0 : 1 - bd * bd * (3 - 2 * bd));
          const bowlShape = bu * bu * (0.55 + 0.45 * bu);
          const lipD = (outSide - (bestHw + 0.25)) / 0.95;
          const catchLip = (lipD * lipD < 5.0 ? Math.exp(-lipD * lipD) : 0) * 0.32 * bankW;
          bermH = (tanB * (bestHw * 0.74) * bowlShape + catchLip) * backDrop;
        }
        // 3 breitere, aliasing-freie parallele Berm-Spurrillen: Inside-Tech (-0.48), Mid-Pocket (+0.04), High-Rail (+0.54)!
        if (bestD < bestHw * 1.06) {
          const dIn = (outNorm + 0.48) * 3.85, dMd = (outNorm - 0.04) * 3.65, dOu = (outNorm - 0.54) * 3.55;
          const dG1 = (outNorm + 0.22) * 6.25, dG2 = (outNorm - 0.30) * 6.25;
          const rIn  = dIn * dIn < 6 ? Math.exp(-dIn * dIn) : 0;
          const rMid = dMd * dMd < 6 ? Math.exp(-dMd * dMd) : 0;
          const rOut = dOu * dOu < 6 ? Math.exp(-dOu * dOu) : 0;
          const ridge1 = dG1 * dG1 < 6 ? Math.exp(-dG1 * dG1) : 0;
          const ridge2 = dG2 * dG2 < 6 ? Math.exp(-dG2 * dG2) : 0;
          const rutPeak = Math.max(rIn * 0.85, Math.max(rMid, rOut * 1.05));
          rutDip = (-0.15 * rIn - 0.18 * rMid - 0.20 * rOut + 0.055 * (ridge1 + ridge2)) * bankW;
          rutStr = Math.max(rutStr, rutPeak * (0.45 + 0.55 * bankW));
        }
      }

      // Geraden: zwei natuerlich ausgefahrene Haupt-Spurrillen + dezente Randkante
      if (bestD < bestHw * 1.04) {
        const strW = 1 - vfMxSmooth((bestBankDeg - 5.0) / 14.0);
        if (strW > 0.01) {
          const dL = (qNorm + 0.34) * 5.56, dR = (qNorm - 0.34) * 5.56, dC = qNorm * 6.25;
          const rL = dL * dL < 6 ? Math.exp(-dL * dL) : 0;
          const rR = dR * dR < 6 ? Math.exp(-dR * dR) : 0;
          const rC = dC * dC < 6 ? Math.exp(-dC * dC) * 0.55 : 0;
          const sPeak = Math.max(rL, Math.max(rR, rC));
          const dCr = qNorm * 7.14;
          rutDip += (-0.09 * (rL + rR) + 0.03 * (dCr * dCr < 6 ? Math.exp(-dCr * dCr) : 0)) * strW;
          rutStr = Math.max(rutStr, sPeak * 0.72 * strW);
        }
        // Kleine Erdkante am aeusseren Streckenrand fuer organische MX-Optik
        const dRim = (Math.abs(qNorm) - 1.04) * 7.14;
        if (dRim * dRim < 6) rutDip += Math.exp(-dRim * dRim) * 0.16;
      }

      const trH = 0.16 + bestH + bermH + rutDip;
      heightM[idx] = heightM[idx] * (1 - trackBlend) + trH * trackBlend;

      // Kontinuierliche PBR-Splat-Gewichtung (weicher Uebergang Lehm -> Trockengras ohne Dreiecks-Stufen!)
      const dirtW = 1 - vfMxSmooth((bestD - (bestHw - 0.3)) / 2.5);
      const dwByte = Math.round(dirtW * 255);
      if (dwByte > wDirtArr[idx]) wDirtArr[idx] = dwByte;

      if (bestD < bestHw + 1.05) {
        matArr[idx] = 1;
        const baseVisRut = 1 - Math.min(1, bestD / bestHw) * 0.45;
        const rr = Math.min(255, Math.round((baseVisRut * 0.45 + rutStr * 0.55) * 245));
        if (rr > rutArr[idx]) rutArr[idx] = rr;
        const rsByte = Math.min(255, Math.round(rutStr * 255));
        if (rsByte >= rutStrArr[idx] || !(flagArr[idx] & VF_MX_FLAG_TRACK)) {
          rutStrArr[idx] = Math.max(rutStrArr[idx], rsByte);
          rutDirXArr[idx] = Math.round(utx * 127);
          rutDirZArr[idx] = Math.round(utz * 127);
          trackQArr[idx] = Math.round(vfMxClamp(qNorm, -1, 1) * 127);
        }
        let fl = VF_MX_FLAG_TRACK;
        if (a.isWhoop || b.isWhoop) fl |= VF_MX_FLAG_WHOOP;
        if (a.isLip || b.isLip) fl |= VF_MX_FLAG_LIP;
        if (a.isLanding || b.isLanding) fl |= VF_MX_FLAG_LANDING;
        if (isBerm) {
          fl |= VF_MX_FLAG_BERM;
          bermBankArr[idx] = Math.round(vfMxClamp((bestBankDeg / 42.0) * a.bankSign, -1, 1) * 127);
        }
        flagArr[idx] |= fl;
      }
    }
  }

  function vfMxTerrainDatenBauen() {
    if (vfMxCacheDaten) return vfMxCacheDaten;
    const G = VF_MX_GRID, N2 = G * G;
    const heightM = new Float32Array(N2);
    const matArr = new Uint8Array(N2);
    const rutArr = new Uint8Array(N2);
    // Kontinuierliche PBR-Splat-Gewichte (0..255) & Spurrillen-/Track-Telemetrie
    const wDirtArr = new Uint8Array(N2);
    const wSandArr = new Uint8Array(N2);
    const wLoamArr = new Uint8Array(N2);
    const wRampArr = new Uint8Array(N2);
    const wPaddockArr = new Uint8Array(N2);
    const rutDirXArr = new Int8Array(N2);
    const rutDirZArr = new Int8Array(N2);
    const rutStrArr = new Uint8Array(N2);
    const trackQArr = new Int8Array(N2);
    const bermBankArr = new Int8Array(N2);
    const flagArr = new Uint8Array(N2);

    const stepM = VF_MX_SIZE_M / (G - 1);
    const halfM = VF_MX_HALF_M;

    // 64 x 64 Vorberechnung des grossflaechigen Canyon-/Mesa-Rauschens (~4 ms!)
    const NG = 64, nStep = VF_MX_SIZE_M / (NG - 1);
    const baseNoise = new Float32Array(NG * NG);
    const midNoise = new Float32Array(NG * NG);
    const ridgeNoise = new Float32Array(NG * NG);
    for (let j = 0; j < NG; j++) {
      const mz = -halfM + j * nStep, ro = j * NG;
      for (let i = 0; i < NG; i++) {
        const mx = -halfM + i * nStep;
        baseNoise[ro + i] = vfMxFbm(mx * 0.0082 + 7.1, mz * 0.0082 - 3.4);
        midNoise[ro + i] = vfMxNoise2(mx * 0.032 - 5.2, mz * 0.032 + 9.8);
        const rn = vfMxNoise2(mx * 0.015 + 21.4, mz * 0.015 - 14.2);
        ridgeNoise[ro + i] = 1.0 - Math.abs(rn * 2.0 - 1.0); // scharfe Gebirgsgrate!
      }
    }

    const spline = vfMxSplineBauen();
    const enduro = vfMxEnduroBauen();

    vfMxPassBasis(G, stepM, halfM, baseNoise, midNoise, ridgeNoise, NG, heightM);
    vfMxPassDuenen(G, stepM, halfM, heightM, matArr, wSandArr, rutDirXArr, rutDirZArr, rutStrArr, bermBankArr, flagArr);
    vfMxPassHillclimb(G, stepM, halfM, heightM, matArr, rutArr, wLoamArr, wSandArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassFmxArena(G, stepM, halfM, heightM, matArr, rutArr, wDirtArr, wLoamArr, wRampArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassPaddock(G, stepM, halfM, heightM, matArr, rutArr, wPaddockArr);
    vfMxPassConnectors(G, stepM, halfM, heightM, matArr, rutArr, wDirtArr, wSandArr, wLoamArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassEnduro(G, stepM, halfM, enduro, heightM, matArr, rutArr, wLoamArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassMxTrack(G, stepM, halfM, spline, heightM, matArr, rutArr, wDirtArr, rutDirXArr, rutDirZArr, rutStrArr, trackQArr, bermBankArr, flagArr);

    // ~1.850 organisch gruppierte warme aride Kiefern, Zypressen & Wacholder/Chaparral-Buesche (BIOM-FIX: KEINE europaeischen Birken/Linden
    // neben Arizona-Saguaro-Kakteen! 4-Tupel [xW, zW, hW, artIdx] mit artIdx in {3=Bergkiefer, 4=Zypresse, 5=Kiefer, 6=Wacholder/Chaparral}!)
    const baeumeOrte = [];
    const tCell = 6.5;
    const tGridW = Math.ceil(VF_MX_SIZE_M / tCell);
    const tBuckets = new Map();
    function tryAddTree(tx, tz, minSpace, seedIdx) {
      if (Math.abs(tx) > 317 || Math.abs(tz) > 317) return false;
      // Aktive Fahrzonen strikt frei halten: Hillclimb+Abfahrt, FMX+90m-Anlauf, Paddock+Nord-Connector, Duenen-Bowls
      if (tx > -256 && tx < -122 && tz > 134 && tz < 278) return false;
      if (tx > 60 && tx < 262 && tz > -214 && tz < 172) return false;
      if (tx > -26 && tx < 68 && tz > -148 && tz < 56) return false;
      if (tx > -134 && tx < 130 && tz > 120 && tz < 274) return false;
      const ix = vfMxClamp(Math.round((tx + VF_MX_HALF_M) / stepM), 1, G - 2);
      const iz = vfMxClamp(Math.round((tz + VF_MX_HALF_M) / stepM), 1, G - 2);
      const ci = iz * G + ix;
      if (matArr[ci] !== 0 || (flagArr[ci] & VF_MX_FLAG_TRACK)) return false;
      if (wDirtArr[ci] > 24 || wSandArr[ci] > 35 || wPaddockArr[ci] > 20 || wRampArr[ci] > 10) return false;
      // Keine Baeume auf steilen Felswaenden (> 38 Grad)
      const dhx = (heightM[ci + 1] - heightM[ci - 1]) / (2 * stepM);
      const dhz = (heightM[ci + G] - heightM[ci - G]) / (2 * stepM);
      if (dhx * dhx + dhz * dhz > 0.60) return false;
      // Abstand zu allen Strecken-Stuetzpunkten (>= 13,5 m) & Enduro-Trail (>= 6,8 m) pruefen!
      const sp = spline.pts;
      for (let j = 0; j < sp.length; j += 4) {
        const dx = tx - sp[j].x, dz = tz - sp[j].z;
        if (dx * dx + dz * dz < 182) return false;
      }
      for (let j = 0; j < enduro.length; j += 2) {
        const dx = tx - enduro[j].x, dz = tz - enduro[j].z;
        if (dx * dx + dz * dz < 46) return false;
      }
      // Mindestabstand zu Nachbarbaeumen (natuerliche Kronengruppen ohne Ueberlappungs-Wand)
      const gx = Math.floor((tx + VF_MX_HALF_M) / tCell);
      const gz = Math.floor((tz + VF_MX_HALF_M) / tCell);
      const ms2 = minSpace * minSpace;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const arr = tBuckets.get((gz + dz) * tGridW + (gx + dx));
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const ox = tx - arr[k][0], oz = tz - arr[k][1];
            if (ox * ox + oz * oz < ms2) return false;
          }
        }
      }
      const key = gz * tGridW + gx;
      let bkt = tBuckets.get(key);
      if (!bkt) { bkt = []; tBuckets.set(key, bkt); }
      bkt.push([tx, tz]);
      // Arides Westkuesten-/Canyon-Biom: im Sued-/Wuestensektor (tz > 105) NUR niedriger Wacholder/Chaparral-Busch (art=6, hW < 10.6 -> kompatibel mit 60r!),
      // im Nord-/Huegelland warme Ponderosa-Kiefern (5), Zypressen (4), Bergkiefern (3) & Wacholder (6)!
      const rSp = vfMxHash2(seedIdx | 0, 71);
      const rH = vfMxHash2(seedIdx | 0, 89);
      let artIdx, hW;
      if (tz > 105) {
        artIdx = 6;
        hW = 6.4 + rH * 4.2;
      } else if (rSp < 0.28) {
        artIdx = 6;
        hW = 6.8 + rH * 4.0;
      } else if (rSp < 0.64) {
        artIdx = 5; // Ponderosa-Kiefer
        hW = 14.5 + rH * 9.5;
      } else if (rSp < 0.86) {
        artIdx = 4; // Schlanke Zypresse
        hW = 13.0 + rH * 7.5;
      } else {
        artIdx = 3; // Bergkiefer
        hW = 14.0 + rH * 8.5;
      }
      baeumeOrte.push([tx * VF_MX_MASSSTAB, tz * VF_MX_MASSSTAB, hW, artIdx]);
      return true;
    }
    // Pass 1: Innenbereich & sanfte Canyon-Huegel (organische Kiefern-/Zypressen-/Wacholder-Haine + sonnige Lichtungen, ~900!)
    for (let i = 0; i < 9500 && baeumeOrte.length < 900; i++) {
      const a = (i * 2.3999632) % (Math.PI * 2);
      const r = 22 + Math.sqrt(vfMxHash2(i, 43)) * 228;
      const tx = Math.cos(a) * r, tz = Math.sin(a) * r;
      const grove = vfMxFbm(tx * 0.015 + 3.7, tz * 0.015 - 8.2);
      if (grove < 0.40 && vfMxHash2(i, 59) > 0.18) continue;
      tryAddTree(tx, tz, grove > 0.58 ? 5.2 : 6.6, i);
    }
    // Pass 2: Dichter umlaufender Kiefern-/Wacholder-Horizont & Canyon-Huegelketten (fuellt bis ~1.850!)
    for (let i = 0; i < 12000 && baeumeOrte.length < 1850; i++) {
      const a = (i * 2.3999632 + 0.37) % (Math.PI * 2);
      const band = 182 + vfMxHash2(i, 17) * 128;
      const tx = Math.cos(a) * band, tz = Math.sin(a) * band;
      tryAddTree(tx, tz, 4.9, 10000 + i);
    }

    vfMxCacheDaten = {
      G, stepM, heightM, matArr, rutArr,
      wDirtArr, wSandArr, wLoamArr, wRampArr, wPaddockArr,
      rutDirXArr, rutDirZArr, rutStrArr, trackQArr, bermBankArr, flagArr,
      spline, enduro, baeumeOrte,
    };
    return vfMxCacheDaten;
  }

  // Zonen-Zuordnung fuer Telemetrie, Selftests & Debugging (reine Datenfunktion, KEIN HUD-Overlay!)
  function vfMxZoneId(mx, mz, fl, mat) {
    if (mx >= 12 && mx <= 62 && mz >= -36 && mz <= 46) return 'paddock';
    if (mx >= 68 && mx <= 258 && mz >= -206 && mz <= 162) return 'fmx';
    if (mx >= -254 && mx <= -124 && mz >= 136 && mz <= 278) return 'hillclimb';
    if (mx >= -134 && mx <= 128 && mz >= 120 && mz <= 276 && (mat === 2 || (fl & VF_MX_FLAG_BOWL))) return 'dunes';
    if (fl & VF_MX_FLAG_TRACK) {
      if (mx >= -156 && mx <= -44 && mz >= -124 && mz <= 40) return 'sx';
      return 'track';
    }
    return 'canyon';
  }
  const VF_MX_ZONEN_NAMEN = {
    paddock: 'Pro Factory Paddock',
    track: 'Outdoor National MX',
    sx: 'Supercross Infield',
    fmx: 'FMX Freestyle Arena',
    dunes: 'Desert Sand Dunes & Bowls',
    hillclimb: 'Canyon 32° Hillclimb',
    canyon: 'Canyon & Enduro Foothills',
  };

  // ---- O(1) Bilineare + Analytische (12-Wave Whoops & Clothoid FMX-Rampen) Hoehen-, Normalen-, Belags- & Spurrillen-Abfrage ----
  // Rueckgabe 100% abwaertskompatibel ({ z, zM, nx, ny, nz, mat, rut, rutDirX, rutDirZ, rutStrength, onTrack, isWhoop, isLip })
  // + erweiterte Open-World-Fahrphysik-Felder: { h, flags, isBerm, isLanding, bermBank, edgeFactor, edgeDirX, edgeDirZ, zone }
  function vfMxWhoopAnalyticAt(D, mx, mz) {
    const sp = D.spline;
    if (!sp || !sp.whoopBox || !sp.whoopPts || sp.whoopPts.length < 2) return null;
    const wb = sp.whoopBox;
    if (mx < wb[0] || mx > wb[1] || mz < wb[2] || mz > wb[3]) return null;
    const pts = sp.whoopPts, n = pts.length;
    let bestD2 = 1e9, bestI = -1, bestU = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      let u = ((mx - a.x) * dx + (mz - a.z) * dz) / l2;
      if (u < 0) u = 0; else if (u > 1) u = 1;
      const rx = mx - (a.x + dx * u), rz = mz - (a.z + dz * u);
      const d2 = rx * rx + rz * rz;
      if (d2 < bestD2) { bestD2 = d2; bestI = i; bestU = u; }
    }
    if (bestI < 0) return null;
    const a = pts[bestI], b = pts[bestI + 1];
    const hw = a.hw + (b.hw - a.hw) * bestU;
    const d = Math.sqrt(bestD2);
    if (d >= hw + 3.4) return null;
    const sW = a.s + (b.s - a.s) * bestU;
    if (sW <= VF_MX_WHOOP_S0 || sW >= VF_MX_WHOOP_S1) return null;
    const px = a.x + (b.x - a.x) * bestU, pz = a.z + (b.z - a.z) * bestU;
    const tx0 = a.tx + (b.tx - a.tx) * bestU, tz0 = a.tz + (b.tz - a.tz) * bestU;
    const tl = Math.hypot(tx0, tz0) || 1;
    const tx = tx0 / tl, tz = tz0 / tl;
    const nx = -tz, nz = tx;
    const q = (mx - px) * nx + (mz - pz) * nz;
    const aq = Math.abs(q);
    const tLat = vfMxClamp((aq - hw) / 3.4, 0, 1);
    const latM = 1 - tLat * tLat * (3 - 2 * tLat);
    if (latM <= 1e-4) return null;
    const dLatDq = (aq > hw && aq < hw + 3.4) ? (-6 * tLat * (1 - tLat) / 3.4) * Math.sign(q || 1) : 0;
    const ev = vfMxWhoopWaveEval(sW);
    const wH = ev.h * latM;
    const dhds = ev.dhds * latM;
    const dhdq = ev.h * dLatDq;
    return {
      wH,
      dhdx: dhds * tx + dhdq * nx,
      dhdz: dhds * tz + dhdq * nz,
      onStrip: aq <= hw + 0.8,
      env: ev.env * latM,
    };
  }

  function vfMxFmxRampAnalyticAt(mx, mz) {
    if (mx < 98 || mx > 210 || mz < -128 || mz > -94) return null;
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const hw = R.w * 0.5;
      const dx = mx - R.x, adx = Math.abs(dx);
      const dz = mz - R.z0;
      if (dz >= -0.05 && dz <= R.len + 0.04 && adx <= hw + 0.45) {
        const u = vfMxClamp(dz / R.len, 0, 1);
        const rExp = R.exp || 2.10;
        const tLat = vfMxClamp((adx - (hw + 0.08)) / 0.37, 0, 1);
        const latM = 1 - tLat * tLat * (3 - 2 * tLat);
        if (latM <= 1e-4) continue;
        const rampCore = R.h * Math.pow(u, rExp);
        const zM = 0.25 + rampCore * latM;
        const dhdz = (R.h * rExp / R.len) * Math.pow(Math.max(1e-4, u), rExp - 1) * latM;
        const dLatDx = (adx > hw + 0.08 && adx < hw + 0.45) ? (-6 * tLat * (1 - tLat) / 0.37) * Math.sign(dx || 1) : 0;
        const dhdx = rampCore * dLatDx;
        return { zM, dhdx, dhdz, u, onDeck: adx <= hw + 0.12 && dz >= 0 && dz <= R.len };
      }
    }
    return null;
  }

  function vfMxBoden(x, y) {
    const D = vfMxTerrainDatenBauen();
    const s = VF_MX_MASSSTAB;
    const mx = (Number.isFinite(x) ? x : 0) / s;
    const mz = (Number.isFinite(y) ? y : 0) / s;
    const gx = Math.max(0, Math.min(D.G - 1.001, (mx + VF_MX_HALF_M) / D.stepM));
    const gz = Math.max(0, Math.min(D.G - 1.001, (mz + VF_MX_HALF_M) / D.stepM));
    const ix = gx | 0, iz = gz | 0;
    const fx = gx - ix, fz = gz - iz;
    const G = D.G, H = D.heightM;
    const i00 = iz * G + ix, i10 = i00 + 1, i01 = i00 + G, i11 = i01 + 1;
    const h00 = H[i00], h10 = H[i10], h01 = H[i01], h11 = H[i11];
    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    let zM = h0 + (h1 - h0) * fz;

    // Analytischer Gradient -> exakte Flaechennormale
    let dhdx = ((h10 - h00) * (1 - fz) + (h11 - h01) * fz) / D.stepM;
    let dhdz = ((h01 - h00) * (1 - fx) + (h11 - h10) * fx) / D.stepM;

    const mi = (fz > 0.5 ? iz + 1 : iz) * G + (fx > 0.5 ? ix + 1 : ix);
    let fl = D.flagArr[mi] | 0;
    let mat = D.matArr[mi] | 0;
    let rutVal = (D.rutArr[mi] || 0) / 255;
    let rdx = (D.rutDirXArr[mi] || 0) / 127;
    let rdz = (D.rutDirZArr[mi] || 0) / 127;

    // 1. Analytisches 12-Wellen-Pro-Whoops Overlay (null Nyquist-Aliasing, 100% exakte Wellenflanken & Normalen!)
    const wh = vfMxWhoopAnalyticAt(D, mx, mz);
    if (wh) {
      zM += wh.wH;
      dhdx += wh.dhdx;
      dhdz += wh.dhdz;
      if (wh.onStrip) fl |= (VF_MX_FLAG_TRACK | VF_MX_FLAG_WHOOP);
    }

    // 2. Analytisches Klothoiden-FMX-Stahlrampen-Overlay (exakt R.h * u^rExp bis dz = R.len, NULL Flachplateau!)
    const fr = vfMxFmxRampAnalyticAt(mx, mz);
    if (fr && fr.zM >= zM - 0.15) {
      zM = fr.zM;
      dhdx = fr.dhdx;
      dhdz = fr.dhdz;
      if (fr.onDeck) {
        mat = 4;
        rutVal = fr.u;
        rdx = 0; rdz = 1;
        fl |= VF_MX_FLAG_TRACK | (fr.u > 0.35 ? VF_MX_FLAG_LIP : 0);
      }
    }

    const invL = 1 / Math.hypot(-dhdx, 1, -dhdz);
    const nx = -dhdx * invL, ny = invL, nz = -dhdz * invL;

    const rLen = Math.hypot(rdx, rdz);
    const edgeD = Math.max(Math.abs(mx), Math.abs(mz));
    const edgeFactor = edgeD > 286 ? vfMxClamp((edgeD - 286) / 38, 0, 1) : 0;
    const cLen = Math.hypot(mx, mz) || 1;
    return {
      z: zM * s,
      zM,
      h: zM,
      nx, ny, nz,
      mat,
      flags: fl,
      rut: rutVal,
      rutDirX: rLen > 0.1 ? rdx / rLen : 0,
      rutDirZ: rLen > 0.1 ? rdz / rLen : 0,
      rutStrength: (D.rutStrArr[mi] || 0) / 255,
      onTrack: !!(fl & VF_MX_FLAG_TRACK),
      isWhoop: !!(fl & VF_MX_FLAG_WHOOP),
      isLip: !!(fl & VF_MX_FLAG_LIP),
      isBerm: !!(fl & VF_MX_FLAG_BERM),
      isLanding: !!(fl & VF_MX_FLAG_LANDING),
      bermBank: (D.bermBankArr[mi] || 0) / 127,
      edgeFactor,
      edgeDirX: edgeFactor > 0 ? (-mx / cLen) : 0,
      edgeDirZ: edgeFactor > 0 ? (-mz / cLen) : 0,
      zone: vfMxZoneId(mx, mz, fl, mat),
    };
  }

  // Export der 8 Stadium-Flutlichtmasten in Weltkoordinaten fuer 60k5-streckenlicht.js (echtes Nacht-Flutlicht!)
  function vfMxLampenListe() {
    const s = VF_MX_MASSSTAB;
    return VF_MX_FLOOD_TOWERS.map((tw) => {
      const gY = vfMxBoden(tw.x * s, tw.z * s).zM;
      const headY = gY + 20.55;
      const fx = -Math.sin(tw.yaw), fz = Math.cos(tw.yaw);
      return {
        x: tw.x * s,
        y: headY * s,
        z: tw.z * s,
        groundY: gY * s,
        xM: tw.x,
        yM: headY,
        zM: tw.z,
        yaw: tw.yaw,
        dirX: fx,
        dirZ: fz,
        targetX: (tw.x + fx * 34) * s,
        targetZ: (tw.z + fz * 34) * s,
        radius: 44 * s,
        color: [1.0, 0.95, 0.86],
        intensity: 0.72,
      };
    });
  }

  // Reiner Daten-Helper fuer Selftests & Telemetrie (keinerlei HUD-/Trick-Banner!)
  function vfMxZonenInfo(x, y) {
    const s = VF_MX_MASSSTAB;
    const mx = (Number.isFinite(x) ? x : 0) / s;
    const mz = (Number.isFinite(y) ? y : 0) / s;
    const b = vfMxBoden(x, y);
    const bel = VF_MX_BELAEGE[b.mat] || VF_MX_BELAEGE[0];
    return {
      id: b.zone,
      name: VF_MX_ZONEN_NAMEN[b.zone] || VF_MX_ZONEN_NAMEN.canyon,
      mx,
      mz,
      distCenter: Math.hypot(mx, mz),
      heightM: b.zM,
      slopeDeg: Math.acos(vfMxClamp(b.ny, -1, 1)) * 180 / Math.PI,
      mat: b.mat,
      matId: bel.id,
      matName: bel.name,
      flags: b.flags,
      onTrack: b.onTrack,
      isWhoop: b.isWhoop,
      isLip: b.isLip,
      isBerm: b.isBerm,
      isLanding: b.isLanding,
      bermBank: b.bermBank,
      edgeFactor: b.edgeFactor,
    };
  }

  function vfMxBelag(x, y) {
    const b = vfMxBoden(x, y);
    return VF_MX_BELAEGE[b.mat] || VF_MX_BELAEGE[0];
  }

  // OmegaSim-Standard { z, p, r } Hoehe + Laengs-/Querneigung fuer vfHz / vfHzSpieler
  function vfMxHz(x, y, hDeg) {
    const r = (hDeg || 0) * Math.PI / 180;
    const fx = Math.sin(r), fz = -Math.cos(r);
    const rx = Math.cos(r), rz = Math.sin(r);
    const dL = 1.45 * VF_MX_MASSSTAB, dW = 0.75 * VF_MX_MASSSTAB;
    const bC = vfMxBoden(x, y);
    const bF = vfMxBoden(x + fx * dL, y + fz * dL);
    const bR = vfMxBoden(x - fx * dL, y - fz * dL);
    const bRt = vfMxBoden(x + rx * dW, y + rz * dW);
    const bLt = vfMxBoden(x - rx * dW, y - rz * dW);
    const p = Math.atan2(bF.z - bR.z, 2 * dL);
    const roll = Math.atan2(bRt.z - bLt.z, 2 * dW);
    return { z: bC.z, p, r: roll };
  }

  function vfMxAktiv() {
    return !!(typeof VF !== 'undefined' && VF && VF.frei && VF.frei.mxCompound);
  }

  // ---- Strecken-Descriptor fuer VF_FREIE['mx_compound'] (synchron, kein JSON-Download noetig!) ----
  function vfMxStreckenDaten() {
    const D = vfMxTerrainDatenBauen();
    const s = VF_MX_MASSSTAB;
    const raw = D.spline.pts;
    const nSeg = raw.length;
    const tiles = [{ type: typeof TILE_TYPE !== 'undefined' ? TILE_TYPE.START : 0, frei: true }];
    for (let k = 1; k < 10; k++) tiles.push({ type: typeof TILE_TYPE !== 'undefined' ? TILE_TYPE.STRAIGHT : 1, frei: true });
    const pts = [];
    for (let i = 0; i < nSeg; i++) {
      const p = raw[i];
      const next = raw[(i + 1) % nSeg], prev = raw[(i - 1 + nSeg) % nSeg];
      const heading = Math.atan2(next.x - prev.x, -(next.z - prev.z)) * 180 / Math.PI;
      const tile = Math.min(9, Math.floor((i / nSeg) * 10));
      pts.push({ x: p.x * s, y: p.z * s, z: 0, tile, heading });
    }
    pts.push({ x: pts[0].x, y: pts[0].y, z: 0, tile: 9, heading: pts[0].heading });
    return {
      name: 'MX Freestyle Compound',
      tiles,
      pts,
      seite: 1,
      halb: 5.35 * s,
      gitter: null,
      szene: '',
      himmel: 'baeume',
      fern: 7800,
      nebel: 2.8,
      baeume: 'osm',
      baumMax: 2200,
      baeumeOrte: D.baeumeOrte,
      keineBoxMauer: true,
      ohneLinien: true,
      massstab: VF_MX_MASSSTAB,
      offen: true,
      mxCompound: true,
      echt: null,
    };
  }

  // ---- Asynchroner WebP PBR-Texturlader mit sofortigem 4x4-Fallback + Mipmaps + 8x Anisotropie ----
  const VF_MX_TEX_PFAD = 'img/mx/';
  function vfMxWebpTexLaden(gl, url, rgba4x4, anisoReq) {
    const tex = gl.createTexture();
    const px = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      px[i * 4] = rgba4x4[0]; px[i * 4 + 1] = rgba4x4[1];
      px[i * 4 + 2] = rgba4x4[2]; px[i * 4 + 3] = rgba4x4[3];
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    if (typeof Image === 'function') {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!gl || (gl.isContextLost && gl.isContextLost()) || !gl.isTexture(tex)) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (anisoReq > 1) {
          const an = gl.getExtension('EXT_texture_filter_anisotropic')
            || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
            || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
          if (an) {
            const maxA = gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
            gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(maxA, anisoReq));
          }
        }
      };
      img.src = url;
    }
    return tex;
  }

  // 3D-Wildgras-Bueschel-Karte (img/mx/mx_grass_tuft.webp) mit scharfem prozeduralem Halm-Canvas-Fallback!
  function vfMxGrassTuftTexLaden(gl, anisoReq) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    let uploadedCanvas = false;
    if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
      try {
        const cv = document.createElement('canvas');
        cv.width = 128; cv.height = 128;
        const c2 = cv.getContext('2d');
        if (c2) {
          c2.clearRect(0, 0, 128, 128);
          // 28 geschwungene sonnengold-gruene Wildgras-Halme (v=0 unten im Boden, v=1 oben an den Spitzen!)
          for (let i = 0; i < 28; i++) {
            const r1 = vfMxHash2(i, 3), r2 = vfMxHash2(i, 11), r3 = vfMxHash2(i, 29);
            const x0 = 16 + r1 * 96;
            const h = 58 + r2 * 64;
            const bend = (r3 - 0.5) * 44;
            const wBase = 2.6 + vfMxHash2(i, 41) * 2.4;
            const gld = vfMxHash2(i, 53);
            const grad = c2.createLinearGradient(x0, 128, x0 + bend, 128 - h);
            grad.addColorStop(0.0, 'rgba(46, 56, 26, 1.0)');
            grad.addColorStop(0.45, gld > 0.45 ? 'rgba(116, 124, 58, 1.0)' : 'rgba(84, 108, 44, 1.0)');
            grad.addColorStop(1.0, gld > 0.40 ? 'rgba(196, 184, 110, 0.96)' : 'rgba(148, 160, 76, 0.96)');
            c2.fillStyle = grad;
            c2.beginPath();
            c2.moveTo(x0 - wBase, 128);
            c2.quadraticCurveTo(x0 + bend * 0.42 - wBase * 0.45, 128 - h * 0.55, x0 + bend, 128 - h);
            c2.quadraticCurveTo(x0 + bend * 0.42 + wBase * 0.45, 128 - h * 0.55, x0 + wBase, 128);
            c2.closePath();
            c2.fill();
          }
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          uploadedCanvas = true;
        }
      } catch (e) { /* weiter mit 4x4 Fallback */ }
    }
    if (!uploadedCanvas) {
      const px = new Uint8Array(4 * 4 * 4);
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const o = (y * 4 + x) * 4;
          const a = (x === 1 || x === 2) ? 230 : 0;
          px[o] = 148; px[o + 1] = 154; px[o + 2] = 82; px[o + 3] = a;
        }
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    if (typeof Image === 'function') {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!gl || (gl.isContextLost && gl.isContextLost()) || !gl.isTexture(tex)) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (anisoReq > 1) {
          const an = gl.getExtension('EXT_texture_filter_anisotropic')
            || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
            || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
          if (an) {
            const maxA = gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
            gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(maxA, anisoReq));
          }
        }
      };
      img.src = VF_MX_TEX_PFAD + 'mx_grass_tuft.webp';
    }
    return tex;
  }

  // ---- Prozeduraler 1024x1024 OmegaSim MX Banner-, Gantry-, LED-Timing- & Distanztafel-Atlas (100 % markenfrei!) ----
  // Tile-Layout (u0, v0, u1, v1 in 0..1):
  //   0: [0..0.5,   0..0.125]     OMEGASIM MX (Carbon + Racing Orange)
  //   1: [0.5..1.0, 0..0.125]     APEX TYRES (Deep Navy + Gold)
  //   2: [0..0.5,   0.125..0.25]  OMEGA OILS (Racing Red + Amber)
  //   3: [0.5..1.0, 0.125..0.25]  CHRONOWORKS (Slate Steel + Yellow)
  //   4: [0..0.5,   0.25..0.375]  TERRACROSS (Charcoal + Crimson/Orange)
  //   5: [0.5..1.0, 0.25..0.375]  NOVAGRID (Midnight Blue + Cyan)
  //   6: [0..1.0,   0.375..0.5]   FINISH ARCH CHECKERED HEADER (OMEGASIM MX NATIONAL)
  //   7: [0..1.0,   0.5..0.625]   GLOWING LED TIMING BOARD (01:24.8  OMEGASIM MX NATIONAL)
  //   8: [0..0.5,   0.625..0.75]  ZONE PORTAL: FMX ARENA
  //   9: [0.5..1.0, 0.625..0.75]  ZONE PORTAL: SUPERCROSS
  //  10: [0..0.5,   0.75..0.875]  ZONE PORTAL: NATIONAL MX
  //  11: [0.5..1.0, 0.75..0.875]  ZONE PORTAL: HILLCLIMB 32°
  //  12: [0..0.25,  0.875..1.0]   FMX DISTANCE BOARD 18 m
  //  13: [0.25..0.5,0.875..1.0]   FMX DISTANCE BOARD 25 m
  //  14: [0.5..0.75,0.875..1.0]   FMX DISTANCE BOARD 35 m
  //  15: [0.75..1.0,0.875..1.0]   ZONE PORTAL: SAND DUNES
  const VF_MX_BANNER_UVS = [
    [0.004, 0.004, 0.496, 0.121],
    [0.504, 0.004, 0.996, 0.121],
    [0.004, 0.129, 0.496, 0.246],
    [0.504, 0.129, 0.996, 0.246],
    [0.004, 0.254, 0.496, 0.371],
    [0.504, 0.254, 0.996, 0.371],
    [0.004, 0.379, 0.996, 0.496],
    [0.004, 0.504, 0.996, 0.621],
    [0.004, 0.629, 0.496, 0.746],
    [0.504, 0.629, 0.996, 0.746],
    [0.004, 0.754, 0.496, 0.871],
    [0.504, 0.754, 0.996, 0.871],
    [0.004, 0.879, 0.246, 0.996],
    [0.254, 0.879, 0.496, 0.996],
    [0.504, 0.879, 0.746, 0.996],
    [0.754, 0.879, 0.996, 0.996],
  ];

  function vfMxBannerAtlasBauen(gl, anisoReq) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    let okCanvas = false;
    if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
      try {
        const cv = document.createElement('canvas');
        cv.width = 1024; cv.height = 1024;
        const c = cv.getContext('2d');
        if (c) {
          c.fillStyle = '#181a1e';
          c.fillRect(0, 0, 1024, 1024);

          const drawSponsor = (x, y, w, h, bgA, bgB, acc, txt, sub) => {
            const gr = c.createLinearGradient(x, y, x + w, y + h);
            gr.addColorStop(0, bgA); gr.addColorStop(1, bgB);
            c.fillStyle = gr; c.fillRect(x, y, w, h);
            // Diagonal racing slashes
            c.fillStyle = acc;
            c.beginPath(); c.moveTo(x + 18, y); c.lineTo(x + 56, y); c.lineTo(x + 32, y + h); c.lineTo(x - 6, y + h); c.closePath(); c.fill();
            c.beginPath(); c.moveTo(x + w - 46, y); c.lineTo(x + w - 18, y); c.lineTo(x + w - 42, y + h); c.lineTo(x + w - 70, y + h); c.closePath(); c.fill();
            c.fillStyle = 'rgba(255,255,255,0.12)';
            c.fillRect(x, y + h - 10, w, 10);
            c.strokeStyle = acc; c.lineWidth = 4; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillStyle = '#f8fafc';
            c.font = '900 48px "Arial Black", Impact, sans-serif';
            c.fillText(txt, x + w * 0.5, y + h * (sub ? 0.43 : 0.52));
            if (sub) {
              c.fillStyle = acc;
              c.font = '700 18px Arial, sans-serif';
              c.fillText(sub, x + w * 0.5, y + h * 0.77);
            }
          };

          drawSponsor(0,   0,   512, 128, '#17191e', '#262b33', '#f97316', 'OMEGASIM MX', 'PRO MOTOCROSS SERIES');
          drawSponsor(512, 0,   512, 128, '#12213d', '#1e3a6e', '#facc15', 'APEX TYRES',  'OFFROAD KNOBBY COMPOUND');
          drawSponsor(0,   128, 512, 128, '#5c1111', '#991b1b', '#fbbf24', 'OMEGA OILS',  'SYNTHETIC 2T / 4T RACING');
          drawSponsor(512, 128, 512, 128, '#1f2937', '#334155', '#eab308', 'CHRONOWORKS', 'PRECISION LAP TIMING');
          drawSponsor(0,   256, 512, 128, '#18181b', '#3f1d1d', '#ea580c', 'TERRACROSS',  'FACTORY 450 RACING');
          drawSponsor(512, 256, 512, 128, '#0f172a', '#1d4ed8', '#38bdf8', 'NOVAGRID',    'MX COMPOUND ARENA');

          // Tile 6: Finish Arch Checkered Header (1024x128)
          const sq = 32;
          for (let ry = 0; ry < 4; ry++) {
            for (let rx = 0; rx < 32; rx++) {
              c.fillStyle = ((rx + ry) & 1) ? '#f4f4f5' : '#14161a';
              c.fillRect(rx * sq, 384 + ry * sq, sq, sq);
            }
          }
          c.fillStyle = '#b91c1c';
          c.fillRect(210, 394, 604, 108);
          c.strokeStyle = '#ffffff'; c.lineWidth = 5;
          c.strokeRect(214, 398, 596, 100);
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillStyle = '#ffffff';
          c.font = '900 50px "Arial Black", Impact, sans-serif';
          c.fillText('OMEGASIM MX NATIONAL', 512, 449);

          // Tile 7: Glowing Digital LED Timing Board (1024x128)
          c.fillStyle = '#090b0f';
          c.fillRect(0, 512, 1024, 128);
          c.strokeStyle = '#334155'; c.lineWidth = 6;
          c.strokeRect(6, 518, 1012, 116);
          // Subtle LED dot grid background
          c.fillStyle = 'rgba(255, 165, 30, 0.08)';
          for (let gx = 16; gx < 1010; gx += 12) for (let gy = 526; gy < 630; gy += 12) c.fillRect(gx, gy, 3, 3);
          c.textAlign = 'left'; c.textBaseline = 'middle';
          c.fillStyle = '#ffb020';
          c.font = '900 66px "Courier New", monospace';
          c.fillText('01:24.8', 38, 578);
          c.fillStyle = '#ef4444';
          c.fillRect(350, 534, 6, 84);
          c.fillStyle = '#fde68a';
          c.font = '900 44px "Arial Black", sans-serif';
          c.fillText('OMEGASIM MX NATIONAL', 382, 578);

          // Tiles 8-11: Zone Portal Headers
          drawSponsor(0,   640, 512, 128, '#291507', '#7c2d12', '#f97316', 'FMX ARENA',     '18M · 25M · 35M RAMPS');
          drawSponsor(512, 640, 512, 128, '#0f2042', '#1e40af', '#facc15', 'SUPERCROSS',    'WHOOPS · RHYTHM · BERMS');
          drawSponsor(0,   768, 512, 128, '#3d0e14', '#991b1b', '#f8fafc', 'NATIONAL MX',   'OUTDOOR CHAMPIONSHIP');
          drawSponsor(512, 768, 512, 128, '#33100b', '#7f1d1d', '#fbbf24', 'HILLCLIMB 32°', 'CANYON SUMMIT');

          // Tiles 12-14: FMX Distance Boards (18m / 25m / 35m) & Tile 15: Sand Dunes
          const drawDist = (x, label, sub, acc) => {
            c.fillStyle = '#14171c'; c.fillRect(x, 896, 256, 128);
            c.fillStyle = acc; c.fillRect(x, 896, 256, 24); c.fillRect(x, 1002, 256, 22);
            c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.strokeRect(x + 6, 902, 244, 116);
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillStyle = '#ffffff';
            c.font = '900 58px "Arial Black", Impact, sans-serif';
            c.fillText(label, x + 128, 956);
            c.fillStyle = '#111318';
            c.font = '800 15px Arial, sans-serif';
            c.fillText(sub, x + 128, 909);
          };
          drawDist(0,   '18 m', 'FMX GAP', '#f97316');
          drawDist(256, '25 m', 'FMX PRO GAP', '#ef4444');
          drawDist(512, '35 m', 'FMX MEGA GAP', '#eab308');
          drawDist(768, 'DUNES', 'DESERT BOWLS', '#d97706');

          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          if (anisoReq > 1) {
            const an = gl.getExtension('EXT_texture_filter_anisotropic')
              || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
              || gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
            if (an) {
              const maxA = gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
              gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(maxA, anisoReq));
            }
          }
          okCanvas = true;
        }
      } catch (e) { /* Fallback */ }
    }
    if (!okCanvas) {
      const px = new Uint8Array([220, 92, 24, 255, 240, 240, 240, 255, 240, 240, 240, 255, 220, 92, 24, 255]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function vfMxTexturenBauen(gl, qual, fullTex) {
    const aniso = qual ? 8 : 4;
    const nFlat = [128, 128, 255, 128];
    const T = {
      loam:   vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_loam.webp',   [92, 54, 30, 175], aniso),
      loamN:  vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_loam_n.webp', nFlat, aniso),
      grass:  vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_grass.webp',  [118, 118, 66, 224], aniso),
      grassN: vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_grass_n.webp', nFlat, aniso),
      rock:   vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_rock.webp',   [148, 112, 82, 212], aniso),
      rockN:  vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_rock_n.webp', nFlat, aniso),
      sand:   fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_sand.webp',   [198, 168, 114, 186], aniso) : null,
      sandN:  fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_sand_n.webp', nFlat, aniso) : null,
      ramp:   fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_ramp.webp',   [78, 86, 96, 112], aniso) : null,
      rampN:  fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_ramp_n.webp', nFlat, aniso) : null,
      tuft:   vfMxGrassTuftTexLaden(gl, aniso),
      banner: vfMxBannerAtlasBauen(gl, aniso),
      fullTex,
    };
    gl.bindTexture(gl.TEXTURE_2D, null);
    return T;
  }

  // ---- Einheitlicher Ultra-HDR-Check & Uniform-Synchronisierung (identisches Licht zu allen OmegaSim-Strecken!) ----
  function vfMxU3Aktiv(gl) {
    return !!(typeof VF !== 'undefined' && VF && VF.u3
      && !(gl && gl.__mvCompile)
      && typeof vfU3Glsl === 'function'
      && typeof vfU3LichtSetzen === 'function'
      && typeof VF_ROH !== 'undefined');
  }
  function vfMxCollectUniforms(gl, p, fallbackList) {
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
  function vfMxU3Setzen(gl, P, auge, sbUnit, withAutos) {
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

  // ---- Multi-Texture PBR + Triplanar Sandstone Terrain Shader ----
  // Unter VF.u3 (Desktop & Mobil: Ultra/Quality/Performance): 100% einheitliches lineares HDR-Licht wie alle OmegaSim-Strecken
  // (sonF, himF, horF, dunF, karte() Baumschatten, wolkenSchatten, unterAuto+HW-PCF, GGX, dunst, AgX raus() & Nahbereich-Mikrodetail!).
  // Ohne VF.u3 (WebXR VR Multiview): bewaehrter schlanker VR-Multiview-PBR-Pfad.
  function vfMxTerrainProg(gl, qual, fullTex) {
    if (fullTex === undefined) {
      fullTex = !!(typeof VF !== 'undefined' && VF && VF.mx && VF.mx.tex && VF.mx.tex.fullTex);
    }
    const useU3 = vfMxU3Aktiv(gl);
    const p = gl.createProgram();

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const hasSch = !leicht || S > 1;
      const extHead = lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec4 c; attribute vec4 mt; attribute vec4 trk;'
        + 'uniform mat4 m;' + (hasSch ? ' uniform mat4 schM;' : '')
        + 'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vMt; varying vec4 vTrk;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'void main(){'
        + ' gl_Position = m * vec4(p, 1.0);'
        + ' vP = p; vN = n; vC = c; vMt = mt; vTrk = trk;'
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
        + 'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vMt; varying vec4 vTrk;'
        + (hasSch ? ' varying vec3 vsp;' : '')
        + 'uniform vec3 auge; uniform float regen;'
        + 'uniform sampler2D uLoam; uniform sampler2D uLoamN;'
        + 'uniform sampler2D uGrass; uniform sampler2D uGrassN;'
        + 'uniform sampler2D uRock; uniform sampler2D uRockN;'
        + (fullTex ? 'uniform sampler2D uSand; uniform sampler2D uSandN; uniform sampler2D uRamp; uniform sampler2D uRampN;' : '')
        + vfU3Glsl(gl) + u3Karte + u3Glanz + u3Nah + u3Autos
        + 'vec3 mxLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'float mxHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
        + 'float mxNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
        + ' return mix(mix(mxHash(i), mxHash(i + vec2(1.0, 0.0)), f.x), mix(mxHash(i + vec2(0.0, 1.0)), mxHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
        + 'vec3 mxNormW(vec3 tn, vec3 Ng, vec3 Tw, vec3 Bw, float str){'
        + ' vec3 t = tn * 2.0 - 1.0; t.xy *= str; return normalize(t.x * Tw + t.y * Bw + t.z * Ng); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 Ng = normalize(vN);'
        + ' float slope = 1.0 - clamp(Ng.y, 0.0, 1.0);'
        + ' vec2 wUv = vP.xz * 0.092;'
        + ' vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.31) + vec2(0.37, 0.71);'
        + ' float distFade = clamp((w - 40.0) / 220.0, 0.0, 0.62);'
        + ' float closeF = 1.0 - smoothstep(7.0, 32.0, w);'
        + ' float mN1 = mxNoise(wUv * 1.45);'
        + ' float mN2 = mxNoise(wUv * 0.42 + 17.3);'
        + ' float mN3 = mxNoise(wUv * 0.095 - 5.1);'
        + ' float gMix = clamp(0.28 + distFade * 0.42 + (mN1 - 0.5) * 0.24, 0.08, 0.76);'
        + ' vec3 refZ = abs(Ng.z) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);'
        + ' vec3 Tw = normalize(cross(Ng, refZ)); vec3 Bw = normalize(cross(Ng, Tw));'
        + ' float wDirt = clamp(vMt.x, 0.0, 1.0); float wSand = clamp(vMt.y, 0.0, 1.0);'
        + ' float wLoam = clamp(vMt.z, 0.0, 1.0); float wRamp = clamp(vMt.w, 0.0, 1.0); float wPad = clamp(vC.a, 0.0, 1.0);'
        // 1. Basis: Sonnenbeschienene Naturwiese / Chaparral (linear dekodiert, warme Gold- & Olivtoene + Nahbereichs-Mikrodetail!)
        + ' vec4 gr1 = texture2D(uGrass, wUv * 0.96); vec4 gr2 = texture2D(uGrass, mUv * 0.92);'
        + ' vec4 grN1 = texture2D(uGrassN, wUv * 0.96); vec4 grN2 = texture2D(uGrassN, mUv * 0.92);'
        + ' vec3 grassTint = mix(vec3(0.76, 0.88, 0.64), vec3(1.16, 1.06, 0.72), smoothstep(0.22, 0.80, mN2 * 0.65 + mN3 * 0.35));'
        + ' vec3 alb = mxLin(mix(gr1.rgb, gr2.rgb, gMix)) * grassTint;'
        + ' float rough = mix(gr1.a, gr2.a, gMix);'
        + ' vec3 nTex = mix(grN1.rgb, grN2.rgb, gMix * 0.70);'
        + ' float hgt = mix(grN1.a, grN2.a, gMix);'
        + ' float nStr = 1.25; float wetSusc = 0.48; float f0 = 0.032; float grassMask = 1.0;'
        + ' if (closeF > 0.02) {'
        + '   vec4 grDet = texture2D(uGrassN, wUv * 3.6);'
        + '   nTex = normalize(mix(nTex, grDet.rgb, closeF * 0.34));'
        + '   alb *= (1.0 + (grDet.a - 0.5) * 0.24 * closeF);'
        + ' }'
        // 2. Steigungsgetriebene Triplanar-Fels-/Sandstein-Klippen mit scharfer geologischer Sediment-Baenderung
        + ' float rockMask = smoothstep(0.16, 0.44, slope + (mN1 - 0.5) * 0.08 + (mN2 - 0.5) * 0.05) * (1.0 - wDirt * 0.84 - wRamp * 0.98 - wPad * 0.90);'
        + ' if (rockMask > 0.01) {'
        + '   vec3 tw3 = pow(abs(Ng), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
        + '   vec2 uvX = vP.zy * 0.048; vec2 uvY = vP.xz * 0.052; vec2 uvZ = vP.xy * 0.048;'
        + '   vec4 rA = texture2D(uRock, uvX) * tw3.x + texture2D(uRock, uvY) * tw3.y + texture2D(uRock, uvZ) * tw3.z;'
        + '   vec4 rN = texture2D(uRockN, uvX) * tw3.x + texture2D(uRockN, uvY) * tw3.y + texture2D(uRockN, uvZ) * tw3.z;'
        + '   float strata = 0.5 + 0.34 * sin(vP.y * 0.44 + mN2 * 3.1) + 0.16 * sin(vP.y * 1.32 - mN1 * 2.0);'
        + '   float ledge = smoothstep(0.72, 0.92, fract(vP.y * 0.19 + mN2 * 0.45));'
        + '   vec3 strataTint = mix(vec3(0.62, 0.46, 0.34), vec3(1.16, 0.86, 0.62), clamp(strata, 0.0, 1.0)) * (1.0 - 0.24 * ledge);'
        + '   vec3 rAlb = mxLin(rA.rgb) * strataTint * (0.82 + 0.28 * mN2);'
        + '   float rEff = smoothstep(0.05, 0.88, rockMask + (rN.a - hgt) * 0.36);'
        + '   alb = mix(alb, rAlb, rEff); rough = mix(rough, clamp(rA.a, 0.55, 0.95), rEff);'
        + '   nTex = mix(nTex, rN.rgb, rEff); hgt = mix(hgt, rN.a, rEff);'
        + '   nStr = mix(nStr, 1.95, rEff); wetSusc = mix(wetSusc, 0.55, rEff); grassMask *= (1.0 - rEff);'
        + ' }'
        // 3. Schotter-Paddock (verdichteter Kalkstein-Kies)
        + ' if (wPad > 0.01) {'
        + '   vec4 pA = texture2D(uRock, wUv * 1.45); vec4 pN = texture2D(uRockN, wUv * 1.45);'
        + '   vec3 pAlb = mix(vec3(0.27, 0.24, 0.20), mxLin(pA.rgb) * vec3(1.14, 1.12, 1.06), 0.48) * (0.88 + 0.22 * mN1);'
        + '   float pEff = smoothstep(0.06, 0.92, wPad + (pN.a - hgt) * 0.24);'
        + '   alb = mix(alb, pAlb, pEff); rough = mix(rough, 0.86, pEff);'
        + '   nTex = mix(nTex, pN.rgb, pEff * 0.72); hgt = mix(hgt, pN.a, pEff);'
        + '   nStr = mix(nStr, 0.95, pEff); grassMask *= (1.0 - pEff);'
        + ' }'
        // 4. Tiefer Wuesten-Duenensand mit Windrippeln & Quarzglitzern
        + ' if (wSand > 0.01) {'
        + (fullTex
          ? '   vec4 s1 = texture2D(uSand, wUv * 2.15); vec4 s2 = texture2D(uSand, mUv * 1.90);'
            + '   vec4 sN1 = texture2D(uSandN, wUv * 2.15); vec4 sN2 = texture2D(uSandN, mUv * 1.90);'
            + '   vec3 sAlb = mxLin(mix(s1.rgb, s2.rgb, gMix * 0.72)) * (0.94 + 0.16 * mN2);'
            + '   float sR = mix(s1.a, s2.a, gMix * 0.72); vec3 sN = mix(sN1.rgb, sN2.rgb, gMix * 0.58); float sH = sN1.a;'
          : '   float rip = sin(vP.x * 1.1 + vP.z * 0.65 + mN1 * 2.4) * 0.5 + 0.5;'
            + '   vec3 sAlb = vec3(0.46, 0.34, 0.18) * (0.88 + 0.18 * rip); float sR = 0.78; vec3 sN = vec3(0.5, 0.5, 1.0); float sH = rip;')
        + '   float sEff = smoothstep(0.05, 0.92, wSand + (sH - hgt) * 0.30);'
        + '   alb = mix(alb, sAlb, sEff); rough = mix(rough, sR, sEff);'
        + '   nTex = mix(nTex, sN, sEff); hgt = mix(hgt, sH, sEff);'
        + '   nStr = mix(nStr, 0.62, sEff); wetSusc = mix(wetSusc, 0.35, sEff); grassMask *= (1.0 - sEff);'
        + ' }'
        // 5. AAA MX Nationals Deep Dark-Chocolate Ripped Loam, Blue-Groove Specular Sheen, Jump-Lip/Landing Grading & Watered Damp Spots!
        + ' float dirtSum = max(wDirt, wLoam);'
        + ' float trackWater = 0.0; float trackPuddle = 0.0;'
        + ' if (dirtSum > 0.01) {'
        + '   vec4 d1 = texture2D(uLoam, wUv * 1.16); vec4 d2 = texture2D(uLoam, mUv * 1.12);'
        + '   vec4 dN1 = texture2D(uLoamN, wUv * 1.16); vec4 dN2 = texture2D(uLoamN, mUv * 1.12);'
        + '   vec3 dAlb = mxLin(mix(d1.rgb, d2.rgb, gMix * 0.68));'
        + '   float dR = mix(d1.a, d2.a, gMix * 0.68);'
        + '   vec3 dN = mix(dN1.rgb, dN2.rgb, gMix * 0.55);'
        + '   float dH = mix(dN1.a, dN2.a, gMix * 0.55);'
        + '   if (closeF > 0.02) {'
        + '     vec4 dDetN = texture2D(uLoamN, wUv * 3.8);'
        + '     dN = normalize(mix(dN, dDetN.rgb, closeF * 0.42));'
        + '     dAlb *= (1.0 + (dDetN.a - 0.5) * 0.30 * closeF);'
        + '   }'
        + '   float darkF = clamp(wLoam / max(dirtSum, 0.01), 0.0, 1.0) * (1.0 - wDirt * 0.65);'
        // Sattes tiefes MX-Schokoladenbraun (kompensiert blasses mx_loam.webp!) + warme Terrakotta-Anliegerkanten!
        + '   vec3 richLoam = dAlb * vec3(0.72, 0.45, 0.25);'
        + '   vec3 deepSoil = dAlb * vec3(0.38, 0.23, 0.14);'
        + '   dAlb = mix(richLoam, deepSoil, darkF);'
        + '   float rutK = clamp(vTrk.x, 0.0, 1.0);'
        + '   float qWave = sin(vTrk.w * 26.0 + mN1 * 2.2);'
        + '   float groove = (0.5 - 0.5 * qWave) * rutK * wDirt;'
        + '   float wornGroove = clamp(groove * 0.85 + rutK * 0.42, 0.0, 1.0);'
        // Sprung-Absprunglippe (kompakt & dunkel) vs. Landehang (frisch gegrubbertes warmes Loam) via dot(Ng.xz, trackTangent)!
        + '   float alongSlope = dot(Ng.xz, vTrk.yz);'
        + '   float lipFace = smoothstep(0.10, 0.36, -alongSlope) * wDirt;'
        + '   float landFace = smoothstep(0.10, 0.36, alongSlope) * wDirt;'
        + '   dAlb *= (1.0 - 0.16 * lipFace) * mix(vec3(1.0), vec3(1.12, 0.94, 0.80), landFace);'
        // Blue-Groove Specular Sheen in ausgefahrenen Ideallinien (Roughness bis 0.36 vs 0.86 trockene Aussenberms!)
        + '   dAlb *= (1.0 - 0.30 * groove + 0.15 * (1.0 - rutK) * smoothstep(0.08, 0.34, slope));'
        + '   dAlb = mix(dAlb, dAlb * vec3(0.74, 0.72, 0.76), wornGroove * 0.24);'
        + '   dR = clamp(mix(0.86, 0.36, wornGroove) * (0.90 + 0.18 * dR) - 0.08 * lipFace, 0.34, 0.90);'
        // Deterministische gewaesserte MX-Strecken-Feuchtflecken & flache Pfuetzen auch bei Sonnenschein!
        + '   float flatMask = 1.0 - smoothstep(0.06, 0.22, slope);'
        + '   trackWater = smoothstep(0.56, 0.78, mN2 * 0.62 + mN1 * 0.38 + rutK * 0.16) * wDirt * flatMask;'
        + '   trackPuddle = smoothstep(0.73, 0.87, mN2 * 0.56 + mN1 * 0.44 + groove * 0.24) * wDirt * (1.0 - smoothstep(0.03, 0.12, slope));'
        + '   dAlb *= (1.0 - 0.30 * trackWater - 0.18 * trackPuddle);'
        + '   dR = mix(dR, 0.22, trackWater * 0.68);'
        + '   dR = mix(dR, 0.06, trackPuddle);'
        + '   float dEff = smoothstep(0.06, 0.90, dirtSum + (dH - hgt) * 0.34 + (mN1 - 0.5) * 0.10);'
        + '   alb = mix(alb, dAlb, dEff); rough = mix(rough, dR, dEff); f0 = mix(f0, mix(0.022, 0.048, wornGroove), dEff);'
        + '   nTex = mix(nTex, dN, dEff); hgt = mix(hgt, dH, dEff);'
        + '   nStr = mix(nStr, 1.72, dEff); wetSusc = mix(wetSusc, 0.88, dEff); grassMask *= (1.0 - dEff);'
        + ' }'
        // 6. Perforierte FMX-Stahlrampe mit steigungskorrigierten glatten Deck-UVs & orangen/weissen Launch-Lip-Chevrons
        + ' if (wRamp > 0.01) {'
        + '   vec2 rUv = vec2(vP.x * 0.16, (vP.z + vP.y * 0.65) * 0.16);'
        + (fullTex
          ? '   vec4 rmA = texture2D(uRamp, rUv); vec4 rmN = texture2D(uRampN, rUv);'
            + '   vec3 rmAlb = mxLin(rmA.rgb) * vec3(0.84, 0.88, 0.94); float rmR = clamp(rmA.a * 0.78, 0.24, 0.58); vec3 rmNT = rmN.rgb;'
          : '   vec3 rmAlb = vec3(0.08, 0.09, 0.11); float rmR = 0.32; vec3 rmNT = vec3(0.5, 0.5, 1.0);')
        + '   float lipBar = smoothstep(0.80, 0.90, vTrk.x);'
        + '   float chev = step(0.5, fract((vP.x * 0.42 + vP.z * 0.28)));'
        + '   rmAlb = mix(rmAlb, mix(vec3(0.82, 0.82, 0.84), vec3(0.82, 0.18, 0.02), chev), lipBar * 0.92);'
        + '   float rmEff = smoothstep(0.24, 0.70, wRamp);'
        + '   alb = mix(alb, rmAlb, rmEff); rough = mix(rough, rmR, rmEff); f0 = mix(f0, 0.20, rmEff);'
        + '   nTex = mix(nTex, rmNT, rmEff); nStr = mix(nStr, 1.35, rmEff);'
        + '   wetSusc = mix(wetSusc, 0.65, rmEff); grassMask *= (1.0 - rmEff);'
        + ' }'
        + ' vec3 N = mxNormW(nTex, Ng, Tw, Bw, nStr);'
        + ' if (wDirt > 0.15 && vTrk.x > 0.05) {'
        + '   vec2 tDir = vTrk.yz; float tl = length(tDir);'
        + '   if (tl > 0.1) {'
        + '     vec2 rSide = vec2(-tDir.y, tDir.x) / tl;'
        + '     float dWave = cos(vTrk.w * 26.0 + mN1 * 2.2) * vTrk.x * wDirt * 0.28;'
        + '     N = normalize(N + vec3(rSide.x * dWave, 0.0, rSide.y * dWave));'
        + '   }'
        + ' }'
        + ' alb *= vC.rgb;'
        // Naesse & Regen-Pfuetzen + gewaesserte MX-Strecken-Pfuetzen in Spurrillen
        + ' float nEff = max(regen, uNassG);'
        + ' float wet = nEff * wetSusc;'
        + ' float rainPuddle = smoothstep(0.56 - vTrk.x * 0.18, 0.74 - vTrk.x * 0.12, mN1 + (0.5 - hgt) * 0.28) * nEff * (0.25 + 0.75 * wDirt);'
        + ' float puddle = max(rainPuddle, trackPuddle);'
        + ' alb *= (1.0 - wet * 0.38 - rainPuddle * 0.22);'
        + ' rough = mix(rough, max(0.08, rough * 0.42), wet * 0.78);'
        + ' rough = mix(rough, 0.05, puddle);'
        + ' N = normalize(mix(N, Ng, puddle * 0.85));'
        + ' float ra = clamp(sqrt(rough * rough + min(w * 0.0005, 0.09)), 0.05, 1.0);'
        // Ultra Baumkronen-Bodenkarte (kuehle Schatten unter Kiefern & Zypressen!) + Wolken + Bike-Kontaktschatten + HW-PCF!
        + ' vec3 k = karte(vP, 0.0);'
        + ' if (grassMask > 0.15 && k.g < 0.94) {'
        + '   float shM = smoothstep(0.94, 0.38, k.g) * grassMask;'
        + '   alb = mix(alb, alb * vec3(0.68, 0.75, 0.64), shM * 0.46);'
        + ' }'
        + ' float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
        + ' float ao = 1.0, so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nq = nah2(vP.xz);'
        + (leicht
          ? ' if (nq < nR) autos(vP, ao, so); vec3 lDif = vec3(0.0), lSpe = vec3(0.0);'
          : ' if (nq < nR) { ao = unterAuto(vP); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); }'
            + ' lDif = vec3(0.0); lSpe = vec3(0.0); if (nq < 175.0) lampen(vP, N, V, nv, ra, f0);')
        // Sonnenbeschienene Wiesen-Streiflicht- & Gegenlicht-Transluzenz!
        + ' float fl = pow(1.0 - max(dot(N, V), 0.0), 4.0) * grassMask;'
        + ' float gegen = pow(max(dot(-V, SONNE), 0.0), 3.0) * grassMask;'
        + ' alb = mix(alb, vec3(alb.g) * vec3(0.96, 1.02, 0.60), 0.24 * fl);'
        + ' vec3 gndBnc = vec3(0.030, 0.025, 0.017) * (sonF.g * ao);'
        + ' vec3 di = alb * (sonF * (nl * so) * (0.98 + 0.22 * fl) + himF * ((0.50 + 0.50 * N.y) * k.g * ao) + gndBnc + lDif)'
        + '   + alb * vec3(1.22, 1.24, 0.52) * sonF * (gegen * so * 0.48);'
        // GGX Sonnen-Specular + Himmels-Fresnel (feuchte Loam-Spurrillen & Stahlrampe glaenzen realistisch!)
        + ' float F = fres(f0, nv, ra) * mix(1.0, 0.32, grassMask);'
        + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03);'
        + ' vec3 skyRef = mix(horF, himF * 1.15, clamp(Q.y * 1.5, 0.0, 1.0));'
        + ' float specEnv = pow(max(1.0 - ra, 0.0), 2.2);'
        + ' vec3 sp = skyRef * (F * mix(0.65, 1.0, k.g) * ao * specEnv * (1.0 + 0.85 * puddle)) + lSpe;'
        + ' if (nl * so > 0.001) {'
        + '   vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0);'
        + '   sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(nl, nv, ra), 36.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.68 * grassMask);'
        + ' }'
        + ' if (wSand > 0.35 && w < 85.0) {'
        + '   float spk = step(0.984, mxHash(floor(wUv * 320.0) + floor(V.xz * 36.0))) * nl * so * wSand * (1.0 - w / 85.0);'
        + '   sp += sonF * spk * 0.85;'
        + ' }'
        // Einheitlicher Ultra-Sonnendunst & AgX-Tonemapping (schmilzt nahtlos in den Ultra-Himmel!)
        + ' vec3 c = dunst(di * (1.0 - F) + sp, -V, w);'
        + ' gl_FragColor = vec4(raus(c), 1.0);'
        + ' }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Terrain-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfMxCollectUniforms(gl, p, [
        'm', 'auge', 'regen', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr',
        'sbTx', 'sbB', 'sbF', 'sbAn', 'nX', 'nZ', 'nR', 'au', 'auY', 'auN', 'auM', 'lp', 'lf', 'lr', 'lN', 'lGl',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
        'uLoam', 'uLoamN', 'uGrass', 'uGrassN', 'uRock', 'uRockN', 'uSand', 'uSandN', 'uRamp', 'uRampN',
      ]);
      return {
        p, u, qual: !!qual, fullTex: !!fullTex, u3: true, u3S: S,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        ac: gl.getAttribLocation(p, 'c'),
        amt: gl.getAttribLocation(p, 'mt'),
        atrk: gl.getAttribLocation(p, 'trk'),
        pv: new Float32Array(16),
        schM: new Float32Array(16),
      };
    }

    // Fallback-Pfad (WebXR VR Multiview / ohne VF.u3)
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 c; attribute vec4 mt; attribute vec4 trk;'
      + 'uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;' + (qual ? 'uniform mat4 schM;' : '')
      + 'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vMt; varying vec4 vTrk; varying vec4 vView;'
      + (qual ? 'varying vec4 vsp;' : 'varying float vsd;')
      + 'void main(){'
      + ' gl_Position = m * vec4(p, 1.0);'
      + ' vP = p; vN = n; vC = c; vMt = mt; vTrk = trk;'
      + ' vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz;'
      + ' vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' float sd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);'
      + (qual ? ' vsp = vec4((schM * vec4(p, 1.0)).xyz * 0.5 + 0.5, sd);' : ' vsd = sd;')
      + ' }';

    const hasHwSch = qual && typeof vfGl2HwSchatten === 'function' && vfGl2HwSchatten(gl);
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vMt; varying vec4 vTrk; varying vec4 vView;'
      + (qual ? 'varying vec4 vsp; ' + (hasHwSch ? 'uniform highp sampler2DShadow sch;' : 'uniform sampler2D sch;') + ' uniform float schatt; uniform float bias; uniform float biasPixel;' : 'varying float vsd;')
      + 'uniform sampler2D uLoam; uniform sampler2D uLoamN;'
      + 'uniform sampler2D uGrass; uniform sampler2D uGrassN;'
      + 'uniform sampler2D uRock; uniform sampler2D uRockN;'
      + (fullTex ? 'uniform sampler2D uSand; uniform sampler2D uSandN; uniform sampler2D uRamp; uniform sampler2D uRampN;' : '')
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir; uniform float regen;'
      + (qual ? (hasHwSch ? '' : 'float schTiefe(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }')
        + (typeof vfSchattenWeichGlsl === 'function' ? vfSchattenWeichGlsl(gl) : '') : '')
      + 'float mxHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float mxNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(mxHash(i), mxHash(i + vec2(1.0, 0.0)), f.x), mix(mxHash(i + vec2(0.0, 1.0)), mxHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'vec3 mxNormW(vec3 tn, vec3 Ng, vec3 Tw, vec3 Bw, float str){'
      + ' vec3 t = tn * 2.0 - 1.0; t.xy *= str; return normalize(t.x * Tw + t.y * Bw + t.z * Ng); }'
      + 'void main(){'
      + ' vec3 Ng = normalize(vN); float slope = 1.0 - clamp(Ng.y, 0.0, 1.0);'
      + ' vec2 wUv = vP.xz * 0.092; vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.31) + vec2(0.37, 0.71);'
      + ' float distFade = clamp((vView.w - 42.0) / 220.0, 0.0, 0.62);'
      + ' float mN1 = mxNoise(wUv * 1.45); float mN2 = mxNoise(wUv * 0.42 + 17.3);'
      + ' float gMix = clamp(0.28 + distFade * 0.42 + (mN1 - 0.5) * 0.26, 0.08, 0.76);'
      + ' vec3 refZ = abs(Ng.z) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);'
      + ' vec3 Tw = normalize(cross(Ng, refZ)); vec3 Bw = normalize(cross(Ng, Tw));'
      + ' float wDirt = clamp(vMt.x, 0.0, 1.0); float wSand = clamp(vMt.y, 0.0, 1.0);'
      + ' float wLoam = clamp(vMt.z, 0.0, 1.0); float wRamp = clamp(vMt.w, 0.0, 1.0); float wPad = clamp(vC.a, 0.0, 1.0);'
      + ' vec4 gr1 = texture2D(uGrass, wUv * 0.95); vec4 gr2 = texture2D(uGrass, mUv * 0.95);'
      + ' vec4 grN1 = texture2D(uGrassN, wUv * 0.95); vec4 grN2 = texture2D(uGrassN, mUv * 0.95);'
      + ' vec3 grassTint = mix(vec3(0.86, 0.90, 0.78), vec3(1.12, 1.02, 0.80), smoothstep(0.22, 0.80, mN2));'
      + ' vec3 alb = mix(gr1.rgb, gr2.rgb, gMix) * grassTint; float rough = mix(gr1.a, gr2.a, gMix);'
      + ' vec3 nTex = mix(grN1.rgb, grN2.rgb, gMix * 0.70); float hgt = mix(grN1.a, grN2.a, gMix); float nStr = 1.15; float wetSusc = 0.45;'
      + ' float rockMask = smoothstep(0.15, 0.43, slope + (mN1 - 0.5) * 0.08 + (mN2 - 0.5) * 0.05) * (1.0 - wDirt * 0.82 - wRamp * 0.98 - wPad * 0.90);'
      + ' if (rockMask > 0.01) {'
      + '   vec3 tw3 = pow(abs(Ng), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
      + '   vec2 uvX = vP.zy * 0.044; vec2 uvY = vP.xz * 0.048; vec2 uvZ = vP.xy * 0.044;'
      + '   vec4 rA = texture2D(uRock, uvX) * tw3.x + texture2D(uRock, uvY) * tw3.y + texture2D(uRock, uvZ) * tw3.z;'
      + '   vec4 rN = texture2D(uRockN, uvX) * tw3.x + texture2D(uRockN, uvY) * tw3.y + texture2D(uRockN, uvZ) * tw3.z;'
      + '   float strata = 0.5 + 0.34 * sin(vP.y * 0.38 + mN2 * 3.4) + 0.16 * sin(vP.y * 1.08 - mN1 * 2.1);'
      + '   vec3 strataTint = mix(vec3(0.84, 0.72, 0.62), vec3(1.14, 0.93, 0.76), clamp(strata, 0.0, 1.0));'
      + '   vec3 rAlb = rA.rgb * strataTint * (0.88 + 0.24 * mN2); float rEff = smoothstep(0.05, 0.88, rockMask + (rN.a - hgt) * 0.36);'
      + '   alb = mix(alb, rAlb, rEff); rough = mix(rough, rA.a, rEff); nTex = mix(nTex, rN.rgb, rEff); hgt = mix(hgt, rN.a, rEff); nStr = mix(nStr, 1.72, rEff); wetSusc = mix(wetSusc, 0.55, rEff);'
      + ' }'
      + ' if (wPad > 0.01) {'
      + '   vec4 pA = texture2D(uRock, wUv * 1.45); vec4 pN = texture2D(uRockN, wUv * 1.45);'
      + '   vec3 pAlb = mix(vec3(0.58, 0.54, 0.47), pA.rgb * vec3(1.12, 1.12, 1.08), 0.42) * (0.90 + 0.18 * mN1);'
      + '   float pEff = smoothstep(0.06, 0.92, wPad + (pN.a - hgt) * 0.24);'
      + '   alb = mix(alb, pAlb, pEff); rough = mix(rough, 0.84, pEff); nTex = mix(nTex, pN.rgb, pEff * 0.72); hgt = mix(hgt, pN.a, pEff); nStr = mix(nStr, 0.85, pEff);'
      + ' }'
      + ' if (wSand > 0.01) {'
      + (fullTex
        ? '   vec4 s1 = texture2D(uSand, wUv * 0.92); vec4 s2 = texture2D(uSand, mUv * 0.85);'
          + '   vec4 sN1 = texture2D(uSandN, wUv * 0.92); vec4 sN2 = texture2D(uSandN, mUv * 0.85);'
          + '   vec3 sAlb = mix(s1.rgb, s2.rgb, gMix * 0.75) * (0.95 + 0.15 * mN2); float sR = mix(s1.a, s2.a, gMix * 0.75); vec3 sN = mix(sN1.rgb, sN2.rgb, gMix * 0.6); float sH = sN1.a;'
        : '   float rip = sin(vP.x * 1.1 + vP.z * 0.65 + mN1 * 2.4) * 0.5 + 0.5; vec3 sAlb = vec3(0.82, 0.68, 0.45) * (0.90 + 0.14 * rip); float sR = 0.74; vec3 sN = vec3(0.5, 0.5, 1.0); float sH = rip;')
      + '   float sEff = smoothstep(0.05, 0.92, wSand + (sH - hgt) * 0.30);'
      + '   alb = mix(alb, sAlb, sEff); rough = mix(rough, sR, sEff); nTex = mix(nTex, sN, sEff); hgt = mix(hgt, sH, sEff); nStr = mix(nStr, 1.38, sEff); wetSusc = mix(wetSusc, 0.35, sEff);'
      + ' }'
      + ' float dirtSum = max(wDirt, wLoam); float trackWater = 0.0; float trackPuddle = 0.0;'
      + ' if (dirtSum > 0.01) {'
      + '   vec4 d1 = texture2D(uLoam, wUv * 1.18); vec4 d2 = texture2D(uLoam, mUv * 1.15);'
      + '   vec4 dN1 = texture2D(uLoamN, wUv * 1.18); vec4 dN2 = texture2D(uLoamN, mUv * 1.15);'
      + '   vec3 dAlb = mix(d1.rgb, d2.rgb, gMix * 0.68); float dR = mix(d1.a, d2.a, gMix * 0.68);'
      + '   vec3 dN = mix(dN1.rgb, dN2.rgb, gMix * 0.55); float dH = mix(dN1.a, dN2.a, gMix * 0.55);'
      + '   float darkF = clamp(wLoam / max(dirtSum, 0.01), 0.0, 1.0) * (1.0 - wDirt * 0.65);'
      + '   dAlb = mix(dAlb * vec3(0.84, 0.64, 0.44), dAlb * vec3(0.52, 0.38, 0.28), darkF);'
      + '   float rutK = clamp(vTrk.x, 0.0, 1.0); float qWave = sin(vTrk.w * 26.0 + mN1 * 2.2); float groove = (0.5 - 0.5 * qWave) * rutK * wDirt;'
      + '   float wornGroove = clamp(groove * 0.85 + rutK * 0.42, 0.0, 1.0);'
      + '   float alongSlope = dot(Ng.xz, vTrk.yz); float lipFace = smoothstep(0.10, 0.36, -alongSlope) * wDirt; float landFace = smoothstep(0.10, 0.36, alongSlope) * wDirt;'
      + '   dAlb *= (1.0 - 0.14 * lipFace) * mix(vec3(1.0), vec3(1.10, 0.94, 0.82), landFace);'
      + '   dAlb *= (1.0 - 0.28 * groove + 0.12 * (1.0 - rutK) * smoothstep(0.08, 0.34, slope));'
      + '   dR = clamp(mix(0.86, 0.36, wornGroove) * (0.90 + 0.16 * dR), 0.34, 0.90);'
      + '   trackWater = smoothstep(0.56, 0.78, mN2 * 0.62 + mN1 * 0.38 + rutK * 0.16) * wDirt * (1.0 - smoothstep(0.06, 0.22, slope));'
      + '   trackPuddle = smoothstep(0.73, 0.87, mN2 * 0.56 + mN1 * 0.44 + groove * 0.24) * wDirt * (1.0 - smoothstep(0.03, 0.12, slope));'
      + '   dAlb *= (1.0 - 0.24 * trackWater - 0.14 * trackPuddle); dR = mix(dR, 0.22, trackWater * 0.65); dR = mix(dR, 0.06, trackPuddle);'
      + '   float dEff = smoothstep(0.06, 0.90, dirtSum + (dH - hgt) * 0.34 + (mN1 - 0.5) * 0.10);'
      + '   alb = mix(alb, dAlb, dEff); rough = mix(rough, dR, dEff); nTex = mix(nTex, dN, dEff); hgt = mix(hgt, dH, dEff); nStr = mix(nStr, 1.66, dEff); wetSusc = mix(wetSusc, 0.88, dEff);'
      + ' }'
      + ' if (wRamp > 0.01) {'
      + '   vec2 rUv = vec2(vP.x * 0.16, (vP.z + vP.y * 0.65) * 0.16);'
      + (fullTex
        ? '   vec4 rmA = texture2D(uRamp, rUv); vec4 rmN = texture2D(uRampN, rUv); vec3 rmAlb = rmA.rgb; float rmR = clamp(rmA.a * 0.8, 0.24, 0.56); vec3 rmNT = rmN.rgb;'
        : '   vec3 rmAlb = vec3(0.28, 0.31, 0.36); float rmR = 0.34; vec3 rmNT = vec3(0.5, 0.5, 1.0);')
      + '   float lipBar = smoothstep(0.80, 0.90, vTrk.x); float chev = step(0.5, fract((vP.x * 0.42 + vP.z * 0.28)));'
      + '   rmAlb = mix(rmAlb, mix(vec3(0.95, 0.95, 0.96), vec3(0.96, 0.40, 0.08), chev), lipBar * 0.90);'
      + '   float rmEff = smoothstep(0.24, 0.70, wRamp);'
      + '   alb = mix(alb, rmAlb, rmEff); rough = mix(rough, rmR, rmEff); nTex = mix(nTex, rmNT, rmEff); nStr = mix(nStr, 1.32, rmEff); wetSusc = mix(wetSusc, 0.65, rmEff);'
      + ' }'
      + ' vec3 N = mxNormW(nTex, Ng, Tw, Bw, nStr);'
      + ' if (wDirt > 0.15 && vTrk.x > 0.05) { vec2 tDir = vTrk.yz; float tl = length(tDir); if (tl > 0.1) { vec2 rSide = vec2(-tDir.y, tDir.x) / tl; float dWave = cos(vTrk.w * 26.0 + mN1 * 2.2) * vTrk.x * wDirt * 0.26; N = normalize(N + vec3(rSide.x * dWave, 0.0, rSide.y * dWave)); } }'
      + ' alb *= vC.rgb; float wet = regen * wetSusc; float rainPuddle = smoothstep(0.56 - vTrk.x * 0.18, 0.74 - vTrk.x * 0.12, mN1 + (0.5 - hgt) * 0.28) * regen * (0.25 + 0.75 * wDirt); float puddle = max(rainPuddle, trackPuddle);'
      + ' alb *= (1.0 - wet * 0.30 - rainPuddle * 0.16); rough = mix(rough, max(0.09, rough * 0.44), wet * 0.78); rough = mix(rough, 0.05, puddle); N = normalize(mix(N, Ng, puddle * 0.85));'
      + ' vec3 L = normalize(uSunDir); vec3 V = normalize(vView.xyz); vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0); float wrapL = clamp((dot(N, L) + 0.18) / 1.18, 0.0, 1.0); float sh = 1.0;'
      + (qual && typeof vfSchattenWeich === 'function'
        ? ' if (schatt > 0.5 && vsp.x > 0.005 && vsp.x < 0.995 && vsp.y > 0.005 && vsp.y < 0.995 && vsp.z > 0.0 && vsp.z < 0.995) {'
          + ' float sBias = max(bias * 2.2, bias * 5.0 * (1.0 - max(dot(Ng, L), 0.0))); float b = vsp.z - sBias; float s = ' + vfSchattenWeich('biasPixel', 2.4, gl) + '; sh = mix(1.0, 0.44, s); }'
        : '')
      + ' vec3 skyAmb = mix(nebel, vec3(0.74, 0.85, 1.0), 0.50); vec3 hemi = mix(vec3(0.34, 0.28, 0.22), skyAmb * 0.92, 0.5 + 0.5 * N.y); vec3 sunWarm = sonne * vec3(1.04, 0.98, 0.90);'
      + ' vec3 col = alb * (hemi * 0.52 + sunWarm * (mix(ndl, wrapL, 0.22) * 0.88 * sh));'
      + ' float smK = 1.0 - rough; float specPow = 8.0 + smK * smK * 96.0; float specStr = (0.04 + 0.54 * smK * smK + 0.16 * wRamp + 0.25 * puddle);'
      + ' float spec = pow(max(dot(N, H), 0.0), specPow) * specStr * sh * (0.28 + 0.72 * ndl); float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);'
      + ' col += sunWarm * spec + mix(skyAmb, dunst, 0.35) * (fres * (0.06 + 0.42 * smK * smK + 0.45 * puddle)) * 0.42;'
      + ' if (wSand > 0.35) { float spk = step(0.982, mxHash(floor(wUv * 320.0) + floor(V.xz * 36.0))) * ndl * sh * wSand; col += sunWarm * spk * 0.24; }'
      + ' float f = ' + nebelExprV + '; float sdV = ' + (qual ? 'vsp.w' : 'vsd') + '; vec3 hazeCol = mix(nebel, dunst * vec3(1.04, 0.98, 0.90), sdV * sdV);'
      + ' gl_FragColor = vec4(mix(min(col, vec3(1.65)), hazeCol, f), 1.0); }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Terrain-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfMxCollectUniforms(gl, p, [
      'm', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir', 'regen',
      'schM', 'sch', 'schatt', 'bias', 'biasPixel',
      'uLoam', 'uLoamN', 'uGrass', 'uGrassN', 'uRock', 'uRockN',
      'uSand', 'uSandN', 'uRamp', 'uRampN',
    ]);
    return {
      p, u, qual: !!qual, fullTex: !!fullTex, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      amt: gl.getAttribLocation(p, 'mt'),
      atrk: gl.getAttribLocation(p, 'trk'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- Triplanar PBR Mossy 3D Rock Shader (dunkle zerklueftete Basalt-/Sandsteinfelsen mit Moos-/Graskappe!) ----
  // Vertex-Layout: 9 Floats = 36 Byte: pos(3), norm(3), attr(3: x=seed, y=mossBias, z=ao)
  function vfMxRockProg(gl) {
    const useU3 = vfMxU3Aktiv(gl);
    const p = gl.createProgram();
    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const hasSch = !leicht || S > 1;
      const extHead = lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '';
      const u3Sch = (!leicht && typeof vfU3SchattenGlsl === 'function') ? vfU3SchattenGlsl(lod, gl) : 'float autoSchatten(vec3 s){ return 0.0; }';
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec3 attr; uniform mat4 m;' + (hasSch ? ' uniform mat4 schM;' : '')
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vAttr;' + (hasSch ? ' varying vec3 vsp;' : '')
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vAttr = attr;'
        + (hasSch ? ' vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5;' : '') + ' }';
      const fs = extHead + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vAttr;' + (hasSch ? ' varying vec3 vsp;' : '')
        + 'uniform vec3 auge; uniform sampler2D uRock; uniform sampler2D uRockN; uniform sampler2D uGrass; uniform sampler2D uGrassN;'
        + vfU3Glsl(gl) + u3Karte + u3Glanz + (hasSch ? u3Sch : '')
        + 'vec3 mxLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'float rHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
        + 'float rNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
        + ' return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), f.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 Ng = normalize(vN);'
        + ' vec3 tw = pow(abs(Ng), vec3(4.0)); tw /= max(tw.x + tw.y + tw.z, 0.0001);'
        + ' vec3 ps = vP * 0.14 + vec3(vAttr.x * 0.37, vAttr.x * 0.19, vAttr.x * 0.53);'
        + ' vec4 rA = texture2D(uRock, ps.zy) * tw.x + texture2D(uRock, ps.xz) * tw.y + texture2D(uRock, ps.xy) * tw.z;'
        + ' vec4 rN = texture2D(uRockN, ps.zy) * tw.x + texture2D(uRockN, ps.xz) * tw.y + texture2D(uRockN, ps.xy) * tw.z;'
        + ' float closeF = 1.0 - smoothstep(6.0, 26.0, w);'
        + ' float strata = 0.78 + 0.24 * sin(vP.y * 1.15 + vAttr.x * 6.28 + rN.a * 2.4);'
        // Dunkler verwitterter Granit-/Sandstein-Look (wie im MX-vs-ATV-Legends-Referenzfoto!)
        + ' vec3 rockTone = mix(vec3(0.42, 0.39, 0.35), vec3(0.68, 0.58, 0.48), vAttr.x);'
        + ' vec3 alb = mxLin(rA.rgb) * rockTone * strata;'
        + ' float ra = clamp(mix(rA.a, 0.76, 0.35), 0.42, 0.94);'
        + ' vec3 nT = rN.rgb;'
        + ' if (closeF > 0.02) {'
        + '   vec4 rDet = texture2D(uRockN, ps.xz * 2.6 + ps.xy * 1.4);'
        + '   nT = normalize(mix(nT, rDet.rgb, closeF * 0.35));'
        + '   alb *= (1.0 + (rDet.a - 0.5) * 0.22 * closeF);'
        + ' }'
        // Moos- & Graskappe auf nach oben weisenden Felsflaechen!
        + ' float mPat = rNoise(vP.xz * 0.38 + vAttr.x * 5.1);'
        + ' float moss = smoothstep(0.54, 0.85, Ng.y + (vAttr.y - 0.5) * 0.26 + (mPat - 0.5) * 0.22);'
        + ' if (moss > 0.02) {'
        + '   vec4 gA = texture2D(uGrass, vP.xz * 0.14); vec4 gN = texture2D(uGrassN, vP.xz * 0.14);'
        + '   vec3 mossAlb = mxLin(gA.rgb) * vec3(0.76, 0.88, 0.54);'
        + '   alb = mix(alb, mossAlb, moss * 0.88);'
        + '   ra = mix(ra, 0.88, moss * 0.75);'
        + '   nT = mix(nT, gN.rgb, moss * 0.65);'
        + ' }'
        + ' vec3 refZ = abs(Ng.z) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);'
        + ' vec3 Tw = normalize(cross(Ng, refZ)); vec3 Bw = normalize(cross(Ng, Tw));'
        + ' vec3 nt = nT * 2.0 - 1.0; nt.xy *= 1.55; vec3 N = normalize(nt.x * Tw + nt.y * Bw + nt.z * Ng);'
        + ' alb *= (1.0 - uNassG * 0.34); ra = mix(ra, max(0.18, ra * 0.52), uNassG * 0.65);'
        + ' vec3 k = karte(vP, 0.0); float ao = clamp(vAttr.z, 0.35, 1.0);'
        + ' float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + (hasSch && !leicht ? ' if (so > 0.001) so *= (1.0 - autoSchatten(vsp) * 0.85);' : '')
        + ' float nl = max(dot(N, SONNE), 0.0), nv = max(dot(N, V), 0.03);'
        + ' vec3 di = alb * ao * (sonF * (nl * so) + himF * ((0.45 + 0.55 * N.y) * k.g) + vec3(0.025, 0.022, 0.016) * sonF.g);'
        + ' float f0 = 0.042; float F = fres(f0, nv, ra) * (1.0 - 0.55 * moss);'
        + ' vec3 sp = mix(horF, himF, clamp(N.y * 0.8 + 0.2, 0.0, 1.0)) * (F * k.g * ao * (1.0 - 0.5 * ra));'
        + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 24.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.65 * moss); }'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp, -V, w)), 1.0); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Rock-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfMxCollectUniforms(gl, p, [
        'm', 'auge', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr', 'uRock', 'uRockN', 'uGrass', 'uGrassN', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S, hasSch,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        aa: gl.getAttribLocation(p, 'attr'),
        pv: new Float32Array(16),
        schM: new Float32Array(16),
      };
    }

    // VR / Nicht-U3 Fallback
    const nebelExpr = (typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)').replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec3 attr; uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vAttr; varying vec4 vView; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vAttr = attr; vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001)); vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vAttr; varying vec4 vView; varying float vsd;'
      + 'uniform sampler2D uRock; uniform sampler2D uGrass; uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + 'void main(){ vec3 N = normalize(vN); vec3 tw = pow(abs(N), vec3(4.0)); tw /= max(tw.x + tw.y + tw.z, 0.0001); vec3 ps = vP * 0.14;'
      + ' vec3 rA = (texture2D(uRock, ps.zy) * tw.x + texture2D(uRock, ps.xz) * tw.y + texture2D(uRock, ps.xy) * tw.z).rgb * 0.72;'
      + ' float moss = smoothstep(0.56, 0.86, N.y + (vAttr.y - 0.5) * 0.25);'
      + ' vec3 alb = mix(rA, texture2D(uGrass, vP.xz * 0.14).rgb * vec3(0.84, 0.92, 0.68), moss * 0.82) * clamp(vAttr.z, 0.4, 1.0);'
      + ' vec3 L = normalize(uSunDir); float ndl = max(dot(N, L), 0.0); vec3 col = alb * (mix(vec3(0.28, 0.25, 0.20), nebel, 0.5 + 0.5 * N.y) * 0.55 + sonne * ndl * 0.85);'
      + ' float f = ' + nebelExpr + '; gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Rock-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfMxCollectUniforms(gl, p, ['m', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir', 'uRock', 'uGrass']);
    return {
      p, u, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      aa: gl.getAttribLocation(p, 'attr'),
      pv: new Float32Array(16),
    };
  }

  // ---- 3D Alpha-Tested Wind-Swaying Wild Grass Tuft Shader (sonnengoldene gegenlicht-durchflutete Wildgras-Bueschel!) ----
  // Vertex-Layout: 9 Floats = 36 Byte: pos(3), uv(2), meta(4: x=rootX, y=rootZ, z=hueVar, w=swayAmp)
  function vfMxGrassProg(gl) {
    const useU3 = vfMxU3Aktiv(gl);
    const p = gl.createProgram();
    const vs = 'precision highp float;'
      + 'attribute vec3 p; attribute vec2 uv; attribute vec4 meta;'
      + 'uniform mat4 m; uniform vec3 auge; uniform float uZeitV; uniform float uWindV; uniform vec2 uFade;'
      + 'varying vec3 vP; varying vec2 vUv; varying vec3 vMeta;'
      + 'void main(){'
      + ' float d = length(meta.xy - auge.xz);'
      + ' float sc = 1.0 - smoothstep(uFade.x, uFade.y, d);'
      + ' if (sc < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = p; vUv = uv; vMeta = vec3(0.0); return; }'
      + ' vec3 wp = p;'
      // Sanftes Wegtauchen in den Boden am Rand der Sichtweite (null Popping!)
      + ' wp.y -= (1.0 - sc) * uv.y * 1.45;'
      // Natuerliche Doppel-Frequenz-Windwellen ueber die Huegel
      + ' float wSp = max(uWindV, 0.55);'
      + ' float ph = uZeitV * (1.65 + 0.45 * wSp) + meta.x * 0.22 + meta.y * 0.17;'
      + ' float gust = (sin(ph) + 0.42 * sin(ph * 2.17 + meta.x * 0.51)) * uv.y * uv.y * meta.w * wSp * sc;'
      + ' wp.x += gust; wp.z += gust * 0.62;'
      + ' gl_Position = m * vec4(wp, 1.0);'
      + ' vP = wp; vUv = uv; vMeta = vec3(meta.z, sc, uv.y);'
      + ' }';

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec2 vUv; varying vec3 vMeta;'
        + 'uniform vec3 auge; uniform sampler2D uTuft;'
        + vfU3Glsl(gl) + u3Karte
        + 'vec3 mxLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'void main(){'
        + ' vec4 tx = texture2D(uTuft, vec2(vUv.x, 1.0 - vUv.y));'
        + ' if (tx.a < 0.42 || vMeta.y < 0.02) discard;'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        // Natuerliches sonnengoldenes bis olivgruenes Wildgras (nahtlos in der Wiese, warme Gegenlicht-Spitzen!)
        + ' vec3 tint = mix(vec3(0.46, 0.58, 0.36), vec3(0.78, 0.72, 0.46), vMeta.x);'
        + ' vec3 al = mxLin(tx.rgb) * tint * (1.0 - uNassG * 0.28);'
        + ' float rAo = mix(0.24, 0.96, vMeta.z);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nl = 0.38 + 0.62 * clamp(SONNE.y * 1.15, 0.0, 1.0);'
        + ' float gegen = pow(max(dot(-V, SONNE), 0.0), 3.0);'
        + ' vec3 di = al * rAo * (sonF * (nl * so) + himF * (k.g * 0.88) + vec3(0.020, 0.018, 0.012) * sonF.g);'
        + ' vec3 trans = al * vec3(1.18, 1.14, 0.52) * sonF * (gegen * so * (0.24 + 0.76 * vMeta.z) * 0.62);'
        + ' gl_FragColor = vec4(raus(dunst(di + trans, -V, w)), 1.0); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Grass-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfMxCollectUniforms(gl, p, [
        'm', 'auge', 'uZeitV', 'uWindV', 'uFade', 'uTuft', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S,
        ap: gl.getAttribLocation(p, 'p'),
        auv: gl.getAttribLocation(p, 'uv'),
        ameta: gl.getAttribLocation(p, 'meta'),
        pv: new Float32Array(16),
      };
    }

    // VR / Nicht-U3 Fallback
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec2 vUv; varying vec3 vMeta;'
      + 'uniform sampler2D uTuft; uniform vec3 nebel; uniform vec3 sonne;'
      + 'void main(){ vec4 tx = texture2D(uTuft, vec2(vUv.x, 1.0 - vUv.y)); if (tx.a < 0.42 || vMeta.y < 0.02) discard;'
      + ' vec3 col = tx.rgb * mix(vec3(0.84, 0.94, 0.72), vec3(1.16, 1.08, 0.76), vMeta.x) * mix(0.45, 1.08, vMeta.z) * (sonne * 0.72 + nebel * 0.34);'
      + ' gl_FragColor = vec4(col, 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Grass-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfMxCollectUniforms(gl, p, ['m', 'auge', 'uZeitV', 'uWindV', 'uFade', 'uTuft', 'nebel', 'sonne']);
    return {
      p, u, u3: false, u3S: 0,
      ap: gl.getAttribLocation(p, 'p'),
      auv: gl.getAttribLocation(p, 'uv'),
      ameta: gl.getAttribLocation(p, 'meta'),
      pv: new Float32Array(16),
    };
  }

  // ---- Upgraded AAA Batched 3D-Prop-Shader (Glattes PBR ohne 26-cm-Voxelrauschen + Direktionale Schattenkarte!) ----
  // Vertex-Layout: 11 Floats = 44 Byte: pos(3), norm(3), col(3), pm(2: x=gloss/metal 0..1, y=ao 0..1 oder >1.05=emissive!)
  function vfMxPropProg(gl) {
    const useU3 = vfMxU3Aktiv(gl);
    const p = gl.createProgram();

    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const lod = !!(gl && typeof gl.getExtension === 'function' && gl.getExtension('EXT_shader_texture_lod'));
      const hasSch = !leicht || S > 1;
      const extHead = lod ? '#extension GL_EXT_shader_texture_lod : enable\n' : '';
      const u3Sch = (!leicht && typeof vfU3SchattenGlsl === 'function') ? vfU3SchattenGlsl(lod, gl) : 'float autoSchatten(vec3 s){ return 0.0; }';
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec2 pm; uniform mat4 m;' + (hasSch ? ' uniform mat4 schM;' : '')
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vPm;' + (hasSch ? ' varying vec3 vsp;' : '')
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vC = c; vPm = pm;'
        + (hasSch ? ' vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5;' : '') + ' }';
      const fs = extHead + '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vPm;' + (hasSch ? ' varying vec3 vsp;' : '') + ' uniform vec3 auge;'
        + vfU3Glsl(gl) + u3Karte + u3Glanz + (hasSch ? u3Sch : '')
        + 'vec3 mxLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN);'
        + ' float gloss = clamp(vPm.x, 0.0, 1.0);'
        + ' float emis = max(0.0, vPm.y - 1.05);'
        + ' float ao = clamp(vPm.y, 0.35, 1.0);'
        // Sanfte kontinuierliche Oberflaechen-Mikrovariation statt blockigem 26-cm-Voxelrauschen!
        + ' float smGrain = (sin(vP.x * 2.1 + vP.z * 1.7) * cos(vP.y * 2.6 - vP.x * 1.3)) * (0.022 * (1.0 - gloss * 0.72));'
        + ' vec3 al = mxLin(clamp(vC * (1.0 + smGrain), 0.0, 1.0)) * 0.90;'
        + ' float metal = smoothstep(0.50, 0.85, gloss);'
        + ' float ra = clamp(0.84 - gloss * 0.66, 0.12, 0.88);'
        + ' vec3 f0 = mix(vec3(0.04), al, metal * 0.78);'
        + ' vec3 k = karte(vP, 0.0);'
        + ' float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + (hasSch && !leicht ? ' if (so > 0.001) so *= (1.0 - autoSchatten(vsp) * 0.85);' : '')
        + ' float nl = max(dot(N, SONNE), 0.0), nv = max(dot(N, V), 0.03);'
        + ' float ob = 0.5 + 0.5 * N.y;'
        + ' vec3 diffCol = al * (1.0 - metal * 0.55);'
        + ' vec3 di = diffCol * ao * (sonF * (nl * so) + himF * ((0.42 + 0.58 * ob) * k.g) + vec3(0.036, 0.030, 0.021) * (sonF.g * (1.0 - ob)));'
        + ' float fSch = pow(1.0 - nv, 5.0);'
        + ' vec3 F = f0 + (max(vec3(1.0 - ra), f0) - f0) * fSch;'
        + ' vec3 Q = reflect(-V, N);'
        + ' vec3 skyR = mix(horF, himF * 1.25, clamp(Q.y * 1.5, 0.0, 1.0));'
        + ' vec3 sp = skyR * (F * k.g * ao * (1.0 - 0.42 * ra));'
        + ' if (nl * so > 0.001) {'
        + '   vec3 H = normalize(V + SONNE); float vh = max(dot(H, V), 0.0);'
        + '   vec3 Fh = f0 + (vec3(1.0) - f0) * pow(1.0 - vh, 5.0);'
        + '   sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 36.0)) * Fh;'
        + ' }'
        + ' float sunLum = dot(sonF, vec3(0.2126, 0.7152, 0.0722));'
        + ' float nightBoost = mix(3.2, 1.2, smoothstep(0.12, 0.65, sunLum));'
        + ' vec3 em = mxLin(clamp(vC, 0.0, 1.0)) * (emis * 2.2 * nightBoost);'
        + ' gl_FragColor = vec4(raus(dunst(di + sp + em, -V, w)), 1.0); }';

      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Prop-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfMxCollectUniforms(gl, p, [
        'm', 'auge', 'schM', 'sch', 'schw', 'schatt', 'schK', 'bildNr', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return {
        p, u, u3: true, u3S: S, hasSch,
        ap: gl.getAttribLocation(p, 'p'),
        an: gl.getAttribLocation(p, 'n'),
        ac: gl.getAttribLocation(p, 'c'),
        apm: gl.getAttribLocation(p, 'pm'),
        pv: new Float32Array(16),
        schM: new Float32Array(16),
      };
    }

    // Fallback-Pfad (WebXR VR Multiview / ohne VF.u3) — glattes PBR ohne Voxelrauschen!
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec2 pm;'
      + 'uniform mat4 m; uniform vec3 aug; uniform vec3 uSunDir;'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vPm; varying vec4 vView; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vC = c; vPm = pm;'
      + ' vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vec2 sHor = normalize(uSunDir.xz + vec2(0.0001));'
      + ' vsd = max(dot(dd, sHor), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vPm; varying vec4 vView; varying float vsd;'
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform vec3 uSunDir;'
      + 'void main(){'
      + ' vec3 N = normalize(vN); vec3 V = normalize(vView.xyz); vec3 L = normalize(uSunDir); vec3 H = normalize(L + V);'
      + ' float gloss = clamp(vPm.x, 0.0, 1.0); float emis = max(0.0, vPm.y - 1.05); float ao = clamp(vPm.y, 0.35, 1.0);'
      + ' float smGrain = (sin(vP.x * 2.1 + vP.z * 1.7) * cos(vP.y * 2.6 - vP.x * 1.3)) * (0.020 * (1.0 - gloss * 0.72));'
      + ' vec3 baseC = clamp(vC * (1.0 + smGrain), 0.0, 1.0);'
      + ' float ndl = max(dot(N, L), 0.0); float wrapL = clamp((dot(N, L) + 0.16) / 1.16, 0.0, 1.0);'
      + ' vec3 skyAmb = mix(nebel, vec3(0.72, 0.84, 1.0), 0.52); vec3 hemi = mix(vec3(0.32, 0.27, 0.21), skyAmb * 0.94, 0.5 + 0.5 * N.y);'
      + ' vec3 sunWarm = sonne * vec3(1.04, 0.98, 0.91); vec3 col = baseC * ao * (hemi * 0.50 + sunWarm * (mix(ndl, wrapL, 0.18) * 0.84));'
      + ' float spPow = 12.0 + gloss * gloss * 92.0; float spStr = 0.05 + gloss * gloss * 0.68;'
      + ' vec3 specTint = mix(sunWarm, baseC * 0.5 + sunWarm * 0.5, gloss * 0.60);'
      + ' col += specTint * (pow(max(dot(N, H), 0.0), spPow) * spStr * (0.3 + 0.7 * ndl));'
      + ' float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0); col += skyAmb * (fres * (0.04 + gloss * 0.36) * ao);'
      + ' float sunLum = dot(sonne, vec3(0.299, 0.587, 0.114)); float nightBoost = mix(2.10, 1.0, smoothstep(0.18, 0.58, sunLum));'
      + ' col += baseC * (emis * 1.45 * nightBoost);'
      + ' float f = ' + nebelExprV + '; gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Prop-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfMxCollectUniforms(gl, p, ['m', 'aug', 'nebel', 'dunst', 'sonne', 'uSunDir']);
    return {
      p, u, u3: false, u3S: 0, hasSch: false,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      apm: gl.getAttribLocation(p, 'pm'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- UV-Mapped PBR + Emissive OmegaSim MX Banner/Gantry/LED Atlas Shader (1 Drawcall!) ----
  // Vertex-Layout: 10 Floats = 40 Byte: pos(3), norm(3), uv(2), meta(2: x=gloss, y=emissive)
  function vfMxBannerProg(gl) {
    const useU3 = vfMxU3Aktiv(gl);
    const p = gl.createProgram();
    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const u3Glanz = typeof VF_U3_GLANZ_GLSL === 'string' ? VF_U3_GLANZ_GLSL : '';
      const vs = 'precision highp float;'
        + 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec2 meta; uniform mat4 m;'
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec2 vMeta;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vUv = uv; vMeta = meta; }';
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec2 vMeta;'
        + 'uniform vec3 auge; uniform sampler2D uBanner;'
        + vfU3Glsl(gl) + u3Karte + u3Glanz
        + 'vec3 mxLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;'
        + ' vec4 tx = texture2D(uBanner, vUv);'
        + ' vec3 al = mxLin(tx.rgb);'
        + ' float gloss = clamp(vMeta.x, 0.0, 1.0); float emis = max(0.0, vMeta.y);'
        + ' float ra = clamp(0.76 - gloss * 0.50, 0.18, 0.82);'
        + ' vec3 k = karte(vP, 0.0); float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nl = max(dot(N, SONNE), 0.0), nv = max(dot(N, V), 0.03);'
        + ' vec3 di = al * (sonF * (nl * so) + himF * ((0.46 + 0.54 * (0.5 + 0.5 * N.y)) * k.g) + vec3(0.03, 0.025, 0.018) * sonF.g);'
        + ' float F = fres(0.04, nv, ra); vec3 sp = vec3(0.0);'
        + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 24.0) * fres(0.04, max(dot(H, V), 0.0), 0.0)); }'
        + ' float sunLum = dot(sonF, vec3(0.2126, 0.7152, 0.0722));'
        + ' float nightBoost = mix(2.6, 1.15, smoothstep(0.12, 0.65, sunLum));'
        + ' vec3 em = al * (emis * 2.2 * nightBoost);'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp + em, -V, w)), 1.0); }';
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Banner-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfMxCollectUniforms(gl, p, [
        'm', 'auge', 'uBanner', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return { p, u, u3: true, u3S: S, ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), auv: gl.getAttribLocation(p, 'uv'), am: gl.getAttribLocation(p, 'meta'), pv: new Float32Array(16) };
    }
    const nebelExpr = (typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)').replace(/\bvd\b/g, 'vView.w');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec2 meta; uniform mat4 m; uniform vec3 aug;'
      + 'varying vec3 vN; varying vec2 vUv; varying vec2 vMeta; varying vec4 vView;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vN = n; vUv = uv; vMeta = meta; vView = vec4(aug - p, gl_Position.w); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vN; varying vec2 vUv; varying vec2 vMeta; varying vec4 vView;'
      + 'uniform sampler2D uBanner; uniform vec3 nebel; uniform vec3 sonne; uniform vec3 uSunDir;'
      + 'void main(){ vec3 N = normalize(vN); vec3 V = normalize(vView.xyz); if (dot(N, V) < 0.0) N = -N;'
      + ' vec3 al = texture2D(uBanner, vUv).rgb; float ndl = max(dot(N, normalize(uSunDir)), 0.0);'
      + ' vec3 col = al * (nebel * 0.42 + sonne * (0.28 + 0.72 * ndl)) + al * (vMeta.y * 1.45);'
      + ' float f = ' + nebelExpr + '; gl_FragColor = vec4(mix(col, nebel, f), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Banner-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfMxCollectUniforms(gl, p, ['m', 'aug', 'uBanner', 'nebel', 'sonne', 'uSunDir']);
    return { p, u, u3: false, u3S: 0, ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), auv: gl.getAttribLocation(p, 'uv'), am: gl.getAttribLocation(p, 'meta'), pv: new Float32Array(16) };
  }

  // ---- Wind-Flutter Cloth Shader fuer MX-Kursband (Kettenlinie) & Feather-Flag-Segel (1 Drawcall!) ----
  // Vertex-Layout: 11 Floats = 44 Byte: pos(3), norm(3), col(3), wind(2: x=flutterAmp, y=phaseSeed)
  function vfMxClothProg(gl) {
    const useU3 = vfMxU3Aktiv(gl);
    const p = gl.createProgram();
    const vs = 'precision highp float;'
      + 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec2 wind;'
      + 'uniform mat4 m; uniform float uZeitC; uniform float uWindC;'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC;'
      + 'void main(){'
      + ' vec3 wp = p; float wSp = max(uWindC, 0.70);'
      + ' float amp = wind.x * wSp;'
      + ' if (amp > 0.001) {'
      + '   float ph = uZeitC * (5.2 + 1.4 * wSp) + wind.y * 6.283 + p.x * 0.48 + p.z * 0.42;'
      + '   float flt = (sin(ph) * 0.68 + sin(ph * 2.13 + 1.4) * 0.32) * amp;'
      + '   wp += n * flt + vec3(0.0, abs(flt) * 0.16, 0.0);'
      + ' }'
      + ' gl_Position = m * vec4(wp, 1.0); vP = wp; vN = n; vC = c; }';
    if (useU3) {
      const S = typeof vfU3Stufe === 'function' ? vfU3Stufe() : 3;
      const leicht = typeof vfU3Leicht === 'function' && vfU3Leicht();
      const u3Karte = typeof vfU3KarteGlsl === 'function' ? vfU3KarteGlsl(gl) : 'vec3 karte(vec3 p, float h){ return vec3(1.0, 1.0, 0.0); }';
      const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
        + VF_ROH
        + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; uniform vec3 auge;'
        + vfU3Glsl(gl) + u3Karte
        + 'vec3 mxLin(vec3 x){ return x * (x * (x * 0.305306 + 0.682171) + 0.012523); }'
        + 'void main(){'
        + ' vec3 V = auge - vP; float w = length(V); V /= max(w, 0.0001);'
        + ' vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;'
        + ' vec3 al = mxLin(vC); vec3 k = karte(vP, 0.0); float so = k.r * ' + (leicht ? '1.0' : 'wolkenSchatten(vP.xz)') + ';'
        + ' float nl = max(dot(N, SONNE), 0.0); float back = max(dot(-N, SONNE), 0.0);'
        + ' vec3 di = al * (sonF * ((nl + back * 0.42) * so) + himF * (0.68 * k.g) + vec3(0.03, 0.025, 0.018) * sonF.g);'
        + ' gl_FragColor = vec4(raus(dunst(di, -V, w)), 1.0); }';
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Cloth-U3-Shader');
      if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
      const u = vfMxCollectUniforms(gl, p, [
        'm', 'auge', 'uZeitC', 'uWindC', 'sbTx', 'sbB', 'sbF', 'sbAn',
        'sonF', 'himF', 'horF', 'dunF', 'dunstK', 'uSonD_', 'uZeitG', 'uNassG', 'uWolkeG', 'uNebelH', 'uBlitz', 'uWind', 'uBodenH', 'uCine', 'hdrAus_',
      ]);
      return { p, u, u3: true, u3S: S, ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), ac: gl.getAttribLocation(p, 'c'), aw: gl.getAttribLocation(p, 'wind'), pv: new Float32Array(16) };
    }
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; uniform vec3 sonne; uniform vec3 nebel; uniform vec3 uSunDir;'
      + 'void main(){ vec3 N = normalize(vN); vec3 L = normalize(uSunDir); float ndl = abs(dot(N, L)) * 0.72 + 0.28;'
      + ' gl_FragColor = vec4(vC * (sonne * ndl + nebel * 0.35), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Cloth-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = vfMxCollectUniforms(gl, p, ['m', 'uZeitC', 'uWindC', 'sonne', 'nebel', 'uSunDir']);
    return { p, u, u3: false, u3S: 0, ap: gl.getAttribLocation(p, 'p'), an: gl.getAttribLocation(p, 'n'), ac: gl.getAttribLocation(p, 'c'), aw: gl.getAttribLocation(p, 'wind'), pv: new Float32Array(16) };
  }

  // ---- Geometrie-Helfer fuer gefaste, mehrschichtige AAA-3D-Props (11 Floats/Vertex) ----
  function vfMxPropTri(out, a, b, c, col, gloss, ao) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const glv = gloss !== undefined ? gloss : 0.22;
    const aov = ao !== undefined ? ao : 1.0;
    out.push(a[0], a[1], a[2], nx, ny, nz, col[0], col[1], col[2], glv, aov);
    out.push(b[0], b[1], b[2], nx, ny, nz, col[0], col[1], col[2], glv, aov);
    out.push(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2], glv, aov);
  }
  function vfMxPropQuad(out, a, b, c, d, col, gloss, ao) {
    vfMxPropTri(out, a, b, c, col, gloss, ao);
    vfMxPropTri(out, a, c, d, col, gloss, ao);
  }
  // Gefaster / abgerundeter Quader mit 45-Grad-Bevel & Grund-AO
  function vfMxPropBox(out, cx, cy, cz, sx, sy, sz, yaw, col, bevel, gloss, ao) {
    const s = VF_MX_MASSSTAB;
    const hx = sx * 0.5 * s, hy = sy * 0.5 * s, hz = sz * 0.5 * s;
    const bv = Math.min(hx, hy, hz) * (bevel || 0.14);
    const cyw = Math.cos(yaw || 0), syw = Math.sin(yaw || 0);
    const bx = cx * s, by = cy * s, bz = cz * s;
    const pt = (lx, ly, lz) => [bx + lx * cyw - lz * syw, by + ly, bz + lx * syw + lz * cyw];
    const ix = hx - bv, iy = hy - bv, iz = hz - bv;
    const g = gloss !== undefined ? gloss : 0.24;
    const a = ao !== undefined ? ao : 1.0;
    const p000 = pt(-hx, -hy, -hz), p100 = pt(hx, -hy, -hz), p101 = pt(hx, -hy, hz), p001 = pt(-hx, -hy, hz);
    const p010 = pt(-hx, iy, -hz),  p110 = pt(hx, iy, -hz),  p111 = pt(hx, iy, hz),  p011 = pt(-hx, iy, hz);
    const t010 = pt(-ix, hy, -iz),  t110 = pt(ix, hy, -iz),  t111 = pt(ix, hy, iz),  t011 = pt(-ix, hy, iz);
    vfMxPropQuad(out, p001, p101, p111, p011, col, g, a);
    vfMxPropQuad(out, p100, p000, p010, p110, col, g, a);
    vfMxPropQuad(out, p101, p100, p110, p111, col, g, a);
    vfMxPropQuad(out, p000, p001, p011, p010, col, g, a);
    const hi = [Math.min(1, col[0] * 1.08), Math.min(1, col[1] * 1.08), Math.min(1, col[2] * 1.08)];
    vfMxPropQuad(out, p011, p111, t111, t011, hi, Math.min(1, g + 0.12), a);
    vfMxPropQuad(out, p110, p010, t010, t110, hi, Math.min(1, g + 0.12), a);
    vfMxPropQuad(out, p111, p110, t110, t111, hi, Math.min(1, g + 0.12), a);
    vfMxPropQuad(out, p010, p011, t011, t010, hi, Math.min(1, g + 0.12), a);
    vfMxPropQuad(out, t011, t111, t110, t010, col, g, a);
  }
  // Glatt-schattiertes rundes Rohr / Strebe / Zylinder zwischen p0, p1 (echte radiale Vertex-Normalen, null Facetten!)
  function vfMxPropCyl(out, p0, p1, r0M, r1M, seg, col, gloss, capped, ao) {
    const s = VF_MX_MASSSTAB;
    const ax = p0[0] * s, ay = p0[1] * s, az = p0[2] * s;
    const bx = p1[0] * s, by = p1[1] * s, bz = p1[2] * s;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return;
    const fx = dx / L, fy = dy / L, fz = dz / L;
    const rx = Math.abs(fy) > 0.9 ? 1 : 0, ry = 0, rz = Math.abs(fy) > 0.9 ? 0 : 1;
    let ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = fy * uz - fz * uy, vy = fz * ux - fx * uz, vz = fx * uy - fy * ux;
    const ra = r0M * s, rb = r1M * s;
    const g = gloss !== undefined ? gloss : 0.48;
    const aov = ao !== undefined ? ao : 1.0;
    const cA = [ax, ay, az], cB = [bx, by, bz];
    const slopeK = (ra - rb) / L;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const ca0 = Math.cos(a0), sa0 = Math.sin(a0), ca1 = Math.cos(a1), sa1 = Math.sin(a1);
      const r0x = ux * ca0 + vx * sa0, r0y = uy * ca0 + vy * sa0, r0z = uz * ca0 + vz * sa0;
      const r1x = ux * ca1 + vx * sa1, r1y = uy * ca1 + vy * sa1, r1z = uz * ca1 + vz * sa1;
      const q0 = [ax + r0x * ra, ay + r0y * ra, az + r0z * ra];
      const q1 = [ax + r1x * ra, ay + r1y * ra, az + r1z * ra];
      const q2 = [bx + r1x * rb, by + r1y * rb, bz + r1z * rb];
      const q3 = [bx + r0x * rb, by + r0y * rb, bz + r0z * rb];
      let n0x = r0x + fx * slopeK, n0y = r0y + fy * slopeK, n0z = r0z + fz * slopeK;
      const l0 = Math.hypot(n0x, n0y, n0z) || 1; n0x /= l0; n0y /= l0; n0z /= l0;
      let n1x = r1x + fx * slopeK, n1y = r1y + fy * slopeK, n1z = r1z + fz * slopeK;
      const l1 = Math.hypot(n1x, n1y, n1z) || 1; n1x /= l1; n1y /= l1; n1z /= l1;
      // Glatt-schattiertes Mantel-Quad (2 Dreiecke mit echten radialen Normalen!)
      out.push(q0[0], q0[1], q0[2], n0x, n0y, n0z, col[0], col[1], col[2], g, aov);
      out.push(q1[0], q1[1], q1[2], n1x, n1y, n1z, col[0], col[1], col[2], g, aov);
      out.push(q2[0], q2[1], q2[2], n1x, n1y, n1z, col[0], col[1], col[2], g, aov);
      out.push(q0[0], q0[1], q0[2], n0x, n0y, n0z, col[0], col[1], col[2], g, aov);
      out.push(q2[0], q2[1], q2[2], n1x, n1y, n1z, col[0], col[1], col[2], g, aov);
      out.push(q3[0], q3[1], q3[2], n0x, n0y, n0z, col[0], col[1], col[2], g, aov);
      if (capped) {
        vfMxPropTri(out, cA, q1, q0, col, g, aov * 0.92);
        vfMxPropTri(out, cB, q3, q2, col, g, aov * 0.96);
      }
    }
  }
  // Glatte 20-Segment-Rundstahlrohre statt oktagonaler 8-Seg-Low-Poly-Rohre!
  function vfMxPropStrut(out, p0, p1, radM, col, gloss) {
    vfMxPropCyl(out, p0, p1, radM, radM, 20, col, gloss !== undefined ? gloss : 0.52, false, 1.0);
  }
  // UV-gemapptes Banner-/Gantry-/LED-/Distanztafel-Quad in den Banner-Atlas-VBO (10 Floats/Vertex)
  function vfMxBannerQuad(bannerOut, cx, cy, cz, wM, hM, yaw, tileIdx, doubleSided, gloss, emis) {
    if (!bannerOut) return;
    const uv = VF_MX_BANNER_UVS[tileIdx] || VF_MX_BANNER_UVS[0];
    const s = VF_MX_MASSSTAB;
    const hw = wM * 0.5 * s, hh = hM * 0.5 * s;
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    const bx = cx * s, by = cy * s, bz = cz * s;
    const nx = -sa, ny = 0, nz = ca;
    const rx = ca * hw, rz = sa * hw;
    const g = gloss !== undefined ? gloss : 0.36;
    const em = emis !== undefined ? emis : 0.0;
    const pBL = [bx - rx, by - hh, bz - rz];
    const pBR = [bx + rx, by - hh, bz + rz];
    const pTR = [bx + rx, by + hh, bz + rz];
    const pTL = [bx - rx, by + hh, bz - rz];
    const pushV = (p, u, v, nnx, nnz) => {
      bannerOut.push(p[0], p[1], p[2], nnx, ny, nnz, u, v, g, em);
    };
    // Vorderseite (+Z lokal): links = -X (u0), rechts = +X (u1), oben = v0 (Canvas y=0), unten = v1
    pushV(pBL, uv[0], uv[3], nx, nz);
    pushV(pBR, uv[2], uv[3], nx, nz);
    pushV(pTR, uv[2], uv[1], nx, nz);
    pushV(pBL, uv[0], uv[3], nx, nz);
    pushV(pTR, uv[2], uv[1], nx, nz);
    pushV(pTL, uv[0], uv[1], nx, nz);
    if (doubleSided) {
      const offB = 0.04 * s;
      const bBL = [pBR[0] - nx * offB, pBR[1], pBR[2] - nz * offB];
      const bBR = [pBL[0] - nx * offB, pBL[1], pBL[2] - nz * offB];
      const bTR = [pTL[0] - nx * offB, pTL[1], pTL[2] - nz * offB];
      const bTL = [pTR[0] - nx * offB, pTR[1], pTR[2] - nz * offB];
      pushV(bBL, uv[0], uv[3], -nx, -nz);
      pushV(bBR, uv[2], uv[3], -nx, -nz);
      pushV(bTR, uv[2], uv[1], -nx, -nz);
      pushV(bBL, uv[0], uv[3], -nx, -nz);
      pushV(bTR, uv[2], uv[1], -nx, -nz);
      pushV(bTL, uv[0], uv[1], -nx, -nz);
    }
  }
  // Wind-animiertes Stoff-/Kursband-Quad (11 Floats/Vertex: pos3, norm3, col3, flutterAmp, phaseSeed)
  function vfMxClothQuad(clothOut, a, b, c, d, col, ampA, ampB, ampC, ampD, seed) {
    if (!clothOut) return;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const sd = seed || 0;
    clothOut.push(a[0], a[1], a[2], nx, ny, nz, col[0], col[1], col[2], ampA, sd);
    clothOut.push(b[0], b[1], b[2], nx, ny, nz, col[0], col[1], col[2], ampB, sd);
    clothOut.push(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2], ampC, sd);
    clothOut.push(a[0], a[1], a[2], nx, ny, nz, col[0], col[1], col[2], ampA, sd);
    clothOut.push(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2], ampC, sd);
    clothOut.push(d[0], d[1], d[2], nx, ny, nz, col[0], col[1], col[2], ampD, sd);
  }
  // Gepolsterter Vinyl-Tuff-Block (abgerundetes Kissenprofil mit Boden-Skid statt Lego-Quader!)
  function vfMxPropTuffBlock(out, cx, cy, cz, yaw, col, colDark) {
    const s = VF_MX_MASSSTAB;
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    const pt = (lx, ly, lz) => [(cx + lx * ca - lz * sa) * s, (cy + ly) * s, (cz + lx * sa + lz * ca) * s];
    // Schwarze Boden-Gummischuerze
    vfMxPropBox(out, cx, cy + 0.05, cz, 0.68, 0.10, 1.56, yaw, colDark, 0.24, 0.16, 0.80);
    // Abgerundetes Vinyl-Kissenprofil (12-Segment-Superellipse entlang der 1,50 m Laenge mit weichen Endkappen!)
    const seg = 12, nLen = 3;
    const rx = 0.34, ry = 0.33, yMid = 0.41, hl = 0.75;
    const zSlices = [-hl, -hl * 0.78, hl * 0.78, hl];
    const scaleSlices = [0.76, 1.04, 1.04, 0.76];
    const rings = [];
    for (let zi = 0; zi <= nLen; zi++) {
      const lz = zSlices[zi], sc = scaleSlices[zi];
      const ring = [];
      for (let i = 0; i < seg; i++) {
        const th = (i / seg) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        // Superellipse n=1.45 -> prall gepolsterte Kissenform mit weich gerundeten Schultern!
        const lx = Math.sign(ct) * Math.pow(Math.abs(ct), 0.72) * rx * sc;
        const ly = yMid + Math.sign(st) * Math.pow(Math.abs(st), 0.72) * ry * sc;
        ring.push(pt(lx, ly, lz));
      }
      rings.push(ring);
    }
    const hiCol = [Math.min(1, col[0] * 1.07), Math.min(1, col[1] * 1.07), Math.min(1, col[2] * 1.07)];
    for (let zi = 0; zi < nLen; zi++) {
      for (let i = 0; i < seg; i++) {
        const ni = (i + 1) % seg;
        const isTop = i >= 1 && i <= 4;
        const isBot = i >= 7 && i <= 10;
        const ao = isBot ? 0.78 : (isTop ? 1.0 : 0.92);
        vfMxPropQuad(out, rings[zi][i], rings[zi][ni], rings[zi + 1][ni], rings[zi + 1][i], isTop ? hiCol : col, 0.36, ao);
      }
    }
    const capF = pt(0, yMid, -hl - 0.04), capB = pt(0, yMid, hl + 0.04);
    for (let i = 0; i < seg; i++) {
      const ni = (i + 1) % seg;
      vfMxPropTri(out, capF, rings[0][ni], rings[0][i], col, 0.30, 0.88);
      vfMxPropTri(out, capB, rings[nLen][i], rings[nLen][ni], col, 0.30, 0.88);
    }
  }
  // Goldener Stroh-Heuballen (abgerundeter Strohkern + 2 straffe dunkle Bindegarne!)
  function vfMxPropHayBale(out, cx, cy, cz, yaw, seed) {
    const tone = vfMxHash2(seed || 1, 73);
    const colStraw = [0.76 + tone * 0.08, 0.62 + tone * 0.07, 0.27 + tone * 0.05];
    const colStrawDk = [0.58 + tone * 0.06, 0.46 + tone * 0.05, 0.19 + tone * 0.04];
    const colTwine = [0.22, 0.17, 0.11];
    vfMxPropBox(out, cx, cy + 0.28, cz, 0.62, 0.56, 1.18, yaw, colStraw, 0.28, 0.06, 0.92);
    vfMxPropBox(out, cx, cy + 0.08, cz, 0.65, 0.14, 1.20, yaw, colStrawDk, 0.26, 0.04, 0.78);
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    for (const tz of [-0.30, 0.30]) {
      const bx = cx - tz * sa, bz = cz + tz * ca;
      vfMxPropBox(out, bx, cy + 0.28, bz, 0.64, 0.58, 0.035, yaw, colTwine, 0.15, 0.08, 0.85);
    }
  }
  // Mehrteiliger gelber Track-Prep-Kompaktbagger (Kettenlaufwerk, Dozerschild, offene ROPS-Kabine, Ausleger + Löffel!)
  function vfMxPropExcavator(out, cx, cy, cz, yaw) {
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    const loc = (lx, ly, lz) => [cx + lx * ca - lz * sa, cy + ly, cz + lx * sa + lz * ca];
    const colCatYel  = [0.88, 0.64, 0.08];
    const colCatDk   = [0.16, 0.17, 0.19];
    const colSteel   = [0.28, 0.30, 0.34];
    const colChrome  = [0.78, 0.81, 0.85];
    const colBeacon  = [1.00, 0.56, 0.08];
    // 1. Kettenlaufwerk (links & rechts) + 24-Seg Antriebsraeder & Leitrollen + Planierschild
    for (const sx of [-0.92, 0.92]) {
      const pT = loc(sx, 0.36, 0);
      vfMxPropBox(out, pT[0], pT[1], pT[2], 0.42, 0.56, 2.75, yaw, colCatDk, 0.24, 0.18, 0.84);
      const pMid = loc(sx, 0.36, 0);
      vfMxPropBox(out, pMid[0], pMid[1], pMid[2], 0.46, 0.24, 2.20, yaw, colSteel, 0.16, 0.35, 0.88);
      for (const tz of [-1.22, 1.22]) {
        const pw = loc(sx, 0.36, tz);
        vfMxPropWheel(out, pw[0], pw[1], pw[2], 0.34, 0.44, yaw, colCatDk, colSteel);
      }
    }
    const pUnder = loc(0, 0.44, 0);
    vfMxPropBox(out, pUnder[0], pUnder[1], pUnder[2], 1.55, 0.30, 1.75, yaw, colCatDk, 0.16, 0.35, 0.84);
    // Dozer-Planierschild vorne (+Z)
    const pBlade = loc(0, 0.34, 2.08);
    vfMxPropBox(out, pBlade[0], pBlade[1], pBlade[2], 2.28, 0.56, 0.22, yaw, colCatYel, 0.18, 0.44, 0.92);
    vfMxPropStrut(out, loc(-0.68, 0.36, 1.05), loc(-0.68, 0.28, 1.98), 0.065, colSteel, 0.50);
    vfMxPropStrut(out, loc(0.68, 0.36, 1.05), loc(0.68, 0.28, 1.98), 0.065, colSteel, 0.50);
    // 2. Drehkranz, gelber Oberwagen, Gegengewicht, Lueftungsgitter & Auspuffrohr
    vfMxPropCyl(out, loc(0, 0.58, 0), loc(0, 0.82, 0), 0.68, 0.68, 24, colCatDk, 0.42, true, 0.86);
    const pBody = loc(0, 1.26, -0.35);
    vfMxPropBox(out, pBody[0], pBody[1], pBody[2], 1.92, 0.86, 2.38, yaw, colCatYel, 0.20, 0.50, 0.96);
    const pCntr = loc(0, 1.28, -1.46);
    vfMxPropBox(out, pCntr[0], pCntr[1], pCntr[2], 1.84, 0.78, 0.46, yaw, colCatDk, 0.28, 0.36, 0.90);
    const pVent = loc(0.97, 1.32, -0.68);
    vfMxPropBox(out, pVent[0], pVent[1], pVent[2], 0.06, 0.46, 0.92, yaw, colCatDk, 0.12, 0.25, 0.82);
    vfMxPropCyl(out, loc(0.62, 1.68, -1.18), loc(0.62, 2.48, -1.26), 0.055, 0.048, 20, colCatDk, 0.45, true, 0.92);
    // 3. Offene 4-Pfosten-ROPS-Kabine (Sitz, Joysticks, Dach & orange Rundumleuchte!)
    const cabX = -0.38, cabZ = 0.22;
    for (const dx of [-0.52, 0.52]) for (const dz of [-0.58, 0.58]) {
      vfMxPropStrut(out, loc(cabX + dx, 1.62, cabZ + dz), loc(cabX + dx, 2.74, cabZ + dz), 0.048, colCatDk, 0.52);
    }
    const pRoof = loc(cabX, 2.78, cabZ);
    vfMxPropBox(out, pRoof[0], pRoof[1], pRoof[2], 1.18, 0.14, 1.34, yaw, colCatYel, 0.22, 0.48, 0.98);
    const pSeat = loc(cabX, 1.98, cabZ - 0.14);
    vfMxPropBox(out, pSeat[0], pSeat[1], pSeat[2], 0.54, 0.62, 0.48, yaw, colCatDk, 0.22, 0.20, 0.86);
    vfMxPropCyl(out, loc(cabX, 2.84, cabZ - 0.35), loc(cabX, 3.06, cabZ - 0.35), 0.085, 0.078, 16, colBeacon, 0.35, true, 1.75);
    // 4. Zweistufiger Ausleger + Stiel + 20-Seg Chrom-Hydraulikzylinder + gezahnter Tiefbagger-Loeffel!
    const bx = 0.48;
    const pRoot = loc(bx, 1.25, 0.78);
    const pElbow = loc(bx, 3.15, 2.15);
    const pTip = loc(bx, 1.55, 3.55);
    const pBkt = loc(bx, 0.55, 3.25);
    vfMxPropStrut(out, pRoot, pElbow, 0.155, colCatYel, 0.48);
    vfMxPropStrut(out, pElbow, pTip, 0.125, colCatYel, 0.48);
    vfMxPropStrut(out, pTip, pBkt, 0.095, colCatDk, 0.45);
    // Hydraulik-Zylinder (schwarzer Mantel + 20-Seg glänzende Chrom-Kolbenstange)
    const pCyl1A = loc(bx, 0.96, 1.05), pCyl1M = loc(bx, 1.72, 1.65), pCyl1B = loc(bx, 2.38, 2.02);
    vfMxPropCyl(out, pCyl1A, pCyl1M, 0.078, 0.078, 20, colCatDk, 0.42, true);
    vfMxPropCyl(out, pCyl1M, pCyl1B, 0.048, 0.048, 20, colChrome, 0.88, true);
    const pCyl2A = loc(bx, 2.92, 1.72), pCyl2M = loc(bx, 2.96, 2.35), pCyl2B = loc(bx, 2.68, 2.86);
    vfMxPropCyl(out, pCyl2A, pCyl2M, 0.068, 0.068, 20, colCatDk, 0.42, true);
    vfMxPropCyl(out, pCyl2M, pCyl2B, 0.042, 0.042, 20, colChrome, 0.88, true);
    // Baggerloeffel mit 4 Stahlzaehnen
    const pBktBox = loc(bx, 0.48, 3.16);
    vfMxPropBox(out, pBktBox[0], pBktBox[1], pBktBox[2], 0.72, 0.54, 0.68, yaw, colCatDk, 0.22, 0.42, 0.88);
    for (const tz of [-0.24, -0.08, 0.08, 0.24]) {
      const pTooth = loc(bx + tz, 0.24, 2.74);
      vfMxPropBox(out, pTooth[0], pTooth[1], pTooth[2], 0.08, 0.09, 0.24, yaw, colSteel, 0.16, 0.55, 0.90);
    }
  }
  // Detailliertes LKW-Rad (24-Segment-Reifen + gefaste 24-Segment-Felge + Radnabe!)
  function vfMxPropWheel(out, cx, cy, cz, radM, widthM, yaw, colTire, colRim) {
    const hw = widthM * 0.5;
    const rx = Math.cos(yaw || 0), rz = Math.sin(yaw || 0);
    const pL = [cx - rx * hw, cy, cz - rz * hw];
    const pR = [cx + rx * hw, cy, cz + rz * hw];
    vfMxPropCyl(out, pL, pR, radM, radM, 24, colTire, 0.14, true, 0.88);
    const pLr = [cx - rx * (hw + 0.03), cy, cz - rz * (hw + 0.03)];
    const pRr = [cx + rx * (hw + 0.03), cy, cz + rz * (hw + 0.03)];
    vfMxPropCyl(out, pLr, pRr, radM * 0.56, radM * 0.56, 24, colRim, 0.72, true, 0.98);
  }
  // MX-vs-ATV-Style Zone-Portal-Bogen (Betonfundamente, 20-Seg 4-Rohr-Fachwerk-Pfeiler + UV-gemapptes Zonen-Schild!)
  function vfMxPropArch(out, bannerOut, cx, cz, yaw, spanM, heightM, colMain, colAcc, groundY, tileIdx) {
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    const colConc = [0.54, 0.52, 0.48], colSteel = [0.24, 0.27, 0.32], colHi = [0.52, 0.56, 0.62], colDark = [0.13, 0.15, 0.18];
    const loc = (lx, ly, lz) => [cx + lx * ca - lz * sa, ly, cz + lx * sa + lz * ca];
    const halfSpan = spanM * 0.5;
    const yL = groundY(cx - halfSpan * ca, cz - halfSpan * sa);
    const yR = groundY(cx + halfSpan * ca, cz + halfSpan * sa);
    const yTop = Math.max(yL, yR) + heightM;
    for (const sg of [-1, 1]) {
      const px = sg * halfSpan;
      const yb = sg < 0 ? yL : yR;
      const foot = loc(px, yb + 0.28, 0);
      vfMxPropBox(out, foot[0], foot[1], foot[2], 1.25, 0.58, 1.25, yaw, colConc, 0.18, 0.12, 0.88);
      for (const ox of [-0.32, 0.32]) for (const oz of [-0.32, 0.32]) {
        vfMxPropStrut(out, loc(px + ox, yb + 0.48, oz), loc(px + ox, yTop, oz), 0.085, colHi, 0.62);
      }
      const tiers = 5;
      for (let t = 0; t < tiers; t++) {
        const y0 = yb + 0.6 + (t / tiers) * (yTop - yb - 0.7);
        const y1 = yb + 0.6 + ((t + 1) / tiers) * (yTop - yb - 0.7);
        vfMxPropStrut(out, loc(px - 0.32, y0, -0.32), loc(px + 0.32, y1, -0.32), 0.048, colSteel, 0.50);
        vfMxPropStrut(out, loc(px + 0.32, y0,  0.32), loc(px - 0.32, y1,  0.32), 0.048, colSteel, 0.50);
        vfMxPropStrut(out, loc(px - 0.32, y0,  0.32), loc(px - 0.32, y1, -0.32), 0.044, colSteel, 0.50);
        vfMxPropStrut(out, loc(px + 0.32, y0, -0.32), loc(px + 0.32, y1,  0.32), 0.044, colSteel, 0.50);
      }
      vfMxPropStrut(out, loc(px - sg * 0.32, yTop - 1.5, 0), loc(px - sg * 1.9, yTop - 0.18, 0), 0.075, colMain, 0.52);
    }
    const cTop = loc(0, yTop + 0.28, 0);
    vfMxPropBox(out, cTop[0], cTop[1], cTop[2], spanM + 1.4, 1.38, 0.80, yaw, colDark, 0.14, 0.38);
    const cBar = loc(0, yTop + 1.04, 0);
    vfMxPropBox(out, cBar[0], cBar[1], cBar[2], spanM + 1.6, 0.22, 0.90, yaw, colMain, 0.22, 0.48);
    if (bannerOut && tileIdx !== undefined) {
      const fPos = loc(0, yTop + 0.28, 0.43);
      const bPos = loc(0, yTop + 0.28, -0.43);
      vfMxBannerQuad(bannerOut, fPos[0], fPos[1], fPos[2], Math.min(spanM - 1.2, 11.2), 1.22, yaw, tileIdx, false, 0.34, 0.08);
      vfMxBannerQuad(bannerOut, bPos[0], bPos[1], bPos[2], Math.min(spanM - 1.2, 11.2), 1.22, yaw + Math.PI, tileIdx, false, 0.34, 0.08);
    } else {
      const segs = 10;
      const segW = (spanM - 0.8) / segs;
      for (let i = 0; i < segs; i++) {
        const lx = -(spanM - 0.8) * 0.5 + (i + 0.5) * segW;
        const bp = loc(lx, yTop + 0.28, 0);
        vfMxPropBox(out, bp[0], bp[1], bp[2], segW * 0.92, 0.56, 0.88, yaw, (i & 1) ? colAcc : colMain, 0.08, 0.36);
      }
    }
  }
  // Gebogene MX-vs-ATV Feather-Banner-Flagge (16-Seg runder Fiberglas-Mast + windflatterndes Segel im Cloth-Shader!)
  function vfMxPropFlag(out, clothOut, cx, cy, cz, yaw, heightM, colA, colB, seed) {
    const s = VF_MX_MASSSTAB;
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    const colPole = [0.22, 0.24, 0.28];
    const loc = (lx, ly, lz) => [cx + lx * ca - lz * sa, cy + ly, cz + lx * sa + lz * ca];
    vfMxPropBox(out, cx, cy + 0.08, cz, 0.46, 0.16, 0.46, yaw, colPole, 0.22, 0.30, 0.85);
    const nSeg = 7;
    let prev = loc(0, 0.12, 0);
    const sailPts = [];
    for (let i = 1; i <= nSeg; i++) {
      const u = i / nSeg;
      const bend = Math.pow(u, 2.25) * 0.96;
      const cur = loc(bend, 0.12 + u * heightM, 0);
      vfMxPropCyl(out, prev, cur, 0.040 * (1 - u * 0.35), 0.040 * (1 - u * 0.45), 16, colPole, 0.55, false);
      if (u >= 0.18) sailPts.push({ p: cur, u });
      prev = cur;
    }
    const sd = seed !== undefined ? seed : ((cx * 0.17 + cz * 0.23) % 10);
    for (let i = 0; i < sailPts.length - 1; i++) {
      const a = sailPts[i], b = sailPts[i + 1];
      const wA = 0.78 * Math.sin(a.u * Math.PI * 0.85 + 0.25);
      const wB = 0.78 * Math.sin(b.u * Math.PI * 0.85 + 0.25);
      const fA = [a.p[0] * s, a.p[1] * s, a.p[2] * s];
      const fB = [b.p[0] * s, b.p[1] * s, b.p[2] * s];
      const tA = [(a.p[0] + wA * ca) * s, (a.p[1] - 0.18) * s, (a.p[2] + wA * sa) * s];
      const tB = [(b.p[0] + wB * ca) * s, (b.p[1] - 0.16) * s, (b.p[2] + wB * sa) * s];
      const ampA = (0.14 + 0.14 * a.u) * s;
      const ampB = (0.14 + 0.14 * b.u) * s;
      if (clothOut) {
        vfMxClothQuad(clothOut, fA, tA, tB, fB, (i & 1) ? colB : colA, 0.0, ampA, ampB, 0.0, sd + i * 0.18);
      } else {
        vfMxPropQuad(out, fA, tA, tB, fB, (i & 1) ? colB : colA, 0.18, 0.98);
      }
    }
  }
  // Rustikaler Holz-Wegweiser an Zonen-Kreuzungen (Steinsockel, gefaster Holzbalken & Pfeilbretter!)
  function vfMxPropSignpost(out, cx, cy, cz, yaw, colAcc) {
    const colWood = [0.46, 0.33, 0.21], colWoodDk = [0.30, 0.21, 0.14], colRock = [0.52, 0.43, 0.33];
    vfMxPropBoulder(out, cx, cy - 0.05, cz, 0.62, 0.36, 0.58, Math.round(cx * 7 + cz * 13));
    vfMxPropBox(out, cx, cy + 1.35, cz, 0.22, 2.75, 0.22, yaw, colWoodDk, 0.20, 0.10, 0.90);
    vfMxPropBox(out, cx, cy + 2.74, cz, 0.30, 0.10, 0.30, yaw, colRock, 0.24, 0.12, 0.95);
    // 2 gekreuzte Pfeilbretter mit farbigem Zonen-Streifen
    const c1 = Math.cos(yaw), s1 = Math.sin(yaw);
    vfMxPropBox(out, cx + c1 * 0.38, cy + 2.28, cz + s1 * 0.38, 1.35, 0.30, 0.09, yaw, colWood, 0.18, 0.14);
    vfMxPropBox(out, cx + c1 * 0.78, cy + 2.28, cz + s1 * 0.78, 0.36, 0.22, 0.11, yaw, colAcc, 0.16, 0.32);
    const yaw2 = yaw + 1.15;
    const c2 = Math.cos(yaw2), s2 = Math.sin(yaw2);
    vfMxPropBox(out, cx + c2 * 0.36, cy + 1.82, cz + s2 * 0.36, 1.22, 0.28, 0.09, yaw2, colWood, 0.18, 0.14);
    vfMxPropBox(out, cx + c2 * 0.72, cy + 1.82, cz + s2 * 0.72, 0.32, 0.20, 0.11, yaw2, [0.94, 0.95, 0.96], 0.16, 0.28);
  }
  // Kalifornischer Saguaro-Wuestenkaktus (12-Segment glatt-gerundet mit gebogenen Seitenarmen!)
  function vfMxPropCactus(out, cx, cy, cz, hM, seed) {
    const tone = vfMxHash2(seed, 53);
    const colC = [0.22 + tone * 0.08, 0.38 + tone * 0.10, 0.18 + tone * 0.05];
    const colTop = [0.28 + tone * 0.08, 0.45 + tone * 0.10, 0.22 + tone * 0.05];
    const rMain = 0.24 + tone * 0.08;
    // Hauptstamm + Kuppelspitze
    vfMxPropCyl(out, [cx, cy - 0.18, cz], [cx, cy + hM * 0.88, cz], rMain * 1.06, rMain * 0.92, 12, colC, 0.12, true, 0.90);
    vfMxPropCyl(out, [cx, cy + hM * 0.88, cz], [cx, cy + hM, cz], rMain * 0.92, rMain * 0.30, 12, colTop, 0.14, true, 0.98);
    // 1 oder 2 charakteristische geschwungene Saguaro-Arme
    const arms = vfMxHash2(seed, 67) > 0.32 ? 2 : 1;
    const baseAng = vfMxHash2(seed, 79) * Math.PI * 2;
    for (let a = 0; a < arms; a++) {
      const ang = baseAng + a * (Math.PI * 0.92 + vfMxHash2(seed + a, 83) * 0.55);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const ay = cy + hM * (0.38 + a * 0.16 + vfMxHash2(seed + a, 91) * 0.12);
      const reach = 0.62 + vfMxHash2(seed + a, 97) * 0.32;
      const armH = hM * (0.34 + vfMxHash2(seed + a, 101) * 0.16);
      const rA = rMain * 0.72;
      const pStart = [cx + ca * rMain * 0.55, ay, cz + sa * rMain * 0.55];
      const pElbow = [cx + ca * reach, ay + 0.24, cz + sa * reach];
      const pTop = [cx + ca * (reach + 0.05), ay + 0.24 + armH, cz + sa * (reach + 0.05)];
      const pCap = [cx + ca * (reach + 0.05), ay + 0.24 + armH + 0.22, cz + sa * (reach + 0.05)];
      vfMxPropCyl(out, pStart, pElbow, rA * 0.95, rA * 0.92, 10, colC, 0.12, true, 0.90);
      vfMxPropCyl(out, pElbow, pTop, rA * 0.92, rA * 0.84, 10, colC, 0.12, true, 0.94);
      vfMxPropCyl(out, pTop, pCap, rA * 0.84, rA * 0.26, 10, colTop, 0.14, true, 0.98);
    }
  }
  // Mehrschichtiger geodaetischer Sandstein-Felsblock (keine Primitiv-Boxen!)
  function vfMxPropBoulder(out, cx, cy, cz, rxM, ryM, rzM, seed) {
    const s = VF_MX_MASSSTAB;
    const rings = 3, segs = 7;
    const pts = [];
    const disp = (k) => 0.74 + 0.48 * vfMxHash2(seed * 31 + k, seed * 17 + 9);
    const top = [cx * s, (cy + ryM * disp(1)) * s, cz * s];
    const bot = [cx * s, (cy - ryM * 0.45) * s, cz * s];
    for (let r = 0; r < rings; r++) {
      const phi = ((r + 1) / (rings + 1)) * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const row = [];
      for (let i = 0; i < segs; i++) {
        const th = (i / segs) * Math.PI * 2 + (r * 0.42);
        const d = disp(10 + r * 11 + i);
        const lx = Math.cos(th) * sp * rxM * d;
        const ly = cp * ryM * (cp > 0 ? d : 0.65);
        const lz = Math.sin(th) * sp * rzM * d;
        row.push([(cx + lx) * s, (cy + ly) * s, (cz + lz) * s]);
      }
      pts.push(row);
    }
    const baseT = vfMxHash2(seed, 5);
    const cTop = [0.58 + baseT * 0.14, 0.43 + baseT * 0.10, 0.30 + baseT * 0.08];
    const cMid = [0.47 + baseT * 0.12, 0.33 + baseT * 0.08, 0.22 + baseT * 0.06];
    const cBot = [0.34 + baseT * 0.08, 0.24 + baseT * 0.06, 0.17 + baseT * 0.05];
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      vfMxPropTri(out, top, pts[0][ni], pts[0][i], cTop, 0.12, 0.98);
      vfMxPropQuad(out, pts[0][i], pts[0][ni], pts[1][ni], pts[1][i], cMid, 0.10, 0.92);
      vfMxPropQuad(out, pts[1][i], pts[1][ni], pts[2][ni], pts[2][i], cBot, 0.08, 0.80);
      vfMxPropTri(out, bot, pts[2][i], pts[2][ni], cBot, 0.06, 0.68);
    }
  }
  // Kalifornischer Trockenbusch / Sagebrush-Chaparral-Cluster (weich gerundet, bodennah eingebettet)
  function vfMxPropScrub(out, cx, cy, cz, radM, hM, seed) {
    const s = VF_MX_MASSSTAB;
    const tone = vfMxHash2(seed, 71);
    const colBase = [0.28 + tone * 0.10, 0.29 + tone * 0.08, 0.16 + tone * 0.05];
    const colTip  = [0.44 + tone * 0.11, 0.41 + tone * 0.09, 0.23 + tone * 0.06];
    const blades = 6;
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + tone * 3.1;
      const lean = 0.42 + 0.28 * vfMxHash2(seed + b * 7, 19);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const px = -sa, pz = ca;
      const w = radM * (0.36 + 0.18 * vfMxHash2(seed + b, 33));
      const bh = hM * (0.50 + 0.26 * vfMxHash2(seed + b, 47));
      const p0 = [(cx - px * w * 0.42) * s, (cy - 0.16) * s, (cz - pz * w * 0.42) * s];
      const p1 = [(cx + px * w * 0.42) * s, (cy - 0.16) * s, (cz + pz * w * 0.42) * s];
      const m0 = [(cx + ca * radM * lean * 0.72 - px * w * 0.75) * s, (cy + bh * 0.52) * s, (cz + sa * radM * lean * 0.72 - pz * w * 0.75) * s];
      const m1 = [(cx + ca * radM * lean * 0.72 + px * w * 0.75) * s, (cy + bh * 0.52) * s, (cz + sa * radM * lean * 0.72 + pz * w * 0.75) * s];
      const tip = [(cx + ca * radM * (lean + 0.22)) * s, (cy + bh * 0.85) * s, (cz + sa * radM * (lean + 0.22)) * s];
      vfMxPropQuad(out, p0, p1, m1, m0, colBase, 0.05, 0.72);
      vfMxPropTri(out, m0, m1, tip, colTip, 0.08, 0.88);
    }
  }

  // ---- Alle gefasten AAA-3D-Compound-Props, UV-Banner & Wind-Cloth-Segel in 3 Batched-VBOs packen ----
  function vfMxPropsBauen(D) {
    const out = [];
    const bannerOut = [];
    const clothOut = [];
    const s = VF_MX_MASSSTAB;
    const groundY = (mx, mz) => vfMxBoden(mx * s, mz * s).zM;
    const sPts = D.spline.pts, sN = sPts.length;

    // Authentisch abgetoente Motorsport-/Natur-Palette fuer fotorealistisches Ultra-AgX-Licht (kein Plastik-Neon!)
    const colSteel   = [0.24, 0.26, 0.30];
    const colSteelHi = [0.48, 0.51, 0.55];
    const colChrome  = [0.74, 0.77, 0.81];
    const colOrange  = [0.84, 0.36, 0.09];
    const colRed     = [0.74, 0.16, 0.14];
    const colBlue    = [0.16, 0.38, 0.72];
    const colYellow  = [0.86, 0.69, 0.14];
    const colWhite   = [0.88, 0.89, 0.88];
    const colDark    = [0.14, 0.15, 0.17];
    const colGlass   = [0.13, 0.19, 0.25];
    const colConc    = [0.52, 0.50, 0.45];
    const colWood    = [0.42, 0.31, 0.20];
    const colWoodDk  = [0.28, 0.20, 0.13];
    const colLed     = [1.00, 0.96, 0.86];
    const colLedAmb  = [0.98, 0.58, 0.16];
    const colBrass   = [0.78, 0.62, 0.24];

    // Schneller Sicherheits-Check fuer Props (nie auf Strecke, Rampen oder Landehuegeln!)
    function minSplineDist2(mx, mz, skipIdx) {
      let best = 1e9;
      for (let i = 0; i < sN; i += 2) {
        if (skipIdx >= 0) {
          let di = Math.abs(i - skipIdx);
          if (di > sN * 0.5) di = sN - di;
          if (di < 36) continue;
        }
        const dx = mx - sPts[i].x, dz = mz - sPts[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
      return best;
    }

    // -----------------------------------------------------------------------
    // 1. 3 FMX-Stahl-Truss-Rampen (1:1 analytisch, 20-Seg Rundrohr-Warren-Fachwerk,
    //    Lippen-Warnflanken, Gelaender, Querstreben) + UV-Distanztafeln (18m/25m/35m) & Landehuegel-Tuerme!
    // -----------------------------------------------------------------------
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const distTile = 12 + ri; // 12=18m, 13=25m, 14=35m
      const baseY = 0.25;
      const hw = R.w * 0.5 + 0.22;
      const bays = 8;
      const lipY = baseY + R.h;
      const lipH = R.h;
      for (const sg of [-1, 1]) {
        const sx = R.x + sg * hw;
        for (let b = 0; b < bays; b++) {
          const u0 = b / bays, u1 = (b + 1) / bays;
          const z0 = R.z0 + u0 * R.len, z1 = R.z0 + u1 * R.len;
          const rExp = R.exp || 2.10;
          const y0 = baseY + R.h * Math.pow(u0, rExp);
          const y1 = baseY + R.h * Math.pow(u1, rExp);
          vfMxPropStrut(out, [sx, y0 + 0.04, z0], [sx, y1 + 0.04, z1], 0.095, colOrange, 0.56);
          vfMxPropStrut(out, [sx, baseY + 0.08, z0], [sx, baseY + 0.08, z1], 0.085, colSteel, 0.52);
          if (b > 0) vfMxPropStrut(out, [sx, baseY + 0.06, z0], [sx, y0 + 0.04, z0], 0.074, colSteelHi, 0.58);
          if (y1 - baseY > 0.34) {
            if (b & 1) vfMxPropStrut(out, [sx, baseY + 0.08, z0], [sx, y1, z1], 0.054, colSteel, 0.48);
            else vfMxPropStrut(out, [sx, y0, z0], [sx, baseY + 0.08, z1], 0.054, colSteel, 0.48);
          }
          if (b === bays - 1) vfMxPropStrut(out, [sx, baseY + 0.06, z1], [sx, y1 + 0.05, z1], 0.11, colSteelHi, 0.60);
        }
        // Lippen-Warnflanke mit abwechselnden Orange/Weiss-Feldern
        const segH = lipH / 4;
        for (let k = 0; k < 4; k++) {
          vfMxPropBox(out, sx, baseY + segH * (k + 0.5), R.z0 + R.len, 0.20, segH * 0.96, 0.30, 0, (k & 1) ? colWhite : colOrange, 0.18, 0.42);
        }
        // Seiten-Gelaender an oberer Rampenhaelfte
        const zMid = R.z0 + R.len * 0.45, yMid = baseY + R.h * Math.pow(0.45, R.exp || 2.10);
        vfMxPropStrut(out, [sx, yMid + 0.55, zMid], [sx, lipY + 0.55, R.z0 + R.len], 0.048, colYellow, 0.50);
        vfMxPropStrut(out, [sx, yMid + 0.05, zMid], [sx, yMid + 0.55, zMid], 0.046, colSteelHi, 0.55);
        vfMxPropStrut(out, [sx, lipY + 0.05, R.z0 + R.len], [sx, lipY + 0.55, R.z0 + R.len], 0.052, colSteelHi, 0.55);
      }
      // FMX Distanz-Schilder (18 m / 25 m / 35 m) gut lesbar seitlich vor der Rampe beim Anlauf!
      {
        const dxSign = R.x - (hw + 2.45), dzSign = R.z0 + 1.5;
        const dySign = groundY(dxSign, dzSign);
        vfMxPropStrut(out, [dxSign - 0.85, dySign, dzSign], [dxSign - 0.85, dySign + 2.45, dzSign], 0.065, colSteelHi, 0.58);
        vfMxPropStrut(out, [dxSign + 0.85, dySign, dzSign], [dxSign + 0.85, dySign + 2.45, dzSign], 0.065, colSteelHi, 0.58);
        vfMxPropBox(out, dxSign, dySign + 1.95, dzSign, 2.25, 1.18, 0.14, 0, colDark, 0.12, 0.34);
        vfMxBannerQuad(bannerOut, dxSign, dySign + 1.95, dzSign - 0.09, 2.10, 1.04, Math.PI, distTile, false, 0.36, 0.05);
        vfMxBannerQuad(bannerOut, dxSign, dySign + 1.95, dzSign + 0.09, 2.10, 1.04, 0, distTile, false, 0.36, 0.05);
      }
      // Rueckseitiges X-Fachwerk unter der Lippe (1:1 auf lipY!)
      const zEnd = R.z0 + R.len;
      vfMxPropStrut(out, [R.x - hw, lipY, zEnd], [R.x + hw, lipY, zEnd], 0.10, colOrange, 0.56);
      vfMxPropStrut(out, [R.x - hw, baseY + lipH * 0.5, zEnd], [R.x + hw, baseY + lipH * 0.5, zEnd], 0.078, colSteelHi, 0.55);
      vfMxPropStrut(out, [R.x - hw, baseY + 0.2, zEnd], [R.x + hw, lipY - 0.15, zEnd], 0.062, colSteel, 0.50);
      vfMxPropStrut(out, [R.x + hw, baseY + 0.2, zEnd], [R.x - hw, lipY - 0.15, zEnd], 0.062, colSteel, 0.50);

      // FMX Landehuegel-Zielmarkierungen mit Distanz-Boards & flatternden Feather-Flags!
      const zLand = R.z0 + R.len + R.gap + 2.2;
      const lOff = R.landW * 0.5 + 2.2;
      for (const sg of [-1, 1]) {
        const lx = R.x + sg * lOff;
        const ly = groundY(lx, zLand);
        vfMxPropStrut(out, [lx, ly, zLand], [lx, ly + 3.6, zLand], 0.09, colSteelHi, 0.55);
        vfMxPropStrut(out, [lx + sg * 0.9, ly, zLand + 0.8], [lx, ly + 2.2, zLand], 0.055, colSteel, 0.48);
        vfMxPropBox(out, lx, ly + 2.85, zLand, 2.05, 1.24, 0.20, 0, colDark, 0.12, 0.28);
        vfMxBannerQuad(bannerOut, lx, ly + 2.85, zLand - 0.12, 1.92, 1.08, Math.PI, distTile, false, 0.36, 0.05);
        vfMxBannerQuad(bannerOut, lx, ly + 2.85, zLand + 0.12, 1.92, 1.08, 0, distTile, false, 0.36, 0.05);
        vfMxPropFlag(out, clothOut, lx + sg * 1.1, groundY(lx + sg * 1.1, zLand + 1.8), zLand + 1.8, sg > 0 ? 0.4 : Math.PI - 0.4, 5.2, colOrange, colWhite, ri * 3.1 + sg);
      }
    }

    // -----------------------------------------------------------------------
    // 2. 12-Gate Pro Hydraulik-Startanlage (11 volle Rohr-Trenner + Rohr-Buegel,
    //    Mittelspur Gate #6 bei x=0.00 geoeffnet!) + offenes verglastes Starter-Doghouse (x: 0, z: +36 m)
    // -----------------------------------------------------------------------
    const gyStart = groundY(0, 36);
    const gatePitch = 1.05;
    vfMxPropBox(out, -0.525, gyStart + 0.06, 36.0, 13.8, 0.12, 2.05, 0, colConc, 0.18, 0.12, 0.92);
    // 24-Segment glatte Hydraulik-Hauptwelle buendig am Boden
    vfMxPropCyl(out, [-7.0, gyStart + 0.14, 35.42], [6.0, gyStart + 0.14, 35.42], 0.075, 0.075, 24, colSteel, 0.65, true);
    // Alle 11 Startbox-Trenner zwischen den 12 Gates (x = -5.775 .. +4.725 -> Gate #6 exakt bei x = 0.00 frei!)
    for (let d = 0; d < 11; d++) {
      const dx = (-5.5 + d) * gatePitch;
      vfMxPropStrut(out, [dx, gyStart + 0.10, 35.58], [dx, gyStart + 0.52, 35.58], 0.032, colSteelHi, 0.60);
      vfMxPropStrut(out, [dx, gyStart + 0.10, 36.82], [dx, gyStart + 0.52, 36.82], 0.032, colSteelHi, 0.60);
      vfMxPropStrut(out, [dx, gyStart + 0.50, 35.56], [dx, gyStart + 0.50, 36.84], 0.034, (d & 1) ? colWhite : colRed, 0.52);
      vfMxPropStrut(out, [dx, gyStart + 0.28, 35.58], [dx, gyStart + 0.28, 36.82], 0.024, colSteel, 0.55);
    }
    // 12 Startgatter-Buegel aus 20-Seg Rundstahlrohr (Center-Gates 5/6/7 flach nach vorn gefallen fuer freien Holeshot, aeussere aufrecht!)
    for (let g = 0; g < 12; g++) {
      const gx = (g - 6) * gatePitch;
      const hCol = (g & 1) ? colRed : colWhite;
      const dropped = (g >= 5 && g <= 7);
      if (dropped) {
        // Flach nach vorn (-Z) umgeklappter Rohr-Buegel auf Bodenlevel -> null Vorderrad-Clipping!
        vfMxPropStrut(out, [gx - 0.34, gyStart + 0.13, 35.42], [gx - 0.34, gyStart + 0.13, 34.86], 0.026, hCol, 0.52);
        vfMxPropStrut(out, [gx + 0.34, gyStart + 0.13, 35.42], [gx + 0.34, gyStart + 0.13, 34.86], 0.026, hCol, 0.52);
        vfMxPropStrut(out, [gx - 0.34, gyStart + 0.13, 34.86], [gx + 0.34, gyStart + 0.13, 34.86], 0.028, hCol, 0.54);
        vfMxPropStrut(out, [gx - 0.34, gyStart + 0.13, 35.14], [gx + 0.34, gyStart + 0.13, 35.14], 0.022, colSteelHi, 0.58);
      } else {
        // Aufrechter Pro-MX-Startbuegel (leicht nach vorn geneigt, 0,58 m hoch)
        vfMxPropStrut(out, [gx - 0.34, gyStart + 0.14, 35.42], [gx - 0.34, gyStart + 0.70, 35.30], 0.028, hCol, 0.54);
        vfMxPropStrut(out, [gx + 0.34, gyStart + 0.14, 35.42], [gx + 0.34, gyStart + 0.70, 35.30], 0.028, hCol, 0.54);
        vfMxPropStrut(out, [gx - 0.34, gyStart + 0.70, 35.30], [gx + 0.34, gyStart + 0.70, 35.30], 0.030, hCol, 0.56);
        vfMxPropStrut(out, [gx - 0.34, gyStart + 0.44, 35.36], [gx + 0.34, gyStart + 0.44, 35.36], 0.022, colSteelHi, 0.58);
      }
    }
    // Offenes Starter-Doghouse mit echten Fensterrahmen & Innenpult (keine opake Glas-Kiste!)
    const dhx = 8.8, dhz = 36.2, dhy = groundY(dhx, dhz);
    vfMxPropBox(out, dhx, dhy + 0.12, dhz, 2.55, 0.24, 2.55, 0, colConc, 0.16, 0.10, 0.90);
    for (const sx of [-1.08, 1.08]) for (const sz of [-1.08, 1.08]) {
      vfMxPropStrut(out, [dhx + sx, dhy + 0.22, dhz + sz], [dhx + sx, dhy + 3.68, dhz + sz], 0.068, colSteelHi, 0.60);
    }
    // Erhoehtes Holzpodest + 4 duenne Bruestungswaende (offener Innenraum!)
    vfMxPropBox(out, dhx, dhy + 1.44, dhz, 2.38, 0.16, 2.38, 0, colWood, 0.12, 0.14);
    vfMxPropBox(out, dhx - 1.08, dhy + 1.98, dhz, 0.12, 0.96, 2.24, 0, colDark, 0.12, 0.28);
    vfMxPropBox(out, dhx + 1.08, dhy + 1.98, dhz, 0.12, 0.96, 2.24, 0, colDark, 0.12, 0.28);
    vfMxPropBox(out, dhx, dhy + 1.98, dhz - 1.08, 2.10, 0.96, 0.12, 0, colDark, 0.12, 0.28);
    vfMxPropBox(out, dhx, dhy + 1.98, dhz + 1.08, 2.10, 0.96, 0.12, 0, colDark, 0.12, 0.28);
    vfMxPropBox(out, dhx - 1.15, dhy + 2.00, dhz, 0.06, 0.64, 1.92, 0, colOrange, 0.10, 0.42);
    // Innen-Steuerpult + leuchtende Start-Knoepfe (durch die offenen Fenster sichtbar!)
    vfMxPropBox(out, dhx - 0.62, dhy + 2.24, dhz, 0.56, 0.14, 1.72, 0, colSteel, 0.14, 0.42);
    vfMxPropBox(out, dhx - 0.66, dhy + 2.34, dhz - 0.34, 0.18, 0.08, 0.22, 0, [0.16, 0.88, 0.24], 0.10, 0.3, 1.85);
    vfMxPropBox(out, dhx - 0.66, dhy + 2.34, dhz + 0.00, 0.18, 0.08, 0.22, 0, colLedAmb, 0.10, 0.3, 1.85);
    vfMxPropBox(out, dhx - 0.66, dhy + 2.34, dhz + 0.34, 0.18, 0.08, 0.22, 0, colRed, 0.10, 0.3, 1.75);
    // Schlanke Fensterrahmen-Streben (offene Durchsicht!) & ueberstehendes Pultdach
    for (const fy of [dhy + 2.48, dhy + 3.56]) {
      vfMxPropStrut(out, [dhx - 1.08, fy, dhz - 1.08], [dhx + 1.08, fy, dhz - 1.08], 0.036, colSteel, 0.55);
      vfMxPropStrut(out, [dhx - 1.08, fy, dhz + 1.08], [dhx + 1.08, fy, dhz + 1.08], 0.036, colSteel, 0.55);
      vfMxPropStrut(out, [dhx - 1.08, fy, dhz - 1.08], [dhx - 1.08, fy, dhz + 1.08], 0.036, colSteel, 0.55);
      vfMxPropStrut(out, [dhx + 1.08, fy, dhz - 1.08], [dhx + 1.08, fy, dhz + 1.08], 0.036, colSteel, 0.55);
    }
    vfMxPropStrut(out, [dhx - 1.08, dhy + 2.48, dhz], [dhx - 1.08, dhy + 3.56, dhz], 0.026, colSteel, 0.55);
    vfMxPropStrut(out, [dhx, dhy + 2.48, dhz - 1.08], [dhx, dhy + 3.56, dhz - 1.08], 0.026, colSteel, 0.55);
    vfMxPropBox(out, dhx, dhy + 3.74, dhz, 2.95, 0.22, 2.95, 0, colRed, 0.22, 0.36);
    vfMxBannerQuad(bannerOut, dhx - 1.22, dhy + 2.00, dhz, 1.88, 0.58, -Math.PI * 0.5, 3, false, 0.32, 0.04); // CHRONOWORKS
    // Hydraulik-Konsole & windflatternde Starter-Flagge (im Cloth-Shader!)
    vfMxPropBox(out, 6.7, gyStart + 0.56, 35.8, 0.58, 0.98, 0.58, 0, colYellow, 0.16, 0.42);
    vfMxPropStrut(out, [dhx - 1.1, dhy + 3.75, dhz - 1.1], [dhx - 1.1, dhy + 5.75, dhz - 1.1], 0.04, colChrome, 0.72);
    {
      const fx0 = (dhx - 1.1) * s, fx1 = (dhx - 2.25) * s, fz0 = (dhz - 1.1) * s;
      const fy0 = (dhy + 5.02) * s, fy1 = (dhy + 5.68) * s;
      vfMxClothQuad(clothOut, [fx0, fy0, fz0], [fx1, fy0, fz0], [fx1, fy1, fz0], [fx0, fy1, fz0], colYellow, 0.0, 0.18 * s, 0.18 * s, 0.0, 4.2);
    }

    // -----------------------------------------------------------------------
    // 3. Checkered Truss Finish Gantry + UV-Checkered Header & Leuchtendes LED-Timing-Board (x: 0, z: -18 m)
    // -----------------------------------------------------------------------
    const gyFin = groundY(0, -18);
    for (const sg of [-1, 1]) {
      const tx = sg * 7.8;
      vfMxPropBox(out, tx, gyFin + 0.32, -18, 1.55, 0.64, 1.55, 0, colConc, 0.18, 0.12, 0.88);
      for (const dz of [-0.48, 0.48]) {
        vfMxPropStrut(out, [tx - 0.48, gyFin + 0.55, -18 + dz], [tx - 0.48, gyFin + 7.8, -18 + dz], 0.095, colSteelHi, 0.62);
        vfMxPropStrut(out, [tx + 0.48, gyFin + 0.55, -18 + dz], [tx + 0.48, gyFin + 7.8, -18 + dz], 0.095, colSteelHi, 0.62);
      }
      for (let h = 0; h < 6; h++) {
        const y0 = gyFin + 0.7 + h * 1.18, y1 = y0 + 1.18;
        vfMxPropStrut(out, [tx - 0.48, y0, -18.48], [tx + 0.48, y1, -18.48], 0.055, colSteel, 0.52);
        vfMxPropStrut(out, [tx + 0.48, y0, -17.52], [tx - 0.48, y1, -17.52], 0.055, colSteel, 0.52);
        vfMxPropStrut(out, [tx - 0.48, y0, -18.48], [tx - 0.48, y1, -17.52], 0.05, colSteel, 0.52);
        vfMxPropStrut(out, [tx + 0.48, y0, -17.52], [tx + 0.48, y1, -18.48], 0.05, colSteel, 0.52);
      }
    }
    // Box-Truss Querbruecke + UV-Schachbrett-Zielbanner (Tile 6) + Emissive LED-Timing-Board (Tile 7)!
    vfMxPropBox(out, 0, gyFin + 6.96, -18, 16.8, 1.56, 1.02, 0, colDark, 0.14, 0.40);
    vfMxPropBox(out, 0, gyFin + 7.82, -18, 17.2, 0.24, 1.16, 0, colRed, 0.20, 0.45);
    vfMxPropBox(out, 0, gyFin + 6.14, -18, 17.2, 0.22, 1.12, 0, colDark, 0.20, 0.40);
    vfMxBannerQuad(bannerOut, 0, gyFin + 6.96, -17.46, 14.4, 1.44, 0, 6, false, 0.34, 0.06);
    vfMxBannerQuad(bannerOut, 0, gyFin + 6.96, -18.54, 14.4, 1.44, Math.PI, 6, false, 0.34, 0.06);
    // Zentrales Overhead-LED-Timing-Board (01:24.8  OMEGASIM MX NATIONAL — emissive Tile 7!)
    vfMxPropBox(out, 0, gyFin + 8.62, -18, 7.6, 1.38, 0.68, 0, colDark, 0.14, 0.45);
    vfMxBannerQuad(bannerOut, 0, gyFin + 8.62, -17.63, 7.2, 1.12, 0, 7, false, 0.18, 1.35);
    vfMxBannerQuad(bannerOut, 0, gyFin + 8.62, -18.37, 7.2, 1.12, Math.PI, 7, false, 0.18, 1.35);
    for (const sx of [-5.2, -4.2, 4.2, 5.2]) {
      vfMxPropBox(out, sx, gyFin + 8.15, -17.35, 0.62, 0.32, 0.28, 0, colLed, 0.10, 0.2, 1.95);
    }

    // -----------------------------------------------------------------------
    // 4. 8 Pro Stadium-Flutlichtmasten (19,5 m 20-Seg Rundrohr-Fachwerk + LED-Flutlichtbanken, synchron zu vfMxLampenListe!)
    // -----------------------------------------------------------------------
    for (const tw of VF_MX_FLOOD_TOWERS) {
      const ty = groundY(tw.x, tw.z);
      const H = 19.5;
      vfMxPropBox(out, tw.x, ty + 0.45, tw.z, 2.0, 0.9, 2.0, tw.yaw, colConc, 0.18, 0.12, 0.88);
      const bR = 0.72, tR = 0.28;
      const ca = Math.cos(tw.yaw), sa = Math.sin(tw.yaw);
      const crn = (lx, ly, lz) => [tw.x + lx * ca - lz * sa, ty + ly, tw.z + lx * sa + lz * ca];
      const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        vfMxPropStrut(out, crn(cs[k][0] * bR, 0.85, cs[k][1] * bR), crn(cs[k][0] * tR, H, cs[k][1] * tR), 0.095, colSteelHi, 0.62);
      }
      const tiers = 6;
      for (let ti = 0; ti < tiers; ti++) {
        const u0 = ti / tiers, u1 = (ti + 1) / tiers;
        const y0 = 0.9 + u0 * (H - 0.9), y1 = 0.9 + u1 * (H - 0.9);
        const r0 = bR + (tR - bR) * u0, r1 = bR + (tR - bR) * u1;
        for (let k = 0; k < 4; k++) {
          const nk = (k + 1) % 4;
          const pA = crn(cs[k][0] * r0, y0, cs[k][1] * r0);
          const pB = crn(cs[nk][0] * r0, y0, cs[nk][1] * r0);
          const pC = crn(cs[nk][0] * r1, y1, cs[nk][1] * r1);
          vfMxPropStrut(out, pA, pB, 0.048, colSteel, 0.50);
          vfMxPropStrut(out, pA, pC, 0.044, colSteel, 0.50);
        }
      }
      vfMxPropBox(out, tw.x, ty + H + 0.12, tw.z, 5.2, 0.24, 0.85, tw.yaw, colSteel, 0.14, 0.55);
      vfMxPropBox(out, tw.x, ty + H + 1.05, tw.z, 4.9, 1.55, 0.32, tw.yaw, colDark, 0.12, 0.42);
      for (let bi = -1.5; bi <= 1.5; bi += 1.0) {
        const lx = bi * 1.15;
        const fp = crn(lx, H + 1.28, 0.22);
        const fp2 = crn(lx, H + 0.78, 0.22);
        vfMxPropBox(out, fp[0], fp[1], fp[2], 0.92, 0.40, 0.12, tw.yaw, colLed, 0.06, 0.2, 2.05);
        vfMxPropBox(out, fp2[0], fp2[1], fp2[2], 0.92, 0.40, 0.12, tw.yaw, colLed, 0.06, 0.2, 2.05);
      }
    }

    // -----------------------------------------------------------------------
    // 5. 2 Holz-/Stahl-Zuschauertribuenen mit Sonnendach & UV-Dachbanner (Start/Ziel & FMX Arena!)
    // -----------------------------------------------------------------------
    const stands = [
      { x: -20, z: 8,   yaw: Math.PI * 0.5,  len: 20.0, tile: 0 }, // OMEGASIM MX
      { x: 74,  z: -44, yaw: Math.PI * 0.5,  len: 16.0, tile: 5 }, // NOVAGRID
    ];
    for (const ST of stands) {
      const sy = groundY(ST.x, ST.z);
      const ca = Math.cos(ST.yaw), sa = Math.sin(ST.yaw);
      const loc = (lx, ly, lz) => [ST.x + lx * ca - lz * sa, sy + ly, ST.z + lx * sa + lz * ca];
      const rows = 6, depth = 5.4, hBack = 3.4;
      const bays = 4;
      for (let b = 0; b <= bays; b++) {
        const lx = -ST.len * 0.5 + (b / bays) * ST.len;
        vfMxPropStrut(out, loc(lx, 0, -depth * 0.45), loc(lx, 0.55, -depth * 0.45), 0.09, colSteel, 0.55);
        vfMxPropStrut(out, loc(lx, 0, 0), loc(lx, hBack * 0.52, 0), 0.09, colSteel, 0.55);
        vfMxPropStrut(out, loc(lx, 0, depth * 0.48), loc(lx, hBack + 2.55, depth * 0.48), 0.11, colSteelHi, 0.58);
        vfMxPropStrut(out, loc(lx, 0.55, -depth * 0.45), loc(lx, hBack, depth * 0.48), 0.10, colSteelHi, 0.55);
        vfMxPropStrut(out, loc(lx, hBack + 2.55, depth * 0.48), loc(lx, hBack + 2.95, -depth * 0.52), 0.095, colSteelHi, 0.58);
        if (b < bays) {
          const lxN = -ST.len * 0.5 + ((b + 1) / bays) * ST.len;
          vfMxPropStrut(out, loc(lx, 0.2, depth * 0.48), loc(lxN, hBack, depth * 0.48), 0.05, colSteel, 0.48);
        }
      }
      for (let r = 0; r < rows; r++) {
        const u = r / (rows - 1);
        const rz = -depth * 0.42 + u * (depth * 0.84);
        const ry = 0.58 + u * (hBack - 0.58);
        const pSeat = loc(0, ry + 0.14, rz);
        const pFoot = loc(0, ry - 0.14, rz - 0.26);
        vfMxPropBox(out, pSeat[0], pSeat[1], pSeat[2], ST.len + 0.3, 0.10, 0.36, ST.yaw, colWood, 0.18, 0.14);
        vfMxPropBox(out, pFoot[0], pFoot[1], pFoot[2], ST.len + 0.2, 0.08, 0.34, ST.yaw, colWoodDk, 0.14, 0.10, 0.88);
      }
      const pRail = loc(0, hBack + 0.95, depth * 0.48);
      vfMxPropBox(out, pRail[0], pRail[1], pRail[2], ST.len + 0.2, 0.10, 0.09, ST.yaw, colOrange, 0.2, 0.45);
      const pRoof = loc(0, hBack + 2.82, -0.02);
      vfMxPropBox(out, pRoof[0], pRoof[1], pRoof[2], ST.len + 1.0, 0.16, depth + 0.9, ST.yaw, colWhite, 0.18, 0.38);
      const pTrim = loc(0, hBack + 2.78, -depth * 0.50);
      vfMxPropBox(out, pTrim[0], pTrim[1], pTrim[2], ST.len + 1.05, 0.62, 0.14, ST.yaw, colDark, 0.14, 0.42);
      const pBan = loc(0, hBack + 2.78, -depth * 0.50 - 0.10);
      vfMxBannerQuad(bannerOut, pBan[0], pBan[1], pBan[2], ST.len * 0.46, 0.54, ST.yaw + Math.PI, ST.tile, false, 0.35, 0.04);
    }

    // -----------------------------------------------------------------------
    // 6. Pro Factory Paddock: 2 Semi-Haulers + 3 Scalloped Canopies (Kanister, Ersatzraeder, Toolboxes)
    //    + Detail-Wassertanker + Gelber Track-Prep-Kompaktbagger!
    // -----------------------------------------------------------------------
    const haulers = [
      { x: 44, z: 16,  yaw: 0, colMain: colRed,  colAcc: colWhite,  colTrim: colDark,  tile: 4 }, // TERRACROSS
      { x: 44, z: -12, yaw: 0, colMain: colBlue, colAcc: colYellow, colTrim: colWhite, tile: 1 }, // APEX TYRES
    ];
    for (const H of haulers) {
      const hy = groundY(H.x, H.z);
      vfMxPropBox(out, H.x, hy + 2.38, H.z + 1.8, 2.62, 2.95, 13.4, H.yaw, H.colMain, 0.08, 0.52);
      vfMxPropBox(out, H.x, hy + 2.52, H.z + 1.8, 2.68, 0.56, 13.0, H.yaw, H.colAcc, 0.06, 0.48);
      vfMxPropBox(out, H.x, hy + 1.82, H.z + 1.8, 2.66, 0.24, 13.1, H.yaw, H.colTrim, 0.06, 0.50);
      vfMxPropBox(out, H.x, hy + 3.88, H.z + 1.8, 2.48, 0.14, 13.1, H.yaw, colWhite, 0.22, 0.44);
      vfMxPropBox(out, H.x, hy + 0.82, H.z + 2.8, 2.42, 0.68, 6.2, H.yaw, colDark, 0.12, 0.35, 0.82);
      // UV-gemappte Team-Grafiken auf beiden Trailer-Seitenwaenden
      vfMxBannerQuad(bannerOut, H.x - 1.37, hy + 2.56, H.z + 1.8, 7.6, 1.55, -Math.PI * 0.5, H.tile, false, 0.42, 0.02);
      vfMxBannerQuad(bannerOut, H.x + 1.37, hy + 2.56, H.z + 1.8, 7.6, 1.55,  Math.PI * 0.5, H.tile, false, 0.42, 0.02);
      // Ausklappbare Alu-Paddock-Markise Richtung Zelte (-X)
      vfMxPropBox(out, H.x - 3.05, hy + 3.45, H.z + 1.8, 3.6, 0.12, 11.4, H.yaw, colWhite, 0.15, 0.25);
      vfMxPropBox(out, H.x - 4.82, hy + 3.30, H.z + 1.8, 0.14, 0.38, 11.45, H.yaw, H.colMain, 0.14, 0.40);
      for (const az of [-3.4, 1.8, 7.0]) {
        vfMxPropStrut(out, [H.x - 4.78, hy, H.z + az], [H.x - 4.78, hy + 3.35, H.z + az], 0.055, colChrome, 0.72);
      }
      const cz = H.z - 6.8;
      vfMxPropBox(out, H.x, hy + 1.98, cz + 0.55, 2.45, 2.15, 2.75, H.yaw, H.colMain, 0.14, 0.58);
      vfMxPropBox(out, H.x, hy + 3.32, cz + 0.78, 2.32, 0.72, 2.15, H.yaw, H.colMain, 0.28, 0.56);
      vfMxPropBox(out, H.x, hy + 1.52, cz - 1.55, 2.12, 1.24, 2.10, H.yaw, H.colMain, 0.18, 0.58);
      vfMxPropBox(out, H.x, hy + 1.44, cz - 2.62, 1.65, 0.96, 0.14, H.yaw, colChrome, 0.16, 0.85);
      vfMxPropBox(out, H.x, hy + 0.72, cz - 2.68, 2.46, 0.38, 0.32, H.yaw, colChrome, 0.20, 0.82);
      vfMxPropBox(out, H.x, hy + 2.38, cz - 0.82, 2.26, 0.78, 0.12, H.yaw, colGlass, 0.10, 0.86);
      vfMxPropBox(out, H.x, hy + 0.86, cz + 0.95, 2.32, 0.55, 1.95, H.yaw, colChrome, 0.20, 0.80);
      for (const sx of [-1.24, 1.24]) {
        vfMxPropCyl(out, [H.x + sx, hy + 1.15, cz + 1.72], [H.x + sx, hy + 3.92, cz + 1.72], 0.085, 0.085, 24, colChrome, 0.88, true);
      }
      for (const wz of [cz - 1.65, cz + 1.05, cz + 2.25, H.z + 6.1, H.z + 7.45]) {
        vfMxPropWheel(out, H.x - 1.22, hy + 0.54, wz, 0.54, 0.34, H.yaw, colDark, colChrome);
        vfMxPropWheel(out, H.x + 1.22, hy + 0.54, wz, 0.54, 0.34, H.yaw, colDark, colChrome);
      }
    }

    // 3 Factory-Team-Canopies mit gespannten konkaven Dachbahnen, Wellenvolan, Benzinkanistern, Ersatzraedern & Werkzeugwagen!
    const tents = [
      { x: 26, z: 24,  col: colRed,    tile: 2 }, // OMEGA OILS
      { x: 26, z: 6,   col: colBlue,   tile: 0 }, // OMEGASIM MX
      { x: 26, z: -12, col: colYellow, tile: 3 }, // CHRONOWORKS
    ];
    for (const T of tents) {
      const ty = groundY(T.x, T.z);
      const w = 6.6, d = 6.6, eave = 2.85, peak = 4.65;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const px = T.x + sx * (w * 0.48), pz = T.z + sz * (d * 0.48);
        vfMxPropBox(out, px, ty + 0.09, pz, 0.42, 0.18, 0.42, 0, colDark, 0.22, 0.16, 0.85);
        vfMxPropStrut(out, [px, ty + 0.14, pz], [px, ty + eave, pz], 0.075, colSteelHi, 0.65);
        // Dach-Spannstreben zur Mittelspitze
        vfMxPropStrut(out, [px, ty + eave, pz], [T.x, ty + peak - 0.14, T.z], 0.042, colSteel, 0.55);
      }
      // Gespannter Scalloped-Stoffvolant (wellenfoermige Aussparungen entlang aller 4 Traufen!)
      const scN = 5;
      for (let k = 0; k < scN; k++) {
        const u0 = -0.5 + k / scN, u1 = -0.5 + (k + 1) / scN, um = (u0 + u1) * 0.5;
        const sw = w / scN;
        const dropH = 0.48 + ((k & 1) ? 0.08 : 0.0);
        vfMxPropBox(out, T.x + um * w, ty + eave - dropH * 0.22, T.z - d * 0.5, sw * 0.94, dropH, 0.09, 0, T.col, 0.22, 0.28);
        vfMxPropBox(out, T.x + um * w, ty + eave - dropH * 0.22, T.z + d * 0.5, sw * 0.94, dropH, 0.09, 0, T.col, 0.22, 0.28);
        vfMxPropBox(out, T.x - w * 0.5, ty + eave - dropH * 0.22, T.z + um * d, 0.09, dropH, sw * 0.94, 0, colWhite, 0.22, 0.26);
        vfMxPropBox(out, T.x + w * 0.5, ty + eave - dropH * 0.22, T.z + um * d, 0.09, dropH, sw * 0.94, 0, colWhite, 0.22, 0.26);
      }
      vfMxBannerQuad(bannerOut, T.x - w * 0.5 - 0.08, ty + eave - 0.06, T.z, 3.6, 0.56, -Math.PI * 0.5, T.tile, false, 0.28, 0.02);
      // Zweistufig leicht nach innen gespannte Zeltdach-Bahnen (realistischer Zeltdach-Durchhang!)
      const top = [T.x * s, (ty + peak) * s, T.z * s];
      const crns = [
        [T.x - w * 0.5, ty + eave + 0.18, T.z - d * 0.5],
        [T.x + w * 0.5, ty + eave + 0.18, T.z - d * 0.5],
        [T.x + w * 0.5, ty + eave + 0.18, T.z + d * 0.5],
        [T.x - w * 0.5, ty + eave + 0.18, T.z + d * 0.5],
      ];
      for (let f = 0; f < 4; f++) {
        const a = crns[f], b = crns[(f + 1) & 3];
        const mA = [(a[0] * 0.5 + T.x * 0.5) * s, (a[1] * 0.5 + (ty + peak) * 0.5 - 0.16) * s, (a[2] * 0.5 + T.z * 0.5) * s];
        const mB = [(b[0] * 0.5 + T.x * 0.5) * s, (b[1] * 0.5 + (ty + peak) * 0.5 - 0.16) * s, (b[2] * 0.5 + T.z * 0.5) * s];
        const aW = [a[0] * s, a[1] * s, a[2] * s], bW = [b[0] * s, b[1] * s, b[2] * s];
        const fCol = (f & 1) ? colWhite : T.col;
        vfMxPropQuad(out, aW, bW, mB, mA, fCol, 0.22, 0.96);
        vfMxPropTri(out, mA, mB, top, fCol, 0.24, 1.0);
      }
      // Werkbank, Mehrfach-Schubladen-Toolbox mit Chromgriffen, 2 MX-Hubstaender, rote 20-L-Benzinkanister & Ersatz-Stollenraeder!
      vfMxPropBox(out, T.x + 1.8, ty + 0.52, T.z, 0.95, 0.96, 3.0, 0, colSteel, 0.14, 0.45);
      // Roll-Toolbox mit 4 Schubladen + Chromgriffen
      vfMxPropBox(out, T.x + 1.75, ty + 0.55, T.z - 1.95, 0.78, 1.06, 0.98, 0, T.col, 0.14, 0.56);
      for (let dr = 0; dr < 4; dr++) {
        vfMxPropBox(out, T.x + 1.35, ty + 0.22 + dr * 0.22, T.z - 1.95, 0.05, 0.04, 0.72, 0, colChrome, 0.15, 0.84);
      }
      // 2 rote MX-Quick-Fill 20-L-Benzinkanister + Einfuellstutzen
      for (const jz of [1.92, 2.38]) {
        vfMxPropCyl(out, [T.x + 1.68, ty, T.z + jz], [T.x + 1.68, ty + 0.54, T.z + jz], 0.16, 0.15, 16, colRed, 0.36, true, 0.92);
        vfMxPropCyl(out, [T.x + 1.68, ty + 0.54, T.z + jz], [T.x + 1.62, ty + 0.74, T.z + jz], 0.04, 0.025, 12, colWhite, 0.32, true, 0.98);
      }
      // 2 Ersatz-Stollenraeder (24-Seg) auf Reifenstaender
      vfMxPropWheel(out, T.x - 2.15, ty + 0.34, T.z + 2.10, 0.34, 0.13, 0.28, colDark, colChrome);
      vfMxPropWheel(out, T.x - 1.85, ty + 0.34, T.z + 2.24, 0.34, 0.13, 0.15, colDark, colSteelHi);
      for (const bz of [-1.2, 1.2]) {
        vfMxPropBox(out, T.x - 1.1, ty + 0.22, T.z + bz, 0.42, 0.44, 0.42, 0, T.col, 0.18, 0.48);
      }
    }

    // Detail-MX-Track-Prep Wasser-Tankwagen (Nord-Rand Paddock x: 34, z: -26: Kabinen-Details, Tankgurte, Leiter & 20-Seg Spruehbalken!)
    {
      const wx = 34, wz = -26, wy = groundY(wx, wz);
      vfMxPropBox(out, wx - 2.9, wy + 1.56, wz, 2.25, 1.78, 2.36, 0, colWhite, 0.16, 0.52);
      vfMxPropBox(out, wx - 4.04, wy + 1.84, wz, 0.09, 0.72, 2.08, 0, colGlass, 0.08, 0.86);
      vfMxPropBox(out, wx - 2.95, wy + 1.86, wz - 1.19, 1.15, 0.64, 0.06, 0, colGlass, 0.06, 0.84);
      vfMxPropBox(out, wx - 2.95, wy + 1.86, wz + 1.19, 1.15, 0.64, 0.06, 0, colGlass, 0.06, 0.84);
      vfMxPropBox(out, wx - 4.07, wy + 1.02, wz, 0.18, 0.48, 1.62, 0, colDark, 0.14, 0.42);
      vfMxPropBox(out, wx - 4.10, wy + 0.66, wz, 0.22, 0.24, 2.36, 0, colChrome, 0.18, 0.82);
      // Scheinwerfer + Aussenspiegel + gelbe Dach-Rundumleuchte
      for (const sz of [-0.88, 0.88]) {
        vfMxPropBox(out, wx - 4.09, wy + 0.96, wz + sz, 0.08, 0.20, 0.30, 0, colLed, 0.08, 0.3, 1.55);
        vfMxPropStrut(out, [wx - 3.65, wy + 1.85, wz + sz * 1.36], [wx - 3.65, wy + 2.22, wz + sz * 1.55], 0.024, colDark, 0.45);
        vfMxPropBox(out, wx - 3.65, wy + 2.05, wz + sz * 1.55, 0.08, 0.34, 0.14, 0, colDark, 0.12, 0.35);
      }
      vfMxPropCyl(out, [wx - 2.8, wy + 2.45, wz], [wx - 2.8, wy + 2.68, wz], 0.09, 0.08, 16, colLedAmb, 0.3, true, 1.75);
      // Chassis-Rahmen & 24-Segment Edelstahl-Wassertank + 3 Edelstahl-Spannbaender + Heckleiter + Laufsteg + 20-Seg Spruehbalken mit Messingduesen!
      vfMxPropBox(out, wx + 0.8, wy + 0.78, wz, 6.2, 0.34, 2.15, 0, colSteel, 0.14, 0.45);
      vfMxPropCyl(out, [wx - 1.4, wy + 1.92, wz], [wx + 3.6, wy + 1.92, wz], 1.08, 1.08, 24, colChrome, 0.76, true);
      for (const bx of [-0.65, 1.10, 2.85]) {
        vfMxPropCyl(out, [wx + bx - 0.06, wy + 1.92, wz], [wx + bx + 0.06, wy + 1.92, wz], 1.115, 1.115, 24, colSteel, 0.62, false);
      }
      vfMxPropBox(out, wx + 1.1, wy + 3.02, wz, 3.8, 0.10, 0.72, 0, colSteel, 0.14, 0.50); // Laufsteg
      vfMxPropBox(out, wx + 1.1, wy + 3.12, wz, 1.15, 0.20, 0.78, 0, colOrange, 0.18, 0.45); // Domdeckel
      // Heck-Aufstiegsleiter
      for (const lz of [-0.24, 0.24]) vfMxPropStrut(out, [wx + 3.74, wy + 0.85, wz + lz], [wx + 3.74, wy + 3.05, wz + lz], 0.026, colSteelHi, 0.60);
      for (let lr = 0; lr < 6; lr++) vfMxPropStrut(out, [wx + 3.74, wy + 1.12 + lr * 0.34, wz - 0.24], [wx + 3.74, wy + 1.12 + lr * 0.34, wz + 0.24], 0.020, colSteelHi, 0.58);
      // 20-Seg Heck-Spruehbalken + 5 Messing-Spruehduesen
      vfMxPropCyl(out, [wx + 4.15, wy + 0.72, wz - 1.30], [wx + 4.15, wy + 0.72, wz + 1.30], 0.075, 0.075, 20, colOrange, 0.55, true);
      for (let nz = -1.0; nz <= 1.01; nz += 0.5) {
        vfMxPropCyl(out, [wx + 4.22, wy + 0.72, wz + nz], [wx + 4.34, wy + 0.66, wz + nz], 0.032, 0.020, 12, colBrass, 0.78, true);
      }
      for (const tx of [wx - 2.8, wx + 1.4, wx + 2.7]) {
        vfMxPropWheel(out, tx, wy + 0.52, wz - 1.14, 0.52, 0.32, Math.PI * 0.5, colDark, colSteelHi);
        vfMxPropWheel(out, tx, wy + 0.52, wz + 1.14, 0.52, 0.32, Math.PI * 0.5, colDark, colSteelHi);
      }
    }

    // Gelber Track-Prep-Kompaktbagger im Infield-Wartungshof (x: 18, z: -24 — frei von allen Strecken!)
    vfMxPropExcavator(out, 18, groundY(18, -24), -24, 0.68);

    // -----------------------------------------------------------------------
    // 7. Durchgehende 16-Seg MX-Trackside-Stakes, Kettenlinien-Wind-Kursband (Cloth),
    //    UV-gemappte OmegaSim-MX-Sponsoren-Banner, gepolsterte Vinyl-Tuff-Blocks & Stroh-Heuballen!
    // -----------------------------------------------------------------------
    const tbPalette = [colRed, colWhite, colBlue, colYellow];
    let tbCount = 0;
    let bannerCount = 0;
    for (const side of [-1, 1]) {
      let prevValid = null;
      for (let i = 0; i < sN; i += 8) {
        const p = sPts[i];
        const off = p.hw + 1.45;
        const px = p.x + p.nx * side * off;
        const pz = p.z + p.nz * side * off;

        // Startgatter, Finish-Gantry-Turm & Paddock-Einfahrt sauber aussparen!
        const nearStart = Math.abs(px) < 11.5 && pz > 28 && pz < 44;
        const nearGantry = Math.abs(px) < 11.0 && pz > -24 && pz < -12;
        const paddockGap = px > 4.5 && px < 14.0 && pz > -10 && pz < 18;
        if (nearStart || nearGantry || paddockGap) { prevValid = null; continue; }

        if (minSplineDist2(px, pz, i) < (p.hw + 1.1) * (p.hw + 1.1)) { prevValid = null; continue; }

        const py = groundY(px, pz);
        const isOutCorner = p.bankDeg > 14 && (p.bankSign === side);
        const yaw = Math.atan2(p.tx, p.tz);

        // Runder 16-Seg weiss/gelber MX-Track-Stake mit orangem Warnkragen
        const stCol = (isOutCorner || ((i >> 3) & 1)) ? colWhite : colYellow;
        vfMxPropCyl(out, [px, py - 0.10, pz], [px, py + 1.12, pz], 0.052, 0.040, 16, stCol, 0.35, false);
        vfMxPropCyl(out, [px, py + 0.92, pz], [px, py + 1.10, pz], 0.055, 0.053, 16, colOrange, 0.45, false);

        // Durchhaengendes Kettenlinien-Kursband (6 Sub-Segmente + Wind-Flattern im Cloth-Shader, an Stakes gepinnt!)
        if (prevValid) {
          const dSeg = Math.hypot(px - prevValid[0], pz - prevValid[2]);
          if (dSeg > 3.0 && dSeg < 17.5) {
            const subR = 6;
            const sagM = vfMxClamp(dSeg * 0.042, 0.13, 0.36);
            for (let k = 0; k < subR; k++) {
              const u0 = k / subR, u1 = (k + 1) / subR;
              const s0 = 4 * u0 * (1 - u0), s1 = 4 * u1 * (1 - u1);
              const x0 = prevValid[0] + (px - prevValid[0]) * u0;
              const y0 = prevValid[1] + (py - prevValid[1]) * u0 - sagM * s0;
              const z0 = prevValid[2] + (pz - prevValid[2]) * u0;
              const x1 = prevValid[0] + (px - prevValid[0]) * u1;
              const y1 = prevValid[1] + (py - prevValid[1]) * u1 - sagM * s1;
              const z1 = prevValid[2] + (pz - prevValid[2]) * u1;
              const ribCol = (((i >> 3) + k) & 1) ? colRed : colWhite;
              const aTop = [x0 * s, (y0 + 0.86) * s, z0 * s];
              const aBot = [x0 * s, (y0 + 0.70) * s, z0 * s];
              const bTop = [x1 * s, (y1 + 0.86) * s, z1 * s];
              const bBot = [x1 * s, (y1 + 0.70) * s, z1 * s];
              const amp0 = s0 * 0.11 * s, amp1 = s1 * 0.11 * s;
              vfMxClothQuad(clothOut, aTop, bTop, bBot, aBot, ribCol, amp0, amp1, amp1, amp0, (i * 0.11 + k * 0.37) % 10);
            }
          }
        }
        prevValid = [px, py, pz];

        // Pro Trackside A-Frame OmegaSim MX Racing Banners (100% markenfrei: Tiles 0..5!)
        if ((isOutCorner && (i % 24 === 0)) || (!p.sx && side === 1 && (i % 48 === 0))) {
          const bx = p.x + p.nx * side * (p.hw + 2.35);
          const bz = p.z + p.nz * side * (p.hw + 2.35);
          if (minSplineDist2(bx, bz, i) >= (p.hw + 2.2) * (p.hw + 2.2) && !(bx > 4 && bx < 16 && bz > -14 && bz < 22)) {
            const by = groundY(bx, bz);
            const tileIdx = bannerCount++ % 6;
            // A-Frame Traegerrahmen + UV-gemappte Front-/Rueckseite zur Strecke ausgerichtet!
            vfMxPropBox(out, bx, by + 0.56, bz, 0.20, 0.98, 3.6, yaw, colDark, 0.14, 0.30);
            const banYaw = Math.atan2(p.nx * (-side), p.nz * (-side));
            const bFrontX = bx - p.nx * side * 0.13, bFrontZ = bz - p.nz * side * 0.13;
            vfMxBannerQuad(bannerOut, bFrontX, by + 0.58, bFrontZ, 3.45, 0.86, banYaw, tileIdx, true, 0.38, 0.03);
          }
        }

        // Gepolsterte Vinyl-Tuff-Blocks im SX-Infield & an steilen Berms!
        if ((p.sx || p.bankDeg > 20) && (p.bankSign === side || p.sx)) {
          const tx = p.x + p.nx * side * (p.hw + 0.78);
          const tz = p.z + p.nz * side * (p.hw + 0.78);
          if (minSplineDist2(tx, tz, i) >= (p.hw + 0.55) * (p.hw + 0.55)) {
            const ty = groundY(tx, tz);
            const col = tbPalette[tbCount++ % tbPalette.length];
            vfMxPropTuffBlock(out, tx, ty, tz, yaw, col, colDark);
          }
        }

        // Goldene Stroh-Heuballen an wichtigen Kurven-Scheiteln & Berm-Uebergaengen!
        if (!p.sx && p.bankDeg > 16 && p.bankSign !== side && (i % 16 === 0)) {
          const hx = p.x + p.nx * side * (p.hw + 1.05);
          const hz = p.z + p.nz * side * (p.hw + 1.05);
          if (minSplineDist2(hx, hz, i) >= (p.hw + 0.85) * (p.hw + 0.85)) {
            const hy = groundY(hx, hz);
            vfMxPropHayBale(out, hx, hy, hz, yaw + (vfMxHash2(i, 31) - 0.5) * 0.18, 400 + i);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 8. Verwitterte Holz-Weidezaeune mit WEITEN OPEN-WORLD-DURCHFAHRTEN + 4 UV-Zonen-Portal-Boegen + Wegweiser + Feather-Flags!
    // -----------------------------------------------------------------------
    function addFenceRun(x0, z0, x1, z1, step) {
      const dist = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(2, Math.floor(dist / step));
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      for (let k = 0; k <= n; k++) {
        const u = k / n;
        const fx = x0 + (x1 - x0) * u, fz = z0 + (z1 - z0) * u;
        const fy = groundY(fx, fz);
        vfMxPropBox(out, fx, fy + 0.58, fz, 0.16, 1.25, 0.16, yaw, colWoodDk, 0.18, 0.08, 0.86);
        if (k < n) {
          const uN = (k + 1) / n;
          const nx = x0 + (x1 - x0) * uN, nz = z0 + (z1 - z0) * uN;
          const ny = groundY(nx, nz);
          const mx = (fx + nx) * 0.5, mz = (fz + nz) * 0.5, my = (fy + ny) * 0.5;
          const segL = Math.hypot(nx - fx, nz - fz) + 0.12;
          vfMxPropBox(out, mx, my + 0.96, mz, 0.08, 0.12, segL, yaw, colWood, 0.16, 0.10);
          vfMxPropBox(out, mx, my + 0.52, mz, 0.08, 0.12, segL, yaw, colWood, 0.16, 0.10);
        }
      }
    }
    addFenceRun(58, -32, 58, -13, 4.2);
    addFenceRun(58, 9, 58, 38, 4.2);
    addFenceRun(18, -35, 36, -34, 4.4);
    addFenceRun(-142, 130, -118, 132, 4.8);
    addFenceRun(72, -204, 128, -204, 4.8);

    // 4 markante MX-vs-ATV Zonen-Portal-Boegen mit gestochen scharfen UV-Schildern (14,5-16 m Durchfahrt!)
    vfMxPropArch(out, bannerOut, 64,   -2, Math.PI * 0.5, 15.0, 6.5, colOrange, colWhite, groundY, 8);   // FMX ARENA
    vfMxPropArch(out, bannerOut, -147, 10, 0,             14.5, 6.5, colBlue,   colYellow, groundY, 9);  // SUPERCROSS
    vfMxPropArch(out, bannerOut, 116, 134, 0,             16.0, 6.5, colYellow, colDark,  groundY, 15);  // SAND DUNES
    vfMxPropArch(out, bannerOut, -174, 144, 0,            16.0, 6.8, colRed,    colWhite, groundY, 11);  // HILLCLIMB 32°

    const signSpots = [
      { x: 54,   z: -14, yaw: 0.35,  col: colOrange },
      { x: 54,   z: 10,  yaw: -0.45, col: colBlue   },
      { x: 102,  z: 134, yaw: 0.90,  col: colYellow },
      { x: -158, z: 146, yaw: -0.30, col: colRed    },
      { x: -222, z: 144, yaw: 0.65,  col: colYellow },
    ];
    for (const sp of signSpots) {
      vfMxPropSignpost(out, sp.x, groundY(sp.x, sp.z), sp.z, sp.yaw, sp.col);
    }

    const flagSpots = [
      { x: -82,  z: 196, yaw: 0.2,  h: 5.8, a: colYellow, b: colOrange },
      { x: 86,   z: 190, yaw: 2.9,  h: 5.8, a: colYellow, b: colOrange },
      { x: 2,    z: 162, yaw: 1.5,  h: 5.4, a: colOrange, b: colWhite  },
      { x: 2,    z: 224, yaw: -1.5, h: 5.4, a: colOrange, b: colWhite  },
      { x: -188, z: 220, yaw: 0.8,  h: 6.2, a: colRed,    b: colWhite  },
      { x: -160, z: 220, yaw: 2.3,  h: 6.2, a: colRed,    b: colWhite  },
      { x: -30,  z: 122, yaw: 1.4,  h: 5.4, a: colBlue,   b: colWhite  },
      { x: 234,  z: 78,  yaw: 3.1,  h: 5.6, a: colOrange, b: colYellow },
      { x: 140,  z: 108, yaw: 0.4,  h: 5.6, a: colRed,    b: colYellow },
      { x: 180,  z: 108, yaw: 2.7,  h: 5.6, a: colRed,    b: colYellow },
    ];
    for (let fi = 0; fi < flagSpots.length; fi++) {
      const fl = flagSpots[fi];
      vfMxPropFlag(out, clothOut, fl.x, groundY(fl.x, fl.z), fl.z, fl.yaw, fl.h, fl.a, fl.b, fi * 1.37);
    }

    const enduroPts = D.enduro || [];
    function isNaturePropBlocked(px, pz) {
      if (Math.abs(px) > 304 || Math.abs(pz) > 304) return true;
      if (px > 62 && px < 262 && pz > -210 && pz < 170) return true;
      if (px > -28 && px < 68 && pz > -148 && pz < 56) return true;
      if (px > -256 && px < -154 && pz > 134 && pz < 268) return true;
      if (px > -92 && px < 126 && pz > 142 && pz < 242) return true;
      for (let j = 0; j < enduroPts.length; j += 2) {
        const dx = px - enduroPts[j].x, dz = pz - enduroPts[j].z;
        if (dx * dx + dz * dz < 49) return true;
      }
      return false;
    }

    // -----------------------------------------------------------------------
    // 10. Trockenbusch-/Sagebrush-Chaparral & Saguaro-Kakteen (streng im Sued-Wuestensektor -> null Biom-Bruch!)
    // -----------------------------------------------------------------------
    let sCount = 0;
    for (let i = 0; i < 480 && sCount < 135; i++) {
      const a = (i * 2.3999632 + 1.9) % (Math.PI * 2);
      const r = 138 + Math.sqrt(vfMxHash2(i, 107)) * 116;
      const sx = Math.cos(a) * r, sz = Math.sin(a) * r;
      if (isNaturePropBlocked(sx, sz)) continue;
      const bInfo = vfMxBoden(sx * s, sz * s);
      if (bInfo.onTrack || bInfo.isBerm || bInfo.mat !== 0) continue;
      if (bInfo.ny < 0.86) continue;
      if (minSplineDist2(sx, sz, -1) < 196) continue;
      const rad = 0.70 + vfMxHash2(i, 113) * 0.65;
      const hh = 0.55 + vfMxHash2(i, 127) * 0.48;
      vfMxPropScrub(out, sx, bInfo.zM, sz, rad, hh, 700 + i);
      sCount++;
    }
    // 28 Saguaro-Kakteen strikt im warmen Sued-/Suedost-Duenensektor (tz > 118, neben Wacholder/Wuestenbueschen, NIE neben Laubwald!)
    let cCount = 0;
    for (let i = 0; i < 320 && cCount < 28; i++) {
      const a = 0.48 + vfMxHash2(i, 139) * 1.95; // Reiner Sued-/Suedost-Sektor (sin(a) > 0.46 -> cz > 118!)
      const r = 195 + vfMxHash2(i, 149) * 84;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      if (cz < 118 || cx < -145) continue;
      if (isNaturePropBlocked(cx, cz)) continue;
      const bInfo = vfMxBoden(cx * s, cz * s);
      if (bInfo.onTrack || bInfo.isBerm || (bInfo.mat !== 0 && bInfo.mat !== 2)) continue;
      if (bInfo.ny < 0.88) continue;
      if (minSplineDist2(cx, cz, -1) < 256) continue;
      const ch = 2.8 + vfMxHash2(i, 163) * 2.4;
      vfMxPropCactus(out, cx, bInfo.zM, cz, ch, 1200 + i);
      cCount++;
    }

    return {
      propVerts: new Float32Array(out),
      bannerVerts: new Float32Array(bannerOut),
      clothVerts: new Float32Array(clothOut),
    };
  }

  // ---- Zerklueftete, geschichtete Triplanar-PBR-Moosfelsen & Trailrand-Felsplatten (9 Floats/Vertex) ----
  function vfMxRockSlabAdd(out, cx, cy, cz, rxM, ryM, rzM, yaw, seed, mossBias) {
    const s = VF_MX_MASSSTAB;
    const rings = 4, segs = 10;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const toneSeed = vfMxHash2(seed, 5);
    const pts = [];
    // Kantige Spalt- & Schicht-Verformung (echte gebrochene Felsplatten statt glatter Kugeln!)
    const ridgeD = (k, ang, rf) => {
      const h1 = vfMxHash2(seed * 37 + k * 13, seed * 19 + 7);
      const cleave = Math.abs(Math.cos(ang * 2.0 + toneSeed * 6.28)) * 0.24 + Math.abs(Math.sin(ang * 3.0 - toneSeed * 4.1)) * 0.14;
      const shelf = rf > 0.35 && rf < 0.72 ? 0.12 : 0;
      return 0.68 + h1 * 0.38 + cleave - shelf;
    };
    const toWorld = (lx, ly, lz) => [(cx + lx * ca - lz * sa) * s, (cy + ly) * s, (cz + lx * sa + lz * ca) * s];
    // Abgeflachte, leicht geneigte Bruch-Oberflaeche (nimmt oben gruenes Moos auf wie im Referenzfoto!)
    const topShiftX = (vfMxHash2(seed, 23) - 0.5) * rxM * 0.36;
    const topShiftZ = (vfMxHash2(seed, 29) - 0.5) * rzM * 0.36;
    const top = toWorld(topShiftX, ryM * (0.86 + 0.18 * vfMxHash2(seed, 31)), topShiftZ);
    const bot = toWorld(0, -ryM * 0.62, 0);
    for (let r = 0; r < rings; r++) {
      const rf = (r + 1) / (rings + 1);
      // Obere Ringe breiter/kantiger, unterer Sockel tief im Hang verankert
      const phi = rf * Math.PI * 0.92;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const row = [];
      for (let i = 0; i < segs; i++) {
        const th = (i / segs) * Math.PI * 2 + r * 0.26;
        const d = ridgeD(r * 13 + i, th, rf);
        const flatTop = cp > 0.45 ? (0.72 + 0.28 * (cp - 0.45) / 0.55) : cp;
        const lx = Math.cos(th) * sp * rxM * d + topShiftX * Math.max(0, cp);
        const ly = (cp > 0 ? flatTop * ryM * (0.85 + 0.22 * vfMxHash2(seed + i, r + 11)) : cp * ryM * 0.68);
        const lz = Math.sin(th) * sp * rzM * d + topShiftZ * Math.max(0, cp);
        row.push(toWorld(lx, ly, lz));
      }
      pts.push(row);
    }
    const pushTri = (a, b, c, ao) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      out.push(a[0], a[1], a[2], nx, ny, nz, toneSeed, mossBias, ao);
      out.push(b[0], b[1], b[2], nx, ny, nz, toneSeed, mossBias, ao);
      out.push(c[0], c[1], c[2], nx, ny, nz, toneSeed, mossBias, ao);
    };
    const pushQuad = (a, b, c, d, ao) => { pushTri(a, b, c, ao); pushTri(a, c, d, ao); };
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      pushTri(top, pts[0][ni], pts[0][i], 1.00);
      pushQuad(pts[0][i], pts[0][ni], pts[1][ni], pts[1][i], 0.94);
      pushQuad(pts[1][i], pts[1][ni], pts[2][ni], pts[2][i], 0.84);
      pushQuad(pts[2][i], pts[2][ni], pts[3][ni], pts[3][i], 0.72);
      pushTri(bot, pts[3][i], pts[3][ni], 0.56);
    }
  }

  function vfMxRocksBauen(D) {
    const out = [];
    const spots = [];
    const s = VF_MX_MASSSTAB;
    const sPts = D.spline.pts, sN = sPts.length;
    const ePts = D.enduro || [], eN = ePts.length;

    function minSp2(mx, mz) {
      let best = 1e9;
      for (let i = 0; i < sN; i += 2) {
        const dx = mx - sPts[i].x, dz = mz - sPts[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
      return best;
    }
    function minEn2(mx, mz) {
      let best = 1e9;
      for (let i = 0; i < eN; i += 2) {
        const dx = mx - ePts[i].x, dz = mz - ePts[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
      return best;
    }
    function rockBlocked(mx, mz) {
      if (Math.abs(mx) > 304 || Math.abs(mz) > 304) return true;
      if (mx > 62 && mx < 262 && mz > -214 && mz < 170) return true;    // FMX Arena + Run-Ins frei
      if (mx > -28 && mx < 68 && mz > -148 && mz < 56) return true;     // Paddock + Nord-Connector frei
      if (mx > -256 && mx < -154 && mz > 134 && mz < 268) return true;  // Hillclimb + Abfahrt frei
      if (mx > -92 && mx < 126 && mz > 142 && mz < 242) return true;    // Sandbowls + Halfpipe frei
      return false;
    }
    function addCluster(bx, bz, sc, seed, mossBias) {
      const bInfo = vfMxBoden(bx * s, bz * s);
      const yaw = vfMxHash2(seed, 41) * Math.PI * 2;
      const rx = sc * (1.25 + vfMxHash2(seed, 11) * 0.65);
      const ry = sc * (0.58 + vfMxHash2(seed, 13) * 0.44);
      const rz = sc * (1.05 + vfMxHash2(seed, 17) * 0.55);
      vfMxRockSlabAdd(out, bx, bInfo.zM - ry * 0.36, bz, rx, ry, rz, yaw, seed, mossBias);
      spots.push({ x: bx, z: bz, r: Math.max(rx, rz) });
      // 1-2 kleinere Begleit-Felsen im Cluster fuer natuerlichen Felsaufschluss
      const subs = vfMxHash2(seed, 19) > 0.38 ? 2 : 1;
      for (let k = 0; k < subs; k++) {
        const ang = yaw + 1.3 + k * 2.4 + vfMxHash2(seed + k, 23) * 0.8;
        const dist = (rx + rz) * 0.48 * (0.75 + vfMxHash2(seed + k, 29) * 0.45);
        const sx = bx + Math.cos(ang) * dist, sz = bz + Math.sin(ang) * dist;
        const sb = vfMxBoden(sx * s, sz * s);
        if (sb.onTrack || sb.mat === 1 || sb.mat === 4 || sb.mat === 5) continue;
        const ssc = sc * (0.48 + vfMxHash2(seed + k, 37) * 0.34);
        const sry = ssc * 0.62;
        vfMxRockSlabAdd(out, sx, sb.zM - sry * 0.38, sz, ssc * 1.18, sry, ssc * 0.96, ang, seed * 7 + k + 3, mossBias);
      }
    }

    // 1. Trailrand- & Huegel-Hero-Moosfelsen entlang der MX- & Enduro-Strecke (direkt wie im Legends-Referenzfoto!)
    let tRocks = 0;
    for (let i = 0; i < sN && tRocks < 48; i += 20) {
      const p = sPts[i];
      const side = ((i / 20) & 1) ? 1 : -1;
      const off = p.hw + 5.8 + vfMxHash2(i, 73) * 6.5;
      const bx = p.x + p.nx * side * off, bz = p.z + p.nz * side * off;
      if (rockBlocked(bx, bz) || minSp2(bx, bz) < (p.hw + 4.8) * (p.hw + 4.8)) continue;
      const bInfo = vfMxBoden(bx * s, bz * s);
      if (bInfo.onTrack || bInfo.isBerm || bInfo.mat !== 0 || bInfo.ny < 0.84) continue;
      const sc = 0.95 + vfMxHash2(i, 83) * 1.35;
      addCluster(bx, bz, sc, 100 + i, 0.72);
      tRocks++;
    }
    for (let i = 0; i < eN && tRocks < 78; i += 5) {
      const a = ePts[i], b = ePts[(i + 1) % eN];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      const side = (i & 1) ? 1 : -1;
      const off = 5.4 + vfMxHash2(i, 91) * 5.8;
      const bx = a.x + nx * side * off, bz = a.z + nz * side * off;
      if (rockBlocked(bx, bz) || minEn2(bx, bz) < 25 || minSp2(bx, bz) < 196) continue;
      const bInfo = vfMxBoden(bx * s, bz * s);
      if (bInfo.onTrack || bInfo.isBerm || bInfo.mat !== 0 || bInfo.ny < 0.82) continue;
      const sc = 1.05 + vfMxHash2(i, 97) * 1.55;
      addCluster(bx, bz, sc, 500 + i, 0.68);
      tRocks++;
    }

    // 2. Freiland-Huegel, Canyon-Fuss & Mesa-Terrassen (~95 Cluster!)
    let cRocks = 0;
    for (let i = 0; i < 520 && cRocks < 95; i++) {
      const a = (i * 2.3999632 + 0.7) % (Math.PI * 2);
      const r = 46 + Math.sqrt(vfMxHash2(i, 41)) * 224;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      if (rockBlocked(bx, bz) || minSp2(bx, bz) < 225 || minEn2(bx, bz) < 36) continue;
      const bInfo = vfMxBoden(bx * s, bz * s);
      if (bInfo.onTrack || bInfo.isBerm || bInfo.mat === 1 || bInfo.mat === 4 || bInfo.mat === 5) continue;
      if (bInfo.ny < 0.84) continue;
      const sc = 1.15 + vfMxHash2(i, 61) * 2.15;
      addCluster(bx, bz, sc, 1100 + i, bInfo.mat === 2 ? 0.12 : 0.62);
      cRocks++;
    }

    // 3. Flankierende Sandstein-Felsen entlang des 32°-Canyon-Hillclimbs
    for (let k = 0; k < 16; k++) {
      const hz = 150 + k * 6.2;
      const side = (k & 1) ? 1 : -1;
      const hx = -174 + side * (18.0 + vfMxHash2(k, 89) * 8.5);
      const hb = vfMxBoden(hx * s, hz * s);
      if (hb.ny < 0.72 || hb.onTrack || hb.mat === 1 || hb.mat === 4 || hb.mat === 5) continue;
      const sc = 1.20 + vfMxHash2(k, 97) * 1.70;
      addCluster(hx, hz, sc, 2100 + k, 0.28);
    }

    return { verts: new Float32Array(out), spots };
  }

  // ---- 8 x 8 Frustum- & Distanz-gecullte 3D-Wildgras-Bueschel (gekreuzte gekippte Quads, 9 Floats/Vertex!) ----
  function vfMxGrassBauen(gl, D, rockSpots, qual) {
    const s = VF_MX_MASSSTAB;
    const C = VF_MX_CHUNKS;
    const chunkM = VF_MX_SIZE_M / C;
    const G = D.G, invStep = 1 / D.stepM;
    const maxPerChunk = qual ? 1600 : 950;
    const targetTotal = qual ? 15500 : 9600;
    const buckets = [];
    for (let i = 0; i < C * C; i++) buckets.push({ verts: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], count: 0 });
    let totalCount = 0;

    function canGrowGrass(mx, mz) {
      if (Math.abs(mx) > 304 || Math.abs(mz) > 304) return null;
      const ix = vfMxClamp(Math.round((mx + VF_MX_HALF_M) * invStep), 1, G - 2);
      const iz = vfMxClamp(Math.round((mz + VF_MX_HALF_M) * invStep), 1, G - 2);
      const ci = iz * G + ix;
      if (D.matArr[ci] !== 0 || (D.flagArr[ci] & VF_MX_FLAG_TRACK)) return null;
      if (D.wDirtArr[ci] > 28 || D.wSandArr[ci] > 16 || D.wPaddockArr[ci] > 22 || D.wRampArr[ci] > 10) return null;
      const b = vfMxBoden(mx * s, mz * s);
      if (b.ny < 0.80) return null;
      return b;
    }

    function addTuft(mx, mz, hM, wM, seed) {
      if (totalCount >= targetTotal) return false;
      const b = canGrowGrass(mx, mz);
      if (!b) return false;
      const cx = vfMxClamp(Math.floor((mx + VF_MX_HALF_M) / chunkM), 0, C - 1);
      const cz = vfMxClamp(Math.floor((mz + VF_MX_HALF_M) / chunkM), 0, C - 1);
      const bkt = buckets[cz * C + cx];
      if (bkt.count >= maxPerChunk) return false;

      const wx = mx * s, wy = (b.zM - 0.14) * s, wz = mz * s;
      const hw = wM * 0.5 * s, hh = hM * s;
      const hue = vfMxHash2(seed, 13);
      const sway = (0.14 + vfMxHash2(seed, 29) * 0.14) * s;
      const ang0 = vfMxHash2(seed, 43) * Math.PI;
      const out = bkt.verts;
      // 2 gekreuzte, oben leicht nach aussen geoeffnete Quads (auch aus der Verfolgerkamera voll & buschig!)
      for (let q = 0; q < 2; q++) {
        const ang = ang0 + q * (Math.PI * 0.5 + (vfMxHash2(seed + q, 59) - 0.5) * 0.25);
        const dx = Math.cos(ang) * hw, dz = Math.sin(ang) * hw;
        const flare = 0.22 * hh;
        const fx = -Math.sin(ang) * flare * (q === 0 ? 1 : -1), fz = Math.cos(ang) * flare * (q === 0 ? 1 : -1);
        // Bottom-Left, Bottom-Right, Top-Right, Top-Left (v=0 unten im Boden, v=1 oben an der Spitze!)
        out.push(wx - dx, wy,      wz - dz, 0, 0, wx, wz, hue, sway);
        out.push(wx + dx, wy,      wz + dz, 1, 0, wx, wz, hue, sway);
        out.push(wx + dx + fx, wy + hh, wz + dz + fz, 1, 1, wx, wz, hue, sway);
        out.push(wx - dx + fx, wy + hh, wz - dz + fz, 0, 1, wx, wz, hue, sway);
      }
      const bx = bkt.box;
      if (wx - hw < bx[0]) bx[0] = wx - hw; if (wx + hw > bx[3]) bx[3] = wx + hw;
      if (wy < bx[1]) bx[1] = wy; if (wy + hh > bx[4]) bx[4] = wy + hh;
      if (wz - hw < bx[2]) bx[2] = wz - hw; if (wz + hw > bx[5]) bx[5] = wz + hw;
      bkt.count++;
      totalCount++;
      return true;
    }

    // Schicht 1: Dichte sonnengoldene Wildgras-Horste rund um ALLE Moosfelsen (~2.200 Bueschel!)
    const rN = rockSpots ? rockSpots.length : 0;
    for (let i = 0; i < rN; i++) {
      const rs = rockSpots[i];
      const nT = qual ? 10 : 6;
      for (let k = 0; k < nT; k++) {
        const ang = (k / nT) * Math.PI * 2 + vfMxHash2(i * 19 + k, 7) * 0.7;
        const rad = rs.r * (0.72 + vfMxHash2(i * 19 + k, 17) * 0.95) + 0.55;
        const hM = 0.62 + vfMxHash2(i * 19 + k, 23) * 0.48;
        const wM = 0.85 + vfMxHash2(i * 19 + k, 31) * 0.52;
        addTuft(rs.x + Math.cos(ang) * rad, rs.z + Math.sin(ang) * rad, hM, wM, 10000 + i * 23 + k);
      }
    }

    // Schicht 2: Ueppige Trailrand-Wildgras-Cluster direkt am Lehm-/Wiesen-Uebergang (~5.200 Bueschel!)
    const sPts = D.spline.pts, sN = sPts.length;
    for (let i = 0; i < sN; i += 2) {
      const p = sPts[i];
      const tuftsHere = qual ? 6 : 3;
      for (let k = 0; k < tuftsHere; k++) {
        const sd = i * 17 + k * 7;
        const side = (k & 1) ? 1 : -1;
        const off = p.hw + 1.55 + vfMxHash2(sd, 41) * 6.4;
        const jit = (vfMxHash2(sd, 47) - 0.5) * 2.8;
        const gx = p.x + p.nx * side * off + p.tx * jit;
        const gz = p.z + p.nz * side * off + p.tz * jit;
        const hM = 0.52 + vfMxHash2(sd, 53) * 0.52;
        const wM = 0.72 + vfMxHash2(sd, 61) * 0.54;
        addTuft(gx, gz, hM, wM, 30000 + sd);
      }
    }
    const ePts = D.enduro || [], eN = ePts.length;
    for (let i = 0; i < eN; i++) {
      const a = ePts[i], b = ePts[(i + 1) % eN];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      const nE = qual ? 6 : 3;
      for (let k = 0; k < nE; k++) {
        const sd = i * 13 + k * 5;
        const side = (k & 1) ? 1 : -1;
        const off = 3.1 + vfMxHash2(sd, 71) * 5.6;
        const gx = a.x + dx * vfMxHash2(sd, 79) + nx * side * off;
        const gz = a.z + dz * vfMxHash2(sd, 79) + nz * side * off;
        addTuft(gx, gz, 0.50 + vfMxHash2(sd, 83) * 0.45, 0.74 + vfMxHash2(sd, 89) * 0.46, 50000 + sd);
      }
    }

    // Schicht 3: Organisch gruppierte Wiesen- & Huegel-Wildgras-Inseln (~9.500 Bueschel!)
    const clumpAttempts = qual ? 11000 : 5500;
    for (let i = 0; i < clumpAttempts && totalCount < targetTotal; i++) {
      const a = (i * 2.3999632 + 0.19) % (Math.PI * 2);
      const r = 14 + Math.sqrt(vfMxHash2(i, 101)) * 282;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const dens = vfMxNoise2(cx * 0.036 + 11.4, cz * 0.036 - 7.8);
      if (dens < 0.34) continue;
      const inClump = 3 + Math.floor(dens * 5);
      for (let k = 0; k < inClump && totalCount < targetTotal; k++) {
        const sd = i * 11 + k * 3;
        const ca = vfMxHash2(sd, 107) * Math.PI * 2;
        const cr = vfMxHash2(sd, 113) * 4.2;
        const hM = 0.46 + vfMxHash2(sd, 127) * 0.54;
        const wM = 0.68 + vfMxHash2(sd, 131) * 0.58;
        addTuft(cx + Math.cos(ca) * cr, cz + Math.sin(ca) * cr, hM, wM, 70000 + sd);
      }
    }

    // Gemeinsamer Index-Puffer fuer alle Gras-Chunks (je Bueschel = 2 Quads = 8 Verts, 12 Indizes)
    let maxInChunk = 0;
    for (let i = 0; i < buckets.length; i++) if (buckets[i].count > maxInChunk) maxInChunk = buckets[i].count;
    const gInd = new Uint16Array(Math.max(12, maxInChunk * 12));
    let io = 0;
    for (let t = 0; t < maxInChunk; t++) {
      const b0 = t * 8;
      gInd[io++] = b0;     gInd[io++] = b0 + 1; gInd[io++] = b0 + 2;
      gInd[io++] = b0;     gInd[io++] = b0 + 2; gInd[io++] = b0 + 3;
      const b1 = b0 + 4;
      gInd[io++] = b1;     gInd[io++] = b1 + 1; gInd[io++] = b1 + 2;
      gInd[io++] = b1;     gInd[io++] = b1 + 2; gInd[io++] = b1 + 3;
    }
    const grassIbo = gl ? gl.createBuffer() : null;
    if (gl && grassIbo) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grassIbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gInd, gl.STATIC_DRAW);
    }

    const grassChunks = [];
    for (let i = 0; i < buckets.length; i++) {
      const bkt = buckets[i];
      if (bkt.count <= 0) continue;
      const arr = new Float32Array(bkt.verts);
      let vbo = null;
      if (gl) {
        vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      }
      grassChunks.push({
        vbo,
        idxCount: bkt.count * 12,
        tufts: bkt.count,
        box: [bkt.box[0] - 2, bkt.box[1] - 1, bkt.box[2] - 2, bkt.box[3] + 2, bkt.box[4] + 2, bkt.box[5] + 2],
      });
    }
    return { grassChunks, grassIbo, totalTufts: totalCount };
  }

  // ---- 8 x 8 Frustum-gecullte Terrain-Chunks + WebP PBR-Texturen + Mossy Rocks + 3D Grass Tufts + Batched Props ----
  function vfMxCompoundBauen(gl) {
    const D = vfMxTerrainDatenBauen();
    const s = VF_MX_MASSSTAB;
    const qual = !!(typeof VF !== 'undefined' && VF && VF.grafik);
    const maxUnits = (gl && typeof gl.getParameter === 'function') ? (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) || 8) : 8;
    const fullTex = maxUnits >= 12;

    const cellsPerChunk = qual ? 40 : 32;
    const C = VF_MX_CHUNKS;
    const totalCells = C * cellsPerChunk;
    const cellM = VF_MX_SIZE_M / totalCells;

    const vPerRow = cellsPerChunk + 1;
    const ind = new Uint16Array(cellsPerChunk * cellsPerChunk * 6);
    let ip = 0;
    for (let j = 0; j < cellsPerChunk; j++) {
      for (let i = 0; i < cellsPerChunk; i++) {
        const a = j * vPerRow + i, b = a + 1, c = a + vPerRow, d = c + 1;
        ind[ip++] = a; ind[ip++] = c; ind[ip++] = b;
        ind[ip++] = b; ind[ip++] = c; ind[ip++] = d;
      }
    }
    const sharedIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sharedIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ind, gl.STATIC_DRAW);

    const chunks = [];
    // Vertex-Layout: pos(3) + norm(3) + col4(4: tintRGB + wPaddock) + mt(4: wDirt,wSand,wLoam,wRamp) + trk(4: rutStr,rutDirX,rutDirZ,qNorm)
    const stride = 18; // 72 Byte je Vertex
    const vertsTmp = new Float32Array(vPerRow * vPerRow * stride);
    const G = D.G, invStep = 1 / D.stepM;

    for (let cz = 0; cz < C; cz++) {
      for (let cx = 0; cx < C; cx++) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        let vo = 0;
        for (let j = 0; j <= cellsPerChunk; j++) {
          const mz = -VF_MX_HALF_M + (cz * cellsPerChunk + j) * cellM;
          const wz = mz * s;
          const gzF = vfMxClamp((mz + VF_MX_HALF_M) * invStep, 0, G - 1.001);
          const iz0 = gzF | 0, iz1 = iz0 + 1, fz = gzF - iz0, omfz = 1 - fz;
          const r0 = iz0 * G, r1 = iz1 * G;
          for (let i = 0; i <= cellsPerChunk; i++) {
            const mx = -VF_MX_HALF_M + (cx * cellsPerChunk + i) * cellM;
            const wx = mx * s;
            const b = vfMxBoden(wx, wz);
            let wy = b.z;
            // Unter den hochaufloesenden Analytik-Meshes (12-Wellen-Whoops & 3 FMX-Stahlrampen) grobes 2-m-Mesh sauber absenken!
            const whOv = vfMxWhoopAnalyticAt(D, mx, mz);
            if (whOv && whOv.env > 0.08 && whOv.onStrip) {
              wy -= 0.20 * s * whOv.env;
            }
            const frOv = vfMxFmxRampAnalyticAt(mx, mz);
            if (frOv && frOv.onDeck && frOv.u > 0.04) {
              const dropT = vfMxSmooth((frOv.u - 0.04) / 0.10);
              wy = wy * (1 - dropT) + (0.22 * s) * dropT;
            }
            if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
            if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;

            const gxF = vfMxClamp((mx + VF_MX_HALF_M) * invStep, 0, G - 1.001);
            const ix0 = gxF | 0, ix1 = ix0 + 1, fx = gxF - ix0, omfx = 1 - fx;
            const i00 = r0 + ix0, i10 = r0 + ix1, i01 = r1 + ix0, i11 = r1 + ix1;
            const biSample = (arr) => ((arr[i00] * omfx + arr[i10] * fx) * omfz + (arr[i01] * omfx + arr[i11] * fx) * fz) / 255;

            const wDirt = biSample(D.wDirtArr);
            const wSand = biSample(D.wSandArr);
            const wLoam = biSample(D.wLoamArr);
            const wRamp = (frOv && frOv.onDeck && frOv.u > 0.04) ? 0 : biSample(D.wRampArr);
            const wPad  = biSample(D.wPaddockArr);
            const mi = (fz > 0.5 ? iz1 : iz0) * G + (fx > 0.5 ? ix1 : ix0);
            const qNorm = (D.trackQArr[mi] || 0) / 127;

            // Subtile Makro-Hoehen-/Hang-Toenung um 1.0 (echte Farben liefern die WebP PBR-Albedos!)
            const slopeTint = 1.0 - Math.max(0, 1 - b.ny) * 0.14;
            const elevWarm = 1.0 + vfMxClamp((b.zM - 6) * 0.003, -0.06, 0.10);
            const tintR = slopeTint * elevWarm;
            const tintG = slopeTint * (0.98 + (elevWarm - 1.0) * 0.6);
            const tintB = slopeTint * (0.95 - (elevWarm - 1.0) * 0.3);

            vertsTmp[vo++] = wx; vertsTmp[vo++] = wy; vertsTmp[vo++] = wz;
            vertsTmp[vo++] = b.nx; vertsTmp[vo++] = b.ny; vertsTmp[vo++] = b.nz;
            vertsTmp[vo++] = tintR; vertsTmp[vo++] = tintG; vertsTmp[vo++] = tintB; vertsTmp[vo++] = wPad;
            vertsTmp[vo++] = wDirt; vertsTmp[vo++] = wSand; vertsTmp[vo++] = wLoam; vertsTmp[vo++] = wRamp;
            vertsTmp[vo++] = b.mat === 4 ? b.rut : Math.max(b.rutStrength, b.rut * 0.55);
            vertsTmp[vo++] = b.rutDirX;
            vertsTmp[vo++] = b.rutDirZ;
            vertsTmp[vo++] = qNorm;
          }
        }
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, vertsTmp, gl.STATIC_DRAW);
        chunks.push({
          vbo,
          box: [minX - 2, minY - 4, minZ - 2, maxX + 2, maxY + 4, maxZ + 2],
        });
      }
    }

    // ---- Hochaufloesender analytischer 12-Wellen-Pro-Whoops-Streifen (185x16 -> 0,40 m Raster, 0 Aliasing!) ----
    {
      const wPts = D.spline.whoopPts;
      if (wPts && wPts.length >= 4) {
        const sStart = VF_MX_WHOOP_S0 - 3.0, sEnd = VF_MX_WHOOP_S1 + 3.0;
        const nS = 185, nQ = 16;
        const vArr = new Float32Array((nS + 1) * (nQ + 1) * stride);
        let vo = 0, minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        const sampleSp = (sVal) => {
          for (let k = 0; k < wPts.length - 1; k++) {
            if (wPts[k + 1].s >= sVal || k === wPts.length - 2) {
              const a = wPts[k], b = wPts[k + 1];
              const u = vfMxClamp((sVal - a.s) / Math.max(1e-4, b.s - a.s), 0, 1);
              const tx0 = a.tx + (b.tx - a.tx) * u, tz0 = a.tz + (b.tz - a.tz) * u;
              const tl = Math.hypot(tx0, tz0) || 1;
              const tx = tx0 / tl, tz = tz0 / tl;
              return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, nx: -tz, nz: tx, hw: a.hw + (b.hw - a.hw) * u };
            }
          }
          return wPts[0];
        };
        for (let js = 0; js <= nS; js++) {
          const uS = js / nS;
          const sp = sampleSp(sStart + uS * (sEnd - sStart));
          const spanQ = sp.hw + 3.2;
          const edgeS = Math.min(1, Math.min(uS, 1 - uS) * 14);
          for (let iq = 0; iq <= nQ; iq++) {
            const uQ = iq / nQ;
            const q = (uQ * 2 - 1) * spanQ;
            const edgeQ = Math.min(1, Math.min(uQ, 1 - uQ) * 8);
            const mx = sp.x + sp.nx * q, mz = sp.z + sp.nz * q;
            const wx = mx * s, wz = mz * s;
            const b = vfMxBoden(wx, wz);
            const wy = b.z + 0.014 * s * edgeS * edgeQ;
            if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
            if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
            const gxF = vfMxClamp((mx + VF_MX_HALF_M) * invStep, 0, G - 1.001);
            const gzF = vfMxClamp((mz + VF_MX_HALF_M) * invStep, 0, G - 1.001);
            const ix0 = gxF | 0, iz0 = gzF | 0, fx = gxF - ix0, fz = gzF - iz0;
            const omfx = 1 - fx, omfz = 1 - fz, r0 = iz0 * G, r1 = (iz0 + 1) * G;
            const i00 = r0 + ix0, i10 = i00 + 1, i01 = r1 + ix0, i11 = i01 + 1;
            const biS = (arr) => ((arr[i00] * omfx + arr[i10] * fx) * omfz + (arr[i01] * omfx + arr[i11] * fx) * fz) / 255;
            const slopeTint = 1.0 - Math.max(0, 1 - b.ny) * 0.14;
            vArr[vo++] = wx; vArr[vo++] = wy; vArr[vo++] = wz;
            vArr[vo++] = b.nx; vArr[vo++] = b.ny; vArr[vo++] = b.nz;
            vArr[vo++] = slopeTint; vArr[vo++] = slopeTint * 0.98; vArr[vo++] = slopeTint * 0.95; vArr[vo++] = biS(D.wPaddockArr);
            vArr[vo++] = biS(D.wDirtArr); vArr[vo++] = biS(D.wSandArr); vArr[vo++] = biS(D.wLoamArr); vArr[vo++] = 0;
            vArr[vo++] = Math.max(b.rutStrength, b.rut * 0.55);
            vArr[vo++] = b.rutDirX; vArr[vo++] = b.rutDirZ; vArr[vo++] = vfMxClamp(q / Math.max(1, sp.hw), -1, 1);
          }
        }
        const wInd = new Uint16Array(nS * nQ * 6);
        let wi = 0, wRow = nQ + 1;
        for (let js = 0; js < nS; js++) {
          for (let iq = 0; iq < nQ; iq++) {
            const a = js * wRow + iq, b = a + 1, c = a + wRow, d = c + 1;
            wInd[wi++] = a; wInd[wi++] = c; wInd[wi++] = b;
            wInd[wi++] = b; wInd[wi++] = c; wInd[wi++] = d;
          }
        }
        const wVbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, wVbo);
        gl.bufferData(gl.ARRAY_BUFFER, vArr, gl.STATIC_DRAW);
        const wIbo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wIbo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wInd, gl.STATIC_DRAW);
        chunks.push({
          vbo: wVbo,
          ibo: wIbo,
          idxCount: wInd.length,
          box: [minX - 2, minY - 2, minZ - 2, maxX + 2, maxY + 3, maxZ + 2],
        });
      }
    }

    // ---- 3 Hochaufloesende analytische FMX-Klothoiden-Stahlrampen-Decks (32x10, 0 Flachplateau, freie Sicht durch Truss!) ----
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const nZ = 32, nX = 10, rExp = R.exp || 2.10, hw = R.w * 0.5 + 0.14;
      const vArr = new Float32Array((nZ + 1) * (nX + 1) * stride);
      let vo = 0, minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let jz = 0; jz <= nZ; jz++) {
        const u = jz / nZ;
        const mz = R.z0 + u * R.len;
        const zM = 0.25 + R.h * Math.pow(u, rExp);
        const dhdz = (R.h * rExp / R.len) * Math.pow(Math.max(1e-4, u), rExp - 1);
        const invL = 1 / Math.hypot(1, dhdz);
        const ny = invL, nz = -dhdz * invL;
        const wz = mz * s, wy = (zM + 0.01) * s;
        for (let ix = 0; ix <= nX; ix++) {
          const ux = ix / nX;
          const mx = R.x + (ux * 2 - 1) * hw;
          const wx = mx * s;
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
          vArr[vo++] = wx; vArr[vo++] = wy; vArr[vo++] = wz;
          vArr[vo++] = 0;  vArr[vo++] = ny; vArr[vo++] = nz;
          vArr[vo++] = 1.0; vArr[vo++] = 1.0; vArr[vo++] = 1.0; vArr[vo++] = 0.0;
          vArr[vo++] = 0.0; vArr[vo++] = 0.0; vArr[vo++] = 0.0; vArr[vo++] = 1.0;
          vArr[vo++] = u;   vArr[vo++] = 0.0; vArr[vo++] = 1.0; vArr[vo++] = ux * 2 - 1;
        }
      }
      const rInd = new Uint16Array(nZ * nX * 6);
      let rI = 0, rRow = nX + 1;
      for (let jz = 0; jz < nZ; jz++) {
        for (let ix = 0; ix < nX; ix++) {
          const a = jz * rRow + ix, b = a + 1, c = a + rRow, d = c + 1;
          rInd[rI++] = a; rInd[rI++] = c; rInd[rI++] = b;
          rInd[rI++] = b; rInd[rI++] = c; rInd[rI++] = d;
        }
      }
      const rVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rVbo);
      gl.bufferData(gl.ARRAY_BUFFER, vArr, gl.STATIC_DRAW);
      const rIbo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rIbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rInd, gl.STATIC_DRAW);
      chunks.push({
        vbo: rVbo,
        ibo: rIbo,
        idxCount: rInd.length,
        box: [minX - 1, minY - 1, minZ - 1, maxX + 1, maxY + 2, maxZ + 1],
      });
    }

    const tex = vfMxTexturenBauen(gl, qual, fullTex);
    const propBuilt = vfMxPropsBauen(D);
    const propVerts = propBuilt.propVerts;
    const bannerVerts = propBuilt.bannerVerts;
    const clothVerts = propBuilt.clothVerts;

    const propVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, propVbo);
    gl.bufferData(gl.ARRAY_BUFFER, propVerts, gl.STATIC_DRAW);

    const bannerVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bannerVbo);
    gl.bufferData(gl.ARRAY_BUFFER, bannerVerts, gl.STATIC_DRAW);

    const clothVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, clothVbo);
    gl.bufferData(gl.ARRAY_BUFFER, clothVerts, gl.STATIC_DRAW);

    const rockData = vfMxRocksBauen(D);
    const rockVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rockVbo);
    gl.bufferData(gl.ARRAY_BUFFER, rockData.verts, gl.STATIC_DRAW);

    const grassData = vfMxGrassBauen(gl, D, rockData.spots, qual);

    const prog = vfMxTerrainProg(gl, qual, fullTex);
    const propProg = vfMxPropProg(gl);
    const bannerProg = vfMxBannerProg(gl);
    const clothProg = vfMxClothProg(gl);
    const rockProg = vfMxRockProg(gl);
    const grassProg = vfMxGrassProg(gl);

    const mx = {
      gl,
      u3: !!prog.u3,
      u3S: prog.u3S || 0,
      prog,
      propProg,
      bannerProg,
      clothProg,
      rockProg,
      grassProg,
      tex,
      sharedIbo,
      idxCount: ind.length,
      chunks,
      propVbo,
      propCount: (propVerts.length / 11) | 0,
      bannerVbo,
      bannerCount: (bannerVerts.length / 10) | 0,
      bannerVaoOwner: {},
      clothVbo,
      clothCount: (clothVerts.length / 11) | 0,
      clothVaoOwner: {},
      rockVbo,
      rockCount: (rockData.verts.length / 9) | 0,
      rockVaoOwner: {},
      grassChunks: grassData.grassChunks,
      grassIbo: grassData.grassIbo,
      totalTufts: grassData.totalTufts,
      eb: new Float32Array(24),
    };
    if (typeof VF !== 'undefined' && VF) VF.mx = mx;
    return mx;
  }

  // ---- Pro Bild: 8x8 Terrain + Analytik-Whoops/FMX-Decks + Moosfelsen + AAA Props + UV-Banner + Wind-Cloth + Wildgras ----
  function vfMxCompoundMalen(gl, pv, auge) {
    if (typeof VF === 'undefined' || !VF) return;
    const wantU3 = vfMxU3Aktiv(gl);
    const wantU3S = wantU3 && typeof vfU3Stufe === 'function' ? vfU3Stufe() : 0;
    if (!VF.mx || VF.mx.gl !== gl || VF.mx.u3 !== wantU3 || VF.mx.u3S !== wantU3S) {
      if (VF.mx && VF.mx.gl === gl) vfMxCompoundWeg(gl);
      VF.mx = vfMxCompoundBauen(gl);
    }
    const M = VF.mx;
    if (!M || !M.prog) return;

    const eb = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv, M.eb) : null;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const sunDir = (typeof vfSonne === 'function' ? vfSonne() : null) || [0.46, 0.76, 0.45];
    const T = M.tex;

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

    // -----------------------------------------------------------------------
    // 1. 8 x 8 Frustum-geculltes PBR-Terrain + Analytik-Whoops & FMX-Decks
    // -----------------------------------------------------------------------
    {
      const P = M.prog, u = P.u;
      gl.useProgram(P.p);
      for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
      if (u.m) gl.uniformMatrix4fv(u.m, false, P.pv);
      if (u.regen) gl.uniform1f(u.regen, typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0);

      if (T) {
        bindT(0, T.loam,   u.uLoam);
        bindT(2, T.loamN,  u.uLoamN);
        bindT(3, T.grass,  u.uGrass);
        bindT(4, T.grassN, u.uGrassN);
        bindT(5, T.rock,   u.uRock);
        bindT(6, T.rockN,  u.uRockN);
        if (P.fullTex) {
          bindT(7,  T.sand,  u.uSand);
          bindT(8,  T.sandN, u.uSandN);
          bindT(9,  T.ramp,  u.uRamp);
          bindT(10, T.rampN, u.uRampN);
        }
      }

      if (P.u3) {
        vfMxU3Setzen(gl, P, auge, P.fullTex ? 11 : 7, true);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, u);
        if (u.uSunDir) gl.uniform3f(u.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
        if (P.qual && u.schatt) {
          const hatSch = !!(VF.schatte && VF.schM);
          gl.uniform1f(u.schatt, hatSch ? 1 : 0);
          if (hatSch) {
            for (let i = 0; i < 16; i++) P.schM[i] = VF.schM[i];
            gl.uniformMatrix4fv(u.schM, false, P.schM);
          } else {
            gl.uniformMatrix4fv(u.schM, false, VF_EINS);
          }
          gl.uniform1i(u.sch, 1);
          if (u.bias) gl.uniform1f(u.bias, typeof VF_SCHATTEN_BIAS === 'number' ? VF_SCHATTEN_BIAS : 0.002);
          if (u.biasPixel) gl.uniform1f(u.biasPixel, VF.schatte ? ((typeof VF_SCHATTEN_PCF === 'number' ? VF_SCHATTEN_PCF : 1.5) / VF.schatte.size) : 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, VF.schatte ? VF.schatte.tex : (typeof vfGl2LeerSchatten === 'function' ? vfGl2LeerSchatten(gl) : null));
        }
        gl.activeTexture(gl.TEXTURE0);
      }

      const pidT = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(P.p) : 0;
      if (!gl2) {
        gl.enableVertexAttribArray(P.ap);
        gl.enableVertexAttribArray(P.an);
        gl.enableVertexAttribArray(P.ac);
        gl.enableVertexAttribArray(P.amt);
        if (P.atrk >= 0) gl.enableVertexAttribArray(P.atrk);
      }
      let curIbo = null;
      for (let i = 0; i < M.chunks.length; i++) {
        const ch = M.chunks[i];
        if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, ch.box)) continue;
        const iboUse = ch.ibo || M.sharedIbo;
        const cntUse = ch.idxCount || M.idxCount;
        if (gl2) {
          vfGl2VaoHolen(gl, ch, pidT, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iboUse);
            gl.enableVertexAttribArray(P.ap);   gl.vertexAttribPointer(P.ap,   3, gl.FLOAT, false, 72, 0);
            gl.enableVertexAttribArray(P.an);   gl.vertexAttribPointer(P.an,   3, gl.FLOAT, false, 72, 12);
            gl.enableVertexAttribArray(P.ac);   gl.vertexAttribPointer(P.ac,   4, gl.FLOAT, false, 72, 24);
            gl.enableVertexAttribArray(P.amt);  gl.vertexAttribPointer(P.amt,  4, gl.FLOAT, false, 72, 40);
            if (P.atrk >= 0) { gl.enableVertexAttribArray(P.atrk); gl.vertexAttribPointer(P.atrk, 4, gl.FLOAT, false, 72, 56); }
          });
          gl.drawElements(gl.TRIANGLES, cntUse, gl.UNSIGNED_SHORT, 0);
        } else {
          if (curIbo !== iboUse) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iboUse); curIbo = iboUse; }
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
          gl.vertexAttribPointer(P.ap,   3, gl.FLOAT, false, 72, 0);
          gl.vertexAttribPointer(P.an,   3, gl.FLOAT, false, 72, 12);
          gl.vertexAttribPointer(P.ac,   4, gl.FLOAT, false, 72, 24);
          gl.vertexAttribPointer(P.amt,  4, gl.FLOAT, false, 72, 40);
          if (P.atrk >= 0) gl.vertexAttribPointer(P.atrk, 4, gl.FLOAT, false, 72, 56);
          gl.drawElements(gl.TRIANGLES, cntUse, gl.UNSIGNED_SHORT, 0);
        }
      }
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(P.ap);
        gl.disableVertexAttribArray(P.an);
        gl.disableVertexAttribArray(P.ac);
        gl.disableVertexAttribArray(P.amt);
        if (P.atrk >= 0) gl.disableVertexAttribArray(P.atrk);
      }
      unbindUnits(P.fullTex ? 11 : 7);
    }

    // -----------------------------------------------------------------------
    // 2. Zerklueftete Triplanar-PBR-Moosfelsen & Trailrand-Felsplatten (mit Direktional-Schatten!)
    // -----------------------------------------------------------------------
    if (M.rockProg && M.rockVbo && M.rockCount > 0) {
      const RP = M.rockProg, ru = RP.u;
      gl.useProgram(RP.p);
      for (let i = 0; i < 16; i++) RP.pv[i] = pv[i];
      if (ru.m) gl.uniformMatrix4fv(ru.m, false, RP.pv);
      if (T) {
        bindT(0, T.rock,   ru.uRock);
        bindT(2, T.rockN,  ru.uRockN);
        bindT(3, T.grass,  ru.uGrass);
        bindT(4, T.grassN, ru.uGrassN);
      }
      if (RP.u3) {
        vfMxU3Setzen(gl, RP, auge, 5, !!RP.hasSch);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, ru);
        if (ru.uSunDir) gl.uniform3f(ru.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (ru.aug && auge) gl.uniform3f(ru.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (gl2) {
        vfGl2VaoHolen(gl, M.rockVaoOwner, vfGl2ProgId(RP.p), () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, M.rockVbo);
          gl.enableVertexAttribArray(RP.ap); gl.vertexAttribPointer(RP.ap, 3, gl.FLOAT, false, 36, 0);
          gl.enableVertexAttribArray(RP.an); gl.vertexAttribPointer(RP.an, 3, gl.FLOAT, false, 36, 12);
          if (RP.aa >= 0) { gl.enableVertexAttribArray(RP.aa); gl.vertexAttribPointer(RP.aa, 3, gl.FLOAT, false, 36, 24); }
        });
        gl.drawArrays(gl.TRIANGLES, 0, M.rockCount);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, M.rockVbo);
        gl.enableVertexAttribArray(RP.ap); gl.enableVertexAttribArray(RP.an);
        if (RP.aa >= 0) gl.enableVertexAttribArray(RP.aa);
        gl.vertexAttribPointer(RP.ap, 3, gl.FLOAT, false, 36, 0);
        gl.vertexAttribPointer(RP.an, 3, gl.FLOAT, false, 36, 12);
        if (RP.aa >= 0) gl.vertexAttribPointer(RP.aa, 3, gl.FLOAT, false, 36, 24);
        gl.drawArrays(gl.TRIANGLES, 0, M.rockCount);
        gl.disableVertexAttribArray(RP.ap); gl.disableVertexAttribArray(RP.an);
        if (RP.aa >= 0) gl.disableVertexAttribArray(RP.aa);
      }
      unbindUnits(5);
    }

    // -----------------------------------------------------------------------
    // 3. Alle gefasten AAA-3D-Props (1 Drawcall, glattes PBR + Direktional-Schatten!)
    // -----------------------------------------------------------------------
    if (M.propProg && M.propVbo && M.propCount > 0) {
      const PP = M.propProg, pu = PP.u;
      gl.useProgram(PP.p);
      for (let i = 0; i < 16; i++) PP.pv[i] = pv[i];
      if (pu.m) gl.uniformMatrix4fv(pu.m, false, PP.pv);
      if (PP.u3) {
        vfMxU3Setzen(gl, PP, auge, 2, !!PP.hasSch);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, pu);
        if (pu.uSunDir) gl.uniform3f(pu.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (pu.aug && auge) gl.uniform3f(pu.aug, auge[0], auge[1], auge[2]);
      }
      const cull = gl.isEnabled(gl.CULL_FACE);
      if (cull) gl.disable(gl.CULL_FACE);
      if (gl2) {
        vfGl2VaoHolen(gl, M, vfGl2ProgId(PP.p), () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, M.propVbo);
          gl.enableVertexAttribArray(PP.ap);  gl.vertexAttribPointer(PP.ap,  3, gl.FLOAT, false, 44, 0);
          gl.enableVertexAttribArray(PP.an);  gl.vertexAttribPointer(PP.an,  3, gl.FLOAT, false, 44, 12);
          gl.enableVertexAttribArray(PP.ac);  gl.vertexAttribPointer(PP.ac,  3, gl.FLOAT, false, 44, 24);
          if (PP.apm >= 0) { gl.enableVertexAttribArray(PP.apm); gl.vertexAttribPointer(PP.apm, 2, gl.FLOAT, false, 44, 36); }
        });
        gl.drawArrays(gl.TRIANGLES, 0, M.propCount);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, M.propVbo);
        gl.enableVertexAttribArray(PP.ap); gl.enableVertexAttribArray(PP.an); gl.enableVertexAttribArray(PP.ac);
        if (PP.apm >= 0) gl.enableVertexAttribArray(PP.apm);
        gl.vertexAttribPointer(PP.ap,  3, gl.FLOAT, false, 44, 0);
        gl.vertexAttribPointer(PP.an,  3, gl.FLOAT, false, 44, 12);
        gl.vertexAttribPointer(PP.ac,  3, gl.FLOAT, false, 44, 24);
        if (PP.apm >= 0) gl.vertexAttribPointer(PP.apm, 2, gl.FLOAT, false, 44, 36);
        gl.drawArrays(gl.TRIANGLES, 0, M.propCount);
        gl.disableVertexAttribArray(PP.ap); gl.disableVertexAttribArray(PP.an); gl.disableVertexAttribArray(PP.ac);
        if (PP.apm >= 0) gl.disableVertexAttribArray(PP.apm);
      }
      if (cull) gl.enable(gl.CULL_FACE);
      if (PP.u3) unbindUnits(2);
    }

    // -----------------------------------------------------------------------
    // 3b. UV-gemappte OmegaSim MX Banner, Gantry-Header, LED-Timing-Board & Distanztafeln (1 Drawcall!)
    // -----------------------------------------------------------------------
    if (M.bannerProg && M.bannerVbo && M.bannerCount > 0 && T && T.banner) {
      const BP = M.bannerProg, bu = BP.u;
      gl.useProgram(BP.p);
      for (let i = 0; i < 16; i++) BP.pv[i] = pv[i];
      if (bu.m) gl.uniformMatrix4fv(bu.m, false, BP.pv);
      bindT(0, T.banner, bu.uBanner);
      if (BP.u3) {
        vfMxU3Setzen(gl, BP, auge, 1, false);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, bu);
        if (bu.uSunDir) gl.uniform3f(bu.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
        if (bu.aug && auge) gl.uniform3f(bu.aug, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }
      const cullB = gl.isEnabled(gl.CULL_FACE);
      if (cullB) gl.disable(gl.CULL_FACE);
      if (gl2) {
        vfGl2VaoHolen(gl, M.bannerVaoOwner, vfGl2ProgId(BP.p), () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, M.bannerVbo);
          gl.enableVertexAttribArray(BP.ap);  gl.vertexAttribPointer(BP.ap,  3, gl.FLOAT, false, 40, 0);
          gl.enableVertexAttribArray(BP.an);  gl.vertexAttribPointer(BP.an,  3, gl.FLOAT, false, 40, 12);
          gl.enableVertexAttribArray(BP.auv); gl.vertexAttribPointer(BP.auv, 2, gl.FLOAT, false, 40, 24);
          if (BP.am >= 0) { gl.enableVertexAttribArray(BP.am); gl.vertexAttribPointer(BP.am, 2, gl.FLOAT, false, 40, 32); }
        });
        gl.drawArrays(gl.TRIANGLES, 0, M.bannerCount);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, M.bannerVbo);
        gl.enableVertexAttribArray(BP.ap); gl.enableVertexAttribArray(BP.an); gl.enableVertexAttribArray(BP.auv);
        if (BP.am >= 0) gl.enableVertexAttribArray(BP.am);
        gl.vertexAttribPointer(BP.ap,  3, gl.FLOAT, false, 40, 0);
        gl.vertexAttribPointer(BP.an,  3, gl.FLOAT, false, 40, 12);
        gl.vertexAttribPointer(BP.auv, 2, gl.FLOAT, false, 40, 24);
        if (BP.am >= 0) gl.vertexAttribPointer(BP.am, 2, gl.FLOAT, false, 40, 32);
        gl.drawArrays(gl.TRIANGLES, 0, M.bannerCount);
        gl.disableVertexAttribArray(BP.ap); gl.disableVertexAttribArray(BP.an); gl.disableVertexAttribArray(BP.auv);
        if (BP.am >= 0) gl.disableVertexAttribArray(BP.am);
      }
      if (cullB) gl.enable(gl.CULL_FACE);
      unbindUnits(1);
    }

    // -----------------------------------------------------------------------
    // 3c. Wind-flatterndes Kettenlinien-Kursband & Feather-Flag-Segel (1 Drawcall!)
    // -----------------------------------------------------------------------
    if (M.clothProg && M.clothVbo && M.clothCount > 0) {
      const CP = M.clothProg, cu = CP.u;
      gl.useProgram(CP.p);
      for (let i = 0; i < 16; i++) CP.pv[i] = pv[i];
      if (cu.m) gl.uniformMatrix4fv(cu.m, false, CP.pv);
      const tSekC = (typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((typeof performance !== 'undefined' ? performance.now() : 0) * 0.001) % 3600;
      if (cu.uZeitC) gl.uniform1f(cu.uZeitC, tSekC);
      const wStrC = (typeof VF_U3_EXT !== 'undefined' && VF_U3_EXT && typeof VF_U3_EXT.wind === 'number') ? VF_U3_EXT.wind : 1.0;
      if (cu.uWindC) gl.uniform1f(cu.uWindC, wStrC);
      if (CP.u3) {
        vfMxU3Setzen(gl, CP, auge, 1, false);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, cu);
        if (cu.uSunDir) gl.uniform3f(cu.uSunDir, sunDir[0], sunDir[1], sunDir[2]);
      }
      const cullC = gl.isEnabled(gl.CULL_FACE);
      if (cullC) gl.disable(gl.CULL_FACE);
      if (gl2) {
        vfGl2VaoHolen(gl, M.clothVaoOwner, vfGl2ProgId(CP.p), () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, M.clothVbo);
          gl.enableVertexAttribArray(CP.ap); gl.vertexAttribPointer(CP.ap, 3, gl.FLOAT, false, 44, 0);
          gl.enableVertexAttribArray(CP.an); gl.vertexAttribPointer(CP.an, 3, gl.FLOAT, false, 44, 12);
          gl.enableVertexAttribArray(CP.ac); gl.vertexAttribPointer(CP.ac, 3, gl.FLOAT, false, 44, 24);
          if (CP.aw >= 0) { gl.enableVertexAttribArray(CP.aw); gl.vertexAttribPointer(CP.aw, 2, gl.FLOAT, false, 44, 36); }
        });
        gl.drawArrays(gl.TRIANGLES, 0, M.clothCount);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, M.clothVbo);
        gl.enableVertexAttribArray(CP.ap); gl.enableVertexAttribArray(CP.an); gl.enableVertexAttribArray(CP.ac);
        if (CP.aw >= 0) gl.enableVertexAttribArray(CP.aw);
        gl.vertexAttribPointer(CP.ap, 3, gl.FLOAT, false, 44, 0);
        gl.vertexAttribPointer(CP.an, 3, gl.FLOAT, false, 44, 12);
        gl.vertexAttribPointer(CP.ac, 3, gl.FLOAT, false, 44, 24);
        if (CP.aw >= 0) gl.vertexAttribPointer(CP.aw, 2, gl.FLOAT, false, 44, 36);
        gl.drawArrays(gl.TRIANGLES, 0, M.clothCount);
        gl.disableVertexAttribArray(CP.ap); gl.disableVertexAttribArray(CP.an); gl.disableVertexAttribArray(CP.ac);
        if (CP.aw >= 0) gl.disableVertexAttribArray(CP.aw);
      }
      if (cullC) gl.enable(gl.CULL_FACE);
      if (CP.u3) unbindUnits(1);
    }

    // -----------------------------------------------------------------------
    // 4. 3D Alpha-Tested Wind-Wildgras-Bueschel (8x8 Frustum- + 120-m-Distanz-Culling!)
    // -----------------------------------------------------------------------
    if (M.grassProg && M.grassIbo && M.grassChunks && M.grassChunks.length > 0 && T && T.tuft && !VF.umwPass && !VF.spiegelPass) {
      const GP = M.grassProg, gu = GP.u;
      const ax = auge ? auge[0] : 0, az = auge ? auge[2] : 0;
      const maxDistW = (M.u3S === 1 ? 82 : 118) * VF_MX_MASSSTAB;
      const fadeStartW = maxDistW * 0.66;
      const maxDist2 = (maxDistW + 8) * (maxDistW + 8);
      gl.useProgram(GP.p);
      for (let i = 0; i < 16; i++) GP.pv[i] = pv[i];
      if (gu.m) gl.uniformMatrix4fv(gu.m, false, GP.pv);
      const tSek = (typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((typeof performance !== 'undefined' ? performance.now() : 0) * 0.001) % 3600;
      if (gu.uZeitV) gl.uniform1f(gu.uZeitV, tSek);
      const wStr = (typeof VF_U3_EXT !== 'undefined' && VF_U3_EXT && typeof VF_U3_EXT.wind === 'number') ? VF_U3_EXT.wind : 1.0;
      if (gu.uWindV) gl.uniform1f(gu.uWindV, wStr);
      if (gu.uFade) gl.uniform2f(gu.uFade, fadeStartW, maxDistW);
      bindT(0, T.tuft, gu.uTuft);
      if (GP.u3) {
        vfMxU3Setzen(gl, GP, auge, 1, false);
      } else {
        if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, gu);
        if (gu.auge && auge) gl.uniform3f(gu.auge, auge[0], auge[1], auge[2]);
        gl.activeTexture(gl.TEXTURE0);
      }
      const cullG = gl.isEnabled(gl.CULL_FACE);
      if (cullG) gl.disable(gl.CULL_FACE);
      const pidG = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(GP.p) : 0;
      if (!gl2) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.grassIbo);
        gl.enableVertexAttribArray(GP.ap);
        gl.enableVertexAttribArray(GP.auv);
        gl.enableVertexAttribArray(GP.ameta);
      }
      for (let i = 0; i < M.grassChunks.length; i++) {
        const ch = M.grassChunks[i];
        const b = ch.box;
        const dx = ax < b[0] ? b[0] - ax : (ax > b[3] ? ax - b[3] : 0);
        const dz = az < b[2] ? b[2] - az : (az > b[5] ? az - b[5] : 0);
        if (dx * dx + dz * dz > maxDist2) continue;
        if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, b)) continue;
        if (gl2) {
          vfGl2VaoHolen(gl, ch, pidG, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.grassIbo);
            gl.enableVertexAttribArray(GP.ap);    gl.vertexAttribPointer(GP.ap,    3, gl.FLOAT, false, 36, 0);
            gl.enableVertexAttribArray(GP.auv);   gl.vertexAttribPointer(GP.auv,   2, gl.FLOAT, false, 36, 12);
            gl.enableVertexAttribArray(GP.ameta); gl.vertexAttribPointer(GP.ameta, 4, gl.FLOAT, false, 36, 20);
          });
          gl.drawElements(gl.TRIANGLES, ch.idxCount, gl.UNSIGNED_SHORT, 0);
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
          gl.vertexAttribPointer(GP.ap,    3, gl.FLOAT, false, 36, 0);
          gl.vertexAttribPointer(GP.auv,   2, gl.FLOAT, false, 36, 12);
          gl.vertexAttribPointer(GP.ameta, 4, gl.FLOAT, false, 36, 20);
          gl.drawElements(gl.TRIANGLES, ch.idxCount, gl.UNSIGNED_SHORT, 0);
        }
      }
      if (gl2) vfGl2VaoEnde(gl);
      else {
        gl.disableVertexAttribArray(GP.ap);
        gl.disableVertexAttribArray(GP.auv);
        gl.disableVertexAttribArray(GP.ameta);
      }
      if (cullG) gl.enable(gl.CULL_FACE);
      unbindUnits(1);
    }
  }

  // ---- Schatten-Durchgang fuer MX Compound Props, Moosfelsen & Banner in VF.schatte (Hook fuer 60d-virtuell.js!) ----
  function vfMxSchattenMalen(gl, lpv) {
    if (!gl || typeof VF === 'undefined' || !VF || !VF.mx || !VF.schatteProg) return;
    const M = VF.mx, SP = VF.schatteProg;
    const mat = lpv || VF.schM;
    if (!mat || !SP.p || SP.ap < 0) return;
    if (typeof vfGl2VaoEnde === 'function') vfGl2VaoEnde(gl);
    gl.useProgram(SP.p);
    if (SP.f16 && SP.f16.length >= 16) {
      for (let i = 0; i < 16; i++) SP.f16[i] = mat[i];
      gl.uniformMatrix4fv(SP.m, false, SP.f16);
    } else {
      gl.uniformMatrix4fv(SP.m, false, mat);
    }
    if (VF.schatte && VF.schatte.belegt) VF.schatte.belegt.voll = true;
    const cull = gl.isEnabled(gl.CULL_FACE);
    if (cull) gl.disable(gl.CULL_FACE);
    gl.enableVertexAttribArray(SP.ap);
    if (M.propVbo && M.propCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, M.propVbo);
      gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 44, 0);
      gl.drawArrays(gl.TRIANGLES, 0, M.propCount);
    }
    if (M.rockVbo && M.rockCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, M.rockVbo);
      gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 36, 0);
      gl.drawArrays(gl.TRIANGLES, 0, M.rockCount);
    }
    if (M.bannerVbo && M.bannerCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, M.bannerVbo);
      gl.vertexAttribPointer(SP.ap, 3, gl.FLOAT, false, 40, 0);
      gl.drawArrays(gl.TRIANGLES, 0, M.bannerCount);
    }
    gl.disableVertexAttribArray(SP.ap);
    if (cull) gl.enable(gl.CULL_FACE);
  }

  function vfMxCompoundWeg(gl) {
    if (typeof VF === 'undefined' || !VF || !VF.mx) return;
    const M = VF.mx, ctx = gl || M.gl;
    if (ctx && !(ctx.isContextLost && ctx.isContextLost())) {
      try {
        if (M.chunks) {
          for (let i = 0; i < M.chunks.length; i++) {
            if (typeof vfGl2VaoWeg === 'function') vfGl2VaoWeg(ctx, M.chunks[i]);
            if (M.chunks[i].vbo) ctx.deleteBuffer(M.chunks[i].vbo);
            if (M.chunks[i].ibo) ctx.deleteBuffer(M.chunks[i].ibo);
          }
        }
        if (M.grassChunks) {
          for (let i = 0; i < M.grassChunks.length; i++) {
            if (typeof vfGl2VaoWeg === 'function') vfGl2VaoWeg(ctx, M.grassChunks[i]);
            if (M.grassChunks[i].vbo) ctx.deleteBuffer(M.grassChunks[i].vbo);
          }
        }
        if (typeof vfGl2VaoWeg === 'function') {
          vfGl2VaoWeg(ctx, M);
          if (M.rockVaoOwner) vfGl2VaoWeg(ctx, M.rockVaoOwner);
          if (M.bannerVaoOwner) vfGl2VaoWeg(ctx, M.bannerVaoOwner);
          if (M.clothVaoOwner) vfGl2VaoWeg(ctx, M.clothVaoOwner);
        }
        if (M.sharedIbo) ctx.deleteBuffer(M.sharedIbo);
        if (M.grassIbo) ctx.deleteBuffer(M.grassIbo);
        if (M.propVbo) ctx.deleteBuffer(M.propVbo);
        if (M.bannerVbo) ctx.deleteBuffer(M.bannerVbo);
        if (M.clothVbo) ctx.deleteBuffer(M.clothVbo);
        if (M.rockVbo) ctx.deleteBuffer(M.rockVbo);
        if (M.tex) {
          ['loam', 'loamN', 'grass', 'grassN', 'rock', 'rockN', 'sand', 'sandN', 'ramp', 'rampN', 'tuft', 'banner'].forEach((k) => {
            if (M.tex[k]) ctx.deleteTexture(M.tex[k]);
          });
        }
        if (M.prog && M.prog.p) ctx.deleteProgram(M.prog.p);
        if (M.propProg && M.propProg.p) ctx.deleteProgram(M.propProg.p);
        if (M.bannerProg && M.bannerProg.p) ctx.deleteProgram(M.bannerProg.p);
        if (M.clothProg && M.clothProg.p) ctx.deleteProgram(M.clothProg.p);
        if (M.rockProg && M.rockProg.p) ctx.deleteProgram(M.rockProg.p);
        if (M.grassProg && M.grassProg.p) ctx.deleteProgram(M.grassProg.p);
      } catch (e) { /* Kontext evtl. verloren */ }
    }
    VF.mx = null;
  }

  // Kompatibilitaets-Alias fuer vfMxCompoundWeg
  function vfMxCompoundFrei(gl) {
    vfMxCompoundWeg(gl);
  }

  // Vorschau-SVG fuer Streckenauswahl-Kachel (ohne IDs, zeigt Kalifornien-Canyon & alle 4 Zonen!)
  function vfMxVorschauSvg() {
    const D = vfMxTerrainDatenBauen();
    const pts = D.spline.pts;
    const sx = (mx) => (80 + mx * 0.21).toFixed(1);
    const sy = (mz) => (45 + mz * 0.125).toFixed(1);
    let path = '';
    for (let i = 0; i < pts.length; i += 12) {
      path += (i === 0 ? 'M' : 'L') + sx(pts[i].x) + ',' + sy(pts[i].z) + ' ';
    }
    path += 'Z';
    return '<svg class="tp-karte vf-mx-karte" viewBox="0 0 160 90" aria-hidden="true" focusable="false">'
      + '<rect x="0" y="0" width="160" height="90" rx="6" fill="#4c4a2b"/>'
      + '<rect x="2" y="2" width="156" height="86" rx="5" fill="none" stroke="#8a5a3a" stroke-width="3" opacity="0.55"/>'
      + '<ellipse cx="78" cy="70" rx="39" ry="12" fill="#d4b375" opacity="0.74"/>'
      + '<ellipse cx="71" cy="70" rx="7" ry="4.5" fill="#b89352" opacity="0.75"/>'
      + '<ellipse cx="90" cy="69" rx="7" ry="4.5" fill="#b89352" opacity="0.75"/>'
      + '<rect x="96" y="19" width="43" height="47" rx="5" fill="#7a4c2d" opacity="0.76"/>'
      + '<rect x="83" y="40" width="10" height="10" rx="1.5" fill="#a89e8c" opacity="0.72"/>'
      + '<line x1="92" y1="45" x2="99" y2="45" stroke="#c8834d" stroke-width="2.5"/>'
      + '<line x1="104" y1="62" x2="98" y2="69" stroke="#d4b375" stroke-width="2.5"/>'
      + '<path d="' + path + '" fill="none" stroke="#5e361c" stroke-width="5.0" stroke-linejoin="round"/>'
      + '<path d="' + path + '" fill="none" stroke="#c8834d" stroke-width="2.0" stroke-linejoin="round"/>'
      + '<rect x="101" y="30" width="4" height="8" rx="1" fill="#f97316"/>'
      + '<rect x="111" y="29" width="4.5" height="9" rx="1" fill="#f97316"/>'
      + '<rect x="122" y="28" width="5" height="10" rx="1" fill="#f97316"/>'
      + '<line x1="76" y1="41" x2="84" y2="41" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="2 1.5"/>'
      + '</svg>';
  }
