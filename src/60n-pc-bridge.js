  // ============================== HYBRID PC-APP BRIDGE (v1.9.81, WIP) ==============================
  //
  // Verbindet die laufende OmegaSim-Web-App (Physik, Rallye, Bluetooth, Multiplayer, Auto-Update)
  // lokal per Loopback-WebSocket (ws://127.0.0.1:8991) mit der nativen Godot-4.8-PC-App (Vulkan Forward+
  // & OpenXR-VR). Niemals zu fremden Rechnern: es werden ausschliesslich Loopback-Adressen akzeptiert.
  const PC_BRIDGE_STORE = 'omegasim-pc-bridge';
  const PC_BRIDGE_DEFAULT_URL = 'ws://127.0.0.1:8991';
  var pcBridge = {
    aktiv: false,
    url: PC_BRIDGE_DEFAULT_URL,
    ws: null,
    verbunden: false,
    webGlSparen: true,
    rallyeGesendet: 0,
    trackGesendet: false,
    reconnTimer: null,
    reconnMs: 1000,
    sessionId: 0,
    pcInfo: null,
    autoStart: false,
  };

  function pcBridgeUrlSicher(u) {
    const s = String(u || '').trim();
    return /^ws:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?(\/[^\s]*)?$/i.test(s);
  }
  function pcBridgeAktiv() { return !!(pcBridge && pcBridge.aktiv); }
  function pcBridgeVerbunden() { return !!(pcBridge && pcBridge.verbunden && pcBridge.ws && pcBridge.ws.readyState === 1); }
  function pcBridgeWebGlSparen() {
    if (!pcBridge || !pcBridge.aktiv || !pcBridgeVerbunden() || !pcBridge.webGlSparen) return false;
    if (typeof VF !== 'undefined' && VF && (VF.ar || VF.marker || VF.vr)) return false;
    return true;
  }
  function pcBridgeSpeichern() {
    try {
      localStorage.setItem(PC_BRIDGE_STORE, JSON.stringify({
        an: !!pcBridge.aktiv,
        url: pcBridgeUrlSicher(pcBridge.url) ? pcBridge.url : PC_BRIDGE_DEFAULT_URL,
        sparen: !!pcBridge.webGlSparen,
      }));
    } catch (e) { /* privat */ }
  }
  function pcBridgeLaden() {
    try {
      const saved = JSON.parse(localStorage.getItem(PC_BRIDGE_STORE) || 'null');
      if (saved && typeof saved === 'object') {
        pcBridge.aktiv = !!saved.an;
        pcBridge.url = pcBridgeUrlSicher(saved.url) ? String(saved.url).trim() : PC_BRIDGE_DEFAULT_URL;
        if (saved.sparen !== undefined) pcBridge.webGlSparen = !!saved.sparen;
      }
    } catch (e) { /* privat */ }
    try {
      const q = new URLSearchParams(location.search).get('pc_bridge');
      if (q && pcBridgeUrlSicher(q)) {
        pcBridge.aktiv = true;
        pcBridge.url = q.trim();
        pcBridge.webGlSparen = true;
        pcBridge.autoStart = true;
      }
    } catch (e) { /* egal */ }
  }
  function pcBridgeStatusText() {
    if (!pcBridge.aktiv) return t('Nicht verbunden.');
    if (pcBridgeVerbunden()) {
      const info = pcBridge.pcInfo || {};
      const teile = [t('Verbunden mit PC-App')];
      if (info.vr) teile.push('VR');
      if (info.preset) teile.push(String(info.preset));
      if (Number.isFinite(info.fps) && info.fps > 0) teile.push(Math.round(info.fps) + ' FPS');
      return teile.join(' · ');
    }
    return t('Suche lokale PC-App …');
  }
  function pcBridgeUiSync() {
    const an = $('pc-bridge-an'), sp = $('pc-bridge-sparen'), st = $('pc-bridge-status');
    if (an) an.checked = !!pcBridge.aktiv;
    if (sp) sp.checked = !!pcBridge.webGlSparen;
    if (st) {
      st.textContent = pcBridgeStatusText();
      st.style.color = pcBridgeVerbunden() ? 'var(--good)' : '';
    }
  }
  function pcBridgeReconnPlanen() {
    if (!pcBridge.aktiv || pcBridge.reconnTimer) return;
    const ms = Math.min(8000, pcBridge.reconnMs || 1000);
    pcBridge.reconnMs = Math.min(8000, Math.round(ms * 1.5));
    pcBridge.reconnTimer = setTimeout(() => {
      pcBridge.reconnTimer = null;
      if (pcBridge.aktiv && !pcBridgeVerbunden()) pcBridgeVerbinden(pcBridge.url);
    }, ms);
  }
  function pcBridgeSenden(obj) {
    if (!pcBridgeVerbunden()) return false;
    try {
      if (typeof pcBridge.ws.bufferedAmount === 'number' && pcBridge.ws.bufferedAmount > 131072) return false;
      pcBridge.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
      return true;
    } catch (e) { return false; }
  }
  function pcBridgeTrennen() {
    pcBridge.aktiv = false;
    pcBridge.verbunden = false;
    pcBridge.pcInfo = null;
    if (pcBridge.reconnTimer) { clearTimeout(pcBridge.reconnTimer); pcBridge.reconnTimer = null; }
    if (pcBridge.ws) {
      try { pcBridge.ws.onopen = pcBridge.ws.onmessage = pcBridge.ws.onclose = pcBridge.ws.onerror = null; pcBridge.ws.close(1000, 'user'); } catch (e) { /* egal */ }
      pcBridge.ws = null;
    }
    pcBridgeUiSync();
  }
  function pcBridgeEmpfang(raw) {
    let m;
    try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello_pc') {
      pcBridge.pcInfo = { vr: !!m.vr, preset: String(m.preset || ''), fps: Number(m.fps) || 0, version: String(m.version || '') };
      pcBridgeUiSync();
      return;
    }
    if (m.t === 'cmd' && m.cmd) {
      if (m.cmd === 'cam_next' && typeof vfKameraWechseln === 'function') vfKameraWechseln();
      else if (m.cmd === 'pause' && typeof rennPauseUmschalten === 'function') rennPauseUmschalten();
      else if (m.cmd === 'exit' && typeof virtuellBeenden === 'function') virtuellBeenden();
      else if (m.cmd === 'restart' && typeof virtuellStarten === 'function') {
        const warAktiv = typeof vfAktiv === 'function' && vfAktiv();
        if (warAktiv && typeof virtuellBeenden === 'function') virtuellBeenden();
        setTimeout(() => { try { virtuellStarten(); } catch (e) { /* egal */ } }, 120);
      }
    }
  }
  function pcBridgeVerbinden(url) {
    const ziel = String(url || pcBridge.url || PC_BRIDGE_DEFAULT_URL).trim();
    if (!pcBridgeUrlSicher(ziel)) {
      pcBridge.aktiv = false;
      pcBridge.verbunden = false;
      pcBridgeUiSync();
      return false;
    }
    pcBridge.url = ziel;
    pcBridge.aktiv = true;
    if (pcBridge.reconnTimer) { clearTimeout(pcBridge.reconnTimer); pcBridge.reconnTimer = null; }
    if (pcBridge.ws) {
      try { pcBridge.ws.onopen = pcBridge.ws.onmessage = pcBridge.ws.onclose = pcBridge.ws.onerror = null; pcBridge.ws.close(1000, 'reconnect'); } catch (e) { /* egal */ }
      pcBridge.ws = null;
    }
    let ws;
    try { ws = new WebSocket(ziel); } catch (e) { pcBridge.verbunden = false; pcBridgeUiSync(); pcBridgeReconnPlanen(); return false; }
    pcBridge.ws = ws;
    ws.onopen = () => {
      if (pcBridge.ws !== ws || !pcBridge.aktiv) return;
      pcBridge.verbunden = true;
      pcBridge.reconnMs = 1000;
      pcBridgeSenden({ t: 'hello', version: (typeof TOOL_VERSION !== 'undefined' ? TOOL_VERSION : ''), edition: window.OMEGA_EDITION || 'omegasim' });
      if (typeof vfAktiv === 'function' && vfAktiv()) pcBridgeStart();
      pcBridgeUiSync();
    };
    ws.onmessage = (ev) => {
      if (pcBridge.ws !== ws || !pcBridge.aktiv) return;
      pcBridgeEmpfang(ev && ev.data);
    };
    ws.onclose = () => {
      if (pcBridge.ws === ws) pcBridge.ws = null;
      pcBridge.verbunden = false;
      pcBridge.pcInfo = null;
      pcBridgeUiSync();
      if (pcBridge.aktiv) pcBridgeReconnPlanen();
    };
    ws.onerror = () => { /* onclose plant reconnect */ };
    pcBridgeUiSync();
    return true;
  }
  function pcBridgeAktAutoId() {
    try {
      if (typeof VF !== 'undefined' && VF && VF.modell && VF.modell.meta && VF.modell.meta.kennung) return String(VF.modell.meta.kennung);
      if (typeof vfAutoWahl === 'function') return String(vfAutoWahl() || 'v5r');
    } catch (e) { /* egal */ }
    return 'v5r';
  }
  function pcBridgeTrackSenden() {
    if (!pcBridgeVerbunden() || typeof VF === 'undefined' || !VF || !VF.aktiv) return false;
    if (VF.rallye && Array.isArray(VF.rallye.pts)) {
      const P = VF.rallye.pts;
      if (pcBridge.rallyeGesendet >= P.length) return false;
      const startIdx = pcBridge.rallyeGesendet;
      const endIdx = Math.min(P.length, startIdx + 128);
      const batch = [];
      for (let i = startIdx; i < endIdx; i++) {
        const q = P[i];
        if (!q) continue;
        batch.push([
          Math.round(q.x * 100) / 100,
          Math.round(q.y * 100) / 100,
          Math.round(q.z * 100) / 100,
          Math.round((q.nx || 0) * 1000) / 1000,
          Math.round((q.ny || 0) * 1000) / 1000,
          Math.round((q.halb || 6.5) * 100) / 100,
          q.surfA | 0,
          q.surfB | 0,
          Math.round((q.blend !== undefined ? q.blend : 1) * 1000) / 1000,
          Math.round((q.camber || 0) * 10000) / 10000,
          Math.round((q.s || 0) * 100) / 100,
        ]);
      }
      if (pcBridgeSenden({ t: 'rallye_pts', sid: pcBridge.sessionId, startIdx, pts: batch })) {
        pcBridge.rallyeGesendet = endIdx;
        return true;
      }
      return false;
    }
    if (!pcBridge.trackGesendet && Array.isArray(VF.pts) && VF.pts.length >= 3) {
      const n = VF.pts.length, schritt = Math.max(1, Math.ceil(n / 600));
      const pts = [];
      for (let i = 0; i < n; i += schritt) {
        const p = VF.pts[i], nm = (VF.nrm && VF.nrm[i]) || { x: 1, y: 0 };
        if (!p) continue;
        pts.push([
          Math.round(p.x * 100) / 100,
          Math.round(p.y * 100) / 100,
          Math.round((p.z || 0) * 100) / 100,
          Math.round((nm.x || 1) * 1000) / 1000,
          Math.round((nm.y || 0) * 1000) / 1000,
        ]);
      }
      const msg = {
        t: 'track_pts',
        sid: pcBridge.sessionId,
        closed: true,
        freiId: String(VF.freiId || ''),
        halfW: typeof TRACK_HALF_W === 'number' ? TRACK_HALF_W : 6.0,
        pts,
      };
      if (pcBridgeSenden(msg)) {
        pcBridge.trackGesendet = true;
        return true;
      }
    }
    return false;
  }
  function pcBridgeStart() {
    pcBridge.sessionId = (pcBridge.sessionId || 0) + 1;
    pcBridge.rallyeGesendet = 0;
    pcBridge.trackGesendet = false;
    if (!pcBridgeVerbunden() || typeof VF === 'undefined' || !VF || !VF.aktiv) return false;
    const autoId = pcBridgeAktAutoId();
    const tz = typeof vfTz === 'function' ? vfTz() : null;
    let code = '';
    try { if (!VF.rallye && !VF.freiId && Array.isArray(VF.tiles) && VF.tiles.length >= 3) code = trackToCode(VF.tiles); } catch (e) { code = ''; }
    const msg = {
      t: 'session_start',
      sid: pcBridge.sessionId,
      mode: VF.rallye ? 'rallye' : (VF.freiId ? 'frei' : 'bahn'),
      trackId: VF.rallye ? 'rallye' : String(VF.freiId || ''),
      trackCode: String(code || '').slice(0, 400),
      auto: autoId,
      autoPath: typeof vfModellPfad === 'function' ? vfModellPfad(autoId) : ('img/autos/' + autoId + '/'),
      lack: typeof vfLack === 'function' ? (vfLack() || '') : '',
      livree: typeof vfLivree === 'function' ? (vfLivree(autoId) || '') : '',
      tz: tz && tz.id ? tz.id : 'tag',
      seed: VF.rallye ? (VF.rallye.seed || 0) : 0,
      kamera: typeof vfKameraId === 'function' ? vfKameraId() : 'verfolger',
      unitsPerM: typeof VF_EINHEITEN_JE_M === 'number' ? VF_EINHEITEN_JE_M : 1.86046,
      rallyeScale: typeof VF_RALLYE_MASSSTAB === 'number' ? VF_RALLYE_MASSSTAB : 1.845,
    };
    const ok = pcBridgeSenden(msg);
    pcBridgeTrackSenden();
    return ok;
  }
  function pcBridgeNaechsteNote() {
    if (typeof VF === 'undefined' || !VF || !VF.rallye || !Array.isArray(VF.rallye.noten)) return null;
    const s = Number(VF.rallye.s) || 0;
    for (let i = 0; i < VF.rallye.noten.length; i++) {
      const n = VF.rallye.noten[i];
      if (!n || n.sEnd < s - 6) continue;
      return {
        typ: n.typ || '',
        dir: n.dir || 0,
        grad: n.grad || 0,
        mod: n.mod || '',
        dist: Math.max(0, Math.round(n.s - s)),
        surf: n.surf || '',
        surfName: n.surfName || '',
      };
    }
    return null;
  }
  function pcBridgeFrameBauen(dt, st) {
    if (typeof VF === 'undefined' || !VF || !VF.aktiv) return null;
    const H = typeof vfHzSpieler === 'function' ? vfHzSpieler() : { z: 0, p: 0, r: 0 };
    const fe = VF.feder || { z: 0, th: 0, ph: 0 };
    const fs = typeof vfFederSicht === 'function' ? vfFederSicht() : 1;
    const autoId = pcBridgeAktAutoId();
    const pEff = ((VF.gel || VF.rallye) && VF.gelP !== undefined) ? VF.gelP : (H.p || 0);
    const rEff = ((VF.gel || VF.rallye) && VF.gelR !== undefined) ? VF.gelR : (H.r || 0);
    const out = (typeof physEngine !== 'undefined' && physEngine && physEngine.outputs) || {};
    const mix = VF.rallye && VF.rallye.lastMix;
    let cam = null;
    try {
      const k = typeof vfKamera === 'function' ? vfKamera(0) : null;
      if (k && k.auge && k.ziel) {
        cam = {
          id: typeof vfKameraId === 'function' ? vfKameraId() : 'verfolger',
          eye: k.auge.map((v) => Math.round(v * 100) / 100),
          target: k.ziel.map((v) => Math.round(v * 100) / 100),
          up: (k.oben || [0, 1, 0]).map((v) => Math.round(v * 1000) / 1000),
          fov: Math.round((k.fov || 62) * 10) / 10,
        };
      }
    } catch (e) { cam = null; }
    const npcs = [];
    if (Array.isArray(VF.npcs)) {
      for (let i = 0; i < VF.npcs.length; i++) {
        const c = VF.npcs[i];
        if (!c || c.koAus || c.derbyAus || !Number.isFinite(c.x)) continue;
        const aId = String(c.auto || 'v5r');
        const hz = typeof vfHz === 'function' ? vfHz(c.x, c.y, c.h || 0) : { z: 0 };
        npcs.push({
          id: 'n' + i,
          auto: aId,
          autoPath: typeof vfModellPfad === 'function' ? vfModellPfad(aId) : ('img/autos/' + aId + '/'),
          lack: c.lack || '',
          livree: c.livree || '',
          x: Math.round(c.x * 100) / 100,
          y: Math.round(c.y * 100) / 100,
          z: Math.round((hz.z || 0) * 100) / 100,
          h: Math.round((c.h || 0) * 100) / 100,
          kmh: Math.round((c.kmh || 0) * 10) / 10,
          steer: Math.round((c.lenkWinkel || 0) * 1000) / 1000,
          spin: Math.round((c.raddreh || 0) * 100) / 100,
          brake: !!(c.bremst),
        });
      }
    }
    const ghosts = [];
    if (typeof eoNpcWeltListe === 'function') {
      try {
        const wl = eoNpcWeltListe();
        for (let i = 0; i < wl.length; i++) {
          const g = wl[i];
          if (!g || !Number.isFinite(g.x)) continue;
          const aId = String(g.auto || 'v5r');
          ghosts.push({
            id: String(g.key || ('g' + i)),
            name: String((g.e && g.e.name) || ''),
            auto: aId,
            autoPath: typeof vfModellPfad === 'function' ? vfModellPfad(aId) : ('img/autos/' + aId + '/'),
            lack: '',
            livree: (g.e && g.e.lv) || '',
            x: Math.round(g.x * 100) / 100,
            y: Math.round(g.y * 100) / 100,
            z: 0,
            h: Math.round((g.h || 0) * 100) / 100,
            kmh: Math.round((g.kmh || 0) * 10) / 10,
          });
        }
      } catch (e) { /* egal */ }
    }
    const poller = [];
    if (VF.rallye && Array.isArray(VF.rallye.fliegPoller)) {
      for (let i = 0; i < Math.min(24, VF.rallye.fliegPoller.length); i++) {
        const pf = VF.rallye.fliegPoller[i];
        if (!pf) continue;
        poller.push([
          Math.round(pf.x * 100) / 100,
          Math.round((pf.cy !== undefined ? pf.cy : pf.y) * 100) / 100,
          Math.round(pf.z * 100) / 100,
          Math.round((pf.angX || 0) * 1000) / 1000,
          Math.round((pf.angY || 0) * 1000) / 1000,
          Math.round((pf.angZ || 0) * 1000) / 1000,
          String(pf.typ || 'leit'),
        ]);
      }
    }
    const wet = VF.rallye ? (VF.rallye.regen || 0) : (typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0);
    const snow = VF.rallye ? (VF.rallye.snowFactor || 0) * (VF.rallye.regen || 0) : 0;
    const tz = typeof vfTz === 'function' ? vfTz() : null;
    return {
      t: 'frame',
      sid: pcBridge.sessionId,
      dt: Math.round((Number(dt) || 0.016) * 10000) / 10000,
      car: {
        x: Math.round((VF.x || 0) * 1000) / 1000,
        y: Math.round((VF.y || 0) * 1000) / 1000,
        z: Math.round(((H.z || 0) + (fe.rad4 ? fe.flug * VF_EINHEITEN_JE_M : 0)) * 1000) / 1000,   // v2.0.15: im Sprung hebt das ganze Auto ab
        h: Math.round((VF.h || 0) * 100) / 100,
        pitch: Math.round(pEff * 10000) / 10000,
        roll: Math.round(rEff * 10000) / 10000,
        bPitch: Math.round((((fe.th || 0) + (VF.pitch || 0)) * fs * 0.55) * 10000) / 10000,
        bRoll: Math.round(((fe.ph || 0) * fs) * 10000) / 10000,
        bHeave: Math.round(((fe.z || 0) * fs) * 10000) / 10000,
        kmh: Math.round(((st && st.speedKmh) || 0) * 10) / 10,
        rpm: Math.round((st && st.rpm) || 0),
        gear: (st && st.currentGear) || 1,
        steer: Math.round((VF.lenkWinkel || 0) * 1000) / 1000,
        spin: Math.round((VF.raddreh || 0) * 1000) / 1000,
        gas: Math.round((Number(out.throttle) || 0) * 100) / 100,
        brake: Math.round((Number(out.brake) || 0) * 100) / 100,
        handbrake: !!(typeof VF.handbremse === 'number' && VF.handbremse > 0.3),
        headLight: typeof vfAutoLicht === 'function' ? !!vfAutoLicht(typeof headlightsOn === 'undefined' ? true : !!headlightsOn) : true,
        brakeLight: !!(out.lights && out.lights.brake),
        auto: autoId,
        autoPath: typeof vfModellPfad === 'function' ? vfModellPfad(autoId) : ('img/autos/' + autoId + '/'),
        lack: typeof vfLack === 'function' ? (vfLack() || '') : '',
        livree: typeof vfLivree === 'function' ? (vfLivree(autoId) || '') : '',
        surfId: mix ? mix.id : '',
        surfName: mix ? mix.name : '',
        wet: Math.round(wet * 100) / 100,
        snow: Math.round(snow * 100) / 100,
        slip: Math.round((Number(VF.rallyeSlip || (VF.rp && Math.abs(VF.rp.vy || 0) / Math.max(4, Math.abs(VF.rp.vx || 0))) || 0)) * 100) / 100,
        distM: VF.rallye ? Math.round((VF.rallye.distM || 0) * 10) / 10 : 0,
        rekordM: VF.rallye ? Math.round((VF.rallye.rekordM || 0) * 10) / 10 : 0,
      },
      cam,
      wx: {
        tz: tz && tz.id ? tz.id : 'tag',
        regen: Math.round(wet * 100) / 100,
        schnee: Math.round(snow * 100) / 100,
        fog: (VF.rallye && Array.isArray(VF.rallye.fogCol)) ? VF.rallye.fogCol.map((v) => Math.round(v * 1000) / 1000) : null,
      },
      note: pcBridgeNaechsteNote(),
      npcs,
      ghosts,
      poller,
    };
  }
  function pcBridgeSchritt(dt, st) {
    if (!pcBridgeVerbunden() || typeof VF === 'undefined' || !VF || !VF.aktiv) return false;
    pcBridgeTrackSenden();
    const frame = pcBridgeFrameBauen(dt, st);
    return frame ? pcBridgeSenden(frame) : false;
  }
  function pcBridgeEnde() {
    if (!pcBridgeVerbunden()) return false;
    return pcBridgeSenden({ t: 'session_end', sid: pcBridge.sessionId });
  }
  (function pcBridgeInit() {
    pcBridgeLaden();
    const an = $('pc-bridge-an'), sp = $('pc-bridge-sparen');
    if (an) {
      an.addEventListener('change', () => {
        if (an.checked) pcBridgeVerbinden(pcBridge.url);
        else pcBridgeTrennen();
        pcBridgeSpeichern();
      });
    }
    if (sp) {
      sp.addEventListener('change', () => {
        pcBridge.webGlSparen = !!sp.checked;
        pcBridgeSpeichern();
        pcBridgeUiSync();
      });
    }
    pcBridgeUiSync();
    if (pcBridge.aktiv) pcBridgeVerbinden(pcBridge.url);
  })();
