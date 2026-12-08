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
  const VF_GEL = { d: 4.0, flach: 18.5, blend: 92.0, dip: 0.3, dipRand: 14.0, schritt: 3, auflage: 0.1 };
  // Belag je Rasterzelle: 0 Rasen, 1 Kies, 2 Asphalt (Auslauf), 3 Beton, 9 Fahrbahn (mit Randstreifen und Boxenbucht).
  const VF_BELAG_NR = { kies: 1, asphalt: 2, beton: 3 }, VF_BELAG_BAHN = 9;
  // Griff neben der Bahn je Belag (Faktor auf den Reibwert) und Kiesbremse (Tempoverlust je Sekunde, exponentiell).
  const VF_BELAG_GRIFF = [0.55, 0.45, 1.0, 1.0], VF_KIES_BREMSE = 4.5;
  // Texturweite (Einheiten je Wiederholung) fuer Fahrbahnasphalt und Auslaufbelaege.
  const VF_ECHT_TEX = { bahn: 10, kies: 6, asphalt: 10, beton: 12 };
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
      belag: Array.isArray(d.belag) ? d.belag : [], mauern: Array.isArray(d.mauern) ? d.mauern : [], info: d.echt };
  }
  // Das feine Raster: h = Oberflaeche (Bahn, Schulter, Gelaende), g = Rasen (unter der Bahn etwas tiefer, damit der grobe
  // Boden nirgends durch die Fahrbahn sticht), b = Belag, nah = Zelle liegt im Einflussbereich der Strecke.
  function vfGelaendeBauen(E) {
    const G = VF_GEL, d = G.d, C = E.C, n = C.length / 2, z = E.z, qu = E.quer, bu = E.bucht, halb = E.halb, seite = E.seite;
    let bMax = 0, lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
    for (let i = 0; i < n; i++) {
      bMax = Math.max(bMax, bu[i]);
      lx = Math.min(lx, C[2 * i]); hx = Math.max(hx, C[2 * i]); ly = Math.min(ly, C[2 * i + 1]); hy = Math.max(hy, C[2 * i + 1]);
    }
    const R = halb + G.flach + G.blend + bMax;
    const x0 = Math.floor((lx - R - 40) / d) * d, y0 = Math.floor((ly - R - 40) / d) * d;
    const nx = Math.ceil((hx + R + 40 - x0) / d) + 1, ny = Math.ceil((hy + R + 40 - y0) / d) + 1, N = nx * ny;
    const best = new Float32Array(N).fill(1e9), zt = new Float32Array(N), qv = new Float32Array(N), qn = new Float32Array(N), bb = new Float32Array(N);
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
        }
      }
    }
    const h = new Float32Array(N), g = new Float32Array(N), bel = new Uint8Array(N), nah = new Uint8Array(N);
    const kw = typeof TRACK_KERB_W === 'number' ? TRACK_KERB_W : 2.2;
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const k = iy * nx + ix, D = vfGelDem(E.dem, x0 + ix * d, y0 + iy * d);
      if (best[k] > 1e8) { h[k] = D; g[k] = D; continue; }
      nah[k] = 1;
      const aq = Math.abs(qv[k]), kante = halb + (Math.sign(qv[k]) === seite ? bb[k] : 0);
      const qc = Math.max(-halb, Math.min(halb, qv[k])), Ht = zt[k] + qc * qn[k];
      const w = vfGelSmooth(kante + G.flach, kante + G.flach + G.blend, aq);
      const H = Ht * (1 - w) + D * w;
      h[k] = H; g[k] = H - G.dip * (1 - vfGelSmooth(kante + G.dipRand, kante + G.dipRand + 8.0, aq));
      if (aq <= kante + kw) bel[k] = VF_BELAG_BAHN;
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
          if (l1 >= -1e-6 && l2 >= -1e-6 && l1 + l2 <= 1 + 1e-6) bel[k] = nr;
        }
      }
    }
    return { x0, y0, d, nx, ny, h, g, b: bel, nah, dem: E.dem, E };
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
  function vfGelBelag(x, y) {
    const G = VF.gel;
    if (!G) return 0;
    const ix = Math.round((x - G.x0) / G.d), iy = Math.round((y - G.y0) / G.d);
    return ix >= 0 && iy >= 0 && ix < G.nx && iy < G.ny ? G.b[iy * G.nx + ix] : 0;
  }
  // Hoehe, auf der ein Rad steht: Fahrbahn (h), Auslaufbelag (Rasen plus Auflage) oder Rasen (g).
  function vfGelFlaeche(x, y) {
    const b = vfGelBelag(x, y);
    return b === VF_BELAG_BAHN ? vfGelH(x, y) : (b ? vfGelG(x, y) + VF_GEL.auflage : vfGelG(x, y));
  }
  // Lage eines Autos: Hoehe aus vier Radpunkten (vorn, hinten, links, rechts), Nicken p (+ = Nase hoch) und Rollen r
  // (+ = rechte Seite hoeher). Zuletzt berechnete Lage gemerkt (der Spieler wird je Bild mehrmals gefragt).
  const vfGelHzMerk = { x: NaN, y: NaN, h: NaN, gel: null, r: null };
  function vfGelHz(x, y, hGrad) {
    const M = vfGelHzMerk;
    if (M.x === x && M.y === y && M.h === hGrad && M.gel === VF.gel) return M.r;
    const w = hGrad * Math.PI / 180, fx = Math.sin(w), fy = -Math.cos(w);
    const L2 = VF_AUTO.L * 0.36, B2 = VF_AUTO.B * 0.42;
    const zF = vfGelFlaeche(x + fx * L2, y + fy * L2), zB = vfGelFlaeche(x - fx * L2, y - fy * L2);
    const zR = vfGelFlaeche(x - fy * B2, y + fx * B2), zL = vfGelFlaeche(x + fy * B2, y - fx * B2);
    const r = { z: (zF + zB + zR + zL) / 4, p: Math.atan2(zF - zB, 2 * L2), r: Math.atan2(zR - zL, 2 * B2) };
    M.x = x; M.y = y; M.h = hGrad; M.gel = VF.gel; M.r = r;
    return r;
  }
  // Ecken anheben: stride = Zahlen je Ecke, y an Stelle 1, Karte (x, z) an 0 und 2. feld 'h' (Fahrbahn), 'g' (Rasen).
  // v1.8.70: nur Dreiecke behalten, deren Ecken alle auf Rasen stehen (Grasbueschel nicht im Kiesbett oder auf Auslaufasphalt).
  function vfGelNurRasen(a, stride) {
    if (!VF.gel || !a) return a;
    const n = stride * 3, aus = [];
    for (let i = 0; i + n <= a.length; i += n) {
      let ok = true;
      for (let k = 0; k < 3 && ok; k++) ok = vfGelBelag(a[i + k * stride], a[i + k * stride + 2]) === 0;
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
  // Seitenkante der Fahrbahn: ein dunkler Streifen von der Bahnkante 0,6 nach unten (die Bahn liegt etwas ueber dem Rasen).
  function vfGelSchuerze(rand, pts, nrm, hw) {
    const n = pts.length, c = [0.2, 0.2, 0.21], u = 4 / VF_RAND_B;
    for (const sg of [1, -1]) {
      for (let i = 0; i + 1 < n; i++) {
        const a = [pts[i].x + nrm[i].x * hw(i, sg) * sg, pts[i].y + nrm[i].y * hw(i, sg) * sg];
        const b = [pts[i + 1].x + nrm[i + 1].x * hw(i + 1, sg) * sg, pts[i + 1].y + nrm[i + 1].y * hw(i + 1, sg) * sg];
        vfViereck(rand, [a[0], -0.004, a[1], u, -1], [b[0], -0.004, b[1], u, -1], [b[0], -0.6, b[1], u, -1], [a[0], -0.6, a[1], u, -1], c);
      }
    }
  }
  // Boden der echten Strecke: Rasenkacheln (wie vfBodenStueck, Rasen) im Raster, nahe der Strecke 6 x 6 unterteilt, sonst
  // 2 x 2, Hoehen aus g. Wo eine feine an eine grobe Kachel stoesst, liegen die Randecken der feinen auf der Kante der
  // groben (keine Risse). Dahinter ein Ring bis VF_BODEN_WEIT in der Farbe des Mittelwerts.
  function vfGelBodenGeometrie(pts, T, art) {
    const G = VF.gel, a = [], L = art.laengeCm * TRACK_UNITS_PER_CM, rnd = vfZufall(9001 + pts.length);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    const R = VF_BODEN_RAND, X0 = Math.floor((minX - R) / L) * L, Z0 = Math.floor((minY - R) / L) * L;
    const NX = Math.ceil((maxX + R - X0) / L), NZ = Math.ceil((maxY + R - Z0) / L);
    const hb = (x, z) => vfGelWert(G.g, G, x, z);
    const kk = new Uint8Array(NX * NZ);
    for (let tj = 0; tj < NZ; tj++) for (let ti = 0; ti < NX; ti++) {
      let nah = false;
      for (let s = 0; s <= 6 && !nah; s++) for (let t = 0; t <= 6 && !nah; t++) {
        const ix = Math.round((X0 + (ti + s / 6) * L - G.x0) / G.d), iy = Math.round((Z0 + (tj + t / 6) * L - G.y0) / G.d);
        if (ix >= 0 && iy >= 0 && ix < G.nx && iy < G.ny && G.nah[iy * G.nx + ix]) nah = true;
      }
      kk[tj * NX + ti] = nah ? 6 : 2;
    }
    const kOf = (ti, tj) => (ti < 0 || tj < 0 || ti >= NX || tj >= NZ) ? 2 : kk[tj * NX + ti];
    let dreiecke = 0;
    // Hoehe einer Ecke (s, t von 0..k) der Kachel ti, tj; Randecken an groberen Nachbarn auf deren Kante.
    const hEcke = (ti, tj, s, t, k) => {
      const x = X0 + (ti + s / k) * L, z = Z0 + (tj + t / k) * L;
      const kante = (f, festX) => {   // f: Anteil 0..1 entlang der Kante, Stuetzstellen der groben Kachel je L / 2
        const c = Math.min(1, Math.floor(f * 2)), fr = f * 2 - c;
        const p = (m) => festX ? hb(x, Z0 + (tj + m / 2) * L) : hb(X0 + (ti + m / 2) * L, z);
        return p(c) + (p(c + 1) - p(c)) * fr;
      };
      if (k > 2) {
        if ((s === 0 && kOf(ti - 1, tj) < k) || (s === k && kOf(ti + 1, tj) < k)) return kante(t / k, true);
        if ((t === 0 && kOf(ti, tj - 1) < k) || (t === k && kOf(ti, tj + 1) < k)) return kante(s / k, false);
      }
      return hb(x, z);
    };
    for (let tj = 0; tj < NZ; tj++) for (let ti = 0; ti < NX; ti++) {
      const k = kk[tj * NX + ti];
      const st = T.stuecke[Math.floor(rnd() * T.stuecke.length)];
      let [u0, v0, u1, v1] = st;
      if (rnd() < 0.5) [u0, u1] = [u1, u0];
      if (rnd() < 0.5) [v0, v1] = [v1, v0];
      const hl = 0.92 + rnd() * 0.03, w = (rnd() - 0.5) * 0.01, c = [hl * (1 + w), hl, hl * (1 - w)];
      const E = [];
      for (let t = 0; t <= k; t++) for (let s = 0; s <= k; s++) {
        const x = X0 + (ti + s / k) * L, z = Z0 + (tj + t / k) * L, [hh, gg] = vfRasenFleck(x, z), m = 1 + 0.13 * hh;
        E.push([x, hEcke(ti, tj, s, t, k), z, u0 + (u1 - u0) * (t / k), v0 + (v1 - v0) * (s / k), c[0] * m * (1 + 0.07 * gg), c[1] * m, c[2] * m * (1 - 0.10 * gg)]);
      }
      for (let t = 0; t < k; t++) for (let s = 0; s < k; s++) {
        const p0 = E[t * (k + 1) + s], p1 = E[t * (k + 1) + s + 1], p2 = E[(t + 1) * (k + 1) + s + 1], p3 = E[(t + 1) * (k + 1) + s];
        for (const q of [p0, p1, p2, p0, p2, p3]) a.push(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]);
        dreiecke += 2;
      }
    }
    // Ring bis VF_BODEN_WEIT: innen auf den Ecken der groben Randkacheln (Schritt L / 2), aussen das Gelaende am Rand.
    const F = VF_BODEN_WEIT, uv = [0.5 / T.w, 0.5 / T.h], cf = T.ferne.map((x) => x * VF_BODEN_HELL);
    const xa = X0, xb = X0 + NX * L, za = Z0, zb = Z0 + NZ * L;
    const pkt = (x, z) => [x, hb(x, z), z, uv[0], uv[1], cf[0], cf[1], cf[2]];
    const ring = (P0, P1, aus) => {   // innere Kante P0 -> P1, aus = Richtung nach aussen
      const l = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), m = Math.max(1, Math.round(l / (L / 2)));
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
  function vfEchtTexturDaten(art) {
    const W = 256, d = new Uint8Array(W * W * 4);
    // periodisches Wertrauschen (n x n Stuetzstellen) fuer grosse Flecken, nahtlos
    const feld = (n, seed) => (x, y) => {
      const gx = x / W * n, gy = y / W * n, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), hh = (a, b) => vfHash(((a % n) + n) % n + seed, ((b % n) + n) % n + seed * 3) * 2 - 1;
      const a0 = hh(ix, iy) + (hh(ix + 1, iy) - hh(ix, iy)) * sx, a1 = hh(ix, iy + 1) + (hh(ix + 1, iy + 1) - hh(ix, iy + 1)) * sx;
      return a0 + (a1 - a0) * sy;
    };
    const f1 = feld(6, 101), f2 = feld(20, 207), f3 = feld(48, 311);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, k = vfHash(x + 17, y + 911), k2 = vfHash(x + 5003, y + 77);
      let r, g, b, a;
      if (art === 'kies') {
        // Kies: dunkler Grund (Fugen), die Steine malt kiesSteine darueber
        const v = 0.62 + 0.06 * f2(x, y) + 0.1 * (k - 0.5);
        r = 128 * v; g = 121 * v; b = 108 * v; a = 10;
      } else if (art === 'beton') {
        const v = 156 + 8 * f1(x, y) + 5 * f3(x, y) + (k - 0.5) * 12;
        r = v; g = v; b = v * 0.98; a = 30;
      } else {
        // Asphalt (Fahrbahn und Auslauf): grau mit Splitt, wenige helle und dunkle Koerner, grosse Flecken schwach
        const hell = art === 'asphalt' ? 8 : 0;
        let v = 84 + hell + 2.5 * f1(x, y) + 3 * f2(x, y) + (k - 0.5) * 22 + (k2 > 0.975 ? 38 : 0) - (k2 < 0.03 ? 22 : 0);
        r = v; g = v * 1.0; b = v * 1.03; a = 26 + 20 * (k2 > 0.9 ? 1 : 0);
      }
      d[i] = Math.max(0, Math.min(255, r)); d[i + 1] = Math.max(0, Math.min(255, g)); d[i + 2] = Math.max(0, Math.min(255, b)); d[i + 3] = a;
    }
    if (art === 'kies') {
      // Kiesel: runde Steine (Radius 1,2 bis 3,2 px) mit Licht oben links und Schatten unten rechts, ueber den Rand gewickelt
      // (kachelbar), Farben grau-beige gestreut.
      const rnd = vfZufall(7717), farben = [[186, 176, 156], [160, 151, 134], [138, 132, 120], [176, 163, 140], [120, 114, 104], [198, 190, 172]];
      for (let s = 0; s < 4200; s++) {
        const cx = rnd() * W, cy = rnd() * W, rr = 1.2 + rnd() * 2.0, f = farben[Math.floor(rnd() * farben.length)], hv = 0.85 + rnd() * 0.3;
        for (let dy = -Math.ceil(rr); dy <= Math.ceil(rr); dy++) for (let dx = -Math.ceil(rr); dx <= Math.ceil(rr); dx++) {
          const q = (dx * dx + dy * dy) / (rr * rr);
          if (q > 1) continue;
          const licht = hv * (1.08 - 0.25 * q - 0.12 * (dx + dy) / rr);
          const i = ((((Math.floor(cy) + dy) % W + W) % W) * W + (((Math.floor(cx) + dx) % W + W) % W)) * 4;
          d[i] = Math.min(255, f[0] * licht); d[i + 1] = Math.min(255, f[1] * licht); d[i + 2] = Math.min(255, f[2] * licht); d[i + 3] = 18;
        }
      }
    }
    return { d, w: W, h: W };
  }
  function vfEchtTextur(gl, art, q) {
    const tx = vfTexturHoch(gl, vfEchtTexturDaten(art), true, q ? 8 : 2, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    return tx;
  }
  // Auslaufzonen als eigene Flaechen (je Belag ein Puffer, 8 Zahlen je Ecke wie die Fahrbahn), auf dem Rasen plus Auflage.
  function vfEchtBelagGeometrie(E) {
    const aus = {};
    for (const B of E.belag) {
      const t = B.tri, S = VF_ECHT_TEX[B.art] || 8;
      if (!VF_BELAG_NR[B.art] || !Array.isArray(t) || t.length < 6) continue;
      const a = aus[B.art] || (aus[B.art] = []);
      let mx = Infinity, mz = Infinity;
      for (let j = 0; j + 1 < t.length; j += 2) { mx = Math.min(mx, t[j]); mz = Math.min(mz, t[j + 1]); }
      mx = Math.floor(mx / S) * S; mz = Math.floor(mz / S) * S;
      for (let j = 0; j + 1 < t.length; j += 2) {
        const x = t[j], z = t[j + 1], [hh] = vfRasenFleck(x * 1.7, z * 1.7), c = 1 + 0.08 * hh;
        a.push(x, 0, z, (x - mx) / S, (z - mz) / S, c, c, c);
      }
    }
    for (const k of Object.keys(aus)) { vfGelAnheben(aus[k], 8, 'g', VF_GEL.auflage); vfTFugen(aus[k]); }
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
    leitplanke: { tief: 0.6, y: 0.72, hoch: 0.58, takt: 3.7, stahl: [0.76, 0.78, 0.8], pfosten: [0.42, 0.44, 0.47] },
    reifen: { tief: 1.5, hoch: 1.95, reihen: 4, schwarz: [0.08, 0.08, 0.085], band: [0.85, 0.85, 0.86] },
    zaun: { tief: 0.3, hoch: 5.4, takt: 5.6, stahl: [0.5, 0.52, 0.55], gitter: [0.2, 0.21, 0.22] },
    zaunNiedrig: { tief: 0.25, hoch: 2.2, takt: 4.4, stahl: [0.55, 0.57, 0.6], gitter: [0.24, 0.25, 0.26] } };
  function vfEchtMauernBauen(E, leicht) {
    const a = [], gitter = [], kasten = [], C = E.C, n = C.length / 2, zahl = {};
    const vier = (ziel, q, c, f) => { for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(q[i][0], q[i][1], q[i][2], Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)); };
    const naechst = (x, y) => {
      let bd = Infinity, bi = 0;
      for (let i = 0; i < n; i += 3) { const dx = C[2 * i] - x, dy = C[2 * i + 1] - y, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; bi = i; } }
      return bi;
    };
    for (const M of E.mauern) {
      const P = M.pts, art = M.art, K = VF_ECHT_MAUER[art];
      if (!K || !Array.isArray(P) || P.length < 2) continue;
      zahl[art] = (zahl[art] || 0) + 1;
      let lauf = 0, naechsterPfosten = 0;
      for (let j = 0; j + 1 < P.length; j++) {
        const p0 = P[j], p1 = P[j + 1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy);
        if (l < 0.05) continue;
        let nx = -dy / l, ny = dx / l;
        const ti = naechst((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
        if ((C[2 * ti] - (p0[0] + p1[0]) / 2) * nx + (C[2 * ti + 1] - (p0[1] + p1[1]) / 2) * ny < 0) { nx = -nx; ny = -ny; }
        const bx = -nx, by = -ny;   // nach hinten (weg von der Bahn)
        const m = Math.max(1, Math.ceil(l / (leicht ? 12 : 6)));   // Performance: laengere Stuecke (Stosskaesten gleich)
        for (let s = 0; s < m; s++) {
          const ta = s / m, tb = (s + 1) / m;
          const A = [p0[0] + dx * ta, p0[1] + dy * ta], B = [p0[0] + dx * tb, p0[1] + dy * tb];
          const ga = vfGelG(A[0], A[1]), gb = vfGelG(B[0], B[1]);
          const Q = (u, off, y) => [A[0] + (B[0] - A[0]) * u + bx * off, ga + (gb - ga) * u + y, A[1] + (B[1] - A[1]) * u + by * off];
          const band = (ziel, o0, y0, o1, y1, c, f) => vier(ziel, [Q(0, o0, y0), Q(1, o0, y0), Q(1, o1, y1), Q(0, o1, y1)], c, f);
          const pfosten = (u, off, y0, y1, w, c) => {
            const ux = dx / l * w / 2, uy = dy / l * w / 2, P0 = Q(u, off, 0);
            const e = (su, se, y) => [P0[0] + ux * su + bx * w / 2 * se, P0[1] + y, P0[2] + uy * su + by * w / 2 * se];
            const S = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = [0.72, 0.9, 1.0, 0.82];
            for (let q = 0; q < 4; q++) vier(a, [e(S[q][0], S[q][1], y0), e(S[(q + 1) % 4][0], S[(q + 1) % 4][1], y0), e(S[(q + 1) % 4][0], S[(q + 1) % 4][1], y1), e(S[q][0], S[q][1], y1)], c, f[q]);
          };
          const segL = l / m;
          if (art === 'beton') {
            band(a, 0, -0.5, 0, 0.38, K.schmutz, 0.92);
            band(a, 0, 0.38, 0.12, K.hoch, K.grau, 0.9);
            if (leicht) {   // Performance: ohne Fase
              band(a, 0.12, K.hoch, K.tief, K.hoch, K.grau, 1.08);
              band(a, K.tief, -0.5, K.tief, K.hoch, K.grau, 0.74);
            } else {
              band(a, 0.12, K.hoch, K.tief - 0.08, K.hoch, K.grau, 1.08);
              band(a, K.tief - 0.08, K.hoch, K.tief, K.hoch - 0.15, K.grau, 0.95);
              band(a, K.tief, -0.5, K.tief, K.hoch - 0.15, K.grau, 0.74);
            }
          } else if (art === 'leitplanke' && leicht) {
            // Performance: Planke als ein Band vorn plus Oberkante (statt W-Profil mit Rueckseite)
            band(a, 0.09, K.y, 0.09, K.y + K.hoch, K.stahl, 0.92);
            band(a, 0.09, K.y + K.hoch, 0.2, K.y + K.hoch, K.stahl, 1.05);
          } else if (art === 'leitplanke') {
            const W = [[0.16, 0], [0.02, 0.18], [0.02, 0.4], [0.16, 0.58]];
            for (let k = 0; k + 1 < W.length; k++) {
              const A0 = W[k], C0 = W[k + 1], ddy = C0[1] - A0[1], doff = C0[0] - A0[0], ll = Math.hypot(ddy, doff) || 1;
              band(a, A0[0], K.y + A0[1] * K.hoch / 0.58, C0[0], K.y + C0[1] * K.hoch / 0.58, K.stahl, 0.78 + 0.3 * (-doff / ll) + 0.12 * (ddy / ll));
            }
            band(a, 0.2, K.y, 0.2, K.y + K.hoch, K.stahl, 0.6);
            band(a, 0.02, K.y + K.hoch, 0.2, K.y + K.hoch, K.stahl, 1.05);
          } else if (art === 'reifen') {
            const rh = K.hoch / K.reihen;
            if (leicht) {   // Performance: untere Reihen als ein schwarzes Band, oben das helle Band
              band(a, 0, -0.5, 0, K.hoch - rh, K.schwarz, 1.1);
              band(a, 0, K.hoch - rh, 0, K.hoch, K.band, 1);
            } else for (let r = 0; r < K.reihen; r++) band(a, 0, r * rh - (r ? 0 : 0.5), 0, (r + 1) * rh, r === K.reihen - 1 ? K.band : K.schwarz, r % 2 ? 1.25 : 1);
            band(a, 0, K.hoch, K.tief, K.hoch, K.schwarz, 1.4);
            band(a, K.tief, -0.5, K.tief, K.hoch, K.schwarz, 0.8);
          } else {
            // Zaun: Gitter (halbdurchsichtig, eigener Puffer), oben ein Seil, Pfosten im Takt
            band(gitter, 0, 0.05, 0, K.hoch, K.gitter, 1);
            band(a, -0.03, K.hoch - 0.08, -0.03, K.hoch, K.stahl, 0.9);
          }
          // Pfosten (Leitplanke, Zaeune) im Takt laengs des Linienzugs; Performance: jeder zweite (Leitplanke jeder dritte).
          if (K.takt) {
            const takt = K.takt * (leicht ? (art === 'leitplanke' ? 3 : 2) : 1);
            while (naechsterPfosten <= lauf + segL + 1e-6) {
              const u = Math.max(0, Math.min(1, (naechsterPfosten - lauf) / segL));
              if (art === 'leitplanke') pfosten(u, 0.36, -0.3, K.y + K.hoch + 0.05, 0.2, K.pfosten);
              else pfosten(u, 0.05, -0.3, K.hoch, art === 'zaun' ? 0.16 : 0.12, K.stahl);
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
  // Nach vfBahnGeometrie (echte Strecke): Asphalt leicht fleckig, Seitenkante dazu, alles auf die Hoehe des Rasters.
  function vfEchtBahnNach(bahn, pts, nrm, tiles) {
    const S = bahn.strasse;
    for (let i = 0; i + 7 < S.length; i += 8) {
      const [hh, gg] = vfRasenFleck(S[i] * 2.3, S[i + 2] * 2.3), m = 1 + 0.06 * hh + 0.03 * gg;
      S[i + 5] *= m; S[i + 6] *= m; S[i + 7] *= m;
    }
    const half = vfHalbW(), kw = TRACK_KERB_W, bucht = vfBoxBucht(pts, tiles).b;
    const gasse = (tiles.find((x) => x && x.gasse) || {}).gasse || null;
    vfGelSchuerze(bahn.rand, pts, nrm, (i, sg) => half + (!gasse && sg === VF_BOX_SEITE ? (bucht[i] || 0) : 0) + kw);
    vfGelAnheben(S, 8, 'h');
    vfGelAnheben(bahn.rand, 8, 'h');
    return bahn;
  }
  // Puffer und Texturen der Auslaufzonen fuer vfFlaechenMalen.
  function vfEchtBelagPuffer(gl, q) {
    const E = VF.frei && VF.frei.echt;
    if (!E) return null;
    const A = vfEchtBelagGeometrie(E), glanz = { kies: 0.02, asphalt: 0.05, beton: 0.04 };
    return Object.keys(A).filter((k) => A[k].length).map((k) => ({ art: k, pu: vfPufferF(gl, A[k]), tx: vfEchtTextur(gl, k, q), glanz: glanz[k] || 0.03, dreiecke: A[k].length / 24 }));
  }
