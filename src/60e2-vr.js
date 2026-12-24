  // ==================================================================================================
  // VIRTUAL REALITY / WebXR (v1.9.85, WIP)
  // ==================================================================================================
  // Reiner WebGL-WebXR-Modus ("immersive-vr") fuer Meta Quest 3 (Meta Quest Browser ueber HTTPS) und
  // PCVR-Browser ohne Godot oder App-Installation:
  //   - Ziel-Bildrate 90 Hz (session.updateTargetFrameRate(90), falls unterstuetzt)
  //   - Fixed Foveated Rendering (XRWebGLLayer.fixedFoveation = 0.75) und angepasster Skalierungsfaktor
  //   - Ultra-Nachbearbeitung in VR deaktiviert (vfUltraAn() === false), damit stereo stabil fluessig laeuft
  //   - 4 VR-Kameramodi (umschaltbar per Rechtem A-Knopf): Cockpit, Motorhaube, Verfolger, 1:50-Tisch
  //   - Meta Quest Touch Plus Controller (Links: Stick Lenkung, Trigger Bremse, Grip Handbremse, X Zentrieren,
  //     Y Auto zuruecksetzen; Rechts: Trigger Gas, A Kamera wechseln, B Horizont-Sperre)
  //   - Diegetisches 3D-HUD (nur Tempo, Gang, Drehzahl, Runde/Distanz, Rallye-Pacenote und Modus-Toast)
  //   - Blender-3D-Cockpits (img/autos/<id>/cockpit.bin + vr_cockpit_atlas.webp) in der Cockpit-VR-Ansicht

  const VF_VR_MODI = ['cockpit', 'haube', 'verfolger', 'tisch'];
  const VF_VR_MODUS_NAMEN = {
    cockpit: 'Cockpit VR',
    haube: 'Motorhaube VR',
    verfolger: 'Verfolger VR',
    tisch: '1:50-Tisch VR',
  };
  let vfVrUnterstuetzt = null;
  let vfVrLaeuft = null;

  function vfVrMoeglich() { return vfVrUnterstuetzt === true; }
  function vfVrPruefen(erzwingen) {
    if (!erzwingen && vfVrUnterstuetzt !== null) return;
    vfVrUnterstuetzt = false;
    try {
      if (navigator.xr && navigator.xr.isSessionSupported) {
        navigator.xr.isSessionSupported('immersive-vr').then((ja) => {
          vfVrUnterstuetzt = !!ja;
          document.querySelectorAll('[data-vf="vr-xr"]').forEach((k) => { k.hidden = !ja; });
        }).catch(() => { vfVrUnterstuetzt = false; });
      }
    } catch (e) { vfVrUnterstuetzt = false; }
  }
  setTimeout(vfVrPruefen, 0);

  function vfVrScale() {
    try {
      if (/Quest|Oculus/i.test(navigator.userAgent || '') || navigator.maxTouchPoints > 0) return 0.85;
    } catch (e) { /* Desktop-Standard */ }
    return 1.0;
  }

  function vfVrLog(vr, text) {
    const z = ((performance.now() - vr.t0) / 1000).toFixed(1) + ' s: ' + text;
    vr.protokoll.push(z);
    if (vr.protokoll.length > 40) vr.protokoll.shift();
    try { log('VR ' + z, 'info'); } catch (e) { /* egal */ }
  }

  function vfVrMeldung(titel, text, vr) {
    const prot = vr && vr.protokoll && vr.protokoll.length ? '\n\n' + t('Protokoll:') + '\n' + vr.protokoll.slice(-12).join('\n') : '';
    if (typeof konsoleFrage === 'function') {
      konsoleFrage(titel, text + prot, [[t('Nochmal'), () => vfVrStarten()], [t('Schließen'), null]], true);
    } else {
      showHudToast(titel + ': ' + text);
    }
  }

  function vfVrKnopf(text) {
    document.querySelectorAll('.vf-vr-knopf').forEach((b) => {
      if (!b.dataset.text) b.dataset.text = b.innerHTML;
      b.innerHTML = text || b.dataset.text;
      b.disabled = !!text;
    });
  }

  function vfVrToast(vr, text, dauerMs) {
    if (!vr) return;
    vr.toastText = String(text || '');
    vr.toastBis = performance.now() + (dauerMs || 2400);
    vr.hudKey = '';
  }

  function vfVrStarten() {
    if (VF.aktiv) {
      vfVrMeldung(t('VR konnte nicht starten'), t('Eine virtuelle Fahrt läuft noch. Erst beenden, dann VR starten.'));
      return;
    }
    if (vfVrLaeuft) {
      if (!vfVrLaeuft.session && performance.now() - vfVrLaeuft.t0 > 12000) { vfVrAufraeumen(vfVrLaeuft); vfVrLaeuft = null; }
      else return;
    }
    if (!(navigator.xr && navigator.xr.requestSession)) {
      vfVrMeldung(t('VR nicht verfügbar'), t('Dieser Browser unterstützt kein WebXR-VR. Bitte auf der Meta Quest 3 im Quest Browser über HTTPS öffnen.'));
      return;
    }
    vfVrKnopf(t('VR startet …'));
    const vr = {
      session: null, cv: null, gl: null, frame: null, ref: null, layerOk: false,
      t0: performance.now(), protokoll: [], bilder: 0, fehler: null, letzteZeit: -1,
      modus: 0,
      horizontSperre: true,
      recenter: { x: 0, y: 0, z: 0, yaw: 0, bereit: false },
      letztePose: null,
      chaseH: null, chaseX: null, chaseY: null,
      tischAnker: null,
      knopfAlt: { a: false, b: false, x: false, y: false, btY: false, btView: false, btR3: false },
      hbAktiv: false,
      hadController: false,
      touchAktivAt: 0,
      toastText: '', toastBis: 0,
      hud: null, hudAt: 0, hudKey: '',
      umwAt: 0, targetFps: 0, foveation: 0,
      letzteAugen: [],
    };
    vfVrLaeuft = vr;
    vfVrLog(vr, 'VR-Sitzung angefragt (unterstuetzt: ' + vfVrUnterstuetzt + ')');
    const fehlschlag = (titel, m) => {
      if (vfVrLaeuft === vr) vfVrLaeuft = null;
      vr.beendet = true;
      vfVrKnopf('');
      vfVrLog(vr, 'Fehler: ' + m);
      try { log('VR: ' + m, 'warn'); } catch (e) { /* egal */ }
      vfVrMeldung(titel, m + '\n\n' + t('Hinweis: Auf der Meta Quest 3 im Quest Browser über HTTPS öffnen und bei Bedarf Seite neu laden.'), vr);
    };
    setTimeout(() => {
      if (!vr.session && !vr.beendet) fehlschlag(t('VR antwortet nicht'), t('Der Browser hat die VR-Sitzung nach 12 s nicht gestartet.'));
    }, 12000);
    let anfrage;
    try {
      anfrage = navigator.xr.requestSession('immersive-vr', {
        requiredFeatures: ['local'],
        optionalFeatures: ['local-floor'],
      });
    } catch (e) {
      fehlschlag(t('VR konnte nicht starten'), (e && e.message) || String(e));
      return;
    }
    anfrage.then((session) => {
      if (vr.beendet) { session.end().catch(() => {}); return; }
      vr.session = session;
      vfVrKnopf('');
      vfVrLog(vr, 'Sitzung laeuft');
      session.addEventListener('end', () => vfVrEnde(vr));
      try {
        if (session.updateTargetFrameRate && session.supportedFrameRates && session.supportedFrameRates.length) {
          const rates = Array.from(session.supportedFrameRates);
          const ziel = rates.includes(90) ? 90 : rates.filter((r) => r <= 90).sort((a, b) => b - a)[0] || rates[0];
          if (ziel) {
            vr.targetFps = ziel;
            Promise.resolve(session.updateTargetFrameRate(ziel)).catch(() => {});
            vfVrLog(vr, 'Ziel-Bildrate: ' + ziel + ' Hz');
          }
        }
      } catch (e) { /* optional */ }
      vr.cv = document.createElement('canvas');
      vr.cv.style.visibility = 'hidden';
      vr.gl = vr.cv.getContext('webgl', { antialias: true, alpha: false, xrCompatible: true });
      if (!vr.gl) { vfVrLog(vr, 'kein WebGL'); session.end().catch(() => {}); return; }
      (vr.gl.makeXRCompatible ? vr.gl.makeXRCompatible() : Promise.resolve()).then(() => {
        if (vr.beendet) return;
        const layer = new window.XRWebGLLayer(session, vr.gl, { framebufferScaleFactor: vfVrScale() });
        if ('fixedFoveation' in layer) {
          const isQuest = /Quest|Oculus/i.test(navigator.userAgent || '');
          try { layer.fixedFoveation = isQuest ? 0.80 : 0.75; vr.foveation = layer.fixedFoveation; } catch (e) { vr.foveation = 0; }
        }
        session.updateRenderState({ baseLayer: layer });
        vr.layerOk = true;
        vfVrLog(vr, 'VR-Ebene bereit (Foveation ' + vr.foveation + ')');
        session.requestAnimationFrame(vfVrBild);
        return session.requestReferenceSpace('local').then((ref) => {
          vr.ref = ref;
          vfVrLog(vr, 'Bezugsraum local');
        });
      }).catch((e) => {
        vfVrLog(vr, 'VR-Ebene: ' + (e && e.message));
        session.end().catch(() => {});
      });
      setTimeout(async () => {
        if (vr.beendet) return;
        let ok = false;
        const geladen = typeof vfArFreiVorladen === 'function' ? await vfArFreiVorladen() : true;
        if (vr.beendet) return;
        try { ok = geladen && virtuellStarten({ vr }); } catch (e) { vfVrLog(vr, 'Start der Fahrt: ' + e.message); }
        if (ok && typeof vfArStartEcht === 'function' && !vfArStartEcht(() => VF.vr === vr)) ok = false;
        if (!ok && VF.vr === vr && !VF.aktiv) VF.vr = null;
        vfVrLog(vr, ok ? 'virtuelle VR-Fahrt gestartet' : 'virtuelle VR-Fahrt startet nicht');
        if (!ok) { session.end().catch(() => {}); return; }
        vfVrToast(vr, t(VF_VR_MODUS_NAMEN[VF_VR_MODI[vr.modus]]), 3000);
      }, 0);
    }).catch((e) => {
      if (vr.beendet) return;
      fehlschlag(t('VR konnte nicht starten'), (e && e.name ? e.name + ': ' : '') + ((e && e.message) || String(e)));
    });
  }

  function vfVrEnde(vr) {
    if (!vr || vr.endeGemeldet) return;
    vr.endeGemeldet = true;
    vr.beendet = true;
    vfVrLog(vr, 'Sitzung beendet nach ' + vr.bilder + ' Bildern');
    if (VF.aktiv && VF.vr === vr) virtuellBeenden();
    else vfVrAufraeumen(vr);
    if (vfVrLaeuft === vr) vfVrLaeuft = null;
    vfVrKnopf('');
  }

  function vfVrAufraeumen(vr) {
    if (!vr) return;
    vr.vonHand = vr.vonHand || !!VF.beendenVonHand;
    if (vr.hbAktiv) {
      vr.hbAktiv = false;
      try { if (typeof vfHandbremse === 'function') vfHandbremse(false); } catch (e) { /* egal */ }
    }
    try { if (typeof releaseInput === 'function' && typeof SRC !== 'undefined' && SRC.VR) releaseInput(SRC.VR); } catch (e) { /* egal */ }
    if (VF.zielFb) VF.zielFb = null;
    if (vr.hud && vr.gl) {
      try {
        const gl = vr.gl;
        if (vr.hud.tex) gl.deleteTexture(vr.hud.tex);
        if (vr.hud.vbo) gl.deleteBuffer(vr.hud.vbo);
        if (vr.hud.prog) gl.deleteProgram(vr.hud.prog);
      } catch (e) { /* Kontext evtl. verloren */ }
      vr.hud = null;
    }
    if (vfVrLaeuft === vr && vr.beendet) vfVrLaeuft = null;
    if (vr.session && !vr.beendet) {
      vr.vonHand = true;
      vr.beendet = true;
      vr.session.end().catch(() => {});
      if (vfVrLaeuft === vr) vfVrLaeuft = null;
    }
    vfVrKnopf('');
  }

  function vfVrDeadzone(v, dz) {
    const a = Math.abs(v || 0);
    if (a < dz) return 0;
    return Math.min(1, (a - dz) / (1 - dz)) * (v < 0 ? -1 : 1);
  }

  function vfVrRecenter(vr) {
    if (!vr || !vr.letztePose) return false;
    const m = vr.letztePose;
    const f0 = -m[8], f2 = -m[10];
    vr.recenter = {
      x: m[12] || 0,
      y: m[13] || 0,
      z: m[14] || 0,
      yaw: Math.atan2(-f0, -f2),
      bereit: true,
    };
    vfVrToast(vr, t('Ansicht zentriert'));
    return true;
  }

  function vfVrModusWechseln(vr, dir) {
    if (!vr) return 0;
    vr.modus = (vr.modus + (dir || 1) + VF_VR_MODI.length) % VF_VR_MODI.length;
    vr.chaseH = null;
    vr.chaseX = null;
    vr.chaseY = null;
    vr.tischAnker = null;
    vfVrToast(vr, t(VF_VR_MODUS_NAMEN[VF_VR_MODI[vr.modus]]));
    return vr.modus;
  }

  function vfVrHorizontToggle(vr) {
    if (!vr) return false;
    vr.horizontSperre = !vr.horizontSperre;
    vfVrToast(vr, t(vr.horizontSperre ? 'Horizont-Sperre: AN' : 'Horizont-Sperre: AUS'));
    return vr.horizontSperre;
  }

  function vfVrEingabe(vr, dt) {
    void dt;
    if (!vr || !vr.session || !vr.session.inputSources) return;
    let sources;
    try { sources = Array.from(vr.session.inputSources); } catch (e) { return; }
    let steerRaw = 0, rightStickX = 0, gasRaw = 0, brakeRaw = 0, hbDown = false;
    let btnA = false, btnB = false, btnX = false, btnY = false;
    let touchAktiv = false;
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      if (!src || !src.gamepad) continue;
      const gp = src.gamepad, ax = gp.axes || [], bt = gp.buttons || [];
      const stickX = ax.length >= 3 ? (ax[2] || 0) : (ax[0] || 0);
      const trig = bt[0] ? Math.max(0, Math.min(1, bt[0].value || (bt[0].pressed ? 1 : 0))) : 0;
      const grip = !!(bt[1] && (bt[1].pressed || bt[1].value > 0.5));
      if (Math.abs(stickX) > 0.12 || trig > 0.08 || grip || (bt[4] && bt[4].pressed) || (bt[5] && bt[5].pressed)) {
        touchAktiv = true;
      }
      if (src.handedness === 'left') {
        steerRaw = vfVrDeadzone(stickX, 0.08);
        brakeRaw = vfVrDeadzone(trig, 0.05);
        hbDown = hbDown || grip;
        btnX = !!(bt[4] && bt[4].pressed);
        btnY = !!(bt[5] && bt[5].pressed);
      } else if (src.handedness === 'right') {
        rightStickX = vfVrDeadzone(stickX, 0.08);
        gasRaw = vfVrDeadzone(trig, 0.05);
        btnA = !!(bt[4] && bt[4].pressed);
        btnB = !!(bt[5] && bt[5].pressed);
      } else {
        if (Math.abs(steerRaw) < 0.01) steerRaw = vfVrDeadzone(stickX, 0.08);
        if (gasRaw < 0.01) gasRaw = vfVrDeadzone(trig, 0.05);
      }
    }
    if (Math.abs(steerRaw) < 0.01 && Math.abs(rightStickX) >= 0.01) steerRaw = rightStickX;
    if (btnA && !vr.knopfAlt.a) vfVrModusWechseln(vr, 1);
    if (btnB && !vr.knopfAlt.b) vfVrHorizontToggle(vr);
    if (btnX && !vr.knopfAlt.x) vfVrRecenter(vr);
    if (btnY && !vr.knopfAlt.y) {
      if (typeof vfZuruecksetzen === 'function') vfZuruecksetzen();
      vfVrToast(vr, t('Auto zurückgesetzt'));
    }
    vr.knopfAlt.a = btnA;
    vr.knopfAlt.b = btnB;
    vr.knopfAlt.x = btnX;
    vr.knopfAlt.y = btnY;
    // v2.0.24: Bluetooth-Gamepad (Xbox/DualSense/8BitDo auf Quest 3S Standalone) Shortcuts: View=Recenter, Y=Kamera, R3=Horizont.
    let btView = false, btY = false, btR3 = false;
    try {
      const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
      for (let pi = 0; pi < pads.length; pi++) {
        const p = pads[pi];
        if (!p || !p.connected || !p.buttons) continue;
        if (p.buttons[8] && p.buttons[8].pressed) btView = true;
        if (p.buttons[3] && p.buttons[3].pressed) btY = true;
        if (p.buttons[11] && p.buttons[11].pressed) btR3 = true;
      }
    } catch (e) { /* egal */ }
    if (btView && !vr.knopfAlt.btView) vfVrRecenter(vr);
    if (btY && !vr.knopfAlt.btY) vfVrModusWechseln(vr, 1);
    if (btR3 && !vr.knopfAlt.btR3) vfVrHorizontToggle(vr);
    vr.knopfAlt.btView = btView;
    vr.knopfAlt.btY = btY;
    vr.knopfAlt.btR3 = btR3;
    // v2.0.24: Ruhende Touch-Controller geben SRC.VR nach 2 s frei, damit ein Bluetooth-Gamepad ungestoert faehrt/fliegt.
    const jetzt = performance.now();
    if (touchAktiv) vr.touchAktivAt = jetzt;
    const nutzTouch = touchAktiv || (vr.touchAktivAt > 0 && jetzt - vr.touchAktivAt < 2000);
    if (nutzTouch) {
      vr.hadController = true;
      if (typeof SRC !== 'undefined' && SRC.VR) {
        if (typeof applySteerInput === 'function') applySteerInput(SRC.VR, steerRaw);
        const gbUeber = (typeof gasBremseRueckwaertsPruefen === 'function') ? gasBremseRueckwaertsPruefen(gasRaw, brakeRaw) : null;
        if (typeof applyThrottleInput === 'function') applyThrottleInput(SRC.VR, gbUeber !== null ? gbUeber : gasRaw - brakeRaw,
          gbUeber !== null ? undefined : gasRaw, gbUeber !== null ? undefined : brakeRaw);
      }
      if (hbDown !== vr.hbAktiv) {
        vr.hbAktiv = hbDown;
        if (typeof vfHandbremse === 'function') vfHandbremse(hbDown);
      }
    } else if (vr.hadController) {
      vr.hadController = false;
      if (typeof releaseInput === 'function' && typeof SRC !== 'undefined' && SRC.VR) releaseInput(SRC.VR);
      if (vr.hbAktiv) {
        vr.hbAktiv = false;
        if (typeof vfHandbremse === 'function') vfHandbremse(false);
      }
    }
  }

  function vfVrBild(zeit, frame) {
    const vr = vfVrLaeuft;
    if (!vr || vr.beendet) return;
    if (vr.letzteZeit === zeit) return;
    vr.letzteZeit = zeit;
    vr.bilder++;
    const fahrt = VF.aktiv && VF.vr === vr;
    if (!fahrt) vr.session.requestAnimationFrame(vfVrBild);
    vr.frame = frame;
    try {
      if (fahrt) vfBild(zeit);
      if (!fahrt || VF.laedt) vfVrMalen(frame);
    } catch (e) {
      if (!vr.fehler) { vr.fehler = e; vfVrLog(vr, 'Fehler im Bild: ' + (e && e.message ? e.message : e)); }
    } finally {
      vr.frame = null;
    }
  }

  function vfVrPunkt(m, p) {
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
  }

  function vfVrWinkelDiff(a, b) {
    let d = (b - a) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  function vfVrRigMatrix(vr, dt) {
    const modus = VF_VR_MODI[vr.modus] || 'cockpit';
    const s = VF_EINHEITEN_JE_M;
    const Hz = typeof vfHzSpieler === 'function' ? vfHzSpieler() : { z: 0, p: 0, r: 0 };
    const r = (VF.h || 0) * Math.PI / 180;
    const fx = Math.sin(r), fz = -Math.cos(r);
    const lx = -Math.cos(r), lz = -Math.sin(r);
    const M = VF.modell;
    const hb = M && M.meta && M.meta.haube;
    const d = (M && M.meta && M.meta.physik) || (M && M.d) || null;
    const pEff = ((VF.gel || VF.rallye) && VF.gelP !== undefined) ? VF.gelP : (Hz.p || 0);
    const rEff = ((VF.gel || VF.rallye) && VF.gelR !== undefined) ? VF.gelR : (Hz.r || 0);
    const hubR = typeof vfRallyeAufbauHub === 'function' ? vfRallyeAufbauHub() : 0;   // v2.0.15: Rallye, der Kopf sitzt im federnden Aufbau

    let ax = VF.x || 0, ay = Hz.z + 1.1 * s, az = VF.y || 0;
    let yaw = r, scale = s, tilt = VF_EINS, invTilt = VF_EINS;

    if (modus === 'cockpit') {
      const ckEye = (M && M.vrCockpit && typeof M.vrCockpit === 'object' && M.vrCockpit.meta && M.vrCockpit.meta.vr_eye)
        || (M && M.meta && Array.isArray(M.meta.vr_eye) && M.meta.vr_eye) || null;
      // v2.0.24: Luftfahrzeuge (6DOF Cockpit VR) - inklusive voller Roll-/Pitch-Lage bei ausgeschalteter Horizont-Sperre.
      if ((VF.flieger || VF.heliModell) && M && M.flugW) {
        const W = M.flugW;
        const ex = ckEye ? ckEye[0] : 0, ey = ckEye ? ckEye[1] : 0.85, ez = ckEye ? ckEye[2] : 0.15;
        ax = W[0] * ex + W[4] * ey + W[8] * ez + W[12];
        ay = W[1] * ex + W[5] * ey + W[9] * ez + W[13];
        az = W[2] * ex + W[6] * ey + W[10] * ez + W[14];
        yaw = Math.atan2(-W[8], -W[10]);
        if (!vr.horizontSperre) {
          const pA = Math.asin(Math.max(-1, Math.min(1, W[9] / s)));
          const rA = Math.atan2(-W[1] / s, W[5] / s);
          tilt = vfMal(vfRx(pA), vfRz(rA));
          invTilt = vfMal(vfRz(-rA), vfRx(-pA));
        }
      } else {
        const ex = ckEye ? ckEye[0] : 0.30;
        const ey = ckEye ? ckEye[1] : Math.max(0.82, ((hb && hb.hoch) || 0.96) - 0.06);
        const ez = ckEye ? ckEye[2] : (((hb && hb.vor) || 0.80) - 0.82);
        ax = VF.x + lx * ex * s + fx * ez * s;
        ay = Hz.z + ey * s + hubR;
        az = VF.y + lz * ex * s + fz * ez * s;
        if (!vr.horizontSperre && (pEff || rEff)) {
          tilt = vfMal(vfRx(pEff), vfRz(rEff));
          invTilt = vfMal(vfRz(-rEff), vfRx(-pEff));
        }
      }
    } else if (modus === 'haube') {
      const vor = hb ? hb.vor : 0.82;
      const hoch = hb ? hb.hoch : 0.96;
      const seite = (hb && typeof hb.seite === 'number') ? hb.seite : 0;
      ax = VF.x + lx * seite * s + fx * vor * s;
      ay = Hz.z + hoch * s + hubR;
      az = VF.y + lz * seite * s + fz * vor * s;
      if (!vr.horizontSperre && (pEff || rEff)) {
        tilt = vfMal(vfRx(pEff), vfRz(rEff));
        invTilt = vfMal(vfRz(-rEff), vfRx(-pEff));
      }
    } else if (modus === 'verfolger') {
      const k = 1 - Math.exp(-Math.max(0.001, dt || 0.011) * 7);
      if (vr.chaseH === null || !isFinite(vr.chaseH)) vr.chaseH = VF.h || 0;
      else vr.chaseH += vfVrWinkelDiff(vr.chaseH, VF.h || 0) * k;
      const cr = vr.chaseH * Math.PI / 180;
      const cfx = Math.sin(cr), cfz = -Math.cos(cr);
      const carH = (d && d.hoehe) || 1.3;
      const extraH = Math.max(0, carH - 1.45) * 0.65;
      const dist = 5.4 * s;
      ax = VF.x - cfx * dist;
      ay = Hz.z + (2.15 + extraH) * s;
      az = VF.y - cfz * dist;
      yaw = cr;
    } else {
      // v2.0.24: Auf dem Modellflugplatz steht der VR-Pilot real (1:1, 1,65 m Augenhoehe) an der Pilotenlinie!
      if (VF.frei && VF.frei.flugplatz && (VF.flieger || VF.heliModell)) {
        scale = VF_EINHEITEN_JE_M;
        ax = 0; ay = 1.65 * s; az = 42 * s;
        yaw = 0;
      } else if (!VF.frei && !VF.rallye && VF.pts && VF.pts.length) {
        scale = TRACK_UNITS_PER_CM * 100;
        if (!vr.tischAnker) {
          let cx = 0, cy = 0;
          for (let i = 0; i < VF.pts.length; i++) { cx += VF.pts[i].x; cy += VF.pts[i].y; }
          cx /= VF.pts.length; cy /= VF.pts.length;
          let maxR = 0;
          for (let i = 0; i < VF.pts.length; i++) {
            const distP = Math.hypot(VF.pts[i].x - cx, VF.pts[i].y - cy);
            if (distP > maxR) maxR = distP;
          }
          const standDist = Math.max(maxR + scale * 0.55, scale * 1.4);
          vr.tischAnker = { x: cx, y: 1.15 * scale, z: cy + standDist, yaw: 0 };
        }
        ax = vr.tischAnker.x;
        ay = vr.tischAnker.y;
        az = vr.tischAnker.z;
        yaw = vr.tischAnker.yaw;
      } else {
        scale = VF_EINHEITEN_JE_M * 10;
        const k = 1 - Math.exp(-Math.max(0.001, dt || 0.011) * 4);
        if (vr.chaseH === null || !isFinite(vr.chaseH)) vr.chaseH = VF.h || 0;
        else vr.chaseH += vfVrWinkelDiff(vr.chaseH, VF.h || 0) * k;
        const cr = vr.chaseH * Math.PI / 180;
        const cfx = Math.sin(cr), cfz = -Math.cos(cr);
        const zielX = VF.x - cfx * 1.8 * scale;
        const zielY = VF.y - cfz * 1.8 * scale;
        if (vr.chaseX === null || !isFinite(vr.chaseX)) { vr.chaseX = zielX; vr.chaseY = zielY; }
        else { vr.chaseX += (zielX - vr.chaseX) * k; vr.chaseY += (zielY - vr.chaseY) * k; }
        ax = vr.chaseX;
        ay = Hz.z + 1.15 * scale;
        az = vr.chaseY;
        yaw = cr;
      }
    }

    const R = vr.recenter;
    const rxOff = R && R.bereit ? R.x : 0;
    const ryOff = R && R.bereit ? R.y : 0;
    const rzOff = R && R.bereit ? R.z : 0;
    const rYaw = R && R.bereit ? R.yaw : 0;
    const xrToWorld = vfKette(
      vfT(ax, ay, az),
      vfRy(-yaw),
      tilt,
      vfS(scale, scale, scale),
      vfRy(-rYaw),
      vfT(-rxOff, -ryOff, -rzOff)
    );
    const worldToXr = vfKette(
      vfT(rxOff, ryOff, rzOff),
      vfRy(rYaw),
      vfS(1 / scale, 1 / scale, 1 / scale),
      invTilt,
      vfRy(yaw),
      vfT(-ax, -ay, -az)
    );
    return { xrToWorld, worldToXr, scale, modus, ax, ay, az, yaw };
  }

  // ---- Blender VR-Cockpit (img/autos/<id>/cockpit.bin + shared atlas) ---------------------------
  const vfVrAtlasCache = new WeakMap();

  function vfVrAtlasTextur(gl, url) {
    let m = vfVrAtlasCache.get(gl);
    if (!m) { m = Object.create(null); vfVrAtlasCache.set(gl, m); }
    if (m[url]) return m[url];
    const tx = vfTextur(gl, url);
    m[url] = tx;
    return tx;
  }

  function vfVrCockpitLaden(gl, M) {
    if (!gl || !M || M.vrCockpit !== undefined) return;
    const pfad = M.meta && M.meta.kennung ? vfModellPfad(M.meta.kennung) : vfModellPfad();
    if (!pfad) { M.vrCockpit = false; return; }
    M.vrCockpit = 'laedt';
    fetch(pfad + 'cockpit.json').then((r) => {
      if (!r.ok) return null;
      return r.json();
    }).then((meta) => {
      if (!meta || !meta.ecken || !meta.indizes || !meta.indexAb) { M.vrCockpit = false; return null; }
      return fetch(pfad + 'cockpit.bin').then((r) => (r.ok ? r.arrayBuffer() : null)).then((buf) => {
        if (!buf) { M.vrCockpit = false; return; }
        if (meta.indexAb > buf.byteLength) { M.vrCockpit = false; return; }
        let ecken, indizes;
        if (meta.format === 'k16' && typeof vfBinEntpacken === 'function') {
          const ent = vfBinEntpacken(meta, buf);
          ecken = ent.ecken;
          indizes = ent.indizes;
        } else {
          const step = meta.schritt || 32;
          if (step !== 32) { M.vrCockpit = false; return; }
          ecken = new Float32Array(buf, 0, meta.indexAb / 4);
          const indByte = buf.byteLength - meta.indexAb;
          indizes = new Uint16Array(buf, meta.indexAb, Math.floor(indByte / 2));
        }
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, ecken, gl.STATIC_DRAW);
        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indizes, gl.STATIC_DRAW);
        const tex = vfVrAtlasTextur(gl, meta.atlas || 'img/autos/vr_cockpit_atlas.webp');
        const texMap = Object.create(null);
        const teile = meta.teile || [];
        for (let i = 0; i < teile.length; i++) {
          const tn = teile[i] && teile[i].tex;
          if (tn && !texMap[tn]) {
            const url = (tn.indexOf('/') >= 0) ? tn : (pfad + tn);
            texMap[tn] = vfVrAtlasTextur(gl, url);
          }
        }
        M.vrCockpit = { meta, vbo, ibo, tex, texMap, teile };
      });
    }).catch(() => { M.vrCockpit = false; });
  }

  function vfVrCutoutFuer(M) {
    const ck = M && M.vrCockpit && typeof M.vrCockpit === 'object' && M.vrCockpit.meta;
    if (ck && Array.isArray(ck.vr_cut) && ck.vr_cut.length === 4) return ck.vr_cut;
    if (!M || (M.glasTeile && M.glasTeile.length > 0)) return null;
    const hb = M.meta && M.meta.haube;
    const eyeY = (ck && ck.vr_eye && ck.vr_eye[1]) || ((hb && hb.hoch) || 0.96);
    const zMax = ((hb && hb.vor) || 0.85) + 0.14;
    const yMin = Math.max(0.55, eyeY - 0.30);
    return [-1.6, yMin, zMax, 1];
  }

  function vfVrCockpitMalen(gl, T, M, aufbau, lenkWinkel, setze, resetCache) {
    const C = M && M.vrCockpit;
    if (!C || typeof C !== 'object' || !C.vbo || !C.ibo || !C.tex) return;
    const teile = C.teile;
    if (!teile || !teile.length) return;
    const lr = C.meta && C.meta.lenkrad;
    let radM = aufbau;
    if (lr && lr.pivot) {
      const p = lr.pivot;
      const tilt = (lr.tilt_deg || 20) * Math.PI / 180;
      // v2.0.24 Vorzeichen-Fix: +lenkWinkel = Rechts = vfRz(+a) (12 Uhr [0,+r,0] -> [-r sin a, r cos a, 0]).
      radM = vfKette(
        aufbau,
        vfT(p[0], p[1], p[2]),
        vfRx(tilt),
        vfRz((lenkWinkel || 0) * (lr.faktor || 2.6)),
        vfRx(-tilt),
        vfT(-p[0], -p[1], -p[2])
      );
    }
    // v2.0.24: Animierte Luftfahrzeug-Cockpithebel (Knueppel, Schub/Collective, Pedale).
    let knueppelM = aufbau, schubM = aufbau, pedaleM = aufbau;
    const kp = C.meta && C.meta.knueppel;
    if (kp && kp.pivot) {
      const p = kp.pivot;
      const Ru = (typeof VF !== 'undefined' && VF.ruder) || { h: 0, q: 0, s: 0 };
      const A = (typeof VF !== 'undefined' && VF.flugAnim) || {};
      const pit = (VF.heliModell ? (A.cycP || 0) : (Ru.h || 0)) * (kp.maxPitch || 0.28);
      const rol = (VF.heliModell ? (A.cycR || 0) : (Ru.q || 0)) * (kp.maxRoll || 0.28);
      knueppelM = vfKette(aufbau, vfT(p[0], p[1], p[2]), vfRx(-pit), vfRz(-rol), vfT(-p[0], -p[1], -p[2]));
    }
    const sp = C.meta && C.meta.schub;
    if (sp && sp.pivot) {
      const p = sp.pivot;
      const gas = VF.heliModell ? ((VF.flug && VF.flug.collective) || 0) : ((VF.flug && VF.flug.throttle) || 0);
      schubM = vfKette(aufbau, vfT(p[0], p[1], p[2]), vfRx((gas - 0.5) * (sp.maxWinkel || 0.55)), vfT(-p[0], -p[1], -p[2]));
    }
    const pd = C.meta && C.meta.pedale;
    if (pd && pd.pivot) {
      const Ru = (typeof VF !== 'undefined' && VF.ruder) || { s: 0 };
      pedaleM = vfKette(aufbau, vfT(0, 0, (Ru.s || 0) * (pd.hub || 0.08)));
    }
    const rpmFrac = (physEngine && physEngine.state && physEngine.state.rpmFrac) || 0;
    const cs = (typeof VF !== 'undefined' && VF.ckSpiegel && VF.ckSpiegel.slots) || null;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, C.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, C.ibo);
    let lastTex = null;
    const cull = gl.isEnabled(gl.CULL_FACE);
    if (cull) gl.disable(gl.CULL_FACE);
    for (let i = 0; i < teile.length; i++) {
      const t = teile[i];
      const e0 = t.ecke0 || 0;
      let tx = (t.tex && C.texMap && C.texMap[t.tex]) ? C.texMap[t.tex] : C.tex;
      let emis = t.rolle === 'cockpit_hud' ? 1.15
        : t.rolle === 'cockpit_shift' ? (rpmFrac > 0.78 ? 1.8 : 0.12) : 0;
      let tint = t.rolle === 'cockpit_shift' && rpmFrac > 0.90 ? [1.0, 0.25, 0.12]
        : t.rolle === 'cockpit_shift' && rpmFrac > 0.78 ? [0.25, 0.95, 0.35] : VF_WEISS;
      let klar = t.rough !== undefined ? Math.max(0.04, Math.min(0.45, (1 - t.rough) * 0.4)) : 0.12;
      let am = 0, hell = 1;
      const isHud = t.rolle === 'cockpit_hud';
      if (t.rolle === 'cockpit_emissive') {
        emis = 0.0; am = 1; hell = 0; tint = [0.90, 0.93, 0.96]; klar = 0.03;
      } else if (t.rolle === 'spiegel_l' || t.rolle === 'spiegel_r' || t.rolle === 'spiegel_m') {
        const sk = t.rolle === 'spiegel_l' ? 'L' : t.rolle === 'spiegel_r' ? 'R' : 'M';
        const S = cs && cs[sk];
        if (S && S.ready && S.tex) {
          tx = S.tex; emis = 0.0; am = 1; hell = 0; tint = [0.95, 0.98, 1.0]; klar = 0.04;
        } else {
          emis = 0.0; am = 0; hell = 1; tint = [0.16, 0.20, 0.24]; klar = 0.04;
        }
      } else if (isHud) {
        am = 1; hell = 0; klar = 0.0;
      }
      if (lastTex !== tx) { gl.bindTexture(gl.TEXTURE_2D, tx); lastTex = tx; }
      gl.vertexAttribPointer(T.ap, 3, gl.FLOAT, false, 32, e0 * 32);
      gl.vertexAttribPointer(T.an, 3, gl.FLOAT, false, 32, e0 * 32 + 12);
      gl.vertexAttribPointer(T.auv, 2, gl.FLOAT, false, 32, e0 * 32 + 24);
      const mat = t.gruppe === 'lenkrad' ? radM
        : t.gruppe === 'knueppel' ? knueppelM
        : t.gruppe === 'schub' ? schubM
        : t.gruppe === 'pedale' ? pedaleM : aufbau;
      if (isHud) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        setze(mat, tint, emis, 1, am, hell, klar, 0, 0);
        gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      } else {
        setze(mat, tint, emis, 1, am, hell, klar, 0, 0);
        gl.drawElements(gl.TRIANGLES, t.indizes, gl.UNSIGNED_SHORT, t.index0 * 2);
      }
    }
    if (cull) gl.enable(gl.CULL_FACE);
    if (resetCache) resetCache();
  }

  // ---- Diegetisches 3D-HUD (nur Tempo, Gang, RPM, Runde/Distanz, Pacenote, Modus-Toast) --------
  function vfVrHudInit(gl, vr) {
    if (vr.hud && vr.hud.gl === gl) return vr.hud;
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER,
      'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER,
      'precision mediump float; varying vec2 vuv; uniform sampler2D tx;'
      + 'void main(){ gl_FragColor = texture2D(tx, vuv); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const hw = 0.27, hh = 0.076;
    const verts = new Float32Array([
      -hw,  hh, 0,  0, 0,
       hw,  hh, 0,  1, 0,
       hw, -hh, 0,  1, 1,
      -hw,  hh, 0,  0, 0,
       hw, -hh, 0,  1, 1,
      -hw, -hh, 0,  0, 1,
    ]);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 144;
    const ctx = cv.getContext('2d');
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    vr.hud = {
      gl, prog: p, vbo, tex, cv, ctx,
      am: gl.getUniformLocation(p, 'm'),
      atx: gl.getUniformLocation(p, 'tx'),
      ap: gl.getAttribLocation(p, 'p'),
      auv: gl.getAttribLocation(p, 'uv'),
      f16: new Float32Array(16),
      text: '',
    };
    return vr.hud;
  }

  function vfVrHudText(vr) {
    const st = (typeof physEngine !== 'undefined' && physEngine && physEngine.state) || {};
    const kmh = Math.round(typeof vfAnzeigeKmh === 'function' ? vfAnzeigeKmh(st.speedKmh || 0) : Math.abs(st.speedKmh || 0));
    const gear = st.driveMode === 'reverse' ? 'R' : String((st.currentGear | 0) + 1);
    const rpmFrac = Math.max(0, Math.min(1, st.rpmFrac || 0));
    let info1 = '', info2 = '';
    if (VF.rallye && typeof VF.rallye.distM === 'number') {
      const R = VF.rallye;
      info1 = (R.distM / 1000).toFixed(2) + ' km';
      let note = null;
      if (R.noten && R.noten.length) {
        for (let i = 0; i < R.noten.length; i++) {
          const n = R.noten[i];
          if (n.s - R.s >= -8 && n.s - R.s <= 400) { note = n; break; }
        }
      }
      if (note && typeof vfRallyeNoteTitel === 'function') {
        const dm = Math.max(0, Math.round((note.s - R.s) / 5) * 5);
        info2 = vfRallyeNoteTitel(note) + ' ' + dm + ' m';
      } else if (R.lastMix && R.lastMix.name) {
        info2 = t(R.lastMix.name);
      }
    } else {
      const rNum = Math.max(1, (VF.runden || 0) + (VF.rundeAb ? 1 : 0));
      info1 = t('Runde') + ' ' + rNum;
      const lauf = VF.rundeAb && typeof rennZeitJetzt === 'function' ? Math.max(0, rennZeitJetzt() - VF.rundeAb) : null;
      if (typeof vfZeitAcc === 'function') {
        info2 = lauf !== null ? vfZeitAcc(Math.floor(lauf / 100) * 100, 1) : (VF.beste ? vfZeitAcc(VF.beste, 3) : '-:--.-');
      }
    }
    const toast = vr.toastText && performance.now() < vr.toastBis ? vr.toastText : '';
    return { kmh, gear, rpmFrac, info1, info2, toast };
  }

  function vfVrHudUpdate(gl, vr) {
    const now = performance.now();
    if (vr.hudAt && now - vr.hudAt < 66 && vr.hudKey) return;
    const H = vfVrHudInit(gl, vr);
    if (!H || !H.ctx) return;
    const D = vfVrHudText(vr);
    const segs = Math.round(D.rpmFrac * 20);
    const key = D.kmh + '|' + D.gear + '|' + segs + '|' + D.info1 + '|' + D.info2 + '|' + D.toast;
    if (key === vr.hudKey) return;
    vr.hudKey = key;
    vr.hudAt = now;
    H.text = [D.kmh + ' km/h', D.gear, D.info1, D.info2, D.toast].filter(Boolean).join(' | ');
    const g = H.ctx;
    g.clearRect(0, 0, 512, 144);
    g.fillStyle = 'rgba(10, 16, 26, 0.78)';
    g.fillRect(0, 0, 512, 144);
    g.fillStyle = '#38bdf8';
    g.fillRect(0, 0, 512, 4);
    // 20-Segment RPM-Balken
    for (let i = 0; i < 20; i++) {
      g.fillStyle = i < segs ? (i >= 16 ? '#ef4444' : i >= 12 ? '#f59e0b' : '#38bdf8') : 'rgba(255,255,255,0.14)';
      g.fillRect(16 + i * 24.4, 14, 20, 10);
    }
    g.textBaseline = 'middle';
    // Tempo
    g.fillStyle = '#f8fafc';
    g.font = 'bold 54px sans-serif';
    g.textAlign = 'left';
    g.fillText(String(D.kmh), 20, 74);
    g.fillStyle = '#94a3b8';
    g.font = '600 18px sans-serif';
    g.fillText('km/h', 22, 114);
    // Gang
    g.fillStyle = '#38bdf8';
    g.font = 'bold 62px sans-serif';
    g.textAlign = 'center';
    g.fillText(D.gear, 210, 78);
    // Runde / Distanz / Pacenote
    g.fillStyle = '#e2e8f0';
    g.font = '600 26px sans-serif';
    g.textAlign = 'right';
    g.fillText(D.info1, 492, 60);
    g.fillStyle = '#7dd3fc';
    g.font = 'bold 26px sans-serif';
    g.fillText(D.info2, 492, 102);
    if (D.toast) {
      g.fillStyle = 'rgba(14, 165, 233, 0.92)';
      g.fillRect(126, 116, 260, 24);
      g.fillStyle = '#ffffff';
      g.font = 'bold 16px sans-serif';
      g.textAlign = 'center';
      g.fillText(D.toast.slice(0, 28), 256, 128);
    }
    gl.bindTexture(gl.TEXTURE_2D, H.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, H.cv);
  }

  function vfVrHudMalen(gl, vr, proj, sicht) {
    const H = vr.hud;
    if (!H || !H.prog || !H.tex || !H.vbo) return;
    const isTisch = VF_VR_MODI[vr.modus] === 'tisch';
    const hudModel = isTisch
      ? vfKette(vfT(0, -0.46, -1.35), vfRx(-0.28))
      : vfKette(vfT(0, -0.34, -1.15), vfRx(-0.24));
    const m = vfMal(proj, vfMal(sicht, hudModel));
    for (let i = 0; i < 16; i++) H.f16[i] = m[i];
    const cull = gl.isEnabled(gl.CULL_FACE);
    if (cull) gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(H.prog);
    gl.uniformMatrix4fv(H.am, false, H.f16);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, H.tex);
    gl.uniform1i(H.atx, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, H.vbo);
    gl.enableVertexAttribArray(H.ap);
    gl.enableVertexAttribArray(H.auv);
    gl.vertexAttribPointer(H.ap, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(H.auv, 2, gl.FLOAT, false, 20, 12);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(H.ap);
    gl.disableVertexAttribArray(H.auv);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (cull) gl.enable(gl.CULL_FACE);
  }

  function vfVrMalen(frame) {
    const vr = vfVrLaeuft, gl = vr && vr.gl;
    if (!vr || !vr.ref || !vr.layerOk || !gl) return;
    if (gl.isContextLost && gl.isContextLost()) return;
    const pose = frame.getViewerPose(vr.ref);
    if (!pose) return;
    vr.letztePose = pose.transform.matrix;
    if (!vr.recenter.bereit) vfVrRecenter(vr);
    const layer = vr.session.renderState.baseLayer;
    if (!layer) return;
    if (!VF.himmelProg && VF.prog) { VF.himmelProg = vfProgrammHimmel(gl); VF.himmel = vfHimmel(gl); }
    const ready = VF.aktiv && !VF.laedt && VF.prog;
    if (ready && vr.modus === 0 && VF.modell && VF.modell.vrCockpit === undefined) {
      vfVrCockpitLaden(gl, VF.modell);
    }
    if (ready && VF.flieger && VF.modell && typeof vfFlugModellMatrizen === 'function') vfFlugModellMatrizen(VF.modell);
    else if (ready && VF.heliModell && VF.modell && typeof vfHeliModellMatrizen === 'function') vfHeliModellMatrizen(VF.modell);
    if (ready && vr.modus === 0 && !VF.flieger && !VF.heliModell && VF.modell && VF.tprog && typeof vfCockpitSpiegelPass === 'function') {
      try { vfCockpitSpiegelPass(gl); } catch (e) { /* Spiegel optional */ }
    }

    const tzH = (VF.rallye && VF.rallye.fogCol) || (typeof vfTz === 'function' ? vfTz().horizont : [0.2, 0.3, 0.45]);
    VF.zielFb = layer.framebuffer || null;
    try {
      if (ready) {
        const now = performance.now();
        if (VF.tprog && VF.tprog.qual && vfWacheStufe() < 1 && (!vr.umwAt || now - vr.umwAt > 3000)) {
          vr.umwAt = now;
          try { vfUmweltMalen(gl, VF.dtBild || 0.011); } catch (e) { VF.umw = null; VF.umwKaputt = true; }
        }
        if (VF.grafik && VF.schatte && VF.schatteProg && vfWacheStufe() < 1) {
          try {
            VF.schM = vfSchattenMatrix([VF.x, (VF.gel || VF.rallye) ? vfHzSpieler().z : 0, VF.y]);
            vfSchattenPass(gl);
          } catch (e) { /* Schatten optional */ }
        }
        vfVrHudUpdate(gl, vr);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer || null);
      gl.clearColor(tzH[0], tzH[1], tzH[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      if (!ready) return;

      const rig = vfVrRigMatrix(vr, VF.dtBild || 0.011);
      vr.letzteAugen = [];
      for (let vi = 0; vi < pose.views.length; vi++) {
        const view = pose.views[vi];
        const vp = layer.getViewport(view);
        gl.viewport(vp.x, vp.y, vp.width, vp.height);
        const proj = Array.from(view.projectionMatrix);
        const sicht = Array.from(view.transform.inverse.matrix);
        const blick = vfMal(sicht, rig.worldToXr);
        const pv = vfMal(proj, blick);
        const pos = view.transform.position;
        const auge = vfVrPunkt(rig.xrToWorld, [pos.x, pos.y, pos.z]);
        VF.augeJetzt = auge;
        vr.letzteAugen.push(auge);
        VF.malW = vp.width;
        VF.malH = vp.height;

        // Himmel mit exakter asymmetrischer VR-Projektion
        if (VF.himmelProg && VF.himmel) {
          const rx = blick[0], ry = blick[4], rz = blick[8];
          const ux = blick[1], uy = blick[5], uz = blick[9];
          const fx0 = -blick[2], fy0 = -blick[6], fz0 = -blick[10];
          const p0 = Math.abs(proj[0]) > 0.01 ? proj[0] : 1;
          const p5 = Math.abs(proj[5]) > 0.01 ? proj[5] : 1;
          const ox = (proj[8] || 0) / p0, oy = (proj[9] || 0) / p5;
          gl.disable(gl.DEPTH_TEST);
          gl.useProgram(VF.himmelProg.p);
          gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
          gl.enableVertexAttribArray(VF.himmelProg.ap);
          gl.vertexAttribPointer(VF.himmelProg.ap, 3, gl.FLOAT, false, 12, 0);
          const z = vfTz();
          const zh = (VF.rallye && VF.rallye.fogCol) || z.horizont;
          gl.uniform3f(VF.himmelProg.right, rx, ry, rz);
          gl.uniform3f(VF.himmelProg.up, ux, uy, uz);
          gl.uniform3f(VF.himmelProg.fwd, fx0 + rx * ox + ux * oy, fy0 + ry * ox + uy * oy, fz0 + rz * ox + uz * oy);
          gl.uniform2f(VF.himmelProg.halb, 1 / Math.abs(p0), 1 / Math.abs(p5));
          gl.uniform3f(VF.himmelProg.horizont, zh[0], zh[1], zh[2]);
          gl.uniform3f(VF.himmelProg.zenit, z.zenit[0], z.zenit[1], z.zenit[2]);
          vfHimmelWetter(gl, VF.himmelProg);
          gl.uniform1f(VF.himmelProg.zeit, (performance.now() / 1000) % 10000);
          const dunst = (VF.rallye && VF.rallye.fogCol) || VF.dunstF || z.horizont;
          gl.uniform3f(VF.himmelProg.dunst, dunst[0], dunst[1], dunst[2]);
          gl.uniform1f(VF.himmelProg.umwelt, 0);
          gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
          gl.disableVertexAttribArray(VF.himmelProg.ap);
          gl.enable(gl.DEPTH_TEST);
        }

        if ((VF.frei && VF.frei.himmel === 'baeume') || VF.himmelRaum) {
          try { vfHimmelBaeumeMalen(gl, pv, auge); } catch (e) { VF.himBaeume = { gl, kaputt: true }; }
        }
        vfSzeneMalen(gl, pv, blick, auge);
        try { vfRegenMalen(gl, pv, auge, VF.dtBild || 0.011); } catch (e) { VF.regen = null; }
        vfVrHudMalen(gl, vr, proj, sicht);
      }
    } finally {
      VF.zielFb = null;
    }
  }
