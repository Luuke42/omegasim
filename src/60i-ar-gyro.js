  // ==================================================================================================
  // GYRO-AR (v1.7.55, WIP) - AR ohne Marker und ohne ARCore
  // ==================================================================================================
  // v1.7.115: heisst jetzt "AR-Gyro" (die Marker-AR "AR-Ausdruck") und verfolgt die Kamera in 6 Freiheitsgraden: Drehung
  // aus dem Kreisel, Ort aus der Bodenverfolgung (60j-ar-boden.js). Der Abschnitt hier unten beschreibt den Stand 1.7.55.
  // BESTELLT (02.12.2026): "build option 1 as wip mode. Add another AR button and call them "AR with Marker" and "Gyro
  // AR"." Option 1 aus der Abschaetzung: verfolgt wird nur die DREHUNG des Handys (Lagesensor, deviceorientation: Neigung
  // gegen die Schwerkraft, Richtung relativ zum Start), keine Bewegung im Raum. Die Strecke wird einmal auf den Boden
  // gesetzt: der Blick aus der Bildmitte trifft den Boden in der eingestellten Handyhoehe darunter, dort liegt Start/Ziel,
  // und die Strecke fuehrt vom Betrachter weg. Beim Drehen und Neigen bleibt sie liegen; geht man umher, wandert sie mit
  // (ohne Kamera-Verfolgung nicht messbar) - dann "Neu platzieren". Laeuft in der App und im Browser, ohne ARCore.
  //
  // Technik wie die Marker-AR (60f-ar-marker.js): VF.marker mit gyro: true, damit alles gilt, was dort fuer AR gilt
  // (Kamerabild als Textur vfMkHintergrund, kein Nebel, keine Baeume, AR-Licht, Aufraeumen vfMkAufraeumen). Projektion
  // vfMkProjektion, Welt vfMkWelt (die Ebene des Markers ist hier der Boden), Massstab VF_MK_MASSSTAB_STORE. Nur die
  // Lage der Kamera kommt vom Sensor statt vom Marker (vfGyMalen, aufgerufen aus vfMkMalen).
  const VF_GY_HOEHE_STORE = 'omegasim-vf-gyro-hoehe';
  const VF_GY_HOEHEN = [40, 70, 100, 130, 160];   // cm: Handy ueber dem Boden (Sitzen am Boden ... Stehen)
  // Das Kamerabild ist aelter als der Sensorwert (Belichtung, Uebertragung): die Lage von vor VF_GY_VERZUG_MS passt besser
  // zum gezeigten Bild, sonst "schwimmt" die Strecke beim Drehen voraus. Schaetzwert, am Geraet zu pruefen (TESTS_OFFEN).
  const VF_GY_VERZUG_MS = 50;
  function vfGyHoehe() { try { const v = +localStorage.getItem(VF_GY_HOEHE_STORE); return VF_GY_HOEHEN.indexOf(v) >= 0 ? v : 100; } catch (e) { return 100; } }
  function vfGyMoeglich() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof window.DeviceOrientationEvent !== 'undefined'; }
  function vfGy3(A, B) {
    const o = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
    return o;
  }
  // Drehung Kamera -> Erde (3x3, zeilenweise). Erde: x Ost, y Nord, z oben (Nord nur relativ). Kamera wie in GL: x rechts,
  // y oben, Blick nach -z (die Rueckkamera schaut aus der Rueckseite). W3C: Geraet -> Erde = Rz(alpha) Rx(beta) Ry(gamma);
  // der Bildschirm ist um winkel (screen.orientation.angle) gegen das Geraet gedreht: mal Rz(-winkel).
  function vfGyDreh(al, be, ga, winkel) {
    const r = Math.PI / 180;
    const Rz = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
    const Rx = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
    const Ry = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
    return vfGy3(vfGy3(vfGy3(Rz((al || 0) * r), Rx((be || 0) * r)), Ry((ga || 0) * r)), Rz(-(winkel || 0) * r));
  }
  // Platz der Strecke fuer die Drehung C: wo der Blick aus der Bildmitte den Boden trifft (hMm unter dem Handy, Erde mm)
  // und welche Richtung vom Betrachter wegfuehrt (psi: Drehung um die Hochachse, die Blatt-oben = Fahrtrichtung am Start
  // dorthin dreht). null, solange der Blick nicht mindestens ~8 Grad nach unten geht.
  function vfGyPlatz(C, hMm) {
    const f = [-C[2], -C[5], -C[8]];   // Blick (Kamera -z) in der Erde
    if (f[2] > -0.14) return null;
    const k = Math.min(hMm / -f[2], 6000);
    // Weg vom Betrachter: waagerechter Teil von Blick plus Kamera-oben (schaut man senkrecht nach unten, traegt oben).
    const dx = f[0] + C[1], dy = f[1] + C[4], l = Math.hypot(dx, dy);
    if (l < 1e-6) return null;
    return { x: f[0] * k, y: f[1] * k, h: hMm, psi: Math.atan2(-dx / l, dy / l) };
  }
  // Lage Kamera <- Boden (mm, spaltenweise wie die Marker-Lage): Bodenpunkt X -> Erde Rz(psi) X + (x, y, -h) -> Kamera C^T.
  function vfGyPose(C, p) {
    const c = Math.cos(p.psi), s = Math.sin(p.psi);
    const Z = [c, -s, 0, s, c, 0, 0, 0, 1];
    const CT = [C[0], C[3], C[6], C[1], C[4], C[7], C[2], C[5], C[8]];
    const M = vfGy3(CT, Z), P = [p.x, p.y, -p.h];
    const t = [0, 1, 2].map((i) => CT[i * 3] * P[0] + CT[i * 3 + 1] * P[1] + CT[i * 3 + 2] * P[2]);
    return [M[0], M[3], M[6], 0, M[1], M[4], M[7], 0, M[2], M[5], M[8], 0, t[0], t[1], t[2], 1];
  }
  // Der Sensorwert zum Zeitpunkt t: linear zwischen den beiden Nachbarproben interpoliert (kurzer Winkelweg bei 360°-Sprung),
  // damit 50-Hz-Lagesensor und 60/120-Hz-Bildtakt keine Schwebungs-Treppenstufen erzeugen (v1.8.214).
  function vfGyWinkelLerp(a, b, f) {
    let d = ((b - a + 540) % 360) - 180;
    return a + d * f;
  }
  function vfGyProbe(proben, t) {
    const n = proben.length;
    if (!n) return null;
    if (t <= proben[0].t) return proben[0];
    if (t >= proben[n - 1].t) return proben[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      const p0 = proben[i];
      if (p0.t <= t) {
        const p1 = proben[i + 1], dt = p1.t - p0.t;
        if (!(dt > 0.1 && dt < 250)) return p0;
        const f = Math.max(0, Math.min(1, (t - p0.t) / dt));
        return { t, a: vfGyWinkelLerp(p0.a || 0, p1.a || 0, f), b: vfGyWinkelLerp(p0.b || 0, p1.b || 0, f), g: vfGyWinkelLerp(p0.g || 0, p1.g || 0, f) };
      }
    }
    return proben[0];
  }

  let vfGyLaeuft = false;
  async function vfGyroArStarten() {
    if (VF.aktiv || vfGyLaeuft || (typeof vfMkLaeuft !== 'undefined' && vfMkLaeuft)) return;
    if (!vfGyMoeglich()) {
      vfArMeldung(t('AR konnte nicht starten'), t('Dieses Gerät gibt kein Kamerabild an die Seite.'));
      return;
    }
    // iOS: die Erlaubnis fuer den Lagesensor muss noch in der Nutzergeste angefragt werden (vor jedem await).
    let erlaubnis = Promise.resolve('granted');
    try { if (typeof DeviceOrientationEvent.requestPermission === 'function') erlaubnis = DeviceOrientationEvent.requestPermission(); } catch (e) { /* egal */ }
    vfGyLaeuft = true;
    vfArKnopf(t('AR startet …'));
    let stream = null;
    try {
      await erlaubnis.catch(() => 'denied');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    } catch (e) {
      vfGyLaeuft = false; vfArKnopf('');
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      vfArMeldung(t('AR konnte nicht starten'), ((e && e.name) ? e.name + ': ' : '') + ((e && e.message) || String(e)) + '\n\n'
        + t('Die Kamera muss für OmegaSim erlaubt sein (Android-Einstellungen > Apps > OmegaSim bzw. Chrome > Berechtigungen > Kamera).'));
      return;
    }
    const video = document.createElement('video');
    video.className = 'vf-mk-video';
    video.playsInline = true; video.muted = true; video.autoplay = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    const mk = { gyro: true, video, stream, t0: performance.now(), proben: [], platz: null, vorschau: null, platzT: 0, bilder: 0, n: 0 };
    // v1.7.62: Bodenverfolgung (60j-ar-boden.js) im Worker, Kreisel fuer Vorhersage und Aussetzer.
    vfMkGyroStart();
    vfGyFlussWorker(mk);
    mk.oriH = (e) => {
      if (e.alpha === null && e.beta === null && e.gamma === null) return;
      mk.proben.push({ t: performance.now(), a: e.alpha || 0, b: e.beta || 0, g: e.gamma || 0 });
      if (mk.proben.length > 40) mk.proben.shift();
    };
    window.addEventListener('deviceorientation', mk.oriH);
    let ok = false;
    try { ok = (await vfArFreiVorladen()) && virtuellStarten({ marker: mk }); } catch (e) { log('Gyro-AR: ' + e.message, 'warn'); }
    // v1.7.116: ein verzoegerter Start (true, aber noch ohne Schicht) zaehlt als nicht gestartet.
    if (ok && !vfArStartEcht(() => VF.marker === mk)) ok = false;
    vfArKnopf('');
    vfGyLaeuft = false;
    if (!ok && VF.marker === mk && !VF.aktiv) VF.marker = null; // v1.7.116
    if (!ok) { window.removeEventListener('deviceorientation', mk.oriH); vfMkGyroStopp(); try { if (mk.worker) mk.worker.terminate(); } catch (e) { /* egal */ } stream.getTracks().forEach((tr) => tr.stop()); return; }
    if (VF.schicht) VF.schicht.insertBefore(video, VF.schicht.firstChild);
    video.play().catch(() => { /* autoplay: muted, sollte gehen */ });
    vfGyOberflaeche();
  }
  // Hinweis und Knoepfe: Hier platzieren / Neu platzieren, Handyhoehe, Massstab.
  function vfGyOberflaeche() {
    const sch = VF.schicht, mk = VF.marker;
    if (!sch || !mk || !mk.gyro) return;
    if (!sch.querySelector('.vf-ar-hinweis')) { const h = document.createElement('div'); h.className = 'vf-ar-hinweis'; sch.appendChild(h); }
    if (sch.querySelector('.vf-gy-platz')) return;
    // v1.7.66 BESTELLT: "die Platzierungs und Scale Knoepfe oben bei den anderen einordnen, sodass ich sie auch
    // ausblenden kann" - als Bildknoepfe in der Knopfleiste oben (vor Beenden); "Knoepfe ausblenden" blendet sie mit aus.
    const kn = sch.querySelector('.vf-knoepfe'), vor = kn && kn.querySelector('[data-vf="zu"]');
    const knopf = (klasse) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'vf-ikon vf-gy-knopf ' + klasse; return b; };
    const pl = knopf('vf-gy-platz'), ho = knopf('vf-gy-hoehe'), ms = knopf('vf-mk-massstab');
    const svg = (inhalt) => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + inhalt + '</svg>';
    const schrift = (s, gr, x) => '<text x="' + (x || 12) + '" y="' + (12 + gr * 0.36).toFixed(1) + '" text-anchor="middle" font-size="' + gr + '" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui,sans-serif">' + s + '</text>';
    const texte = () => {
      const ti = mk.platz ? t('Neu platzieren') : t('Hier platzieren');
      // Stecknadel; platziert mit Kreispfeil (neu setzen)
      pl.innerHTML = svg('<path d="M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11z" fill="none" stroke="currentColor" stroke-width="2"/>'
        + (mk.platz ? '<path d="M9.5 9.5a2.5 2.5 0 1 1 1 2" fill="none" stroke="currentColor" stroke-width="1.8"/>' : '<circle cx="12" cy="10" r="2.2" fill="currentColor"/>'));
      pl.title = ti; pl.setAttribute('aria-label', ti); pl.setAttribute('aria-pressed', mk.platz ? 'true' : 'false');
      const th = t('Handyhöhe') + ' ' + vfGyHoehe() + ' cm';
      ho.innerHTML = svg('<path d="M2.5 3v18M0.5 5l2-2 2 2M0.5 19l2 2 2-2" fill="none" stroke="currentColor" stroke-width="1.6"/>' + schrift(vfGyHoehe(), 11, 14.5));
      ho.title = th; ho.setAttribute('aria-label', th);
      const tm = t('Maßstab') + ' 1:' + Math.round(1 / vfMkMassstab());
      ms.innerHTML = svg(schrift('1:' + Math.round(1 / vfMkMassstab()), 13));
      ms.title = tm; ms.setAttribute('aria-label', tm);
    };
    pl.onclick = (e) => {
      e.stopPropagation();
      if (mk.platz) { mk.platz = null; mk.flussGesetzt = false; mk.vpose = null; mk.anz = null; mk.vC = null; mk.vposeC = null; mk.flussBehalten = false; }
      else if (mk.vorschau) { mk.platz = Object.assign({}, mk.vorschau); mk.platzT = performance.now(); mk.flussGesetzt = false; }
      texte();
    };
    ho.onclick = (e) => {
      e.stopPropagation();
      const alt = vfGyHoehe(), neu = VF_GY_HOEHEN[(VF_GY_HOEHEN.indexOf(alt) + 1) % VF_GY_HOEHEN.length];
      try { localStorage.setItem(VF_GY_HOEHE_STORE, String(neu)); } catch (err) { /* egal */ }
      // Der Bodenpunkt liegt auf demselben Blickstrahl, nur tiefer bzw. hoeher: alles mit neu/alt strecken.
      if (mk.platz) { const f = neu / alt; mk.platz.x *= f; mk.platz.y *= f; mk.platz.h = neu * 10; }
      // v1.7.62: mit Bodenverfolgung die Kamera im selben Verhaeltnis hoeher/tiefer setzen und neu anfangen.
      if (mk.anz) { const f = neu / alt, q = mk.anz.slice(); q[12] *= f; q[13] *= f; q[14] *= f; mk.anz = q; mk.flussStart = q.slice(); mk.flussBehalten = false; mk.vC = null; mk.vposeC = null; }
      texte();
    };
    ms.onclick = (e) => {
      e.stopPropagation();
      const i = VF_MK_MASSSTAEBE.indexOf(vfMkMassstab());
      try { localStorage.setItem(VF_MK_MASSSTAB_STORE, String(VF_MK_MASSSTAEBE[(i + 1) % VF_MK_MASSSTAEBE.length])); } catch (err) { /* egal */ }
      texte();
    };
    texte();
    if (kn) { for (const b of [pl, ho, ms]) kn.insertBefore(b, vor || null); }
    else { const leiste = document.createElement('div'); leiste.className = 'vf-mk-leiste vf-gy-leiste'; leiste.append(pl, ho, ms); sch.appendChild(leiste); }
  }
  // v1.7.62 (WIP): eine Zeile zur Bodenverfolgung (Punkte passend/verfolgt, Rechenzeit, Quelle der Lage).
  function vfGyDiagnose(mk, jetzt) {
    const sch = VF.schicht;
    if (!sch || (mk.diagAt && jetzt - mk.diagAt < 250)) return;
    mk.diagAt = jetzt;
    let d = sch.querySelector('.vf-mk-diag');
    if (!d) { d = document.createElement('div'); d.className = 'vf-mk-diag'; sch.appendChild(d); }
    const S = mk.fstat || {};
    const quelle = !mk.platz ? t('Lagesensor') : (mk.vpose && jetzt - mk.vposeAt < 500) ? t('Boden') : mk.anz ? t('Kreisel') : t('Lagesensor');
    d.textContent = t('Lage') + ': ' + quelle + (mk.worker ? ' · ' + t('Boden') + ' ' + (S.inl || 0) + '/' + (S.anz || 0) + ' ' + t('Punkte') + ' · ' + (S.ms || 0) + ' ms' : '')
      + (mk.fehler ? ' · ⚠ ' + String(mk.fehler).slice(0, 60) : '');
  }
  // Ein Bild der Gyro-AR (nach Loeschen und Kamerabild in vfMkMalen).
  function vfGyMalen(gl, mk, W, H, jetzt) {
    const o = vfGyProbe(mk.proben, jetzt - VF_GY_VERZUG_MS);
    const live = !!(o && jetzt - mk.proben[mk.proben.length - 1].t < 1000);
    const hin = VF.schicht && VF.schicht.querySelector('.vf-ar-hinweis');
    if (hin) {
      let text = '';
      if (!live) text = jetzt - mk.t0 > 3000 ? t('Dieses Gerät liefert keine Lagedaten. AR-Gyro braucht einen Lagesensor (Handy oder Tablet).') : t('Lagesensor startet …');
      else if (!mk.platz) text = t('Handy schräg auf den Boden richten und oben die Stecknadel („Hier platzieren“) tippen. Start/Ziel liegt in der Bildmitte.');
      else if (mk.worker && mk.verlorenSeit && jetzt - mk.verlorenSeit > 800 && jetzt - mk.platzT > 1500) text = t('Boden nicht erkannt: mehr Muster ins Bild (Teppich, Holz, Fugen) oder langsamer bewegen.');
      else if (jetzt - mk.platzT < 6000) text = mk.worker ? t('Die Strecke haftet am Boden, solange die Kamera Muster auf dem Boden sieht. Du kannst auch umhergehen.') : t('Die Strecke bleibt beim Drehen des Handys liegen. Gehst du umher, wandert sie mit: dann „Neu platzieren“.');
      hin.hidden = !text;
      if (text && hin.textContent !== text) hin.textContent = text;
    }
    if (!live) return;
    const C = vfGyDreh(o.a, o.b, o.g, vfMkBildWinkel());
    let p = mk.platz;
    if (!p) {
      // Vor dem Platzieren folgt die Strecke dem Blick (Vorschau); schaut man nicht nach unten, bleibt die letzte.
      const v = vfGyPlatz(C, vfGyHoehe() * 10);
      if (v) mk.vorschau = v;
      p = mk.vorschau;
    }
    if (!p) return;
    mk.bilder++;
    // v1.7.62: nach dem Platzieren die Bodenverfolgung - Lage aus dem ausgewerteten Bild (genau das wird gezeigt); bei
    // Aussetzern die letzte Lage mit dem Kreisel weitergedreht, erst nach 5 s wieder nur der Lagesensor.
    let pose = null;
    if (mk.platz && mk.worker) {
      if (!mk.flussGesetzt) { const s0 = vfGyPose(C, p); mk.flussStart = s0; mk.flussGesetzt = true; mk.vpose = null; mk.verlorenSeit = 0; mk.anz = s0.slice(); mk.anzT = jetzt; }
      // v1.7.66: die angezeigte Lage dreht je Bild mit dem Kreisel weiter (fluessig, auch zwischen den Bodenmessungen);
      // die Bodenverfolgung korrigiert sie (vfGyMischen). v1.7.115: auch der Kameraort wandert mit der gemessenen
      // Geschwindigkeit weiter (vfGyAnzeigeSchritt, 60j-ar-boden.js).
      vfGyAnzeigeSchritt(mk, jetzt);
      vfGyFlussTakt(mk, jetzt);
      vfGyAnzeigeLot(mk, [C[6], C[7], C[8]]);
      pose = mk.anz;
    }
    if (!pose) pose = vfGyPose(C, p);
    vfGyDiagnose(mk, jetzt);
    gl.enable(gl.DEPTH_TEST);
    const blick = vfMal(pose, vfMkWelt());
    const pv = vfMal(vfMkProjektion(mk, W, H, 20, 60000), blick);
    VF.augeJetzt = vfMkAuge(blick);
    vfSzeneMalen(gl, pv, blick, VF.augeJetzt);
  }
