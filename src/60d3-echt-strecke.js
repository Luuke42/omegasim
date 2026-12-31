  // ==================================================================================================
  // ECHTE STRECKEN: GELAENDE, QUERNEIGUNG, BELAG, MAUERN (v1.8.70, WIP)
  // ==================================================================================================
  // BESTELLT: "Hockenheim und Zolder über openmaps so machen, dass die Strecke wie die echte aussieht (Belag, Steigung,
  // Schräglage, Randstreifen, Mauern). Keine Sponsorennamen wie Santander."
  // Daten (tools/strecken/echt_bau.py, Werte in hockenheim.json / zolder.json):
  //   pts[i][3]  Hoehe der Mittellinie (Einheiten wie x/y; Open Topo Data, nur die Streckenkoordinaten wurden gesendet)
  //   quer[i]    tan(Querneigung), + = rechts der Fahrtrichtung hoeher (geschaetzt aus der Kruemmung, OSM kennt keine)
  //   gelaende   grobes Hoehenraster der Umgebung (DEM, Einheiten)
  //   belag      Auslaufzonen als Dreiecke (OSM surface=*): kies, asphalt, beton
  //              v1.8.95 Hockenheim: dazu Asphalt-Auslaeufe nach dem Luftbild ({art: 'asphalt', quelle: 'satellit'},
  //              tools/strecken/auslauf_satellit.py). BESTELLT: "In Hockenheim sind neben der Strecke oft Asphaltflächen
  //              zum Ausrollen (z.B. in der Haarnadelkurve) - bitte entsprechend der Satellitenbilder anpassen."
  //              Griff und Zeichnung wie jeder Asphalt-Auslauf (Belag 2: voller Griff, keine Abseitsbremse).
  //   mauern     Linienzuege: beton, leitplanke, reifen, zaun, zaunNiedrig (OSM barrier=*, in Zolder geschaetzt)
  // Die Bahn wird wie immer flach gebaut (vfBahnGeometrie, z = 0). Danach hebt ein feines Hoehenraster (VF.gel, Weite
  // 4 Einheiten) jede Ecke an: auf der Bahn die Hoehe der Mittellinie plus Querneigung, daneben eine ebene Schulter, dann
  // weich ins Gelaende. Dieselbe Rechnung steht in tools/strecken/echt_lib.py (gelaende_raster), damit die Szenerie
  // (Gebaeude, Tribuenen) in Python auf dieselbe Hoehe gestellt werden kann. Autos, NPCs, Kameras, Schatten, Baeume,
  // Mauern und Boden lesen alle dieses eine Raster.
  const VF_GEL = { d: 4.0, flach: 18.5, blend: 92.0, dip: 0.3, dipRand: 14.0, schritt: 3, auflage: 0.15 };
  // Belag je Rasterzelle: 0 Rasen, 1 Kies, 2 Asphalt (Auslauf), 3 Beton, 9 Fahrbahn (mit Randstreifen und Boxenbucht).
  const VF_BELAG_NR = { kies: 1, asphalt: 2, beton: 3 }, VF_BELAG_BAHN = 9;
  // Griff neben der Bahn je Belag (Faktor auf den Reibwert) und Kiesbremse (Tempoverlust je Sekunde, exponentiell).
  const VF_BELAG_GRIFF = [0.55, 0.45, 1.0, 1.0], VF_KIES_BREMSE = 4.5;
  // Texturweite (Einheiten je Wiederholung) fuer Fahrbahnasphalt und Auslaufbelaege.
  const VF_ECHT_TEX = { bahn: 18, kies: 7, asphalt: 12, beton: 12 };
  function vfGelSmooth(e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }
  // Bilinear im groben Gelaende (DEM), am Rand festgehalten (wie echt_lib.dem_bilinear).
  function vfGelDem(D, x, y) {
    const fx = Math.max(0, Math.min(D.nx - 1.0001, (x - D.x0) / D.d)), fy = Math.max(0, Math.min(D.ny - 1.0001, (y - D.y0) / D.d));
    const ix = Math.floor(fx), iy = Math.floor(fy), ux = fx - ix, uy = fy - iy, H = D.h, k = iy * D.nx + ix;
    return H[k] * (1 - ux) * (1 - uy) + H[k + 1] * ux * (1 - uy) + H[k + D.nx] * (1 - ux) * uy + H[k + D.nx + 1] * ux * uy;
  }
  // Echt-Daten einer freien Strecke aus der JSON (vfFreiLaden): Mittellinie offen (ohne doppelten Schlusspunkt).
  function vfEchtDaten(d) {
    if (!d || !d.echt || !d.gelaende || !Array.isArray(d.quer) || !Array.isArray(d.pts)) return null;
    let n = d.pts.length;
    if (n > 3 && Math.hypot(d.pts[n - 1][0] - d.pts[0][0], d.pts[n - 1][1] - d.pts[0][1]) < 0.5) n--;
    const C = new Float64Array(n * 2), z = new Float32Array(n), quer = new Float32Array(n), bucht = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      C[2 * i] = d.pts[i][0]; C[2 * i + 1] = d.pts[i][1]; z[i] = d.pts[i][3] || 0; quer[i] = d.quer[i] || 0;
      bucht[i] = Array.isArray(d.buchtPkt) ? (d.buchtPkt[i] || 0) : 0;
    }
    const g = d.gelaende;
    return { C, z, quer, bucht, halb: d.halb > 0 ? d.halb : TRACK_HALF_W,
      // Boxenseite im Sinn "rechts der Fahrtrichtung" (+1): boxSeite der App -1 meint die JS-Normale (links) mal -1 = rechts.
      seite: (d.boxSeite || -1) < 0 ? 1 : -1,
      dem: { x0: g.x0, y0: g.y0, d: g.d, nx: g.nx, ny: g.ny, h: new Float32Array(g.h) },
      belag: Array.isArray(d.belag) ? d.belag : [], mauern: Array.isArray(d.mauern) ? d.mauern : [], info: d.echt,
      asphaltZonen: Array.isArray(d.asphaltZonen) ? d.asphaltZonen : (d.echt && Array.isArray(d.echt.asphaltZonen) ? d.echt.asphaltZonen : null) };
  }
  // Das feine Raster: h = Oberflaeche (Bahn, Schulter, Gelaende), g = Rasen (unter der Bahn etwas tiefer, damit der grobe
  // Boden nirgends durch die Fahrbahn sticht), b = Belag, nah = Zelle liegt im Einflussbereich der Strecke.
  function vfGelaendeBauen(E) {
    const G = VF_GEL, d = (E.info && E.info.gelD > 0) ? E.info.gelD : G.d, C = E.C, n = C.length / 2, z = E.z, qu = E.quer, bu = E.bucht, halb = E.halb, seite = E.seite;
    let bMax = 0, lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
    for (let i = 0; i < n; i++) {
      bMax = Math.max(bMax, bu[i]);
      lx = Math.min(lx, C[2 * i]); hx = Math.max(hx, C[2 * i]); ly = Math.min(ly, C[2 * i + 1]); hy = Math.max(hy, C[2 * i + 1]);
    }
    const R = halb + G.flach + G.blend + bMax;
    const x0 = Math.floor((lx - R - 40) / d) * d, y0 = Math.floor((ly - R - 40) / d) * d;
    const nx = Math.ceil((hx + R + 40 - x0) / d) + 1, ny = Math.ceil((hy + R + 40 - y0) / d) + 1, N = nx * ny;
    const best = new Float32Array(N).fill(1e9), zt = new Float32Array(N), qv = new Float32Array(N), qn = new Float32Array(N), bb = new Float32Array(N);
    // Steilkurven-Schalenprofil (z. B. Karussell / Kleines Karussell): flacher Aussen-Asphaltrand + steile Beton-Innenschale.
    const bankS = E.info && Array.isArray(E.info.bankSonder) && E.info.bankSonder.length ? E.info.bankSonder : null;
    const bowlEnv = bankS ? new Float32Array(n) : null;
    const bowlSplit = bankS ? new Float32Array(n) : null;
    const bowlSg = bankS ? new Int8Array(n) : null;
    if (bankS) {
      for (const sp of bankS) {
        const bi0 = ((sp[0] | 0) % n + n) % n, bi1 = ((sp[1] | 0) % n + n) % n;
        const sgIn = sp[3] > 0 ? 1 : -1, frac = sp[4] > 0.2 && sp[4] < 0.85 ? sp[4] : 0.55;
        const span = (bi1 - bi0 + n) % n;
        for (let k_ = 0; k_ <= span; k_++) {
          const ii = (bi0 + k_) % n, u_ = span > 0 ? k_ / span : 0;
          const env = vfGelSmooth(0, 0.22, u_) * (1 - vfGelSmooth(0.78, 1, u_));
          if (env > bowlEnv[ii]) { bowlEnv[ii] = env; bowlSplit[ii] = sgIn < 0 ? (-halb + 2 * halb * frac) : (halb - 2 * halb * frac); bowlSg[ii] = sgIn; }
        }
      }
    }
    const bv = bankS ? new Float32Array(N) : null, bs = bankS ? new Float32Array(N) : null, bg = bankS ? new Int8Array(N) : null;
    const idx = [];
    for (let i = 0; i < n; i += G.schritt) idx.push(i);
    if (idx[idx.length - 1] !== 0) idx.push(0);   // Kreis schliessen
    for (let s = 0; s + 1 < idx.length; s++) {
      const a = idx[s], b = idx[s + 1], Ax = C[2 * a], Ay = C[2 * a + 1], Bx = C[2 * b], By = C[2 * b + 1];
      const l = Math.hypot(Bx - Ax, By - Ay) || 1, ex = (Bx - Ax) / l, ey = (By - Ay) / l;
      const r = halb + G.flach + G.blend + Math.max(bu[a], bu[b]);
      const ix0 = Math.max(0, Math.floor((Math.min(Ax, Bx) - r - x0) / d)), ix1 = Math.min(nx - 1, Math.floor((Math.max(Ax, Bx) + r - x0) / d) + 1);
      const iy0 = Math.max(0, Math.floor((Math.min(Ay, By) - r - y0) / d)), iy1 = Math.min(ny - 1, Math.floor((Math.max(Ay, By) + r - y0) / d) + 1);
      for (let iy = iy0; iy <= iy1; iy++) {
        const sy = y0 + iy * d - Ay;
        for (let ix = ix0; ix <= ix1; ix++) {
          const sx = x0 + ix * d - Ax, k = iy * nx + ix;
          let t = (sx * ex + sy * ey) / l; t = t < 0 ? 0 : (t > 1 ? 1 : t);
          const dist = Math.hypot(sx - t * l * ex, sy - t * l * ey);
          if (!(dist < best[k])) continue;
          const q = sx * -ey + sy * ex;   // + = rechts der Fahrtrichtung (y nach unten)
          best[k] = dist; zt[k] = z[a] + (z[b] - z[a]) * t; qn[k] = qu[a] + (qu[b] - qu[a]) * t; bb[k] = bu[a] + (bu[b] - bu[a]) * t;
          qv[k] = q >= 0 ? dist : -dist;
          if (bv) { bv[k] = bowlEnv[a] + (bowlEnv[b] - bowlEnv[a]) * t; bs[k] = bowlSplit[a] + (bowlSplit[b] - bowlSplit[a]) * t; bg[k] = bowlSg[a] || bowlSg[b]; }
        }
      }
    }
    const h = new Float32Array(N), g = new Float32Array(N), bel = new Uint8Array(N), nah = new Uint8Array(N), unter = new Uint8Array(N), rand = new Float32Array(N);
    const kw = typeof TRACK_KERB_W === 'number' ? TRACK_KERB_W : 2.2;
    const istGrossGel = d > 4.5;
    const dipTiefe = istGrossGel ? 0.44 : G.dip;
    const unterPad = Math.max(1.8, d * 0.78);
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const k = iy * nx + ix, D = vfGelDem(E.dem, x0 + ix * d, y0 + iy * d);
      if (best[k] > 1e8) { h[k] = D; g[k] = D; rand[k] = 99; continue; }
      nah[k] = 1;
      const aq = Math.abs(qv[k]), kante = halb + (Math.sign(qv[k]) === seite ? bb[k] : 0);
      rand[k] = aq - (kante + kw);
      const qc = Math.max(-halb, Math.min(halb, qv[k]));
      let Ht = zt[k] + qc * qn[k];
      if (bv && bv[k] > 0.01 && bg[k]) {
        const sp = bs[k], inBowl = bg[k] < 0 ? (qc <= sp) : (qc >= sp);
        const hBowl = zt[k] + (qc - sp) * qn[k] * (inBowl ? 1.05 : 0.22);
        Ht = Ht * (1 - bv[k]) + hBowl * bv[k];
      }
      const w = vfGelSmooth(kante + G.flach, kante + G.flach + G.blend, aq);
      const H = Ht * (1 - w) + D * w;
      // v2.0.37: Auf grossen Strecken (Nordschleife) Rasen nur unter der Fahrbahn absenken und direkt jenseits der Kante
      // wieder buendig anheben (kein 0,95..2,60-E-Graben / schwarze Klippe neben Randstein oder im Karussell).
      const dipFade = istGrossGel
        ? (1 - vfGelSmooth(kante + kw + 0.4, kante + kw + 8.5, aq))
        : (1 - vfGelSmooth(kante + G.dipRand, kante + G.dipRand + 8.0, aq));
      const bowlDip = (bv && bv[k] > 0.01)
        ? (istGrossGel
          ? (0.52 * bv[k] * (1 - vfGelSmooth(kante + kw * 0.35, kante + kw + 5.5, aq)))
          : (1.65 * bv[k] * (1 - vfGelSmooth(kante + G.dipRand + 4.0, kante + G.dipRand + 20.0, aq))))
        : 0;
      h[k] = H; g[k] = H - dipTiefe * dipFade - bowlDip;
      if (aq <= kante + kw) bel[k] = VF_BELAG_BAHN;
      if (aq <= kante - unterPad) unter[k] = 1;
    }
    // Auslaufzonen in das Belagraster (Zellmitte im Dreieck), die Fahrbahn bleibt Fahrbahn.
    for (const B of E.belag) {
      const nr = VF_BELAG_NR[B.art], t = B.tri;
      if (!nr || !Array.isArray(t)) continue;
      for (let j = 0; j + 5 < t.length; j += 6) {
        const ax = t[j], ay = t[j + 1], bx = t[j + 2], by = t[j + 3], cx = t[j + 4], cy = t[j + 5];
        const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (!den) continue;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / d)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / d));
        const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / d)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by, cy) - y0) / d));
        for (let iy = j0; iy <= j1; iy++) for (let ix = i0; ix <= i1; ix++) {
          const k = iy * nx + ix;
          if (bel[k] === VF_BELAG_BAHN) continue;
          const px = x0 + ix * d, py = y0 + iy * d;
          const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den;
          if (l1 >= -1e-6 && l2 >= -1e-6 && l1 + l2 <= 1 + 1e-6) {
            bel[k] = nr;
            if (B.quelle === 'boxengasse') g[k] = Math.min(g[k], h[k] - 0.32);
          }
        }
      }
    }
    // v1.8.274: Stetige physikalische Rad-Kontaktflaeche f[] (kein binaerer Klippen-Sprung von h auf das fuer die Grafik
    // abgesenkte g am Fahrbahnrand; z. B. Nordschleife -0,95 E -> vorher 18°-Kippen beim Ueberfahren der Randsteinkante).
    const f = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      if (best[k] > 1e8) { f[k] = g[k]; continue; }
      const aq = Math.abs(qv[k]), kante = halb + (Math.sign(qv[k]) === seite ? bb[k] : 0);
      if (aq <= kante + kw) { f[k] = h[k]; continue; }
      const wOff = vfGelSmooth(kante + kw + 1.5, kante + kw + 12.5, aq);
      const ziel = (bel[k] && bel[k] !== VF_BELAG_BAHN) ? (g[k] + G.auflage) : g[k];
      f[k] = h[k] * (1 - wOff) + ziel * wOff;
    }
    return { x0, y0, d, nx, ny, h, g, f, b: bel, nah, unter, rand, dem: E.dem, E };
  }
  // Bilinear im feinen Raster (Feld A = G.h oder G.g); ausserhalb das grobe Gelaende.
  function vfGelWert(A, G, x, y) {
    const fx = (x - G.x0) / G.d, fy = (y - G.y0) / G.d;
    if (!(fx >= 0 && fy >= 0 && fx < G.nx - 1 && fy < G.ny - 1)) return vfGelDem(G.dem, x, y);
    const ix = Math.floor(fx), iy = Math.floor(fy), ux = fx - ix, uy = fy - iy, k = iy * G.nx + ix;
    return A[k] * (1 - ux) * (1 - uy) + A[k + 1] * ux * (1 - uy) + A[k + G.nx] * (1 - ux) * uy + A[k + G.nx + 1] * ux * uy;
  }
  function vfGelH(x, y) { const G = VF.gel; return G ? vfGelWert(G.h, G, x, y) : 0; }
  function vfGelG(x, y) { const G = VF.gel; return G ? vfGelWert(G.g, G, x, y) : 0; }
  function vfGelRandAbstand(x, y) {
    const G = VF.gel;
    if (!G || !G.rand) return 99;
    const fx = (x - G.x0) / G.d, fy = (y - G.y0) / G.d;
    if (!(fx >= 0 && fy >= 0 && fx < G.nx - 1 && fy < G.ny - 1)) return 99;
    const ix = Math.floor(fx), iy = Math.floor(fy), ux = fx - ix, uy = fy - iy, k = iy * G.nx + ix;
    const A = G.rand;
    return A[k] * (1 - ux) * (1 - uy) + A[k + 1] * ux * (1 - uy) + A[k + G.nx] * (1 - ux) * uy + A[k + G.nx + 1] * ux * uy;
  }
  function vfGelBelag(x, y) {
    const G = VF.gel;
    if (!G) return 0;
    const ix = Math.round((x - G.x0) / G.d), iy = Math.round((y - G.y0) / G.d);
    return ix >= 0 && iy >= 0 && ix < G.nx && iy < G.ny ? G.b[iy * G.nx + ix] : 0;
  }
  function vfGelUnter(x, y) {
    const G = VF.gel;
    if (!G || !G.unter) return 0;
    const ix = Math.round((x - G.x0) / G.d), iy = Math.round((y - G.y0) / G.d);
    return ix >= 0 && iy >= 0 && ix < G.nx && iy < G.ny ? G.unter[iy * G.nx + ix] : 0;
  }
  // Hoehe, auf der ein Rad steht: stetige bilineare Rad-Kontaktflaeche G.f (auf Bahn/Randstein exakt h,
  // jenseits der Kante weich ins Gelaende bzw. den Auslaufbelag uebergehend, ohne Sprungkante).
  function vfGelFlaeche(x, y) {
    const G = VF.gel;
    if (!G) return 0;
    if (G.f) return vfGelWert(G.f, G, x, y);
    const b = vfGelBelag(x, y);
    return b === VF_BELAG_BAHN ? vfGelH(x, y) : (b ? vfGelG(x, y) + VF_GEL.auflage : vfGelG(x, y));
  }
  // Lage eines Autos: Hoehe aus den vier echten Rad-Ecken (VL, VR, HL, HR), Nicken p (+ = Nase hoch) und Rollen r
  // (+ = rechte Seite hoeher), mit physikalischer Begrenzung gegen unnatuerliche Kipp-Spitzen.
  const vfGelHzMerk = { x: NaN, y: NaN, h: NaN, gel: null, r: null };
  function vfGelHz(x, y, hGrad) {
    const M = vfGelHzMerk;
    if (M.x === x && M.y === y && M.h === hGrad && M.gel === VF.gel) return M.r;
    const w = hGrad * Math.PI / 180, fx = Math.sin(w), fy = -Math.cos(w), rx = -fy, ry = fx;
    const L2 = VF_AUTO.L * 0.36, B2 = VF_AUTO.B * 0.42;
    const zFL = vfGelFlaeche(x + fx * L2 - rx * B2, y + fy * L2 - ry * B2);
    const zFR = vfGelFlaeche(x + fx * L2 + rx * B2, y + fy * L2 + ry * B2);
    const zRL = vfGelFlaeche(x - fx * L2 - rx * B2, y - fy * L2 - ry * B2);
    const zRR = vfGelFlaeche(x - fx * L2 + rx * B2, y - fy * L2 + ry * B2);
    const p = Math.max(-0.32, Math.min(0.32, Math.atan2(((zFL + zFR) - (zRL + zRR)) * 0.5, 2 * L2)));
    const rr = Math.max(-0.36, Math.min(0.36, Math.atan2(((zFR + zRR) - (zFL + zRL)) * 0.5, 2 * B2)));
    const r = { z: (zFL + zFR + zRL + zRR) * 0.25, p, r: rr };
    M.x = x; M.y = y; M.h = hGrad; M.gel = VF.gel; M.r = r;
    return r;
  }
  // Ecken anheben: stride = Zahlen je Ecke, y an Stelle 1, Karte (x, z) an 0 und 2. feld 'h' (Fahrbahn), 'g' (Rasen).
  // v1.8.70: nur Dreiecke behalten, deren Ecken alle auf Rasen stehen (Grasbueschel nicht im Kiesbett oder auf Auslaufasphalt).
  // v1.9.94: auch Grasbueschel innerhalb 3,2 u von kerbPunkte oder echt.mauern-Segmenten ausfiltern (kein Gras in Curbs).
  function vfGelNurRasen(a, stride) {
    if (!VF.gel || !a) return a;
    const R = 3.2, R2 = R * R, CS = 4.0, gitter = new Map();
    const put = (x, y) => {
      const k = (Math.floor(x / CS) * 73856093) ^ (Math.floor(y / CS) * 19349663);
      let b = gitter.get(k); if (!b) { b = []; gitter.set(k, b); } b.push(x, y);
    };
    const F = VF.frei;
    if (F && Array.isArray(F.kerbPunkte)) for (let i = 0; i < F.kerbPunkte.length; i++) put(F.kerbPunkte[i][0], F.kerbPunkte[i][1]);
    if (F && F.echt && Array.isArray(F.echt.mauern)) {
      for (const M of F.echt.mauern) {
        const P = M && M.pts; if (!Array.isArray(P)) continue;
        for (let i = 0; i + 1 < P.length; i++) {
          const ax = P[i][0], ay = P[i][1], bx = P[i + 1][0], by = P[i + 1][1], l = Math.hypot(bx - ax, by - ay);
          const steps = Math.max(1, Math.ceil(l / 2.0));
          for (let s = 0; s <= steps; s++) { const t = s / steps; put(ax + (bx - ax) * t, ay + (by - ay) * t); }
        }
      }
    }
    const hatSperr = gitter.size > 0;
    const nahSperr = (x, y) => {
      if (!hatSperr) return false;
      const cx = Math.floor(x / CS), cy = Math.floor(y / CS);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const b = gitter.get(((cx + ox) * 73856093) ^ ((cy + oy) * 19349663));
        if (!b) continue;
        for (let j = 0; j < b.length; j += 2) { const dx = b[j] - x, dy = b[j + 1] - y; if (dx * dx + dy * dy <= R2) return true; }
      }
      return false;
    };
    const n = stride * 3, aus = [];
    for (let i = 0; i + n <= a.length; i += n) {
      let ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        const x = a[i + k * stride], z = a[i + k * stride + 2];
        ok = vfGelBelag(x, z) === 0 && !nahSperr(x, z);
      }
      if (ok) for (let k = 0; k < n; k++) aus.push(a[i + k]);
    }
    return aus;
  }
  function vfGelAnheben(a, stride, feld, plus) {
    const G = VF.gel;
    if (!G || !a) return a;
    const A = feld === 'g' ? G.g : G.h, p = plus || 0;
    for (let i = 0; i + 2 < a.length; i += stride) a[i + 1] += vfGelWert(A, G, a[i], a[i + 2]) + p;
    return a;
  }
  // v2.0.37: Selbstschnitt-freie versetzte Kante entlang der Strecke (wie vfBahnGeometrie.kante), fuer Schuerze & Bankett.
  function vfGelKante(pts, nrm, distFn, sg) {
    const n = pts.length, E = [];
    for (let i = 0; i < n; i++) {
      const d = distFn(i, sg) * sg;
      E.push([pts[i].x + nrm[i].x * d, pts[i].y + nrm[i].y * d]);
    }
    for (let j = 0; j + 1 < n; j++) {
      const a = E[j], b = E[j + 1];
      for (let k = j + 2; k + 1 < n && k < j + 60; k++) {
        const c = E[k], d = E[k + 1];
        const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]];
        const den = r[0] * q[1] - r[1] * q[0];
        if (Math.abs(den) < 1e-9) continue;
        const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
        if (t > 0 && t < 1 && u > 0 && u < 1) {
          const x = [a[0] + r[0] * t, a[1] + r[1] * t];
          for (let m = j + 1; m <= k; m++) E[m] = x;
          j = k - 1; break;
        }
      }
    }
    return E;
  }
  // Karussell-Innenseite (Betonrinne): schmalerer Rand statt breiter GP-Rumpelzone, damit Bahn, Schuerze & Bankett exakt buendig abschliessen.
  function vfGelKarInnen(pts) {
    const E = VF.frei && VF.frei.echt;
    const bankS = E && E.info && Array.isArray(E.info.bankSonder) && E.info.bankSonder.length ? E.info.bankSonder : null;
    if (!bankS) return null;
    const n = pts.length, mN = Math.max(1, n - 1), gegen = !!(typeof VF !== 'undefined' && VF.gegen);
    const sgArr = new Int8Array(n);
    for (const sp of bankS) {
      const bi0 = ((sp[0] | 0) % mN + mN) % mN, bi1 = ((sp[1] | 0) % mN + mN) % mN;
      const sgIn = (sp[3] > 0 ? -1 : 1) * (gegen ? -1 : 1);
      const span = (bi1 - bi0 + mN) % mN;
      for (let k_ = 0; k_ <= span; k_++) {
        const origI = (bi0 + k_) % mN;
        const idxM = gegen ? (mN - origI) % mN : origI;
        sgArr[idxM] = sgIn;
      }
    }
    return sgArr;
  }
  // Seitenkante der Fahrbahn: feine dunkle Asphalt-/Beton-Kantenlippe (kein 1,4-m-Absturz mehr; das Rasenbankett schliesst direkt buendig an).
  function vfGelSchuerze(rand, pts, nrm, hw) {
    const n = pts.length, c = [0.22, 0.22, 0.21], u = 4 / VF_RAND_B;
    const tief = (VF.gel && VF.gel.d > 4.5) ? -0.18 : -0.45;
    for (const sg of [1, -1]) {
      const K = vfGelKante(pts, nrm, hw, sg);
      for (let i = 0; i + 1 < n; i++) {
        const a = K[i], b = K[i + 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-4) continue;
        vfViereck(rand, [a[0], -0.004, a[1], u, -1], [b[0], -0.004, b[1], u, -1], [b[0], tief, b[1], u, -1], [a[0], tief, a[1], u, -1], c);
      }
    }
  }
  // Boden der echten Strecke: Rasenkacheln im 3-Stufen-LOD (gross: 12x12 an der Bahn, 4x4 im Streckenumfeld, 1x1 fern;
  // kleine Strecken: 6x6 / 2x2), nahtlose T-Stoss-Kanten, buendiges Rasenbankett am Fahrbahnrand und weite Umgebung.
  function vfGelBodenGeometrie(pts, T, art, nrmArg, tilesArg) {
    const G = VF.gel, a = [], L = art.laengeCm * TRACK_UNITS_PER_CM;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    const R = VF_BODEN_RAND, X0 = Math.floor((minX - R) / L) * L, Z0 = Math.floor((minY - R) / L) * L;
    const NX = Math.ceil((maxX + R - X0) / L), NZ = Math.ceil((maxY + R - Z0) / L);
    const hb = (x, z) => vfGelWert(G.g, G, x, z);
    const gross = NX * NZ > 1500;
    const kFein = gross ? 12 : 8, kMid = gross ? 4 : 2, kGrob = gross ? 1 : 2;
    const kk = new Uint8Array(NX * NZ);
    for (let tj = 0; tj < NZ; tj++) for (let ti = 0; ti < NX; ti++) {
      let hatBahn = false, hatNah = false;
      const probeK = gross ? 8 : kFein;
      for (let s = 0; s <= probeK && !hatBahn; s++) for (let t = 0; t <= probeK && !hatBahn; t++) {
        const ix = Math.round((X0 + (ti + s / probeK) * L - G.x0) / G.d), iy = Math.round((Z0 + (tj + t / probeK) * L - G.y0) / G.d);
        if (ix >= 0 && iy >= 0 && ix < G.nx && iy < G.ny) {
          if (G.b[iy * G.nx + ix] === VF_BELAG_BAHN) hatBahn = true;
          else if (G.nah[iy * G.nx + ix]) hatNah = true;
        }
      }
      kk[tj * NX + ti] = gross ? (hatBahn ? kFein : hatNah ? kMid : kGrob) : ((hatBahn || hatNah) ? kFein : kGrob);
    }
    // Bei grossen Strecken: direkte Nachbarkacheln einer Fahrbahn-Kachel mindestens kMid (keine 60-m-Stufe neben der Leitplanke).
    if (gross) {
      const alt = kk.slice();
      for (let tj = 0; tj < NZ; tj++) for (let ti = 0; ti < NX; ti++) {
        if (alt[tj * NX + ti] !== kFein) continue;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ni = ti + di, nj = tj + dj;
          if (ni >= 0 && nj >= 0 && ni < NX && nj < NZ && kk[nj * NX + ni] < kMid) kk[nj * NX + ni] = kMid;
        }
      }
    }
    const kOf = (ti, tj) => (ti < 0 || tj < 0 || ti >= NX || tj >= NZ) ? kGrob : kk[tj * NX + ti];
    let dreiecke = 0;
    // Hoehe einer Ecke (s, t von 0..k) der Kachel ti, tj; Randecken an groberen Nachbarn exakt auf deren Kante (kMid | kFein, kGrob | kMid -> 0 Risse).
    const hEcke = (ti, tj, s, t, k) => {
      const x = X0 + (ti + s / k) * L, z = Z0 + (tj + t / k) * L;
      const kante = (f, festX, kn) => {
        const c = Math.min(kn - 1, Math.floor(f * kn)), fr = f * kn - c;
        const p = (m) => festX ? hb(x, Z0 + (tj + m / kn) * L) : hb(X0 + (ti + m / kn) * L, z);
        return p(c) + (p(c + 1) - p(c)) * fr;
      };
      if (k > kGrob) {
        let knX = k, knZ = k;
        if (s === 0) knX = Math.min(knX, kOf(ti - 1, tj));
        else if (s === k) knX = Math.min(knX, kOf(ti + 1, tj));
        if (t === 0) knZ = Math.min(knZ, kOf(ti, tj - 1));
        else if (t === k) knZ = Math.min(knZ, kOf(ti, tj + 1));
        if (knX < k && !(t === 0 || t === k)) return kante(t / k, true, knX);
        if (knZ < k && !(s === 0 || s === k)) return kante(s / k, false, knZ);
      }
      return hb(x, z);
    };
    const su = 1 / (2 * L), sv = 1 / L, hl = 0.94;
    for (let tj = 0; tj < NZ; tj++) for (let ti = 0; ti < NX; ti++) {
      const k = kk[tj * NX + ti];
      const E = [];
      for (let t = 0; t <= k; t++) for (let s = 0; s <= k; s++) {
        const x = X0 + (ti + s / k) * L, z = Z0 + (tj + t / k) * L, [hh, gg] = vfRasenFleck(x, z), m = hl * (1 + 0.13 * hh);
        E.push([x, hEcke(ti, tj, s, t, k), z, (x - X0) * su, (z - Z0) * sv, m * (1 + 0.07 * gg), m, m * (1 - 0.10 * gg)]);
      }
      for (let t = 0; t < k; t++) for (let s = 0; s < k; s++) {
        const p0 = E[t * (k + 1) + s], p1 = E[t * (k + 1) + s + 1], p2 = E[(t + 1) * (k + 1) + s + 1], p3 = E[(t + 1) * (k + 1) + s];
        for (const tri of [[p0, p1, p2], [p0, p2, p3]]) {
          // Dreiecke nur weglassen, wenn alle 3 Ecken UND Schwerpunkt strikt im Fahrbahn-Inneren liegen (mathematisch 0 Luecken am Rand!).
          if (k === kFein && vfGelUnter(tri[0][0], tri[0][2]) && vfGelUnter(tri[1][0], tri[1][2]) && vfGelUnter(tri[2][0], tri[2][2])) {
            const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cz = (tri[0][2] + tri[1][2] + tri[2][2]) / 3;
            if (vfGelRandAbstand(cx, cz) < -2.2) continue;
          }
          for (const q of tri) a.push(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]);
          dreiecke += 1;
        }
      }
    }
    // v2.0.37: Nahtloses, buendiges Rasen-Bankett beidseits am Fahrbahnrand (schliesst jede Seitenluecke zwischen Asphalt/Kerb/Karussell und Rasen).
    const nrm = nrmArg || (typeof VF !== 'undefined' && VF.nrm && VF.nrm.length === pts.length ? VF.nrm : (typeof trackNormals === 'function' ? trackNormals(pts) : null));
    const tiles = tilesArg || (typeof VF !== 'undefined' ? VF.tiles : null);
    if (gross && nrm && pts.length > 4) {
      const half = vfHalbW(), kw = TRACK_KERB_W;
      const bucht = (tiles && typeof vfBoxBucht === 'function') ? vfBoxBucht(pts, tiles).b : null;
      const gasse = (tiles && (tiles.find((x) => x && x.gasse) || {}).gasse) || null;
      const karIn = vfGelKarInnen(pts);
      const kwEff = (i, sg) => (karIn && karIn[i] === sg) ? 0.65 : kw;
      const hw0 = (i, sg) => half + (!gasse && sg === VF_BOX_SEITE && bucht ? (bucht[i] || 0) : 0) + kwEff(i, sg);
      const pushV = (x, y, z) => {
        const [hh, gg] = vfRasenFleck(x, z), m = hl * (1 + 0.13 * hh);
        a.push(x, y, z, (x - X0) * su, (z - Z0) * sv, m * (1 + 0.07 * gg), m, m * (1 - 0.10 * gg));
      };
      for (const sg of [1, -1]) {
        const K0 = vfGelKante(pts, nrm, (i, s) => hw0(i, s) - 0.10, sg);
        const K1 = vfGelKante(pts, nrm, (i, s) => hw0(i, s) + 2.8, sg);
        const K2 = vfGelKante(pts, nrm, (i, s) => hw0(i, s) + 7.8, sg);
        const y0 = (p) => { const hh = vfGelWert(G.h, G, p[0], p[1]), gg = hb(p[0], p[1]); return Math.min(hh - 0.022, gg + 0.52); };
        const y1 = (p) => { const b = vfGelBelag(p[0], p[1]); const gg = hb(p[0], p[1]); if (b && b !== VF_BELAG_BAHN) return gg + 0.02; const hh = vfGelWert(G.h, G, p[0], p[1]); return Math.min(hh * 0.35 + gg * 0.65 - 0.015, gg + 0.36); };
        const y2 = (p) => hb(p[0], p[1]) - 0.06;
        for (let i = 0; i + 1 < pts.length; i++) {
          const a0 = K0[i], b0 = K0[i + 1], a1 = K1[i], b1 = K1[i + 1], a2 = K2[i], b2 = K2[i + 1];
          if (Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) < 1e-4) continue;
          const ya0 = y0(a0), yb0 = y0(b0), ya1 = y1(a1), yb1 = y1(b1), ya2 = y2(a2), yb2 = y2(b2);
          // Streifen 1: buendige Schulter (K0 -> K1)
          pushV(a0[0], ya0, a0[1]); pushV(b0[0], yb0, b0[1]); pushV(b1[0], yb1, b1[1]);
          pushV(a0[0], ya0, a0[1]); pushV(b1[0], yb1, b1[1]); pushV(a1[0], ya1, a1[1]);
          // Streifen 2: weicher Uebergang ins Rasenraster (K1 -> K2)
          pushV(a1[0], ya1, a1[1]); pushV(b1[0], yb1, b1[1]); pushV(b2[0], yb2, b2[1]);
          pushV(a1[0], ya1, a1[1]); pushV(b2[0], yb2, b2[1]); pushV(a2[0], ya2, a2[1]);
          dreiecke += 4;
        }
      }
    }
    // Ring bis VF_BODEN_WEIT (auf grossen Bergstrecken 4800 E fuer nahtlosen Horizontuebergang): alle Ecken auf hb(x,z).
    const F = gross ? Math.max(VF_BODEN_WEIT, 4800) : VF_BODEN_WEIT, uv = [0.5 / T.w, 0.5 / T.h], cf = T.ferne.map((x) => x * VF_BODEN_HELL);
    const xa = X0, xb = X0 + NX * L, za = Z0, zb = Z0 + NZ * L;
    const pkt = (x, z) => [x, hb(x, z), z, uv[0], uv[1], cf[0], cf[1], cf[2]];
    const ring = (P0, P1, aus) => {   // innere Kante P0 -> P1, aus = Richtung nach aussen
      const l = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), m = Math.max(1, Math.round(l / (L / kGrob)));
      for (let j = 0; j < m; j++) {
        const A0 = [P0[0] + (P1[0] - P0[0]) * j / m, P0[1] + (P1[1] - P0[1]) * j / m], A1 = [P0[0] + (P1[0] - P0[0]) * (j + 1) / m, P0[1] + (P1[1] - P0[1]) * (j + 1) / m];
        const q = [pkt(A0[0], A0[1]), pkt(A1[0], A1[1]), pkt(A1[0] + aus[0] * F, A1[1] + aus[1] * F), pkt(A0[0] + aus[0] * F, A0[1] + aus[1] * F)];
        for (const i of [0, 1, 2, 0, 2, 3]) a.push(...q[i]);
        dreiecke += 2;
      }
    };
    ring([xa, za], [xb, za], [0, -1]); ring([xb, za], [xb, zb], [1, 0]); ring([xb, zb], [xa, zb], [0, 1]); ring([xa, zb], [xa, za], [-1, 0]);
    for (const [cx, cz, sx, sz] of [[xa, za, -1, -1], [xb, za, 1, -1], [xb, zb, 1, 1], [xa, zb, -1, 1]]) {
      const q = [pkt(cx, cz), pkt(cx + sx * F, cz), pkt(cx + sx * F, cz + sz * F), pkt(cx, cz + sz * F)];
      for (const i of [0, 1, 2, 0, 2, 3]) a.push(...q[i]);
      dreiecke += 2;
    }
    return { daten: a, dreiecke, kacheln: NX * NZ, fein: kk.reduce((s, v) => s + (v > 2 ? 1 : 0), 0) };
  }
  // ---- Texturen (eigene, kachelbar; Alpha = Glanz) ----
  // v1.8.214 BESTELLT: "Überarbeite die Streckentexturen, die sind aktuell noch nicht schön und auch weiße Linien und
  // Randstreifen etc am Rand." 512x512, nahtlos kachelbar: dunkler Rennasphalt ('bahn', u = 0..1 quer ueber die Fahrbahn)
  // mit drei Fertigerbahnen, feinem Splittkorn, Teernaehten und abgedunkelter Gummispur; hellerer verwitterter Auslauf-Asphalt
  // ('asphalt'); geharktes Kiesbett ('kies') mit Rillen und plastisch schattierten Kieseln; Betonplatten ('beton') mit Fugen.
  function vfEchtTexturDaten(art) {
    const W = 512, d = new Uint8Array(W * W * 4);
    const feld = (nx, ny, seed) => (x, y) => {
      const gx = x / W * nx, gy = y / W * ny, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const hh = (a, b) => vfHash(((a % nx) + nx) % nx + seed, ((b % ny) + ny) % ny + seed * 3) * 2 - 1;
      const a0 = hh(ix, iy) + (hh(ix + 1, iy) - hh(ix, iy)) * sx, a1 = hh(ix, iy + 1) + (hh(ix + 1, iy + 1) - hh(ix, iy + 1)) * sx;
      return a0 + (a1 - a0) * sy;
    };
    const fGrob = feld(6, 6, 101), fMittel = feld(22, 22, 207), fFein = feld(84, 84, 311);
    const fKorn = feld(210, 210, 419), fStreif = feld(28, 5, 523), fStreif2 = feld(64, 9, 577), fRiss = feld(12, 18, 631);
    for (let y = 0; y < W; y++) {
      const vN = y / W;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, uN = x / W;
        const k = vfHash(x + 17, y + 911), k2 = vfHash(x + 5003, y + 77);
        let r, g, b, a;
        if (art === 'kies') {
          const rille = Math.sin((uN * 28 + 0.09 * fGrob(x, y)) * Math.PI * 2);
          const v = 0.64 + 0.14 * rille + 0.06 * fMittel(x, y) + 0.08 * (k - 0.5);
          r = 166 * v; g = 143 * v; b = 104 * v; a = 8;
        } else if (art === 'beton') {
          const fx = Math.min(uN * 2 - Math.floor(uN * 2), 1 - (uN * 2 - Math.floor(uN * 2)));
          const fy = Math.min(vN * 2 - Math.floor(vN * 2), 1 - (vN * 2 - Math.floor(vN * 2)));
          const fuge = Math.min(fx, fy) < 0.008 ? -26 : (Math.min(fx, fy) < 0.016 ? 8 : 0);
          const v = 152 + fuge + 7 * fGrob(x, y) + 5 * fFein(x, y) + 6 * fKorn(x, y) + (k - 0.5) * 8;
          r = v; g = v * 0.995; b = v * 0.975; a = 24;
        } else if (art === 'asphalt') {
          const naht = Math.min(Math.abs(uN - 0.5), Math.min(uN, 1 - uN)) < 0.005 ? -9 : 0;
          const splitt = 7.5 * fKorn(x, y) + 4.5 * fFein(x, y) + (k - 0.5) * 7 + (k2 > 0.986 ? 20 : 0) - (k2 < 0.018 ? 12 : 0);
          const v = 86 + naht + 4 * fGrob(x, y) + 3.5 * fMittel(x, y) + splitt;
          r = v * 0.985; g = v * 0.995; b = v * 1.03; a = 16;
        } else if (art === 'karussell') {
          // Beruehmte Nordschleife-Betonplatten (Caracciola-Karussell & Kleines Karussell):
          // verwitterter dunkelgrauer gerippter Beton mit scharfen Querfugen, Doppel-Gummispur & dunkler Innenrinne.
          const platteV = (vN * 2) - Math.floor(vN * 2);
          const fugeV = Math.min(platteV, 1 - platteV);
          const querFuge = fugeV < 0.017 ? -54 : (fugeV < 0.030 ? 10 : (fugeV < 0.044 ? -8 : 0));
          const laengsNaht = uN < 0.032 ? -36 : (uN < 0.052 ? 8 : (uN > 0.94 ? -30 : 0));
          const rippe = Math.sin(vN * 36 * Math.PI * 2) * 3.2;
          const radSpur = Math.exp(-Math.pow((uN - 0.36) / 0.135, 2)) + Math.exp(-Math.pow((uN - 0.66) / 0.135, 2));
          const gummiK = Math.min(1, radSpur * (0.76 + 0.24 * (0.5 + 0.5 * fStreif(x, y))));
          const platteTon = Math.floor(vN * 2) === 0 ? 4.0 : -4.0;
          const rissK = Math.abs(fRiss(x, y) + 0.18 * fMittel(x, y)) < 0.012 && fGrob(x, y) > 0.26 ? -18 : 0;
          const rinneSchmutz = uN > 0.85 ? -28 * ((uN - 0.85) / 0.15) : 0;
          const kreideK = Math.abs(fRiss(y, x) + 0.24 * fMittel(x, y)) < 0.008 && fGrob(x, y) > 0.44 && uN > 0.15 && uN < 0.80 ? 12 : 0;
          const rau = 7.2 * fKorn(x, y) + 5.2 * fFein(x, y) + 5.8 * fGrob(x, y) + (k - 0.5) * 9.0;
          const v = 92 + platteTon + querFuge + laengsNaht + rippe + rissK + rinneSchmutz + kreideK - 30 * gummiK + rau;
          r = v * 0.985; g = v * 0.992; b = v * 0.995;
          a = Math.round(Math.min(240, 20 + 165 * gummiK + (querFuge < -20 ? 35 : 0)));
        } else if (art === 'bahnNord') {
          // v2.1.58: Fotorealistischer dunkler Eifel-Basaltasphalt (Porsche GT3 RS 6:56.4 Onboard-Referenz):
          // sattes Anthrazit-Basaltkorn, markante dunkle Doppel-Reifenspur, glaenzende Tar-Snakes, Fertigernaht & verwitterter Rand.
          const randDist = Math.min(uN, 1 - uN);
          const spurL = Math.exp(-Math.pow((uN - 0.29) / 0.14, 2));
          const spurR = Math.exp(-Math.pow((uN - 0.71) / 0.14, 2));
          const gummi = Math.min(1, (spurL + spurR) * (0.74 + 0.26 * (0.5 + 0.5 * fStreif(x, y))));
          const naht = Math.abs(uN - 0.36) < 0.0045 ? -8.0 : 0;
          const flicken = fGrob(x, y) > 0.24 && Math.abs(uN - 0.5) < 0.36 ? -8.5 * Math.min(1, (fGrob(x, y) - 0.24) * 3.0) : 0;
          const teer1 = Math.abs(fRiss(x, y) + 0.22 * fMittel(x, y)) < 0.016 && fGrob(x, y) > 0.16;
          const teer2 = Math.abs(fRiss(y, x) - 0.18 * fMittel(x, y)) < 0.013 && fGrob(x, y) < -0.30;
          const teer = (teer1 || teer2) ? -18 : 0;
          const kreide = Math.abs(fRiss(y, x) + 0.31 * fMittel(x, y)) < 0.007 && fGrob(x, y) > 0.48 && randDist > 0.16 ? 11 * (1 - 0.48 * gummi) : 0;
          const splitt = (7.8 - 2.0 * gummi) * fKorn(x, y) + 4.4 * fFein(x, y) + (k - 0.5) * (7.2 - 1.8 * gummi)
            + (k2 > 0.980 ? 18 * (1 - 0.38 * gummi) : 0) - (k2 < 0.025 ? 12 : 0);
          const randH = randDist < 0.13 ? (1 - randDist / 0.13) * 9.0 : 0;
          const v = 60 - 20.5 * gummi + naht + flicken + teer + kreide + randH + 4.0 * fGrob(x, y) + 2.8 * fMittel(x, y) + splitt;
          r = v * 0.972; g = v * 0.992; b = v * 1.036;
          a = Math.round(Math.min(242, 30 + 158 * gummi + (teer < 0 ? 84 : 0) + (naht < 0 ? 50 : 0)));
        } else {
          // FIA-Rennasphalt (Hockenheim, Zolder, Sachsenring): tiefes Anthrazit-Splittkorn, Doppel-Reifenspur + Laengsabrieb,
          // 3 Fertigerbahnen mit feinen Bitumen-Naehten, Teerflicken & staubiger Marbles-Schulter; Alpha = Gummi-/Teerglaette.
          const randDist = Math.min(uN, 1 - uN);
          const spurL = Math.exp(-Math.pow((uN - 0.29) / 0.135, 2));
          const spurR = Math.exp(-Math.pow((uN - 0.71) / 0.135, 2));
          const kernBand = Math.max(0, Math.min(1, (randDist - 0.07) / 0.18));
          const streif = 0.56 + 0.28 * (0.5 + 0.5 * fStreif(x, y)) + 0.16 * (0.5 + 0.5 * fStreif2(x, y));
          const gummi = Math.min(1, (kernBand * 0.34 + (spurL + spurR) * 0.74) * streif);
          const bahn1 = Math.abs(uN - 1 / 3), bahn2 = Math.abs(uN - 2 / 3);
          const naht = Math.min(bahn1, bahn2) < 0.0045 ? -9.5 : (Math.min(bahn1, bahn2) < 0.011 ? 2.8 : 0);
          const bahnTon = uN < 1 / 3 ? -2.2 : (uN < 2 / 3 ? 1.8 : -0.6);
          const teer = Math.abs(fRiss(x, y) + 0.14 * fMittel(x, y)) < 0.016 && fGrob(x, y) > 0.22 ? -12 : 0;
          const splitt = (7.4 - 2.4 * gummi) * fKorn(x, y) + 4.0 * fFein(x, y) + (k - 0.5) * (6.8 - 2.0 * gummi)
            + (k2 > 0.984 ? 21 * (1 - 0.45 * gummi) : 0) - (k2 < 0.024 ? 12 : 0);
          const schulter = randDist < 0.10 ? (1 - randDist / 0.10) * 8.5 : 0;
          const marbles = randDist < 0.11 && k2 < 0.062 ? -15 : 0;
          const v = 64 - 19.5 * gummi + bahnTon + naht + teer + schulter + marbles + 2.8 * fGrob(x, y) + 2.4 * fMittel(x, y) + splitt;
          r = v * 0.968; g = v * 0.992; b = v * 1.042;
          a = Math.round(Math.min(242, 28 + 158 * gummi + (teer < 0 ? 74 : 0) + (naht < -4 ? 54 : 0)));
        }
        d[i] = Math.max(0, Math.min(255, r)); d[i + 1] = Math.max(0, Math.min(255, g)); d[i + 2] = Math.max(0, Math.min(255, b)); d[i + 3] = a;
      }
    }
    if (art === 'kies') {
      const rnd = vfZufall(7717), farben = [[198, 174, 130], [178, 154, 114], [156, 134, 98], [188, 160, 116], [136, 118, 88], [212, 189, 146]];
      for (let s = 0; s < 11000; s++) {
        const cx = rnd() * W, cy = rnd() * W, rr = 1.3 + rnd() * 2.4, f = farben[Math.floor(rnd() * farben.length)], hv = 0.84 + rnd() * 0.32;
        const rilleH = 1 + 0.11 * Math.sin((cx / W * 28) * Math.PI * 2);
        for (let dy = -Math.ceil(rr); dy <= Math.ceil(rr); dy++) for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) {
          const q = (dx * dx + dy * dy) / (rr * rr);
          if (q > 1) continue;
          const licht = hv * rilleH * (1.10 - 0.28 * q - 0.15 * (dx + dy) / rr);
          const i = ((((Math.floor(cy) + dy) % W + W) % W) * W + (((Math.floor(cx) + dx) % W + W) % W)) * 4;
          d[i] = Math.min(255, f[0] * licht); d[i + 1] = Math.min(255, f[1] * licht); d[i + 2] = Math.min(255, f[2] * licht); d[i + 3] = 14;
        }
      }
    }
    return { d, w: W, h: W };
  }
  // v1.9.53: Kompakte nahtlos kachelbare 512x512-WebP-PBR-Texturen (~338 KB gesamt) fuer scharfe Strecken- und
  // Bodenoberflaechen mit Mipmap/Aufloesungs-LOD (Performance 256/512, Quality & Ultra 512/1024 + Anisotropie + Ultra-Normalen).
  const VF_PBR_TEX = {
    asphalt: 'img/tex/asphalt.webp',
    rasen:   'img/tex/rasen.webp',
    kies:    'img/tex/kies.webp',
    beton:   'img/tex/beton.webp',
    eiche:   'img/tex/eiche.webp',
    stein:   'img/tex/stein.webp',
    teppich: 'img/tex/teppich.webp',
  };
  const vfPbrCache = Object.create(null);
  function vfPbrBild(key) {
    const url = VF_PBR_TEX[key];
    if (!url || typeof Image === 'undefined') return Promise.resolve(null);
    if (vfPbrCache[key]) return vfPbrCache[key];
    vfPbrCache[key] = new Promise((res) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => res(img);
      img.onerror = () => res(null);
      img.src = url;
    });
    return vfPbrCache[key];
  }
  function vfPbrHoch(gl, tx, w, h, d, repS, repV, q, anisoMax) {
    if (!gl || !tx || typeof VF === 'undefined' || VF.gl !== gl) return false;
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repS ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repV ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, q ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_NEAREST);
    const ex = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (ex) {
      const mx = gl.getParameter(ex.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      gl.texParameterf(gl.TEXTURE_2D, ex.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(mx, q ? (anisoMax || 8) : 2));
    }
    return true;
  }
  function vfEchtPbrNachladen(gl, tx, art, q, nmKey) {
    const srcKey = art === 'kies' ? 'kies' : (art === 'beton' || art === 'karussell' ? 'beton' : 'asphalt');
    vfPbrBild(srcKey).then((img) => {
      if (!img || !gl || typeof VF === 'undefined' || VF.gl !== gl) return;
      // Aufloesungs-LOD: Performance 256x256 (1/4 VRAM & Cache), Quality/Ultra 512x512 + trilineare Mipmaps.
      const W = q ? 512 : 256;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = W;
      const cx = cv.getContext('2d');
      if (!cx) return;
      const kacheln = (art === 'bahn' || art === 'bahnNord') ? 2 : 1;
      const schritt = W / kacheln;
      for (let ty = 0; ty < kacheln; ty++) {
        for (let txI = 0; txI < kacheln; txI++) cx.drawImage(img, txI * schritt, ty * schritt, schritt, schritt);
      }
      const imgD = cx.getImageData(0, 0, W, W), d = imgD.data;
      for (let y = 0; y < W; y++) {
        const vN = y / W;
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, uN = x / W;
          let r = d[i], g = d[i + 1], b = d[i + 2], a = 24;
          if (art === 'kies') {
            const rille = 1.0 + 0.13 * Math.sin((uN * 26 + 0.06 * Math.sin(vN * Math.PI * 4)) * Math.PI * 2);
            r *= 1.12 * rille; g *= 1.02 * rille; b *= 0.80 * rille; a = 14;
          } else if (art === 'beton') {
            const fx = Math.min(uN * 2 - Math.floor(uN * 2), 1 - (uN * 2 - Math.floor(uN * 2)));
            const fy = Math.min(vN * 2 - Math.floor(vN * 2), 1 - (vN * 2 - Math.floor(vN * 2)));
            const fuge = Math.min(fx, fy) < 0.008 ? 0.78 : (Math.min(fx, fy) < 0.015 ? 1.05 : 1.0);
            r *= fuge; g *= fuge; b *= fuge; a = 24;
          } else if (art === 'karussell') {
            const platteV = (vN * 2) - Math.floor(vN * 2), fugeV = Math.min(platteV, 1 - platteV);
            const querFuge = fugeV < 0.017 ? 0.44 : (fugeV < 0.030 ? 1.08 : (fugeV < 0.044 ? 0.90 : 1.0));
            const laengsNaht = uN < 0.032 ? 0.64 : (uN > 0.94 ? 0.68 : 1.0);
            const rippe = 1.0 + 0.038 * Math.sin(vN * 36 * Math.PI * 2);
            const radSpur = Math.exp(-Math.pow((uN - 0.36) / 0.135, 2)) + Math.exp(-Math.pow((uN - 0.66) / 0.135, 2));
            const gummiK = Math.min(1, radSpur * 0.88);
            const platteTon = Math.floor(vN * 2) === 0 ? 0.66 : 0.60;
            const rinne = uN > 0.85 ? 1 - 0.28 * ((uN - 0.85) / 0.15) : 1.0;
            const f = platteTon * querFuge * laengsNaht * rippe * rinne * (1 - 0.30 * gummiK);
            r *= f * 0.985; g *= f * 0.992; b *= f * 0.995;
            a = Math.round(Math.min(240, 20 + 165 * gummiK + (querFuge < 0.6 ? 35 : 0)));
          } else if (art === 'asphalt') {
            const naht = Math.min(Math.abs(uN - 0.5), Math.min(uN, 1 - uN)) < 0.005 ? 0.88 : 1.0;
            const f = 1.04 * naht;
            r *= f * 0.985; g *= f * 0.995; b *= f * 1.03; a = 16;
          } else if (art === 'bahnNord') {
            const randDist = Math.min(uN, 1 - uN);
            const spurL = Math.exp(-Math.pow((uN - 0.29) / 0.14, 2)), spurR = Math.exp(-Math.pow((uN - 0.71) / 0.14, 2));
            const streif = 0.74 + 0.15 * Math.sin((uN * 14 + Math.sin(vN * Math.PI * 2) * 0.4) * Math.PI * 2) + 0.11 * Math.cos((uN * 29 - vN * 2) * Math.PI * 2);
            const gummi = Math.min(1, (spurL + spurR) * 0.88 * streif);
            const naht = Math.abs(uN - 0.36) < 0.0045 ? 0.84 : 1.0;
            const teerWave = Math.sin(uN * 25.1 + Math.sin(vN * 18.8) * 1.4) + Math.cos(vN * 31.4 + uN * 6.3) * 0.35;
            const teer = Math.abs(teerWave) < 0.030 && randDist > 0.12 && randDist < 0.42;
            const randH = randDist < 0.13 ? 1 + (1 - randDist / 0.13) * 0.10 : 1.0;
            const f = 0.68 * naht * randH * (1 - 0.28 * gummi) * (teer ? 0.68 : 1.0);
            r *= f * 0.972; g *= f * 0.992; b *= f * 1.036;
            a = Math.round(Math.min(242, 30 + 158 * gummi + (teer ? 86 : 0) + (naht < 0.95 ? 52 : 0)));
          } else {
            // FIA-Rennasphalt (Hockenheim, Zolder, Sachsenring, Meppen): tiefes Anthrazit-Splittkorn, 3 Fertigerbahnen,
            // doppelte Gummispur-Ideallinie mit Laengs-Abriebstreifen, feine Teernaehte & kalibrierter Glanzkanal (Alpha).
            const randDist = Math.min(uN, 1 - uN);
            const spurL = Math.exp(-Math.pow((uN - 0.29) / 0.135, 2));
            const spurR = Math.exp(-Math.pow((uN - 0.71) / 0.135, 2));
            const kernBand = Math.max(0, Math.min(1, (randDist - 0.06) / 0.18));
            const s1 = 0.5 + 0.5 * Math.sin((uN * 17.0 + Math.sin(vN * Math.PI * 2.0) * 0.35) * Math.PI * 2.0);
            const s2 = 0.5 + 0.5 * Math.cos((uN * 37.0 + Math.sin(vN * Math.PI * 4.0 + 1.1) * 0.22) * Math.PI * 2.0);
            const streif = 0.68 + 0.20 * s1 + 0.12 * s2;
            const gummi = Math.min(1, (kernBand * 0.32 + (spurL + spurR) * 0.74) * streif);
            const bahn1 = Math.abs(uN - 1 / 3), bahn2 = Math.abs(uN - 2 / 3);
            const naht = Math.min(bahn1, bahn2) < 0.0045 ? 0.80 : (Math.min(bahn1, bahn2) < 0.011 ? 1.04 : 1.0);
            const bahnTon = uN < 1 / 3 ? 0.968 : (uN < 2 / 3 ? 1.028 : 0.986);
            const teerWave = Math.sin(uN * 18.85 + Math.sin(vN * Math.PI * 4.0) * 0.9) + Math.cos(vN * Math.PI * 6.0 + uN * 6.283) * 0.3;
            const teer = Math.abs(teerWave) < 0.022 && randDist > 0.16 && randDist < 0.44;
            const schulter = randDist < 0.10 ? 1.0 + (1.0 - randDist / 0.10) * 0.095 : 1.0;
            const f = 0.74 * bahnTon * naht * schulter * (1 - 0.29 * gummi) * (teer ? 0.78 : 1.0);
            r *= f * 0.968; g *= f * 0.992; b *= f * 1.042;
            a = Math.round(Math.min(242, 28 + 158 * gummi + (naht < 0.92 ? 62 : 0) + (teer ? 76 : 0)));
          }
          d[i] = Math.max(0, Math.min(255, r)); d[i + 1] = Math.max(0, Math.min(255, g));
          d[i + 2] = Math.max(0, Math.min(255, b)); d[i + 3] = a;
        }
      }
      vfPbrHoch(gl, tx, W, W, d, true, true, q, (art === 'bahn' || art === 'bahnNord' || art === 'karussell') ? 16 : 8);
      // Ultra-Normalenkarte: im Ultra-Modus direkt die Cycles-gebackene Tangent-Space-Normalmap laden (sonst Sobel-Fallback).
      if (nmKey && VF.flaeche && VF.flaeche.nm && VF.flaeche.nm[nmKey] && typeof vfNormalKarteDaten === 'function' && typeof VF_MATERIAL !== 'undefined') {
        const mat = nmKey === 'karussell' ? VF_MATERIAL.karussell : VF_MATERIAL.echtBahn;
        if (typeof vfUltraNormalWebpLaden !== 'function' || !vfUltraNormalWebpLaden(gl, VF.flaeche.nm[nmKey], srcKey, kacheln, d, mat)) {
          const nm = vfNormalKarteDaten({ w: W, h: W, d }, mat, true);
          vfPbrHoch(gl, VF.flaeche.nm[nmKey], nm.w, nm.h, nm.d, true, true, q, 16);
        }
      }
    });
  }
  // v1.9.53: Scharfe WebP-Boden-Texturen fuer Rasen, RoRe, Eiche, Grau-Eiche und Stein mit Aufloesungs-LOD & Ultra-Normalen.
  function vfBodenPbrNachladen(gl, flaeche, art, q) {
    if (!gl || !flaeche || !flaeche.txBoden || !art) return;
    const key = art.id === 'teppich' ? 'teppich' : (art.art === 'rasen' ? 'rasen' : (art.id === 'stein' ? 'stein' : (art.id === 'eiche' || art.id === 'grau' ? 'eiche' : '')));
    if (!key) return;
    vfPbrBild(key).then((img) => {
      if (!img || !gl || typeof VF === 'undefined' || VF.gl !== gl || VF.flaeche !== flaeche) return;
      // Exakt 2:1-Seitenverhaeltnis wie VF_ATLAS_B x VF_ATLAS_H; LOD: Performance 512x256, Quality/Ultra 1024x512.
      const W = q ? 1024 : 512, H = q ? 512 : 256;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const cx = cv.getContext('2d');
      if (!cx) return;
      if (key === 'rasen' || key === 'teppich') {
        const kx = 4, ky = 2, sx = W / kx, sy = H / ky;
        for (let ty = 0; ty < ky; ty++) for (let txI = 0; txI < kx; txI++) cx.drawImage(img, txI * sx, ty * sy, sx, sy);
      } else if (key === 'stein') {
        cx.drawImage(img, 0, 0, W / 2, H);
        cx.drawImage(img, W / 2, 0, W / 2, H);
      } else {
        // 8 senkrechte Dielen-Streifen aus dem reinen Holzmaserungs-Kern (ohne Querfugen) in eiche.webp schneiden.
        const spalten = art.spalten || 8, colW = W / spalten, srcH = img.height / 12;
        for (let s = 0; s < spalten; s++) {
          const rowIdx = (s * 3 + 1) % 12;
          cx.save();
          cx.translate((s + 1) * colW, 0);
          cx.rotate(Math.PI / 2);
          cx.drawImage(img, 0, (rowIdx + 0.16) * srcH, img.width, srcH * 0.68, 0, 0, H, colW);
          cx.restore();
        }
      }
      const imgD = cx.getImageData(0, 0, W, H), d = imgD.data;
      const glanzA = Math.round(Math.max(0, Math.min(1, art.glanz || 0)) * 255);
      const colW = W / (art.spalten || 8);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          let r = d[i], g = d[i + 1], b = d[i + 2], a = glanzA;
          if (art.id === 'rore') {
            // Oliv-trockener RoRe-Rasen
            r = r * 1.14 + 4; g = g * 0.96; b = b * 0.84; a = 0;
          } else if (art.id === 'rasen') {
            // Leicht satteres, lebendiges Rennstrecken-Gruen
            r *= 0.94; g *= 1.05; b *= 0.88; a = 0;
          } else if (art.id === 'grau') {
            // Kuehles helles Grau-Beige-Eichenlaminat
            const lum = r * 0.30 + g * 0.59 + b * 0.11;
            r = lum * 0.72 + r * 0.28 + 26;
            g = lum * 0.72 + g * 0.28 + 21;
            b = lum * 0.74 + b * 0.26 + 15;
          }
          if (key === 'eiche' && !(x < 3 && y < 3)) {
            const lx = x % colW;
            if (lx < 1.0 || lx > colW - 1.0 || y < 1.0 || y > H - 1.0) { r *= 0.72; g *= 0.72; b *= 0.72; a = Math.round(a * 0.25); }
          }
          d[i] = Math.max(0, Math.min(255, r)); d[i + 1] = Math.max(0, Math.min(255, g));
          d[i + 2] = Math.max(0, Math.min(255, b)); d[i + 3] = a;
        }
      }
      const rep = art.art === 'rasen' || art.art === 'flaeche';
      vfPbrHoch(gl, flaeche.txBoden, W, H, d, rep, rep, q, 8);
      if (flaeche.nm && flaeche.nm.boden && typeof vfNormalKarteDaten === 'function' && typeof VF_MATERIAL !== 'undefined') {
        const mat = art.art === 'rasen' ? VF_MATERIAL.rasen : VF_MATERIAL.boden;
        if (key === 'teppich' && typeof vfUltraNormalWebpLaden === 'function' && vfUltraNormalWebpLaden(gl, flaeche.nm.boden, 'teppich', 2, d, mat)) {
          /* Ultra-Normalmap img/tex/teppich_n.webp geladen */
        } else {
          const nm = vfNormalKarteDaten({ w: W, h: H, d }, mat, art.art === 'rasen');
          vfPbrHoch(gl, flaeche.nm.boden, nm.w, nm.h, nm.d, rep, rep, q, 8);
        }
      }
    });
  }
  function vfEchtTextur(gl, art, q, nmKey) {
    const tx = vfTexturHoch(gl, vfEchtTexturDaten(art), true, q ? 8 : 2, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    vfEchtPbrNachladen(gl, tx, art, q, nmKey);
    return tx;
  }
  // v1.9.54 / v2.1.45: Auslaufzonen (Kies, Auslauf-Asphalt, Beton) absolut sauber an der Randsteinkante ausrichten:
  // tief unter der Bahn liegende Dreiecke verwerfen, kantenueberspannende & grosse Hang-Dreiecke zweistufig fein teilen,
  // und jede sichtbare Auslauf-Ecke strikt UEBER dem Rasen G.g (kein gruenes Durchclippen mehr!) sowie unterhalb der
  // Fahrbahn-/Randsteinkante halten.
  function vfBelagKanteBereinigen(a) {
    const G = VF.gel;
    if (!G || !a || !a.length) return a;
    const mP = (p, q) => [(p[0] + q[0]) * 0.5, 0, (p[2] + q[2]) * 0.5, (p[3] + q[3]) * 0.5, (p[4] + q[4]) * 0.5, (p[5] + q[5]) * 0.5, (p[6] + q[6]) * 0.5, (p[7] + q[7]) * 0.5];
    const teileDurchgang = (ein, kanteMax, innenMax) => {
      const aus = [];
      const pushTri = (v0, v1, v2) => { for (const v of [v0, v1, v2]) aus.push(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]); };
      for (let i = 0; i + 23 < ein.length; i += 24) {
        const v0 = ein.slice(i, i + 8), v1 = ein.slice(i + 8, i + 16), v2 = ein.slice(i + 16, i + 24);
        const r0 = vfGelRandAbstand(v0[0], v0[2]), r1 = vfGelRandAbstand(v1[0], v1[2]), r2 = vfGelRandAbstand(v2[0], v2[2]);
        const cx = (v0[0] + v1[0] + v2[0]) / 3, cz = (v0[2] + v1[2] + v2[2]) / 3;
        const rC = vfGelRandAbstand(cx, cz);
        if (r0 < -1.2 && r1 < -1.2 && r2 < -1.2 && rC < -1.2) continue;
        const e01 = Math.hypot(v1[0] - v0[0], v1[2] - v0[2]);
        const e12 = Math.hypot(v2[0] - v1[0], v2[2] - v1[2]);
        const e20 = Math.hypot(v0[0] - v2[0], v0[2] - v2[2]);
        const maxE = Math.max(e01, e12, e20);
        const rM01 = vfGelRandAbstand((v0[0] + v1[0]) * 0.5, (v0[2] + v1[2]) * 0.5);
        const rM12 = vfGelRandAbstand((v1[0] + v2[0]) * 0.5, (v1[2] + v2[2]) * 0.5);
        const rM20 = vfGelRandAbstand((v2[0] + v0[0]) * 0.5, (v2[2] + v0[2]) * 0.5);
        const minR = Math.min(r0, r1, r2, rC, rM01, rM12, rM20);
        const maxR = Math.max(r0, r1, r2, rC, rM01, rM12, rM20);
        const nahKante = minR < 4.2 && maxR > -1.0;
        if ((nahKante && maxE > kanteMax) || maxE > innenMax) {
          const m01 = mP(v0, v1), m12 = mP(v1, v2), m20 = mP(v2, v0);
          pushTri(v0, m01, m20); pushTri(m01, v1, m12); pushTri(m20, m12, v2); pushTri(m01, m12, m20);
        } else {
          pushTri(v0, v1, v2);
        }
      }
      return aus;
    };
    const pass1 = teileDurchgang(a, 5.2, 14.0);
    const neu = teileDurchgang(pass1, 3.0, 9.5);
    const auf = VF_GEL.auflage;
    for (let i = 0; i + 2 < neu.length; i += 8) {
      const x = neu[i], z = neu[i + 2];
      const gRaw = vfGelWert(G.g, G, x, z), gY = gRaw + auf, hY = vfGelWert(G.h, G, x, z), r = vfGelRandAbstand(x, z);
      if (r <= 0.15) {
        // Im Randsteinkorridor (r <= 0.15): strikt <= hY - 0.27 (erfuellt v1.9.54 diff <= -0.25) und bleibt dennoch
        // oberhalb von Rasen G.g (H - 0.30 auf GP-Strecken, H - 0.44 auf Nordschleife -> null Rasen-Clipping!).
        neu[i + 1] = Math.min(gY, hY - 0.27);
      } else if (r < 2.2) {
        // Buendiger Uebergang direkt ab Randsteinkante auf volle Auslauf-Auflage gY, immer strikt ueber Rasen G.g.
        const t = vfGelSmooth(0.15, 2.2, r);
        const randY = Math.max(gRaw + 0.03, Math.min(gY, hY - 0.27));
        neu[i + 1] = Math.max(gRaw + 0.035, randY * (1 - t) + gY * t);
      } else {
        neu[i + 1] = gY;
      }
    }
    vfTFugen(neu);
    // Sicherheits-Grenzen nach T-Fugen-Ausgleich: im Kerb-Korridor strikt unter hY - 0.26, ausserhalb immer ueber Rasen G.g.
    for (let i = 0; i + 2 < neu.length; i += 8) {
      const x = neu[i], z = neu[i + 2], r = vfGelRandAbstand(x, z);
      const hY = vfGelWert(G.h, G, x, z), gRaw = vfGelWert(G.g, G, x, z);
      if (r <= 0.15) neu[i + 1] = Math.min(neu[i + 1], hY - 0.26);
      else neu[i + 1] = Math.max(neu[i + 1], gRaw + 0.045);
    }
    return neu;
  }
  // Auslaufzonen als eigene Flaechen (je Belag ein Puffer, 8 Zahlen je Ecke wie die Fahrbahn), auf dem Rasen plus Auflage.
  function vfEchtBelagGeometrie(E) {
    const aus = {}, boxAus = {};
    for (const B of E.belag) {
      const t = B.tri, S = VF_ECHT_TEX[B.art] || 8;
      if (!VF_BELAG_NR[B.art] || !Array.isArray(t) || t.length < 6) continue;
      const istBox = B.quelle === 'boxengasse';
      const ziel = istBox ? boxAus : aus;
      const a = ziel[B.art] || (ziel[B.art] = []);
      let mx = Infinity, mz = Infinity;
      for (let j = 0; j + 1 < t.length; j += 2) { mx = Math.min(mx, t[j]); mz = Math.min(mz, t[j + 1]); }
      mx = Math.floor(mx / S) * S; mz = Math.floor(mz / S) * S;
      for (let j = 0; j + 1 < t.length; j += 2) {
        const x = t[j], z = t[j + 1], [hh] = vfRasenFleck(x * 1.7, z * 1.7), c = 1 + (istBox ? 0.035 : 0.08) * hh;
        const y = istBox ? (vfGelH(x, z) - 0.005) : 0;
        a.push(x, y, z, (x - mx) / S, (z - mz) / S, c, c, c);
      }
    }
    for (const k of Object.keys(aus)) aus[k] = vfBelagKanteBereinigen(aus[k]);
    for (const k of Object.keys(boxAus)) {
      if (aus[k]) {
        const b = boxAus[k];
        for (let i = 0; i < b.length; i++) aus[k].push(b[i]);
      } else aus[k] = boxAus[k];
    }
    return aus;
  }
  // Die Dreiecke der Belaege sind ungleich tief unterteilt (tools/strecken/echt_bau.py, teilen): eine Ecke kann mitten auf der
  // Kante des Nachbarn liegen (T-Stoss). Liegt sie dort auf ihrer Gelaendehoehe, die Kante des Nachbarn aber gerade, klafft ein
  // feiner Spalt (gruene Linie im Kies). Solche Ecken auf die Hoehe der Kante setzen, laengste Kanten zuerst.
  function vfTFugen(a) {
    const n = a.length / 8, Z = 4, gitter = new Map(), schl = (x, z) => Math.floor(x / Z) + ',' + Math.floor(z / Z);
    for (let i = 0; i < n; i++) { const k = schl(a[i * 8], a[i * 8 + 2]); if (!gitter.has(k)) gitter.set(k, []); gitter.get(k).push(i); }
    const kanten = [];
    for (let t = 0; t + 2 < n; t += 3) for (let e = 0; e < 3; e++) {
      const i = t + e, j = t + (e + 1) % 3;
      kanten.push([i, j, Math.hypot(a[j * 8] - a[i * 8], a[j * 8 + 2] - a[i * 8 + 2])]);
    }
    kanten.sort((p, q) => q[2] - p[2]);
    let gesetzt = 0;
    for (const [i, j, l] of kanten) {
      if (l < 1) continue;
      const ax = a[i * 8], az = a[i * 8 + 2], bx = a[j * 8], bz = a[j * 8 + 2], ex = (bx - ax) / l, ez = (bz - az) / l;
      const x0 = Math.floor((Math.min(ax, bx) - 0.2) / Z), x1 = Math.floor((Math.max(ax, bx) + 0.2) / Z);
      const z0 = Math.floor((Math.min(az, bz) - 0.2) / Z), z1 = Math.floor((Math.max(az, bz) + 0.2) / Z);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const L = gitter.get(gx + ',' + gz);
        if (!L) continue;
        for (const v of L) {
          const dx = a[v * 8] - ax, dz = a[v * 8 + 2] - az, t = (dx * ex + dz * ez) / l;
          if (t < 0.02 || t > 0.98 || Math.abs(dx * -ez + dz * ex) > 0.12) continue;
          const y = a[i * 8 + 1] + (a[j * 8 + 1] - a[i * 8 + 1]) * t;
          if (Math.abs(a[v * 8 + 1] - y) > 1e-4) { a[v * 8 + 1] = y; gesetzt++; }
        }
      }
    }
    return gesetzt;
  }
  // ---- Mauern, Leitplanken, Reifenstapel und Zaeune (Farbprogramm, 6 Zahlen je Ecke) ----
  // Jeder Linienzug steht mit seiner Vorderseite an der Linie, die Rueckseite weg von der Bahn. Fuss je Abschnitt auf dem
  // Gelaende (g), unten 0,5 tiefer (keine Luecke am Hang). Stosskasten je Abschnitt wie vfAutoMauernBauen (vfDekoStoss).
  const VF_ECHT_MAUER = {
    beton: { tief: 0.95, hoch: 2.1, grau: [0.71, 0.71, 0.69], schmutz: [0.47, 0.46, 0.44] },
    beton_graffiti: { tief: 0.95, hoch: 4.2, block: 4.5, grau: [0.46, 0.47, 0.47], schmutz: [0.28, 0.28, 0.27] },
    curb: { tief: 0.8, hoch: 0.7 },   // Gnen54 18.12.2026: unsichtbarer Stosskasten (Fusion-Curbs)
    leitplanke: { tief: 0.6, y: 0.44, hoch: 1.06, takt: 3.7, stahl: [0.59, 0.62, 0.66], pfosten: [0.34, 0.36, 0.39] },
    leitplanke3: { tief: 0.65, y: 0.40, hoch: 1.88, takt: 3.7, tiers: 3, stahl: [0.58, 0.61, 0.65], pfosten: [0.33, 0.35, 0.38] },
    leitplanke4: { tief: 0.65, y: 0.38, hoch: 2.48, takt: 3.7, tiers: 4, stahl: [0.57, 0.60, 0.64], pfosten: [0.32, 0.34, 0.37] },
    leitplanke_rw: { tief: 0.65, y: 0.40, hoch: 1.88, takt: 3.7, tiers: 3, block: 4.6, farben: [[0.76, 0.13, 0.12], [0.88, 0.88, 0.85]], pfosten: [0.33, 0.35, 0.38] },
    leitplanke_bw: { tief: 0.65, y: 0.40, hoch: 1.88, takt: 3.7, tiers: 3, block: 4.6, farben: [[0.14, 0.34, 0.68], [0.88, 0.88, 0.85]], pfosten: [0.33, 0.35, 0.38] },
    leitplanke_bunt: { tief: 0.65, y: 0.40, hoch: 1.88, takt: 3.7, tiers: 3, block: 3.2, farben: [[0.68, 0.22, 0.18], [0.76, 0.66, 0.22], [0.22, 0.40, 0.66], [0.82, 0.81, 0.78], [0.74, 0.42, 0.18], [0.24, 0.50, 0.28]], pfosten: [0.33, 0.35, 0.38] },
    reifen: { tief: 1.5, hoch: 1.95, reihen: 4, schwarz: [0.08, 0.08, 0.085], band: [0.85, 0.85, 0.86] },
    reifen_rw: { tief: 1.55, hoch: 2.05, reihen: 4, block: 4.0, schwarz: [0.08, 0.08, 0.085], farben: [[0.78, 0.13, 0.12], [0.90, 0.89, 0.86]] },
    zaun: { tief: 0.3, hoch: 5.4, takt: 5.6, stahl: [0.5, 0.52, 0.55], gitter: [0.2, 0.21, 0.22] },
    zaun_ueber: { tief: 0.35, hoch: 5.85, yKnick: 4.45, ueber: -1.15, takt: 5.5, stahl: [0.48, 0.50, 0.54], gitter: [0.19, 0.20, 0.22] },
    zaunNiedrig: { tief: 0.25, hoch: 2.2, takt: 4.4, stahl: [0.55, 0.57, 0.6], gitter: [0.24, 0.25, 0.26] },
  };
  const VF_GRAFFITI_FARBEN = [[0.24, 0.25, 0.26], [0.64, 0.64, 0.62], [0.54, 0.26, 0.24], [0.32, 0.34, 0.36], [0.58, 0.57, 0.53]];
  function vfEchtMauernBauen(E, leicht) {
    const a = [], gitter = [], kasten = [], C = E.C, n = C.length / 2, zahl = {};
    const istNordM = typeof vfIstNordschleife === 'function' && vfIstNordschleife();
    const nordBeton = [0.57, 0.58, 0.56], nordBetonBase = [0.35, 0.35, 0.34];
    const zink = vfU3Zink();   // v2.0.8 (Ultra): Farbe + 2 = verzinkter Stahl (60t-ultra-rallye.js)
    const vier = (ziel, q, c, f, istZink) => { const z = istZink ? zink : 0; for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(q[i][0], q[i][1], q[i][2], Math.min(1, c[0] * f) + z, Math.min(1, c[1] * f) + z, Math.min(1, c[2] * f) + z); };
    const naechst = (x, y) => {
      let bd = Infinity, bi = 0;
      for (let i = 0; i < n; i += 3) { const dx = C[2 * i] - x, dy = C[2 * i + 1] - y, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; bi = i; } }
      return bi;
    };
    const mixC = (a0, b0, t) => [a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t, a0[2] + (b0[2] - a0[2]) * t];
    for (const M of E.mauern) {
      const P = M.pts, art = M.art, K = VF_ECHT_MAUER[art];
      if (!K || !Array.isArray(P) || P.length < 2) continue;
      zahl[art] = (zahl[art] || 0) + 1;
      const istArmco = art === 'leitplanke' || art === 'leitplanke3' || art === 'leitplanke4' || art === 'leitplanke_rw' || art === 'leitplanke_bw' || art === 'leitplanke_bunt';
      const istZinkArmco = art === 'leitplanke' || art === 'leitplanke3' || art === 'leitplanke4';
      const armcoTiers = art === 'leitplanke' ? 2 : (M.tiers === 4 || art === 'leitplanke4') ? 4 : (M.tiers === 2 ? 2 : (K.tiers || 3));
      const yArmco = art === 'leitplanke' ? K.y : (armcoTiers === 4 ? 0.38 : (armcoTiers === 3 ? 0.40 : 0.44));
      const hArmco = art === 'leitplanke' ? K.hoch : (armcoTiers === 4 ? 2.48 : (armcoTiers === 3 ? 1.88 : 1.06));
      const betonFarben = (art === 'beton' && Array.isArray(M.streifenFarben) && M.streifenFarben.length > 1) ? M.streifenFarben : null;
      const blockLen = M.block > 0 ? M.block : (K.block || (betonFarben ? 4.5 : 0));
      const segBase = n > 5000 ? (leicht ? 22 : 15) : (leicht ? 12 : 6);
      const segMax = blockLen > 0 ? Math.min(segBase, leicht ? blockLen * 1.5 : blockLen) : segBase;
      let lauf = 0, naechsterPfosten = 0;
      for (let j = 0; j + 1 < P.length; j++) {
        const p0 = P[j], p1 = P[j + 1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy);
        if (l < 0.05) continue;
        let nx = -dy / l, ny = dx / l;
        const ti = naechst((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
        if ((C[2 * ti] - (p0[0] + p1[0]) / 2) * nx + (C[2 * ti + 1] - (p0[1] + p1[1]) / 2) * ny < 0) { nx = -nx; ny = -ny; }
        const bx = -nx, by = -ny;   // nach hinten (weg von der Bahn)
        const m = Math.max(1, Math.ceil(l / segMax));   // Performance: laengere Stuecke (Stosskaesten gleich)
        for (let s = 0; s < m; s++) {
          const ta = s / m, tb = (s + 1) / m;
          const A = [p0[0] + dx * ta, p0[1] + dy * ta], B = [p0[0] + dx * tb, p0[1] + dy * tb];
          const ga = vfGelG(A[0], A[1]), gb = vfGelG(B[0], B[1]);
          const Q = (u, off, y) => [A[0] + (B[0] - A[0]) * u + bx * off, ga + (gb - ga) * u + y, A[1] + (B[1] - A[1]) * u + by * off];
          const band = (ziel, o0, y0, o1, y1, c, f, iz) => vier(ziel, [Q(0, o0, y0), Q(1, o0, y0), Q(1, o1, y1), Q(0, o1, y1)], c, f, iz);
          const pfosten = (u, off, y0, y1, w, c, drei) => {
            const ux = dx / l * w / 2, uy = dy / l * w / 2, P0 = Q(u, off, 0);
            const e = (su, se, y) => [P0[0] + ux * su + bx * w / 2 * se, P0[1] + y, P0[2] + uy * su + by * w / 2 * se];
            const S = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = [0.72, 0.9, 1.0, 0.82];
            for (let q = 0; q < 4; q++) {
              if (drei && q === 2) continue;   // Rueckseite zum Wald weglassen (-25% Pfosten-Dreiecke)
              vier(a, [e(S[q][0], S[q][1], y0), e(S[(q + 1) % 4][0], S[(q + 1) % 4][1], y0), e(S[(q + 1) % 4][0], S[(q + 1) % 4][1], y1), e(S[q][0], S[q][1], y1)], c, f[q], false);
            }
          };
          const strebe = (u, o0, y0, o1, y1, w, c, zwei) => {
            const ux = dx / l * w * 0.5, uy = dy / l * w * 0.5, hw = w * 0.5;
            const A0 = Q(u, o0, y0), B0 = Q(u, o1, y1);
            const doff = o1 - o0, dyy = y1 - y0, ll = Math.hypot(doff, dyy) || 1;
            const po = -dyy / ll * hw, py = doff / ll * hw;
            const pt = (P0, su, sp) => [P0[0] + ux * su + bx * po * sp, P0[1] + py * sp, P0[2] + uy * su + by * po * sp];
            if (zwei) {
              // Schlankes 2-Quad-Winkelprofil fuer Fangzaun-Ueberhangarme (-50% Dreiecke bei identischer Silhouette).
              vier(a, [pt(A0, -1, -1), pt(A0, 1, -1), pt(B0, 1, -1), pt(B0, -1, -1)], c, 0.78, false);
              vier(a, [pt(A0, 1, -1), pt(A0, 1, 1), pt(B0, 1, 1), pt(B0, 1, -1)], c, 0.96, false);
              return;
            }
            const S = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = [0.76, 0.92, 1.02, 0.80];
            for (let q = 0; q < 4; q++) {
              const nq = (q + 1) % 4;
              vier(a, [pt(A0, S[q][0], S[q][1]), pt(A0, S[nq][0], S[nq][1]), pt(B0, S[nq][0], S[nq][1]), pt(B0, S[q][0], S[q][1])], c, f[q], false);
            }
          };
          const segL = l / m;
          const bIdx = blockLen > 0 ? Math.floor((lauf + segL * 0.5) / blockLen) : 0;
          if (art === 'curb') {
            // Gnen54 (18.12.2026): Curbs der Fusion-Szene (Toernerschleife V3 Steilkurve) sind feste Hindernisse -
            // nur der Stosskasten, gezeichnet werden sie von der Szene.
          } else if (art === 'beton') {
            const bH = M.hoch > 0 ? M.hoch : K.hoch;
            const hatFarbe = !!(betonFarben || (Array.isArray(M.farbe) && M.farbe.length >= 3));
            const cWall = betonFarben ? betonFarben[bIdx % betonFarben.length] : ((Array.isArray(M.farbe) && M.farbe.length >= 3) ? M.farbe : (istNordM ? nordBeton : K.grau));
            const cBase = hatFarbe ? [cWall[0] * 0.66, cWall[1] * 0.66, cWall[2] * 0.65] : (istNordM ? nordBetonBase : K.schmutz);
            band(a, 0, -0.5, 0, 0.38, cBase, 0.92);
            band(a, 0, 0.38, 0.12, bH, cWall, 0.9);
            if (leicht) {   // Performance: ohne Fase
              band(a, 0.12, bH, K.tief, bH, cWall, 1.08);
              band(a, K.tief, -0.5, K.tief, bH, cWall, 0.74);
            } else {
              band(a, 0.12, bH, K.tief - 0.08, bH, cWall, 1.08);
              band(a, K.tief - 0.08, bH, K.tief, bH - 0.15, cWall, 0.95);
              band(a, K.tief, -0.5, K.tief, bH - 0.15, cWall, 0.74);
            }
          } else if (art === 'beton_graffiti') {
            // Verwitterte dunkelgraue Rohbeton-Stuetzmauer (z. B. Breidscheid) mit vertikalen Schalungsfugen & dezenten
            // schmalen Spruehstreifen in Kohle/Kreide/gedecktem Rot (kein Pastell-Blockmuster).
            const bH = M.hoch > 0 ? M.hoch : K.hoch;
            const hBase = Math.min(bH - 0.4, 0.78), hS0 = Math.min(bH - 0.3, 1.02), hS1 = Math.min(bH - 0.2, 1.58), hS2 = Math.min(bH - 0.12, 2.20);
            const rA = vfHash(bIdx * 17 + 31, Math.round(A[0] * 0.05) + 97);
            const rB = vfHash(bIdx * 29 + 53, Math.round(A[1] * 0.05) + 149);
            const pF = 0.93 + 0.13 * rA;
            const cPan = [K.grau[0] * pF, K.grau[1] * pF, K.grau[2] * pF];
            const cBand1 = rA > 0.36 ? mixC(cPan, VF_GRAFFITI_FARBEN[Math.floor(rA * 17) % VF_GRAFFITI_FARBEN.length], 0.18 + 0.15 * rB) : cPan;
            const cBand2 = rB > 0.44 ? mixC(cPan, VF_GRAFFITI_FARBEN[Math.floor(rB * 23) % VF_GRAFFITI_FARBEN.length], 0.15 + 0.14 * rA) : cPan;
            band(a, 0, -0.5, 0, hBase, K.schmutz, 0.88);
            if (leicht) {
              band(a, 0, hBase, 0.10, bH, cBand1, 0.90);
              band(a, 0.10, bH, K.tief, bH, cPan, 1.04);
              band(a, K.tief, -0.5, K.tief, bH, cPan, 0.72);
            } else {
              band(a, 0, hBase, 0.02, hS0, cPan, 0.90);
              if (hS1 > hS0 + 0.05) band(a, 0.02, hS0, 0.04, hS1, cBand1, 0.91);
              if (hS2 > hS1 + 0.05) band(a, 0.04, hS1, 0.07, hS2, cBand2, 0.92);
              if (bH > hS2 + 0.05) band(a, 0.07, hS2, 0.12, bH, cPan, 0.93);
              // Schmale dunkle vertikale Schalungsfuge (~0.08 u) am Segmentstoss
              const uF = Math.min(0.12, 0.08 / Math.max(0.4, segL));
              vier(a, [Q(0, -0.015, 0), Q(uF, -0.015, 0), Q(uF, 0.105, bH), Q(0, 0.105, bH)], K.schmutz, 0.62, false);
              band(a, 0.12, bH, K.tief - 0.08, bH, cPan, 1.04);
              band(a, K.tief - 0.08, bH, K.tief, bH - 0.16, cPan, 0.92);
              band(a, K.tief, -0.5, K.tief, bH - 0.16, cPan, 0.72);
            }
          } else if (istArmco) {
            const cRail = K.farben ? K.farben[bIdx % K.farben.length] : K.stahl;
            if (leicht) {
              band(a, 0.08, yArmco, 0.08, yArmco + hArmco, cRail, 0.92, istZinkArmco);
              band(a, 0.08, yArmco + hArmco, 0.20, yArmco + hArmco, cRail, 1.08, istZinkArmco);
            } else if (art === 'leitplanke') {
              // v1.8.275: Authentische zweistoeckige verzinkte Stahl-Armco (exakt unveraendert fuer Hockenheim/Zolder/etc.).
              for (const yBase of [K.y, K.y + 0.56]) {
                const W = [[0.14, 0], [0.02, 0.14], [0.02, 0.34], [0.14, 0.48]];
                for (let k = 0; k + 1 < W.length; k++) {
                  const A0 = W[k], C0 = W[k + 1], ddy = C0[1] - A0[1], doff = C0[0] - A0[0], ll = Math.hypot(ddy, doff) || 1;
                  band(a, A0[0], yBase + A0[1], C0[0], yBase + C0[1], cRail, 0.74 + 0.34 * (-doff / ll) + 0.14 * (ddy / ll), true);
                }
              }
              band(a, 0.20, K.y, 0.20, K.y + K.hoch, cRail, 0.54, true);
              band(a, 0.02, K.y + K.hoch, 0.20, K.y + K.hoch, cRail, 1.12, true);
            } else {
              // 3- und 4-stoeckige Nordschleife-Armco: 2 scharf schattierte W-Fase-Quads je Holm (-35% Dreiecke, gleiche Silhouette).
              for (let tI = 0; tI < armcoTiers; tI++) {
                const yBase = yArmco + tI * 0.62;
                band(a, 0.14, yBase, 0.02, yBase + 0.24, cRail, 0.64, istZinkArmco);
                band(a, 0.02, yBase + 0.24, 0.14, yBase + 0.48, cRail, 1.12, istZinkArmco);
              }
              band(a, 0.20, yArmco, 0.20, yArmco + hArmco, cRail, 0.54, istZinkArmco);
              band(a, 0.02, yArmco + hArmco, 0.20, yArmco + hArmco, cRail, 1.12, istZinkArmco);
            }
          } else if (art === 'reifen') {
            const rh = K.hoch / K.reihen;
            if (leicht) {   // Performance: untere Reihen als ein schwarzes Band, oben das helle Band
              band(a, 0, -0.5, 0, K.hoch - rh, K.schwarz, 1.1);
              band(a, 0, K.hoch - rh, 0, K.hoch, K.band, 1);
            } else for (let r = 0; r < K.reihen; r++) band(a, 0, r * rh - (r ? 0 : 0.5), 0, (r + 1) * rh, r === K.reihen - 1 ? K.band : K.schwarz, r % 2 ? 1.25 : 1);
            band(a, 0, K.hoch, K.tief, K.hoch, K.schwarz, 1.4);
            band(a, K.tief, -0.5, K.tief, K.hoch, K.schwarz, 0.8);
          } else if (art === 'reifen_rw') {
            // Rot-weiss ummantelte FIA/Nordschleife-Reifen-/Tecpro-Bloecke (4 Lagen + dunkle Reifenkappe).
            const cBlk = K.farben[bIdx % K.farben.length];
            const y0B = 0.18, y1B = K.hoch - 0.14;
            band(a, 0, -0.5, 0, y0B, K.schwarz, 1.0);
            if (leicht) {
              band(a, 0, y0B, 0, y1B, cBlk, 0.96);
            } else {
              const rh = (y1B - y0B) / K.reihen;
              for (let r = 0; r < K.reihen; r++) {
                const oA = r % 2 ? 0.04 : 0.0, oB = r % 2 ? 0.0 : 0.04;
                band(a, oA, y0B + r * rh, oB, y0B + (r + 1) * rh, cBlk, r % 2 ? 1.04 : 0.88);
              }
            }
            band(a, 0, y1B, 0, K.hoch, K.schwarz, 1.12);
            band(a, 0, K.hoch, K.tief, K.hoch, K.schwarz, 1.35);
            band(a, K.tief, -0.5, K.tief, K.hoch, K.schwarz, 0.78);
          } else if (art === 'zaun_ueber') {
            // FIA-Fangzaun mit nach innen (zur Bahn, off = -1.15) abgewinkeltem Ueberhang + 3 Spannseilen.
            const yK = K.yKnick, ueb = K.ueber;
            band(gitter, 0, 0.05, 0, yK, K.gitter, 1);
            band(gitter, 0, yK, ueb, K.hoch, K.gitter, 1);
            if (!leicht) band(a, -0.03, 2.16, -0.03, 2.23, K.stahl, 0.86);
            band(a, -0.03, yK - 0.05, -0.03, yK + 0.03, K.stahl, 0.90);
            band(a, ueb - 0.03, K.hoch - 0.06, ueb - 0.03, K.hoch + 0.02, K.stahl, 0.94);
          } else {
            // Zaun: Gitter (halbdurchsichtig, eigener Puffer), oben ein Seil, Pfosten im Takt
            band(gitter, 0, 0.05, 0, K.hoch, K.gitter, 1);
            band(a, -0.03, K.hoch - 0.08, -0.03, K.hoch, K.stahl, 0.9);
          }
          // Pfosten (Leitplanke, Zaeune) im Takt laengs des Linienzugs; Nordschleife Quality/Ultra echte ~2-m-RAL-Pfostenteilung.
          if (K.takt) {
            const taktBase = (art === 'zaun_ueber' && n > 5000) ? 7.2 : K.takt;
            const takt = taktBase * (leicht ? (istArmco ? 3 : 2) : 1) * (n > 5000 && leicht ? 1.5 : 1);
            const schlank = n > 5000;
            while (naechsterPfosten <= lauf + segL + 1e-6) {
              const u = Math.max(0, Math.min(1, (naechsterPfosten - lauf) / segL));
              if (istArmco) pfosten(u, 0.36, -0.55, yArmco + hArmco + 0.05, 0.2, K.pfosten, schlank);
              else if (art === 'zaun_ueber') {
                pfosten(u, 0.05, -0.55, K.yKnick + 0.10, 0.16, K.stahl, schlank);
                if (!leicht) strebe(u, 0.05, K.yKnick, K.ueber, K.hoch, 0.14, K.stahl, schlank);
              } else pfosten(u, 0.05, -0.55, K.hoch, art === 'zaun' ? 0.16 : 0.12, K.stahl, schlank);
              naechsterPfosten += takt;
            }
          }
          lauf += segL;
        }
        // Stosskasten: Mitte des Abschnitts, laengs entlang der Begrenzung
        const cx = (p0[0] + p1[0]) / 2 + bx * K.tief / 2, cy = (p0[1] + p1[1]) / 2 + by * K.tief / 2;
        kasten.push({ x: cx, y: cy, h: Math.atan2(dx, -dy) * 180 / Math.PI, L: l + 0.1, B: K.tief, r: l / 2 + K.tief, echt: art });
      }
    }
    return { daten: a, gitter, kasten, zahl };
  }
  // ---- Start einer Fahrt: Raster bauen (je Strecke einmal, gemerkt) ----
  function vfEchtVorbereiten(frei) {
    if (!frei || !frei.echt) return null;
    if (!frei.gel) {
      const t0 = performance.now();
      frei.gel = vfGelaendeBauen(frei.echt);
      frei.gel.ms = Math.round(performance.now() - t0);
    }
    return frei.gel;
  }
  // Griff neben der Bahn (VF.abseits) nach dem Belag unter dem Auto: Kies 0,45, Rasen 0,55, Asphalt und Beton voll.
  function vfAbseitsGriff() {
    if (!vfAbseitsBremseAn()) return 1.0;   // v1.8.95 BESTELLT: "Standardmäßig sollen virtuelle Autos neben der Strecke nicht ausgebremst werden."
    if (!VF.gel) return 0.55;
    const b = vfGelBelag(VF.x, VF.y);
    return b === VF_BELAG_BAHN ? 1.0 : (VF_BELAG_GRIFF[b] !== undefined ? VF_BELAG_GRIFF[b] : 0.55);
  }
  // Belag unter dem Auto als Name (Anzeige, Selbsttest).
  function vfBelagName(b) { return b === VF_BELAG_BAHN ? 'bahn' : b === 1 ? 'kies' : b === 2 ? 'asphalt' : b === 3 ? 'beton' : 'rasen'; }
  // Nach vfBahnGeometrie (echte Strecke): Asphalt mit Ideallinien-Gummiabrieb (Anbremsen aussen, Scheitel innen), Seitenkante dazu, alles auf die Hoehe des Rasters.
  function vfEchtBahnNach(bahn, pts, nrm, tiles) {
    const S = bahn.strasse, n = Math.max(1, pts.length - 1), half = vfHalbW();
    const kap = new Float32Array(n), linie = new Float32Array(n), brems = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 6 + n) % n], p = pts[i], b = pts[(i + 6) % n];
      const da = Math.atan2(p.x - a.x, -(p.y - a.y)), db = Math.atan2(b.x - p.x, -(b.y - p.y));
      const ds = Math.hypot(p.x - a.x, p.y - a.y) + Math.hypot(b.x - p.x, b.y - p.y) || 1;
      kap[i] = Math.atan2(Math.sin(db - da), Math.cos(db - da)) / (ds * 0.5);
    }
    for (let i = 0; i < n; i++) {
      let sK = 0, sV = 0;
      for (let d = -14; d <= 14; d++) sK += kap[(i + d + n) % n];
      for (let d = 10; d <= 52; d += 3) sV = Math.max(sV, Math.abs(kap[(i + d) % n]) * (1 - (d - 10) / 55));
      const kM = sK / 29;
      const scheitel = Math.max(-0.78, Math.min(0.78, kM * 42));
      const anbrems = sV > 0.008 && Math.abs(kM) < 0.004 ? -Math.sign(kap[(i + 28) % n]) * Math.min(0.62, sV * 24) : 0;
      linie[i] = Math.max(-0.78, Math.min(0.78, scheitel + anbrems));
      brems[i] = Math.min(1, sV * 32 + Math.abs(kM) * 18);
    }
    const Z = 45, gitter = new Map();
    for (let i = 0; i < n; i += 2) {
      const k = Math.floor(pts[i].x / Z) + ',' + Math.floor(pts[i].y / Z);
      let l = gitter.get(k); if (!l) { l = []; gitter.set(k, l); } l.push(i);
    }
    const istNord = vfIstNordschleife();
    const hatAsphZonen = !!(VF.frei && VF.frei.echt && ((Array.isArray(VF.frei.echt.asphaltZonen) && VF.frei.echt.asphaltZonen.length) || (VF.frei.echt.info && Array.isArray(VF.frei.echt.info.asphaltZonen) && VF.frei.echt.info.asphaltZonen.length)));
    for (let i = 0; i + 7 < S.length; i += 8) {
      const x = S[i], z = S[i + 2], [hh, gg] = vfRasenFleck(x * 2.1, z * 2.1);
      let m = 1 + (istNord ? 0.085 : 0.055) * hh + (istNord ? 0.035 : 0.025) * gg;
      const gx = Math.floor(x / Z), gz = Math.floor(z / Z);
      let bi = -1, bd = 1e18;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const l = gitter.get((gx + a) + ',' + (gz + b)); if (!l) continue;
        for (let k = 0; k < l.length; k++) { const j = l[k], dx = pts[j].x - x, dy = pts[j].y - z, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; bi = j; } }
      }
      if (bi >= 0 && bd < (half + 4) * (half + 4)) {
        const qNorm = ((x - pts[bi].x) * nrm[bi].x + (z - pts[bi].y) * nrm[bi].y) / half;
        const abstand = Math.abs(qNorm - linie[bi]);
        const spur = Math.max(0, 1 - abstand / 0.52);
        // Deutlicher Ideallinien- & Anbrems-Gummiabrieb (Doppel-Reifenspur auf Geraden + Anbremszonen + Scheitel) & hellere Marbles-Schulter.
        const doppelRad = Math.exp(-Math.pow((abstand - 0.14) / 0.085, 2)) + Math.exp(-Math.pow((abstand + 0.14) / 0.085, 2)) * 0.45;
        const bremsDunkel = (0.045 + (brems[bi] > 0.30 ? (brems[bi] - 0.30) * 0.22 : 0)) * Math.min(1, doppelRad);
        const randHell = Math.abs(qNorm) > 0.76 ? 0.068 * Math.min(1, (Math.abs(qNorm) - 0.76) / 0.22) : 0;
        m *= 1 - (0.11 + 0.14 * brems[bi]) * spur * spur - bremsDunkel + randHell;
        // Nordschleife: realistische laengere Asphalt-Sanierungsabschnitte (Fallback wenn keine expliziten asphaltZonen hinterlegt sind)
        if (istNord && !hatAsphZonen) {
          const abschnitt = Math.sin(bi * 0.017) * 0.55 + Math.sin(bi * 0.049 + 1.3) * 0.45;
          m *= 1 + (abschnitt > 0.25 ? -0.11 : abschnitt < -0.30 ? 0.07 : 0);
        }
      }
      m = Math.max(0.54, Math.min(1.14, m));
      S[i + 5] *= m; S[i + 6] *= m; S[i + 7] *= m;
    }
    const kw = TRACK_KERB_W, bucht = vfBoxBucht(pts, tiles).b;
    const gasse = (tiles.find((x) => x && x.gasse) || {}).gasse || null;
    const karIn = vfGelKarInnen(pts);
    vfGelSchuerze(bahn.rand, pts, nrm, (i, sg) => half + (!gasse && sg === VF_BOX_SEITE ? (bucht[i] || 0) : 0) + ((karIn && karIn[i] === sg) ? 0.65 : kw));
    vfGelAnheben(S, 8, 'h');
    if (bahn.karussell && bahn.karussell.length) vfGelAnheben(bahn.karussell, 8, 'h');
    vfGelAnheben(bahn.rand, 8, 'h');
    return bahn;
  }
  // Puffer und Texturen der Auslaufzonen fuer vfFlaechenMalen.
  function vfEchtBelagPuffer(gl, q) {
    const E = VF.frei && VF.frei.echt;
    if (!E) return null;
    const A = vfEchtBelagGeometrie(E), glanz = { kies: 0.015, asphalt: 0.06, beton: 0.04 };
    return Object.keys(A).filter((k) => A[k].length).map((k) => ({ art: k, pu: vfPufferF(gl, A[k]), tx: vfEchtTextur(gl, k, q), glanz: glanz[k] || 0.03, dreiecke: A[k].length / 24 }));
  }
