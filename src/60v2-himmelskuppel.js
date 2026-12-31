  // ==== HIMMEL ALS FERTIGES RUNDBILD (Quality und Performance) ====
  // BESTELLT (23.12.2026): "Danach probier, die Grafik der anderen modi (performance, quality) auf etwas zu verbessern, ohne dass dabei fps einbrechen."
  //
  // Verlauf, Wolken, Sonnenschein und Waldrand haengen nur von der Blickrichtung und vom Licht ab. Ultra rechnet sie je Bildpunkt (drei bis vier Bilder,
  // Winkelfunktionen). In den leichten Stufen rechnet die Grafikkarte sie mit demselben Shader einmal in zwei Bilder: ein feiner Streifen am Horizont (dort
  // steht der Wald) und die Kuppel darueber. Danach ist der Himmel eine Halbkugel mit einem Zugriff je Bildpunkt.
  // Aendert sich das Licht (Regen zieht auf), wird in Spalten nachgemalt, eine je Bild: so ruckelt nichts.
  const VF_U3_KUPPEL = { spalten: 24, seiten: 48 };
  function vfU3RingDa(N) { return !!(N.ring && ((VF.frei && VF.frei.himmel === 'baeume') || VF.himmelRaum || VF.rallye)); }
  // v2.1.51: Himmelskuppel-Cache auch in Ultra auf Desktop-iGPUs (als lineare RGBA16F-HDR-Kuppel: identisches AgX/Bloom/God-Rays-Bild bei ~0,3 ms statt 10+ ms).
  function vfU3KuppelAktiv(gl) { return vfU3Leicht() || vfU3IstIgpu(gl || VF.gl); }
  function vfU3KuppelProg(gl, hdr) {
    if (hdr) {
      return vfU3Prog(gl, 'attribute vec3 d; attribute vec2 uv; uniform vec3 right; uniform vec3 up; uniform vec3 fwd; uniform vec2 halb; uniform float dip; varying vec2 v; varying float vy; void main(){ vec3 q = d; if (dip > 0.0) { q.y -= dip * smoothstep(0.45, 0.0, max(d.y, 0.0)); q = normalize(q); } float w = dot(q, fwd); gl_Position = vec4(dot(q, right) * halb.x, dot(q, up) * halb.y, w * 0.999999, w); v = uv; vy = max(q.y, 0.0); }',
        'varying vec2 v; varying float vy; uniform sampler2D tx;' + vfU3Glsl(gl)
        + 'void main(){ vec3 c = texture2D(tx, v).rgb; if (uBlitz > 0.01) c += vec3(0.48, 0.60, 0.84) * (uBlitz * 1.15 * smoothstep(0.02, 0.42, vy)); gl_FragColor = vec4(raus(c), 1.0); }');
    }
    return vfU3Prog(gl, 'attribute vec3 d; attribute vec2 uv; uniform vec3 right; uniform vec3 up; uniform vec3 fwd; uniform vec2 halb; uniform float dip; varying vec2 v; void main(){ vec3 q = d; if (dip > 0.0) { q.y -= dip * smoothstep(0.45, 0.0, max(d.y, 0.0)); q = normalize(q); } float w = dot(q, fwd); gl_Position = vec4(dot(q, right) * halb.x, dot(q, up) * halb.y, w * 0.999999, w); v = uv; }',
      'varying vec2 v; uniform sampler2D tx; void main(){ gl_FragColor = vec4(texture2D(tx, v).rgb, 1.0); }');
  }
  // Halbkugel: Streifen (von senkrecht unten bis e1 Grad) und Kuppel (e1 bis 90 Grad). Je Ecke Richtung und Bildpunkt.
  function vfU3KuppelNetz(e0, e1) {
    const a = [], n = VF_U3_KUPPEL.seiten, g = Math.PI / 180;
    const ecke = (i, e, v) => { const w = (i / n * 2 - 1) * Math.PI, c = Math.cos(e * g); a.push(Math.sin(w) * c, Math.sin(e * g), Math.cos(w) * c, i / n, v); };
    const zone = (L) => { const von = a.length / 5; for (let k = 0; k + 1 < L.length; k++) for (let i = 0; i < n; i++) { const [p, q] = [L[k], L[k + 1]]; ecke(i, p[0], p[1]); ecke(i + 1, p[0], p[1]); ecke(i + 1, q[0], q[1]); ecke(i, p[0], p[1]); ecke(i + 1, q[0], q[1]); ecke(i, q[0], q[1]); } return [von, a.length / 5 - von]; };
    const reihe = (von, bis, m) => { const L = []; for (let k = 0; k <= m; k++) L.push([von + (bis - von) * k / m, k / m]); return L; };
    const unten = zone([[-89.9, 0]].concat(reihe(e0, e1, 6))), oben = zone(reihe(e1, 90, 10));
    return { a: new Float32Array(a), unten, oben };
  }
  function vfU3KuppelBauen(gl) {
    const klein = vfU3Klein(gl), garten = !!(VF.flaeche && VF.flaeche.terr), rN = VF.u3N && VF.u3N.ring, e0 = rN ? rN.e0 : VF_U3_RING.e0, e1 = rN ? rN.e1 : (garten ? VF_U3_RING.garten1 : VF_U3_RING.e1), gr = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const hdrTyp = !vfU3Leicht() ? vfFotoHdrTyp(gl) : 0;
    const specs = [[Math.min(gr, klein ? 4096 : 8192), (garten || e0 < -2) ? (klein ? 384 : 512) : 256, e0, e1], [klein ? 2048 : 4096, klein ? 512 : 1024, e1, 90]];
    const machZ = (typ) => {
      const out = [];
      try {
        for (const [w, h, von, bis] of specs) {
          const t = typ ? vfFotoTex(gl, w, h, false, typ) : vfU3Kachel(gl, w, h);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          const fb = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteTexture(t); gl.deleteFramebuffer(fb); throw new Error('Puffer'); }
          out.push({ t, fb, w, h, von, bis });
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return out;
      } catch (e) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        for (const z of out) { gl.deleteTexture(z.t); gl.deleteFramebuffer(z.fb); }
        throw e;
      }
    };
    let Z, hdr = false;
    if (hdrTyp) { try { Z = machZ(hdrTyp); hdr = true; } catch (e) { Z = machZ(0); hdr = false; } }
    else Z = machZ(0);
    const K = { e0, e1, bild: -1, key: '', s: -1, fertig: false, hdr, driftAt: performance.now(), P: vfU3KuppelProg(gl, hdr), Z };
    const M = vfU3KuppelNetz(e0, e1); K.unten = M.unten; K.oben = M.oben;
    K.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, K.b); gl.bufferData(gl.ARRAY_BUFFER, M.a, gl.STATIC_DRAW);
    return K;
  }
  // Spalten a bis b (Anteile der Breite) beider Bilder mit dem Licht von jetzt rechnen.
  function vfU3KuppelRechnen(gl, N, K, a, b) {
    const P = N.P.kuppelB || (N.P.kuppelB = vfU3HimmelProg(gl, true)), u = P.u, war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    const warHdr = !!VF.hdrZiel;
    if (K.hdr) vfHdrZiel(gl, true);
    else if (!vfU3Leicht()) vfHdrZiel(gl, false);
    try {
      gl.useProgram(P.p); vfU3HimmelSetzen(gl, N, u, false, true);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b); gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, 12, 0);
      const teil = a > 0 || b < 1; if (teil) gl.enable(gl.SCISSOR_TEST);
      for (const Z of K.Z) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, Z.fb); gl.viewport(0, 0, Z.w, Z.h);
        if (teil) { const x0 = Math.floor(Z.w * a), x1 = Math.ceil(Z.w * b); gl.scissor(x0, 0, x1 - x0, Z.h); }
        gl.uniform2f(u.eb, Z.von * Math.PI / 180, Z.bis * Math.PI / 180);
        gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
      }
      if (teil) gl.disable(gl.SCISSOR_TEST);
      gl.disableVertexAttribArray(P.a.p);
      for (const e of [2, 1, 0]) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, null); }
      if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND);
    } finally {
      vfHdrZiel(gl, warHdr);
    }
  }
  // Einmal je Bild, ausserhalb der Leinwand (der Aufrufer stellt Puffer und Ausschnitt wieder her).
  function vfU3KuppelTakt(gl) {
    const N = VF.u3N;
    if (!N || N.gl !== gl || N.stand === 'fehlt' || N.kuppelAus || !vfU3KuppelAktiv(gl) || !VF.himmel) return;
    if (!vfU3Leicht() && N.stand !== 'fertig') return;   // Ultra-iGPU: erst einmalig backen, sobald Wolken + Ring bereit sind
    try {
      const key = vfU3Licht().key, bild = (N.wolken ? 1 : 0) + (N.wolkenB ? 2 : 0) + (vfU3RingDa(N) ? 4 : 0);
      let K = N.kuppel;
      if (!K) K = N.kuppel = vfU3KuppelBauen(gl);
      if (K.bild !== bild) { vfU3KuppelRechnen(gl, N, K, 0, 1); K.bild = bild; K.key = key; K.s = -1; K.fertig = true; K.driftAt = performance.now(); return; }
      if (K.s < 0) {
        const jetzt = performance.now();
        if (K.key === key && (!K.hdr || jetzt - (K.driftAt || 0) < 16000)) return;
        K.key = key; K.s = 0; K.driftAt = jetzt;
      }
      vfU3KuppelRechnen(gl, N, K, K.s / VF_U3_KUPPEL.spalten, (K.s + 1) / VF_U3_KUPPEL.spalten);
      if (++K.s >= VF_U3_KUPPEL.spalten) K.s = -1;
    } catch (e) { N.kuppelAus = true; N.kuppel = null; log('Virtuell: Himmelskuppel aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); }
  }
  // Statt des Vollbilds in vfU3HimmelMalen (60r-ultra-natur.js). B = Blick wie dort.
  function vfU3KuppelMalen(gl, B) {
    const K = VF.u3N && VF.u3N.kuppel;
    if (!K || !K.fertig || !vfU3KuppelAktiv(gl)) return false;
    const P = K.P, u = P.u, cull = gl.isEnabled(gl.CULL_FACE);
    gl.useProgram(P.p);
    if (K.hdr && !vfGl2UboAktiv(gl)) vfU3LichtSetzen(gl, u);
    gl.uniform3f(u.fwd, B.f[0], B.f[1], B.f[2]); gl.uniform3f(u.right, B.r[0], B.r[1], B.r[2]); gl.uniform3f(u.up, B.o[0], B.o[1], B.o[2]); gl.uniform2f(u.halb, 1 / B.hx, 1 / B.hy);
    if (u.dip) gl.uniform1f(u.dip, Math.sin(vfU3HorizontDipRad()));
    if (B.spaet || B.tiefe) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); } else gl.disable(gl.DEPTH_TEST);
    if (cull) gl.disable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.tx, 0);
    if (vfGl2VaoHolen(gl, K, vfGl2ProgId(P.p), () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, K.b);
      gl.enableVertexAttribArray(P.a.d); gl.vertexAttribPointer(P.a.d, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(P.a.uv); gl.vertexAttribPointer(P.a.uv, 2, gl.FLOAT, false, 20, 12);
    })) {
      gl.bindTexture(gl.TEXTURE_2D, K.Z[0].t); gl.drawArrays(gl.TRIANGLES, K.unten[0], K.unten[1]);
      gl.bindTexture(gl.TEXTURE_2D, K.Z[1].t); gl.drawArrays(gl.TRIANGLES, K.oben[0], K.oben[1]);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, K.b);
      gl.enableVertexAttribArray(P.a.d); gl.vertexAttribPointer(P.a.d, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(P.a.uv); gl.vertexAttribPointer(P.a.uv, 2, gl.FLOAT, false, 20, 12);
      gl.bindTexture(gl.TEXTURE_2D, K.Z[0].t); gl.drawArrays(gl.TRIANGLES, K.unten[0], K.unten[1]);
      gl.bindTexture(gl.TEXTURE_2D, K.Z[1].t); gl.drawArrays(gl.TRIANGLES, K.oben[0], K.oben[1]);
      gl.disableVertexAttribArray(P.a.d); gl.disableVertexAttribArray(P.a.uv);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); if (cull) gl.enable(gl.CULL_FACE);
    return true;
  }
