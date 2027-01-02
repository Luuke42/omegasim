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
      chaseH: null, chaseX: null, chaseY: null, motoAirZ: 0,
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
        optionalFeatures: ['local-floor', 'layers'],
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
      vr.gl = vfGlHolen(vr.cv, { antialias: true, alpha: false, xrCompatible: true });
      if (!vr.gl) { vfVrLog(vr, 'kein WebGL'); session.end().catch(() => {}); return; }
      (vr.gl.makeXRCompatible ? vr.gl.makeXRCompatible() : Promise.resolve()).then(() => {
        if (vr.beendet) return;
        let mv = null;
        const freiWahlVr = typeof vfFreiWahl === 'function' ? vfFreiWahl() : '';
        const istOwVr = freiWahlVr === 'costa_corsa'
          || !!(freiWahlVr && typeof VF_FREIE !== 'undefined' && VF_FREIE[freiWahlVr] && VF_FREIE[freiWahlVr].openWorld)
          || (typeof vfOwAktiv === 'function' && vfOwAktiv())
          || (typeof vfIstAutobahnModus === 'function' && vfIstAutobahnModus())
          || !!(typeof VF !== 'undefined' && VF && VF.autobahn);
        const mvInfo = !istOwVr && typeof vfGl2MvExt === 'function' ? vfGl2MvExt(vr.gl) : null;
        if (mvInfo && typeof window.XRWebGLBinding === 'function' && session.renderState && 'layers' in session.renderState) {
          try {
            const binding = new window.XRWebGLBinding(session, vr.gl);
            if (typeof binding.createProjectionLayer === 'function') {
              const pLayer = binding.createProjectionLayer({
                textureType: 'texture-array',
                colorFormat: vr.gl.RGBA8,
                depthFormat: vr.gl.DEPTH_COMPONENT24,
                scaleFactor: vfVrScale(),
              });
              if ('fixedFoveation' in pLayer) {
                const isQuest = /Quest|Oculus/i.test(navigator.userAgent || '');
                try { pLayer.fixedFoveation = isQuest ? 0.80 : 0.75; vr.foveation = pLayer.fixedFoveation; } catch (e) { vr.foveation = 0; }
              }
              session.updateRenderState({ layers: [pLayer] });
              const ubo = vfGl2MvUboInit(vr.gl);
              const fb = vr.gl.createFramebuffer();
              if (ubo && fb) {
                const oculus = mvInfo.oculus && typeof mvInfo.oculus.framebufferTextureMultisampleMultiviewOVR === 'function' ? mvInfo.oculus : null;
                const msaa = oculus ? vfGl2MsaaSamples(vr.gl, vr.gl.RGBA8, 4) : 0;
                mv = { ext: mvInfo.ext, oculus, binding, layer: pLayer, fb, msaa, msaaOk: null, aktiv: true, progs: Object.create(null), frames: 0, fallbackFrames: 0 };
              } else {
                if (fb) vr.gl.deleteFramebuffer(fb);
              }
            }
          } catch (e) {
            vfVrLog(vr, 'Multiview-Ebene Rueckfall: ' + ((e && e.message) || e));
            mv = null;
          }
        }
        if (mv) {
          vr.mv = mv;
          vr.layerOk = true;
          vfVrLog(vr, 'VR-Ebene bereit (OVR_multiview2 Single-Pass' + (mv.msaa >= 2 ? ' + ' + mv.msaa + 'x MSAA' : '') + ', Foveation ' + vr.foveation + ')');
        } else {
          vr.mv = null;
          const layer = new window.XRWebGLLayer(session, vr.gl, { framebufferScaleFactor: vfVrScale() });
          if ('fixedFoveation' in layer) {
            const isQuest = /Quest|Oculus/i.test(navigator.userAgent || '');
            try { layer.fixedFoveation = isQuest ? 0.80 : 0.75; vr.foveation = layer.fixedFoveation; } catch (e) { vr.foveation = 0; }
          }
          session.updateRenderState({ baseLayer: layer });
          vr.layerOk = true;
          vfVrLog(vr, 'VR-Ebene bereit (' + (istOwVr ? '2-Pass Stereo OpenWorld, ' : '') + 'Foveation ' + vr.foveation + ')');
        }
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
    if (typeof VF !== 'undefined' && VF) VF.vrMotoGrip = null;
    if (VF.zielFb) VF.zielFb = null;
    if (vr.mv && vr.gl) {
      try {
        const gl = vr.gl;
        const progs = vr.mv.progs || {};
        for (const k of Object.keys(progs)) {
          const it = progs[k];
          const p = (it && it.p) || (it && it.prog) || (typeof WebGLProgram !== 'undefined' && it instanceof WebGLProgram ? it : null);
          if (p) gl.deleteProgram(p);
        }
        if (vr.mv.fb) gl.deleteFramebuffer(vr.mv.fb);
        if (typeof vfGl2MvUboWeg === 'function') vfGl2MvUboWeg(gl);
      } catch (e) { /* Kontext evtl. verloren */ }
      vr.mv = null;
    }
    if (vr.hud && vr.gl) {
      try {
        const gl = vr.gl;
        vfGl2VaoWeg(gl, vr.hud);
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
    vr.motoAirZ = 0;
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
    let steerRaw = 0, leftStickY = 0, rightStickX = 0, rightStickY = 0, gasRaw = 0, brakeRaw = 0;
    let hbDown = false, rightGripDown = false, leftGripVal = 0, rightGripVal = 0;
    let btnA = false, btnB = false, btnX = false, btnY = false;
    let touchAktiv = false;
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      if (!src || !src.gamepad) continue;
      const gp = src.gamepad, ax = gp.axes || [], bt = gp.buttons || [];
      const stickX = ax.length >= 3 ? (ax[2] || 0) : (ax[0] || 0);
      const stickY = ax.length >= 4 ? (ax[3] || 0) : (ax.length >= 2 ? (ax[1] || 0) : 0);
      const trig = bt[0] ? Math.max(0, Math.min(1, bt[0].value || (bt[0].pressed ? 1 : 0))) : 0;
      const gripV = bt[1] ? Math.max(0, Math.min(1, bt[1].value || (bt[1].pressed ? 1 : 0))) : 0;
      const grip = !!(bt[1] && (bt[1].pressed || bt[1].value > 0.5));
      if (Math.abs(stickX) > 0.12 || Math.abs(stickY) > 0.12 || trig > 0.08 || grip || (bt[4] && bt[4].pressed) || (bt[5] && bt[5].pressed)) {
        touchAktiv = true;
      }
      if (src.handedness === 'left') {
        steerRaw = vfVrDeadzone(stickX, 0.08);
        leftStickY = vfVrDeadzone(stickY, 0.08);
        brakeRaw = vfVrDeadzone(trig, 0.05);
        hbDown = hbDown || grip;
        leftGripVal = Math.max(leftGripVal, gripV);
        btnX = !!(bt[4] && bt[4].pressed);
        btnY = !!(bt[5] && bt[5].pressed);
      } else if (src.handedness === 'right') {
        rightStickX = vfVrDeadzone(stickX, 0.08);
        rightStickY = vfVrDeadzone(stickY, 0.08);
        gasRaw = vfVrDeadzone(trig, 0.05);
        rightGripDown = rightGripDown || grip;
        rightGripVal = Math.max(rightGripVal, gripV);
        btnA = !!(bt[4] && bt[4].pressed);
        btnB = !!(bt[5] && bt[5].pressed);
      } else {
        if (Math.abs(steerRaw) < 0.01) steerRaw = vfVrDeadzone(stickX, 0.08);
        if (Math.abs(leftStickY) < 0.01) leftStickY = vfVrDeadzone(stickY, 0.08);
        if (gasRaw < 0.01) gasRaw = vfVrDeadzone(trig, 0.05);
      }
    }
    const istMoto = !!(VF.moto || (typeof vfIstMotorrad === 'function' && vfIstMotorrad()));
    if (!istMoto && Math.abs(steerRaw) < 0.01 && Math.abs(rightStickX) >= 0.01) steerRaw = rightStickX;
    if (btnA && !vr.knopfAlt.a) vfVrModusWechseln(vr, 1);
    if (btnB && !vr.knopfAlt.b) vfVrHorizontToggle(vr);
    if (btnX && !vr.knopfAlt.x) vfVrRecenter(vr);
    if (btnY && !vr.knopfAlt.y) {
      if (typeof vfZuruecksetzen === 'function') vfZuruecksetzen();
      vfVrToast(vr, t(istMoto ? 'Motorrad zurückgesetzt' : 'Auto zurückgesetzt'));
    }
    vr.knopfAlt.a = btnA;
    vr.knopfAlt.b = btnB;
    vr.knopfAlt.x = btnX;
    vr.knopfAlt.y = btnY;
    // v2.0.24 / v2.1.69: Bluetooth-Gamepad (Xbox/DualSense/8BitDo auf Quest 3S Standalone) Shortcuts:
    // Nur Spieler-1-Pad (padsFuerSpieler().p1), damit P2..P4-Controller nie VR von P1 verstellen.
    let btView = false, btY = false, btR3 = false;
    try {
      const p1 = typeof padsFuerSpieler === 'function' ? padsFuerSpieler().p1
        : (navigator.getGamepads && Array.from(navigator.getGamepads()).find((p) => p && p.connected)) || null;
      if (p1 && p1.connected && p1.buttons) {
        if (p1.buttons[8] && p1.buttons[8].pressed) btView = true;
        if (p1.buttons[3] && p1.buttons[3].pressed) btY = true;
        if (p1.buttons[11] && p1.buttons[11].pressed) btR3 = true;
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
      VF.stickL = { x: steerRaw, y: leftStickY, t: jetzt };
      VF.stick = { x: rightStickX, y: rightStickY, t: jetzt };
      VF.vrMotoGrip = { left: leftGripVal, right: rightGripVal, leftDown: hbDown, rightDown: rightGripDown, t: jetzt };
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
      VF.vrMotoGrip = null;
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
    const hatVrRel = !!(VF.gel || VF.rallye || VF.autobahn || (typeof vfOwAktiv === 'function' && vfOwAktiv()));
    const pEff = (hatVrRel && VF.gelP !== undefined) ? VF.gelP : (Hz.p || 0);
    const rEff = (hatVrRel && VF.gelR !== undefined) ? VF.gelR : (Hz.r || 0);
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
      } else if (VF.moto && M && M.motoW) {
        // Dedizierte Motorrad-VR-Kopfposition: folgt vr_eye, Schraeglage, Hanging-Off, Tuck, Attack-Pose, Wheelie & Sprunghoehe airZ!
        // VR-Komfort: Horizont-Sperre haelt den Horizont stabil & Gier auf Flugbahn VF.h (nie 1:1 mit 60-Grad-Lean oder 82-Grad-Whip!).
        const mo = VF.moto, P = mo.P || {};
        const ex0 = ckEye ? ckEye[0] : 0;
        const ey0 = ckEye ? ckEye[1] : 1.44;
        const ez0 = ckEye ? ckEye[2] : 0.06;
        const leanBack = Math.max(0, -(mo.leanY || 0));
        const hangMax = P.riderHangMax || 0.16;
        const standY = (mo.standPose || 0) * 0.13;
        const baseX = ex0 - (mo.hangOff || 0) * hangMax * 1.15;
        const baseY = Math.max(0.55, ey0 - (mo.tuck || 0) * 0.14 + leanBack * 0.065 + standY
          - Math.abs(mo.hangOff || 0) * 0.035 - ((mo.forkDive || 0) * 0.25 + (mo.rearSquat || 0) * 0.25));
        const baseZ = ez0 + (mo.tuck || 0) * 0.11 - leanBack * 0.075 - (mo.standPose || 0) * 0.04;
        const cL = Math.cos(mo.lean || 0), sL = Math.sin(mo.lean || 0);
        let xLoc = baseX * cL - baseY * sL;
        let yLoc = Math.max(0.45, baseX * sL + baseY * cL);
        let zLoc = baseZ;
        const wh = mo.wheelie || 0;
        if (Math.abs(wh) > 0.002) {
          const rigM = M.meta && M.meta.moto;
          const zPiv = wh > 0 ? ((rigM && rigM.rearAxle && rigM.rearAxle[2]) || -0.68)
            : ((rigM && rigM.frontAxle && rigM.frontAxle[2]) || 0.70);
          const cW = Math.cos(-wh), sW = Math.sin(-wh);
          const dz = zLoc - zPiv, yPrev = yLoc;
          yLoc = Math.max(0.45, yPrev * cW - dz * sW);
          zLoc = yPrev * sW + dz * cW + zPiv;
        }
        const airZM = Math.max(0, mo.airZ || 0);
        ax = VF.x + (lx * xLoc + fx * zLoc) * s;
        ay = Hz.z + (yLoc + airZM) * s;
        az = VF.y + (lz * xLoc + fz * zLoc) * s;
        if (vr.horizontSperre) {
          yaw = r;
          tilt = VF_EINS;
          invTilt = VF_EINS;
        } else {
          const maxRoll = 28 * Math.PI / 180;
          const rawRoll = (mo.lean || 0) * 0.50 + (mo.whipRoll || 0) * 0.18;
          const rClamp = Math.max(-maxRoll, Math.min(maxRoll, rawRoll));
          const maxPitch = 20 * Math.PI / 180;
          const rawPitch = (pEff || 0) * 0.50 + wh * 0.45 + (mo.airPitch || 0) * 0.22;
          const pClamp = Math.max(-maxPitch, Math.min(maxPitch, rawPitch));
          yaw = r + (mo.whipYaw || 0) * 0.15;
          tilt = vfMal(vfRx(pClamp), vfRz(-rClamp));
          invTilt = vfMal(vfRz(rClamp), vfRx(-pClamp));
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
      if (VF.moto) {
        const mo = VF.moto;
        const vor = hb ? hb.vor : 0.28;
        const hoch = hb ? hb.hoch : 1.18;
        const cL = Math.cos(mo.lean || 0), sL = Math.sin(mo.lean || 0);
        const xLoc = -hoch * sL;
        const yLoc = Math.max(0.45, hoch * cL) + Math.max(0, mo.airZ || 0);
        ax = VF.x + (lx * xLoc + fx * vor) * s;
        ay = Hz.z + yLoc * s;
        az = VF.y + (lz * xLoc + fz * vor) * s;
        if (!vr.horizontSperre) {
          const maxRoll = 28 * Math.PI / 180;
          const rClamp = Math.max(-maxRoll, Math.min(maxRoll, (mo.lean || 0) * 0.50 + (mo.whipRoll || 0) * 0.18));
          const maxPitch = 20 * Math.PI / 180;
          const pClamp = Math.max(-maxPitch, Math.min(maxPitch, (pEff || 0) * 0.50 + (mo.wheelie || 0) * 0.45 + (mo.airPitch || 0) * 0.22));
          yaw = r + (mo.whipYaw || 0) * 0.15;
          tilt = vfMal(vfRx(pClamp), vfRz(-rClamp));
          invTilt = vfMal(vfRz(rClamp), vfRx(-pClamp));
        }
      } else {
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
      }
    } else if (modus === 'verfolger') {
      const k = 1 - Math.exp(-Math.max(0.001, dt || 0.011) * 7);
      if (vr.chaseH === null || !isFinite(vr.chaseH)) vr.chaseH = VF.h || 0;
      else vr.chaseH += vfVrWinkelDiff(vr.chaseH, VF.h || 0) * k;
      const cr = vr.chaseH * Math.PI / 180;
      const cfx = Math.sin(cr), cfz = -Math.cos(cr);
      if (VF.moto) {
        const airZ = Math.max(0, VF.moto.airZ || 0);
        vr.motoAirZ = (typeof vr.motoAirZ === 'number' && isFinite(vr.motoAirZ)) ? (vr.motoAirZ + (airZ - vr.motoAirZ) * k) : airZ;
        const dist = 3.3 * s;
        ax = VF.x - cfx * dist;
        ay = Hz.z + (vr.motoAirZ + 1.55) * s;
        az = VF.y - cfz * dist;
        yaw = cr;
      } else {
        const carH = (d && d.hoehe) || 1.3;
        const extraH = Math.max(0, carH - 1.45) * 0.65;
        const dist = 5.4 * s;
        ax = VF.x - cfx * dist;
        ay = Hz.z + (2.15 + extraH) * s;
        az = VF.y - cfz * dist;
        yaw = cr;
      }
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

  // ---- Live-Onboard-Instrumente (2D-Canvas -> WebGL dynamische Textur, v2.0.30 / v2.1.9 2048px 4x scharf) ----
  const vfVrInstrCache = new WeakMap();
  const VF_INSTR_SIZE = 2048;
  const VF_INSTR_TILE = 512;

  function vfCockpitInstrWeg(gl) {
    if (!gl) return;
    const m = vfVrInstrCache.get(gl);
    if (!m) return;
    for (const k of Object.keys(m)) {
      const E = m[k];
      if (E && E.tex) { try { gl.deleteTexture(E.tex); } catch (e) { /* egal */ } }
    }
    vfVrInstrCache.delete(gl);
  }

  function vfInstrEntry(gl, url) {
    let m = vfVrInstrCache.get(gl);
    if (!m) { m = Object.create(null); vfVrInstrCache.set(gl, m); }
    if (m[url]) return m[url];
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([16, 20, 26, 255, 16, 20, 26, 255, 16, 20, 26, 255, 16, 20, 26, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const baseCv = document.createElement('canvas');
    baseCv.width = VF_INSTR_SIZE; baseCv.height = VF_INSTR_SIZE;
    const tileCv = document.createElement('canvas');
    tileCv.width = VF_INSTR_TILE; tileCv.height = VF_INSTR_TILE;
    const E = {
      gl, url, tex, ready: false, seeded: false, lastAt: 0,
      baseCv, baseCtx: baseCv.getContext('2d'),
      tileCv, tileCtx: tileCv.getContext('2d'),
      tileKey: Object.create(null),
      img: new Image(),
    };
    E.img.onload = () => {
      try {
        E.baseCtx.clearRect(0, 0, VF_INSTR_SIZE, VF_INSTR_SIZE);
        E.baseCtx.drawImage(E.img, 0, 0, VF_INSTR_SIZE, VF_INSTR_SIZE);
        E.ready = true;
        E.seeded = false;
      } catch (e) { /* egal */ }
    };
    E.img.src = url;
    m[url] = E;
    return E;
  }

  function vfInstrDialNeedle(g, cx, cy, r, frac, a0Deg, a1Deg, col, w) {
    const f = Math.max(0, Math.min(1, frac || 0));
    const a = (a0Deg + (a1Deg - a0Deg) * f) * Math.PI / 180;
    const ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(cx + ca * r * 0.80, cy + sa * r * 0.80);
    g.lineTo(cx + px * w, cy + py * w);
    g.lineTo(cx - ca * r * 0.22, cy - sa * r * 0.22);
    g.lineTo(cx - px * w, cy - py * w);
    g.closePath();
    g.fill();
    g.fillStyle = '#2d333d';
    g.beginPath();
    g.arc(cx, cy, Math.max(3, r * 0.12), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#9aa3b2';
    g.beginPath();
    g.arc(cx, cy, Math.max(1.5, r * 0.055), 0, Math.PI * 2);
    g.fill();
  }

  function vfInstrDrawDialFace(g, cx, cy, r, lbl, sub, nums, a0Deg, a1Deg, redFrom, light) {
    g.fillStyle = light ? '#6d737e' : '#b2b8c2';
    g.beginPath(); g.arc(cx, cy, r + 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = light ? '#eceff2' : '#0f1114';
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    const fg = light ? '#14181e' : '#ece8da';
    if (redFrom !== null && redFrom !== undefined) {
      g.strokeStyle = '#df261e';
      g.lineWidth = Math.max(2, r * 0.09);
      g.beginPath();
      g.arc(cx, cy, r * 0.86, (a0Deg + (a1Deg - a0Deg) * redFrom) * Math.PI / 180, a1Deg * Math.PI / 180);
      g.stroke();
    }
    const nMaj = nums ? nums.length : 9, steps = Math.max(1, nMaj - 1) * 2;
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, a = (a0Deg + (a1Deg - a0Deg) * f) * Math.PI / 180;
      const maj = (k % 2 === 0), red = redFrom !== null && redFrom !== undefined && f >= redFrom - 1e-4;
      g.strokeStyle = red ? '#e42a1e' : fg;
      g.lineWidth = maj ? Math.max(1.5, r * 0.04) : Math.max(1, r * 0.02);
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r * (maj ? 0.72 : 0.81), cy + Math.sin(a) * r * (maj ? 0.72 : 0.81));
      g.lineTo(cx + Math.cos(a) * r * 0.91, cy + Math.sin(a) * r * 0.91);
      g.stroke();
    }
    if (nums && r >= 30) {
      g.fillStyle = fg;
      g.font = 'bold ' + Math.round(r * 0.21) + 'px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < nums.length; i++) {
        if (!nums[i]) continue;
        const f = i / Math.max(1, nums.length - 1), a = (a0Deg + (a1Deg - a0Deg) * f) * Math.PI / 180;
        const red = redFrom !== null && redFrom !== undefined && f >= redFrom - 1e-4;
        g.fillStyle = red ? '#e42a1e' : fg;
        g.fillText(nums[i], cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56);
      }
    }
    g.fillStyle = fg;
    g.font = 'bold ' + Math.max(6, Math.round(r * 0.16)) + 'px sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(lbl, cx, cy + r * 0.34);
    if (sub && r >= 44) {
      g.fillStyle = light ? '#4c5460' : '#9aa3b2';
      g.font = Math.max(5, Math.round(r * 0.12)) + 'px sans-serif';
      g.fillText(sub, cx, cy + r * 0.50);
    }
  }

  function vfInstrCarData() {
    const st = (typeof physEngine !== 'undefined' && physEngine && physEngine.state) || {};
    const kmh = Math.max(0, Math.round(typeof vfAnzeigeKmh === 'function' ? vfAnzeigeKmh(st.speedKmh || 0) : Math.abs(st.speedKmh || 0)));
    const gear = typeof gearLabel === 'function' ? gearLabel(st) : (st.driveMode === 'reverse' ? 'R' : String((st.currentGear | 0) + 1));
    const rpmFrac = Math.max(0, Math.min(1, typeof anzRpmFrac === 'function' ? (anzRpmFrac(st) || 0) : (st.rpmFrac || 0)));
    const rpm = Math.max(0, Math.round(typeof motorDrehzahl === 'function' ? motorDrehzahl(st) : (st.rpm || 0)));
    const t4 = st.tyreTemp4 || [st.tyreTempC || 75];
    let tSum = 0, tCnt = 0;
    for (let i = 0; i < 4; i++) { const v = t4[i] !== undefined ? t4[i] : t4[0]; if (Number.isFinite(v)) { tSum += v; tCnt++; } }
    const tyrC = Math.round(tCnt ? tSum / tCnt : 75);
    const tyrCol = typeof reifenFarbe === 'function' ? reifenFarbe(tyrC) : '#f59e0b';
    const tank = typeof fuel !== 'undefined' ? Math.max(0, Math.min(100, fuel)) : 100;
    const fuelL = typeof fuelLiters === 'function' ? fuelLiters(tank) : String(Math.round(tank));
    const lc = typeof vfHandling === 'function' && vfHandling() === 'librecorsa';
    const stf = lc && typeof vfLcEffektivStufen === 'function'
      ? vfLcEffektivStufen(typeof vfAutoWahl === 'function' ? vfAutoWahl() : '')
      : (lc && typeof vfLcStufen === 'function' ? Object.assign({ hatTc: true, hatAbs: true }, vfLcStufen()) : { tc: 0, abs: 0, hatTc: false, hatAbs: false });
    const dyn = (typeof VF !== 'undefined' && VF.dyn) || {};
    const load = Math.max(0, Math.min(1, st.engineLoad || 0));
    const boost = Math.max(0, Math.min(1, load * rpmFrac));
    let distKm = 0, zeitMs = 0, deltaTxt = '--.--';
    if (typeof VF !== 'undefined' && VF.rallye && typeof VF.rallye.distM === 'number') {
      distKm = VF.rallye.distM / 1000;
    } else if (typeof VF !== 'undefined' && VF.autobahn && typeof VF.autobahn.distM === 'number') {
      distKm = VF.autobahn.distM / 1000;
    }
    const lauf = typeof VF !== 'undefined' && VF.rundeAb && typeof rennZeitJetzt === 'function' ? Math.max(0, rennZeitJetzt() - VF.rundeAb) : null;
    if (lauf !== null) {
      zeitMs = lauf;
      const ref = VF.besteSplits ? VF.besteSplits[VF.idx] : undefined;
      if (typeof ref === 'number' && typeof vfDeltaText === 'function') deltaTxt = vfDeltaText(lauf - ref);
    } else if (typeof VF !== 'undefined' && VF.beste) {
      zeitMs = VF.beste;
    }
    const zTxt = typeof vfZeitAcc === 'function' ? vfZeitAcc(Math.floor(zeitMs / 100) * 100, 1) : '0:00.0';
    return { kmh, gear, rpmFrac, rpm, tyrC, tyrCol, tank, fuelL, lc, tc: stf.tc, abs: stf.abs, tcA: (dyn.tcAktiv || 0) > 0.08, absA: (dyn.absAktiv || 0) > 0.08 || (dyn.blockV || 0) > 0.15, boost, distKm, zTxt, deltaTxt };
  }

  function vfInstrDialBackdrop(E, tk, drawFn) {
    if (!E.dialCache) E.dialCache = Object.create(null);
    if (E.dialCache[tk]) return E.dialCache[tk];
    const c = document.createElement('canvas');
    c.width = c.height = VF_INSTR_TILE;
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.scale(VF_INSTR_TILE / 256, VF_INSTR_TILE / 256);
    drawFn(ctx, 256);
    ctx.restore();
    E.dialCache[tk] = c;
    return c;
  }

  function vfInstrDrawTile(E, col, row, aircraft, D) {
    const g = E.tileCtx, T_PX = VF_INSTR_TILE, S = 256;
    const bx = col * T_PX, by = row * T_PX;
    const fullOpaque = !aircraft && ((col === 1 && row === 2) || (col === 0 && row === 2) || (col === 1 && row === 3));
    if (!fullOpaque) {
      g.clearRect(0, 0, T_PX, T_PX);
      g.drawImage(E.baseCv, bx, by, T_PX, T_PX, 0, 0, T_PX, T_PX);
    }
    g.save();
    g.scale(T_PX / S, T_PX / S);
    if (!aircraft) {
      if (col === 1 && row === 2) {
        // GT3 Bosch DDU10 — v2.0.32: aspect pre-compensated (2.15:1 widescreen) so every digit & LED renders 1.00:1 unstretched
        const dduW = Math.round(S * 2.15);
        g.save();
        g.scale(S / dduW, 1);
        g.fillStyle = '#090c12'; g.fillRect(0, 0, dduW, S);
        g.fillStyle = '#0a1018'; g.strokeStyle = '#4a5464'; g.lineWidth = 5;
        g.fillRect(10, 8, dduW - 20, S - 16); g.strokeRect(10, 8, dduW - 20, S - 16);
        // 15 Shift LEDs (true 1:1 pill proportions on widescreen display)
        g.fillStyle = '#0e1218'; g.fillRect(22, 16, dduW - 44, 30);
        const lit = Math.round(D.rpmFrac * 15), flash = D.rpmFrac >= 0.92;
        for (let i = 0; i < 15; i++) {
          const lx = 34 + i * 33;
          g.fillStyle = i < lit ? (flash ? '#38bdf8' : (i < 5 ? '#24e85c' : i < 10 ? '#ffca18' : '#ff2a1e')) : '#1e242e';
          g.fillRect(lx, 22, 22, 18);
        }
        // Center Gear Box
        g.fillStyle = D.rpmFrac >= 0.92 ? '#0284c7' : '#121a26';
        g.strokeStyle = '#2acdff'; g.lineWidth = 3.5;
        g.fillRect(220, 56, 110, 104); g.strokeRect(220, 56, 110, 104);
        g.fillStyle = '#ffffff'; g.font = 'bold 80px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(D.gear), 275, 110);
        // KM/H left
        g.fillStyle = '#41e8ff'; g.font = 'bold 64px monospace'; g.textAlign = 'center';
        g.fillText(String(D.kmh), 114, 96);
        g.fillStyle = '#87afcd'; g.font = 'bold 18px sans-serif';
        g.fillText('KM/H', 114, 142);
        // RPM right (x1000)
        g.fillStyle = '#ffd030'; g.font = 'bold 58px monospace';
        g.fillText((D.rpm / 1000).toFixed(1), 436, 96);
        g.fillStyle = '#a5afb9'; g.font = 'bold 18px sans-serif';
        g.fillText('RPM', 436, 142);
        // Bottom 4 telemetry cells: TC, ABS, TYR, FUEL
        const cells = [
          ['TC', D.lc ? String(D.tc) : '-', D.tcA ? '#f59e0b' : '#30d780'],
          ['ABS', D.lc ? String(D.abs) : '-', D.absA ? '#38bdf8' : '#30c3ff'],
          ['TYR', D.tyrC + '°', D.tyrCol],
          ['FUEL', D.fuelL + 'L', D.tank < 18 ? '#ef4444' : '#e2e8f0'],
        ];
        for (let i = 0; i < 4; i++) {
          const cx = 22 + i * 130;
          g.fillStyle = '#101620'; g.strokeStyle = '#37414e'; g.lineWidth = 2.5;
          g.fillRect(cx, 172, 116, 66); g.strokeRect(cx, 172, 116, 66);
          g.fillStyle = '#9aa5b4'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center';
          g.fillText(cells[i][0], cx + 58, 192);
          g.fillStyle = cells[i][2]; g.font = 'bold 24px monospace';
          g.fillText(cells[i][1], cx + 58, 222);
        }
        g.restore();
      } else if (col === 0 && row === 2) {
        // Rally Stack Tach + WRC MFD + 3 Aux Dials (statische Zifferblaetter gecacht -> 10x schneller!)
        const bg = vfInstrDialBackdrop(E, '0,2', (c, s0) => {
          c.fillStyle = '#0a0c0f'; c.fillRect(0, 0, s0, s0);
          vfInstrDrawDialFace(c, 64, 64, 54, 'RPM', 'x1000', ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], 135, 405, 0.78, true);
          vfInstrDrawDialFace(c, 45, 192, 35, 'TURBO', 'BAR', ['0', '', '1', '', '2', ''], 145, 395, 0.80, false);
          vfInstrDrawDialFace(c, 128, 192, 35, 'OIL', 'BAR', ['0', '2', '4', '6', '8'], 145, 395, null, false);
          vfInstrDrawDialFace(c, 211, 192, 35, 'TEMP', '°C', ['50', '', '90', '', '130'], 145, 395, 0.80, false);
        });
        g.drawImage(bg, 0, 0, S, S);
        vfInstrDialNeedle(g, 64, 64, 54, D.rpmFrac, 135, 405, '#e42216', 2.2);
        // WRC MFD [134..249, 9..119]
        g.fillStyle = '#060e16'; g.strokeStyle = '#485668'; g.lineWidth = 3;
        g.fillRect(134, 9, 115, 110); g.strokeRect(134, 9, 115, 110);
        const rSeg = Math.round(D.rpmFrac * 14);
        for (let i = 0; i < 14; i++) {
          g.fillStyle = i < rSeg ? (i < 7 ? '#22e460' : i < 11 ? '#ffc61a' : '#ff2a1e') : '#1c2632';
          g.fillRect(141 + i * 7.2, 16, 5.5, 10);
        }
        g.fillStyle = '#36e8ff'; g.font = 'bold 30px monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText(String(D.kmh), 141, 53);
        g.fillStyle = '#7cbacd'; g.font = 'bold 10px sans-serif';
        g.fillText('KM/H', 142, 76);
        g.fillStyle = '#0e1824'; g.strokeStyle = '#ffcc24'; g.lineWidth = 1.8;
        g.fillRect(202, 36, 40, 42); g.strokeRect(202, 36, 40, 42);
        g.fillStyle = '#ffd42c'; g.font = 'bold 26px monospace'; g.textAlign = 'center';
        g.fillText(String(D.gear), 222, 58);
        // Boost bar
        g.fillStyle = '#8eacbE'; g.font = 'bold 9px sans-serif'; g.textAlign = 'left';
        g.fillText('BST', 142, 95);
        g.fillStyle = '#182432'; g.fillRect(166, 90, 74, 10);
        g.fillStyle = '#4ef27c'; g.fillRect(166, 90, Math.round(74 * D.boost), 10);
        g.fillStyle = '#eab308'; g.font = 'bold 10px monospace';
        g.fillText(D.rpm + ' RPM', 142, 109);
        // 3 Aux Dials needles only
        vfInstrDialNeedle(g, 45, 192, 35, D.boost, 145, 395, '#ff7618', 1.6);
        vfInstrDialNeedle(g, 128, 192, 35, 0.42 + 0.35 * D.rpmFrac, 145, 395, '#ff7618', 1.6);
        vfInstrDialNeedle(g, 211, 192, 35, Math.min(1, (D.tyrC - 30) / 100), 145, 395, '#ff7618', 1.6);
      } else if (col === 3 && row === 2) {
        // Rally Tripmeter OLED window ONLY [18..238, 17..81] (preserves seeded lower switches!)
        g.fillStyle = '#080a0c'; g.strokeStyle = '#4a525c'; g.lineWidth = 2;
        g.fillRect(18, 17, 220, 64); g.strokeRect(18, 17, 220, 64);
        g.fillStyle = '#ff5426'; g.font = 'bold 21px monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText('TRIP ' + D.distKm.toFixed(2) + ' km', 26, 36);
        g.strokeStyle = '#262c34'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(24, 52); g.lineTo(232, 52); g.stroke();
        g.fillStyle = '#ffc62a'; g.font = 'bold 12px monospace';
        g.fillText('STG ' + D.zTxt, 26, 67);
        g.fillStyle = '#48e286'; g.textAlign = 'right';
        g.fillText(D.kmh + ' KM/H', 230, 67);
      } else if (col === 1 && row === 3) {
        // Classic Veglia/VDO/Smiths Analog Cluster (statische Zifferblaetter gecacht)
        const bg = vfInstrDialBackdrop(E, '1,3', (c, s0) => {
          c.fillStyle = '#0a0b0d'; c.fillRect(0, 0, s0, s0);
          vfInstrDrawDialFace(c, 64, 64, 54, 'RPM', 'x1000', ['0', '1', '2', '3', '4', '5', '6', '7', '8'], 135, 405, 0.80, false);
          vfInstrDrawDialFace(c, 192, 64, 54, 'KM/H', '', ['0', '40', '80', '120', '160', '200', '240'], 135, 405, null, false);
          vfInstrDrawDialFace(c, 45, 192, 35, 'OIL', 'BAR', ['0', '2', '4', '6', '8'], 150, 390, null, false);
          vfInstrDrawDialFace(c, 128, 192, 35, 'WATER', '°C', ['40', '', '80', '', '120'], 150, 390, 0.80, false);
          vfInstrDrawDialFace(c, 211, 192, 35, 'FUEL', '', ['E', '', '½', '', 'F'], 150, 390, null, false);
        });
        g.drawImage(bg, 0, 0, S, S);
        // Subtle crisp gear pill inside Tach below hub
        g.fillStyle = '#141920'; g.strokeStyle = '#38bdf8'; g.lineWidth = 1.2;
        g.fillRect(54, 75, 20, 17); g.strokeRect(54, 75, 20, 17);
        g.fillStyle = '#f8fafc'; g.font = 'bold 12px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(D.gear), 64, 84);
        vfInstrDialNeedle(g, 64, 64, 54, D.rpmFrac, 135, 405, '#f44418', 2.2);
        g.fillStyle = '#08090b'; g.strokeStyle = '#5c6068'; g.lineWidth = 1.2;
        g.fillRect(175, 76, 34, 15); g.strokeRect(175, 76, 34, 15);
        g.fillStyle = '#ebe8d8'; g.font = 'bold 11px monospace'; g.textAlign = 'center';
        g.fillText(String(D.kmh).padStart(3, '0'), 192, 84);
        vfInstrDialNeedle(g, 192, 64, 54, Math.min(1, D.kmh / 240), 135, 405, '#f44418', 2.2);
        // 3 bottom aux dial needles
        vfInstrDialNeedle(g, 45, 192, 35, 0.35 + 0.4 * D.rpmFrac, 150, 390, '#f44418', 1.6);
        vfInstrDialNeedle(g, 128, 192, 35, Math.min(1, Math.max(0.2, (D.tyrC - 20) / 100)), 150, 390, '#f44418', 1.6);
        vfInstrDialNeedle(g, 211, 192, 35, D.tank / 100, 150, 390, '#f44418', 1.6);
      } else if (col === 2 && row === 2) {
        // F1 Steering-Wheel LCD (preserves surrounding buttons/rotaries; v2.0.32 aspect pre-compensated 1.34:1)
        const f1Asp = 1.34;
        g.save();
        g.translate(128, 0); g.scale(1 / f1Asp, 1); g.translate(-128, 0);
        g.fillStyle = '#101216'; g.fillRect(29, 19, 198, 16);
        const lit = Math.round(D.rpmFrac * 15);
        for (let i = 0; i < 15; i++) {
          g.fillStyle = i < lit ? (i < 6 ? '#28e16e' : i < 11 ? '#ff2d23' : '#46a5ff') : '#242933';
          g.beginPath(); g.arc(40 + i * 12.57, 27, 4.4, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = '#08101a'; g.strokeStyle = '#788291'; g.lineWidth = 3.5;
        g.fillRect(29, 46, 198, 88); g.strokeRect(29, 46, 198, 88);
        g.fillStyle = '#ffffff'; g.font = 'bold 34px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const f1g = (D.gear === 'N' || D.gear === 'R') ? (' ' + D.gear) : ('G' + D.gear);
        g.fillText(f1g + '  ' + String(D.kmh).padStart(3, ' '), 128, 70);
        g.fillStyle = '#2de1ff'; g.font = 'bold 15px monospace';
        g.fillText('RPM ' + (D.rpm / 1000).toFixed(1) + 'k  ' + D.deltaTxt, 128, 98);
        g.fillStyle = '#ffcd23'; g.font = 'bold 14px monospace';
        g.fillText('T:' + D.tyrC + '°  F:' + D.fuelL + 'L', 128, 119);
        g.restore();
      }
    } else {
      // Aircraft & Helicopter live avionics
      const F = (typeof VF !== 'undefined' && VF.flug) || {};
      const spdKmh = VF.flieger
        ? Math.round((VF.flugTempo || 0) * 3.6 / (100 * TRACK_UNITS_PER_CM))
        : Math.round(Math.hypot(F.vx || 0, F.vy || 0) * 3.6 / (100 * TRACK_UNITS_PER_CM));
      const spdKts = Math.round(spdKmh * 0.539957);
      const altCm = Math.max(0, Math.round((VF.z || 0) / TRACK_UNITS_PER_CM));
      const gasPct = Math.round(100 * Math.max(0, Math.min(1, VF.heliModell ? (F.collective || 0) : ((F.F && F.F.gasHalt) || F.throttle || 0))));
      const pit = (VF.pitch || 0) * 57.2958;
      const rol = (VF.roll || 0);
      const hdg = ((Math.round(VF.h || 0) % 360) + 360) % 360;
      const drawHorizon = (cx, cy, w, h) => {
        g.save();
        g.beginPath(); g.rect(cx - w / 2, cy - h / 2, w, h); g.clip();
        g.translate(cx, cy);
        g.rotate(-rol);
        const py = Math.max(-h * 0.45, Math.min(h * 0.45, pit * 1.4));
        g.fillStyle = '#1a66b8'; g.fillRect(-w, -h * 1.5 + py, w * 2, h * 1.5);
        g.fillStyle = '#764822'; g.fillRect(-w, py, w * 2, h * 1.5);
        g.strokeStyle = '#ffffff'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-w, py); g.lineTo(w, py); g.stroke();
        g.restore();
        g.strokeStyle = '#ffa21c'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - w * 0.25, cy); g.lineTo(cx - 5, cy); g.moveTo(cx + 5, cy); g.lineTo(cx + w * 0.25, cy); g.stroke();
      };
      if (col === 2 && row === 2) {
        // Jet Green Additive HUD (pure black background; v2.0.32 aspect pre-compensated 1.25:1)
        g.fillStyle = '#000000'; g.fillRect(0, 0, S, S);
        g.save();
        g.translate(128, 0); g.scale(1 / 1.25, 1); g.translate(-128, 0);
        g.strokeStyle = '#80ffac'; g.fillStyle = '#80ffac'; g.lineWidth = 2.8;
        g.beginPath(); g.moveTo(46, 29); g.lineTo(210, 29); g.stroke();
        g.font = 'bold 13px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(hdg).padStart(3, '0'), 128, 18);
        g.save(); g.translate(128, 128); g.rotate(-rol);
        const py = Math.max(-45, Math.min(45, pit * 1.5));
        g.beginPath(); g.moveTo(-66, py); g.lineTo(-16, py); g.moveTo(16, py); g.lineTo(66, py); g.stroke();
        g.restore();
        g.strokeRect(-14, 114, 56, 28); g.font = 'bold 16px monospace';
        g.fillText(String(spdKmh), 14, 128);
        g.strokeRect(214, 114, 56, 28);
        g.fillText(String(altCm), 242, 128);
        g.font = 'bold 12px monospace';
        g.fillText('THR ' + gasPct + '%', 128, 228);
        g.restore();
      } else if (col === 3 && row === 2) {
        // Jet MFD TL=PFD, TR=SYS
        g.fillStyle = '#08101a'; g.fillRect(4, 4, 120, 120);
        drawHorizon(64, 58, 74, 72);
        g.fillStyle = '#48f58a'; g.font = 'bold 10px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('HDG ' + String(hdg).padStart(3, '0'), 64, 13);
        g.fillStyle = '#080c12'; g.fillRect(6, 50, 22, 16); g.fillRect(100, 50, 22, 16);
        g.fillStyle = '#48f58a'; g.font = 'bold 9px monospace';
        g.fillText(String(spdKmh), 17, 58); g.fillText(String(altCm), 111, 58);
        g.fillStyle = '#0a161a'; g.fillRect(136, 98, 112, 22);
        g.fillStyle = '#ffd238'; g.font = 'bold 10px monospace';
        g.fillText('THR ' + gasPct + '%  ALT ' + altCm, 192, 109);
      } else if (col === 2 && row === 3) {
        // H135 Helionix TL=FND
        g.fillStyle = '#081018'; g.fillRect(4, 4, 120, 120);
        drawHorizon(64, 46, 74, 54);
        g.fillStyle = '#48e4ff'; g.font = 'bold 10px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('FND  HDG ' + String(hdg).padStart(3, '0'), 64, 11);
        g.fillStyle = '#060c12'; g.fillRect(6, 39, 21, 15); g.fillRect(101, 39, 21, 15);
        g.fillStyle = '#48f588'; g.font = 'bold 9px monospace';
        g.fillText(String(spdKmh), 16, 46); g.fillText(String(altCm), 111, 46);
        g.fillStyle = '#0a141c'; g.fillRect(6, 78, 116, 42);
        g.fillStyle = '#48f588'; g.font = 'bold 10px monospace'; g.textAlign = 'left';
        g.fillText('COL ' + gasPct + '%  NR 100%', 12, 92);
        g.fillStyle = '#ffd434';
        g.fillText('ALT ' + altCm + 'cm  ' + spdKmh + 'km/h', 12, 108);
      } else if (col === 0 && row === 2) {
        // P-51D 6-pack
        vfInstrDialNeedle(g, 44, 46, 36, Math.min(1, spdKmh / 220), 135, 405, '#f8f6ec', 1.7);
        drawHorizon(128, 46, 62, 62);
        vfInstrDialNeedle(g, 212, 46, 36, (altCm % 1000) / 1000, -90, 270, '#f8f6ec', 1.7);
        vfInstrDialNeedle(g, 44, 136, 36, gasPct / 100, 135, 405, '#f8f6ec', 1.7);
        vfInstrDialNeedle(g, 128, 136, 36, Math.min(1, 0.2 + gasPct * 0.008), 135, 405, '#f8f6ec', 1.7);
      } else if (col === 0 && row === 3) {
        // Extra-330SC 2x2 dials
        vfInstrDialNeedle(g, 64, 64, 52, Math.min(1, spdKts / 180), 135, 405, '#f8f6ec', 2.0);
        vfInstrDialNeedle(g, 192, 64, 52, Math.max(0, Math.min(1, 0.5 + pit / 90)), 135, 405, '#f8f6ec', 2.0);
        vfInstrDialNeedle(g, 64, 192, 52, (altCm % 1000) / 1000, -90, 270, '#f8f6ec', 2.0);
        vfInstrDialNeedle(g, 192, 192, 52, gasPct / 100, 135, 405, '#f8f6ec', 2.0);
      } else if (col === 1 && row === 3) {
        // Trainer 2x2 cream dials
        vfInstrDialNeedle(g, 64, 64, 52, Math.min(1, spdKts / 120), 135, 405, '#d02218', 2.0);
        vfInstrDialNeedle(g, 192, 64, 52, hdg / 360, -90, 270, '#d02218', 2.0);
        vfInstrDialNeedle(g, 64, 192, 52, gasPct / 100, 135, 405, '#d02218', 2.0);
        vfInstrDialNeedle(g, 192, 192, 52, (altCm % 1000) / 1000, -90, 270, '#d02218', 2.0);
      }
    }
    g.restore();
  }

  function vfCockpitInstrTex(gl, C) {
    if (!gl || !C || !C.meta) return null;
    const url = C.meta.atlas || 'img/autos/vr_cockpit_atlas.webp';
    const aircraft = url.indexOf('aircraft') >= 0;
    const E = vfInstrEntry(gl, url);
    if (!E.ready) return null;
    if (!E.seeded) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, E.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, E.baseCv);
      E.seeded = true;
      E.lastAt = 0;
      E.tileKey = Object.create(null);
    }
    const now = performance.now();
    // v2.1.72 (Cockpit-Leistung): nur tatsaechlich vom Auto genutzte Kacheln mit eigenem Dirty-Key aktualisieren (~80 % weniger Canvas-/Upload-Last!).
    const minMs = (typeof vfU3IstIgpu === 'function' && vfU3IstIgpu(gl)) ? 95 : 66;
    if (E.lastAt && now - E.lastAt < minMs) return E.tex;
    E.lastAt = now;
    const D = aircraft ? null : vfInstrCarData();
    const allTiles = aircraft
      ? [[0, 2], [2, 2], [3, 2], [0, 3], [1, 3], [2, 3]]
      : [[1, 2], [0, 2], [3, 2], [1, 3], [2, 2]];
    const tiles = (C.dynTiles && C.dynTiles.length) ? C.dynTiles : allTiles;
    const tileKeyFuer = (col, row) => {
      if (aircraft) return [Math.round(VF.z || 0), Math.round(VF.flugTempo || 0), Math.round((VF.pitch || 0) * 20), Math.round((VF.roll || 0) * 20), Math.round(VF.h || 0), Math.round(((VF.flug && VF.flug.collective) || 0) * 100)].join('|');
      const rQ = Math.round(D.rpmFrac * 36);
      if (col === 1 && row === 2) return [D.kmh, D.gear, rQ, D.tyrC, D.fuelL, D.tc, D.abs, D.tcA ? 1 : 0, D.absA ? 1 : 0].join('|');
      if (col === 0 && row === 2) return [D.kmh, D.gear, rQ, D.tyrC, Math.round(D.boost * 20)].join('|');
      if (col === 3 && row === 2) return [D.kmh, Math.round(D.distKm * 100), D.zTxt].join('|');
      if (col === 1 && row === 3) return [D.kmh, D.gear, rQ, D.tyrC, Math.round(D.tank)].join('|');
      return [D.kmh, D.gear, rQ, D.tyrC, D.fuelL, D.zTxt, D.deltaTxt].join('|');
    };
    let bound = false;
    const startIdx = (E.cursor || 0) % tiles.length;
    let uploads = 0;
    const maxUp = tiles.length <= 2 ? 1 : 2;
    for (let step = 0; step < tiles.length && uploads < maxUp; step++) {
      const idx = (startIdx + step) % tiles.length;
      const col = tiles[idx][0], row = tiles[idx][1], tk = col + ',' + row;
      const tKey = tileKeyFuer(col, row);
      if (E.tileKey[tk] === tKey) continue;
      E.tileKey[tk] = tKey;
      if (!bound) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.bindTexture(gl.TEXTURE_2D, E.tex);
        bound = true;
      }
      vfInstrDrawTile(E, col, row, aircraft, D);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, col * VF_INSTR_TILE, row * VF_INSTR_TILE, gl.RGBA, gl.UNSIGNED_BYTE, E.tileCv);
      uploads++;
      E.cursor = (idx + 1) % tiles.length;
    }
    return E.tex;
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
        if (typeof VF !== 'undefined' && VF.gl && VF.gl !== gl) { M.vrCockpit = undefined; return; }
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
        const atlasUrl = meta.atlas || 'img/autos/vr_cockpit_atlas.webp';
        const tex = vfVrAtlasTextur(gl, atlasUrl);
        const texN = meta.atlas_n ? vfVrAtlasTextur(gl, meta.atlas_n) : null;
        // v2.0.53: Instrumenten-Basisbild gleich vorab laden, damit der erste Cockpit-Frame ohne Nachlade-Ruckler erscheint.
        if (typeof vfInstrEntry === 'function') vfInstrEntry(gl, atlasUrl);
        const texMap = Object.create(null);
        const teile = meta.teile || [];
        const aircraftAtlas = atlasUrl.indexOf('aircraft') >= 0;
        const validTiles = aircraftAtlas ? ['0,2', '2,2', '3,2', '0,3', '1,3', '2,3'] : ['1,2', '0,2', '3,2', '1,3', '2,2'];
        const tileSet = Object.create(null);
        const dynTiles = [];
        let hatSpiegel = false;
        const nVerts = Math.floor(ecken.length / 8);
        for (let i = 0; i < teile.length; i++) {
          const tp = teile[i];
          if (!tp) continue;
          const tn = tp.tex;
          if (tn && !texMap[tn]) {
            const url = (tn.indexOf('/') >= 0) ? tn : (pfad + tn);
            texMap[tn] = vfVrAtlasTextur(gl, url);
          }
          if (/^spiegel_/.test(tp.rolle || '')) hatSpiegel = true;
          // v2.1.72: Einmalig UVs der aktiven Instrumenten-Teile lesen -> nur die 1-2 genutzten Atlas-Kacheln neu zeichnen!
          if (!tn && (tp.rolle === 'cockpit_emissive' || tp.rolle === 'cockpit_hud' || tp.rolle === 'cockpit_shift')) {
            const e0 = tp.ecke0 || 0, i0 = tp.index0 || 0, iEnd = Math.min(indizes.length, i0 + (tp.indizes || 0));
            const stride = Math.max(1, Math.floor((iEnd - i0) / 180));
            for (let k = i0; k < iEnd; k += stride) {
              const vi = e0 + indizes[k];
              if (vi < 0 || vi >= nVerts) continue;
              const u = ecken[vi * 8 + 6], v = ecken[vi * 8 + 7];
              const col = Math.max(0, Math.min(3, Math.floor((((u % 1) + 1) % 1) * 4)));
              const row = Math.max(0, Math.min(3, Math.floor((((v % 1) + 1) % 1) * 4)));
              const tk = col + ',' + row;
              if (!tileSet[tk] && validTiles.indexOf(tk) >= 0) { tileSet[tk] = true; dynTiles.push([col, row]); }
            }
          }
        }
        // v2.1.72: Statische Cockpit-Teile gleicher (gruppe, rolle, tex, rough) in 1 gemeinsamen IBO buendeln (halbiert Drawcalls & VAOs!).
        let drawTeile = teile, drawIbo = ibo, useU32 = false;
        const gl2Ck = typeof vfGlIst2 === 'function' && vfGlIst2(gl);
        if (teile.length > 4 && (nVerts <= 65535 || gl2Ck)) {
          const buckets = new Map();
          const ordered = [];
          for (let i = 0; i < teile.length; i++) {
            const tp = teile[i];
            if (!tp || !tp.indizes) continue;
            const bKey = [tp.gruppe || '', tp.rolle || '', tp.tex || '', tp.rough !== undefined ? Math.round(tp.rough * 20) : -1].join('|');
            let b = buckets.get(bKey);
            if (!b) { b = { proto: tp, list: [], count: 0 }; buckets.set(bKey, b); ordered.push(b); }
            b.list.push(tp); b.count += tp.indizes;
          }
          if (ordered.length < teile.length) {
            let totalIdx = 0;
            for (const b of ordered) totalIdx += b.count;
            useU32 = nVerts > 65535;
            const merged = useU32 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);
            const batched = [];
            let off = 0;
            for (const b of ordered) {
              const idx0 = off;
              for (const tp of b.list) {
                const e0 = tp.ecke0 || 0, s0 = tp.index0 || 0, cnt = tp.indizes || 0;
                for (let k = 0; k < cnt; k++) merged[off++] = e0 + indizes[s0 + k];
              }
              batched.push({ gruppe: b.proto.gruppe, rolle: b.proto.rolle, tex: b.proto.tex, rough: b.proto.rough, ecke0: 0, index0: idx0, indizes: b.count });
            }
            const mIbo = gl.createBuffer();
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mIbo);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, merged, gl.STATIC_DRAW);
            gl.deleteBuffer(ibo);
            drawIbo = mIbo;
            drawTeile = batched;
          }
        }
        M.vrCockpit = { meta, vbo, ibo: drawIbo, tex, texN, texMap, teile: drawTeile, dynTiles, hatSpiegel, useU32 };
      });
    }).catch(() => { M.vrCockpit = false; });
  }

  function vfVrCutoutFuer(M) {
    if (!M || (M.meta && M.meta.motorrad)) return null;
    const ck = M && M.vrCockpit && typeof M.vrCockpit === 'object' && M.vrCockpit.meta;
    if (ck && Array.isArray(ck.vr_cut) && ck.vr_cut.length === 4) return ck.vr_cut;
    if (M.glasTeile && M.glasTeile.length > 0) return null;
    const hb = M.meta && M.meta.haube;
    const eyeY = (ck && ck.vr_eye && ck.vr_eye[1]) || ((hb && hb.hoch) || 0.96);
    if (ck && ck.cutout_win && Array.isArray(ck.cutout_win.min) && Array.isArray(ck.cutout_win.max)) {
      return [Math.min(-1.6, ck.cutout_win.min[2]), Math.min(ck.cutout_win.min[1], eyeY - 0.14), ck.cutout_win.max[2], 1];
    }
    const zMax = ((hb && hb.vor) || 0.85) + 0.14;
    const yMin = Math.max(0.55, eyeY - 0.30);
    return [-1.6, yMin, zMax, 1];
  }

  const VF_CK_TINT_SHIFT_HI = [1.0, 0.25, 0.12];
  const VF_CK_TINT_SHIFT_MID = [0.25, 0.95, 0.35];
  const VF_CK_TINT_EMIS_U3 = [0.66, 0.68, 0.70];
  const VF_CK_TINT_EMIS_STD = [0.96, 0.98, 1.0];
  const VF_CK_TINT_MIR_U3 = [0.65, 0.67, 0.69];
  const VF_CK_TINT_MIR_OFF = [0.16, 0.20, 0.24];
  const VF_CK_TINT_HUD_U3 = [0.72, 0.76, 0.72];

  function vfVrCockpitMalen(gl, T, M, aufbau, lenkWinkel, setze, resetCache) {
    const C = M && M.vrCockpit;
    if (!C || typeof C !== 'object' || !C.vbo || !C.ibo || !C.tex) return;
    const teile = C.teile;
    if (!teile || !teile.length) return;
    const lr = C.meta && C.meta.lenkrad;
    let radM = aufbau;
    if (M && M.meta && M.meta.motorrad) {
      // 1:1 Synchronisation des VR-Motorradlenkers mit realer Lenkkopf-Drehung (forkSteer) + Gabeltauchen (forkDive)!
      if (M.motoForkW) {
        radM = M.motoForkW;
      } else if (M.meta.moto && Array.isArray(M.meta.moto.steerHead)) {
        const sh = M.meta.moto.steerHead, rake = (M.meta.moto.rakeDeg || 26) * Math.PI / 180;
        const headA = (typeof VF !== 'undefined' && VF.moto) ? ((VF.moto.steerHead || 0) + (VF.moto.crossUp || 0)) : (lenkWinkel || 0);
        radM = vfKette(aufbau, vfT(sh[0], sh[1], sh[2]), vfRx(-rake), vfRy(-headA), vfRx(rake), vfT(-sh[0], -sh[1], -sh[2]));
      }
    } else if (lr && lr.pivot) {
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
    const u3 = typeof VF !== 'undefined' && !!VF.u3;
    const dynTex = vfCockpitInstrTex(gl, C);
    const uLoc = T && T.u;
    if (uLoc && uLoc.ckPass) gl.uniform1f(uLoc.ckPass, 1);
    if (uLoc && uLoc.pbrOrmAn) gl.uniform1f(uLoc.pbrOrmAn, 0);
    if (uLoc && uLoc.uBremsGlut) gl.uniform1f(uLoc.uBremsGlut, 0);
    const hasCkNm = !!(uLoc && uLoc.ckNm && uLoc.ckNmAn && C.texN);
    if (hasCkNm) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, C.texN);
      gl.uniform1i(uLoc.ckNm, 5);
    }
    let lastNmAn = -1;
    gl.activeTexture(gl.TEXTURE0);
    const gl2 = vfGlIst2(gl);
    const attrKey = gl2 ? (((T.ap & 63) << 12) | ((T.an & 63) << 6) | (T.auv & 63)) : 0;
    let cVao = null;
    if (!gl2) {
      gl.bindBuffer(gl.ARRAY_BUFFER, C.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, C.ibo);
    }
    let lastTex = null;
    const cull = gl.isEnabled(gl.CULL_FACE);
    if (cull) gl.disable(gl.CULL_FACE);
    for (let i = 0; i < teile.length; i++) {
      const t = teile[i];
      const e0 = t.ecke0 || 0;
      const useDyn = !t.tex && (t.rolle === 'cockpit_emissive' || t.rolle === 'cockpit_hud' || t.rolle === 'cockpit_shift');
      let tx = (t.tex && C.texMap && C.texMap[t.tex]) ? C.texMap[t.tex] : (useDyn && dynTex ? dynTex : C.tex);
      let emis = t.rolle === 'cockpit_hud' ? 1.15
        : t.rolle === 'cockpit_shift' ? (rpmFrac > 0.78 ? 1.8 : 0.12) : 0;
      let tint = t.rolle === 'cockpit_shift' && rpmFrac > 0.90 ? VF_CK_TINT_SHIFT_HI
        : t.rolle === 'cockpit_shift' && rpmFrac > 0.78 ? VF_CK_TINT_SHIFT_MID : VF_WEISS;
      let klar = t.rough !== undefined ? Math.max(0.04, Math.min(0.45, (1 - t.rough) * 0.4)) : 0.12;
      let am = 0, hell = 1;
      const isHud = t.rolle === 'cockpit_hud';
      if (t.rolle === 'cockpit_emissive') {
        emis = 0.0; am = 1; hell = 0; tint = u3 ? VF_CK_TINT_EMIS_U3 : VF_CK_TINT_EMIS_STD; klar = 0.03;
      } else if (t.rolle === 'spiegel_l' || t.rolle === 'spiegel_r' || t.rolle === 'spiegel_m') {
        const sk = t.rolle === 'spiegel_l' ? 'L' : t.rolle === 'spiegel_r' ? 'R' : 'M';
        const S = cs && cs[sk];
        if (S && S.ready && S.tex) {
          tx = S.tex; emis = 0.0; am = 1; hell = 0; tint = u3 ? VF_CK_TINT_MIR_U3 : VF_CK_TINT_EMIS_STD; klar = 0.04;
        } else {
          emis = 0.0; am = 0; hell = 1; tint = VF_CK_TINT_MIR_OFF; klar = 0.04;
        }
      } else if (isHud) {
        am = 1; hell = 0; klar = 0.0; tint = u3 ? VF_CK_TINT_HUD_U3 : VF_WEISS;
      }
      if (lastTex !== tx) { gl.bindTexture(gl.TEXTURE_2D, tx); lastTex = tx; }
      if (hasCkNm) {
        const nmOn = (!t.tex && t.rolle === 'cockpit') ? 1 : 0;
        if (nmOn !== lastNmAn) { gl.uniform1f(uLoc.ckNmAn, nmOn); lastNmAn = nmOn; }
      }
      if (gl2) {
        const vKey = e0 * 262144 + attrKey;
        let vao = C.__vaos && C.__vaosGl === gl ? C.__vaos.get(vKey) : null;
        if (!vao) {
          vao = vfGl2VaoHolen(gl, C, vKey, () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, C.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, C.ibo);
            gl.enableVertexAttribArray(T.ap); gl.vertexAttribPointer(T.ap, 3, gl.FLOAT, false, 32, e0 * 32);
            gl.enableVertexAttribArray(T.an); gl.vertexAttribPointer(T.an, 3, gl.FLOAT, false, 32, e0 * 32 + 12);
            gl.enableVertexAttribArray(T.auv); gl.vertexAttribPointer(T.auv, 2, gl.FLOAT, false, 32, e0 * 32 + 24);
          });
          cVao = vao;
        } else if (cVao !== vao) {
          gl.bindVertexArray(vao);
          cVao = vao;
        }
      } else {
        gl.vertexAttribPointer(T.ap, 3, gl.FLOAT, false, 32, e0 * 32);
        gl.vertexAttribPointer(T.an, 3, gl.FLOAT, false, 32, e0 * 32 + 12);
        gl.vertexAttribPointer(T.auv, 2, gl.FLOAT, false, 32, e0 * 32 + 24);
      }
      const mat = t.gruppe === 'lenkrad' ? radM
        : t.gruppe === 'knueppel' ? knueppelM
        : t.gruppe === 'schub' ? schubM
        : t.gruppe === 'pedale' ? pedaleM : aufbau;
      const idxTyp = C.useU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      const idxB = C.useU32 ? 4 : 2;
      if (isHud) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        setze(mat, tint, emis, 1, am, hell, klar, 0, 0);
        gl.drawElements(gl.TRIANGLES, t.indizes, idxTyp, t.index0 * idxB);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      } else {
        setze(mat, tint, emis, 1, am, hell, klar, 0, 0);
        gl.drawElements(gl.TRIANGLES, t.indizes, idxTyp, t.index0 * idxB);
      }
    }
    if (hasCkNm) {
      gl.uniform1f(uLoc.ckNmAn, 0);
      gl.uniform1i(uLoc.ckNm, 4);
    }
    if (uLoc && uLoc.ckPass) gl.uniform1f(uLoc.ckPass, 0);
    if (cVao) vfGl2VaoEnde(gl);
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

  function vfVrHudModel(vr) {
    const isTisch = VF_VR_MODI[vr.modus] === 'tisch';
    if (!isTisch && VF.moto) {
      return vfKette(vfT(0, 0.24, -1.25), vfRx(0.14));
    }
    return isTisch
      ? vfKette(vfT(0, -0.46, -1.35), vfRx(-0.28))
      : vfKette(vfT(0, -0.34, -1.15), vfRx(-0.24));
  }

  function vfVrHudMalen(gl, vr, proj, sicht) {
    const H = vr.hud;
    if (!H || !H.prog || !H.tex || !H.vbo) return;
    const m = vfMal(proj, vfMal(sicht, vfVrHudModel(vr)));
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
    if (vfGl2VaoHolen(gl, H, vfGl2ProgId(H.prog), () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, H.vbo);
      gl.enableVertexAttribArray(H.ap); gl.vertexAttribPointer(H.ap, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(H.auv); gl.vertexAttribPointer(H.auv, 2, gl.FLOAT, false, 20, 12);
    })) {
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, H.vbo);
      gl.enableVertexAttribArray(H.ap);
      gl.enableVertexAttribArray(H.auv);
      gl.vertexAttribPointer(H.ap, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(H.auv, 2, gl.FLOAT, false, 20, 12);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disableVertexAttribArray(H.ap);
      gl.disableVertexAttribArray(H.auv);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (cull) gl.enable(gl.CULL_FACE);
  }

  // ---- OVR_multiview2 Single-Pass-Stereo Helfer (v2.0.42) ---------------------------------------
  function vfVrMvBuild(gl, buildFn, isHud) {
    gl.__mvCompile = true;
    gl.__mvHud = !!isHud;
    try {
      const res = buildFn();
      const prog = (res && res.p) ? res.p : (res && res.prog) ? res.prog : res;
      if (prog) vfGl2UboBind(gl, prog);
      return res;
    } finally {
      gl.__mvCompile = false;
      gl.__mvHud = false;
    }
  }

  function vfVrMvProgLink(gl, vs, fs, uniNames, attrNames, isHud) {
    return vfVrMvBuild(gl, () => {
      const p = gl.createProgram();
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'MV-Link');
      const u = {};
      (uniNames || []).forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
      const a = {};
      (attrNames || []).forEach((k) => { a[k] = gl.getAttribLocation(p, k); });
      return { p, u, a };
    }, isHud);
  }

  // Vereinigungs-Sichtkegel beider Augen: garantiert null Kanten-Popping im Single-Pass-Stereo.
  function vfVrCullPv(view0, view1, rig) {
    const p0 = view0.projectionMatrix, p1 = view1.projectionMatrix;
    const extT = (p) => {
      const a = Math.abs(p[0]) > 1e-4 ? p[0] : 1, b = Math.abs(p[5]) > 1e-4 ? p[5] : 1;
      const nDen = p[10] - 1, fDen = p[10] + 1;
      const near = Math.abs(nDen) > 1e-5 ? Math.max(0.02, p[14] / nDen) : 0.05;
      const far = Math.abs(fDen) > 1e-5 ? Math.max(near + 10, p[14] / fDen) : 5000;
      return { l: (p[8] - 1) / a, r: (p[8] + 1) / a, b: (p[9] - 1) / b, t: (p[9] + 1) / b, near, far };
    };
    const f0 = extT(p0), f1 = extT(p1);
    const tL = Math.min(f0.l, f1.l) * 1.04, tR = Math.max(f0.r, f1.r) * 1.04;
    const tB = Math.min(f0.b, f1.b) * 1.04, tT = Math.max(f0.t, f1.t) * 1.04;
    const near = Math.min(f0.near, f1.near), far = Math.max(f0.far, f1.far);
    const pos0 = view0.transform.position, pos1 = view1.transform.position;
    const ipd = Math.hypot(pos1.x - pos0.x, pos1.y - pos0.y, pos1.z - pos0.z);
    const back = 0.55 * ipd / Math.max(0.25, Math.min(Math.abs(tL), Math.abs(tR)));
    const s0 = view0.transform.inverse.matrix, s1 = view1.transform.inverse.matrix;
    const sichtMid = Array.from(s0);
    sichtMid[12] = 0.5 * (s0[12] + s1[12]);
    sichtMid[13] = 0.5 * (s0[13] + s1[13]);
    sichtMid[14] = 0.5 * (s0[14] + s1[14]) - back;
    const projCull = [
      2 / (tR - tL), 0, 0, 0,
      0, 2 / (tT - tB), 0, 0,
      (tR + tL) / (tR - tL), (tT + tB) / (tT - tB), -(far + near) / (far - near), -1,
      0, 0, -2 * far * near / (far - near), 0,
    ];
    const blickMid = vfMal(sichtMid, rig.worldToXr);
    const augeMid = vfVrPunkt(rig.xrToWorld, [0.5 * (pos0.x + pos1.x), 0.5 * (pos0.y + pos1.y), 0.5 * (pos0.z + pos1.z)]);
    return { pv: vfMal(projCull, blickMid), blick: blickMid, auge: augeMid };
  }

  function vfVrHimmelBasis(proj, blick) {
    const rx = blick[0], ry = blick[4], rz = blick[8];
    const ux = blick[1], uy = blick[5], uz = blick[9];
    const fx0 = -blick[2], fy0 = -blick[6], fz0 = -blick[10];
    const p0 = Math.abs(proj[0]) > 0.01 ? proj[0] : 1;
    const p5 = Math.abs(proj[5]) > 0.01 ? proj[5] : 1;
    const ox = (proj[8] || 0) / p0, oy = (proj[9] || 0) / p5;
    return {
      right: [rx, ry, rz],
      up: [ux, uy, uz],
      fwd: [fx0 + rx * ox + ux * oy, fy0 + ry * ox + uy * oy, fz0 + rz * ox + uz * oy],
      halb: [1 / Math.abs(p0), 1 / Math.abs(p5)],
    };
  }

  function vfVrHimmelMalen(gl, basis) {
    if (!VF.himmelProg || !VF.himmel) return;
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(VF.himmelProg.p);
    const z = vfTz();
    const zh = (VF.rallye && VF.rallye.fogCol) || z.horizont;
    if (basis) {
      gl.uniform3f(VF.himmelProg.right, basis.right[0], basis.right[1], basis.right[2]);
      gl.uniform3f(VF.himmelProg.up, basis.up[0], basis.up[1], basis.up[2]);
      gl.uniform3f(VF.himmelProg.fwd, basis.fwd[0], basis.fwd[1], basis.fwd[2]);
      gl.uniform2f(VF.himmelProg.halb, basis.halb[0], basis.halb[1]);
    }
    gl.uniform3f(VF.himmelProg.horizont, zh[0], zh[1], zh[2]);
    gl.uniform3f(VF.himmelProg.zenit, z.zenit[0], z.zenit[1], z.zenit[2]);
    vfHimmelWetter(gl, VF.himmelProg);
    gl.uniform1f(VF.himmelProg.zeit, (performance.now() / 1000) % 10000);
    const dunst = (VF.rallye && VF.rallye.fogCol) || VF.dunstF || z.horizont;
    gl.uniform3f(VF.himmelProg.dunst, dunst[0], dunst[1], dunst[2]);
    gl.uniform1f(VF.himmelProg.umwelt, 0);
    if (vfGl2VaoHolen(gl, VF.himmel, vfGl2ProgId(VF.himmelProg.p), () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
      gl.enableVertexAttribArray(VF.himmelProg.ap);
      gl.vertexAttribPointer(VF.himmelProg.ap, 3, gl.FLOAT, false, 12, 0);
    })) {
      gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
      gl.enableVertexAttribArray(VF.himmelProg.ap);
      gl.vertexAttribPointer(VF.himmelProg.ap, 3, gl.FLOAT, false, 12, 0);
      gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
      gl.disableVertexAttribArray(VF.himmelProg.ap);
    }
    gl.enable(gl.DEPTH_TEST);
  }

  // Stellt sicher, dass lazy-erzeugte VR-Shader bereits existieren, bevor der Multiview-Pass startet.
  function vfVrMvVorbereiten(gl) {
    if (VF.rallye && (!VF.rallye.res || VF.rallye.res.gl !== gl) && typeof vfRallyeResInit === 'function') {
      VF.rallye.res = vfRallyeResInit(gl, !!VF.grafik);
    }
    if (typeof vfMxAktiv === 'function' && vfMxAktiv() && (!VF.mx || VF.mx.gl !== gl) && typeof vfMxCompoundBauen === 'function') {
      VF.mx = vfMxCompoundBauen(gl);
    }
    if (((VF.frei && VF.frei.himmel === 'baeume') || VF.himmelRaum) && (!VF.himBaeume || VF.himBaeume.gl !== gl)) {
      try { VF.himBaeume = vfHimmelBaeumeBauen(gl); } catch (e) { VF.himBaeume = { gl, kaputt: true }; }
    }
    if (typeof vfKontaktAn === 'function' && vfKontaktAn() && VF.ultra2 === undefined && typeof vfUltra2Prog === 'function') {
      vfUltra2Prog(gl);
    }
    if (typeof vfRegenStaerke === 'function' && vfRegenStaerke() >= 0.02) {
      if (!VF.schleier) {
        try {
          const p = gl.createProgram();
          gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec2 a; varying float vy; void main(){ vy = a.y; gl_Position = vec4(a, 0.0, 1.0); }'));
          gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, 'precision mediump float; varying float vy; uniform float st;'
            + 'void main(){ gl_FragColor = vec4(mix(vec3(0.16, 0.19, 0.24), vec3(0.30, 0.35, 0.42), vy * 0.5 + 0.5), 0.38 * st); }'));
          gl.linkProgram(p);
          if (gl.getProgramParameter(p, gl.LINK_STATUS)) {
            const b = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
            VF.schleier = { p, b, a: gl.getAttribLocation(p, 'a'), st: gl.getUniformLocation(p, 'st') };
          }
        } catch (e) { /* egal */ }
      }
      if (typeof vfSchneeAktiv === 'function' && vfSchneeAktiv()) {
        if (!VF.schnee && typeof vfSchneeBauen === 'function') VF.schnee = vfSchneeBauen(gl, VF.grafik && vfWacheStufe() < 2 ? VF_SCHNEE_N.qual : VF_SCHNEE_N.perf);
      } else if (!VF.regen && typeof vfRegenBauen === 'function') {
        VF.regen = vfRegenBauen(gl, VF.grafik && vfWacheStufe() < 2 ? VF_REGEN_N.qual : VF_REGEN_N.perf);
      }
    }
  }

  // Tauscht alle aktiven VR-Shader gegen ihre OVR_multiview2-Varianten (einmal je Sitzung kompiliert).
  function vfVrMvSwap(gl, vr) {
    const P = vr.mv.progs, saved = [];
    const getOr = (key, fn) => (P[key] || (P[key] = fn()));
    const swapField = (obj, field, val) => {
      saved.push([obj, field, obj[field]]);
      obj[field] = val;
    };
    let mvMainProg = null;
    if (VF.prog) {
      const e = getOr('prog_' + vfGl2ProgId(VF.prog), () => {
        const p = vfVrMvBuild(gl, () => vfProgramm(gl));
        const loc = {
          m: gl.getUniformLocation(p, 'm'), w: gl.getUniformLocation(p, 'w'),
          nebel: gl.getUniformLocation(p, 'nebel'), alf: gl.getUniformLocation(p, 'alf'),
          sonne: gl.getUniformLocation(p, 'sonne'), dunst: gl.getUniformLocation(p, 'dunst'),
          aug: gl.getUniformLocation(p, 'aug'),
          p: gl.getAttribLocation(p, 'p'), c: gl.getAttribLocation(p, 'c'),
          pv: new Float32Array(16), w16: new Float32Array(16),
        };
        return { p, loc };
      });
      mvMainProg = e.p;
      swapField(VF, 'prog', e.p);
      swapField(VF, 'loc', e.loc);
    }
    if (VF.tprog && VF.tprog.p) {
      const mvT = getOr('tprog_' + vfGl2ProgId(VF.tprog.p), () => vfVrMvBuild(gl, () => vfProgrammTex(gl, !!VF.tprog.qual, false)));
      swapField(VF, 'tprog', mvT);
    }
    if (VF.flaeche && VF.flaeche.prog && VF.flaeche.prog.p) {
      const Fp = VF.flaeche.prog;
      const mvF = getOr('flaeche_' + vfGl2ProgId(Fp.p), () => (Fp.einfach && mvMainProg
        ? vfProgrammFlaecheEinfach(gl, mvMainProg)
        : vfVrMvBuild(gl, () => vfProgrammFlaeche(gl, !!Fp.qual, false))));
      swapField(VF.flaeche, 'prog', mvF);
    }
    if (VF.flaeche && VF.flaeche.auflage && VF.flaeche.auflage.prog && VF.flaeche.auflage.prog.p) {
      const mvA = getOr('aufl_' + vfGl2ProgId(VF.flaeche.auflage.prog.p), () => vfVrMvBuild(gl, () => vfProgrammAuflage(gl)));
      swapField(VF.flaeche.auflage, 'prog', mvA);
    }
    if (VF.himmelProg && VF.himmelProg.p) {
      const mvH = getOr('him_' + vfGl2ProgId(VF.himmelProg.p), () => vfVrMvBuild(gl, () => vfProgrammHimmel(gl)));
      swapField(VF, 'himmelProg', mvH);
    }
    if (VF.himBaeume && VF.himBaeume.p && !VF.himBaeume.kaputt) {
      const hb = getOr('himb_' + vfGl2ProgId(VF.himBaeume.p), () => vfVrMvProgLink(gl,
        'attribute vec3 p; attribute vec2 uv; uniform mat4 m; uniform vec3 aug; uniform vec3 mass; varying vec2 vuv; varying float vh;'
        + 'void main(){ vec3 q = vec3(aug.x + p.x * mass.x, p.y * mass.y + mass.z, aug.z + p.z * mass.x); gl_Position = m * vec4(q, 1.0); vuv = uv; vh = uv.y; }',
        'precision mediump float; uniform sampler2D tx; uniform vec3 nebel; uniform vec3 sonne; uniform float fuss; varying vec2 vuv; varying float vh;'
        + 'void main(){ vec4 t = texture2D(tx, vuv); if (t.a < 0.04) discard;'
        + ' float dunst = clamp(0.30 + fuss * smoothstep(0.55, 1.0, vh), 0.0, 1.0);'
        + ' vec3 c = mix(t.rgb * (0.35 + 0.65 * sonne), nebel, dunst * 0.8);'
        + ' gl_FragColor = vec4(c, t.a); }',
        ['m', 'aug', 'mass', 'tx', 'nebel', 'sonne', 'fuss'], ['p', 'uv']));
      swapField(VF.himBaeume, 'p', hb.p);
      swapField(VF.himBaeume, 'u', hb.u);
      swapField(VF.himBaeume, 'ap', hb.a.p);
      swapField(VF.himBaeume, 'auv', hb.a.uv);
    }
    if (VF.kbaumGpu && VF.kbaumGpu.prog && VF.kbaumGpu.prog.p) {
      const mvK = getOr('kbaum_' + vfGl2ProgId(VF.kbaumGpu.prog.p), () => vfVrMvBuild(gl, () => vfKbaumProgramm(gl)));
      swapField(VF.kbaumGpu, 'prog', mvK);
      if (VF.kbaum) swapField(VF.kbaum, 'prog', mvK);
    }
    if (VF.weh && VF.weh.prog && VF.weh.prog.p) {
      const mvW = getOr('weh_' + vfGl2ProgId(VF.weh.prog.p), () => vfVrMvBuild(gl, () => vfProgrammWehen(gl)));
      swapField(VF.weh, 'prog', mvW);
    }
    if (VF.ultra2 && VF.ultra2.stapel && VF.ultra2.stapel.p) {
      const st = getOr('stapel_' + vfGl2ProgId(VF.ultra2.stapel.p), () => {
        const o = vfVrMvProgLink(gl,
          'attribute vec3 p; attribute vec2 e; attribute vec4 fa; attribute vec2 ws; uniform mat4 pv; varying vec2 ve; varying vec4 vfa; varying vec2 vws;'
          + 'void main(){ ve = e; vfa = fa; vws = ws; gl_Position = pv * vec4(p, 1.0); }',
          'precision mediump float; varying vec2 ve; varying vec4 vfa; varying vec2 vws;'
          + 'void main(){ float wx = mix(1.0, 0.3 + 0.7 * (ve.y * 0.5 + 0.5), vws.y); float r = length(vec2(ve.x / wx, ve.y));'
          + ' float a = vfa.a * (1.0 - smoothstep(vws.x, 1.0, r)); if (a < 0.003) discard; gl_FragColor = vec4(vfa.rgb, a); }',
          ['pv'], ['p', 'e', 'fa', 'ws']);
        return { p: o.p, u: o.u, ap: o.a.p, ae: o.a.e, afa: o.a.fa, aws: o.a.ws };
      });
      swapField(VF.ultra2, 'stapel', st);
    }
    if (VF.rallye && VF.rallye.res) {
      const R = VF.rallye.res;
      if (R.prog && R.prog.p) {
        const mvRt = getOr('rter_' + vfGl2ProgId(R.prog.p), () => vfVrMvBuild(gl, () => vfRallyeTerrainProg(gl, !!R.prog.qual)));
        swapField(R, 'prog', mvRt);
      }
      if (R.baumProg && R.baumProg.p) {
        const mvRb = getOr('rbaum_' + vfGl2ProgId(R.baumProg.p), () => vfVrMvBuild(gl, () => vfRallyeBaumProg(gl)));
        swapField(R, 'baumProg', mvRb);
      }
    }
    if (VF.mx) {
      if (VF.mx.prog && VF.mx.prog.p && typeof vfMxTerrainProg === 'function') {
        const mvMx = getOr('mxter_' + vfGl2ProgId(VF.mx.prog.p), () => vfVrMvBuild(gl, () => vfMxTerrainProg(gl, !!VF.mx.prog.qual)));
        swapField(VF.mx, 'prog', mvMx);
      }
      if (VF.mx.propProg && VF.mx.propProg.p && typeof vfMxPropProg === 'function') {
        const mvMp = getOr('mxprp_' + vfGl2ProgId(VF.mx.propProg.p), () => vfVrMvBuild(gl, () => vfMxPropProg(gl)));
        swapField(VF.mx, 'propProg', mvMp);
      }
    }
    if (VF.regen && VF.regen.p) {
      const rg = getOr('regen_' + vfGl2ProgId(VF.regen.p), () => vfVrMvProgLink(gl,
        'attribute vec4 a; uniform mat4 m; uniform vec3 auge; uniform vec3 kasten; uniform vec3 fall; uniform vec3 strich; uniform float t;'
        + 'varying float va;'
        + 'void main(){ vec3 lo = auge - kasten * 0.5; vec3 q = a.xyz * kasten + fall * t;'
        + ' q = mod(q - lo, kasten) + lo; q -= strich * a.w;'
        + ' gl_Position = m * vec4(q, 1.0); va = 1.0 - a.w * 0.85; }',
        'precision mediump float; varying float va; uniform float staerke;'
        + 'void main(){ gl_FragColor = vec4(0.82, 0.87, 0.94, 0.62 * va * staerke); }',
        ['m', 'auge', 'kasten', 'fall', 'strich', 't', 'staerke'], ['a']));
      swapField(VF.regen, 'p', rg.p); swapField(VF.regen, 'u', rg.u); swapField(VF.regen, 'a', rg.a.a);
    }
    if (VF.schnee && VF.schnee.p) {
      const sn = getOr('schnee_' + vfGl2ProgId(VF.schnee.p), () => vfVrMvProgLink(gl,
        'attribute vec4 a; uniform mat4 m; uniform vec3 auge; uniform vec3 kasten; uniform float fall; uniform float t; uniform float px;'
        + 'varying float va;'
        + 'void main(){ vec3 lo = auge - kasten * 0.5; float ph = a.w * 6.2831;'
        + ' vec3 q = a.xyz * kasten + vec3(0.0, -fall * (0.65 + 0.7 * a.w) * t, 0.0);'
        + ' q.x += sin(t * (0.5 + a.w * 0.9) + ph * 3.0) * 1.6; q.z += cos(t * (0.4 + a.w * 0.8) + ph * 5.0) * 1.6;'
        + ' q = mod(q - lo, kasten) + lo;'
        + ' gl_Position = m * vec4(q, 1.0); float w = max(gl_Position.w, 0.5);'
        + ' gl_PointSize = clamp(px * (0.35 + 0.9 * a.w) / w, 1.5, 14.0); va = 0.55 + 0.45 * a.w; }',
        'precision mediump float; varying float va; uniform float staerke;'
        + 'void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float k = 1.0 - smoothstep(0.35, 1.0, d);'
        + ' gl_FragColor = vec4(0.96, 0.98, 1.0, 0.9 * k * va * staerke); }',
        ['m', 'auge', 'kasten', 'fall', 't', 'px', 'staerke'], ['a']));
      swapField(VF.schnee, 'p', sn.p); swapField(VF.schnee, 'u', sn.u); swapField(VF.schnee, 'a', sn.a.a);
    }
    if (VF.schleier && VF.schleier.p) {
      const sl = getOr('schl_' + vfGl2ProgId(VF.schleier.p), () => vfVrMvProgLink(gl,
        'attribute vec2 a; varying float vy; void main(){ vy = a.y; gl_Position = vec4(a, 0.0, 1.0); }',
        'precision mediump float; varying float vy; uniform float st;'
        + 'void main(){ gl_FragColor = vec4(mix(vec3(0.16, 0.19, 0.24), vec3(0.30, 0.35, 0.42), vy * 0.5 + 0.5), 0.38 * st); }',
        ['st'], ['a']));
      swapField(VF.schleier, 'p', sl.p); swapField(VF.schleier, 'st', sl.u.st); swapField(VF.schleier, 'a', sl.a.a);
    }
    if (vr.hud && vr.hud.prog) {
      const hd = getOr('hud_' + vfGl2ProgId(vr.hud.prog), () => vfVrMvProgLink(gl,
        'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv;'
        + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; }',
        'precision mediump float; varying vec2 vuv; uniform sampler2D tx;'
        + 'void main(){ gl_FragColor = texture2D(tx, vuv); }',
        ['m', 'tx'], ['p', 'uv'], true));
      swapField(vr.hud, 'prog', hd.p);
      swapField(vr.hud, 'am', hd.u.m);
      swapField(vr.hud, 'atx', hd.u.tx);
      swapField(vr.hud, 'ap', hd.a.p);
      swapField(vr.hud, 'auv', hd.a.uv);
    }
    let imSaved = null;
    if (typeof imSchildMvSwap === 'function') imSaved = imSchildMvSwap(gl, true);
    return { saved, imSaved };
  }

  function vfVrMvRestore(gl, state) {
    if (!state) return;
    if (state.imSaved && typeof imSchildMvSwap === 'function') imSchildMvSwap(gl, false, state.imSaved);
    for (let i = state.saved.length - 1; i >= 0; i--) {
      const s = state.saved[i];
      s[0][s[1]] = s[2];
    }
  }

  function vfVrMalen(frame) {
    const vr = vfVrLaeuft, gl = vr && vr.gl;
    if (!vr || !vr.ref || !vr.layerOk || !gl) return;
    if (gl.isContextLost && gl.isContextLost()) return;
    const pose = frame.getViewerPose(vr.ref);
    if (!pose) return;
    vr.letztePose = pose.transform.matrix;
    if (!vr.recenter.bereit) vfVrRecenter(vr);
    const mv = vr.mv || null;
    const layer = mv ? mv.layer : (vr.session.renderState && vr.session.renderState.baseLayer);
    if (!layer) return;
    if (!VF.himmelProg && VF.prog) { VF.himmelProg = vfProgrammHimmel(gl); VF.himmel = vfHimmel(gl); }
    const ready = VF.aktiv && !VF.laedt && VF.prog;
    if (ready && vr.modus === 0 && VF.modell && VF.modell.vrCockpit === undefined) {
      vfVrCockpitLaden(gl, VF.modell);
    }
    if (ready && VF.flieger && VF.modell && typeof vfFlugModellMatrizen === 'function') vfFlugModellMatrizen(VF.modell);
    else if (ready && VF.heliModell && VF.modell && typeof vfHeliModellMatrizen === 'function') vfHeliModellMatrizen(VF.modell);
    else if (ready && VF.modell && VF.modell.meta && VF.modell.meta.motorrad && typeof vfMotoBild === 'function') {
      if (!VF.moto && typeof vfMotoNeu === 'function') VF.moto = vfMotoNeu(VF.modell.meta.kennung);
      vfMotoBild(VF.dtBild || 0.011);
    }
    const hatMotoSpiegel = !VF.moto || !!(VF.modell && VF.modell.vrCockpit && typeof VF.modell.vrCockpit === 'object' && VF.modell.vrCockpit.meta && VF.modell.vrCockpit.meta.spiegel);
    if (ready && vr.modus === 0 && !VF.flieger && !VF.heliModell && hatMotoSpiegel && VF.modell && VF.tprog && typeof vfCockpitSpiegelPass === 'function') {
      try { vfCockpitSpiegelPass(gl); } catch (e) { /* Spiegel optional */ }
    }

    const tzH = (VF.rallye && VF.rallye.fogCol) || (typeof vfTz === 'function' ? vfTz().horizont : [0.2, 0.3, 0.45]);
    // Vor-Durchgaenge (Umgebungskarte, Schattenkarte, HUD-Textur) laufen stets in normalen 2D-Puffern (Single-View).
    VF.zielFb = mv ? null : (layer.framebuffer || null);
    try {
      if (ready) {
        const now = performance.now();
        if (VF.tprog && VF.tprog.qual && vfWacheStufe() < 1 && (!vr.umwAt || now - vr.umwAt > 3000)) {
          vr.umwAt = now;
          try { vfUmweltMalen(gl, VF.dtBild || 0.011); } catch (e) { VF.umw = null; VF.umwKaputt = true; }
        }
        if (VF.grafik && VF.schatte && VF.schatteProg && vfWacheStufe() < 1) {
          try {
            const hatRelief = !!(VF.gel || VF.rallye || VF.autobahn || (typeof vfMxAktiv === 'function' && vfMxAktiv()) || (typeof vfOwAktiv === 'function' && vfOwAktiv()));
            VF.schM = vfSchattenMatrix([VF.x, hatRelief ? vfHzSpieler().z : 0, VF.y]);
            vfSchattenPass(gl);
          } catch (e) { /* Schatten optional */ }
        }
        vfVrHudUpdate(gl, vr);
      }

      // ---- Stufe 1: WebGL 2 OVR_multiview2 Single-Pass-Stereo (beide Augen in einem Zeichenaufruf) ----
      if (mv && mv.aktiv && pose.views.length === 2) {
        let subL = null, subR = null;
        try {
          subL = mv.binding.getViewSubImage(mv.layer, pose.views[0]);
          subR = mv.binding.getViewSubImage(mv.layer, pose.views[1]);
        } catch (e) { subL = subR = null; }
        if (subL && subR && subL.colorTexture && subL.colorTexture === subR.colorTexture
            && subL.depthStencilTexture && subL.imageIndex === 0 && subR.imageIndex === 1) {
          const vp = subL.viewport;
          gl.bindFramebuffer(gl.FRAMEBUFFER, mv.fb);
          let attached = false;
          if (mv.oculus && mv.msaa >= 2 && mv.msaaOk !== false) {
            mv.oculus.framebufferTextureMultisampleMultiviewOVR(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, subL.colorTexture, 0, mv.msaa, 0, 2);
            mv.oculus.framebufferTextureMultisampleMultiviewOVR(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, subL.depthStencilTexture, 0, mv.msaa, 0, 2);
            if (mv.msaaOk === null) {
              mv.msaaOk = (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE);
              if (!mv.msaaOk) vfVrLog(vr, 'OCULUS_multiview MSAA Rueckfall auf OVR_multiview2');
            }
            attached = !!mv.msaaOk;
          }
          if (!attached) {
            mv.ext.framebufferTextureMultiviewOVR(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, subL.colorTexture, 0, 0, 2);
            mv.ext.framebufferTextureMultiviewOVR(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, subL.depthStencilTexture, 0, 0, 2);
            attached = (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE);
          }
          if (attached) {
            gl.viewport(vp.x, vp.y, vp.width, vp.height);
            gl.clearColor(tzH[0], tzH[1], tzH[2], 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            if (!ready) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
            const rig = vfVrRigMatrix(vr, VF.dtBild || 0.011);
            const v0 = pose.views[0], v1 = pose.views[1];
            const proj0 = Array.from(v0.projectionMatrix), proj1 = Array.from(v1.projectionMatrix);
            const sicht0 = Array.from(v0.transform.inverse.matrix), sicht1 = Array.from(v1.transform.inverse.matrix);
            const blick0 = vfMal(sicht0, rig.worldToXr), blick1 = vfMal(sicht1, rig.worldToXr);
            const pv0 = vfMal(proj0, blick0), pv1 = vfMal(proj1, blick1);
            const p0 = v0.transform.position, p1 = v1.transform.position;
            const aug0 = vfVrPunkt(rig.xrToWorld, [p0.x, p0.y, p0.z]);
            const aug1 = vfVrPunkt(rig.xrToWorld, [p1.x, p1.y, p1.z]);
            const hMod = vfVrHudModel(vr);
            const hud0 = vfMal(proj0, vfMal(sicht0, hMod)), hud1 = vfMal(proj1, vfMal(sicht1, hMod));
            const b0 = vfVrHimmelBasis(proj0, blick0), b1 = vfVrHimmelBasis(proj1, blick1);
            vfGl2MvUboSet(gl, pv0, pv1, hud0, hud1, aug0, aug1, b0.fwd, b1.fwd, b0.right, b1.right, b0.up, b1.up, b0.halb, b1.halb);
            const cull = vfVrCullPv(v0, v1, rig);
            vr.letzteAugen = [aug0, aug1];
            VF.augeJetzt = cull.auge;
            VF.malW = vp.width;
            VF.malH = vp.height;
            VF.zielFb = mv.fb;
            let mvSwap = null;
            try {
              vfVrMvVorbereiten(gl);
              mvSwap = vfVrMvSwap(gl, vr);
              gl.__mvPass = true;
              vfVrHimmelMalen(gl, null);
              if ((VF.frei && VF.frei.himmel === 'baeume') || VF.himmelRaum) {
                try { vfHimmelBaeumeMalen(gl, cull.pv, cull.auge); } catch (e) { VF.himBaeume = { gl, kaputt: true }; }
              }
              vfSzeneMalen(gl, cull.pv, cull.blick, cull.auge);
              try { vfRegenMalen(gl, cull.pv, cull.auge, VF.dtBild || 0.011); } catch (e) { VF.regen = null; }
              vfVrHudMalen(gl, vr, proj0, sicht0);
              mv.frames++;
              if (gl.__gl2Stats) gl.__gl2Stats.mvFrames++;
              return;
            } catch (e) {
              mv.aktiv = false;
              vfVrLog(vr, 'Multiview-Durchgang Rueckfall: ' + ((e && e.message) || e));
            } finally {
              gl.__mvPass = false;
              vfVrMvRestore(gl, mvSwap);
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            }
          } else {
            mv.aktiv = false;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            vfVrLog(vr, 'Multiview-Framebuffer unvollstaendig, Rueckfall auf 2-Augen-Stereo');
          }
        }
      }

      // ---- Stufe 2 (ProjectionLayer pro Auge) & Stufe 3 (klassisches XRWebGLLayer Stereo) ----
      if (!mv) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer || null);
        gl.clearColor(tzH[0], tzH[1], tzH[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        if (!ready) return;
      }

      const rig = ready ? vfVrRigMatrix(vr, VF.dtBild || 0.011) : null;
      vr.letzteAugen = [];
      for (let vi = 0; vi < pose.views.length; vi++) {
        const view = pose.views[vi];
        let vp;
        if (mv) {
          const sub = mv.binding.getViewSubImage(mv.layer, view);
          if (!sub || !sub.colorTexture || !sub.depthStencilTexture) continue;
          vp = sub.viewport;
          gl.bindFramebuffer(gl.FRAMEBUFFER, mv.fb);
          gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, sub.colorTexture, 0, sub.imageIndex);
          gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, sub.depthStencilTexture, 0, sub.imageIndex);
          gl.viewport(vp.x, vp.y, vp.width, vp.height);
          gl.clearColor(tzH[0], tzH[1], tzH[2], 1);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.enable(gl.DEPTH_TEST);
          VF.zielFb = mv.fb;
          if (!ready) continue;
        } else {
          vp = layer.getViewport(view);
          gl.viewport(vp.x, vp.y, vp.width, vp.height);
        }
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

        vfVrHimmelMalen(gl, vfVrHimmelBasis(proj, blick));
        if ((VF.frei && VF.frei.himmel === 'baeume') || VF.himmelRaum) {
          try { vfHimmelBaeumeMalen(gl, pv, auge); } catch (e) { VF.himBaeume = { gl, kaputt: true }; }
        }
        vfSzeneMalen(gl, pv, blick, auge);
        try { vfRegenMalen(gl, pv, auge, VF.dtBild || 0.011); } catch (e) { VF.regen = null; }
        vfVrHudMalen(gl, vr, proj, sicht);
      }
      if (mv) { mv.fallbackFrames++; gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    } finally {
      VF.zielFb = null;
    }
  }
