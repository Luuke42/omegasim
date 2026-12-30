  // =========================================================================
  // RENNMOTORRAD-PHYSIK, GEGENLENKEN & ARTIKULIERTER 9-TEILE-FAHRER (v2.1.27)
  // =========================================================================
  // Wiederverwendbare Architektur fuer alle Renn-, Cafe-Racer- & Sportmotorraeder (Ride-5-/MotoGP-Niveau).
  // Modelle:
  //   - cb400_84:     Murasama CB400 (1984) — 395 cm3 R2 360°, 45 PS, 6-Gang, 175 kg
  //   - cafe_racer:   Albion 900 Café Racer — 865 cm3 R2 270°, 76 PS, 5-Gang, 203 kg
  //   - superbike_v4: Valenti Corse V4 RR   — 998 cm3 V4 90°, 220 PS, 6-Gang, 173 kg
  // Jedes Motorrad traegt nur einen Eintrag in VF_MOTO_DATEN + auto.json "motorrad": true.

  const VF_MOTO_DATEN = {
    cb400_84: {
      name: 'Murasama CB400 (1984)',
      m: 250.5,             // kg fahrfertig (175,5 kg Motorrad + 75 kg Fahrer)
      radstand: 1.390,      // m
      cgH: 0.56,            // m Schwerpunktshoehe
      cgVorn: 0.49,         // Anteil Vorderachse
      rV: 0.3318, rH: 0.3314,
      rakeDeg: 26.0,        // Lenkkopfwinkel in Grad
      kW: 33.5,             // ~45 PS
      leerlauf: 1200,
      begrenzer: 11000,
      gaenge: [58, 92, 122, 148, 170, 188],
      sUp: 0.085, sDown: 0.105,
      cwA: 0.44,
      tuckBonus: 0.22,
      maxLeanDeg: 50.0,
      muV: 1.34, muH: 1.38,
      bremsG: 1.28,
      bremsV: 0.78,
      hatAbs: false, hatTc: false,
      rollRateMax: 2.85,
      gyroFaktor: 0.0115,
      wheelieSchwelle: 0.85,
      stoppieSchwelle: 1.05,
      forkTravel: 0.115,
      riderHangMax: 0.145,
      kneeOutMaxDeg: 38.0,
      tuckStartKmh: 72,
      tuckFullKmh: 165,
    },
    cafe_racer: {
      name: 'Albion 900 Café Racer',
      m: 278.0,             // kg fahrfertig (203 kg Café Racer + 75 kg Fahrer)
      radstand: 1.410,
      cgH: 0.55,
      cgVorn: 0.50,
      rV: 0.318, rH: 0.318,
      rakeDeg: 25.5,
      kW: 56.0,             // ~76 PS drehmomentstarker 270°-Twin
      leerlauf: 1050,
      begrenzer: 8800,
      gaenge: [74, 114, 150, 184, 214],
      sUp: 0.080, sDown: 0.100,
      cwA: 0.42,
      tuckBonus: 0.24,
      maxLeanDeg: 52.0,
      muV: 1.38, muH: 1.42,
      bremsG: 1.35,
      bremsV: 0.78,
      hatAbs: false, hatTc: false,
      rollRateMax: 2.95,
      gyroFaktor: 0.0110,
      wheelieSchwelle: 0.76,
      stoppieSchwelle: 1.02,
      forkTravel: 0.115,
      riderHangMax: 0.155,
      kneeOutMaxDeg: 40.0,
      tuckStartKmh: 82,
      tuckFullKmh: 185,
    },
    superbike_v4: {
      name: 'Valenti Corse V4 RR',
      m: 248.0,             // kg fahrfertig (173 kg Carbon-Superbike + 75 kg Fahrer)
      radstand: 1.469,
      cgH: 0.58,
      cgVorn: 0.52,
      rV: 0.310, rH: 0.320,
      rakeDeg: 24.5,
      kW: 162.0,            // ~220 PS V4-Rennmotor bis 15.800/min!
      leerlauf: 1500,
      begrenzer: 15800,
      gaenge: [122, 168, 212, 250, 282, 312],
      sUp: 0.045, sDown: 0.065,
      cwA: 0.31,
      tuckBonus: 0.28,
      maxLeanDeg: 61.0,
      muV: 1.62, muH: 1.68,
      bremsG: 1.62,
      bremsV: 0.82,
      hatAbs: true, hatTc: true,
      rollRateMax: 3.40,
      gyroFaktor: 0.0095,
      wheelieSchwelle: 0.88,
      stoppieSchwelle: 1.12,
      forkTravel: 0.120,
      riderHangMax: 0.185,
      kneeOutMaxDeg: 48.0,
      tuckStartKmh: 95,
      tuckFullKmh: 225,
    },
  };

  function vfIstMotorrad(id) {
    const a = id || (typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    return !!(a && Object.prototype.hasOwnProperty.call(VF_MOTO_DATEN, a));
  }

  function vfMotoSpec(id) {
    const a = id || (typeof vfAutoWahl === 'function' ? vfAutoWahl() : '');
    return VF_MOTO_DATEN[a] || VF_MOTO_DATEN.cb400_84;
  }

  // Motor-Drehmomentkurve hochdrehender 4-Takt-Motorradmotor
  function vfMotoMoment(rpmFrac) {
    const u = Math.max(0, Math.min(1.08, rpmFrac));
    const k = [0.46, 0.58, 0.72, 0.85, 0.94, 0.99, 1.00, 0.97, 0.88, 0.72];
    const x = u * (k.length - 1), i = Math.min(k.length - 2, Math.floor(x)), f = x - i;
    return k[i] + (k[i + 1] - k[i]) * f;
  }

  function vfMotoNeu(id) {
    const P = vfMotoSpec(id);
    return {
      id: id || 'cb400_84',
      P,
      vx: 0,                // m/s Vorwaertstempo (echte Skala)
      vy: 0,                // m/s Querschlupf (Powerslide am Kurvenausgang)
      yawRate: 0,           // rad/s Gierrate
      lean: 0,              // rad Schraeglage (+ = Rechtskurve, - = Linkskurve)
      leanRate: 0,          // rad/s Rollgeschwindigkeit
      steerHead: 0,         // rad realer Lenkkopfwinkel (zeigt echtes Gegenlenken & Stand-Lenken!)
      forkDive: 0,          // m Einfederung Telegabel vorn (0..forkTravel)
      rearSquat: 0,         // m Einfederung Schwinge hinten
      wheelie: 0,           // rad Vorderrad-Wheelie (+) / Stoppie (-)
      wheelieRate: 0,
      rearSlip: 0,          // Hinterrad-Schlupf (0..1)
      frontSlip: 0,
      leanY: 0,             // -1 = nach hinten/aufrecht (Luftbremse, mehr Heckgrip, Wheelie), +1 = nach vorn/Tuck (Aero, Anti-Wheelie, Stoppie)
      leanYCmd: 0,
      tuck: 0,              // 0 = aufrecht, 1 = voller Aero-Tuck hinter Tank/Cockpit
      hangOff: 0,           // -1..+1 weicher Fahrer-Koerperverlagerungs-Anteil (+ = rechts)
      kneeL: 0, kneeR: 0,   // 0..1 Knie-Abspreizung links / rechts (Knee-Down!)
      wheelRotF: 0, wheelRotR: 0,
      gang: 1,              // 1-basiert (1..P.gaenge.length)
      schaltT: 0,
      rpm: P.leerlauf,
      rpmFrac: 0,
      ax: 0, ay: 0,
      gasAlt: 0, bremseAlt: 0,
      gasKappe: 1, bremsMin: 0,
      scrape: 0,            // 0..1 Fussrasten-/Knieschleifer-Kontakt bei Max-Schraeglage
      merk: {},
    };
  }

  // ---- physEngine-Anbindung wie LibreCorsa (60d5): physEngine ueberschreibt Tempo/Gang/Drehzahl NICHT! ----
  const VF_MOTO_MERK = ['speedKmh', 'currentGear', 'rpm', 'rpmFrac', 'isShifting', 'shiftLeft', 'onLimiter', 'engineLoad', 'neutralRpm', 'gLong', 'gLongV', 'virtualSpeed'];
  function vfMotoMotorGilt(e) { return !!(e && e.vfMoto && VF.aktiv && vfIstMotorrad()); }
  function vfMotoMotorAus(e) { if (e && e.vfMoto) { delete e.update; delete e.triggerShift; e.vfMoto = null; } }
  function vfMotoMotorAn(e, M) { if (!e) return; e.vfMoto = M; e.update = vfMotoMotorUpdate; e.triggerShift = vfMotoMotorSchalten; }
  function vfMotoEnde() {
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.vfMoto) vfMotoMotorAus(physEngine);
    VF.moto = null;
  }
  function vfMotoMotorUpdate(ein, dt) {
    const K = Object.getPrototypeOf(this);
    if (!vfMotoMotorGilt(this)) { vfMotoMotorAus(this); return K.update.call(this, ein, dt); }
    const st = this.state, M = this.vfMoto, C = this.config, mk = M.merk;
    const ty = this.spieler === 2 ? (typeof p2Throttle === 'number' ? p2Throttle : 0) : (typeof throttleY === 'number' ? throttleY : 0);
    const g0 = typeof gasKennlinie === 'function' ? gasKennlinie(Math.max(0, ty), C.throttleGamma) : Math.max(0, ty);
    const b0 = typeof gasKennlinie === 'function' ? gasKennlinie(Math.max(0, -ty), C.brakeGamma) : Math.max(0, -ty);
    M.gasKappe = (ein && g0 > 0.02) ? Math.max(0, Math.min(1, ein.throttle / g0)) : 1;
    M.bremsMin = (ein && ein.brake > b0 + 0.02) ? ein.brake : 0;
    for (let i = 0; i < VF_MOTO_MERK.length; i++) mk[VF_MOTO_MERK[i]] = st[VF_MOTO_MERK[i]];
    const modus = st.driveMode;
    st.currentGear = Math.max(0, Math.min((C.gears ? C.gears.length : 6) - 1, (M.gang || 1) - 1));
    const aus = K.update.call(this, ein, dt);
    if (st.driveMode === modus) {
      for (let i = 0; i < VF_MOTO_MERK.length; i++) st[VF_MOTO_MERK[i]] = mk[VF_MOTO_MERK[i]];
    } else {
      st.speedKmh = mk.speedKmh;
      st.currentGear = 0;
    }
    return aus;
  }
  function vfMotoMotorSchalten(dir, quelle) {
    const K = Object.getPrototypeOf(this);
    if (!vfMotoMotorGilt(this)) { vfMotoMotorAus(this); return K.triggerShift.call(this, dir, quelle); }
    if (quelle === 'auto') return undefined;
    const M = this.vfMoto, st = this.state, P = M.P;
    if (!this.config.autoShift && st.driveMode === 'forward') {
      if (dir < 0 && M.gang <= 1) return K.triggerShift.call(this, dir, quelle);
      const next = Math.max(1, Math.min(P.gaenge.length, (M.gang || 1) + dir));
      if (next === M.gang) return undefined;
      M.gang = next;
      M.schaltT = dir > 0 ? P.sUp : P.sDown;
      st.currentGear = next - 1;
      st.isShifting = true;
      st.shiftLeft = M.schaltT;
      if (typeof this.schaltTon === 'function') this.schaltTon(dir);
      return undefined;
    }
    return K.triggerShift.call(this, dir, quelle);
  }

  // v2.1.31: Laengs-Gewichtsverlagerung des Fahrers (wie MotoGP 3 URT):
  //   +1 = nach vorn lehnen (Linker Stick hoch / Shift / E / Touch-Lenkfeld hoch)
  //   -1 = nach hinten lehnen / aufrichten (Linker Stick runter / Ctrl / Q / Touch-Lenkfeld runter)
  function vfMotoLeanYEingabe(override) {
    if (typeof override === 'number' && Number.isFinite(override)) {
      return Math.max(-1, Math.min(1, override));
    }
    let val = 0;
    const sL = (typeof VF !== 'undefined' && VF) ? VF.stickL : null;
    const padMs = (typeof VF_DREH_PAD_MS === 'number') ? VF_DREH_PAD_MS : 450;
    if (sL && performance.now() - sL.t < padMs && Number.isFinite(sL.y)) {
      val += -sL.y;   // Standard-Gamepad: axes[1] = -1 hoch (vor), +1 runter (zurueck)
    }
    if (!(typeof VF !== 'undefined' && VF && VF.p2 && VF.p2.getauscht)) {
      if (typeof VF !== 'undefined' && VF && typeof VF.touchMotoLeanY === 'number' && Number.isFinite(VF.touchMotoLeanY)) {
        val += VF.touchMotoLeanY;
      }
      if (typeof keys !== 'undefined' && keys && typeof keys.has === 'function') {
        if (keys.has('Shift') || keys.has('e')) val += 1;
        if (keys.has('Control') || keys.has('q')) val -= 1;
      }
    }
    return Math.max(-1, Math.min(1, val));
  }

  // Haupt-Teilschritt (500 Hz) fuer Rennmotorraeder: Gegenlenken, Sturzschub, Trail-Braking-Aufstellmoment,
  // MotoGP-Laengsbalance (linker Stick Y: vor/zurueck), Wheelie/Stoppie, Gabeltauchen, kombinierter Reibkreis & Powerslide.
  function vfMotoTeil(sdt, st, steerRoh, leanYOpt) {
    const id = typeof vfAutoWahl === 'function' ? vfAutoWahl() : 'cb400_84';
    if (!VF.moto || VF.moto.id !== id) VF.moto = vfMotoNeu(id);
    const M = VF.moto, P = M.P;
    const e = (typeof physEngine !== 'undefined' && physEngine) ? physEngine : null;
    if (e && VF.aktiv && (e.vfMoto !== M || e.update !== vfMotoMotorUpdate)) vfMotoMotorAn(e, M);
    const g = 9.81;

    // 1. Echte OmegaSim-Eingaben lesen (Tastatur/Touch/Gamepad ueber throttleY & Split-Pedale + Test-Fallback)
    const ty = (typeof throttleY === 'number') ? throttleY : 0;
    let gasIn = Math.max(0, ty), brIn = Math.max(0, -ty);
    if (typeof pedalRawGas === 'number' && typeof pedalRawBrake === 'number'
      && pedalRawGas > 0.01 && pedalRawBrake > 0.01 && !(VF.p2 && VF.p2.getauscht)) {
      gasIn = pedalRawGas;
      brIn = pedalRawBrake;
    }
    if (st && typeof st.throttle === 'number' && gasIn < 0.001) gasIn = Math.max(0, Math.min(1, st.throttle));
    if (st && typeof st.brake === 'number' && brIn < 0.001) brIn = Math.max(0, Math.min(1, st.brake));
    gasIn = Math.max(0, Math.min(1, gasIn * (M.gasKappe !== undefined ? M.gasKappe : 1)));
    brIn = Math.max(0, Math.min(1, Math.max(brIn, M.bremsMin || 0)));
    M.gasAlt = gasIn; M.bremseAlt = brIn;
    // Laengs-Balance des Fahrers (-1 = zurueck/aufrecht, 0 = neutral, +1 = nach vorn/Tuck)
    M.leanYCmd = vfMotoLeanYEingabe(leanYOpt);
    M.leanY += (M.leanYCmd - M.leanY) * Math.min(1, sdt * 7.5);
    const leanFwd = Math.max(0, M.leanY);
    const leanBack = Math.max(0, -M.leanY);
    // Automatik darf nie im Leerlauf haengen bleiben (wie 40-physics.js Z. 2767): bei Gas sofort 1. Gang einlegen!
    const autoShiftAn = !e || !e.config || e.config.autoShift !== false;
    if (autoShiftAn && st && st.driveMode === 'neutral' && gasIn > 0.02) {
      st.driveMode = 'forward'; st.currentGear = 0; st.neutralRpm = 0; M.gang = 1;
    }
    const rueck = !!(st && st.driveMode === 'reverse');
    const leer = !!(st && st.driveMode === 'neutral');

    // Einheitliche Welt-Skala wie LibreCorsa (60d5-librecorsa.js)
    const echt = !!(VF.frei && VF.frei.massstab > 0);
    const skala = (echt ? TACHO_SCALE : REAL_SCALE) / 3.6;
    const jeM = (VF.tempoFaktor || 1) * 100 * TRACK_UNITS_PER_CM / 3.6 / skala;

    // Sanftes Rueckwaerts-Rangieren mit den Fuessen (max. 7 km/h)
    if (rueck && M.vx <= 0.4) {
      const vBack = -gasIn * 1.9;
      M.vx += (vBack - M.vx) * Math.min(1, sdt * 6);
      M.lean += (0 - M.lean) * Math.min(1, sdt * 8);
      M.leanRate = 0; M.wheelie = 0; M.forkDive = 0; M.hangOff *= Math.exp(-sdt * 6);
      M.steerHead += (steerRoh * 0.46 - M.steerHead) * Math.min(1, sdt * 12);
      M.yawRate = (M.vx / P.radstand) * Math.tan(M.steerHead) * 0.7;
      VF.h += M.yawRate * sdt * 180 / Math.PI;
      const rH = VF.h * Math.PI / 180;
      VF.x += Math.sin(rH) * M.vx * jeM * sdt;
      VF.y -= Math.cos(rH) * M.vx * jeM * sdt;
      M.wheelRotF = (M.wheelRotF + M.vx * sdt / P.rV) % (Math.PI * 2);
      M.wheelRotR = (M.wheelRotR + M.vx * sdt / P.rH) % (Math.PI * 2);
      vfMotoSyncApp(M, st, gasIn, brIn, skala);
      return;
    }

    // Oberflaechengriff (Asphalt / Regen / Kies / Rasen / Kerb)
    const regen = typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0;
    let muBoden = (e && e.config && e.config.gripScale) || 1.0;
    if (VF.abseits && typeof vfAbseitsGriff === 'function') muBoden *= Math.max(0.46, vfAbseitsGriff());
    if (VF.frei && VF.frei.raster && typeof vfSandGriff === 'function') muBoden *= vfSandGriff(VF.x, VF.y);
    if (regen > 0.02) muBoden *= (1 - 0.24 * regen);
    if (VF.echtKerbTiefe > 0) muBoden *= (1 - 0.06 * VF.echtKerbTiefe);
    const muEff = Math.max(0.42, muBoden);

    // 2. Lenk- & Schraeglagen-Dynamik (Ride-5-/MotoGP-Gefuehl: direkt, natuerlich, mit Gegenlenk-Impuls!)
    const v = Math.max(0, M.vx);
    const kmhEcht = v * 3.6;
    const maxLeanRad = (P.maxLeanDeg * Math.PI / 180) * Math.min(1.0, Math.sqrt(muEff * 1.04));
    const speedBlend = Math.max(0, Math.min(1, (kmhEcht - 6) / 28));
    // Bei starkem Wheelie hat das abgehobene Vorderrad weniger Lenkautoritaet
    const airSteer = Math.max(0.32, 1 - Math.max(0, M.wheelie - 0.08) * 2.2);
    const steerCmd = Math.max(-1, Math.min(1, steerRoh)) * airSteer;
    const standUp = -Math.sign(M.lean) * Math.min(1, Math.abs(M.lean) / 0.65) * brIn * (0.22 + 0.06 * leanFwd - 0.05 * leanBack) * speedBlend;
    const leanZiel = steerCmd * maxLeanRad * speedBlend + standUp * 0.45;

    const gyro = 1 + v * P.gyroFaktor;
    // Gewicht nach vorn belastet Vorderrad fuer leicht knackigeres Einlenken (+7 %), nach hinten ruhiger Geradeauslauf
    const agilF = 1 + 0.07 * leanFwd - 0.05 * leanBack;
    const omegaN = (6.6 / Math.sqrt(gyro)) * agilF;
    const zeta = 0.84;
    const leanErr = leanZiel - M.lean;
    const leanAcc = omegaN * omegaN * leanErr - 2 * zeta * omegaN * M.leanRate;
    M.leanRate += leanAcc * sdt;
    const maxRate = (P.rollRateMax * agilF) / Math.sqrt(0.55 + v * 0.015);
    if (M.leanRate > maxRate) M.leanRate = maxRate;
    else if (M.leanRate < -maxRate) M.leanRate = -maxRate;
    M.lean += M.leanRate * sdt;
    if (Math.abs(M.lean) > maxLeanRad * 1.04) {
      M.lean = Math.sign(M.lean) * maxLeanRad * 1.04;
      M.leanRate *= 0.2;
    }
    M.scrape = Math.max(0, Math.min(1, (Math.abs(M.lean) - maxLeanRad * 0.88) / Math.max(0.05, maxLeanRad * 0.14)));

    // Echter Lenkkopfwinkel: im Stand & bei Langsamfahrt klassisches Lenken (±28°), bei Tempo Gegenlenken + Nachlauf!
    const lowSpeedSteer = steerCmd * 0.49 * (1 - speedBlend);
    const counterSteer = (-M.leanRate * 0.085 + M.lean * 0.095 - (M.vy / Math.max(4, v)) * 0.45) * speedBlend;
    const targetHead = Math.max(-0.54, Math.min(0.54, lowSpeedSteer + counterSteer));
    M.steerHead += (targetHead - M.steerHead) * Math.min(1, sdt * 24);

    // 3. Getriebe (5-/6-Gang sequentiell) & Motorleistung + aktiver Aero-Tuck (MotoGP 3 URT)
    // Neutral: natuerliches sportliches Ducken bei hohem Tempo (bis 0,55); Stick nach vorn: voller Aero-Tuck (1,0); Stick zurueck: aufrecht (0,0)
    const autoTuck = Math.max(0, Math.min(1, (kmhEcht - P.tuckStartKmh) / Math.max(10, P.tuckFullKmh - P.tuckStartKmh)))
      * Math.max(0.15, 1 - brIn * 0.92);
    const tuckBasis = autoTuck * 0.55 * (1 - leanBack);
    const tuckZiel = Math.max(0, Math.min(1, tuckBasis + leanFwd * (1 - tuckBasis)));
    M.tuck += (tuckZiel - M.tuck) * Math.min(1, sdt * 8.0);

    if (M.schaltT > 0) M.schaltT = Math.max(0, M.schaltT - sdt);
    const gMaxV = (P.gaenge[M.gang - 1] || 180) / 3.6;
    const radRpm = P.leerlauf + (P.begrenzer - P.leerlauf) * Math.max(0, v / Math.max(5, gMaxV));
    const manuell = (e && e.config && e.config.autoShift === false) || (typeof gearMode !== 'undefined' && gearMode === 'manual');
    if (!manuell && !leer && M.schaltT <= 0) {
      if (M.gang < P.gaenge.length && radRpm > P.begrenzer * 0.94 && gasIn > 0.25) {
        M.gang++; M.schaltT = P.sUp;
        if (e && typeof e.schaltTon === 'function') e.schaltTon(1);
      } else if (M.gang > 1) {
        const gUntenV = P.gaenge[M.gang - 2] / 3.6;
        const rpmUnten = P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(5, gUntenV));
        if (rpmUnten < P.begrenzer * (brIn > 0.2 ? 0.80 : 0.66)) {
          M.gang--; M.schaltT = P.sDown;
          if (e && typeof e.schaltTon === 'function') e.schaltTon(-1);
        }
      }
    }
    const gNowV = (P.gaenge[M.gang - 1] || 180) / 3.6;
    // Beim Anfahren rutscht die Kupplung sauber ein (Drehzahl steigt sofort mit Gas auf Anfahrdrehzahl!)
    const kupplRpm = (v < 8.0 && gasIn > 0.05 && !leer) ? (P.leerlauf + (P.begrenzer - P.leerlauf) * 0.26 * gasIn * (1 - v / 8.0)) : 0;
    const rpmZiel = leer
      ? (P.leerlauf + (P.begrenzer - P.leerlauf) * gasIn * 0.95)
      : Math.max(P.leerlauf, kupplRpm, Math.min(P.begrenzer * 1.02,
          P.leerlauf + (P.begrenzer - P.leerlauf) * (v / Math.max(4, gNowV)) + (M.rearSlip * 1800) + (M.schaltT > 0 ? -450 : 0)));
    M.rpm += (rpmZiel - M.rpm) * Math.min(1, sdt * 26);
    M.rpmFrac = Math.max(0, Math.min(1, (M.rpm - P.leerlauf) / Math.max(500, P.begrenzer - P.leerlauf)));

    // 4. Kombinierter Reibkreis, Antriebskraft, Bremskraft & Powerslide (abhaengig von Laengs-Lehnung!)
    const absLean = Math.abs(M.lean);
    const cosL = Math.cos(absLean);
    const ayCamber = g * Math.tan(Math.max(-1.08, Math.min(1.08, M.lean)));
    const muMaxQuer = P.muH * muEff * g;
    const ayEff = Math.max(-muMaxQuer, Math.min(muMaxQuer, ayCamber));
    const querAuslast = Math.min(0.96, Math.abs(ayEff) / Math.max(1, muMaxQuer));
    const laengsReserve = Math.sqrt(Math.max(0.14, 1 - querAuslast * querAuslast * 0.78));

    const cut = (M.schaltT > 0 || leer) ? (leer ? 0 : 0.12) : 1.0;
    const moment = vfMotoMoment(M.rpmFrac);
    const pWatt = P.kW * 1000 * moment * (0.42 + 0.58 * Math.min(1, M.rpmFrac * 1.45 + 0.22));
    // Starker Wheelie nimmt Vortrieb weg (MotoGP 3: nach vorn lehnen haelt Vorderrad unten & beschleunigt sauberer!)
    const wheelieDriveF = 1 - Math.max(0, M.wheelie - 0.14) * 0.85;
    const fAntriebRoh = gasIn * cut * Math.max(0.45, wheelieDriveF) * Math.min(P.m * g * 1.18, pWatt / Math.max(4.0, v));
    // Nach hinten lehnen bringt +14 % Hinterrad-Traktion (Anfahren / Kurvenausgang), nach vorn -8 % statische Hecklast
    const traktLean = 1 + 0.14 * leanBack - 0.08 * leanFwd;
    const fTraktMax = P.m * g * P.muH * muEff * traktLean * (0.60 + 0.16 * (1 - cosL)) * laengsReserve;
    const hilfen = (typeof vfLcEffektivStufen === 'function') ? vfLcEffektivStufen(id) : { tc: P.hatTc ? 4 : 0, abs: P.hatAbs ? 4 : 0 };
    const tcAktiv = hilfen.tc > 0 ? (0.45 + 0.08 * hilfen.tc) : 0;
    let fAntrieb = fAntriebRoh;
    let slipZiel = 0;
    if (fAntrieb > fTraktMax) {
      const ueber = (fAntrieb - fTraktMax) / Math.max(100, fTraktMax);
      if (tcAktiv > 0) {
        fAntrieb = fTraktMax * (1 + ueber * (1 - tcAktiv) * 0.25);
        slipZiel = ueber * (1 - tcAktiv) * 0.35;
      } else {
        fAntrieb = fTraktMax * (1.0 - Math.min(0.16, ueber * 0.12));
        slipZiel = Math.min(0.85, ueber * 0.75);
      }
    }
    M.rearSlip += (slipZiel - M.rearSlip) * Math.min(1, sdt * 14);

    // Bremsen je nach Lehnung (MotoGP 3 URT):
    //   Nach hinten lehnen: +12 % nutzbare Bremskraft + Luftbremse, Hinterrad bleibt satt am Boden!
    //   Nach vorn lehnen:   Front wird ueberlastet, Hinterrad entlastet/steigt -> -12 % Bremskraft & frueherer Front-Schlupf!
    const brProg = hilfen.abs > 0 ? brIn : (brIn < 0.75 ? brIn * 0.90 : 0.675 + (brIn - 0.75) * 1.30);
    const stoppieBremsAbzug = Math.max(0, -M.wheelie) * 0.45;
    const bremsLean = Math.max(0.72, 1 + 0.12 * leanBack - 0.12 * leanFwd - stoppieBremsAbzug);
    const fBremsMax = P.m * g * P.bremsG * bremsLean * muEff * Math.max(0.42, laengsReserve * 1.08);
    const fBrems = Math.min(fBremsMax, brProg * P.m * g * P.bremsG * bremsLean * 1.05) * (v > 0.12 ? 1 : 0);
    const frontSlipF = Math.max(0.55, 1 + 0.35 * leanFwd - 0.35 * leanBack);
    M.frontSlip = (brIn > 0.74 && absLean > 0.50 && hilfen.abs <= 0) ? Math.min(0.6, (brIn - 0.74) * absLean * 1.4 * frontSlipF) : 0;

    // Aero-Tuck (-tuckBonus) vs. Aufrecht-Luftbremse (+65 % cwA beim Zuruecklehnen: reale MotoGP-Stirnflaeche ~2x!)
    const cwEff = P.cwA * (1 - P.tuckBonus * M.tuck + 0.65 * leanBack);
    const fLuft = 0.5 * 1.225 * cwEff * v * v;
    const fRoll = P.m * g * (0.015 + (VF.abseits ? 0.045 : 0)) * (v > 0.04 ? 1 : 0);
    const fSchlepp = (1 - gasIn) * (v > 1.2 ? (45 + 115 * M.rpmFrac) : 0);

    const ax = (fAntrieb - fBrems - fLuft - fRoll - fSchlepp) / P.m;
    M.ax = ax;
    M.vx = Math.max(0, v + ax * sdt);
    if (M.vx < 0.08 && gasIn < 0.02 && brIn > 0.1) M.vx = 0;

    // 5. Kurvenfahrt (echte Motorrad-Kinematik R = v^2 / ay + sanfter Powerslide am Heck!)
    let yawZiel = 0;
    if (M.vx > 0.4) {
      const yawLow = (M.vx / P.radstand) * Math.tan(M.steerHead) * (1 - speedBlend);
      const yawHigh = (ayEff / Math.max(3.5, M.vx)) * speedBlend;
      yawZiel = yawLow + yawHigh;
    }
    const slideZiel = Math.sign(M.lean) * M.rearSlip * Math.min(1, absLean / 0.55) * Math.min(3.8, M.vx * 0.16);
    M.vy += (slideZiel - M.vy) * Math.min(1, sdt * 8.5);
    M.yawRate += (yawZiel - M.yawRate) * Math.min(1, sdt * 16);
    M.ay = M.vx * M.yawRate;

    // Welt-Position & Kurs in OmegaSim-Bahnkoordinaten fortschreiben (identisch zu vfLpTeil!)
    VF.h += M.yawRate * sdt * 180 / Math.PI;
    const rH = VF.h * Math.PI / 180, sH = Math.sin(rH), cH = Math.cos(rH);
    VF.x += (sH * M.vx + cH * M.vy) * jeM * sdt;
    VF.y += (sH * M.vy - cH * M.vx) * jeM * sdt;

    // 6. Telegabel-Eintauchen, Schwingen-Squat, Wheelie & Stoppie (MotoGP 3 URT-Balance)!
    const axG = ax / g;
    const diveLean = 1 + 0.18 * leanFwd - 0.15 * leanBack;
    const diveZiel = Math.max(0, Math.min(P.forkTravel, (-axG / 1.25) * P.forkTravel * 0.92 * diveLean));
    M.forkDive += (diveZiel - M.forkDive) * Math.min(1, sdt * 16);
    const squatLean = 1 + 0.16 * leanBack - 0.12 * leanFwd;
    const squatZiel = Math.max(0, Math.min(0.068, (axG / 1.10) * 0.055 * squatLean));
    M.rearSquat += (squatZiel - M.rearSquat) * Math.min(1, sdt * 14);

    // Wheelie: nach vorn lehnen unterdrueckt Wheelies deutlich (+0.48 g); nach hinten lehnen erleichtert sie (-0.38 g).
    // Stoppie (BESTELLT v2.1.31): Hinterrad hebt beim Bremsen AUSNAHMSLOS NUR ab, wenn sich der Fahrer mit dem linken Stick
    // aktiv nach vorn lehnt (leanFwd > 0.22)! Bei neutralem oder zurueckgelehntem Fahrer bleibt das Hinterrad immer am Boden.
    const wheelieSchwelle = Math.max(0.32, P.wheelieSchwelle + leanFwd * 0.48 - leanBack * 0.38);
    const stoppieSchwelle = Math.max(0.55, P.stoppieSchwelle - leanFwd * 0.42);
    let pitchZiel = 0;
    if (axG > wheelieSchwelle && absLean < 0.28 && M.gang <= (leanBack > 0.35 ? 3 : 2)) {
      pitchZiel = Math.min(0.38, (axG - wheelieSchwelle) * (0.46 + leanBack * 0.24));
    } else if (leanFwd > 0.22 && brIn > 0.35 && -axG > stoppieSchwelle && absLean < 0.22 && M.vx > 4.0) {
      const stoppieF = Math.min(1, (leanFwd - 0.22) / 0.78);
      pitchZiel = -Math.min(0.24, (-axG - stoppieSchwelle) * 0.32 * stoppieF);
    }
    const pAcc = 44 * (pitchZiel - M.wheelie) - 11 * M.wheelieRate;
    M.wheelieRate += pAcc * sdt;
    M.wheelie = Math.max(-0.26, Math.min(0.42, M.wheelie + M.wheelieRate * sdt));
    if (pitchZiel >= 0 && M.wheelie < 0 && leanFwd <= 0.22 && Math.abs(M.wheelie) < 0.004) {
      M.wheelie = 0;
      if (M.wheelieRate < 0) M.wheelieRate = 0;
    }

    // 7. Realistische Fahrer-Koerperverlagerung (Hanging-Off + Knee-Down!)
    const hangZiel = Math.max(-1, Math.min(1, (M.lean / Math.max(0.25, maxLeanRad * 0.85)) * 0.82 + steerCmd * 0.28 * speedBlend));
    M.hangOff += (hangZiel - M.hangOff) * Math.min(1, sdt * 7.5);
    const kLZiel = Math.max(0, Math.min(1, (-M.hangOff - 0.14) / 0.62));
    const kRZiel = Math.max(0, Math.min(1, ( M.hangOff - 0.14) / 0.62));
    M.kneeL += (kLZiel - M.kneeL) * Math.min(1, sdt * 9.5);
    M.kneeR += (kRZiel - M.kneeR) * Math.min(1, sdt * 9.5);

    // Rad-Drehung (Hinterrad dreht bei Powerslide schneller!)
    M.wheelRotF = (M.wheelRotF + M.vx * sdt / P.rV) % (Math.PI * 2);
    M.wheelRotR = (M.wheelRotR + M.vx * (1 + M.rearSlip * 0.55) * sdt / P.rH) % (Math.PI * 2);

    if (M.rearSlip > 0.22 && typeof vfRauchSchritt === 'function') {
      vfRauchSchritt(sdt, M.vx, true);
    }

    vfMotoSyncApp(M, st, gasIn, brIn, skala);
  }

  function vfMotoSyncApp(M, st, gasIn, brIn, skala) {
    const P = M.P;
    VF.ax = M.ax;
    VF.ay = M.ay;
    VF.lenkWinkel = M.steerHead;
    VF.raddreh = M.wheelRotR;
    VF.pitch = M.wheelie - M.forkDive * 0.35;
    if (!VF.feder) VF.feder = { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 };
    VF.feder.z = M.rearSquat * 0.4 + M.forkDive * 0.4;
    VF.feder.th = M.forkDive * 0.55 - M.rearSquat * 0.45 - M.wheelie;
    VF.feder.ph = M.lean;
    if (st) {
      const sk = skala || (((VF.frei && VF.frei.massstab > 0) ? TACHO_SCALE : REAL_SCALE) / 3.6);
      const steht = Math.abs(M.vx) < 0.05 && gasIn < 0.02;
      st.speedKmh = steht ? 0 : (M.vx / Math.max(1e-6, sk));
      st.currentGear = Math.max(0, (M.gang || 1) - 1);
      st.gear = M.gang;
      st.rpm = M.rpm;
      st.rpmFrac = M.rpmFrac;
      if (st.driveMode === 'neutral') st.neutralRpm = M.rpmFrac;
      st.engineLoad = M.schaltT > 0 ? 0.05 : Math.max(0, Math.min(1, gasIn));
      st.isShifting = M.schaltT > 0;
      st.shiftLeft = M.schaltT;
      st.onLimiter = M.rpm >= P.begrenzer * 0.995;
      const topKmh = (typeof physEngine !== 'undefined' && physEngine && physEngine.config && physEngine.config.topSpeedKmh) || 4;
      st.virtualSpeed = Math.abs(st.speedKmh) / Math.max(0.5, topKmh);
      st.gLong = st.gLongV = Math.max(-2, Math.min(2, M.ax / 9.81));
      st.gLat = Math.max(-2.5, Math.min(2.5, M.ay / 9.81));
      st.rearSlip = M.rearSlip;
    }
    if (typeof physEngine !== 'undefined' && physEngine && physEngine.outputs) {
      if (!physEngine.outputs.lights) physEngine.outputs.lights = {};
      physEngine.outputs.lights.brake = brIn > 0.08;
    }
  }

  // ---- Exakte 3D-2-Knochen-Arm-IK: Haende bleiben zu 100 % am drehenden Lenkergriff! ----
  function vfMotoPt(m, p) {
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
  }
  function vfMotoDir(m, d) {
    return [
      m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
      m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
      m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
    ];
  }
  function vfMotoNorm(v, fb) {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : (fb || [0, 1, 0]);
  }
  function vfMotoCross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function vfMotoBasis(dir, pole) {
    const y = vfMotoNorm(dir, [0, 0, 1]);
    const dp = pole[0] * y[0] + pole[1] * y[1] + pole[2] * y[2];
    const z = vfMotoNorm([pole[0] - y[0] * dp, pole[1] - y[1] * dp, pole[2] - y[2] * dp], [0, -1, 0]);
    const x = vfMotoCross(y, z);
    return [x, y, z];
  }
  function vfMotoSegMat(p0, b0, p1, b1) {
    const x0 = b0[0], y0 = b0[1], z0 = b0[2], x1 = b1[0], y1 = b1[1], z1 = b1[2];
    const r00 = x1[0] * x0[0] + y1[0] * y0[0] + z1[0] * z0[0];
    const r10 = x1[1] * x0[0] + y1[1] * y0[0] + z1[1] * z0[0];
    const r20 = x1[2] * x0[0] + y1[2] * y0[0] + z1[2] * z0[0];
    const r01 = x1[0] * x0[1] + y1[0] * y0[1] + z1[0] * z0[1];
    const r11 = x1[1] * x0[1] + y1[1] * y0[1] + z1[1] * z0[1];
    const r21 = x1[2] * x0[1] + y1[2] * y0[1] + z1[2] * z0[1];
    const r02 = x1[0] * x0[2] + y1[0] * y0[2] + z1[0] * z0[2];
    const r12 = x1[1] * x0[2] + y1[1] * y0[2] + z1[1] * z0[2];
    const r22 = x1[2] * x0[2] + y1[2] * y0[2] + z1[2] * z0[2];
    const tx = p1[0] - (r00 * p0[0] + r01 * p0[1] + r02 * p0[2]);
    const ty = p1[1] - (r10 * p0[0] + r11 * p0[1] + r12 * p0[2]);
    const tz = p1[2] - (r20 * p0[0] + r21 * p0[1] + r22 * p0[2]);
    return new Float32Array([r00, r10, r20, 0, r01, r11, r21, 0, r02, r12, r22, 0, tx, ty, tz, 1]);
  }
  function vfMotoArmIK(bikeW, torsoLoc, forkLoc, S0, E0, W0) {
    const u0 = [E0[0] - S0[0], E0[1] - S0[1], E0[2] - S0[2]];
    const v0 = [W0[0] - E0[0], W0[1] - E0[1], W0[2] - E0[2]];
    const l1 = Math.hypot(u0[0], u0[1], u0[2]);
    const l2 = Math.hypot(v0[0], v0[1], v0[2]);
    if (l1 < 0.05 || l2 < 0.05) return null;
    const d0Vec = [W0[0] - S0[0], W0[1] - S0[1], W0[2] - S0[2]];
    const d0Hat = vfMotoNorm(d0Vec, [0, 0, 1]);
    const uDotD0 = u0[0] * d0Hat[0] + u0[1] * d0Hat[1] + u0[2] * d0Hat[2];
    const pole0 = vfMotoNorm([u0[0] - d0Hat[0] * uDotD0, u0[1] - d0Hat[1] * uDotD0, u0[2] - d0Hat[2] * uDotD0], [S0[0] >= 0 ? 0.65 : -0.65, -0.74, -0.15]);

    const S1 = vfMotoPt(torsoLoc, S0);
    const W1 = vfMotoPt(forkLoc, W0);
    const dVec = [W1[0] - S1[0], W1[1] - S1[1], W1[2] - S1[2]];
    const dRaw = Math.hypot(dVec[0], dVec[1], dVec[2]);
    const dHat = dRaw > 1e-5 ? [dVec[0] / dRaw, dVec[1] / dRaw, dVec[2] / dRaw] : d0Hat;
    const d = Math.max(Math.abs(l1 - l2) + 0.012, Math.min((l1 + l2) * 0.996, dRaw));

    const poleRot = vfMotoDir(torsoLoc, pole0);
    const prDot = poleRot[0] * dHat[0] + poleRot[1] * dHat[1] + poleRot[2] * dHat[2];
    const pPerp = vfMotoNorm([poleRot[0] - dHat[0] * prDot, poleRot[1] - dHat[1] * prDot, poleRot[2] - dHat[2] * prDot], pole0);

    const a = (l1 * l1 + d * d - l2 * l2) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const E1 = [S1[0] + dHat[0] * a + pPerp[0] * h, S1[1] + dHat[1] * a + pPerp[1] * h, S1[2] + dHat[2] * a + pPerp[2] * h];

    const u1 = [E1[0] - S1[0], E1[1] - S1[1], E1[2] - S1[2]];
    const v1 = [W1[0] - E1[0], W1[1] - E1[1], W1[2] - E1[2]];

    const upperLoc = vfMotoSegMat(S0, vfMotoBasis(u0, pole0), S1, vfMotoBasis(u1, pPerp));
    const foreLoc  = vfMotoSegMat(E0, vfMotoBasis(v0, pole0), E1, vfMotoBasis(v1, pPerp));
    return {
      upperW: vfMal(bikeW, upperLoc),
      foreW:  vfMal(bikeW, foreLoc),
    };
  }

  // ---- Pro Bild: 3D-Matrizen fuer Motorrad-Schraeglage, Gabel-Gegenlenken, Raeder, Hanging-Off & 2-Bone-Arm-IK ----
  // OmegaSim-Achsen (+X links, +Y oben, +Z vorn):
  //   vfRz(a): +X -> (+X cos a, +X sin a) => a > 0 hebt links (+X), kippt Motorrad nach RECHTS (+lean)!
  //   vfRx(a): +Z -> (+Z cos a, -Z sin a) => a < 0 hebt Nase (Wheelie!), a > 0 taucht Nase (Bremsen!)
  //   vfRy(a): +Z -> (+Z sin a, +Z cos a) => a > 0 dreht Nase nach LINKS (+X); a < 0 nach RECHTS (-X)!
  function vfMotoBild() {
    const M = VF.moto, mod = VF.modell;
    if (!M || !mod || !mod.meta || !mod.meta.motorrad || !mod.meta.moto) return;
    const rig = mod.meta.moto;
    const P = M.P;
    const s = VF_EINHEITEN_JE_M;
    const lage = vfMal(vfLage(VF.x, VF.y, VF.h), vfS(s, s, s));

    // 1. Motorrad-Gesamtlage: kippt exakt um den Reifen-Aufstandspunkt (y = 0)
    const contactShiftX = -Math.sin(M.lean) * 0.048;
    const pitchRad = (M.forkDive * 0.42 - M.rearSquat * 0.35) - M.wheelie;
    const zPivot = M.wheelie > 0.01 ? rig.rearAxle[2] : (M.wheelie < -0.01 ? rig.frontAxle[2] : 0.0);
    const bikeW = vfKette(
      lage,
      vfT(contactShiftX, 0, zPivot),
      vfRz(M.lean),
      vfRx(pitchRad),
      vfT(-contactShiftX, -(M.forkDive * 0.25 + M.rearSquat * 0.25), -zPivot)
    );
    mod.motoW = bikeW;

    // 2. Lenkbare Telegabel um echte Lenkkopfachse (bike-local + world!)
    const sh = rig.steerHead, rake = (rig.rakeDeg || 26) * Math.PI / 180;
    const forkLoc = vfKette(
      vfT(sh[0], sh[1], sh[2]),
      vfRx(-rake),
      vfRy(-M.steerHead),   // +steerHead = rechts -> -vfRy
      vfRx(rake),
      vfT(-sh[0], -sh[1], -sh[2])
    );
    const forkSteer = vfMal(bikeW, forkLoc);

    // 3. Vorder- & Hinterrad
    const fa = rig.frontAxle, ra = rig.rearAxle;
    const diveDy = M.forkDive * Math.cos(rake), diveDz = -M.forkDive * Math.sin(rake);
    const wheelFW = vfKette(
      forkSteer,
      vfT(fa[0], fa[1] + diveDy, fa[2] + diveDz),
      vfRx(M.wheelRotF),
      vfT(-fa[0], -fa[1], -fa[2])
    );
    const wheelRW = vfKette(
      bikeW,
      vfT(ra[0], ra[1] + M.rearSquat * 0.65, ra[2]),
      vfRx(M.wheelRotR),
      vfT(-ra[0], -ra[1], -ra[2])
    );

    // 4. Artikulierter 9-Teile-3D-Fahrer: Hanging-Off, Aero-Tuck, Horizont-Helm, Knee-Down & 2-Bone-Arm-IK!
    const hShiftX = -M.hangOff * P.riderHangMax;
    const hShiftY = -Math.abs(M.hangOff) * 0.035;
    const pelvP = rig.pelvisPivot, torP = rig.torsoPivot, neckP = rig.neckPivot;
    const hipL = rig.hipL, hipR = rig.hipR;

    const pelvShiftZ = (M.leanY || 0) * 0.036;
    const pelvisW = vfKette(
      bikeW,
      vfT(pelvP[0] + hShiftX, pelvP[1] + hShiftY, pelvP[2] + pelvShiftZ),
      vfRz(M.hangOff * 0.16),
      vfT(-pelvP[0], -pelvP[1], -pelvP[2])
    );

    const leanBackVis = Math.max(0, -(M.leanY || 0));
    const tuckPitch = M.tuck * 0.40 - leanBackVis * 0.24 - Math.max(0, -M.ax / 9.81) * 0.06 * (1 - Math.max(0, M.leanY || 0));
    const torsoShiftY = hShiftY - M.tuck * 0.052 + leanBackVis * 0.036;
    const torsoShiftZ = M.tuck * 0.042 - leanBackVis * 0.052;
    const torsoLoc = vfKette(
      vfT(torP[0] + hShiftX * 1.12, torP[1] + torsoShiftY, torP[2] + torsoShiftZ),
      vfRz(M.hangOff * 0.30),
      vfRx(tuckPitch),
      vfT(-torP[0], -torP[1], -torP[2])
    );
    const torsoW = vfMal(bikeW, torsoLoc);

    const totalTorsoRoll = M.lean + M.hangOff * 0.30;
    const headCounterRoll = -totalTorsoRoll * 0.56;
    const apexYaw = -M.hangOff * 0.24;
    const headPitchUp = -tuckPitch * 0.72;
    const headW = vfKette(
      torsoW,
      vfT(neckP[0], neckP[1], neckP[2]),
      vfRy(apexYaw),
      vfRz(headCounterRoll),
      vfRx(headPitchUp),
      vfT(-neckP[0], -neckP[1], -neckP[2])
    );

    const kMax = (P.kneeOutMaxDeg || 38) * Math.PI / 180;
    const legLW = vfKette(
      bikeW,
      vfT(hipL[0] + hShiftX * 0.85, hipL[1] + hShiftY, hipL[2]),
      vfRy(M.kneeL * kMax * 0.55),
      vfRz(-M.kneeL * kMax * 0.78),
      vfT(-hipL[0], -hipL[1], -hipL[2])
    );
    const legRW = vfKette(
      bikeW,
      vfT(hipR[0] + hShiftX * 0.85, hipR[1] + hShiftY, hipR[2]),
      vfRy(-M.kneeR * kMax * 0.55),
      vfRz(M.kneeR * kMax * 0.78),
      vfT(-hipR[0], -hipR[1], -hipR[2])
    );

    // 5. Exakte 2-Knochen-Arm-IK fuer linke & rechte Ober-/Unterarme + Haende (folgen Lenker & Hang-Off exakt!)
    const armL = (rig.shoulderL && rig.elbowL && rig.wristL)
      ? vfMotoArmIK(bikeW, torsoLoc, forkLoc, rig.shoulderL, rig.elbowL, rig.wristL) : null;
    const armR = (rig.shoulderR && rig.elbowR && rig.wristR)
      ? vfMotoArmIK(bikeW, torsoLoc, forkLoc, rig.shoulderR, rig.elbowR, rig.wristR) : null;

    // Alle animierten Teile in M.animW (auf voll + LOD!) eintragen
    const setMap = (sub) => {
      if (!sub || !sub.aufbauTeile) return;
      const map = mod.animW || (mod.animW = new Map());
      const forkSet = rig.forkParts || [];
      for (const t of sub.aufbauTeile) {
        const n = t.name;
        if (forkSet.indexOf(n) >= 0) map.set(t, forkSteer);
        else if (n === rig.frontWheel) map.set(t, wheelFW);
        else if (n === rig.rearWheel) map.set(t, wheelRW);
        else if (n === rig.pelvisPart) map.set(t, pelvisW);
        else if (n === rig.torsoPart) map.set(t, torsoW);
        else if (n === rig.headPart) map.set(t, headW);
        else if (n === rig.legLPart) map.set(t, legLW);
        else if (n === rig.legRPart) map.set(t, legRW);
        else if (armL && n === rig.upperArmLPart) map.set(t, armL.upperW);
        else if (armL && n === rig.forearmLPart) map.set(t, armL.foreW);
        else if (armR && n === rig.upperArmRPart) map.set(t, armR.upperW);
        else if (armR && n === rig.forearmRPart) map.set(t, armR.foreW);
        else map.set(t, bikeW);
      }
      if (sub.glasTeile) {
        for (const t of sub.glasTeile) {
          if (forkSet.indexOf(t.name) >= 0) map.set(t, forkSteer);
          else map.set(t, bikeW);
        }
      }
    };
    mod.animW = new Map();
    setMap(mod);
    if (mod.lod) setMap(mod.lod);
  }

  // ---- Motorrad-Kameras (Helm-Kamera mit Horizont-Stabilisierung + dynamische Verfolger-Kamera) ----
  function vfMotoKamera(id, fx, fz, dt) {
    const M = VF.moto;
    if (!M) return null;
    const s = VF_EINHEITEN_JE_M;
    const lx = fz, lz = -fx;   // +X Modell (links) in Weltkoordinaten
    const rx = -fz, rz = fx;   // -X Modell (rechts) in Weltkoordinaten

    // 1. Helm- / Cockpit-Ansicht (Ride-5-/MotoGP-Gefuehl: faehrt mit Hanging-Off & Tuck mit + 44 % Horizont-Stabilisierung!)
    if (id === 'cockpit' || id === 'haube') {
      const P = M.P;
      const isHood = (id === 'haube');
      const ckEye = (!isHood && VF.modell && VF.modell.vrCockpit && VF.modell.vrCockpit.meta && Array.isArray(VF.modell.vrCockpit.meta.vr_eye))
        ? VF.modell.vrCockpit.meta.vr_eye : null;
      const eyeY = ckEye ? (ckEye[1] - 0.025) : 1.38;
      const eyeZ = ckEye ? (ckEye[2] - 0.075) : -0.02;
      const leanBackCam = Math.max(0, -(M.leanY || 0));
      const baseY = isHood ? 1.18 : (eyeY - M.tuck * 0.14 + leanBackCam * 0.08);
      const baseZ = isHood ? 0.30 : (eyeZ + M.tuck * 0.12 - leanBackCam * 0.08);
      const baseX = isHood ? 0.0 : (-M.hangOff * P.riderHangMax * 1.25);
      const cL = Math.cos(M.lean), sL = Math.sin(M.lean);
      const xLoc = baseX * cL - baseY * sL;
      const yLoc = Math.max(0.42, baseX * sL + baseY * cL);
      const zLoc = baseZ;
      const auge = [
        VF.x + (lx * xLoc + fx * zLoc) * s,
        yLoc * s,
        VF.y + (lz * xLoc + fz * zLoc) * s,
      ];
      const apexRad = M.hangOff * 0.085;
      const rB = VF.h * Math.PI / 180 + apexRad;
      const bFx = Math.sin(rB), bFz = -Math.cos(rB);
      const camRoll = M.lean * (isHood ? 0.65 : 0.56);
      const sinkt = Math.tan((isHood ? 0.085 : 0.178) - M.wheelie * 0.45 + M.forkDive * 0.45) * 30;
      const kc = {
        auge,
        ziel: [auge[0] + bFx * 30, auge[1] - sinkt, auge[2] + bFz * 30],
        oben: [rx * Math.sin(camRoll), Math.cos(camRoll), rz * Math.sin(camRoll)],
        fov: isHood ? 72 : (72 + Math.min(8, (M.vx * 3.6) / 28)),
        nah: 0.05,
      };
      VF.kam = kc.auge;
      return kc;
    }

    // 2. Verfolger-Kameras ('verfolger' / 'nah' / 'naeher')
    if (id === 'verfolger' || id === 'nah' || id === 'naeher') {
      const nah = id === 'nah', naeher = id === 'naeher';
      const hinten = (naeher ? 2.55 : nah ? 3.25 : 4.05) * s;
      const hoehe  = (naeher ? 1.38 : nah ? 1.56 : 1.76) * s;
      const zielH  = (naeher ? 1.00 : nah ? 1.06 : 1.12) * s;
      const vor    = (naeher ? 5.0 : nah ? 6.5 : 8.0) * s;
      const apexBlick = M.hangOff * 0.14;
      const rK = VF.h * Math.PI / 180 + apexBlick;
      const fxK = Math.sin(rK), fzK = -Math.cos(rK);
      const seitOff = -M.hangOff * 0.24 * s;
      const sollRel = [-fxK * hinten + lx * seitOff, hoehe, -fzK * hinten + lz * seitOff];
      const tau = naeher ? 0.06 : nah ? 0.08 : 0.12;
      const a = 1 - Math.exp(-Math.max(0, dt || 0.016) / tau);
      VF.kamRel = (VF.kam && VF.kamRel) ? VF.kamRel.map((q, i) => q + (sollRel[i] - q) * a) : sollRel;
      VF.kam = [VF.x + VF.kamRel[0], VF.kamRel[1], VF.y + VF.kamRel[2]];
      const chaseRoll = M.lean * 0.18;
      return {
        auge: VF.kam,
        ziel: [VF.x + fxK * vor, zielH, VF.y + fzK * vor],
        oben: [rx * Math.sin(chaseRoll), Math.cos(chaseRoll), rz * Math.sin(chaseRoll)],
        fov: naeher ? 62 : nah ? 58 : 56,
        nah: 0.2,
      };
    }
    return null;
  }
