  // =========================================================================
  // OPEN MX FREESTYLE & MOTOCROSS COMPOUND (650 x 650 m, 4 Zonen, 90 Hz VR)
  // =========================================================================
  // Offene MX-vs-ATV-artige Sandbox (frei:mx_compound, massstab: 1.845, offen: true - kein Abseits-Bremsen!):
  //   - 512 x 512 Hoehenfeld (~1,27 m Raster) + 6-Belag-Karte deterministisch in < 50 ms erzeugt:
  //       0 = Wiese/Gras, 1 = Lehm/Hardpack MX-Strecke, 2 = tiefer Duenensand,
  //       3 = dunkler Waldboden/Loam, 4 = FMX-Stahlrampe, 5 = Schotter-Paddock
  //   - Zone A (Mitte): Paddock mit 3 Team-Zelten, 12-Gate-Startanlage, Ziellinie/Gantry (Rundenzeit auf MX-Kurs!)
  //   - Zone B (~1,4 km MX + SX Infield): 16-26 m Tabletops, Double/Triple-Rhythm, Step-Up/Step-Down-Mesa,
  //       12-Wellen-Whoops, 25°-38° Anlieger-Berms, kompaktes SX-Infield mit Tuff-Blocks
  //   - Zone C (FMX Freestyle Arena): 3 gestufte Stahl-FMX-Rampen (18 m / 25 m / 35 m Gaps, 38°-44°),
  //       Hip-Jump, natuerliche Quarterpipe-Wand & Canyon Step-Up
  //   - Zone D (Duenen, Bowls & 32°-Hillclimb): offene Sandduenen, Freeride-Bowls, 32°-Steilhang & Wald-Enduro-Loop
  //   - 8 x 8 Frustum-gecullte Terrain-Chunks + 1 Batched-VBO fuer alle gefasten 3D-Props (90 Hz Quest 3 Multiview & Mobil!)

  const VF_MX_MASSSTAB = 1.845;
  const VF_MX_SIZE_M = 650;
  const VF_MX_HALF_M = VF_MX_SIZE_M * 0.5;   // +-325 m
  const VF_MX_GRID = 512;                    // 512 x 512 Hoehenfeld (~1,272 m je Zelle)
  const VF_MX_CHUNKS = 8;                    // 8 x 8 = 64 Frustum-gecullte Terrain-Chunks

  const VF_MX_BELAEGE = [
    { id: 'gras',     name: 'Wiese',      muMx: 0.94, muStreet: 0.58, drag: 0.018, dustCol: [0.42, 0.36, 0.24] },
    { id: 'lehm',     name: 'MX-Lehm',    muMx: 1.16, muStreet: 0.70, drag: 0.008, dustCol: [0.64, 0.44, 0.28] },
    { id: 'sand',     name: 'Dünensand',  muMx: 0.88, muStreet: 0.46, drag: 0.044, dustCol: [0.82, 0.71, 0.50] },
    { id: 'loam',     name: 'Waldboden',  muMx: 1.05, muStreet: 0.54, drag: 0.022, dustCol: [0.36, 0.26, 0.18] },
    { id: 'rampe',    name: 'FMX-Rampe',  muMx: 1.18, muStreet: 0.96, drag: 0.004, dustCol: [0.55, 0.50, 0.44] },
    { id: 'schotter', name: 'Paddock',    muMx: 1.02, muStreet: 0.66, drag: 0.014, dustCol: [0.66, 0.62, 0.56] },
  ];

  // Deterministische Hilfsfunktionen (schnell, allokationsarm)
  function vfMxSmooth(t) {
    const c = t <= 0 ? 0 : (t >= 1 ? 1 : t);
    return c * c * (3 - 2 * c);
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

  // ---- Zone B: ~1,42 km Outdoor MX + Compact SX Infield Kontrollpunkte (Meter, null Selbstueberschneidungen!) ----
  const VF_MX_CTRL = [
    [0, 46],       // 0: 12-Gate Startgerade (Blick Nord -Z)
    [0, -18],      // 1: Start/Ziel-Gantry + Finish-Tabletop
    [0, -104],     // 2: Holeshot + 20-m-Tabletop #1
    [-18, -172],   // 3: 34-Grad-Anlieger Berm #1
    [-96, -184],   // 4: Double / Triple Rhythm Lane
    [-178, -166],  // 5: Nordwest-Roller
    [-218, -112],  // 6: 36-Grad-Anlieger Berm #2
    [-216, -30],   // 7: 12-Wellen-Whoops (66 m lang!)
    [-196, 36],    // 8: 32-Grad-Berm #3 Richtung SX-Infield
    [-148, 30],    // 9: SX-Infield Einstieg (16-m-Tabletop)
    [-144, -40],   // 10: SX 38-Grad-Hairpin Berm #4 (Tuff-Blocks)
    [-96, -86],    // 11: SX Camelback Double
    [-56, -114],   // 12: SX 38-Grad-Hairpin Berm #5 (Tuff-Blocks)
    [-54, -42],    // 13: SX Dragonback / Rhythm
    [-82, 18],     // 14: SX 35-Grad-Berm #6
    [-108, 82],    // 15: 26-m-Mega-Tabletop #2 (Sued-Ridge!)
    [-46, 108],    // 16: 18-m-Step-Up auf die Mesa (+5,0 m!)
    [22, 106],     // 17: Mesa-Gipfel 34-Grad-Anlieger Berm #7
    [52, 74],      // 18: Step-Down-Drop (-5,0 m ins Tal!)
    [16, 68],      // 19: Einlenken auf Startgerade
  ];

  // Zone C: 3 gestufte FMX-Stahl-Rampen (18 m / 25 m / 35 m Gaps, 38°-44°) + Landehuegel
  const VF_MX_FMX_RAMPS = [
    { name: 'fmx18', x: 106, z0: -104, len: 10.5, w: 5.2, h: 3.15, angDeg: 38, gap: 18, landW: 16, landH: 3.45, landLen: 22 },
    { name: 'fmx25', x: 152, z0: -112, len: 12.2, w: 5.6, h: 4.15, angDeg: 41, gap: 25, landW: 18, landH: 4.50, landLen: 26 },
    { name: 'fmx35', x: 202, z0: -122, len: 14.2, w: 6.2, h: 5.35, angDeg: 44, gap: 35, landW: 22, landH: 5.70, landLen: 30 },
  ];

  // Glatte, C1-stetige Sprungprofile entlang Strecken-Bogenlaenge s (Meter)
  function vfMxTabletop(s, s0, upL, deckL, dnL, h) {
    const d = s - s0;
    if (d <= 0 || d >= upL + deckL + dnL) return 0;
    if (d < upL) {
      const u = d / upL;
      // Klothoiden-aehnlicher sanfter Uebergang in steilere Absprunglippe
      return h * (0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, 1.15)));
    }
    if (d < upL + deckL) return h;
    const u = (d - upL - deckL) / dnL;
    return h * (0.5 + 0.5 * Math.cos(Math.PI * u));
  }
  function vfMxKicker(s, s0, upL, dnL, h) {
    const d = s - s0;
    if (d <= 0 || d >= upL + dnL) return 0;
    if (d < upL) {
      const u = d / upL;
      return h * (0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, 1.22)));
    }
    const u = (d - upL) / dnL;
    return h * (0.5 + 0.5 * Math.cos(Math.PI * u));
  }

  // Geschlossene Catmull-Rom-Mittellinie der MX-Strecke (~1,42 km, ~580 Stuetzpunkte)
  function vfMxSplineBauen() {
    const C = VF_MX_CTRL, nC = C.length, sub = 24;
    const raw = [];
    for (let i = 0; i < nC; i++) {
      const p0 = C[(i - 1 + nC) % nC], p1 = C[i], p2 = C[(i + 1) % nC], p3 = C[(i + 2) % nC];
      for (let k = 0; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        raw.push({ x, z, s: 0, tx: 0, tz: -1, nx: 1, nz: 0, curv: 0, hBase: 0, hw: 4.8, bankSign: 0, bankDeg: 0, sx: false });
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

    // Kruemmung berechnen -> automatische 25°-38° Anlieger-Berms an der Kurvenaussenseite!
    for (let i = 0; i < N; i++) {
      const a = raw[(i - 3 + N) % N], b = raw[(i + 3) % N];
      const ds = Math.max(2, Math.hypot(b.x - a.x, b.z - a.z));
      const cross = a.tx * b.tz - a.tz * b.tx;   // + = Rechtskurve (Aussen = links, -n), - = Linkskurve (Aussen = rechts, +n)
      const k = cross / ds;
      raw[i].curv = k;
    }
    // Kruemmung weich glaetten
    const sm = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let acc = 0;
      for (let d = -5; d <= 5; d++) acc += raw[(i + d + N) % N].curv;
      sm[i] = acc / 11;
    }

    // Strecken-Features als Anteil u = s / totalS sauber auf die 1,4 km Runde verteilen!
    for (let i = 0; i < N; i++) {
      const p = raw[i], s = p.s, u = s / totalS;
      p.curv = sm[i];
      const absK = Math.abs(p.curv);
      // SX-Infield-Bereich (Kontrollpunkte 9..15): enger (hw = 4.3 m), steilere Berms bis 38 Grad!
      p.sx = (u >= 0.44 && u <= 0.72);
      p.hw = p.sx ? 4.35 : 4.90;
      if (absK > 0.0085) {
        const bankF = vfMxSmooth((absK - 0.0085) / 0.022);
        // Aussenbank: bei Linkskurve (curv < 0) ist aussen +nx (rechts), bei Rechtskurve (curv > 0) ist aussen -nx (links)
        p.bankSign = p.curv < 0 ? 1 : -1;
        p.bankDeg = (p.sx ? 37.5 : 33.0) * bankF;
      }

      // Hoehenprofil entlang der MX-Runde (m):
      let h = 0;
      // 1. Finish-Line Tabletop (16 m) kurz vor/unter dem Gantry (s ~ 36..62 m)
      h += vfMxTabletop(s, 36, 7.5, 9.0, 9.5, 2.75);
      // 2. 20 m Tabletop #1 auf der Holeshot-Geraden (s ~ 92..126 m)
      h += vfMxTabletop(s, 92, 9.0, 12.0, 12.0, 3.65);
      // 3. Double / Triple Rhythm Lane auf der Nordgeraden (s ~ 218..315 m)
      h += vfMxKicker(s, 218, 6.2, 5.2, 2.35);
      h += vfMxKicker(s, 238, 5.5, 6.5, 2.15);   // 14 m Double Landing / Launch
      h += vfMxKicker(s, 268, 7.4, 6.0, 2.95);   // Triple Launch
      h += vfMxKicker(s, 294, 6.5, 8.5, 2.70);   // 22 m Triple Landing!
      // 4. 12-Wellen-Whoops auf der Westgeraden (s ~ 432..498 m -> 66 m lang, 12 rhythmische Wellen!)
      if (s >= 432 && s <= 498) {
        const uw = (s - 432) / 66;
        const env = vfMxSmooth(uw * 10) * vfMxSmooth((1 - uw) * 10);
        h += env * 0.72 * (0.5 - 0.5 * Math.cos(uw * 12 * Math.PI * 2));
      }
      // 5. SX-Infield: 16 m SX Tabletop (s ~ 572..602 m)
      h += vfMxTabletop(s, 572, 7.2, 9.5, 9.5, 3.10);
      // 6. SX Camelback Double (s ~ 678..724 m)
      h += vfMxKicker(s, 678, 6.4, 5.4, 2.55);
      h += vfMxKicker(s, 702, 5.6, 7.2, 2.40);
      // 7. SX Dragonback / Roller Rhythm (s ~ 792..842 m)
      if (s >= 792 && s <= 842) {
        const ud = (s - 792) / 50;
        const env = vfMxSmooth(ud * 7) * vfMxSmooth((1 - ud) * 7);
        h += env * (1.35 * ud + 0.45 * Math.sin(ud * 5 * Math.PI * 2));
      }
      // 8. 26 m Mega Tabletop #2 auf der Sued-Ridge (s ~ 935..982 m -> riesige MotoWhips!)
      h += vfMxTabletop(s, 935, 11.0, 16.5, 14.5, 4.65);
      // 9. Natural Mesa Plateau: 18 m Step-Up (s ~ 1038) -> Mesa (+5,0 m, s ~ 1068..1192) -> Step-Down-Drop (s ~ 1205)!
      if (s >= 1020 && s <= 1250) {
        const upM = vfMxSmooth((s - 1022) / 22);
        const dnM = 1 - vfMxSmooth((s - 1196) / 36);
        const mesa = 5.0 * upM * dnM;
        // Kicker-Lippe vor dem Step-Up & kleiner Absprung am Step-Down
        const lipUp = vfMxKicker(s, 1018, 9.0, 6.0, 1.45);
        const lipDn = vfMxKicker(s, 1184, 7.0, 8.0, 0.95);
        h += mesa + lipUp + lipDn;
      }
      p.hBase = h;
    }

    return { pts: raw, totalS };
  }

  // ---- Zone D: Aeusserer Wald-Enduro-Loop (dunkler Waldboden mat=3 entlang Tal-Auslaeufer) ----
  function vfMxEnduroBauen() {
    const N = 160, pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = 248 + Math.sin(a * 3 + 0.4) * 14 + Math.cos(a * 5 - 0.8) * 8;
      pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
    return pts;
  }

  // ---- Kern: 512 x 512 Hoehenfeld + 6-Belag-Karte in getrennten Zonen-Paessen (< 35 ms auch im Kaltstart!) ----
  let vfMxCacheDaten = null;

  function vfMxPassBasis(G, stepM, halfM, baseNoise, midNoise, NG, heightM) {
    const nScale = (NG - 1) / (G - 1);
    const rLim2 = 252 * 252, invRim = 1 / 68;
    for (let iz = 0; iz < G; iz++) {
      const mz = -halfM + iz * stepM, mz2 = mz * mz, rowOff = iz * G;
      const nzF = iz * nScale, nz0 = nzF | 0, nz1 = nz0 < NG - 1 ? nz0 + 1 : nz0, nfz = nzF - nz0, omfz = 1 - nfz;
      const nRow0 = nz0 * NG, nRow1 = nz1 * NG;
      for (let ix = 0; ix < G; ix++) {
        const mx = -halfM + ix * stepM;
        const nxF = ix * nScale, nx0 = nxF | 0, nx1 = nx0 < NG - 1 ? nx0 + 1 : nx0, nfx = nxF - nx0;
        const b00 = baseNoise[nRow0 + nx0], b01 = baseNoise[nRow1 + nx0];
        const nLo = (b00 + (baseNoise[nRow0 + nx1] - b00) * nfx) * omfz + (b01 + (baseNoise[nRow1 + nx1] - b01) * nfx) * nfz;
        const r2 = mx * mx + mz2;
        if (r2 <= rLim2) {
          heightM[rowOff + ix] = (nLo - 0.5) * 1.15;
        } else {
          const m00 = midNoise[nRow0 + nx0], m01 = midNoise[nRow1 + nx0];
          const nMid = (m00 + (midNoise[nRow0 + nx1] - m00) * nfx) * omfz + (m01 + (midNoise[nRow1 + nx1] - m01) * nfx) * nfz;
          let rimT = (Math.sqrt(r2) - 252) * invRim;
          rimT = rimT >= 1 ? 1 : rimT * rimT * (3 - 2 * rimT);
          heightM[rowOff + ix] = (nLo - 0.5) * 1.15 * (1 - rimT * 0.5) + rimT * (22.0 + 18.0 * nLo + 4.5 * nMid);
        }
      }
    }
  }

  function vfMxPassDuenen(G, stepM, halfM, heightM, matArr) {
    const ix0 = Math.max(0, Math.floor((-124 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((112 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((122 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((268 + halfM) / stepM));
    const rMax2 = 285 * 285;
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, mz2 = mz * mz, rowOff = iz * G;
      let a = (mz - 122) * (1 / 22); a = a <= 0 ? 0 : (a >= 1 ? 1 : a * a * (3 - 2 * a));
      let b = (268 - mz) * (1 / 24); b = b <= 0 ? 0 : (b >= 1 ? 1 : b * b * (3 - 2 * b));
      const mzA = a * b;
      if (mzA <= 0.005) continue;
      const dz1 = mz - 196, dz12 = dz1 * dz1;
      const dz2 = mz - 190, dz22 = dz2 * dz2;
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        if (mx * mx + mz2 >= rMax2) continue;
        let ax = (mx + 124) * (1 / 22); ax = ax <= 0 ? 0 : (ax >= 1 ? 1 : ax * ax * (3 - 2 * ax));
        let bx = (112 - mx) * (1 / 22); bx = bx <= 0 ? 0 : (bx >= 1 ? 1 : bx * bx * (3 - 2 * bx));
        const dMask = ax * bx * mzA;
        if (dMask <= 0.01) continue;
        const w1 = Math.sin(mx * 0.055 + mz * 0.032) * 3.8 + Math.cos(mz * 0.072 - mx * 0.024) * 2.6;
        const lipS = Math.sin(mx * 0.09 - mz * 0.08);
        let bowlH = 0;
        const d12 = (mx + 42) * (mx + 42) + dz12;
        if (d12 < 1600) {
          const b1 = Math.sqrt(d12), u = b1 * (1 / 36);
          if (u < 0.72) bowlH -= 2.6 * (1 - (u * (1 / 0.72)) * (u * (1 / 0.72)));
          else {
            let s1 = (u - 0.72) * (1 / 0.28); s1 = s1 >= 1 ? 1 : s1 * s1 * (3 - 2 * s1);
            let s2 = (b1 - 34) * (1 / 6); s2 = s2 <= 0 ? 0 : (s2 >= 1 ? 1 : s2 * s2 * (3 - 2 * s2));
            bowlH += 6.8 * s1 * (1 - s2);
          }
        }
        const d22 = (mx - 46) * (mx - 46) + dz22;
        if (d22 < 1600) {
          const b2 = Math.sqrt(d22), u = b2 * (1 / 36);
          if (u < 0.72) bowlH -= 2.6 * (1 - (u * (1 / 0.72)) * (u * (1 / 0.72)));
          else {
            let s1 = (u - 0.72) * (1 / 0.28); s1 = s1 >= 1 ? 1 : s1 * s1 * (3 - 2 * s1);
            let s2 = (b2 - 34) * (1 / 6); s2 = s2 <= 0 ? 0 : (s2 >= 1 ? 1 : s2 * s2 * (3 - 2 * s2));
            bowlH += 6.8 * s1 * (1 - s2);
          }
        }
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - dMask) + (2.8 + w1 + (lipS > 0 ? lipS * 2.4 : 0) + bowlH) * dMask;
        if (dMask > 0.35) matArr[idx] = 2;
      }
    }
  }

  function vfMxPassHillclimb(G, stepM, halfM, heightM, matArr, rutArr) {
    const ix0 = Math.max(0, Math.floor((-222 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((-126 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((140 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((274 + halfM) / stepM));
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const hcZ = vfMxSmooth((mz - 140) / 14) * vfMxSmooth((274 - mz) / 18);
      if (hcZ <= 0.005) continue;
      const climbU = Math.max(0, Math.min(1, (mz - 150) / 62));
      const descentU = Math.max(0, Math.min(1, (mz - 224) / 38));
      const ridgeProfile = climbU < 1
        ? (34.4 * climbU * (0.94 + 0.06 * Math.sin(climbU * Math.PI * 5)))
        : (34.4 * (1 - vfMxSmooth(descentU) * 0.45));
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        const hcM = vfMxSmooth((mx + 222) / 22) * vfMxSmooth((-126 - mx) / 22) * hcZ;
        if (hcM <= 0.01) continue;
        const rutCh = Math.abs(mx + 174) < 8 ? (-0.28 * Math.cos((mx + 174) * 1.4)) : 0;
        const idx = rowOff + ix;
        const nh = (ridgeProfile + rutCh) * hcM + heightM[idx] * (1 - hcM);
        if (nh > heightM[idx]) heightM[idx] = nh;
        if (hcM > 0.32 && Math.abs(mx + 174) < 16) {
          matArr[idx] = climbU > 0.65 ? 2 : 3;
          const rr = (hcM * 170) | 0;
          if (rr > rutArr[idx]) rutArr[idx] = rr;
        }
      }
    }
  }

  function vfMxPassFmxArena(G, stepM, halfM, heightM, matArr, rutArr) {
    const invS = 1 / stepM;
    const arenaBase = 0.25;
    // 1. Arena-Boden eben glaetten (schneller AABB-Pass)
    const ax0 = Math.max(0, Math.floor((74 + halfM) * invS)), ax1 = Math.min(G - 1, Math.ceil((252 + halfM) * invS));
    const az0 = Math.max(0, Math.floor((-172 + halfM) * invS)), az1 = Math.min(G - 1, Math.ceil((160 + halfM) * invS));
    for (let iz = az0; iz <= az1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      let fz = (mz + 172) * (1 / 14); fz = fz <= 0 ? 0 : (fz >= 1 ? 1 : fz * fz * (3 - 2 * fz));
      let fz2 = (160 - mz) * (1 / 14); fz2 = fz2 <= 0 ? 0 : (fz2 >= 1 ? 1 : fz2 * fz2 * (3 - 2 * fz2));
      const mzA = fz * fz2;
      if (mzA <= 0.005) continue;
      for (let ix = ax0; ix <= ax1; ix++) {
        const mx = -halfM + ix * stepM;
        let fx = (mx - 74) * (1 / 12); fx = fx <= 0 ? 0 : (fx >= 1 ? 1 : fx * fx * (3 - 2 * fx));
        let fx2 = (252 - mx) * (1 / 14); fx2 = fx2 <= 0 ? 0 : (fx2 >= 1 ? 1 : fx2 * fx2 * (3 - 2 * fx2));
        const m = fx * fx2 * mzA;
        if (m <= 0.01) continue;
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - m) + arenaBase * m;
        if (m > 0.45) matArr[idx] = 1;
      }
    }
    // 2. 3 gestufte FMX-Stahl-Rampen (18 m / 25 m / 35 m) + Landehuegel jeweils nur in ihrer engen AABB!
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const hw = R.w * 0.5;
      const rx0 = Math.max(0, Math.floor((R.x - hw - 1.5 + halfM) * invS)), rx1 = Math.min(G - 1, Math.ceil((R.x + hw + 1.5 + halfM) * invS));
      const rz0 = Math.max(0, Math.floor((R.z0 - 1.2 + halfM) * invS)), rz1 = Math.min(G - 1, Math.ceil((R.z0 + R.len + 1.2 + halfM) * invS));
      for (let iz = rz0; iz <= rz1; iz++) {
        const mz = -halfM + iz * stepM, dzR = mz - R.z0, rowOff = iz * G;
        const u = Math.max(0, Math.min(1, dzR / R.len));
        const rampH = dzR <= R.len ? (R.h * Math.pow(u, 1.62)) : (R.h * Math.max(0, 1 - (dzR - R.len) / 1.2));
        const rutV = (u * 255) | 0;
        for (let ix = rx0; ix <= rx1; ix++) {
          const dxR = Math.abs(-halfM + ix * stepM - R.x);
          const latM = 1 - vfMxSmooth((dxR - hw) / 1.4);
          if (latM <= 0.01) continue;
          const idx = rowOff + ix, rh = arenaBase + rampH * latM;
          if (rh > heightM[idx]) heightM[idx] = rh;
          if (dxR <= hw + 0.1 && dzR >= 0 && dzR <= R.len) { matArr[idx] = 4; rutArr[idx] = rutV; }
        }
      }
      const zLand0 = R.z0 + R.len + R.gap, halfLW = R.landW * 0.5;
      const lx0 = Math.max(0, Math.floor((R.x - halfLW - 5 + halfM) * invS)), lx1 = Math.min(G - 1, Math.ceil((R.x + halfLW + 5 + halfM) * invS));
      const lz0 = Math.max(0, Math.floor((zLand0 - 6 + halfM) * invS)), lz1 = Math.min(G - 1, Math.ceil((zLand0 + R.landLen + 4 + halfM) * invS));
      for (let iz = lz0; iz <= lz1; iz++) {
        const dzL = -halfM + iz * stepM - zLand0, rowOff = iz * G;
        let profL = 0;
        if (dzL < 0) profL = vfMxSmooth((dzL + 6.0) / 6.0);
        else if (dzL < 3.5) profL = 1.0;
        else profL = 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, (dzL - 3.5) / (R.landLen - 3.5)));
        if (profL <= 0.005) continue;
        for (let ix = lx0; ix <= lx1; ix++) {
          const latL = 1 - vfMxSmooth((Math.abs(-halfM + ix * stepM - R.x) - halfLW) / 5.0);
          if (latL <= 0.01) continue;
          const idx = rowOff + ix, lH = arenaBase + R.landH * profL * latL;
          if (lH > heightM[idx]) {
            heightM[idx] = lH;
            if (latL > 0.35 && profL > 0.12) { matArr[idx] = 3; rutArr[idx] = (profL * 150) | 0; }
          }
        }
      }
    }
    // 3. FMX Hip-Jump (enge AABB)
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
          const hh = arenaBase + 3.4 * u * Math.sqrt(u) * lat;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (lat > 0.5) matArr[idx] = 4;
        } else if (hAlong >= 2 && hAlong < 18 && hCross > -10 && hCross < 14) {
          const uA = 1 - Math.abs(hAlong - 9.5) / 8.5, uC = vfMxSmooth((hCross + 6) / 14);
          const hipH = 3.8 * Math.max(0, uA) * (1 - uC * 0.85);
          if (hipH > 0.2) { const hh = arenaBase + hipH; if (hh > heightM[idx]) heightM[idx] = hh; matArr[idx] = 3; }
        }
      }
    }
    // 4. Natuerliche Quarterpipe-Wand (enge AABB)
    const qx0 = Math.max(0, Math.floor((208 + halfM) * invS)), qx1 = Math.min(G - 1, Math.ceil((246 + halfM) * invS));
    const qz0 = Math.max(0, Math.floor((40 + halfM) * invS)), qz1 = Math.min(G - 1, Math.ceil((116 + halfM) * invS));
    for (let iz = qz0; iz <= qz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const qpZ = vfMxSmooth((mz - 40) / 12) * vfMxSmooth((116 - mz) / 12);
      if (qpZ <= 0.01) continue;
      for (let ix = qx0; ix <= qx1; ix++) {
        const mx = -halfM + ix * stepM;
        const uQ = Math.max(0, Math.min(1, (mx - 208) / 17));
        const backQ = 1 - vfMxSmooth((mx - 226) / 18);
        const qpH = 7.8 * uQ * uQ * backQ * qpZ;
        if (qpH > 0.1) {
          const idx = rowOff + ix, hh = arenaBase + qpH;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (qpZ > 0.4 && mx < 229) { matArr[idx] = 1; rutArr[idx] = (uQ * 200) | 0; }
        }
      }
    }
    // 5. Canyon Step-Up (enge AABB)
    const cx0 = Math.max(0, Math.floor((138 + halfM) * invS)), cx1 = Math.min(G - 1, Math.ceil((182 + halfM) * invS));
    const cz0 = Math.max(0, Math.floor((58 + halfM) * invS)), cz1 = Math.min(G - 1, Math.ceil((150 + halfM) * invS));
    for (let iz = cz0; iz <= cz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      for (let ix = cx0; ix <= cx1; ix++) {
        const mx = -halfM + ix * stepM;
        const cLat = vfMxSmooth((mx - 138) / 10) * vfMxSmooth((182 - mx) / 10);
        if (cLat <= 0.01) continue;
        const idx = rowOff + ix;
        if (mz <= 78) {
          const uk = Math.max(0, Math.min(1, (mz - 60) / 13));
          const kH = mz <= 73 ? (3.6 * uk * Math.sqrt(uk)) : (3.6 * Math.max(0, 1 - (mz - 73) / 5));
          const hh = arenaBase + kH * cLat;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (cLat > 0.5 && mz >= 60 && mz <= 73) matArr[idx] = 4;
        } else if (mz < 102) {
          heightM[idx] -= 2.4 * Math.sin(((mz - 78) / 24) * Math.PI) * cLat;
        } else {
          const pH = 6.5 * vfMxSmooth((mz - 102) / 10) * (1 - vfMxSmooth((mz - 134) / 16)) * cLat;
          const hh = arenaBase + pH;
          if (hh > heightM[idx]) heightM[idx] = hh;
          if (cLat > 0.35) matArr[idx] = 3;
        }
      }
    }
  }

  function vfMxPassPaddock(G, stepM, halfM, heightM, matArr, rutArr) {
    const ix0 = Math.max(0, Math.floor((12 + halfM) / stepM));
    const ix1 = Math.min(G - 1, Math.ceil((56 + halfM) / stepM));
    const iz0 = Math.max(0, Math.floor((-30 + halfM) / stepM));
    const iz1 = Math.min(G - 1, Math.ceil((42 + halfM) / stepM));
    for (let iz = iz0; iz <= iz1; iz++) {
      const mz = -halfM + iz * stepM, rowOff = iz * G;
      const pz = vfMxSmooth((mz + 30) / 5) * vfMxSmooth((42 - mz) / 5);
      for (let ix = ix0; ix <= ix1; ix++) {
        const mx = -halfM + ix * stepM;
        const pM = vfMxSmooth((mx - 12) / 5) * vfMxSmooth((56 - mx) / 5) * pz;
        if (pM <= 0.01) continue;
        const idx = rowOff + ix;
        heightM[idx] = heightM[idx] * (1 - pM) + 0.18 * pM;
        if (pM > 0.45) { matArr[idx] = 5; rutArr[idx] = 40; }
      }
    }
  }

  function vfMxPassEnduro(G, stepM, halfM, enduro, heightM, matArr, rutArr) {
    const eN = enduro.length, pad = 3.5, invStep = 1 / stepM;
    const minD2 = new Float32Array(G * G);
    const touched = new Int32Array(28000);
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
          if (d2 >= 11.56) continue;
          const idx = rowOff + ix, prev = minD2[idx];
          if (prev === 0) { minD2[idx] = d2 + 1e-5; if (tCnt < touched.length) touched[tCnt++] = idx; }
          else if (d2 + 1e-5 < prev) minD2[idx] = d2 + 1e-5;
        }
      }
    }
    for (let k = 0; k < tCnt; k++) {
      const idx = touched[k], d2 = minD2[idx];
      const em = 1 - vfMxSmooth((Math.sqrt(d2) - 2.0) / 1.4);
      heightM[idx] -= em * 0.22;
      if (em > 0.35 && matArr[idx] === 0) {
        matArr[idx] = 3;
        const rr = (em * 180) | 0;
        if (rr > rutArr[idx]) rutArr[idx] = rr;
      }
    }
  }

  function vfMxPassMxTrack(G, stepM, halfM, sPts, heightM, matArr, rutArr) {
    const sN = sPts.length, pad = 9.8, invStep = 1 / stepM, N2 = G * G;
    const bestD2 = new Float32Array(N2);
    const bestSi = new Int16Array(N2);
    const bestU = new Float32Array(N2);
    const touched = new Int32Array(65536);
    let tCnt = 0;

    // Direktes Segment-Stamping in die engen AABBs + kompakte Liste aller getroffenen Zellen!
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
          if (d2 >= 96.0) continue;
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

    // Nur die ~22.000 getroffenen Streckenzellen aktualisieren (statt aller 262.144!)
    for (let k = 0; k < tCnt; k++) {
      const idx = touched[k], si = bestSi[idx];
      const iz = (idx / G) | 0, ix = idx - iz * G;
      const mx = -halfM + ix * stepM, mz = -halfM + iz * stepM;
      const u = bestU[idx];
      const a = sPts[si], b = sPts[(si + 1) % sN];
      const bestHw = a.hw + (b.hw - a.hw) * u;
      const bestD = Math.sqrt(bestD2[idx]);
      if (bestD >= bestHw + 4.8) continue;

      const px = a.x + (b.x - a.x) * u, pz = a.z + (b.z - a.z) * u;
      const nx = a.nx + (b.nx - a.nx) * u, nz = a.nz + (b.nz - a.nz) * u;
      const bestQ = ((mx - px) * nx + (mz - pz) * nz) / (Math.sqrt(nx * nx + nz * nz) || 1);
      const bestH = a.hBase + (b.hBase - a.hBase) * u;
      const bestBankDeg = a.bankDeg + (b.bankDeg - a.bankDeg) * u;
      let tb = (bestD - bestHw) * (1 / 4.8);
      const trackBlend = 1 - (tb <= 0 ? 0 : (tb >= 1 ? 1 : tb * tb * (3 - 2 * tb)));

      let bermH = 0;
      if (bestBankDeg > 1.5 && a.bankSign !== 0) {
        const outSide = bestQ * a.bankSign;
        if (outSide > -1.0) {
          const bu = Math.max(0, Math.min(1, (outSide + 1.0) / (bestHw + 1.4)));
          const tanB = Math.tan(bestBankDeg * 0.01745329);
          let bd = outSide > bestHw ? (outSide - bestHw) * (1 / 4.2) : 0;
          const backDrop = bd <= 0 ? 1 : (bd >= 1 ? 0 : 1 - bd * bd * (3 - 2 * bd));
          bermH = tanB * (bestHw * 0.52) * bu * Math.sqrt(bu) * backDrop;
        }
      }
      let rutDip = 0;
      if (bestD < bestHw) {
        const qr = (Math.abs(bestQ) - bestHw * 0.35) * (1 / 0.65);
        const q2 = qr * qr;
        if (q2 < 4.0) rutDip = -0.06 * Math.exp(-q2);
      }
      const trH = 0.16 + bestH + bermH + rutDip;
      heightM[idx] = heightM[idx] * (1 - trackBlend) + trH * trackBlend;
      if (bestD < bestHw + 0.9) {
        matArr[idx] = 1;
        const rr = ((1 - Math.min(1, bestD / bestHw) * 0.55) * 235) | 0;
        if (rr > rutArr[idx]) rutArr[idx] = rr;
      }
    }
  }

  function vfMxTerrainDatenBauen() {
    if (vfMxCacheDaten) return vfMxCacheDaten;
    const G = VF_MX_GRID, N2 = G * G;
    const heightM = new Float32Array(N2);
    const matArr = new Uint8Array(N2);
    const rutArr = new Uint8Array(N2);
    const stepM = VF_MX_SIZE_M / (G - 1);
    const halfM = VF_MX_HALF_M;

    // 64 x 64 Vorberechnung des grossflaechigen Tal-/Huegel-Rauschens (~3 ms!)
    const NG = 64, nStep = VF_MX_SIZE_M / (NG - 1);
    const baseNoise = new Float32Array(NG * NG);
    const midNoise = new Float32Array(NG * NG);
    for (let j = 0; j < NG; j++) {
      const mz = -halfM + j * nStep, ro = j * NG;
      for (let i = 0; i < NG; i++) {
        const mx = -halfM + i * nStep;
        baseNoise[ro + i] = vfMxFbm(mx * 0.0085 + 7.1, mz * 0.0085 - 3.4);
        midNoise[ro + i] = vfMxNoise2(mx * 0.032 - 5.2, mz * 0.032 + 9.8);
      }
    }

    const spline = vfMxSplineBauen();
    const enduro = vfMxEnduroBauen();

    vfMxPassBasis(G, stepM, halfM, baseNoise, midNoise, NG, heightM);
    vfMxPassDuenen(G, stepM, halfM, heightM, matArr);
    vfMxPassHillclimb(G, stepM, halfM, heightM, matArr, rutArr);
    vfMxPassFmxArena(G, stepM, halfM, heightM, matArr, rutArr);
    vfMxPassPaddock(G, stepM, halfM, heightM, matArr, rutArr);
    vfMxPassEnduro(G, stepM, halfM, enduro, heightM, matArr, rutArr);
    vfMxPassMxTrack(G, stepM, halfM, spline.pts, heightM, matArr, rutArr);

    // Perimeter-Kiefern fuer OmegaSims Baumsystem (360 Baeume auf den Talhuegeln, weit weg von allen Strecken & Rampen!)
    const baeumeOrte = [];
    for (let i = 0; i < 420 && baeumeOrte.length < 360; i++) {
      const a = (i * 2.3999632) % (Math.PI * 2);
      const r = 232 + vfMxHash2(i, 17) * 82;
      const tx = Math.cos(a) * r, tz = Math.sin(a) * r;
      // Nichts auf dem Hillclimb-Korridor oder den FMX-Anlaeufen pflanzen!
      if (tx > -220 && tx < -130 && tz > 138 && tz < 275) continue;
      if (tx > 75 && tx < 245 && tz > -170 && tz < 150) continue;
      const ix = Math.max(0, Math.min(G - 1, Math.round((tx + VF_MX_HALF_M) / stepM)));
      const iz = Math.max(0, Math.min(G - 1, Math.round((tz + VF_MX_HALF_M) / stepM)));
      const m = matArr[iz * G + ix];
      if (m === 1 || m === 3 || m === 4 || m === 5) continue;
      baeumeOrte.push([tx * VF_MX_MASSSTAB, tz * VF_MX_MASSSTAB]);
    }

    vfMxCacheDaten = {
      G, stepM, heightM, matArr, rutArr, spline, baeumeOrte,
    };
    return vfMxCacheDaten;
  }

  // ---- O(1) Bilineare Hoehen-, Normalen- & Belagsabfrage (Weltkoordinaten -> { z, zM, nx, ny, nz, mat, rut }) ----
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
    return {
      z: zM * s,
      zM,
      nx, ny, nz,
      mat: D.matArr[mi] | 0,
      rut: (D.rutArr[mi] || 0) / 255,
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
    // 10 Kacheln: Start + 9 MX-Sektoren fuer automatische OmegaSim-Runden- & Sektorzeitnahme!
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
      halb: 4.8 * s,
      gitter: null,
      szene: '',
      himmel: 'baeume',
      fern: 7800,
      nebel: 2.8,
      baeume: 'osm',
      baumMax: 360,
      baeumeOrte: D.baeumeOrte,
      keineBoxMauer: true,
      ohneLinien: true,
      massstab: VF_MX_MASSSTAB,
      offen: true,
      mxCompound: true,
      echt: null,
    };
  }

  // ---- Multi-Surface WebGL Terrain Shader (WebGL1 + WebGL2 + OVR_multiview2 + vfTz() Tageszeit/Nebel!) ----
  function vfMxTerrainProg(gl, qual) {
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vd - 260.0) / 1400.0, 0.0, 1.0)';
    const p = gl.createProgram();
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec3 c; attribute vec4 mt;'
      + 'uniform mat4 m; uniform vec3 aug;' + (qual ? 'uniform mat4 schM;' : '')
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vMt; varying float vd; varying float vsd;'
      + (qual ? 'varying vec4 vsp;' : '')
      + 'void main(){'
      + ' gl_Position = m * vec4(p, 1.0);'
      + ' vP = p; vN = n; vC = c; vMt = mt; vd = gl_Position.w;'
      + ' vec2 dd = p.xz - aug.xz;'
      + ' vsd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001);'
      + (qual ? ' vsp = vec4((schM * vec4(p, 1.0)).xyz * 0.5 + 0.5, 1.0);' : '')
      + ' }';
    const hasHwSch = qual && typeof vfGl2HwSchatten === 'function' && vfGl2HwSchatten(gl);
    const fs = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'
      + 'varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vMt; varying float vd; varying float vsd;'
      + (qual ? 'varying vec4 vsp; ' + (hasHwSch ? 'uniform highp sampler2DShadow sch;' : 'uniform sampler2D sch;') + ' uniform float schatt; uniform float bias; uniform float biasPixel;' : '')
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne; uniform float regen;'
      + (qual ? (hasHwSch ? '' : 'float schTiefe(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }')
        + (typeof vfSchattenWeichGlsl === 'function' ? vfSchattenWeichGlsl(gl) : '') : '')
      + 'float mxHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float mxNoise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);'
      + ' return mix(mix(mxHash(i), mxHash(i + vec2(1.0, 0.0)), f.x), mix(mxHash(i + vec2(0.0, 1.0)), mxHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'void main(){'
      + ' vec3 N = normalize(vN);'
      + ' vec3 L = normalize(vec3(0.42, 0.86, 0.28));'
      + ' vec2 w = vP.xz * 0.14;'
      + ' float n1 = mxNoise(w * 2.4);'
      + ' float n2 = mxNoise(w * 7.8 + 11.3);'
      + ' float n3 = mxNoise(w * 0.45 - 4.1);'
      + ' float matId = vMt.x;'
      + ' float rut = vMt.y;'
      + ' vec3 alb = vC;'
      + ' float specStr = 0.08;'
      + ' if (matId < 0.5) {'                                                 // 0: Wiese / Talhuegel
      + '   alb *= (0.86 + 0.22 * n1 + 0.10 * n2);'
      + '   alb = mix(alb, vec3(0.36, 0.34, 0.24), smoothstep(0.18, 0.46, 1.0 - N.y) * 0.65);'
      + ' } else if (matId < 1.5) {'                                          // 1: Lehm / Hardpack MX-Strecke
      + '   float ruts = sin(vP.x * 1.9 + vP.z * 1.7 + n3 * 4.0) * 0.5 + 0.5;'
      + '   alb *= (0.88 + 0.16 * n1 + 0.09 * n2 - 0.11 * rut * ruts);'
      + '   specStr = 0.12 + 0.22 * regen;'
      + ' } else if (matId < 2.5) {'                                          // 2: Tiefer Duenensand mit Windrippeln
      + '   float rip = sin(vP.x * 1.15 + vP.z * 0.65 + n1 * 2.2) * 0.5 + 0.5;'
      + '   alb *= (0.90 + 0.12 * rip + 0.08 * n2);'
      + '   specStr = 0.15;'
      + ' } else if (matId < 3.5) {'                                          // 3: Dunkler lockerer Waldboden / Loam
      + '   alb *= (0.82 + 0.24 * n1 + 0.12 * n2 - 0.08 * rut);'
      + '   specStr = 0.10 + 0.26 * regen;'
      + ' } else if (matId < 4.5) {'                                          // 4: FMX-Stahlrampe mit klaren Launch-Streifen!
      + '   float grid = smoothstep(0.68, 0.92, abs(sin(vP.x * 5.0)) * abs(sin(vP.z * 5.0)));'
      + '   float stripe = step(0.84, rut) * step(0.5, fract((vP.x + vP.z) * 0.45));'
      + '   alb = mix(vec3(0.24, 0.27, 0.31) * (0.9 + 0.18 * grid), vec3(0.95, 0.44, 0.10), stripe * 0.92);'
      + '   specStr = 0.42;'
      + ' } else {'                                                           // 5: Schotter-Paddock
      + '   alb *= (0.88 + 0.18 * n2 + 0.08 * n1);'
      + '   specStr = 0.10;'
      + ' }'
      + ' alb *= mix(1.0, 0.72, regen * 0.75);'
      + ' float ndl = max(dot(N, L), 0.0);'
      + ' float hemi = 0.5 + 0.5 * N.y;'
      + ' float sh = 1.0;'
      + (qual && typeof vfSchattenWeich === 'function'
        ? ' if (schatt > 0.5 && vsp.x > 0.01 && vsp.x < 0.99 && vsp.y > 0.01 && vsp.y < 0.99 && vsp.z > 0.0 && vsp.z < 0.99) {'
          + ' float sBias = max(bias * 2.2, bias * 5.0 * (1.0 - ndl));'
          + ' float b = vsp.z - sBias; float s = ' + vfSchattenWeich('biasPixel', 2.4, gl) + '; sh = mix(1.0, 0.46, s); }'
        : '')
      + ' vec3 col = alb * ((0.30 + 0.20 * hemi) * mix(vec3(0.58, 0.68, 0.84), sonne, 0.35) + (0.78 * ndl * sh) * sonne);'
      + ' col += sonne * (pow(max(dot(N, normalize(L + vec3(0.0, 0.4, 0.6))), 0.0), 22.0) * specStr * sh);'
      + ' float f = ' + nebelExpr + ';'
      + ' gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0);'
      + ' }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Terrain-Shader');
    const u = {};
    ['m', 'aug', 'nebel', 'dunst', 'sonne', 'regen', 'schM', 'sch', 'schatt', 'bias', 'biasPixel'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u, qual: !!qual,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      amt: gl.getAttribLocation(p, 'mt'),
      pv: new Float32Array(16),
      schM: new Float32Array(16),
    };
  }

  // ---- Gefaste 3D-Prop-Shader (Stahl-Truss-Rampen, 12-Gate-Rig, Finish-Gantry, Tuff-Blocks, Team-Zelte -> 1 Drawcall!) ----
  function vfMxPropProg(gl) {
    const nebelExpr = typeof vfNebelF === 'function' ? vfNebelF() : 'clamp((vd - 260.0) / 1400.0, 0.0, 1.0)';
    const p = gl.createProgram();
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec3 c;'
      + 'uniform mat4 m; uniform vec3 aug;'
      + 'varying vec3 vN; varying vec3 vC; varying float vd; varying float vsd;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vN = n; vC = c; vd = gl_Position.w;'
      + ' vec2 dd = p.xz - aug.xz; vsd = max(dot(dd, vec2(0.8137, 0.5812)), 0.0) * inversesqrt(dot(dd, dd) + 0.0001); }';
    const fs = 'precision mediump float;'
      + 'varying vec3 vN; varying vec3 vC; varying float vd; varying float vsd;'
      + 'uniform vec3 nebel; uniform vec3 dunst; uniform vec3 sonne;'
      + 'void main(){ vec3 N = normalize(vN); vec3 L = normalize(vec3(0.42, 0.86, 0.28));'
      + ' float ndl = max(dot(N, L), 0.0); float hemi = 0.5 + 0.5 * N.y;'
      + ' vec3 col = vC * ((0.32 + 0.22 * hemi) * mix(vec3(0.62, 0.72, 0.88), sonne, 0.4) + 0.76 * ndl * sonne);'
      + ' col += sonne * pow(max(dot(N, normalize(L + vec3(0.0, 0.35, 0.65))), 0.0), 28.0) * 0.18;'
      + ' float f = ' + nebelExpr + '; gl_FragColor = vec4(mix(col, mix(nebel, dunst, vsd * vsd), f), 1.0); }';
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MX-Prop-Shader');
    const u = {};
    ['m', 'aug', 'nebel', 'dunst', 'sonne'].forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
    return {
      p, u,
      ap: gl.getAttribLocation(p, 'p'),
      an: gl.getAttribLocation(p, 'n'),
      ac: gl.getAttribLocation(p, 'c'),
      pv: new Float32Array(16),
    };
  }

  // ---- Geometrie-Helfer fuer gefaste, mehrschichtige 3D-Props (9 Floats/Vertex: x,y,z, nx,ny,nz, r,g,b) ----
  function vfMxPropTri(out, a, b, c, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    out.push(a[0], a[1], a[2], nx, ny, nz, col[0], col[1], col[2]);
    out.push(b[0], b[1], b[2], nx, ny, nz, col[0], col[1], col[2]);
    out.push(c[0], c[1], c[2], nx, ny, nz, col[0], col[1], col[2]);
  }
  function vfMxPropQuad(out, a, b, c, d, col) {
    vfMxPropTri(out, a, b, c, col);
    vfMxPropTri(out, a, c, d, col);
  }
  // Gefaster / abgerundeter Balken oder Pfosten mit definierter Drehrichtung yaw (rad)
  function vfMxPropBox(out, cx, cy, cz, sx, sy, sz, yaw, col, bevel) {
    const s = VF_MX_MASSSTAB;
    const hx = sx * 0.5 * s, hy = sy * 0.5 * s, hz = sz * 0.5 * s;
    const bv = Math.min(hx, hy, hz) * (bevel || 0.14);
    const cyw = Math.cos(yaw || 0), syw = Math.sin(yaw || 0);
    const bx = cx * s, by = cy * s, bz = cz * s;
    const pt = (lx, ly, lz) => [bx + lx * cyw - lz * syw, by + ly, bz + lx * syw + lz * cyw];
    const ix = hx - bv, iy = hy - bv, iz = hz - bv;
    // Hauptflaechen + abgeschrägte Oberkante fuer weiche Kanten-Highlights
    const p000 = pt(-hx, -hy, -hz), p100 = pt(hx, -hy, -hz), p101 = pt(hx, -hy, hz), p001 = pt(-hx, -hy, hz);
    const p010 = pt(-hx, iy, -hz),  p110 = pt(hx, iy, -hz),  p111 = pt(hx, iy, hz),  p011 = pt(-hx, iy, hz);
    const t010 = pt(-ix, hy, -iz),  t110 = pt(ix, hy, -iz),  t111 = pt(ix, hy, iz),  t011 = pt(-ix, hy, iz);
    // Seitenwaende
    vfMxPropQuad(out, p001, p101, p111, p011, col);
    vfMxPropQuad(out, p100, p000, p010, p110, col);
    vfMxPropQuad(out, p101, p100, p110, p111, col);
    vfMxPropQuad(out, p000, p001, p011, p010, col);
    // Gefaste Dachkanten (45°-Bevel!)
    const hi = [Math.min(1, col[0] * 1.08), Math.min(1, col[1] * 1.08), Math.min(1, col[2] * 1.08)];
    vfMxPropQuad(out, p011, p111, t111, t011, hi);
    vfMxPropQuad(out, p110, p010, t010, t110, hi);
    vfMxPropQuad(out, p111, p110, t110, t111, hi);
    vfMxPropQuad(out, p010, p011, t011, t010, hi);
    // Deckflaeche
    vfMxPropQuad(out, t011, t111, t110, t010, col);
  }
  // Schraegstrebe / Stahlrohr zwischen zwei Meter-Punkten p0, p1
  function vfMxPropStrut(out, p0, p1, radM, col) {
    const s = VF_MX_MASSSTAB;
    const ax = p0[0] * s, ay = p0[1] * s, az = p0[2] * s;
    const bx = p1[0] * s, by = p1[1] * s, bz = p1[2] * s;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return;
    const fx = dx / L, fy = dy / L, fz = dz / L;
    let rx = Math.abs(fy) > 0.9 ? 1 : 0, ry = 0, rz = Math.abs(fy) > 0.9 ? 0 : 1;
    let ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = fy * uz - fz * uy, vy = fz * ux - fx * uz, vz = fx * uy - fy * ux;
    const r = radM * s, seg = 6;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0) * r, s0 = Math.sin(a0) * r;
      const c1 = Math.cos(a1) * r, s1 = Math.sin(a1) * r;
      const q0 = [ax + ux * c0 + vx * s0, ay + uy * c0 + vy * s0, az + uz * c0 + vz * s0];
      const q1 = [ax + ux * c1 + vx * s1, ay + uy * c1 + vy * s1, az + uz * c1 + vz * s1];
      const q2 = [bx + ux * c1 + vx * s1, by + uy * c1 + vy * s1, bz + uz * c1 + vz * s1];
      const q3 = [bx + ux * c0 + vx * s0, by + uy * c0 + vy * s0, bz + uz * c0 + vz * s0];
      vfMxPropQuad(out, q0, q1, q2, q3, col);
    }
  }

  // ---- Alle gefasten 3D-Compound-Props in EINEN Batched-VBO packen ----
  function vfMxPropsBauen(D) {
    const out = [];
    const s = VF_MX_MASSSTAB;
    const groundY = (mx, mz) => vfMxBoden(mx * s, mz * s).zM;

    const colSteel = [0.22, 0.25, 0.30];
    const colSteelHi = [0.42, 0.46, 0.52];
    const colOrange = [0.94, 0.40, 0.08];
    const colRed = [0.84, 0.14, 0.14];
    const colBlue = [0.12, 0.42, 0.86];
    const colYellow = [0.94, 0.78, 0.12];
    const colWhite = [0.94, 0.95, 0.97];
    const colDark = [0.12, 0.14, 0.18];

    // 1. 3 FMX-Stahl-Truss-Rampen (Seiten-Gittertraeger, Diagonalstreben, Schutzgelaender, Abschlussblech!)
    for (let ri = 0; ri < VF_MX_FMX_RAMPS.length; ri++) {
      const R = VF_MX_FMX_RAMPS[ri];
      const baseY = 0.24;
      const hw = R.w * 0.5 + 0.16;
      const bays = 6;
      for (const sg of [-1, 1]) {
        const sx = R.x + sg * hw;
        for (let b = 0; b < bays; b++) {
          const u0 = b / bays, u1 = (b + 1) / bays;
          const z0 = R.z0 + u0 * R.len, z1 = R.z0 + u1 * R.len;
          const y0 = baseY + R.h * Math.pow(u0, 1.62);
          const y1 = baseY + R.h * Math.pow(u1, 1.62);
          // Gebogener Ober- & Untergurt + Vertikalpfosten + Diagonal-Fachwerk!
          vfMxPropStrut(out, [sx, y0 + 0.06, z0], [sx, y1 + 0.06, z1], 0.085, colOrange);
          vfMxPropStrut(out, [sx, baseY + 0.06, z0], [sx, baseY + 0.06, z1], 0.075, colSteel);
          if (b > 0) vfMxPropStrut(out, [sx, baseY + 0.04, z0], [sx, y0 + 0.04, z0], 0.068, colSteelHi);
          if (y1 - baseY > 0.35) vfMxPropStrut(out, [sx, baseY + 0.06, z0], [sx, y1, z1], 0.052, colSteel);
          if (b === bays - 1) vfMxPropStrut(out, [sx, baseY + 0.04, z1], [sx, y1 + 0.06, z1], 0.095, colSteelHi);
        }
        // Lippen-Warnstreifen-Flanke
        vfMxPropBox(out, sx, baseY + R.h * 0.5, R.z0 + R.len, 0.16, R.h, 0.24, 0, colOrange, 0.2);
      }
      // Rueckseitiges Quer-Fachwerk unter der Lippe
      const zEnd = R.z0 + R.len;
      vfMxPropStrut(out, [R.x - hw, baseY + R.h, zEnd], [R.x + hw, baseY + R.h, zEnd], 0.09, colOrange);
      vfMxPropStrut(out, [R.x - hw, baseY + 0.2, zEnd], [R.x + hw, baseY + R.h - 0.15, zEnd], 0.06, colSteelHi);
      vfMxPropStrut(out, [R.x + hw, baseY + 0.2, zEnd], [R.x - hw, baseY + R.h - 0.15, zEnd], 0.06, colSteelHi);
    }

    // 2. 12-Gate Motocross-Startanlage bei (x: 0, z: +36 m)
    const gyStart = groundY(0, 36);
    vfMxPropBox(out, 0, gyStart + 0.09, 36.0, 12.6, 0.18, 1.35, 0, [0.46, 0.48, 0.50], 0.18); // Betonfundament
    vfMxPropBox(out, 0, gyStart + 0.22, 35.45, 12.4, 0.14, 0.16, 0, colSteel, 0.15);          // Haupt-Drehwelle
    for (let g = 0; g < 12; g++) {
      const gx = -5.5 + g * 1.0;
      // Seitenteiler-Buegel + halb-geoeffnetes Stahlgitter-Startgate
      vfMxPropBox(out, gx - 0.48, gyStart + 0.36, 36.15, 0.07, 0.52, 1.15, 0, colSteelHi, 0.2);
      vfMxPropBox(out, gx, gyStart + 0.38, 35.42, 0.72, 0.42, 0.06, 0, (g & 1) ? colRed : colWhite, 0.18);
    }
    vfMxPropBox(out, 6.4, gyStart + 0.55, 35.8, 0.55, 0.95, 0.55, 0, colYellow, 0.16);        // Hydraulik-Steuerbox

    // 3. Checkered Start/Finish Gantry Arch bei (x: 0, z: -18 m, Spannweite 13,6 m, Hoehe 7,0 m!)
    const gyFin = groundY(0, -18);
    for (const sg of [-1, 1]) {
      const tx = sg * 6.8;
      // Doppelfachwerk-Turm links & rechts
      vfMxPropBox(out, tx, gyFin + 0.25, -18, 1.25, 0.5, 1.25, 0, colDark, 0.18);
      for (const dz of [-0.42, 0.42]) {
        vfMxPropStrut(out, [tx - 0.42, gyFin + 0.4, -18 + dz], [tx - 0.42, gyFin + 7.2, -18 + dz], 0.09, colSteelHi);
        vfMxPropStrut(out, [tx + 0.42, gyFin + 0.4, -18 + dz], [tx + 0.42, gyFin + 7.2, -18 + dz], 0.09, colSteelHi);
      }
      for (let h = 0; h < 6; h++) {
        const y0 = gyFin + 0.6 + h * 1.1, y1 = y0 + 1.1;
        vfMxPropStrut(out, [tx - 0.42, y0, -18.42], [tx + 0.42, y1, -18.42], 0.055, colSteel);
        vfMxPropStrut(out, [tx + 0.42, y0, -17.58], [tx - 0.42, y1, -17.58], 0.055, colSteel);
      }
    }
    // Querbruecke mit Schachbrett-Zielbanner (12 alternierende Schwarz/Weiss-Tafeln + roter Oberrahmen!)
    vfMxPropBox(out, 0, gyFin + 7.22, -18, 14.8, 0.26, 1.05, 0, colRed, 0.2);
    vfMxPropBox(out, 0, gyFin + 5.95, -18, 14.8, 0.22, 1.00, 0, colDark, 0.2);
    for (let c = 0; c < 12; c++) {
      const cx = -5.5 + c * 1.0;
      vfMxPropBox(out, cx, gyFin + 6.76, -18, 0.98, 0.48, 0.88, 0, (c & 1) ? colWhite : colDark, 0.08);
      vfMxPropBox(out, cx, gyFin + 6.28, -18, 0.98, 0.48, 0.88, 0, (c & 1) ? colDark : colWhite, 0.08);
    }

    // 4. 3 Team-Zelte / Paddock-Canopies im Paddock (x: +26 m, z: +24, +6, -12 m)
    const tents = [
      { x: 28, z: 24, col: colRed },
      { x: 28, z: 6,  col: colBlue },
      { x: 28, z: -12, col: colYellow },
    ];
    for (const T of tents) {
      const ty = groundY(T.x, T.z);
      const w = 6.2, d = 6.2, eave = 2.75, peak = 4.35;
      // 4 Alu-Eckpfosten mit Fussplatten
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const px = T.x + sx * (w * 0.48), pz = T.z + sz * (d * 0.48);
        vfMxPropBox(out, px, ty + 0.06, pz, 0.32, 0.12, 0.32, 0, colDark, 0.2);
        vfMxPropStrut(out, [px, ty + 0.1, pz], [px, ty + eave, pz], 0.075, colSteelHi);
      }
      // Umlaufender Dach-Volant (4 gefaste Blenden)
      vfMxPropBox(out, T.x, ty + eave, T.z - d * 0.5, w + 0.15, 0.48, 0.12, 0, T.col, 0.15);
      vfMxPropBox(out, T.x, ty + eave, T.z + d * 0.5, w + 0.15, 0.48, 0.12, 0, T.col, 0.15);
      vfMxPropBox(out, T.x - w * 0.5, ty + eave, T.z, 0.12, 0.48, d + 0.15, 0, colWhite, 0.15);
      vfMxPropBox(out, T.x + w * 0.5, ty + eave, T.z, 0.12, 0.48, d + 0.15, 0, colWhite, 0.15);
      // 4-seitiges Zeltdach (Pyramide aus 4 Dreiecken)
      const top = [T.x * s, (ty + peak) * s, T.z * s];
      const c0 = [(T.x - w * 0.5) * s, (ty + eave + 0.22) * s, (T.z - d * 0.5) * s];
      const c1 = [(T.x + w * 0.5) * s, (ty + eave + 0.22) * s, (T.z - d * 0.5) * s];
      const c2 = [(T.x + w * 0.5) * s, (ty + eave + 0.22) * s, (T.z + d * 0.5) * s];
      const c3 = [(T.x - w * 0.5) * s, (ty + eave + 0.22) * s, (T.z + d * 0.5) * s];
      vfMxPropTri(out, c0, c1, top, T.col);
      vfMxPropTri(out, c1, c2, top, colWhite);
      vfMxPropTri(out, c2, c3, top, T.col);
      vfMxPropTri(out, c3, c0, top, colWhite);
      // Werkbank unterm Zelt
      vfMxPropBox(out, T.x + 1.4, ty + 0.45, T.z, 0.9, 0.9, 2.8, 0, colSteel, 0.14);
    }

    // 5. Bunte gefaste MX-Tuff-Blocks entlang der SX-Berms & Zielgeraden!
    const sPts = D.spline.pts, sN = sPts.length;
    const tbPalette = [colRed, colWhite, colBlue, colYellow];
    let tbCount = 0;
    for (let i = 0; i < sN; i += 4) {
      const p = sPts[i];
      if (!p.sx && Math.abs(p.bankDeg) < 16) continue;
      const side = p.bankSign || ((i & 4) ? 1 : -1);
      const off = p.hw + 1.05;
      const bx = p.x + p.nx * side * off;
      const bz = p.z + p.nz * side * off;
      const by = groundY(bx, bz);
      const yaw = Math.atan2(p.tx, p.tz);
      const col = tbPalette[tbCount++ % tbPalette.length];
      vfMxPropBox(out, bx, by + 0.36, bz, 0.58, 0.72, 1.52, yaw, col, 0.24);
    }

    return new Float32Array(out);
  }

  // ---- 8 x 8 Frustum-gecullte Terrain-Chunks + Batched Props in WebGL hochladen ----
  function vfMxCompoundBauen(gl) {
    const D = vfMxTerrainDatenBauen();
    const s = VF_MX_MASSSTAB;
    const qual = !!(typeof VF !== 'undefined' && VF && VF.grafik);
    // 320 x 320 Zellen auf Desktop/Quality (40 x 40 Quads je Chunk -> 1.681 Ecken < 65k Uint16), 256 x 256 auf Performance/Mobil!
    const cellsPerChunk = qual ? 40 : 32;
    const C = VF_MX_CHUNKS;
    const totalCells = C * cellsPerChunk;
    const cellM = VF_MX_SIZE_M / totalCells;

    // Farbpalette der 6 Belaege
    const matRgb = [
      [0.24, 0.37, 0.17],   // 0: Wiese
      [0.54, 0.34, 0.20],   // 1: Lehm/Hardpack MX
      [0.78, 0.67, 0.45],   // 2: Duenensand
      [0.30, 0.21, 0.14],   // 3: Waldboden/Loam
      [0.30, 0.33, 0.38],   // 4: FMX-Stahlrampe
      [0.52, 0.50, 0.46],   // 5: Schotter-Paddock
    ];

    // Gemeinsamer Index-Puffer fuer alle 64 Chunks (1 IBO fuer alle Chunks -> 0 extra RAM!)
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
    const stride = 13; // pos(3) + norm(3) + col(3) + mt(4) = 13 floats = 52 bytes
    const vertsTmp = new Float32Array(vPerRow * vPerRow * stride);

    for (let cz = 0; cz < C; cz++) {
      for (let cx = 0; cx < C; cx++) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        let vo = 0;
        for (let j = 0; j <= cellsPerChunk; j++) {
          const mz = -VF_MX_HALF_M + (cz * cellsPerChunk + j) * cellM;
          const wz = mz * s;
          for (let i = 0; i <= cellsPerChunk; i++) {
            const mx = -VF_MX_HALF_M + (cx * cellsPerChunk + i) * cellM;
            const wx = mx * s;
            const b = vfMxBoden(wx, wz);
            const wy = b.z;
            if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
            if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
            const rgb = matRgb[b.mat] || matRgb[0];
            // Berm-/Hang-Kontrast + subtile Hoehenschattierung
            const slopeTint = 1.0 - Math.max(0, 1 - b.ny) * (b.mat === 1 ? 0.14 : 0.22);
            const elevTint = b.mat === 0 ? Math.max(0.76, 1.0 - Math.max(0, b.zM - 8) * 0.008) : 1.0;
            vertsTmp[vo++] = wx; vertsTmp[vo++] = wy; vertsTmp[vo++] = wz;
            vertsTmp[vo++] = b.nx; vertsTmp[vo++] = b.ny; vertsTmp[vo++] = b.nz;
            vertsTmp[vo++] = rgb[0] * slopeTint * elevTint;
            vertsTmp[vo++] = rgb[1] * slopeTint * elevTint;
            vertsTmp[vo++] = rgb[2] * slopeTint * elevTint;
            vertsTmp[vo++] = b.mat;
            vertsTmp[vo++] = b.rut;
            vertsTmp[vo++] = mx * 0.05;
            vertsTmp[vo++] = 1.0 - b.ny;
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

    const propVerts = vfMxPropsBauen(D);
    const propVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, propVbo);
    gl.bufferData(gl.ARRAY_BUFFER, propVerts, gl.STATIC_DRAW);

    const prog = vfMxTerrainProg(gl, qual);
    const propProg = vfMxPropProg(gl);

    const mx = {
      gl,
      prog,
      propProg,
      sharedIbo,
      idxCount: ind.length,
      chunks,
      propVbo,
      propCount: (propVerts.length / 9) | 0,
      eb: new Float32Array(24),
    };
    if (typeof VF !== 'undefined' && VF) VF.mx = mx;
    return mx;
  }

  // ---- Pro Bild: 8 x 8 Frustum-geculltes Terrain + 1-Drawcall-Props (90 Hz Quest 3 & Mobil!) ----
  function vfMxCompoundMalen(gl, pv, auge) {
    if (typeof VF === 'undefined' || !VF) return;
    if (!VF.mx || VF.mx.gl !== gl) VF.mx = vfMxCompoundBauen(gl);
    const M = VF.mx;
    if (!M || !M.prog) return;

    const P = M.prog, u = P.u;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.pv[i] = pv[i];
    if (u.m) gl.uniformMatrix4fv(u.m, false, P.pv);
    if (typeof vfTzSetzen === 'function') vfTzSetzen(gl, u);
    if (u.aug && auge) gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
    if (u.regen) gl.uniform1f(u.regen, typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0);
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
      gl.activeTexture(gl.TEXTURE0);
    }

    const eb = typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv, M.eb) : null;
    const gl2 = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
    const pidT = gl2 && typeof vfGl2ProgId === 'function' ? vfGl2ProgId(P.p) : 0;

    if (!gl2) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.sharedIbo);
      gl.enableVertexAttribArray(P.ap);
      gl.enableVertexAttribArray(P.an);
      gl.enableVertexAttribArray(P.ac);
      gl.enableVertexAttribArray(P.amt);
    }
    for (let i = 0; i < M.chunks.length; i++) {
      const ch = M.chunks[i];
      if (eb && typeof vfBoxImFrustum === 'function' && !vfBoxImFrustum(eb, ch.box)) continue;
      if (gl2) {
        vfGl2VaoHolen(gl, ch, pidT, () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.sharedIbo);
          gl.enableVertexAttribArray(P.ap);  gl.vertexAttribPointer(P.ap,  3, gl.FLOAT, false, 52, 0);
          gl.enableVertexAttribArray(P.an);  gl.vertexAttribPointer(P.an,  3, gl.FLOAT, false, 52, 12);
          gl.enableVertexAttribArray(P.ac);  gl.vertexAttribPointer(P.ac,  3, gl.FLOAT, false, 52, 24);
          gl.enableVertexAttribArray(P.amt); gl.vertexAttribPointer(P.amt, 4, gl.FLOAT, false, 52, 36);
        });
        gl.drawElements(gl.TRIANGLES, M.idxCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, ch.vbo);
        gl.vertexAttribPointer(P.ap,  3, gl.FLOAT, false, 52, 0);
        gl.vertexAttribPointer(P.an,  3, gl.FLOAT, false, 52, 12);
        gl.vertexAttribPointer(P.ac,  3, gl.FLOAT, false, 52, 24);
        gl.vertexAttribPointer(P.amt, 4, gl.FLOAT, false, 52, 36);
        gl.drawElements(gl.TRIANGLES, M.idxCount, gl.UNSIGNED_SHORT, 0);
      }
    }
    if (gl2) vfGl2VaoEnde(gl);
    else {
      gl.disableVertexAttribArray(P.ap);
      gl.disableVertexAttribArray(P.an);
      gl.disableVertexAttribArray(P.ac);
      gl.disableVertexAttribArray(P.amt);
    }
    if (P.qual) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
    }

    // Gefaste 3D-Props (FMX-Truss-Rampen, 12-Gate-Rig, Finish-Gantry, Tuff-Blocks, Team-Zelte) in 1 Drawcall!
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
          gl.enableVertexAttribArray(PP.ap); gl.vertexAttribPointer(PP.ap, 3, gl.FLOAT, false, 36, 0);
          gl.enableVertexAttribArray(PP.an); gl.vertexAttribPointer(PP.an, 3, gl.FLOAT, false, 36, 12);
          gl.enableVertexAttribArray(PP.ac); gl.vertexAttribPointer(PP.ac, 3, gl.FLOAT, false, 36, 24);
        });
        gl.drawArrays(gl.TRIANGLES, 0, M.propCount);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, M.propVbo);
        gl.enableVertexAttribArray(PP.ap); gl.enableVertexAttribArray(PP.an); gl.enableVertexAttribArray(PP.ac);
        gl.vertexAttribPointer(PP.ap, 3, gl.FLOAT, false, 36, 0);
        gl.vertexAttribPointer(PP.an, 3, gl.FLOAT, false, 36, 12);
        gl.vertexAttribPointer(PP.ac, 3, gl.FLOAT, false, 36, 24);
        gl.drawArrays(gl.TRIANGLES, 0, M.propCount);
        gl.disableVertexAttribArray(PP.ap); gl.disableVertexAttribArray(PP.an); gl.disableVertexAttribArray(PP.ac);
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
        if (M.prog && M.prog.p) ctx.deleteProgram(M.prog.p);
        if (M.propProg && M.propProg.p) ctx.deleteProgram(M.propProg.p);
      } catch (e) { /* Kontext evtl. verloren */ }
    }
    VF.mx = null;
  }

  // Vorschau-SVG fuer Streckenauswahl-Kachel (ohne IDs, zeigt alle 4 Zonen!)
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
      + '<rect x="0" y="0" width="160" height="90" rx="6" fill="#23361c"/>'
      + '<ellipse cx="78" cy="70" rx="36" ry="11" fill="#b89d68" opacity="0.65"/>'
      + '<rect x="96" y="22" width="42" height="44" rx="5" fill="#7c5234" opacity="0.72"/>'
      + '<path d="' + path + '" fill="none" stroke="#9e6238" stroke-width="4.2" stroke-linejoin="round"/>'
      + '<path d="' + path + '" fill="none" stroke="#d4935e" stroke-width="1.6" stroke-linejoin="round"/>'
      + '<rect x="101" y="30" width="4" height="8" rx="1" fill="#f97316"/>'
      + '<rect x="111" y="29" width="4.5" height="9" rx="1" fill="#f97316"/>'
      + '<rect x="122" y="28" width="5" height="10" rx="1" fill="#f97316"/>'
      + '<line x1="76" y1="41" x2="84" y2="41" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="2 1.5"/>'
      + '</svg>';
  }
