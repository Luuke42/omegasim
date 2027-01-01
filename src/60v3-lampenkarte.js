  // ==== LAMPENLICHT ALS KARTE VON OBEN (Quality und Performance, abends und nachts) ====
  // BESTELLT (23.12.2026): "Danach probier, die Grafik der anderen modi (performance, quality) auf etwas zu verbessern, ohne dass dabei fps einbrechen."
  //
  // Ultra rechnet am Boden je Bildpunkt vier Scheinwerferkegel und zwoelf Lampen. Das Licht am Boden ist aber weich: in den leichten Stufen wird es einmal je
  // Ansicht in eine kleine Karte von oben gerechnet (rgb Schein- und Ruecklichter, a Lichtkegel; je die Wurzel), der Boden braucht dann einen Zugriff. Die
  // Lampe steht dabei so hoch ueber dem Boden wie ueber dem Boden unter ihrem Auto. Waende, Baeume und Autos rechnen die Kegel weiter selbst (strahl()).
  const VF_U3_LAMPK = { halb: 100, vor: 70, n: [256, 256, 384], hell: 1.2, kegel: 4.5 };
  function vfU3LampenKarteAn() { return !!(VF.u3 && vfU3Leicht() && vfU3Dunkel()); }
  function vfU3LampenKGlsl() {
    const h = VF_U3_LAMPK.hell.toFixed(2);
    return 'uniform sampler2D lkTx; uniform vec4 lkB; vec4 lampenK(vec2 p){ vec4 l = texture2D(lkTx, (p - lkB.xy) * lkB.zw); return l * l * vec4(' + h + ', ' + h + ', ' + h + ', ' + VF_U3_LAMPK.kegel.toFixed(1) + '); } const vec3 KEGEL = vec3(0.95, 1.0, 1.05);';
  }
  function vfU3LampenKProg(gl) {
    const n = VF_U3_AUTOS.lampen, m = VF_U3_STRAHL;
    return vfU3Prog(gl, 'attribute vec2 a; uniform vec3 b; varying vec2 v; varying vec2 r; void main(){ gl_Position = vec4(a, 0.0, 1.0); r = a; v = b.xy + a * b.z; }',
      'varying vec2 v; varying vec2 r; uniform vec4 slp[' + m + ']; uniform vec4 slf[' + m + ']; uniform vec4 slr[' + m + ']; uniform float slN; uniform vec4 lp[' + n + ']; uniform vec4 lf[' + n + ']; uniform vec4 lr[' + n + ']; uniform float lN;'
      + 'void main(){ vec3 s = vec3(0.0); float g = 0.0;'
      + ' for (int i = 0; i < ' + m + '; i++) { if (float(i) < slN && slp[i].w > 0.5) { vec3 L = vec3(slp[i].x - v.x, slr[i].w, slp[i].z - v.y); float invW = 1.0 / max(slp[i].w, 1.0); vec3 Ls = L * invW; float a = 1.0 - dot(Ls, Ls); if (a > 0.0) {'
      + '  float d2 = dot(L, L), id = inversesqrt(d2 + 0.03), k = max(-dot(L, slr[i].xyz) * id, 0.0), r2 = k * k, r4 = r2 * r2, r8 = r4 * r4; g += slf[i].g * r8 * r8 * (0.72 + 0.60 * r8 * r8 * r8) * a * a / (1.0 + d2 * 0.0025) * smoothstep(2.0, 20.0, d2) * mix(L.y * id, 1.0, 0.28); } } }'
      + ' for (int i = 0; i < ' + n + '; i++) { if (float(i) < lN && lp[i].w > 0.5) { vec3 L = vec3(lp[i].x - v.x, lr[i].w, lp[i].z - v.y); float invW = 1.0 / max(lp[i].w, 1.0); vec3 Ls = L * invW; float a = 1.0 - dot(Ls, Ls); if (a > 0.0) {'
      + '  float d2 = dot(L, L), id = inversesqrt(d2 + 0.03); L *= id; s += lf[i].rgb * (smoothstep(-0.35, 0.75, -dot(L, lr[i].xyz)) * a * a * id * id * L.y); } } }'
      // Zum Rand hin auf null, damit ausserhalb der Karte nichts leuchtet.
      + ' gl_FragColor = sqrt(clamp(vec4(s / ' + VF_U3_LAMPK.hell.toFixed(2) + ', g / ' + VF_U3_LAMPK.kegel.toFixed(1) + '), 0.0, 1.0)) * (1.0 - smoothstep(0.88, 0.985, max(abs(r.x), abs(r.y)))); }');
  }
  // Einmal je Ansicht vor der Szene (der Aufrufer stellt Puffer und Ausschnitt wieder her). true = Puffer gewechselt.
  function vfU3LampenKarte(gl, k) {
    if (!vfU3LampenKarteAn() || VF.u3LkAus) return false;
    let K = VF.u3Lk;
    try {
      if (!K || K.gl !== gl) {
        const n = VF_U3_LAMPK.n[vfU3Mobil() ? 0 : vfU3Stufe()] || 256, t = vfU3Kachel(gl, n, n, false), fb = gl.createFramebuffer(), b = gl.createBuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        K = VF.u3Lk = { gl, n, t, fb, b, P: vfU3LampenKProg(gl), box: [0, 0, 0, 0], leer: false };
      }
      const A = vfU3AutosSammeln(k.auge), h = VF_U3_LAMPK.halb, zu = [k.ziel[0] - k.auge[0], k.ziel[2] - k.auge[2]], l = Math.hypot(zu[0], zu[1]) || 1, vor = vfSpiegelSichtbar() ? 0 : VF_U3_LAMPK.vor, tx = 2 * h / K.n;
      if (!A.n && !A.s && K.leer) return false;
      // Auf ganze Bildpunkte der Karte gerueckt, damit das Licht beim Fahren nicht wimmelt.
      const cx = Math.round((k.auge[0] + zu[0] / l * vor) / tx) * tx, cz = Math.round((k.auge[2] + zu[1] / l * vor) / tx) * tx, P = K.P, u = P.u;
      K.box = [cx - h, cz - h, 0.5 / h, 0.5 / h];
      vfGl2VaoEnde(gl);
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, K.fb); gl.viewport(0, 0, K.n, K.n);
      gl.colorMask(true, true, true, true);
      const warB = gl.isEnabled(gl.BLEND); if (warB) gl.disable(gl.BLEND);
      K.leer = !A.n && !A.s;
      if (K.leer) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (warB) gl.enable(gl.BLEND); return true; }
      gl.disable(gl.DEPTH_TEST); const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(P.p); gl.uniform3f(u.b, cx, cz, h);
      gl.uniform1f(u.slN, A.s); gl.uniform1f(u.lN, A.n);
      if (A.s) { gl.uniform4fv(u.slp, A.sp); gl.uniform4fv(u.slf, A.sf); gl.uniform4fv(u.slr, A.sr); }
      if (A.n) { gl.uniform4fv(u.lp, A.lp); gl.uniform4fv(u.lf, A.lf); gl.uniform4fv(u.lr, A.lr); }
      gl.bindBuffer(gl.ARRAY_BUFFER, K.b); gl.enableVertexAttribArray(P.a.a); gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(P.a.a);
      gl.enable(gl.DEPTH_TEST); if (cull) gl.enable(gl.CULL_FACE); if (warB) gl.enable(gl.BLEND);
      return true;
    } catch (e) { VF.u3LkAus = true; VF.u3Lk = null; log('Virtuell: Lampenkarte aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); return true; }
  }
  function vfU3LampenKBinden(gl, u, e) {
    if (!u.lkTx) return;
    const K = (VF.umwPass || VF.spiegelPass) ? null : VF.u3Lk;
    gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, K && K.gl === gl ? K.t : null); gl.uniform1i(u.lkTx, e);
    if (K) gl.uniform4f(u.lkB, K.box[0], K.box[1], K.box[2], K.box[3]); else gl.uniform4f(u.lkB, 0, 0, 0, 0);
  }
  // Nur die Kegel, die ein Auto an diesem Ort ueberhaupt treffen (nicht der eigene, keiner von hinten oder weit daneben).
  function vfU3StrahlFuer(gl, u, x, z) {
    const A = (VF.umwPass || VF.spiegelPass) ? null : VF.u3A;
    if (!A || !A.s) { gl.uniform1f(u.slN, 0); return; }
    const Z = A.eins || (A.eins = { p: new Float32Array(VF_U3_STRAHL * 4), f: new Float32Array(VF_U3_STRAHL * 4), r: new Float32Array(VF_U3_STRAHL * 4) }); let n = 0;
    for (let i = 0; i < A.s; i++) {
      const o = i * 4, dx = x - A.sp[o], dz = z - A.sp[o + 2], d = Math.hypot(dx, dz), l = Math.hypot(A.sr[o], A.sr[o + 2]) || 1;
      if (d < 3.4 || d > A.sp[o + 3] + 5) continue;
      const laengs = (dx * A.sr[o] + dz * A.sr[o + 2]) / l, quer = Math.abs(dx * A.sr[o + 2] - dz * A.sr[o]) / l;
      if (laengs < -4.5 || quer > 5 + Math.max(0, laengs) * 0.75) continue;
      for (let j = 0; j < 4; j++) { Z.p[n * 4 + j] = A.sp[o + j]; Z.f[n * 4 + j] = A.sf[o + j]; Z.r[n * 4 + j] = A.sr[o + j]; }
      n++;
    }
    gl.uniform1f(u.slN, n);
    if (n) { gl.uniform4fv(u.slp, Z.p); gl.uniform4fv(u.slf, Z.f); gl.uniform4fv(u.slr, Z.r); }
  }
