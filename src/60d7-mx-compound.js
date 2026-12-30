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

  const VF_MX_FLAG_TRACK = 1;
  const VF_MX_FLAG_WHOOP = 2;
  const VF_MX_FLAG_LIP   = 4;
  const VF_MX_FLAG_BERM  = 8;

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

  // Zone C: 3 gestufte FMX-Stahl-Truss-Rampen (18 m / 25 m / 35 m Gaps, 38°-44°) + breite verzeihende Landehuegel
  const VF_MX_FMX_RAMPS = [
    { name: 'fmx18', x: 106, z0: -104, len: 10.8, w: 5.4, h: 3.25, angDeg: 38, gap: 18, landW: 19, landH: 3.60, landLen: 26 },
    { name: 'fmx25', x: 152, z0: -112, len: 12.5, w: 5.8, h: 4.30, angDeg: 41, gap: 25, landW: 22, landH: 4.70, landLen: 30 },
    { name: 'fmx35', x: 202, z0: -122, len: 14.5, w: 6.4, h: 5.55, angDeg: 44, gap: 35, landW: 26, landH: 5.95, landLen: 34 },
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

  // Geschlossene Catmull-Rom-Mittellinie der MX-Strecke (~1,44 km, 520 Stuetzpunkte)
  function vfMxSplineBauen() {
    const C = VF_MX_CTRL, nC = C.length, sub = 26;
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
          isWhoop: false, isLip: false,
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

    // Kruemmung berechnen -> automatische 28°-42° Anlieger-Berms an der Kurvenaussenseite!
    for (let i = 0; i < N; i++) {
      const a = raw[(i - 3 + N) % N], b = raw[(i + 3) % N];
      const ds = Math.max(2, Math.hypot(b.x - a.x, b.z - a.z));
      const cross = a.tx * b.tz - a.tz * b.tx;
      raw[i].curv = cross / ds;
    }
    const sm = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let d = -5; d <= 5; d++) acc += raw[(i + d + N) % N].curv;
      sm[i] = acc / 11;
    }

    // Sprung- & Berm-Feature-Liste exakt auf die Geraden der 1,31 km Pro-National-Runde ausgerichtet!
    const lipRanges = [
      [26, 35], [90, 101], [248, 256], [274, 282], [306, 316],
      [672, 681], [762, 770], [974, 988], [1084, 1096], [1126, 1135], [1192, 1202],
    ];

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
        p.bankDeg = (p.sx ? 41.5 : 35.5) * bankF;
      }

      let h = 0;
      // 1. Finish-Line Tabletop (18 m, sauber vor/unter dem Ziel-Gantry s ~ 26..57 m)
      h += vfMxTabletop(s, 26, 8.2, 10.5, 11.8, 3.15);
      // 2. 24 m Holeshot Big Tabletop #1 (Mitte Holeshot-Gerade s ~ 90..130 m)
      h += vfMxTabletop(s, 90, 9.8, 14.0, 15.5, 4.15);
      // 3. Pro Double / Step-Triple Rhythm Lane auf der langen Nordgeraden (s ~ 248..364 m)
      h += vfMxKicker(s, 248, 6.8, 5.6, 2.60);
      h += vfMxKicker(s, 272, 6.0, 7.6, 2.40);   // 16 m Double Landing / Roller
      h += vfMxKicker(s, 304, 8.4, 6.4, 3.40);   // Big Step-Triple Launch
      h += vfMxKicker(s, 336, 7.2, 12.0, 3.10);  // 26 m breite verzeihende Triple-Landung!
      // 4. 12-Wellen-Pro-Whoops exakt auf der geraden West-Sektion (s ~ 490..560 m -> 70 m lang!)
      if (s >= 490 && s <= 560) {
        const uw = (s - 490) / 70;
        const env = vfMxSmooth(uw * 10) * vfMxSmooth((1 - uw) * 10);
        h += env * 0.78 * (0.5 - 0.5 * Math.cos(uw * 12 * Math.PI * 2));
        p.isWhoop = true;
      }
      // 5. SX-Infield: 18 m SX Tabletop (Gerade CP9->CP10, s ~ 672..706 m)
      h += vfMxTabletop(s, 672, 7.8, 10.5, 11.5, 3.35);
      // 6. SX Camelback Double (Gerade CP10->CP12, s ~ 760..816 m)
      h += vfMxKicker(s, 760, 6.8, 5.8, 2.80);
      h += vfMxKicker(s, 788, 6.2, 9.0, 2.65);
      // 7. SX Dragonback / Roller Rhythm (Gerade CP12->CP14, s ~ 874..928 m)
      if (s >= 874 && s <= 928) {
        const ud = (s - 874) / 54;
        const env = vfMxSmooth(ud * 7) * vfMxSmooth((1 - ud) * 7);
        h += env * (1.45 * ud + 0.48 * Math.sin(ud * 5 * Math.PI * 2));
        p.isWhoop = true;
      }
      // 8. 35 m Mega Sky-Tabletop #2 (Sued-Ausfahrt CP14->CP15, s ~ 972..1026 m -> Legends Signature Whip!)
      h += vfMxTabletop(s, 972, 12.5, 19.0, 18.0, 5.35);
      // 9. Natural Mesa Plateau (+5,6 m!): Step-Up (s~1084) -> Mesa Sky-Tabletop (s~1124) -> Step-Down-Drop (s~1196)!
      if (s >= 1080 && s <= 1254) {
        const upM = vfMxSmooth((s - 1086) / 22);
        const dnM = 1 - vfMxSmooth((s - 1200) / 38);
        const mesa = 5.6 * upM * dnM;
        const lipUp = vfMxKicker(s, 1082, 9.4, 6.2, 1.65);
        const skyTab = vfMxTabletop(s, 1124, 8.0, 11.0, 12.0, 2.65);
        const lipDn = vfMxKicker(s, 1188, 7.6, 8.8, 1.15);
        h += mesa + lipUp + skyTab + lipDn;
      }
      p.hBase = h;

      for (let li = 0; li < lipRanges.length; li++) {
        if (s >= lipRanges[li][0] && s <= lipRanges[li][1]) { p.isLip = true; break; }
      }
    }

    return { pts: raw, totalS };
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
      const mz = -halfM + iz * stepM, mz2 = mz * mz, rowOff = iz * G;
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
        const valleyH = (nLo - 0.5) * 1.35 + (nMid - 0.5) * 0.35;
        if (r2 <= rLim2) {
          heightM[rowOff + ix] = valleyH;
        } else {
          const g00 = ridgeNoise[nRow0 + nx0], g01 = ridgeNoise[nRow1 + nx0];
          const nRd = (g00 + (ridgeNoise[nRow0 + nx1] - g00) * nfx) * omfz + (g01 + (ridgeNoise[nRow1 + nx1] - g01) * nfx) * nfz;
          const r = Math.sqrt(r2);
          // Asymmetrisches Western-USA Canyon-/Butte-Panorama mit markanten Tafelbergen UND offenen Himmelspaessen!
          const ang = Math.atan2(mz, mx);
          const dirBoost = 1.0 + 0.24 * Math.max(0, -Math.sin(ang)) + 0.16 * Math.max(0, -Math.cos(ang));
          const passWave = Math.max(0.24, 0.56 + 0.36 * Math.sin(ang * 3.0 + 0.55) + 0.24 * Math.cos(ang * 5.0 - 0.95) + 0.15 * Math.sin(ang * 7.0 + 2.1));
          let rimT = (r - rInner) * invRim;
          rimT = rimT >= 1 ? 1 : rimT * rimT * (3 - 2 * rimT);
          const rawRim = rimT * (22.0 + 24.0 * nLo + 11.0 * nRd) * dirBoost * passWave;
          // Gestufte Sandstein-Terrassen erzeugen echte 40°-65° Klippenwaende & offene Canyon-Scharten!
          const terraced = vfMxTerrace(rawRim, 9.0);
          const canyonH = terraced * 0.68 + rawRim * 0.32 + (nMid - 0.5) * 3.4 * rimT;
          heightM[rowOff + ix] = valleyH * (1 - rimT * 0.65) + canyonH;
        }
      }
    }
  }

  function vfMxPassDuenen(G, stepM, halfM, heightM, matArr, wSandArr) {
    const ix0 = Math.max(0, Math.floor((-126 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((114 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((120 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((270 + halfM) / stepM));
    const rMax2 = 288 * 288;
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, mz2 = mz * mz, rowOff = iz * G;
      let a = (mz - 120) * (1 / 22); a = a <= 0 ? 0 : (a >= 1 ? 1 : a * a * (3 - 2 * a));
      let b = (270 - mz) * (1 / 24); b = b <= 0 ? 0 : (b >= 1 ? 1 : b * b * (3 - 2 * b));
      const mzA = a * b;
      if (mzA <= 0.005) continue;
      const dz1 = mz - 196, dz12 = dz1 * dz1;
      const dz2 = mz - 190, dz22 = dz2 * dz2;
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        if (mx * mx + mz2 >= rMax2) continue;
        let ax = (mx + 126) * (1 / 22); ax = ax <= 0 ? 0 : (ax >= 1 ? 1 : ax * ax * (3 - 2 * ax));
        let bx = (114 - mx) * (1 / 22); bx = bx <= 0 ? 0 : (bx >= 1 ? 1 : bx * bx * (3 - 2 * bx));
        const dMask = ax * bx * mzA;
        if (dMask <= 0.01) continue;
        // Scharfe aeolische Duenenkaemme + weitlaeufige Freeride-Bowls mit sanften Sprunglippen
        const w1 = Math.sin(mx * 0.052 + mz * 0.030) * 4.2 + Math.cos(mz * 0.068 - mx * 0.024) * 2.9;
        const crest = 1.0 - Math.abs(Math.sin(mx * 0.044 - mz * 0.038));
        const sharpDune = crest * crest * 3.1;
        let bowlH = 0;
        const d12 = (mx + 42) * (mx + 42) + dz12;
        if (d12 < 1681) {
          const b1 = Math.sqrt(d12), u = b1 * (1 / 37);
          if (u < 0.72) bowlH -= 2.8 * (1 - (u / 0.72) * (u / 0.72));
          else {
            let s1 = (u - 0.72) / 0.28; s1 = s1 >= 1 ? 1 : s1 * s1 * (3 - 2 * s1);
            let s2 = (b1 - 35) / 6; s2 = s2 <= 0 ? 0 : (s2 >= 1 ? 1 : s2 * s2 * (3 - 2 * s2));
            bowlH += 7.4 * s1 * (1 - s2);
          }
        }
        const d22 = (mx - 46) * (mx - 46) + dz22;
        if (d22 < 1681) {
          const b2 = Math.sqrt(d22), u = b2 * (1 / 37);
          if (u < 0.72) bowlH -= 2.8 * (1 - (u / 0.72) * (u / 0.72));
          else {
            let s1 = (u - 0.72) / 0.28; s1 = s1 >= 1 ? 1 : s1 * s1 * (3 - 2 * s1);
            let s2 = (b2 - 35) / 6; s2 = s2 <= 0 ? 0 : (s2 >= 1 ? 1 : s2 * s2 * (3 - 2 * s2));
            bowlH += 7.4 * s1 * (1 - s2);
          }
        }
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - dMask) + (2.6 + w1 + sharpDune + bowlH) * dMask;
        const sw = Math.round(vfMxClamp((dMask - 0.08) / 0.55, 0, 1) * 255);
        if (sw > wSandArr[idx]) wSandArr[idx] = sw;
        if (dMask > 0.35) matArr[idx] = 2;
      }
    }
  }

  function vfMxPassHillclimb(G, stepM, halfM, heightM, matArr, rutArr, wLoamArr, wSandArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr) {
    const ix0 = Math.max(0, Math.floor((-226 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((-122 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((138 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((278 + halfM) / stepM));
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const hcZ = vfMxSmooth((mz - 138) / 14) * vfMxSmooth((278 - mz) / 18);
      if (hcZ <= 0.005) continue;
      const climbU = vfMxClamp((mz - 148) / 64, 0, 1);
      const descentU = vfMxClamp((mz - 224) / 38, 0, 1);
      const ridgeProfile = climbU < 1
        ? (36.0 * climbU * (0.94 + 0.06 * Math.sin(climbU * Math.PI * 5)))
        : (36.0 * (1 - vfMxSmooth(descentU) * 0.44));
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        const hcM = vfMxSmooth((mx + 226) / 22) * vfMxSmooth((-122 - mx) / 22) * hcZ;
        if (hcM <= 0.01) continue;
        const dxC = mx + 174;
        const absDx = Math.abs(dxC);
        // Canyon-Flanken links & rechts ragen leicht steiler als Sandstein-Waende empor
        const wallBoost = absDx > 14 ? vfMxSmooth((absDx - 14) / 14) * 5.2 * (1 - Math.max(0, (absDx - 34) / 16)) : 0;
        const rutCh = absDx < 9 ? (-0.28 * Math.cos(dxC * 1.25)) : 0;
        const idx = rowOff + ix;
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
        }
      }
    }
  }

  function vfMxPassFmxArena(G, stepM, halfM, heightM, matArr, rutArr, wDirtArr, wLoamArr, wRampArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr) {
    const invS = 1 / stepM;
    const arenaBase = 0.25;
    // 1. Arena-Boden eben glaetten (fester MX-Lehm-Anlauf)
    const ax0 = Math.max(0, Math.floor((74 + halfM) * invS)), ax1 = Math.min(G - 1, Math.ceil((254 + halfM) * invS));
    const az0 = Math.max(0, Math.floor((-174 + halfM) * invS)), az1 = Math.min(G - 1, Math.ceil((162 + halfM) * invS));
    for (let iz = az0; iz <= az1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      let fz = (mz + 174) * (1 / 14); fz = fz <= 0 ? 0 : (fz >= 1 ? 1 : fz * fz * (3 - 2 * fz));
      let fz2 = (162 - mz) * (1 / 14); fz2 = fz2 <= 0 ? 0 : (fz2 >= 1 ? 1 : fz2 * fz2 * (3 - 2 * fz2));
      const mzA = fz * fz2;
      if (mzA <= 0.005) continue;
      for (let ix = ax0; ix <= ax1; ix++) {
        const mx = -halfM + ix * stepM;
        let fx = (mx - 74) * (1 / 12); fx = fx <= 0 ? 0 : (fx >= 1 ? 1 : fx * fx * (3 - 2 * fx));
        let fx2 = (254 - mx) * (1 / 14); fx2 = fx2 <= 0 ? 0 : (fx2 >= 1 ? 1 : fx2 * fx2 * (3 - 2 * fx2));
        const m = fx * fx2 * mzA;
        if (m <= 0.01) continue;
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - m) + arenaBase * m;
        const dw = Math.round(vfMxClamp((m - 0.12) / 0.55, 0, 1) * 235);
        if (dw > wDirtArr[idx]) wDirtArr[idx] = dw;
        if (m > 0.45) matArr[idx] = 1;
      }
    }
    // 2. 3 gestufte FMX-Stahl-Rampen (18 m / 25 m / 35 m) + riesige verzeihende Dirt-Landehuegel!
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const hw = R.w * 0.5;
      const rx0 = Math.max(0, Math.floor((R.x - hw - 1.5 + halfM) * invS)), rx1 = Math.min(G - 1, Math.ceil((R.x + hw + 1.5 + halfM) * invS));
      const rz0 = Math.max(0, Math.floor((R.z0 - 1.2 + halfM) * invS)), rz1 = Math.min(G - 1, Math.ceil((R.z0 + R.len + 1.2 + halfM) * invS));
      for (let iz = rz0; iz <= rz1; iz++) {
        const mz = -halfM + iz * stepM, dzR = mz - R.z0, rowOff = iz * G;
        const u = vfMxClamp(dzR / R.len, 0, 1);
        const rampH = dzR <= R.len ? (R.h * Math.pow(u, 1.58)) : (R.h * Math.max(0, 1 - (dzR - R.len) / 1.2));
        const rutV = (u * 255) | 0;
        for (let ix = rx0; ix <= rx1; ix++) {
          const dxR = Math.abs(-halfM + ix * stepM - R.x);
          const latM = 1 - vfMxSmooth((dxR - hw) / 1.35);
          if (latM <= 0.01) continue;
          const idx = rowOff + ix, rh = arenaBase + rampH * latM;
          if (rh > heightM[idx]) heightM[idx] = rh;
          if (dxR <= hw + 0.25 && dzR >= -0.2 && dzR <= R.len + 0.2) {
            matArr[idx] = 4;
            rutArr[idx] = rutV;
            wRampArr[idx] = Math.round(vfMxClamp(latM * 1.15, 0, 1) * 255);
            rutDirXArr[idx] = 0;
            rutDirZArr[idx] = 127;
            flagArr[idx] |= VF_MX_FLAG_TRACK;
            if (u > 0.45) flagArr[idx] |= VF_MX_FLAG_LIP;
          }
        }
      }
      const zLand0 = R.z0 + R.len + R.gap, halfLW = R.landW * 0.5;
      const lx0 = Math.max(0, Math.floor((R.x - halfLW - 6 + halfM) * invS)), lx1 = Math.min(G - 1, Math.ceil((R.x + halfLW + 6 + halfM) * invS));
      const lz0 = Math.max(0, Math.floor((zLand0 - 7 + halfM) * invS)), lz1 = Math.min(G - 1, Math.ceil((zLand0 + R.landLen + 6 + halfM) * invS));
      for (let iz = lz0; iz <= lz1; iz++) {
        const dzL = -halfM + iz * stepM - zLand0, rowOff = iz * G;
        let profL = 0;
        if (dzL < 0) profL = vfMxSmooth((dzL + 7.0) / 7.0);
        else if (dzL < 3.8) profL = 1.0;
        else profL = 0.5 + 0.5 * Math.cos(Math.PI * Math.pow(Math.min(1, (dzL - 3.8) / (R.landLen - 3.8)), 0.88));
        if (profL <= 0.005) continue;
        for (let ix = lx0; ix <= lx1; ix++) {
          const latL = 1 - vfMxSmooth((Math.abs(-halfM + ix * stepM - R.x) - halfLW) / 5.5);
          if (latL <= 0.01) continue;
          const idx = rowOff + ix, lH = arenaBase + R.landH * profL * latL;
          if (lH > heightM[idx]) {
            heightM[idx] = lH;
            if (latL > 0.30 && profL > 0.10) {
              matArr[idx] = 3;
              const lw = Math.round(vfMxClamp(latL * profL * 1.6, 0, 1) * 240);
              if (lw > wLoamArr[idx]) wLoamArr[idx] = lw;
              rutArr[idx] = (profL * 165) | 0;
              flagArr[idx] |= VF_MX_FLAG_TRACK;
            }
          }
        }
      }
    }
    // 3. FMX Hip-Jump
    const hx0 = Math.max(0, Math.floor((96 + halfM) * invS)), hx1 = Math.min(G - 1, Math.ceil((146 + halfM) * invS));
    const hz0 = Math.max(0, Math.floor((14 + halfM) * invS)), hz1 = Math.min(G - 1, Math.ceil((66 + halfM) * invS));
    for (let iz = hz0; iz <= hz1; iz++) {
      const hdz = -halfM + iz * stepM - 36, rowOff = iz * G;
      for (let ix = hx0; ix <= hx1; ix++) {
        const hdx = -halfM + ix * stepM - 118;
        const hAlong = hdx * 0.7071 + hdz * 0.7071, hCross = -hdx * 0.7071 + hdz * 0.7071;
        const idx = rowOff + ix;
        if (hAlong > -12 && hAlong < 0 && Math.abs(hCross) < 5.5) {
          const u = (hAlong + 12) / 12, lat = 1 - vfMxSmooth((Math.abs(hCross) - 3.2) / 2.3);
          const hh = arenaBase + 3.55 * u * Math.sqrt(u) * lat;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (lat > 0.45) {
            matArr[idx] = 4;
            wRampArr[idx] = Math.round(lat * 255);
            flagArr[idx] |= (VF_MX_FLAG_TRACK | (u > 0.5 ? VF_MX_FLAG_LIP : 0));
          }
        } else if (hAlong >= 2 && hAlong < 20 && hCross > -11 && hCross < 15) {
          const uA = 1 - Math.abs(hAlong - 10.0) / 9.2, uC = vfMxSmooth((hCross + 6) / 15);
          const hipH = 4.0 * Math.max(0, uA) * (1 - uC * 0.85);
          if (hipH > 0.2) {
            const hh = arenaBase + hipH;
            if (hh > heightM[idx]) heightM[idx] = hh;
            matArr[idx] = 3;
            wLoamArr[idx] = Math.max(wLoamArr[idx], 220);
          }
        }
      }
    }
    // 4. Natuerliche Quarterpipe-Wand
    const qx0 = Math.max(0, Math.floor((208 + halfM) * invS)), qx1 = Math.min(G - 1, Math.ceil((246 + halfM) * invS));
    const qz0 = Math.max(0, Math.floor((40 + halfM) * invS)), qz1 = Math.min(G - 1, Math.ceil((116 + halfM) * invS));
    for (let iz = qz0; iz <= qz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const qpZ = vfMxSmooth((mz - 40) / 12) * vfMxSmooth((116 - mz) / 12);
      if (qpZ <= 0.01) continue;
      for (let ix = qx0; ix <= qx1; ix++) {
        const mx = -halfM + ix * stepM;
        const uQ = vfMxClamp((mx - 208) / 17, 0, 1);
        const backQ = 1 - vfMxSmooth((mx - 226) / 18);
        const qpH = 8.2 * uQ * uQ * backQ * qpZ;
        if (qpH > 0.1) {
          const idx = rowOff + ix, hh = arenaBase + qpH;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (qpZ > 0.35 && mx < 229) {
            matArr[idx] = 1;
            rutArr[idx] = (uQ * 210) | 0;
            wDirtArr[idx] = Math.max(wDirtArr[idx], Math.round(qpZ * 245));
            if (uQ > 0.65) flagArr[idx] |= VF_MX_FLAG_LIP;
          }
        }
      }
    }
    // 5. Canyon Step-Up
    const cx0 = Math.max(0, Math.floor((138 + halfM) * invS)), cx1 = Math.min(G - 1, Math.ceil((182 + halfM) * invS));
    const cz0 = Math.max(0, Math.floor((58 + halfM) * invS)), cz1 = Math.min(G - 1, Math.ceil((152 + halfM) * invS));
    for (let iz = cz0; iz <= cz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      for (let ix = cx0; ix <= cx1; ix++) {
        const mx = -halfM + ix * stepM;
        const cLat = vfMxSmooth((mx - 138) / 10) * vfMxSmooth((182 - mx) / 10);
        if (cLat <= 0.01) continue;
        const idx = rowOff + ix;
        if (mz <= 78) {
          const uk = vfMxClamp((mz - 60) / 13, 0, 1);
          const kH = mz <= 73 ? (3.8 * uk * Math.sqrt(uk)) : (3.8 * Math.max(0, 1 - (mz - 73) / 5));
          const hh = arenaBase + kH * cLat;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (cLat > 0.45 && mz >= 60 && mz <= 73) {
            matArr[idx] = 4;
            wRampArr[idx] = Math.round(cLat * 255);
            flagArr[idx] |= (VF_MX_FLAG_TRACK | (uk > 0.5 ? VF_MX_FLAG_LIP : 0));
          }
        } else if (mz < 102) {
          heightM[idx] -= 2.6 * Math.sin(((mz - 78) / 24) * Math.PI) * cLat;
        } else {
          const pH = 6.8 * vfMxSmooth((mz - 102) / 10) * (1 - vfMxSmooth((mz - 136) / 16)) * cLat;
          const hh = arenaBase + pH;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (cLat > 0.35) {
            matArr[idx] = 3;
            wLoamArr[idx] = Math.max(wLoamArr[idx], Math.round(cLat * 235));
          }
        }
      }
    }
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
      const em = 1 - vfMxSmooth((Math.sqrt(d2) - 2.1) / 1.5);
      heightM[idx] -= em * 0.24;
      if (em > 0.25 && matArr[idx] === 0) {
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
      }
    }
  }

  function vfMxPassMxTrack(G, stepM, halfM, sPts, heightM, matArr, rutArr, wDirtArr, rutDirXArr, rutDirZArr, rutStrArr, trackQArr, flagArr) {
    const sN = sPts.length, pad = 11.2, invStep = 1 / stepM, N2 = G * G;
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
      const bestH = a.hBase + (b.hBase - a.hBase) * u;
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
        if (outSide > -1.4) {
          const bu = vfMxClamp((outSide + 1.4) / (bestHw + 1.8), 0, 1);
          const tanB = Math.tan(bestBankDeg * 0.01745329);
          let bd = outSide > bestHw ? (outSide - bestHw) / 4.6 : 0;
          const backDrop = bd <= 0 ? 1 : (bd >= 1 ? 0 : 1 - bd * bd * (3 - 2 * bd));
          // Sanft konkave Anlieger-Schuessel (steigt nach aussen progressiv an -> haelt das Bike in der Kurve!)
          bermH = tanB * (bestHw * 0.56) * bu * Math.sqrt(bu) * backDrop;
        }
        // 3 scharf definierte parallele Berm-Spurrillen: Inside-Tech (-0.50), Mid-Sweep (+0.05), High-Rail (+0.58)!
        if (bestD < bestHw * 1.04) {
          const bankW = vfMxSmooth((bestBankDeg - 3.0) / 14.0);
          const dIn = (outNorm + 0.50) * 6.25, dMd = (outNorm - 0.05) * 5.88, dOu = (outNorm - 0.58) * 5.56;
          const dG1 = (outNorm + 0.22) * 9.09, dG2 = (outNorm - 0.32) * 9.09;
          const rIn  = dIn * dIn < 6 ? Math.exp(-dIn * dIn) : 0;
          const rMid = dMd * dMd < 6 ? Math.exp(-dMd * dMd) : 0;
          const rOut = dOu * dOu < 6 ? Math.exp(-dOu * dOu) : 0;
          const ridge1 = dG1 * dG1 < 6 ? Math.exp(-dG1 * dG1) : 0;
          const ridge2 = dG2 * dG2 < 6 ? Math.exp(-dG2 * dG2) : 0;
          const rutPeak = Math.max(rIn * 0.85, Math.max(rMid, rOut * 1.05));
          rutDip = (-0.16 * rIn - 0.19 * rMid - 0.21 * rOut + 0.055 * (ridge1 + ridge2)) * bankW;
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
        if (isBerm) fl |= VF_MX_FLAG_BERM;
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
    vfMxPassDuenen(G, stepM, halfM, heightM, matArr, wSandArr);
    vfMxPassHillclimb(G, stepM, halfM, heightM, matArr, rutArr, wLoamArr, wSandArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassFmxArena(G, stepM, halfM, heightM, matArr, rutArr, wDirtArr, wLoamArr, wRampArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassPaddock(G, stepM, halfM, heightM, matArr, rutArr, wPaddockArr);
    vfMxPassEnduro(G, stepM, halfM, enduro, heightM, matArr, rutArr, wLoamArr, rutDirXArr, rutDirZArr, rutStrArr, flagArr);
    vfMxPassMxTrack(G, stepM, halfM, spline.pts, heightM, matArr, rutArr, wDirtArr, rutDirXArr, rutDirZArr, rutStrArr, trackQArr, flagArr);

    // Erweiterte Perimeter-Kiefern (480 Baeume auf Canyon-Huegeln, Mesa-Kaemmen & Enduro-Waldrand, nie auf Strecke/Rampen!)
    const baeumeOrte = [];
    for (let i = 0; i < 1300 && baeumeOrte.length < 480; i++) {
      const a = (i * 2.3999632) % (Math.PI * 2);
      const band = (i % 5 === 0) ? (198 + vfMxHash2(i, 31) * 32) : (234 + vfMxHash2(i, 17) * 86);
      const tx = Math.cos(a) * band, tz = Math.sin(a) * band;
      if (Math.abs(tx) > 316 || Math.abs(tz) > 316) continue;
      // Hillclimb-Korridor, FMX-Arena, Paddock & Duenen-Zentrum frei halten
      if (tx > -226 && tx < -124 && tz > 134 && tz < 278) continue;
      if (tx > 68 && tx < 256 && tz > -176 && tz < 162) continue;
      if (tx > -28 && tx < 66 && tz > -42 && tz < 56) continue;
      if (tx > -118 && tx < 108 && tz > 128 && tz < 256) continue;
      const ix = vfMxClamp(Math.round((tx + VF_MX_HALF_M) / stepM), 1, G - 2);
      const iz = vfMxClamp(Math.round((tz + VF_MX_HALF_M) / stepM), 1, G - 2);
      const ci = iz * G + ix;
      if (matArr[ci] !== 0 || (flagArr[ci] & VF_MX_FLAG_TRACK)) continue;
      // Keine Baeume auf steilen senkrechten Sandstein-Klippen (> 34 Grad)
      const dhx = (heightM[ci + 1] - heightM[ci - 1]) / (2 * stepM);
      const dhz = (heightM[ci + G] - heightM[ci - G]) / (2 * stepM);
      if (dhx * dhx + dhz * dhz > 0.45) continue;
      // Abstand zu allen Strecken-Stuetzpunkten pruefen (mind. 13 m!)
      let near = false;
      const sp = spline.pts;
      for (let j = 0; j < sp.length; j += 3) {
        const dx = tx - sp[j].x, dz = tz - sp[j].z;
        if (dx * dx + dz * dz < 169) { near = true; break; }
      }
      if (near) continue;
      baeumeOrte.push([tx * VF_MX_MASSSTAB, tz * VF_MX_MASSSTAB]);
    }

    vfMxCacheDaten = {
      G, stepM, heightM, matArr, rutArr,
      wDirtArr, wSandArr, wLoamArr, wRampArr, wPaddockArr,
      rutDirXArr, rutDirZArr, rutStrArr, trackQArr, flagArr,
      spline, enduro, baeumeOrte,
    };
    return vfMxCacheDaten;
  }

  // ---- O(1) Bilineare Hoehen-, Normalen-, Belags- & Spurrillen-Abfrage ----
  // Rueckgabe 100% abwaertskompatibel ({ z, zM, nx, ny, nz, mat, rut }) + erweiterte Fahrphysik-Felder:
  // { rutDirX, rutDirZ, rutStrength, onTrack, isWhoop, isLip }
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
    const zM = h0 + (h1 - h0) * fz;

    // Analytischer Gradient -> exakte Flaechennormale
    const dhdx = ((h10 - h00) * (1 - fz) + (h11 - h01) * fz) / D.stepM;
    const dhdz = ((h01 - h00) * (1 - fx) + (h11 - h10) * fx) / D.stepM;
    const invL = 1 / Math.hypot(-dhdx, 1, -dhdz);
    const nx = -dhdx * invL, ny = invL, nz = -dhdz * invL;

    const mi = (fz > 0.5 ? iz + 1 : iz) * G + (fx > 0.5 ? ix + 1 : ix);
    const fl = D.flagArr[mi] | 0;
    const rdx = (D.rutDirXArr[mi] || 0) / 127;
    const rdz = (D.rutDirZArr[mi] || 0) / 127;
    const rLen = Math.hypot(rdx, rdz);
    return {
      z: zM * s,
      zM,
      nx, ny, nz,
      mat: D.matArr[mi] | 0,
      rut: (D.rutArr[mi] || 0) / 255,
      rutDirX: rLen > 0.1 ? rdx / rLen : 0,
      rutDirZ: rLen > 0.1 ? rdz / rLen : 0,
      rutStrength: (D.rutStrArr[mi] || 0) / 255,
      onTrack: !!(fl & VF_MX_FLAG_TRACK),
      isWhoop: !!(fl & VF_MX_FLAG_WHOOP),
      isLip: !!(fl & VF_MX_FLAG_LIP),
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
      baumMax: 480,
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

  function vfMxTexturenBauen(gl, qual, fullTex) {
    const aniso = qual ? 8 : 4;
    const nFlat = [128, 128, 255, 128];
    const T = {
      loam:   vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_loam.webp',   [122, 78, 48, 175], aniso),
      loamN:  vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_loam_n.webp', nFlat, aniso),
      grass:  vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_grass.webp',  [118, 118, 66, 224], aniso),
      grassN: vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_grass_n.webp', nFlat, aniso),
      rock:   vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_rock.webp',   [148, 112, 82, 212], aniso),
      rockN:  vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_rock_n.webp', nFlat, aniso),
      sand:   fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_sand.webp',   [198, 168, 114, 186], aniso) : null,
      sandN:  fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_sand_n.webp', nFlat, aniso) : null,
      ramp:   fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_ramp.webp',   [78, 86, 96, 112], aniso) : null,
      rampN:  fullTex ? vfMxWebpTexLaden(gl, VF_MX_TEX_PFAD + 'mx_ramp_n.webp', nFlat, aniso) : null,
      fullTex,
    };
    gl.bindTexture(gl.TEXTURE_2D, null);
    return T;
  }

  // ---- Multi-Texture PBR + Triplanar Sandstone Terrain Shader (WebGL1 + WebGL2 + OVR_multiview2 + Shadows) ----
  function vfMxTerrainProg(gl, qual, fullTex) {
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)';
    // Ersetze vd in vfNebelF() durch vView.w fuer schlanke <=7 Varyings
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const p = gl.createProgram();
    // Streng <= 8 Attribute (5) & <= 8 Varyings (7) fuer WebGL1 + WebGL2 + Quest 3 Multiview!
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec4 c; attribute vec4 mt; attribute vec4 trk;'
      + 'uniform mat4 m; uniform vec3 aug;' + (qual ? 'uniform mat4 schM;' : '')
      + 'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vMt; varying vec4 vTrk; varying vec4 vView;'
      + (qual ? 'varying vec4 vsp;' : 'varying float vsd;')
      + 'void main(){'
      + ' gl_Position = m * vec4(p, 1.0);'
      + ' vP = p; vN = n; vC = c; vMt = mt; vTrk = trk;'
      + ' vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz;'
      + ' float sd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);'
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
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform float regen;'
      + (qual ? (hasHwSch ? '' : 'float schTiefe(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }')
        + (typeof vfSchattenWeichGlsl === 'function' ? vfSchattenWeichGlsl(gl) : '') : '')
      + 'float mxHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float mxNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(mxHash(i), mxHash(i + vec2(1.0, 0.0)), f.x), mix(mxHash(i + vec2(0.0, 1.0)), mxHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'vec3 mxNormW(vec3 tn, vec3 Ng, vec3 Tw, vec3 Bw, float str){'
      + ' vec3 t = tn * 2.0 - 1.0; t.xy *= str; return normalize(t.x * Tw + t.y * Bw + t.z * Ng); }'
      + 'void main(){'
      + ' vec3 Ng = normalize(vN);'
      + ' float slope = 1.0 - clamp(Ng.y, 0.0, 1.0);'
      + ' vec2 wUv = vP.xz * 0.088;'
      + ' vec2 mUv = mat2(0.80, -0.60, 0.60, 0.80) * (wUv * 0.31) + vec2(0.37, 0.71);'
      + ' float distFade = clamp((vView.w - 42.0) / 220.0, 0.0, 0.62);'
      + ' float mN1 = mxNoise(wUv * 1.45);'
      + ' float mN2 = mxNoise(wUv * 0.42 + 17.3);'
      + ' float gMix = clamp(0.28 + distFade * 0.42 + (mN1 - 0.5) * 0.26, 0.08, 0.76);'
      // Welt-Tangentenbasis fuer sauberes Normal-Mapping
      + ' vec3 refZ = abs(Ng.z) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);'
      + ' vec3 Tw = normalize(cross(Ng, refZ));'
      + ' vec3 Bw = normalize(cross(Ng, Tw));'
      // Kontinuierliche PBR-Splat-Gewichte aus Vertex-Attributen
      + ' float wDirt = clamp(vMt.x, 0.0, 1.0);'
      + ' float wSand = clamp(vMt.y, 0.0, 1.0);'
      + ' float wLoam = clamp(vMt.z, 0.0, 1.0);'
      + ' float wRamp = clamp(vMt.w, 0.0, 1.0);'
      + ' float wPad  = clamp(vC.a,  0.0, 1.0);'
      // 1. Basis: Kalifornisches Trockengras / Chaparral (Multi-Scale anti-tiling!)
      + ' vec4 gr1 = texture2D(uGrass, wUv * 0.95); vec4 gr2 = texture2D(uGrass, mUv * 0.95);'
      + ' vec4 grN1 = texture2D(uGrassN, wUv * 0.95); vec4 grN2 = texture2D(uGrassN, mUv * 0.95);'
      + ' vec3 grassTint = mix(vec3(0.86, 0.89, 0.78), vec3(1.14, 1.02, 0.82), smoothstep(0.22, 0.80, mN2));'
      + ' vec3 alb = mix(gr1.rgb, gr2.rgb, gMix) * grassTint;'
      + ' float rough = mix(gr1.a, gr2.a, gMix);'
      + ' vec3 nTex = mix(grN1.rgb, grN2.rgb, gMix * 0.70);'
      + ' float hgt = mix(grN1.a, grN2.a, gMix);'
      + ' float nStr = 1.15;'
      + ' float wetSusc = 0.45;'
      // 2. Steigungsgetriebene Triplanar-Sandstein-Klippen (Canyon-Waende, Mesas, Hillclimb-Flanken!)
      + ' float rockMask = smoothstep(0.16, 0.44, slope + (mN1 - 0.5) * 0.08 + (mN2 - 0.5) * 0.05) * (1.0 - wDirt * 0.82 - wRamp * 0.98 - wPad * 0.90);'
      + ' if (rockMask > 0.01) {'
      + '   vec3 tw3 = pow(abs(Ng), vec3(4.0)); tw3 /= max(tw3.x + tw3.y + tw3.z, 0.0001);'
      + '   vec2 uvX = vP.zy * 0.044; vec2 uvY = vP.xz * 0.048; vec2 uvZ = vP.xy * 0.044;'
      + '   vec4 rA = texture2D(uRock, uvX) * tw3.x + texture2D(uRock, uvY) * tw3.y + texture2D(uRock, uvZ) * tw3.z;'
      + '   vec4 rN = texture2D(uRockN, uvX) * tw3.x + texture2D(uRockN, uvY) * tw3.y + texture2D(uRockN, uvZ) * tw3.z;'
      + '   vec3 rAlb = rA.rgb * (0.86 + 0.28 * mN2);'
      + '   float rEff = smoothstep(0.05, 0.90, rockMask + (rN.a - hgt) * 0.36);'
      + '   alb = mix(alb, rAlb, rEff); rough = mix(rough, rA.a, rEff);'
      + '   nTex = mix(nTex, rN.rgb, rEff); hgt = mix(hgt, rN.a, rEff);'
      + '   nStr = mix(nStr, 1.65, rEff); wetSusc = mix(wetSusc, 0.55, rEff);'
      + ' }'
      // 3. Schotter-Paddock (heller verdichteter Kalkstein-Kies aus Rock+Loam-Detail)
      + ' if (wPad > 0.01) {'
      + '   vec4 pA = texture2D(uRock, wUv * 1.45); vec4 pN = texture2D(uRockN, wUv * 1.45);'
      + '   vec3 pAlb = mix(vec3(0.58, 0.54, 0.47), pA.rgb * vec3(1.12, 1.12, 1.08), 0.42) * (0.90 + 0.18 * mN1);'
      + '   float pEff = smoothstep(0.06, 0.92, wPad + (pN.a - hgt) * 0.24);'
      + '   alb = mix(alb, pAlb, pEff); rough = mix(rough, 0.84, pEff);'
      + '   nTex = mix(nTex, pN.rgb, pEff * 0.72); hgt = mix(hgt, pN.a, pEff);'
      + '   nStr = mix(nStr, 0.85, pEff);'
      + ' }'
      // 4. Tiefer Wuesten-Duenensand mit Windrippeln & Quarzglitzern
      + ' if (wSand > 0.01) {'
      + (fullTex
        ? '   vec4 s1 = texture2D(uSand, wUv * 0.92); vec4 s2 = texture2D(uSand, mUv * 0.85);'
          + '   vec4 sN1 = texture2D(uSandN, wUv * 0.92); vec4 sN2 = texture2D(uSandN, mUv * 0.85);'
          + '   vec3 sAlb = mix(s1.rgb, s2.rgb, gMix * 0.75) * (0.94 + 0.14 * mN2);'
          + '   float sR = mix(s1.a, s2.a, gMix * 0.75); vec3 sN = mix(sN1.rgb, sN2.rgb, gMix * 0.6); float sH = sN1.a;'
        : '   float rip = sin(vP.x * 1.1 + vP.z * 0.65 + mN1 * 2.4) * 0.5 + 0.5;'
          + '   vec3 sAlb = vec3(0.80, 0.67, 0.45) * (0.90 + 0.14 * rip); float sR = 0.74; vec3 sN = vec3(0.5, 0.5, 1.0); float sH = rip;')
      + '   float sEff = smoothstep(0.05, 0.92, wSand + (sH - hgt) * 0.30);'
      + '   alb = mix(alb, sAlb, sEff); rough = mix(rough, sR, sEff);'
      + '   nTex = mix(nTex, sN, sEff); hgt = mix(hgt, sH, sEff);'
      + '   nStr = mix(nStr, 1.25, sEff); wetSusc = mix(wetSusc, 0.35, sEff);'
      + ' }'
      // 5. MX Nationals Ripped Loam & Dunkler Waldboden/Landehuegel-Loam (mit Hoehen-Uebergang & Spurrillen!)
      + ' float dirtSum = max(wDirt, wLoam);'
      + ' if (dirtSum > 0.01) {'
      + '   vec4 d1 = texture2D(uLoam, wUv * 1.18); vec4 d2 = texture2D(uLoam, mUv * 1.15);'
      + '   vec4 dN1 = texture2D(uLoamN, wUv * 1.18); vec4 dN2 = texture2D(uLoamN, mUv * 1.15);'
      + '   vec3 dAlb = mix(d1.rgb, d2.rgb, gMix * 0.68);'
      + '   float dR = mix(d1.a, d2.a, gMix * 0.68);'
      + '   vec3 dN = mix(dN1.rgb, dN2.rgb, gMix * 0.55);'
      + '   float dH = mix(dN1.a, dN2.a, gMix * 0.55);'
      // Dunkler Waldboden vs. warmer rötlich-brauner MX-Lehm + staubige Berm-Kämme!
      + '   float darkF = clamp(wLoam / max(dirtSum, 0.01), 0.0, 1.0) * (1.0 - wDirt * 0.65);'
      + '   dAlb = mix(dAlb * vec3(1.06, 0.98, 0.92), dAlb * vec3(0.68, 0.62, 0.58), darkF);'
      // Feine streckenparallele Stollen-Spurrillen & feuchte dunkle Furchentaeler!
      + '   float rutK = clamp(vTrk.x, 0.0, 1.0);'
      + '   float qWave = sin(vTrk.w * 26.0 + mN1 * 2.2);'
      + '   float groove = (0.5 - 0.5 * qWave) * rutK * wDirt;'
      + '   dAlb *= (1.0 - 0.24 * groove + 0.09 * (1.0 - rutK) * smoothstep(0.10, 0.35, slope));'
      + '   dR = clamp(dR - 0.26 * groove - 0.10 * rutK, 0.24, 0.95);'
      + '   float dEff = smoothstep(0.06, 0.90, dirtSum + (dH - hgt) * 0.34 + (mN1 - 0.5) * 0.10);'
      + '   alb = mix(alb, dAlb, dEff); rough = mix(rough, dR, dEff);'
      + '   nTex = mix(nTex, dN, dEff); hgt = mix(hgt, dH, dEff);'
      + '   nStr = mix(nStr, 1.52, dEff); wetSusc = mix(wetSusc, 0.85, dEff);'
      + ' }'
      // 6. Perforierte FMX-Stahlrampe mit orangen/weissen Launch-Lip-Streifen!
      + ' if (wRamp > 0.01) {'
      + '   vec2 rUv = vec2(vP.x * 0.11, vP.z * 0.11);'
      + (fullTex
        ? '   vec4 rmA = texture2D(uRamp, rUv); vec4 rmN = texture2D(uRampN, rUv);'
          + '   vec3 rmAlb = rmA.rgb; float rmR = rmA.a; vec3 rmNT = rmN.rgb;'
        : '   vec3 rmAlb = vec3(0.28, 0.31, 0.36); float rmR = 0.36; vec3 rmNT = vec3(0.5, 0.5, 1.0);')
      + '   float lipBar = smoothstep(0.76, 0.88, vTrk.x);'
      + '   float chev = step(0.5, fract((vP.x + vP.z) * 0.36));'
      + '   rmAlb = mix(rmAlb, mix(vec3(0.95, 0.95, 0.96), vec3(0.96, 0.40, 0.08), chev), lipBar * 0.88);'
      + '   float rmEff = smoothstep(0.25, 0.72, wRamp);'
      + '   alb = mix(alb, rmAlb, rmEff); rough = mix(rough, rmR, rmEff);'
      + '   nTex = mix(nTex, rmNT, rmEff); nStr = mix(nStr, 1.30, rmEff);'
      + '   wetSusc = mix(wetSusc, 0.65, rmEff);'
      + ' }'
      // Welt-Normal-Stoerung + streckenparallele Querneigung der Spurrillen
      + ' vec3 N = mxNormW(nTex, Ng, Tw, Bw, nStr);'
      + ' if (wDirt > 0.15 && vTrk.x > 0.05) {'
      + '   vec2 tDir = vTrk.yz;'
      + '   float tl = length(tDir);'
      + '   if (tl > 0.1) {'
      + '     vec2 rSide = vec2(-tDir.y, tDir.x) / tl;'
      + '     float dWave = cos(vTrk.w * 26.0 + mN1 * 2.2) * vTrk.x * wDirt * 0.24;'
      + '     N = normalize(N + vec3(rSide.x * dWave, 0.0, rSide.y * dWave));'
      + '   }'
      + ' }'
      // Makro-AO & Regen-Naesse / feuchte Pfuetzen in tiefen Spurrillen
      + ' alb *= vC.rgb;'
      + ' float wet = regen * wetSusc;'
      + ' float puddle = smoothstep(0.56 - vTrk.x * 0.18, 0.74 - vTrk.x * 0.12, mN1 + (0.5 - hgt) * 0.28) * regen * (0.25 + 0.75 * wDirt);'
      + ' alb *= (1.0 - wet * 0.30 - puddle * 0.16);'
      + ' rough = mix(rough, max(0.09, rough * 0.44), wet * 0.78);'
      + ' rough = mix(rough, 0.05, puddle);'
      + ' N = normalize(mix(N, Ng, puddle * 0.85));'
      // Kalifornische Spaetnachmittags-Sonne + Himmels-Hemisphaere + Schattenmap + Specular + Fresnel-Rim
      + ' vec3 L = normalize(vec3(0.46, 0.76, 0.45));'
      + ' vec3 V = normalize(vView.xyz);'
      + ' vec3 H = normalize(L + V);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' float wrapL = clamp((dot(N, L) + 0.18) / 1.18, 0.0, 1.0);'
      + ' float sh = 1.0;'
      + (qual && typeof vfSchattenWeich === 'function'
        ? ' if (schatt > 0.5 && vsp.x > 0.005 && vsp.x < 0.995 && vsp.y > 0.005 && vsp.y < 0.995 && vsp.z > 0.0 && vsp.z < 0.995) {'
          + ' float sBias = max(bias * 2.2, bias * 5.0 * (1.0 - max(dot(Ng, L), 0.0)));'
          + ' float b = vsp.z - sBias; float s = ' + vfSchattenWeich('biasPixel', 2.4, gl) + '; sh = mix(1.0, 0.44, s); }'
        : '')
      + ' vec3 skyAmb = mix(nebel, vec3(0.74, 0.85, 1.0), 0.50);'
      + ' vec3 gndAmb = vec3(0.34, 0.28, 0.22);'
      + ' vec3 hemi = mix(gndAmb, skyAmb * 0.92, 0.5 + 0.5 * N.y);'
      + ' vec3 sunWarm = sonne * vec3(1.04, 0.98, 0.90);'
      + ' vec3 col = alb * (hemi * 0.52 + sunWarm * (mix(ndl, wrapL, 0.22) * 0.86 * sh));'
      + ' float smK = 1.0 - rough;'
      + ' float specPow = 8.0 + smK * smK * 96.0;'
      + ' float specStr = (0.04 + 0.52 * smK * smK + 0.14 * wRamp + 0.25 * puddle);'
      + ' float spec = pow(max(dot(N, H), 0.0), specPow) * specStr * sh * (0.28 + 0.72 * ndl);'
      + ' float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);'
      + ' float rim = fres * (0.06 + 0.42 * smK * smK + 0.45 * puddle);'
      + ' col += sunWarm * spec + mix(skyAmb, dunst, 0.35) * rim * 0.42;'
      // Feines Wuestensand-Quarzglitzern bei direktem Sonnenlicht
      + ' if (wSand > 0.35) {'
      + '   float spk = step(0.982, mxHash(floor(wUv * 320.0) + floor(V.xz * 36.0))) * ndl * sh * wSand;'
      + '   col += sunWarm * spk * 0.22;'
      + ' }'
      + ' float f = ' + nebelExprV + ';'
      + ' float sdV = ' + (qual ? 'vsp.w' : 'vsd') + ';'
      + ' vec3 hazeCol = mix(nebel, dunst * vec3(1.04, 0.98, 0.90), sdV * sdV);'
      + ' gl_FragColor = vec4(mix(col, hazeCol, f), 1.0);'
      + ' }';

    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Terrain-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = {};
    [
      'm', 'aug', 'nebel', 'dunst', 'sonne', 'regen',
      'schM', 'sch', 'schatt', 'bias', 'biasPixel',
      'uLoam', 'uLoamN', 'uGrass', 'uGrassN', 'uRock', 'uRockN',
      'uSand', 'uSandN', 'uRamp', 'uRampN',
    ].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u, qual: !!qual, fullTex: !!fullTex,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      amt: gl.getAttribLocation(p, 'mt'),
      atrk: gl.getAttribLocation(p, 'trk'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- Upgraded AAA Batched 3D-Prop-Shader (Metall/Matte, AO, Emissive LEDs, Mikro-Struktur, Sonne+Hemisphaere!) ----
  // Vertex-Layout: 11 Floats = 44 Byte: pos(3), norm(3), col(3), pm(2: x=gloss/metal 0..1, y=ao 0..1 oder >1.05=emissive!)
  function vfMxPropProg(gl) {
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vView.w - 260.0) / 1400.0, 0.0, 1.0)';
    const nebelExprV = nebelExpr.replace(/\bvd\b/g, 'vView.w');
    const p = gl.createProgram();
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec2 pm;'
      + 'uniform mat4 m; uniform vec3 aug;'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vPm; varying vec4 vView; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vP = p; vN = n; vC = c; vPm = pm;'
      + ' vView = vec4(aug - p, gl_Position.w);'
      + ' vec2 dd = p.xz - aug.xz; vsd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec2 vPm; varying vec4 vView; varying float vsd;'
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne;'
      + 'float pHash(vec3 q){ return fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }'
      + 'void main(){'
      + ' vec3 N = normalize(vN);'
      + ' vec3 V = normalize(vView.xyz);'
      + ' vec3 L = normalize(vec3(0.46, 0.76, 0.45));'
      + ' vec3 H = normalize(L + V);'
      + ' float gloss = clamp(vPm.x, 0.0, 1.0);'
      + ' float emis = max(0.0, vPm.y - 1.05);'
      + ' float ao = clamp(vPm.y, 0.35, 1.0);'
      // Subtile prozedurale Mikro-Koernung verhindert "Plastik-Look" auf grossen Flaechen
      + ' float micro = (pHash(floor(vP * 3.8)) - 0.5) * (0.065 * (1.0 - gloss * 0.65));'
      + ' vec3 baseC = clamp(vC * (1.0 + micro), 0.0, 1.0);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' float wrapL = clamp((dot(N, L) + 0.16) / 1.16, 0.0, 1.0);'
      + ' vec3 skyAmb = mix(nebel, vec3(0.72, 0.84, 1.0), 0.52);'
      + ' vec3 hemi = mix(vec3(0.32, 0.27, 0.21), skyAmb * 0.94, 0.5 + 0.5 * N.y);'
      + ' vec3 sunWarm = sonne * vec3(1.04, 0.98, 0.91);'
      + ' vec3 col = baseC * ao * (hemi * 0.50 + sunWarm * (mix(ndl, wrapL, 0.18) * 0.84));'
      // Metall/Lack-Specular + Fresnel-Himmelreflexion
      + ' float spPow = 10.0 + gloss * gloss * 86.0;'
      + ' float spStr = 0.05 + gloss * gloss * 0.62;'
      + ' vec3 specTint = mix(sunWarm, baseC * 0.5 + sunWarm * 0.5, gloss * 0.55);'
      + ' col += specTint * (pow(max(dot(N, H), 0.0), spPow) * spStr * (0.3 + 0.7 * ndl));'
      + ' float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);'
      + ' col += skyAmb * (fres * (0.04 + gloss * 0.34) * ao);'
      // Flutlicht-LEDs & Gantry-Leuchttafel
      + ' col += baseC * (emis * 1.45);'
      + ' float f = ' + nebelExprV + ';'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Prop-Shader');
    if (typeof vfGl2UboBind === 'function') vfGl2UboBind(gl, p);
    const u = {};
    ['m', 'aug', 'nebel', 'dunst', 'sonne'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      apm: gl.getAttribLocation(p, 'pm'),
      pv: new Float32Array(16),
    };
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
  // Rundes Rohr / Strebe / Zylinder zwischen zwei Meter-Punkten p0, p1 (waehlbar 6..24 Segmente + Deckel)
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
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const ca0 = Math.cos(a0), sa0 = Math.sin(a0), ca1 = Math.cos(a1), sa1 = Math.sin(a1);
      const q0 = [ax + (ux * ca0 + vx * sa0) * ra, ay + (uy * ca0 + vy * sa0) * ra, az + (uz * ca0 + vz * sa0) * ra];
      const q1 = [ax + (ux * ca1 + vx * sa1) * ra, ay + (uy * ca1 + vy * sa1) * ra, az + (uz * ca1 + vz * sa1) * ra];
      const q2 = [bx + (ux * ca1 + vx * sa1) * rb, by + (uy * ca1 + vy * sa1) * rb, bz + (uz * ca1 + vz * sa1) * rb];
      const q3 = [bx + (ux * ca0 + vx * sa0) * rb, by + (uy * ca0 + vy * sa0) * rb, bz + (uz * ca0 + vz * sa0) * rb];
      vfMxPropQuad(out, q0, q1, q2, q3, col, g, aov);
      if (capped) {
        vfMxPropTri(out, cA, q1, q0, col, g, aov * 0.92);
        vfMxPropTri(out, cB, q3, q2, col, g, aov * 0.96);
      }
    }
  }
  function vfMxPropStrut(out, p0, p1, radM, col, gloss) {
    vfMxPropCyl(out, p0, p1, radM, radM, 6, col, gloss !== undefined ? gloss : 0.52, false, 1.0);
  }
  // Detailliertes LKW-Rad (24-Segment-Reifen + gefaste Felge + Radnabe!)
  function vfMxPropWheel(out, cx, cy, cz, radM, widthM, yaw, colTire, colRim) {
    const hw = widthM * 0.5;
    const rx = Math.cos(yaw || 0), rz = Math.sin(yaw || 0);
    const pL = [cx - rx * hw, cy, cz - rz * hw];
    const pR = [cx + rx * hw, cy, cz + rz * hw];
    vfMxPropCyl(out, pL, pR, radM, radM, 24, colTire, 0.14, true, 0.88);
    const pLr = [cx - rx * (hw + 0.03), cy, cz - rz * (hw + 0.03)];
    const pRr = [cx + rx * (hw + 0.03), cy, cz + rz * (hw + 0.03)];
    vfMxPropCyl(out, pLr, pRr, radM * 0.56, radM * 0.56, 16, colRim, 0.72, true, 0.98);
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

  // ---- Alle gefasten AAA-3D-Compound-Props in EINEN Batched-VBO packen ----
  function vfMxPropsBauen(D) {
    const out = [];
    const s = VF_MX_MASSSTAB;
    const groundY = (mx, mz) => vfMxBoden(mx * s, mz * s).zM;
    const sPts = D.spline.pts, sN = sPts.length;

    const colSteel   = [0.22, 0.25, 0.30];
    const colSteelHi = [0.48, 0.52, 0.58];
    const colChrome  = [0.76, 0.80, 0.85];
    const colOrange  = [0.95, 0.40, 0.08];
    const colRed     = [0.85, 0.14, 0.13];
    const colBlue    = [0.12, 0.42, 0.86];
    const colYellow  = [0.95, 0.78, 0.12];
    const colWhite   = [0.94, 0.95, 0.96];
    const colDark    = [0.13, 0.15, 0.18];
    const colGlass   = [0.14, 0.22, 0.30];
    const colConc    = [0.54, 0.52, 0.48];
    const colWood    = [0.46, 0.33, 0.21];
    const colWoodDk  = [0.33, 0.23, 0.15];
    const colLed     = [1.00, 0.96, 0.86];
    const colLedAmb  = [1.00, 0.62, 0.18];

    // Schneller Sicherheits-Check fuer Props (nie auf Strecke, Rampen oder Landehuegeln!)
    function minSplineDist2(mx, mz, skipIdx) {
      let best = 1e9;
      for (let i = 0; i < sN; i += 2) {
        if (skipIdx >= 0) {
          let di = Math.abs(i - skipIdx);
          if (di > sN * 0.5) di = sN - di;
          if (di < 18) continue;
        }
        const dx = mx - sPts[i].x, dz = mz - sPts[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
      return best;
    }

    // -----------------------------------------------------------------------
    // 1. 3 FMX-Stahl-Truss-Rampen (8-Felder-Warren-Fachwerk, Lippen-Warnflanken,
    //    Gelaender, Querstreben) + Ziel-Markierungen an den grossen Landehuegeln!
    // -----------------------------------------------------------------------
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const baseY = 0.24;
      const hw = R.w * 0.5 + 0.18;
      const bays = 8;
      for (const sg of [-1, 1]) {
        const sx = R.x + sg * hw;
        for (let b = 0; b < bays; b++) {
          const u0 = b / bays, u1 = (b + 1) / bays;
          const z0 = R.z0 + u0 * R.len, z1 = R.z0 + u1 * R.len;
          const y0 = baseY + R.h * Math.pow(u0, 1.58);
          const y1 = baseY + R.h * Math.pow(u1, 1.58);
          vfMxPropStrut(out, [sx, y0 + 0.08, z0], [sx, y1 + 0.08, z1], 0.09, colOrange, 0.55);
          vfMxPropStrut(out, [sx, baseY + 0.08, z0], [sx, baseY + 0.08, z1], 0.08, colSteel, 0.52);
          if (b > 0) vfMxPropStrut(out, [sx, baseY + 0.06, z0], [sx, y0 + 0.06, z0], 0.072, colSteelHi, 0.58);
          if (y1 - baseY > 0.32) {
            if (b & 1) vfMxPropStrut(out, [sx, baseY + 0.08, z0], [sx, y1, z1], 0.052, colSteel, 0.48);
            else vfMxPropStrut(out, [sx, y0, z0], [sx, baseY + 0.08, z1], 0.052, colSteel, 0.48);
          }
          if (b === bays - 1) vfMxPropStrut(out, [sx, baseY + 0.06, z1], [sx, y1 + 0.10, z1], 0.105, colSteelHi, 0.60);
        }
        // Lippen-Warnflanke mit abwechselnden Orange/Weiss-Feldern
        const segH = R.h / 4;
        for (let k = 0; k < 4; k++) {
          vfMxPropBox(out, sx, baseY + segH * (k + 0.5), R.z0 + R.len, 0.18, segH * 0.96, 0.28, 0, (k & 1) ? colWhite : colOrange, 0.18, 0.42);
        }
        // Seiten-Gelaender an oberer Rampenhaelfte
        const zMid = R.z0 + R.len * 0.45, yMid = baseY + R.h * Math.pow(0.45, 1.58);
        vfMxPropStrut(out, [sx, yMid + 0.55, zMid], [sx, baseY + R.h + 0.55, R.z0 + R.len], 0.045, colYellow, 0.50);
        vfMxPropStrut(out, [sx, yMid + 0.08, zMid], [sx, yMid + 0.55, zMid], 0.045, colSteelHi, 0.55);
        vfMxPropStrut(out, [sx, baseY + R.h + 0.08, R.z0 + R.len], [sx, baseY + R.h + 0.55, R.z0 + R.len], 0.05, colSteelHi, 0.55);
      }
      // Rueckseitiges X-Fachwerk unter der Lippe
      const zEnd = R.z0 + R.len;
      vfMxPropStrut(out, [R.x - hw, baseY + R.h, zEnd], [R.x + hw, baseY + R.h, zEnd], 0.095, colOrange, 0.55);
      vfMxPropStrut(out, [R.x - hw, baseY + R.h * 0.5, zEnd], [R.x + hw, baseY + R.h * 0.5, zEnd], 0.075, colSteelHi, 0.55);
      vfMxPropStrut(out, [R.x - hw, baseY + 0.2, zEnd], [R.x + hw, baseY + R.h - 0.15, zEnd], 0.06, colSteel, 0.50);
      vfMxPropStrut(out, [R.x + hw, baseY + 0.2, zEnd], [R.x - hw, baseY + R.h - 0.15, zEnd], 0.06, colSteel, 0.50);

      // FMX Landehuegel-Zielmarkierungen (links & rechts am Knick des Landehuegels!)
      const zLand = R.z0 + R.len + R.gap + 2.0;
      const lOff = R.landW * 0.5 + 1.4;
      for (const sg of [-1, 1]) {
        const lx = R.x + sg * lOff;
        const ly = groundY(lx, zLand);
        vfMxPropStrut(out, [lx, ly, zLand], [lx, ly + 3.6, zLand], 0.09, colSteelHi, 0.55);
        vfMxPropStrut(out, [lx + sg * 0.9, ly, zLand + 0.8], [lx, ly + 2.2, zLand], 0.055, colSteel, 0.48);
        vfMxPropBox(out, lx, ly + 2.85, zLand, 0.24, 1.5, 1.8, 0, colDark, 0.12, 0.28);
        vfMxPropBox(out, lx - sg * 0.13, ly + 3.18, zLand, 0.06, 0.42, 1.55, 0, colOrange, 0.08, 0.45);
        vfMxPropBox(out, lx - sg * 0.13, ly + 2.52, zLand, 0.06, 0.42, 1.55, 0, colWhite, 0.08, 0.45);
      }
    }

    // -----------------------------------------------------------------------
    // 2. 12-Gate Hydraulik-Motocross-Startanlage + Starter-Doghouse-Stand (x: 0, z: +36 m)
    // -----------------------------------------------------------------------
    const gyStart = groundY(0, 36);
    vfMxPropBox(out, 0, gyStart + 0.10, 36.0, 13.2, 0.20, 1.55, 0, colConc, 0.18, 0.12, 0.92);
    vfMxPropCyl(out, [-6.3, gyStart + 0.24, 35.42], [6.3, gyStart + 0.24, 35.42], 0.085, 0.085, 10, colSteel, 0.62, true);
    for (let g = 0; g < 12; g++) {
      const gx = -5.5 + g * 1.0;
      vfMxPropBox(out, gx - 0.48, gyStart + 0.38, 36.15, 0.07, 0.56, 1.25, 0, colSteelHi, 0.20, 0.55);
      vfMxPropBox(out, gx, gyStart + 0.40, 35.40, 0.76, 0.44, 0.06, 0, (g & 1) ? colRed : colWhite, 0.16, 0.38);
      vfMxPropStrut(out, [gx - 0.34, gyStart + 0.24, 35.40], [gx - 0.34, gyStart + 0.62, 35.40], 0.025, colSteelHi, 0.60);
      vfMxPropStrut(out, [gx + 0.34, gyStart + 0.24, 35.40], [gx + 0.34, gyStart + 0.62, 35.40], 0.025, colSteelHi, 0.60);
    }
    // Starter-Doghouse / Timing-Stand rechts neben dem Startgatter (x: +8.8, z: +36.2)
    const dhx = 8.8, dhz = 36.2, dhy = groundY(dhx, dhz);
    vfMxPropBox(out, dhx, dhy + 0.12, dhz, 2.5, 0.24, 2.5, 0, colConc, 0.16, 0.10, 0.90);
    for (const sx of [-1.05, 1.05]) for (const sz of [-1.05, 1.05]) {
      vfMxPropStrut(out, [dhx + sx, dhy + 0.22, dhz + sz], [dhx + sx, dhy + 3.65, dhz + sz], 0.07, colSteelHi, 0.58);
    }
    vfMxPropBox(out, dhx, dhy + 1.45, dhz, 2.35, 0.18, 2.35, 0, colWood, 0.12, 0.14);
    vfMxPropBox(out, dhx, dhy + 2.02, dhz, 2.25, 1.02, 2.25, 0, colDark, 0.12, 0.28);
    vfMxPropBox(out, dhx - 1.13, dhy + 2.05, dhz, 0.08, 0.72, 1.95, 0, colOrange, 0.10, 0.42);
    vfMxPropBox(out, dhx, dhy + 2.95, dhz, 2.12, 0.78, 2.12, 0, colGlass, 0.08, 0.78);
    vfMxPropBox(out, dhx, dhy + 3.72, dhz, 2.85, 0.22, 2.85, 0, colRed, 0.22, 0.36);
    // Hydraulik-Konsole & Starter-Flagge
    vfMxPropBox(out, 6.9, gyStart + 0.56, 35.8, 0.58, 0.98, 0.58, 0, colYellow, 0.16, 0.42);
    vfMxPropStrut(out, [dhx - 1.1, dhy + 3.75, dhz - 1.1], [dhx - 1.1, dhy + 5.65, dhz - 1.1], 0.04, colChrome, 0.72);
    vfMxPropBox(out, dhx - 1.65, dhy + 5.25, dhz - 1.1, 1.05, 0.65, 0.05, 0, colYellow, 0.06, 0.20);

    // -----------------------------------------------------------------------
    // 3. Checkered Truss Finish Gantry + Overhead LED Timing Board (x: 0, z: -18 m)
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
    // Box-Truss Querbruecke + Schachbrett-Zielbanner + leuchtendes Overhead-LED-Board
    vfMxPropBox(out, 0, gyFin + 7.72, -18, 17.0, 0.30, 1.18, 0, colRed, 0.20, 0.45);
    vfMxPropBox(out, 0, gyFin + 6.18, -18, 17.0, 0.26, 1.12, 0, colDark, 0.20, 0.40);
    for (let c = 0; c < 14; c++) {
      const cx = -6.5 + c * 1.0;
      vfMxPropBox(out, cx, gyFin + 7.20, -18, 0.98, 0.50, 0.96, 0, (c & 1) ? colWhite : colDark, 0.08, 0.34);
      vfMxPropBox(out, cx, gyFin + 6.68, -18, 0.98, 0.50, 0.96, 0, (c & 1) ? colDark : colWhite, 0.08, 0.34);
    }
    // Zentrales Overhead-LED-Timing-Board mit dezentem Glanz (keine Trick-Texte!)
    vfMxPropBox(out, 0, gyFin + 8.45, -18, 5.4, 1.18, 0.65, 0, colDark, 0.14, 0.45);
    vfMxPropBox(out, 0, gyFin + 8.45, -17.64, 4.9, 0.82, 0.06, 0, colLedAmb, 0.05, 0.2, 1.75);
    vfMxPropBox(out, 0, gyFin + 8.45, -18.36, 4.9, 0.82, 0.06, 0, colLedAmb, 0.05, 0.2, 1.75);
    for (const sx of [-4.6, -2.8, 2.8, 4.6]) {
      vfMxPropBox(out, sx, gyFin + 8.05, -17.35, 0.62, 0.32, 0.28, 0, colLed, 0.10, 0.2, 1.95);
    }

    // -----------------------------------------------------------------------
    // 4. 8 Pro Stadium-Flutlichtmasten (19 m Fachwerk-Tuerme + LED-Flutlichtbanken!)
    // -----------------------------------------------------------------------
    const towers = [
      { x: -16,  z: -24,  yaw: 0.7 },
      { x: 14,   z: -44,  yaw: -0.7 },
      { x: -104, z: -32,  yaw: 0.4 },
      { x: -170, z: -102, yaw: 2.3 },
      { x: -144, z: 66,   yaw: -2.4 },
      { x: 78,   z: -98,  yaw: 1.5 },
      { x: 234,  z: -84,  yaw: -1.6 },
      { x: 154,  z: 12,   yaw: 0.0 },
    ];
    for (const tw of towers) {
      const ty = groundY(tw.x, tw.z);
      const H = 19.5;
      vfMxPropBox(out, tw.x, ty + 0.45, tw.z, 2.0, 0.9, 2.0, tw.yaw, colConc, 0.18, 0.12, 0.88);
      // 4 konisch zulaufende Hauptstreben + 6 Etagen Fachwerk-Diagonalen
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
      // Flutlicht-Traverse, Laufsteg & 2x4 leuchtende LED-Scheinwerfer-Module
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
    // 5. 2 Holz-/Stahl-Zuschauertribuenen mit Sonnendach (Start/Ziel & FMX Arena!)
    // -----------------------------------------------------------------------
    const stands = [
      { x: -20, z: 8,   yaw: Math.PI * 0.5,  len: 20.0 }, // Westlich Startgerade, Blick Ost (+X)
      { x: 84,  z: -16, yaw: Math.PI * 0.5,  len: 16.0 }, // Blick Ost (+X) direkt in die FMX Arena!
    ];
    for (const ST of stands) {
      const sy = groundY(ST.x, ST.z);
      const ca = Math.cos(ST.yaw), sa = Math.sin(ST.yaw);
      const loc = (lx, ly, lz) => [ST.x + lx * ca - lz * sa, sy + ly, ST.z + lx * sa + lz * ca];
      const rows = 6, depth = 5.4, hBack = 3.4;
      const bays = 4;
      for (let b = 0; b <= bays; b++) {
        const lx = -ST.len * 0.5 + (b / bays) * ST.len;
        // Stahl-Stuetzen & geneigte Treppenwangen
        vfMxPropStrut(out, loc(lx, 0, -depth * 0.45), loc(lx, 0.55, -depth * 0.45), 0.09, colSteel, 0.55);
        vfMxPropStrut(out, loc(lx, 0, 0), loc(lx, hBack * 0.52, 0), 0.09, colSteel, 0.55);
        vfMxPropStrut(out, loc(lx, 0, depth * 0.48), loc(lx, hBack + 2.55, depth * 0.48), 0.11, colSteelHi, 0.58);
        vfMxPropStrut(out, loc(lx, 0.55, -depth * 0.45), loc(lx, hBack, depth * 0.48), 0.10, colSteelHi, 0.55);
        // Dach-Ausleger
        vfMxPropStrut(out, loc(lx, hBack + 2.55, depth * 0.48), loc(lx, hBack + 2.95, -depth * 0.52), 0.095, colSteelHi, 0.58);
        if (b < bays) {
          const lxN = -ST.len * 0.5 + ((b + 1) / bays) * ST.len;
          vfMxPropStrut(out, loc(lx, 0.2, depth * 0.48), loc(lxN, hBack, depth * 0.48), 0.05, colSteel, 0.48);
        }
      }
      // 6 gestufte Holz-Sitzbaenke & Fussboeden
      for (let r = 0; r < rows; r++) {
        const u = r / (rows - 1);
        const rz = -depth * 0.42 + u * (depth * 0.84);
        const ry = 0.58 + u * (hBack - 0.58);
        const pSeat = loc(0, ry + 0.14, rz);
        const pFoot = loc(0, ry - 0.14, rz - 0.26);
        vfMxPropBox(out, pSeat[0], pSeat[1], pSeat[2], ST.len + 0.3, 0.10, 0.36, ST.yaw, colWood, 0.18, 0.14);
        vfMxPropBox(out, pFoot[0], pFoot[1], pFoot[2], ST.len + 0.2, 0.08, 0.34, ST.yaw, colWoodDk, 0.14, 0.10, 0.88);
      }
      // Rueck- & Seiten-Schutzgelaender + Wellblech-Sonnendach + Frontblende
      const pRail = loc(0, hBack + 0.95, depth * 0.48);
      vfMxPropBox(out, pRail[0], pRail[1], pRail[2], ST.len + 0.2, 0.10, 0.09, ST.yaw, colOrange, 0.2, 0.45);
      const pRoof = loc(0, hBack + 2.82, -0.02);
      vfMxPropBox(out, pRoof[0], pRoof[1], pRoof[2], ST.len + 1.0, 0.16, depth + 0.9, ST.yaw, colWhite, 0.18, 0.38);
      const pTrim = loc(0, hBack + 2.78, -depth * 0.50);
      vfMxPropBox(out, pTrim[0], pTrim[1], pTrim[2], ST.len + 1.05, 0.42, 0.14, ST.yaw, colRed, 0.14, 0.42);
    }

    // -----------------------------------------------------------------------
    // 6. Pro Factory Paddock: 2 Factory Team Semi-Truck Haulers + 3 Team Canopies + Water-Tanker!
    // -----------------------------------------------------------------------
    const haulers = [
      { x: 44, z: 16,  yaw: 0, colMain: colRed,  colAcc: colWhite, colTrim: colDark },
      { x: 44, z: -12, yaw: 0, colMain: colBlue, colAcc: colYellow, colTrim: colWhite },
    ];
    for (const H of haulers) {
      const hy = groundY(H.x, H.z);
      // 13,6 m Factory-Race-Trailer (abgerundetes Dach, Livery-Streifen, Staukasten, Heckklappe, Markise)
      vfMxPropBox(out, H.x, hy + 2.38, H.z + 1.8, 2.62, 2.95, 13.4, H.yaw, H.colMain, 0.08, 0.52);
      vfMxPropBox(out, H.x, hy + 2.52, H.z + 1.8, 2.68, 0.56, 13.0, H.yaw, H.colAcc, 0.06, 0.48);
      vfMxPropBox(out, H.x, hy + 1.82, H.z + 1.8, 2.66, 0.24, 13.1, H.yaw, H.colTrim, 0.06, 0.50);
      vfMxPropBox(out, H.x, hy + 3.88, H.z + 1.8, 2.48, 0.14, 13.1, H.yaw, colWhite, 0.22, 0.44); // Klimaeinheit/Dach
      vfMxPropBox(out, H.x, hy + 0.82, H.z + 2.8, 2.42, 0.68, 6.2, H.yaw, colDark, 0.12, 0.35, 0.82); // Unterflur-Staukasten
      // Ausklappbare Alu-Paddock-Markise Richtung Zelte (-X)
      vfMxPropBox(out, H.x - 3.05, hy + 3.45, H.z + 1.8, 3.6, 0.12, 11.4, H.yaw, colWhite, 0.15, 0.25);
      vfMxPropBox(out, H.x - 4.82, hy + 3.30, H.z + 1.8, 0.14, 0.38, 11.45, H.yaw, H.colMain, 0.14, 0.40);
      for (const az of [-3.4, 1.8, 7.0]) {
        vfMxPropStrut(out, [H.x - 4.78, hy, H.z + az], [H.x - 4.78, hy + 3.35, H.z + az], 0.055, colChrome, 0.72);
      }
      // Zugmaschine (Semi-Tractor Cab vorne bei z - 6.8 m: Motorhaube, Kuehlergrill, Scheibe, Auspuffrohre, Dachspoiler)
      const cz = H.z - 6.8;
      vfMxPropBox(out, H.x, hy + 1.98, cz + 0.55, 2.45, 2.15, 2.75, H.yaw, H.colMain, 0.14, 0.58); // Kabine
      vfMxPropBox(out, H.x, hy + 3.32, cz + 0.78, 2.32, 0.72, 2.15, H.yaw, H.colMain, 0.28, 0.56); // Aerodynamik-Dachspoiler
      vfMxPropBox(out, H.x, hy + 1.52, cz - 1.55, 2.12, 1.24, 2.10, H.yaw, H.colMain, 0.18, 0.58); // Haube
      vfMxPropBox(out, H.x, hy + 1.44, cz - 2.62, 1.65, 0.96, 0.14, H.yaw, colChrome, 0.16, 0.85); // Chrom-Kuehlergrill
      vfMxPropBox(out, H.x, hy + 0.72, cz - 2.68, 2.46, 0.38, 0.32, H.yaw, colChrome, 0.20, 0.82); // Stossstange
      vfMxPropBox(out, H.x, hy + 2.38, cz - 0.82, 2.26, 0.78, 0.12, H.yaw, colGlass, 0.10, 0.86);  // Windschutzscheibe
      vfMxPropBox(out, H.x, hy + 0.86, cz + 0.95, 2.32, 0.55, 1.95, H.yaw, colChrome, 0.20, 0.80); // Dieseltanks
      for (const sx of [-1.24, 1.24]) {
        vfMxPropCyl(out, [H.x + sx, hy + 1.15, cz + 1.72], [H.x + sx, hy + 3.92, cz + 1.72], 0.085, 0.085, 10, colChrome, 0.88, true); // Chrom-Auspuffstacks
      }
      // 10 LKW-Raeder (Vorderachse, 2 Zugmaschinen-Achsen, 2 Trailer-Achsen)
      for (const wz of [cz - 1.65, cz + 1.05, cz + 2.25, H.z + 6.1, H.z + 7.45]) {
        vfMxPropWheel(out, H.x - 1.22, hy + 0.54, wz, 0.54, 0.34, H.yaw, colDark, colChrome);
        vfMxPropWheel(out, H.x + 1.22, hy + 0.54, wz, 0.54, 0.34, H.yaw, colDark, colChrome);
      }
    }

    // 3 Factory-Team-Zelte / Canopies + Werkbaenke + Tool-Chests + Bike-Stands (x: +26 m)
    const tents = [
      { x: 26, z: 24,  col: colRed },
      { x: 26, z: 6,   col: colBlue },
      { x: 26, z: -12, col: colYellow },
    ];
    for (const T of tents) {
      const ty = groundY(T.x, T.z);
      const w = 6.6, d = 6.6, eave = 2.85, peak = 4.55;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const px = T.x + sx * (w * 0.48), pz = T.z + sz * (d * 0.48);
        vfMxPropBox(out, px, ty + 0.09, pz, 0.42, 0.18, 0.42, 0, colDark, 0.22, 0.16, 0.85);
        vfMxPropStrut(out, [px, ty + 0.14, pz], [px, ty + eave, pz], 0.08, colSteelHi, 0.65);
      }
      vfMxPropBox(out, T.x, ty + eave, T.z - d * 0.5, w + 0.18, 0.52, 0.14, 0, T.col, 0.14, 0.32);
      vfMxPropBox(out, T.x, ty + eave, T.z + d * 0.5, w + 0.18, 0.52, 0.14, 0, T.col, 0.14, 0.32);
      vfMxPropBox(out, T.x - w * 0.5, ty + eave, T.z, 0.14, 0.52, d + 0.18, 0, colWhite, 0.14, 0.30);
      vfMxPropBox(out, T.x + w * 0.5, ty + eave, T.z, 0.14, 0.52, d + 0.18, 0, colWhite, 0.14, 0.30);
      const top = [T.x * s, (ty + peak) * s, T.z * s];
      const c0 = [(T.x - w * 0.5) * s, (ty + eave + 0.24) * s, (T.z - d * 0.5) * s];
      const c1 = [(T.x + w * 0.5) * s, (ty + eave + 0.24) * s, (T.z - d * 0.5) * s];
      const c2 = [(T.x + w * 0.5) * s, (ty + eave + 0.24) * s, (T.z + d * 0.5) * s];
      const c3 = [(T.x - w * 0.5) * s, (ty + eave + 0.24) * s, (T.z + d * 0.5) * s];
      vfMxPropTri(out, c0, c1, top, T.col, 0.22);
      vfMxPropTri(out, c1, c2, top, colWhite, 0.22);
      vfMxPropTri(out, c2, c3, top, T.col, 0.22);
      vfMxPropTri(out, c3, c0, top, colWhite, 0.22);
      // Werkzeug-Rollwagen, Werkbank & 2 MX-Hubstaender
      vfMxPropBox(out, T.x + 1.8, ty + 0.52, T.z, 0.95, 0.96, 3.0, 0, colSteel, 0.14, 0.45);
      vfMxPropBox(out, T.x + 1.75, ty + 0.55, T.z - 1.9, 0.78, 1.05, 0.95, 0, T.col, 0.14, 0.55);
      for (const bz of [-1.2, 1.2]) {
        vfMxPropBox(out, T.x - 1.1, ty + 0.22, T.z + bz, 0.42, 0.44, 0.42, 0, T.col, 0.18, 0.48);
      }
    }

    // MX Track-Prep Wasser-Tankwagen am Nord-Rand des Paddocks (x: 34, z: -26, 24-Segment-Zylindertank!)
    {
      const wx = 34, wz = -26, wy = groundY(wx, wz);
      // Fahrerhaus (Blick West -X)
      vfMxPropBox(out, wx - 2.9, wy + 1.55, wz, 2.2, 1.75, 2.35, 0, colWhite, 0.16, 0.52);
      vfMxPropBox(out, wx - 4.02, wy + 1.78, wz, 0.10, 0.68, 2.05, 0, colGlass, 0.08, 0.85);
      vfMxPropBox(out, wx - 4.05, wy + 0.95, wz, 0.18, 0.48, 1.65, 0, colDark, 0.14, 0.42);
      // Chassis-Rahmen & 24-Segment Edelstahl-Wassertank + Heck-Spruehbalken!
      vfMxPropBox(out, wx + 0.8, wy + 0.78, wz, 6.2, 0.34, 2.15, 0, colSteel, 0.14, 0.45);
      vfMxPropCyl(out, [wx - 1.4, wy + 1.92, wz], [wx + 3.6, wy + 1.92, wz], 1.08, 1.08, 24, colChrome, 0.76, true);
      vfMxPropBox(out, wx + 1.1, wy + 2.98, wz, 1.4, 0.22, 0.85, 0, colOrange, 0.18, 0.45); // Domdeckel
      vfMxPropCyl(out, [wx + 4.15, wy + 0.72, wz - 1.25], [wx + 4.15, wy + 0.72, wz + 1.25], 0.075, 0.075, 8, colOrange, 0.55, true); // Spruehbalken
      for (const tx of [wx - 2.8, wx + 1.4, wx + 2.7]) {
        vfMxPropWheel(out, tx, wy + 0.52, wz - 1.14, 0.52, 0.32, Math.PI * 0.5, colDark, colSteelHi);
        vfMxPropWheel(out, tx, wy + 0.52, wz + 1.14, 0.52, 0.32, Math.PI * 0.5, colDark, colSteelHi);
      }
    }

    // -----------------------------------------------------------------------
    // 7. Durchgehende MX-Trackside-Stakes, Kursband, Racing-Banner & Tuff-Blocks!
    //    (Macht jede Kurve, Berm & jeden Sprung aus 150 m Entfernung glasklar lesbar!)
    // -----------------------------------------------------------------------
    const tbPalette = [colRed, colWhite, colBlue, colYellow];
    let tbCount = 0;
    for (const side of [-1, 1]) {
      let prevValid = null;
      for (let i = 0; i < sN; i += 4) {
        const p = sPts[i];
        const off = p.hw + 1.45;
        const px = p.x + p.nx * side * off;
        const pz = p.z + p.nz * side * off;

        // Startgatter, Finish-Gantry-Turm & Paddock-Einfahrt sauber aussparen!
        const nearStart = Math.abs(px) < 11.5 && pz > 28 && pz < 44;
        const nearGantry = Math.abs(px) < 11.0 && pz > -24 && pz < -12;
        const paddockGap = px > 4.5 && px < 14.0 && pz > -10 && pz < 18;
        if (nearStart || nearGantry || paddockGap) { prevValid = null; continue; }

        // Nicht in benachbarte SX-Bahnen ragen!
        if (minSplineDist2(px, pz, i) < (p.hw + 1.1) * (p.hw + 1.1)) { prevValid = null; continue; }

        const py = groundY(px, pz);
        const isOutCorner = p.bankDeg > 14 && (p.bankSign === side);
        const yaw = Math.atan2(p.tx, p.tz);

        // Flexibler weiss/gelber MX-Track-Stake mit orangem Warnkragen
        const stCol = (isOutCorner || ((i >> 2) & 1)) ? colWhite : colYellow;
        vfMxPropCyl(out, [px, py - 0.10, pz], [px, py + 1.12, pz], 0.055, 0.042, 6, stCol, 0.35, false);
        vfMxPropCyl(out, [px, py + 0.92, pz], [px, py + 1.10, pz], 0.058, 0.056, 6, colOrange, 0.45, false);

        // Gespanntes rot-weisses MX-Kursband zwischen benachbarten Stakes!
        if (prevValid) {
          const dSeg = Math.hypot(px - prevValid[0], pz - prevValid[2]);
          if (dSeg > 3.0 && dSeg < 16.5) {
            const ribCol = ((i >> 2) & 1) ? colRed : colWhite;
            const a0 = [prevValid[0] * s, (prevValid[1] + 0.84) * s, prevValid[2] * s];
            const a1 = [prevValid[0] * s, (prevValid[1] + 0.68) * s, prevValid[2] * s];
            const b0 = [px * s, (py + 0.84) * s, pz * s];
            const b1 = [px * s, (py + 0.68) * s, pz * s];
            vfMxPropQuad(out, a0, b0, b1, a1, ribCol, 0.25, 0.98);
          }
        }
        prevValid = [px, py, pz];

        // Pro Trackside A-Frame Racing Banners an Aussen-Berms, Start-/Zielgeraden & grossen Spruengen!
        if ((isOutCorner && (i % 12 === 0)) || (!p.sx && side === 1 && (i % 24 === 0))) {
          const bx = p.x + p.nx * side * (p.hw + 2.35);
          const bz = p.z + p.nz * side * (p.hw + 2.35);
          if (minSplineDist2(bx, bz, i) >= (p.hw + 2.2) * (p.hw + 2.2) && !(bx > 4 && bx < 16 && bz > -14 && bz < 22)) {
            const by = groundY(bx, bz);
            const bCol = (tbCount & 1) ? colRed : colOrange;
            vfMxPropBox(out, bx, by + 0.56, bz, 0.22, 0.96, 3.4, yaw, colDark, 0.14, 0.30);
            vfMxPropBox(out, bx, by + 0.74, bz, 0.26, 0.34, 3.22, yaw, bCol, 0.08, 0.42);
            vfMxPropBox(out, bx, by + 0.38, bz, 0.26, 0.30, 3.22, yaw, colWhite, 0.08, 0.38);
          }
        }

        // Gefaste Schaumstoff-Tuff-Blocks im SX-Infield & steilen Berms!
        if ((p.sx || p.bankDeg > 20) && (p.bankSign === side || p.sx)) {
          const tx = p.x + p.nx * side * (p.hw + 0.72);
          const tz = p.z + p.nz * side * (p.hw + 0.72);
          if (minSplineDist2(tx, tz, i) >= (p.hw + 0.5) * (p.hw + 0.5)) {
            const ty = groundY(tx, tz);
            const col = tbPalette[tbCount++ % tbPalette.length];
            vfMxPropBox(out, tx, ty + 0.10, tz, 0.66, 0.20, 1.56, yaw, colDark, 0.16, 0.18, 0.82);
            vfMxPropBox(out, tx, ty + 0.48, tz, 0.60, 0.62, 1.52, yaw, col, 0.28, 0.26, 0.98);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 8. Verwitterte Holz-Weidezaeune (Paddock-Rand & Canyon-Ausblicke)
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
    addFenceRun(58, -30, 58, 38, 4.2);       // Paddock-Ostzaun
    addFenceRun(18, -34, 58, -30, 4.4);      // Paddock-Nordzaun
    addFenceRun(-120, 128, -42, 134, 4.8);   // Sued-Canyon-Blick Richtung Duenen
    addFenceRun(72, -168, 128, -168, 4.8);   // FMX-Nordzaun

    // -----------------------------------------------------------------------
    // 9. Sandstein-Felsbloecke (strikt geerdet am Canyon-Fuss & auf flachen Mesa-Absaetzen - NIE schwebend an Steilwaenden!)
    // -----------------------------------------------------------------------
    let bCount = 0;
    for (let i = 0; i < 360 && bCount < 85; i++) {
      const a = (i * 2.3999632 + 0.7) % (Math.PI * 2);
      const r = 178 + vfMxHash2(i, 41) * 68;   // Canyon-Fuss / Vorland statt steiler Wand!
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      if (Math.abs(bx) > 304 || Math.abs(bz) > 304) continue;
      if (bx > 68 && bx < 256 && bz > -176 && bz < 162) continue;   // FMX Arena frei
      if (bx > -28 && bx < 66 && bz > -44 && bz < 56) continue;     // Paddock frei
      if (bx > -186 && bx < -162 && bz > 144 && bz < 262) continue; // Hillclimb-Fahrspur frei
      const bInfo = vfMxBoden(bx * s, bz * s);
      if (bInfo.onTrack || bInfo.mat === 1 || bInfo.mat === 4 || bInfo.mat === 5) continue;
      if (bInfo.ny < 0.88) continue;                                // Strikt nur auf flachem Boden/Terrassen (null Schwebefelsen!)
      if (minSplineDist2(bx, bz, -1) < 225) continue;               // Mind. 15 m von MX-Strecke!
      const sc = 1.05 + vfMxHash2(i, 61) * 2.10;
      vfMxPropBoulder(out, bx, bInfo.zM - sc * 0.34, bz, sc * 1.15, sc * 0.68, sc * 0.95, i + 17);
      bCount++;
    }
    // Zusaetzliche Fels-Cluster am Fuss des 32-Grad-Hillclimbs (tief eingebettet, kein Schweben!)
    for (let k = 0; k < 12; k++) {
      const hz = 152 + k * 7.8;
      const side = (k & 1) ? 1 : -1;
      const hx = -174 + side * (17.5 + vfMxHash2(k, 89) * 8.5);
      const hb = vfMxBoden(hx * s, hz * s);
      if (hb.ny < 0.74) continue;
      const sc = 1.15 + vfMxHash2(k, 97) * 1.65;
      vfMxPropBoulder(out, hx, hb.zM - sc * 0.44, hz, sc * 1.2, sc * 0.78, sc, 400 + k);
    }

    // -----------------------------------------------------------------------
    // 10. Kalifornisches Trockenbusch-/Sagebrush-Chaparral (natuerlich am Canyon-Fuss & Waldrand gruppiert)
    // -----------------------------------------------------------------------
    let sCount = 0;
    for (let i = 0; i < 420 && sCount < 140; i++) {
      const a = (i * 2.3999632 + 1.9) % (Math.PI * 2);
      const r = 138 + Math.sqrt(vfMxHash2(i, 107)) * 116;   // Schwerpunkt Canyon-Vorland & Waldrand (freie Rasenmitte sauber!)
      const sx = Math.cos(a) * r, sz = Math.sin(a) * r;
      if (Math.abs(sx) > 304 || Math.abs(sz) > 304) continue;
      if (sx > 70 && sx < 254 && sz > -172 && sz < 158) continue;
      if (sx > -26 && sx < 64 && sz > -40 && sz < 52) continue;
      const bInfo = vfMxBoden(sx * s, sz * s);
      if (bInfo.onTrack || bInfo.mat !== 0) continue;
      if (bInfo.ny < 0.86) continue;
      if (minSplineDist2(sx, sz, -1) < 196) continue; // mind. 14 m von Strecke
      const rad = 0.70 + vfMxHash2(i, 113) * 0.65;
      const hh = 0.55 + vfMxHash2(i, 127) * 0.48;
      vfMxPropScrub(out, sx, bInfo.zM, sz, rad, hh, 700 + i);
      sCount++;
    }

    return new Float32Array(out);
  }

  // ---- 8 x 8 Frustum-gecullte Terrain-Chunks + WebP PBR-Texturen + Batched Props hochladen ----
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
            const wy = b.z;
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
            const wRamp = biSample(D.wRampArr);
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

    const tex = vfMxTexturenBauen(gl, qual, fullTex);
    const propVerts = vfMxPropsBauen(D);
    const propVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, propVbo);
    gl.bufferData(gl.ARRAY_BUFFER, propVerts, gl.STATIC_DRAW);

    const prog = vfMxTerrainProg(gl, qual, fullTex);
    const propProg = vfMxPropProg(gl);

    const mx = {
      gl,
      prog,
      propProg,
      tex,
      sharedIbo,
      idxCount: ind.length,
      chunks,
      propVbo,
      propCount: (propVerts.length / 11) | 0,
      eb: new Float32Array(24),
    };
    if (typeof VF !== 'undefined' && VF) VF.mx = mx;
    return mx;
  }

  // ---- Pro Bild: 8 x 8 Frustum-geculltes PBR-Terrain + 1-Drawcall-Props (90 Hz Quest 3 & Mobil!) ----
  function vfMxCompoundMalen(gl, pv, auge) {
    if (typeof VF === 'undefined' || !VF) return;
    if (!VF.mx || VF.mx.gl !== gl) VF.mx = vfMxCompoundBauen(gl);
    const M = VF.mx;
    if (!M || !M.prog) return;

    const P = M.prog, u = P.u, T = M.tex;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
    if (u.m) gl.uniformMatrix4fv(u.m, false, P.pv);
    if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, u);
    if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
    if (u.regen) gl.uniform1f(u.regen, typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0);

    // PBR-Texturen binden (Einheit 1 bleibt strikt fuer OmegaSim-Schattenkarte reserviert!)
    const bindT = (unit, texObj, loc) => {
      if (!loc || !texObj) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texObj);
      gl.uniform1i(loc, unit);
    };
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

    const eb = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv, M.eb) : null;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const pidT = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(P.p) : 0;

    if (!gl2) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.sharedIbo);
      gl.enableVertexAttribArray(P.ap);
      gl.enableVertexAttribArray(P.an);
      gl.enableVertexAttribArray(P.ac);
      gl.enableVertexAttribArray(P.amt);
      if (P.atrk >= 0) gl.enableVertexAttribArray(P.atrk);
    }
    for (let i = 0; i < M.chunks.length; i++) {
      const ch = M.chunks[i];
      if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, ch.box)) continue;
      if (gl2) {
        vfGl2VaoHolen(gl, ch, pidT, () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.sharedIbo);
          gl.enableVertexAttribArray(P.ap);   gl.vertexAttribPointer(P.ap,   3, gl.FLOAT, false, 72, 0);
          gl.enableVertexAttribArray(P.an);   gl.vertexAttribPointer(P.an,   3, gl.FLOAT, false, 72, 12);
          gl.enableVertexAttribArray(P.ac);   gl.vertexAttribPointer(P.ac,   4, gl.FLOAT, false, 72, 24);
          gl.enableVertexAttribArray(P.amt);  gl.vertexAttribPointer(P.amt,  4, gl.FLOAT, false, 72, 40);
          if (P.atrk >= 0) { gl.enableVertexAttribArray(P.atrk); gl.vertexAttribPointer(P.atrk, 4, gl.FLOAT, false, 72, 56); }
        });
        gl.drawElements(gl.TRIANGLES, M.idxCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
        gl.vertexAttribPointer(P.ap,   3, gl.FLOAT, false, 72, 0);
        gl.vertexAttribPointer(P.an,   3, gl.FLOAT, false, 72, 12);
        gl.vertexAttribPointer(P.ac,   4, gl.FLOAT, false, 72, 24);
        gl.vertexAttribPointer(P.amt,  4, gl.FLOAT, false, 72, 40);
        if (P.atrk >= 0) gl.vertexAttribPointer(P.atrk, 4, gl.FLOAT, false, 72, 56);
        gl.drawElements(gl.TRIANGLES, M.idxCount, gl.UNSIGNED_SHORT, 0);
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
    if (P.qual) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.activeTexture(gl.TEXTURE0);

    // Alle AAA-3D-Props in 1 Drawcall!
    if (M.propProg && M.propVbo && M.propCount > 0) {
      const PP = M.propProg, pu = PP.u;
      gl.useProgram(PP.p);
      for (let i = 0; i < 16; i++) PP.pv[i] = pv[i];
      if (pu.m) gl.uniformMatrix4fv(pu.m, false, PP.pv);
      if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, pu);
      if (pu.aug && auge) gl.uniform3f(pu.aug, auge[0], auge[1], auge[2]);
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
    }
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
          }
        }
        if (typeof vfGl2VaoWeg === 'function') vfGl2VaoWeg(ctx, M);
        if (M.sharedIbo) ctx.deleteBuffer(M.sharedIbo);
        if (M.propVbo) ctx.deleteBuffer(M.propVbo);
        if (M.tex) {
          ['loam', 'loamN', 'grass', 'grassN', 'rock', 'rockN', 'sand', 'sandN', 'ramp', 'rampN'].forEach((k) => {
            if (M.tex[k]) ctx.deleteTexture(M.tex[k]);
          });
        }
        if (M.prog && M.prog.p) ctx.deleteProgram(M.prog.p);
        if (M.propProg && M.propProg.p) ctx.deleteProgram(M.propProg.p);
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
    for (let i = 0; i < pts.length; i += 6) {
      path += (i === 0 ? 'M' : 'L') + sx(pts[i].x) + ',' + sy(pts[i].z) + ' ';
    }
    path += 'Z';
    return '<svg class="tp-karte vf-mx-karte" viewBox="0 0 160 90" aria-hidden="true" focusable="false">'
      + '<rect x="0" y="0" width="160" height="90" rx="6" fill="#4c4a2b"/>'
      + '<rect x="2" y="2" width="156" height="86" rx="5" fill="none" stroke="#8a5a3a" stroke-width="3" opacity="0.55"/>'
      + '<ellipse cx="78" cy="70" rx="37" ry="11.5" fill="#d4b375" opacity="0.72"/>'
      + '<rect x="96" y="22" width="43" height="44" rx="5" fill="#7a4c2d" opacity="0.76"/>'
      + '<rect x="83" y="40" width="10" height="10" rx="1.5" fill="#a89e8c" opacity="0.72"/>'
      + '<path d="' + path + '" fill="none" stroke="#5e361c" stroke-width="5.0" stroke-linejoin="round"/>'
      + '<path d="' + path + '" fill="none" stroke="#c8834d" stroke-width="2.0" stroke-linejoin="round"/>'
      + '<rect x="101" y="30" width="4" height="8" rx="1" fill="#f97316"/>'
      + '<rect x="111" y="29" width="4.5" height="9" rx="1" fill="#f97316"/>'
      + '<rect x="122" y="28" width="5" height="10" rx="1" fill="#f97316"/>'
      + '<line x1="76" y1="41" x2="84" y2="41" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="2 1.5"/>'
      + '</svg>';
  }
