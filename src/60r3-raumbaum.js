  // ==== RAEUMLICHE BAEUME FUER BLICKE VON OBEN (TV-Kamera, Fahrer am Rand, von oben) ====
  // GEMELDET (23.12.2026): "Im tv kamera und nebensteher kameramodus sehen die böume nicht gutbaus, weil man bemerkt, wiensich die texturen
  // mit der perspektive mitdrehen. Bitte verbessern". Ursache: im Massstab 1:50 stehen diese Kameras hoch ueber der Strecke; die Fotobaeume
  // sind Tafeln mit acht Ansichten nur von der Seite. Von oben lagen sie wie Pappe auf der Wiese, kippten vom Betrachter weg und drehten sich
  // mit, sobald die Kamera weiterfuhr. Jetzt stehen dort dieselben Baeume als feste Karten im Raum (je Laubbueschel zwei, dazu der Stamm;
  // tools/foto_natur/raumbaum.py), nichts dreht sich mehr. Flache Blicke (Verfolger, Motorhaube) behalten die Tafeln, dazwischen wird je Baum
  // weich gewechselt. Geladen wird erst, wenn eine Kamera so hoch steht; fehlt das Bild, bleibt es bei den Tafeln.
  // ab/voll = Steigung des Blicks (Hoehe durch Entfernung), ab der gewechselt wird; fern = Entfernung in Baumhoehen; viele = hoechstens so viele Baeume.
  const VF_U3_RAUMSICHT = { ab: 0.15, voll: 0.26, fern: 18, viele: 360, fernKlein: 14, vieleKlein: 110 };
  const VF_U3_RAUM_GLSL = 'uniform vec4 raum; float raumK(vec3 q, float h){ return smoothstep(raum.x, raum.y, q.y / max(length(q.xz), 0.001)) * (1.0 - smoothstep(raum.z * h * 0.85, raum.z * h, length(q))) * raum.w; } ';
  function vfU3RaumLaden(gl, N) {
    if (N.raum !== undefined) return;
    N.raum = null;
    const V = vfVorabStand(gl), an = V.an; V.an = true;
    try { vfU3BaumProg(gl, true); } catch (e) { /* meldet sich beim ersten Gebrauch */ } finally { V.an = an; try { gl.flush(); } catch (e) { /* egal */ } }
    vfU3BildHolen('baeume_r').then((b) => { if (VF.u3N === N && VF.gl === gl && b) N.da.raum = b; }, () => {});
  }
  // Bild umpacken (Sonne, Himmel, Durchscheinen, Deckung) und die Karten in einen Puffer legen: je Ecke Ort, Bildpunkt, Normale.
  function vfU3RaumBauen(gl, bild) {
    const Q = VF_U3_RAUM, bw = bild.width, bh = bild.height;
    if (Math.abs(bh / bw - 2.5 * Q.h / Q.w) > 0.004) { if (bild.close) bild.close(); throw new Error('Bild und Karten passen nicht zusammen'); }
    const klein = bw < Q.w, f = bw / Q.w, H = Q.h <= Q.w / 2 ? Q.w / 2 : Q.w, t0 = vfU3Hoch(gl, bild), sy = (H / Q.h).toFixed(6);
    const t = vfU3Backen(gl, Q.w * f, H * f, 'void main(){ float y = uv.y * ' + sy + '; if (y > 1.0) { gl_FragColor = vec4(0.0); return; } y = clamp(y, 0.0005, 0.9995); vec4 s = texture2D(q, vec2(uv.x, y * 0.4)); gl_FragColor = vec4(s.r, texture2D(q, vec2(uv.x, 0.4 + y * 0.4)).r, texture2D(q, vec2(min(uv.x * 0.5, 0.4998), 0.8 + y * 0.2)).r, s.a); }', klein ? 2 : 4, t0);
    gl.deleteTexture(t0);
    const s = atob(Q.karten), z = new Int16Array(s.length / 2); for (let i = 0; i < z.length; i++) z[i] = s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8);
    const n = z.length / 14, D = new Float32Array(n * 32), I = new Uint16Array(n * 6), G = 1 / 8192;
    for (let k = 0; k < n; k++) {
      const o = k * 14, U = [z[o + 3] * G, z[o + 4] * G, z[o + 5] * G], V = [z[o + 6] * G, z[o + 7] * G, z[o + 8] * G], N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = (z[o + 13] ? 2 : 1) / (Math.hypot(N[0], N[1], N[2]) || 1);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], e) => D.set([z[o] * G + a * U[0] + b * V[0], z[o + 1] * G + a * U[1] + b * V[1], z[o + 2] * G + a * U[2] + b * V[2], (z[o + 9] + (a + 1) / 2 * z[o + 11]) / Q.w, (z[o + 10] + (b + 1) / 2 * z[o + 12]) / H, N[0] * l, N[1] * l, N[2] * l], k * 32 + e * 8));
      I.set([0, 1, 2, 0, 2, 3].map((e) => k * 4 + e), k * 6);
    }
    const b = gl.createBuffer(), i = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    let von = 0; const leicht = vfU3Leicht(), arten = Q.zahl.map((m, i) => { const a = { von, zahl: leicht ? Q.leicht[i] : m }; von += m; return a; });
    return { t, b, i, arten, px: [Q.w * f, H * f], inst: gl.createBuffer(), S: new Float32Array(12 * 64), je: arten.map(() => []), seit: performance.now(), f: 0 };
  }
  // Welche Baeume von oben gesehen werden: grob beim Sortieren (B.S ist nach Entfernung geordnet), genau je Bild (vfU3RaumWahl).
  function vfU3RaumVorwahl(B, auge) {
    const K = VF_U3_RAUMSICHT, klein = vfU3Mobil(), viele = klein ? K.vieleKlein : K.viele, weit = Math.max(16, B.hoch * 0.6) + 2, L = B.raum = B.raum || []; L.length = 0;
    B.raumY = auge[1]; B.raumFern = klein ? K.fernKlein : K.fern;
    const v = [];
    for (let i = 0; i < B.zahl; i++) {
      const o = i * 12, S = B.S, h = S[o + 3], dy = auge[1] - S[o + 1] - 0.5 * h; if (dy < 0) continue;
      const d = Math.hypot(S[o] - B.x, S[o + 2] - B.z), w = Math.hypot(d, dy) / h;
      if ((dy + 4) / Math.max(1, d - weit) > K.ab && w < B.raumFern) { L.push(o); v.push(w); }
    }
    if (L.length > viele) { v.sort((a, b) => a - b); B.raumFern = v[viele]; }
  }
  // Gibt null zurueck oder die sichtbaren Baeume je Art in R.S (R.von/R.n). u = Werte fuer die Shader (beide Programme dieselben).
  function vfU3RaumWahl(gl, N, B, auge, pv) {
    if (VF.umwPass || VF.spiegelPass || !B.zahl) return null;
    if (B.raumX !== B.x || B.raumZ !== B.z || Math.abs(auge[1] - B.raumY) > 3) { vfU3RaumVorwahl(B, auge); B.raumX = B.x; B.raumZ = B.z; }
    if (!B.raum.length) return null;
    const R = N.raum; if (!R) { vfU3RaumLaden(gl, N); return null; }
    R.f = R.f ? R.f + (B.raumFern - R.f) * 0.06 : B.raumFern;
    const K = VF_U3_RAUMSICHT, S = B.S, E = [];
    for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const e = [pv[3] + s * pv[a], pv[7] + s * pv[4 + a], pv[11] + s * pv[8 + a], pv[15] + s * pv[12 + a]], l = Math.hypot(e[0], e[1], e[2]) || 1; E.push(e[0] / l, e[1] / l, e[2] / l, e[3] / l); }
    let n = 0; for (const l of R.je) l.length = 0;
    for (const o of B.raum) {
      const x = S[o], h = S[o + 3], y = S[o + 1] + 0.5 * h, z = S[o + 2], r = h * 0.85; let da = true;
      for (let e = 0; e < 16 && da; e += 4) da = E[e] * x + E[e + 1] * y + E[e + 2] * z + E[e + 3] > -r;
      if (!da || (auge[1] - y) < K.ab * Math.hypot(auge[0] - x, auge[2] - z)) continue;
      R.je[Math.round(S[o + 4])].push(o); n++;
    }
    R.u = [K.ab, K.voll, Math.max(0.01, R.f), Math.min(1, (performance.now() - R.seit) / 350)];
    if (R.S.length < n * 12) R.S = new Float32Array(n * 24);
    let k = 0; R.n = n;
    R.je.forEach((l, a) => { R.arten[a].ab = k; for (const o of l) { for (let j = 0; j < 12; j++) R.S[k * 12 + j] = S[o + j]; k++; } });
    return R;
  }
  function vfU3RaumMalen(gl, N, R, ext) {
    const P = N.P.raum, A = (n, z, of, schritt, teiler) => { const a = P.a[n]; if (!(a >= 0)) return; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, z, gl.FLOAT, false, schritt, of); if (teiler !== undefined) ext.vertexAttribDivisorANGLE(a, teiler); };
    if (vfGlIst2(gl)) {
      if (!R.instA) R.instA = R.arten.map(() => gl.createBuffer());
      const pid = vfGl2ProgId(P.p);
      R.arten.forEach((a, k) => {
        const m = R.je[k].length; if (!m) return;
        const ib = R.instA[k];
        gl.bindBuffer(gl.ARRAY_BUFFER, ib);
        gl.bufferData(gl.ARRAY_BUFFER, R.S.subarray(a.ab * 12, (a.ab + m) * 12), gl.DYNAMIC_DRAW);
      });
      R.arten.forEach((a, k) => {
        const m = R.je[k].length; if (!m) return;
        const ib = R.instA[k];
        vfGl2VaoHolen(gl, R, pid * 64 + k, () => {
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.i);
          gl.bindBuffer(gl.ARRAY_BUFFER, R.b); A('e0', 4, 0, 32); A('e1', 4, 16, 32);
          gl.bindBuffer(gl.ARRAY_BUFFER, ib);
          ['i0', 'i1', 'i2'].forEach((q, j) => A(q, 4, j * 16, 48, 1));
        });
        ext.drawElementsInstancedANGLE(gl.TRIANGLES, a.zahl * 6, gl.UNSIGNED_SHORT, a.von * 12, m);
        vfGl2VaoEnde(gl);
      });
      return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, R.b); A('e0', 4, 0, 32); A('e1', 4, 16, 32);
    gl.bindBuffer(gl.ARRAY_BUFFER, R.inst); gl.bufferData(gl.ARRAY_BUFFER, R.S.subarray(0, R.n * 12), gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.i);
    R.arten.forEach((a, k) => { const m = R.je[k].length; if (!m) return; ['i0', 'i1', 'i2'].forEach((q, j) => A(q, 4, a.ab * 48 + j * 16, 48, 1)); ext.drawElementsInstancedANGLE(gl.TRIANGLES, a.zahl * 6, gl.UNSIGNED_SHORT, a.von * 12, m); });
    ['i0', 'i1', 'i2'].forEach((q) => { const a = P.a[q]; if (a >= 0) { ext.vertexAttribDivisorANGLE(a, 0); gl.disableVertexAttribArray(a); } });
    ['e0', 'e1'].forEach((q) => { if (P.a[q] >= 0) gl.disableVertexAttribArray(P.a[q]); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }
