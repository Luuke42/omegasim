  // =========================================================================
  // DER MOTORKLANG, LIVE GERECHNET (v2.0.12)
  // =========================================================================
  // BESTELLT (23.12.2026): "Die autos klingen jetzt ja alle gleich. Außerdem ist da so ein knacken dauernd. Die töne sollen so
  // realistisch wie möglich klingen. Enginesim könntest du dafür nutzen." und "baue die motorsound engine auch so, dass ich
  // einfach neue sounds hinzufügen kann wenn neue autos dazukommen".
  //
  // WARUM BIS v2.0.10 ALLES GLEICH KLANG: jeder Motor wurde am Ende auf DIESELBE Klangkurve entzerrt. Und das Knacken: jede
  // Zuendung war ein eigener, gewuerfelt lauter Impuls (12 % Streuung), im Schub kamen bis zu 150 Einzelknackser je Sekunde
  // dazu, und in der Ultra-Grafik kam der Tonfaden bei 10 ms Puffer gelegentlich zu spaet.
  //
  // JETZT NACH ENGINE SIM (ange-yaghi/engine-sim, Copyright (c) 2022 AngeTheGreat, MIT-Lizenz, siehe audio/CREDITS.md): gerechnet
  // wird nicht der Klang, sondern der Motor. Je Zylinder Druck, Temperatur und Gemisch ueber Kolbenweg, Ventile und Verbrennung;
  // der Klang ist das Gas, das dabei in den Auspuff schiesst. Zuendfolge, Hubraum, Steuerzeiten, Kruemmerlaengen und Lader
  // geben jedem Motor seine Stimme von selbst. Anders als dort sind die Rohre echte Schallrohre mit Laufzeit und Reflexion
  // (digitale Wellenleiter): das trifft die hohen Ordnungen besser und kostet weniger Rechenzeit.
  //
  //   1. motorSynthKern      der Motor im Tonfaden (AudioWorklet). Zwei Ausgaenge = linkes und rechtes Endrohr.
  //   2. motorSynthTafel     derselbe Motor als kleine Tafel fertiger Takte, motorSynthSpieler spielt sie: fuer Gegner und
  //                          langsame Geraete, rund ein Zwanzigstel der Rechenzeit.
  //   3. motorSynthAntwort   die Faltung mit einer Auspuffantwort (80f1), dazu die Lautheit; die Faltung macht der Browser.
  //   4. motorSynthSatz      macht aus einem Datenblatt (80f2-motorenkatalog.js) die Zahlen fuer den Kern.
  // NEUE MOTOREN: nur ein Datenblatt in 80f2-motorenkatalog.js, hier ist nichts zu aendern.

  // ---- 1. DER KERN ---------------------------------------------------------------------------------------------
  // In sich geschlossen: der Text dieser Funktion geht in den AudioWorklet, deshalb darf sie nichts von aussen benutzen.
  function motorSynthKern(srAus) {
    const RASTER = 16, TEIL = Math.max(1, Math.round(srAus / 24000)), sr = srAus / TEIL, dt = 1 / sr;
    const R = 8.314462, CV = 2.5 * R, MOL = 0.02897, ATM = 101325, HEIZ = 88000, KM = 6, SPAET = 1.6, RING = 1024, RM = RING - 1;
    const T = motorSynthKern.tafeln || (motorSynthKern.tafeln = (() => {
      // Durchfluss einer Oeffnung (kompressibel, unter 0,528 gedrosselt), durch die Wurzel geteilt: glatt auch bei fast gleichem Druck
      const PSI = new Float32Array(514), krit = Math.pow(2 / 2.4, 3.5), wahl = Math.sqrt(1.4) * Math.pow(2 / 2.4, 3);
      for (let i = 0; i <= 513; i++) { const r = Math.min(i / 512, 0.99999), s = Math.pow(r, 1 / 1.4); PSI[i] = (r <= krit ? wahl : Math.sqrt(Math.max(0, 7 * s * (s - r)))) / Math.sqrt(1 - r); }
      const WIEBE = new Float32Array(258); for (let i = 0; i <= 257; i++) WIEBE[i] = i >= 256 ? 1 : (1 - Math.exp(-5 * Math.pow(i / 256, 3))) / (1 - Math.exp(-5));
      return { PSI, WIEBE };
    })()), PSI = T.PSI, WIEBE = T.WIEBE;
    let s = 22222;
    const zu = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    // innen: zusaetzlich zwei Spuren fuer den Platz im Auto (80i), Ansaugung und Mechanik
    const K = { P: null, rpm: 1000, rpmZ: 1000, last: 0, lastZ: 0, tc: 0, knallLaut: 1, innen: false, zuendungen: 0, aussetzer: 0, knaller: 0 };
    let n = 0, nG = 1, nT = 1, N, E, F, V, W, ver, laut, gr, zue, zd, zf, zg, rA, rB, dA, fA, rC, rD, dC, fC, dG, fG, sG, tG, rE, rF, dE, fE, mR, U0, VOL, KE, KI, aG, bG, aT, fN;
    let p = 0, phi = 0, r1 = 1000, dr = 0, schnitt = 0, gasN = 0, gasL = 0, frisch = 0, warLast = 0, salve = 0, salvSt = 0, gD = null, t0 = 0, t1 = 0, bT = 0, bAus = false, bD = 0, begr = false, pause = 0, pos = RASTER * TEIL, v0 = 0, v1 = 0, nK = 0, tick = 0, tA = 0, an0 = 0, an1 = 0, n0 = 0, n1 = 0, n2 = 0, h0 = 0, h1 = 0, h2 = 0, pSaug = ATM;
    const kn = new Float64Array(KM), kt = new Float64Array(KM), kd = new Float64Array(KM), ks = new Int8Array(KM), O0 = new Float32Array(RASTER), O1 = new Float32Array(RASTER), TK = new Float32Array(RASTER), SA = new Float32Array(RASTER), SM = new Float32Array(RASTER); let gAlt = 0, duck = 1, pk0 = -1, tI = 0, kb0 = 0, kb1 = 0, kb2 = 0, kb3 = 0, v2 = 0, v3 = 0, mA = 0, mM = 0;
    const lese = (T, w) => { const i = w * 720, j = i | 0; return T[j] + (T[j + 1] - T[j]) * (i - j); };
    // Laufzeit in Samples aus Meter und Schallgeschwindigkeit
    const weg = (m, c) => Math.max(1.01, Math.min(RING - 40, m / c * sr - 1));
    K.setze = (P) => {
      const f = (k) => new Float64Array(k), ringe = (k) => Array.from({ length: k }, () => new Float32Array(RING));
      K.P = P; n = P.zyl.length; nG = P.gruppen.length; nT = P.enden.length; VOL = P.vol; KE = P.kAus; KI = P.kEin;
      N = f(n); E = f(n); F = f(n); V = f(n); W = f(n); ver = f(n); laut = f(n); gr = new Int32Array(n); zue = f(n).fill(-1); zd = f(n); zf = f(n); zg = f(n); dA = f(n); fA = f(n); dC = f(n); fC = f(n); fN = f(n);
      rA = ringe(n); rB = ringe(n); rC = ringe(n); rD = ringe(n);
      dG = f(nG); fG = f(nG); sG = ringe(nG); tG = ringe(nG); dE = f(nT); fE = f(nT); rE = ringe(nT); rF = ringe(nT); mR = f(nT); U0 = f(nT); aG = f(nG); bG = f(nG); aT = f(nT);
      P.zyl.forEach((z, i) => { ver[i] = z.winkel; laut[i] = z.laut; gr[i] = z.gruppe; dA[i] = weg(z.rohr, P.cRohr); dC[i] = weg(z.saug, 345); const w = (((phi - ver[i]) % 1) + 1) % 1; W[i] = w; V[i] = lese(VOL, w); N[i] = ATM * V[i] / (R * 400); E[i] = CV * N[i] * 400; });
      P.gruppen.forEach((g, i) => { dG[i] = weg(g.rohr, P.cAus); }); P.enden.forEach((g, i) => { dE[i] = weg(g.rohr, P.cEnde); }); nK = 0;
    };
    K.samen = (x) => { s = x | 1; };
    K.start = (rpm, last, takte) => { K.rpm = r1 = K.rpmZ = rpm; K.last = K.lastZ = last; gD = null; gAlt = 0; const m = Math.min(6000, Math.ceil((takte || 4) * 120 / Math.max(300, rpm) * sr / RASTER)); for (let i = 0; i < m; i++) block(); v0 = O0[RASTER - 1]; v1 = O1[RASTER - 1]; };
    // EIN KNALL ist unverbranntes Gemisch, das im Sammler abbrennt: ein Druckstoss, der in 5 bis 9 ms anschwillt und rauschend
    // ausklingt. Bis v2.0.14 war es ein Stoss von 1 bis 2 ms, breitbandig bis 8 kHz: das gemeldete Klacken.
    const knall = (st, b, nach) => { if (!(st > 0) || !(K.knallLaut > 0) || nK >= KM) return; K.knaller++; kn[nK] = st * K.knallLaut * ATM * 1.1; kt[nK] = -(nach || 0); kd[nK] = 0.005 + 0.004 * zu(); ks[nK] = b; nK++; };
    K.ereignis = (e) => {
      if (e.schnitt > 0) { schnitt = e.schnitt / 1000; knall(e.knall, -1, 0.004); }   // der Schaltknall kommt mit dem Schnitt, durch den eigenen Auspuff
      if (e.gas > 0) { gasN = e.gas / 1000; gasL = e.last === undefined ? 0.75 : e.last; }
      if (e.knall > 0 && !(e.schnitt > 0)) knall(e.knall, -1, (e.nach || 0) / 1000);
      if (e.begr !== undefined) { if (!!e.begr !== begr) { bT = 0; bAus = false; } begr = !!e.begr; }
      if (e.tc !== undefined) K.tc = e.tc;
      if (e.innen !== undefined) { K.innen = !!e.innen; pk0 = -1; tI = mA = mM = 0; if (!K.innen) { SA.fill(0); SM.fill(0); } }
      if (e.knallLaut !== undefined) K.knallLaut = e.knallLaut;
    };
    const block = () => {
      const P = K.P, bt = RASTER / sr, zieh = (x, ziel, tau) => x + (ziel - x) * (1 - Math.exp(-bt / tau)), imSchnitt = schnitt > 0, tr = imSchnitt ? 0.022 : 0.008;
      const rZ = Math.max(200, Math.min(P.max * 1.4, K.rpmZ || 0)), lZ = Math.max(0, Math.min(1, K.lastZ || 0));
      r1 = zieh(r1, rZ, tr); K.rpm = zieh(K.rpm, r1, tr); K.last = zieh(K.last, gasN > 0 ? Math.max(gasL, lZ) : lZ, 0.02); gasN -= bt; schnitt -= bt; pause -= bt;
      const l = K.last, x = Math.max(0.03, K.rpm / P.max), u = Math.max(0, Math.min(1, (K.rpm - P.min * 1.3) / (0.35 * (P.max - P.min)))), schub = u * u * (3 - 2 * u);
      // GAS WEG BEI DREHZAHL: eine gute Sekunde lang verbrennt Restgemisch zu spaet, in kurzen Salven, der Zylinder oeffnet noch unter
      // Druck. Das Blubbern besteht damit aus echten, nur kraeftigeren Auspuffstoessen im Takt des Motors.
      if (l > 0.5 && u > 0.5) warLast = 1; else if (warLast && l < 0.12 && !imSchnitt) { warLast = 0; frisch = schub; pause = 0.05 * zu(); salve = 0; }
      frisch *= Math.exp(-bt / 0.8); if (l > 0.3) frisch = 0; salve -= bt;
      if (frisch > 0.05 && pause <= 0 && P.knall > 0 && K.knallLaut > 0) { salve = 0.05 + 0.09 * zu(); salvSt = P.knall * K.knallLaut * (0.5 + 0.5 * zu()) * (0.35 + 0.65 * frisch); pause = salve + (0.07 + 0.25 * zu()) / (0.3 + 0.7 * frisch) * (1.6 - P.knall); K.knaller++; }
      if (begr) { bT -= bt; if (bT <= 0) { bAus = !bAus; bT = bAus ? 0.035 + 0.01 * zu() : 0.05 + 0.02 * zu(); if (!bAus) knall(P.knall * 0.3 * zu(), -1, 0); } }
      // Ohne Zuendung faellt der Motor von selbst ab; duck nimmt den Rest dazu und laesst ihn danach weich wiederkommen (wie bis 1.9.x).
      const aus = imSchnitt || (begr && bAus), dZ = imSchnitt ? 0.4 : aus ? 0.65 : 1; duck = zieh(duck, dZ, dZ < duck ? 0.007 : begr ? 0.01 : 0.028); bD = zieh(bD, begr && bAus ? -0.02 : 0, 0.02);
      const kq = 1 - Math.exp(-6.28 * 2 * bt); dr += ((zu() - 0.5) * Math.sqrt(2 / kq) - dr) * kq;
      const dphi = K.rpm / 120 * (1 + bD + dr * P.wandern * (1 + 4 * (1 - schub))) / sr;
      const pZiel = ATM * (P.pLeer + (1 - P.pLeer) * Math.pow(l, 0.75)) * (1 + P.lade * Math.pow(l, 1.5) * Math.min(1, 1.6 * x * x + 0.15)), dpS = (pZiel - pSaug) / RASTER * 0.5;
      const vz = (P.vorZ + 14 * Math.min(1, x * 1.6)) / 720, dauer = (P.brenn + 26 * (1 - l) * (1 - 0.5 * x)) / 720, wirbel = Math.min(1, 0.22 + 1.5 * x) * (1 - 0.35 * (1 - l));
      const ZA = P.cRohr * MOL / P.qRohr, ZI = 345 * MOL / P.qSaug, eS = CV * P.tSaug * 1.4, kW = 100 * dt * P.flaeche, wS = 1 / Math.sqrt(R * P.tSaug), nu = P.rau * (0.35 + 0.65 * l), offen = P.klappe + (1 - P.klappe) * l, dA_ = P.dRohr, rV = P.steil / ATM, kF = P.fRohr, kFG = P.fAus, kM = P.fEnde, gE = P.gEnde, nR = P.zisch * l * (0.3 + 0.7 * x);
      const kN = 1 - Math.exp(-6.2832 * P.rauHz * (0.55 + 0.45 * Math.min(1, x)) / sr), ktk = Math.exp(-1 / (sr * 0.001)), innen = K.innen, kB0 = 1 - Math.exp(-6.2832 * 4500 / sr), kB1 = 1 - Math.exp(-6.2832 * 520 / sr), kD1 = 1 - Math.exp(-6.2832 * 220 / sr), kH = 1 - Math.exp(-6.2832 * 300 / sr);
      // Die beiden Spuren fuer den Platz im Auto folgen der Lautheit des Datenblatts; ihr eigener Pegel wird langsam ausgeglichen (0,5 s).
      const xS = Math.max(0, Math.min(1, (K.rpm - P.min) / (P.max - P.min))), vS = P.laut - P.anstieg * (1 - xS), sS = Math.pow(1 - xS, 4), zS = innen ? Math.exp((vS + ((vS - P.schub) * (1 - sS) + (P.laut - P.leer) * sS - vS) * Math.pow(1 - l, 0.8)) * 0.1151293) : 0, gSa = zS * (P.lade > 0.05 ? 0.45 : 0.9) * Math.pow(offen, 0.7), gSm = zS * 0.5; let eA = 0, eM = 0;
      const yC = P.qSammel / P.qRohr, yT = P.qEnde / P.qSammel, tL = P.turboT, tR = P.turboR, vereint = P.vereint;
      for (let i = 0; i < RASTER; i++) {
        phi += dphi; if (phi >= 1) phi -= 1; pSaug += dpS; p = (p + 1) & RM;
        for (let g = 0; g < nG; g++) aG[g] = 0;
        n0 += (zu() * 2 - 1 - n0) * kN; h0 += (n0 - h0) * kH; const w0r = n0 - h0;
        let saug = 0, pk = 0;
        for (let c = 0; c < n; c++) {
          let w = phi - ver[c]; if (w < 0) w += 1; const w0 = W[c]; W[c] = w;
          const vn = lese(VOL, w); let e = E[c], m = N[c], pc = e / (2.5 * V[c]); e -= pc * (vn - V[c]); V[c] = vn; e += kW * (400 - e / (CV * m));
          if (w0 < 1 - vz && w >= 1 - vz) {
            let gut = 1; const verd = F[c] / m;
            if (aus || (K.tc > 0.1 && zu() < K.tc * 0.5)) gut = 0;
            else { const misch = 1 - wirbel * Math.min(1, verd * 1.12), wurf = 1 - P.streu * zu(); gut = misch * 0.7 * wurf + (1 - misch) * (1 - 0.04 * P.streu * zu()); if (l < 0.12 && schub > 0.15 && zu() < P.patsch * schub) gut *= 0.45; }
            const spaet = salve > 0 && l < 0.2 && gut > 0 && zu() < 0.5;
            if (gut > 0) K.zuendungen++; else K.aussetzer++;
            zd[c] = gut * F[c] * HEIZ * (spaet ? 1 + SPAET * salvSt : 1); zf[c] = 0; zue[c] = spaet ? -0.05 - 0.05 * zu() : 0; zg[c] = gut; if (P.mech) tick = Math.max(tick, P.mech * (0.6 + 0.4 * zu()));
          }
          if (zue[c] > -1) { zue[c] += dphi; const q = zue[c] / dauer, z = q >= 1 ? 1 : q > 0 ? WIEBE[(q * 256) | 0] : 0; e += zd[c] * (z - zf[c]); zf[c] = z; if (q >= 1) { zue[c] = -1; F[c] *= 1 - zg[c]; } }
          pc = e / (2.5 * vn); pk += pc;
          // EINLASS: Ventil gegen das Saugrohr. ei = Welle, die vom offenen Ende kommt; geloest wird mit dem Druck, der sich dabei einstellt.
          { const D = rD[c], q = p - dC[c], j = Math.floor(q), t = q - j, ei = D[j & RM] * (1 - t) + D[(j + 1) & RM] * t; let mi = 0; const k = lese(KI, w);
            if (k > 0) { const pp = Math.max(2e4, pSaug + 2 * ei), d = pp - pc, vor = d > 0, ph = vor ? pp : pc, r = (vor ? pc : pp) / ph, a = r * 512, b = a | 0, kk = k * (PSI[b] + (PSI[b + 1] - PSI[b]) * (a - b)) * Math.sqrt(ph) * (vor ? wS : 1 / Math.sqrt(e / (2.5 * m))), z = kk * kk * (ZI + 1.4 * pc / m * dt), mm = 0.5 * (Math.sqrt(z * z + 4 * kk * kk * Math.abs(d)) - z);
              mi = vor ? mm : -mm; if (vor) { const q = mm * dt; m += q; F[c] += q; e += q * eS; } else { const t = Math.min(0.4, mm * dt / m); m -= m * t; F[c] -= F[c] * t; e -= e * t * 1.4; } pc = e / (2.5 * vn); }
            const ab = ei - ZI * mi; const C = rC[c]; C[p] = ab;                                      // Welle zum offenen Ende
            const q2 = p - dC[c], j2 = Math.floor(q2), t2 = q2 - j2, am = C[j2 & RM] * (1 - t2) + C[(j2 + 1) & RM] * t2; fC[c] += (am - fC[c]) * 0.55; D[p] = -0.82 * fC[c]; saug += am + 0.82 * fC[c]; }
          // AUSLASS
          { const B = rB[c], q = p - dA[c], j = Math.floor(q), t = q - j, ei = B[j & RM] * (1 - t) + B[(j + 1) & RM] * t; let mi = 0; const k = lese(KE, w);
            if (k > 0) { const pp = Math.max(2e4, ATM + 2 * ei), d = pc - pp, vor = d > 0, ph = vor ? pc : pp, r = (vor ? pp : pc) / ph, a = r * 512, b = a | 0, eT = vor ? e / (2.5 * m) : R * 800, kk = k * (PSI[b] + (PSI[b + 1] - PSI[b]) * (a - b)) * Math.sqrt(ph / eT), z = kk * kk * (ZA + 1.4 * pc / m * dt), mm = 0.5 * (Math.sqrt(z * z + 4 * kk * kk * Math.abs(d)) - z);
              if (vor) { const t = Math.min(0.4, mm * dt / m); m -= m * t; F[c] -= F[c] * t; e -= e * t * 1.4; mi = mm; } else { const q = mm * dt; m += q; e += q * CV * 800 * 1.4; mi = -mm; }
              fN[c] = mi; mi *= 1 + nu * w0r; }
            const A = rA[c]; A[p] = ei + ZA * mi;
            // Am Sammler angekommen: laute Stoesse laufen schneller (die Front wird steil), das macht Vollgas schaerfer
            const y0 = A[(p - (dA[c] | 0)) & RM]; let D = dA[c] * (1 - Math.max(-0.15, Math.min(0.6, y0 * rV))); if (D < 1) D = 1; const q2 = p - D, j2 = Math.floor(q2), t2 = q2 - j2, am = A[j2 & RM] * (1 - t2) + A[(j2 + 1) & RM] * t2; fA[c] += (am - fA[c]) * kF; aG[gr[c]] += fA[c] * laut[c]; }
          N[c] = m; E[c] = e > 1e-6 ? e : 1e-6;
        }
        // SAMMLER je Gruppe: Zylinderrohre und Abgasrohr treffen sich, jede Welle verteilt sich nach Querschnitt
        if (nK) { t0 += (zu() * 2 - 1 - t0) * kD1; t1 += (t0 - t1) * kD1; }
        for (let k = 0; k < nK; k++) { const t = kt[k]; kt[k] = t + dt; if (t >= 0) { const q = t / kd[k], x = kn[k] * (q < 1 ? 0.5 - 0.5 * Math.cos(Math.PI * q) : Math.exp((1 - q) / 2)) * (1 + 9 * t1); if (ks[k] < 0) for (let g = 0; g < nG; g++) aG[g] += x; else aG[ks[k] % nG] += x; if (q > 14) { nK--; kn[k] = kn[nK]; kt[k] = kt[nK]; kd[k] = kd[nK]; ks[k] = ks[nK]; k--; } } }
        for (let g = 0; g < nG; g++) { const q = p - dG[g], j = Math.floor(q), t = q - j, zr = tG[g][j & RM] * (1 - t) + tG[g][(j + 1) & RM] * t; bG[g] = zr; }
        for (let g = 0; g < nG; g++) { const pj = 2 * (aG[g] + yC * bG[g]) / (P.gruppen[g].n + yC); aG[g] = pj; fG[g] += (pj - bG[g] - fG[g]) * kFG; sG[g][p] = fG[g] * tL; }
        for (let c = 0; c < n; c++) rB[c][p] = (aG[gr[c]] - fA[c]) * dA_;
        // ENDROHRE: getrennt (jede Gruppe ihr eigenes) oder vereint (alle treffen sich)
        for (let k = 0; k < nT; k++) { const q = p - dE[k], j = Math.floor(q), t = q - j; aT[k] = rF[k][j & RM] * (1 - t) + rF[k][(j + 1) & RM] * t; }
        for (let g = 0; g < nG; g++) { const q = p - dG[g], j = Math.floor(q), t = q - j; bG[g] = sG[g][j & RM] * (1 - t) + sG[g][(j + 1) & RM] * t; }
        for (let k = 0; k < nT; k++) {
          let zsum = 0, m = 0; for (let g = 0; g < nG; g++) if (vereint || P.gruppen[g].ende === k) { zsum += bG[g]; m++; }
          if (vereint) for (let q = 0; q < nT; q++) zsum += yT * aT[q]; else zsum += yT * aT[k];
          const pj = 2 * zsum / (m + yT * (vereint ? nT : 1)); for (let g = 0; g < nG; g++) if (vereint || P.gruppen[g].ende === k) tG[g][p] = (pj - bG[g]) * dA_ * tR;
          rE[k][p] = pj - aT[k];
        }
        n1 += (zu() * 2 - 1 - n1) * kN; h1 += (n1 - h1) * kH; n2 += (zu() * 2 - 1 - n2) * kN; h2 += (n2 - h2) * kH;
        let o0 = 0, o1 = 0;
        for (let k = 0; k < nT; k++) {
          const q = p - dE[k], j = Math.floor(q), t = q - j, am = rE[k][j & RM] * (1 - t) + rE[k][(j + 1) & RM] * t; fE[k] += (am - fE[k]) * kM; const zr = -gE * fE[k]; rF[k][p] = zr;
          const U = (am - zr) / ATM, y = (U - U0[k]) * P.abstr + U * U * (k ? n2 - h2 : n1 - h1) * nR * 2 ; U0[k] = U; const yy = y * P.enden[k].laut; if (P.enden[k].seite) o1 += yy; else o0 += yy;
        }
        // Ansauggeraeusch: was an den offenen Saugrohren ankommt, durch die Drosselklappe
        const sa = saug / ATM; an0 += (sa - an0) * P.fSaug; const dSa = an0 - an1, an = dSa * P.ansaug * offen * 0.5; an1 = an0;
        tick *= ktk; tA += (zu() * 2 - 1 - tA) * 0.3; const mT = tick * tA * 1.4;
        O0[i] = o0 + an; O1[i] = o1 + an; TK[i] = mT;
        // Was der Fahrer aus dem Motorraum hoert: das offene Ansaugrohr und den Block, den jeder Druckstoss anschlaegt (ab 0,5 kHz)
        if (innen) { SA[i] = dSa; eA += dSa * dSa; const q = pk / ATM, d = pk0 < 0 ? 0 : q - pk0; pk0 = q; kb0 += (d - kb0) * kB0; kb1 += (kb0 - kb1) * kB1; const h = kb0 - kb1; kb2 += (h - kb2) * kB1; const h2 = h - kb2; kb3 += (h2 - kb3) * kB1; const m = h2 - kb3; SM[i] = m; eM += m * m; }
      }
      // PEGEL aus einer festen Karte ueber Drehzahl und Last (motorSynthAntwort misst sie einmal je Motor). Bis v2.0.14 regelte hier eine
      // Aussteuerung nach: sie zog den Motor nach jedem Schalten 0,3 s herunter und machte alle Motoren gleich laut.
      const G = P.ausgleich, xg = (K.rpm - P.min) / (P.max - P.min), hol = (ab, n, x) => { const q = Math.max(0, Math.min(n - 1.001, x * (n - 1))), j = q | 0; return G[ab + j] + (G[ab + j + 1] - G[ab + j]) * (q - j); };
      let dB = 0; if (G) { const m = hol(15, 5, xg); dB = l > 0.4 ? m + (hol(0, 15, (xg - 0.04) / 0.96) - m) * (l - 0.4) / 0.6 : m + (hol(20, 5, xg) - m) * (1 - l / 0.4); }
      gD = gD === null ? dB : zieh(gD, dB, dB > gD ? 0.07 : 0.015); const gNeu = Math.exp(gD * 0.1151293) * duck; if (!(gAlt > 0)) gAlt = gNeu; let g = gAlt; const gs = (gNeu - g) / RASTER;
      for (let i = 0; i < RASTER; i++) { g += gs; O0[i] = O0[i] * g + TK[i]; O1[i] = O1[i] * g + TK[i]; }
      gAlt = gNeu; if (innen) { tI += bt; const k = 1 - Math.exp(-bt / Math.min(0.5, 0.02 + tI)); mA = mA > 0 ? mA + (eA / RASTER - mA) * k : eA / RASTER; mM = mM > 0 ? mM + (eM / RASTER - mM) * k : eM / RASTER; }
      // v2.1.72: erst messen, dann angleichen. Bis v2.1.71 teilte der erste Block nach dem Umschalten auf innen (und jede neue Stimme im
      // Cockpit) durch einen Mittelwert von 0, also mal ~30000: ein Knacken. Ein Block, der 12 dB ueber dem Mittel liegt, zieht sofort mit.
      if (innen) { const a = gSa / Math.sqrt(Math.max(mA, eA / RASTER / 16) + 1e-9), b = gSm / Math.sqrt(Math.max(mM, eM / RASTER / 16) + 1e-9); for (let i = 0; i < RASTER; i++) { SA[i] *= a; SM[i] = SM[i] * b + TK[i] * 0.8; } }
    };
    K.fuellen = (L, Re, m, A, B) => { for (let i = 0; i < m; i++) { if (pos >= RASTER * TEIL) { block(); pos = 0; } const j = (pos / TEIL) | 0, t = (pos - j * TEIL + 1) / TEIL, a = O0[j], b = O1[j]; L[i] = v0 + (a - v0) * t; Re[i] = v1 + (b - v1) * t; if (A) { A[i] = v2 + (SA[j] - v2) * t; B[i] = v3 + (SM[j] - v3) * t; if (t === 1) { v2 = SA[j]; v3 = SM[j]; } } if (t === 1) { v0 = a; v1 = b; } pos++; } };
    K.phase = () => phi;
    K.lage = () => ({ druck: Array.from(E, (e, i) => e / 2.5 / V[i] / ATM), frisch: Array.from(F, (f, i) => f / N[i]), saug: pSaug / ATM, menge: Array.from(N) });
    return K;
  }

  // ---- 2. DIE TAFEL: derselbe Motor, fertig gerechnet -------------------------------------------------------------
  // Je Drehzahl und Last drei volle Takte (720 Grad), auf 1024 Punkte je Takt gebracht und in sich geschlossen.
  function motorSynthTafel(P, Kern) {
    const sr = 24000, N = 1024, Z = 3, R = 7, rpm = [], d = [];
    for (let r = 0; r < R; r++) {
      const u = P.min * Math.pow(P.max / P.min, r / (R - 1)); rpm.push(u);
      for (let l = 0; l < 2; l++) {
        const K = Kern(sr), takt = sr * 120 / u; K.samen(31 + r); K.setze(Object.assign({}, P, { wandern: 0 })); K.start(u, l);
        const vor = Math.round((1 - K.phase()) * takt), m = vor + Math.ceil(takt * (Z + 0.3)) + 4, a = [new Float32Array(m), new Float32Array(m)]; K.fuellen(a[0], a[1], m);
        for (const x of a) {
          const y = new Float32Array(N * Z + 1), h = N >> 2, hol = (q) => { const p = vor + q * takt / N, j = Math.floor(p), t = p - j; return x[j] + (x[j + 1] - x[j]) * t; };
          for (let i = 0; i < N * Z; i++) y[i] = hol(i);
          for (let i = 0; i < h; i++) { const t = i / h; y[i] = y[i] * t + hol(N * Z + i) * (1 - t); }
          y[N * Z] = y[0]; d.push(y);
        }
      }
    }
    let laut = 0; for (let i = 0; i < d.length; i++) if (i & 2) for (const v of d[i]) laut = Math.max(laut, Math.abs(v));
    return { rpm, d, N, Z, laut };   // laut: hoechste Spitze unter Vollgas, daran misst sich ein Knaller
  }
  // Spielt eine Tafel mit denselben Rufen wie der Kern. In sich geschlossen (Tonfaden).
  function motorSynthSpieler(sr) {
    let s = 4711, P = null, T = null, ph = 0, rpm = 1000, last = 0, schnitt = 0, gasN = 0, gasL = 0, begr = false, bT = 0, bAus = false, dr = 0, g = 1, kA = 0, kT = 0, kD = 1, kS = 0, kU = 0, kV = 0, warLast = 0, frisch = 0, pause = 0;
    const zu = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    const K = { rpm: 1000, rpmZ: 1000, last: 0, lastZ: 0, tc: 0, knallLaut: 1, zuendungen: 0, aussetzer: 0, knaller: 0, samen: (x) => { s = x | 1; }, setze: (p, t) => { P = p; T = t; ph = zu() * T.Z; }, start: (r, l) => { K.rpm = K.rpmZ = rpm = r; K.last = K.lastZ = last = l; } };
    const knall = (st) => { if (st > 0 && K.knallLaut > 0) { K.knaller++; kA = st * K.knallLaut; kT = 0; kD = 0.005 + 0.004 * zu(); } };
    K.ereignis = (e) => {
      if (e.schnitt > 0) { schnitt = e.schnitt / 1000; knall(e.knall); }
      if (e.gas > 0) { gasN = e.gas / 1000; gasL = e.last === undefined ? 0.75 : e.last; }
      if (e.knall > 0 && !(e.schnitt > 0)) knall(e.knall);
      if (e.begr !== undefined) { begr = !!e.begr; bT = 0; bAus = false; } if (e.tc !== undefined) K.tc = e.tc; if (e.knallLaut !== undefined) K.knallLaut = e.knallLaut;
    };
    K.fuellen = (L, Re, n) => {
      const dt = 1 / sr, bt = n / sr, kF = 1 - Math.exp(-6.2832 * 220 / sr), kH = sr * 0.0022, zieh = (x, z, t) => x + (z - x) * (1 - Math.exp(-bt / t)), R = T.rpm.length, H = T.N * T.Z, r0 = rpm, l0 = last, g0 = g;
      rpm = K.rpm = zieh(rpm, K.rpmZ, 0.014); last = K.last = zieh(last, gasN > 0 ? Math.max(gasL, K.lastZ) : K.lastZ, 0.025); gasN -= bt; pause -= bt;
      if (last > 0.5) warLast = 1; else if (warLast && last < 0.12 && !(schnitt > 0)) { warLast = 0; frisch = Math.min(1, Math.max(0, (rpm / P.max - 0.35) * 2.5)); }
      frisch *= Math.exp(-bt / 0.7); if (frisch > 0.05 && pause <= 0 && zu() < bt * 7 * P.knall * frisch) { knall(P.knall * (0.2 + 0.35 * zu()) * (0.35 + 0.65 * frisch)); pause = 0.09 + 0.25 * zu(); }
      if (begr) { bT -= bt; if (bT <= 0) { bAus = !bAus; bT = bAus ? 0.04 : 0.06; } }
      const aus = schnitt > 0 || (begr && bAus); schnitt -= bt;
      const gZ = schnitt > 0 ? 0.12 : aus ? 0.3 : 1; g = zieh(g, gZ, gZ < g ? 0.007 : begr ? 0.01 : 0.028); dr += (zu() - 0.5) * 0.1 - dr * 0.02;
      const f = rpm / 120 * (1 + dr * P.wandern), q = Math.max(0, Math.min(R - 1.001, Math.log(rpm / T.rpm[0]) / Math.log(T.rpm[1] / T.rpm[0]))), r = q | 0, u = q - r, D = T.d, a = 4 * r, w = Math.pow(Math.max(0, Math.min(1, last)), 0.8), w0 = Math.pow(Math.max(0, Math.min(1, l0)), 0.8);
      for (let i = 0; i < n; i++) {
        const t = i / n, z = ph * T.N, j = z | 0, v = z - j, wl = w0 + (w - w0) * t, gg = g0 + (g - g0) * t, A = (1 - u) * (1 - wl) * gg, B = (1 - u) * wl * gg, C = u * (1 - wl) * gg, E = u * wl * gg;
        const p = (X) => X[j] + (X[j + 1] - X[j]) * v; let x = A * p(D[a]) + B * p(D[a + 2]) + C * p(D[a + 4]) + E * p(D[a + 6]), y = A * p(D[a + 1]) + B * p(D[a + 3]) + C * p(D[a + 5]) + E * p(D[a + 7]);
        if (kA > 0) { const q = kT / kD, h = q < 1 ? 0.5 - 0.5 * Math.cos(Math.PI * q) : Math.exp((1 - q) / 2); kS += (zu() * 2 - 1 - kS) * kF; kU += (kS - kU) * kF; const v = h * (1 + 9 * kU), o = kA * T.laut * (v - kV) * kH; kV = v; kT += dt; if (q > 14) { kA = 0; kV = 0; } x += o; y += o; }
        L[i] = x; Re[i] = y; ph += f * dt; if (ph >= T.Z) ph -= T.Z; if (j < 0 || j >= H) ph = 0;
      }
      K.zuendungen += f * bt * P.zyl.length * (aus ? 0 : 1);
    };
    return K;
  }

  // ---- 3. AUSPUFF UND LAUTHEIT ------------------------------------------------------------------------------------
  // Auch diese Funktionen sind in sich geschlossen: sie laufen in einem Web Worker, damit die Fahrt nicht ruckelt.
  function motorSynthFFT(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let l = 2; l <= n; l <<= 1) {
      const w = (inv ? 2 : -2) * Math.PI / l, h = l >> 1;
      for (let k = 0; k < h; k++) { const c = Math.cos(w * k), d = Math.sin(w * k); for (let i = k; i < n; i += l) { const a = re[i + h] * c - im[i + h] * d, b = re[i + h] * d + im[i + h] * c; re[i + h] = re[i] - a; im[i + h] = im[i] - b; re[i] += a; im[i] += b; } }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  // Gibt { ir: [A->L, A->R, B->L, B->R], ausgleich } zurueck. `roh` ist die Auspuffantwort als Int16Array mit `rate` Hz.
  // `gemerkt`: ein frueher gerechneter Ausgleich desselben Motors, dann entfaellt der teure Teil (die Messung).
  function motorSynthAntwort(P, sr, roh, rate, Kern, FFT, gemerkt) {
    const N = sr > 60000 ? 32768 : 16384, H = N >> 1, M = Math.min(N >> 1, Math.round(sr * P.irS));
    // Groesse: ein groesserer Topf klingt tiefer und laenger (gestreckte Antwort). `ohr` verstimmt die Ohren minimal gegeneinander.
    const strecke = (gr) => { const y = new Float64Array(M), q = rate / sr / gr; for (let i = 0; i < M; i++) { const p = i * q, j = Math.floor(p), t = p - j; if (j + 1 >= roh.length) break; y[i] = (roh[j] + (roh[j + 1] - roh[j]) * t) * Math.exp(-i / sr / P.irAus) * (i > M - 400 ? (M - i) / 400 : 1); } return y; };
    const filter = (x, b0, b1, b2, a1, a2) => { let p = 0, q = 0, r = 0, s = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * p + b2 * q - a1 * r - a2 * s; q = p; p = v; s = r; r = y; x[i] = y; } return x; };
    const kuhschwanz = (x, f, db, hoch) => { const A = Math.pow(10, db / 40), w = 2 * Math.PI * f / sr, c = Math.cos(w), al = Math.sin(w) / 2 * Math.SQRT2, q = 2 * Math.sqrt(A) * al, z = hoch ? 1 : -1, a0 = A + 1 - z * (A - 1) * c + q; return filter(x, A * (A + 1 + z * (A - 1) * c + q) / a0, -2 * z * A * (A - 1 + z * (A + 1) * c) / a0, A * (A + 1 + z * (A - 1) * c - q) / a0, 2 * z * (A - 1 - z * (A + 1) * c) / a0, (A + 1 - z * (A - 1) * c - q) / a0); };
    const hochpass = (x, f) => { const w = 2 * Math.PI * f / sr, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al; return filter(x, (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, -2 * c / a0, (1 - al) / a0); };
    // Grundabgleich fuer alle Motoren gleich (kein Angleichen der Motoren aneinander): gegen den Mittelwert von 36 freien
    // Aufnahmen (CC0) waren die Hoehen 12 dB zu leise. 8 davon kommen zurueck; ganz so hell wie dort soll es nicht werden.
    const bau = (ohr) => { const y = hochpass(kuhschwanz(kuhschwanz(kuhschwanz(kuhschwanz(strecke(P.irGroesse * ohr), 160, P.bass, false), 2400, P.hoehen, true), 850, 9, true), 105, 5, false), 32); let e = 0; for (const v of y) e += v * v; e = 1 / Math.sqrt(e); return y.map((v) => v * e); };
    const eins = P.enden.length < 2, fern = eins ? 1 : P.trennung, h = [[1, eins ? 0.998 : 1], [fern, 1.004], [fern, 0.996], [1, eins ? 1.002 : 1.001]].map(([g, o]) => bau(o).map((v) => v * g));
    // DIE FARBE DES MOTORS (v2.0.16): zwoelf Stuetzen in dB, dazwischen weich, minimalphasig (nichts klingt vor). Erst sie gibt dem Motor
    // seine Stimme. Bis v2.0.14 liefen alle durch denselben Abgleich und klangen deshalb fast gleich.
    const farbe = [new Float64Array(N), new Float64Array(N)], lg = [50, 80, 125, 200, 315, 500, 800, 1250, 2000, 3150, 5000, 8000].map(Math.log);
    { const [a, b] = farbe, D = P.farbe || lg.map(() => 0); let i = 0;
      for (let k = 0; k <= H; k++) { const f = Math.log(Math.max(20, k * sr / N)); while (i < 10 && f > lg[i + 1]) i++; const t = Math.max(0, Math.min(1, (f - lg[i]) / (lg[i + 1] - lg[i]))); a[k] = (D[i] + (D[i + 1] - D[i]) * t * t * (3 - 2 * t)) * 0.1151293; if (k && k < H) a[N - k] = a[k]; }
      FFT(a, b, true); for (let k = 1; k < H; k++) { a[k] *= 2; a[N - k] = 0; } b.fill(0); FFT(a, b); for (let k = 0; k < N; k++) { const e = Math.exp(a[k]); a[k] = e * Math.cos(b[k]); b[k] = e * Math.sin(b[k]); } }
    // Spitze Resonanzen der Antwort zur Haelfte abtragen: sie pfeifen, sobald eine Motorordnung darauf steht. Dazu wird jede
    // Frequenz mit dem Mittel ihrer Umgebung (rund eine Terz) verglichen.
    const sp = (x) => { const a = new Float64Array(N), b = new Float64Array(N); for (let i = 0; i < x.length; i++) a[i] = x[i]; FFT(a, b); return [a, b]; };
    for (const m of h) {
      const [a, b] = sp(m), kum = new Float64Array(H + 2); for (let k = 0; k <= H; k++) kum[k + 1] = kum[k] + a[k] * a[k] + b[k] * b[k];
      for (let k = 1; k <= H; k++) { const u = Math.floor(k * 0.87), o = Math.min(H, Math.max(u + 3, Math.ceil(k * 1.15))), q = (a[k] * a[k] + b[k] * b[k]) / ((kum[o + 1] - kum[u]) / (o - u + 1) + 1e-12), g = q > 1 ? Math.pow(q, -0.3) : 1; const x = (a[k] * farbe[0][k] - b[k] * farbe[1][k]) * g; b[k] = (a[k] * farbe[1][k] + b[k] * farbe[0][k]) * g; a[k] = x; if (k < H) { a[N - k] = x; b[N - k] = -b[k]; } }
      FFT(a, b, true); for (let i = 0; i < M; i++) m[i] = a[i] * (i > M - 400 ? (M - i) / 400 : 1);
    }
    // Das zweite Endrohr ist weiter weg: seine Stoesse kommen etwas spaeter. Ohne das loeschen sich die halben Ordnungen zweier Baenke
    // auf einem einzelnen Lautsprecher aus, und gerade sie sind das Blubbern eines V8.
    if (!eins && P.bankweg > 0) { const d = Math.round(P.bankweg / 1000 * sr); for (const m of [h[2], h[3]]) { m.copyWithin(d, 0); m.fill(0, 0, d); } }
    if (gemerkt) return { ir: h.map((m) => Float32Array.from(m)), ausgleich: gemerkt };
    // DIE PEGELKARTE: rechnen, durch die Antwort schicken, A-bewertet messen, und zwar Vollgas bei fuenfzehn Drehzahlen, Teillast (0,4) und
    // Schub bei je fuenf. Heraus kommt die Verstaerkung in dB, mit der der Motor so laut wird, wie sein Datenblatt es will (laut, anstieg,
    // schub, leer). Der unbewertete Pegel ist gedeckelt (voll), sonst bewegte ein tiefer Vierzylinder nur noch den Lautsprecher.
    const n = N >> 1, K = Kern(sr), L = new Float32Array(n), R = new Float32Array(n), hS = h.map(sp), fenster = (x) => x.map((v, i) => v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n))), dB = (q) => 10 * Math.log10(q * 2 / (N * n) / 0.375 + 1e-20);
    K.samen(977); K.setze(Object.assign({}, P, { ausgleich: null }));
    const soll = (x, l) => { const voll = P.laut - P.anstieg * (1 - x), s = Math.pow(1 - x, 4), schub = (voll - P.schub) * (1 - s) + (P.laut - P.leer) * s; return l === 1 ? voll : l === 0 ? schub : voll + 0.45 * (schub - voll); };
    const mess = (u, x, l) => {
      K.start(P.min + u * (P.max - P.min), l, 2.5); K.fuellen(L, R, 1024); K.fuellen(L, R, n); const A = sp(fenster(L)), B = sp(fenster(R)); let e = 0, v = 0;
      for (let k = 1; k < H; k++) { const f2 = Math.pow(k * sr / N, 2), a = 148693636 * f2 * f2 / ((f2 + 424.36) * Math.sqrt((f2 + 11599.29) * (f2 + 544496.41)) * (f2 + 148693636)) * 1.2589; // jedes Ohr fuer sich: die Antworten links und rechts sind verschieden, ihr Mittel loescht sich zum Teil aus
        for (let o = 0; o < 2; o++) { const p = hS[o], q = hS[o + 2], x = A[0][k] * p[0][k] - A[1][k] * p[1][k] + B[0][k] * q[0][k] - B[1][k] * q[1][k], y = A[0][k] * p[1][k] + A[1][k] * p[0][k] + B[0][k] * q[1][k] + B[1][k] * q[0][k], z = (x * x + y * y) / 2; e += z * a * a; v += z; } }
      const s = soll(x, l); return Math.min(s - dB(e), P.voll - 0.4 * (P.laut - s) - dB(v));
    };
    const voll = [], teil = [], schub = []; for (let r = 0; r < 15; r++) voll.push(mess(0.04 + 0.96 * r / 14, r / 14, 1)); for (let r = 0; r < 5; r++) { teil.push(mess(r / 4, r / 4, 0.4)); schub.push(mess(r / 4, r / 4, 0)); }
    // Weit geglaettet: trifft eine Ordnung auf eine Resonanz, darf der Motor dort lauter werden (hoechstens 2,5 dB, ebenso leiser), das gehoert zu ihm.
    const glatt = (V, w) => V.map((v, i) => { let a = 0, b = 0; w.forEach((g, j) => { for (const q of j ? [i - j, i + j] : [i]) if (q >= 0 && q < V.length) { a += V[q] * g; b += g; } }); return Math.max(v - 2.5, Math.min(a / b, v + 2.5)); });
    return { ir: h.map((m) => Float32Array.from(m)), ausgleich: [...glatt(voll, [3, 2, 1]), ...glatt(teil, [2, 1]), ...glatt(schub, [2, 1])] };
  }

  // ---- 4. VOM DATENBLATT ZU DEN ZAHLEN -----------------------------------------------------------------------------
  // Die Bauarten: welche Zylinder nacheinander zuenden und in welchem Sammelrohr sie landen (A, B, ...). `ende` sagt, an welchem
  // Endrohr ein Sammler haengt; `vereint`: alle Sammler treffen sich vor den Endrohren. `winkel` nur bei ungleichem Zuendabstand.
  const MOTOR_BAUARTEN = {
    R2: { folge: 'AB', enden: 2, ungleich: 0.04 },                     // 360-Grad-Parallel-Twin (1984 CB400N, zwei Megaphone)
    R3: { folge: 'AAA', enden: 1 },
    R4: { folge: 'AAAA', enden: 1 },                                   // vier Rohre auf eins
    'R4-421': { folge: 'ABAB', enden: 1, vereint: true },              // 1-3-4-2 in Paaren 1+4 und 2+3
    R5: { folge: 'AAAAA', enden: 1, ungleich: 0.16 },
    R6: { folge: 'ABABAB', enden: 2, vereint: true },                  // 1-5-3-6-2-4, vorn und hinten je drei
    V4: { folge: 'ABAB', enden: 1, vereint: true, ungleich: 0.15 },
    B4: { folge: 'AABB', enden: 1, vereint: true, ungleich: 0.05, sammel: [0.28, 1.05] },   // Boxer mit ungleich langen Kruemmern: bollert
    'B4-gleich': { folge: 'ABBA', enden: 2, ungleich: 0.04 },          // Kaefer: beide Seiten gleich lang
    V6: { folge: 'ABABAB', enden: 2 },                                 // gleichmaessig, jede Bank fuer sich
    'V6-90': { folge: 'ABABAB', enden: 2, winkel: [0, 90, 240, 330, 480, 570] },   // 90-Grad-V6 ohne versetzte Zapfen: 90/150
    B6: { folge: 'ABABAB', enden: 2, ungleich: 0.03 },
    V8: { folge: 'ABABBABA', enden: 2, ungleich: 0.08 },               // Cross-Plane: je Bank ungleichmaessig, das ist das Blubbern
    'V8-X': { folge: 'ABABBABA', enden: 2, vereint: true, ungleich: 0.06 },   // dasselbe mit Verbindungsrohr: runder, heller
    'V8-flach': { folge: 'ABABABAB', enden: 2 },                       // Flat-Plane: kreischt
    V10: { folge: 'ABABABABAB', enden: 2 },
    V12: { folge: 'ACBDACBDACBD', enden: 2, ende: [0, 0, 1, 1] },      // je Bank zwei Dreiergruppen
  };
  // Die Auspuffanlagen: ir = Antwort aus 80f1, groesse streckt sie (groesser = tiefer), rohr = Endrohrlaenge in m,
  // hoehen/bass in dB, zurueck = wieviel das offene Ende reflektiert, fern = wieviel eine Bank aufs andere Ohr kommt.
  const MOTOR_AUSPUFF = {
    offen:    { ir: 'offen',  groesse: 1.00, rohr: 1.0, hoehen: -3, bass: 2, zurueck: 0.84, dumpf: 0.55 },
    renn:     { ir: 'renn',   groesse: 0.95, rohr: 1.3, hoehen: -2, bass: 2, zurueck: 0.80, dumpf: 0.50 },
    kurz:     { ir: 'offen',  groesse: 0.82, rohr: 0.6, hoehen: -4, bass: 3, zurueck: 0.84, dumpf: 0.60 },
    sport:    { ir: 'sport',  groesse: 1.00, rohr: 2.2, hoehen: -3, bass: 2, zurueck: 0.74, dumpf: 0.40 },
    kernig:   { ir: 'kernig', groesse: 1.05, rohr: 2.4, hoehen: -4, bass: 3, zurueck: 0.76, dumpf: 0.40 },
    serie:    { ir: 'weich',  groesse: 1.05, rohr: 3.2, hoehen: 0,  bass: 3, zurueck: 0.66, dumpf: 0.34 },
    dumpf:    { ir: 'dumpf',  groesse: 1.10, rohr: 2.8, hoehen: 0,  bass: 3, zurueck: 0.70, dumpf: 0.34 },
    topf:     { ir: 'serie',  groesse: 0.90, rohr: 1.6, hoehen: 4,  bass: 0, zurueck: 0.70, dumpf: 0.40 },
  };
  // Die Stimmen: Klangfarbe in dB bei 50 80 125 200 315 500 800 1250 2000 3150 5000 8000 Hz. Im Datenblatt steht ein Name (farbe: 'heiser')
  // oder eine eigene Liste. Fehlt die Angabe, sucht der Name des Motors eine aus (immer dieselbe): so klingt auch ein neuer Motor
  // nicht wie sein Nachbar. BESTELLT (23.12.2026): "die normalen Autos klingen alle fast gleich".
  const MOTOR_STIMMEN = {
    __proto__: null,
    neutral:  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    dunkel:   [5, 6, 5, 2, 0, -2, -3, -5, -7, -8, -9, -9],
    rund:     [1, 4, 6, 5, 2, -2, -3, -3, -5, -6, -6, -6],
    hohl:     [-2, 0, 2, 5, 7, 0, -6, -3, 0, -1, -3, -5],
    nasal:    [-5, -4, -2, 0, 3, 8, 2, -4, -3, -2, -3, -4],
    blechern: [-6, -5, -4, -3, -2, 1, 7, 6, 0, -3, -4, -4],
    heiser:   [-3, -3, -2, -2, -4, -2, 0, 4, 6, 3, 0, -2],
    scharf:   [-7, -6, -5, -4, -2, 0, 0, 1, 4, 6, 5, 3],
    voll:     [3, 5, 3, -1, -5, -3, 1, 3, 2, -1, -3, -5],
  };
  // Name der Stimme eines Datenblatts ('' = eigene Liste)
  function motorStimme(D, name) {
    if (Array.isArray(D.farbe)) return '';
    if (MOTOR_STIMMEN[D.farbe]) return D.farbe;
    let h = 5381; const n = String(D.name || name || ''); for (let i = 0; i < n.length; i++) h = (Math.imul(h, 33) ^ n.charCodeAt(i)) >>> 0;
    const L = Object.keys(MOTOR_STIMMEN).slice(1); return L[((h ^ (h >>> 13)) >>> 0) % L.length];
  }
  const MOTOR_NOCKEN = { zahm: [214, 116], strasse: [228, 114], sport: [244, 110], renn: [262, 106] };   // Oeffnung in Grad, Lage der Spitze
  const motorSynthSaetze = Object.create(null);
  // Der Satz eines Motors (gemerkt), oder null, wenn es kein Datenblatt gibt (Motorwerkstatt).
  function motorSynthSatz(modell) {
    if (motorSynthSaetze[modell]) return motorSynthSaetze[modell];
    const D = Object.prototype.hasOwnProperty.call(MOTOR_SYNTH, modell) ? MOTOR_SYNTH[modell] : null;
    return D ? (motorSynthSaetze[modell] = motorSynthRechne(D, modell)) : null;
  }
  // MOTOR_KLANG_STAND hochzaehlen, wenn sich am Kern oder an der Auspuffantwort der Klang aendert, danach node tools/motor_pegel.js.
  const MOTOR_KLANG_STAND = 2;
  // Kurzzeichen eines Datenblatts: daran haengen die vorab gerechneten Pegelkarten (80f3) und die im Browser gemerkten.
  function motorBlattStempel(D) { let h = 7; const s = MOTOR_KLANG_STAND + JSON.stringify(D); for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  // Was an einem Datenblatt nicht stimmt, als Liste von Saetzen (leer = in Ordnung). Fuer Werkstatt und Selbsttest.
  function motorBlattFehler(D) {
    const f = [], zahl = (k, a, b, pflicht) => { const v = D[k]; if (v === undefined && !pflicht) return; if (!(typeof v === 'number' && v >= a && v <= b)) f.push(k + ' muss eine Zahl von ' + a + ' bis ' + b + ' sein'); };
    if (!D || typeof D !== 'object') return ['kein Datenblatt'];
    if (!MOTOR_BAUARTEN[D.bau]) f.push('bau: unbekannte Bauart "' + D.bau + '" (moeglich: ' + Object.keys(MOTOR_BAUARTEN).join(', ') + ')');
    if (D.auspuff !== undefined && !MOTOR_AUSPUFF[D.auspuff]) f.push('auspuff: unbekannt "' + D.auspuff + '" (moeglich: ' + Object.keys(MOTOR_AUSPUFF).join(', ') + ')');
    if (D.nocken !== undefined && !MOTOR_NOCKEN[D.nocken]) f.push('nocken: unbekannt "' + D.nocken + '" (moeglich: ' + Object.keys(MOTOR_NOCKEN).join(', ') + ')');
    zahl('liter', 0.2, 12, true); zahl('leerlauf', 400, 6000, true); zahl('begrenzer', 2500, 20000, true); if (D.begrenzer <= D.leerlauf * 1.5) f.push('begrenzer muss deutlich ueber leerlauf liegen');
    zahl('lader', 0, 4); zahl('bohrung', 40, 140); zahl('hub', 35, 140); zahl('verdichtung', 5, 16); zahl('kruemmer', 0.15, 1.5); zahl('knallen', 0, 1); zahl('ansaugen', 0, 1); zahl('mechanik', 0, 1); zahl('rohr', 0.3, 5); zahl('groesse', 0.6, 1.6); zahl('hoehen', -12, 12); zahl('bass', -12, 12); zahl('rau', 0, 10); zahl('unrund', 0, 1); zahl('ungleich', 0, 0.6);
    zahl('laut', -12, 12); zahl('bankweg', 0, 6); zahl('fern', 0, 1); zahl('schub', 0, 20); zahl('leer', 4, 26); zahl('anstieg', 0, 16); zahl('bank2', 0, 1.2); zahl('saugrohr', 0.1, 0.8);
    const reihe = (v, a, b, von, bis) => Array.isArray(v) && v.length >= a && v.length <= b && v.every((x) => typeof x === 'number' && x >= von && x <= bis);
    if (D.sammel !== undefined && !reihe(D.sammel, 1, 4, 0.1, 2)) f.push('sammel muss eine Liste aus 1 bis 4 Laengen (0.1 bis 2 m) sein');
    if (D.farbe !== undefined && !MOTOR_STIMMEN[D.farbe] && !reihe(D.farbe, 12, 12, -20, 12)) f.push('farbe: eine Stimme (' + Object.keys(MOTOR_STIMMEN).join(', ') + ') oder zwoelf Zahlen von -20 bis 12');
    return f;
  }
  function motorSynthRechne(D, name) {
    const B = MOTOR_BAUARTEN[D.bau], X = MOTOR_AUSPUFF[D.auspuff || 'sport'], folge = D.folge || B.folge, n = folge.length, max = D.begrenzer, min = D.leerlauf, lade = D.lader || 0;
    const vh = D.liter / 1000 / n, quot = D.bohrung && D.hub ? D.bohrung / D.hub : max > 8000 ? 1.22 : max > 6800 ? 1.12 : 1.02, bohr = Math.pow(4 / Math.PI * vh * quot, 1 / 3), hub = vh / (Math.PI / 4 * bohr * bohr), A = Math.PI * bohr * bohr / 4, verd = D.verdichtung || (lade ? 9.2 : max > 8000 ? 12.5 : max > 6000 ? 11 : 9), vk = vh / (verd - 1), pl = hub * 1.7, r = hub / 2;
    // Aus dem Namen gezogen, damit derselbe Motor immer dieselben kleinen Eigenheiten hat
    let s = 7; for (let i = 0; i < name.length; i++) s = (Math.imul(s, 31) + name.charCodeAt(i)) | 0; s |= 1;
    const zu = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 8; i++) zu();
    // Durchlass der Ventile: gross genug fuer die Hoechstdrehzahl. 28 inH2O ist die Flussbank, an der man das misst.
    const p0 = 101325, dr = (p0 - 28 * 249.089) / p0, q = Math.pow(dr, 1 / 1.4), fluss = (cfm) => cfm * 0.0199336 / (Math.sqrt(7 * q * (q - dr)) * p0 / Math.sqrt(8.314462 * 298.15)), atmen = vh * max;
    const N = MOTOR_NOCKEN[D.nocken || (max > 7800 ? 'renn' : max > 6800 ? 'sport' : max > 5600 ? 'strasse' : 'zahm')], vol = new Float64Array(722), kAus = new Float64Array(722), kEin = new Float64Array(722);
    const nocke = (grad, mitte) => { const x = ((grad - mitte) % 720 + 1080) % 720 - 360, e = N[0] * 0.62; return Math.abs(x) >= e ? 0 : Math.min(1, 1.35 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * x / e), 1.15)); };
    for (let i = 0; i < 722; i++) { const w = i * Math.PI / 180; vol[i] = vk + A * (r * (1 - Math.cos(w)) + pl - Math.sqrt(pl * pl - Math.pow(r * Math.sin(w), 2))); kAus[i] = nocke(i, 360 - N[1]) * fluss(46 * atmen); kEin[i] = nocke(i, 360 + N[1]) * fluss(62 * atmen); }
    const qRohr = vh * max / 60 * 2 / 95, L = D.kruemmer || (lade ? 0.3 : Math.max(0.42, Math.min(0.85, 5300 / max))), ung = D.ungleich !== undefined ? D.ungleich : B.ungleich !== undefined ? B.ungleich : max > 7000 ? 0.02 : 0.07;
    const G = [...new Set(folge)].sort(), sam = D.sammel || B.sammel || [0.45, 0.48, 0.45, 0.48], rohr = D.rohr || X.rohr, nE = D.enden || B.enden, knallen = D.knallen === undefined ? 0.4 : D.knallen;
    const P = { name, min, max, turbo: lade > 0.05 && !D.kompressor, vol, kAus, kEin, flaeche: A * 3 + Math.PI * bohr * hub * 0.5, qRohr, qSaug: qRohr * 1.25, qSammel: qRohr * 2.6, qEnde: qRohr * (nE < 2 && G.length > 1 ? 3.6 : 2.6), cRohr: 570, cAus: 520, cEnde: 480, vereint: !!(D.vereint !== undefined ? D.vereint : B.vereint),
      pLeer: 0.34, lade, tSaug: lade ? 325 : 305, vorZ: 12, brenn: 42, streu: D.unrund === undefined ? 0.45 : D.unrund, patsch: 0.03 + 0.14 * knallen, knall: knallen, wandern: 0.0012,
      rau: 0.012 * (D.rau === undefined ? 1 : D.rau), rauHz: 3500, zisch: 0.008 * (D.rau === undefined ? 1 : D.rau) * (lade ? 1.8 : 1), steil: 0.45, dRohr: 0.93, fRohr: 0.85, fAus: lade && !D.kompressor ? 0.45 : 0.85, fEnde: X.dumpf, gEnde: X.zurueck, abstr: 1, turboT: lade && !D.kompressor ? 0.6 : 1, turboR: lade && !D.kompressor ? 0.8 : 1,
      ansaug: 0.05 + 0.5 * (D.ansaugen || 0), klappe: 0.12, fSaug: 0.5, mech: 0.013 * (D.mechanik || 0), ausgleich: null,
      irName: X.ir, irGroesse: X.groesse * (D.groesse || 1), irAus: 0.09, irS: 0.16, bass: X.bass + (D.bass || 0), hoehen: X.hoehen + (D.hoehen || 0), trennung: D.fern === undefined ? 0.6 : D.fern, laut: -16.5 + (D.laut || 0), voll: -11, samen: s,
      anstieg: D.anstieg === undefined ? (lade ? 5 : max > 8300 ? 8 : 6) : D.anstieg, schub: D.schub === undefined ? (lade ? 11 : 8) + (/^(serie|dumpf|topf)$/.test(D.auspuff) ? 2 : 0) : D.schub, leer: D.leer === undefined ? 17 : D.leer, bankweg: D.bankweg || 0, farbe: Array.isArray(D.farbe) ? D.farbe : MOTOR_STIMMEN[motorStimme(D, name)] };
    P.enden = Array.from({ length: nE }, (_, i) => ({ rohr: rohr * (i ? 1.04 : 1), laut: i ? D.bank2 || 0.92 : 1, seite: i & 1 }));
    P.gruppen = G.map((b, g) => ({ n: folge.split(b).length - 1, rohr: sam[g % sam.length], ende: B.ende ? B.ende[g] : g % nE }));
    const lang = Array.from({ length: n }, (_, i) => (i + 0.5) / n * 2 - 1); for (let i = n - 1; i > 0; i--) { const j = Math.floor(zu() * (i + 1)), t = lang[i]; lang[i] = lang[j]; lang[j] = t; }
    P.zyl = Array.from(folge, (b, i) => ({ winkel: (B.winkel ? B.winkel[i] : i * 720 / n) / 720, gruppe: G.indexOf(b), laut: 1 + 0.5 * ung * lang[(i * 5 + 3) % n], rohr: L * (1 + ung * 2 * lang[i]), saug: D.saugrohr || Math.max(0.2, Math.min(0.45, 2500 / max)) }));
    return P;
  }
