  // =========================================================================
  // RC-FLUGZEUG- & HELIKOPTER-KLANG, 48 kHz AUDIOWORKLET (v2.0.26)
  // =========================================================================
  // Physikalisch modellierter, aliasfreier AudioWorklet-Kern fuer alle 5 RC-Luftfahrzeuge
  // sowie den klassischen RC-Stunt-Heli. Ohne eigene Tondateien; selbstaendig serialisierbar
  // fuer AudioWorkletNode UND offline-renderbar unter Node.js.
  //
  // Modi:
  //   0 trainer    (rcflug):       2-Takt-Gluehzuender + kleiner Daempfer + 2-Blatt-Propeller
  //   1 p51        (rcflug_p51):   V12-Merlin-Warbird (2 versetzte 6-Zyl.-Baenke + 4-Blatt-Prop + Pfeifen)
  //   2 stunt      (rcflug_stunt): 70ccm-Boxer-2-Zyl. + Kanisterdaempfer + 3D-Carbon-Proprip
  //   3 jet        (rcflug_jet):   12-Blatt-EDF/Mikroturbine (seidiger Fan + fetter Schubstrahl)
  //   4 heli_h135  (rcheli_ec135): 4-Blatt-Hauptrotor BVI + ummantelter Fenestron + Arrius-Turbine
  //   5 heli_rc    (Stunt-Heli):   2-Blatt-3D-Hauptrotor + offener Heckrotor + Schraegzahngetriebe
  //   6 drohne     (rcdrohne):     4x 2207-Brushless-Outrunner + 3-Blatt-Polycarbonat (6S FPV-Renndrohne)
  function rcSoundKern(sr) {
    const TWO_PI = Math.PI * 2;
    const nyq = sr * 0.42;
    const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
    let seed = 0x51a7c3;
    const rand = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) / 2147483648) - 1;
    };

    // Paul-Kellet-Rosarauschen (warme Luft- und Auspuffbasis)
    let pk0 = 0, pk1 = 0, pk2 = 0, pk3 = 0, pk4 = 0, pk5 = 0, pk6 = 0;
    const pinkNoise = () => {
      const w = rand();
      pk0 = 0.99886 * pk0 + w * 0.0555179;
      pk1 = 0.99332 * pk1 + w * 0.0750759;
      pk2 = 0.96900 * pk2 + w * 0.1538520;
      pk3 = 0.86650 * pk3 + w * 0.3104856;
      pk4 = 0.55000 * pk4 + w * 0.5329522;
      pk5 = -0.7616 * pk5 - w * 0.0168980;
      const out = (pk0 + pk1 + pk2 + pk3 + pk4 + pk5 + pk6 + w * 0.5362) * 0.11;
      pk6 = w * 0.115926;
      return out;
    };
    let pkB0 = 0, pkB1 = 0, pkB2 = 0;
    const pinkFast = () => {
      const w = rand();
      pkB0 = 0.997 * pkB0 + w * 0.08;
      pkB1 = 0.965 * pkB1 + w * 0.16;
      pkB2 = 0.820 * pkB2 + w * 0.30;
      return (pkB0 + pkB1 + pkB2 + w * 0.38) * 0.24;
    };

    // Stabile Chamberlin/TPT-SVF-Filter (kein Blowup bei schnellen Sweeps)
    const makeSvf = () => ({ ic1: 0, ic2: 0, g: 0.1, k: 1.0, a1: 0, a2: 0, a3: 0 });
    const setSvf = (f, fc, q) => {
      const fCl = clamp(fc, 18, nyq);
      const qCl = clamp(q, 0.35, 18.0);
      const g = Math.tan(Math.PI * fCl / sr);
      const k = 1.0 / qCl;
      const a1 = 1.0 / (1.0 + g * (g + k));
      f.g = g; f.k = k; f.a1 = a1; f.a2 = g * a1; f.a3 = g * f.a2;
    };
    const tickSvf = (f, x) => {
      const v3 = x - f.ic2;
      const v1 = f.a1 * f.ic1 + f.a2 * v3;
      const v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3;
      f.ic1 = 2 * v1 - f.ic1;
      f.ic2 = 2 * v2 - f.ic2;
      return { lp: v2, bp: v1, hp: x - f.k * v1 - v2 };
    };

    // Kurzer Stereoverzoegerungspuffer (Merlin-Baenke / Fenestron-Raum)
    const DMAX = 256, DM = DMAX - 1;
    const dBuf = new Float32Array(DMAX);
    let dPos = 0;

    // Zwei gedaempfte Wellenleiter-Rohr-/Kammer-Resonatoren (Auspufftoepfe, Stubs, Duese, Fenestron)
    const WMAX = 512, WM = WMAX - 1;
    const makeWg = () => ({ buf: new Float32Array(WMAX), pos: 0, lp: 0 });
    const wgA = makeWg(), wgB = makeWg();
    const tickWg = (wg, x, delaySmp, fb, damp) => {
      const d = clamp(delaySmp, 2, WMAX - 4);
      const q = wg.pos - d;
      const i0 = Math.floor(q);
      const fr = q - i0;
      const y = wg.buf[i0 & WM] * (1 - fr) + wg.buf[(i0 + 1) & WM] * fr;
      wg.lp += (y - wg.lp) * clamp(damp, 0.08, 0.95);
      const fbCl = clamp(fb, 0, 0.74);
      wg.buf[wg.pos] = x + wg.lp * fbCl;
      wg.pos = (wg.pos + 1) & WM;
      return y;
    };

    // Braunrauschen fuer tiefe Duesen- und Rotor-Luftverdraengung (~180 Hz 1-Pol)
    const kBrn = 1 - Math.exp(-TWO_PI * 180 / sr);
    let brn = 0;

    // 1-poliger DC-Blocker (~22 Hz) + Distanz-/Mikrofon-Waerme-Tiefpass
    const dcR = Math.exp(-TWO_PI * 22 / sr);
    let dcX0 = 0, dcY0 = 0, dcX1 = 0, dcY1 = 0;
    let airL = 0, airR = 0;

    // Filterbaenke
    const fA = makeSvf(), fB = makeSvf(), fC = makeSvf(), fD = makeSvf(), fE = makeSvf(), fF = makeSvf();
    const fG = makeSvf(), fH = makeSvf();
    setSvf(fA, 320, 1.4); setSvf(fB, 980, 1.6); setSvf(fC, 420, 1.0);
    setSvf(fD, 1400, 1.2); setSvf(fE, 180, 1.1); setSvf(fF, 720, 1.8);
    setSvf(fG, 1800, 1.1); setSvf(fH, 240, 0.85);

    // Ziel- und geglaettete Parameter
    let mode = 0, ctrlTick = 0;
    let rpmT = 0, gasT = 0, spdT = 0, loadT = 0, distT = 8, dopT = 1, volT = 0.65, actT = 1;
    let rpm = 0, gas = 0, spd = 0, load = 0, dist = 8, dop = 1, vol = 0.65, env = 0;
    let gasPrev = 0, blip = 0;

    // Phasen & langsame Modulationen + Takt-Streuung (organisch statt steril)
    let ph0 = 0, ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0, ph5 = 0;
    let lfo = 0, burb = 0, popEnv = 0, popTimer = 0;
    let cyc = 0, strokeAmp = 1.0, strokeAmp2 = 1.0;
    let qJitT = 0;
    const qJit = [0, 0, 0, 0], qJitZ = [0, 0, 0, 0];
    // Feste leichte Zylinder-Streuung fuer den 12-Zyl.-Merlin (L0..L5, R0..R5)
    const merlinVar = [1.04, 0.93, 1.07, 0.95, 1.01, 0.97, 0.96, 1.06, 0.94, 1.03, 0.98, 1.05];
    const merlinOff = [0.000, 0.004, -0.003, 0.005, -0.002, 0.001, -0.004, 0.003, 0.002, -0.005, 0.004, -0.001];

    const kFast = 1 - Math.exp(-1 / (sr * 0.025));
    const kRpm = 1 - Math.exp(-1 / (sr * 0.055));
    const kJet = 1 - Math.exp(-1 / (sr * 0.14));
    const kDist = 1 - Math.exp(-1 / (sr * 0.04));
    const kEnvOn = 1 - Math.exp(-1 / (sr * 0.035));
    const kEnvOff = 1 - Math.exp(-1 / (sr * 0.032));
    const kBlip = Math.exp(-1 / (sr * 0.09));
    const kPop = Math.exp(-1 / (sr * 0.011));
    const kBurb = 1 - Math.exp(-TWO_PI * 6.5 / sr);
    const kJit = 1 - Math.exp(-TWO_PI * 14 / sr);

    // Glatter asymmetrischer Auspuffimpuls (scharfer Anstieg, organischer Abfall)
    const exhPulse = (u, sharp) => {
      const a = Math.sin(Math.PI * Math.min(1, u * 4.2));
      const b = Math.exp(-u * sharp);
      return (u < 0.24 ? a : 1.0) * b - 0.18;
    };
    // Weicher Blatt-/BVI-Druckimpuls (Hubschrauber & Prop-Beat)
    const bviPulse = (u, att, dec) => {
      const up = 1 - Math.exp(-u * att);
      const dn = Math.exp(-u * dec);
      return up * dn;
    };
    // Mehrwelliger Polycarbonat-Propeller-Impuls (verteilt Energie statt Sinus-Heulen)
    const qBlade = (u) => (Math.pow(1 - u, 3.2) - 0.24) * 0.90 + (Math.exp(-u * 9.0) - 0.11) * 0.45;

    return {
      samen(x) { seed = (x | 1) || 0x51a7c3; },
      setze(o) {
        if (!o) return;
        if (o.mode !== undefined) mode = clamp(o.mode | 0, 0, 6);
        if (o.rpm !== undefined) rpmT = clamp(+o.rpm || 0, 0, 1.35);
        if (o.gas !== undefined) gasT = clamp(+o.gas || 0, 0, 1.0);
        if (o.speed !== undefined) spdT = clamp(+o.speed || 0, 0, 1.6);
        if (o.load !== undefined) loadT = clamp(+o.load || 0, 0, 1.6);
        if (o.dist !== undefined) distT = clamp(+o.dist || 0, 0, 300);
        if (o.dop !== undefined) dopT = clamp(+o.dop || 1, 0.72, 1.32);
        if (o.vol !== undefined) volT = clamp(+o.vol || 0, 0, 1.6);
        if (o.active !== undefined) actT = o.active ? 1 : 0;
      },
      fuellen(outL, outR, n) {
        for (let i = 0; i < n; i++) {
          const rK = mode === 3 ? kJet : kRpm;
          rpm += (rpmT - rpm) * rK;
          gas += (gasT - gas) * kFast;
          spd += (spdT - spd) * kFast;
          load += (loadT - load) * kFast;
          dist += (distT - dist) * kDist;
          dop += (dopT - dop) * kFast;
          vol += (volT - vol) * kFast;

          const alive = actT && (rpmT > 0.015 || gasT > 0.015);
          const envZ = alive ? 1.0 : 0.0;
          env += (envZ - env) * (envZ > env ? kEnvOn : kEnvOff);

          if (env < 0.00015) {
            outL[i] = 0; outR[i] = 0;
            continue;
          }

          // Gasstoss / Throttle-Cut erkennen (fuer 3D-Stunt-Knall und Gluehzuender-Husten)
          const dGas = gas - gasPrev;
          gasPrev = gas;
          if (dGas > 0.0008) blip = Math.min(1, blip + dGas * 45);
          blip *= kBlip;
          burb += (rand() - burb) * kBurb;
          lfo += 1 / sr;
          if (lfo > 1000) lfo -= 1000;

          const pn = pinkNoise();
          const pf = pinkFast();
          const wn = rand();
          brn += (pn - brn) * kBrn;

          // Unabhaengiges PID-Mikrozittern fuer die 4 FPV-Motoren (~45 Hz)
          if (mode === 6) {
            qJitT -= 1 / sr;
            if (qJitT <= 0) {
              qJitT = 0.018 + 0.010 * Math.abs(rand());
              for (let m = 0; m < 4; m++) qJitZ[m] = rand();
            }
            for (let m = 0; m < 4; m++) qJit[m] += (qJitZ[m] - qJit[m]) * kJit;
          }

          // Filterkoeffizienten nur alle 32 Samples neu rechnen (spart CPU ohne Stufen)
          if ((ctrlTick++ & 31) === 0) {
            const rn = clamp(rpm, 0, 1.3);
            const sn = clamp(spd, 0, 1.5);
            const ln = clamp(load, 0, 1.5);
            if (mode === 0) {
              // .46 2-Takt-Gluehzuender + Expansionsdaempfer + 2-Blatt-Prop
              setSvf(fA, (190 + 160 * rn) * dop, 1.05);     // Warme Daempfer-Brust
              setSvf(fB, (680 + 570 * rn) * dop, 1.25);     // Moderat kerniges Reso-Rohr (kein Kazoo)
              setSvf(fC, (320 + 440 * rn) * dop, 0.85);     // 2-Blatt-Propwash
              setSvf(fD, 620 + 1150 * sn, 0.72);            // Fahrtwind
            } else if (mode === 1) {
              // P-51D Packard V12 Merlin + 11-ft 4-Blatt-Hamilton-Prop
              setSvf(fA, (85 + 70 * rn) * dop, 0.95);       // Tiefer Brustkorb-Donner
              setSvf(fB, (260 + 360 * rn) * dop, 1.10);     // V12-Bariton-Knurren
              setSvf(fC, (70 + 120 * rn + 25 * gas) * dop, 0.92); // 4-Blatt-Prop-Tiefbass
              setSvf(fD, (1250 + 400 * sn) * dop, 3.2);     // Dezentes Kuehler-/Gun-Port-Pfeifen
              setSvf(fE, 480 + 1050 * sn, 0.70);            // Wind & Abgasluft
            } else if (mode === 2) {
              // Extra 330SC 70ccm Boxer-2-Zyl. + Kanisterdaempfer + 24"-Carbon-Proprip
              setSvf(fA, (100 + 110 * rn) * dop, 1.15);     // Holzig-tiefe Kanister-Brust
              setSvf(fB, (320 + 440 * rn) * dop, 1.25);     // Kerniger Boxer-Bark
              setSvf(fC, (650 + 1200 * rn) * dop, 0.85);    // Warm-knackender 3D-Carbon-Proprip
              setSvf(fD, (280 + 520 * rn) * dop, 0.88);     // Propwash
              setSvf(fE, 580 + 1050 * sn, 0.70);            // Fahrtwind
            } else if (mode === 3) {
              // ViperJet Mikroturbine / 12-Blatt-EDF (maechtiger Schubstrahl + luftige Duese, kein Heulton)
              setSvf(fA, 85 + 105 * rn + 35 * gas, 0.72);   // Sub-/Tieffrequenter Schubstrahl-Donner
              setSvf(fB, 320 + 460 * rn + 140 * gas, 0.75); // Roehrender Strahl-Mittelbereich
              setSvf(fC, 900 + 680 * rn, 0.92);             // Einlauf-/Diffusor-Luftstrom
              setSvf(fD, 420 + 720 * sn, 0.74);             // Flyby-Airframe-Rauschen
              setSvf(fE, (2100 + 1150 * rn) * dop, 3.8);    // Seidig-luftiges Turbinen-Spool
            } else if (mode === 4) {
              // Airbus H135 (4-Blatt BVI + asymmetrischer Fenestron + Arrius)
              setSvf(fA, (40 + 65 * rn + 18 * ln) * dop, 1.15); // Brust-spuerbares Luft-WHUMP
              setSvf(fB, (140 + 280 * rn + 65 * ln) * dop, 1.15); // BVI-Wirbelschlag
              setSvf(fC, (380 + 380 * rn) * dop, 1.60);     // Hohler Fenestron-Mantelkanal
              setSvf(fD, 420 + 830 * rn, 0.82);             // Arrius-Turbinenabgas (sanfte Luft)
              setSvf(fE, (2600 + 1100 * rn) * dop, 3.0);    // Hauchfeiner Verdichteratem
              setSvf(fF, 220 + 520 * sn, 0.75);             // Abwind + Fahrtwind
            } else if (mode === 5) {
              // 700-Klasse 2-Blatt 3D-RC-Stunt-Heli
              setSvf(fA, (95 + 125 * rn + 30 * ln) * dop, 1.25); // Knackiger 2-Blatt-Thump
              setSvf(fB, (260 + 660 * rn + 160 * ln) * dop, 0.98); // Peitschender Carbon-Blattschlag
              setSvf(fC, (480 + 570 * rn) * dop, 1.15);     // Offener 2-Blatt-Heckrotor
              setSvf(fD, (950 + 750 * rn) * dop, 1.65);     // Weiches Schraegzahn-Luftsurren
              setSvf(fE, 300 + 720 * sn, 0.75);             // Abwind + Fahrtwind
            } else {
              // 6: 5-Zoll 6S FPV Renndrohne (4x 2207 + 3-Blatt, fetter Propwash statt Sirene)
              setSvf(fA, (220 + 460 * rn + 80 * gas) * dop, 0.65);  // Breiter 4-Motor-Koerper
              setSvf(fB, (480 + 760 * rn + 180 * ln) * dop, 0.88);  // Dominantes Propwash-Schreddern
              setSvf(fC, (150 + 360 * rn) * dop, 0.68);     // Tiefer Quad-Druckton
              setSvf(fD, 340 + 720 * sn, 0.74);             // Fahrtwind / Flyby
            }
          }

          let sL = 0, sR = 0;
          let micCut = 3400;

          if (mode === 0) {
            // 0: .46 2-Takt-Gluehzuender + Expansionsdaempfer + 2-Blatt-Prop
            micCut = 3400;
            const fFire = (68 + 152 * rpm) * dop;
            const jitter = 1 + burb * (0.045 * (1 - gas) + 0.012);
            ph0 += (fFire * jitter) / sr;
            if (ph0 >= 1) {
              ph0 -= 1;
              cyc++;
              strokeAmp = 0.84 + 0.32 * (0.5 + 0.5 * rand());
            }
            // Authentisches 4-Takten bei fettem Leerlauf (jeder zweite Takt gedaempft)
            const fourStroke = (gas < 0.22 && rpm < 0.42 && (cyc & 1)) ? 0.42 : 1.0;
            const pSig = exhPulse(ph0, 5.4 + 2.4 * gas) * strokeAmp * fourStroke;
            const portCrackle = pn * Math.exp(-ph0 * 8.0) * (0.45 + 0.55 * gas) * fourStroke;
            const muff = tickWg(wgA, pSig * 0.85 + portCrackle * 0.55, sr * 0.0030, 0.56, 0.48);

            const chest = tickSvf(fA, muff * 1.15 + pSig * 0.35).bp;
            const pipe = tickSvf(fB, muff * 0.65 + portCrackle * 0.70).bp;
            // 2-Blatt-Propeller
            ph1 += (fFire * 2.0) / sr;
            if (ph1 >= 1) ph1 -= 1;
            const propMod = 0.30 + 0.70 * Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * ph1), 1.8);
            const prop = tickSvf(fC, pf * propMod).bp * (0.14 + 0.30 * rpm + 0.14 * gas);
            const wind = tickSvf(fD, pf).bp * (0.04 + 0.18 * spd * spd);
            const lvl = 0.26 + 0.38 * gas + 0.20 * rpm;
            const mono = (chest * 1.55 + pipe * 0.62 + Math.tanh(muff * 1.1) * 0.14) * lvl + prop + wind;
            sL = mono * 1.03 + prop * 0.09;
            sR = mono * 0.97 - prop * 0.09;
          } else if (mode === 1) {
            // 1: P-51D Mustang Packard V12 Merlin + 4-Blatt-Hamilton-Prop
            micCut = 3100;
            const crank = (12 + 30 * rpm) * dop;
            ph0 += (crank * (1 + burb * 0.008)) / sr;
            if (ph0 >= 1) ph0 -= 1;

            let bankL = 0, bankR = 0;
            const sharp = 4.6 + 1.8 * gas;
            for (let c = 0; c < 6; c++) {
              let uL = ph0 - (c / 6 + merlinOff[c]);
              if (uL < 0) uL += 1; if (uL >= 1) uL -= 1;
              if (uL < 0.35) bankL += exhPulse(uL * 2.85, sharp) * merlinVar[c];

              let uR = ph0 - ((c + 0.5) / 6 + merlinOff[c + 6]);
              if (uR < 0) uR += 1; if (uR >= 1) uR -= 1;
              if (uR < 0.35) bankR += exhPulse(uR * 2.85, sharp) * merlinVar[c + 6];
            }
            const roarL = pn * (0.38 + 0.34 * gas);
            const roarR = pf * (0.38 + 0.34 * gas);
            const stubL = tickWg(wgA, bankL * 0.42 + roarL * 0.72, sr * 0.00155, 0.52, 0.55);
            const stubR = tickWg(wgB, bankR * 0.42 + roarR * 0.72, sr * 0.00170, 0.52, 0.55);

            // Zusaetzliche 1,4 ms Laufzeitdifferenz zwischen linker & rechter Auspuffbank
            dBuf[dPos] = stubR;
            const dOff = Math.min(DMAX - 2, Math.round(sr * 0.0014));
            const stubRd = dBuf[(dPos - dOff) & DM];
            dPos = (dPos + 1) & DM;

            const vSum = (stubL + stubRd) * 0.58;
            const vDiff = (stubL - stubRd) * 0.32;
            const warm = tickSvf(fA, vSum * 1.10 + (bankL + bankR) * 0.16).bp;
            const growl = tickSvf(fB, Math.tanh(vSum * (1.8 + 0.8 * load)) * 0.88 + pn * 0.22).bp;
            const exhLvl = 0.38 + 0.48 * gas + 0.24 * rpm;
            const exhL = (warm * 1.55 + growl * 1.05 + vDiff * 0.24) * exhLvl;
            const exhR = (warm * 1.55 + growl * 1.05 - vDiff * 0.24) * exhLvl;

            // Schwerer 4-Blatt-Hamilton-Standard-Propeller
            ph2 += (crank * 4.0) / sr;
            if (ph2 >= 1) ph2 -= 1;
            const propE = 0.20 + 0.80 * Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * ph2), 2.3);
            const prop = tickSvf(fC, (pn * 1.2 + brn * 1.4) * propE).bp * (0.48 + 0.72 * rpm + 0.35 * gas + 0.22 * load)
              + Math.sin(TWO_PI * ph2) * 0.045 * (0.35 + 0.65 * rpm) * (0.5 + 0.5 * gas);

            // Dezentes Mustang-Kuehler-/Gun-Port-Pfeifen erst bei hoher Fahrt
            const whGain = Math.max(0, spd - 0.52) * 0.08 * Math.min(1, spd * 0.9);
            const whistle = tickSvf(fD, pf).bp * whGain;
            const wind = tickSvf(fE, pf).bp * (0.05 + 0.24 * spd * spd);

            sL = (exhL + prop * 1.10 + whistle * 0.82 + wind) * 0.80;
            sR = (exhR + prop * 0.90 + whistle * 1.18 + wind) * 0.80;
          } else if (mode === 2) {
            // 2: Extra 330SC 70ccm Twin-Boxer + Kanisterdaempfer + 24"-Carbon-Proprip
            micCut = 3400;
            const crank = (24 + 86 * rpm) * dop;
            const jit = 1 + burb * (0.028 * (1 - gas) + 0.008);
            ph0 += (crank * jit) / sr;
            if (ph0 >= 1) {
              ph0 -= 1;
              strokeAmp = 0.82 + 0.36 * (0.5 + 0.5 * rand());
            }
            const phPrev1 = ph1;
            ph1 = (ph0 + 0.515) % 1.0;
            if (ph1 < phPrev1) strokeAmp2 = 0.82 + 0.36 * (0.5 + 0.5 * rand());

            const cA = exhPulse(ph0, 5.2 + 2.0 * gas) * strokeAmp * 1.05;
            const cB = exhPulse(ph1, 5.4 + 2.0 * gas) * strokeAmp2 * 0.96;
            const boxer = (cA + cB) * 0.62;
            const diff = (cA - cB) * 0.24;

            // Kurzes Schub-/Gasstoss-Bellen
            popTimer -= 1 / sr;
            if (gas < 0.16 && rpm > 0.45 && popTimer <= 0 && rand() > 0.985) {
              popEnv = 0.75 + 0.5 * Math.abs(rand());
              popTimer = 0.045 + 0.09 * Math.abs(rand());
            }
            popEnv *= kPop;
            const popSig = popEnv * pn * 1.4;

            const can = tickWg(wgA, boxer * 0.88 + pn * 0.65 * (0.35 + 0.65 * gas) + popSig * 0.85, sr * 0.0046, 0.60, 0.45);
            const chest = tickSvf(fA, can * 1.25 + boxer * 0.42).bp;
            const bark = tickSvf(fB, Math.tanh(can * 1.65) * 0.92 + popSig * 0.75).bp;

            // 3D-Carbon-Proprip erst unter hoher Last/Gas/Blip
            const ripAmt = clamp((gas - 0.40) * 1.9 + (load - 0.45) * 1.1 + blip * 0.7, 0, 1.35);
            const ripGate = Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * ph0 * 2.0), 4.0);
            const rip = tickSvf(fC, (pf * 0.78 + wn * 0.22) * (0.08 + 0.92 * ripGate)).bp * ripAmt * (0.30 + 0.42 * rpm);
            const wash = tickSvf(fD, pf * (0.4 + 0.6 * ripGate)).bp * (0.14 + 0.26 * rpm + 0.14 * gas);
            const wind = tickSvf(fE, pf).bp * (0.04 + 0.18 * spd * spd);
            const lvl = 0.36 + 0.48 * gas + 0.26 * rpm;
            const base = (chest * 1.65 + bark * 1.25) * lvl;
            sL = base + diff * 0.11 * lvl + rip * 1.08 + wash + wind;
            sR = base - diff * 0.11 * lvl + rip * 0.92 + wash + wind;
          } else if (mode === 3) {
            // 3: ViperJet Mikroturbine / 12-Blatt-EDF (warmer Schubstrahl-Donner, null Sirene)
            micCut = 3600;
            const r = clamp(rpm, 0, 1.3);
            const thrust = 0.18 + 0.70 * gas + 0.52 * Math.pow(Math.max(0.001, r), 1.4);
            const plumeSwirl = 0.78 + 0.22 * burb;
            const thPow = Math.pow(thrust, 1.4);

            const rumble = tickSvf(fA, (brn * 1.9 + pn * 1.0) * plumeSwirl).bp * (0.56 + 0.72 * thPow);
            const pipeIn = (pn * 0.70 + pf * 0.48) * plumeSwirl;
            const tail = tickWg(wgA, pipeIn, sr * 0.0027, 0.48, 0.46);
            const roar = tickSvf(fB, tail * 1.0 + pn * 0.45).bp * (0.34 + 0.64 * thrust);
            const intake = tickSvf(fC, (pf * 0.88 + wn * 0.12) * (0.8 + 0.2 * plumeSwirl)).bp * (0.14 + 0.26 * r + 0.15 * gas);
            const flyby = tickSvf(fD, pf * 1.1).bp * (0.05 + 0.28 * spd * spd);

            // Seidiges, luftiges Turbinen-Spool (gefilterte Luft + hauchzarter Oberton)
            const spF = (2100 + 1250 * r) * dop;
            ph0 += spF / sr; if (ph0 >= 1) ph0 -= 1;
            const spoolAir = tickSvf(fE, pf * 1.1 + wn * 0.35).bp * (0.095 * r + 0.055 * gas * r);
            const spoolHarm = Math.sin(TWO_PI * ph0) * 0.014 * r * (0.7 + 0.3 * pf);

            const jGain = 0.94;
            sL = (rumble * 1.04 + roar * 1.06 + intake * 0.88 + flyby * 1.06 + spoolAir * 0.92 + spoolHarm) * jGain;
            sR = (rumble * 0.96 + roar * 0.94 + intake * 1.12 + flyby * 0.94 + spoolAir * 1.08 - spoolHarm * 0.5) * jGain;
          } else if (mode === 4) {
            // 4: Airbus H135 (4-Blatt-Hauptrotor BVI + ummantelter Fenestron + Arrius)
            micCut = 2600;
            const bpf = (15 + 14 * rpm + 1.5 * load) * dop;
            ph0 += bpf / sr; if (ph0 >= 1) ph0 -= 1;
            const whumpEnv = bviPulse(ph0, 22, 5.0);
            const bvi1 = bviPulse(ph0, 32 + 14 * load, 6.5);
            let phEcho = ph0 + 0.14; if (phEcho >= 1) phEcho -= 1;
            const bvi2 = load > 0.45 ? bviPulse(phEcho, 28, 7.2) * (load - 0.45) * 0.85 : 0;

            const whump = tickSvf(fA, (brn * 1.8 + pn * 0.9) * (0.28 + 1.85 * whumpEnv)).bp * (0.58 + 0.65 * rpm + 0.48 * load);
            const bvi = tickSvf(fB, pn * (0.22 + 1.55 * (bvi1 + bvi2)) * 1.7).bp * (0.36 + 0.48 * rpm + 0.52 * load + 0.16 * Math.min(1, spd));

            // Authentischer ummantelter Fenestron (asymmetrische 10-Blatt-Teilung in Mantel-Wellenleiter)
            const fenBpf = (bpf * 10.0) * dop;
            ph1 += fenBpf / sr; if (ph1 >= 1) ph1 -= 1;
            const asym = 0.5 + 0.35 * Math.sin(TWO_PI * ph1) + 0.25 * Math.sin(TWO_PI * ph1 * 1.37 + 0.9) + 0.15 * Math.sin(TWO_PI * ph1 * 2.13);
            const fenExc = pf * clamp(0.25 + 0.75 * asym, 0.1, 1.4);
            const fenShroud = tickWg(wgA, fenExc, sr * 0.00185, 0.56, 0.42);
            const fen = tickSvf(fC, fenShroud * 1.15).bp * (0.16 + 0.22 * rpm + 0.14 * load);

            // Sanftes Arrius-Doppelturbinen-Abgas + Hauch Verdichteratem
            const arrius = tickSvf(fD, pf * 0.9).bp * (0.06 + 0.11 * rpm + 0.06 * gas);
            const breath = tickSvf(fE, pf).bp * (0.012 * (0.2 + 0.8 * rpm));
            const wash = tickSvf(fF, pn * (0.6 + 0.4 * whumpEnv)).bp * (0.14 + 0.20 * rpm + 0.20 * spd + 0.10 * load);

            const mBase = whump * 1.35 + bvi + wash;
            sL = mBase * 1.04 + fen * 1.20 + arrius * 0.92 + breath;
            sR = mBase * 0.96 + fen * 0.78 + arrius * 1.08 + breath;
          } else if (mode === 5) {
            // 5: 700-Klasse 2-Blatt 3D-RC-Stunt-Heli (peitschender Blattschlag, klar getrennt vom H135)
            micCut = 3600;
            const bpf = (32 + 34 * rpm + 4.0 * load) * dop;
            ph0 += bpf / sr; if (ph0 >= 1) ph0 -= 1;
            const slap = bviPulse(ph0, 48 + 22 * load, 8.5 + 2.5 * load);
            const smackBoost = 0.26 + 0.95 * Math.pow(clamp(load, 0, 1.4), 1.3);

            const thump = tickSvf(fA, (pn * 1.4 + brn * 0.7) * (0.22 + 2.0 * slap)).bp * (0.42 + 0.56 * rpm + 0.54 * load);
            const fwaap = tickSvf(fB, (pf * 0.75 + wn * 0.25) * (0.10 + 2.4 * slap)).bp * smackBoost * (0.34 + 0.58 * rpm);

            // Knackiger offener 2-Blatt-Heckrotor (4,5x Hauptrotor) durch kurzen Wellenleiter
            ph1 += (bpf * 4.5) / sr; if (ph1 >= 1) ph1 -= 1;
            const tPulse = 0.18 + 0.82 * Math.pow(1 - ph1, 3.0);
            const tailRaw = tickWg(wgB, (pf * 0.8 + wn * 0.2) * tPulse, sr * 0.0012, 0.35, 0.50);
            const tail = tickSvf(fC, tailRaw * 1.4).bp * (0.22 + 0.34 * rpm + 0.24 * load);

            // Sanftes Schraegzahn-Luftsurren (ohne rohes Sinus-Jaulen)
            const gear = tickSvf(fD, pf * (0.65 + 0.35 * Math.sin(TWO_PI * ph1 * 2.0))).bp * (0.045 + 0.075 * rpm + 0.04 * load);
            const wash = tickSvf(fE, pn * (0.65 + 0.35 * slap)).bp * (0.12 + 0.18 * rpm + 0.22 * spd + 0.10 * load);

            sL = thump + fwaap * 1.04 + tail * 1.28 + gear * 0.88 + wash;
            sR = thump + fwaap * 0.96 + tail * 0.70 + gear * 1.12 + wash;
          } else {
            // 6: 5-Zoll 6S FPV Renndrohne (4 verstimmte Motoren + PID-Jitter + dominanter Propwash)
            micCut = 3000;
            const r = clamp(rpm, 0, 1.35);
            const dL = clamp(load, 0, 1.5);
            const jAmp = 0.015 + 0.035 * dL;
            const bpf0 = (210 + 520 * r) * dop;
            ph0 += (bpf0 * (1.000 + qJit[0] * jAmp)) / sr; if (ph0 >= 1) ph0 -= 1;
            ph1 += (bpf0 * (1.028 + 0.022 * dL + qJit[1] * jAmp)) / sr; if (ph1 >= 1) ph1 -= 1;
            ph2 += (bpf0 * (0.976 - 0.018 * dL + qJit[2] * jAmp)) / sr; if (ph2 >= 1) ph2 -= 1;
            ph3 += (bpf0 * (1.049 + 0.030 * dL + qJit[3] * jAmp)) / sr; if (ph3 >= 1) ph3 -= 1;

            const mL = (qBlade(ph0) + qBlade(ph2)) * 0.50;
            const mR = (qBlade(ph1) + qBlade(ph3)) * 0.50;
            const mSum = (mL + mR) * 0.5;
            const mDiff = (mL - mR) * 0.5;

            const drv = 0.30 + 0.48 * r + 0.36 * gas + 0.20 * dL;
            // Vier versetzte Blatt-Gates zerhacken das Luftstrom-Rauschen
            const g0 = Math.pow(1 - ph0, 2.2), g1 = Math.pow(1 - ph1, 2.2);
            const g2 = Math.pow(1 - ph2, 2.2), g3 = Math.pow(1 - ph3, 2.2);
            const chop = 0.24 + 0.76 * (g0 + g1 + g2 + g3) * 0.36;
            const airSrc = pn * 0.75 + pf * 0.25;

            const frame = tickWg(wgA, mSum * 0.30 + airSrc * chop * 0.95, sr * 0.00125, 0.32, 0.58);
            const body = tickSvf(fA, frame * 0.85 + Math.tanh(mSum * 1.45) * 0.24).bp * (0.44 + 0.44 * drv);
            const propwash = tickSvf(fB, airSrc * (0.20 + 0.80 * chop)).bp * (0.50 + 0.68 * dL + 0.40 * r + 0.24 * gas);
            const lowHum = tickSvf(fC, mSum * 0.26 + (pn * 0.90 + brn * 0.45) * chop).bp * (0.46 + 0.40 * drv);
            const flyby = tickSvf(fD, pn * 1.15).bp * (0.05 + 0.26 * spd * spd);

            const qGain = 1.02;
            sL = (lowHum + body + propwash * 1.08 + mDiff * 0.16 * drv + flyby * 1.04) * qGain;
            sR = (lowHum + body + propwash * 0.92 - mDiff * 0.16 * drv + flyby * 0.96) * qGain;
          }

          // Distanzdaempfung + Mikrofon-Waerme-/Luftabsorption + DC-Blocker + weicher Begrenzer
          const atten = 1.0 / (1.0 + dist * 0.022);
          const airCut = clamp(Math.min(micCut, 14000 / (1.0 + dist * 0.035)), 900, nyq);
          const aK = 1 - Math.exp(-TWO_PI * airCut / sr);
          const gOut = env * vol * atten * 0.88;

          let xL = sL * gOut, xR = sR * gOut;
          airL += (xL - airL) * aK;
          airR += (xR - airR) * aK;

          const yL = airL - dcX0 + dcR * dcY0; dcX0 = airL; dcY0 = yL;
          const yR = airR - dcX1 + dcR * dcY1; dcX1 = airR; dcY1 = yR;

          outL[i] = Math.tanh(yL * 0.95) * 0.88;
          outR[i] = Math.tanh(yR * 0.95) * 0.88;
        }
      },
    };
  }

  var _rcSnd = { ctx: null, laden: null, bereit: false, gesperrt: false, stimmen: {} };

  function rcSoundProzessorText() {
    return rcSoundKern.toString() + '\n' + `registerProcessor('omegasim-rc', class extends AudioWorkletProcessor {
      constructor(o) {
        super();
        const p = (o && o.processorOptions) || {};
        this.K = rcSoundKern(sampleRate);
        this.K.samen(p.samen || 0x51a7c3);
        this.K.setze({ mode: p.mode || 0, active: 0 });
        this.an = true;
        this.port.onmessage = (e) => {
          const d = e.data || {};
          if (d.ende) { this.an = false; return; }
          this.K.setze(d);
        };
      }
      process(ein, aus) {
        if (!this.an) return false;
        const a = aus[0];
        if (!a || a.length < 2) return true;
        this.K.fuellen(a[0], a[1], a[0].length);
        return true;
      }
    });`;
  }

  function rcSoundLaden() {
    if (_rcSnd.gesperrt || typeof audioCtx === 'undefined' || !audioCtx || !audioCtx.audioWorklet || typeof AudioWorkletNode !== 'function') {
      return Promise.resolve(false);
    }
    if (_rcSnd.ctx === audioCtx && _rcSnd.bereit) return Promise.resolve(true);
    if (_rcSnd.ctx === audioCtx && _rcSnd.laden) return _rcSnd.laden;
    const ctx = audioCtx;
    _rcSnd.ctx = ctx; _rcSnd.bereit = false; _rcSnd.stimmen = {};
    const text = rcSoundProzessorText();
    const frist = (p) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error('Zeit')), 5000))]);
    _rcSnd.laden = (async () => {
      let ok = false;
      for (const mk of [
        () => ({ u: URL.createObjectURL(new Blob([text], { type: 'text/javascript' })), blob: true }),
        () => ({ u: 'data:text/javascript;charset=utf-8,' + encodeURIComponent(text), blob: false }),
      ]) {
        if (!ok) {
          const { u, blob } = mk();
          try { await frist(ctx.audioWorklet.addModule(u)); ok = true; } catch (e) { /* naechster Weg */ }
          finally { if (blob) try { URL.revokeObjectURL(u); } catch (e) { /* egal */ } }
        }
      }
      if (!ok) { _rcSnd.gesperrt = true; _rcSnd.laden = null; return false; }
      _rcSnd.bereit = true;
      return true;
    })();
    return _rcSnd.laden;
  }

  function rcSoundStimme(key, mode, pan) {
    if (!_rcSnd.bereit || _rcSnd.ctx !== audioCtx || !audioCtx) return null;
    if (_rcSnd.stimmen[key] && _rcSnd.stimmen[key].ctx === audioCtx) {
      const ex = _rcSnd.stimmen[key];
      if (typeof pan === 'number') rcSoundPan(ex, pan);
      return ex;
    }
    try {
      const node = new AudioWorkletNode(audioCtx, 'omegasim-rc', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { mode: mode || 0, samen: Math.floor(Math.random() * 2e9) },
      });
      const gain = audioCtx.createGain();
      gain.gain.value = 1.0;
      const dest = motorAusgang();
      const panner = (typeof audioCtx.createStereoPanner === 'function') ? audioCtx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = Math.max(-1, Math.min(1, Number(pan) || 0));
        node.connect(gain).connect(panner).connect(dest);
      } else {
        node.connect(gain).connect(dest);
      }
      const st = { ctx: audioCtx, node, gain, pan: panner, mode: mode || 0, active: false };
      node.onprocessorerror = () => { _rcSnd.gesperrt = true; rcSoundAus(st); };
      _rcSnd.stimmen[key] = st;
      return st;
    } catch (e) {
      _rcSnd.gesperrt = true;
      return null;
    }
  }

  function rcSoundPan(st, pan) {
    if (!st || !st.pan || !audioCtx || st.ctx !== audioCtx) return;
    const v = Math.max(-1, Math.min(1, Number(pan) || 0));
    try { st.pan.pan.setTargetAtTime(v, audioCtx.currentTime, 0.02); } catch (e) { st.pan.pan.value = v; }
  }

  function rcSoundTakt(st, p) {
    if (!st || !st.node || st.ctx !== audioCtx) return false;
    try {
      st.active = !!(p && p.active);
      st.mode = (p && p.mode) || 0;
      st.node.port.postMessage(p);
      return true;
    } catch (e) { return false; }
  }

  function rcSoundAus(st) {
    if (!st || !st.node) return;
    try {
      st.active = false;
      st.node.port.postMessage({ active: 0, rpm: 0, gas: 0, load: 0 });
    } catch (e) { /* schon aus */ }
  }
