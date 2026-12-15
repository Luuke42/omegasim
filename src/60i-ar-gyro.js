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
  // v1.9.13: ueber Quaternionen (vfGyQAusEuler, vfGyQBildschirm), dieselbe Matrix wie vorher.
  function vfGyDreh(al, be, ga, winkel) {
    return vfGyQMat(vfGyQBildschirm(vfGyQAusEuler(al, be, ga), winkel));
  }
  // ---- v1.9.13: QUATERNIONEN ---------------------------------------------------------------------------------------
  // BESTELLT (15.12.2026): "Verbessere den Gyro-AR Modus." Vorher wurden die Euler-Winkel des Lagesensors (alpha, beta,
  // gamma) einzeln zwischen zwei Proben interpoliert. Das geht schief, wo die Euler-Darstellung springt: im Querformat beim
  // Blick zum Horizont kippt gamma von +90 auf -90 und beta/alpha um 180 Grad (Zwischenbild = wilde Lage), und bei
  // beta nahe 90 Grad sind alpha und gamma kaum bestimmt (Kardansperre). Jetzt wird jede Probe sofort zur Quaternion
  // (Geraet -> Erde, [w, x, y, z]); interpoliert wird mit Slerp auf dem kuerzesten Weg, gefiltert im Tangentialraum.
  function vfGyQMal(a, b) {
    return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
      a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
      a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  }
  function vfGyQKonj(q) { return [q[0], -q[1], -q[2], -q[3]]; }
  function vfGyQNorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
  // Drehung um die Achse (x, y, z) (Einheitsvektor) um w rad.
  function vfGyQAchse(x, y, z, w) { const s = Math.sin(w / 2); return [Math.cos(w / 2), x * s, y * s, z * s]; }
  // W3C deviceorientation: Geraet -> Erde = Rz(alpha) Rx(beta) Ry(gamma), Grad.
  function vfGyQAusEuler(al, be, ga) {
    const r = Math.PI / 180;
    return vfGyQMal(vfGyQMal(vfGyQAchse(0, 0, 1, (al || 0) * r), vfGyQAchse(1, 0, 0, (be || 0) * r)), vfGyQAchse(0, 1, 0, (ga || 0) * r));
  }
  // Kamera (Bildschirmachsen) -> Erde: der Bildschirm ist um winkel Grad gegen das Geraet gedreht, mal Rz(-winkel).
  function vfGyQBildschirm(q, winkel) { return vfGyQMal(q, vfGyQAchse(0, 0, 1, -(winkel || 0) * Math.PI / 180)); }
  // 3x3 zeilenweise (wie vfGyDreh).
  function vfGyQMat(q) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
      2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
      2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
  }
  function vfGyQAusMat(R) {
    const t = R[0] + R[4] + R[8];
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [s / 4, (R[7] - R[5]) / s, (R[2] - R[6]) / s, (R[3] - R[1]) / s]; }
    else if (R[0] > R[4] && R[0] > R[8]) { const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2; q = [(R[7] - R[5]) / s, s / 4, (R[1] + R[3]) / s, (R[2] + R[6]) / s]; }
    else if (R[4] > R[8]) { const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2; q = [(R[2] - R[6]) / s, (R[1] + R[3]) / s, s / 4, (R[5] + R[7]) / s]; }
    else { const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2; q = [(R[3] - R[1]) / s, (R[2] + R[6]) / s, (R[5] + R[7]) / s, s / 4]; }
    return vfGyQNorm(q);
  }
  // Drehvektor (Achse * Winkel, rad) und zurueck.
  function vfGyQRotvek(q) {
    const s = q[0] < 0 ? -1 : 1, w = q[0] * s, v = [q[1] * s, q[2] * s, q[3] * s], l = Math.hypot(v[0], v[1], v[2]);
    if (l < 1e-12) return [2 * v[0], 2 * v[1], 2 * v[2]];
    const th = 2 * Math.atan2(l, w);
    return [v[0] / l * th, v[1] / l * th, v[2] / l * th];
  }
  function vfGyQAusRotvek(v) {
    const th = Math.hypot(v[0], v[1], v[2]);
    if (th < 1e-12) return vfGyQNorm([1, v[0] / 2, v[1] / 2, v[2] / 2]);
    return vfGyQAchse(v[0] / th, v[1] / th, v[2] / th, th);
  }
  // Winkel zwischen zwei Lagen (rad).
  function vfGyQWinkel(a, b) { const d = vfGyQMal(vfGyQKonj(a), b); return 2 * Math.atan2(Math.hypot(d[1], d[2], d[3]), Math.abs(d[0])); }
  function vfGyQSlerp(a, b, f) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const bb = d < 0 ? [-b[0], -b[1], -b[2], -b[3]] : b;
    d = Math.abs(d);
    if (d > 0.9995) return vfGyQNorm([a[0] + (bb[0] - a[0]) * f, a[1] + (bb[1] - a[1]) * f, a[2] + (bb[2] - a[2]) * f, a[3] + (bb[3] - a[3]) * f]);
    const th = Math.acos(d), s = Math.sin(th), ka = Math.sin((1 - f) * th) / s, kb = Math.sin(f * th) / s;
    return [a[0] * ka + bb[0] * kb, a[1] * ka + bb[1] * kb, a[2] * ka + bb[2] * kb, a[3] * ka + bb[3] * kb];
  }
  // Lage einer Probe als Quaternion Kamera -> Erde (Probe mit q, sonst aus den Euler-Winkeln).
  function vfGyLageQ(o, winkel) { return vfGyQBildschirm(o.q || vfGyQAusEuler(o.a, o.b, o.g), winkel); }
  // Gier-Ausgleich beim Wechsel der Quelle (beide kennen Nord nicht): die Drehung um die Hochachse, die roh auf ziel
  // bringt (kleinste Quadrate aus dem 2x2-Block von R_ziel R_roh^T).
  function vfGyQGierAusgleich(ziel, roh) {
    const A = vfGyQMat(ziel), B = vfGyQMat(roh);
    const M = (i, j) => A[i * 3] * B[j * 3] + A[i * 3 + 1] * B[j * 3 + 1] + A[i * 3 + 2] * B[j * 3 + 2];
    return vfGyQAchse(0, 0, 1, Math.atan2(M(1, 0) - M(0, 1), M(0, 0) + M(1, 1)));
  }
  // Oben (Erde z) im Geraetesystem: dritte Zeile von R (Geraet -> Erde).
  function vfGyQOben(q) { const R = vfGyQMat(q); return [R[6], R[7], R[8]]; }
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
        // v1.9.13: die Lage selbst per Slerp der Quaternionen (a/b/g nur noch zur Anzeige und fuer alte Proben).
        const o = { t, a: vfGyWinkelLerp(p0.a || 0, p1.a || 0, f), b: vfGyWinkelLerp(p0.b || 0, p1.b || 0, f), g: vfGyWinkelLerp(p0.g || 0, p1.g || 0, f) };
        if (p0.q && p1.q) o.q = vfGyQSlerp(p0.q, p1.q, f);
        return o;
      }
    }
    return proben[0];
  }

  // ---- v1.9.13: LAGEQUELLEN -----------------------------------------------------------------------------------------
  // deviceorientation (Euler) ist immer da. Wo der Browser die Generic Sensor API hat (RelativeOrientationSensor, Chrome
  // Android), liefert sie die Lage direkt als Quaternion mit eigenem Zeitstempel (genauer, 60 Hz, ohne Euler-Umweg und
  // ohne Kompass, der neben Metallschienen springt). Sie wird erst genommen, wenn ihre Senkrechte 10 Proben lang zu der
  // von deviceorientation passt (sonst bleibt alles wie bisher); beim Wechsel der Quelle wird die Gier angeglichen,
  // damit die Strecke nicht springt. mk.proben haben immer q (Geraet -> Erde, im Erdsystem der App).
  const VF_GY_QUELLE_MS = 300;   // so lange darf die gewaehlte Quelle schweigen, dann die andere
  function vfGyQuelleProbe(mk, quelle, t, qRoh, euler) {
    const jetzt = performance.now();
    const letzt = mk.qLetzt || (mk.qLetzt = {});
    letzt[quelle] = { t: jetzt, q: qRoh };
    if (!mk.quelle) mk.quelle = 'do';
    if (quelle === 'gs' && mk.quelle !== 'gs') {
      const d = letzt.do;
      if (d && jetzt - d.t < 200) {
        const a = vfGyQOben(qRoh), b = vfGyQOben(d.q);
        const w = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
        if (w < 10 * Math.PI / 180) mk.gsGut = (mk.gsGut || 0) + 1; else { mk.gsGut = 0; mk.gsSchlecht = (mk.gsSchlecht || 0) + 1; }
      } else if (!d && jetzt - (mk.t0 || 0) > 1500) mk.gsGut = (mk.gsGut || 0) + 1;   // Geraet ohne deviceorientation
      if (mk.gsGut >= 10 && (mk.gsSchlecht || 0) < 20) vfGyQuelleWechsel(mk, 'gs');
    } else if (quelle === 'do' && mk.quelle === 'gs' && !(letzt.gs && jetzt - letzt.gs.t < VF_GY_QUELLE_MS)) {
      vfGyQuelleWechsel(mk, 'do');
    }
    if (quelle !== mk.quelle) return;
    const off = mk.qOff && mk.qOff[quelle];
    const q = off ? vfGyQMal(off, qRoh) : qRoh;
    const p = { t, q };
    if (euler) { p.a = euler[0]; p.b = euler[1]; p.g = euler[2]; }
    const P = mk.proben;
    if (P.length && t <= P[P.length - 1].t) p.t = P[P.length - 1].t + 0.01;
    P.push(p);
    if (P.length > 40) P.shift();
  }
  function vfGyQuelleWechsel(mk, neu) {
    const P = mk.proben, roh = mk.qLetzt && mk.qLetzt[neu];
    mk.qOff = mk.qOff || {};
    // Gier so angleichen, dass die neue Quelle dort weitermacht, wo die alte war.
    // Die alten Proben bleiben (schon im Erdsystem der App): Slerp zur ersten neuen ist dann glatt.
    if (P.length && roh) mk.qOff[neu] = vfGyQGierAusgleich(P[P.length - 1].q, roh.q);
    mk.quelle = neu;
  }
  function vfGyLageSensorStart(mk) {
    try {
      if (typeof window.RelativeOrientationSensor !== 'function') return;
      const s = new window.RelativeOrientationSensor({ frequency: 60, referenceFrame: 'device' });
      s.onreading = () => {
        const q = s.quaternion;
        if (!q || q.length !== 4) return;
        const jetzt = performance.now(), ts = typeof s.timestamp === 'number' && Math.abs(s.timestamp - jetzt) < 1000 ? s.timestamp : jetzt;
        vfGyQuelleProbe(mk, 'gs', ts, vfGyQNorm([q[3], q[0], q[1], q[2]]));   // API: [x, y, z, w]
      };
      s.onerror = () => { try { s.stop(); } catch (e) { /* egal */ } if (mk.gsensor === s) mk.gsensor = null; };
      s.start();
      mk.gsensor = s;
    } catch (e) { mk.gsensor = null; }
  }

  // ---- v1.9.13: ONE-EURO-FILTER AUF DER LAGE UND KREISEL-VORHERSAGE ---------------------------------------------------
  // Vorher: Lagesensor ungefiltert (Zittern) und beim Platzieren/ohne Bodenverfolgung fest auf "jetzt - 50 ms". Jetzt ein
  // One-Euro-Filter (Casiez 2012) im Tangentialraum der Quaternion: in Ruhe niedrige Grenzfrequenz (ruhig), bei Drehung
  // hohe (kaum Verzug). Ist die letzte Lageprobe aelter als der Zeitpunkt des Kamerabildes, wird mit der Drehrate des
  // Kreisels (devicemotion) bis dorthin weitergedreht (hoechstens 80 ms), statt die alte Lage stehen zu lassen.
  const VF_GY_EURO = { min: 1.2, beta: 0.35, dc: 1.0 };   // Hz, Hz je Grad/s, Hz
  function vfGyEuroQ(st, q, t, p) {
    p = p || VF_GY_EURO;
    if (!st.q || !(t - st.t < 500)) { st.q = q.slice(); st.dv = [0, 0, 0]; st.t = t; return q.slice(); }
    if (!(t > st.t)) return st.q.slice();
    const dt = (t - st.t) / 1000;
    st.t = t;
    const al = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    const d = vfGyQRotvek(vfGyQMal(vfGyQKonj(st.q), q));
    // Drehrate als VEKTOR glaetten (Grad/s), erst dann der Betrag: Rauschen mittelt sich so heraus (wie das
    // vorzeichenbehaftete Tempo im Original-Filter); der Betrag der verrauschten Einzelwerte waere immer zu gross.
    const k = al(p.dc), s = 180 / Math.PI / dt;
    st.dv = st.dv.map((x, i) => x + k * (d[i] * s - x));
    const a = al(p.min + p.beta * Math.hypot(st.dv[0], st.dv[1], st.dv[2]));
    st.q = vfGyQNorm(vfGyQMal(st.q, vfGyQAusRotvek([d[0] * a, d[1] * a, d[2] * a])));
    return st.q.slice();
  }
  // Kamera -> Erde von t0 auf t1 mit dem Kreisel weiterdrehen (C(t1) = C(t0) R, R aus vfMkGyroDreh).
  function vfGyVorhersage(qC, t0, t1) {
    if (!(t1 > t0)) return qC;
    return vfGyQNorm(vfGyQMal(qC, vfGyQAusMat(vfMkGyroDreh(t0, Math.min(t1, t0 + 80)))));
  }
  // Die Lage (Kamera -> Erde, Quaternion) fuer das gerade gezeigte Kamerabild: Probe von jetzt - Verzug, wenn noetig mit
  // dem Kreisel vorhergesagt, dann One-Euro. null ohne Proben.
  function vfGyLageJetzt(mk, jetzt) {
    const ziel = jetzt - vfGyVerzug(mk), o = vfGyProbe(mk.proben, ziel);
    if (!o) return null;
    let q = vfGyLageQ(o, vfMkBildWinkel());
    if (o.t < ziel - 2 && vfMkGyroLive(jetzt)) { q = vfGyVorhersage(q, o.t, ziel); mk.vorhergesagt = ziel - o.t; } else mk.vorhergesagt = 0;
    return vfGyEuroQ(mk.euro || (mk.euro = {}), q, jetzt);
  }

  // ---- v1.9.13: BILDSCHIRMDREHUNG ---------------------------------------------------------------------------------------
  // Dreht sich der Bildschirm (Hoch-/Querformat), drehen sich die Kameraachsen um w2 - w1 um die Blickachse:
  // Kamera_neu = Rz(w2 - w1) Kamera_alt. Die angezeigte Lage wird so umgerechnet (kein Sprung), die Bodenverfolgung
  // startet mit ihr neu (die Bildpunkte liegen jetzt anders), Kreiselproben in alten Achsen werden verworfen.
  function vfGyRz4(grad) {
    const a = grad * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }
  function vfGyBildschirmPruefen(mk, winkel) {
    if (mk.winkel === undefined) { mk.winkel = winkel; return false; }
    if (mk.winkel === winkel) return false;
    const d = winkel - mk.winkel;
    mk.winkel = winkel;
    mk.euro = null;
    if (typeof vfMkGyro !== 'undefined') vfMkGyro.proben = [];
    if (mk.anz) {
      mk.anz = vfMal(vfGyRz4(d), mk.anz);
      if (mk.worker) { mk.flussStart = mk.anz.slice(); mk.flussBehalten = false; mk.ignorBis = mk.n; mk.wartet = false; }
      mk.vC = null; mk.vposeC = null; mk.vpose = null; mk.vPaare = [];
    }
    return true;
  }

  // ---- v1.9.13: KAMERAVERZUG MESSEN -----------------------------------------------------------------------------------
  // Der feste Schaetzwert VF_GY_VERZUG_MS (50 ms) ist nur noch der Anfang. Waehrend die Bodenverfolgung laeuft, misst
  // jedes Bildpaar die Drehung der Kamera zwischen zwei Bildern; der Kreisel misst dieselbe Drehung, nur ohne Verzug.
  // Gesucht ist die Verschiebung L (0 bis 160 ms), bei der beide am besten zusammenpassen (kleinste Quadrate ueber die
  // Drehvektoren). Gelernt wird nur bei deutlicher Bewegung und klarem Minimum; der Wert gilt je Geraet (localStorage).
  const VF_GY_VERZUG_STORE = 'omegasim-vf-gyro-verzug';
  function vfGyVerzug(mk) { return mk && mk.verzug > 0 ? mk.verzug : VF_GY_VERZUG_MS; }
  function vfGyVerzugGespeichert() { try { const v = +localStorage.getItem(VF_GY_VERZUG_STORE); return v >= 5 && v <= 200 ? v : null; } catch (e) { return null; } }
  // Kreiselproben ({t, w} in rad/s, Bildschirmachsen) aufsummiert: je Probe die Lage seit der ersten (Quaternion), damit
  // die Drehung zwischen zwei beliebigen Zeitpunkten ohne neue Schleife ueber alle Proben geht.
  function vfGyKreiselSumme(P) {
    const S = [];
    let q = [1, 0, 0, 0];
    for (let i = 0; i < P.length; i++) {
      S.push(q);
      if (i + 1 < P.length) { const dt = (P[i + 1].t - P[i].t) / 1000, w = P[i].w; q = vfGyQNorm(vfGyQMal(q, vfGyQAusRotvek([w[0] * dt, w[1] * dt, w[2] * dt]))); }
    }
    return S;
  }
  function vfGyKreiselBei(P, S, t) {
    let lo = 0, hi = P.length - 1;
    if (t <= P[0].t) return S[0];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].t <= t) lo = m; else hi = m; }
    const i = t >= P[hi].t ? hi : lo, dt = (t - P[i].t) / 1000, w = P[i].w;
    return vfGyQMal(S[i], vfGyQAusRotvek([w[0] * dt, w[1] * dt, w[2] * dt]));
  }
  // paare: [{ t0, t1, v }] mit v = Drehvektor der Bild-Lage von t0 auf t1 (Kamerasystem, D = R1 R0^T).
  function vfGyVerzugSchaetzen(paare, proben) {
    const P = proben || [];
    const Q = (paare || []).filter((p) => Math.hypot(p.v[0], p.v[1], p.v[2]) > 0.004 && p.t0 - 170 > (P.length ? P[0].t : Infinity));
    if (Q.length < 12 || P.length < 10) return null;
    const S = vfGyKreiselSumme(P), kosten = [];
    for (let L = 0; L <= 160; L += 5) {
      let k = 0;
      for (const p of Q) {
        // Kreisel: C(t1) = C(t0) R, die Bild-Lage dreht mit R^T: Drehvektor von R^T = -Drehvektor von R.
        const g = vfGyQRotvek(vfGyQMal(vfGyQKonj(vfGyKreiselBei(P, S, p.t0 - L)), vfGyKreiselBei(P, S, p.t1 - L)));
        k += (p.v[0] + g[0]) ** 2 + (p.v[1] + g[1]) ** 2 + (p.v[2] + g[2]) ** 2;
      }
      kosten.push(k);
    }
    let i = 0;
    for (let j = 1; j < kosten.length; j++) if (kosten[j] < kosten[i]) i = j;
    let ms = i * 5;
    if (i > 0 && i < kosten.length - 1) { const a = kosten[i - 1], b = kosten[i], c = kosten[i + 1], n = a - 2 * b + c; if (n > 0) ms += 2.5 * (a - c) / n; }
    const mittel = kosten.reduce((s, k) => s + k, 0) / kosten.length;
    return { ms, guete: mittel > 0 ? 1 - kosten[i] / mittel : 0, n: Q.length };
  }
  // Je Bodenmessung (vfGyFlussAntwort): Paar merken, alle 1,5 s schaetzen, weich nachfuehren.
  function vfGyVerzugLernen(mk, poseAlt, tAlt, pose, t) {
    if (!poseAlt || !(t > tAlt) || t - tAlt > 150) return;
    const R0 = [poseAlt[0], poseAlt[4], poseAlt[8], poseAlt[1], poseAlt[5], poseAlt[9], poseAlt[2], poseAlt[6], poseAlt[10]];
    const R1 = [pose[0], pose[4], pose[8], pose[1], pose[5], pose[9], pose[2], pose[6], pose[10]];
    const D = vfGy3(R1, [R0[0], R0[3], R0[6], R0[1], R0[4], R0[7], R0[2], R0[5], R0[8]]);
    const P = mk.vPaare || (mk.vPaare = []);
    P.push({ t0: tAlt, t1: t, v: vfGyQRotvek(vfGyQAusMat(D)) });
    while (P.length && t - P[0].t0 > 3000) P.shift();
    if (t - (mk.verzugAt || 0) < 1500) return;
    mk.verzugAt = t;
    const e = vfGyVerzugSchaetzen(P, vfMkGyro.proben);
    mk.verzugMessung = e;
    if (!e || e.guete < 0.5 || e.n < 15) return;
    mk.verzug = Math.max(5, Math.min(200, vfGyVerzug(mk) + (e.ms - vfGyVerzug(mk)) * 0.3));
    try { localStorage.setItem(VF_GY_VERZUG_STORE, String(Math.round(mk.verzug))); } catch (err) { /* egal */ }
  }

  // ---- v1.9.13: SPRUNGDAEMPFUNG -----------------------------------------------------------------------------------------
  // Findet die Bodenverfolgung die Strecke nach einem Aussetzer wieder oder korrigiert sie grob (Schluesselbild), sprang
  // die Strecke bisher in einem Bild an den neuen Platz. Jetzt wird die neue Lage sofort uebernommen, der Unterschied zur
  // bisher gezeigten Lage aber als Korrektur E im Bodensystem gemerkt (gezeigt = Lage * E) und klingt mit
  // VF_GY_SPRUNG_TAU ab: die Strecke gleitet in gut 0,4 s an ihren Platz. Im Bodensystem, damit Drehungen der Kamera
  // waehrenddessen richtig mitgehen.
  const VF_GY_SPRUNG_TAU = 140;   // ms
  function vfGySprungMerken(mk, gezeigt, neu, jetzt) {
    mk.sprungE = vfMal(vfMkStarrInv(neu), gezeigt);
    mk.sprungT = jetzt;
  }
  function vfGySprungAbklingen(E, k) {
    const R = [E[0], E[4], E[8], E[1], E[5], E[9], E[2], E[6], E[10]];
    const v = vfGyQRotvek(vfGyQAusMat(R)), M = vfGyQMat(vfGyQAusRotvek([v[0] * k, v[1] * k, v[2] * k]));
    return [M[0], M[3], M[6], 0, M[1], M[4], M[7], 0, M[2], M[5], M[8], 0, E[12] * k, E[13] * k, E[14] * k, 1];
  }
  // Die gezeigte Lage (ohne Abklingen; fuer den Sprungbeginn).
  function vfGyGezeigt(mk) { return mk.sprungE && mk.anz ? vfMal(mk.anz, mk.sprungE) : mk.anz; }
  function vfGySprungAnzeige(mk, pose, jetzt) {
    if (!mk.sprungE || !pose) return pose;
    const dt = Math.max(0, jetzt - (mk.sprungT || jetzt));
    mk.sprungT = jetzt;
    const E = vfGySprungAbklingen(mk.sprungE, Math.exp(-dt / VF_GY_SPRUNG_TAU));
    const rest = Math.hypot(E[12], E[13], E[14]) + Math.acos(Math.max(-1, Math.min(1, (E[0] + E[5] + E[10] - 1) / 2))) * 1000;
    mk.sprungE = rest < 0.1 ? null : E;
    return mk.sprungE ? vfMal(pose, mk.sprungE) : pose;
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
    // v1.9.13: Kamera (Name, Zoom, ggf. Bildwinkel) fuer vfArBildwinkel; gelernter Kameraverzug dieses Geraets.
    vfArKameraInfo(mk);
    mk.verzug = vfGyVerzugGespeichert() || VF_GY_VERZUG_MS;
    // v1.7.62: Bodenverfolgung (60j-ar-boden.js) im Worker, Kreisel fuer Vorhersage und Aussetzer.
    vfMkGyroStart();
    vfGyFlussWorker(mk);
    // v1.9.13: jede Probe sofort als Quaternion (vfGyQuelleProbe), dazu die Generic Sensor API, wo vorhanden.
    mk.oriH = (e) => {
      if (e.alpha === null && e.beta === null && e.gamma === null) return;
      const a = e.alpha || 0, b = e.beta || 0, g = e.gamma || 0;
      vfGyQuelleProbe(mk, 'do', performance.now(), vfGyQAusEuler(a, b, g), [a, b, g]);
    };
    window.addEventListener('deviceorientation', mk.oriH);
    vfGyLageSensorStart(mk);
    let ok = false;
    try { ok = (await vfArFreiVorladen()) && virtuellStarten({ marker: mk }); } catch (e) { log('Gyro-AR: ' + e.message, 'warn'); }
    // v1.7.116: ein verzoegerter Start (true, aber noch ohne Schicht) zaehlt als nicht gestartet.
    if (ok && !vfArStartEcht(() => VF.marker === mk)) ok = false;
    vfArKnopf('');
    vfGyLaeuft = false;
    if (!ok && VF.marker === mk && !VF.aktiv) VF.marker = null; // v1.7.116
    if (!ok) { window.removeEventListener('deviceorientation', mk.oriH); vfMkGyroStopp(); try { if (mk.gsensor) mk.gsensor.stop(); } catch (e) { /* egal */ } try { if (mk.worker) mk.worker.terminate(); } catch (e) { /* egal */ } stream.getTracks().forEach((tr) => tr.stop()); return; }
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
    const pl = knopf('vf-gy-platz'), ho = knopf('vf-gy-hoehe'), ms = knopf('vf-mk-massstab'), bw = knopf('vf-gy-bw');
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
      // v1.9.13: Bildwinkel (Winkelzeichen mit Zahl); offen = gedrueckt.
      const g = vfArBildwinkel(mk), tb = t('Bildwinkel') + ' ' + vfGyBwText(g.grad);
      bw.innerHTML = svg('<path d="M3 20L12 4M3 20h18" fill="none" stroke="currentColor" stroke-width="1.6"/>' + schrift(Math.round(g.grad), 9, 15));
      bw.title = tb; bw.setAttribute('aria-label', tb); bw.setAttribute('aria-pressed', sch.querySelector('.vf-gy-bw-feld') ? 'true' : 'false');
    };
    bw.onclick = (e) => {
      e.stopPropagation();
      const offen = sch.querySelector('.vf-gy-bw-feld');
      if (offen) offen.remove(); else vfGyBwFeld(sch, mk, texte);
      texte();
    };
    pl.onclick = (e) => {
      e.stopPropagation();
      mk.sprungE = null;   // v1.9.13: bewusstes Neu-Setzen darf springen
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
      mk.sprungE = null;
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
    if (kn) { for (const b of [pl, ho, ms, bw]) kn.insertBefore(b, vor || null); }
    else { const leiste = document.createElement('div'); leiste.className = 'vf-mk-leiste vf-gy-leiste'; leiste.append(pl, ho, ms, bw); sch.appendChild(leiste); }
  }
  function vfGyBwText(grad) { const s = String(Math.round(grad * 2) / 2); return (lang === 'de' ? s.replace('.', ',') : s) + '°'; }
  // v1.9.13 (WIP): Bildwinkel abgleichen. Mit falschem Bildwinkel bewegt sich die Strecke beim Neigen anders als der
  // Boden im Bild (zu kleiner Winkel: sie rutscht mit, zu grosser: gegen die Bewegung). Der Regler aendert die Anzeige
  // sofort; beim Loslassen wird der Wert fuer diese Kamera gespeichert und die Bodenverfolgung mit ihm neu gestartet.
  function vfGyBwFeld(sch, mk, nachher) {
    const d = document.createElement('div');
    d.className = 'vf-gy-bw-feld';
    d.innerHTML = '<b></b><div class="vf-gy-bw-zeile"><input type="range" min="' + VF_AR_BW_MIN + '" max="' + VF_AR_BW_MAX + '" step="0.5"><span class="vf-gy-bw-wert"></span></div>'
      + '<small></small><div class="vf-gy-bw-zeile"><button type="button" data-bw="zurueck"></button><button type="button" data-bw="fertig"></button></div>';
    d.querySelector('b').innerHTML = t('Bildwinkel abgleichen') + ' <span class="wip-tag">WIP</span>';
    d.querySelector('small').textContent = t('Strecke platzieren und das Handy langsam auf und ab neigen. Rutscht die Strecke über den Boden, den Regler schieben, bis sie liegen bleibt. Der Wert gilt für diese Kamera.');
    const r = d.querySelector('input'), wert = d.querySelector('.vf-gy-bw-wert');
    const zb = d.querySelector('[data-bw="zurueck"]'), fe = d.querySelector('[data-bw="fertig"]');
    zb.textContent = t('Zurücksetzen'); fe.textContent = t('Fertig');
    r.setAttribute('aria-label', t('Bildwinkel'));
    const zeigen = () => { const g = vfArBildwinkel(mk); r.value = String(g.grad); wert.textContent = vfGyBwText(g.grad) + (g.quelle === 'abgleich' ? '' : ' (' + t('Standard') + ')'); };
    const neuStarten = () => { if (mk.anz && mk.worker) { mk.flussStart = mk.anz.slice(); mk.flussBehalten = false; mk.vC = null; mk.vposeC = null; mk.vpose = null; mk.vPaare = []; } };
    r.addEventListener('input', () => { vfArBwSetzen(mk, +r.value); zeigen(); nachher(); });
    r.addEventListener('change', () => { vfArBwSetzen(mk, +r.value); neuStarten(); zeigen(); nachher(); });
    zb.onclick = (e) => { e.stopPropagation(); vfArBwSetzen(mk, null); neuStarten(); zeigen(); nachher(); };
    fe.onclick = (e) => { e.stopPropagation(); d.remove(); nachher(); };
    // Beruehrungen im Feld nicht an die Fahrsteuerung darunter weitergeben.
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) d.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    zeigen();
    sch.appendChild(d);
    return d;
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
    // v1.9.13: dazu Quelle der Lage (Sensor-API oder deviceorientation), gemessener Verzug und Bildwinkel.
    d.textContent = t('Lage') + ': ' + quelle + (mk.quelle === 'gs' ? ' (Sensor-API)' : '') + (mk.worker ? ' · ' + t('Boden') + ' ' + (S.inl || 0) + '/' + (S.anz || 0) + ' ' + t('Punkte') + ' · ' + (S.ms || 0) + ' ms' : '')
      + ' · ' + t('Verzug') + ' ' + Math.round(vfGyVerzug(mk)) + ' ms · ' + vfGyBwText(vfArBildwinkel(mk).grad)
      + (mk.fehler ? ' · ⚠ ' + String(mk.fehler).slice(0, 60) : '');
  }
  // Ein Bild der Gyro-AR (nach Loeschen und Kamerabild in vfMkMalen).
  function vfGyMalen(gl, mk, W, H, jetzt) {
    // v1.9.13: Bildschirmdrehung zuerst (rechnet die angezeigte Lage um), dann die Lage als Quaternion fuer das gezeigte
    // Kamerabild (Verzug gemessen, Kreisel-Vorhersage, One-Euro; vfGyLageJetzt).
    vfGyBildschirmPruefen(mk, vfMkBildWinkel());
    const PR = mk.proben, live = !!(PR.length && jetzt - PR[PR.length - 1].t < 1000);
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
    const qC = vfGyLageJetzt(mk, jetzt);
    if (!qC) return;
    const C = vfGyQMat(qC);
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
      vfGyAnzeigeLot(mk, [C[6], C[7], C[8]], jetzt);
      // v1.9.13: Spruenge der Bodenverfolgung gleiten aus (vfGySprungAnzeige).
      pose = vfGySprungAnzeige(mk, mk.anz, jetzt);
    }
    if (!pose) pose = vfGyPose(C, p);
    vfGyDiagnose(mk, jetzt);
    gl.enable(gl.DEPTH_TEST);
    const blick = vfMal(pose, vfMkWelt());
    const pv = vfMal(vfMkProjektion(mk, W, H, 20, 60000), blick);
    VF.augeJetzt = vfMkAuge(blick);
    vfSzeneMalen(gl, pv, blick, VF.augeJetzt);
  }
