  // ==================================================================================================
  // GRAFIK ULTRA, ZWEITE STUFE (v1.7.26, WIP)
  // ==================================================================================================
  // BESTELLT: "Do all graphics improvements except More life around the track" (Vorschlagsliste vom 30.11.). Alles nur
  // in Ultra (vfUltraAn: Ultra gewaehlt, Bildraten-Wache noch nicht heruntergeschaltet, nicht AR):
  //   1. Spiegelungen: die Umgebungskarte zeigt neben dem Himmel auch Boden, Strecke und Baeume vom Auto aus (eine Seite
  //      der Wuerfelkarte je Bild, vfUltraUmwelt);
  //   2. Kontaktschatten: weicher dunkler Fleck unter jedem Auto (vfUltraBodenMalen);
  //   3. Lichter: Scheinwerferkegel auf der Fahrbahn (Abend/Morgen/Regen), Bremslicht-Schein, im Regen Spiegelstreifen
  //      der Lichter auf der nassen Fahrbahn;
  //   4. Dreck und Naesse: der Lack wird unten staubig (mehr neben der Bahn), im Regen dunkler und glaenzender; gluehende
  //      Bremsscheiben nach hartem Bremsen;
  //   5. Bewegungsunschaerfe der Raeder bei Tempo (vfUltraRadUnschaerfe, in vfModellZeichnen);
  //   6./7. Lichtbild staerker, dazu Ideallinie (dunkler Gummiabrieb), Risse und Flicken (vfUltraLichtMalen, 60g);
  //      nasse Fahrbahn im Regen (Flaechenshader);
  //   9. Wolkenschatten, die ueber die Strecke ziehen (Flaechenshader), Blendung beim Blick Richtung Sonne (vfUltraBlendung);
  //  10. mehr Grasbueschel am Rand (vfGrasBueschel mit doppelter Dichte) und Kiesbetten aussen in engen Kurven;
  //  11. Funken bei Beruehrungen und an der Brueckenwand, Gischt hinter den Autos im Regen;
  //  12. Tiefenunschaerfe in den Kameras am Rand (TV, Fahrer am Rand): scharf in der Hoehe des Autos, oben und unten weich.

  // ---- Bodenflecken (Kontaktschatten, Lichtkegel, Spiegelstreifen) ----
  function vfUltra2Prog(gl) {
    if (VF.ultra2 !== undefined) return VF.ultra2;
    try {
      const mk = (vs, fs, uni) => {
        const p = gl.createProgram();
        gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, vs));
        gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, fs));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {};
        uni.forEach((k) => { u[k] = gl.getUniformLocation(p, k); });
        return { p, u };
      };
      const fleck = mk(
        'attribute vec2 e; uniform mat4 pv; uniform vec3 mitte; uniform vec2 vor; uniform vec2 gr; varying vec2 ve;'
        + 'void main(){ ve = e; vec2 q = vor * (e.y * gr.x) + vec2(-vor.y, vor.x) * (e.x * gr.y); gl_Position = pv * vec4(mitte.x + q.x, mitte.y, mitte.z + q.y, 1.0); }',
        'precision mediump float; varying vec2 ve; uniform vec3 farbe; uniform float alf; uniform float weich; uniform float spitz;'
        + 'void main(){ float wx = mix(1.0, 0.3 + 0.7 * (ve.y * 0.5 + 0.5), spitz); float r = length(vec2(ve.x / wx, ve.y)); float a = alf * (1.0 - smoothstep(weich, 1.0, r)); if (a < 0.003) discard; gl_FragColor = vec4(farbe, a); }',
        ['pv', 'mitte', 'vor', 'gr', 'farbe', 'alf', 'weich', 'spitz']);
      fleck.a = gl.getAttribLocation(fleck.p, 'e');
      const kies = mk(
        'attribute vec3 p; attribute vec3 t; uniform mat4 pv; varying vec3 vt; void main(){ vt = t; gl_Position = pv * vec4(p, 1.0); }',
        'precision mediump float; varying vec3 vt; uniform sampler2D tx; uniform vec3 sonne;'
        + 'void main(){ vec3 c = texture2D(tx, vt.xy).rgb * sonne; gl_FragColor = vec4(c, vt.z); }',
        ['pv', 'tx', 'sonne']);
      kies.ap = gl.getAttribLocation(kies.p, 'p'); kies.at = gl.getAttribLocation(kies.p, 't');
      const dof = mk('attribute vec2 a; varying vec2 vuv; void main(){ vuv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }',
        'precision mediump float; varying vec2 vuv; uniform sampler2D scharf; uniform sampler2D weich; uniform float fokus; uniform float breite;'
        + 'void main(){ float m = smoothstep(breite, breite * 2.6, abs(vuv.y - fokus)); gl_FragColor = vec4(mix(texture2D(scharf, vuv).rgb, texture2D(weich, vuv).rgb, m), 1.0); }',
        ['scharf', 'weich', 'fokus', 'breite']);
      dof.a = gl.getAttribLocation(dof.p, 'a');
      const stapel = mk(
        'attribute vec3 p; attribute vec2 e; attribute vec4 fa; attribute vec2 ws; uniform mat4 pv; varying vec2 ve; varying vec4 vfa; varying vec2 vws;'
        + 'void main(){ ve = e; vfa = fa; vws = ws; gl_Position = pv * vec4(p, 1.0); }',
        'precision mediump float; varying vec2 ve; varying vec4 vfa; varying vec2 vws;'
        + 'void main(){ float wx = mix(1.0, 0.3 + 0.7 * (ve.y * 0.5 + 0.5), vws.y); float r = length(vec2(ve.x / wx, ve.y));'
        + ' float a = vfa.a * (1.0 - smoothstep(vws.x, 1.0, r)); if (a < 0.003) discard; gl_FragColor = vec4(vfa.rgb, a); }',
        ['pv']);
      stapel.ap = gl.getAttribLocation(stapel.p, 'p'); stapel.ae = gl.getAttribLocation(stapel.p, 'e');
      stapel.afa = gl.getAttribLocation(stapel.p, 'fa'); stapel.aws = gl.getAttribLocation(stapel.p, 'ws');
      const stapelBuf = gl.createBuffer();
      const stapelArr = new Float32Array(96 * 6 * 11);
      gl.bindBuffer(gl.ARRAY_BUFFER, stapelBuf);
      gl.bufferData(gl.ARRAY_BUFFER, stapelArr.byteLength, gl.DYNAMIC_DRAW);
      // v2.1.49: Volumetrische 3D-Scheinwerfer-Lichtkegel (Regen, Nebel, Daemmerung, Nacht) & HDR-Auspuffflammen in 1 Draw-Call!
      const kegel = mk(
        'attribute vec3 p; attribute vec3 n; attribute vec4 fa; attribute vec4 dir; uniform mat4 pv; varying vec3 vw; varying vec3 vn; varying vec4 vfa; varying vec4 vdir;'
        + 'void main(){ vw = p; vn = n; vfa = fa; vdir = dir; gl_Position = pv * vec4(p, 1.0); }',
        'precision highp float; varying vec3 vw; varying vec3 vn; varying vec4 vfa; varying vec4 vdir; uniform vec3 auge; uniform float uZeit;'
        + 'void main(){ vec3 V = auge - vw; float wd = length(V); V /= max(wd, 0.001);'
        + ' float fres = pow(abs(dot(normalize(vn), V)), 2.85);'
        + ' float t = vdir.w, lon = smoothstep(0.0, 0.24, t) * pow(max(1.0 - t, 0.0), 2.75);'
        + ' float mie = 1.0 + 0.95 * pow(max(dot(V, vdir.xyz), 0.0), 4.0);'
        + ' float nearF = smoothstep(2.0, 5.5, wd);'
        + ' float elevFade = 1.0 - smoothstep(0.28, 0.62, abs(V.y));'
        + ' float dust = 0.88 + 0.12 * sin(vw.x * 1.9 + vw.z * 1.3 - uZeit * 3.2) * cos(vw.y * 2.4 + uZeit * 1.7);'
        + ' float a = vfa.a * fres * lon * mie * nearF * elevFade * dust; if (a < 0.0015) discard; gl_FragColor = vec4(vfa.rgb, a); }',
        ['pv', 'auge', 'uZeit']);
      kegel.ap = gl.getAttribLocation(kegel.p, 'p'); kegel.an = gl.getAttribLocation(kegel.p, 'n');
      kegel.afa = gl.getAttribLocation(kegel.p, 'fa'); kegel.adir = gl.getAttribLocation(kegel.p, 'dir');
      const kegelBuf = gl.createBuffer();
      const kegelArr = new Float32Array(20 * 14 * 6 * 14);
      gl.bindBuffer(gl.ARRAY_BUFFER, kegelBuf);
      gl.bufferData(gl.ARRAY_BUFFER, kegelArr.byteLength, gl.DYNAMIC_DRAW);
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
      VF.ultra2 = { fleck, stapel, stapelBuf, stapelArr, kegel, kegelBuf, kegelArr, kies, dof, quad, glut: vfUltraGlutTextur(gl), f16: new Float32Array(16) };
    } catch (e) { VF.ultra2 = null; log('Virtuell: Ultra-Zusaetze: ' + e.message, 'warn'); }
    return VF.ultra2;
  }
  // Runde, weiche Lichttextur (Funken, Glut, Bremslicht-Schein).
  function vfUltraGlutTextur(gl) {
    const N = 64, c = document.createElement('canvas'); c.width = N; c.height = N;
    const x = c.getContext('2d'), g = x.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, N, N);
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tx;
  }
  // Alle Autos der Szene: Ort, Richtung (Grad), Tempo in km/h (angezeigt), Bremse, Licht.
  function vfUltraAutos() {
    const a = [];
    const spLicht = typeof vfAutoLicht === 'function' ? vfAutoLicht(!!headlightsOn) : (headlightsOn ? 1 : 0);
    if (!VF.hubschrauber) {
      const st = physEngine.state || {};
      const mKf = !!(VF.modell && VF.modell.meta && VF.modell.meta.lichter && Array.isArray(VF.modell.meta.lichter.front) && VF.modell.meta.lichter.front.length === 0);
      a.push({ x: VF.x, y: VF.y, h: VF.h, kmh: Math.abs(st.speedKmh || 0) * TACHO_SCALE, bremst: !!(physEngine.outputs && physEngine.outputs.lights && physEngine.outputs.lights.brake),
        licht: spLicht, keinFront: mKf, spieler: true });
    }
    if (VF.p2) {
      const s2 = physEngine2.state || {}, o = VF.p2.s;
      const m2 = VF.p2.modell, m2Kf = !!(m2 && m2.meta && m2.meta.lichter && Array.isArray(m2.meta.lichter.front) && m2.meta.lichter.front.length === 0);
      a.push({ x: o.x, y: o.y, h: o.h, kmh: Math.abs(s2.speedKmh || 0) * TACHO_SCALE, bremst: !!(physEngine2.outputs && physEngine2.outputs.lights && physEngine2.outputs.lights.brake), licht: spLicht, keinFront: m2Kf, spieler: true });
    }
    for (const n of VF.npcs || []) {
      if (n.koAus || n.derbyAus) continue;
      const nKf = !!(n.modell && n.modell.meta && n.modell.meta.lichter && Array.isArray(n.modell.meta.lichter.front) && n.modell.meta.lichter.front.length === 0);
      a.push({ x: n.x, y: n.y, h: n.h, kmh: Math.abs(n.kmh || 0) * TACHO_SCALE, npc: n,
        bremst: !!(n.motor && n.motor.outputs && n.motor.outputs.lights && n.motor.outputs.lights.brake), licht: true, keinFront: nKf });
    }
    return a;
  }
  // Wie dunkel ist es fuer Lichter (0 Mittag ohne Regen .. ~1 Abend im Regen)?
  function vfUltraDaemmer() {
    // v1.7.74: Nacht fehlte (zaehlte wie Mittag - kein Lichtkegel); jetzt am dunkelsten, bewoelkt etwas dunkler.
    const z = vfTz(), basis = z.id === 'nacht' ? 1.6 : z.id === 'abend' ? 0.85 : z.id === 'morgen' ? 0.5 : 0.18;
    return Math.min(1.8, basis + 0.5 * vfRegenStaerke() + (z.bedeckt ? 0.25 : 0));
  }
  // v1.8.197 BESTELLT (Fotos 18056.jpg, 21657.jpg): tiefer Kontaktschatten direkt unter Chassis und Reifen sowie analytische
  // LED-Lichtspiegelungen auf der satinierten Kunststoffbahn (auch tagsueber drinnen!): vorn zwei kuehl-eisblaue LED-Flecken
  // direkt unter den Scheinwerfern (18056.jpg), hinten ein kraeftig rot-oranger Rueck-/Bremslichtschein hinter dem Diffusor
  // (21657.jpg). Skaliert mit dem Glanz der Fahrbahn (auf trockenem Asphalt tagsueber fast 0, auf Kunststoff und bei Naesse klar)
  // und gilt ohne Extra-Durchgang in Ultra UND Quality.
  const VF_FLECK_ECKEN = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  function vfBodenFleckenMalen(gl, pv, ultra) {
    const U = vfUltra2Prog(gl);
    if (!U || !U.stapel) return;
    const S = U.stapel, A = U.stapelArr, maxQ = (A.length / 66) | 0;
    const L = VF_AUTO.L, B = VF_AUTO.B, daemmer = vfUltraDaemmer(), nass = vfRegenStaerke();
    const glanzB = (VF.flaeche && VF.flaeche.glanzBahn !== undefined) ? VF.flaeche.glanzBahn : 0.62;
    const spiegelK = Math.min(1.15, Math.max(0, (glanzB - 0.08) * 1.48) + nass * 0.75 + Math.max(0, daemmer - 0.22) * 0.45);
    const aug = VF.augeJetzt || [VF.x, 2, VF.y], autos = vfUltraAutos();
    let nQ = 0;
    const push = (x, hz, z, vx, vz, gl1, gl2, r, g, b, alf, weich, spitz) => {
      if (alf < 0.006 || nQ >= maxQ) return;
      let o = nQ * 66; nQ++;
      const rx = -vz * gl2, rz = vx * gl2, fx = vx * gl1, fz = vz * gl1;
      for (let k = 0; k < 6; k++) {
        const ex = VF_FLECK_ECKEN[k][0], ey = VF_FLECK_ECKEN[k][1];
        A[o] = x + fx * ey + rx * ex; A[o + 1] = hz; A[o + 2] = z + fz * ey + rz * ex;
        A[o + 3] = ex; A[o + 4] = ey;
        A[o + 5] = r; A[o + 6] = g; A[o + 7] = b; A[o + 8] = alf;
        A[o + 9] = weich; A[o + 10] = spitz || 0;
        o += 11;
      }
    };
    // 1. Alle Kontaktschatten in einem einzigen Pufferabschnitt sammeln (1 drawArrays statt 8).
    const mUe = (VF.frei && VF.frei.matteUeber > 0) ? VF.frei.matteUeber : 0;
    for (const c of autos) {
      const dxA = c.x - aug[0], dzA = c.y - aug[2];
      if (dxA * dxA + dzA * dzA > 240 * 240) continue;
      const hz = (VF.hoehe ? vfHz(c.x, c.y, c.h).z : (VF.gel ? vfGelH(c.x, c.y) : 0)) + mUe + 0.03, w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w);
      const mx = c.x - fx * L * 0.025, mz = c.y - fz * L * 0.025;
      push(mx, hz, mz, fx, fz, L * 0.61, B * 0.67, 0, 0, 0, ultra ? 0.36 : 0.40, 0.18, 0);
      push(mx, hz, mz, fx, fz, L * 0.49, B * 0.50, 0, 0, 0, ultra ? 0.78 : 0.84, 0.52, 0);
    }
    const nSchatten = nQ;
    // 2. Alle additiven LED-Spiegelungen (Spiegelbild-Schnittpunkt mit der Fahrbahnebene!) + Lichtkegel in Abschnitt 2 (1 drawArrays statt 20+).
    if (!VF.spbListe && (spiegelK > 0.02 || daemmer > 0.25 || nass > 0.2)) {   // v2.0.14: mit echtem Spiegelbild (60p-spiegelbild.js) keine gemalten Lampenflecken
      const hLamp = L * 0.165;   // effektive Satin-Spiegelhoehe (streckt den Reflex an den Stossfaengern vorbei zum Auge wie Fotos 18056/21657)
      for (const c of autos) {
        const dxA = c.x - aug[0], dzA = c.y - aug[2];
        if (dxA * dxA + dzA * dzA > 180 * 180) continue;
        const bodenY = (VF.hoehe ? vfHz(c.x, c.y, c.h).z : (VF.gel ? vfGelH(c.x, c.y) : 0)) + mUe, hz = bodenY + 0.04;
        const w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w), rx = Math.cos(w), rz = Math.sin(w);
        const augH = Math.max(0.35, (aug[1] || 2) - bodenY);
        const tRef = hLamp / (augH + hLamp);
        // Verschiebt den Spiegelpunkt vom Lampenort zum Auge hin (Spiegelgesetz, gedeckelt bei flacher Motorhaubenkamera).
        const spiegelOrt = (lx, lz, maxShift) => {
          let sx = (aug[0] - lx) * tRef, sz = (aug[2] - lz) * tRef;
          const sl = Math.hypot(sx, sz);
          if (sl > maxShift) { const k = maxShift / sl; sx *= k; sz *= k; }
          return [lx + sx, lz + sz];
        };
        if (spiegelK > 0.02) {
          // Foto 18056.jpg: zwei eisblau-weisse LED-Spiegelpunkte auf dem schwarzen Satin-Kunststoff direkt vor den Scheinwerfern
          const lk = c.licht === true ? 1 : (c.licht || 0);
          if (lk > 0) {
            const stF = (0.52 + 0.26 * Math.min(1, daemmer)) * spiegelK * lk;
            for (const s of [-1, 1]) {
              const lx = c.x + fx * L * 0.48 + rx * B * 0.35 * s, lz = c.y + fz * L * 0.48 + rz * B * 0.35 * s;
              const [px, pz] = spiegelOrt(lx, lz, L * 0.38);
              push(px, hz, pz, fx, fz, L * 0.24, B * 0.16, 0.26, 0.66, 1.0, stF * 0.82, 0.0, 0);
              push(px, hz, pz, fx, fz, L * 0.11, B * 0.085, 0.78, 0.93, 1.0, stF * 0.98, 0.10, 0);
            }
          }
          // Foto 21657.jpg: leuchtend rot-oranges Rueck-/Bremslichtband, das hinter dem Diffusor auf den schwarzen Kunststoff strahlt
          const stR = (c.bremst ? 0.68 : (lk > 0 ? 0.42 * lk : 0)) * spiegelK * (1 + 0.25 * Math.min(1, daemmer));
          if (stR > 0.01) {
            const [hx, hz2] = spiegelOrt(c.x - fx * L * 0.55, c.y - fz * L * 0.55, L * 0.42);
            push(hx, hz, hz2, fx, fz, L * 0.34, B * 0.45, 1.0, 0.14, 0.03, stR * 0.85, 0.0, 0);
            for (const s of [-1, 1]) {
              const [rxp, rzp] = spiegelOrt(c.x - fx * L * 0.53 + rx * B * 0.24 * s, c.y - fz * L * 0.53 + rz * B * 0.24 * s, L * 0.42);
              push(rxp, hz, rzp, fx, fz, L * 0.22, B * 0.15, 1.0, 0.22, 0.05, stR * 0.78, 0.05, 0);
            }
          }
        }
        if (ultra && c.licht >= 0.95 && daemmer > 0.25) {
          const nl = vfNachtLicht(), vorn = L * (1.85 + 0.9 * nl);
          push(c.x + fx * vorn, hz, c.y + fz * vorn, fx, fz, L * (1.4 + 0.8 * nl), B * (1.1 + 0.5 * nl), 0.84, 0.92, 1.0, 0.16 * daemmer, 0.15, 0.6);
        }
        if (ultra && nass > 0.2) {
          let bx = aug[0] - c.x, bz = aug[2] - c.y; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
          const streifen = (ox, oz, r, g, b, st) => push(c.x + ox + bx * L * 0.5, hz, c.y + oz + bz * L * 0.5, bx, bz, L * 0.75, B * 0.09, r, g, b, st * nass, 0.0, 0);
          if (c.licht && daemmer > 0.25) for (const s of [-1, 1]) streifen(fx * L * 0.5 + rx * B * 0.33 * s, fz * L * 0.5 + rz * B * 0.33 * s, 0.82, 0.91, 1.0, 0.22);
          const rot = c.bremst ? 0.26 : (c.licht ? 0.12 : 0);
          if (rot > 0) for (const s of [-1, 1]) streifen(-fx * L * 0.48 + rx * B * 0.3 * s, -fz * L * 0.48 + rz * B * 0.3 * s, 1, 0.16, 0.06, rot);
        }
      }
    }
    if (!nQ) return;
    gl.useProgram(S.p);
    for (let i = 0; i < 16; i++) U.f16[i] = pv[i];
    gl.uniformMatrix4fv(S.u.pv, false, U.f16);
    gl.bindBuffer(gl.ARRAY_BUFFER, U.stapelBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, A.subarray(0, nQ * 66));
    gl.enableVertexAttribArray(S.ap); gl.enableVertexAttribArray(S.ae);
    gl.enableVertexAttribArray(S.afa); gl.enableVertexAttribArray(S.aws);
    gl.vertexAttribPointer(S.ap, 3, gl.FLOAT, false, 44, 0);
    gl.vertexAttribPointer(S.ae, 2, gl.FLOAT, false, 44, 12);
    gl.vertexAttribPointer(S.afa, 4, gl.FLOAT, false, 44, 20);
    gl.vertexAttribPointer(S.aws, 2, gl.FLOAT, false, 44, 36);
    gl.enable(gl.BLEND); gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -6);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    if (nSchatten > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, nSchatten * 6);
    }
    if (nQ > nSchatten) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, nSchatten * 6, (nQ - nSchatten) * 6);
    }
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(S.ap); gl.disableVertexAttribArray(S.ae);
    gl.disableVertexAttribArray(S.afa); gl.disableVertexAttribArray(S.aws);
    gl.useProgram(VF.prog);
  }
  function vfUltraBodenMalen(gl, pv) {
    if (!vfUltraAn() || VF.ar || VF.marker) return;
    if (vfU3BodenDa()) return;   // v2.0.8: Lampen und Kontaktschatten rechnet der Boden selbst (vfU3AutosGlsl)
    vfBodenFleckenMalen(gl, pv, true);
  }

  // v1.7.81: Kontaktschatten in Quality (seit v1.8.197 samt LED-Spiegelungen auf glatter Bahn wie in Ultra).
  // Nicht in Ultra (dort vfUltraBodenMalen), nicht in Performance (dort der Blob in vfModellZeichnen), nicht in AR.
  function vfKontaktAn() { return !!(VF.grafik && VF.schatte && VF.schatteProg && !vfUltraAn() && !VF.ar && !VF.marker); }
  function vfKontaktMalen(gl, pv) {
    if (!vfKontaktAn() || vfU3BodenDa()) return;
    vfBodenFleckenMalen(gl, pv, false);
  }

  // ---- Teilchen: Funken, Gischt, Bremsglut, Auspuffflammen, Hitzeflimmern & Volumetrische Lichtkegel ----
  const VF_FX_MAX = 340;
  function vfUltraFunken(x, z, n, staerke) {
    if (!vfUltraAn()) return 0;
    const R = VF.fx || (VF.fx = []);
    const k = Math.min(40, Math.round(n || 10));
    for (let i = 0; i < k; i++) {
      if (R.length >= VF_FX_MAX) R.shift();
      const w = Math.random() * Math.PI * 2, v = (6 + Math.random() * 14) * (0.5 + (staerke || 0.5));
      R.push({ art: 'funke', x, y: 0.6 + Math.random() * 0.8, z, vx: Math.cos(w) * v, vy: 3 + Math.random() * 7, vz: Math.sin(w) * v, t: 0,
        leben: 0.25 + Math.random() * 0.35, gr: 0.18 + Math.random() * 0.2 });
    }
    return k;
  }
  // Je Bild: Teilchen bewegen, dichte Gischt im Regen ausstossen, Auspuff-Backfire & Hitzeflimmern, Dreck und Bremsglut nachfuehren.
  function vfUltraFxSchritt(dt) {
    const R = VF.fx || (VF.fx = []);
    for (let i = R.length - 1; i >= 0; i--) {
      const p = R[i];
      p.t += dt;
      if (p.t >= p.leben) { R.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.art === 'funke') { p.vy -= 30 * dt; if (p.y < 0.1) { p.y = 0.1; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; } }
      else if (p.art === 'hitze') { p.vx *= 1 - dt * 2.5; p.vz *= 1 - dt * 2.5; p.vy += dt * 1.4; }
      else { p.vx *= 1 - dt * 1.65; p.vz *= 1 - dt * 1.65; p.vy += dt * 0.55; }
    }
    if (!vfUltraAn()) return;
    const nass = vfSchneeAktiv() ? 0 : vfRegenStaerke();
    // Dreck: langsam beim Fahren, schnell neben der Bahn; der Regen waescht ein wenig ab.
    const st = physEngine.state || {}, kmh = Math.abs(st.speedKmh || 0) * TACHO_SCALE;
    VF.dreck = Math.max(0, Math.min(1, (VF.dreck || 0) + dt * (kmh > 5 ? (VF.abseits ? 0.05 : 0.0015) : 0) - dt * 0.004 * nass));
    // Bremsglut: heizt mit Bremse bei Tempo, kuehlt in ~4 s.
    const bremst = !!(physEngine.outputs && physEngine.outputs.lights && physEngine.outputs.lights.brake);
    VF.bremsGlut = Math.max(0, Math.min(1, (VF.bremsGlut || 0) + (bremst && kmh > 60 ? dt * 0.55 * Math.min(1, kmh / 200) : -dt * 0.25)));
    // v2.1.49: Auspuff-Backfire-Flammen (Runterschalten & Schubabschaltung bei hoher Drehzahl) + Standgas-Hitzeflimmern!
    if (!VF.hubschrauber && !VF.zuschauer) {
      const gang = st.gear || 0, rpm = st.rpm || 0, gas = (physEngine.inputs && physEngine.inputs.throttle) || 0;
      const runterschalt = (VF._prevGang > 1 && gang >= 1 && gang < VF._prevGang && rpm > 3800);
      const schubKnall = ((VF._prevGas || 0) > 0.62 && gas < 0.14 && rpm > 5200 && Math.random() < 0.65);
      VF._prevGang = gang; VF._prevGas = gas;
      if (VF._flammeT > 0) VF._flammeT = Math.max(0, VF._flammeT - dt);
      if (runterschalt || schubKnall || VF.auspuffTest) {
        VF._flammeT = VF.auspuffTest ? 0.22 : (runterschalt ? 0.18 + Math.random() * 0.09 : 0.11 + Math.random() * 0.08);
        VF._flammeInt = VF.auspuffTest ? 1.15 : (runterschalt ? 1.05 : 0.82);
        const h0 = (VF.h || 0) * Math.PI / 180, fx0 = Math.sin(h0), fz0 = -Math.cos(h0), rx0 = Math.cos(h0), rz0 = Math.sin(h0);
        const hz0 = VF.hoehe ? vfHz(VF.x, VF.y, VF.h).z : (VF.gel ? vfGelH(VF.x, VF.y) : 0);
        for (let k = 0; k < 4; k++) {
          if (R.length >= VF_FX_MAX) R.shift();
          const s = (k & 1) ? -1 : 1;
          R.push({ art: 'funke', x: VF.x - fx0 * VF_AUTO.L * 0.51 + rx0 * VF_AUTO.B * 0.18 * s, y: hz0 + 0.45, z: VF.y - fz0 * VF_AUTO.L * 0.51 + rz0 * VF_AUTO.B * 0.18 * s,
            vx: -fx0 * (10 + Math.random() * 8) + (Math.random() - 0.5) * 2.5, vy: 0.6 + Math.random() * 1.8, vz: -fz0 * (10 + Math.random() * 8) + (Math.random() - 0.5) * 2.5,
            t: 0, leben: 0.16 + Math.random() * 0.16, gr: 0.14 + Math.random() * 0.12 });
        }
      }
      // Dezentes Auspuff-Hitzeflimmern im Stand / langsamen Rollen
      if (kmh < 28 && rpm > 650 && Math.random() < dt * 11) {
        if (R.length >= VF_FX_MAX) R.shift();
        const h0 = (VF.h || 0) * Math.PI / 180, fx0 = Math.sin(h0), fz0 = -Math.cos(h0), rx0 = Math.cos(h0), rz0 = Math.sin(h0);
        const hz0 = VF.hoehe ? vfHz(VF.x, VF.y, VF.h).z : (VF.gel ? vfGelH(VF.x, VF.y) : 0);
        const s = Math.random() < 0.5 ? -1 : 1;
        R.push({ art: 'hitze', x: VF.x - fx0 * VF_AUTO.L * 0.52 + rx0 * VF_AUTO.B * 0.18 * s, y: hz0 + 0.44, z: VF.y - fz0 * VF_AUTO.L * 0.52 + rz0 * VF_AUTO.B * 0.18 * s,
          vx: -fx0 * 1.8 + (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random() * 0.9, vz: -fz0 * 1.8 + (Math.random() - 0.5) * 0.6,
          t: 0, leben: 0.30 + Math.random() * 0.20, gr: 0.24 + Math.random() * 0.16 });
      }
    }
    if (nass < 0.20) return;
    VF.gischtSoll = (VF.gischtSoll || 0);
    for (const c of vfUltraAutos()) {
      if (c.kmh < 32) continue;
      const w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w), rx = Math.cos(w), rz = Math.sin(w);
      const hz = VF.hoehe ? vfHz(c.x, c.y, c.h).z : (VF.gel ? vfGelH(c.x, c.y) : 0);
      const vFac = Math.min(1.4, c.kmh / 150);
      let soll = dt * (14 + c.kmh / 7.5) * nass * (c.spieler ? 1.05 : 0.72);
      while (soll > 0 && Math.random() < soll) {
        soll -= 1;
        if (R.length >= VF_FX_MAX) R.shift();
        const mitte = Math.random() < 0.34;
        const s = mitte ? (Math.random() - 0.5) * 0.55 : (Math.random() < 0.5 ? -1 : 1);
        const hinten = VF_AUTO.L * (mitte ? 0.54 : 0.49), quer = VF_AUTO.B * (mitte ? 0.24 : 0.40) * s;
        R.push({ art: 'gischt', x: c.x - fx * hinten + rx * quer, y: hz + (mitte ? 0.72 : 0.42), z: c.y - fz * hinten + rz * quer, boden: hz,
          vx: -fx * c.kmh * (mitte ? 0.042 : 0.032) + rx * s * (0.6 + 1.4 * vFac) + (Math.random() - 0.5) * 2.2,
          vy: (mitte ? 1.45 : 0.95) + vFac * 1.15 + Math.random() * 0.9,
          vz: -fz * c.kmh * (mitte ? 0.042 : 0.032) + rz * s * (0.6 + 1.4 * vFac) + (Math.random() - 0.5) * 2.2,
          t: 0, leben: (mitte ? 0.85 : 0.62) + Math.random() * 0.42,
          gr: (mitte ? 2.1 : 1.55) * (0.65 + 0.55 * nass) * (0.65 + 0.50 * vFac) + Math.random() * 1.1,
          a0: (mitte ? 0.36 : 0.42) * (0.55 + 0.45 * nass), dreh: Math.random() * 6.283, spin: (Math.random() - 0.5) * 1.4 });
      }
    }
  }
  // v2.1.49: Volumetrische 3D-Scheinwerfer-Lichtkegel (Regen, Nebel, Daemmerung, Nacht) & HDR-Auspuff-Flammenkegel in 1 Draw-Call.
  function vfVolLichtKegelMalen(gl, pv, auge, U, autos, daemmer, nass) {
    if (!U || !U.kegel) return;
    const flamme = (VF._flammeT || 0) > 0.005 || !!VF.auspuffTest;
    const kegelAktiv = (daemmer > 0.56 || (nass > 0.45 && daemmer > 0.25));
    if (!kegelAktiv && !flamme) return;
    const K = U.kegel, A = U.kegelArr, maxK = 20, segs = 14;
    let nK = 0, o = 0;
    const addKegel = (ox, oy, oz, dx, dy, dz, len, r0, r1, cr, cg, cb, alf) => {
      if (nK >= maxK || alf <= 0.002) return;
      // Orthonormale Basis senkrecht zu d
      const dl = Math.hypot(dx, dy, dz) || 1;
      const fx = dx / dl, fy = dy / dl, fz = dz / dl;
      let rx = -fz, ry = 0, rz = fx;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl; rz /= rl;
      const ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx;
      const e1x = ox + fx * len, e1y = oy + fy * len, e1z = oz + fz * len;
      const slope = (r1 - r0) / Math.max(0.1, len);
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * 6.2831853, a1 = ((s + 1) / segs) * 6.2831853;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const d0x = rx * c0 + ux * s0, d0y = ry * c0 + uy * s0, d0z = rz * c0 + uz * s0;
        const d1x = rx * c1 + ux * s1, d1y = ry * c1 + uy * s1, d1z = rz * c1 + uz * s1;
        const n0x = d0x - fx * slope, n0y = d0y - fy * slope, n0z = d0z - fz * slope;
        const n1x = d1x - fx * slope, n1y = d1y - fy * slope, n1z = d1z - fz * slope;
        const p00 = [ox + d0x * r0, oy + d0y * r0, oz + d0z * r0, n0x, n0y, n0z, 0];
        const p10 = [ox + d1x * r0, oy + d1y * r0, oz + d1z * r0, n1x, n1y, n1z, 0];
        const p01 = [e1x + d0x * r1, e1y + d0y * r1, e1z + d0z * r1, n0x, n0y, n0z, 1];
        const p11 = [e1x + d1x * r1, e1y + d1y * r1, e1z + d1z * r1, n1x, n1y, n1z, 1];
        const verts = [p00, p10, p11, p00, p11, p01];
        for (let vi = 0; vi < 6; vi++) {
          const v = verts[vi];
          A[o] = v[0]; A[o + 1] = v[1]; A[o + 2] = v[2];
          A[o + 3] = v[3]; A[o + 4] = v[4]; A[o + 5] = v[5];
          A[o + 6] = cr; A[o + 7] = cg; A[o + 8] = cb; A[o + 9] = alf;
          A[o + 10] = fx; A[o + 11] = fy; A[o + 12] = fz; A[o + 13] = v[6];
          o += 14;
        }
      }
      nK++;
    };
    const L = VF_AUTO.L, B = VF_AUTO.B, hdr = VF.hdrZiel ? 1.5 : 1.0;
    const istInnen = typeof vfKameraId === 'function' && (vfKameraId() === 'cockpit' || vfKameraId() === 'haube');
    if (kegelAktiv) {
      const dStr = Math.min(1, Math.max(0, (daemmer - 0.52) / 0.48));
      const kBase = Math.min(1.0, dStr * (0.42 + 0.40 * nass) + nass * Math.max(0, daemmer - 0.22) * 0.18) * (VF.hdrZiel ? 0.036 : 0.030);
      const lenBase = 14 + 12 * Math.min(1, dStr * 0.72 + nass * 0.35);
      const cand = autos.map((c) => ({ c, d2: (c.x - auge[0]) * (c.x - auge[0]) + (c.y - auge[2]) * (c.y - auge[2]) }))
        .filter((x) => x.d2 < 160 * 160 && !x.c.keinFront && (x.c.licht === true || x.c.licht > 0.2))
        .sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < cand.length && i < 6; i++) {
        const c = cand[i].c, w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w), rx = Math.cos(w), rz = Math.sin(w);
        const hz = VF.hoehe ? vfHz(c.x, c.y, c.h).z : (VF.gel ? vfGelH(c.x, c.y) : 0);
        const lk = c.licht === true ? 1 : c.licht;
        const alf = kBase * lk * (c.spieler && istInnen ? 0.32 : 1.0);
        for (const s of [-1, 1]) {
          addKegel(c.x + fx * L * 0.49 + rx * B * 0.35 * s, hz + 0.92, c.y + fz * L * 0.49 + rz * B * 0.35 * s,
            fx * 0.999, -0.022, fz * 0.999, lenBase, 0.16, 1.45 + 0.48 * nass, 0.95 * hdr, 0.97 * hdr, 1.04 * hdr, alf);
        }
      }
    }
    if (flamme && autos.length && !VF.hubschrauber && !VF.zuschauer) {
      const c = autos[0], w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w), rx = Math.cos(w), rz = Math.sin(w);
      const hz = VF.hoehe ? vfHz(c.x, c.y, c.h).z : (VF.gel ? vfGelH(c.x, c.y) : 0);
      const flSt = VF.auspuffTest ? 1.0 : Math.min(1, (VF._flammeT / 0.16)) * (VF._flammeInt || 1);
      const flLen = (1.65 + 0.75 * Math.sin(performance.now() * 0.09)) * flSt;
      for (const s of [-1, 1]) {
        const px = c.x - fx * L * 0.51 + rx * B * 0.18 * s, py = hz + 0.45, pz = c.y - fz * L * 0.51 + rz * B * 0.18 * s;
        // Aeusserer gluehend oranger HDR-Flammenkegel + heisser blauweisser Plasmakern
        addKegel(px, py, pz, -fx, 0.04, -fz, flLen * 1.15, 0.16, 0.34, 3.2 * hdr, 1.05 * hdr, 0.12 * hdr, 0.95 * flSt);
        addKegel(px, py, pz, -fx, 0.03, -fz, flLen * 0.58, 0.10, 0.16, 0.65 * hdr, 1.15 * hdr, 3.4 * hdr, 0.98 * flSt);
      }
    }
    if (!nK) return;
    gl.useProgram(K.p);
    for (let i = 0; i < 16; i++) U.f16[i] = pv[i];
    gl.uniformMatrix4fv(K.u.pv, false, U.f16);
    gl.uniform3f(K.u.auge, auge[0], auge[1], auge[2]);
    gl.uniform1f(K.u.uZeit, (performance.now() * 0.001) % 3600);
    gl.bindBuffer(gl.ARRAY_BUFFER, U.kegelBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, A.subarray(0, o));
    gl.enableVertexAttribArray(K.ap); gl.enableVertexAttribArray(K.an);
    gl.enableVertexAttribArray(K.afa); gl.enableVertexAttribArray(K.adir);
    gl.vertexAttribPointer(K.ap, 3, gl.FLOAT, false, 56, 0);
    gl.vertexAttribPointer(K.an, 3, gl.FLOAT, false, 56, 12);
    gl.vertexAttribPointer(K.afa, 4, gl.FLOAT, false, 56, 24);
    gl.vertexAttribPointer(K.adir, 4, gl.FLOAT, false, 56, 40);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, nK * segs * 6);
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(K.ap); gl.disableVertexAttribArray(K.an);
    gl.disableVertexAttribArray(K.afa); gl.disableVertexAttribArray(K.adir);
  }
  function vfUltraFxMalen(gl, pv, blick, auge) {
    if (!vfUltraAn()) return;
    const R = VF.fx || [];
    const U = vfUltra2Prog(gl);
    if (!U) return;
    // Zusaetzliche Glut-Lichter: Bremsscheiben (eigenes Auto), Auspuff-Blitz & Bremslicht-Schein.
    const glut = [];
    const daemmer = vfUltraDaemmer(), nass = vfSchneeAktiv() ? 0 : vfRegenStaerke(), autos = vfUltraAutos();
    for (const c of autos) {
      const w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w), rx = Math.cos(w), rz = Math.sin(w), hz = VF.hoehe ? vfHz(c.x, c.y, c.h).z : 0;
      if (c.bremst && !VF.u3) for (const s of [-1, 1]) glut.push({ x: c.x - fx * VF_AUTO.L * 0.49 + rx * VF_AUTO.B * 0.31 * s, y: hz + 1.3, z: c.y - fz * VF_AUTO.L * 0.49 + rz * VF_AUTO.B * 0.31 * s,
        gr: 0.45 + 0.35 * daemmer, f: [1, 0.15, 0.08], a: 0.12 + 0.2 * daemmer });   // v1.7.32: dezenter
      if (c === autos[0] && !VF.hubschrauber && (VF.bremsGlut || 0) > 0.15) for (const s of [-1, 1]) glut.push({ x: c.x + fx * VF_AUTO.L * 0.27 + rx * VF_AUTO.B * 0.4 * s, y: hz + 0.75,
        z: c.y + fz * VF_AUTO.L * 0.27 + rz * VF_AUTO.B * 0.4 * s, gr: 0.55, f: [1, 0.38, 0.06], a: 0.55 * VF.bremsGlut });
      if (c === autos[0] && !VF.hubschrauber && ((VF._flammeT || 0) > 0.005 || VF.auspuffTest)) {
        const flSt = VF.auspuffTest ? 1.0 : Math.min(1, (VF._flammeT / 0.16)) * (VF._flammeInt || 1);
        glut.push({ x: c.x - fx * VF_AUTO.L * 0.55, y: hz + 0.50, z: c.y - fz * VF_AUTO.L * 0.55, gr: 2.2 * flSt, f: [2.8, 0.85, 0.18], a: 0.65 * flSt });
      }
    }
    vfVolLichtKegelMalen(gl, pv, auge, U, autos, daemmer, nass);
    if (!R.length && !glut.length) { gl.useProgram(VF.prog); return; }
    let hatGischt = false, hatFunke = false, hatHitze = false;
    for (let i = 0; i < R.length; i++) {
      if (R[i].art === 'gischt') hatGischt = true;
      else if (R[i].art === 'funke') hatFunke = true;
      else if (R[i].art === 'hitze') hatHitze = true;
    }
    // Gischt: gebuendelt ueber den volumetrischen 4x2-Wolkenatlas (Zellen 4..5, 1 Draw-Call, inkl. rubinrotem Hecklicht-Schein).
    let gGezeichnet = false;
    if (hatGischt && typeof vfVolRauchListeMalen === 'function') {
      gGezeichnet = vfVolRauchListeMalen(gl, pv, blick, auge, R, 'gischt');
    }
    // Funken, Glut, Hitzeflimmern (additiv / weich) und eventueller Gischt-Rueckfall.
    if (hatFunke || hatHitze || glut.length || (hatGischt && !gGezeichnet)) {
      if (VF.ultraRauch === undefined || (VF.ultraRauch && VF.ultraRauch.gl && VF.ultraRauch.gl !== gl)) VF.ultraRauch = vfUltraRauchProg(gl);
      const P = VF.ultraRauch;
      if (P) {
        gl.useProgram(P.p);
        for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
        gl.uniformMatrix4fv(P.pv, false, P.f16);
        gl.uniform3f(P.re, blick[0], blick[4], blick[8]);
        gl.uniform3f(P.ob, blick[1], blick[5], blick[9]);
        gl.uniform1i(P.tx, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, P.b);
        gl.enableVertexAttribArray(P.e);
        gl.vertexAttribPointer(P.e, 2, gl.FLOAT, false, 8, 0);
        gl.enable(gl.BLEND); gl.depthMask(false);
        gl.activeTexture(gl.TEXTURE0);
        if ((hatGischt && !gGezeichnet) || hatHitze) {
          gl.bindTexture(gl.TEXTURE_2D, P.textur);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          for (const p of R) {
            if (p.art === 'gischt' && !gGezeichnet) {
              const u = p.t / p.leben, gGr = p.gr * (1 + u * 1.5);
              const ckVis = typeof vfRauchCockpitSicht === 'function' ? vfRauchCockpitSicht(p, gGr, auge) : 1;
              const alf = 0.22 * (1 - u) * ckVis;
              if (alf <= 0.002) continue;
              gl.uniform3f(P.mitte, p.x, p.y, p.z); gl.uniform1f(P.gr, gGr); gl.uniform1f(P.dreh, u * 2);
              gl.uniform1f(P.alf, alf); gl.uniform3f(P.farbe, 0.86, 0.89, 0.93);
              gl.drawArrays(gl.TRIANGLES, 0, 6);
            } else if (p.art === 'hitze') {
              const u = p.t / p.leben, alf = 0.015 * Math.sin(u * Math.PI);
              if (alf <= 0.002) continue;
              gl.uniform3f(P.mitte, p.x, p.y, p.z); gl.uniform1f(P.gr, p.gr * (1 + u * 0.9)); gl.uniform1f(P.dreh, u * 3.5);
              gl.uniform1f(P.alf, alf); gl.uniform3f(P.farbe, 0.88, 0.90, 0.94);
              gl.drawArrays(gl.TRIANGLES, 0, 6);
            }
          }
        }
        if (hatFunke || glut.length) {
          // Funken und Glut: addiert mit der runden Lichttextur.
          gl.bindTexture(gl.TEXTURE_2D, U.glut);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          for (const p of R) {
            if (p.art !== 'funke') continue;
            const u = p.t / p.leben;
            gl.uniform3f(P.mitte, p.x, p.y, p.z); gl.uniform1f(P.gr, p.gr * (1 - 0.5 * u)); gl.uniform1f(P.dreh, 0);
            gl.uniform1f(P.alf, 1 - u); gl.uniform3f(P.farbe, 1.0, 0.75 - 0.35 * u, 0.3 - 0.25 * u);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
          for (const g of glut) {
            gl.uniform3f(P.mitte, g.x, g.y, g.z); gl.uniform1f(P.gr, g.gr); gl.uniform1f(P.dreh, 0);
            gl.uniform1f(P.alf, g.a); gl.uniform3f(P.farbe, g.f[0], g.f[1], g.f[2]);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
        }
        gl.depthMask(true); gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(P.e);
      }
    }
    gl.useProgram(VF.prog);
  }

  // ---- Dreck und Raeder (fuer vfModellZeichnen) ----
  function vfUltraDreckFuer(x, y) {
    if (!vfUltraAn()) return 0;
    if (x === VF.x && y === VF.y) return VF.dreck || 0;
    return 0.12;
  }
  // Unschaerfe der Raeder 0..1 nach dem Tempo des Autos an (x, y).
  function vfUltraRadUnschaerfe(x, y) {
    if (!vfUltraAn()) return 0;
    let kmh = 0;
    if (x === VF.x && y === VF.y) kmh = Math.abs((physEngine.state || {}).speedKmh || 0) * TACHO_SCALE;
    else if (VF.p2 && x === VF.p2.s.x && y === VF.p2.s.y) kmh = Math.abs((physEngine2.state || {}).speedKmh || 0) * TACHO_SCALE;
    else return 0;   // v1.7.32 (Leistung): NPCs ohne Radunschaerfe
    return Math.max(0, Math.min(1, (kmh - 50) / 140));
  }

  // ---- Kiesbetten aussen in engen Kurven ----
  function vfUltraKiesTextur(gl) {
    const N = 128, c = document.createElement('canvas'); c.width = N; c.height = N;
    const x = c.getContext('2d');
    x.fillStyle = '#a39780'; x.fillRect(0, 0, N, N);
    let saat = 77;
    const z = () => { saat = (saat * 16807) % 2147483647; return (saat - 1) / 2147483646; };
    for (let i = 0; i < 1400; i++) {
      const g = 120 + Math.round(z() * 110), r = 0.6 + z() * 1.6;
      x.fillStyle = 'rgb(' + g + ',' + Math.round(g * 0.95) + ',' + Math.round(g * 0.84) + ')';
      x.beginPath(); x.arc(z() * N, z() * N, r, 0, Math.PI * 2); x.fill();
    }
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tx;
  }
  // Kruemmung je Punkt (Richtungsaenderung je Einheit), geglaettet.
  function vfUltraKruemmung(pts) {
    const n = pts.length, k = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
      const h1 = Math.atan2(b.x - a.x, -(b.y - a.y)), h2 = Math.atan2(c.x - b.x, -(c.y - b.y));
      let d = h2 - h1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      k[i] = d / Math.max(0.01, Math.hypot(c.x - a.x, c.y - a.y) / 2);
    }
    const g = new Array(n).fill(0);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -6; j <= 6; j++) s += k[(i + j + n) % n]; g[i] = s / 13; }
    return g;
  }
  // Streifen aussen (Gegenseite der Kurve) vom Rand bis 9 Einheiten weiter, wo die Kurve eng ist; weich ein- und ausgeblendet.
  function vfUltraKiesDaten(pts, nrm) {
    const n = pts.length, k = vfUltraKruemmung(pts), aussen = vfHalbW() + TRACK_KERB_W + 0.3, breit = 9, grenze = 0.022;
    const a = [];
    let u = 0;
    for (let i = 0; i + 1 < n; i++) {
      const k0 = k[i], k1 = k[i + 1];
      if (Math.abs(k0) < grenze || Math.abs(k1) < grenze || Math.sign(k0) !== Math.sign(k1)) { u += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); continue; }
      // Aussen: Normale mal Vorzeichen der Kruemmung (geprueft im Selbsttest v1.7.26 mit trackNormals).
      const s = Math.sign(k0);
      const al = (kk) => Math.min(1, (Math.abs(kk) - grenze) / grenze);
      const e = (j, d) => [pts[j].x + nrm[j].x * d * s, (pts[j].z || 0) + 0.015, pts[j].y + nrm[j].y * d * s];
      const du = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      const A0 = e(i, aussen), A1 = e(i, aussen + breit), B0 = e(i + 1, aussen), B1 = e(i + 1, aussen + breit);
      const t = (P, uu, v, al2) => a.push(P[0], P[1], P[2], uu / 6, v / 6, al2);
      const a0 = al(k0), a1 = al(k1);
      t(A0, u, 0, a0); t(A1, u, breit, a0 * 0.2); t(B1, u + du, breit, a1 * 0.2);
      t(A0, u, 0, a0); t(B1, u + du, breit, a1 * 0.2); t(B0, u + du, 0, a1);
      u += du;
    }
    return a;
  }
  function vfUltraKiesBauen(gl, pts, nrm) {
    const d = vfUltraKiesDaten(pts, nrm);
    if (!d.length) return null;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    return { b, n: d.length / 6, tx: vfUltraKiesTextur(gl) };
  }
  function vfUltraKiesMalen(gl, pv) {
    const K = VF.kies;
    if (!K || !vfUltraAn()) return;
    if (VF.u3 && VF.u3P && VF.flaeche) return;   // v2.0.8: Kiesbett als eigener Werkstoff (vfU3Kiesbett)
    const U = vfUltra2Prog(gl);
    if (!U) return;
    const P = U.kies;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) U.f16[i] = pv[i];
    gl.uniformMatrix4fv(P.u.pv, false, U.f16);
    const s = vfTz().sonne;
    gl.uniform3f(P.u.sonne, s[0], s[1], s[2]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, K.tx); gl.uniform1i(P.u.tx, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, K.b);
    gl.enableVertexAttribArray(P.ap); gl.enableVertexAttribArray(P.at);
    gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(P.at, 3, gl.FLOAT, false, 24, 12);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -3);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, K.n);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(P.ap); gl.disableVertexAttribArray(P.at);
    gl.useProgram(VF.prog);
  }

  // ---- v2.1.12 / v2.1.50: GPU Split-Sum GGX-Vorfilterung fuer 256-px HDR-Umgebungskarte (WebGL 2, Mips 0..5) ----
  // Erstaufbau vollstaendig; Folge-Updates ueber 6 Bilder verteilt (1 Seite je Bild, verhindert GPU-Spitzen, identische Qualitaet).
  function vfUmweltPrefilter(gl, U, seiteNur) {
    if (!U || !U.prefTex || !vfGlIst2(gl) || U.prefKaputt) return;
    try {
      if (!VF.umwPrefProg || VF.umwPrefProg.gl !== gl) {
        const NL = String.fromCharCode(10), lod = gl.getExtension('EXT_shader_texture_lod');
        const P = vfU3Prog(gl,
          'attribute vec2 a; uniform vec3 fwd; uniform vec3 right; uniform vec3 up; varying vec3 vdir;'
          + 'void main(){ gl_Position = vec4(a, 0.0, 1.0); vdir = fwd + right * a.x + up * a.y; }',
          'varying vec3 vdir; uniform samplerCube src; uniform float ra; uniform float res;'
          + 'float vdc(float n){ float r = 0.0, f = 0.5; for (int k = 0; k < 5; k++) { float h = floor(n * 0.5); r += (n - 2.0 * h) * f; n = h; f *= 0.5; } return r; }'
          + 'void main(){ vec3 N = normalize(vdir);'
          + ' if (ra < 0.02) { gl_FragColor = vec4(min(' + (lod ? 'textureCubeLodEXT(src, N, 0.0)' : 'textureCube(src, N)') + '.rgb, vec3(48.0)), 1.0); return; }'
          + ' vec3 upA = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), T = normalize(cross(upA, N)), B = cross(N, T);'
          + ' float a = ra * ra, a2 = a * a, saTex = 2.0943951 / max(res * res, 1.0), wt = 0.0; vec3 col = vec3(0.0);'
          + ' for (int i = 0; i < 16; i++) { float fi = float(i); vec2 Xi = vec2((fi + 0.5) * 0.0625, vdc(fi));'
          + '  float phi = 6.2831853 * Xi.x, cosT = sqrt((1.0 - Xi.y) / (1.0 + (a2 - 1.0) * Xi.y)), sinT = sqrt(max(1.0 - cosT * cosT, 0.0));'
          + '  vec3 H = normalize(T * (cos(phi) * sinT) + B * (sin(phi) * sinT) + N * cosT), L = normalize(2.0 * dot(N, H) * H - N);'
          + '  float nl = max(dot(N, L), 0.0); if (nl > 0.0) { float nh = max(dot(N, H), 1e-4), dn = nh * nh * (a2 - 1.0) + 1.0;'
          + '   float pdf = max(a2 / (12.5663706 * dn * dn), 1e-4), ml = clamp(0.5 * log2(1.0 / (16.0 * pdf * saTex)) + 0.75, 0.0, 6.0);'
          + '   col += min(' + (lod ? 'textureCubeLodEXT(src, L, ml)' : 'textureCube(src, L)') + '.rgb, vec3(48.0)) * nl; wt += nl; } }'
          + ' gl_FragColor = vec4(col / max(wt, 1e-4), 1.0); }', lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : '');
        if (!P.p) return;
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        VF.umwPrefProg = { gl, P, b, fb: gl.createFramebuffer() };
      }
      const W = VF.umwPrefProg, P = W.P;
      const f0 = typeof seiteNur === 'number' ? seiteNur : 0;
      const f1 = typeof seiteNur === 'number' ? seiteNur + 1 : 6;
      vfU3OhneSchere(gl, () => {
        const warD = gl.isEnabled(gl.DEPTH_TEST), warC = gl.isEnabled(gl.CULL_FACE), warB = gl.isEnabled(gl.BLEND);
        vfGl2VaoEnde(gl);
        // Cubemap-Einheiten 2 & 5 sauber trennen (verhindert Feedback-Loop GL_INVALID_OPERATION 1282 beim Rendern in U.prefTex).
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, W.fb);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        gl.useProgram(P.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, U.tex);
        if (P._su !== 0) { gl.uniform1i(P.u.src, 0); P._su = 0; }
        gl.uniform1f(P.u.res, U.N);
        const hatVao = !!vfGl2VaoHolen(gl, W, P.p, () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, W.b);
          gl.enableVertexAttribArray(P.a.a);
          gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 8, 0);
        });
        if (!hatVao) {
          gl.bindBuffer(gl.ARRAY_BUFFER, W.b);
          gl.enableVertexAttribArray(P.a.a);
          gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 8, 0);
        }
        const mips = U.prefMips || 6;
        for (let m = 0; m < mips; m++) {
          const sz = Math.max(4, U.N >> m);
          gl.viewport(0, 0, sz, sz);
          gl.uniform1f(P.u.ra, m / Math.max(1, mips - 1));
          for (let f = f0; f < f1; f++) {
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, U.prefTex, m);
            if (m === 0 && f === 0 && !U.prefGeprueft) {
              U.prefGeprueft = true;
              if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { U.prefKaputt = true; break; }
            }
            const [fw, rt, up] = VF_UMW_SEITEN[f];
            gl.uniform3f(P.u.fwd, fw[0], fw[1], fw[2]);
            gl.uniform3f(P.u.right, rt[0], rt[1], rt[2]);
            gl.uniform3f(P.u.up, up[0], up[1], up[2]);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
          }
          if (U.prefKaputt) break;
        }
        if (hatVao) vfGl2VaoEnde(gl); else gl.disableVertexAttribArray(P.a.a);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);
        if (warD) gl.enable(gl.DEPTH_TEST); if (warC) gl.enable(gl.CULL_FACE); if (warB) gl.enable(gl.BLEND);
      });
      if (!U.prefKaputt && (typeof seiteNur !== 'number' || seiteNur >= 5)) U.prefFertig = true;
    } catch (e) { U.prefKaputt = true; gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null); }
  }

  // ---- Spiegelungen: Umgebung (Boden, Strecke, Baeume) in der Wuerfelkarte, eine Seite je Bild ----
  function vfUltraUmwelt(gl, U) {
    // v1.7.32 / v1.8.220 / v2.1.50 (Leistung): erster Aufbau schnell (jedes 2. Bild eine Seite); danach jedes 8. Bild eine Seite,
    // und die 6 Prefilter-Seiten auf die dazwischenliegenden Leerbilder verteilt (1 Seite je Bild, 0 ms Hitch-Spitze).
    const kamIdU = typeof vfKameraId === 'function' ? vfKameraId() : '';
    const istHaube = kamIdU === 'haube', istCockpitU = kamIdU === 'cockpit';
    if (U.warHaube !== istHaube) { U.warHaube = istHaube; U.vt = 0; U.vx = 1e9; }
    if (U.prefTodo >= 0 && U.prefTodo < 6 && U.prefTex && U.fertig) {
      vfUmweltPrefilter(gl, U, U.prefTodo);
      U.prefTodo++;
      if (U.prefTodo >= 6) U.prefTodo = -1;
      return true;
    }
    const istOwU = typeof vfOwAktiv === 'function' && vfOwAktiv();
    const teiler = istHaube ? (U.fertig ? (istOwU ? 4 : 2) : (istOwU ? 2 : 1))
      : (istCockpitU && U.fertig ? 24 : (U.fertig ? (istOwU ? 12 : 8) : (istOwU ? 3 : 2)));
    U.takt = ((U.takt || 0) + 1) % teiler;
    if (U.takt && U.fertig) return true;
    // v1.8.12 / v1.8.220 / v2.1.72: im Cockpit ist Aussenlack kaum sichtbar -> max. alle 8 s / 20 m neu.
    if (U.fertig && U.seite % 6 === 0) {
      const jetzt = performance.now(), dx = VF.x - (U.vx === undefined ? 1e9 : U.vx), dz = VF.y - (U.vz === undefined ? 1e9 : U.vz);
      const schwelle2 = istHaube ? 0.05 : (istCockpitU ? 400 : (istOwU ? 256 : (VF.gel ? 196 : 16)));
      if (dx * dx + dz * dz < schwelle2 && jetzt - (U.vt || 0) < (istHaube ? 350 : (istCockpitU ? 8000 : 3500))) return true;
      U.vx = VF.x; U.vz = VF.y; U.vt = jetzt;
    }
    if (!U.tiefe) {
      U.tiefe = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, U.tiefe);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, U.N, U.N);
      U.seite = 0;
    }
    const i = U.seite % 6;
    U.seite++;
    const H = VF.himmelProg, z = vfTz(), d = VF.dunstF || z.horizont, un = vfUmweltUnten();
    const warHdr = !!VF.hdrZiel;
    if (U.hdr && typeof vfHdrZiel === 'function') vfHdrZiel(gl, true);
    // Cubemap-Einheiten 2 & 5 vor dem Rendern in U.tex loesen (verhindert WebGL-Feedback-Loop 1282).
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, U.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, U.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, U.tiefe);
    if (!U.fbGeprueft && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      if (U.hdr && typeof vfHdrZiel === 'function') vfHdrZiel(gl, warHdr);
      U.ultraKaputt = true; gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null); return false;
    }
    U.fbGeprueft = true;   // v1.7.116: Status nur einmal pruefen (synchrone Abfrage)
    gl.viewport(0, 0, U.N, U.N);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // Himmel fuer diese Seite (wie vfUmweltMalen; v2.0.8: in Ultra der Wolkenhimmel, 60r-ultra-natur.js).
    const [f, r, o] = VF_UMW_SEITEN[i];
    if (!(VF.u3 && vfU3HimmelMalen(gl, { f, r, o, hx: 1, hy: 1 }, true))) {
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(H.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
    gl.enableVertexAttribArray(H.ap);
    gl.vertexAttribPointer(H.ap, 3, gl.FLOAT, false, 12, 0);
    gl.uniform3f(H.horizont, z.horizont[0], z.horizont[1], z.horizont[2]); gl.uniform3f(H.zenit, z.zenit[0], z.zenit[1], z.zenit[2]);
    gl.uniform3f(H.dunst, d[0], d[1], d[2]); gl.uniform3f(H.unten, un[0], un[1], un[2]); gl.uniform1f(H.umwelt, 1);
    vfHimmelWetter(gl, H); gl.uniform1f(H.zeit, (performance.now() / 1000) % 10000);   // v1.7.70
    gl.uniform2f(H.halb, 1, 1);
    gl.uniform3f(H.fwd, f[0], f[1], f[2]); gl.uniform3f(H.right, r[0], r[1], r[2]); gl.uniform3f(H.up, o[0], o[1], o[2]);
    gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
    gl.disableVertexAttribArray(H.ap);
    }
    gl.enable(gl.DEPTH_TEST);
    // Szene vom Dach / der Haube des Autos aus: Boden, Strecke, Kies, Baeume, Mauern, Tribuenen & Gebaeude (ohne Autos).
    const auge = [VF.x, (VF.hoehe ? vfHzSpieler().z : 0) + (istHaube ? 1.55 : 2.2), VF.y];
    const blick = vfBlick(auge, [auge[0] + f[0], auge[1] + f[1], auge[2] + f[2]], o);
    // v1.7.116: Sichtweite bis zur fernsten Zimmerecke (vorher fest 900: in grossen Zimmern fehlten die fernen Waende,
    // dort stand in der Spiegelung der blaue Himmel). Auf echten/Aussenstrecken bzw. Haubenansicht 2800 fuer ferne Tribuenen, Windraeder & Wald.
    const RB = VF.flaeche && VF.flaeche.raum, weit = RB ? Math.min(6000, Math.max(900, 1.1 * Math.hypot(RB.max[0] - RB.min[0], RB.max[2] - RB.min[2], RB.max[1] - RB.min[1]))) : ((VF.gel || VF.frei || istHaube) ? 2800 : 900);
    const pv = vfMal(vfPerspektive(Math.PI / 2, 1, RB && weit > 900 ? 1.0 : (weit > 900 ? 0.6 : 0.3), weit), blick);
    U.ort = auge;   // v1.7.116: Aufnahmeort fuer die kastenkorrigierte Spiegelung (60m-material.js)
    VF.umwPass = true;   // die Flaechen lesen die Karte nicht, waehrend in sie gezeichnet wird; Grasbueschel entfallen im Mip-LOD
    try {
      vfFlaechenMalen(gl, pv, auge);
      vfUltraKiesMalen(gl, pv);
      if (vfU3NaturDa()) vfU3BaeumeMalen(gl, pv, auge);
      if (VF.weh && VF.weh.prog) vfWehenMalen(gl, pv);
      else if (VF.baeume && VF.loc) {
        const L = VF.loc;
        gl.useProgram(VF.prog);
        for (let k = 0; k < 16; k++) { L.pv[k] = pv[k]; L.w16[k] = VF_EINS[k]; }
        gl.uniformMatrix4fv(L.m, false, L.pv); gl.uniformMatrix4fv(L.w, false, L.w16);
        vfTzSetzen(gl, L); gl.uniform1f(L.alf, 1.0);
        gl.bindBuffer(gl.ARRAY_BUFFER, VF.baeume.b);
        gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
        gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        if (typeof vfZeichneTeile === 'function') vfZeichneTeile(gl, VF.baeume, typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv) : null, 0, null);
        else gl.drawArrays(gl.TRIANGLES, 0, VF.baeume.n);
        gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
      }
      if (VF.kbaum && typeof vfKbaumMalen === 'function') vfKbaumMalen(gl, pv);   // v1.7.88: Low-Poly-Baeume & Gebaeude spiegeln mit
      if (VF.autoMauer) {   // Streckenmauern, rot-weisse Banden & Leitplanken spiegeln in der Haube mit
        const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
        if (!(typeof vfU3FarbeMalen === 'function' && vfU3FarbeMalen(gl, pv, auge, VF.autoMauer, 1)) && VF.loc) {
          const L = VF.loc;
          gl.useProgram(VF.prog);
          for (let k = 0; k < 16; k++) { L.pv[k] = pv[k]; L.w16[k] = VF_EINS[k]; }
          gl.uniformMatrix4fv(L.m, false, L.pv); gl.uniformMatrix4fv(L.w, false, L.w16);
          vfTzSetzen(gl, L); gl.uniform1f(L.alf, 1.0);
          gl.bindBuffer(gl.ARRAY_BUFFER, VF.autoMauer.b);
          gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
          gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
          if (typeof vfZeichneTeile === 'function') vfZeichneTeile(gl, VF.autoMauer, typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv) : null, 0, null);
          else gl.drawArrays(gl.TRIANGLES, 0, VF.autoMauer.n);
          gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
        }
        if (cull) gl.enable(gl.CULL_FACE);
      }
      if (VF.deko) {   // Tribuenen, Boxengebaeude, Startbruecken & Tuerme spiegeln in der Haube mit
        const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
        if (!(typeof vfU3FarbeMalen === 'function' && vfU3FarbeMalen(gl, pv, auge, VF.deko, 1)) && VF.loc) {
          const L = VF.loc;
          gl.useProgram(VF.prog);
          for (let k = 0; k < 16; k++) { L.pv[k] = pv[k]; L.w16[k] = VF_EINS[k]; }
          gl.uniformMatrix4fv(L.m, false, L.pv); gl.uniformMatrix4fv(L.w, false, L.w16);
          vfTzSetzen(gl, L); gl.uniform1f(L.alf, 1.0);
          gl.bindBuffer(gl.ARRAY_BUFFER, VF.deko.b);
          gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
          gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
          if (typeof vfZeichneTeile === 'function') vfZeichneTeile(gl, VF.deko, typeof vfFrustumEbenen === 'function' ? vfFrustumEbenen(pv) : null, 0, null);
          else gl.drawArrays(gl.TRIANGLES, 0, VF.deko.n);
          gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
        }
        if (cull) gl.enable(gl.CULL_FACE);
      }
      if (VF.waende && VF.loc) {   // v1.7.34: Waende/Leitplanken spiegeln mit
        const L = VF.loc;
        gl.useProgram(VF.prog);
        for (let k = 0; k < 16; k++) { L.pv[k] = pv[k]; L.w16[k] = VF_EINS[k]; }
        gl.uniformMatrix4fv(L.m, false, L.pv); gl.uniformMatrix4fv(L.w, false, L.w16);
        vfTzSetzen(gl, L); gl.uniform1f(L.alf, 1.0);
        gl.bindBuffer(gl.ARRAY_BUFFER, VF.waende.b);
        gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
        gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
        const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES, 0, VF.waende.n);
        if (cull) gl.enable(gl.CULL_FACE);
        gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
      }
    } finally {
      VF.umwPass = false;
      if (U.hdr && typeof vfHdrZiel === 'function') vfHdrZiel(gl, warHdr);
    }
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);
    if (U.seite >= 6) U.fertig = true;
    if (i === 5 || !U.mipFertig || istHaube) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, U.tex);
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      if (i === 5 && U.prefTex && U.fertig) {
        if (!U.prefFertig) vfUmweltPrefilter(gl, U);
        else U.prefTodo = 0;
      }
      if (U.fertig) U.mipFertig = true;
    }
    return true;
  }

  // ---- Blendung beim Blick Richtung Sonne (Ueberlagerung im Bild) ----
  function vfUltraBlendung(k) {
    const sch = VF.schicht;
    if (!sch) return;
    let d = sch.querySelector('.vf-blendung');
    const an = vfUltraAn() && !VF.p2 && vfRegenStaerke() < 0.3;
    if (!an) { if (d) d.style.opacity = '0'; return; }
    if (!d) { d = document.createElement('div'); d.className = 'vf-blendung'; sch.insertBefore(d, sch.querySelector('.vf-hud') || null); }
    const S = [0.35, 0.9, 0.25], sl = Math.hypot(S[0], S[2]);
    let fx = k.ziel[0] - k.auge[0], fz = k.ziel[2] - k.auge[2]; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const vorn = (fx * S[0] + fz * S[2]) / sl;            // 1 = genau Richtung Sonne
    const seite = (-fz * S[0] + fx * S[2]) / sl;          // links/rechts der Blickrichtung
    const st = Math.max(0, vorn - 0.35) / 0.65 * (vfTz().id === 'abend' ? 0.75 : vfTz().id === 'morgen' ? 0.55 : 0.32);
    d.style.opacity = st.toFixed(3);
    d.style.setProperty('--sx', (50 + seite * 45).toFixed(1) + '%');
  }

  // ---- Tiefenunschaerfe in den Kameras am Rand ----
  // v1.7.43: aus (BESTELLT: "das Verschwimmen wegmachen"); vfAnsichtMalen ruft vfUltraDofMalen nicht mehr.
  function vfUltraDofAn() { return false; }
  function vfUltraDofMalen(gl, w, h, pv) {
    if (!vfUltraDofAn()) return false;
    const U = vfUltra2Prog(gl);
    if (!U) return false;
    if (!VF.bloom) VF.bloom = vfBloomBauen(gl);
    const B = VF.bloom;
    vfBloomGroesse(gl, B, w, h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    // Eigene RGB-Kopie des Bildes: die Leinwand hat keinen Alphakanal (alpha: false), eine Kopie in eine RGBA-Textur
    // (copyTexSubImage2D) ist dann ungueltig und bleibt schwarz.
    if (!U.szene || U.sw !== w || U.sh !== h) {
      if (U.szene) gl.deleteTexture(U.szene);
      U.szene = gl.createTexture(); U.sw = w; U.sh = h;
      gl.bindTexture(gl.TEXTURE_2D, U.szene);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, U.szene);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    // Weich: verkleinert und zweimal in beide Richtungen verwischt.
    vfBloomZug(gl, B, B.misch, U.szene, B.a, B.sw, B.sh, (u) => gl.uniform1f(u.staerke, 1.0));
    for (const breit of [1, 2]) {
      vfBloomZug(gl, B, B.weich, B.a.tex, B.b, B.sw, B.sh, (u) => gl.uniform2f(u.dir, breit / B.sw, 0));
      vfBloomZug(gl, B, B.weich, B.b.tex, B.a, B.sw, B.sh, (u) => gl.uniform2f(u.dir, 0, breit / B.sh));
    }
    // Schaerfe in der Hoehe des Autos im Bild.
    const q = [VF.x, 1, VF.y, 1], c = [0, 0, 0, 0];
    for (let r = 0; r < 4; r++) c[r] = pv[r] * q[0] + pv[4 + r] * q[1] + pv[8 + r] * q[2] + pv[12 + r] * q[3];
    const fokus = c[3] > 0.01 ? Math.max(0.05, Math.min(0.95, c[1] / c[3] * 0.5 + 0.5)) : 0.4;
    const P = U.dof;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, U.szene); gl.uniform1i(P.u.scharf, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.a.tex); gl.uniform1i(P.u.weich, 1);
    gl.uniform1f(P.u.fokus, fokus); gl.uniform1f(P.u.breite, 0.07);
    gl.bindBuffer(gl.ARRAY_BUFFER, U.quad);
    gl.enableVertexAttribArray(P.a);
    gl.vertexAttribPointer(P.a, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(P.a);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    return true;
  }
