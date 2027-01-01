  // =========================================================================
  // FOTOREALISTISCHE 3D-SCHEIBENREGENTROPFEN & 3-DOF-WISCHER-KINEMATIK (v2.1.34)
  // =========================================================================
  // BESTELLT:
  //   - Fotorealistische Regentropfen EXAKT auf dem echten 3D-Cockpit-Glas (nie vor Lenkrad/Armaturenbrett!)
  //   - Realistische, langsamere Tropfen-Neubildung nach jedem Wischvorgang (glasklarer Wischstreifen)
  //   - Automatische 3D-Windschutzscheiben-Vermessung je Fahrzeug fuer exakte Tropfen-Projektion & G-Kraft-/Wind-Fluss
  //   - Animierte 1-Arm- (Mono) UND 2-Arm- (Tandem / Gegenlauf) 3D-Scheibenwischer fuer ALLE geschlossenen Autos
  //     mit 3-DOF-Scheibenkruemmungs-Kinematik, Fahrtwind-Flattern, Lenk-/G-Flex, Regen-Sync & Nass-Audio.

  const VF_WISCHER_ST = {
    autoId: '',
    profil: null,
    aktiv: false,
    wischAktiv: 0,       // 0..1 weiches Ein-/Ausblenden der Wischmaske
    phase: 0,            // 0..2*PI Zyklus (startet exakt in Parkposition)
    winkel: 0,           // primaerer Schwenkwinkel phi in Radiant (Blatt 0, fuer Audio & Diagnose)
    basisWinkel: 0,
    prevWinkel: 0,
    dir: -1,
    omega: 0,
    flutter: 0,
    aeroLift: 0,
    bladeFlex: 0,
    bladeFlexVel: 0,
    lipFlip: 0,
    pauseT: 0,
    t: 0,
    prevLenk: 0,
    umkehrKlick: 0,
    // Aktuelle 3D-Ergebnisse in Auto-Lokalkoordinaten je Blatt (Index 0 und optional 1)
    matArm: null,
    matBlatt: null,
    matArmB: null,
    matBlattB: null,
    blaetter: [
      { angBlade: 0, dir: -1, angMin: -0.82, angMax: 0.82, puvX: 0, puvY: -0.25, rMin: 0.25, rMax: 0.87, aktiv: false },
      { angBlade: 0, dir: -1, angMin: -0.82, angMax: 0.82, puvX: 0, puvY: -0.25, rMin: 0.25, rMax: 0.0, aktiv: false },
    ],
    // Rueckwaertskompatible Felder fuer Blatt 0 (Tests & Diagnose)
    angBlade: 0,
    angMin: -0.82,
    angMax: 0.82,
    rMin: 0.25,
    rMax: 0.87,
    puvX: 0,
    puvY: -0.25,
    // Test-/Verifikations-Hook (normalerweise null): erzwingt exakten Winkel phi (Grad) oder Norm-Position [0..1]
    testPhiDeg: null,
    testDir: null,
    cv: null, ctx: null,
    ton: null,
    lastAt: 0,
  };

  // ---- 3D-Vektor- & Rotations-Helfer fuer die 3-DOF-Wischerkinematik (alloc-arm, exakt) ----
  function vwSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vwAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vwDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vwCross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function vwNorm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function vwRodrigues(ax, ang) {
    const u = vwNorm(ax), x = u[0], y = u[1], z = u[2];
    const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
    return [
      t * x * x + c,     t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, t * y * y + c,     t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c,
    ];
  }
  function vwMul3(A, B) {
    return [
      A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
      A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
      A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
    ];
  }
  function vwMul3V(R, v) {
    return [
      R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
      R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
      R[6] * v[0] + R[7] * v[1] + R[8] * v[2],
    ];
  }
  function vwRigidMat4(R, src, dest) {
    const rs = vwMul3V(R, src);
    const tx = dest[0] - rs[0], ty = dest[1] - rs[1], tz = dest[2] - rs[2];
    return [
      R[0], R[3], R[6], 0,
      R[1], R[4], R[7], 0,
      R[2], R[5], R[8], 0,
      tx,   ty,   tz,   1,
    ];
  }

  // Exakte gekruemmte Scheibenflaeche y(x, z) & Normale n(x, z) aus meta.wischer.glasY
  function vwGlasY(w, px, pz) {
    const c = w.glasY, d = pz - (w.glasZ0 || 0.62), x2 = px * px;
    return c[0] + c[1] * d + c[2] * d * d + c[3] * x2 + (c[4] || 0) * x2 * d + (c[5] || 0) * x2 * x2;
  }
  function vwGlasNorm(w, px, pz) {
    const c = w.glasY, d = pz - (w.glasZ0 || 0.62), x2 = px * px;
    const dydx = 2 * c[3] * px + 2 * (c[4] || 0) * px * d + 4 * (c[5] || 0) * x2 * px;
    const dydz = c[1] + 2 * c[2] * d + (c[4] || 0) * x2;
    return vwNorm([-dydx, 1, -dydz]);
  }
  function vwGlasGap(w, pt) {
    const gy = vwGlasY(w, pt[0], pt[2]);
    const n = vwGlasNorm(w, pt[0], pt[2]);
    return (pt[1] - gy) * n[1];
  }

  // Bereitet eine einzelne Wischer-Einheit (Arm + Blatt) vor
  function vwEinheitBauen(wRoot, u) {
    if (!u || !Array.isArray(u.pivot) || !Array.isArray(u.gelenk) || !Array.isArray(wRoot.glasY)) return null;
    const P = u.pivot, J0 = u.gelenk;
    const Bbot0 = Array.isArray(u.unten) ? u.unten : J0;
    const Boben0 = Array.isArray(u.oben) ? u.oben : J0;
    const sAx = vwNorm(u.achse || wRoot.achse || vwGlasNorm(wRoot, P[0], wRoot.glasZ0 || 0.62));
    const armV = vwSub(J0, P);
    const proj = vwDot(armV, sAx);
    let u0 = [armV[0] - proj * sAx[0], armV[1] - proj * sAx[1], armV[2] - proj * sAx[2]];
    if (Math.hypot(u0[0], u0[1], u0[2]) < 1e-4) u0 = [0, 0, -1];
    u0 = vwNorm(u0);
    const r0 = vwNorm(vwCross(u0, sAx));

    const bSpan = vwSub(Boben0, Bbot0);
    const bu0 = Math.hypot(bSpan[0], bSpan[1], bSpan[2]) > 1e-4 ? vwNorm(bSpan) : u0;
    const gnJ0 = vwGlasNorm(wRoot, J0[0], J0[2]);
    const br0 = vwNorm(vwCross(bu0, gnJ0));
    const bn0 = vwNorm(vwCross(br0, bu0));
    const B0T = [
      br0[0], br0[1], br0[2],
      bu0[0], bu0[1], bu0[2],
      bn0[0], bn0[1], bn0[2],
    ];
    const sBot = vwDot(vwSub(Bbot0, J0), bu0);
    const sTop = vwDot(vwSub(Boben0, J0), bu0);
    const lips = Array.isArray(u.lippen) && u.lippen.length ? u.lippen : [Bbot0, J0, Boben0];
    let restMinGap = Infinity;
    for (let i = 0; i < lips.length; i++) {
      const g = vwGlasGap(wRoot, lips[i]);
      if (g < restMinGap) restMinGap = g;
    }
    const deg = Array.isArray(u.winkel) ? u.winkel : [-49, 45];
    const phiMin = Math.min(deg[0], deg[1]) * Math.PI / 180;
    const phiMax = Math.max(deg[0], deg[1]) * Math.PI / 180;
    const park = (u.park || 0) * Math.PI / 180;
    const mitte = 0.5 * (phiMin + phiMax);
    const halbSpan = Math.max(0.05, 0.5 * (phiMax - phiMin));
    const parkNorm = Math.max(-1, Math.min(1, (park - mitte) / halbSpan));
    const phase0 = Math.asin(-parkNorm);
    return {
      w: wRoot, u, P, J0, Bbot0, Boben0, sAx, r0, bu0, B0T, sBot, sTop, lips,
      restMinGap: Math.max(0.0005, restMinGap),
      phiMin, phiMax, park, mitte, halbSpan, phase0,
      phaseSign: u.phaseSign === -1 ? -1 : 1,
      starr: !u.blatt || u.blatt === u.arm,
      uvInit: false,
      puvX: 0, puvY: -0.25, rMin: 0.20, rMax: 0.85, angMin: phiMin, angMax: phiMax,
      phi: park, basisPhi: park, prevPhi: park, dir: -1, omega: 0, lipFlip: 0,
    };
  }

  // Einmalige Vorbereitung der Ruhelage & Scheiben-UV-Referenz fuer Mono- oder Dual-Wischer
  function vfWischerProfil(M) {
    const mod = M || (typeof VF !== 'undefined' && VF && VF.modell);
    const meta = mod && mod.meta;
    const w = meta && meta.wischer;
    if (!w || !Array.isArray(w.glasY)) return null;
    if (w._cache) return w._cache;

    const einheiten = [];
    if (Array.isArray(w.paare) && w.paare.length) {
      for (let i = 0; i < Math.min(2, w.paare.length); i++) {
        const e = vwEinheitBauen(w, w.paare[i]);
        if (e) einheiten.push(e);
      }
    } else if (Array.isArray(w.pivot) && Array.isArray(w.gelenk)) {
      const e = vwEinheitBauen(w, w);
      if (e) einheiten.push(e);
    }
    if (!einheiten.length) return null;

    const c0 = einheiten[0];
    const cache = {
      w,
      einheiten,
      // Rueckwaertskompatible Felder auf Einheit 0
      P: c0.P, J0: c0.J0, Bbot0: c0.Bbot0, Boben0: c0.Boben0,
      sAx: c0.sAx, r0: c0.r0, bu0: c0.bu0, B0T: c0.B0T, sBot: c0.sBot, sTop: c0.sTop, lips: c0.lips,
      restMinGap: c0.restMinGap, phiMin: c0.phiMin, phiMax: c0.phiMax, park: c0.park,
      mitte: c0.mitte, halbSpan: c0.halbSpan, phase0: c0.phase0,
    };
    w._cache = cache;
    return cache;
  }

  // Loest exakt die 3-DOF-Gelenkkinematik fuer eine Wischer-Einheit C bei Schwenkwinkel phi (rad)
  function vfWischerKinematikLoessen(C, phi, aeroLift, lipFlip) {
    const w = C.w, P = C.P, J0 = C.J0, dJP = vwSub(J0, P);
    const Rsw = vwRodrigues(C.sAx, phi);
    const hAx = vwMul3V(Rsw, C.r0);

    const phiFrac = Math.min(1, Math.abs(phi - C.park) / 0.22);
    const targetGap = C.restMinGap * (1 - phiFrac) + 0.0016 * phiFrac;

    let theta = 0;
    let Rarm = Rsw, J = vwAdd(P, vwMul3V(Rarm, dJP)), Rblade = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let it = 0; it < 5; it++) {
      Rarm = vwMul3(vwRodrigues(hAx, theta), Rsw);
      J = vwAdd(P, vwMul3V(Rarm, dJP));
      const nJ = vwGlasNorm(w, J[0], J[2]);
      if (C.starr) {
        Rblade = Rarm;
      } else {
        const uInit = vwMul3V(Rarm, C.bu0);
        const udn = vwDot(uInit, nJ);
        const uTan = vwNorm([uInit[0] - udn * nJ[0], uInit[1] - udn * nJ[1], uInit[2] - udn * nJ[2]]);
        const pb = [J[0] + C.sBot * uTan[0], J[1] + C.sBot * uTan[1], J[2] + C.sBot * uTan[2]];
        const pt = [J[0] + C.sTop * uTan[0], J[1] + C.sTop * uTan[1], J[2] + C.sTop * uTan[2]];
        const pbg = [pb[0], vwGlasY(w, pb[0], pb[2]), pb[2]];
        const ptg = [pt[0], vwGlasY(w, pt[0], pt[2]), pt[2]];
        const uNew = vwNorm(vwSub(ptg, pbg));
        const rNew = vwNorm(vwCross(uNew, nJ));
        const nNew = vwNorm(vwCross(rNew, uNew));
        const B1 = [
          rNew[0], uNew[0], nNew[0],
          rNew[1], uNew[1], nNew[1],
          rNew[2], uNew[2], nNew[2],
        ];
        Rblade = vwMul3(B1, C.B0T);
      }
      let minG = Infinity;
      for (let i = 0; i < C.lips.length; i++) {
        const lp = C.starr
          ? vwAdd(P, vwMul3V(Rarm, vwSub(C.lips[i], P)))
          : vwAdd(J, vwMul3V(Rblade, vwSub(C.lips[i], J0)));
        const g = vwGlasGap(w, lp);
        if (g < minG) minG = g;
      }
      const err = minG - targetGap;
      if (Math.abs(err) < 0.00018) break;
      const dJ = vwCross(hAx, vwSub(J, P));
      const dGap = vwDot(dJ, nJ);
      if (Math.abs(dGap) < 1e-5) break;
      theta = Math.max(-0.32, Math.min(0.32, theta - err / dGap));
    }

    if (aeroLift) {
      Rarm = vwMul3(vwRodrigues(hAx, theta + aeroLift), Rsw);
      J = vwAdd(P, vwMul3V(Rarm, dJP));
      if (C.starr) Rblade = Rarm;
    }
    let RbladeEff = Rblade;
    if (lipFlip && !C.starr) {
      const uAxis = vwMul3V(Rblade, C.bu0);
      RbladeEff = vwMul3(vwRodrigues(uAxis, lipFlip), Rblade);
    }

    const bBot = C.starr ? vwAdd(P, vwMul3V(Rarm, vwSub(C.Bbot0, P))) : vwAdd(J, vwMul3V(RbladeEff, vwSub(C.Bbot0, J0)));
    const bTop = C.starr ? vwAdd(P, vwMul3V(Rarm, vwSub(C.Boben0, P))) : vwAdd(J, vwMul3V(RbladeEff, vwSub(C.Boben0, J0)));
    return {
      matArm: vwRigidMat4(Rarm, P, P),
      matBlatt: C.starr ? vwRigidMat4(Rarm, P, P) : vwRigidMat4(RbladeEff, J0, J),
      bBot, bTop, J, theta,
    };
  }

  // Exakte Projektion eines 3D-Punktes in das Scheiben-UV-Koordinatensystem des Regen-Shaders
  function vwPunktZuScheibenUv(pt, G) {
    const cr = Math.cos(G.rake), sr = Math.sin(G.rake);
    return [-pt[0], (pt[1] - G.yBot) * cr - (pt[2] - G.zBot) * sr];
  }

  function vwBlattPolar(kin, C, G) {
    const uMid = vwPunktZuScheibenUv(kin.J, G);
    const uTop = vwPunktZuScheibenUv(kin.bTop, G);
    const rx = (uTop[0] - C.puvX) * 0.65 + (uMid[0] - C.puvX) * 0.35;
    const ry = (uTop[1] - C.puvY) * 0.65 + (uMid[1] - C.puvY) * 0.35;
    return Math.atan2(rx, ry);
  }

  function vwUvBoundsSichern(C, G) {
    if (C.uvInit && C._uvYBot === G.yBot && C._uvRake === G.rake) return;
    C._uvYBot = G.yBot; C._uvRake = G.rake;
    const puv = vwPunktZuScheibenUv(C.P, G);
    C.puvX = puv[0];
    C.puvY = puv[1];
    const kMin = vfWischerKinematikLoessen(C, C.phiMin, 0, 0);
    const kMax = vfWischerKinematikLoessen(C, C.phiMax, 0, 0);
    const kMid = vfWischerKinematikLoessen(C, C.mitte, 0, 0);
    const radOf = (pt) => { const u = vwPunktZuScheibenUv(pt, G); return Math.hypot(u[0] - C.puvX, u[1] - C.puvY); };
    const rB = Math.min(radOf(kMid.bBot), radOf(kMin.bBot), radOf(kMax.bBot));
    const rT = Math.max(radOf(kMid.bTop), radOf(kMin.bTop), radOf(kMax.bTop));
    C.rMin = Math.max(0.08, rB - 0.014);
    C.rMax = Math.max(C.rMin + 0.14, rT + 0.012);
    const a1 = vwBlattPolar(kMin, C, G);
    const a2 = vwBlattPolar(kMax, C, G);
    C.angMin = Math.min(a1, a2);
    C.angMax = Math.max(a1, a2);
    // Richtungsumkehr pruefen (ob steigendes phi steigendes ang liefert)
    C.angSign = a2 >= a1 ? 1 : -1;
    C.uvInit = true;
  }

  // ---- Realistischer Nass-Wischer- & Servomotor-Klang (sanft, Tablet-/iOS-sicher) ----
  function vfWischerTonStop() {
    const T = VF_WISCHER_ST.ton;
    if (!T) return;
    try {
      const c = T.ctx, now = c ? c.currentTime : 0;
      if (T.swGain && c) { T.swGain.gain.cancelScheduledValues(now); T.swGain.gain.setTargetAtTime(0, now, 0.04); }
      if (T.moGain && c) { T.moGain.gain.cancelScheduledValues(now); T.moGain.gain.setTargetAtTime(0, now, 0.04); }
    } catch (e) {}
  }

  function vfWischerTonInit() {
    if (typeof audioCtx === 'undefined' || !audioCtx || audioCtx.state !== 'running') return null;
    const prev = VF_WISCHER_ST.ton;
    if (prev && prev.ctx === audioCtx) return prev;
    try {
      const c = audioCtx;
      const len = Math.floor(c.sampleRate * 2);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const r = Math.random() * 2 - 1;
        lp = lp * 0.72 + r * 0.28;
        d[i] = lp * 1.4;
      }
      const noise = c.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 1.6;
      const swGain = c.createGain(); swGain.gain.value = 0;

      const osc = c.createOscillator();
      osc.type = 'triangle'; osc.frequency.value = 155;
      const moLp = c.createBiquadFilter();
      moLp.type = 'lowpass'; moLp.frequency.value = 340;
      const moGain = c.createGain(); moGain.gain.value = 0;

      const pan = c.createStereoPanner ? c.createStereoPanner() : null;
      const out = (typeof masterGain !== 'undefined' && masterGain) ? masterGain : c.destination;
      noise.connect(bp); bp.connect(swGain);
      osc.connect(moLp); moLp.connect(moGain);
      if (pan) {
        swGain.connect(pan); moGain.connect(pan); pan.connect(out);
      } else {
        swGain.connect(out); moGain.connect(out);
      }
      noise.start(); osc.start();
      const T = { ctx: c, noise, bp, swGain, osc, moLp, moGain, pan, lastClick: 0 };
      VF_WISCHER_ST.ton = T;
      return T;
    } catch (e) {
      return null;
    }
  }

  function vfWischerKlick(T, vol, nass) {
    if (!T || !T.ctx || vol < 0.004) return;
    const now = T.ctx.currentTime;
    if (now - T.lastClick < 0.24) return;
    T.lastClick = now;
    try {
      const c = T.ctx;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      const f0 = 115 - 28 * nass;
      o.frequency.setValueAtTime(f0, now);
      o.frequency.exponentialRampToValueAtTime(48, now + 0.048);
      const amp = vol * (0.048 + 0.036 * (1 - nass));
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      o.connect(g);
      if (T.pan) g.connect(T.pan); else g.connect((typeof masterGain !== 'undefined' && masterGain) ? masterGain : c.destination);
      o.start(now); o.stop(now + 0.06);
    } catch (e) {}
  }

  function vfWischerTonSchritt(st, nass, klick) {
    if (typeof soundEnabled === 'undefined' || !soundEnabled || (typeof rennPauseAktiv === 'function' && rennPauseAktiv()) || document.hidden) {
      vfWischerTonStop(); return;
    }
    if (!st.aktiv || nass < 0.025) { vfWischerTonStop(); return; }
    const T = vfWischerTonInit();
    if (!T) return;
    const kam = (typeof vfKameraId === 'function') ? vfKameraId() : 'verfolger';
    const kamF = kam === 'cockpit' ? 1.0 : kam === 'haube' ? 0.52 : 0.18;
    const rVol = (typeof rainVolume === 'number' ? rainVolume : 0.25) / 0.25;
    const vol = Math.min(1.4, Math.max(0, rVol)) * kamF;
    const spd = Math.min(1.3, Math.abs(st.omega) / 3.2);
    const now = T.ctx.currentTime;
    const panVal = Math.max(-0.42, Math.min(0.42, -Math.sin(st.winkel) * 0.42));
    try {
      if (T.pan) T.pan.pan.setTargetAtTime(panVal, now, 0.04);
      const swAmp = vol * (0.018 + 0.030 * (1 - 0.35 * nass)) * Math.pow(spd, 1.15);
      T.bp.frequency.setTargetAtTime(340 + 420 * spd + 140 * (1 - nass), now, 0.05);
      T.bp.Q.setTargetAtTime(1.35 + 0.85 * (1 - nass), now, 0.08);
      T.swGain.gain.setTargetAtTime(swAmp, now, 0.035);
      const moAmp = vol * (kam === 'cockpit' ? 0.015 : 0.004) * Math.min(1, spd * 1.25);
      T.osc.frequency.setTargetAtTime(138 + 52 * spd, now, 0.04);
      T.moGain.gain.setTargetAtTime(moAmp, now, 0.035);
      if (klick) vfWischerKlick(T, vol, nass);
    } catch (e) {}
  }

  // ---- Haupt-Takt je Frame (aufgerufen aus 60d-virtuell.js) ----
  function vfWischerSchritt(dtRoh) {
    const st = VF_WISCHER_ST;
    const mod = (typeof VF !== 'undefined' && VF) ? VF.modell : null;
    const P = vfWischerProfil(mod);
    if (!P || !mod || (VF && (VF.laedt || VF.flieger || VF.heliModell))) {
      st.aktiv = false; st.wischAktiv = 0; st.matArm = null; st.matBlatt = null; st.matArmB = null; st.matBlattB = null;
      st.blaetter[0].aktiv = false; st.blaetter[1].aktiv = false;
      vfWischerTonStop();
      return st;
    }
    const id = (mod.meta && (mod.meta.kennung || mod.meta.name)) || '';
    const ein = P.einheiten;
    if (st.autoId !== id) {
      st.autoId = id; st.profil = P; st.phase = 0;
      st.winkel = ein[0].park; st.basisWinkel = ein[0].park; st.prevWinkel = ein[0].park;
      st.dir = -1; st.omega = 0; st.flutter = 0; st.aeroLift = 0;
      st.bladeFlex = 0; st.bladeFlexVel = 0; st.lipFlip = 0; st.pauseT = 0; st.wischAktiv = 0;
      for (let i = 0; i < ein.length; i++) {
        ein[i].phi = ein[i].park; ein[i].basisPhi = ein[i].park; ein[i].prevPhi = ein[i].park;
        ein[i].dir = -1; ein[i].omega = 0; ein[i].lipFlip = 0;
      }
    }
    const dt = Math.min(0.05, Math.max(0.001, dtRoh || 0.016));
    const pausiert = typeof rennPauseAktiv === 'function' && rennPauseAktiv();
    if (!pausiert) st.t += dt;

    const G = vfWischerGeoFuer(mod);
    for (let i = 0; i < ein.length; i++) vwUvBoundsSichern(ein[i], G);

    const nass = (typeof vfRegenRoh === 'function') ? vfRegenRoh() : 0;
    const schnee = (typeof vfSchneeAktiv === 'function') && vfSchneeAktiv();
    const effNass = schnee ? nass * 0.45 : nass;

    // Deterministischer Test-/Screenshot-Override fuer exakte Winkelpruefung
    if (st.testPhiDeg !== null && isFinite(st.testPhiDeg)) {
      st.aktiv = true; st.wischAktiv = 1;
      for (let i = 0; i < ein.length; i++) {
        const C = ein[i];
        // Bei Dual-Wischern proportional im eigenen Schwenkbereich abbilden
        let phiT = st.testPhiDeg * Math.PI / 180;
        if (i > 0) {
          const t0 = (phiT - ein[0].phiMin) / Math.max(0.05, ein[0].phiMax - ein[0].phiMin);
          const tt = C.phaseSign === ein[0].phaseSign ? t0 : (1 - t0);
          phiT = C.phiMin + Math.max(0, Math.min(1, tt)) * (C.phiMax - C.phiMin);
        } else {
          phiT = Math.max(C.phiMin, Math.min(C.phiMax, phiT));
        }
        C.phi = phiT; C.basisPhi = phiT;
        C.dir = (st.testDir === 1 || st.testDir === -1) ? st.testDir : (phiT < C.mitte ? 1 : -1);
        C.lipFlip = C.dir * 0.07;
        const kin = vfWischerKinematikLoessen(C, phiT, 0, C.lipFlip);
        if (i === 0) { st.matArm = kin.matArm; st.matBlatt = kin.matBlatt; st.winkel = phiT; st.basisWinkel = phiT; st.dir = C.dir; st.omega = C.dir * 2.4; }
        else { st.matArmB = kin.matArm; st.matBlattB = kin.matBlatt; }
        const bOut = st.blaetter[i];
        bOut.angBlade = vwBlattPolar(kin, C, G);
        bOut.dir = C.dir * C.angSign;
        bOut.angMin = C.angMin; bOut.angMax = C.angMax;
        bOut.puvX = C.puvX; bOut.puvY = C.puvY; bOut.rMin = C.rMin; bOut.rMax = C.rMax;
        bOut.aktiv = true;
      }
      if (ein.length < 2) { st.matArmB = null; st.matBlattB = null; st.blaetter[1].aktiv = false; st.blaetter[1].rMax = 0; }
      const b0 = st.blaetter[0];
      st.angBlade = b0.angBlade; st.angMin = b0.angMin; st.angMax = b0.angMax;
      st.puvX = b0.puvX; st.puvY = b0.puvY; st.rMin = b0.rMin; st.rMax = b0.rMax;
      return st;
    }

    const sollWischen = effNass >= 0.035;
    let klick = false;

    if (!pausiert) {
      if (sollWischen) {
        st.aktiv = true;
        st.wischAktiv = Math.min(1, st.wischAktiv + dt * 2.4);
        if (st.pauseT > 0) {
          st.pauseT = Math.max(0, st.pauseT - dt);
          st.omega = 0;
        } else {
          // Realistische Wischfrequenz: 0.50 Hz (Niesel) .. 0.82 Hz (Mittel) .. 1.08 Hz (Starkregen)
          const hz = 0.48 + 0.60 * Math.pow(Math.min(1, effNass), 0.82);
          const prevPh = st.phase;
          st.phase = (st.phase + dt * hz * Math.PI * 2) % (Math.PI * 2);
          if (effNass < 0.22 && prevPh > Math.PI * 1.5 && st.phase < Math.PI * 0.5) {
            st.phase = 0;
            st.pauseT = 1.6 * (1 - effNass / 0.22);
          }
          for (let i = 0; i < ein.length; i++) {
            const C = ein[i];
            const ph = C.phaseSign < 0 ? (Math.PI * 2 - st.phase) : st.phase;
            const s = -Math.sin(ph + C.phase0);
            const sKurbel = s * (1.0 + 0.048 * (1 - s * s));
            C.basisPhi = C.mitte + C.halbSpan * Math.max(-1, Math.min(1, sKurbel));
          }
        }
      } else if (st.aktiv) {
        let alleGeparkt = true;
        for (let i = 0; i < ein.length; i++) {
          const C = ein[i];
          const diff = C.park - C.basisPhi;
          const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.4);
          C.basisPhi += step;
          if (Math.abs(C.park - C.basisPhi) >= 0.004) alleGeparkt = false;
          else C.basisPhi = C.park;
        }
        st.wischAktiv = Math.max(0, st.wischAktiv - dt * 1.4);
        if (alleGeparkt) {
          for (let i = 0; i < ein.length; i++) {
            ein[i].phi = ein[i].park; ein[i].prevPhi = ein[i].park; ein[i].omega = 0; ein[i].lipFlip = 0;
          }
          st.basisWinkel = ein[0].park; st.winkel = ein[0].park; st.prevWinkel = ein[0].park;
          st.phase = 0; st.aktiv = false; st.omega = 0; st.flutter = 0; st.aeroLift = 0;
          st.bladeFlex = 0; st.bladeFlexVel = 0; st.lipFlip = 0;
          st.matArm = null; st.matBlatt = null; st.matArmB = null; st.matBlattB = null;
          st.blaetter[0].aktiv = false; st.blaetter[1].aktiv = false;
          vfWischerTonStop();
          return st;
        }
      } else {
        st.wischAktiv = Math.max(0, st.wischAktiv - dt * 1.8);
        st.matArm = null; st.matBlatt = null; st.matArmB = null; st.matBlattB = null;
        st.blaetter[0].aktiv = false; st.blaetter[1].aktiv = false;
        vfWischerTonStop();
        return st;
      }

      const pst = (typeof physEngine !== 'undefined' && physEngine && physEngine.state) ? physEngine.state : null;
      const kmh = Math.max(0, (pst && pst.speedKmh) || 0);
      const vNorm = Math.max(0, Math.min(1.35, (kmh - 95) / 175));
      const v2 = vNorm * vNorm;
      const lenk = (typeof VF !== 'undefined' && VF && isFinite(VF.lenkWinkel)) ? VF.lenkWinkel : 0;
      const lenkVel = Math.max(-6, Math.min(6, (lenk - st.prevLenk) / dt));
      st.prevLenk = lenk;
      const latG = Math.max(-3.2, Math.min(3.2, (pst && isFinite(pst.latG) ? pst.latG : (lenk * Math.min(1, kmh / 95) * 1.6))));

      const centerWind = 0.45 + 0.55 * Math.cos(ein[0].basisPhi * 1.4);
      const buffet = (Math.sin(st.t * 73.0) * 0.52 + Math.sin(st.t * 119.0 + 1.4) * 0.30 + Math.cos(st.t * 41.0 + 0.6) * 0.18);
      const flZ = v2 * centerWind * buffet * 0.022;
      st.flutter += (flZ - st.flutter) * Math.min(1, dt * 34);
      st.aeroLift = v2 * centerWind * (0.0026 + 0.0018 * Math.abs(buffet));

      const kraft = (-latG * 0.0115 - lenkVel * 0.0042) * (0.45 + 0.55 * Math.min(1, kmh / 80));
      const acc = (kraft - st.bladeFlex) * 145 - st.bladeFlexVel * 13.5;
      st.bladeFlexVel += acc * dt;
      st.bladeFlex = Math.max(-0.028, Math.min(0.028, st.bladeFlex + st.bladeFlexVel * dt));

      for (let i = 0; i < ein.length; i++) {
        const C = ein[i];
        const neuW = Math.max(C.phiMin - 0.012, Math.min(C.phiMax + 0.012, C.basisPhi + st.flutter + st.bladeFlex));
        const neuOm = (neuW - C.prevPhi) / dt;
        const prevDir = C.dir;
        if (Math.abs(neuOm) > 0.16) {
          C.dir = neuOm > 0 ? 1 : -1;
          if (i === 0 && C.dir !== prevDir && Math.abs(C.basisPhi - C.mitte) > C.halbSpan * 0.65) klick = true;
        }
        C.omega = C.omega * 0.55 + neuOm * 0.45;
        C.prevPhi = neuW;
        C.phi = neuW;
        const zielFlip = Math.tanh(C.omega * 1.6) * 0.078;
        C.lipFlip += (zielFlip - C.lipFlip) * Math.min(1, dt * 22);
      }
      st.basisWinkel = ein[0].basisPhi;
      st.winkel = ein[0].phi;
      st.prevWinkel = ein[0].prevPhi;
      st.dir = ein[0].dir;
      st.omega = ein[0].omega;
      st.lipFlip = ein[0].lipFlip;
    }

    for (let i = 0; i < ein.length; i++) {
      const C = ein[i];
      const kin = vfWischerKinematikLoessen(C, C.phi, st.aeroLift, C.lipFlip);
      if (i === 0) { st.matArm = kin.matArm; st.matBlatt = kin.matBlatt; }
      else { st.matArmB = kin.matArm; st.matBlattB = kin.matBlatt; }
      const bOut = st.blaetter[i];
      bOut.angBlade = vwBlattPolar(kin, C, G);
      bOut.dir = C.dir * C.angSign;
      bOut.angMin = C.angMin; bOut.angMax = C.angMax;
      bOut.puvX = C.puvX; bOut.puvY = C.puvY; bOut.rMin = C.rMin; bOut.rMax = C.rMax;
      bOut.aktiv = true;
    }
    if (ein.length < 2) { st.matArmB = null; st.matBlattB = null; st.blaetter[1].aktiv = false; st.blaetter[1].rMax = 0; }
    const b0 = st.blaetter[0];
    st.angBlade = b0.angBlade; st.angMin = b0.angMin; st.angMax = b0.angMax;
    st.puvX = b0.puvX; st.puvY = b0.puvY; st.rMin = b0.rMin; st.rMax = b0.rMax;

    vfWischerTonSchritt(st, effNass, klick);
    return st;
  }

  // Liefert die fertigen Weltmatrizen { arm, blatt, arm0, blatt0, arm1, blatt1 } fuer vfModellMalen & vfModellSchatten
  function vfWischerMatrizen(M, aufbau, vrCockpit) {
    const st = VF_WISCHER_ST;
    if (!M || !M.meta || !M.meta.wischer || !st.matArm || !st.matBlatt) return null;
    if (typeof VF !== 'undefined' && VF && M !== VF.modell) return null;
    if (!st.aktiv && st.testPhiDeg === null) return null;
    const basis = vrCockpit
      ? vfKette(aufbau, vfT(0, 0.58, -0.08), vfS(1.022, 1.022, 1.022), vfT(0, -0.58, 0.08))
      : aufbau;
    const arm0 = vfMal(basis, st.matArm);
    const blatt0 = vfMal(basis, st.matBlatt);
    const out = { arm: arm0, blatt: blatt0, arm0, blatt0 };
    if (st.matArmB && st.matBlattB) {
      out.arm1 = vfMal(basis, st.matArmB);
      out.blatt1 = vfMal(basis, st.matBlattB);
    }
    return out;
  }

  function vfWischerOverlayAus() {
    if (VF_WISCHER_ST.cv && VF_WISCHER_ST.cv.parentNode) VF_WISCHER_ST.cv.parentNode.removeChild(VF_WISCHER_ST.cv);
    VF_WISCHER_ST.cv = null; VF_WISCHER_ST.ctx = null;
  }
  function vfWischerCockpitMalen() {
    if (VF_WISCHER_ST.cv) vfWischerOverlayAus();
  }
  function vfWischer3dMalen() {}
  function vfWischerUniform() {
    const st = VF_WISCHER_ST;
    return st.wischAktiv > 0.01 ? [st.angBlade, st.dir, st.angMin, st.angMax] : [0, 1, 0, 0];
  }

  // ---- Automatische 3D-Windschutzscheiben-Vermessung je Modell beim Laden (in vfGlasTeileAufbereiten) ----
  function vfWischerScheibeMessen(ecken, indizes, glasTeile, meta) {
    if (!ecken || !indizes || !glasTeile || !glasTeile.length || !meta) return null;
    if (meta.motorrad || meta.flugzeug || meta.helikopter) return null;
    let yCarMax = -Infinity;
    for (let i = 1; i < ecken.length; i += 8) if (ecken[i] > yCarMax) yCarMax = ecken[i];
    if (!isFinite(yCarMax) || yCarMax < 0.45) return null;

    const pts = [];
    const midPts = [];
    for (let ti = 0; ti < glasTeile.length; ti++) {
      const t = glasTeile[ti];
      if (t._glasArt !== 0 || !t.indizes) continue;
      const e0 = t.ecke0 || 0, i0 = t.index0 || 0, ni = t.indizes;
      for (let k = 0; k + 2 < ni; k += 3) {
        const va = (e0 + indizes[i0 + k]) * 8;
        const vb = (e0 + indizes[i0 + k + 1]) * 8;
        const vc = (e0 + indizes[i0 + k + 2]) * 8;
        if (va + 2 >= ecken.length || vb + 2 >= ecken.length || vc + 2 >= ecken.length) continue;
        const ax = ecken[va], ay = ecken[va + 1], az = ecken[va + 2];
        const bx = ecken[vb], by = ecken[vb + 1], bz = ecken[vb + 2];
        const cx = ecken[vc], cy = ecken[vc + 1], cz = ecken[vc + 2];
        const xm = (ax + bx + cx) / 3, ym = (ay + by + cy) / 3, zm = (az + bz + cz) / 3;
        if (zm <= -0.15 || ym < yCarMax * 0.34) continue;
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-6) continue;
        nx /= nl; ny /= nl; nz /= nl;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        if (Math.abs(nx) > 0.52 || ny < 0.16 || nz < 0.16) continue;
        pts.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        if (Math.abs(xm) < 0.42) midPts.push([ym, zm]);
      }
    }
    if (pts.length < 18) return null;
    const src = midPts.length >= 6 ? midPts : [];
    if (!src.length) {
      for (let i = 0; i < pts.length; i += 3) src.push([pts[i + 1], pts[i + 2]]);
    }
    src.sort((a, b) => a[0] - b[0]);
    const n = src.length;
    const iLo = Math.floor(n * 0.04), iHi = Math.min(n - 1, Math.floor(n * 0.96));
    const yBot = src[iLo][0], yTop = src[iHi][0];
    let zBotS = 0, zBotN = 0, zTopS = 0, zTopN = 0;
    const ySpan = Math.max(0.05, yTop - yBot);
    for (let i = 0; i < n; i++) {
      if (src[i][0] <= yBot + ySpan * 0.14) { zBotS += src[i][1]; zBotN++; }
      if (src[i][0] >= yTop - ySpan * 0.14) { zTopS += src[i][1]; zTopN++; }
    }
    const zBot = zBotN ? zBotS / zBotN : src[iLo][1];
    const zTop = zTopN ? zTopS / zTopN : src[iHi][1];
    const dy = yTop - yBot, dz = zBot - zTop;
    if (dy < 0.16 || dz < 0.10) return null;

    let xAbsMax = 0, zEdgeS = 0, zEdgeN = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const ax = Math.abs(pts[i]), ay = pts[i + 1], az = pts[i + 2];
      if (ax > xAbsMax && ax < 1.05) xAbsMax = ax;
      if (ay <= yBot + ySpan * 0.22 && ax > 0.35) { zEdgeS += az; zEdgeN++; }
    }
    const halfW = Math.max(0.42, Math.min(0.88, xAbsMax > 0.3 ? xAbsMax : 0.62));
    const zEdge = zEdgeN ? zEdgeS / zEdgeN : zBot;
    const curve = Math.max(0.0, Math.min(0.28, (zBot - zEdge) / Math.max(0.16, halfW * halfW * 0.65)));
    const spanH = Math.hypot(dy, dz);
    const rake = Math.atan2(dz, dy);

    const geo = {
      yBot, zBot, yTop, zTop,
      rake: Math.max(0.48, Math.min(1.28, rake)),
      spanH: Math.max(0.36, Math.min(1.22, spanH)),
      halfW,
      curve,
      valid: true,
    };
    meta._wsGeo = geo;
    return geo;
  }

  function vfWischerGeoFuer(M) {
    const mg = M && M.meta && M.meta._wsGeo;
    const d = (M && M.d) || { laenge: 4.4, breite: 1.85, hoehe: 1.28 };
    const hb = M && M.meta && M.meta.haube;
    if (mg && mg.valid) return mg;
    return {
      yBot: Math.min((d.hoehe || 1.25) * 0.64, (hb && hb.hoch) ? (hb.hoch - 0.06) : ((d.hoehe || 1.25) * 0.60)),
      zBot: (hb && hb.vor) ? (hb.vor * 0.72) : ((d.laenge || 4.4) * 0.18),
      rake: 0.96,
      spanH: Math.min(0.90, Math.max(0.56, (d.hoehe || 1.25) * 0.54)),
      halfW: Math.min(0.76, Math.max(0.50, (d.breite || 1.85) * 0.35)),
      curve: 0.09,
      valid: false,
    };
  }

  function vfWischerShaderDaten(M) {
    const mod = M || (typeof VF !== 'undefined' && VF && VF.modell);
    const G = vfWischerGeoFuer(mod);
    const st = VF_WISCHER_ST;
    const hatW = !!(mod && mod.meta && mod.meta.wischer && st.wischAktiv > 0.01 && (typeof VF === 'undefined' || !VF || mod === VF.modell));
    if (!hatW) {
      return {
        w: [0, 1, 0, 0],
        g1: [G.yBot, G.zBot, G.rake, 0],
        g2: [0, 0, 0.25, 0],
        wB: [0, 1, 0, 0],
        g2B: [0, 0, 0.25, 0],
      };
    }
    const b0 = st.blaetter[0], b1 = st.blaetter[1];
    return {
      w: [b0.angBlade, b0.dir, b0.angMin, b0.angMax],
      g1: [G.yBot, G.zBot, G.rake, st.wischAktiv],
      g2: [b0.puvX, b0.puvY, b0.rMin, b0.rMax],
      wB: b1.aktiv ? [b1.angBlade, b1.dir, b1.angMin, b1.angMax] : [0, 1, 0, 0],
      g2B: b1.aktiv ? [b1.puvX, b1.puvY, b1.rMin, b1.rMax] : [0, 0, 0.25, 0],
    };
  }

  // ---- Fotorealistischer 3D-Scheiben-Regentropfen-GLSL-Baustein (Ultra, Quality & Performance) ----
  // Unterstuetzt 1 ODER 2 Scheibenwischer (Mono, Tandem, Gegenlauf), exakt auf dem 3D-Glasmesh,
  // mit realistisch verzoegerter Tropfen-Neubildung nach jedem Wischvorgang!
  function vfRegenGlasGlsl(voll) {
    return ''
      + 'vec2 rH2(vec2 p){ vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(q) * 43758.5453); }'
      + 'vec3 wischEinzel(vec2 uv, vec4 uW, vec4 g2, float act, float nass){'
      + ' if (g2.w <= 0.05) return vec3(1.0, 0.0, 0.0);'
      + ' vec2 rel = uv - g2.xy;'
      + ' float r = length(rel);'
      + ' float ang = atan(rel.x, rel.y);'
      + ' float aMin = uW.z, aMax = uW.w, span = max(0.18, aMax - aMin);'
      + ' float inR = smoothstep(g2.z - 0.022, g2.z + 0.018, r) * (1.0 - smoothstep(g2.w - 0.016, g2.w + 0.022, r));'
      + ' float inA = smoothstep(aMin - 0.035, aMin + 0.025, ang) * (1.0 - smoothstep(aMax - 0.025, aMax + 0.035, ang));'
      + ' float inSec = inR * inA;'
      + ' float rimR = exp(-pow((r - g2.w) / 0.018, 2.0)) * inA;'
      + ' float rimA = (exp(-pow((ang - aMin) / 0.028, 2.0)) + exp(-pow((ang - aMax) / 0.028, 2.0))) * inR;'
      + ' float arcRim = clamp((rimR + rimA * 0.68) * act * nass, 0.0, 1.0);'
      + ' if (inSec < 0.005) return vec3(1.0, 0.0, arcRim);'
      // C0-stetiges Tropfen-Alter [0..2] hinter der echten Gummilippe (null Flackern an den Umkehrpunkten!)
      + ' float p = clamp((ang - aMin) / span, 0.0, 1.0);'
      + ' float b = clamp((uW.x - aMin) / span, 0.0, 1.0);'
      + ' float dir = uW.y;'
      + ' float age = dir > 0.0 ? (p <= b ? (b - p) : (p + b)) : (p >= b ? (p - b) : ((1.0 - p) + (1.0 - b)));'
      + ' float ahead = (p - b) * dir;'
      // v2.1.34: Realistisch langsame Tropfen-Neubildung! Frisch gewischte Scheibe bleibt glasklar bis age=0.62,
      // danach bauen sich erst feine Perlen sanft konvex bis max. ~28-34% Benetzung auf (kein sofortiges Zuschlagen!).
      + ' float regrowT = smoothstep(0.62, 2.0, age);'
      + ' float regrow = (0.04 + 0.28 * nass) * pow(regrowT, 1.75);'
      + ' float bladeClean = 1.0 - smoothstep(-0.020, -0.008, ahead) * (1.0 - smoothstep(0.008, 0.020, ahead));'
      + ' float sweptWet = regrow * bladeClean;'
      + ' float bow = smoothstep(0.054, 0.022, ahead) * smoothstep(0.010, 0.020, ahead) * inSec * act * clamp(nass * 1.15, 0.0, 1.0);'
      + ' float wWet = mix(1.0, sweptWet, inSec * act);'
      + ' return vec3(wWet, bow, arcRim); }'
      + 'vec4 wischMaske(vec3 lp, vec3 ln, vec4 uW, vec4 g1, vec4 g2, vec4 uWB, vec4 g2B, float nass){'
      + ' float act = g1.w; if (act < 0.01) return vec4(1.0, 0.0, 0.0, 0.0);'
      + ' vec3 nl = normalize(ln);'
      + ' if (abs(nl.x) > 0.58 || lp.z < -0.10 || nl.y < 0.14) return vec4(1.0, 0.0, 0.0, 0.0);'
      + ' float cr = cos(g1.z), sr = sin(g1.z);'
      + ' vec2 uv = vec2(-lp.x, (lp.y - g1.x) * cr - (lp.z - g1.y) * sr);'
      + ' vec3 m0 = wischEinzel(uv, uW, g2, act, nass);'
      + ' if (g2B.w > 0.05) { vec3 m1 = wischEinzel(uv, uWB, g2B, act, nass); return vec4(min(m0.x, m1.x), max(m0.y, m1.y), max(m0.z, m1.z), 0.0); }'
      + ' return vec4(m0, 0.0); }'
      + 'vec4 tropfenSchicht(vec2 uv, float scale, float dens, float t, float seed, float dUvBase){'
      + ' vec2 g = uv * scale + seed, id = floor(g), f = fract(g) - 0.5;'
      + ' vec2 rn = rH2(id + seed * 3.1); float rn3 = fract(rn.x * 31.7 + rn.y * 17.3);'
      + ' if (rn3 < 1.0 - clamp(dens, 0.0, 0.90)) return vec4(0.0);'
      + ' vec2 c = (rn - 0.5) * 0.64;'
      + ' float szR = fract(rn.y * 19.1 + rn.x * 7.3);'
      + ' float rad = (0.10 + 0.18 * szR * szR) * (0.78 + 0.30 * dens);'
      + ' vec2 d = f - c;'
      + ' d.y *= (d.y > 0.0 ? 0.86 : 1.08);'
      + ' float aa = max(0.08, 1.15 * dUvBase * scale / max(0.02, rad));'
      + ' float rMax = rad * (1.20 + aa * 0.5);'
      + ' float d2 = dot(d, d); if (d2 > rMax * rMax) return vec4(0.0);'
      // v2.1.72 (Cockpit-Leistung): algebraische Tropfen-Organik statt atan/sin/cos + 1x dFdx/dFdy -> ~3x schneller bei identischer Tropfenoptik!
      + ' float invR2 = 1.0 / max(1e-4, d2); float wob = 1.0 + 0.10 * ((d.x * d.x - d.y * d.y) * invR2 * (rn.x - 0.5) * 2.0) + 0.08 * ((2.0 * d.x * d.y) * invR2 * (rn.y - 0.5) * 2.0);'
      + ' float rr = sqrt(d2) / max(0.02, rad * wob);'
      + ' float m = 1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.45, rr);'
      + ' float rim = smoothstep(0.68, 0.92, rr) * (1.0 - smoothstep(0.95, 1.05 + aa, rr));'
      + ' float dome = sqrt(max(0.0, 1.0 - min(1.0, rr * rr)));'
      + ' vec2 dn = (d / max(0.02, rad)) * (m * (0.44 + 0.56 * dome));'
      + ' return vec4(dn, m, rim); }'
      + 'vec4 regenGlasOptik(vec3 lp, vec3 ln, float t, vec2 rOff, vec2 rVel, float wWet, float bow, float arcRim, float nass, vec4 g1){'
      + ' vec3 nl = normalize(ln); bool seite = abs(nl.x) > 0.60;'
      + ' float cr = cos(g1.z), sr = sin(g1.z);'
      + ' vec2 uv = seite ? vec2(lp.z, lp.y) : vec2(-lp.x, (lp.y - g1.x) * cr - (lp.z - g1.y) * sr);'
      + ' vec2 vPlane = seite ? vec2(rVel.y, -0.28) : vec2(-rVel.x, -rVel.y);'
      + ' vec2 oPlane = seite ? vec2(rOff.y, -t * 0.24) : vec2(-rOff.x, -rOff.y);'
      + ' float spd = length(vPlane); vec2 dir = spd > 0.08 ? (vPlane / spd) : vec2(0.0, -1.0), perp = vec2(-dir.y, dir.x);'
      + ' float effWet = clamp(wWet * nass + bow * 0.36 + arcRim * 0.28, 0.0, 1.0);'
      + ' if (effWet < 0.018) return vec4(0.0);'
      + ' float dUvBase = max(length(dFdx(uv)), length(dFdy(uv)));'
      + ' float frontD = seite ? 1.05 : 0.78;'
      // Nach dem Wischen erscheinen zuerst vereinzelte Mikro-Perlen, dicke Tropfen & Laeufer erst viel spaeter!
      + ' float bigW = pow(clamp(wWet, 0.0, 1.0), 1.45) * nass + bow * 0.30 + arcRim * 0.24;'
      + ' vec4 s1 = tropfenSchicht(uv - oPlane * 0.012, 255.0, effWet * 0.60 * frontD, t, 1.7, dUvBase);'
      + (voll ? ' vec4 s1b = tropfenSchicht(uv * mat2(0.85, -0.52, 0.52, 0.85) - oPlane * 0.007, 365.0, effWet * 0.48 * frontD, t, 5.3, dUvBase);' : ' vec4 s1b = vec4(0.0);')
      + ' vec4 s2 = tropfenSchicht(uv - oPlane * 0.042, 132.0, clamp(bigW, 0.0, 1.0) * 0.48 * frontD, t, 11.4, dUvBase);'
      + (voll ? ' vec4 s2b = tropfenSchicht(uv * mat2(0.92, 0.39, -0.39, 0.92) - oPlane * 0.028, 86.0, clamp(bigW, 0.0, 1.0) * 0.26 * frontD, t, 23.1, dUvBase);' : ' vec4 s2b = vec4(0.0);')
      + ' vec2 fp = vec2(dot(uv, perp), dot(uv, dir) - dot(oPlane, dir));'
      + ' float stretch = mix(46.0, 20.0, clamp(spd * 0.22, 0.0, 1.0));'
      + ' vec2 g3 = vec2(fp.x * 88.0, fp.y * stretch);'
      + ' float crR = fract(sin(floor(g3.x) * 91.7) * 43758.5453); g3.y += crR * 13.7;'
      + ' vec2 id3 = floor(g3), f3 = fract(g3) - 0.5;'
      + ' float wig = sin(fp.y * 56.0 + crR * 6.283) * (0.10 / (1.0 + spd * 0.22));'
      + ' float on3 = step(1.0 - clamp(bigW * 0.40 * frontD, 0.0, 0.58), rH2(id3).x);'
      + ' vec2 dh = vec2((f3.x - wig) * 1.70, (f3.y - 0.24) * 2.55);'
      + ' float r3 = length(dh); float m3 = smoothstep(0.32, 0.13, r3) * on3;'
      + ' float tr3 = smoothstep(0.040, 0.0, abs(f3.x - wig)) * smoothstep(0.22, -0.05, f3.y) * smoothstep(-0.46, 0.14, f3.y) * smoothstep(0.25, 2.5, spd) * 0.50 * on3;'
      + ' vec2 n3 = (perp * dh.x + dir * dh.y) * (m3 * 2.0);'
      + ' float bowBead = (bow * 0.44 + arcRim * 0.26) * (0.55 + 0.45 * sin(uv.y * 95.0 + uv.x * 60.0));'
      + ' vec2 dn = s1.xy * 0.55 + s1b.xy * 0.40 + s2.xy * 1.15 + s2b.xy * 1.35 + n3 + vec2(bow * 0.55, arcRim * 0.35);'
      + ' float mask = clamp(s1.z * 0.44 + s1b.z * 0.30 + s2.z * 0.85 + s2b.z * 0.94 + m3 + tr3 * 0.58 + bowBead, 0.0, 1.0);'
      + ' float rim = clamp(s1.w * 0.54 + s1b.w * 0.38 + s2.w * 0.94 + s2b.w * 1.0 + m3 * 0.54 + bowBead * 0.85, 0.0, 1.0);'
      + ' return vec4(dn, mask, rim); }';
  }
