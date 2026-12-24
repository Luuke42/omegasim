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

    // 1-poliger DC-Blocker (~22 Hz) + Distanz-Tiefpass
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

    // Phasen & langsame Modulationen
    let ph0 = 0, ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0, ph5 = 0;
    let lfo = 0, burb = 0, popEnv = 0, popTimer = 0;

    const kFast = 1 - Math.exp(-1 / (sr * 0.025));
    const kRpm = 1 - Math.exp(-1 / (sr * 0.055));
    const kJet = 1 - Math.exp(-1 / (sr * 0.14));
    const kDist = 1 - Math.exp(-1 / (sr * 0.04));
    const kEnvOn = 1 - Math.exp(-1 / (sr * 0.035));
    const kEnvOff = 1 - Math.exp(-1 / (sr * 0.032));
    const kBlip = Math.exp(-1 / (sr * 0.09));
    const kPop = Math.exp(-1 / (sr * 0.011));
    const kBurb = 1 - Math.exp(-TWO_PI * 6.5 / sr);

    // Glatter asymmetrischer Auspuffimpuls (scharfer Anstieg, organischer Abfall)
    const exhPulse = (u, sharp) => {
      const a = Math.sin(Math.PI * Math.min(1, u * 3.8));
      const b = Math.exp(-u * sharp);
      return (u < 0.26 ? a : 1.0) * b - 0.18;
    };
    // Weicher Blatt-/BVI-Druckimpuls (Hubschrauber & Prop-Beat)
    const bviPulse = (u, att, dec) => {
      const up = 1 - Math.exp(-u * att);
      const dn = Math.exp(-u * dec);
      return up * dn;
    };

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

          // Filterkoeffizienten nur alle 32 Samples neu rechnen (spart CPU ohne Stufen)
          if ((ctrlTick++ & 31) === 0) {
            const rn = clamp(rpm, 0, 1.3);
            if (mode === 0) {
              setSvf(fA, (220 + 185 * rn) * dop, 1.55);     // Nitro-Daempferkammer (etwas waermer)
              setSvf(fB, (920 + 720 * rn) * dop, 1.9);      // Reso-Rohr-Singen
              setSvf(fC, (440 + 480 * rn) * dop, 0.85);     // 2-Blatt-Propwash
              setSvf(fD, 850 + 1500 * clamp(spd, 0, 1.4), 0.72); // Fahrtwind
            } else if (mode === 1) {
              setSvf(fA, (135 + 78 * rn) * dop, 1.25);      // Merlin-Stub-Waerme (tiefer, breiter)
              setSvf(fB, (560 + 440 * rn) * dop, 1.45);     // V12-Metallknurren
              setSvf(fC, (98 + 102 * rn + 42 * gas) * dop, 1.05); // 4-Blatt-Prop-Tiefbass
              setSvf(fD, (1350 + 520 * clamp(spd, 0, 1.4)) * dop, 5.5); // Mustang-Kuehlerpfeifen
              setSvf(fE, 680 + 1450 * clamp(spd, 0, 1.4), 0.68); // Wind & Auspuff-Luft
            } else if (mode === 2) {
              setSvf(fA, (148 + 115 * rn) * dop, 1.45);     // 70ccm-Kanister-Brustton
              setSvf(fB, (590 + 470 * rn) * dop, 1.65);     // Boxer-Bark (praesenter)
              setSvf(fC, (1380 + 1350 * rn) * dop, 0.82);   // 3D-Carbon-Proprip
              setSvf(fD, (420 + 720 * rn) * dop, 1.0);      // Propwash
              setSvf(fE, 800 + 1250 * clamp(spd, 0, 1.4), 0.72);
            } else if (mode === 3) {
              setSvf(fA, 155 + 160 * rn + 90 * gas, 0.8);   // Tiefer Schubstrahl-Donner
              setSvf(fB, 780 + 1450 * rn + 750 * gas, 0.68);// Duese / Shear-Layer
              setSvf(fC, (1100 + 2100 * rn) * dop, 1.35);   // Einlauf-Luftstrom
              setSvf(fD, 480 + 1500 * clamp(spd, 0, 1.5), 0.72); // Flyby-Airframe-Rauschen
              setSvf(fE, 2600 + 2400 * rn, 0.9);            // Zischen bei Vollgas
            } else if (mode === 4) {
              setSvf(fA, (88 + 46 * rn + 28 * load) * dop, 1.55); // H135 4-Blatt BVI
              setSvf(fB, (390 + 210 * rn) * dop, 2.1);      // Fenestron-Mantelkanal
              setSvf(fC, (1150 + 650 * rn) * dop, 1.05);    // Fenestron-Luftrauschen
              setSvf(fD, (920 + 620 * rn) * dop, 3.2);      // Arrius-Turboshaft
              setSvf(fE, 360 + 780 * clamp(spd, 0, 1.4), 0.75); // Abwind + Fahrtwind
            } else if (mode === 5) {
              setSvf(fA, (112 + 64 * rn + 48 * load) * dop, 1.55); // 2-Blatt 3D BVI
              setSvf(fB, (580 + 380 * rn) * dop, 1.85);      // Offener Heckrotor
              setSvf(fC, (1150 + 620 * rn) * dop, 1.15);     // Schraegzahngetriebe (dezent)
              setSvf(fD, 480 + 980 * clamp(spd, 0, 1.4), 0.8); // Abwind + Fahrtwind
            } else {
              // 6: 5-Zoll 6S FPV Renndrohne (realistische 155..760 Hz 3-Blatt-BPF + fetter Propwash)
              setSvf(fA, (165 + 420 * rn + 90 * gas) * dop, 1.15);   // Kerniges 4-Motor-Blattbrummen
              setSvf(fB, (460 + 920 * rn + 220 * load) * dop, 1.25); // Polycarbonat-Prop-Raspeln
              setSvf(fC, (780 + 1350 * rn + 520 * load) * dop, 0.80);// Kräftiger Propwash / Luftwirbel
              setSvf(fD, 420 + 1450 * clamp(spd, 0, 1.5), 0.70);     // Fahrtwind / Flyby-Zischen
              setSvf(fE, (1500 + 1650 * rn) * dop, 1.05);            // Luftiges BLHeli-Surren (nie schrill)
            }
          }

          let sL = 0, sR = 0;

          if (mode === 0) {
            // 0: 2-Takt-Gluehzuender (rcflug Trainer)
            const fFire = (52 + 168 * rpm) * dop;
            const jitter = 1 + burb * (0.045 * (1 - gas) + 0.012);
            ph0 += (fFire * jitter) / sr;
            if (ph0 >= 1) ph0 -= 1;
            // Leichte 4-Takt-Aussetzer im tiefen Leerlauf
            const miss = (gas < 0.2 && rpm < 0.35 && ((Math.sin(lfo * 17.3) + burb) > 0.65)) ? 0.55 : 1.0;
            const pSig = exhPulse(ph0, 5.2 + 2.5 * gas) * miss;
            const p2 = Math.sin(TWO_PI * ph0 * 2.0 + 0.3) * 0.16;
            const ch = tickSvf(fA, pSig * (1.18 + 0.14 * (1 - gas)) + p2 * 0.6).bp;
            const pipe = tickSvf(fB, pSig * 0.7 + pn * (0.35 + 0.45 * gas) * (0.4 + 0.6 * Math.exp(-ph0 * 6))).bp;
            // 2-Blatt-Propeller
            ph1 += (fFire * 2.0) / sr;
            if (ph1 >= 1) ph1 -= 1;
            const propMod = 0.35 + 0.65 * Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * ph1), 1.6);
            const prop = tickSvf(fC, pf * propMod).bp * (0.14 + 0.28 * rpm + 0.14 * gas);
            const wind = tickSvf(fD, pf).bp * (0.04 + 0.16 * spd * spd);
            const lvl = 0.24 + 0.34 * gas + 0.20 * rpm;
            const mono = (ch * 1.35 + pipe * 0.62 + Math.tanh(pSig * 1.2) * 0.10) * lvl + prop + wind;
            sL = mono * 1.03 + prop * 0.08;
            sR = mono * 0.97 - prop * 0.08;
          } else if (mode === 1) {
            // 1: P-51D Mustang V12 Merlin Warbird
            const crank = (14 + 34 * rpm) * dop;
            const bankL = crank * 6.0;
            ph0 += (bankL * (1 + burb * 0.008)) / sr;
            if (ph0 >= 1) ph0 -= 1;
            ph1 = (ph0 + 0.5) % 1.0; // zweite 6-Zyl.-Bank 180°/6 = 60° Kurbelwelle versetzt
            const sigL = exhPulse(ph0, 4.4 + 1.8 * gas) + 0.35 * Math.sin(TWO_PI * ph0);
            const sigR = exhPulse(ph1, 4.4 + 1.8 * gas) + 0.35 * Math.sin(TWO_PI * ph1);
            // Leichte 1,3 ms Laufzeitdifferenz zwischen linker und rechter Auspuffbank
            dBuf[dPos] = sigR;
            const dOff = Math.min(DMAX - 2, Math.round(sr * 0.0013));
            const sigRd = dBuf[(dPos - dOff) & DM];
            dPos = (dPos + 1) & DM;

            const vSum = (sigL + sigRd) * 0.56;
            const vDiff = (sigL - sigRd) * 0.28;
            const warm = tickSvf(fA, vSum * 0.92).bp;
            const growl = tickSvf(fB, Math.tanh(vSum * 2.8) * 0.78 + pn * (0.18 + 0.22 * gas)).bp;
            const exhLvl = 0.36 + 0.44 * gas + 0.24 * rpm;
            const exhL = (warm * 0.88 + growl * 1.15 + vDiff * 0.28) * exhLvl;
            const exhR = (warm * 0.88 + growl * 1.15 - vDiff * 0.28) * exhLvl;

            // 4-Blatt-Propeller (charakteristisches tiefes Wummern)
            ph2 += (crank * 4.0) / sr;
            if (ph2 >= 1) ph2 -= 1;
            const propE = 0.25 + 0.75 * Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * ph2), 2.1);
            const prop = tickSvf(fC, pn * 1.65 * propE).bp * (0.38 + 0.62 * rpm + 0.30 * gas + 0.20 * load) + Math.sin(TWO_PI * ph2) * 0.065 * (0.35 + 0.65 * rpm) * (0.5 + 0.5 * gas);

            // Subtiles Mustang-Gun-Port/Kuehler-Pfeifen bei hoher Fahrt (kein schriller Sinus!)
            const whGain = Math.max(0, spd - 0.38) * 0.14 * Math.min(1, spd * 0.85);
            const whistle = tickSvf(fD, pf).bp * whGain;
            const wind = tickSvf(fE, pf).bp * (0.06 + 0.26 * spd * spd);

            sL = (exhL + prop * 1.08 + whistle * 0.85 + wind) * 0.78;
            sR = (exhR + prop * 0.92 + whistle * 1.15 + wind) * 0.78;
          } else if (mode === 2) {
            // 2: Extra 330SC 70ccm Boxer-2-Zyl. + 3D-Carbon-Proprip
            const crank = (26 + 82 * rpm) * dop;
            const jit = 1 + burb * (0.022 * (1 - gas) + 0.008);
            ph0 += (crank * jit) / sr;
            if (ph0 >= 1) ph0 -= 1;
            ph1 = (ph0 + 0.51) % 1.0; // leichte Asymmetrie zwischen linker/rechter Boxerbank
            const cA = exhPulse(ph0, 4.8 + 2.2 * gas) * 1.04;
            const cB = exhPulse(ph1, 5.1 + 2.0 * gas) * 0.96;
            const boxer = (cA + cB) * 0.62;
            const diff = (cA - cB) * 0.24;

            // Kurzes Schub-/Gasstoss-Bellen
            popTimer -= 1 / sr;
            if (gas < 0.16 && rpm > 0.45 && popTimer <= 0 && rand() > 0.985) {
              popEnv = 0.7 + 0.5 * Math.abs(rand());
              popTimer = 0.04 + 0.09 * Math.abs(rand());
            }
            popEnv *= kPop;
            const popSig = popEnv * pn * 1.4;

            const chest = tickSvf(fA, boxer * 0.95 + popSig * 0.45).bp;
            const bark = tickSvf(fB, Math.tanh(boxer * 2.2) * 0.88 + pn * 0.18 + popSig * 0.95).bp;

            // Legendärer 3D-Carbon-Proprip ab Halbgas / hoher Last
            const ripAmt = Math.max(0, gas - 0.38) * 1.85 + Math.max(0, load - 0.42) * 1.05 + blip * 0.55;
            const ripGate = Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * ph0 * 2.0), 3.1);
            const rip = tickSvf(fC, (wn * 0.60 + pf * 0.75) * (0.12 + 0.88 * ripGate)).bp * clamp(ripAmt, 0, 1.4) * (0.26 + 0.40 * rpm);
            const wash = tickSvf(fD, pf * (0.4 + 0.6 * ripGate)).bp * (0.14 + 0.26 * rpm + 0.14 * gas);
            const wind = tickSvf(fE, pf).bp * (0.05 + 0.20 * spd * spd);
            const lvl = 0.36 + 0.48 * gas + 0.26 * rpm;
            const base = (chest * 1.28 + bark * 1.32) * lvl;
            sL = base + diff * 0.08 * lvl + rip * 1.06 + wash + wind;
            sR = base - diff * 0.08 * lvl + rip * 0.94 + wash + wind;
          } else if (mode === 3) {
            // 3: ViperJet 12-Blatt-EDF / Mikroturbine (seidiger Fan + maechtiger Schubstrahl)
            const r = clamp(rpm, 0, 1.3);
            const rpmPow = Math.pow(Math.max(0.001, r), 1.45);
            const bpf = (380 + 1320 * r) * dop;
            ph0 += bpf / sr; if (ph0 >= 1) ph0 -= 1;
            ph1 += (bpf * 1.007) / sr; if (ph1 >= 1) ph1 -= 1; // dezente Luft-Schwebung
            ph2 += (bpf * 2.0) / sr; if (ph2 >= 1) ph2 -= 1;
            ph3 += (bpf * 2.62) / sr; if (ph3 >= 1) ph3 -= 1; // Verdichter-Oberton

            // Seidiger, niemals schriller Fan-Anteil (weit unter dem Schubstrahl)
            const fanGain = (0.044 + 0.068 * r + 0.025 * gas) * (0.35 + 0.65 * Math.min(1, r * 2.2));
            const fan1 = (Math.sin(TWO_PI * ph0) * 0.62 + Math.sin(TWO_PI * ph1) * 0.38) * fanGain;
            const fan2 = Math.sin(TWO_PI * ph2) * fanGain * (0.15 + 0.11 * r);
            const comp = Math.sin(TWO_PI * ph3) * fanGain * 0.065 * Math.min(1, r * 1.5);

            // Hauptmerkmal: massiver zweibandiger Duesen-Schubstrahl
            const thrust = 0.20 + 0.72 * gas + 0.55 * rpmPow;
            const rumble = tickSvf(fA, pn * 2.2).bp * (0.36 + 0.56 * thrust);
            const roar = tickSvf(fB, pn * 1.6 + wn * 0.22).bp * (0.24 + 0.60 * thrust);
            const intake = tickSvf(fC, pf * 1.1).bp * (0.08 + 0.20 * r + 0.10 * gas);
            const hiss = tickSvf(fE, wn * 0.5 + pf * 0.5).bp * (0.03 + 0.16 * gas * r);
            const flyby = tickSvf(fD, pf * 1.2).bp * (0.05 + 0.34 * spd * spd);

            sL = rumble * 1.02 + roar * 1.05 + intake * 0.92 + hiss + flyby * 1.04 + (fan1 + fan2 + comp) * 1.05;
            sR = rumble * 0.98 + roar * 0.95 + intake * 1.08 + hiss + flyby * 0.96 + (Math.sin(TWO_PI * ph1) * 0.62 + Math.sin(TWO_PI * ph0) * 0.38) * fanGain + fan2 + comp;
          } else if (mode === 4) {
            // 4: Airbus H135 (4-Blatt-Hauptrotor BVI + ummantelter Fenestron + Arrius-Turboshaft)
            const bpf = (14 + 24 * rpm + 2.4 * load) * dop;
            ph0 += bpf / sr; if (ph0 >= 1) ph0 -= 1;
            const slapShape = bviPulse(ph0, 26 + 10 * load, 4.8 + 1.5 * Math.min(1, spd));
            const subEnv = bviPulse(ph0, 18, 6.2);
            const bviAmp = (0.42 + 0.52 * rpm + 0.44 * load + 0.16 * Math.min(1, spd));
            const bvi = tickSvf(fA, pn * (0.45 + 1.55 * slapShape) * 1.9).bp * bviAmp;
            const thump = Math.sin(TWO_PI * (ph0 * 0.85)) * Math.exp(-ph0 * 7.5) * subEnv * (0.17 + 0.22 * load + 0.10 * rpm);

            // Ummantelter Fenestron: charakteristisches luftig-summendes Pfeifen statt hartem Heckrotor-Flattern
            const fenF = (310 + 185 * rpm) * dop;
            ph1 += fenF / sr; if (ph1 >= 1) ph1 -= 1;
            ph2 += (fenF * 2.0) / sr; if (ph2 >= 1) ph2 -= 1;
            ph3 += (bpf * 10.5) / sr; if (ph3 >= 1) ph3 -= 1; // asymmetrische Blattteilung im Mantel
            const fenMod = 0.72 + 0.28 * Math.sin(TWO_PI * ph3);
            const fenTone = (Math.sin(TWO_PI * ph1) * 0.65 + Math.sin(TWO_PI * ph2) * 0.24) * fenMod * (0.042 + 0.055 * rpm + 0.025 * load);
            const fenDuct = tickSvf(fB, pf * (0.55 + 0.45 * fenMod)).bp * (0.10 + 0.13 * rpm + 0.08 * load);
            const fenAir = tickSvf(fC, pf).bp * (0.06 + 0.11 * rpm + 0.07 * load);

            // Dezente Arrius-Doppelturbine
            const turbF = (880 + 620 * rpm) * dop;
            ph4 += turbF / sr; if (ph4 >= 1) ph4 -= 1;
            const turb = (Math.sin(TWO_PI * ph4) * 0.018 + tickSvf(fD, pf).bp * 0.055) * (0.2 + 0.8 * rpm);
            const wash = tickSvf(fE, pn * (0.65 + 0.35 * slapShape)).bp * (0.10 + 0.18 * rpm + 0.20 * spd + 0.12 * load);

            const mL = (bvi + thump) * 1.12 + wash;
            sL = mL + fenTone * 1.15 + fenDuct * 1.15 + fenAir * 0.88 + turb;
            sR = (bvi + thump) * 1.06 + wash + fenTone * 0.82 + fenDuct * 0.82 + fenAir * 1.12 + turb;
          } else if (mode === 5) {
            // 5: Klassischer 2-Blatt-3D-RC-Heli (aliasfrei bei 48 kHz!)
            const bpf = (22 + 34 * rpm + 3.5 * load) * dop;
            ph0 += bpf / sr; if (ph0 >= 1) ph0 -= 1;
            const slap = bviPulse(ph0, 34 + 14 * load, 5.8 + 1.8 * load);
            const fwaap = tickSvf(fA, pn * (0.28 + 2.25 * slap) * 2.1).bp * (0.44 + 0.62 * rpm + 0.62 * load);
            const thump = Math.sin(TWO_PI * ph0 * 0.9) * Math.exp(-ph0 * 8.2) * (0.14 + 0.20 * load);

            // Offener 2-Blatt-Heckrotor (4,5x Hauptrotor)
            ph1 += (bpf * 4.5) / sr; if (ph1 >= 1) ph1 -= 1;
            const tPulse = 0.28 + 0.72 * Math.pow(1 - ph1, 2.4);
            const tail = tickSvf(fB, pf * tPulse * 1.9).bp * (0.18 + 0.30 * rpm + 0.20 * load);

            // Sanftes Schraegzahngetriebe (stark entdraehnt)
            const gF = (290 + 480 * rpm + 75 * load) * dop;
            ph2 += gF / sr; if (ph2 >= 1) ph2 -= 1;
            ph3 += (gF * 2.008) / sr; if (ph3 >= 1) ph3 -= 1;
            const gear = tickSvf(fC, Math.sin(TWO_PI * ph2) * 0.14 + Math.sin(TWO_PI * ph3) * 0.07 + pf * 0.45).bp * (0.018 + 0.025 * rpm + 0.018 * load);
            const wash = tickSvf(fD, pn * (0.65 + 0.35 * slap)).bp * (0.12 + 0.20 * rpm + 0.24 * spd + 0.12 * load);

            sL = fwaap + thump + tail * 1.18 + gear * 0.92 + wash;
            sR = fwaap + thump + tail * 0.80 + gear * 1.08 + wash;
          } else {
            // 6: 5-Zoll 6S FPV Renndrohne (155..760 Hz 3-Blatt-BPF, 4 verstimmte Motoren + fetter Propwash)
            const r = clamp(rpm, 0, 1.35);
            const bpf0 = (155 + 605 * r) * dop;
            const dL = clamp(load, 0, 1.5);
            ph0 += bpf0 / sr; if (ph0 >= 1) ph0 -= 1;
            ph1 += (bpf0 * (1.022 + 0.036 * dL)) / sr; if (ph1 >= 1) ph1 -= 1;
            ph2 += (bpf0 * (0.981 - 0.026 * dL)) / sr; if (ph2 >= 1) ph2 -= 1;
            ph3 += (bpf0 * (1.041 + 0.045 * dL)) / sr; if (ph3 >= 1) ph3 -= 1;
            ph5 += (bpf0 * 2.85) / sr; if (ph5 >= 1) ph5 -= 1;

            const qPulse = (u) => (Math.pow(0.5 - 0.5 * Math.cos(TWO_PI * u), 2.3) - 0.30) * 0.78 + Math.sin(TWO_PI * u) * 0.28;
            const mL = (qPulse(ph0) + qPulse(ph2)) * 0.55;
            const mR = (qPulse(ph1) + qPulse(ph3)) * 0.55;
            const mSum = (mL + mR) * 0.5;
            const mDiff = (mL - mR) * 0.5;

            const drv = 0.24 + 0.46 * r + 0.36 * gas + 0.18 * dL;
            const chop = 0.35 + 0.65 * Math.min(1, Math.abs(mSum) * 2.2);
            const body = tickSvf(fA, mSum * 0.95 + pn * 0.55 * chop).bp * (0.48 + 0.42 * drv);
            const rasp = tickSvf(fB, Math.tanh(mSum * 1.9) * 0.55 + (pn * 0.65 + pf * 0.35) * chop * 0.95).bp * (0.30 + 0.48 * drv);
            const propwash = tickSvf(fC, (pf * 0.74 + wn * 0.26) * (0.32 + 0.68 * chop)).bp * (0.20 + 0.44 * dL + 0.28 * r + 0.16 * gas);
            const flyby = tickSvf(fD, pn * 1.25).bp * (0.06 + 0.34 * spd * spd);
            const esc = tickSvf(fE, Math.sin(TWO_PI * ph5) * 0.12 + pf * 0.45).bp * (0.04 + 0.06 * r + 0.04 * gas);

            const qGain = 0.98;
            sL = (body + rasp + mDiff * 0.16 * drv + propwash * 1.06 + flyby + esc * 1.08) * qGain;
            sR = (body + rasp - mDiff * 0.16 * drv + propwash * 0.94 + flyby + esc * 0.92) * qGain;
          }

          // Distanzdaempfung + sanfte Luftabsorption + DC-Blocker + weicher Begrenzer
          const atten = 1.0 / (1.0 + dist * 0.022);
          const airCut = clamp(14000 / (1.0 + dist * 0.035), 900, nyq);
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
      for (const mkUrl of [
        () => URL.createObjectURL(new Blob([text], { type: 'text/javascript' })),
        () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(text),
      ]) {
        if (!ok) {
          try { await frist(ctx.audioWorklet.addModule(mkUrl())); ok = true; } catch (e) { /* naechster Weg */ }
        }
      }
      if (!ok) { _rcSnd.gesperrt = true; _rcSnd.laden = null; return false; }
      _rcSnd.bereit = true;
      return true;
    })();
    return _rcSnd.laden;
  }

  function rcSoundStimme(key, mode) {
    if (!_rcSnd.bereit || _rcSnd.ctx !== audioCtx || !audioCtx) return null;
    if (_rcSnd.stimmen[key] && _rcSnd.stimmen[key].ctx === audioCtx) {
      return _rcSnd.stimmen[key];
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
      const dest = (typeof motorAusgang === 'function') ? motorAusgang() : audioCtx.destination;
      node.connect(gain).connect(dest);
      const st = { ctx: audioCtx, node, gain, mode: mode || 0, active: false };
      node.onprocessorerror = () => { _rcSnd.gesperrt = true; rcSoundAus(st); };
      _rcSnd.stimmen[key] = st;
      return st;
    } catch (e) {
      _rcSnd.gesperrt = true;
      return null;
    }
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
