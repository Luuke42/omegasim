  // ==================================================================================================
  // GRAFIK ULTRA (v1.7.17, WIP) - Paket 7 der Liste vom 29.11.
  // ==================================================================================================
  // BESTELLT: "Ultra-Grafikmodus" mit besserem Rauch (Sprites, die sich drehen und wachsen), Reifenspuren und mehr
  // Aufloesung. Ultra baut auf Quality auf (vfGrafikQual() ist auch in Ultra wahr) und legt drei Dinge drauf:
  //   - Rauch als zur Kamera gedrehte, weiche Wolken-Sprites (eigene Textur, aus Rauschen gemalt), die beim Aufsteigen
  //     wachsen und sich langsam drehen, von hinten nach vorn gezeichnet; mehr Wolken (Rauchstufe 2 statt 1,5);
  //   - Reifenspuren: rutscht die Hinterachse (Schraeglauf > 0,15 rad, ab 3 m/s, oder im Drift-Modell > 10 Grad), legen
  //     beide Hinterraeder dunkle Streifen auf die Fahrbahn (Ringpuffer, VF_SPUR_MAX Abschnitte, die aeltesten fallen weg);
  //   - Aufloesung bis 2-fach auf dem Handy (Quality 1,5).
  // Die Bildraten-Wache (vfWacheMessen) nimmt die Ultra-Zugaben schon mit ihrer ersten Stufe weg.
  // v1.7.20: dazu eingebranntes Licht (Lightmap fuer Bahn und Boden, vfUltraLichtBacken, unten).
  const VF_SPUR_MAX = 1600;
  function vfGrafikUltra() { return vfGrafik() === 'ultra'; }
  function vfUltraAn() { return !!(VF.ultra && vfWacheStufe() < 1 && !VF.ar && !VF.marker && !VF.vr); }

  // ---- Rauch-Sprites ----
  function vfUltraRauchTextur(gl) {
    const N = 128, c = document.createElement('canvas');
    c.width = N; c.height = N;
    const x = c.getContext('2d');
    x.clearRect(0, 0, N, N);
    // Viele weiche Kleckse um die Mitte: ergibt eine unregelmaessige, nach aussen auslaufende Wolke.
    let saat = 7;
    const zufall = () => { saat = (saat * 16807) % 2147483647; return (saat - 1) / 2147483646; };
    for (let i = 0; i < 26; i++) {
      const w = zufall() * Math.PI * 2, r = zufall() * N * 0.22, px = N / 2 + Math.cos(w) * r, py = N / 2 + Math.sin(w) * r;
      const rad = N * (0.14 + zufall() * 0.16);
      const g = x.createRadialGradient(px, py, 0, px, py, rad);
      const hell = Math.round(200 + zufall() * 55);
      g.addColorStop(0, 'rgba(' + hell + ',' + hell + ',' + hell + ',0.35)');
      g.addColorStop(1, 'rgba(' + hell + ',' + hell + ',' + hell + ',0)');
      x.fillStyle = g;
      x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2); x.fill();
    }
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tx;
  }
  function vfUltraRauchProg(gl) {
    const vs = 'attribute vec2 e; uniform mat4 pv; uniform vec3 mitte; uniform vec3 re; uniform vec3 ob; uniform float gr; uniform float dreh; varying vec2 uv;'
      + 'void main(){ float c = cos(dreh), s = sin(dreh); vec2 r = vec2(c * e.x - s * e.y, s * e.x + c * e.y);'
      + ' vec3 p = mitte + (re * r.x + ob * r.y) * gr; uv = e * 0.5 + 0.5; gl_Position = pv * vec4(p, 1.0); }';
    const fs = 'precision mediump float; uniform sampler2D tx; uniform float alf; uniform vec3 farbe; varying vec2 uv;'
      + 'void main(){ vec4 t = texture2D(tx, uv); gl_FragColor = vec4(farbe * (0.8 + 0.2 * t.r), t.a * alf); }';
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    const u = (n) => gl.getUniformLocation(p, n);
    return { p, b, e: gl.getAttribLocation(p, 'e'), pv: u('pv'), mitte: u('mitte'), re: u('re'), ob: u('ob'), gr: u('gr'), dreh: u('dreh'),
      tx: u('tx'), alf: u('alf'), farbe: u('farbe'), textur: vfUltraRauchTextur(gl), f16: new Float32Array(16) };
  }
  // Zeichnet VF.rauch als Sprites. true, wenn gezeichnet (sonst zeichnet vfSzeneMalen die Ikosaeder).
  function vfUltraRauchMalen(gl, pv, blick, auge) {
    if (!vfUltraAn() || !VF.rauch || !VF.rauch.length) return false;
    if (VF.ultraRauch === undefined) VF.ultraRauch = vfUltraRauchProg(gl);
    const P = VF.ultraRauch;
    if (!P) return false;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
    gl.uniformMatrix4fv(P.pv, false, P.f16);
    // Kamera-Achsen aus der Blickmatrix (Zeilen des Drehteils).
    gl.uniform3f(P.re, blick[0], blick[4], blick[8]);
    gl.uniform3f(P.ob, blick[1], blick[5], blick[9]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, P.textur);
    gl.uniform1i(P.tx, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, P.b);
    gl.enableVertexAttribArray(P.e);
    gl.vertexAttribPointer(P.e, 2, gl.FLOAT, false, 8, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const a = auge || [0, 0, 0];
    // v1.7.32 (Leistung): von hinten nach vorn sortiert nur jedes dritte Bild (dazwischen die alte Reihenfolge plus neue Wolken).
    VF.rauchTakt = ((VF.rauchTakt || 0) + 1) % 3;
    let liste;
    if (VF.rauchTakt === 0 || !VF.rauchReihe) {
      liste = VF.rauch.slice().sort((p, q) => Math.hypot(q.x - a[0], q.y - a[1], q.z - a[2]) - Math.hypot(p.x - a[0], p.y - a[1], p.z - a[2]));
      VF.rauchReihe = liste;
    } else {
      const lebt = new Set(VF.rauch);
      liste = VF.rauchReihe.filter((p) => lebt.has(p));
      const drin = new Set(liste);
      for (const p of VF.rauch) if (!drin.has(p)) liste.push(p);
      VF.rauchReihe = liste;
    }
    for (const p of liste) {
      const u = p.t / p.leben, s = (p.s0 + (p.s1 - p.s0) * Math.sqrt(u)) * 1.15;
      const ckVis = typeof vfRauchCockpitSicht === 'function' ? vfRauchCockpitSicht(p, s, a) : 1;
      const alf = Math.min(0.42, p.a0 * 0.8) * (1 - u) * Math.min(1, u * 6) * vfRallyeStaubSicht(p, a) * ckVis;
      if (alf <= 0.002) continue;
      gl.uniform3f(P.mitte, p.x, p.boden === undefined ? p.y : Math.max(p.y, p.boden + s * 0.5), p.z);   // Rallye: die Wolke liegt auf dem Boden, statt hart von ihm abgeschnitten zu werden
      gl.uniform1f(P.gr, s);
      gl.uniform1f(P.dreh, p.dreh + u * (p.spin || 1.2));
      gl.uniform1f(P.alf, alf);
      const g = 0.86 - 0.12 * u;
      if (p.farbe) gl.uniform3f(P.farbe, p.farbe[0] * (1.15 - 0.15 * u), p.farbe[1] * (1.15 - 0.15 * u), p.farbe[2] * (1.15 - 0.15 * u));   // v1.7.95: Staub
      else gl.uniform3f(P.farbe, g, g, g * 1.02);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(P.e);
    return true;
  }

  // ---- Reifenspuren ----
  function vfUltraSpurenSchritt() {
    if (!vfUltraAn() || VF.hubschrauber) { if (VF.spurLetzt) VF.spurLetzt = null; return; }
    const S = VF.spuren || (VF.spuren = { daten: new Float32Array(VF_SPUR_MAX * 36), n: 0, i: 0, b: null, schmutzig: false });
    const vMs = Math.abs(VF.dp ? VF.dp.vx : ((typeof physEngine !== 'undefined' && physEngine.state ? physEngine.state.speedKmh || 0 : 0) * REAL_SCALE / 3.6));
    const aH = VF.dyn && VF.dyn.aH ? Math.abs(VF.dyn.aH) : 0;
    const rad = VF.dyn && VF.dyn.rad ? VF.dyn.rad : null;
    const lcSpurH = !!(rad && (Math.max(rad[2].kap || 0, rad[3].kap || 0) > 0.125 || Math.max(Math.abs(rad[2].alL || 0), Math.abs(rad[3].alL || 0)) > 0.16));
    const lcBlockV = !!(rad && ((VF.dyn.blockV || 0) > 0.15 || Math.max(rad[0].kap || 0, rad[1].kap || 0) > 0.125));
    const driftW = VF.dp && VF.dp.vx > 1 ? Math.abs(Math.atan2(VF.dp.vy || 0, VF.dp.vx)) : 0;
    const rutscht = vMs > 3 && (aH > 0.15 || driftW > 10 * Math.PI / 180 || lcSpurH || lcBlockV);
    const h = VF.h * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    const langs = (lcBlockV && !lcSpurH) ? -VF_AUTO.L * 0.30 : VF_AUTO.L * 0.32, quer = VF_AUTO.B * 0.42;
    const hz = ((VF.hoehe && typeof vfHzSpieler === 'function') ? vfHzSpieler().z : (VF.gel ? vfGelH(VF.x, VF.y) : 0)) + ((VF.frei && VF.frei.matteUeber > 0) ? VF.frei.matteUeber : 0);
    const raeder = [-1, 1].map((seite) => [VF.x - fx * langs + rx * quer * seite, hz + 0.03, VF.y - fz * langs + rz * quer * seite]);
    if (!rutscht) { VF.spurLetzt = null; return; }
    const L = VF.spurLetzt;
    VF.spurLetzt = raeder;
    if (!L) return;
    const breit = VF_AUTO.B * 0.07;
    for (let k = 0; k < 2; k++) {
      const a = L[k], b = raeder[k], dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
      if (len < 0.02 || len > VF_AUTO.L) continue;
      const nx = -dz / len * breit, nz = dx / len * breit;
      const ecken = [[a[0] + nx, a[1], a[2] + nz], [a[0] - nx, a[1], a[2] - nz], [b[0] - nx, b[1], b[2] - nz],
        [a[0] + nx, a[1], a[2] + nz], [b[0] - nx, b[1], b[2] - nz], [b[0] + nx, b[1], b[2] + nz]];
      const o = S.i * 36;
      if (!S.neu) S.von = S.i;   // v1.7.116: nur die neuen Stuecke hochladen (statt 230 KB je Bild)
      S.neu = (S.neu || 0) + 1;
      for (let j = 0; j < 6; j++) { const q = o + j * 6, e = ecken[j]; S.daten[q] = e[0]; S.daten[q + 1] = e[1]; S.daten[q + 2] = e[2]; S.daten[q + 3] = 0.04; S.daten[q + 4] = 0.04; S.daten[q + 5] = 0.045; }
      S.i = (S.i + 1) % VF_SPUR_MAX;
      S.n = Math.min(VF_SPUR_MAX, S.n + 1);
      S.schmutzig = true;
    }
  }
  function vfUltraSpurenMalen(gl, L) {
    const S = VF.spuren;
    if (!vfUltraAn() || !S || !S.n) return;
    if (!S.b) { S.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, S.b); gl.bufferData(gl.ARRAY_BUFFER, S.daten.byteLength, gl.DYNAMIC_DRAW); S.schmutzig = true; S.ganz = true; }
    gl.bindBuffer(gl.ARRAY_BUFFER, S.b);
    if (S.schmutzig) {
      const a = S.von || 0, m = S.neu || 0;
      if (S.ganz || !m || m >= VF_SPUR_MAX) gl.bufferSubData(gl.ARRAY_BUFFER, 0, S.daten);
      else if (a + m <= VF_SPUR_MAX) gl.bufferSubData(gl.ARRAY_BUFFER, a * 144, S.daten.subarray(a * 36, (a + m) * 36));
      else { gl.bufferSubData(gl.ARRAY_BUFFER, a * 144, S.daten.subarray(a * 36)); gl.bufferSubData(gl.ARRAY_BUFFER, 0, S.daten.subarray(0, (a + m - VF_SPUR_MAX) * 36)); }
      S.schmutzig = false; S.ganz = false; S.neu = 0;
    }
    gl.useProgram(VF.prog);
    for (let i = 0; i < 16; i++) L.w16[i] = VF_EINS[i];
    gl.uniformMatrix4fv(L.w, false, L.w16);
    gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
    gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
    const cull = gl.isEnabled(gl.CULL_FACE);   // die Streifen haben je nach Fahrtrichtung beide Drehsinne
    if (cull) gl.disable(gl.CULL_FACE);
    gl.uniform1f(L.alf, 0.42);
    gl.drawArrays(gl.TRIANGLES, 0, S.n * 6);
    gl.uniform1f(L.alf, 1.0);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
  }

  // ---- Eingebranntes Licht (v1.7.20, WIP) ----
  // BESTELLT (Paket 7): "baked lighting (Lightmap fuer Bahn und Boden)". Einmal beim Start der Fahrt (nur Ultra) wird ein
  // Lichtbild von oben gemalt, das der Flaechenshader (Quality-Programm, Einheit 3) mit der Farbe multipliziert:
  //   - sanfte Helligkeitswellen auf dem Rasen (wie Wolken- und Bodenunterschiede), die Fahrbahn bleibt gleichmaessig;
  //   - Kontaktschatten am aeusseren Rand der Strecke (Gras neben dem Randstreifen);
  //   - Schatten der Baeume in Sonnenrichtung (Sonne 0,35/0,9/0,25 wie im Shader) und Dunkel am Stammfuss;
  //   - Schatten von Bruecken (freie Strecken mit Hoehe) auf Boden und Fahrbahn darunter.
  // Kodierung: Grauwert 204 = Faktor 1 (Shader: * 1,25), so kann das Bild auch leicht aufhellen. Schattenfarbe leicht
  // blaeulich (Himmelslicht). Kosten je Bild: ein Texturzugriff; die Bildraten-Wache schaltet es mit Ultra ab.
  const VF_LM_NEUTRAL = 204;
  // Vorzeichen: Kruemmung (vfUltraKruemmung) mal Normale zeigt zur Kurveninnenseite (+1), siehe Selbsttest v1.7.26.
  const VF_LM_INNEN = -1;
  // Faktor f (0..1) als Farbe fuer 'multiply'; Schatten etwas blauer.
  function vfLmFarbe(f) {
    const k = Math.max(0, Math.min(1, f)), b = 1 + (1 - k) * 0.12;
    return 'rgb(' + Math.round(255 * k) + ',' + Math.round(255 * Math.min(1, k * (1 + (1 - k) * 0.05))) + ',' + Math.round(255 * Math.min(1, k * b)) + ')';
  }
  // pts/nrm: Mittellinie, orte: Baeume [x, z, hoch], N: Kantenlaenge in Pixeln. Liefert { cv, b: [x0, z0, 1/groesse, 1/groesse] }.
  function vfUltraLichtMalen(pts, nrm, orte, N) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    pts.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); });
    // Aufloesung fuer die Strecke: das Bild deckt die Strecke plus 160 Einheiten Rand (die Baeume stehen 140-820 weit weg;
    // nur die nahen werfen hier Schatten, die fernen sieht man nur in der Ferne). Ausserhalb bleibt der Faktor 1 (Rand neutral).
    x0 -= 160; z0 -= 160; x1 += 160; z1 += 160;
    const gr = Math.max(x1 - x0, z1 - z0), px = N / gr;
    const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
    const c = cv.getContext('2d');
    const welt = () => c.setTransform(px, 0, 0, px, -x0 * px, -z0 * px);
    // 1. Grund: sanfte Wellen (kleines Rauschbild, weich hochgezogen).
    c.setTransform(1, 0, 0, 1, 0, 0);
    const R = document.createElement('canvas'); R.width = 24; R.height = 24;
    const rc = R.getContext('2d'), rd = rc.createImageData(24, 24);
    let saat = 991 + pts.length;
    const zufall = () => { saat = (saat * 16807) % 2147483647; return (saat - 1) / 2147483646; };
    // v1.7.26: der Rasen leicht warm (Sonne), Schatten bleiben kuehl.
    for (let i = 0; i < 24 * 24; i++) { const v = Math.round(VF_LM_NEUTRAL + (zufall() - 0.5) * 60); rd.data.set([Math.min(255, v + 4), v, Math.max(0, v - 5), 255], i * 4); }
    rc.putImageData(rd, 0, 0);
    c.imageSmoothingEnabled = true;
    c.fillStyle = 'rgb(' + VF_LM_NEUTRAL + ',' + VF_LM_NEUTRAL + ',' + VF_LM_NEUTRAL + ')'; c.fillRect(0, 0, N, N);
    if ('filter' in c) c.filter = 'blur(' + (N / 40).toFixed(0) + 'px)';
    c.drawImage(R, -N / 24, -N / 24, N * 26 / 24, N * 26 / 24);
    if ('filter' in c) c.filter = 'none';
    welt();
    const S = [0.35, 0.9, 0.25], sl = Math.hypot(S[0], S[1], S[2]);
    const dx = -S[0] / S[1], dz = -S[2] / S[1];   // Schattenversatz je Einheit Hoehe
    const kante = (d) => pts.map((p, i) => [p.x + nrm[i].x * d, p.y + nrm[i].y * d]);
    const aussen = vfHalbW() + TRACK_KERB_W;
    const L = kante(aussen), Rr = kante(-aussen);
    const pfad = (P) => { P.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); };
    const weich = (r) => { if ('filter' in c) c.filter = 'blur(' + Math.max(1, r * px).toFixed(1) + 'px)'; };
    const scharf = () => { if ('filter' in c) c.filter = 'none'; };
    // 2. Kontaktschatten am Aussenrand: auf Rasen weiche Graskante, auf flachem Zimmerboden kaum Saum; danach die Strecke
    // samt leichtem Sicherheitspuffer neutral darueber, damit kein dunkles Texel in den weissen Aussenrand blutet.
    c.globalCompositeOperation = 'multiply';
    const istPlastik = typeof vfBahnArt === 'function' && vfBahnArt() !== 'asphalt' && !(typeof VF !== 'undefined' && VF.frei);
    const flachPlastik = istPlastik && (typeof vfRandFlach !== 'function' || vfRandFlach());
    const istRasen = typeof vfBodenArt === 'function' && typeof vfBodenWahl === 'function' && vfBodenArt(vfBodenWahl()).art === 'rasen';
    if (istRasen || !flachPlastik) {
      weich(istRasen ? 2.1 : (istPlastik ? 0.8 : 2.2));
      c.strokeStyle = vfLmFarbe(istRasen ? (flachPlastik ? 0.62 : 0.56) : (istPlastik ? 0.86 : 0.58));
      c.lineWidth = istRasen ? 5.5 : (istPlastik ? 1.4 : 5.5); c.lineJoin = 'round';
      c.beginPath(); pfad(L); c.stroke();
      c.beginPath(); pfad(Rr); c.stroke();
      scharf();
    }
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgb(' + VF_LM_NEUTRAL + ',' + VF_LM_NEUTRAL + ',' + VF_LM_NEUTRAL + ')';
    const Lf = flachPlastik ? kante(aussen + 0.35) : L, Rf = flachPlastik ? kante(-(aussen + 0.35)) : Rr;
    c.beginPath(); pfad(Lf); pfad(Rf); c.fill('evenodd');
    // v1.7.26 / v1.8.197: auf Asphalt dunkler Rand, Gummiabrieb, Risse und Teerflicken; auf Carrera-Kunststoff nur dezente
    // Fahrspur ohne Asphalt-Teerflicken oder Strassenrisse (Fotos 18056/21657).
    c.globalCompositeOperation = 'multiply';
    if (!istPlastik) {
      weich(1.2);
      c.strokeStyle = vfLmFarbe(0.86); c.lineWidth = 2.2;
      const innen = vfHalbW() - 1.0;
      c.beginPath(); pfad(kante(innen)); c.stroke();
      c.beginPath(); pfad(kante(-innen)); c.stroke();
    }
    if (typeof vfUltraKruemmung === 'function') {
      const kr = vfUltraKruemmung(pts);
      const ideal = pts.map((p, i) => { const off = Math.max(-0.62, Math.min(0.62, kr[i] * 22)) * vfHalbW() * VF_LM_INNEN; return [p.x + nrm[i].x * off, p.y + nrm[i].y * off]; });
      weich(2.4);
      c.strokeStyle = vfLmFarbe(istPlastik ? 0.93 : 0.84); c.lineWidth = VF_AUTO.B * 0.9;
      c.beginPath(); pfad(ideal); c.stroke();
    }
    scharf();
    for (let i = 0; !istPlastik && i < Math.min(140, pts.length); i++) {
      const k = Math.floor(zufall() * pts.length), p = pts[k], n = nrm[k], q = (zufall() - 0.5) * 1.6 * vfHalbW();
      const x = p.x + n.x * q, z = p.y + n.y * q, w = Math.atan2(n.y, n.x);
      if (zufall() < 0.45) {
        // Flicken: ein Rechteck, dunkler oder heller.
        c.save(); c.translate(x, z); c.rotate(w + (zufall() - 0.5) * 0.3);
        const gw = 1 + zufall() * 3.5, gh = 0.8 + zufall() * 2.5;
        if (zufall() < 0.6) { c.globalCompositeOperation = 'multiply'; c.fillStyle = vfLmFarbe(0.9); }
        else { c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(232,232,234,0.16)'; }
        c.fillRect(-gw / 2, -gh / 2, gw, gh);
        c.restore();
      } else {
        // Riss: ein kurzer Zickzack.
        c.globalCompositeOperation = 'multiply'; c.strokeStyle = vfLmFarbe(0.72); c.lineWidth = 0.18;
        c.beginPath(); c.moveTo(x, z);
        let cx = x, cz = z, r = zufall() * Math.PI * 2;
        for (let j = 0; j < 4; j++) { r += (zufall() - 0.5) * 1.4; cx += Math.cos(r) * (0.4 + zufall() * 0.9); cz += Math.sin(r) * (0.4 + zufall() * 0.9); c.lineTo(cx, cz); }
        c.stroke();
      }
    }
    c.globalCompositeOperation = 'source-over';
    // 3. Baeume: Dunkel am Stammfuss, Kronenschatten in Sonnenrichtung (laenglich), Stammschatten.
    c.globalCompositeOperation = 'multiply';
    for (const o of orte || []) {
      const x = o[0], z = o[1], h = o[2], rk = h * 0.3, hk = h * 0.62;
      if (x < x0 - 40 || x > x0 + gr + 40 || z < z0 - 40 || z > z0 + gr + 40) continue;
      const fuss = c.createRadialGradient(x, z, 0, x, z, rk * 0.9);
      fuss.addColorStop(0, vfLmFarbe(0.62)); fuss.addColorStop(1, vfLmFarbe(1));
      c.fillStyle = fuss; c.beginPath(); c.arc(x, z, rk * 0.9, 0, Math.PI * 2); c.fill();
      c.strokeStyle = vfLmFarbe(0.7); c.lineWidth = Math.max(0.6, h * 0.05);
      c.beginPath(); c.moveTo(x, z); c.lineTo(x + dx * h * 0.32, z + dz * h * 0.32); c.stroke();
      const sx = x + dx * hk, sz = z + dz * hk, w = Math.atan2(dz, dx);
      c.save(); c.translate(sx, sz); c.rotate(w); c.scale(sl / S[1], 1);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, rk);
      g.addColorStop(0, vfLmFarbe(0.55)); g.addColorStop(0.65, vfLmFarbe(0.62)); g.addColorStop(1, vfLmFarbe(1));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, rk, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    // 4. Bruecken: erhoehte Abschnitte werfen ihren Schatten (Streckenbreite) versetzt auf den Grund.
    weich(1.2);
    c.fillStyle = vfLmFarbe(0.58);
    for (let i = 0; i + 1 < pts.length; i++) {
      const za = pts[i].z || 0, zb = pts[i + 1].z || 0;
      if (za < 0.5 && zb < 0.5) continue;
      const ecke = (k, s, zz) => [pts[k].x + nrm[k].x * aussen * s + dx * zz, pts[k].y + nrm[k].y * aussen * s + dz * zz];
      const a1 = ecke(i, 1, za), a2 = ecke(i, -1, za), b1 = ecke(i + 1, 1, zb), b2 = ecke(i + 1, -1, zb);
      c.beginPath(); c.moveTo(a1[0], a1[1]); c.lineTo(b1[0], b1[1]); c.lineTo(b2[0], b2[1]); c.lineTo(a2[0], a2[1]); c.closePath(); c.fill();
    }
    scharf();
    c.globalCompositeOperation = 'source-over';
    c.setTransform(1, 0, 0, 1, 0, 0);
    return { cv, b: [x0, z0, 1 / gr, 1 / gr], px };
  }
  function vfUltraLichtBacken(gl, pts, nrm, orte) {
    const N = navigator.maxTouchPoints > 0 ? 1024 : 2048;
    const t0 = performance.now();
    const L = vfUltraLichtMalen(pts, nrm, orte, N);
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, L.cv);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    log('Virtuell: Licht eingebrannt (' + N + ' px, ' + Math.round(performance.now() - t0) + ' ms).', 'info');
    return { tex, b: L.b };
  }
