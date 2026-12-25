  // ==== ZIMMERWAENDE ALS FERTIGES BILD (Quality und Performance) ====
  // BESTELLT (23.12.2026): "Danach probier, die Grafik der anderen modi (performance, quality) auf etwas zu verbessern, ohne dass dabei fps einbrechen."
  //
  // Der Wandshader von Ultra (60u-ultra-zimmer.js) rechnet Fenster, Vorhaenge, Tuer, Bilder und Leisten je Bildpunkt aus. Das aendert sich waehrend der
  // Fahrt nur mit dem Wetter: in den leichten Stufen malt er die vier Waende einmal nebeneinander in ein Bild und die Decke in ein zweites. Danach kostet
  // die Wand einen Zugriff, nur der Blick durchs Fensterglas (Deckung im Bild) wird noch gerechnet.
  const VF_U3_WANDBILD = { n: [2048, 256, 256], gross: [8192, 512, 512], spalten: 16 };
  function vfU3WandBildProg(gl) {
    const nacht = vfU3Dunkel();
    return vfU3Prog(gl, 'attribute vec3 p; attribute vec2 uv; attribute vec2 n; uniform mat4 m; varying vec3 vw; varying vec2 v;' + (nacht ? (vfGl2UboAktiv(gl) ? vfGl2LichtUboGlsl(gl) : ' uniform vec3 horF;') + ' varying vec3 vstr;' + vfU3StrahlGlsl() : '') + ' void main(){ gl_Position = m * vec4(p, 1.0); vw = p; v = uv;'
      + (nacht ? ' vstr = strahl(p, vec3(n.x, n.x == 0.0 && n.y == 0.0 ? -1.0 : 0.0, n.y), 0.05) * 1.6 / max(horF.g, 0.05);' : '') + ' }',
      'varying vec3 vw; varying vec2 v;' + (nacht ? ' varying vec3 vstr;' : '') + ' uniform sampler2D tx; uniform sampler2D rausch; uniform vec3 fenF; uniform vec3 aug;' + vfU3Glsl(gl)
      + 'void main(){ vec4 t = texture2D(tx, v); vec3 o = t.rgb; if (t.a < 0.996) { vec3 r = normalize(vw - aug); float az = atan(r.x, r.z), hk = 0.05 + 0.17 * texture2D(rausch, vec2(az * 0.62, 0.21)).r;'
      + ' vec3 dr = mix(fenF * vec3(0.27, 0.31, 0.19) * (0.7 + 0.6 * texture2D(rausch, vec2(az * 2.3, r.y * 3.0)).b), fenF * mix(vec3(1.06, 1.02, 0.96), vec3(0.82, 0.93, 1.06), clamp(r.y * 1.4, 0.0, 1.0)), smoothstep(hk - 0.03, hk + 0.05, r.y)); o = mix(raus(dr), o, t.a); }'
      // Scheinwerfer auf der Wand: heller, ohne auszureissen (0 = genau das Bild).
      + (nacht ? ' vec3 l = o * o; o = sqrt(l * (1.0 + vstr) / (1.0 + l * vstr));' : '') + ' gl_FragColor = vec4(o, 1.0); }');
  }
  // Feine Unterteilung der Waende (die Kegel werden je Ecke gerechnet): Ort, Bildpunkt, Richtung ins Zimmer. Zuletzt die Decke.
  function vfU3WandNetz(R) {
    const a = [], x0 = R.min[0], x1 = R.max[0], z0 = R.min[2], z1 = R.max[2], H = R.max[1], nx = 24, ny = 4, lx = x1 - x0, lz = z1 - z0, um = 2 * (lx + lz);
    let von = 0;
    for (const [xa, za, xb, zb, n0, n1] of [[x0, z0, x1, z0, 0, 1], [x1, z0, x1, z1, -1, 0], [x1, z1, x0, z1, 0, -1], [x0, z1, x0, z0, 1, 0]]) {
      const l = Math.hypot(xb - xa, zb - za), e = (i, j) => { const o = i / nx, y = j / ny; a.push(xa + (xb - xa) * o, y * H, za + (zb - za) * o, (von + l * o) / um, y, n0, n1); };
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { e(i, j); e(i + 1, j); e(i + 1, j + 1); e(i, j); e(i + 1, j + 1); e(i, j + 1); }
      von += l;
    }
    const wand = a.length / 7, d = (u, v) => a.push(x0 + lx * u, H, z0 + lz * v, u, v, 0, 0);
    d(0, 0); d(1, 0); d(1, 1); d(0, 0); d(1, 1); d(0, 1);
    return { a, wand };
  }
  // Einmal je Bild, ausserhalb der Leinwand: Bilder bauen, bei neuem Licht spaltenweise nachmalen.
  function vfU3WandTakt(gl) {
    const R = vfU3Leicht() && VF.waende && !VF.u3WandBildAus ? vfU3Raum() : null;
    if (!R) return;
    let W = VF.u3WandBild;
    try {
      const T = vfU3Texturen(gl), key = vfU3Licht().key, cm = TRACK_UNITS_PER_CM, n = VF_U3_WANDBILD.spalten;
      if (!W || W.gl !== gl || W.R !== R) {
        const gr = gl.getParameter(gl.MAX_TEXTURE_SIZE), g = vfU3Mobil() ? VF_U3_WANDBILD.n : VF_U3_WANDBILD.gross, D = vfU3WandDaten(R), N = vfU3WandNetz(R);
        W = VF.u3WandBild = { gl, R, key: '', s: -1, Z: [[Math.min(gr, g[0]), g[1]], [g[2], g[2]]].map(([w, h]) => {
          const t = vfU3Kachel(gl, w, h, false), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
          return { t, fb, w, h };
        }), B: vfU3WandProg(gl, true), P: vfU3WandBildProg(gl), d: gl.createBuffer(), b: gl.createBuffer(), wand: N.wand };
        gl.bindBuffer(gl.ARRAY_BUFFER, W.d); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, W.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(N.a), gl.STATIC_DRAW);
        vfU3WandRechnen(gl, W, T, cm, 0, 1); W.key = key; return;
      }
      if (W.s < 0) { if (W.key === key) return; W.key = key; W.s = 0; }
      vfU3WandRechnen(gl, W, T, cm, W.s / n, (W.s + 1) / n);
      if (++W.s >= n) W.s = -1;
    } catch (e) { VF.u3WandBildAus = true; VF.u3WandBild = null; log('Virtuell: Wandbild aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); }
  }
  function vfU3WandRechnen(gl, W, T, cm, a, b) {
    const P = W.B, u = P.u, R = W.R, l = [(R.max[0] - R.min[0]) / cm, (R.max[2] - R.min[2]) / cm], H = R.max[1] / cm, war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    gl.useProgram(P.p); vfU3LichtSetzen(gl, u);
    gl.uniform3f(u.masse, l[0], l[1], H); gl.uniform3f(u.mass2, l[0], l[1], H); gl.uniform4f(u.von, 0, l[0], l[0] + l[1], 2 * l[0] + l[1]); gl.uniform1f(u.um, 2 * (l[0] + l[1])); if (u.poster) gl.uniform1f(u.poster, R.anz ? 0 : 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.rausch); gl.uniform1i(u.rausch, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, W.d); gl.enableVertexAttribArray(P.a.q); gl.vertexAttribPointer(P.a.q, 4, gl.FLOAT, false, 28, 12);
    const teil = a > 0 || b < 1; if (teil) gl.enable(gl.SCISSOR_TEST);
    W.Z.forEach((Z, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, Z.fb); gl.viewport(0, 0, Z.w, Z.h);
      if (teil) { const x0 = Math.floor(Z.w * a), x1 = Math.ceil(Z.w * b); gl.scissor(x0, 0, x1 - x0, Z.h); }
      gl.drawArrays(gl.TRIANGLES, i ? 24 : 0, i ? 6 : 24);
    });
    if (teil) gl.disable(gl.SCISSOR_TEST);
    gl.disableVertexAttribArray(P.a.q);
    if (b >= 1) for (const Z of W.Z) { vfU3Fertig(gl, Z.t, VF_U3_L[vfU3Stufe()].aniso); }
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND);
  }
  function vfU3WandBildMalen(gl, pv, auge) {
    const W = VF.u3WandBild;
    if (!W || W.gl !== gl || VF.u3WandBildAus || W.R !== vfU3Raum()) return false;
    const P = W.P, u = P.u;
    for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
    gl.useProgram(P.p); gl.uniformMatrix4fv(u.m, false, P.f16); gl.uniform3f(u.aug, auge[0], auge[1], auge[2]); vfU3LichtSetzen(gl, u);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vfU3Texturen(gl).rausch); gl.uniform1i(u.rausch, 1);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.tx, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, W.b);
    gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(P.a.uv); gl.vertexAttribPointer(P.a.uv, 2, gl.FLOAT, false, 28, 12);
    if (P.a.n >= 0) { gl.enableVertexAttribArray(P.a.n); gl.vertexAttribPointer(P.a.n, 2, gl.FLOAT, false, 28, 20); }
    gl.bindTexture(gl.TEXTURE_2D, W.Z[0].t); gl.drawArrays(gl.TRIANGLES, 0, W.wand);
    if (auge[1] < W.R.max[1]) { gl.bindTexture(gl.TEXTURE_2D, W.Z[1].t); gl.drawArrays(gl.TRIANGLES, W.wand, 6); }
    for (const n of ['p', 'uv', 'n']) if (P.a[n] >= 0) gl.disableVertexAttribArray(P.a[n]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    return true;
  }
  // Steht die Kamera im geschlossenen Zimmer, ist vom Himmel nichts zu sehen (Fenster malt die Wand).
  function vfU3ImZimmer(p) { const R = VF.u3P && VF.waende && !VF.u3WandAus ? vfU3Raum() : null; return !!(R && p && p[1] > 0 && p[1] < R.max[1] && p[0] > R.min[0] && p[0] < R.max[0] && p[2] > R.min[2] && p[2] < R.max[2]); }
