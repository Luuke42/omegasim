  // ==================================================================================================
  // MARKER-AR (v1.6.67, WIP, Prototyp) - AR ohne ARCore
  // ==================================================================================================
  // BESTELLT: "Meine Android-Version ist nicht kompatibel mit AR. Kannst du es fuer die .apk mit sceneview oder einer
  // anderen Open-Source-Software bauen?" (Samsung Galaxy A16/A41: kein ARCore - SceneView baut auf ARCore und faellt
  // damit aus.) Statt der Bodenerkennung von ARCore erkennt die App einen ausgedruckten ArUco-Marker im Kamerabild
  // (js-aruco2, lib/js-aruco2, MIT/BSD/LGPL-3, siehe LICENSE.txt dort) und berechnet daraus je Bild Lage und Neigung der
  // Kamera (POSIT). Die Strecke liegt mittig auf dem Marker; man kann um sie herumgehen, solange der Marker im Bild ist.
  // Laeuft in der App (Android-WebView, getUserMedia wie die Onboard-Kamera) und im Browser, ohne neue APK.
  //
  // Aufbau: <video> mit der Rueckkamera als Hintergrund der Schicht, darueber die durchsichtige Leinwand der virtuellen
  // Fahrt. Je Bild: Ausschnitt des Videos verkleinert (VF_MK.erkennBreite) erkennen, Pose glaetten, Projektion aus
  // dem Bildwinkel der Kamera (VF_MK.bildwinkel) passend zum angezeigten Ausschnitt (object-fit: cover), Szene zeichnen
  // (vfSzeneMalen). Marker: ar-marker-a4.svg (ARUCO_MIP_36h12 Nummer 0, schwarzes Quadrat 160 mm).
  // v1.6.71 GEMELDET: "Es funktioniert nicht. Ganz selten ploppt die Strecke als weisse Textur auf, aber ohne Auto. Sie
  // reagiert dann zu langsam, zu zuckend, und meistens wird der Marker nicht erkannt." Geaendert:
  //   - Erkennung in einem Web Worker (vfMkWorker) mit 720 statt 480 Pixeln Breite - das Bild wartet nicht mehr darauf;
  //   - das Kamerabild ist eine Textur im 3D-Bild (vfMkHintergrund), die Leinwand undurchsichtig - vorher war sie
  //     durchsichtig, und jede Flaeche mit Alpha unter 1 wurde ueber dem Video weisslich;
  //   - der Marker ist Start/Ziel (vorher die Mitte der Strecke - das Auto stand oft ausserhalb des Bildes);
  //   - von den zwei Loesungen der Lage (Kippmehrdeutigkeit bei ebenen Markern) die, die zur vorigen passt; Glaettung
  //     je nach Bewegung (ruhig: stark, schnell: schwach), Aussetzer bis 1,5 s ueberbrueckt.
  // v1.6.73 GEMELDET: "Die Strecke poppt immer noch nur ganz selten auf und ist dann eine weisse Textur. Ich sehe kein
  // Auto." Verdacht: Falscherkennungen - die Bibliothek nimmt beim Woerterbuch ARUCO_MIP_36h12 bis zu 11 falsche von 36
  // Bits hin, zufaellige Kanten im Bild galten dann als Marker 0 mit unsinniger Lage (Kamera mitten in der Strecke: weisse
  // Randsteine und Linien ganz nah, kein Auto). Jetzt hoechstens 2 falsche Bits (hamming), unplausible Lagen verworfen
  // (Marker hinter der Kamera, von hinten/kantig, naeher als 5 cm oder weiter als 8 m), Erkennung abwechselnd mit 640
  // und 400 Pixeln Breite (breiten), und eine Diagnosezeile im Bild mit gruenen Punkten an den erkannten Ecken.
  // v1.6.75 GEMELDET: "Die Strecke sieht jetzt gut aus, sie zittert aber immer noch, obwohl ich die Kamera ganz ruhig
  // halte" (1280x720, erkannt 532/1000, 130 cm). Bei 130 cm ist der Marker nur ~10 % der Bildbreite; die Ecken der
  // Bibliothek sind ganze Pixel aus einer Umrissnaeherung, und die Wechselbreiten 640/400 lieferten abwechselnd leicht
  // andere Ecken. Jetzt: eine feste Breite (960), Subpixel-Ecken (vfMkVerfeinern: Kanten im Graubild vermessen, Geraden
  // anpassen, schneiden) und ein One-Euro-Filter auf den acht Eckwerten (vfMkEinEuro: still = stark geglaettet, Bewegung
  // = folgt sofort) - beides im Worker, vor POSIT.
  const VF_MK = { id: 0, mm: 160, bildwinkel: 63, breiten: [960], hamming: 3, verlorenMs: 1500 };
  // Subpixel-Ecken: je Kante 15 Proben, je Probe die staerkste Helligkeitskante quer zur Kante (+-4 px, Parabel), Gerade
  // durch die Proben (Hauptachse), Ecke = Schnitt der Nachbarkanten. Faellt eine Ecke mehr als 3 px vom Original weg,
  // bleibt das Original. g: Graubild { width, height, data }, cs: [{x, y}] x4 im Uhrzeigersinn.
  function vfMkVerfeinern(g, cs) {
    var W = g.width, H = g.height, D = g.data;
    function I(x, y) {
      if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return -1;
      var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, o = y0 * W + x0;
      return (D[o] * (1 - fx) + D[o + 1] * fx) * (1 - fy) + (D[o + W] * (1 - fx) + D[o + W + 1] * fx) * fy;
    }
    var linien = [];
    for (var i = 0; i < 4; i++) {
      var a = cs[i], b = cs[(i + 1) % 4], dx = b.x - a.x, dy = b.y - a.y, L = Math.sqrt(dx * dx + dy * dy);
      if (L < 10) return cs;
      var nx = -dy / L, ny = dx / L, pts = [];
      for (var k = 1; k < 16; k++) {
        var tt = 0.1 + 0.8 * k / 16, px = a.x + dx * tt, py = a.y + dy * tt, gr = [], ok = true;
        for (var o = -5; o <= 5; o++) {
          var v1 = I(px + nx * (o + 0.5), py + ny * (o + 0.5)), v0 = I(px + nx * (o - 0.5), py + ny * (o - 0.5));
          if (v1 < 0 || v0 < 0) { ok = false; break; }
          gr.push(Math.abs(v1 - v0));
        }
        if (!ok) continue;
        var bi = 1;
        for (var j = 1; j < gr.length - 1; j++) if (gr[j] > gr[bi]) bi = j;
        if (gr[bi] < 12) continue;
        var den = gr[bi - 1] - 2 * gr[bi] + gr[bi + 1], off = den !== 0 ? 0.5 * (gr[bi - 1] - gr[bi + 1]) / den : 0;
        var s = (bi - 5) + Math.max(-0.5, Math.min(0.5, off));
        pts.push([px + nx * s, py + ny * s]);
      }
      if (pts.length < 6) return cs;
      var mx = 0, my = 0;
      for (var q = 0; q < pts.length; q++) { mx += pts[q][0]; my += pts[q][1]; }
      mx /= pts.length; my /= pts.length;
      var sxx = 0, sxy = 0, syy = 0;
      for (q = 0; q < pts.length; q++) { var ux = pts[q][0] - mx, uy = pts[q][1] - my; sxx += ux * ux; sxy += ux * uy; syy += uy * uy; }
      var th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      linien.push({ x: mx, y: my, dx: Math.cos(th), dy: Math.sin(th) });
    }
    var neu = [];
    for (i = 0; i < 4; i++) {
      var l1 = linien[(i + 3) % 4], l2 = linien[i];
      var det = l1.dx * (-l2.dy) - l1.dy * (-l2.dx);
      if (Math.abs(det) < 1e-6) return cs;
      var rx = l2.x - l1.x, ry = l2.y - l1.y, t1 = (rx * (-l2.dy) - ry * (-l2.dx)) / det;
      var p = { x: l1.x + l1.dx * t1, y: l1.y + l1.dy * t1 };
      if (Math.abs(p.x - cs[i].x) > 3 || Math.abs(p.y - cs[i].y) > 3) return cs;
      neu.push(p);
    }
    return neu;
  }
  // One-Euro-Filter (Casiez et al. 2012): Grenzfrequenz = min + beta * |Geschwindigkeit|. Zustand f (Objekt), t in ms,
  // p = { min, beta, dc }. Nach einer Pause (> 500 ms) beginnt er neu.
  function vfMkEuro1(f, werte, t, p) {
    if (!f.x || t - f.t > 500) { f.x = werte.slice(); f.dx = werte.map(function () { return 0; }); f.t = t; return werte.slice(); }
    var dt = Math.max(0.001, (t - f.t) / 1000);
    f.t = t;
    var al = function (fc) { var tau = 1 / (2 * Math.PI * fc); return 1 / (1 + tau / dt); };
    var raus = [];
    for (var i = 0; i < werte.length; i++) {
      var d = (werte[i] - f.x[i]) / dt;
      f.dx[i] = f.dx[i] + al(p.dc) * (d - f.dx[i]);
      var fc = p.min + p.beta * Math.abs(f.dx[i]);
      f.x[i] = f.x[i] + al(fc) * (werte[i] - f.x[i]);
      raus.push(f.x[i]);
    }
    return raus;
  }
  // Die acht Eckwerte [x0, y0, ... x3, y3] getrennt gefiltert:
  // v1.6.81 GEMELDET: "Strecke ist stabil, reagiert aber zu spaet (~30ms) nach Bewegung und zuckt dann". Bisher ein
  // Filter je Eckwert mit 1-Hz-Geschwindigkeit: er oeffnete erst ~150 ms nach Bewegungsbeginn und holte dann ruckartig
  // auf. Jetzt: die MITTE des Markers (Verschiebung im Bild = Kamerabewegung) mit einem schnellen Filter (dc 4 Hz, beta
  // 0,1) - sie folgt sofort; die FORM (Ecken relativ zur Mitte: daraus kommen Abstand und Neigung, die am staerksten
  // rauschen) mit dem bisherigen ruhigen Filter. So bleibt die Strecke still ruhig und klebt bei Bewegung am Bild.
  // Werte, die nicht acht sind, laufen durch den ruhigen Filter.
  function vfMkEinEuro(f, werte, t) {
    var RUHIG = { min: 0.8, beta: 0.04, dc: 1.0 }, SCHNELL = { min: 0.8, beta: 0.1, dc: 4.0 };
    if (werte.length !== 8) return vfMkEuro1(f, werte, t, RUHIG);
    var cx = (werte[0] + werte[2] + werte[4] + werte[6]) / 4, cy = (werte[1] + werte[3] + werte[5] + werte[7]) / 4;
    var form = werte.map(function (w, i) { return w - (i % 2 ? cy : cx); });
    var m = vfMkEuro1(f.mitte || (f.mitte = {}), [cx, cy], t, SCHNELL);
    var fo = vfMkEuro1(f.form || (f.form = {}), form, t, RUHIG);
    return fo.map(function (w, i) { return w + m[i % 2]; });
  }
  // ---- v1.7.15 (Paket 6, WIP): KREISEL ZWISCHEN DEN ERKENNUNGEN UND MEHRERE MARKER ---------------------------------------
  // BESTELLT (Liste vom 29.11.): "AR: Stabilisieren, wenn man das Handy bewegt" und "Strecke zu gross -> mehrere Marker".
  // KREISEL: die Erkennung braucht ein bis zwei Bilder; bisher zeigte das Bild deshalb das Kamerabild, aus dem die Lage
  // stammt (synchron, aber verzoegert), und zwischen Erkennungen und waehrend der 1,5-s-Ueberbrueckung stand die Lage
  // still. Jetzt dreht der Drehratensensor (devicemotion, rotationRate) die zuletzt erkannte Lage bis JETZT weiter:
  // gezeigt wird das neueste Kamerabild, die Strecke folgt jeder Drehung sofort, und Aussetzer bis 3 s werden ueberbrueckt.
  // Eine neue Erkennung (Lage zum Zeitpunkt ihres Bildes) wird mit der bis dahin weitergedrehten alten Lage gemischt.
  // Verschiebungen des Handys misst der Kreisel nicht - die kommen weiter nur aus der Erkennung.
  // Achsen: Geraet x rechts, y oben, z aus dem Schirm = GL-Kamera (Rueckkamera blickt nach -z). Im Querformat ist der
  // Schirm um screen.orientation.angle gedreht: Bildschirmachsen = Rz(Winkel) * Geraeteachsen.
  // MEHRERE MARKER: Marker 1..3 (ARUCO_MIP_36h12 Nummer 1..3) liegen in gleichen Abstaenden entlang der Strecke, mittig
  // auf der Mittellinie, Oberkante in Fahrtrichtung (wie Marker 0 am Start). Jeder erkannte Marker k liefert ueber seine
  // Lage relativ zu Marker 0 (T_k0, aus der Streckengeometrie) dieselbe Kameralage; genommen wird der groesste im Bild.
  // Sind zwei Marker zugleich zu sehen, LERNT die App ihre wirkliche Lage zueinander (T_k0 = M_k^-1 * M_0) - ungenau
  // hingelegte Blaetter fuehren dann nicht zu Spruengen beim Wechsel.
  const VF_MK_KREISEL_STORE = 'omegasim-vf-ar-kreisel';
  const VF_MK_ANZAHL_STORE = 'omegasim-vf-ar-marker';
  const VF_MK_HALT_KREISEL_MS = 3000;
  function vfMkKreiselAn() { try { return localStorage.getItem(VF_MK_KREISEL_STORE) !== 'aus'; } catch (e) { return true; } }
  function vfMkAnzahl() { try { const n = +localStorage.getItem(VF_MK_ANZAHL_STORE); return n >= 1 && n <= 4 ? Math.round(n) : 1; } catch (e) { return 1; } }
  const vfMkGyro = { proben: [], h: null };
  function vfMkBildWinkel() {
    const a = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (typeof window.orientation === 'number' ? window.orientation : 0);
    return ((a % 360) + 360) % 360;
  }
  // Eine Probe: Drehrate in Grad/s um die Geraeteachsen x (beta), y (gamma), z (alpha) -> rad/s in Bildschirmachsen.
  function vfMkGyroProbe(t, bx, gy, az, winkel) {
    const a = (winkel === undefined ? vfMkBildWinkel() : winkel) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), k = Math.PI / 180;
    vfMkGyro.proben.push({ t, w: [(c * bx - s * gy) * k, (s * bx + c * gy) * k, az * k] });
    while (vfMkGyro.proben.length && t - vfMkGyro.proben[0].t > 4000) vfMkGyro.proben.shift();
  }
  function vfMkGyroStart() {
    if (vfMkGyro.h) return;
    vfMkGyro.proben = [];
    vfMkGyro.h = (e) => {
      const r = e.rotationRate;
      if (!r || (r.alpha === null && r.beta === null && r.gamma === null)) return;
      vfMkGyroProbe(performance.now(), r.beta || 0, r.gamma || 0, r.alpha || 0);
    };
    try { if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().catch(() => {}); } catch (e) { /* egal */ }
    window.addEventListener('devicemotion', vfMkGyro.h);
  }
  function vfMkGyroStopp() { if (vfMkGyro.h) window.removeEventListener('devicemotion', vfMkGyro.h); vfMkGyro.h = null; vfMkGyro.proben = []; }
  // Liefert der Kreisel gerade (letzte Probe juenger als 250 ms)?
  function vfMkGyroLive(jetzt) { const p = vfMkGyro.proben; return vfMkKreiselAn() && p.length > 1 && jetzt - p[p.length - 1].t < 250; }
  // Drehung der Kamera von t0 bis t1 (3x3, Zeilen), integriert aus den Proben (je Probe gilt die Rate bis zur naechsten).
  function vfMkGyroDreh(t0, t1) {
    const P = vfMkGyro.proben;
    let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (!P.length || !(t1 > t0)) return R;
    for (let i = 0; i < P.length; i++) {
      const a = Math.max(t0, P[i].t), b = Math.min(t1, i + 1 < P.length ? P[i + 1].t : t1);
      if (b <= a) continue;
      const dt = (b - a) / 1000, w = P[i].w, wx = w[0] * dt, wy = w[1] * dt, wz = w[2] * dt;
      const th = Math.hypot(wx, wy, wz);
      if (th < 1e-9) continue;
      const x = wx / th, y = wy / th, z = wz / th, c = Math.cos(th), s = Math.sin(th), C = 1 - c;
      const D = [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
      const N = new Array(9);
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) N[r * 3 + q] = R[r * 3] * D[q] + R[r * 3 + 1] * D[3 + q] + R[r * 3 + 2] * D[6 + q];
      R = N;
    }
    return R;
  }
  // Lage (Kamera <- Marker, GL, spaltenweise) zum Zeitpunkt t0 auf t1 weiterdrehen: Punkte im Kamerasystem p' = R^T p.
  function vfMkGyroVor(pose, t0, t1) {
    if (!pose || !(t1 > t0)) return pose;
    const R = vfMkGyroDreh(t0, t1);
    const RT = [R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1];   // spaltenweise R^T
    return vfMal(RT, pose);
  }
  // Starre 4x4 (spaltenweise) invertieren.
  function vfMkStarrInv(M) {
    const t = [M[12], M[13], M[14]], a = [M[0], M[1], M[2]], b = [M[4], M[5], M[6]], c = [M[8], M[9], M[10]];   // Spalten von R
    const d = (u) => u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
    return [a[0], b[0], c[0], 0, a[1], b[1], c[1], 0, a[2], b[2], c[2], 0, -d(a), -d(b), -d(c), 1];   // R^T, -R^T t
  }
  // Ort und Richtung des Markers k (von n) auf der Mittellinie: gleiche Bogenabstaende ab Start/Ziel.
  function vfMkMarkerOrt(k, n) {
    if (!k) return { x: VF.startX !== undefined ? VF.startX : (VF.pts && VF.pts[0] ? VF.pts[0].x : 0),
      y: VF.startY !== undefined ? VF.startY : (VF.pts && VF.pts[0] ? VF.pts[0].y : 0), h: VF.startH || 0 };
    const P = VF.pts;
    if (!P || P.length < 3) return null;
    let L = 0;
    const s = [0];
    for (let i = 1; i < P.length; i++) { L += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); s.push(L); }
    const ziel = L * k / n;
    let i = 1;
    while (i < P.length - 1 && s[i] < ziel) i++;
    const a = P[i - 1], b = P[i], f = (ziel - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1]);
    const dx = b.x - a.x, dy = b.y - a.y;
    return { x: a.x + dx * f, y: a.y + dy * f, h: Math.atan2(dx, -dy) * 180 / Math.PI };
  }
  // Welt -> Marker k (mm), wie vfMkWelt fuer Marker 0.
  function vfMkWeltFuer(o) {
    const s = 10 / TRACK_UNITS_PER_CM * vfMkMassstab();
    const A = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
    return vfKette(A, vfS(s, s, s), vfRy(o.h * Math.PI / 180), vfT(-o.x, 0, -o.y));
  }
  // T_k0: Marker 0 -> Marker k (mm, starr). Gelernt, wenn beide zugleich zu sehen waren, sonst aus der Geometrie.
  function vfMkTk0(mk, k) {
    if (!k) return null;
    if (mk.lern && mk.lern[k]) return mk.lern[k];
    const n = vfMkAnzahl(), o = vfMkMarkerOrt(k, n), o0 = vfMkMarkerOrt(0, n);
    if (!o || !o0) return null;
    // W_k * W_0^-1; der Massstab kuerzt sich (beide gleich), also W_0^-1 = (A S R T)^-1 ueber die starren Teile.
    const s = 10 / TRACK_UNITS_PER_CM * vfMkMassstab();
    const A = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
    const W0starr = vfKette(A, vfRy(o0.h * Math.PI / 180), vfT(-o0.x * s, 0, -o0.y * s));
    const Wkstarr = vfKette(A, vfRy(o.h * Math.PI / 180), vfT(-o.x * s, 0, -o.y * s));
    return vfMal(Wkstarr, vfMkStarrInv(W0starr));
  }
  // Mittelpunkt von Marker k im Blatt von Marker 0 (cm: x rechts, y zur Oberkante) - fuer den Plan.
  function vfMkPlanOrt(mk, k) {
    const T = vfMkTk0(mk, k);
    if (!T) return null;
    const I = vfMkStarrInv(T);
    return { x: I[12] / 10, y: I[13] / 10 };
  }
  const VF_MK_MASSSTAB_STORE = 'omegasim-vf-ar-massstab';
  const VF_MK_MASSSTAEBE = [1, 0.5, 0.25];
  function vfMkMassstab() { try { const v = +localStorage.getItem(VF_MK_MASSSTAB_STORE); return VF_MK_MASSSTAEBE.indexOf(v) >= 0 ? v : 0.5; } catch (e) { return 0.5; } }
  let vfMkLibs = null;
  function vfMkLibsLaden() {
    if (vfMkLibs) return vfMkLibs;
    const lade = (f) => new Promise((ok, nein) => {
      const s = document.createElement('script');
      s.src = 'lib/js-aruco2/' + f; s.async = false;
      s.onload = ok; s.onerror = () => nein(new Error(f + ' nicht geladen'));
      document.head.appendChild(s);
    });
    vfMkLibs = lade('cv.js').then(() => lade('aruco.js')).then(() => lade('svd.js')).then(() => lade('posit1.js')).then(() => {
      if (!(window.AR && window.AR.Detector && window.POS && window.POS.Posit)) throw new Error('js-aruco2 unvollstaendig');
    });
    vfMkLibs.catch(() => { vfMkLibs = null; });
    return vfMkLibs;
  }

  // v1.7.116: virtuellStarten() gibt true zurueck, solange es noch eine freie Strecke laedt (Start verzoegert, VF.schicht
  // noch leer). Die AR-Starts laden die gewaehlte freie Strecke deshalb vorher selbst und werten den Start nur als
  // gelungen, wenn die Schicht wirklich steht (vfArStartEcht).
  async function vfArFreiVorladen() {
    try {
      const k = typeof vfFreiWahl === 'function' ? vfFreiWahl() : '';
      if (k && !vfFreiCache[k]) await vfFreiLaden(k);
      return true;
    } catch (e) { log('AR: Strecke konnte nicht geladen werden: ' + ((e && e.message) || e), 'warn'); return false; }
  }
  function vfArStartEcht(pruefe) {
    return !!(VF.schicht && VF.schicht.isConnected && pruefe());
  }

  let vfMkLaeuft = false;
  async function vfMarkerStarten() {
    if (VF.aktiv || vfMkLaeuft) return;
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      vfArMeldung(t('AR konnte nicht starten'), t('Dieses Gerät gibt kein Kamerabild an die Seite.'));
      return;
    }
    vfMkLaeuft = true;
    vfArKnopf(t('AR startet …'));
    let stream = null;
    try {
      await vfMkLibsLaden();
      stream = await navigator.mediaDevices.getUserMedia({ audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    } catch (e) {
      vfMkLaeuft = false; vfArKnopf('');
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
    const mk = { video, stream, det: null, posit: null, cnv: document.createElement('canvas'),
                 pose: null, zuletzt: 0, gesehen: 0, bilder: 0, worker: null, wartet: false, n: 0 };
    vfArKameraInfo(mk);   // v1.9.13: Bildwinkel-Abgleich gilt je Kamera auch hier
    vfMkWorkerStarten(mk);
    if (vfMkKreiselAn()) vfMkGyroStart();   // v1.7.15
    mk.ctx = mk.cnv.getContext('2d', { willReadFrequently: true });
    let ok = false;
    try { ok = (await vfArFreiVorladen()) && virtuellStarten({ marker: mk }); } catch (e) { log('Marker-AR: ' + e.message, 'warn'); }
    // v1.7.116: ein verzoegerter Start (true, aber noch ohne Schicht) zaehlt als nicht gestartet.
    if (ok && !vfArStartEcht(() => VF.marker === mk)) ok = false;
    vfArKnopf('');
    vfMkLaeuft = false;
    if (!ok) {
      // v1.7.116: Worker, Bewegungssensor, Kamera und Video freigeben und den Marker zuruecknehmen.
      vfMkAufraeumen(mk);
      if (VF.marker === mk && !VF.aktiv) VF.marker = null;
      return;
    }
    if (VF.schicht) VF.schicht.insertBefore(video, VF.schicht.firstChild);
    video.play().catch(() => { /* autoplay: muted, sollte gehen */ });
    vfMkOberflaeche();
  }
  // Hinweis, Massstab und "Marker drucken" in der Schicht.
  function vfMkOberflaeche() {
    const sch = VF.schicht;
    if (!sch || !VF.marker) return;
    let h = sch.querySelector('.vf-ar-hinweis');
    if (!h) { h = document.createElement('div'); h.className = 'vf-ar-hinweis'; sch.appendChild(h); }
    h.textContent = t('Kamera auf den ausgedruckten Marker richten (ar-marker-a4.svg, in Originalgröße drucken). Der Marker ist Start/Ziel, die Strecke geht nach oben auf dem Blatt los.');
    let leiste = sch.querySelector('.vf-mk-leiste');
    if (!leiste) {
      leiste = document.createElement('div'); leiste.className = 'vf-mk-leiste';
      const ms = document.createElement('button'); ms.type = 'button'; ms.className = 'vf-mk-massstab';
      const msText = () => { ms.textContent = t('Maßstab') + ' 1:' + Math.round(1 / vfMkMassstab()); };
      ms.onclick = (e) => {
        e.stopPropagation();
        const i = VF_MK_MASSSTAEBE.indexOf(vfMkMassstab());
        try { localStorage.setItem(VF_MK_MASSSTAB_STORE, String(VF_MK_MASSSTAEBE[(i + 1) % VF_MK_MASSSTAEBE.length])); } catch (err) { /* egal */ }
        msText();
      };
      msText();
      const dr = document.createElement('a'); dr.className = 'vf-mk-drucken'; dr.target = '_blank'; dr.rel = 'noopener';
      dr.textContent = t('Marker drucken');
      // v1.7.15 (WIP): Anzahl der Marker (1-4), Kreisel an/aus, Plan der Markerorte.
      const an = document.createElement('button'); an.type = 'button'; an.className = 'vf-mk-anzahl';
      const kr = document.createElement('button'); kr.type = 'button'; kr.className = 'vf-mk-kreisel';
      const pl = document.createElement('button'); pl.type = 'button'; pl.className = 'vf-mk-plan-knopf';
      const texte = () => {
        an.textContent = t('Marker') + ': ' + vfMkAnzahl() + ' (WIP)';
        kr.textContent = t('Kreisel') + ': ' + (vfMkKreiselAn() ? t('an') : t('aus')) + ' (WIP)';
        pl.textContent = t('Marker-Plan');
        pl.hidden = vfMkAnzahl() < 2;
        dr.href = vfMkAnzahl() > 1 ? 'ar-marker-satz.html' : 'ar-marker-a4.svg';
      };
      an.onclick = (e) => {
        e.stopPropagation();
        try { localStorage.setItem(VF_MK_ANZAHL_STORE, String(vfMkAnzahl() % 4 + 1)); } catch (err) { /* egal */ }
        if (VF.marker) VF.marker.lern = {};
        texte(); vfMkPlanZeichnen(false);
      };
      kr.onclick = (e) => {
        e.stopPropagation();
        try { localStorage.setItem(VF_MK_KREISEL_STORE, vfMkKreiselAn() ? 'aus' : 'an'); } catch (err) { /* egal */ }
        if (vfMkKreiselAn()) vfMkGyroStart(); else vfMkGyroStopp();
        texte();
      };
      pl.onclick = (e) => { e.stopPropagation(); vfMkPlanZeichnen(!sch.querySelector('.vf-mk-plan:not([hidden])')); };
      texte();
      leiste.appendChild(ms); leiste.appendChild(an); leiste.appendChild(kr); leiste.appendChild(pl); leiste.appendChild(dr);
      sch.appendChild(leiste);
    }
  }
  function vfMkAufraeumen(mk) {
    vfMkGyroStopp();   // v1.7.15
    if (!mk) return;
    if (mk.oriH) window.removeEventListener('deviceorientation', mk.oriH);   // v1.7.55: Gyro-AR
    try { if (mk.gsensor) mk.gsensor.stop(); } catch (e) { /* egal */ }   // v1.9.13: Generic Sensor API
    mk.gsensor = null;
    try { if (mk.worker) mk.worker.terminate(); } catch (e) { /* egal */ }
    try { mk.stream.getTracks().forEach((tr) => tr.stop()); } catch (e) { /* egal */ }
    try { mk.video.remove(); } catch (e) { /* egal */ }
  }

  // ---- v1.9.13: BILDWINKEL JE KAMERA -----------------------------------------------------------------------------------
  // BESTELLT (15.12.2026): "Verbessere den Gyro-AR Modus." Der Bildwinkel war fest 63 Grad und auf die VIDEOBREITE
  // bezogen. Im Hochformat liefert die Kamera das Bild hochkant (Breite = kurze Seite): die Brennweite war dort um
  // den Faktor 16:9 zu kurz, die Strecke lag zu klein und rutschte beim Neigen ueber den Boden. Jetzt gilt der Winkel
  // fuer die LANGE Bildseite (so wie der Sensor ihn hat), mal Zoom der Kamera (getSettings().zoom). Woher er kommt:
  // 1. Abgleich des Nutzers fuer diese Kamera (Regler in der AR-Gyro-Leiste, localStorage je Kameraname),
  // 2. ein Bildwinkel aus den Kamera-Einstellungen, falls der Browser einen meldet (heute meldet Chrome keinen),
  // 3. sonst 63 Grad (VF_MK.bildwinkel).
  const VF_AR_BW_STORE = 'omegasim-vf-ar-bildwinkel';
  const VF_AR_BW_MIN = 40, VF_AR_BW_MAX = 90;
  function vfArBwSchluessel(mk) { return (mk && mk.kameraName) || 'kamera'; }
  function vfArBwAlle() { try { const o = JSON.parse(localStorage.getItem(VF_AR_BW_STORE) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function vfArBwAbgleich(mk) { const v = +vfArBwAlle()[vfArBwSchluessel(mk)]; return v >= VF_AR_BW_MIN && v <= VF_AR_BW_MAX ? v : null; }
  function vfArBwSetzen(mk, grad) {
    const o = vfArBwAlle(), k = vfArBwSchluessel(mk);
    if (grad === null || !(grad >= VF_AR_BW_MIN && grad <= VF_AR_BW_MAX)) delete o[k]; else o[k] = Math.round(grad * 2) / 2;
    try { if (Object.keys(o).length) localStorage.setItem(VF_AR_BW_STORE, JSON.stringify(o)); else localStorage.removeItem(VF_AR_BW_STORE); } catch (e) { /* egal */ }
  }
  // Bildwinkel aus MediaTrackSettings, falls vorhanden (nicht standardisiert; einige Umgebungen melden ihn).
  function vfArBwAusKamera(einst) {
    if (!einst) return null;
    for (const k of ['fieldOfView', 'horizontalFieldOfView', 'fov']) { const v = +einst[k]; if (v >= 30 && v <= 120) return v; }
    return null;
  }
  function vfArKameraInfo(mk) {
    try {
      const tr = mk.stream && mk.stream.getVideoTracks ? mk.stream.getVideoTracks()[0] : null;
      if (!tr) return;
      const e = tr.getSettings ? tr.getSettings() : {};
      mk.kameraName = String(tr.label || '').slice(0, 80);
      mk.zoom = e.zoom > 0 ? +e.zoom : 1;
      mk.kameraBw = vfArBwAusKamera(e);
    } catch (e) { /* egal */ }
  }
  function vfArBildwinkel(mk) {
    const a = vfArBwAbgleich(mk);
    if (a) return { grad: a, quelle: 'abgleich' };
    if (mk && mk.kameraBw) return { grad: mk.kameraBw, quelle: 'kamera' };
    return { grad: VF_MK.bildwinkel, quelle: 'standard' };
  }
  // Brennweite in Pixeln eines Bildes w x h (Video oder verkleinertes Auswertebild).
  function vfArBrennweite(mk, w, h) {
    const z = mk && mk.zoom > 1 ? mk.zoom : 1;
    return (Math.max(w, h) / 2) / Math.tan(vfArBildwinkel(mk).grad * Math.PI / 360) * z;
  }
  // Projektion fuer den angezeigten Ausschnitt des Videos (object-fit: cover) und die Brennweite in Pixeln des Videos.
  // v1.9.13: Brennweite aus vfArBildwinkel (vorher fest 63 Grad auf die Videobreite).
  function vfMkProjektion(mk, W, H, nah, fern) {
    const vw = mk.video.videoWidth || 1280, vh = mk.video.videoHeight || 720;
    const fV = vfArBrennweite(mk, vw, vh);
    const s = Math.max(W / vw, H / vh), f = fV * s;
    return [2 * f / W, 0, 0, 0, 0, 2 * f / H, 0, 0, 0, 0, (fern + nah) / (nah - fern), -1, 0, 0, 2 * fern * nah / (nah - fern), 0];
  }
  // Erkennung im Web Worker: die Bibliothek per importScripts, je Auftrag ein Bild (RGBA, uebertragen, nicht kopiert),
  // Antwort beide Loesungen der Lage. Ohne Worker (alte WebView) im Hauptthread wie in 1.6.68.
  function vfMkWorkerStarten(mk) {
    try {
      const u = (f) => new URL('lib/js-aruco2/' + f, location.href).href;
      const code = 'importScripts(' + ['cv.js', 'aruco.js', 'svd.js', 'posit1.js'].map((f) => JSON.stringify(u(f))).join(',') + ');\n'
        + 'var det = new AR.Detector({ dictionaryName: "ARUCO_MIP_36h12", maxHammingDistance: ' + VF_MK.hamming + ' }), pos = null, pf = 0, filt = {}, filtN = {};\n'
        + 'var vfMkVerfeinern = ' + vfMkVerfeinern.toString() + ';\nvar vfMkEuro1 = ' + vfMkEuro1.toString() + ';\nvar vfMkEinEuro = ' + vfMkEinEuro.toString() + ';\n'
        + 'onmessage = function (e) { var d = e.data, r = { n: d.n, t: d.t, ok: false, buf: d.buf, w: d.w, h: d.h, alle: [] }, t0 = Date.now();\n'
        + '  try { if (!pos || pf !== d.f) { pos = new POS.Posit(d.mm, d.f); pf = d.f; }\n'
        + '    var ms = det.detect({ width: d.w, height: d.h, data: new Uint8ClampedArray(d.buf) }) || [], m = null;\n'
        + '    for (var i = 0; i < ms.length; i++) if (ms[i].id === d.id) m = ms[i];\n'
        + '    r.kand = ms.length; r.ms = Date.now() - t0;\n'
        + '    if (m) { var cs = vfMkVerfeinern(det.grey, m.corners); r.fein = cs !== m.corners;\n'
        + '      var w8 = vfMkEinEuro(filt, [cs[0].x, cs[0].y, cs[1].x, cs[1].y, cs[2].x, cs[2].y, cs[3].x, cs[3].y], d.t);\n'
        + '      cs = [{ x: w8[0], y: w8[1] }, { x: w8[2], y: w8[3] }, { x: w8[4], y: w8[5] }, { x: w8[6], y: w8[7] }];\n'
        + '      r.ecken = cs.map(function (c) { return [c.x / d.w, c.y / d.h]; }); var ec = cs.map(function (c) { return { x: c.x - d.w / 2, y: d.h / 2 - c.y }; }); var p = pos.pose(ec);\n'
        + '      r.ok = true; r.r1 = p.bestRotation; r.t1 = p.bestTranslation; r.e1 = p.bestError; r.r2 = p.alternativeRotation; r.t2 = p.alternativeTranslation; r.e2 = p.alternativeError; }\n'
        // v1.7.15: weitere Marker 1..n-1 (eigene Filter je Nummer), mit Groesse im Bild (Flaeche in Pixeln).
        + '    for (i = 0; i < ms.length; i++) { var q = ms[i]; if (!(q.id >= 0 && q.id < (d.anzahl || 1))) continue;\n'
        + '      var c2 = vfMkVerfeinern(det.grey, q.corners), f2 = filtN[q.id] || (filtN[q.id] = {});\n'
        + '      var u8 = q.id === d.id && r.ecken ? null : vfMkEinEuro(f2, [c2[0].x, c2[0].y, c2[1].x, c2[1].y, c2[2].x, c2[2].y, c2[3].x, c2[3].y], d.t);\n'
        + '      if (u8) c2 = [{ x: u8[0], y: u8[1] }, { x: u8[2], y: u8[3] }, { x: u8[4], y: u8[5] }, { x: u8[6], y: u8[7] }]; else c2 = r.ecken.map(function (c) { return { x: c[0] * d.w, y: c[1] * d.h }; });\n'
        + '      var gr = 0; for (var j = 0; j < 4; j++) { var a1 = c2[j], b1 = c2[(j + 1) % 4]; gr += a1.x * b1.y - b1.x * a1.y; } gr = Math.abs(gr) / 2;\n'
        + '      var p2 = q.id === d.id && r.r1 ? null : pos.pose(c2.map(function (c) { return { x: c.x - d.w / 2, y: d.h / 2 - c.y }; }));\n'
        + '      r.alle.push(p2 ? { id: q.id, gr: gr, ecken: c2.map(function (c) { return [c.x / d.w, c.y / d.h]; }), r1: p2.bestRotation, t1: p2.bestTranslation, e1: p2.bestError, r2: p2.alternativeRotation, t2: p2.alternativeTranslation, e2: p2.alternativeError }\n'
        + '        : { id: q.id, gr: gr, ecken: r.ecken, r1: r.r1, t1: r.t1, e1: r.e1, r2: r.r2, t2: r.t2, e2: r.e2 }); }\n'
        + '    if (r.alle.length) r.ok = true;\n'
        + '  } catch (err) { r.fehler = String(err); }\n'
        + '  postMessage(r, [r.buf]); };\n';
      const wUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const w = new Worker(wUrl);
      URL.revokeObjectURL(wUrl); // v1.7.116: die Blob-Adresse wird nach dem Start nicht mehr gebraucht
      w.onmessage = (e) => { mk.wartet = false; vfMkHgUmschalten(mk); vfMkAntwort(mk, e.data); };
      w.onerror = (e) => { log('Marker-AR: Worker ' + (e.message || 'Fehler') + ' - Erkennung im Hauptthread', 'warn'); try { w.terminate(); } catch (err) { /* egal */ } mk.worker = null; mk.wartet = false; };
      mk.worker = w;
    } catch (e) { mk.worker = null; }
  }
  // POSIT -> GL (Kamera <- Marker, mm): POSIT x rechts, y oben, z nach vorn; GL z zum Betrachter -> F = diag(1, 1, -1) links.
  // v1.6.73: die dritte Achse aus dem Kreuzprodukt. POSIT liefert sie mit wechselndem Vorzeichen (mal Drehung, mal
  // Spiegelung, Determinante -1) - gespiegelt war die Welt "von innen" gezeichnet: Auto kaum sichtbar (Rueckseiten
  // weggeschnitten), Licht verkehrt (zu hell), und der Wechsel zwischen beiden liess die Strecke zittern.
  function vfMkGl(R, T) {
    const x = [R[0][0], R[1][0], -R[2][0]], y = [R[0][1], R[1][1], -R[2][1]];
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, T[0], T[1], -T[2], 1];
  }
  // v1.6.77 GEMELDET: "Ab und zu glitcht sie auch noch in die andere Richtung wie ein Neckarwuerfel/Kippbild." Ein ebener
  // Marker hat aus vier Ecken zwei fast gleich gute Neigungen (gespiegelt um die Blickrichtung); die Bibliothek nimmt die
  // mit dem kleineren Fehler, und im Rauschen wechselte das - vor allem nach einem Aussetzer, wenn es keine vorige Lage
  // zum Vergleich gab. Jetzt hat jede plausible Loesung eine Wertung:
  //   + Normale des Papiers zeigt im Bild nach oben (der Marker liegt am Boden, die Kamera ist darueber),
  //   + passt zur zuletzt gewaehlten Normalen (auch ueber Aussetzer hinweg: der Marker liegt fest),
  //   - groesserer Rueckprojektionsfehler (Pixel),
  // und ein Wechsel gegen die bisherige Wahl braucht einen Vorsprung (Hysterese).
  function vfMkWaehlen(mk, r, jetzt) {
    // Plausibel? Vor der Kamera (GL z negativ), 5 cm bis 8 m, Papier zur Kamera gewandt (Normale mit +z-Anteil).
    const plausibel = (Q) => Q[14] < -50 && Q[14] > -8000 && Q[10] > 0.08;
    const kand = [];
    const M1 = vfMkGl(r.r1, r.t1);
    if (plausibel(M1)) kand.push({ M: M1, e: isFinite(r.e1) && r.e1 >= 0 ? r.e1 : 0 });
    if (r.r2 && r.t2 && isFinite(r.e2) && r.e2 >= 0) { const M2 = vfMkGl(r.r2, r.t2); if (plausibel(M2)) kand.push({ M: M2, e: r.e2 }); }
    if (!kand.length) return null;
    if (kand.length === 1) { mk.wahlN = [kand[0].M[8], kand[0].M[9], kand[0].M[10]]; return kand[0].M; }
    const eMin = Math.min(kand[0].e, kand[1].e);
    const N = mk.wahlN;
    const wert = (k) => {
      let w = 1.2 * k.M[9];                                      // Normale nach oben im Bild
      if (N) w += 1.0 * (k.M[8] * N[0] + k.M[9] * N[1] + k.M[10] * N[2]);   // wie zuletzt (schwaecher als oben: kommt aus falscher Wahl heraus)
      w -= 0.25 * Math.max(0, k.e - eMin);                       // Fehler in Pixeln
      return w;
    };
    const w0 = wert(kand[0]), w1 = wert(kand[1]);
    let b = w1 > w0 ? 1 : 0;
    // Hysterese: gegen die bisherige Wahl nur mit 0,3 Vorsprung wechseln.
    if (N) {
      const nah = (k) => k.M[8] * N[0] + k.M[9] * N[1] + k.M[10] * N[2];
      const bisher = nah(kand[0]) >= nah(kand[1]) ? 0 : 1;
      if (b !== bisher && Math.abs(w1 - w0) < 0.3) b = bisher;
    }
    const M = kand[b].M;
    mk.wahlN = [M[8], M[9], M[10]];
    return M;
  }
  function vfMkAntwort(mk, r) {
    const S = mk.stat || (mk.stat = { gesendet: 0, erkannt: 0, verworfen: 0, ms: 0, dist: 0, w: 0, h: 0, kand: 0 });
    if (r) { if (r.ms !== undefined) S.ms = r.ms; if (r.w) { S.w = r.w; S.h = r.h; } if (r.kand !== undefined) S.kand = r.kand; if (r.ok) { S.fein = (S.fein || 0) + (r.fein ? 1 : 0); } }
    if (!r || !r.ok || (!(r.r1 && r.t1) && !(r.alle && r.alle.length))) { if (r && r.fehler && !mk.fehler) { mk.fehler = r.fehler; log('Marker-AR: ' + r.fehler, 'warn'); } return; }
    const jetzt = performance.now();
    // v1.7.15: der Zeitpunkt des Bildes (fuer den Kreisel), sonst jetzt.
    const tBild = (r.t && r.t <= jetzt) ? r.t : jetzt;
    // v1.7.15: mehrere Marker - jeden in eine Lage von Marker 0 umrechnen, den groessten nehmen, Lage zueinander lernen.
    const alle = (r.alle && r.alle.length) ? r.alle : [{ id: VF_MK.id, gr: 1, ecken: r.ecken, r1: r.r1, t1: r.t1, e1: r.e1, r2: r.r2, t2: r.t2, e2: r.e2 }];
    const gesehen = {};
    for (const a of alle) {
      if (!a.r1 || !a.t1) continue;
      const Mk = vfMkWaehlen(mk, a, jetzt);
      if (Mk) gesehen[a.id] = { M: Mk, gr: a.gr || 0, ecken: a.ecken };
    }
    vfMkLernen(mk, gesehen);
    let best = null;
    for (const id of Object.keys(gesehen)) {
      const g = gesehen[id], k = +id;
      const T = vfMkTk0(mk, k);
      if (k && !T) continue;
      const M0 = k ? vfMal(g.M, T) : g.M;
      // Marker 0 bevorzugt, solange er nicht deutlich kleiner ist (er definiert die Welt).
      const wert = g.gr * (k ? 1 : 1.5);
      if (!best || wert > best.wert) best = { M: M0, wert, id: k, ecken: g.ecken };
    }
    mk.ids = Object.keys(gesehen).join(',');
    const M = best ? best.M : null;
    if (!M) { S.verworfen++; return; }
    S.erkannt++; S.dist = Math.round(-M[14]);
    mk.ecken = best.ecken || r.ecken || null; mk.eckenAt = jetzt; mk.primaer = best.id;
    // v1.7.15: die bisherige Lage mit dem Kreisel bis zum Zeitpunkt des neuen Bildes weiterdrehen, dann mischen.
    if (mk.pose && mk.poseT !== undefined && vfMkGyroLive(jetzt) && tBild > mk.poseT) { mk.pose = vfMkGyroVor(mk.pose, mk.poseT, tBild); vfMkOrtho(mk.pose); }
    mk.poseT = tBild;
    const vor = mk.pose && jetzt - mk.zuletzt < (vfMkGyroLive(jetzt) ? VF_MK_HALT_KREISEL_MS : VF_MK.verlorenMs) ? mk.pose : null;
    // Glaettung je nach Bewegung: kleine Aenderung stark glaetten (Zittern), grosse fast sofort uebernehmen.
    if (vor) {
      const dt = Math.hypot(M[12] - vor[12], M[13] - vor[13], M[14] - vor[14]);
      const dr = 1 - (M[8] * vor[8] + M[9] * vor[9] + M[10] * vor[10]);
      // v1.6.75: die Ecken sind schon gefiltert (One-Euro im Worker) - hier nur noch leicht, damit es nicht nachzieht.
      // Neigung getrennt und langsamer: sie haengt an der Verkuerzung des kleinen Markers und rauscht am staerksten.
      // Still (kleine Aenderung) nur 15 % je Erkennung, bei Bewegung (Weg oder Drehung) schnell bis ganz.
      const bew = Math.min(1, dt / 80 + dr * 40);   // Abstandsrauschen (~1 cm bei 1,3 m) zaehlt nicht als Bewegung
      // v1.6.81: schneller (vorher aT ab 0,5, aR ab 0,15 mit bew einfach): sonst zieht die Strecke bei Bewegung nach.
      const aT = Math.max(0.5, Math.min(1, 0.5 + bew)), aR = Math.max(0.15, Math.min(1, 0.15 + bew));
      for (let i = 0; i < 16; i++) mk.pose[i] += (M[i] - mk.pose[i]) * (i === 12 || i === 13 ? aT : aR);   // Abstand (14) ruhig wie die Neigung
      vfMkOrtho(mk.pose);
    } else mk.pose = M;
    mk.zuletzt = jetzt;
    mk.gesehen++;
  }
  // v1.7.15: Lage der Marker zueinander lernen. Sind Marker 0 (oder ein schon gelernter) und k zugleich zu sehen, ist
  // T_k0 = M_k^-1 * M_ref * T_ref0. Gleitend gemittelt (20 % je Bild), Drehteil orthonormal.
  function vfMkLernen(mk, gesehen) {
    const ids = Object.keys(gesehen).map(Number);
    if (ids.length < 2) return;
    mk.lern = mk.lern || {};
    const ref = ids.indexOf(0) >= 0 ? 0 : ids.find((k) => mk.lern[k]);
    if (ref === undefined) return;
    const Mref0 = ref ? vfMal(gesehen[ref].M, mk.lern[ref]) : gesehen[0].M;
    for (const k of ids) {
      if (!k || k === ref) continue;
      const neu = vfMal(vfMkStarrInv(gesehen[k].M), Mref0);
      const alt = mk.lern[k];
      if (!alt) { mk.lern[k] = neu; continue; }
      for (let i = 0; i < 16; i++) alt[i] += (neu[i] - alt[i]) * 0.2;
      vfMkOrtho(alt);
    }
  }
  // Je Bild: hat der Worker frei, das aktuelle Videobild verkleinert hinschicken (ohne Worker: hier erkennen).
  // v1.7.15: Plan der Markerorte (Anzahl > 1): Mittellinie, Marker als nummerierte Quadrate mit Pfeil (Oberkante), dazu
  // die Abstaende zu Marker 0 in cm (gelernt, sobald zwei zugleich zu sehen waren).
  function vfMkPlanZeichnen(zeigen) {
    const sch = VF.schicht, mk = VF.marker;
    if (!sch || !mk) return;
    let d = sch.querySelector('.vf-mk-plan');
    if (!zeigen || vfMkAnzahl() < 2 || !VF.pts) { if (d) d.hidden = true; return; }
    if (!d) { d = document.createElement('div'); d.className = 'vf-mk-plan'; d.addEventListener('click', (e) => { e.stopPropagation(); d.hidden = true; }); sch.appendChild(d); }
    d.hidden = false;
    const P = VF.pts, n = vfMkAnzahl();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    P.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 1;
    const pfad = P.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ') + ' Z';
    const gr = VF_MK.mm / vfMkMassstab() / 10 * TRACK_UNITS_PER_CM;   // Kantenlaenge des Markers in Streckeneinheiten
    let svg = '<svg viewBox="' + (x0 - pad) + ' ' + (y0 - pad) + ' ' + (x1 - x0 + 2 * pad) + ' ' + (y1 - y0 + 2 * pad) + '"><path d="' + pfad + '" fill="none" stroke="#fff" stroke-width="' + (gr * 0.25) + '" opacity=".6"/>';
    const zeilen = [];
    for (let k = 0; k < n; k++) {
      const o = vfMkMarkerOrt(k, n);
      if (!o) continue;
      svg += '<g transform="translate(' + o.x.toFixed(1) + ' ' + o.y.toFixed(1) + ') rotate(' + o.h.toFixed(1) + ')"><rect x="' + (-gr / 2) + '" y="' + (-gr / 2) + '" width="' + gr + '" height="' + gr + '" fill="' + (k ? '#ffb020' : '#e53935') + '"/>'
        + '<path d="M0 ' + (-gr * 0.95) + ' l' + (gr * 0.3) + ' ' + (gr * 0.4) + ' h' + (-gr * 0.6) + 'z" fill="#fff"/><text x="0" y="' + (gr * 0.18) + '" font-size="' + (gr * 0.55) + '" text-anchor="middle" fill="#000" transform="rotate(' + (-o.h).toFixed(1) + ')">' + k + '</text></g>';
      if (k) { const q = vfMkPlanOrt(mk, k); if (q) zeilen.push(k + ': ' + Math.round(q.y) + ' cm ' + t('nach vorn') + ', ' + Math.abs(Math.round(q.x)) + ' cm ' + (q.x >= 0 ? t('nach rechts') : t('nach links')) + ((mk.lern && mk.lern[k]) ? ' ✓' : '')); }
    }
    svg += '</svg>';
    d.innerHTML = '<b>' + t('Marker-Plan') + ' <span class="wip-tag">WIP</span></b>' + svg + '<small></small>';
    d.querySelector('small').textContent = t('Von Marker 0 aus (Pfeil = Oberkante des Blatts, Fahrtrichtung):') + ' ' + zeilen.join(' · ') + '. ' + t('Sind zwei Marker zugleich im Bild, lernt die App ihre echte Lage (✓).');
  }
  function vfMkErkennen(mk) {
    const v = mk.video;
    if (!(v.readyState >= 2 && v.videoWidth)) return;
    mk.stufe = ((mk.stufe || 0) + 1) % VF_MK.breiten.length;
    const dw = Math.min(VF_MK.breiten[mk.stufe], v.videoWidth), dh = Math.round(dw * v.videoHeight / v.videoWidth);
    const f = vfArBrennweite(mk, dw, dh);   // v1.9.13
    if (mk.worker) {
      // Haengt der Worker (> 1 s ohne Antwort), weiter ohne ihn zu blockieren.
      if (mk.wartet && performance.now() - (mk.gesendetAt || 0) < 1000) return;
      if (mk.cnv.width !== dw || mk.cnv.height !== dh) { mk.cnv.width = dw; mk.cnv.height = dh; }
      // v1.6.81 GEMELDET: "Strecke ist stabil, reagiert aber zu spaet (~30ms) nach Bewegung und zuckt dann". Die Lage
      // kommt aus einem Bild, das 1-2 Bilder alt ist, das Kamerabild dahinter war aber das neueste - die Strecke lief
      // dem Bild hinterher. Jetzt wird genau das Bild, das zur Erkennung geht, in eine zweite Textur geladen und erst
      // mit der Antwort gezeigt: Kamerabild und Strecke gehoeren immer zum selben Moment.
      // v1.7.116: mit Kreisel zeigt vfMkHintergrund ohnehin immer das neueste Bild; der zweite Upload entfaellt.
      if (!mk.kreiselLive) { try { vfMkHgLaden(VF.gl, mk, 1 - (mk.hgZeig || 0)); mk.hgWartend = 1 - (mk.hgZeig || 0); } catch (e) { mk.hgWartend = undefined; } }
      mk.gesendetAt = performance.now();
      const S = mk.stat || (mk.stat = { gesendet: 0, erkannt: 0, verworfen: 0, ms: 0, dist: 0, w: 0, h: 0, kand: 0 });
      S.gesendet++;
      mk.ctx.drawImage(v, 0, 0, dw, dh);
      const bild = mk.ctx.getImageData(0, 0, dw, dh);
      mk.wartet = true; mk.bilder++;
      mk.worker.postMessage({ n: ++mk.n, t: performance.now(), w: dw, h: dh, f, mm: VF_MK.mm, id: VF_MK.id, anzahl: vfMkAnzahl(), buf: bild.data.buffer }, [bild.data.buffer]);
      return;
    }
    // Rueckfall ohne Worker
    if (!mk.det) mk.det = new window.AR.Detector({ dictionaryName: 'ARUCO_MIP_36h12', maxHammingDistance: VF_MK.hamming });
    if (mk.cnv.width !== dw || mk.cnv.height !== dh) { mk.cnv.width = dw; mk.cnv.height = dh; mk.posit = null; }
    if (!mk.posit) mk.posit = new window.POS.Posit(VF_MK.mm, f);
    mk.ctx.drawImage(v, 0, 0, dw, dh);
    const liste = mk.det.detect(mk.ctx.getImageData(0, 0, dw, dh)) || [];
    mk.bilder++;
    const m = liste.find((x) => x.id === VF_MK.id);
    if (!m) return;
    let cs = vfMkVerfeinern(mk.det.grey, m.corners);
    const w8 = vfMkEinEuro(mk.filt || (mk.filt = {}), [cs[0].x, cs[0].y, cs[1].x, cs[1].y, cs[2].x, cs[2].y, cs[3].x, cs[3].y], performance.now());
    cs = [0, 1, 2, 3].map((i) => ({ x: w8[2 * i], y: w8[2 * i + 1] }));
    const p = mk.posit.pose(cs.map((c) => ({ x: c.x - dw / 2, y: dh / 2 - c.y })));
    vfMkAntwort(mk, { ok: true, w: dw, h: dh, ecken: cs.map((c) => [c.x / dw, c.y / dh]), r1: p.bestRotation, t1: p.bestTranslation, e1: p.bestError, r2: p.alternativeRotation, t2: p.alternativeTranslation, e2: p.alternativeError });
  }
  // Drehteil wieder orthonormal machen (Gram-Schmidt auf den Spalten).
  function vfMkOrtho(M) {
    const n = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const x = n([M[0], M[1], M[2]]);
    let y = [M[4], M[5], M[6]];
    const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    y = n([y[0] - d * x[0], y[1] - d * x[1], y[2] - d * x[2]]);
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    M[0] = x[0]; M[1] = x[1]; M[2] = x[2]; M[4] = y[0]; M[5] = y[1]; M[6] = y[2]; M[8] = z[0]; M[9] = z[1]; M[10] = z[2];
  }
  // Welt der Fahrt -> Marker (mm): Marker-x = Welt-x, Marker-z (aus dem Papier, nach oben) = Welt-Hoehe, Marker-y = -Welt-z;
  // Massstab: Einheiten -> mm (echte Carrera-Groesse) mal Massstab. v1.6.71: der Startpunkt liegt auf dem Marker, die
  // Fahrtrichtung am Start zeigt zur Oberkante des Blatts (Ry(h) dreht die Startrichtung auf Welt -z = Blatt-oben).
  function vfMkWelt() {
    const sx = VF.startX !== undefined ? VF.startX : (VF.pts && VF.pts[0] ? VF.pts[0].x : 0);
    const sy = VF.startY !== undefined ? VF.startY : (VF.pts && VF.pts[0] ? VF.pts[0].y : 0);
    const sh = (VF.startH || 0) * Math.PI / 180;
    const s = 10 / TRACK_UNITS_PER_CM * vfMkMassstab();
    const A = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
    return vfKette(A, vfS(s, s, s), vfRy(sh), vfT(-sx, 0, -sy));
  }
  // v1.6.81: zwei Texturen fuer das Kamerabild - eine wird gezeigt (mk.hgZeig), in die andere kommt das Bild, das
  // gerade erkannt wird. Ohne Worker (oder bis zur ersten Antwort) wird das neueste Bild gezeigt.
  function vfMkHgUmschalten(mk) {
    if (mk.hgWartend === undefined) return;
    mk.hgZeig = mk.hgWartend; mk.hgWartend = undefined; mk.hgSync = true;
  }
  function vfMkHgLaden(gl, mk, i) {
    const v = mk.video;
    if (!(v.readyState >= 2 && v.videoWidth)) return;
    vfMkHgInit(gl, mk);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mk.hg.tx[i]);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v); } catch (e) { /* Bild noch nicht bereit */ }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
  }
  // Das Kamerabild als Hintergrund (Textur, Ausschnitt wie object-fit: cover), ohne Tiefe.
  function vfMkHgInit(gl, mk) {
    if (!mk.hg) {
      const vs = 'attribute vec2 p; uniform vec4 c; varying vec2 uv; void main() { vec2 t = p * 0.5 + 0.5; uv = vec2(c.x + t.x * (c.z - c.x), c.w - t.y * (c.w - c.y)); gl_Position = vec4(p, 0.0, 1.0); }';
      const fs = 'precision mediump float; uniform sampler2D tx; varying vec2 uv; void main() { gl_FragColor = vec4(texture2D(tx, uv).rgb, 1.0); }';
      const sh = (typ, q) => { const o = gl.createShader(typ); gl.shaderSource(o, q); gl.compileShader(o); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      const neu = () => {
        const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return tx;
      };
      mk.hg = { pr, b, tx: [neu(), neu()], ap: gl.getAttribLocation(pr, 'p'), c: gl.getUniformLocation(pr, 'c'), t: gl.getUniformLocation(pr, 'tx') };
    }
  }
  function vfMkHintergrund(gl, mk, W, H) {
    const v = mk.video;
    if (!(v.readyState >= 2 && v.videoWidth)) return;
    vfMkHgInit(gl, mk);
    const g = mk.hg;
    // Ohne Worker oder vor der ersten Antwort: das neueste Bild. v1.7.15: mit Kreisel immer das neueste (die Lage wird
    // bis jetzt weitergedreht, vfMkMalen).
    if (!mk.worker || !mk.hgSync || mk.kreiselLive) vfMkHgLaden(gl, mk, mk.hgZeig || 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, g.tx[mk.hgZeig || 0]);
    const vw = v.videoWidth, vh = v.videoHeight, sc = Math.max(W / vw, H / vh);
    const du = (1 - (W / sc) / vw) / 2, dv = (1 - (H / sc) / vh) / 2;
    gl.useProgram(g.pr);
    gl.uniform4f(g.c, du, dv, 1 - du, 1 - dv);
    gl.uniform1i(g.t, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.enableVertexAttribArray(g.ap);
    gl.vertexAttribPointer(g.ap, 2, gl.FLOAT, false, 8, 0);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.depthMask(true);
    gl.disableVertexAttribArray(g.ap);
  }
  // Ein Bild: durchsichtig loeschen, Marker suchen, Szene von der Kamera aus zeichnen.
  function vfMkMalen() {
    const gl = VF.gl, cv = VF.cv, mk = VF.marker;
    const dpr = Math.min(navigator.maxTouchPoints > 0 ? 1.25 : 1.5, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const jetzt = performance.now();
    // v1.7.55: Gyro-AR (60i-ar-gyro.js) - Kamerabild wie hier, die Lage kommt vom Lagesensor statt vom Marker.
    if (mk.gyro) {
      try { vfMkHintergrund(gl, mk, W, H); } catch (e) { if (!mk.hgFehler) { mk.hgFehler = e; log('Gyro-AR Hintergrund: ' + e.message, 'warn'); } }
      vfGyMalen(gl, mk, W, H, jetzt);
      return;
    }
    mk.kreiselLive = vfMkGyroLive(jetzt);   // v1.7.15
    try { vfMkErkennen(mk); } catch (e) { if (!mk.fehler) { mk.fehler = e; log('Marker-AR: ' + e.message, 'warn'); } }
    try { vfMkHintergrund(gl, mk, W, H); } catch (e) { if (!mk.hgFehler) { mk.hgFehler = e; log('Marker-AR Hintergrund: ' + e.message, 'warn'); } }
    const sichtbar = !!(mk.pose && jetzt - mk.zuletzt < (mk.kreiselLive ? VF_MK_HALT_KREISEL_MS : VF_MK.verlorenMs));
    const h2 = VF.schicht && VF.schicht.querySelector('.vf-ar-hinweis');
    if (h2) h2.hidden = sichtbar;
    vfMkDiagnose(mk, W, H, jetzt);
    if (!sichtbar) return;
    gl.enable(gl.DEPTH_TEST);
    // v1.7.15: mit Kreisel die Lage vom Zeitpunkt ihres Bildes bis jetzt weiterdrehen.
    const pose = (mk.kreiselLive && mk.poseT !== undefined) ? vfMkGyroVor(mk.pose, mk.poseT, jetzt) : mk.pose;
    const blick = vfMal(pose, vfMkWelt());
    const pv = vfMal(vfMkProjektion(mk, W, H, 20, 60000), blick);
    VF.augeJetzt = vfMkAuge(blick);
    vfSzeneMalen(gl, pv, blick, VF.augeJetzt);
  }
  // Kameraposition in der Welt der Fahrt: Inverse der starren Abbildung (Drehung mal Massstab plus Verschiebung).
  function vfMkAuge(B) {
    const s2 = B[0] * B[0] + B[1] * B[1] + B[2] * B[2] || 1;   // Massstab^2 der ersten Spalte
    const t = [B[12], B[13], B[14]];
    return [-(B[0] * t[0] + B[1] * t[1] + B[2] * t[2]) / s2, -(B[4] * t[0] + B[5] * t[1] + B[6] * t[2]) / s2, -(B[8] * t[0] + B[9] * t[1] + B[10] * t[2]) / s2];
  }

  // v1.6.73: Diagnose im Bild (WIP, bis die Marker-AR am Geraet sicher laeuft): Zahlen und gruene Punkte an den Ecken.
  function vfMkDiagnose(mk, W, H, jetzt) {
    const sch = VF.schicht;
    if (!sch) return;
    // v1.7.116: Diagnose-Elemente an mk zwischenspeichern (nicht je Bild neu suchen).
    let d = mk.diagEl && mk.diagEl.isConnected && mk.diagSch === sch ? mk.diagEl : sch.querySelector('.vf-mk-diag');
    if (!d) { d = document.createElement('div'); d.className = 'vf-mk-diag'; sch.appendChild(d); }
    mk.diagEl = d; mk.diagSch = sch;
    if (!mk.diagAt || jetzt - mk.diagAt > 250) {
      mk.diagAt = jetzt;
      const S = mk.stat || {}, v = mk.video;
      d.textContent = t('Kamera') + ' ' + (v.videoWidth || 0) + '×' + (v.videoHeight || 0) + ' · ' + t('erkannt') + ' ' + (S.erkannt || 0) + '/' + (S.gesendet || mk.bilder || 0)
        + ' · ' + t('verworfen') + ' ' + (S.verworfen || 0) + ' · ' + t('Kandidaten') + ' ' + (S.kand || 0) + ' · ' + (S.ms || 0) + ' ms · '
        + (S.dist ? Math.round(S.dist / 10) + ' cm' : '–') + ' · ' + t('fein') + ' ' + (S.fein || 0) + ' · ' + (mk.worker ? 'Worker' : t('Hauptthread'))
        + ' · ' + t('Kreisel') + ' ' + (mk.kreiselLive ? t('an') : t('aus')) + (vfMkAnzahl() > 1 ? ' · ' + t('Marker') + ' ' + (mk.ids || '–') : '')
        + (mk.fehler ? ' · ⚠ ' + String(mk.fehler).slice(0, 60) : '');
    }
    // Ecken: aus Bildanteilen (0..1 des Videos) in Schirmpixel (Ausschnitt wie object-fit: cover).
    let punkte = mk.diagPunkte && mk.diagPunkte.length >= 4 && mk.diagPunkte[0].isConnected && mk.diagSch === sch ? mk.diagPunkte : sch.querySelectorAll('.vf-mk-punkt');
    if (punkte.length < 4) { for (let i = punkte.length; i < 4; i++) { const p = document.createElement('i'); p.className = 'vf-mk-punkt'; sch.appendChild(p); } punkte = sch.querySelectorAll('.vf-mk-punkt'); }
    mk.diagPunkte = punkte;
    const zeigen = !!(mk.ecken && jetzt - (mk.eckenAt || 0) < 400 && mk.video.videoWidth);
    const vw = mk.video.videoWidth || 1, vh = mk.video.videoHeight || 1, sc = Math.max(W / vw, H / vh);
    punkte.forEach((p, i) => {
      p.hidden = !zeigen;
      if (!zeigen) return;
      const c = mk.ecken[i];
      p.style.left = (W / 2 + (c[0] - 0.5) * vw * sc) + 'px';
      p.style.top = (H / 2 + (c[1] - 0.5) * vh * sc) + 'px';
    });
  }
